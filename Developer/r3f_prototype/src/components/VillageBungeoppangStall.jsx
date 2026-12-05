// Stage 7 「학교 앞 마을」 붕어빵 노점(시안 3) + 주인아저씨 런타임 (2026-12-05 Terry, threemini).
// 규칙 정본 lib/bungeoppangStall.js(수치는 전부 거기), 모델 components/expansion/bungeoppangStallModel.js, 자리 expansionContent stage7 layout.breakables.
// - 서 있는 동안: 로사리 콜라이더(아래 RigidBody) + 좀비 장애물(stageObjectColliders breakable 항목). 좀비·로사리가 닿을 때마다 HP가 깎이고
//   흔들린다. 마모 1단계 간판 기울어짐·김 하나, 2단계 간판 축 늘어짐·차양 처짐·김 없음.
// - 부서지면: 툰 파편(외곽선 없음) + 먼지, 큰 붕어빵 간판이 바닥에 떨어져 낮은 잔해로 남는다. 콜라이더가 빠진다(로사리·좀비 모두).
// - 주인아저씨: 분노(빨간 얼굴·머리 김·주먹) → 돌진 → 아주 짧은 바닥 예고 → 「붕어빵 백열난타」(붕어빵 탄 + 빠른 주먹)
//   → 2번 또는 12초 뒤 한숨 → 부서진 노점 옆에 주저앉는다. 사람이라 무기 표적이 아니고 좀비와 서로 무시한다.
// - 정지·레벨업 중에는 멈춘다(usePlayingFrame). 게임오버·클리어·스테이지 전환이면 예고·탄·남은 틱을 버린다(언마운트 또는 phase 구독).
// 매 프레임 할당 없음: 상태·스크래치·행렬은 ref에 한 번 만든다.
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { usePlayingFrame } from '../lib/usePlayingFrame.js'
import { useGameStore } from '../store/useGameStore.js'
import { playerPos, portalTarget } from '../lib/refs.js'
import { DAMAGE_NUMBER_COLORS, emitDamageNumber } from '../lib/damageNumbers.js'
import { getRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { emitSfx } from '../lib/sfxEvents.js'
import { getStageBounds } from '../lib/stageConfig.js'
import { EXPANSION_STAGES } from '../lib/expansionContent.js'
import { createWeaponTargetScratch, scanOrientedBoxEnemiesInto } from '../lib/weaponTargeting.js'
import { collidesEnemyObstacle } from '../lib/enemySimulation.js'
import { TELEGRAPH_PALETTE, telegraphOpacity, buildTelegraphFeatherGeometry, circleLoop, addOpaqueVertexAlpha } from '../lib/telegraphStyle.js'
import { getStageObjectSightObstacles, restoreBreakableStageObstacle, retireBreakableStageObstacle } from './StageObjects/stageObjectColliders.js'
import {
  BUNGEOPPANG_STALL_RULES, BUNGEOPPANG_VENDOR_RAGE, VENDOR_PHASE, cancelVendorAttack, claimStallContact, clampBarrageTickHp,
  createStallState, createVendorEvents, createVendorState, isNearRect, isPortalSuctionStarted, isVendorAttacking, pruneStallCooldowns,
  restartVendorTelegraph, startVendorRage, stallWearLevel, stepVendor,
} from '../lib/bungeoppangStall.js'
import {
  MASCOT_STALL_BONES, animateSteam, createBungeoppangStallScene, disposeStallObject, localToWorld, setVendorFaceRage,
} from './expansion/bungeoppangStallModel.js'

export const BUNGEOPPANG_VENDOR_DAMAGE_SOURCE = 'bungeoppangVendor'
const DEBRIS_COUNT = 26
const SHOT_COUNT = 16
const SHOT_FLIGHT_SEC = 0.22
const SHOT_GAP_SEC = 0.075
const SCAN_MS = 100

export function getBungeoppangStallData(stageId) {
  return EXPANSION_STAGES[stageId]?.layout?.breakables?.find((b) => b.kind === 'bungeoppangStall') ?? null
}
export function hasBungeoppangStall(stageId) { return getBungeoppangStallData(stageId) != null }

const smooth = (a, b, k) => a + (b - a) * k

function buildTelegraph(radius) {
  const material = new THREE.MeshBasicMaterial({ color: TELEGRAPH_PALETTE.danger, vertexColors: true, transparent: true, opacity: telegraphOpacity(0.4), depthWrite: false, toneMapped: false })
  const group = new THREE.Group(); group.name = 'vendor-barrage-telegraph'; group.visible = false
  const fill = new THREE.Mesh(addOpaqueVertexAlpha(new THREE.CircleGeometry(radius, 40).rotateX(-Math.PI / 2)), material); fill.renderOrder = 2
  const feather = new THREE.Mesh(buildTelegraphFeatherGeometry([circleLoop(radius, { segments: 40 })], { plane: 'xz' }), material); feather.renderOrder = 2
  group.add(fill); group.add(feather)
  group.userData.material = material
  return group
}

export default function VillageBungeoppangStall({ stageId, gameKey }) {
  const data = getBungeoppangStallData(stageId)
  const [broken, setBroken] = useState(false)
  const built = useMemo(() => {
    if (!data) return null
    const scene = createBungeoppangStallScene(data, { debrisCount: DEBRIS_COUNT, shotCount: SHOT_COUNT })
    const telegraph = buildTelegraph(BUNGEOPPANG_VENDOR_RAGE.areaRadiusUnits)
    scene.root.add(telegraph)
    return { ...scene, telegraph }
  }, [data])

  const s = useRef(null)
  if (s.current === null && built) {
    s.current = {
      stall: createStallState(), vendor: createVendorState({ x: built.home.x, z: built.home.z, yaw: built.yaw }), ev: createVendorEvents(),
      scratch: createWeaponTargetScratch(), lastScanMs: -Infinity, lastPruneMs: 0, t: 0, shakeUntil: 0, breakT: -1,
      wear: { sign: 0, signX: 0, awning: 0, lean: 0 }, debris: null, shots: null, nextShotT: 0, shotHand: 0,
      lastPhase: VENDOR_PHASE.IDLE, faceRage: 0, mat: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(),
      p: new THREE.Vector3(), sc: new THREE.Vector3(), bounds: getStageBounds(stageId), obstacles: getStageObjectSightObstacles(stageId),
      collides: null,
    }
    const st = s.current
    st.collides = (x, z) => collidesEnemyObstacle(x, z, 0.28, st.obstacles, st.obstacles.length)
    st.debris = { pos: new Float32Array(DEBRIS_COUNT * 3), vel: new Float32Array(DEBRIS_COUNT * 3), rot: new Float32Array(DEBRIS_COUNT * 3), spin: new Float32Array(DEBRIS_COUNT * 3), size: new Float32Array(DEBRIS_COUNT * 3), resting: 0, active: false }
    st.shots = { t0: new Float32Array(SHOT_COUNT).fill(-1), fx: new Float32Array(SHOT_COUNT), fz: new Float32Array(SHOT_COUNT), tx: new Float32Array(SHOT_COUNT), tz: new Float32Array(SHOT_COUNT), next: 0 }
  }

  // 판마다 노점은 새로 선다(같은 판 안 재생성 없음 — gameKey가 바뀌면 리마운트).
  useEffect(() => {
    if (!data) return undefined
    restoreBreakableStageObstacle(data.id)
    return () => restoreBreakableStageObstacle(data.id)
  }, [data])
  useEffect(() => () => { if (built) disposeStallObject(built.root) }, [built])
  // 게임오버·클리어: 진행 중인 예고·탄·남은 틱을 버린다. 정지·레벨업에서 돌아오면: 예고 중이었으면 예고를 처음부터 다시(로사리 자리로).
  useEffect(() => {
    if (!built) return undefined
    return useGameStore.subscribe((state, prev) => {
      if (state.phase === prev.phase) return
      const st = s.current
      if (!st) return
      if (state.phase === 'playing') { restartVendorTelegraph(st.vendor, getRuntimeElapsedMs(), playerPos.x, playerPos.z); return }
      if (state.phase !== 'gameover' && state.phase !== 'cleared') return
      cancelAttack(built, st)
    })
  }, [built])

  // QA 훅(개발 빌드 전용): 스크린샷용으로 노점을 깎거나 부수고, 스크린샷 카메라(heroCam)를 잠시 건다. 배포 빌드에는 없다
  // (import.meta.env.DEV = false). 게임 카메라·줌 규칙은 바꾸지 않는다 — heroCam이 null이면 아무것도 하지 않는다.
  const [heroCam, setHeroCam] = useState(null)
  useEffect(() => {
    if (!built || !import.meta.env?.DEV || typeof window === 'undefined') return undefined
    window.__bungeoppangStallQa = {
      damage: (n = 10) => { const st = s.current; for (let i = 0; i < n; i += 1) { const r = claimStallContact(st.stall, `qa-${st.stall.hits}-${i}`, getRuntimeElapsedMs()); if (r === 'broken') { st.pendingBreak = true; break } } st.shakeUntil = st.t + 0.18; return st.stall.hp },
      smash: () => { const st = s.current; st.stall.hp = 1; st.stall.cooldowns.clear(); if (claimStallContact(st.stall, 'qa-smash', getRuntimeElapsedMs()) === 'broken') st.pendingBreak = true; return st.stall.hp },
      heroCam: (pos, look) => setHeroCam(pos ? { pos, look } : null),
      state: () => ({ hp: s.current.stall.hp, broken: s.current.stall.broken, vendor: s.current.vendor.phase, stats: built.root.userData.stats, home: built.home, rect: built.rect }),
    }
    return () => { delete window.__bungeoppangStallQa }
  }, [built])

  usePlayingFrame((_, dt) => {
    if (!built) return
    const st = s.current
    st.t += dt
    const nowMs = getRuntimeElapsedMs()
    const live = useGameStore.getState()
    const { rect } = built

    // ── 닿음 피해(서 있는 동안) ──
    if (!st.stall.broken) {
      let result = null
      if (nowMs - st.lastScanMs >= SCAN_MS) {
        st.lastScanMs = nowMs
        const pad = BUNGEOPPANG_STALL_RULES.zombieContactPadUnits
        const count = scanOrientedBoxEnemiesInto(st.scratch, rect.x, rect.z, 0, rect.halfX + pad, rect.halfZ + pad)
        for (let i = 0; i < count && !st.stall.broken; i += 1) {
          const special = st.scratch.special[i]
          const key = special ?? (st.scratch.indices[i] * 65536 + st.scratch.generations[i])
          const r = claimStallContact(st.stall, key, nowMs)
          if (r) result = r
        }
        if (!st.stall.broken && isNearRect(rect, playerPos.x, playerPos.z, BUNGEOPPANG_STALL_RULES.playerContactPadUnits)) {
          const r = claimStallContact(st.stall, 'player', nowMs)
          if (r) result = r
        }
        if (nowMs - st.lastPruneMs > 3000) { st.lastPruneMs = nowMs; pruneStallCooldowns(st.stall, nowMs) }
      }
      if (result === 'hit') st.shakeUntil = st.t + 0.18
      if (result === 'broken') st.pendingBreak = true
    }
    if (st.pendingBreak) { st.pendingBreak = false; breakStall(built, st, nowMs, setBroken) }

    poseStall(built, st, dt)
    if (st.debris.active) stepDebris(built, st, dt)

    // ── 주인아저씨 ──
    const v = st.vendor
    const ev = stepVendor(v, {
      nowMs, dtSec: dt, playerX: playerPos.x, playerZ: playerPos.z, playerSpeed: live.player?.speed ?? 3, playerHp: live.player?.hp ?? 0,
      bounds: st.bounds, collides: st.collides,
    }, st.ev)
    // 첫 접촉: 1/3 전체를 큰 숫자 하나로(틱마다 숫자 없음) + 빨간 번쩍임(넉백·무적 없음)
    if (ev.connectedCents > 0) emitDamageNumber({ x: playerPos.x, y: 1.6, z: playerPos.z, amount: ev.connectedCents / 100, colorHex: DAMAGE_NUMBER_COLORS.player, isCritical: true })
    if (ev.damageCents > 0) {
      const amount = clampBarrageTickHp(ev.damageCents / 100, live.player?.hp ?? 0)
      if (amount > 0) live.applyUnmitigatedPlayerDamage(amount, { source: BUNGEOPPANG_VENDOR_DAMAGE_SOURCE, flash: ev.connected, showNumber: false })
    }
    // 탈출구에 빨려 들어가기 시작하면 예고·난타를 버린다.
    if (isVendorAttacking(v) && isPortalSuctionStarted(portalTarget, playerPos.x, playerPos.z)) cancelAttack(built, st)
    if (v.phase !== st.lastPhase) onVendorPhase(built, st, v.phase)
    poseVendor(built, st, v)
    updateTelegraph(built, st, v)
    updateShots(built, st, v)
  })

  if (!built) return null
  return (
    <>
      <primitive object={built.root} dispose={null} />
      {import.meta.env?.DEV && heroCam && <QaHeroCamera pos={heroCam.pos} look={heroCam.look} />}
      {!broken && (
        <RigidBody key={`${gameKey}:stall-collider`} type="fixed" position={[built.rect.x, 0, built.rect.z]} colliders={false} restitution={0} friction={1}>
          <CuboidCollider args={[built.rect.halfX, 0.6, built.rect.halfZ]} position={[0, 0.6, 0]} />
        </RigidBody>
      )}
    </>
  )
}

function cancelAttack(built, st) {
  cancelVendorAttack(st.vendor, getRuntimeElapsedMs())
  built.telegraph.visible = false
  built.shots.visible = false
  st.shots.t0.fill(-1)
  built.headSteam.visible = false
}

// ── 부서짐 ──
function breakStall(built, st, nowMs, setBroken) {
  retireBreakableStageObstacle(built.id)
  setBroken(true)
  st.breakT = st.t
  const { stall } = built
  // 잔해: 몸·차양은 접고 큰 붕어빵 간판만 떨어진다. 유리·가격판·빛은 사라지고, 김 메시는 먼지 한 번(회색)으로 쓴다.
  const ud = stall.userData
  if (ud.glass) ud.glass.visible = false
  if (ud.sign) ud.sign.visible = false
  ud.glow.visible = false; ud.pool.visible = false
  ud.steamMesh.material.color.set('#B9B2A6'); ud.steamMesh.material.emissive.set('#8E877C')
  // 파편 초기화(노점 몸 안 무작위 점에서 바깥·위로)
  const d = st.debris
  const tmp = { x: 0, z: 0 }
  for (let i = 0; i < DEBRIS_COUNT; i += 1) {
    const lx = -0.9 + 1.8 * hash(i * 3.1); const lz = -0.45 + 0.9 * hash(i * 7.7)
    localToWorld(built.origin, built.yaw, lx, lz, tmp)
    d.pos[i * 3] = tmp.x; d.pos[i * 3 + 1] = 0.4 + 1.3 * hash(i * 5.3); d.pos[i * 3 + 2] = tmp.z
    const ox = tmp.x - (built.origin.x); const oz = tmp.z - built.origin.z; const ol = Math.hypot(ox, oz) || 1
    const sp = 0.6 + 1.0 * hash(i * 9.1)
    // 바깥으로 + 골목 쪽(−x)으로 조금 더(벽 쪽은 막혀 있다). 잔해가 노점 자리 둘레 약 1.5u 안에 떨어지게 낮고 짧게 튄다.
    d.vel[i * 3] = ox / ol * sp - 0.5; d.vel[i * 3 + 1] = 2.2 + 1.4 * hash(i * 2.3); d.vel[i * 3 + 2] = oz / ol * sp
    for (let k = 0; k < 3; k += 1) { d.rot[i * 3 + k] = hash(i * 13 + k) * 6.28; d.spin[i * 3 + k] = (hash(i * 17 + k) - 0.5) * 18 }
    const kind = i % 5
    const [sx, sy, sz] = kind === 0 ? [0.42, 0.06, 0.14] : kind === 1 ? [0.3, 0.3, 0.06] : kind === 2 ? [0.16, 0.16, 0.16] : kind === 3 ? [0.34, 0.05, 0.2] : [0.22, 0.1, 0.12]
    d.size[i * 3] = sx; d.size[i * 3 + 1] = sy; d.size[i * 3 + 2] = sz
  }
  d.active = true
  built.debris.visible = true
  if (st.vendor.phase === VENDOR_PHASE.IDLE) startVendorRage(st.vendor, nowMs, built.seat)
  try { emitSfx({ id: 'slteraCrash', volume: 0.7, rate: 1.15 }) } catch { /* 오디오는 선택 사항 */ }
}
function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

function stepDebris(built, st, dt) {
  const d = st.debris; const mesh = built.debris
  let resting = 0
  for (let i = 0; i < DEBRIS_COUNT; i += 1) {
    const j = i * 3
    const half = d.size[j + 1] * 0.5
    if (d.vel[j] !== 0 || d.vel[j + 1] !== 0 || d.vel[j + 2] !== 0) {
      d.vel[j + 1] -= 12 * dt
      d.pos[j] += d.vel[j] * dt; d.pos[j + 1] += d.vel[j + 1] * dt; d.pos[j + 2] += d.vel[j + 2] * dt
      // 동쪽 경계(가게 벽) 너머로는 날아가지 않는다
      const maxX = st.bounds.halfX - 0.1
      if (d.pos[j] > maxX) { d.pos[j] = maxX; d.vel[j] *= -0.4 }
      for (let k = 0; k < 3; k += 1) d.rot[j + k] += d.spin[j + k] * dt
      if (d.pos[j + 1] <= half) {
        d.pos[j + 1] = half
        if (Math.abs(d.vel[j + 1]) < 1.2) {
          d.vel[j] = 0; d.vel[j + 1] = 0; d.vel[j + 2] = 0
          // 바닥에 눕힌다(납작한 면이 아래)
          d.rot[j] = 0; d.rot[j + 2] = 0
        } else {
          d.vel[j + 1] *= -0.32; d.vel[j] *= 0.55; d.vel[j + 2] *= 0.55
          for (let k = 0; k < 3; k += 1) d.spin[j + k] *= 0.5
        }
      }
    } else resting += 1
    st.e.set(d.rot[j], d.rot[j + 1], d.rot[j + 2]); st.q.setFromEuler(st.e)
    st.p.set(d.pos[j], d.pos[j + 1], d.pos[j + 2]); st.sc.set(d.size[j], d.size[j + 1], d.size[j + 2])
    mesh.setMatrixAt(i, st.mat.compose(st.p, st.q, st.sc))
  }
  mesh.instanceMatrix.needsUpdate = true
  if (resting === DEBRIS_COUNT) d.active = false // 잔해로 남는다(더 이상 갱신하지 않음)
}

// ── 노점 자세: 흔들림 · 마모 · 부서짐 ──
function poseStall(built, st, dt) {
  const { stall, bones } = built
  const base = bones[MASCOT_STALL_BONES.base]; const awning = bones[MASCOT_STALL_BONES.awning]; const sign = bones[MASCOT_STALL_BONES.sign]
  const ud = stall.userData
  if (st.breakT >= 0) {
    const bt = st.t - st.breakT
    base.scale.setScalar(1e-4); awning.scale.setScalar(1e-4)
    bones[MASCOT_STALL_BONES.signPost].scale.setScalar(1e-4) // 떨어진 간판의 받침 두 개는 잔해에서 감춘다(바닥을 뚫고 나오지 않게)
    stall.position.x = built.origin.x; stall.position.z = built.origin.z
    // 큰 붕어빵 간판이 앞으로 떨어져 바닥에 눕는다(0.45초, 끝에 작게 튐)
    const k = Math.min(1, bt / 0.45)
    const fall = k * k
    const bounce = bt > 0.45 && bt < 0.75 ? Math.sin((bt - 0.45) / 0.3 * Math.PI) * 0.06 : 0
    sign.position.set(0, smooth(1.74, 0.08, fall) + bounce, smooth(0.1, 0.62, fall))
    sign.rotation.set(smooth(0, -0.95, fall), 0, smooth(st.wear.sign, 0.32, fall))
    // 먼지(0.9초)
    const steam = ud.steamMesh
    if (bt < 0.9) {
      steam.visible = true
      const srcs = steam.userData.sources
      for (let i = 0; i < srcs.length; i += 1) { srcs[i].p[1] = 0.25; srcs[i].rise = 0.6; srcs[i].size = 0.32; srcs[i].drift[2] = 0.4 }
      animateSteam(steam, bt * 2.2 + 0.3)
    } else steam.visible = false
    return
  }
  const level = stallWearLevel(st.stall)
  const w = st.wear; const k = Math.min(1, dt * 6)
  w.sign = smooth(w.sign, level === 2 ? 0.55 : level === 1 ? 0.26 : 0, k)
  w.signX = smooth(w.signX, level === 2 ? -0.22 : 0, k)
  w.awning = smooth(w.awning, level === 2 ? 0.13 : level === 1 ? 0.05 : 0, k)
  w.lean = smooth(w.lean, level === 2 ? 0.04 : 0, k)
  sign.rotation.set(w.signX, 0, w.sign)
  awning.rotation.x = w.awning
  base.rotation.z = w.lean
  // 맞을 때 흔들림(0.18초)
  const shake = st.shakeUntil - st.t
  const off = shake > 0 ? Math.sin(st.t * 70) * 0.035 * (shake / 0.18) : 0
  stall.position.x = built.origin.x + off; stall.position.z = built.origin.z + off * 0.5
  sign.rotation.z += shake > 0 ? Math.sin(st.t * 55) * 0.08 * (shake / 0.18) : 0
  // 김: 멀쩡 2줄기 · 1단계 1줄기 · 2단계 없음. 전구 빛도 줄어든다.
  animateSteam(ud.steamMesh, st.t, level === 0 ? 2 : level === 1 ? 1 : 0)
  ud.glow.material.opacity = level === 2 ? 0.18 : 0.5
}

// ── 주인아저씨 연출 ──
function onVendorPhase(built, st, phase) {
  st.lastPhase = phase
  const rage = phase === VENDOR_PHASE.ENRAGED || phase === VENDOR_PHASE.CHASE || phase === VENDOR_PHASE.TELEGRAPH || phase === VENDOR_PHASE.BARRAGE || phase === VENDOR_PHASE.RECOVER
  const face = rage ? 1 : phase === VENDOR_PHASE.CALM ? 0.35 : 0
  if (face !== st.faceRage) { st.faceRage = face; setVendorFaceRage(built.vendor, face) }
  built.headSteam.visible = rage || phase === VENDOR_PHASE.CALM
  if (phase === VENDOR_PHASE.TELEGRAPH || phase === VENDOR_PHASE.BARRAGE) { st.nextShotT = st.t }
}

function poseVendor(built, st, v) {
  const { vendor, headSteam } = built
  const b = vendor.userData.bones
  const t = st.t; const pt = (getRuntimeElapsedMs() - v.phaseStartMs) / 1000
  vendor.position.set(v.x, 0, v.z); vendor.rotation.y = v.yaw
  b.root.position.y = 0; b.body.position.y = 0.6; b.body.rotation.set(0, 0, 0); b.head.rotation.set(0, 0, 0)
  b.armL.rotation.set(0, 0, 0.12); b.armR.rotation.set(0, 0, -0.12); b.legL.rotation.set(0, 0, 0); b.legR.rotation.set(0, 0, 0)
  switch (v.phase) {
    case VENDOR_PHASE.IDLE: {
      // 손님 기다리며 틀 뒤집기(2.4초마다 오른손 집게로 휙) + 숨쉬기
      b.body.position.y = 0.6 + Math.sin(t * 2) * 0.008
      const p = (t % 2.4) / 2.4
      b.armR.rotation.x = -0.95 - (p < 0.22 ? Math.sin(p / 0.22 * Math.PI) * 0.55 : 0)
      b.armR.rotation.z = -0.05
      b.armL.rotation.x = -0.55
      b.head.rotation.y = Math.sin(t * 0.5) * 0.22
      b.head.rotation.x = 0.12 + (p < 0.22 ? 0.12 : 0)
      break
    }
    case VENDOR_PHASE.ENRAGED: {
      // 두 주먹을 머리 위로 들고 부르르 + 제자리 콩콩
      b.root.position.y = Math.abs(Math.sin(pt * 14)) * 0.07
      b.body.rotation.z = Math.sin(pt * 42) * 0.06
      b.armL.rotation.set(-2.7 + Math.sin(pt * 34) * 0.25, 0, 0.35)
      b.armR.rotation.set(-2.7 - Math.sin(pt * 34) * 0.25, 0, -0.35)
      b.head.rotation.x = -0.12
      break
    }
    case VENDOR_PHASE.CHASE:
    case VENDOR_PHASE.RETURN: {
      const run = v.phase === VENDOR_PHASE.CHASE
      const w = run ? 15 : 7; const amp = run ? 0.95 : 0.45
      const sw = Math.sin(t * w)
      b.legL.rotation.x = sw * amp; b.legR.rotation.x = -sw * amp
      b.armL.rotation.x = -sw * amp * 0.9 - (run ? 0.35 : 0); b.armR.rotation.x = sw * amp * 0.9 - (run ? 0.35 : 0)
      b.body.rotation.x = run ? 0.3 : 0.08
      b.root.position.y = Math.abs(Math.cos(t * w)) * (run ? 0.07 : 0.025)
      if (!run) b.head.rotation.x = 0.35
      break
    }
    case VENDOR_PHASE.RECOVER:
      b.body.position.y = 0.6 + Math.sin(pt * 18) * 0.012
      b.body.rotation.x = 0.2; b.armL.rotation.x = -0.4; b.armR.rotation.x = -0.4
      break
    case VENDOR_PHASE.TELEGRAPH:
      // 웅크려 두 팔을 뒤로(장전)
      b.root.position.y = -0.05; b.body.rotation.x = -0.18
      b.armL.rotation.x = 0.75; b.armR.rotation.x = 0.75
      b.legL.rotation.x = -0.3; b.legR.rotation.x = 0.25
      break
    case VENDOR_PHASE.BARRAGE: {
      // 「붕어빵 백열난타」: 몸을 비틀며 좌우 주먹을 번갈아 뻗는다(빠름)
      const j = Math.sin(pt * 30)
      b.body.rotation.set(0.16, j * 0.28, 0)
      b.armL.rotation.set(-1.55 - Math.max(0, j) * 0.35, 0, 0.05 + Math.max(0, j) * 0.2)
      b.armR.rotation.set(-1.55 - Math.max(0, -j) * 0.35, 0, -0.05 - Math.max(0, -j) * 0.2)
      b.legL.rotation.x = -0.35; b.legR.rotation.x = 0.3
      b.root.position.y = Math.abs(j) * 0.02
      break
    }
    case VENDOR_PHASE.CALM: {
      // 크게 한숨: 어깨가 올라갔다(0~0.7초) 푹 처진다
      const up = pt < 0.7 ? Math.sin(pt / 0.7 * Math.PI) : 0
      b.body.position.y = 0.6 + up * 0.05
      b.armL.rotation.x = -0.2 * up; b.armR.rotation.x = -0.2 * up
      b.head.rotation.x = pt < 0.6 ? -0.25 * up : Math.min(0.5, (pt - 0.6) * 1.2)
      break
    }
    case VENDOR_PHASE.SEATED:
      // 부서진 노점 옆 바닥에 털썩, 고개 숙이고 가끔 한숨
      b.root.position.y = -0.44
      b.legL.rotation.set(-1.45, 0, -0.12); b.legR.rotation.set(-1.45, 0, 0.12)
      b.body.rotation.x = 0.28 + Math.sin(t * 0.8) * 0.03
      b.head.rotation.x = 0.42 + Math.sin(t * 0.8) * 0.05
      b.armL.rotation.set(-0.85, 0, 0.25); b.armR.rotation.set(-0.85, 0, -0.25)
      break
    default:
      break
  }
  // 머리 김(분노) / 한숨 김(입 앞)
  if (headSteam.visible) {
    const src = headSteam.userData.sources[0]
    if (v.phase === VENDOR_PHASE.CALM) {
      src.p[0] = v.x + Math.sin(v.yaw) * 0.3; src.p[1] = 1.22; src.p[2] = v.z + Math.cos(v.yaw) * 0.3
      src.drift[0] = Math.sin(v.yaw) * 0.6; src.drift[2] = Math.cos(v.yaw) * 0.6; src.rise = 0.25; src.size = 0.1
      if (pt > 1.2) headSteam.visible = false
    } else {
      src.p[0] = v.x; src.p[1] = 1.58 + b.root.position.y; src.p[2] = v.z
      src.drift[0] = 0; src.drift[2] = 0; src.rise = 0.55; src.size = 0.08
    }
    animateSteam(headSteam, t)
  }
}

function updateTelegraph(built, st, v) {
  const tg = built.telegraph
  const on = v.phase === VENDOR_PHASE.TELEGRAPH || v.phase === VENDOR_PHASE.BARRAGE
  tg.visible = on
  if (!on) return
  tg.position.set(v.areaX, 0.035, v.areaZ)
  const m = tg.userData.material
  if (v.phase === VENDOR_PHASE.TELEGRAPH) {
    const k = Math.min(1, ((getRuntimeElapsedMs() - v.phaseStartMs) / 1000) / BUNGEOPPANG_VENDOR_RAGE.telegraphSec)
    m.color.set(TELEGRAPH_PALETTE.danger); m.opacity = telegraphOpacity(0.4 + 0.18 * k)
  } else {
    m.color.set(TELEGRAPH_PALETTE.dangerStrike); m.opacity = telegraphOpacity(0.5) * (0.85 + 0.15 * Math.sin(st.t * 40))
  }
}

// 붕어빵 탄: 난타 중 0.075초마다 양손에서 번갈아 영역 안 아무 점으로 포물선(0.22초). 끝나면 사라진다. 그림만(피해는 틱).
function updateShots(built, st, v) {
  const sh = st.shots; const mesh = built.shots
  if (v.phase === VENDOR_PHASE.BARRAGE) {
    while (st.nextShotT <= st.t) {
      const i = sh.next; sh.next = (sh.next + 1) % SHOT_COUNT
      const side = st.shotHand ? 1 : -1; st.shotHand ^= 1
      const px = Math.cos(v.yaw) * side; const pz = -Math.sin(v.yaw) * side
      sh.fx[i] = v.x + Math.sin(v.yaw) * 0.35 + px * 0.2; sh.fz[i] = v.z + Math.cos(v.yaw) * 0.35 + pz * 0.2
      const a = hash(st.t * 37.1 + i) * Math.PI * 2; const r = Math.sqrt(hash(st.t * 11.3 + i * 3)) * BUNGEOPPANG_VENDOR_RAGE.areaRadiusUnits * 0.9
      sh.tx[i] = v.areaX + Math.cos(a) * r; sh.tz[i] = v.areaZ + Math.sin(a) * r
      sh.t0[i] = st.t
      st.nextShotT += SHOT_GAP_SEC
    }
  }
  let any = false
  for (let i = 0; i < SHOT_COUNT; i += 1) {
    const age = sh.t0[i] < 0 ? -1 : (st.t - sh.t0[i]) / SHOT_FLIGHT_SEC
    if (age < 0 || age > 1) {
      if (sh.t0[i] >= 0 && age > 1) sh.t0[i] = -1
      st.sc.set(0, 0, 0); st.p.set(0, -10, 0)
      mesh.setMatrixAt(i, st.mat.compose(st.p, st.q.identity(), st.sc))
      continue
    }
    any = true
    st.p.set(sh.fx[i] + (sh.tx[i] - sh.fx[i]) * age, 1.0 + (0.12 - 1.0) * age + Math.sin(age * Math.PI) * 0.3, sh.fz[i] + (sh.tz[i] - sh.fz[i]) * age)
    st.e.set(0.4, Math.atan2(sh.tx[i] - sh.fx[i], sh.tz[i] - sh.fz[i]) - Math.PI / 2, age * 9); st.q.setFromEuler(st.e)
    st.sc.setScalar(1)
    mesh.setMatrixAt(i, st.mat.compose(st.p, st.q, st.sc))
  }
  mesh.visible = any
  if (any || mesh.userData.wasVisible) mesh.instanceMatrix.needsUpdate = true
  mesh.userData.wasVisible = any
}

// 개발 빌드 스크린샷 전용: 켜져 있는 동안만 우선순위 프레임으로 게임 카메라를 3/4 시점에 두고 직접 그린다(게임 카메라 추적 뒤에 덮어쓴다).
function QaHeroCamera({ pos, look }) {
  const camera = useThree((st) => st.camera)
  useFrame(({ gl, scene }) => {
    camera.position.set(pos[0], pos[1], pos[2]); camera.lookAt(look[0], look[1], look[2]); camera.updateMatrixWorld()
    gl.render(scene, camera)
  }, 1)
  return null
}
