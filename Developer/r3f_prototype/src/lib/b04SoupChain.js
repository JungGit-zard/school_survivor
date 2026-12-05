// B04(4스테이지 주방장) 2페이즈 「국물 연쇄 폭발」 (Terry 2026-12-05 승인 보스 필살기 업그레이드).
// 2페이즈에 들어간 뒤 20초(게임시간)마다, 기존 국물 대폭발과 같은 배치 규칙(getB04SoupBlastCircles)으로
// 원 3개를 고른다. 원들은 0.4초 간격으로 하나씩 예고를 시작하고, 각자 1200ms 예고 뒤 250ms 동안 터진다.
// 원마다 현재 HP 12% (무적시간 존중, 원마다 최대 1회). 보스는 시전 내내 제자리에 서 있고, 마지막 폭발 뒤 1초 더 선다.
// HP 50% 전환 순간의 원래 국물 대폭발(lib/b04SoupBlast.js, 동시 폭발 16)은 그대로 둔다 — 이 파일은 그 뒤 반복 기술이다.
import { B04_SOUP_BLAST_RADIUS } from './b04SoupBlast.js'

export const B04_SOUP_CHAIN_INTERVAL_MS = 20_000
export const B04_SOUP_CHAIN_STEP_MS = 400
export const B04_SOUP_CHAIN_TELEGRAPH_MS = 1_200
export const B04_SOUP_CHAIN_EXPLOSION_MS = 250
export const B04_SOUP_CHAIN_RECOVERY_MS = 1_000
export const B04_SOUP_CHAIN_RADIUS = B04_SOUP_BLAST_RADIUS
export const B04_SOUP_CHAIN_PLAYER_DAMAGE_RATIO = 0.12
export const B04_SOUP_CHAIN_COUNT = 3

export function getB04SoupChainPlayerDamage(currentHp) {
  return Math.max(0, currentHp) * B04_SOUP_CHAIN_PLAYER_DAMAGE_RATIO
}

export function getB04SoupChainExplodeMs(index) {
  return index * B04_SOUP_CHAIN_STEP_MS + B04_SOUP_CHAIN_TELEGRAPH_MS
}

// 원 개수에 따른 "마지막 폭발이 끝나는 시각". 원이 0개면 0.
export function getB04SoupChainActiveMs(count) {
  return count > 0 ? getB04SoupChainExplodeMs(count - 1) + B04_SOUP_CHAIN_EXPLOSION_MS : 0
}

export function createB04SoupChainState() {
  return { phase: 'idle', elapsedMs: 0, cooldownMs: 0, circles: [], hit: [] }
}

// 2페이즈 동안 쿨다운을 쌓는다(시전 중에는 쌓지 않는다). 다 차면 true.
export function tickB04SoupChainCooldown(state, deltaMs) {
  if (!state || state.phase !== 'idle') return false
  state.cooldownMs += Math.max(0, deltaMs || 0)
  return state.cooldownMs >= B04_SOUP_CHAIN_INTERVAL_MS
}

export function startB04SoupChain(state, circles) {
  if (!state || state.phase !== 'idle') return state
  state.phase = 'active'
  state.elapsedMs = 0
  state.cooldownMs = 0
  state.circles = (circles ?? []).slice(0, B04_SOUP_CHAIN_COUNT)
  state.hit = state.circles.map(() => false)
  return state
}

// 상태는 프레임마다 재사용(제자리 갱신)한다 — 매 프레임 객체를 만들지 않는다.
export function advanceB04SoupChain(state, deltaMs) {
  if (!state || state.phase === 'idle') return state
  state.elapsedMs += Math.max(0, deltaMs || 0)
  if (state.phase === 'active' && state.elapsedMs >= getB04SoupChainActiveMs(state.circles.length)) {
    state.phase = 'recover'
    state.elapsedMs -= getB04SoupChainActiveMs(state.circles.length)
  }
  if (state.phase === 'recover' && state.elapsedMs >= B04_SOUP_CHAIN_RECOVERY_MS) {
    state.phase = 'idle'
    state.elapsedMs = 0
    state.circles = []
    state.hit = []
  }
  return state
}

// 원 하나의 단계. stage: 'wait' | 'telegraph' | 'explode' | 'over', progress: 예고 진행 0..1.
export function getB04SoupChainCircleStage(state, index) {
  if (!state || state.phase !== 'active') return { stage: 'over', progress: 1 }
  const start = index * B04_SOUP_CHAIN_STEP_MS
  const explodeAt = getB04SoupChainExplodeMs(index)
  const t = state.elapsedMs
  if (t < start) return { stage: 'wait', progress: 0 }
  if (t < explodeAt) return { stage: 'telegraph', progress: (t - start) / B04_SOUP_CHAIN_TELEGRAPH_MS }
  if (t < explodeAt + B04_SOUP_CHAIN_EXPLOSION_MS) return { stage: 'explode', progress: 1 }
  return { stage: 'over', progress: 1 }
}

// 지금 터지는 중인 원 안에 플레이어가 있으면 그 원의 1회 피격을 소비한다. 반환 = 이번 프레임 새 피격 수.
export function consumeB04SoupChainHits(state, player) {
  if (!state || state.phase !== 'active') return 0
  let hits = 0
  for (let i = 0; i < state.circles.length; i += 1) {
    if (state.hit[i]) continue
    if (getB04SoupChainCircleStage(state, i).stage !== 'explode') continue
    const c = state.circles[i]
    if (Math.hypot(player.x - c.x, player.z - c.z) < c.radius) {
      state.hit[i] = true
      hits += 1
    }
  }
  return hits
}

// 새로 터지기 시작한 원 개수(이번 프레임 [prevMs, curMs) 구간에 폭발 시각이 들어온 원). 폭발 SFX용.
export function countB04SoupChainNewExplosions(state, prevElapsedMs) {
  if (!state || state.phase !== 'active') return 0
  let n = 0
  for (let i = 0; i < state.circles.length; i += 1) {
    const at = getB04SoupChainExplodeMs(i)
    if (prevElapsedMs < at && state.elapsedMs >= at) n += 1
  }
  return n
}
