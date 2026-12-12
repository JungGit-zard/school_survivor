// Stage 7 「학교 앞 마을」 붕어빵 노점(시안 3) + 주인아저씨 런타임 (2026-12-05 Terry, threemini).
// 규칙 정본 lib/bungeoppangStall.js(수치는 전부 거기), 모델 components/expansion/bungeoppangStallModel.js, 자리 expansionContent stage7 layout.breakables.
// - 서 있는 동안: 로사리 콜라이더(아래 RigidBody) + 좀비 장애물(stageObjectColliders breakable 항목). 좀비·로사리가 닿을 때마다 HP가 깎이고
//   흔들린다. 마모 1단계 간판 기울어짐·김 하나, 2단계 간판 축 늘어짐·차양 처짐·김 없음.
// - 부서지면: 툰 파편(외곽선 없음) + 먼지, 큰 붕어빵 간판이 바닥에 떨어져 낮은 잔해로 남는다. 콜라이더가 빠진다(로사리·좀비 모두).
// - 주인아저씨: 분노(빨간 얼굴·머리 김·주먹) → 돌진 → 아주 짧은 바닥 예고 → 「붕어빵 백열난타」(붕어빵 탄 + 빠른 주먹)
//   → 2번 또는 12초 뒤 한숨 → 부서진 노점 옆에 주저앉는다. 사람이라 무기 표적이 아니고 좀비와 서로 무시한다.
// - 정지·레벨업 중에는 멈춘다(usePlayingFrame). 게임오버·클리어·스테이지 전환이면 예고·탄·남은 틱을 버린다(언마운트 또는 phase 구독).
// 매 프레임 할당 없음: 상태·스크래치·행렬은 ref에 한 번 만든다.
// 2026-12-05 단계 B(스8 노점 4개): 규칙·닿음·부서짐·주인 스텝·피해·로사리 콜라이더는 스8과 같은 공용 길
// (breakableStallRuntime.js · BreakableStallColliders.jsx · lib/bungeoppangStall.js createStallSet)의 노점 1개짜리 경우다. 그림은 그대로.
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { usePlayingFrame } from '../lib/usePlayingFrame.js'
import { useGameStore } from '../store/useGameStore.js'
import { stallQaHooksEnabled } from '../lib/qaBodyControls.js'
import { playerPos } from '../lib/refs.js'
import { getRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { preloadSfx } from '../lib/sfxRegistry.js'
import { stallPreloadSfxIds } from '../lib/stallSfx.js'
import { EXPANSION_STAGES } from '../lib/expansionContent.js'
import { TELEGRAPH_PALETTE, telegraphOpacity, buildTelegraphFeatherGeometry, circleLoop, addOpaqueVertexAlpha } from '../lib/telegraphStyle.js'
import { restoreBreakableStageObstacle } from './StageObjects/stageObjectColliders.js'
import {
  BUNGEOPPANG_VENDOR_RAGE, VENDOR_PHASE, cancelStallSetAttacks, claimStallContact, restartStallSetTelegraphs, stallWearLevel,
} from '../lib/bungeoppangStall.js'
import {
  MASCOT_STALL_BONES, animateSteam, createBungeoppangStallScene, disposeStallObject, localToWorld, setVendorFaceRage,
} from './expansion/bungeoppangStallModel.js'
import { breakStallEntry, createBreakableStallRuntime, recordStallHit, scanBreakableStallContacts, stepBreakableStallVendors } from './breakableStallRuntime.js'
import BreakableStallColliders from './BreakableStallColliders.jsx'
import { poseVendorRig } from './breakableStallVendorPose.js'
import {
  attachStallHitSlot, createStallHitFx, disposeStallHitFx, poseStallRecoil, stallGaugeYFor, stallHitSignSwing, stepStallHitSlot, stepStallHitSparks,
} from './breakableStallHitFx.js'

export { BUNGEOPPANG_VENDOR_DAMAGE_SOURCE } from './breakableStallRuntime.js'
// 스6 붕어빵 리어카(ClassicCartStall.jsx)가 아래 export 함수(예고 원·붕어빵 탄·아저씨 연출·정리)와 이 개수를 같이 쓴다 — 스7 동작은 그대로.
export const DEBRIS_COUNT = 26
export const SHOT_COUNT = 16
const SHOT_FLIGHT_SEC = 0.22
const SHOT_GAP_SEC = 0.075

export function getBungeoppangStallData(stageId) {
  return EXPANSION_STAGES[stageId]?.layout?.breakables?.find((b) => b.kind === 'bungeoppangStall') ?? null
}
export function hasBungeoppangStall(stageId) { return getBungeoppangStallData(stageId) != null }

const smooth = (a, b, k) => a + (b - a) * k

export function buildTelegraph(radius) {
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
  const [brokenIds, setBrokenIds] = useState(() => new Set())
  const built = useMemo(() => {
    if (!data) return null
    const scene = createBungeoppangStallScene(data, { debrisCount: DEBRIS_COUNT, shotCount: SHOT_COUNT })
    const telegraph = buildTelegraph(BUNGEOPPANG_VENDOR_RAGE.areaRadiusUnits)
    scene.root.add(telegraph)
    const hit = createStallHitFx(1)
    scene.root.add(hit.root)
    const ud = scene.stall.userData
    const solid = ud.body.userData.solidMesh
    attachStallHitSlot(hit, 0, { visual: scene.stall, yaw: scene.yaw, solidMesh: solid, ownMaterials: [ud.sign?.material], rect: scene.rect, gaugeY: stallGaugeYFor(solid), center: scene.origin })
    return { ...scene, telegraph, hit }
  }, [data])

  const s = useRef(null)
  if (s.current === null && built) {
    // 노점 1개짜리 노점 묶음(스8과 같은 런타임). stall·vendor는 그 한 항목의 별칭이다.
    const rt = createBreakableStallRuntime(stageId, [{ id: built.id, rect: built.rect, home: { x: built.home.x, z: built.home.z, yaw: built.yaw }, seat: built.seat }])
    const entry = rt.set.entries[0]
    s.current = {
      rt, entry, stall: entry.stall, vendor: entry.vendor, t: 0, breakT: -1,
      wear: { sign: 0, signX: 0, awning: 0, lean: 0 }, debris: null, shots: null, nextShotT: 0, shotHand: 0,
      lastPhase: VENDOR_PHASE.IDLE, faceRage: 0, mat: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(),
      p: new THREE.Vector3(), sc: new THREE.Vector3(), bounds: rt.bounds,
    }
    const st = s.current
    st.debris = { pos: new Float32Array(DEBRIS_COUNT * 3), vel: new Float32Array(DEBRIS_COUNT * 3), rot: new Float32Array(DEBRIS_COUNT * 3), spin: new Float32Array(DEBRIS_COUNT * 3), size: new Float32Array(DEBRIS_COUNT * 3), resting: 0, active: false }
    st.shots = { t0: new Float32Array(SHOT_COUNT).fill(-1), fx: new Float32Array(SHOT_COUNT), fz: new Float32Array(SHOT_COUNT), tx: new Float32Array(SHOT_COUNT), tz: new Float32Array(SHOT_COUNT), next: 0 }
  }

  // 판마다 노점은 새로 선다(같은 판 안 재생성 없음 — gameKey가 바뀌면 리마운트).
  useEffect(() => {
    if (!data) return undefined
    restoreBreakableStageObstacle(data.id)
    return () => restoreBreakableStageObstacle(data.id)
  }, [data])
  // 맞음 연출 먼저(빌려 쓴 몸 재질을 공용 재질로 돌려놓는다) → 노점 전체.
  useEffect(() => () => { if (built) { disposeStallHitFx(built.hit); disposeStallObject(built.root) } }, [built])
  // 노점·아저씨 소리를 판 시작에 미리 받아 디코드한다(싸움 한가운데 첫 재생에서 디코드하지 않게). 스7 = 아저씨 목소리만.
  useEffect(() => { if (built && import.meta.env?.MODE !== 'test') preloadSfx(stallPreloadSfxIds(['male'])) }, [built])
  // 게임오버·클리어: 진행 중인 예고·탄·남은 틱을 버린다. 정지·레벨업에서 돌아오면: 예고 중이었으면 예고를 처음부터 다시(로사리 자리로).
  useEffect(() => {
    if (!built) return undefined
    return useGameStore.subscribe((state, prev) => {
      if (state.phase === prev.phase) return
      const st = s.current
      if (!st) return
      if (state.phase === 'playing') { restartStallSetTelegraphs(st.rt.set, getRuntimeElapsedMs(), playerPos.x, playerPos.z); return }
      if (state.phase !== 'gameover' && state.phase !== 'cleared') return
      cancelAttack(built, st)
    })
  }, [built])

  // QA 훅(개발 빌드와 테스트 세션 /test 전용, heroCam은 개발 빌드에서만 그린다): 스크린샷용으로 노점을 깎거나 부수고, 스크린샷 카메라(heroCam)를 잠시 건다. 배포 빌드에는 없다
  // (import.meta.env.DEV = false). 게임 카메라·줌 규칙은 바꾸지 않는다 — heroCam이 null이면 아무것도 하지 않는다.
  const [heroCam, setHeroCam] = useState(null)
  useEffect(() => {
    if (!built || !stallQaHooksEnabled() || typeof window === 'undefined') return undefined
    window.__bungeoppangStallQa = {
      damage: (n = 10) => { const st = s.current; for (let i = 0; i < n; i += 1) { const r = claimStallContact(st.stall, `qa-${st.stall.hits}-${i}`, getRuntimeElapsedMs()); if (r === 'broken') { st.pendingBreak = true; break } } recordStallHit(st.entry, built.rect, n, playerPos.x, playerPos.z, true); return st.stall.hp },
      smash: () => { const st = s.current; st.stall.hp = 1; st.stall.cooldowns.clear(); if (claimStallContact(st.stall, 'qa-smash', getRuntimeElapsedMs()) === 'broken') st.pendingBreak = true; return st.stall.hp },
      heroCam: (pos, look) => setHeroCam(pos ? { pos, look } : null),
      state: () => ({ hp: s.current.stall.hp, broken: s.current.stall.broken, vendor: s.current.vendor.phase, stats: built.root.userData.stats, home: built.home, rect: built.rect }),
    }
    return () => { delete window.__bungeoppangStallQa }
  }, [built])

  usePlayingFrame((state, dt) => {
    if (!built) return
    const st = s.current
    st.t += dt
    const nowMs = getRuntimeElapsedMs()
    const live = useGameStore.getState()

    // ── 닿음 피해(서 있는 동안) ──
    if (!st.stall.broken && scanBreakableStallContacts(st.rt, nowMs)) {
      if (st.entry.contact === 'broken') st.pendingBreak = true
    }
    if (st.pendingBreak) { st.pendingBreak = false; breakStall(built, st, nowMs, setBrokenIds) }
    // ── 맞음 연출(번쩍임·밀림·불꽃·HP 막대·주인 반응) — 깎인 검사마다 한 번(breakableStallHitFx.js) ──
    stepStallHitSlot(built.hit, 0, st.entry, st.t, state.camera, st.rt.set.rules.stall)
    stepStallHitSparks(built.hit, st.t)

    poseStall(built, st, dt)
    if (st.debris.active) stepDebris(built, st, dt)

    // ── 주인아저씨 ── (첫 접촉: 1/3 전체를 큰 숫자 하나로 + 빨간 번쩍임 — breakableStallRuntime.js)
    const v = st.vendor
    // 탈출구에 빨려 들어가기 시작하면 예고·난타를 버린다.
    if (stepBreakableStallVendors(st.rt, nowMs, dt, live)) cancelAttack(built, st)
    if (v.phase !== st.lastPhase) onVendorPhase(built, st, v.phase)
    poseVendor(built, st, v, built.hit.slots[0].react)
    updateTelegraph(built, st, v)
    updateShots(built, st, v)
  })

  if (!built) return null
  return (
    <>
      <primitive object={built.root} dispose={null} />
      {import.meta.env?.DEV && heroCam && <QaHeroCamera pos={heroCam.pos} look={heroCam.look} />}
      <BreakableStallColliders rects={[{ id: built.id, ...built.rect }]} brokenIds={brokenIds} gameKey={gameKey} />
    </>
  )
}

export function cancelAttack(built, st) {
  cancelStallSetAttacks(st.rt.set, getRuntimeElapsedMs())
  built.telegraph.visible = false
  built.shots.visible = false
  st.shots.t0.fill(-1)
  built.headSteam.visible = false
}

// ── 부서짐 ──
function breakStall(built, st, nowMs, setBrokenIds) {
  setBrokenIds((prev) => new Set(prev).add(built.id))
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
    // 판자 조각(kind 1)은 얇은 쪽을 y로 둔다 — 멈출 때 x·z 회전을 0으로 눕히므로 0.3 높이로 서 있으면 납작해진 잔해를 뚫고 막대로 보였다
    // (2026-12-06, 리어카 ClassicCartStall.jsx와 같은 고침 — 그림만, 판정·타이밍 불변).
    const [sx, sy, sz] = kind === 0 ? [0.42, 0.06, 0.14] : kind === 1 ? [0.3, 0.06, 0.3] : kind === 2 ? [0.16, 0.16, 0.16] : kind === 3 ? [0.34, 0.05, 0.2] : [0.22, 0.1, 0.12]
    d.size[i * 3] = sx; d.size[i * 3 + 1] = sy; d.size[i * 3 + 2] = sz
  }
  d.active = true
  built.debris.visible = true
  // 장애물 은퇴 + 스토어 brokenStallIds + 주인 격노 + 부서짐 소리(breakableStallRuntime.js → lib/stallSfx.js)
  breakStallEntry(st.rt, st.entry, nowMs)
}
export function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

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
    poseStallRecoil(built.hit, 0, built.origin.x, built.origin.z) // 제자리·기울기 0(부서지면 맞음 연출은 멈춘다)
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
  // 맞음: 노점 전체가 미는 방향으로 밀렸다 돌아오며 기울고, 간판이 같이 흔들린다(breakableStallHitFx.js)
  poseStallRecoil(built.hit, 0, built.origin.x, built.origin.z)
  sign.rotation.z += stallHitSignSwing(built.hit, 0, st.t)
  // 김: 멀쩡 2줄기 · 1단계 1줄기 · 2단계 없음. 전구 빛도 줄어든다.
  animateSteam(ud.steamMesh, st.t, level === 0 ? 2 : level === 1 ? 1 : 0)
  ud.glow.material.opacity = level === 2 ? 0.18 : 0.5
}

// ── 주인아저씨 연출 ──
export function onVendorPhase(built, st, phase) {
  st.lastPhase = phase
  const rage = phase === VENDOR_PHASE.ENRAGED || phase === VENDOR_PHASE.CHASE || phase === VENDOR_PHASE.TELEGRAPH || phase === VENDOR_PHASE.BARRAGE || phase === VENDOR_PHASE.RECOVER
  const face = rage ? 1 : phase === VENDOR_PHASE.CALM ? 0.35 : 0
  if (face !== st.faceRage) { st.faceRage = face; setVendorFaceRage(built.vendor, face) }
  built.headSteam.visible = rage || phase === VENDOR_PHASE.CALM
  if (phase === VENDOR_PHASE.TELEGRAPH || phase === VENDOR_PHASE.BARRAGE) { st.nextShotT = st.t }
}

// react(선택) = 노점이 깎일 때 주인 반응(breakableStallHitFx slot.react). 마모 2단계 평소 자세면 머리 위 작은 김을 켠다(분노 김과 같은 메시).
export function poseVendor(built, st, v, react = null) {
  const { vendor, headSteam } = built
  const b = vendor.userData.bones
  const t = st.t; const pt = (getRuntimeElapsedMs() - v.phaseStartMs) / 1000
  poseVendorRig(vendor, v, t, pt, react)
  if (v.phase === VENDOR_PHASE.IDLE) headSteam.visible = !!react && react.mood >= 2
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

export function updateTelegraph(built, st, v) {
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
export function updateShots(built, st, v) {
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
export function QaHeroCamera({ pos, look }) {
  const camera = useThree((st) => st.camera)
  useFrame(({ gl, scene }) => {
    camera.position.set(pos[0], pos[1], pos[2]); camera.lookAt(look[0], look[1], look[2]); camera.updateMatrixWorld()
    gl.render(scene, camera)
  }, 1)
  return null
}
