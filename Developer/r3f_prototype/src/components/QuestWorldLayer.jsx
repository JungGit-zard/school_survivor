import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Billboard } from '@react-three/drei'
import * as THREE from 'three'
import { useGameStore } from '../store/useGameStore.js'
import { getStageBounds } from '../lib/stageConfig.js'
import { getStageQuestDefinitions } from '../lib/quests.js'
import { t } from '../lib/i18n.js'
import { usePlayingFrame } from '../lib/usePlayingFrame.js'
import { playerPos } from '../lib/refs.js'
import { VFX_BURST, spawnVfxBurst } from '../lib/vfxBursts.js'
import { getCachedToonMat } from '../lib/toon.js'
import { createMaterialStubs, registerPrewarm } from '../lib/runtimePrewarm.js'
import { getStageObjectFootprint } from './StageObjects/stageObjectColliders.js'
import { getStageObjectPlacements } from './StageObjects/stageObjectPlacements.js'
import StudioTunedGroup, {
  composeStudioPartPosition,
  composeStudioPartRotation,
} from './StudioTunedGroup.jsx'

export const QUEST_ITEM_INTERACTION_RADIUS = 0.82

export const QUEST_ITEM_STYLE = Object.freeze({
  book: { color: 0xe85c9b, shape: 'book' },
  'red-book': { color: 0xc92f38, shape: 'red-book' },
  'attendance-sheet': { color: 0xf1e0ae, shape: 'sheet' },
  bandage: { color: 0xf4f0de, shape: 'bandage' },
  key: { color: 0xd6af43, shape: 'key' },
  whistle: { color: 0xdd4f56, shape: 'whistle' },
  fuse: { color: 0xffa83b, shape: 'fuse' },
  list: { color: 0x85c7d8, shape: 'sheet' },
  valve: { color: 0xd94b3f, shape: 'valve' },
})

function targetTypes(target = {}) {
  return [target.type, ...(target.fallbackTypes ?? [])].filter(Boolean)
}

function getPlacementRotationY(placement = {}) {
  return Array.isArray(placement.rotation) ? placement.rotation[1] ?? 0 : placement.rotation ?? 0
}

function getPlacementScale(placement = {}) {
  return Array.isArray(placement.scale) ? placement.scale : [placement.scale ?? 1, placement.scale ?? 1, placement.scale ?? 1]
}

export function getQuestSurfacePosition(placement, localPosition) {
  const [scaleX, scaleY, scaleZ] = getPlacementScale(placement)
  const [localX, localY, localZ] = localPosition
  const yaw = getPlacementRotationY(placement)
  const scaledX = localX * scaleX
  const scaledZ = localZ * scaleZ
  const [x, y = 0, z] = placement.position

  return [
    x + scaledX * Math.cos(yaw) + scaledZ * Math.sin(yaw),
    y + localY * scaleY,
    z - scaledX * Math.sin(yaw) + scaledZ * Math.cos(yaw),
  ]
}

// placementId is authoritative. Type fallbacks keep authored quests usable when
// Firebase Graphics Studio replaces a prop layout.
export function resolveQuestTargetPlacement(target, placements = []) {
  if (target?.placementId) {
    const exact = placements.find(({ id }) => (
      id === target.placementId || id.startsWith(`${target.placementId}-copy-`)
    ))
    if (exact) return exact
  }
  for (const type of targetTypes(target)) {
    const byType = placements.find((placement) => placement.type === type)
    if (byType) return byType
  }
  return null
}

function hashUnit(value) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) / 4294967296
}

export function getQuestFallbackPosition(stageId, questId) {
  const { halfX, halfZ } = getStageBounds(stageId)
  const inset = 1.4
  const angle = hashUnit(`${stageId}:${questId}`) * Math.PI * 2
  return [
    Math.cos(angle) * Math.max(0, halfX - inset),
    0.18,
    Math.sin(angle) * Math.max(0, halfZ - inset),
  ]
}

// The resolved location is placed just outside a collider AABB, rather than in
// its centre, so collecting an item never requires clipping a solid prop.
export function getQuestTargetPosition(stageId, questId, target, placements = []) {
  const placement = resolveQuestTargetPlacement(target, placements)
  if (!placement) {
    return {
      position: getQuestFallbackPosition(stageId, questId),
      sourceId: `${questId}:fallback`,
      placement: null,
    }
  }

  const [x, y = 0, z] = placement.position
  if (target?.surface?.localPosition) {
    return {
      position: getQuestSurfacePosition(placement, target.surface.localPosition),
      rotationY: getPlacementRotationY(placement),
      sourceId: placement.id,
      placement,
    }
  }
  const footprint = getStageObjectFootprint(placement)
  if (!footprint) {
    return {
      position: [x, y + 0.2, z],
      sourceId: placement.id,
      placement,
    }
  }

  const distance = Math.hypot(footprint.x, footprint.z) || 1
  const offsetX = (footprint.x / distance) * (footprint.halfX + 0.38)
  const offsetZ = (footprint.z / distance) * (footprint.halfZ + 0.38)
  return {
    position: [footprint.x + offsetX, y + 0.22, footprint.z + offsetZ],
    sourceId: placement.id,
    placement,
  }
}


export function getQuestNoticeMarkerPosition(stageId, questId, target, placements = []) {
  const placement = resolveQuestTargetPlacement(target, placements)
  if (!placement) {
    const fallback = getQuestFallbackPosition(stageId, `${questId}:notice`)
    return { position: [fallback[0], fallback[1] + 2.05, fallback[2]], sourceId: `${questId}:notice-fallback`, placement: null }
  }
  const [x, y = 0, z] = placement.position
  // 기준 소품에서 멀리 놓인 물건(스8 — quests.js noticeAtItem)은 표시를 소품이 아니라 물건 바로 위에 띄운다. 이 필드가 없는 스1~7은 그대로.
  if (target?.noticeAtItem) {
    const [itemX, , itemZ] = getQuestTargetPosition(stageId, questId, target, placements).position
    return { position: [itemX, y + 2.15, itemZ], sourceId: placement.id, placement }
  }
  return {
    position: [x, y + 2.15, z],
    sourceId: placement.id,
    placement,
  }
}

export function getQuestNoticeMarkers(stageId, quests = [], questProgress = {}, placements = []) {
  const markers = []
  for (const quest of quests) {
    const status = questProgress?.[quest.id]?.status
    if (status === 'undiscovered') {
      markers.push({
        quest,
        kind: 'available',
        symbol: '!',
        color: 0xffd84a,
        target: getQuestNoticeMarkerPosition(stageId, quest.id, quest.giver, placements),
      })
    } else if (status === 'active') {
      markers.push({
        quest,
        kind: 'objective',
        symbol: '?',
        color: 0x66d9ff,
        target: getQuestNoticeMarkerPosition(stageId, quest.id, quest.itemTarget, placements),
      })
    } else if (status === 'item-acquired') {
      markers.push({
        quest,
        kind: quest.completion.kind === 'install' ? 'install' : 'return',
        symbol: '?',
        color: 0x66d9ff,
        target: getQuestNoticeMarkerPosition(stageId, quest.id, quest.completion, placements),
      })
    }
  }
  return markers
}

export function isQuestInteractionInRange(playerX, playerZ, position, radius = QUEST_ITEM_INTERACTION_RADIUS) {
  const dx = playerX - position[0]
  const dz = playerZ - position[2]
  return dx * dx + dz * dz <= radius * radius
}

export function getQuestWorldInteraction({
  playerX,
  playerZ,
  itemTargets,
  completionTargets,
  questProgress,
}) {
  for (const { quest, target } of itemTargets) {
    if (questProgress?.[quest.id]?.status === 'active'
      && isQuestInteractionInRange(playerX, playerZ, target.position)) {
      return { type: 'collect', quest, target }
    }
  }
  for (const { quest, target } of completionTargets) {
    if (questProgress?.[quest.id]?.status === 'item-acquired'
      && isQuestInteractionInRange(playerX, playerZ, target.position)) {
      return { type: 'complete', quest, target }
    }
  }
  return null
}

export function markQuestActionHandled(handledIds, key, actionResult) {
  if (actionResult !== true) return false
  handledIds.add(key)
  return true
}


// 2026-12-20 (AUDIT gap 17): no PBR (standard) material in gameplay. The symbol was a lit physically-based
// material with emissive 1.55 and no tone mapping, so it rendered almost flat and saturated. It is now an
// unlit basic colour at emissive 1.55 plus the average lit share, cached per colour. transparent (opacity 1)
// like the blue bubble, so it shares that already-warm program: nothing compiles when a marker appears mid-run.
export const QUEST_NOTICE_SYMBOL_BRIGHTNESS = 2.2
const _questSymbolMaterials = new Map()
export function getQuestNoticeSymbolMaterial(color) {
  let material = _questSymbolMaterials.get(color)
  if (!material) {
    material = new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true })
    material.color.set(color).multiplyScalar(QUEST_NOTICE_SYMBOL_BRIGHTNESS)
    material.name = 'quest-notice-symbol'
    _questSymbolMaterials.set(color, material)
  }
  return material
}

function QuestNoticeSymbolMaterial({ color }) {
  return <primitive object={getQuestNoticeSymbolMaterial(color)} attach="material" />
}

// 2026-12-18: 노란 빛무리가 밝은 바닥에서 크림색 얼룩으로 떠 "!"가 안 읽혔다 → 꼬리 달린 파란 말풍선.
// 반투명 원판은 바닥의 공격 범위처럼 읽혔다 → 불투명하고 작게, 꼬리로 "말 걸기"임을 알린다(한 메시, 테두리 없음).
const QUEST_BUBBLE_GEOMETRY = (() => {
  const r = 0.72
  const shape = new THREE.Shape()
  const from = -Math.PI / 2 + 0.3
  shape.absarc(0, 0, r, from, from + Math.PI * 2 - 0.6, false)
  shape.lineTo(0, -r - 0.42)
  shape.closePath()
  return new THREE.ShapeGeometry(shape, 24)
})()

function QuestNoticeGlow() {
  return (
    <group name="quest-notice-symbol-glow">
      <mesh position={[0, 0.02, -0.25]} geometry={QUEST_BUBBLE_GEOMETRY} dispose={null}>
        <meshBasicMaterial color={0x1f6fd6} transparent toneMapped={false} />{/* 불투명 1 — transparent는 기존 경고 재질과 셰이더 프로그램을 나눠 쓰려는 것 */}
      </mesh>
    </group>
  )
}

// One point light per stage quest stays mounted for the whole run; a quest
// without a notice marker keeps its light at intensity 0.  Mounting or
// unmounting a light mid-run changes NUM_POINT_LIGHTS and recompiles every
// lit material, so markers never own their light.
export const QUEST_NOTICE_LIGHT_INTENSITY = 1.25
const QUEST_NOTICE_LIGHT_PARKED_POSITION = Object.freeze([0, -100, 0])

export function getQuestNoticeLightSlots(quests = [], noticeMarkers = []) {
  const markerByQuestId = new Map(noticeMarkers.map((marker) => [marker.quest.id, marker]))
  return quests.map((quest) => {
    const marker = markerByQuestId.get(quest.id)
    return {
      questId: quest.id,
      position: marker ? marker.target.position : QUEST_NOTICE_LIGHT_PARKED_POSITION,
      color: marker ? marker.color : 0xffd84a,
      intensity: marker ? QUEST_NOTICE_LIGHT_INTENSITY : 0,
    }
  })
}

function QuestExclamationSymbol({ color }) {
  return (
    <group name="quest-exclamation-symbol-3d">
      <mesh position={[0, 0.14, 0]} rotation={[0, 0, 0]}>
        <capsuleGeometry args={[0.09, 0.62, 4, 10]} />
        <QuestNoticeSymbolMaterial color={color} />
      </mesh>
      <mesh position={[0, -0.42, 0]}>
        <sphereGeometry args={[0.12, 14, 10]} />
        <QuestNoticeSymbolMaterial color={color} />
      </mesh>
    </group>
  )
}

export const QUEST_QUESTION_MARK_CURVE_POINTS = Object.freeze([
  Object.freeze([0.18, 0.48, 0]),
  Object.freeze([0.02, 0.58, 0]),
  Object.freeze([-0.22, 0.5, 0]),
  Object.freeze([-0.3, 0.28, 0]),
  Object.freeze([-0.2, 0.08, 0]),
  Object.freeze([0.04, -0.04, 0]),
  Object.freeze([0.08, -0.2, 0]),
  Object.freeze([0.02, -0.34, 0]),
])

export const QUEST_QUESTION_MARK_DOT_POSITION = Object.freeze([0, -0.58, 0])
export const QUEST_QUESTION_MARK_DOT_RADIUS = 0.115
export const QUEST_QUESTION_MARK_TUBE_RADIUS = 0.075

const QUEST_QUESTION_MARK_CURVE = new THREE.CatmullRomCurve3(
  QUEST_QUESTION_MARK_CURVE_POINTS.map((point) => new THREE.Vector3(...point)),
  false,
  'centripetal',
  0.55,
)

function QuestQuestionSymbol({ color }) {
  return (
    <group name="quest-question-symbol-3d">
      <mesh name="quest-question-continuous-curve-connected-stem">
        <tubeGeometry args={[QUEST_QUESTION_MARK_CURVE, 48, QUEST_QUESTION_MARK_TUBE_RADIUS, 10, false]} />
        <QuestNoticeSymbolMaterial color={color} />
      </mesh>
      <mesh name="quest-question-separated-dot" position={QUEST_QUESTION_MARK_DOT_POSITION}>
        <sphereGeometry args={[QUEST_QUESTION_MARK_DOT_RADIUS, 14, 10]} />
        <QuestNoticeSymbolMaterial color={color} />
      </mesh>
    </group>
  )
}

function QuestNoticeSymbol3D({ symbol, color }) {
  return symbol === '!'
    ? <QuestExclamationSymbol color={color} />
    : <QuestQuestionSymbol color={color} />
}

export function QuestNoticeMarker({ position, symbol = '!', color = 0xffd84a }) {
  const groupRef = useRef(null)
  const symbolRef = useRef(null)
  const baseY = position[1]

  useFrame(({ clock }, delta) => {
    if (!groupRef.current) return
    const elapsed = clock.getElapsedTime()
    groupRef.current.position.y = baseY + Math.sin(elapsed * 1.4) * 0.09
    groupRef.current.visible = true
    groupRef.current.scale.setScalar(0.5 + Math.max(0, Math.sin(elapsed * 2.4)) * 0.04)
    if (symbolRef.current) {
      symbolRef.current.rotation.y += delta * 0.21
      symbolRef.current.rotation.z = Math.sin(elapsed * 1.05) * 0.0225
    }
  })

  return (
    <group ref={groupRef} position={position} name={`quest-notice-marker-${symbol === '!' ? 'start' : 'question'}`}>
      <Billboard follow lockX={false} lockY={false} lockZ={false}>
        <QuestNoticeGlow />
        <group ref={symbolRef}>
          <QuestNoticeSymbol3D symbol={symbol} color={color} />
        </group>
      </Billboard>
    </group>
  )
}

// Quest items use the game's toon look with the shared cached toon material (same program as every prop),
// so an item that appears mid-run compiles nothing (gap 17, 12-20).
function QuestItemMaterial({ color }) {
  return <primitive object={getCachedToonMat(color, 0.12)} attach="material" />
}

// Ring and spark under/over a quest item (never under Rosari): one shared material each instead of one per mount.
const QUEST_ITEM_RING_MATERIAL = new THREE.MeshBasicMaterial({ color: 0x21162e, side: THREE.DoubleSide })
const QUEST_ITEM_SPARK_MATERIAL = new THREE.MeshBasicMaterial({ color: 0xfff1a8 })

// 진입 예열(lib/runtimePrewarm.js, 2026-12-21): 퀘스트 물건 표식(고리·반짝이)은 퀘스트가 진행 중이 되는 순간 처음 붙고,
// 말풍선 기호도 표식이 모두 사라졌다 다시 생기면 그때 처음 그려진다. 스테이지 데이터에 퀘스트가 있으면(기능 'quests',
// lib/stageRunProfile.js) 바로 그 공유 재질들을 진입 때 한 번 그린다. 말풍선 배경(<meshBasicMaterial transparent toneMapped={false}>)은
// 기호 재질과 프로그램 키가 같다. 공유 재질이라 스텁은 붙이기만 하고 버리지 않는다.
registerPrewarm({
  key: 'quest-item-marker',
  when: { features: ['quests'] },
  create: () => createMaterialStubs('quest-item-marker', [], {
    shared: [QUEST_ITEM_RING_MATERIAL, QUEST_ITEM_SPARK_MATERIAL, getQuestNoticeSymbolMaterial(0xffd84a)],
  }),
  source: 'components/QuestWorldLayer.jsx',
})

function QuestItemModel({ visualKind }) {
  const style = QUEST_ITEM_STYLE[visualKind] ?? QUEST_ITEM_STYLE.book
  const material = <QuestItemMaterial color={style.color} />

  if (style.shape === 'sheet') {
    return <mesh rotation={[-Math.PI / 2, 0, 0]}>{material}<boxGeometry args={[0.62, 0.04, 0.82]} /></mesh>
  }
  if (style.shape === 'bandage') {
    return <mesh rotation={[Math.PI / 2, 0, 0]}>{material}<torusGeometry args={[0.28, 0.11, 8, 18]} /></mesh>
  }
  if (style.shape === 'key') {
    return <group rotation={[0, 0.45, 0]}>
      <mesh>{material}<cylinderGeometry args={[0.08, 0.08, 0.62, 8]} /></mesh>
      <mesh position={[0, 0.32, 0]} rotation={[Math.PI / 2, 0, 0]}>{material}<torusGeometry args={[0.17, 0.06, 8, 16]} /></mesh>
      <mesh position={[0.12, -0.2, 0]}>{material}<boxGeometry args={[0.2, 0.1, 0.12]} /></mesh>
    </group>
  }
  if (style.shape === 'whistle') {
    return <group rotation={[0, 0.35, Math.PI / 2]}>
      <mesh>{material}<capsuleGeometry args={[0.16, 0.4, 4, 8]} /></mesh>
      <mesh position={[0.26, 0, 0]}>{material}<torusGeometry args={[0.13, 0.035, 6, 12]} /></mesh>
    </group>
  }
  if (style.shape === 'fuse') {
    return <group rotation={[0, 0.6, Math.PI / 2]}>
      <mesh>{material}<cylinderGeometry args={[0.12, 0.12, 0.52, 10]} /></mesh>
      <mesh position={[0.32, 0, 0]}>{material}<sphereGeometry args={[0.08, 8, 8]} /></mesh>
    </group>
  }
  if (style.shape === 'valve') {
    return <group rotation={[Math.PI / 2, 0, 0]}>
      <mesh>{material}<torusGeometry args={[0.3, 0.08, 8, 16]} /></mesh>
      <mesh>{material}<boxGeometry args={[0.62, 0.1, 0.1]} /></mesh>
      <mesh>{material}<boxGeometry args={[0.1, 0.62, 0.1]} /></mesh>
    </group>
  }
  if (style.shape === 'red-book') {
    return <group>
      <mesh position={[0, -0.045, 0]}>
        <boxGeometry args={[0.54, 0.035, 0.4]} />
        <QuestItemMaterial color={0x8e1722} />
      </mesh>
      <mesh>
        <boxGeometry args={[0.5, 0.085, 0.36]} />
        <QuestItemMaterial color={0xf3dfb2} />
      </mesh>
      <mesh position={[0, 0.06, 0]}>
        <boxGeometry args={[0.54, 0.035, 0.4]} />
        <QuestItemMaterial color={style.color} />
      </mesh>
      <mesh position={[-0.255, 0.008, 0]}>
        <boxGeometry args={[0.035, 0.125, 0.4]} />
        <QuestItemMaterial color={0x70101a} />
      </mesh>
    </group>
  }
  return <mesh>{material}<boxGeometry args={[0.62, 0.18, 0.46]} /></mesh>
}

export function QuestItemMarker({ position, visualKind, rotationY = 0, resting = false }) {
  const groupRef = useRef(null)
  const markerRef = useRef(null)
  const markerRotationRef = useRef(0)
  const baseY = position[1]

  useFrame(({ clock }, delta) => {
    if (resting) {
      if (!markerRef.current) return
      const elapsed = clock.getElapsedTime()
      markerRotationRef.current += delta * 0.72
      markerRef.current.position.y = composeStudioPartPosition(
        markerRef.current, 'y', 0, Math.sin(elapsed * 2.4) * 0.06,
      )
      markerRef.current.rotation.y = composeStudioPartRotation(
        markerRef.current, 'y', 0, markerRotationRef.current,
      )
      return
    }
    if (!groupRef.current) return
    const elapsed = clock.getElapsedTime()
    groupRef.current.position.y = baseY + Math.sin(elapsed * 2.4) * 0.09
    groupRef.current.rotation.y += delta * 0.72
  })

  if (!resting) {
    return (
      <group ref={groupRef} position={position}>
        <StudioTunedGroup itemId={`quest-item-${visualKind}`}>
          <QuestItemModel visualKind={visualKind} />
          <mesh position={[0, -0.16, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.38, 0.45, 16]} />
            <primitive object={QUEST_ITEM_RING_MATERIAL} attach="material" />
          </mesh>
          <mesh position={[0, 0.62, 0]}>
            <octahedronGeometry args={[0.09, 0]} />
            <primitive object={QUEST_ITEM_SPARK_MATERIAL} attach="material" />
          </mesh>
        </StudioTunedGroup>
      </group>
    )
  }

  return (
    <group position={position}>
      <StudioTunedGroup itemId={`quest-item-${visualKind}`}>
        <group rotation={[0, rotationY, 0]}><QuestItemModel visualKind={visualKind} /></group>
        <group ref={markerRef}>
          <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.31, 0.37, 16]} />
            <primitive object={QUEST_ITEM_RING_MATERIAL} attach="material" />
          </mesh>
          <mesh position={[0, 0.42, 0]}>
            <octahedronGeometry args={[0.09, 0]} />
            <primitive object={QUEST_ITEM_SPARK_MATERIAL} attach="material" />
          </mesh>
        </group>
      </StudioTunedGroup>
    </group>
  )
}

export default function QuestWorldLayer({ stageId }) {
  const gameKey = useGameStore((s) => s.gameKey)
  const questProgress = useGameStore((s) => s.questProgress)
  const handledRef = useRef(new Set())
  const quests = useMemo(() => getStageQuestDefinitions(stageId), [stageId])
  const placements = useMemo(() => getStageObjectPlacements(stageId), [stageId, gameKey])

  useEffect(() => {
    handledRef.current = new Set()
  }, [gameKey, stageId])

  const itemTargets = useMemo(() => quests.map((quest) => ({
    quest,
    target: getQuestTargetPosition(stageId, quest.id, quest.itemTarget, placements),
  })), [placements, quests, stageId])
  const completionTargets = useMemo(() => quests
    .map((quest) => ({
      quest,
      target: getQuestTargetPosition(stageId, quest.id, quest.completion, placements),
    })), [placements, quests, stageId])
  const noticeMarkers = useMemo(
    () => getQuestNoticeMarkers(stageId, quests, questProgress, placements),
    [placements, questProgress, quests, stageId],
  )

  usePlayingFrame(() => {
    const store = useGameStore.getState()
    if (store.phase !== 'playing') return
    const interaction = getQuestWorldInteraction({
      playerX: playerPos.x,
      playerZ: playerPos.z,
      itemTargets,
      completionTargets,
      questProgress: store.questProgress,
    })
    if (!interaction) return

    const { quest, target } = interaction
    if (interaction.type === 'collect') {
      const key = `item:${target.sourceId}`
      if (handledRef.current.has(key)) return
      const collected = markQuestActionHandled(
        handledRef.current,
        key,
        store.collectQuestItem?.(quest.id, target.sourceId),
      )
      if (collected) {
        spawnVfxBurst(VFX_BURST.PICKUP, playerPos.x, 0, playerPos.z, 1)
        store.recordMissionEventOnce?.(
          `interaction:${gameKey}:${stageId}:quest-item:${quest.id}:${target.sourceId}`,
          { type: 'interaction_triggered' },
        )
      }
      return
    }

    const key = `complete:${target.sourceId}`
    if (handledRef.current.has(key)) return
    const completed = store.completeQuest?.(quest.id, target.sourceId)
    if (!markQuestActionHandled(handledRef.current, key, completed)) return
    store.recordMissionEventOnce?.(
      `interaction:${gameKey}:${stageId}:quest-complete:${quest.id}:${target.sourceId}`,
      { type: 'interaction_triggered' },
    )
    if (useGameStore.getState().questProgress?.[quest.id]?.status === 'completed') {
      store.openStudentDialogue?.(quest.completionDialogueId, null, {
        subjectType: 'quest',
        subjectName: t(`quest.${quest.id}.target`, null, quest.completion.name),
      })
    }
  })

  return (
    <group name={`quest-world-layer-${stageId}`}>
      {getQuestNoticeLightSlots(quests, noticeMarkers).map(({ questId, position, color, intensity }) => (
        <pointLight
          key={`quest-notice-light-${questId}`}
          position={position}
          color={color}
          intensity={intensity}
          distance={1.2}
          decay={2}
        />
      ))}
      {noticeMarkers.map(({ quest, kind, symbol, color, target }) => (
        <QuestNoticeMarker
          key={`${quest.id}:${kind}:${target.sourceId}`}
          position={target.position}
          symbol={symbol}
          color={color}
        />
      ))}
      {itemTargets.map(({ quest, target }) => {
        const progress = questProgress?.[quest.id]
        if (progress?.status !== 'active') return null
        return <QuestItemMarker
          key={quest.id}
          position={target.position}
          rotationY={target.rotationY}
          resting={Boolean(quest.itemTarget.surface)}
          visualKind={quest.item.visualKind}
        />
      })}
    </group>
  )
}
