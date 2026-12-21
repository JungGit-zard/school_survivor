// Floor colour grade (2026-12-21 look gap #2: indoor floors read washed out / low contrast next to shipped games).
//
// Stage data drives it: a stage config may carry `floorGrade: { contrast, saturation, pivot }` (any subset); missing
// values take DEFAULT_FLOOR_GRADE. There is no stage list here — a new stage gets the default by existing.
// The grade works on the floor's own texture colours (map × tint × vertex colour) right after they are read, before
// lighting: never a flat colour, never a new texture. Values are uniforms, so every stage shares one program per
// floor material kind; the floor is built at stage entry, so it compiles with the entry warm-up, not mid-run.
//
// Maths (per pixel, in an approximate perceptual space g = sqrt(linear)):
//   g = mix(luma(g), g, saturation)          saturation > 1 = richer colour
//   g = (g − pivot) × contrast + pivot       pivot near the floors' bright base keeps their brightness, deepens the
//                                            grout, wood grain and paint lines (more contrast, not a brighter floor)
import { STAGE_CONFIGS } from './stageConfig.js'

export const DEFAULT_FLOOR_GRADE = Object.freeze({ contrast: 1.25, saturation: 1.2, pivot: 0.8 })
export const NEUTRAL_FLOOR_GRADE = Object.freeze({ contrast: 1, saturation: 1, pivot: 0.5 })
// Stage data outside these bounds is clamped (a typo must not turn a floor black or neon).
export const FLOOR_GRADE_LIMITS = Object.freeze({ contrast: Object.freeze([0.8, 1.6]), saturation: Object.freeze([0.6, 1.6]), pivot: Object.freeze([0.3, 0.9]) })

const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v))

/** Grade from a raw `floorGrade` data field (null/undefined = default). */
export function resolveFloorGrade(raw) {
  const out = {}
  for (const key of Object.keys(DEFAULT_FLOOR_GRADE)) {
    const v = raw?.[key]
    out[key] = clamp(Number.isFinite(v) ? v : DEFAULT_FLOOR_GRADE[key], FLOOR_GRADE_LIMITS[key])
  }
  return Object.freeze(out)
}

/** The floor grade of a stage, read from its stage data (STAGE_CONFIGS[stageId].floorGrade). */
export function getStageFloorGrade(stageId) {
  const config = Object.hasOwn(STAGE_CONFIGS, stageId) ? STAGE_CONFIGS[stageId] : null
  return resolveFloorGrade(config?.floorGrade)
}

export const FLOOR_GRADE_PROGRAM_KEY = 'floor-grade-v1'
export const FLOOR_GRADE_CHUNK = /* glsl */`
{
  vec3 floorG = sqrt(max(diffuseColor.rgb, vec3(0.0)));
  float floorL = dot(floorG, vec3(0.2126, 0.7152, 0.0722));
  floorG = mix(vec3(floorL), floorG, uFloorSaturation);
  floorG = clamp((floorG - uFloorPivot) * uFloorContrast + uFloorPivot, 0.0, 1.0);
  diffuseColor.rgb = floorG * floorG;
}`

/**
 * Add the grade to a floor material (Lambert/Basic/Toon — anything with <color_fragment>). Chains an existing
 * onBeforeCompile / customProgramCacheKey (sun windows, ground occlusion). Returns the material.
 */
export function applyFloorGrade(material, grade = DEFAULT_FLOOR_GRADE) {
  if (!material) return material
  const g = resolveFloorGrade(grade)
  const uniforms = {
    uFloorContrast: { value: g.contrast },
    uFloorSaturation: { value: g.saturation },
    uFloorPivot: { value: g.pivot },
  }
  const prev = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null
  const prevKey = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey : null
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev.call(material, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = `uniform float uFloorContrast;\nuniform float uFloorSaturation;\nuniform float uFloorPivot;\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>${FLOOR_GRADE_CHUNK}`)
  }
  material.customProgramCacheKey = () => (prevKey ? `${FLOOR_GRADE_PROGRAM_KEY}|${prevKey.call(material)}` : FLOOR_GRADE_PROGRAM_KEY)
  material.userData.floorGrade = g
  material.userData.floorGradeUniforms = uniforms
  return material
}
