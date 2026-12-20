import { Suspense, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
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
import PlayerV9Model from './PlayerV9Model.jsx'
import NikuoBike, { nikuoBikeLean, sampleNikuoBikeTailTrail } from './NikuoBike.jsx'
import SlteraCar, { SLTERA_GLOW_PARTS } from './SlteraCar.jsx'
import {
  NIKUO_BIKE_FLIP_PIVOT_Y, NIKUO_BIKE_SIZE_SCALE, SLTERA_JUMP_AIR_SEC, SLTERA_JUMP_HEIGHT, SLTERA_LANDING_SQUASH, SLTERA_ROLL_PIVOT_Y,
  SLTERA_SIZE_SCALE, SLTERA_VEHICLE, getSlteraJumpHeight, getSlteraJumpRoll, getSlteraJumpSpinInto, getSlteraLandingSquash,
} from '../lib/slteraEvent.js'
import SlteraTailTrail from './SlteraTailTrail.jsx'
import { loadTitleBossLineup, subscribeTitleBossLineup, TITLE_BOSS_LINEUP_MAX } from '../lib/titleBossLineup.js'
import { readTitleQaOverrides } from '../lib/titleQaOverrides.js'
import { useAuthStore } from '../store/useAuthStore.js'
import MiniHumanLayer from './MiniHumanLayer.jsx'
import { getMiniHumanPlacements } from '../lib/miniHumanRoster.js'
import { FROZEN_STUDIO_SNAPSHOT } from '../title/frozenStudio.js'
import { runWithTitleIdleRig } from '../lib/titleIdleRig.js'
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
// 2026-12-07 Terry: 정밀 로자리의 가장 좋은 점은 걸음마다 몸이 오르내리는 것 — 타이틀 깡충이 그것을 덮거나 엇박으로 싸우면 안 된다.
// 예전 깡충은 8.4 rad/s(모델 걸음은 8.0)라 약 7.9초마다 같은 박자(두 배로 겹침)와 엇박(모델이 내려갈 때 깡충은 올라감)을
// 오갔다. 이제 깡충을 모델 걸음과 같은 시계(performance.now)·같은 박자(8.0)로 묶어 늘 걸음과 함께 오르내리게 하고,
// 높이는 0.13 → 0.07로 줄여 모델 자체 걸음(다리 흔들기·머리 오르내림)이 묻히지 않게 한다.
export const TITLE_PLAYER_RUN_BOUNCE_Y = 0.07
export const TITLE_PLAYER_RUN_SWAY_X = 0.035
export const TITLE_PLAYER_RUN_SPEED = 8.0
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
      // 타이틀 캐릭터 헐은 예전 그리기 상태 그대로(깊이 안 씀, 일반 블렌딩, 불투명 목록 안 정렬 순서) — 공용 헐의 새 상태
      // (lib/toon.js 규칙 3.9)를 복제해 와도 타이틀 그림은 바뀌지 않는다.
      material.depthWrite = false
      material.blending = THREE.NormalBlending
      material.userData.outlineHull = false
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
    // 2026-12-07 Terry: 배경 보스 = 이 플레이어가 만난 보스(최근 순, 최대 5). 기록이 없으면 오늘의 세 보스 그대로.
    bossZombies: 3,
    bossZombiesMax: 5,
    matildaPursuers: 1,
    dancingDoges: 2,
    // 2026-12-07 Terry: "뒤에서 니쿠오가 오토바이를 타고 휙휙 지나가게"
    nikuoPassBy: 1,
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

// 2026-12-08 Terry: "로자리는 표준으로 가고" — 타이틀 로자리는 게임의 표준 외형과 같은 PlayerV9Model이다.
// 단순 모델(PlayerMesh)은 GLB를 못 읽었을 때만 그린다(숨기지 않는다).
// 예전 타이틀 로자리(PlayerMesh)와 화면 키·발 위치를 같게 맞추는 모델 바깥 맞춤(정지 자세, 외곽선 헐 제외 측정):
// PlayerMesh y −0.3237..0.4945(키 0.8182). 표준 v9는 게임 크기(×0.9)에서 −0.3262..0.4836으로 쟀고, 타이틀은 비게임 크기(×1)라
// 바닥 −0.32 기준으로 ÷0.9 한 −0.3269..0.5729(키 0.8998)이다. scale = 0.8182 / 0.8998, lift = −0.3237 − scale × (−0.3269).
// 바깥 연출 계층이라 Studio 값은 그대로 곱해질 뿐이다.
export const TITLE_PLAYER_FIT = Object.freeze({ scale: 0.9093, lift: -0.0264 })
const TITLE_V9_HEAD_NODE = 'grp_head'

// 타이틀 대기 동작의 머리 갸웃을 표준 모델 머리(grp_head)에 덧얹는다 — 모델 파일은 건드리지 않고 타이틀 쪽에서만.
// lib/titleIdleRig.js의 되돌리기 → 다시 얹기 규칙을 그대로 쓴다(그 사이 모델·Studio가 값을 새로 썼으면 되돌리지 않는다).
// 표준 모델의 걷기 프레임은 grp_head의 position.y(걸음 오르내림)만 쓰고 rotation.z는 쓰지 않으므로 서로 겹치지 않는다.
// 눈 깜빡임 채널은 표준 모델에 눈 파츠가 없어(얼굴 텍스처) 건너뛴다. 프레임당 할당 없음.
const noTitleStep = () => {}
function useTitleV9HeadTilt(idleRig, meshGroup, outfit) {
  const parts = useMemo(() => ({ head: null }), [])
  useEffect(() => {
    parts.head = null // 옷이 바뀌면 모델이 새로 복제된다 — 머리를 다시 찾는다.
  }, [parts, outfit])
  useFrame((state, delta) => {
    if (!idleRig) return
    if (!parts.head) parts.head = meshGroup.current?.getObjectByName?.(TITLE_V9_HEAD_NODE) ?? null
    if (!parts.head) return
    runWithTitleIdleRig(idleRig, parts, noTitleStep, state, delta)
  })
}

function TitlePlayer({ reducedEffects, outfit = 'default' }) {
  const runnerRef = useRef(null)
  const meshGroup = useRef(null)
  const movingRef = useRef(!reducedEffects)
  const { ref: idleRef, rig: idleRig } = useTitleIdle('player')
  const [modelFailed, setModelFailed] = useState(false)
  useTitleV9HeadTilt(modelFailed ? null : idleRig, meshGroup, outfit)

  // STUDIO_OUTER_MOTION_ONLY — 이 useFrame은 StudioTunedGroup의 바깥 그룹만 움직인다.
  // 스튜디오 파츠는 건드리지 않으므로 튜닝을 덮어쓰지 않고 부모 변형으로 곱해질 뿐이다.
  // 깡충 시계는 모델 걸음과 같은 performance.now()라 걸음과 박자가 어긋나지 않는다.
  useFrame(() => {
    movingRef.current = !reducedEffects
    applyTitlePlayerRunFrame(runnerRef.current, performance.now() * 0.001, reducedEffects)
  })

  // GLB를 읽는 동안 이 로자리 자리만 비고(타이틀 나머지는 그대로), 읽기에 실패하면 단순 모델로 그린다(숨기지 않는다).
  return (
    <group ref={runnerRef} position={TITLE_PLAYER_RUN_BASE_POSITION} rotation={TITLE_PLAYER_RUN_BASE_ROTATION} scale={2}>
      <group ref={idleRef}>
        <ErrorBoundary fallback={<TitlePlayerFallback onShow={setModelFailed} movingRef={movingRef} outfit={outfit} idleRig={idleRig} meshGroup={meshGroup} />}>
          <Suspense fallback={null}>
            <group position={[0, TITLE_PLAYER_FIT.lift, 0]} scale={TITLE_PLAYER_FIT.scale}>
              <PlayerV9Model groupRef={meshGroup} movingRef={movingRef} outfit={outfit} />
            </group>
          </Suspense>
        </ErrorBoundary>
      </group>
    </group>
  )
}

// GLB 실패 때의 단순 모델. 머리 갸웃은 PlayerMesh 자신의 idleRig 경로로 받는다(표준용 덧얹기는 끈다).
function TitlePlayerFallback({ onShow, movingRef, outfit, idleRig, meshGroup }) {
  useEffect(() => { onShow(true) }, [onShow])
  return <PlayerMesh groupRef={meshGroup} movingRef={movingRef} outfit={outfit} idleRig={idleRig} />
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
        <ZombieMesh type={type} animPhase="charge" idleRig={idleRig} calmFace />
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

function TitleBossZombie({ type = 'B01', position, scale = 1.25, delay = 0, idleId = 'boss' + type }) {
  const ref = useRef()
  const { ref: idleRef, rig: idleRig } = useTitleIdle(idleId)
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
          ? <ZombieMesh type={type} animPhase="charge" titleRunPose idleRig={idleRig} calmFace />
          : <ZombieMesh type={type} animPhase="charge" idleRig={idleRig} calmFace />}
      </group>
    </group>
  )
}

// ── 배경 보스 진열(2026-12-07 Terry: "배경의 보스들도 유저가 마주친 보스가 진열되도록", "5마리를 넘어가면 가장 최근 만난 보스 5마리") ──
// 자리 5개. 앞의 셋은 오늘의 B01·B03·B02 자리 그대로(대기 동작 배우도 자리에 붙어 있다), 뒤의 둘은 출연진 사이 빈 바닥.
// 가장 최근에 만난 보스가 1번(가장 잘 보이는 앞 가운데) 자리에 선다.
export const TITLE_BOSS_SLOTS = Object.freeze([
  Object.freeze({ x: -0.35, z: -1.01, delay: 0, idleId: 'bossB01' }), // 1: 앞 가운데(오늘 B01)
  Object.freeze({ x: 0.3, z: -3.3, delay: 1.35, idleId: 'bossB03' }), // 2: 출구 앞 가운데(오늘 B03)
  Object.freeze({ x: -1.56, z: -2.23, delay: 0.9, idleId: 'bossB02' }), // 3: 왼쪽(오늘 B02)
  Object.freeze({ x: 1.35, z: -4.2, delay: 0.55, idleId: 'bossSlot4' }), // 4: 오른쪽 뒤 — 마틸다 머리 위로 보이는 자리, 출구 문 오른쪽·눈사람 왼쪽
  Object.freeze({ x: -1.05, z: -3.65, delay: 1.75, idleId: 'bossSlot5' }), // 5: 왼쪽 뒤 — B02 자리와 트리 사이
])
// 그리는 순서: 오늘 JSX 순서(B02 → B03 → B01)를 지켜 기본 세 보스가 지금과 똑같이 그려지게 한다.
const TITLE_BOSS_RENDER_ORDER = Object.freeze([2, 1, 0, 3, 4])

// 타이틀이 그릴 수 있는 보스(각자 ZombieMesh 보스 분기·절차 얼굴·charge 자세 확인)와 타이틀 크기·바닥 높이.
// B01·B02·B03은 오늘 값 그대로다. 나머지는 실측 높이(scale 1: B04 2.62 모자 포함, B10 2.04, B05 1.85, B11 1.83, B01 1.93)로
// 서로 어울리게 맞추고, 발이 오늘 보스들과 같은 바닥선에 오도록 y를 정했다. B12(Stage 8)는 아직 초안 스테이지라 뺀다.
export const TITLE_BOSS_LOOKS = Object.freeze({
  B01: Object.freeze({ scale: 1.02, y: 0.34 }),
  B02: Object.freeze({ scale: 0.93, y: 0.18 }),
  B03: Object.freeze({ scale: 1.344, y: 0.4 }),
  B04: Object.freeze({ scale: 0.86, y: 0.435 }),
  B10: Object.freeze({ scale: 1.0, y: 0.475 }),
  B05: Object.freeze({ scale: 1.05, y: 0.338 }),
  B11: Object.freeze({ scale: 1.05, y: 0.41 }),
})
export const TITLE_DISPLAYABLE_BOSSES = Object.freeze(Object.keys(TITLE_BOSS_LOOKS))
// 기록이 없는 플레이어: 오늘의 세 보스(최근 순서로 읽으면 B01 → B03 → B02)가 오늘 자리 그대로.
export const TITLE_DEFAULT_BOSS_LINEUP = Object.freeze(['B01', 'B03', 'B02'])

// 순수 함수: 보스 id 목록(최근 순) → 그릴 보스들(그리기 순서). 빈 목록이면 오늘의 세 보스.
export function resolveTitleBossCast(lineup) {
  const ids = (Array.isArray(lineup) ? lineup : [])
    .filter((id, i, all) => TITLE_BOSS_LOOKS[id] && all.indexOf(id) === i)
    .slice(0, TITLE_BOSS_SLOTS.length)
  const bosses = ids.length > 0 ? ids : TITLE_DEFAULT_BOSS_LINEUP
  const cast = []
  for (const slotIndex of TITLE_BOSS_RENDER_ORDER) {
    const type = bosses[slotIndex]
    if (!type) continue
    const slot = TITLE_BOSS_SLOTS[slotIndex]
    const look = TITLE_BOSS_LOOKS[type]
    cast.push({ key: `title-boss-${slotIndex}-${type}`, type, position: [slot.x, look.y, slot.z], scale: look.scale, delay: slot.delay, idleId: slot.idleId })
  }
  return cast
}

function sameBossLineup(a, b) {
  return a.length === b.length && a.every((id, i) => id === b[i])
}

// 계정 기록에서 보스 진열을 읽는다(읽기 전용). 어떤 이유로든 읽기가 실패하면 오늘의 세 보스를 그린다 — 숨기지 않는다.
function readTitleBossLineup() {
  try {
    const result = loadTitleBossLineup({ displayable: TITLE_DISPLAYABLE_BOSSES })
    return !result || result.isDefault ? [] : (result.bosses ?? []).slice(0, TITLE_BOSS_LINEUP_MAX)
  } catch {
    return []
  }
}

// enabled=false(Studio 미리보기) → 늘 오늘의 세 보스. qaBosses(DEV) → 그 목록 고정.
function useTitleBossLineup(enabled, qaBosses) {
  const [lineup, setLineup] = useState(() => (qaBosses ?? (enabled ? readTitleBossLineup() : [])))
  useEffect(() => {
    if (!enabled || qaBosses) return undefined
    const refresh = () => setLineup((prev) => {
      const next = readTitleBossLineup()
      return sameBossLineup(prev, next) ? prev : next
    })
    refresh()
    let unsubscribe = null
    try { unsubscribe = subscribeTitleBossLineup(refresh) } catch { unsubscribe = null }
    return () => { if (typeof unsubscribe === 'function') unsubscribe() }
  }, [enabled, qaBosses])
  return lineup
}

// ── 니쿠오 통과(2026-12-07 Terry: "뒤에서 니쿠오가 오토바이를 타고 휙휙 지나가게") ───────────────────────
// 11-28의 니쿠오+CBR 바이크(NikuoBike — 바이크·니쿠오 외곽선 그대로)를 그대로 쓴다. 뒷자리 로자리 없음, 말풍선·글자·소리 없음.
// 출연진 뒤(출구 문 z −4.62보다 뒤, 서 있는 학생·위성·좀론비스크보다 앞) 한 줄을 가로지르고, 쉬었다가 반대 방향으로 다시 온다.
// 살짝 S자로 흔들며 달려 그때마다 코너 기울기(nikuoBikeLean)가 생긴다. 꼬리등 잔상(SlteraTailTrail)은 외곽선이 없는 효과다.
// 2026-12-11 Terry: "지나가는 속도 절반으로 줄이고 게임 내에서처럼 공중 1회전 시켜", "오토바이와 슬테라를 번갈아 가면서 등장".
//   - 속도 절반: 한 번 지나가는 시간 2.0 → 4.0초. 통과 사이 쉬는 시간(2.4초)은 그대로 → 주기 4.4 → 6.4초.
//   - 탈것: 짝수 번째 통과(첫 통과 포함) = 바이크, 홀수 번째 = 슬테라(게임과 같은 SlteraCar, 운전석 니쿠오). 방향은 예전처럼 번갈아
//     (바이크는 왼→오, 슬테라는 오→왼).
//   - 점프: 게임 질주의 등장 점프를 그대로 쓴다(lib/slteraEvent.js) — 체공 SLTERA_JUMP_AIR_SEC, 포물선 getSlteraJumpHeight,
//     smoothstep 1회전 getSlteraJumpRoll, 회전축 getSlteraJumpSpinInto(바이크 = 좌우축 정면 1회전, 차 = 진행축 옆 1회전),
//     착지 눌림 getSlteraLandingSquash, 회전축 높이 NIKUO_BIKE_FLIP_PIVOT_Y·SLTERA_ROLL_PIVOT_Y. 체공 중 기울기 0(게임과 같다).
//     통과 한가운데(u 0.5 = 화면 가운데)가 꼭대기다. 높이만 타이틀 값(jumpHeight) — 게임 높이(차 길이 1.25배)를 그대로 쓰면
//     세로 화면에서 로고판 뒤로 숨어 1회전이 안 보인다. 니쿠오는 출연진 뒤라 출연진 얼굴을 가리지 않고, 로고·계정 버튼은
//     캔버스 위 화면 요소라 니쿠오가 가릴 수 없다.
const TITLE_NIKUO_DURATION = 4.0
const TITLE_NIKUO_GAP = 2.4
export const TITLE_NIKUO_PASS = Object.freeze({
  firstDelay: 1.2, // 타이틀이 뜨고 첫 통과까지(초)
  duration: TITLE_NIKUO_DURATION, // 화면 밖에서 화면 밖까지 한 번 지나가는 시간(초) — 12-11 절반 속도
  gap: TITLE_NIKUO_GAP, // 통과 사이 쉬는 시간(초)
  period: TITLE_NIKUO_DURATION + TITLE_NIKUO_GAP, // 한 번 지나가고 다시 올 때까지(초)
  halfSpan: 12, // x −12 → +12(타이틀 장면 단위). 가로 화면에서도 화면 밖에서 시작해 화면 밖으로 나간다
  laneZ: -5.7,
  weaveAmp: 0.12,
  weaveWave: 12,
  scale: 1.3, // 바이크(게임 NIKUO_BIKE_SIZE_SCALE 자리)
  carScale: 1.3 * (SLTERA_SIZE_SCALE / NIKUO_BIKE_SIZE_SCALE), // 슬테라 = 바이크의 1/1.3(게임과 같은 비율)
  jumpHeight: 1.0, // 점프 꼭대기 바닥 높이(타이틀 장면 단위)
})
export const TITLE_NIKUO_VEHICLES = Object.freeze([SLTERA_VEHICLE.BIKE, SLTERA_VEHICLE.CAR])
const TITLE_NIKUO_LEAN_SMOOTH_SEC = 0.12 // 게임 바이크 기울기 거르기와 같은 값
const TITLE_NIKUO_LEAN_REF_DURATION = 2.0 // 코너 기울기를 재는 예전 통과 시간(아래 getTitleNikuoPass 주석)

// 순수 함수: 시각 t(초)의 니쿠오 탈것·위치·방향·기울기·속도·점프를 out에 쓴다(할당 없음). 쉬는 동안 visible=false.
// out은 게임 질주 상태(pass)와 같은 필드(vehicle·jumpRoll·jumpRollSign·elapsedMs·landedMs)를 가져 게임 점프 함수에 그대로 넘긴다.
export function getTitleNikuoPass(t, out) {
  const P = TITLE_NIKUO_PASS
  const local = t - P.firstDelay
  out.visible = false
  out.speed = 0
  out.airborne = false
  out.jumpHeight = 0
  out.jumpRoll = 0
  if (!(local >= 0)) return out
  const cycle = Math.floor(local / P.period)
  const u = (local - cycle * P.period) / P.duration
  out.cycle = cycle
  out.vehicle = TITLE_NIKUO_VEHICLES[cycle % 2]
  if (u >= 1) return out
  const dir = cycle % 2 === 0 ? 1 : -1
  const speed = (2 * P.halfSpan) / P.duration
  const k = (Math.PI * 2) / P.weaveWave
  const x = dir * (-P.halfSpan + 2 * P.halfSpan * u)
  const vx = dir * speed
  const vz = P.weaveAmp * k * Math.cos(k * x) * vx
  out.visible = true
  out.x = x
  out.z = P.laneZ + P.weaveAmp * Math.sin(k * x)
  out.heading = Math.atan2(vx, vz) // 탈것 로컬 +Z(앞)가 진행 방향
  out.speed = Math.hypot(vx, vz)
  out.u = u
  // 등장 점프: 통과 한가운데를 꼭대기로 SLTERA_JUMP_AIR_SEC 동안 뜬다.
  const takeoffSec = P.duration * 0.5 - SLTERA_JUMP_AIR_SEC * 0.5
  const sinceTakeoff = u * P.duration - takeoffSec
  const p = sinceTakeoff / SLTERA_JUMP_AIR_SEC
  out.airborne = p > 0 && p < 1
  out.jumpHeight = (getSlteraJumpHeight(p) / SLTERA_JUMP_HEIGHT) * P.jumpHeight
  out.jumpRoll = getSlteraJumpRoll(p) // 0 → 2π, 착지 뒤 2π = 똑바로
  out.jumpRollSign = Math.floor(cycle / 2) % 2 === 0 ? 1 : -1 // 슬테라 옆 1회전 방향은 통과마다 번갈아
  out.landedMs = 0
  out.elapsedMs = (sinceTakeoff - SLTERA_JUMP_AIR_SEC) * 1000 // 착지 뒤 흐른 시간(음수 = 아직 착지 전)
  // 코너 기울기는 예전(2.0초 통과) 속도로 잰다 — 같은 S자 길에서 속도만 절반이면 기울기가 0.45 → 0.12 rad로 거의 사라져
  // 바이크가 꼿꼿이 서 버린다. 12-11 요청은 속도만 절반이므로 지나가는 모습(기울기)은 예전 그대로 둔다.
  const leanVx = dir * ((2 * P.halfSpan) / TITLE_NIKUO_LEAN_REF_DURATION)
  const leanVz = P.weaveAmp * k * Math.cos(k * x) * leanVx
  const leanAz = -P.weaveAmp * k * k * Math.sin(k * x) * leanVx * leanVx
  out.lean = out.airborne ? 0 : nikuoBikeLean(Math.hypot(leanVx, leanVz), (-leanVx * leanAz) / (leanVx * leanVx + leanVz * leanVz))
  return out
}

// qaTitleNikuoAt(DEV): "몇 번째 통과 + 진행 비율" → 그 순간의 시각.
function titleNikuoTimeAt(at) {
  const cycle = Math.floor(at)
  return TITLE_NIKUO_PASS.firstDelay + cycle * TITLE_NIKUO_PASS.period + (at - cycle) * TITLE_NIKUO_PASS.duration
}

const TITLE_SLTERA_TAIL_BAR = SLTERA_GLOW_PARTS.find((part) => part[0] === 'tailBar')

function TitleNikuoPassBy({ frozenAt = null }) {
  const bikeRef = useRef(null)
  const bikeFlipRef = useRef(null)
  const carRef = useRef(null)
  const carRollRef = useRef(null)
  const trailRef = useRef(null)
  const carTrailRef = useRef(null)
  const speedRef = useRef(0)
  const leanRef = useRef(0)
  const pass = useMemo(() => ({
    visible: false, vehicle: SLTERA_VEHICLE.BIKE, x: 0, z: 0, heading: 0, lean: 0, speed: 0, cycle: 0, u: 0,
    airborne: false, jumpHeight: 0, jumpRoll: 0, jumpRollSign: 1, elapsedMs: -1, landedMs: 0,
  }), [])
  const spin = useMemo(() => ({ x: 0, z: 0 }), [])
  useFrame((state, delta) => {
    const bike = bikeRef.current
    const car = carRef.current
    if (!bike || !car) return
    const frozen = frozenAt != null
    const t = frozen ? titleNikuoTimeAt(frozenAt) : state.clock.elapsedTime
    getTitleNikuoPass(t, pass)
    const isBike = pass.vehicle === SLTERA_VEHICLE.BIKE
    bike.visible = pass.visible && isBike
    car.visible = pass.visible && !isBike
    const squash = getSlteraLandingSquash(pass) * SLTERA_LANDING_SQUASH
    getSlteraJumpSpinInto(pass, spin)
    const P = TITLE_NIKUO_PASS
    if (bike.visible) {
      bike.position.set(pass.x, pass.jumpHeight, pass.z)
      bike.rotation.y = pass.heading
      bike.scale.set(P.scale * (1 + squash * 0.5), P.scale * (1 - squash), P.scale * (1 + squash * 0.5))
      if (bikeFlipRef.current) bikeFlipRef.current.rotation.x = spin.x
      leanRef.current = frozen ? pass.lean : leanRef.current + (pass.lean - leanRef.current) * (1 - Math.exp(-delta / TITLE_NIKUO_LEAN_SMOOTH_SEC))
      speedRef.current = frozen ? 0 : pass.speed / P.scale
    }
    if (car.visible) {
      car.position.set(pass.x, pass.jumpHeight, pass.z)
      car.rotation.y = pass.heading
      car.scale.set(P.carScale * (1 + squash * 0.5), P.carScale * (1 - squash), P.carScale * (1 + squash * 0.5))
      if (carRollRef.current) carRollRef.current.rotation.z = spin.z
    }
    const live = !frozen && pass.visible
    sampleNikuoBikeTailTrail(trailRef.current, pass.x, pass.jumpHeight, pass.z, pass.heading, leanRef.current, P.scale, live && isBike, state.clock.elapsedTime)
    // 슬테라 꼬리 라이트바 잔상(게임 SlteraEvent와 같은 자리: 차 로컬 tailBar 파츠의 월드 위치).
    const carTrail = carTrailRef.current
    if (carTrail) {
      const s = P.carScale
      const back = TITLE_SLTERA_TAIL_BAR[2][2] * s
      carTrail.sample(pass.x + Math.sin(pass.heading) * back, pass.jumpHeight + TITLE_SLTERA_TAIL_BAR[2][1] * s, pass.z + Math.cos(pass.heading) * back, pass.heading, (TITLE_SLTERA_TAIL_BAR[1][0] / 2) * s, live && !isBike, state.clock.elapsedTime)
    }
  })
  return (
    <group name="title-nikuo-pass">
      <group ref={bikeRef} visible={false} scale={TITLE_NIKUO_PASS.scale}>
        <group ref={bikeFlipRef} position={[0, NIKUO_BIKE_FLIP_PIVOT_Y, 0]}>
          <group position={[0, -NIKUO_BIKE_FLIP_PIVOT_Y, 0]}>
            <NikuoBike speedRef={speedRef} leanRef={leanRef} />
          </group>
        </group>
      </group>
      <SlteraTailTrail ref={trailRef} />
      <group ref={carRef} visible={false} scale={TITLE_NIKUO_PASS.carScale}>
        <group ref={carRollRef} position={[0, SLTERA_ROLL_PIVOT_Y, 0]}>
          <group position={[0, -SLTERA_ROLL_PIVOT_Y, 0]}>
            <SlteraCar />
          </group>
        </group>
      </group>
      <SlteraTailTrail ref={carTrailRef} />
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
  // DEV 전용 미리보기 덮어쓰기(?qaTitleBosses·?qaTitleOutfit·?qaTitleNikuoAt). 프로덕션에서는 null.
  const [qa] = useState(() => readTitleQaOverrides({ displayableBosses: TITLE_DISPLAYABLE_BOSSES, maxBosses: TITLE_BOSS_LINEUP_MAX }))
  // 로자리 옷장에서 마지막으로 입은 옷(Terry 12-07 "유저가 마지막으로 착용한 옷이 적용되도록"). 표시 조건이 아니라 옷만 고른다.
  // loadPlayerOutfit은 로그인 직후 계정 진행도가 오기 전에는 기본 교복을 돌려주므로, 계정 진행도가 도착하거나(progressStatus)
  // 로그인·로그아웃(uid)할 때 다시 읽는다. 로자리의 방에서 돌아오면 타이틀이 다시 마운트되어 새로 읽는다. 읽기만 한다.
  const authUid = useAuthStore((state) => state.user?.uid ?? null)
  const progressStatus = useAuthStore((state) => state.progressStatus)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- authUid·progressStatus는 다시 읽을 시점 신호다.
  const playerOutfit = useMemo(() => qa?.outfit ?? loadPlayerOutfit(), [qa, authUid, progressStatus])
  // Studio 미리보기는 계정과 무관하게 오늘의 세 보스로 고정한다.
  const bossLineup = useTitleBossLineup(!studioMode, studioMode ? null : (qa?.bosses ?? null))
  const bossCast = useMemo(() => resolveTitleBossCast(bossLineup), [bossLineup])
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
        {bossCast.map(({ key, type, position, scale, delay, idleId }) => (
          <TitleBossZombie key={key} type={type} position={position} scale={scale} delay={delay} idleId={idleId} />
        ))}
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
      {/* 니쿠오는 캐릭터 외곽선 그룹 밖: 바이크·니쿠오는 자기 외곽선 헐을 쓰고, 잔상 효과에는 외곽선이 없다. 움직임 줄이기에서는 없다. */}
      {!reducedEffects && <TitleNikuoPassBy frozenAt={qa?.nikuoAt ?? null} />}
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
