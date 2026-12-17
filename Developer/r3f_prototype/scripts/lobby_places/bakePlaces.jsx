// 로비 스테이지 카드 뒤 장소 그림 굽기(2026-12-18). 게임 번들에는 들어가지 않는다 — dev 서버에서만 불러온다.
// 우리 소품(StageObjects·FloorVisual)을 카드용 낮은 카메라로 한 번 그려 정지 그림으로 꺼낸다. 로비는 그 그림(webp)만 쓴다.
//   window.__lobbyBake('place', 'stage1')  → 장소 그림(dataURL)
//   window.__lobbyBake('boss', 'B02')      → 보스 전신(투명 배경)
//   window.__lobbyBake('lock', 12)         → 자물쇠 회전 n번째 장(투명 배경)
import { Suspense, useEffect, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas, useLoader, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { getCachedToonMat } from '../../src/lib/toon.js'
import { STAGE_PROP_UNIT_BOX_GEOMETRY, getStagePropOutlineMaterial, getBackgroundPropOutlineScale } from '../../src/components/StageObjects/propRendering.js'
import { KaykitPropModel } from '../../src/components/StageObjects/KaykitProps.jsx'
import {
  BallCart, BasketballHoop, GymBanner, GymMats, GymScoreboard,
  CorridorJanitorCart, CorridorLockerBank, CorridorLostFoundBoard,
  KitchenCookLine, KitchenRefrigerator, KitchenShelfCart, KitchenTrayRack, PressureCauldron,
  StaffroomCopier, StaffroomSpeaker, StaffroomViceDesk,
} from '../../src/components/StageObjects/index.js'
import { FloorVisual } from '../../src/components/Floor.jsx'
import { buildStage5LinoleumTexture } from '../../src/components/ClassroomFloor.jsx'
import { StageLockModel, STAGE_LOCK_CENTER_Y } from '../../src/components/StageLock.jsx'
import { EnemyVisual } from '../../src/components/Enemy.jsx'
import tile1 from '../../src/assets/background_floor/tile_stage01.webp'
import tile2 from '../../src/assets/background_floor/tile_stage02_corridor.webp'
import tile4 from '../../src/assets/background_floor/tile_stage04_white_ceramic.webp'

const WALL_Z = -1.9

function Box({ p, s, c, r = [0, 0, 0], e = 0.1, line = true }) {
  return (
    <group position={p} rotation={r}>
      <mesh geometry={STAGE_PROP_UNIT_BOX_GEOMETRY} material={getCachedToonMat(c, e)} scale={s} />
      {line ? <mesh geometry={STAGE_PROP_UNIT_BOX_GEOMETRY} material={getStagePropOutlineMaterial(0.96, 0x050209)} scale={getBackgroundPropOutlineScale(s)} /> : null}
    </group>
  )
}

function Flat({ p, s, c, r = [0, 0, 0] }) {
  return <mesh position={p} rotation={r} renderOrder={-20}><planeGeometry args={s} /><meshBasicMaterial color={c} toneMapped={false} /></mesh>
}

function TexFloor({ map, repeat = [4, 3], tint = '#ffffff', size = [26, 9] }) {
  const tex = useMemo(() => { const t = map.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; return t }, [map, repeat])
  return <mesh renderOrder={-20} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, WALL_Z + size[1] / 2]}><planeGeometry args={size} /><meshBasicMaterial map={tex} color={Array.isArray(tint) ? new THREE.Color(...tint) : tint} toneMapped={false} /></mesh>
}
function TileFloor({ url, ...rest }) { return <TexFloor map={useLoader(THREE.TextureLoader, url)} {...rest} /> }

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}
function Painted({ p, s, r = [0, 0, 0], w = 1024, h = 512, draw, clear = false }) {
  const map = useMemo(() => canvasTex(w, h, draw), [draw, w, h])
  return <mesh position={p} rotation={r} renderOrder={clear ? 0 : -20}><planeGeometry args={s} /><meshBasicMaterial map={map} toneMapped={false} transparent={clear} /></mesh>
}

// 벽(위) + 허리벽(아래) + 걸레받이. 바닥 선은 걸레받이가 만든다.
function Wall({ top, low, lowH = 1.1, base, h = 7 }) {
  return (
    <>
      <Flat p={[0, h / 2, WALL_Z]} s={[26, h]} c={top} />
      {low ? <Flat p={[0, lowH / 2, WALL_Z + 0.01]} s={[26, lowH]} c={low} /> : null}
      {low ? <Box p={[0, lowH, WALL_Z + 0.04]} s={[26, 0.08, 0.08]} c={base} line={false} /> : null}
      <Box p={[0, 0.1, WALL_Z + 0.06]} s={[26, 0.2, 0.12]} c={base} />
    </>
  )
}
function Window({ x, y = 2.35, w = 1.5, h = 1.5, sky = '#8fd6ff', ground = '#8ccf6b' }) {
  return (
    <group position={[x, y, WALL_Z + 0.06]}>
      <Box p={[0, 0, 0]} s={[w + 0.2, h + 0.2, 0.1]} c={0xfff6e0} />
      <Flat p={[0, 0, 0.06]} s={[w, h]} c={sky} />
      <Flat p={[0, -h * 0.38, 0.065]} s={[w, h * 0.24]} c={ground} />
      <Flat p={[-w * 0.2, h * 0.2, 0.066]} s={[w * 0.34, h * 0.11]} c="#ffffff" />
      <Flat p={[-w * 0.1, h * 0.27, 0.066]} s={[w * 0.18, h * 0.1]} c="#ffffff" />
      <Box p={[0, 0, 0.08]} s={[0.07, h, 0.05]} c={0xfff6e0} line={false} />
      <Box p={[0, 0, 0.08]} s={[w, 0.07, 0.05]} c={0xfff6e0} line={false} />
      <Box p={[0, -h / 2 - 0.12, 0.1]} s={[w + 0.36, 0.1, 0.24]} c={0xfff6e0} />
    </group>
  )
}

const chalk = (g, w, h) => {
  g.fillStyle = '#2f6b50'; g.fillRect(0, 0, w, h)
  g.fillStyle = 'rgba(255,255,255,0.06)'; for (let i = 0; i < 9; i++) g.fillRect(i * 130 - 40, 0, 60, h)
  g.fillStyle = '#fdf8e6'; g.strokeStyle = '#fdf8e6'; g.lineWidth = 9; g.lineCap = 'round'
  g.font = '900 150px "Malgun Gothic", sans-serif'; g.fillText('자습', 660, 200)
  g.fillStyle = '#ffd966'; g.font = '900 62px "Malgun Gothic", sans-serif'; g.fillText('떠들면 좀비', 660, 310)
  g.strokeStyle = '#ffb3c7'; g.beginPath(); g.arc(150, 210, 90, 0, 7); g.stroke()
  g.beginPath(); g.arc(120, 190, 9, 0, 7); g.arc(182, 190, 9, 0, 7); g.stroke()
  g.beginPath(); g.arc(150, 222, 42, 0.2, 2.9); g.stroke()
  g.strokeStyle = '#fdf8e6'; g.lineWidth = 6; g.beginPath(); g.moveTo(660, 345); g.lineTo(980, 345); g.stroke()
}
const planks = (g, w, h) => {
  for (let i = 0; i < 8; i++) { g.fillStyle = ['#e6b465', '#dfa955', '#ecbd72', '#d9a24e'][i % 4]; g.fillRect(i * w / 8, 0, w / 8, h); g.fillStyle = 'rgba(110,66,20,.5)'; g.fillRect(i * w / 8, 0, 3, h); g.fillRect(i * w / 8, (i * 173) % h, w / 8, 3) }
  g.strokeStyle = 'rgba(130,84,32,.18)'; g.lineWidth = 2
  for (let i = 0; i < 46; i++) { const x = (i * 97) % w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 7, h * 0.3, x - 7, h * 0.6, x + 3, h); g.stroke() }
}
const ceramicWall = (g, w, h) => {
  g.fillStyle = '#c9f1e4'; g.fillRect(0, 0, w, h)
  for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) { if ((x * 7 + y * 5) % 6 === 0) { g.fillStyle = '#b2e6d6'; g.fillRect(x * w / 16, y * h / 8, w / 16, h / 8) } }
  g.fillStyle = '#93cfbf'; for (let i = 0; i <= 16; i++) g.fillRect(i * w / 16 - 1.5, 0, 3, h); for (let i = 0; i <= 8; i++) g.fillRect(0, i * h / 8 - 1.5, w, 3)
}
const menuBoard = (g, w, h) => {
  g.fillStyle = '#fff4d6'; g.fillRect(0, 0, w, h); g.fillStyle = '#f0603c'; g.fillRect(0, 0, w, 120)
  g.fillStyle = '#fff'; g.font = '900 92px "Malgun Gothic", sans-serif'; g.textAlign = 'center'; g.fillText('오늘의 급식', w / 2, 92)
  g.fillStyle = '#3b2a1c'; g.font = '800 72px "Malgun Gothic", sans-serif'; g.fillText('카레 · 깍두기', w / 2, 230); g.fillText('좀비 금지', w / 2, 330)
}

function Classroom() {
  return (
    <>
      <Wall top="#ffe2a0" low="#f3c374" base={0xa9682f} />
      <TileFloor url={tile1} repeat={[5, 1.8]} tint={[2.5, 2.0, 1.5]} />
      <group position={[-0.55, 2.35, WALL_Z + 0.08]}>
        <Box p={[0, 0, 0]} s={[4.5, 2.05, 0.1]} c={0xb9773a} />
        <Painted p={[0, 0, 0.07]} s={[4.2, 1.8]} draw={chalk} />
        <Box p={[0, -1.06, 0.14]} s={[4.3, 0.09, 0.24]} c={0xd79a58} />
        <Box p={[-1.5, -0.98, 0.16]} s={[0.3, 0.1, 0.12]} c={0x4f79c8} />
        <Box p={[1.1, -0.98, 0.16]} s={[0.16, 0.06, 0.06]} c={0xffffff} line={false} />
      </group>
      <Window x={-4.1} /><Window x={3.15} /><Window x={5.1} />
      <KaykitPropModel kind="classroomDesk" position={[-2.85, 0, -0.35]} rotation={[0, 0.2, 0]} scale={0.95} />
      <KaykitPropModel kind="classroomChair" position={[-2.75, 0, -1.1]} rotation={[0, 0.2, 0]} scale={0.95} />
      <KaykitPropModel kind="classroomDesk" position={[1.45, 0, -0.55]} rotation={[0, -0.18, 0]} scale={0.95} />
      <KaykitPropModel kind="classroomChair" position={[1.35, 0, -1.25]} rotation={[0, -0.18, 0]} scale={0.95} />
      <KaykitPropModel kind="classroomDesk" position={[3.6, 0, -0.35]} rotation={[0, -0.1, 0]} scale={0.95} />
      <KaykitPropModel kind="classroomChair" position={[3.6, 0, -1.1]} scale={0.95} />
      <Box p={[-2.95, 0.9, -0.25]} s={[0.5, 0.1, 0.36]} c={0xe34a4a} r={[0, 0.5, 0]} />
      <Box p={[1.6, 0.9, -0.45]} s={[0.46, 0.1, 0.34]} c={0x3f8de0} r={[0, -0.3, 0]} />
    </>
  )
}
function Door({ x, c = 0xf0a24a }) {
  return (
    <group position={[x, 0, WALL_Z + 0.08]}>
      <Box p={[0, 1.45, 0]} s={[1.7, 2.9, 0.1]} c={0xf7f1e0} />
      <Box p={[0, 1.4, 0.08]} s={[1.4, 2.7, 0.08]} c={c} />
      <Flat p={[0, 2.0, 0.13]} s={[0.9, 0.9]} c="#d9f4ff" />
      <Box p={[0.5, 1.2, 0.16]} s={[0.1, 0.3, 0.08]} c={0x40474d} />
      <Box p={[0, 3.15, 0.1]} s={[0.9, 0.34, 0.12]} c={0xffffff} />
      <Flat p={[0, 3.15, 0.17]} s={[0.6, 0.1]} c="#2f6bb0" />
    </group>
  )
}
function Corridor() {
  return (
    <>
      <Wall top="#bfe4fb" low="#5ba4dd" lowH={1.25} base={0x2f5f94} />
      <TileFloor url={tile2} repeat={[5, 1.8]} tint={[1.15, 1.45, 1.7]} />
      {[-4.1, -2.85, -1.6].map((x) => <CorridorLockerBank key={x} position={[x, 0, WALL_Z + 0.42]} scale={1.35} />)}
      <Door x={0.65} />
      <CorridorLostFoundBoard position={[2.55, 0.35, WALL_Z + 0.2]} scale={1.2} />
      <Window x={4.4} />
      <CorridorJanitorCart position={[2.6, 0, -0.55]} rotation={[0, -0.5, 0]} scale={0.9} />
      <Box p={[-1.1, 3.35, WALL_Z + 0.3]} s={[1.1, 0.42, 0.16]} c={0x23a55a} e={0.6} />
      <Painted p={[-1.1, 3.35, WALL_Z + 0.4]} s={[1.0, 0.34]} clear w={300} h={100} draw={(g) => { g.fillStyle = '#fff'; g.font = '900 78px Arial'; g.textAlign = 'center'; g.fillText('EXIT →', 150, 78) }} />
      <Box p={[-0.3, 0.02, 0.25]} s={[0.5, 0.02, 0.36]} r={[0, 0.5, 0]} c={0xfff6e0} />
      <Box p={[-3.4, 0.02, 0.3]} s={[0.5, 0.02, 0.36]} r={[0, -0.4, 0]} c={0xfff6e0} />
    </>
  )
}
function Gym() {
  const wood = useMemo(() => canvasTex(1024, 1024, planks), [])
  return (
    <>
      <Wall top="#ffd39a" low="#f07f3c" lowH={1.5} base={0x9c4a1e} />
      <TexFloor map={wood} repeat={[3, 1]} tint="#ffffff" />
      <Flat p={[0, 0.012, 1.05]} s={[26, 0.12]} r={[-Math.PI / 2, 0, 0]} c="#ffffff" />
      <mesh position={[-0.9, 0.014, 1.05]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[1.5, 1.62, 48]} /><meshBasicMaterial color="#ffffff" toneMapped={false} /></mesh>
      <BasketballHoop playful position={[-2.75, 0, -0.95]} rotation={[0, 0.32, 0]} scale={1.2} />
      <GymScoreboard position={[0.35, 1.65, WALL_Z + 0.2]} scale={1.05} />
      <GymBanner position={[3.7, 1.7, WALL_Z + 0.2]} scale={1.15} />
      <GymMats position={[3.9, 0, -0.9]} scale={1.1} />
      <BallCart position={[1.5, 0, -0.8]} rotation={[0, -0.3, 0]} scale={1.15} />
    </>
  )
}
function Cafeteria() {
  return (
    <>
      <Wall top="#c9f1e4" base={0x3c9c86} />
      <Painted p={[0, 3.2, WALL_Z + 0.012]} s={[14, 6.4]} w={2048} h={1024} draw={ceramicWall} />
      <TileFloor url={tile4} repeat={[12, 4]} tint="#e4fff6" />
      <Box p={[0, 0.1, WALL_Z + 0.07]} s={[26, 0.2, 0.12]} c={0x3c9c86} />
      <PressureCauldron position={[-2.95, 0, -0.7]} scale={0.72} />
      <KitchenCookLine position={[0.95, 0, -1.15]} scale={1.15} />
      <KitchenRefrigerator position={[3.35, 0, -1.15]} scale={1.15} />
      <KitchenTrayRack position={[4.8, 0, -1.0]} scale={1.1} />
      <group position={[-3.35, 3.2, WALL_Z + 0.1]} scale={0.8}><Box p={[0, 0, 0]} s={[2.1, 1.25, 0.1]} c={0xd88a3a} /><Painted p={[0, 0, 0.07]} s={[1.94, 1.1]} w={700} h={400} draw={menuBoard} /></group>
    </>
  )
}
function Staffroom() {
  const lino = useMemo(() => buildStage5LinoleumTexture(), [])
  return (
    <>
      <Wall top="#efe2ff" low="#a98bd6" lowH={1.15} base={0x5d4390} />
      <TexFloor map={lino} repeat={[5, 1.8]} tint="#f2ecff" />
      <Window x={-3.9} sky="#ffcf8a" ground="#e08a5a" /><Window x={-1.95} sky="#ffcf8a" ground="#e08a5a" />
      <group position={[0.95, 2.45, WALL_Z + 0.1]}>
        <Box p={[0, 0, 0]} s={[2.1, 1.35, 0.1]} c={0x8a5a34} /><Box p={[0, 0, 0.05]} s={[1.9, 1.15, 0.04]} c={0xc99a62} line={false} />
        {[[-0.6, 0.2, 0xffffff], [0, 0.25, 0xffd966], [0.6, 0.18, 0xffb3c7], [-0.4, -0.32, 0x9fe0ff], [0.35, -0.3, 0xffffff]].map(([x, y, c]) => <Box key={x} p={[x, y, 0.1]} s={[0.42, 0.36, 0.02]} c={c} r={[0, 0, x * 0.1]} />)}
      </group>
      <StaffroomViceDesk position={[-2.35, 0, -0.7]} rotation={[0, 0.12, 0]} scale={0.85} />
      <StaffroomCopier position={[1.75, 0, -0.95]} rotation={[0, -0.2, 0]} scale={1.15} />
      <StaffroomSpeaker position={[3.6, 1.2, WALL_Z + 0.2]} scale={1.2} />
      <KitchenShelfCart position={[4.3, 0, -1.0]} scale={1.2} />
    </>
  )
}

// 야외 셋은 실제 스테이지 환경(FloorVisual) 안에 카메라만 낮게 세운다.
export const PLACES = {
  stage1: { el: <Classroom /> }, stage2: { el: <Corridor /> }, stage3: { el: <Gym /> }, stage4: { el: <Cafeteria /> }, stage5: { el: <Staffroom /> },
  stage6: { el: <FloorVisual stageId="stage6" />, cam: [-2.2, 4.4, -4.5], look: [-0.6, 1.9, -20], fov: 34, sky: ['#63c2f5', '#d9f3ff'] },
  stage7: { el: <FloorVisual stageId="stage7" />, cam: [4.5, 3.3, 1.5], look: [-6.5, 2.0, -9.5], fov: 40, sky: ['#ff9d6e', '#ffe6b0'] },
  stage8: { el: <FloorVisual stageId="stage8" />, cam: [0.9, 4.0, -5.6], look: [-0.3, 2.3, -20], fov: 40, sky: ['#5566c9', '#f7b2c4'] },
}
export const PLACE_SIZE = [1056, 654]

function Sky({ colors }) {
  const { scene } = useThree()
  useEffect(() => { const t = canvasTex(8, 512, (g) => { const l = g.createLinearGradient(0, 0, 0, 512); l.addColorStop(0, colors[0]); l.addColorStop(0.62, colors[1]); g.fillStyle = l; g.fillRect(0, 0, 8, 512) }); scene.background = t; return () => { scene.background = null } }, [colors, scene])
  return null
}
function Look({ at }) { const { camera } = useThree(); useEffect(() => { camera.lookAt(...at); camera.updateProjectionMatrix() }, [at, camera]); return null }

// 소품 그림자: 굽는 동안만 켠다. 바닥·벽은 조명을 안 받는 그림이라 그림자만 받는 투명 판을 겹친다.
// 깊이를 안 쓰는 소품 재질 위로 그림자가 덮이지 않게, 불투명 목록에서 바닥 다음·소품 앞 순서로 그린다.
const UNDER = { transparent: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor }
function Shadows({ indoor }) {
  const { scene, gl } = useThree()
  useEffect(() => {
    gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap
    const id = setInterval(() => scene.traverse((o) => {
      if (!o.isMesh || o.userData.shadowCatcher) return
      const m = Array.isArray(o.material) ? o.material[0] : o.material
      o.castShadow = !!m?.isMeshToonMaterial && !m.transparent
    }), 250)
    return () => clearInterval(id)
  }, [scene, gl])
  if (!indoor) return null
  return (
    <>
      <mesh renderOrder={-10} userData={{ shadowCatcher: true }} receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.022, 2]}><planeGeometry args={[26, 8]} /><shadowMaterial color="#1b1030" opacity={0.38} {...UNDER} /></mesh>
      <mesh renderOrder={-10} userData={{ shadowCatcher: true }} receiveShadow position={[0, 3.5, WALL_Z + 0.03]}><planeGeometry args={[26, 7]} /><shadowMaterial color="#1b1030" opacity={0.24} {...UNDER} /></mesh>
    </>
  )
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function shoot(size, canvasProps, children, settleMs, type) {
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:0;top:0;width:${size[0] / 2}px;height:${size[1] / 2}px;z-index:99999`
  document.body.appendChild(host)
  const root = createRoot(host)
  root.render(<Canvas dpr={2} gl={{ antialias: true, stencil: true, alpha: true, preserveDrawingBuffer: true }} {...canvasProps}><Suspense fallback={null}>{children}</Suspense></Canvas>)
  await wait(settleMs)
  const url = host.querySelector('canvas').toDataURL(type, 0.97)
  root.unmount(); host.remove()
  return url
}

window.__lobbyBake = async (kind, id, over = {}) => {
  if (kind === 'place') {
    const p = { cam: [0, 2.35, 10.4], look: [0, 1.72, 0], fov: 26.5, ...PLACES[id], ...over }
    return shoot(PLACE_SIZE, { camera: { position: p.cam, fov: p.fov, near: 0.5, far: 300 } }, (
      <>
        <Look at={p.look} />{p.sky ? <Sky colors={p.sky} /> : null}
        <ambientLight intensity={p.sky ? 0.9 : 1.0} />
        <directionalLight castShadow={!p.sky} position={[-3.2, 7, 6]} intensity={2.8} shadow-mapSize={[2048, 2048]} shadow-bias={-0.0015} shadow-radius={5}>
          <orthographicCamera attach="shadow-camera" args={[-9, 9, 8, -5, 0.5, 30]} />
        </directionalLight>
        {p.sky ? null : <Shadows indoor />}
        {p.el}
      </>
    ), p.sky ? 4500 : 2200, 'image/webp')
  }
  if (kind === 'boss') {
    return shoot([560, 660], { orthographic: true, camera: { position: [0, 2.2, 5.5], zoom: 112 } }, (
      <>
        <ambientLight intensity={0.7} /><directionalLight position={[3, 5, 4]} intensity={2.6} />
        <group position={[0, 0, 0]} rotation={[0.08, -0.5, 0]}><EnemyVisual type={id} animPhase="normal" showHealthBar={false} staticPose /></group>
      </>
    ), 1600, 'image/png')
  }
  return shoot([240, 288], { camera: { position: [0, 0.62, 3.1], fov: 34, near: 0.01, far: 30 } }, (
    <>
      <ambientLight intensity={0.65} /><directionalLight position={[3, 5, 4]} intensity={2.4} />
      <group rotation={[0, (Number(id) / 24) * Math.PI, 0]}><group position={[0, -STAGE_LOCK_CENTER_Y, 0]}><StageLockModel /></group></group>
    </>
  ), 500, 'image/png')
}
