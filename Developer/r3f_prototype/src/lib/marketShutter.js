// Stage 8 보스 B12 「상인회장 좀비」 '셔터 내리기'(2026-12-06, 기획 정본 Planner/stage8_market_street_plan_20261205.md §8). Level_Mini 소유.
//
// 두 가지를 한다.
//   1. 자리 정하기(순수 함수 planMarketShutter): 로사리와 탈출구 사이, 거리 구역 ②(foodAlley)·④(goodsAlley) 안(광장 제외)에
//      가로 셔터 벽 하나. 한쪽 보도 2.4u(gapUnits)는 늘 열어 둔다(셔터마다 서쪽·동쪽 번갈아). 로사리 몸에서 1.2u 안에는 내리지 않는다.
//      노점·시계탑·진열대 콜라이더와 겹치는 자리는 그 앞에서 끊는다(노점 피해 없음) — 끊고 남은 벽 길이가 4u보다 짧으면 그 줄은 쓰지 않는다.
//      2026-12-09(스8 배치 A2, balanceqa 셔터 새기 불합격 수정): 돈 노점은 감싸는 직사각형이 아니라 벽 띠와 실제 회전 상자가 겹치는 자리에서
//      끊는다 — 벽 끝이 노점 면에 맞닿아 틈 0(예전에는 호떡 z 5.7에서 0.36u, 리어카·따순손 z 10.2에서 0.33u가 비어 로사리(0.272u 상자)가 샜다).
//      벽 조각 위·아래 0.767u(MARKET_SHUTTER_NEAR_MISS = 꺼낸 몸이 차지하는 폭) 띠에 콜라이더가 걸리는 줄도 쓰지 않는다 — 올라오는 벽이 꺼낸 좀비가 그 틈의
//      노점에 박혀 반대편으로 빠져나갔다(벽 통과 6건 중 4건이 따순손 둘레, 줄 ⑤의 z 9.95·12.7).
//      열린 틈 안에 진열대가 걸려 몸 + 통로(1.2u)보다 좁아지는 줄도 쓰지 않는다(늘 빠져나갈 틈).
//   2. 지금 서 있는 벽 하나(모듈 상태 marketShutterLive): 동시에 1개. 내려친 순간(스냅샷 active 시작) 올라오고 wallDurationMs(6초) 뒤,
//      또는 보스가 죽거나 판이 끝나면(cancelExpansionAttack·clearExpansionAttacks) 걷힌다.
//      막힘: 로사리 = components/MarketShutterWall.jsx의 고정 Rapier 콜라이더, 풀 좀비 = Enemies.jsx가 장애물 목록 끝에 붙이는 사각형(아래
//      marketShutterObstacles), 다른 공격의 탈출 인증 = 벽 사각형을 '떠 있는 위험'으로 넘김(marketShutterHazard).
// 단위: 거리 = 월드 유닛(u), 1블록 = 4u. 시간 = 게임 시간 ms. 축: 벽은 x축에 나란하다(가로).
import { EXPANSION_STAGES } from './expansionContent.js'

export const MARKET_SHUTTER_BODY_RADIUS = 0.192        // 로사리 몸 반지름(EXPANSION_PLAYER_RADIUS와 같은 값, 0.048블록)
export const MARKET_SHUTTER_SAFE_LANE = 1.2            // 열린 틈 최소 통로(EXPANSION_SAFE_WIDTH, 0.3블록) — 여기에 몸 지름을 더한다
export const MARKET_SHUTTER_GAP_MIN_FREE = MARKET_SHUTTER_SAFE_LANE + MARKET_SHUTTER_BODY_RADIUS * 2   // 1.584u(0.396블록)
export const MARKET_SHUTTER_MIN_PIECE = 0.3            // 이보다 짧은 벽 조각은 버린다(0.075블록)
export const MARKET_SHUTTER_MIN_TOTAL = 4              // 끊고 남은 벽 합이 이보다 짧으면 그 줄은 안 쓴다(1블록)
export const MARKET_SHUTTER_STEP = 0.25                // 후보 줄 간격(0.0625블록)
export const MARKET_SHUTTER_PLAYER_HOLE_HALF = 0.6     // 내려칠 때 로사리가 줄 위에 서 있으면 그 자리만 비운다(반폭, 0.15블록)
const EPS = 1e-6

function obstacleExtentX(o) {
  const c = Math.abs(o.cosY ?? (o.rotationY ? Math.cos(o.rotationY) : 1))
  const s = Math.abs(o.sinY ?? (o.rotationY ? Math.sin(o.rotationY) : 0))
  return c * o.halfX + s * o.halfZ
}
function obstacleExtentZ(o) {
  const c = Math.abs(o.cosY ?? (o.rotationY ? Math.cos(o.rotationY) : 1))
  const s = Math.abs(o.sinY ?? (o.rotationY ? Math.sin(o.rotationY) : 0))
  return s * o.halfX + c * o.halfZ
}
// 장애물 목록을 {x0, x1, z0, z1} 축정렬 상자로(회전 장애물은 감싸는 상자). 맵 밖으로 은퇴한 장애물(부서진 노점)은 경계 밖이라 저절로 빠진다.
function obstacleBoxes(obstacles) {
  const out = []
  for (const o of obstacles ?? []) {
    if (!o || !Number.isFinite(o.x + o.z + o.halfX + o.halfZ)) continue
    const ex = obstacleExtentX(o)
    const ez = obstacleExtentZ(o)
    out.push({ x0: o.x - ex, x1: o.x + ex, z0: o.z - ez, z1: o.z + ez })
  }
  return out
}
// 장애물 → 월드 XZ 꼭짓점 4개(회전 상자 그대로). 로컬 (lx, lz) → (x + lx·c + lz·s, z − lx·s + lz·c) — 장애물 cosY/sinY와 같은 회전.
function obstacleCorners(o) {
  const c = o.cosY ?? (o.rotationY ? Math.cos(o.rotationY) : 1)
  const s = o.sinY ?? (o.rotationY ? Math.sin(o.rotationY) : 0)
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [o.x + a * o.halfX * c + b * o.halfZ * s, o.z - a * o.halfX * s + b * o.halfZ * c])
}
function obstaclePolygons(obstacles) {
  const out = []
  for (const o of obstacles ?? []) {
    if (!o || !Number.isFinite(o.x + o.z + o.halfX + o.halfZ)) continue
    out.push(obstacleCorners(o))
  }
  return out
}
// 볼록 다각형이 가로 띠 z0 ≤ z ≤ z1과 겹치는 부분의 x 구간 [x0, x1](겹치지 않으면 null). 잘린 다각형의 꼭짓점 = 띠 안 꼭짓점 + 변과 띠 경계의 교점.
export function polygonStripXRange(poly, z0, z1) {
  let x0 = Infinity
  let x1 = -Infinity
  const take = (x) => { if (x < x0) x0 = x; if (x > x1) x1 = x }
  for (let i = 0; i < poly.length; i += 1) {
    const [ax, az] = poly[i]
    const [bx, bz] = poly[(i + 1) % poly.length]
    if (az >= z0 && az <= z1) take(ax)
    for (const zb of [z0, z1]) {
      if ((az - zb) * (bz - zb) < 0) take(ax + (bx - ax) * (zb - az) / (bz - az))
    }
  }
  return x0 <= x1 ? [x0, x1] : null
}
// [a, b] 구간 목록에서 cut 구간들을 빼고 남은 조각(길이 순서 = x 오름차순).
function subtractIntervals(a, b, cuts) {
  let pieces = [[a, b]]
  for (const [c0, c1] of cuts) {
    const next = []
    for (const [p0, p1] of pieces) {
      if (c1 <= p0 || c0 >= p1) { next.push([p0, p1]); continue }
      if (c0 > p0) next.push([p0, c0])
      if (c1 < p1) next.push([c1, p1])
    }
    pieces = next
  }
  return pieces
}
const lengthOf = (pieces) => pieces.reduce((sum, [a, b]) => sum + (b - a), 0)

// 틈 쪽 부호: 셔터마다 번갈아(짝수 회차 = 서쪽 −1부터). [이번 쪽, 반대쪽] — planMarketShutter는 두 쪽 다 되는 줄만 쓴다.
export function marketShutterGapSides(castIndex) {
  const first = (castIndex ?? 0) % 2 === 0 ? -1 : 1
  return [first, -first]
}

/**
 * 셔터 벽 자리. p = 패턴 행(thicknessUnits·gapUnits·playerHalfXUnits·minPlayerGapUnits·preferAheadUnits·exitClearUnits·bossClearUnits·zones·wallDurationMs),
 * at = { stageId, playerX, playerZ, bossX, bossZ, castIndex, obstacles }. 못 찾으면 null(그 회차는 건너뛴다).
 * 돌려주는 값: { z, thicknessUnits, gapSide, gapUnits: [g0, g1], pieces: [[x0, x1], …], durationMs, exitZ }.
 */
export function planMarketShutter(p, at) {
  const stage = EXPANSION_STAGES[at?.stageId]
  const layout = stage?.layout
  if (!p || !layout?.zonesUnits || !Number.isFinite(at.playerX + at.playerZ)) return null
  const halfMapX = stage.mapHalfXUnits
  const exitZ = layout.portalAnchorUnits?.[2]
  if (!Number.isFinite(halfMapX) || !Number.isFinite(exitZ)) return null
  const half = p.thicknessUnits / 2
  const minDz = p.minPlayerGapUnits + half + MARKET_SHUTTER_BODY_RADIUS
  const dir = exitZ >= at.playerZ ? 1 : -1
  const prefer = at.playerZ + dir * p.preferAheadUnits
  const boxes = obstacleBoxes(at.obstacles)
  const polys = obstaclePolygons(at.obstacles)
  // 후보 줄: 지정 구역(②·④) 안, 로사리와 탈출구 사이, 로사리에서 minDz 이상, 탈출구에서 exitClear 이상.
  const candidates = []
  for (const name of p.zones ?? []) {
    const zone = layout.zonesUnits[name]
    if (!zone) continue
    const lo = Math.min(zone[0], zone[1]) + half
    const hi = Math.max(zone[0], zone[1]) - half
    for (let z = lo; z <= hi + EPS; z += MARKET_SHUTTER_STEP) {
      const zz = Math.round(z * 1000) / 1000
      if ((zz - at.playerZ) * dir < minDz) continue
      if ((exitZ - zz) * dir < p.exitClearUnits + half) continue
      if (Number.isFinite(at.bossZ) && Math.abs(zz - at.bossZ) < half + p.bossClearUnits) continue
      candidates.push(zz)
    }
  }
  candidates.sort((a, b) => Math.abs(a - prefer) - Math.abs(b - prefer) || a - b)
  // 2026-12-09: 서·동 번갈아 열기를 지키려고 두 쪽 다 쓸 수 있는 줄만 쓴다(한쪽만 되는 줄은 건너뛴다 — 예전에는 반대쪽으로 넘어갔다).
  const [first, second] = marketShutterGapSides(at.castIndex)
  for (const z of candidates) {
    const line = shutterLineAt(p, z, first, halfMapX, boxes, polys)
    if (line && shutterLineAt(p, z, second, halfMapX, boxes, polys)) return { ...line, durationMs: p.wallDurationMs, exitZ }
  }
  return null
}

// 한 줄(z, 틈 쪽 side)의 벽 조각. 쓸 수 없는 줄이면 null. planMarketShutter와 테스트(marketShutterLineAt)가 같은 함수를 쓴다.
function shutterLineAt(p, z, side, halfMapX, boxes, polys) {
  const half = p.thicknessUnits / 2
  const innerGapX = p.playerHalfXUnits - p.gapUnits
  // 틈을 지나는 몸이 닿는 띠(z ± (두께/2 + 몸))에 걸리는 장애물(감싸는 상자, 넉넉하게) — 틈의 빈 폭을 줄인다.
  const laneCuts = boxes.filter((b) => b.z1 > z - half - MARKET_SHUTTER_BODY_RADIUS && b.z0 < z + half + MARKET_SHUTTER_BODY_RADIUS).map((b) => [b.x0, b.x1])
  const g0 = side > 0 ? innerGapX : -p.playerHalfXUnits
  const g1 = side > 0 ? p.playerHalfXUnits : -innerGapX
  const freeGap = subtractIntervals(g0, g1, laneCuts)
  if (!freeGap.some(([a, b]) => b - a >= MARKET_SHUTTER_GAP_MIN_FREE - EPS)) return null
  // 벽 띠(z ± 두께/2)와 실제 장애물(돈 상자 그대로)이 겹치는 x 구간 — 벽은 거기서 끊겨 노점 면에 맞닿는다(틈 0).
  const wallCuts = []
  for (const poly of polys) {
    const r = polygonStripXRange(poly, z - half, z + half)
    if (r && r[1] - r[0] > 0) wallCuts.push(r)
  }
  // 닫힌 쪽은 맵 끝(±mapHalfX)까지 — 로사리 이동 한계(±7.36) 밖 가장자리 띠로 좀비가 돌아가지 못하게.
  const w0 = side > 0 ? -halfMapX : -innerGapX
  const w1 = side > 0 ? innerGapX : halfMapX
  // 아주 짧은 조각은 버리되, 두 장애물 사이를 메우는 조각(양 끝이 다 끊긴 자리)은 남긴다 — 버리면 그 자리가 구멍이 된다.
  const pieces = subtractIntervals(w0, w1, wallCuts).filter(([a, b]) => b - a >= MARKET_SHUTTER_MIN_PIECE || (a > w0 + EPS && b < w1 - EPS && b - a > EPS))
  if (lengthOf(pieces) < MARKET_SHUTTER_MIN_TOTAL) return null
  // 꺼낸 몸 검사(balanceqa 합격 기준 '벽 통과 0'): 벽이 올라올 때 꺼내질 수 있는 몸 자리(조각 x ± 몸, z ± (두께/2 + 몸)) 중
  // 콜라이더와 겹치지 않는(실제로 설 수 있는) 자리마다, 양쪽 어느 쪽으로 꺼내도(로사리 쪽이 어느 쪽이든)
  //   - 조각 안쪽(벽 끝이 노점에 맞닿아 끊긴 끝에서 몸 반지름 + MARKET_SHUTTER_GRAZE_X 밖): 꺼낸 몸이 어떤 콜라이더에도 겹치지 않는다
  //     — 벽 띠 위·아래 MARKET_SHUTTER_NEAR_MISS(꺼낸 몸이 차지하는 폭)로 스치는 노점은 여기서 걸린다(따순손 z 9.95·12.7, 리어카 z −5.55).
  //   - 끊긴 끝 바로 옆(그 노점 옆면에 붙어 선 몸): 꺼낸 몸 중심이 콜라이더 밖 MARKET_SHUTTER_GRAZE_MIN 이상 — 옆면에 살짝 스칠 수는 있어도
  //     (돈 옆면이 0.77u에서 최대 0.14u 기운다) 중심이 노점 안으로 들어가 반대편으로 밀려 나가는 일(벽 통과)은 없다. 노점 뒤에 붙어 선 몸을
  //     벽 너머(노점 안)로 꺼내는 줄도 여기서 걸린다.
  // 몸 = 밥줄 E113, 꺼낸 자리 = 띠 면 + 반지름 + 0.02u(ejectZombiesFromMarketShutter와 같은 식). 0.05u × 띠 높이 9자리(양 끝 포함) 표본.
  if (!ejectionSafe(z, half, pieces, polys, w0, w1)) return null
  return { z, thicknessUnits: p.thicknessUnits, gapSide: side, gapUnits: [g0, g1], pieces }
}

const EJECT_SAMPLE_X = 0.05
const EJECT_SAMPLE_Z = 9
export const MARKET_SHUTTER_GRAZE_X = 0.15        // 끊긴 끝 옆 스침 허용 폭(몸 반지름에 더함, 0.0375블록) — 돈 옆면 기울기 0.77u × tan 10° ≈ 0.14u
export const MARKET_SHUTTER_GRAZE_MIN = 0.05      // 스침 자리에서도 꺼낸 몸 중심은 콜라이더에서 이만큼 밖(0.0125블록)
// 점 → 볼록 다각형 거리(안이면 0).
function pointPolygonDistance(px, pz, poly) {
  let inside = true
  let m = Infinity
  for (let i = 0; i < poly.length; i += 1) {
    const [ax, az] = poly[i]
    const [bx, bz] = poly[(i + 1) % poly.length]
    const dx = bx - ax
    const dz = bz - az
    if (dx * (pz - az) - dz * (px - ax) < 0) inside = false
    const len2 = dx * dx + dz * dz
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0
    m = Math.min(m, Math.hypot(px - ax - t * dx, pz - az - t * dz))
  }
  return inside ? 0 : m
}
function nearestPolygonDistance(x, z, polys) {
  let m = Infinity
  for (const poly of polys) m = Math.min(m, pointPolygonDistance(x, z, poly))
  return m
}
// 끊긴 조각 끝(맵 끝·열린 틈 가장자리가 아닌 끝)에서 x까지 가장 가까운 거리.
function distanceToCutEnd(x, pieces, w0, w1) {
  let m = Infinity
  for (const [a, b] of pieces) {
    if (a > w0 + EPS) m = Math.min(m, Math.abs(x - a))
    if (b < w1 - EPS) m = Math.min(m, Math.abs(x - b))
  }
  return m
}
function ejectionSafe(z, half, pieces, polys, w0, w1) {
  const r = MARKET_SHUTTER_EJECT_BODY_RADIUS
  const near = polys.filter((poly) => polygonStripXRange(poly, z - half - MARKET_SHUTTER_NEAR_MISS - r, z + half + MARKET_SHUTTER_NEAR_MISS + r))
  if (!near.length) return true
  const out = half + r + MARKET_SHUTTER_EJECT_MARGIN
  for (const [a, b] of pieces) {
    const n = Math.max(1, Math.ceil((b - a + 2 * r) / EJECT_SAMPLE_X))
    for (let i = 0; i <= n; i += 1) {
      const x = a - r + (b - a + 2 * r) * i / n
      const need = distanceToCutEnd(x, pieces, w0, w1) <= r + MARKET_SHUTTER_GRAZE_X ? MARKET_SHUTTER_GRAZE_MIN : r - EPS
      for (let k = 0; k < EJECT_SAMPLE_Z; k += 1) {
        // 띠 높이 표본은 양 끝(꺼내는 범위 가장자리)을 포함한다 — 노점 뒤에 붙어 선 몸은 그 가장자리에만 설 수 있다.
        const dz = -(half + r) + 2 * (half + r) * k / (EJECT_SAMPLE_Z - 1)
        const zc = z + dz * (1 - 1e-4)
        if (nearestPolygonDistance(x, zc, near) < r - EPS) continue // 그 자리엔 몸이 설 수 없다(이미 콜라이더와 겹침)
        // 중심이 띠 밖이면 제 쪽으로만, 띠 안이면 로사리 쪽(어느 쪽이든)으로 꺼낸다(ejectZombiesFromMarketShutter와 같은 규칙).
        const up = Math.abs(dz) > half + EPS ? dz >= 0 : null
        if (up !== false && nearestPolygonDistance(x, z + out, near) < need) return false
        if (up !== true && nearestPolygonDistance(x, z - out, near) < need) return false
      }
    }
  }
  return true
}

/** 테스트용: 그 스테이지의 한 줄(z, side)을 planMarketShutter와 같은 규칙으로 본다(로사리·보스·탈출구 거리 조건은 빼고). 못 쓰면 null. */
export function marketShutterLineAt(p, stageId, z, side, obstacles) {
  const halfMapX = EXPANSION_STAGES[stageId]?.mapHalfXUnits
  if (!p || !Number.isFinite(halfMapX)) return null
  return shutterLineAt(p, z, side, halfMapX, obstacleBoxes(obstacles), obstaclePolygons(obstacles))
}
/** 테스트용: 지정 구역(②·④) 안 후보 줄 z 전부(간격 MARKET_SHUTTER_STEP). */
export function marketShutterCandidateZs(p, stageId) {
  const layout = EXPANSION_STAGES[stageId]?.layout
  const half = p.thicknessUnits / 2
  const out = []
  for (const name of p.zones ?? []) {
    const zone = layout?.zonesUnits?.[name]
    if (!zone) continue
    const lo = Math.min(zone[0], zone[1]) + half
    const hi = Math.max(zone[0], zone[1]) - half
    for (let z = lo; z <= hi + EPS; z += MARKET_SHUTTER_STEP) out.push(Math.round(z * 1000) / 1000)
  }
  return out
}

// 벽 조각 → 월드 XZ 사각형(반시계). 판정·그림·탈출 인증이 같은 사각형을 쓴다.
export function marketShutterPolygons(z, thickness, pieces) {
  const h = thickness / 2
  return pieces.map(([x0, x1], k) => {
    const poly = [[x0, z - h], [x1, z - h], [x1, z + h], [x0, z + h]]
    poly.sourceIndex = k
    return poly
  })
}

// ── 지금 서 있는 벽(동시에 1개) ─────────────────────────────────────────────────────────────────
export const marketShutterLive = {
  up: false, gameKey: -1, ownerKey: null, z: 0, thickness: 0, pieces: [], gapSide: 0,
  remainingMs: 0, durationMs: 0, version: 0,
}
let obstacleCacheBase = null
let obstacleCacheVersion = -1
let obstacleCache = null
let hazardCache = null

export function isMarketShutterUp() { return marketShutterLive.up }

// ── 벽이 좀비 위에 내려올 때(2026-12-06 balanceqa B12 측정 「셔터 벽 끼임」 불합격 수정) ──────────────────────────────
// 내려친 순간 몸(충돌 반지름)이 벽 조각 띠에 걸친 풀 좀비를 그 자리에서 벽 밖으로 꺼낸다 — 벽 안에 박힌 좀비 0.
// 구멍을 뚫지 않는다: 좀비 자리마다 ±0.6u 구멍을 내면 1.2u 틈(로사리 몸 지름 0.384u보다 넓다)이 생겨 로사리 지름길이 된다.
// 꺼내는 쪽 = 로사리 쪽(벽 뒤에 갇혀 6초 동안 벽을 미는 좀비가 생기지 않게). 로사리가 줄 위에 서 있으면(구멍 경우) 가까운 쪽.
// 단 중심이 벽 띠 밖인 몸은 늘 제 쪽(2026-12-09 — 벽 너머로 던지면 그 사이 노점을 뚫는다).
// 꺼낸 거리는 벽 두께 + 몸 지름 이하(0.4 + 2 × 0.37 ≈ 1.1u, 0.28블록). 노점과 겹치면 다음 프레임 enemySimulation 위치 정리가 민다.
export const MARKET_SHUTTER_EJECT_MARGIN = 0.02   // 벽 면에서 이만큼 더 띄운다(0.005블록)
// 꺼내는 몸 = 밥줄 E113(스8 좀비 대부분, 충돌 반지름 0.28 × 4/3 = 0.373u — enemySimulation enemyCollisionRadius와 같은 값, 0.093블록).
export const MARKET_SHUTTER_EJECT_BODY_RADIUS = 0.28 * 4 / 3
// 스침 금지 거리(2026-12-09 balanceqa — 통과 0이 합격 기준): 꺼낸 몸은 벽 띠 가장자리에서 몸 지름 + 띄움까지 차지한다
// (중심 = 띠 가장자리 + 반지름 + 0.02u). 벽 조각과 콜라이더가 이 거리 안에서 닿지 않고 스치면 꺼낸 몸이 그 콜라이더에 겹치므로 그 줄은 안 쓴다.
// = 2 × 0.373 + 0.02 ≈ 0.767u(0.19블록). 12-09 첫 수정의 0.4u로는 z −5.55(리어카 ea2 앞 0.51u) 같은 줄에서 꺼낸 몸이 노점에 겹쳤다.
// 더 큰 몸(치프 E119 반지름 0.579u 등)은 이 거리를 넘을 수 있다 — 그때는 다음 프레임 위치 정리가 민다.
export const MARKET_SHUTTER_NEAR_MISS = 2 * MARKET_SHUTTER_EJECT_BODY_RADIUS + MARKET_SHUTTER_EJECT_MARGIN
let ejectPool = null
let ejectRadiusOf = null
let ejectSkipType = null
/** refs.js가 풀 하나를 묶는다(radiusOf(typeCode) = enemyCollisionRadius, skipType(typeCode) = 장애물을 무시하는 종). */
export function bindMarketShutterZombiePool(pool, radiusOf, skipType) {
  ejectPool = pool ?? null
  ejectRadiusOf = typeof radiusOf === 'function' ? radiusOf : null
  ejectSkipType = typeof skipType === 'function' ? skipType : null
}
/**
 * 벽 조각(z, thickness, pieces)에 몸이 걸친 풀 좀비를 벽 밖으로 꺼낸다. side = +1/−1(꺼낼 쪽), 0 = 좀비마다 가까운 쪽.
 * 돌려주는 값: 꺼낸 좀비 수.
 */
export function ejectZombiesFromMarketShutter(pool, { z, thickness, pieces }, side = 0, radiusOf = ejectRadiusOf, skipType = ejectSkipType) {
  if (!pool?.active || !pieces?.length || !Number.isFinite(z)) return 0
  const half = thickness / 2
  let moved = 0
  for (let i = 0; i <= pool.highestActive; i += 1) {
    if (pool.active[i] !== 1) continue
    const type = pool.type[i]
    if (skipType?.(type)) continue
    const r = radiusOf ? (radiusOf(type) || 0) : 0
    const x = pool.posX[i]
    const dz = pool.posZ[i] - z
    if (Math.abs(dz) > half + r) continue
    if (!pieces.some(([a, b]) => x >= a - r && x <= b + r)) continue
    // 2026-12-09: 중심이 벽 띠 밖인 몸(가장자리만 띠에 걸침)은 제 쪽으로 살짝 민다 — 벽 너머로 던지면 그 사이 노점을 뚫고 지나간다
    // (노점 뒤에 붙어 선 몸이 노점 안으로 꺼내져 반대편으로 밀려 나간 '벽 통과'). 중심이 띠 안인 몸만 side(로사리 쪽)로 꺼낸다.
    const s = Math.abs(dz) > half + EPS ? (dz >= 0 ? 1 : -1) : (side || (dz >= 0 ? 1 : -1))
    const nz = z + s * (half + r + MARKET_SHUTTER_EJECT_MARGIN)
    pool.posZ[i] = nz
    if (pool.lastSafeZ) { pool.lastSafeX[i] = x; pool.lastSafeZ[i] = nz }
    if (pool.stuckMs) pool.stuckMs[i] = 0
    moved += 1
  }
  if (moved > 0) pool.markSpatialChanged?.()
  return moved
}

/** 내려친 순간 벽을 세운다. 로사리가 그 줄 위에 서 있으면(예고 중 걸어 들어옴) 그 자리 ±0.6u만 비운다(갇히거나 끼지 않게). */
export function raiseMarketShutter(plan, { gameKey = 0, ownerKey = null, playerX = NaN, playerZ = NaN } = {}) {
  if (!plan?.pieces?.length) return false
  const L = marketShutterLive
  const half = plan.thicknessUnits / 2
  let pieces = plan.pieces
  const playerOnLine = Number.isFinite(playerX + playerZ) && Math.abs(playerZ - plan.z) < half + MARKET_SHUTTER_BODY_RADIUS + 0.05
  if (playerOnLine) {
    const cut = [[playerX - MARKET_SHUTTER_PLAYER_HOLE_HALF, playerX + MARKET_SHUTTER_PLAYER_HOLE_HALF]]
    pieces = pieces.flatMap(([a, b]) => subtractIntervals(a, b, cut)).filter(([a, b]) => b - a >= MARKET_SHUTTER_MIN_PIECE)
  }
  if (!pieces.length) return false
  L.up = true
  L.gameKey = gameKey
  L.ownerKey = ownerKey
  L.z = plan.z
  L.thickness = plan.thicknessUnits
  L.pieces = pieces
  L.gapSide = plan.gapSide
  L.durationMs = plan.durationMs
  L.remainingMs = plan.durationMs
  L.version += 1
  if (ejectPool) {
    const side = playerOnLine || !Number.isFinite(playerZ) || playerZ === plan.z ? 0 : Math.sign(playerZ - plan.z)
    ejectZombiesFromMarketShutter(ejectPool, { z: L.z, thickness: L.thickness, pieces: L.pieces }, side)
  }
  return true
}
export function stepMarketShutter(deltaMs) {
  const L = marketShutterLive
  if (!L.up || !(deltaMs > 0)) return
  L.remainingMs -= deltaMs
  if (L.remainingMs <= 0) lowerMarketShutter()
}
/** ownerKey를 주면 그 보스가 세운 벽만 걷는다. */
export function lowerMarketShutter(ownerKey) {
  const L = marketShutterLive
  if (!L.up) return false
  if (ownerKey !== undefined && L.ownerKey !== ownerKey) return false
  L.up = false
  L.remainingMs = 0
  L.pieces = []
  L.ownerKey = null
  L.version += 1
  return true
}

/**
 * 풀 좀비 장애물 목록. 벽이 없으면 base 그대로(같은 참조 — 스1~7과 벽 없는 순간은 바이트 단위로 같다).
 * 벽이 있으면 base 끝에 벽 조각 사각형을 붙인 배열(벽·base가 바뀔 때만 새로 만든다).
 */
export function marketShutterObstacles(base, gameKey) {
  const L = marketShutterLive
  if (!L.up || (gameKey !== undefined && L.gameKey !== gameKey)) return base
  if (obstacleCache && obstacleCacheBase === base && obstacleCacheVersion === L.version) return obstacleCache
  const half = L.thickness / 2
  obstacleCache = Object.freeze([...(base ?? []), ...L.pieces.map(([a, b], k) => Object.freeze({
    id: `market_shutter_${k}`, type: 'marketShutter', x: (a + b) / 2, z: L.z, halfX: (b - a) / 2, halfZ: half, rotationY: 0, cosY: 1, sinY: 0,
  }))])
  obstacleCacheBase = base
  obstacleCacheVersion = L.version
  return obstacleCache
}

/** 다른 공격의 탈출 인증이 벽을 '떠 있는 위험'으로 보게 하는 가짜 스냅샷(벽이 없으면 null). */
export function marketShutterHazard() {
  const L = marketShutterLive
  if (!L.up) return null
  if (hazardCache?.version === L.version) return hazardCache
  hazardCache = { key: 'market-shutter-wall', phase: 'active', shutter: true, version: L.version, safetyPolygons: marketShutterPolygons(L.z, L.thickness, L.pieces) }
  return hazardCache
}
