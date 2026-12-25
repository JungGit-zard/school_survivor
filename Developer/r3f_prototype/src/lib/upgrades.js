// 모든 레벨업 카드의 기계적 효과를 한 곳에서 관리한다.
// useGameStore.applyUpgrade 와 HUD.pickThree 가 함께 참조하므로
// 카드 추가/수정 시 이 파일만 고치면 양쪽이 동기화된다.

import { isUnlocked as isWeaponUnlocked } from './weaponUnlocks.js'
import { SINGLE_PROJECTILE_COOLDOWN_CARD_BONUS as SINGLE_CD } from './singleProjectileCycle.js'

export const CHIBIKO_BASE_ALL_WEAPON_BOOST = 0.1

const CHIBIKO_INCREASE_STATS = [
  'damage', 'range', 'radius', 'width', 'speed', 'orbitSpeed', 'zoneRadius',
  'strikeRadius', 'lightLength', 'lightWidth', 'durationMs', 'zoneDurationMs',
  'swingMs', 'spinDurationMs', 'knockback', 'knockbackMs', 'critChance',
]
const CHIBIKO_REDUCE_STATS = ['cooldown', 'retargetIntervalMs']

function scaleChibikoStat(value, multiplier, decimals = 3) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return value
  const factor = 10 ** decimals
  return Math.round(value * multiplier * factor) / factor
}

// 치비코의 응원 효과. 횟수·관통·체인처럼 정수 단위인 능력은 소수화하지 않고,
// 연속형 전투 능력만 강화한다. 마커로 같은 무기에 중복 적용되는 것도 막는다.
export function applyChibikoAllWeaponBoost(weapon, boost = CHIBIKO_BASE_ALL_WEAPON_BOOST) {
  if (!weapon || typeof weapon !== 'object' || weapon.chibikoBoostApplied) return weapon
  const safeBoost = Math.max(0, Number.isFinite(boost) ? boost : CHIBIKO_BASE_ALL_WEAPON_BOOST)
  const out = { ...weapon, chibikoBoostApplied: true, chibikoBoostPercent: safeBoost }
  for (const stat of CHIBIKO_INCREASE_STATS) {
    if (typeof out[stat] === 'number') out[stat] = scaleChibikoStat(out[stat], 1 + safeBoost)
  }
  for (const stat of CHIBIKO_REDUCE_STATS) {
    if (typeof out[stat] === 'number') out[stat] = scaleChibikoStat(out[stat], 1 - safeBoost, 0)
  }
  return out
}

export function removeChibikoAllWeaponBoost(weapon) {
  if (!weapon?.chibikoBoostApplied) return weapon
  const boost = weapon.chibikoBoostPercent ?? CHIBIKO_BASE_ALL_WEAPON_BOOST
  const out = { ...weapon }
  delete out.chibikoBoostApplied
  delete out.chibikoBoostPercent
  for (const stat of CHIBIKO_INCREASE_STATS) {
    if (typeof out[stat] === 'number') out[stat] = scaleChibikoStat(out[stat], 1 / (1 + boost))
  }
  for (const stat of CHIBIKO_REDUCE_STATS) {
    if (typeof out[stat] === 'number') out[stat] = scaleChibikoStat(out[stat], 1 / (1 - boost), 0)
  }
  return out
}

export function applyUpgradeWithChibikoBoost(weapon, effect, boost) {
  if (!weapon?.chibikoBoostApplied) return applyUpgradeToWeapon(weapon, effect)
  // 피해 비율 카드는 치비코가 적용된 현재 피해를 기준으로 강화해야 한다.
  if (Number.isFinite(effect.damageMultiplier)) return applyUpgradeToWeapon(weapon, effect)
  return applyChibikoAllWeaponBoost(
    applyUpgradeToWeapon(removeChibikoAllWeaponBoost(weapon), effect),
    boost ?? weapon.chibikoBoostPercent,
  )
}

// ── 레벨 곡선 정본(2026-08-15) ────────────────────────────────────────────────
// 예전에는 무기마다 데미지 카드가 정확히 1장뿐이라, 어떤 무기를 만렙까지 키워도 단일 대상
// 위력이 1.31~1.61배밖에 안 올랐다(Lv2 데미지 +30~50% / Lv3 유틸 +0% / Lv4 치명타 +3~8%).
// 그래서 피해를 주는 17종 전부에 데미지 카드를 한 장씩 더 얹고(`<무기>Power`), 두 데미지
// 카드의 합이 base damage의 약 (2.0 / 치명타·지속 성장배수 − 1)배가 되도록 스텝을 맞췄다.
//   목표: Lv1 → 도달 최대 레벨 단일 대상 DPS ≈ 2.0배.
//   base damage는 건드리지 않는다 — Lv1 시점의 무기 간 균형이 통째로 흔들린다.
// 선언 순서도 정본이다. 무기마다 데미지 카드가 맨 앞에 오게 해서 첫 레벨업이 반드시
// 체감되게 했다(예전 텀블러는 첫 카드가 tumblerCount라 Lv1→Lv2가 15.30 → 15.30이었다).
// hanako(힐·치명타 피해 보조)만 데미지 카드가 없고, chibiko는 버프 동반자라 폭을 보수적으로 잡았다(≈1.57배).
export const UPGRADE_EFFECTS = {
  pencilDamage:   { weapon: 'pencilThrow',   kind: 'damage', dmg: 1.2 },
  pencilCount:    { weapon: 'pencilThrow',   kind: 'stat',   stat: 'projectileCount', step: 1,    cap: 4 },
  pencilPower:    { weapon: 'pencilThrow',   kind: 'damage', dmg: 1.2 },
  pencilPierce:   { weapon: 'pencilThrow',   kind: 'stat',   stat: 'pierce',          step: 1,    cap: 3 },
  acquireBag:      { weapon: 'schoolBag',     kind: 'acquire', minLevel: 2 },
  bagDamage:      { weapon: 'schoolBag',     kind: 'damage', dmg: 5.2 },
  bagPower:       { weapon: 'schoolBag',     kind: 'damage', dmg: 5.2 },
  bagRadius:      { weapon: 'schoolBag',     kind: 'stat',   stat: 'range',           step: 0.08, cap: 1.067 },
  bagCrit:        { weapon: 'schoolBag',     kind: 'crit',   chanceStep: 0.02, chanceCap: 0.30 },
  acquireBoxCutter:{ weapon: 'boxCutter',      kind: 'acquire', minLevel: 2 },
  // Terry 2026-11-01: 커터칼 피해 상향 1.15→1.30→1.40 (balanceqa: 성장 2.0배 목표)
  boxCutterDamage:{ weapon: 'boxCutter',      kind: 'damage', damageMultiplier: 1.40 },
  boxCutterPower: { weapon: 'boxCutter',      kind: 'damage', damageMultiplier: 1.40 },
  boxCutterRange: { weapon: 'boxCutter',      kind: 'stat',   stat: 'range',           step: 0.08, cap: 1.755 },
  boxCutterCrit:  { weapon: 'boxCutter',      kind: 'crit',   chanceStep: 0.04, chanceCap: 0.57 },
  acquireTumbler:  { weapon: 'tumbler',       kind: 'acquire', minLevel: 2 },
  // 데미지 카드를 tumblerCount 앞으로 옮겼다. 예전 순서(count 먼저)에서는 첫 레벨업이
  // 단일 대상 기준 완전 무증가였다 — 19종 중 유일하게 "Lv1 → Lv2 +0%"인 무기였다.
  // 내구력(2026-10-30): 텀블러 카드는 전부 bonus로 텀블러당 내구력 +10(기본 40 → 만렙 80).
  tumblerDamage:  { weapon: 'tumbler',       kind: 'damage', dmg: 2.7, bonus: { stat: 'durability', step: 10 } },
  tumblerPower:   { weapon: 'tumbler',       kind: 'damage', dmg: 2.7, bonus: { stat: 'durability', step: 10 } },
  tumblerCount:   { weapon: 'tumbler',       kind: 'stat',   stat: 'count',           step: 1,    cap: 3, bonus: { stat: 'durability', step: 10 } },
  tumblerCrit:    { weapon: 'tumbler',       kind: 'crit',   chanceStep: 0.02, chanceCap: 0.2, bonus: { stat: 'durability', step: 10 } },
  acquireFlask:    { weapon: 'scienceFlask',  kind: 'acquire', minLevel: 4 },
  // 리워크(2026-07-04): 착탄 데미지 능력 절반(dmg 8→4). 모든 플라스크 레벨업은
  // bonus로 웅덩이 존 지속시간 +1초 (기획: 1레벨 5초, 레벨업마다 +1초).
  flaskDamage:    { weapon: 'scienceFlask',  kind: 'damage', dmg: 4.6, bonus: { stat: 'zoneDurationMs', step: 1000 } },
  flaskPower:     { weapon: 'scienceFlask',  kind: 'damage', dmg: 4.6, bonus: { stat: 'zoneDurationMs', step: 1000 } },
  flaskRadius:    { weapon: 'scienceFlask',  kind: 'stat',   stat: 'radius',          step: 0.18, cap: 2.4, bonus: { stat: 'zoneDurationMs', step: 1000 } },
  flaskCrit:      { weapon: 'scienceFlask',  kind: 'crit',   chanceStep: 0.02, chanceCap: 0.19, bonus: { stat: 'zoneDurationMs', step: 1000 } },
  acquireBell:     { weapon: 'bell',          kind: 'acquire', minLevel: 4 },
  bellDamage:     { weapon: 'bell',          kind: 'damage', dmg: 4.4 },
  bellPower:      { weapon: 'bell',          kind: 'damage', dmg: 4.4 },
  bellCrit:       { weapon: 'bell',          kind: 'crit',   chanceStep: 0.02, chanceCap: 0.21 },
  acquireStun:     { weapon: 'stunGun',       kind: 'acquire', minLevel: 6 },
  stunDamage:     { weapon: 'stunGun',       kind: 'damage', dmg: 7.9 },
  stunPower:      { weapon: 'stunGun',       kind: 'damage', dmg: 7.9 },
  stunChain:      { weapon: 'stunGun',       kind: 'stat',   stat: 'chainCount',      step: 1,    cap: 4 },
  stunCrit:       { weapon: 'stunGun',       kind: 'crit',   chanceStep: 0.02, chanceCap: 0.22 },
  // 오니기리·꼬마 로자리(2026-11-22 저녁 levelmini, Terry "무조건 한 화면에 1개만" · "사라지면 직후부터 대기시간" ·
  // "10초로부터 업그레이드 하면 3초까지"). 화면에 1개라 개수로는 강해지지 않는다 → **모든 카드**가
  //   대기 시간 -1.75초(최소 3초, SINGLE_CD) + 자기 효과를 준다. 어느 카드를 어떤 순서로 골라도 대기 시간은
  //   Lv1 10초 · Lv2 8.25초 · Lv3 6.5초 · Lv4 4.75초 · Lv5 3초다(손놀림·치비코가 더 줄여도 3초에서 멈춘다).
  // 사이클 = 발사체 수명 + 대기 시간. 수명은 lib/singleProjectileCycle.js 가정(첫 표적 3u + 바운스마다 1.5u,
  // 1.375u/s): 3타 4.36초 · 4타 5.45초 · 5타 6.55초. 단일 대상 = 피해 × 치명 기대값 / 사이클,
  // 군중 = 피해 × 맞히는 수 × 치명 기대값 / 사이클. 기준 경로(HUD 순서 피해→바운스→위력→치명타),
  // 예전 = 94452e62(화면 3개, 던질 때부터 쿨다운 — 사이클 = 쿨다운):
  // 오니기리(어떤 카드든 바운스 +1, 최대 5 / 바운스 카드는 +2 & 피해 +10):
  //   Lv  피해 맞힘 대기   사이클  단일/s 군중/s | 예전 피해 맞힘 쿨  단일/s 군중/s
  //   1   230  3   10.00  14.36  16.65  50.0  | 75   3  5.0  15.60  46.8
  //   2   240  4    8.25  13.70  18.21  72.9  | 95   4  5.0  19.76  79.0
  //   3   250  5    6.50  13.05  19.93  99.7  | 105  5  5.0  21.84 109.2
  //   4   260  5    4.75  11.30  23.94 119.7  | 125  5  5.0  26.00 130.0
  //   5   260  5    3.00   9.55  28.60 143.0  | 125  5  5.0  26.25 131.3  (치명 0.08→0.10)
  // 꼬마 로자리(피해 카드 +12 ×2 / 바운스 카드 +1회 & 피해 +14, 바운스 cap 9 = 기본 3 + 영구 2 + 카드 4):
  //   1   170  3   10.00  14.36  12.55  37.6  | 34   3  3.0  12.01  36.0
  //   2   182  3    8.25  12.61  15.29  45.9  | 47.7 3  3.0  16.85  50.6
  //   3   196  4    6.50  11.95  17.38  69.5  | 53.7 4  3.0  18.97  75.9
  //   4   208  4    4.75  10.20  21.61  86.4  | 67.4 4  3.0  23.81  95.3
  //   5   208  4    3.00   8.45  26.32 105.3  | 67.4 4  3.0  24.04  96.2  (치명 0.12→0.14)
  // 예전 대비 단일 대상: Lv1 +4~7% · Lv2~4 -8~9% · Lv5 +9~10%. Lv5는 Lv5 사이클(3초 + 수명)이 고정이라 피해를 깎지 않고는 맞출 수 없다(카드는 피해를
  // 내리지 않는다). 대신 어느 카드 순서로도 레벨마다 단일 대상·군중 위력이 둘 다 오른다(upgrades.test.js).
  // cap 5 = ONIGIRI_MAX_BOUNCES. 이미 5회면 오니기리 바운스 카드는 뜨지 않는다(다른 카드가 피해·대기 시간으로 계속 올린다).
  acquireOnigiri:  { weapon: 'onigiri',       kind: 'acquire', minLevel: 6 },
  onigiiriDamage: { weapon: 'onigiri',       kind: 'damage', dmg: 10, bonus: [{ stat: 'bounces', step: 1, cap: 5 }, SINGLE_CD] },
  onigiiriPower:  { weapon: 'onigiri',       kind: 'damage', dmg: 10, bonus: [{ stat: 'bounces', step: 1, cap: 5 }, SINGLE_CD] },
  onigiiriBounce: { weapon: 'onigiri',       kind: 'stat',   stat: 'bounces',         step: 2,    cap: 5, bonus: [{ stat: 'damage', step: 10 }, SINGLE_CD] },
  onigiiriCrit:   { weapon: 'onigiri',       kind: 'crit',   chanceStep: 0.02, chanceCap: 0.24, bonus: [{ stat: 'bounces', step: 1, cap: 5 }, SINGLE_CD] },
  // 치명타 cap 0.28 = 기본 0.12 + 영구 최대 0.08 + 카드 0.08(오니기리보다 기본이 높은 만큼 위로 민다).
  acquireMiniRosari: { weapon: 'miniRosari',  kind: 'acquire', minLevel: 6 },
  miniRosariDamage:  { weapon: 'miniRosari',  kind: 'damage', dmg: 12, bonus: [SINGLE_CD] },
  miniRosariPower:   { weapon: 'miniRosari',  kind: 'damage', dmg: 12, bonus: [SINGLE_CD] },
  miniRosariBounce:  { weapon: 'miniRosari',  kind: 'stat',   stat: 'bounces',         step: 1,    cap: 9, bonus: [{ stat: 'damage', step: 14 }, SINGLE_CD] },
  miniRosariCrit:    { weapon: 'miniRosari',  kind: 'crit',   chanceStep: 0.02, chanceCap: 0.28, bonus: [SINGLE_CD] },
  // 종이비행기(2026-11-25 Terry: "업그레이드는 대기시간감소와 파워 두가지"). 화면에 1대라 대수·관통 카드는 없앴다.
  // 카드는 위력(+10)과 대기 시간(-3.5초, 3초 아래로는 안 깎음) 두 장뿐이고, HUD가 무기 레벨로 돌려 보여 주므로
  // Lv2 위력 · Lv3 대기 · Lv4 위력 · Lv5 대기 순서로 나온다 → 피해 50/60/60/70/70, 대기 10/10/6.5/6.5/3초.
  // 표·근거는 weaponCatalog.js paperPlane 주석.
  acquirePaperPlane: { weapon: 'paperPlane',  kind: 'acquire', minLevel: 1 },
  paperPlanePower:    { weapon: 'paperPlane',  kind: 'damage',   dmg: 10 },
  paperPlaneCooldown: { weapon: 'paperPlane',  kind: 'cooldown', stepMs: 3500, floorMs: 3000 },
  acquireMissile:  { weapon: 'guidedMissile', kind: 'acquire', minLevel: 4 },
  missileDamage:  { weapon: 'guidedMissile', kind: 'damage', dmg: 4 },
  missilePower:   { weapon: 'guidedMissile', kind: 'damage', dmg: 4 },
  missileRadius:  { weapon: 'guidedMissile', kind: 'stat',   stat: 'radius',          step: 0.15, cap: 2.2 },
  acquireStarlink: { weapon: 'starlink',      kind: 'acquire', minLevel: 8 },
  starlinkDamage: { weapon: 'starlink',      kind: 'damage', dmg: 12 },
  starlinkPower:  { weapon: 'starlink',      kind: 'damage', dmg: 12 },
  starlinkCount:  { weapon: 'starlink',      kind: 'stat',   stat: 'strikeCount',     step: 1,    cap: 3 },
  starlinkCrit:   { weapon: 'starlink',      kind: 'crit',   chanceStep: 0.02, chanceCap: 0.23 },
  acquireCompassBlade:  { weapon: 'compassBlade',  kind: 'acquire', minLevel: 3 },
  compassBladeDamage:  { weapon: 'compassBlade',  kind: 'damage', dmg: 3.1 },
  compassBladePower:   { weapon: 'compassBlade',  kind: 'damage', dmg: 3.1 },
  compassBladeCount:   { weapon: 'compassBlade',  kind: 'stat',   stat: 'count',     step: 1,    cap: 3 },
  compassBladeCrit:    { weapon: 'compassBlade',  kind: 'crit',   chanceStep: 0.02, chanceCap: 0.21 },
  acquireUmbrellaGuard: { weapon: 'umbrellaGuard', kind: 'acquire', minLevel: 3 },
  umbrellaDamage:      { weapon: 'umbrellaGuard', kind: 'damage', dmg: 6 },
  umbrellaPower:       { weapon: 'umbrellaGuard', kind: 'damage', dmg: 6 },
  umbrellaRadius:      { weapon: 'umbrellaGuard', kind: 'stat',   stat: 'radius',    step: 0.15, cap: 1.85 },
  acquireEraserBomb:    { weapon: 'eraserBomb',    kind: 'acquire', minLevel: 4 },
  eraserDamage:        { weapon: 'eraserBomb',    kind: 'damage', dmg: 13 },
  eraserPower:         { weapon: 'eraserBomb',    kind: 'damage', dmg: 13 },
  eraserRadius:        { weapon: 'eraserBomb',    kind: 'stat',   stat: 'radius',    step: 0.19, cap: 2.1 },
  acquireLantern:       { weapon: 'studentLantern', kind: 'acquire', minLevel: 5 },
  // 2026-09-06 연출 개선: 0.15초마다 0.075 피해라 기존 초당 피해량은 유지.
  // 데미지 카드도 기존 0.065의 절반(0.0325)으로 낮춰 강화 후 총 피해량만 동일하게 맞춘다.
  lanternDamage:       { weapon: 'studentLantern', kind: 'damage', dmg: 0.0325 },
  lanternDuration:     { weapon: 'studentLantern', kind: 'stat',   stat: 'durationMs', step: 1000, cap: 7000 },
  lanternCrit:         { weapon: 'studentLantern', kind: 'crit',   chanceStep: 0.02, chanceCap: 0.19 },
  acquireChibiko:       { weapon: 'chibiko',       kind: 'acquire', minLevel: 8 },
  // 치비코는 스스로 때리기보다 보유 무기 전체를 10% 올려주는 동반자다. 데미지 카드를 주되
  // 성장폭 목표는 2.0배가 아니라 ≈1.57배로 낮게 잡는다(전 무기 버프와 이중 계상되기 때문).
  chibikoDamage:        { weapon: 'chibiko',       kind: 'damage', dmg: 0.6 },
  chibikoCrit:          { weapon: 'chibiko',       kind: 'crit',   chanceStep: 0.02, chanceCap: 0.21 },
  acquireHanako:        { weapon: 'hanako',        kind: 'acquire', requiresActiveWeapon: 'chibiko', skipAccountUnlock: true },
  // Terry 2026-10-31: 카드 1종 × 4장 = Lv5. 회복 %(잃은 HP 기준) +1%, 치명타 피해 +5%.
  // 실제 비율은 hanako.js getHanakoHealRatio/getHanakoCritRatio(level)가 정본이고 healPercent는 회복 비율을 따라간다.
  hanakoUpgrade:        { weapon: 'hanako',        kind: 'stat',   stat: 'healPercent', step: 0.01, cap: 0.19, requiresActiveWeapon: 'chibiko' }, // 하나코는 치비코가 있어야 움직인다
  acquireInucon:        { weapon: 'inucon',        kind: 'acquire', minLevel: 8 },
  inuconHeal:           { weapon: 'inucon',        kind: 'stat',   stat: 'healPercent', step: 0.004, cap: 0.036 },
  inuconPushRadius:     { weapon: 'inucon',        kind: 'stat',   stat: 'pushRadius',  step: 0.1,  cap: 1.25 },
  inuconKnockback:      { weapon: 'inucon',        kind: 'stat',   stat: 'knockback',   step: 0.4,  cap: 4.4, bonus: { stat: 'knockbackMs', step: 20 } },
  // 바이키티 커터칼 — 커터칼을 런 중 보유해야만 카드가 뜬다(하나코/치비코와 같은 배선).
  // 계정 해금 게이트(weaponUnlocks)는 쓰지 않으므로 skipAccountUnlock: true.
  acquireBikittyCutter: { weapon: 'bikittyCutter', kind: 'acquire', minLevel: 6, requiresActiveWeapon: 'boxCutter', skipAccountUnlock: true },
  // 사용자 확정: 각 피해 카드가 현재 피해의 15%를 적용한다.
  bikittyCutterDamage: { weapon: 'bikittyCutter', kind: 'damage', damageMultiplier: 1.15 },
  bikittyCutterPower:  { weapon: 'bikittyCutter', kind: 'damage', damageMultiplier: 1.15 },
  bikittyCutterRange:  { weapon: 'bikittyCutter', kind: 'stat',   stat: 'segmentRangeStep', step: 0.02, cap: 0.28 },
  bikittyCutterCrit:   { weapon: 'bikittyCutter', kind: 'crit',   chanceStep: 0.02, chanceCap: 0.50 },
  // 선긋기 — 30cm 자 + 커터칼을 런 중 둘 다 보유해야만 카드가 뜬다. 단수형으로는 표현할 수
  // 없어 requiresActiveWeapons(복수형 배열)를 여기서 처음 쓴다. 계정 해금 게이트는 우회한다.
  acquireLineDraw:   { weapon: 'lineDraw', kind: 'acquire', minLevel: 8, requiresActiveWeapons: ['schoolBag', 'boxCutter'], skipAccountUnlock: true },
  // 선긋기 DPS의 41%는 잔류 절단선(lineCrossDamage 14)이라 직격 피해만 올리면 성장이 막힌다.
  // 데미지 카드가 절단선 피해도 함께 올리도록 bonus를 붙였다(플라스크 존 지속 +1초와 같은 배선).
  lineDrawDamage:    { weapon: 'lineDraw', kind: 'damage', dmg: 6.4, bonus: { stat: 'lineCrossDamage', step: 4.5 } },
  lineDrawPower:     { weapon: 'lineDraw', kind: 'damage', dmg: 6.4, bonus: { stat: 'lineCrossDamage', step: 4.5 } },
  lineDrawDuration:  { weapon: 'lineDraw', kind: 'stat',   stat: 'lineDurationMs', step: 400, cap: 4000 },
  lineDrawCrit:      { weapon: 'lineDraw', kind: 'crit',   chanceStep: 0.02, chanceCap: 0.45 },
  acquireSharkMissile:  { weapon: 'sharkMissile',  kind: 'acquire', minLevel: 8 },
  sharkMissileDamage:  { weapon: 'sharkMissile',  kind: 'damage', dmg: 10.4 },
  sharkMissilePower:   { weapon: 'sharkMissile',  kind: 'damage', dmg: 10.4 },
  sharkMissileRadius:  { weapon: 'sharkMissile',  kind: 'stat',   stat: 'radius',    step: 0.2, cap: 2.6 },
  moveSpeed:      { kind: 'player', stat: 'speed', capMultiplier: 1.8 },
  maxHealth:      { kind: 'player' },
}

// Endless-mode hack-and-slash rule: carry up to 10 small/fun weapons per run.
export const MAX_OWNED_WEAPONS = 10
const MAX_WEAPON_LEVEL = 5
export const LEVELUP_CHOICE_COUNT = 4

function getDefaultChoiceGroupKey(key) {
  const effect = UPGRADE_EFFECTS[key]
  return effect?.weapon ? `weapon:${effect.weapon}` : `nonWeapon:${key}`
}

function uniqueKeys(keys) {
  return [...new Set(Array.isArray(keys) ? keys.filter((key) => typeof key === 'string') : [])]
}

// 런 단위 획득 카드 공정 노출기.
// exposedAcquireKeys는 이번 cycle에서 이미 화면에 표시된 획득 카드의 ledger다.
// 선택되어 active가 된 카드는 ledger에 남으므로 다음 화면이 아직 미노출인 획득 카드를 건너뛰지 않는다.
export function selectSequentialLevelupChoices({
  orderedKeys,
  availableKeys,
  pendingGuaranteedKeys = [],
  exposedAcquireKeys = [],
  weaponCycleIds = [],
  rotationWeaponIds = [],
  ownedWeaponCycleIds = [],
  ownedRotationWeaponIds = [],
  ownedGuaranteeFallbackWeaponIds = [],
  choiceCount = LEVELUP_CHOICE_COUNT,
  isAcquireKey = (key) => UPGRADE_EFFECTS[key]?.kind === 'acquire',
  getChoiceGroupKey = getDefaultChoiceGroupKey,
  getWeaponCycleId = (key) => UPGRADE_EFFECTS[key]?.weapon ?? null,
  allowWeaponCycleRepeatFallback = false,
} = {}) {
  const ordered = uniqueKeys(orderedKeys)
  const availableSet = new Set(uniqueKeys(availableKeys).filter((key) => ordered.includes(key)))
  const limit = Number.isInteger(choiceCount) && choiceCount > 0 ? choiceCount : LEVELUP_CHOICE_COUNT
  const eligibleAcquireKeys = ordered.filter((key) => availableSet.has(key) && isAcquireKey(key))
  const priorExposed = uniqueKeys(exposedAcquireKeys)
  const unseenAcquireKeys = eligibleAcquireKeys.filter((key) => !priorExposed.includes(key))
  const cycleWrapped = eligibleAcquireKeys.length > 0 && priorExposed.length > 0 && unseenAcquireKeys.length === 0
  const cycleExposed = cycleWrapped ? [] : priorExposed
  const eligibleUnseenAcquireKeys = eligibleAcquireKeys.filter((key) => !cycleExposed.includes(key))
  const pending = uniqueKeys(pendingGuaranteedKeys)
  const pendingSet = new Set(pending)
  const availableWeaponCycleIds = uniqueKeys(ordered
    .filter((key) => availableSet.has(key))
    .map((key) => getWeaponCycleId(key)))
  const eligibleWeaponCycleIds = uniqueKeys(rotationWeaponIds).length > 0
    ? uniqueKeys(rotationWeaponIds)
    : availableWeaponCycleIds
  const priorWeaponCycleIds = uniqueKeys(weaponCycleIds)
    .filter((weaponId) => eligibleWeaponCycleIds.includes(weaponId))
  const weaponCycleWrapped = eligibleWeaponCycleIds.length > 0
    && priorWeaponCycleIds.length === eligibleWeaponCycleIds.length
  const activeWeaponCycleIds = weaponCycleWrapped ? [] : priorWeaponCycleIds
  const activeWeaponCycleSet = new Set(activeWeaponCycleIds)
  const availableOwnedWeaponIds = uniqueKeys(ordered
    .filter((key) => availableSet.has(key) && !isAcquireKey(key))
    .map((key) => getWeaponCycleId(key)))
  const availableOwnedRotationIds = uniqueKeys(ownedRotationWeaponIds)
    .filter((weaponId) => availableOwnedWeaponIds.includes(weaponId))
  // Terry 2026-11-25: 슬롯이 꽉 찼을 때 보유 강화 예약 칸이 연필이면 나머지 세 칸이 전부 획득(=버리기)
  // 카드가 되어 "연필 아니면 버리기"만 남는다. fallback 무기(연필)는 다른 보유 무기가 하나도 강화
  // 불가일 때만 예약 칸을 받는다. 연필은 일반 칸에서는 여전히 나올 수 있다.
  const fallbackOwnedSet = new Set(uniqueKeys(ownedGuaranteeFallbackWeaponIds))
  const preferredOwnedRotationIds = availableOwnedRotationIds.filter((weaponId) => !fallbackOwnedSet.has(weaponId))
  const eligibleOwnedWeaponIds = preferredOwnedRotationIds.length > 0
    ? preferredOwnedRotationIds
    : availableOwnedRotationIds
  const priorOwnedWeaponCycleIds = uniqueKeys(ownedWeaponCycleIds)
    .filter((weaponId) => eligibleOwnedWeaponIds.includes(weaponId))
  const ownedCycleWrapped = eligibleOwnedWeaponIds.length > 0
    && priorOwnedWeaponCycleIds.length === eligibleOwnedWeaponIds.length
  const activeOwnedWeaponCycleIds = ownedCycleWrapped ? [] : priorOwnedWeaponCycleIds
  const activeOwnedWeaponCycleSet = new Set(activeOwnedWeaponCycleIds)
  const choiceKeys = []
  const displayedGuaranteedKeys = []
  const usedGroups = new Set()

  const tryAdd = (key, guaranteed = false, { ignoreWeaponCycle = false } = {}) => {
    if (choiceKeys.length >= limit || !availableSet.has(key) || choiceKeys.includes(key)) return false
    const groupKey = getChoiceGroupKey(key)
    if (usedGroups.has(groupKey)) return false
    const weaponCycleId = getWeaponCycleId(key)
    if (!ignoreWeaponCycle && weaponCycleId && activeWeaponCycleSet.has(weaponCycleId)) return false
    usedGroups.add(groupKey)
    choiceKeys.push(key)
    if (guaranteed) displayedGuaranteedKeys.push(key)
    return true
  }

  // One available owned-weapon upgrade is reserved before acquisition and general cards.
  // This ledger is deliberately independent from the other three displayed cards.
  const ownedGuaranteeWeaponId = eligibleOwnedWeaponIds.find((weaponId) => !activeOwnedWeaponCycleSet.has(weaponId))
  const ownedGuaranteeKey = ownedGuaranteeWeaponId == null ? null : ordered.find((key) => (
    availableSet.has(key)
    && !isAcquireKey(key)
    && getWeaponCycleId(key) === ownedGuaranteeWeaponId
  ))
  const displayedOwnedWeaponCycleIds = []
  if (ownedGuaranteeKey && tryAdd(ownedGuaranteeKey, pendingSet.has(ownedGuaranteeKey), { ignoreWeaponCycle: true })) {
    displayedOwnedWeaponCycleIds.push(ownedGuaranteeWeaponId)
  }

  for (const key of pending) tryAdd(key, true)

  for (const key of eligibleUnseenAcquireKeys) {
    if (pendingSet.has(key)) continue
    tryAdd(key)
  }

  // 획득 후보가 4개 미만일 때만 안정된 선언 순서의 일반 강화로 빈 칸을 채운다.
  for (const key of ordered) {
    if (choiceKeys.length >= limit) break
    if (!availableSet.has(key) || isAcquireKey(key) || pendingSet.has(key)) continue
    tryAdd(key)
  }

  // If the fair weapon-rotation ledger filters too many groups, fill the card row anyway.
  // Endless mode values a full 4-card level-up screen more than a perfectly strict cycle.
  if (allowWeaponCycleRepeatFallback && choiceKeys.length < limit) {
    for (const key of ordered) {
      if (choiceKeys.length >= limit) break
      if (!availableSet.has(key) || pendingSet.has(key)) continue
      tryAdd(key, false, { ignoreWeaponCycle: true })
    }
  }

  const selectedAcquireKeys = choiceKeys.filter((key) => isAcquireKey(key))
  const nextExposedAcquireKeys = uniqueKeys([...cycleExposed, ...selectedAcquireKeys])
  const nextWeaponCycleIds = uniqueKeys([
    ...activeWeaponCycleIds,
    ...choiceKeys.map((key) => getWeaponCycleId(key)),
  ])
  const nextOwnedWeaponCycleIds = uniqueKeys([
    ...activeOwnedWeaponCycleIds,
    ...displayedOwnedWeaponCycleIds,
  ])
  return {
    choiceKeys,
    nextExposedAcquireKeys,
    displayedGuaranteedKeys,
    cycleWrapped,
    weaponCycleWrapped,
    nextWeaponCycleIds,
    nextOwnedWeaponCycleIds,
  }
}

const bumpLevel = (wpn) => Math.min(MAX_WEAPON_LEVEL, (wpn.level ?? 1) + 1)

export function applyUpgradeToWeapon(wpn, effect) {
  if (effect.kind === 'acquire') return { ...wpn, active: true, level: 1 }
  // bonus: 주 효과와 별개로 함께 오르는 부가 스탯 (예: 플라스크 존 지속시간 +1s/레벨). 항목 1개 또는 배열.
  // bonus.cap이 있으면 그 값을 넘지 않고(예: 오니기리 바운스 최대 5), bonus.floor가 있으면 그 아래로
  // 내려가지 않는다(예: 오니기리·꼬마 로자리 대기 시간 최소 3초).
  const withBonus = (w) => {
    if (!effect.bonus) return w
    let out = w
    for (const bonus of Array.isArray(effect.bonus) ? effect.bonus : [effect.bonus]) {
      const value = (out[bonus.stat] ?? 0) + bonus.step
      out = { ...out, [bonus.stat]: Math.max(bonus.floor ?? Number.NEGATIVE_INFINITY, Math.min(bonus.cap ?? Number.POSITIVE_INFINITY, value)) }
    }
    return out
  }
  if (effect.kind === 'damage') return withBonus({
    ...wpn,
    damage: Number.isFinite(effect.damageMultiplier) ? wpn.damage * effect.damageMultiplier : wpn.damage + effect.dmg,
    level: bumpLevel(wpn),
  })
  if (effect.kind === 'stat')   return withBonus({ ...wpn, [effect.stat]: Math.min(effect.cap, (wpn[effect.stat] ?? 0) + effect.step), level: bumpLevel(wpn) })
  // 대기 시간 카드: stepMs만큼 줄이되 floorMs 아래로는 내리지 않는다(종이비행기).
  if (effect.kind === 'cooldown') return withBonus({ ...wpn, cooldown: Math.max(effect.floorMs, (wpn.cooldown ?? 0) - effect.stepMs), level: bumpLevel(wpn) })
  if (effect.kind === 'crit') return withBonus({
    ...wpn,
    critChance: Math.min(effect.chanceCap, (wpn.critChance ?? 0) + effect.chanceStep),
    level: bumpLevel(wpn),
  })
  return wpn
}

// 무기 10칸이 찼을 때 새 무기를 받으려고 버릴 수 있는 무기인가. 새 무기가 요구하는 짝(하나코–치비코, 바이키티–커터칼,
// 선긋기–자·커터칼)을 버리면 새 무기를 받을 수 없다 — 예전에는 버린 무기만 사라지고 아무것도 받지 못했다.
export function canDiscardForUpgrade(effect, discardId, level, weapons, player = null) {
  return !!weapons[discardId]?.active
    && isUpgradeAvailable(effect, level, { ...weapons, [discardId]: { ...weapons[discardId], active: false } }, player)
}

export function isUpgradeAvailable(effect, level, weapons, player = null) {
  if (!effect) return true
  if (effect.kind === 'player') {
    if (effect.stat === 'speed' && player?.baseSpeed) {
      return player.speed < player.baseSpeed * effect.capMultiplier
    }
    return true
  }
  const wpn = weapons[effect.weapon]
  if (effect.requiresActiveWeapon && !weapons[effect.requiresActiveWeapon]?.active) return false
  if (effect.kind === 'acquire') {
    if (wpn?.active) return false
    // 복수형: 나열된 무기를 런 중 "전부" 보유해야 한다. 단수형 requiresActiveWeapon과 독립이며
    // 둘 다 있으면 둘 다 만족해야 한다. 선긋기(자 + 커터칼)가 첫 사용처다.
    if (effect.requiresActiveWeapons
      && !effect.requiresActiveWeapons.every((id) => weapons[id]?.active)) return false
    // 계정 해금 게이트: starter는 isWeaponUnlocked가 항상 true, 그 외는 weaponUnlocks 디스크 상태.
    // 계정 해금과 최소 레벨을 만족한 획득 카드는 full-cap에서도 교체 후보로 표시한다.
    // 실제 활성 무기 수는 교체 확정 시 기존 무기 하나를 제거해 MAX_OWNED_WEAPONS로 유지한다.
    const accountUnlockedAcquire = effect.skipAccountUnlock || isWeaponUnlocked(effect.weapon)
    if (!accountUnlockedAcquire) return false
    if (effect.minLevel != null && level < effect.minLevel) return false
    const ownedCount = Object.values(weapons).filter((w) => w.active).length
    return ownedCount <= MAX_OWNED_WEAPONS
  }
  if (effect.minLevel != null && level < effect.minLevel) return false
  if (!wpn?.active) return false
  if ((wpn.level ?? 0) >= MAX_WEAPON_LEVEL) return false
  if (effect.kind === 'stat') return (wpn[effect.stat] ?? 0) < effect.cap
  if (effect.kind === 'crit') return (wpn.critChance ?? 0) < effect.chanceCap
  if (effect.kind === 'cooldown') return (wpn.cooldown ?? 0) > effect.floorMs
  return true
}
