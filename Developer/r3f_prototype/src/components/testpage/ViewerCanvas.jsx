// 테스트 페이지 그래픽 뷰어(P5, 2026-12-12, H29). 버튼 하나 = 모델·장면 하나. 보기 전용이다.
// 규칙
// - WebGL 캔버스는 한 번에 하나(Galaxy A24): 뷰어가 둘 마운트되면 마지막 것만 그린다(앞의 것은 캔버스를 내린다).
// - 해상도(DPR)는 1.5까지. 스튜디오 미리보기처럼 dpr 속성이 없는 캔버스도 뷰어가 떠 있는 동안 상한을 건다.
// - 모델 애니메이션은 스토어 phase가 'playing'일 때만 돈다(usePlayingFrame). 테스트 세션(/test)에서만 뷰어가 떠 있는 동안
//   phase를 'playing'으로 두고 닫으면 원래 값으로 되돌린다. 판(GameplayScreen)은 뷰어가 떠 있는 동안 내려가 있다.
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

export const VIEWER_MAX_DPR = 1.5
const DPR = [1, VIEWER_MAX_DPR]

// ── 캔버스 하나 규칙 + phase·DPR 관리 ─────────────────────────────────────────
// 마운트 순서대로 쌓고 맨 위 뷰어만 그린다. 첫 뷰어가 뜰 때 phase·DPR을 잡고, 마지막 뷰어가 내려갈 때 되돌린다.
const viewerStack = []
const stackListeners = new Set()
let session = null // { prevPhase, restoreDpr }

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
  const store = useGameStore.getState()
  const prevPhase = store.phase
  // 테스트 세션에서만 공용 스토어 phase를 바꾼다(다른 화면에 이 뷰어가 실수로 떠도 게임 phase는 건드리지 않는다).
  const ownsPhase = isTestSession() && prevPhase !== 'playing'
  if (ownsPhase) useGameStore.setState({ phase: 'playing' })
  session = { prevPhase, ownsPhase, restoreDpr: capDevicePixelRatio() }
}

function closeSession() {
  if (!session) return
  const { prevPhase, ownsPhase, restoreDpr } = session
  session = null
  restoreDpr()
  if (ownsPhase && useGameStore.getState().phase === 'playing') useGameStore.setState({ phase: prevPhase })
}

function pushViewer(token) {
  if (viewerStack.length === 0) openSession()
  viewerStack.push(token)
  notifyStack()
}
function removeViewer(token) {
  const index = viewerStack.indexOf(token)
  if (index >= 0) viewerStack.splice(index, 1)
  if (viewerStack.length === 0) closeSession()
  notifyStack()
}

export function _viewerStackSizeForTests() {
  return viewerStack.length
}

function useActiveViewer() {
  const [token] = useState(() => ({}))
  useLayoutEffect(() => {
    pushViewer(token)
    return () => removeViewer(token)
  }, [token])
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

// 모델을 감싸는 그룹: 처음 2초 동안 (회전을 0으로 둔 채) 크기를 재서 카메라를 한 번 맞추고, 안쪽 그룹을 천천히 돌린다.
const _box = new THREE.Box3()
const _sphere = new THREE.Sphere()
function FitGroup({ children, spin = true, lift = 0.35 }) {
  const outer = useRef()
  const inner = useRef()
  const camera = useThree((s) => s.camera)
  const fit = useRef({ frames: 0, radius: 0 })
  useFrame((_, delta) => {
    if (!outer.current || !inner.current) return
    const f = fit.current
    if (f.frames < 120) {
      f.frames += 1
      const spun = inner.current.rotation.y
      inner.current.rotation.y = 0
      outer.current.updateMatrixWorld(true)
      _box.setFromObject(outer.current)
      inner.current.rotation.y = spun
      if (!_box.isEmpty()) {
        _box.getBoundingSphere(_sphere)
        if (_sphere.radius > 0 && Math.abs(_sphere.radius - f.radius) > 1e-3) {
          f.radius = _sphere.radius
          const dist = (_sphere.radius / Math.sin((camera.fov * Math.PI) / 360)) * 1.08
          camera.position.set(_sphere.center.x, _sphere.center.y + dist * lift, _sphere.center.z + dist * Math.sqrt(1 - lift * lift))
          camera.near = Math.max(0.01, dist / 100)
          camera.far = dist * 20
          camera.updateProjectionMatrix()
          camera.lookAt(_sphere.center)
        }
      }
    }
    if (spin && !reducedEffects()) inner.current.rotation.y += delta * 0.5
  })
  return <group ref={outer}><group ref={inner}>{children}</group></group>
}

function ModelCanvas({ children, spin = true, background = '#1d1a26', camera = { fov: 30, position: [0, 2, 6], near: 0.05, far: 200 }, fit = true }) {
  return (
    <Canvas dpr={DPR} shadows={false} camera={camera} style={{ ...fill, background }} onCreated={({ camera: cam }) => cam.lookAt(0, 0.5, 0)}>
      <color attach="background" args={[background]} />
      <ambientLight intensity={0.95} />
      <directionalLight position={[4, 7, 5]} intensity={2.4} />
      <directionalLight position={[-5, 4, -4]} intensity={0.7} color={0xffe2b0} />
      <Suspense fallback={null}>
        {fit ? <FitGroup spin={spin}>{children}</FitGroup> : children}
      </Suspense>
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

// ── 종류별 화면 ───────────────────────────────────────────────────────────────
function StudioView({ itemId, title }) {
  const generation = useStudioRuntimeGeneration()
  const item = GRAPHICS_STUDIO_CATALOG.find((entry) => entry.id === itemId) ?? null
  const tunings = useMemo(() => safely(() => loadStudioTunings(), {}), [generation])
  const decals = useMemo(() => safely(() => loadTextureDecals(), {}), [generation])
  if (!item) return <Overlay title={title} hint={`스튜디오 목록에 없는 항목입니다: ${itemId}`} />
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
        <Canvas dpr={DPR} camera={{ fov: 30, position: [0, GAME_CAMERA_HEIGHT, GAME_CAMERA_BACK], near: 1, far: 500 }} style={{ ...fill, background }}>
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
export default function ViewerCanvas({ kind, title = '', ...props }) {
  const active = useActiveViewer()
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
