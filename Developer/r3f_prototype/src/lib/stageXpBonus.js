// 스테이지 4~8 교과서 경험치 보너스 + 소수 경험치 carry (2026-12-12 스4~8 난이도 재조정, Level_Mini).
// 판 안에서만 쓰는 값이다 — 저장·클라우드·랭킹 형식은 하나도 바뀌지 않는다.
//
// 왜: 매 스테이지 레벨 1·연필 하나로 다시 시작하는데 잡몹 HP/XP가 S1 2.0에서 S8 7.0까지 올라,
// 150초(보스 등장)까지 도달 레벨이 뒤 스테이지일수록 떨어졌다. 보너스는 "잡몹 HP ÷ 실효 XP"를 S3(~3.0) 근처로 묶는다.
//   S4 E01 14 / (4 × 1.5)  = 2.33
//   S5 E01 17 / (4 × 1.75) = 2.43
//   S6 E19 22 / (6 × 1.25) = 2.93
//   S7 RDZ 23 / (4 × 1.75) = 3.29
//   S8 E113 28 / (4 × 2.0) = 3.50
// 잡몹 HP나 종별 XP가 바뀌면 이 표를 다시 계산한다.
//
// 적용 범위: 처치 교과서의 "종별 기본값"(드롭 시점)만. 보스·치프 고정 교과서(textbookXp)와 상점 경험치(gainXp 직접)는
// 절대 곱하지 않는다. 레벨 10부터는 1(베테랑 보스전이 너무 짧아지지 않게).
export const STAGE_XP_BONUS = Object.freeze({ stage4: 1.5, stage5: 1.75, stage6: 1.25, stage7: 1.75, stage8: 2.0 })
export const STAGE_XP_BONUS_LEVEL_CAP = 10

export function getStageXpBonus(stageId, level) {
  const bonus = Object.prototype.hasOwnProperty.call(STAGE_XP_BONUS, stageId) ? STAGE_XP_BONUS[stageId] : undefined
  if (bonus === undefined || !(level < STAGE_XP_BONUS_LEVEL_CAP)) return 1
  return bonus
}

// 0 이하(E101 복사본, 웨이브 조립기 추가 몸)는 그대로 둔다.
export function scaleKillTextbookXp(xp, stageId, level) {
  if (!(xp > 0)) return xp
  return xp * getStageXpBonus(stageId, level)
}

// applyXpMultCarry(outfitCatalog.js)를 소수 amount까지 일반화한 것. 정수 amount면 항 하나하나가 같다(mult 1 포함).
// 정수부는 그대로 주고, 정수부의 (mult-1)과 소수부 × mult를 carry에 쌓아 정수가 될 때 낸다.
const EPS = 1e-9
export function accrueXp(amount, carry, mult) {
  const whole = Math.floor(amount + EPS)
  const frac = amount - whole
  const next = carry + whole * (mult - 1) + frac * mult
  const bonus = Math.trunc(next + (next >= 0 ? EPS : -EPS))
  return { gained: whole + bonus, carry: next - bonus }
}
