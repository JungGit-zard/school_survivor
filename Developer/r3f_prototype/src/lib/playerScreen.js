import { useEffect, useLayoutEffect, useState } from 'react'
import * as THREE from 'three'
import { playerPos } from './refs.js'

// 로자리 발이 화면 세로 어디쯤에 있는지(0 = 맨 위, 1 = 맨 아래). Game.jsx가 카메라를 옮긴 뒤 매 프레임 적는다(React 상태 아님).
// 카메라가 로자리를 가운데 두고 따라가는 동안은 약 0.5이고, 카메라가 맵 끝에서 멈춘 뒤에만 1 쪽으로 내려간다.
export const playerScreen = { feetY: 0.5 }
export const PLAYER_LOW_ON_SCREEN = 0.62

const _feet = new THREE.Vector3()
export function publishPlayerScreen(camera) {
  playerScreen.feetY = (1 - _feet.copy(playerPos).project(camera).y) / 2
}

// 아래쪽 대사 상자를 위로 비켜 띄울지. 열릴 때 정하고, live(게임이 계속 도는 상자)면 열려 있는 동안
// 로자리가 내려오는지도 가끔 본다. 한 번 비키면 닫힐 때까지 그대로라 왔다 갔다 하지 않는다.
export function useDialogueRaised(open, { live = false } = {}) {
  const [raised, setRaised] = useState(false)
  useLayoutEffect(() => {
    if (!open) { setRaised(false); return undefined }
    const isLow = () => playerScreen.feetY > PLAYER_LOW_ON_SCREEN
    setRaised(isLow())
    if (!live || isLow()) return undefined
    const timer = setInterval(() => {
      if (!isLow()) return
      clearInterval(timer)
      setRaised(true)
    }, 200)
    return () => clearInterval(timer)
  }, [open, live])
  return open && raised
}

// 카메라가 맵 끝에서 멈춰 로자리가 화면 맨 위(상단 띠 자리)나 맨 아래(HP 줄 자리)에 서 있는가: 'top' | 'bottom' | undefined.
// 들어가는 선과 나오는 선이 달라 경계에서 깜빡이지 않는다. HUD가 이 값으로 그 자리를 비쳐 보이게 한다(카메라는 그대로).
export function usePlayerEdge() {
  const [edge, setEdge] = useState()
  useEffect(() => {
    const timer = setInterval(() => setEdge((now) => {
      const { feetY } = playerScreen
      if (feetY < (now === 'top' ? 0.28 : 0.24)) return 'top'
      return feetY > (now === 'bottom' ? 0.81 : 0.85) ? 'bottom' : undefined
    }), 150)
    return () => clearInterval(timer)
  }, [])
  return edge
}
