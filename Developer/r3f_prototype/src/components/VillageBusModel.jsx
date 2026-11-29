// Stage 7 노란 학원 버스 — 1차(phase A) 상자형 승합차 모델. threemini가 나중에 다듬는다(이 파일만 바꾸면 된다).
// 로컬 좌표: 앞 = +Z, 길이 VILLAGE_BUS_MODEL_LENGTH(4u), 폭 2u, 바닥 y 0. 게임 판정 크기(busLengthUnits·busWidthUnits)와 같다.
// 외곽선 없음(효과·탈것 공통 규칙). 툰 재질 캐시만 쓴다 — 드로콜은 상자 수만큼(약 16개).
import { useMemo } from 'react'
import { getCachedToonMat } from '../lib/toon.js'

export const VILLAGE_BUS_MODEL_LENGTH = 4
export const VILLAGE_BUS_MODEL_WIDTH = 2

const YELLOW = '#F6C21B'
const PARTS = [
  // [이름, 크기 xyz, 위치 xyz, 색]
  ['body', [2, 1.15, 3.7], [0, 0.95, -0.05], YELLOW],
  ['roof', [1.9, 0.22, 2.9], [0, 1.63, -0.3], YELLOW],
  ['hood', [1.9, 0.55, 0.7], [0, 0.65, 1.62], YELLOW],
  ['windshield', [1.78, 0.5, 0.06], [0, 1.25, 1.32], '#2B3E5C'],
  ['windowL', [0.05, 0.45, 2.5], [-1.01, 1.28, -0.4], '#2B3E5C'],
  ['windowR', [0.05, 0.45, 2.5], [1.01, 1.28, -0.4], '#2B3E5C'],
  ['stripeL', [0.04, 0.14, 3.6], [-1.02, 0.78, -0.05], '#1D1D24'],
  ['stripeR', [0.04, 0.14, 3.6], [1.02, 0.78, -0.05], '#1D1D24'],
  ['bumperF', [2.05, 0.2, 0.16], [0, 0.42, 1.98], '#2A2A30'],
  ['bumperB', [2.05, 0.2, 0.16], [0, 0.42, -1.92], '#2A2A30'],
  // 지붕 위 "어린이 보호차량" 표시등 상자(흰 바탕 + 빨간 띠)
  ['roofSign', [1.1, 0.3, 0.32], [0, 1.9, 0.6], '#FFFFFF'],
  ['roofSignBand', [1.12, 0.08, 0.34], [0, 1.92, 0.6], '#D23A2E'],
  ['headlightL', [0.32, 0.16, 0.05], [-0.65, 0.72, 1.98], '#FFF6D0'],
  ['headlightR', [0.32, 0.16, 0.05], [0.65, 0.72, 1.98], '#FFF6D0'],
  ['wheelFL', [0.28, 0.6, 0.6], [-0.95, 0.3, 1.2], '#141418'],
  ['wheelFR', [0.28, 0.6, 0.6], [0.95, 0.3, 1.2], '#141418'],
  ['wheelBL', [0.28, 0.6, 0.6], [-0.95, 0.3, -1.25], '#141418'],
  ['wheelBR', [0.28, 0.6, 0.6], [0.95, 0.3, -1.25], '#141418'],
]

export default function VillageBusModel() {
  const parts = useMemo(() => PARTS.map(([name, size, position, color]) => ({ name, size, position, material: getCachedToonMat(color, name.startsWith('headlight') ? 0.6 : 0.08) })), [])
  return (
    <group name="village-bus-model">
      {parts.map((p) => (
        <mesh key={p.name} name={p.name} position={p.position} material={p.material} castShadow={false} receiveShadow={false}>
          <boxGeometry args={p.size} />
        </mesh>
      ))}
    </group>
  )
}
