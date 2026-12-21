// 실내 농구 코트 한 면의 정본 치수(FIBA Official Basketball Rules, 미터)와 맵에 맞추는 식.
// 규칙: 코트 도형은 전부 배율 하나(unit = 1 m당 월드 유닛)로만 줄인다. 가로·세로를 따로 늘리지 않는다.
// 예외는 선 폭 하나 — 0.05 m 그대로면 폰에서 안 보여 월드 유닛으로 직접 정한다(COURT_LINE_WIDTH).
// 순수 함수. 코트가 필요한 새 스테이지는 자기 맵 경계만 넘기면 된다. 긴 축 = Z.
export const FIBA = Object.freeze({
  length: 28,
  width: 15,
  centreCircleRadius: 1.8,
  keyWidth: 4.9,
  keyLength: 5.8, // 엔드라인 → 자유투 라인
  freeThrowRadius: 1.8,
  threePointRadius: 6.75, // 바스켓 중심에서
  threePointSideInset: 0.9, // 사이드라인에서 직선까지
  basketFromBaseline: 1.575,
  noChargeRadius: 1.25,
  boardFromBaseline: 1.2,
  boardWidth: 1.8,
  boardHeight: 1.05,
  boardLowerEdge: 2.9,
  boardInnerWidth: 0.59,
  boardInnerHeight: 0.45,
  rimHeight: 3.05,
  rimInnerDiameter: 0.45,
  lineWidth: 0.05,
})

// 코트 밖 띠(에이프런) 폭, 미터 — FIBA가 비워 두라는 2 m. 좁은 쪽(X)에서 코트 + 띠가 맵을 꽉 채운다.
export const COURT_APRON_M = 2
export const COURT_LINE_WIDTH = 0.11

/** 맵 반폭·반길이 → 월드 유닛 코트. 모든 길이는 FIBA 값 × unit, z 값은 가운데(0)에서 남쪽 골대까지 양수다(북쪽은 부호만 반대). */
export function fitBasketballCourt({ halfX, halfZ }, { apron = COURT_APRON_M, lineWidth = COURT_LINE_WIDTH } = {}) {
  const unit = Math.min(halfX / (FIBA.width / 2 + apron), halfZ / (FIBA.length / 2 + apron))
  const m = (metres) => metres * unit
  const halfL = FIBA.length / 2
  const threeX = FIBA.width / 2 - FIBA.threePointSideInset
  // 3점 직선이 끝나고 원호가 시작되는 곳: 바스켓에서 가운데 쪽으로 √(6.75² − 6.6²)
  const threeRise = Math.sqrt(FIBA.threePointRadius ** 2 - threeX ** 2)
  return Object.freeze({
    unit,
    lineWidth,
    halfWidth: m(FIBA.width / 2),
    halfLength: m(halfL),
    apron: m(apron),
    centreRadius: m(FIBA.centreCircleRadius),
    keyHalfWidth: m(FIBA.keyWidth / 2),
    freeThrowZ: m(halfL - FIBA.keyLength),
    freeThrowRadius: m(FIBA.freeThrowRadius),
    basketZ: m(halfL - FIBA.basketFromBaseline),
    boardZ: m(halfL - FIBA.boardFromBaseline),
    threeRadius: m(FIBA.threePointRadius),
    threeX: m(threeX),
    threeJoinZ: m(halfL - FIBA.basketFromBaseline - threeRise),
    threeAngle: Math.acos(threeX / FIBA.threePointRadius), // 원호가 직선과 만나는 각(+X 기준)
    noChargeRadius: m(FIBA.noChargeRadius),
  })
}

const LINE_LAYER = 3

/** 코트 페인트와 흰 선을 indoorFloorArt 구역 항목으로 낸다. paint = 골밑·바깥 띠, line = 선. */
export function basketballCourtZones(court, { paint, line, boards = 0.6 }) {
  const { halfWidth: W, halfLength: L, apron: A, lineWidth: w, keyHalfWidth: K, basketZ, threeRadius: R3, threeX } = court
  const painted = { pattern: 'boards', cell: boards, tint: paint, layer: 0 }
  const strip = (rect) => ({ rect, tint: line, layer: LINE_LAYER })
  const ring = (center, outer, from, to, segments) => ({ arc: true, center, inner: outer - w, outer, from, to, tint: line, layer: LINE_LAYER, segments })
  const zones = [
    // 코트 밖 띠: 네 변
    { rect: [-W - A, -L - A, W + A, -L], ...painted }, { rect: [-W - A, L, W + A, L + A], ...painted },
    { rect: [-W - A, -L, -W, L], ...painted }, { rect: [W, -L, W + A, L], ...painted },
    // 경계선은 코트 바깥에 붙는다(FIBA: 선은 코트에 들지 않는다)
    { frame: true, rect: [-W - w, -L - w, W + w, L + w], width: w, tint: line, layer: LINE_LAYER },
    // 하프라인과 센터서클
    strip([-W, -w / 2, W, w / 2]),
    ring([0, 0], court.centreRadius, 0, Math.PI * 2, 56),
  ]
  for (const dir of [-1, 1]) {
    // d = 가운데에서의 거리. 남북을 같은 식으로 뒤집는다.
    const band = (x0, d0, x1, d1) => (dir < 0 ? [x0, -d1, x1, -d0] : [x0, d0, x1, d1])
    // 가운데 쪽으로 열린 반원: 남쪽 골대는 −Z, 북쪽은 +Z를 본다.
    const facing = (a) => (dir < 0 ? [a, Math.PI - a] : [Math.PI + a, Math.PI * 2 - a])
    const ft = court.freeThrowZ
    zones.push(
      { rect: band(-K, ft, K, L), ...painted },
      strip(band(-K, ft, -K + w, L)), strip(band(K - w, ft, K, L)), strip(band(-K + w, ft, K - w, ft + w)),
      ring([0, dir * (ft + w)], court.freeThrowRadius, ...facing(0), 28),
      strip(band(-threeX, court.threeJoinZ, -threeX + w, L)), strip(band(threeX - w, court.threeJoinZ, threeX, L)),
      ring([0, dir * basketZ], R3, ...facing(court.threeAngle), 56),
      ring([0, dir * basketZ], court.noChargeRadius, ...facing(0), 24),
    )
  }
  return zones
}
