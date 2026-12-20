// VFX 모아보기 장면 7개(Terry 2026-11-15 VFX 고르기 때 만든 dev 미리보기를 컴포넌트로 뺐다, 2026-12-12 테스트 페이지 H30).
// 실제 게임 모듈을 그대로 쓴다: BurstVfxLayer 시스템, InuconGuardEffect, EscapePortal, 리본 궤적, 주먹밥 반짝이 궤적.
// - dev 페이지(/__vfx_preview.html?scene=hits&t=0.4&dist=10, src/vfxPreview.jsx)와 테스트 페이지 뷰어(testpage/ViewerCanvas.jsx)가
//   이 컴포넌트를 함께 쓴다. 이 파일은 import 때 아무것도 하지 않는다(createRoot·스토어 쓰기 없음).
// - 애니메이션 일부는 스토어 phase가 'playing'일 때만 돈다(usePlayingFrame). phase는 띄우는 쪽이 정한다.
// - portal 장면: EscapePortal은 로사리 위치(refs.playerPos)에서 5u 이상 떨어진 곳을 고르고 0.6u 안에 들어와야 빨아들인다.
//   이 장면에는 로사리가 없어 playerPos가 움직이지 않으므로 탈출(clearStage)이 일어나지 않는다.
import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { portalTarget } from '../lib/refs.js'
import { createBurstVfxSystem, BURST_KINDS } from './BurstVfxLayer.jsx'
import { VFX_BURST, spawnVfxBurst, shedOnigiriTwinkle } from '../lib/vfxBursts.js'
import { InuconGuardEffect } from './Weapons/Inucon.jsx'
import { triggerInuconGuard } from '../lib/inuconGuard.js'
import EscapePortal from './EscapePortal.jsx'
import { StudioTuningPreviewProvider } from './StudioTunedGroup.jsx'
import { createRibbonTrail } from '../lib/vfxRibbonTrail.js'
import { withProductCanvas } from '../lib/productCanvas.js'

// 장면 id 순서 = dev 페이지 ?scene= 값. ko = 테스트 페이지 버튼 이름.
export const VFX_PREVIEW_SCENES = Object.freeze([
  Object.freeze({ id: 'hits', ko: '무기 타격 7종·피격 불꽃·치명타 별' }),
  Object.freeze({ id: 'big', ko: '처치·줍기·하트·상어 폭발·스타링크 충돌' }),
  Object.freeze({ id: 'heal', ko: '회복' }),
  Object.freeze({ id: 'levelup', ko: '레벨업' }),
  Object.freeze({ id: 'guard', ko: '이누콘 막기' }),
  Object.freeze({ id: 'portal', ko: '탈출구' }),
  Object.freeze({ id: 'trails', ko: '종이비행기 리본·주먹밥 반짝이 궤적' }),
])
export const VFX_PREVIEW_SCENE_IDS = Object.freeze(VFX_PREVIEW_SCENES.map((s) => s.id))
export const VFX_PREVIEW_DEFAULT_FREEZE = 0.4
export const VFX_PREVIEW_DEFAULT_DIST = 10

const S = VFX_BURST
const LAYOUTS = {
  hits: [
    [S.HIT_PENCIL, -3.6, 0.42, -1.4], [S.HIT_REEBO, -1.2, 0.42, -1.4], [S.HIT_BINBUN, 1.2, 0.42, -1.4], [S.HIT_CODEMANU, 3.6, 0.42, -1.4],
    [S.HIT_LANTERN, -2.4, 0.42, 1.4], [S.HIT_PIXEL, 0, 0.42, 1.4], [S.HIT_CHIBIKO, 2.4, 0.42, 1.4],
    [S.SPARK, -1.2, 0.42, 3.2], [S.CRIT_STAR, 1.2, 0.42, 3.2],
  ],
  big: [
    [S.KILL_PUFF, -3.6, 0, -1.6, 1], [S.PICKUP, -1.2, 0, -1.6, 1], [S.HEART_BURST, 2.2, 0, -1.6, 1.6],
    [S.SHARK_EXPLOSION, -2.2, 0, 1.8, 1.6], [S.STARLINK_IMPACT, 2.4, 0, 1.8, 1.2],
  ],
  heal: [[S.HEAL, 0, 0, 0]],
  levelup: [[S.LEVEL_UP, 0, 0, 0]],
}
const ZOMBIE_SPOTS = { hits: LAYOUTS.hits, big: [[0, -3.6, 0, -1.6], [0, 2.2, 0, -1.6], [0, -2.2, 0, 1.8], [0, 2.4, 0, 1.8]] }

// 장면에 쓰인 버스트 종류(테스트가 15종이 다 들어 있는지 본다).
export const VFX_PREVIEW_BURST_KINDS = Object.freeze([...new Set(Object.values(LAYOUTS).flat().map((row) => row[0]))])

export function clampVfxFreeze(value) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(0.99, Math.max(0, n)) : VFX_PREVIEW_DEFAULT_FREEZE
}

export function vfxPreviewCamera(dist = VFX_PREVIEW_DEFAULT_DIST) {
  const d = Number.isFinite(Number(dist)) && Number(dist) > 0 ? Number(dist) : VFX_PREVIEW_DEFAULT_DIST
  return { position: [0, d * 0.72, d * 0.72], fov: 30 }
}

function floorTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d'); g.fillStyle = '#e4d1ad'; g.fillRect(0, 0, 64, 64)
  g.fillStyle = '#d8c29a'; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32)
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(12, 12)
  t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t
}

function Dummy({ position, color = 0x7fae5a, scale = 1 }) {
  const mats = useMemo(() => ({ body: new THREE.MeshToonMaterial({ color }), line: new THREE.MeshBasicMaterial({ color: 0x050209, side: THREE.BackSide }) }), [color])
  useEffect(() => () => { mats.body.dispose(); mats.line.dispose() }, [mats])
  return (
    <group position={position} scale={[scale, scale, scale]}>
      <mesh position={[0, 0.24, 0]} material={mats.body}><cylinderGeometry args={[0.22, 0.27, 0.48, 12]} /></mesh>
      <mesh position={[0, 0.24, 0]} scale={1.1} material={mats.line}><cylinderGeometry args={[0.22, 0.27, 0.48, 12]} /></mesh>
      <mesh position={[0, 0.7, 0]} material={mats.body}><sphereGeometry args={[0.25, 16, 12]} /></mesh>
      <mesh position={[0, 0.7, 0]} scale={1.1} material={mats.line}><sphereGeometry args={[0.25, 16, 12]} /></mesh>
    </group>
  )
}

// 멈춘 버스트 장면: 목록의 버스트를 전부 진행도 freeze(0~1) 시점으로 보여 준다(시안의 ?t= 규칙).
function FrozenBursts({ layout, freeze }) {
  const system = useMemo(() => createBurstVfxSystem(), [])
  const sorted = useMemo(() => [...layout].sort((a, b) => BURST_KINDS[b[0]].life - BURST_KINDS[a[0]].life), [layout])
  useFrame(() => {
    system.reset()
    for (let i = 0; i < sorted.length; i += 1) {
      const [kind, x, y, z, s = 1] = sorted[i]
      spawnVfxBurst(kind, x, y, z, s)
      system.step(0)
      const next = sorted[i + 1] ? BURST_KINDS[sorted[i + 1][0]].life : 0
      // step()은 한 프레임을 0.1초로 자르므로 작은 조각으로 나눠 진행한다.
      for (let left = freeze * (BURST_KINDS[kind].life - next); left > 1e-6; left -= 0.05) system.step(Math.min(0.05, left))
    }
  })
  return <primitive object={system.group} />
}

function GuardLoop() {
  const inuconPosRef = useRef(new THREE.Vector3(0.9, 0.3, 0.3))
  useEffect(() => {
    const id = setInterval(() => triggerInuconGuard(), 260)
    return () => clearInterval(id)
  }, [])
  return <InuconGuardEffect inuconPosRef={inuconPosRef} />
}

// 탈출구를 가운데(원점)로 옮겨 그린다. 테스트 페이지 뷰어의 「탈출구」 모델 버튼도 이것을 쓴다(testpage/ViewerCanvas.jsx).
export function PortalCentered() {
  const ref = useRef()
  useFrame(() => { if (ref.current && portalTarget.active) ref.current.position.set(-portalTarget.x, 0, -portalTarget.z) })
  return (
    <group ref={ref}>
      <StudioTuningPreviewProvider><EscapePortal stageId={1} /></StudioTuningPreviewProvider>
    </group>
  )
}

function Trails() {
  const system = useMemo(() => createBurstVfxSystem(), [])
  const ribbon = useMemo(() => createRibbonTrail(4), [])
  const plane = useRef()
  const rice = useRef()
  const clock = useRef(0)
  useFrame((_, delta) => {
    clock.current += delta
    const t = clock.current
    const px = -3.5 + ((t * 2.2) % 7)
    const pz = -1.2 + Math.sin(px * 1.4) * 0.5
    ribbon.update(0, px, 0.45, pz, t * 1000 % 3181)
    ribbon.commit()
    if (plane.current) plane.current.position.set(px, 0.45, pz)
    const ox = -3.5 + ((t * 3) % 7)
    const oz = 1.4 + Math.sin(ox * 1.6) * 0.4
    if (rice.current) rice.current.position.set(ox, 0.45, oz)
    shedOnigiriTwinkle(0, ox, 0.45, oz)
    system.step(delta)
  })
  return (
    <>
      <primitive object={ribbon.mesh} />
      <primitive object={system.group} />
      <mesh ref={plane}><coneGeometry args={[0.12, 0.34, 3]} /><meshBasicMaterial color="#ffffff" /></mesh>
      <mesh ref={rice}><coneGeometry args={[0.2, 0.3, 3]} /><meshToonMaterial color="#ffffff" /></mesh>
    </>
  )
}

// Canvas 안에 넣는 장면 본체. scene = VFX_PREVIEW_SCENE_IDS 중 하나, t = 멈출 진행도(hits/big/heal/levelup).
export function VfxScene({ scene = 'hits', t = VFX_PREVIEW_DEFAULT_FREEZE }) {
  const floor = useMemo(() => floorTexture(), [])
  useEffect(() => () => floor.dispose(), [floor])
  const freeze = clampVfxFreeze(t)
  const actor = scene === 'heal' || scene === 'levelup' || scene === 'guard'
  return (
    <>
      <ambientLight intensity={0.9} />
      <directionalLight position={[4, 7, 5]} intensity={2.2} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <planeGeometry args={[40, 40]} />
        <meshBasicMaterial map={floor} toneMapped={false} />
      </mesh>
      {(ZOMBIE_SPOTS[scene] ?? []).map(([, x, , z], i) => <Dummy key={i} position={[x, 0, z]} />)}
      {actor && <Dummy position={[0, 0, 0]} color={0x34405e} />}
      {LAYOUTS[scene] && <FrozenBursts layout={LAYOUTS[scene]} freeze={freeze} />}
      {scene === 'guard' && <GuardLoop />}
      {scene === 'portal' && <PortalCentered />}
      {scene === 'trails' && <Trails />}
    </>
  )
}

// 장면 하나를 그리는 Canvas. dpr·gl은 띄우는 쪽이 정한다(테스트 페이지는 DPR 1.5 상한, dev 페이지는 캡처용 preserveDrawingBuffer).
export default function VfxPreviewScenes({ scene = 'hits', t = VFX_PREVIEW_DEFAULT_FREEZE, dist = VFX_PREVIEW_DEFAULT_DIST, dpr = undefined, gl = undefined, style = undefined }) {
  const camera = useMemo(() => vfxPreviewCamera(dist), [dist])
  return (
    <Canvas key={`${scene}:${dist}`} camera={camera} dpr={dpr} gl={gl} style={style} onCreated={withProductCanvas(({ camera: cam }) => cam.lookAt(0, 0, 0))}>
      <VfxScene scene={scene} t={t} />
    </Canvas>
  )
}
