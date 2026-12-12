import { BUS_RAMPAGE, BUS_RAMPAGE_STAGE_ID } from './busRampage.js'

// Stage 3 escape → Nikuo's Sltera racer bonus (Terry 2026-11-22).
// After a Stage 3 escape the run's ranking write waits for the Nikuo choice:
//   「타지 않습니다」 → bonus 0, 「탑니다」 → racer kills × 1 point added to the Stage 3 run score.
// Kills count even when the racer did not reach the cafeteria.
//
// The kill count comes from the racer iframe (client-side), so it is clamped to the most zombies the
// 'gym-to-cafeteria' course can ever spawn. Derived from the racer (sltera_racer_20261122/index.html,
// STAGES[3]): finish 4000 m, groups spawn while nextZ <= finish - 40 (3960 m) starting at nextZ 160,
// gap = 0.6 × max(28, 75 - d/120) with d <= finish + 48 → smallest gap 24.76 m → at most 154 groups;
// group size = 1 + floor(rnd × min(6, 2 + d/900)) <= 6. 154 × 6 = 924.
// If the course length or spawn rule changes, re-derive this number.
export const SLTERA_RACER_STAGE_ID = 'stage3'
export const SLTERA_RACER_MAX_KILLS = 924
export const SLTERA_RACER_POINTS_PER_KILL = 1

// ── 레이서 구간이 붙는 스테이지(일반화, 2026-11-29) ─────────────────────────────────────────────
// Stage 3: 항상(위 규칙 그대로). Stage 6: 6→7 바이크 구간(Terry 2026-11-29 「레이서 킬은 3스테이지처럼 1점씩 더해」).
// Stage 6 구간은 아직 플레이어에게 열지 않는다 — 플레이어의 Stage 6 엔딩·저장·랭킹은 지금과 똑같다.
// 플레이어에게 여는 스위치는 STAGE6_RACER_LEG_RELEASED 하나다(true로 바꾸면 Stage 6 탈출이 Stage 3처럼
// 랭킹 쓰기를 니쿠오 선택까지 미루고, 레이서 킬 × 1점이 Stage 6 점수에 더해진다. 새 저장 키·새 쓰기 시점 없음).
// DEV에서는 ?qaStage6Ride=1 로 setStage6RacerLegDevOverride(true)를 켜 실제 Stage 6 클리어 뒤 구간을 시험한다.
export const STAGE6_RACER_STAGE_ID = 'stage6'
export const STAGE6_RACER_LEG_RELEASED = false
// 'schoolyard-to-village' 코스 최대 처치 수. 코스가 확정되면 위 Stage 3 방식대로 다시 산정한다(지금은 Stage 3 값을 임시로 쓴다).
export const STAGE6_RACER_MAX_KILLS = SLTERA_RACER_MAX_KILLS
// Stage 8 → 버스 판(Terry 2026-12-12, lib/busRampage.js): 기사 컷 「탑니다」면 버스 판 처치 × 1점이 Stage 8 점수에 더해진다.
// 점수 상한 = BUS_RAMPAGE.killCap(300). 처치 수 자체는 스폰 예산(380)까지 갈 수 있고, 더해지는 점수만 300으로 자른다. 늘 켜져 있다.
export const BUS_RAMPAGE_RACER_STAGE_ID = BUS_RAMPAGE_STAGE_ID
export const BUS_RAMPAGE_RACER_MAX_KILLS = BUS_RAMPAGE.killCap
const RACER_MAX_KILLS_BY_STAGE = Object.freeze({
  [SLTERA_RACER_STAGE_ID]: SLTERA_RACER_MAX_KILLS,
  [STAGE6_RACER_STAGE_ID]: STAGE6_RACER_MAX_KILLS,
  [BUS_RAMPAGE_RACER_STAGE_ID]: BUS_RAMPAGE_RACER_MAX_KILLS,
})

let stage6RacerLegDevOverride = false
// DEV 빌드에서만 켜진다. 프로덕션에서는 import.meta.env.DEV가 상수 false라 무시된다. env는 테스트 주입용.
export function setStage6RacerLegDevOverride(on, env = import.meta.env) {
  stage6RacerLegDevOverride = on === true && env?.DEV === true && env?.PROD !== true
}

export function isStage6RacerLegEnabled() {
  return STAGE6_RACER_LEG_RELEASED || (import.meta.env.DEV === true && stage6RacerLegDevOverride)
}

// ── 마을 해변 바이크 구간(Terry 2026-12-12 「바이크레이싱은 5에서 6스테이지」) ─────────────────────────────
// 그 스테이지 탈출(보스 처치 여부 무관) → 니쿠오 「지금. 마을 해변 쪽을 정리할 생각이다. 타려면 타라.」 → 탑니다(레이서
// ?course=village-beach) / 타지 않습니다 → 보너스(레이서 킬 × 1점) 확정 → 그 스테이지의 일반 결과창(이어 가기 포함).
// Stage 3·Stage 6 구간과 달리 로비로 가지 않는다 — 이어 갈 수 있는 런은 끝내지 않고 보너스를 얹은 채 이어 간다.
// 트리거 스테이지는 이 상수 하나다(Terry가 "4스테이지가 끝나면"으로 정하면 'stage4'로만 바꾼다).
// 플레이어에게 열림: Terry 2026-12-12 「오토바이레이스 열어」 승인 — 레이서 킬 × 1점을 Stage 5 점수와 랭킹에 더한다.
// 스위치는 BIKE_BEACH_LEG_RELEASED 하나(false로 되돌리면 다시 닫힌다).
// DEV에서는 ?qaBeachRide=1 로 setBikeBeachLegDevOverride(true)를 켜 실제 스테이지 클리어 뒤 구간을 시험한다.
export const BIKE_BEACH_LEG_STAGE_ID = 'stage5'
export const BIKE_BEACH_LEG_RELEASED = true
// 'village-beach' 코스는 Stage 3 코스와 같은 스폰 규칙·4000 m 결승이라 같은 산정(154 그룹 × 6 = 924). 코스가 바뀌면 다시 산정한다.
export const BIKE_BEACH_RACER_MAX_KILLS = 924

let bikeBeachLegDevOverride = false
// DEV 빌드에서만 켜진다. 프로덕션에서는 import.meta.env.DEV가 상수 false라 무시된다. env는 테스트 주입용.
export function setBikeBeachLegDevOverride(on, env = import.meta.env) {
  bikeBeachLegDevOverride = on === true && env?.DEV === true && env?.PROD !== true
}

export function isBikeBeachLegEnabled() {
  return BIKE_BEACH_LEG_RELEASED || (import.meta.env.DEV === true && bikeBeachLegDevOverride)
}

function isBikeBeachLegStage(stageId) {
  return stageId === BIKE_BEACH_LEG_STAGE_ID && isBikeBeachLegEnabled()
}

// 구간마다 명시: 컷이 끝나면 그 스테이지의 결과창으로 돌아오는가(true), 로비로 가는가(false = Stage 3·Stage 6 구간).
// true인 구간은 finalizeDeferredStageResult가 "이어 갈 수 없을 때만" 런을 끝낸다(보류 없는 클리어와 같은 판정).
// false인 구간은 보너스 확정과 함께 런이 끝난다(Stage 3은 Stage 4가 뒤에 있어도 늘 로비라 그대로 끝낸다).
export function racerLegReturnsToResult(stageId) {
  return isBikeBeachLegStage(stageId)
}

// 탈출 뒤 랭킹 쓰기를 레이서 선택까지 미루는 스테이지인가.
export function isRacerLegStage(stageId) {
  if (stageId === SLTERA_RACER_STAGE_ID) return true
  if (stageId === BUS_RAMPAGE_RACER_STAGE_ID) return true
  return (stageId === STAGE6_RACER_STAGE_ID && isStage6RacerLegEnabled()) || isBikeBeachLegStage(stageId)
}

// Non-integer, negative, NaN or missing → 0; anything above the course maximum → the maximum.
export function clampSlteraRacerKills(value, stageId = SLTERA_RACER_STAGE_ID) {
  const kills = Number(value)
  if (!Number.isFinite(kills) || kills <= 0) return 0
  const max = stageId === BIKE_BEACH_LEG_STAGE_ID ? BIKE_BEACH_RACER_MAX_KILLS : RACER_MAX_KILLS_BY_STAGE[stageId] ?? SLTERA_RACER_MAX_KILLS
  return Math.min(max, Math.floor(kills))
}

export function getSlteraRacerBonus(racerKills, stageId = SLTERA_RACER_STAGE_ID) {
  return clampSlteraRacerKills(racerKills, stageId) * SLTERA_RACER_POINTS_PER_KILL
}
