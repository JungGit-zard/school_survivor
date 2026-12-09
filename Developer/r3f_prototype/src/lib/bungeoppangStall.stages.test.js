// 노점 여러 개 + 스테이지별 값(2026-12-05 Stage 8 「새싹 상점가」 단계 B, threemini). 규칙 lib/bungeoppangStall.js.
// ① 스7은 그대로: 상수와 상태 순서를 일반화 전 코드(트렁크 3320191f의 bungeoppangStall.js)로 잰 기록과 비교한다.
// ② 스8: 노점 4개 HP 따로, 동시 격노(상한 없음), 겹친 난타 합 5/9, 205초 셔터, 단골 난타 1번, 정리.
import { describe, expect, it } from 'vitest'
import {
  BUNGEOPPANG_STALL_ID, BUNGEOPPANG_STALL_RULES, BUNGEOPPANG_VENDOR_RAGE, MARKET_STALL_RULES, PORTAL_SUCTION_TRIGGER_UNITS, STALL_DAMAGERS, STALL_STAGE_RULES,
  VENDOR_PHASE, breakStallVendor, cancelStallSetAttacks, claimStallContact, clampBarrageTickHp, createStallSet, createVendorEvents,
  createVendorState, getStallStageRules, isAnyStallVendorAttacking, isAnyStallVendorRaging, isStallShutterTime, pendingBarrageCents,
  restartStallSetTelegraphs, shutterStallSet, startVendorRage, stallWearLevel, stepStallSetVendors, stepVendor,
} from './bungeoppangStall.js'
import { EXPANSION_STAGES } from './expansionContent.js'

const DT = 1 / 60
const bounds = { halfX: 9.36, halfZ: 18 }

// 일반화 전 코드로 잰 스7 주인 기록(아래 goldenRun과 같은 시나리오): [스텝, 단계, 틱 피해 센트, 첫 접촉 센트, x, z]
const S7_GOLDEN_TRACE = [
  [35,"chase",0,0,8.7,1.2],
  [58,"telegraph",0,0,6.9455,1.2984],
  [70,"barrage",0,0,6.9455,1.2984],
  [76,"barrage",1000,10000,6.9455,1.2984],
  [85,"barrage",1000,0,6.9455,1.2984],
  [94,"barrage",1000,0,6.9455,1.2984],
  [103,"barrage",1000,0,6.9455,1.2984],
  [112,"barrage",1000,0,6.9455,1.2984],
  [121,"barrage",1000,0,6.9455,1.2984],
  [130,"barrage",1000,0,6.9455,1.2984],
  [139,"barrage",1000,0,6.9455,1.2984],
  [148,"barrage",1000,0,6.9455,1.2984],
  [158,"barrage",1000,0,6.9455,1.2984],
  [161,"recover",0,0,6.9455,1.2984],
  [189,"chase",0,0,6.9455,1.2984],
  [227,"telegraph",0,0,4.2134,0.1686],
  [240,"barrage",0,0,4.2134,0.1686],
  [246,"barrage",667,6667,4.2134,0.1686],
  [255,"barrage",667,0,4.2134,0.1686],
  [264,"barrage",667,0,4.2134,0.1686],
  [273,"barrage",667,0,4.2134,0.1686],
  [282,"barrage",667,0,4.2134,0.1686],
  [291,"barrage",667,0,4.2134,0.1686],
  [300,"barrage",667,0,4.2134,0.1686],
  [309,"barrage",666,0,4.2134,0.1686],
  [318,"barrage",666,0,4.2134,0.1686],
  [327,"barrage",666,0,4.2134,0.1686],
  [330,"calm",0,0,4.2134,0.1686],
  [414,"return",0,0,4.2134,0.1686],
  [663,"seated",0,0,9,1.5]
]
const S7_GOLDEN_FINAL_HP = 133.33

// 로사리가 (4, 0.5) 둘레를 천천히 도는 동안 아저씨가 분노 → 난타 2번 → 앉기. viaSet = 노점 묶음 경로(스7 런타임이 쓰는 길).
function goldenRun(viaSet) {
  const home = { x: 8.7, z: 1.2, yaw: -Math.PI / 2 }; const seat = { x: 9, z: 1.5 }
  const set = createStallSet('stage7', [{ id: BUNGEOPPANG_STALL_ID, home, seat }])
  const e = set.entries[0]
  const v = viaSet ? e.vendor : createVendorState(home)
  const ev = viaSet ? e.ev : createVendorEvents()
  if (viaSet) breakStallVendor(set, e, 0); else startVendorRage(v, 0, seat)
  let ms = 0; let hp = 300; let last = v.phase
  const trace = []
  for (let i = 0; i < 900; i += 1) {
    ms += DT * 1000
    const px = 4 + Math.sin(ms / 700) * 1.5; const pz = 0.5 + Math.cos(ms / 900) * 1.5
    let applied
    if (viaSet) { stepStallSetVendors(set, { nowMs: ms, dtSec: DT, playerX: px, playerZ: pz, playerSpeed: 3, playerHp: hp, bounds: { halfX: 9.36, halfZ: 16 } }); applied = e.applyHp } else {
      stepVendor(v, { nowMs: ms, dtSec: DT, playerX: px, playerZ: pz, playerSpeed: 3, playerHp: hp, bounds: { halfX: 9.36, halfZ: 16 } }, ev)
      applied = ev.damageCents ? clampBarrageTickHp(ev.damageCents / 100, hp) : 0
    }
    if (applied) hp = Math.round((hp - applied) * 100) / 100
    if (v.phase !== last || ev.damageCents || ev.connected) { trace.push([i, v.phase, ev.damageCents, ev.connectedCents, Math.round(v.x * 1e4) / 1e4, Math.round(v.z * 1e4) / 1e4]); last = v.phase }
  }
  return { hp, trace }
}

describe('스7 그대로(일반화 전과 같은 값·같은 순서)', () => {
  it('상수가 일반화 전 값과 같다', () => {
    expect(BUNGEOPPANG_STALL_ID).toBe('exp_s7_bungeoppang_stall')
    expect(BUNGEOPPANG_STALL_RULES).toEqual({ maxHp: 30, contactDamage: 1, contactCooldownMs: 1000, zombieContactPadUnits: 0.36, playerContactPadUnits: 0.272, wearThresholds: [0.66, 0.33] })
    expect(BUNGEOPPANG_VENDOR_RAGE).toEqual({
      enrageSec: 0.6, chaseSpeedMultiplier: 1.6, triggerRangeUnits: 1.5, telegraphSec: 0.2, areaRadiusUnits: 1.2, hitPadUnits: 0, barrageSec: 1.5,
      barrageTicks: 10, firstTickSec: 0.1, tickIntervalSec: 0.15, recoverSec: 0.45, maxBarrages: 2, rageMaxSec: 12, sighSec: 1.4, returnSpeedUnits: 1.2,
    })
    expect(PORTAL_SUCTION_TRIGGER_UNITS).toBe(0.6)
    expect(getStallStageRules('stage7')).toMatchObject({ stall: BUNGEOPPANG_STALL_RULES, rage: BUNGEOPPANG_VENDOR_RAGE, shutterSec: null, regularMaxBarrages: null })
  })

  it('주인 상태 순서·피해·자리가 일반화 전 기록과 같다(한 주인 직접 경로와 노점 묶음 경로 둘 다)', () => {
    for (const viaSet of [false, true]) {
      const r = goldenRun(viaSet)
      expect(r.trace, viaSet ? 'set' : 'direct').toEqual(S7_GOLDEN_TRACE)
      expect(r.hp).toBe(S7_GOLDEN_FINAL_HP)
    }
  })

  it('스7 노점은 셔터가 없고(시각이 지나도 깎인다) 단골 규칙도 없다(난타 2번)', () => {
    const set = createStallSet('stage7', [{ id: BUNGEOPPANG_STALL_ID, home: { x: 0, z: 0, yaw: 0 } }])
    expect(isStallShutterTime(set, 10 * 60 * 1000)).toBe(false)
    expect(shutterStallSet(set)).toBe(0)
    expect(claimStallContact(set.entries[0].stall, 'a', 300000)).toBe('hit')
    breakStallVendor(set, set.entries[0], 0, { regular: true })
    expect(set.entries[0].vendor.maxBarrages).toBeNull()
  })
})

// ── 스8 ──
const S8 = EXPANSION_STAGES.stage8
const S8_STALLS = S8.layout.marketStalls.filter((s) => s.hasVendor)
function s8Set() {
  return createStallSet('stage8', S8_STALLS.map((s) => ({ id: s.obstacleId, home: { x: s.vendorUnits[0], z: s.vendorUnits[1], yaw: s.vendorUnits[0] < 0 ? Math.PI / 2 : -Math.PI / 2 }, seat: { x: s.vendorUnits[0], z: s.vendorUnits[1] + 0.6 } })))
}
// 묶음을 고정 스텝으로 돌린다. hpRef.hp는 매 스텝 applyHp만큼 줄어든다(스토어와 같은 순서). player(ms) → { x, z }.
function runSet(set, { fromMs, seconds, player, hpRef, speed = 3 }) {
  let ms = fromMs; const connects = []; const phases = set.entries.map((e) => [e.vendor.phase])
  for (let i = 0; i < Math.round(seconds / DT); i += 1) {
    ms += DT * 1000
    const p = typeof player === 'function' ? player(ms) : player
    stepStallSetVendors(set, { nowMs: ms, dtSec: DT, playerX: p.x, playerZ: p.z, playerSpeed: speed, playerHp: hpRef.hp, bounds })
    for (const e of set.entries) {
      if (e.ev.connected) connects.push({ id: e.id, cents: e.ev.connectedCents, ms })
      hpRef.hp -= e.applyHp
      const ph = phases[e.index]; if (ph[ph.length - 1] !== e.vendor.phase) ph.push(e.vendor.phase)
    }
  }
  return { ms, connects, phases }
}
// 주인을 로사리 옆(1.4u)에 두고 곧장 예고로 들어가게 만든다.
function primeNear(e, px, pz, nowMs) {
  const v = e.vendor
  v.x = px; v.z = pz - 1.4; v.phase = VENDOR_PHASE.CHASE; v.phaseStartMs = nowMs; v.rageStartMs = nowMs
}

describe('스8 값', () => {
  // 좀비 닿음만 몸 반경으로 잰다(스8 몸이 커서 — 밥줄 E113 반경 0.373u > 스7 고정 여유 0.36u, 고정 여유로는 노점에 붙은 몸이 닿지 않았다).
  it('HP 28(2026-12-09 — A2 layout: the crowd reaches the stall later and fewer bodies fit, so 28 keeps "an ignored sale breaks the stall" — measured 1.34 rages/run), 떨이 손님만 깎음, 좀비 닿음은 몸 반경 + 0.08u, 나머지 닿음 값·추격·예고·원·틱은 스7과 같다, 셔터 205초(마틸다 예고와 같은 시각), 단골 1번', () => {
    const r = getStallStageRules('stage8')
    expect(r.stall).toBe(MARKET_STALL_RULES)
    expect(MARKET_STALL_RULES).toEqual({ ...BUNGEOPPANG_STALL_RULES, maxHp: 28, zombieContactBodySlackUnits: 0.08, zombieContactScanPadUnits: 0.7 })
    expect(BUNGEOPPANG_STALL_RULES.zombieContactBodySlackUnits).toBeUndefined() // 스7은 고정 0.36u 그대로
    expect(r.rage).toBe(BUNGEOPPANG_VENDOR_RAGE)
    expect(r.shutterSec).toBe(205)
    expect(r.regularMaxBarrages).toBe(1)
    // 데이터와 같은 값(expansionContent stage8)
    expect(S8.flashSale.shutterSec).toBe(r.shutterSec)
    expect(S8.matildaWarningSec).toBe(r.shutterSec)
    for (const s of S8_STALLS) expect(s, s.obstacleId).not.toHaveProperty('maxHp') // HP 정본은 MARKET_STALL_RULES 하나
    expect(r.stallDamagers).toBe(STALL_DAMAGERS.SALE_CROWD)
    expect(STALL_STAGE_RULES.stage7.stallDamagers).toBe(STALL_DAMAGERS.ALL)
    expect(STALL_STAGE_RULES.stage9).toBeUndefined()
  })
})

describe('스8 노점 4개', () => {
  it('노점마다 HP가 따로 깎이고(몸마다 1초 쿨다운도 노점마다) 하나가 부서져도 나머지는 그대로다', () => {
    const set = s8Set()
    expect(set.entries.map((e) => e.id)).toEqual(['exp_s8_stall_wa3', 'exp_s8_stall_ea1', 'exp_s8_stall_wb1', 'exp_s8_stall_eb1'])
    const [a, b, c, d] = set.entries
    for (const e of set.entries) expect(e.stall.hp).toBe(28)
    // 같은 몸(좀비 키 7)이 두 노점에 동시에 닿으면 둘 다 깎인다(쿨다운은 노점마다)
    expect(claimStallContact(a.stall, 7, 0, set.rules.stall)).toBe('hit')
    expect(claimStallContact(b.stall, 7, 0, set.rules.stall)).toBe('hit')
    expect(claimStallContact(a.stall, 7, 500, set.rules.stall)).toBeNull()
    for (let k = 1; k <= 27; k += 1) claimStallContact(a.stall, 'z' + k, 1000, set.rules.stall)
    expect(a.stall).toMatchObject({ hp: 0, broken: true })
    expect([b.stall.hp, c.stall.hp, d.stall.hp]).toEqual([27, 28, 28])
    expect(stallWearLevel(a.stall, set.rules.stall)).toBe(3)
    expect(stallWearLevel(b.stall, set.rules.stall)).toBe(0)
    // 마모 단계는 HP 비율(28 기준): 18 → 1단계(≤ 0.66), 9 → 2단계(≤ 0.33)
    b.stall.hp = 18; expect(stallWearLevel(b.stall, set.rules.stall)).toBe(1)
    b.stall.hp = 9; expect(stallWearLevel(b.stall, set.rules.stall)).toBe(2)
  })

  it('떨이 손님 6마리를 그냥 두면 5번째 접촉(1초마다 6, 28 / 6 = 4.7)에서 부서진다(기획 §5-7: 세일 창 안 — 2026-12-09 HP 28)', () => {
    const set = s8Set(); const e = set.entries[1]
    let brokeAt = -1
    for (let s = 0; s < 20 && brokeAt < 0; s += 1) for (let k = 0; k < 6; k += 1) if (claimStallContact(e.stall, k, s * 1000, set.rules.stall) === 'broken') { brokeAt = s; break }
    expect(brokeAt).toBe(4)
  })

  it('네 노점이 한꺼번에 부서지면 네 주인이 모두 화낸다(상한 없음)', () => {
    const set = s8Set()
    for (const e of set.entries) expect(breakStallVendor(set, e, 1000)).toBe(true)
    expect(set.entries.every((e) => e.vendor.phase === VENDOR_PHASE.ENRAGED)).toBe(true)
    // 로사리는 가운데 통로에 가만히 서 있다 → 네 주인이 각자 쫓아와 각자 예고·난타한다
    const hpRef = { hp: 300 }
    const r = runSet(set, { fromMs: 1000, seconds: 14, player: { x: 0, z: 0 }, hpRef })
    for (const e of set.entries) {
      expect(r.phases[e.index].slice(0, 4), e.id).toEqual([VENDOR_PHASE.ENRAGED, VENDOR_PHASE.CHASE, VENDOR_PHASE.TELEGRAPH, VENDOR_PHASE.BARRAGE])
      expect(e.vendor.barrages, e.id).toBe(2)
    }
    expect(r.connects).toHaveLength(8)
    expect(isAnyStallVendorRaging(set)).toBe(false)
    // 난타 8번: 매번 그 순간 남은(확정분을 뺀) HP의 1/3 → 300 × (2/3)^8 ≈ 11.71, 0이 되지 않는다
    expect(hpRef.hp).toBeGreaterThan(0)
    expect(hpRef.hp).toBeCloseTo(300 * (2 / 3) ** 8, 0)
  })
})

describe('겹친 난타 = 각자 처음 닿는 순간의 1/3(합 5/9)', () => {
  it('같은 프레임에 둘이 닿으면 300 → 200 → 133.33', () => {
    const set = s8Set(); const [a, b] = set.entries
    for (const e of [a, b]) { breakStallVendor(set, e, 0); primeNear(e, 0, 0, 0) }
    const hpRef = { hp: 300 }
    const r = runSet(set, { fromMs: 0, seconds: BUNGEOPPANG_VENDOR_RAGE.telegraphSec + BUNGEOPPANG_VENDOR_RAGE.barrageSec + 0.1, player: { x: 0, z: 0 }, hpRef })
    expect(r.connects.map((c) => c.cents)).toEqual([10000, 6667])
    expect(r.connects[0].ms).toBe(r.connects[1].ms)
    expect(hpRef.hp).toBeCloseTo(133.33, 6)
  })

  // 첫째는 단골(난타 1번)로 둬서 측정 구간 안에 둘째 난타가 겹치지 않게 한다. 첫째의 틱은 0.3~1.65초.
  for (const lagSec of [0.35, 0.8, 1.3]) {
    it(`둘째가 ${lagSec}초 늦게 닿아도(첫째 난타 도중) 합은 5/9 — 그 이상은 없다`, () => {
      const set = s8Set(); const [a, b] = set.entries
      breakStallVendor(set, a, 0, { regular: true }); primeNear(a, 0, 0, 0)
      breakStallVendor(set, b, 0)
      const hpRef = { hp: 300 }
      runSet(set, { fromMs: 0, seconds: lagSec, player: { x: 0, z: 0 }, hpRef })
      expect(pendingBarrageCents(set)).toBeGreaterThan(0)
      primeNear(b, 0, 0, lagSec * 1000)
      const r = runSet(set, { fromMs: lagSec * 1000, seconds: 1.8, player: { x: 0, z: 0 }, hpRef })
      expect(r.connects.map((c) => c.cents)).toEqual([6667])
      expect(hpRef.hp).toBeCloseTo(133.33, 6)
    })
  }

  it('겹쳐도 난타만으로는 죽지 않는다(HP 1 → 0.67 → 0.45)', () => {
    const set = s8Set(); const [a, b] = set.entries
    for (const e of [a, b]) { breakStallVendor(set, e, 0); primeNear(e, 0, 0, 0) }
    const hpRef = { hp: 1 }
    runSet(set, { fromMs: 0, seconds: 2, player: { x: 0, z: 0 }, hpRef })
    expect(hpRef.hp).toBeCloseTo(0.45, 6)
  })
})

describe('205초 셔터', () => {
  it('205초부터 아직 서 있는 노점은 셔터를 내리고 더는 깎이지도 부서지지도 않는다, 이미 화난 주인은 끝까지 간다', () => {
    const set = s8Set(); const [a, b] = set.entries
    expect(isStallShutterTime(set, 204999)).toBe(false)
    expect(isStallShutterTime(set, 205000)).toBe(true)
    // a는 셔터 전에 부서져 주인이 화난 상태
    a.stall.hp = 1; expect(claimStallContact(a.stall, 'x', 200000, set.rules.stall)).toBe('broken')
    breakStallVendor(set, a, 200000)
    b.stall.hp = 1
    expect(shutterStallSet(set)).toBe(3)
    expect(shutterStallSet(set)).toBe(0) // 한 번만
    expect(a.stall.shuttered).toBe(false)
    for (const e of set.entries.slice(1)) {
      expect(e.stall.shuttered).toBe(true)
      for (let k = 0; k < 50; k += 1) expect(claimStallContact(e.stall, k, 206000 + k * 1000, set.rules.stall)).toBeNull()
    }
    expect(b.stall).toMatchObject({ hp: 1, broken: false })
    // 화난 주인은 셔터와 상관없이 계속(난타까지)
    primeNear(a, 0, 0, 205000)
    const hpRef = { hp: 300 }
    const r = runSet(set, { fromMs: 205000, seconds: 2, player: { x: 0, z: 0 }, hpRef })
    expect(r.connects).toHaveLength(1)
  })
})

describe('단골 규칙', () => {
  it('이번 판에 산 노점의 주인은 난타 1번 뒤 진정한다(화내는 것은 그대로), 다른 주인은 2번', () => {
    const set = s8Set(); const [a, b] = set.entries
    breakStallVendor(set, a, 0, { regular: true })
    breakStallVendor(set, b, 0, { regular: false })
    expect([a.vendor.phase, b.vendor.phase]).toEqual([VENDOR_PHASE.ENRAGED, VENDOR_PHASE.ENRAGED])
    expect([a.regular, b.regular]).toEqual([true, false])
    const hpRef = { hp: 300 }
    const r = runSet(set, { fromMs: 0, seconds: 14, player: { x: 0, z: -9 }, hpRef })
    expect(a.vendor.barrages).toBe(1)
    expect(b.vendor.barrages).toBe(2)
    expect(r.phases[a.index]).toContain(VENDOR_PHASE.CALM)
    expect(r.phases[a.index].filter((p) => p === VENDOR_PHASE.BARRAGE)).toHaveLength(1)
    expect(r.connects.filter((c) => c.id === a.id)).toHaveLength(1)
  })
})

describe('정리: 판 끝·정지·스테이지 전환', () => {
  it('판이 끝나면 모든 주인의 예고·난타·남은 틱을 버리고 앉는다(더 들어가지 않음)', () => {
    const set = s8Set()
    for (const e of set.entries) { breakStallVendor(set, e, 0); primeNear(e, 0, 0, 0) }
    const hpRef = { hp: 300 }
    runSet(set, { fromMs: 0, seconds: 0.45, player: { x: 0, z: 0 }, hpRef })
    expect(isAnyStallVendorAttacking(set)).toBe(true)
    expect(pendingBarrageCents(set)).toBeGreaterThan(0)
    cancelStallSetAttacks(set, 500)
    expect(set.entries.every((e) => e.vendor.phase === VENDOR_PHASE.SEATED)).toBe(true)
    expect(pendingBarrageCents(set)).toBe(0)
    const before = hpRef.hp
    runSet(set, { fromMs: 500, seconds: 3, player: { x: 0, z: 0 }, hpRef })
    expect(hpRef.hp).toBe(before)
    expect(set.entries.map((e) => [e.vendor.x, e.vendor.z])).toEqual(set.entries.map((e) => [e.seat.x, e.seat.z]))
  })

  it('정지·레벨업에서 돌아오면 예고 중인 주인마다 예고를 처음부터(영역 = 지금 로사리 자리)', () => {
    const set = s8Set(); const [a, b, c] = set.entries
    for (const e of [a, b]) { breakStallVendor(set, e, 0); primeNear(e, 0, 0, 0) }
    runSet(set, { fromMs: 0, seconds: 0.1, player: { x: 0, z: 0 }, hpRef: { hp: 300 } })
    expect([a.vendor.phase, b.vendor.phase, c.vendor.phase]).toEqual([VENDOR_PHASE.TELEGRAPH, VENDOR_PHASE.TELEGRAPH, VENDOR_PHASE.IDLE])
    expect(restartStallSetTelegraphs(set, 100, 0.5, 0.4)).toBe(2)
    for (const e of [a, b]) expect([e.vendor.areaX, e.vendor.areaZ, e.vendor.phaseStartMs]).toEqual([0.5, 0.4, 100])
  })

  it('스테이지가 바뀌면(새 판) 노점 묶음을 새로 만든다: HP 28, 셔터 없음, 주인 제자리', () => {
    const old = s8Set(); for (const e of old.entries) { e.stall.hp = 3; breakStallVendor(old, e, 0) }
    shutterStallSet(old)
    const fresh = s8Set()
    for (const e of fresh.entries) { expect(e.stall).toMatchObject({ hp: 28, broken: false, shuttered: false }); expect(e.vendor.phase).toBe(VENDOR_PHASE.IDLE) }
    expect(fresh.shuttered).toBe(false)
  })
})
