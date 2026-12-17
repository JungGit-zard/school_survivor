// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import {
  PLANAR_SHADOW_MATRIX, SHADOW_FLOOR_Y, SHADOW_KX, SHADOW_KZ, SHADOW_STENCIL_BIT,
  createBoxShadowGeometry, createCharacterShadowMesh, createPlanarShadowMaterial, registerPlanarShadowCaster, writeCasterShadows, writeCharacterShadow,
} from './planarShadow.js'
import { bakeStaticShadows, convexHull, isStaticShadowCaster, polygonArea, trackStaticShadowSources } from './planarShadowBake.js'
import { CLASSIC_CART_WEAR, createClassicCart, poseClassicCart } from '../components/expansion/bungeoppangClassicCartModel.js'
import { WALL_PUDDLE_STENCIL_BIT } from './wallPuddleStencil.js'

// 노점 손글씨 판용 캔버스(BungeoppangClassicCart.test.js와 같은 대역).
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(new Proxy({}, {
  get: (_, key) => (key === 'measureText' ? (t) => ({ width: t.length * 30 }) : key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}),
  set: () => true,
}))

const box = (w, h, d, x = 0, y = h / 2, z = 0) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshToonMaterial())
  mesh.position.set(x, y, z); mesh.updateMatrixWorld(true)
  return mesh
}
const shadowArea = (geometry) => {
  const p = geometry.attributes.position; const i = geometry.index; let a = 0
  for (let k = 0; k < i.count; k += 3) a += Math.abs(polygonArea([0, 1, 2].map((j) => [p.getX(i.getX(k + j)), p.getZ(i.getX(k + j))])))
  return a
}

describe('planar shadow', () => {
  it('lays every shadow flat, to the lower right of the screen (+x, +z), at one fixed angle', () => {
    const p = new THREE.Vector3(1, 2, 3).applyMatrix4(PLANAR_SHADOW_MATRIX)
    expect(p.toArray()).toEqual([1 + 2 * SHADOW_KX, SHADOW_FLOOR_Y, 3 + 2 * SHADOW_KZ])
    expect(SHADOW_KX).toBeGreaterThan(0); expect(SHADOW_KZ).toBeGreaterThan(0)
  })

  it('the per-zombie fast path equals projection × translate × yaw × scale', () => {
    const mesh = createCharacterShadowMesh(2)
    writeCharacterShadow(mesh, 1, 3, -4, 0.7, 0.5, 0.8, 0.2)
    const expected = PLANAR_SHADOW_MATRIX.clone().multiply(new THREE.Matrix4().compose(
      new THREE.Vector3(3, 0.2, -4), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.7, 0)), new THREE.Vector3(0.5, 0.8, 0.5)))
    const got = new THREE.Matrix4(); mesh.getMatrixAt(1, got)
    got.elements.forEach((v, i) => expect(v).toBeCloseTo(expected.elements[i], 5))
  })

  it('darkens each floor pixel once with a stencil bit nothing else uses, and never writes depth', () => {
    const m = createPlanarShadowMaterial()
    expect([1, 2, 3, WALL_PUDDLE_STENCIL_BIT].some((bit) => bit & SHADOW_STENCIL_BIT)).toBe(false)
    expect(m).toMatchObject({ stencilWrite: true, stencilRef: SHADOW_STENCIL_BIT, stencilFuncMask: SHADOW_STENCIL_BIT, stencilWriteMask: SHADOW_STENCIL_BIT, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp, depthWrite: false, forceSinglePass: true })
    expect([m.blendSrc, m.blendDst]).toEqual([THREE.DstColorFactor, THREE.ZeroFactor])
  })

  it('a moving caster casts only while it is in the scene and visible, following its own matrix', () => {
    const scene = new THREE.Scene(); const car = new THREE.Group(); car.position.set(5, 1, 0); scene.add(car)
    const meshes = { humanoid: createCharacterShadowMesh(2), box: createCharacterShadowMesh(2, createBoxShadowGeometry()) }
    const casters = new Set(); const release = registerPlanarShadowCaster({ current: car }, { width: 1, height: 1, shape: 'box' }); release()
    casters.add({ ref: { current: car }, shape: 'box', fit: new THREE.Matrix4() }); casters.add({ ref: { current: null }, shape: 'humanoid', fit: new THREE.Matrix4() })
    writeCasterShadows(casters, meshes)
    expect([meshes.box.count, meshes.humanoid.count]).toEqual([1, 0])
    expect(meshes.box.instanceMatrix.array[12]).toBeCloseTo(5 + SHADOW_KX)
    car.visible = false; writeCasterShadows(casters, meshes); expect(meshes.box.count).toBe(0)
    car.visible = true; scene.remove(car); writeCasterShadows(casters, meshes); expect(meshes.box.visible).toBe(false)
  })
})

describe('static shadow bake', () => {
  it('builds a counter-clockwise hull', () => {
    expect(polygonArea(convexHull([[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0.5]]))).toBeCloseTo(1)
  })

  it('projects a box to footprint + sweep, and skips floor decals and outline hulls', () => {
    const { geometry, sources } = bakeStaticShadows([box(1, 1, 1), box(4, 0.02, 4)])
    expect(sources).toHaveLength(1)
    // swept area of a unit square along (kx, kz) = 1 + kx + kz
    expect(shadowArea(geometry)).toBeCloseTo(1 + SHADOW_KX + SHADOW_KZ, 3)
    const outline = box(1, 1, 1); outline.name = 'crate-outline'
    expect(isStaticShadowCaster(outline)).toBe(false)
    const hull = box(1, 1, 1); hull.material.side = THREE.BackSide
    expect(isStaticShadowCaster(hull)).toBe(false)
  })

  it('keeps the opening of an arch instead of filling it', () => {
    const shape = new THREE.Shape([[-1, 0], [-0.8, 0], [-0.8, 1.8], [0.8, 1.8], [0.8, 0], [1, 0], [1, 2], [-1, 2]].map(([x, y]) => new THREE.Vector2(x, y)))
    const arch = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false }), new THREE.MeshToonMaterial())
    const filled = box(2, 2, 0.1)
    expect(shadowArea(bakeStaticShadows([arch]).geometry)).toBeLessThan(shadowArea(bakeStaticShadows([filled]).geometry) * 0.65)
  })

  it('keeps the biggest shapes under the triangle cap', () => {
    const { stats, sources } = bakeStaticShadows([box(0.4, 0.4, 0.4, 5), box(2, 2, 2)], { maxTriangles: 4 })
    expect(stats.triangles).toBe(4); expect(sources[0].object.position.x).toBe(0)
  })

  it('the Stage 3/6 cart still casts while worn or covered, and stops once it has collapsed', () => {
    const pose = (target, breakSec, cover) => poseClassicCart(target, { wear: CLASSIC_CART_WEAR[2], breakSec, cover })
    const scene = new THREE.Scene(); const stall = createClassicCart(); scene.add(stall); pose(stall, -1, 0); scene.updateMatrixWorld(true)
    const meshes = []; stall.traverse((o) => { if (isStaticShadowCaster(o)) meshes.push(o) })
    const baked = bakeStaticShadows(meshes); const refresh = trackStaticShadowSources(baked, scene)
    const full = shadowArea(baked.geometry); expect(full).toBeGreaterThan(0.5)
    pose(stall, -1, 1); scene.updateMatrixWorld(true); refresh(); expect(shadowArea(baked.geometry)).toBeCloseTo(full)
    pose(stall, 5, 0); scene.updateMatrixWorld(true); refresh(); expect(shadowArea(baked.geometry)).toBeLessThan(full * 0.02)
  })

  it('removes the shadow of a prop that moves, hides or leaves the scene, and restores it when it comes back', () => {
    const scene = new THREE.Scene(); const a = box(1, 1, 1); const b = box(1, 1, 1, 4); scene.add(a, b); scene.updateMatrixWorld(true)
    const baked = bakeStaticShadows([a, b]); const refresh = trackStaticShadowSources(baked, scene); const full = shadowArea(baked.geometry)
    expect(refresh()).toBe(0)
    a.position.x = -3; scene.updateMatrixWorld(true); expect(refresh()).toBe(1)
    expect(shadowArea(baked.geometry)).toBeCloseTo(full / 2)
    a.position.x = 0; scene.updateMatrixWorld(true); refresh(); expect(shadowArea(baked.geometry)).toBeCloseTo(full)
    b.visible = false; refresh(); expect(shadowArea(baked.geometry)).toBeCloseTo(full / 2)
    b.visible = true; scene.remove(b); refresh(); expect(shadowArea(baked.geometry)).toBeCloseTo(full / 2)
  })
})
