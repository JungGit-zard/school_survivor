// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { createExpansionEnvironment, disposeExpansionEnvironment } from './expansionEnvironment.js'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { MARKET_GROUND_COLORS, MARKET_GROUND_TILES_RENDER_ORDER, offsetPath, MARKET_PATH_HALF_WIDTH } from './marketGround.js'
import { GRASS_MEAN_LINEAR } from './schoolyardGround.js'
import { VILLAGE_PLAZA_COLORS } from './villageGroundDetail.js'
import { TELEGRAPH_PALETTE } from '../../lib/telegraphPalette.js'
import { getStageBounds } from '../../lib/stageConfig.js'

vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
  fillStyle: '', font: '', textAlign: '', textBaseline: '',
  fillRect() {}, clearRect() {}, fillText() {}, save() {}, restore() {}, translate() {}, rotate() {}, measureText: (t) => ({ width: t.length * 60 }),
})

// 2026-12-18: zones, worn patches and small dressing of the outdoor boards (groundPaint.js users).
const CASES = [['stage6', 'schoolyard-ground-detail', 2, 2900], ['stage7', 'village-ground-detail', 3, 3000], ['stage8', 'market-ground-detail', 2, 3000]]
describe('outdoor ground detail', () => {
  for (const [stageId, name, calls, budget] of CASES) it(`${stageId}: few draw calls, textured, flat or ankle-high, no outline stencil, disposed with the stage`, () => {
    const root = createExpansionEnvironment(stageId, getStageBounds(stageId))
    const group = root.children[root.children.length - 1] // appended last: saved Studio part paths do not move
    expect(group.name).toBe(name)
    expect(group.children).toHaveLength(calls)
    let triangles = 0
    const spies = []
    for (const mesh of group.children) {
      const g = mesh.geometry
      triangles += (g.index ? g.index.count : g.attributes.position.count) / 3
      g.computeBoundingBox()
      const scatter = /scatter/.test(mesh.name)
      expect(mesh.material.map, mesh.name).toBeTruthy()
      expect(mesh.material.transparent, mesh.name).toBe(false)
      expect(mesh.material.stencilWrite, mesh.name).toBe(false)
      expect(mesh.material.depthWrite, mesh.name).toBe(scatter)
      if (scatter) { expect(g.boundingBox.min.y, mesh.name).toBeGreaterThanOrEqual(-0.03); expect(g.boundingBox.max.y, mesh.name).toBeLessThan(0.34) }
      else { expect(g.boundingBox.max.y - g.boundingBox.min.y, mesh.name).toBeLessThan(1e-6); expect(g.boundingBox.max.y, mesh.name).toBeLessThan(0) }
      spies.push(vi.spyOn(g, 'dispose'))
    }
    expect(triangles).toBeLessThanOrEqual(budget)
    disposeExpansionEnvironment(root)
    for (const s of spies) expect(s).toHaveBeenCalledTimes(1)
  })

  it('worn patches fade into the real average tone of the lawn map', () => {
    const prov = JSON.parse(readFileSync(resolve(process.cwd(), 'src/assets/textures/schoolyard/PROVENANCE.json'), 'utf8'))
    expect([...GRASS_MEAN_LINEAR]).toEqual(prov.maps.grass.meanLinear)
  })

  it('red warnings stand out on the market path and the plaza walk (ΔE76 of a 0.5 red over the bricks)', () => {
    const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    const lab = (c) => {
      const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)), f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
      const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)
      return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
    }
    const contrast = (ground) => { const a = rgb(ground), p = lab(a), q = lab(a.map((v, i) => (v + rgb(TELEGRAPH_PALETTE.danger)[i]) / 2)); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) }
    for (const key of ['path', 'pathLight', 'pathDeep', 'pathBand', 'pathEdge']) expect(contrast(MARKET_GROUND_COLORS[key]), key).toBeGreaterThanOrEqual(20)
    for (const key of ['brick', 'brickLight', 'brickDeep', 'wedge', 'tan']) expect(contrast(VILLAGE_PLAZA_COLORS[key]), key).toBeGreaterThanOrEqual(20)
  })

  it('stage8: plot borders and gate lines are drawn before the stall tiles and lie below the path', () => {
    const root = createExpansionEnvironment('stage8', getStageBounds('stage8'))
    const underlay = root.getObjectByName('market-ground-underlay'), path = root.getObjectByName('market-ground-aisle-paving')
    expect(underlay.renderOrder).toBeLessThan(MARKET_GROUND_TILES_RENDER_ORDER)
    expect(path.geometry.attributes.position.getY(0) - underlay.geometry.attributes.position.getY(0)).toBeGreaterThanOrEqual(0.0029)
    // no kerb point strays into the path (the old grey spike at the bend)
    const samples = root.userData.marketGround.userData.streetPath, off = MARKET_PATH_HALF_WIDTH
    for (const s of [-1, 1]) for (const [x, z] of offsetPath(samples, s * off)) expect(Math.min(...samples.map((p) => Math.hypot(p.x - x, p.z - z)))).toBeGreaterThan(off - 0.03)
    disposeExpansionEnvironment(root)
  })
})
