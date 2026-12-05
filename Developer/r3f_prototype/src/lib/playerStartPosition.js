export const STAGE_PLAYER_START_POSITIONS = Object.freeze({
  stage4: Object.freeze([0, 0, 7]),
  // Stage 8 「새싹 상점가」(2026-12-05 기획 §3-9): 북문 바로 안쪽 먹자골목. 첫 판매 노점 「빨간포차」 카운터 (2.75, −12.95)까지 3.4u.
  stage8: Object.freeze([0, 0, -11]),
})

export function getPlayerStartPosition(stageId) {
  return STAGE_PLAYER_START_POSITIONS[stageId] ?? [0, 0, 0]
}
