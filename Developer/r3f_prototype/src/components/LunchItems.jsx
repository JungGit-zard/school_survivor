import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { playerPos } from '../lib/refs.js'
import { VFX_BURST, spawnVfxBurst } from '../lib/vfxBursts.js'
import { useGameStore } from '../store/useGameStore.js'
import { clampPlayerPosition } from '../lib/playerMovementBounds.js'
import { clampGameplayFrameDelta } from '../lib/gameplayFrameTime.js'
import { getLunchHealAmount } from '../lib/outfitCatalog.js'
import { BUFF_STATS, getPlayerBuffValue } from '../lib/playerBuffs.js'
import { getCachedOutlineMat, getCachedToonMat, inflateScale } from '../lib/toon.js'
import StudioTunedGroup from './StudioTunedGroup.jsx'

const MAX_ITEMS = 5
// 2026-05-10: 1분에 1개 (요청).
const SPAWN_INTERVAL_MS = 60000
const SPAWN_INTERVAL_JITTER_MS = 0
const COLLECT_RADIUS = 0.65
const DESPAWN_MS = 28000
const LUNCH_DROP_Y = 0.38
const MAX_FORCED_DROP_SUBSCRIBERS = 1

let _lunchId = 0
const forcedLunchDropSubscribers = new Set()

// 벽 너머·맵 밖에 놓인 급식은 주울 수 없다 — 로자리가 걸을 수 있는 자리로 당긴다.
function makeLunchItem([dropX, y, dropZ], spawnMs) {
  const { x, z } = clampPlayerPosition(useGameStore.getState().currentStageId, { x: dropX, z: dropZ })
  const pos = [x, y, z]
  const kind = Math.random() < 0.45 ? 'milk' : 'meal'
  return {
    id: ++_lunchId,
    kind,
    heal: kind === 'milk' ? 8 : 14,
    pos,
    spawnMs,
  }
}

function subscribeForcedLunchDrop(listener) {
  if (typeof listener !== 'function' || forcedLunchDropSubscribers.size >= MAX_FORCED_DROP_SUBSCRIBERS) return () => {}
  forcedLunchDropSubscribers.add(listener)
  return () => forcedLunchDropSubscribers.delete(listener)
}

export function emitRztLunchFoodDrop(position) {
  const x = Array.isArray(position) ? position[0] : position?.x
  const z = Array.isArray(position) ? position[2] : position?.z
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false
  const copiedPos = [x, LUNCH_DROP_Y, z]
  for (const listener of forcedLunchDropSubscribers) listener(copiedPos)
  return forcedLunchDropSubscribers.size > 0
}

function randomLunchPos() {
  const stageId = useGameStore.getState().currentStageId
  let pos
  // 걸을 수 있는 자리가 나올 때까지 다시 뽑는다(거리 규칙 2.8~8.6u 그대로). 끝내 못 찾으면 makeLunchItem이 당겨 놓는다.
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const angle = Math.random() * Math.PI * 2
    const radius = 2.8 + Math.random() * 5.8
    pos = [playerPos.x + Math.sin(angle) * radius, LUNCH_DROP_Y, playerPos.z + Math.cos(angle) * radius]
    const reachable = clampPlayerPosition(stageId, { x: pos[0], z: pos[2] })
    if (reachable.x === pos[0] && reachable.z === pos[2]) break
  }
  return pos
}

export function LunchModel({ kind }) {
  // 급식마다 새 재질을 만들지 않는다: 같은 색·발광 = 같은 재질 하나(규칙 3.2).
  const trayMat = getCachedToonMat(0xa0a8b8, 0.10)
  const riceMat = getCachedToonMat(0xffe289, 0.12)
  const sideMat = getCachedToonMat(kind === 'milk' ? 0xfafdff : 0xff7415, 0.18)
  const glassMat = getCachedToonMat(0x6dcfee, 0.14)
  const capMat = getCachedToonMat(0x1d6dc4, 0.20)
  const outMat = getCachedOutlineMat(0.96)

  const itemId = kind === 'milk' ? 'pickup-lunch-milk' : 'pickup-lunch-meal'

  if (kind === 'milk') {
    return (
      <StudioTunedGroup itemId={itemId}>
        <group scale={[0.42, 0.42, 0.42]}>
        {/* 본체 외곽선 + 본체 */}
        <mesh material={outMat} position={[0, -0.04, 0]} scale={inflateScale([1.12, 1.06, 1.12])}>
          <cylinderGeometry args={[0.17, 0.2, 0.46, 12]} />
        </mesh>
        <mesh material={glassMat} position={[0, -0.04, 0]}>
          <cylinderGeometry args={[0.17, 0.2, 0.46, 12]} />
        </mesh>
        <mesh material={sideMat} position={[0, -0.11, 0]} scale={[0.92, 0.58, 0.92]}>
          <cylinderGeometry args={[0.17, 0.19, 0.38, 12]} />
        </mesh>
        {/* 목 외곽선 + 본체 */}
        <mesh material={outMat} position={[0, 0.28, 0]} scale={inflateScale([1.12, 1.1, 1.12])}>
          <cylinderGeometry args={[0.075, 0.09, 0.2, 10]} />
        </mesh>
        <mesh material={glassMat} position={[0, 0.28, 0]}>
          <cylinderGeometry args={[0.075, 0.09, 0.2, 10]} />
        </mesh>
        {/* 뚜껑 외곽선 + 본체 */}
        <mesh material={outMat} position={[0, 0.42, 0]} scale={inflateScale([1.18, 1.18, 1.18])}>
          <cylinderGeometry args={[0.095, 0.095, 0.08, 10]} />
        </mesh>
        <mesh material={capMat} position={[0, 0.42, 0]}>
          <cylinderGeometry args={[0.095, 0.095, 0.08, 10]} />
        </mesh>
        {/* 라벨 외곽선 + 본체 */}
        <mesh material={outMat} position={[0, 0.02, 0.18]} scale={inflateScale([1.16, 1.16, 1.16])}>
          <boxGeometry args={[0.2, 0.11, 0.045]} />
        </mesh>
        <mesh material={riceMat} position={[0, 0.02, 0.18]}>
          <boxGeometry args={[0.2, 0.11, 0.045]} />
        </mesh>
        </group>
      </StudioTunedGroup>
    )
  }

  return (
    <StudioTunedGroup itemId={itemId}>
      <group scale={[0.45, 0.45, 0.45]}>
      {/* 트레이 외곽선 + 본체 */}
      <mesh material={outMat} scale={inflateScale([1.08, 1.08, 1.08])}>
        <boxGeometry args={[0.76, 0.12, 0.5]} />
      </mesh>
      <mesh material={trayMat}>
        <boxGeometry args={[0.76, 0.12, 0.5]} />
      </mesh>
      {/* 쌀밥 외곽선 + 본체 */}
      <mesh material={outMat} position={[-0.18, 0.1, 0]} scale={inflateScale([1.16, 1.16, 1.16])}>
        <sphereGeometry args={[0.16, 10, 8]} />
      </mesh>
      <mesh material={riceMat} position={[-0.18, 0.1, 0]}>
        <sphereGeometry args={[0.16, 10, 8]} />
      </mesh>
      {/* 반찬 외곽선 + 본체 */}
      <mesh material={outMat} position={[0.18, 0.1, 0]} scale={inflateScale([1.16, 1.16, 1.16])}>
        <sphereGeometry args={[0.13, 10, 8]} />
      </mesh>
      <mesh material={sideMat} position={[0.18, 0.1, 0]}>
        <sphereGeometry args={[0.13, 10, 8]} />
      </mesh>
      </group>
    </StudioTunedGroup>
  )
}

function LunchItem({ item, playMsRef, onCollect }) {
  const groupRef = useRef(null)
  const collectedRef = useRef(false)
  const healPlayer = useGameStore((s) => s.healPlayer)

  // STUDIO_OUTER_MOTION_ONLY — 이 useFrame은 StudioTunedGroup의 바깥 그룹만 움직인다.
  // 스튜디오 파츠는 건드리지 않으므로 튜닝을 덮어쓰지 않고 부모 변형으로 곱해질 뿐이다.
  useFrame(({ clock }) => {
    if (collectedRef.current || !groupRef.current || useGameStore.getState().phase !== 'playing') return
    const ageMs = playMsRef.current - item.spawnMs
    groupRef.current.position.y = item.pos[1] + Math.sin(clock.elapsedTime * 3.2 + item.id) * 0.08
    groupRef.current.rotation.y += 0.025

    const dx = playerPos.x - item.pos[0]
    const dz = playerPos.z - item.pos[2]
    // 스8 상점 「노란 물약(자석)」: 회복 아이템 줍기 반경도 같은 배율(버프 없으면 1).
    if (Math.hypot(dx, dz) <= COLLECT_RADIUS * getPlayerBuffValue(BUFF_STATS.PICKUP_RANGE)) {
      // 급식 당번복: 우유 8→10, 급식판 14→18 (RZT 드롭 포함). 흡혈·하나코·랜턴 회복은 해당 없음.
      healPlayer(getLunchHealAmount(item.heal, useGameStore.getState().runOutfitId))
      const removed = onCollect(item.id)
      if (removed) {
        collectedRef.current = true
        spawnVfxBurst(VFX_BURST.PICKUP, item.pos[0], 0, item.pos[2], 1)
        useGameStore.getState().recordMissionEvent({ type: 'pickup_collected', itemType: 'lunch' })
      }
      return
    }
    if (ageMs > DESPAWN_MS) onCollect(item.id)
  })

  return (
    <group ref={groupRef} position={item.pos}>
      <LunchModel kind={item.kind} />
    </group>
  )
}

export default function LunchItems() {
  const [items, setItems] = useState([])
  const itemsRef = useRef([])
  const nextSpawnRef = useRef(1600)
  const playMsRef = useRef(0) // 멈춘 시간(일시정지·카드 고르기)을 뺀 시계 — 사라지는 시각은 이것으로 잰다.

  const removeItem = (id) => {
    const previousLength = itemsRef.current.length
    itemsRef.current = itemsRef.current.filter((item) => item.id !== id)
    setItems([...itemsRef.current])
    return itemsRef.current.length !== previousLength
  }

  useEffect(() => subscribeForcedLunchDrop((pos) => {
    itemsRef.current = [...itemsRef.current, makeLunchItem(pos, playMsRef.current)]
    setItems([...itemsRef.current])
  }), [])

  useFrame(({ clock }, delta) => {
    if (useGameStore.getState().phase !== 'playing') return
    const now = clock.elapsedTime * 1000
    playMsRef.current += clampGameplayFrameDelta(delta) * 1000
    if (now < nextSpawnRef.current || itemsRef.current.length >= MAX_ITEMS) return

    const next = makeLunchItem(randomLunchPos(), playMsRef.current)
    itemsRef.current = [...itemsRef.current, next]
    setItems([...itemsRef.current])
    nextSpawnRef.current = now + SPAWN_INTERVAL_MS + Math.random() * SPAWN_INTERVAL_JITTER_MS
  })

  return (
    <>
      {items.map((item) => (
        <LunchItem key={item.id} item={item} playMsRef={playMsRef} onCollect={removeItem} />
      ))}
    </>
  )
}
