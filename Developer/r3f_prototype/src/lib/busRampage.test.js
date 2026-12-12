import { describe, expect, it } from 'vitest'
import {
  BUS_RAMPAGE, RAMPAGE_BUS_HALF_LENGTH, RAMPAGE_BUS_HALF_WIDTH, RAMPAGE_SPECIALS, RAMPAGE_TYPE_CODES,
  clampBusRampageKills, clampRampageKillCount, createRampageSim, getRampageBoard, isInsideView, rampageBonus, rampageTargetAlive, stepRampageSim,
} from './busRampage.js'
import { EXPANSION_STAGES } from './expansionContent.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { getStageObjectPlacements } from '../components/StageObjects/stageObjectPlacements.js'
import { ROAD_ZOMBIE_TYPE_CODE } from './roadZombieRoster.js'
import { VILLAGE_TYPE_CODES } from './villageZombieContent.js'
import { COAST_RUN_COLOR_COMBOS, COAST_RUN_PALETTES, COAST_RUN_SKINS, COAST_RUN_UNIFORMS, COAST_RUN_ZOMBIE_SPEED, COAST_RUN_ZOMBIE_TYPE_CODE, coastRunSkin, coastRunUniform } from './coastRunZombie.js'
import { enemyTypeFromCode } from './enemyEntityPool.js'

const DT = 1 / 60
const BOARD = getRampageBoard()
const S7 = EXPANSION_STAGES.stage7
// 세로 폰에서 잰 시야(전체 폭 5.9u → 반폭 2.95, 위 12.4, 아래 7.2)와 맵 전체가 보이는 데스크톱.
const PHONE = { halfWidth: 2.95, up: 12.4, down: 7.2 }
const DESKTOP = { halfWidth: 14, up: 14, down: 10 }
// 카메라처럼: x는 버스를 따라가고, z는 맵 끝에서 멈춘다.
function cameraView(sim, base, out) {
  out.halfWidth = base.halfWidth; out.up = base.up; out.down = base.down
  out.centerX = sim.busX
  out.centerZ = Math.max(-S7.mapHalfZUnits + base.up, Math.min(S7.mapHalfZUnits - base.down, sim.busZ))
  return out
}
function noZombies() {
  return createRampageSim({ ...BOARD, seed: 1, cfg: { ...BUS_RAMPAGE, spawnBudget: 0 } })
}
function bare(opts = {}) {
  return createRampageSim({ bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 }, obstacles: [], seed: 1, start: { x: 0, z: 0, heading: 0 }, cfg: { ...BUS_RAMPAGE, spawnBudget: 0, durationSec: 999 }, ...opts })
}
function drive(sim, input, sec, view = PHONE) {
  for (let t = 0; t < sec - 1e-9; t += DT) stepRampageSim(sim, input, DT, view)
  return sim
}
// 무리 쪽(2.5u 안 이웃 수 / (1 + 거리/5)가 가장 큰 좀비)으로 몬다 — 사람처럼 떼를 쓸어 담는 플레이.
function crowdTarget(sim) {
  let best = -1, bestScore = -1
  for (let i = 0; i < sim.zAlive.length; i += 1) {
    if (!sim.zAlive[i]) continue
    let n = 0
    for (let j = 0; j < sim.zAlive.length; j += 1) if (sim.zAlive[j] && Math.abs(sim.zx[j] - sim.zx[i]) < 2.5 && Math.abs(sim.zz[j] - sim.zz[i]) < 2.5) n += 1
    const score = n / (1 + Math.hypot(sim.zx[i] - sim.busX, sim.zz[i] - sim.busZ) / 5)
    if (score > bestScore) { bestScore = score; best = i }
  }
  return best
}
function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
// 한 판. player: 'good'(0.25초마다 무리를 노리고 스틱 끝까지) | 'average'(1초마다 무리를 노림, ±50° 흔들림, 스틱 60%) | 'idle'.
function playRound(player, seed, base = PHONE, onStep = null) {
  const sim = createRampageSim({ ...BOARD, seed })
  const rng = mulberry32(seed + 1000)
  const view = {}
  const input = { x: 0, z: 0 }
  let retarget = 0, aimX = 0, aimZ = 0
  const hitsPerSec = new Array(BUS_RAMPAGE.durationSec).fill(0)
  let minAlive = Infinity, t300 = null
  while (!sim.done) {
    cameraView(sim, base, view)
    if (player !== 'idle') {
      retarget -= DT
      if (retarget <= 0) {
        retarget = player === 'good' ? 0.25 : 1
        const i = crowdTarget(sim)
        if (i >= 0) {
          let a = Math.atan2(sim.zx[i] - sim.busX, sim.zz[i] - sim.busZ)
          if (player === 'average') a += (rng() - 0.5) * 1.8
          aimX = Math.sin(a); aimZ = Math.cos(a)
        }
      }
      const stick = player === 'average' ? 0.6 : 1
      input.x = aimX * stick; input.z = aimZ * stick
    }
    const sec = Math.min(BUS_RAMPAGE.durationSec - 1, Math.floor(sim.elapsedSec))
    onStep?.(sim, view, 'before')
    stepRampageSim(sim, input, DT, view)
    onStep?.(sim, view, 'after')
    hitsPerSec[sec] += sim.eventCount
    if (sim.elapsedSec >= 5 && sim.elapsedSec < BUS_RAMPAGE.durationSec - 3) minAlive = Math.min(minAlive, sim.aliveCount)
    if (t300 === null && sim.kills >= BUS_RAMPAGE.killCap) t300 = sim.elapsedSec
  }
  return { sim, hitsPerSec, minAlive, t300 }
}

describe('config', () => {
  it('matches the fixed design numbers', () => {
    expect(BUS_RAMPAGE).toMatchObject({ durationSec: 45, killCap: 300, spawnBudget: 380, poolCapacity: 150, topSpeed: 7 })
    expect(BUS_RAMPAGE.spawnBudget).toBeGreaterThan(BUS_RAMPAGE.killCap) // the board never runs dry; only the score is capped
    expect(RAMPAGE_BUS_HALF_WIDTH).toBe(0.8)
    expect(RAMPAGE_BUS_HALF_LENGTH).toBe(1.6)
    expect(BUS_RAMPAGE.aliveEnd).toBeLessThan(BUS_RAMPAGE.poolCapacity)
  })
  it('zombie types are RDZ + the allowed Stage 7 specials + the Coast Run zombie, with type codes', () => {
    expect([...RAMPAGE_TYPE_CODES]).toEqual([ROAD_ZOMBIE_TYPE_CODE, ...RAMPAGE_SPECIALS.map((id) => VILLAGE_TYPE_CODES[id]), COAST_RUN_ZOMBIE_TYPE_CODE])
    expect(RAMPAGE_SPECIALS).not.toContain('E108')
    expect(RAMPAGE_SPECIALS).not.toContain('E112')
    expect(BUS_RAMPAGE.fodderShare).toBe(0.5)
    expect(BUS_RAMPAGE.coastRunShare).toBe(0.3)
  })
  it('the Coast Run zombie code is bus-round only (never an enemyPool type) and walks at a Coast Run crossing speed', () => {
    expect(enemyTypeFromCode(COAST_RUN_ZOMBIE_TYPE_CODE)).toBeNull()
    expect(COAST_RUN_ZOMBIE_TYPE_CODE).toBeLessThan(65536) // fits the Uint16 type arrays
    expect(COAST_RUN_ZOMBIE_SPEED).toBeGreaterThanOrEqual(0.7)
    expect(COAST_RUN_ZOMBIE_SPEED).toBeLessThanOrEqual(1.4)
  })
})

describe('getRampageBoard', () => {
  it('takes bounds, obstacles and the spawn area from the Stage 7 data (no duplicate numbers)', () => {
    expect(BOARD.bounds).toEqual(getPlayerMovementBounds('stage7'))
    expect(BOARD.obstacles).toHaveLength(S7.layout.obstacles.length) // the village stall is a breakable stall here, not a wall
    const o = S7.layout.obstacles[0]
    expect(BOARD.obstacles[0]).toEqual({ x: o.xUnits, z: o.zUnits, halfX: o.halfXUnits, halfZ: o.halfZUnits })
    expect(BOARD.spawnArea.minZ).toBe(S7.layout.zonesUnits.schoolWall[1])
    expect(BOARD.spawnArea.maxX).toBeCloseTo(S7.mapHalfXUnits - 0.4, 9)
  })
  it('contains every solid Stage 7 object the main game collides with (same source, cannot drift)', () => {
    const solids = getStageObjectPlacements('stage7').filter((p) => p.blocking === true)
    expect(solids.length).toBeGreaterThan(0)
    expect(solids.map((p) => p.id)).toEqual(expect.arrayContaining(['exp_s7_planter_west', 'exp_s7_planter_east']))
    // fixed props block the bus; the Stage 7 breakable stall stands on the same spot but breaks when the bus rams it
    const boxes = [...BOARD.obstacles, ...BOARD.stalls.map(({ x, z, halfX, halfZ }) => ({ x, z, halfX, halfZ }))]
    for (const p of solids) {
      expect(Math.abs(p.rotation[1])).toBeLessThan(1e-12) // the helper's boxes are axis-aligned; a yawed Stage 7 prop would need an OBB here
      expect(boxes).toContainEqual({ x: p.position[0], z: p.position[2], halfX: p.props.halfX, halfZ: p.props.halfZ })
      expect(BOARD.obstacles.some((o) => o.x === p.position[0] && o.z === p.position[2])).toBe(p.breakable !== true)
    }
    expect(BOARD.obstacles.length + S7.layout.breakables.length).toBe(solids.length)
  })
})

describe('bus motion', () => {
  it('accelerates to the fixed top speed and no faster', () => {
    const sim = bare()
    stepRampageSim(sim, { x: 0, z: 1 }, 0.1, PHONE)
    expect(sim.busSpeed).toBeCloseTo(BUS_RAMPAGE.accel * 0.1, 6)
    drive(sim, { x: 0, z: 1 }, 2)
    expect(sim.busSpeed).toBeCloseTo(BUS_RAMPAGE.topSpeed, 6)
  })
  it('half stick = half speed; dead zone coasts to a stop', () => {
    const sim = drive(bare(), { x: 0, z: 0.5 }, 2)
    expect(sim.busSpeed).toBeCloseTo(BUS_RAMPAGE.topSpeed / 2, 6)
    drive(sim, { x: 0.05, z: 0.05 }, 2)
    expect(sim.busSpeed).toBe(0)
  })
  it('turns at most turnRate per second by the short way, and moves along its heading', () => {
    const sim = bare()
    drive(sim, { x: 0, z: 1 }, 1)
    stepRampageSim(sim, { x: 1, z: 0 }, 0.1, PHONE)
    expect(sim.busHeading).toBeCloseTo(BUS_RAMPAGE.turnRate * 0.1, 6)
    const left = bare()
    stepRampageSim(left, { x: -1, z: 0 }, 0.1, PHONE)
    expect(left.busHeading).toBeCloseTo(-BUS_RAMPAGE.turnRate * 0.1, 6)
    drive(sim, { x: 1, z: 0 }, 2)
    expect(sim.busHeading).toBeCloseTo(Math.PI / 2, 6)
    const x0 = sim.busX, z0 = sim.busZ
    stepRampageSim(sim, { x: 1, z: 0 }, DT, PHONE)
    expect(Math.atan2(sim.busX - x0, sim.busZ - z0)).toBeCloseTo(Math.PI / 2, 6)
  })
  it('clamps to the Stage 7 player bounds', () => {
    const sim = createRampageSim({ bounds: BOARD.bounds, obstacles: [], spawnArea: BOARD.spawnArea, seed: 1, cfg: { ...BUS_RAMPAGE, spawnBudget: 0 } })
    drive(sim, { x: 1, z: 0 }, 6)
    expect(sim.busX).toBeCloseTo(BOARD.bounds.maxX, 6)
    drive(sim, { x: 0, z: -1 }, 8)
    expect(sim.busZ).toBeCloseTo(BOARD.bounds.minZ, 6)
    drive(sim, { x: -1, z: 0.01 }, 6)
    expect(sim.busX).toBeCloseTo(BOARD.bounds.minX, 6)
  })
  it('slides along an obstacle instead of stopping dead, and never overlaps it', () => {
    const box = { x: 0, z: 5, halfX: 3, halfZ: 0.5 }
    const sim = bare({ obstacles: [box] })
    // Drive at the wall slightly angled: the bus must keep moving sideways along it.
    const samples = []
    for (let t = 0; t < 3; t += DT) {
      stepRampageSim(sim, { x: 0.3, z: 1 }, DT, PHONE)
      samples.push([sim.busX, sim.busZ])
      const fx = Math.sin(sim.busHeading), fz = Math.cos(sim.busHeading)
      for (const k of [-1, 0, 1]) {
        const cx = sim.busX + fx * 0.8 * k, cz = sim.busZ + fz * 0.8 * k
        const qx = Math.max(box.x - box.halfX, Math.min(box.x + box.halfX, cx)), qz = Math.max(box.z - box.halfZ, Math.min(box.z + box.halfZ, cz))
        expect(Math.hypot(cx - qx, cz - qz)).toBeGreaterThan(RAMPAGE_BUS_HALF_WIDTH - 0.05)
      }
    }
    const [x1] = samples[90], [x2] = samples[170]
    expect(x2 - x1).toBeGreaterThan(1) // still travelling along the wall
    expect(sim.busSpeed).toBeGreaterThan(3)
  })
  it('driving head-on into a face does not stop dead: it slides one way along it and comes out the end', () => {
    const box = { x: 0, z: 5, halfX: 2, halfZ: 0.5 }
    const sim = bare({ obstacles: [box] })
    const xs = []
    for (let t = 0; t < 3; t += DT) { stepRampageSim(sim, { x: 0, z: 1 }, DT, PHONE); xs.push(sim.busX) }
    // slides monotonically to one side (no jitter), clears the box end, then drives on past it
    const dir = Math.sign(xs[xs.length - 1])
    expect(dir).not.toBe(0)
    for (let i = 1; i < xs.length; i += 1) expect((xs[i] - xs[i - 1]) * dir).toBeGreaterThanOrEqual(-1e-9)
    expect(Math.abs(sim.busX)).toBeGreaterThan(box.halfX + RAMPAGE_BUS_HALF_WIDTH - 0.05)
    expect(sim.busZ).toBeGreaterThan(box.z + box.halfZ)
  })
  it('a prop wedged against the board edge: slides out the open end instead of trembling in the corner', () => {
    const board = getRampageBoard()
    const bench = board.obstacles.find((o) => o.x === 7 && o.z === 8.2) // bus-stop bench, runs past the east bound
    expect(bench).toBeTruthy()
    const sim = createRampageSim({ ...board, seed: 1, start: { x: 7.2, z: 10.09, heading: 2.99 }, cfg: { ...BUS_RAMPAGE, spawnBudget: 0 } })
    sim.busSpeed = BUS_RAMPAGE.topSpeed
    let minX = sim.busX
    for (let t = 0; t < 1.5; t += DT) { stepRampageSim(sim, { x: Math.sin(2.99), z: Math.cos(2.99) }, DT, PHONE); minX = Math.min(minX, sim.busX) }
    expect(minX).toBeLessThan(bench.x - bench.halfX) // came out the west end
    expect(sim.busZ).toBeLessThan(bench.z - bench.halfZ) // and drove on past the bench
  })
  it('ignores bad input / dt', () => {
    const sim = bare()
    stepRampageSim(sim, { x: NaN, z: undefined }, NaN, null)
    stepRampageSim(sim, null, -1, undefined)
    expect(sim.busSpeed).toBe(0)
    expect(sim.elapsedSec).toBe(0)
  })
})

describe('run-over', () => {
  function oneZombie(heading, localAhead, localRight, speed = BUS_RAMPAGE.topSpeed) {
    const sim = bare({ start: { x: 0, z: 0, heading } })
    sim.busSpeed = speed
    const fx = Math.sin(heading), fz = Math.cos(heading)
    sim.zAlive[0] = 1; sim.aliveCount = 1; sim.zType[0] = ROAD_ZOMBIE_TYPE_CODE; sim.zSpeed[0] = 0
    // Place the zombie relative to where the bus will be after one tiny step.
    sim.zx[0] = fx * localAhead + fz * localRight
    sim.zz[0] = fz * localAhead - fx * localRight
    stepRampageSim(sim, { x: fx, z: fz }, 1e-4, PHONE)
    return sim
  }
  const halfW = RAMPAGE_BUS_HALF_WIDTH + BUS_RAMPAGE.hitSidePad
  const halfL = RAMPAGE_BUS_HALF_LENGTH + BUS_RAMPAGE.hitEndPad
  it.each([0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.7, -2.3])('heading %f: hit rectangle = body + generous side pad', (h) => {
    expect(oneZombie(h, halfL - 0.05, 0).kills).toBe(1)
    expect(oneZombie(h, halfL + 0.05, 0).kills).toBe(0)
    expect(oneZombie(h, -(halfL - 0.05), 0).kills).toBe(1)
    expect(oneZombie(h, 0, halfW - 0.05).kills).toBe(1)
    expect(oneZombie(h, 0, -(halfW - 0.05)).kills).toBe(1)
    expect(oneZombie(h, 0, halfW + 0.05).kills).toBe(0)
    expect(oneZombie(h, halfL - 0.1, halfW - 0.1).kills).toBe(1)
    expect(oneZombie(h, halfL - 0.1, halfW + 0.1).kills).toBe(0)
  })
  it('a zombie brushing the side dies (side pad wider than the body)', () => {
    expect(BUS_RAMPAGE.hitSidePad).toBeGreaterThanOrEqual(0.5)
    expect(oneZombie(0, 0.5, RAMPAGE_BUS_HALF_WIDTH + 0.4).kills).toBe(1)
  })
  it.each([0, Math.PI / 2, 2.5])('heading %f: knock event flies ahead and outward, stronger with speed', (h) => {
    const fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h)
    for (const side of [1, -1]) {
      const sim = oneZombie(h, 1, 0.5 * side)
      expect(sim.eventCount).toBe(1)
      expect(sim.eventType[0]).toBe(ROAD_ZOMBIE_TYPE_CODE)
      const vx = sim.eventVX[0], vz = sim.eventVZ[0], v = Math.hypot(vx, vz)
      expect(v).toBeCloseTo(BUS_RAMPAGE.knockMax, 4)
      expect((vx * fx + vz * fz) / v).toBeGreaterThan(0.6)
      expect(((vx * rx + vz * rz) / v) * side).toBeGreaterThan(0.4)
    }
    const slow = oneZombie(h, 1, 0.5, 0)
    expect(Math.hypot(slow.eventVX[0], slow.eventVZ[0])).toBeCloseTo(BUS_RAMPAGE.knockMin, 2)
  })
  it('zombies never push or block the bus', () => {
    const sim = bare()
    drive(sim, { x: 0, z: 1 }, 1)
    for (let i = 0; i < 40; i += 1) { sim.zAlive[i] = 1; sim.zx[i] = (i % 5) * 0.3 - 0.6; sim.zz[i] = sim.busZ + 2 + Math.floor(i / 5) * 0.4; sim.zSpeed[i] = 0.5 }
    sim.aliveCount = 40
    const z0 = sim.busZ
    drive(sim, { x: 0, z: 1 }, 1)
    expect(sim.busZ - z0).toBeCloseTo(BUS_RAMPAGE.topSpeed, 1)
    expect(sim.kills).toBe(40)
  })
})

describe('event buffer', () => {
  it('reuses the same typed arrays and resets eventCount every step', () => {
    const sim = bare()
    const refs = [sim.eventX, sim.eventZ, sim.eventType, sim.eventVX, sim.eventVZ]
    sim.zAlive[3] = 1; sim.aliveCount = 1; sim.zx[3] = 0; sim.zz[3] = 1
    stepRampageSim(sim, { x: 0, z: 1 }, DT, PHONE)
    expect(sim.eventCount).toBe(1)
    expect(sim.eventZ[0]).toBeCloseTo(1, 1)
    stepRampageSim(sim, { x: 0, z: 1 }, DT, PHONE)
    expect(sim.eventCount).toBe(0)
    expect([sim.eventX, sim.eventZ, sim.eventType, sim.eventVX, sim.eventVZ]).toEqual(refs)
    for (let i = 0; i < refs.length; i += 1) expect([sim.eventX, sim.eventZ, sim.eventType, sim.eventVX, sim.eventVZ][i]).toBe(refs[i])
  })
})

describe('spawning', () => {
  it('alive target: 23 at the start, ramping to 47; the last 15 s is the thickest', () => {
    expect(rampageTargetAlive(0)).toBe(23)
    expect(rampageTargetAlive(15)).toBeGreaterThan(rampageTargetAlive(5))
    for (let t = 0; t < 30; t += 1) expect(rampageTargetAlive(t)).toBeLessThan(47)
    for (let t = 30; t < 45; t += 1) expect(rampageTargetAlive(t)).toBe(47)
    expect(rampageTargetAlive(45)).toBe(0)
  })
  it('opening crowd appears in the first step, in groups of 6–10', () => {
    const sim = createRampageSim({ ...BOARD, seed: 3 })
    stepRampageSim(sim, null, DT, cameraView(sim, PHONE, {}))
    expect(sim.aliveCount).toBeGreaterThanOrEqual(BUS_RAMPAGE.aliveStart - BUS_RAMPAGE.groupMax)
    expect(sim.aliveCount).toBeLessThanOrEqual(BUS_RAMPAGE.aliveStart)
  })
  it.each([['phone', PHONE], ['desktop', DESKTOP]])('%s: a new zombie is never inside the visible rectangle', (_name, base) => {
    for (const seed of [1, 2]) {
      let before = null
      playRound('good', seed, base, (sim, view, when) => {
        if (when === 'before') { before = Uint8Array.from(sim.zAlive); return }
        for (let i = 0; i < sim.zAlive.length; i += 1) {
          if (sim.zAlive[i] && !before[i]) {
            // Its spawn spot = where it stands now minus at most one step of shambling.
            expect(isInsideView(sim, view, sim.zx[i], sim.zz[i])).toBe(false)
          }
        }
      })
    }
  })
  it('budget and cap are honoured and the alive count never exceeds the pool', () => {
    for (const seed of [1, 2, 3]) {
      let maxAlive = 0
      const { sim } = playRound('good', seed, PHONE, (s) => { maxAlive = Math.max(maxAlive, s.aliveCount) })
      expect(sim.spawned).toBeLessThanOrEqual(BUS_RAMPAGE.spawnBudget)
      expect(sim.kills).toBeLessThanOrEqual(sim.spawned)
      expect(maxAlive).toBeLessThanOrEqual(BUS_RAMPAGE.aliveEnd)
    }
  })
  // Every spawned body, read right after the step that made it (the alive-at-end sample is skewed by walking speed).
  function spawnLog(seed, player = 'average') {
    const log = []
    let before = null
    playRound(player, seed, PHONE, (sim, _view, when) => {
      if (when === 'before') { before = Uint8Array.from(sim.zAlive); return }
      for (let i = 0; i < sim.zAlive.length; i += 1) if (sim.zAlive[i] && !before[i]) log.push({ type: sim.zType[i], color: sim.zColor[i] })
    })
    return log
  }
  it('mix is ~50% RDZ, ~30% Coast Run, ~20% village specials over many spawns', () => {
    let rdz = 0, crz = 0, total = 0
    for (let seed = 1; seed <= 12; seed += 1) {
      for (const s of spawnLog(seed)) { total += 1; if (s.type === ROAD_ZOMBIE_TYPE_CODE) rdz += 1; else if (s.type === COAST_RUN_ZOMBIE_TYPE_CODE) crz += 1 }
    }
    expect(total).toBeGreaterThan(2000)
    expect(rdz / total).toBeGreaterThan(0.46); expect(rdz / total).toBeLessThan(0.54)
    expect(crz / total).toBeGreaterThan(0.26); expect(crz / total).toBeLessThan(0.34)
    const specials = (total - rdz - crz) / total
    expect(specials).toBeGreaterThan(0.16); expect(specials).toBeLessThan(0.24)
  })
  it('Coast Run colours: all 24 skin × uniform pairs appear; other types keep colour 0', () => {
    const seen = new Set()
    for (let seed = 1; seed <= 4; seed += 1) {
      for (const s of spawnLog(seed)) {
        if (s.type === COAST_RUN_ZOMBIE_TYPE_CODE) { expect(s.color).toBeLessThan(COAST_RUN_COLOR_COMBOS); seen.add(s.color) } else expect(s.color).toBe(0)
      }
    }
    expect(seen.size).toBe(COAST_RUN_COLOR_COMBOS)
    // combo → (skin, uniform) covers every source pair exactly once
    const pairs = new Set(Array.from({ length: COAST_RUN_COLOR_COMBOS }, (_, c) => `${coastRunSkin(c)}:${coastRunUniform(c)}`))
    expect(pairs.size).toBe(COAST_RUN_SKINS.length * COAST_RUN_UNIFORMS.length)
    expect(COAST_RUN_PALETTES.every((p) => p.eye === 0xffffff)).toBe(true) // no red eyes
  })
  it('Coast Run zombies walk at their own speed and die exactly like the rest (+1 kill, event carries the colour)', () => {
    const sim = bare({ start: { x: 0, z: 0, heading: 0 } })
    sim.zAlive[0] = 1; sim.aliveCount = 1; sim.zType[0] = COAST_RUN_ZOMBIE_TYPE_CODE; sim.zSpeed[0] = COAST_RUN_ZOMBIE_SPEED; sim.zColor[0] = 17
    sim.zx[0] = 0; sim.zz[0] = 10
    stepRampageSim(sim, null, 0.1, PHONE)
    expect(10 - sim.zz[0]).toBeCloseTo(COAST_RUN_ZOMBIE_SPEED * 0.1, 5)
    sim.zz[0] = 1
    stepRampageSim(sim, null, DT, PHONE)
    expect(sim.kills).toBe(1)
    expect(sim.eventCount).toBe(1)
    expect(sim.eventType[0]).toBe(COAST_RUN_ZOMBIE_TYPE_CODE)
    expect(sim.eventColor[0]).toBe(17)
  })
})

describe('timing', () => {
  it('runs on simulation time only and ends exactly at 45 s', () => {
    const sim = noZombies()
    let steps = 0
    while (!sim.done) { stepRampageSim(sim, null, 0.09375, PHONE); steps += 1 }
    expect(steps).toBe(45 / 0.09375)
    expect(sim.remainingSec).toBe(0)
    expect(sim.elapsedSec).toBeCloseTo(45, 9)
    const x = sim.busX
    stepRampageSim(sim, { x: 1, z: 0 }, 1, PHONE)
    expect(sim.busX).toBe(x)
    expect(sim.eventCount).toBe(0)
  })
  it('a long frame is split-capped at 0.1 s', () => {
    const sim = noZombies()
    stepRampageSim(sim, null, 5, PHONE)
    expect(sim.elapsedSec).toBeCloseTo(0.1, 9)
  })
})

describe('whole round (scripted players, phone view)', () => {
  const busy = (hitsPerSec) => hitsPerSec.slice(5).filter((n) => n > 0).length / (BUS_RAMPAGE.durationSec - 5)
  it('good player: ~300 late in the round, kills nearly every second, the board never runs dry', () => {
    // busy: mean ≥ 0.85 over the seeds, each ≥ 0.8 (2026-12-12: with the stalls/school bus a single bot seed can spend a few
    // seconds driving between far crowds — seed 3 = 0.825; 12-seed mean 0.915). Needs balanceqa sign-off if tightened/loosened.
    let busySum = 0
    for (const seed of [1, 2, 3]) {
      const r = playRound('good', seed)
      expect(r.sim.kills).toBeGreaterThanOrEqual(280)
      expect(r.sim.kills).toBeLessThanOrEqual(BUS_RAMPAGE.spawnBudget)
      if (r.t300 !== null) expect(r.t300).toBeGreaterThanOrEqual(35)
      expect(busy(r.hitsPerSec)).toBeGreaterThanOrEqual(0.8)
      busySum += busy(r.hitsPerSec)
      expect(r.minAlive).toBeGreaterThanOrEqual(15)
    }
    expect(busySum / 3).toBeGreaterThanOrEqual(0.85)
  })
  it('average player: 170–220-ish', () => {
    for (const seed of [1, 2, 3]) {
      const r = playRound('average', seed)
      expect(r.sim.kills).toBeGreaterThanOrEqual(160)
      expect(r.sim.kills).toBeLessThanOrEqual(230)
      expect(busy(r.hitsPerSec)).toBeGreaterThanOrEqual(0.65)
      expect(r.minAlive).toBeGreaterThanOrEqual(15)
    }
  })
  it('idle player: only the zombies that walk into the parked bus', () => {
    for (const seed of [1, 2, 3]) {
      const { sim } = playRound('idle', seed)
      expect(sim.kills).toBeGreaterThan(20)
      expect(sim.kills).toBeLessThan(100)
    }
  })
  it('is deterministic per seed', () => {
    const a = playRound('average', 7).sim
    const b = playRound('average', 7).sim
    expect(a.kills).toBe(b.kills)
    expect([...a.zx]).toEqual([...b.zx])
    expect([...a.zType]).toEqual([...b.zType])
    expect([...a.zColor]).toEqual([...b.zColor])
    expect(a.busX).toBe(b.busX)
    const c = playRound('average', 8).sim
    expect(c.kills === a.kills && [...c.zx].join() === [...a.zx].join()).toBe(false)
  })
})

describe('bonus', () => {
  it('1 point per kill, clamped to killCap', () => {
    expect(rampageBonus(150)).toBe(150)
    expect(rampageBonus(12.9)).toBe(12)
    expect(rampageBonus(5000)).toBe(BUS_RAMPAGE.killCap)
    for (const bad of [-3, 0, NaN, undefined, null, 'x', Infinity]) expect(rampageBonus(bad)).toBe(0)
    expect(clampBusRampageKills('40')).toBe(40)
    // HUD count is the real count, bounded only by the spawn budget
    expect(clampRampageKillCount(342)).toBe(342)
    expect(clampRampageKillCount(5000)).toBe(BUS_RAMPAGE.spawnBudget)
    expect(clampRampageKillCount(-1)).toBe(0)
  })
})
