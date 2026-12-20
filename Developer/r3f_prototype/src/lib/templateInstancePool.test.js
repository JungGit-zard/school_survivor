import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createTemplateInstancePool } from './templateInstancePool.js'
import { applyStudioTuning } from '../components/StudioTunedGroup.jsx'
import { getPencilModelAssets, PENCIL_MODEL_SCALE } from '../components/Weapons/Pencil.jsx'
import { inflateScale } from './toon.js'

// Builds the same tree PencilModel's JSX makes (StudioTunedGroup root > rotated, scaled group > 8 meshes).
function buildPencilTemplate() {
  const { pencilOutlineMat, woodMat, graphiteMat, bodyMat, bandMat, eraserMat, bodyGeo, tipGeo, leadGeo, bandGeo, eraserGeo } = getPencilModelAssets()
  const container = new THREE.Group()
  const studioRoot = new THREE.Group()
  const inner = new THREE.Group()
  inner.rotation.set(Math.PI / 2, 0, 0)
  inner.scale.setScalar(PENCIL_MODEL_SCALE)
  const add = (geometry, material, position = [0, 0, 0], scale = [1, 1, 1]) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(...position)
    mesh.scale.set(...scale)
    inner.add(mesh)
  }
  add(bodyGeo, pencilOutlineMat, [0, 0, 0], inflateScale([1.55, 1.55, 1.14]))
  add(tipGeo, pencilOutlineMat, [0, 0.40, 0], inflateScale([1.55, 1.42, 1.55]))
  add(eraserGeo, pencilOutlineMat, [0, -0.43, 0], inflateScale([1.52, 1.40, 1.52]))
  add(bodyGeo, bodyMat)
  add(tipGeo, woodMat, [0, 0.40, 0])
  add(leadGeo, graphiteMat, [0, 0.56, 0])
  add(bandGeo, bandMat, [0, -0.33, 0])
  add(eraserGeo, eraserMat, [0, -0.43, 0])
  studioRoot.add(inner)
  container.add(studioRoot)
  return { container, studioRoot }
}

function templateMeshes(container) {
  const meshes = []
  container.traverse((object) => { if (object.isMesh) meshes.push(object) })
  return meshes
}

// The world matrix each part had when every pencil mounted its own <group position rotation>.
function sceneGraphMatrices(container, objectMatrix) {
  const holder = new THREE.Group()
  holder.matrixAutoUpdate = false
  holder.matrix.copy(objectMatrix)
  const parent = container.parent
  holder.add(container)
  holder.updateMatrixWorld(true)
  const out = templateMeshes(container).map((mesh) => mesh.matrixWorld.clone())
  holder.remove(container)
  if (parent) parent.add(container)
  return out
}

function expectSlotMatches(pool, container, slot, objectMatrix) {
  const expected = sceneGraphMatrices(container, objectMatrix)
  const actual = new THREE.Matrix4()
  pool.parts.forEach((part, index) => {
    part.mesh.getMatrixAt(slot, actual)
    actual.elements.forEach((value, i) => expect(value).toBeCloseTo(expected[index].elements[i], 6))
  })
}

const pencilMatrix = (x, z, yaw) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0.22, z)

describe('template instance pool (pooled pencils)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('draws any number of pencils with one InstancedMesh per part, matching the old per-pencil scene graph', () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillRect() {} }) }) })
    const { container } = buildPencilTemplate()
    const pool = createTemplateInstancePool({ capacity: 4 })
    pool.syncTemplate(container)

    // 8 parts = 8 draw calls, whatever the pencil count.
    expect(pool.parts).toHaveLength(8)
    expect(pool.root.children).toHaveLength(8)
    const sources = templateMeshes(container)
    pool.parts.forEach((part, index) => {
      expect(part.mesh.isInstancedMesh).toBe(true)
      expect(part.mesh.geometry).toBe(sources[index].geometry)
      expect(part.mesh.material).toBe(sources[index].material)
    })

    const matrices = [pencilMatrix(1, 2, 0.3), pencilMatrix(-3, 0.5, -2.1), pencilMatrix(0, -4, Math.PI)]
    const slots = matrices.map((matrix) => {
      const slot = pool.allocate()
      pool.writeSlot(slot, matrix)
      return slot
    })
    slots.forEach((slot, index) => expectSlotMatches(pool, container, slot, matrices[index]))
    pool.parts.forEach((part) => expect(part.mesh.count).toBe(3))

    // Growing past capacity keeps the live pencils where they were.
    const extra = [pencilMatrix(5, 5, 1), pencilMatrix(6, 6, 2)]
    extra.forEach((matrix) => pool.writeSlot(pool.allocate(), matrix))
    expect(pool.capacity).toBe(8)
    expect(pool.root.children).toHaveLength(8)
    slots.forEach((slot, index) => expectSlotMatches(pool, container, slot, matrices[index]))
    expect(pool.liveCount).toBe(5)

    // Releasing hides the slot and trims the drawn count.
    pool.release(4)
    pool.release(3)
    expect(pool.liveCount).toBe(3)
    pool.parts.forEach((part) => expect(part.mesh.count).toBe(3))
    pool.release(slots[1])
    pool.parts.forEach((part) => expect(part.mesh.count).toBe(3))
    const hidden = new THREE.Matrix4()
    pool.parts[0].mesh.getMatrixAt(slots[1], hidden)
    expect(hidden.determinant()).toBe(0)
    pool.dispose()
  })

  it('follows Studio tuning applied to the hidden template: tuned material clones and outline scale reach every live pencil', () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillRect() {} }) }) })
    const { container, studioRoot } = buildPencilTemplate()
    const pool = createTemplateInstancePool({ capacity: 8 })
    pool.syncTemplate(container)
    const matrix = pencilMatrix(2, -1, 0.8)
    const slot = pool.allocate()
    pool.writeSlot(slot, matrix)

    studioRoot.position.set(0.1, 0.05, -0.2)
    studioRoot.scale.setScalar(1.3)
    applyStudioTuning(studioRoot, { color: '#3366ff', colorStrength: 0.4, outlineThickness: 2 })
    pool.syncTemplate(container)

    const sources = templateMeshes(container)
    pool.parts.forEach((part, index) => expect(part.mesh.material).toBe(sources[index].material))
    // Custom colour tuning gives each template mesh its own clone; the pool draws that clone.
    expect(pool.parts[3].mesh.material).not.toBe(getPencilModelAssets().bodyMat)
    expectSlotMatches(pool, container, slot, matrix)
    pool.dispose()
  })

  it('leaves out template meshes the include filter rejects (Tumbler keeps its tinted body)', () => {
    const template = new THREE.Group()
    const geometry = new THREE.BoxGeometry(1, 1, 1)
    const material = new THREE.MeshBasicMaterial()
    const outline = new THREE.Mesh(geometry, material)
    const body = new THREE.Mesh(geometry, material)
    const cap = new THREE.Mesh(geometry, material)
    cap.position.set(0, 0.34, 0)
    template.add(outline, body, cap)
    const pool = createTemplateInstancePool({ name: 'filtered', capacity: 3, include: (mesh) => mesh !== body })
    pool.syncTemplate(template)

    expect(pool.parts.map((part) => part.source)).toEqual([outline, cap])
    expect(pool.root.children).toHaveLength(2)
    const slot = pool.allocate()
    pool.writeSlot(slot, new THREE.Matrix4().makeTranslation(2, 0, 0))
    const m = new THREE.Matrix4()
    pool.parts[1].mesh.getMatrixAt(slot, m)
    const p = new THREE.Vector3().setFromMatrixPosition(m)
    expect(p.x).toBeCloseTo(2, 5)
    expect(p.y).toBeCloseTo(0.34, 5)
    expect(p.z).toBeCloseTo(0, 5)
  })
})
