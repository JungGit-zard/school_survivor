// Rosari's bedroom as a handful of merged, vertex-coloured meshes.
//
// Every part is described once (prop id, colour, shape, transform, outline flag). The builder bakes the
// transforms and merges the parts into:
//   - one toon mesh (lit furniture, ARCHIVE gradient, vertex colours, not tone-mapped),
//   - one unlit mesh (floor/walls, glass, sky, flat decals: exact authored colours),
//   - one outline hull mesh (every outlined part, screen-space 2 px like Rosari),
//   - one contact-shadow mesh (dark footprints under the floor props).
//   - one wood floor mesh (procedural plank texture, vertex-colour corner shading).
// Draw calls stay at 5 no matter how many parts the room has. The record shelf's trophies and boss
// miniatures are parts too: the room is rebuilt when the records change (rare), never per frame.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ROSARI_ROOM_FURNITURE as F, ROSARI_ROOM_SHELL as SHELL } from './rosariRoom.js'
import { ROOM_RECORD_STAGE_IDS, getStageBossType } from './stageConfig.js'

export const ROSARI_BEDROOM_COLORS = Object.freeze({
  // unlit shell
  floor: '#fcefdc', floorLip: '#f3dcc4', backWall: '#ffd6e6', leftWall: '#e9dbfb', rightWall: '#f3e1fd',
  // toon furniture
  baseboard: '#e9a3c4',
  wardrobeBody: '#e58fbb', wardrobeDoor: '#f2aecd', wardrobeCrown: '#c96d9f', cream: '#fff3da', plum: '#a8577f',
  headboard: '#c9679a', bedBase: '#dc7fae', blanket: '#fff0b5', sheet: '#fffaf0', pillowLilac: '#dcc6ff', pillowPink: '#ffd0e4', bow: '#e2559b',
  wood: '#f0bf78', woodLight: '#f7d39b', woodDark: '#d99a5b',
  radioBody: '#7fd3c0',
  mirrorFrame: '#b779cf', bookBlue: '#5fa8ec', bookYellow: '#ffc94d', vase: '#94d07a', stem: '#6fb85a', flower: '#ff86b5', flowerCenter: '#ffd86b',
  windowFrame: '#fffaf2', curtain: '#c497e8',
  artFrame: '#b779cf', canvas: '#fff7df',
  bear: '#f2c99a', muzzle: '#fff1dc', bunny: '#ffb8d6', face: '#3d2230', bunnyNose: '#e05c95',
  pouf: '#f59cc4', poufTop: '#ffc8de',
  // unlit details
  glassSky: '#bfe6ff', cloud: '#ffffff', mirrorGlass: '#d8f1ff', shine: '#ffffff', seam: '#8c4a7f',
  rug: '#ef8cbc', rugInner: '#f9b9d6', outline: '#050209', dotPink: '#ff8fbd', dotBlue: '#8fd0ff', dotYellow: '#ffd86b',
  dial: '#fff3da', needle: '#e8403f', grille: '#4a2c45',
  // polish (2026-11-29): wallpaper, wainscot, fairy lights, quilt hearts
  backStripe: '#ffe3ee', sideStripe: '#f4ebff', backWainscot: '#f9c4da', sideWainscot: '#dccbf6',
  wire: '#7a4a6e', bulbPink: '#ff9ccb', bulbYellow: '#ffe27a', bulbBlue: '#9ed8ff', bulbMint: '#a8f0c8',
  quiltHeart: '#ffc9df', doorPanel: '#f7c5dd', ribbonBox: '#ff9ccb',
  // record shelf
  shelfWhite: '#fff6ea', gold: '#ffcf4a', goldDark: '#e2a62e', zombieSkin: '#a9cf8e',
  bossB01: '#8b6a4f', bossB02: '#4c5d8f', bossB03: '#e2554f', bossB04: '#fffaf0', bossB10: '#8c8a99', bossB05: '#3a3658', bossB11: '#4a4d5c',
  tie: '#d8344a', whiteTrim: '#ffffff',
  stage1: '#ff8fbd', stage2: '#8fd0ff', stage3: '#ffb35c', stage4: '#a8e07a', stage5: '#c49bff', stage6: '#ff7a6b', stage7: '#5fd6c8',
  // Stage 7 trophy: a little yellow academy bus (학원 버스) on a gold plinth
  busYellow: '#ffc928', briefcase: '#9a6a3f',
  // wood floor tint (the plank texture carries the grain)
  floorWood: '#ffffff',
})

const C = ROSARI_BEDROOM_COLORS
const RAD = Math.PI / 180

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d)
const sphere = (r, w = 12, h = 8) => new THREE.SphereGeometry(r, w, h)
const cylinder = (top, bottom, height, segments = 12) => new THREE.CylinderGeometry(top, bottom, height, segments)
const disc = (r, segments = 16) => new THREE.CircleGeometry(r, segments)

function heartShape(size) {
  // Classic two-lobe heart, point toward -y, centred on the origin.
  const s = size / 2.2
  const shape = new THREE.Shape()
  shape.moveTo(0, 0.55 * s)
  shape.bezierCurveTo(0, 0.95 * s, -0.55 * s, 1.15 * s, -0.85 * s, 0.85 * s)
  shape.bezierCurveTo(-1.15 * s, 0.55 * s, -1.05 * s, 0.05 * s, -0.7 * s, -0.3 * s)
  shape.bezierCurveTo(-0.45 * s, -0.55 * s, -0.15 * s, -0.8 * s, 0, -1.05 * s)
  shape.bezierCurveTo(0.15 * s, -0.8 * s, 0.45 * s, -0.55 * s, 0.7 * s, -0.3 * s)
  shape.bezierCurveTo(1.05 * s, 0.05 * s, 1.15 * s, 0.55 * s, 0.85 * s, 0.85 * s)
  shape.bezierCurveTo(0.55 * s, 1.15 * s, 0, 0.95 * s, 0, 0.55 * s)
  return shape
}

// Flat heart lying on the floor (extruded upward), point toward the camera (+z).
function floorHeart(size, thickness) {
  const geometry = new THREE.ExtrudeGeometry(heartShape(size), { depth: thickness, bevelEnabled: false, curveSegments: 6 })
  geometry.rotateX(-Math.PI / 2)
  return geometry
}

// Tied-back curtain panel: full width under the rod, pinched at the tie, flared at the hem.
// side = -1 for the left panel (tied toward the left), +1 for the right one.
function curtainPanel(side) {
  const w = 0.36
  const shape = new THREE.Shape()
  const sx = (x) => (side < 0 ? x : -x)
  shape.moveTo(sx(0), 0)
  shape.lineTo(sx(w), 0)
  shape.quadraticCurveTo(sx(0.12), -0.3, sx(0.13), -0.62)
  shape.quadraticCurveTo(sx(0.16), -0.95, sx(0.27), -1.12)
  shape.lineTo(sx(0), -1.12)
  shape.lineTo(sx(0), 0)
  return new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false, curveSegments: 4 })
}

// Soft ambient occlusion baked into vertex colours (world-space factor, 1 = untouched).
function floorAO(x, y, z) {
  const back = Math.max(0, z - SHELL.backZ)
  const side = Math.max(0, SHELL.sideX - Math.abs(x))
  return 1 - 0.17 * Math.exp(-back / 0.45) - 0.13 * Math.exp(-side / 0.45)
}

function wallAO(x, y, z) {
  const low = 0.86 + 0.14 * Math.min(1, Math.max(0, y) / 1.5)
  const corner = Math.min(SHELL.sideX - Math.abs(x), z - SHELL.backZ)
  return low * (1 - 0.08 * Math.exp(-Math.max(0, corner) / 0.35))
}

// ---- record shelf (기록 선반) ----------------------------------------------------------------------
// Slot i holds stage i+1's trophy on the top and that stage's boss miniature in the top compartment.
// The best-score card stands in the middle compartment (its picture is a live canvas texture drawn by
// rosariWindowView.js at ROSARI_SCORE_CARD).
export const ROSARI_SHELF_LEVELS = Object.freeze({ plinthTop: 0.08, lowerTop: 0.47, upperTop: 0.83, top: F.shelf.top })
// Inside width between the 5 cm side boards. 2026-12-01: 1.4 = seven 0.2 slots (stages 1-7).
export const ROSARI_SHELF_INNER_WIDTH = F.shelf.width - 0.1
export const ROSARI_SHELF_SLOT_WIDTH = 0.2
const SHELF_STAGE_IDS = ROOM_RECORD_STAGE_IDS
if (SHELF_STAGE_IDS.length * ROSARI_SHELF_SLOT_WIDTH > ROSARI_SHELF_INNER_WIDTH + 1e-9) {
  throw new Error(`Rosari record shelf: ${SHELF_STAGE_IDS.length} stages do not fit ${ROSARI_SHELF_INNER_WIDTH} (widen ROSARI_ROOM_FURNITURE.shelf)`)
}
export const ROSARI_SHELF_SLOTS = Object.freeze(SHELF_STAGE_IDS.map((stageId, index) => Object.freeze({
  stageId,
  number: Number(stageId.replace(/\D/g, '')),
  bossType: getStageBossType(stageId),
  x: (index - (SHELF_STAGE_IDS.length - 1) / 2) * ROSARI_SHELF_SLOT_WIDTH,
})))
export const ROSARI_SCORE_CARD = Object.freeze({
  position: Object.freeze([F.shelf.x, ROSARI_SHELF_LEVELS.lowerTop + 0.135, F.shelf.z + 0.0315]),
  width: 0.3,
  height: 0.15,
})

const BOSS_MINI_LOOKS = Object.freeze({
  B01: 'math', B02: 'hall', B03: 'gym', B04: 'chef', B10: 'vice', B05: 'principal', B11: 'academy',
})
// Stages whose trophy is not the gold cup. Stage 7 (학교 앞 마을) gets the village's yellow academy bus.
const TROPHY_LOOKS = Object.freeze({ 7: 'bus' })

function describeRecordShelf(add, decal, flat, shadowRect, setProp, records) {
  const L = ROSARI_SHELF_LEVELS
  const inner = ROSARI_SHELF_INNER_WIDTH
  const half = inner / 2
  const side = half + 0.025
  setProp('shelf', [F.shelf.x, 0, F.shelf.z])
  add('wardrobeCrown', box(F.shelf.width, 0.08, 0.34), [0, 0.04, 0])
  add('shelfWhite', box(0.05, 1.12, 0.36), [-side, 0.6, 0])
  add('shelfWhite', box(0.05, 1.12, 0.36), [side, 0.6, 0])
  add('shelfWhite', box(inner, 0.03, 0.34), [0, L.lowerTop - 0.015, 0])
  add('shelfWhite', box(inner, 0.03, 0.34), [0, L.upperTop - 0.015, 0])
  add('wardrobeCrown', box(F.shelf.width + 0.08, 0.04, 0.39), [0, L.top - 0.02, 0.005])
  flat('cream', box(inner, 1.08, 0.02), [0, 0.62, -0.165])
  // lower compartment: a row of books and a storage box with a heart label (kept against the side boards)
  const books = [['bookBlue', 0.26], ['bookYellow', 0.3], ['stage1', 0.24], ['pillowLilac', 0.28], ['bookBlue', 0.22], ['stage4', 0.27], ['bookYellow', 0.25], ['stage7', 0.23]]
  books.forEach(([color, h], i) => add(color, box(0.055, h, 0.22), [-half + 0.05 + i * 0.065, L.plinthTop + h / 2, 0.02]))
  add('pouf', box(0.42, 0.26, 0.26), [half - 0.29, L.plinthTop + 0.13, 0.02])
  flat('cream', new THREE.ExtrudeGeometry(heartShape(0.09), { depth: 0.006, bevelEnabled: false, curveSegments: 4 }), [half - 0.29, L.plinthTop + 0.15, 0.151])
  // middle compartment: the best-score card (frame + stand) between leaning books and a little plant
  const card = ROSARI_SCORE_CARD
  add('artFrame', box(card.width + 0.05, card.height + 0.05, 0.025), [0, card.position[1], 0.0175])
  add('artFrame', box(0.12, 0.04, 0.06), [0, L.lowerTop + 0.02, 0.0])
  add('bookYellow', box(0.05, 0.24, 0.2), [-half + 0.1, L.lowerTop + 0.12, 0.02])
  add('stage2', box(0.05, 0.22, 0.2), [-half + 0.16, L.lowerTop + 0.112, 0.02], { r: [0, 0, -0.18] })
  add('vase', cylinder(0.05, 0.04, 0.09, 10), [half - 0.14, L.lowerTop + 0.045, 0.03])
  add('stem', sphere(0.075, 10, 8), [half - 0.14, L.lowerTop + 0.14, 0.03])
  add('flower', sphere(0.025, 8, 6), [half - 0.11, L.lowerTop + 0.18, 0.08])
  shadowRect(-F.shelf.width / 2, F.shelf.width / 2, -0.18, 0.18)

  const cleared = new Set(records?.stagesCleared ?? [])
  const defeated = new Set(records?.bossesDefeated ?? [])
  for (const slot of ROSARI_SHELF_SLOTS) {
    // every slot has a little stand so the empty ones read as "still to win"
    add('woodDark', box(0.13, 0.03, 0.11), [slot.x, L.top + 0.015, 0.03])
    add('woodLight', cylinder(0.06, 0.065, 0.02, 12), [slot.x, L.upperTop + 0.01, 0.02])
    if (cleared.has(slot.number)) {
      if (TROPHY_LOOKS[slot.number] === 'bus') describeBusTrophy(add, decal, slot.x, L.top + 0.03, 0.03, `stage${slot.number}`)
      else describeTrophy(add, decal, slot.x, L.top + 0.03, 0.03, `stage${slot.number}`)
    }
    if (defeated.has(slot.bossType) || defeated.has(slot.stageId)) describeBossMini(add, slot.x, L.upperTop + 0.02, 0.02, slot.bossType)
  }
}

// Stage 7 trophy: a toy academy bus (학원 버스, side-on, nose toward +x) on a two-step gold plinth with
// the stage-colour band. 0.16 wide, 0.15 tall: same footprint class as the cup, under the picture.
function describeBusTrophy(add, decal, x, y, z, bandColor) {
  add('goldDark', box(0.16, 0.02, 0.085), [x, y + 0.01, z])
  add('gold', box(0.14, 0.022, 0.072), [x, y + 0.031, z])
  decal(bandColor, box(0.11, 0.008, 0.003), [x, y + 0.031, z + 0.0375])
  const b = y + 0.042 // bus floor (top of the plinth)
  // wheels (one axle cylinder each, the dark ends show on both sides)
  add('grille', cylinder(0.015, 0.015, 0.078, 10), [x - 0.046, b + 0.015, z], { r: [Math.PI / 2, 0, 0] })
  add('grille', cylinder(0.015, 0.015, 0.078, 10), [x + 0.046, b + 0.015, z], { r: [Math.PI / 2, 0, 0] })
  // body + roof
  add('busYellow', box(0.15, 0.062, 0.07), [x, b + 0.043, z])
  add('busYellow', box(0.138, 0.012, 0.062), [x, b + 0.08, z])
  // side windows, black waist stripe, windscreen on the nose, headlight
  for (const dx of [-0.032, 0.002, 0.036]) decal('glassSky', box(0.027, 0.022, 0.003), [x + dx, b + 0.058, z + 0.0365])
  decal('grille', box(0.151, 0.006, 0.003), [x, b + 0.036, z + 0.0365])
  decal('glassSky', box(0.003, 0.026, 0.056), [x + 0.0765, b + 0.058, z])
  add('cream', sphere(0.008, 6, 4), [x + 0.076, b + 0.025, z + 0.024])
  // the little red STOP arm (octagon) by the door
  add('needle', cylinder(0.012, 0.012, 0.005, 8), [x - 0.061, b + 0.052, z + 0.039], { r: [Math.PI / 2, 0, 0] })
}

function describeTrophy(add, decal, x, y, z, bandColor) {
  add('goldDark', cylinder(0.022, 0.032, 0.03, 10), [x, y + 0.015, z])
  add('gold', cylinder(0.01, 0.016, 0.045, 8), [x, y + 0.05, z])
  add('gold', cylinder(0.05, 0.022, 0.08, 12), [x, y + 0.11, z])
  add('gold', new THREE.TorusGeometry(0.024, 0.0075, 5, 10), [x - 0.052, y + 0.115, z])
  add('gold', new THREE.TorusGeometry(0.024, 0.0075, 5, 10), [x + 0.052, y + 0.115, z])
  decal(bandColor, cylinder(0.0455, 0.039, 0.016, 12), [x, y + 0.1, z])
  add('cream', sphere(0.014, 8, 6), [x, y + 0.158, z])
}

function describeBossMini(add, x, y, z, bossType) {
  const look = BOSS_MINI_LOOKS[bossType] ?? 'generic'
  const body = C[`boss${bossType}`] ? `boss${bossType}` : 'bossB02'
  add(body, cylinder(0.034, 0.045, 0.09, 10), [x, y + 0.045, z])
  add('zombieSkin', sphere(0.046, 10, 8), [x, y + 0.135, z])
  add('face', sphere(0.009, 6, 4), [x - 0.017, y + 0.14, z + 0.041])
  add('face', sphere(0.009, 6, 4), [x + 0.017, y + 0.14, z + 0.041])
  // zombie arms reaching forward
  add('zombieSkin', box(0.018, 0.018, 0.06), [x - 0.042, y + 0.075, z + 0.035])
  add('zombieSkin', box(0.018, 0.018, 0.06), [x + 0.042, y + 0.075, z + 0.035])
  if (look === 'math') {
    // glasses + a big yellow set square
    add('face', box(0.07, 0.008, 0.008), [x, y + 0.145, z + 0.044])
    const tri = new THREE.Shape()
    tri.moveTo(0, 0); tri.lineTo(0.07, 0); tri.lineTo(0, 0.07); tri.lineTo(0, 0)
    add('bookYellow', new THREE.ExtrudeGeometry(tri, { depth: 0.008, bevelEnabled: false }), [x + 0.045, y + 0.02, z + 0.02])
  } else if (look === 'hall') {
    add('woodDark', box(0.09, 0.022, 0.085), [x, y + 0.175, z])
    add('plum', cylinder(0.005, 0.005, 0.12, 5), [x + 0.055, y + 0.08, z + 0.03], { r: [0.5, 0, -0.3] })
  } else if (look === 'gym') {
    add('whiteTrim', box(0.012, 0.085, 0.012), [x, y + 0.045, z + 0.04])
    add('stage1', box(0.095, 0.018, 0.09), [x, y + 0.165, z])
    add('cream', sphere(0.012, 6, 4), [x, y + 0.095, z + 0.045])
  } else if (look === 'chef') {
    add('whiteTrim', cylinder(0.038, 0.034, 0.06, 10), [x, y + 0.2, z])
    add('whiteTrim', sphere(0.048, 10, 6), [x, y + 0.235, z], { s: [1, 0.55, 1] })
  } else if (look === 'vice') {
    add('tie', box(0.016, 0.05, 0.008), [x, y + 0.06, z + 0.042])
    add('whiteTrim', sphere(0.012, 6, 4), [x - 0.02, y + 0.165, z + 0.03])
  } else if (look === 'principal') {
    add('gold', cylinder(0.016, 0.016, 0.006, 10), [x, y + 0.06, z + 0.045], { r: [Math.PI / 2, 0, 0] })
    add('face', box(0.05, 0.012, 0.01), [x, y + 0.118, z + 0.043])
    add('woodDark', box(0.1, 0.012, 0.1), [x, y + 0.176, z])
  } else if (look === 'academy') {
    // academy director (학원 원장): square glasses, yellow academy badge, briefcase in the hand
    add('mirrorGlass', box(0.03, 0.024, 0.006), [x - 0.017, y + 0.14, z + 0.045])
    add('mirrorGlass', box(0.03, 0.024, 0.006), [x + 0.017, y + 0.14, z + 0.045])
    add('busYellow', box(0.02, 0.016, 0.008), [x + 0.016, y + 0.068, z + 0.039])
    add('briefcase', box(0.022, 0.05, 0.065), [x + 0.06, y + 0.035, z + 0.01])
  }
}

// Part list. Positions are in the prop's local frame; `at` is the prop's world origin.
// layer: 'toon' (lit, outlined unless outline:false), 'unlit' (exact colour), 'shadow' (contact shadow).
// layer 'floor' is the textured wood floor. `ao` (optional) darkens vertex colours by world position.
// `records` = selectRoomRecords() output; it decides which trophies and boss miniatures stand on the shelf.
export function describeRosariBedroomParts(records = null) {
  const parts = []
  let at = [0, 0, 0]
  let prop = 'room'
  const add = (color, geometry, p = [0, 0, 0], { r = [0, 0, 0], s = [1, 1, 1], layer = 'toon', outline = layer !== 'shadow', ao = null } = {}) => {
    parts.push({ prop, color, geometry, position: [at[0] + p[0], at[1] + p[1], at[2] + p[2]], rotation: r, scale: s, layer, outline, ao })
  }
  const decal = (color, geometry, p, options = {}) => add(color, geometry, p, { layer: 'unlit', outline: false, ...options })
  const flat = (color, geometry, p, options = {}) => add(color, geometry, p, { outline: false, ...options })
  const shadowRect = (x0, x1, z0, z1, grow = 0.06) => {
    for (const g of [0, grow]) {
      add('outline', new THREE.PlaneGeometry(x1 - x0 + g * 2, z1 - z0 + g * 2), [(x0 + x1) / 2, 0.012 + g * 0.002, (z0 + z1) / 2], { r: [-Math.PI / 2, 0, 0], layer: 'shadow' })
    }
  }
  const shadowEllipse = (x, z, rx, rz) => {
    for (const g of [0, 0.05]) add('outline', disc(1, 14), [x, 0.012 + g * 0.04, z], { r: [-Math.PI / 2, 0, 0], s: [rx + g, rz + g, 1], layer: 'shadow' })
  }

  // ---- room shell --------------------------------------------------------------------------------
  prop = 'room'
  const floorDepth = SHELL.frontZ + 3.15
  // Wood plank floor: its own textured mesh. Subdivided so the corners can darken (soft room AO).
  add('floorWood', new THREE.BoxGeometry(8.3, 0.08, floorDepth, 28, 1, 22), [0, -0.03, (SHELL.frontZ - 3.15) / 2], { layer: 'floor', ao: floorAO })
  // Walls get the same soft darkening toward the floor and the corners.
  decal('backWall', new THREE.BoxGeometry(SHELL.sideX * 2, 3.05, 0.12, 8, 8, 1), [0, 1.5, SHELL.backZ - 0.06], { outline: true, ao: wallAO })
  decal('leftWall', new THREE.BoxGeometry(0.12, 3.05, 6.3, 1, 8, 8), [-SHELL.sideX - 0.06, 1.5, 0], { outline: true, ao: wallAO })
  decal('rightWall', new THREE.BoxGeometry(0.12, 3.05, 6.3, 1, 8, 8), [SHELL.sideX + 0.06, 1.5, 0], { outline: true, ao: wallAO })
  // Wallpaper: a darker wainscot below a chair rail, soft stripes above it.
  const railY = 0.96
  const backFace = SHELL.backZ + 0.004
  decal('backWainscot', box(SHELL.sideX * 2 - 0.02, railY - 0.14, 0.004), [0, (railY + 0.14) / 2, backFace], { ao: wallAO })
  decal('sideWainscot', box(0.004, railY - 0.14, 6.05), [-SHELL.sideX + 0.004, (railY + 0.14) / 2, 0.125], { ao: wallAO })
  decal('sideWainscot', box(0.004, railY - 0.14, 6.05), [SHELL.sideX - 0.004, (railY + 0.14) / 2, 0.125], { ao: wallAO })
  add('baseboard', box(SHELL.sideX * 2 - 0.06, 0.05, 0.035), [0, railY, SHELL.backZ + 0.0175])
  add('baseboard', box(0.035, 0.05, 6.05), [-SHELL.sideX + 0.0175, railY, 0.125])
  add('baseboard', box(0.035, 0.05, 6.05), [SHELL.sideX - 0.0175, railY, 0.125])
  const stripeH = SHELL.wallTop - railY - 0.06
  const stripeY = railY + 0.03 + stripeH / 2
  for (let x = -SHELL.sideX + 0.2; x < SHELL.sideX - 0.1; x += 0.4) decal('backStripe', box(0.13, stripeH, 0.004), [x, stripeY, backFace], { ao: wallAO })
  for (let z = SHELL.backZ + 0.25; z < 3.1; z += 0.4) {
    decal('sideStripe', box(0.004, stripeH, 0.13), [-SHELL.sideX + 0.004, stripeY, z], { ao: wallAO })
    decal('sideStripe', box(0.004, stripeH, 0.13), [SHELL.sideX - 0.004, stripeY, z], { ao: wallAO })
  }
  // Fairy lights swooping along the top of the back wall.
  const bulbColors = ['bulbPink', 'bulbYellow', 'bulbBlue', 'bulbMint']
  const lightPoint = (x) => {
    const swoop = Math.abs(Math.sin((x + SHELL.sideX) / (SHELL.sideX * 2) * Math.PI * 4))
    return [x, 2.86 - swoop * 0.16, SHELL.backZ + 0.05]
  }
  let previous = lightPoint(-SHELL.sideX + 0.15)
  for (let i = 1; i <= 40; i += 1) {
    const point = lightPoint(-SHELL.sideX + 0.15 + (SHELL.sideX * 2 - 0.3) * i / 40)
    const dx = point[0] - previous[0]
    const dy = point[1] - previous[1]
    decal('wire', box(Math.hypot(dx, dy), 0.012, 0.012), [(point[0] + previous[0]) / 2, (point[1] + previous[1]) / 2, point[2]], { r: [0, 0, Math.atan2(dy, dx)] })
    if (i % 2 === 0) decal(bulbColors[(i / 2) % bulbColors.length], sphere(0.032, 8, 6), [point[0], point[1] - 0.045, point[2] + 0.01], { s: [1, 1.3, 1] })
    previous = point
  }
  // Baseboards stand 1.5 cm off the walls so their top edge gets an outline.
  add('baseboard', box(SHELL.sideX * 2 - 0.06, 0.14, 0.05), [0, 0.07, SHELL.backZ + 0.04])
  add('baseboard', box(0.05, 0.14, 6.05), [-SHELL.sideX + 0.04, 0.07, 0.125])
  add('baseboard', box(0.05, 0.14, 6.05), [SHELL.sideX - 0.04, 0.07, 0.125])

  // ---- wardrobe (against the back wall) -------------------------------------------------------------
  prop = 'wardrobe'
  at = [F.wardrobe.x, 0, F.wardrobe.z]
  add('wardrobeBody', box(1.35, 1.72, 0.7), [0, 0.94, 0])
  add('wardrobeCrown', box(1.48, 0.14, 0.74), [0, 1.86, 0.02])
  for (const x of [-0.58, 0.58]) for (const z of [-0.27, 0.27]) add('wardrobeCrown', box(0.12, 0.1, 0.12), [x, 0.05, z])
  add('wardrobeDoor', box(0.6, 1.5, 0.03), [-0.315, 0.96, 0.36])
  add('wardrobeDoor', box(0.6, 1.5, 0.03), [0.315, 0.96, 0.36])
  decal('seam', box(0.03, 1.5, 0.012), [0, 0.96, 0.36])
  for (const x of [-0.315, 0.315]) {
    decal('doorPanel', box(0.44, 0.56, 0.004), [x, 1.3, 0.377])
    decal('doorPanel', box(0.44, 0.56, 0.004), [x, 0.62, 0.377])
  }
  add('cream', sphere(0.045, 10, 6), [-0.07, 0.98, 0.39])
  add('cream', sphere(0.045, 10, 6), [0.07, 0.98, 0.39])
  // a little heart on the crown
  flat('cream', new THREE.ExtrudeGeometry(heartShape(0.12), { depth: 0.012, bevelEnabled: false, curveSegments: 4 }), [0, 1.85, 0.39])
  shadowRect(-0.675, 0.675, -0.35, 0.35)

  // ---- bed (headboard against the back wall) -----------------------------------------------------
  prop = 'bed'
  at = [F.bed.x, 0, F.bed.z]
  add('headboard', box(2.18, 0.95, 0.16), [0, 0.475, -0.955])
  add('headboard', cylinder(0.45, 0.45, 0.16, 18), [0, 0.8, -0.955], { r: [Math.PI / 2, 0, 0] })
  add('cream', sphere(0.075, 10, 6), [-1.02, 0.99, -0.955])
  add('cream', sphere(0.075, 10, 6), [1.02, 0.99, -0.955])
  add('bedBase', box(2.0, 0.5, 1.75), [0, 0.25, 0])
  add('sheet', box(1.98, 0.08, 0.52), [0, 0.54, -0.6])
  add('blanket', box(2.06, 0.26, 1.32), [0, 0.59, 0.225])
  add('sheet', box(2.08, 0.05, 0.14), [0, 0.735, -0.37])
  add('pillowLilac', sphere(1, 14, 8), [-0.48, 0.66, -0.64], { s: [0.36, 0.1, 0.2] })
  add('pillowPink', sphere(1, 14, 8), [0.48, 0.66, -0.64], { s: [0.36, 0.1, 0.2] })
  // flat bow lying on the blanket: two lobes, knot and two tails
  add('bow', sphere(1, 12, 6), [-0.15, 0.735, 0.3], { r: [0, 0.35, 0], s: [0.16, 0.035, 0.09] })
  add('bow', sphere(1, 12, 6), [0.15, 0.735, 0.3], { r: [0, -0.35, 0], s: [0.16, 0.035, 0.09] })
  add('bow', box(0.05, 0.02, 0.2), [-0.06, 0.725, 0.42], { r: [0, -0.35, 0] })
  add('bow', box(0.05, 0.02, 0.2), [0.06, 0.725, 0.42], { r: [0, 0.35, 0] })
  add('bow', sphere(1, 10, 6), [0, 0.745, 0.3], { s: [0.06, 0.04, 0.06] })
  // stitched quilt hearts and a hem band on the blanket front
  for (const [x, z] of [[-0.62, 0.66], [0.62, 0.66], [-0.62, 0.02], [0.62, 0.02]]) decal('quiltHeart', floorHeart(0.24, 0.003), [x, 0.7205, z])
  decal('quiltHeart', box(2.065, 0.045, 0.004), [0, 0.53, 0.8875])
  shadowRect(-1.0, 1.0, -1.03, 0.875)

  // ---- nightstand + retro radio --------------------------------------------------------------------
  prop = 'nightstand'
  at = [F.nightstand.x, 0, F.nightstand.z]
  add('wood', box(0.5, 0.44, 0.42), [0, 0.26, 0])
  add('woodDark', box(0.54, 0.04, 0.44), [0, 0.5, 0])
  for (const x of [-0.2, 0.2]) for (const z of [-0.16, 0.16]) add('woodDark', box(0.05, 0.06, 0.05), [x, 0.03, z])
  add('woodLight', box(0.4, 0.16, 0.02), [0, 0.3, 0.215])
  add('plum', sphere(0.03, 8, 6), [0, 0.3, 0.235])
  shadowRect(-0.25, 0.25, -0.21, 0.21)

  prop = 'radio'
  at = [F.nightstand.x, F.nightstand.top, F.nightstand.z - 0.02]
  add('radioBody', box(0.38, 0.2, 0.16), [0, 0.1, 0])
  add('cream', box(0.4, 0.03, 0.17), [0, 0.205, 0])
  add('cream', new THREE.TorusGeometry(0.066, 0.012, 6, 16), [-0.09, 0.095, 0.081])
  decal('grille', disc(0.058, 16), [-0.09, 0.095, 0.084]) // 0.004 off the radio face (0.08), was 0.0015
  decal('dial', box(0.13, 0.06, 0.01), [0.09, 0.135, 0.082])
  decal('needle', box(0.006, 0.05, 0.004), [0.07, 0.135, 0.089])
  add('plum', cylinder(0.022, 0.022, 0.025, 10), [0.05, 0.055, 0.088], { r: [Math.PI / 2, 0, 0] })
  add('plum', cylinder(0.022, 0.022, 0.025, 10), [0.13, 0.055, 0.088], { r: [Math.PI / 2, 0, 0] })
  add('plum', box(0.2, 0.022, 0.03), [0, 0.29, 0])
  add('plum', box(0.022, 0.08, 0.03), [-0.09, 0.25, 0])
  add('plum', box(0.022, 0.08, 0.03), [0.09, 0.25, 0])
  add('plum', cylinder(0.006, 0.006, 0.28, 6), [0.17, 0.33, -0.04], { r: [0, 0, -0.45] })
  add('bow', sphere(0.016, 8, 6), [0.232, 0.456, -0.04])

  // ---- vanity --------------------------------------------------------------------------------------
  prop = 'vanity'
  at = [F.vanity.x, 0, F.vanity.z]
  add('wood', box(1.28, 0.35, 0.55), [0, 0.45, 0])
  for (const x of [-0.56, 0.56]) for (const z of [-0.2, 0.2]) add('woodDark', box(0.09, 0.3, 0.09), [x, 0.15, z])
  add('woodLight', box(0.52, 0.22, 0.02), [-0.31, 0.45, 0.28])
  add('woodLight', box(0.52, 0.22, 0.02), [0.31, 0.45, 0.28])
  add('plum', sphere(0.03, 8, 6), [-0.31, 0.45, 0.3])
  add('plum', sphere(0.03, 8, 6), [0.31, 0.45, 0.3])
  // mirror: base block on the desk, ring standing in it, glass, shine, solid back
  add('mirrorFrame', box(0.36, 0.05, 0.16), [0, 0.648, -0.12])
  add('mirrorFrame', new THREE.TorusGeometry(0.36, 0.035, 8, 24), [0, 1.02, -0.12])
  decal('mirrorGlass', disc(0.335, 24), [0, 1.02, -0.116])
  decal('shine', box(0.05, 0.3, 0.002), [-0.1, 1.08, -0.111], { r: [0, 0, -0.6] }) // back face 0.004 off the glass
  flat('mirrorFrame', disc(0.34, 20), [0, 1.02, -0.124], { r: [0, Math.PI, 0] })
  // books stacked on the desk top (y 0.625), inside its depth
  add('bookBlue', box(0.28, 0.06, 0.2), [-0.42, 0.652, 0.12], { r: [0, 0.25, 0] })
  add('bookYellow', box(0.26, 0.06, 0.2), [-0.4, 0.709, 0.12], { r: [0, -0.12, 0] })
  // vase with a flower
  add('vase', cylinder(0.055, 0.04, 0.2, 10), [0.42, 0.722, 0.1])
  add('stem', cylinder(0.008, 0.008, 0.12, 5), [0.42, 0.86, 0.1])
  add('flower', sphere(0.085, 10, 8), [0.42, 0.95, 0.1])
  add('flowerCenter', sphere(0.032, 8, 6), [0.42, 0.95, 0.172])
  // ribbon box (리본 상자) between the mirror and the vase
  add('ribbonBox', box(0.17, 0.08, 0.12), [0.18, 0.665, 0.14])
  add('cream', box(0.18, 0.02, 0.13), [0.18, 0.715, 0.14])
  add('bow', box(0.03, 0.025, 0.135), [0.18, 0.72, 0.14])
  add('bow', sphere(1, 8, 6), [0.15, 0.735, 0.14], { r: [0, 0, 0.4], s: [0.035, 0.018, 0.02] })
  add('bow', sphere(1, 8, 6), [0.21, 0.735, 0.14], { r: [0, 0, -0.4], s: [0.035, 0.018, 0.02] })
  shadowRect(-0.64, 0.64, -0.275, 0.275)

  // ---- pouf (front-left corner) --------------------------------------------------------------------
  prop = 'pouf'
  at = [F.pouf.x, 0, F.pouf.z]
  add('pouf', cylinder(F.pouf.radius, F.pouf.radius - 0.02, 0.3, 16), [0, 0.15, 0])
  add('poufTop', cylinder(F.pouf.radius - 0.03, F.pouf.radius, 0.06, 16), [0, 0.32, 0])
  add('bow', sphere(0.05, 8, 6), [0, 0.355, 0])
  shadowEllipse(0, 0, F.pouf.radius, F.pouf.radius)

  // ---- plush toys on the floor (front-right corner) -------------------------------------------------
  prop = 'plush'
  at = [F.plush.x, 0, F.plush.z]
  // teddy bear
  add('bear', sphere(0.17, 14, 10), [0, 0.16, 0])
  add('bear', sphere(0.15, 14, 10), [0, 0.42, 0.02])
  add('bear', sphere(0.055, 10, 6), [-0.11, 0.54, 0])
  add('bear', sphere(0.055, 10, 6), [0.11, 0.54, 0])
  add('bear', sphere(1, 10, 6), [-0.16, 0.2, 0.05], { s: [0.06, 0.09, 0.06] })
  add('bear', sphere(1, 10, 6), [0.16, 0.2, 0.05], { s: [0.06, 0.09, 0.06] })
  add('bear', sphere(1, 10, 6), [-0.08, 0.04, 0.13], { s: [0.07, 0.05, 0.08] })
  add('bear', sphere(1, 10, 6), [0.08, 0.04, 0.13], { s: [0.07, 0.05, 0.08] })
  add('muzzle', sphere(1, 10, 6), [0, 0.39, 0.155], { s: [0.065, 0.05, 0.04] })
  add('face', sphere(0.022, 8, 6), [0, 0.41, 0.192])
  add('face', sphere(0.02, 8, 6), [-0.055, 0.46, 0.15])
  add('face', sphere(0.02, 8, 6), [0.055, 0.46, 0.15])
  // neck ribbon: two small lobes and a knot (not one flat ellipse, which read as lips)
  add('bow', sphere(1, 8, 6), [-0.05, 0.3, 0.14], { r: [0, 0, 0.3], s: [0.045, 0.028, 0.025] })
  add('bow', sphere(1, 8, 6), [0.05, 0.3, 0.14], { r: [0, 0, -0.3], s: [0.045, 0.028, 0.025] })
  add('bow', sphere(0.018, 8, 6), [0, 0.3, 0.155])
  // bunny
  add('bunny', sphere(0.15, 14, 10), [-0.55, 0.14, 0.05])
  add('bunny', sphere(0.13, 14, 10), [-0.55, 0.38, 0.06])
  add('bunny', sphere(1, 10, 6), [-0.6, 0.56, 0.05], { r: [0, 0, 0.15], s: [0.045, 0.12, 0.03] })
  add('bunny', sphere(1, 10, 6), [-0.5, 0.56, 0.05], { r: [0, 0, -0.15], s: [0.045, 0.12, 0.03] })
  add('bunny', sphere(1, 10, 6), [-0.62, 0.035, 0.16], { s: [0.06, 0.04, 0.07] })
  add('bunny', sphere(1, 10, 6), [-0.48, 0.035, 0.16], { s: [0.06, 0.04, 0.07] })
  add('face', sphere(0.018, 8, 6), [-0.595, 0.4, 0.175])
  add('face', sphere(0.018, 8, 6), [-0.505, 0.4, 0.175])
  add('bunnyNose', sphere(0.016, 8, 6), [-0.55, 0.37, 0.188])
  shadowEllipse(0, 0.02, 0.21, 0.2)
  shadowEllipse(-0.55, 0.07, 0.17, 0.17)

  // ---- heart rug (walkable floor decal) ----------------------------------------------------------
  prop = 'rug'
  at = [F.rug.x, 0, F.rug.z]
  decal('rug', floorHeart(1.62, 0.008), [0, 0.009, -0.01])
  decal('rugInner', floorHeart(1.05, 0.002), [0, 0.017, -0.03])

  // ---- window on the back wall over the bed -------------------------------------------------------
  prop = 'window'
  const wz = SHELL.backZ
  at = [F.window.x, F.window.y, 0]
  // Glass backing only; the live window view (rosariWindowView.js) draws the sky in front of it.
  decal('glassSky', box(1.2, 0.84, 0.02), [0, 0, wz - 0.005])
  add('windowFrame', box(1.34, 0.07, 0.06), [0, 0.455, wz + 0.025])
  add('windowFrame', box(1.34, 0.07, 0.06), [0, -0.455, wz + 0.025])
  add('windowFrame', box(0.07, 0.98, 0.06), [-0.635, 0, wz + 0.025])
  add('windowFrame', box(0.07, 0.98, 0.06), [0.635, 0, wz + 0.025])
  add('windowFrame', box(0.04, 0.84, 0.03), [0, 0, wz + 0.012])
  add('windowFrame', box(1.2, 0.04, 0.03), [0, 0, wz + 0.012])
  add('wood', box(1.48, 0.06, 0.16), [0, -0.5, wz + 0.07])
  // rod, finials, curtains tied back to the sides
  add('plum', cylinder(0.018, 0.018, 1.86, 8), [0, 0.6, wz + 0.07], { r: [0, 0, Math.PI / 2] })
  add('plum', sphere(0.04, 8, 6), [-0.95, 0.6, wz + 0.07])
  add('plum', sphere(0.04, 8, 6), [0.95, 0.6, wz + 0.07])
  add('curtain', curtainPanel(-1), [-0.88, 0.6, wz + 0.03])
  add('curtain', curtainPanel(1), [0.88, 0.6, wz + 0.03])
  add('bow', box(0.15, 0.05, 0.08), [-0.815, -0.02, wz + 0.09])
  add('bow', box(0.15, 0.05, 0.08), [0.815, -0.02, wz + 0.09])

  // ---- framed picture ----------------------------------------------------------------------------
  prop = 'art'
  at = [F.art.x, F.art.y, 0]
  add('artFrame', box(0.92, 0.66, 0.05), [0, 0, wz + 0.03])
  flat('canvas', box(0.76, 0.5, 0.02), [0, 0, wz + 0.06])
  // dots 0.004 in front of the canvas face (wz + 0.07); at +0.0005 / +0.001 they flickered in the room overview
  decal('dotYellow', disc(0.07, 14), [0.24, 0.13, wz + 0.074])
  decal('dotPink', disc(0.12, 16), [-0.16, -0.05, wz + 0.074])
  decal('dotBlue', disc(0.15, 16), [0.12, -0.08, wz + 0.074])

  describeRecordShelf(add, decal, flat, shadowRect, (p, a) => { prop = p; at = a }, records)

  return parts
}

function bakePart(part) {
  const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone()
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...part.position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...part.rotation)),
    new THREE.Vector3(...part.scale),
  )
  geometry.applyMatrix4(matrix)
  if (part.layer === 'floor') projectFloorUV(geometry)
  else geometry.deleteAttribute('uv')
  geometry.clearGroups()
  return geometry
}

function colorize(geometry, hex, ao = null) {
  const color = new THREE.Color(hex)
  const position = geometry.attributes.position
  const count = position.count
  const array = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 1) {
    const f = ao ? ao(position.getX(i), position.getY(i), position.getZ(i)) : 1
    array[i * 3] = color.r * f
    array[i * 3 + 1] = color.g * f
    array[i * 3 + 2] = color.b * f
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(array, 3))
  return geometry
}

// Per-part bounds in world space (used by the collider/footprint tests).
export function measureRosariBedroomParts(parts = describeRosariBedroomParts()) {
  return parts.map((part) => {
    const geometry = bakePart(part)
    geometry.computeBoundingBox()
    const bounds = geometry.boundingBox.clone()
    geometry.dispose()
    return { ...part, bounds }
  })
}

// World-space plank UVs: one texture tile = ROSARI_FLOOR_TILE units, planks run front-to-back (z).
export const ROSARI_FLOOR_TILE = 1.3
function projectFloorUV(geometry) {
  const position = geometry.attributes.position
  const uv = new Float32Array(position.count * 2)
  for (let i = 0; i < position.count; i += 1) {
    uv[i * 2] = position.getX(i) / ROSARI_FLOOR_TILE
    uv[i * 2 + 1] = -position.getZ(i) / ROSARI_FLOOR_TILE
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

// Procedural honey-wood planks (no image asset): 4 planks per tile, staggered end joints, grain lines,
// knots and a slight per-plank tone change. A DataTexture so it builds in any environment.
export function createRosariWoodFloorTexture(size = 256) {
  const data = new Uint8Array(size * size * 4)
  const planks = 4
  const plankW = size / planks
  const base = [[247, 214, 168], [243, 207, 160], [249, 219, 175], [241, 204, 157]]
  const hash = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v) }
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const plank = Math.floor(x / plankW)
      const px = x - plank * plankW
      const joint = Math.floor(hash(plank + 1) * size)
      const segment = (y - joint + size) % size < size / 2 ? 0 : 1
      const tone = base[(plank + segment * 2) % base.length]
      const grain = Math.sin((px * 0.24) + Math.sin(y * 0.045 + plank * 3.1) * 2.4 + hash(plank * 7 + segment) * 6) * 0.5 + 0.5
      let shade = 1 - grain * 0.045 - hash(x * 0.37 + y * 1.13) * 0.02
      // knot
      const kx = plankW * (0.3 + hash(plank * 3 + segment) * 0.4)
      const ky = ((joint + size / 4 + segment * size / 2) % size)
      const kd = Math.hypot(px - kx, Math.min(Math.abs(y - ky), size - Math.abs(y - ky)) * 0.55)
      if (kd < 4) shade -= (4 - kd) * 0.025
      // seams between planks and at the end joints
      const sideSeam = px < 1.5 || px > plankW - 1.5
      const endSeam = Math.min(Math.abs(y - joint), Math.abs(y - (joint + size / 2) % size)) < 1.2
      if (sideSeam || endSeam) shade = 0.8
      const i = (y * size + x) * 4
      data[i] = Math.max(0, Math.min(255, tone[0] * shade))
      data[i + 1] = Math.max(0, Math.min(255, tone[1] * shade))
      data[i + 2] = Math.max(0, Math.min(255, tone[2] * shade))
      data[i + 3] = 255
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

/**
 * Build the bedroom meshes.
 * @param {{ gradientMap: THREE.Texture, hullMaterial: THREE.Material, weldOutlineNormals: (g: THREE.BufferGeometry) => THREE.BufferGeometry }} deps
 */
export function buildRosariBedroom({ gradientMap, hullMaterial, weldOutlineNormals, records = null, floorTexture = null, disposeHullMaterial = true }) {
  const parts = describeRosariBedroomParts(records)
  const layers = { toon: [], unlit: [], shadow: [], floor: [] }
  const hulls = []
  for (const part of parts) {
    const baked = bakePart(part)
    if (part.outline) {
      const hull = baked.clone()
      if (hull.attributes.uv) hull.deleteAttribute('uv')
      hulls.push(weldOutlineNormals(hull))
    }
    layers[part.layer].push(colorize(baked, C[part.color], part.ao))
    part.geometry.dispose()
  }
  const merge = (list) => {
    const merged = mergeGeometries(list, false)
    for (const geometry of list) geometry.dispose()
    return merged
  }
  const group = new THREE.Group()
  group.name = 'rosari_bedroom'
  const materials = [
    new THREE.MeshToonMaterial({ name: 'rosari_bedroom_toon', vertexColors: true, gradientMap, toneMapped: false }),
    new THREE.MeshBasicMaterial({ name: 'rosari_bedroom_unlit', vertexColors: true, toneMapped: false }),
    new THREE.MeshBasicMaterial({ name: 'rosari_bedroom_shadow', color: '#4a2142', transparent: true, opacity: 0.14, depthWrite: false, toneMapped: false }),
    new THREE.MeshBasicMaterial({ name: 'rosari_bedroom_floor', vertexColors: true, map: floorTexture, toneMapped: false }),
  ]
  const meshes = [
    new THREE.Mesh(merge(layers.toon), materials[0]),
    new THREE.Mesh(merge(layers.unlit), materials[1]),
    new THREE.Mesh(merge(layers.shadow), materials[2]),
    new THREE.Mesh(merge(hulls), hullMaterial),
    new THREE.Mesh(merge(layers.floor), materials[3]),
  ]
  meshes[0].name = 'rosari_bedroom_toon'
  meshes[1].name = 'rosari_bedroom_unlit'
  meshes[2].name = 'rosari_bedroom_shadows'
  meshes[2].renderOrder = 1
  meshes[3].name = 'rosari_bedroom_outline'
  meshes[3].userData.isOutline = true
  meshes[3].frustumCulled = false
  meshes[4].name = 'rosari_bedroom_floor'
  for (const mesh of meshes) {
    mesh.matrixAutoUpdate = false
    group.add(mesh)
  }
  const dispose = () => {
    for (const mesh of meshes) mesh.geometry.dispose()
    for (const material of materials) material.dispose()
    if (disposeHullMaterial) hullMaterial.dispose()
  }
  return { group, parts, hullMaterial, dispose }
}
