// Rosari's "where am I" aids on the play screen (2026-12-18, gauntlet wave 1 "hero"): pure builders for
// components/HeroSight.jsx. Her own model, outline and colours are never touched.
//
//  - Ground ring: one flat ring under her feet in cyan-white. No enemy ring uses that colour (lib/waveRoleMarker.js).
//  - See-through body: where a zombie (or a prop) covers her, a flat copy of her shows on top with a white rim.
//    All her rigid parts are merged into ONE geometry; a part index per vertex picks the part's matrix in the shader,
//    so it follows every pose for two draw calls instead of two per part.
import * as THREE from 'three'

export const HERO_CYAN = 0x18d4ff
export const HERO_SIGHT_MAX_PARTS = 48 // 3 vec4 per part = 144 of the 256 vertex uniforms WebGL2 guarantees
export const HERO_RIM = 0.03 // rim width in world units (her black outline is about 0.006)

// ── ring ──
// [radius, colour, alpha] pairs; two entries on the same radius make a hard edge.
const RING_STOPS = [
  [0, HERO_CYAN, 0.2], [0.7, HERO_CYAN, 0.3],
  [0.7, 0xffffff, 1], [0.83, 0xffffff, 1],
  [0.83, HERO_CYAN, 1], [0.96, HERO_CYAN, 1],
  [0.96, 0x07384f, 0.75], [1, 0x07384f, 0.75],
]
const SEGMENTS = 40
export function buildHeroRingGeometry() {
  const position = []; const color = []; const index = []; const c = new THREE.Color()
  RING_STOPS.forEach(([radius, hex, alpha], row) => {
    c.setHex(hex)
    for (let k = 0; k <= SEGMENTS; k += 1) {
      const t = (k / SEGMENTS) * Math.PI * 2
      position.push(Math.sin(t) * radius, 0, Math.cos(t) * radius); color.push(c.r, c.g, c.b, alpha)
      if (row % 2 === 1 && k < SEGMENTS) {
        const b = row * (SEGMENTS + 1) + k; const a = b - (SEGMENTS + 1)
        index.push(a, b, b + 1, a, b + 1, a + 1)
      }
    }
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4))
  geometry.setIndex(index)
  return geometry
}

// ── see-through body ──
// The surfaces that make up her body: visible, opaque, not an outline hull, not a decal, shadow or held light.
export function collectHeroParts(root, out = []) {
  out.length = 0
  const visit = (object) => {
    if (!object.visible) return
    if (object.isMesh && !object.isInstancedMesh && !object.userData.studioRenderOutline && !object.userData.studioTextureDecal && !object.userData.heroSight
      && !object.name.startsWith('Decal_') && object.geometry?.attributes?.position && !Array.isArray(object.material) && !object.material.transparent
      && object.material.side !== THREE.BackSide && out.length < HERO_SIGHT_MAX_PARTS) out.push(object)
    for (const child of object.children) visit(child)
  }
  if (root) visit(root)
  return out
}
const FACE_HEX = 0xffdcc4
export function buildHeroSightGeometry(parts) {
  let vertices = 0; let indices = 0
  for (const { geometry } of parts) { const n = geometry.attributes.position.count; vertices += n; indices += geometry.index ? geometry.index.count : n }
  const position = new Float32Array(vertices * 3); const normal = new Float32Array(vertices * 3); const rim = new Float32Array(vertices * 3)
  const color = new Float32Array(vertices * 3); const part = new Float32Array(vertices); const index = new Uint16Array(indices)
  const c = new THREE.Color(); const size = new THREE.Vector3(); const center = new THREE.Vector3(); const unit = new THREE.Vector3(); const box = new THREE.Box3()
  let v = 0; let w = 0
  parts.forEach((mesh, id) => {
    const { geometry, material } = mesh; const p = geometry.attributes.position; const n = geometry.attributes.normal
    box.setFromBufferAttribute(p); box.getCenter(center); box.getSize(size).multiplyScalar(0.5)
    // Rim offset in world-equal width: undo the scale the part's own nodes add.
    unit.setFromMatrixScale(mesh.matrixWorld)
    // Textured surfaces (face, uniform front) have no flat colour of their own.
    if (material.map) c.setHex(/face/i.test(material.name) ? FACE_HEX : 0xffffff); else c.copy(material.color ?? c.setHex(0xffffff))
    for (let k = 0; k < p.count; k += 1) {
      const o = (v + k) * 3
      position[o] = p.getX(k); position[o + 1] = p.getY(k); position[o + 2] = p.getZ(k)
      if (n) { normal[o] = n.getX(k); normal[o + 1] = n.getY(k); normal[o + 2] = n.getZ(k) } else normal[o + 1] = 1
      for (let axis = 0; axis < 3; axis += 1) {
        const half = size.getComponent(axis)
        rim[o + axis] = half > 1e-5 ? (position[o + axis] - center.getComponent(axis)) / half / Math.max(1e-6, unit.getComponent(axis)) : 0
      }
      color[o] = c.r; color[o + 1] = c.g; color[o + 2] = c.b; part[v + k] = id
    }
    if (geometry.index) for (let k = 0; k < geometry.index.count; k += 1) index[w++] = v + geometry.index.getX(k)
    else for (let k = 0; k < p.count; k += 1) index[w++] = v + k
    v += p.count
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  geometry.setAttribute('aRim', new THREE.BufferAttribute(rim, 3))
  geometry.setAttribute('aColor', new THREE.BufferAttribute(color, 3))
  geometry.setAttribute('aPart', new THREE.BufferAttribute(part, 1))
  geometry.setIndex(new THREE.BufferAttribute(index, 1))
  return geometry
}

// Row-major 3x4 per part, written straight from matrixWorld (no allocation).
export function writeHeroPartRows(rows, parts) {
  for (let i = 0; i < parts.length; i += 1) {
    const e = parts[i].matrixWorld.elements; const o = i * 12
    for (let r = 0; r < 3; r += 1) { rows[o + r * 4] = e[r]; rows[o + r * 4 + 1] = e[r + 4]; rows[o + r * 4 + 2] = e[r + 8]; rows[o + r * 4 + 3] = e[r + 12] }
  }
}

const VERTEX = `
  uniform vec4 uRows[${HERO_SIGHT_MAX_PARTS * 3}];
  uniform float uRim; uniform float uNear;
  attribute vec3 aRim; attribute vec3 aColor; attribute float aPart;
  varying vec3 vTint;
  void main() {
    int i = int(aPart + .5) * 3;
    vec4 local = vec4(position + aRim * uRim, 1.);
    vec3 world = vec3(dot(uRows[i], local), dot(uRows[i + 1], local), dot(uRows[i + 2], local));
    vec3 n = normalize(vec3(dot(uRows[i].xyz, normal), dot(uRows[i + 1].xyz, normal), dot(uRows[i + 2].xyz, normal)));
    vTint = aColor * (.74 + .26 * step(.45, n.y));
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
    // The fill is squeezed into the nearest 1 % of the depth range: in front of the crowd, still sorted against itself.
    gl_Position.z = mix(gl_Position.z, -.99 * gl_Position.w + .01 * gl_Position.z, uNear);
  }
`
const FRAGMENT = `
  uniform vec3 uFlat; uniform float uMix;
  varying vec3 vTint;
  void main() {
    gl_FragColor = vec4(mix(vTint, uFlat, uMix), 1.);
    #include <colorspace_fragment>
  }
`
const HERO_STENCIL = 3 // her visible surfaces write 3 (lib/playerV9Outline.js)

// Both run in the opaque pass AFTER her model (renderOrder 90), only on pixels her model did not win.
export function createHeroSightMaterials(rows) {
  const make = (name, rim, near, flat, mix) => {
    const material = new THREE.ShaderMaterial({
      name, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      uniforms: { uRows: { value: rows }, uRim: { value: rim }, uNear: { value: near }, uFlat: { value: new THREE.Color(flat) }, uMix: { value: mix } },
    })
    material.stencilWrite = true; material.stencilRef = HERO_STENCIL; material.stencilFunc = THREE.NotEqualStencilFunc
    material.stencilFail = material.stencilZFail = material.stencilZPass = THREE.KeepStencilOp
    return material
  }
  // Rim: real depth, "greater" test = only where something stands in front of her.
  const rim = make('hero-sight-rim', HERO_RIM, 0, 0xffffff, 1)
  rim.depthFunc = THREE.GreaterDepth; rim.depthWrite = false
  const fill = make('hero-sight-fill', 0, 1, HERO_CYAN, 0.12)
  return { rim, fill }
}
export function createHeroRingMaterials() {
  const ring = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false })
  ring.name = 'hero-ring'
  // Same ring, faint, over the bodies that cover it (stencil 1 = toon surfaces; never over Rosari).
  const through = ring.clone(); through.name = 'hero-ring-through'; through.opacity = 0.5
  // Blended, yet in the opaque queue: after the crowd and before her copy (91/92), so it never tints her.
  through.transparent = false; through.blending = THREE.CustomBlending
  through.depthFunc = THREE.GreaterDepth
  through.stencilWrite = true; through.stencilRef = 1; through.stencilFunc = THREE.EqualStencilFunc
  through.stencilFail = through.stencilZFail = through.stencilZPass = THREE.KeepStencilOp
  return { ring, through }
}

// Is anybody close enough to cover her on screen? The camera looks from +Z down, so only bodies on the camera side
// (or about level with her) can. Saves the extra triangles whenever she stands free.
export function crowdMayCoverHero(pool, x, z, reach = 1.5) {
  if (!pool) return false
  const max = Math.min(pool.active.length - 1, Number.isInteger(pool.highestActive) ? pool.highestActive : pool.active.length - 1)
  for (let i = 0; i <= max; i += 1) {
    if (pool.active[i] !== 1) continue
    const size = 0.5 + 0.5 * (pool.visualScale[i] || 1)
    const dx = pool.posX[i] - x; const dz = pool.posZ[i] - z
    if (dz > -0.35 && dz < reach * size && dx < 0.8 * size && dx > -0.8 * size) return true
  }
  return false
}
