import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  SLTERA_BASE_HALF_LENGTH, SLTERA_BASE_HALF_WIDTH, SLTERA_BASE_SPEED, SLTERA_BOSS_DAMAGE, SLTERA_EDGE_MARGIN,
  SLTERA_HALF_LENGTH, SLTERA_HALF_WIDTH, SLTERA_MAX_DEVIATION_RAD, SLTERA_PHASE, SLTERA_PLAYER_DAMAGE_RATIO,
  SLTERA_PLAYER_RADIUS, SLTERA_ROSARI_CLEARANCE, SLTERA_ROSARI_SPAN, SLTERA_RUN_OVER_CHANCE, SLTERA_RUN_OVER_DAMAGE,
  SLTERA_SIZE_SCALE, SLTERA_SPEED, SLTERA_SPEED_SCALE, SLTERA_STAGE_IDS, SLTERA_THUD_GAP_MS,
  SLTERA_BOUNCE_SEC, SLTERA_MAX_BOUNCES, SLTERA_OFFSCREEN_PAD, SLTERA_EXIT_MODE_SEC, getSlteraBodyBox, getSlteraObstacleOverlap,
  beginSlteraPass, checkSlteraPlayerHit, claimSlteraThud, consumeSlteraPassStart, createSlteraPass, createSlteraRunState,
  SLTERA_DEADLINE_CLEAR_MS, getSlteraDeadlineMs, getSlteraPassStartMs, isSlteraNaturalStartAllowed, getSlteraPassTimesMs, getSlteraSweepBox, isSlteraPointOnScreen,
  isSlteraStage, requestSlteraInstantPassOn, rollSlteraRunOver, slteraViewHalfWidthAt, stepSlteraPass,
} from './slteraEvent.js'
import { getGameplayGroundReach } from './gameCameraFraming.js'
import {
  SLTERA_BOSS_SHOVE_DISTANCE, SLTERA_CAR_LENGTH, SLTERA_JUMP_AIR_SEC, SLTERA_JUMP_DISTANCE, SLTERA_JUMP_HEIGHT,
  SLTERA_JUMP_ROLL_RAD, SLTERA_LAUNCH_MIN_AWAY, SLTERA_PLAYER_LAUNCH_DISTANCE, SLTERA_PLAYER_LAUNCH_PEAK,
  SLTERA_PLAYER_LAUNCH_SEC, SLTERA_PORTAL_AVOID_RADIUS, SLTERA_SHOVE_DISTANCE, SLTERA_SHOVE_SEC, SLTERA_ZOMBIE_LAUNCH_DISTANCE,
  SLTERA_ZOMBIE_LAUNCH_PEAK, SLTERA_ZOMBIE_LAUNCH_SEC, SLTERA_ZOMBIE_RADIUS, SLTERA_BOSS_RADIUS, addSlteraLaunch,
  bumpSlteraOffBody, consumeSlteraLandingThud, createSlteraLaunchTable, getSlteraJumpHeight, getSlteraJumpRoll,
  getSlteraLandingSquash, getSlteraLaunchDirInto, getSlteraLaunchHeight, hasSlteraRolled, isCircleInSlteraBody,
  isSlteraBodySolid, isSlteraCarOnScreen, planSlteraLaunchDistance, pushOutOfSlteraBody, removeSlteraLaunchAt,
  resetSlteraPlayerLaunch, startSlteraPlayerLaunch, stepSlteraLaunchTable, stepSlteraPlayerLaunch,
  planSlteraLaunchInto, pushOutOfSlteraBodyWithin, SLTERA_JUMP_STATE, SLTERA_MAX_PASS_SEC,
} from './slteraEvent.js'
import {
  SLTERA_EXIT_DASH_AFTER_LANDING_SEC, SLTERA_EXIT_DASH_AT_MAX, SLTERA_EXIT_DASH_AT_MIN, SLTERA_EXIT_DASH_EDGE_MIN_PROGRESS,
  SLTERA_EXIT_DASH_RAMP_SEC, SLTERA_EXIT_DASH_REASON, SLTERA_EXIT_DASH_SPEED, SLTERA_EXIT_DASH_SPEED_MULT, SLTERA_EXIT_DASH_SQUAT_SEC,
  consumeSlteraExitBoost, consumeSlteraJumpStart, getSlteraExitDashSpeed, getSlteraExitDashSquat,
  consumeSlteraPlayerCrash, isSlteraCarPartOnScreen, isSlteraPlayerCrashPending,
} from './slteraEvent.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { isPointInOrientedBox2D } from './weaponCollision.js'
import { getStageObjectSightObstacles } from '../components/StageObjects/stageObjectColliders.js'

// 390×844 세로 화면에서 로자리(0,0)를 따라가는 게임 카메라가 보는 바닥(Game.jsx screenBounds와 같은 계산).
const reach = getGameplayGroundReach(30, 390 / 844)
const bounds = { minX: -reach.reachSideFar, maxX: reach.reachSideFar, minZ: -reach.reachUp, maxZ: reach.reachDown }
const height = bounds.maxZ - bounds.minZ
const seq = (values) => { let i = 0; return () => values[i++ % values.length] }
const lcg = (seed) => { let s = seed >>> 0; return () => { s = (s * 1103515245 + 12345) >>> 0; return s / 0x100000000 } }
const wrap = (a) => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2))
const STEP_MS = 1000 / 60

// 한 질주를 끝까지 시뮬레이션. onStep(pass)는 매 step 뒤 호출.
function runPass(pass, onStep, dtMs = STEP_MS) {
  for (let guard = 0; guard < 100_000 && pass.phase !== SLTERA_PHASE.DONE; guard += 1) {
    stepSlteraPass(pass, dtMs)
    onStep?.(pass)
  }
}

// 차 사각형(중심·네 귀퉁이) 중 하나라도 보이는 바닥 안이면 화면에 보이는 것으로 친다.
function carVisible(pass, view = bounds) {
  const fx = Math.sin(pass.heading); const fz = Math.cos(pass.heading)
  for (const [a, b] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const x = pass.x + fx * SLTERA_HALF_LENGTH * a + fz * SLTERA_HALF_WIDTH * b
    const z = pass.z + fz * SLTERA_HALF_LENGTH * a - fx * SLTERA_HALF_WIDTH * b
    if (isSlteraPointOnScreen(view, x, z)) return true
  }
  return false
}

// 경로의 지그재그·발작이 없는 직선 사선 질주(판정 테스트용).
function straightPass(rand = seq([0.1, 0.1, 0.1, 0.9, 0.1])) {
  const pass = beginSlteraPass(createSlteraPass(), { bounds, rand })
  pass.waypointCount = 0
  pass.jerkCount = 0
  pass.wobbleRad = 0
  return pass
}

describe('Sltera run schedule — appears in every Stage 1-5 run (unchanged by the 11-08 rework)', () => {
  it('schedules at least one pass in EVERY stage 1-5 run, finishing before the portal/Matilda warning', () => {
    expect(SLTERA_STAGE_IDS).toEqual(['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6'])
    // 최악의 질주 시간: 넓은 데스크톱 화면(40u × 20u) 사선을 사선 대비 최대 꺾임으로만 나아갈 때.
    const worstPassMs = (Math.hypot(40 + 2 * SLTERA_EDGE_MARGIN, 20 + 2 * SLTERA_EDGE_MARGIN) / (SLTERA_SPEED * Math.cos(SLTERA_MAX_DEVIATION_RAD))) * 1000
    for (const stageId of SLTERA_STAGE_IDS) {
      const deadline = getSlteraDeadlineMs(stageId)
      for (let gameKey = 0; gameKey < 500; gameKey += 1) {
        const times = getSlteraPassTimesMs(stageId, gameKey, deadline)
        expect(times.length).toBeGreaterThanOrEqual(3)
        expect(times[0]).toBeGreaterThanOrEqual(15_000)
        expect(times[0]).toBeLessThan(25_000)
        expect(times[2]).toBeLessThan(195_000)
        expect(times[0] + worstPassMs).toBeLessThan(deadline)
      }
    }
  })

  it('never runs a scheduled pass that would overlap the portal/Matilda warning — checks EVERY pass the runtime starts', () => {
    expect(SLTERA_DEADLINE_CLEAR_MS).toBe(12_000)
    for (const stageId of SLTERA_STAGE_IDS) {
      const deadline = getSlteraDeadlineMs(stageId)
      for (let gameKey = 0; gameKey < 200; gameKey += 1) {
        // 런타임과 같은 게이트로 0~320초를 100ms 간격으로 돌리고, 시작된 질주는 바로 끝났다고 친다.
        const run = createSlteraRunState()
        const started = []
        for (let t = 0; t <= 320_000; t += 100) {
          if (consumeSlteraPassStart(run, stageId, gameKey, t)) started.push(t)
        }
        expect(started.length).toBeGreaterThanOrEqual(2) // 첫 질주(15~25초)와 100~110초 질주는 늘 달린다
        expect(started[0]).toBeLessThan(25_100)
        for (const t of started) {
          // 시작이 예고 12초 전보다 이르거나 예고 12초 뒤 이후 — 세로 화면 최대 질주(≈11초)가 예고와 겹치지 않는다.
          expect(t <= deadline - SLTERA_DEADLINE_CLEAR_MS || t >= deadline + SLTERA_DEADLINE_CLEAR_MS).toBe(true)
        }
        // 모든 예정 질주 중 예고 앞뒤 12초 안은 정확히 건너뛰고, 나머지는 전부 달린다.
        const scheduled = getSlteraPassTimesMs(stageId, gameKey, 320_000)
        const expected = scheduled.filter((ms) => isSlteraNaturalStartAllowed(stageId, ms))
        expect(started.map((t) => Math.floor(t / 100))).toEqual(expected.map((ms) => Math.ceil(ms / 100)))
      }
    }
    // 즉시 출현은 예고 근처에서도 받는다(테리가 보며 지시하는 용도).
    const run = createSlteraRunState()
    run.passIndex = 99
    requestSlteraInstantPassOn(run)
    expect(consumeSlteraPassStart(run, 'stage1', 1, getSlteraDeadlineMs('stage1') - 1_000)).toBe(true)
  })

  it('is deterministic per run and repeats every 85 seconds', () => {
    expect(getSlteraPassStartMs('stage2', 7, 0)).toBe(getSlteraPassStartMs('stage2', 7, 0))
    expect(getSlteraPassStartMs('stage2', 7, 1) - getSlteraPassStartMs('stage2', 7, 0)).toBe(85_000)
    const distinct = new Set(Array.from({ length: 50 }, (_, k) => getSlteraPassStartMs('stage1', k, 0)))
    expect(distinct.size).toBeGreaterThan(10)
  })

  it('leaves draft stages 6-10 alone', () => {
    for (const stageId of ['stage7', 'stage8', 'stage9', 'stage10']) {
      expect(isSlteraStage(stageId)).toBe(false)
      expect(getSlteraPassStartMs(stageId, 1, 0)).toBe(Infinity)
    }
  })

  it('is mounted in Game.jsx for the Sltera stages, keyed by run', () => {
    const game = readFileSync(new URL('../components/Game.jsx', import.meta.url), 'utf8')
    expect(game).toMatch(/isSlteraStage\(currentStageId\) && <SlteraEvent key=\{`\$\{gameKey\}:\$\{currentStageId\}`\}/)
  })
})

describe('Sltera size and speed (Terry 11-13: 2x then -30% = 1.4x the 11-08 size, 1.5x the 11-08 speed; 11-22: size x1.2)', () => {
  // 11-08판: 크기 1/3(판정 길이 1.23u·폭 0.63u), 속도 1/5(2.8u/s).
  const OLD_HALF_LENGTH = SLTERA_BASE_HALF_LENGTH / 3
  const OLD_HALF_WIDTH = SLTERA_BASE_HALF_WIDTH / 3
  const OLD_SPEED = SLTERA_BASE_SPEED / 5

  it('scales the hit box and the visual together to 1.2x the 11-13 car (판정박스 2.07u x 1.06u)', () => {
    expect(SLTERA_SIZE_SCALE).toBeCloseTo((2 / 3) * 0.7 * 1.2, 12)
    expect(SLTERA_BASE_HALF_LENGTH * 2).toBeCloseTo(3.7, 9)
    expect(SLTERA_BASE_HALF_WIDTH * 2).toBeCloseTo(1.9, 9)
    // 2배판(길이 2.47u·폭 1.27u)의 0.7배(11-13) = 11-08판(1.23u·0.63u)의 1.4배, 11-22에 다시 1.2배 = 11-08판의 1.68배.
    expect(SLTERA_HALF_LENGTH).toBeCloseTo(OLD_HALF_LENGTH * 2 * 0.7 * 1.2, 12)
    expect(SLTERA_HALF_WIDTH).toBeCloseTo(OLD_HALF_WIDTH * 2 * 0.7 * 1.2, 12)
    expect(SLTERA_HALF_LENGTH).toBeCloseTo(OLD_HALF_LENGTH * 1.68, 12)
    expect(SLTERA_HALF_WIDTH).toBeCloseTo(OLD_HALF_WIDTH * 1.68, 12)
    expect(SLTERA_HALF_LENGTH * 2).toBeCloseTo(2.072, 3)
    expect(SLTERA_HALF_WIDTH * 2).toBeCloseTo(1.064, 3)
    // 크기에 묶인 화면 밖 여유들은 차 귀퉁이 거리에서 뽑는다(2배판 1.5u·1.45u → 11-22 ≈1.27u·≈1.22u).
    const corner = Math.hypot(SLTERA_HALF_LENGTH, SLTERA_HALF_WIDTH)
    expect(SLTERA_EDGE_MARGIN).toBeCloseTo(corner + 0.11, 12)
    expect(SLTERA_OFFSCREEN_PAD).toBeCloseTo(corner + 0.06, 12)
    expect(SLTERA_ROSARI_CLEARANCE).toBeCloseTo(1.3 + (SLTERA_HALF_WIDTH - OLD_HALF_WIDTH), 12)
    const src = readFileSync(new URL('../components/SlteraEvent.jsx', import.meta.url), 'utf8')
    expect(src).toContain('<group ref={carRef} visible={false} scale={SLTERA_SIZE_SCALE}>')
    // 차체 판정박스 = 지금 위치·방향의 OBB.
    const pass = straightPass()
    for (let i = 0; i < 300; i += 1) stepSlteraPass(pass, STEP_MS)
    const body = getSlteraBodyBox(pass, {})
    expect(body).toEqual({ centerX: pass.x, centerZ: pass.z, yaw: pass.heading, halfWidth: SLTERA_HALF_WIDTH, halfDepth: SLTERA_HALF_LENGTH })
    // 판정 폭: 차 중심선에서 옆으로 0.4u인 좀비는 11-08판(반폭 0.317)이면 안 치였지만 이제는 친다. 0.6u는 안 친다
    // (2배판 반폭 0.633이면 쳤다. 11-22 반폭 0.532).
    const box = {}
    getSlteraSweepBox(pass, box)
    const sideX = Math.cos(box.yaw); const sideZ = -Math.sin(box.yaw)
    expect(box.halfWidth).toBeCloseTo(SLTERA_HALF_WIDTH, 9)
    expect(isPointInOrientedBox2D(box.centerX, box.centerZ, box.yaw, box.halfWidth, box.halfDepth, box.centerX + sideX * 0.4, box.centerZ + sideZ * 0.4)).toBe(true)
    expect(isPointInOrientedBox2D(box.centerX, box.centerZ, box.yaw, OLD_HALF_WIDTH, box.halfDepth, box.centerX + sideX * 0.4, box.centerZ + sideZ * 0.4)).toBe(false)
    expect(isPointInOrientedBox2D(box.centerX, box.centerZ, box.yaw, box.halfWidth, box.halfDepth, box.centerX + sideX * 0.6, box.centerZ + sideZ * 0.6)).toBe(false)
    expect(isPointInOrientedBox2D(box.centerX, box.centerZ, box.yaw, OLD_HALF_WIDTH * 2, box.halfDepth, box.centerX + sideX * 0.6, box.centerZ + sideZ * 0.6)).toBe(true)
  })

  it('drives at 1.5x the 11-08 speed (4.2u/s) along its actual (zigzag) path — until the exit dash', () => {
    expect(SLTERA_SPEED_SCALE).toBeCloseTo(3 / 10, 12)
    expect(SLTERA_BASE_SPEED).toBe(14)
    expect(SLTERA_SPEED).toBeCloseTo(OLD_SPEED * 1.5, 12)
    expect(SLTERA_SPEED).toBeCloseTo(4.2, 12)
    const rand = lcg(4242)
    for (let k = 0; k < 20; k += 1) {
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand })
      let path = 0; let ms = 0
      // 11-15: 퇴장 가속 전(지그재그 주행)만 잰다 — 퇴장 속도는 아래 'exit dash' 절.
      runPass(pass, (p) => { if (!p.exitDash) { path += Math.hypot(p.x - p.prevX, p.z - p.prevZ); ms += STEP_MS } })
      const speed = path / (ms / 1000)
      expect(speed).toBeGreaterThan(4.2 * 0.98)
      expect(speed).toBeLessThanOrEqual(4.2 * 1.0001)
    }
  })
})

describe('Sltera path: diagonal, zigzag, broken-car chaos (Terry 11-08)', () => {
  it('enters off-screen near one corner and leaves off-screen near the opposite corner', () => {
    const rand = lcg(77)
    const cx = (bounds.minX + bounds.maxX) / 2
    const corners = new Set()
    for (let k = 0; k < 300; k += 1) {
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand })
      expect(pass.phase).toBe(SLTERA_PHASE.DRIVE)
      // 출발: 화면 밖, 차 전체가 아직 안 보인다.
      expect(isSlteraPointOnScreen(bounds, pass.entryX, pass.entryZ)).toBe(false)
      expect(carVisible(pass)).toBe(false)
      const su = Math.sign(pass.entryX - cx)
      const sv = pass.entryZ < (bounds.minZ + bounds.maxZ) / 2 ? -1 : 1
      corners.add(`${su},${sv}`)
      // 모서리 근처: 가로는 바깥 40% 안(또는 옆 변 밖), 세로는 그 변에서 화면 높이 15% 안(또는 위/아래 변 밖).
      const nearCorner = (x, z, cu, cv) => {
        const edgeZ = cv < 0 ? bounds.minZ : bounds.maxZ
        const inZ = cv < 0 ? z <= edgeZ + height * 0.15 : z >= edgeZ - height * 0.15
        const inX = cu * (x - cx) >= slteraViewHalfWidthAt(bounds, edgeZ) * 0.6
        return inZ && inX
      }
      expect(nearCorner(pass.entryX, pass.entryZ, su, sv)).toBe(true)
      expect(nearCorner(pass.exitX, pass.exitZ, -su, -sv)).toBe(true)
      const e0X = pass.entryX; const e0Z = pass.entryZ; const d0X = pass.dirX; const d0Z = pass.dirZ; const len0 = pass.length
      runPass(pass)
      // 끝: 사선 뒤쪽(반대 모서리 쪽 절반)에서 급가속 직선 퇴장으로 화면 밖까지 가서 사라진다(11-15 — 그 자리에서
      // 화면을 가장 빨리 벗어나는 쪽이라 반대 모서리 바로 그 변이 아닐 수 있다).
      expect(pass.exitDashes).toBe(1)
      expect((pass.exitDashStartX - e0X) * d0X + (pass.exitDashStartZ - e0Z) * d0Z).toBeGreaterThan(len0 * 0.5)
      // (11-22 Terry: 퇴장 각은 무작위 — 끝 자리가 반대 모서리 쪽이라는 보장은 없앴다. 퇴장 방향 분포는 'random exit angle' 테스트.)
      // 퇴장 중 끝 = 차 전체가 (지금) 화면 밖(11-15 balanceqa — 퇴장 직선 길이가 아니라 화면 밖으로 완전히 나간 순간).
      expect(isSlteraPointOnScreen(bounds, pass.x, pass.z, -SLTERA_OFFSCREEN_PAD)).toBe(false)
      expect(carVisible(pass)).toBe(false)
    }
    expect(corners.size).toBe(4) // 네 모서리 모두에서 출발한다
  })

  it('never drives straight: irregular zigzag widths and timings plus sudden jerks', () => {
    const rand = lcg(2026)
    const reversals = []
    const allSwings = []
    const allGaps = []
    // 변동계수(표준편차/평균) — 규칙적인 사인파면 0에 가깝다.
    const cv = (list) => {
      const mean = list.reduce((a, b) => a + b, 0) / list.length
      return Math.sqrt(list.reduce((a, b) => a + (b - mean) ** 2, 0) / list.length) / mean
    }
    for (let k = 0; k < 40; k += 1) {
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand })
      const nX = pass.dirZ; const nZ = -pass.dirX
      const headings = []
      const airborne = []
      // 사선 기준 좌우 위치(w)의 꺾임: 직전 극값에서 0.35u 이상 되돌아오면 한 번 꺾인 것으로 센다.
      const peaks = []; const peakTimes = []
      let trend = 0; let extreme = NaN; let extremeT = 0; let lo = Infinity; let hi = -Infinity
      runPass(pass, (p) => {
        // 11-15: 급가속 직선 퇴장은 일부러 곧다 — 지그재그는 퇴장 전 구간만 본다.
        if (p.exitDash) return
        headings.push(p.heading)
        airborne.push(p.airborne || p.jumpState === 1)
        if (!carVisible(p)) return
        const w = (p.x - p.entryX) * nX + (p.z - p.entryZ) * nZ
        const t = p.elapsedMs
        if (trend === 0) {
          // 처음 0.35u 움직인 쪽이 첫 방향.
          lo = Math.min(lo, w); hi = Math.max(hi, w)
          if (hi - lo > 0.35) { trend = w >= hi ? 1 : -1; extreme = w; extremeT = t }
          return
        }
        if (trend > 0 ? w > extreme : w < extreme) { extreme = w; extremeT = t; return }
        if (Math.abs(w - extreme) > 0.35) { peaks.push(extreme); peakTimes.push(extremeT); trend = -trend; extreme = w; extremeT = t }
      })
      // 지그재그: 화면 안에서 좌우로 여러 번 꺾는다(질주마다 최소 1번, 아래에서 중앙값 3번 이상).
      // 11-13: 11-08판 설정 그대로도 질주 200번 중 ~2%는 2번이었다 — 최소 3번은 특정 난수열에서만 성립했다.
      // 11-15: 사선 65~75% 지점부터 급가속 직선 퇴장이라 화면 안 지그재그 구간이 짧아졌다(중앙값 5번 → 3번, 최소 2 → 1).
      expect(peaks.length).toBeGreaterThanOrEqual(1)
      reversals.push(peaks.length)
      // 좌우 폭·꺾임 박자는 질주 40번을 모아 아래에서 고르지 않음을 본다(한 질주의 꺾임 2~3번으로는 우연이 크다).
      allSwings.push(...peaks.slice(1).map((v, i) => Math.abs(v - peaks[i])))
      allGaps.push(...peakTimes.slice(1).map((t, i) => t - peakTimes[i]))
      // 직선 구간 없음: 어느 0.75초 구간을 봐도 차 방향이 6° 넘게 바뀐다(등장 점프 체공 0.8초는 공중이라 핸들이 없다 — 제외).
      for (let i = 0; i + 45 <= headings.length; i += 15) {
        if (airborne.slice(i, i + 46).some(Boolean)) continue
        const win = headings.slice(i, i + 45).map((h) => wrap(h - headings[i]))
        expect(Math.max(...win) - Math.min(...win)).toBeGreaterThan(0.1)
      }
      // 발작: 0.1초 안에 30° 가까이 확 꺾이는 순간이 있다.
      let maxJerk = 0
      for (let i = 6; i < headings.length; i += 1) maxJerk = Math.max(maxJerk, Math.abs(wrap(headings[i] - headings[i - 6])))
      expect(maxJerk).toBeGreaterThan(0.5)
    }
    reversals.sort((a, b) => a - b)
    expect(reversals[Math.floor(reversals.length / 2)]).toBeGreaterThanOrEqual(3)
    expect(cv(allSwings)).toBeGreaterThan(0.3)
    expect(cv(allGaps)).toBeGreaterThan(0.3)
  })

  it('always faces its direction of travel, even mid-swerve', () => {
    const rand = lcg(31337)
    for (let k = 0; k < 30; k += 1) {
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand })
      let wasDash = false
      runPass(pass, (p) => {
        // 퇴장 가속이 시작된 step은 그 step 안에서 방향을 한 번 튼다(±45° 안) — 그 step만 뺀다.
        const dashStarted = p.exitDash && !wasDash
        wasDash = p.exitDash
        if (dashStarted) return
        const travel = Math.atan2(p.x - p.prevX, p.z - p.prevZ)
        expect(Math.abs(wrap(p.heading - travel))).toBeLessThan(0.12)
      })
    }
    const src = readFileSync(new URL('../components/SlteraEvent.jsx', import.meta.url), 'utf8')
    expect(src).toContain('car.rotation.y = pass.heading')
  })

  it('stays on screen far longer than the 11-07 straight dash (≈0.75s → ≈4.6s median at 390×844 after the 11-15 exit dash)', () => {
    const rand = lcg(808)
    const onScreen = []
    for (let k = 0; k < 400; k += 1) {
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand })
      let visibleMs = 0
      runPass(pass, (p) => { if (carVisible(p)) visibleMs += STEP_MS })
      onScreen.push(visibleMs / 1000)
    }
    onScreen.sort((a, b) => a - b)
    // 11-07판: 보이는 가로 폭(가장 넓은 위쪽 8.4u) + 차 길이 3.7u를 14u/s로 — 1초도 안 됐다.
    const oldMaxSec = (bounds.maxX - bounds.minX + SLTERA_BASE_HALF_LENGTH * 2) / SLTERA_BASE_SPEED
    expect(oldMaxSec).toBeLessThan(1)
    // 11-08판(2.8u/s) 중앙값 ≈9.2초 → 11-13 속도 1.5배(4.2u/s)로 ≈6.2초(최소 ≈5초) → 11-15 사선 65~75%부터 급가속
    // 직선 퇴장으로 ≈4.6초(최소 ≈3.3초). 11-22 차 1.2배: 더 큰 차는 화면 밖 여유(귀퉁이 거리)를 더 빨리 넘어 최소가
    // ≈2.85초로 줄었다 — 하한 2.7초(더 낮추지 않는다).
    expect(onScreen[0]).toBeGreaterThan(2.7)
    const median = onScreen[Math.floor(onScreen.length / 2)]
    expect(median).toBeGreaterThan(4)
    expect(median).toBeLessThan(5.5)
    expect(median / oldMaxSec).toBeGreaterThan(4)
  })

  it('always finishes, even on a degenerate screen', () => {
    const flat = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 }
    const pass = beginSlteraPass(createSlteraPass(), { bounds: flat, rand: lcg(5) })
    runPass(pass)
    expect(pass.phase).toBe(SLTERA_PHASE.DONE)
    expect(Number.isFinite(pass.x) && Number.isFinite(pass.z)).toBe(true)
  })

  it('does not aim at a still Rosari: swerves near her row stay on the far side of the diagonal', () => {
    const rand = lcg(99)
    let hits = 0
    const N = 1000
    for (let k = 0; k < N; k += 1) {
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand })
      const nX = pass.dirZ; const nZ = -pass.dirX
      const pu = -pass.entryX * pass.dirX - pass.entryZ * pass.dirZ
      const pw = -pass.entryX * nX - pass.entryZ * nZ
      const away = pw >= 0 ? -1 : 1
      for (let i = 0; i < pass.waypointCount; i += 1) {
        if (Math.abs(pass.wpU[i] - pu) >= SLTERA_ROSARI_SPAN) continue
        const w = (pass.wpX[i] - pass.entryX) * nX + (pass.wpZ[i] - pass.entryZ) * nZ
        expect((w - pw) * away).toBeGreaterThanOrEqual(SLTERA_ROSARI_CLEARANCE - 1e-9)
      }
      runPass(pass, (p) => { if (checkSlteraPlayerHit(p, 0, 0, 100) > 0) hits += 1 })
    }
    // 11-07판(무작위 가로 차선)은 가만히 선 로자리를 질주당 ≈14% 쳤다. 11-08판 ≈7%. 2배판 ≈22%, 지금(1.4배·속도 1.5배)
    // ≈5%(비키기 여유는 늘어난 반폭만큼 넓혔다). 여전히 정통으로 노리지는 않는다.
    expect(hits / N).toBeGreaterThan(0.03)
    expect(hits / N).toBeLessThan(0.25)
  })
})

describe('Sltera run-over and Rosari damage', () => {
  it('rolls each enemy once per pass with the 65% chance', () => {
    const pass = beginSlteraPass(createSlteraPass(), { bounds, rand: lcg(1) })
    expect(rollSlteraRunOver(pass, 3, 1, null, 'E01', () => SLTERA_RUN_OVER_CHANCE - 0.01)).toBe(SLTERA_RUN_OVER_DAMAGE)
    expect(rollSlteraRunOver(pass, 3, 1, null, 'E01', () => 0)).toBe(0) // already rolled
    expect(rollSlteraRunOver(pass, 4, 1, null, 'E01', () => SLTERA_RUN_OVER_CHANCE)).toBe(0) // spared
    expect(rollSlteraRunOver(pass, 4, 1, null, 'E01', () => 0)).toBe(0) // spared stays spared
    expect(rollSlteraRunOver(pass, 3, 2, null, 'E01', () => 0)).toBe(SLTERA_RUN_OVER_DAMAGE) // reused slot = new enemy
    const boss = {}
    expect(rollSlteraRunOver(pass, -1, null, boss, 'B01', () => 0)).toBe(SLTERA_BOSS_DAMAGE)
    expect(rollSlteraRunOver(pass, -1, null, boss, 'B01', () => 0)).toBe(0)
    // 다음 질주는 새로 굴린다.
    beginSlteraPass(pass, { bounds, rand: lcg(2) })
    expect(rollSlteraRunOver(pass, 3, 1, null, 'E01', () => 0)).toBe(SLTERA_RUN_OVER_DAMAGE)
  })

  it('runs over roughly 65% of a crowd at random', () => {
    const pass = beginSlteraPass(createSlteraPass(), { bounds, rand: lcg(3) })
    const rand = lcg(12345)
    let hits = 0
    for (let i = 0; i < 2000; i += 1) if (rollSlteraRunOver(pass, i, 0, null, 'E01', rand) > 0) hits += 1
    expect(hits / 2000).toBeGreaterThan(0.6)
    expect(hits / 2000).toBeLessThan(0.7)
  })

  it('plays at most one run-over thud per 150 ms of game time', () => {
    expect(SLTERA_THUD_GAP_MS).toBe(150)
    const pass = beginSlteraPass(createSlteraPass(), { bounds, rand: lcg(4) })
    // 무리를 쓸고 가며 60fps 연속 프레임마다 쳐도(0~133ms) 첫 쿵만 즉시 울린다.
    const t0 = 20_000
    const frames = Array.from({ length: 9 }, (_, i) => t0 + i * (1000 / 60))
    expect(frames.map((t) => claimSlteraThud(pass, t))).toEqual([true, false, false, false, false, false, false, false, false])
    // 직전 쿵에서 150ms가 지나면 다시 허용 — 간격은 늘 직전 쿵 기준.
    expect(claimSlteraThud(pass, t0 + 149)).toBe(false)
    expect(claimSlteraThud(pass, t0 + 150)).toBe(true)
    // 같은 시각(한 렌더 프레임에 몰아 도는 고정 스텝 — 런 시계가 그대로)은 한 번만.
    expect(claimSlteraThud(pass, t0 + 150)).toBe(false)
    expect(claimSlteraThud(pass, t0 + 299)).toBe(false)
    expect(claimSlteraThud(pass, t0 + 300)).toBe(true)
    // 새 질주는 첫 쿵부터 다시 즉시.
    beginSlteraPass(pass, { bounds, rand: lcg(5) })
    expect(claimSlteraThud(pass, t0 + 310)).toBe(true)
    // 런타임은 이 게이트를 거쳐서만 치기 소리를 낸다. 11-15: 소리는 전용 코믹 큐 slteraCrash(칠 때마다 피치 0.92~1.12),
    // 착지는 slteraLand — 둘 다 같은 간격 제한(claimSlteraThud)을 거친다. 옛 zombieGiantThud는 더는 쓰지 않는다.
    const src = readFileSync(new URL('../components/SlteraEvent.jsx', import.meta.url), 'utf8')
    expect(src).toMatch(/else if \(ranOver && !isSlteraPlayerCrashPending\(pass\) && claimSlteraThud\(pass, elapsedMs\)\) \{[^}]*emitSfx\(\{ id: 'slteraCrash', volume: 0\.6, rate \}\)/)
    expect(src).toMatch(/if \(consumeSlteraLandingThud\(pass, elapsedMs\)\) \{\s+emitSfx\(\{ id: 'slteraLand'/)
    expect(src).not.toContain('zombieGiantThud')
  })

  it('has no warning phase and only runs zombies over while the car is on screen', () => {
    expect(Object.values(SLTERA_PHASE)).toEqual(['drive', 'done'])
    const src = readFileSync(new URL('../components/SlteraEvent.jsx', import.meta.url), 'utf8')
    expect(src).not.toMatch(/meshBasicMaterial|getSlteraTelegraphProgress|TELEGRAPH/)
    expect(src).toContain('const telegraphRef = useRef(-1)')
    const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand: lcg(6) })
    const box = {}
    // 출발 직후: 차가 아직 화면 밖 → 치기 판정 없음. 첫 프레임부터 움직인다.
    stepSlteraPass(pass, STEP_MS)
    expect(Math.hypot(pass.x - pass.entryX, pass.z - pass.entryZ)).toBeGreaterThan(0)
    expect(getSlteraSweepBox(pass, box, bounds)).toBe(false)
    let sawOnScreen = false
    let wasDash = false
    runPass(pass, (p) => {
      const on = getSlteraSweepBox(p, box, bounds)
      expect(on).toBe(isSlteraPointOnScreen(bounds, p.x, p.z))
      const dashStarted = p.exitDash && !wasDash // 퇴장 방향으로 트는 step은 폭 쪽으로도 늘어난다
      wasDash = p.exitDash
      if (!on || dashStarted) return
      sawOnScreen = true
      // 판정박스는 차체 방향 OBB를 이번 step 이동만큼 늘린 상자 — 앞으로 달릴 땐 폭은 거의 그대로.
      expect(box.halfWidth).toBeGreaterThanOrEqual(SLTERA_HALF_WIDTH)
      expect(box.halfWidth).toBeLessThan(SLTERA_HALF_WIDTH + 0.02)
      expect(box.halfDepth).toBeGreaterThanOrEqual(SLTERA_HALF_LENGTH)
      expect(box.yaw).toBe(p.heading)
    })
    expect(sawOnScreen).toBe(true)
  })

  it('damages Rosari exactly once per pass when the car runs into her', () => {
    const pass = straightPass()
    // 직선 사선의 한가운데에 로자리를 세운다.
    const mx = (pass.entryX + pass.exitX) / 2
    const mz = (pass.entryZ + pass.exitZ) / 2
    const damages = []
    runPass(pass, (p) => { const d = checkSlteraPlayerHit(p, mx, mz, 100); if (d > 0) damages.push(d) })
    expect(damages).toEqual([100 * SLTERA_PLAYER_DAMAGE_RATIO])
  })

  it('does not damage Rosari when she is just outside the (smaller) car', () => {
    const pass = straightPass()
    const mx = (pass.entryX + pass.exitX) / 2
    const mz = (pass.entryZ + pass.exitZ) / 2
    const off = SLTERA_HALF_WIDTH + SLTERA_PLAYER_RADIUS + 0.1
    const damages = []
    runPass(pass, (p) => { const d = checkSlteraPlayerHit(p, mx + pass.dirZ * off, mz - pass.dirX * off, 100); if (d > 0) damages.push(d) })
    expect(damages).toEqual([])
  })

  it('cannot tunnel past Rosari at a low frame rate', () => {
    const pass = straightPass()
    const mx = (pass.entryX + pass.exitX) / 2
    const mz = (pass.entryZ + pass.exitZ) / 2
    const damages = []
    // 250ms step = 0.7u per step; the swept box covers the whole step.
    runPass(pass, (p) => { const d = checkSlteraPlayerHit(p, mx, mz, 80); if (d > 0) damages.push(d) }, 250)
    expect(damages).toHaveLength(1)
  })
})

describe('Sltera instant spawn (owner cheat)', () => {
  it('starts a pass on request without touching the natural schedule, and ignores taps during a pass', () => {
    const stageId = 'stage1'
    const gameKey = 3
    const first = getSlteraPassStartMs(stageId, gameKey, 0)
    const run = createSlteraRunState()
    // 예정 전: 자연 출현 없음.
    expect(consumeSlteraPassStart(run, stageId, gameKey, 5_000)).toBe(false)
    // 탭 → 다음 프레임에 바로 시작(요청은 한 번만 쌓인다).
    expect(requestSlteraInstantPassOn(run)).toBe(true)
    expect(requestSlteraInstantPassOn(run)).toBe(false)
    expect(consumeSlteraPassStart(run, stageId, gameKey, 5_016)).toBe(true)
    expect(run.passIndex).toBe(0)
    beginSlteraPass(run.pass, { bounds, playerX: 0, playerZ: 0, rand: lcg(8) })
    expect(run.pass.phase).toBe(SLTERA_PHASE.DRIVE)
    // 질주 중 탭은 무시 — 끝난 뒤에도 쌓여 있지 않다.
    expect(requestSlteraInstantPassOn(run)).toBe(false)
    expect(consumeSlteraPassStart(run, stageId, gameKey, 6_000)).toBe(false)
    runPass(run.pass)
    expect(consumeSlteraPassStart(run, stageId, gameKey, 9_000)).toBe(false)
    // 자연 스케줄은 그대로: 첫 예정 시각이 되면 평소처럼 달린다.
    expect(consumeSlteraPassStart(run, stageId, gameKey, first - 1)).toBe(false)
    expect(consumeSlteraPassStart(run, stageId, gameKey, first)).toBe(true)
    expect(run.passIndex).toBe(1)
  })

  it('is wired: SlteraEvent registers the receiver for its run and starts the pass through the schedule gate', () => {
    const src = readFileSync(new URL('../components/SlteraEvent.jsx', import.meta.url), 'utf8')
    expect(src).toContain('useEffect(() => registerSlteraInstantSpawnTarget(() => requestSlteraInstantPassOn(state.current.run)), [])')
    expect(src).toContain('if (!consumeSlteraPassStart(s.run, stageId, gameKey, elapsedMs)) return')
  })
})

describe('Sltera obstacle physics (Terry 11-13: bounce back off obstacles, then change direction)', () => {
  // 직선 사선(지그재그·발작·떨림 없음) + 장애물. 튕긴 뒤 다시 까는 경로는 원래대로 지그재그다.
  function straightPassWith(obstacles, rand = seq([0.1, 0.1, 0.1, 0.9, 0.1])) {
    const pass = beginSlteraPass(createSlteraPass(), { bounds, obstacles, rand })
    pass.waypointCount = 0
    pass.jerkCount = 0
    pass.wobbleRad = 0
    return pass
  }
  const overlapsAny = (pass, obstacles) => obstacles.some((o) => getSlteraObstacleOverlap(pass, o) > 1e-6)

  it('is knocked back along its approach, then drives off in a new direction that no longer points into the obstacle', () => {
    const probe = straightPassWith([])
    // 사선 한가운데(화면 안)에 비스듬한 책상 하나.
    const desk = { x: (probe.entryX + probe.exitX) / 2, z: (probe.entryZ + probe.exitZ) / 2, halfX: 1.0, halfZ: 0.45, rotationY: 0.4 }
    const obstacles = [desk]
    const pass = straightPassWith(obstacles)
    let guard = 0
    while (pass.bounces === 0 && pass.phase !== SLTERA_PHASE.DONE && guard++ < 10_000) stepSlteraPass(pass, STEP_MS)
    expect(pass.bounces).toBe(1)
    const preHeading = pass.bounceFromHeading
    const preFx = Math.sin(preHeading); const preFz = Math.cos(preHeading)
    const nX = pass.contactNX; const nZ = pass.contactNZ
    expect(preFx * nX + preFz * nZ).toBeLessThan(0) // 장애물 쪽으로 달려들다 부딪혔다
    expect(overlapsAny(pass, obstacles)).toBe(false)
    const hitX = pass.x; const hitZ = pass.z
    // 튕김: 뒤로(부딪히기 전 진행 반대쪽으로) 짧게 밀리고 장애물에서 멀어진다. 밀리는 속도는 줄어든다.
    const pushes = []
    let px = pass.x; let pz = pass.z
    while (pass.bounceLeftSec > 0 && guard++ < 20_000) {
      stepSlteraPass(pass, STEP_MS)
      pushes.push(Math.hypot(pass.x - px, pass.z - pz))
      px = pass.x; pz = pass.z
      expect(overlapsAny(pass, obstacles)).toBe(false)
    }
    const backX = pass.x - hitX; const backZ = pass.z - hitZ
    const back = Math.hypot(backX, backZ)
    expect(back).toBeGreaterThan(0.4)
    expect(back).toBeLessThan(1.2) // ≈0.72u — 짧은 튕김
    expect((backX * preFx + backZ * preFz) / back).toBeLessThan(-0.9) // 진행 반대쪽으로
    expect(backX * nX + backZ * nZ).toBeGreaterThan(0) // 장애물에서 멀어지는 쪽
    expect(pushes.length).toBeGreaterThan(10)
    expect(pushes[pushes.length - 2]).toBeLessThan(pushes[0] * 0.25) // 줄어드는 튕김(마지막 프레임은 다시 달리기 시작분이 섞인다)
    expect(pushes.length * STEP_MS).toBeCloseTo(SLTERA_BOUNCE_SEC * 1000, -2)
    // 방향 전환: 새 사선은 부딪히기 전과 다르고, 장애물 면 바깥쪽을 본다.
    const newFx = Math.sin(pass.diagHeading); const newFz = Math.cos(pass.diagHeading)
    expect(Math.abs(wrap(pass.diagHeading - preHeading))).toBeGreaterThan(0.5)
    expect(newFx * nX + newFz * nZ).toBeGreaterThan(0.45) // 면 법선에서 60° 안
    expect(Math.abs(wrap(pass.heading - pass.diagHeading))).toBeLessThan(0.35) // 차체도 새 방향을 본다
    expect(pass.waypointCount).toBeGreaterThan(0) // 새 방향으로 다시 지그재그
    // 이어서 달려 화면 밖에서 끝난다 — 다시 같은 책상에 박히지 않는다.
    runPass(pass, (p) => expect(overlapsAny(p, obstacles)).toBe(false))
    expect(pass.phase).toBe(SLTERA_PHASE.DONE)
    expect(pass.bounces).toBe(1)
    expect(isSlteraPointOnScreen(bounds, pass.x, pass.z, -SLTERA_OFFSCREEN_PAD)).toBe(false)
  })

  it('never ends up inside an obstacle and always finishes, across many passes through a cluttered room', () => {
    // 세로 화면 안에 책상·사물함 같은 상자 14개(일부 회전). 무작위 질주 300번, 60fps와 20fps를 섞는다.
    const rand = lcg(1313)
    const obstacles = []
    for (let i = 0; i < 14; i += 1) {
      obstacles.push({
        x: lerpTest(bounds.minX + 1, bounds.maxX - 1, rand()),
        z: lerpTest(bounds.minZ + 1.5, bounds.maxZ - 1.5, rand()),
        halfX: lerpTest(0.3, 1.2, rand()),
        halfZ: lerpTest(0.25, 0.6, rand()),
        rotationY: rand() < 0.5 ? 0 : lerpTest(-0.8, 0.8, rand()),
      })
    }
    let bounced = 0; let brokeThrough = 0; let solidSteps = 0; let maxBounces = 0; let inside = 0
    for (let k = 0; k < 300; k += 1) {
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, obstacles, rand })
      const dt = k % 3 === 0 ? 50 : STEP_MS
      let steps = 0
      for (; steps < 20_000 && pass.phase !== SLTERA_PHASE.DONE; steps += 1) {
        stepSlteraPass(pass, dt, 0, 0)
        if (pass.solid) {
          solidSteps += 1
          for (const o of obstacles) if (getSlteraObstacleOverlap(pass, o) >= 1e-6) inside += 1
        }
      }
      expect(pass.phase).toBe(SLTERA_PHASE.DONE)
      expect(Number.isFinite(pass.x) && Number.isFinite(pass.z)).toBe(true)
      expect(pass.bounces).toBeLessThanOrEqual(SLTERA_MAX_BOUNCES)
      if (pass.bounces > 0) bounced += 1
      if (pass.brokeThrough) brokeThrough += 1
      maxBounces = Math.max(maxBounces, pass.bounces)
    }
    expect(inside).toBe(0)
    expect(solidSteps).toBeGreaterThan(10_000)
    expect(bounced).toBeGreaterThan(100) // 이 방에서는 대부분의 질주가 한 번 이상 튕긴다
    expect(brokeThrough / 300).toBeLessThan(0.15) // 끼임 안전장치(조기 탈출 포함)는 드물게만
  })

  it('does not collide while still off screen (props just outside the view cannot swallow a pass)', () => {
    const probe = straightPassWith([])
    // 출발 지점 바로 앞(아직 화면 밖)에 상자 — 화면에 들어와 겹침이 풀릴 때까지 통과한다.
    const block = { x: probe.entryX + probe.dirX * 0.5, z: probe.entryZ + probe.dirZ * 0.5, halfX: 0.6, halfZ: 0.6, rotationY: 0 }
    const pass = straightPassWith([block])
    let sawVisible = false
    runPass(pass, (p) => { if (isSlteraPointOnScreen(bounds, p.x, p.z)) sawVisible = true })
    expect(sawVisible).toBe(true)
    expect(pass.bounces).toBe(0)
  })

  it('on the real Stage 1-6 props: never sits inside a prop while solid, always finishes, rarely needs the stuck escape', () => {
    const rand = lcg(2611)
    for (const stageId of PROP_STAGE_IDS) {
      const obstacles = getStageObjectSightObstacles(stageId)
      expect(obstacles.length).toBeGreaterThan(0)
      const xs = obstacles.map((o) => o.x); const zs = obstacles.map((o) => o.z)
      const minX = Math.min(...xs); const maxX = Math.max(...xs); const minZ = Math.min(...zs); const maxZ = Math.max(...zs)
      let brokeThrough = 0; let bounced = 0; let inside = 0
      const N = 60
      for (let k = 0; k < N; k += 1) {
        // 카메라가 따라가는 로자리 자리(프랍 위는 피한다)를 중심으로 세로 화면을 잡는다.
        let px = 0; let pz = 0
        for (let t = 0; t < 30; t += 1) {
          px = lerpTest(minX, maxX, rand()); pz = lerpTest(minZ, maxZ, rand())
          if (!obstacles.some((o) => Math.abs(px - o.x) < o.halfX + 0.4 && Math.abs(pz - o.z) < o.halfZ + 0.4)) break
        }
        const view = { minX: px + bounds.minX, maxX: px + bounds.maxX, minZ: pz + bounds.minZ, maxZ: pz + bounds.maxZ }
        const pass = beginSlteraPass(createSlteraPass(), { bounds: view, playerX: px, playerZ: pz, obstacles, rand })
        for (let steps = 0; steps < 5_000 && pass.phase !== SLTERA_PHASE.DONE; steps += 1) {
          stepSlteraPass(pass, STEP_MS, px, pz)
          if (pass.solid) for (const o of obstacles) if (getSlteraObstacleOverlap(pass, o) >= 1e-6) inside += 1
        }
        expect(pass.phase).toBe(SLTERA_PHASE.DONE)
        if (pass.brokeThrough) brokeThrough += 1
        if (pass.bounces > 0) bounced += 1
      }
      expect(inside).toBe(0)
      // 실제 교실·복도·체육관·급식실·교무실·운동장에서 부딪혀 튕긴다(11-15 급가속 퇴장 뒤로는 뚫고 지나가 튕김이 조금 줄었다).
      // 11-22 차 1.2배: 더 큰 차로 튕긴 판 수가 약간 줄었다(60판 중 11) — 하한 10(더 낮추지 않는다).
      expect(bounced).toBeGreaterThanOrEqual(10)
      // 교무실(S5) 책상 섬 사이 통로(≈2.2u)는 1.73u 차체에도 넉넉하지 않아 가끔 끼임 안전장치로 뚫고 나간다.
      // 끼임 조기 탈출(같은 자리 세 번째 튕김·1.2초 제자리)도 뚫고 나가기로 센다.
      expect(brokeThrough / N).toBeLessThan(stageId === 'stage5' ? 0.25 : 0.12)
    }
  })

  it('on the real Stage 1-6 props: never ends while still visible, and every run fits the Matilda-warning clear window', () => {
    // balanceqa 11-13: 화면 가장자리에서 튕긴 뒤 경로가 1.5u로 잘려 화면 안에서 끝나(사라져) 버리던 회귀.
    // 차 귀퉁이까지 ≈1.16u(11-22 1.2배) — 끝날 때 차 중심이 화면에서 그보다 밖이어야 차 전체가 안 보인다.
    const corner = Math.hypot(SLTERA_HALF_LENGTH, SLTERA_HALF_WIDTH)
    expect(corner).toBeCloseTo(1.165, 2)
    const rand = lcg(777)
    let maxRunMs = 0
    for (const stageId of PROP_STAGE_IDS) {
      const obstacles = getStageObjectSightObstacles(stageId)
      const xs = obstacles.map((o) => o.x); const zs = obstacles.map((o) => o.z)
      const minX = Math.min(...xs); const maxX = Math.max(...xs); const minZ = Math.min(...zs); const maxZ = Math.max(...zs)
      let visibleEnds = 0
      for (let k = 0; k < 200; k += 1) {
        let px = 0; let pz = 0
        for (let t = 0; t < 30; t += 1) {
          px = lerpTest(minX, maxX, rand()); pz = lerpTest(minZ, maxZ, rand())
          if (!obstacles.some((o) => Math.abs(px - o.x) < o.halfX + 0.4 && Math.abs(pz - o.z) < o.halfZ + 0.4)) break
        }
        const view = { minX: px + bounds.minX, maxX: px + bounds.maxX, minZ: pz + bounds.minZ, maxZ: pz + bounds.maxZ }
        const pass = beginSlteraPass(createSlteraPass(), { bounds: view, playerX: px, playerZ: pz, obstacles, rand })
        const dt = k % 4 === 0 ? 50 : STEP_MS
        for (let steps = 0; steps < 5_000 && pass.phase !== SLTERA_PHASE.DONE; steps += 1) stepSlteraPass(pass, dt, px, pz)
        expect(pass.phase).toBe(SLTERA_PHASE.DONE)
        if (isSlteraPointOnScreen(view, pass.x, pass.z, -corner)) visibleEnds += 1
        maxRunMs = Math.max(maxRunMs, pass.elapsedMs)
      }
      expect(visibleEnds).toBe(0)
    }
    expect(maxRunMs).toBeLessThan(SLTERA_DEADLINE_CLEAR_MS)
    expect(SLTERA_EXIT_MODE_SEC * 1000).toBeLessThan(SLTERA_DEADLINE_CLEAR_MS)
  })

  it('never circles in place: Stage 6 props and a desk corridor/pocket narrower than the car (Terry 11-13 live report)', () => {
    // 라이브: "책상 사이에 끼어서 제자리만 맴돌다가 사라진다". 반경 1u 안 튕김 수, 화면 안 반경 1u 체류 시간,
    // 끝 위치(차 전체가 화면 밖)를 질주마다 본다.
    const corner = Math.hypot(SLTERA_HALF_LENGTH, SLTERA_HALF_WIDTH)
    const gap = 1.3 // 차 폭 1.06u < 통로 1.3u < 차 길이 2.07u
    expect(gap).toBeLessThan(SLTERA_HALF_LENGTH * 2)
    expect(gap).toBeGreaterThan(SLTERA_HALF_WIDTH * 2)
    const rand = lcg(6606)
    const stage6 = getStageObjectSightObstacles('stage6')
    let escaped = 0
    const runs = []
    for (let k = 0; k < 240; k += 1) {
      const scene = k % 3 // 0: 사선 위 좁은 통로, 1: 끝이 막힌 좁은 주머니, 2: 운동장(S6) 프랍
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, obstacles: stage6, rand })
      let view = bounds
      if (scene === 2) {
        const o = stage6[k % stage6.length]
        view = { minX: o.x + bounds.minX, maxX: o.x + bounds.maxX, minZ: o.z + bounds.minZ, maxZ: o.z + bounds.maxZ }
        beginSlteraPass(pass, { bounds: view, playerX: o.x, playerZ: o.z, obstacles: stage6, rand })
      } else {
        // 화면 가운데를 지나는 사선을 따라 양쪽 벽(길이 7u) — 지그재그 차가 통로 안에서 계속 벽에 닿는다.
        const a = pass.diagHeading
        const nX = Math.cos(a); const nZ = -Math.sin(a)
        const midU = pass.length / 2
        const cX = pass.entryX + pass.dirX * midU; const cZ = pass.entryZ + pass.dirZ * midU
        const walls = [-1, 1].map((side) => ({
          x: cX + nX * side * (gap / 2 + 0.3), z: cZ + nZ * side * (gap / 2 + 0.3), halfX: 0.3, halfZ: 3.5, rotationY: a,
        }))
        if (scene === 1) walls.push({ x: cX + pass.dirX * 3.8, z: cZ + pass.dirZ * 3.8, halfX: gap / 2 + 0.6, halfZ: 0.3, rotationY: a })
        pass.obstacles = walls
      }
      const at = []
      let prevBounces = 0
      let anchorX = pass.x; let anchorZ = pass.z; let anchorMs = 0; let maxDwellMs = 0
      for (let steps = 0; steps < 5_000 && pass.phase !== SLTERA_PHASE.DONE; steps += 1) {
        stepSlteraPass(pass, STEP_MS, 0, 0)
        if (pass.bounces > prevBounces) { at.push([pass.x, pass.z]); prevBounces = pass.bounces }
        if (isSlteraPointOnScreen(view, pass.x, pass.z) && Math.hypot(pass.x - anchorX, pass.z - anchorZ) <= 1) {
          maxDwellMs = Math.max(maxDwellMs, pass.elapsedMs - anchorMs)
        } else { anchorX = pass.x; anchorZ = pass.z; anchorMs = pass.elapsedMs }
      }
      const maxNear = Math.max(0, ...at.map(([x, z]) => at.filter(([u, v]) => Math.hypot(u - x, v - z) <= 1).length))
      runs.push({ scene, maxNear, maxDwellMs, done: pass.phase === SLTERA_PHASE.DONE, visibleEnd: isSlteraPointOnScreen(view, pass.x, pass.z, -corner) })
      if (pass.brokeThrough && pass.exiting) escaped += 1
    }
    for (const r of runs) {
      expect(r.done).toBe(true)
      expect(r.visibleEnd).toBe(false) // 화면 안에서 사라지지 않는다
      expect(r.maxNear).toBeLessThanOrEqual(3) // 같은 자리에서 핀볼처럼 계속 튀지 않는다
      expect(r.maxDwellMs).toBeLessThan(2_500) // 반경 1u 안에 2.5초 넘게 머무르지 않는다(계속 나아간다)
    }
    expect(runs.some((r) => r.scene !== 2 && r.maxNear >= 2)).toBe(true) // 통로·주머니에서 실제로 끼일 뻔했다
    expect(escaped).toBeGreaterThan(0) // 끼임 탈출이 실제로 일어났다
  })

  it('is wired: SlteraEvent hands the stage prop obstacles and Rosari position to the car', () => {
    const src = readFileSync(new URL('../components/SlteraEvent.jsx', import.meta.url), 'utf8')
    expect(src).toContain('obstacles: getStageObjectSightObstacles(stageId)')
    expect(src).toContain('stepSlteraPass(pass, delta * 1000, playerPos.x, playerPos.z, screenBounds)')
  })
})

function lerpTest(a, b, t) { return a + (b - a) * t }
// 슬테라 질주 스테이지(S1~S5) + 운동장(S6) 프랍 — S6은 지금 질주 대상이 아니지만 라이브 '끼임' 보고 대비로 함께 본다.
const PROP_STAGE_IDS = SLTERA_STAGE_IDS

// ── 11-14 Terry: 등장 점프 "점프한 뒤 옆으로 1회전하고 쿵, 바닥에 떨어져야 한다"(등장할 때) ──────────────────

// 한 질주를 끝까지 돌리며 점프를 기록한다.
function runAndTrackJump(pass, { dt = STEP_MS, px = NaN, pz = NaN, onStep } = {}) {
  const t = { takeoffs: 0, takeoffHeading: NaN, airHeights: [], airHeadings: [], rolls: [], sweptInAir: 0, bouncesAtTakeoff: -1, bouncesAtLanding: -1 }
  let wasAir = false
  for (let guard = 0; guard < 100_000 && pass.phase !== SLTERA_PHASE.DONE; guard += 1) {
    stepSlteraPass(pass, dt, px, pz)
    if (pass.airborne && !wasAir) { t.takeoffs += 1; t.takeoffHeading = pass.heading; t.bouncesAtTakeoff = pass.bounces }
    if (pass.airborne) {
      t.airHeights.push(pass.jumpHeight)
      t.airHeadings.push(pass.heading)
      if (pass.swept) t.sweptInAir += 1
    }
    if (!pass.airborne && wasAir) t.bouncesAtLanding = pass.bounces
    t.rolls.push(pass.jumpRoll)
    wasAir = pass.airborne
    onStep?.(pass)
  }
  return t
}

// 높이 열이 한 번 오르다 한 번 내려오는가(꼭대기 하나).
function singlePeak(values) {
  let turns = 0; let dir = 0
  for (let i = 1; i < values.length; i += 1) {
    const d = values[i] - values[i - 1]
    if (Math.abs(d) < 1e-12) continue
    const sd = Math.sign(d)
    if (dir !== 0 && sd !== dir) turns += 1
    dir = sd
  }
  return turns <= 1
}

describe('Sltera entrance jump (Terry 11-14: jump, one sideways roll, thud — on entrance)', () => {
  it('uses a readable hop: 1-1.5 car lengths high, 0.7-0.9 s in the air, exactly one 360° roll', () => {
    expect(SLTERA_CAR_LENGTH).toBeCloseTo(SLTERA_HALF_LENGTH * 2, 12)
    expect(SLTERA_JUMP_HEIGHT / SLTERA_CAR_LENGTH).toBeGreaterThanOrEqual(1)
    expect(SLTERA_JUMP_HEIGHT / SLTERA_CAR_LENGTH).toBeLessThanOrEqual(1.5)
    expect(SLTERA_JUMP_AIR_SEC).toBeGreaterThanOrEqual(0.7)
    expect(SLTERA_JUMP_AIR_SEC).toBeLessThanOrEqual(0.9)
    expect(SLTERA_JUMP_ROLL_RAD).toBe(Math.PI * 2)
    expect(SLTERA_JUMP_DISTANCE).toBeCloseTo(SLTERA_SPEED * SLTERA_JUMP_AIR_SEC, 12) // 공중에서도 주행 속도로 직진
    // 높이: 처음·끝 0, 가운데 꼭대기 하나. 회전: 0 → 2π 단조, 끝은 정확히 2π.
    const ps = Array.from({ length: 101 }, (_, i) => i / 100)
    const hs = ps.map(getSlteraJumpHeight)
    expect(hs[0]).toBe(0)
    expect(hs[100]).toBe(0)
    expect(hs[50]).toBeCloseTo(SLTERA_JUMP_HEIGHT, 12)
    expect(Math.max(...hs)).toBeCloseTo(SLTERA_JUMP_HEIGHT, 12)
    expect(singlePeak(hs)).toBe(true)
    const rs = ps.map(getSlteraJumpRoll)
    expect(rs[0]).toBe(0)
    expect(rs[100]).toBe(Math.PI * 2)
    for (let i = 1; i < rs.length; i += 1) expect(rs[i]).toBeGreaterThanOrEqual(rs[i - 1])
  })

  it('every pass jumps exactly once, only once the whole car is on screen, early, with one peak and one full roll', () => {
    const rand = lcg(1411)
    for (let k = 0; k < 300; k += 1) {
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand })
      const dt = k % 3 === 0 ? 50 : STEP_MS
      const t = runAndTrackJump(pass, { dt })
      expect(pass.jumps).toBe(1)
      expect(t.takeoffs).toBe(1)
      // 뛴 자리: 차 전체(판정박스 네 귀퉁이)가 화면이 보는 바닥 안. 질주 초반(2.5초 안).
      expect(isSlteraCarOnScreen(bounds, pass.jumpTakeoffX, pass.jumpTakeoffZ, t.takeoffHeading)).toBe(true)
      expect(pass.jumpTakeoffMs).toBeLessThan(2_500)
      // 체공 ≈0.8초, 높이 꼭대기 하나, 공중 방향 고정(직진), 공중 step은 판정 없음.
      expect(pass.landedMs - pass.jumpTakeoffMs).toBeGreaterThanOrEqual(SLTERA_JUMP_AIR_SEC * 1000 - 1e-6)
      expect(pass.landedMs - pass.jumpTakeoffMs).toBeLessThan(SLTERA_JUMP_AIR_SEC * 1000 + 1000 / 120 + 1e-6)
      expect(singlePeak([0, ...t.airHeights, 0])).toBe(true)
      expect(Math.max(...t.airHeights)).toBeGreaterThan(SLTERA_JUMP_HEIGHT * 0.9)
      for (const h of t.airHeadings) expect(h).toBe(t.takeoffHeading)
      expect(t.sweptInAir).toBe(0)
      // 회전: 질주 내내 단조 증가 0 → 2π, 착지 뒤 정확히 2π(= 똑바로).
      for (let i = 1; i < t.rolls.length; i += 1) expect(t.rolls[i]).toBeGreaterThanOrEqual(t.rolls[i - 1])
      expect(pass.jumpRoll).toBe(SLTERA_JUMP_ROLL_RAD)
      expect(pass.jumpRoll % (Math.PI * 2)).toBe(0)
      expect(pass.jumpHeight).toBe(0)
      expect(Math.abs(pass.jumpRollSign)).toBe(1)
    }
  })

  it('on the real Stage 1-6 props: one jump per run, clears props in the air (no bounce, no prop contact), run still ends off-screen under 12 s', () => {
    const rand = lcg(1411)
    const corner = Math.hypot(SLTERA_HALF_LENGTH, SLTERA_HALF_WIDTH)
    let maxRunMs = 0
    for (const stageId of PROP_STAGE_IDS) {
      const obstacles = getStageObjectSightObstacles(stageId)
      const xs = obstacles.map((o) => o.x); const zs = obstacles.map((o) => o.z)
      const minX = Math.min(...xs); const maxX = Math.max(...xs); const minZ = Math.min(...zs); const maxZ = Math.max(...zs)
      for (let k = 0; k < 120; k += 1) {
        let px = 0; let pz = 0
        for (let t = 0; t < 30; t += 1) {
          px = lerpTest(minX, maxX, rand()); pz = lerpTest(minZ, maxZ, rand())
          if (!obstacles.some((o) => Math.abs(px - o.x) < o.halfX + 0.4 && Math.abs(pz - o.z) < o.halfZ + 0.4)) break
        }
        const view = { minX: px + bounds.minX, maxX: px + bounds.maxX, minZ: pz + bounds.minZ, maxZ: pz + bounds.maxZ }
        const pass = beginSlteraPass(createSlteraPass(), { bounds: view, playerX: px, playerZ: pz, obstacles, rand })
        let inside = 0; let airHits = 0
        const t = runAndTrackJump(pass, {
          dt: k % 4 === 0 ? 50 : STEP_MS,
          px,
          pz,
          onStep: (p) => {
            if (p.solid) for (const o of obstacles) if (getSlteraObstacleOverlap(p, o) >= 1e-6) inside += 1
            if (p.airborne && checkSlteraPlayerHit(p, p.x, p.z, 100) > 0) airHits += 1
          },
        })
        expect(pass.phase).toBe(SLTERA_PHASE.DONE)
        expect(pass.jumps).toBe(1)
        expect(isSlteraCarOnScreen(view, pass.jumpTakeoffX, pass.jumpTakeoffZ, t.takeoffHeading)).toBe(true)
        expect(t.bouncesAtLanding).toBe(t.bouncesAtTakeoff) // 공중에서 튕기지 않는다
        expect(inside).toBe(0)
        expect(airHits).toBe(0)
        expect(isSlteraPointOnScreen(view, pass.x, pass.z, -corner)).toBe(false)
        maxRunMs = Math.max(maxRunMs, pass.elapsedMs)
      }
    }
    expect(maxRunMs).toBeLessThan(SLTERA_DEADLINE_CLEAR_MS)
  })

  it('cannot hit Rosari in the air, but landing on her is a normal (once-per-run) hit', () => {
    const pass = straightPass()
    while (!pass.airborne && pass.phase !== SLTERA_PHASE.DONE) stepSlteraPass(pass, STEP_MS)
    expect(pass.airborne).toBe(true)
    const fx = Math.sin(pass.heading); const fz = Math.cos(pass.heading)
    const midX = pass.jumpTakeoffX + fx * SLTERA_JUMP_DISTANCE / 2; const midZ = pass.jumpTakeoffZ + fz * SLTERA_JUMP_DISTANCE / 2
    const landX = pass.jumpTakeoffX + fx * SLTERA_JUMP_DISTANCE; const landZ = pass.jumpTakeoffZ + fz * SLTERA_JUMP_DISTANCE
    while (pass.airborne) {
      stepSlteraPass(pass, STEP_MS)
      if (pass.airborne) {
        expect(checkSlteraPlayerHit(pass, midX, midZ, 100)).toBe(0) // 차 바로 밑을 지나가도 공중이면 안 맞는다
        expect(checkSlteraPlayerHit(pass, pass.x, pass.z, 100)).toBe(0)
      }
    }
    expect(pass.playerHit).toBe(false)
    // 착지한 step: 착지 자리에 선 로자리는 평소처럼 맞는다 — 그리고 질주당 한 번뿐.
    expect(checkSlteraPlayerHit(pass, landX, landZ, 100)).toBe(100 * SLTERA_PLAYER_DAMAGE_RATIO)
    let more = 0
    runPass(pass, (p) => { if (checkSlteraPlayerHit(p, p.x, p.z, 100) > 0) more += 1 })
    expect(more).toBe(0)
  })

  it('plays exactly one landing thud per run, through the same 150 ms thud limiter', () => {
    const rand = lcg(150)
    for (let k = 0; k < 40; k += 1) {
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand })
      const thuds = []
      runPass(pass, (p) => { if (consumeSlteraLandingThud(p, p.elapsedMs)) thuds.push(p.elapsedMs) })
      expect(thuds).toHaveLength(1)
      expect(thuds[0] - pass.landedMs).toBeGreaterThanOrEqual(0) // 착지한 그 step에 바로
      expect(thuds[0] - pass.landedMs).toBeLessThan(STEP_MS)
    }
    // 착지 직전에 치기 쿵이 울렸다면 착지 쿵은 150ms가 찰 때까지 기다렸다가 한 번만 운다(겹쳐 울지 않는다).
    const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand: lcg(151) })
    while (!pass.landingThudPending && pass.phase !== SLTERA_PHASE.DONE) stepSlteraPass(pass, STEP_MS)
    const landed = pass.landedMs
    expect(claimSlteraThud(pass, landed - 50)).toBe(true)
    expect(consumeSlteraLandingThud(pass, landed)).toBe(false)
    expect(consumeSlteraLandingThud(pass, landed + 99)).toBe(false)
    expect(consumeSlteraLandingThud(pass, landed + 100)).toBe(true)
    expect(consumeSlteraLandingThud(pass, landed + 400)).toBe(false)
    expect(claimSlteraThud(pass, landed + 200)).toBe(false) // 착지 쿵도 간격 기준점이 된다
  })

  it('squashes briefly on landing and settles back to the normal shape', () => {
    const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand: lcg(9) })
    expect(getSlteraLandingSquash(pass)).toBe(0)
    while (!pass.landingThudPending && pass.phase !== SLTERA_PHASE.DONE) stepSlteraPass(pass, STEP_MS)
    expect(getSlteraLandingSquash(pass)).toBeGreaterThan(0.8) // 착지한 step 끝(그 step 안에서 착지)
    for (let i = 0; i < 30; i += 1) stepSlteraPass(pass, STEP_MS)
    expect(getSlteraLandingSquash(pass)).toBe(0)
  })

  it('the instant-spawn cheat pass jumps too', () => {
    const run = createSlteraRunState()
    expect(requestSlteraInstantPassOn(run)).toBe(true)
    expect(consumeSlteraPassStart(run, 'stage3', 2, 4_000)).toBe(true)
    beginSlteraPass(run.pass, { bounds, playerX: 0, playerZ: 0, rand: lcg(12) })
    runPass(run.pass)
    expect(run.pass.jumps).toBe(1)
  })

  it('is wired: SlteraEvent lifts, rolls and squashes only its outer groups and passes the live screen', () => {
    const src = readFileSync(new URL('../components/SlteraEvent.jsx', import.meta.url), 'utf8')
    expect(src).toContain('STUDIO_OUTER_MOTION_ONLY')
    expect(src).toContain('car.position.y = pass.jumpHeight')
    expect(src).toContain('roll.rotation.z = pass.jumpRollSign * pass.jumpRoll')
    expect(src).toContain('<SlteraCar telegraphRef={telegraphRef} />')
    expect(src).toContain('emitEnemyHitScreenShake(') // 기존 피격 화면 흔들림 재사용(감소 모션 설정을 따른다)
    expect(src).not.toMatch(/tesla|musk|elon|roadster/i)
  })
})

// ── 11-14 Terry: "치이면서 뒤로 날아가야 한다" + "슬테라랑 겹치는 일 없어" ─────────────────────────────

const circleInObstacle = (x, z, r, o) => {
  const c = Math.cos(o.rotationY || 0); const sn = Math.sin(o.rotationY || 0)
  const dx = x - o.x; const dz = z - o.z
  const lx = dx * c - dz * sn; const lz = dx * sn + dz * c
  const px = lx - Math.max(-o.halfX, Math.min(o.halfX, lx)); const pz = lz - Math.max(-o.halfZ, Math.min(o.halfZ, lz))
  return px * px + pz * pz < r * r - 1e-9
}

describe('Sltera knock-flying and solid body (Terry 11-14)', () => {
  it('pushes any touching body out of the car box along the box face normal, and leaves others alone', () => {
    const pass = straightPass()
    for (let i = 0; i < 200; i += 1) stepSlteraPass(pass, STEP_MS)
    const rand = lcg(31)
    const out = {}
    let pushedCount = 0
    for (let k = 0; k < 2000; k += 1) {
      const x = pass.x + lerpTest(-2, 2, rand()); const z = pass.z + lerpTest(-2, 2, rand())
      const r = lerpTest(0.1, 0.8, rand())
      const before = isCircleInSlteraBody(pass, x, z, r)
      const pushed = pushOutOfSlteraBody(pass, x, z, r, out)
      expect(isCircleInSlteraBody(pass, out.x, out.z, r)).toBe(false)
      expect(Math.hypot(out.nx, out.nz)).toBeCloseTo(1, 9)
      if (pushed) {
        pushedCount += 1
        expect((out.x - pass.x) * out.nx + (out.z - pass.z) * out.nz).toBeGreaterThan(0) // 차 바깥쪽 면
      } else {
        expect(before).toBe(false)
        expect([out.x, out.z]).toEqual([x, z])
      }
    }
    expect(pushedCount).toBeGreaterThan(200)
  })

  it('launches away from the car, blending its travel with the push-out normal', () => {
    const pass = straightPass()
    for (let i = 0; i < 200; i += 1) stepSlteraPass(pass, STEP_MS)
    const fx = Math.sin(pass.heading); const fz = Math.cos(pass.heading)
    const dir = {}; const c = {}
    // 앞 범퍼에 닿은 좀비: 차가 가던 쪽으로 날아간다.
    pushOutOfSlteraBody(pass, pass.x + fx * 0.8, pass.z + fz * 0.8, SLTERA_ZOMBIE_RADIUS, c)
    getSlteraLaunchDirInto(pass, c.nx, c.nz, dir)
    expect(dir.x * fx + dir.z * fz).toBeGreaterThan(0.99)
    // 옆구리에 닿은 좀비: 옆으로 밀려나며 차 진행 쪽으로 쏠린다(둘 다 양수).
    pushOutOfSlteraBody(pass, pass.x + fz * 0.4, pass.z - fx * 0.4, SLTERA_ZOMBIE_RADIUS, c)
    getSlteraLaunchDirInto(pass, c.nx, c.nz, dir)
    expect(dir.x * c.nx + dir.z * c.nz).toBeGreaterThanOrEqual(SLTERA_LAUNCH_MIN_AWAY)
    expect(dir.x * fx + dir.z * fz).toBeGreaterThan(0.3)
    expect(Math.hypot(dir.x, dir.z)).toBeCloseTo(1, 9)
    // 뒤 범퍼(차가 앞으로 가는데 뒤에 닿음): 섞으면 차 쪽을 보게 되므로 면 법선(뒤)으로 날린다.
    pushOutOfSlteraBody(pass, pass.x - fx * 0.8, pass.z - fz * 0.8, SLTERA_ZOMBIE_RADIUS, c)
    getSlteraLaunchDirInto(pass, c.nx, c.nz, dir)
    expect(dir.x * c.nx + dir.z * c.nz).toBeCloseTo(1, 9)
  })

  it('reads at this camera: zombies fly a clear arc, misses get a small shove, bosses barely move, Rosari flies shorter than a zombie', () => {
    expect(SLTERA_ZOMBIE_LAUNCH_DISTANCE).toBeGreaterThan(SLTERA_CAR_LENGTH * 1.5)
    expect(SLTERA_ZOMBIE_LAUNCH_PEAK).toBeGreaterThan(1)
    expect(getSlteraLaunchHeight(0.5, SLTERA_ZOMBIE_LAUNCH_PEAK)).toBeCloseTo(SLTERA_ZOMBIE_LAUNCH_PEAK, 12)
    expect(getSlteraLaunchHeight(0, 1)).toBe(0)
    expect(getSlteraLaunchHeight(1, 1)).toBe(0)
    expect(SLTERA_SHOVE_DISTANCE).toBeLessThan(SLTERA_ZOMBIE_LAUNCH_DISTANCE / 2)
    expect(SLTERA_SHOVE_SEC).toBeLessThan(SLTERA_ZOMBIE_LAUNCH_SEC)
    expect(SLTERA_BOSS_SHOVE_DISTANCE * 5).toBeLessThan(SLTERA_ZOMBIE_LAUNCH_DISTANCE) // 보스 밀림 ≪ 좀비 비행
    expect(SLTERA_PLAYER_LAUNCH_DISTANCE).toBeLessThan(SLTERA_ZOMBIE_LAUNCH_DISTANCE)
    expect(SLTERA_PLAYER_LAUNCH_SEC).toBeGreaterThanOrEqual(0.3)
    expect(SLTERA_PLAYER_LAUNCH_SEC).toBeLessThanOrEqual(0.5)
  })

  it('clamps every launch so it lands inside the playfield, outside props, clear of the exit portal and outside the car', () => {
    const rand = lcg(4141)
    for (const stageId of PROP_STAGE_IDS) {
      const obstacles = getStageObjectSightObstacles(stageId)
      const xs = obstacles.map((o) => o.x); const zs = obstacles.map((o) => o.z)
      const field = { minX: Math.min(...xs) - 1, maxX: Math.max(...xs) + 1, minZ: Math.min(...zs) - 1, maxZ: Math.max(...zs) + 1 }
      const portal = { active: true, x: lerpTest(field.minX, field.maxX, 0.5), z: lerpTest(field.minZ, field.maxZ, 0.5) }
      let shortened = 0
      for (let k = 0; k < 400; k += 1) {
        const r = SLTERA_ZOMBIE_RADIUS
        let x = 0; let z = 0
        for (let t = 0; t < 50; t += 1) {
          x = lerpTest(field.minX, field.maxX, rand()); z = lerpTest(field.minZ, field.maxZ, rand())
          if (!obstacles.some((o) => circleInObstacle(x, z, r, o)) && Math.hypot(x - portal.x, z - portal.z) >= SLTERA_PORTAL_AVOID_RADIUS) break
        }
        if (obstacles.some((o) => circleInObstacle(x, z, r, o))) continue
        if (Math.hypot(x - portal.x, z - portal.z) < SLTERA_PORTAL_AVOID_RADIUS) continue
        const a = rand() * Math.PI * 2
        const dx = Math.sin(a); const dz = Math.cos(a)
        const d = planSlteraLaunchDistance(x, z, dx, dz, SLTERA_ZOMBIE_LAUNCH_DISTANCE, r, obstacles, field, portal)
        expect(d).toBeGreaterThanOrEqual(0)
        expect(d).toBeLessThanOrEqual(SLTERA_ZOMBIE_LAUNCH_DISTANCE)
        if (d < SLTERA_ZOMBIE_LAUNCH_DISTANCE) shortened += 1
        // 날아가는 길(0.1u 간격 = 계획 간격)이 프랍 밖·플레이필드 안·탈출구 원 밖.
        for (let s2 = 0.1; s2 <= d + 1e-9; s2 += 0.1) {
          const lx = x + dx * s2; const lz = z + dz * s2
          expect(obstacles.some((o) => circleInObstacle(lx, lz, r, o))).toBe(false)
          // bounds = 몸 중심 한계(로자리 이동 한계와 같은 뜻)
          expect(lx >= field.minX - 1e-9 && lx <= field.maxX + 1e-9 && lz >= field.minZ - 1e-9 && lz <= field.maxZ + 1e-9).toBe(true)
          expect(Math.hypot(lx - portal.x, lz - portal.z)).toBeGreaterThanOrEqual(SLTERA_PORTAL_AVOID_RADIUS - 1e-9)
        }
      }
      expect(shortened).toBeGreaterThan(0) // 실제로 프랍·벽·탈출구 앞에서 줄였다
    }
    // 차 박스 밖에서 바깥쪽으로 날리므로 착지점은 지금 차 박스 안이 아니다.
    const pass = straightPass()
    for (let i = 0; i < 200; i += 1) stepSlteraPass(pass, STEP_MS)
    const c = {}; const dir = {}
    const rand2 = lcg(5)
    for (let k = 0; k < 500; k += 1) {
      const x = pass.x + lerpTest(-1, 1, rand2()); const z = pass.z + lerpTest(-1, 1, rand2())
      pushOutOfSlteraBody(pass, x, z, SLTERA_ZOMBIE_RADIUS, c)
      getSlteraLaunchDirInto(pass, c.nx, c.nz, dir)
      for (const dist of [0.1, 0.5, 1, 2, SLTERA_ZOMBIE_LAUNCH_DISTANCE]) {
        expect(isCircleInSlteraBody(pass, c.x + dir.x * dist, c.z + dir.z * dist, SLTERA_ZOMBIE_RADIUS)).toBe(false)
      }
    }
  })

  it('flies pooled zombies on a table with a single-peak arc and lands them (fixed typed arrays, no per-frame allocation)', () => {
    const table = createSlteraLaunchTable(4)
    expect(addSlteraLaunch(table, 7, 3, 0, SLTERA_ZOMBIE_LAUNCH_SEC, SLTERA_ZOMBIE_LAUNCH_PEAK, 60)).toBe(0)
    expect(addSlteraLaunch(table, 9, 1, -0.2, SLTERA_SHOVE_SEC, 0.25, 0)).toBe(1)
    expect(addSlteraLaunch(table, 7, 3, 0.5, SLTERA_ZOMBIE_LAUNCH_SEC, SLTERA_ZOMBIE_LAUNCH_PEAK, 0)).toBe(0) // 같은 좀비 = 같은 칸
    expect(table.baseY[0]).toBe(0) // 날던 중 바닥 높이 유지
    expect(table.damage[0]).toBe(60) // 걸린 피해는 사라지지 않는다
    addSlteraLaunch(table, 10, 1, 0, 0.5, 1, 0); addSlteraLaunch(table, 11, 1, 0, 0.5, 1, 0)
    expect(addSlteraLaunch(table, 12, 1, 0, 0.5, 1, 0)).toBe(-1) // 가득
    const heights = []
    for (let i = 0; i < 40; i += 1) {
      stepSlteraLaunchTable(table, 1 / 60)
      if (!table.done[0]) heights.push(table.height[0])
    }
    expect(table.done[0]).toBe(1)
    expect(table.height[0]).toBe(0)
    expect(Math.max(...heights)).toBeGreaterThan(SLTERA_ZOMBIE_LAUNCH_PEAK * 0.95)
    expect(singlePeak([0, ...heights, 0])).toBe(true)
    for (let i = table.count - 1; i >= 0; i -= 1) removeSlteraLaunchAt(table, i)
    expect(table.count).toBe(0)
  })

  it('Rosari: one flight per hit, control returns after ≈0.4 s, flight speed covers the planned distance', () => {
    const state = { active: false, elapsed: 0, sec: 0, peak: 0, vx: 0, vz: 0, body: null }
    startSlteraPlayerLaunch(state, 0.6, 0.8, 1.5)
    expect(state.active).toBe(true)
    expect(Math.hypot(state.vx, state.vz) * SLTERA_PLAYER_LAUNCH_SEC).toBeCloseTo(1.5, 9)
    let peak = 0; let steps = 0
    while (state.active && steps < 1000) { peak = Math.max(peak, stepSlteraPlayerLaunch(state, 1 / 60)); steps += 1 }
    expect(peak).toBeGreaterThan(SLTERA_PLAYER_LAUNCH_PEAK * 0.95)
    expect(steps * (1 / 60)).toBeCloseTo(SLTERA_PLAYER_LAUNCH_SEC, 1)
    expect(stepSlteraPlayerLaunch(state, 1 / 60)).toBe(0) // 착지 = 조작 복귀
    resetSlteraPlayerLaunch(state)
    expect(state.active).toBe(false)
  })

  it('a boss is never pushed through: the grounded car backs off it (and bounces, or hops it before its entrance jump)', () => {
    const rand = lcg(77)
    let bounced = 0; let hopped = 0
    for (let k = 0; k < 60; k += 1) {
      const obstacles = [{ x: 999, z: 999, halfX: 0.1, halfZ: 0.1, rotationY: 0 }] // 튕김 로직을 켜는 먼 더미 프랍
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, obstacles, rand })
      for (let i = 0; i < 20 + k * 4 && pass.phase !== SLTERA_PHASE.DONE; i += 1) stepSlteraPass(pass, STEP_MS)
      // 급가속 퇴장 중에는 몸이 장애물이 아니다(뚫고 지나간다 — 아래 'standing bodies' 절).
      if (!isSlteraBodySolid(pass) || pass.bounceLeftSec > 0 || pass.exitDash) continue
      const bx = pass.x + Math.sin(pass.heading) * 1.2; const bz = pass.z + Math.cos(pass.heading) * 1.2
      const beforeBounces = pass.bounces
      const wasReady = pass.jumpState === 0
      expect(bumpSlteraOffBody(pass, bx, bz, SLTERA_BOSS_RADIUS)).toBe(true)
      // 이 튕김이 차를 화면 밖으로 밀어낼 자리였다면 튕기는 대신 그 자리에서 급가속 퇴장한다(뚫고 지나감).
      if (!pass.exitDash) expect(isCircleInSlteraBody(pass, bx, bz, SLTERA_BOSS_RADIUS)).toBe(false)
      if (pass.bounces > beforeBounces) bounced += 1
      if (wasReady && pass.jumpUrgent) hopped += 1
    }
    expect(bounced + hopped).toBeGreaterThan(30)
    expect(bounced).toBeGreaterThan(0)
  })

  it('nothing ever sits inside the grounded car: a crowd and a standing Rosari, at every step (Terry: "슬테라랑 겹치는 일 없어")', () => {
    const rand = lcg(20261114)
    let launchedTotal = 0; let shovedTotal = 0; let rosariFlights = 0
    for (let k = 0; k < 40; k += 1) {
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand })
      // 화면 안에 좀비 70마리(격자 + 흔들림)와 가운데에 선 로자리.
      const zs = []
      for (let gx = -3; gx <= 3; gx += 1) {
        for (let gz = -5; gz <= 4; gz += 1) zs.push({ x: gx * 1.1 + lerpTest(-0.3, 0.3, rand()), z: gz * 1.6 + lerpTest(-0.3, 0.3, rand()), vx: 0, vz: 0, left: 0, index: zs.length, gen: 1 })
      }
      const rosari = { x: 0.05, z: 0.05, vx: 0, vz: 0, left: 0 }
      const bodies = [...zs, rosari]
      let damages = 0
      const c = {}; const dir = {}
      const box = {}
      for (let guard = 0; guard < 20_000 && pass.phase !== SLTERA_PHASE.DONE; guard += 1) {
        const dt = STEP_MS / 1000
        stepSlteraPass(pass, STEP_MS, rosari.x, rosari.z)
        // 날던 몸들은 넉백 속도대로 움직인다(런타임의 기존 넉백 경로와 같은 등속).
        for (const b of bodies) if (b.left > 0) { const h = Math.min(dt, b.left); b.x += b.vx * h; b.z += b.vz * h; b.left -= h }
        if (!isSlteraBodySolid(pass) || !pass.swept) continue
        const onScreen = getSlteraSweepBox(pass, box, bounds)
        for (const zb of zs) {
          const inSweep = isPointInOrientedBox2D(box.centerX, box.centerZ, box.yaw, box.halfWidth + SLTERA_ZOMBIE_RADIUS, box.halfDepth + SLTERA_ZOMBIE_RADIUS, zb.x, zb.z)
          if (!inSweep) continue
          if (pushOutOfSlteraBody(pass, zb.x, zb.z, SLTERA_ZOMBIE_RADIUS, c)) { zb.x = c.x; zb.z = c.z }
          if (!onScreen || hasSlteraRolled(pass, zb.index, zb.gen, null)) continue
          const hit = rollSlteraRunOver(pass, zb.index, zb.gen, null, 'E01', rand) > 0
          getSlteraLaunchDirInto(pass, c.nx, c.nz, dir)
          const dist = hit ? SLTERA_ZOMBIE_LAUNCH_DISTANCE : SLTERA_SHOVE_DISTANCE
          const sec = hit ? SLTERA_ZOMBIE_LAUNCH_SEC : SLTERA_SHOVE_SEC
          zb.vx = dir.x * dist / sec; zb.vz = dir.z * dist / sec; zb.left = sec
          if (hit) launchedTotal += 1; else shovedTotal += 1
        }
        const wasHit = pass.playerHit
        if (checkSlteraPlayerHit(pass, rosari.x, rosari.z, 100) > 0) damages += 1
        if (pushOutOfSlteraBody(pass, rosari.x, rosari.z, SLTERA_PLAYER_RADIUS, c)) { rosari.x = c.x; rosari.z = c.z }
        if (!wasHit && pass.playerHit) {
          getSlteraLaunchDirInto(pass, c.nx, c.nz, dir)
          rosari.vx = dir.x * SLTERA_PLAYER_LAUNCH_DISTANCE / SLTERA_PLAYER_LAUNCH_SEC
          rosari.vz = dir.z * SLTERA_PLAYER_LAUNCH_DISTANCE / SLTERA_PLAYER_LAUNCH_SEC
          rosari.left = SLTERA_PLAYER_LAUNCH_SEC
          rosariFlights += 1
        }
        // 이 step 어떤 몸도(반경 포함) 땅 위 차 박스와 겹치지 않는다.
        for (const zb of zs) expect(isCircleInSlteraBody(pass, zb.x, zb.z, SLTERA_ZOMBIE_RADIUS)).toBe(false)
        expect(isCircleInSlteraBody(pass, rosari.x, rosari.z, SLTERA_PLAYER_RADIUS)).toBe(false)
      }
      expect(damages).toBeLessThanOrEqual(1) // 로자리 피해는 질주당 최대 1회
    }
    expect(launchedTotal).toBeGreaterThan(50)
    expect(shovedTotal).toBeGreaterThan(10)
    expect(rosariFlights).toBeGreaterThan(0)
  }, 60_000) // 큰 시뮬레이션 — 기본 5초 제한에서 느린 디스크·병렬 실행 때 시간 초과로 흔들리지 않게

  it('is wired: SlteraEvent pushes out, launches through the existing knockback paths, and defers zombie damage to landing', () => {
    const src = readFileSync(new URL('../components/SlteraEvent.jsx', import.meta.url), 'utf8')
    expect(src).toContain('enemySimulationRuntime.applyHitIndex(enemyPool, index, generation, 0, dir.x * planned / sec, dir.z * planned / sec, sec * 1000)')
    expect(src).toContain('applyEnemyHit(enemyPool.proxies[index], generation, damage, s.landingImpact)')
    expect(src).toContain('bumpSlteraOffBody(pass, t.x, t.z, radius)')
    expect(src).toContain('body?._applyKnockback?.(slteraPlayerLaunch.vx, slteraPlayerLaunch.vz, SLTERA_PLAYER_LAUNCH_SEC * 1000)')
    expect(src).toContain('planSlteraLaunchInto(pass, contact.x, contact.z, contact.nx, contact.nz, SLTERA_PLAYER_LAUNCH_DISTANCE, SLTERA_PLAYER_RADIUS, pass.obstacles, s.playerBounds, portalTarget, dir)')
    // 로자리·풀 좀비는 플레이필드(중심 한계) 안에서만 밀려난다 — 벽과 차 사이에 끼면 벽을 따라 옆으로.
    expect(src).toContain('pushOutOfSlteraBodyWithin(pass, playerPos.x, playerPos.z, SLTERA_PLAYER_RADIUS, s.playerBounds, contact)')
    expect(src).toContain('pushOutOfSlteraBodyWithin(pass, x, z, SLTERA_ZOMBIE_RADIUS, s.arena, contact)')
    const player = readFileSync(new URL('../components/Player.jsx', import.meta.url), 'utf8')
    expect(player).toContain('slteraPlayerLaunch.body = rb.current')
    expect(player).toContain('if (!(playerImpulse.ms > 0) && !slteraPlayerLaunch.active) {')
    expect(player).toContain('const launchLift = stepSlteraPlayerLaunch(slteraPlayerLaunch, dt)')
    // PlayerVisual(Studio 미리보기와 공유) 자체는 그대로 — 바깥 그룹만 감싼다.
    expect(player).toMatch(/<group ref=\{launchLiftRef\}>\s*<PlayerVisual /)
  })
})

// ── balanceqa 11-14 회귀: 보스 앞 정지(퇴장 모드·끼임 탈출·프랍 없는 판), 가장자리·탈출구 옆 비행 0, 벽-차 사이 끼임 ──

describe('Sltera vs standing bodies and playfield edges (balanceqa 11-14 regressions)', () => {
  // 착지 뒤 조금 더 달린 땅 위 질주에 선 보스(1.5u 앞)를 두고, 매 step 런타임처럼 부딪힌다.
  function runIntoStandingBoss(rand, k, { obstacles, mode }) {
    const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, obstacles, rand })
    let i = 0
    while (pass.phase !== SLTERA_PHASE.DONE && pass.jumpState !== SLTERA_JUMP_STATE.LANDED && i < 5000) { stepSlteraPass(pass, STEP_MS, NaN, NaN, bounds); i += 1 }
    if (pass.phase === SLTERA_PHASE.DONE) return null
    for (let j = 0; j < 10 + (k % 30); j += 1) stepSlteraPass(pass, STEP_MS, NaN, NaN, bounds)
    if (pass.phase === SLTERA_PHASE.DONE || pass.bounceLeftSec > 0) return null
    if (mode === 'exit') pass.exiting = true
    if (mode === 'broke') { pass.brokeThrough = true; pass.solid = false }
    if (mode === 'spent') pass.bounces = SLTERA_MAX_BOUNCES
    const bx = pass.x + Math.sin(pass.heading) * 1.5; const bz = pass.z + Math.cos(pass.heading) * 1.5
    let contacts = 0
    for (let g = 0; g < 60 * 40 && pass.phase !== SLTERA_PHASE.DONE; g += 1) {
      stepSlteraPass(pass, STEP_MS, NaN, NaN, bounds)
      if (isSlteraBodySolid(pass) && bumpSlteraOffBody(pass, bx, bz, SLTERA_BOSS_RADIUS)) contacts += 1
    }
    return { pass, contacts }
  }

  it('never stalls in front of a standing boss: exit mode, broken-through, spent bounces, no props — every run ends off-screen under 12 s', () => {
    const corner = Math.hypot(SLTERA_HALF_LENGTH, SLTERA_HALF_WIDTH)
    const dummy = [{ x: 999, z: 999, halfX: 0.1, halfZ: 0.1, rotationY: 0 }]
    for (const [mode, obstacles] of [['exit', dummy], ['broke', dummy], ['spent', dummy], ['normal', dummy], ['normal', null], ['exit', null]]) {
      const rand = lcg(4242)
      let runs = 0; let maxMs = 0; let touched = 0
      for (let k = 0; k < 150; k += 1) {
        const r = runIntoStandingBoss(rand, k, { obstacles, mode })
        if (!r) continue
        runs += 1
        if (r.contacts > 0) touched += 1
        expect(r.pass.phase).toBe(SLTERA_PHASE.DONE)
        expect(isSlteraPointOnScreen(bounds, r.pass.x, r.pass.z, -corner)).toBe(false)
        maxMs = Math.max(maxMs, r.pass.elapsedMs)
      }
      expect(runs).toBeGreaterThan(100)
      expect(maxMs).toBeLessThan(SLTERA_DEADLINE_CLEAR_MS)
      expect(maxMs).toBeLessThan(SLTERA_MAX_PASS_SEC * 1000)
      // 퇴장·탈출 중에는 몸이 장애물이 아니다(밀려나지 않고 지나간다). 평소에는 실제로 부딪혔다.
      if (mode === 'exit' || mode === 'broke') expect(touched).toBe(0)
      else expect(touched).toBeGreaterThan(runs * 0.5)
    }
  })

  it('a body the car keeps ramming makes it break through after its bounces are spent, like props', () => {
    const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, obstacles: null, rand: lcg(8) })
    while (pass.jumpState !== SLTERA_JUMP_STATE.LANDED && pass.phase !== SLTERA_PHASE.DONE) stepSlteraPass(pass, STEP_MS)
    pass.bounces = SLTERA_MAX_BOUNCES
    const bx = pass.x + Math.sin(pass.heading) * 1.2; const bz = pass.z + Math.cos(pass.heading) * 1.2
    expect(bumpSlteraOffBody(pass, bx, bz, SLTERA_BOSS_RADIUS)).toBe(true)
    expect(pass.brokeThrough).toBe(true)
    expect(pass.exiting).toBe(true)
    expect(bumpSlteraOffBody(pass, bx, bz, SLTERA_BOSS_RADIUS)).toBe(false) // 이제 지나간다
  })

  it('launches off a playfield edge in every non-wall direction (and only blocks moving into the wall)', () => {
    const b = getPlayerMovementBounds('stage1')
    const R = SLTERA_PLAYER_RADIUS; const D = SLTERA_PLAYER_LAUNCH_DISTANCE
    const edges = [
      { at: [b.minX, 0], out: [-1, 0] }, { at: [b.maxX, 0], out: [1, 0] },
      { at: [0, b.minZ], out: [0, -1] }, { at: [0, b.maxZ], out: [0, 1] },
    ]
    for (const { at, out } of edges) {
      for (const inset of [0, 0.05, 0.1, 0.2]) {
        const x = at[0] - out[0] * inset; const z = at[1] - out[1] * inset
        for (let a = 0; a < 16; a += 1) {
          const dx = Math.sin((a / 16) * Math.PI * 2); const dz = Math.cos((a / 16) * Math.PI * 2)
          const toward = dx * out[0] + dz * out[1]
          const d = planSlteraLaunchDistance(x, z, dx, dz, D, R, null, b, null)
          const lx = x + dx * d; const lz = z + dz * d
          expect(lx >= b.minX - 1e-9 && lx <= b.maxX + 1e-9 && lz >= b.minZ - 1e-9 && lz <= b.maxZ + 1e-9).toBe(true)
          if (toward <= 1e-9) expect(d).toBeGreaterThan(D * 0.9) // 벽에서 멀어지거나 벽을 따라: 거의 끝까지
          else expect(d).toBeLessThanOrEqual(inset / toward + 1e-9) // 벽 쪽: 벽 앞까지만
        }
      }
    }
    // 섞은 방향이 벽에 막히면 면 법선으로 다시 재어 제자리 비행(0)을 피한다.
    const pass = straightPass()
    for (let i = 0; i < 200; i += 1) stepSlteraPass(pass, STEP_MS)
    const fx = Math.sin(pass.heading); const fz = Math.cos(pass.heading)
    const wall = { minX: -50, maxX: 50, minZ: -50, maxZ: 50 }
    // 차 앞이 곧 벽인 상황: 앞 방향 한계를 차 코앞에 둔다.
    if (Math.abs(fx) > Math.abs(fz)) { if (fx > 0) wall.maxX = pass.x + 1.3; else wall.minX = pass.x - 1.3 } else if (fz > 0) wall.maxZ = pass.z + 1.3; else wall.minZ = pass.z - 1.3
    const c = {}; const dir = {}
    pushOutOfSlteraBodyWithin(pass, pass.x + fz * 0.5, pass.z - fx * 0.5, SLTERA_PLAYER_RADIUS, wall, c)
    planSlteraLaunchInto(pass, c.x, c.z, c.nx, c.nz, D, R, null, wall, null, dir)
    expect(dir.distance).toBeGreaterThan(D * 0.5)
  })

  it('launches away from the exit portal even when it starts 1.0 u from it, never toward it', () => {
    const portal = { active: true, x: 0, z: 0 }
    const D = SLTERA_PLAYER_LAUNCH_DISTANCE
    for (let a = 0; a < 16; a += 1) {
      const ang = (a / 16) * Math.PI * 2
      const x = Math.sin(ang) * 1.0; const z = Math.cos(ang) * 1.0
      // 정반대(바깥) 방향: 끝까지 간다.
      expect(planSlteraLaunchDistance(x, z, Math.sin(ang), Math.cos(ang), D, SLTERA_PLAYER_RADIUS, null, null, portal)).toBeCloseTo(D, 9)
      // 탈출구 쪽: 한 걸음도 못 간다(흡입 원으로 날려 보내지 않는다).
      expect(planSlteraLaunchDistance(x, z, -Math.sin(ang), -Math.cos(ang), D, SLTERA_PLAYER_RADIUS, null, null, portal)).toBe(0)
    }
    // 바깥에서 출발해 탈출구를 가로지르는 비행은 링 앞에서 멈춘다.
    const d = planSlteraLaunchDistance(-3, 0, 1, 0, 4, SLTERA_PLAYER_RADIUS, null, null, portal)
    expect(-3 + d).toBeLessThanOrEqual(-SLTERA_PORTAL_AVOID_RADIUS + 1e-9)
  })

  it('Rosari pinned between the car and the bottom edge slides out sideways — no overlap at any step, never out of bounds', () => {
    for (const stageId of ['stage1', 'stage3', 'stage5']) {
      const b = getPlayerMovementBounds(stageId)
      for (const [heading, px] of [[0, 0.05], [0, -0.2], [Math.PI / 6, 0.05], [-Math.PI / 8, 0.3], [0.02, 0]]) {
        // 차가 아래(+z) 가장자리 쪽으로 나가고, 로자리는 그 앞 가장자리에 붙어 서 있다(조작 없음).
        const pass = { x: px, z: b.maxZ - 3, heading, prevX: 0, prevZ: 0, phase: SLTERA_PHASE.DRIVE, airborne: false }
        let rx = px; let rz = b.maxZ
        const c = {}; const dir = {}
        let launches = 0
        for (let f = 0; f < 120; f += 1) {
          pass.prevX = pass.x; pass.prevZ = pass.z
          pass.x += Math.sin(heading) * SLTERA_SPEED / 60; pass.z += Math.cos(heading) * SLTERA_SPEED / 60
          if (pushOutOfSlteraBodyWithin(pass, rx, rz, SLTERA_PLAYER_RADIUS, b, c)) {
            if (launches === 0) {
              planSlteraLaunchInto(pass, c.x, c.z, c.nx, c.nz, SLTERA_PLAYER_LAUNCH_DISTANCE, SLTERA_PLAYER_RADIUS, null, b, null, dir)
              expect(dir.distance).toBeGreaterThan(0.5) // 제자리 비행 아님
              launches += 1
            }
            rx = c.x; rz = c.z
          }
          // Player의 고정 step clamp(이동 한계).
          rx = Math.min(b.maxX, Math.max(b.minX, rx)); rz = Math.min(b.maxZ, Math.max(b.minZ, rz))
          expect(isCircleInSlteraBody(pass, rx, rz, SLTERA_PLAYER_RADIUS)).toBe(false)
        }
        // 정면이면 꼭 한 번 맞아 날아간다(비스듬한 차는 비켜 갈 수도 있다).
        if (Math.abs(heading) < 0.1) expect(launches).toBe(1)
        else expect(launches).toBeLessThanOrEqual(1)
      }
    }
  })
})

// ── 11-15 Terry: "퇴장은 반드시 한방향으로 급가속하며 정한방향으로 직선 주행으로 사라지고 속도는 매우 빠르다" ──────────

// 한 질주를 끝까지 돌리며 퇴장 가속을 기록한다. onStep(pass, dashStarted)는 매 step 뒤.
function runAndTrackDash(pass, { dt = STEP_MS, px = NaN, pz = NaN, onStep } = {}) {
  const t = { starts: 0, startStepOnScreen: false, heading: NaN, bouncesAtStart: -1, boosts: 0, boostAtStartStep: false, jumpStarts: 0, jumpStartAtTakeoff: false }
  let wasDash = false; let wasAir = false
  for (let guard = 0; guard < 100_000 && pass.phase !== SLTERA_PHASE.DONE; guard += 1) {
    stepSlteraPass(pass, dt, px, pz)
    const dashStarted = pass.exitDash && !wasDash
    if (dashStarted) { t.starts += 1; t.heading = pass.heading; t.bouncesAtStart = pass.bounces }
    if (consumeSlteraExitBoost(pass)) { t.boosts += 1; if (dashStarted) t.boostAtStartStep = true }
    const tookOff = pass.jumps > 0 && !wasAir && (pass.airborne || pass.jumpState === SLTERA_JUMP_STATE.LANDED) && t.jumpStarts === 0
    if (consumeSlteraJumpStart(pass)) { t.jumpStarts += 1; if (tookOff) t.jumpStartAtTakeoff = true }
    onStep?.(pass, dashStarted)
    wasDash = pass.exitDash
    wasAir = pass.airborne || pass.jumpState === SLTERA_JUMP_STATE.LANDED
  }
  return t
}

describe('Sltera exit dash (Terry 11-15: one direction, sudden acceleration, dead straight, very fast)', () => {
  it('uses a very fast top speed reached by a short ease-in', () => {
    expect(SLTERA_EXIT_DASH_SPEED_MULT).toBeGreaterThanOrEqual(4)
    expect(SLTERA_EXIT_DASH_SPEED_MULT).toBeLessThanOrEqual(5)
    expect(SLTERA_EXIT_DASH_SPEED).toBeCloseTo(SLTERA_SPEED * SLTERA_EXIT_DASH_SPEED_MULT, 12) // ≈18.9u/s
    expect(SLTERA_EXIT_DASH_RAMP_SEC).toBeGreaterThanOrEqual(0.15)
    expect(SLTERA_EXIT_DASH_RAMP_SEC).toBeLessThanOrEqual(0.25)
    expect(getSlteraExitDashSpeed(0)).toBeCloseTo(SLTERA_SPEED, 12)
    expect(getSlteraExitDashSpeed(SLTERA_EXIT_DASH_RAMP_SEC)).toBeCloseTo(SLTERA_EXIT_DASH_SPEED, 12)
    expect(getSlteraExitDashSpeed(5)).toBeCloseTo(SLTERA_EXIT_DASH_SPEED, 12)
    // ease-in: 늘 빨라지고, 앞 절반에서 늘어난 속도가 뒤 절반보다 작다(처음엔 천천히, 끝에 확).
    const vs = Array.from({ length: 21 }, (_, i) => getSlteraExitDashSpeed((i / 20) * SLTERA_EXIT_DASH_RAMP_SEC))
    for (let i = 1; i < vs.length; i += 1) expect(vs[i]).toBeGreaterThan(vs[i - 1])
    expect(vs[10] - vs[0]).toBeLessThan(vs[20] - vs[10])
  })

  it('leaves at a random angle, not always toward the 3 or 9 o-clock sides, and never drives the exit line through Rosari (Terry 11-22)', () => {
    const rand = lcg(2211)
    const headings = []
    let nearRosari = 0
    for (let k = 0; k < 300; k += 1) {
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand })
      runPass(pass)
      expect(pass.exitDashes).toBe(1)
      const fx = pass.dirX; const fz = pass.dirZ
      headings.push(Math.atan2(fx, fz))
      // 퇴장 직선이 로자리(0,0)를 차 반폭+몸 반경 안으로 지나치지 않는다(시작점 앞쪽)
      const rx = -pass.exitDashStartX; const rz = -pass.exitDashStartZ
      if (rx * fx + rz * fz > 0 && Math.abs(rx * fz - rz * fx) < SLTERA_HALF_WIDTH + SLTERA_PLAYER_RADIUS) nearRosari += 1
    }
    expect(nearRosari).toBe(0)
    // 3시·9시(±x) 20° 안 비율이 절반을 넘지 않고, 위(-z)·아래(+z) 쪽으로 빠지는 퇴장도 있다.
    const side = headings.filter((h) => Math.abs(Math.abs(h) - Math.PI / 2) < (20 * Math.PI) / 180).length
    expect(side / headings.length).toBeLessThan(0.5)
    expect(headings.some((h) => Math.abs(h) < Math.PI / 4)).toBe(true)
    expect(headings.some((h) => Math.abs(h) > (3 * Math.PI) / 4)).toBe(true)
    // 같은 시드면 같은 각(결정론)
    const a = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand: lcg(5) }); runPass(a)
    const b = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand: lcg(5) }); runPass(b)
    expect(b.dirX).toBe(a.dirX); expect(b.dirZ).toBe(a.dirZ)
  })

  it('every pass ends with exactly one exit dash that starts on screen — empty screen and real Stage 1-6 props, bounced runs included', () => {
    let runs = 0; let bouncedRuns = 0
    const check = (pass, view, t) => {
      expect(pass.phase).toBe(SLTERA_PHASE.DONE)
      expect(pass.exitDashes).toBe(1)
      expect(t.starts).toBe(1)
      expect(isSlteraPointOnScreen(view, pass.exitDashStartX, pass.exitDashStartZ)).toBe(true) // 보이는 자리에서 가속
      expect(Object.values(SLTERA_EXIT_DASH_REASON)).toContain(pass.exitDashReason)
      expect(pass.exitDashStartMs).toBeLessThanOrEqual(pass.elapsedMs)
      runs += 1
      if (pass.bounces > 0) bouncedRuns += 1
    }
    const rand = lcg(1115)
    for (let k = 0; k < 300; k += 1) {
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand })
      check(pass, bounds, runAndTrackDash(pass, { dt: k % 3 === 0 ? 50 : STEP_MS }))
    }
    const reasons = new Set()
    for (const stageId of PROP_STAGE_IDS) {
      const obstacles = getStageObjectSightObstacles(stageId)
      const xs = obstacles.map((o) => o.x); const zs = obstacles.map((o) => o.z)
      const minX = Math.min(...xs); const maxX = Math.max(...xs); const minZ = Math.min(...zs); const maxZ = Math.max(...zs)
      for (let k = 0; k < 150; k += 1) {
        let px = 0; let pz = 0
        for (let t = 0; t < 30; t += 1) {
          px = lerpTest(minX, maxX, rand()); pz = lerpTest(minZ, maxZ, rand())
          if (!obstacles.some((o) => Math.abs(px - o.x) < o.halfX + 0.4 && Math.abs(pz - o.z) < o.halfZ + 0.4)) break
        }
        const view = { minX: px + bounds.minX, maxX: px + bounds.maxX, minZ: pz + bounds.minZ, maxZ: pz + bounds.maxZ }
        const pass = beginSlteraPass(createSlteraPass(), { bounds: view, playerX: px, playerZ: pz, obstacles, rand })
        check(pass, view, runAndTrackDash(pass, { dt: k % 4 === 0 ? 50 : STEP_MS, px, pz }))
        reasons.add(pass.exitDashReason)
      }
    }
    expect(runs).toBe(300 + 150 * PROP_STAGE_IDS.length)
    expect(bouncedRuns).toBeGreaterThan(150) // 튕긴 질주도 늘 퇴장 가속으로 끝난다
    // 정상 질주는 사선 뒤쪽에서, 튕긴 질주는 7초 퇴장 모드·끼임 탈출에서, 그 밖은 가장자리 강제 — 네 갈래 모두 실제로 쓰인다.
    expect([...reasons].sort()).toEqual(Object.values(SLTERA_EXIT_DASH_REASON).sort())
  })

  it('a normal pass starts its dash after the landing, 65-75% along its diagonal, and never during a knock-back', () => {
    const rand = lcg(6575)
    let progressStarts = 0
    for (let k = 0; k < 300; k += 1) {
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand })
      expect(pass.exitDashAt).toBeGreaterThanOrEqual(SLTERA_EXIT_DASH_AT_MIN)
      expect(pass.exitDashAt).toBeLessThanOrEqual(SLTERA_EXIT_DASH_AT_MAX)
      const e0X = pass.entryX; const e0Z = pass.entryZ; const d0X = pass.dirX; const d0Z = pass.dirZ; const len0 = pass.length
      let bouncingAtStart = false
      runAndTrackDash(pass, { onStep: (p, started) => { if (started && p.bounceLeftSec > 0) bouncingAtStart = true } })
      expect(bouncingAtStart).toBe(false)
      expect(pass.exitDashStartMs - pass.landedMs).toBeGreaterThanOrEqual(SLTERA_EXIT_DASH_AFTER_LANDING_SEC * 1000 - 1e-6)
      const frac = ((pass.exitDashStartX - e0X) * d0X + (pass.exitDashStartZ - e0Z) * d0Z) / len0
      expect(frac).toBeGreaterThan(SLTERA_EXIT_DASH_EDGE_MIN_PROGRESS - 0.05)
      if (pass.exitDashReason === SLTERA_EXIT_DASH_REASON.PROGRESS) {
        progressStarts += 1
        expect(frac).toBeGreaterThanOrEqual(SLTERA_EXIT_DASH_AT_MIN - 0.02)
        expect(frac).toBeLessThan(SLTERA_EXIT_DASH_AT_MAX + 0.05)
      }
    }
    expect(progressStarts).toBeGreaterThan(300 * 0.8) // 대부분은 정해 둔 지점에서(나머지는 그 전에 가장자리로 나가려 해 강제)
  })

  it('drives dead straight in one direction once the dash starts — no zigzag, wobble, jerks or bounces, even through props', () => {
    const rand = lcg(4545)
    const check = (pass, opts) => {
      let sx = NaN; let sz = NaN; let heading = NaN; let lastProgress = -Infinity; let bounces = -1; let steps = 0
      runAndTrackDash(pass, {
        ...opts,
        onStep: (p, started) => {
          if (!p.exitDash) return
          if (started) { sx = p.exitDashStartX; sz = p.exitDashStartZ; heading = p.heading; bounces = p.bounces; return }
          steps += 1
          expect(p.heading).toBe(heading) // 차 방향 한 번도 안 바뀜
          expect(Math.atan2(p.dirX, p.dirZ)).toBeCloseTo(heading, 12)
          // 출발점을 지나는 한 직선 위(옆으로 0 이탈), 앞으로만.
          expect(Math.abs((p.x - sx) * p.dirZ - (p.z - sz) * p.dirX)).toBeLessThan(1e-9)
          expect(Math.abs(wrap(Math.atan2(p.x - p.prevX, p.z - p.prevZ) - heading))).toBeLessThan(1e-9)
          expect(p.progress).toBeGreaterThan(lastProgress)
          lastProgress = p.progress
          expect(p.bounces).toBe(bounces) // 퇴장 중에는 튕기지 않는다(뚫고 지나간다)
          expect(p.bounceLeftSec).toBe(0)
          expect(p.solid).toBe(false)
          expect(p.airborne).toBe(false)
        },
      })
      return steps
    }
    let dashSteps = 0
    for (let k = 0; k < 100; k += 1) {
      dashSteps += check(beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand }), { dt: k % 2 ? STEP_MS : 50 })
    }
    for (const stageId of ['stage1', 'stage5']) {
      const obstacles = getStageObjectSightObstacles(stageId)
      for (let k = 0; k < 60; k += 1) {
        const o = obstacles[(k * 7) % obstacles.length]
        const view = { minX: o.x + 1 + bounds.minX, maxX: o.x + 1 + bounds.maxX, minZ: o.z + 1 + bounds.minZ, maxZ: o.z + 1 + bounds.maxZ }
        dashSteps += check(beginSlteraPass(createSlteraPass(), { bounds: view, playerX: o.x + 1, playerZ: o.z + 1, obstacles, rand }), { px: o.x + 1, pz: o.z + 1 })
      }
    }
    expect(dashSteps).toBeGreaterThan(500)
  })

  it('reaches ≈18.9u/s after the ramp and is gone within about a second', () => {
    const rand = lcg(1890)
    let maxGoneMs = 0
    for (let k = 0; k < 200; k += 1) {
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand })
      runAndTrackDash(pass, {
        onStep: (p, started) => {
          if (!p.exitDash || started || p.phase === SLTERA_PHASE.DONE) return // 끝난 step은 도중에 멈춘다
          const v = Math.hypot(p.x - p.prevX, p.z - p.prevZ) / (STEP_MS / 1000)
          if (p.exitDashSec >= SLTERA_EXIT_DASH_RAMP_SEC + STEP_MS / 1000) expect(v).toBeCloseTo(SLTERA_EXIT_DASH_SPEED, 6)
          else expect(v).toBeLessThan(SLTERA_EXIT_DASH_SPEED + 1e-6)
        },
      })
      maxGoneMs = Math.max(maxGoneMs, pass.elapsedMs - pass.exitDashStartMs)
    }
    expect(maxGoneMs).toBeLessThan(1_200)
  })

  it('cannot tunnel past Rosari or a zombie at dash speed, even at 4 fps', () => {
    // 같은 질주(같은 난수)를 60fps로 한 번 돌려 퇴장 직선을 알아낸 뒤, 250ms step(한 step에 최대 4.7u)으로 다시 돌린다
    // (내부 substep이 1/120초로 같아 두 경로가 같다).
    for (let k = 0; k < 20; k += 1) {
      const make = () => beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand: lcg(9000 + k) })
      const probe = make()
      runAndTrackDash(probe)
      const sx = probe.exitDashStartX; const sz = probe.exitDashStartZ
      const along = Math.hypot(probe.x - sx, probe.z - sz)
      // 퇴장 직선 위 40% 지점 로자리, 70% 지점 좀비(좀비 몸 반경).
      const rx = sx + probe.dirX * along * 0.4; const rz = sz + probe.dirZ * along * 0.4
      const zx = sx + probe.dirX * along * 0.7; const zz = sz + probe.dirZ * along * 0.7
      const pass = make()
      const box = {}
      let hits = 0; let hitInDash = false; let zombieTouched = false
      runAndTrackDash(pass, {
        dt: 250,
        onStep: (p) => {
          if (!p.exitDash) return
          const d = checkSlteraPlayerHit(p, rx, rz, 100)
          if (d > 0) { hits += 1; hitInDash = true }
          getSlteraSweepBox(p, box)
          if (isPointInOrientedBox2D(box.centerX, box.centerZ, box.yaw, box.halfWidth + SLTERA_ZOMBIE_RADIUS, box.halfDepth + SLTERA_ZOMBIE_RADIUS, zx, zz)) zombieTouched = true
        },
      })
      expect(Math.hypot(pass.exitDashStartX - sx, pass.exitDashStartZ - sz)).toBeLessThan(1e-6)
      expect(hits).toBe(1)
      expect(hitInDash).toBe(true)
      expect(zombieTouched).toBe(true)
    }
  })

  it('signals the boost and the jump start once each per pass, on the step they happen', () => {
    const rand = lcg(4040)
    for (let k = 0; k < 100; k += 1) {
      const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand })
      expect(consumeSlteraExitBoost(pass)).toBe(false)
      expect(consumeSlteraJumpStart(pass)).toBe(false)
      const t = runAndTrackDash(pass, { dt: k % 2 ? STEP_MS : 50 })
      expect(t.boosts).toBe(1)
      expect(t.boostAtStartStep).toBe(true)
      expect(t.jumpStarts).toBe(1)
      expect(t.jumpStartAtTakeoff).toBe(true)
      // 다 쓴 플래그는 다시 true가 되지 않고, 새 질주는 처음부터 다시.
      expect(consumeSlteraExitBoost(pass)).toBe(false)
      expect(consumeSlteraJumpStart(pass)).toBe(false)
    }
  })

  it('leans back briefly at the boost (visual squat only) and settles', () => {
    const pass = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand: lcg(33) })
    expect(getSlteraExitDashSquat(pass)).toBe(0)
    const seen = []
    runAndTrackDash(pass, { onStep: (p) => seen.push(getSlteraExitDashSquat(p)) })
    expect(Math.max(...seen)).toBeGreaterThan(0.6)
    for (const v of seen) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1) }
    const p2 = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand: lcg(33) })
    while (!p2.exitDash) stepSlteraPass(p2, STEP_MS)
    for (let i = 0; i < Math.ceil(SLTERA_EXIT_DASH_SQUAT_SEC / (STEP_MS / 1000)) + 1 && p2.phase !== SLTERA_PHASE.DONE; i += 1) stepSlteraPass(p2, STEP_MS)
    expect(getSlteraExitDashSquat(p2)).toBe(0)
  })

  it('is wired: SlteraEvent plays the comic Sltera cues (engine, flip, land, crash, Rosari crash, boost) and squats the outer group', () => {
    const src = readFileSync(new URL('../components/SlteraEvent.jsx', import.meta.url), 'utf8')
    expect(src).toContain("emitSfx({ id: 'slteraEngine', volume: 0.6, rate: 1 })")
    expect(src).toMatch(/if \(consumeSlteraJumpStart\(pass\)\) emitSfx\(\{ id: 'slteraFlip'/)
    expect(src).toMatch(/if \(consumeSlteraExitBoost\(pass\)\) emitSfx\(\{ id: 'slteraBoost'/)
    // 로자리 치기·좀비 치기 모두 150ms 간격 제한을 거치고, 로자리 쪽이 먼저(같은 프레임 좀비 치기 소리 대신).
    expect(src).toMatch(/if \(consumeSlteraPlayerCrash\(pass, elapsedMs\)\) \{\s*emitSfx\(\{ id: 'slteraCrash', volume: 0\.85/)
    expect(src).toMatch(/else if \(ranOver && !isSlteraPlayerCrashPending\(pass\) && claimSlteraThud\(pass, elapsedMs\)\)/)
    expect(src.match(/id: 'slteraCrash'/g)).toHaveLength(2) // 좀비 치기 + 로자리 치기
    expect(src).not.toMatch(/id: 'slteraRush'|zombieGiantThud/)
    expect(src).toContain('getSlteraExitDashSquat(pass)')
    expect(src).not.toMatch(/SlteraCar\.jsx'[\s\S]*SlteraCar[^\n]*boost/) // SlteraCar 안쪽 파츠는 건드리지 않는다
  })
})

// ── 11-15 balanceqa: 카메라는 로자리를 따라간다 — 퇴장 시작·방향·사라짐은 '지금 화면' 기준 ──────────────────────────
// 로자리(3.0u/s)를 움직이며 매 step 로자리를 따라가는 지금 화면(screen)을 넘긴다. 시나리오: 무작위 이동(0.4~1.2초마다
// 방향 바꿈), 직선 도주(차 출발점 반대쪽으로 / 무작위 한 방향으로), 달려듦(차 쪽으로), 가만히 섬.
const ROSARI_SPEED = 3
function runOnLiveScreen(scenario, seed, { obstacles = null, origin = [0, 0], dt = STEP_MS } = {}) {
  const rand = lcg(seed)
  const walk = lcg(seed * 7 + 3)
  let px = origin[0]; let pz = origin[1]
  const screenAt = (x, z) => ({ minX: x + bounds.minX, maxX: x + bounds.maxX, minZ: z + bounds.minZ, maxZ: z + bounds.maxZ })
  const pass = beginSlteraPass(createSlteraPass(), { bounds: screenAt(px, pz), playerX: px, playerZ: pz, obstacles, rand })
  let dx = 0; let dz = 0; let turnIn = 0
  if (scenario === 'flee') { const l = Math.hypot(px - pass.entryX, pz - pass.entryZ) || 1; dx = (px - pass.entryX) / l; dz = (pz - pass.entryZ) / l }
  if (scenario === 'fleeAny') { const a = walk() * Math.PI * 2; dx = Math.sin(a); dz = Math.cos(a) }
  const r = {
    seen: false, dashStarts: 0, dashStartOffScreen: 0, boosts: 0, boostWhileHidden: 0, lastSeenDashing: false,
    leftWhileAirborne: false, visibleAtEnd: false, done: false, hit: false, hitWithin300: false, firstSeenMs: NaN, seenMs: 0,
  }
  let wasDash = false; let wasLanded = false
  for (let guard = 0; guard < 100_000 && pass.phase !== SLTERA_PHASE.DONE; guard += 1) {
    if (scenario === 'random') {
      turnIn -= dt / 1000
      if (turnIn <= 0) { const a = walk() * Math.PI * 2; dx = Math.sin(a); dz = Math.cos(a); turnIn = lerpTest(0.4, 1.2, walk()) }
    } else if (scenario === 'charge') {
      const l = Math.hypot(pass.x - px, pass.z - pz)
      if (l > 0.1) { dx = (pass.x - px) / l; dz = (pass.z - pz) / l } else { dx = 0; dz = 0 }
    }
    if (scenario !== 'still') { px += dx * ROSARI_SPEED * dt / 1000; pz += dz * ROSARI_SPEED * dt / 1000 }
    const screen = screenAt(px, pz)
    const before = isSlteraCarPartOnScreen(screen, pass.x, pass.z, pass.heading)
    stepSlteraPass(pass, dt, px, pz, screen)
    const visible = isSlteraCarPartOnScreen(screen, pass.x, pass.z, pass.heading)
    if (pass.exitDash && !wasDash) {
      r.dashStarts += 1
      if (!isSlteraPointOnScreen(screen, pass.exitDashStartX, pass.exitDashStartZ)) r.dashStartOffScreen += 1
    }
    if (consumeSlteraExitBoost(pass)) { r.boosts += 1; if (!visible && !before) r.boostWhileHidden += 1 }
    if (pass.phase === SLTERA_PHASE.DONE) { r.visibleAtEnd = visible; r.done = true; break }
    if (visible) {
      if (!r.seen) r.firstSeenMs = pass.elapsedMs
      r.seen = true
      r.seenMs += dt
      r.lastSeenDashing = pass.exitDash
    }
    // 착지한 step에 차 중심이 이미 지금 화면 밖이었다 — 공중에서 로자리가 방향을 바꿔 화면이 차를 지나쳐 갔다.
    if (pass.jumpState === SLTERA_JUMP_STATE.LANDED && !wasLanded && !isSlteraPointOnScreen(screen, pass.x, pass.z)) r.leftWhileAirborne = true
    wasLanded = pass.jumpState === SLTERA_JUMP_STATE.LANDED
    if (checkSlteraPlayerHit(pass, px, pz, 100) > 0) { r.hit = true; if (!(pass.elapsedMs - r.firstSeenMs >= 300)) r.hitWithin300 = true }
    wasDash = pass.exitDash
  }
  r.dashes = pass.exitDashes
  r.jumped = pass.jumps > 0
  r.ms = pass.elapsedMs
  return r
}

describe('Sltera on the live screen while Rosari moves (balanceqa 11-15: the camera follows Rosari)', () => {
  const N = 300
  const rate = (rs, f) => rs.filter(f).length / rs.length
  const medianOf = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] }
  const sims = {}
  const sim = (scenario) => {
    if (!sims[scenario]) sims[scenario] = Array.from({ length: N }, (_, k) => runOnLiveScreen(scenario, 41_000 + k * 13, { dt: k % 5 === 4 ? 50 : STEP_MS }))
    return sims[scenario]
  }

  it('every pass the live screen showed starts exactly one exit dash on screen and vanishes only once fully off the live screen', () => {
    for (const scenario of ['random', 'flee', 'fleeAny', 'charge', 'still']) {
      const rs = sim(scenario)
      for (const r of rs) {
        expect(r.done).toBe(true)
        expect(r.dashes).toBeLessThanOrEqual(1) // 질주당 최대 한 번
        expect(r.dashStarts).toBe(r.dashes)
        expect(r.dashStartOffScreen).toBe(0) // 화면 밖에서 시작한 퇴장 가속 0건
        expect(r.boostWhileHidden).toBe(0) // 안 보이는 차에서 급가속 소리 없음
        expect(r.boosts).toBe(r.dashes)
        expect(r.visibleAtEnd).toBe(false) // 사라질 때 차는 지금 화면 밖(허용 오차 없음)
        expect(r.ms).toBeLessThan(SLTERA_DEADLINE_CLEAR_MS) // 예고 비우기 12초 안
      }
      // 헛질주 없음: 화면에 들어오기 전 경로가 화면을 따라 옮겨져 모든 질주가 지금 화면에 보인다.
      expect(rs.every((r) => r.seen)).toBe(true)
      // 보인 질주는 화면에 보이는 동안 퇴장 가속을 한 번 하고 사라진다. 유일한 예외: 등장 점프 공중(0.8초)에 로자리가 방향을
      // 바꿔 화면이 차를 지나쳐 가 착지 때 차 중심이 이미 화면 밖인 경우(공중에서는 퇴장을 시작하지 않는다) — 무작위 이동에서만, 1% 이하.
      const misses = rs.filter((r) => r.seen && !(r.dashes === 1 && r.lastSeenDashing))
      for (const r of misses) expect(r.leftWhileAirborne).toBe(true)
      expect(misses.length).toBeLessThanOrEqual(scenario === 'random' ? Math.floor(N * 0.01) : 0)
    }
  })

  it('holds at low frame rates too (10 fps and 4 fps, the screen jumps once per frame)', () => {
    for (const dt of [100, 250]) {
      let misses = 0
      for (let k = 0; k < 150; k += 1) {
        const r = runOnLiveScreen(k % 2 ? 'random' : 'fleeAny', 63_000 + k * 11, { dt })
        expect(r.done).toBe(true)
        expect(r.dashes).toBeLessThanOrEqual(1)
        expect(r.dashStartOffScreen).toBe(0)
        expect(r.boostWhileHidden).toBe(0)
        expect(r.visibleAtEnd).toBe(false)
        // 4fps에선 퇴장(대개 0.5초 안팎)이 한두 프레임에 끝나 '마지막으로 보인 프레임이 퇴장 중'은 못 본다 — 퇴장 횟수로 본다.
        if (r.seen && r.dashes !== 1) { misses += 1; expect(r.leftWhileAirborne).toBe(true) }
      }
      expect(misses).toBeLessThanOrEqual(3)
    }
  })

  it('a still Rosari sees the same passes as before (jump once, dash once, ≈4.6 s on screen)', () => {
    const rs = sim('still')
    expect(rs.every((r) => r.jumped && r.dashes === 1)).toBe(true)
    const dwell = medianOf(rs.map((r) => r.seenMs)) / 1000
    expect(dwell).toBeGreaterThan(4)
    expect(dwell).toBeLessThan(5.2)
  })

  it('does not hit a moving Rosari more often, and never within 0.3 s of appearing', () => {
    expect(rate(sim('still'), (r) => r.hit)).toBeLessThan(0.33) // ≈27%(장애물 없음)
    expect(rate(sim('random'), (r) => r.hit)).toBeLessThan(0.3) // ≈23%(변경 전 ≈25%)
    expect(rate(sim('flee'), (r) => r.hit)).toBeLessThan(0.03)
    for (const scenario of ['random', 'flee', 'fleeAny', 'charge', 'still']) expect(sim(scenario).some((r) => r.hitWithin300)).toBe(false)
  })

  it('on the real Stage 1/5 props with a wandering Rosari: same guarantees', () => {
    for (const stageId of ['stage1', 'stage5']) {
      const obstacles = getStageObjectSightObstacles(stageId)
      const xs = obstacles.map((o) => o.x); const zs = obstacles.map((o) => o.z)
      const pick = lcg(stageId.length * 991)
      let misses = 0; let runs = 0
      // 표본 480(전에는 120): 드문 예외(실측 ≈0.5%)를 1% 한도로 재려면 표본이 커야 한다. 한도는 그대로다.
      for (let k = 0; k < 480; k += 1) {
        let ox = 0; let oz = 0
        for (let t = 0; t < 30; t += 1) {
          ox = lerpTest(Math.min(...xs), Math.max(...xs), pick()); oz = lerpTest(Math.min(...zs), Math.max(...zs), pick())
          if (!obstacles.some((o) => Math.abs(ox - o.x) < o.halfX + 0.4 && Math.abs(oz - o.z) < o.halfZ + 0.4)) break
        }
        const r = runOnLiveScreen(k % 3 === 0 ? 'fleeAny' : 'random', 77_000 + k * 17, { obstacles, origin: [ox, oz] })
        runs += 1
        expect(r.done).toBe(true)
        expect(r.dashes).toBeLessThanOrEqual(1)
        expect(r.dashStartOffScreen).toBe(0)
        expect(r.boostWhileHidden).toBe(0)
        expect(r.visibleAtEnd).toBe(false)
        expect(r.ms).toBeLessThan(SLTERA_DEADLINE_CLEAR_MS)
        if (r.seen && !(r.dashes === 1 && r.lastSeenDashing)) { misses += 1; expect(r.leftWhileAirborne).toBe(true) }
      }
      // 예외는 위와 같다(착지 때 이미 화면 밖) — 튕겨 밀리는 중 화면이 지나쳐 가면 튕김을 끊고 퇴장한다.
      expect(misses).toBeLessThanOrEqual(Math.floor(runs * 0.01))
    }
  })

  it('is deterministic with a moving screen (same inputs, same path) and falls back to the start screen without one', () => {
    const a = runOnLiveScreen('random', 5151)
    const b = runOnLiveScreen('random', 5151)
    expect(a).toEqual(b)
    const p1 = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand: lcg(8) })
    const p2 = beginSlteraPass(createSlteraPass(), { bounds, playerX: 0, playerZ: 0, rand: lcg(8) })
    runPass(p1)
    for (let g = 0; g < 100_000 && p2.phase !== SLTERA_PHASE.DONE; g += 1) stepSlteraPass(p2, STEP_MS, 0, 0, { ...bounds })
    expect(p2.x).toBe(p1.x)
    expect(p2.z).toBe(p1.z)
    expect(p2.elapsedMs).toBe(p1.elapsedMs)
  })

  it('Rosari crash sound goes through the 150 ms thud limit but is never dropped, and beats a zombie crash', () => {
    const pass = straightPass()
    pass.swept = true
    pass.prevX = pass.x; pass.prevZ = pass.z
    expect(claimSlteraThud(pass, 1000)).toBe(true) // 방금 좀비 치기 쿵
    expect(checkSlteraPlayerHit(pass, pass.x, pass.z, 100)).toBeGreaterThan(0)
    expect(isSlteraPlayerCrashPending(pass)).toBe(true)
    expect(consumeSlteraPlayerCrash(pass, 1050)).toBe(false) // 간격 제한 — 기다린다(빠지지 않는다)
    expect(isSlteraPlayerCrashPending(pass)).toBe(true)
    expect(consumeSlteraPlayerCrash(pass, 1150)).toBe(true)
    expect(consumeSlteraPlayerCrash(pass, 2000)).toBe(false) // 한 번만
    expect(claimSlteraThud(pass, 1200)).toBe(false) // 로자리 치기가 간격을 차지했다
  })
})
