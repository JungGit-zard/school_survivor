import { Suspense, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { GRAPHICS_STUDIO_TUNING_EVENT } from '../lib/graphicsStudioConfig.js'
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
  NIKUO_BIKE_FLIP_PIVOT_Y, NIKUO_BIKE_SIZE_SCALE, SLTERA_JUMP_HEIGHT, SLTERA_LANDING_SQUASH, SLTERA_ROLL_PIVOT_Y,
  SLTERA_SIZE_SCALE, SLTERA_VEHICLE, getSlteraJumpHeight, getSlteraJumpRoll, getSlteraJumpSpinInto, getSlteraLandingSquash,
} from '../lib/slteraEvent.js'
import SlteraTailTrail from './SlteraTailTrail.jsx'
import { loadTitleBossLineup, subscribeTitleBossLineup, TITLE_BOSS_LINEUP_MAX } from '../lib/titleBossLineup.js'
import { readTitleQaOverrides } from '../lib/titleQaOverrides.js'
import { useAuthStore } from '../store/useAuthStore.js'
import MiniHumanLayer from './MiniHumanLayer.jsx'
import { getMiniHumanPlacements } from '../lib/miniHumanRoster.js'
import { FROZEN_STUDIO_SNAPSHOT } from '../title/frozenStudio.js'
import { DEFAULT_TITLE_LOOK, readTitleSeason } from '../title/looks/index.js'
import { runWithTitleIdleRig } from '../lib/titleIdleRig.js'
import { loadPlayerOutfit } from '../lib/titleSettings.js'
import { TITLE_ROOT_Y, titleHalfWidthAt } from '../lib/titleCamera.js'
import { batchTitleStaticMeshes } from '../lib/titleStaticBatch.js'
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

// 타이틀 3D 장면의 공용 엔진. 누가 나오는지(출연진 전원), 대기 동작, 외곽선, 밝기 층, 로자리, 보스 진열, 니쿠오가 한 벌씩 여기 있고,
// 카메라·빛·자리·무대는 모습(src/title/looks/*.jsx)이 정한다. 고른 모습의 것만 만든다.

// 2026-12-07 Terry: 정밀 로자리의 가장 좋은 점은 걸음마다 몸이 오르내리는 것 — 타이틀 깡충이 그것을 덮거나 엇박으로 싸우면 안 된다.
// 예전 깡충은 8.4 rad/s(모델 걸음은 8.0)라 약 7.9초마다 같은 박자(두 배로 겹침)와 엇박(모델이 내려갈 때 깡충은 올라감)을
// 오갔다. 이제 깡충을 모델 걸음과 같은 시계(performance.now)·같은 박자(8.0)로 묶어 늘 걸음과 함께 오르내리게 하고,
// 높이는 0.13 → 0.07로 줄여 모델 자체 걸음(다리 흔들기·머리 오르내림)이 묻히지 않게 한다.
export const TITLE_PLAYER_RUN_BOUNCE_Y = 0.07
export const TITLE_PLAYER_RUN_SPEED = 8.0
export const TITLE_ZOMBIE_GROUND_LIFT_Y = 0.16
export const TITLE_SCENE_BASE_POSITION = [0, TITLE_ROOT_Y, 0]
const TITLE_CHARACTER_STENCIL_REF = 2

export function getTitleSceneRootPosition({ position = [0, 0, 0] } = {}) {
  return [
    TITLE_SCENE_BASE_POSITION[0] + position[0],
    TITLE_SCENE_BASE_POSITION[1] + position[1],
    TITLE_SCENE_BASE_POSITION[2] + position[2],
  ]
}

// 고른 모습과 그 무대(빛·밝기 층). 장면 안의 모든 조각이 여기서 자기 자리를 읽는다.
const TitleLookContext = createContext({ look: DEFAULT_TITLE_LOOK, stage: DEFAULT_TITLE_LOOK.stage({ night: false }) })
const useTitleLook = () => useContext(TitleLookContext).look
const useTitleShade = (row) => {
  const { stage } = useContext(TitleLookContext)
  return useMemo(() => ({ [TITLE_SHADE_KEY]: stage.shade[row] }), [stage, row])
}

function TitleShadeGroup({ row, children }) {
  return <group userData={useTitleShade(row)}>{children}</group>
}

function useTitleAspect() {
  const size = useThree((state) => state.size)
  return size?.height ? size.width / size.height : 0.46
}

// 크리스마스 기간에만 서는 트리·눈사람. 자리는 고정 position이거나, 화면 가장자리(edge)에서 inset만큼 안쪽이다.
// 장식이 어떤 이유로 실패해도 타이틀 장면은 그대로 보이도록 장식만 따로 감싼다.
function TitleChristmasDecor({ reducedEffects }) {
  const look = useTitleLook()
  const aspect = useTitleAspect()
  const spot = ({ position, edge, inset, z }) => position ?? [edge * (titleHalfWidthAt(look.camera, 0, z, aspect) - inset), 0, z]
  return (
    <ErrorBoundary fallback={null}>
      <group name="title-christmas-decor">
        <ChristmasTree position={spot(look.tree)} scale={look.tree.scale} animate={!reducedEffects} />
        <ChristmasSnowman position={spot(look.snowman)} rotationY={look.snowman.yaw} scale={look.snowman.scale} />
      </group>
    </ErrorBoundary>
  )
}

const TITLE_MATERIAL_CACHE_KEY = 'titleCharacterMaterials'
const TITLE_OUTLINE_STATE_KEY = 'titleCharacterOutline'

// ── 밝기 층(2026-12-18 타이틀 시안) ─────────────────────────────────────────────
// 눈이 로자리에게 먼저 가도록 뒤에 선 출연진·소품의 표면색만 밤빛으로 한 단계 낮춘다(값은 모습마다 stage.shade). 모델·색 설계는
// 그대로이고, 타이틀이 이미 만들어 쓰는 복제 재질에 곱할 뿐이라 게임·Studio 재질은 바뀌지 않는다. 광원·드로콜·셰이더 프로그램도
// 늘지 않는다. 값이 없는 층(운동장 모습)은 아무것도 바꾸지 않는다. 순백(눈)은 건드리지 않는다 — 교장·교감·좀비의 눈은 늘 순백이다(Terry 12-11).
const TITLE_SHADE_KEY = 'titleShade'

export function shadeTitleMaterial(material, shade) {
  // 빛을 받는 툰 재질만. 스스로 빛나는 재질(트리 별·후광)과 순백 눈은 그대로 둔다.
  if (!shade || !material?.color || !material.emissive) return
  if (material.color.getHex() === 0xffffff && !material.map && !material.vertexColors) return
  material.color.r *= shade[0]; material.color.g *= shade[1]; material.color.b *= shade[2]
  material.emissive.r *= shade[0]; material.emissive.g *= shade[1]; material.emissive.b *= shade[2]
}

function findTitleShade(node, root) {
  for (let current = node; current && current !== root.parent; current = current.parent) {
    const shade = current.userData?.[TITLE_SHADE_KEY]
    if (shade) return shade
  }
  return null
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
  materialCache?.forEach((byShade) => byShade.forEach((material) => material.dispose()))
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

export function applyTitleCharacterOutline(root, outlineBoost = 1) {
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
      const shade = kind === 'fill' ? findTitleShade(node, root) : null
      let byShade = materialCache.get(material)
      if (!byShade) materialCache.set(material, (byShade = new Map()))
      let titleMaterial = byShade.get(shade)
      if (!titleMaterial) {
        titleMaterial = material.clone()
        shadeTitleMaterial(titleMaterial, shade)
        byShade.set(shade, titleMaterial)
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
      node.scale.copy(state.baseScale).multiplyScalar(outlineBoost)
      state.appliedScale ??= new THREE.Vector3()
      state.appliedScale.copy(node.scale)
    }
    material.needsUpdate = true
  })
}

// 늦게 읽히는 모델(보스·책상 GLB)은 나타난 바로 그 프레임에 외곽선·밝기 층을 입힌다 — 뒤늦게 색이 바뀌는 깜빡임이 없다.
// 모델이 다 오고도 남을 만큼(약 20초)만 살피고 멈춘다.
const TITLE_LATE_MODEL_FRAMES = 1200

export function hasUntreatedTitleCharacter(root) {
  let found = false
  root.traverse((node) => {
    if (!found && node.isMesh && !node.userData[TITLE_OUTLINE_STATE_KEY] && getTitleCharacterMaterialKind(node.material)) found = true
  })
  return found
}

function TitleCharacterOutlineGroup({ children }) {
  const { outlineBoost } = useTitleLook()
  const ref = useRef()
  const dirtyRef = useRef(true)
  const frameRef = useRef(0)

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
    if (!ref.current) return
    if (!dirtyRef.current && frameRef.current < TITLE_LATE_MODEL_FRAMES) {
      frameRef.current += 1
      dirtyRef.current = hasUntreatedTitleCharacter(ref.current)
    }
    if (!dirtyRef.current) return
    applyTitleCharacterOutline(ref.current, outlineBoost)
    dirtyRef.current = false
  })

  return <group ref={ref}>{children}</group>
}

// 소품(책상·의자·학생·트리·눈사람)용 밝기 층: 외곽선·스텐실은 그대로 두고 표면 재질만 어두운 복제로 바꿔 끼운다.
export function applyTitlePropShade(root, shade, clones) {
  root.traverse((node) => {
    const material = node.isMesh ? node.material : null
    if (!material || Array.isArray(material) || material.side === THREE.BackSide || material.transparent || clones.owned.has(material)) return
    let clone = clones.bySource.get(material)
    if (!clone) {
      clone = material.clone()
      // 복제하면 빠지는 셰이더 손질(onBeforeCompile)과 프로그램 키를 원본과 같게 — 새 프로그램이 생기지 않는다.
      clone.onBeforeCompile = material.onBeforeCompile
      clone.customProgramCacheKey = material.customProgramCacheKey
      shadeTitleMaterial(clone, shade)
      clones.bySource.set(material, clone)
      clones.owned.add(clone)
    }
    node.userData.titlePropSource = material
    node.material = clone
  })
}

function TitlePropShade({ row = 'back', children }) {
  const { [TITLE_SHADE_KEY]: shade } = useTitleShade(row)
  const ref = useRef(null)
  const clones = useMemo(() => ({ bySource: new Map(), owned: new Set(), frame: 0 }), [])
  useEffect(() => {
    const root = ref.current
    return () => {
      root?.traverse?.((node) => {
        if (!node.userData?.titlePropSource) return
        if (clones.owned.has(node.material)) node.material = node.userData.titlePropSource
        delete node.userData.titlePropSource
      })
      clones.owned.forEach((material) => material.dispose())
      clones.owned.clear()
      clones.bySource.clear()
      clones.frame = 0
    }
  }, [clones])
  useFrame(() => {
    if (!shade || !ref.current || clones.frame >= TITLE_LATE_MODEL_FRAMES) return
    applyTitlePropShade(ref.current, shade, clones)
    clones.frame += 1
  })
  return <group ref={ref}>{children}</group>
}

// 로자리 자신의 빛: 자기 그림 색(emissiveMap = 표면 그림)을 조금 스스로 내게 해 밤빛에 탁해지지 않게 한다.
// 재질은 이 복제만의 것이라 게임의 로자리는 바뀌지 않는다. 광원을 더하지 않는다.
export function applyTitlePlayerGlow(root, glow) {
  root?.traverse?.((node) => {
    const material = node.isMesh ? node.material : null
    if (!material?.isMeshToonMaterial || node.userData.studioRenderOutline) return
    material.emissive.copy(material.color)
    material.emissiveIntensity = glow
  })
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
    if (node) node.name = `title-${id}` // 장면 검사·미리보기에서 누구인지 알아보게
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
  const { camera: { target } } = useTitleLook()
  const { camera } = useThree()
  useFrame(() => {
    camera.lookAt(...target)
  })
  return null
}

function faceTitleTargetYaw([toX, toZ], position) {
  return Math.atan2(toX - position[0], toZ - position[2])
}

export function applyTitlePlayerRunFrame(node, { position, rotation, swayX }, elapsedTime, reducedEffects = false) {
  if (!node) return
  if (reducedEffects) {
    node.position.set(...position)
    node.rotation.set(...rotation)
    return
  }

  const stride = elapsedTime * TITLE_PLAYER_RUN_SPEED
  const hop = Math.abs(Math.sin(stride))
  const lean = Math.sin(stride)
  node.position.x = position[0] + Math.sin(stride * 0.55) * swayX
  node.position.y = position[1] + hop * TITLE_PLAYER_RUN_BOUNCE_Y
  node.position.z = position[2] + Math.cos(stride * 0.55) * 0.025
  node.rotation.x = rotation[0] - hop * 0.035
  node.rotation.y = rotation[1] + lean * 0.035
  node.rotation.z = rotation[2] + lean * 0.07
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
function useTitleV9HeadTilt(idleRig, meshGroup, outfit, glow) {
  const parts = useMemo(() => ({ head: null }), [])
  useEffect(() => {
    parts.head = null // 옷이 바뀌면 모델이 새로 복제된다 — 머리를 다시 찾는다.
  }, [parts, outfit])
  useFrame((state, delta) => {
    if (!idleRig) return
    if (!parts.head) {
      parts.head = meshGroup.current?.getObjectByName?.(TITLE_V9_HEAD_NODE) ?? null
      if (parts.head && glow) applyTitlePlayerGlow(meshGroup.current, glow)
    }
    if (!parts.head) return
    runWithTitleIdleRig(idleRig, parts, noTitleStep, state, delta)
  })
}

// 모습마다의 자세(달리기·준비 자세). 모델 바로 뒤 형제라 모델이 이번 프레임의 팔다리 값을 다 쓴 다음에 돈다.
const TITLE_POSE_PARTS = { head: TITLE_V9_HEAD_NODE, legL: 'grp_legL', legR: 'grp_legR', armL: 'grp_armL', armR: 'grp_armR' }
function TitlePlayerPose({ pose, groupRef, outfit }) {
  const found = useMemo(() => ({ parts: null }), [])
  useEffect(() => {
    found.parts = null // 옷이 바뀌면 모델이 새로 복제된다 — 다시 찾는다.
  }, [found, outfit])
  useFrame(() => {
    const group = groupRef.current
    if (!found.parts && group?.getObjectByName?.(TITLE_V9_HEAD_NODE)) {
      found.parts = Object.fromEntries(Object.entries(TITLE_POSE_PARTS).map(([key, name]) => [key, group.getObjectByName(name) ?? null]))
    }
    if (found.parts) pose(found.parts)
  })
  return null
}

function TitlePlayer({ reducedEffects, outfit = 'default' }) {
  const { player } = useTitleLook()
  const runnerRef = useRef(null)
  const meshGroup = useRef(null)
  const movingRef = useRef(!reducedEffects)
  const { ref: idleRef, rig: idleRig } = useTitleIdle('player')
  const [modelFailed, setModelFailed] = useState(false)
  useTitleV9HeadTilt(modelFailed ? null : idleRig, meshGroup, outfit, player.glow)

  // STUDIO_OUTER_MOTION_ONLY — 이 useFrame은 StudioTunedGroup의 바깥 그룹만 움직인다.
  // 스튜디오 파츠는 건드리지 않으므로 튜닝을 덮어쓰지 않고 부모 변형으로 곱해질 뿐이다.
  // 깡충 시계는 모델 걸음과 같은 performance.now()라 걸음과 박자가 어긋나지 않는다.
  useFrame(() => {
    movingRef.current = !reducedEffects
    applyTitlePlayerRunFrame(runnerRef.current, player, performance.now() * 0.001, reducedEffects)
  })

  // GLB를 읽는 동안 이 로자리 자리만 비고(타이틀 나머지는 그대로), 읽기에 실패하면 단순 모델로 그린다(숨기지 않는다).
  return (
    <group ref={runnerRef} position={player.position} rotation={player.rotation} scale={player.scale}>
      <group ref={idleRef}>
        <ErrorBoundary fallback={<TitlePlayerFallback onShow={setModelFailed} movingRef={movingRef} outfit={outfit} idleRig={idleRig} meshGroup={meshGroup} />}>
          <Suspense fallback={null}>
            <group position={[0, TITLE_PLAYER_FIT.lift, 0]} scale={TITLE_PLAYER_FIT.scale}>
              <PlayerV9Model groupRef={meshGroup} movingRef={movingRef} outfit={outfit} shadow={player.blobShadow ?? true} />
              {player.pose && <TitlePlayerPose pose={player.pose} groupRef={meshGroup} outfit={outfit} />}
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
  const { duck, chibiko } = useTitleLook().cast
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
      <group ref={duckRef} position={duck.position} rotation={duck.rotation} scale={1.05}>
        <group ref={duckIdleRef}>
          <CompassBladeModel />
        </group>
      </group>
      <group position={chibiko.position} rotation={chibiko.rotation} scale={0.42}>
        <group ref={chibikoIdleRef}>
          <ChibikoModel attackPhaseRef={chibikoAttackPhaseRef} />
        </group>
      </group>
    </>
  )
}

function TitleFarBackgroundStory({ reducedEffects }) {
  const { satellite, zomlonbisk } = useTitleLook().cast
  const zomlonbiskRef = useRef()

  // STUDIO_OUTER_MOTION_ONLY — 이 useFrame은 StudioTunedGroup의 바깥 그룹만 움직인다.
  // 스튜디오 파츠는 건드리지 않으므로 튜닝을 덮어쓰지 않고 부모 변형으로 곱해질 뿐이다.
  useFrame(({ clock }) => {
    const node = zomlonbiskRef.current
    if (!node) return
    const t = reducedEffects ? 0 : clock.elapsedTime
    const s = Math.sin(t * 3.2)
    node.position.y = zomlonbisk.position[1] + Math.abs(s) * zomlonbisk.hop
    node.rotation.y = zomlonbisk.yaw + s * zomlonbisk.turn
    node.rotation.z = Math.sin(t * 6.4) * 0.09
  })

  return (
    <>
      <group name="title-satellite" position={satellite.position} rotation={satellite.rotation} scale={satellite.scale}>
        <StarlinkSatelliteModel studioItemId="title-crashed-starlink" />
      </group>
      <group name="title-zomlonbisk" ref={zomlonbiskRef} position={zomlonbisk.position} rotation={[0, zomlonbisk.yaw, 0]} scale={zomlonbisk.scale}>
        <ZomlonbiskModel running={false} />
      </group>
    </>
  )
}

// 거리의 좀비 다섯: [자리 이름(= 대기 동작 배우), 종류, 박자 어긋남]. 모습은 자리와 크기만 준다.
export const TITLE_ZOMBIES = Object.freeze([
  ['zombieE03Far', 'E03', 0.4], ['zombieE02Far', 'E02', 1.6], ['zombieE01', 'E01', 0.2], ['zombieE02', 'E02', 1.0], ['zombieE03', 'E03', 2.1],
])

function TitleZombie({ idleId, delay = 0, type = 'E01' }) {
  const { cast: { [idleId]: { position, scale } }, chase, sway } = useTitleLook()
  const shade = useTitleShade('mid')
  const ref = useRef()
  const { ref: idleRef, rig: idleRig } = useTitleIdle(idleId)
  const yaw = faceTitleTargetYaw(chase, position)
  const liftedPosition = [position[0], position[1] + TITLE_ZOMBIE_GROUND_LIFT_Y, position[2]]
  // STUDIO_OUTER_MOTION_ONLY — 이 useFrame은 StudioTunedGroup의 바깥 그룹만 움직인다.
  // 스튜디오 파츠는 건드리지 않으므로 튜닝을 덮어쓰지 않고 부모 변형으로 곱해질 뿐이다.
  useFrame((state) => {
    if (!ref.current) return
    const t = state.clock.elapsedTime + delay
    ref.current.position.x = position[0] + Math.sin(t * 1.2) * sway.zombie
    ref.current.position.y = liftedPosition[1] + Math.sin(t * 2.1) * 0.035
    ref.current.rotation.x = 0.14 + Math.sin(t * 1.8) * 0.04
    ref.current.rotation.y = yaw + Math.sin(t * 1.15) * 0.025
    ref.current.rotation.z = Math.sin(t * 1.5) * 0.055
  })

  return (
    <group ref={ref} position={liftedPosition} rotation={[0.14, yaw, 0]} scale={scale} userData={shade}>
      <group ref={idleRef}>
        <ZombieMesh type={type} animPhase="charge" idleRig={idleRig} calmFace />
      </group>
    </group>
  )
}

function TitleMatildaPursuer({ delay = 0 }) {
  const { cast: { matilda: { position, scale } }, chase, sway } = useTitleLook()
  const shade = useTitleShade('mid')
  const ref = useRef()
  const idleRef = useTitleIdleRef('matilda')
  const yaw = faceTitleTargetYaw(chase, position)
  const liftedPosition = [position[0], position[1] + TITLE_ZOMBIE_GROUND_LIFT_Y, position[2]]
  // STUDIO_OUTER_MOTION_ONLY — 이 useFrame은 StudioTunedGroup의 바깥 그룹만 움직인다.
  // 스튜디오 파츠는 건드리지 않으므로 튜닝을 덮어쓰지 않고 부모 변형으로 곱해질 뿐이다.
  useFrame((state) => {
    if (!ref.current) return
    const t = state.clock.elapsedTime + delay
    ref.current.position.x = position[0] + Math.sin(t * 1.05) * sway.matilda
    ref.current.position.y = liftedPosition[1] + Math.sin(t * 1.9) * 0.035
    ref.current.rotation.y = yaw + Math.sin(t * 1.1) * 0.018
    ref.current.rotation.z = Math.sin(t * 1.35) * 0.045
  })

  return (
    <group ref={ref} position={liftedPosition} rotation={[0, yaw, 0]} scale={scale} userData={shade}>
      <group ref={idleRef}>
        <MatildaMesh />
      </group>
    </group>
  )
}

function TitleBossZombie({ type = 'B01', position, scale = 1.25, delay = 0, idleId = 'boss' + type, row = 'back' }) {
  const { chase, sway } = useTitleLook()
  const shade = useTitleShade(row)
  const ref = useRef()
  const { ref: idleRef, rig: idleRig } = useTitleIdle(idleId)
  const yaw = faceTitleTargetYaw(chase, position)
  const liftedPosition = [position[0], position[1] + TITLE_ZOMBIE_GROUND_LIFT_Y, position[2]]
  // STUDIO_OUTER_MOTION_ONLY — 이 useFrame은 StudioTunedGroup의 바깥 그룹만 움직인다.
  // 스튜디오 파츠는 건드리지 않으므로 튜닝을 덮어쓰지 않고 부모 변형으로 곱해질 뿐이다.
  useFrame((state) => {
    if (!ref.current) return
    const t = state.clock.elapsedTime + delay
    ref.current.position.x = position[0] + Math.sin(t * 0.7) * sway.boss
    ref.current.rotation.y = yaw + Math.sin(t * 0.95) * 0.018
    ref.current.rotation.z = Math.sin(t * 0.9) * 0.035
  })

  return (
    <group ref={ref} position={liftedPosition} rotation={[0, yaw, 0]} scale={scale} userData={shade}>
      <group ref={idleRef}>
        {type === 'B03'
          ? <ZombieMesh type={type} animPhase="charge" titleRunPose idleRig={idleRig} calmFace />
          : <ZombieMesh type={type} animPhase="charge" idleRig={idleRig} calmFace />}
      </group>
    </group>
  )
}

// ── 배경 보스 진열(2026-12-07 Terry: "배경의 보스들도 유저가 마주친 보스가 진열되도록", "5마리를 넘어가면 가장 최근 만난 보스 5마리") ──
// 자리 5개. 가장 최근에 만난 보스가 1번(가장 잘 보이는) 자리에 선다. 어디인지는 모습의 bossSlots가 정하고, 여기에는 자리마다
// 붙어 있는 대기 동작 배우와 박자만 있다(앞의 셋은 예전 B01·B03·B02 자리의 배우 그대로).
export const TITLE_BOSS_SLOTS = Object.freeze([
  Object.freeze({ delay: 0, idleId: 'bossB01' }),
  Object.freeze({ delay: 1.35, idleId: 'bossB03' }),
  Object.freeze({ delay: 0.9, idleId: 'bossB02' }),
  Object.freeze({ delay: 0.55, idleId: 'bossSlot4' }),
  Object.freeze({ delay: 1.75, idleId: 'bossSlot5' }),
])
// 그리는 순서: 예전 JSX 순서(B02 → B03 → B01)를 지킨다.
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

// 순수 함수: 보스 id 목록(최근 순) + 모습 → 그릴 보스들(그리기 순서). 빈 목록이면 오늘의 세 보스.
// 자리의 y = 발판 높이, k = 그 자리의 크기 배율. 발이 늘 발판에 닿도록 보스마다의 바닥 높이(look.y)도 같은 배율로 줄인다.
export function resolveTitleBossCast(lineup, { bossSlots } = DEFAULT_TITLE_LOOK) {
  const ids = (Array.isArray(lineup) ? lineup : [])
    .filter((id, i, all) => TITLE_BOSS_LOOKS[id] && all.indexOf(id) === i)
    .slice(0, TITLE_BOSS_SLOTS.length)
  const bosses = ids.length > 0 ? ids : TITLE_DEFAULT_BOSS_LINEUP
  const cast = []
  for (const slotIndex of TITLE_BOSS_RENDER_ORDER) {
    const type = bosses[slotIndex]
    if (!type) continue
    const spot = bossSlots[slotIndex]
    const boss = TITLE_BOSS_LOOKS[type]
    cast.push({
      key: `title-boss-${slotIndex}-${type}`,
      type,
      position: [spot.x, spot.y + boss.y * spot.k + TITLE_ZOMBIE_GROUND_LIFT_Y * (spot.k - 1), spot.z],
      scale: boss.scale * spot.k,
      row: spot.shade,
      ...TITLE_BOSS_SLOTS[slotIndex],
    })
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
// 한 줄(모습의 ride — 운동장 끝·지붕)을 가로지르고, 쉬었다가 반대 방향으로 다시 온다. 살짝 S자로 흔들며 달린다.
// 꼬리등 잔상(SlteraTailTrail)은 외곽선이 없는 효과다.
// 2026-12-11 Terry: "지나가는 속도 절반으로 줄이고 게임 내에서처럼 공중 1회전 시켜", "오토바이와 슬테라를 번갈아 가면서 등장".
//   - 한 번 지나가는 시간 4.0초, 통과 사이 쉬는 시간 2.4초. 짝수 번째 통과(첫 통과 포함) = 바이크(왼→오), 홀수 번째 = 슬테라(오→왼).
//   - 점프: 게임 질주의 함수를 그대로 쓴다(lib/slteraEvent.js) — 포물선 getSlteraJumpHeight, smoothstep 1회전 getSlteraJumpRoll,
//     회전축 getSlteraJumpSpinInto(바이크 = 좌우축 정면 1회전, 차 = 진행축 옆 1회전), 착지 눌림 getSlteraLandingSquash.
// 2026-12-23 Terry "자동차 오토바이는 왜 허옇게 떠서 나오는데": 예전에는 x ±12를 4초에 지나 폰 화면(반폭 ≈2.7)에는 0.9초만 —
// 거의 뒤집힌 채로만 — 보였다. 이제 4초는 화면 끝에서 끝까지다: 똑바로 들어와 가운데에서 한 바퀴 돌고 똑바로 내려 나간다.
export const TITLE_NIKUO_PASS = Object.freeze({
  firstDelay: 2.2, // 타이틀 장면이 다 올라온 뒤(1.9초) 첫 통과가 들어온다
  duration: 4.0, // 화면 밖에서 화면 밖까지 한 번 지나가는 시간(초)
  gap: 2.4, // 통과 사이 쉬는 시간(초)
  period: 6.4,
  weaveAmp: 0.12,
  weaveWave: 12,
  leanSpeed: 8, // 코너 기울기를 재는 속도 — 실제 속도로 재면 거의 꼿꼿이 선다
})
export const TITLE_NIKUO_VEHICLES = Object.freeze([SLTERA_VEHICLE.BIKE, SLTERA_VEHICLE.CAR])
const TITLE_NIKUO_CAR_RATIO = SLTERA_SIZE_SCALE / NIKUO_BIKE_SIZE_SCALE // 슬테라 = 바이크의 1/1.3(게임과 같은 비율)
const TITLE_NIKUO_LEAN_SMOOTH_SEC = 0.12 // 게임 바이크 기울기 거르기와 같은 값

// 그 줄 깊이에서 화면 반폭 + 탈것 반 길이: 통과의 시작·끝이 화면 바로 바깥이 된다.
export function titleRideHalfSpan(look, ride, aspect) {
  return titleHalfWidthAt(look.camera, ride.y, ride.z, aspect) + Math.abs(look.castShiftX) + ride.scale * 1.45 + 0.05
}

// 순수 함수: 시각 t(초)의 니쿠오 탈것·위치·방향·기울기·속도·점프를 out에 쓴다(할당 없음). 쉬는 동안 visible=false.
// out은 게임 질주 상태(pass)와 같은 필드(vehicle·jumpRoll·jumpRollSign·elapsedMs·landedMs)를 가져 게임 점프 함수에 그대로 넘긴다.
export function getTitleNikuoPass(t, ride, halfSpan, out) {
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
  const k = (Math.PI * 2) / P.weaveWave
  const x = dir * halfSpan * (2 * u - 1)
  const vx = dir * ((2 * halfSpan) / P.duration)
  const slope = P.weaveAmp * k * Math.cos(k * x)
  // 등장 점프: 통과 한가운데가 꼭대기. swerve = 공중에서 앞으로 비켜 나가는 거리(시계탑 앞).
  const sinceTakeoff = u * P.duration - (P.duration - ride.air) * 0.5
  const p = sinceTakeoff / ride.air
  const arc = getSlteraJumpHeight(p) / SLTERA_JUMP_HEIGHT
  out.visible = true
  out.u = u
  out.x = x
  out.y = ride.y + arc * ride.jump
  out.z = ride.z + P.weaveAmp * Math.sin(k * x) + arc * (ride.swerve ?? 0)
  out.heading = Math.atan2(vx, slope * vx) // 탈것 로컬 +Z(앞)가 진행 방향
  out.speed = Math.hypot(vx, slope * vx)
  out.airborne = p > 0 && p < 1
  out.jumpHeight = arc * ride.jump
  out.jumpRoll = getSlteraJumpRoll(p) // 0 → 2π, 착지 뒤 2π = 똑바로
  out.jumpRollSign = Math.floor(cycle / 2) % 2 === 0 ? 1 : -1 // 슬테라 옆 1회전 방향은 통과마다 번갈아
  out.landedMs = 0
  out.elapsedMs = (sinceTakeoff - ride.air) * 1000 // 착지 뒤 흐른 시간(음수 = 아직 착지 전)
  const leanVx = dir * P.leanSpeed
  const leanVz = slope * leanVx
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
// 차 모델은 바닥도 은색이라 공중에서 뒤집히면 허연 판으로 보인다(Terry 12-23) — 타이틀에서만 어두운 하부판을 덧댄다.
const TITLE_SLTERA_UNDERBODY = new THREE.BoxGeometry(1.02, 0.02, 3.1)
const TITLE_SLTERA_UNDERBODY_MAT = new THREE.MeshBasicMaterial({ color: 0x23283a })

function TitleNikuoPassBy({ frozenAt = null }) {
  const look = useTitleLook()
  const aspect = useTitleAspect()
  const ride = (aspect > 0.7 && look.rideWide) || look.ride
  const halfSpan = titleRideHalfSpan(look, ride, aspect)
  const carScale = ride.scale * TITLE_NIKUO_CAR_RATIO
  const rootRef = useRef(null)
  const bikeRef = useRef(null)
  const bikeFlipRef = useRef(null)
  const carRef = useRef(null)
  const carRollRef = useRef(null)
  const trailRef = useRef(null)
  const carTrailRef = useRef(null)
  const speedRef = useRef(0)
  const leanRef = useRef(0)
  const warmFrames = useRef(0)
  const pass = useMemo(() => ({
    visible: false, vehicle: SLTERA_VEHICLE.BIKE, x: 0, y: 0, z: 0, heading: 0, lean: 0, speed: 0, cycle: 0, u: 0,
    airborne: false, jumpHeight: 0, jumpRoll: 0, jumpRollSign: 1, elapsedMs: -1, landedMs: 0,
  }), [])
  const spin = useMemo(() => ({ x: 0, z: 0 }), [])
  useFrame((state, delta) => {
    const bike = bikeRef.current
    const car = carRef.current
    if (!bike || !car) return
    // 두 탈것의 셰이더를 처음 지나갈 때(2·9초)가 아니라 타이틀이 뜨는 순간에 준비한다 — 화면이 뜬 뒤에는 아무것도 준비하지 않는다.
    if (warmFrames.current < 3 && (warmFrames.current += 1) === 3) state.gl?.compile?.(rootRef.current, state.camera, state.scene)
    const frozen = frozenAt != null
    const t = frozen ? titleNikuoTimeAt(frozenAt) : state.clock.elapsedTime
    getTitleNikuoPass(t, ride, halfSpan, pass)
    const isBike = pass.vehicle === SLTERA_VEHICLE.BIKE
    bike.visible = pass.visible && isBike
    car.visible = pass.visible && !isBike
    const squash = getSlteraLandingSquash(pass) * SLTERA_LANDING_SQUASH
    getSlteraJumpSpinInto(pass, spin)
    if (bike.visible) {
      bike.position.set(pass.x, pass.y, pass.z)
      bike.rotation.y = pass.heading
      bike.scale.set(ride.scale * (1 + squash * 0.5), ride.scale * (1 - squash), ride.scale * (1 + squash * 0.5))
      if (bikeFlipRef.current) bikeFlipRef.current.rotation.x = spin.x
      leanRef.current = frozen ? pass.lean : leanRef.current + (pass.lean - leanRef.current) * (1 - Math.exp(-delta / TITLE_NIKUO_LEAN_SMOOTH_SEC))
      speedRef.current = frozen ? 0 : pass.speed / ride.scale
    }
    if (car.visible) {
      car.position.set(pass.x, pass.y, pass.z)
      car.rotation.y = pass.heading
      car.scale.set(carScale * (1 + squash * 0.5), carScale * (1 - squash), carScale * (1 + squash * 0.5))
      if (carRollRef.current) carRollRef.current.rotation.z = spin.z
    }
    const live = !frozen && pass.visible
    sampleNikuoBikeTailTrail(trailRef.current, pass.x, pass.y, pass.z, pass.heading, leanRef.current, ride.scale, live && isBike, state.clock.elapsedTime)
    // 슬테라 꼬리 라이트바 잔상(게임 SlteraEvent와 같은 자리: 차 로컬 tailBar 파츠의 월드 위치).
    const carTrail = carTrailRef.current
    if (carTrail) {
      const back = TITLE_SLTERA_TAIL_BAR[2][2] * carScale
      carTrail.sample(pass.x + Math.sin(pass.heading) * back, pass.y + TITLE_SLTERA_TAIL_BAR[2][1] * carScale, pass.z + Math.cos(pass.heading) * back, pass.heading, (TITLE_SLTERA_TAIL_BAR[1][0] / 2) * carScale, live && !isBike, state.clock.elapsedTime)
    }
  })
  return (
    <group name="title-nikuo-pass" ref={rootRef}>
      <group ref={bikeRef} visible={false} scale={ride.scale}>
        <group ref={bikeFlipRef} position={[0, NIKUO_BIKE_FLIP_PIVOT_Y, 0]}>
          <group position={[0, -NIKUO_BIKE_FLIP_PIVOT_Y, 0]}>
            <NikuoBike speedRef={speedRef} leanRef={leanRef} />
          </group>
        </group>
      </group>
      <SlteraTailTrail ref={trailRef} />
      <group ref={carRef} visible={false} scale={carScale}>
        <group ref={carRollRef} position={[0, SLTERA_ROLL_PIVOT_Y, 0]}>
          <group position={[0, -SLTERA_ROLL_PIVOT_Y, 0]}>
            <SlteraCar />
            <mesh name="nikuo-car-underbody" geometry={TITLE_SLTERA_UNDERBODY} material={TITLE_SLTERA_UNDERBODY_MAT} position={[0, 0.19, 0]} renderOrder={2} dispose={null} />
          </group>
        </group>
      </group>
      <SlteraTailTrail ref={carTrailRef} />
    </group>
  )
}

// 춤추는 도지 위치에 래퍼를 두어 갸웃 동작의 회전 중심이 도지 발밑이 되게 한다. 도지 자체 춤은 그대로다.
function TitleIdleDoge({ idleId, ...dogeProps }) {
  const { position, scale, yaw } = useTitleLook().cast[idleId]
  const { ref: idleRef, rig: idleRig } = useTitleIdle(idleId)
  return (
    <group position={position}>
      <group ref={idleRef}>
        <DancingDoge position={[0, 0, 0]} scale={scale} yaw={yaw} {...dogeProps} idleRig={idleRig} />
      </group>
    </group>
  )
}

// 2026-11-15 Terry: "이미 만든 프랍, 에셋들 절대 지우지 마. 무료 에셋과 혼용해라."
// 우리 책상 2·의자 2 + KayKit 의자 1·책상 1. 모습은 자리·회전·크기만 준다(하나라도 빠지면 테스트가 막는다).
export const TITLE_PROPS = Object.freeze({
  deskOverturned: <ClassroomDesk variant="overturned" />,
  chairTilted: <ClassroomChair variant="tilted" />,
  chairOverturned: <ClassroomChair variant="overturned" />,
  deskAbandoned: <ClassroomDesk variant="abandoned" />,
  kaykitChair: <KaykitPropModel kind="classroomChair" variant="tilted" />,
  kaykitDesk: <KaykitPropModel kind="classroomDesk" variant="abandoned" />,
})

// 움직이지 않는 소품과 서 있는 학생 셋. 모델이 다 온 뒤 재질별로 묶어 그리기 호출을 줄인다(늦게 온 GLB까지 세 번 훑고 멈춘다).
// Studio 미리보기에서는 묶지 않는다 — 부품 하나하나를 고쳐 볼 수 있어야 한다.
function TitleClassroomProps({ batch }) {
  const { props, propsSway, cast: { students } } = useTitleLook()
  const ref = useRef()
  const frameRef = useRef(0)
  const batches = useMemo(() => [], [])
  useFrame((state) => {
    if (propsSway && ref.current) ref.current.rotation.y = propsSway[0] + Math.sin(state.clock.elapsedTime * 0.9) * propsSway[1]
    const frame = (frameRef.current += 1)
    if (batch && ref.current && (frame === 30 || frame === 90 || frame === 240)) batches.push(...batchTitleStaticMeshes(ref.current))
  })
  useEffect(() => () => batches.forEach((mesh) => mesh.geometry.dispose()), [batches])

  return (
    <group ref={ref}>
      {Object.entries(TITLE_PROPS).map(([id, model]) => (
        <group key={id} name={`title-prop-${id}`} position={props[id].position} rotation={props[id].rotation} scale={props[id].scale}>{model}</group>
      ))}
      {students.map(([x, y, z, yaw]) => (
        <group key={x} name="title-student" position={[x, y, z]} rotation={[0, yaw, 0]} scale={0.4}>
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
  look = DEFAULT_TITLE_LOOK,
  studioGroupRef = null,
  studioTuning = null,
  reducedEffects = false,
}) {
  // 계절은 마운트 때 한 번(타이틀은 화면 전환마다 다시 마운트된다).
  const [season] = useState(() => readTitleSeason(look))
  const stage = look.stage(season)
  const { light } = stage
  const lookValue = useMemo(() => ({ look, stage }), [look, stage])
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
  const bossCast = useMemo(() => resolveTitleBossCast(bossLineup, look), [bossLineup, look])
  const studioTransform = studioMode ? getStudioTransformProps(studioTuning) : getStudioTransformProps()
  const titleSceneRootPosition = getTitleSceneRootPosition(studioTransform)
  const { Scenery } = look

  const sceneRoot = (
    <group
      ref={studioGroupRef}
      onPointerDown={inspectTitleSceneObject}
      rotation={[studioTransform.rotation[0], look.rootYaw + studioTransform.rotation[1], studioTransform.rotation[2]]}
      position={titleSceneRootPosition}
      scale={studioTransform.scale}
    >
      <Scenery season={season} />
      <TitlePropShade>
        <TitleClassroomProps batch={!studioMode} />
        {season.christmas && <TitleChristmasDecor reducedEffects={reducedEffects} />}
      </TitlePropShade>
      {look.streaks.map(([position, scale], i) => <SpeedStreak key={i} position={position} scale={scale} delay={0.3 + i * 0.7} />)}

      <TitleCharacterOutlineGroup>
        <TitleShadeGroup row="back">
          <TitleFarBackgroundStory reducedEffects={reducedEffects} />
        </TitleShadeGroup>
        {bossCast.map(({ key, ...boss }) => <TitleBossZombie key={key} {...boss} />)}
        {TITLE_ZOMBIES.map(([idleId, type, delay]) => <TitleZombie key={idleId} idleId={idleId} type={type} delay={delay} />)}
        <TitleMatildaPursuer delay={1.8} />
        <TitleShadeGroup row="front">
          <TitleIdleDoge idleId="dogeTwist" dance="twist" delay={0} paused={reducedEffects} />
          <TitleIdleDoge idleId="dogeDisco" dance="disco" delay={1.15} paused={reducedEffects} />
          <TitleCompanions />
        </TitleShadeGroup>
      </TitleCharacterOutlineGroup>
      {/* 니쿠오는 캐릭터 외곽선 그룹 밖: 바이크·니쿠오는 자기 외곽선 헐을 쓰고, 잔상 효과에는 외곽선이 없다. 움직임 줄이기에서는 없다. */}
      <TitlePropShade row="ride">
        {!reducedEffects && <TitleNikuoPassBy frozenAt={qa?.nikuoAt ?? null} />}
      </TitlePropShade>
      {/* 감염 안 된 사람 구경꾼(Kenney Mini 원래 색). 목록이 비어 있으면 null — 지금은 구조만 있다(lib/miniHumanRoster.js). */}
      <MiniHumanLayer placements={getMiniHumanPlacements('title')} stencilRef={TITLE_CHARACTER_STENCIL_REF} />
    </group>
  )

  return (
    <TitleLookContext.Provider value={lookValue}>
    <TitleIdleContext.Provider value={idleRegistry}>
      <TitleCameraRig />
      <TitleIdleDriver registry={idleRegistry} reducedEffects={reducedEffects} />
      {/* 광원은 모습마다 값만 다르고 늘 네 개, 그림자 1장: 반구광 + 키 라이트 + 뒤쪽 보조광 + 출구 불빛. 안개 없음. */}
      <hemisphereLight args={light.sky} />
      <directionalLight position={light.sun.position} intensity={light.sun.intensity} color={light.sun.color} castShadow>
        {light.shadowBox && <orthographicCamera attach="shadow-camera" args={light.shadowBox} />}
      </directionalLight>
      <directionalLight position={light.back.position} intensity={light.back.intensity} color={light.back.color} />
      <pointLight position={light.door.position} intensity={light.door.intensity} color={light.door.color} distance={light.door.distance} decay={2} />

      <group position={[look.castShiftX, 0, 0]}>
      {studioMode ? (
        <>
          <StudioTuningPreviewProvider>
            {sceneRoot}
          </StudioTuningPreviewProvider>
          <group rotation={[0, look.rootYaw, 0]} position={TITLE_SCENE_BASE_POSITION}>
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
          <group rotation={[0, look.rootYaw, 0]} position={TITLE_SCENE_BASE_POSITION}>
            <TitlePlayer reducedEffects={reducedEffects} outfit={playerOutfit} />
          </group>
        </StudioTuningSnapshotProvider>
      )}
      </group>
      {/* 세팅값은 동결 스냅샷(src/title/studioSnapshot.json)에서 온다 — Firebase 대기 없이 항상 렌더. */}
    </TitleIdleContext.Provider>
    </TitleLookContext.Provider>
  )
}
