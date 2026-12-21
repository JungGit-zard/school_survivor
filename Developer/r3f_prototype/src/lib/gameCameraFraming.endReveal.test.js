import { describe, expect, it } from 'vitest'
import { STAGE_CAMERA_END_REVEAL, getGameplayCameraView, clampGameplayCameraFocus, getGameplayGroundReach, getStageCameraEndReveal } from './gameCameraFraming.js'
import { getStageBounds } from './stageConfig.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'

const STAGES = ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7', 'stage8', 'stage9', 'stage10']
const ASPECTS = [390 / 844, 375 / 667, 450 / 800]

// Stage 7 학교 앞 마을 joined 2026-11-29 (school wall/gate past the top edge).
const REVEAL_STAGES = ['stage1', 'stage6', 'stage7', 'stage8']
const REVEAL_MIN = { stage1: { top: 4, bottom: 2 }, stage6: { top: 4, bottom: 2 }, stage7: { top: 4, bottom: 1.5 }, stage8: { top: 4, bottom: 1.5 } } // stage8: north arch (z −18.6) and the south arch beam
describe('Stage 1/6/7/8 camera end reveal (rendering only, constant zoom)', () => {
  it('exists for stage1, stage6, stage7 and stage8 only: every other stage keeps the plain clamp camera (null at every position)', () => {
    expect(Object.keys(STAGE_CAMERA_END_REVEAL)).toEqual(REVEAL_STAGES)
    for (const stageId of STAGES.filter((id) => !REVEAL_STAGES.includes(id))) {
      const { halfZ } = getStageBounds(stageId)
      for (let z = -halfZ; z <= halfZ; z += 0.5) {
        expect(getStageCameraEndReveal(stageId, { fov: 30, fitZoom: 1, halfZ, playerZ: z }), `${stageId} z=${z}`).toBeNull()
      }
    }
  })

  it.each(REVEAL_STAGES)('%s: never zooms, never gives less interior view than mid-field, never shows arena the plain clamp hid, and frames the school front / gate', (stageId) => {
    // Derived from the stage data, so it holds for whatever arena size the stage has.
    const { halfX, halfZ } = getStageBounds(stageId)
    const move = getPlayerMovementBounds(stageId)
    for (const aspect of ASPECTS) {
      const base = getGameplayGroundReach(30, aspect)
      const fitZoom = base.reachSideNear > halfX ? base.reachSideNear / halfX : 1
      const up = base.reachUp / fitZoom, down = base.reachDown / fitZoom
      for (let z = move.minZ; z <= move.maxZ + 1e-9; z += 0.25) {
        const plainFz = clampGameplayCameraFocus(z, up, down, halfZ)
        const r = getStageCameraEndReveal(stageId, { fov: 30, fitZoom, halfZ, playerZ: z })
        expect(r.zoom, `z=${z}`).toBe(fitZoom)
        expect(r.plainViewTop).toBeCloseTo(plainFz - up, 6)
        // Interior view (the side facing the middle of the board) at least the mid-field amount.
        if (z <= 0) expect(r.viewBottom - z, `below z=${z}`).toBeGreaterThanOrEqual(down - 1e-6)
        if (z >= 0) expect(z - r.viewTop, `above z=${z}`).toBeGreaterThanOrEqual(up - 1e-6)
        // The arena part of the new view is inside the arena part of the plain view (no new on-screen spawns).
        const aTop = Math.max(-halfZ, r.viewTop), aBottom = Math.min(halfZ, r.viewBottom)
        expect(aTop, `arena top z=${z}`).toBeGreaterThanOrEqual(Math.max(-halfZ, plainFz - up) - 1e-6)
        expect(aBottom, `arena bottom z=${z}`).toBeLessThanOrEqual(Math.min(halfZ, plainFz + down) + 1e-6)
      }
      const atTop = getStageCameraEndReveal(stageId, { fov: 30, fitZoom, halfZ, playerZ: move.minZ })
      expect(atTop.viewTop).toBeLessThanOrEqual(-halfZ - REVEAL_MIN[stageId].top) // school front + hedges past the top edge
      const atBottom = getStageCameraEndReveal(stageId, { fov: 30, fitZoom, halfZ, playerZ: move.maxZ })
      expect(atBottom.viewBottom).toBeGreaterThanOrEqual(halfZ + REVEAL_MIN[stageId].bottom) // fence + gate pillars past the bottom edge
    }
  })

  it('stage1 side walls: same zoom, focus never passes Rosari, and gameplay keeps the plain clamp rectangle', () => {
    const { halfX, halfZ } = getStageBounds('stage1')
    const move = getPlayerMovementBounds('stage1')
    for (const aspect of ASPECTS) for (let x = move.minX; x <= move.maxX + 1e-9; x += 0.25) {
      const args = { fov: 30, aspect, halfX, halfZ, playerX: x, playerY: 1, playerZ: 0, playerHalfWidth: 0.3 }
      const plain = getGameplayCameraView({ ...args, stageId: 'stage2' }) // 좌우 확장이 없는 스테이지 = 기존 식
      const view = getGameplayCameraView({ ...args, stageId: 'stage1' })
      expect(view.zoom).toBe(plain.zoom)
      expect(view.plainFx).toBe(plain.fx)
      expect(plain.plainFx).toBe(plain.fx)
      expect(Math.abs(view.fx)).toBeLessThanOrEqual(Math.max(Math.abs(x), Math.abs(plain.fx)) + 1e-9)
      expect(Math.abs(view.fx)).toBeGreaterThanOrEqual(Math.abs(plain.fx) - 1e-9)
    }
    const atWall = getGameplayCameraView({ stageId: 'stage1', fov: 30, aspect: ASPECTS[0], halfX, halfZ, playerX: move.minX, playerY: 1, playerZ: 0, playerHalfWidth: 0.3 })
    expect(atWall.fx).toBeLessThan(atWall.plainFx - 1)
  })
})
