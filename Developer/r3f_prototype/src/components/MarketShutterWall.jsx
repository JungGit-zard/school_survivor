// Stage 8 보스 B12 「셔터 내리기」 벽(2026-12-06) — 로사리 콜라이더 + 그림. 규칙·자리·시간 정본은 lib/marketShutter.js(marketShutterLive).
// - 벽이 서 있는 6초 동안 조각마다 고정 RigidBody 하나(높이 1.2u, 두께 0.4u) — 로사리(동적 몸)와 보스 몸이 막힌다.
//   풀 좀비는 Enemies.jsx가 같은 조각을 장애물 목록 끝에 붙여 막는다. 걷히면(6초·보스 사망·판 끝) 둘 다 같은 순간 빠진다.
// - 그림: 회색 금속 셔터(가로 홈 줄무늬 캔버스 텍스처 한 장 공유) + 바닥 턱(노랑/검정 꺾쇠). 내려올 때 0.18초 동안 위에서 떨어진다. 외곽선 없음.
// - GameCanvas.jsx가 <Physics> 안에 stage8에서만 올린다(Physics key = gameKey라 판이 바뀌면 함께 내려간다).
// 2026-12-06 그림 손질(threemini, 폰 세로 실제 판 — 판정·자리·시간은 그대로):
//   - 바닥 턱: 예전 얇은 노란 띠(0.12u, 화면에서 한 줄) → 벽 앞(카메라 쪽)으로 0.45u 나온 낮은 턱(0.05u)에 예고와 같은 꺾쇠 무늬. 꺾쇠는 열린 보도 틈 쪽을
//     가리킨다(틈은 폰 세로 화면 밖이라 벽만 보면 어디로 돌아갈지 몰랐다). 그림 메시 수는 그대로(조각마다 셔터 + 턱 = 드로콜 2).
//   - 걷힐 때: 예전엔 6초가 끝나는 프레임에 통째로 사라졌다(툭 끊김). → 콜라이더는 같은 순간 빠지고(판정 그대로), 그림만 0.26초 동안
//     셔터가 위로 말려 올라가며(아래 끝이 올라가고 두께가 얇아짐) 턱도 함께 접힌다.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { registerPrewarm } from '../lib/runtimePrewarm.js'
import { getLambertToonGradient } from '../lib/toon.js'
import { marketShutterLive } from '../lib/marketShutter.js'
import { EXPANSION_BOSSES, EXPANSION_STAGES } from '../lib/expansionContent.js'
import { getShutterChevronTexture, shutterChevronRepeatX } from './expansion/bossSpecialTelegraphs.js'

export const MARKET_SHUTTER_HEIGHT = 1.2      // 0.3블록 — 콜라이더·그림 높이
export const MARKET_SHUTTER_DROP_MS = 180
export const MARKET_SHUTTER_LIFT_MS = 260     // 그림만: 걷힐 때 말려 올라가는 시간(콜라이더는 걷히는 순간 바로 빠진다)
const SILL_OUT = 0.45                         // 바닥 턱이 벽 앞(카메라 쪽)으로 나오는 폭(0.1125블록) — 그림만
const SILL_HEIGHT = 0.05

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

// 진입 예열 스텁(2026-12-20 A24 실측): 셔터는 상인회장이 처음 셔터를 내릴 때 붙어 그때 셰이더 2개를 컴파일하고 줄무늬 텍스처를 올렸다.
// ShutterPiece와 같은 재질·같은 텍스처 설정을 숨겨 붙여 두면 진입 예열이 미리 만들고, 판 내내 프로그램이 지워지지 않는다.
// 꺾쇠 턱 텍스처는 bossSpecialTelegraphs의 예열 스텁이 같은 설정으로 올린다. BossPropShaderPrewarm(visible=false) 안에서만 쓴다.
export function MarketShutterPrewarmStub() {
  const stub = useMemo(() => {
    const base = getShutterTexture()
    const map = base ? base.clone() : null
    if (map) map.needsUpdate = true
    return {
      geometry: new THREE.BoxGeometry(0.01, 0.01, 0.01),
      material: new THREE.MeshToonMaterial({ map, gradientMap: getLambertToonGradient() }),
      sillMaterial: new THREE.MeshBasicMaterial({ map, toneMapped: false }),
    }
  }, [])
  useEffect(() => () => { stub.material.map?.dispose(); stub.geometry.dispose(); stub.material.dispose(); stub.sillMaterial.dispose() }, [stub])
  return (
    <group name="market-shutter-prewarm">
      <mesh geometry={stub.geometry} material={stub.material} />
      <mesh geometry={stub.geometry} material={stub.sillMaterial} />
    </group>
  )
}

const easeOut = (u) => 1 - (1 - u) * (1 - u)

function ShutterPiece({ x0, x1, z, thickness, gameKey, version, index, gapSide, lifting }) {
  const length = x1 - x0
  const shutter = useRef(null)
  const sill = useRef(null)
  const born = useRef(null)
  const liftBorn = useRef(null)
  const { material, sillMaterial } = useMemo(() => {
    const base = getShutterTexture()
    let map = null
    if (base) { map = base.clone(); map.repeat.set(Math.max(1, length / 1.2), MARKET_SHUTTER_HEIGHT / 0.6); map.needsUpdate = true }
    const chevron = getShutterChevronTexture()
    let sillMap = null
    if (chevron) { sillMap = chevron.clone(); sillMap.wrapS = sillMap.wrapT = THREE.RepeatWrapping; sillMap.repeat.set(shutterChevronRepeatX(length, gapSide), 1); sillMap.needsUpdate = true }
    return {
      // 툰 + Lambert 램프(lib/toon.js getLambertToonGradient): 예전 Lambert 셔터와 같은 명암, 게임 재질 규칙(3.12)대로 툰.
      material: new THREE.MeshToonMaterial({ map, color: map ? 0xffffff : '#a7aeb6', gradientMap: getLambertToonGradient() }),
      sillMaterial: new THREE.MeshBasicMaterial({ map: sillMap, color: sillMap ? 0xffffff : '#FFC61A', toneMapped: false }),
    }
  }, [length, gapSide])
  useFrame(({ clock }) => {
    const m = shutter.current
    if (!m) return
    const now = clock.getElapsedTime()
    const H = MARKET_SHUTTER_HEIGHT
    if (lifting) {
      // 걷힘(그림만): 아래 끝이 올라가며 말려 들어가고(두께도 얇아짐), 바닥 턱도 같은 비율로 접힌다.
      if (liftBorn.current === null) liftBorn.current = now
      const s = Math.max(1e-3, 1 - easeOut(Math.min(1, (now - liftBorn.current) * 1000 / MARKET_SHUTTER_LIFT_MS)))
      m.scale.set(1, s, 0.15 + 0.85 * s)
      m.position.y = H - (H * s) / 2
      if (sill.current) sill.current.scale.set(1, 1, s)
      return
    }
    // 내려침: 0.18초 동안 위에서 떨어진다(가속). 바닥 턱은 처음부터 바닥에 있다.
    if (born.current === null) born.current = now
    const k = Math.min(1, (now - born.current) * 1000 / MARKET_SHUTTER_DROP_MS)
    m.position.y = H / 2 + (1 - k * k) * H
  })
  // 언마운트 때 이 조각의 재질·복제 텍스처만 버린다(공유 캔버스 원본은 남긴다).
  useEffect(() => () => { material.map?.dispose(); material.dispose(); sillMaterial.map?.dispose(); sillMaterial.dispose() }, [material, sillMaterial])
  return (
    <>
      {/* 콜라이더는 벽이 서 있는 동안만 — 걷히는 순간(lifting) 바로 빠진다(예전 그대로의 판정 시각). */}
      {!lifting && (
        <RigidBody key={`${gameKey}:${version}:${index}:shutter-collider`} type="fixed" position={[(x0 + x1) / 2, 0, z]} colliders={false} restitution={0} friction={1}>
          <CuboidCollider args={[length / 2, MARKET_SHUTTER_HEIGHT / 2, thickness / 2]} position={[0, MARKET_SHUTTER_HEIGHT / 2, 0]} />
        </RigidBody>
      )}
      <group position={[(x0 + x1) / 2, 0, z]} name="b12-market-shutter">
        <mesh ref={shutter} position={[0, MARKET_SHUTTER_HEIGHT * 1.5, 0]} material={material} castShadow={false} receiveShadow={false}>
          <boxGeometry args={[length, MARKET_SHUTTER_HEIGHT, thickness]} />
        </mesh>
        {/* 바닥 턱: 카메라 쪽(+z) 벽 앞에만 — 위 카메라에서 벽 뒤(−z)는 벽에 가려 보이지 않는다. 꺾쇠 한 줄이 통째로 보이게 턱 폭 = 무늬 한 줄. */}
        <mesh ref={sill} position={[0, SILL_HEIGHT / 2, thickness / 2 + SILL_OUT / 2]} material={sillMaterial} name="b12-market-shutter-sill">
          <boxGeometry args={[length, SILL_HEIGHT, SILL_OUT]} />
        </mesh>
      </group>
    </>
  )
}

export default function MarketShutterWall({ gameKey }) {
  const [wall, setWall] = useState(null)
  const wallRef = useRef(null)
  const liftUntil = useRef(null)
  const seen = useRef(-1)
  const show = (next) => { wallRef.current = next; setWall(next) }
  useFrame(({ clock }) => {
    const L = marketShutterLive
    if (L.version !== seen.current) {
      seen.current = L.version
      if (L.up && L.gameKey === gameKey) {
        liftUntil.current = null
        show({ version: L.version, z: L.z, thickness: L.thickness, pieces: L.pieces.slice(), gapSide: L.gapSide || 1, lifting: false })
      } else if (wallRef.current && !wallRef.current.lifting) {
        // 걷힘: 콜라이더는 이 렌더에서 빠지고, 그림만 말려 올라간 뒤 지운다.
        liftUntil.current = clock.getElapsedTime() + MARKET_SHUTTER_LIFT_MS / 1000
        show({ ...wallRef.current, lifting: true })
      }
      return
    }
    if (liftUntil.current !== null && clock.getElapsedTime() >= liftUntil.current) {
      liftUntil.current = null
      show(null)
    }
  })
  if (!wall) return null
  return (
    <group name="b12-market-shutter-wall">
      {wall.pieces.map(([x0, x1], k) => (
        <ShutterPiece key={`${wall.version}:${k}`} x0={x0} x1={x1} z={wall.z} thickness={wall.thickness} gameKey={gameKey} version={wall.version} index={k} gapSide={wall.gapSide} lifting={wall.lifting} />
      ))}
    </group>
  )
}

// 진입 예열(lib/runtimePrewarm.js): 셔터 벽(보스 패턴 special 'shutter_wall')이 있는 스테이지면 같은 재질 스텁을 진입 때 붙인다.
registerPrewarm({ key: 'market-shutter', when: { bossSpecials: ['shutter_wall'] }, Component: MarketShutterPrewarmStub, source: 'components/MarketShutterWall.jsx' })
