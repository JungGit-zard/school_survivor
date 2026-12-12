// Stage 8 「새싹 상점가」 주인 있는 노점 4개 — 부서지는 노점 + 화난 주인(2026-12-05 단계 B, threemini).
// 기획 Planner/stage8_market_street_plan_20261205.md §5-7·§6-1·§11-2, Terry 결정 12-05 "노점 주인은 모두 격노한다".
// 규칙·값: lib/bungeoppangStall.js(STALL_STAGE_RULES.stage8 — HP 45, 205초 셔터, 단골 난타 1번; 추격·예고·원·틱은 스7과 같다).
// 런타임: breakableStallRuntime.js(스7과 같은 길 — 노점 id마다 상태, 닿음, 부서짐 기록, 주인 스텝, 피해), 로사리 콜라이더 BreakableStallColliders.jsx.
// 그림:
//   - 노점·주인 몸 = 단계 A 보드(marketProps.js sellingStalls — 노점마다 스7과 같은 뼈 배치의 SkinnedMesh, 주인 리그). 여기서는 뼈와
//     주인 위치·자세만 움직인다: 마모 1단계 간판 기울기, 2단계 간판 늘어짐·차양 처짐·김 꺼짐, 부서지면 몸·차양 접힘 + 간판 떨어짐 + 등불·김 꺼짐.
//   - 효과 = expansion/marketStallEffects.js(노점 4개가 나눠 쓰는 인스턴스 메시: 예고 원 1, 음식 탄 종류마다 1, 파편 1, 김·먼지 1, 셔터 2).
//   - 주인 넷은 단계 A 차림 그대로 화낸다(빨간 얼굴·머리 김), 난타 도구 = 자기 손 도구(집게·국자·뒤집개), 탄 = 자기 노점 음식.
// 정지·레벨업 중에는 멈추고(usePlayingFrame), 판 끝·스테이지 전환이면 예고·탄·남은 틱을 버린다. 매 프레임 할당 없음.
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { usePlayingFrame } from '../lib/usePlayingFrame.js'
import { useGameStore } from '../store/useGameStore.js'
import { stallQaHooksEnabled } from '../lib/qaBodyControls.js'
import { playerPos } from '../lib/refs.js'
import { getRuntimeElapsedMs, setRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { preloadSfx } from '../lib/sfxRegistry.js'
import { stallPreloadSfxIds, vendorVoiceKind } from '../lib/stallSfx.js'
import { createFlashSaleSfxTracker, cueShutterDown, stage8ShopPreloadSfxIds, stepFlashSaleSfx } from '../lib/stageShopSfx.js'
import { expansionBossPreloadSfxIds, marketChiefPreloadSfxIds } from '../lib/enemyAbilitySfx.js'
import { getFlashSaleAt } from '../lib/stageShops.js'
import { EXPANSION_BOSSES, EXPANSION_STAGES } from '../lib/expansionContent.js'
import { TELEGRAPH_PALETTE, telegraphOpacity } from '../lib/telegraphStyle.js'
import { restoreBreakableStageObstacle } from './StageObjects/stageObjectColliders.js'
import {
  BUNGEOPPANG_VENDOR_RAGE, VENDOR_PHASE, cancelStallSetAttacks, claimStallContact, isStallShutterTime,
  shutterStallSet, stallWearLevel,
} from '../lib/bungeoppangStall.js'
import { STEAM_PER_SOURCE, setVendorFaceRage, triCount } from './expansion/bungeoppangStallModel.js'
import { MARKET_STALL_SPECS, marketStallYaw, marketYawFromDeg } from './expansion/marketStallModel.js'
import { setMarketStallLamp, setMarketStallSteam } from './expansion/marketProps.js'
import {
  MARKET_DEBRIS_PER_STALL, MARKET_SHOT_COUNT, MARKET_SHUTTER_DROP_SEC, MARKET_SHUTTER_FRAME, createMarketStallEffects, disposeMarketStallEffects,
  marketStallEffectsStats,
} from './expansion/marketStallEffects.js'
import { breakStallEntry, clearRagingVendors, createBreakableStallRuntime, recordStallHit, scanBreakableStallContacts, stallPhaseChangeAction, stepBreakableStallVendors } from './breakableStallRuntime.js'
import BreakableStallColliders from './BreakableStallColliders.jsx'
import { poseVendorRig } from './breakableStallVendorPose.js'
import {
  attachStallHitSlot, createStallHitFx, disposeStallHitFx, poseStallRecoil, stallGaugeYFor, stallHitSignSwing, stepStallHitSlot, stepStallHitSparks,
} from './breakableStallHitFx.js'

const SHOT_FLIGHT_SEC = 0.22
const SHOT_GAP_SEC = 0.075
const BOARD_NAME = 'market-hand-built-props'
// 간판 떨어짐(노점 로컬): 받침점이 바닥 근처로, 앞으로 조금, 뒤로 넘어진다. 시안 3은 스7 값 그대로.
const SIGN_FALL = Object.freeze({ mascot: Object.freeze({ y: 0.08, dz: 0.52, rx: -0.95 }), kit: Object.freeze({ y: 0.12, dz: 0.2, rx: -1.2 }) })
const DEBRIS_BOX = Object.freeze({ mascot: Object.freeze([0.9, 0.45]), kit: Object.freeze([1.1, 0.55]) })

const defsCache = new Map()
/**
 * 스테이지 데이터(layout.marketStalls hasVendor + layout.obstacles)에서 주인 있는 노점 목록. 순서 = 데이터 순서.
 * 2026-12-09 배치 A2: rect.rotationY = 노점 회전(장애물 yawDeg → (180 − yawDeg)°, 콜라이더·닿음 검사가 같은 값을 쓴다),
 * home = 노점 옆 끝 0.4u 자리(vendorUnits)와 노점이 보는 쪽(vendorYawDeg, 없으면 노점 각) — 얼굴이 카메라 쪽.
 * 한숨 뒤 주저앉는 자리(seat) = 그 자리 그대로: 격노 → 걸어 돌아옴 → 주저앉음이 늘 새 자리(부서진 노점 옆)로 돌아온다.
 */
export function getMarketBreakableStallDefs(stageId) {
  if (defsCache.has(stageId)) return defsCache.get(stageId)
  const layout = EXPANSION_STAGES[stageId]?.layout
  const obstacles = new Map((layout?.obstacles ?? []).map((o) => [o.id, o]))
  const defs = (layout?.marketStalls ?? []).filter((s) => s.hasVendor && obstacles.has(s.obstacleId)).map((s) => {
    const o = obstacles.get(s.obstacleId)
    const rotationY = marketStallYaw(o)
    const vendorYaw = Number.isFinite(s.vendorYawDeg) ? marketYawFromDeg(s.vendorYawDeg) : rotationY
    return Object.freeze({
      id: o.id, look: MARKET_STALL_SPECS[o.id]?.look ?? 'bungeo', model: MARKET_STALL_SPECS[o.id]?.model === 'mascot' ? 'mascot' : 'kit',
      rect: Object.freeze({ x: o.xUnits, z: o.zUnits, halfX: o.halfXUnits, halfZ: o.halfZUnits, rotationY }),
      home: Object.freeze({ x: s.vendorUnits[0], z: s.vendorUnits[1], yaw: vendorYaw }), seat: Object.freeze({ x: s.vendorUnits[0], z: s.vendorUnits[1] }),
    })
  })
  const frozen = Object.freeze(defs)
  defsCache.set(stageId, frozen)
  return frozen
}
export function hasMarketBreakableStalls(stageId) { return getMarketBreakableStallDefs(stageId).length > 0 }

const smooth = (a, b, k) => a + (b - a) * k
function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

function createVisualState(defs) {
  return defs.map((d) => ({
    obj: null, bones: null, model: null, origin: null, signPivot: null, vendor: null, kind: d.model, shutterDone: false,
    wear: { sign: 0, signX: 0, awning: 0, lean: 0 }, level: 0, breakT: -1, steamOff: false,
    faceRage: 0, lastPhase: VENDOR_PHASE.IDLE, nextShotT: 0, shotHand: 0, shutterT0: -1,
    shots: { t0: new Float32Array(MARKET_SHOT_COUNT).fill(-1), fx: new Float32Array(MARKET_SHOT_COUNT), fz: new Float32Array(MARKET_SHOT_COUNT), tx: new Float32Array(MARKET_SHOT_COUNT), tz: new Float32Array(MARKET_SHOT_COUNT), next: 0, any: false },
    debris: { pos: new Float32Array(MARKET_DEBRIS_PER_STALL * 3), vel: new Float32Array(MARKET_DEBRIS_PER_STALL * 3), rot: new Float32Array(MARKET_DEBRIS_PER_STALL * 3), spin: new Float32Array(MARKET_DEBRIS_PER_STALL * 3), size: new Float32Array(MARKET_DEBRIS_PER_STALL * 3), active: false, shown: false },
    head: { on: false, wasOn: false, p: [0, 0, 0], drift: [0, 0, 0], rise: 0.55, size: 0.08, speed: 1.6, phase: 0, time: 0 },
    dust: { on: false, wasOn: false, p: [0, 0.25, 0], drift: [0, 0, 0.4], rise: 0.6, size: 0.32, speed: 1, phase: 0, time: 0 },
  }))
}

export default function MarketBreakableStalls({ stageId, gameKey }) {
  const defs = useMemo(() => getMarketBreakableStallDefs(stageId), [stageId])
  const [brokenIds, setBrokenIds] = useState(() => new Set())
  const fx = useMemo(() => (defs.length ? createMarketStallEffects(defs) : null), [defs])
  // 맞음 연출(노점마다 번쩍임·밀림·불꽃·HP 막대 — breakableStallHitFx.js). 노점 몸은 보드가 붙을 때(attachBoard) 건다.
  const hit = useMemo(() => (defs.length ? createStallHitFx(defs.length) : null), [defs])
  const scene = useThree((st) => st.scene)
  const gl = useThree((st) => st.gl)
  const cameraRef = useRef(null); cameraRef.current = useThree((st) => st.camera)
  const s = useRef(null)
  if (s.current === null && fx) {
    const rt = createBreakableStallRuntime(stageId, defs)
    s.current = {
      rt, vis: createVisualState(defs), board: null, hit, nextLookupT: 0, t: 0, shutterOpacityT: 0, saleSfx: createFlashSaleSfxTracker(),
      mat: new THREE.Matrix4(), m2: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), p: new THREE.Vector3(), sc: new THREE.Vector3(),
      zero: new THREE.Matrix4().makeScale(0, 0, 0), up: new THREE.Vector3(0, 1, 0), seated: { phase: VENDOR_PHASE.SEATED, x: 0, z: 0, yaw: 0 },
    }
  }

  // 판마다 노점은 새로 선다(같은 판 안 재생성 없음 — gameKey가 바뀌면 리마운트).
  useEffect(() => {
    for (const d of defs) restoreBreakableStageObstacle(d.id)
    return () => { for (const d of defs) restoreBreakableStageObstacle(d.id) }
  }, [defs])
  // 노점·주인(남녀)·상점·세일·셔터·치프 E119 떡메·이 스테이지 보스(스8 B12 주판알·확성기) 소리를 판 시작에 미리 받아 디코드한다
  // (싸움 한가운데 첫 재생에서 디코드하지 않게).
  useEffect(() => {
    if (!fx || import.meta.env?.MODE === 'test') return
    const bossIds = Object.values(EXPANSION_BOSSES).filter((boss) => boss.stageId === stageId).flatMap(expansionBossPreloadSfxIds)
    preloadSfx([...stallPreloadSfxIds(defs.map(vendorVoiceKind)), ...stage8ShopPreloadSfxIds(), ...marketChiefPreloadSfxIds(), ...bossIds])
  }, [fx, defs, stageId])
  useEffect(() => () => {
    const st = s.current
    clearRagingVendors(st?.rt) // 스테이지 전환·판 리마운트: 화난 주인 목록(상점 막힘)을 남기지 않는다
    if (st?.board) resetBoardVisuals(st)
    if (fx) disposeMarketStallEffects(fx)
  }, [fx])
  // 빌려 쓴 노점 몸 재질을 보드에 돌려놓고(보드는 다른 컴포넌트 것) 연출 메시를 치운다.
  useEffect(() => () => { if (hit) disposeStallHitFx(hit) }, [hit])
  // 게임오버·클리어: 진행 중인 예고·탄·남은 틱을 버린다. 정지·레벨업에서 돌아오면 예고 중인 주인마다 예고를 처음부터(로사리 자리로).
  useEffect(() => {
    if (!fx) return undefined
    return useGameStore.subscribe((state, prev) => {
      if (state.phase === prev.phase) return
      const st = s.current
      if (!st) return
      if (stallPhaseChangeAction(st.rt, state, prev, getRuntimeElapsedMs()) !== 'end') return
      cancelAll(fx, st)
    })
  }, [fx])

  // QA 훅(개발 빌드와 테스트 세션 /test 전용 — 일반 주소의 배포 빌드에는 없다. heroCam은 개발 빌드에서만 그린다): 노점 깎기·부수기(넷 한꺼번에), 셔터 당기기, 로사리 HP,
  // 스크린샷 카메라, 보드 예산(드로콜·삼각형). 게임 카메라·줌 규칙은 바꾸지 않는다 — heroCam이 null이면 아무것도 하지 않는다.
  const [heroCam, setHeroCam] = useState(null)
  useEffect(() => {
    if (!fx || !stallQaHooksEnabled() || typeof window === 'undefined') return undefined
    const entry = (id) => s.current.rt.set.byId.get(id) ?? s.current.rt.set.entries[0]
    const smash = (id) => { const e = entry(id); e.stall.hp = 1; e.stall.cooldowns.clear(); if (claimStallContact(e.stall, 'qa-smash', getRuntimeElapsedMs(), s.current.rt.set.rules.stall) === 'broken') e.pendingBreak = true; return e.stall.hp }
    window.__marketStallQa = {
      ids: defs.map((d) => d.id),
      damage: (id, n = 10) => { const e = entry(id); for (let i = 0; i < n; i += 1) { if (claimStallContact(e.stall, `qa-${e.stall.hits}-${i}`, getRuntimeElapsedMs(), s.current.rt.set.rules.stall) === 'broken') { e.pendingBreak = true; break } } recordStallHit(e, s.current.rt.rects[e.index], n, playerPos.x, playerPos.z, true); return e.stall.hp },
      smash,
      smashAll: () => defs.map((d) => smash(d.id)),
      shutter: () => { s.current.forceShutter = true },
      // 게임 시계를 앞으로(초) — 205초 셔터를 실제 시계 경로로 확인할 때. 마틸다 예고 등 같은 시계를 보는 것도 함께 움직인다.
      warpTo: (sec) => { if (sec * 1000 > getRuntimeElapsedMs()) setRuntimeElapsedMs(sec * 1000); return getRuntimeElapsedMs() },
      setHp: (hp) => useGameStore.setState((st) => ({ player: { ...st.player, maxHp: Math.max(hp, st.player.maxHp), hp } })),
      heroCam: (pos, look) => setHeroCam(pos ? { pos, look } : null),
      // 게임 카메라를 다른 자리 위로 옮긴 같은 시점(같은 방향·줌) — 스크린샷용. focus = [x, z].
      heroAt: (x, z) => { const c = cameraRef.current; const d = c.getWorldDirection(new THREE.Vector3()); const back = (c.position.y - 0) / -d.y; const fx = c.position.x + d.x * back; const fz = c.position.z + d.z * back; setHeroCam({ pos: [c.position.x - fx + x, c.position.y, c.position.z - fz + z], look: [x, 0, z] }) },
      state: () => ({
        attached: s.current.board != null, shuttered: s.current.rt.set.shuttered, brokenStallIds: useGameStore.getState().brokenStallIds,
        stalls: s.current.rt.set.entries.map((e) => ({ id: e.id, hp: e.stall.hp, maxHp: e.stall.maxHp, broken: e.stall.broken, shuttered: e.stall.shuttered, wear: stallWearLevel(e.stall, s.current.rt.set.rules.stall), vendor: e.vendor.phase, barrages: e.vendor.barrages, regular: e.regular, x: e.vendor.x, z: e.vendor.z })),
      }),
      budget: () => boardBudget(s.current, fx, gl),
      // 지붕 흐리기(배치 A2): 노점마다 지금 알파 + 로사리 자리
      roofFade: () => ({ rosari: [+playerPos.x.toFixed(2), +playerPos.z.toFixed(2)], roofs: (s.current.board?.userData.roofFade?.entries ?? []).map((e) => [e.id, +e.a.toFixed(2)]) }),
    }
    return () => { delete window.__marketStallQa }
  }, [fx, defs, gl])

  usePlayingFrame((state, dt) => {
    const st = s.current
    if (!st) return
    st.t += dt
    const nowMs = getRuntimeElapsedMs()
    const live = useGameStore.getState()
    const { set } = st.rt
    if (!st.board && st.t >= st.nextLookupT) { st.nextLookupT = st.t + 0.25; attachBoard(st, scene) }
    // 반짝 세일 종(예고 시작)·세일 끝 소리 — 게임 시계 기준(정지 중에는 울리지 않음), 0.1초마다 한 번 본다.
    if (st.t >= st.saleSfx.nextT) { st.saleSfx.nextT = st.t + 0.1; stepFlashSaleSfx(st.saleSfx, getFlashSaleAt(stageId, nowMs / 1000, live)) }

    // ── 205초 셔터 ──
    if (!set.shuttered && (st.forceShutter || isStallShutterTime(set, nowMs))) {
      st.forceShutter = false
      shutterStallSet(set)
      cueShutterDown()
      for (const e of set.entries) if (e.stall.shuttered) {
        st.vis[e.index].shutterT0 = st.t
        if (st.board) { setMarketStallLamp(st.board, e.id, { off: true }); setMarketStallSteam(st.board, e.id, false) }
      }
    }

    // ── 닿음 피해(서 있는 노점마다) ──
    if (scanBreakableStallContacts(st.rt, nowMs)) {
      for (const e of set.entries) if (e.contact === 'broken') e.pendingBreak = true
    }
    for (const e of set.entries) if (e.pendingBreak) { e.pendingBreak = false; breakStall(fx, st, e, nowMs, setBrokenIds) }
    // ── 맞음 연출(깎인 검사마다 — 떨이 손님이 실제로 깎을 때만 오른다). 셔터·부서짐부터 멈춘다 ──
    for (const e of set.entries) stepStallHitSlot(hit, e.index, e, st.t, state.camera, set.rules.stall)
    stepStallHitSparks(hit, st.t)

    for (const e of set.entries) poseStall(st, e, dt)
    stepDebris(fx, st, dt)

    // ── 주인 넷 ── (첫 접촉마다 큰 숫자 하나 + 빨간 번쩍임, 겹치면 각자 그 순간 HP의 1/3 — breakableStallRuntime.js)
    if (stepBreakableStallVendors(st.rt, nowMs, dt, live)) cancelAll(fx, st)
    for (const e of set.entries) {
      const vis = st.vis[e.index]
      if (e.vendor.phase !== vis.lastPhase) onVendorPhase(st, e, vis)
      poseVendor(st, e, vis)
    }
    updateTelegraphs(fx, st)
    updateShots(fx, st)
    updatePuffs(fx, st)
    updateShutters(fx, st)
  })

  if (!fx) return null
  return (
    <>
      <primitive object={fx.root} dispose={null} />
      <primitive object={hit.root} dispose={null} />
      {import.meta.env?.DEV && heroCam && <QaHeroCamera pos={heroCam.pos} look={heroCam.look} />}
      <BreakableStallColliders rects={defs.map((d) => ({ id: d.id, ...d.rect }))} brokenIds={brokenIds} gameKey={gameKey} />
    </>
  )
}

// ── 보드(단계 A 노점·주인 몸) 찾기 ──
function attachBoard(st, scene) {
  const board = scene.getObjectByName(BOARD_NAME)
  const selling = board?.userData.sellingStalls
  if (!selling) return
  st.board = board
  for (const e of st.rt.set.entries) {
    const obj = selling[e.id]; const vis = st.vis[e.index]
    if (!obj) continue
    vis.obj = obj; vis.bones = obj.userData.bones; vis.model = obj.userData.stall; vis.origin = obj.userData.origin
    vis.signPivot = obj.userData.signPivot; vis.vendor = obj.userData.vendor
    resetStallVisual(st.board, e.id, vis)
    // 맞음 연출: 보이는 그룹 = 노점 모델(주인·콜라이더와 따로), 몸 재질은 이 노점 몫으로 복제(보드의 다른 소품과 공용이라).
    // 외곽선 없는 큰 몸(shellOutline false)은 그대로 — 몸 메시 재질만 바꿔 끼운다. 간판 글씨(보드 글씨 아틀라스 공용)는 번쩍이지 않는다.
    const solid = obj.userData.body?.userData.solidMesh
    if (st.hit) attachStallHitSlot(st.hit, e.index, { visual: vis.model, yaw: obj.userData.yaw, solidMesh: solid, rect: st.rt.rects[e.index], gaugeY: stallGaugeYFor(solid), center: vis.origin })
  }
}
function resetStallVisual(board, id, vis) {
  const [root, base, awning, sign, post] = vis.bones
  root.scale.setScalar(1); base.scale.setScalar(1); awning.scale.setScalar(1); post.scale.setScalar(1)
  base.rotation.set(0, 0, 0); awning.rotation.set(0, 0, 0); sign.rotation.set(0, 0, 0); sign.position.fromArray(vis.signPivot)
  vis.model.position.set(vis.origin.x, 0, vis.origin.z); vis.model.rotation.set(0, vis.obj.userData.yaw, 0)
  setVendorFaceRage(vis.vendor, 0)
  setMarketStallLamp(board, id, { off: false }); setMarketStallSteam(board, id, true)
}
function resetBoardVisuals(st) {
  for (const e of st.rt.set.entries) {
    const vis = st.vis[e.index]
    if (!vis.obj) continue
    resetStallVisual(st.board, e.id, vis)
    const h = vis.obj.userData.home
    vis.vendor.position.set(h.x, 0, h.z); vis.vendor.rotation.y = vis.obj.userData.vendorYaw ?? vis.obj.userData.yaw
  }
}

function cancelAll(fx, st) {
  cancelStallSetAttacks(st.rt.set, getRuntimeElapsedMs())
  clearRagingVendors(st.rt)
  fx.telegraph.visible = false; fx.telegraph.count = 0
  for (const vis of st.vis) { vis.shots.t0.fill(-1); vis.head.on = false }
  for (const mesh of Object.values(fx.shots)) { mesh.visible = false; mesh.userData.wasVisible = false }
}

// ── 부서짐 ──
function breakStall(fx, st, e, nowMs, setBrokenIds) {
  setBrokenIds((prev) => new Set(prev).add(e.id))
  const vis = st.vis[e.index]
  vis.breakT = st.t
  // 장애물 은퇴 + 스토어 brokenStallIds + 주인 격노(단골이면 난타 1번) + 부서짐 소리(lib/stallSfx.js)
  breakStallEntry(st.rt, e, nowMs)
  if (st.board) { setMarketStallLamp(st.board, e.id, { off: true }); setMarketStallSteam(st.board, e.id, false) }
  // 파편: 노점 몸 안 무작위 점(노점 로컬 → 돈 노점 각 그대로 월드)에서 바깥·위로(낮고 짧게 — 노점 자리 둘레 약 1.5u 안)
  const d = vis.debris
  const rect = st.rt.rects[e.index]
  const [bx, bz] = DEBRIS_BOX[vis.kind]
  const c = Math.cos(rect.rotationY ?? 0); const sn = Math.sin(rect.rotationY ?? 0)
  for (let i = 0; i < MARKET_DEBRIS_PER_STALL; i += 1) {
    const seed = i + e.index * 41
    const lx = -bx + 2 * bx * hash(seed * 3.1); const lz = -bz + 2 * bz * hash(seed * 7.7)
    const wx = rect.x + lx * c + lz * sn; const wz = rect.z - lx * sn + lz * c
    d.pos[i * 3] = wx; d.pos[i * 3 + 1] = 0.4 + 1.3 * hash(seed * 5.3); d.pos[i * 3 + 2] = wz
    const ox = wx - rect.x; const oz = wz - rect.z; const ol = Math.hypot(ox, oz) || 1
    const sp = 0.6 + 1.0 * hash(seed * 9.1)
    d.vel[i * 3] = ox / ol * sp; d.vel[i * 3 + 1] = 2.2 + 1.4 * hash(seed * 2.3); d.vel[i * 3 + 2] = oz / ol * sp
    for (let k = 0; k < 3; k += 1) { d.rot[i * 3 + k] = hash(seed * 13 + k) * 6.28; d.spin[i * 3 + k] = (hash(seed * 17 + k) - 0.5) * 18 }
    const kind = i % 5
    const sx = kind === 0 ? 0.42 : kind === 1 ? 0.3 : kind === 2 ? 0.16 : kind === 3 ? 0.34 : 0.22
    // 판자 조각(kind 1)은 얇은 쪽을 y로 둔다 — 멈출 때 x·z 회전을 0으로 눕히므로 0.3 높이로 서 있으면 세로 판자로 남았다
    // (2026-12-06 실제 판 확인, 스3·스6 리어카·스7 노점과 같은 수정). 날아가는 동안은 아무 방향으로 돌므로 모양은 같다.
    const sy = kind === 0 ? 0.06 : kind === 1 ? 0.06 : kind === 2 ? 0.16 : kind === 3 ? 0.05 : 0.1
    const sz = kind === 0 ? 0.14 : kind === 1 ? 0.3 : kind === 2 ? 0.16 : kind === 3 ? 0.2 : 0.12
    d.size[i * 3] = sx; d.size[i * 3 + 1] = sy; d.size[i * 3 + 2] = sz
  }
  d.active = true; d.shown = true
  fx.debris.visible = true
  // 먼지 한 번(0.9초)
  vis.dust.on = true; vis.dust.p[0] = rect.x; vis.dust.p[1] = 0.25; vis.dust.p[2] = rect.z; vis.dust.time = 0
}

function stepDebris(fx, st, dt) {
  let changed = false
  for (const e of st.rt.set.entries) {
    const d = st.vis[e.index].debris
    if (!d.active) continue
    changed = true
    let resting = 0
    const base = e.index * MARKET_DEBRIS_PER_STALL
    for (let i = 0; i < MARKET_DEBRIS_PER_STALL; i += 1) {
      const j = i * 3
      const half = d.size[j + 1] * 0.5
      if (d.vel[j] !== 0 || d.vel[j + 1] !== 0 || d.vel[j + 2] !== 0) {
        d.vel[j + 1] -= 12 * dt
        d.pos[j] += d.vel[j] * dt; d.pos[j + 1] += d.vel[j + 1] * dt; d.pos[j + 2] += d.vel[j + 2] * dt
        const maxX = st.rt.bounds.halfX - 0.1
        if (Math.abs(d.pos[j]) > maxX) { d.pos[j] = Math.sign(d.pos[j]) * maxX; d.vel[j] *= -0.4 }
        for (let k = 0; k < 3; k += 1) d.rot[j + k] += d.spin[j + k] * dt
        if (d.pos[j + 1] <= half) {
          d.pos[j + 1] = half
          if (Math.abs(d.vel[j + 1]) < 1.2) { d.vel[j] = 0; d.vel[j + 1] = 0; d.vel[j + 2] = 0; d.rot[j] = 0; d.rot[j + 2] = 0 } else {
            d.vel[j + 1] *= -0.32; d.vel[j] *= 0.55; d.vel[j + 2] *= 0.55
            for (let k = 0; k < 3; k += 1) d.spin[j + k] *= 0.5
          }
        }
      } else resting += 1
      st.e.set(d.rot[j], d.rot[j + 1], d.rot[j + 2]); st.q.setFromEuler(st.e)
      st.p.set(d.pos[j], d.pos[j + 1], d.pos[j + 2]); st.sc.set(d.size[j], d.size[j + 1], d.size[j + 2])
      fx.debris.setMatrixAt(base + i, st.mat.compose(st.p, st.q, st.sc))
    }
    if (resting === MARKET_DEBRIS_PER_STALL) d.active = false // 잔해로 남는다
  }
  if (changed) fx.debris.instanceMatrix.needsUpdate = true
}

// ── 노점 자세: 흔들림 · 마모 · 부서짐 ──
function poseStall(st, e, dt) {
  const vis = st.vis[e.index]
  if (!vis.obj) return
  const [, base, awning, sign, post] = vis.bones
  const piv = vis.signPivot
  if (vis.breakT >= 0) {
    const bt = st.t - vis.breakT
    base.scale.setScalar(1e-4); awning.scale.setScalar(1e-4); post.scale.setScalar(1e-4)
    poseStallRecoil(st.hit, e.index, vis.origin.x, vis.origin.z) // 제자리·기울기 0(부서지면 맞음 연출은 멈춘다)
    const f = SIGN_FALL[vis.kind]
    const k = Math.min(1, bt / 0.45); const fall = k * k
    const bounce = bt > 0.45 && bt < 0.75 ? Math.sin((bt - 0.45) / 0.3 * Math.PI) * 0.06 : 0
    sign.position.set(piv[0], smooth(piv[1], f.y, fall) + bounce, smooth(piv[2], piv[2] + f.dz, fall))
    sign.rotation.set(smooth(0, f.rx, fall), 0, smooth(vis.wear.sign, 0.32, fall))
    return
  }
  const level = e.stall.shuttered ? vis.level : stallWearLevel(e.stall, st.rt.set.rules.stall)
  vis.level = level
  const w = vis.wear; const k = Math.min(1, dt * 6)
  w.sign = smooth(w.sign, level === 2 ? 0.55 : level === 1 ? 0.26 : 0, k)
  w.signX = smooth(w.signX, level === 2 ? -0.22 : 0, k)
  w.awning = smooth(w.awning, level === 2 ? 0.13 : level === 1 ? 0.05 : 0, k)
  w.lean = smooth(w.lean, level === 2 ? 0.04 : 0, k)
  sign.rotation.set(w.signX, 0, w.sign)
  awning.rotation.x = w.awning
  base.rotation.z = w.lean
  // 맞음: 노점 전체가 미는 방향으로 밀렸다 돌아오며 기울고, 간판이 같이 흔들린다(breakableStallHitFx.js — 셔터 뒤로는 0)
  poseStallRecoil(st.hit, e.index, vis.origin.x, vis.origin.z)
  sign.rotation.z += stallHitSignSwing(st.hit, e.index, st.t)
  // 2단계: 김 꺼짐(스7처럼)
  const steamOff = level >= 2
  if (steamOff !== vis.steamOff && st.board && !e.stall.shuttered) { vis.steamOff = steamOff; setMarketStallSteam(st.board, e.id, !steamOff) }
}

// ── 주인 연출 ──
function onVendorPhase(st, e, vis) {
  const phase = e.vendor.phase
  vis.lastPhase = phase
  const rage = phase === VENDOR_PHASE.ENRAGED || phase === VENDOR_PHASE.CHASE || phase === VENDOR_PHASE.TELEGRAPH || phase === VENDOR_PHASE.BARRAGE || phase === VENDOR_PHASE.RECOVER
  const face = rage ? 1 : phase === VENDOR_PHASE.CALM ? 0.35 : 0
  if (face !== vis.faceRage && vis.vendor) { vis.faceRage = face; setVendorFaceRage(vis.vendor, face) }
  vis.head.on = rage || phase === VENDOR_PHASE.CALM
  if (phase === VENDOR_PHASE.TELEGRAPH || phase === VENDOR_PHASE.BARRAGE) vis.nextShotT = st.t
}

function poseVendor(st, e, vis) {
  if (!vis.vendor) return
  const v = e.vendor
  const pt = (getRuntimeElapsedMs() - v.phaseStartMs) / 1000
  // 셔터를 내린 노점의 주인(화나지 않은 채)은 셔터 뒤 자기 자리에 앉아 쉰다(가게 닫음).
  const react = st.hit ? st.hit.slots[e.index].react : null
  if (v.phase === VENDOR_PHASE.IDLE && e.stall.shuttered && st.t - vis.shutterT0 > MARKET_SHUTTER_DROP_SEC * 0.6) {
    const sd = st.seated; sd.x = v.x; sd.z = v.z; sd.yaw = v.yaw
    poseVendorRig(vis.vendor, sd, st.t, pt)
  } else poseVendorRig(vis.vendor, v, st.t, pt, react)
  const h = vis.head
  // 노점이 마모 2단계까지 깎였는데 주인이 아직 가게 자리 평소 자세면 머리 위 작은 김(분노 김과 같은 소스·메시, 외곽선 없음).
  if (v.phase === VENDOR_PHASE.IDLE) h.on = !!react && react.mood >= 2
  if (!h.on) return
  const b = vis.vendor.userData.bones
  if (v.phase === VENDOR_PHASE.CALM) {
    h.p[0] = v.x + Math.sin(v.yaw) * 0.3; h.p[1] = 1.22; h.p[2] = v.z + Math.cos(v.yaw) * 0.3
    h.drift[0] = Math.sin(v.yaw) * 0.6; h.drift[2] = Math.cos(v.yaw) * 0.6; h.rise = 0.25; h.size = 0.1
    if (pt > 1.2) h.on = false
  } else {
    h.p[0] = v.x; h.p[1] = 1.58 + b.root.position.y; h.p[2] = v.z
    h.drift[0] = 0; h.drift[2] = 0; h.rise = 0.55; h.size = 0.08
  }
  h.time = st.t
}

// 예고·난타 원: 주인마다 한 칸(보이는 것만 앞에서부터 채운다). 예고 = 경고색, 난타 = 타격색(인스턴스 색), 투명도는 함께.
function updateTelegraphs(fx, st) {
  const mesh = fx.telegraph
  let n = 0; let striking = false
  for (const e of st.rt.set.entries) {
    const v = e.vendor
    if (v.phase !== VENDOR_PHASE.TELEGRAPH && v.phase !== VENDOR_PHASE.BARRAGE) continue
    if (v.phase === VENDOR_PHASE.BARRAGE) striking = true
    st.p.set(v.areaX, 0.035 + n * 0.002, v.areaZ); st.sc.set(1, 1, 1)
    mesh.setMatrixAt(n, st.mat.compose(st.p, st.q.identity(), st.sc))
    mesh.setColorAt(n, v.phase === VENDOR_PHASE.BARRAGE ? STRIKE_COLOR : WARN_COLOR)
    n += 1
  }
  mesh.count = n
  mesh.visible = n > 0
  if (n === 0) return
  mesh.instanceMatrix.needsUpdate = true
  mesh.instanceColor.needsUpdate = true
  mesh.material.opacity = striking ? telegraphOpacity(0.5) * (0.85 + 0.15 * Math.sin(st.t * 40)) : telegraphOpacity(0.5)
}
const WARN_COLOR = new THREE.Color(TELEGRAPH_PALETTE.danger)
const STRIKE_COLOR = new THREE.Color(TELEGRAPH_PALETTE.dangerStrike)

// 음식 탄: 난타 중 0.075초마다 양손에서 번갈아 영역 안 아무 점으로 포물선(0.22초). 그림만(피해는 틱). 스7 붕어빵 탄과 같은 길.
function updateShots(fx, st) {
  for (const mesh of Object.values(fx.shots)) mesh.userData.anyNow = false
  for (const e of st.rt.set.entries) {
    const vis = st.vis[e.index]; const v = e.vendor; const sh = vis.shots
    const { mesh, base } = fx.shotOf[e.index]
    if (v.phase === VENDOR_PHASE.BARRAGE) {
      while (vis.nextShotT <= st.t) {
        const i = sh.next; sh.next = (sh.next + 1) % MARKET_SHOT_COUNT
        const side = vis.shotHand ? 1 : -1; vis.shotHand ^= 1
        const px = Math.cos(v.yaw) * side; const pz = -Math.sin(v.yaw) * side
        sh.fx[i] = v.x + Math.sin(v.yaw) * 0.35 + px * 0.2; sh.fz[i] = v.z + Math.cos(v.yaw) * 0.35 + pz * 0.2
        const a = hash(st.t * 37.1 + i + e.index * 5) * Math.PI * 2; const r = Math.sqrt(hash(st.t * 11.3 + i * 3 + e.index)) * BUNGEOPPANG_VENDOR_RAGE.areaRadiusUnits * 0.9
        sh.tx[i] = v.areaX + Math.cos(a) * r; sh.tz[i] = v.areaZ + Math.sin(a) * r
        sh.t0[i] = st.t
        vis.nextShotT += SHOT_GAP_SEC
      }
    }
    let any = false
    for (let i = 0; i < MARKET_SHOT_COUNT; i += 1) {
      const age = sh.t0[i] < 0 ? -1 : (st.t - sh.t0[i]) / SHOT_FLIGHT_SEC
      if (age < 0 || age > 1) {
        if (sh.t0[i] >= 0 && age > 1) sh.t0[i] = -1
        if (sh.any) mesh.setMatrixAt(base + i, st.zero)
        continue
      }
      any = true
      st.p.set(sh.fx[i] + (sh.tx[i] - sh.fx[i]) * age, 1.0 + (0.12 - 1.0) * age + Math.sin(age * Math.PI) * 0.3, sh.fz[i] + (sh.tz[i] - sh.fz[i]) * age)
      st.e.set(0.4, Math.atan2(sh.tx[i] - sh.fx[i], sh.tz[i] - sh.fz[i]) - Math.PI / 2, age * 9); st.q.setFromEuler(st.e)
      st.sc.setScalar(1)
      mesh.setMatrixAt(base + i, st.mat.compose(st.p, st.q, st.sc))
    }
    if (any || sh.any) mesh.instanceMatrix.needsUpdate = true
    sh.any = any
    if (any) mesh.userData.anyNow = true
  }
  for (const mesh of Object.values(fx.shots)) mesh.visible = mesh.userData.anyNow
}

// 머리 김(주인 소스 0..N−1) + 먼지(노점 소스 N..2N−1): 소스마다 6덩이가 위상 0→1로 올라가며 번진다(스7 animateSteam과 같은 식).
const _pm = new THREE.Matrix4(); const _pp = new THREE.Vector3(); const _ps = new THREE.Vector3(); const _pq = new THREE.Quaternion()
function updatePuffs(fx, st) {
  const mesh = fx.puffs; const n = st.vis.length
  let any = false
  for (let s = 0; s < n * 2; s += 1) {
    const vis = st.vis[s % n]
    const src = s < n ? vis.head : vis.dust
    let time = st.t
    if (s >= n && src.on) {
      const bt = st.t - vis.breakT
      if (bt >= 0.9) src.on = false
      time = bt * 2.2 + 0.3
    }
    const on = src.on
    if (on) any = true
    for (let i = 0; i < STEAM_PER_SOURCE; i += 1) {
      const k = s * STEAM_PER_SOURCE + i
      if (!on) { if (src.wasOn) mesh.setMatrixAt(k, st.zero); continue }
      const u = ((time * src.speed) + i / STEAM_PER_SOURCE + src.phase) % 1
      const sway = Math.sin(time * 1.7 + i * 2.1 + src.phase * 6) * 0.06
      _pp.set(src.p[0] + sway + u * src.drift[0], src.p[1] + u * src.rise, src.p[2] + u * src.drift[2])
      const grow = src.size * (0.45 + u * 1.25) * (u < 0.75 ? 1 : Math.max(0, (1 - u) / 0.25))
      _ps.set(grow, grow * 0.85, grow)
      mesh.setMatrixAt(k, _pm.compose(_pp, _pq, _ps))
    }
    if (on || src.wasOn) mesh.instanceMatrix.needsUpdate = true
    src.wasOn = on
  }
  mesh.visible = any
}

// 셔터: 셔터를 내린 노점마다 한 칸. 1.0초 동안 위에서 내려오고 끝에 작게 튄다(그 뒤로는 그대로).
function updateShutters(fx, st) {
  const { body, outline } = fx.shutters
  let n = 0; let moving = false
  for (const e of st.rt.set.entries) {
    const vis = st.vis[e.index]
    if (vis.shutterT0 < 0 || !vis.obj) continue
    const f = MARKET_SHUTTER_FRAME[vis.kind]
    const k0 = Math.min(1, (st.t - vis.shutterT0) / MARKET_SHUTTER_DROP_SEC)
    if (k0 < 1 || !vis.shutterDone) moving = true
    vis.shutterDone = k0 >= 1
    const k = k0 < 1 ? k0 * k0 * (3 - 2 * k0) : 1
    // 노점 로컬 틀 → 월드: 노점 모델 위치·방향(단계 A가 놓은 그대로) × (가운데, 위, 크기)
    const yaw = vis.obj.userData.yaw
    st.q.setFromAxisAngle(st.up, yaw)
    st.p.set(vis.origin.x + Math.sin(yaw) * f.cz, f.topY, vis.origin.z + Math.cos(yaw) * f.cz)
    st.sc.set(f.len, f.topY * k, f.depth)
    st.mat.compose(st.p, st.q, st.sc)
    body.setMatrixAt(n, st.mat); outline?.setMatrixAt(n, st.mat)
    n += 1
  }
  body.count = n; body.visible = n > 0
  if (outline) { outline.count = n; outline.visible = n > 0 }
  if (moving) { body.instanceMatrix.needsUpdate = true; if (outline) outline.instanceMatrix.needsUpdate = true }
}

// 개발 빌드 QA: 보드(시장 환경 전체 — 바닥·소품·노점·주인·팩 장식) + 노점 효과의 지금 보이는 드로콜·삼각형, 그리고 화면 전체 renderer.info.
function boardBudget(st, fx, gl) {
  const env = st.board?.parent ?? null
  let drawCalls = 0; let triangles = 0
  env?.traverseVisible((o) => {
    if (!(o.isMesh || o.isSprite)) return
    if (o.isInstancedMesh && o.count === 0) return
    drawCalls += 1
    triangles += o.isSprite ? 2 : triCount(o.geometry) * (o.isInstancedMesh ? o.count : 1)
  })
  const effects = marketStallEffectsStats(fx)
  return {
    board: { drawCalls, triangles: Math.round(triangles) }, effects,
    total: { drawCalls: drawCalls + effects.drawCalls, triangles: Math.round(triangles) + effects.triangles },
    renderer: { calls: gl.info.render.calls, triangles: gl.info.render.triangles },
  }
}

function QaHeroCamera({ pos, look }) {
  const camera = useThree((st) => st.camera)
  useFrame(({ gl, scene }) => {
    camera.position.set(pos[0], pos[1], pos[2]); camera.lookAt(look[0], look[1], look[2]); camera.updateMatrixWorld()
    gl.render(scene, camera)
  }, 1)
  return null
}
