// Player outfits for the standard v9 player (PLAYER_v9_final.glb), the model used in gameplay.
//
// The palette is NOT duplicated here: it comes from the Rosari room wardrobe data
// (rosariOutfits.js), so the room clone and the v9 player wear the same 동복.
// This module maps that palette onto v9's own material/node names and its painted decals
// (the v9 torso decal already paints the shirt V, lapels and buttons, so 동복 is pure
// recolor), and adds each stage-clear outfit's silhouette details (hood, umbrella, cap, ...)
// refit to the v9 nodes — see "Outfit details on v9" below.
//
// Applied once per scene clone (PlayerV9Model's useMemo), never per frame.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { toonMat } from './toon.js'
import {
  DEFAULT_ROSARI_OUTFIT_ID,
  GYM_STRIPE_THICK,
  GYM_STRIPE_WIDE,
  ROSARI_OUTFITS,
  buildRosariOutfitAccessoryGeometry,
  extrudedTriangle,
  flatRect,
  getRosariOutfitAccessoryColor,
  resolveRosariOutfitForModel,
  slabAlong,
} from './rosariOutfits.js'

export const DEFAULT_PLAYER_OUTFIT_ID = DEFAULT_ROSARI_OUTFIT_ID

// titleSettings.playerOutfit: unknown/absent => 'default'.
export function resolvePlayerOutfitId(value) {
  return ROSARI_OUTFITS.some((outfit) => outfit.id === value) ? value : DEFAULT_PLAYER_OUTFIT_ID
}

// The outfit id v9 actually renders: any wardrobe outfit whose rosariOutfits.js `models`
// lists 'v9' (all of them since 2026-11-29); anything else is the default school uniform.
export function resolvePlayerV9OutfitId(value) {
  return resolveRosariOutfitForModel(resolvePlayerOutfitId(value), 'v9').id
}

// v9 material name -> garment slot of the shared outfit palette.
// Hair, face, hands, neck, shoes and backpack materials are intentionally absent.
const V9_GARMENT_BY_MATERIAL = Object.freeze({
  jacket_red: 'blazer', // torso + sleeves
  shirt_white: 'shirt', // sleeve cuffs
  skirt_blue: 'skirt',
  socks_white: 'legwear',
})
// The thighs use the skin material (shared name with the neck), so they are matched
// by node name: under the winter skirt they become the same dark tights as the socks.
const V9_LEGWEAR_NODE_PATTERN = /^Leg_[LR]_thigh$/

export function getPlayerV9GarmentSlot(meshName, materialName) {
  if (V9_LEGWEAR_NODE_PATTERN.test(meshName || '')) return 'legwear'
  return V9_GARMENT_BY_MATERIAL[materialName] || null
}

// Painted decals: exact source texel colors (the v9 PNGs are flat-color art) -> slot.
// shade < 1 darkens the slot color, shade > 1 lerps it toward white by (shade - 1).
// Shirt/collar texels are already the white shirt and are left untouched.
export const PLAYER_V9_DECAL_RULES = Object.freeze({
  Surface_source_uniform_front: Object.freeze([
    { rgb: [212, 32, 32], slot: 'blazer' }, // lapels + front panels
    { rgb: [246, 184, 26], slot: 'tie' }, // tie body
    { rgb: [255, 201, 33], slot: 'tie', shade: 1.18 }, // tie knot
    { rgb: [197, 128, 22], slot: 'tie', shade: 0.7 }, // tie tip edge
    { rgb: [255, 210, 50], slot: 'buttons' }, // blazer buttons
  ]),
  Surface_skirt_front_pleats: Object.freeze([
    { rgb: [22, 104, 160], slot: 'skirt', shade: 0.55 }, // pleat shadow
    { rgb: [56, 200, 240], slot: 'skirt', shade: 1.3 }, // pleat highlight
  ]),
  Surface_skirt_back_pleats: Object.freeze([
    { rgb: [22, 104, 160], slot: 'skirt', shade: 0.55 },
    { rgb: [56, 200, 240], slot: 'skirt', shade: 1.3 },
  ]),
})

// Same gold as the room's winter button accessory (rosariOutfits.js ACCESSORY_BUILDERS.buttons).
const V9_EXTRA_SLOT_COLORS = Object.freeze({ buttons: '#e6b04a' })
const RGB_TOLERANCE = 6

function hexToRgb(hex) {
  const value = parseInt(String(hex).replace('#', ''), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function shadeRgb([r, g, b], shade = 1) {
  if (shade <= 1) return [r * shade, g * shade, b * shade].map(Math.round)
  const t = Math.min(1, shade - 1)
  return [r + (255 - r) * t, g + (255 - g) * t, b + (255 - b) * t].map(Math.round)
}

// Resolve decal rules to concrete target RGB for an outfit; rules whose slot the outfit
// does not recolor are dropped. Returns [] for the default outfit.
export function resolvePlayerV9DecalTargets(rules, outfitId) {
  const id = resolvePlayerV9OutfitId(outfitId)
  if (id === DEFAULT_PLAYER_OUTFIT_ID) return []
  const outfit = resolveRosariOutfitForModel(id, 'v9')
  const out = []
  for (const rule of rules || []) {
    const hex = outfit.colors[rule.slot] || V9_EXTRA_SLOT_COLORS[rule.slot]
    if (hex) out.push({ from: rule.rgb, to: shadeRgb(hexToRgb(hex), rule.shade) })
  }
  return out
}

// Pure RGBA texel remap (alpha preserved). Returns the number of texels changed.
export function recolorPlayerV9DecalPixels(data, targets) {
  if (!targets.length) return 0
  let changed = 0
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue
    for (const { from, to } of targets) {
      if (Math.abs(data[i] - from[0]) > RGB_TOLERANCE
        || Math.abs(data[i + 1] - from[1]) > RGB_TOLERANCE
        || Math.abs(data[i + 2] - from[2]) > RGB_TOLERANCE) continue
      data[i] = to[0]; data[i + 1] = to[1]; data[i + 2] = to[2]
      changed += 1
      break
    }
  }
  return changed
}

// One recolored texture per (source texture, outfit), shared by every clone and kept for
// the session (at most 3 small decals per outfit), so remounts never reallocate.
const decalTextureCache = new Map()

function getRecoloredDecalTexture(source, materialName, outfitId) {
  const key = `${source.uuid}:${outfitId}`
  if (decalTextureCache.has(key)) return decalTextureCache.get(key)
  const image = source.image
  const width = image?.width
  const height = image?.height
  const canvas = width && height && typeof document !== 'undefined' ? document.createElement('canvas') : null
  const ctx = canvas?.getContext?.('2d', { willReadFrequently: true })
  if (!ctx?.getImageData) return null
  canvas.width = width
  canvas.height = height
  ctx.drawImage(image, 0, 0)
  const pixels = ctx.getImageData(0, 0, width, height)
  recolorPlayerV9DecalPixels(pixels.data, resolvePlayerV9DecalTargets(PLAYER_V9_DECAL_RULES[materialName], outfitId))
  ctx.putImageData(pixels, 0, 0)
  const texture = source.clone()
  texture.source = new THREE.Source(canvas) // never mutate the GLB's shared Source
  texture.needsUpdate = true
  decalTextureCache.set(key, texture)
  return texture
}

// Recolor a freshly cloned v9 scene (its materials must already be per-clone copies) and
// attach the outfit's details. The default outfit (and any outfit v9 cannot render) returns
// immediately and touches nothing. Returns the list of { mesh, slot } recolors, decal swaps
// and added details (slot 'detail') for inspection.
export function applyPlayerV9Outfit(root, outfitId) {
  const id = resolvePlayerV9OutfitId(outfitId)
  const applied = []
  if (id === DEFAULT_PLAYER_OUTFIT_ID || !root) return applied
  const outfit = resolveRosariOutfitForModel(id, 'v9')
  root.traverse((node) => {
    if (!node.isMesh || node.userData.studioRenderOutline) return
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!material) continue
      const slot = getPlayerV9GarmentSlot(node.name, material.name)
      const color = slot && outfit.colors[slot]
      if (color && material.color) {
        material.color.set(color)
        applied.push({ mesh: node.name, slot })
      }
      if (PLAYER_V9_DECAL_RULES[material.name] && material.map) {
        const texture = getRecoloredDecalTexture(material.map, material.name, id)
        if (!texture) continue
        if (material.emissiveMap === material.map) material.emissiveMap = texture
        material.map = texture
        material.needsUpdate = true
        applied.push({ mesh: node.name, slot: 'decal' })
      }
    }
  })
  for (const mesh of addPlayerV9OutfitDetails(root, id)) applied.push({ mesh: mesh.name, slot: 'detail' })
  return applied
}

// ── Outfit details on v9 (2026-11-29) ───────────────────────────────────────────────────────
// The room/Rosari model carries each outfit's silhouette cue as a few low-poly meshes
// (rosariOutfits.js accessories). v9 is the default gameplay player, so it gets the same cues,
// refit to v9's own nodes: same detail ids, same colors (read from rosariOutfits.js), the
// hand-held props are the very same geometry moved onto the v9 hand. Budget per outfit is the
// room's: <=100 triangles, one mesh per detail. Head shells are octagonal like v9's own hair
// (Hair_crown_flat_round_skull is an octagonal prism): each ring is the hair's support
// polygon over its height band + a small margin, measured from every hair/face surface
// sample in grp_head space (playerV9Outfits.test.js re-checks enclosure against the GLB).
const V9_HEAD_NODE = 'grp_head'
const V9_BODY_NODE = 'grp_body'
const V9_ARM_L_NODE = 'grp_armL'
const V9_ARM_R_NODE = 'grp_armR'


// Octagon rings [y, [[x, z] x8]] (vertex 0/1 = front-left/front-right, then clockwise from the
// right side seen from above), optional apex fan. Segments `open` (index sets per band) are
// skipped to leave a face window. Faces wind outward.
function octShell(rings, { apex = null, open = [] } = {}) {
  const positions = []
  for (const [y, verts] of rings) for (const [x, z] of verts) positions.push(x, y, z)
  const index = []
  for (let i = 0; i < rings.length - 1; i += 1) {
    const skip = open[i] || []
    for (let j = 0; j < 8; j += 1) {
      if (skip.includes(j)) continue
      const a = i * 8 + j
      const b = i * 8 + ((j + 1) % 8)
      index.push(a, b, a + 8, b, b + 8, a + 8)
    }
  }
  if (apex) {
    const apexIndex = positions.length / 3
    positions.push(...apex)
    const top = (rings.length - 1) * 8
    for (let j = 0; j < 8; j += 1) index.push(top + j, top + ((j + 1) % 8), apexIndex)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

// Fitted rings (grp_head space, margin 0.03–0.04 outside the hair).
const V9_HOOD_LOW = [[-0.439, 0.735], [0.439, 0.735], [0.75, 0.423], [0.75, -0.368], [0.587, -0.531], [-0.587, -0.531], [-0.75, -0.368], [-0.75, 0.423]]
const V9_HOOD_TOP = [[-0.44, 0.694], [0.44, 0.694], [0.66, 0.474], [0.66, -0.33], [0.487, -0.503], [-0.487, -0.503], [-0.66, -0.33], [-0.66, 0.474]]
const V9_SCARF = [[-0.438, 0.689], [0.438, 0.689], [0.655, 0.471], [0.655, -0.327], [0.484, -0.498], [-0.484, -0.498], [-0.655, -0.327], [-0.655, 0.471]]
const V9_CAP = [[-0.4, 0.637], [0.4, 0.637], [0.605, 0.433], [0.605, -0.301], [0.437, -0.468], [-0.437, -0.468], [-0.605, -0.301], [-0.605, 0.433]]
const V9_BAND = [[-0.437, 0.703], [0.437, 0.703], [0.68, 0.459], [0.68, -0.37], [0.529, -0.521], [-0.529, -0.521], [-0.68, -0.37], [-0.68, 0.459]]
const V9_HEAD_AXIS_Z = 0.05

// 비옷 hood: from y 0.40 (the pink bob shows below it all round, as on Rosari) over the crown,
// the front segment of the lowest band left open as the face window; the forehead band covers
// the fringe top.
const buildV9Hood = () => octShell([[0.4, V9_HOOD_LOW], [0.85, V9_HOOD_LOW], [1.1, V9_HOOD_TOP]], { apex: [0, 1.42, V9_HEAD_AXIS_Z], open: [[0]] })
// 급식 삼각건: crown-only from the brow line up; knot tail behind the nape.
const buildV9HeadScarf = () => octShell([[0.85, V9_SCARF], [1.1, V9_SCARF]], { apex: [0, 1.4, V9_HEAD_AXIS_Z] })
const buildV9ScarfKnot = () => extrudedTriangle([[-0.18, 0.95], [0.18, 0.95], [0, 0.58]], -0.575)
// 졸업 mortarboard on the crown, board on top, cord to the front-right corner, tassel hanging.
const buildV9CapCrown = () => octShell([[1.0, V9_CAP], [1.22, V9_CAP]])
function buildV9CapBoard() {
  const geometry = new THREE.BoxGeometry(1.3, 0.04, 1.3)
  geometry.translate(0, 1.24, 0.07)
  return geometry
}
function buildV9CapCord() {
  const geometry = new THREE.BoxGeometry(0.85, 0.02, 0.025)
  geometry.rotateY(-Math.PI / 4)
  geometry.translate(0.3, 1.27, 0.37)
  return geometry
}
function buildV9CapTassel() {
  const geometry = new THREE.BoxGeometry(0.035, 0.26, 0.035)
  geometry.translate(0.6, 1.13, 0.67)
  return geometry
}
// 운동회 hachimaki across the bangs on the forehead line (y 0.72..0.86), around fringe and side bob.
const buildV9Headband = () => octShell([[0.72, V9_BAND], [0.86, V9_BAND]])

// Torso front details in model (grp_body) space. Torso_short_school_jacket front face z 0.58,
// the painted uniform decal z 0.592; front backpack straps start at x ±0.247.
const V9_FRONT_Z = 0.598
const buildV9Zipper = () => extrudedTriangle([[-0.014, 1.25], [0.014, 1.25], [0.014, 1.8], [-0.014, 1.8]], V9_FRONT_Z)
const buildV9ZekkenBorder = () => flatRect(-0.15, 1.41, 0.15, 1.66, V9_FRONT_Z + 0.006)
const buildV9Zekken = () => flatRect(-0.13, 1.43, 0.13, 1.64, V9_FRONT_Z + 0.009)
const buildV9WhistleCord = () => slabAlong([-0.11, 1.9, V9_FRONT_Z], [-0.17, 1.63, V9_FRONT_Z], [0, 0, 1], 0.012, 0.02)
function buildV9Whistle() {
  const geometry = new THREE.BoxGeometry(0.07, 0.045, 0.05)
  geometry.translate(-0.17, 1.605, V9_FRONT_Z + 0.026)
  return geometry
}

// 체육복 sleeve stripe down the outer face of each (box) sleeve, grp_arm* space. The left
// sleeve's outer edge runs (−0.14, 0) → (−0.30, −0.385) → (−0.439, −0.601) at z ≈ 0, so the
// stripe is two slabs, each pushed out along its own face normal; merged into one mesh.
function buildV9GymSleeveStripe(side) {
  const p = (x, y, z) => [x * side, y, z]
  const parts = [
    slabAlong(p(-0.14, 0, 0), p(-0.3, -0.385, 0), p(-0.923, 0.384, 0), GYM_STRIPE_THICK, GYM_STRIPE_WIDE),
    slabAlong(p(-0.3, -0.385, 0), p(-0.439, -0.601, 0.015), p(-0.841, 0.541, 0), GYM_STRIPE_THICK, GYM_STRIPE_WIDE),
  ]
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}

// 선도부 armband: an open 4-sided band around the (box) left sleeve, grp_armL space. The sleeve
// slants outward: its cross-section is x −0.14..0.14 at y 0, x −0.30..0.02 at y −0.385 and
// x −0.439..−0.119 at y −0.601, z ≈ ±0.16. v9's big head hides the shoulder from the gameplay
// camera, so the band sits just above the elbow line (y −0.28..−0.42), 0.025 outside the sleeve.
function buildV9Armband() {
  const ring = (y, cx, hx, hz) => [[cx - hx, y, hz], [cx + hx, y, hz], [cx + hx, y, -hz], [cx - hx, y, -hz]]
  const top = ring(-0.28, -0.102, 0.18, 0.19)
  const bottom = ring(-0.42, -0.163, 0.185, 0.182)
  const positions = []
  for (let j = 0; j < 4; j += 1) {
    const k = (j + 1) % 4
    positions.push(...top[j], ...bottom[j], ...top[k], ...top[k], ...bottom[j], ...bottom[k])
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}
// White gloves: a box shell around each Hand_* sphere (local half extents 0.09, 0.078, 0.11).
function buildV9Glove() {
  return new THREE.BoxGeometry(0.21, 0.186, 0.25)
}

// Hand-held props: Rosari's own geometry, moved from the Rosari right mitten's space (hand
// center 0.106, 0.24, 0.075) onto the v9 right hand (center 0.35, −0.722, 0.02 in grp_armR).
// The umbrella is also shrunk to 0.9 about the hand so its tip clears v9's lower floor.
function rosariHandProp(accessoryId, scale = 1) {
  return () => {
    const geometry = buildRosariOutfitAccessoryGeometry(accessoryId)
    geometry.translate(-0.106, -0.24, -0.075)
    if (scale !== 1) geometry.scale(scale, scale, scale)
    geometry.translate(0.35, -0.722, 0.02)
    return geometry
  }
}

// outfit id -> [detail id (= rosariOutfits.js accessory id, which owns the color), build, attach node, doubleSided]
const V9_OUTFIT_DETAILS = Object.freeze({
  raincoat: [
    ['hood', buildV9Hood, V9_HEAD_NODE, true],
    ['umbrellaHandle', rosariHandProp('umbrellaHandle', 0.9), V9_ARM_R_NODE, true],
    ['umbrellaCanopy', rosariHandProp('umbrellaCanopy', 0.9), V9_ARM_R_NODE, true],
    ['umbrellaStrap', rosariHandProp('umbrellaStrap', 0.9), V9_ARM_R_NODE, true],
    ['umbrellaTip', rosariHandProp('umbrellaTip', 0.9), V9_ARM_R_NODE, true],
  ],
  gym: [
    ['zipper', buildV9Zipper, V9_BODY_NODE],
    ['gymStripeSleeveLeft', () => buildV9GymSleeveStripe(1), V9_ARM_L_NODE],
    ['gymStripeSleeveRight', () => buildV9GymSleeveStripe(-1), V9_ARM_R_NODE],
  ],
  apron: [
    ['headScarf', buildV9HeadScarf, V9_HEAD_NODE, true],
    ['scarfKnot', buildV9ScarfKnot, V9_HEAD_NODE],
    ['ladleHandle', rosariHandProp('ladleHandle'), V9_ARM_R_NODE],
    ['ladleBowl', rosariHandProp('ladleBowl'), V9_ARM_R_NODE, true],
  ],
  grad: [
    ['capCrown', buildV9CapCrown, V9_HEAD_NODE, true],
    ['capBoard', buildV9CapBoard, V9_HEAD_NODE],
    ['capTassel', buildV9CapTassel, V9_HEAD_NODE],
    ['capCord', buildV9CapCord, V9_HEAD_NODE],
    ['diplomaScroll', rosariHandProp('diplomaScroll'), V9_ARM_R_NODE],
    ['diplomaRibbon', rosariHandProp('diplomaRibbon'), V9_ARM_R_NODE, true],
  ],
  prefect: [
    ['prefectArmband', buildV9Armband, V9_ARM_L_NODE, true],
    ['gloveLeft', buildV9Glove, 'Hand_L'],
    ['gloveRight', buildV9Glove, 'Hand_R'],
    ['whistleCord', buildV9WhistleCord, V9_BODY_NODE],
    ['whistle', buildV9Whistle, V9_BODY_NODE],
  ],
  sportsDay: [
    ['zekkenBorder', buildV9ZekkenBorder, V9_BODY_NODE],
    ['zekken', buildV9Zekken, V9_BODY_NODE],
    ['headband', buildV9Headband, V9_HEAD_NODE, true],
  ],
})

export const PLAYER_V9_OUTFIT_DETAIL_IDS = Object.freeze(Object.fromEntries(
  Object.entries(V9_OUTFIT_DETAILS).map(([id, details]) => [id, Object.freeze(details.map(([detail]) => detail))]),
))

function makeV9DetailMaterial(color) {
  const material = toonMat(color, 0)
  material.stencilRef = 3 // the v9 surface ref (PlayerV9Model cloneMaterial, addPlayerV9Outlines)
  return material
}

// Attach the outfit's details to a v9 clone. Called by applyPlayerV9Outfit before the outlines
// are built, so every detail gets the same stencil (ref 3) and its own hull like a GLB surface.
// Meshes are appended after the authored children, so Studio part index paths do not move.
export function addPlayerV9OutfitDetails(root, outfitId, makeMaterial = makeV9DetailMaterial) {
  const details = V9_OUTFIT_DETAILS[outfitId] || []
  const added = []
  if (!details.length || !root) return added
  const anchors = new Map()
  root.traverse((node) => {
    if (!anchors.has(node.name)) anchors.set(node.name, node)
  })
  for (const [detailId, build, attach, doubleSided] of details) {
    const parent = anchors.get(attach)
    if (!parent) continue
    const material = makeMaterial(getRosariOutfitAccessoryColor(detailId))
    if (doubleSided) material.side = THREE.DoubleSide
    const mesh = new THREE.Mesh(build(), material)
    mesh.name = `outfit_${outfitId}_${detailId}`
    mesh.userData.ownedGeometry = true
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    parent.add(mesh)
    added.push(mesh)
  }
  return added
}
