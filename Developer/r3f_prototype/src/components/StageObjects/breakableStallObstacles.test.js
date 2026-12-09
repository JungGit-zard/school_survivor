// 부서지는 노점의 장애물(2026-12-05 Stage 8 단계 B): 주인 있는 노점 4개는 breakable 배치다 — 로사리 콜라이더는 노점 컴포넌트가
// 노점마다 따로 가지고(BreakableStallColliders.jsx), 부서지면 그 노점 것만 은퇴한다(좀비 이동·스폰·무기 사선·탄 막힘이 같은 객체를 본다).
// 스1~7 배치는 예전과 같다(스7은 붕어빵 노점 하나만 breakable). 장애물이 빠진 뒤 좀비가 그 사각형에 끼지 않는다.
import { afterEach, describe, expect, it } from 'vitest'
import { getStageObjectPlacements } from './stageObjectPlacements.js'
import {
  RETIRED_OBSTACLE_FAR, getStageObjectColliders, getStageObjectSightObstacles, isBreakableStageObstacleRetired, restoreBreakableStageObstacle,
  retireBreakableStageObstacle,
} from './stageObjectColliders.js'
import { createEnemyEntityPool } from '../../lib/enemyEntityPool.js'
import { createEnemySimulationRuntime } from '../../lib/enemySimulation.js'
import { getMarketBreakableStallDefs } from '../MarketBreakableStalls.jsx'

const VENDOR_STALLS = ['exp_s8_stall_wa3', 'exp_s8_stall_ea1', 'exp_s8_stall_wb1', 'exp_s8_stall_eb1']
afterEach(() => { for (const id of [...VENDOR_STALLS, 'exp_s7_bungeoppang_stall']) restoreBreakableStageObstacle(id) })

describe('breakable 배치', () => {
  it('스8: 주인 있는 노점 4개만 breakable(장식 노점·랜드마크·진열대는 그대로)', () => {
    const p = getStageObjectPlacements('stage8')
    expect(p.filter((x) => x.breakable).map((x) => x.id).sort()).toEqual([...VENDOR_STALLS].sort())
    expect(p.filter((x) => x.type === 'expansionObstacle')).toHaveLength(21)
    // Rapier 층(StageObjectColliderLayer)은 breakable을 건너뛴다 → 21 − 4 = 17, 그 4개는 노점 컴포넌트가 가진다
    const rapier = getStageObjectColliders('stage8').map((c) => c.id)
    expect(rapier).toHaveLength(17)
    for (const id of VENDOR_STALLS) expect(rapier).not.toContain(`${id}-collider`)
    // 노점 컴포넌트가 쓰는 사각형 = 데이터 사각형
    const defs = getMarketBreakableStallDefs('stage8')
    expect(defs.map((d) => d.id)).toEqual(VENDOR_STALLS)
    for (const d of defs) {
      const o = p.find((x) => x.id === d.id)
      expect([d.rect.x, d.rect.z, d.rect.halfX, d.rect.halfZ]).toEqual([o.position[0], o.position[2], o.props.halfX, o.props.halfZ])
    }
  })

  it('스1~7: breakable은 스7 붕어빵 노점 + 스3·스6 붕어빵 리어카(기획 §12)뿐', () => {
    for (const stageId of ['stage1', 'stage2', 'stage4', 'stage5']) expect(getStageObjectPlacements(stageId).some((x) => x.breakable), stageId).toBe(false)
    expect(getStageObjectPlacements('stage3').filter((x) => x.breakable).map((x) => x.id)).toEqual(['exp_s3_bungeoppang_cart'])
    expect(getStageObjectPlacements('stage6').filter((x) => x.breakable).map((x) => x.id)).toEqual(['exp_s6_bungeoppang_cart'])
    expect(getStageObjectPlacements('stage7').filter((x) => x.breakable).map((x) => x.id)).toEqual(['exp_s7_bungeoppang_stall'])
    expect(getMarketBreakableStallDefs('stage7')).toEqual([])
  })
})

describe('노점마다 장애물 은퇴', () => {
  it('부서진 노점 것만 맵 밖으로 빠지고(좀비·스폰·사선이 보는 같은 객체), 나머지 셋은 그대로다', () => {
    const obs = getStageObjectSightObstacles('stage8')
    const byId = (id) => obs.find((o) => o.id === id)
    const home = Object.fromEntries(VENDOR_STALLS.map((id) => [id, [byId(id).x, byId(id).z]]))
    retireBreakableStageObstacle('exp_s8_stall_ea1')
    expect(isBreakableStageObstacleRetired('exp_s8_stall_ea1')).toBe(true)
    expect([byId('exp_s8_stall_ea1').x, byId('exp_s8_stall_ea1').z]).toEqual([RETIRED_OBSTACLE_FAR, RETIRED_OBSTACLE_FAR])
    for (const id of VENDOR_STALLS.filter((x) => x !== 'exp_s8_stall_ea1')) expect([byId(id).x, byId(id).z], id).toEqual(home[id])
    // 같은 배열(Enemies 스테이지 캐시가 들고 있는 것)이 그대로 바뀐다
    expect(getStageObjectSightObstacles('stage8')).toBe(obs)
    // 새 판(컴포넌트 마운트)에서 다시 선다
    restoreBreakableStageObstacle('exp_s8_stall_ea1')
    expect([byId('exp_s8_stall_ea1').x, byId('exp_s8_stall_ea1').z]).toEqual(home.exp_s8_stall_ea1)
    // 장식 노점은 얼린 객체(은퇴 불가)
    expect(Object.isFrozen(byId('exp_s8_stall_wa1'))).toBe(true)
  })
})

describe('노점이 빠지면 좀비가 그 자리로 곧게 온다(옛 사각형에 끼지 않음, 장애물 돌기 켠 스8)', () => {
  const S8 = getStageObjectSightObstacles('stage8')
  const ctx = (frame, px, pz) => ({ delta: 1 / 60, playerX: px, playerZ: pz, halfX: 9.36, halfZ: 18, elapsedSec: 100 + frame / 60, stageId: 'stage8', obstacles: S8, obstacleCount: S8.length })
  // wa3(2026-12-09 배치 A2) (−1.22, −7.5) 180°, 가로 2.4 × 깊이 1.4(x −2.42 ~ −0.02, z −8.2 ~ −6.8) — 서쪽 끝은 리어카 ea2에 붙어 있다.
  // 노점 뒤(북쪽)에 좀비 6마리, 로사리는 노점 바로 건너 앞(남쪽) (−1.22, −5.6).
  const spots = [[-1.22, -8.9], [-0.8, -9.0], [-1.6, -9.0], [-1.22, -9.6], [-0.7, -9.4], [-1.7, -9.4]]
  const ROSARI = [-1.22, -5.6]
  function run(retireAtFrame, frames) {
    const pool = createEnemyEntityPool(); const runtime = createEnemySimulationRuntime()
    const handles = spots.map(([x, z]) => pool.spawn({ type: 'E01', x, y: 0, z, hp: 100, maxHp: 100, visualScale: 1, spawnTimer: 0 }))
    let reached = 0; const reachedAt = new Array(handles.length).fill(-1)
    for (let f = 0; f < frames; f += 1) {
      if (f === retireAtFrame) retireBreakableStageObstacle('exp_s8_stall_wa3')
      runtime.step(pool, ctx(f, ROSARI[0], ROSARI[1]))
      handles.forEach((h, i) => { if (reachedAt[i] < 0 && Math.hypot(pool.posX[h.index] - ROSARI[0], pool.posZ[h.index] - ROSARI[1]) < 1.6) { reachedAt[i] = f; reached += 1 } })
    }
    const inOldRect = handles.filter((h) => Math.abs(pool.posX[h.index] + 1.22) < 1.2 && Math.abs(pool.posZ[h.index] + 7.5) < 0.7).length
    return { reached, reachedAt, inOldRect, steering: handles.filter((h) => pool.steerSign[h.index] !== 0).length }
  }

  it('처음부터 빠져 있으면 6마리 모두 곧게 와서 로사리에게 닿는다', () => {
    const r = run(0, 600)
    expect(r.reached).toBe(6)
    expect(r.steering).toBe(0)
  })

  it('돌기 도중에 빠져도(1초 뒤) 모두 닿고, 옛 사각형 안에 서 있는 좀비가 없다', () => {
    const withStall = run(-1, 60)
    expect(withStall.steering).toBeGreaterThan(0) // 돌기 시작한 상태에서
    restoreBreakableStageObstacle('exp_s8_stall_wa3')
    const r = run(60, 660)
    expect(r.reached).toBe(6)
    expect(r.inOldRect).toBe(0)
  })
})
