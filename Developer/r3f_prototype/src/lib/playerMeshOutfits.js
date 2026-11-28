// Outfits for the procedural block player (PlayerMesh: the '단순' appearance and the title-screen player).
//
// The palette is NOT duplicated here: like playerV9Outfits.js it comes from the Rosari room
// wardrobe data (rosariOutfits.js), so the room, the v9 player and the block player wear the
// same outfit. Only garment blocks name a slot; hair, skin, eyes, shoes, bag, straps and the
// waist band keep their own colors.
//
// Each stage-clear outfit also carries its silhouette cue (hood + umbrella, track-pant stripes,
// kerchief + ladle, mortarboard + diploma, armband + gloves + whistle, hachimaki + zekken) as a
// few extra blocks. Detail ids are rosariOutfits.js accessory ids and their colors are read from
// there, so the title player can never drift from what the wardrobe shows.
import { getRosariOutfitAccessoryColor, resolveRosariOutfitForModel } from './rosariOutfits.js'

// Garment base color for one PlayerMesh block. Unknown/absent outfit or a slot the outfit
// does not recolor returns `baseColor` unchanged, so the default outfit is a no-op.
export function resolvePlayerMeshGarmentColor(slot, baseColor, outfitId) {
  const hex = resolveRosariOutfitForModel(outfitId, 'legacy').colors[slot]
  return hex ? parseInt(hex.slice(1), 16) : baseColor
}

// PlayerMesh groups a detail can live in (the same groups the walk cycle animates, so details
// swing and bob with their part): 'body' (unanimated torso level), 'head' (bobs with the head),
// 'slvL'/'slvR' (arm swing, hand at y −0.76). PlayerMesh renders each group's details as that
// group's last children (Studio part tunings address children by index).
// Layout is in PlayerMesh's own units (before PLAYER_MESH_SCALE): head group at y 1.1 holds the
// head box ±0.4/±0.34/±0.29; hair top reaches y 0.65 and x ±0.49, z ±0.41 in head space, the
// side bobs reach x ±0.57; the body front face is z 0.23; the backpack front straps sit at
// x ±0.22, z 0.25..0.35; sleeves are 0.36 wide; legs 0.26 × 0.3 down to y −0.7.
// Plain boxes (12 tris each, one shared unit geometry), so every outfit stays inside the
// <=100-triangle detail budget; `outline` marks the pieces that break the silhouette.
const D = (detail, group, size, position, extra = {}) => Object.freeze({ detail, group, size, position, rotation: extra.rotation || [0, 0, 0], outline: Boolean(extra.outline) })

const PLAYER_MESH_OUTFIT_DETAILS = Object.freeze({
  raincoat: Object.freeze([
    D('hood', 'head', [1.08, 0.42, 0.92], [0, 0.49, -0.03], { outline: true }),
    D('hood', 'head', [1.08, 0.62, 0.18], [0, 0, -0.43]),
    D('coatPlacket', 'body', [0.06, 0.56, 0.03], [0, 0.42, 0.245]),
    D('umbrellaHandle', 'slvR', [0.05, 0.16, 0.05], [0.17, -0.72, 0]),
    D('umbrellaCanopy', 'slvR', [0.2, 0.5, 0.2], [0, -1.15, 0], { outline: true }),
    D('umbrellaStrap', 'slvR', [0.23, 0.06, 0.23], [0, -1.0, 0]),
    D('umbrellaTip', 'slvR', [0.06, 0.14, 0.06], [0, -1.47, 0]),
  ]),
  gym: Object.freeze([
    D('zipper', 'body', [0.05, 0.56, 0.03], [0, 0.42, 0.245]),
    D('gymStripeSleeveLeft', 'slvL', [0.04, 0.62, 0.1], [-0.19, -0.33, 0]),
    D('gymStripeSleeveRight', 'slvR', [0.04, 0.62, 0.1], [0.19, -0.33, 0]),
  ]),
  apron: Object.freeze([
    D('headScarf', 'head', [1.04, 0.26, 0.88], [0, 0.56, 0], { outline: true }),
    D('scarfKnot', 'head', [0.28, 0.24, 0.05], [0, 0.32, -0.45]),
    D('ladleHandle', 'slvR', [0.05, 0.6, 0.05], [0, -0.9, 0]),
    D('ladleBowl', 'slvR', [0.22, 0.1, 0.22], [0, -1.22, 0.06], { outline: true }),
  ]),
  grad: Object.freeze([
    D('capCrown', 'head', [0.8, 0.14, 0.72], [0, 0.71, 0]),
    D('capBoard', 'head', [1.2, 0.05, 1.2], [0, 0.8, 0], { outline: true }),
    D('capCord', 'head', [0.78, 0.025, 0.03], [0.27, 0.835, 0.27], { rotation: [0, -Math.PI / 4, 0] }),
    D('capTassel', 'head', [0.05, 0.26, 0.05], [0.56, 0.7, 0.56]),
    D('diplomaScroll', 'slvR', [0.13, 0.13, 0.52], [0, -0.76, 0.2], { outline: true }),
    D('diplomaRibbon', 'slvR', [0.15, 0.15, 0.07], [0, -0.76, 0.36]),
  ]),
  prefect: Object.freeze([
    D('prefectArmband', 'slvL', [0.42, 0.16, 0.42], [0, -0.4, 0]), // above the elbow: the head hides the shoulder from above
    D('gloveLeft', 'slvL', [0.3, 0.3, 0.3], [0, -0.76, 0]),
    D('gloveRight', 'slvR', [0.3, 0.3, 0.3], [0, -0.76, 0]),
    D('whistleCord', 'body', [0.03, 0.22, 0.02], [-0.1, 0.62, 0.24]),
    D('whistle', 'body', [0.09, 0.06, 0.06], [-0.1, 0.5, 0.25]),
  ]),
  sportsDay: Object.freeze([
    D('headband', 'head', [1.2, 0.12, 0.92], [0, 0.24, 0], { outline: true }),
    D('zekkenBorder', 'body', [0.3, 0.24, 0.02], [0, 0.4, 0.24]),
    D('zekken', 'body', [0.26, 0.2, 0.02], [0, 0.4, 0.25]),
  ]),
})

export const PLAYER_MESH_DETAIL_GROUPS = Object.freeze(['body', 'head', 'slvL', 'slvR'])

// The detail blocks one PlayerMesh group renders for an outfit, each with its color resolved
// from rosariOutfits.js (0xRRGGBB). [] for the default uniform, 동복 and unknown ids.
export function resolvePlayerMeshOutfitDetails(outfitId, group) {
  const id = resolveRosariOutfitForModel(outfitId, 'legacy').id
  return (PLAYER_MESH_OUTFIT_DETAILS[id] || [])
    .filter((detail) => detail.group === group)
    .map((detail) => ({ ...detail, color: parseInt(getRosariOutfitAccessoryColor(detail.detail).slice(1), 16) }))
}
