// 교과서 착지점 계산 — 사망 위치에서 튕겨 나가되, 플레이어가 도달 불가능한
// 지점(이동 경계 밖, 책상/의자 콜라이더 안)에는 떨어지지 않게 한다.
// 배경: 착지점이 장애물을 무시하면 자석 Lv0(반경 0)에서는 영구 수집 불가.
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { getStageObjectColliders, getStageObjectSightObstacles } from '../components/StageObjects/stageObjectColliders.js'
import { STAGE_PROP_PLACEMENTS_EVENT } from './stagePropPlacements.js'

const TOSS_MIN = 0.7
const TOSS_MAX = 1.6
const RETRIES = 8
// 원 근사 여유: 책 반경(~0.18) + 콜라이더 회전 오차 흡수
const BLOCKER_MARGIN = 0.3

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

// 스테이지별 차단 오브젝트를 원(circle)으로 근사해 캐시
const _blockerCache = new Map() // stageId → [{x, z, rSq}]

// 스튜디오 프랍 배치 오버라이드가 바뀌면 착지 블로커 캐시를 무효화한다.
if (typeof window !== 'undefined') {
  window.addEventListener(STAGE_PROP_PLACEMENTS_EVENT, () => { _blockerCache.clear(); _standingStallCache.clear() })
}

export function getLandingBlockers(stageId = 'stage1') {
  let blockers = _blockerCache.get(stageId)
  if (blockers) return blockers
  blockers = getStageObjectColliders(stageId).map(({ position, parts }) => {
    // 가장 큰 파트의 반대각선 절반을 반지름으로 (회전 무관 보수적 근사)
    let r = 0
    for (const p of parts) r = Math.max(r, Math.hypot(p.args[0], p.args[2]))
    const radius = r + BLOCKER_MARGIN
    return { x: position[0], z: position[2], rSq: radius * radius }
  })
  _blockerCache.set(stageId, blockers)
  return blockers
}

function isBlocked(x, z, blockers) {
  for (const b of blockers) {
    const dx = x - b.x
    const dz = z - b.z
    if (dx * dx + dz * dz < b.rSq) return true
  }
  return false
}

// 서 있는 부서지는 노점(스7 붕어빵 노점·스8 주인 있는 노점 4개) 안에 떨어진 책은 가장 가까운 빈 가장자리 바로 밖으로 민다.
// 노점은 정적 콜라이더 목록(getStageObjectColliders) 밖이라 위 원 판정이 보지 못한다 — 서 있는 동안 노점 모델 안에 숨어 못 줍는다.
// 시야 장애물의 breakable 항목(homeX가 있는 객체)을 그대로 본다: 부서지면 그 객체가 맵 밖 멀리로 옮겨지므로(은퇴)
// 부서진 노점 자리에는 밀지 않는다. 노점이 없는 스테이지(스1~6)는 목록이 비어 아무것도 하지 않는다.
const _standingStallCache = new Map() // stageId → 부서지는 노점 시야 장애물 객체(살아 있는 참조)
function getBreakableStallObstacles(stageId) {
  let list = _standingStallCache.get(stageId)
  if (!list) { list = getStageObjectSightObstacles(stageId).filter((o) => o.homeX !== undefined); _standingStallCache.set(stageId, list) }
  return list
}
function insideRect(o, x, z, pad) {
  const dx = x - o.x; const dz = z - o.z
  return Math.abs(dx * o.cosY - dz * o.sinY) < o.halfX + pad && Math.abs(dx * o.sinY + dz * o.cosY) < o.halfZ + pad
}
function insideAnyStall(stalls, x, z, pad) {
  for (let i = 0; i < stalls.length; i += 1) if (insideRect(stalls[i], x, z, pad)) return true
  return false
}
// p를 제자리에서 고친다(할당 없음). 네 가장자리 중 이동 경계 안·다른 장애물 밖인 가장 가까운 곳, 없으면 경계 안인 가장 가까운 곳.
function nudgeOutOfStandingStalls(p, stageId, bounds, blockers) {
  const stalls = getBreakableStallObstacles(stageId)
  for (let i = 0; i < stalls.length; i += 1) {
    const o = stalls[i]
    if (!insideRect(o, p.x, p.z, 0)) continue
    const c = o.cosY; const s = o.sinY
    const dx = p.x - o.x; const dz = p.z - o.z
    const lx = dx * c - dz * s; const lz = dx * s + dz * c
    let bestX = p.x; let bestZ = p.z; let bestD = Infinity; let fbX = p.x; let fbZ = p.z; let fbD = Infinity
    for (let edge = 0; edge < 4; edge += 1) {
      const nx = edge === 0 ? o.halfX + BLOCKER_MARGIN : edge === 1 ? -o.halfX - BLOCKER_MARGIN : lx
      const nz = edge === 2 ? o.halfZ + BLOCKER_MARGIN : edge === 3 ? -o.halfZ - BLOCKER_MARGIN : lz
      const d = Math.abs(nx - lx) + Math.abs(nz - lz)
      const wx = o.x + nx * c + nz * s; const wz = o.z - nx * s + nz * c
      if (wx < bounds.minX || wx > bounds.maxX || wz < bounds.minZ || wz > bounds.maxZ) continue
      if (d < fbD) { fbD = d; fbX = wx; fbZ = wz }
      if (d < bestD && !isBlocked(wx, wz, blockers) && !insideAnyStall(stalls, wx, wz, 0)) { bestD = d; bestX = wx; bestZ = wz }
    }
    if (bestD < Infinity) { p.x = bestX; p.z = bestZ } else if (fbD < Infinity) { p.x = fbX; p.z = fbZ }
    return p
  }
  return p
}

export function computeTextbookLanding(pos, stageId = 'stage1', random = Math.random) {
  const p = computeOpenLanding(pos, stageId, random)
  return nudgeOutOfStandingStalls(p, stageId, getPlayerMovementBounds(stageId), getLandingBlockers(stageId))
}

function computeOpenLanding(pos, stageId, random) {
  const { minX, maxX, minZ, maxZ } = getPlayerMovementBounds(stageId)
  const blockers = getLandingBlockers(stageId)

  let fallback = null
  for (let i = 0; i < RETRIES; i++) {
    const ang = random() * Math.PI * 2
    const dist = TOSS_MIN + random() * (TOSS_MAX - TOSS_MIN)
    const x = clamp(pos[0] + Math.sin(ang) * dist, minX, maxX)
    const z = clamp(pos[2] + Math.cos(ang) * dist, minZ, maxZ)
    if (!isBlocked(x, z, blockers)) return { x, z }
    fallback ??= { x, z }
  }
  // 폴백: 사망 위치 자체를 경계 안으로 클램프 — 적이 서 있던 곳은 대체로 도달 가능
  const fx = clamp(pos[0], minX, maxX)
  const fz = clamp(pos[2], minZ, maxZ)
  if (!isBlocked(fx, fz, blockers)) return { x: fx, z: fz }
  // 최후: 막힌 지점을 덮고 있는 블로커 바깥으로 밀어낸다(수집 가능 보장).
  // 밀어낸 지점이 이웃 블로커에 겹칠 수 있어 소수 회 반복.
  const p = fallback ?? { x: fx, z: fz }
  for (let pass = 0; pass < 3; pass++) {
    let moved = false
    for (const b of blockers) {
      const dx = p.x - b.x
      const dz = p.z - b.z
      const dSq = dx * dx + dz * dz
      if (dSq >= b.rSq) continue
      const d = Math.sqrt(dSq) || 1e-6
      const r = Math.sqrt(b.rSq) + 0.15
      p.x = clamp(b.x + (dx / d) * r, minX, maxX)
      p.z = clamp(b.z + (dz / d) * r, minZ, maxZ)
      moved = true
    }
    if (!moved) break
  }
  return p
}
