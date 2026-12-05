// Stage 8 「새싹 상점가」 뻥튀기 기계 「뻥이요!」(위험 요소 H08) — 규칙 정본. Level_Mini 소유. 순수 모듈(three/React/store 없음).
// 데이터: expansionContent.js stage8.popCannon. 런타임: components/MarketPopCannon.jsx(판정 적용·소리·그림).
// 기획: Planner/stage8_market_street_plan_20261205.md §6-2.
//
// 규칙(기획 §6-2 그대로):
//  - 터지는 시각: times(40·100·160·220초, 게임 시계). 예고 warningMs(1.5초)는 그 앞 — 예고 시작 = 터짐 − 1.5초.
//    늦게 들어온 스텝(따라잡기)도 예고를 빼먹지 않는다: 예고는 지금부터 온전히 1.5초, 터짐은 그 뒤(학원 버스 H07과 같은 규칙).
//  - 예고: 할아버지 「뻥이요~」 + 바닥 원(기계 자리 중심 반경 radiusUnits 2.5u = 0.625블록).
//  - 터짐: 원 안 좀비 zombieDamage(40) + zombiePushUnits(1.5u) 밀어냄. 한 번에 피해(처치 판정)를 받는 좀비는 killCapPerPop(6)마리까지,
//    그 뒤로는 밀기만(XP 폭주 방지 — 버스 killCapPerPass와 같은 꼴). 치프·보스는 bossChiefDamage(10), 밀지 않음, 6마리 셈에 넣지 않음.
//  - 로사리: 피해 0(playerDamage), 원 안이면 playerPushUnits(1.0u) 밀려남. 마틸다는 건드리지 않는다(affectsMatilda false).
// 단위: u(1블록 = 4u), 시간 ms(게임 시계, 일시정지 제외).

import { EXPANSION_STAGES } from './expansionContent.js'

export const POP_CANNON_PHASE = Object.freeze({ IDLE: 'idle', WARNING: 'warning' })
export const POP_CANNON_DAMAGE_SOURCE = 'marketPopCannon'
// 몸 판정 여유(좀비·로사리 몸 반경 근사 — 학원 버스 VILLAGE_BUS_BODY_PAD·BOSS_PAD와 같은 값).
export const POP_CANNON_BODY_PAD = 0.3
export const POP_CANNON_BOSS_PAD = 0.9
// 밀려남 시간(거리는 데이터): 좀비 0.3초, 로사리 0.25초.
export const POP_CANNON_ZOMBIE_PUSH_SEC = 0.3
export const POP_CANNON_PLAYER_PUSH_SEC = 0.25

export function getPopCannonConfig(stageId) {
  return EXPANSION_STAGES[stageId]?.popCannon ?? null
}
// 뻥튀기 기계가 있는 스테이지인가(지금은 stage8만). Game.jsx가 MarketPopCannon을 올릴지 정한다.
export function isPopCannonStage(stageId) {
  return Boolean(getPopCannonConfig(stageId))
}
export function getPopCannonPopMs(cfg, k) {
  return k >= 0 && k < cfg.times.length ? cfg.times[k] * 1000 : Infinity
}

export function createPopCannonState() {
  return {
    phase: POP_CANNON_PHASE.IDLE,
    nextK: 0,
    warnStartMs: 0, popAtMs: 0,
    popCount: 0,
    hitPool: new Set(), hitSpecial: new Set(), damagedCount: 0, playerPushed: false,
  }
}

/**
 * 한 고정 스텝. 반환 이벤트 플래그는 out에 쓴다(할당 없음). ctx = { nowMs }.
 * out.warningStarted: 이번 스텝에 예고 시작 / out.popped: 이번 스텝에 터짐(판정은 부르는 쪽이 이 스텝에 한 번 한다).
 */
export function stepPopCannon(state, cfg, ctx, out = {}) {
  out.warningStarted = false
  out.popped = false
  if (!cfg) return out
  const nowMs = ctx.nowMs
  if (state.phase === POP_CANNON_PHASE.IDLE) {
    // 판 중간에 붙은 경우(QA 이동 등): 이미 예고 길이 이상 지난 회차는 건너뛴다(한꺼번에 몰아서 터지지 않게).
    while (state.nextK < cfg.times.length && nowMs > getPopCannonPopMs(cfg, state.nextK) + cfg.warningMs) state.nextK += 1
    const popMs = getPopCannonPopMs(cfg, state.nextK)
    if (nowMs >= popMs - cfg.warningMs) {
      state.nextK += 1
      state.phase = POP_CANNON_PHASE.WARNING
      state.warnStartMs = nowMs
      state.popAtMs = Math.max(popMs, nowMs + cfg.warningMs)
      state.hitPool.clear(); state.hitSpecial.clear()
      state.damagedCount = 0
      state.playerPushed = false
      out.warningStarted = true
    }
  }
  if (state.phase === POP_CANNON_PHASE.WARNING && nowMs >= state.popAtMs) {
    state.phase = POP_CANNON_PHASE.IDLE
    state.popCount += 1
    out.popped = true
  }
  return out
}

// 예고 원이 남은 시간(ms). 예고 중이 아니면 0.
export function getPopCannonWarningLeftMs(state, nowMs) {
  return state.phase === POP_CANNON_PHASE.WARNING ? Math.max(0, state.popAtMs - nowMs) : 0
}

// 원 안인가(몸 여유 포함). x·z = 몸 중심.
export function isInsidePopCannonBlast(cfg, x, z, pad = POP_CANNON_BODY_PAD) {
  const [ox, oz] = cfg.originUnits
  const r = cfg.radiusUnits + pad
  const dx = x - ox
  const dz = z - oz
  return dx * dx + dz * dz <= r * r
}

// 좀비 하나에 대한 결정(터질 때마다 좀비당 1회). 반환 { damage, push }(push = 밀어낼 거리 u) 또는 null(이미 처리).
// heavy = 치프·보스(10, 밀지 않음, 6마리 셈 밖).
export function claimPopCannonZombieHit(state, cfg, key, { special = false, heavy = false } = {}, out = {}) {
  const set = special ? state.hitSpecial : state.hitPool
  if (set.has(key)) return null
  set.add(key)
  if (heavy) { out.damage = cfg.bossChiefDamage; out.push = 0; return out }
  if (state.damagedCount >= cfg.killCapPerPop) { out.damage = 0; out.push = cfg.zombiePushUnits; return out }
  state.damagedCount += 1
  out.damage = cfg.zombieDamage
  out.push = cfg.zombiePushUnits
  return out
}

// 로사리(터질 때마다 1회): 피해(데이터 0)와 밀어낼 거리. 이미 처리했으면 null.
export function claimPopCannonPlayerHit(state, cfg, out = {}) {
  if (state.playerPushed) return null
  state.playerPushed = true
  out.damage = cfg.playerDamage ?? 0
  out.push = cfg.playerPushUnits
  return out
}

// 밀려나는 방향: 기계 중심 → 몸(정확히 겹치면 +z).
export function getPopCannonPushDir(cfg, x, z, out = {}) {
  const dx = x - cfg.originUnits[0]
  const dz = z - cfg.originUnits[1]
  const len = Math.hypot(dx, dz)
  out.x = len > 1e-6 ? dx / len : 0
  out.z = len > 1e-6 ? dz / len : 1
  return out
}
