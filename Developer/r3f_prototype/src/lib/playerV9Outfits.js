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
  boxWithoutBottom,
  buildGlasses,
  flatQuad,
  hexEar,
  SANTA_SACK_CENTER,
  buildRosariOutfitAccessoryGeometry,
  extrudedTriangle,
  fanToApex,
  flatDiamond,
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
// room's: <=100 triangles, one mesh per detail. Head shells are near-square box rings around
// the block hair (playerV9BlockHead.js, 2026-12-04; before that the crown was an octagonal prism): each ring is the hair box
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

// Block head (Terry 2026-12-04, playerV9BlockHead.js): the hair is boxes — x ±0.71, back z −0.53, top
// y 1.2, crown front z 0.6, fringe blocks front z 0.70 (y 0.535..1.18). Every head shell is a near-square
// "box ring" in the same 8-vertex order octShell uses (front-left, front-right, then clockwise seen from
// above), 0.04 outside the hair, with small 0.05 chamfers so the outline hull stays clean.
function blockRing(hx, zf, zb, c = 0.05) {
  return [[-hx + c, zf], [hx - c, zf], [hx, zf - c], [hx, zb + c], [hx - c, zb], [-hx + c, zb], [-hx, zb + c], [-hx, zf - c]]
}
const V9_HEAD_RING = blockRing(0.75, 0.74, -0.57) // hood, kerchief, cap crowns, hachimaki
const V9_HOOD_LOW = V9_HEAD_RING
const V9_HOOD_TOP = V9_HEAD_RING
const V9_SCARF = V9_HEAD_RING
const V9_CAP = V9_HEAD_RING
const V9_BAND = V9_HEAD_RING
const V9_HEAD_AXIS_Z = 0.085 // centre of the box rings
const V9_HEAD_RING_TOP_Y = 1.24 // just above the hair top (1.2)

// 비옷 hood: from y 0.40 (the pink bob shows below it all round, as on Rosari) over the crown,
// the front segment of the lowest band left open as the face window; the forehead band covers
// the fringe top.
const buildV9Hood = () => octShell([[0.4, V9_HOOD_LOW], [0.85, V9_HOOD_LOW], [V9_HEAD_RING_TOP_Y, V9_HOOD_TOP]], { apex: [0, 1.3, V9_HEAD_AXIS_Z], open: [[0]] })
// 급식 삼각건: crown-only from the brow line up; knot tail behind the nape.
const buildV9HeadScarf = () => octShell([[0.85, V9_SCARF], [V9_HEAD_RING_TOP_Y, V9_SCARF]], { apex: [0, 1.3, V9_HEAD_AXIS_Z] })
const buildV9ScarfKnot = () => extrudedTriangle([[-0.18, 0.95], [0.18, 0.95], [0, 0.58]], -0.6)
// 졸업 mortarboard on the crown, board on top, cord to the front-right corner, tassel hanging.
const buildV9CapCrown = () => octShell([[1.0, V9_CAP], [V9_HEAD_RING_TOP_Y, V9_CAP]])
function buildV9CapBoard() {
  const geometry = new THREE.BoxGeometry(1.62, 0.04, 1.62)
  geometry.translate(0, 1.26, V9_HEAD_AXIS_Z)
  return geometry
}
// cord on the board from its centre to the front-right corner, where the tassel hangs
const V9_CAP_TASSEL = [0.74, 0.82]
function buildV9CapCord() {
  const dx = V9_CAP_TASSEL[0]; const dz = V9_CAP_TASSEL[1] - V9_HEAD_AXIS_Z
  const geometry = new THREE.BoxGeometry(Math.hypot(dx, dz), 0.02, 0.025)
  geometry.rotateY(-Math.atan2(dz, dx))
  geometry.translate(dx / 2, 1.29, V9_HEAD_AXIS_Z + dz / 2)
  return geometry
}
function buildV9CapTassel() {
  const geometry = new THREE.BoxGeometry(0.035, 0.26, 0.035)
  geometry.translate(V9_CAP_TASSEL[0], 1.15, V9_CAP_TASSEL[1])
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

// 산타 코트 (2026-11-29). Hat in grp_head space: the fur brim is the 삼각건's fitted octagon pushed
// 0.03 further out (y 0.84..1.10, above the hachimaki's forehead line); the red cone starts on the
// 삼각건 ring just inside the brim top and tips back-right to the pompom, so it is wider than the
// 삼각건's own apex fan (which encloses the crown) at every height. Budget: brim 16 + hat 8 +
// pompom 8 + belt 8 + buckle 2 + hem 16 + sack 20 + tie 8 = 86.
// Block head: the brim is a box ring 0.03 outside the other head rings, from the brow to just above the
// hair top; the red cone starts on the head ring at y 1.22 (above the hair, so the square crown corners
// stay inside the brim) and tips back-right to the pompom.
const V9_SANTA_BRIM = blockRing(0.78, 0.77, -0.6)
const V9_SANTA_APEX = [0.3, 1.9, -0.3]
const buildV9SantaHatBrim = () => octShell([[0.84, V9_SANTA_BRIM], [V9_HEAD_RING_TOP_Y, V9_SANTA_BRIM]])
const buildV9SantaHat = () => fanToApex(V9_HEAD_RING.map(([x, z]) => [x, 1.22, z]), V9_SANTA_APEX)
function buildV9SantaPompom() {
  const geometry = new THREE.OctahedronGeometry(0.25, 0)
  geometry.rotateY(Math.PI / 4)
  geometry.translate(V9_SANTA_APEX[0] + 0.03, V9_SANTA_APEX[1] - 0.04, V9_SANTA_APEX[2] - 0.03)
  return geometry
}
// Belt: an open 4-sided band (grp_body space) round the torso hem (x ±0.445, z −0.12..0.58) and the
// skirt top under it (y 1.2: x ±0.44, z −0.165..0.637); gold buckle on its front face.
function buildV9SantaBelt() {
  const ring = (y) => [[-0.475, y, 0.67], [0.475, y, 0.67], [0.475, y, -0.195], [-0.475, y, -0.195]]
  const top = ring(1.31)
  const bottom = ring(1.17)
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
const buildV9SantaBuckle = () => flatRect(-0.08, 1.195, 0.08, 1.285, 0.676)
// Fur hem: read the skirt's own bottom ring (Skirt_simple_closed_A_line is an 8-sided A-line,
// bottom ring at its local min y) and wrap it 6% outside, from just below the hem to 0.11 up.
function buildV9SantaHemFur(skirt) {
  const position = skirt?.geometry?.attributes?.position
  const geometry = new THREE.BufferGeometry()
  if (!position) return geometry
  let minY = Infinity
  for (let i = 0; i < position.count; i += 1) minY = Math.min(minY, position.getY(i))
  const unique = new Map()
  for (let i = 0; i < position.count; i += 1) {
    if (position.getY(i) > minY + 1e-4) continue
    unique.set(`${position.getX(i).toFixed(4)},${position.getZ(i).toFixed(4)}`, [position.getX(i), position.getZ(i)])
  }
  const ring = [...unique.values()]
  const cx = ring.reduce((sum, [x]) => sum + x, 0) / ring.length
  const cz = ring.reduce((sum, [, z]) => sum + z, 0) / ring.length
  ring.sort((a, b) => Math.atan2(a[0] - cx, a[1] - cz) - Math.atan2(b[0] - cx, b[1] - cz))
  const at = ([x, z], y) => [cx + (x - cx) * 1.06, y, cz + (z - cz) * 1.06]
  const positions = []
  for (let j = 0; j < ring.length; j += 1) {
    const n = ring[(j + 1) % ring.length]
    const a0 = at(ring[j], minY - 0.03); const a1 = at(ring[j], minY + 0.11)
    const b0 = at(n, minY - 0.03); const b1 = at(n, minY + 0.11)
    positions.push(...a1, ...a0, ...b1, ...b1, ...a0, ...b0)
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}
// Gift sack: Rosari's own sack and tie, moved from her backpack_pivot onto the outside of v9's
// backpack (grp_pack space: back face z ≈ −0.35, body y −0.745..0.075); its top stays below the
// hair (model y 1.908) and behind it.
const V9_SANTA_SACK_CENTER = [0.2, -0.33, -0.57]
function rosariSackPart(accessoryId) {
  return () => {
    const geometry = buildRosariOutfitAccessoryGeometry(accessoryId)
    geometry.translate(V9_SANTA_SACK_CENTER[0] - SANTA_SACK_CENTER[0], V9_SANTA_SACK_CENTER[1] - SANTA_SACK_CENTER[1], V9_SANTA_SACK_CENTER[2] - SANTA_SACK_CENTER[2])
    return geometry
  }
}

// 과학실 가운 (2026-11-29). Budget: tail 14 + buttons 6 + pocket 2 + pen 12 + goggle strap 16 +
// goggles 24 + flask 8 + neck 8 = 90. The tie stays the v9 decal's own tie, painted red.
// Coat tail: read the skirt's bottom ring (as the 산타 hem does) and flare it from just above the
// hem down to the knee (Leg_*_thigh bottom, model y ≈ 0.57), leaving the front segment open.
export const V9_LABCOAT_TAIL_DROP = 0.27
function buildV9LabcoatTail(skirt) {
  const position = skirt?.geometry?.attributes?.position
  const geometry = new THREE.BufferGeometry()
  if (!position) return geometry
  let minY = Infinity
  for (let i = 0; i < position.count; i += 1) minY = Math.min(minY, position.getY(i))
  const unique = new Map()
  for (let i = 0; i < position.count; i += 1) {
    if (position.getY(i) > minY + 1e-4) continue
    unique.set(`${position.getX(i).toFixed(4)},${position.getZ(i).toFixed(4)}`, [position.getX(i), position.getZ(i)])
  }
  const ring = [...unique.values()]
  const cx = ring.reduce((sum, [x]) => sum + x, 0) / ring.length
  const cz = ring.reduce((sum, [, z]) => sum + z, 0) / ring.length
  const angle = ([x, z]) => Math.atan2(x - cx, z - cz)
  ring.sort((a, b) => angle(a) - angle(b))
  const at = ([x, z], y, k) => [cx + (x - cx) * k, y, cz + (z - cz) * k]
  // the open front: the segment whose middle points most nearly along +z
  let front = 0
  let best = -Infinity
  for (let j = 0; j < ring.length; j += 1) {
    const n = ring[(j + 1) % ring.length]
    const dz = (ring[j][1] + n[1]) / 2 - cz
    const dx = Math.abs((ring[j][0] + n[0]) / 2 - cx)
    if (dz - dx > best) { best = dz - dx; front = j }
  }
  const positions = []
  for (let j = 0; j < ring.length; j += 1) {
    if (j === front) continue
    const n = ring[(j + 1) % ring.length]
    const a0 = at(ring[j], minY - V9_LABCOAT_TAIL_DROP, 1.2); const a1 = at(ring[j], minY + 0.03, 1.06)
    const b0 = at(n, minY - V9_LABCOAT_TAIL_DROP, 1.2); const b1 = at(n, minY + 0.03, 1.06)
    positions.push(...a1, ...a0, ...b1, ...b1, ...a0, ...b0)
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}
// Front of the coat (grp_body space, painted front z 0.592, front straps start at x ±0.247):
// three buttons on the left panel beside the drawn tie, a pocket with a pen on the right chest.
function buildV9LabcoatButtons() {
  const parts = [1.75, 1.6, 1.45].map((y) => flatRect(-0.19, y - 0.022, -0.146, y + 0.022, V9_FRONT_Z + 0.004))
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}
const buildV9LabcoatPocket = () => flatRect(0.11, 1.52, 0.225, 1.68, V9_FRONT_Z + 0.002)
function buildV9LabcoatPen() {
  const geometry = new THREE.BoxGeometry(0.03, 0.17, 0.03)
  geometry.translate(0.14, 1.7, V9_FRONT_Z + 0.02)
  return geometry
}
// Goggles in grp_head space: the strap is the 산타 brim's fitted octagon (which encloses the hair
// over y 0.84..1.10) as a thin band at y 0.92..1.02; two yellow lenses on its front, tipped back
// so they face up-forward, clear of the fringe (z ≤ 0.685).
export const V9_LABCOAT_GOGGLE_CENTER = Object.freeze([0, 1.02, 0.9]) // in front of the fringe blocks (z 0.70)
const buildV9LabcoatGoggleStrap = () => octShell([[0.92, V9_SANTA_BRIM], [1.02, V9_SANTA_BRIM]])
function buildV9LabcoatGoggles() {
  const parts = [-1, 1].map((s) => {
    const lens = new THREE.BoxGeometry(0.26, 0.2, 0.09)
    lens.rotateX(-0.6)
    lens.rotateY(s * 0.22)
    lens.translate(V9_LABCOAT_GOGGLE_CENTER[0] + s * 0.19, V9_LABCOAT_GOGGLE_CENTER[1], V9_LABCOAT_GOGGLE_CENTER[2] - 0.03)
    return lens
  })
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}

// 곰돌이 잠옷 (2026-11-29). Budget: hood 38 + ears 24 + dots 6 + pillow 12 + slippers 10 + 10 = 100.
// The hood is the 비옷 hood's fitted shell; the ears (Rosari's hexagonal ears) stand on its upper
// slope (the apex fan is at y ≈ 1.2 at radius 0.45, so the ear base just meets it above the hair
// top y 1.195), facing front.
function buildV9PajamaBearEars() {
  const parts = [-1, 1].map((s) => hexEar(s * 0.45, V9_HEAD_RING_TOP_Y + 0.17, V9_HEAD_AXIS_Z + 0.02, 0.17, 0.07))
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}
// Polka dots on the pyjama front (grp_body), inside the front straps (x ±0.247).
function buildV9PajamaDots() {
  const dots = [[-0.13, 1.78], [0.14, 1.58], [-0.12, 1.38]]
  const parts = dots.map(([x, y]) => flatDiamond(x, y, 0.05, V9_FRONT_Z + 0.004))
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}
// Pillow under the left arm, grp_armL space: the sleeve runs (−0.14..0.14 at y 0) → (−0.30..0.02
// at y −0.385), z ≈ ±0.16; the cushion goes through the upper arm, sticking out front and back.
function buildV9PajamaPillow() {
  const geometry = new THREE.BoxGeometry(0.3, 0.44, 0.8)
  geometry.translate(-0.2, -0.24, 0.05)
  return geometry
}
// Slippers: a box shell over each Shoe_* in its own space (left x −0.505..−0.045, right
// x 0.045..0.505; y 0.06..0.32 over the sole at 0.015..0.065; z −0.105..0.505).
const v9Slipper = (side) => boxWithoutBottom(0.5, 0.33, 0.65, side * 0.275, 0.182, 0.2)

// ── 단추 옷 2차 (2026-12-02): 검도부 · 야구부 · 밴드부 · 도서부 ─────────────────────────────
// Front details in grp_body space (painted front z 0.592, front straps from x ±0.247); head
// details in grp_head space on the fitted octagons above; hand props are Rosari's own geometry.
//
// 검도부 도복. Budget: collar 4 + grip 12 + tsuba 24 + shaft 12 + tip 12 = 64. The drawn tie and
// buttons are painted into the dogi (rosariOutfits.js colors), the painted shirt V stays white as
// the under-kimono collar, and two lighter bands cross over it as the wrap collar.
function buildV9KendoCollar() {
  const parts = [
    flatQuad([[0.13, 1.93], [0.21, 1.93], [-0.04, 1.45], [-0.12, 1.45]], V9_FRONT_Z + 0.004),
    flatQuad([[-0.21, 1.93], [-0.13, 1.93], [0.12, 1.45], [0.04, 1.45]], V9_FRONT_Z + 0.008),
  ]
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}

// 야구부 유니폼. Budget: stripes 10 + cap crown 24 + bill 12 + mitt 12 = 58. The crown is the 삼각건's
// fitted octagon (its enclosure is re-checked in playerV9Outfits.test.js); the bill sticks out over
// the fringe (fringe front z ≤ 0.66 below its top y 1.135), tipped a little down.
function buildV9BaseballStripes() {
  const parts = [-0.2, -0.11, 0.11, 0.2].map((x) => flatRect(x - 0.008, 1.24, x + 0.008, 1.9, V9_FRONT_Z + 0.004))
  parts.push(flatRect(-0.014, 1.22, 0.014, 1.93, V9_FRONT_Z + 0.006))
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}
const buildV9BaseballCapCrown = buildV9HeadScarf
function buildV9BaseballCapBill() {
  const geometry = new THREE.BoxGeometry(0.6, 0.04, 0.32)
  geometry.rotateX(0.1)
  geometry.translate(0, 0.92, 0.9)
  return geometry
}
// Mitt: an oversized box shell round the Hand_L sphere (local half extents 0.09, 0.078, 0.11).
function buildV9BaseballGlove() {
  return new THREE.BoxGeometry(0.3, 0.27, 0.36)
}

// 밴드부 마칭 제복. Budget: braid 8 + shako 40 + plume 8 + drum 16 + drum head 8 + stick 12 = 92.
// Shako: the 산타 brim's fitted octagon from the brow line straight up past the hair crown top
// (y 1.195), then narrowing 8% to a flat top at y 1.5.
const V9_SHAKO_TOP_Y = 1.5
const V9_SHAKO_CENTER_Z = V9_HEAD_AXIS_Z
const V9_SHAKO_TOP = V9_SANTA_BRIM.map(([x, z]) => [x * 0.92, V9_SHAKO_CENTER_Z + (z - V9_SHAKO_CENTER_Z) * 0.92])
const buildV9BandShako = () => octShell([[0.84, V9_SANTA_BRIM], [V9_HEAD_RING_TOP_Y, V9_SANTA_BRIM], [V9_SHAKO_TOP_Y, V9_SHAKO_TOP]], { apex: [0, V9_SHAKO_TOP_Y, V9_SHAKO_CENTER_Z] })
function buildV9BandPlume() {
  const geometry = new THREE.OctahedronGeometry(0.14, 0)
  geometry.scale(1, 2.4, 1)
  geometry.translate(0, V9_SHAKO_TOP_Y + 0.28, V9_SHAKO_CENTER_Z + 0.42)
  return geometry
}
function buildV9BandBraid() {
  const parts = [1.8, 1.65, 1.5].map((y) => flatRect(-0.2, y - 0.018, 0.2, y + 0.018, V9_FRONT_Z + 0.004))
  parts.push(flatRect(-0.016, 1.42, 0.016, 1.88, V9_FRONT_Z + 0.006))
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}
// Snare drum on the chest (grp_body; Terry 2026-12-03: bigger, up at the chest): 1.45× the first
// waist drum (r 0.29, 0.26 tall) at y 1.42..1.68, below the chin (model y ≈1.98), clear in front of
// the jacket front (z 0.58), the painted braid (≤ 0.604) and the front backpack straps (z ≤ 0.625).
// The sleeves (model z ≤ 0.395) and the hands stay behind and beside it.
const V9_BAND_DRUM_RADIUS = 0.29
const V9_BAND_DRUM_HEIGHT = 0.26
const V9_BAND_DRUM_CENTER = [0, 1.55, 0.635 + V9_BAND_DRUM_RADIUS]
function buildV9BandDrum() {
  const geometry = new THREE.CylinderGeometry(V9_BAND_DRUM_RADIUS, V9_BAND_DRUM_RADIUS, V9_BAND_DRUM_HEIGHT, 8, 1, true)
  geometry.translate(...V9_BAND_DRUM_CENTER)
  return geometry
}
function buildV9BandDrumHead() {
  const geometry = new THREE.CircleGeometry(V9_BAND_DRUM_RADIUS, 8)
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(V9_BAND_DRUM_CENTER[0], V9_BAND_DRUM_CENTER[1] + V9_BAND_DRUM_HEIGHT / 2 + 0.001, V9_BAND_DRUM_CENTER[2])
  return geometry
}

// 도서부 카디건. Budget: buttons 4 + hem band 8 + glasses 34 + book 12 + pages 12 = 70. The painted
// shirt V and collar stay white, the drawn tie turns green. Buttons sit on the left panel beside
// the drawn tie (as the 과학실 가운's do); the ribbed band wraps the torso hem like the 산타 belt.
function buildV9LibraryButtons() {
  const parts = [1.5, 1.36].map((y) => flatRect(-0.19, y - 0.022, -0.146, y + 0.022, V9_FRONT_Z + 0.004))
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}
function buildV9LibraryHem() {
  const ring = (y) => [[-0.47, y, 0.665], [0.47, y, 0.665], [0.47, y, -0.19], [-0.47, y, -0.19]]
  const top = ring(1.29)
  const bottom = ring(1.18)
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
// Glasses on the v9 face (grp_head): painted eyes centred at x ±0.275, y 0.375 (dark face-atlas
// texels mapped through the face UVs); the block face (playerV9BlockHead.js) is the flat plane z 0.645 there,
// so the frame is flat too (no turn round the cheeks) just in front of it; the fringe ends at y 0.535.
const buildV9LibraryGlasses = () => buildGlasses({ axisX: 0, y: 0.375, z: 0.66, eyeX: 0.275, outer: 0.155, inner: 0.11, turn: 0 })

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
  santa: [
    ['santaHatBrim', buildV9SantaHatBrim, V9_HEAD_NODE, true],
    ['santaHat', buildV9SantaHat, V9_HEAD_NODE, true],
    ['santaPompom', buildV9SantaPompom, V9_HEAD_NODE],
    ['santaBelt', buildV9SantaBelt, V9_BODY_NODE, true],
    ['santaBuckle', buildV9SantaBuckle, V9_BODY_NODE],
    ['santaHemFur', buildV9SantaHemFur, 'Skirt_simple_closed_A_line', true],
    ['santaSack', rosariSackPart('santaSack'), 'grp_pack'],
    ['santaSackTie', rosariSackPart('santaSackTie'), 'grp_pack', true],
  ],
  labcoat: [
    ['labcoatTail', buildV9LabcoatTail, 'Skirt_simple_closed_A_line', true],
    ['labcoatButtons', buildV9LabcoatButtons, V9_BODY_NODE],
    ['labcoatPocket', buildV9LabcoatPocket, V9_BODY_NODE],
    ['labcoatPen', buildV9LabcoatPen, V9_BODY_NODE],
    ['labcoatGoggleStrap', buildV9LabcoatGoggleStrap, V9_HEAD_NODE, true],
    ['labcoatGoggles', buildV9LabcoatGoggles, V9_HEAD_NODE],
    ['labcoatFlask', rosariHandProp('labcoatFlask'), V9_ARM_R_NODE, true],
    ['labcoatFlaskNeck', rosariHandProp('labcoatFlaskNeck'), V9_ARM_R_NODE, true],
  ],
  pajama: [
    ['pajamaHood', buildV9Hood, V9_HEAD_NODE, true],
    ['pajamaBearEars', buildV9PajamaBearEars, V9_HEAD_NODE],
    ['pajamaDots', buildV9PajamaDots, V9_BODY_NODE],
    ['pajamaPillow', buildV9PajamaPillow, V9_ARM_L_NODE],
    ['pajamaSlipperLeft', () => v9Slipper(-1), 'Shoe_L'],
    ['pajamaSlipperRight', () => v9Slipper(1), 'Shoe_R'],
  ],
  kendo: [
    ['kendoCollar', buildV9KendoCollar, V9_BODY_NODE, true],
    ['kendoShinaiGrip', rosariHandProp('kendoShinaiGrip'), V9_ARM_R_NODE],
    ['kendoShinaiGuard', rosariHandProp('kendoShinaiGuard'), V9_ARM_R_NODE],
    ['kendoShinai', rosariHandProp('kendoShinai'), V9_ARM_R_NODE],
    ['kendoShinaiTip', rosariHandProp('kendoShinaiTip'), V9_ARM_R_NODE],
  ],
  baseball: [
    ['baseballStripes', buildV9BaseballStripes, V9_BODY_NODE],
    ['baseballCapCrown', buildV9BaseballCapCrown, V9_HEAD_NODE, true],
    ['baseballCapBill', buildV9BaseballCapBill, V9_HEAD_NODE],
    ['baseballGlove', buildV9BaseballGlove, 'Hand_L'],
  ],
  marchingBand: [
    ['bandBraid', buildV9BandBraid, V9_BODY_NODE],
    ['bandShako', buildV9BandShako, V9_HEAD_NODE, true],
    ['bandPlume', buildV9BandPlume, V9_HEAD_NODE],
    ['bandDrum', buildV9BandDrum, V9_BODY_NODE, true],
    ['bandDrumHead', buildV9BandDrumHead, V9_BODY_NODE, true],
    ['bandDrumstick', rosariHandProp('bandDrumstick'), V9_ARM_R_NODE],
  ],
  library: [
    ['libraryButtons', buildV9LibraryButtons, V9_BODY_NODE],
    ['libraryHem', buildV9LibraryHem, V9_BODY_NODE, true],
    ['libraryGlasses', buildV9LibraryGlasses, V9_HEAD_NODE, true],
    ['libraryBook', rosariHandProp('libraryBook'), V9_ARM_R_NODE],
    ['libraryPages', rosariHandProp('libraryPages'), V9_ARM_R_NODE],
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
    const mesh = new THREE.Mesh(build(parent), material)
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
