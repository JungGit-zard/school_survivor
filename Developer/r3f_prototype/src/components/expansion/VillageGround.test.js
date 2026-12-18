// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createVillageGround, disposeVillageGround, VILLAGE_GROUND_COLORS, VILLAGE_GROUND_PIECES } from './villageGround.js'
import { VILLAGE_SIGN_CELLS } from './villageSigns.js'
import { VILLAGE_PLAZA_INLAY_ORDER } from './villageGroundDetail.js'
import { EXPANSION_STAGES } from '../../lib/expansionContent.js'
import { getStageBounds } from '../../lib/stageConfig.js'
import { TELEGRAPH_PALETTE } from '../../lib/telegraphPalette.js'

// A 2D canvas stub with text support, so the sign atlas (and the road lettering) is built like in a browser.
// Stubbed at module load: the sets are built while the describe blocks are collected.
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
  fillStyle: '', font: '', textAlign: '', textBaseline: '',
  fillRect() {}, clearRect() {}, fillText() {}, save() {}, restore() {}, translate() {}, rotate() {}, measureText: (t) => ({ width: t.length * 60 }),
})

const lab = (hex) => {
  const c = new THREE.Color(hex)
  const X = c.r * 0.4124 + c.g * 0.3576 + c.b * 0.1805, Y = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722, Z = c.r * 0.0193 + c.g * 0.1192 + c.b * 0.9505
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  return [116 * f(Y) - 16, 500 * (f(X / 0.95047) - f(Y)), 200 * (f(Y) - f(Z / 1.08883))]
}
const deltaE = (a, b) => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) }
const over = (base, top, alpha) => `#${new THREE.Color(base).lerp(new THREE.Color(top), alpha).getHexString()}`

describe('Stage 7 학교 앞 마을 textured ground', () => {
  const { halfX, halfZ } = getStageBounds('stage7')
  const zones = EXPANSION_STAGES.stage7.layout.zonesUnits
  const ground = createVillageGround({ halfX, halfZ, zones })
  const meshes = ground.children.filter((n) => n.isMesh)
  const byName = (name) => ground.getObjectByName(`village-ground-${name}`)
  const zRange = (mesh) => { mesh.geometry.computeBoundingBox(); const b = mesh.geometry.boundingBox; return [b.min.z, b.max.z, b.min.x, b.max.x] }

  it('has every named surface (swap-friendly), including the road lettering', () => {
    expect(meshes.map((m) => m.name.replace('village-ground-', ''))).toEqual([...VILLAGE_GROUND_PIECES])
    expect(VILLAGE_SIGN_CELLS.map((c) => c.id)).toContain('roadZone')
  })

  it('no flat single-colour floor: every ground mesh carries a texture map (CC0 detail map or the sign atlas)', () => {
    for (const mesh of meshes) {
      expect(mesh.material.map, mesh.name).toBeTruthy()
      expect(mesh.geometry.attributes.uv, mesh.name).toBeTruthy()
    }
    const cc0 = new Set(['schoolyard-ground-track', 'schoolyard-ground-grass', 'schoolyard-ground-sand', 'schoolyard-ground-paving', 'schoolyard-ground-kerb'])
    for (const mesh of meshes.filter((m) => m.name !== 'village-ground-road-lettering')) expect(cc0.has(mesh.material.map.name), mesh.name).toBe(true)
  })

  it('is flat paint below the bus warning (y 0.03) and the telegraph decals, and covers far past the arena edges', () => {
    for (const mesh of meshes) {
      mesh.geometry.computeBoundingBox()
      const b = mesh.geometry.boundingBox
      expect(b.max.y - b.min.y, mesh.name).toBeLessThan(1e-6)
      expect(b.max.y, mesh.name).toBeLessThan(0.03)
    }
    const [z0, z1, x0, x1] = zRange(byName('outer-pavers'))
    expect(Math.min(-z0, z1)).toBeGreaterThan(halfZ + 20)
    expect(Math.min(-x0, x1)).toBeGreaterThan(halfX + 20)
  })

  it('roads follow the stage data zones (bus lanes A z −11 / B z +5, half-width 2) and run past both side edges', () => {
    const lanes = EXPANSION_STAGES.stage7.busHazard.lanes
    for (const [name, zone, lane] of [['road-a', zones.roadA, lanes.A], ['road-b', zones.roadB, lanes.B]]) {
      const [z0, z1, x0, x1] = zRange(byName(name))
      expect([z0, z1]).toEqual(zone)
      expect((z0 + z1) / 2).toBe(lane.zUnits)
      expect((z1 - z0) / 2).toBe(lane.roadHalfWidthUnits)
      expect(x0).toBeLessThan(-halfX - 10); expect(x1).toBeGreaterThan(halfX + 10)
    }
    // Road A is a muted dark brick red, road B a neutral grey asphalt.
    const [La, aa] = lab(VILLAGE_GROUND_COLORS.roadA), [Lb, ab, bb] = lab(VILLAGE_GROUND_COLORS.roadB)
    expect(aa).toBeGreaterThan(12); expect(La).toBeLessThan(40)
    expect(Math.hypot(ab, bb)).toBeLessThan(6)
    // Playground urethane + sand sit inside the playground (x −9.36…−3, z 8…16).
    const [uz0, , , ux1] = zRange(byName('playground-urethane'))
    expect(uz0).toBe(8); expect(ux1).toBe(-3)
  })

  it('crosswalk A at x 0 (3u wide) and crosswalk B at x −3: white bars inside the roads', () => {
    const pos = byName('paint-white').geometry.attributes.position, v = new THREE.Vector3()
    let barsA = 0, barsB = 0
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      if (Math.abs(v.x - 1.5) < 1e-6 && v.z > zones.roadA[0] && v.z < zones.roadA[1]) barsA++
      if (Math.abs(v.x + 1.5) < 1e-6 && v.z > zones.roadB[0] && v.z < zones.roadB[1]) barsB++
    }
    expect(barsA).toBeGreaterThanOrEqual(8) // ≥ 4 bars × 2 corners on the right edge
    expect(barsB).toBeGreaterThanOrEqual(8)
  })

  it('keeps the telegraph colour contrast on every walkable surface (ΔE76 of a 0.45 telegraph over the surface)', () => {
    const C = VILLAGE_GROUND_COLORS
    for (const key of ['paver', 'paverWall', 'paverPink', 'paverWarm', 'paverCool', 'roadA', 'roadB', 'roadBPatch', 'urethane', 'sand']) {
      expect(deltaE(C[key], over(C[key], TELEGRAPH_PALETTE.caution, 0.45)), `${key} yellow`).toBeGreaterThanOrEqual(19)
      expect(deltaE(C[key], over(C[key], TELEGRAPH_PALETTE.danger, 0.45)), `${key} red`).toBeGreaterThanOrEqual(19)
    }
    // Road A (the red one): a white or bright-red bus hatch reads far stronger than the muted red telegraph.
    expect(deltaE(C.roadA, over(C.roadA, '#FFFFFF', 0.45))).toBeGreaterThan(40)
    expect(deltaE(C.roadA, over(C.roadA, '#FF2A2A', 0.45))).toBeGreaterThan(40)
  })

  it('draws the highest opaque surface first and the outer pavers last, all before the plaza inlay (fill order)', () => {
    const opaque = meshes.filter((m) => m.name !== 'village-ground-road-lettering')
    const top = (m) => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox.max.y }
    // a surface that sits higher never draws after one under it, so the depth test drops the hidden lower pixels
    for (const a of opaque) for (const b of opaque) if (top(a) > top(b)) expect(a.renderOrder, `${a.name} before ${b.name}`).toBeLessThan(b.renderOrder)
    expect(Math.max(...opaque.map((m) => m.renderOrder))).toBe(byName('outer-pavers').renderOrder)
    expect(Math.max(...opaque.map((m) => m.renderOrder))).toBeLessThan(VILLAGE_PLAZA_INLAY_ORDER)
    for (const m of opaque) expect(m.material.depthWrite, m.name).toBe(true)
  })

  it('disposes its own geometry only', () => {
    const spies = meshes.map((m) => vi.spyOn(m.geometry, 'dispose'))
    disposeVillageGround(ground)
    for (const s of spies) expect(s).toHaveBeenCalled()
  })
})
