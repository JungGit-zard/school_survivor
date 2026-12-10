import { PLAYER_OUTLINE_THICKNESS } from './playerV9Outline.js'

// Background outline width (2026-12-10 Terry: "전반적으로 배경에 적용된 외곽선을 지금보다 30퍼센트 정도 더 얇게" +
// "로자리 외곽선보다 굵으면 어색해 일단"). Every environment / background inverted hull (floors, walls, props, stalls,
// buildings, arches, dressing packs, room furniture) is drawn at 0.7× its old width and never wider on screen than Rosari's
// own line. Characters (Rosari, zombies, bosses, NPCs, vendors, title cast) keep their outlines — this file is for the
// background only.
//
// Rosari's line: addPlayerV9Outlines pushes every hull PLAYER_OUTLINE_THICKNESS (0.024) model-root units off its surface, and
// the gameplay model root is scaled PLAYER_ROSARI_SCALE × 0.9 (PlayerRosariModel.jsx: 0.89244 / 3.14358 × 0.9 ≈ 0.2555), so
// her line is ≈ 0.0061 world units wide. Hull widths are world units, and every background prop stands on the same floor
// plane at the same camera distance as Rosari (fov 30, camera [0, 17, 17] relative to her), so "not wider than her on screen"
// is "not wider than this in world units". Measured 2026-12-10 at 390 × 844 (zoom 1): 66.5 px per world unit at her feet →
// her line ≈ 0.41 CSS px; the old background hulls were 0.02 – 0.06 u ≈ 1.3 – 4 CSS px.
export const ROSARI_GAMEPLAY_MODEL_SCALE = (3.35 * 0.2664) / 3.1435834385248578 * 0.9
export const ROSARI_OUTLINE_WORLD = PLAYER_OUTLINE_THICKNESS * ROSARI_GAMEPLAY_MODEL_SCALE
export const BACKGROUND_OUTLINE_SCALE = 0.7

// World-unit hull offset for a background piece whose old offset was `t` world units (or `t` local units under a uniform
// placement scale `placeScale`): 0.7 × the old width, capped at Rosari's line. Returns local units.
export function backgroundOutline(t, placeScale = 1) {
  const s = Math.abs(placeScale) || 1
  return Math.min(t * BACKGROUND_OUTLINE_SCALE, ROSARI_OUTLINE_WORLD / s)
}
