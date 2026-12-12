// B11 레벨테스트(b11_p2) 펜 일정 — 순수 함수(three·React 없음). 2026-12-13 QA 수정(plan_v2 W4).
// 소품(B11.js — 빨간 펜·긋는 중인 잉크 획)과 바닥 시험지 글자(bossSpecialTelegraphs.js buildTestGrid의 X·O 텍스처)가
// 같은 일정을 읽는다 → 칸의 X·O는 펜이 그 칸에 닿을 때 나타난다(예전엔 예고 시작부터 다 보여 펜이 하는 일이 안 보였다).
// 일정은 스냅샷 값(hits[0].strikeAtMs · windupMs · gridXCells · cellOffsetsUnits · safetyPolygons · safetyBounds)에서만 나온다.
// 모든 X는 마지막 획 끝(타격 150ms 전)에 다 보인다(plan_v2 공통 규칙 5).

export const B11_PEN_SCHEDULE = Object.freeze({
  startFrac: 0.08, // 예고의 8% 지점에서 첫 획을 시작한다.
  finishLeadMs: 150, // 마지막 획은 타격 150ms 전에 끝난다.
  oPopMs: 120, // 안전 칸 O가 톡 튀어나오는 시간.
  maxXCells: 5,
  gridCells: 9,
})

/** 레벨테스트 피해 시각 = hits[0].strikeAtMs(없으면 windupMs). */
export function b11GridStrikeMs(snapshot) {
  const h = snapshot?.hits?.[0]
  return h && Number.isFinite(h.strikeAtMs) ? h.strikeAtMs : snapshot?.windupMs
}

/** 레벨테스트 펜 일정: 첫 획 시작·마지막 획 끝(타격 150ms 전). */
export function b11PenPlan(windupMs, out = { startMs: 0, endMs: 0 }) {
  out.startMs = windupMs * B11_PEN_SCHEDULE.startFrac
  out.endMs = windupMs - B11_PEN_SCHEDULE.finishLeadMs
  return out
}

// 점 하나가 다각형 안인가(짝홀, 할당 없음). poly = [[x, z], …].
function pointInPolygon(poly, x, z) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const xi = poly[i][0]; const zi = poly[i][1]; const xj = poly[j][0]; const zj = poly[j][1]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-12) + xi) inside = !inside
  }
  return inside
}
/** 스냅샷 판정 다각형(장애물·맵 끝으로 잘린 것) 안인가. 다각형이 없으면 막지 않는다. */
export function b11InsideSafety(snapshot, x, z) {
  const polys = snapshot.safetyPolygons
  if (!polys || polys.length === 0) return true
  for (let i = 0; i < polys.length; i += 1) if (polys[i].length >= 3 && pointInPolygon(polys[i], x, z)) return true
  return false
}

/** 칸 순서 결과 그릇(마운트·빌드 때 한 번 만든다). penSlot[칸] = 펜이 긋는 순번(−1 = 펜이 안 긋는 칸), safeSlot[칸] = O 순번. */
export function createB11GridOrder() {
  return { penSlot: new Int8Array(B11_PEN_SCHEDULE.gridCells), penCount: 0, safeSlot: new Int8Array(B11_PEN_SCHEDULE.gridCells), safeCount: 0 }
}

/**
 * 칸 번호(0~8, bossSpecials.testGridCellOffset 순서) → 펜 순번. 할당 없음(out을 채운다).
 * X 칸: cellOffsetsUnits 순서(= gridXCells 순서 = 피해 칸)대로, 판정 다각형 안(맵 끝으로 잘려 채움이 없는 칸은 건너뜀)만 최대 5칸.
 * 안전 칸: 0~8 중 X가 아니고 맵 안인 칸.
 */
export function b11GridOrder(snapshot, out) {
  out.penSlot.fill(-1)
  out.safeSlot.fill(-1)
  out.penCount = 0
  out.safeCount = 0
  const ox = snapshot.originXZ[0]; const oz = snapshot.originXZ[1]
  const cell = snapshot.gridCellUnits
  const xs = snapshot.gridXCells
  const offsets = snapshot.cellOffsetsUnits
  const xCount = xs && offsets ? Math.min(xs.length, offsets.length) : 0
  for (let k = 0; k < xCount && out.penCount < B11_PEN_SCHEDULE.maxXCells; k += 1) {
    const i = xs[k]
    if (!(i >= 0 && i < B11_PEN_SCHEDULE.gridCells)) continue
    if (!b11InsideSafety(snapshot, ox + offsets[k][0], oz + offsets[k][1])) continue
    out.penSlot[i] = out.penCount
    out.penCount += 1
  }
  const bounds = snapshot.safetyBounds
  for (let i = 0; i < B11_PEN_SCHEDULE.gridCells; i += 1) {
    let isX = false
    for (let k = 0; k < xCount; k += 1) if (xs[k] === i) { isX = true; break }
    if (isX) continue
    // 칸 번호 → 가운데(bossSpecials.testGridCellOffset과 같은 식).
    const cx = ox + ((i % 3) - 1) * cell; const cz = oz + (Math.floor(i / 3) - 1) * cell
    if (bounds && (Math.abs(cx) > bounds.halfX || Math.abs(cz) > bounds.halfZ)) continue
    out.safeSlot[i] = out.safeCount
    out.safeCount += 1
  }
  return out
}

/** X 칸 k(펜 순번)의 두 획이 다 그어지는 시각. 펜이 안 긋는 X 칸(k < 0)은 마지막 획 끝(타격 150ms 전)에 보인다. */
export function b11XCellDoneMs(plan, k, n) {
  if (k < 0 || n <= 0) return plan.endMs
  return plan.startMs + ((plan.endMs - plan.startMs) * (k + 1)) / n
}

/** 안전 칸 O j(순번)가 튀어나오기 시작하는 시각. 순번이 없으면 마지막 획 끝. */
export function b11SafeCellPopMs(plan, j, count) {
  if (j < 0 || count <= 0) return plan.endMs
  return plan.startMs + ((plan.endMs - plan.startMs) * (j + 0.5)) / count
}

/** O 팝 배율(0 = 아직): 0 → 1.15 → 1(oPopMs 동안). */
export function b11OPopScale(t, popMs) {
  const v = (t - popMs) / B11_PEN_SCHEDULE.oPopMs
  if (v < 0) return 0
  if (v >= 1) return 1
  return v < 0.6 ? (v / 0.6) * 1.15 : 1.15 - ((v - 0.6) / 0.4) * 0.15
}
