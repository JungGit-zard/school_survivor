// @vitest-environment jsdom
// 2026-12-22: 스2~5는 카메라가 맵 끝에서 멈춰 로자리가 화면 맨 아래에 서는데, 아래쪽 대사 상자가 그 위를 통째로 덮었다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import * as THREE from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GAME_CAMERA_BACK, GAME_CAMERA_HEIGHT, getGameplayCameraView } from '../lib/gameCameraFraming.js'
import { playerScreen, publishPlayerScreen } from '../lib/playerScreen.js'
import { playerPos } from '../lib/refs.js'
import { getStageBounds } from '../lib/stageConfig.js'
import { useGameStore } from '../store/useGameStore.js'
import HUD from './HUD.jsx'

vi.mock('../lib/sfxRegistry.js', () => ({ playSfx: vi.fn() }))

let host, root, saved
const q = (id) => host.querySelector(`[data-testid="${id}"]`)

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  saved = useGameStore.getState()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useGameStore.setState(saved, true)
  playerScreen.feetY = 0.5
  playerPos.set(0, 0, 0)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// 실제 게임 카메라 구도로 로자리를 세운다. side: -1 위 끝, 0 가운데, 1 아래 끝.
function stand(stageId, side) {
  const { halfX, halfZ } = getStageBounds(stageId)
  playerPos.set(0, 0, side * (halfZ - 0.5))
  const camera = new THREE.PerspectiveCamera(30, 360 / 640, 0.1, 200)
  const view = getGameplayCameraView({ stageId, fov: 30, aspect: camera.aspect, halfX, halfZ, playerX: 0, playerY: 1.5, playerZ: playerPos.z, playerHalfWidth: 0.5 })
  camera.zoom = view.zoom
  camera.position.set(view.fx, GAME_CAMERA_HEIGHT, view.fz + GAME_CAMERA_BACK)
  camera.lookAt(view.fx, 0, view.fz)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  publishPlayerScreen(camera)
}
const matildaRaised = () => q('hud-notices').contains(q('matilda-dialogue'))

it.each(['stage2', 'stage3', 'stage4', 'stage5'])('%s: bottom dialogue boxes move to the top only while Rosari is low on the screen', (stageId) => {
  act(() => {
    useGameStore.setState({ currentStageId: stageId, phase: 'playing', pauseSource: null })
    root.render(<HUD onGoToLobby={() => {}} onGoToTitle={() => {}} onOpenCoinShop={() => {}} />)
  })
  for (const [side, align] of [[-1, 'flex-end'], [0, 'flex-end'], [1, 'flex-start']]) {
    stand(stageId, side)
    act(() => useGameStore.getState().openStudentDialogue('dialogue.unavailable', null, { subjectType: 'prop' }))
    expect(q('student-dialogue-catcher').style.alignItems).toBe(align)
    act(() => useGameStore.getState().closeStudentDialogue())
  }
  // 마틸다 대사는 게임이 도는 동안 떠 있다: 열린 뒤 내려가면 비키고, 다시 올라가도 되돌아오지 않는다.
  stand(stageId, 0)
  act(() => useGameStore.setState({ matildaSpawned: true }))
  expect(matildaRaised()).toBe(false)
  stand(stageId, 1)
  act(() => vi.advanceTimersByTime(250))
  expect(matildaRaised()).toBe(true)
  stand(stageId, 0)
  act(() => vi.advanceTimersByTime(250))
  expect(matildaRaised()).toBe(true)
})
