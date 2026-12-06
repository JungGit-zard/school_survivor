import { describe, expect, it } from 'vitest'
import {
  B03_SHUTTLE_BASE_SPEED,
  B03_SHUTTLE_LANE_EDGE_INSET,
  B03_SHUTTLE_LANE_MIN_LENGTH,
  B03_SHUTTLE_PLAYER_DAMAGE_RATIO,
  B03_SHUTTLE_SPEED_MULTIPLIER,
  B03_SHUTTLE_TELEGRAPH_BLINKS,
  B03_SHUTTLE_TELEGRAPH_BLINK_MIN,
  B03_SHUTTLE_TELEGRAPH_MS,
  B03_SHUTTLE_STUN_MS,
  B03_SHUTTLE_HOP_HEIGHT,
  B03_SHUTTLE_HOP_TARGET_MS,
  B03_SHUTTLE_STOMP_RING_MS,
  advanceB03ShuttleRun,
  getB03ShuttleBodyMaxStep,
  getB03ShuttleHopCount,
  getB03ShuttleRunHopHeight,
  getB03ShuttleStompRing,
  isB03ShuttleNewLanding,
  stepB03ShuttleBodyToward,
  consumeB03ShuttleRunPassHit,
  createB03ShuttleRunState,
  getB03ShuttleRunFacingX,
  getB03ShuttleRunLaneFromBoss,
  getB03ShuttleRunLaneGeometry,
  getB03ShuttleRunLaneX,
  getB03ShuttleRunPassDurationMs,
  getB03ShuttleRunPlayerDamage,
  getB03ShuttleRunTrigger,
  getB03ShuttleRunLaneZ,
  getB03ShuttleRunX,
  getB03ShuttleTelegraphBlinkFactor,
  startB03ShuttleRun,
} from './b03ShuttleRun.js'

// stage3 실전 좌표: mapHalfX 7.5 - edgeInset 0.9 → 레인 양끝 ±6.6, 편도 13.2 units.
const STAGE3_START_X = -6.6
const STAGE3_END_X = 6.6
// stageConfig.js stage3: mapHalfX 7.5 / mapHalfZ 19.2 (12이 아니다).
const STAGE3_HALF_X = 7.5
const STAGE3_HALF_Z = 19.2
const STAGE3_LANE_LIMIT = STAGE3_HALF_X - B03_SHUTTLE_LANE_EDGE_INSET
const FRAME_MS = 1000 / 60

describe('B03 왕복 오래달리기', () => {
  it('HP 65%와 30%에서 chase 중 각 한 번만 시작하고, 경과 시간은 막지 않는다', () => {
    const empty = createB03ShuttleRunState()
    expect(getB03ShuttleRunTrigger({ hpRatio: 0.65, chargeState: 'chase', state: empty })).toBe('sixtyFive')
    expect(getB03ShuttleRunTrigger({ hpRatio: 0.65, elapsedMs: 600_000, chargeState: 'chase', state: empty })).toBe('sixtyFive')
    expect(getB03ShuttleRunTrigger({ hpRatio: 0.65, chargeState: 'warn', state: empty })).toBeNull()
    const first = startB03ShuttleRun(empty, 'sixtyFive', { laneZ: 2, startX: -6.6, endX: 6.6 })
    expect(getB03ShuttleRunTrigger({ hpRatio: 0.30, elapsedMs: 199_999, chargeState: 'chase', state: first })).toBeNull()
    const afterFirst = { ...empty, triggeredSixtyFive: true }
    expect(getB03ShuttleRunTrigger({ hpRatio: 0.30, elapsedMs: 199_999, chargeState: 'chase', state: afterFirst })).toBe('thirty')
  })

  it('clamps the telegraphed lane Z inside stage bounds', () => {
    expect(getB03ShuttleRunLaneZ(4, 19.2)).toBe(4)
    expect(getB03ShuttleRunLaneZ(30, 19.2)).toBeCloseTo(18.2, 10)
    expect(getB03ShuttleRunLaneZ(-30, 19.2)).toBeCloseTo(-18.2, 10)
  })

  // ── 2026-08-29 실플레이 회귀(사용자 보고) 방지 ───────────────────────────────
  // "경고선이 그려진뒤 완전히 엉뚱한 곳으로 보스가 날아가서 달리는 느낌이 전혀
  //  나지않는 정지자세로 어딘가로 이동한다."
  // 원인 1: 출발점을 보스 위치가 아니라 아레나 가장자리로 잡아 첫 액티브 프레임에
  //         최대 6.6유닛을 한 프레임에 밀었다.
  it('출발점은 보스의 현재 X이고 도착점만 반대편 끝이다', () => {
    for (const bossX of [-6.4, -3.1, -0.2, 0, 0.2, 2.7, 6.4]) {
      const { startX, endX } = getB03ShuttleRunLaneX(bossX, STAGE3_HALF_X)
      expect(startX).toBeCloseTo(bossX, 10)
      expect(endX).toBeCloseTo(startX <= 0 ? STAGE3_LANE_LIMIT : -STAGE3_LANE_LIMIT, 10)
    }
    // 경계 밖 좌표는 레인 안으로 clamp된다(벽 뚫고 출발 금지).
    expect(getB03ShuttleRunLaneX(99, STAGE3_HALF_X).startX).toBeCloseTo(STAGE3_LANE_LIMIT, 10)
    expect(getB03ShuttleRunLaneX(-99, STAGE3_HALF_X).startX).toBeCloseTo(-STAGE3_LANE_LIMIT, 10)
    expect(getB03ShuttleRunLaneX(Number.NaN, STAGE3_HALF_X).startX).toBe(0)
  })

  it('첫 액티브 프레임의 이동량이 한 프레임 분량(속도×delta)을 넘지 않는다 — 순간이동 없음', () => {
    // 한 프레임 최대 이동 = 기본속도 × 배수(6) × delta. 옛 구현은 여기서 5유닛 이상 튀었다.
    const maxFrameTravel = B03_SHUTTLE_BASE_SPEED * B03_SHUTTLE_SPEED_MULTIPLIER * (FRAME_MS / 1000)
    for (const bossX of [-6.4, -3.1, -0.2, 0, 0.2, 2.7, 6.4]) {
      const { laneZ, startX, endX } = getB03ShuttleRunLaneFromBoss(bossX, 3.5, STAGE3_HALF_X, STAGE3_HALF_Z)
      expect(laneZ).toBeCloseTo(3.5, 10)
      let state = startB03ShuttleRun(createB03ShuttleRunState(), 'sixtyFive', {
        laneZ, startX, endX, baseSpeed: B03_SHUTTLE_BASE_SPEED,
      })
      // 텔레그래프 1.25초 동안 보스는 제자리(_vel 전부 0)다.
      state = advanceB03ShuttleRun(state, B03_SHUTTLE_TELEGRAPH_MS)
      expect(state.phase).toBe('active')
      expect(getB03ShuttleRunX(state)).toBeCloseTo(bossX, 10)
      // Enemy.jsx는 이 X와 보스의 실제 t.x 차이를 delta로 나눠 속도로 넣는다.
      const stepped = advanceB03ShuttleRun(state, FRAME_MS)
      expect(Math.abs(getB03ShuttleRunX(stepped) - bossX)).toBeLessThanOrEqual(maxFrameTravel + 1e-9)
      // 그 속도 자체도 "평소 이동속도 × 배수(6)"를 넘지 않아야 한다.
      const impliedSpeed = Math.abs(getB03ShuttleRunX(stepped) - bossX) / (FRAME_MS / 1000)
      expect(impliedSpeed).toBeLessThanOrEqual(B03_SHUTTLE_BASE_SPEED * B03_SHUTTLE_SPEED_MULTIPLIER + 1e-6)
    }
  })

  // 원인 2: 레인 Z를 플레이어 Z로 잡았는데 보스는 _vel.z = 0으로 자기 Z를 달렸다.
  it('레인 Z는 플레이어가 아니라 보스의 현재 Z를 따른다', () => {
    const lane = getB03ShuttleRunLaneFromBoss(1.2, -5.5, STAGE3_HALF_X, STAGE3_HALF_Z)
    expect(lane.laneZ).toBeCloseTo(-5.5, 10)
    // 보스 Z 기준 레인이므로, 보스와 같은 줄에 선 플레이어는 맞고 떨어진 플레이어는 빗나간다.
    const active = { ...createB03ShuttleRunState({ phase: 'active', laneZ: lane.laneZ }), passIndex: 0 }
    expect(consumeB03ShuttleRunPassHit(active, -5.5, 1.2, 1.2).hit).toBe(true)
    expect(consumeB03ShuttleRunPassHit(active, 2.0, 1.2, 1.2).hit).toBe(false)
    // 경계 밖 보스 Z는 여전히 아레나 안으로 clamp된다.
    expect(getB03ShuttleRunLaneFromBoss(0, 99, STAGE3_HALF_X, STAGE3_HALF_Z).laneZ).toBeCloseTo(18.2, 10)
  })

  // 원인 3: 옆으로 미끄러지지 않도록 보스가 왕복 방향을 바라봐야 한다.
  it('보스는 텔레그래프와 각 패스에서 진행 방향을 바라본다', () => {
    const base = createB03ShuttleRunState({ phase: 'telegraph', startX: 1.2, endX: -6.6 })
    expect(getB03ShuttleRunFacingX(base)).toBeLessThan(0)
    expect(getB03ShuttleRunFacingX({ ...base, phase: 'active', passIndex: 0 })).toBeLessThan(0)
    expect(getB03ShuttleRunFacingX({ ...base, phase: 'active', passIndex: 1 })).toBeGreaterThan(0)
    expect(getB03ShuttleRunFacingX({ ...base, phase: 'stun', passIndex: -1 })).toBe(0)
    expect(getB03ShuttleRunFacingX(createB03ShuttleRunState())).toBe(0)
    // 반대편에서 출발하면 부호도 뒤집힌다.
    const mirrored = createB03ShuttleRunState({ phase: 'active', startX: -1.2, endX: 6.6 })
    expect(getB03ShuttleRunFacingX({ ...mirrored, passIndex: 0 })).toBeGreaterThan(0)
    expect(getB03ShuttleRunFacingX({ ...mirrored, passIndex: 1 })).toBeLessThan(0)
  })

  // 원인 4: 사용자 원 사양 "바닥에 예상루트가 깜빡인후". 예고선이 한 번도 깜빡이지 않았다.
  // 2026-11-14 Terry "커졌다,작아지는 속도를 절반으로": 3회 → 1.5회(같은 1.25초). 밝기 골짜기는 1번.
  it('예고선은 텔레그래프 1.25초 동안 1.5번(이전 3번의 절반 속도) 깜빡인다', () => {
    expect(B03_SHUTTLE_TELEGRAPH_BLINKS).toBe(1.5)
    expect(getB03ShuttleTelegraphBlinkFactor(0)).toBeCloseTo(1, 10)
    const cycleMs = B03_SHUTTLE_TELEGRAPH_MS / B03_SHUTTLE_TELEGRAPH_BLINKS
    for (let cycle = 0; cycle < Math.floor(B03_SHUTTLE_TELEGRAPH_BLINKS); cycle += 1) {
      expect(getB03ShuttleTelegraphBlinkFactor(cycle * cycleMs)).toBeCloseTo(1, 10)
      expect(getB03ShuttleTelegraphBlinkFactor((cycle + 0.5) * cycleMs)).toBeCloseTo(B03_SHUTTLE_TELEGRAPH_BLINK_MIN, 10)
    }
    // 60fps 샘플링으로 실제 밝기 골짜기 개수를 센다(1.5주기 = 내부 골짜기 1개, 끝점은 다시 어두워지는 중).
    const samples = []
    for (let ms = 0; ms <= B03_SHUTTLE_TELEGRAPH_MS; ms += FRAME_MS) samples.push(getB03ShuttleTelegraphBlinkFactor(ms))
    let dips = 0
    for (let i = 1; i < samples.length - 1; i += 1) {
      if (samples[i] < samples[i - 1] && samples[i] <= samples[i + 1]) dips += 1
    }
    expect(dips).toBe(Math.floor(B03_SHUTTLE_TELEGRAPH_BLINKS))
    // 완전히 사라지지도, 원래 밝기를 넘지도 않는다.
    for (const factor of samples) {
      expect(factor).toBeGreaterThanOrEqual(B03_SHUTTLE_TELEGRAPH_BLINK_MIN - 1e-9)
      expect(factor).toBeLessThanOrEqual(1 + 1e-9)
    }
  })

  it('1.25초 예고 뒤 2패스(왕복 1회)를 돌고 1.2초 경직으로 끝난다', () => {
    let state = startB03ShuttleRun(createB03ShuttleRunState(), 'sixtyFive', {
      laneZ: 0, startX: STAGE3_START_X, endX: STAGE3_END_X, baseSpeed: B03_SHUTTLE_BASE_SPEED,
    })
    state = advanceB03ShuttleRun(state, B03_SHUTTLE_TELEGRAPH_MS)
    expect(state.phase).toBe('active')
    expect(state.passIndex).toBe(0)
    state = advanceB03ShuttleRun(state, state.passDurationMs * 2)
    expect(state.phase).toBe('stun')
    state = advanceB03ShuttleRun(state, B03_SHUTTLE_STUN_MS)
    expect(state.phase).toBe('idle')
  })

  // 2026-08-29 사용자 지시 최종본: "평소 이동하는 애니메이션 그대로, 속도만 3배로
  // 그 직선 위를 걷는다. 1번 왕복한다."
  // 고정 duration 상수로는 이 사양을 지킬 수 없다 — 레인 길이에서 역산해야 한다.
  // 2026-11-22 Terry "셔틀런필살기는 지금의 이동속도 2배": 배수 3 → 6.
  it('편도 소요시간은 레인 길이 ÷ (기본속도 × 6)으로 역산된다', () => {
    expect(B03_SHUTTLE_SPEED_MULTIPLIER).toBe(6)
    const distance = Math.abs(STAGE3_END_X - STAGE3_START_X)
    const expectedMs = (distance / (B03_SHUTTLE_BASE_SPEED * B03_SHUTTLE_SPEED_MULTIPLIER)) * 1000
    const state = startB03ShuttleRun(createB03ShuttleRunState(), 'sixtyFive', {
      laneZ: 0, startX: STAGE3_START_X, endX: STAGE3_END_X, baseSpeed: B03_SHUTTLE_BASE_SPEED,
    })
    expect(state.passDurationMs).toBeCloseTo(expectedMs, 6)
    // stage3 최장 레인 실측: 13.2 / 3.135 ≈ 4.21초 편도 → 왕복 ≈ 8.4초(이전 ×3 때 8.42초 / 16.8초).
    // 보스가 중앙에서 발동하면 편도 6.6이라 왕복 ≈ 4.2초다(출발점 = 보스 현재 X).
    expect(state.passDurationMs).toBeCloseTo(4210.53, 1)
    // 실효 이동속도가 정확히 기본속도의 6배인지 X 보간으로 직접 확인한다.
    const active = advanceB03ShuttleRun(state, B03_SHUTTLE_TELEGRAPH_MS)
    const oneSecondIn = advanceB03ShuttleRun(active, 1000)
    const travelled = getB03ShuttleRunX(oneSecondIn) - STAGE3_START_X
    expect(travelled).toBeCloseTo(B03_SHUTTLE_BASE_SPEED * 6, 6)
  })

  // 2026-11-22: 코스 속도만 2배다. 예고 리드타임(1.25초)과 "출발 전에 전체 코스를 보여 준다"는
  // 계약은 그대로여야 한다 — 빨라진 만큼 예고 전에 보스가 움직이기 시작하면 안 된다.
  it('셔틀런 코스 속도는 이전(×3)의 정확히 2배이고, 예고 리드타임과 전체 코스 예고는 그대로다', () => {
    const OLD_COURSE_SPEED = 0.5225 * 3 // 1.5675 u/s (2026-08-29 ~ 2026-11-22)
    expect(B03_SHUTTLE_BASE_SPEED * B03_SHUTTLE_SPEED_MULTIPLIER).toBeCloseTo(OLD_COURSE_SPEED * 2, 9)
    expect(B03_SHUTTLE_BASE_SPEED * B03_SHUTTLE_SPEED_MULTIPLIER).toBeCloseTo(3.135, 9)
    expect(getB03ShuttleBodyMaxStep(B03_SHUTTLE_BASE_SPEED, 1000)).toBeCloseTo(OLD_COURSE_SPEED * 2 * 2, 9)
    expect(B03_SHUTTLE_TELEGRAPH_MS).toBe(1_250)

    const state = startB03ShuttleRun(createB03ShuttleRunState(), 'sixtyFive', {
      laneZ: 0, startX: STAGE3_START_X, endX: STAGE3_END_X, baseSpeed: B03_SHUTTLE_BASE_SPEED,
    })
    // 예고선은 출발 전부터 [startX, endX] 전체를 덮는다(속도와 무관한 기하).
    const lane = getB03ShuttleRunLaneGeometry(state.startX, state.endX)
    expect(lane.centerX).toBeCloseTo(0, 9)
    expect(lane.length).toBeCloseTo(13.2, 9)
    // 예고 1.25초 내내 보스 코스 좌표는 출발점에 머문다 — 이동은 예고가 끝난 뒤에만 시작된다.
    for (let ms = 0; ms < B03_SHUTTLE_TELEGRAPH_MS; ms += 50) {
      const during = advanceB03ShuttleRun(state, ms)
      expect(during.phase).toBe('telegraph')
      expect(getB03ShuttleRunX(during)).toBe(STAGE3_START_X)
    }
    const justBefore = advanceB03ShuttleRun(state, B03_SHUTTLE_TELEGRAPH_MS - 1)
    expect(justBefore.phase).toBe('telegraph')
    const atEnd = advanceB03ShuttleRun(state, B03_SHUTTLE_TELEGRAPH_MS)
    expect(atEnd.phase).toBe('active')
    expect(getB03ShuttleRunX(atEnd)).toBeCloseTo(STAGE3_START_X, 9)
    // 편도 시간은 정확히 절반.
    const oldPassMs = (13.2 / OLD_COURSE_SPEED) * 1000
    expect(state.passDurationMs).toBeCloseTo(oldPassMs / 2, 6)
  })

  it('레인이 길어져도 이동속도는 6배로 고정된다(길이에 비례해 시간만 늘어난다)', () => {
    const short = getB03ShuttleRunPassDurationMs(-6.6, 6.6, B03_SHUTTLE_BASE_SPEED)
    const long = getB03ShuttleRunPassDurationMs(-13.2, 13.2, B03_SHUTTLE_BASE_SPEED)
    expect(long / short).toBeCloseTo(2, 10)
    // 길이 0이어도 advance의 나눗셈이 터지지 않도록 하한을 지킨다.
    expect(getB03ShuttleRunPassDurationMs(0, 0)).toBeGreaterThan(0)
  })

  // 2026-08-23 사용자 지시: 피해는 고정 16이 아니라 "플레이어가 가진 체력의 30%"다.
  it('접촉 피해는 현재 체력의 22% 비율이다(접촉 ×1.5 → 33%)', () => {
    expect(B03_SHUTTLE_PLAYER_DAMAGE_RATIO).toBe(0.22) // Terry 12-06: ×1.5 contact → 33%
    expect(getB03ShuttleRunPlayerDamage(100)).toBeCloseTo(22, 10)
    expect(getB03ShuttleRunPlayerDamage(0)).toBe(0)
    expect(getB03ShuttleRunPlayerDamage(-50)).toBe(0)
    expect(getB03ShuttleRunPlayerDamage(80)).toBeCloseTo(17.6, 10)
  })

  it('왕복 2패스는 각각 1회씩만 적중하고, 판정식은 레인 Z와 보스 X 양쪽을 요구한다', () => {
    const active = { ...createB03ShuttleRunState({ phase: 'active', laneZ: 0 }), passIndex: 0 }
    expect(consumeB03ShuttleRunPassHit(active, 0.61, 0, 0).hit).toBe(false)
    expect(consumeB03ShuttleRunPassHit(active, 0, 0.71, 0).hit).toBe(false)
    const first = consumeB03ShuttleRunPassHit(active, 0, 0, 0)
    expect(first.hit).toBe(true)
    expect(consumeB03ShuttleRunPassHit(first.state, 0, 0, 0).hit).toBe(false)
    const second = consumeB03ShuttleRunPassHit({ ...first.state, passIndex: 1 }, 0, 0, 0)
    expect(second.hit).toBe(true)
    expect(consumeB03ShuttleRunPassHit(second.state, 0, 0, 0).hit).toBe(false)
    expect(second.state.hitPasses).toEqual([true, true, false])
    // 2패스 시전(HP 65%)에는 세 번째 패스가 없다 — passIndex 2는 판정하지 않는다.
    expect(consumeB03ShuttleRunPassHit({ ...second.state, passIndex: 2 }, 0, 0, 0).hit).toBe(false)
    // 무적시간을 무시했다면 100 HP 기준 22 + 17.16 = 39.16 손실이 되는 2연타다.
    // Enemy.jsx는 IGNORE_INVULNERABILITY 없이 damagePlayer를 호출해 i-frame이 걸러내게 둔다.
    const afterFirst = 100 - getB03ShuttleRunPlayerDamage(100)
    expect(100 - (afterFirst - getB03ShuttleRunPlayerDamage(afterFirst))).toBeCloseTo(39.16, 10)
  })

  // 2026-08-30 사용자 재확인: "자기가 왕복해서 달릴 코스를 굵은 직선으로 깜빡인다."
  // 옛 예고선은 x=0 중심에 폭 halfX*2(=15)로 아레나 전폭을 칠했다. 보스가 중앙에서
  // 발동하면 실제 코스는 0 → +6.6 → 0인데 선은 -7.5~+7.5라, 왼쪽 절반이 통째로 거짓 경고였다.
  it('예고선 구간은 실제 왕복 코스와 일치하고, 아레나 왼쪽 절반을 덮지 않는다', () => {
    const lane = getB03ShuttleRunLaneFromBoss(0, 3, STAGE3_HALF_X, STAGE3_HALF_Z)
    expect(lane.startX).toBe(0)
    expect(lane.endX).toBeCloseTo(STAGE3_LANE_LIMIT, 10)

    const { centerX, length } = getB03ShuttleRunLaneGeometry(lane.startX, lane.endX)
    expect(centerX).toBeCloseTo(STAGE3_LANE_LIMIT / 2, 10)
    expect(length).toBeCloseTo(STAGE3_LANE_LIMIT, 10)

    const left = centerX - length / 2
    const right = centerX + length / 2
    expect(left).toBeCloseTo(0, 10)
    expect(right).toBeCloseTo(STAGE3_LANE_LIMIT, 10)
    // 옛 구현이라면 left = -7.5, length = 15였다. 둘 다 값으로 막는다.
    expect(left).toBeGreaterThanOrEqual(-1e-9)
    expect(length).toBeLessThan(STAGE3_HALF_X * 2)

    // 실제 주행 X를 왕복 전 구간에서 샘플링해 선 안에 전부 들어오는지 값으로 확인한다.
    let state = startB03ShuttleRun(createB03ShuttleRunState(), 'sixtyFive', {
      laneZ: lane.laneZ, startX: lane.startX, endX: lane.endX, baseSpeed: B03_SHUTTLE_BASE_SPEED,
    })
    state = advanceB03ShuttleRun(state, B03_SHUTTLE_TELEGRAPH_MS)
    let minX = Infinity
    let maxX = -Infinity
    while (state.phase === 'active') {
      const x = getB03ShuttleRunX(state)
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      state = advanceB03ShuttleRun(state, FRAME_MS)
    }
    expect(minX).toBeGreaterThanOrEqual(left - 1e-9)
    expect(maxX).toBeLessThanOrEqual(right + 1e-9)
    // 선이 코스보다 과하게 넓지도 않다 — 한 프레임 이동분(≈0.026 units) 이내로 붙는다.
    expect(minX - left).toBeLessThan(0.05)
    expect(right - maxX).toBeLessThan(0.05)
  })

  it('발동 위치가 다르면 예고선 중심·길이가 따라 움직이고, 길이 0에도 하한이 남는다', () => {
    const lane = getB03ShuttleRunLaneFromBoss(4.2, 0, STAGE3_HALF_X, STAGE3_HALF_Z)
    expect(lane.startX).toBeCloseTo(4.2, 10)
    expect(lane.endX).toBeCloseTo(-STAGE3_LANE_LIMIT, 10)

    const { centerX, length } = getB03ShuttleRunLaneGeometry(lane.startX, lane.endX)
    expect(centerX).toBeCloseTo((4.2 - STAGE3_LANE_LIMIT) / 2, 10)
    expect(length).toBeCloseTo(4.2 + STAGE3_LANE_LIMIT, 10)
    // 중앙 발동본과 값이 달라야 한다 — 같으면 두 번째 시전의 선 갱신 누락을 잡을 수 없다.
    const centered = getB03ShuttleRunLaneGeometry(0, STAGE3_LANE_LIMIT)
    expect(centerX).not.toBeCloseTo(centered.centerX, 6)
    expect(length).not.toBeCloseTo(centered.length, 6)

    // boxGeometry 폭 0 방지 하한.
    const degenerate = getB03ShuttleRunLaneGeometry(2, 2)
    expect(degenerate.centerX).toBe(2)
    expect(degenerate.length).toBe(B03_SHUTTLE_LANE_MIN_LENGTH)
    expect(degenerate.length).toBeGreaterThan(0)
  })

  // ── 2026-11-08 실플레이 회귀(사용자 보고) ──────────────────────────────────────
  // "그래픽이 잔상이 생기며 마구 흩어지고 순간이동하듯이 사라진다."
  // 원인: Enemy.jsx가 _vel.x = (코스X - 몸통X) / 렌더delta 를 1/60 고정 스텝·감쇠 8 물리에 넣었다.
  // 60Hz 초과 화면에서 과보정 진동(잔상) → 144Hz에서는 발산(보스가 사라짐).
  // 지금은 몸통을 stepB03ShuttleBodyToward로 코스에 직접 놓는다. 아래는 공격 전 구간을
  // 여러 주사율·불규칙 프레임으로 돌려 "매 프레임 연속·항상 보임·링 ≤ 1개·끝나면 정리"를 값으로 증명한다.
  function simulateShuttle({ frameMsList, bossX = -6.4, bossZ = 3.5 }) {
    const lane = getB03ShuttleRunLaneFromBoss(bossX, bossZ, STAGE3_HALF_X, STAGE3_HALF_Z)
    let state = startB03ShuttleRun(createB03ShuttleRunState(), 'sixtyFive', { ...lane, baseSpeed: B03_SHUTTLE_BASE_SPEED })
    let body = { x: bossX, z: bossZ }
    const frames = []
    let i = 0
    while (state.phase !== 'idle') {
      const frameMs = frameMsList[i % frameMsList.length]
      i += 1
      state = advanceB03ShuttleRun(state, frameMs)
      const next = stepB03ShuttleBodyToward(body.x, body.z, getB03ShuttleRunX(state), state.laneZ,
        getB03ShuttleBodyMaxStep(B03_SHUTTLE_BASE_SPEED, frameMs))
      frames.push({
        frameMs, phase: state.phase, passIndex: state.passIndex,
        laneX: getB03ShuttleRunX(state), x: next.x, z: next.z,
        jump: Math.hypot(next.x - body.x, next.z - body.z),
        height: getB03ShuttleRunHopHeight(state), ring: getB03ShuttleStompRing(state),
      })
      body = next
      if (i > 200_000) throw new Error('shuttle never finished')
    }
    return { lane, frames, finalState: state }
  }

  const COURSE_SPEED = B03_SHUTTLE_BASE_SPEED * B03_SHUTTLE_SPEED_MULTIPLIER
  const REFRESH_CASES = [
    ['60Hz', [1000 / 60]],
    ['120Hz', [1000 / 120]],
    ['144Hz', [1000 / 144]],
    ['불규칙 프레임(7~40ms 히치 포함)', [7, 16.7, 33.3, 8.3, 40, 11, 16.7, 6.9]],
  ]

  it.each(REFRESH_CASES)('%s: 보스는 매 프레임 코스 위에서 연속 이동하고 순간이동하지 않는다', (_label, frameMsList) => {
    const { lane, frames, finalState } = simulateShuttle({ frameMsList })
    for (const frame of frames) {
      // 한 프레임 이동량은 코스 속도 × 그 프레임 delta를 넘지 않는다(+부동소수 여유).
      expect(frame.jump).toBeLessThanOrEqual(COURSE_SPEED * frame.frameMs / 1000 + 1e-9)
      // 몸통은 언제나 코스 위다 — 레인 Z, 그리고 코스 X와 정확히 같다(진동·이탈 0).
      expect(frame.z).toBeCloseTo(lane.laneZ, 9)
      expect(frame.x).toBeCloseTo(frame.laneX, 9)
      expect(Number.isFinite(frame.x) && Number.isFinite(frame.z)).toBe(true)
      // 코스 밖(예고선 밖)으로 나가지 않는다.
      expect(frame.x).toBeGreaterThanOrEqual(Math.min(lane.startX, lane.endX) - 1e-9)
      expect(frame.x).toBeLessThanOrEqual(Math.max(lane.startX, lane.endX) + 1e-9)
    }
    // 끝나면 출발점으로 돌아와 바닥에 서 있고, 착지 링도 남지 않는다.
    expect(finalState.phase).toBe('idle')
    expect(frames.at(-1).x).toBeCloseTo(lane.startX, 9)
    expect(frames.at(-1).height).toBe(0)
    expect(getB03ShuttleStompRing(finalState)).toBeNull()
  })

  it.each(REFRESH_CASES)('%s: 코스를 쿵쿵쿵 홉으로 뛰고(높이 0~최대, 착지마다 링 1개) 잔상이 쌓이지 않는다', (_label, frameMsList) => {
    const { frames, finalState } = simulateShuttle({ frameMsList })
    const hopsPerPass = getB03ShuttleHopCount(finalState.passDurationMs)
    let maxHeight = 0
    let landings = 0
    let previousRing = null
    for (const frame of frames) {
      expect(frame.height).toBeGreaterThanOrEqual(0)
      expect(frame.height).toBeLessThanOrEqual(B03_SHUTTLE_HOP_HEIGHT + 1e-9)
      if (frame.phase !== 'active') expect(frame.height).toBe(0)
      maxHeight = Math.max(maxHeight, frame.height)
      // 링은 상태에서 유도되는 단일 값이다(0개 또는 1개). 진행도 0→1, 착지점은 코스 위.
      if (frame.ring) {
        expect(frame.ring.progress).toBeGreaterThanOrEqual(0)
        expect(frame.ring.progress).toBeLessThan(1)
        expect(frame.ring.z).toBe(finalState.laneZ)
        if (!previousRing || frame.ring.progress < previousRing.progress) landings += 1
      }
      if (frame.phase === 'telegraph') expect(frame.ring).toBeNull()
      previousRing = frame.ring
    }
    // 실제로 떠오른다(시각 확인 가능한 높이) — 미끄러지는 걷기가 아니라 홉이다.
    expect(maxHeight).toBeGreaterThan(B03_SHUTTLE_HOP_HEIGHT * 0.9)
    // 홉 리듬은 약 0.5초 — "쿵, 쿵, 쿵".
    expect(finalState.passDurationMs / hopsPerPass).toBeGreaterThan(B03_SHUTTLE_HOP_TARGET_MS * 0.66)
    expect(finalState.passDurationMs / hopsPerPass).toBeLessThan(B03_SHUTTLE_HOP_TARGET_MS * 1.5)
    // 착지 횟수 = 왕복 전체 홉 수 - 출발 도약 1회 + 마지막 착지 1회 = 홉 수 × 2.
    // 프레임이 링 구간(320ms)보다 훨씬 짧으므로 모든 착지가 최소 한 프레임은 보인다.
    expect(landings).toBe(hopsPerPass * 2)
  })

  it('패스 경계와 마지막 착지에서 높이는 0이다(공중에서 방향을 꺾거나 공중에서 멈추지 않는다)', () => {
    const lane = getB03ShuttleRunLaneFromBoss(0, 0, STAGE3_HALF_X, STAGE3_HALF_Z)
    const active = advanceB03ShuttleRun(
      startB03ShuttleRun(createB03ShuttleRunState(), 'sixtyFive', { ...lane, baseSpeed: B03_SHUTTLE_BASE_SPEED }),
      B03_SHUTTLE_TELEGRAPH_MS,
    )
    expect(getB03ShuttleRunHopHeight(active)).toBeCloseTo(0, 9)
    const atTurn = advanceB03ShuttleRun(active, active.passDurationMs)
    expect(atTurn.passIndex).toBe(1)
    expect(getB03ShuttleRunHopHeight(atTurn)).toBeCloseTo(0, 9)
    // 반환점 착지 링은 도착점(endX)에 생긴다.
    expect(getB03ShuttleStompRing(atTurn).x).toBeCloseTo(lane.endX, 9)
    const done = advanceB03ShuttleRun(atTurn, active.passDurationMs)
    expect(done.phase).toBe('stun')
    expect(getB03ShuttleRunHopHeight(done)).toBe(0)
    expect(getB03ShuttleStompRing(done).x).toBeCloseTo(lane.startX, 9)
    expect(getB03ShuttleStompRing(advanceB03ShuttleRun(done, B03_SHUTTLE_STOMP_RING_MS))).toBeNull()
  })

  it('몸통이 무엇에 밀려 코스에서 멀어져도 한 프레임에 상한 이상 튀지 않는다', () => {
    const maxStep = getB03ShuttleBodyMaxStep(B03_SHUTTLE_BASE_SPEED, 1000 / 60)
    expect(maxStep).toBeCloseTo(COURSE_SPEED / 60 * 2, 9)
    const stepped = stepB03ShuttleBodyToward(0, 0, 5, 0, maxStep)
    expect(Math.hypot(stepped.x, stepped.z)).toBeCloseTo(maxStep, 9)
    // 가까우면 정확히 목표에 붙는다.
    expect(stepB03ShuttleBodyToward(1, 1, 1.01, 1, maxStep)).toEqual({ x: 1.01, z: 1 })
    // 비정상 입력에도 NaN을 만들지 않는다.
    expect(stepB03ShuttleBodyToward(0, 0, 3, 4, Number.NaN)).toEqual({ x: 0, z: 0 })
    expect(getB03ShuttleRunHopHeight(createB03ShuttleRunState())).toBe(0)
    expect(getB03ShuttleStompRing(createB03ShuttleRunState())).toBeNull()
    expect(getB03ShuttleStompRing(null)).toBeNull()
  })

  it('홉 수치는 피해·소요시간·속도 사양을 바꾸지 않는다', () => {
    expect(B03_SHUTTLE_SPEED_MULTIPLIER).toBe(6)
    expect(B03_SHUTTLE_TELEGRAPH_MS).toBe(1_250)
    expect(B03_SHUTTLE_STUN_MS).toBe(1_200)
    expect(B03_SHUTTLE_PLAYER_DAMAGE_RATIO).toBe(0.22) // Terry 12-06: ×1.5 contact → 33%
    expect(getB03ShuttleHopCount(8421.05)).toBe(17)
    // ×6 기준 stage3 최장 편도 4210.53ms → 홉 8회(홉당 ~526ms). 홉 높이·목표 간격 상수는 그대로.
    expect(getB03ShuttleHopCount(4210.53)).toBe(8)
    expect(getB03ShuttleHopCount(0)).toBe(1)
  })

  it('벽에 붙어 발동해도(코스 밖) 예고 1.25초 동안 코스로 미끄러져 들어가고 튀지 않는다', () => {
    const bossX = 7.3
    const bossZ = 18.9
    const { lane, frames } = simulateShuttle({ frameMsList: [1000 / 144], bossX, bossZ })
    expect(Math.abs(lane.startX - bossX)).toBeGreaterThan(0.5)
    expect(Math.abs(lane.laneZ - bossZ)).toBeGreaterThan(0.5)
    for (const frame of frames) {
      expect(frame.jump).toBeLessThanOrEqual(getB03ShuttleBodyMaxStep(B03_SHUTTLE_BASE_SPEED, frame.frameMs) + 1e-9)
    }
    const firstActive = frames.find((frame) => frame.phase === 'active')
    expect(firstActive.x).toBeCloseTo(firstActive.laneX, 9)
    expect(firstActive.z).toBeCloseTo(lane.laneZ, 9)
  })
})

describe('B03 셔틀런 착지 쿵 SFX 엣지 (2026-11-08)', () => {
  // Enemy.jsx 셔틀 분기와 같은 방식으로 프레임을 돌리며 착지 엣지를 센다.
  function countLandings(frameMs, hitchEvery = 0) {
    const lane = { laneZ: 0, startX: -6, endX: 6 }
    let state = startB03ShuttleRun(createB03ShuttleRunState(), 'sixtyFive', lane)
    let previous = null
    let landings = 0
    for (let frame = 0; state.phase !== 'idle' && frame < 10_000; frame += 1) {
      const delta = hitchEvery && frame % hitchEvery === 0 ? 250 : frameMs
      state = advanceB03ShuttleRun(state, delta)
      const ring = getB03ShuttleStompRing(state)
      if (isB03ShuttleNewLanding(previous, ring)) landings += 1
      previous = ring ? ring.progress : null
    }
    return { landings, hops: getB03ShuttleHopCount(state.passDurationMs) }
  }

  it('fires exactly once per landing at 60/120/144 Hz, never on the take-off hop', () => {
    for (const hz of [60, 120, 144]) {
      const { landings, hops } = countLandings(1000 / hz)
      // 두 패스 × 홉 수 = 착지 수(출발 도약 제외, 마지막 착지는 stun 첫 프레임).
      expect(landings, String(hz) + "Hz").toBe(hops * 2)
    }
  })

  it('still catches every landing when hitches skip the gap between rings', () => {
    const { landings, hops } = countLandings(1000 / 60, 7)
    expect(landings).toBe(hops * 2)
  })

  it('is silent without a ring and on a continuing ring', () => {
    expect(isB03ShuttleNewLanding(null, null)).toBe(false)
    expect(isB03ShuttleNewLanding(0.4, null)).toBe(false)
    expect(isB03ShuttleNewLanding(null, { progress: 0.05 })).toBe(true)
    expect(isB03ShuttleNewLanding(0.2, { progress: 0.25 })).toBe(false)
    expect(isB03ShuttleNewLanding(0.9, { progress: 0.1 })).toBe(true)
  })
})
