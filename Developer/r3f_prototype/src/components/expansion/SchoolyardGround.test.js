// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import * as THREE from 'three'
import { createSchoolyardGround, disposeSchoolyardGround, getSchoolyardTrackLayout } from './schoolyardGround.js'
import { EXPANSION_STAGES } from '../../lib/expansionContent.js'
import { getStageBounds } from '../../lib/stageConfig.js'

beforeAll(() => vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillStyle: '', fillRect() {} }))

const goalsAt = (z) => [{ id: 'n', xUnits: 0, zUnits: -z, halfXUnits: 1.6, halfZUnits: 0.45 }, { id: 's', xUnits: 0, zUnits: z, halfXUnits: 1.6, halfZUnits: 0.45 }]
const CASES = [
  ['original 24 × 40', { halfX: 12, halfZ: 20, goals: goalsAt(11), trackX: null }],
  ['shrunk 17 × 28', { halfX: 8.5, halfZ: 14, goals: goalsAt(7.7), trackX: 5.5 }],
  ['current stage data', (() => {
    const { halfX, halfZ } = getStageBounds('stage6'), layout = EXPANSION_STAGES.stage6.layout
    const pts = layout.trackLanePointsUnits ?? []
    return { halfX, halfZ, goals: layout.obstacles, trackX: pts.length ? Math.max(...pts.map((p) => Math.abs(p[0]))) : null, pts }
  })()],
]

describe('stage6 textured ground', () => {
  it('ships small painted CC0 WebP maps with provenance (no photo JPEGs left)', () => {
    const dir = resolve(process.cwd(), 'src/assets/textures/schoolyard')
    const files = readdirSync(dir)
    for (const f of ['grass.webp', 'track.webp', 'sand.webp', 'paving.webp', 'kerb.webp', 'PROVENANCE.json', 'License.txt']) expect(files, f).toContain(f)
    // 2026-12-05: the photographic JPEG maps were replaced by painted WebP maps (Terry 12-04 「갑자기 너무 달라」).
    for (const gone of ['turf.jpg', 'outfield.jpg', 'dirt.jpg', 'grass.jpg', 'track.jpg', 'sand.jpg', 'paving.jpg', 'kerb.jpg']) expect(files, gone).not.toContain(gone)
    const bytes = files.filter((f) => f.endsWith('.webp')).reduce((t, f) => t + statSync(resolve(dir, f)).size, 0)
    expect(bytes).toBeLessThanOrEqual(40 * 1024)
  })

  for (const [label, opts] of CASES) it(`${label}: flat, textured everywhere, track under the relay lane, pitch on the goals`, () => {
    const ground = createSchoolyardGround(opts)
    const L = ground.userData.layout
    const surfaces = ground.children.filter((m) => m.isMesh)
    // Every ground surface except the white paint / lane numbers carries a detail map; no flat single colour.
    for (const m of surfaces) {
      const paint = /markings|lane-numbers/.test(m.name)
      if (!paint) expect(m.material.map, m.name).toBeTruthy()
      if (!paint) expect(m.geometry.attributes.uv, m.name).toBeTruthy()
      // Flat: one height per mesh, all below the telegraph decals (y 0.035).
      const pos = m.geometry.attributes.position, ys = new Set()
      for (let i = 0; i < pos.count; i++) ys.add(pos.getY(i).toFixed(5))
      expect(ys.size, m.name).toBe(1)
      expect(Number([...ys][0]), m.name).toBeLessThan(0.01)
      // Faces up.
      const n = m.geometry.attributes.normal
      expect(n.getY(0), m.name).toBe(1)
      m.geometry.computeBoundingBox()
    }
    // The whole field floor (pitch, surround, outfield) is the Grass004 colour map; the rest keep detail maps.
    for (const name of ['schoolyard-ground-turf', 'schoolyard-ground-dirt', 'schoolyard-ground-outfield']) {
      const map = surfaces.find((m) => m.name === name).material.map
      expect(map.name, name).toBe('schoolyard-ground-grass')
      expect(map.colorSpace, name).toBe(THREE.SRGBColorSpace)
    }
    for (const name of ['schoolyard-ground-track', 'schoolyard-ground-kerb', 'schoolyard-ground-sand', 'schoolyard-ground-gate-walk']) {
      expect(surfaces.find((m) => m.name === name).material.map.colorSpace, name).toBe(THREE.NoColorSpace)
    }
    const box = (name) => surfaces.find((m) => m.name === name).geometry.boundingBox
    // Dirt covers the whole playable rectangle; outfield runs far past anything the camera can frame.
    const dirt = box('schoolyard-ground-dirt')
    expect(dirt.min.x).toBeCloseTo(-opts.halfX, 4); expect(dirt.max.z).toBeCloseTo(opts.halfZ, 4)
    expect(box('schoolyard-ground-outfield').max.z).toBeGreaterThan(opts.halfZ + 20)
    // Track stays inside the arena and its straights pass under the relay lane x.
    expect(L.Ro).toBeLessThan(opts.halfX)
    expect(L.zc + L.Ro).toBeLessThan(opts.halfZ)
    if (opts.trackX) { expect(L.Ri).toBeLessThanOrEqual(opts.trackX); expect(L.Ro).toBeGreaterThanOrEqual(opts.trackX) }
    for (const [x, z] of opts.pts ?? []) { expect(Math.abs(x)).toBeGreaterThanOrEqual(L.Ri); expect(Math.abs(x)).toBeLessThanOrEqual(L.Ro); expect(Math.abs(z)).toBeLessThanOrEqual(L.zc) }
    // Pitch goal lines sit on the goal mouths from the goal data.
    expect(L.goalLineZ).toBeCloseTo(Math.min(...opts.goals.map((g) => Math.abs(g.zUnits) - g.halfZUnits)), 6)
    expect(getSchoolyardTrackLayout(opts, opts.goals).R).toBeCloseTo(L.R, 9)
    const listeners = surfaces.map((m) => { const l = vi.fn(); m.geometry.addEventListener('dispose', l); return l })
    disposeSchoolyardGround(ground)
    for (const l of listeners) expect(l).toHaveBeenCalledTimes(1)
  })

  it('draws the top surfaces before the grass floor and keeps the hidden dirt in its child slot', () => {
    const ground = createSchoolyardGround(CASES[2][1])
    // Child order is the Graphics Studio numeric part path order: it must not shift.
    // (The lane-number decal is appended last only when a 2D canvas can draw text; jsdom here cannot.)
    expect(ground.children.map((m) => m.name).filter((n) => n !== 'schoolyard-ground-lane-numbers')).toEqual([
      'schoolyard-ground-outfield', 'schoolyard-ground-gate-walk', 'schoolyard-ground-dirt', 'schoolyard-ground-track',
      'schoolyard-ground-kerb', 'schoolyard-ground-turf', 'schoolyard-ground-sand', 'schoolyard-ground-markings',
    ])
    const at = (name) => ground.children.find((m) => m.name === name)
    // The dirt surround (same grass material as the outfield, fully over it) is no longer drawn, but stays a
    // full mesh at child 2 with its geometry, and still counts in the static piece total.
    const dirt = ground.children[2]
    expect(dirt.name).toBe('schoolyard-ground-dirt')
    expect(dirt.visible).toBe(false)
    expect(dirt.isMesh).toBe(true)
    expect(dirt.geometry.index.count).toBe(6)
    expect(dirt.material).toBe(at('schoolyard-ground-outfield').material)
    expect(ground.children.filter((m) => !m.visible).map((m) => m.name)).toEqual(['schoolyard-ground-dirt'])
    expect(ground.userData.pieces).toBe(ground.children.reduce((t, m) => t + m.geometry.index.count / 6, 0))
    // Opaque top surfaces draw before the outfield grass (early depth rejection of the hidden grass), in their
    // old bottom-to-top order among themselves so overlapping thin layers resolve as before.
    expect(at('schoolyard-ground-outfield').renderOrder).toBe(0)
    const tops = ['schoolyard-ground-gate-walk', 'schoolyard-ground-track', 'schoolyard-ground-kerb', 'schoolyard-ground-turf', 'schoolyard-ground-sand', 'schoolyard-ground-markings']
    for (const name of tops) {
      expect(at(name).renderOrder, name).toBeLessThan(at('schoolyard-ground-outfield').renderOrder)
      expect(at(name).material.transparent, name).toBe(false)
    }
    expect(at('schoolyard-ground-turf').renderOrder).toBeGreaterThan(at('schoolyard-ground-track').renderOrder)
    expect(at('schoolyard-ground-sand').renderOrder).toBeGreaterThan(at('schoolyard-ground-turf').renderOrder)
    expect(at('schoolyard-ground-markings').renderOrder).toBeGreaterThan(at('schoolyard-ground-sand').renderOrder)
    disposeSchoolyardGround(ground)
  })
})
