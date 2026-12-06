// Stage 8 뻥튀기 「뻥이요!」(H08) 그림 — 2026-12-06 threemini. 판정·수치·타이밍은 lib/marketPopCannon.js·MarketPopCannon.jsx 그대로이고,
// 여기서는 그 상태(cannon: phase·warnStartMs·popAtMs·popCount)를 읽어 그리기만 한다.
//   - 기계 몸(원통·뚜껑·손잡이·압력계)은 보드 소품(expansion/marketPopMachineModel.js, marketProps popMachine.userData.popDrum) —
//     예고 1.5초 동안 떨리고 붉게 달아오르고, 터지면 뒤로 튀었다가 식는다.
//   - 효과(김·예고 점선 원·김 기둥·튀밥·압력계 바늘)는 expansion/marketPopCannonFx.js 인스턴스 풀 2개(드로콜 2, 외곽선 없음).
// 게임 시계(getRuntimeElapsedMs)를 따르고 'playing'이 아닐 때는 멈춘다(정지·레벨업 중 튀밥이 공중에 멈춰 있다).
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useGameStore } from '../store/useGameStore.js'
import { shouldRunGameFrame } from '../lib/usePlayingFrame.js'
import { getRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { attachMarketPopDrum, createMarketPopCannonFx, disposeMarketPopCannonFx, updateMarketPopCannonFx } from './expansion/marketPopCannonFx.js'

const BOARD_NAME = 'market-hand-built-props'

export default function MarketPopCannonVisual({ cfg, cannon }) {
  const fx = useMemo(() => (cfg ? createMarketPopCannonFx(cfg) : null), [cfg])
  const scene = useThree((st) => st.scene)
  const look = useRef({ t: 0, next: 0 })

  useEffect(() => () => disposeMarketPopCannonFx(fx), [fx])
  // QA 훅(개발 빌드 전용): 효과 풀·원통 상태 읽기.
  useEffect(() => {
    if (!fx || !import.meta.env?.DEV || typeof window === 'undefined') return undefined
    window.__popCannonFxQa = { fx, cannon }
    return () => { delete window.__popCannonFxQa }
  }, [fx, cannon])

  useFrame((_, delta) => {
    if (!fx || !shouldRunGameFrame(useGameStore.getState().phase)) return
    // 보드(환경)는 따로 올라오므로 기계 원통을 찾을 때까지 0.25초마다 한 번 찾는다.
    const lk = look.current
    lk.t += delta
    if (!fx.drum && lk.t >= lk.next) {
      lk.next = lk.t + 0.25
      attachMarketPopDrum(fx, scene.getObjectByName(BOARD_NAME)?.userData.marketProps?.popMachine?.userData.popDrum ?? null)
    }
    updateMarketPopCannonFx(fx, cannon, getRuntimeElapsedMs())
  })

  if (!fx) return null
  return <primitive object={fx.root} dispose={null} />
}
