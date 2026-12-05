import { describe, expect, it } from 'vitest'
import {
  BUNGEOPPANG_STALL_RULES as R, BUNGEOPPANG_VENDOR_RAGE as C, VENDOR_PHASE, barrageThirdCents, barrageTickCents, cancelVendorAttack,
  clampBarrageTickHp, claimStallContact, createStallState, createVendorEvents, createVendorState, isNearRect, isPointInBarrageArea,
  isPortalSuctionStarted, isVendorAttacking, pruneStallCooldowns, restartVendorTelegraph, startVendorRage, stallWearLevel, stepVendor,
} from './bungeoppangStall.js'

const DT = 1 / 60
const bounds = { halfX: 9.36, halfZ: 16 }

// 고정 스텝으로 아저씨를 돌린다. player(x, z, hp)는 매 스텝 함수로 줄 수 있다. 반환: 단계 기록·총 피해 센트.
function run(v, { fromMs, seconds, player, speed = 3 }) {
  const ev = createVendorEvents()
  const phases = [v.phase]
  let cents = 0
  let connects = 0
  let ms = fromMs
  const steps = Math.round(seconds / DT)
  for (let i = 0; i < steps; i += 1) {
    ms += DT * 1000
    const p = typeof player === 'function' ? player(ms, v) : player
    stepVendor(v, { nowMs: ms, dtSec: DT, playerX: p.x, playerZ: p.z, playerSpeed: speed, playerHp: p.hp ?? 300, bounds }, ev)
    cents += ev.damageCents
    if (ev.connected) connects += 1
    if (p.hpRef && ev.damageCents > 0) p.hpRef.hp -= ev.damageCents / 100
    if (phases[phases.length - 1] !== v.phase) phases.push(v.phase)
  }
  return { phases, cents, connects, ms }
}

describe('붕어빵 노점 HP · 닿음 쿨다운 · 부서짐', () => {
  it('몸마다 1초 쿨다운으로 1씩 깎이고, 같은 몸이 계속 비벼도 매 프레임 깎이지 않는다', () => {
    const s = createStallState()
    expect(claimStallContact(s, 'player', 0)).toBe('hit')
    expect(s.hp).toBe(R.maxHp - 1)
    for (let ms = 16; ms < R.contactCooldownMs; ms += 16) expect(claimStallContact(s, 'player', ms)).toBeNull()
    expect(s.hp).toBe(R.maxHp - 1)
    expect(claimStallContact(s, 'player', R.contactCooldownMs)).toBe('hit')
    // 다른 몸은 쿨다운을 공유하지 않는다
    expect(claimStallContact(s, 7 * 65536 + 3, R.contactCooldownMs)).toBe('hit')
    expect(s.hp).toBe(R.maxHp - 3)
    pruneStallCooldowns(s, R.contactCooldownMs * 3)
    expect(s.cooldowns.size).toBe(0)
  })

  // balanceqa 12-05 실측(S7 실제 판 21회): HP 100에서는 한 번도 안 부서졌다 — 좀비는 로사리를 쫓다 스치기만 해서 동시에 최대 4마리가
  // 한 마리당 1~2씩만 깎았다. HP 30: 로사리 혼자 계속 비비면 약 30초, 좀비 2~3마리가 계속 붙어 있으면 약 10~15초.
  it('HP 30: 로사리 혼자 약 30초, 좀비 2~3마리가 계속 붙으면 약 10~15초에 부서진다', () => {
    const breakTime = (bodies) => {
      const s = createStallState()
      for (let ms = 0; ms <= 120000; ms += 100) for (const b of bodies) if (claimStallContact(s, b, ms) === 'broken') return ms / 1000
      return Infinity
    }
    expect(R.maxHp).toBe(30)
    expect(breakTime(['player'])).toBeGreaterThanOrEqual(28); expect(breakTime(['player'])).toBeLessThanOrEqual(31)
    for (const crowd of [[1, 2], [1, 2, 3]]) {
      const t = breakTime(crowd)
      expect(t, `crowd ${crowd.length}`).toBeGreaterThanOrEqual(9); expect(t, `crowd ${crowd.length}`).toBeLessThanOrEqual(15)
    }
  })

  it('마모 단계가 HP 비율을 따르고, 부서지면 더 깎이지 않으며 쿨다운 기록을 비운다', () => {
    const s = createStallState()
    expect(stallWearLevel(s)).toBe(0)
    s.hp = 18; expect(stallWearLevel(s)).toBe(1)
    s.hp = 9; expect(stallWearLevel(s)).toBe(2)
    s.hp = 1
    expect(claimStallContact(s, 'a', 0)).toBe('broken')
    expect(s).toMatchObject({ hp: 0, broken: true, brokenAtMs: 0 })
    expect(stallWearLevel(s)).toBe(3)
    expect(s.cooldowns.size).toBe(0)
    expect(claimStallContact(s, 'b', 5000)).toBeNull()
  })

  it('닿음 판정은 사각형 바깥 pad 거리까지', () => {
    const rect = { x: 8.33, z: 0.7, halfX: 1.03, halfZ: 1.2 }
    expect(isNearRect(rect, 7.3 - 0.27, 0.7, 0.272)).toBe(true)
    expect(isNearRect(rect, 7.3 - 0.3, 0.7, 0.272)).toBe(false)
    expect(isNearRect(rect, 8.33, 0.7, 0)).toBe(true)
  })
})

describe('「붕어빵 백열난타」 피해 = 남은 HP의 1/3', () => {
  it('300 → 200 → 133.33, 틱은 정수(0.01 HP)로 나눠 합이 정확히 맞는다', () => {
    expect(barrageThirdCents(300)).toBe(10000)
    expect(barrageThirdCents(200)).toBe(6667)
    for (const total of [10000, 6667, 1, 0, 33333]) {
      let sum = 0
      for (let k = 0; k < 10; k += 1) sum += barrageTickCents(total, 10, k)
      expect(sum).toBe(total)
    }
    expect(barrageTickCents(6667, 10, 10)).toBe(0)
  })

  it('1/3은 혼자서 절대 죽이지 못한다(바닥값 없음: HP 0.01이면 0)', () => {
    for (let cents = 1; cents <= 3000; cents += 1) expect(barrageThirdCents(cents / 100)).toBeLessThan(cents)
    expect(barrageThirdCents(0.01)).toBe(0)
    expect(barrageThirdCents(1)).toBe(33)
    expect(clampBarrageTickHp(5, 3)).toBeCloseTo(2.99)
    expect(clampBarrageTickHp(1, 300)).toBe(1)
  })
})

describe('주인아저씨 상태 기계', () => {
  it('idle → enraged → chase → telegraph → barrage → recover → … → calm → return → seated', () => {
    const v = createVendorState({ x: 8.7, z: 1.2, yaw: -Math.PI / 2 })
    expect(stepVendor(v, { nowMs: 0, dtSec: DT, playerX: 0, playerZ: 0, playerSpeed: 3, playerHp: 300, bounds }).damageCents).toBe(0)
    expect(v.phase).toBe(VENDOR_PHASE.IDLE)
    expect(startVendorRage(v, 0, { x: 9, z: 1.5 })).toBe(true)
    expect(startVendorRage(v, 0)).toBe(false)
    // 로사리는 가만히 서 있다(피하지 않음)
    const r = run(v, { fromMs: 0, seconds: 14, player: { x: 4, z: 0.5, hp: 300 } })
    expect(r.phases.slice(0, 8)).toEqual([
      VENDOR_PHASE.ENRAGED, VENDOR_PHASE.CHASE, VENDOR_PHASE.TELEGRAPH, VENDOR_PHASE.BARRAGE,
      VENDOR_PHASE.RECOVER, VENDOR_PHASE.CHASE, VENDOR_PHASE.TELEGRAPH, VENDOR_PHASE.BARRAGE,
    ])
    expect(r.phases).toContain(VENDOR_PHASE.CALM)
    expect(r.phases[r.phases.length - 1]).toBe(VENDOR_PHASE.SEATED)
    expect(v.barrages).toBe(C.maxBarrages)
    expect([v.x, v.z]).toEqual([9, 1.5])
    expect(r.connects).toBe(2)
  })

  it('로사리보다 빠르게 달린다(이동 속도 × 배율)', () => {
    const v = createVendorState({ x: 0, z: 0, yaw: 0 })
    startVendorRage(v, 0)
    run(v, { fromMs: 0, seconds: C.enrageSec + 0.01, player: { x: 0, z: 30 } })
    expect(v.phase).toBe(VENDOR_PHASE.CHASE)
    const z0 = v.z
    run(v, { fromMs: (C.enrageSec + 0.01) * 1000, seconds: 1, player: { x: 0, z: 30 }, speed: 3 })
    expect(v.z - z0).toBeCloseTo(3 * C.chaseSpeedMultiplier, 1)
    expect(C.chaseSpeedMultiplier).toBe(1.6)
  })

  it('분노가 12초를 넘기면 난타 없이도 진정한다', () => {
    const v = createVendorState({ x: 0, z: 0, yaw: 0 })
    startVendorRage(v, 0)
    // 로사리가 계속 멀리(그보다 빨리) 도망친다
    const r = run(v, { fromMs: 0, seconds: C.rageMaxSec + 0.5, player: (ms) => ({ x: 0, z: 2 + ms / 1000 * 10 }) })
    expect(r.phases).toContain(VENDOR_PHASE.CALM)
    expect(r.phases).not.toContain(VENDOR_PHASE.BARRAGE)
  })
})

describe('난타 피해는 영역 안에서만, 닿으면 확정', () => {
  // 예고 직전 상태를 만든다: 아저씨 (0,0), 로사리 (0, 1.4) → 예고 시작.
  function primed() {
    const v = createVendorState({ x: 0, z: 0, yaw: 0 })
    startVendorRage(v, 0)
    v.phase = VENDOR_PHASE.CHASE; v.phaseStartMs = 0
    stepVendor(v, { nowMs: 1000, dtSec: DT, playerX: 0, playerZ: 1.4, playerSpeed: 3, playerHp: 300, bounds })
    expect(v.phase).toBe(VENDOR_PHASE.TELEGRAPH)
    expect(isPointInBarrageArea(v, 0, 1.4)).toBe(true)
    return v
  }
  const barrageWindow = C.telegraphSec + C.barrageSec + 0.05

  it('영역 안에 서 있으면 정확히 1/3(300 → 100 센트×100)', () => {
    const v = primed()
    const r = run(v, { fromMs: 1000, seconds: barrageWindow, player: { x: 0, z: 1.4, hp: 300 } })
    expect(r.cents).toBe(10000)
    expect(r.connects).toBe(1)
    expect(isVendorAttacking(v)).toBe(false)
  })

  it('닿은 뒤 영역 밖으로 나가도 1/3이 끝까지 다 들어간다', () => {
    const v = primed()
    let left = false
    const r = run(v, {
      fromMs: 1000, seconds: barrageWindow,
      player: (ms, vv) => { if (vv.connected) left = true; return left ? { x: 0, z: 9, hp: 300 } : { x: 0, z: 1.4, hp: 300 } },
    })
    expect(left).toBe(true)
    expect(r.cents).toBe(10000)
  })

  it('예고 동안 영역 밖으로 빠져 끝까지 안 들어오면 피해 0', () => {
    const v = primed()
    const r = run(v, { fromMs: 1000, seconds: barrageWindow, player: { x: 0, z: 1.4 + C.areaRadiusUnits + 0.3, hp: 300 } })
    expect(r.cents).toBe(0)
    expect(r.connects).toBe(0)
    expect(v.phase).toBe(VENDOR_PHASE.RECOVER)
  })

  it('난타 중간에 들어와도 그 순간 HP의 1/3을 남은 틱에 나눠 정확히 넣는다(한 난타에 1/3을 넘지 않음)', () => {
    const v = primed()
    const r = run(v, {
      fromMs: 1000, seconds: barrageWindow,
      player: (ms) => (ms - 1000 > (C.telegraphSec + 0.8) * 1000 ? { x: 0, z: 1.4, hp: 200 } : { x: 0, z: 9, hp: 200 }),
    })
    expect(r.cents).toBe(6667)
    expect(r.connects).toBe(1)
  })

  it('영역은 예고 시작 순간 로사리 자리 중심(반지름 1.2u)이다', () => {
    const v = primed()
    expect([v.areaX, v.areaZ]).toEqual([0, 1.4])
    expect(C.areaRadiusUnits).toBe(1.2)
  })

  // balanceqa 12-05: 곧장 도망치기만 해도 피해지면 안 된다(기본 3u/s). 이동 속도 약 +33% 이상이면 빠져나갈 수 있다.
  for (const [speed, hit] of [[3, true], [4.2, false]]) {
    it(`예고가 뜨는 순간 곧장 반대로 ${speed}u/s로 도망치면 ${hit ? '맞는다' : '빠져나간다'}`, () => {
      const v = primed()
      const t0 = v.phaseStartMs
      const r = run(v, { fromMs: 1000, seconds: barrageWindow, player: (ms) => ({ x: 0, z: 1.4 + speed * (ms - t0) / 1000, hp: 300 }) })
      expect(r.cents).toBe(hit ? 10000 : 0)
    })
  }

  it('예고 도중 정지·레벨업이 걸리면 재개 순간 예고를 처음부터(0.2초) 다시 하고 영역을 로사리 자리로 다시 잡는다', () => {
    const v = primed()
    // 예고 0.1초 진행 후 정지(스텝 없음)
    run(v, { fromMs: 1000, seconds: 0.1, player: { x: 0, z: 1.4, hp: 300 } })
    expect(v.phase).toBe(VENDOR_PHASE.TELEGRAPH)
    // 게임 시간은 정지 동안 흐르지 않는다 → 재개 시각 = 1100ms. 그새 로사리가 (0.8, 1.0)에 있다.
    expect(restartVendorTelegraph(v, 1100, 0.8, 1.0)).toBe(true)
    expect([v.areaX, v.areaZ]).toEqual([0.8, 1.0])
    // 재개 뒤 0.19초까지는 아직 예고(남은 0.1초가 아니라 0.2초 전체)
    run(v, { fromMs: 1100, seconds: 0.18, player: { x: 0.8, z: 1.0, hp: 300 } })
    expect(v.phase).toBe(VENDOR_PHASE.TELEGRAPH)
    const r = run(v, { fromMs: 1100 + 180, seconds: 0.2, player: { x: 0.8, z: 1.0, hp: 300 } })
    expect(v.phase).toBe(VENDOR_PHASE.BARRAGE)
    expect(r.connects).toBe(1)
    // 예고가 아니면 아무것도 안 한다
    expect(restartVendorTelegraph(v, 2000, 5, 5)).toBe(false)
  })

  it('탈출구 빨려 들어가기 시작(반경 0.6u) 판정', () => {
    expect(isPortalSuctionStarted({ active: true, x: 0, z: 12.5 }, 0.3, 12.5)).toBe(true)
    expect(isPortalSuctionStarted({ active: true, x: 0, z: 12.5 }, 0.7, 12.5)).toBe(false)
    expect(isPortalSuctionStarted({ active: false, x: 0, z: 12.5 }, 0, 12.5)).toBe(false)
  })

  it('판이 끝나면 예고·난타·남은 틱을 버리고 앉는다', () => {
    const v = primed()
    run(v, { fromMs: 1000, seconds: C.telegraphSec + 0.3, player: { x: 0, z: 1.4, hp: 300 } })
    expect(v.phase).toBe(VENDOR_PHASE.BARRAGE)
    cancelVendorAttack(v, 5000)
    expect(v.phase).toBe(VENDOR_PHASE.SEATED)
    expect(v.planCents).toBe(0)
    const r = run(v, { fromMs: 5000, seconds: 2, player: { x: 0, z: 1.4, hp: 300 } })
    expect(r.cents).toBe(0)
  })
})
