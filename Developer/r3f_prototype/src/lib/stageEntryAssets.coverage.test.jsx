// @vitest-environment jsdom
// 스테이지 진입 보드 파일 감시(2026-12-21 Terry 일반성 규칙 + 게임 중 로딩 금지).
//
// 데이터에 있는 모든 스테이지(초안 포함, 새 스테이지는 자동으로)를 돈다:
//  1. 스테이지 데이터에 entryAssets 선언이 있다(다른 스테이지 목록으로 조용히 돌리지 않는다).
//  2. 그 스테이지 보드가 실제로 읽는 텍스처·GLB 주소 = 선언(빠진 것도, 쓰지 않는 것도 없다). 보드는 Floor.jsx와 같은 길로 만든다:
//     확장 비주얼 데이터가 있으면 createExpansionEnvironment + 그 보드의 꾸밈 GLB, 없으면 ClassroomFloor(스5는 Stage5Environment 안의 같은 것),
//     그리고 모든 스테이지에 붙는 FloorBackdrop.
//  3. 진입 로딩 계획(getStageEntryRunAssetPlan)이 그 보드 파일 + 보너스 판 보드 파일 + 판 공통(스폰 연기)을 담는다.
//  4. 계획의 모든 GLB는 그 파일을 읽는 모듈이 준비 방법을 등록했다(registerStageAssetLoader) — 진입 로딩이 같은 객체를 기다린다.
import { act, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const { loadedByR3F } = vi.hoisted(() => ({ loadedByR3F: new Set() }))
vi.mock('@react-three/fiber', async () => {
  const THREE_ = await import('three')
  const cache = new Map()
  const useLoader = (_Loader, url) => {
    loadedByR3F.add(url)
    if (!cache.has(url)) { const texture = new THREE_.Texture(); texture.userData.url = url; cache.set(url, texture) }
    return cache.get(url)
  }
  useLoader.preload = () => {}
  return { useLoader, useFrame: () => {}, useThree: () => ({}) }
})

// 복도 소품(InstancedMesh를 레이아웃 이펙트에서 채운다)은 jsdom에서 돌지 않는다 — 파일을 읽지 않는 순수 코드 소품이라 빼고 그린다
// (아래 'reads no files' 검사가 그 전제를 지킨다).
vi.mock('../components/Stage2CorridorDecor.jsx', () => ({ default: () => null }))

import { STAGE_CONFIGS, getStageBounds, getStageClearBonusRound } from './stageConfig.js'
import { EXPANSION_STAGE_VISUALS } from './expansionVisuals.js'
import { getStageEntryAssets, getStageEntryTextureUrls, STAGE_ENTRY_RUN_TEXTURE_URLS } from './stageEntryPreload.js'
import { getStageEntryRunAssetPlan } from './stageEntryRunAssets.js'
import { getStageAssetLoader, getRegisteredStageAssetLoaders } from './stageAssetLoaders.js'
import { createExpansionEnvironment, getEnvironmentDressing } from '../components/expansion/expansionEnvironment.js'
import ClassroomFloor, { FloorBackdrop } from '../components/ClassroomFloor.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const HERE = dirname(fileURLToPath(import.meta.url))
const readSrc = (relPath) => readFileSync(join(HERE, relPath), 'utf8')
const STAGE_IDS = Object.keys(STAGE_CONFIGS)
const TEXTURE_SLOTS = ['map', 'emissiveMap', 'alphaMap', 'gradientMap', 'lightMap', 'aoMap', 'normalMap', 'bumpMap', 'specularMap', 'matcap']

const spies = []
beforeAll(() => {
  // 파일을 정말 받지 않는다: 만든 텍스처·장면에 주소를 적어 두고, 보드가 쓰는 객체에서 다시 읽는다(모듈 캐시를 거쳐도 주소가 남는다).
  spies.push(vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(function load(url) { const texture = new THREE.Texture(); texture.userData.url = url; return texture }))
  spies.push(vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async (url) => { const scene = new THREE.Group(); scene.userData.url = url; return { scene } }))
  // jsdom에는 2D 캔버스가 없다(간판 아틀라스·툰 그라디언트·바닥 굽기).
  const ctx = new Proxy({}, { get: (_, key) => (key === 'canvas' ? document.createElement('canvas') : key === 'measureText' ? () => ({ width: 10 }) : key === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : () => ctx), set: () => true })
  spies.push(vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx))
})
afterAll(() => { for (const spy of spies) spy.mockRestore() })

function texturesUsedBy(root) {
  const urls = new Set()
  root.traverse((object) => {
    const materials = Array.isArray(object.material) ? object.material : object.material ? [object.material] : []
    for (const material of materials) {
      for (const slot of TEXTURE_SLOTS) if (material[slot]?.userData?.url) urls.add(material[slot].userData.url)
      for (const key in material.uniforms ?? {}) { const value = material.uniforms[key]?.value; if (value?.userData?.url) urls.add(value.userData.url) }
    }
  })
  return urls
}

// Floor.jsx와 같은 길로 그 스테이지 보드를 만들고, 보드가 읽은 주소를 모은다.
async function boardFiles(stageId) {
  const textures = new Set()
  const models = new Set()
  if (EXPANSION_STAGE_VISUALS[stageId]) {
    const root = createExpansionEnvironment(stageId, getStageBounds(stageId))
    for (const url of texturesUsedBy(root)) textures.add(url)
    const dressing = getEnvironmentDressing(root)
    if (dressing) models.add((await dressing.load()).userData.url)
  } else {
    loadedByR3F.clear()
    const host = createRoot(document.createElement('div'))
    await act(async () => { host.render(<Suspense fallback={null}><ClassroomFloor stageId={stageId} /></Suspense>) })
    await act(async () => { host.unmount() })
    for (const url of loadedByR3F) textures.add(url)
  }
  // Floor.jsx는 모든 스테이지에 FloorBackdrop을 붙인다(타일 바닥 스테이지만 그린다).
  loadedByR3F.clear()
  const host = createRoot(document.createElement('div'))
  await act(async () => { host.render(<Suspense fallback={null}><FloorBackdrop stageId={stageId} /></Suspense>) })
  await act(async () => { host.unmount() })
  for (const url of loadedByR3F) textures.add(url)
  return { textures: [...textures].sort(), models: [...models].sort() }
}

const sorted = (list) => [...list].sort()

describe('stage entry board files come from stage data for every stage', () => {
  it('the stage registry includes the drafts and every stage declares entryAssets (no fallback to another stage)', () => {
    expect(STAGE_IDS).toEqual(expect.arrayContaining(['stage1', 'stage5', 'stage6', 'stage8', 'stage9', 'stage10']))
    for (const stageId of STAGE_IDS) expect(getStageEntryAssets(stageId), stageId).not.toBeNull()
    expect(getStageEntryAssets('stage999')).toBeNull()
    expect(getStageEntryTextureUrls('stage999')).toEqual(STAGE_ENTRY_RUN_TEXTURE_URLS)
  })

  it.each(STAGE_IDS)('%s: the files its board loads are exactly the declared entryAssets', async (stageId) => {
    const used = await boardFiles(stageId)
    const declared = getStageEntryAssets(stageId)
    expect(used.textures).toEqual(sorted(declared.textures))
    expect(used.models).toEqual(sorted(declared.models))
  })

  it.each(STAGE_IDS)('%s: the entry loading plan holds its board, its bonus-round board and the run-wide files', (stageId) => {
    const plan = getStageEntryRunAssetPlan(stageId)
    const boards = [stageId, getStageClearBonusRound(stageId)?.boardStageId].filter(Boolean)
    for (const board of boards) {
      for (const url of getStageEntryAssets(board).textures) expect(plan.textureUrls, `${stageId} ← ${board}`).toContain(url)
      for (const url of getStageEntryAssets(board).models) expect(plan.modelUrls, `${stageId} ← ${board}`).toContain(url)
    }
    for (const url of STAGE_ENTRY_RUN_TEXTURE_URLS) expect(plan.textureUrls).toContain(url)
  })

  it('every GLB in any plan has a registered loader, so the entry loading waits for the object the board attaches', () => {
    const models = new Set(STAGE_IDS.flatMap((id) => getStageEntryRunAssetPlan(id).modelUrls))
    expect(models.size).toBeGreaterThan(0)
    for (const url of models) expect(getStageAssetLoader(url), url).not.toBeNull()
    // 모듈 캐시 텍스처(야외 바닥)도 같은 객체를 기다린다.
    for (const url of getStageEntryAssets('stage6').textures) expect(getStageAssetLoader(url)?.key).toBe('outdoor-ground-textures')
    expect(getRegisteredStageAssetLoaders().map((e) => e.key).sort()).toEqual(['market-dressing-glb', 'outdoor-ground-textures', 'schoolyard-dressing-glb'])
  })

  it('the stubbed corridor decor reads no files (so leaving it out of the board render hides nothing)', () => {
    expect(readSrc('../components/Stage2CorridorDecor.jsx')).not.toMatch(/useLoader|useGLTF|useTexture|TextureLoader|GLTFLoader|\.(webp|png|jpg|glb)\b/)
  })

  it('the run-wide list is the spawn smoke every stage draws (Enemy.jsx / ZombieInstanceLayer.jsx read the same file)', () => {
    expect(STAGE_ENTRY_RUN_TEXTURE_URLS.join(' ')).toMatch(/spawn_smoke_puff/)
    for (const file of ['../components/Enemy.jsx', '../components/ZombieInstanceLayer.jsx']) {
      expect(readSrc(file)).toMatch(/spawn_smoke_puff\.webp/)
    }
  })
})

describe('the board-file guard fails when coverage is removed', () => {
  it('a stage without entryAssets data is reported, not silently given another stage list', () => {
    const saved = STAGE_CONFIGS.stage2.entryAssets
    try {
      delete STAGE_CONFIGS.stage2.entryAssets
      expect(getStageEntryAssets('stage2')).toBeNull()
      expect(getStageEntryTextureUrls('stage2').join(' ')).not.toMatch(/tile_stage01/)
    } finally { STAGE_CONFIGS.stage2.entryAssets = saved }
  })

  it('a board file missing from the declaration shows up as a difference (stage2 end wall, stage6 grass)', async () => {
    for (const [stageId, pattern] of [['stage2', /stage02_corridor_end_wall/], ['stage6', /grass/]]) {
      const used = await boardFiles(stageId)
      const declared = getStageEntryAssets(stageId).textures.filter((url) => !pattern.test(url))
      expect(used.textures).not.toEqual(sorted(declared))
    }
  })
})
