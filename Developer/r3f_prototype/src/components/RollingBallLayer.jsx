// E104 공굴리기 대장의 큰 공 — InstancedMesh 1개 = 드로콜 1개(대장이 없으면 visible=false라 0개). 2026-11-16, threemini.
//
// 공 하나가 손(단계 0 듦 · 1 겨눔)과 바닥(2 구름 · 3 멈춤) 사이를 오가므로 몸 레이어의 loose 소품 대신 이 레이어가 모든 단계를 같은
// 모양으로 그린다(표 miniZombieRoster 'n2-ball-roll-captain' loose drawnBy: 'rollingBall'). 모양 = GLB giantBall 소품(빨강 + 흰 띠,
// 팔레트 아틀라스 공용) 그대로, 지름 = 판정 지름 1.8u. 굴러가는/멈춘 공의 중심 = behavior ballStateInto(x, z) = 피해 판정 원의 중심.
// 굴림: 매 프레임 움직인 거리만큼 진행 방향의 수평 축으로 돈다(거리 / 반지름 rad — 미끄러지지 않고 구른다).
// 툰 규칙: MeshToonMaterial(공용 그라디언트·몸 레이어와 같은 아틀라스·발광 0.16) + 외곽선. 외곽선은 같은 지오메트리에 합친
// 뒤집힌 껍질(aOutline=1 → 프래그먼트에서 #050209)이라 드로콜이 늘지 않는다(LongRopeLayer와 같은 방식).
// 피해·타이머는 여기 없다(읽기 전용 뷰).
// 2026-11-29(levelmini): 바닥에 놓인 공(굴림 끝 · 대장이 죽어 남은 공)은 behavior의 물리 공 세계(novel2.looseBalls,
// lib/looseBallPhysics.js)가 움직이고, 이 레이어는 대장 단계 0·1·2를 대장 자리에서, 바닥의 공은 그 세계에서 그린다.
// 2026-12-05(threemini): Stage 7 E112 붕어빵 리어카는 공 메시를 쓰지 않는다 — 같은 공 경로(든·겨눔·구름·바닥)를 두 번째
// InstancedMesh(lib/bungeoppangCartGeometry.js, 리어카 1개 = 드로콜 1, 없으면 visible=false)로 그린다. 리어카는 구르지 않고
// 진행 방향을 보고 서서 가며 바퀴만 돈다(셰이더 iWheel). 바닥의 리어카(물리 공 세계)도 리어카 모양이다.
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import ErrorBoundary from './ErrorBoundary.jsx'
import { MINI_ZOMBIES_URL } from './MiniZombieLayer.jsx'
import { enemyPool, enemySimulationRuntime } from '../lib/refs.js'
import { getToonGradient } from '../lib/toon.js'
import { getMiniZombieAssets } from '../lib/miniZombieGeometry.js'
import { createOutlineGeometry } from '../lib/projectileZombieShotGeometry.js'
import { E104_BALL_VISUAL, E112_CART_VISUAL, rollingBallInto } from '../lib/novelZombie2Wave3Visuals.js'
import { createBungeoppangCartGeometry, createBungeoppangCartMaterial } from '../lib/bungeoppangCartGeometry.js'
import { E112_CODE } from '../lib/novelZombie2Behavior.js'
import { rollQuaternionInto } from '../lib/looseBallPhysics.js'
import { SPAWN_REVEAL_MS } from './PooledEnemyVisuals.js'

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0)
const OUTLINE_RGB = [0x05 / 255, 0x02 / 255, 0x09 / 255]

function flipWinding(geometry) {
  for (const name of Object.keys(geometry.attributes)) {
    const attribute = geometry.attributes[name]
    const n = attribute.itemSize
    const a = attribute.array
    for (let tri = 0; tri < attribute.count; tri += 3) {
      for (let k = 0; k < n; k += 1) {
        const i1 = (tri + 1) * n + k; const i2 = (tri + 2) * n + k
        const t = a[i1]; a[i1] = a[i2]; a[i2] = t
      }
    }
  }
  return geometry
}

/**
 * 지름 1 단위 공(중심 원점) + 외곽선 껍질을 한 지오메트리로. source = GLB giantBall 소품(구 r 0.5, 바닥 y 0)·없으면 프리미티브 구.
 * aOutline: 몸통 0 / 껍질 1. 껍질 두께 = outlineWidth / 지름(인스턴스 배율 = 지름이라 월드 두께가 outlineWidth가 된다).
 */
export function createRollingBallGeometry(source, diameter = E104_BALL_VISUAL.radius * 2) {
  let body
  if (source) {
    body = source.clone()
    body.computeBoundingBox()
    const size = body.boundingBox.getSize(new THREE.Vector3())
    const centre = body.boundingBox.getCenter(new THREE.Vector3())
    body.translate(-centre.x, -centre.y, -centre.z)
    const s = 1 / Math.max(size.x, size.y, size.z)
    body.scale(s, s, s)
  } else {
    body = new THREE.SphereGeometry(0.5, 12, 8)
  }
  body = body.index ? body.toNonIndexed() : body
  body.deleteAttribute('normal')
  body.computeVertexNormals() // 면 법선(툰 단이 면마다 끊긴다 — 몸 레이어와 같은 처리)
  const hull = flipWinding(createOutlineGeometry(body, E104_BALL_VISUAL.outlineWidth / diameter))
  const flag = (geometry, value) => {
    geometry.setAttribute('aOutline', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count).fill(value), 1))
    if (!geometry.attributes.uv) geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2))
    return geometry
  }
  const merged = mergeGeometries([flag(body, 0), flag(hull, 1)], false)
  body.dispose(); hull.dispose()
  merged.computeBoundingSphere()
  return merged
}

export function createRollingBallMaterial(atlas) {
  const material = new THREE.MeshToonMaterial({ color: atlas ? 0xffffff : 0xd83a3a, map: atlas, emissive: 0xffffff, emissiveMap: atlas, emissiveIntensity: atlas ? 0.16 : 0, gradientMap: getToonGradient() })
  material.name = 'e104-rolling-ball-toon'
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aOutline;\nvarying float vBallOutline;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBallOutline = aOutline;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBallOutline;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
  if (vBallOutline > 0.5) gl_FragColor = vec4(${OUTLINE_RGB.map((v) => v.toFixed(4)).join(', ')}, 1.0);`)
  }
  material.customProgramCacheKey = () => 'e104-rolling-ball-v1'
  return material
}

const ball = { phase: 0, x: 0, z: 0, radius: 0, held: true, cart: false }
const pos = new THREE.Vector3(); const quat = new THREE.Quaternion(); const scl = new THREE.Vector3(); const mat = new THREE.Matrix4()
const euler = new THREE.Euler(0, 0, 0, 'YXZ')

/**
 * 굴림 상태(대장 슬롯마다 + 바닥 공 슬롯마다): 마지막으로 그린 공 중심·회전·세대(바닥 공은 공 id).
 * 리어카(E112): kind 1, yaw = 몸 방향, wheel = 바퀴 회전각(rad). 바닥 리어카는 lcart·lyaw·lwheel.
 */
export function createRollingBallState(capacity = 200, looseCapacity = 8) {
  return {
    x: new Float32Array(capacity), z: new Float32Array(capacity), q: new Float32Array(capacity * 4), generation: new Int32Array(capacity).fill(-1),
    lx: new Float32Array(looseCapacity), lz: new Float32Array(looseCapacity), lq: new Float32Array(looseCapacity * 4), lid: new Int32Array(looseCapacity),
    kind: new Uint8Array(capacity), yaw: new Float32Array(capacity), wheel: new Float32Array(capacity),
    lcart: new Uint8Array(looseCapacity), lyaw: new Float32Array(looseCapacity), lwheel: new Float32Array(looseCapacity),
  }
}

const TAU = Math.PI * 2
const wrapAngle = (a) => a - TAU * Math.round(a / TAU)

/**
 * 리어카 몸 방향·바퀴각을 이번 프레임 이동(dx, dz)만큼. facingYaw가 수이면(든 리어카) 대장 방향 그대로, 아니면 진행 방향으로
 * turnRate만큼 돈다 — 진행 방향이 몸 뒤쪽(90° 넘게)이면 돌아서지 않고 뒤로 굴러간다. 바퀴각 += 몸 앞 방향 이동 / 바퀴 반지름.
 * 이동 크기(몸 앞 방향 성분 절댓값)를 돌려준다. 한 프레임 3u 넘게 뛰면(판 리셋 등) 돌리지 않는다.
 */
export function stepCartPose(yaws, wheels, k, dx, dz, dt, facingYaw = NaN) {
  const C = E112_CART_VISUAL
  const dist = Math.hypot(dx, dz)
  const valid = dist > 1e-5 && dist < 3
  if (Number.isFinite(facingYaw)) {
    yaws[k] = facingYaw
  } else if (valid && dist > 1e-3) {
    let diff = wrapAngle(Math.atan2(dx, dz) - yaws[k])
    if (Math.abs(diff) > Math.PI / 2) diff = wrapAngle(diff + Math.PI)
    yaws[k] = wrapAngle(yaws[k] + diff * (1 - Math.exp(-C.turnRate * Math.max(0, dt))))
  }
  if (!valid) return 0
  const forward = dx * Math.sin(yaws[k]) + dz * Math.cos(yaws[k])
  wheels[k] = wrapAngle(wheels[k] + forward / C.wheelRadius)
  return Math.abs(forward)
}

// 리어카 인스턴스 1개: 서서(공처럼 통째로 돌지 않는다) 몸 방향 yaw, 움직이는 동안만 바퀴각에 맞춰 덜컹(위아래)·기우뚱(좌우).
function placeCart(cartMesh, slot, x, z, yaw, wheel, moved, scale) {
  const C = E112_CART_VISUAL
  const moving = moved > 1e-4
  euler.set(0, yaw, moving ? Math.sin(wheel * 1.5) * C.rattle : 0)
  quat.setFromEuler(euler)
  pos.set(x, moving ? Math.abs(Math.sin(wheel * 2)) * C.bounce : 0, z)
  scl.set(scale, scale, scale)
  cartMesh.setMatrixAt(slot, mat.compose(pos, quat, scl))
  const wheelAttr = cartMesh.geometry.attributes.iWheel
  if (wheelAttr) wheelAttr.array[slot] = wheel
}

/**
 * 풀의 E104 대장마다 공 1개, E112 치프마다 리어카 1개를 인스턴스 행렬로. 그린 공 + 리어카 개수를 돌려준다(테스트·GameCanvas 밖에서도 쓴다).
 * dt = 초(든 공이 따라붙는 보간). 구름·바닥 단계는 보간 없이 behavior 공 중심 그대로. cartMesh가 없으면 리어카는 그리지 않는다
 * (E112는 어떤 경우에도 공 메시로 그리지 않는다).
 */
export function syncRollingBalls(mesh, pool, runtime, state, dt = 1 / 60, clockSec = 0, cartMesh = null) {
  if (!mesh) return 0
  let count = 0
  const carts = { count: 0 }
  const V = E104_BALL_VISUAL
  const radius = V.radius
  if (pool) {
    const max = Math.min(state.generation.length - 1, Number.isInteger(pool.highestActive) ? pool.highestActive : state.generation.length - 1)
    for (let i = 0; i <= max; i += 1) {
      if (pool.active[i] !== 1) continue
      const isCart = pool.type[i] === E112_CODE
      if (pool.type[i] !== V.type && !isCart) continue
      if (isCart ? !cartMesh || carts.count >= cartMesh.instanceMatrix.count : count >= mesh.instanceMatrix.count) continue
      if (!(pool.spawnTimer[i] >= SPAWN_REVEAL_MS)) continue
      if (!rollingBallInto(ball, pool, i, runtime, clockSec)) continue
      if (ball.phase === 3 && runtime?.novel2?.looseBalls) continue // 바닥의 공(리어카)은 아래 물리 공 세계에서 그린다
      const generation = pool.generation ? pool.generation[i] : 0
      if (isCart) { syncCaptainCart(cartMesh, carts, pool, i, generation, state, dt); continue }
      const fresh = state.generation[i] !== generation || state.kind[i] !== 0
      let x = ball.x; let z = ball.z
      if (fresh) {
        state.generation[i] = generation
        state.kind[i] = 0
        state.q[i * 4] = 0; state.q[i * 4 + 1] = 0; state.q[i * 4 + 2] = 0; state.q[i * 4 + 3] = 1
      } else if (ball.held) {
        const k = 1 - Math.exp(-V.heldFollowRate * Math.max(0, dt))
        x = state.x[i] + (ball.x - state.x[i]) * k
        z = state.z[i] + (ball.z - state.z[i]) * k
      }
      // 굴림: 진행 방향(dx, dz)에 수직인 수평 축(위 × 진행)으로 dist / r. 한 프레임 3u 넘게 뛰면(판 리셋 등) 돌리지 않는다.
      if (!fresh) rollQuaternionInto(state.q, i * 4, x - state.x[i], z - state.z[i], radius)
      quat.fromArray(state.q, i * 4)
      state.x[i] = x; state.z[i] = z
      pos.set(x, radius, z); scl.set(radius * 2, radius * 2, radius * 2)
      mesh.setMatrixAt(count, mat.compose(pos, quat, scl))
      count += 1
    }
  }
  count = syncLooseBalls(mesh, runtime?.novel2?.looseBalls, state, count, radius, pool, cartMesh, carts, dt)
  mesh.count = count
  mesh.visible = count > 0
  if (count > 0) {
    mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, count * 16); mesh.instanceMatrix.needsUpdate = true
  }
  if (cartMesh) {
    cartMesh.count = carts.count
    cartMesh.visible = carts.count > 0
    if (carts.count > 0) {
      cartMesh.instanceMatrix.clearUpdateRanges(); cartMesh.instanceMatrix.addUpdateRange(0, carts.count * 16); cartMesh.instanceMatrix.needsUpdate = true
      const wheelAttr = cartMesh.geometry.attributes.iWheel
      if (wheelAttr) { wheelAttr.clearUpdateRanges(); wheelAttr.addUpdateRange(0, carts.count); wheelAttr.needsUpdate = true }
    }
  }
  return count + carts.count
}

// E112 치프의 리어카(든 0 · 겨눔 1 · 구름 2): 든 동안은 대장 방향 그대로 대장 앞에 따라붙고, 구를 때는 behavior 공 중심 그대로.
function syncCaptainCart(cartMesh, carts, pool, i, generation, state, dt) {
  const C = E112_CART_VISUAL
  let x = ball.x; let z = ball.z
  const fresh = state.generation[i] !== generation || state.kind[i] !== 1
  if (fresh) {
    state.generation[i] = generation
    state.kind[i] = 1
    state.yaw[i] = pool.yaw[i]
    state.wheel[i] = 0
    state.x[i] = x; state.z[i] = z
  } else if (ball.held) {
    const k = 1 - Math.exp(-E104_BALL_VISUAL.heldFollowRate * Math.max(0, dt))
    x = state.x[i] + (ball.x - state.x[i]) * k
    z = state.z[i] + (ball.z - state.z[i]) * k
  }
  const moved = fresh ? 0 : stepCartPose(state.yaw, state.wheel, i, x - state.x[i], z - state.z[i], dt, ball.held ? pool.yaw[i] : NaN)
  state.x[i] = x; state.z[i] = z
  placeCart(cartMesh, carts.count, x, z, state.yaw[i], state.wheel[i], moved, (ball.radius > 0 ? ball.radius : C.radius) / C.radius)
  carts.count += 1
}

// 바닥의 공(물리 세계): 새 공(id 다름)은 굴렸던 대장의 회전을 이어받는다(바닥에 놓이는 순간 무늬가 튀지 않게).
// 리어카에서 나온 바닥 공(출처 슬롯이 E112)은 리어카 메시로 — 몸 방향·바퀴각을 이어받아 밀리는 방향으로 바퀴가 돈다.
function syncLooseBalls(mesh, world, state, count, radius, pool = null, cartMesh = null, carts = { count: 0 }, dt = 1 / 60) {
  if (!world || !state.lid) return count
  const n = Math.min(world.capacity, state.lid.length)
  for (let k = 0; k < n; k += 1) {
    if (!world.active[k]) continue
    const x = world.x[k]; const z = world.z[k]
    if (!Number.isFinite(x + z)) continue
    let moved = 0
    if (state.lid[k] !== world.id[k]) {
      state.lid[k] = world.id[k]
      const src = world.source[k]
      const known = src >= 0 && src < state.generation.length && state.generation[src] >= 0
      state.lcart[k] = src >= 0 && (pool ? pool.type[src] === E112_CODE : known && state.kind[src] === 1) ? 1 : 0
      if (state.lcart[k]) {
        const inherit = known && state.kind[src] === 1
        state.lyaw[k] = inherit ? state.yaw[src] : 0
        state.lwheel[k] = inherit ? state.wheel[src] : 0
      } else if (known) {
        for (let c = 0; c < 4; c += 1) state.lq[k * 4 + c] = state.q[src * 4 + c]
      } else {
        state.lq[k * 4] = 0; state.lq[k * 4 + 1] = 0; state.lq[k * 4 + 2] = 0; state.lq[k * 4 + 3] = 1
      }
    } else if (state.lcart[k]) {
      moved = stepCartPose(state.lyaw, state.lwheel, k, x - state.lx[k], z - state.lz[k], dt)
    } else {
      rollQuaternionInto(state.lq, k * 4, x - state.lx[k], z - state.lz[k], radius)
    }
    state.lx[k] = x; state.lz[k] = z
    if (state.lcart[k]) {
      if (cartMesh && carts.count < cartMesh.instanceMatrix.count) {
        placeCart(cartMesh, carts.count, x, z, state.lyaw[k], state.lwheel[k], moved, 1)
        carts.count += 1
      }
      continue
    }
    if (count >= mesh.instanceMatrix.count) continue
    quat.fromArray(state.lq, k * 4)
    pos.set(x, radius, z); scl.set(radius * 2, radius * 2, radius * 2)
    mesh.setMatrixAt(count, mat.compose(pos, quat, scl))
    count += 1
  }
  return count
}

function RollingBallLayerInner({ resetKey }) {
  const gltf = useGLTF(MINI_ZOMBIES_URL, false, true)
  const mesh = useMemo(() => {
    const assets = getMiniZombieAssets(gltf?.scene, createOutlineGeometry)
    const atlas = assets?.map ?? null
    if (atlas) {
      // 몸 레이어와 같은 아틀라스 설정(같은 텍스처 객체 — 어느 레이어가 먼저 마운트돼도 같은 값).
      atlas.colorSpace = THREE.SRGBColorSpace; atlas.flipY = false
      atlas.magFilter = THREE.NearestFilter; atlas.minFilter = THREE.NearestFilter; atlas.generateMipmaps = false
      atlas.needsUpdate = true
    }
    const m = new THREE.InstancedMesh(createRollingBallGeometry(assets?.raw?.props?.giantBall ?? null), createRollingBallMaterial(atlas), E104_BALL_VISUAL.capacity)
    m.name = 'e104-rolling-ball'
    m.frustumCulled = false
    m.renderOrder = 2
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    for (let i = 0; i < E104_BALL_VISUAL.capacity; i += 1) m.setMatrixAt(i, ZERO)
    m.count = 0
    // 처음 두 프레임은 0개인 채로 보이게 둔다(스테이지 진입 셰이더 프리웜 — LongRopeLayer와 같다).
    m.visible = true
    return m
  }, [gltf])
  // E112 붕어빵 리어카: 공과 다른 메시(정점 색 툰 + 외곽선 껍질 + 셰이더 바퀴). GLB가 필요 없다.
  const cartMesh = useMemo(() => {
    const m = new THREE.InstancedMesh(createBungeoppangCartGeometry(E112_CART_VISUAL.capacity), createBungeoppangCartMaterial(), E112_CART_VISUAL.capacity)
    m.name = 'e112-bungeoppang-cart'
    m.frustumCulled = false
    m.renderOrder = 2
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    for (let i = 0; i < E112_CART_VISUAL.capacity; i += 1) m.setMatrixAt(i, ZERO)
    m.count = 0
    m.visible = true // 처음 두 프레임 셰이더 프리웜(공과 같다)
    return m
  }, [])
  const state = useMemo(() => createRollingBallState(), [])
  const frame = useRef(0)
  useEffect(() => () => { mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose() }, [mesh])
  useEffect(() => () => { cartMesh.geometry.dispose(); cartMesh.material.dispose(); cartMesh.dispose() }, [cartMesh])
  useLayoutEffect(() => { mesh.count = 0; cartMesh.count = 0; state.generation.fill(-1); state.kind.fill(0); state.lid.fill(0) }, [mesh, cartMesh, state, resetKey])
  useFrame((_, dt) => {
    frame.current += 1
    const ms = enemySimulationRuntime?.novel2?.clockMs
    const drawn = syncRollingBalls(mesh, enemyPool, enemySimulationRuntime, state, dt, Number.isFinite(ms) ? ms * 0.001 : 0, cartMesh)
    if (drawn === 0 && frame.current <= 2) { mesh.visible = true; cartMesh.visible = true }
  })
  return (
    <>
      <primitive object={mesh} />
      <primitive object={cartMesh} />
    </>
  )
}

// GLB를 기다리는 동안·실패해도 다른 장면 요소는 기다리지 않는다(MiniZombieLayer와 같은 경계).
export default function RollingBallLayer(props) {
  return (
    <ErrorBoundary fallback={null}>
      <Suspense fallback={null}>
        <RollingBallLayerInner {...props} />
      </Suspense>
    </ErrorBoundary>
  )
}
