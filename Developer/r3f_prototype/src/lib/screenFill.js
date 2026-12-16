// 빈 화면 채우기 — 뱀서식 「최소 마릿수」(2026-12-16 Terry 승인).
// 화면 안 좀비가 3마리 이하가 되면, 화면 안 + 화면 바로 밖 + 생성 대기를 합쳐 최소 마릿수에 모자란 만큼만 바로 더 부른다.
// 시간표(버스트·오버타임·보스)는 절대 당기지 않는다. 무엇을 낼지는 lib/waveComposition.js(그 시각 웨이브 구성)가 정한다.
import { isExpansionStage } from './expansionContent.js'
import { LOW_DENSITY_ENEMY_THRESHOLD } from './spawnCatchUp.js'

export const SCREEN_FILL = Object.freeze({
  // 판이 시작하자마자 첫 웨이브 밥줄로 채운다 — 첫 행(5초)까지 화면이 비지 않게.
  startSec: 0.3,
  // 시작 때의 최소 마릿수. openingHoldSec까지 그대로, 그 뒤 1초에 한 마리씩 는다(첫 행이 5초에 또 온다). 아래 식보다 작은 동안만.
  openingQuota: 6,
  openingHoldSec: 0,
  // 최소 마릿수 = base + 경과 초 / secPerBody. 상한을 두지 않는다(탈출구가 열린 뒤에도 계속 는다). 동시 150 천장은 부르는 쪽이 지킨다.
  baseQuota: 10,
  secPerBody: 15,
  // 맵 전체 생존 + 대기가 최소 마릿수의 이 배수를 넘게는 채우지 않는다 — 도망만 다니는 플레이어 뒤에 채우기가 계속 쌓여 동시 150 천장을
  // 채우지 않게. 예정된 웨이브·오버타임은 이 상한을 타지 않는다. 배수는 시작 1에서 ceilingRampSec까지 고르게 는다(첫 행들을 못 잡은 초반에 덧붙지 않게).
  totalCeilingFactor: 2,
  ceilingRampSec: 45,
  // 화면 밖이어도 이 거리 안이면 「오는 중」으로 센다. 일반 스폰 링(플레이어에서 4~6.5u)이 들어오는 폭이다.
  nearMarginUnits: 3,
  // 오는 중이라던 몸이 이 시간 안에 안 들어오면(끼임·숨음·거리 두는 사수) 없는 셈 치고 한 번 더 채운다.
  stuckSec: 2,
  // 새 몸으로 못 채운 몫은 뒤처진 좀비를 가는 쪽 화면 바로 밖으로 옮겨 채운다(뱀서 방식 — 마릿수는 늘지 않는다). 화면 끝에서
  // moveMarginUnits보다 먼 몸만 moveCooldownSec마다 한 번 옮기고, 첫 행들이 걸어 들어오는 초반은 건드리지 않는다.
  // 최근 10초에 moveMinKills마리를 못 잡은 판은 화면이 빈 게 아니라 도망치는 중이다 — 떼어 놓은 무리를 앞에 다시 세우지 않는다.
  moveMarginUnits: 1,
  moveStartSec: 12,
  moveCooldownSec: 1,
  moveMinKills: 8,
  // 보스 등장 직후 추가 스폰(채우기·우세 무리)을 쉬는 시간. 예정된 웨이브는 그대로 나온다.
  bossPauseSec: 7,
})

// 스테이지 6 이상은 판이 좁고 첫 줄부터 빽빽해 초반 채우기가 그대로 초반 사망이 된다 — 2마리로 시작해 첫 행이 온 뒤부터 늘린다.
const EXPANSION_SCREEN_FILL = Object.freeze({ ...SCREEN_FILL, openingQuota: 2, openingHoldSec: 6 })
export function screenFillConfig(stageId) {
  return isExpansionStage(stageId) ? EXPANSION_SCREEN_FILL : SCREEN_FILL
}

export function screenFillQuota(sec, config = SCREEN_FILL) {
  const t = Math.max(0, sec)
  return Math.floor(Math.min(config.openingQuota + Math.max(0, t - config.openingHoldSec), config.baseQuota + t / config.secPerBody))
}

// 채우기가 넘지 못하는 맵 전체(생존 + 대기) 마릿수.
export function screenFillCeiling(sec, config = SCREEN_FILL) {
  const ramp = Math.min(1, Math.max(0, sec) / config.ceilingRampSec)
  return Math.floor(screenFillQuota(sec, config) * (1 + (config.totalCeilingFactor - 1) * ramp))
}

// 스테이지 표의 첫 행 시각. 그 전의 빈 화면은 「플레이어가 압도 중」으로 치지 않는다(우세 무리 점수).
export function firstRowSec(burstEvents) {
  return Math.min(...(burstEvents ?? []).map((evt) => evt.sec))
}

export function createScreenFillState() {
  return { lowForSec: 0, bossAliveCount: 0, pausedUntilSec: 0, nextMoveSec: 0 }
}

export function resetScreenFillState(state) {
  return Object.assign(state, createScreenFillState())
}

// 보스 수가 늘어난 순간부터 bossPauseSec 동안 true.
export function isExtraSpawnPaused(state, bossAliveCount = 0, sec = 0, config = SCREEN_FILL) {
  if (bossAliveCount > state.bossAliveCount) state.pausedUntilSec = sec + config.bossPauseSec
  state.bossAliveCount = bossAliveCount
  return sec < state.pausedUntilSec
}

// 이번 프레임에 더 부를 마릿수(없으면 0). nearCount는 화면 안 몸을 포함한 근처 생존 수, aliveCount는 맵 전체 생존 수, queuedCount는 생성 대기 수.
export function advanceScreenFill(state, { deltaSec = 0, sec = 0, visibleCount = 0, nearCount = 0, aliveCount = 0, queuedCount = 0 }, config = SCREEN_FILL) {
  if (visibleCount > LOW_DENSITY_ENEMY_THRESHOLD) { state.lowForSec = 0; return 0 }
  state.lowForSec += deltaSec
  const stuck = state.lowForSec >= config.stuckSec
  const quota = screenFillQuota(sec, config)
  if (stuck) state.lowForSec = 0
  return Math.max(0, Math.min(quota - (stuck ? visibleCount : nearCount), screenFillCeiling(sec, config) - aliveCount) - queuedCount)
}

// 이번 프레임에 옮길 마릿수(없으면 0) = 최소 마릿수 - 화면 안 - 생성 대기(이번 채우기 몫까지). 바로 밖에 선 몸은 빼지 않는다 — 달리는 플레이어는
// 그 몸을 지나쳐 버린다. 부른 몸이 들어오는 시간은 moveCooldownSec이 준다.
export function takeLeftBehindMoves(state, sec, visibleCount, queuedCount, config = SCREEN_FILL) {
  if (visibleCount > LOW_DENSITY_ENEMY_THRESHOLD || sec < config.moveStartSec || sec < state.nextMoveSec) return 0
  const moves = screenFillQuota(sec, config) - visibleCount - queuedCount
  if (moves <= 0) return 0
  state.nextMoveSec = sec + config.moveCooldownSec
  return moves
}
