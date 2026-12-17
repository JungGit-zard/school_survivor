import * as THREE from 'three'
import { SHADOW_FLOOR_Y, SHADOW_KX, SHADOW_KZ, SHADOW_TINT, linearTint } from './planarShadow.js'

// 멈춰 있는 소품 그림자: 실제 형상을 덩어리(이어진 조각)마다 바닥에 눌러 볼록 윤곽으로 바꾸고 스테이지마다 메시 한 장으로 굽는다.
const MIN_TOP_Y = 0.09 // 이보다 낮은 것은 바닥 그림·데칼
const MIN_HEIGHT = 0.1
const MAX_CAST_Y = 3.4 // 건물·전신주 그림자가 화면을 덮지 않게 높이를 자른다
const MIN_AREA = 0.02
const MAX_HULL_POINTS = 9
const CONCAVE_RATIO = 1.55
const MAX_CONCAVE_TRIANGLES = 240
const MAX_INSTANCES = 400
export const MAX_STATIC_SHADOW_TRIANGLES = 2600
const SKIP_NAME = /outline|glow|steam|shadow|debris|shots|telegraph|halo|warning|hull|decal|lettering|finish-tape|ground|floor/i

const DIRS = []
for (let x = -1; x <= 1; x += 1) for (let y = -1; y <= 1; y += 1) for (let z = -1; z <= 1; z += 1) if (x || y || z) DIRS.push([x, y, z])

export function isStaticShadowCaster(object) {
  if (!object.isMesh || object.visible === false || SKIP_NAME.test(object.name)) return false
  if (object.userData.studioRenderOutline || object.userData.stagePropOutline || object.userData.isOutline || object.userData.planarShadow === false) return false
  if (object.isInstancedMesh && object.count > MAX_INSTANCES) return false
  const m = Array.isArray(object.material) ? object.material[0] : object.material
  if (!m || m.visible === false || m.side === THREE.BackSide || m.blending === THREE.AdditiveBlending) return false
  return !(m.transparent && m.opacity < 0.5) && !!object.geometry?.attributes?.position
}

// 점을 2D 볼록 윤곽으로(반시계). pts = [[x, z], …]
export function convexHull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (p.length < 3) return p
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list) => {
    const out = []
    for (const q of list) { while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], q) <= 1e-9) out.pop(); out.push(q) }
    out.pop()
    return out
  }
  return half(p).concat(half(p.reverse()))
}

export function polygonArea(poly) {
  let a = 0
  for (let i = 0; i < poly.length; i += 1) { const p = poly[i]; const q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1] }
  return a / 2
}

function simplify(poly) {
  while (poly.length > MAX_HULL_POINTS) {
    let best = 0; let bestArea = Infinity
    for (let i = 0; i < poly.length; i += 1) {
      const area = Math.abs(polygonArea([poly[(i + poly.length - 1) % poly.length], poly[i], poly[(i + 1) % poly.length]]))
      if (area < bestArea) { bestArea = area; best = i }
    }
    poly.splice(best, 1)
  }
  return poly
}

function contains(poly, p) {
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i]; const b = poly[(i + 1) % poly.length]
    if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < -1e-4) return false
  }
  return true
}

// 이어진 조각 나누기(같은 자리 꼭짓점은 한 점으로 본다).
function splitComponents(mesh) {
  const pos = mesh.geometry.attributes.position; const index = mesh.geometry.index
  const n = pos.count; const weld = new Int32Array(n); const seen = new Map(); const points = []
  const v = new THREE.Vector3()
  for (let i = 0; i < n; i += 1) {
    if (mesh.isSkinnedMesh) mesh.getVertexPosition(i, v); else v.fromBufferAttribute(pos, i)
    const key = `${Math.round(v.x * 2000)},${Math.round(v.y * 2000)},${Math.round(v.z * 2000)}`
    let id = seen.get(key)
    if (id === undefined) { id = points.length; seen.set(key, id); points.push([v.x, v.y, v.z]) }
    weld[i] = id
  }
  const parent = points.map((_, i) => i)
  const find = (i) => { let r = i; while (parent[r] !== r) r = parent[r]; while (parent[i] !== r) { const next = parent[i]; parent[i] = r; i = next } return r }
  const range = mesh.geometry.drawRange; const total = index ? index.count : n
  const start = range.start; const end = Math.min(total, range.start + range.count)
  const tris = []
  for (let i = start; i + 2 < end; i += 3) {
    const a = weld[index ? index.getX(i) : i]; const b = weld[index ? index.getX(i + 1) : i + 1]; const c = weld[index ? index.getX(i + 2) : i + 2]
    if (a === b || b === c || a === c) continue
    tris.push([a, b, c]); parent[find(a)] = find(b); parent[find(b)] = find(c)
  }
  const groups = new Map()
  for (const t of tris) { const r = find(t[0]); let g = groups.get(r); if (!g) groups.set(r, g = { tris: [], ids: new Set() }); g.tris.push(t); g.ids.add(t[0]); g.ids.add(t[1]); g.ids.add(t[2]) }
  return [...groups.values()].map((g) => {
    const all = [...g.ids].map((id) => points[id])
    let support = all
    if (all.length > DIRS.length) {
      support = [...new Set(DIRS.map((d) => { let best = all[0]; let bd = -Infinity; for (const p of all) { const k = p[0] * d[0] + p[1] * d[1] + p[2] * d[2]; if (k > bd) { bd = k; best = p } } return best }))]
    }
    return { support, tris: g.tris.length <= MAX_CONCAVE_TRIANGLES ? g.tris.map((t) => t.map((id) => points[id])) : null }
  })
}

const worldPoint = new THREE.Vector3()
function project(p, world) {
  worldPoint.set(p[0], p[1], p[2]).applyMatrix4(world)
  const y = Math.min(MAX_CAST_Y, Math.max(0, worldPoint.y))
  return [worldPoint.x + SHADOW_KX * y, worldPoint.z + SHADOW_KZ * y]
}

function componentPolygons(component, world, out) {
  let low = Infinity; let high = -Infinity
  for (const p of component.support) { worldPoint.set(p[0], p[1], p[2]).applyMatrix4(world); low = Math.min(low, worldPoint.y); high = Math.max(high, worldPoint.y) }
  if (high < MIN_TOP_Y || high - low < MIN_HEIGHT && high < 0.4) return
  const hull = simplify(convexHull(component.support.map((p) => project(p, world))))
  const area = Math.abs(polygonArea(hull))
  if (hull.length < 3 || area < MIN_AREA) return
  if (component.tris && component.tris.length > 12) {
    // 아치·울타리처럼 속이 빈 덩어리는 볼록 윤곽이 구멍을 메운다 → 한쪽을 보는 실제 삼각형만 그대로 쓴다.
    let plus = 0; let minus = 0
    const flat = component.tris.map((t) => { const poly = t.map((p) => project(p, world)); const a = polygonArea(poly); if (a > 0) plus += a; else minus -= a; return { poly, a } })
    const side = plus >= minus ? 1 : -1
    if (area > Math.max(plus, minus) * CONCAVE_RATIO) {
      for (const f of flat) if (f.a * side > 0.0008) out.push({ pts: f.poly, area: Math.abs(f.a), convex: false })
      return
    }
  }
  out.push({ pts: hull, area, convex: true })
}

// meshes → { geometry, sources, stats }. sources[i] = { object, start, count }는 움직이거나 사라질 때 통째로 지울 인덱스 구간.
export function bakeStaticShadows(meshes, { maxTriangles = MAX_STATIC_SHADOW_TRIANGLES, bounds = null } = {}) {
  const cache = new Map(); const perSource = []
  const world = new THREE.Matrix4()
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false)
    let parts = mesh.isSkinnedMesh ? null : cache.get(mesh.geometry)
    if (!parts) { parts = splitComponents(mesh); if (!mesh.isSkinnedMesh) cache.set(mesh.geometry, parts) }
    const polys = []
    for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i += 1) {
      if (mesh.isInstancedMesh) { mesh.getMatrixAt(i, world); world.premultiply(mesh.matrixWorld) } else world.copy(mesh.matrixWorld)
      for (const part of parts) componentPolygons(part, world, polys)
    }
    const visible = bounds ? polys.filter((p) => p.pts.some(([x, z]) => Math.abs(x) < bounds.x && Math.abs(z) < bounds.z)) : polys
    visible.sort((a, b) => b.area - a.area)
    const kept = []
    for (const poly of visible) if (!kept.some((k) => k.convex && k.area >= poly.area && poly.pts.every((p) => contains(k.pts, p)))) kept.push(poly)
    if (kept.length) perSource.push({ object: mesh, polys: kept })
  }
  // 삼각형 상한: 작은 것부터 버린다.
  const all = perSource.flatMap((s) => s.polys).sort((a, b) => b.area - a.area)
  let triangles = 0; const keep = new Set()
  for (const poly of all) { triangles += poly.pts.length - 2; if (triangles > maxTriangles) { triangles -= poly.pts.length - 2; break } keep.add(poly) }
  const position = []; const index = []; const sources = []
  for (const source of perSource) {
    const start = index.length
    for (const poly of source.polys) {
      if (!keep.has(poly)) continue
      const base = position.length / 3
      for (const [x, z] of poly.pts) position.push(x, SHADOW_FLOOR_Y, z)
      for (let k = 1; k < poly.pts.length - 1; k += 1) index.push(base, base + k, base + k + 1)
    }
    if (index.length > start) sources.push({ object: source.object, start, count: index.length - start })
  }
  const geometry = new THREE.BufferGeometry()
  const tint = linearTint(SHADOW_TINT); const color = new Float32Array(position.length)
  for (let i = 0; i < color.length; i += 3) { color[i] = tint[0]; color[i + 1] = tint[1]; color[i + 2] = tint[2] }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3))
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1))
  return { geometry, sources, stats: { meshes: meshes.length, sources: sources.length, polygons: keep.size, dropped: all.length - keep.size, triangles } }
}

// ── 움직이거나 부서진 소품 ──
// 뼈대 노점은 받침·차양 뼈의 자리와 높이 비율만 본다: 부서지면 주저앉고, 마모로 기울거나 덮개를 씌우는 것은 아직 서 있는 것이다.
const STALL_FRAME_BONE = /^stall-bone-(base|awning)$/
const ALL_ELEMENTS = [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14]
const FRAME_ELEMENTS = [5, 12, 13, 14]

function snapshot(object) {
  const frame = object.isSkinnedMesh ? object.skeleton.bones.filter((b) => STALL_FRAME_BONE.test(b.name)) : []
  const nodes = frame.length ? frame : object.isSkinnedMesh ? object.skeleton.bones : [object]
  return { nodes, elements: frame.length ? FRAME_ELEMENTS : ALL_ELEMENTS, matrices: nodes.map((n) => Float32Array.from(n.matrixWorld.elements)), version: object.instanceMatrix?.version ?? 0, instances: object.isInstancedMesh ? object.instanceMatrix.array.slice() : null }
}

const MOVE_EPS = 0.12
function isInPlace(source) {
  const { nodes, matrices, instances, elements } = source.rest
  if (source.object.visible === false) return false
  if (instances && source.object.instanceMatrix.version !== source.rest.version) {
    // 제자리에서 숨쉬는 인스턴스(구경꾼)는 놔두고, 자리를 옮긴 것이 있을 때만 움직인 것으로 본다.
    const now = source.object.instanceMatrix.array
    for (let o = 12; o < instances.length; o += 16) for (let k = 0; k < 3; k += 1) if (Math.abs(now[o + k] - instances[o + k]) > MOVE_EPS) return false
  }
  for (let i = 0; i < nodes.length; i += 1) {
    const now = nodes[i].matrixWorld.elements; const was = matrices[i]
    for (const k of elements) if (Math.abs(now[k] - was[k]) > MOVE_EPS) return false
  }
  // 씬에서 떨어져 나간 소품(언마운트)도 제자리에 없는 것이다.
  let root = source.object
  while (root.parent) root = root.parent
  return root === source.root
}

export function trackStaticShadowSources(baked, root) {
  const original = baked.geometry.index.array.slice()
  for (const source of baked.sources) { source.rest = snapshot(source.object); source.root = root; source.hidden = false }
  // 제자리를 떠난 소품의 그림자 구간을 지우고, 돌아오면 되살린다. 바뀐 게 없으면 업로드도 없다.
  return function refresh() {
    let changed = 0
    for (const source of baked.sources) {
      const hidden = !isInPlace(source)
      if (hidden === source.hidden) continue
      source.hidden = hidden; changed += 1
      const array = baked.geometry.index.array
      if (hidden) array.fill(0, source.start, source.start + source.count)
      else array.set(original.subarray(source.start, source.start + source.count), source.start)
    }
    if (changed) baked.geometry.index.needsUpdate = true
    return changed
  }
}
