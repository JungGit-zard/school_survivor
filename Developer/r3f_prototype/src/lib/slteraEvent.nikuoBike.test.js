// 니쿠오 바이크 질주(11-28 Terry "이 오토바이도 게임에 등장시키고 슬테라처럼 등장한 뒤 1회전 연출해",
// "오토바이는 정면 1회전이야"). 바이크는 Sltera 질주 자리를 번갈아 쓴다 — 질주 수·일정은 그대로.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import {
  NIKUO_BIKE_BASE_HALF_LENGTH, NIKUO_BIKE_BASE_HALF_WIDTH, NIKUO_BIKE_HALF_LENGTH, NIKUO_BIKE_HALF_WIDTH, NIKUO_BIKE_SIZE_SCALE,
  SLTERA_BODY_CORNER, SLTERA_EDGE_MARGIN, SLTERA_OFFSCREEN_PAD,
  SLTERA_BOSS_DAMAGE, SLTERA_HALF_LENGTH, SLTERA_HALF_WIDTH, SLTERA_JUMP_ROLL_RAD, SLTERA_PHASE, SLTERA_PLAYER_DAMAGE_RATIO,
  SLTERA_PLAYER_RADIUS, SLTERA_RUN_OVER_DAMAGE, SLTERA_SIZE_SCALE, SLTERA_STAGE_IDS, SLTERA_VEHICLE,
  beginSlteraPass, checkSlteraPlayerHit, consumeSlteraPassStart, createSlteraPass, createSlteraRunState,
  getSlteraBodyBox, getSlteraJumpSpinInto, getSlteraObstacleOverlap, getSlteraPassTimesMs, getSlteraPassVehicle,
  getSlteraSweepBox, isCircleInSlteraBody, isSlteraNaturalStartAllowed, pushOutOfSlteraBody, requestSlteraInstantPassOn,
  rollSlteraRunOver, stepSlteraPass, takeSlteraPassVehicle,
} from './slteraEvent.js'
import { getGameplayGroundReach } from './gameCameraFraming.js'
import { isPointInOrientedBox2D } from './weaponCollision.js'
import { getStageObjectSightObstacles } from '../components/StageObjects/stageObjectColliders.js'
import { NIKUO_BIKE_WHEELS, getNikuoBikeGeometries } from '../components/NikuoBike.jsx'

const reach = getGameplayGroundReach(30, 390 / 844)
const bounds = { minX: -reach.reachSideFar, maxX: reach.reachSideFar, minZ: -reach.reachUp, maxZ: reach.reachDown }
const lcg = (seed) => { let s = seed >>> 0; return () => { s = (s * 1103515245 + 12345) >>> 0; return s / 0x100000000 } }
const seq = (values) => { let i = 0; return () => values[i++ % values.length] }
const STEP_MS = 1000 / 60
const { CAR, BIKE } = SLTERA_VEHICLE

function runPass(pass, onStep, dtMs = STEP_MS) {
  for (let guard = 0; guard < 100_000 && pass.phase !== SLTERA_PHASE.DONE; guard += 1) {
    stepSlteraPass(pass, dtMs)
    onStep?.(pass)
  }
}

// 지그재그·발작·떨림 없는 직선 사선(판정 테스트용).
function straightPass(vehicle) {
  const pass = beginSlteraPass(createSlteraPass(), { bounds, rand: seq([0.1, 0.1, 0.1, 0.9, 0.1]), vehicle })
  pass.waypointCount = 0
  pass.jerkCount = 0
  pass.wobbleRad = 0
  return pass
}

describe('Nikuo bike shares the Sltera pass slots (no extra hazard frequency)', () => {
  it('alternates deterministically: the first pass is ≈50/50 by the gameKey/stage hash, then car and bike take turns', () => {
    let bikeFirst = 0; let total = 0
    for (const stageId of SLTERA_STAGE_IDS) {
      for (let gameKey = 0; gameKey < 1000; gameKey += 1) {
        const first = getSlteraPassVehicle(stageId, gameKey, 0)
        expect([CAR, BIKE]).toContain(first)
        expect(getSlteraPassVehicle(stageId, gameKey, 0)).toBe(first) // 같은 판 = 같은 탈것
        for (let n = 1; n < 6; n += 1) {
          expect(getSlteraPassVehicle(stageId, gameKey, n)).toBe(n % 2 === 0 ? first : first === CAR ? BIKE : CAR)
        }
        if (first === BIKE) bikeFirst += 1
        total += 1
      }
    }
    expect(bikeFirst / total).toBeGreaterThan(0.45)
    expect(bikeFirst / total).toBeLessThan(0.55)
    // 다시 시작할 때마다(gameKey +1) 첫 탈것이 고르게 섞인다 — 같은 쪽으로 길게 몰리지 않는다(섞기 전 FNV만으로는 stage1
    // 0~10판이 전부 차, 11~23판이 전부 바이크였다).
    for (const stageId of SLTERA_STAGE_IDS) {
      const firsts = Array.from({ length: 200 }, (_, k) => getSlteraPassVehicle(stageId, k, 0))
      let longest = 1; let run = 1; let switches = 0
      for (let k = 1; k < firsts.length; k += 1) {
        if (firsts[k] === firsts[k - 1]) { run += 1; longest = Math.max(longest, run) } else { run = 1; switches += 1 }
      }
      expect(longest).toBeLessThanOrEqual(9)
      expect(switches).toBeGreaterThan(70)
      expect(new Set(firsts.slice(0, 6)).size).toBe(2) // 처음 몇 판 안에 둘 다 나온다
    }
  })

  it('never adds passes: the runtime gate starts exactly the same passes at the same times; only the vehicle alternates', () => {
    for (const stageId of SLTERA_STAGE_IDS) {
      for (let gameKey = 0; gameKey < 60; gameKey += 1) {
        const run = createSlteraRunState()
        const started = []
        const vehicles = []
        for (let t = 0; t <= 320_000; t += 100) {
          if (!consumeSlteraPassStart(run, stageId, gameKey, t)) continue
          started.push(t)
          vehicles.push(takeSlteraPassVehicle(run, stageId, gameKey))
        }
        const expected = getSlteraPassTimesMs(stageId, gameKey, 320_000).filter((ms) => isSlteraNaturalStartAllowed(stageId, ms))
        expect(started.map((t) => Math.floor(t / 100))).toEqual(expected.map((ms) => Math.ceil(ms / 100)))
        expect(run.vehicleIndex).toBe(started.length)
        expect(vehicles[0]).toBe(getSlteraPassVehicle(stageId, gameKey, 0))
        for (let i = 1; i < vehicles.length; i += 1) expect(vehicles[i]).not.toBe(vehicles[i - 1])
      }
    }
  })

  it('the owner instant-spawn cheat follows the same alternation — two taps show both vehicles', () => {
    const run = createSlteraRunState()
    const seen = []
    for (let tap = 0; tap < 2; tap += 1) {
      expect(requestSlteraInstantPassOn(run)).toBe(true)
      expect(consumeSlteraPassStart(run, 'stage2', 7, 1_000)).toBe(true)
      const vehicle = takeSlteraPassVehicle(run, 'stage2', 7)
      beginSlteraPass(run.pass, { bounds, playerX: 0, playerZ: 0, rand: lcg(30 + tap), vehicle })
      expect(run.pass.vehicle).toBe(vehicle)
      runPass(run.pass)
      seen.push(vehicle)
    }
    expect(new Set(seen)).toEqual(new Set([CAR, BIKE]))
    expect(run.passIndex).toBe(0) // 즉시 출현은 자연 일정을 건드리지 않는다
  })
})

describe('Nikuo bike hit box (bike-sized; every other Sltera rule identical)', () => {
  it('is the bike mesh footprint at the bike scale (car ×1.3, 11-29 Terry): ≈1.53u long × ≈0.51u wide (car 2.07u × 1.06u)', () => {
    expect(SLTERA_SIZE_SCALE).toBeCloseTo(0.56, 12) // 차 크기는 그대로
    expect(NIKUO_BIKE_SIZE_SCALE).toBeCloseTo(SLTERA_SIZE_SCALE * 1.3, 12) // =0.728
    expect(NIKUO_BIKE_HALF_LENGTH).toBeCloseTo(NIKUO_BIKE_BASE_HALF_LENGTH * NIKUO_BIKE_SIZE_SCALE, 12)
    expect(NIKUO_BIKE_HALF_WIDTH).toBeCloseTo(NIKUO_BIKE_BASE_HALF_WIDTH * NIKUO_BIKE_SIZE_SCALE, 12)
    expect(NIKUO_BIKE_HALF_LENGTH * 2).toBeCloseTo(1.5288, 3)
    expect(NIKUO_BIKE_HALF_WIDTH * 2).toBeCloseTo(0.5096, 3)
    expect(NIKUO_BIKE_HALF_LENGTH).toBeLessThan(SLTERA_HALF_LENGTH)
    expect(NIKUO_BIKE_HALF_WIDTH).toBeLessThan(SLTERA_HALF_WIDTH)
    // 화면 밖 출발·퇴장 여유(차 귀퉁이 기준)가 1.3배 바이크도 덮는다 — 바이크 전체가 화면 밖에서 나타나고 사라진다.
    const bikeCorner = Math.hypot(NIKUO_BIKE_HALF_LENGTH, NIKUO_BIKE_HALF_WIDTH)
    expect(bikeCorner).toBeLessThan(SLTERA_BODY_CORNER)
    expect(SLTERA_EDGE_MARGIN).toBeGreaterThan(bikeCorner)
    expect(SLTERA_OFFSCREEN_PAD).toBeGreaterThan(bikeCorner)
    // NikuoBike.jsx의 실제 메시(바퀴 포함, 외곽선 제외) 크기와 맞는다.
    const g = getNikuoBikeGeometries()
    const box = (geo) => { geo.computeBoundingBox(); return geo.boundingBox.clone() }
    const b = box(g.body).union(box(g.tail)).union(box(g.head))
    for (const [key, w] of [['frontWheel', NIKUO_BIKE_WHEELS.front], ['rearWheel', NIKUO_BIKE_WHEELS.rear]]) {
      b.union(box(g[key]).translate(new THREE.Vector3(0, w.radius, w.z)))
    }
    expect(Math.abs((b.max.z - b.min.z) / 2 - NIKUO_BIKE_BASE_HALF_LENGTH)).toBeLessThan(0.02)
    expect(Math.abs(Math.max(b.max.x, -b.min.x) - NIKUO_BIKE_BASE_HALF_WIDTH)).toBeLessThan(0.01)
    expect(Math.abs((b.max.z + b.min.z) / 2)).toBeLessThan(0.02) // 가운데가 바이크 원점(=판정박스 중심)
  })

  it('a bike pass uses the bike box for the body, the sweep, push-out and Rosari; a car pass keeps the car box', () => {
    const car = straightPass(CAR)
    const bike = straightPass(BIKE)
    expect(car.vehicle).toBe(CAR)
    expect(bike.vehicle).toBe(BIKE)
    // 착지 뒤 땅 위(swept — 판정하는 step)까지 같이 달린다.
    for (let i = 0; i < 600 && !(car.landedMs > 0 && car.elapsedMs > car.landedMs + 100); i += 1) {
      stepSlteraPass(car, STEP_MS); stepSlteraPass(bike, STEP_MS)
    }
    expect(car.swept && bike.swept).toBe(true)
    expect(car.phase).toBe(SLTERA_PHASE.DRIVE)
    // 같은 rand면 같은 경로(경로·지그재그·점프 규칙은 탈것과 무관 — 장애물 없음).
    expect(bike.x).toBe(car.x)
    expect(bike.z).toBe(car.z)
    expect(getSlteraBodyBox(car, {})).toMatchObject({ halfWidth: SLTERA_HALF_WIDTH, halfDepth: SLTERA_HALF_LENGTH })
    expect(getSlteraBodyBox(bike, {})).toMatchObject({ halfWidth: NIKUO_BIKE_HALF_WIDTH, halfDepth: NIKUO_BIKE_HALF_LENGTH })
    const cb = {}; const bb = {}
    getSlteraSweepBox(car, cb)
    getSlteraSweepBox(bike, bb)
    expect(bb.halfWidth).toBeCloseTo(NIKUO_BIKE_HALF_WIDTH, 9)
    expect(cb.halfWidth).toBeCloseTo(SLTERA_HALF_WIDTH, 9)
    // 옆으로 0.4u 떨어진 좀비(반경 0.28): 차는 친다, 바이크는 안 친다.
    const sideX = Math.cos(bb.yaw); const sideZ = -Math.sin(bb.yaw)
    const zx = bike.x + sideX * 0.6; const zz = bike.z + sideZ * 0.6
    expect(isPointInOrientedBox2D(cb.centerX, cb.centerZ, cb.yaw, cb.halfWidth + 0.28, cb.halfDepth + 0.28, zx, zz)).toBe(true)
    expect(isPointInOrientedBox2D(bb.centerX, bb.centerZ, bb.yaw, bb.halfWidth + 0.28, bb.halfDepth + 0.28, zx, zz)).toBe(false)
    expect(isCircleInSlteraBody(car, zx, zz, 0.28)).toBe(true)
    expect(isCircleInSlteraBody(bike, zx, zz, 0.28)).toBe(false)
    expect(pushOutOfSlteraBody(bike, zx, zz, 0.28, {})).toBe(false)
    // 밀어내기는 바이크 옆면까지만.
    const near = {}
    expect(pushOutOfSlteraBody(bike, bike.x + sideX * 0.3, bike.z + sideZ * 0.3, 0.28, near)).toBe(true)
    expect(Math.hypot(near.x - bike.x, near.z - bike.z)).toBeCloseTo(NIKUO_BIKE_HALF_WIDTH + 0.28 + 0.02, 6)
    // 로자리: 옆 0.6u면 차에는 맞고 바이크에는 안 맞는다. 바이크 옆 0.4u면 맞는다 — 피해는 같은 최대 HP 15%, 질주당 1회.
    expect(checkSlteraPlayerHit(car, zx, zz, 100)).toBeCloseTo(100 * SLTERA_PLAYER_DAMAGE_RATIO, 9)
    expect(checkSlteraPlayerHit(bike, zx, zz, 100)).toBe(0)
    const rx = bike.x + sideX * (NIKUO_BIKE_HALF_WIDTH + SLTERA_PLAYER_RADIUS - 0.05)
    const rz = bike.z + sideZ * (NIKUO_BIKE_HALF_WIDTH + SLTERA_PLAYER_RADIUS - 0.05)
    expect(checkSlteraPlayerHit(bike, rx, rz, 100)).toBeCloseTo(15, 9)
    expect(checkSlteraPlayerHit(bike, rx, rz, 100)).toBe(0)
    // 치기 규칙은 같다: 65% 굴림, 60 피해, 보스·마틸다 20.
    expect(rollSlteraRunOver(bike, 1, 0, null, 'E01', () => 0.64)).toBe(SLTERA_RUN_OVER_DAMAGE)
    expect(rollSlteraRunOver(bike, 2, 0, null, 'E01', () => 0.66)).toBe(0)
    expect(rollSlteraRunOver(bike, 3, 0, null, 'B01', () => 0.1)).toBe(SLTERA_BOSS_DAMAGE)
    expect(rollSlteraRunOver(bike, 1, 0, null, 'E01', () => 0)).toBe(0) // 질주당 적마다 한 번
  })

  it('does not run anything over while the bike is still off screen', () => {
    const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand: lcg(6), vehicle: BIKE })
    stepSlteraPass(pass, STEP_MS)
    expect(getSlteraSweepBox(pass, {}, bounds)).toBe(false)
  })

  it('on the real Stage 1-5 props: never sits inside a prop while solid and every run ends with one jump and one exit dash', () => {
    const rand = lcg(2811)
    for (const stageId of SLTERA_STAGE_IDS) {
      const obstacles = getStageObjectSightObstacles(stageId)
      expect(obstacles.length).toBeGreaterThan(0)
      let inside = 0
      for (let k = 0; k < 30; k += 1) {
        const px = (rand() - 0.5) * 8; const pz = (rand() - 0.5) * 8
        const view = { minX: px + bounds.minX, maxX: px + bounds.maxX, minZ: pz + bounds.minZ, maxZ: pz + bounds.maxZ }
        const pass = beginSlteraPass(createSlteraPass(), { bounds: view, playerX: px, playerZ: pz, obstacles, rand, vehicle: BIKE })
        for (let steps = 0; steps < 5_000 && pass.phase !== SLTERA_PHASE.DONE; steps += 1) {
          stepSlteraPass(pass, STEP_MS, px, pz)
          if (pass.solid) for (const o of obstacles) if (getSlteraObstacleOverlap(pass, o) >= 1e-6) inside += 1
        }
        expect(pass.phase).toBe(SLTERA_PHASE.DONE)
        expect(pass.elapsedMs).toBeLessThan(12_000)
        expect(pass.jumps).toBe(1)
        expect(pass.exitDashes).toBe(1)
      }
      expect(inside).toBe(0)
    }
  })
})

describe('Nikuo bike entrance: same jump and thud, but ONE FRONT FLIP around the lateral axis (Terry "오토바이는 정면 1회전이야")', () => {
  it('flips nose-over around the bike lateral (X) axis only, monotonic from 0 to exactly 2π, upright after landing', () => {
    const rand = lcg(1128)
    const spin = { x: 0, z: 0 }
    for (let k = 0; k < 120; k += 1) {
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand, vehicle: BIKE })
      let last = 0
      let airSteps = 0
      let peak = 0
      runPass(pass, (p) => {
        getSlteraJumpSpinInto(p, spin)
        expect(spin.z).toBe(0) // 진행축(옆) 회전은 없다
        expect(spin.x).toBeGreaterThanOrEqual(last) // 코가 앞으로 숙여 넘어가는 한 방향(+X)으로만
        last = spin.x
        if (p.airborne) { airSteps += 1; peak = Math.max(peak, p.jumpHeight) }
      }, k % 3 === 0 ? 50 : STEP_MS)
      expect(pass.jumps).toBe(1)
      expect(airSteps).toBeGreaterThan(0)
      expect(peak).toBeGreaterThan(0)
      getSlteraJumpSpinInto(pass, spin)
      expect(spin.x).toBe(SLTERA_JUMP_ROLL_RAD)
      expect(spin.x).toBe(Math.PI * 2) // 정확히 1회전
      expect(spin.z).toBe(0)
      expect(pass.landedMs).toBeGreaterThan(pass.jumpTakeoffMs) // 착지(쿵) 있음
    }
  })

  it('the car keeps its sideways roll around the travel axis (unchanged)', () => {
    const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand: lcg(9) })
    expect(pass.vehicle).toBe(CAR)
    runPass(pass)
    const spin = getSlteraJumpSpinInto(pass, {})
    expect(spin.x).toBe(0)
    expect(Math.abs(spin.z)).toBe(Math.PI * 2)
  })

  it('is wired: SlteraEvent picks the vehicle per pass, renders NikuoBike (Nikuo only) at the bike scale (car ×1.3) with a lateral-axis flip, lean, wheels and its own tail trail', () => {
    const src = readFileSync(new URL('../components/SlteraEvent.jsx', import.meta.url), 'utf8')
    expect(src).toContain('const vehicle = takeSlteraPassVehicle(s.run, stageId, gameKey)')
    expect(src).toMatch(/obstacles: getStageObjectSightObstacles\(stageId\), vehicle,/)
    expect(src).toContain('<group ref={bikeRef} visible={false} scale={NIKUO_BIKE_SIZE_SCALE}>')
    expect(src).toContain('bike.scale.setScalar(NIKUO_BIKE_SIZE_SCALE)')
    expect(src).toContain('bikeSpeedRef.current = speed / NIKUO_BIKE_SIZE_SCALE')
    expect(src).not.toMatch(/sampleNikuoBikeTailTrail\([^)]*SLTERA_SIZE_SCALE/) // 잔상도 바이크 배율
    expect(src).toContain('<group ref={carRef} visible={false} scale={SLTERA_SIZE_SCALE}>') // 차는 그대로
    expect(src).toContain('<NikuoBike speedRef={bikeSpeedRef} leanRef={bikeLeanRef} />')
    expect(src).not.toMatch(/<NikuoBike[^>]*passenger/) // 스테이지에서는 니쿠오만 탄다(로자리는 걸어서 플레이)
    expect(src).toContain('flip.rotation.x = spin.x')
    expect(src).toContain('nikuoBikeLean(speed, yawRate)')
    expect(src).toContain('<SlteraTailTrail ref={bikeTrailRef} />')
    expect(src).toContain('sampleNikuoBikeTailTrail(bikeTrailRef.current')
    expect(src).toMatch(/isBike && dashing/)
    // 소리: 차와 같은 큐만(새 오디오 없음).
    const ids = [...src.matchAll(/emitSfx\(\{ id: '([^']+)'/g)].map((m) => m[1])
    expect(new Set(ids)).toEqual(new Set(['slteraEngine', 'slteraFlip', 'slteraLand', 'slteraBoost', 'slteraCrash']))
  })
})
