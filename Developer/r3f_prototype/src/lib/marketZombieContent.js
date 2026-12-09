// Stage 8 「새싹 상점가」 신규 시장 좀비 7종(E113~E119, typeCode 122~128)과 보스 B12(typeCode 129)의 데이터 정본. Level_Mini 소유.
// 기획 정본: Planner/stage8_market_street_plan_20261205.md §7(좀비) · §8(보스).
//
// 순수 데이터 모듈이다. 다른 게임 모듈을 import하지 않는다(villageZombieContent.js와 같은 규칙 — 순환 의존 금지).
//
// 번호 규칙:
//  - typeCode는 ENEMY_TYPE_NAMES 끝(121 = B11 다음)에만 붙인다. 122 = E113 … 128 = E119, 129 = B12. 재배열 금지.
//  - 확장 DATA.enemies에 행을 넣지 않는다(typeCode 17~36이 밀린다). B12는 확장 DATA.bosses 끝 행(typeCode 129).
//  - 이 id들은 도감·조우 기록(zombieEncyclopedia)에 넣지 않는다 — Stage 8은 개발용 초안이라 새 저장 데이터를 쓰지 않는다.
//
// 단계 A(2026-12-05) 상태 — 자리표시 몸·행동으로 스폰된다:
//  - 행동은 새 엔진을 만들지 않고 기존 엔진의 파라미터 행으로 돈다(스7 마을 종과 같은 배선 — Enemy.jsx ENEMY_STATS ·
//    enemySimulation 런타임 표 · projectileZombieBehavior MARKET_PROJECTILE_BEHAVIORS · novelZombie2Behavior · stageChiefContent).
//  - 몸(visualId)은 lib/marketZombieVisuals.js의 임시 'v8-*' 몸(이미 구운 Kenney Mini 몸 + 스7 코드 소품 + 색 칸)을
//    MiniZombieLayer가 그린다. threemini가 단계 C에서 진짜 몸으로 바꾼다.
//  - 단계 C(2026-12-05): E115 군밤은 세 알을 흩뿌린다(projectileZombieBehavior volley 'scatter'), E119 떡메 장사는 원형 내려치기 'slam'
//    (novelZombie2Behavior _stepE119)을 쓴다.
//
// 수치 규칙:
//  - 전 종 절대 HP: 스8 기존 종 배율(3.5832 = 1.2^7)을 타지 않는다. stage8.absoluteHpOverrides에도 같은 값을 둔다(Enemies.jsx stageHpOverride).
//  - HP = 스7 마을 종 × 1.2 반올림(E107 60 → E114 72 …), 밥줄 E113 = 스7 RDZ 23 × 1.2 = 27.6 → 28.
//  - 치프 E119는 판당 1번(72초 행), HP 사다리 밖. 보상 = 치프 공통(교과서 2 × 45XP + 골드 2, lib/stageChiefContent.js).
//
// 거리 단위는 월드 유닛(u). 1블록 = 4u. 시간 = 게임 시간 ms.

export const MARKET_STAGE_ID = 'stage8'
export const MARKET_FIRST_TYPE_CODE = 122
export const MARKET_LAST_TYPE_CODE = 128
export const MARKET_BOSS_ID = 'B12'
export const MARKET_BOSS_TYPE_CODE = 129

// 순서 = typeCode 122, 123, … 128. 배열 순서를 바꾸면 전부 어긋난다.
export const MARKET_TYPE_IDS = Object.freeze(['E113', 'E114', 'E115', 'E116', 'E117', 'E118', 'E119'])
export const MARKET_TYPE_CODES = Object.freeze(Object.fromEntries(MARKET_TYPE_IDS.map((id, i) => [id, MARKET_FIRST_TYPE_CODE + i])))
export const MARKET_FODDER_ID = 'E113'
export const MARKET_CHIEF_IDS = Object.freeze(['E119'])

// engine: 'chase' = E01 기본 추격 경로(스7 도로 좀비 밥줄과 같음) / 'projectile' = 투사체 좀비 공용 경로 / 'novel2' = 2차 신규 좀비 런타임.
// placeholderOf = 단계 A에서 행동·몸을 빌려 오는 기존 종(배선할 때 그 종의 파라미터 행을 복제한다).
// visualId = 임시 몸 열쇠(lib/marketZombieVisuals.js). 행동은 이 값을 읽지 않는다.
const ROWS = {
  // 밥줄. 그냥 쫓아온다. 스탯은 E01과 같다(HP만 절대 28). 모습 12가지는 단계 C(threemini).
  E113: { engine: 'chase', placeholderOf: 'E01', visualId: 'v8-shopper', role: '밥줄', nameKo: '장보기 손님 좀비',
    stats: { hp: 28, speed: 0.5225, damage: 8, scale: 1.0, xp: 4, contactDist: 0.28 } },
  // 돌진. 5.5초마다(플레이어 7u 안) 1.0초 빨간 직선 예고 → 고정 방향 7u 직진(초속 5u), 닿으면 1회 12.
  E114: { engine: 'projectile', placeholderOf: 'E107', visualId: 'v8-hand-cart', role: '돌진', nameKo: '짐수레 짐꾼 좀비',
    stats: { hp: 72, speed: 0.55, damage: 12, scale: 1.0, xp: 12, contactDist: 0.30 } },
  // 장판·포격. 9초마다 로사리 자리로 군밤(기획 최종: 3알, 착지 원 반경 0.6u × 3, 1.2u 흩어짐), 예고 1.0초, 알마다 3(2026-12-05 §14-4). 웅덩이 없음.
  // 2026-12-05 탄 사망 조정(기획 §14-2): 4.5초·8 → 6.5초·6. 몸 접촉 피해(stats.damage 8)는 그대로.
  E115: { engine: 'projectile', placeholderOf: 'E108', visualId: 'v8-chestnut', role: '장판·포격', nameKo: '군밤 장수 좀비',
    stats: { hp: 84, speed: 0.46, damage: 8, scale: 1.1, xp: 15, contactDist: 0.30 } },
  // 기습. 마네킹 앵커에 서 있다가 로사리 3u 안 → 0.85초 예고 → 2.4u 덤빔(1회 8) → 추격.
  E116: { engine: 'projectile', placeholderOf: 'E109', visualId: 'v8-mannequin', role: '기습', nameKo: '마네킹 좀비',
    stats: { hp: 60, speed: 0.7, damage: 8, scale: 1.0, xp: 10, contactDist: 0.26 } },
  // 탱크. 쌀가마를 지고 느리게 추격. 잡으면 교과서 1권 더(자기 xp).
  E117: { engine: 'novel2', placeholderOf: 'E110', visualId: 'v8-rice-sack', role: '탱크', nameKo: '쌀가마 좀비', dropBonus: { textbook: 1 },
    stats: { hp: 264, speed: 0.4, damage: 14, scale: 1.35, xp: 20, contactDist: 0.34 } },
  // 지원. 반경 3u 안 다른 풀 좀비 이동 +15%(겹쳐도 한 번). 마틸다·보스·치프 제외.
  E118: { engine: 'novel2', placeholderOf: 'E111', visualId: 'v8-megaphone', role: '지원', nameKo: '확성기 호객꾼 좀비',
    stats: { hp: 96, speed: 0.5, damage: 6, scale: 1.0, xp: 12, contactDist: 0.26 } },
  // 치프(판당 1번, 72초). 8초마다 1.25초 빨간 원 예고(반경 2.5u, 2026-12-06 1.0 → 1.25초) → 떡메로 땅 내려침: 로사리 12, 좀비 60(처치 최대 3), 주인 있는 노점 15.
  // 원형 내려치기는 새 행동('slam')이라 단계 C에서 만든다. 단계 A 자리표시는 E110처럼 단순 추격(2차 런타임 기본 추격).
  E119: { engine: 'novel2', placeholderOf: 'E110', visualId: 'v8-mallet', role: '치프', nameKo: '떡메 장사 좀비', chief: true,
    stats: { hp: 360, speed: 0.45, damage: 14, scale: 1.55, xp: 15, contactDist: 0.30 } },
}

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze)
    Object.freeze(value)
  }
  return value
}

export const MARKET_ROWS = deepFreeze(Object.fromEntries(MARKET_TYPE_IDS.map((id) => [id, {
  id, typeCode: MARKET_TYPE_CODES[id], stageId: MARKET_STAGE_ID, hpMode: 'absolute', chief: false, ...ROWS[id],
}])))

// ENEMY_STATS에 펼칠 스탯(배선할 때 Enemy.jsx가 쓴다). market: true 표식은 판별용.
export const MARKET_ZOMBIE_STATS = Object.freeze(Object.fromEntries(MARKET_TYPE_IDS.map((id) => [id, Object.freeze({
  ...MARKET_ROWS[id].stats, market: true, ...(MARKET_ROWS[id].chief ? { chief: true } : {}),
})])))

// 절대 HP 표(stage8.absoluteHpOverrides와 같은 값 — 테스트가 둘이 같은지 본다).
export const MARKET_ABSOLUTE_HP = Object.freeze(Object.fromEntries(MARKET_TYPE_IDS.map((id) => [id, MARKET_ROWS[id].stats.hp])))

// 처치 보너스 드롭(일반 종). E117 쌀가마: 교과서 1권 더.
export const MARKET_DROP_BONUS = deepFreeze(Object.fromEntries(
  MARKET_TYPE_IDS.filter((id) => MARKET_ROWS[id].dropBonus).map((id) => [id, { ...MARKET_ROWS[id].dropBonus }]),
))

export function marketIdFromCode(typeCode) {
  return Number.isInteger(typeCode) && typeCode >= MARKET_FIRST_TYPE_CODE && typeCode <= MARKET_LAST_TYPE_CODE
    ? MARKET_TYPE_IDS[typeCode - MARKET_FIRST_TYPE_CODE] : null
}
export function isMarketTypeCode(typeCode) {
  return marketIdFromCode(typeCode) !== null
}
export function isMarketId(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(MARKET_ROWS, id)
}
export function isMarketAbsoluteHp(id) {
  return isMarketId(id) && MARKET_ROWS[id].hpMode === 'absolute'
}
function marketEngineOf(typeCode) {
  const id = marketIdFromCode(typeCode)
  return id === null ? null : MARKET_ROWS[id].engine
}
// E01 기본 추격 경로를 타는 시장 종(E113 밥줄 — 스7 도로 좀비와 같은 경로).
export function isMarketChaseTypeCode(typeCode) {
  return marketEngineOf(typeCode) === 'chase'
}
// 2차 신규 좀비 런타임(novelZombie2Behavior)이 도는 시장 종(E117·E118·E119).
export function isMarketNovel2TypeCode(typeCode) {
  return marketEngineOf(typeCode) === 'novel2'
}
// 투사체 좀비 공용 경로가 도는 시장 종(E114·E115·E116).
export function isMarketProjectileTypeCode(typeCode) {
  return marketEngineOf(typeCode) === 'projectile'
}

// ── 행동 파라미터(배선할 때 엔진이 읽는다) ─────────────────────────────────────
// E114 짐수레 짐꾼 — 투사체 경로 'charge'(E107 문법, 도로 연장 없음).
export const E114_HAND_CART = Object.freeze({
  triggerDistance: 7,      // 1.75블록
  // 2026-12-05 스8 난이도 한 단계(기획 §14-4): 예고 1000 → 1300ms, 속도 5 → 4.5u/s(약한 봇 사망 원인 2위였다).
  telegraphMs: 1300,
  cooldownMs: 5500,
  dashSpeed: 4.5,          // 4.5u/s
  dashLength: 7,           // 1.75블록 → 약 1.56초
  damage: 12,              // 돌진 중 1회
  pushZombies: true,       // 길 위 좀비는 옆으로 밀림(피해 없음)
})
// E115 군밤 장수 — 투사체 경로 lob(E108 문법) + 'scatter' 세 알(단계 C, 기획 §7-2). 착지 원 셋은 확정(예고 시작)부터 착지까지 정확히 1.0초 보인다.
export const E115_CHESTNUT = Object.freeze({
  telegraphMs: 500,        // 예고(확정 → 발사)
  flightMs: 500,           // 발사 → 착지. 착지 원 노출 = 500 + 500 = 1.0초
  shots: 3,
  spreadRadius: 1.2,       // 0.3블록 — 세 알이 로사리 자리 둘레 이 반경 안에 떨어진다
  // 알마다 확정 자리에서 떨어진 거리(u). 120°씩 벌어진 세 방향, 시작 각은 슬롯·세대·확정 자리로 정한다(Math.random 없음).
  // 0.18u(0.045블록)짜리 한 알만 확정 자리를 덮는다 — 0.84u는 착지 판정 반경 0.6 + 몸 0.136 = 0.736u 밖이라 가만히 선 로사리는 한 알만 맞는다
  // (세 알 전에 한 알이 주던 피해와 같다). 움직이면 다른 원으로 들어갈 수 있다. 가장 먼 알 = spreadRadius.
  shotOffsetsU: Object.freeze([0.18, 0.84, 1.2]),
  landingRadius: 0.6,      // 0.15블록
  // 2026-12-05 탄 사망 조정(기획 §14-2, 프로브 시드 30001~): 8 → 6, 4500 → 6500ms. 스8 탄 사망 몫이 스7의 약 1.1배(150판)로 내려왔다.
  // 단계 C에서 세 알 흩뿌리기를 넣으면 한 번에 들어오는 피해가 늘어나므로 이 두 값을 다시 잰다(같은 하네스).
  // 2026-12-05 스8 난이도 한 단계(기획 §14-4): 6 → 3, 6500 → 9000ms. 프로브 봇은 착지 원을 피하지 않아 군밤이 강한 봇 사망 1위였다.
  // 2026-12-06 탄 피해 상향(Terry "적정히 어렵게 좀 상향해"): 3 → 6. 쿨다운 9000ms는 그대로.
  damagePerShot: 6,        // 런타임 적 투사체 ×2 → 맞으면 12
  puddleMs: 0,             // 웅덩이 없음
  cooldownMs: 9000,
  fireRange: 6.5,
})
// E116 마네킹 — 투사체 경로 'lurk'(E109 문법).
export const E116_MANNEQUIN = Object.freeze({
  triggerDistance: 3,      // 0.75블록
  telegraphMs: 850,
  lungeSpeed: 6,           // 6u/s × 0.4초 = 2.4u(0.6블록)
  lungeMs: 400,
  damage: 8,
})
// E118 확성기 호객꾼 — 오라(E111 문법).
export const E118_MEGAPHONE_AURA = Object.freeze({
  radius: 3,               // 0.75블록
  speedMul: 1.15,
})
// E119 떡메 장사(치프) — 행동 'slam'(단계 C, lib/novelZombie2Behavior.js _stepE119). 원형 판정.
// 원 중심 = 치프에서 로사리 쪽으로 centerAheadUnits 앞(원이 치프 발끝에서 5u까지). 기획은 중심을 적지 않았다.
// "로사리 자리 중심"은 쓸 수 없다: 탈출 인증(expansionAttackSafety — 로사리 3u/s × 예고 1.0초 = 3u)으로는 반경 2.5u + 몸·통로 0.79u = 3.29u를
// 빠져나갈 수 없어 인증이 늘 실패한다(그러면 치프가 한 번도 내려치지 않는다).
export const E119_MALLET = Object.freeze({
  firstDelayMs: 2500,
  cooldownMs: 8000,        // 예고 시작부터 다음 예고까지
  triggerDistance: 6,      // 1.5블록
  // 2026-12-06 1.0 → 1.25초(balanceqa 떡메 사망 15건 → levelmini 측정: 원 중심이 치프 앞 2.5u라 로사리가 원 한가운데에 서기 쉽고, 거기서
  //   반경 + 몸 2.69u를 사람 반응 0.25초 뒤 3u/s로 빠져나가지 못했다 — 맞은 내려침의 48%가 반응 뒤 어느 쪽으로 곧게 달려도 못 피함. 1.25초면 2%).
  telegraphMs: 1250,
  radius: 2.5,             // 0.625블록
  damage: 12,
  zombieDamage: 60,
  maxZombieHitsPerSlam: 3,
  // 구현 값(기획 표에 없음): 원 중심 = 치프 앞 2.5u(0.625블록), 내려침 판정 창 200ms, 내려친 뒤 제자리 600ms.
  centerAheadUnits: 2.5,
  slamMs: 200,
  recoverMs: 600,
  // 주인 있는 노점(HP 28 — 2026-12-09 A2 뒤 46 → 28, 15 × 2 = 30이라 이제 2번. 12-06 HP 46에서는 4번)을 부순다(기획 §7-2). **아직 적용하지 않는다** — 기획 §5-7이 "STALL_STAGE_RULES.stage8.stallDamagers(떨이 손님만)와
  // 맞출지 단계 C에서 정함"으로 열어 두었고 치프 예외라는 결정이 없다. 정해지면 이 값을 노점 담당이 읽는다.
  stallDamage: 15,
})

// 한국어 이름 정본(치프 이름표·웨이브 첫 등장 알림). 도감·조우 기록에는 넣지 않는다.
export const MARKET_LABELS_KO = Object.freeze({
  ...Object.fromEntries(MARKET_TYPE_IDS.map((id) => [id, ROWS[id].nameKo])),
  B12: '상인회장 좀비',
})
