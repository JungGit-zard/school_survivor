// Rosari's "where am I" aids on the play screen (2026-12-18, gauntlet wave 1 "hero"): pure builders for
// components/HeroSight.jsx. Her own model, outline and colours are never touched. No ring or marker under her: Terry's rule.
// See-through body: where a zombie (or a prop) covers her, a flat copy of her shows on top with a white rim.
// All her rigid parts are merged into ONE geometry; a part index per vertex picks the part's matrix in the shader,
// so it follows every pose for two draw calls instead of two per part.
import * as THREE from 'three'

export const HERO_SIGHT_MAX_PARTS = 48 // 3 vec4 per part = 144 of the 256 vertex uniforms WebGL2 guarantees
export const HERO_RIM = 0.05 // rim width in world units (her black outline is about 0.006)
export const HERO_RIM_EDGE = 0.068 // … and the dark line around the white one, so it also reads on white tiles
const RIM_GROW_PER_SEC = 9 // the rim grows in and out in about 0.1 s instead of popping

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
    world.y = max(world.y, .03); // the rim ends at the floor: no white pad under her shoes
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

// Both run in the opaque pass AFTER her model (renderOrder 90), only on pixels her model did not win: first the body, then
// the rim around it. They mark their pixels as hers, so zombie outlines, health bars and hit sparks stay off her.
export function createHeroSightMaterials(rows) {
  const make = (name, rim, near, flat, mix) => {
    const material = new THREE.ShaderMaterial({
      name, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      uniforms: { uRows: { value: rows }, uRim: { value: rim }, uNear: { value: near }, uFlat: { value: new THREE.Color(flat) }, uMix: { value: mix } },
    })
    material.stencilWrite = true; material.stencilRef = HERO_STENCIL; material.stencilFunc = THREE.NotEqualStencilFunc
    material.stencilFail = material.stencilZFail = THREE.KeepStencilOp; material.stencilZPass = THREE.ReplaceStencilOp
    return material
  }
  // Rim: real depth, "greater" test = only where something stands in front of her (setHeroRim has the crowded case).
  const rim = make('hero-sight-rim', HERO_RIM, 0, 0xffffff, 1); const edge = make('hero-sight-edge', HERO_RIM_EDGE, 0, 0x14101c, 1)
  for (const line of [rim, edge]) { line.depthFunc = THREE.GreaterDepth; line.depthWrite = false }
  const fill = make('hero-sight-fill', 0, 1, 0xffffff, 0) // her own full colours, no tint
  return { rim, edge, fill }
}

// In a crowd (somebody stands close enough to cover her) the line closes around her WHOLE body: half an outline that comes
// and goes with every arm in front of her does not find her. `grow` 0…1 is eased by the caller's clock.
export function setHeroRim(materials, grow) {
  const whole = grow > 0.01
  for (const [material, width] of [[materials.rim, HERO_RIM], [materials.edge, HERO_RIM_EDGE]]) {
    material.depthFunc = whole ? THREE.AlwaysDepth : THREE.GreaterDepth
    material.uniforms.uRim.value = whole ? width * grow : width
  }
}
export function stepHeroRim(grow, crowded, delta) { const step = RIM_GROW_PER_SEC * delta; return crowded ? Math.min(1, grow + step) : Math.max(0, grow - step) }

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
