// Stage 8 보스 B12 「상인회장 좀비」 '셔터 내리기'(2026-12-06, 기획 정본 Planner/stage8_market_street_plan_20261205.md §8). Level_Mini 소유.
//
// 두 가지를 한다.
//   1. 자리 정하기(순수 함수 planMarketShutter): 로사리와 탈출구 사이, 거리 구역 ②(foodAlley)·④(goodsAlley) 안(광장 제외)에
//      가로 셔터 벽 하나. 한쪽 보도 2.4u(gapUnits)는 늘 열어 둔다(셔터마다 서쪽·동쪽 번갈아). 로사리 몸에서 1.2u 안에는 내리지 않는다.
//      노점·시계탑·진열대 콜라이더와 겹치는 자리는 그 앞에서 끊는다(노점 피해 없음) — 끊고 남은 벽 길이가 4u보다 짧으면 그 줄은 쓰지 않는다.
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

// 틈 쪽 부호: 셔터마다 번갈아(짝수 회차 = 서쪽 −1부터). 그 쪽이 안 되면 반대쪽을 한 번 본다.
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
  const innerGapX = p.playerHalfXUnits - p.gapUnits
  for (const z of candidates) {
    // 벽 띠(z ± 두께/2)에 걸리는 장애물의 x 구간 — 벽은 그 앞에서 끊긴다.
    const wallCuts = boxes.filter((b) => b.z1 > z - half && b.z0 < z + half).map((b) => [b.x0, b.x1])
    // 틈을 지나는 몸이 닿는 띠(z ± (두께/2 + 몸))에 걸리는 장애물 — 틈의 빈 폭을 줄인다.
    const laneCuts = boxes.filter((b) => b.z1 > z - half - MARKET_SHUTTER_BODY_RADIUS && b.z0 < z + half + MARKET_SHUTTER_BODY_RADIUS).map((b) => [b.x0, b.x1])
    for (const side of marketShutterGapSides(at.castIndex)) {
      const g0 = side > 0 ? innerGapX : -p.playerHalfXUnits
      const g1 = side > 0 ? p.playerHalfXUnits : -innerGapX
      const freeGap = subtractIntervals(g0, g1, laneCuts)
      if (!freeGap.some(([a, b]) => b - a >= MARKET_SHUTTER_GAP_MIN_FREE - EPS)) continue
      // 닫힌 쪽은 맵 끝(±mapHalfX)까지 — 로사리 이동 한계(±7.36) 밖 가장자리 띠로 좀비가 돌아가지 못하게.
      const w0 = side > 0 ? -halfMapX : -innerGapX
      const w1 = side > 0 ? innerGapX : halfMapX
      const pieces = subtractIntervals(w0, w1, wallCuts).filter(([a, b]) => b - a >= MARKET_SHUTTER_MIN_PIECE)
      if (lengthOf(pieces) < MARKET_SHUTTER_MIN_TOTAL) continue
      return {
        z, thicknessUnits: p.thicknessUnits, gapSide: side, gapUnits: [g0, g1],
        pieces: pieces.map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]),
        durationMs: p.wallDurationMs, exitZ,
      }
    }
  }
  return null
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
// 꺼낸 거리는 벽 두께 + 몸 지름 이하(0.4 + 2 × 0.37 ≈ 1.1u, 0.28블록). 노점과 겹치면 다음 프레임 enemySimulation 위치 정리가 민다.
export const MARKET_SHUTTER_EJECT_MARGIN = 0.02   // 벽 면에서 이만큼 더 띄운다(0.005블록)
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
    const s = side || (dz >= 0 ? 1 : -1)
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
