// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import {
  PLANAR_SHADOW_MATRIX, SHADOW_FLOOR_Y, SHADOW_KX, SHADOW_KZ, SHADOW_STENCIL_BIT, STAGE_SHADOW_TINTS, STATIC_SHADOW_RENDER_ORDER,
  createBoxShadowGeometry, createCharacterShadowMesh, createPlanarShadowMaterial, registerPlanarShadowCaster, setPlanarShadowStage, writeCasterShadows, writeCharacterShadow,
} from './planarShadow.js'
import { bakeStaticShadows, clipConvex, convexHull, isStaticShadowCaster, polygonArea, trackStaticShadowSources } from './planarShadowBake.js'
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

  it('the contact blob shares the matrices and count of its shadow mesh and is freed with it', () => {
    const mesh = createCharacterShadowMesh(3); const contact = mesh.children[0]
    mesh.count = 2
    expect(contact.count).toBe(2); expect(contact.instanceMatrix).toBe(mesh.instanceMatrix)
    expect(contact.renderOrder).toBeLessThan(STATIC_SHADOW_RENDER_ORDER); expect(STATIC_SHADOW_RENDER_ORDER).toBeLessThan(mesh.renderOrder)
    const freed = vi.fn(); contact.geometry.addEventListener('dispose', freed); contact.material.addEventListener('dispose', freed)
    mesh.geometry.dispose(); expect(freed).toHaveBeenCalledTimes(2)
  })

  it('every stage shade is one shared colour: darker than the floor, never black', () => {
    const a = createPlanarShadowMaterial(); const b = createPlanarShadowMaterial(); expect(a.color).toBe(b.color)
    for (const [stage, tint] of Object.entries(STAGE_SHADOW_TINTS)) { expect(Math.min(...tint), stage).toBeGreaterThan(0.45); expect(Math.max(...tint), stage).toBeLessThan(0.7) }
    setPlanarShadowStage('stage5'); const purple = a.color.getHex(); setPlanarShadowStage('stage3'); expect(b.color.getHex()).not.toBe(purple)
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
    const { geometry, sources } = bakeStaticShadows([box(1, 1, 1), box(4, 0.02, 4)], { contact: false })
    expect(sources).toHaveLength(1)
    // swept area of a unit square along (kx, kz) = 1 + kx + kz
    expect(shadowArea(geometry)).toBeCloseTo(1 + SHADOW_KX + SHADOW_KZ, 3)
    const outline = box(1, 1, 1); outline.name = 'crate-outline'
    expect(isStaticShadowCaster(outline)).toBe(false)
    const hull = box(1, 1, 1); hull.material.side = THREE.BackSide
    expect(isStaticShadowCaster(hull)).toBe(false)
  })

  it('draws a darker contact band under anything that touches the floor, before every long shadow', () => {
    const standing = box(1, 1, 1); const hanging = box(1, 0.5, 1, 4, 2)
    const { geometry, sources } = bakeStaticShadows([hanging, standing])
    const shade = geometry.attributes.color; const index = geometry.index.array
    const tones = [...index].map((i) => shade.getX(i))
    const contacts = tones.filter((t) => t < 1).length
    expect(contacts).toBeGreaterThan(0); expect(tones.slice(0, contacts).every((t) => t < 1)).toBe(true)
    expect(sources.find((s) => s.object === standing).ranges).toHaveLength(2)
    expect(sources.find((s) => s.object === hanging).ranges).toHaveLength(1)
  })

  it('a table lies down as one solid block from the floor up, and its top receives the shade of what stands beside it', () => {
    const slab = box(2, 0.1, 1, 0, 0.75); const post = box(0.1, 1.6, 0.1, -1.2, 0.8)
    const alone = bakeStaticShadows([slab], { contact: false })
    // footprint (2 × 1) swept along the sun to the top height
    expect(shadowArea(alone.geometry)).toBeCloseTo(2 + 0.8 * (SHADOW_KX * 1 + SHADOW_KZ * 2), 2)
    const raised = (baked) => { const p = baked.geometry.attributes.position; const out = []; for (let i = 0; i < p.count; i += 1) if (p.getY(i) > 0.5) out.push([p.getX(i), p.getY(i), p.getZ(i)]); return out }
    expect(raised(alone)).toHaveLength(0)
    const pts = raised(bakeStaticShadows([slab, post]))
    expect(pts.length).toBeGreaterThan(2)
    for (const [x, y, z] of pts) { expect(y).toBeCloseTo(0.806, 3); expect(Math.abs(x)).toBeLessThan(1.001); expect(Math.abs(z)).toBeLessThan(0.501) }
  })

  it('a notice board that hangs without a wall throws its shade from the floor under it, not a detached patch', () => {
    const lowest = (name) => { const group = new THREE.Group(); group.name = name; const inner = new THREE.Group(); group.add(inner); inner.add(box(1.4, 0.9, 0.07, 0, 1.3)); group.updateMatrixWorld(true); const p = bakeStaticShadows([inner.children[0]]).geometry.attributes.position; return Math.min(...Array.from({ length: p.count }, (_, i) => p.getZ(i))) }
    expect(lowest('corridor-lost-found-board')).toBeCloseTo(-0.035, 3); expect(lowest('other')).toBeGreaterThan(0.2)
  })

  it('clips a convex shape by another one', () => {
    expect(Math.abs(polygonArea(clipConvex([[0, 0], [2, 0], [2, 2], [0, 2]], [[1, 1], [3, 1], [3, 3], [1, 3]])))).toBeCloseTo(1)
  })

  it('shade fades only a little with the height that casts it', () => {
    const tall = bakeStaticShadows([box(0.4, 2.4, 0.4)], { contact: false }).geometry.attributes.color
    const tones = Array.from({ length: tall.count }, (_, i) => tall.getX(i)); expect(Math.min(...tones)).toBeCloseTo(1); expect(Math.max(...tones)).toBeCloseTo(1.1)
  })

  it('drops small fringe pieces hugging the edge of a bigger one (scalloped awning)', () => {
    const merged = new THREE.BufferGeometry(); const parts = [new THREE.BoxGeometry(2, 0.1, 1).translate(0, 1, 0), new THREE.BoxGeometry(0.2, 0.12, 0.2).translate(0.9, 0.99, 0.45)]
    const pos = []; for (const p of parts) pos.push(...p.toNonIndexed().attributes.position.array)
    merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    expect(bakeStaticShadows([new THREE.Mesh(merged, new THREE.MeshToonMaterial())]).stats.polygons).toBe(1)
  })

  it('keeps the opening of an arch instead of filling it', () => {
    const shape = new THREE.Shape([[-1, 0], [-0.8, 0], [-0.8, 1.8], [0.8, 1.8], [0.8, 0], [1, 0], [1, 2], [-1, 2]].map(([x, y]) => new THREE.Vector2(x, y)))
    const arch = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false }), new THREE.MeshToonMaterial())
    const filled = box(2, 2, 0.1)
    expect(shadowArea(bakeStaticShadows([arch]).geometry)).toBeLessThan(shadowArea(bakeStaticShadows([filled]).geometry) * 0.65)
  })

  it('baking again with the same cache gives the same shadow, and a re-posed stall is cut up afresh', () => {
    const scene = new THREE.Scene(); const stall = createClassicCart(); scene.add(stall); poseClassicCart(stall, { wear: CLASSIC_CART_WEAR[0], breakSec: -1, cover: 0 }); scene.updateMatrixWorld(true)
    const meshes = []; stall.traverse((o) => { if (isStaticShadowCaster(o)) meshes.push(o) }); const cache = new Map()
    const first = bakeStaticShadows(meshes, { cache }); const again = bakeStaticShadows(meshes, { cache }); const fresh = bakeStaticShadows(meshes)
    expect([...again.geometry.attributes.position.array]).toEqual([...first.geometry.attributes.position.array]); expect([...fresh.geometry.attributes.position.array]).toEqual([...first.geometry.attributes.position.array])
    // one solid shape that starts at the cart body: the middle of the cart's own ground is in shade, not only where the awning lands
    const p = first.geometry.attributes.position; const ix = first.geometry.index.array; let covered = false
    for (let i = 0; i < ix.length; i += 3) { const t = [0, 1, 2].map((j) => [p.getX(ix[i + j]), p.getZ(ix[i + j])]); if (clipConvex([[-0.02, -0.02], [0.02, -0.02], [0.02, 0.02], [-0.02, 0.02]], polygonArea(t) > 0 ? t : t.reverse()).length > 2) covered = true }
    expect(covered).toBe(true)
    poseClassicCart(stall, { wear: CLASSIC_CART_WEAR[0], breakSec: 5, cover: 0 }); scene.updateMatrixWorld(true)
    expect(shadowArea(bakeStaticShadows(meshes, { cache }).geometry)).toBeCloseTo(shadowArea(bakeStaticShadows(meshes).geometry), 5)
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
