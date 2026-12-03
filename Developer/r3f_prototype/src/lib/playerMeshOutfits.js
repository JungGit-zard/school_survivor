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
  // 산타 코트: fur brim over the hair-top edge (hair top y 0.31..0.65, hair clip to 0.68), the red
  // hat in two steps tipping back to a big white pompom (reads from the top-down camera), a black
  // belt over the yellow waist band (0.8 × 0.13 × 0.5 at y 0.1) with a gold buckle, a fur band
  // round the skirt hem (skirt 0.94 × 0.36 × 0.56, bottom y −0.34) and a small gift sack on the
  // back (body back face z −0.23; the head box ends at z −0.29 above y 0.76). 8 blocks = 96 tris.
  santa: Object.freeze([
    D('santaHatBrim', 'head', [1.06, 0.16, 0.9], [0, 0.62, 0], { outline: true }),
    D('santaHat', 'head', [0.86, 0.26, 0.72], [0, 0.82, -0.02], { outline: true }),
    D('santaHat', 'head', [0.48, 0.24, 0.42], [0.06, 1.0, -0.16], { rotation: [-0.45, 0, -0.2] }),
    D('santaPompom', 'head', [0.26, 0.26, 0.26], [0.1, 1.08, -0.4], { outline: true }),
    D('santaBelt', 'body', [0.84, 0.15, 0.54], [0, 0.1, 0]),
    D('santaBuckle', 'body', [0.18, 0.13, 0.04], [0, 0.1, 0.28]),
    D('santaHemFur', 'body', [0.98, 0.1, 0.6], [0, -0.31, 0]),
    D('santaSack', 'body', [0.42, 0.46, 0.34], [0.14, 0.66, -0.46], { outline: true }),
  ]),
  // 과학실 가운: goggles pushed up on the head — a dark strap round the hair top (y 0.55..0.65,
  // outside the hair top ±0.49/±0.41 and the clip) with two yellow lenses on its front, tipped up
  // so they face the camera; a white coat tail below the skirt down to the knee (the legs swing
  // inside it: ±0.35 wide, ≤0.26 deep), three-button closure strip, the blue pen on the right
  // chest beside the strap (x 0.17..0.27), the red ribbon on the shirt V (shirt block z ≤ 0.38)
  // and the green flask below the right hand (hand y −0.76 ± 0.13). 8 blocks = 96 tris.
  labcoat: Object.freeze([
    D('labcoatGoggleStrap', 'head', [1.04, 0.1, 0.88], [0, 0.6, 0]),
    D('labcoatGoggles', 'head', [0.24, 0.17, 0.1], [-0.15, 0.63, 0.47], { rotation: [-0.6, 0, 0], outline: true }),
    D('labcoatGoggles', 'head', [0.24, 0.17, 0.1], [0.15, 0.63, 0.47], { rotation: [-0.6, 0, 0], outline: true }),
    D('labcoatTail', 'body', [0.98, 0.28, 0.6], [0, -0.46, 0], { outline: true }),
    D('labcoatButtons', 'body', [0.04, 0.4, 0.02], [-0.1, 0.42, 0.24]),
    D('labcoatPen', 'body', [0.035, 0.18, 0.035], [0.3, 0.66, 0.245]),
    D('labcoatRibbon', 'body', [0.2, 0.08, 0.03], [0, 0.79, 0.39]),
    D('labcoatFlask', 'slvR', [0.18, 0.2, 0.18], [0, -0.99, 0.02], { outline: true }),
  ]),
  // 곰돌이 잠옷: the 비옷 hood in pyjama pink with two bear ears on top (hood top y 0.7), white
  // polka dots on the front (inside the straps, above the waist band y ≤ 0.165) and a pale blue
  // pillow tucked under the left arm (between the sleeve, x ±0.18, and the body side at +0.26,
  // sticking out front and back). The block player has no leg groups for slippers. 8 blocks = 96 tris.
  pajama: Object.freeze([
    D('pajamaHood', 'head', [1.08, 0.42, 0.92], [0, 0.49, -0.03], { outline: true }),
    D('pajamaHood', 'head', [1.08, 0.62, 0.18], [0, 0, -0.43]),
    D('pajamaBearEars', 'head', [0.22, 0.2, 0.08], [-0.34, 0.78, -0.02], { outline: true }),
    D('pajamaBearEars', 'head', [0.22, 0.2, 0.08], [0.34, 0.78, -0.02], { outline: true }),
    D('pajamaDots', 'body', [0.07, 0.07, 0.02], [-0.08, 0.6, 0.24]),
    D('pajamaDots', 'body', [0.07, 0.07, 0.02], [0.08, 0.42, 0.24]),
    D('pajamaDots', 'body', [0.07, 0.07, 0.02], [-0.05, 0.25, 0.24]),
    D('pajamaPillow', 'slvL', [0.18, 0.34, 0.54], [0.16, -0.36, 0.04], { outline: true }),
  ]),
  // ── 단추 옷 2차 (2026-12-02) ──
  // 검도부 도복: two lighter wrap-collar bands crossing on the chest (inside the straps, below the
  // shirt V block), and the shinai out of the right hand, tipped 0.35 rad down along its own axis
  // (each piece sits at hand + d·(0, −sin, cos) for its distance d from the fist). 6 blocks = 72 tris.
  kendo: Object.freeze([
    D('kendoCollar', 'body', [0.06, 0.5, 0.02], [-0.04, 0.5, 0.24], { rotation: [0, 0, 0.5] }),
    D('kendoCollar', 'body', [0.06, 0.5, 0.02], [0.04, 0.5, 0.25], { rotation: [0, 0, -0.5] }),
    D('kendoShinaiGrip', 'slvR', [0.08, 0.08, 0.34], [0, -0.777, 0.047], { rotation: [0.35, 0, 0] }),
    D('kendoShinaiGuard', 'slvR', [0.2, 0.2, 0.04], [0, -0.842, 0.225], { rotation: [0.35, 0, 0] }),
    D('kendoShinai', 'slvR', [0.07, 0.07, 0.86], [0, -1.0, 0.657], { rotation: [0.35, 0, 0], outline: true }),
    D('kendoShinaiTip', 'slvR', [0.09, 0.09, 0.08], [0, -1.157, 1.089], { rotation: [0.35, 0, 0] }),
  ]),
  // 야구부 유니폼: navy cap crown over the hair top and clip (hair top y 0.31..0.65, ±0.49/±0.41;
  // clip to y 0.68, x 0.465, z 0.38) with the bill out over the fringe (fringe top y 0.36), four
  // pinstripes and the placket on the jersey front, a brown mitt on the left hand. 8 blocks = 96 tris.
  baseball: Object.freeze([
    D('baseballCapCrown', 'head', [1.06, 0.3, 0.9], [0, 0.55, 0], { outline: true }),
    D('baseballCapBill', 'head', [0.66, 0.05, 0.3], [0, 0.45, 0.56], { outline: true }),
    D('baseballStripes', 'body', [0.02, 0.5, 0.02], [-0.13, 0.42, 0.24]),
    D('baseballStripes', 'body', [0.02, 0.5, 0.02], [-0.065, 0.42, 0.24]),
    D('baseballStripes', 'body', [0.02, 0.5, 0.02], [0.065, 0.42, 0.24]),
    D('baseballStripes', 'body', [0.02, 0.5, 0.02], [0.13, 0.42, 0.24]),
    D('baseballStripes', 'body', [0.04, 0.56, 0.025], [0, 0.42, 0.245]),
    D('baseballGlove', 'slvL', [0.36, 0.38, 0.4], [0, -0.78, 0.04], { outline: true }),
  ]),
  // 밴드부 마칭 제복: a tall white shako from mid-hair up (hair top shows below it all round) with a
  // red plume at the front, three gold braid bars across the chest, a red snare drum with a white
  // head on the chest (Terry 2026-12-03: 1.45× bigger, up from the waist; y 0.32..0.58, below the
  // chin at y 0.76, its back clear of the body front z 0.23 and the front straps z ≤ 0.35, between
  // the sleeves at |x| ≥ 0.42) and a drumstick out of the right hand, tipped up.
  // 8 blocks = 96 tris.
  marchingBand: Object.freeze([
    D('bandShako', 'head', [1.04, 0.5, 0.88], [0, 0.72, 0], { outline: true }),
    D('bandPlume', 'head', [0.14, 0.3, 0.14], [0, 1.12, 0.3], { outline: true }),
    D('bandBraid', 'body', [0.3, 0.04, 0.02], [0, 0.6, 0.24]),
    D('bandBraid', 'body', [0.3, 0.04, 0.02], [0, 0.48, 0.24]),
    D('bandBraid', 'body', [0.3, 0.04, 0.02], [0, 0.36, 0.24]),
    D('bandDrum', 'body', [0.58, 0.26, 0.58], [0, 0.45, 0.645], { outline: true }),
    D('bandDrumHead', 'body', [0.52, 0.02, 0.52], [0, 0.59, 0.645]),
    D('bandDrumstick', 'slvR', [0.04, 0.04, 0.42], [0, -0.691, 0.188], { rotation: [-0.35, 0, 0] }),
  ]),
  // 도서부 카디건: round glasses as dark rims above and below each eye block (eyes at x ±0.18,
  // y −0.145..−0.015, front z 0.32) with a bridge, the ribbed cardigan hem band above the waist
  // band, and a red book with its white page block beside the right hand. 8 blocks = 96 tris.
  library: Object.freeze([
    D('libraryGlasses', 'head', [0.2, 0.035, 0.03], [-0.18, 0.005, 0.34]),
    D('libraryGlasses', 'head', [0.2, 0.035, 0.03], [0.18, 0.005, 0.34]),
    D('libraryGlasses', 'head', [0.2, 0.035, 0.03], [-0.18, -0.165, 0.34]),
    D('libraryGlasses', 'head', [0.2, 0.035, 0.03], [0.18, -0.165, 0.34]),
    D('libraryGlasses', 'head', [0.16, 0.03, 0.03], [0, -0.02, 0.34]),
    D('libraryHem', 'body', [0.74, 0.09, 0.5], [0, 0.2, 0]),
    D('libraryBook', 'slvR', [0.1, 0.34, 0.28], [0.1, -0.84, 0.04], { outline: true }),
    D('libraryPages', 'slvR', [0.08, 0.31, 0.28], [0.1, -0.84, 0.055]),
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
