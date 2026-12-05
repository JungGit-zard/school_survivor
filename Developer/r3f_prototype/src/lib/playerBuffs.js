// 로사리 시간 버프(스테이지 8 「새싹 상점가」 상점, 기획 Planner/stage8_market_street_plan_20261205.md §5-4).
//
// 규칙(정본 §5-4):
//  - 같은 능력치 버프 여럿 → 더하지 않는다. 켜져 있는 것 중 가장 센 것 하나만 적용한다(각자의 시간은 따로 흐름).
//  - 다른 능력치끼리는 함께 적용한다.
//  - 같은 품목을 다시 사면 시간을 처음 길이로 되돌린다(연장 아님).
//  - 시간은 게임 시계(gameRuntimeTime, gameplayElapsedSec)로 잰다. 게임 시계는 phase 'playing'에서만 흐르므로
//    일시정지·레벨업 카드·상점 카드(pauseSource 'shop')·대화창 동안 버프 시간이 멈춘다.
//  - 판이 끝나면(죽음·탈출·포기) 전부 사라지고, 새 판·다음 스테이지는 빈 상태로 시작한다. 저장하지 않는다.
//
// 버프 항목 모양: { itemId, stat, value, durationMs, startedAtMs, expiresAtMs } (게임 시계 ms).
// 버프가 하나도 없으면 모든 배율은 정확히 1(재생은 0)이고, 계산 지점은 곱셈을 건너뛴다 — 스테이지 1~7의 숫자는 그대로다.
import { getRuntimeElapsedMs } from './gameRuntimeTime.js'

export const BUFF_STATS = Object.freeze({
  ATTACK: 'attack',             // 모든 무기 피해 × value (weaponCollision.applyEnemyHit)
  MOVE_SPEED: 'moveSpeed',      // 이동 속도 × value (Player.jsx, 기존 1.8 상한 뒤)
  DAMAGE_TAKEN: 'damageTaken',  // 받는 피해 × value (useGameStore.damagePlayer, 방어력 뒤 — 감산 없는 경로·마틸다 제외)
  REGEN: 'regen',               // 초당 HP + value (useGameStore.tickPlayerBuffs)
  XP_GAIN: 'xpGain',            // 경험치 × value (useGameStore.gainXp)
  PICKUP_RANGE: 'pickupRange',  // 줍기 반경 × value (pickup.stepMagnetPull, LunchItems)
})

// 받는 피해만 "작을수록 셈". 나머지는 클수록 셈.
const LOWER_IS_STRONGER = new Set([BUFF_STATS.DAMAGE_TAKEN])
const NEUTRAL_VALUE = Object.freeze({
  [BUFF_STATS.ATTACK]: 1,
  [BUFF_STATS.MOVE_SPEED]: 1,
  [BUFF_STATS.DAMAGE_TAKEN]: 1,
  [BUFF_STATS.REGEN]: 0,
  [BUFF_STATS.XP_GAIN]: 1,
  [BUFF_STATS.PICKUP_RANGE]: 1,
})
const KNOWN_STATS = new Set(Object.values(BUFF_STATS))
// HUD 아이콘 줄 순서(최대 4개는 UI가 자른다).
export const BUFF_STAT_ORDER = Object.freeze([
  BUFF_STATS.ATTACK, BUFF_STATS.MOVE_SPEED, BUFF_STATS.DAMAGE_TAKEN, BUFF_STATS.REGEN, BUFF_STATS.XP_GAIN, BUFF_STATS.PICKUP_RANGE,
])

export const EMPTY_BUFFS = Object.freeze([])

export function isBuffStat(stat) {
  return KNOWN_STATS.has(stat)
}

export function isBuffActive(buff, nowMs) {
  return !!buff && Number.isFinite(buff.expiresAtMs) && nowMs < buff.expiresAtMs
}

function isStronger(stat, a, b) {
  return LOWER_IS_STRONGER.has(stat) ? a < b : a > b
}

// 그 능력치에서 지금 켜져 있는 것 중 가장 센 버프. 없으면 null.
export function getStrongestBuff(buffs, stat, nowMs) {
  if (!Array.isArray(buffs) || buffs.length === 0) return null
  let best = null
  for (const buff of buffs) {
    if (buff.stat !== stat || !isBuffActive(buff, nowMs)) continue
    if (!best || isStronger(stat, buff.value, best.value)
      || (buff.value === best.value && buff.expiresAtMs > best.expiresAtMs)) best = buff
  }
  return best
}

// 그 능력치에 적용할 값. 버프가 없으면 중립값(배율 1, 재생 0)을 정확히 돌려준다.
export function getBuffValue(buffs, stat, nowMs) {
  const neutral = NEUTRAL_VALUE[stat] ?? 1
  if (!Array.isArray(buffs) || buffs.length === 0) return neutral
  const best = getStrongestBuff(buffs, stat, nowMs)
  return best ? best.value : neutral
}

export function pruneExpiredBuffs(buffs, nowMs) {
  if (!Array.isArray(buffs) || buffs.length === 0) return EMPTY_BUFFS
  const kept = buffs.filter((buff) => isBuffActive(buff, nowMs))
  return kept.length === buffs.length ? buffs : (kept.length ? Object.freeze(kept) : EMPTY_BUFFS)
}

// 버프 하나를 켠다. 같은 품목이 이미 있으면 그 항목을 지우고 처음 길이로 다시 건다(연장 아님).
// 끝난 항목은 이때 함께 걷어 낸다. 새 배열을 돌려준다(원본 불변).
export function applyBuffPurchase(buffs, { itemId, stat, value, durationMs }, nowMs) {
  if (!isBuffStat(stat) || !Number.isFinite(value) || !(durationMs > 0) || !Number.isFinite(nowMs)) {
    return Array.isArray(buffs) ? buffs : EMPTY_BUFFS
  }
  const kept = (Array.isArray(buffs) ? buffs : EMPTY_BUFFS)
    .filter((buff) => buff.itemId !== itemId && isBuffActive(buff, nowMs))
  return Object.freeze([...kept, Object.freeze({
    itemId, stat, value, durationMs, startedAtMs: nowMs, expiresAtMs: nowMs + durationMs,
  })])
}

// 능력치마다 적용 중인 버프 하나(가장 센 것)와 남은 시간. HUD 아이콘 줄이 읽는다.
// [{ stat, itemId, value, durationMs, remainingMs, remainingSec }] — BUFF_STAT_ORDER 순서.
export function getActiveBuffSummary(buffs, nowMs) {
  if (!Array.isArray(buffs) || buffs.length === 0) return EMPTY_BUFFS
  const out = []
  for (const stat of BUFF_STAT_ORDER) {
    const best = getStrongestBuff(buffs, stat, nowMs)
    if (!best) continue
    const remainingMs = Math.max(0, best.expiresAtMs - nowMs)
    out.push({ stat, itemId: best.itemId, value: best.value, durationMs: best.durationMs, remainingMs, remainingSec: Math.ceil(remainingMs / 1000) })
  }
  return out
}

// --- 런타임 거울: 프레임 경로(무기 명중·이동·줍기)가 스토어를 읽지 않고 배율을 얻는다 ----------------
// useGameStore가 player.buffs가 바뀔 때마다 setRuntimePlayerBuffs로 비춘다. 끝난 버프는 게임 시계로 바로 빠진다.
let runtimeBuffs = EMPTY_BUFFS

export function setRuntimePlayerBuffs(buffs) {
  runtimeBuffs = Array.isArray(buffs) && buffs.length > 0 ? buffs : EMPTY_BUFFS
}

// 프레임 경로용. 버프가 없으면 바로 1(재생은 0).
export function getPlayerBuffValue(stat, nowMs) {
  if (runtimeBuffs.length === 0) return NEUTRAL_VALUE[stat] ?? 1
  return getBuffValue(runtimeBuffs, stat, Number.isFinite(nowMs) ? nowMs : getRuntimeElapsedMs())
}

// Player.jsx 이동: player.speed(이속 카드 baseSpeed × 1.8 상한이 이미 걸린 값) 뒤에 이동 속도 버프를 곱한다.
// 절대 상한 = baseSpeed × 1.8 × 1.12. 버프가 없으면 speed를 그대로 돌려준다.
export function getBuffedMoveSpeed(speed, nowMs) {
  const mul = getPlayerBuffValue(BUFF_STATS.MOVE_SPEED, nowMs)
  return mul === 1 ? speed : speed * mul
}
