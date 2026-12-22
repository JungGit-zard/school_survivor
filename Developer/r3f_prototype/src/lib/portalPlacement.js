import * as THREE from 'three'
import { getStageBounds, getStageConfig } from './stageConfig.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { getStageObjectColliderParts, getStageObjectColliders } from '../components/StageObjects/stageObjectColliders.js'
import { getStageObjectPlacements } from '../components/StageObjects/stageObjectPlacements.js'
import { getChristmasDecorPortalObstacles } from './christmasSeason.js'

// Player.jsx: axis-aligned, rotation-locked CuboidCollider [0.136, 0.32, 0.136].
// Expand actual transformed collider parts by this footprint, not prop origins.
const PLAYER_HALF_XZ = 0.136
const CONTACT_MARGIN = 0.02
const MAP_INSET = 3
const MIN_DIST_FROM_PLAYER = 5
const MIN_DIST_FROM_OBSTACLE = 2
// 출구 고리 반지름(components/EscapePortal.jsx PORTAL_RADIUS 1.5u)과 같은 값.
export const PORTAL_RING_RADIUS_UNITS = 1.5
// 부서지는 노점·리어카 콜라이더 상자에서 출구 중심까지 최소 거리 = 고리 반지름 + 로사리 반폭(1.636u = 0.409블록).
export const PORTAL_BREAKABLE_CLEARANCE_UNITS = PORTAL_RING_RADIUS_UNITS + PLAYER_HALF_XZ
// 앵커가 있는 스테이지(Stage 5 중앙 현관)의 좌우 대체 후보 간격(u). 2.5u = 0.625블록.
const ANCHOR_SIDE_OFFSET = 2.5

export function getPortalPlacementBounds(stageId) {
  const { halfX, halfZ } = getStageBounds(stageId)
  const movement = getPlayerMovementBounds(stageId)
  return {
    minX: Math.max(-halfX + MAP_INSET, movement.minX + CONTACT_MARGIN),
    maxX: Math.min(halfX - MAP_INSET, movement.maxX - CONTACT_MARGIN),
    minZ: Math.max(-halfZ + MAP_INSET, movement.minZ + CONTACT_MARGIN),
    maxZ: Math.min(halfZ - MAP_INSET, movement.maxZ - CONTACT_MARGIN),
  }
}

// 콜라이더 파트들의 월드 AABB(회전 상자는 모서리까지 덮는 보수적 상자) — padding만큼 넓힌다.
function colliderPartBoxes({ position, rotation, parts }, padding) {
  const root = new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
    new THREE.Vector3(1, 1, 1),
  )
  return parts.map((part) => {
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(...part.position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...part.rotation)),
      new THREE.Vector3(1, 1, 1),
    )
    const [x, y, z] = part.args
    const box = new THREE.Box3(new THREE.Vector3(-x, -y, -z), new THREE.Vector3(x, y, z))
      .applyMatrix4(root.clone().multiply(local))
    return { minX: box.min.x - padding, maxX: box.max.x + padding,
      minZ: box.min.z - padding, maxZ: box.max.z + padding }
  })
}

export function getPortalBlockers(stageId) {
  return getStageObjectColliders(stageId).flatMap((collider) => colliderPartBoxes(collider, PLAYER_HALF_XZ + CONTACT_MARGIN))
}

// 부서지는 노점·리어카(placement.breakable — 스3·스6 리어카, 스7 노점, 스8 주인 있는 노점) 콜라이더 상자(넓히지 않음).
// 이들은 getStageObjectColliders에서 빠지고(로사리 콜라이더를 노점 컴포넌트가 따로 가진다) 원점 2u 규칙만으로는 상자(반폭 0.8 × 1.25 등)를
// 못 덮어, 2026-12-06 balanceqa 실측 스3 출구 고리가 리어카와 3.1% 겹쳤고 가장 가까운 중심은 콜라이더에서 0.56u(빨려 들어가기 0.6u 안)였다.
export function getPortalBreakableBoxes(stageId) {
  return getStageObjectPlacements(stageId)
    .filter((placement) => placement.breakable === true)
    .flatMap((placement) => colliderPartBoxes({
      position: placement.position,
      rotation: Array.isArray(placement.rotation) ? placement.rotation : [0, placement.rotation ?? 0, 0],
      parts: getStageObjectColliderParts(placement),
    }, 0))
}

// 출구 중심 ↔ 상자 거리(상자 안이면 0).
export function distanceToPortalBox(x, z, box) {
  return Math.hypot(Math.max(0, box.minX - x, x - box.maxX), Math.max(0, box.minZ - z, z - box.maxZ))
}

// A conservative swept square: rejects rotated-box AABB corners too, but can
// never accept a route through a real collider. All work happens once on spawn.
export function isPortalSegmentClear(from, to, blockers) {
  return !blockers.some((box) => {
    let enter = 0
    let exit = 1
    for (const [axis, lo, hi] of [['x', 'minX', 'maxX'], ['z', 'minZ', 'maxZ']]) {
      const delta = to[axis] - from[axis]
      if (Math.abs(delta) < 1e-9) {
        if (from[axis] < box[lo] || from[axis] > box[hi]) return false
      } else {
        const a = (box[lo] - from[axis]) / delta
        const b = (box[hi] - from[axis]) / delta
        enter = Math.max(enter, Math.min(a, b))
        exit = Math.min(exit, Math.max(a, b))
        if (enter > exit) return false
      }
    }
    return true
  })
}

export function getPortalApproachPath(from, to, blockers) {
  if (isPortalSegmentClear(from, to, blockers)) return [from, to]
  // Both bends remain inside the convex movement rectangle. Sweeping each leg
  // prevents corner cutting and isolated-but-empty target pockets.
  for (const bend of [{ x: from.x, z: to.z }, { x: to.x, z: from.z }]) {
    if (isPortalSegmentClear(from, bend, blockers) && isPortalSegmentClear(bend, to, blockers)) {
      return [from, bend, to]
    }
  }
  return null
}

// 고정 정문 전용 우회 경로: 플레이어와 정문이 장애물(골대)과 일직선이면 L자 두 갈래가 모두 막힌다.
// 그때 포탈 배치 범위의 좌우 끝 세로 통로(x = minX / maxX)로 내려가는 3구간 경로를 검사한다(각 구간 스윕 판정 그대로).
export function getPortalSideLaneDetour(from, to, blockers, bounds) {
  for (const laneX of [bounds.minX, bounds.maxX]) {
    const a = { x: laneX, z: from.z }
    const b = { x: laneX, z: to.z }
    if (isPortalSegmentClear(from, a, blockers) && isPortalSegmentClear(a, b, blockers) && isPortalSegmentClear(b, to, blockers)) return [from, a, b, to]
  }
  return null
}

// 로사리가 프롭에 몸을 붙이고 서 있으면 시작점이 로사리 반폭 + 여유만큼 넓힌 상자 안에 들어가, 경로 검사가 전부 「막힘」으로 나와
// 출구가 발밑에 열리고 그대로 탈출해 버렸다(2026-12-22 실측 스7 (7.36, 7.77)). 가장 가까운 상자 밖 자리에서 검사를 시작한다.
export function getPortalApproachStart(from, blockers, bounds) {
  const inside = (p, box) => p.x >= box.minX && p.x <= box.maxX && p.z >= box.minZ && p.z <= box.maxZ
  const containing = blockers.filter((box) => inside(from, box))
  if (containing.length === 0) return from
  const step = 0.001
  const exits = containing.flatMap((box) => [
    { x: box.minX - step, z: from.z }, { x: box.maxX + step, z: from.z },
    { x: from.x, z: box.minZ - step }, { x: from.x, z: box.maxZ + step },
  ]).filter((p) => p.x >= bounds.minX && p.x <= bounds.maxX && p.z >= bounds.minZ && p.z <= bounds.maxZ
    && !blockers.some((box) => inside(p, box)))
  const distance = (p) => Math.hypot(p.x - from.x, p.z - from.z)
  return exits.reduce((best, p) => (best === null || distance(p) < distance(best) ? p : best), null) ?? from
}

// 두 번 꺾는 경로로는 못 나오는 자리(스3 골대 뒤, 스4 구석 등)용 최후 검사: 0.25u 격자를 실제로 걸어 퍼뜨려 닿는 칸을 구한다.
const FLOOD_STEP = 0.25
export function getWalkableCells(from, blockers, bounds) {
  const seen = new Map([['0,0', from]])
  const queue = [[0, 0]]
  for (let head = 0; head < queue.length; head++) {
    const [i, k] = queue[head]
    const at = seen.get(`${i},${k}`)
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const key = `${i + di},${k + dk}`
      const to = { x: from.x + (i + di) * FLOOD_STEP, z: from.z + (k + dk) * FLOOD_STEP }
      if (seen.has(key) || to.x < bounds.minX || to.x > bounds.maxX || to.z < bounds.minZ || to.z > bounds.maxZ) continue
      if (!isPortalSegmentClear(at, to, blockers)) continue
      seen.set(key, to)
      queue.push([i + di, k + dk])
    }
  }
  return [...seen.values()]
}

export function pickPortalPosition(stageId, player, random = Math.random) {
  const bounds = getPortalPlacementBounds(stageId)
  const blockers = getPortalBlockers(stageId)
  // 크리스마스 장식(트리·눈사람, 현지 12-25까지)도 프롭처럼 피한다 — 출구 고리가 장식 위에 생기지 않게. 기간 밖이면 빈 목록.
  const obstacles = [...getStageObjectPlacements(stageId), ...getChristmasDecorPortalObstacles(stageId)]
  const breakableBoxes = getPortalBreakableBoxes(stageId)
  const from = { x: player.x, z: player.z }
  const start = getPortalApproachStart(from, blockers, getPlayerMovementBounds(stageId))
  const farAndOpen = (to) => Math.hypot(to.x - from.x, to.z - from.z) >= MIN_DIST_FROM_PLAYER
    && !obstacles.some(({ position: [x, , z] }) => Math.hypot(to.x - x, to.z - z) < MIN_DIST_FROM_OBSTACLE)
    && !breakableBoxes.some((box) => distanceToPortalBox(to.x, to.z, box) < PORTAL_BREAKABLE_CLEARANCE_UNITS)
  const acceptable = (to) => farAndOpen(to) && getPortalApproachPath(start, to, blockers)

  // 고정 앵커 단계(Stage 5 「중앙 현관 문 앞」, 스펙 §3-6): 앵커 → 왼쪽 → 오른쪽 순서로 같은 acceptable()
  // (플레이어와 ≥5u, 프롭 원점과 ≥2u, 접근 경로 있음)을 검사해 첫 통과 후보를 쓴다. 셋 다 실패하면 아래
  // 기존 무작위 → 격자 → 플레이어 위치 폴백을 그대로 탄다. 앵커가 없는 스테이지는 동작이 바뀌지 않는다.
  const anchor = getStageConfig(stageId).portalAnchor
  // fixed 앵커(Stage 6 정문): 고정 출구라 플레이어 최소 거리·프롭 간격 규칙 없이 접근 경로만 본다(L자 → 옆 통로 → 격자로 실제 걸어 보기). 닿지 않으면 아래 무작위로.
  if (anchor?.fixed && Number.isFinite(anchor.x) && Number.isFinite(anchor.z)) {
    const gate = { x: anchor.x, z: anchor.z }
    // layout.portalAnchorAlways(스8 남문): 경로 검사 없이 늘 앵커. 노점 줄이 L자·옆 통로 검사를 막아도 실제 지도는 노점 틈으로 이어져 있다.
    if (getStageConfig(stageId).layout?.portalAnchorAlways === true) return [gate.x, 0.05, gate.z]
    if (getPortalApproachPath(start, gate, blockers) || getPortalSideLaneDetour(start, gate, blockers, bounds)) return [gate.x, 0.05, gate.z]
    if (getWalkableCells(start, blockers, getPlayerMovementBounds(stageId)).some((cell) => Math.hypot(cell.x - gate.x, cell.z - gate.z) <= FLOOD_STEP
      && isPortalSegmentClear(cell, gate, blockers))) return [gate.x, 0.05, gate.z]
  } else if (anchor && Number.isFinite(anchor.x) && Number.isFinite(anchor.z)) {
    for (const dx of [0, -ANCHOR_SIDE_OFFSET, ANCHOR_SIDE_OFFSET]) {
      const to = { x: anchor.x + dx, z: anchor.z }
      const inBounds = to.x >= bounds.minX && to.x <= bounds.maxX && to.z >= bounds.minZ && to.z <= bounds.maxZ
      if (inBounds && acceptable(to)) return [to.x, 0.05, to.z]
    }
  }

  for (let attempt = 0; attempt < 40; attempt++) {
    const to = { x: bounds.minX + random() * (bounds.maxX - bounds.minX),
      z: bounds.minZ + random() * (bounds.maxZ - bounds.minZ) }
    if (acceptable(to)) return [to.x, 0.05, to.z]
  }
  // Bounded deterministic recovery, not the old unchecked origin (which may
  // contain a prop). Keep normal minimum distance/prop spacing when possible.
  for (let z = bounds.minZ; z <= bounds.maxZ; z += 1) {
    for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
      if (acceptable({ x, z })) return [x, 0.05, z]
    }
  }
  // 여기까지 못 정했으면 L자 경로로는 못 나오는 자리다. 실제로 걸어서 닿는 칸 중에서 같은 거리 규칙으로 고른다.
  const cells = getWalkableCells(start, blockers, getPlayerMovementBounds(stageId))
  const spots = cells.filter((cell) => cell.x >= bounds.minX && cell.x <= bounds.maxX && cell.z >= bounds.minZ && cell.z <= bounds.maxZ && farAndOpen(cell))
  if (spots.length > 0) {
    const spot = spots[Math.min(spots.length - 1, Math.floor(random() * spots.length))]
    return [spot.x, 0.05, spot.z]
  }
  // A trapped player has no certified approach. Their current occupied position
  // is the only guaranteed reachable footprint; never fabricate a remote exit.
  return [from.x, 0.05, from.z]
}
