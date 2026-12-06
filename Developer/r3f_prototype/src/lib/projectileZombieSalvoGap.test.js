// 연발(salvo) 탄 사이 간격 하한(Terry 2026-12-06 "연사간격 늘려").
// 로사리는 맞은 뒤 INV_DURATION(260ms) 동안 무적이라, 간격이 그보다 짧으면 연발의 둘째·셋째 탄이 맞아도 피해가 없다.
// 모든 순차 연발은 280ms 이상 — 한 발씩 다 맞을 수 있어야 한다. 동시 발사(부채꼴·방사·흩뿌리기)는 해당 없다.
import { describe, expect, it } from 'vitest'
import { INV_DURATION } from '../components/Player.jsx'
import {
  MARKET_PROJECTILE_BEHAVIORS,
  PROJECTILE_ZOMBIE_BEHAVIORS,
  VILLAGE_PROJECTILE_BEHAVIORS,
} from './projectileZombieBehavior.js'

const SALVO_GAP_MIN_MS = 280

describe('투사체 좀비 연발 간격', () => {
  const rows = [
    ...Object.values(PROJECTILE_ZOMBIE_BEHAVIORS),
    ...Object.values(VILLAGE_PROJECTILE_BEHAVIORS),
    ...Object.values(MARKET_PROJECTILE_BEHAVIORS),
  ].filter((p) => p.volley === 'salvo' && p.count > 1)

  it('연발 종이 있다(표가 비어 통과하지 않게)', () => {
    expect(rows.map((p) => p.id)).toEqual(expect.arrayContaining(['E51', 'E57', 'E74', 'E79', 'E81']))
  })

  it('모든 순차 연발 간격은 280ms 이상이고 로사리 무적(INV_DURATION)보다 길다', () => {
    expect(SALVO_GAP_MIN_MS).toBeGreaterThan(INV_DURATION)
    for (const p of rows) {
      expect({ id: p.id, intervalMs: p.intervalMs }).toEqual({ id: p.id, intervalMs: expect.any(Number) })
      expect(p.intervalMs, p.id).toBeGreaterThanOrEqual(SALVO_GAP_MIN_MS)
      expect(p.intervalMs, p.id).toBeGreaterThan(INV_DURATION)
    }
  })
})
