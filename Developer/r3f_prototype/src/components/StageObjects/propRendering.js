import * as THREE from 'three'
import { createContext, useContext } from 'react'
import { getCachedBoxGeo, getCachedOutlineMat, getCachedToonMat } from '../../lib/toon.js'
import { backgroundOutline } from '../../lib/backgroundOutline.js'

// Unit-box hull padding (total per axis, half on each face). The 0.045 original stays the default: the title scene
// (desks, chairs, students) and the students keep it. In-stage desks, chairs, kitchen and staffroom props are background
// (Terry 12-10 "배경 외곽선 30% 얇게, 로자리보다 굵지 않게"): getBackgroundPropOutlineScale = 0.7x per face, capped at
// Rosari's line, the cap divided by the biggest placement scale these props get (1.2).
const PROP_OUTLINE_PADDING = 0.045
export const STAGE_PROP_MAX_PLACEMENT_SCALE = 1.2
export const BACKGROUND_PROP_OUTLINE_PADDING = 2 * backgroundOutline(PROP_OUTLINE_PADDING / 2, STAGE_PROP_MAX_PLACEMENT_SCALE)

// 플레이어가 어느 방향에서 접근해도 소품 표면이 외곽선 뒤로 컬링되지 않게 한다.
// 외곽선 재질은 별도로 BackSide를 유지하므로 inverted-hull 실루엣은 변하지 않는다.
export const STAGE_PROP_SURFACE_SIDE = THREE.DoubleSide

// Stage 1의 책상·의자·학생은 모두 scale만 다른 1×1×1 box를 사용한다. geometry를
// 인스턴스마다 JSX로 생성하지 않고 모듈 수명 동안 하나만 공유한다.
export const STAGE_PROP_UNIT_BOX_GEOMETRY = getCachedBoxGeo(1, 1, 1)

export const STAGE_PROP_SURFACE_RENDER_ORDER = 18
export const STAGE_PROP_OUTLINE_RENDER_ORDER = STAGE_PROP_SURFACE_RENDER_ORDER + 1
export const STAGE_PROP_OUTLINE_USER_DATA = Object.freeze({ studioRenderOutline: true, stagePropOutline: true })

export const STAGE_PROP_MESH_RENDERING = Object.freeze({
  castShadow: false,
  receiveShadow: false,
})

export const STAGE_PROP_SURFACE_RENDERING = Object.freeze({
  ...STAGE_PROP_MESH_RENDERING,
  renderOrder: STAGE_PROP_SURFACE_RENDER_ORDER,
})

export const STAGE_PROP_OUTLINE_RENDERING = Object.freeze({
  ...STAGE_PROP_MESH_RENDERING,
  renderOrder: STAGE_PROP_OUTLINE_RENDER_ORDER,
})

// 공유 geometry/material은 개별 프랍 언마운트 때 dispose하면 안 된다. HMR 때에는
// toon.js의 중앙 캐시 정리 경로가 안전하게 해제한다.
export const STAGE_PROP_SHARED_SURFACE_RENDERING = Object.freeze({
  ...STAGE_PROP_SURFACE_RENDERING,
  dispose: null,
})

export const STAGE_PROP_SHARED_OUTLINE_RENDERING = Object.freeze({
  ...STAGE_PROP_OUTLINE_RENDERING,
  dispose: null,
})

export const STAGE_PROP_SHARED_RESOURCE_MESH_RENDERING = STAGE_PROP_SHARED_SURFACE_RENDERING

export function getStagePropOutlineUserData() {
  return { ...STAGE_PROP_OUTLINE_USER_DATA }
}

export function getStagePropToonMaterial(color, emissiveIntensity = 0.08) {
  return getCachedToonMat(color, emissiveIntensity, STAGE_PROP_SURFACE_SIDE, false)
}

// 복도 소품은 겹친 전면·후면 파츠가 많은 복합 모델이다. 각 파츠가 깊이를 기록해야
// 뒤쪽 파츠가 앞쪽 면을 뚫고 보이지 않는다. toon.js 캐시는 depthWrite까지 구분한다.
export function getStagePropDepthWritingToonMaterial(color, emissiveIntensity = 0.08) {
  return getCachedToonMat(color, emissiveIntensity, STAGE_PROP_SURFACE_SIDE, true)
}

export function getStagePropOutlineMaterial(opacity = 0.96, color = 0x050209) {
  // 공용 캐시 헐을 그대로 쓴다. 깊이·목록 상태는 lib/toon.js setOutlineHullOpacity가 정한다(규칙 3.9) — 여기서 바꾸면
  // 같은 캐시를 쓰는 모든 헐(좀비·보스 포함)이 함께 바뀐다.
  return getCachedOutlineMat(opacity, color)
}

export function getPropOutlineScale(scale, padding = PROP_OUTLINE_PADDING) {
  if (Array.isArray(scale)) return scale.map((value) => getPropOutlineScale(value, padding))
  return Math.max(0.01, scale + padding)
}

export function getBackgroundPropOutlineScale(scale) {
  return getPropOutlineScale(scale, BACKGROUND_PROP_OUTLINE_PADDING)
}

// Desks and chairs are shared by the title scene (original line) and the stages (background line): StageObjectLayer
// renders them with `background`, which sets this context for their boxes.
export const BackgroundPropOutlineContext = createContext(false)
export function usePropOutlineScale(scale) {
  return useContext(BackgroundPropOutlineContext) ? getBackgroundPropOutlineScale(scale) : getPropOutlineScale(scale)
}
