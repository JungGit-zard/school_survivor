import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { EXPANSION_STAGES } from '../lib/expansionContent.js'
import {
  VILLAGE_BUS_COLORS, VILLAGE_BUS_LAMPS, VILLAGE_BUS_LIVERY, VILLAGE_BUS_MODEL_LENGTH, VILLAGE_BUS_MODEL_WIDTH, VILLAGE_BUS_PARTS,
  VILLAGE_BUS_PROFILE, VILLAGE_BUS_WHEELS, getVillageBusGeometries, getVillageBusMaterials, villageBusWheelSpin,
} from './VillageBusModel.jsx'

const cfg = EXPANSION_STAGES.stage7.busHazard
const source = readFileSync(new URL('./VillageBusModel.jsx', import.meta.url), 'utf8')
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3
const box = (g) => { g.computeBoundingBox(); return g.boundingBox.clone() }
const part = (list, key) => list.find((p) => p[0] === key)

// 모델 전체(차체 · 외곽선 헐 · 램프 · 두 차축)의 로컬 경계 상자. 차축 그룹은 (0, 반지름, z)에 놓인다.
function wholeBusBox() {
  const g = getVillageBusGeometries()
  const b = box(g.body).union(box(g.bodyHull)).union(box(g.lamps))
  for (const { z } of [VILLAGE_BUS_WHEELS.front, VILLAGE_BUS_WHEELS.rear]) {
    b.union(box(g.axle).translate(new THREE.Vector3(0, VILLAGE_BUS_WHEELS.radius, z)))
  }
  return b
}

describe('Stage 7 yellow academy bus model', () => {
  it('fits inside the gameplay hitbox footprint (busLengthUnits x busWidthUnits), outlines included, and fills it', () => {
    expect(VILLAGE_BUS_MODEL_LENGTH).toBe(cfg.busLengthUnits)
    expect(VILLAGE_BUS_MODEL_WIDTH).toBe(cfg.busWidthUnits)
    const b = wholeBusBox()
    expect(b.max.x).toBeLessThanOrEqual(cfg.busWidthUnits / 2)
    expect(b.min.x).toBeGreaterThanOrEqual(-cfg.busWidthUnits / 2)
    expect(b.max.z).toBeLessThanOrEqual(cfg.busLengthUnits / 2)
    expect(b.min.z).toBeGreaterThanOrEqual(-cfg.busLengthUnits / 2)
    // the visible bus covers the hitbox (no invisible margin the player could be hit by)
    expect(b.max.x - b.min.x).toBeGreaterThan(cfg.busWidthUnits * 0.9)
    expect(b.max.z - b.min.z).toBeGreaterThan(cfg.busLengthUnits * 0.95)
    // wheels sit on the ground; a stubby cartoon minibus, taller than a zombie (~1.4) but not a double-decker
    expect(b.min.y).toBeGreaterThanOrEqual(-0.01)
    expect(b.min.y).toBeLessThan(0.01)
    expect(b.max.y).toBeGreaterThan(1.8)
    expect(b.max.y).toBeLessThan(2.2)
  })

  it('has the minibus silhouette: short nose, raked windshield, rounded roof, wheel arches', () => {
    const roofY = Math.max(...VILLAGE_BUS_PROFILE.map(([, y]) => y))
    const front = VILLAGE_BUS_PROFILE.filter(([z]) => z > 1.6)
    const noseTop = Math.max(...front.filter(([z]) => z > 1.8).map(([, y]) => y))
    expect(noseTop).toBeLessThan(roofY * 0.6) // short low hood in front of the windshield
    const ws = part(VILLAGE_BUS_PARTS, 'windshield')
    expect(ws[4][0]).toBeLessThan(-0.2) // windshield leans back
    expect(ws[2][0]).toBeGreaterThan(1.4)
    // two wheel arches cut into the bottom edge, around the axles
    for (const { z } of [VILLAGE_BUS_WHEELS.front, VILLAGE_BUS_WHEELS.rear]) {
      const archTop = Math.max(...VILLAGE_BUS_PROFILE.filter(([pz, py]) => Math.abs(pz - z) < 0.05 && py < 1.2).map(([, y]) => y))
      expect(archTop).toBeGreaterThan(VILLAGE_BUS_WHEELS.radius * 2)
      expect(archTop).toBeLessThan(1)
    }
  })

  it('carries the school-bus details: window row, dark skirt, stop arm, door, mirrors, lamps and roof markers', () => {
    expect(part(VILLAGE_BUS_LIVERY, 'sideGlass')[1]).toBe('glass')
    expect(VILLAGE_BUS_LIVERY.filter((p) => p[0].startsWith('pillar')).length).toBeGreaterThanOrEqual(3)
    expect(VILLAGE_BUS_LIVERY.filter((p) => p[1] === 'skirt')).toHaveLength(3)
    // stop arm on the driver (+X, left) side, door on the kerb (-X, right) side
    expect(part(VILLAGE_BUS_PARTS, 'stopSign')[3][0]).toBeGreaterThan(0)
    expect(part(VILLAGE_BUS_PARTS, 'stopSign')[2][3]).toBe(8) // octagon
    expect(part(VILLAGE_BUS_PARTS, 'doorFrameMid')[3][0]).toBeLessThan(0)
    for (const key of ['mirrorL', 'mirrorR', 'grille', 'bumperFront', 'bumperRear', 'rearGlass', 'rearPlate', 'roofAc']) expect(part(VILLAGE_BUS_PARTS, key)).toBeTruthy()
    for (const key of ['headlightL', 'headlightR', 'tailLightL', 'tailLightR', 'markerFrontRedL', 'markerFrontAmberR', 'markerRearRedR', 'markerRearAmberL']) {
      expect(part(VILLAGE_BUS_LAMPS, key)).toBeTruthy()
    }
    expect(VILLAGE_BUS_COLORS.yellow >> 16).toBeGreaterThan(0xe0)
    // shape only: no text, wordmarks or brand decals
    expect(source).not.toMatch(/fillText|<Text|TextGeometry|wordmark/i)
  })

  it('spins the wheels forward with speed (top of the tyre moves +Z)', () => {
    const a = villageBusWheelSpin(cfg.speedUnitsPerSec, 1 / 60)
    expect(a).toBeCloseTo(cfg.speedUnitsPerSec / VILLAGE_BUS_WHEELS.radius / 60, 9)
    const top = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), a)
    expect(top.z).toBeGreaterThan(0)
    expect(villageBusWheelSpin(0, 1)).toBe(0)
    const runtime = readFileSync(new URL('./VillageBus.jsx', import.meta.url), 'utf8')
    expect(runtime).toContain('<VillageBusModel speed={cfg.speedUnitsPerSec} />')
  })

  it('stays within a low polygon and draw-call budget and builds geometry once', () => {
    const g = getVillageBusGeometries()
    expect(getVillageBusGeometries()).toBe(g)
    const total = tris(g.body) + tris(g.bodyHull) + tris(g.lamps) + 2 * tris(g.axle)
    expect(total).toBeLessThan(6000)
    // 5 meshes: body, body outline, lamps, front axle, rear axle (the old box placeholder was 18)
    expect(source.match(/<mesh /g)).toHaveLength(5)
    expect(source).not.toMatch(/<(pointLight|spotLight|rectAreaLight|sprite)/)
    expect(source).not.toMatch(/<(planeGeometry|boxGeometry|sphereGeometry|cylinderGeometry)/)
  })
})

describe('Stage 7 bus model materials', () => {
  // vitest runs in node: give toon.js a tiny canvas so the shared toon gradient can be built.
  beforeAll(() => {
    const ctx = { fillRect: () => {}, set fillStyle(_) {} }
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) })
  })
  afterAll(() => vi.unstubAllGlobals())

  it('shares three module-level materials across every bus and every mesh', () => {
    const m = getVillageBusMaterials()
    expect(getVillageBusMaterials()).toBe(m)
    expect(Object.keys(m).sort()).toEqual(['body', 'lamp', 'outline'])
    expect(m.body).toBeInstanceOf(THREE.MeshToonMaterial)
    expect(m.body.vertexColors).toBe(true)
    expect(m.body.gradientMap).toBeTruthy()
    expect(m.lamp.vertexColors).toBe(true)
    expect(m.outline.side).toBe(THREE.BackSide)
    // the outline only draws outside the toon pixels (stencil), and only the body carries a hull
    expect(m.body.stencilWrite && m.lamp.stencilWrite).toBe(true)
    expect(m.outline.stencilFunc).toBe(THREE.NotEqualStencilFunc)
    // every rendered mesh uses one of the shared materials; nothing is created or disposed per instance
    const used = [...source.matchAll(/<mesh [^>]*material=\{([^}]+)\}/g)].map((x) => x[1])
    expect(used).toHaveLength(5)
    for (const u of used) expect(['mats.body', 'mats.outline', 'mats.lamp']).toContain(u)
    const component = source.slice(source.indexOf('export default function VillageBusModel'))
    expect(component).not.toMatch(/new THREE\.|useMemo|\.dispose\(\)/)
    expect(source.match(/material=\{mats\.outline\}/g)).toHaveLength(1)
  })
})
