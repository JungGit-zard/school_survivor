import * as THREE from 'three'
import { CONTACT_SHADE, SHADOW_FLOOR_Y, SHADOW_KX, SHADOW_KZ, shadeAtHeight } from './planarShadow.js'

// 멈춰 있는 소품 그림자: 실제 형상을 덩어리(이어진 조각)마다 바닥에 눌러 볼록 윤곽으로 바꾸고 스테이지마다 메시 한 장으로 굽는다.
const MIN_TOP_Y = 0.09 // 이보다 낮은 것은 바닥 그림·데칼
const MIN_HEIGHT = 0.1
const MAX_CAST_Y = 3 // 건물·전신주 그림자가 화면을 덮지 않게 높이를 자른다
const MIN_AREA = 0.02
const MAX_HULL_POINTS = 9
const CONCAVE_RATIO = 1.55
const MAX_CONCAVE_TRIANGLES = 240
const MAX_INSTANCES = 400
export const MAX_STATIC_SHADOW_TRIANGLES = 3800
// 바닥에 닿는 덩어리의 발자국: 이만큼 밖으로 번지는 진한 접지 띠. 물체가 바닥에 붙어 보이게 한다.
const CONTACT_MAX_LOW_Y = 0.12
const CONTACT_LOWER_PART = 0.3
const CONTACT_SPREAD = 0.06
const MIN_CONTACT_AREA = 0.012
// 큰 조각의 가장자리에 붙은 작은 조각(차양 끝 반달 등)은 톱니처럼만 보인다 → 이 거리 안이면 버린다.
const FRINGE = 0.13
const FRINGE_AREA_RATIO = 0.25
// 책상·탁자의 넓고 평평한 윗면: 이 높이 사이에서 그림자를 받는 면이 된다(의자 등받이·모니터 그늘). 가구 그림자는 바닥까지 찬 한 덩어리로 만든다.
const TOP_MIN_Y = 0.3
const TOP_MAX_Y = 1.25
const TOP_FLAT = 0.025
const MIN_TOP_AREA = 0.45
const TOP_LIFT = 0.006
const MIN_TOP_SHADE = 0.05 // 이보다 작은 윗면 그늘은 얼룩으로만 보인다
// 뼈대 노점(받침 + 기둥 + 차양): 가장 큰 조각의 이 비율 이상인 조각만 모아, 바닥의 받침부터 차양까지 이어진 한 덩어리로 눕힌다.
const STALL_PART_RATIO = 0.2
const STALL_BODY_MAX_LOW_Y = 0.9
// 벽 없이 떠 있는 분실물 게시판도 바닥부터 찬 판으로 눕힌다: 그림자가 판 바로 아래에서 시작해야 서 있는 것으로 읽힌다.
const SOLID_FURNITURE = /^kaykit-|^corridor-lost-found-board$/
const isSolidFurniture = (object) => { for (let node = object.parent, up = 0; node && up < 5; node = node.parent, up += 1) if (SOLID_FURNITURE.test(node.name)) return true; return false }
// christmas-star: 스스로 빛나는 별은 그림자가 없다(트리 그림자 끝에 떨어진 얼룩으로만 보인다).
const SKIP_NAME = /christmas-star|outline|glow|steam|shadow|debris|shots|telegraph|halo|warning|hull|decal|lettering|finish-tape|ground|floor/i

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

// 반시계 볼록 윤곽 안이거나 변에서 slack 이내인가.
function contains(poly, p, slack = 1e-4) {
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i]; const b = poly[(i + 1) % poly.length]; const dx = b[0] - a[0]; const dz = b[1] - a[1]
    if (dx * (p[1] - a[1]) - dz * (p[0] - a[0]) < -slack * Math.hypot(dx, dz)) return false
  }
  return true
}

// 꼭짓점 자리 → 정수 열쇠(1/2000 단위). 문자열보다 몇 배 빠르다. 범위(±50 units)를 넘는 드문 점만 문자열.
const WELD = 2000; const WELD_HALF = 1e5
function weldKey(v) {
  const x = Math.round(v.x * WELD) + WELD_HALF; const y = Math.round(v.y * WELD) + WELD_HALF; const z = Math.round(v.z * WELD) + WELD_HALF
  const in2 = (n) => n >= 0 && n < 2 * WELD_HALF
  return in2(x) && in2(y) && in2(z) ? (x * 2 * WELD_HALF + y) * 2 * WELD_HALF + z : `${x},${y},${z}`
}

// 이어진 조각 나누기(같은 자리 꼭짓점은 한 점으로 본다).
function splitComponents(mesh) {
  const pos = mesh.geometry.attributes.position; const index = mesh.geometry.index
  const n = pos.count; const weld = new Int32Array(n); const seen = new Map(); const points = []
  const v = new THREE.Vector3()
  for (let i = 0; i < n; i += 1) {
    if (mesh.isSkinnedMesh) mesh.getVertexPosition(i, v); else v.fromBufferAttribute(pos, i)
    const key = weldKey(v)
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
    return { support, tris: g.tris.map((t) => t.map((id) => points[id])) }
  })
}

const worldPoint = new THREE.Vector3()
function project(p, world) {
  worldPoint.set(p[0], p[1], p[2]).applyMatrix4(world)
  const y = Math.min(MAX_CAST_Y, Math.max(0, worldPoint.y))
  return [worldPoint.x + SHADOW_KX * y, worldPoint.z + SHADOW_KZ * y, y]
}

// 덩어리 아랫부분의 발자국을 밖으로 조금 넓힌 것. 땅에 안 닿으면 없다.
function contactPolygon(component, world, low, high) {
  if (low > CONTACT_MAX_LOW_Y) return null
  const limit = low + (high - low) * CONTACT_LOWER_PART; const pts = []
  for (const p of component.support) { worldPoint.set(p[0], p[1], p[2]).applyMatrix4(world); if (worldPoint.y <= limit) pts.push([worldPoint.x, worldPoint.z]) }
  const hull = simplify(convexHull(pts))
  if (hull.length < 3 || Math.abs(polygonArea(hull)) < MIN_CONTACT_AREA) return null
  const s = CONTACT_SPREAD
  const grown = simplify(convexHull(hull.flatMap(([x, z]) => [[x - s, z - s], [x + s, z - s], [x + s, z + s], [x - s, z + s]])))
  return { pts: grown, area: Math.abs(polygonArea(grown)), convex: true, contact: true }
}

// 평평하고 볼록한 윗면의 윤곽(월드 x, z). 없으면 null.
function topPolygon(component, world, high, box) {
  if (high < TOP_MIN_Y || high > TOP_MAX_Y || (box.x1 - box.x0) * (box.z1 - box.z0) < MIN_TOP_AREA) return null
  const pts = []; let area = 0; const flat = high - TOP_FLAT
  for (const t of component.tris) {
    const tri = []
    for (const p of t) { worldPoint.set(p[0], p[1], p[2]).applyMatrix4(world); if (worldPoint.y < flat) break; tri.push([worldPoint.x, worldPoint.z]) }
    if (tri.length === 3) { area += Math.abs(polygonArea(tri)); pts.push(...tri) }
  }
  if (area < MIN_TOP_AREA) return null
  const hull = simplify(convexHull(pts)); const hullArea = Math.abs(polygonArea(hull))
  return hullArea < area * 1.3 ? { pts: hull, y: high } : null
}

const meanHeight = (poly) => poly.reduce((sum, p) => sum + p[2], 0) / poly.length

// 조각 하나의 바닥 그림자를 out에, 월드 정보는 넣어 준 목록(scene.tops·scene.parts)에 남긴다.
function componentPolygons(component, world, out, withContact, scene, traits) {
  const box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }; let low = Infinity; let high = -Infinity
  for (const p of component.support) {
    worldPoint.set(p[0], p[1], p[2]).applyMatrix4(world); low = Math.min(low, worldPoint.y); high = Math.max(high, worldPoint.y)
    box.x0 = Math.min(box.x0, worldPoint.x); box.x1 = Math.max(box.x1, worldPoint.x); box.z0 = Math.min(box.z0, worldPoint.z); box.z1 = Math.max(box.z1, worldPoint.z)
  }
  if (high < MIN_TOP_Y || high - low < MIN_HEIGHT && high < 0.4) return
  const part = { component, world: null, low, high, box, out }
  const top = traits.skinned ? null : topPolygon(component, world, high, box)
  if (top) scene.tops.push({ ...top, part })
  if (high > TOP_MIN_Y) { part.world = traits.world ??= world.clone(); scene.parts.push(part) }
  const solid = traits.solid || top
  const pts = component.support.map((p) => project(p, world))
  // 가구는 다리 사이가 뚫린 조각이 아니라 바닥부터 윗면까지 찬 덩어리로 눕힌다: 조각난 그림자보다 높이가 잘 읽힌다.
  if (solid) for (const p of component.support) { worldPoint.set(p[0], p[1], p[2]).applyMatrix4(world); pts.push([worldPoint.x, worldPoint.z, 0]) }
  const hull = simplify(convexHull(pts))
  const area = Math.abs(polygonArea(hull))
  if (hull.length < 3 || area < MIN_AREA) return
  traits.stall?.push({ pts, area, low, component })
  if (!solid && component.tris.length > 12 && component.tris.length <= MAX_CONCAVE_TRIANGLES) {
    // 아치·울타리처럼 속이 빈 덩어리는 볼록 윤곽이 구멍을 메운다 → 한쪽을 보는 실제 삼각형만 그대로 쓴다.
    let plus = 0; let minus = 0
    const flat = component.tris.map((t) => { const poly = t.map((p) => project(p, world)); const a = polygonArea(poly); if (a > 0) plus += a; else minus -= a; return { poly, a } })
    const side = plus >= minus ? 1 : -1
    if (area > Math.max(plus, minus) * CONCAVE_RATIO) {
      for (const f of flat) if (f.a * side > 0.0008) out.push({ pts: f.poly, area: Math.abs(f.a), convex: false, order: meanHeight(f.poly) })
      return
    }
  }
  out.push({ pts: hull, area, convex: true, order: meanHeight(hull) })
  const contact = withContact && contactPolygon(component, world, low, high)
  if (contact) out.push(contact)
}

// 볼록(반시계) clip으로 자른 볼록 다각형. 점의 셋째 값(높이)도 따라 보간한다.
export function clipConvex(poly, clip) {
  let out = poly
  for (let i = 0; i < clip.length && out.length; i += 1) {
    const a = clip[i]; const b = clip[(i + 1) % clip.length]; const dx = b[0] - a[0]; const dz = b[1] - a[1]
    const side = (p) => dx * (p[1] - a[1]) - dz * (p[0] - a[0])
    const next = []
    for (let k = 0; k < out.length; k += 1) {
      const p = out[k]; const q = out[(k + 1) % out.length]; const sp = side(p); const sq = side(q)
      if (sp >= 0) next.push(p)
      if (sp >= 0 !== sq >= 0) { const t = sp / (sp - sq); next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, (p[2] ?? 0) + ((q[2] ?? 0) - (p[2] ?? 0)) * t]) }
    }
    out = next
  }
  return out
}

// 조각에서 높이 y 위로 올라온 부분만 그 높이의 면에 눕힌 윤곽.
function castOnto(part, y) {
  const pts = []
  for (const t of part.component.tris) {
    const tri = t.map((p) => { worldPoint.set(p[0], p[1], p[2]).applyMatrix4(part.world); return [worldPoint.x, worldPoint.y - y, worldPoint.z] })
    for (let i = 0; i < 3; i += 1) {
      const p = tri[i]; const q = tri[(i + 1) % 3]
      if (p[1] >= 0) pts.push([p[0] + SHADOW_KX * p[1], p[2] + SHADOW_KZ * p[1], p[1]])
      if (p[1] >= 0 !== q[1] >= 0) { const k = p[1] / (p[1] - q[1]); pts.push([p[0] + (q[0] - p[0]) * k, p[2] + (q[2] - p[2]) * k, 0]) }
    }
  }
  return pts.length < 3 ? pts : simplify(convexHull(pts))
}

// 노점 한 채 = 한 덩어리 그림자: 차양이 던진 자리와 바닥의 받침 자리를 함께 감싼다. 차양 그림자만 떨어져 떠 보이지 않는다.
function stallPolygon(pieces, world) {
  const least = Math.max(...pieces.map((p) => p.area)) * STALL_PART_RATIO; const pts = []
  for (const piece of pieces) {
    if (piece.area < least) continue
    pts.push(...piece.pts)
    if (piece.low < STALL_BODY_MAX_LOW_Y) for (const p of piece.component.support) { worldPoint.set(p[0], p[1], p[2]).applyMatrix4(world); pts.push([worldPoint.x, worldPoint.z, 0]) }
  }
  const hull = simplify(convexHull(pts))
  return { pts: hull, area: Math.abs(polygonArea(hull)), convex: true, order: -1 }
}

// 탁자 윗면이 받는 그늘: 옆 의자 등받이·위에 놓인 물건.
function shadeTops({ tops, parts }) {
  for (const top of tops) {
    const clip = polygonArea(top.pts) > 0 ? top.pts : top.pts.slice().reverse(); const y = top.y
    let x0 = Infinity; let x1 = -Infinity; let z0 = Infinity; let z1 = -Infinity
    for (const [x, z] of clip) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z) }
    for (const part of parts) {
      const rise = part.high - y
      if (part === top.part || rise < 0.05 || part.box.x1 + SHADOW_KX * rise < x0 || part.box.x0 > x1 || part.box.z1 + SHADOW_KZ * rise < z0 || part.box.z0 > z1) continue
      const cast = castOnto(part, y)
      const cut = cast.length > 2 ? clipConvex(cast, clip) : cast; const area = cut.length > 2 ? Math.abs(polygonArea(cut)) : 0
      if (area > MIN_TOP_SHADE) part.out.push({ pts: cut, area, convex: false, y: y + TOP_LIFT, order: 0 })
    }
  }
}

// 같은 소품의 더 큰 조각이 (거의) 덮는 조각인가. 접지는 접지끼리만 비교한다.
function isCovered(poly, kept) {
  return kept.some((k) => k.convex && !poly.y && k.contact === poly.contact && k.area >= poly.area
    && poly.pts.every((p) => contains(k.pts, p, !poly.contact && poly.area < k.area * FRINGE_AREA_RATIO ? FRINGE : 1e-4)))
}

// 조각 나누기는 비싸다 → 다시 구울 때도 쓰도록 cache에 둔다. 뼈대 메시는 자세가 그대로일 때만.
function componentsOf(mesh, cache) {
  const key = mesh.isSkinnedMesh ? mesh : mesh.geometry; const known = cache.get(key)
  const pose = mesh.isSkinnedMesh ? mesh.skeleton.bones.flatMap((b) => b.matrixWorld.elements) : null
  if (known && (!pose || pose.every((v, i) => Math.abs(v - known.pose[i]) < 1e-3))) return known.parts
  const parts = splitComponents(mesh); cache.set(key, { parts, pose })
  return parts
}

// cache = 같은 스테이지에서 다시 구울 때 넘겨주는 Map(다 구우면 버린다).
// meshes → { geometry, sources, stats }. sources[i] = { object, ranges: [[start, count], …] }는 움직이거나 사라질 때 통째로 지울 인덱스 구간.
// 접지 띠를 전부 앞에 둔다: 스텐실에서 먼저 그린 진한 색이 이긴다.
export function bakeStaticShadows(meshes, { maxTriangles = MAX_STATIC_SHADOW_TRIANGLES, bounds = null, contact = true, cache = new Map() } = {}) {
  const perSource = []; const collected = []; const scene = { tops: [], parts: [] }
  const world = new THREE.Matrix4()
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false)
    const parts = componentsOf(mesh, cache)
    const polys = []; const traits = { skinned: mesh.isSkinnedMesh === true, solid: isSolidFurniture(mesh) }
    for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i += 1) {
      if (mesh.isInstancedMesh) { mesh.getMatrixAt(i, world); world.premultiply(mesh.matrixWorld) } else world.copy(mesh.matrixWorld)
      traits.world = null
      if (mesh.isSkinnedMesh) traits.stall = []
      for (const part of parts) componentPolygons(part, world, polys, contact, scene, traits)
      if (traits.stall?.length) polys.push(stallPolygon(traits.stall, world))
    }
    collected.push({ mesh, polys })
  }
  shadeTops(scene)
  for (const { mesh, polys } of collected) {
    const visible = bounds ? polys.filter((p) => p.pts.some(([x, z]) => Math.abs(x) < bounds.x && Math.abs(z) < bounds.z)) : polys
    visible.sort((a, b) => b.area - a.area)
    const kept = []
    for (const poly of visible) if (!isCovered(poly, kept)) kept.push(poly)
    // 스텐실은 먼저 그린 쪽이 이긴다 → 밑동처럼 진한 것부터.
    kept.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    if (kept.length) perSource.push({ object: mesh, polys: kept })
  }
  // 삼각형 상한: 작은 것부터 버린다.
  const all = perSource.flatMap((s) => s.polys).sort((a, b) => b.area - a.area)
  let triangles = 0; const keep = new Set()
  for (const poly of all) { triangles += poly.pts.length - 2; if (triangles > maxTriangles) { triangles -= poly.pts.length - 2; break } keep.add(poly) }
  const position = []; const color = []; const index = []
  for (const source of perSource) source.ranges = []
  for (const pass of ['contact', 'cast']) {
    for (const source of perSource) {
      const start = index.length
      for (const poly of source.polys) {
        if (!keep.has(poly) || (poly.contact ? 'contact' : 'cast') !== pass) continue
        const base = position.length / 3
        for (const [x, z, height = 0] of poly.pts) {
          position.push(x, poly.y ?? SHADOW_FLOOR_Y, z)
          const shade = pass === 'contact' ? CONTACT_SHADE : shadeAtHeight(height)
          color.push(shade, shade, shade)
        }
        for (let k = 1; k < poly.pts.length - 1; k += 1) index.push(base, base + k, base + k + 1)
      }
      if (index.length > start) source.ranges.push([start, index.length - start])
    }
  }
  const sources = perSource.filter((s) => s.ranges.length).map(({ object, ranges }) => ({ object, ranges }))
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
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
      for (const [start, count] of source.ranges) {
        if (hidden) array.fill(0, start, start + count)
        else array.set(original.subarray(start, start + count), start)
      }
    }
    if (changed) baked.geometry.index.needsUpdate = true
    return changed
  }
}
