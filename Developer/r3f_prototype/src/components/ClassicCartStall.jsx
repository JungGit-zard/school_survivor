// Stage 3 체육관·Stage 6 운동장 붕어빵 리어카(시안 1) + 붕어빵 아저씨 런타임 (기획 Planner/stage8_market_street_plan_20261205.md §12,
// 2026-12-06 levelmini 구현). 자리·상점 정본 lib/classicCartStalls.js, 규칙 lib/bungeoppangStall.js STALL_STAGE_RULES.stage3·stage6
// (스7 값 공유 + 205초 덮개), 모델 components/expansion/bungeoppangClassicCartModel.js(threemini).
// - 스7 노점(VillageBungeoppangStall.jsx)과 같은 공용 길: breakableStallRuntime.js(닿음·부서짐·주인 스텝·피해) + BreakableStallColliders.jsx.
//   예고 원·붕어빵 탄·아저씨 연출·정리 함수는 스7 컴포넌트의 것을 그대로 쓴다(스7 동작은 바뀌지 않음).
// - 다른 점: 리어카 자세(poseClassicCart — 마모·잔해·덮개), 파편이 카운터 쪽으로 튀고 양쪽 벽에서 멈춤, 205초 덮개(스8 셔터와 같은 방식,
//   덮개 뒤로는 안 깎이고 화나지 않은 아저씨는 앉아 쉰다), 상점(판매처 'bungeoppangCart' — 화면은 스8 상점 UI가 HUD에서 그대로 뜬다).
// - 정지·레벨업 중에는 멈춘다(usePlayingFrame). 게임오버·클리어·스테이지 전환이면 예고·탄·남은 틱을 버린다. 매 프레임 할당 없음.
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { usePlayingFrame } from '../lib/usePlayingFrame.js'
import { useGameStore } from '../store/useGameStore.js'
import { stallQaHooksEnabled } from '../lib/qaBodyControls.js'
import { getRuntimeElapsedMs, setRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { preloadSfx } from '../lib/sfxRegistry.js'
import { cueStallCover, stallPreloadSfxIds } from '../lib/stallSfx.js'
import { playerPos } from '../lib/refs.js'
import { SHOP_SFX } from '../lib/stageShopSfx.js'
import { getClassicCartStall } from '../lib/classicCartStalls.js'
import { restoreBreakableStageObstacle } from './StageObjects/stageObjectColliders.js'
import {
  BUNGEOPPANG_VENDOR_RAGE, VENDOR_PHASE, claimStallContact, isStallShutterTime, shutterStallSet, stallWearLevel,
} from '../lib/bungeoppangStall.js'
import {
  CLASSIC_CART_COVER_SEC, CLASSIC_CART_WEAR, animateSteam, classicCartSteamSources, createClassicCartScene, disposeStallObject, localToWorld,
  poseClassicCart,
} from './expansion/bungeoppangClassicCartModel.js'
import {
  breakStallEntry, clearRagingVendors, createBreakableStallRuntime, recordStallHit, scanBreakableStallContacts, stallPhaseChangeAction, stepBreakableStallVendors,
} from './breakableStallRuntime.js'
import BreakableStallColliders from './BreakableStallColliders.jsx'
import { poseVendorRig } from './breakableStallVendorPose.js'
import {
  attachStallHitSlot, createStallHitFx, disposeStallHitFx, poseStallRecoil, stallGaugeYFor, stallHitSignSwing, stepStallHitSlot, stepStallHitSparks,
} from './breakableStallHitFx.js'
import {
  DEBRIS_COUNT, QaHeroCamera, SHOT_COUNT, buildTelegraph, cancelAttack, hash, onVendorPhase, poseVendor, updateShots, updateTelegraph,
} from './VillageBungeoppangStall.jsx'

export function hasClassicCartStall(stageId) { return getClassicCartStall(stageId) != null }

const smooth = (a, b, k) => a + (b - a) * k
// 덮개를 다 내린 뒤 화나지 않은 아저씨가 앉는 시점(덮개 시간의 60% — 스8 셔터 뒤 주인과 같은 비율).
const SIT_AFTER_COVER_FRACTION = 0.6

export default function ClassicCartStall({ stageId, gameKey }) {
  const data = getClassicCartStall(stageId)
  const [brokenIds, setBrokenIds] = useState(() => new Set())
  const built = useMemo(() => {
    if (!data) return null
    const scene = createClassicCartScene(data, { stage: stageId, debrisCount: DEBRIS_COUNT, shotCount: SHOT_COUNT })
    const telegraph = buildTelegraph(BUNGEOPPANG_VENDOR_RAGE.areaRadiusUnits)
    scene.root.add(telegraph)
    const hit = createStallHitFx(1)
    scene.root.add(hit.root)
    const ud = scene.stall.userData
    const solid = ud.body.userData.solidMesh
    // 번쩍임: 몸·차양·판(병합 몸 1개 — 재질을 이 리어카 몫으로 복제) + 손글씨(이 리어카만 쓰는 재질).
    attachStallHitSlot(hit, 0, { visual: scene.stall, yaw: scene.yaw, solidMesh: solid, ownMaterials: [ud.lettering?.material], rect: scene.rect, gaugeY: stallGaugeYFor(solid), center: scene.origin })
    return { ...scene, telegraph, hit }
  }, [data, stageId])

  const s = useRef(null)
  if (s.current === null && built) {
    // 노점 1개짜리 묶음(스7·스8과 같은 런타임). stall·vendor는 그 한 항목의 별칭이다.
    const rt = createBreakableStallRuntime(stageId, [{ id: built.id, rect: built.rect, home: { x: built.home.x, z: built.home.z, yaw: built.yaw }, seat: built.seat }])
    const entry = rt.set.entries[0]
    s.current = {
      rt, entry, stall: entry.stall, vendor: entry.vendor, t: 0, breakT: -1, coverT0: -1, forceCover: false,
      wear: { sign: 0, signX: 0, awning: 0, lean: 0 }, debris: null, shots: null, nextShotT: 0, shotHand: 0,
      lastPhase: VENDOR_PHASE.IDLE, faceRage: 0, mat: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(),
      p: new THREE.Vector3(), sc: new THREE.Vector3(), bounds: rt.bounds, seated: { phase: VENDOR_PHASE.SEATED, x: 0, z: 0, yaw: 0 },
    }
    const st = s.current
    st.debris = { pos: new Float32Array(DEBRIS_COUNT * 3), vel: new Float32Array(DEBRIS_COUNT * 3), rot: new Float32Array(DEBRIS_COUNT * 3), spin: new Float32Array(DEBRIS_COUNT * 3), size: new Float32Array(DEBRIS_COUNT * 3), active: false }
    st.shots = { t0: new Float32Array(SHOT_COUNT).fill(-1), fx: new Float32Array(SHOT_COUNT), fz: new Float32Array(SHOT_COUNT), tx: new Float32Array(SHOT_COUNT), tz: new Float32Array(SHOT_COUNT), next: 0 }
  }

  // 판마다 리어카는 새로 선다(같은 판 안 재생성 없음 — gameKey가 바뀌면 리마운트).
  useEffect(() => {
    if (!data) return undefined
    restoreBreakableStageObstacle(data.id)
    return () => restoreBreakableStageObstacle(data.id)
  }, [data])
  useEffect(() => () => {
    clearRagingVendors(s.current?.rt) // 스테이지 전환·판 리마운트: 화난 주인 목록(상점 막힘)을 남기지 않는다
    if (built) { disposeStallHitFx(built.hit); disposeStallObject(built.root) } // 맞음 연출 먼저(빌린 몸 재질을 공용으로 돌려놓는다)
  }, [built])
  // 아저씨 목소리 + 상점 버튼·카드·구매·버프 소리를 판 시작에 미리 받아 둔다(스8 세일·셔터·뻥튀기 소리는 이 판에 없음).
  useEffect(() => {
    if (!built || import.meta.env?.MODE === 'test') return
    preloadSfx([...stallPreloadSfxIds(['male']), SHOP_SFX.appear, SHOP_SFX.cardOpen, SHOP_SFX.buy, SHOP_SFX.refuse, SHOP_SFX.buffStart, SHOP_SFX.buffEnding])
  }, [built])
  // 게임오버·클리어: 진행 중인 예고·탄·남은 틱을 버린다. 정지·레벨업·상점 카드에서 돌아오면 예고를 처음부터 다시(로사리 자리로).
  useEffect(() => {
    if (!built) return undefined
    return useGameStore.subscribe((state, prev) => {
      const st = s.current
      if (!st) return
      if (stallPhaseChangeAction(st.rt, state, prev, getRuntimeElapsedMs()) === 'end') cancelAttack(built, st)
    })
  }, [built])

  // QA 훅(개발 빌드와 테스트 세션 /test 전용 — 일반 주소의 배포 빌드에는 없다. heroCam은 개발 빌드에서만 그린다): 리어카 깎기·부수기, 덮개 당기기, 시계 앞으로, 스크린샷 카메라. 게임 카메라·줌은 그대로.
  const [heroCam, setHeroCam] = useState(null)
  useEffect(() => {
    if (!built || !stallQaHooksEnabled() || typeof window === 'undefined') return undefined
    const rules = () => s.current.rt.set.rules.stall
    window.__classicCartQa = {
      damage: (n = 10) => { const st = s.current; for (let i = 0; i < n; i += 1) { const r = claimStallContact(st.stall, `qa-${st.stall.hits}-${i}`, getRuntimeElapsedMs(), rules()); if (r === 'broken') { st.pendingBreak = true; break } } recordStallHit(st.entry, built.rect, n, playerPos.x, playerPos.z, true); return st.stall.hp },
      smash: () => { const st = s.current; st.stall.hp = 1; st.stall.cooldowns.clear(); if (claimStallContact(st.stall, 'qa-smash', getRuntimeElapsedMs(), rules()) === 'broken') st.pendingBreak = true; return st.stall.hp },
      cover: () => { s.current.forceCover = true },
      warpTo: (sec) => { if (sec * 1000 > getRuntimeElapsedMs()) setRuntimeElapsedMs(sec * 1000); return getRuntimeElapsedMs() },
      heroCam: (pos, look) => setHeroCam(pos ? { pos, look } : null),
      state: () => ({ hp: s.current.stall.hp, broken: s.current.stall.broken, shuttered: s.current.stall.shuttered, vendor: s.current.vendor.phase, stats: built.root.userData.stats, home: built.home, seat: built.seat, rect: built.rect }),
    }
    return () => { delete window.__classicCartQa }
  }, [built])

  usePlayingFrame((state, dt) => {
    if (!built) return
    const st = s.current
    st.t += dt
    const nowMs = getRuntimeElapsedMs()
    const live = useGameStore.getState()
    const { set } = st.rt

    // ── 205초 덮개(마틸다 예고): 서 있는 리어카는 덮개를 내리고 그 뒤로는 깎이지 않는다(이미 화난 아저씨는 끝까지 간다) ──
    if (!set.shuttered && (st.forceCover || isStallShutterTime(set, nowMs))) {
      st.forceCover = false
      shutterStallSet(set)
      if (st.stall.shuttered) {
        st.coverT0 = st.t
        cueStallCover(built.origin.x, built.origin.z, playerPos.x, playerPos.z) // 덮개가 내려오기 시작하는 순간 한 번(lib/stallSfx.js, soundmini)
      }
    }

    // ── 닿음 피해(서 있고 덮개가 없는 동안) ──
    if (!st.stall.broken && scanBreakableStallContacts(st.rt, nowMs)) {
      if (st.entry.contact === 'broken') st.pendingBreak = true
    }
    if (st.pendingBreak) { st.pendingBreak = false; breakCart(built, st, nowMs, setBrokenIds) }
    // ── 맞음 연출(번쩍임·밀림·불꽃·HP 막대·아저씨 반응) — 깎인 검사마다 한 번. 덮개·부서짐부터 멈춘다(breakableStallHitFx.js) ──
    stepStallHitSlot(built.hit, 0, st.entry, st.t, state.camera, set.rules.stall)
    stepStallHitSparks(built.hit, st.t)

    poseCart(built, st, dt)
    if (st.debris.active) stepCartDebris(built, st, dt)

    // ── 붕어빵 아저씨 ── (첫 접촉: 1/3 전체를 큰 숫자 하나로 + 빨간 번쩍임 — breakableStallRuntime.js)
    const v = st.vendor
    if (stepBreakableStallVendors(st.rt, nowMs, dt, live)) cancelAttack(built, st)
    if (v.phase !== st.lastPhase) onVendorPhase(built, st, v.phase)
    if (v.phase === VENDOR_PHASE.IDLE && st.coverT0 >= 0 && st.t - st.coverT0 > CLASSIC_CART_COVER_SEC * SIT_AFTER_COVER_FRACTION) {
      // 덮개를 내린 리어카의 아저씨(화나지 않은 채)는 자기 자리에 앉아 쉰다(가게 닫음 — 스8 셔터 뒤 주인과 같음).
      const sd = st.seated; sd.x = v.x; sd.z = v.z; sd.yaw = v.yaw
      poseVendorRig(built.vendor, sd, st.t, (getRuntimeElapsedMs() - v.phaseStartMs) / 1000)
    } else poseVendor(built, st, v, built.hit.slots[0].react)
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

// ── 부서짐: 리어카가 납작해지고(poseClassicCart 잔해), 파편은 카운터 쪽으로 튄다 ──
function breakCart(built, st, nowMs, setBrokenIds) {
  setBrokenIds((prev) => new Set(prev).add(built.id))
  st.breakT = st.t
  const ud = built.stall.userData
  ud.steamMesh.material.color.set('#B9B2A6'); ud.steamMesh.material.emissive.set('#8E877C') // 김 메시는 먼지 한 번(회색)으로 쓴다
  const d = st.debris
  const tmp = { x: 0, z: 0 }
  // 카운터 쪽(로컬 +z = 월드 (sin yaw, cos yaw)). 스3 = +x(코트 가운데), 스6 = −x(운동장 가운데).
  const pushX = Math.sin(built.yaw) * 0.5; const pushZ = Math.cos(built.yaw) * 0.5
  for (let i = 0; i < DEBRIS_COUNT; i += 1) {
    const lx = -0.9 + 1.8 * hash(i * 3.1); const lz = -0.45 + 0.9 * hash(i * 7.7)
    localToWorld(built.origin, built.yaw, lx, lz, tmp)
    d.pos[i * 3] = tmp.x; d.pos[i * 3 + 1] = 0.4 + 1.3 * hash(i * 5.3); d.pos[i * 3 + 2] = tmp.z
    const ox = tmp.x - built.origin.x; const oz = tmp.z - built.origin.z; const ol = Math.hypot(ox, oz) || 1
    const sp = 0.6 + 1.0 * hash(i * 9.1)
    d.vel[i * 3] = ox / ol * sp + pushX; d.vel[i * 3 + 1] = 2.2 + 1.4 * hash(i * 2.3); d.vel[i * 3 + 2] = oz / ol * sp + pushZ
    for (let k = 0; k < 3; k += 1) { d.rot[i * 3 + k] = hash(i * 13 + k) * 6.28; d.spin[i * 3 + k] = (hash(i * 17 + k) - 0.5) * 18 }
    const kind = i % 5
    // 판자 조각(kind 1)은 얇은 쪽을 y로 둔다 — 멈출 때 x·z 회전을 0으로 눕히므로, 0.3 높이로 서 있으면 납작해진 차양(꼭대기 ≈0.3)을 뚫고
    // 검정·빨강 막대로 위에 보였다(2026-12-06 실제 판 확인). 날아가는 동안은 아무 방향으로 돌므로 모양은 같다.
    const [sx, sy, sz] = kind === 0 ? [0.42, 0.06, 0.14] : kind === 1 ? [0.3, 0.06, 0.3] : kind === 2 ? [0.16, 0.16, 0.16] : kind === 3 ? [0.34, 0.05, 0.2] : [0.22, 0.1, 0.12]
    d.size[i * 3] = sx; d.size[i * 3 + 1] = sy; d.size[i * 3 + 2] = sz
  }
  d.active = true
  built.debris.visible = true
  // 장애물 은퇴 + 스토어 brokenStallIds(상점 닫힘) + 아저씨 격노 + 부서짐 소리(breakableStallRuntime.js → lib/stallSfx.js)
  breakStallEntry(st.rt, st.entry, nowMs)
}

function stepCartDebris(built, st, dt) {
  const d = st.debris; const mesh = built.debris
  let resting = 0
  for (let i = 0; i < DEBRIS_COUNT; i += 1) {
    const j = i * 3
    const half = d.size[j + 1] * 0.5
    // 양쪽 벽 너머로는 날아가지 않는다 — 조각 가운데가 아니라 조각 끝이 벽 안쪽에 멈추게(벽에 0.1u 붙은 리어카).
    const maxX = st.bounds.halfX - 0.05 - Math.max(d.size[j], d.size[j + 2]) * 0.5
    if (d.vel[j] !== 0 || d.vel[j + 1] !== 0 || d.vel[j + 2] !== 0) {
      d.vel[j + 1] -= 12 * dt
      d.pos[j] += d.vel[j] * dt; d.pos[j + 1] += d.vel[j + 1] * dt; d.pos[j + 2] += d.vel[j + 2] * dt
      if (d.pos[j] > maxX) { d.pos[j] = maxX; d.vel[j] *= -0.4 } else if (d.pos[j] < -maxX) { d.pos[j] = -maxX; d.vel[j] *= -0.4 }
      for (let k = 0; k < 3; k += 1) d.rot[j + k] += d.spin[j + k] * dt
      if (d.pos[j + 1] <= half) {
        d.pos[j + 1] = half
        if (Math.abs(d.vel[j + 1]) < 1.2) {
          d.vel[j] = 0; d.vel[j + 1] = 0; d.vel[j + 2] = 0
          d.rot[j] = 0; d.rot[j + 2] = 0 // 바닥에 눕힌다(납작한 면이 아래)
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

// ── 리어카 자세: 흔들림 · 마모 · 덮개 · 잔해 ──
function poseCart(built, st, dt) {
  const { stall } = built
  const ud = stall.userData
  if (st.breakT >= 0) {
    const bt = st.t - st.breakT
    poseStallRecoil(built.hit, 0, built.origin.x, built.origin.z) // 제자리·기울기 0(부서지면 맞음 연출은 멈춘다)
    poseClassicCart(stall, { wear: st.wear, breakSec: bt })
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
  const level = stallWearLevel(st.stall, st.rt.set.rules.stall)
  const target = CLASSIC_CART_WEAR[level] ?? CLASSIC_CART_WEAR[0]
  const w = st.wear; const k = Math.min(1, dt * 6)
  w.sign = smooth(w.sign, target.sign, k)
  w.signX = smooth(w.signX, target.signX, k)
  w.awning = smooth(w.awning, target.awning, k)
  w.lean = smooth(w.lean, target.lean, k)
  // 맞음: 리어카 전체가 미는 방향으로 밀렸다 돌아오며 기울고, 판이 같이 흔들린다(breakableStallHitFx.js — 덮개 뒤로는 0)
  poseStallRecoil(built.hit, 0, built.origin.x, built.origin.z)
  const signSwing = stallHitSignSwing(built.hit, 0, st.t)
  const cover = st.coverT0 >= 0 ? Math.min(1, (st.t - st.coverT0) / CLASSIC_CART_COVER_SEC) : 0
  poseClassicCart(stall, { wear: w, breakSec: -1, cover, signSwing })
  // 김: 멀쩡 2줄기 · 1단계 1줄기 · 2단계·덮개 없음. 전구 빛도 줄어든다(덮개 중에는 모델이 빛을 끈다).
  animateSteam(ud.steamMesh, st.t, classicCartSteamSources(level, { cover }))
  if (cover <= 0) ud.glow.material.opacity = level === 2 ? 0.18 : (ud.glowOpacity ?? 0.5)
}
