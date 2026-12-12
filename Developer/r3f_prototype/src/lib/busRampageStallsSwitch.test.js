// 버스 판 노점 3개(부서짐) + 노란 학원 버스 갈아타기 — 순수 시뮬레이션(lib/busRampage.js) 시험.
// Terry 2026-12-12 「버스게임에 노점 3개정도 배치하고 버스가 받으면 뿌서지게 만들어」 · 「이미 게임에 지나가는 노란버스도 스테이지에 배치해서 갈아탈 수 있게 만들어」.
import { describe, expect, it } from 'vitest'
import {
  BUS_RAMPAGE, BUS_RAMPAGE_EXTRA_STALLS, RAMPAGE_BUSES, RAMPAGE_BUS_HALF_LENGTH, RAMPAGE_BUS_HALF_WIDTH,
  createRampageSim, getRampageBoard, rampageRectsOverlap, stepRampageSim,
} from './busRampage.js'
import { EXPANSION_STAGES } from './expansionContent.js'
import { ROAD_ZOMBIE_TYPE_CODE } from './roadZombieRoster.js'

const DT = 1 / 60
const BOARD = getRampageBoard()
const S7 = EXPANSION_STAGES.stage7
const PHONE = { halfWidth: 2.95, up: 12.4, down: 7.2 }
const STALL = { x: 0, z: 6, halfX: 1.25, halfZ: 0.8 }

function bare(opts = {}) {
  return createRampageSim({
    bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 }, obstacles: [], seed: 1, start: { x: 0, z: 0, heading: 0 },
    cfg: { ...BUS_RAMPAGE, spawnBudget: 0, durationSec: 999 }, ...opts,
  })
}
function drive(sim, input, sec, each = null) {
  for (let t = 0; t < sec - 1e-9; t += DT) { stepRampageSim(sim, input, DT, PHONE); each?.(sim) }
  return sim
}
const busRect = (sim) => [sim.busX, sim.busZ, sim.busHeading, sim.busHalfW, sim.busHalfL]
const parkedRect = (sim) => { const p = RAMPAGE_BUSES[1 - sim.drivenBus]; return [sim.parkedX, sim.parkedZ, sim.parkedHeading, p.halfW, p.halfL] }
const rectOf = (o) => [o.x, o.z, 0, o.halfX, o.halfZ]
const overlap = (a, b, pad = 0) => rampageRectsOverlap(...a, ...b, pad)
// The sim keeps the bus body (three circles of radius halfW along its length — the shape it resolves with) outside blocking boxes.
function pointRectDist(px, pz, [cx, cz, h, w, l]) {
  const c = Math.cos(h), s = Math.sin(h), dx = px - cx, dz = pz - cz
  const a = dx * c - dz * s, b = dx * s + dz * c
  return Math.hypot(Math.max(0, Math.abs(a) - w), Math.max(0, Math.abs(b) - l))
}
function busClearOf(sim, rect, tol = 0.05) {
  const fx = Math.sin(sim.busHeading), fz = Math.cos(sim.busHeading), off = sim.busHalfL - sim.busHalfW
  for (const k of [-1, 0, 1]) if (pointRectDist(sim.busX + fx * off * k, sim.busZ + fz * off * k, rect) < sim.busHalfW - tol) return false
  return true
}

describe('bus round stalls — placement', () => {
  it('three stalls: the Stage 7 village stall (same spot, same model) + two bus-round carts, with block units', () => {
    expect(BOARD.stalls).toHaveLength(3)
    const village = S7.layout.breakables[0]
    expect(BOARD.stalls[0]).toEqual({ id: village.id, model: 'mascot', x: village.xUnits, z: village.zUnits, halfX: village.halfXUnits, halfZ: village.halfZUnits })
    expect(BOARD.stalls.slice(1)).toEqual(BUS_RAMPAGE_EXTRA_STALLS)
    for (const s of BUS_RAMPAGE_EXTRA_STALLS) {
      expect(s.model).toBe('classic')
      for (const k of ['x', 'z', 'halfX', 'halfZ']) expect(s[`${k}Blocks`]).toBeCloseTo(s[k] / 4, 9)
    }
    expect(new Set(BOARD.stalls.map((s) => s.id)).size).toBe(3)
  })
  it('no stall overlaps a fixed obstacle, another stall, the start bus or the parked school bus', () => {
    const start = [BUS_RAMPAGE.start.x, BUS_RAMPAGE.start.z, BUS_RAMPAGE.start.heading, RAMPAGE_BUS_HALF_WIDTH, RAMPAGE_BUS_HALF_LENGTH]
    const p = BUS_RAMPAGE.parkedBus
    const parked = [p.x, p.z, p.heading, RAMPAGE_BUSES[1].halfW, RAMPAGE_BUSES[1].halfL]
    for (const [i, s] of BOARD.stalls.entries()) {
      for (const o of BOARD.obstacles) expect(overlap(rectOf(s), rectOf(o), 0.5)).toBe(false)
      for (const t of BOARD.stalls.slice(i + 1)) expect(Math.hypot(s.x - t.x, s.z - t.z)).toBeGreaterThan(6) // spread out
      expect(overlap(start, rectOf(s), 3)).toBe(false) // well clear of where the round begins
      expect(overlap(parked, rectOf(s), 2)).toBe(false)
    }
    for (const o of BOARD.obstacles) expect(overlap(parked, rectOf(o), 0.5)).toBe(false)
    expect(overlap(start, parked, 3)).toBe(false)
  })
  it('every stall and the parked bus can be reached by the bus body from inside the movement bounds', () => {
    const b = BOARD.bounds
    const reach = (x, z, rect) => {
      const cx = Math.max(b.minX, Math.min(b.maxX, x)), cz = Math.max(b.minZ, Math.min(b.maxZ, z))
      return [0, Math.PI / 2].some((h) => overlap([cx, cz, h, RAMPAGE_BUS_HALF_WIDTH, RAMPAGE_BUS_HALF_LENGTH], rect))
    }
    for (const s of BOARD.stalls) expect(reach(s.x, s.z, rectOf(s))).toBe(true)
    const p = BUS_RAMPAGE.parkedBus
    expect(reach(p.x, p.z, [p.x, p.z, p.heading, RAMPAGE_BUSES[1].halfW, RAMPAGE_BUSES[1].halfL])).toBe(true)
  })
})

describe('bus round stalls — breaking', () => {
  it('breaks the instant the bus body touches it; the bus is neither stopped, slowed nor pushed', () => {
    const sim = bare({ stalls: [STALL] })
    const control = bare()
    sim.busSpeed = control.busSpeed = BUS_RAMPAGE.topSpeed
    let brokeAt = -1
    for (let k = 0; k < 120; k += 1) {
      const before = overlap(busRect(sim), rectOf(STALL))
      stepRampageSim(sim, { x: 0, z: 1 }, DT, PHONE)
      stepRampageSim(control, { x: 0, z: 1 }, DT, PHONE)
      if (sim.stallBreakCount) {
        expect(brokeAt).toBe(-1) // one event, once
        expect(before).toBe(false)
        expect(overlap(busRect(sim), rectOf(STALL))).toBe(true)
        expect(sim.stallBreakIndex[0]).toBe(0)
        brokeAt = k
      }
      expect(sim.busX).toBe(control.busX)
      expect(sim.busZ).toBe(control.busZ)
      expect(sim.busSpeed).toBe(control.busSpeed)
    }
    expect(brokeAt).toBeGreaterThan(0)
    expect(sim.stallBroken[0]).toBe(1)
    expect(sim.stallsBroken).toBe(1)
    expect(sim.stallHitVZ[0]).toBeCloseTo(BUS_RAMPAGE.topSpeed, 6) // debris flies the way the bus drove
    expect(sim.kills).toBe(0) // no points for a stall
  })
  it('a hair short does not break it; a side swipe does', () => {
    const gap = (g) => { const s = bare({ stalls: [STALL], start: { x: 0, z: STALL.z - STALL.halfZ - RAMPAGE_BUS_HALF_LENGTH - g, heading: 0 } }); stepRampageSim(s, null, DT, PHONE); return s.stallBroken[0] }
    expect(gap(0.02)).toBe(0)
    expect(gap(-0.02)).toBe(1)
    const side = bare({ stalls: [STALL], start: { x: STALL.x + STALL.halfX + RAMPAGE_BUS_HALF_WIDTH - 0.05, z: STALL.z, heading: 0 } })
    stepRampageSim(side, null, DT, PHONE)
    expect(side.stallBroken[0]).toBe(1)
  })
  it('zombies cannot walk through an intact stall (they slide round it), and walk straight through once it is broken', () => {
    const r = BUS_RAMPAGE.zombieRadius
    const intact = bare({ stalls: [STALL] })
    intact.zAlive[0] = 1; intact.aliveCount = 1; intact.zType[0] = ROAD_ZOMBIE_TYPE_CODE; intact.zSpeed[0] = 1; intact.zx[0] = 0; intact.zz[0] = 9
    let maxSide = 0, tIntact = 0
    while (!intact.kills && tIntact < 20) {
      stepRampageSim(intact, null, DT, PHONE); tIntact += DT
      if (!intact.zAlive[0]) break
      const dx = Math.max(0, Math.abs(intact.zx[0] - STALL.x) - STALL.halfX), dz = Math.max(0, Math.abs(intact.zz[0] - STALL.z) - STALL.halfZ)
      expect(Math.hypot(dx, dz)).toBeGreaterThan(r - 1e-3)
      maxSide = Math.max(maxSide, Math.abs(intact.zx[0]))
    }
    expect(intact.kills).toBe(1) // head-on into the face: it slides off the end instead of pinning
    expect(maxSide).toBeGreaterThan(STALL.halfX) // went round, not through
    const broken = bare({ stalls: [STALL] })
    broken.stallBroken[0] = 1
    broken.zAlive[0] = 1; broken.aliveCount = 1; broken.zType[0] = ROAD_ZOMBIE_TYPE_CODE; broken.zSpeed[0] = 1; broken.zx[0] = 0; broken.zz[0] = 9
    let tBroken = 0
    while (!broken.kills && tBroken < 20) { stepRampageSim(broken, null, DT, PHONE); tBroken += DT; if (broken.zAlive[0]) expect(Math.abs(broken.zx[0])).toBeLessThan(1e-6) }
    expect(broken.kills).toBe(1) // straight through the wreck
    expect(tBroken).toBeLessThan(tIntact)
  })
  it('stalls never block the bus (only fixed props do)', () => {
    const sim = bare({ stalls: [{ x: 0, z: 3, halfX: 4, halfZ: 4 }] })
    drive(sim, { x: 0, z: 1 }, 2)
    expect(sim.busZ).toBeGreaterThan(8)
  })
})

describe('school bus — switching', () => {
  const PARK = { x: 0, z: 7, heading: Math.PI / 2 }
  const Y = RAMPAGE_BUSES[1]
  it('the school bus is the Stage 7 H07 box (4 × 2 u), clearly bigger than the village bus', () => {
    expect(Y.halfL * 2).toBe(S7.busHazard.busLengthUnits)
    expect(Y.halfW * 2).toBe(S7.busHazard.busWidthUnits)
    expect(Y.halfL).toBeGreaterThan(RAMPAGE_BUS_HALF_LENGTH)
    expect(Y.halfW).toBeGreaterThan(RAMPAGE_BUS_HALF_WIDTH)
    expect(RAMPAGE_BUSES[0]).toMatchObject({ halfW: RAMPAGE_BUS_HALF_WIDTH, halfL: RAMPAGE_BUS_HALF_LENGTH })
  })
  it('switches on contact: takes the school bus where it stood, keeps the speed, parks the village bus where it was', () => {
    const sim = bare({ parkedBus: PARK })
    sim.busSpeed = BUS_RAMPAGE.topSpeed
    let prev = null
    for (let k = 0; k < 120 && !sim.switchCount; k += 1) { prev = { x: sim.busX, z: sim.busZ, h: sim.busHeading }; stepRampageSim(sim, { x: 0, z: 1 }, DT, PHONE) }
    expect(sim.switchCount).toBe(1)
    expect(sim.busSwitched).toBe(1)
    expect(sim.drivenBus).toBe(1)
    expect([sim.busHalfW, sim.busHalfL]).toEqual([Y.halfW, Y.halfL])
    expect(sim.busX).toBeCloseTo(PARK.x, 6); expect(sim.busZ).toBeCloseTo(PARK.z, 6); expect(sim.busHeading).toBe(PARK.heading)
    expect(sim.parkedHeading).toBe(prev.h)
    expect(sim.parkedZ).toBeCloseTo(prev.z + BUS_RAMPAGE.topSpeed * DT, 6)
    expect(sim.busSpeed).toBe(BUS_RAMPAGE.topSpeed)
    // the village bus never got inside the school bus, and the switch fired within the 0.6 u pad
    const gapBefore = PARK.z - Y.halfW - (sim.parkedZ + RAMPAGE_BUS_HALF_LENGTH)
    expect(gapBefore).toBeGreaterThanOrEqual(-1e-9)
    expect(gapBefore).toBeLessThanOrEqual(BUS_RAMPAGE.switchPadUnits)
    stepRampageSim(sim, { x: 0, z: 1 }, DT, PHONE)
    expect(sim.busSwitched).toBe(0) // one-step event
  })
  it('cooldown + separation: no flip-flop while touching, then switches back the same way', () => {
    const sim = bare({ parkedBus: PARK })
    sim.busSpeed = BUS_RAMPAGE.topSpeed
    while (!sim.switchCount) stepRampageSim(sim, { x: 0, z: 1 }, DT, PHONE)
    // press straight back into the village bus for 4 s (past the 2 s cooldown): blocked, never switches, never overlaps
    for (let t = 0; t < 4; t += DT) {
      const toward = { x: sim.parkedX - sim.busX, z: sim.parkedZ - sim.busZ }
      const len = Math.hypot(toward.x, toward.z) || 1
      stepRampageSim(sim, { x: toward.x / len, z: toward.z / len }, DT, PHONE)
      expect(sim.switchCount).toBe(1)
      expect(busClearOf(sim, parkedRect(sim))).toBe(true)
    }
    expect(sim.switchArmed).toBe(false)
    // drive away (north), then come back: switches back into the village bus
    drive(sim, { x: 0, z: 1 }, 1.5)
    expect(sim.switchArmed).toBe(true)
    for (let t = 0; t < 6 && sim.switchCount === 1; t += DT) {
      const toward = { x: sim.parkedX - sim.busX, z: sim.parkedZ - sim.busZ }
      const len = Math.hypot(toward.x, toward.z) || 1
      stepRampageSim(sim, { x: toward.x / len, z: toward.z / len }, DT, PHONE)
    }
    expect(sim.switchCount).toBe(2)
    expect(sim.drivenBus).toBe(0)
    expect([sim.busHalfW, sim.busHalfL]).toEqual([RAMPAGE_BUS_HALF_WIDTH, RAMPAGE_BUS_HALF_LENGTH])
  })
  it('within the 2 s cooldown the parked bus blocks even after the buses separate', () => {
    const sim = bare({ parkedBus: PARK })
    sim.busSpeed = BUS_RAMPAGE.topSpeed
    while (!sim.switchCount) stepRampageSim(sim, { x: 0, z: 1 }, DT, PHONE)
    drive(sim, { x: 1, z: 0 }, 0.6) // pull away east: separated, but the cooldown is still running
    expect(overlap(busRect(sim), parkedRect(sim), BUS_RAMPAGE.switchPadUnits)).toBe(false)
    expect(sim.switchArmed).toBe(false)
    for (let t = 0; t < 1.0; t += DT) { // straight back at it before 2 s have passed
      const dx = sim.parkedX - sim.busX, dz = sim.parkedZ - sim.busZ, d = Math.hypot(dx, dz) || 1
      stepRampageSim(sim, { x: dx / d, z: dz / d }, DT, PHONE)
      expect(busClearOf(sim, parkedRect(sim))).toBe(true)
    }
    expect(sim.switchCount).toBe(1)
    expect(sim.drivenBus).toBe(1)
  })
  it('the school bus drives at the same fixed top speed and turn rate', () => {
    const sim = bare({ parkedBus: PARK })
    sim.busSpeed = BUS_RAMPAGE.topSpeed
    while (!sim.switchCount) stepRampageSim(sim, { x: 0, z: 1 }, DT, PHONE)
    drive(sim, { x: 1, z: 0 }, 2)
    expect(sim.busSpeed).toBeCloseTo(BUS_RAMPAGE.topSpeed, 6)
  })
  it('the school bus kills with its own (bigger) body + the same pads, +1 each; the parked bus kills nothing', () => {
    const one = (localRight, localAhead) => {
      const sim = bare({ parkedBus: { x: 0, z: 30, heading: 0 } })
      sim.drivenBus = 1; sim.busHalfW = Y.halfW; sim.busHalfL = Y.halfL
      sim.zAlive[0] = 1; sim.aliveCount = 1; sim.zType[0] = ROAD_ZOMBIE_TYPE_CODE; sim.zSpeed[0] = 0
      sim.zx[0] = localRight; sim.zz[0] = localAhead
      stepRampageSim(sim, null, 1e-4, PHONE)
      return sim.kills
    }
    expect(one(Y.halfW + BUS_RAMPAGE.hitSidePad - 0.05, 0)).toBe(1)
    expect(one(Y.halfW + BUS_RAMPAGE.hitSidePad + 0.05, 0)).toBe(0)
    expect(one(0, Y.halfL + BUS_RAMPAGE.hitEndPad - 0.05)).toBe(1)
    expect(one(0, Y.halfL + BUS_RAMPAGE.hitEndPad + 0.05)).toBe(0)
    // a zombie pressed against the parked bus is only pushed, never killed
    const sim = bare({ parkedBus: { x: 0, z: 10, heading: 0 } })
    sim.zAlive[0] = 1; sim.aliveCount = 1; sim.zType[0] = ROAD_ZOMBIE_TYPE_CODE; sim.zSpeed[0] = 1; sim.zx[0] = 0; sim.zz[0] = 14
    drive(sim, null, 3)
    expect(sim.kills).toBe(0)
    expect(sim.zz[0]).toBeGreaterThan(10 + Y.halfL + BUS_RAMPAGE.zombieRadius - 1e-3)
  })
  it('both buses slide along fixed props and never overlap them', () => {
    const box = { x: 0, z: 5, halfX: 3, halfZ: 0.5 }
    for (const bus of [0, 1]) {
      const sim = bare({ obstacles: [box] })
      sim.drivenBus = bus; sim.busHalfW = RAMPAGE_BUSES[bus].halfW; sim.busHalfL = RAMPAGE_BUSES[bus].halfL
      drive(sim, { x: 0.3, z: 1 }, 3, (s) => expect(busClearOf(s, rectOf(box))).toBe(true))
      expect(sim.busSpeed).toBeGreaterThan(3)
    }
  })
})

describe('review fixes (2026-12-12)', () => {
  const noSpawn = (opts = {}) => createRampageSim({ ...BOARD, seed: 1, cfg: { ...BUS_RAMPAGE, spawnBudget: 0, durationSec: 999 }, ...opts })
  const A = BOARD.spawnArea
  const EPS = 1e-5 // positions live in Float32Arrays
  const inside = (x, z) => x >= A.minX - EPS && x <= A.maxX + EPS && z >= A.minZ - EPS && z <= A.maxZ + EPS
  function lone(sim, x, z) {
    sim.zAlive[0] = 1; sim.aliveCount = 1; sim.zType[0] = ROAD_ZOMBIE_TYPE_CODE; sim.zSpeed[0] = 1; sim.zx[0] = x; sim.zz[0] = z
  }
  it('repro: a zombie inside the east-edge village stall is never pushed off the map and is not pinned (reaches the bus)', () => {
    const sim = noSpawn({ start: { x: 0, z: 0.7, heading: 0 } })
    lone(sim, 8.9, 0.7)
    let maxX = -Infinity
    for (let t = 0; t < 14 && sim.kills === 0; t += DT) {
      stepRampageSim(sim, null, DT, PHONE)
      if (sim.zAlive[0]) { maxX = Math.max(maxX, sim.zx[0]); expect(inside(sim.zx[0], sim.zz[0])).toBe(true) }
    }
    expect(maxX).toBeLessThanOrEqual(A.maxX + EPS)
    expect(sim.kills).toBe(1)
  })
  it('a zombie walking square into the north face of the parked school bus slides off its end instead of pinning', () => {
    const sim = noSpawn({ start: { x: -3, z: -6.5, heading: 0 } })
    lone(sim, BUS_RAMPAGE.parkedBus.x, -12.6) // the 1 u band between the school wall line and the parked bus
    for (let t = 0; t < 14 && sim.kills === 0; t += DT) {
      stepRampageSim(sim, null, DT, PHONE)
      if (sim.zAlive[0]) expect(inside(sim.zx[0], sim.zz[0])).toBe(true)
    }
    expect(sim.switchCount).toBe(0)
    expect(sim.kills).toBe(1)
  })
  it('bot rounds: no zombie spawns inside a standing stall or the parked bus, and none that entered the map ever leaves it', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const sim = createRampageSim({ ...BOARD, seed })
      const was = new Uint8Array(sim.zAlive.length)
      const onMap = new Uint8Array(sim.zAlive.length)
      let retarget = 0, ix = 0, iz = 0, offMap = 0, spawnedInside = 0
      const view = {}
      while (!sim.done) {
        view.halfWidth = PHONE.halfWidth; view.up = PHONE.up; view.down = PHONE.down
        view.centerX = sim.busX; view.centerZ = Math.max(-S7.mapHalfZUnits + PHONE.up, Math.min(S7.mapHalfZUnits - PHONE.down, sim.busZ))
        retarget -= DT
        if (retarget <= 0) {
          retarget = 0.25
          let best = -1, bd = Infinity
          for (let i = 0; i < sim.zAlive.length; i += 1) if (sim.zAlive[i]) { const d = Math.hypot(sim.zx[i] - sim.busX, sim.zz[i] - sim.busZ); if (d < bd) { bd = d; best = i } }
          if (best >= 0) { ix = (sim.zx[best] - sim.busX) / bd; iz = (sim.zz[best] - sim.busZ) / bd }
        }
        was.set(sim.zAlive)
        stepRampageSim(sim, { x: ix, z: iz }, DT, view)
        for (let i = 0; i < sim.zAlive.length; i += 1) {
          if (!sim.zAlive[i]) { onMap[i] = 0; continue }
          if (!was[i]) {
            onMap[i] = 0
            for (const [k, s] of sim.stalls.entries()) if (!sim.stallBroken[k] && Math.abs(sim.zx[i] - s.x) < s.halfX && Math.abs(sim.zz[i] - s.z) < s.halfZ) spawnedInside += 1
            if (pointRectDist(sim.zx[i], sim.zz[i], parkedRect(sim)) === 0) spawnedInside += 1
          }
          const ins = inside(sim.zx[i], sim.zz[i])
          if (onMap[i] && !ins) offMap += 1
          if (ins) onMap[i] = 1
        }
      }
      expect(spawnedInside).toBe(0)
      expect(offMap).toBe(0)
    }
  })
  it('weaving bot, 8 seeds: no zombie ever stands frozen (> 1 s) against a stall or bus face; off-map contact always slides clear', () => {
    // re-review repro (probe3): the bus weaves (x = sin(0.7t)·0.3 ± 0.3 back toward the middle, z = cos(0.7t)), so blocked zombies see
    // the bus swing from one side of the face to the other — the locked slide side must follow their walk instead of cancelling it.
    const view = (s) => ({ centerX: s.busX, centerZ: s.busZ - 1.5, halfWidth: 5, up: 7, down: 4 })
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const sim = createRampageSim({ ...BOARD, seed })
      const n = sim.zAlive.length
      const hx = new Float32Array(n).fill(NaN), hz = new Float32Array(n), ht = new Float32Array(n)
      const oc = new Float32Array(n)
      let t = 0, frozen = 0, maxOffContact = 0
      while (!sim.done) {
        t += DT
        const a = t * 0.7
        stepRampageSim(sim, { x: Math.sin(a) * 0.3 + (sim.busX > 0 ? -0.3 : 0.3), z: Math.cos(a) }, DT, view(sim))
        for (let i = 0; i < n; i += 1) {
          if (!sim.zAlive[i]) { hx[i] = NaN; oc[i] = 0; continue }
          // only the Stage 7 stall reaches past the map edge; a body walking in from off-map along its outer face slides to the end
          if (sim.zSlide[i] && !inside(sim.zx[i], sim.zz[i])) { oc[i] += DT; maxOffContact = Math.max(maxOffContact, oc[i]) } else oc[i] = 0
          if (Number.isNaN(hx[i]) || Math.hypot(sim.zx[i] - hx[i], sim.zz[i] - hz[i]) > 0.05) { hx[i] = sim.zx[i]; hz[i] = sim.zz[i]; ht[i] = t } else if (t - ht[i] > 1) { frozen += 1; ht[i] = t }
        }
      }
      expect(frozen, `seed ${seed}`).toBe(0)
      expect(maxOffContact, `seed ${seed}`).toBeLessThan(4) // a 2.4 u face at ≥ 0.8 u/s, never held
    }
  })
  it('a stall touched by the old bus in the very step it switches still breaks (checked before the swap)', () => {
    const stall = { x: 0, z: RAMPAGE_BUS_HALF_LENGTH + 0.05 + 0.5, halfX: 0.5, halfZ: 0.5 }
    const sim = bare({ stalls: [stall], parkedBus: { x: RAMPAGE_BUS_HALF_WIDTH + 0.5 + RAMPAGE_BUSES[1].halfW, z: 0, heading: 0 } })
    sim.busSpeed = BUS_RAMPAGE.topSpeed
    stepRampageSim(sim, { x: 0, z: 1 }, DT, PHONE)
    expect(sim.switchCount).toBe(1)
    expect(sim.drivenBus).toBe(1)
    expect(overlap(busRect(sim), rectOf(stall))).toBe(false) // the new bus does not touch it
    expect(sim.stallBroken[0]).toBe(1)
    expect(sim.stallBreakCount).toBe(1)
    expect(sim.stallHitVZ[0]).toBeCloseTo(BUS_RAMPAGE.topSpeed, 6)
  })
  it('the school bus stops its centre half a length-difference short of the board edge (nose no deeper than the village bus)', () => {
    const b = BOARD.bounds
    const margin = RAMPAGE_BUSES[1].halfL - RAMPAGE_BUSES[0].halfL
    const yellow = createRampageSim({ bounds: b, obstacles: [], seed: 1, start: { x: -3, z: -8, heading: Math.PI }, cfg: { ...BUS_RAMPAGE, spawnBudget: 0, durationSec: 999 } })
    yellow.drivenBus = 1; yellow.busHalfW = RAMPAGE_BUSES[1].halfW; yellow.busHalfL = RAMPAGE_BUSES[1].halfL
    drive(yellow, { x: 0, z: -1 }, 3)
    expect(yellow.busZ).toBeCloseTo(b.minZ + margin, 9)
    const green = createRampageSim({ bounds: b, obstacles: [], seed: 1, start: { x: -3, z: -8, heading: Math.PI }, cfg: { ...BUS_RAMPAGE, spawnBudget: 0, durationSec: 999 } })
    drive(green, { x: 0, z: -1 }, 3)
    expect(green.busZ).toBeCloseTo(b.minZ, 9) // the village bus is unchanged
    expect(yellow.busZ - yellow.busHalfL).toBeCloseTo(green.busZ - green.busHalfL, 9)
    expect(BUS_RAMPAGE.parkedBus.z).toBeGreaterThanOrEqual(b.minZ + margin) // switching in never jumps the parked bus
    drive(yellow, { x: 1, z: 0 }, 3)
    expect(yellow.busX).toBeCloseTo(b.maxX - margin, 9)
  })
})

describe('determinism and reset', () => {
  // scripted route on the real board: up the east side through the village stall, across to the north cart,
  // then into the parked school bus and away again
  function scripted(seed) {
    const sim = createRampageSim({ ...BOARD, seed })
    const view = { halfWidth: 2.95, up: 12.4, down: 7.2 }
    const route = [[7.2, 2], [6.5, -1], [3.6, -5], [3.6, -9], [-3, -8], [0, 0], [-4.8, 4], [-4.8, -2]]
    let leg = 0
    while (!sim.done) {
      const [tx, tz] = route[leg % route.length]
      const dx = tx - sim.busX, dz = tz - sim.busZ, d = Math.hypot(dx, dz)
      if (d < 1.2) leg += 1
      stepRampageSim(sim, { x: dx / (d || 1), z: dz / (d || 1) }, DT, view)
    }
    return sim
  }
  it('is deterministic per seed with stalls and the school bus in play, and the score rule is unchanged', () => {
    const a = scripted(5)
    const b = scripted(5)
    expect(a.kills).toBe(b.kills)
    expect([...a.stallBroken]).toEqual([...b.stallBroken])
    expect(a.switchCount).toBe(b.switchCount)
    expect([a.busX, a.busZ, a.parkedX, a.parkedZ, a.drivenBus]).toEqual([b.busX, b.busZ, b.parkedX, b.parkedZ, b.drivenBus])
    expect([...a.zx]).toEqual([...b.zx])
    expect(a.stallsBroken).toBeGreaterThanOrEqual(1) // the route really rams stalls
    expect(a.kills).toBeLessThanOrEqual(BUS_RAMPAGE.spawnBudget)
    expect(BUS_RAMPAGE).toMatchObject({ durationSec: 45, killCap: 300, spawnBudget: 380, topSpeed: 7 })
  })
  it('a new round starts with all three stalls whole, the village bus driven and the school bus parked', () => {
    const used = scripted(5)
    expect(used.stallsBroken).toBeGreaterThan(0)
    const fresh = createRampageSim({ ...BOARD, seed: 5 })
    expect([...fresh.stallBroken]).toEqual([0, 0, 0])
    expect(fresh.stallsBroken).toBe(0)
    expect(fresh.drivenBus).toBe(0)
    expect([fresh.busX, fresh.busZ, fresh.busHeading]).toEqual([BUS_RAMPAGE.start.x, BUS_RAMPAGE.start.z, BUS_RAMPAGE.start.heading])
    expect([fresh.parkedX, fresh.parkedZ, fresh.parkedHeading]).toEqual([BUS_RAMPAGE.parkedBus.x, BUS_RAMPAGE.parkedBus.z, BUS_RAMPAGE.parkedBus.heading])
    expect([fresh.busHalfW, fresh.busHalfL]).toEqual([RAMPAGE_BUS_HALF_WIDTH, RAMPAGE_BUS_HALF_LENGTH])
    expect(fresh.switchArmed).toBe(true)
    expect(fresh.switchCount).toBe(0)
    expect(fresh.stalls).toBe(BOARD.stalls) // board data is shared and never written
    expect(Object.isFrozen(BOARD.stalls[0])).toBe(true)
  })
})
