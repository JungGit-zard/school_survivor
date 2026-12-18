import * as THREE from 'three'
import { createGroundPaint, createGroundScatter, groundHash as hash } from './groundPaint.js'

// Stage 7 「학교 앞 마을」 plaza design and street litter (2026-12-18): the alley between the two roads used to be one even
// beige floor. It is now laid out: dark slab borders along both roads, a red-brick walk from the school crosswalk to the
// village road, a checkered field with cabochon stones, and the school crest inlaid in the middle between the planters.
// On top: tactile paving at the crossings, manholes and drains, a chalk hopscotch, dropped worksheets and fallen leaves.
// Three draw calls (inlay, decals, scatter). No colliders: everything is flat, leaves and sprouts are ankle-high.
export const VILLAGE_PLAZA_COLORS = Object.freeze({
  checker: '#A39A8F', slabLight: '#AEA598', slabWarm: '#A08F80', lattice: '#776D64', border: '#5A4F47', cabochon: '#83594A', trim: '#BDB4A5',
  // light clay, not deep red: the red charge lines and circles have to stand out on the walk
  brick: '#97705C', brickLight: '#A27D68', brickDeep: '#89634F',
  // the crest lies in the middle of the fight: tones of the plaza itself, about a third closer together than the rest
  crestRim: '#6E645B', wedge: '#8E7566', tan: '#978A7B', crestTrim: '#ABA193', crest: '#5F7482', petal: '#B9B0A2', petalTip: '#A68A89', heart: '#A98E5C',
})
const C = VILLAGE_PLAZA_COLORS
const D = { face: '#6F6A63', joint: '#8F8A81', tactile: '#BE9130', dome: '#DDB34A', iron: '#55585C', rim: '#85888C', slot: '#2E3033', seam: '#44474B', crack: '#655C54', paper: '#E9E5DA', ink: '#8E99A8', chalk: '#DDD7CA', chalkPink: '#DDA0AE', chalkBlue: '#97BCD2' }
const LEAVES = ['#C8742C', '#D6A03E', '#A44C2A', '#B8892F']
// Heights: between the shop-front pavers (−0.026) and the roads (−0.022), and above the kerbs (−0.016), see villageGround.js.
export const VILLAGE_DETAIL_Y = Object.freeze({ inlay: -0.0225, decals: -0.0105 })
export const VILLAGE_CREST = Object.freeze({ x: 0, z: -3, r: 2.75 })
// Drawn after the whole village ground (villageGround.js VILLAGE_GROUND_RENDER_ORDER ≤ −3) and the props, never writes depth.
export const VILLAGE_PLAZA_INLAY_ORDER = 0.4

export function createVillageGroundDetail({ layout, obstacles = [] }) {
  const group = new THREE.Group(); group.name = 'village-ground-detail'
  const { halfX, zones: Z, kerbW, crosswalkA, crosswalkB, shopFronts } = layout
  const FAR = 20, plazaX = shopFronts.snack.x0
  const z0 = Z.alley[0] + kerbW, z1 = Z.alley[1] - kerbW, B = 0.78 // border depth
  const K = VILLAGE_CREST

  // ── Inlay: borders, checkered field, brick walk, crest ──
  const inlay = createGroundPaint()
  {
    // checkered field + stone lattice (rows mirrored about the crest)
    const cols = [-5.2, -3.9, -2.4, -0.9, 0.9, 2.4, 3.9, 5.2], rows = [z0 + B, -6, -4.5, -1.5, 0, z1 - B]
    for (let i = 0; i < cols.length - 1; i++) for (let j = 0; j < rows.length - 1; j++) if ((i + j) % 2) inlay.box(cols[i], cols[i + 1], rows[j], rows[j + 1], C.checker, { tile: 2.2 })
    // replaced slabs: single stones in two close tones, so the field is not one even sheet
    for (let i = 0; i < 26; i++) {
      const x = Math.round(((hash(i * 3.7) - 0.5) * 9.6) / 0.6) * 0.6, z = rows[0] + 0.15 + Math.floor((hash(i * 5.3) * (rows[5] - rows[0] - 0.4)) / 0.3) * 0.3
      inlay.rect(x, z, 0.56, 0.27, i % 2 ? C.slabLight : C.slabWarm, { tile: 2.2 })
    }
    for (const x of cols.slice(1, -1)) inlay.box(x - 0.05, x + 0.05, rows[0], rows[rows.length - 1], C.lattice)
    for (const z of rows.slice(1, -1)) inlay.box(-plazaX, plazaX, z - 0.05, z + 0.05, C.lattice)
    for (const x of cols.slice(1, -1)) for (const z of rows.slice(1, -1)) inlay.rect(x, z, 0.27, 0.27, C.cabochon, { yaw: Math.PI / 4 })
    // slab borders along both roads and down the shop fronts
    for (const [a, b, inner] of [[z0, z0 + B, z0 + B], [z1 - B, z1, z1 - B], [Z.village[0] + kerbW, Z.village[0] + kerbW + B, Z.village[0] + kerbW + B], [Z.schoolWall[1] - kerbW - B, Z.schoolWall[1] - kerbW, Z.schoolWall[1] - kerbW - B]]) {
      inlay.box(-FAR, FAR, a, b, C.border, { tile: 4.4 })
      inlay.box(-FAR, FAR, inner - 0.05, inner + 0.05, C.trim)
    }
    for (const s of [-1, 1]) { inlay.box(s * plazaX - 0.17, s * plazaX + 0.17, z0 + B, z1 - B, C.border, { tile: 4.4 }) }
    // brick walk: crosswalk A → crest → road B, and from the crest to the planters and shops
    const walk = (x0, x1, a, b, along) => {
      inlay.box(x0, x1, a, b, C.brick, { tile: 1.3 })
      // single bricks in two close tones
      for (let i = 0, n = Math.round((x1 - x0) * (b - a) * 2.2); i < n; i++) {
        const w = along === 'z' ? 0.27 : 0.13, d = 0.4 - w, u = hash(i * 3.1 + x1), v = hash(i * 7.3 + a)
        inlay.rect(x0 + 0.2 + Math.floor((u * (x1 - x0 - 0.4)) / w) * w, a + 0.2 + Math.floor((v * (b - a - 0.4)) / d) * d, w - 0.02, d - 0.02, i % 2 ? C.brickLight : C.brickDeep, { tile: 1.3 })
      }
      if (along === 'z') for (const x of [x0, x1]) inlay.box(x - 0.045, x + 0.045, a, b, C.trim)
      else for (const z of [a, b]) inlay.box(x0, x1, z - 0.045, z + 0.045, C.trim)
    }
    walk(-plazaX, plazaX, K.z - 0.5, K.z + 0.5, 'x')
    walk(-0.9, 0.9, z0, z1, 'z')
    walk(-0.9, 0.9, Z.village[0] + kerbW, 10.9, 'z')
    // frames round the planters
    for (const o of obstacles.filter((i) => /planter/.test(i.id))) { inlay.box(o.xUnits - 1, o.xUnits + 1, o.zUnits - 1, o.zUnits + 1, C.trim); inlay.box(o.xUnits - 0.93, o.xUnits + 0.93, o.zUnits - 0.93, o.zUnits + 0.93, C.border, { tile: 4.4 }) }
    // the school crest
    // Rings, not stacked discs (2026-12-18 Stage 7 phone fill fix): each band covers only its own width, so the 24 m² crest
    // is shaded about twice per pixel instead of six times. Same outlines (same segment counts and angles) as the discs.
    const { x, z, r } = K
    inlay.ring(x, z, r - 0.24, r, C.crestRim, { n: 40, tile: 4.4 })
    inlay.ring(x, z, r - 0.34, r - 0.24, C.crestTrim, { n: 40 })
    for (let i = 0; i < 20; i++) inlay.ring(x, z, 1.5, r - 0.34, i % 2 ? C.wedge : C.tan, { n: 2, a0: (i / 20) * Math.PI * 2, a1: ((i + 1) / 20) * Math.PI * 2, tile: 1.3 })
    inlay.ring(x, z, 1.44, 1.56, C.crestTrim, { n: 30 })
    inlay.disc(x, z, 1.44, C.crest, { n: 30, tile: 2.2 })
    for (let i = 0; i < 5; i++) { // five-petal blossom, the usual shape of a Korean school badge
      const a = (i / 5) * Math.PI * 2, ux = Math.sin(a), uz = -Math.cos(a)
      const at = (l, w) => [x + ux * l - uz * w, z + uz * l + ux * w]
      inlay.poly([at(0.2, 0), at(0.42, 0.24), at(0.8, 0.4), at(1.12, 0.3), at(1.26, 0.1), at(1.16, 0), at(1.26, -0.1), at(1.12, -0.3), at(0.8, -0.4), at(0.42, -0.24)], C.petal, 2.2)
      inlay.poly([at(0.3, 0), at(0.62, 0.07), at(0.95, 0), at(0.62, -0.07)], C.petalTip, 2.2)
    }
    inlay.disc(x, z, 0.3, C.heart, { n: 10 })
  }
  group.add(inlay.build('village-plaza-inlay', { y: VILLAGE_DETAIL_Y.inlay, map: 'paving', surface: 'village-inlay', renderOrder: VILLAGE_PLAZA_INLAY_ORDER }))

  // ── Decals ──
  const decals = createGroundPaint()
  {
    // kerbstones: joints, and the darker face of the kerbs that drop towards the camera
    for (const [edge, face] of [[Z.roadA[0], true], [Z.roadA[1], false], [Z.roadB[0], true], [Z.roadB[1], false]]) {
      const a = face ? edge - kerbW : edge
      for (let x = -9.6; x <= 9.6; x += 1.6) decals.box(x - 0.018, x + 0.018, a, a + kerbW, D.joint)
      if (face) decals.box(-FAR, FAR, edge, edge + 0.1, D.face)
    }
    // tactile paving where the crossings meet the pavement
    for (const [cw, z] of [[crosswalkA, Z.roadA[1] + kerbW + 0.22], [crosswalkA, Z.roadA[0] - kerbW - 0.22], [crosswalkB, Z.roadB[0] - kerbW - 0.22], [crosswalkB, Z.roadB[1] + kerbW + 0.22]]) {
      decals.box(cw.x - cw.half, cw.x + cw.half, z - 0.2, z + 0.2, D.tactile)
      for (let i = 0; i < 8; i++) for (const dz of [-0.1, 0.1]) decals.rect(cw.x - cw.half + 0.1875 + i * 0.375, z + dz, 0.19, 0.1, D.dome)
    }
    const manhole = (x, z, r = 0.36) => {
      decals.disc(x, z, r, D.rim, { n: 14 }); decals.disc(x, z, r - 0.06, D.iron, { n: 14 })
      for (let i = -2; i <= 2; i++) decals.rect(x, z + i * 0.11, (r - 0.1) * 2 * Math.sqrt(1 - (i * 0.11 / r) ** 2), 0.035, D.slot)
    }
    manhole(-2.95, 1.1); manhole(4.6, -6.8); manhole(2.7, Z.roadB[0] + 2.9, 0.42); manhole(-7.2, Z.roadA[1] - 1.4, 0.42)
    const drain = (x, z) => { decals.box(x - 0.36, x + 0.36, z - 0.14, z + 0.14, D.rim); for (let i = 0; i < 6; i++) decals.box(x - 0.29 + i * 0.1, x - 0.23 + i * 0.1, z - 0.1, z + 0.1, D.slot) }
    for (const x of [-8, -0.1, 3.2, 8.2]) drain(x, Z.roadB[0] + 0.26)
    for (const x of [-5.6, 2.4, 5.8]) drain(x, Z.roadA[1] - 0.26)
    // tar seam round the asphalt repairs of road B (villageGround.js road-b-patches)
    for (const [x, dz, w, d] of [[-6.6, 2.8, 1.7, 0.9], [1.4, 0.9, 2.3, 0.8], [5.6, 2.5, 1.3, 1.2]]) { const z = Z.roadB[0] + dz; for (const s of [-1, 1]) { decals.box(x - w / 2 - 0.016, x + w / 2 + 0.016, z + s * d / 2 - 0.016, z + s * d / 2 + 0.016, D.seam); decals.box(x + s * w / 2 - 0.016, x + s * w / 2 + 0.016, z - d / 2, z + d / 2, D.seam) } }
    // cracks in the plaza
    for (const pts of [[[-3.5, -5.2], [-3.1, -5.6], [-3.2, -6.1], [-2.6, -6.5]], [[3.4, -0.6], [3.0, -0.2], [3.3, 0.3]], [[2.9, -6.9], [2.4, -6.5], [2.5, -6.0]]]) for (let i = 1; i < pts.length; i++) decals.line(...pts[i - 1], ...pts[i], 0.045, D.crack)
    // chalk hopscotch beside the walk (사방치기) and a chalk flower across from it
    const cell = 0.42, hx = 1.98, rows = [1, 2, 1, 2, 1, 1]
    rows.forEach((n, j) => {
      const z = 1.72 - j * cell, chalk = [D.chalk, D.chalkPink, D.chalkBlue][j % 3]
      for (let i = 0; i < n; i++) {
        const x = hx + (i - (n - 1) / 2) * cell
        for (const s of [-1, 1]) { decals.box(x - cell / 2, x + cell / 2, z + s * cell / 2 - 0.02, z + s * cell / 2 + 0.02, chalk); decals.box(x + s * cell / 2 - 0.02, x + s * cell / 2 + 0.02, z - cell / 2, z + cell / 2, chalk) }
        decals.box(x - 0.025, x + 0.025, z - 0.1, z + 0.1, chalk)
      }
    })
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; decals.ring(-1.75 + Math.cos(a) * 0.2, 0.75 + Math.sin(a) * 0.2, 0.09, 0.125, i % 2 ? D.chalkPink : D.chalk, { n: 6 }) }
    decals.disc(-1.75, 0.75, 0.09, D.chalkBlue, { n: 8 })
    // dropped worksheets
    for (const [x, z, yaw] of [[1.35, -7.1, 0.4], [-1.5, -6.7, -0.5], [-3.3, -0.2, 0.9], [3.2, -5.0, -0.3], [-4.6, -7.2, 0.2], [2.6, 8.9, 0.5]]) {
      decals.rect(x, z, 0.36, 0.48, D.paper, { yaw })
      const c = Math.cos(yaw), s = Math.sin(yaw)
      for (const dz of [-0.14, -0.04, 0.06, 0.16]) decals.rect(x + dz * s, z + dz * c, 0.26, 0.03, D.ink, { yaw })
    }
  }
  group.add(decals.build('village-ground-decals', { y: VILLAGE_DETAIL_Y.decals, map: 'kerb', surface: 'village-decals', renderOrder: 0.6 }))

  // ── Fallen leaves round the planters and along the kerbs, sprouts in the joints ──
  const scatter = createGroundScatter()
  const leaves = (cx, cz, rx, rz, n, seed) => { for (let i = 0; i < n; i++) { const a = hash(seed + i * 2.1) * Math.PI * 2, r = Math.sqrt(hash(seed + i * 5.7)); scatter.leaf(cx + Math.cos(a) * rx * r, cz + Math.sin(a) * rz * r, 0.9 + hash(seed + i) * 0.7, hash(seed + i * 3.9) * 6.28, LEAVES[i % LEAVES.length], 0.02 + hash(i) * 0.025) } }
  for (const o of obstacles.filter((i) => /planter/.test(i.id))) leaves(o.xUnits - Math.sign(o.xUnits) * 0.5, o.zUnits + 0.95, 0.9, 0.3, 20, o.xUnits * 7)
  leaves(-2.6, z1 - 0.25, 0.7, 0.2, 18, 3); leaves(3.1, z1 - 0.2, 0.6, 0.2, 16, 8); leaves(-2.9, z0 + 0.3, 0.8, 0.22, 16, 14); leaves(2.2, z0 + 0.25, 0.5, 0.2, 12, 21); leaves(-3.9, -7.4, 0.8, 0.3, 8, 33); leaves(4.4, -7.3, 0.6, 0.3, 8, 47)
  for (let i = 0; i < 18; i++) scatter.tuft((hash(i * 2.7) - 0.5) * 2 * halfX, i % 2 ? z1 + 0.02 : z1 - B - 0.02, 0.7 + hash(i) * 0.4, '#3F6E2E', '#6FA348', i)
  for (const [x, z] of [[-3.1, -5.6], [-2.6, -6.5], [3.0, -0.2], [2.4, -6.5]]) scatter.tuft(x, z, 0.9, '#3F6E2E', '#6FA348', x)
  group.add(scatter.build('village-ground-scatter'))
  group.updateMatrixWorld(true)
  for (const m of group.children) m.updateMatrix()
  return group
}
