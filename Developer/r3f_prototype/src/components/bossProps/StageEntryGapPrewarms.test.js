// @vitest-environment jsdom
// 2026-12-21 진입 예열 빈틈 메우기: 주인공 피격 플래시, 퀘스트 물건 표식, 주먹밥 풀, 도지 보물상자가 판 도중 처음 그려지지 않도록
// 각 파일이 registerPrewarm으로 "바로 그 재질/같은 층 생성 함수"의 스텁을 등록한다. 여기서는 등록이 실제 재질을 붙이는지,
// 스테이지 데이터로 골라지는지, 스텁이 공유 재질을 버리지 않는지를 본다(파일 단위 감시는 StagePrewarmCoverage.test.js).
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { getRegisteredPrewarm, selectStagePrewarms } from '../../lib/runtimePrewarm.js'
import { getAllRegisteredStageIds, getStageRunProfile } from '../../lib/stageRunProfile.js'
import { getStageQuestDefinitions } from '../../lib/quests.js'
import { PLAYER_V9_HIT_FLASH_MATERIAL } from '../PlayerV9Model.jsx'
import { PLAYER_ROSARI_HIT_FLASH_MATERIAL } from '../PlayerRosariModel.jsx'
import { getQuestNoticeSymbolMaterial } from '../QuestWorldLayer.jsx'
import '../../lib/onigiriInstanceLayer.js'
import { getChestFlashMaterial, getChestGlowMaterial } from '../TreasureChest.jsx'
import { stageHasDancingDoge } from '../../lib/stageRunProfile.js'
import { isExpansionStage } from '../../lib/expansionContent.js'
import { getCachedOutlineMat, getCachedToonMat } from '../../lib/toon.js'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const meshesOf = (object) => { const out = []; object.traverse((o) => { if (o.isMesh) out.push(o) }); return out }

describe('player hit flash is warmed at entry (every stage)', () => {
  it.each([
    ['player-hit-flash:v9', PLAYER_V9_HIT_FLASH_MATERIAL, '../PlayerV9Model.jsx', 'PLAYER_V9_HIT_FLASH_MATERIAL'],
    ['player-hit-flash:rosari', PLAYER_ROSARI_HIT_FLASH_MATERIAL, '../PlayerRosariModel.jsx', 'PLAYER_ROSARI_HIT_FLASH_MATERIAL'],
  ])('%s attaches the very flash material the model swaps in, and never disposes it', (key, material, file, name) => {
    const entry = getRegisteredPrewarm(key)
    expect(entry?.when).toEqual({ always: true })
    // 모델은 인스턴스마다 새 재질을 만들지 않고 이 공유 재질로 플래시한다.
    expect(read(file)).toContain(`const flashMat = ${name}`)
    expect(material.type).toBe('MeshBasicMaterial')
    expect(material.color.getHex()).toBe(0xffffff)
    expect([material.stencilWrite, material.stencilRef, material.stencilFunc, material.stencilZPass]).toEqual([true, 3, THREE.AlwaysStencilFunc, THREE.ReplaceStencilOp])
    const stub = entry.create()
    expect(meshesOf(stub.object).map((m) => m.material)).toContain(material)
    const spy = vi.spyOn(material, 'dispose')
    stub.dispose()
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
    for (const stageId of getAllRegisteredStageIds()) expect(selectStagePrewarms(getStageRunProfile(stageId)).map((e) => e.key), stageId).toContain(key)
  })
})

describe('quest item marker materials are warmed on stages whose data has quests', () => {
  it('stage data with quests gets the quests feature and the marker stub; stages without quests do not', () => {
    const entry = getRegisteredPrewarm('quest-item-marker')
    expect(entry?.when).toEqual({ features: ['quests'] })
    let withQuests = 0
    for (const stageId of getAllRegisteredStageIds()) {
      const has = getStageQuestDefinitions(stageId).length > 0
      const profile = getStageRunProfile(stageId)
      expect(profile.features.includes('quests'), stageId).toBe(has)
      expect(selectStagePrewarms(profile).map((e) => e.key).includes('quest-item-marker'), stageId).toBe(has)
      if (has) withQuests += 1
    }
    expect(withQuests).toBeGreaterThan(0)
  })

  it('the stub holds the shared ring (double-sided), spark and notice-symbol materials and disposes none of them', () => {
    const stub = getRegisteredPrewarm('quest-item-marker').create()
    const materials = meshesOf(stub.object).map((m) => m.material)
    const ring = materials.find((m) => m.side === THREE.DoubleSide && m.color.getHex() === 0x21162e)
    const spark = materials.find((m) => m.side === THREE.FrontSide && m.color.getHex() === 0xfff1a8)
    expect(ring?.type).toBe('MeshBasicMaterial')
    expect(spark?.type).toBe('MeshBasicMaterial')
    expect(materials).toContain(getQuestNoticeSymbolMaterial(0xffd84a))
    const spies = materials.map((m) => vi.spyOn(m, 'dispose'))
    stub.dispose()
    for (const spy of spies) { expect(spy).not.toHaveBeenCalled(); spy.mockRestore() }
    // 표식은 퀘스트 물건 위·아래에만 붙는다(로자리 아래 고리 금지).
    expect(read('../QuestWorldLayer.jsx')).toContain('never under Rosari')
  })
})

describe('onigiri pools are warmed on stages whose weapon pool has onigiri', () => {
  it('selected by weapon data; the stub draws one zero-scale instance of the grain shader and the instanced toon/outline body', () => {
    const entry = getRegisteredPrewarm('weapon-pool:onigiri')
    expect(entry?.when).toEqual({ weapons: ['onigiri'] })
    for (const stageId of getAllRegisteredStageIds()) {
      const profile = getStageRunProfile(stageId)
      expect(selectStagePrewarms(profile).map((e) => e.key).includes('weapon-pool:onigiri'), stageId).toBe(profile.weaponIds.includes('onigiri'))
    }
    // jsdom에는 2D 캔버스가 없다 — 툰 그라디언트 텍스처(lib/toon.js)만 그리는 가짜 컨텍스트.
    const ctx = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect() {} })
    const stub = entry.create()
    ctx.mockRestore()
    const instanced = meshesOf(stub.object).filter((m) => m.isInstancedMesh)
    const grain = instanced.find((m) => m.material.customProgramCacheKey?.() === 'onigiri-grain-instance-opacity')
    expect(grain?.count).toBe(1)
    expect(grain.visible).toBe(true)
    const body = instanced.filter((m) => m !== grain)
    expect(body.map((m) => m.material.type).sort()).toEqual(['MeshBasicMaterial', 'MeshToonMaterial'])
    // 축척 0 인스턴스 1개: 진입 예열의 한 번 그리기가 실제로 그리되 화면에는 아무것도 안 보인다(3x3 부분이 0).
    const m = new THREE.Matrix4()
    for (const mesh of [...body, grain]) {
      expect(mesh.count, mesh.name).toBe(1)
      mesh.getMatrixAt(0, m)
      expect(m.elements.slice(0, 11).every((v) => Math.abs(v) < 1e-9), mesh.name).toBe(true)
    }
    stub.dispose()
  })
})

describe('treasure chest materials are warmed on stages whose data runs the dancing doge event', () => {
  it('the doge event is a profile feature from stage data, the spawn gate reads the same predicate, and only those stages pick the chest stub', () => {
    const entry = getRegisteredPrewarm('treasure-chest')
    expect(entry?.when).toEqual({ features: ['dancingDoge'] })
    // Enemies.jsx 60초 스폰 게이트와 프로필이 같은 함수 하나를 읽는다(규칙이 두 곳에 갈라지지 않게).
    expect(read('../Enemies.jsx')).toContain('if (stageHasDancingDoge(stageRuntime.id) && shouldSpawnDoge(sec, dogeSpawnedRef.current))')
    let withDoge = 0
    let withoutDoge = 0
    for (const stageId of getAllRegisteredStageIds()) {
      const has = stageHasDancingDoge(stageId)
      expect(has, stageId).toBe(!isExpansionStage(stageId))
      const profile = getStageRunProfile(stageId)
      expect(profile.features.includes('dancingDoge'), stageId).toBe(has)
      expect(selectStagePrewarms(profile).map((e) => e.key).includes('treasure-chest'), stageId).toBe(has)
      if (has) withDoge += 1
      else withoutDoge += 1
    }
    expect(withDoge).toBeGreaterThan(0)
    expect(withoutDoge).toBeGreaterThan(0)
  })

  it('the stub holds the very shared flash, glow, body toon and outline materials the chest draws, and disposes none of them', () => {
    // jsdom에는 2D 캔버스가 없다 — 툰 그라디언트 텍스처(lib/toon.js)만 그리는 가짜 컨텍스트.
    const ctx = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect() {} })
    const stub = getRegisteredPrewarm('treasure-chest').create()
    const flash = getChestFlashMaterial()
    const glow = getChestGlowMaterial()
    const body = getCachedToonMat(0x8a5a2b, 0.1)
    const outline = getCachedOutlineMat(0.95)
    ctx.mockRestore()
    // 처음 만든 그 객체가 계속 쓰인다(인스턴스마다 새로 만들지 않는다).
    expect(getChestFlashMaterial()).toBe(flash)
    expect(getChestGlowMaterial()).toBe(glow)
    const materials = meshesOf(stub.object).map((m) => m.material)
    expect(materials).toEqual(expect.arrayContaining([flash, glow, body, outline]))
    // 프로그램 키에 들어가는 값이 예전 인스턴스 재질과 같다(그림 그대로).
    expect(flash.type).toBe('MeshToonMaterial')
    expect([flash.color.getHex(), flash.emissiveIntensity, flash.transparent, flash.depthWrite, flash.toneMapped]).toEqual([0xfff3b0, 1, true, false, false])
    expect(glow.type).toBe('MeshBasicMaterial')
    expect([glow.color.getHex(), glow.opacity, glow.transparent, glow.depthWrite, glow.toneMapped]).toEqual([0xfff3b0, 0.55, true, false, true])
    const spies = materials.map((m) => vi.spyOn(m, 'dispose'))
    stub.dispose()
    for (const spy of spies) { expect(spy).not.toHaveBeenCalled(); spy.mockRestore() }
  })

  it('the chest draws its burst with those shared materials (no per-instance material, nothing disposed on unmount)', () => {
    const src = read('../TreasureChest.jsx')
    expect(src).toContain('const flashMat = getChestFlashMaterial()')
    expect(src).toContain('const glowMat = getChestGlowMaterial()')
    expect(src).toContain('material={flashMat}')
    expect(src).toContain('material={glowMat}')
    expect(src).toContain('getCachedToonMat(color, emissive)')
    expect(src).toContain('getCachedOutlineMat(CHEST_OUTLINE_OPACITY)')
    expect(src).not.toMatch(/<meshBasicMaterial|<meshToonMaterial|useMemo\(\(\) => \{\s*const m = toonMat|\.dispose\(\)/)
    // 공유 재질이 지난 버스트의 opacity를 들고 있지 않게, 버스트 시작 때 처음 값으로 되돌린다.
    expect(src).toMatch(/flashMat\.opacity = 1\s+glowMat\.opacity = CHEST_GLOW_OPACITY\s+(?:\/\/[^\n]*\s+)?setBurst\(true\)/)
  })
})
