// 버스 판 노점 3개 — 그림(2026-12-12 Terry 「버스게임에 노점 3개정도 배치하고 버스가 받으면 뿌서지게 만들어」, threemini).
// 규칙(자리·닿으면 부서짐·좀비 막기)은 lib/busRampage.js의 순수 시뮬레이션(sim.stalls · stallBroken · stallHitVX/VZ)이 정한다. 여기는 그림만.
//
// 모델은 본편 것을 그대로 쓴다(새 모델 없음):
//  - 'mascot' = 스7 마을 붕어빵 노점(시안 3, bungeoppangStallModel createMascotStall) — 본편 스7과 같은 자리·같은 방향. 주인·의자 없음.
//  - 'classic' = 스3·스6 붕어빵 리어카(시안 1, bungeoppangClassicCartModel createClassicCart) — 카운터가 카메라 쪽. 주인·의자 없음.
// 부서짐 = 본편과 같은 잔해 자세(스7 노점: 몸·차양 접히고 큰 붕어빵 간판이 바닥으로 / 리어카: poseClassicCart 잔해 — 납작한 몸 위에 차양 천)
//  + 본편과 같은 툰 파편 상자(같은 색 묶음: createDebrisMesh · createClassicCartDebrisMesh, 외곽선 없음)
//  + 본편 붕어빵 탄 메시(createFishShotMesh)를 '쏟아지는 붕어빵'으로 재사용 + 노점 김 메시를 회색 먼지로 한 번(본편과 같은 연출).
//  버스와 달리 파편은 버스가 달리던 쪽으로 버스 속도에 비례해 날아가고, 돌며 떨어져 튀고 눕고, 1.45초부터 줄어들어 2초에 사라진다.
//  잔해(납작한 몸·떨어진 간판)는 판 끝까지 바닥에 낮게 남는다(본편과 같다 — 버스·좀비를 막지 않는다).
// 갈아타기 연기: 노란 학원 버스 ↔ 마을버스를 갈아탄 자리에 흰 김 한 번(0.6초, 노점 김과 같은 메시 종류).
//
// 할당·컴파일: 노점 3개 · 파편 풀(노점마다 22조각 + 붕어빵 6개) · 먼지 · 갈아타기 연기 전부 마운트 때 만든다. 판 동안 버퍼가 자라지 않는다.
// 파편·연기 메시는 처음엔 보이는 채로(크기 0) 두어 BusRampageScene의 미리 컴파일(gl.compile)이 셰이더를 함께 만들고, 첫 프레임부터 감춘다.
// 새 판(새 sim)이면 셋 다 멀쩡한 자세로 되돌린다. 끝난 판이 다시 마운트되면 부서진 것은 잔해 자세로 바로 보인다. 매 프레임 할당 없음.
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import {
  BUNGEOPPANG_STALL_YAW, MASCOT_SIGN_PIVOT, MASCOT_STALL_BONES, animateSteam, createDebrisMesh, createFishShotMesh, createMascotStall,
  createSteamMesh, disposeStallObject, localToWorld,
} from './expansion/bungeoppangStallModel.js'
import {
  CLASSIC_CART_MODEL_OFFSET, classicCartLocalToWorld, createClassicCart, createClassicCartDebrisMesh, poseClassicCart,
} from './expansion/bungeoppangClassicCartModel.js'

export const BUS_STALL_DEBRIS_PER_STALL = 22
export const BUS_STALL_GOODS_PER_STALL = 6
export const BUS_STALL_PIECE_LIFE_SEC = 2
export const BUS_STALL_PIECE_FADE_SEC = 1.45 // 이때부터 줄어들어 LIFE에 0
export const BUS_STALL_DUST_SEC = 0.9
export const BUS_SWITCH_PUFF_SEC = 0.6
const GRAVITY = 12
const DUST_COLOR = '#B9B2A6'
const DUST_EMISSIVE = '#8E877C'

function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

function makePool(mesh, n) {
  return {
    mesh, n, pos: new Float32Array(n * 3), vel: new Float32Array(n * 3), rot: new Float32Array(n * 3), spin: new Float32Array(n * 3),
    size: new Float32Array(n * 3), t0: new Float32Array(n).fill(-1), resting: new Uint8Array(n), active: true,
  }
}
const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _s = new THREE.Vector3()
const _zero = new THREE.Vector3(0, 0, 0)
function hidePool(pool) {
  pool.t0.fill(-1); pool.resting.fill(0)
  _m.compose(_p.set(0, -10, 0), _q.identity(), _zero)
  for (let i = 0; i < pool.n; i += 1) pool.mesh.setMatrixAt(i, _m)
  pool.mesh.instanceMatrix.needsUpdate = true
}

/** 노점 정의(board.stalls) → 장면 묶음. 테스트가 직접 부른다(렌더러 없이). */
export function buildBusRampageStalls(stalls) {
  const root = new THREE.Group(); root.name = 'bus-rampage-stalls'
  const nMascot = stalls.filter((s) => s.model === 'mascot').length
  const nClassic = stalls.length - nMascot
  const mascotDebris = createDebrisMesh(Math.max(1, nMascot * BUS_STALL_DEBRIS_PER_STALL))
  const classicDebris = createClassicCartDebrisMesh(Math.max(1, nClassic * BUS_STALL_DEBRIS_PER_STALL))
  const goods = createFishShotMesh(Math.max(1, stalls.length * BUS_STALL_GOODS_PER_STALL))
  goods.name = 'bus-stall-goods'
  const pools = { mascot: makePool(mascotDebris, mascotDebris.count), classic: makePool(classicDebris, classicDebris.count), goods: makePool(goods, goods.count) }
  for (const pool of Object.values(pools)) { hidePool(pool); pool.mesh.visible = true; root.add(pool.mesh) }
  let mi = 0, ci = 0
  const entries = stalls.map((def, i) => {
    const mascot = def.model === 'mascot'
    const stall = mascot ? createMascotStall({ skinned: true, withStool: false }) : createClassicCart({ skinned: true, withStool: false })
    stall.name = `bus-stall-${def.id}`
    let yaw, origin
    if (mascot) {
      // 본편 스7과 같은 놓임(createBungeoppangStallScene): 노점 앞면이 사각형 서쪽 끝, 골목을 본다.
      yaw = BUNGEOPPANG_STALL_YAW
      origin = { x: def.x - def.halfX + 0.65, z: def.z - 0.1 }
    } else {
      yaw = def.yaw ?? 0
      origin = classicCartLocalToWorld({ x: def.x, z: def.z }, yaw, CLASSIC_CART_MODEL_OFFSET[0], CLASSIC_CART_MODEL_OFFSET[1], { x: 0, z: 0 })
    }
    stall.position.set(origin.x, 0, origin.z); stall.rotation.y = yaw
    root.add(stall)
    const ud = stall.userData
    const steam = ud.steamMesh
    const steamBase = {
      color: steam.material.color.clone(), emissive: steam.material.emissive.clone(),
      sources: steam.userData.sources.map((s) => ({ p: [...s.p], rise: s.rise, size: s.size, drift: s.drift ? [...s.drift] : null })),
    }
    const pool = mascot ? pools.mascot : pools.classic
    const boxStart = (mascot ? mi++ : ci++) * BUS_STALL_DEBRIS_PER_STALL
    return {
      def, index: i, model: def.model, stall, ud, yaw, origin, steamBase,
      bones: mascot ? ud.body.userData.skeleton.bones : ud.bones,
      pool, boxStart, goodsStart: i * BUS_STALL_GOODS_PER_STALL, breakT: -1,
    }
  })
  // 갈아타기 연기(노점 김과 같은 메시 종류, 흰 김). 소스 4개가 가운데 둘레에서 피어오른다.
  const puffSources = [0, 1, 2, 3].map((k) => {
    const a = (k / 4) * Math.PI * 2 + 0.4
    return { p: [Math.cos(a) * 0.55, 0.3, Math.sin(a) * 0.55], rise: 0.9, size: 0.34, speed: 1, phase: k * 0.17, drift: [Math.cos(a) * 0.7, 0, Math.sin(a) * 0.7] }
  })
  const puff = createSteamMesh(puffSources, { color: '#F2EFE8', opacity: 0.9 })
  puff.name = 'bus-switch-puff'
  animateSteam(puff, 0.3)
  root.add(puff)
  const L = { root, entries, pools, puff, puffT0: -1, sim: null, seen: new Uint8Array(stalls.length), seenSwitch: 0, t: 0, first: true }
  for (const e of entries) poseWhole(L, e)
  return L
}

// ── 자세 ─────────────────────────────────────────────────────────────────────────────
function restoreSteam(e) {
  const steam = e.ud.steamMesh
  steam.material.color.copy(e.steamBase.color); steam.material.emissive.copy(e.steamBase.emissive)
  const srcs = steam.userData.sources
  for (let i = 0; i < srcs.length; i += 1) {
    const b = e.steamBase.sources[i]
    srcs[i].p[0] = b.p[0]; srcs[i].p[1] = b.p[1]; srcs[i].p[2] = b.p[2]
    srcs[i].rise = b.rise; srcs[i].size = b.size
    if (b.drift && srcs[i].drift) { srcs[i].drift[0] = b.drift[0]; srcs[i].drift[1] = b.drift[1]; srcs[i].drift[2] = b.drift[2] }
  }
  steam.visible = true
}
function poseWhole(L, e) {
  e.breakT = -1
  restoreSteam(e)
  const ud = e.ud
  if (e.model === 'mascot') {
    const b = e.bones
    b[MASCOT_STALL_BONES.base].scale.setScalar(1); b[MASCOT_STALL_BONES.base].rotation.set(0, 0, 0)
    b[MASCOT_STALL_BONES.awning].scale.setScalar(1); b[MASCOT_STALL_BONES.awning].rotation.set(0, 0, 0)
    b[MASCOT_STALL_BONES.signPost].scale.setScalar(1)
    b[MASCOT_STALL_BONES.sign].position.fromArray(MASCOT_SIGN_PIVOT); b[MASCOT_STALL_BONES.sign].rotation.set(0, 0, 0)
    if (ud.glass) ud.glass.visible = true
    if (ud.sign) ud.sign.visible = true
    ud.glow.visible = true; ud.pool.visible = true
  } else {
    poseClassicCart(e.stall, {})
  }
  animateSteam(ud.steamMesh, L.t, 2)
}
const smooth = (a, b, k) => a + (b - a) * k
// bt = 부서진 뒤 흐른 초(큰 값 = 잔해로 다 내려앉은 자세).
function poseBroken(e, bt) {
  const ud = e.ud
  if (e.model === 'mascot') {
    // 본편 스7(VillageBungeoppangStall poseStall)과 같은 잔해: 몸·차양 접힘, 큰 붕어빵 간판이 앞으로 떨어져 바닥에 눕는다(0.45초, 끝에 작게 튐).
    const b = e.bones
    b[MASCOT_STALL_BONES.base].scale.setScalar(1e-4); b[MASCOT_STALL_BONES.awning].scale.setScalar(1e-4)
    b[MASCOT_STALL_BONES.signPost].scale.setScalar(1e-4)
    const k = Math.min(1, bt / 0.45); const fall = k * k
    const bounce = bt > 0.45 && bt < 0.75 ? Math.sin((bt - 0.45) / 0.3 * Math.PI) * 0.06 : 0
    b[MASCOT_STALL_BONES.sign].position.set(0, smooth(1.74, 0.08, fall) + bounce, smooth(0.1, 0.62, fall))
    b[MASCOT_STALL_BONES.sign].rotation.set(smooth(0, -0.95, fall), 0, smooth(0, 0.32, fall))
    if (ud.glass) ud.glass.visible = false
    if (ud.sign) ud.sign.visible = false
    ud.glow.visible = false; ud.pool.visible = false
  } else {
    poseClassicCart(e.stall, { breakSec: bt })
  }
  // 먼지(김 메시를 회색으로, 0.9초)
  const steam = ud.steamMesh
  if (bt < BUS_STALL_DUST_SEC) {
    steam.visible = true
    animateSteam(steam, bt * 2.2 + 0.3)
  } else steam.visible = false
}

// ── 부서짐 ───────────────────────────────────────────────────────────────────────────
const _w = { x: 0, z: 0 }
function launchPiece(pool, idx, now, x, y, z, vx, vy, vz, sx, sy, sz, seed) {
  const j = idx * 3
  pool.pos[j] = x; pool.pos[j + 1] = y; pool.pos[j + 2] = z
  pool.vel[j] = vx; pool.vel[j + 1] = vy; pool.vel[j + 2] = vz
  for (let k = 0; k < 3; k += 1) { pool.rot[j + k] = hash(seed * 13 + k) * 6.28; pool.spin[j + k] = (hash(seed * 17 + k) - 0.5) * 18 }
  pool.size[j] = sx; pool.size[j + 1] = sy; pool.size[j + 2] = sz
  pool.t0[idx] = now; pool.resting[idx] = 0
}
function breakEntry(L, e, vx, vz) {
  const now = L.t
  e.breakT = now
  const steam = e.ud.steamMesh
  steam.material.color.set(DUST_COLOR); steam.material.emissive.set(DUST_EMISSIVE)
  for (const src of steam.userData.sources) { src.p[1] = 0.25; src.rise = 0.6; src.size = 0.32; if (src.drift) src.drift[2] = 0.4 }
  const sp = Math.hypot(vx, vz)
  // 날아가는 쪽 = 버스가 달리던 쪽(멈춰 서서 닿았으면 노점 바깥쪽으로만).
  const dx = sp > 0.5 ? vx / sp : 0, dz = sp > 0.5 ? vz / sp : 0
  const push = Math.max(sp, 3)
  const base = e.index * 97
  for (let i = 0; i < BUS_STALL_DEBRIS_PER_STALL; i += 1) {
    const h = (k) => hash(base + i * 7.3 + k * 1.91)
    localToWorld(e.origin, e.yaw, -0.9 + 1.8 * h(1), -0.45 + 0.9 * h(2), _w)
    const ox = _w.x - e.origin.x, oz = _w.z - e.origin.z, ol = Math.hypot(ox, oz) || 1
    const fwd = push * (0.45 + 0.5 * h(3)), out = 0.7 + 1.0 * h(4)
    const kind = i % 5
    const [sx, sy, sz] = kind === 0 ? [0.42, 0.06, 0.14] : kind === 1 ? [0.3, 0.06, 0.3] : kind === 2 ? [0.16, 0.16, 0.16] : kind === 3 ? [0.34, 0.05, 0.2] : [0.22, 0.1, 0.12]
    launchPiece(e.pool, e.boxStart + i, now, _w.x, 0.35 + 1.3 * h(5), _w.z,
      dx * fwd + (ox / ol) * out, 2.6 + 1.8 * h(6), dz * fwd + (oz / ol) * out, sx, sy, sz, base + i)
  }
  const goods = L.pools.goods
  for (let i = 0; i < BUS_STALL_GOODS_PER_STALL; i += 1) {
    const h = (k) => hash(base + 500 + i * 5.7 + k * 2.31)
    localToWorld(e.origin, e.yaw, -0.6 + 1.2 * h(1), -0.1 + 0.4 * h(2), _w)
    const ox = _w.x - e.origin.x, oz = _w.z - e.origin.z, ol = Math.hypot(ox, oz) || 1
    const fwd = push * (0.5 + 0.5 * h(3)), out = 1.0 + 1.0 * h(4)
    const s = 1 + 0.3 * h(7)
    launchPiece(goods, e.goodsStart + i, now, _w.x, 0.95 + 0.3 * h(5), _w.z,
      dx * fwd + (ox / ol) * out, 3.2 + 1.6 * h(6), dz * fwd + (oz / ol) * out, s, s, s, base + 500 + i)
  }
}

// 파편 풀 한 프레임: 중력·튀기·눕기, FADE부터 줄어들어 LIFE에 사라진다. 반환 = 살아 있는 조각이 있는가.
function stepPool(pool, now, dt, flat) {
  let any = false
  for (let i = 0; i < pool.n; i += 1) {
    if (pool.t0[i] < 0) continue
    const age = now - pool.t0[i]
    const j = i * 3
    if (age >= BUS_STALL_PIECE_LIFE_SEC) {
      pool.t0[i] = -1
      pool.mesh.setMatrixAt(i, _m.compose(_p.set(0, -10, 0), _q.identity(), _zero))
      continue
    }
    any = true
    const half = flat ? 0.06 : pool.size[j + 1] * 0.5
    if (!pool.resting[i]) {
      pool.vel[j + 1] -= GRAVITY * dt
      pool.pos[j] += pool.vel[j] * dt; pool.pos[j + 1] += pool.vel[j + 1] * dt; pool.pos[j + 2] += pool.vel[j + 2] * dt
      for (let k = 0; k < 3; k += 1) pool.rot[j + k] += pool.spin[j + k] * dt
      if (pool.pos[j + 1] <= half) {
        pool.pos[j + 1] = half
        if (Math.abs(pool.vel[j + 1]) < 1.2) {
          pool.resting[i] = 1
          pool.rot[j] = 0; pool.rot[j + 2] = 0 // 납작한 면이 아래로 눕는다
        } else {
          pool.vel[j + 1] *= -0.32; pool.vel[j] *= 0.55; pool.vel[j + 2] *= 0.55
          for (let k = 0; k < 3; k += 1) pool.spin[j + k] *= 0.5
        }
      }
    }
    const fade = age < BUS_STALL_PIECE_FADE_SEC ? 1 : Math.max(0, 1 - (age - BUS_STALL_PIECE_FADE_SEC) / (BUS_STALL_PIECE_LIFE_SEC - BUS_STALL_PIECE_FADE_SEC))
    _q.setFromEuler(_e.set(pool.rot[j], pool.rot[j + 1], pool.rot[j + 2]))
    _p.set(pool.pos[j], pool.pos[j + 1] - (1 - fade) * half, pool.pos[j + 2])
    _s.set(pool.size[j] * fade, pool.size[j + 1] * fade, pool.size[j + 2] * fade)
    pool.mesh.setMatrixAt(i, _m.compose(_p, _q, _s))
  }
  if (any || pool.active) pool.mesh.instanceMatrix.needsUpdate = true
  pool.active = any
  pool.mesh.visible = any
  return any
}

/** sim과 맞추기 + 한 프레임. sim이 바뀌면(새 판) 멀쩡한 자세로 되돌린다. 할당 없음. */
export function stepBusRampageStalls(L, sim, delta) {
  const dt = Math.min(Math.max(0, Number(delta) || 0), 0.1)
  L.t += dt
  if (sim && L.sim !== sim) {
    L.sim = sim
    for (const pool of Object.values(L.pools)) hidePool(pool)
    L.puffT0 = -1
    for (const e of L.entries) {
      const broken = sim.stallBroken[e.index] === 1
      L.seen[e.index] = broken ? 1 : 0
      if (broken) { restoreSteam(e); e.breakT = L.t - 60; poseBroken(e, 60) } else poseWhole(L, e)
    }
    L.seenSwitch = sim.switchCount
  }
  if (sim) {
    for (const e of L.entries) {
      if (sim.stallBroken[e.index] && !L.seen[e.index]) { L.seen[e.index] = 1; breakEntry(L, e, sim.stallHitVX[e.index], sim.stallHitVZ[e.index]) }
    }
    if (sim.switchCount !== L.seenSwitch) {
      L.seenSwitch = sim.switchCount
      L.puff.position.set(sim.switchX, 0, sim.switchZ)
      L.puffT0 = L.t
    }
  }
  for (const e of L.entries) {
    if (e.breakT >= 0) poseBroken(e, L.t - e.breakT)
    else animateSteam(e.ud.steamMesh, L.t, 2)
  }
  stepPool(L.pools.mascot, L.t, dt, false)
  stepPool(L.pools.classic, L.t, dt, false)
  stepPool(L.pools.goods, L.t, dt, true)
  const pa = L.puffT0 >= 0 ? L.t - L.puffT0 : Infinity
  if (pa < BUS_SWITCH_PUFF_SEC) {
    L.puff.visible = true
    L.puff.material.opacity = 0.9 * (1 - pa / BUS_SWITCH_PUFF_SEC)
    animateSteam(L.puff, 0.25 + pa * 1.6)
  } else L.puff.visible = false
  L.first = false
  return L
}

export function disposeBusRampageStalls(L) {
  if (!L) return
  disposeStallObject(L.root)
  L.root.removeFromParent()
}

/** <BusRampageStalls runner={BusRampageScene 러너(runner.sim을 매 프레임 읽는다)} stalls={board.stalls} /> — 장면의 useFrame(−1) 뒤에 돈다. */
export default function BusRampageStalls({ runner, stalls }) {
  const L = useMemo(() => buildBusRampageStalls(stalls), [stalls])
  useEffect(() => () => disposeBusRampageStalls(L), [L])
  useFrame((_, delta) => { stepBusRampageStalls(L, runner.sim, delta) })
  return <primitive object={L.root} dispose={null} />
}
