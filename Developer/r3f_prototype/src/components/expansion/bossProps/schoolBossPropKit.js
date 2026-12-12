// B10 교감(S5) · B05 교장(S6) 공격 소품 공용 도구 — plan_v2 W3.
//
// 소품은 전부 InstancedMesh 풀이다(마운트 때 한 번 만든다, 상한 고정, frustumCulled=false). 프레임마다 살아 있는 공격이
// 자기 인스턴스를 앞에서부터 채우고(packed), 프레임 끝(endFrame)에 count를 정한다 — 사라진 공격은 다음 프레임에 그냥 안 채워진다.
// 재질 설정은 네 가지뿐이다(같은 설정 = 같은 GPU 프로그램):
//   toon     MeshToonMaterial(vertexColors) — 단단한 소품 몸(도장·음표·말풍선). B04 재료(PooledEnemyProjectileLayer)와 같은 설정.
//   outline  BackSide 검정 헐(투명 패스, depthWrite 끔) — B04 재료 외곽선과 같은 설정. 인스턴스 행렬 × 1.08.
//   flat     MeshBasicMaterial 불투명 양면(종이·쓸기 자국·오선·잉크 방울). 색만 다르고 프로그램은 하나.
//   shadow   MeshBasicMaterial 반투명(도장 그림자 — 작은 원, 서로 겹치지 않는다).
// 스테이지 진입 예열: BossPropShaderPrewarm이 createSchoolBossPropPrewarmStubs()로 같은 설정의 숨긴 인스턴스 메시를 붙인다.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { getToonGradient } from '../../../lib/toon.js'

/** 손에 든·던진·떨어진 단단한 물체의 외곽선 배율(plan_v2 공통 규칙 8). */
export const PROP_OUTLINE_SCALE = 1.08
export const SCHOOL_BOSS_PROP_STAGES = Object.freeze(['stage5', 'stage6'])

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
export const smooth01 = (v) => { const t = clamp01(v); return t * t * (3 - 2 * t) }

// node 테스트(문서 없음)에서는 그라디언트 텍스처를 만들 수 없다 — 브라우저에서만 붙인다.
function toonGradient() { return typeof document === 'undefined' ? null : getToonGradient() }
export function createPropToonMaterial() { return new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() }) }
export function createPropOutlineMaterial() { return new THREE.MeshBasicMaterial({ color: 0x050209, side: THREE.BackSide, transparent: true, opacity: 1, depthWrite: false }) }
export function createPropFlatMaterial(color) { return new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false }) }
export function createPropShadowMaterial(color, opacity) { return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false }) }

/** 고정 상한 인스턴스 풀. count 0, 안 보임으로 시작한다. */
export function createPropPool(geometry, material, capacity, name, renderOrder = 0) {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity)
  mesh.name = name
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.count = 0
  mesh.visible = false
  mesh.renderOrder = renderOrder
  mesh.userData.studioNonTunable = true
  mesh.userData.studioNonFocusable = true
  return { mesh, capacity, cursor: 0, shown: 0 }
}
/** 다음 빈 인스턴스 번호(가득이면 -1 — 그 소품은 이번 프레임 건너뛴다). */
export function takeInstance(pool) {
  if (pool.cursor >= pool.capacity) return -1
  const i = pool.cursor
  pool.cursor += 1
  return i
}
/** 프레임 끝: 이번 프레임에 채운 만큼만 그린다. 할당 없음. */
export function flushPropPool(pool) {
  const n = pool.cursor
  pool.cursor = 0
  if (n === 0 && pool.shown === 0) return
  pool.mesh.count = n
  pool.mesh.visible = n > 0
  if (n > 0) pool.mesh.instanceMatrix.needsUpdate = true
  pool.shown = n
}
export function clearPropPool(pool) {
  pool.cursor = 0
  pool.shown = 0
  pool.mesh.count = 0
  pool.mesh.visible = false
}

/** 공격 id 문자열 → 32비트 해시(흩뿌림 씨앗, Math.random 대신). 할당 없음. */
export function hashAttackId(id) {
  const s = typeof id === 'string' ? id : String(id ?? '')
  let h = 2166136261
  for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}
/** (seed, i) → [0, 1). 같은 공격·같은 번호면 늘 같은 값. */
export function hash01(seed, i) {
  let h = Math.imul((seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

/** 지오메트리에 단색 정점 색을 칠한다(합치기 전에). */
export function paintGeometry(geometry, hex) {
  const c = new THREE.Color(hex)
  const n = geometry.getAttribute('position').count
  const colors = new Float32Array(n * 3)
  for (let i = 0; i < n; i += 1) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}
/** 칠한 조각들 → 한 지오메트리(position·normal·color만). 조각은 버린다. */
export function mergePaintedParts(parts) {
  const clean = parts.map((g) => {
    const flat = g.index ? g.toNonIndexed() : g
    const out = new THREE.BufferGeometry()
    out.setAttribute('position', flat.getAttribute('position'))
    out.setAttribute('normal', flat.getAttribute('normal'))
    out.setAttribute('color', flat.getAttribute('color'))
    return out
  })
  const merged = mergeGeometries(clean, false)
  for (const g of parts) g.dispose()
  return merged
}

/** 소품 그룹(레이어 그룹 밑). Studio가 고르지도 조정하지도 않는다. */
export function createPropGroup(parent, name) {
  const group = new THREE.Group()
  group.name = name
  group.userData.studioNonTunable = true
  group.userData.studioNonFocusable = true
  parent.add(group)
  return group
}
export function disposePropGroup(group, geometries, materials, pools) {
  for (const p of pools) p.mesh.dispose()
  for (const g of geometries) g.dispose()
  for (const m of materials) m.dispose()
  group.removeFromParent()
}

/** 예열 스텁: 위 네 재질 설정 × InstancedMesh(드로콜 0). 스테이지 진입 compileAsync가 프로그램을 미리 만든다. */
export function createSchoolBossPropPrewarmStubs() {
  const group = new THREE.Group()
  group.name = 'school-boss-prop-prewarm'
  const geometry = paintGeometry(new THREE.BoxGeometry(0.01, 0.01, 0.01), 0xffffff)
  const materials = [createPropToonMaterial(), createPropOutlineMaterial(), createPropFlatMaterial(0xffffff), createPropShadowMaterial(0x000000, 0.3)]
  for (const material of materials) {
    const stub = new THREE.InstancedMesh(geometry, material, 1)
    stub.count = 0
    stub.frustumCulled = false
    group.add(stub)
  }
  return { group, dispose() { geometry.dispose(); for (const m of materials) m.dispose() } }
}
