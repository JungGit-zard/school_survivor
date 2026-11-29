// Stage 7 「학교 앞 마을」 신규 마을 좀비 6종(E107~E112, typeCode 115~120)과 보스 B11(typeCode 121)의 데이터 정본. Level_Mini 소유.
// 기획 정본: Planner/stage7_village_plan_20261129.md §3(좀비) · §5(보스).
//
// 순수 데이터 모듈이다. 다른 게임 모듈을 import하지 않는다 — enemyEntityPool / enemySimulation / Enemy.jsx /
// projectileZombieBehavior / novelZombie2Behavior가 모두 이 표를 읽으므로 순환 의존을 만들면 안 된다(novelZombie2Content.js와 같은 규칙).
//
// 번호 규칙:
//  - typeCode는 ENEMY_TYPE_NAMES 끝(114 = XSL 썰매 산타 다음)에만 붙인다. 115 = E107 … 120 = E112, 121 = B11. 재배열 금지.
//  - 확장 DATA.enemies에 행을 넣지 않는다(typeCode 17~36이 밀린다). B11은 확장 DATA.bosses 끝 행(typeCode 121)이고
//    enemyEntityPool이 typeCode ≤ 36 행만 17~36 자리에 펼친다.
//  - 이 id들은 도감·조우 기록(zombieEncyclopedia ZOMBIE_TYPE_LABELS)에 넣지 않는다 — Stage 7은 공개 전이라 새 저장 데이터를 쓰지 않는다.
//
// 수치 규칙:
//  - 전 종 절대 HP(hpMode 'absolute'): 스테이지 7 기존 종 배율(2.986)을 타지 않고 표의 hp를 그대로 쓴다(스6 E105·E106과 같다).
//  - 치프 E112는 판당 1번(lib/stageChiefContent.js 데뷔 장부, 72초 행). 보상 = 치프 공통 엘리트 보상(교과서 2 × 45XP + 골드 2).
//  - 행동은 새 엔진을 만들지 않고 기존 엔진의 파라미터 행으로 돈다:
//      E107 킥보드·E108 떡볶이·E109 편의점 알바 → 투사체 좀비 공용 경로(lib/projectileZombieBehavior.js — 돌진 charge · 포물선 lob)
//      E110 택배 상자(단순 추격)·E111 전단지 알바(오라)·E112 붕어빵 리어카(E104 공굴리기 대장 복제) → 2차 신규 좀비 런타임(lib/novelZombie2Behavior.js)
//
// 거리 단위는 월드 유닛(u). 1블록 = 4u. 시간 = 게임 시간 ms.

export const VILLAGE_FIRST_TYPE_CODE = 115
export const VILLAGE_LAST_TYPE_CODE = 120
export const VILLAGE_BOSS_ID = 'B11'
export const VILLAGE_BOSS_TYPE_CODE = 121

// 순서 = typeCode 115, 116, … 120. 배열 순서를 바꾸면 전부 어긋난다.
export const VILLAGE_TYPE_IDS = Object.freeze(['E107', 'E108', 'E109', 'E110', 'E111', 'E112'])
export const VILLAGE_TYPE_CODES = Object.freeze(Object.fromEntries(VILLAGE_TYPE_IDS.map((id, i) => [id, VILLAGE_FIRST_TYPE_CODE + i])))
export const VILLAGE_CHIEF_IDS = Object.freeze(['E112'])

// engine: 'projectile' = 투사체 좀비 공용 경로 / 'novel2' = 2차 신규 좀비 런타임.
// visualId = 임시 몸 열쇠(lib/miniZombieRoster.js MINI_ZOMBIE_VISUALS). 행동은 이 값을 읽지 않는다 — threemini가 몸만 바꿔 끼운다.
const ROWS = {
  // 돌진. 5.5초마다(플레이어 7u 안) 1.0초 빨간 직선 예고 → 고정 방향으로 6u(1.5블록) 직진(초속 5u), 닿으면 1회 10. 도로 위 시작이면 8u.
  E107: { engine: 'projectile', visualId: 'v7-kickboard', role: '돌진',
    stats: { hp: 60, speed: 0.6, damage: 10, scale: 1.0, xp: 12, contactDist: 0.28 } },
  // 장판·포격. 예고 시작 때 플레이어 자리로 떡볶이 국물을 던진다. 착지 원 반경 1.2u가 1.2초 보이고, 남은 빨간 웅덩이 3초 동안 이동 −30%. 피해 0.
  E108: { engine: 'projectile', visualId: 'v7-tteokbokki', role: '장판·포격',
    stats: { hp: 70, speed: 0.46, damage: 8, scale: 1.1, xp: 15, contactDist: 0.3 } },
  // 기습. 제자리에 서 있다가(예고 없음) 로사리가 3u 안에 오면 0.85초 예고 → 짧게 덤빔(2.4u, 1회 8) → 그 뒤로는 평범한 추격.
  E109: { engine: 'projectile', visualId: 'v7-store-clerk', role: '기습',
    stats: { hp: 50, speed: 0.7, damage: 8, scale: 1.0, xp: 10, contactDist: 0.26 } },
  // 탱크. 큰 상자를 들고 느리게 추격만 한다. 잡으면 교과서 1권(자기 xp) 더.
  E110: { engine: 'novel2', visualId: 'v7-parcel-box', role: '탱크', dropBonus: { textbook: 1 },
    stats: { hp: 220, speed: 0.4, damage: 14, scale: 1.35, xp: 20, contactDist: 0.34 } },
  // 지원. 반경 3u 안 다른 풀 좀비 이동 +15%(겹쳐도 +15% 한 번). 마틸다·보스(풀 밖)·치프는 받지 않는다.
  E111: { engine: 'novel2', visualId: 'v7-flyer', role: '지원',
    stats: { hp: 80, speed: 0.5, damage: 6, scale: 1.0, xp: 12, contactDist: 0.26 } },
  // 치프(판당 1번, 72초). E104 공굴리기 대장 복제: 8초마다 1.0초 빨간 줄 예고 → 리어카를 직선으로 민다(플레이어 1회 10, 좀비 60 × 최대 3).
  E112: { engine: 'novel2', visualId: 'v7-bungeoppang-cart', role: '치프', chief: true,
    stats: { hp: 300, speed: 0.45, damage: 14, scale: 1.55, xp: 15, contactDist: 0.3 } },
}

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze)
    Object.freeze(value)
  }
  return value
}

export const VILLAGE_ROWS = deepFreeze(Object.fromEntries(VILLAGE_TYPE_IDS.map((id) => [id, {
  id, typeCode: VILLAGE_TYPE_CODES[id], stageId: 'stage7', hpMode: 'absolute', chief: false, ...ROWS[id],
}])))

// ENEMY_STATS에 펼치는 스탯(Enemy.jsx). village: true 표식은 판별용(HP 배수 제외는 isVillageAbsoluteHp가 정한다).
export const VILLAGE_ZOMBIE_STATS = Object.freeze(Object.fromEntries(VILLAGE_TYPE_IDS.map((id) => [id, Object.freeze({
  ...VILLAGE_ROWS[id].stats, village: true, ...(VILLAGE_ROWS[id].chief ? { chief: true } : {}),
})])))

// 처치 보너스 드롭(일반 종). Enemies.jsx ELITE_BONUS에 펼친다 — E110 택배 상자: 교과서 1권 더(값 = 자기 xp).
export const VILLAGE_DROP_BONUS = deepFreeze(Object.fromEntries(
  VILLAGE_TYPE_IDS.filter((id) => VILLAGE_ROWS[id].dropBonus).map((id) => [id, { ...VILLAGE_ROWS[id].dropBonus }]),
))

export function villageIdFromCode(typeCode) {
  return Number.isInteger(typeCode) && typeCode >= VILLAGE_FIRST_TYPE_CODE && typeCode <= VILLAGE_LAST_TYPE_CODE
    ? VILLAGE_TYPE_IDS[typeCode - VILLAGE_FIRST_TYPE_CODE] : null
}
export function isVillageTypeCode(typeCode) {
  return villageIdFromCode(typeCode) !== null
}
export function isVillageId(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(VILLAGE_ROWS, id)
}
export function isVillageAbsoluteHp(id) {
  return isVillageId(id) && VILLAGE_ROWS[id].hpMode === 'absolute'
}
// 2차 신규 좀비 런타임(novelZombie2Behavior)이 도는 마을 종(E110·E111·E112).
export function isVillageNovel2TypeCode(typeCode) {
  const id = villageIdFromCode(typeCode)
  return id !== null && VILLAGE_ROWS[id].engine === 'novel2'
}
// 투사체 좀비 공용 경로가 도는 마을 종(E107·E108·E109).
export function isVillageProjectileTypeCode(typeCode) {
  const id = villageIdFromCode(typeCode)
  return id !== null && VILLAGE_ROWS[id].engine === 'projectile'
}

// ── 행동 파라미터(엔진이 읽는다) ─────────────────────────────────────────────
// 도로 두 줄(stage7 layout.zonesUnits roadA −13~−9 · roadB +3~+7의 가운데 z와 반폭). 킥보드가 여기서 출발하면 더 멀리 간다.
export const VILLAGE_ROAD_CENTERS_Z = Object.freeze([-11, 5])
export const VILLAGE_ROAD_HALF_WIDTH = 2

// E107 전동킥보드 — 투사체 경로 'charge'(E88 육상부 문법) + 도로 위 연장.
export const E107_KICKBOARD = Object.freeze({
  triggerDistance: 7,      // 1.75블록
  telegraphMs: 1000,
  cooldownMs: 5500,
  dashSpeed: 5,            // 5u/s
  dashLength: 6,           // 1.5블록 → 1.2초
  roadDashLength: 8,       // 2블록 → 1.6초
  damage: 10,              // 돌진 중 1회
})
// E108 떡볶이 — 투사체 경로 lob(E49 양동이청소 문법). 착지 원은 확정(예고 시작)부터 착지까지 정확히 1.2초 보인다.
export const E108_TTEOKBOKKI = Object.freeze({
  telegraphMs: 600,        // 예고(확정 → 발사)
  flightMs: 600,           // 발사 → 착지. 착지 원 노출 = 600 + 600 = 1.2초
  landingRadius: 1.2,      // 0.3블록
  puddleMs: 3000,
  puddleSlowMul: 0.7,      // 이동 −30%
  cooldownMs: 5500,
  fireRange: 6.5,
})
// E109 편의점 알바 — 투사체 경로 'lurk'(제자리 대기 → 3u 안에서 한 번 덤빔 → 추격).
export const E109_CLERK = Object.freeze({
  triggerDistance: 3,      // 0.75블록
  telegraphMs: 850,
  lungeSpeed: 6,           // 6u/s × 0.4초 = 2.4u(0.6블록)
  lungeMs: 400,
  damage: 8,
})
// E111 전단지 알바 — 오라. 2차 런타임 speedMultiplier에 합친다(E103 커피와 겹치면 큰 쪽 하나만).
export const E111_FLYER_AURA = Object.freeze({
  radius: 3,               // 0.75블록
  speedMul: 1.15,
})
// E112 붕어빵 리어카(치프) — E104 공굴리기 대장 공 경로의 파라미터 행(lib/novelZombie2Behavior.js E104_BALL과 같은 키).
export const E112_CART = Object.freeze({
  firstDelayMs: 2500,
  cooldownMs: 8000,
  enragedCooldownMs: 8000, // 격노 없음(E104만 HP 50% 이하 6초)
  enrageHpRatio: 0.5,
  triggerDistance: 12,
  telegraphMs: 1000,
  ballRadius: 0.8,         // 리어카 판정 반지름(폭 1.6u = 0.4블록)
  lineWidth: 1.6,
  maxLength: 20,
  minLength: 4,
  edgeMargin: 0.2,
  rollSpeed: 6,
  damage: 10,
  zombieDamage: 60,
  zombieHitPad: 0.3,
  maxZombieHitsPerRoll: 3,
  kickMs: 600,
  retrieveSpeed: 0.8,
  pickupReach: 0.8,
  pickupDelayMs: 1000,
  retrieveTimeoutMs: 12000,
})

// 한국어 이름 정본(치프 이름표·웨이브 첫 등장 알림). en/ja는 locales의 zombie.<ID>. 도감·조우 기록에는 넣지 않는다.
export const VILLAGE_LABELS_KO = Object.freeze({
  E107: '전동킥보드 좀비',
  E108: '떡볶이 좀비',
  E109: '편의점 알바 좀비',
  E110: '택배 상자 좀비',
  E111: '전단지 알바 좀비',
  E112: '붕어빵 리어카 좀비',
  B11: '학원 원장 좀비',
})
