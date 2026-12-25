// 폰이 그래픽 메모리를 걷어 가면(webglcontextlost) 화면은 비었는데 판은 계속 돌아 로자리가 맞고 있었다(2026-12-22).
// 끊긴 동안 판을 멈추고, 그림이 돌아오면 보통 일시정지 화면에 둔다 — 바로 이어 달리지 않는다.
// 프레임 루프는 건드리지 않는다: 'never'로 바꿨다 켜면 R3F가 시계를 0으로 돌려 무기 쿨다운이 어긋난다.
import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { useGameStore } from '../store/useGameStore.js'

export default function GraphicsLossGuard({ onChange }) {
  const canvas = useThree((state) => state.gl.domElement)
  useEffect(() => {
    let release = null
    const hold = () => { if (useGameStore.getState().phase === 'playing') useGameStore.getState().pauseGame('graphics') }
    const onLost = () => {
      release?.()
      hold()
      release = useGameStore.subscribe(hold) // 끊긴 동안 다른 길(뒤로가기·카드 고르기)로 판이 다시 켜져도 곧바로 멈춘다
      onChange(true)
    }
    const onRestored = () => {
      release?.()
      release = null
      if (useGameStore.getState().pauseSource === 'graphics') useGameStore.setState({ pauseSource: 'manual' })
      onChange(false)
    }
    canvas.addEventListener('webglcontextlost', onLost)
    canvas.addEventListener('webglcontextrestored', onRestored)
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      release?.()
    }
  }, [canvas, onChange])
  return null
}
