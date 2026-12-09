// Stage 7 「학교 앞 마을」 붕어빵 노점 + 주인아저씨 규칙 정본 (2026-12-05 Terry, threemini). three.js 없는 순수 모듈.
// 그림·충돌체·연결은 components/VillageBungeoppangStall.jsx, 모델은 components/expansion/bungeoppangStallModel.js.
//
// ① 노점은 부서진다: 좀비나 로사리가 몸으로 부딪칠 때마다 1씩 깎인다(부딪친 몸마다 1초 쿨다운). HP 30.
//    2026-12-05 balanceqa 실측(S7 실제 판 21회): HP 100이면 한 번도 안 부서졌다 — 좀비는 로사리를 쫓다 스치기만 해서 동시에 최대 4마리,
//    한 마리당 1~2만 깎았다. HP 30이면 로사리 혼자 비비면 약 30초, 좀비 무리(동시 2~3마리)면 약 10~15초. 무기·좀비 탄은 피해를 주지 않는다
//    (코드베이스에 '부서지는 소품' 규칙이 따로 없다 — 다른 장애물처럼 무기 사선은 막기만 한다). 보상(골드·XP·점수) 없음, 판 안 재생성 없음.
// ② 부서지면 주인아저씨가 화가 나 로사리에게 달려들어 「붕어빵 백열난타」를 쓴다(아래 BUNGEOPPANG_VENDOR_RAGE — 다시 맞추는 값은 전부 여기).
//    피해 = 난타가 처음 닿는 순간 로사리 남은 HP의 정확히 1/3(0.01 HP 단위 반올림). 방어력·의상·이누콘·잠옷·무적 프레임을 모두 무시한다
//    (useGameStore.applyUnmitigatedPlayerDamage — damagePlayer의 감산 경로를 타지 않는다). 닿는 순간 큰 숫자 하나(1/3 전체)와 빨간 피격 번쩍임
//    (넉백·무적 없음)만 보이고, 그 1/3은 난타 타격들에 정수(0.01 HP)로 나눠
//    합이 정확히 맞고, 닿은 뒤 영역 밖으로 나가도 끝까지 다 들어간다. 난타 한 번에 1/3을 넘지 않는다. 1/3은 혼자서 절대 죽이지 못한다
//    (HP 0.01 = 1센트에서는 반올림으로 0 — 바닥값을 두지 않는다).
// ③ 난타 2번 또는 분노 12초가 지나면 크게 한숨 쉬고 부서진 노점 옆으로 돌아가 주저앉는다(맵 밖으로 나가지 않는다).
// 사람이다: 무기 표적이 아니고 죽지 않는다. 좀비는 그를 무시하고 그도 좀비를 무시한다. 보상 없음.
//
// 노점 여러 개(2026-12-05 Stage 8 「새싹 상점가」 단계 B, threemini): 노점·주인 상태는 노점 id마다 하나(createStallSet),
// 값은 스테이지마다(STALL_STAGE_RULES). 스7은 노점 하나짜리 경우다 — 스7 값·상태 순서는 이 일반화 전과 같다
// (bungeoppangStall.test.js 「스7 그대로」가 일반화 전 코드로 잰 기록과 비교한다).

export const BUNGEOPPANG_STALL_ID = 'exp_s7_bungeoppang_stall'

export const BUNGEOPPANG_STALL_RULES = Object.freeze({
  maxHp: 30,
  contactDamage: 1,
  contactCooldownMs: 1000,
  // 닿음 판정: 콜라이더 사각형에서 이만큼 바깥까지(좀비 몸 반경 ≈0.21~0.3 + 여유). 로사리는 몸 반경 0.192 + 0.08.
  zombieContactPadUnits: 0.36,
  playerContactPadUnits: 0.272,
  // 마모 단계: HP 비율이 이 값 이하로 내려가면 1단계(간판 기울기·김 하나), 2단계(간판 축 늘어짐·차양 처짐·김 없음).
  wearThresholds: Object.freeze([0.66, 0.33]),
})

// Terry 12-05 "빠르게 다가온 다음 … 어지간하면 피하기 힘들게": 로사리보다 확실히 빠르고, 예고는 아주 짧고, 영역은 넓다.
// 영역 = 예고 시작 순간 로사리 자리 중심 반지름 1.2u 원(로사리 몸 중심이 원 안이면 맞는다). 첫 타격까지 0.3초(예고 0.2 + 0.1):
//   기본 속도 3u/s로 곧장 도망쳐도 0.9u라 원 안 → 맞는다. 이동 속도 약 +33%(4u/s) 이상이어야 빠져나간다(4.2u/s → 1.26u, 빗나감).
// 정지·레벨업이 예고 도중에 걸리면 재개 순간 예고를 처음부터 다시(0.2초) 하고 영역도 그때 로사리 자리로 다시 잡는다(restartVendorTelegraph).
export const BUNGEOPPANG_VENDOR_RAGE = Object.freeze({
  enrageSec: 0.6, // 분노 연출(빨간 얼굴·머리 김·주먹 흔들기)
  chaseSpeedMultiplier: 1.6, // × 로사리 현재 이동 속도(balanceqa: 1.35면 도망치는 로사리와 거리를 초당 1u밖에 못 좁혀 12초 안에 난타가 안 났다)
  triggerRangeUnits: 1.5, // 이 거리 안이면 예고 시작
  telegraphSec: 0.2, // 바닥 예고(거의 경고만)
  areaRadiusUnits: 1.2, // 난타 영역: 예고 시작 순간 로사리 자리 중심 원
  hitPadUnits: 0, // 로사리 몸 중심 판정에 더하는 여유(0 = 바닥 원 = 맞는 범위)
  barrageSec: 1.5,
  barrageTicks: 10, // 타격 틱(첫 틱 firstTickSec, 그 뒤 tickIntervalSec마다)
  firstTickSec: 0.1,
  tickIntervalSec: 0.15,
  recoverSec: 0.45, // 난타 뒤 다시 쫓기까지
  maxBarrages: 2,
  rageMaxSec: 12,
  sighSec: 1.4,
  returnSpeedUnits: 1.2,
})

// Stage 8 「새싹 상점가」 주인 있는 노점 4개(기획 Planner/stage8_market_street_plan_20261205.md §5-7, Terry 12-05 "노점 주인은 모두 격노한다").
// HP 28(이것이 유일한 정본 — expansionContent layout.marketStalls에는 HP를 두지 않는다), 나머지 닿음 값은 스7과 같다.
// 2026-12-05 balanceqa 56판: 떨이 손님만 깎기(STALL_STAGE_RULES.stage8.stallDamagers) + HP 52 → 판당 격노 1.66(중앙 2), 둘 동시 0%,
// 넷 모두 0%, 205초 셔터와 겹침 0%, 손님 6마리 중 2마리를 잡으면 노점이 산다(0/43). 45 + 모두 깎기는 판당 3.91·넷 모두 91%였다.
// 2026-12-06 balanceqa 2차(실제 노점·주인 런타임, 회피 봇 56판): 52에서는 판당 격노 0.07 — 손님 6마리가 15초 창의 ~5.7초째부터 밀어서
// 내버려 둔 세일 한 번이 최대 48~51만 깎는다. 46 → 판당 1.52(중앙 2), 둘 동시 0%, 넷 모두 0%, 205초 셔터 뒤 0, 6마리 중 2마리 잡으면 0.
// 48은 세일 한 번 피해와 딱 같아 프레임 타이밍에 따라 뒤집히므로 46.
// 2026-12-09 46 → 28(스8만 — 스3·스6 리어카·스7 노점은 그대로): A2 layout: the crowd reaches the stall later and fewer bodies fit, so 28 keeps
// 'an ignored sale breaks the stall' — measured 1.34 rages/run, 2026-12-09. (배치 A2 + 떨이 손님 문 D60에서 손님이 노점에 늦게 닿고 짧은 옆면에
// 3명만 붙어 세일 15초에 25~31만 깎였다 → 46에서는 616판 격노 0. balanceqa HP 쓸기: 28 → 판당 격노 1.34(예전 배치 1.26~1.30), 노점별 부서짐
// 36% / 33% / 66%, 클리어율 43.8%, 손님 막힘 ≈ 0. 32는 1.11.) 지키는 것은 숫자가 아니라 "내버려 둔 세일은 노점을 부순다"(12-05 f50a8c25).
// 좀비 닿음은 몸 반경으로 잰다(스8만): 스8 몸은 스7보다 크다(밥줄 E113 반경 0.373u > 고정 여유 0.36u) — 고정 여유로는 노점 면에 붙어 민
// 떨이 손님(중심 = 면 + 0.374u)이 한 번도 닿지 않았다. 풀 좀비는 '몸 가장자리가 사각형에서 zombieContactBodySlackUnits 안'이면 닿음
// (로사리와 같은 0.08u 여유), 훑는 상자는 가장 큰 스8 몸(E119 반경 0.579u) + 여유를 덮는 zombieContactScanPadUnits. 특수 적은 그 상자.
// 스7(BUNGEOPPANG_STALL_RULES)은 slack이 없어 예전 고정 0.36u 그대로다.
export const MARKET_STALL_RULES = Object.freeze({ ...BUNGEOPPANG_STALL_RULES, maxHp: 28, zombieContactBodySlackUnits: 0.08, zombieContactScanPadUnits: 0.7 })

// 스테이지별 값. rage(추격 속도·예고·원·틱)는 스7과 같은 객체를 쓴다(Terry: 스8도 같은 값).
//   shutterSec: 이 시각(게임 시계, 정지 제외)에 주인 있는 노점마다 셔터가 내려가고, 셔터 내린 노점은 닿아도 깎이지 않는다
//     (이미 화난 주인은 끝까지 간다). 스8 = 205초 = 마틸다 예고(expansionContent stage8.flashSale.shutterSec와 같은 값).
//   regularMaxBarrages: 이번 판에 그 노점에서 산 적이 있으면(단골) 그 주인의 난타 횟수 상한. null = 단골 규칙 없음.
//   stallDamagers: 노점을 깎는 몸. STALL_DAMAGERS.ALL = 좀비(풀·특수)와 로사리 모두 1씩(스7 — Terry 규칙).
//     STALL_DAMAGERS.SALE_CROWD = 그 노점 세일의 떨이 손님(lib/expansionSpawns.js 'sale_crowd', 풀 슬롯 saleShop = 그 노점 판매처 번호,
//     세일 창 안)만 1씩, 보통 좀비·특수 적·로사리는 0(스8 — balanceqa 12-05 필수 수정, Terry 확인 전).
//     되돌리려면 stage8 줄의 이 값 하나만 ALL로 바꾼다(breakableStallRuntime.js가 이 값만 읽는다).
export const STALL_DAMAGERS = Object.freeze({ ALL: 'all', SALE_CROWD: 'saleCrowd' })
export const STALL_STAGE_RULES = Object.freeze({
  stage7: Object.freeze({ stall: BUNGEOPPANG_STALL_RULES, rage: BUNGEOPPANG_VENDOR_RAGE, shutterSec: null, regularMaxBarrages: null, stallDamagers: STALL_DAMAGERS.ALL }),
  stage8: Object.freeze({ stall: MARKET_STALL_RULES, rage: BUNGEOPPANG_VENDOR_RAGE, shutterSec: 205, regularMaxBarrages: 1, stallDamagers: STALL_DAMAGERS.SALE_CROWD }),
  // 스3 체육관·스6 운동장 붕어빵 리어카(기획 §12, 2026-12-06 levelmini — 자리·상점은 lib/classicCartStalls.js).
  // 스7 규칙을 같은 객체로 공유한다(HP 30, 좀비·로사리 몸 접촉 1/초, 격노 값, 단골 규칙 없음). 다른 점은 205초 덮개 하나:
  // 마틸다 예고(205초)에 리어카 덮개를 내리고 그 뒤로는 깎이지 않는다(새 격노 없음, 상점도 닫힘 — stageShops.getStageShopShutterSec).
  // 2026-12-06 Terry "모든 리어카는 모두 로자리가 닿게": 두 리어카 모두 걷는 땅 안에 있어 로사리 몸도 스7처럼 1/초 깎는다.
  stage3: Object.freeze({ stall: BUNGEOPPANG_STALL_RULES, rage: BUNGEOPPANG_VENDOR_RAGE, shutterSec: 205, regularMaxBarrages: null, stallDamagers: STALL_DAMAGERS.ALL }),
  stage6: Object.freeze({ stall: BUNGEOPPANG_STALL_RULES, rage: BUNGEOPPANG_VENDOR_RAGE, shutterSec: 205, regularMaxBarrages: null, stallDamagers: STALL_DAMAGERS.ALL }),
})
export function getStallStageRules(stageId) { return STALL_STAGE_RULES[stageId] ?? null }

// 탈출구 빨려 들어가기 시작 반경(components/EscapePortal.jsx PORTAL_TRIGGER_RADIUS와 같은 값 — stageRuntimeProbe도 같은 방식으로 따라 쓴다).
export const PORTAL_SUCTION_TRIGGER_UNITS = 0.6
export function isPortalSuctionStarted(portal, x, z) {
  return portal?.active === true && Math.hypot(x - portal.x, z - portal.z) < PORTAL_SUCTION_TRIGGER_UNITS
}

export const VENDOR_PHASE = Object.freeze({
  IDLE: 'idle', ENRAGED: 'enraged', CHASE: 'chase', TELEGRAPH: 'telegraph', BARRAGE: 'barrage', RECOVER: 'recover',
  CALM: 'calm', RETURN: 'return', SEATED: 'seated',
})

// ── 노점 HP ─────────────────────────────────────────────────────────────────────
export function createStallState(rules = BUNGEOPPANG_STALL_RULES) {
  return { hp: rules.maxHp, maxHp: rules.maxHp, broken: false, brokenAtMs: -1, lastHitMs: -Infinity, hits: 0, cooldowns: new Map(), shuttered: false }
}

/**
 * 몸 하나(key: 풀 좀비 index*65536+generation, 특수 적 id, 로사리 'player')가 닿았다. 쿨다운이 지났으면 피해를 넣는다.
 * 반환: 'hit' | 'broken'(이번 타격으로 부서짐) | null(쿨다운 중·이미 부서짐·셔터 내림).
 */
export function claimStallContact(stall, key, nowMs, rules = BUNGEOPPANG_STALL_RULES) {
  if (stall.broken || stall.shuttered) return null
  const last = stall.cooldowns.get(key)
  if (last !== undefined && nowMs - last < rules.contactCooldownMs) return null
  stall.cooldowns.set(key, nowMs)
  stall.hp = Math.max(0, stall.hp - rules.contactDamage)
  stall.hits += 1
  stall.lastHitMs = nowMs
  if (stall.hp > 0) return 'hit'
  stall.broken = true
  stall.brokenAtMs = nowMs
  stall.cooldowns.clear()
  return 'broken'
}

// 쿨다운이 끝난 기록을 버린다(몇 초에 한 번 — 죽은 좀비 키가 쌓이지 않게).
export function pruneStallCooldowns(stall, nowMs, rules = BUNGEOPPANG_STALL_RULES) {
  for (const [key, ms] of stall.cooldowns) if (nowMs - ms >= rules.contactCooldownMs) stall.cooldowns.delete(key)
}

// 0 멀쩡 · 1 간판 기울어짐 · 2 많이 망가짐 · 3 부서짐
export function stallWearLevel(stall, rules = BUNGEOPPANG_STALL_RULES) {
  if (stall.broken) return 3
  const f = stall.hp / stall.maxHp
  if (f <= rules.wearThresholds[1]) return 2
  if (f <= rules.wearThresholds[0]) return 1
  return 0
}

// 사각형(cx, cz, hx, hz)과 점 사이 거리 ≤ pad
export function isNearRect(rect, x, z, pad) {
  const dx = Math.max(0, Math.abs(x - rect.x) - rect.halfX)
  const dz = Math.max(0, Math.abs(z - rect.z) - rect.halfZ)
  return dx * dx + dz * dz <= pad * pad
}

// ── 난타 피해: 남은 HP의 1/3 ─────────────────────────────────────────────────────
// HP는 소수(플로트)다(damagePlayer도 소수를 그대로 둔다). 0.01 HP(센트) 정수로 계산해 틱 합이 정확히 맞게 한다.
export function barrageThirdCents(hp) {
  const cents = Math.round(Math.max(0, Number.isFinite(hp) ? hp : 0) * 100)
  return Math.round(cents / 3) // cents ≥ 1이면 언제나 cents보다 작다 → 혼자서는 죽이지 못한다
}
// total 센트를 n틱에 정수로 나눴을 때 k번째(0부터) 틱 몫. Σ = total.
export function barrageTickCents(total, n, k) {
  if (!(n > 0) || k < 0 || k >= n) return 0
  const base = Math.floor(total / n)
  return base + (k < total - base * n ? 1 : 0)
}

// 한 틱(HP 단위)을 넣기 직전: 다른 피해(좀비)로 HP가 그새 줄었어도 난타 틱 자체가 마지막 0.01 HP를 넘겨 죽이지는 않는다.
// 계획대로라면(1/3) 이 자르기는 일어나지 않는다.
export function clampBarrageTickHp(amountHp, currentHp) {
  if (!(amountHp > 0) || !(currentHp > 0)) return 0
  return Math.min(amountHp, Math.max(0, Math.round((currentHp - 0.01) * 100) / 100))
}

// ── 주인아저씨 상태 기계 ─────────────────────────────────────────────────────────
export function createVendorState(home = { x: 0, z: 0, yaw: 0 }) {
  return {
    phase: VENDOR_PHASE.IDLE, phaseStartMs: 0, rageStartMs: -1,
    x: home.x, z: home.z, yaw: home.yaw, homeX: home.x, homeZ: home.z, homeYaw: home.yaw,
    seatX: home.x, seatZ: home.z, moving: false, speed: 0,
    dirX: 0, dirZ: 1, areaX: 0, areaZ: 0, barrages: 0,
    nextTick: 0, connected: false, planCents: 0, planTicks: 0, planIndex: 0, deliveredCents: 0,
    maxBarrages: null, // null = cfg.maxBarrages(스7). 단골이면 startVendorRage가 1로 둔다.
    steerSide: 0, steerUntilMs: 0, // 추격 장애물 돌기: 고른 쪽(+1/−1, 0 = 곧게)과 유지 끝 시각(chaseMove)
  }
}

export function createVendorEvents() {
  return { damageCents: 0, connectedCents: 0, enraged: false, telegraphStarted: false, barrageStarted: false, connected: false, tick: false, barrageEnded: false, calmed: false, seated: false }
}
function clearEvents(ev) {
  ev.damageCents = 0; ev.connectedCents = 0; ev.enraged = false; ev.telegraphStarted = false; ev.barrageStarted = false; ev.connected = false
  ev.tick = false; ev.barrageEnded = false; ev.calmed = false; ev.seated = false
}

function enter(v, phase, nowMs) { v.phase = phase; v.phaseStartMs = nowMs }

// 노점이 부서진 순간. seat = 한숨 뒤 주저앉을 자리(부서진 노점 옆). maxBarrages = 이 분노의 난타 상한(단골 1, 없으면 cfg 값).
export function startVendorRage(v, nowMs, seat = null, { maxBarrages = null } = {}) {
  if (v.phase !== VENDOR_PHASE.IDLE) return false
  enter(v, VENDOR_PHASE.ENRAGED, nowMs)
  v.rageStartMs = nowMs
  v.maxBarrages = maxBarrages
  if (seat) { v.seatX = seat.x; v.seatZ = seat.z }
  return true
}

export function isPointInBarrageArea(v, x, z, cfg = BUNGEOPPANG_VENDOR_RAGE) {
  const r = cfg.areaRadiusUnits + (cfg.hitPadUnits ?? 0)
  const dx = x - v.areaX; const dz = z - v.areaZ
  return dx * dx + dz * dz <= r * r
}

// 지금 이 상태가 '판이 끝나면 정리할 것'(예고·난타 중 표식/탄)이 있는가.
export function isVendorAttacking(v) { return v.phase === VENDOR_PHASE.TELEGRAPH || v.phase === VENDOR_PHASE.BARRAGE }

// 정지·레벨업에서 게임으로 돌아온 순간 부른다: 예고 중이었으면 예고를 처음부터(0.2초) 다시 하고 영역을 지금 로사리 자리로 다시 잡는다.
// 폰에서 엄지가 스틱에 돌아오기 전에 남은 예고가 끝나 버리지 않게(balanceqa 12-05). 반환: 다시 시작했으면 true.
export function restartVendorTelegraph(v, nowMs, playerX, playerZ) {
  if (v.phase !== VENDOR_PHASE.TELEGRAPH) return false
  v.phaseStartMs = nowMs
  const dx = playerX - v.x; const dz = playerZ - v.z; const d = Math.hypot(dx, dz)
  if (d > 1e-6) { v.dirX = dx / d; v.dirZ = dz / d; v.yaw = Math.atan2(dx, dz) }
  v.areaX = playerX; v.areaZ = playerZ
  return true
}

// 판이 끝나거나(게임오버·클리어) 스테이지가 바뀌면 부른다: 진행 중인 예고·난타·남은 틱을 버리고 제자리에 멈춘다.
export function cancelVendorAttack(v, nowMs) {
  v.connected = false; v.planCents = 0; v.planTicks = 0; v.planIndex = 0; v.nextTick = 0; v.deliveredCents = 0
  v.moving = false; v.speed = 0
  if (v.phase === VENDOR_PHASE.IDLE || v.phase === VENDOR_PHASE.SEATED) return
  enter(v, VENDOR_PHASE.SEATED, nowMs)
  v.x = v.seatX; v.z = v.seatZ
}

/**
 * 한 고정 스텝. ctx: { nowMs, dtSec, playerX, playerZ, playerSpeed, playerHp, bounds:{halfX,halfZ}, collides?(x,z)→bool }.
 * 피해는 ev.damageCents(0.01 HP 단위 정수)로 돌려주고, 부르는 쪽이 applyUnmitigatedPlayerDamage로 넣는다.
 */
export function stepVendor(v, ctx, ev = createVendorEvents(), cfg = BUNGEOPPANG_VENDOR_RAGE) {
  clearEvents(ev)
  const { nowMs } = ctx
  const t = (nowMs - v.phaseStartMs) / 1000
  const rageSec = v.rageStartMs >= 0 ? (nowMs - v.rageStartMs) / 1000 : 0
  v.moving = false; v.speed = 0
  switch (v.phase) {
    case VENDOR_PHASE.IDLE:
    case VENDOR_PHASE.SEATED:
      return ev
    case VENDOR_PHASE.ENRAGED:
      faceToward(v, ctx.playerX, ctx.playerZ)
      if (t >= cfg.enrageSec) { enter(v, VENDOR_PHASE.CHASE, nowMs); ev.enraged = true }
      return ev
    case VENDOR_PHASE.RECOVER:
      faceToward(v, ctx.playerX, ctx.playerZ)
      if (t >= cfg.recoverSec) enter(v, VENDOR_PHASE.CHASE, nowMs)
      return ev
    case VENDOR_PHASE.CHASE: {
      if (rageSec >= cfg.rageMaxSec) { enter(v, VENDOR_PHASE.CALM, nowMs); ev.calmed = true; return ev }
      const dx = ctx.playerX - v.x; const dz = ctx.playerZ - v.z
      const d = Math.hypot(dx, dz)
      if (d <= cfg.triggerRangeUnits) {
        faceToward(v, ctx.playerX, ctx.playerZ)
        v.dirX = d > 1e-6 ? dx / d : Math.sin(v.yaw); v.dirZ = d > 1e-6 ? dz / d : Math.cos(v.yaw)
        v.areaX = ctx.playerX; v.areaZ = ctx.playerZ
        enter(v, VENDOR_PHASE.TELEGRAPH, nowMs); ev.telegraphStarted = true
        return ev
      }
      const speed = Math.max(0.5, (ctx.playerSpeed > 0 ? ctx.playerSpeed : 3) * cfg.chaseSpeedMultiplier)
      const step = Math.min(d - cfg.triggerRangeUnits * 0.6, speed * ctx.dtSec)
      chaseMove(v, dx / d, dz / d, step, ctx, nowMs)
      faceToward(v, ctx.playerX, ctx.playerZ)
      v.moving = true; v.speed = speed
      return ev
    }
    case VENDOR_PHASE.TELEGRAPH:
      if (t >= cfg.telegraphSec) {
        enter(v, VENDOR_PHASE.BARRAGE, nowMs); ev.barrageStarted = true
        v.nextTick = 0; v.connected = false; v.planCents = 0; v.planTicks = 0; v.planIndex = 0; v.deliveredCents = 0
        return stepBarrage(v, ctx, ev, cfg, 0)
      }
      return ev
    case VENDOR_PHASE.BARRAGE:
      return stepBarrage(v, ctx, ev, cfg, t)
    case VENDOR_PHASE.CALM:
      if (t >= cfg.sighSec) enter(v, VENDOR_PHASE.RETURN, nowMs)
      return ev
    case VENDOR_PHASE.RETURN: {
      const dx = v.seatX - v.x; const dz = v.seatZ - v.z
      const d = Math.hypot(dx, dz)
      const step = cfg.returnSpeedUnits * ctx.dtSec
      if (d <= step || d < 1e-4) {
        v.x = v.seatX; v.z = v.seatZ; v.yaw = v.homeYaw
        enter(v, VENDOR_PHASE.SEATED, nowMs); ev.seated = true
        return ev
      }
      // 돌아가는 길은 장애물·경계를 보지 않고 앉는 자리로 곧게 간다 — 막혀 서는 일이 없다(2026-12-06 결함 1 점검: 추격만 막혔다).
      v.x += dx / d * step; v.z += dz / d * step
      v.yaw = Math.atan2(dx, dz); v.moving = true; v.speed = cfg.returnSpeedUnits
      return ev
    }
    default:
      return ev
  }
}

function stepBarrage(v, ctx, ev, cfg, t) {
  const n = cfg.barrageTicks
  while (v.nextTick < n && t >= cfg.firstTickSec + v.nextTick * cfg.tickIntervalSec) {
    ev.tick = true
    if (!v.connected && isPointInBarrageArea(v, ctx.playerX, ctx.playerZ, cfg)) {
      // 첫 접촉 = 확정. 이 순간 HP로 1/3을 정하고 남은 틱에 나눈다.
      v.connected = true; ev.connected = true
      v.planCents = barrageThirdCents(ctx.playerHp)
      v.planTicks = n - v.nextTick
      v.planIndex = 0
      ev.connectedCents = v.planCents
    }
    if (v.connected && v.planIndex < v.planTicks) {
      const c = barrageTickCents(v.planCents, v.planTicks, v.planIndex)
      v.planIndex += 1
      v.deliveredCents += c
      ev.damageCents += c
    }
    v.nextTick += 1
  }
  if (v.nextTick >= n && t >= cfg.barrageSec) {
    v.barrages += 1
    ev.barrageEnded = true
    const rageSec = (ctx.nowMs - v.rageStartMs) / 1000
    if (v.barrages >= (v.maxBarrages ?? cfg.maxBarrages) || rageSec >= cfg.rageMaxSec) { enter(v, VENDOR_PHASE.CALM, ctx.nowMs); ev.calmed = true }
    else enter(v, VENDOR_PHASE.RECOVER, ctx.nowMs)
  }
  return ev
}

function faceToward(v, x, z) {
  const dx = x - v.x; const dz = z - v.z
  if (dx * dx + dz * dz > 1e-8) v.yaw = Math.atan2(dx, dz)
}

// 축별로 미끄러지며 움직인다(장애물이면 그 축만 막힌다). 맵 경계 안으로 자른다.
function moveBy(v, mx, mz, ctx) {
  const hx = (ctx.bounds?.halfX ?? Infinity) - 0.3; const hz = (ctx.bounds?.halfZ ?? Infinity) - 0.3
  const nx = Math.max(-hx, Math.min(hx, v.x + mx))
  if (!ctx.collides || !ctx.collides(nx, v.z)) v.x = nx
  const nz = Math.max(-hz, Math.min(hz, v.z + mz))
  if (!ctx.collides || !ctx.collides(v.x, nz)) v.z = nz
}

// ── 추격 장애물 돌기(2026-12-06 balanceqa 결함 1) ─────────────────────────────────────
// 곧은 추격 + 축별 미끄러짐만으로는 로사리가 소품 바로 뒤(정면)에 있으면 두 축이 다 막혀 그 자리에 선다 — 스3 실측 160판 중
// 3판이 공 수레(−5.5, −11.8)·흩어진 공(3.45, −11.87) 앞에서 3~10초 섰다(로사리와 1.52u, 난타 사거리 1.5u 바로 밖).
// 좀비 장애물 돌기(enemySimulation.js obstacleSteer)와 같은 생각: 곧은 이동의 진척(추격 방향 성분/한 걸음)이 STEER_TRIGGER 아래면
// 고른 쪽(+1/−1)으로 추격 방향을 15°씩 돌려 처음 비어 있는 방향으로 한 걸음 간다(막은 면을 따라 걷다 모서리를 돌면 다시 곧게).
// 고른 쪽은 STEER_COMMIT_MS 동안 유지하고, 그동안은 STEER_RELEASE 이상 나아가야 곧은 추격으로 돌아간다(모서리 떨림 방지).
// 속도·한 걸음 길이는 그대로(돌아갈 때도 같은 속도) — 난타 예고·영역은 손대지 않는다. 막힘이 없으면 예전과 같은 값이다.
// ctx.collides가 없으면(맵 장애물 없음) 진척은 경계에서만 줄고, 돌기는 경계 안 방향만 고른다.
export const VENDOR_STEER = Object.freeze({ triggerProgress: 0.3, releaseProgress: 0.85, commitMs: 700, angleStepRad: Math.PI / 12, maxSteps: 12 })

function chaseMove(v, ux, uz, step, ctx, nowMs) {
  if (!(step > 1e-9)) return
  const x0 = v.x; const z0 = v.z
  const committed = v.steerSide !== 0 && nowMs < v.steerUntilMs
  if (!committed) v.steerSide = 0
  moveBy(v, ux * step, uz * step, ctx)
  const progress = ((v.x - x0) * ux + (v.z - z0) * uz) / step
  if (progress >= (committed ? VENDOR_STEER.releaseProgress : VENDOR_STEER.triggerProgress)) return
  const slidX = v.x; const slidZ = v.z
  let side = v.steerSide
  if (!committed) {
    // 아직 안 골랐다: 덜 돌아도 되는 쪽, 같으면 +1.
    const kp = firstFreeSteer(x0, z0, ux, uz, step, 1, ctx)
    const kn = firstFreeSteer(x0, z0, ux, uz, step, -1, ctx)
    if (kp < 0 && kn < 0) { v.x = slidX; v.z = slidZ; return }
    side = kn < 0 || (kp >= 0 && kp <= kn) ? 1 : -1
  }
  for (const s of [side, -side]) {
    const k = firstFreeSteer(x0, z0, ux, uz, step, s, ctx)
    if (k < 0) continue
    const a = s * k * VENDOR_STEER.angleStepRad
    const c = Math.cos(a); const sn = Math.sin(a)
    v.x = x0 + (ux * c - uz * sn) * step
    v.z = z0 + (ux * sn + uz * c) * step
    v.steerSide = s
    v.steerUntilMs = nowMs + VENDOR_STEER.commitMs
    return
  }
  v.x = slidX; v.z = slidZ
}

// 추격 방향을 side 쪽으로 k × 15° 돌린 한 걸음이 경계 안이고 장애물에 안 닿는 가장 작은 k(1..maxSteps), 없으면 −1.
function firstFreeSteer(x0, z0, ux, uz, step, side, ctx) {
  const hx = (ctx.bounds?.halfX ?? Infinity) - 0.3; const hz = (ctx.bounds?.halfZ ?? Infinity) - 0.3
  for (let k = 1; k <= VENDOR_STEER.maxSteps; k += 1) {
    const a = side * k * VENDOR_STEER.angleStepRad
    const c = Math.cos(a); const sn = Math.sin(a)
    const nx = x0 + (ux * c - uz * sn) * step
    const nz = z0 + (ux * sn + uz * c) * step
    if (Math.abs(nx) > hx || Math.abs(nz) > hz) continue
    if (ctx.collides && ctx.collides(nx, nz)) continue
    return k
  }
  return -1
}

// ── 노점 여러 개(노점 id마다 노점·주인 상태) ───────────────────────────────────────
// defs: [{ id, home: { x, z, yaw }, seat: { x, z } | null }]. 스7 = 노점 하나. 프레임 경로에서 객체를 만들지 않는다(scratch ctx 하나).
export function createStallSet(stageId, defs) {
  const rules = getStallStageRules(stageId) ?? STALL_STAGE_RULES.stage7
  const entries = defs.map((d, index) => ({
    id: d.id, index, stall: createStallState(rules.stall), vendor: createVendorState(d.home), ev: createVendorEvents(),
    seat: d.seat ?? null, regular: false, applyHp: 0, contact: null,
  }))
  return {
    stageId, rules, entries, byId: new Map(entries.map((e) => [e.id, e])), shuttered: false,
    ctx: { nowMs: 0, dtSec: 0, playerX: 0, playerZ: 0, playerSpeed: 3, playerHp: 0, bounds: null, collides: null },
  }
}

// 노점이 부서진 순간 주인을 화나게 한다(주인 있는 노점은 빠짐없이 — 상한 없음). regular = 이번 판에 이 노점에서 산 적 있음.
export function breakStallVendor(set, entry, nowMs, { regular = false } = {}) {
  entry.regular = regular === true
  const max = entry.regular && set.rules.regularMaxBarrages != null ? set.rules.regularMaxBarrages : null
  return startVendorRage(entry.vendor, nowMs, entry.seat, { maxBarrages: max })
}

export function isStallShutterTime(set, elapsedMs) {
  return set.rules.shutterSec != null && elapsedMs >= set.rules.shutterSec * 1000
}
// 셔터: 아직 서 있는 노점마다 셔터를 내린다(한 번). 부서진 노점은 내릴 것이 없다. 반환: 이번에 셔터를 내린 노점 수.
export function shutterStallSet(set) {
  if (set.shuttered || set.rules.shutterSec == null) return 0
  set.shuttered = true
  let n = 0
  for (const e of set.entries) if (!e.stall.broken) { e.stall.shuttered = true; n += 1 }
  return n
}

// 확정됐지만 아직 들어가지 않은 난타 피해(0.01 HP). 다른 주인의 새 난타는 이것을 뺀 HP의 1/3로 정한다 —
// 두 난타가 겹치면 1/3 → 남은 것의 1/3(합 5/9), 시차와 상관없이 그보다 많아지지 않는다.
export function pendingBarrageCents(set) {
  let c = 0
  for (const e of set.entries) { const v = e.vendor; if (v.connected) c += v.planCents - v.deliveredCents }
  return c
}

/**
 * 주인 전원 한 고정 스텝. ctx = stepVendor와 같은 모양(playerHp = 지금 로사리 HP). 주인마다 entry.ev(사건)와
 * entry.applyHp(이번 스텝에 넣을 HP — 앞 주인의 몫을 뺀 HP로 잘라 혼자서는 죽이지 못함)를 채운다. 부르는 쪽은 entries 순서대로
 * applyHp를 applyUnmitigatedPlayerDamage로 넣는다. 노점 하나(스7)면 예전 한 주인 경로와 같은 값이다.
 */
export function stepStallSetVendors(set, ctx) {
  const sc = set.ctx
  sc.nowMs = ctx.nowMs; sc.dtSec = ctx.dtSec; sc.playerX = ctx.playerX; sc.playerZ = ctx.playerZ; sc.playerSpeed = ctx.playerSpeed
  sc.bounds = ctx.bounds; sc.collides = ctx.collides ?? null
  let hp = ctx.playerHp
  for (const e of set.entries) {
    const pending = pendingBarrageCents(set)
    sc.playerHp = pending > 0 ? hp - pending / 100 : hp
    stepVendor(e.vendor, sc, e.ev, set.rules.rage)
    e.applyHp = e.ev.damageCents > 0 ? clampBarrageTickHp(e.ev.damageCents / 100, hp) : 0
    hp -= e.applyHp
  }
}

// 판 끝(게임오버·클리어)·스테이지 전환·탈출구: 모든 주인의 예고·난타·남은 틱을 버린다.
export function cancelStallSetAttacks(set, nowMs) { for (const e of set.entries) cancelVendorAttack(e.vendor, nowMs) }
// 정지·레벨업에서 돌아온 순간: 예고 중인 주인마다 예고를 처음부터 다시(영역 = 지금 로사리 자리).
export function restartStallSetTelegraphs(set, nowMs, playerX, playerZ) {
  let n = 0
  for (const e of set.entries) if (restartVendorTelegraph(e.vendor, nowMs, playerX, playerZ)) n += 1
  return n
}
export function isAnyStallVendorAttacking(set) { for (const e of set.entries) if (isVendorAttacking(e.vendor)) return true; return false }
// 화가 난 주인(분노 ~ 난타 사이클)이 있는가 — 상점 버튼을 감출 때 쓸 수 있다(기획 §14 단계 B 받아들임 4).
export function isAnyStallVendorRaging(set) {
  for (const e of set.entries) {
    const p = e.vendor.phase
    if (p === VENDOR_PHASE.ENRAGED || p === VENDOR_PHASE.CHASE || p === VENDOR_PHASE.TELEGRAPH || p === VENDOR_PHASE.BARRAGE || p === VENDOR_PHASE.RECOVER) return true
  }
  return false
}
