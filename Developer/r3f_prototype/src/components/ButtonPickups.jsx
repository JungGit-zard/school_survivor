// 바닥에 떨어진 단추(의상 화폐, Terry 2026-11-29). lib/buttonDrop.js가 처치 자리를 알려 주면 여기서 그린다.
// 크림색 둥근 단추 + 분홍 테두리 + 구멍 4개. 1/300 드롭이라 한 스테이지에 몇 개뿐이어서 단추마다 작은 그룹 하나
// (기하·머티리얼은 전부 공유). 자석 흡입·수집은 골드와 같은 stepMagnetPull. 스테이지 안에서는 사라지지 않는다.
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useGameStore } from '../store/useGameStore.js'
import { emitSfx } from '../lib/sfxEvents.js'
import { VFX_BURST, spawnVfxBurst } from '../lib/vfxBursts.js'
import { toonMat, outlineMat, inflateScale } from '../lib/toon.js'
import { stepMagnetPull } from '../lib/pickup.js'
import { usePlayingFrame } from '../lib/usePlayingFrame.js'
import { releaseFieldButton, resetButtonDrops, subscribeButtonDrop } from '../lib/buttonDrop.js'

export const BUTTON_PICKUP_RADIUS = 0.15
const BUTTON_THICKNESS = 0.04
const BUTTON_FLOOR_Y = 0.24
const BUTTON_TILT = -0.9 // 카메라 쪽으로 눕혀 구멍 4개가 보이게 한다.
const HOLE_OFFSET = BUTTON_PICKUP_RADIUS * 0.3
const HOLE_RADIUS = BUTTON_PICKUP_RADIUS * 0.15

// 주웠을 때 스토어 처리(테스트가 직접 부른다).
export function collectButtonPickup() {
  const store = useGameStore.getState()
  const added = store.addRunButtons(1)
  releaseFieldButton()
  emitSfx({ id: 'coinCollect', volume: 0.9, rate: 1.35 })
  return added
}

function useButtonAssets() {
  const assets = useMemo(() => ({
    body: new THREE.CylinderGeometry(BUTTON_PICKUP_RADIUS, BUTTON_PICKUP_RADIUS, BUTTON_THICKNESS, 24),
    rim: new THREE.TorusGeometry(BUTTON_PICKUP_RADIUS * 0.78, BUTTON_PICKUP_RADIUS * 0.08, 6, 24),
    hole: new THREE.CircleGeometry(HOLE_RADIUS, 10),
    bodyMat: toonMat(0xfff1dc, 0.22),
    rimMat: toonMat(0xff8fbf, 0.2),
    holeMat: toonMat(0xc2557f, 0.05),
    outMat: outlineMat(0.96),
  }), [])
  useEffect(() => () => {
    Object.values(assets).forEach((resource) => resource.dispose?.())
  }, [assets])
  return assets
}

function ButtonPickup({ item, assets, onCollect }) {
  const groupRef = useRef(null)
  const spinRef = useRef(null)
  const pRef = useRef({ x: item.pos[0], y: BUTTON_FLOOR_Y, z: item.pos[2] })
  const ageRef = useRef(0)
  const doneRef = useRef(false)

  usePlayingFrame((_, delta) => {
    if (doneRef.current || !groupRef.current) return
    ageRef.current += delta
    const age = ageRef.current
    const pop = Math.min(1, age / 0.18)
    groupRef.current.scale.setScalar(pop < 1 ? 0.4 + pop * 0.75 : 1 + Math.max(0, 0.15 - (age - 0.18)) )
    if (spinRef.current) spinRef.current.rotation.y = age * 2.2
    const result = stepMagnetPull(pRef, delta)
    const p = pRef.current
    groupRef.current.position.set(p.x, BUTTON_FLOOR_Y + Math.sin(age * 3.4) * 0.05, p.z)
    if (result === 'collected') {
      doneRef.current = true
      spawnVfxBurst(VFX_BURST.PICKUP, p.x, 0, p.z, 1)
      collectButtonPickup()
      onCollect(item.id)
    }
  })

  return (
    <group ref={groupRef} position={[item.pos[0], BUTTON_FLOOR_Y, item.pos[2]]}>
      <group ref={spinRef}>
        <group rotation={[BUTTON_TILT, 0, 0]}>
          <mesh renderOrder={1} geometry={assets.body} material={assets.outMat} scale={inflateScale([1.14, 1.3, 1.14])} />
          <mesh renderOrder={2} geometry={assets.body} material={assets.bodyMat} />
          <mesh renderOrder={3} geometry={assets.rim} material={assets.rimMat} position={[0, BUTTON_THICKNESS / 2 + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]} />
          {[[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sz]) => (
            <mesh key={`${sx}${sz}`} renderOrder={3} geometry={assets.hole} material={assets.holeMat} position={[sx * HOLE_OFFSET, BUTTON_THICKNESS / 2 + 0.003, sz * HOLE_OFFSET]} rotation={[-Math.PI / 2, 0, 0]} />
          ))}
        </group>
      </group>
    </group>
  )
}

export default function ButtonPickups() {
  const [items, setItems] = useState([])
  const nextIdRef = useRef(0)
  const assets = useButtonAssets()

  useEffect(() => {
    resetButtonDrops()
    const unsubscribe = subscribeButtonDrop((pos) => {
      nextIdRef.current += 1
      const id = nextIdRef.current
      setItems((prev) => [...prev, { id, pos }])
    })
    return () => {
      unsubscribe()
      resetButtonDrops()
    }
  }, [])

  const removeItem = (id) => setItems((prev) => prev.filter((item) => item.id !== id))

  return (
    <>
      {items.map((item) => (
        <ButtonPickup key={item.id} item={item} assets={assets} onCollect={removeItem} />
      ))}
    </>
  )
}
