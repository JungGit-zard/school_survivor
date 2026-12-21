import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { PLAYER_MESH_WORLD_HALF_WIDTH, PLAYER_MESH_WORLD_HEIGHT } from './characterVisualScale.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { getStageBounds } from './stageConfig.js'
import { STAGE_CAMERA_END_REVEAL,
  GAME_CAMERA_BACK, GAME_CAMERA_HEIGHT, GAME_VIEW_ZOOM, GAME_VIEW_ZOOM_SEC,
  clampGameplayCameraFocus, getGameplayCameraView, getGameplayGroundReach, getStageCameraEndReveal, getViewZoomFactor,
  keepPlayerInsideCameraX, stepViewZoomProgress,
} from './gameCameraFraming.js'

const STAGES = Array.from({ length: 10 }, (_, i) => `stage${i + 1}`)
const FOLLOW_X = ['stage6', 'stage7', 'stage8', 'stage9', 'stage10']
const ASPECTS = [360 / 780, 412 / 915, 9 / 16, 800 / 360]
const PLAYER_Y = 0.32 + PLAYER_MESH_WORLD_HEIGHT

function eachCase(run) {
  for (const stageId of STAGES) {
    const { halfX, halfZ } = getStageBounds(stageId)
    const move = getPlayerMovementBounds(stageId)
    for (const aspect of ASPECTS) {
      for (const playerX of [move.minX, 0, move.maxX]) {
        for (const playerZ of [move.minZ, -3.3, 0, 4.7, move.maxZ]) {
          run({
            stageId, fov: 30, aspect, halfX, halfZ, playerX, playerY: PLAYER_Y, playerZ,
            playerHalfWidth: PLAYER_MESH_WORLD_HALF_WIDTH, followPlayerX: FOLLOW_X.includes(stageId),
          })
        }
      }
    }
  }
}

// The camera block of Game.jsx as it was before the view button (2026-12-16).
function legacyView({ stageId, fov, aspect, halfX, halfZ, playerX, playerY, playerZ, playerHalfWidth, followPlayerX }) {
  const base = getGameplayGroundReach(fov, aspect)
  const fitZoom = base.reachSideNear > halfX ? base.reachSideNear / halfX : 1
  const reachSide = base.reachSideFar / fitZoom
  const reachUp = base.reachUp / fitZoom
  const reachDown = base.reachDown / fitZoom
  const plainFz = clampGameplayCameraFocus(playerZ, reachUp, reachDown, halfZ)
  const endReveal = getStageCameraEndReveal(stageId, { fov, fitZoom, halfZ, playerZ })
  const fz = endReveal?.focusZ ?? plainFz
  const fx = keepPlayerInsideCameraX({
    focusX: followPlayerX ? playerX : clampGameplayCameraFocus(playerX, reachSide, reachSide, halfX),
    focusZ: fz, playerX, playerY, playerZ, playerHalfWidth, fov, aspect, zoom: fitZoom,
  })
  return { zoom: endReveal?.zoom ?? fitZoom, fx, fz, plainFz, reachSide, reachUp, reachDown }
}

describe('view button camera', () => {
  it('is exactly the old camera at factor 1, on every stage', () => {
    eachCase((args) => {
      const { fx, plainFx, ...view } = getGameplayCameraView(args)
      const { fx: legacyFx, ...legacy } = legacyView(args)
      expect(view).toStrictEqual(legacy)
      expect(plainFx).toBe(legacyFx) // 게임플레이가 쓰는 화면 사각형은 옛 식 그대로
      // 좌우 끝을 더 보여 주는 스테이지(beyondSide, gameCameraFraming.endReveal.test.js)만 그리는 초점이 다르다.
      if (!STAGE_CAMERA_END_REVEAL[args.stageId]?.beyondSide) expect(fx).toBe(legacyFx)
    })
  })

  it('renders at fitZoom × 1.3 and keeps Rosari inside the screen on every stage edge', () => {
    eachCase((args) => {
      const plain = getGameplayCameraView(args)
      const view = getGameplayCameraView({ ...args, viewFactor: getViewZoomFactor(1) })
      expect(view.zoom).toBe(plain.zoom * GAME_VIEW_ZOOM)
      const camera = new THREE.PerspectiveCamera(args.fov, args.aspect, 1, 500)
      camera.zoom = view.zoom
      camera.updateProjectionMatrix()
      camera.position.set(view.fx, GAME_CAMERA_HEIGHT, view.fz + GAME_CAMERA_BACK)
      camera.lookAt(view.fx, 0, view.fz)
      camera.updateMatrixWorld()
      for (const side of [-1, 1]) {
        for (const y of [0, PLAYER_Y]) {
          const ndc = new THREE.Vector3(args.playerX + side * PLAYER_MESH_WORLD_HALF_WIDTH, y, args.playerZ).project(camera)
          const label = `${args.stageId} aspect ${args.aspect} (${args.playerX}, ${args.playerZ})`
          expect(Math.abs(ndc.x), label).toBeLessThan(0.9)
          expect(Math.abs(ndc.y), label).toBeLessThan(1)
        }
      }
    })
  })

  it('eases between exactly 1 and 1.3 by time only, and never zooms out past the normal view', () => {
    for (const fps of [30, 60, 144]) {
      let progress = 0
      let seconds = 0
      while (progress < 1) {
        progress = stepViewZoomProgress(progress, true, 1 / fps)
        seconds += 1 / fps
        expect(getViewZoomFactor(progress)).toBeGreaterThanOrEqual(1)
        expect(getViewZoomFactor(progress)).toBeLessThanOrEqual(GAME_VIEW_ZOOM)
      }
      expect(seconds).toBeLessThanOrEqual(GAME_VIEW_ZOOM_SEC + 1.01 / fps)
      expect(getViewZoomFactor(progress)).toBe(GAME_VIEW_ZOOM)
      for (let i = 0; i < fps; i += 1) progress = stepViewZoomProgress(progress, false, 1 / fps)
      expect(progress).toBe(0)
      expect(getViewZoomFactor(progress)).toBe(1)
    }
  })
})
