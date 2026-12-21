// Per-zombie shade for every instanced crowd zombie (2026-12-21 look gap #1: the green fodder read as one mush and
// Rosari got lost in it). Each zombie gets one of a few small, fixed value + warm/cool shifts, chosen from its pool
// slot and spawn generation, so a crowd of one kind breaks into separate bodies without changing what kind it is.
//
// No new material or shader: every crowd layer already writes a per-instance colour (instanceColor) — this only
// multiplies that colour. The hit flash stays pure white and eyes are never shaded (callers pass shade 0).
//
// Shade = [value, tilt] in linear colour: rgb × value × (1 + tilt, 1, 1 − tilt). Linear value 0.86–1.16 is about
// −6 % … +6.5 % in on-screen (sRGB) brightness; tilt ±0.05 nudges the hue warm/cool by a few degrees.
export const CROWD_SHADES = Object.freeze([
  null, // 0 = untouched (flash, eyes)
  Object.freeze([0.86, 0.04]),
  Object.freeze([1.12, -0.03]),
  Object.freeze([0.94, -0.05]),
  Object.freeze([1.06, 0.05]),
  Object.freeze([0.9, 0]),
  Object.freeze([1.16, 0.02]),
  Object.freeze([0.98, -0.02]),
  Object.freeze([1.02, 0.03]),
])
export const CROWD_SHADE_COUNT = CROWD_SHADES.length - 1

/** 1..CROWD_SHADE_COUNT for a pool slot + spawn generation (same zombie, same shade, every frame). */
export function crowdShadeIndex(index, generation = 0) {
  // murmur3 finalizer over slot + generation: neighbouring slots land on unrelated shades.
  let h = Math.imul((index | 0) + 1, 0x9e3779b1) ^ Math.imul((generation | 0) + 7, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) % CROWD_SHADE_COUNT + 1
}

/** Multiply a THREE.Color (linear) in place by shade `shade` (0 = no change). Returns the colour. */
export function applyCrowdShade(color, shade) {
  const s = CROWD_SHADES[shade]
  if (!s) return color
  const v = s[0]; const t = s[1]
  color.r *= v * (1 + t); color.g *= v; color.b *= v * (1 - t)
  return color
}

/** Shade of the zombie in pool slot i (pool.generation when the pool has it). */
export function crowdShadeOf(pool, i) {
  return crowdShadeIndex(i, pool?.generation ? pool.generation[i] : 0)
}
