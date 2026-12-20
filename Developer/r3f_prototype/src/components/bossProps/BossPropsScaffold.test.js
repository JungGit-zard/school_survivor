// 2026-12-13 보스 공격 소품 W0 뼈대 고정(plan_v2). 마운트 자리·B04 다음 재료 미리보기·S5~S8 소품 레이어 계약을 지킨다.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { chefIngredientKindAt } from '../../lib/enemyProjectilePool.js'
import { EXPANSION_BOSSES } from '../../lib/expansionContent.js'
import { AUTHORED_ATTACK_BOSSES } from '../../lib/stage5ViceBoss.js'
import { MINI_BOSS_POSE_PROPS, getMiniBossPoseProps, isMiniBossPosePropVisible } from '../../lib/miniBossRoster.js'
import {
  EXPANSION_BOSS_PROP_MODULES,
  bossPropModulesForStage,
  createBossPropRuntime,
  disposeBossProps,
  resetBossProps,
  syncBossProps,
} from '../expansion/ExpansionBossPropLayer.jsx'
import { getAllRegisteredStageIds, getStageRunProfile } from '../../lib/stageRunProfile.js'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const enemy = read('../Enemy.jsx')
const zombieMesh = read('../ZombieMesh.jsx')
const gameCanvas = read('../GameCanvas.jsx')
const game = read('../Game.jsx')
const layer = read('../expansion/ExpansionBossPropLayer.jsx')
const between = (source, from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)))

describe('B01~B04 mount points (Enemy.jsx + ZombieMesh.jsx)', () => {
  it('mounts each boss world-prop stub beside the existing boss special visuals', () => {
    const render = enemy.slice(enemy.indexOf('<SpawnSmokeEffect position={spawnPos}'))
    expect(render).toContain("{type === 'B01' && !isMatilda && <B01WorldProps refs={bossPropRefs}")
    expect(render).toContain("{type === 'B02' && <B02WorldProps refs={bossPropRefs}")
    expect(render).toContain("{type === 'B03' && <B03WorldProps refs={bossPropRefs}")
    expect(render).toContain("{type === 'B04' && <B04WorldProps refs={bossPropRefs}")
    expect(render.indexOf('<B04SoupBlastVisual')).toBeLessThan(render.indexOf('<B01WorldProps'))
    expect(render).toContain('<BossPropRefsContext.Provider value={isMatilda ? null : bossPropRefs}>')
  })

  it('hands workers every existing attack ref by its Enemy.jsx name', () => {
    const refs = between(enemy, 'createBossPropRefs({', '})')
    for (const name of ['groupRef', 'chargeStateRef: chargeState', 'chargeStateElapsedRef', 'enemyAgeMsRef', 'mathSwingFanRef', 'compassRef',
      'attendanceSlamRef', 'rollCallRef', 'b02BlockadeRef', 'b03ShuttleRef', 'dodgeRef', 'b04SoupBlastRef', 'soupChainRef', 'panFanRef',
      'panEggsRef', 'chefPhaseRef', 'chefTelegraphElapsedRef', 'b04NextIngredientRef']) expect(refs).toContain(name)
  })

  it('puts every held-prop slot as the LAST child of its arm group (Studio numeric paths unchanged)', () => {
    const lastChild = (armStart, armEnd, slot) => {
      const arm = between(zombieMesh, armStart, armEnd)
      const slotAt = arm.indexOf(slot)
      expect(slotAt).toBeGreaterThan(0)
      expect(arm.lastIndexOf('<ZBlock')).toBeLessThan(slotAt)
      // 슬롯 바로 다음 줄이 팔 그룹을 닫는다(뒤에 오는 자식이 없다).
      expect(arm.slice(slotAt).split('\n')[1].trim()).toBe('</group>')
    }
    lastChild("<group ref={reg('armR')} position={[0.43, 0.54, 0]}", "<group ref={reg('legL')} position={[-0.16, 0.00, 0]}>", '<BossHeldPropsSlot Component={B01HeldProps}')
    lastChild('<group name="b02ArmRRig"', '<group name="b02LegLRig"', '<BossHeldPropsSlot Component={B02HeldProps}')
    lastChild('<group name="b01PeTeacherArmLRig"', '<group name="b01PeTeacherArmRRig"', '<BossHeldPropsSlot Component={B03HeldProps} side="L"')
    lastChild('<group name="b01PeTeacherArmRRig"', '<group name="b01PeTeacherLegLRig"', '<BossHeldPropsSlot Component={B03HeldProps} side="R"')
    lastChild('<group name="chefArmR"', '<group name="chefApron"', '<BossHeldPropsSlot Component={B04HeldProps}')
    const chefArm = between(zombieMesh, '<group name="chefArmR"', '<group name="chefApron"')
    expect(chefArm.indexOf('chefPanRig')).toBeLessThan(chefArm.indexOf('<BossHeldPropsSlot'))
  })

  it('keeps title/Studio/lobby trees unchanged: held props only with the gameplay Provider and never on calmFace/titleRunPose', () => {
    expect(zombieMesh).toContain('const heldPropsOn = bossPropRefs !== null && !calmFace && !titleRunPose')
    expect(zombieMesh).toContain('if (!held) return null')
    // 기존 소품 표시 줄은 그대로다.
    expect(zombieMesh).toContain('if (pt.mathSetSquare) pt.mathSetSquare.visible = specialActive')
    expect(zombieMesh).toContain('if (pt.attendanceBook) pt.attendanceBook.visible = attendanceSlamActive || rollCallActive')
    expect(zombieMesh).toContain('if (pt.chefPan) pt.chefPan.visible = panFlipActive')
  })
})

describe('B04 next-ingredient peek', () => {
  it('reads the counter without advancing it (one ++ only, at the throw)', () => {
    expect(enemy.match(/chefProjectileKindRef\.current\+\+/g)).toHaveLength(1)
    expect(enemy).toContain('chefIngredientKindAt(chefProjectileKindRef.current++)')
    const fire = between(enemy, 'enemyProjectilePool.spawnInto(enemyHandleScratch', 'return\n    }')
    expect(fire).toContain('nextIngredient.kind = chefIngredientKindAt(chefProjectileKindRef.current)')
    expect(fire).not.toMatch(/chefIngredientKindAt\(chefProjectileKindRef\.current\)\s*\+\+|chefProjectileKindRef\.current\s*\+=/)
    expect(enemy).toContain('b04NextIngredientRef.current.kind = chefIngredientKindAt(0)')
  })

  it('the peeked kind always equals the next thrown kind (same sequence as before)', () => {
    let counter = 0
    let peek = chefIngredientKindAt(0)
    const thrown = []
    for (let i = 0; i < 9; i += 1) {
      const kind = chefIngredientKindAt(counter++)
      expect(kind).toBe(peek)
      thrown.push(kind)
      peek = chefIngredientKindAt(counter)
    }
    expect(thrown).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map(chefIngredientKindAt))
    expect(counter).toBe(9)
  })
})

describe('S5~S8 ExpansionBossPropLayer', () => {
  it('mounts once in GameCanvas beside ExpansionHazardLayer, never through the telegraph dispose path', () => {
    expect(gameCanvas.match(/<ExpansionBossPropLayer\b/g)).toHaveLength(1)
    const hazardAt = gameCanvas.indexOf('<ExpansionHazardLayer events={expansionAttackSnapshots}')
    const propAt = gameCanvas.indexOf('<ExpansionBossPropLayer events={expansionAttackSnapshots}')
    expect(propAt).toBeGreaterThan(hazardAt)
    expect(gameCanvas.slice(hazardAt, propAt)).not.toContain('</group>')
    // 주석 설명은 허용, 가져오기·호출은 금지.
    expect(layer).not.toMatch(/disposeExpansionTelegraphVisual\s*\(|disposeBossSpecialVisual\s*\(/)
    expect(layer).not.toMatch(/import[^\n]*(expansionTelegraphs|bossSpecialTelegraphs)/)
  })

  it('every boss prop module in the folder registers itself, by boss type only, with real pattern ids', () => {
    // 폴더의 모든 소품 모듈 파일(B??.js)이 등록돼 있다 — 손으로 쓴 목록 없이 import.meta.glob + registerBossPropModule.
    const files = Object.keys(import.meta.glob('../expansion/bossProps/B[0-9][0-9].js')).map((f) => f.match(/(B\d\d)\.js$/)[1]).sort()
    expect(files.length).toBeGreaterThanOrEqual(4)
    expect(EXPANSION_BOSS_PROP_MODULES.map((m) => m.bossType)).toEqual(files)
    expect(layer).not.toMatch(/import \{ B\d\d_BOSS_PROPS \}/)
    for (const m of EXPANSION_BOSS_PROP_MODULES) {
      expect(m).not.toHaveProperty('stageId')
      const patterns = (EXPANSION_BOSSES[m.bossType] ?? AUTHORED_ATTACK_BOSSES[m.bossType]).patterns.map((p) => p.id)
      for (const id of m.patternIds) expect(patterns).toContain(id)
    }
  })

  it('every stage in the data gets exactly the modules of the bosses its profile lists (all stages, drafts included)', () => {
    const stageIds = getAllRegisteredStageIds()
    expect(stageIds.length).toBeGreaterThanOrEqual(10)
    const placed = new Set()
    for (const stageId of stageIds) {
      const { bossTypes } = getStageRunProfile(stageId)
      const expected = EXPANSION_BOSS_PROP_MODULES.filter((m) => bossTypes.includes(m.bossType))
      expect(bossPropModulesForStage(stageId)).toEqual(expected)
      for (const m of expected) placed.add(m.bossType)
    }
    // 등록된 모듈은 어느 스테이지 데이터엔가 그 보스가 나온다(쓸 수 없는 모듈 없음).
    expect([...placed].sort()).toEqual(EXPANSION_BOSS_PROP_MODULES.map((m) => m.bossType))
  })

  it('keeps one slot per attack id across windup -> active -> recovery and frees it when the snapshot leaves', () => {
    const parent = new THREE.Group()
    const runtime = createBossPropRuntime(parent, bossPropModulesForStage('stage5'))
    const { state } = runtime.entries[0]
    const events = new Map()
    const snap = { attackId: 'b10:0', key: 'b10', patternId: 'b10_p1', phase: 'windup', elapsedMs: 0 }
    events.set('b10', snap)
    syncBossProps(runtime, events)
    const slot = state.slots.slots.find((s) => s.attackId === 'b10:0')
    expect(slot).toBeTruthy()
    // 페이즈가 바뀌어도(텔레그래프는 다시 만들어지는 순간) 같은 슬롯.
    events.set('b10', { ...snap, phase: 'active', elapsedMs: 1000 })
    syncBossProps(runtime, events)
    expect(state.slots.slots.find((s) => s.attackId === 'b10:0')).toBe(slot)
    events.set('b10', { ...snap, phase: 'recovery', elapsedMs: 1900 })
    syncBossProps(runtime, events)
    expect(slot.attackId).toBe('b10:0')
    // 다른 보스의 패턴은 이 스테이지 모듈로 가지 않는다.
    events.set('x', { attackId: 'b05:0', patternId: 'b05_p1', phase: 'windup' })
    syncBossProps(runtime, events)
    expect(state.slots.slots.some((s) => s.attackId === 'b05:0')).toBe(false)
    events.clear()
    syncBossProps(runtime, events)
    expect(slot.attackId).toBe(null)
    resetBossProps(runtime)
    expect(parent.children).toHaveLength(1)
    disposeBossProps(runtime)
    expect(parent.children).toHaveLength(0)
  })
})

describe('Mini boss poseProps + shader prewarm', () => {
  it('reserves pose-prop arrays for B05 mic, B11 briefcase lid, B12 abacus flick', () => {
    expect(Object.keys(MINI_BOSS_POSE_PROPS).sort()).toEqual(['B05', 'B11', 'B12'])
    // W3(B05)·W4(B11)가 포즈 소품을 채웠다. 배열이 있고, 항목마다 MiniBossMesh가 읽는 모양(part·name·자기 보스 패턴 id·phases)인지만 본다.
    for (const [boss, list] of Object.entries(MINI_BOSS_POSE_PROPS)) {
      expect(Array.isArray(list)).toBe(true)
      for (const p of list) {
        expect(typeof p.part).toBe('string')
        expect(typeof p.name).toBe('string')
        expect(p.patternIds.length).toBeGreaterThan(0)
        for (const id of p.patternIds) expect(id.startsWith(boss.toLowerCase() + '_')).toBe(true)
        expect(p.phases.length).toBeGreaterThan(0)
      }
    }
    expect(getMiniBossPoseProps('B10')).toEqual([])
    const prop = { patternIds: ['b05_p1'], phases: ['windup'] }
    expect(isMiniBossPosePropVisible(prop, 'b05_p1', 'windup')).toBe(true)
    expect(isMiniBossPosePropVisible(prop, 'b05_p1', 'active')).toBe(false)
    expect(isMiniBossPosePropVisible(prop, 'b05_p2', 'windup')).toBe(false)
    expect(isMiniBossPosePropVisible(prop, null, null)).toBe(false)
    expect(isMiniBossPosePropVisible({ patternIds: ['b12_p1'], phases: [] }, 'b12_p1', 'recovery')).toBe(true)
  })

  it('mounts the empty BossPropShaderPrewarm at stage entry next to the portal scene light', () => {
    // 탈출구 소용돌이 예열은 진입 예열 목록(registerPrewarm 'escape-portal', EscapePortal.jsx)으로 옮겼다.
    const portalAt = game.indexOf('<EscapePortalSceneLight />')
    const propAt = game.indexOf('<BossPropShaderPrewarm stageId={currentStageId} />')
    expect(portalAt).toBeGreaterThan(0)
    expect(propAt).toBeGreaterThan(portalAt)
    expect(game).not.toContain('<EscapePortalShaderPrewarm />')
  })

  it('uses no Math.random in the new scaffold files', () => {
    for (const path of ['./B01Props.jsx', './B02Props.jsx', './B03Props.jsx', './B04Props.jsx', './bossPropRefs.js', './BossPropShaderPrewarm.jsx',
      '../expansion/ExpansionBossPropLayer.jsx', '../expansion/bossProps/B10.js', '../expansion/bossProps/B05.js',
      '../expansion/bossProps/B11.js', '../expansion/bossProps/B12.js', '../expansion/bossProps/attackSlots.js']) {
      expect(read(path)).not.toMatch(/Math\.random\s*\(/)
    }
  })
})
