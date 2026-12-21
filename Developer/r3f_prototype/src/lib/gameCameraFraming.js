export const GAME_CAMERA_HEIGHT = 17
export const GAME_CAMERA_BACK = 17
// 375px portrait에서 한쪽 30px를 남기는 화면 기준 여백이다.
export const GAME_CAMERA_EDGE_INSET_FRACTION = 0.08

export function getGameplayGroundReach(fov, aspect) {
  const vfov = (Number(fov) || 30) * Math.PI / 180
  const pitch = Math.atan2(GAME_CAMERA_HEIGHT, GAME_CAMERA_BACK)
  const zTop = GAME_CAMERA_BACK - GAME_CAMERA_HEIGHT / Math.tan(pitch - vfov / 2)
  const zBottom = GAME_CAMERA_BACK - GAME_CAMERA_HEIGHT / Math.tan(pitch + vfov / 2)
  const horizontal = Math.tan(vfov / 2) * (Number(aspect) || 1)
  return {
    reachUp: -zTop,
    reachDown: zBottom,
    reachSideFar: Math.hypot(GAME_CAMERA_BACK - zTop, GAME_CAMERA_HEIGHT) * horizontal,
    reachSideNear: Math.hypot(GAME_CAMERA_BACK - zBottom, GAME_CAMERA_HEIGHT) * horizontal,
  }
}

export function clampGameplayCameraFocus(value, reachNeg, reachPos, half) {
  const lo = -half + reachNeg
  const hi = half - reachPos
  if (lo > hi) return (lo + hi) / 2
  return Math.min(hi, Math.max(lo, value))
}

// Perspective camera의 화면 가까운 쪽에서 플레이어가 잘리는 것을 막는다. far-ground 폭은
// 맵을 가리는 데에는 맞지만, 가까운 플레이어의 실제 투영 폭보다 넓어서 그대로 쓰면 안 된다.
export function keepPlayerInsideCameraX({
  focusX,
  focusZ,
  playerX,
  playerY,
  playerZ,
  playerHalfWidth,
  fov,
  aspect,
  zoom = 1,
  edgeInsetFraction = GAME_CAMERA_EDGE_INSET_FRACTION,
}) {
  const vfov = (Number(fov) || 30) * Math.PI / 180
  const depth = (GAME_CAMERA_HEIGHT + GAME_CAMERA_BACK - playerY - (playerZ - focusZ)) / Math.SQRT2
  const halfWidth = depth * Math.tan(vfov / 2) * (Number(aspect) || 1) / (Number(zoom) || 1)
  // NDC spans two screen-width fractions: 8% of a 375px edge is 30px,
  // so its right-side NDC boundary is 1 - 2 * .08 = .84.
  const safeOffset = halfWidth * (1 - edgeInsetFraction * 2) - playerHalfWidth
  if (!(safeOffset > 0) || !Number.isFinite(safeOffset)) return focusX
  return Math.min(playerX + safeOffset, Math.max(playerX - safeOffset, focusX))
}

// ── Stage end reveal (2026-11-17, Stage 6 운동장 only) ──────────────────────────────────────────
// Near the top/bottom ends the follow camera keeps travelling past the arena edge (same zoom as
// everywhere else) so the school front and the gate/fence come into frame. The extended clamp never
// moves the focus past the player, so the view toward the arena interior is never smaller than in
// mid-field, and the part of the arena on screen is always a subset of what the plain clamp showed
// (nothing can spawn or be culled differently inside the visible screen).
// Rendering only — callers keep publishing the plain-clamp screen bounds to gameplay (spawns, tiers).
// Stages without an entry here get null and keep the old camera bit-for-bit.
// Stage 7 학교 앞 마을(2026-11-29): 위 끝에서 학교 담장·닫힌 정문·교명 간판(z ≈ −16.6, 높이 2.8u)이, 아래 끝에서 마을 끝
// 산울타리가 보이게 한다. 줌은 그대로(렌더링만).
// Stage 1 교실(2026-12-22): 위 끝에서 칠판 벽(높이 3.7u, z = −14.4), 아래 끝에서 사물함 줄과 뒤 게시판이 보인다. 줌은 그대로(렌더링만).
// beyondSide(선택) = 좌우 끝에서 벽 너머로 더 따라가는 폭: 왼쪽 창 벽과 오른쪽 복도 벽이 보인다. 초점은 로자리를 넘지 않는다.
export const STAGE_CAMERA_END_REVEAL = Object.freeze({
  stage1: Object.freeze({ beyondTop: 8.4, beyondBottom: 3, beyondSide: 2.4 }),
  stage6: Object.freeze({ beyondTop: 8, beyondBottom: 3.2 }),
  stage7: Object.freeze({ beyondTop: 5, beyondBottom: 2 }),
  // Stage 8 새싹 상점가(2026-12-05, plan §3-2): 위 끝 북문 빨간 아치(z −18.6), 아래 끝 남문 파란 아치(z +21, 빔이 z 17.7~18.4만 가림).
  stage8: Object.freeze({ beyondTop: 5, beyondBottom: 2 }),
})

// Exact ground reach (up = far side, down = near side) for a half vertical fov `a` (radians).
function groundReachAtHalfFov(a) {
  const pitch = Math.atan2(GAME_CAMERA_HEIGHT, GAME_CAMERA_BACK)
  return { up: GAME_CAMERA_HEIGHT / Math.tan(pitch - a) - GAME_CAMERA_BACK, down: GAME_CAMERA_BACK - GAME_CAMERA_HEIGHT / Math.tan(pitch + a) }
}

// Returns null (no change) or { zoom, focusZ, ... } for the rendered camera. `zoom` always equals
// fitZoom (no zoom change); `focusZ` replaces the plain clamped focus.
export function getStageCameraEndReveal(stageId, { fov = 30, fitZoom = 1, halfZ, playerZ }) {
  const cfg = STAGE_CAMERA_END_REVEAL[stageId]
  if (!cfg || !Number.isFinite(halfZ) || !Number.isFinite(playerZ)) return null
  const tanHalf = Math.tan((Number(fov) || 30) * Math.PI / 360)
  const r = groundReachAtHalfFov(Math.atan(tanHalf / fitZoom))
  const plainFz = clampGameplayCameraFocus(playerZ, r.up, r.down, halfZ)
  const lo = -halfZ - cfg.beyondTop + r.up, hi = halfZ + cfg.beyondBottom - r.down
  const focusZ = lo > hi ? plainFz : Math.min(hi, Math.max(lo, playerZ))
  return {
    zoom: fitZoom, focusZ,
    viewTop: focusZ - r.up, viewBottom: focusZ + r.down,
    plainViewTop: plainFz - r.up, plainViewBottom: plainFz + r.down,
    reachUp: r.up, reachDown: r.down,
  }
}

// ── 「시점」 버튼(Terry 2026-12-16): 로자리를 1.3배 크게 ─────────────────────────────────────────
// 그리기 전용이다. 배율은 1(평소)~GAME_VIEW_ZOOM 사이만 오가며 평소보다 멀어지는 일은 없다.
export const GAME_VIEW_ZOOM = 1.3
export const GAME_VIEW_ZOOM_SEC = 0.25

// 진행도 0(평소)~1(확대)을 시간만으로 옮긴다(프레임률 무관, 끝값은 정확히 0 또는 1).
export function stepViewZoomProgress(progress, zoomedIn, deltaSec) {
  const step = Math.max(0, Number(deltaSec) || 0) / GAME_VIEW_ZOOM_SEC
  return zoomedIn ? Math.min(1, progress + step) : Math.max(0, progress - step)
}

export function getViewZoomFactor(progress) {
  return 1 + (GAME_VIEW_ZOOM - 1) * progress * progress * (3 - 2 * progress)
}

// 본편 카메라 한 프레임의 구도. viewFactor = 1이 평소 화면이고, 게임플레이가 쓰는 screenBounds는 언제나 그 값으로 만든다.
// viewFactor > 1은 그리는 카메라에만 쓴다 — 줄어든 시야로 초점을 다시 잡아 맵 가장자리에서도 로자리가 화면 안에 있게 한다.
export function getGameplayCameraView({
  stageId, fov, aspect, halfX, halfZ, playerX, playerY, playerZ, playerHalfWidth, followPlayerX = false, viewFactor = 1,
}) {
  const base = getGameplayGroundReach(fov, aspect)
  // 가로 시야가 맵보다 넓으면(좌우 빈 바닥이 보이고 캐릭터가 화면 가로 끝에 못 닿는 상태 —
  // 예: iPhone SE 등 넓은 비율) 맵 폭에 맞춰 카메라를 zoom-in 한다. → 좌우 벽이 화면 가로 끝에
  // 오고 캐릭터가 화면 가로 끝까지 이동 가능. 맵이 시야보다 넓으면 zoom=1(기존 거동 불변).
  // 세로로 긴 스테이지는 이때 세로로 스크롤된다(vfov도 같은 비율로 줄어 세로 빈 바닥은 안 생김).
  const fitZoom = base.reachSideNear > halfX ? base.reachSideNear / halfX : 1
  let reachSide = base.reachSideFar / fitZoom
  let reachUp = base.reachUp / fitZoom
  let reachDown = base.reachDown / fitZoom
  if (viewFactor !== 1) {
    // 바닥 시야는 줌에 정확히 반비례하지 않는다. 실제 시야의 비율로 줄여야 확대한 화면 끝이 맵 끝과 맞는다.
    const reachAt = (zoom) => getGameplayGroundReach(Math.atan(Math.tan((Number(fov) || 30) * Math.PI / 360) / zoom) * 360 / Math.PI, aspect)
    const from = reachAt(fitZoom)
    const to = reachAt(fitZoom * viewFactor)
    reachSide *= to.reachSideFar / from.reachSideFar
    reachUp *= to.reachUp / from.reachUp
    reachDown *= to.reachDown / from.reachDown
  }
  const zoom = fitZoom * viewFactor
  const plainFz = clampGameplayCameraFocus(playerZ, reachUp, reachDown, halfZ)
  // Stages with an end reveal only (1, 6~8): near the ends the rendered camera travels on past the arena edge (same zoom) to show the
  // school front / gate (null elsewhere, so fz === plainFz). Gameplay screenBounds keep the plain clamp.
  const fz = getStageCameraEndReveal(stageId, { fov, fitZoom: zoom, halfZ, playerZ })?.focusZ ?? plainFz
  // 몸통보다 좁아지는 원근 가까운 행에서도 머리까지 화면 안에 둔다.
  const focusXWithin = (half) => keepPlayerInsideCameraX({
    focusX: followPlayerX ? playerX : clampGameplayCameraFocus(playerX, reachSide, reachSide, half),
    focusZ: fz, playerX, playerY, playerZ, playerHalfWidth, fov, aspect, zoom,
  })
  const plainFx = focusXWithin(halfX)
  const beyondSide = STAGE_CAMERA_END_REVEAL[stageId]?.beyondSide ?? 0
  const fx = beyondSide > 0 ? focusXWithin(halfX + beyondSide) : plainFx
  return { zoom, fx, fz, plainFx, plainFz, reachSide, reachUp, reachDown }
}
