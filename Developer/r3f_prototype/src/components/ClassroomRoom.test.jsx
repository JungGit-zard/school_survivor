import { describe, expect, it } from 'vitest'
import { STAGE_CONFIGS, getStageBounds } from '../lib/stageConfig.js'
import { getRegisteredPrewarms } from '../lib/runtimePrewarm.js'
import { ROOM_DECORS, getFloorPlaneSize, getStageRoomDecor } from './ClassroomFloor.jsx'
import { CLASSROOM_ATLAS_CELLS, buildClassroomRoomGeometry } from './ClassroomRoom.jsx'

describe('room decor (walls outside the arena)', () => {
  it('every stage that names a room decor finds it in the registry; unknown stages get none', () => {
    for (const [stageId, config] of Object.entries(STAGE_CONFIGS)) {
      if (config.roomDecor) expect(Object.hasOwn(ROOM_DECORS, config.roomDecor), stageId).toBe(true)
      expect(Boolean(getStageRoomDecor(stageId)), stageId).toBe(Boolean(config.roomDecor))
    }
    expect(getStageRoomDecor('nope')).toBeNull()
  })

  it('every stage with a room decor warms its material at stage entry, the others do not', () => {
    const entry = getRegisteredPrewarms().find(({ key }) => key === 'classroom-room')
    for (const stageId of Object.keys(STAGE_CONFIGS)) {
      const stubs = entry.create({ stageId })
      let meshes = 0
      stubs.object.traverse((o) => { if (o.isMesh) meshes += 1 })
      expect(meshes > 0, stageId).toBe(STAGE_CONFIGS[stageId].roomDecor === 'classroom')
      stubs.dispose()
    }
  })

  it('stands outside the arena and never covers it from the 45° camera', () => {
    const { halfX, halfZ } = getStageBounds('stage1')
    const geometry = buildClassroomRoomGeometry('stage1')
    const p = geometry.getAttribute('position')
    for (let i = 0; i < p.count; i += 1) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
      const inside = Math.abs(x) < halfX - 1e-4 && Math.abs(z) < halfZ - 0.02
      expect(inside, `${x},${y},${z}`).toBe(false)
      // 남쪽 물건: 높이 y인 점은 바닥 z − y 자리에 겹쳐 보인다. 그 자리가 맵 안이면 로자리·좀비를 가린다.
      if (z > halfZ && Math.abs(x) < halfX) expect(z - y, `${x},${y},${z}`).toBeGreaterThanOrEqual(halfZ - 0.02)
    }
    expect(geometry.getIndex().count / 3).toBeLessThan(1500)
    geometry.dispose()
  })

  it('keeps every atlas cell inside the canvas without overlap', () => {
    const cells = Object.entries(CLASSROOM_ATLAS_CELLS)
    for (const [name, [x, y, w, h]] of cells) expect(x >= 0 && y >= 0 && x + w <= 1024 && y + h <= 1024, name).toBe(true)
    for (let i = 0; i < cells.length; i += 1) for (let j = i + 1; j < cells.length; j += 1) {
      const [a, b] = [cells[i][1], cells[j][1]]
      expect(a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3], `${cells[i][0]}/${cells[j][0]}`).toBe(false)
    }
  })

  it('runs the planks past the walls so no empty background shows', () => {
    const { halfX, halfZ } = getStageBounds('stage1')
    expect(getFloorPlaneSize('stage1')).toEqual({ width: (halfX + 24) * 2, depth: (halfZ + 24) * 2 })
  })
})
