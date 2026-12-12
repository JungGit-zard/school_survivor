// CRZ "코스트런 좀비" — the Sltera Coast Run minigame's blocky zombie in the Stage 8 bus round (Terry 2026-12-12
// 「버스에 치어죽는 좀비에 슬테라 코스트런 좀비도 다 넣어」, threemini).
//
// Source look: public/minigame/sltera-run/index.html "blocky zombies (instanced, pooled)" — zHeadGeo / zTorsoGeo /
// zArmGeo / zLegGeo, per-instance head colour = one of SKINS, torso colour = one of UNIFORMS. There is one design;
// "다" = every skin × uniform pair (4 × 6 = 24) can appear. Eyes: pure white (Terry 2026-12-11 "붉은 눈은 하지 마라"),
// everything else as in the source.
//
// Bus round only: the type code below is NOT an enemyPool code (enemyTypeFromCode → null), so the pooled renderers never
// draw it; CoastRunZombieLayer.jsx draws it straight from the bus-round simulation.
// Pure data: no three / React / Firebase / storage imports.

export const COAST_RUN_ZOMBIE_TYPE = 'CRZ'
export const COAST_RUN_ZOMBIE_TYPE_CODE = 1000 // bus-round-only code, far above every enemyPool code

// Coast Run crossing speed is 0.7..1.4 u/s (spawnZombieGroup); the bus round uses one value inside it (near its middle).
// Measured on the scripted bus-round players (20 seeds): kill distributions are the same for 0.7..1.2 — speed is a look choice.
export const COAST_RUN_ZOMBIE_SPEED = 1.0

// index.html SKINS / UNIFORMS (same values as ROAD_ZOMBIE_COLORS — the RDZ port came from the same racer zombie).
export const COAST_RUN_SKINS = Object.freeze([0x7fae5a, 0x8fa680, 0x6b9a58, 0x93b86a])
export const COAST_RUN_UNIFORMS = Object.freeze([0x2c3a66, 0x7a2a3a, 0x2f5a44, 0x5a5f6e, 0xe6e6dc, 0x27345a])
export const COAST_RUN_COLOR_COMBOS = COAST_RUN_SKINS.length * COAST_RUN_UNIFORMS.length // 24

// Fixed part colours (zHeadGeo / zTorsoGeo / zArmGeo / zLegGeo). Head and torso parts are multiplied by the instance
// skin / uniform colour exactly like the source's vertex colour × instance colour; arms and legs are not tinted.
export const COAST_RUN_PART_COLORS = Object.freeze({
  eye: 0xffffff, // source 0xd8353a → white (no red eyes)
  mouth: 0x3a1210,
  tooth: 0xefe8c9,
  hair: 0x46603a,
  collar: 0xf0f0ea,
  tie: 0xb02a30,
  sleeve: 0xdedad0,
  hand: 0x7fae5a,
  pants: 0x2a2a36,
  shoe: 0x1a1a20,
})

/** Colour combo index (0..23) → skin / uniform hex. Combo = skin + 4 × uniform. */
export function coastRunSkin(combo) {
  const c = Number.isInteger(combo) && combo >= 0 ? combo % COAST_RUN_COLOR_COMBOS : 0
  return COAST_RUN_SKINS[c % COAST_RUN_SKINS.length]
}
export function coastRunUniform(combo) {
  const c = Number.isInteger(combo) && combo >= 0 ? combo % COAST_RUN_COLOR_COMBOS : 0
  return COAST_RUN_UNIFORMS[Math.floor(c / COAST_RUN_SKINS.length)]
}

// One frozen palette per combo ({ body, skin, eye, bottom } like ZOMBIE_PALETTE) — handed to the knock-flight pool
// without allocating per kill.
export const COAST_RUN_PALETTES = Object.freeze(Array.from({ length: COAST_RUN_COLOR_COMBOS }, (_, c) => Object.freeze({
  body: coastRunUniform(c), skin: coastRunSkin(c), eye: COAST_RUN_PART_COLORS.eye, bottom: COAST_RUN_PART_COLORS.pants,
})))
