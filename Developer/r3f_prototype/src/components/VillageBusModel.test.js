import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { EXPANSION_STAGES } from '../lib/expansionContent.js'
import {
  VILLAGE_BUS_BLINK, VILLAGE_BUS_BLINK_LAMPS, VILLAGE_BUS_COLORS, VILLAGE_BUS_DECALS, VILLAGE_BUS_LAMPS, VILLAGE_BUS_LIVERY,
  VILLAGE_BUS_MODEL_LENGTH, VILLAGE_BUS_MODEL_WIDTH, VILLAGE_BUS_PARTS, VILLAGE_BUS_PLATE_TEXT, VILLAGE_BUS_PROFILE, VILLAGE_BUS_PUFF_COUNT,
  VILLAGE_BUS_SIGN_TEXT, VILLAGE_BUS_SWAY, VILLAGE_BUS_WHEELS, getVillageBusGeometries, getVillageBusMaterials, villageBusBlinkOn,
  villageBusPuff, villageBusSway, villageBusWheelSpin,
} from './VillageBusModel.jsx'

const cfg = EXPANSION_STAGES.stage7.busHazard
const source = readFileSync(new URL('./VillageBusModel.jsx', import.meta.url), 'utf8')
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3
const box = (g) => { g.computeBoundingBox(); return g.boundingBox.clone() }
const part = (list, key) => list.find((p) => p[0] === key)

// 모델 전체(차체 · 외곽선 헐 · 램프 · 깜빡이 · 글자 판 · 두 차축)의 로컬 경계 상자. 차축 그룹은 (0, 반지름, z)에 놓인다.
// 배기 연기는 효과라 판정 상자 밖 뒤로 흩어질 수 있다(경계 상자 제외).
function wholeBusBox() {
  const g = getVillageBusGeometries()
  const b = box(g.body).union(box(g.bodyHull)).union(box(g.lamps)).union(box(g.blink)).union(box(g.decals))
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

  it('carries the Korean academy-van details: glass band with riders, dark skirt, stop arm, sliding door, mirrors, lamps and roof light bars', () => {
    expect(part(VILLAGE_BUS_LIVERY, 'sideGlass')[1]).toBe('glass')
    expect(VILLAGE_BUS_LIVERY.filter((p) => p[0].startsWith('pillar')).length).toBeGreaterThanOrEqual(3)
    expect(VILLAGE_BUS_LIVERY.filter((p) => p[1] === 'skirt')).toHaveLength(3)
    // seats and children seen through the windows
    expect(VILLAGE_BUS_LIVERY.filter((p) => p[1] === 'seat').length).toBeGreaterThanOrEqual(3)
    expect(VILLAGE_BUS_LIVERY.filter((p) => p[1] === 'skin').length).toBeGreaterThanOrEqual(3)
    // stop arm (red octagon, folded flat) on the driver (+X, left) side, sliding door on the kerb (-X, right) side
    expect(part(VILLAGE_BUS_PARTS, 'stopSign')[3][0]).toBeGreaterThan(0)
    expect(part(VILLAGE_BUS_PARTS, 'stopSign')[2][3]).toBe(8) // octagon
    expect(part(VILLAGE_BUS_PARTS, 'doorHandle')[3][0]).toBeLessThan(0)
    for (const key of ['mirrorL', 'mirrorR', 'grille', 'bumperFront', 'bumperRear', 'rearGlass', 'rearPlate', 'roofAc', 'lightBar0', 'lightBar1', 'tailpipe']) {
      expect(part(VILLAGE_BUS_PARTS, key)).toBeTruthy()
    }
    for (const key of ['headlightL', 'headlightR', 'tailLightL', 'tailLightR']) expect(part(VILLAGE_BUS_LAMPS, key)).toBeTruthy()
    // roof bars front and rear: outer red (off while driving), inner amber flashers that blink with the hazards
    for (const key of ['markerRed0L', 'markerRed1R']) expect(part(VILLAGE_BUS_PARTS, key)).toBeTruthy()
    for (const key of ['markerAmber0L', 'markerAmber0R', 'markerAmber1L', 'markerAmber1R', 'turnFrontL', 'turnRearR', 'sideRepeaterL']) {
      expect(part(VILLAGE_BUS_BLINK_LAMPS, key)[5]).toBe('amber')
    }
    expect(VILLAGE_BUS_COLORS.yellow >> 16).toBeGreaterThan(0xe0)
  })

  it('signs: a made-up academy name on both sides, child-protection stickers front and rear, no real brand', () => {
    for (const key of ['signL', 'signR', 'stickerFront', 'stickerRear', 'plateRear']) expect(part(VILLAGE_BUS_DECALS, key)).toBeTruthy()
    // the side signs face outward on each side and sit between the wheel arches
    expect(part(VILLAGE_BUS_DECALS, 'signL')[3][0]).toBeGreaterThan(0)
    expect(part(VILLAGE_BUS_DECALS, 'signR')[3][0]).toBeLessThan(0)
    for (const key of ['signL', 'signR']) {
      const [, , [w], [, , z]] = part(VILLAGE_BUS_DECALS, key)
      expect(z + w / 2).toBeLessThan(VILLAGE_BUS_WHEELS.front.z - 0.5)
      expect(z - w / 2).toBeGreaterThan(VILLAGE_BUS_WHEELS.rear.z + 0.5)
    }
    expect(VILLAGE_BUS_SIGN_TEXT).toBe('도토리 학원')
    expect(VILLAGE_BUS_PLATE_TEXT).toBe('어린이 보호차량')
    // text is drawn at runtime on one canvas atlas; no maker names, wordmarks, logos or image assets
    expect(source).not.toMatch(/현대|기아|쏠라티|스타렉스|카운티|Hyundai|Kia|Solati|Starex|County|Benz|wordmark|logo|\.png|\.jpg|TextGeometry|<Text/i)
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

  it('sways, blinks and puffs with pure allocation-free helpers', () => {
    // body bounce only lifts (never sinks into the road) and the roll stays small
    for (let t = 0; t < 3; t += 0.05) {
      const s = villageBusSway(t)
      expect(s.y).toBeGreaterThanOrEqual(0)
      expect(s.y).toBeLessThanOrEqual(VILLAGE_BUS_SWAY.bounce + 1e-9)
      expect(Math.abs(s.roll)).toBeLessThanOrEqual(VILLAGE_BUS_SWAY.roll + 1e-9)
    }
    expect(villageBusSway(0.3)).toBe(villageBusSway(0.7)) // same scratch object, no per-frame allocation
    // hazards: on for the first part of each period, then off
    expect(villageBusBlinkOn(0.01)).toBe(true)
    expect(villageBusBlinkOn(VILLAGE_BUS_BLINK.onSec + 0.01)).toBe(false)
    expect(villageBusBlinkOn(VILLAGE_BUS_BLINK.periodSec + 0.01)).toBe(true)
    // exhaust: starts at the tailpipe behind the bus, trails backwards, grows then fades
    const p = { ...villageBusPuff(0, 0, cfg.speedUnitsPerSec) }
    expect(p.z).toBeLessThan(-cfg.busLengthUnits / 2 + 0.1)
    const late = { ...villageBusPuff(0, 0.3, cfg.speedUnitsPerSec) }
    expect(late.z).toBeLessThan(p.z)
    expect(late.y).toBeGreaterThan(p.y)
    expect(villageBusPuff(0, 0.499, cfg.speedUnitsPerSec).s).toBeLessThan(0.05)
    expect(villageBusPuff(1, 0, 8)).toBe(villageBusPuff(2, 0, 8))
  })

  it('stays within a low polygon and draw-call budget and builds geometry once', () => {
    const g = getVillageBusGeometries()
    expect(getVillageBusGeometries()).toBe(g)
    const total = tris(g.body) + tris(g.bodyHull) + tris(g.lamps) + tris(g.blink) + tris(g.decals) + 2 * tris(g.axle) + VILLAGE_BUS_PUFF_COUNT * tris(g.puff)
    expect(total).toBeLessThan(6000)
    // 8 draw calls: body, body outline, lamps, blink lamps, sign decals, exhaust (one instanced mesh), front axle, rear axle
    expect(source.match(/<mesh /g)).toHaveLength(7)
    expect(source.match(/<instancedMesh /g)).toHaveLength(1)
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

  it('shares module-level materials across every bus and every mesh', () => {
    const m = getVillageBusMaterials()
    expect(getVillageBusMaterials()).toBe(m)
    expect(Object.keys(m).sort()).toEqual(['blink', 'body', 'decal', 'lamp', 'outline', 'puff'])
    expect(m.body).toBeInstanceOf(THREE.MeshToonMaterial)
    expect(m.body.vertexColors).toBe(true)
    expect(m.body.gradientMap).toBeTruthy()
    expect(m.decal).toBeInstanceOf(THREE.MeshToonMaterial)
    expect(m.decal.alphaTest).toBeGreaterThan(0)
    expect(m.lamp.vertexColors && m.blink.vertexColors).toBe(true)
    expect(m.blink).not.toBe(m.lamp) // only the hazard lamps dim, the headlights stay lit
    expect(m.puff).toBeInstanceOf(THREE.MeshToonMaterial)
    expect(m.outline.side).toBe(THREE.BackSide)
    // the outline only draws outside the toon pixels (stencil), and only the body carries a hull (no outline on the exhaust effect)
    expect(m.body.stencilWrite && m.lamp.stencilWrite && m.blink.stencilWrite && m.decal.stencilWrite).toBe(true)
    expect(m.outline.stencilFunc).toBe(THREE.NotEqualStencilFunc)
    // every rendered mesh uses one of the shared materials; nothing is created or disposed per instance
    const used = [...source.matchAll(/<mesh [^>]*material=\{([^}]+)\}/g)].map((x) => x[1])
    expect(used).toHaveLength(7)
    for (const u of used) expect(['mats.body', 'mats.outline', 'mats.lamp', 'mats.blink', 'mats.decal']).toContain(u)
    expect(source).toContain('args={[geo.puff, mats.puff, VILLAGE_BUS_PUFF_COUNT]}')
    const component = source.slice(source.indexOf('export default function VillageBusModel'))
    expect(component).not.toMatch(/new THREE\.|useMemo|\.dispose\(\)/)
    expect(source.match(/material=\{mats\.outline\}/g)).toHaveLength(1)
  })
})
