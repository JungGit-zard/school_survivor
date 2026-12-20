import * as THREE from 'three'
import { getToonGradient } from '../../lib/toon.js'
import { keepShaderOnClone, reseatClonedMaterialColors, VERTEX_COLOUR_EMISSIVE } from './schoolyardProps.js'
import { EXPANSION_STAGE_VISUALS, OUTDOOR_GROUND_TEXTURE_URLS } from '../../lib/expansionVisuals.js'
import { patchPortalGroundGlow } from '../../lib/portalGroundGlow.js'
import { registerStageAssetLoader } from '../../lib/stageAssetLoaders.js'

// Stage 6 「운동장」 textured ground (2026-11-17 v3; field floor 2026-11-21; painted maps 2026-12-05): CC0 ambientCG
// maps (src/assets/textures/schoolyard/PROVENANCE.json). The whole field floor — striped pitch, the surround
// inside the arena and the outfield beyond it — is Grass004 (Terry picked it: 「이걸로 깔아라」); the 4-lane
// athletics track with its concrete kerb, the sand long-jump pit and worn goalmouths and the paved gate walk keep
// their detail maps. Since 2026-12-05 every map is PAINTED (scripts/build_schoolyard_ground_textures.mjs: blurred,
// hard-posterised, median-rounded, low amplitude), not the photo: the photo-real grass blades and pavers made
// Stage 6/7 look like another game next to the painted Stage 1-5 floors (Terry 12-04 「갑자기 너무 달라」). Everything is flat (no colliders) and derived
// from the arena size + goal data, so it follows whatever stage 6 bounds the stage data defines.
// One draw call per mesh, same meshes as before.
// 2026-12-18: the lawn is the Grass004 photo again with its blades visible, cleaned (scripts/paint_schoolyard_grass.py: no
// clouds, no brown, crisp blades) and brighter; the in-shader cloud variation is gone and the mowing stripes are two clear
// greens. Goalmouth mud, tufts and balls live in schoolyardGroundDetail.js.
//
// Detail maps are plain multipliers (mean 0.80, no colour space); the toon material colour sets each such
// surface's average tone. grass.webp is an sRGB colour map: its material colour is only a light tint.
// Colours were checked in the browser against real telegraphs: yellow cue ≥ 20 ΔE and red ≥ 33.5 ΔE on
// every surface a telegraph can hit.
export const SCHOOLYARD_GROUND_COLORS = Object.freeze({
  // Measured 2026-11-17 on the textured surfaces (start-of-windup telegraphs, 0.4 opacity; ΔE76 mean /
  // darkest 10% / lightest 10% of the ground under the circle, white paint excluded):
  //   track yellow 29.3/30.5/27.6  red 35.4/34.5/36.0      sand  yellow 22.3/24.4/20.9  red 34.7/35.1/34.5
  // grass / grassStripe: tints over the lawn map for the light and the dark mowing band.
  grass: '#D2DEC4', grassStripe: '#A9C0A6', track: '#3F86A8', kerb: '#DCD9CF', sand: '#5C6A5E',
  paving: '#C9C2B4', line: '#F7F4EA',
})
// World units per texture repeat.
const TILE = Object.freeze({ grass: 6, track: 2.2, kerb: 1.6, sand: 2.4, paving: 2.6 })
const DETAIL_MEAN = 0.8
// Mean colour of grass.webp in linear light (PROVENANCE.json maps.grass.meanLinear; checked by OutdoorGroundDetail.test.js).
export const GRASS_MEAN_LINEAR = Object.freeze([0.1231, 0.3452, 0.062])
// File addresses live in the stage visual data (lib/expansionVisuals.js), which also lists them in each stage's entryAssets.
const URLS = OUTDOOR_GROUND_TEXTURE_URLS
// Colour (sRGB) maps; the others are grayscale detail multipliers.
const COLOUR_MAPS = new Set(['grass'])
// Heights (top faces) — all below the telegraph decals (y 0.035+).
const Y = Object.freeze({ outfield: -0.03, paving: -0.022, dirt: -0.012, track: -0.004, kerb: -0.0035, turf: -0.004, sand: -0.0025, marks: 0.0015, digits: 0.002 })
// Opaque draw order (2026-11-29, Terry-approved fill fix): the surfaces that sit on top of the grass floor draw
// first, so the depth test rejects the outfield grass hidden under them instead of shading it and painting over
// it. Among themselves they keep the old bottom-to-top order (each one drawn after the one it overlaps), so the
// thin height gaps (sand 1.5 mm over turf) resolve exactly as before. The outfield stays at the default 0.
// Lane numbers are transparent (their own pass after all opaque surfaces) and keep renderOrder 2.
export const SCHOOLYARD_GROUND_RENDER_ORDER = Object.freeze({
  'schoolyard-ground-gate-walk': -6, 'schoolyard-ground-track': -6, 'schoolyard-ground-kerb': -6,
  'schoolyard-ground-turf': -5, 'schoolyard-ground-sand': -4, 'schoolyard-ground-markings': -3,
  'schoolyard-ground-outfield': 0, 'schoolyard-ground-dirt': 0, 'schoolyard-ground-lane-numbers': 2,
})

// ── Shared layout of the track and pitch (also used for claims/tests) ──
export function getSchoolyardTrackLayout({ halfX, halfZ, trackX = null }, goals = []) {
  const k = halfX / 12 // 1 on the original 24-wide board
  const lanes = 4, laneW = 0.54 * k, band = lanes * laneW, kerbW = 0.16 * k
  // Track centre line = the relay lane x from the stage data (layout.trackLanePointsUnits; relay zombies run
  // there), else the gameplay default half-width − 3.
  const R = Number.isFinite(trackX) && trackX > band ? trackX : halfX - 3, Ri = R - band / 2, Ro = R + band / 2
  const zc = Math.max(0.5, halfZ - Ro - 1.0 * k)
  const turfR = Ri - kerbW
  const touchX = turfR - 0.4 * k
  const goalLineZ = goals.length ? Math.min(...goals.map((g) => Math.abs(g.zUnits) - g.halfZUnits)) : zc
  return { k, lanes, laneW, band, kerbW, R, Ri, Ro, zc, turfR, touchX, goalLineZ }
}

// Mowing band of a point (0 = light, 1 = dark) and the average lawn colour there (linear rgb, for paint that fades into it).
export const schoolyardStripe = ({ k, zc, turfR }, z) => Math.floor((z + zc + turfR) / (2 * k)) % 2
export function schoolyardLawnTone(layout, z) {
  const tint = new THREE.Color(schoolyardStripe(layout, z) ? SCHOOLYARD_GROUND_COLORS.grassStripe : SCHOOLYARD_GROUND_COLORS.grass)
  return [tint.r * GRASS_MEAN_LINEAR[0], tint.g * GRASS_MEAN_LINEAR[1], tint.b * GRASS_MEAN_LINEAR[2]]
}

// ── geometry helpers (flat, y-up, world-xz UVs) ──
export function flatGeometry(positions, indices, { y, tile, colors = null }) {
  const n = positions.length / 2, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), nor = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const x = positions[i * 2], z = positions[i * 2 + 1]
    pos.set([x, y, z], i * 3); nor.set([0, 1, 0], i * 3); uv.set([x / tile, -z / tile], i * 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  if (colors) g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(colors), 3))
  g.setIndex(indices)
  g.computeBoundingSphere()
  return g
}
// Ensure upward winding (counter-clockwise seen from +y) for a triangle list.
export function upTris(P, idx) {
  const out = []
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]]
    const cross = (P[b * 2] - P[a * 2]) * (P[c * 2 + 1] - P[a * 2 + 1]) - (P[b * 2 + 1] - P[a * 2 + 1]) * (P[c * 2] - P[a * 2])
    out.push(...(cross < 0 ? [a, b, c] : [a, c, b])) // x right, z down (towards camera): y-up needs cross < 0
  }
  return out
}
// Stadium path samples: param along right straight (z -zc→zc), bottom curve (θ 0→π), left straight, top curve.
function stadiumSamples(zc, curveSegs = 64, straightSegs = 8) {
  const s = []
  for (let i = 0; i < straightSegs; i++) s.push({ kind: 'S', side: 1, z: -zc + (2 * zc * i) / straightSegs })
  for (let i = 0; i < curveSegs; i++) s.push({ kind: 'C', cz: zc, t: (Math.PI * i) / curveSegs })
  for (let i = 0; i < straightSegs; i++) s.push({ kind: 'S', side: -1, z: zc - (2 * zc * i) / straightSegs })
  for (let i = 0; i < curveSegs; i++) s.push({ kind: 'C', cz: -zc, t: Math.PI + (Math.PI * i) / curveSegs })
  return s
}
const at = (smp, r) => (smp.kind === 'S' ? [smp.side * r, smp.z] : [r * Math.cos(smp.t), smp.cz + r * Math.sin(smp.t)])
// Closed ring between radii r1 < r2 (or an open arc between sample indices).
function ringStrip(P, I, zc, r1, r2, samples = stadiumSamples(zc)) {
  const base = P.length / 2, n = samples.length
  for (const smp of samples) { P.push(...at(smp, r1)); P.push(...at(smp, r2)) }
  const tris = []
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = base + i * 2, b = a + 1, c = base + j * 2, d = c + 1
    tris.push(a, b, c, c, b, d)
  }
  I.push(...upTris(P, tris))
}
export function quad(P, I, corners) { // 4 [x,z] corners in order
  const b = P.length / 2
  for (const c of corners) P.push(...c)
  I.push(...upTris(P, [b, b + 1, b + 2, b, b + 2, b + 3]))
}
export function rect(P, I, cx, cz, w, d, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw), hw = w / 2, hd = d / 2
  const pt = (x, z) => [cx + x * c + z * s, cz - x * s + z * c]
  quad(P, I, [pt(-hw, -hd), pt(hw, -hd), pt(hw, hd), pt(-hw, hd)])
}
// Filled stadium (convex): fan around the centre.
function stadiumFill(P, I, zc, r, colorsOut = null, colorAt = null) {
  const samples = stadiumSamples(zc, 64, 12), b = P.length / 2
  P.push(0, 0); if (colorsOut) colorsOut.push(...colorAt(0, 0))
  for (const smp of samples) { const [x, z] = at(smp, r); P.push(x, z); if (colorsOut) colorsOut.push(...colorAt(x, z)) }
  const tris = []
  for (let i = 0; i < samples.length; i++) tris.push(b, b + 1 + i, b + 1 + ((i + 1) % samples.length))
  I.push(...upTris(P, tris))
}
// ── materials (module cache; textures are shared and never disposed, like the cached toon materials) ──
const _loader = new THREE.TextureLoader()
const _textures = new Map(), _materials = new Map(), _ready = new Map()
function detailTexture(name) {
  if (!_textures.has(name)) {
    // _ready: settles when the image has arrived (or failed) — the stage entry loading waits for it (registration below).
    let settle
    _ready.set(name, new Promise((resolve) => { settle = resolve }))
    const t = _loader.load(URLS[name], () => settle(), undefined, () => settle())
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = COLOUR_MAPS.has(name) ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.anisotropy = 4
    t.name = `schoolyard-ground-${name}`
    _textures.set(name, t)
  }
  return _textures.get(name)
}
// Stage entry (2026-12-21, no loading during play): the entry loading (lib/stageEntryRunAssets.js) waits for these exact cached
// textures before the shader warm-up and texture upload, so a slow phone never uploads a ground map mid-run. Which maps a stage
// needs is stage data (entryAssets.textures); the guard test checks every map an environment uses is listed there.
const NAME_BY_URL = new Map(Object.entries(URLS).map(([name, url]) => [url, name]))
registerStageAssetLoader({
  key: 'outdoor-ground-textures',
  urls: Object.values(URLS),
  load: (url) => { const name = NAME_BY_URL.get(url); if (!name) return undefined; detailTexture(name); return _ready.get(name) },
  source: 'components/expansion/schoolyardGround.js',
})
// ── Unlit flat ground (2026-12-20, AUDIT gap 9) ──
// The ground is flat (normal +Y everywhere) under fixed lights, so the lit toon result is one constant shade per stage:
//   toon = (colour × shade + emissive × emissiveIntensity) × map × vertexColour
// with shade = (ambient + Σ directional × toonGradient(N·L)) / π. An unlit MeshBasicMaterial that computes exactly that
// gives the same pixels without the per-pixel light loop, gradient fetch and point-light term. The toon emissive always
// equals the colour (built that way, and Studio's pass copies colour into it), so the glow is colour × emissiveIntensity:
// `color` and `emissiveIntensity` stay real properties and Studio's pass (colour, emissive intensity, clone for custom
// tuning) changes it exactly as it changed the toon one. There is deliberately NO `emissive` property: three r164 writes
// uniforms.emissive for any material that has one, and MeshBasicMaterial has no such uniform (the frame throws).
// The light rig below mirrors Game.jsx (and BusRampageScene.jsx); SchoolyardGround.test.js keeps them in step.
export const EXPANSION_GROUND_LIGHT_RIG = Object.freeze({
  ambient: Object.freeze({ intensity: 0.38, color: 0x6d6780 }),
  key: Object.freeze({ position: Object.freeze([-10, 22, 12]), intensity: 3.2, color: 0xffffff }),
  rim: Object.freeze({ position: Object.freeze([10, 12, -10]), intensity: 0.85, color: 0xffe2b0 }),
})
// getToonGradient() texels (sRGB, NearestFilter); a lit pixel reads the red channel of texel floor((N·L·0.5 + 0.5) × 5).
const TOON_GRADIENT_TEXELS = ['#09070c', '#18131f', '#5c5368', '#beb4cc', '#ffffff']
function toonGradientAt(nDotL) {
  const i = Math.min(TOON_GRADIENT_TEXELS.length - 1, Math.max(0, Math.floor((nDotL * 0.5 + 0.5) * TOON_GRADIENT_TEXELS.length)))
  return new THREE.Color(TOON_GRADIENT_TEXELS[i]).r
}
// Linear-light shade of an upward-facing toon surface on an outdoor stage (what multiplies its colour before the emissive).
export function getExpansionGroundShade(stageId) {
  const a = EXPANSION_STAGE_VISUALS[stageId]?.ambient, R = EXPANSION_GROUND_LIGHT_RIG
  const shade = new THREE.Color(a?.color ?? R.ambient.color).multiplyScalar(a?.intensity ?? R.ambient.intensity)
  const directional = (position, intensity, color) => {
    const [x, y, z] = position
    shade.add(new THREE.Color(color).multiplyScalar(intensity * toonGradientAt(y / Math.hypot(x, y, z))))
  }
  directional(R.key.position, a?.keyIntensity ?? R.key.intensity, a?.keyColor ?? R.key.color)
  directional(R.rim.position, R.rim.intensity, a?.rimColor ?? R.rim.color)
  return shade.multiplyScalar(1 / Math.PI)
}
// Which outdoor stage a ground surface belongs to (its lights): `market-*` Stage 8, `village-*` Stage 7, the rest Stage 6.
export const expansionGroundStageOf = (surface) => (surface.startsWith('market-') ? 'stage8' : surface.startsWith('village-') ? 'stage7' : 'stage6')
const _groundGlow = new THREE.Color()
function patchUnlitGround(shader) {
  const material = this
  shader.uniforms.uGroundShade = { value: material.groundShade }
  shader.uniforms.uGroundGlow = { get value() { return _groundGlow.copy(material.color).multiplyScalar(material.emissiveIntensity) } }
  shader.fragmentShader = `uniform vec3 uGroundShade;\nuniform vec3 uGroundGlow;\n${shader.fragmentShader}`
    .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse * ( uGroundShade + portalGroundGlow() ) + uGroundGlow, opacity );')
  // The escape portal's point light no longer reaches unlit ground: add its toon term to the shade (lib/portalGroundGlow.js).
  patchPortalGroundGlow(shader)
}
const unlitGroundCacheKey = () => 'expansion-ground-unlit-v2'
// Studio isolates materials with clone(), which keeps only the MeshBasicMaterial fields: carry the shade, the emissive
// intensity and the shader patch over.
function keepUnlitGroundOnClone(material) {
  material.clone = function cloneUnlitGround() {
    const copy = THREE.MeshBasicMaterial.prototype.clone.call(this)
    copy.groundShade = this.groundShade
    copy.emissiveIntensity = this.emissiveIntensity
    copy.onBeforeCompile = this.onBeforeCompile
    copy.customProgramCacheKey = this.customProgramCacheKey
    reseatClonedMaterialColors(this, copy)
    return keepUnlitGroundOnClone(copy)
  }
  return material
}
function createUnlitGroundMaterial(color, emissiveIntensity, stageId) {
  const m = new THREE.MeshBasicMaterial({ color })
  m.groundShade = getExpansionGroundShade(stageId)
  m.emissiveIntensity = emissiveIntensity
  m.userData.expansionGroundUnlit = stageId
  m.onBeforeCompile = patchUnlitGround
  m.customProgramCacheKey = unlitGroundCacheKey
  return keepUnlitGroundOnClone(m)
}

// `lit: true` keeps the toon material, for ground pieces that are not flat (the scatter's tufts, flowers and balls).
export function getSchoolyardGroundMaterial(surface, { map = surface, vertexColors = false, color = SCHOOLYARD_GROUND_COLORS[surface], lit = false } = {}) {
  const key = `${surface}|${map}|${vertexColors}|${color}|${lit ? 'lit' : 'unlit'}`
  if (!_materials.has(key)) {
    // Detail maps: colour / mean so the textured average equals the chosen tone. Colour maps: plain tint.
    const c = new THREE.Color(color).multiplyScalar(map && !COLOUR_MAPS.has(map) ? 1 / DETAIL_MEAN : 1)
    if (!lit) {
      const m = createUnlitGroundMaterial(c, 0.04, expansionGroundStageOf(surface))
      if (map) m.map = detailTexture(map)
      m.vertexColors = vertexColors
      m.name = `schoolyard-ground-${surface}`
      m.stencilWrite = false // never writes the outline stencil (see the lit branch)
      _materials.set(key, m)
      return m
    }
    const m = new THREE.MeshToonMaterial({ color: c, gradientMap: getToonGradient(), emissive: c.clone(), emissiveIntensity: 0.04 })
    if (map) { m.map = detailTexture(map); m.emissiveMap = m.map }
    m.vertexColors = vertexColors
    // The glow ignores vertex colours, so on a white base it laid an even white haze over every dark tone (2026-12-18: mud,
    // iron and bricks looked chalky). Same patch as the prop material, and it survives Studio's clone().
    if (vertexColors) {
      m.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', VERTEX_COLOUR_EMISSIVE) }
      m.customProgramCacheKey = () => 'schoolyard-ground-vertex-colour-v1'
      keepShaderOnClone(m)
    }
    m.name = `schoolyard-ground-${surface}`
    // The ground never writes the outline stencil (2026-12-04). Every zombie, prop and bus outline hull is
    // drawn only where stencil != 1, so a stencil-writing floor hid all of them over the Stage 6/7 ground
    // (Terry 12-04 "스테이지6,7 좀비 테두리가 없어"). Stage 1-5 floors (Floor.jsx) write no stencil either.
    m.stencilWrite = false
    _materials.set(key, m)
  }
  return _materials.get(key)
}

// Lane numbers 1..lanes as one small canvas atlas (generated, not downloaded). Null without a 2D canvas.
let _digits = null
function digitAtlas(lanes) {
  if (_digits !== null) return _digits
  _digits = false
  if (typeof document === 'undefined') return _digits
  const canvas = document.createElement('canvas'); canvas.width = 64 * lanes; canvas.height = 64
  const ctx = canvas.getContext?.('2d')
  if (!ctx || typeof ctx.fillText !== 'function') return _digits
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 52px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  for (let i = 0; i < lanes; i++) ctx.fillText(String(i + 1), 32 + i * 64, 34)
  const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  _digits = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, color: SCHOOLYARD_GROUND_COLORS.line })
  _digits.name = 'schoolyard-lane-numbers'
  return _digits
}

// ── builder ──
export function createSchoolyardGround({ halfX, halfZ, goals = [], trackX = null }) {
  const L = getSchoolyardTrackLayout({ halfX, halfZ, trackX }, goals)
  const { k, lanes, laneW, kerbW, Ri, Ro, zc, turfR, touchX, goalLineZ } = L
  const group = new THREE.Group(); group.name = 'schoolyard-textured-ground'
  let pieces = 0
  const add = (name, surface, P, I, opts = {}) => {
    const g = flatGeometry(P, I, { y: Y[opts.y ?? surface], tile: TILE[opts.tile ?? surface] ?? 3, colors: opts.colors ?? null })
    const mesh = new THREE.Mesh(g, opts.material ?? getSchoolyardGroundMaterial(surface, opts.matOpts))
    mesh.name = name; mesh.userData.schoolyardOwnedGeometry = true; mesh.matrixAutoUpdate = false
    mesh.renderOrder = SCHOOLYARD_GROUND_RENDER_ORDER[name] ?? 0
    group.add(mesh); pieces += I.length / 6
    return mesh
  }

  // Outfield grass (big, beyond anything the camera can frame) and the paved gate walk.
  { const P = [], I = []; rect(P, I, 0, 0, halfX * 2 + 80, halfZ * 2 + 80); add('schoolyard-ground-outfield', 'grass', P, I, { y: 'outfield' }) }
  { const P = [], I = []; rect(P, I, 0, halfZ + 4.2, 3.4, 8); add('schoolyard-ground-gate-walk', 'paving', P, I) }
  // Surround (the whole playable rectangle; track, turf and sand sit on top): the same Grass004 floor as the
  // outfield (world-space UVs, so no seam at the arena edge). Not drawn since 2026-11-29: it is the outfield's
  // material over the outfield's own grass (same world UVs, same flat normal), so the outfield underneath shows
  // the identical pixels and the second full-screen grass layer was pure overdraw. The mesh stays as group
  // child 2 so Graphics Studio numeric part paths for the later ground children keep resolving.
  { const P = [], I = []; rect(P, I, 0, 0, halfX * 2, halfZ * 2); add('schoolyard-ground-dirt', 'grass', P, I, { y: 'dirt' }).visible = false }
  // Track surface and the concrete kerb against the infield.
  { const P = [], I = []; ringStrip(P, I, zc, Ri, Ro); add('schoolyard-ground-track', 'track', P, I) }
  { const P = [], I = []; ringStrip(P, I, zc, turfR, Ri); add('schoolyard-ground-kerb', 'kerb', P, I) }
  // Grass004 pitch infield with mowing stripes (vertex tint bands across the pitch).
  {
    const P = [], I = [], colors = []
    const stripe = 2 * k, tintA = new THREE.Color(SCHOOLYARD_GROUND_COLORS.grass), tintB = new THREE.Color(SCHOOLYARD_GROUND_COLORS.grassStripe)
    const ratio = [tintB.r / tintA.r, tintB.g / tintA.g, tintB.b / tintA.b]
    // Band polygons (stadium ∩ [z0, z1]), coloured per band: exact edges, no interpolation across stripes.
    const zMax = zc + turfR, halfW = (z) => (Math.abs(z) <= zc ? turfR : Math.sqrt(Math.max(0, turfR * turfR - (Math.abs(z) - zc) ** 2)))
    const n = Math.ceil((2 * zMax) / stripe)
    for (let b = 0; b < n; b++) {
      const z0 = -zMax + b * stripe, z1 = Math.min(zMax, z0 + stripe), tint = b % 2 ? ratio : [1, 1, 1]
      const steps = 6, left = [], right = []
      for (let s = 0; s <= steps; s++) { const z = z0 + ((z1 - z0) * s) / steps, w = halfW(z); left.push([-w, z]); right.push([w, z]) }
      const base = P.length / 2
      for (const [x, z] of [...left, ...right.reverse()]) { P.push(x, z); colors.push(...tint) }
      const m = left.length * 2, tris = []
      for (let i = 1; i < m - 1; i++) tris.push(base, base + i, base + i + 1)
      I.push(...upTris(P, tris))
    }
    add('schoolyard-ground-turf', 'grass', P, I, { y: 'turf', colors, matOpts: { vertexColors: true } })
  }
  // Sand: the long-jump pit beside the right straight (the worn goalmouths are in schoolyardGroundDetail.js).
  {
    const P = [], I = []
    const pitX = (Ro + halfX) / 2, pitW = Math.min(1.1 * k, (halfX - Ro) * 0.6), pz0 = 0.09 * halfZ, pz1 = 0.28 * halfZ
    rect(P, I, pitX, (pz0 + pz1) / 2, pitW, pz1 - pz0)
    add('schoolyard-ground-sand', 'sand', P, I)
    L.pit = { x: pitX, w: pitW, z0: pz0, z1: pz1 }
  }
  // White markings: lane lines, finish line, staggered 200 m starts, pitch lines, pit border + runway.
  {
    const P = [], I = [], lw = 0.05 * k
    for (let i = 0; i <= lanes; i++) { const r = Ri + i * laneW; ringStrip(P, I, zc, r - lw / 2, r + lw / 2) }
    const finishZ = zc - 0.25 * k
    rect(P, I, (Ri + Ro) / 2, finishZ, Ro - Ri, 0.1 * k)
    for (let i = 0; i < lanes; i++) { // stagger: lane i starts π(r_i − r_1) further round the bottom bend
      const r = Ri + (i + 0.5) * laneW, r1 = Ri + 0.5 * laneW, th = (Math.PI * (r - r1)) / r
      const tx = -Math.sin(th), tz = Math.cos(th), nx = Math.cos(th), nz = Math.sin(th), cx = r * nx, cz = zc + r * nz, hw = laneW / 2 - lw, ht = 0.05 * k
      quad(P, I, [[cx - nx * hw - tx * ht, cz - nz * hw - tz * ht], [cx + nx * hw - tx * ht, cz + nz * hw - tz * ht], [cx + nx * hw + tx * ht, cz + nz * hw + tz * ht], [cx - nx * hw + tx * ht, cz - nz * hw + tz * ht]])
    }
    // 100 m start line at the far end of the right straight
    rect(P, I, (Ri + Ro) / 2, -zc + 0.25 * k, Ro - Ri, 0.08 * k)
    // pitch
    const pw = 0.08
    for (const side of [-1, 1]) {
      rect(P, I, side * touchX, 0, pw, goalLineZ * 2)
      rect(P, I, 0, side * goalLineZ, touchX * 2 + pw, pw)
    }
    rect(P, I, 0, 0, touchX * 2, pw)
    const cr = Math.min(2.5 * k, touchX * 0.45)
    ringStrip(P, I, 0, cr - pw / 2, cr + pw / 2, Array.from({ length: 48 }, (_, i) => ({ kind: 'C', cz: 0, t: (i / 48) * Math.PI * 2 })))
    rect(P, I, 0, 0, 0.2, 0.2)
    for (const g of goals) {
      const f = g.zUnits < 0 ? 1 : -1, front = g.zUnits + f * g.halfZUnits
      const bw = Math.min(g.halfXUnits * 1.875, touchX - 0.2), bd = 3 * k, gw = g.halfXUnits + 0.2, gd = 1.1 * k
      rect(P, I, g.xUnits, front + f * bd, bw * 2, pw)
      for (const s of [-1, 1]) rect(P, I, g.xUnits + s * bw, front + f * bd / 2, pw, bd)
      rect(P, I, g.xUnits, front + f * gd, gw * 2, pw)
      for (const s of [-1, 1]) rect(P, I, g.xUnits + s * gw, front + f * gd / 2, pw, gd)
      rect(P, I, g.xUnits, front + f * 2.2 * k, 0.18, 0.18)
    }
    const { x, w, z0, z1 } = L.pit
    for (const s of [-1, 1]) rect(P, I, x + s * w / 2, (z0 + z1) / 2, 0.06, z1 - z0)
    rect(P, I, x, z1, w, 0.06); rect(P, I, x, z0 - 0.45 * k, w, 0.16 * k)
    for (const s of [-1, 1]) rect(P, I, x + s * w / 2, z0 - 0.3 * halfZ / 2 - 0.45 * k, 0.05, 0.3 * halfZ)
    add('schoolyard-ground-markings', 'line', P, I, { y: 'marks', matOpts: { map: null } })
  }
  // Lane numbers just past the finish line.
  const digits = digitAtlas(lanes)
  if (digits) {
    const P = [], I = [], uvs = [], size = 0.4 * k, z = zc - 0.25 * k - 0.45 * k
    for (let i = 0; i < lanes; i++) {
      const cx = Ri + (i + 0.5) * laneW, b = P.length / 2
      P.push(cx - size / 2, z - size / 2, cx + size / 2, z - size / 2, cx + size / 2, z + size / 2, cx - size / 2, z + size / 2)
      uvs.push(i / lanes, 1, (i + 1) / lanes, 1, (i + 1) / lanes, 0, i / lanes, 0)
      I.push(...upTris(P, [b, b + 1, b + 2, b, b + 2, b + 3]))
    }
    const mesh = add('schoolyard-ground-lane-numbers', 'line', P, I, { y: 'digits', material: digits })
    mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(uvs), 2))
  }
  group.updateMatrixWorld(true)
  for (const m of group.children) m.updateMatrix()
  group.userData.layout = L
  group.userData.pieces = pieces
  return group
}

export function disposeSchoolyardGround(group) {
  group?.traverse((node) => { if (node.userData.schoolyardOwnedGeometry) node.geometry?.dispose() })
}
