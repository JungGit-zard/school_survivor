// @vitest-environment node
// Stage 8 시장 좀비 몸(2026-12-05 단계 C, threemini): 모습 묶음 표 · 실제 GLB 빌드 · 모습 수(같은 모습 10마리 상한) · 스1~7 불변.
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { MARKET_MINI_VISUALS, MARKET_SHOPPER_LOOK_COUNT } from './marketZombieVisuals.js'
import { MARKET_ROWS, MARKET_TYPE_CODES, MARKET_TYPE_IDS } from './marketZombieContent.js'
import { MARKET_LOOK_MAX_BITS, buildMarketLookSet, marketLookSetTriangles, marketLookVisibleTriangles } from './marketZombieLookGeometry.js'
import { MARKET_ZOMBIE_PROPS } from './marketZombieProps.js'
import MARKET_ZOMBIE_PACK_PROPS from './marketZombieProps.data.js'
import { readMiniZombieScene } from './miniZombieGeometry.js'
import { MINI_PALETTE_SLOT_INDEX, MINI_ZOMBIE_VISUALS } from './miniZombieRoster.js'
import { VILLAGE_MINI_VISUALS } from './villageZombieVisuals.js'
import { LOOK_ALIVE_LIMIT, ZOMBIE_LOOKS, zombieLookCount } from './zombieLooks.js'
import { ENEMY_TYPE_NAMES, LOOK_COUNT_BY_CODE } from './enemyEntityPool.js'
import { PZ_LURK_SPENT_MS } from './projectileZombieBehavior.js'
import { createOutlineGeometry } from './projectileZombieShotGeometry.js'

vi.mock('@react-three/drei', () => { const useGLTF = () => null; useGLTF.preload = () => {}; return { useGLTF } })
vi.mock('./toon.js', async (importOriginal) => ({ ...(await importOriginal()), getToonGradient: () => null }))

let raw = null
async function loadRaw() {
  if (raw) return raw
  const bytes = readFileSync(new URL('../assets/models/kenney_mini/mini_zombies_kenney.glb', import.meta.url))
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  loader.register(() => ({ name: 'test_stub_textures', loadTexture: () => Promise.resolve(new THREE.Texture()) }))
  await MeshoptDecoder.ready
  const gltf = await new Promise((resolve, reject) => loader.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '', resolve, reject))
  raw = readMiniZombieScene(gltf.scene)
  return raw
}

describe('Stage 8 market zombie visuals table', () => {
  it('one look-set body per market type, keyed by the data visualId', () => {
    for (const id of MARKET_TYPE_IDS) {
      const visual = MARKET_MINI_VISUALS[MARKET_ROWS[id].visualId]
      expect(visual, id).toBeTruthy()
      expect(visual.id).toBe(id)
      expect(visual.stage).toBe(8)
      expect(visual.lookSet, id).toBeTruthy()
      expect(visual.variants).toHaveLength(1)
    }
    expect(MARKET_MINI_VISUALS['v8-mallet'].chief).toBe(true)
  })

  it('every prop and palette slot exists (no new atlas cells, no new GLB)', () => {
    for (const visual of Object.values(MARKET_MINI_VISUALS)) {
      for (const piece of visual.lookSet.pieces) if (piece.prop) expect(MARKET_ZOMBIE_PROPS[piece.prop], piece.prop).toBeTypeOf('function')
      for (const look of visual.lookSet.looks) for (const slot of Object.values(look.slots ?? {})) expect(MINI_PALETTE_SLOT_INDEX[slot], slot).toBeTypeOf('number')
    }
    for (const data of Object.values(MARKET_ZOMBIE_PACK_PROPS)) for (const slot of data.slotNames) expect(MINI_PALETTE_SLOT_INDEX[slot], slot).toBeTypeOf('number')
  })

  it('E113 has 12 looks and the pool hands them out (10 alike x 12 = 120 alive before any repeat)', () => {
    expect(MARKET_SHOPPER_LOOK_COUNT).toBe(12)
    expect(zombieLookCount('E113')).toBe(12)
    expect(LOOK_COUNT_BY_CODE[MARKET_TYPE_CODES.E113]).toBe(12)
    expect(LOOK_ALIVE_LIMIT * zombieLookCount('E113')).toBeGreaterThanOrEqual(120)
    // specials keep one look; stage 1-7 types keep their old counts (box looks or 1)
    for (const id of MARKET_TYPE_IDS.slice(1)) expect(zombieLookCount(id), id).toBe(1)
    ENEMY_TYPE_NAMES.forEach((name) => { if (name && name !== 'E113') expect(zombieLookCount(name), name).toBe(ZOMBIE_LOOKS[name]?.length ?? 1) })
  })

  it('stage 1-7 Mini bodies never take the look-set path', () => {
    for (const visual of [...Object.values(MINI_ZOMBIE_VISUALS), ...Object.values(VILLAGE_MINI_VISUALS)]) expect(visual.lookSet).toBeUndefined()
  })

  it('the layer lurk marker equals the behaviour constant', async () => {
    const { MINI_LURK_SPENT_MS } = await import('../components/MiniZombieLayer.jsx')
    expect(MINI_LURK_SPENT_MS).toBe(PZ_LURK_SPENT_MS)
  }, 60000)
})

describe('Stage 8 market zombie look sets from the real GLB', () => {
  it.each(Object.keys(MARKET_MINI_VISUALS))('%s builds 6 masked parts with outlines; every look draws a body', async (visualId) => {
    const visual = MARKET_MINI_VISUALS[visualId]
    const built = buildMarketLookSet(await loadRaw(), visual.lookSet, createOutlineGeometry)
    expect(built.parts.map((p) => p.key)).toEqual(['legL', 'legR', 'torso', 'armL', 'armR', 'head'])
    expect(Object.values(built.bits).every((b) => b >= 0 && b <= MARKET_LOOK_MAX_BITS)).toBe(true)
    for (const p of built.parts) {
      expect(p.outlineGeometry).toBeTruthy()
      for (const name of ['aLookBit', 'aLookChan', 'uv', 'normal']) expect(p.geometry.attributes[name], `${p.key} ${name}`).toBeTruthy()
      expect(p.outlineGeometry.attributes.aLookBit).toBeTruthy()
    }
    expect(built.looks).toHaveLength(visual.lookSet.looks.length)
    for (const look of built.looks) {
      expect(look.face).toBeGreaterThan(0)
      expect(marketLookVisibleTriangles(built, look.mask)).toBeGreaterThan(500)
    }
    // all look combinations differ (mask or colours)
    const keys = new Set(built.looks.map((l) => `${l.mask}|${[...l.slotsA, ...l.slotsB].join(',')}`))
    expect(keys.size).toBe(built.looks.length)
    expect(marketLookSetTriangles(built)).toBeLessThan(3200)
  })

  it('sale-crowd marker bits exist on E113 and hide its hand items', async () => {
    const built = buildMarketLookSet(await loadRaw(), MARKET_MINI_VISUALS['v8-shopper'].lookSet, createOutlineGeometry)
    expect(built.flagBits.sale).toBeGreaterThan(0)
    expect(built.hideBits.sale).toBeGreaterThan(0)
    for (const look of built.looks) expect(look.mask & built.flagBits.sale).toBe(0)
  })
})
