// @vitest-environment jsdom
// opt #4 (2026-12-20): pooled death collapse — 2 draws however many kills, same parts/colours/opacity as the old mount,
// and every registered enemy type works from its own palette data (no per-type list in the pool).
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { DEATH_COLLAPSE_POOL_CAP, createDeathCollapseSystem } from './EnemyDeathCollapseLayer.jsx'
import { resolvePartColor } from './EnemyDeathCollapse.jsx'
import { ENEMY_STATS } from './Enemy.jsx'
import { ZOMBIE_PALETTE } from './ZombieMesh.jsx'
import { crowdPalette } from '../lib/crowdPalette.js'
import { ENEMY_DEATH_COLLAPSE_LIFETIME_MS, ZOMBIE_COLLAPSE_PARTS, resolveCollapsePartOpacity } from '../lib/enemyDeathCollapse.js'

// toon gradient canvas in jsdom (same stub as breakableStallHitFx.test.js)
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillStyle: '', fillRect() {} })

const PARTS = ZOMBIE_COLLAPSE_PARTS.length
const oldDisplayHex = (part, palette) => {
  const hex = resolvePartColor(part, palette)
  return part.color === 'eye' ? hex : new THREE.Color(hex).lerp(new THREE.Color(0xffffff), 0.12).getHex()
}

describe('EnemyDeathCollapseLayer pool', () => {
  let system
  afterEach(() => system?.dispose())

  it('draws 12 kills as 2 draw calls (body + outline), 12 parts each, and frees them after 780 ms', () => {
    system = createDeathCollapseSystem()
    for (let i = 0; i < 20; i += 1) system.spawn({ id: i + 1, type: 'E01', position: [i, 0.2, 0], visualScale: 0.333, styleOverride: 'forwardFall' }, 1000)
    expect(system.liveCount()).toBe(DEATH_COLLAPSE_POOL_CAP) // oldest dropped, like slice(-12)
    expect(system.step(0.016, 1016)).toBe(DEATH_COLLAPSE_POOL_CAP * PARTS)
    expect(system.body.count).toBe(DEATH_COLLAPSE_POOL_CAP * PARTS)
    expect(system.outline.count).toBe(DEATH_COLLAPSE_POOL_CAP * PARTS)
    expect(system.body.material.transparent).toBe(true)
    expect(system.body.material.depthWrite).toBe(false)
    expect(system.body.material.toneMapped).toBe(false)
    expect(system.body.material.stencilRef).toBe(1)
    expect(system.outline.material.side).toBe(THREE.BackSide)
    // Terry 2026-12-23: nothing may cover the debris — after every effect (20-50) and the spawn smoke (100)
    expect(system.body.renderOrder).toBe(102)
    expect(system.outline.renderOrder).toBe(101)
    expect(system.step(0.016, 1000 + ENEMY_DEATH_COLLAPSE_LIFETIME_MS)).toBe(0)
    expect(system.liveCount()).toBe(0)
  })

  it('keeps each part size, outline hull, opacity and spawn spot of the old CollapsePart', () => {
    system = createDeathCollapseSystem()
    const vs = 0.4
    system.spawn({ id: 1, type: 'E01', position: [2, 0.2, -1], visualScale: vs, styleOverride: 'shatter2' }, 0) // piece scale 0.82
    system.step(0, 0)
    const m = new THREE.Matrix4(); const pos = new THREE.Vector3(); const q = new THREE.Quaternion(); const s = new THREE.Vector3()
    for (let i = 0; i < PARTS; i += 1) {
      const part = ZOMBIE_COLLAPSE_PARTS[i]
      system.body.getMatrixAt(i, m); m.decompose(pos, q, s)
      expect(s.x).toBeCloseTo(part.size[0] * vs * 0.82, 5)
      expect(pos.x).toBeCloseTo(2 + part.offset[0] * vs, 5) // physics mode, nothing moved yet at t = 0
      system.outline.getMatrixAt(i, m); const so = new THREE.Vector3(); m.decompose(pos, q, so)
      expect(so.y / s.y).toBeCloseTo(1 + ((part.outlineScale ?? 1.06) - 1) * 2, 5) // inflateScale, thickness factor 1
    }
    expect(system.body.geometry.attributes.instanceAlpha.array[0]).toBeCloseTo(resolveCollapsePartOpacity(0, {}), 5)
  })

  it('draws far parts before near ones (three sorted the old transparent meshes back to front)', () => {
    system = createDeathCollapseSystem()
    system.spawn({ id: 1, type: 'E01', position: [0, 0.2, 5], visualScale: 0.333, styleOverride: 'forwardFall' }, 0)
    system.spawn({ id: 2, type: 'E01', position: [0, 0.2, -5], visualScale: 0.333, styleOverride: 'forwardFall' }, 0)
    const camera = new THREE.PerspectiveCamera(30, 1, 1, 500); camera.position.set(0, 17, 17); camera.lookAt(0, 0, 0); camera.updateMatrixWorld()
    system.step(0, 0, camera.matrixWorldInverse)
    const m = new THREE.Matrix4()
    system.body.getMatrixAt(0, m)
    expect(m.elements[14]).toBeLessThan(0) // the far (z = −5) kill first
    system.body.getMatrixAt(PARTS * 2 - 1, m)
    expect(m.elements[14]).toBeGreaterThan(0)
  })

  it('applies the Studio root tuning of the collapse items, and hands part tunings back to the old mount', () => {
    system = createDeathCollapseSystem()
    expect(system.applyStudioTunings({ 'enemy-death-collapse': { emissiveIntensity: 0.3, outlineColor: '#112233' } })).toBe(true)
    expect(system.body.material.emissiveIntensity).toBeCloseTo(0.3)
    expect(system.outline.material.color.getHexString()).toBe('112233')
    expect(system.applyStudioTunings({ 'enemy-death-03::part::0.0.4.1': { scale: 1.3 } })).toBe(false)
    expect(system.applyStudioTunings({})).toBe(true)
  })

  // Standing rule (Terry, 2026-12-20): pools handle any enemy type from its own data, however many types are added.
  it('supports every registered enemy type from its own palette data', () => {
    const types = Object.keys(ENEMY_STATS)
    expect(types.length).toBeGreaterThan(20)
    system = createDeathCollapseSystem()
    const c = new THREE.Color()
    for (const type of types) {
      system.reset()
      system.spawn({ id: 1, type, position: [0, 0.2, 0], visualScale: ENEMY_STATS[type].scale ?? 0.333, intensity: 'medium' }, 0)
      expect(system.step(0.016, 16), type).toBe(PARTS)
      const palette = crowdPalette(type, ZOMBIE_PALETTE[type] ?? ZOMBIE_PALETTE.E01)
      for (let i = 0; i < PARTS; i += 1) {
        system.body.getColorAt(i, c)
        const want = new THREE.Color(oldDisplayHex(ZOMBIE_COLLAPSE_PARTS[i], palette))
        expect(c.r, `${type} part ${i}`).toBeCloseTo(want.r, 3)
        expect(c.g, `${type} part ${i}`).toBeCloseTo(want.g, 3)
        expect(c.b, `${type} part ${i}`).toBeCloseTo(want.b, 3)
      }
      const a = system.body.geometry.attributes.instanceAlpha.array
      for (let i = 0; i < PARTS; i += 1) expect(Number.isFinite(a[i]), type).toBe(true)
    }
  })
})
