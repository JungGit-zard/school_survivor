// 코스트런 좀비(CRZ) — 마을버스 판 전용 렌더 레이어(Terry 2026-12-12 「버스에 치어죽는 좀비에 슬테라 코스트런 좀비도 다 넣어」, threemini).
// 원본: public/minigame/sltera-run/index.html "blocky zombies (instanced, pooled)" — 같은 상자 비율·색·걷기 흔들림·날아가는 자세.
// 바꾼 것 하나: 눈은 순백(Terry 2026-12-11 붉은 눈 금지). 눈은 머리 색(피부)에 곱해지지 않도록 따로 그린다(조명 없는 흰색).
//
// 그리는 것:
//  - 걷는 몸: 버스 판 시뮬레이션(lib/busRampage.js)의 살아 있는 CRZ 슬롯을 그대로(enemyPool을 거치지 않는다). 머리 = 피부색,
//    몸통 = 교복색(색 조합 sim.zColor 0..23), 팔·다리는 원본처럼 고정색. 걷기 = 원본 phase 5.5 rad/s, 다리 ±0.55, 팔 ±0.18, 머리 ±0.12.
//  - 치인 몸: 이 레이어 전용 knockFlight 풀(본편과 같은 '치여 날아가 펑' 운동 규칙 lib/knockFlightDeath.js)을 원본 날림 자세(다리 0.9,
//    팔 0.6, 머리 0.3)로 그리고, 펑 퍼프도 같은 규칙으로 그린다.
// 비용: 몸 5 + 외곽선 4 + 그림자 1 + 퍼프 1 = 드로콜 11개(마릿수와 무관). 인스턴스 버퍼는 마운트 때 풀 크기로 한 번만 만든다
// (판 슬롯 수 + 날림 풀 크기) — 버퍼보다 많이 그리면 WebGL "vertex buffer is not big enough"이므로 그리는 수는 늘 용량 안에서 자른다.
// 마운트 때 메시는 count 0으로 보이는 상태 — 장면의 gl.compile(기사 제안 컷 뒤 미리 컴파일)이 셰이더를 미리 만든다. 매 프레임 할당 없음.
import { useEffect, useLayoutEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { getToonGradient, outlineMat } from '../lib/toon.js'
import { COAST_RUN_PART_COLORS as C, COAST_RUN_ZOMBIE_TYPE_CODE, coastRunSkin, coastRunUniform } from '../lib/coastRunZombie.js'
import { KNOCK_FLIGHT_PUFF_RADIUS, drainKnockFlightPops, getKnockFlightPuffScale, resetKnockFlightPool, stepKnockFlightPool } from '../lib/knockFlightDeath.js'
import { markInstanceAttributePrefix } from './ZombieInstanceLayer.jsx'

// 원본 Z_SCALE 1.05 = 본편 상자 좀비(STANDARD, 키 ≈1.69) ÷ 코스트런 좀비(키 ≈1.60). 그래서 knockFlight 몸 크기 × 1.05 = 같은 키.
export const COAST_RUN_MODEL_SCALE = 1.05
// 날리는 몸의 회전 중심(모델 단위, 발 = 0): knockFlight 풀 위치는 몸 가운데(발 0.63 × 몸 크기 위) → 0.63 / 1.05.
export const COAST_RUN_FLIGHT_PIVOT_Y = 0.6
export const COAST_RUN_WALK_PHASE_RATE = 5.5
// 외곽선 두께(모델 단위). 원본 0.035 / 0.03을 버스 판 본편 좀비 외곽선 굵기(머리 한쪽 ≈0.04)에 맞춰 살짝 키웠다.
export const COAST_RUN_HULL = Object.freeze({ head: 0.04, torso: 0.04, arm: 0.035, leg: 0.035 })

// ── 지오메트리(원본 colorMerge 그대로) ───────────────────────────────────────────────
function withColor(geometry, hex) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  if (g !== geometry) geometry.dispose()
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name)
  const c = new THREE.Color(hex)
  const arr = new Float32Array(g.attributes.position.count * 3)
  for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  return g
}
function colorMerge(parts) {
  const list = parts.map(([g, hex]) => withColor(g, hex))
  const merged = mergeGeometries(list, false)
  list.forEach((g) => g.dispose())
  return merged
}
// 원본 buildHull: 위치만 남겨 정점을 용접하고 평균 법선 방향으로 thickness만큼 부풀린다.
function buildHull(geometry, thickness) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone()
  for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name)
  const hull = mergeVertices(g, 1e-4)
  g.dispose()
  hull.computeVertexNormals()
  const p = hull.attributes.position, n = hull.attributes.normal
  for (let i = 0; i < p.count; i += 1) p.setXYZ(i, p.getX(i) + n.getX(i) * thickness, p.getY(i) + n.getY(i) * thickness, p.getZ(i) + n.getZ(i) * thickness)
  hull.deleteAttribute('normal')
  return hull
}
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)
// 머리 부품(원본 zHeadGeo 순서). 흰 바탕 = 인스턴스 색(피부)이 그대로, 나머지는 원본처럼 피부색에 곱해진다.
const headParts = () => [
  [box(0.52, 0.48, 0.46), 0xffffff],
  [box(0.2, 0.1, 0.05, 0, -0.15, 0.25), C.mouth],
  [box(0.055, 0.045, 0.035, -0.04, -0.12, 0.282), C.tooth],
  [box(0.54, 0.1, 0.48, 0, 0.2, 0), C.hair],
]
const eyeParts = () => [
  [box(0.11, 0.1, 0.05, -0.12, 0.015, 0.25), C.eye],
  [box(0.11, 0.1, 0.05, 0.12, 0.015, 0.25), C.eye],
]

/** 원본 비율의 몸 지오메트리 + 외곽선 헐(머리 헐은 원본처럼 눈까지 포함한 머리 전체에서). */
export function buildCoastRunGeometries() {
  const headAll = colorMerge([...headParts(), ...eyeParts()])
  const geo = {
    head: colorMerge(headParts()),
    eyes: colorMerge(eyeParts()),
    torso: colorMerge([
      [box(0.58, 0.56, 0.4), 0xffffff],
      [box(0.2, 0.3, 0.02, 0, 0.1, 0.205), C.collar],
      [box(0.07, 0.24, 0.025, 0, 0.08, 0.22), C.tie],
    ]),
    arm: colorMerge([[box(0.2, 0.47, 0.2, 0, -0.24, 0), C.sleeve], [box(0.18, 0.16, 0.18, 0, -0.55, 0), C.hand]]),
    leg: colorMerge([[box(0.22, 0.48, 0.24, 0, -0.24, 0), C.pants], [box(0.24, 0.1, 0.3, 0, -0.5, 0.03), C.shoe]]),
  }
  geo.headHull = buildHull(headAll, COAST_RUN_HULL.head)
  headAll.dispose()
  geo.torsoHull = buildHull(geo.torso, COAST_RUN_HULL.torso)
  geo.armHull = buildHull(geo.arm, COAST_RUN_HULL.arm)
  geo.legHull = buildHull(geo.leg, COAST_RUN_HULL.leg)
  return geo
}

// ── 메시(용량 고정) ───────────────────────────────────────────────────────────────
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0)
const WHITE = new THREE.Color(0xffffff)

/** 한 번에 그릴 수 있는 몸 수 = 판 슬롯 수(걷는 몸 상한) + 날림 풀 크기. 팔·다리 메시는 ×2. */
export function coastRunBodyCapacity(simSlots, flightCapacity) {
  return Math.max(0, simSlots | 0) + Math.max(0, flightCapacity | 0)
}

function makeIM(geometry, material, capacity, withColor) {
  const x = new THREE.InstancedMesh(geometry, material, capacity)
  x.frustumCulled = false
  x.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  for (let i = 0; i < capacity; i += 1) x.setMatrixAt(i, ZERO)
  if (withColor) { for (let i = 0; i < capacity; i += 1) x.setColorAt(i, WHITE); x.instanceColor.setUsage(THREE.DynamicDrawUsage) }
  x.count = 0
  x.visible = true // count 0이어도 보이는 상태: 미리 컴파일이 이 메시를 본다(그리는 인스턴스 0)
  return x
}
// 외곽선 헐 = 몸 메시와 같은 인스턴스 행렬 버퍼를 쓴다(원본 hull.instanceMatrix = mesh.instanceMatrix).
function makeHull(geometry, material, body) {
  const x = new THREE.InstancedMesh(geometry, material, body.instanceMatrix.count)
  x.instanceMatrix = body.instanceMatrix
  x.frustumCulled = false
  x.count = 0
  x.visible = true
  return x
}
function vertexToon(gradient) {
  const m = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: gradient })
  // toon.js toonMat과 같은 스텐실: 부품끼리 겹친 곳에는 외곽선 헐이 그려지지 않는다.
  m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = THREE.AlwaysStencilFunc; m.stencilZPass = THREE.ReplaceStencilOp
  return m
}

/**
 * 메시 묶음을 만든다. bodyCapacity = coastRunBodyCapacity(...), puffCapacity = 날림 풀 퍼프 수.
 * gradient: 테스트(node)에서는 null을 넘긴다(캔버스 없음). 생략 = 게임 공용 툰 그라디언트.
 */
export function createCoastRunMeshes(bodyCapacity, puffCapacity, { gradient = getToonGradient() } = {}) {
  const geo = buildCoastRunGeometries()
  const outline = outlineMat(0.96)
  const head = makeIM(geo.head, vertexToon(gradient), bodyCapacity, true)
  const eyes = makeIM(geo.eyes, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), bodyCapacity, false)
  eyes.instanceMatrix = head.instanceMatrix
  const torso = makeIM(geo.torso, vertexToon(gradient), bodyCapacity, true)
  const arm = makeIM(geo.arm, vertexToon(gradient), bodyCapacity * 2, false)
  const leg = makeIM(geo.leg, vertexToon(gradient), bodyCapacity * 2, false)
  const hulls = [makeHull(geo.headHull, outline, head), makeHull(geo.torsoHull, outline, torso), makeHull(geo.armHull, outline, arm), makeHull(geo.legHull, outline, leg)]
  const shadow = makeIM(new THREE.CircleGeometry(0.5, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }), bodyCapacity, false)
  const puffMaterial = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: gradient, emissive: 0xffffff, emissiveIntensity: 0.18 })
  const puff = makeIM(new THREE.IcosahedronGeometry(KNOCK_FLIGHT_PUFF_RADIUS, 0), puffMaterial, puffCapacity, true)
  head.name = 'coast-run-head'; eyes.name = 'coast-run-eyes'; torso.name = 'coast-run-torso'; arm.name = 'coast-run-arms'; leg.name = 'coast-run-legs'
  shadow.name = 'coast-run-shadow'; puff.name = 'coast-run-puffs'
  const bodies = [head, eyes, torso, arm, leg]
  return { head, eyes, torso, arm, leg, hulls, shadow, puff, bodies, outline, all: [...bodies, ...hulls, shadow, puff], bodyCapacity, puffCapacity }
}
function disposeMeshes(meshes) {
  const seen = new Set()
  for (const x of meshes.all) {
    if (!seen.has(x.geometry)) { seen.add(x.geometry); x.geometry.dispose() }
    if (!seen.has(x.material)) { seen.add(x.material); x.material.dispose() }
    x.dispose()
  }
}

// ── 자세(할당 없음) ─────────────────────────────────────────────────────────────────
const root = new THREE.Matrix4(); const part = new THREE.Matrix4(); const tm = new THREE.Matrix4(); const rm = new THREE.Matrix4()
const pos = new THREE.Vector3(); const quat = new THREE.Quaternion(); const scl = new THREE.Vector3(); const euler = new THREE.Euler(0, 0, 0, 'XYZ')
const color = new THREE.Color()
const YAXIS = new THREE.Vector3(0, 1, 0)

// 원본 부품 자리: 머리 (0,1.3,0)·Rz(wob), 몸통 (0,0.78,0)·Rx(0.12), 다리 (∓0.15,0.5,0)·Rx(±swing), 팔 (∓0.39,0.98,0)·Rx(−1.35 ± sway).
function writeBody(m, n, swing, sway, wob) {
  m.head.setMatrixAt(n, part.copy(root).multiply(tm.makeTranslation(0, 1.3, 0)).multiply(rm.makeRotationZ(wob)))
  m.torso.setMatrixAt(n, part.copy(root).multiply(tm.makeTranslation(0, 0.78, 0)).multiply(rm.makeRotationX(0.12)))
  m.leg.setMatrixAt(n * 2, part.copy(root).multiply(tm.makeTranslation(-0.15, 0.5, 0)).multiply(rm.makeRotationX(swing)))
  m.leg.setMatrixAt(n * 2 + 1, part.copy(root).multiply(tm.makeTranslation(0.15, 0.5, 0)).multiply(rm.makeRotationX(-swing)))
  m.arm.setMatrixAt(n * 2, part.copy(root).multiply(tm.makeTranslation(-0.39, 0.98, 0)).multiply(rm.makeRotationX(-1.35 + sway)))
  m.arm.setMatrixAt(n * 2 + 1, part.copy(root).multiply(tm.makeTranslation(0.39, 0.98, 0)).multiply(rm.makeRotationX(-1.35 - sway)))
}
function upload(x, count, itemColor) {
  x.count = count
  markInstanceAttributePrefix(x.instanceMatrix, count, 16)
  if (itemColor && x.instanceColor) markInstanceAttributePrefix(x.instanceColor, count, 3)
}

// 슬롯마다 걷기 위상(그림 전용 — 시뮬레이션 난수를 쓰지 않는다).
const phaseSeed = (slot, serial) => { const v = Math.sin(slot * 12.9898 + serial * 78.233) * 43758.5453; return (v - Math.floor(v)) * Math.PI * 2 }

/**
 * sim = 버스 판 시뮬레이션(createRampageSim). pool = CRZ 전용 knockFlight 풀(장면이 처치 이벤트를 넣는다).
 * bodyScale = 본편 knockFlight 몸 크기(풀 visualScale × 0.333) — 걷는 몸은 그 × 1.05로 다른 좀비와 같은 키.
 * active = 판 장면이 보이는 중(store.busRampage 있음 — 아니면 걷기·날림이 멈춘다). 걷기는 sim.done 뒤에도 멈춘다.
 * resetKey가 바뀌면 날림 풀을 비운다.
 */
export default function CoastRunZombieLayer({ sim, pool, bodyScale, active, resetKey }) {
  const slots = sim.zAlive.length
  const bodyCapacity = coastRunBodyCapacity(slots, pool.capacity)
  const puffCapacity = pool.puffCapacity
  const meshes = useMemo(() => createCoastRunMeshes(bodyCapacity, puffCapacity), [bodyCapacity, puffCapacity])
  const walk = useMemo(() => createCoastRunWalkState(slots), [slots, sim]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => disposeMeshes(meshes), [meshes])
  useLayoutEffect(() => {
    resetKnockFlightPool(pool)
    for (const x of meshes.all) upload(x, 0, false)
  }, [meshes, pool, resetKey])

  useFrame((_, delta) => {
    const dt = active ? Math.min(delta, 0.1) : 0
    if (dt > 0) { stepKnockFlightPool(pool, dt); drainKnockFlightPops(pool, NO_POP) }
    drawCoastRunZombies(meshes, sim, pool, walk, bodyScale, dt)
  })

  return (
    <group name="coast-run-zombies">
      {meshes.hulls.map((x, i) => <primitive key={`crz-hull-${i}`} object={x} renderOrder={1} />)}
      {meshes.bodies.map((x, i) => <primitive key={`crz-body-${i}`} object={x} renderOrder={2} />)}
      <primitive object={meshes.shadow} renderOrder={0} />
      <primitive object={meshes.puff} renderOrder={3} />
    </group>
  )
}
const NO_POP = () => {} // 버스 판: 터진 자리에 정화 학생을 앉히지 않는다

export function createCoastRunWalkState(slots) {
  return { phase: new Float32Array(slots), seen: new Uint8Array(slots), serial: 0 }
}

/**
 * 한 프레임 그리기(할당 없음): 걷는 CRZ 몸 → 날아가는 몸 → 퍼프 순으로 인스턴스를 채운다. 어떤 수도 메시 용량을 넘지 않는다.
 * dt = 이번 프레임 걷기 시간(초, 0 = 멈춤). 반환 = { bodies, walking, puffs }(재사용 객체).
 */
const drawn = { bodies: 0, walking: 0, puffs: 0 }
export function drawCoastRunZombies(m, sim, pool, walk, bodyScale, dt) {
  const slots = sim.zAlive.length
  {
    const k = bodyScale * COAST_RUN_MODEL_SCALE
    let n = 0
    // 걷는 몸
    for (let i = 0; i < slots && n < m.bodyCapacity; i += 1) {
      const mine = sim.zAlive[i] === 1 && sim.zType[i] === COAST_RUN_ZOMBIE_TYPE_CODE
      if (!mine) { walk.seen[i] = 0; continue }
      if (!walk.seen[i]) { walk.seen[i] = 1; walk.serial = (walk.serial + 1) % 9973; walk.phase[i] = phaseSeed(i, walk.serial) }
      const ph = (walk.phase[i] += sim.done ? 0 : dt * COAST_RUN_WALK_PHASE_RATE) // 판이 끝나면 걷기도 멈춘다(몸은 제자리)
      pos.set(sim.zx[i], 0.05 * k, sim.zz[i]); quat.setFromAxisAngle(YAXIS, sim.zh[i]); scl.set(k, k, k)
      root.compose(pos, quat, scl)
      writeBody(m, n, Math.sin(ph) * 0.55, Math.sin(ph * 0.5) * 0.18, Math.sin(ph * 0.5 + 1) * 0.12)
      const combo = sim.zColor[i]
      m.head.setColorAt(n, color.setHex(coastRunSkin(combo)))
      m.torso.setColorAt(n, color.setHex(coastRunUniform(combo)))
      pos.set(sim.zx[i], 0.018, sim.zz[i]); scl.set(k, 1, k * 0.9); quat.identity()
      m.shadow.setMatrixAt(n, part.compose(pos, quat, scl))
      n += 1
    }
    const walking = n
    // 치여 날아가는 몸(원본 날림 자세). 회전 중심 = 몸 가운데.
    for (let i = 0; i < pool.capacity && n < m.bodyCapacity; i += 1) {
      if (!pool.active[i]) continue
      const kc = pool.scale[i] * COAST_RUN_MODEL_SCALE
      pos.set(pool.x[i], pool.y[i], pool.z[i]); euler.set(pool.rx[i], pool.ry[i], pool.rz[i]); quat.setFromEuler(euler); scl.set(kc, kc, kc)
      root.compose(pos, quat, scl).multiply(tm.makeTranslation(0, -COAST_RUN_FLIGHT_PIVOT_Y, 0))
      writeBody(m, n, 0.9, 0.6, 0.3)
      m.head.setColorAt(n, color.setHex(pool.skin[i]))
      m.torso.setColorAt(n, color.setHex(pool.body[i]))
      n += 1
    }
    upload(m.head, n, true); upload(m.torso, n, true); upload(m.arm, n * 2, false); upload(m.leg, n * 2, false)
    m.eyes.count = n
    m.hulls[0].count = n; m.hulls[1].count = n; m.hulls[2].count = n * 2; m.hulls[3].count = n * 2
    upload(m.shadow, walking, false)
    // 펑 퍼프(본편 knockFlight 퍼프와 같은 크기 곡선)
    let p = 0
    for (let i = 0; i < pool.puffCapacity && p < m.puffCapacity; i += 1) {
      if (!pool.puffActive[i]) continue
      const s = getKnockFlightPuffScale(pool.puffAge[i], pool.puffLife[i], pool.puffSize[i])
      pos.set(pool.puffX[i], pool.puffY[i], pool.puffZ[i]); euler.set(pool.puffAge[i] * 3, pool.puffAge[i] * 2, 0); quat.setFromEuler(euler); scl.set(s, s, s)
      m.puff.setMatrixAt(p, part.compose(pos, quat, scl))
      m.puff.setColorAt(p, color.setHex(pool.puffColor[i]))
      p += 1
    }
    upload(m.puff, p, true)
    drawn.bodies = n; drawn.walking = walking; drawn.puffs = p
  }
  return drawn
}
