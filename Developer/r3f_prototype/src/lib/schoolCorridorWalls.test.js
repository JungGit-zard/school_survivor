import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { buildSchoolCorridorWalls, CORRIDOR_WALL, SCHOOL_CORRIDOR_LAYOUT } from './schoolCorridorWalls.js'
import { buildTerrazzoTexture, TERRAZZO, terrazzoRepeat } from './terrazzoFloor.js'
import { getStageBounds, STAGE_CONFIGS } from './stageConfig.js'
import { CORRIDOR_SUN, getIndoorFloorLayout } from './indoorFloorArt.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { CORRIDOR_DOORS } from '../components/Stage2CorridorDecor.jsx'
import { FLOOR_SURFACES, ROOM_WALLS } from '../components/ClassroomFloor.jsx'

const stageId = 'stage2'
const bounds = getStageBounds(stageId)

describe('named room looks come from stage data', () => {
  it('every stage that names a floor surface or room walls names one that exists', () => {
    for (const [id, config] of Object.entries(STAGE_CONFIGS)) {
      if (config.floorSurface) expect(FLOOR_SURFACES[config.floorSurface], id).toBeTruthy()
      if (config.roomWalls) expect(ROOM_WALLS[config.roomWalls], id).toBeTypeOf('function')
    }
    expect(STAGE_CONFIGS.stage2).toMatchObject({ floorSurface: 'terrazzo', roomWalls: 'schoolCorridor' })
  })
})

describe('school corridor walls', () => {
  const geometry = buildSchoolCorridorWalls({ ...bounds, stageId })
  const p = geometry.attributes.position

  it('is one small mesh', () => {
    expect(geometry.index.count / 3).toBeLessThan(9000)
    for (const v of p.array) if (!Number.isFinite(v)) throw new Error('not finite')
  })

  it('stands on the map edge: nothing reaches into the room except hanging signs above every head', () => {
    const player = getPlayerMovementBounds(stageId)
    for (let i = 0; i < p.count; i += 1) {
      const inside = bounds.halfX - Math.abs(p.getX(i))
      expect(Math.abs(p.getZ(i))).toBeLessThanOrEqual(bounds.halfZ + 1e-5)
      if (inside > CORRIDOR_WALL.reachMax + 1e-5) {
        expect(p.getY(i)).toBeGreaterThan(CORRIDOR_WALL.signMinY)
        expect(Math.abs(p.getX(i))).toBeGreaterThan(player.maxX)
      }
    }
  })

  it('faces the corridor: every wall front points at the middle, every sign at the camera', () => {
    const n = geometry.attributes.normal
    let fronts = 0
    for (let i = 0; i < p.count; i += 1) {
      if (Math.abs(n.getX(i)) > 0.9) { fronts += 1; expect(Math.sign(n.getX(i))).toBe(-Math.sign(p.getX(i))) }
      expect(n.getY(i)).toBeGreaterThanOrEqual(-1e-6)
      if (bounds.halfX - Math.abs(p.getX(i)) > CORRIDOR_WALL.reachMax + 1e-5) expect(n.getZ(i)).toBeGreaterThan(0.5)
    }
    expect(fronts).toBeGreaterThan(100)
  })

  it('leaves the existing open classroom doors uncovered and gives every door a class sign', () => {
    for (const { side, z } of CORRIDOR_DOORS) {
      const L = SCHOOL_CORRIDOR_LAYOUT[side]
      const near = (list, half) => (list ?? []).filter((c) => Math.abs(c - z) < half + 0.63)
      expect([near(L.window, 1.28), near(L.slide, 1), near(L.rack, 1.1), near(L.board, 1.05), near(L.hydrant, 0.42), near(L.fountain, 0.8), near(L.pilaster, 0.24), near(L.highWindow, 1.05)].flat(), `${side} ${z}`).toEqual([])
      expect(L.sign.some(([c]) => Math.abs(c - z) < 1.3), `${side} ${z}`).toBe(true)
    }
    for (const z of SCHOOL_CORRIDOR_LAYOUT.right.slide) expect(SCHOOL_CORRIDOR_LAYOUT.right.sign.some(([c]) => Math.abs(c - z) < 1.3)).toBe(true)
  })
})

describe('corridor floor', () => {
  it('lays the window light down the whole corridor, at least two windows inside the spawn view', () => {
    const starts = Array.from({ length: CORRIDOR_SUN.count }, (_, i) => CORRIDOR_SUN.first + i * CORRIDOR_SUN.period)
    expect(starts[0]).toBeLessThan(-bounds.halfZ)
    expect(starts.at(-1) + CORRIDOR_SUN.period).toBeGreaterThan(bounds.halfZ)
    expect(starts.filter((z) => z > -8 && z + CORRIDOR_SUN.width < 8).length).toBeGreaterThanOrEqual(2)
    expect(CORRIDOR_SUN.period - CORRIDOR_SUN.width).toBeGreaterThan(1)
  })

  it('has no strong colour on the floor: grey stone, brown skirting, muted guide line', () => {
    const hsl = {}
    for (const { tint } of getIndoorFloorLayout(stageId).zones) expect(new THREE.Color(tint).getHSL(hsl, THREE.SRGBColorSpace).s).toBeLessThan(0.2)
    for (const hex of [...TERRAZZO.slabTones, TERRAZZO.joint]) expect(new THREE.Color(hex).getHSL(hsl, THREE.SRGBColorSpace).s).toBeLessThan(0.05)
  })

  it('leaves no sign under Rosari at the start: no arrow or guide dash near the middle', () => {
    const { decals } = getIndoorFloorLayout(stageId)
    for (const d of decals) if (Array.isArray(d)) expect(Math.hypot(d[1], d[2])).toBeGreaterThan(3)
  })

  describe('terrazzo canvas', () => {
    afterEach(() => vi.unstubAllGlobals())
    it('repeats without a seam and draws the same stones every time', () => {
      const run = () => {
        const calls = []
        const ctx = { fillStyle: '', fillRect: (...a) => calls.push(a), beginPath() {}, moveTo: (...a) => calls.push(a), lineTo() {}, closePath() {}, fill() {} }
        vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
        const texture = buildTerrazzoTexture({ width: 200, depth: 200 })
        return { calls, texture }
      }
      const a = run()
      expect(a.calls).toEqual(run().calls)
      expect(a.texture.wrapS).toBe(THREE.RepeatWrapping)
      expect(a.texture.colorSpace).toBe(THREE.SRGBColorSpace)
      expect(terrazzoRepeat({ width: 9.6, depth: 4.8 })).toEqual({ x: 2, z: 1 })
      const chips = TERRAZZO.chips.reduce((n, [, count]) => n + count, 0)
      expect(a.calls.filter((c) => c.length === 2).length).toBeGreaterThan(chips) // 가장자리 조각은 반대쪽에도 그린다
    })
  })
})
