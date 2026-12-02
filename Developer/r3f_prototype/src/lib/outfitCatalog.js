// Rosari wardrobe outfits: unlock conditions + trade-off abilities. Single source of truth.
//
// 정본 기획: levelmini 의상 획득 조건 + 의상 능력 기획서 (balanceqa 검수 반영, 2026-11-01).
// - 외형(색·장식)은 rosariOutfits.js(threemini)가 정본이다. 이 파일은 외형을 읽지도 쓰지도 않는다.
// - 이 파일은 순수 데이터 + 순수 함수만 둔다. Firebase·스토어·React를 import하지 않는다 (leaf playerOutfitIds.js만)
//   (firebaseProgress.js·titleSettings.js·useGameStore.js가 모두 이 파일을 import하므로 순환을 막는다).
//
// 규칙 6 (맞바꾸기 능력):
//   6-a 모든 의상은 장점 1개 + 단점 1개 (default는 둘 다 없음)
//   6-c 히트박스·충돌 크기·자석·무기 공격력·쿨다운은 건드리지 않는다 (powerBank 미사일 포함)
//   6-d 시간이 지날수록 커지는 효과, 초당 회복, 웨이브·마틸다·탈출구 규칙 변경 금지
//       → 마틸다 접촉 즉사(killPlayer)는 의상 배율을 거치지 않는다. 탈출 후 압박에 상한을 두지 않는다.
//       예외(Terry 2026-11-29 단추 옷): 곰돌이 잠옷(pajama)은 한 판에 한 번 마틸다 즉사를 막는다
//       (matildaDeathBlocks, useGameStore.killPlayer). 배율이 아니라 횟수라 시간이 지나도 커지지 않는다.
//   6-f 판 도중에는 바꿀 수 없다 → 스토어 runOutfitId가 판 시작 때 고정된다.

import { DEFAULT_PLAYER_OUTFIT, PLAYER_OUTFIT_IDS, isSeasonalOutfitId } from './playerOutfitIds.js'
import { isSantaEventActive } from './santaEvent.js'
import { OUTFIT_BUTTON_PRICES } from './outfitButtonPrices.js'

export const DEFAULT_OUTFIT_ID = DEFAULT_PLAYER_OUTFIT

// 표시 순서 = 획득 순서. id 목록 정본은 leaf 모듈 playerOutfitIds.js(backendmini, RTDB 규칙 허용값과
// 글자까지 같음)이다. 이 카탈로그는 그 목록의 모든 id를 정확히 한 번씩 정의한다 (T-01).
export const OUTFIT_IDS = PLAYER_OUTFIT_IDS

// 판정에 쓰는 기록 키. playerRecords.js RECORD_KEYS / stageConfig.js clearRecordKey와 같다.
const STAGE_CLEAR_RECORD_KEYS = Object.freeze({
  1: 'stage1Clears',
  2: 'stage2Clears',
  3: 'stage3Clears',
  4: 'stage4Clears',
  5: 'stage5Clears',
  6: 'stage6Clears',
})

// 의상 배율의 "아무 효과 없음" 값. default는 이 값과 완전히 같다.
export const NEUTRAL_OUTFIT_STATS = Object.freeze({
  damageTakenMult: 1, // 받는 모든 피해 배율 (damagePlayer, 이누콘 흡수 전)
  projectileDamageMult: 1, // 적 투사체 피해 추가 배율 (source === ENEMY_PROJECTILE_DAMAGE_SOURCE)
  speedMult: 1, // 이동속도 배율 (speed·baseSpeed 둘 다 → 이속 카드 상한 baseSpeed×1.8에도 반영)
  maxHpDelta: 0, // 최대 체력 증감 (판 시작 체력 = maxHp)
  xpMult: 1, // 얻는 경험치 배율 (gainXp carry 방식, growthMultiplier에 곱하지 않는다)
  lunchHealMult: 1, // 급식 아이템(우유·급식판, RZT 드롭 포함) 회복 배율
  matildaDeathBlocks: 0, // 한 판에 마틸다 접촉 즉사를 막아 주는 횟수 (곰돌이 잠옷 1). HP 0 사망은 막지 않는다.
})

// Enemies.jsx projectileHitRef가 damagePlayer에 넘기는 source. 비옷 판정은 이 값 하나로 한다.
export const ENEMY_PROJECTILE_DAMAGE_SOURCE = 'enemyProjectile'
// Terry 2026-11-22: 좀비·보스가 쏜 투사체(E04 탄·B04 탄·투사체 좀비 탄 풀 전부)에 맞는 피해 ×2.
// 접촉·근접 피해는 그대로. 의상 배율·방어력 감산은 이 배율을 곱한 뒤에 그대로 적용된다(useGameStore.damagePlayer).
export const ENEMY_PROJECTILE_DAMAGE_MULTIPLIER = 2
// Terry 2026-11-22: 좀비·보스 직접 접촉(몸통·물기·돌진·근접 휘두르기) 피해 ×1.5. 이 source를 단 호출만 곱한다.
// 투사체는 위 ×2만(×3 아님). 해저드·장판·폭발·Sltera 같은 '그 밖' 피해는 ×1. 의상·방어력은 곱한 뒤 그대로 적용.
export const ZOMBIE_CONTACT_DAMAGE_SOURCE = 'zombieContact'
export const ZOMBIE_CONTACT_DAMAGE_MULTIPLIER = 1.5

function stageClearsUnlock(stageNumbers) {
  return Object.freeze({
    type: 'stageClears',
    stageNumbers: Object.freeze([...stageNumbers]),
    stageIds: Object.freeze(stageNumbers.map((n) => `stage${n}`)),
    recordKeys: Object.freeze(stageNumbers.map((n) => STAGE_CLEAR_RECORD_KEYS[n])),
    // 표시용 i18n 키 + 인자. 한 스테이지면 outfit.unlock.stageClear {n},
    // 여러 스테이지면 outfit.unlock.stagesClear {from, to} (예: "Stage 1~4 모두 탈출").
    labelKey: stageNumbers.length === 1 ? 'outfit.unlock.stageClear' : 'outfit.unlock.stagesClear',
    labelParams: Object.freeze(stageNumbers.length === 1
      ? { n: stageNumbers[0] }
      : { from: stageNumbers[0], to: stageNumbers[stageNumbers.length - 1] }),
  })
}

const ALWAYS_UNLOCK = Object.freeze({
  type: 'always',
  stageNumbers: Object.freeze([]),
  stageIds: Object.freeze([]),
  recordKeys: Object.freeze([]),
  labelKey: null,
  labelParams: Object.freeze({}),
})

// 기간 한정 의상 (2026-11-29 Terry 산타 코트). 기간 중에는 누구나 보유(저장 없음), 기간 밖에는 옷장에서 빠지고
// 판에서도 입지 않는다(resolveRunOutfitId → 마지막 저장 옷). 기간 판정은 산타 좀비와 같은 isSantaEventActive.
function seasonUnlock(season) {
  return Object.freeze({
    type: 'season',
    season,
    stageNumbers: Object.freeze([]),
    stageIds: Object.freeze([]),
    recordKeys: Object.freeze([]),
    labelKey: `outfit.unlock.${season}Season`,
    labelParams: Object.freeze({}),
  })
}

// 단추로 사는 의상 (2026-11-29 Terry 단추 화폐). 보유 = progress.outfitUnlocks/{id} = 1을
// 구매 트랜잭션(buttonCurrency.purchaseOutfitWithButtons)이 쓴다. 기록으로는 풀리지 않는다.
function buttonsUnlock(outfitId) {
  const price = OUTFIT_BUTTON_PRICES[outfitId]
  return Object.freeze({
    type: 'buttons',
    price,
    stageNumbers: Object.freeze([]),
    stageIds: Object.freeze([]),
    recordKeys: Object.freeze([]),
    labelKey: 'outfit.unlock.buttons',
    labelParams: Object.freeze({ n: price }),
  })
}

const SEASON_ACTIVE_CHECKS = Object.freeze({ santa: isSantaEventActive })

// 기간 한정 의상이면 그 기간이 지금(date) 열려 있는가. 기간 한정이 아니면 true.
export function isOutfitSeasonOpen(id, date = new Date()) {
  if (!isOutfitId(id)) return false
  const { unlock } = OUTFIT_CATALOG[id]
  if (unlock.type !== 'season') return true
  const check = SEASON_ACTIVE_CHECKS[unlock.season]
  return typeof check === 'function' && check(date) === true
}

function defineOutfit({ id, order, unlock, stats = {}, visualReady = true }) {
  return Object.freeze({
    id,
    order,
    nameKey: `outfit.${id}.name`,
    unlock,
    stats: Object.freeze({ ...NEUTRAL_OUTFIT_STATS, ...stats }),
    // Terry 2026-11-01: 6벌 모두 연다. 외형은 rosariOutfits.js(2026-11-29 완성안)라 visualReady.
    // 외형이 없는 옷을 능력만으로 열지 않는다 — 옷장은 visualReady && available만 보여 준다.
    // visualReady:false인 옷은 목록에서 빠지고(listOutfits), 지급되지 않고(evaluateOutfitUnlocks),
    // 판 시작 때 입지도 않는다(outfitUnlocks.resolveRunOutfitId). 외형이 생기면 true로 바꾼다.
    visualReady,
    available: true,
  })
}

// §2 수치 정본 (balanceqa 조정 반영: apron xp −5%, grad 피해 +8%, grad 조건 Stage 1~4 모두 탈출).
export const OUTFIT_CATALOG = Object.freeze({
  default: defineOutfit({ id: 'default', order: 0, unlock: ALWAYS_UNLOCK }),
  winter: defineOutfit({
    id: 'winter', order: 1, unlock: stageClearsUnlock([1]),
    stats: { damageTakenMult: 0.92, speedMult: 0.96 },
  }),
  raincoat: defineOutfit({
    id: 'raincoat', order: 2, unlock: stageClearsUnlock([2]),
    stats: { projectileDamageMult: 0.70, maxHpDelta: -6 },
  }),
  gym: defineOutfit({
    id: 'gym', order: 3, unlock: stageClearsUnlock([3]),
    stats: { speedMult: 1.06, maxHpDelta: -12 },
  }),
  apron: defineOutfit({
    id: 'apron', order: 4, unlock: stageClearsUnlock([4]),
    stats: { lunchHealMult: 1.3, xpMult: 0.95 },
  }),
  grad: defineOutfit({
    id: 'grad', order: 5, unlock: stageClearsUnlock([1, 2, 3, 4]),
    stats: { xpMult: 1.08, damageTakenMult: 1.08 },
  }),
  // Stage 5·6 클리어 의상 (spec56 B §9, C-9-4). 외형은 rosariOutfits.js ROSARI_OUTFITS의 같은 id(2026-11-08,
  // 2026-11-29 완성). 로그인 소급 지급(syncOutfitUnlocksFromRecords)이 이미 탈출한 계정에 알림 없이 풀어 준다.
  prefect: defineOutfit({
    id: 'prefect', order: 6, unlock: stageClearsUnlock([5]),
    stats: { maxHpDelta: 10, speedMult: 0.95 },
  }),
  sportsDay: defineOutfit({
    id: 'sportsDay', order: 7, unlock: stageClearsUnlock([6]),
    stats: { maxHpDelta: 10, speedMult: 0.97 },
  }),
  // 과학실 가운 (단추 20개): 얻는 경험치 +5% / 최대 체력 -5.
  labcoat: defineOutfit({
    id: 'labcoat', order: 8, unlock: buttonsUnlock('labcoat'),
    stats: { xpMult: 1.05, maxHpDelta: -5 },
  }),
  // 곰돌이 잠옷 (단추 25개): 능력치 변화 없음. 한 판에 한 번 마틸다 접촉 즉사를 막는다.
  pajama: defineOutfit({
    id: 'pajama', order: 9, unlock: buttonsUnlock('pajama'),
    stats: { matildaDeathBlocks: 1 },
  }),
  // ── 단추 옷 2차 (Terry 2026-12-02). 외형은 rosariOutfits.js 같은 id. 가격은 outfitButtonPrices.js ──
  // 검도부 도복 (단추 30개): 받는 피해 -5% / 얻는 경험치 -3%.
  kendo: defineOutfit({
    id: 'kendo', order: 10, unlock: buttonsUnlock('kendo'),
    stats: { damageTakenMult: 0.95, xpMult: 0.97 },
  }),
  // 야구부 유니폼 (단추 30개): 이동속도 +4% / 최대 체력 -6.
  baseball: defineOutfit({
    id: 'baseball', order: 11, unlock: buttonsUnlock('baseball'),
    stats: { speedMult: 1.04, maxHpDelta: -6 },
  }),
  // 밴드부 마칭 제복 (단추 35개): 얻는 경험치 +5% / 이동속도 -3%.
  marchingBand: defineOutfit({
    id: 'marchingBand', order: 12, unlock: buttonsUnlock('marchingBand'),
    stats: { xpMult: 1.05, speedMult: 0.97 },
  }),
  // 도서부 카디건 (단추 25개): 급식 회복 +20% (급식 당번복과 같은 lunchHealMult) / 최대 체력 -4.
  library: defineOutfit({
    id: 'library', order: 13, unlock: buttonsUnlock('library'),
    stats: { lunchHealMult: 1.2, maxHpDelta: -4 },
  }),
  // 산타 코트 (2026-11-29 Terry): 12월 25일까지 누구나. 받는 피해 -5% / 이동속도 -3%.
  // 저장 불가 id(playerOutfitIds.js SEASONAL_OUTFIT_IDS) — 계정 해금·titleSettings·랭킹에 실리지 않는다.
  santa: defineOutfit({
    id: 'santa', order: 14, unlock: seasonUnlock('santa'),
    stats: { damageTakenMult: 0.95, speedMult: 0.97 },
  }),
})

export function isOutfitId(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(OUTFIT_CATALOG, id)
}

// 계정에 저장하는 해금 id (default는 항상 보유라 저장하지 않는다).
// 기간 한정 의상은 계정에 저장하지 않는다 (RTDB 규칙이 받지 않는다).
export function isAccountUnlockableOutfitId(id) {
  return isOutfitId(id) && id !== DEFAULT_OUTFIT_ID && !isSeasonalOutfitId(id)
}

// 모르는 id는 default로 떨어진다.
export function getOutfit(id) {
  return isOutfitId(id) ? OUTFIT_CATALOG[id] : OUTFIT_CATALOG[DEFAULT_OUTFIT_ID]
}

// 옷장에 보이고, 지급되고, 입을 수 있는 옷인가 (외형 준비 + 출시 플래그).
// 기간 한정 의상은 기간 밖이면 false (옷장에서 빠지고 판에서도 입지 않는다).
export function isOutfitReleased(id, date = new Date()) {
  if (!isOutfitId(id)) return false
  const outfit = OUTFIT_CATALOG[id]
  return outfit.visualReady === true && outfit.available === true && isOutfitSeasonOpen(id, date)
}

export function getOutfitStats(id) {
  return getOutfit(id).stats
}

// 옷장 목록 순서대로. 기본은 옷장에 보여 줄 옷(visualReady && available)만.
export function listOutfits({ includeHidden = false, date = new Date() } = {}) {
  return OUTFIT_IDS
    .map((id) => OUTFIT_CATALOG[id])
    .filter((outfit) => includeHidden || isOutfitReleased(outfit.id, date))
}

// ---- 능력 표시 설명자 (uimini 옷장 기능표·일시정지 한 줄이 그대로 렌더한다) ----
// 표시 순서. stat → i18n 키(문구 정본 §7-4), 단위, "값이 클수록 좋은가".
const ABILITY_DISPLAY = Object.freeze([
  { stat: 'damageTakenMult', labelKey: 'outfit.ability.damageTaken', unit: '%', kind: 'mult', higherIsBetter: false },
  { stat: 'projectileDamageMult', labelKey: 'outfit.ability.projectileDamage', unit: '%', kind: 'mult', higherIsBetter: false },
  { stat: 'speedMult', labelKey: 'outfit.ability.moveSpeed', unit: '%', kind: 'mult', higherIsBetter: true },
  { stat: 'maxHpDelta', labelKey: 'outfit.ability.maxHp', unit: '', kind: 'delta', higherIsBetter: true },
  { stat: 'xpMult', labelKey: 'outfit.ability.xp', unit: '%', kind: 'mult', higherIsBetter: true },
  { stat: 'lunchHealMult', labelKey: 'outfit.ability.lunchHeal', unit: '%', kind: 'mult', higherIsBetter: true },
  { stat: 'matildaDeathBlocks', labelKey: 'outfit.ability.matildaBlock', unit: '', kind: 'count', higherIsBetter: true },
])

export const OUTFIT_ABILITY_NONE_KEY = 'outfit.ability.none'

function formatSigned(value) {
  // U+2212 minus는 쓰지 않는다 — 폰트마다 폭이 달라 한 줄 20자 예산이 흔들린다.
  return value > 0 ? `+${value}` : `${value}`
}

// [{ stat, labelKey, value, unit, display, positive }]
//   value: 부호 있는 정수 (−8, +6, −12 …). 배율은 (m−1)×100 반올림.
//   display: i18n {v}에 그대로 넣는 문자열 ("-8", "+6"). 단위(%)는 문구 쪽에 이미 있다.
//   positive: 장점이면 true(초록), 단점이면 false(빨강).
// 장점이 먼저, 단점이 다음. default는 [] (OUTFIT_ABILITY_NONE_KEY를 보여 준다).
export function getOutfitAbilities(id) {
  const stats = getOutfitStats(id)
  const out = []
  for (const entry of ABILITY_DISPLAY) {
    const raw = stats[entry.stat]
    const neutral = NEUTRAL_OUTFIT_STATS[entry.stat]
    if (raw === neutral) continue
    const value = entry.kind === 'mult' ? Math.round((raw - 1) * 100) : raw
    if (value === 0) continue
    const positive = entry.higherIsBetter ? value > 0 : value < 0
    out.push(Object.freeze({
      stat: entry.stat,
      labelKey: entry.labelKey,
      value,
      unit: entry.unit,
      display: entry.kind === 'count' ? `${value}` : formatSigned(value),
      positive,
    }))
  }
  return out.sort((a, b) => Number(b.positive) - Number(a.positive))
}

// ---- 해금 판정 (weaponCatalog.evaluateUnlocks와 같은 모양: 기록 → 보유 id Set) ----
function readClearCount(records, key) {
  const value = records?.[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

// 기간 한정 의상은 기록으로 풀리지 않는다 (보유 = 기간 중 누구나, outfitUnlocks.isOutfitUnlocked).
export function isOutfitUnlockedByRecords(id, records) {
  if (!isOutfitId(id)) return false
  const { unlock } = OUTFIT_CATALOG[id]
  if (unlock.type === 'always') return true
  if (unlock.type === 'season' || unlock.type === 'buttons') return false
  if (unlock.type === 'stageClears') return unlock.recordKeys.every((key) => readClearCount(records, key) >= 1)
  return false
}

// default 포함. records가 비거나 숫자가 아니면 default만. 외형이 없는 옷(isOutfitReleased false)은
// 조건을 채워도 지급하지 않는다 — 결과 화면이 보이지 않는 옷을 알리지 않게.
export function evaluateOutfitUnlocks(records) {
  const out = new Set()
  for (const id of OUTFIT_IDS) {
    if (isOutfitReleased(id) && isOutfitUnlockedByRecords(id, records ?? {})) out.add(id)
  }
  return out
}

// ---- 능력 수식 (스토어·컴포넌트·밸런스 프로브가 같은 식을 쓴다) ----

// 급식 회복량. 우유 8→10, 급식판 14→18 (급식 당번복). default는 원래 값 그대로.
export function getLunchHealAmount(baseHeal, outfitId) {
  const mult = getOutfitStats(outfitId).lunchHealMult
  if (mult === 1) return baseHeal
  return Math.round(baseHeal * mult)
}

// 받는 피해 배율. 소수는 그대로 둔다(표시만 반올림). default는 amount 그대로.
export function applyOutfitDamageTaken(amount, outfitId, source = null) {
  const stats = getOutfitStats(outfitId)
  let mult = stats.damageTakenMult
  if (source === ENEMY_PROJECTILE_DAMAGE_SOURCE) mult *= stats.projectileDamageMult
  return mult === 1 ? amount : amount * mult
}

// XP carry 방식 (balanceqa 정정). base = 이미 Math.floor(amount × growthMultiplier)한 값.
// 내림 오차를 판 전체로 넘겨 표기 비율이 그대로 나온다. xpMult 1이면 { gained: base, carry } 그대로.
const XP_CARRY_EPSILON = 1e-9
export function applyOutfitXpCarry(base, carry, outfitId) {
  return applyXpMultCarry(base, carry, getOutfitStats(outfitId).xpMult)
}

// 같은 식을 배율로 직접 받는 형태 (stageBalanceProbe의 의상 인자 A/B용).
export function applyXpMultCarry(base, carry, mult) {
  if (mult === 1) return { gained: base, carry }
  let nextCarry = carry + base * (mult - 1)
  const bonus = Math.trunc(nextCarry + (nextCarry >= 0 ? XP_CARRY_EPSILON : -XP_CARRY_EPSILON))
  nextCarry -= bonus
  return { gained: base + bonus, carry: nextCarry }
}
