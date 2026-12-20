import * as THREE from 'three'

// One InstancedMesh per mesh of a hidden, Studio-tuned template model.
//
// Projectile weapons (pencil) used to mount a full model per shot: 8 meshes, a
// StudioTunedGroup pass and 8 draw calls each. Here the model is mounted once, hidden,
// inside its normal StudioTunedGroup, so every Studio root/part/group/material tuning
// lands on the template exactly as before. The pool copies from the template:
//   - geometry and material (the same objects, so tuned colours, emissive, outline
//     colour/opacity and any per-mesh Studio clone are used as they are),
//   - each mesh's transform relative to the template root (so Studio part offsets and
//     the outline-thickness hull scale are kept).
// Each live projectile owns one slot and writes its world matrix; every part's instance
// matrix is objectMatrix × partLocalMatrix, i.e. the same product the scene graph did.

const _zero = new THREE.Matrix4().makeScale(0, 0, 0)
const _scratch = new THREE.Matrix4()
const _local = new THREE.Matrix4()

function collectTemplateMeshes(templateRoot, out, include) {
  out.length = 0
  templateRoot.traverse((object) => {
    if (object !== templateRoot && object.isMesh && !object.isInstancedMesh && (!include || include(object))) out.push(object)
  })
  return out
}

function computeLocalMatrix(mesh, templateRoot, target) {
  target.identity()
  let node = mesh
  while (node && node !== templateRoot) {
    if (node.matrixAutoUpdate) node.updateMatrix()
    target.premultiply(node.matrix)
    node = node.parent
  }
  return target
}

// include(mesh): optional filter — a template mesh it rejects stays out of the pool
// (Tumbler keeps its per-cup wear-tinted body as a normal mesh).
export function createTemplateInstancePool({ name = 'template-instance-pool', capacity = 64, include = null } = {}) {
  const root = new THREE.Group()
  root.name = name
  const pool = {
    root,
    parts: [],
    capacity,
    count: 0,
    used: new Uint8Array(capacity),
    slotMatrices: new Float32Array(capacity * 16),
    liveCount: 0,
  }
  const sources = []
  let templateRootRef = null

  function buildParts() {
    pool.parts.forEach((part) => {
      root.remove(part.mesh)
      part.mesh.dispose()
    })
    pool.parts = sources.map((source) => {
      const mesh = new THREE.InstancedMesh(source.geometry, source.material, pool.capacity)
      mesh.name = `${name}:${source.name || 'part'}`
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      mesh.matrixAutoUpdate = false
      mesh.renderOrder = source.renderOrder
      mesh.visible = source.visible
      mesh.count = pool.count
      for (let slot = 0; slot < pool.capacity; slot += 1) mesh.setMatrixAt(slot, _zero)
      root.add(mesh)
      return { source, mesh, local: new THREE.Matrix4() }
    })
  }

  function writePartSlot(part, slot) {
    if (!pool.used[slot]) {
      part.mesh.setMatrixAt(slot, _zero)
      return
    }
    _scratch.fromArray(pool.slotMatrices, slot * 16).multiply(part.local)
    part.mesh.setMatrixAt(slot, _scratch)
  }

  function rewriteAllSlots() {
    pool.parts.forEach((part) => {
      for (let slot = 0; slot < pool.count; slot += 1) writePartSlot(part, slot)
      part.mesh.count = pool.count
      part.mesh.instanceMatrix.needsUpdate = true
    })
  }

  function grow() {
    const nextCapacity = pool.capacity * 2
    const used = new Uint8Array(nextCapacity)
    used.set(pool.used)
    const slotMatrices = new Float32Array(nextCapacity * 16)
    slotMatrices.set(pool.slotMatrices)
    pool.capacity = nextCapacity
    pool.used = used
    pool.slotMatrices = slotMatrices
    buildParts()
    if (templateRootRef) pool.parts.forEach((part) => part.local.copy(computeLocalMatrix(part.source, templateRootRef, _local)))
    rewriteAllSlots()
  }

  // Call once per render frame (and after the template mounts). Cheap: one traverse
  // of the template and one matrix walk per mesh. Rewrites every live slot only when
  // the Studio result on the template actually changed.
  pool.syncTemplate = (templateRoot) => {
    if (!templateRoot || typeof templateRoot.traverse !== 'function') return
    const previous = sources.slice()
    collectTemplateMeshes(templateRoot, sources, include)
    templateRootRef = templateRoot
    const structureChanged = previous.length !== sources.length
      || previous.some((source, index) => source !== sources[index])
    if (structureChanged) buildParts()
    let transformChanged = structureChanged
    pool.parts.forEach((part) => {
      const { source, mesh } = part
      if (mesh.material !== source.material) mesh.material = source.material
      if (mesh.geometry !== source.geometry) mesh.geometry = source.geometry
      mesh.renderOrder = source.renderOrder
      mesh.visible = source.visible
      computeLocalMatrix(source, templateRoot, _local)
      if (!part.local.equals(_local)) {
        part.local.copy(_local)
        transformChanged = true
      }
    })
    if (transformChanged) rewriteAllSlots()
  }

  pool.allocate = () => {
    let slot = pool.used.indexOf(0)
    if (slot < 0) {
      slot = pool.capacity
      grow()
    }
    pool.used[slot] = 1
    pool.liveCount += 1
    if (slot + 1 > pool.count) {
      pool.count = slot + 1
      pool.parts.forEach((part) => { part.mesh.count = pool.count })
    }
    return slot
  }

  pool.release = (slot) => {
    if (slot < 0 || slot >= pool.capacity || !pool.used[slot]) return
    pool.used[slot] = 0
    pool.liveCount -= 1
    pool.parts.forEach((part) => {
      part.mesh.setMatrixAt(slot, _zero)
      part.mesh.instanceMatrix.needsUpdate = true
    })
    while (pool.count > 0 && !pool.used[pool.count - 1]) pool.count -= 1
    pool.parts.forEach((part) => { part.mesh.count = pool.count })
  }

  // objectMatrix: the projectile's world transform (what its old <group> carried).
  pool.writeSlot = (slot, objectMatrix) => {
    if (slot < 0 || slot >= pool.capacity || !pool.used[slot]) return
    objectMatrix.toArray(pool.slotMatrices, slot * 16)
    pool.parts.forEach((part) => {
      writePartSlot(part, slot)
      part.mesh.instanceMatrix.needsUpdate = true
    })
  }

  pool.dispose = () => {
    pool.parts.forEach((part) => {
      root.remove(part.mesh)
      part.mesh.dispose()
    })
    pool.parts = []
    sources.length = 0
    templateRootRef = null
  }

  return pool
}
