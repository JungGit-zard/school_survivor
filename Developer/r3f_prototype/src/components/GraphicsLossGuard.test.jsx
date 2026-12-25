// @vitest-environment jsdom
// 2026-12-23: 판 도중 그림 장치(WebGL)를 잃으면 빈 화면 뒤에서 판이 계속 돌았다(실측 01:04 → 01:08).
// 멈추고 알리고, 그림이 돌아오면 보통 일시정지 화면. 진짜 GameCanvas + HUD를 함께 그려 배선까지 본다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const canvas = vi.hoisted(() => ({ el: null }))
// 진짜 Canvas는 WebGL이 필요하다: 감시 부품만 남기고 나머지 장면은 올리지 않는다.
vi.mock('@react-three/fiber', async (importOriginal) => {
  const { Children } = await import('react')
  return {
    ...(await importOriginal()),
    useThree: (select) => select({ gl: { domElement: canvas.el } }),
    Canvas: ({ frameloop, children }) => (
      <div data-testid="game-canvas" data-frameloop={frameloop}>
        {Children.toArray(children).filter((child) => child.type?.name === 'GraphicsLossGuard')}
      </div>
    ),
  }
})
vi.mock('./StageEntryRuntimeDiagnostics.jsx', () => ({
  default: () => null,
  isStageEntryWarmupPending: () => false,
  subscribeStageEntryWarmup: () => () => {},
}))
vi.mock('../lib/sfxRegistry.js', () => ({ playSfx: vi.fn() }))

import { setLocale } from '../lib/i18n.js'
import { useGameStore } from '../store/useGameStore.js'
import GameCanvas from './GameCanvas.jsx'
import HUD from './HUD.jsx'

let root, host, saved
const game = () => useGameStore.getState()
const panel = () => host.querySelector('.hud-pause-panel')
const buttons = () => [...panel().querySelectorAll('button')].map((button) => button.textContent)
const frameloop = () => host.querySelector('[data-testid="game-canvas"]').dataset.frameloop
const graphics = (event) => act(() => { canvas.el.dispatchEvent(new Event(event)) })
function Screen() {
  const phase = useGameStore((s) => s.phase)
  return <><GameCanvas gameKey={1} phase={phase} /><HUD onGoToLobby={() => {}} onGoToTitle={() => {}} onOpenCoinShop={() => {}} /></>
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  setLocale('ko')
  saved = game()
  canvas.el = document.createElement('canvas')
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => {
    useGameStore.setState({ phase: 'playing', pauseSource: null, currentStageId: 'stage1' })
    root.render(<Screen />)
  })
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useGameStore.setState(saved, true)
  vi.unstubAllGlobals()
})

it('pauses the run, says the picture is coming back, and ends on the normal pause screen', () => {
  graphics('webglcontextlost')
  expect(game()).toMatchObject({ phase: 'paused', pauseSource: 'graphics' })
  expect(panel().textContent).toContain('화면을 다시 불러오는 중')
  // 돌아오기 전에는 「계속하기」가 소용없으니 없고, 나가는 길은 남는다(그림이 끝내 안 돌아와도 갇히지 않는다).
  expect(buttons()).not.toContain('계속하기')
  expect(buttons()).toContain('로비로 돌아가기')
  // 판 도중에는 프레임 루프를 끄지 않는다: 켤 때 clock.elapsedTime이 0이 되어 무기가 한참 안 나간다.
  expect(frameloop()).toBe('always')

  graphics('webglcontextrestored')
  expect(game()).toMatchObject({ phase: 'paused', pauseSource: 'manual' })
  expect(panel().textContent).not.toContain('화면을 다시 불러오는 중')
  expect(buttons()).toContain('계속하기')
  act(() => game().resumeGame())
  expect(game().phase).toBe('playing')
})

it('nothing can restart the run while the picture is gone', () => {
  graphics('webglcontextlost')
  act(() => game().togglePause()) // ▶ 버튼 · Esc · P
  expect(game()).toMatchObject({ phase: 'paused', pauseSource: 'graphics' })

  graphics('webglcontextrestored')
  act(() => useGameStore.setState({ phase: 'levelup', pauseSource: null }))
  graphics('webglcontextlost')
  expect(game().phase).toBe('levelup') // 카드 고르기는 그대로 두고
  act(() => useGameStore.setState({ phase: 'playing' })) // 고른 뒤 판이 다시 돌려고 할 때 붙잡는다
  expect(game()).toMatchObject({ phase: 'paused', pauseSource: 'graphics' })
})

it('a pause the player made himself stays his own', () => {
  act(() => game().togglePause())
  graphics('webglcontextlost')
  graphics('webglcontextrestored')
  expect(game()).toMatchObject({ phase: 'paused', pauseSource: 'manual' })
})

it('Stage 8 bus round has no pause screen: its clock stops behind the same message', () => {
  act(() => useGameStore.setState({ phase: 'cleared', currentStageId: 'stage8', busRampage: { active: true, remainingSec: 30, kills: 0 } }))
  graphics('webglcontextlost')
  expect(frameloop()).toBe('never')
  expect(host.textContent).toContain('화면을 다시 불러오는 중')
  graphics('webglcontextrestored')
  expect(frameloop()).toBe('always')
  expect(host.textContent).not.toContain('화면을 다시 불러오는 중')
})
