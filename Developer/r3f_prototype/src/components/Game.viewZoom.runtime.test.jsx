// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { PerspectiveCamera } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ state: null, frame: null, camera: null, emit: vi.fn() }))
vi.mock('@react-three/fiber', () => ({ useThree: () => ({ camera: h.camera }), useFrame: (cb) => { h.frame = cb } }))
vi.mock('../lib/sfxEvents.js', () => ({ emitSfx: h.emit }))
vi.mock('../store/useGameStore.js', () => {
  const useGameStore = (selector) => selector(h.state)
  useGameStore.getState = () => h.state
  return { useGameStore }
})
// Full module with the test's player position: Game.jsx reaches Enemy.jsx (storyCutScenes → Stage6StoryScene), whose
// weaponTargeting import reads enemyPool at module load.
vi.mock('../lib/refs.js', async (importOriginal) => ({ ...(await importOriginal()), playerPos: { x: 0, y: 0.32, z: 0 }, screenBounds: {} }))
vi.mock('../lib/criticalScreenShake.js', () => ({ createCriticalScreenShakeFrame: () => ({}), sampleCriticalScreenShake: () => ({ active: false }) }))
vi.mock('./Player.jsx', () => ({ default: () => null }))
vi.mock('./Floor.jsx', () => ({ default: () => null }))
vi.mock('./Enemies.jsx', () => ({ default: () => null }))
vi.mock('./SlteraEvent.jsx', () => ({ default: () => null }))
vi.mock('./VillageBus.jsx', () => ({ default: () => null }))
vi.mock('./VillageBungeoppangStall.jsx', () => ({ default: () => null, hasBungeoppangStall: () => false }))
vi.mock('./MarketBreakableStalls.jsx', () => ({ default: () => null, hasMarketBreakableStalls: () => false }))
vi.mock('./ClassicCartStall.jsx', () => ({ default: () => null, hasClassicCartStall: () => false }))
vi.mock('./MarketPopCannon.jsx', () => ({ default: () => null }))
vi.mock('./LunchItems.jsx', () => ({ default: () => null }))
vi.mock('./VFXLayer.jsx', () => ({ default: () => null }))
vi.mock('./EscapePortal.jsx', () => ({ default: () => null, EscapePortalSceneLight: () => null, EscapePortalShaderPrewarm: () => null }))
vi.mock('./StudentDialogueTrigger.jsx', () => ({ default: () => null }))
vi.mock('./QuestWorldLayer.jsx', () => ({ default: () => null }))
vi.mock('./Weapons/index.js', () => Object.fromEntries([
  'PencilThrow', 'SchoolBagSwing', 'BoxCutterWeapon', 'TumblerOrbit', 'BellShockwave', 'ScienceFlaskSplash',
  'OnigiiriWeapon', 'MiniRosariWeapon', 'PaperPlaneWeapon', 'StunGunWeapon', 'GuidedMissile', 'StarlinkWeapon', 'CompassBladeWeapon', 'UmbrellaGuardWeapon',
  'EraserBombWeapon', 'ChibikoWeapon', 'HanakoWeapon', 'InuconWeapon', 'SharkMissileWeapon', 'StudentLanternWeapon',
  'BikittyCutterWeapon', 'LineDrawWeapon',
].map((name) => [name, () => null])))

import Game from './Game.jsx'
import { playerPos, screenBounds } from '../lib/refs.js'
import { GAME_VIEW_ZOOM } from '../lib/gameCameraFraming.js'
import { useViewZoom } from '../lib/viewZoom.js'

// Run Game's real hooks/frame callback without mounting its independently-owned 3D children.
function Harness() { Game(); return null }
let root, container
const render = (patch = {}) => { Object.assign(h.state, patch); act(() => root.render(<Harness />)) }
const frames = (n) => { for (let i = 0; i < n; i += 1) h.frame({}, 1 / 60) }
const settled = () => { frames(240); return { zoom: h.camera.zoom, position: h.camera.position.toArray(), bounds: { ...screenBounds } } }

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useViewZoom.setState({ zoomedIn: false })
  h.camera = new PerspectiveCamera(30, 360 / 780, 1, 500)
  h.camera.position.set(0, 17, 17)
  h.state = { phase: 'paused', currentStageId: 'stage1', gameKey: 1, busRampage: null, escapePortalActive: true, matildaSpawned: true }
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
  render()
})
afterEach(() => { act(() => root.unmount()); container.remove(); useViewZoom.setState({ zoomedIn: false }) })

describe('view button in the live game camera', () => {
  it.each([['stage1', 8, -10.4], ['stage6', -6.5, 13.2], ['stage8', 0, -14]])('%s: only the rendered camera zooms; screenBounds stay identical on every frame and normal view comes back exactly', (stageId, x, z) => {
    playerPos.x = x; playerPos.z = z
    render({ currentStageId: stageId })
    const normal = settled()
    expect(normal.zoom).toBe(1)
    useViewZoom.getState().toggle()
    for (let i = 0; i < 30; i += 1) {
      frames(1)
      expect(screenBounds).toEqual(normal.bounds)
      const feet = playerProjection()
      expect(Math.abs(feet.x)).toBeLessThan(0.9)
      expect(Math.abs(feet.y)).toBeLessThan(1)
    }
    expect(h.camera.zoom).toBe(GAME_VIEW_ZOOM)
    const updates = vi.spyOn(h.camera, 'updateProjectionMatrix')
    frames(60)
    expect(updates).not.toHaveBeenCalled() // the projection is rebuilt only while the zoom moves
    useViewZoom.getState().toggle()
    const back = settled()
    expect(back.zoom).toBe(1)
    expect(back.bounds).toEqual(normal.bounds)
    back.position.forEach((value, i) => expect(value).toBeCloseTo(normal.position[i], 6))
  })

  it('the Stage 8 bus round always starts at the normal zoom, and the zoom returns afterwards', () => {
    playerPos.x = 0; playerPos.z = 0
    useViewZoom.getState().toggle()
    render({ currentStageId: 'stage8' })
    expect(settled().zoom).toBe(GAME_VIEW_ZOOM)
    render({ busRampage: { active: true } })
    expect(h.camera.zoom).toBe(1) // already undone before the bus scene's first frame
    frames(10)
    expect(h.camera.zoom).toBe(1)
    render({ busRampage: null })
    expect(settled().zoom).toBe(GAME_VIEW_ZOOM)
  })
})

function playerProjection() { return h.camera.position.clone().set(playerPos.x, playerPos.y, playerPos.z).project(h.camera) }
