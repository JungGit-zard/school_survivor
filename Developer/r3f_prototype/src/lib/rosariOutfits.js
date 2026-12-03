// Wardrobe outfits: the single palette source for every player model that wears clothes.
//
// Scope: this module is pure data plus one apply function over an already-cloned scene of
// PLAYER_wholebody_refined_t_efe49b7c.glb. Two call sites use it, both per clone, never per frame:
//   - RosariRoom.jsx mountRosariModel      -> the room clone (/assets/rosari-room/<glb>)
//   - PlayerRosariModel.jsx                -> the gameplay/Studio-preview clone of the same
//                                             bytes (src/assets/models/<glb>), so the stage
//                                             shows exactly what the room wardrobe shows.
// playerV9Outfits.js imports this palette and remaps it onto the different v9 GLB.
//
// Still out of scope, and still forbidden here: Firebase/Graphics Studio tuning values,
// PlayerMesh (the procedural box model, which has no garment materials), and any model
// source other than the GLB whose node/material names are hard-coded below. This module
// must not read or write Studio state — it only recolors materials a caller already owns.
// The selected id is persisted as titleSettings.playerOutfit (see titleSettings.js
// loadPlayerOutfit/savePlayerOutfit); ids here must match PLAYER_OUTFIT_IDS and the RTDB rule.
//
// Color arrives in two layers, both applied here, base first:
//   1. ROSARI_BASE_COLORS — what the model looks like with no outfit on.
//   2. the selected outfit's `colors` — per-garment overrides on top of that base.
// An outfit also carries a few low-poly accessory meshes attached to the torso or the hair
// pivot, and may hide a surface it replaces (`hide`), so the silhouette budget stays inside
// the playbook (S-tier masses unchanged; details are color + <=100 tris per outfit).
// `models` says which player appearances can render the look; the rest wear the default.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const DEFAULT_ROSARI_OUTFIT_ID = 'default'

// Layer 1: the base palette, keyed by GLB material base name (".00N" suffix stripped).
//
// Why this exists at all: the GLB's own baseColorFactor values are washed out next to the
// previous model, PLAYER_v9_final.glb, whose hues read as clearly as intended on a phone
// screen. Measured side by side (linear factor -> sRGB) the refined GLB ships jacket
// #dc4b5d against v9 #d42020, skirt #255aa0 against #2d8cff, hair #efafc5 against #ff8fb0,
// and pure-white #ffffff shoes where v9 had slate #8090a8. Both models render through the
// same 5-step toon ramp (lib/toon.js getToonGradient) with emissive black, so the
// comparison is apples to apples and the ramp is NOT the thing to adjust — it is shared
// with every zombie, boss and prop. The values below are v9's, adopted verbatim.
//
// Two layers instead of one GLB edit: the same ~366KB GLB is checked in twice, under
// src/assets/models/ and public/assets/rosari-room/, so patching baseColorFactor would
// mean two binary diffs nobody can review. Recoloring at clone time covers both call
// sites from one reviewable place and leaves the asset bytes untouched.
//
// This is deliberately keyed by material name rather than widened into GARMENT_BY_MATERIAL:
// hair, bag and shoes must stay out of the garment slots, because a slot is also what
// playerV9Outfits.js and playerMeshOutfits.js remap onto the older models.
//
// Untouched on purpose: skin.* (#ffe0c9), tie/tie.001 (#ffcc31) and gold (#ffc231) already
// match or beat v9, and faceSkin is a textured material whose factor does nothing.
export const ROSARI_BASE_COLORS = Object.freeze({
  jacket: '#d42020', // v9 jacket_red
  skirt: '#2d8cff', // v9 skirt_blue
  hair: '#ff8fb0', // v9 pink_hair
  shirt: '#fff8ed', // v9 shirt_white (the wrist cuff bands)
  // The GLB calls these nodes white_collar_*_triangle but ships them pale pink #f9ddea,
  // which is the weakest value step on the whole model: relative luminance 0.78 against
  // the 0.74 of the under-jaw skin right above it, and inner details get no ink line under
  // the stencil outline, so that 0.04 gap was the only thing separating them. v9 has no
  // collar material — its white collar is painted into the uniform-front decal — so shirt
  // white is the matching value. It lifts the collar to 0.95 and the gap to 0.21.
  collar: '#fff8ed',
  roundedShoe: '#8090a8', // v9 shoes_blue; pure white shoes were a second washed-out mass
  // v9's bag is bright pack_blue #38c8f0 everywhere (body, side rails, every strap, top lid
  // band) with dark pack_pocket_blue #1668a0 on the single small front-pocket panel. This
  // GLB splits the bag the same way by area: `backpack` covers the body
  // (rounded_square_blue_backpack_body, 28 tris) plus both shoulder straps
  // (backpack.001/.002, 36 tris each), while `backpackLight` is only the narrow
  // blue_backpack_top_flap (12 tris). So the mass takes v9's bright value and the narrow
  // trim takes the dark one, which keeps v9's light/dark relation even though it inverts
  // this GLB's own (the shipped `backpackLight` #337bd0 was lighter than `backpack`
  // #1f59aa). The material name stays as authored; only its value changes.
  backpack: '#38c8f0',
  backpackLight: '#1668a0',
})

// Garment slots resolved from the GLB's material base name (".00N" suffix stripped)
// or, for skin-material legs that become tights, from the mesh node name.
const GARMENT_BY_MATERIAL = Object.freeze({
  jacket: 'blazer',
  shirt: 'shirt',
  collar: 'collar',
  tie: 'tie',
  skirt: 'skirt',
  sock: 'legwear',
})
const LEGWEAR_NODE_PATTERN = /(upper_leg|lower_leg|sock)/

export const ROSARI_OUTFITS = Object.freeze([
  Object.freeze({
    id: DEFAULT_ROSARI_OUTFIT_ID,
    label: '학교 교복',
    note: '기본 교복이에요.',
    colors: Object.freeze({}),
    accessories: Object.freeze([]),
    models: Object.freeze(['rosari', 'v9', 'legacy']),
  }),
  Object.freeze({
    // 동복 1차: no approved 2D concept exists yet (Graphic_designer/rosari_winter_uniform_pass1.md).
    // Derived from the default uniform identity: same cut, heavier winter palette,
    // white shirt V under blazer lapels, navy tie, wine skirt matching the blazer, dark tights.
    id: 'winter',
    label: '동복',
    note: '동복 1차 시안이에요. 원화 확정 후 다듬을 예정이에요.',
    colors: Object.freeze({
      blazer: '#8a2639',
      shirt: '#fffaf4',
      collar: '#fffaf4',
      tie: '#23305e',
      skirt: '#5c1d2d',
      legwear: '#2c2733',
    }),
    accessories: Object.freeze(['shirtV', 'lapels', 'buttons']),
    models: Object.freeze(['rosari', 'v9', 'legacy']),
  }),
  // ── Stage-clear outfits (S6 four 2026-11-01, Stage 5·6 pair 2026-11-08, finished 2026-11-29) ──
  // Each look is a palette on the existing garment slots plus <=100 triangles of low-poly
  // detail, built around ONE silhouette cue that still reads at gameplay camera distance
  // (Terry 2026-11-29): 비옷 hood + furled umbrella, 체육복 track-pant side stripes,
  // 급식 당번복 kerchief + ladle, 졸업 mortarboard + tassel + diploma, 선도부 red armband +
  // white gloves + whistle, 운동회 red hachimaki + zekken.
  //
  // `models` lists the player appearances that can render the look. Every appearance renders
  // every outfit: rosari through the accessories below, v9 through playerV9Outfits.js (same
  // palette, the same cues refit to the v9 GLB), and the block player (also the title-screen
  // player) through playerMeshOutfits.js (same palette, the same cues as blocks), so the room,
  // the title and gameplay all show the same outfit.
  Object.freeze({
    // 비옷: mustard raincoat (D-4: muted mustard, not primary yellow). The coat replaces the
    // blazer color, the tie becomes the darker front closure, and a hood covers the pink bob,
    // which is the strongest cue at 20px. The skirt shows below the coat as on a real commute.
    id: 'raincoat',
    label: '비옷',
    note: '후드와 접은 우산이 포인트인 비옷이에요.',
    colors: Object.freeze({
      blazer: '#c9a227',
      shirt: '#c9a227',
      collar: '#c9a227',
      tie: '#8f6f1c',
      buttons: '#8f6f1c', // v9 decal only (rosari has no button slot)
      skirt: '#b8931f', // coat hem: the body reads as one long coat, not a blazer over a skirt
    }),
    // A raincoat has no tie: the dark placket strip replaces it as the front closure.
    hide: Object.freeze(['yellow_tie_knot', 'yellow_tie_long_drop']),
    accessories: Object.freeze(['hood', 'coatPlacket', 'umbrellaHandle', 'umbrellaCanopy', 'umbrellaStrap', 'umbrellaTip']),
    models: Object.freeze(['rosari', 'v9', 'legacy']),
  }),
  Object.freeze({
    // 체육복: white jersey + navy track pants. The tie is hidden (a jersey has none) and a navy
    // zipper line takes its place. The skirt cannot be hidden — it is the only surface between
    // the torso hem (y 1.233) and the thigh tops (y 0.891) — so it turns navy with the legs and
    // the lower body reads as one navy block under the white top. The silhouette cue is the
    // navy track-jacket stripe down the outside of each white sleeve: from the gameplay camera
    // the arms are the part of the body that stays in view (the legs hide under the hem), so
    // the stripe sits there rather than on the trouser legs.
    id: 'gym',
    label: '체육복',
    note: '옆선 줄무늬 트레이닝 바지가 포인트인 체육복이에요.',
    colors: Object.freeze({
      blazer: '#f2f4f8',
      shirt: '#1b3f8c',
      collar: '#1b3f8c',
      tie: '#f2f4f8', // v9 decal only: paints the drawn tie into the jersey
      buttons: '#f2f4f8', // v9 decal only
      skirt: '#1b3f8c',
      legwear: '#1b3f8c',
    }),
    hide: Object.freeze(['yellow_tie_knot', 'yellow_tie_long_drop']),
    accessories: Object.freeze(['zipper', 'gymStripeSleeveLeft', 'gymStripeSleeveRight']),
    models: Object.freeze(['rosari', 'v9', 'legacy']),
  }),
  Object.freeze({
    // 급식 당번복 (Terry 2026-11-14: 흰 가운): the white lunch-duty smock (給食当番の白衣) worn over
    // the uniform — a long white coat over the jacket, white sleeves, and its hem covering the
    // skirt (the skirt shell becomes the coat's lower part). The tie is hidden under the closed
    // smock. Crown-only white kerchief with a nape knot, and a steel soup ladle (국자) in the right
    // hand, parented to the hand so it swings with the arm.
    id: 'apron',
    label: '급식 당번복',
    note: '머릿수건과 국자가 포인트인 급식 당번복이에요.',
    colors: Object.freeze({
      blazer: '#f4f4f0',
      shirt: '#f4f4f0',
      collar: '#f4f4f0',
      skirt: '#ecece6', // smock hem, a step darker so the waist line still reads
      tie: '#f4f4f0', // v9 decal only: the closed smock covers the drawn tie (rosari hides its tie)
      buttons: '#f4f4f0', // v9 decal only
    }),
    hide: Object.freeze(['yellow_tie_knot', 'yellow_tie_long_drop']),
    accessories: Object.freeze(['headScarf', 'scarfKnot', 'ladleHandle', 'ladleBowl']),
    models: Object.freeze(['rosari', 'v9', 'legacy']),
  }),
  Object.freeze({
    // 졸업: the default uniform with a black mortarboard and a gold tassel (D-6: no long gown).
    // The cap changes the head *shape*, which no other outfit does; a rolled white diploma with
    // a red ribbon sticks forward out of the right fist as the second cue.
    id: 'grad',
    label: '졸업 모자',
    note: '학사모와 졸업장이 포인트인 졸업 의상이에요.',
    colors: Object.freeze({}),
    accessories: Object.freeze(['capCrown', 'capBoard', 'capTassel', 'capCord', 'diplomaScroll', 'diplomaRibbon']),
    models: Object.freeze(['rosari', 'v9', 'legacy']),
  }),
  // ── Stage 5·6 클리어 의상 (2026-11-08, spec56 B §9 · C-9-4) ───────────────────────────
  Object.freeze({
    // 선도부 교복: navy blazer and skirt over the white shirt, a red tie, a red "선도" armband on
    // the upper sleeve and white gloves. The armband and gloves are the 20px identity cues; a
    // silver whistle on a white cord hangs on the left chest for the close-up views.
    id: 'prefect',
    label: '선도부 교복',
    note: '빨간 완장과 흰 장갑, 호루라기가 포인트인 선도부 교복이에요.',
    colors: Object.freeze({
      blazer: '#1f2a4d',
      shirt: '#fffaf4',
      collar: '#fffaf4',
      tie: '#b3202c',
      skirt: '#2a3558',
    }),
    accessories: Object.freeze(['prefectArmband', 'gloveLeft', 'gloveRight', 'whistleCord', 'whistle']),
    models: Object.freeze(['rosari', 'v9', 'legacy']),
  }),
  Object.freeze({
    // 운동회 체육복 (Terry 2026-11-14: 일본 중학교 체육복, 남색 반바지). White short-sleeve gym T-shirt
    // with navy trim at the collar and sleeve hems, a white name patch (zekken) with a navy border,
    // navy gym shorts, bare legs with the GLB's white socks, and a plain red
    // hachimaki band (no tail pieces at the back). The spec56 yellow (#F2C94C) no longer applies (Terry override).
    // The jacket mesh runs shoulder to wrist, so short sleeves are a skin-colored shell over the
    // forearm half of each sleeve (built from the sleeve's own vertex rings) under a navy hem band;
    // the wrist cuff turns skin too. The skirt is hidden and the shorts fill hem to upper thigh.
    // (Accessory ids still say `buruma*`: they are pinned ids, the shape is plain gym shorts.)
    id: 'sportsDay',
    label: '운동회 체육복',
    note: '빨간 머리띠와 이름표가 포인트인 운동회 체육복이에요.',
    colors: Object.freeze({
      blazer: '#f2f2ee', // white gym T-shirt
      shirt: '#ffe0c9', // wrist cuff band = bare wrist
      collar: '#1f2a4d', // navy neck trim
      tie: '#f2f2ee', // v9 decal only: paints the drawn tie into the tee
      buttons: '#f2f2ee', // v9 decal only
      skirt: '#1f2a4d', // v9 only (the rosari skirt is hidden under the shorts)
    }),
    hide: Object.freeze(['yellow_tie_knot', 'yellow_tie_long_drop', 'reference_tapered_pleated_skirt_shell', 'left_white_cuff_band_at_wrist', 'right_white_cuff_band_at_wrist']),
    accessories: Object.freeze([
      'burumaHips', 'burumaWaistband', 'burumaLegLeft', 'burumaLegRight', 'zekkenBorder', 'zekken',
      'forearmLeft', 'forearmRight', 'sleeveHemLeft', 'sleeveHemRight',
      'headband',
    ]),
    models: Object.freeze(['rosari', 'v9', 'legacy']),
  }),
  // ── 과학실 가운 · 곰돌이 잠옷 (Terry 2026-11-29) ───────────────────────────────────────────
  Object.freeze({
    // 과학실 가운: a knee-length white lab coat over the uniform. The coat replaces the blazer and
    // covers the skirt (the skirt shell is the coat's lower part) and a white tail flares on down
    // to the knee, open at the front. The uniform's tie stays visible at the collar, turned red
    // (= the 졸업장/선도부 ribbon red) with small red ribbon wings beside the knot. Three grey front
    // buttons, a chest pocket with a blue pen. The 20px cue is a pair of yellow goggles pushed up
    // on the head (a dark strap round the hair, two lenses tipped up on the front); a small green
    // conical flask (= the Flask weapon's liquid green #53e028) hangs from the right hand.
    id: 'labcoat',
    label: '과학실 가운',
    note: '머리에 올린 노란 고글과 초록 플라스크가 포인트인 과학실 가운이에요.',
    colors: Object.freeze({
      blazer: '#f7f7f4',
      shirt: '#f7f7f4', // coat cuffs
      collar: '#f7f7f4', // coat collar
      tie: '#c8202f', // the uniform ribbon/tie, red, visible at the collar
      buttons: '#9aa6ba', // v9 decal only
      skirt: '#efefea', // coat lower part, a step darker so the waist line still reads
    }),
    accessories: Object.freeze([
      'labcoatTail', 'labcoatButtons', 'labcoatPocket', 'labcoatPen', 'labcoatRibbon',
      'labcoatGoggleStrap', 'labcoatGoggles', 'labcoatFlask', 'labcoatFlaskNeck',
    ]),
    models: Object.freeze(['rosari', 'v9', 'legacy']),
  }),
  Object.freeze({
    // 곰돌이 잠옷: light-pink pyjama top and bottoms (blazer, skirt and legwear one pink, so the
    // lower body reads as pyjama trousers like the 체육복) with white cuffs and collar and white
    // polka dots on the front. No tie. The 20px cue is the pink hood with two round bear ears in
    // the bear doll's colour (rosariBedroomMesh.js PALETTE.bear #f2c99a); a pale blue pillow is
    // tucked under the left arm and bear-coloured slippers cover the shoes.
    id: 'pajama',
    label: '곰돌이 잠옷',
    note: '곰돌이 귀 후드와 베개가 포인트인 곰돌이 잠옷이에요.',
    colors: Object.freeze({
      blazer: '#ffbfd2',
      shirt: '#fffaf4', // white cuffs
      collar: '#fffaf4', // white collar trim
      tie: '#ffbfd2', // v9 decal only: paints the drawn tie into the pyjama top
      buttons: '#fffaf4', // v9 decal only: white pyjama buttons
      skirt: '#ffbfd2',
      legwear: '#ffbfd2',
    }),
    hide: Object.freeze(['yellow_tie_knot', 'yellow_tie_long_drop']),
    accessories: Object.freeze([
      'pajamaHood', 'pajamaBearEars', 'pajamaDots', 'pajamaPillow',
      'pajamaSlipperLeft', 'pajamaSlipperRight',
    ]),
    models: Object.freeze(['rosari', 'v9', 'legacy']),
  }),
  // ── 단추 옷 2차: 검도부 · 야구부 · 밴드부 · 도서부 (Terry 2026-12-02) ─────────────────────────
  // 2D concept: scratchpad costume1202/concept_sheet.png (threemini 2026-12-02).
  Object.freeze({
    // 검도부 도복: indigo kendo dogi (blazer + cuffs) over navy hakama (the skirt shell is the
    // hakama, the legs turn navy with it so the lower body reads as wide trousers, like the
    // 곰돌이 잠옷). No tie; two lighter-indigo bands cross on the chest as the dogi's wrap collar,
    // and the collar triangles turn the white of the under-kimono. The 20px cue is the bamboo
    // shinai held in the right fist, pointing forward and down: white leather grip, black tsuba,
    // bamboo shaft and a white tip. No men (helmet): the face stays visible.
    id: 'kendo',
    label: '검도부 도복',
    note: '대나무 죽도가 포인트인 검도부 도복이에요.',
    colors: Object.freeze({
      blazer: '#2b3a6e',
      shirt: '#2b3a6e', // dogi sleeve ends
      collar: '#f4f1e6', // white under-kimono collar
      tie: '#2b3a6e', // v9 decal only: the drawn tie disappears into the dogi
      buttons: '#2b3a6e', // v9 decal only
      skirt: '#1c2448', // hakama
      legwear: '#1c2448',
    }),
    hide: Object.freeze(['yellow_tie_knot', 'yellow_tie_long_drop']),
    accessories: Object.freeze(['kendoCollar', 'kendoShinaiGrip', 'kendoShinaiGuard', 'kendoShinai', 'kendoShinaiTip']),
    models: Object.freeze(['rosari', 'v9', 'legacy']),
  }),
  Object.freeze({
    // 야구부 유니폼: white jersey with navy pinstripes and a navy centre placket, navy collar and
    // sleeve ends, off-white baseball pants (skirt + legs one colour). No tie. The 20px cue is the
    // navy cap (crown over the bob + a bill out over the forehead); a brown mitt covers the left hand.
    id: 'baseball',
    label: '야구부 유니폼',
    note: '야구 모자와 글러브가 포인트인 야구부 유니폼이에요.',
    colors: Object.freeze({
      blazer: '#f4f4f0',
      shirt: '#1f2a4d', // navy sleeve ends
      collar: '#1f2a4d',
      tie: '#f4f4f0', // v9 decal only: paints the drawn tie into the jersey
      buttons: '#1f2a4d', // v9 decal only
      skirt: '#ecece6', // baseball pants
      legwear: '#ecece6',
    }),
    hide: Object.freeze(['yellow_tie_knot', 'yellow_tie_long_drop']),
    accessories: Object.freeze(['baseballStripes', 'baseballCapCrown', 'baseballCapBill', 'baseballGlove']),
    models: Object.freeze(['rosari', 'v9', 'legacy']),
  }),
  Object.freeze({
    // 밴드부 마칭 제복: royal-blue band jacket with gold collar and cuffs and gold braid (three
    // frogging bars on a centre cord) across the chest, dark navy skirt. No tie. The 20px cue is the tall
    // white shako with a red plume (from the top-down camera: a white disc with a red tuft); a big
    // red snare drum with a white head rides on the chest (Terry 2026-12-03) and the right hand holds a
    // wooden drumstick.
    id: 'marchingBand',
    label: '밴드부 마칭 제복',
    note: '깃털 달린 모자와 작은 북이 포인트인 밴드부 마칭 제복이에요.',
    colors: Object.freeze({
      blazer: '#1e46a0',
      shirt: '#e6b04a', // gold cuffs
      collar: '#e6b04a', // gold collar
      tie: '#1e46a0', // v9 decal only: the drawn tie disappears into the jacket
      buttons: '#e6b04a', // v9 decal only: gold buttons
      skirt: '#1a2f6e', // dark navy, so the drum's white head reads against it from above
    }),
    hide: Object.freeze(['yellow_tie_knot', 'yellow_tie_long_drop']),
    accessories: Object.freeze(['bandBraid', 'bandShako', 'bandPlume', 'bandDrum', 'bandDrumHead', 'bandDrumstick']),
    models: Object.freeze(['rosari', 'v9', 'legacy']),
  }),
  Object.freeze({
    // 도서부 카디건: a camel school cardigan over the uniform (blazer slot) with ribbed cuffs and a
    // ribbed hem band, two brown buttons below the tie, the white shirt V and collar showing at the
    // neck and a green ribbon tie on show. The skirt stays the uniform skirt. The 20px cue is a pair
    // of round dark glasses on the face; a red hardback book with white page edges is in the right hand.
    id: 'library',
    label: '도서부 카디건',
    note: '동그란 안경과 책이 포인트인 도서부 카디건이에요.',
    colors: Object.freeze({
      blazer: '#d9c7a0',
      shirt: '#c9b48a', // ribbed cuffs
      collar: '#fffaf4', // white shirt collar
      tie: '#2f6b4a', // green ribbon tie, visible
      buttons: '#7a5a3a', // v9 decal only: brown cardigan buttons
    }),
    accessories: Object.freeze(['libraryShirtV', 'libraryButtons', 'libraryHem', 'libraryGlasses', 'libraryBook', 'libraryPages']),
    models: Object.freeze(['rosari', 'v9', 'legacy']),
  }),
  // ── 기간 한정 (seasonal) ─────────────────────────────────────────────────────────────────
  Object.freeze({
    // 산타 코트 (Terry 2026-11-29, everyone may wear it until 12-25; the id is never saved — see
    // playerOutfitIds.js SEASONAL_OUTFIT_IDS). Red coat (blazer + skirt one red, = the XSG Santa
    // zombie's coat #c4202a), white fur collar and cuffs (collar/shirt slots = the zombie's fur
    // #f4f1e6), a white fur front strip where the tie was, a black belt with a gold buckle and a
    // white fur band round the hem. The 20px cue is the red Santa hat with its thick white brim
    // and a big white pompom on the tip, which tips back so the pompom shows from the top-down
    // camera; a small brown gift sack (the XSG sack's colours) rides on the backpack.
    id: 'santa',
    label: '산타 코트',
    note: '빨간 산타 모자와 작은 선물 자루가 포인트인 산타 코트예요.',
    colors: Object.freeze({
      blazer: '#c4202a',
      shirt: '#f4f1e6', // white fur cuffs
      collar: '#f4f1e6', // white fur collar
      tie: '#f4f1e6', // v9 decal only: the drawn tie becomes the fur front strip
      buttons: '#f4f1e6', // v9 decal only
      skirt: '#c4202a', // coat skirt: torso and skirt read as one red coat
    }),
    hide: Object.freeze(['yellow_tie_knot', 'yellow_tie_long_drop']),
    accessories: Object.freeze([
      'santaHatBrim', 'santaHat', 'santaPompom',
      'santaFurPlacket', 'santaBelt', 'santaBuckle', 'santaHemFur',
      'santaSack', 'santaSackTie',
    ]),
    models: Object.freeze(['rosari', 'v9', 'legacy']),
  }),
])

export const ROSARI_OUTFIT_IDS = Object.freeze(ROSARI_OUTFITS.map((outfit) => outfit.id))

export function resolveRosariOutfit(id) {
  return ROSARI_OUTFITS.find((outfit) => outfit.id === id) || ROSARI_OUTFITS[0]
}

// Whether `model` ('rosari' | 'v9' | 'legacy') can render this outfit's look. The default
// uniform renders everywhere; an outfit without a `models` list is rosari-only.
export function isRosariOutfitSupportedOn(id, model) {
  const outfit = resolveRosariOutfit(id)
  if (outfit.id === DEFAULT_ROSARI_OUTFIT_ID) return true
  return (outfit.models || ['rosari']).includes(model)
}

// The outfit a given player model actually wears: the chosen one when it can render it,
// otherwise the school uniform (default).
export function resolveRosariOutfitForModel(id, model) {
  return isRosariOutfitSupportedOn(id, model) ? resolveRosariOutfit(id) : ROSARI_OUTFITS[0]
}

export function getRosariMaterialBaseName(name) {
  return String(name || '').replace(/\.\d+$/, '')
}

// Which garment slot a mesh/material pair belongs to, or null (skin, hair, face, shoes, bag).
export function getRosariGarmentSlot(meshName, materialName) {
  if (LEGWEAR_NODE_PATTERN.test(meshName || '')) return 'legwear'
  return GARMENT_BY_MATERIAL[getRosariMaterialBaseName(materialName)] || null
}

// Torso-space coordinates measured from the GLB: front face z≈0.322–0.326 for
// y 1.23–1.70, tapering to z 0.305 at the shoulder line y 1.959. Tie spans x ±0.067,
// y 1.395–1.93 at z ≤ 0.353, so the shirt V sits behind it and buttons sit below its tip.
const ACCESSORY_DEPTH = 0.012
const SHIRT_V_Z = 0.326
const LAPEL_Z = 0.33
const BUTTON_Z = 0.334

const nonIndexed = (geometry) => (geometry.index ? geometry.toNonIndexed() : geometry)

export function extrudedTriangle(points, z) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: ACCESSORY_DEPTH, bevelEnabled: false, curveSegments: 1 })
  geometry.translate(0, 0, z)
  return geometry
}

function buildShirtV() {
  return extrudedTriangle([[-0.15, 1.935], [0.16, 1.935], [0.005, 1.47]], SHIRT_V_Z)
}

function buildLapels() {
  const left = extrudedTriangle([[-0.15, 1.935], [-0.005, 1.47], [-0.29, 1.79]], LAPEL_Z)
  const right = extrudedTriangle([[0.16, 1.935], [0.315, 1.79], [0.015, 1.47]], LAPEL_Z)
  const merged = mergeGeometries([nonIndexed(left), nonIndexed(right)])
  left.dispose(); right.dispose()
  return merged
}

function buildButtons() {
  const parts = [1.345, 1.275].map((y) => {
    const disc = new THREE.CylinderGeometry(0.022, 0.022, ACCESSORY_DEPTH, 8)
    disc.rotateX(Math.PI / 2)
    disc.translate(0.005, y, BUTTON_Z)
    return disc
  })
  const merged = mergeGeometries(parts.map(nonIndexed))
  for (const part of parts) part.dispose()
  return merged
}

// 체육복 zipper: a thin navy strip down the torso center where the (hidden) tie was.
function buildZipper() {
  return extrudedTriangle([[-0.014, 1.25], [0.014, 1.25], [0.014, 1.8], [-0.014, 1.8]], SHIRT_V_Z)
}

// A thin box (12 tris) laid along the segment p0→p1, `thick` deep toward `out` (unit vector,
// starting at the segment) and `wide` across. Basis (out, along, out×along) stays right-handed
// for either side of the body, so the faces keep their outward winding.
export function slabAlong(p0, p1, out, thick, wide) {
  const a = new THREE.Vector3(...p0)
  const b = new THREE.Vector3(...p1)
  const along = new THREE.Vector3().subVectors(b, a)
  const o = new THREE.Vector3(...out).normalize()
  const across = new THREE.Vector3().crossVectors(o, along).normalize().multiplyScalar(wide)
  const geometry = new THREE.BoxGeometry(1, 1, 1)
  const center = a.clone().add(b).multiplyScalar(0.5).addScaledVector(o, thick / 2)
  geometry.applyMatrix4(new THREE.Matrix4().makeBasis(o.clone().multiplyScalar(thick), along, across).setPosition(center))
  return geometry
}


// 비옷 placket: same strip as the 체육복 zipper, in the dark coat color, where the hidden tie was.
function buildCoatPlacket() {
  return buildZipper()
}

// 운동회 zekken (name patch): a flat white rectangle on the chest over a slightly larger navy one,
// which shows as a thin border. Flat shapes (2 tris each): the chest front is the only view.
export function flatRect(x0, y0, x1, y1, z) {
  const shape = new THREE.Shape([new THREE.Vector2(x0, y0), new THREE.Vector2(x1, y0), new THREE.Vector2(x1, y1), new THREE.Vector2(x0, y1)])
  const geometry = new THREE.ShapeGeometry(shape, 1)
  geometry.translate(0, 0, z)
  return geometry
}

function buildZekkenBorder() {
  return flatRect(-0.15, 1.41, 0.15, 1.66, SHIRT_V_Z + 0.006)
}

function buildZekken() {
  return flatRect(-0.13, 1.43, 0.13, 1.64, SHIRT_V_Z + 0.009)
}

// 운동회 gym shorts (ids keep the old `buruma` name), ordinary athletic shorts with the same coverage as before (torso hem
// down to y 0.82 on the upper thigh):
//  - hips: a static open 6-sided prism from y 0.92 to 1.20 around the pelvis; its widest faces
//    sit mid-depth so the hips read slightly rounded, and it tapers 5% toward the bottom.
//    It encloses the torso hem box (x −0.401..0.427, z −0.22..0.326).
//  - waistband: a darker, 4% wider ring of the same hexagon at y 1.18–1.26, over the torso hem.
//  - legs: one open 4-sided tube per thigh, parented to the thigh mesh so it swings with the
//    leg, from just above the thigh top down to y ≈0.82. The hips stop at 0.92, so between the
//    two tubes there is a visible crotch split instead of a skirt-like box.
const BURUMA_HEX = [[-0.47, 0.05], [-0.42, 0.38], [0.45, 0.38], [0.5, 0.05], [0.45, -0.27], [-0.42, -0.27]]
const BURUMA_CENTER = [0.015, 0.055]

function hexRing(scaleTop, yTop, scaleBottom, yBottom) {
  const at = ([x, z], k, y) => [BURUMA_CENTER[0] + (x - BURUMA_CENTER[0]) * k, y, BURUMA_CENTER[1] + (z - BURUMA_CENTER[1]) * k]
  const positions = []
  for (let j = 0; j < BURUMA_HEX.length; j += 1) {
    const a = BURUMA_HEX[j]; const b = BURUMA_HEX[(j + 1) % BURUMA_HEX.length]
    const a0 = at(a, scaleTop, yTop); const b0 = at(b, scaleTop, yTop)
    const a1 = at(a, scaleBottom, yBottom); const b1 = at(b, scaleBottom, yBottom)
    // Hexagon points run clockwise seen from above (+y), so this winding faces outward.
    positions.push(...a0, ...a1, ...b0, ...b0, ...a1, ...b1)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

function buildBurumaHips() {
  return hexRing(1, 1.2, 0.95, 0.92)
}

function buildBurumaWaistband() {
  return hexRing(1.04, 1.26, 1.04, 1.18)
}

// Thigh mesh local bounds (relative to its hip pivot + 0.01): left x −0.157..0.164,
// z −0.126..0.152; right x −0.142..0.179, z −0.118..0.161; top at y −0.069. The tube clears the
// thigh by 0.03 per side and spans y +0.02 (inside the hips) to −0.15 (model y ≈0.82).
function burumaLegTube(minX, maxX, minZ, maxZ) {
  const geometry = new THREE.CylinderGeometry(1, 1, 1, 4, 1, true)
  geometry.rotateY(Math.PI / 4)
  geometry.scale((maxX - minX) / 2 / Math.SQRT1_2 + 0.03 / Math.SQRT1_2, 0.17, (maxZ - minZ) / 2 / Math.SQRT1_2 + 0.03 / Math.SQRT1_2)
  geometry.translate((minX + maxX) / 2, -0.065, (minZ + maxZ) / 2)
  return geometry
}

const buildBurumaLegLeft = () => burumaLegTube(-0.157, 0.164, -0.126, 0.152)
const buildBurumaLegRight = () => burumaLegTube(-0.142, 0.179, -0.118, 0.161)

// Short sleeves on a sleeve mesh that runs shoulder to wrist. The sleeve is a 6-sided prism with
// three vertex rings (shoulder, mid, wrist) in its own space; the shell reads those rings from the
// parent geometry and wraps the mid→wrist half, pushed out from each ring's center by `expand`.
function readSleeveRings(parent) {
  const position = parent?.geometry?.attributes?.position
  if (!position) return null
  const unique = new Map()
  for (let i = 0; i < position.count; i += 1) {
    const v = [position.getX(i), position.getY(i), position.getZ(i)]
    unique.set(v.map((n) => n.toFixed(4)).join(','), v)
  }
  const points = [...unique.values()].sort((a, b) => a[1] - b[1])
  if (points.length !== 18) return null
  const rings = [points.slice(0, 6), points.slice(6, 12), points.slice(12, 18)] // wrist, mid, shoulder
  return rings.map((ring) => {
    const c = ring.reduce((acc, v) => [acc[0] + v[0] / 6, acc[1] + v[1] / 6, acc[2] + v[2] / 6], [0, 0, 0])
    const sorted = [...ring].sort((a, b) => Math.atan2(a[2] - c[2], a[0] - c[0]) - Math.atan2(b[2] - c[2], b[0] - c[0]))
    return { c, verts: sorted }
  })
}

// `bodyDir` (+1 / −1) is the sleeve-local x direction toward the torso; `skip` drops that many
// faces nearest the body (ranked toward the body first, then toward the back), which sit against
// the torso and are not seen, to keep the outfit inside its triangle budget.
function sleeveBand(parent, fromT, toT, expand, bodyDir = 0, skip = 0) {
  const rings = readSleeveRings(parent)
  if (!rings) return new THREE.BufferGeometry()
  const [wrist, mid] = rings
  const at = (t, j) => {
    const a = mid.verts[j]; const b = wrist.verts[j]
    const ca = mid.c; const cb = wrist.c
    const c = [ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t]
    const v = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
    return { v: [c[0] + (v[0] - c[0]) * expand, v[1], c[2] + (v[2] - c[2]) * expand], c }
  }
  const faceScore = (j) => {
    const k = (j + 1) % 6
    const ox = (mid.verts[j][0] + mid.verts[k][0]) / 2 - mid.c[0]
    const oz = (mid.verts[j][2] + mid.verts[k][2]) / 2 - mid.c[2]
    return bodyDir * ox - 0.3 * oz
  }
  const skipped = new Set([0, 1, 2, 3, 4, 5].sort((a, b) => faceScore(b) - faceScore(a)).slice(0, skip))
  const positions = []
  for (let j = 0; j < 6; j += 1) {
    if (skipped.has(j)) continue
    const k = (j + 1) % 6
    const quad = [at(fromT, j), at(fromT, k), at(toT, k), at(toT, j)]
    for (const [a, b, c] of [[quad[0], quad[1], quad[2]], [quad[0], quad[2], quad[3]]]) {
      // Wind every triangle outward (away from the ring center).
      const e1 = [b.v[0] - a.v[0], b.v[1] - a.v[1], b.v[2] - a.v[2]]
      const e2 = [c.v[0] - a.v[0], c.v[1] - a.v[1], c.v[2] - a.v[2]]
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
      const out = [a.v[0] - a.c[0], 0, a.v[2] - a.c[2]]
      const tri = n[0] * out[0] + n[2] * out[2] >= 0 ? [a, b, c] : [a, c, b]
      for (const p of tri) positions.push(...p.v)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

// Bare forearm (mid ring → wrist ring) and the navy hem band at the mid ring. The left sleeve
// hangs at −x, so the torso is +x in its space; the right sleeve mirrors that.
const buildForearmLeft = (parent) => sleeveBand(parent, 0.08, 1, 1.05, 1, 1)
const buildForearmRight = (parent) => sleeveBand(parent, 0.08, 1, 1.05, -1, 1)
const buildSleeveHemLeft = (parent) => sleeveBand(parent, -0.06, 0.1, 1.1, 1, 2)
const buildSleeveHemRight = (parent) => sleeveBand(parent, -0.06, 0.1, 1.1, -1, 2)

// 체육복 sleeve stripe: in the sleeve mesh's own space, along its outermost corner column (the
// ring vertex furthest from the torso on the shoulder, mid and wrist rings, read from the sleeve
// geometry like the 운동회 short sleeves), as two slabs shoulder→mid→wrist merged into one mesh
// (24 tris), each pushed out from its ring center. `bodyDir` is the sleeve-local x toward the torso.
export const GYM_STRIPE_THICK = 0.022
export const GYM_STRIPE_WIDE = 0.08
function buildGymSleeveStripe(parent, bodyDir) {
  const rings = readSleeveRings(parent)
  if (!rings) {
    // Not the shipped six-sided sleeve: one straight slab down the outer side of its bounds.
    const box = new THREE.Box3()
    if (parent?.geometry?.attributes?.position) box.setFromBufferAttribute(parent.geometry.attributes.position)
    else box.set(new THREE.Vector3(-0.1, -0.3, -0.1), new THREE.Vector3(0.1, 0.3, 0.1))
    const x = bodyDir > 0 ? box.min.x : box.max.x
    const z = (box.min.z + box.max.z) / 2
    return slabAlong([x, box.max.y, z], [x, box.min.y, z], [-bodyDir, 0, 0], GYM_STRIPE_THICK, GYM_STRIPE_WIDE)
  }
  const outer = rings.map(({ c, verts }) => {
    const v = verts.reduce((best, p) => (-bodyDir * (p[0] - c[0]) > -bodyDir * (best[0] - c[0]) ? p : best))
    return { v, out: new THREE.Vector3(v[0] - c[0], 0, v[2] - c[2]).normalize() }
  })
  const [wrist, mid, shoulder] = outer
  const slab = (a, b) => slabAlong(a.v, b.v, a.out.clone().add(b.out).normalize().toArray(), GYM_STRIPE_THICK, GYM_STRIPE_WIDE)
  const parts = [slab(shoulder, mid), slab(mid, wrist)]
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}
const buildGymStripeSleeveLeft = (parent) => buildGymSleeveStripe(parent, 1)
const buildGymStripeSleeveRight = (parent) => buildGymSleeveStripe(parent, -1)

// 비옷 folded umbrella (Terry's reference), held like the ladle in right_simple_lowpoly_hand_mitten's
// own space: a dark J-hook rises out of the fist and curls outward; right under the hand the
// furled canopy is at its widest (the gathered, flared fabric edge), a white strap wraps it just
// below that, and it tapers steadily to a thin dark tip near the ankle. 5-sided, so the flared
// top reads blocky like the reference. Navy, not the reference's orange: next to the mustard
// coat navy is the strongest value contrast at phone size, while orange would melt into the coat.
// Budget: hook 18 + canopy 20 + strap 10 + tip 3 = 51 (the hood dropped to 34 to make room).

// A 3-sided tube along a polyline (open ends), for the hook.
function polyTube(points, radius) {
  const rings = points.map((p, i) => {
    const a = points[Math.max(0, i - 1)]; const b = points[Math.min(points.length - 1, i + 1)]
    const t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
    const n = new THREE.Vector3(0, 0, 1).cross(t)
    if (n.lengthSq() < 1e-6) n.set(1, 0, 0)
    n.normalize()
    const m = new THREE.Vector3().crossVectors(t, n)
    return [0, 1, 2].map((k) => {
      const ang = (k / 3) * Math.PI * 2
      return new THREE.Vector3(...p).addScaledVector(n, Math.cos(ang) * radius).addScaledVector(m, Math.sin(ang) * radius)
    })
  })
  const positions = []
  for (let i = 0; i < rings.length - 1; i += 1) {
    for (let k = 0; k < 3; k += 1) {
      const a = rings[i][k]; const b = rings[i][(k + 1) % 3]; const c = rings[i + 1][k]; const d = rings[i + 1][(k + 1) % 3]
      positions.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...b.toArray(), ...d.toArray(), ...c.toArray())
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

// Hand y 0.128..0.354, x 0..0.212 (+x is the outer side; +y runs up into the forearm). The shaft
// runs from the canopy top up through the fist, then the J curls out past the hand's outer side
// and down, so the hook shows beside the fist instead of disappearing into the sleeve.
function buildUmbrellaHandle() {
  return polyTube([[0.106, 0.06, 0.075], [0.106, 0.3, 0.075], [0.3, 0.38, 0.075], [0.38, 0.2, 0.075]], 0.045)
}

const UMBRELLA_SEGMENTS = 5
function umbrellaRing(r, y, j) {
  const a = (j / UMBRELLA_SEGMENTS) * Math.PI * 2
  return [0.106 + r * Math.sin(a), y, 0.075 + r * Math.cos(a)]
}

// Profile [radius, y]: flare out from under the hand to the widest edge, then one long taper.
const UMBRELLA_PROFILE = [[0.15, 0.08], [0.22, -0.03], [0.03, -0.8]]
function buildUmbrellaCanopy() {
  const positions = []
  for (let i = 0; i < UMBRELLA_PROFILE.length - 1; i += 1) {
    const [r0, y0] = UMBRELLA_PROFILE[i]; const [r1, y1] = UMBRELLA_PROFILE[i + 1]
    for (let j = 0; j < UMBRELLA_SEGMENTS; j += 1) {
      const a = umbrellaRing(r0, y0, j); const b = umbrellaRing(r0, y0, j + 1)
      const c = umbrellaRing(r1, y1, j); const d = umbrellaRing(r1, y1, j + 1)
      positions.push(...a, ...c, ...b, ...b, ...c, ...d)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

// The strap just below the widest edge (canopy r ≈0.21 → 0.195 over y −0.07..−0.13), same
// 5 corners as the canopy and slightly outside it.
function buildUmbrellaStrap() {
  const geometry = new THREE.CylinderGeometry(0.228, 0.212, 0.06, UMBRELLA_SEGMENTS, 1, true)
  geometry.translate(0.106, -0.1, 0.075)
  return geometry
}

// An open cone as a plain triangle fan (one triangle per side). three.js ConeGeometry keeps a
// degenerate apex row, which doubles the count for the same shape.
function fanCone(radius, topY, apexY, segments, x, z) {
  const positions = []
  for (let j = 0; j < segments; j += 1) {
    const a0 = (j / segments) * Math.PI * 2
    const a1 = ((j + 1) / segments) * Math.PI * 2
    positions.push(
      x + radius * Math.sin(a0), topY, z + radius * Math.cos(a0),
      x, apexY, z,
      x + radius * Math.sin(a1), topY, z + radius * Math.cos(a1),
    )
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

// Thin dark ferrule closing the taper at the bottom.
function buildUmbrellaTip() {
  return fanCone(0.03, -0.8, -0.9, 3, 0.106, 0.075)
}

// 급식 국자 (soup ladle) in right_simple_lowpoly_hand_mitten's own space (local bounds
// x 0..0.212, y 0.128..0.354, z −0.085..0.234; its axes are within 18° of model axes at rest).
// The handle runs through the fist from just above the hand down past it; the bowl hangs at the
// bottom end, a little forward so the handle meets its back rim, opening upward.
function buildLadleHandle() {
  const geometry = new THREE.BoxGeometry(0.035, 0.62, 0.035)
  geometry.translate(0.106, 0.11, 0.075)
  return geometry
}

function buildLadleBowl() {
  const geometry = new THREE.SphereGeometry(0.13, 5, 2, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)
  geometry.translate(0.106, -0.18, 0.195)
  return geometry
}

// 급식 당번복 bib: on the belly/chest, narrow at the top so it stays inside the backpack
// straps (x ±0.167). Ends at the torso hem y 1.24 (never lower: legs swing below it).
function buildApronBib() {
  return extrudedTriangle([[-0.3, 1.24], [0.3, 1.24], [0.15, 1.72], [-0.15, 1.72]], SHIRT_V_Z)
}

// Head accessories live in removable_hair_pivot space, which is the bob mesh's own space
// (bob local bounds x −0.633..0.658, y 0.080..1.269, z −0.589..0.585; model y = local + 1.88).
// Measured bob radius around this axis, max over all angles: 0.746 at the hem (y 0.08–0.1),
// 0.741 at y 0.6, 0.666 at y 0.9, 0.549 at y 1.1, 0.224 at y 1.2, apex y 1.269.
const HAIR_AXIS_X = 0.0125
const HAIR_AXIS_Z = -0.002

// A lathe-like shell around the hair axis. `rings` are [y, radius] bottom to top, closed by a
// fan to `apexY`. Rows below `openBelowY` skip the segments facing +z, leaving a face window
// of ±(openSegments·step) around the front. Indexed so normals stay smooth under toon shading.
function buildHeadShell(rings, apexY, { segments = 10, openBelowY = -Infinity, openSegments = 1 } = {}) {
  const step = (Math.PI * 2) / segments
  const positions = []
  for (const [y, r] of rings) {
    for (let j = 0; j < segments; j += 1) {
      const a = (j - 0.5) * step // segment j is centered on angle j·step (0 = +z, facing front)
      positions.push(HAIR_AXIS_X + r * Math.sin(a), y, HAIR_AXIS_Z + r * Math.cos(a))
    }
  }
  const apex = positions.length / 3
  positions.push(HAIR_AXIS_X, apexY, HAIR_AXIS_Z)
  const index = []
  const isFront = (j) => j <= openSegments || j >= segments - openSegments
  for (let i = 0; i < rings.length - 1; i += 1) {
    const open = rings[i + 1][0] <= openBelowY
    for (let j = 0; j < segments; j += 1) {
      if (open && isFront(j)) continue
      const a = i * segments + j
      const b = i * segments + ((j + 1) % segments)
      const c = a + segments
      const d = b + segments
      index.push(a, b, c, b, d, c)
    }
  }
  const top = (rings.length - 1) * segments
  for (let j = 0; j < segments; j += 1) index.push(top + j, top + ((j + 1) % segments), apex)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

// 비옷 hood: stops above the bob hem (y 0.35) so the pink hair shows below it all around, and the
// face window is the whole front half below the forehead so pink side hair frames the face —
// a full mustard shell over the bob read as blonde hair at gameplay size.
// 8 sides and 3 rings (34 tris) to leave room for the umbrella. Checked against every bob
// vertex (all 408-tri bob positions vs the octagon edge at that height and angle): nothing pokes
// out above the face window; the top ring sits at r 0.6 (a 0.52 ring let the crown corners
// through by 0.03). The face window is the front three segments below y 0.9.
function buildHood() {
  return buildHeadShell([[0.35, 0.815], [0.9, 0.78], [1.2, 0.6]], 1.38, { segments: 8, openBelowY: 1.0, openSegments: 1 })
}

// 급식 당번복 삼각건: a crown-only kerchief (from the brow line up), so the pink bob shows at the
// sides and back. The face window stays open on the lowest row.
function buildHeadScarf() {
  return buildHeadShell([[0.75, 0.72], [0.95, 0.75], [1.15, 0.62], [1.3, 0.3]], 1.34, { openBelowY: 0.95 })
}

// The kerchief's knot tail: a flat triangle pointing down at the nape, just behind the shell.
function buildScarfKnot() {
  return extrudedTriangle([[HAIR_AXIS_X - 0.18, 0.86], [HAIR_AXIS_X + 0.18, 0.86], [HAIR_AXIS_X, 0.5]], HAIR_AXIS_Z - 0.8)
}

// 졸업 mortarboard: an open 8-sided crown sitting on the top of the bob, a flat square board on
// it and a gold tassel hanging off the front-right corner. No cylinders for small round parts
// (design doc §6 rule 1) — every piece is a box or an uncapped ring.
function buildCapCrown() {
  const geometry = new THREE.CylinderGeometry(0.52, 0.68, 0.25, 8, 1, true)
  geometry.translate(HAIR_AXIS_X, 1.18, HAIR_AXIS_Z)
  return geometry
}

function buildCapBoard() {
  const geometry = new THREE.BoxGeometry(1.24, 0.04, 1.24)
  geometry.translate(HAIR_AXIS_X, 1.32, HAIR_AXIS_Z)
  return geometry
}

// Cord on top of the board from its center to the tassel corner (direction (0.6, 0, 0.3)).
function buildCapCord() {
  const geometry = new THREE.BoxGeometry(0.67, 0.02, 0.025)
  geometry.rotateY(-Math.atan2(0.3, 0.6))
  geometry.translate(HAIR_AXIS_X + 0.3, 1.35, HAIR_AXIS_Z + 0.15)
  return geometry
}

function buildCapTassel() {
  const geometry = new THREE.BoxGeometry(0.035, 0.26, 0.035)
  geometry.translate(HAIR_AXIS_X + 0.63, 1.17, HAIR_AXIS_Z + 0.3)
  return geometry
}

// 졸업장: a rolled white diploma held like a baton in the right mitten's own space (hand center
// x 0.106, y 0.24, z 0.075), its axis along +z so it sticks forward out of the fist and reads
// from the top-down camera. Capped 6-sided tube (24 tris) + an open red ribbon ring (12 tris)
// on the part in front of the fist.
function buildDiplomaScroll() {
  const geometry = new THREE.CylinderGeometry(0.062, 0.062, 0.6, 6, 1, false)
  geometry.rotateX(Math.PI / 2)
  geometry.translate(0.106, 0.235, 0.2)
  return geometry
}

function buildDiplomaRibbon() {
  const geometry = new THREE.CylinderGeometry(0.072, 0.072, 0.06, 6, 1, true)
  geometry.rotateX(Math.PI / 2)
  geometry.translate(0.106, 0.235, 0.38)
  return geometry
}

// 선도부 whistle: a white cord from under the left collar point down the left chest (between the
// tie x ±0.067 and the left backpack strap x ≤ −0.169) to a small silver whistle, torso space.
function buildWhistleCord() {
  return slabAlong([-0.09, 1.83, 0.326], [-0.13, 1.585, 0.326], [0, 0, 1], 0.012, 0.02)
}

function buildWhistle() {
  const geometry = new THREE.BoxGeometry(0.07, 0.045, 0.05)
  geometry.translate(-0.13, 1.56, 0.352)
  return geometry
}

// 선도부 armband: an uncapped 8-sided ring around the upper sleeve, in the sleeve mesh's own
// space (left_upper_sleeve_continuous_to_white_cuff local bounds x −0.214..0.154,
// y −0.349..0.284, z −0.071..0.325 → axis x −0.03, z 0.127, half width ≤ 0.198).
// 0.14 tall (was 0.1) so the red band stays a readable block on the swinging arm.
function buildPrefectArmband() {
  const geometry = new THREE.CylinderGeometry(0.215, 0.215, 0.14, 8, 1, true)
  geometry.translate(-0.03, -0.12, 0.127)
  return geometry
}

// White gloves: a box shell just outside each mitten hand, in the hand mesh's own space.
// Mitten local bounds — left x −0.192..0.043, y 0.153..0.373, z −0.040..0.281;
// right x 0.000..0.212, y 0.128..0.354, z −0.085..0.234. Shell = bounds + 0.015 per side.
function buildGloveShell(min, max) {
  const pad = 0.015
  const geometry = new THREE.BoxGeometry(max[0] - min[0] + pad * 2, max[1] - min[1] + pad * 2, max[2] - min[2] + pad * 2)
  geometry.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2)
  return geometry
}

function buildGloveLeft() {
  return buildGloveShell([-0.192, 0.153, -0.04], [0.043, 0.373, 0.281])
}

function buildGloveRight() {
  return buildGloveShell([0, 0.128, -0.085], [0.212, 0.354, 0.234])
}

// 운동회 hachimaki: an uncapped 10-sided band on the forehead line, just above the bangs' edge
// (bob radius ≈0.703 at y 0.75 → 0.666 at y 0.9). Radii are set so the 10-gon's inradius clears
// the bob (0.745·cos18° = 0.709, 0.71·cos18° = 0.675): it hugs without corners poking through,
// and it sits below the crown's rounding, so no edge sticks out sideways above the hair.
function buildHeadband() {
  const geometry = new THREE.CylinderGeometry(0.71, 0.745, 0.15, 10, 1, true)
  geometry.translate(HAIR_AXIS_X, 0.825, HAIR_AXIS_Z)
  return geometry
}

// ── 산타 코트 (2026-11-29) ─────────────────────────────────────────────────────────────────
// Budget: brim 20 + hat 10 + pompom 8 + placket 2 + belt 12 + buckle 2 + hem 16 + sack 20 +
// sack tie 8 = 98 triangles.
//
// An open cone as a triangle fan from a ring of points to an apex that need not sit above the
// ring's center (the Santa hat's tip flops back). Same per-side winding as fanCone.
export function fanToApex(ring, apex) {
  const positions = []
  for (let j = 0; j < ring.length; j += 1) positions.push(...ring[j], ...apex, ...ring[(j + 1) % ring.length])
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

// Points of a regular `segments`-gon of radius r at height y around (x, z), angle 0 = +z.
export function ringPoints(x, y, z, r, segments) {
  return Array.from({ length: segments }, (_, j) => {
    const a = (j / segments) * Math.PI * 2
    return [x + r * Math.sin(a), y, z + r * Math.cos(a)]
  })
}

// Hair-pivot space, like the other head shells. The thick fur brim sits above the forehead line
// (y 0.85–1.05, bob radius ≤ 0.70 there; the 10-gon inradius is 0.70–0.73). The red cone starts
// inside the brim top and tips back and to the right, so the pompom on its tip reads from the
// top-down camera; it encloses the crown (bob radius 0.549 at y 1.1, 0.224 at y 1.2).
export const SANTA_HAT_APEX = Object.freeze([HAIR_AXIS_X + 0.22, 1.9, HAIR_AXIS_Z - 0.3])
function buildSantaHatBrim() {
  const geometry = new THREE.CylinderGeometry(0.75, 0.77, 0.2, 10, 1, true)
  geometry.translate(HAIR_AXIS_X, 0.95, HAIR_AXIS_Z)
  return geometry
}

function buildSantaHat() {
  return fanToApex(ringPoints(HAIR_AXIS_X, 1.04, HAIR_AXIS_Z, 0.74, 10), SANTA_HAT_APEX)
}

function buildSantaPompom() {
  const geometry = new THREE.OctahedronGeometry(0.25, 0)
  geometry.rotateY(Math.PI / 4)
  geometry.translate(SANTA_HAT_APEX[0] + 0.03, SANTA_HAT_APEX[1] - 0.04, SANTA_HAT_APEX[2] - 0.03)
  return geometry
}

// White fur strip down the coat front where the (hidden) tie was, belt to collar. Torso space.
function buildSantaFurPlacket() {
  return flatRect(-0.045, 1.29, 0.055, 1.9, SHIRT_V_Z + 0.004)
}

// Black belt over the torso hem (the 운동회 waistband's hexagon, a little wider and taller) and
// a gold buckle on its flat front face (z 0.055 + 0.325·1.05 = 0.396).
function buildSantaBelt() {
  return hexRing(1.05, 1.3, 1.05, 1.2)
}

function buildSantaBuckle() {
  return flatRect(-0.075, 1.205, 0.085, 1.295, 0.403)
}

// White fur band round the coat hem, in the skirt shell's own space. The hem is a 12-point
// ellipse-like ring at y 0.898 around (0.0155, 0.07), half widths 0.474 (x) and 0.425 (z),
// its points up to 1.036 of that ellipse; the octagon is 1.08 outside it at its edge midpoints.
function buildSantaHemFur() {
  const sides = 8
  const k = 1.08 / Math.cos(Math.PI / sides)
  const ring = (y) => Array.from({ length: sides }, (_, j) => {
    const a = ((j + 0.5) / sides) * Math.PI * 2
    return [0.0155 + 0.474 * k * Math.sin(a), y, 0.07 + 0.425 * k * Math.cos(a)]
  })
  const bottom = ring(0.86)
  const top = ring(0.95)
  const positions = []
  for (let j = 0; j < sides; j += 1) {
    const n = (j + 1) % sides
    // Angles run clockwise seen from above (+y), so this winding faces outward.
    positions.push(...top[j], ...bottom[j], ...top[n], ...top[n], ...bottom[j], ...bottom[n])
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

// Mini gift sack strapped on the outside of the backpack, in backpack_pivot space (backpack
// body x ±0.32, y −0.20..0.37, outer face z −0.035; model = pivot + (0, 1.48, −0.425)). Its top
// stays below the bob hem (model y 1.96) and behind the bob's back (model z −0.59).
export const SANTA_SACK_CENTER = Object.freeze([0.17, 0.09, -0.29])
function buildSantaSack() {
  const geometry = new THREE.SphereGeometry(0.32, 5, 3)
  geometry.scale(1, 1.1, 0.8)
  geometry.translate(...SANTA_SACK_CENTER)
  return geometry
}

function buildSantaSackTie() {
  const geometry = new THREE.CylinderGeometry(0.09, 0.12, 0.09, 4, 1, true)
  geometry.translate(SANTA_SACK_CENTER[0], SANTA_SACK_CENTER[1] + 0.35, SANTA_SACK_CENTER[2])
  return geometry
}

// Indexed geometries (ShapeGeometry, BoxGeometry) merged into one mesh.
function mergeIndexed(parts) {
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}

// A flat diamond (2 tris) of half size r around (x, y) at depth z, facing +z.
export function flatDiamond(x, y, r, z) {
  const shape = new THREE.Shape([new THREE.Vector2(x, y - r), new THREE.Vector2(x + r, y), new THREE.Vector2(x, y + r), new THREE.Vector2(x - r, y)])
  const geometry = new THREE.ShapeGeometry(shape, 1)
  geometry.translate(0, 0, z)
  return geometry
}

// ── 과학실 가운 (2026-11-29) ───────────────────────────────────────────────────────────────
// Budget: tail 14 + buttons 6 + pocket 2 + pen 12 + ribbon 2 + goggle strap 20 + goggles 24 +
// flask 8 + flask neck 8 = 96 triangles.
//
// Coat tail, in the skirt shell's own space (see buildSantaHemFur for the hem ring): an open
// 8-sided flare from just above the hem (y 0.93, 1.08 outside the hem ellipse at its edge
// midpoints) down to the knee (y 0.62, 15% wider so the swinging legs stay inside), with the
// front segment left out so the coat hangs open over the legs.
export const LABCOAT_TAIL_BOTTOM_Y = 0.62
function buildLabcoatTail() {
  const sides = 8
  const k = 1.08 / Math.cos(Math.PI / sides)
  const ring = (y, scale) => Array.from({ length: sides }, (_, j) => {
    const a = ((j + 0.5) / sides) * Math.PI * 2
    return [0.0155 + 0.474 * k * scale * Math.sin(a), y, 0.07 + 0.425 * k * scale * Math.cos(a)]
  })
  const top = ring(0.93, 1)
  const bottom = ring(LABCOAT_TAIL_BOTTOM_Y, 1.15)
  const positions = []
  for (let j = 0; j < sides - 1; j += 1) { // segment 7 (angles 337.5°→22.5°) is the open front
    const n = j + 1
    positions.push(...top[j], ...bottom[j], ...top[n], ...top[n], ...bottom[j], ...bottom[n])
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

// Three front buttons on the coat's left panel, between the tie (x ±0.067) and the left
// backpack strap (x ≤ −0.169); torso space.
function buildLabcoatButtons() {
  return mergeIndexed([1.65, 1.5, 1.35].map((y) => flatRect(-0.135, y - 0.02, -0.095, y + 0.02, SHIRT_V_Z + 0.006)))
}

// Chest pocket on the right chest, inside the right strap (x ≥ 0.167), and a blue pen standing
// out of it (its cap above the pocket edge).
function buildLabcoatPocket() {
  return flatRect(0.08, 1.5, 0.16, 1.62, SHIRT_V_Z + 0.004)
}

function buildLabcoatPen() {
  const geometry = new THREE.BoxGeometry(0.026, 0.15, 0.026)
  geometry.translate(0.105, 1.64, SHIRT_V_Z + 0.017)
  return geometry
}

// Red ribbon wings either side of the (red) tie knot (knot x ±0.085, y 1.795–1.927, front z ≤
// 0.345; the collar triangles reach z 0.347), so the uniform ribbon reads at the collar.
function buildLabcoatRibbon() {
  const wing = (s) => {
    const shape = new THREE.Shape([new THREE.Vector2(s * 0.04, 1.86), new THREE.Vector2(s * 0.16, 1.93), new THREE.Vector2(s * 0.16, 1.79)])
    const geometry = new THREE.ShapeGeometry(shape, 1)
    geometry.translate(0, 0, 0.352)
    return geometry
  }
  return mergeIndexed([wing(-1), wing(1)])
}

// Goggles pushed up on the head, hair-pivot space. Strap: a thin open 10-gon band round the bob
// just above the forehead line (y 0.94–1.06, bob radius ≤ 0.65 there; the 10-gon inradius is
// 0.685–0.713). Lenses: two yellow boxes on the strap's front, tipped back 0.6 rad so their
// faces look up-forward at the top-down camera, merged into one mesh.
export const LABCOAT_GOGGLE_CENTER = Object.freeze([HAIR_AXIS_X, 1.04, HAIR_AXIS_Z + 0.79])
function buildLabcoatGoggleStrap() {
  const geometry = new THREE.CylinderGeometry(0.72, 0.75, 0.12, 10, 1, true)
  geometry.translate(HAIR_AXIS_X, 1.0, HAIR_AXIS_Z)
  return geometry
}

function buildLabcoatGoggles() {
  const parts = [-1, 1].map((s) => {
    const lens = new THREE.BoxGeometry(0.26, 0.2, 0.09)
    lens.rotateX(-0.6)
    lens.rotateY(s * 0.22) // follow the curve of the strap
    lens.translate(LABCOAT_GOGGLE_CENTER[0] + s * 0.17, LABCOAT_GOGGLE_CENTER[1], LABCOAT_GOGGLE_CENTER[2] - 0.03)
    return lens
  })
  return mergeIndexed(parts)
}

// Small conical (Erlenmeyer) flask held by its neck in the right mitten (hand center
// 0.106, 0.24, 0.075): the green body hangs below the fist, the pale glass neck runs up
// through it. Body = 5-sided cone + 3-tri base, neck = open 4-sided tube.
export const LABCOAT_FLASK_BASE_Y = -0.12
function buildLabcoatFlask() {
  const ring = ringPoints(0.106, LABCOAT_FLASK_BASE_Y, 0.075, 0.15, 5)
  const positions = []
  const apex = [0.106, 0.16, 0.075]
  for (let j = 0; j < 5; j += 1) positions.push(...ring[j], ...apex, ...ring[(j + 1) % 5])
  for (let j = 1; j < 4; j += 1) positions.push(...ring[0], ...ring[j + 1], ...ring[j]) // base faces −y
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

function buildLabcoatFlaskNeck() {
  const geometry = new THREE.CylinderGeometry(0.04, 0.045, 0.22, 4, 1, true)
  geometry.rotateY(Math.PI / 4)
  geometry.translate(0.106, 0.2, 0.075)
  return geometry
}

// ── 곰돌이 잠옷 (2026-11-29) ───────────────────────────────────────────────────────────────
// Budget: hood 34 + bear ears 24 + dots 10 + pillow 12 + slippers 10 + 10 = 100 triangles.
//
// Hood: the 비옷 hood shell (same fit, checked against every bob vertex), in pyjama pink.
// Bear ears: round-ish ears as flattened hexagonal bipyramids (a hexagon outline facing front,
// 12 tris each) standing on the hood's upper slope (the shell surface is at y ≈ 1.245 at radius
// 0.45), merged into one mesh. An octahedron reads as a pointed cat ear; the hexagon reads round.
export function hexEar(cx, cy, cz, radius, depth) {
  const ring = Array.from({ length: 6 }, (_, j) => {
    const a = (j / 6) * Math.PI * 2
    return new THREE.Vector3(cx + radius * Math.cos(a), cy + radius * Math.sin(a), cz)
  })
  const center = new THREE.Vector3(cx, cy, cz)
  const positions = []
  for (const apex of [new THREE.Vector3(cx, cy, cz + depth), new THREE.Vector3(cx, cy, cz - depth)]) {
    for (let j = 0; j < 6; j += 1) {
      const a = ring[j]; const b = ring[(j + 1) % 6]
      const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(apex, a))
      const outward = a.clone().add(b).add(apex).divideScalar(3).sub(center)
      const tri = normal.dot(outward) >= 0 ? [a, b, apex] : [a, apex, b]
      for (const p of tri) positions.push(p.x, p.y, p.z)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

function buildPajamaBearEars() {
  const parts = [-1, 1].map((s) => hexEar(HAIR_AXIS_X + s * 0.45, 1.34, HAIR_AXIS_Z + 0.02, 0.17, 0.07))
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}

// White polka dots on the pyjama front (torso space; the tie is hidden, so the middle is free),
// all inside the backpack straps (x ±0.167) and above the hem.
function buildPajamaDots() {
  const dots = [[-0.09, 1.7], [0.1, 1.6], [-0.06, 1.47], [0.11, 1.37], [-0.1, 1.29]]
  return mergeIndexed(dots.map(([x, y]) => flatDiamond(x, y, 0.045, SHIRT_V_Z + 0.004)))
}

// Pillow tucked under the left arm, in left_upper_sleeve_continuous_to_white_cuff space (local
// bounds x −0.214..0.154, y −0.349..0.284, z −0.071..0.325): a pale blue cushion through the
// upper arm, wider than the arm on its outer side and sticking well out in front of and behind
// it, so the arm reads as clamping it against the body.
function buildPajamaPillow() {
  const geometry = new THREE.BoxGeometry(0.3, 0.44, 0.8)
  geometry.translate(-0.1, -0.16, 0.13)
  return geometry
}

// Bear slippers: a box shell over each shoe, in the shoe mesh's own space (left bounds
// x −0.259..0.151, y −0.193..0.173, z −0.143..0.415; right x −0.129..0.281, y −0.172..0.171,
// z −0.094..0.463), 0.02 outside except the sole, which stays on the shoe's own bottom and is
// left open (it is on the floor, never seen): 10 tris each.
export function boxWithoutBottom(sx, sy, sz, x, y, z) {
  const box = new THREE.BoxGeometry(sx, sy, sz)
  const bottom = box.groups[3] // BoxGeometry groups: +x, −x, +y, −y, +z, −z
  const index = Array.from(box.index.array).filter((_, i) => i < bottom.start || i >= bottom.start + bottom.count)
  box.setIndex(index)
  box.clearGroups()
  box.translate(x, y, z)
  return box
}

function slipperShell(min, max) {
  const pad = 0.02
  return boxWithoutBottom(
    max[0] - min[0] + pad * 2, max[1] - min[1] + pad, max[2] - min[2] + pad * 2,
    (min[0] + max[0]) / 2, (min[1] + max[1] + pad) / 2, (min[2] + max[2]) / 2,
  )
}

const buildPajamaSlipperLeft = () => slipperShell([-0.259, -0.193, -0.143], [0.151, 0.173, 0.415])
const buildPajamaSlipperRight = () => slipperShell([-0.129, -0.172, -0.094], [0.281, 0.171, 0.463])

// A flat quad (2 tris) through four [x, y] points at depth z, facing +z.
export function flatQuad(points, z) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))
  const geometry = new THREE.ShapeGeometry(shape, 1)
  geometry.translate(0, 0, z)
  return geometry
}

// Position-only, non-indexed copy (mergeGeometries needs the same attributes on every part).
function positionsOnly(geometry) {
  const flat = nonIndexed(geometry)
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', flat.getAttribute('position').clone())
  if (flat !== geometry) flat.dispose()
  geometry.dispose()
  return out
}

// Right mitten's own space: the hand center the hand-held props are built around.
export const ROSARI_RIGHT_HAND_CENTER = Object.freeze([0.106, 0.24, 0.075])

// Turn a hand prop built along +z about the hand center by `tilt` around x (positive tips the
// far end down, negative lifts it).
function tiltAboutHand(geometry, tilt) {
  const [cx, cy, cz] = ROSARI_RIGHT_HAND_CENTER
  geometry.translate(-cx, -cy, -cz)
  geometry.rotateX(tilt)
  geometry.translate(cx, cy, cz)
  return geometry
}

// ── 검도부 도복 (2026-12-02) ────────────────────────────────────────────────────────────────
// Budget: collar 4 + grip 12 + tsuba 24 + shaft 12 + tip 12 = 64 triangles.
//
// Wrap collar: two lighter-indigo bands from the shoulders crossing on the chest (left over
// right, as a dogi closes), torso space, inside the backpack straps (x ±0.167) and above the
// chest where the tie was; the second band sits a hair in front so the crossing never z-fights.
function buildKendoCollar() {
  return mergeIndexed([
    flatQuad([[0.105, 1.935], [0.165, 1.935], [-0.03, 1.5], [-0.09, 1.5]], SHIRT_V_Z + 0.004),
    flatQuad([[-0.155, 1.935], [-0.095, 1.935], [0.1, 1.5], [0.04, 1.5]], SHIRT_V_Z + 0.008),
  ])
}

// Shinai in the right mitten's own space, built along +z (forward) through the fist and tipped
// down by KENDO_SHINAI_TILT so the shaft reads from the top-down camera without reaching the floor
// (tip ≈0.5 below the hand; the 비옷 umbrella hangs to −0.9).
export const KENDO_SHINAI_TILT = 0.35
function shinaiPiece(geometry, z) {
  const [cx, cy] = ROSARI_RIGHT_HAND_CENTER
  geometry.translate(cx, cy, z)
  return tiltAboutHand(geometry, KENDO_SHINAI_TILT)
}
const buildKendoShinaiGrip = () => shinaiPiece(new THREE.BoxGeometry(0.05, 0.05, 0.36), 0.075)
function buildKendoShinaiGuard() {
  const geometry = new THREE.CylinderGeometry(0.085, 0.085, 0.025, 6, 1, false)
  geometry.rotateX(Math.PI / 2)
  return shinaiPiece(geometry, 0.27)
}
const buildKendoShinai = () => shinaiPiece(new THREE.BoxGeometry(0.045, 0.045, 0.9), 0.735)
const buildKendoShinaiTip = () => shinaiPiece(new THREE.BoxGeometry(0.056, 0.056, 0.08), 1.22)

// ── 야구부 유니폼 (2026-12-02) ──────────────────────────────────────────────────────────────
// Budget: stripes 10 + cap crown 50 + bill 12 + glove 12 = 84 triangles.
//
// Pinstripes + centre placket on the jersey front (torso space, inside the straps, above the hem).
function buildBaseballStripes() {
  const stripes = [-0.13, -0.065, 0.075, 0.14].map((x) => flatRect(x - 0.007, 1.25, x + 0.007, 1.82, SHIRT_V_Z + 0.004))
  stripes.push(flatRect(-0.008, 1.25, 0.018, 1.84, SHIRT_V_Z + 0.006))
  return mergeIndexed(stripes)
}

// Cap crown: the 급식 삼각건 shell from the brow line up (its rings are checked against every bob
// vertex), so the pink bob shows below it all round. The bill sticks out over the forehead, its
// back edge inside the crown's front, tipped a little down.
function buildBaseballCapCrown() {
  return buildHeadShell([[0.95, 0.75], [1.15, 0.62], [1.3, 0.3]], 1.34)
}

function buildBaseballCapBill() {
  const geometry = new THREE.BoxGeometry(0.5, 0.035, 0.28)
  geometry.rotateX(0.1)
  geometry.translate(HAIR_AXIS_X, 1.0, HAIR_AXIS_Z + 0.8)
  return geometry
}

// Baseball mitt: an oversized box shell round the left mitten (local bounds x −0.192..0.043,
// y 0.153..0.373, z −0.040..0.281), deeper toward the palm/fingers so it reads as a glove.
function buildBaseballGlove() {
  const geometry = new THREE.BoxGeometry(0.33, 0.36, 0.42)
  geometry.translate(-0.075, 0.25, 0.12)
  return geometry
}

// ── 밴드부 마칭 제복 (2026-12-02) ───────────────────────────────────────────────────────────
// Budget: braid 8 + shako 30 + plume 8 + drum 16 + drum head 8 + drumstick 12 = 82 triangles.
//
// Gold braid: three frogging bars across the chest on a centre cord (torso space, inside the
// straps, where the hidden tie was).
function buildBandBraid() {
  const bars = [1.7, 1.58, 1.46].map((y) => flatRect(-0.13, y - 0.016, 0.14, y + 0.016, SHIRT_V_Z + 0.004))
  bars.push(flatRect(-0.01, 1.4, 0.02, 1.78, SHIRT_V_Z + 0.006))
  return mergeIndexed(bars)
}

// Shako: an open 10-sided drum from the brow line (y 0.95; bob radius ≤ 0.65 there, the 10-gon
// inradius is 0.70) up to a flat top at y 1.48, well above the bob apex (1.269), narrowing a
// little toward the top; hair-pivot space. Top cap = a fan facing up.
export const BAND_SHAKO_TOP_Y = 1.48
function buildBandShako() {
  const sides = new THREE.CylinderGeometry(0.66, 0.74, BAND_SHAKO_TOP_Y - 0.95, 10, 1, true)
  sides.translate(HAIR_AXIS_X, (BAND_SHAKO_TOP_Y + 0.95) / 2, HAIR_AXIS_Z)
  const ring = ringPoints(HAIR_AXIS_X, BAND_SHAKO_TOP_Y, HAIR_AXIS_Z, 0.66, 10).reverse()
  const top = fanToApex(ring, [HAIR_AXIS_X, BAND_SHAKO_TOP_Y, HAIR_AXIS_Z])
  const merged = mergeGeometries([positionsOnly(sides), positionsOnly(top)])
  merged.computeVertexNormals()
  return merged
}

// Red plume: a long octahedron standing on the front of the shako top.
function buildBandPlume() {
  const geometry = new THREE.OctahedronGeometry(0.13, 0)
  geometry.scale(1, 2.4, 1)
  geometry.translate(HAIR_AXIS_X, BAND_SHAKO_TOP_Y + 0.26, HAIR_AXIS_Z + 0.38)
  return geometry
}

// Snare drum on the chest (Terry 2026-12-03: bigger, up at the chest), torso space: an open
// 8-sided shell, 1.45× the first waist drum (r 0.32, 0.26 tall), at y 1.42..1.68 — well below the
// chin (model y ≈2.02) and the collar — standing just clear in front of the torso front (z 0.326),
// the braid (z ≤ 0.332) and the backpack front straps (z ≤ 0.363), white head facing up. The arms
// hang outside it (|x| ≤ 0.325 vs the straps/sleeves from |x| 0.17 out, but the sleeves sit behind
// z 0.333), so arms and the drumstick hand still read beside it.
export const BAND_DRUM_RADIUS = 0.32
export const BAND_DRUM_HEIGHT = 0.26
export const BAND_DRUM_CENTER = Object.freeze([0.005, 1.55, 0.375 + BAND_DRUM_RADIUS])
function buildBandDrum() {
  const geometry = new THREE.CylinderGeometry(BAND_DRUM_RADIUS, BAND_DRUM_RADIUS, BAND_DRUM_HEIGHT, 8, 1, true)
  geometry.translate(...BAND_DRUM_CENTER)
  return geometry
}

function buildBandDrumHead() {
  const geometry = new THREE.CircleGeometry(BAND_DRUM_RADIUS, 8)
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(BAND_DRUM_CENTER[0], BAND_DRUM_CENTER[1] + BAND_DRUM_HEIGHT / 2 + 0.001, BAND_DRUM_CENTER[2])
  return geometry
}

// Wooden drumstick out of the right fist, pointing forward and a little up.
function buildBandDrumstick() {
  const [cx, cy] = ROSARI_RIGHT_HAND_CENTER
  const geometry = new THREE.BoxGeometry(0.03, 0.03, 0.46)
  geometry.translate(cx, cy, 0.2)
  return tiltAboutHand(geometry, -0.35)
}

// ── 도서부 카디건 (2026-12-02) ──────────────────────────────────────────────────────────────
// Budget: shirt V 8 + buttons 4 + hem band 12 + glasses 34 + book 12 + pages 12 = 82 triangles.
//
// Two brown cardigan buttons below the tie tip (y 1.395), torso space.
function buildLibraryButtons() {
  return mergeIndexed([1.34, 1.275].map((y) => flatRect(-0.016, y - 0.02, 0.026, y + 0.02, SHIRT_V_Z + 0.004)))
}

// Ribbed hem band round the cardigan bottom, over the torso hem (the 운동회 waistband hexagon).
function buildLibraryHem() {
  return hexRing(1.04, 1.31, 1.04, 1.22)
}

// Round glasses on the face, hair-pivot space (the face shares it). The painted eyes are centred
// at y 0.5, x ±0.25 about the hair axis (measured from the face atlas: dark texels mapped through
// the face UVs), the face front is at z ≈0.52 there and the bangs start above y 0.65. Each lens is
// an 8-sided ring facing front, turned 0.3 rad outward to follow the face, joined by a bridge.
export const LIBRARY_GLASSES_Y = 0.5
function glassesRing(cx, cy, cz, outer, inner, turn) {
  const center = new THREE.Vector3(cx, cy, cz)
  const point = (r, j) => new THREE.Vector3(r * Math.cos((j / 8) * Math.PI * 2), r * Math.sin((j / 8) * Math.PI * 2), 0)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), turn).add(center)
  const positions = []
  for (let j = 0; j < 8; j += 1) {
    const o0 = point(outer, j); const o1 = point(outer, j + 1); const i0 = point(inner, j); const i1 = point(inner, j + 1)
    positions.push(...o0.toArray(), ...o1.toArray(), ...i0.toArray(), ...i0.toArray(), ...o1.toArray(), ...i1.toArray())
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  return geometry
}

export function buildGlasses({ axisX, y, z, eyeX, outer, inner, turn }) {
  const parts = [-1, 1].map((s) => glassesRing(axisX + s * eyeX, y, z, outer, inner, s * turn))
  const bridgeHalf = eyeX - outer * Math.cos(turn)
  const bridgeZ = z + outer * Math.sin(turn)
  parts.push(positionsOnly(flatRect(axisX - bridgeHalf, y + 0.015, axisX + bridgeHalf, y + 0.04, bridgeZ)))
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  merged.computeVertexNormals()
  return merged
}

function buildLibraryGlasses() {
  return buildGlasses({ axisX: HAIR_AXIS_X, y: LIBRARY_GLASSES_Y, z: 0.555, eyeX: 0.25, outer: 0.15, inner: 0.105, turn: 0.3 })
}

// Red hardback in the right mitten's own space, standing upright through the fist with its spine
// to the back; the white page block shows along its front edge.
function buildLibraryBook() {
  const geometry = new THREE.BoxGeometry(0.09, 0.36, 0.28)
  geometry.translate(0.12, 0.13, 0.08)
  return geometry
}

function buildLibraryPages() {
  const geometry = new THREE.BoxGeometry(0.07, 0.335, 0.28)
  geometry.translate(0.12, 0.13, 0.095)
  return geometry
}

export const ROSARI_OUTFIT_TORSO_NODE = 'simple_closed_lego_torso_exterior_one_piece'
export const ROSARI_OUTFIT_HAIR_NODE = 'removable_hair_pivot'

// `attach` names the node the accessory is parented to (default: the torso shell, whose world
// transform is identity so its local space is model space).
// `doubleSided` marks open shells (uncapped rings, head shells with a face window). Single-sided,
// their inside is culled and the black outline hull behind it shows through the opening as black
// slabs; drawn from both sides, the inner surface writes the outline stencil and hides the hull.
const ACCESSORY_BUILDERS = Object.freeze({
  shirtV: { build: buildShirtV, slot: 'shirt' },
  lapels: { build: buildLapels, color: '#5e1627' },
  buttons: { build: buildButtons, color: '#e6b04a' },
  zipper: { build: buildZipper, color: '#1b3f8c' },
  coatPlacket: { build: buildCoatPlacket, color: '#8f6f1c' },
  apronBib: { build: buildApronBib, color: '#fbfbf7' },
  ladleHandle: { build: buildLadleHandle, color: '#b8bec8', attach: 'right_simple_lowpoly_hand_mitten' },
  umbrellaHandle: { build: buildUmbrellaHandle, color: '#2a2a30', attach: 'right_simple_lowpoly_hand_mitten', doubleSided: true },
  umbrellaCanopy: { build: buildUmbrellaCanopy, color: '#1f2a4d', attach: 'right_simple_lowpoly_hand_mitten', doubleSided: true },
  umbrellaStrap: { build: buildUmbrellaStrap, color: '#e9edf5', attach: 'right_simple_lowpoly_hand_mitten', doubleSided: true },
  umbrellaTip: { build: buildUmbrellaTip, color: '#2a2a30', attach: 'right_simple_lowpoly_hand_mitten', doubleSided: true },
  ladleBowl: { build: buildLadleBowl, color: '#b8bec8', attach: 'right_simple_lowpoly_hand_mitten', doubleSided: true },
  zekkenBorder: { build: buildZekkenBorder, color: '#1f2a4d' },
  zekken: { build: buildZekken, color: '#fbfbf7' },
  burumaHips: { build: buildBurumaHips, color: '#1f2a4d', doubleSided: true },
  burumaWaistband: { build: buildBurumaWaistband, color: '#141c36', doubleSided: true },
  burumaLegLeft: { build: buildBurumaLegLeft, color: '#1f2a4d', attach: 'left_upper_leg_tapered_thigh_to_knee', doubleSided: true },
  burumaLegRight: { build: buildBurumaLegRight, color: '#1f2a4d', attach: 'right_upper_leg_tapered_thigh_to_knee', doubleSided: true },
  forearmLeft: { build: buildForearmLeft, color: '#ffe0c9', attach: 'left_upper_sleeve_continuous_to_white_cuff' },
  forearmRight: { build: buildForearmRight, color: '#ffe0c9', attach: 'right_upper_sleeve_continuous_to_white_cuff' },
  sleeveHemLeft: { build: buildSleeveHemLeft, color: '#1f2a4d', attach: 'left_upper_sleeve_continuous_to_white_cuff' },
  sleeveHemRight: { build: buildSleeveHemRight, color: '#1f2a4d', attach: 'right_upper_sleeve_continuous_to_white_cuff' },
  hood: { build: buildHood, color: '#c9a227', attach: ROSARI_OUTFIT_HAIR_NODE, doubleSided: true },
  headScarf: { build: buildHeadScarf, color: '#fbfbf7', attach: ROSARI_OUTFIT_HAIR_NODE, doubleSided: true },
  scarfKnot: { build: buildScarfKnot, color: '#fbfbf7', attach: ROSARI_OUTFIT_HAIR_NODE },
  capCrown: { build: buildCapCrown, color: '#1d1d26', attach: ROSARI_OUTFIT_HAIR_NODE, doubleSided: true },
  capBoard: { build: buildCapBoard, color: '#1d1d26', attach: ROSARI_OUTFIT_HAIR_NODE },
  capCord: { build: buildCapCord, color: '#d4a53a', attach: ROSARI_OUTFIT_HAIR_NODE },
  capTassel: { build: buildCapTassel, color: '#d4a53a', attach: ROSARI_OUTFIT_HAIR_NODE },
  prefectArmband: { build: buildPrefectArmband, color: '#c8202f', attach: 'left_upper_sleeve_continuous_to_white_cuff' },
  gloveLeft: { build: buildGloveLeft, color: '#fbfbf7', attach: 'left_simple_lowpoly_hand_mitten' },
  gloveRight: { build: buildGloveRight, color: '#fbfbf7', attach: 'right_simple_lowpoly_hand_mitten' },
  headband: { build: buildHeadband, color: '#d1242f', attach: ROSARI_OUTFIT_HAIR_NODE, doubleSided: true },
  gymStripeSleeveLeft: { build: buildGymStripeSleeveLeft, color: '#1b3f8c', attach: 'left_upper_sleeve_continuous_to_white_cuff' },
  gymStripeSleeveRight: { build: buildGymStripeSleeveRight, color: '#1b3f8c', attach: 'right_upper_sleeve_continuous_to_white_cuff' },
  diplomaScroll: { build: buildDiplomaScroll, color: '#fbf6e8', attach: 'right_simple_lowpoly_hand_mitten' },
  diplomaRibbon: { build: buildDiplomaRibbon, color: '#c8202f', attach: 'right_simple_lowpoly_hand_mitten', doubleSided: true },
  whistleCord: { build: buildWhistleCord, color: '#fbfbf7' },
  whistle: { build: buildWhistle, color: '#c9ced8' },
  // 산타 코트: colours from the XSG Santa zombie (SantaZombieMeshes.jsx C.coat / fur / belt /
  // buckle / sack / sackTie).
  santaHatBrim: { build: buildSantaHatBrim, color: '#f4f1e6', attach: ROSARI_OUTFIT_HAIR_NODE, doubleSided: true },
  santaHat: { build: buildSantaHat, color: '#c4202a', attach: ROSARI_OUTFIT_HAIR_NODE, doubleSided: true },
  santaPompom: { build: buildSantaPompom, color: '#f4f1e6', attach: ROSARI_OUTFIT_HAIR_NODE },
  santaFurPlacket: { build: buildSantaFurPlacket, color: '#f4f1e6' },
  santaBelt: { build: buildSantaBelt, color: '#1a1a1a', doubleSided: true },
  santaBuckle: { build: buildSantaBuckle, color: '#f2c53d' },
  santaHemFur: { build: buildSantaHemFur, color: '#f4f1e6', attach: 'reference_tapered_pleated_skirt_shell', doubleSided: true },
  santaSack: { build: buildSantaSack, color: '#8a5a2c', attach: 'backpack_pivot' },
  santaSackTie: { build: buildSantaSackTie, color: '#4a2f14', attach: 'backpack_pivot', doubleSided: true },
  // 과학실 가운: flask green = the Flask weapon's liquid (Weapons/Flask.jsx 0x53e028), neck = its glass.
  labcoatTail: { build: buildLabcoatTail, color: '#f7f7f4', attach: 'reference_tapered_pleated_skirt_shell', doubleSided: true },
  labcoatButtons: { build: buildLabcoatButtons, color: '#9aa6ba' },
  labcoatPocket: { build: buildLabcoatPocket, color: '#e2e5ea' },
  labcoatPen: { build: buildLabcoatPen, color: '#2f6fd6' },
  labcoatRibbon: { build: buildLabcoatRibbon, color: '#c8202f', doubleSided: true },
  labcoatGoggleStrap: { build: buildLabcoatGoggleStrap, color: '#3a3f4a', attach: ROSARI_OUTFIT_HAIR_NODE, doubleSided: true },
  labcoatGoggles: { build: buildLabcoatGoggles, color: '#ffd21f', attach: ROSARI_OUTFIT_HAIR_NODE },
  labcoatFlask: { build: buildLabcoatFlask, color: '#53e028', attach: 'right_simple_lowpoly_hand_mitten', doubleSided: true },
  labcoatFlaskNeck: { build: buildLabcoatFlaskNeck, color: '#c2f2ff', attach: 'right_simple_lowpoly_hand_mitten', doubleSided: true },
  // 곰돌이 잠옷: ears and slippers in the bedroom bear doll's colour (rosariBedroomMesh.js PALETTE.bear).
  pajamaHood: { build: buildHood, color: '#ffbfd2', attach: ROSARI_OUTFIT_HAIR_NODE, doubleSided: true },
  pajamaBearEars: { build: buildPajamaBearEars, color: '#f2c99a', attach: ROSARI_OUTFIT_HAIR_NODE },
  pajamaDots: { build: buildPajamaDots, color: '#fffaf4' },
  pajamaPillow: { build: buildPajamaPillow, color: '#cfe6ff', attach: 'left_upper_sleeve_continuous_to_white_cuff' },
  pajamaSlipperLeft: { build: buildPajamaSlipperLeft, color: '#f2c99a', attach: 'left_rounded_reference_shoe' },
  pajamaSlipperRight: { build: buildPajamaSlipperRight, color: '#f2c99a', attach: 'right_rounded_reference_shoe' },
  // 검도부 도복 (2026-12-02)
  kendoCollar: { build: buildKendoCollar, color: '#3f5296', doubleSided: true },
  kendoShinaiGrip: { build: buildKendoShinaiGrip, color: '#f4f1e6', attach: 'right_simple_lowpoly_hand_mitten' },
  kendoShinaiGuard: { build: buildKendoShinaiGuard, color: '#2a2a30', attach: 'right_simple_lowpoly_hand_mitten' },
  kendoShinai: { build: buildKendoShinai, color: '#e2c98a', attach: 'right_simple_lowpoly_hand_mitten' },
  kendoShinaiTip: { build: buildKendoShinaiTip, color: '#f4f1e6', attach: 'right_simple_lowpoly_hand_mitten' },
  // 야구부 유니폼 (2026-12-02)
  baseballStripes: { build: buildBaseballStripes, color: '#1f2a4d' },
  baseballCapCrown: { build: buildBaseballCapCrown, color: '#1f2a4d', attach: ROSARI_OUTFIT_HAIR_NODE, doubleSided: true },
  baseballCapBill: { build: buildBaseballCapBill, color: '#1f2a4d', attach: ROSARI_OUTFIT_HAIR_NODE },
  baseballGlove: { build: buildBaseballGlove, color: '#8b4a22', attach: 'left_simple_lowpoly_hand_mitten' },
  // 밴드부 마칭 제복 (2026-12-02)
  bandBraid: { build: buildBandBraid, color: '#e6b04a' },
  bandShako: { build: buildBandShako, color: '#f4f4f0', attach: ROSARI_OUTFIT_HAIR_NODE, doubleSided: true },
  bandPlume: { build: buildBandPlume, color: '#e0283a', attach: ROSARI_OUTFIT_HAIR_NODE },
  bandDrum: { build: buildBandDrum, color: '#c8202f', doubleSided: true },
  bandDrumHead: { build: buildBandDrumHead, color: '#fbfbf7', doubleSided: true },
  bandDrumstick: { build: buildBandDrumstick, color: '#e2c98a', attach: 'right_simple_lowpoly_hand_mitten' },
  // 도서부 카디건 (2026-12-02)
  libraryShirtV: { build: buildShirtV, color: '#fffaf4' },
  libraryButtons: { build: buildLibraryButtons, color: '#7a5a3a' },
  libraryHem: { build: buildLibraryHem, color: '#c9b48a', doubleSided: true },
  libraryGlasses: { build: buildLibraryGlasses, color: '#3a2a22', attach: ROSARI_OUTFIT_HAIR_NODE, doubleSided: true },
  libraryBook: { build: buildLibraryBook, color: '#9c2f2f', attach: 'right_simple_lowpoly_hand_mitten' },
  libraryPages: { build: buildLibraryPages, color: '#fbf6e8', attach: 'right_simple_lowpoly_hand_mitten' },
})

export const ROSARI_OUTFIT_ACCESSORY_IDS = Object.freeze(Object.keys(ACCESSORY_BUILDERS))

// The one color table for every outfit detail. playerV9Outfits.js and playerMeshOutfits.js
// build the same details for their own models and read the color from here, so the room,
// the title and gameplay can never disagree on a detail's color.
export function getRosariOutfitAccessoryColor(accessoryId) {
  return ACCESSORY_BUILDERS[accessoryId]?.color ?? null
}

// A fresh geometry for a hand-held detail (umbrella, ladle, diploma) in the Rosari right
// mitten's own space, so playerV9Outfits.js can reuse the exact shape on the v9 hand.
export function buildRosariOutfitAccessoryGeometry(accessoryId) {
  return ACCESSORY_BUILDERS[accessoryId]?.build() ?? null
}

export function getRosariOutfitAccessoryAttachNode(accessoryId) {
  return ACCESSORY_BUILDERS[accessoryId]?.attach || ROSARI_OUTFIT_TORSO_NODE
}

// Recolor the clone's (already room-owned) materials and attach accessories to the torso.
// `makeMaterial(color)` must return a room-owned toon material so it gets the same stencil,
// outline and disposal path as the GLB surfaces. Returns the accessory meshes added.
//
// The base palette lands first and the outfit's garment colors overwrite it, so 동복 keeps
// owning blazer/shirt/collar/tie/skirt/legwear while hair, bag and shoes read their vivid
// base value under every outfit. Both call sites recolor material.color only, which is the
// whole story for this model: neither path carries emissive (the GLB has no emissiveFactor,
// so PlayerRosariModel's cloneMaterial copies black over toonMat's emissive, and the room's
// makeArchiveToonMaterial sets none), and nothing downstream caches the old value.
//
// `hide` (node names) sets visible = false on surfaces the outfit replaces, e.g. the tie under
// a jersey; the outline hulls are children of their surface, so they disappear with it.
export function applyRosariOutfit(root, outfitId, makeMaterial) {
  const outfit = resolveRosariOutfit(outfitId)
  const anchors = new Map()
  const anchorNames = new Set([ROSARI_OUTFIT_TORSO_NODE, ROSARI_OUTFIT_HAIR_NODE])
  for (const id of outfit.accessories) if (ACCESSORY_BUILDERS[id]?.attach) anchorNames.add(ACCESSORY_BUILDERS[id].attach)
  const hide = new Set(outfit.hide || [])
  root.traverse((node) => {
    if (anchorNames.has(node.name)) {
      if (!anchors.has(node.name)) anchors.set(node.name, node)
    }
    if (hide.has(node.name)) node.visible = false
    if (!node.isMesh) return
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!material) continue
      const base = ROSARI_BASE_COLORS[getRosariMaterialBaseName(material.name)]
      if (base) material.color.set(base)
      const slot = getRosariGarmentSlot(node.name, material.name)
      const color = slot && outfit.colors[slot]
      if (color) material.color.set(color)
    }
  })
  const added = []
  for (const id of outfit.accessories) {
    const spec = ACCESSORY_BUILDERS[id]
    if (!spec) continue
    const parent = anchors.get(spec.attach || ROSARI_OUTFIT_TORSO_NODE)
    if (!parent) continue
    const color = spec.color || outfit.colors[spec.slot]
    const material = makeMaterial(color)
    if (spec.doubleSided) material.side = THREE.DoubleSide
    const mesh = new THREE.Mesh(spec.build(parent), material)
    mesh.name = `outfit_${outfit.id}_${id}`
    mesh.userData.ownedGeometry = true
    parent.add(mesh)
    added.push(mesh)
  }
  return added
}
