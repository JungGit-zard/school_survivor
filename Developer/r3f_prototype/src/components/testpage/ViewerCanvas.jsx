// 테스트 페이지 그래픽 뷰어(P5, 2026-12-12, H29). 버튼 하나 = 모델·장면 하나. 보기 전용이다.
// 규칙
// - WebGL 캔버스는 한 번에 하나(Galaxy A24): 뷰어가 둘 마운트되면 마지막 것만 그린다(앞의 것은 캔버스를 내린다).
// - 해상도(DPR)는 1.5까지. 스튜디오 미리보기처럼 dpr 속성이 없는 캔버스도 뷰어가 떠 있는 동안 상한을 건다.
// - 모델 애니메이션은 스토어 phase가 'playing'일 때만 돈다(usePlayingFrame). 테스트 세션(/test)에서만 뷰어가 떠 있는 동안
//   phase를 'playing'으로 두고 닫으면 원래 값으로 되돌린다. 판(GameplayScreen)은 뷰어가 떠 있는 동안 내려가 있다.
//   예외: 줍는 것·보물 상자 뷰어는 'playing'이 아니게 둔다(줍기·열기 게임 로직이 돌면 사라진다, STUDIO_VIEW_OVERRIDES 위 설명).
// - 스튜디오 미리보기로 빈 화면이던 항목은 STUDIO_VIEW_OVERRIDES가 게임 컴포넌트를 직접 띄운다(2026-12-13 폰 QA).
// - 카메라: 스테이지 세트는 게임 카메라(높이 17·뒤 17·fov 30·게임과 같은 줌)로 고정하고 끌어서 옆으로만 옮긴다(줌 아웃 없음).
//   모델은 처음 몇 프레임 동안 크기에 맞춰 한 번 자리를 잡고, 모델이 제자리에서 천천히 돈다.
// - 그래픽 스튜디오 편집기(GraphicsStudio.jsx)는 쓰지 않는다 — 읽기 전용 GraphicsStudioPreview만 띄운다.
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import GraphicsStudioPreview from '../GraphicsStudioPreview.jsx'
import StageBossPreview from '../StageBossPreview.jsx'
import VfxPreviewScenes from '../VfxPreviewScenes.jsx'
import { PlayerVisual } from '../Player.jsx'
import { FloorVisual } from '../Floor.jsx'
import { FloorBackdrop } from '../ClassroomFloor.jsx'
import ExpansionStageEnvironment from '../expansion/ExpansionStageEnvironment.jsx'
import { StageObjectLayer } from '../StageObjects/index.js'
import StageVendingLayer from '../StageVendingLayer.jsx'
import NikuoBike from '../NikuoBike.jsx'
import NikuoBikeRosari from '../NikuoBikeRosari.jsx'
import SlteraCar from '../SlteraCar.jsx'
import VillageBusModel from '../VillageBusModel.jsx'
import { RcSportsCar, StrangerStudentModel } from '../expansion/Stage6StrangerStudent.jsx'
import SantaZombieMesh from '../SantaZombieMeshes.jsx'
import { ChristmasDecorSet } from '../ChristmasDecor.jsx'
import StageVendingMachine from '../StageVendingMachine.jsx'
import { StageLockModel } from '../StageLock.jsx'
import PurifiedStudentLayer from '../PurifiedStudentLayer.jsx'
import { CriticalHitBurst } from '../VFXLayer.jsx'
import GoldCoin from '../GoldCoin.jsx'
import XpTextbook from '../XpTextbook.jsx'
import XpOrb from '../XpOrb.jsx'
import { LunchModel } from '../LunchItems.jsx'
import TreasureChest from '../TreasureChest.jsx'
import { PortalCentered } from '../VfxPreviewScenes.jsx'
import { BikittyCutterModel } from '../Weapons/BikittyCutter.jsx'
import { LineDrawModel } from '../Weapons/LineDraw.jsx'
import { CrashExplosionVisual, StarlinkSatelliteModel } from '../Weapons/StarlinkSatellite.jsx'
import { CRASH_EXPLOSION_MS, CRASH_FALL_MS, getCrashPhase, getCrashPose } from '../../lib/starlinkCrash.js'
import { createPurifiedStudentPool, spawnPurifiedStudent } from '../../lib/purifiedStudentPool.js'
import {
  DEFAULT_STUDIO_TUNING,
  GRAPHICS_STUDIO_CATALOG,
  loadStageBossPreview,
  loadStudioTunings,
  loadTextureDecals,
  normalizeStudioTuning,
} from '../../lib/graphicsStudioConfig.js'
import { FIREBASE_STUDIO_RUNTIME_EVENT } from '../../lib/studioRuntimeState.js'
import { EXPANSION_STAGE_VISUALS } from '../../lib/expansionVisuals.js'
import { getStageBounds } from '../../lib/stageConfig.js'
import { GAME_CAMERA_BACK, GAME_CAMERA_HEIGHT, getGameplayGroundReach } from '../../lib/gameCameraFraming.js'
import { isTestSession } from '../../lib/testSession.js'
import { useGameStore } from '../../store/useGameStore.js'
import { playBossShowtime } from './sections/audio.js'
import { onProductCanvasCreated, withProductCanvas } from '../../lib/productCanvas.js'

export const VIEWER_MAX_DPR = 1.5
const DPR = [1, VIEWER_MAX_DPR]

// ── 캔버스 하나 규칙 + phase·DPR 관리 ─────────────────────────────────────────
// 마운트 순서대로 쌓고 맨 위 뷰어만 그린다. 첫 뷰어가 뜰 때 phase·DPR을 잡고, 마지막 뷰어가 내려갈 때 되돌린다.
const viewerStack = []
const stackListeners = new Set()
let session = null // { prevPhase, testSession, setPhase, restoreDpr }

function notifyStack() {
  for (const listener of [...stackListeners]) listener()
}
function subscribeStack(listener) {
  stackListeners.add(listener)
  return () => stackListeners.delete(listener)
}

// window.devicePixelRatio를 잠시 max로 보이게 한다(R3F는 캔버스를 만들 때 이 값을 읽는다). 되돌리는 함수를 돌려준다.
export function capDevicePixelRatio(max = VIEWER_MAX_DPR, win = typeof window !== 'undefined' ? window : null) {
  if (!win) return () => {}
  const real = Number(win.devicePixelRatio) || 1
  if (real <= max) return () => {}
  const own = Object.getOwnPropertyDescriptor(win, 'devicePixelRatio')
  try {
    Object.defineProperty(win, 'devicePixelRatio', { configurable: true, enumerable: true, get: () => max })
  } catch {
    return () => {}
  }
  return () => {
    try {
      if (own) Object.defineProperty(win, 'devicePixelRatio', own)
      else delete win.devicePixelRatio
    } catch { /* 되돌리지 못하면 새로고침까지 1.5배로 그린다 */ }
  }
}

function openSession() {
  // 테스트 세션에서만 공용 스토어 phase를 바꾼다(다른 화면에 이 뷰어가 실수로 떠도 게임 phase는 건드리지 않는다).
  session = { prevPhase: useGameStore.getState().phase, testSession: isTestSession(), setPhase: null, restoreDpr: capDevicePixelRatio() }
}

// 줍는 것·보물 상자 뷰어가 쓰는 "게임 로직 멈춤" phase. 스토어의 처음 phase가 'playing'이라(판이 없어도)
// 테스트 페이지는 보통 'playing'으로 열린다 — 그때는 'paused'로 둔다.
export const VIEWER_STATIC_PHASE = 'paused'

// 맨 위 뷰어가 원하는 phase로 맞춘다. 보통은 'playing'(모델 애니메이션이 돈다).
// staticPhase 뷰어(줍는 것·보물 상자)는 'playing'이 아니게 둔다 — 'playing'이면 게임 로직이 돌아
// 금화는 첫 프레임에 자석으로 주워져(크기 0) 사라지고, 상자는 1.5초 뒤 열려 사라진다(2026-12-13 폰 QA).
function applyTopPhase() {
  if (!session?.testSession) return
  const top = viewerStack[viewerStack.length - 1]
  if (!top) return
  const { prevPhase } = session
  const want = top.staticPhase ? (prevPhase === 'playing' ? VIEWER_STATIC_PHASE : prevPhase) : 'playing'
  if (useGameStore.getState().phase !== want) {
    useGameStore.setState({ phase: want })
    session.setPhase = want
  }
}

function closeSession() {
  if (!session) return
  const { prevPhase, setPhase, restoreDpr } = session
  session = null
  restoreDpr()
  // 뷰어가 바꾼 phase가 그대로일 때만 되돌린다(그사이 다른 쪽이 바꿨으면 그대로 둔다).
  if (setPhase !== null && useGameStore.getState().phase === setPhase) useGameStore.setState({ phase: prevPhase })
}

function pushViewer(token) {
  if (viewerStack.length === 0) openSession()
  viewerStack.push(token)
  applyTopPhase()
  notifyStack()
}
function removeViewer(token) {
  const index = viewerStack.indexOf(token)
  if (index >= 0) viewerStack.splice(index, 1)
  if (viewerStack.length === 0) closeSession()
  else applyTopPhase()
  notifyStack()
}

export function _viewerStackSizeForTests() {
  return viewerStack.length
}

function useActiveViewer(staticPhase = false) {
  const [token] = useState(() => ({ staticPhase }))
  useLayoutEffect(() => {
    pushViewer(token)
    return () => removeViewer(token)
  }, [token])
  useLayoutEffect(() => {
    if (token.staticPhase === staticPhase) return
    token.staticPhase = staticPhase
    applyTopPhase()
  }, [token, staticPhase])
  return useSyncExternalStore(subscribeStack, () => viewerStack[viewerStack.length - 1] === token, () => false)
}

// ── 공용 조각 ────────────────────────────────────────────────────────────────
const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%' }
const reducedEffects = () => typeof document !== 'undefined' && document.documentElement?.dataset?.reducedEffects === 'true'

function useStudioRuntimeGeneration() {
  const [generation, setGeneration] = useState(0)
  useEffect(() => {
    const bump = () => setGeneration((n) => n + 1)
    window.addEventListener(FIREBASE_STUDIO_RUNTIME_EVENT, bump)
    return () => window.removeEventListener(FIREBASE_STUDIO_RUNTIME_EVENT, bump)
  }, [])
  return generation
}

function safely(read, fallback) {
  try { return read() } catch { return fallback }
}

// 보이는 메시만으로 크기를 잰다. 숨겨 둔 메시(탈출구의 숨은 링, 다 날아간 금화 반짝이)는 빼야 작은 물건이 작게 잡히지 않는다.
// 뷰어가 깔아 둔 바닥(userData.viewerBackdrop)도 뺀다 — 모델이 아니다.
const _box = new THREE.Box3()
const _part = new THREE.Box3()
const _sphere = new THREE.Sphere()
export function measureVisibleBox(root, box = new THREE.Box3()) {
  box.makeEmpty()
  const visit = (object) => {
    if (!object.visible || object.userData?.viewerBackdrop) return
    const geometry = object.geometry
    if ((object.isMesh || object.isPoints || object.isLine || object.isSprite) && geometry) {
      if (!geometry.boundingBox) geometry.computeBoundingBox?.()
      if (geometry.boundingBox && !geometry.boundingBox.isEmpty()) {
        _part.copy(geometry.boundingBox).applyMatrix4(object.matrixWorld)
        box.union(_part)
      }
    }
    for (const child of object.children) visit(child)
  }
  visit(root)
  return box
}

// 구(center, radius)가 화면에 다 들어오게 카메라를 둔다. 세로 폰 화면에서는 가로 화각이 더 좁으므로 둘 중 좁은 쪽으로 맞춘다.
export function fitCameraToSphere(camera, center, radius, lift = 0.35, aspect = camera.aspect, margin = 1.08) {
  const vHalf = (camera.fov * Math.PI) / 360
  const hHalf = Math.atan(Math.tan(vHalf) * (aspect > 0 ? aspect : 1))
  const dist = (radius / Math.sin(Math.min(vHalf, hHalf))) * margin
  camera.position.set(center.x, center.y + dist * lift, center.z + dist * Math.sqrt(1 - lift * lift))
  camera.near = Math.max(0.01, dist / 100)
  camera.far = dist * 20
  camera.updateProjectionMatrix()
  camera.lookAt(center.x, center.y, center.z)
}

// 모델을 감싸는 그룹: 처음 2초 동안 (회전을 0으로 둔 채) 크기를 재서 카메라를 맞추고, 안쪽 그룹을 천천히 돌린다.
// 크기·위치·화면 비율이 바뀌면(반짝이가 사라짐, 탈출구가 가운데로 옮겨짐) 그 2초 안에서 다시 맞춘다.
function FitGroup({ children, spin = true, lift = 0.35 }) {
  const outer = useRef()
  const inner = useRef()
  const camera = useThree((s) => s.camera)
  const fit = useRef({ frames: 0, radius: 0, center: new THREE.Vector3(), aspect: 0 })
  useFrame((_, delta) => {
    if (!outer.current || !inner.current) return
    const f = fit.current
    if (f.frames < 120) {
      f.frames += 1
      const spun = inner.current.rotation.y
      inner.current.rotation.y = 0
      outer.current.updateMatrixWorld(true)
      measureVisibleBox(outer.current, _box)
      inner.current.rotation.y = spun
      if (!_box.isEmpty()) {
        _box.getBoundingSphere(_sphere)
        const tolerance = Math.max(1e-4, _sphere.radius * 1e-3)
        const changed = Math.abs(_sphere.radius - f.radius) > tolerance
          || _sphere.center.distanceTo(f.center) > tolerance
          || Math.abs((camera.aspect ?? 1) - f.aspect) > 1e-3
        if (_sphere.radius > 0 && changed) {
          f.radius = _sphere.radius
          f.center.copy(_sphere.center)
          f.aspect = camera.aspect ?? 1
          fitCameraToSphere(camera, _sphere.center, _sphere.radius, lift)
        }
      }
    }
    if (spin && !reducedEffects()) inner.current.rotation.y += delta * 0.5
  })
  return <group ref={outer}><group ref={inner}>{children}</group></group>
}

// 상자(가운데 ± 반폭·반높이·반깊이)가 다 보이게 카메라를 둔다. 세로로 긴 장면(스타링크 낙하)은 구로 맞추면
// 좁은 가로 화각 탓에 너무 멀어지므로 가로·세로를 따로 맞춘다. lift는 내려다보는 정도(0 = 수평).
export function fitCameraToBox(camera, center, half, lift = 0.2, aspect = camera.aspect, margin = 1.08) {
  const vHalf = (camera.fov * Math.PI) / 360
  const hTan = Math.tan(vHalf) * (aspect > 0 ? aspect : 1)
  const dist = Math.max(half.y / Math.tan(vHalf), half.x / hTan) * margin + half.z
  camera.position.set(center.x, center.y + dist * lift, center.z + dist * Math.sqrt(1 - lift * lift))
  camera.near = Math.max(0.01, dist / 100)
  camera.far = dist * 20
  camera.updateProjectionMatrix()
  camera.lookAt(center.x, center.y, center.z)
}

// 고정 카메라: 움직이는 장면(스타링크 추락)은 크기를 재지 않고 정해 둔 상자가 다 보이게 둔다.
// 매 프레임 다시 맞춘다 — 캔버스 onCreated의 lookAt(0, 0.5, 0)이 마운트 뒤에 돌아 방향을 덮어쓰고, 화면 비율도 바뀔 수 있다.
function FixedFrame({ center, half, lift = 0.2 }) {
  const [cx, cy, cz] = center
  const [hx, hy, hz] = half
  useFrame(({ camera, size }) => {
    fitCameraToBox(camera, { x: cx, y: cy, z: cz }, { x: hx, y: hy, z: hz }, lift, size.width / Math.max(1, size.height))
  })
  return null
}

// 캔버스 안 내용(조명 + 크기 맞춤). 테스트가 가짜 R3F 루트에 그대로 그려 본다.
export function ModelScene({ children, spin = true, lift = 0.35, background = '#1d1a26', fit = true }) {
  return (
    <>
      <color attach="background" args={[background]} />
      <ambientLight intensity={0.95} />
      <directionalLight position={[4, 7, 5]} intensity={2.4} />
      <directionalLight position={[-5, 4, -4]} intensity={0.7} color={0xffe2b0} />
      <Suspense fallback={null}>
        {fit ? <FitGroup spin={spin} lift={lift}>{children}</FitGroup> : children}
      </Suspense>
    </>
  )
}

function ModelCanvas({ children, spin = true, lift = 0.35, background = '#1d1a26', camera = { fov: 30, position: [0, 2, 6], near: 0.05, far: 200 }, fit = true }) {
  return (
    <Canvas dpr={DPR} shadows={false} camera={camera} style={{ ...fill, background }} onCreated={withProductCanvas(({ camera: cam }) => cam.lookAt(0, 0.5, 0))}>
      <ModelScene spin={spin} lift={lift} background={background} fit={fit}>{children}</ModelScene>
    </Canvas>
  )
}

function Overlay({ title, hint, children }) {
  return (
    <>
      <div style={styles.title}>{title}</div>
      {(hint || children) && (
        <div style={styles.bottomBar}>
          {hint && <p style={styles.hint}>{hint}</p>}
          {children && <div style={styles.actions}>{children}</div>}
        </div>
      )}
    </>
  )
}

function ActionButton({ onClick, children, pressed }) {
  return (
    <button type="button" style={styles.action} onClick={onClick} aria-pressed={pressed}>{children}</button>
  )
}

// ── 스튜디오 미리보기로는 빈 화면이던 항목(2026-12-13 폰 QA) ─────────────────────
// GraphicsStudioPreview는 편집기 전제(편집기 phase, 항목마다 고정 카메라)로 그린다. 뷰어에서는 그 전제가 깨져 아래가 비었다.
// - 금화·보물 상자: 뷰어 phase 'playing'에서 게임 로직이 돈다. 금화는 첫 프레임에 자석으로 주워져 크기 0으로 멈추고,
//   상자는 1.5초 뒤 열려 사라진다 → 줍는 것·보물 상자 뷰어는 phase를 'playing'으로 바꾸지 않는다(STATIC_PHASE_PREVIEW_KINDS).
//   교과서·구슬·급식도 같은 줍기 로직이 돌아 날아가거나 주워졌다(경험치·미션 기록까지) — 같이 멈춰 두고,
//   편집기용 근접 카메라 대신 크기에 맞춰 본다(교과서는 화면 밖으로 잘렸다).
// - 탈출구: 스테이지 출구 자리(원점에서 먼 곳)에 놓여 카메라 밖 → 이펙트 모아보기와 같은 PortalCentered로 가운데에 둔다.
// - 바이키티 커터·선 긋기: 스튜디오 미리보기에 모델 연결이 없어 아무것도 안 그린다 → 게임 모델을 직접 띄운다.
// - 스타링크 추락: 높이 9에서 떨어져 미리보기 카메라 밖, 충돌도 0.8초 순환이라 거의 안 보였다 →
//   떨어지는 길 전체가 들어오는 카메라로 게임과 같은 시간(낙하 2.7초 → 폭발 0.62초)을 되풀이한다.
// 모두 게임과 같은 컴포넌트를 그대로 쓴다(안의 StudioTunedGroup이 게임과 같은 정본 튜닝을 적용). 게임 코드는 바꾸지 않는다.
const noop = () => {}
// StarlinkCrashSequence(Weapons/StarlinkSatellite.jsx)의 SATELLITE_CRASH_PIVOT_Y와 같은 값(그쪽은 export하지 않는다).
const SATELLITE_CRASH_PIVOT_Y = 0.34
const CRASH_LOOP_STEPS = 30

function CrashGround() {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} userData={{ viewerBackdrop: true }}>
      <circleGeometry args={[5, 48]} />
      <meshToonMaterial color="#38324a" />
    </mesh>
  )
}

// withFall: 낙하 → 폭발(게임 순서). 아니면 폭발만 되풀이한다. 좀론비스크 도주는 「좀론비스크」 뷰어에서 본다.
export function StarlinkCrashLoop({ withFall = true }) {
  const fromMs = withFall ? 0 : CRASH_FALL_MS
  const holdMs = withFall ? 600 : 250 // 다음 바퀴 전 빈 시간(폭발만 볼 때는 짧게)
  const cycleMs = CRASH_FALL_MS + CRASH_EXPLOSION_MS + holdMs - fromMs
  const end = useMemo(() => ({ x: 0, z: 0 }), [])
  const ageRef = useRef(0)
  const fallRef = useRef(null)
  const spinRef = useRef(null)
  const [step, setStep] = useState(withFall ? -1 : 0)
  useFrame((_, delta) => {
    ageRef.current = (ageRef.current + Math.min(delta, 0.1) * 1000) % cycleMs
    const { phase, t } = getCrashPhase(fromMs + ageRef.current)
    if (fallRef.current) {
      fallRef.current.visible = phase === 'falling'
      if (phase === 'falling') {
        const pose = getCrashPose(end, t)
        fallRef.current.position.set(pose.x, pose.y, pose.z)
        spinRef.current?.rotation.set(pose.tilt, pose.spin, pose.tilt * 0.6)
      }
    }
    const next = phase === 'landed' && t < 1 ? Math.floor(t * CRASH_LOOP_STEPS) : -1
    setStep((prev) => (prev === next ? prev : next))
  })
  const start = getCrashPose(end, 0)
  return (
    <>
      {withFall && (
        <group ref={fallRef} position={[start.x, start.y, start.z]}>
          <group ref={spinRef} position={[0, SATELLITE_CRASH_PIVOT_Y, 0]} rotation={[start.tilt, start.spin, start.tilt * 0.6]}>
            <group position={[0, -SATELLITE_CRASH_PIVOT_Y, 0]}>
              <StarlinkSatelliteModel studioItemId="weapon-starlink-crash-fall" />
            </group>
          </group>
        </group>
      )}
      {step >= 0 && <CrashExplosionVisual x={end.x} z={end.z} t={step / CRASH_LOOP_STEPS} />}
    </>
  )
}

// Scene = 캔버스 안에 넣을 3D 내용. fit:false면 Scene이 카메라를 스스로 둔다(FixedFrame).
export const STUDIO_VIEW_OVERRIDES = Object.freeze({
  'pickup-gold-coin': Object.freeze({
    hint: '게임 속 금화 그대로 — 줍기 로직은 멈춰 두고 돌려 봅니다 (보기 전용)',
    Scene: () => <GoldCoin id="viewer-gold-coin" pos={[0, 0.2, 0]} value={0} onCollect={noop} />,
  }),
  'pickup-xp-textbook': Object.freeze({
    hint: '게임 속 교과서 그대로 — 줍기 로직은 멈춰 두고 돌려 봅니다 (보기 전용)',
    Scene: () => <XpTextbook id="viewer-xp-textbook" pos={[0, 0, 0]} value={0} onCollect={noop} />,
  }),
  'pickup-xp-orb': Object.freeze({
    hint: '게임 속 경험치 구슬 그대로 — 줍기 로직은 멈춰 두고 돌려 봅니다 (보기 전용)',
    Scene: () => <XpOrb id={0} pos={[0, 0.15, 0]} xp={0} onCollect={noop} />,
  }),
  'pickup-lunch-meal': Object.freeze({ Scene: () => <LunchModel kind="meal" /> }),
  'pickup-lunch-milk': Object.freeze({ Scene: () => <LunchModel kind="milk" /> }),
  'stage-object-treasure-chest': Object.freeze({
    hint: '게임 속 보물 상자 그대로 — 열리는 로직은 멈춰 두고 돌려 봅니다 (보기 전용)',
    Scene: () => <TreasureChest id="viewer-treasure-chest" position={[0, 0, 0]} onOpen={noop} />,
  }),
  'stage-object-escape-portal': Object.freeze({
    lift: 0.8,
    hint: '게임 속 탈출구 그대로 — 가운데로 옮겨 보여 줍니다 (빨려 들어가지 않음, 보기 전용)',
    Scene: () => <PortalCentered />,
  }),
  'weapon-bikitty-cutter': Object.freeze({ Scene: () => <BikittyCutterModel /> }),
  'weapon-line-draw': Object.freeze({ Scene: () => <LineDrawModel /> }),
  'weapon-starlink-crash-fall': Object.freeze({
    fit: false,
    hint: '게임과 같은 시간으로 되풀이합니다: 낙하 2.7초 → 폭발 0.62초',
    Scene: () => (
      <>
        <FixedFrame center={[1.6, 4.3, -1.05]} half={[2.4, 6, 1.8]} lift={0.15} />
        <CrashGround />
        <StarlinkCrashLoop withFall />
      </>
    ),
  }),
  'weapon-starlink-crash-impact': Object.freeze({
    fit: false,
    hint: '착지 폭발(0.62초)을 되풀이합니다',
    Scene: () => (
      <>
        <FixedFrame center={[0, 0.3, 0]} half={[1.5, 0.9, 1.5]} lift={0.5} />
        <CrashGround />
        <StarlinkCrashLoop withFall={false} />
      </>
    ),
  }),
})

function StudioOverrideView({ override, title }) {
  const { Scene } = override
  const fit = override.fit !== false
  return (
    <>
      <ModelCanvas fit={fit} spin={fit} lift={override.lift}>
        <Scene />
      </ModelCanvas>
      <Overlay title={title} hint={override.hint ?? '게임과 같은 모델 (보기 전용)'} />
    </>
  )
}

// ── 종류별 화면 ───────────────────────────────────────────────────────────────
function StudioView({ itemId, title }) {
  const generation = useStudioRuntimeGeneration()
  const item = GRAPHICS_STUDIO_CATALOG.find((entry) => entry.id === itemId) ?? null
  const tunings = useMemo(() => safely(() => loadStudioTunings(), {}), [generation])
  const decals = useMemo(() => safely(() => loadTextureDecals(), {}), [generation])
  if (!item) return <Overlay title={title} hint={`스튜디오 목록에 없는 항목입니다: ${itemId}`} />
  const override = STUDIO_VIEW_OVERRIDES[item.id]
  if (override) return <StudioOverrideView override={override} title={title} />
  return (
    <>
      <div style={fill}>
        <GraphicsStudioPreview
          selectedItem={item}
          tuning={normalizeStudioTuning(tunings[item.id] ?? DEFAULT_STUDIO_TUNING)}
          partTunings={tunings}
          decals={decals[item.id] ?? []}
        />
      </div>
      <Overlay title={title} hint="두 손가락·드래그로 돌려 보기 (보기 전용, 저장 안 됨)" />
    </>
  )
}

function BossView({ bossType, title }) {
  const generation = useStudioRuntimeGeneration()
  const framing = useMemo(() => safely(() => loadStageBossPreview(), undefined), [generation])
  const [token, setToken] = useState(0)
  return (
    <>
      <div style={{ ...fill, display: 'grid', placeItems: 'center', padding: '64px 16px 96px', boxSizing: 'border-box' }}>
        <StageBossPreview
          bossType={bossType}
          framing={framing}
          motionToken={token}
          testId="viewer-boss-preview"
          ariaLabel={`${bossType} 3D`}
          style={{ height: 'min(70vw, 340px)', maxWidth: 420 }}
        />
      </div>
      <Overlay title={title} hint="로비 카드와 같은 미리보기입니다. 모델을 누르면 반응합니다.">
        <ActionButton onClick={() => { setToken((n) => n + 1); playBossShowtime(bossType) }}>쇼타임 (소리 + 동작)</ActionButton>
      </Overlay>
    </>
  )
}

function PlayerModel({ appearance, outfit, walking }) {
  const meshGroup = useRef()
  const movingRef = useRef(walking)
  movingRef.current = walking
  return <PlayerVisual meshGroup={meshGroup} movingRef={movingRef} hp={100} maxHp={100} showHealthBar={false} comparisonModel={appearance} outfit={outfit} />
}

function PlayerView({ appearance, outfit, title }) {
  const [walking, setWalking] = useState(false)
  return (
    <>
      <ModelCanvas key={`${appearance}:${outfit}`}>
        <PlayerModel appearance={appearance} outfit={outfit} walking={walking} />
      </ModelCanvas>
      <Overlay title={title} hint="모델 보기 전용 — 옷·모델 선택은 저장되지 않습니다.">
        <ActionButton pressed={walking} onClick={() => setWalking((w) => !w)}>{walking ? '서기' : '걷기 (제자리)'}</ActionButton>
      </Overlay>
    </>
  )
}

function PurifiedLoop() {
  const pool = useMemo(() => createPurifiedStudentPool(4), [])
  useEffect(() => {
    const spawn = () => spawnPurifiedStudent(pool, 0, 0, 0, 1, null)
    spawn()
    const id = setInterval(spawn, 1400)
    return () => clearInterval(id)
  }, [pool])
  return <PurifiedStudentLayer pool={pool} resetKey="viewer" />
}

export const MISC_VIEW_MODELS = Object.freeze({
  nikuoBike: () => <NikuoBike speed={2.5} />,
  nikuoPillion: () => <NikuoBike speed={2.5} passenger={<NikuoBikeRosari outfit="default" />} />,
  sltera: () => <SlteraCar />,
  villageBus: () => <VillageBusModel speed={2} />,
  strangerStudent: () => (
    <>
      <group position={[-0.5, 0, 0]}><StrangerStudentModel /></group>
      <group position={[0.7, 0, 0.5]}><RcSportsCar /></group>
    </>
  ),
  santaXSG: () => <SantaZombieMesh type="XSG" />,
  santaXSL: () => <SantaZombieMesh type="XSL" />,
  christmas: () => <ChristmasDecorSet x={0} z={0} />,
  vending: () => (
    <>
      <StageVendingMachine position={[-0.9, 0, 0]} />
      <StageVendingMachine position={[0.9, 0, 0]} soldOut />
    </>
  ),
  stageLock: () => <StageLockModel />,
  purifiedStudent: () => <PurifiedLoop />,
})

function MiscView({ model, title }) {
  const Model = MISC_VIEW_MODELS[model]
  if (!Model) return <Overlay title={title} hint={`모르는 모델: ${model}`} />
  // 정화된 학생은 나타났다 사라지므로 크기 맞추기 대신 고정 카메라로 본다.
  const fixed = model === 'purifiedStudent'
  return (
    <>
      <ModelCanvas fit={!fixed} camera={fixed ? { fov: 30, position: [0, 1.6, 3.4], near: 0.05, far: 100 } : undefined}>
        <Model />
      </ModelCanvas>
      <Overlay title={title} hint={model === 'nikuoPillion' ? '게임에는 아직 나오지 않는 모델입니다.' : '보기 전용'} />
    </>
  )
}

function newCritEvent() {
  return { id: `crit-${performance.now()}`, startMs: performance.now(), x: 0, y: 0.72, z: 0, strong: true, life: 900 }
}

function CritLoop() {
  const [event, setEvent] = useState(newCritEvent)
  const pending = useRef(false)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  const onDone = useCallback(() => {
    if (pending.current) return
    pending.current = true
    timer.current = setTimeout(() => { pending.current = false; setEvent(newCritEvent()) }, 300)
  }, [])
  return <CriticalHitBurst key={event.id} event={event} onDone={onDone} />
}

function CritView({ title }) {
  return (
    <>
      <ModelCanvas fit={false} spin={false} background="#2a2436" camera={{ fov: 30, position: [0, 2.4, 3.4], near: 0.05, far: 100 }}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[12, 12]} /><meshToonMaterial color="#8a8070" /></mesh>
        <CritLoop />
      </ModelCanvas>
      <Overlay title={title} hint="치명타 별(강한 쪽)을 0.9초 길이로 되풀이합니다." />
    </>
  )
}

function VfxView({ scene, title }) {
  return (
    <>
      <VfxPreviewScenes scene={scene} dpr={DPR} style={fill} />
      <Overlay title={title} hint={['hits', 'big', 'heal', 'levelup'].includes(scene) ? '버스트를 진행 40% 시점에 멈춰 보여 줍니다.' : '실제 게임 이펙트 코드 그대로입니다.'} />
    </>
  )
}

// 스테이지 세트: 게임과 같은 카메라(높이·뒤 거리·fov·맞춤 줌). 끌면 초점만 옆으로 옮긴다.
function StageCameraRig({ stageId, focusRef, reachRef }) {
  useFrame(({ camera }) => {
    const base = getGameplayGroundReach(camera.fov, camera.aspect)
    const { halfX, halfZ } = getStageBounds(stageId)
    const fitZoom = base.reachSideNear > halfX ? base.reachSideNear / halfX : 1
    if (Math.abs((camera.zoom ?? 1) - fitZoom) > 1e-3) {
      camera.zoom = fitZoom
      camera.updateProjectionMatrix()
    }
    const margin = EXPANSION_STAGE_VISUALS[stageId] ? 6 : 0
    const f = focusRef.current
    f.x = Math.min(halfX + margin, Math.max(-halfX - margin, f.x))
    f.z = Math.min(halfZ + margin, Math.max(-halfZ - margin, f.z))
    camera.position.set(f.x, GAME_CAMERA_HEIGHT, f.z + GAME_CAMERA_BACK)
    camera.lookAt(f.x, 0, f.z)
    reachRef.current = { side: base.reachSideFar / fitZoom, depth: (base.reachUp + base.reachDown) / fitZoom }
  })
  return null
}

function StageSet({ stageId }) {
  if (EXPANSION_STAGE_VISUALS[stageId]) {
    // 스6은 결승 테이프·구출 컷 무대를 빼고 세트만(staticPose) 본다.
    return (
      <>
        <ExpansionStageEnvironment stageId={stageId} staticPose={stageId === 'stage6'} />
        <StageObjectLayer stageId={stageId} />
        <StageVendingLayer stageId={stageId} />
      </>
    )
  }
  return (
    <>
      <FloorVisual stageId={stageId} />
      <FloorBackdrop stageId={stageId} />
    </>
  )
}

function StageView({ stageId, title }) {
  const focusRef = useRef({ x: 0, z: 0 })
  const reachRef = useRef({ side: 8, depth: 12 })
  const dragRef = useRef(null)
  const ambient = EXPANSION_STAGE_VISUALS[stageId]?.ambient
  const background = EXPANSION_STAGE_VISUALS[stageId]?.canvasBackground ?? '#c8c4bc'
  const onPointerDown = (event) => {
    dragRef.current = { x: event.clientX, y: event.clientY, fx: focusRef.current.x, fz: focusRef.current.z, w: event.currentTarget.clientWidth || 1, h: event.currentTarget.clientHeight || 1 }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  const onPointerMove = (event) => {
    const d = dragRef.current
    if (!d) return
    focusRef.current.x = d.fx - ((event.clientX - d.x) / d.w) * reachRef.current.side * 2
    focusRef.current.z = d.fz - ((event.clientY - d.y) / d.h) * reachRef.current.depth
  }
  const onPointerUp = () => { dragRef.current = null }
  return (
    <>
      <div style={{ ...fill, touchAction: 'none' }} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
        <Canvas dpr={DPR} camera={{ fov: 30, position: [0, GAME_CAMERA_HEIGHT, GAME_CAMERA_BACK], near: 1, far: 500 }} style={{ ...fill, background }} onCreated={onProductCanvasCreated}>
          <color attach="background" args={[background]} />
          <ambientLight intensity={ambient?.intensity ?? 0.38} color={ambient?.color ?? 0x6d6780} />
          <directionalLight position={[-10, 22, 12]} intensity={ambient?.keyIntensity ?? 3.2} color={ambient?.keyColor ?? 0xffffff} />
          <directionalLight position={[10, 12, -10]} intensity={0.85} color={ambient?.rimColor ?? 0xffe2b0} />
          <StageCameraRig stageId={stageId} focusRef={focusRef} reachRef={reachRef} />
          <Suspense fallback={null}><StageSet stageId={stageId} /></Suspense>
        </Canvas>
      </div>
      <Overlay title={title} hint="게임 카메라 그대로 — 끌어서 둘러보기 (줌은 게임과 같음, 좀비·로자리 없음)">
        <ActionButton onClick={() => { focusRef.current.x = 0; focusRef.current.z = 0 }}>가운데로</ActionButton>
      </Overlay>
    </>
  )
}

const VIEWS = Object.freeze({
  studio: StudioView,
  boss: BossView,
  player: PlayerView,
  misc: MiscView,
  crit: CritView,
  vfx: VfxView,
  stage: StageView,
})
export const VIEWER_KINDS = Object.freeze(Object.keys(VIEWS))

// 기본 내보내기: TestPage가 view 버튼의 props({ kind, ... , title })와 onClose/onBack을 넘긴다.
// 이 미리보기 종류는 게임 phase 'playing'에서 줍기·열기 로직이 돈다 → 뷰어가 phase를 바꾸지 않는다.
export const STATIC_PHASE_PREVIEW_KINDS = Object.freeze(['pickup', 'treasureChest'])
export function viewerWantsStaticPhase(kind, props = {}) {
  if (kind !== 'studio') return false
  const item = GRAPHICS_STUDIO_CATALOG.find((entry) => entry.id === props.itemId)
  return STATIC_PHASE_PREVIEW_KINDS.includes(item?.previewKind)
}

export default function ViewerCanvas({ kind, title = '', ...props }) {
  const active = useActiveViewer(viewerWantsStaticPhase(kind, props))
  const View = VIEWS[kind]
  return (
    <div style={styles.root} data-testid="viewer-canvas" data-viewer-kind={kind} data-viewer-active={active ? 'true' : 'false'}>
      {!View && <Overlay title={title} hint={`모르는 뷰어 종류: ${kind}`} />}
      {View && active && <View title={title} {...props} />}
      {View && !active && <Overlay title={title} hint="다른 뷰어가 열려 있습니다 (캔버스는 하나만)." />}
    </div>
  )
}

const FONT = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
const styles = {
  root: { position: 'absolute', inset: 0, overflow: 'hidden', background: '#16121d', color: '#f8fafc', fontFamily: FONT, touchAction: 'none' },
  title: {
    position: 'absolute', top: 'calc(env(safe-area-inset-top, 0px) + 8px)', left: 12, right: 96, zIndex: 3,
    padding: '10px 12px', borderRadius: 12, background: 'rgba(17,12,28,0.82)', fontWeight: 900, fontSize: 16, lineHeight: 1.3,
    pointerEvents: 'none', wordBreak: 'keep-all', overflowWrap: 'anywhere',
  },
  bottomBar: {
    position: 'absolute', left: 12, right: 12, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)', zIndex: 3,
    display: 'grid', gap: 8, pointerEvents: 'none',
  },
  hint: { margin: 0, padding: '8px 12px', borderRadius: 10, background: 'rgba(17,12,28,0.78)', fontSize: 13, lineHeight: 1.45, color: '#e2e8f0' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: 8, pointerEvents: 'auto' },
  action: {
    minHeight: 48, minWidth: 96, padding: '10px 16px', borderRadius: 12, border: '2px solid #fde68a', background: 'rgba(43,33,64,0.95)',
    color: '#fde68a', fontWeight: 900, fontSize: 16, cursor: 'pointer',
  },
}
