import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { GRAPHICS_STUDIO_TUNING_EVENT } from '../lib/graphicsStudioConfig.js'
import { toonMat } from '../lib/toon.js'
import { DancingDoge } from './DogeMesh.jsx'
import MatildaMesh from './MatildaMesh.jsx'
import ZombieMesh from './ZombieMesh.jsx'
import StudioTunedGroup, {
  getStudioTransformProps,
  StudioTuningPreviewProvider,
  StudioTuningRuntimeProvider,
  StudioTuningSnapshotProvider,
} from './StudioTunedGroup.jsx'
import ClassroomChair from './StageObjects/ClassroomChair.jsx'
import ClassroomDesk from './StageObjects/ClassroomDesk.jsx'
import { KaykitPropModel } from './StageObjects/KaykitProps.jsx'
import UnconsciousStudent from './StageObjects/UnconsciousStudent.jsx'
import { CompassBladeModel } from './Weapons/CompassBlade.jsx'
import { ChibikoModel } from './Weapons/Chibiko.jsx'
import { StarlinkSatelliteModel, ZomlonbiskModel } from './Weapons/StarlinkSatellite.jsx'
import PlayerMesh from './PlayerMesh.jsx'
import MiniHumanLayer from './MiniHumanLayer.jsx'
import { getMiniHumanPlacements } from '../lib/miniHumanRoster.js'
import { FROZEN_STUDIO_SNAPSHOT } from '../title/frozenStudio.js'
import { loadPlayerOutfit } from '../lib/titleSettings.js'
import { sunnyPalette } from '../lib/uiStyle.js'
import { isChristmasNightTitle } from '../lib/christmasSeason.js'
import { ChristmasSnowman, ChristmasTree } from './ChristmasDecor.jsx'
import ErrorBoundary from './ErrorBoundary.jsx'
import {
  TITLE_IDLE_ACTOR_BY_ID,
  applyTitleIdleOffsets,
  computeTitleIdleOffsets,
  computeTitleIdleRig,
  createTitleActorRig,
  createTitleIdleOffsets,
  resetTitleIdleOffsets,
  resetTitleIdleRig,
} from './titleIdleMotion.js'

const TITLE_CHASE_TARGET = [0.48, 0.08]
export const TITLE_PLAYER_RUN_BASE_POSITION = [0.48, 0.88, 0.38]
export const TITLE_PLAYER_RUN_BASE_ROTATION = [-0.08, 0.48, 0.05]
export const TITLE_PLAYER_RUN_BOUNCE_Y = 0.13
export const TITLE_PLAYER_RUN_SWAY_X = 0.035
export const TITLE_PLAYER_RUN_SPEED = 8.4
export const TITLE_BOARD_BACK_LIMIT_Z = -4.62
export const TITLE_ZOMBIE_GROUND_LIFT_Y = 0.16
export const TITLE_SCENE_BASE_POSITION = [0, -1.15, 0]
// 2026-11-22 Terry: 타이틀 출연진 전체(바닥·좀비·보스·로자리·마틸다·도지·오리·소품)를 한 덩어리로 왼쪽으로 민다.
// 개별 배치는 그대로 두고 바깥 그룹만 옮긴다. 카메라 줌은 그대로라 폰(360x744)에서 오른쪽 도지가 잘리지 않고
// 두 도지가 화면 양쪽에 비슷한 여백으로 들어온다. PC(세로 450x800 프레임)도 같은 값으로 좌우 균형이 맞는다.
export const TITLE_CAST_SHIFT_X = -0.27
const TITLE_CHARACTER_STENCIL_REF = 2
const TITLE_OUTLINE_SCALE_BOOST = 1.02
const TITLE_STANDING_STUDENTS = [
  { position: [-0.9, 0.37, -8.8], rotationY: 0.08 },
  { position: [-0.35, 0.37, -9.1], rotationY: -0.16 },
  { position: [1, 0.37, -8.6], rotationY: 0.18 },
]

export function getTitleSceneRootPosition({ position = [0, 0, 0] } = {}) {
  return [
    TITLE_SCENE_BASE_POSITION[0] + position[0],
    TITLE_SCENE_BASE_POSITION[1] + position[1],
    TITLE_SCENE_BASE_POSITION[2] + position[2],
  ]
}
const TITLE_MATERIAL_CACHE_KEY = 'titleCharacterMaterials'
const TITLE_OUTLINE_STATE_KEY = 'titleCharacterOutline'

// 2026-11-03 맑은 방과후 타이틀: 바닥은 2D 배경(TitleBackdrop)의 운동장과 같은 칠판색 땅 + 분필 점선.
// 조명을 받지 않는 색 그대로(MeshBasic, toneMapped=false)라 CSS 운동장 색과 이음새 없이 맞고,
// 가장자리는 알파로 흐려 판처럼 끊기지 않는다. 캐릭터 발밑 접지 그림자는 기존 햇빛 그림자 1장을 받는
// 투명 ShadowMaterial 한 장으로만 그린다.
export const TITLE_FLOOR_COLOR = sunnyPalette.chalkboard
export const TITLE_FLOOR_CHALK_COLOR = sunnyPalette.cream
export const TITLE_FLOOR_SIZE = [18, 14]
export const TITLE_FLOOR_POSITION = [0, -0.02, -0.6]
export const TITLE_FLOOR_SHADOW_OPACITY = 0.28
export const TITLE_DAYLIGHT = {
  skyColor: 0xcdeeff,
  groundColor: 0x8fa678,
  hemisphereIntensity: 1.15,
  sunColor: 0xfff1d8,
  sunIntensity: 2.3,
  backFillColor: 0xfff6dc,
  backFillIntensity: 0.65,
}

// 2026-11-29 Terry: "12월 25일 자정까지는 타이틀 배경을 크리스마스의 밤으로" — 기간(현지 2026-12-26 00:00 전)에만
// 이 밤 조명을 쓴다. 광원 개수·그림자 1장은 낮과 같다: 차가운 달빛 키 라이트(오른쪽 위, 2D 배경의 달 쪽) +
// 남색 반구광 + 따뜻한 등불색 보조광 + 출구 불빛. 얼굴·외곽선이 읽히도록 너무 어둡게 하지 않는다.
// floorTint는 칠판색 운동장 바닥에 곱하는 밤 색(2D 배경 운동장 TITLE_NIGHT_GROUND와 같은 결과색).
export const TITLE_CHRISTMAS_NIGHT = {
  skyColor: 0x9db0e8,
  groundColor: 0x3c4670,
  hemisphereIntensity: 1.0,
  sunColor: 0xd2deff,
  sunIntensity: 2.0,
  sunPosition: [5, 10, 6],
  backFillColor: 0xffc27a,
  backFillIntensity: 1.1,
  exitLightIntensity: 4.2,
  floorTint: 0x8a9ac4,
}
// 트리·눈사람(타이틀 sceneRoot 좌표). 출연진 뒤 양옆 빈자리 — 캐릭터를 가리지 않는다.
export const TITLE_CHRISTMAS_TREE = { position: [-2.08, 0, -4.6], scale: 1.08 }
export const TITLE_CHRISTMAS_SNOWMAN = { position: [2.12, 0, -3.95], rotationY: -0.35, scale: 0.95 }

// 장식이 어떤 이유로 실패해도 타이틀 장면은 그대로 보이도록 장식만 따로 감싼다.
function TitleChristmasDecor({ reducedEffects }) {
  return (
    <ErrorBoundary fallback={null}>
      <group name="title-christmas-decor">
        <ChristmasTree position={TITLE_CHRISTMAS_TREE.position} scale={TITLE_CHRISTMAS_TREE.scale} animate={!reducedEffects} />
        <ChristmasSnowman position={TITLE_CHRISTMAS_SNOWMAN.position} rotationY={TITLE_CHRISTMAS_SNOWMAN.rotationY} scale={TITLE_CHRISTMAS_SNOWMAN.scale} />
      </group>
    </ErrorBoundary>
  )
}

function createTitlePlayfieldTexture() {
  if (typeof document === 'undefined') return null
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.fillStyle = TITLE_FLOOR_COLOR
  ctx.fillRect(0, 0, size, size)

  // 분필 점선 두 줄 — 캔버스 위쪽이 화면 안쪽(먼 쪽)이다.
  ctx.strokeStyle = TITLE_FLOOR_CHALK_COLOR
  ctx.globalAlpha = 0.7
  ctx.lineWidth = 3.5
  ctx.lineCap = 'round'
  ctx.setLineDash([16, 14])
  ;[[0.5, 0.42], [0.76, 0.66]].forEach(([edgeY, midY]) => {
    ctx.beginPath()
    ctx.moveTo(-10, size * edgeY)
    ctx.quadraticCurveTo(size / 2, size * midY, size + 10, size * edgeY)
    ctx.stroke()
  })
  ctx.setLineDash([])
  ctx.globalAlpha = 1

  // 먼 쪽과 좌우 가장자리를 투명하게 흐린다(destination-in = 알파 곱).
  ctx.globalCompositeOperation = 'destination-in'
  const far = ctx.createLinearGradient(0, 0, 0, size)
  far.addColorStop(0, 'rgba(0,0,0,0)')
  far.addColorStop(0.08, 'rgba(0,0,0,1)')
  far.addColorStop(1, 'rgba(0,0,0,1)')
  ctx.fillStyle = far
  ctx.fillRect(0, 0, size, size)
  const sides = ctx.createLinearGradient(0, 0, size, 0)
  sides.addColorStop(0, 'rgba(0,0,0,0)')
  sides.addColorStop(0.12, 'rgba(0,0,0,1)')
  sides.addColorStop(0.88, 'rgba(0,0,0,1)')
  sides.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = sides
  ctx.fillRect(0, 0, size, size)
  ctx.globalCompositeOperation = 'source-over'

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function createTitlePlayfieldMaterial() {
  const map = createTitlePlayfieldTexture()
  return new THREE.MeshBasicMaterial({
    color: map ? 0xffffff : TITLE_FLOOR_COLOR,
    map,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  })
}
export function clampTitleBackgroundZ(z) {
  return Math.min(z, TITLE_BOARD_BACK_LIMIT_Z)
}

export function disposeTitleCharacterOutlines(root) {
  if (!root?.traverse) return

  root.traverse((node) => {
    const state = node?.userData?.[TITLE_OUTLINE_STATE_KEY]
    if (!state) return

    if (node.material === state.titleMaterial) node.material = state.sourceMaterial
    if (state.kind === 'outline') node.scale.copy(state.baseScale)
    delete node.userData[TITLE_OUTLINE_STATE_KEY]
  })

  const materialCache = root.userData?.[TITLE_MATERIAL_CACHE_KEY]
  materialCache?.forEach((material) => material.dispose())
  materialCache?.clear()
  delete root.userData[TITLE_MATERIAL_CACHE_KEY]
}

export function prepareTitleCharactersForStudioUpdate(root) {
  disposeTitleCharacterOutlines(root)
}

function getTitleCharacterMaterialKind(material) {
  if (!material || Array.isArray(material)) return null
  if (material.side === THREE.BackSide && material.stencilFunc === THREE.NotEqualStencilFunc) return 'outline'
  if (material.stencilWrite && material.stencilFunc === THREE.AlwaysStencilFunc) return 'fill'
  return null
}

export function applyTitleCharacterOutline(root) {
  if (!root?.traverse) return
  const materialCache = root.userData[TITLE_MATERIAL_CACHE_KEY] ?? new Map()
  root.userData[TITLE_MATERIAL_CACHE_KEY] = materialCache

  root.traverse((node) => {
    if (!node?.isMesh) return

    let material = node.material
    let state = node.userData[TITLE_OUTLINE_STATE_KEY]
    if (state && material !== state.titleMaterial) {
      if (state.kind === 'outline' && state.appliedScale && node.scale.equals(state.appliedScale)) {
        node.scale.copy(state.baseScale)
      }
      delete node.userData[TITLE_OUTLINE_STATE_KEY]
      state = null
    }

    const kind = state?.kind ?? getTitleCharacterMaterialKind(material)
    if (!kind) return

    if (!state) {
      let titleMaterial = materialCache.get(material)
      if (!titleMaterial) {
        titleMaterial = material.clone()
        materialCache.set(material, titleMaterial)
      }
      state = {
        kind,
        baseScale: node.scale.clone(),
        appliedScale: null,
        sourceMaterial: material,
        titleMaterial,
      }
      node.userData[TITLE_OUTLINE_STATE_KEY] = state
      node.material = state.titleMaterial
      material = state.titleMaterial
    }

    material.stencilRef = TITLE_CHARACTER_STENCIL_REF
    if (kind === 'outline') {
      if (state.appliedScale && !node.scale.equals(state.appliedScale)) {
        state.baseScale.copy(node.scale)
      }
      material.color?.set(0x000000)
      material.opacity = 1
      material.transparent = false
      node.scale.copy(state.baseScale).multiplyScalar(TITLE_OUTLINE_SCALE_BOOST)
      state.appliedScale ??= new THREE.Vector3()
      state.appliedScale.copy(node.scale)
    }
    material.needsUpdate = true
  })
}

function TitleCharacterOutlineGroup({ children }) {
  const ref = useRef()
  const dirtyRef = useRef(true)

  useEffect(() => {
    const group = ref.current
    const markDirty = () => {
      prepareTitleCharactersForStudioUpdate(group)
      dirtyRef.current = true
    }
    window.addEventListener(GRAPHICS_STUDIO_TUNING_EVENT, markDirty)
    return () => {
      window.removeEventListener(GRAPHICS_STUDIO_TUNING_EVENT, markDirty)
      disposeTitleCharacterOutlines(group)
    }
  }, [])

  useFrame(() => {
    if (!dirtyRef.current || !ref.current) return
    applyTitleCharacterOutline(ref.current)
    dirtyRef.current = false
  })

  return <group ref={ref}>{children}</group>
}

export const TITLE_SCENE_DIRECTION = {
  scene: {
    exitGlow: true,
    infectionStreaks: 2,
    zombieStudents: 5,
    bossZombies: 3,
    matildaPursuers: 1,
    dancingDoges: 2,
    realForegroundResources: [
      'ZombieMesh',
      'MatildaMesh',
      'ClassroomDesk',
      'ClassroomChair',
      'KaykitPropModel',
      'UnconsciousStudent',
    ],
  },
}

// 타이틀 대기 동작: 캐릭터마다 Studio 모델 바깥 래퍼 그룹 하나를 등록하고, 단 하나의 useFrame이 전부 움직인다.
const TitleIdleContext = createContext(null)

// ref: 바깥 래퍼 그룹용. rig: 머리·팔·눈 파츠용 선택 리그(메시에 idleRig로 넘긴다; 타이틀 전용).
function useTitleIdle(id) {
  const registry = useContext(TitleIdleContext)
  const rig = useMemo(() => createTitleActorRig(TITLE_IDLE_ACTOR_BY_ID[id]), [id])
  const ref = useCallback((node) => {
    if (!registry) return
    const index = registry.findIndex((entry) => entry.id === id)
    if (index >= 0) registry.splice(index, 1)
    const actor = TITLE_IDLE_ACTOR_BY_ID[id]
    if (node && actor) registry.push({ id, node, actor, rig })
  }, [registry, id, rig])
  return { ref, rig }
}

function useTitleIdleRef(id) {
  return useTitleIdle(id).ref
}

// 등록된 래퍼 전부에 한 프레임을 적용한다. still이면 항등(정지 포즈)으로 되돌린다. 프레임당 할당 없음.
export function applyTitleIdleFrame(entries, elapsedTime, still, out) {
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i]
    if (still) resetTitleIdleOffsets(out)
    else computeTitleIdleOffsets(entry.actor, elapsedTime, out)
    applyTitleIdleOffsets(entry.node, out)
    if (entry.rig) {
      if (still) resetTitleIdleRig(entry.rig)
      else computeTitleIdleRig(entry.actor, elapsedTime, entry.rig)
    }
  }
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => (
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION_QUERY).matches
  ))
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
    const media = window.matchMedia(REDUCED_MOTION_QUERY)
    const onChange = () => setReduced(media.matches)
    media.addEventListener?.('change', onChange)
    return () => media.removeEventListener?.('change', onChange)
  }, [])
  return reduced
}

// 숨겨진 탭에서는 브라우저가 requestAnimationFrame을 멈추므로 R3F 루프와 함께 이 동작도 멈춘다.
function TitleIdleDriver({ registry, reducedEffects }) {
  const out = useMemo(createTitleIdleOffsets, [])
  const prefersReducedMotion = usePrefersReducedMotion()
  const still = reducedEffects || prefersReducedMotion
  const settledRef = useRef(false)
  useFrame((state) => {
    if (still) {
      if (settledRef.current) return
      applyTitleIdleFrame(registry, 0, true, out)
      settledRef.current = true
      return
    }
    settledRef.current = false
    applyTitleIdleFrame(registry, state.clock.elapsedTime, false, out)
  })
  return null
}

function TitleCameraRig() {
  const { camera } = useThree()
  useFrame(() => {
    camera.lookAt(0.1, 0.48, -1.35)
  })
  return null
}

function faceTitleTargetYaw(position) {
  return Math.atan2(TITLE_CHASE_TARGET[0] - position[0], TITLE_CHASE_TARGET[1] - position[2])
}

export function applyTitlePlayerRunFrame(node, elapsedTime, reducedEffects = false) {
  if (!node) return
  if (reducedEffects) {
    node.position.set(...TITLE_PLAYER_RUN_BASE_POSITION)
    node.rotation.set(...TITLE_PLAYER_RUN_BASE_ROTATION)
    return
  }

  const stride = elapsedTime * TITLE_PLAYER_RUN_SPEED
  const hop = Math.abs(Math.sin(stride))
  const lean = Math.sin(stride)
  node.position.x = TITLE_PLAYER_RUN_BASE_POSITION[0] + Math.sin(stride * 0.55) * TITLE_PLAYER_RUN_SWAY_X
  node.position.y = TITLE_PLAYER_RUN_BASE_POSITION[1] + hop * TITLE_PLAYER_RUN_BOUNCE_Y
  node.position.z = TITLE_PLAYER_RUN_BASE_POSITION[2] + Math.cos(stride * 0.55) * 0.025
  node.rotation.x = TITLE_PLAYER_RUN_BASE_ROTATION[0] - hop * 0.035
  node.rotation.y = TITLE_PLAYER_RUN_BASE_ROTATION[1] + lean * 0.035
  node.rotation.z = TITLE_PLAYER_RUN_BASE_ROTATION[2] + lean * 0.07
}

function TitlePlayer({ reducedEffects, outfit = 'default' }) {
  const runnerRef = useRef(null)
  const meshGroup = useRef(null)
  const movingRef = useRef(!reducedEffects)
  const { ref: idleRef, rig: idleRig } = useTitleIdle('player')

  // STUDIO_OUTER_MOTION_ONLY — 이 useFrame은 StudioTunedGroup의 바깥 그룹만 움직인다.
  // 스튜디오 파츠는 건드리지 않으므로 튜닝을 덮어쓰지 않고 부모 변형으로 곱해질 뿐이다.
  useFrame((state) => {
    movingRef.current = !reducedEffects
    applyTitlePlayerRunFrame(runnerRef.current, state.clock.elapsedTime, reducedEffects)
  })

  return (
    <group ref={runnerRef} position={TITLE_PLAYER_RUN_BASE_POSITION} rotation={TITLE_PLAYER_RUN_BASE_ROTATION} scale={2}>
      <group ref={idleRef}>
        <PlayerMesh groupRef={meshGroup} movingRef={movingRef} outfit={outfit} idleRig={idleRig} />
      </group>
    </group>
  )
}

function TitleCompanions() {
  const chibikoAttackPhaseRef = useRef(0)
  const duckRef = useRef()
  const duckIdleRef = useTitleIdleRef('duck')
  const chibikoIdleRef = useTitleIdleRef('chibiko')

  // STUDIO_OUTER_MOTION_ONLY — 오리요강의 타이틀 바깥 그룹에만 아주 약한 호흡 스케일을 적용한다.
  useFrame(({ clock }) => {
    if (!duckRef.current) return
    const breath = Math.sin(clock.elapsedTime * 1.7) * 0.014
    duckRef.current.scale.set(1.05, 1.05 * (1 + breath), 1.05)
  })

  return (
    <>
      <group ref={duckRef} position={[-0.04, 0.2, 0.92]} rotation={[0, 0.28, -0.03]} scale={1.05}>
        <group ref={duckIdleRef}>
          <CompassBladeModel />
        </group>
      </group>
      <group position={[1.22, 0.27, 0.5]} rotation={[0, -0.38, 0.02]} scale={0.42}>
        <group ref={chibikoIdleRef}>
          <ChibikoModel attackPhaseRef={chibikoAttackPhaseRef} />
        </group>
      </group>
    </>
  )
}

function TitleFarBackgroundStory({ reducedEffects }) {
  const zomlonbiskRef = useRef()

  // STUDIO_OUTER_MOTION_ONLY — 이 useFrame은 StudioTunedGroup의 바깥 그룹만 움직인다.
  // 스튜디오 파츠는 건드리지 않으므로 튜닝을 덮어쓰지 않고 부모 변형으로 곱해질 뿐이다.
  useFrame(({ clock }) => {
    if (!zomlonbiskRef.current) return
    if (reducedEffects) {
      zomlonbiskRef.current.position.y = 0.68
      zomlonbiskRef.current.rotation.y = -0.28
      zomlonbiskRef.current.rotation.z = 0
      return
    }

    const t = clock.elapsedTime
    const s = Math.sin(t * 3.2)
    zomlonbiskRef.current.position.y = 0.68 + Math.abs(s) * 0.05
    zomlonbiskRef.current.rotation.y = -0.28 + s * 0.5
    zomlonbiskRef.current.rotation.z = Math.sin(t * 6.4) * 0.09
  })

  return (
    <>
      <group position={[-2.35, 1.12, clampTitleBackgroundZ(-7.0)]} rotation={[0.08, -0.42, -1.2]} scale={1.24}>
        <StarlinkSatelliteModel studioItemId="title-crashed-starlink" />
      </group>
      <group ref={zomlonbiskRef} position={[1.86, 0.68, clampTitleBackgroundZ(-8.0)]} rotation={[0, -0.28, 0]} scale={1.16}>
        <ZomlonbiskModel running={false} />
      </group>
    </>
  )
}

function TitleZombie({ idleId, position, delay = 0, scale = 1, type = 'E01' }) {
  const ref = useRef()
  const { ref: idleRef, rig: idleRig } = useTitleIdle(idleId)
  const yaw = faceTitleTargetYaw(position)
  const liftedPosition = [position[0], position[1] + TITLE_ZOMBIE_GROUND_LIFT_Y, position[2]]
  // STUDIO_OUTER_MOTION_ONLY — 이 useFrame은 StudioTunedGroup의 바깥 그룹만 움직인다.
  // 스튜디오 파츠는 건드리지 않으므로 튜닝을 덮어쓰지 않고 부모 변형으로 곱해질 뿐이다.
  useFrame((state) => {
    if (!ref.current) return
    const t = state.clock.elapsedTime + delay
    ref.current.position.x = position[0] + Math.sin(t * 1.2) * 0.07
    ref.current.position.y = liftedPosition[1] + Math.sin(t * 2.1) * 0.035
    ref.current.rotation.x = 0.14 + Math.sin(t * 1.8) * 0.04
    ref.current.rotation.y = yaw + Math.sin(t * 1.15) * 0.025
    ref.current.rotation.z = Math.sin(t * 1.5) * 0.055
  })

  return (
    <group ref={ref} position={liftedPosition} rotation={[0.14, yaw, 0]} scale={scale}>
      <group ref={idleRef}>
        <ZombieMesh type={type} animPhase="charge" idleRig={idleRig} />
      </group>
    </group>
  )
}

function TitleMatildaPursuer({ position, delay = 0, scale = 1 }) {
  const ref = useRef()
  const idleRef = useTitleIdleRef('matilda')
  const yaw = faceTitleTargetYaw(position)
  const liftedPosition = [position[0], position[1] + TITLE_ZOMBIE_GROUND_LIFT_Y, position[2]]
  // STUDIO_OUTER_MOTION_ONLY — 이 useFrame은 StudioTunedGroup의 바깥 그룹만 움직인다.
  // 스튜디오 파츠는 건드리지 않으므로 튜닝을 덮어쓰지 않고 부모 변형으로 곱해질 뿐이다.
  useFrame((state) => {
    if (!ref.current) return
    const t = state.clock.elapsedTime + delay
    ref.current.position.x = position[0] + Math.sin(t * 1.05) * 0.05
    ref.current.position.y = liftedPosition[1] + Math.sin(t * 1.9) * 0.035
    ref.current.rotation.y = yaw + Math.sin(t * 1.1) * 0.018
    ref.current.rotation.z = Math.sin(t * 1.35) * 0.045
  })

  return (
    <group ref={ref} position={liftedPosition} rotation={[0, yaw, 0]} scale={scale}>
      <group ref={idleRef}>
        <MatildaMesh />
      </group>
    </group>
  )
}

function TitleBossZombie({ type = 'B01', position, scale = 1.25, delay = 0 }) {
  const ref = useRef()
  const { ref: idleRef, rig: idleRig } = useTitleIdle('boss' + type)
  const yaw = faceTitleTargetYaw(position)
  const liftedPosition = [position[0], position[1] + TITLE_ZOMBIE_GROUND_LIFT_Y, position[2]]
  // STUDIO_OUTER_MOTION_ONLY — 이 useFrame은 StudioTunedGroup의 바깥 그룹만 움직인다.
  // 스튜디오 파츠는 건드리지 않으므로 튜닝을 덮어쓰지 않고 부모 변형으로 곱해질 뿐이다.
  useFrame((state) => {
    if (!ref.current) return
    const t = state.clock.elapsedTime + delay
    ref.current.position.x = position[0] + Math.sin(t * 0.7) * 0.08
    ref.current.rotation.y = yaw + Math.sin(t * 0.95) * 0.018
    ref.current.rotation.z = Math.sin(t * 0.9) * 0.035
  })

  return (
    <group ref={ref} position={liftedPosition} rotation={[0, yaw, 0]} scale={scale}>
      <group ref={idleRef}>
        {type === 'B03'
          ? <ZombieMesh type={type} animPhase="charge" titleRunPose idleRig={idleRig} />
          : <ZombieMesh type={type} animPhase="charge" idleRig={idleRig} />}
      </group>
    </group>
  )
}

// 춤추는 도지 위치에 래퍼를 두어 갸웃 동작의 회전 중심이 도지 발밑이 되게 한다. 도지 자체 춤은 그대로다.
function TitleIdleDoge({ idleId, position, ...dogeProps }) {
  const { ref: idleRef, rig: idleRig } = useTitleIdle(idleId)
  return (
    <group position={position}>
      <group ref={idleRef}>
        <DancingDoge position={[0, 0, 0]} {...dogeProps} idleRig={idleRig} />
      </group>
    </group>
  )
}

// 2026-11-15 Terry: "이미 만든 프랍, 에셋들 절대 지우지 마. 무료 에셋과 혼용해라."
// 우리 책상 2·의자 2는 원래 자리·회전·크기·변형 그대로 두고, KayKit 의자 1·책상 1을 빈 바닥에 덧붙인다.
export const TITLE_KAYKIT_EXTRA_PROPS = Object.freeze([
  // 왼쪽: 우리 엎어진 책상(-2.78, 0.95) 뒤, E03Far(-2.45, -1.38)와 우리 의자(-1.72, 0.12) 사이 빈 자리.
  Object.freeze({ kind: 'classroomChair', variant: 'tilted', position: [-2.95, 0.02, -0.4], rotation: [0, 0.6, 0], scale: 0.8 }),
  // 오른쪽 뒤: 우리 버려진 책상(2.62, -1.08) 뒤, E02Far(1.52, -1.9)·B03(0.3, -3.3)과 떨어진 빈 자리.
  Object.freeze({ kind: 'classroomDesk', variant: 'abandoned', position: [2.4, 0.05, -2.9], rotation: [0, -0.5, 0], scale: 0.72 }),
])

function TitleClassroomProps() {
  const ref = useRef()
  // STUDIO_OUTER_MOTION_ONLY — 이 useFrame은 StudioTunedGroup의 바깥 그룹만 움직인다.
  // 스튜디오 파츠는 건드리지 않으므로 튜닝을 덮어쓰지 않고 부모 변형으로 곱해질 뿐이다.
  useFrame((state) => {
    if (!ref.current) return
    ref.current.rotation.y = -0.06 + Math.sin(state.clock.elapsedTime * 0.9) * 0.015
  })

  return (
    <group ref={ref}>
      <group position={[-2.78, 0.02, 0.95]} rotation={[0, 0.42, -0.06]} scale={0.72}>
        <ClassroomDesk variant="overturned" />
      </group>
      <group position={[2.42, 0.02, 0.48]} rotation={[0, -0.36, 0.04]} scale={1.02}>
        <ClassroomChair variant="tilted" />
      </group>
      <group position={[-1.72, 0.02, 0.12]} rotation={[0, 0.9, 0]} scale={0.84}>
        <ClassroomChair variant="overturned" />
      </group>
      <group position={[2.62, 0.05, -1.08]} rotation={[0, -0.78, 0]} scale={0.84}>
        <ClassroomDesk variant="abandoned" />
      </group>
      {TITLE_KAYKIT_EXTRA_PROPS.map(({ kind, variant, position, rotation, scale }) => (
        <group key={`title-kaykit-${kind}`} position={position} rotation={rotation} scale={scale}>
          <KaykitPropModel kind={kind} variant={variant} />
        </group>
      ))}
      {TITLE_STANDING_STUDENTS.map(({ position, rotationY }, index) => (
        <group
          key={`title-standing-student-${index}`}
          position={position}
          rotation={[0, rotationY, 0]}
          scale={0.4}
        >
          <group rotation={[-Math.PI / 2, 0, 0]}>
            <UnconsciousStudent variant="faceUp" />
          </group>
        </group>
      ))}
    </group>
  )
}

function SpeedStreak({ position, scale, delay = 0 }) {
  const ref = useRef()
  const mat = useMemo(() => new THREE.MeshBasicMaterial({
    color: 0xfff3ba,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  }), [])
  useFrame((state) => {
    if (!ref.current) return
    const t = state.clock.elapsedTime + delay
    ref.current.material.opacity = 0.12 + Math.sin(t * 4.5) * 0.07
    ref.current.position.z = position[2] + Math.sin(t * 2.2) * 0.08
  })

  return (
    <mesh ref={ref} position={position} rotation={[-Math.PI / 2, 0, 0]} material={mat} renderOrder={2}>
      <planeGeometry args={scale} />
    </mesh>
  )
}

function ExitGlow() {
  const ref = useRef()
  const poolRef = useRef()
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: 0xfff3ba, transparent: true, opacity: 0.5, depthWrite: false }), [])
  const poolMat = useMemo(() => new THREE.MeshBasicMaterial({ color: 0xffe6a8, transparent: true, opacity: 0.22, depthWrite: false }), [])
  useFrame((state) => {
    const pulse = Math.sin(state.clock.elapsedTime * 1.6)
    if (ref.current) ref.current.material.opacity = 0.46 + pulse * 0.1
    if (poolRef.current) poolRef.current.material.opacity = 0.2 + pulse * 0.06
  })

  return (
    <group>
      <mesh ref={ref} position={[0, 1.35, -4.35]} material={mat}>
        <boxGeometry args={[1.475, 1.15, 0.08]} />
      </mesh>
      <mesh ref={poolRef} position={[0, 0.015, -3.4]} rotation={[-Math.PI / 2, 0, 0]} material={poolMat} renderOrder={1}>
        <circleGeometry args={[2.6, 36]} />
      </mesh>
    </group>
  )
}

export function inspectTitleSceneObject(event) {
  const inspector = typeof window !== 'undefined'
    ? window.__zombieSchoolScreenInspector
    : null
  if (!inspector?.inspectThree) return

  event.stopPropagation()
  const object = event.object
  const material = Array.isArray(object.material) ? object.material[0] : object.material
  const hierarchy = []
  let current = object
  while (current) {
    hierarchy.push(current.name || current.userData?.studioItemId || current.type)
    current = current.parent
  }

  inspector.inspectThree({
    name: object.name || object.userData?.studioItemId || '',
    objectType: object.type,
    geometryType: object.geometry?.type || '',
    materialType: material?.type || '',
    color: material?.color ? `#${material.color.getHexString()}` : '',
    uuid: object.uuid,
    point: {
      x: event.point.x.toFixed(3),
      y: event.point.y.toFixed(3),
      z: event.point.z.toFixed(3),
    },
    distance: event.distance.toFixed(3),
    hierarchy,
  })
}

export default function TitleScene3D({
  studioGroupRef = null,
  studioTuning = null,
  reducedEffects = false,
}) {
  // 크리스마스 밤 여부는 마운트 때 한 번(타이틀은 화면 전환마다 다시 마운트된다).
  const [christmasNight] = useState(() => isChristmasNightTitle())
  const light = christmasNight ? TITLE_CHRISTMAS_NIGHT : TITLE_DAYLIGHT
  const floorMat = useMemo(() => {
    const mat = createTitlePlayfieldMaterial()
    if (christmasNight) mat.color.multiply(new THREE.Color(TITLE_CHRISTMAS_NIGHT.floorTint))
    return mat
  }, [christmasNight])
  const floorShadowMat = useMemo(() => new THREE.ShadowMaterial({ opacity: TITLE_FLOOR_SHADOW_OPACITY, depthWrite: false }), [])
  useEffect(() => () => {
    floorMat.map?.dispose()
    floorMat.dispose()
    floorShadowMat.dispose()
  }, [floorMat, floorShadowMat])
  const doorMat = useMemo(() => toonMat(0x805947, 0.05), [])
  const studioMode = studioTuning != null
  const idleRegistry = useMemo(() => [], [])
  // 로자리 옷장에서 고른 의상(동복 등)을 게임과 같은 플레이어 모델에 입힌다. 표시 조건이 아니라 색만 고른다.
  // 타이틀은 로자리의 방에서 돌아올 때 다시 마운트되므로 마운트 시점 값이면 충분하다.
  const [playerOutfit] = useState(loadPlayerOutfit)
  const studioTransform = studioMode ? getStudioTransformProps(studioTuning) : getStudioTransformProps()
  const titleSceneRootPosition = getTitleSceneRootPosition(studioTransform)

  const sceneRoot = (
    <group
      ref={studioGroupRef}
      onPointerDown={inspectTitleSceneObject}
      rotation={[studioTransform.rotation[0], -0.09 + studioTransform.rotation[1], studioTransform.rotation[2]]}
      position={titleSceneRootPosition}
      scale={studioTransform.scale}
    >
      <mesh position={TITLE_FLOOR_POSITION} rotation={[-Math.PI / 2, 0, 0]} material={floorMat} renderOrder={-2}>
        <planeGeometry args={TITLE_FLOOR_SIZE} />
      </mesh>
      <mesh receiveShadow position={[TITLE_FLOOR_POSITION[0], TITLE_FLOOR_POSITION[1] + 0.005, TITLE_FLOOR_POSITION[2]]} rotation={[-Math.PI / 2, 0, 0]} material={floorShadowMat} renderOrder={-1}>
        <planeGeometry args={TITLE_FLOOR_SIZE} />
      </mesh>
      <mesh receiveShadow position={[0, 1.3, -4.62]} material={doorMat}>
        <boxGeometry args={[1.7, 1.3, 0.32]} />
      </mesh>

      <ExitGlow />
      <TitleClassroomProps />
      {christmasNight && <TitleChristmasDecor reducedEffects={reducedEffects} />}
      <SpeedStreak position={[-0.98, 0.055, 1.9]} scale={[0.11, 1.8]} delay={0.3} />
      <SpeedStreak position={[0.02, 0.055, 1.3]} scale={[0.09, 2.25]} delay={1.0} />
      <SpeedStreak position={[1.06, 0.055, 0.98]} scale={[0.1, 1.75]} delay={1.7} />

      <TitleCharacterOutlineGroup>
        <TitleFarBackgroundStory reducedEffects={reducedEffects} />
        <TitleBossZombie type="B02" position={[-1.56, 0.18, -2.23]} scale={0.93} delay={0.9} />
        <TitleBossZombie type="B03" position={[0.3, 0.4, -3.3]} scale={1.344} delay={1.35} />
        <TitleBossZombie type="B01" position={[-0.35, 0.34, -1.01]} scale={1.02} />
        <TitleZombie idleId="zombieE03Far" position={[-2.45, 0.22, -1.38]} delay={0.4} scale={0.58} type="E03" />
        <TitleZombie idleId="zombieE02Far" position={[1.52, 0.2, -1.9]} delay={1.6} scale={0.52} type="E02" />
        <TitleZombie idleId="zombieE01" position={[-1.5, 0.22, -0.83]} delay={0.2} scale={0.7} type="E01" />
        <TitleZombie idleId="zombieE02" position={[1.4, 0.2, -1.12]} delay={1.0} scale={0.62} type="E02" />
        <TitleZombie idleId="zombieE03" position={[-0.5, 0.18, -1.9]} delay={2.1} scale={0.52} type="E03" />
        <TitleMatildaPursuer position={[1.04, 0.36, -1.89]} delay={1.8} scale={1.44} />
        <TitleIdleDoge idleId="dogeTwist" position={[-0.9, 0.0, 0.88]} dance="twist" delay={0} scale={0.92} yaw={0.42} paused={reducedEffects} />
        <TitleIdleDoge idleId="dogeDisco" position={[1.74, 0.0, 1.18]} dance="disco" delay={1.15} scale={0.92} yaw={-0.5} paused={reducedEffects} />
        <TitleCompanions />
      </TitleCharacterOutlineGroup>
      {/* 감염 안 된 사람 구경꾼(Kenney Mini 원래 색). 목록이 비어 있으면 null — 지금은 구조만 있다(lib/miniHumanRoster.js). */}
      <MiniHumanLayer placements={getMiniHumanPlacements('title')} stencilRef={TITLE_CHARACTER_STENCIL_REF} />
    </group>
  )

  return (
    <TitleIdleContext.Provider value={idleRegistry}>
      <TitleCameraRig />
      <TitleIdleDriver registry={idleRegistry} reducedEffects={reducedEffects} />
      {/* 맑은 방과후 낮: 안개 없음, 하늘색 반구광 + 왼쪽 위 따뜻한 햇빛(그림자 1장 그대로) + 약한 뒤쪽 보조광.
          크리스마스 밤(기간 한정): 같은 광원 4개를 TITLE_CHRISTMAS_NIGHT 값으로 — 달빛 키 + 등불색 보조광. */}
      <hemisphereLight args={[light.skyColor, light.groundColor, light.hemisphereIntensity]} />
      <directionalLight position={light.sunPosition ?? [-5, 10, 6]} intensity={light.sunIntensity} color={light.sunColor} castShadow />
      <directionalLight position={[2, 4, -5]} intensity={light.backFillIntensity} color={light.backFillColor} />
      <pointLight position={[0, 1.1, -3.7]} intensity={light.exitLightIntensity ?? 3} color={0xffdf9a} distance={8} decay={2} />

      <group position={[TITLE_CAST_SHIFT_X, 0, 0]}>
      {studioMode ? (
        <>
          <StudioTuningPreviewProvider>
            {sceneRoot}
          </StudioTuningPreviewProvider>
          <group rotation={[0, -0.09, 0]} position={[0, -1.15, 0]}>
            <StudioTuningRuntimeProvider>
              <TitlePlayer reducedEffects={reducedEffects} />
            </StudioTuningRuntimeProvider>
          </group>
        </>
      ) : (
        <StudioTuningSnapshotProvider datasets={FROZEN_STUDIO_SNAPSHOT.datasets}>
          <StudioTunedGroup itemId="title-scene">
            {sceneRoot}
          </StudioTunedGroup>
          <group rotation={[0, -0.09, 0]} position={[0, -1.15, 0]}>
            <TitlePlayer reducedEffects={reducedEffects} outfit={playerOutfit} />
          </group>
        </StudioTuningSnapshotProvider>
      )}
      </group>
      {/* 세팅값은 동결 스냅샷(src/title/studioSnapshot.json)에서 온다 — Firebase 대기 없이 항상 렌더. */}
    </TitleIdleContext.Provider>
  )
}
