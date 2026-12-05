// Stage 8 보스 B12 「셔터 내리기」 벽(2026-12-06) — 로사리 콜라이더 + 그림. 규칙·자리·시간 정본은 lib/marketShutter.js(marketShutterLive).
// - 벽이 서 있는 6초 동안 조각마다 고정 RigidBody 하나(높이 1.2u, 두께 0.4u) — 로사리(동적 몸)와 보스 몸이 막힌다.
//   풀 좀비는 Enemies.jsx가 같은 조각을 장애물 목록 끝에 붙여 막는다. 걷히면(6초·보스 사망·판 끝) 둘 다 같은 순간 빠진다.
// - 그림: 회색 금속 셔터(가로 홈 줄무늬 캔버스 텍스처 한 장 공유) + 아래 노랑/검정 띠. 내려올 때 0.18초 동안 위에서 떨어진다. 외곽선 없음.
// - GameCanvas.jsx가 <Physics> 안에 stage8에서만 올린다(Physics key = gameKey라 판이 바뀌면 함께 내려간다).
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { marketShutterLive } from '../lib/marketShutter.js'
import { EXPANSION_BOSSES, EXPANSION_STAGES } from '../lib/expansionContent.js'

export const MARKET_SHUTTER_HEIGHT = 1.2      // 0.3블록 — 콜라이더·그림 높이
export const MARKET_SHUTTER_DROP_MS = 180

// 보스 패턴에 셔터 벽이 있는 스테이지(지금은 stage8만).
export function isMarketShutterStage(stageId) {
  const bossId = EXPANSION_STAGES[stageId]?.bossId
  return Boolean(bossId && EXPANSION_BOSSES[bossId]?.patterns?.some((p) => p.special === 'shutter_wall'))
}

let shutterTexture = null
function getShutterTexture() {
  if (shutterTexture || typeof document === 'undefined') return shutterTexture
  const c = document.createElement('canvas')
  c.width = 64; c.height = 64
  const g = c.getContext?.('2d')
  if (!g || typeof g.fillRect !== 'function') return null
  g.fillStyle = '#a7aeb6'; g.fillRect(0, 0, 64, 64)
  // 가로 홈(셔터 슬랫) 4줄 — 밝은 줄 + 어두운 줄.
  for (let y = 0; y < 64; y += 16) { g.fillStyle = '#c9ced4'; g.fillRect(0, y, 64, 5); g.fillStyle = '#7d858e'; g.fillRect(0, y + 12, 64, 3) }
  shutterTexture = new THREE.CanvasTexture(c)
  shutterTexture.wrapS = shutterTexture.wrapT = THREE.RepeatWrapping
  shutterTexture.colorSpace = THREE.SRGBColorSpace
  return shutterTexture
}

function ShutterPiece({ x0, x1, z, thickness, gameKey, version, index }) {
  const length = x1 - x0
  const group = useRef(null)
  const born = useRef(null)
  const { material, footMaterial } = useMemo(() => {
    const base = getShutterTexture()
    let map = null
    if (base) { map = base.clone(); map.repeat.set(Math.max(1, length / 1.2), MARKET_SHUTTER_HEIGHT / 0.6); map.needsUpdate = true }
    return {
      material: new THREE.MeshLambertMaterial({ map, color: map ? 0xffffff : '#a7aeb6' }),
      footMaterial: new THREE.MeshBasicMaterial({ color: '#FFC61A', toneMapped: false }),
    }
  }, [length])
  useFrame(({ clock }) => {
    const g = group.current
    if (!g) return
    if (born.current === null) born.current = clock.getElapsedTime()
    const k = Math.min(1, (clock.getElapsedTime() - born.current) * 1000 / MARKET_SHUTTER_DROP_MS)
    g.position.y = (1 - k * k) * MARKET_SHUTTER_HEIGHT
  })
  // 언마운트 때 이 조각의 재질·복제 텍스처만 버린다(공유 캔버스 원본은 남긴다).
  useEffect(() => () => { material.map?.dispose(); material.dispose(); footMaterial.dispose() }, [material, footMaterial])
  return (
    <>
      <RigidBody key={`${gameKey}:${version}:${index}:shutter-collider`} type="fixed" position={[(x0 + x1) / 2, 0, z]} colliders={false} restitution={0} friction={1}>
        <CuboidCollider args={[length / 2, MARKET_SHUTTER_HEIGHT / 2, thickness / 2]} position={[0, MARKET_SHUTTER_HEIGHT / 2, 0]} />
      </RigidBody>
      <group ref={group} position={[(x0 + x1) / 2, MARKET_SHUTTER_HEIGHT, z]} name="b12-market-shutter">
        <mesh position={[0, MARKET_SHUTTER_HEIGHT / 2, 0]} material={material} castShadow={false} receiveShadow={false}>
          <boxGeometry args={[length, MARKET_SHUTTER_HEIGHT, thickness]} />
        </mesh>
        <mesh position={[0, 0.06, 0]} material={footMaterial}>
          <boxGeometry args={[length + 0.02, 0.12, thickness + 0.04]} />
        </mesh>
      </group>
    </>
  )
}

export default function MarketShutterWall({ gameKey }) {
  const [wall, setWall] = useState(null)
  const seen = useRef(-1)
  useFrame(() => {
    const L = marketShutterLive
    if (L.version === seen.current) return
    seen.current = L.version
    setWall(L.up && L.gameKey === gameKey ? { version: L.version, z: L.z, thickness: L.thickness, pieces: L.pieces.slice() } : null)
  })
  if (!wall) return null
  return (
    <group name="b12-market-shutter-wall">
      {wall.pieces.map(([x0, x1], k) => (
        <ShutterPiece key={`${wall.version}:${k}`} x0={x0} x1={x1} z={wall.z} thickness={wall.thickness} gameKey={gameKey} version={wall.version} index={k} />
      ))}
    </group>
  )
}
