// B04 주방장(S4) 공격 소품 — plan_v2 W2 (W:/ezs-work/wf1212/out/bossprops/plan_v2.md).
//
// 읽는 ref(props.refs, bossPropRefs.js): b04NextIngredientRef { kind, fireCount } · b04SoupBlastRef · soupChainRef ·
//   panFanRef · panEggsRef · chefPhaseRef · chefTelegraphElapsedRef · chargeStateRef · chargeStateElapsedRef · groupRef · enemyAgeMsRef.
// 월드 소품 props: refs, soupBlast(Enemy의 b04SoupBlastVisual { phase, circles }), stageId.
// 공통 규칙(plan_v2): 그림만 · useFrame 할당 0 · Math.random 금지 · enemyProjectilePool 불변 · collider 없음.
//
// 재질: 전부 던진 재료와 "같은 재질 객체"(lib/chefIngredientMaterials.js — MeshToon vertexColors + BackSide 외곽선 헐)를 쓰는
// InstancedMesh다 → 새 셰이더 프로그램 0개(그 프로그램은 PooledEnemyProjectileLayer가 스테이지 진입 때 이미 예열된다).
// 유일한 예외는 국자 그림자(텔레그래프와 같은 MeshBasic 플래그) — BossPropShaderPrewarm stage4 줄이 같은 설정의 스텁을 붙인다.
//
// ① 포격(Phase 1): 오른손에 "다음 재료"(b04NextIngredientRef.kind — 카운터를 ++ 없이 읽은 값)를 든다(월드 크기 = 던진 재료 3배, 외곽선 1.08).
//    fireCount가 바뀐 프레임에 손 재료가 사라진다 = 그 발사체가 PooledEnemyProjectileLayer에 처음 그려지는 프레임
//    (둘 다 Enemy 판정 useFrame보다 먼저 돈다 — 월드 소품이 표본을 떠 두고 손 소품이 읽는다). 220ms 뒤 다음 재료가 260ms 동안 커진다.
//    2026-12-13 QA: 손 재료가 팔 끝(앞·위 약 0.5u)에 있어 발사체가 몸 가운데에서 나타나며 튀어 보였다. Enemy.jsx 발사 지점 = 보스 RigidBody 원점
//    (= refs.groupRef 원점, 높이 t.y)이므로 손 재료를 그 높이의 배 바로 앞(B04_HELD_LAUNCH_FORWARD)에 세워 든다(오른팔은 B04_INGREDIENT_HOLD_POSE).
//    방향 = 보스 정면 yaw로 똑바로 세움 — 발사체 첫 프레임(lib/chefIngredientSpin applyChefIngredientLaunchSpin)과 같은 자세라 손 → 발사체가 이어진다.
// ② 격노 전환(CHEF_TELEGRAPH)·격노 돌진(Phase 2 warn/charge): 오른손에 식칼(재료 식칼 지오메트리, 월드 2.4배, 외곽선 1.08)을 앞으로 겨눈다.
//    칼끝은 보스 중심에서 약 0.98u(외곽선 포함 약 1.0u) — 돌진 판정 거리 0.72u + 0.3u 한도 안.
//    팔 자세는 ZombieMesh가 같은 조건(isB04KnifeAimActive)으로 B04_KNIFE_AIM_POSE를 쓴다.
// ③ 국물 대폭발(HP 50%, 원 ≤3 동시)·국물 연쇄(Phase 2, 원 3개 0.4초 간격): 바닥 채움 원은 그대로 두고, 원 위에 띄운 거품·파 조각(외곽선 없음),
//    원 안 그림자(반지름 ≤0.55) → 폭발 150ms 전부터 큰 국자(바닥 면 반지름 ≤ 0.85 < 판정 1.1, 외곽선 1.08)가 떨어져 폭발 시각에 착지,
//    폭발 250ms 동안 짧고 넓은 국물 튐(불투명, 판정 반지름 안). 국자 풀 6(대폭발 3 + 연쇄 3).
//    시각은 판정과 같은 값: 대폭발 B04_SOUP_BLAST_TELEGRAPH_MS(1200)·EXPLOSION_MS(250), 연쇄 getB04SoupChainExplodeMs(i) = i·400 + 1200.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { CHEF_PHASE1, CHEF_PHASE2, CHEF_TELEGRAPH } from '../../lib/chefBossPhase.js'
import { B04_SOUP_BLAST_EXPLOSION_MS, B04_SOUP_BLAST_RADIUS, B04_SOUP_BLAST_TELEGRAPH_MS } from '../../lib/b04SoupBlast.js'
import {
  B04_SOUP_CHAIN_COUNT, B04_SOUP_CHAIN_EXPLOSION_MS, B04_SOUP_CHAIN_STEP_MS, B04_SOUP_CHAIN_TELEGRAPH_MS, getB04SoupChainExplodeMs,
} from '../../lib/b04SoupChain.js'
import { CHEF_INGREDIENT_KINDS, ENEMY_PROJECTILE_KIND_KNIFE, chefIngredientKindAt } from '../../lib/enemyProjectilePool.js'
import { createChefIngredientGeometries } from '../../lib/chefIngredientGeometry.js'
import { getChefIngredientMaterials } from '../../lib/chefIngredientMaterials.js'

const NON_TUNABLE = Object.freeze({ studioNonTunable: true, studioNonFocusable: true })
const noRaycast = () => null

// 단단한 소품 외곽선 = 던진 재료 외곽선(PooledEnemyProjectileLayer CHEF_INGREDIENT_OUTLINE_SCALE)과 같은 1.08(인스턴스 행렬 배율).
export const B04_PROP_OUTLINE = 1.08
// 손 재료 월드 크기 = 던진 재료(CHEF_INGREDIENT_VISUAL_SCALE 3) — 손에서 나간 그 재료다.
export const B04_HELD_INGREDIENT_SCALE = 3
// 식칼 월드 2.4배: 칼끝 = 주먹 0.586u(chefFistR 로컬 y −0.66 × 보스 배율 0.888, 팔 −1.52rad) + (손잡이 0.048 + 칼날 0.1155) × 2.4
//   = 약 0.978u(외곽선 1.08 포함 약 1.0u). B04 Phase 2 돌진 판정은 중심 거리 getChargeHitDistance = 0.36 × 4/3 × 1.5 = 0.72u(Enemy.jsx)
//   → 칼끝이 판정 + 0.3u(1.02u) 안에 머문다. 4배였을 때는 약 1.24u로 한도를 넘었다.
export const B04_HELD_KNIFE_SCALE = 2.4
export const B04_HELD_REGROW_DELAY_MS = 220
export const B04_HELD_REGROW_MS = 260
// 격노 식칼 겨누기: 오른팔을 정면 수평(−π/2 근처)으로, 살짝 안쪽.
export const B04_KNIFE_AIM_POSE = Object.freeze({ armX: -1.52, armZ: -0.06 })
// 포격 손 재료 = 발사 지점 바로 앞: 보스 원점(발사 높이 t.y) 기준 정면 0.30u(앞치마 앞면 ≈ 0.30u — 재료 절반이 배 앞으로 보인다).
// 발사체는 원점(몸 안)에서 나와 이 자리를 지나 날아가므로 손에서 사라진 재료가 같은 자리에서 다시 나온다(옆·위로 튀지 않는다).
export const B04_HELD_LAUNCH_FORWARD = 0.3
// 포격 중 오른팔: 주먹이 배 앞 재료 오른쪽 옆에 오게(어깨 (0.53, 0.61, 0) → 주먹 ≈ (0.31, 0.12, 0.38) chefRoot 단위).
export const B04_INGREDIENT_HOLD_POSE = Object.freeze({ armX: -0.66, armZ: -0.34 })
// chefFistR(팔 로컬 y −0.66, 높이 0.23). 재료 지오메트리 반지름 약 0.085, 식칼 손잡이 중심 y −0.048(뒤집으면 +0.048).
const B04_FIST_Y = -0.66
const B04_FIST_HALF = 0.115
const INGREDIENT_GEO_RADIUS = 0.085
const KNIFE_GRIP_GEO_Y = 0.048
const KNIFE_GEO_INDEX = CHEF_INGREDIENT_KINDS.indexOf(ENEMY_PROJECTILE_KIND_KNIFE)

export const B04_LADLE_LEAD_MS = 150
export const B04_LADLE_DROP_HEIGHT = 2.6
export const B04_SOUP_PROP_SLOTS = 6 // 국자 풀 6 = 대폭발 원 3 + 연쇄 원 3
export const B04_SOUP_BLAST_SLOTS = 3
export const B04_BUBBLES_PER_SLOT = 5
export const B04_SCALLIONS_PER_SLOT = 3
export const B04_SPLASH_PER_SLOT = 8
export const B04_SHADOW_MIN_RADIUS = 0.18
export const B04_SHADOW_MAX_RADIUS = 0.55
// 국물 튐 방울 최대 거리(원 중심 기준) — 판정 반지름(1.1) 안.
export const B04_SPLASH_MAX_RADIUS = 1.02
const LADLE_SQUASH_MS = 90
const LADLE_SHRINK_MS = 80

// ── 결정론적 해시(Math.random 금지 — 흩뿌림은 (슬롯, i, 원 좌표) 해시) ─────────────────
export function hashB04Prop(a, b, c) {
  let h = Math.imul((a | 0) + 0x9e3779b1, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35) ^ Math.imul((c | 0) + 0x27d4eb2f, 0x165667b1)
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  h ^= h >>> 12
  h = Math.imul(h, 0x297a2d39)
  h ^= h >>> 15
  return (h >>> 0) / 4294967296
}

// ── vertex color 지오메트리(재료 재질 규약: 파트별 색을 정점에 굽는다) ─────────────────
const _paint = new THREE.Color()
function paint(geometry, hex) {
  _paint.setHex(hex)
  const count = geometry.attributes.position.count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 1) {
    colors[i * 3] = _paint.r
    colors[i * 3 + 1] = _paint.g
    colors[i * 3 + 2] = _paint.b
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}

function part(geometry, hex, { x = 0, y = 0, z = 0, rx = 0, rz = 0, sy = 1 } = {}) {
  if (sy !== 1) geometry.scale(1, sy, 1)
  if (rx !== 0) geometry.rotateX(rx)
  if (rz !== 0) geometry.rotateZ(rz)
  if (x !== 0 || y !== 0 || z !== 0) geometry.translate(x, y, z)
  return paint(geometry, hex)
}

function merge(parts) {
  const merged = mergeGeometries(parts, false)
  parts.forEach((geometry) => geometry.dispose())
  if (!merged) throw new Error('B04 prop geometry merge failed')
  merged.computeVertexNormals()
  return merged
}

const LADLE_BOWL_RADIUS = 0.58
const LADLE_HANDLE_TILT = 0.26
const LADLE_HANDLE_LENGTH = 1.35
const LADLE_HANDLE_FOOT = Object.freeze([0.42, 0.22])

/** 큰 국자(월드 단위, 원점 = 엎어진 국자 밥그릇 바닥 중심). 국물을 내리치므로 밥그릇이 아래를 향한다. 바닥 면 반지름 ≈ 0.85. */
export function createB04LadleGeometry() {
  const [footX, footY] = LADLE_HANDLE_FOOT
  const sin = Math.sin(LADLE_HANDLE_TILT)
  const cos = Math.cos(LADLE_HANDLE_TILT)
  const along = (d) => ({ x: footX + d * sin, y: footY + d * cos, rz: -LADLE_HANDLE_TILT })
  return merge([
    part(new THREE.SphereGeometry(LADLE_BOWL_RADIUS, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xc9d1da, { sy: 0.55 }),
    part(new THREE.CircleGeometry(LADLE_BOWL_RADIUS, 16), 0x9aa5b3, { rx: Math.PI / 2, y: 0.002 }),
    part(new THREE.TorusGeometry(LADLE_BOWL_RADIUS, 0.045, 6, 24), 0x8d98a6, { rx: Math.PI / 2, y: 0.046 }),
    part(new THREE.CylinderGeometry(0.045, 0.045, LADLE_HANDLE_LENGTH, 6), 0xb6c0cb, along(LADLE_HANDLE_LENGTH / 2)),
    part(new THREE.CylinderGeometry(0.075, 0.075, 0.38, 8), 0x6e4524, along(LADLE_HANDLE_LENGTH - 0.19)),
  ])
}

export function createB04SoupPropGeometries() {
  return {
    ladle: createB04LadleGeometry(),
    bubble: part(new THREE.SphereGeometry(0.075, 8, 6), 0xfff1cf),
    scallion: part(new THREE.TorusGeometry(0.055, 0.022, 5, 10), 0x5fae3e),
    drop: part(new THREE.SphereGeometry(0.085, 7, 5), 0xc8692a, { sy: 0.7 }),
    shadow: new THREE.CircleGeometry(1, 24),
  }
}

/** 국자 그림자 재질(텔레그래프 바닥 표시와 같은 MeshBasic 플래그 — transparent · depthWrite 끔 · toneMapped 끔). */
export function createB04SoupShadowMaterial() {
  return new THREE.MeshBasicMaterial({ color: 0x1a0f08, transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false })
}

function instanced(geometry, material, capacity, name, renderOrder) {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity)
  mesh.name = name
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.count = 0
  mesh.visible = false
  mesh.renderOrder = renderOrder
  mesh.raycast = noRaycast
  mesh.userData = { ...NON_TUNABLE }
  return mesh
}

/** 국자·거품·파·국물 튐 InstancedMesh 묶음 + 그림자 6장. 재질은 호출자가 넘긴다(게임 = 공유 재료 재질, 테스트 = 평범한 재질). */
export function createB04SoupPropKit({ bodyMat, outlineMat, shadowMat, geometries = createB04SoupPropGeometries() }) {
  const n = B04_SOUP_PROP_SLOTS
  const ladleOutline = instanced(geometries.ladle, outlineMat, n, 'b04-soup-ladle-outline', 3)
  const ladle = instanced(geometries.ladle, bodyMat, n, 'b04-soup-ladle', 4)
  const bubbles = instanced(geometries.bubble, bodyMat, n * B04_BUBBLES_PER_SLOT, 'b04-soup-bubbles', 4)
  const scallions = instanced(geometries.scallion, bodyMat, n * B04_SCALLIONS_PER_SLOT, 'b04-soup-scallions', 4)
  const splash = instanced(geometries.drop, bodyMat, n * B04_SPLASH_PER_SLOT, 'b04-soup-splash', 4)
  const shadows = []
  for (let i = 0; i < n; i += 1) {
    const shadow = new THREE.Mesh(geometries.shadow, shadowMat)
    shadow.name = 'b04-soup-ladle-shadow'
    shadow.rotation.x = -Math.PI / 2
    shadow.visible = false
    shadow.renderOrder = 11
    shadow.raycast = noRaycast
    shadow.userData = { ...NON_TUNABLE }
    shadows.push(shadow)
  }
  return {
    geometries, shadowMat, ladle, ladleOutline, bubbles, scallions, splash, shadows,
    objects: [ladleOutline, ladle, bubbles, scallions, splash, ...shadows],
    slot: { on: false, x: 0, z: 0, seed: 0, telegraph: false, stageMs: 0, progress: 0, msToImpact: 0, sinceImpact: 0, explodeMs: 0 },
  }
}

export function disposeB04SoupPropKit(kit) {
  for (const geometry of Object.values(kit.geometries)) geometry.dispose()
  kit.shadowMat.dispose()
  // 재료 재질(공유 싱글턴)은 dispose하지 않는다.
}

// 슬롯 → 원 상태. 0~2 = 대폭발 원, 3~5 = 연쇄 원. 연쇄 단계는 getB04SoupChainCircleStage와 같은 식(객체를 만들지 않으려고 풀어 씀).
function resolveSoupSlot(out, slot, blast, chain) {
  out.on = false
  let circle = null
  if (slot < B04_SOUP_BLAST_SLOTS) {
    if (!blast || (blast.phase !== 'telegraph' && blast.phase !== 'explode')) return out
    circle = blast.circles?.[slot]
    if (!circle) return out
    if (blast.phase === 'telegraph') {
      out.telegraph = true
      out.stageMs = blast.elapsedMs
      out.progress = Math.min(1, Math.max(0, blast.elapsedMs / B04_SOUP_BLAST_TELEGRAPH_MS))
      out.msToImpact = B04_SOUP_BLAST_TELEGRAPH_MS - blast.elapsedMs
    } else {
      out.telegraph = false
      out.sinceImpact = blast.elapsedMs
      out.explodeMs = B04_SOUP_BLAST_EXPLOSION_MS
    }
  } else {
    const i = slot - B04_SOUP_BLAST_SLOTS
    if (!chain || chain.phase !== 'active' || i >= B04_SOUP_CHAIN_COUNT) return out
    circle = chain.circles?.[i]
    if (!circle) return out
    const start = i * B04_SOUP_CHAIN_STEP_MS
    const explodeAt = getB04SoupChainExplodeMs(i)
    const t = chain.elapsedMs
    if (t < start || t >= explodeAt + B04_SOUP_CHAIN_EXPLOSION_MS) return out
    if (t < explodeAt) {
      out.telegraph = true
      out.stageMs = t - start
      out.progress = (t - start) / B04_SOUP_CHAIN_TELEGRAPH_MS
      out.msToImpact = explodeAt - t
    } else {
      out.telegraph = false
      out.sinceImpact = t - explodeAt
      out.explodeMs = B04_SOUP_CHAIN_EXPLOSION_MS
    }
  }
  out.on = true
  out.x = circle.x
  out.z = circle.z
  out.seed = (Math.round(circle.x * 8) * 73856093) ^ (Math.round(circle.z * 8) * 19349663) ^ slot
  return out
}

const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _e = new THREE.Euler()
const _up = new THREE.Vector3(0, 1, 0)

function put(mesh, index, x, y, z, sx, sy, sz) {
  _p.set(x, y, z)
  _s.set(sx, sy, sz)
  _m.compose(_p, _q, _s)
  mesh.setMatrixAt(index, _m)
}

function finish(mesh, count) {
  mesh.count = count
  mesh.visible = count > 0
  if (count > 0) mesh.instanceMatrix.needsUpdate = true
}

/** 한 프레임: 대폭발·연쇄 상태(판정 ref 그대로)에서 국자·그림자·거품·파·국물 튐을 쓴다. 할당 없음. */
export function writeB04SoupPropFrame(kit, blast, chain) {
  const { ladle, ladleOutline, bubbles, scallions, splash, shadows, slot } = kit
  const R = B04_SOUP_BLAST_RADIUS
  let ladleCount = 0
  let bubbleCount = 0
  let scallionCount = 0
  let splashCount = 0
  for (let s = 0; s < B04_SOUP_PROP_SLOTS; s += 1) {
    resolveSoupSlot(slot, s, blast, chain)
    const shadow = shadows[s]
    if (!slot.on) { shadow.visible = false; continue }
    const seed = slot.seed
    const ladleYaw = hashB04Prop(seed, 9, 9) * Math.PI * 2
    if (slot.telegraph) {
      // 원 안 그림자: 예고 동안 커진다(국자가 내려오기 전엔 그림자만).
      shadow.visible = true
      const r = B04_SHADOW_MIN_RADIUS + (B04_SHADOW_MAX_RADIUS - B04_SHADOW_MIN_RADIUS) * slot.progress
      shadow.position.set(slot.x, 0.052, slot.z)
      shadow.scale.set(r, r, 1)
      // 거품: 원 위에 떠올랐다 꺼진다(바닥 채움을 덮지 않게 작게 · 외곽선 없음).
      _q.identity()
      for (let j = 0; j < B04_BUBBLES_PER_SLOT; j += 1) {
        const ang = hashB04Prop(seed, j, 1) * Math.PI * 2
        const rad = R * (0.2 + 0.6 * hashB04Prop(seed, j, 2))
        const period = 620 + 280 * hashB04Prop(seed, j, 3)
        const u = (slot.stageMs / period + hashB04Prop(seed, j, 4)) % 1
        const size = u < 0.8 ? 0.55 + 0.6 * u : Math.max(0.05, ((1 - u) / 0.2) * 1.03)
        put(bubbles, bubbleCount, slot.x + Math.cos(ang) * rad, 0.1 + 0.5 * u, slot.z + Math.sin(ang) * rad, size, size, size)
        bubbleCount += 1
      }
      // 파 조각: 원 위를 천천히 맴돌며 뒤집힌다.
      for (let j = 0; j < B04_SCALLIONS_PER_SLOT; j += 1) {
        const ang = hashB04Prop(seed, j, 5) * Math.PI * 2 + slot.stageMs * 0.0012
        const rad = R * (0.35 + 0.25 * hashB04Prop(seed, j, 6))
        _q.setFromEuler(_e.set(slot.stageMs * 0.004 + j, ang, 0.6))
        put(scallions, scallionCount, slot.x + Math.cos(ang) * rad, 0.28 + 0.06 * Math.sin(slot.stageMs * 0.006 + j), slot.z + Math.sin(ang) * rad, 1, 1, 1)
        scallionCount += 1
      }
      // 국자: 폭발 150ms 전부터만 보인다 — 높이는 남은 시간² 로 떨어져 폭발 시각에 정확히 0(착지).
      if (slot.msToImpact <= B04_LADLE_LEAD_MS) {
        const f = Math.max(0, slot.msToImpact) / B04_LADLE_LEAD_MS
        _q.setFromAxisAngle(_up, ladleYaw)
        put(ladle, ladleCount, slot.x, B04_LADLE_DROP_HEIGHT * f * f, slot.z, 1, 1, 1)
        put(ladleOutline, ladleCount, slot.x, B04_LADLE_DROP_HEIGHT * f * f, slot.z, B04_PROP_OUTLINE, B04_PROP_OUTLINE, B04_PROP_OUTLINE)
        ladleCount += 1
      }
      continue
    }
    // 폭발 동안: 국자가 철퍼덕(짧게 눌렸다 펴짐) → 끝 80ms에 줄어 사라진다. 국물 방울이 판정 원 안에서 넓고 낮게 튄다.
    shadow.visible = false
    const t = slot.sinceImpact
    const squash = t < LADLE_SQUASH_MS ? 0.75 + 0.25 * (t / LADLE_SQUASH_MS) : 1
    const shrink = t > slot.explodeMs - LADLE_SHRINK_MS ? Math.max(0.001, (slot.explodeMs - t) / LADLE_SHRINK_MS) : 1
    _q.setFromAxisAngle(_up, ladleYaw)
    put(ladle, ladleCount, slot.x, 0, slot.z, shrink, shrink * squash, shrink)
    put(ladleOutline, ladleCount, slot.x, 0, slot.z, shrink * B04_PROP_OUTLINE, shrink * squash * B04_PROP_OUTLINE, shrink * B04_PROP_OUTLINE)
    ladleCount += 1
    const p = Math.min(1, Math.max(0, t / slot.explodeMs))
    _q.identity()
    for (let j = 0; j < B04_SPLASH_PER_SLOT; j += 1) {
      const ang = (j / B04_SPLASH_PER_SLOT) * Math.PI * 2 + hashB04Prop(seed, j, 7) * 0.4
      const rad = 0.35 + (B04_SPLASH_MAX_RADIUS - 0.35) * p
      const size = 1 - 0.6 * p
      put(splash, splashCount, slot.x + Math.cos(ang) * rad, 0.05 + 0.32 * 4 * p * (1 - p), slot.z + Math.sin(ang) * rad, size, size, size)
      splashCount += 1
    }
  }
  finish(ladle, ladleCount)
  finish(ladleOutline, ladleCount)
  finish(bubbles, bubbleCount)
  finish(scallions, scallionCount)
  finish(splash, splashCount)
  return kit
}

// ── 프레임 표본(월드 소품 → 손 소품). 보스(refs 묶음)마다 하나. ─────────────────────────
const frameSamples = new WeakMap()

/** 렌더(useMemo) 때 부른다 — useFrame 안에서 만들지 않는다. */
export function getB04PropFrameSample(refs) {
  let sample = frameSamples.get(refs)
  if (!sample) {
    sample = { kind: chefIngredientKindAt(0), fireCount: 0, fireAgeMs: -Infinity, ageMs: 0 }
    frameSamples.set(refs, sample)
  }
  return sample
}

/**
 * 월드 소품 useFrame(Enemy 판정보다 먼저 — 던진 재료를 그리는 PooledEnemyProjectileLayer와 같은 쪽)에서 다음 재료를 떠 둔다.
 * fireCount가 바뀐 프레임 = 그 발사체가 레이어에 처음 그려지는 프레임 → 그때의 게임시간 나이를 fireAgeMs로 남긴다. 할당 없음.
 */
export function sampleB04Frame(sample, refs) {
  const next = refs?.b04NextIngredientRef?.current
  const ageMs = refs?.enemyAgeMsRef?.current ?? 0
  if (next) {
    if (next.fireCount !== sample.fireCount) {
      sample.fireCount = next.fireCount
      // 슬롯 재사용(fireCount 0으로 리셋)이면 처음처럼 바로 든다.
      sample.fireAgeMs = next.fireCount > 0 ? ageMs : -Infinity
    }
    sample.kind = next.kind
  }
  sample.ageMs = ageMs
  return sample
}

/** 손 재료 크기 배율(0 = 숨김): 던진 프레임 0 → 220ms 뒤부터 260ms 동안 1로 자란다. */
export function getB04HeldIngredientGrow(sample) {
  const since = (sample?.ageMs ?? 0) - (sample?.fireAgeMs ?? -Infinity)
  if (since < B04_HELD_REGROW_DELAY_MS) return 0
  return Math.min(1, (since - B04_HELD_REGROW_DELAY_MS) / B04_HELD_REGROW_MS)
}

/** 포격 재료 들기 = Phase 1(팬 내려찍기 제외). ZombieMesh 오른팔 B04_INGREDIENT_HOLD_POSE와 같은 조건. */
export function isB04IngredientHoldActive(refs, animPhase) {
  return refs?.chefPhaseRef?.current === CHEF_PHASE1 && animPhase !== 'panFlip'
}

/** 식칼 겨누기 = 격노 전환 1000ms(팬 내려찍기 제외) 또는 격노 돌진(Phase 2의 warn 예고·charge 돌진). ZombieMesh 팔 자세와 같은 조건. */
export function isB04KnifeAimActive(refs, animPhase) {
  const phase = refs?.chefPhaseRef?.current
  if (phase === CHEF_TELEGRAPH) return animPhase !== 'panFlip'
  if (phase === CHEF_PHASE2) return animPhase === 'warn' || animPhase === 'charge'
  return false
}

const _launch = new THREE.Vector3()
const _inv = new THREE.Matrix4()
const _pq = new THREE.Quaternion()
const _yawQ = new THREE.Quaternion()
const _yAxis = new THREE.Vector3(0, 1, 0)
const _scaleTmp = new THREE.Vector3()

/**
 * 발사 지점 앞(월드): 보스 원점(anchor = refs.groupRef, 발사 높이) + 정면(anchor 로컬 +z의 수평 성분) × B04_HELD_LAUNCH_FORWARD.
 * outQ = 보스 정면 yaw로 똑바로 선 자세(월드). 할당 없음. 앵커 행렬이 없으면 false.
 */
export function writeB04LaunchHoldWorld(outP, outQ, anchorMatrixWorld) {
  const e = anchorMatrixWorld?.elements
  if (!e) return false
  let fx = e[8]; let fz = e[10]
  const len = Math.hypot(fx, fz)
  if (len < 1e-6) { fx = 0; fz = 1 } else { fx /= len; fz /= len }
  outP.set(e[12] + fx * B04_HELD_LAUNCH_FORWARD, e[13], e[14] + fz * B04_HELD_LAUNCH_FORWARD)
  outQ.setFromAxisAngle(_yAxis, Math.atan2(fx, fz))
  return true
}

function getParentWorldScale(object) {
  const e = object?.parent?.matrixWorld?.elements
  if (!e) return 1
  const s = Math.sqrt(e[0] * e[0] + e[1] * e[1] + e[2] * e[2])
  return s > 1e-6 ? s : 1
}

/** 손 소품 InstancedMesh(count 1) 한 쌍: 재료 4종 지오메트리를 바꿔 끼운다(식칼 겨누기도 같은 메시). */
export function createB04HeldKit({ bodyMat, outlineMat, geometries = createChefIngredientGeometries() }) {
  const make = (material, name, renderOrder) => {
    const mesh = new THREE.InstancedMesh(geometries[0], material, 1)
    mesh.name = name
    mesh.frustumCulled = false
    mesh.setMatrixAt(0, new THREE.Matrix4())
    mesh.count = 1
    mesh.visible = false
    mesh.renderOrder = renderOrder
    mesh.raycast = noRaycast
    mesh.userData = { ...NON_TUNABLE }
    return mesh
  }
  return { geometries, outline: make(outlineMat, 'b04-held-ingredient-outline', 3), body: make(bodyMat, 'b04-held-ingredient', 4) }
}

export function disposeB04HeldKit(kit) {
  kit.geometries.forEach((geometry) => geometry.dispose())
}

/** 한 프레임: 식칼 겨누기 > Phase 1 다음 재료 > 숨김. 월드 크기는 부모(팔) 배율을 나눠 맞춘다. 할당 없음. */
export function writeB04HeldFrame(kit, refs, sample, animPhase) {
  const { body, outline, geometries } = kit
  let index = -1
  let worldScale = 0
  const knife = isB04KnifeAimActive(refs, animPhase)
  if (knife) {
    index = KNIFE_GEO_INDEX
    worldScale = B04_HELD_KNIFE_SCALE
  } else if (refs?.chefPhaseRef?.current === CHEF_PHASE1 && animPhase !== 'panFlip') {
    index = CHEF_INGREDIENT_KINDS.indexOf(sample.kind)
    worldScale = B04_HELD_INGREDIENT_SCALE * getB04HeldIngredientGrow(sample)
  }
  if (index < 0 || worldScale <= 0) {
    body.visible = false
    outline.visible = false
    return kit
  }
  const geometry = geometries[index]
  if (body.geometry !== geometry) { body.geometry = geometry; outline.geometry = geometry }
  const s = worldScale / getParentWorldScale(body)
  if (knife) {
    // 칼날이 팔 끝(로컬 −y = 정면)으로 나가게 뒤집고, 손잡이 중심을 주먹에 둔다. 칼 넓은 면(로컬 z)은 위를 향해 위에서 잘 보인다.
    body.rotation.set(0, 0, Math.PI)
    body.position.set(0, B04_FIST_Y - KNIFE_GRIP_GEO_Y * s, 0)
  } else {
    // 발사 지점 앞에 세워 든다: 월드 목표(보스 원점 앞 · 발사 높이 · 똑바로)를 부모(팔) 좌표로 옮긴다. 앵커가 없으면(단독 렌더) 예전처럼 주먹 아래.
    const parent = body.parent
    const anchor = refs?.groupRef?.current
    if (parent && anchor) parent.updateWorldMatrix(true, false)
    if (parent && anchor && writeB04LaunchHoldWorld(_launch, _yawQ, anchor.matrixWorld)) {
      _inv.copy(parent.matrixWorld).invert()
      body.position.copy(_launch.applyMatrix4(_inv))
      parent.matrixWorld.decompose(_launch, _pq, _scaleTmp)
      body.quaternion.copy(_pq.invert().multiply(_yawQ))
    } else {
      body.rotation.set(0.3, 0, 0.2)
      body.position.set(0, B04_FIST_Y - B04_FIST_HALF - INGREDIENT_GEO_RADIUS * s * 0.8, 0.04)
    }
  }
  body.scale.setScalar(s)
  outline.position.copy(body.position)
  outline.rotation.copy(body.rotation)
  outline.scale.setScalar(s * B04_PROP_OUTLINE)
  body.visible = true
  outline.visible = true
  return kit
}

/** 월드 소품(국자·국물 튐·거품·파 조각 + 다음 재료 프레임 표본). Enemy.jsx의 보스 특수기 바닥 표시 옆에 마운트된다. */
export function B04WorldProps({ refs }) {
  const sample = useMemo(() => getB04PropFrameSample(refs), [refs])
  // 재료 재질 정본은 PooledEnemyProjectileLayer(게임 캔버스에 항상 로드됨). 그 모듈이 없는 단독 렌더면 소품만 생략한다.
  const kit = useMemo(() => {
    const shared = getChefIngredientMaterials()
    return shared ? createB04SoupPropKit({ bodyMat: shared.body, outlineMat: shared.outline, shadowMat: createB04SoupShadowMaterial() }) : null
  }, [])
  useEffect(() => () => { if (kit) disposeB04SoupPropKit(kit) }, [kit])
  useFrame(() => {
    sampleB04Frame(sample, refs)
    if (kit) writeB04SoupPropFrame(kit, refs?.b04SoupBlastRef?.current, refs?.soupChainRef?.current)
  })
  return (
    <group name="b04-world-props" userData={NON_TUNABLE}>
      {kit?.objects.map((object) => <primitive key={object.uuid} object={object} />)}
    </group>
  )
}

/** 손 소품(다음 재료·식칼 겨누기). ZombieMesh B04 chefArmR의 마지막 자식(chefPanRig 뒤). props: reg, animPhase, refs, hitFlash. */
export function B04HeldProps({ refs, animPhase }) {
  const sample = useMemo(() => getB04PropFrameSample(refs), [refs])
  const kit = useMemo(() => {
    const shared = getChefIngredientMaterials()
    return shared ? createB04HeldKit({ bodyMat: shared.body, outlineMat: shared.outline }) : null
  }, [])
  useEffect(() => () => { if (kit) disposeB04HeldKit(kit) }, [kit])
  const phaseRef = useRef(animPhase)
  phaseRef.current = animPhase
  useFrame(() => { if (kit) writeB04HeldFrame(kit, refs, sample, phaseRef.current) })
  if (!kit) return null
  return (
    <group name="b04-held-props" userData={NON_TUNABLE}>
      <primitive object={kit.outline} />
      <primitive object={kit.body} />
    </group>
  )
}

/** BossPropShaderPrewarm(stage4) 스텁: 국자 그림자와 같은 설정의 MeshBasic(숨김 — 진입 예열 compileAsync는 숨은 메시 재질도 돈다). */
export function B04PropShaderPrewarmStub() {
  const stub = useMemo(() => ({ geometry: new THREE.CircleGeometry(0.01, 3), material: createB04SoupShadowMaterial() }), [])
  useEffect(() => () => { stub.geometry.dispose(); stub.material.dispose() }, [stub])
  return <mesh name="b04-prop-prewarm-shadow" geometry={stub.geometry} material={stub.material} userData={NON_TUNABLE} />
}
