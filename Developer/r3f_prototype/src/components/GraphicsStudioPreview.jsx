import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { KaykitPropModel } from './StageObjects/KaykitProps.jsx'
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber'
import { Html, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { PlayerVisual } from './Player.jsx'
import PlayerMesh from './PlayerMesh.jsx'
import { ENEMY_STATS, EnemyVisual, SPAWN_SMOKE_DURATION_MS, SpawnSmokeEffect } from './Enemy.jsx'
import { FloorVisual } from './Floor.jsx'
import {
  BallCart,
  BasketballCluster,
  BasketballHoop,
  ClassroomChair,
  ClassPresidentStudent,
  ClassroomDesk,
  ClassroomSeat,
  TeacherPodium,
  CorridorJanitorCart,
  CorridorLockerBank,
  CorridorLostFoundBoard,
  GymBanner,
  GymBench,
  GymEquipmentSpill,
  GymExitDoor,
  GymMats,
  GymScoreboard,
  TrainingCones,
  UnconsciousStudent,
  KitchenClutter,
  KitchenCookLine,
  KitchenCrateStack,
  KitchenPrepTable,
  KitchenRefrigerator,
  KitchenShelfCart,
  KitchenSinkCounter,
  KitchenTrashBins,
  KitchenTrayRack,
  PressureCauldron,
  StaffroomClutter,
  StaffroomCopier,
  StaffroomDeskIsland,
  StaffroomEntranceDoor,
  StaffroomSpeaker,
  StaffroomViceDesk,
} from './StageObjects/index.js'
import GoldCoin from './GoldCoin.jsx'
import XpTextbook from './XpTextbook.jsx'
import XpOrb from './XpOrb.jsx'
import { LunchModel } from './LunchItems.jsx'
import MiniHealthBar from './MiniHealthBar.jsx'
import MatildaMesh from './MatildaMesh.jsx'
import ProceduralFaceTestZombie from './ProceduralFaceTestZombie.jsx'
import { StageLockModel } from './StageLock.jsx'
import { DancingDoge } from './DogeMesh.jsx'
import EnemyDeathCollapse from './EnemyDeathCollapse.jsx'
import { ENEMY_DEATH_COLLAPSE_STYLES } from '../lib/enemyDeathCollapse.js'
import EnemyProjectileVisual from './EnemyProjectileVisual.jsx'
import TreasureChest from './TreasureChest.jsx'
import EscapePortal from './EscapePortal.jsx'
import { QuestItemMarker } from './QuestWorldLayer.jsx'
import TitleScene3D from './TitleScene3D.jsx'
import { ChargeWarningLine, HitSpark, PickupPop } from './VFXLayer.jsx'
import { PencilModel } from './Weapons/Pencil.jsx'
import { ThirtyCmRulerModel } from './Weapons/SchoolBag.jsx'
import { TumblerModel } from './Weapons/Tumbler.jsx'
import { FlaskModel } from './Weapons/Flask.jsx'
import { BellModel } from './Weapons/Bell.jsx'
import { LightningBoltModel } from './Weapons/StunGun.jsx'
import { OnigiiriModel } from './Weapons/Onigiri.jsx'
import { StrikeVisual } from './Weapons/Starlink.jsx'
import { CompassBladeModel } from './Weapons/CompassBlade.jsx'
import { UmbrellaModel } from './Weapons/UmbrellaGuard.jsx'
import { EraserModel } from './Weapons/EraserBomb.jsx'
import { BoxCutterModel } from './Weapons/BoxCutter.jsx'
import { ChibikoModel } from './Weapons/Chibiko.jsx'
import { HanakoModel } from './Weapons/Hanako.jsx'
import { INUCON_COMPANION_SCALE, InuconModel } from './Weapons/Inucon.jsx'
import { SharkMissileModel, FlameTrail } from './Weapons/SharkMissile.jsx'
import { MissileBody } from './Weapons/Missile.jsx'
import { StudentLanternVisual } from './Weapons/StudentLantern.jsx'
import { CrashExplosionVisual, StarlinkSatelliteModel, ZomlonbiskModel } from './Weapons/StarlinkSatellite.jsx'
import SlteraCar, { SLTERA_TELEGRAPH_MS } from './SlteraCar.jsx'
import NikuoBike from './NikuoBike.jsx'
import { StudioTuningPreviewProvider, applySavedStudioPartTunings, applyStudioTuning, captureStudioPartBaseTransforms, disposeStudioOwnedMaterials, findStudioPartByKey, getStudioTransformProps } from './StudioTunedGroup.jsx'
import { disposeTextureDecals, syncTextureDecals } from './TextureDecal.jsx'
import { snapLocalNormalToFaceAxis } from '../lib/textureDecal.js'
import { getCrashPose } from '../lib/starlinkCrash.js'
import { onProductCanvasCreated } from '../lib/productCanvas.js'

const PLAYER_STUDIO_ARM_ACTIONS = {
  lantern: 'lanternAim',
  lanternFlashlight: 'lanternFlashlight',
}
// Studio 플레이어 아이템 → Player.jsx의 외형 값. `player`는 PlayerMesh 직접 렌더라 여기 없다.
const STUDIO_PLAYER_APPEARANCES = {
  'player-v9': 'v9',
  'player-rosari': 'rosari',
}
const PART_GROUP_OUTLINE_COLOR = 0x7cff00
const STABLE_PART_KEY_PREFIX = 'id:'

function getStableStudioPartKey(root, object) {
  const stablePart = getStableStudioPartObject(root, object)
  return stablePart?.userData?.studioPartId ? `${STABLE_PART_KEY_PREFIX}${stablePart.userData.studioPartId}` : null
}

function getStableStudioPartObject(root, object) {
  let current = object
  while (current && current !== root) {
    if (current.userData?.studioPartId) return current
    current = current.parent
  }
  return null
}

export function getStudioPartKey(root, object) {
  if (!root || !object || object === root) return null
  if (object.userData?.studioNonFocusable || object.userData?.studioRenderOutline || object.userData?.studioPartGroupOutline) return null
  const stableKey = getStableStudioPartKey(root, object)
  if (stableKey) return stableKey

  const path = []
  let current = object
  while (current && current !== root) {
    const parent = current.parent
    if (!parent) return null
    const index = parent.children.indexOf(current)
    if (index < 0) return null
    path.unshift(index)
    current = parent
  }

  return current === root ? path.join('.') : null
}

// 파츠 조회는 StudioTunedGroup의 정본 하나만 쓴다. 예전에는 미리보기와 런타임이 각자
// 구현을 들고 있어 한쪽만 고쳐지는 드리프트가 실제로 발생했다(런타임에만 offset 재시도가
// 있었다). 여기서는 이름만 유지하고 해석은 정본에 위임한다.
export function findStudioPart(root, key) {
  return findStudioPartByKey(root, key)
}

function getStudioPartLabel(object) {
  return object?.name || object?.parent?.name || object?.geometry?.type || object?.type || 'part'
}

function clearPartGroupOutlines(root) {
  const outlines = []
  root.traverse((object) => {
    if (object.userData.studioPartGroupOutline) outlines.push(object)
  })
  outlines.forEach((outline) => {
    outline.parent?.remove(outline)
    outline.geometry?.dispose()
    const materials = Array.isArray(outline.material)
      ? outline.material
      : outline.material
        ? [outline.material]
        : []
    materials.forEach((material) => material.dispose())
  })
  root.userData.studioPartGroupOutlineKey = ''
}

function stylePartFocusOutline(outline) {
  const materials = Array.isArray(outline.material)
    ? outline.material
    : outline.material
      ? [outline.material]
      : []
  materials.forEach((material) => {
    if (material.color) material.color.setHex(PART_GROUP_OUTLINE_COLOR)
    material.depthTest = false
    material.transparent = true
    material.opacity = 0.9
    material.needsUpdate = true
  })
  outline.renderOrder = 999
}

function createMeshFocusOutline(mesh) {
  const outline = new THREE.LineSegments(
    new THREE.EdgesGeometry(mesh.geometry),
    new THREE.LineBasicMaterial({ color: PART_GROUP_OUTLINE_COLOR }),
  )
  outline.userData.studioPartGroupOutline = true
  outline.userData.studioPartGroupTarget = mesh
  outline.raycast = () => {}
  stylePartFocusOutline(outline)
  mesh.add(outline)
}

function collectFocusableMeshes(part) {
  const meshes = []
  part.traverse((object) => {
    if (!object.isMesh || !object.geometry) return
    if (object.userData.studioPartGroupOutline || object.userData.studioTextureDecal || object.userData.studioRenderOutline) return
    if (object.userData.studioNonFocusable || object.userData.studioNonTunable) return
    meshes.push(object)
  })
  return meshes
}

function createPartFocusOutline(part) {
  collectFocusableMeshes(part).forEach((mesh) => createMeshFocusOutline(mesh))
}

function syncPartGroupOutlines(root, focusedPartKeys) {
  const outlineKeys = focusedPartKeys.length ? focusedPartKeys : []
  const nextKey = outlineKeys.join('|')
  if (root.userData.studioPartGroupOutlineKey === nextKey) return

  clearPartGroupOutlines(root)
  outlineKeys.forEach((key) => {
    const part = findStudioPart(root, key)
    if (!part) return
    createPartFocusOutline(part)
  })
  root.userData.studioPartGroupOutlineKey = nextKey
}

function updatePartGroupOutlines(root) {
  root.traverse((object) => {
    if (!object.userData.studioPartGroupOutline) return
    stylePartFocusOutline(object)
    if (typeof object.update === 'function') object.update()
  })
}

function useApplyStudioTuning(rootRef, itemId, tuning, focusedPartKeys, partTunings, decals, materialTuning = true) {
  // 게임 런타임과 같은 규칙: 첫 프레임 전에 rest 포즈를 base로 확정한다.
  // 이게 없으면 애니메이션이 도는 프리뷰에서 파츠를 처음 만지는 순간의 자세가 base로 굳어,
  // 0을 다시 입력해도 원래 자리로 돌아오지 않는다.
  useLayoutEffect(() => {
    captureStudioPartBaseTransforms(rootRef.current)
  })

  // materialTuning === false mirrors the runtime StudioTunedGroup prop (e.g. Floor.jsx):
  // transforms apply, colors/emissive do not.
  useEffect(() => {
    if (!rootRef.current) return
    if (materialTuning) applyStudioTuning(rootRef.current, tuning)
    applySavedStudioPartTunings(rootRef.current, itemId, partTunings, { materialTuning })
    syncPartGroupOutlines(rootRef.current, focusedPartKeys)
    updatePartGroupOutlines(rootRef.current)
    syncTextureDecals(rootRef.current, decals)
  }, [rootRef, itemId, tuning, focusedPartKeys, partTunings, decals, materialTuning])

  // Layout cleanup runs while the item subtree is still attached (StudioScene is keyed
  // by item id, so a switch unmounts it). A passive cleanup ran after R3F had detached
  // the old item and leaked its material clones and decal textures.
  useLayoutEffect(() => {
    const root = rootRef.current
    return () => {
      disposeTextureDecals(root)
      disposeStudioOwnedMaterials(root)
    }
  }, [rootRef, itemId])

  // Priority -1 runs before the models' own animation frames (priority 0), the same
  // order as the game (Studio apply, then animation). Running after them froze
  // animated tuned parts on the first item shown.
  useFrame(() => {
    if (!rootRef.current) return
    if (materialTuning) applyStudioTuning(rootRef.current, tuning)
    applySavedStudioPartTunings(rootRef.current, itemId, partTunings, { materialTuning })
    syncPartGroupOutlines(rootRef.current, focusedPartKeys)
    updatePartGroupOutlines(rootRef.current)
    // 애니메이션/리마운트로 파트가 교체되면 데칼이 유실되므로 매 프레임 재검증(같은 입력이면 no-op)
    syncTextureDecals(rootRef.current, decals)
  }, -1)
}

// R3F applies the Canvas camera prop only once, so switching items kept the first
// item's position/fov/near/far (e.g. far 30 clipped the floor). Re-apply per frame preset.
function PreviewCameraSync({ camera: preset }) {
  const camera = useThree((state) => state.camera)
  const [px, py, pz] = preset.position
  useLayoutEffect(() => {
    camera.position.set(px, py, pz)
    camera.fov = preset.fov
    camera.near = preset.near
    camera.far = preset.far
    camera.updateProjectionMatrix()
  }, [camera, px, py, pz, preset.fov, preset.near, preset.far])
  return null
}

function StudioOrbitControls({ frame }) {
  return (
    <OrbitControls
      makeDefault
      target={frame.target}
      enablePan
      screenSpacePanning
      mouseButtons={{
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: THREE.MOUSE.PAN,
      }}
      minDistance={frame.minDistance ?? 1.2}
      maxDistance={frame.maxDistance ?? 14}
    />
  )
}

function ImagePlane({ src }) {
  const texture = useLoader(THREE.TextureLoader, src)
  texture.colorSpace = THREE.SRGBColorSpace
  return (
    <mesh position={[0, 1.1, 0]}>
      <planeGeometry args={[2.4, 2.4]} />
      <meshBasicMaterial map={texture} transparent side={THREE.DoubleSide} />
    </mesh>
  )
}

function StudioVfxPreview({ type }) {
  // 스폰 연기는 800ms 일회성이라 선택 직후 한 번 피고 끝난다 — 튜닝할 수가 없다.
  // 다른 VFX가 life 120000으로 살려두는 것과 같은 이유로, 여기서는 주기적으로 리마운트한다.
  const [replay, setReplay] = useState(0)
  useEffect(() => {
    if (type !== 'spawnSmoke') return undefined
    const timer = setInterval(() => setReplay((n) => n + 1), SPAWN_SMOKE_DURATION_MS + 120)
    return () => clearInterval(timer)
  }, [type])

  const event = useMemo(() => {
    const startMs = performance.now()
    if (type === 'chargeWarning') {
      return { id: 'studio-charge-warning', x: 0, z: -2.25, angle: 0, length: 4.5, width: 0.9, life: 120000, startMs }
    }
    if (type === 'pickupPop') {
      return { id: 'studio-pickup-pop', x: 0, y: 0.18, z: 0, life: 120000, startMs }
    }
    return { id: 'studio-hit-spark', x: 0, y: 0.8, z: 0, life: 120000, startMs, baseScale: 0.28, growScale: 0.08 }
  }, [type])

  const onDone = () => {}

  // 스폰 연기는 크기에 따라 구현이 갈린다(Enemy.jsx의 isBigSpawnSmoke). 0.65 하나만 띄우면
  // 빌보드 쪽만 보여서 큰 몬스터용 3D 연기는 스튜디오에서 영영 확인할 수 없다. 둘 다 띄운다.
  if (type === 'spawnSmoke') {
    return (
      <>
        <SpawnSmokeEffect key={`billboard-${replay}`} position={[-0.9, 0, 0]} visualScale={0.65} />
        <SpawnSmokeEffect key={`big-${replay}`} position={[1.1, 0, 0]} visualScale={0.889} />
      </>
    )
  }
  if (type === 'chargeWarning') return <ChargeWarningLine event={event} onDone={onDone} />
  if (type === 'pickupPop') return <PickupPop event={event} onDone={onDone} />
  return <HitSpark event={event} onDone={onDone} />
}

function PickupPreview({ type }) {
  if (type === 'goldCoin') {
    return <GoldCoin id="studio-gold" pos={[0, 0.2, 0]} value={1} onCollect={() => {}} />
  }
  if (type === 'xpTextbook') {
    return <XpTextbook id="studio-book" pos={[0, 0, 0]} value={5} onCollect={() => {}} />
  }
  if (type === 'xpOrb') {
    return <XpOrb id={17} pos={[0, 0.15, 0]} xp={1} onCollect={() => {}} />
  }
  if (type === 'lunchMilk') {
    return <LunchModel kind="milk" />
  }
  return <LunchModel kind="meal" />
}

function WeaponModelPreview({ type }) {
  const chibikoAttackPhase = useRef(0)

  if (type === 'pencil') return <PencilModel />
  if (type === 'ruler') return <ThirtyCmRulerModel />
  if (type === 'tumbler') return <TumblerModel />
  if (type === 'scienceFlask') return <FlaskModel />
  if (type === 'bell') return <BellModel />
  if (type === 'stunGun') return <LightningBoltModel />
  if (type === 'onigiri') return <OnigiiriModel />
  if (type === 'starlink') return <StrikeVisual x={0} z={0} age={180} />
  if (type === 'compass') return <CompassBladeModel />
  if (type === 'umbrella') return <UmbrellaModel openProgress={1} spin={0} />
  if (type === 'eraser') return <EraserModel />
  if (type === 'boxCutter') return <BoxCutterModel />
  if (type === 'chibiko') {
    return (
      <group scale={[0.255, 0.255, 0.255]}>
        <ChibikoModel attackPhaseRef={chibikoAttackPhase} />
      </group>
    )
  }
  if (type === 'hanako') {
    return (
      <group scale={[0.255, 0.255, 0.255]}>
        <HanakoModel />
      </group>
    )
  }
  if (type === 'inucon') {
    return (
      // 게임(InuconWeapon)과 같은 배율. 예전 0.265는 스튜디오에서만 작게 보였다.
      <group scale={[INUCON_COMPANION_SCALE, INUCON_COMPANION_SCALE, INUCON_COMPANION_SCALE]}>
        <InuconModel />
      </group>
    )
  }
  if (type === 'guidedMissile') return <MissileBody />
  if (type === 'sharkMissile') {
    return (
      <>
        <SharkMissileModel />
        <FlameTrail />
      </>
    )
  }
  if (type === 'studentLantern') return <StudentLanternVisual />
  return null
}

export function getPreviewFrame(item) {
  if (item.previewKind === 'titleScene') {
    return {
      camera: { position: [0, 6.8, 11.8], fov: 34, near: 0.1, far: 100 },
      target: [0, 1.6, 0],
    }
  }
  if (item.previewKind === 'player') {
    return {
      // 게임과 같은 정면축(x=0), 30° 화각, 45° 내려보기. 거리만 편집용으로 축소한다.
      camera: { position: [0, 2.2, 2.2], fov: 30, near: 0.01, far: 30 },
      target: [0, 0, 0],
      minDistance: 0.8,
      maxDistance: 12,
    }
  }
  if (item.previewKind === 'stageLock') {
    return {
      camera: { position: [1.8, 1.55, 2.8], fov: 34, near: 0.01, far: 30 },
      target: [0, 0.4, 0],
      minDistance: 0.35,
      maxDistance: 8,
    }
  }
  if (item.previewKind === 'floor') {
    return {
      camera: { position: [0, 17, 17], fov: 30, near: 0.1, far: 120 },
      target: [0, 0, 0],
      minDistance: 8,
      maxDistance: 80,
    }
  }
  if (item.previewKind === 'pickup') {
    return {
      camera: { position: [0.65, 0.52, 0.92], fov: 30, near: 0.01, far: 20 },
      target: [0, 0.18, 0],
      minDistance: 0.18,
      maxDistance: 4,
    }
  }
  if (item.previewKind === 'weaponModel') {
    return {
      camera: { position: [1.4, 1.05, 1.8], fov: 34, near: 0.01, far: 30 },
      target: [0, 0.18, 0],
      minDistance: 0.3,
      maxDistance: 8,
    }
  }
  if (item.previewKind === 'vfx') {
    return {
      camera: { position: [1.25, 1.1, 2.0], fov: 34, near: 0.01, far: 30 },
      target: [0, 0.35, 0],
      minDistance: 0.35,
      maxDistance: 8,
    }
  }
  if (item.previewKind === 'projectile') {
    return {
      camera: { position: [0.42, 0.34, 0.62], fov: 28, near: 0.01, far: 10 },
      target: [0, 0, 0],
      minDistance: 0.08,
      maxDistance: 3,
    }
  }
  if (item.previewKind === 'matilda') {
    return {
      camera: { position: [2.4, 2.5, 4.2], fov: 34, near: 0.01, far: 30 },
      target: [0, 0.9, 0],
      minDistance: 0.8,
      maxDistance: 9,
    }
  }
  if (item.previewKind === 'doge') {
    return {
      camera: { position: [1.4, 1.3, 2.3], fov: 34, near: 0.01, far: 30 },
      target: [0, 0.6, 0],
      minDistance: 0.5,
      maxDistance: 8,
    }
  }
  if (item.previewKind === 'starlinkSatellite') {
    return {
      camera: { position: [1.9, 1.5, 2.4], fov: 34, near: 0.01, far: 30 },
      target: [0, 0.35, 0],
      minDistance: 0.5,
      maxDistance: 9,
    }
  }
  if (item.previewKind === 'starlinkCrash') {
    return {
      camera: { position: [2.6, 2.1, 4.0], fov: 36, near: 0.01, far: 40 },
      target: [0, 0.75, 0],
      minDistance: 0.8,
      maxDistance: 10,
    }
  }
  if (item.previewKind === 'slteraCar') {
    return {
      camera: { position: [3.6, 2.6, 4.4], fov: 36, near: 0.05, far: 60 },
      target: [0, 0.5, 0],
      minDistance: 1.6,
      maxDistance: 14,
    }
  }
  if (item.previewKind === 'nikuoBike') {
    return {
      camera: { position: [2.6, 1.9, 3.2], fov: 36, near: 0.05, far: 40 },
      target: [0, 0.7, 0],
      minDistance: 1.0,
      maxDistance: 10,
    }
  }
  if (item.previewKind === 'zomlonbisk') {
    return {
      camera: { position: [1.7, 1.7, 3.0], fov: 34, near: 0.01, far: 30 },
      target: [0, 0.6, 0],
      minDistance: 0.6,
      maxDistance: 9,
    }
  }
  if (item.previewKind === 'healthBar') {
    return {
      camera: { position: [0.8, 0.9, 1.4], fov: 34, near: 0.01, far: 20 },
      target: [0, 0.8, 0],
      minDistance: 0.4,
      maxDistance: 5,
    }
  }
  if (item.previewKind === 'enemyCollapse') {
    return {
      camera: { position: [2.4, 2.0, 3.7], fov: 36, near: 0.05, far: 40 },
      target: [0, 0.58, 0],
      minDistance: 1.2,
      maxDistance: 8,
    }
  }
  return {
    camera: { position: [4, 3.2, 5.6], fov: 38, near: 0.1, far: 100 },
    target: [0, 0.8, 0],
    minDistance: 1.2,
    maxDistance: 14,
  }
}

// Sltera 미리보기: 평시 1.6초 뒤 예고(1,400ms) 맥동을 반복해 꼬리 라이트바·헤드램프를 보여 준다.
const SLTERA_PREVIEW_IDLE_MS = 1600
function SlteraCarPreview() {
  const telegraphRef = useRef(-1)
  useFrame((state) => {
    const t = (state.clock.elapsedTime * 1000) % (SLTERA_PREVIEW_IDLE_MS + SLTERA_TELEGRAPH_MS)
    telegraphRef.current = t < SLTERA_PREVIEW_IDLE_MS ? -1 : (t - SLTERA_PREVIEW_IDLE_MS) / SLTERA_TELEGRAPH_MS
  })
  // 시그니처인 꼬리 라이트바가 기본 카메라 쪽을 보도록 3/4 뒷모습으로 놓는다(궤도 회전으로 앞모습도 볼 수 있다).
  return (
    <group rotation={[0, -2.1, 0]}>
      <SlteraCar telegraphRef={telegraphRef} />
    </group>
  )
}

function RenderPreviewItem({ item }) {
  const movingRef = useRef(false)
  const playerRef = useRef(null)
  const [deathReplayKey, setDeathReplayKey] = useState(0)
  const [crashReplayKey, setCrashReplayKey] = useState(0)

  useEffect(() => {
    if (item.previewKind !== 'enemyCollapse') return undefined
    const timer = window.setInterval(() => setDeathReplayKey((key) => key + 1), 920)
    return () => window.clearInterval(timer)
  }, [item.previewKind])

  useEffect(() => {
    if (item.previewKind !== 'starlinkCrash') return undefined
    const timer = window.setInterval(() => setCrashReplayKey((key) => key + 1), 33)
    return () => window.clearInterval(timer)
  }, [item.previewKind])

  if (item.previewKind === 'player') {
    if (item.id === 'player') return <PlayerMesh groupRef={playerRef} movingRef={movingRef} previewArmAction={PLAYER_STUDIO_ARM_ACTIONS[item.animation] ?? null} />
    // 외형을 명시로 넘긴다. 예전에는 여기서 아무것도 넘기지 않아 player 이외의 모든
    // 플레이어 아이템이 V9로 떨어졌다 — Studio에서 다른 외형을 고르고 V9를 조정하는 상태다.
    // 미등록 itemId는 resolvePlayerAppearance의 DEV 경고로 드러난다.
    return <PlayerVisual meshGroup={playerRef} movingRef={movingRef} hp={100} maxHp={100} previewArmAction={PLAYER_STUDIO_ARM_ACTIONS[item.animation] ?? null} comparisonModel={STUDIO_PLAYER_APPEARANCES[item.id] ?? item.id} />
  }
  if (item.previewKind === 'zombie') {
    return <EnemyVisual type={item.zombieType} animPhase={item.animation ?? 'normal'} hp={ENEMY_STATS[item.zombieType]?.hp} forceMesh bossFaceRecipe={item.bossFaceRecipe} />
  }
  if (item.previewKind === 'proceduralFaceZombie') {
    return <ProceduralFaceTestZombie />
  }
  if (item.previewKind === 'matilda') {
    return <MatildaMesh movementPose={item.animation === 'charge'} />
  }
  if (item.previewKind === 'doge') {
    // 파트 편집 중에는 정지 포즈로 고정해 base 캡처가 rest 포즈 기준으로 안정되게 한다
    return <DancingDoge dance="twist" />
  }
  if (item.previewKind === 'stageObject' && item.objectType === 'classroomDesk') {
    return <ClassroomDesk variant={item.variant} />
  }
  if (item.previewKind === 'stageObject' && item.objectType === 'classroomSeat') return <ClassroomSeat variant={item.variant} />
  if (item.previewKind === 'stageObject' && item.objectType === 'teacherPodium') return <TeacherPodium />
  if (item.previewKind === 'stageObject' && item.objectType === 'classroomChair') {
    return <ClassroomChair variant={item.variant} />
  }
  if (item.previewKind === 'stageObject' && item.objectType === 'unconsciousStudent') {
    return <UnconsciousStudent variant={item.variant} />
  }
  if (item.previewKind === 'stageObject' && item.objectType === 'classPresidentStudent') {
    return <ClassPresidentStudent variant={item.variant} />
  }
  if (item.previewKind === 'treasureChest') return <TreasureChest id="studio-treasure-chest" position={[0, 0, 0]} onOpen={() => {}} />
  if (item.previewKind === 'escapePortal') return <EscapePortal stageId="stage1" />
  if (item.previewKind === 'questItem') return <QuestItemMarker position={[0, 0, 0]} visualKind={item.questVisualKind} />
  if (item.previewKind === 'stageLock') {
    return <StageLockModel />
  }
  if (item.previewKind === 'stageObject' && item.objectType === 'corridorLockerBank') return <CorridorLockerBank />
  if (item.previewKind === 'stageObject' && item.objectType === 'corridorJanitorCart') return <CorridorJanitorCart />
  if (item.previewKind === 'stageObject' && item.objectType === 'corridorLostFoundBoard') return <CorridorLostFoundBoard />
  if (item.previewKind === 'stageObject' && item.objectType === 'basketballHoop') return <BasketballHoop />
  if (item.previewKind === 'stageObject' && item.objectType === 'basketballBallCart') return <BallCart />
  if (item.previewKind === 'stageObject' && item.objectType === 'basketballCluster') return <BasketballCluster />
  if (item.previewKind === 'stageObject' && item.objectType === 'gymBench') return <GymBench />
  if (item.previewKind === 'stageObject' && item.objectType === 'gymTrainingCones') return <TrainingCones />
  if (item.previewKind === 'stageObject' && item.objectType === 'gymMats') return <GymMats />
  if (item.previewKind === 'stageObject' && item.objectType === 'gymScoreboard') return <GymScoreboard />
  if (item.previewKind === 'stageObject' && item.objectType === 'gymBanner') return <GymBanner />
  if (item.previewKind === 'stageObject' && item.objectType === 'gymExitDoor') return <GymExitDoor />
  if (item.previewKind === 'stageObject' && item.objectType === 'gymEquipmentSpill') return <GymEquipmentSpill />
  if (item.previewKind === 'stageObject' && item.objectType === 'kitchenPrepTable') return <KitchenPrepTable variant={item.variant} />
  if (item.previewKind === 'stageObject' && item.objectType === 'kitchenCookLine') return <KitchenCookLine />
  if (item.previewKind === 'stageObject' && item.objectType === 'kitchenSinkCounter') return <KitchenSinkCounter />
  if (item.previewKind === 'stageObject' && item.objectType === 'kitchenRefrigerator') return <KitchenRefrigerator open />
  if (item.previewKind === 'stageObject' && item.objectType === 'kitchenTrayRack') return <KitchenTrayRack />
  if (item.previewKind === 'stageObject' && item.objectType === 'kitchenShelfCart') return <KitchenShelfCart />
  if (item.previewKind === 'stageObject' && item.objectType === 'kitchenTrashBins') return <KitchenTrashBins variant={item.variant} />
  if (item.previewKind === 'stageObject' && item.objectType === 'kitchenCrateStack') return <KitchenCrateStack />
  if (item.previewKind === 'stageObject' && item.objectType === 'kitchenClutter') return <KitchenClutter variant={item.variant} />
  if (item.previewKind === 'stageObject' && item.objectType === 'pressureCauldron') return <PressureCauldron />
  // 교무실(stage5) 프랍 6종 — 런타임과 같은 컴포넌트(StaffroomProps.jsx).
  if (item.previewKind === 'stageObject' && item.objectType === 'staffroomDeskIsland') return <StaffroomDeskIsland variant={item.variant} />
  if (item.previewKind === 'stageObject' && item.objectType === 'staffroomViceDesk') return <StaffroomViceDesk />
  if (item.previewKind === 'stageObject' && item.objectType === 'staffroomCopier') return <StaffroomCopier variant={item.variant} />
  if (item.previewKind === 'stageObject' && item.objectType === 'staffroomEntranceDoor') return <StaffroomEntranceDoor />
  if (item.previewKind === 'stageObject' && item.objectType === 'staffroomSpeaker') return <StaffroomSpeaker />
  if (item.previewKind === 'stageObject' && item.objectType === 'staffroomClutter') return <StaffroomClutter variant={item.variant} />
  // KayKit Furniture Bits 프랍 — 런타임 묶음과 같은 레시피·Studio 파츠 경로(KaykitProps.jsx).
  if (item.previewKind === 'kaykitProp') return <KaykitPropModel kind={item.kaykitKind} variant={item.variant} />
  if (item.previewKind === 'pickup') {
    return <PickupPreview type={item.pickupType} />
  }
  if (item.previewKind === 'floor') {
    return <FloorVisual stageId={item.stageId} />
  }
  if (item.previewKind === 'image') {
    return <ImagePlane src={item.assetUrl} />
  }
  if (item.previewKind === 'weaponModel') {
    return <WeaponModelPreview type={item.weaponType} />
  }
  if (item.previewKind === 'starlinkSatellite') {
    return (
      <group position={[0, 0.35, 0]}>
        <StarlinkSatelliteModel />
      </group>
    )
  }
  if (item.previewKind === 'starlinkCrash') {
    const t = (crashReplayKey % 24) / 23
    if (item.crashPhase === 'impact') return <CrashExplosionVisual x={0} z={0} t={t} />

    const pose = getCrashPose({ x: 0, z: 0 }, t)
    return (
      <group position={[pose.x, pose.y, pose.z]} rotation={[pose.tilt, pose.spin, pose.tilt * 0.6]}>
        <StarlinkSatelliteModel />
      </group>
    )
  }
  if (item.previewKind === 'slteraCar') {
    return <SlteraCarPreview />
  }
  if (item.previewKind === 'nikuoBike') {
    // 3/4 앞모습, 바퀴는 천천히 돈다(헤드램프 켜짐).
    return (
      <group rotation={[0, 0.6, 0]}>
        <NikuoBike speed={2.5} />
      </group>
    )
  }
  if (item.previewKind === 'zomlonbisk') {
    return (
      <group position={[0, 0.57, 0]}>
        <ZomlonbiskModel running />
      </group>
    )
  }
  if (item.previewKind === 'vfx') {
    return <StudioVfxPreview type={item.vfxType} />
  }
  if (item.previewKind === 'projectile') {
    return <EnemyProjectileVisual />
  }
  if (item.previewKind === 'enemyCollapse') {
    const index = item.deathStyleIndex ?? deathReplayKey % ENEMY_DEATH_COLLAPSE_STYLES.length
    const style = item.deathStyle ?? ENEMY_DEATH_COLLAPSE_STYLES[index]
    return (
      <>
        <EnemyDeathCollapse
          key={`${deathReplayKey}-${style}`}
          id={`studio-${style}`}
          type="E01"
          position={[0, 0.58, 0]}
          visualScale={1.15}
          styleOverride={style}
          onDone={() => {}}
        />
        <Html center position={[0, 1.95, 0]} style={{ pointerEvents: 'none' }}>
          <div
            data-testid="death-style-label"
            style={{
              minWidth: 170,
              padding: '6px 9px',
              border: '2px solid #f2eee5',
              borderRadius: 6,
              background: 'rgba(18, 18, 16, 0.86)',
              color: '#f7f0dc',
              fontSize: 13,
              fontWeight: 900,
              textAlign: 'center',
              whiteSpace: 'nowrap',
            }}
          >
            {index + 1}/{ENEMY_DEATH_COLLAPSE_STYLES.length} {style}
          </div>
        </Html>
      </>
    )
  }
  if (item.previewKind === 'healthBar') {
    return (
      <group position={[0, 0.8, 0]}>
        <MiniHealthBar current={42} max={70} width={1.55} height={0.24} y={0} />
      </group>
    )
  }
  return null
}

// 더블클릭 면 법선 → 파트 로컬 축 스냅용 스크래치 (매 클릭 할당 방지)
const _faceWorldNormal = new THREE.Vector3()
const _facePartInverse = new THREE.Matrix4()

// raycast 피격 면의 법선(피격 메시 로컬)을 파트 로컬 공간으로 옮겨 축으로 스냅한다.
function getDoubleClickFaceAxis(event, part) {
  const faceNormal = event.face?.normal
  if (!faceNormal || !part || !event.object?.matrixWorld) return null
  _faceWorldNormal.copy(faceNormal).transformDirection(event.object.matrixWorld)
  part.updateWorldMatrix?.(true, false)
  _facePartInverse.copy(part.matrixWorld).invert()
  _faceWorldNormal.transformDirection(_facePartInverse)
  return snapLocalNormalToFaceAxis(_faceWorldNormal)
}

function StudioScene({ selectedItem, tuning, frame, focusedPartKeys, partTunings, decals, onPartFocus }) {
  const rootRef = useRef(null)
  const transform = getStudioTransformProps(tuning)
  const item = selectedItem.previewKind === 'player' || selectedItem.previewKind === 'zombie' || selectedItem.previewKind === 'matilda'
    ? { ...selectedItem, animation: tuning.animation }
    : selectedItem

  useApplyStudioTuning(rootRef, selectedItem.id, tuning, focusedPartKeys, partTunings, decals, selectedItem.materialTuning !== false)

  const handlePartDoubleClick = (event) => {
    const key = getStudioPartKey(rootRef.current, event.object)
    if (!key) return
    const part = findStudioPart(rootRef.current, key)
    event.stopPropagation()
    onPartFocus?.({
      key,
      label: getStudioPartLabel(part ?? event.object),
      additive: Boolean(event.shiftKey || event.nativeEvent?.shiftKey),
      faceAxis: getDoubleClickFaceAxis(event, part ?? event.object),
    })
  }

  if (selectedItem.previewKind === 'titleScene') {
    return (
      <>
        <TitleScene3D studioGroupRef={rootRef} studioTuning={tuning} />
      </>
    )
  }

  return (
    <>
      <ambientLight intensity={0.38} color={0x6d6780} />
      {/* Same lights as Game.jsx: the game key light stopped casting shadows in 064a121a. */}
      <directionalLight
        position={[-10, 22, 12]}
        intensity={3.2}
      />
      <directionalLight position={[10, 12, -10]} intensity={0.85} color={0xffe2b0} />
      <group ref={rootRef} scale={transform.scale} position={transform.position} rotation={transform.rotation} onDoubleClick={handlePartDoubleClick}>
        <RenderPreviewItem item={item} />
      </group>
      <StudioOrbitControls frame={frame} />
    </>
  )
}

export default function GraphicsStudioPreview({ selectedItem, tuning, focusedPartKeys = [], partTunings = {}, decals = [], onPartFocus = null, backgroundColor = '#171817' }) {
  const frame = getPreviewFrame(selectedItem)

  return (
    <Canvas
      camera={frame.camera}
      gl={{ stencil: true, antialias: true }}
      onCreated={onProductCanvasCreated}
      shadows
      style={{ width: '100%', height: '100%', background: backgroundColor }}
    >
      <StudioTuningPreviewProvider>
        <color attach="background" args={[backgroundColor]} />
        <PreviewCameraSync camera={frame.camera} />
        <StudioScene
          key={selectedItem.id}
          selectedItem={selectedItem}
          tuning={tuning}
          frame={frame}
          focusedPartKeys={focusedPartKeys}
          partTunings={partTunings}
          decals={decals}
          onPartFocus={onPartFocus}
        />
      </StudioTuningPreviewProvider>
    </Canvas>
  )
}
