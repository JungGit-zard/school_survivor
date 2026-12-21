import * as THREE from 'three'
import { holdMatrixWhileHidden } from './hiddenSubtree.js'
import { relativeMatrixInto } from './templateInstanceLayer.js'
import { isSolidOutlineHull } from './toon.js'
import { GAME_CAMERA_BACK, GAME_CAMERA_HEIGHT } from './gameCameraFraming.js'

// Stage 1–5 static prop bake (2026-12-20, AUDIT gap 1).
// Every static prop was a unit-box mesh plus its own outline hull: a desk was 26 draw calls, Stage 4 props 152.
// After the Studio tuning has been applied to the real prop tree (StudioTunedGroup), this module reads that tuned
// tree and writes it into a few merged meshes:
//   - solids: ONE vertex-coloured toon material per run. The tuned colour goes in `color`, the tuned
//     emissive × emissiveIntensity in `bakedEmissive`, so every part keeps its exact Studio result.
//   - hulls: ONE vertex-coloured (rgba) basic material per run. Tuned outline colour and opacity per vertex.
// The real tree stays mounted, only hidden: Studio keeps tuning it, the static planar shadow keeps reading it
// (StagePlanarShadows walks hidden bake sources), and a re-bake picks up every Apply.
//
// Draw order. three sorts opaque objects by (renderOrder, material.id, depth front-to-back, object.id) and
// transparent ones by (renderOrder, depth back-to-front, object.id). Parts are written into the merged buffers
// in exactly that order, and a new run (= draw call) starts only where the sorted list switches to a part with
// different render state. Inside the baked set the pixels come out in the same order as before — that matters
// for the props whose surfaces don't write depth (classroom chairs, the gym ball cart).
//
// Not merged (left rendering as they are): textured or patched materials, instanced/skinned meshes, Studio
// texture decals, lights, anything with its own onBeforeRender. Moving / hit-flashed props are never put
// under a bake root in the first place (StageObjectLayer keeps the cauldron and the staff-room door outside).

export const STATIC_PROP_BAKE_HIDDEN_LAYER = 31
export const STATIC_PROP_BAKE_SOLID_CACHE_KEY = 'static-prop-bake-toon-v1'
export const STATIC_PROP_BAKE_HULL_CACHE_KEY = 'static-prop-bake-hull-v1'
// userData flag on a source group hidden by a bake. StagePlanarShadows still walks into it.
export const STATIC_PROP_BAKE_HIDDEN_FLAG = 'staticPropBakeHidden'

const BASE_ON_BEFORE_COMPILE = THREE.Material.prototype.onBeforeCompile
const BASE_PROGRAM_CACHE_KEY = THREE.Material.prototype.customProgramCacheKey
const BASE_ON_BEFORE_RENDER = THREE.Object3D.prototype.onBeforeRender
// Gameplay camera: (0, HEIGHT, BACK) above the focus, looking at it (Game.jsx). It only translates, so this
// direction is the same every frame.
const GAMEPLAY_FORWARD = new THREE.Vector3(0, -GAME_CAMERA_HEIGHT, -GAME_CAMERA_BACK).normalize()

const TEXTURE_SLOTS = ['map', 'alphaMap', 'lightMap', 'aoMap', 'emissiveMap', 'bumpMap', 'normalMap', 'displacementMap', 'specularMap', 'envMap']

export function isStaticPropOutlineMaterial(material) {
  return material?.side === THREE.BackSide && material?.stencilFunc === THREE.NotEqualStencilFunc
}

function isPlainMaterial(material) {
  if (!material || Array.isArray(material) || material.visible === false) return false
  if (TEXTURE_SLOTS.some((slot) => material[slot])) return false
  if (material.vertexColors || material.wireframe || (material.alphaTest ?? 0) !== 0) return false
  if (material.clippingPlanes?.length) return false
  // 진한 외곽선 헐은 NormalBlending과 같은 식의 CustomBlending을 쓴다(lib/toon.js setOutlineHullOpacity, 규칙 3.9).
  if (material.blending !== THREE.NormalBlending && !(isSolidOutlineHull(material) && material.blending === THREE.CustomBlending)) return false
  return material.onBeforeCompile === BASE_ON_BEFORE_COMPILE && material.customProgramCacheKey === BASE_PROGRAM_CACHE_KEY
}

function isPlainGeometry(geometry, needsNormal) {
  if (!geometry?.isBufferGeometry || !geometry.attributes.position) return false
  if (needsNormal && !geometry.attributes.normal) return false
  if (Object.keys(geometry.morphAttributes ?? {}).length) return false
  // Groups are ignored with a single (non-array) material — three draws the whole range, so does the bake.
  const total = geometry.index ? geometry.index.count : geometry.attributes.position.count
  return geometry.drawRange.start === 0 && geometry.drawRange.count >= total
}

function isPlainMesh(object) {
  return object.isMesh && !object.isInstancedMesh && !object.isSkinnedMesh
    && !object.userData.studioTextureDecal
    && object.onBeforeRender === BASE_ON_BEFORE_RENDER
    && object.layers.mask === 1
}

// 'solid' | 'hull' | null (null = keep rendering it as it is).
export function classifyStaticPropMesh(object) {
  if (!isPlainMesh(object)) return null
  const material = object.material
  if (!isPlainMaterial(material)) return null
  if (material.isMeshToonMaterial && !material.transparent && material.opacity === 1 && isPlainGeometry(object.geometry, true)) return 'solid'
  if (material.isMeshBasicMaterial && isStaticPropOutlineMaterial(material) && isPlainGeometry(object.geometry, false)) return 'hull'
  return null
}

// Everything except the per-part colours has to match for two parts to share one draw call.
function renderStateKey(material, renderOrder) {
  const m = material
  return [
    m.type, renderOrder, m.side, m.transparent, m.blending, m.userData?.outlineHull === true, m.depthWrite, m.depthTest, m.depthFunc, m.colorWrite,
    m.stencilWrite, m.stencilRef, m.stencilFunc, m.stencilFuncMask, m.stencilWriteMask, m.stencilFail, m.stencilZFail, m.stencilZPass,
    m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits, m.toneMapped, m.fog, m.flatShading, m.dithering,
    m.premultipliedAlpha, m.forceSinglePass, m.gradientMap?.uuid ?? '-',
  ].join('|')
}

const _center = new THREE.Vector3()
const _inverse = new THREE.Matrix4()
const _forward = new THREE.Vector3()

function partDepth(part, forward) {
  const geometry = part.mesh.geometry
  if (!geometry.boundingSphere) geometry.computeBoundingSphere()
  _center.copy(geometry.boundingSphere.center).applyMatrix4(part.matrix)
  return _center.dot(forward)
}

// Gameplay camera forward in the bake root's frame. Only depth ORDER matters, and for a camera that keeps its
// rotation the order of points along the forward axis stays the same wherever it follows the player.
export function getBakeForward(root) {
  _forward.copy(GAMEPLAY_FORWARD)
  if (root) {
    root.updateWorldMatrix(true, false)
    _inverse.copy(root.matrixWorld).invert()
    _forward.transformDirection(_inverse)
  }
  return _forward.clone()
}

// Walk the visible source tree. Returns the bakeable parts and, per object, whether everything it renders
// was baked (so the whole subtree can be hidden from the renderer and from matrix updates).
export function collectStaticPropParts(sourceRoot, bakeRoot) {
  const parts = []
  const fullyBaked = new Map()
  const visit = (object) => {
    // Invisible subtrees (burst rings, steam, KayKit templates) may be switched on later, and anything marked
    // noStaticPropBake moves or pulses during play: both stay live, so their parents are never hidden.
    if (!object.visible || object.userData.noStaticPropBake) {
      fullyBaked.set(object, false)
      return false
    }
    let baked = true
    if (object.isMesh || object.isLine || object.isPoints || object.isSprite || object.isLight) {
      const kind = object.isMesh ? classifyStaticPropMesh(object) : null
      if (kind) {
        const matrix = new THREE.Matrix4()
        relativeMatrixInto(matrix, object, bakeRoot)
        parts.push({ kind, mesh: object, material: object.material, matrix, renderOrder: object.renderOrder })
      } else {
        baked = false
      }
    }
    for (const child of object.children) if (!visit(child)) baked = false
    fullyBaked.set(object, baked)
    return baked
  }
  visit(sourceRoot)
  return { parts, fullyBaked }
}

const opaqueOrder = (a, b) => a.renderOrder - b.renderOrder || a.material.id - b.material.id || a.depth - b.depth || a.mesh.id - b.mesh.id
const transparentOrder = (a, b) => a.renderOrder - b.renderOrder || b.depth - a.depth || a.mesh.id - b.mesh.id

// Sorted parts → runs of consecutive parts that share render state (one run = one draw call).
export function planStaticPropRuns(parts, forward) {
  const lists = { solid: [], hull: [] }
  for (const part of parts) {
    part.depth = partDepth(part, forward)
    part.key = renderStateKey(part.material, part.renderOrder)
    lists[part.kind].push(part)
  }
  const runs = []
  for (const kind of ['solid', 'hull']) {
    const opaque = lists[kind].filter((part) => !part.material.transparent).sort(opaqueOrder)
    const transparent = lists[kind].filter((part) => part.material.transparent).sort(transparentOrder)
    for (const sorted of [opaque, transparent]) {
      let run = null
      for (const part of sorted) {
        if (!run || run.key !== part.key) {
          run = { kind, key: part.key, renderOrder: part.renderOrder, template: part.material, parts: [] }
          runs.push(run)
        }
        run.parts.push(part)
      }
    }
  }
  return runs
}

const _v = new THREE.Vector3()
const _n = new THREE.Vector3()
const _normalMatrix = new THREE.Matrix3()
const _emissive = new THREE.Color()

// One merged geometry per run: world-baked positions and normals (winding flipped for mirrored parts, which
// three would have drawn with a flipped front face), tuned colours per vertex.
export function buildStaticPropRunGeometry(run) {
  const solid = run.kind === 'solid'
  let vertexCount = 0
  let indexCount = 0
  for (const { mesh } of run.parts) {
    const geometry = mesh.geometry
    vertexCount += geometry.attributes.position.count
    indexCount += geometry.index ? geometry.index.count : geometry.attributes.position.count
  }
  const position = new Float32Array(vertexCount * 3)
  const normal = solid ? new Float32Array(vertexCount * 3) : null
  const colorSize = solid ? 3 : 4
  const color = new Float32Array(vertexCount * colorSize)
  const emissive = solid ? new Float32Array(vertexCount * 3) : null
  const index = vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount)
  let v = 0
  let w = 0
  for (const { mesh, material, matrix } of run.parts) {
    const geometry = mesh.geometry
    const pos = geometry.attributes.position
    const nor = geometry.attributes.normal
    if (solid) _normalMatrix.getNormalMatrix(matrix)
    const { r, g, b } = material.color
    if (solid) _emissive.copy(material.emissive).multiplyScalar(material.emissiveIntensity)
    for (let k = 0; k < pos.count; k += 1) {
      const o = (v + k) * 3
      _v.fromBufferAttribute(pos, k).applyMatrix4(matrix)
      position[o] = _v.x; position[o + 1] = _v.y; position[o + 2] = _v.z
      if (solid) {
        _n.fromBufferAttribute(nor, k).applyMatrix3(_normalMatrix).normalize()
        normal[o] = _n.x; normal[o + 1] = _n.y; normal[o + 2] = _n.z
        emissive[o] = _emissive.r; emissive[o + 1] = _emissive.g; emissive[o + 2] = _emissive.b
      }
      const c = (v + k) * colorSize
      color[c] = r; color[c + 1] = g; color[c + 2] = b
      if (!solid) color[c + 3] = material.opacity
    }
    const flip = matrix.determinant() < 0
    const source = geometry.index
    const count = source ? source.count : pos.count
    for (let i = 0; i < count; i += 3) {
      const a = source ? source.getX(i) : i
      const b2 = source ? source.getX(i + 1) : i + 1
      const c2 = source ? source.getX(i + 2) : i + 2
      index[w] = v + a
      index[w + 1] = v + (flip ? c2 : b2)
      index[w + 2] = v + (flip ? b2 : c2)
      w += 3
    }
    v += pos.count
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  if (solid) geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(color, colorSize))
  if (solid) geometry.setAttribute('bakedEmissive', new THREE.BufferAttribute(emissive, 3))
  geometry.setIndex(new THREE.BufferAttribute(index, 1))
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function patchBakedSolidShader(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <color_pars_vertex>', '#include <color_pars_vertex>\nattribute vec3 bakedEmissive;\nvarying vec3 vBakedEmissive;')
    .replace('#include <color_vertex>', '#include <color_vertex>\n\tvBakedEmissive = bakedEmissive;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <color_pars_fragment>', '#include <color_pars_fragment>\nvarying vec3 vBakedEmissive;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vBakedEmissive;')
}
const solidCacheKey = () => STATIC_PROP_BAKE_SOLID_CACHE_KEY
const hullCacheKey = () => STATIC_PROP_BAKE_HULL_CACHE_KEY

// The run material copies every render-state field of the part materials (depth, stencil, side, gradient, …);
// only the colour moves to the vertices. A new material per run keeps material ids in run order, so three
// sorts the runs the way the parts were sorted.
export function createStaticPropRunMaterial(run) {
  const material = run.template.clone()
  material.userData = { staticPropBakeMaterial: true }
  // 진한 헐 표시는 남긴다: 제품 캔버스 정렬(lib/productCanvas.js)이 이 표시로 헐을 다른 불투명 물체 뒤에 그린다.
  if (isSolidOutlineHull(run.template)) material.userData.outlineHull = true
  material.name = `static-prop-bake-${run.kind}`
  material.vertexColors = true
  material.color.setRGB(1, 1, 1)
  if (run.kind === 'solid') {
    material.emissive.setRGB(1, 1, 1)
    material.emissiveIntensity = 1
    material.onBeforeCompile = patchBakedSolidShader
    material.customProgramCacheKey = solidCacheKey
  } else {
    material.opacity = 1 // per-vertex alpha carries the tuned outline opacity
    material.customProgramCacheKey = hullCacheKey
  }
  return material
}

const noRaycast = () => null

export function buildStaticPropRunMesh(run, name, index) {
  const mesh = new THREE.Mesh(buildStaticPropRunGeometry(run), createStaticPropRunMaterial(run))
  mesh.name = `${name}-${run.kind}-${index}`
  mesh.renderOrder = run.renderOrder
  mesh.raycast = noRaycast
  mesh.matrixAutoUpdate = false
  mesh.userData.planarShadow = false // the hidden source parts keep casting the static shadow
  mesh.userData.staticPropBaked = true
  mesh.userData.bakedParts = run.parts.length
  return mesh
}

// Cheap fingerprint of everything a bake writes, so a redundant request (a Studio notice that changed
// nothing, a KayKit model finishing its load) does not rebuild or re-upload anything.
export function staticPropBakeSignature(parts) {
  let hash = parts.length
  const mix = (value) => { hash = (Math.imul(hash ^ Math.round(value * 1e5), 2654435761) + 0x9e3779b9) | 0 }
  for (const part of parts) {
    const m = part.material
    mix(part.mesh.id); mix(m.id); mix(part.mesh.geometry.id); mix(part.renderOrder)
    mix(m.color.r); mix(m.color.g); mix(m.color.b); mix(m.opacity)
    if (m.emissive) { mix(m.emissive.r); mix(m.emissive.g); mix(m.emissive.b); mix(m.emissiveIntensity) }
    for (const e of part.matrix.elements) mix(e)
  }
  return hash
}

// Hide the baked sources: merged meshes leave the camera layer; a group whose whole subtree was baked is
// switched off (the renderer skips it) and flagged for the shadow pass. Its world matrices are updated once after every
// hide and again only if something above it moves (holdMatrixWhileHidden), so the static shadow's moved/in-place checks
// see what they saw without the bake, and a stage's prop count costs nothing per frame (A24, 2026-12-22).
export function hideStaticPropSources(sourceRoot, parts, fullyBaked, hidden) {
  for (const { mesh } of parts) {
    hidden.meshes.push(mesh)
    mesh.layers.set(STATIC_PROP_BAKE_HIDDEN_LAYER)
  }
  const visit = (object, parentBaked) => {
    if (!object.visible) return
    const baked = fullyBaked.get(object)
    if (baked && !parentBaked && !object.isMesh && object.visible) {
      object.visible = false
      object.userData[STATIC_PROP_BAKE_HIDDEN_FLAG] = true
      hidden.groups.push(object)
      holdMatrixWhileHidden(object)
      return
    }
    if (baked && parentBaked) return
    for (const child of object.children) visit(child, Boolean(baked))
  }
  visit(sourceRoot, false)
}

export function restoreStaticPropSources(hidden) {
  for (const mesh of hidden.meshes) mesh.layers.set(0)
  for (const group of hidden.groups) {
    group.visible = true
    delete group.userData[STATIC_PROP_BAKE_HIDDEN_FLAG]
  }
  hidden.meshes.length = 0
  hidden.groups.length = 0
}

// Draw calls the renderer would issue for this subtree (frustum aside): visible, on the camera layer.
export function countStaticPropDrawCalls(root, cameraLayers = new THREE.Layers()) {
  let calls = 0
  const visit = (object) => {
    if (!object.visible) return
    if ((object.isMesh || object.isLine || object.isPoints || object.isSprite) && object.layers.test(cameraLayers)) {
      const material = object.material
      const visible = Array.isArray(material) ? material.some((m) => m.visible !== false) : material?.visible !== false
      if (visible && (!object.isInstancedMesh || object.count > 0)) calls += Array.isArray(material) ? Math.max(1, object.geometry.groups.length) : 1
    }
    for (const child of object.children) visit(child)
  }
  visit(root)
  return calls
}
