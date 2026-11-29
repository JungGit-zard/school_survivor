import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import {
  LOOSE_BALL, createLooseBallWorld, looseBallCount, pushBallByBody, rollQuaternionInto, shoveBodyByBall, spawnLooseBall, stepLooseBalls,
} from './looseBallPhysics.js'

const DT = 1 / 60

function run(world, seconds, halfX = 12, halfZ = 20, isBlocked = null) {
  for (let f = 0; f < seconds / DT; f += 1) stepLooseBalls(world, DT, halfX, halfZ, isBlocked)
}

describe('looseBallPhysics — 방치된 큰 공 물리(피해 없음)', () => {
  it('로자리가 걸어 들어와 밀면 접촉 방향으로 최소 playerKickMin 속도로 굴러가고, 공은 몸 밖으로 밀려난다', () => {
    const w = createLooseBallWorld()
    const i = spawnLooseBall(w, 0, 1, 0, 0)
    // 로자리(0, 0)가 +z로 3u/s 걷는 중, 공과 겹침(1 < 0.9 + 0.35)
    expect(pushBallByBody(w, i, 0, 0, 0, 3, LOOSE_BALL.playerRadius, LOOSE_BALL.playerKickMin, LOOSE_BALL.playerKickGain)).toBe(true)
    expect(w.vz[i]).toBeCloseTo(Math.max(LOOSE_BALL.playerKickMin, 3 * LOOSE_BALL.playerKickGain), 5)
    expect(Math.abs(w.vx[i])).toBeLessThan(1e-6)
    expect(w.z[i]).toBeCloseTo(LOOSE_BALL.radius + LOOSE_BALL.playerRadius, 5)
    // 닿지 않으면 아무 일도 없다
    const j = spawnLooseBall(w, 5, 5, 0, 0)
    expect(pushBallByBody(w, j, 0, 0, 0, 3, LOOSE_BALL.playerRadius, 3.5, 1.6)).toBe(false)
    expect(w.vx[j] + w.vz[j]).toBe(0)
  })

  it('마찰로 멈춘다: 5u/s 공은 friction 감속대로 약 v²/2a 거리에서 멈춘다', () => {
    const w = createLooseBallWorld()
    const i = spawnLooseBall(w, 0, 0, 5, 0)
    run(w, 4)
    expect(w.vx[i]).toBe(0)
    expect(w.vz[i]).toBe(0)
    const expected = 25 / (2 * LOOSE_BALL.friction)
    expect(w.x[i]).toBeGreaterThan(expected - 0.2)
    expect(w.x[i]).toBeLessThan(expected + 0.2)
    const x = w.x[i]
    run(w, 1)
    expect(w.x[i]).toBe(x)
  })

  it('맵 끝에서 튕긴다(반사·감쇠), 공 중심은 [−half + r, half − r] 밖으로 나가지 않는다', () => {
    const w = createLooseBallWorld()
    const i = spawnLooseBall(w, 10, 0, 8, 0)
    let minX = Infinity; let maxX = -Infinity; let sawBounce = false
    for (let f = 0; f < 1 / DT; f += 1) {
      stepLooseBalls(w, DT, 12, 20)
      maxX = Math.max(maxX, w.x[i]); minX = Math.min(minX, w.x[i])
      if (w.vx[i] < 0) sawBounce = true
    }
    expect(sawBounce).toBe(true)
    expect(maxX).toBeLessThanOrEqual(12 - LOOSE_BALL.radius + 1e-6)
    expect(w.x[i]).toBeLessThan(12 - LOOSE_BALL.radius)
  })

  it('장애물(isBlocked)에 막히면 제자리에서 반대로 튕긴다', () => {
    const w = createLooseBallWorld()
    const i = spawnLooseBall(w, 0, 0, 4, 0)
    const wall = (fx, fz, tx) => tx > 1
    run(w, 0.5, 12, 20, wall)
    expect(w.x[i]).toBeLessThanOrEqual(1)
    expect(w.vx[i]).toBeLessThanOrEqual(0)
  })

  it('공끼리 부딪치면 겹치지 않게 떨어지고 운동량이 넘어간다', () => {
    const w = createLooseBallWorld()
    const a = spawnLooseBall(w, 0, 0, 5, 0)
    const b = spawnLooseBall(w, 2.5, 0, 0, 0)
    run(w, 0.4)
    expect(w.x[b] - w.x[a]).toBeGreaterThanOrEqual(2 * LOOSE_BALL.radius - 1e-4)
    expect(w.vx[b]).toBeGreaterThan(w.vx[a])
    expect(w.vx[b]).toBeGreaterThan(1)
  })

  it('굴러오는 공(≥ shoveSpeed)은 좀비를 옆으로 밀어낸다 — 자리만 바뀌고, 공은 조금 느려진다', () => {
    const w = createLooseBallWorld()
    const i = spawnLooseBall(w, 0, 0, 0, 5)
    const out = { x: NaN, z: NaN }
    expect(shoveBodyByBall(w, i, 0.2, 1, LOOSE_BALL.zombieRadius, out)).toBe(true)
    expect(Math.hypot(out.x - w.x[i], out.z - w.z[i])).toBeGreaterThanOrEqual(LOOSE_BALL.radius + LOOSE_BALL.zombieRadius)
    expect(out.x).toBeGreaterThan(0.2) // 진행(+z) 옆(+x 쪽)으로 비켜섰다
    expect(w.vz[i]).toBeCloseTo(5 * LOOSE_BALL.shoveKeep, 5)
    // 느린 공은 밀어내지 않는다
    const j = spawnLooseBall(w, 5, 0, 0, 1)
    expect(shoveBodyByBall(w, j, 5, 1, LOOSE_BALL.zombieRadius, out)).toBe(false)
  })

  it('굴림 회전: 회전각 = 이동거리 / 반지름, 축 = 위 × 진행(+z로 가면 꼭대기가 +z로 넘어간다)', () => {
    const q = new Float32Array([0, 0, 0, 1])
    const angle = rollQuaternionInto(q, 0, 0, 0.45, 0.9)
    expect(angle).toBeCloseTo(0.5, 6)
    const tq = new THREE.Quaternion().fromArray(q)
    expect(new THREE.Quaternion().angleTo(tq)).toBeCloseTo(0.5, 5)
    const top = new THREE.Vector3(0, 1, 0).applyQuaternion(tq)
    expect(top.z).toBeGreaterThan(0.4)
    // 순간이동(3u 이상)은 돌리지 않는다
    expect(rollQuaternionInto(q, 0, 5, 0, 0.9)).toBe(0)
  })

  it('상한 maxBalls: 넘으면 가장 오래된 공이 사라진다(주인 슬롯을 알려 준다)', () => {
    const w = createLooseBallWorld()
    for (let k = 0; k < LOOSE_BALL.maxBalls; k += 1) spawnLooseBall(w, k * 3, 0, 0, 0, k === 0 ? 7 : -1, 1)
    expect(looseBallCount(w)).toBe(LOOSE_BALL.maxBalls)
    const slot = spawnLooseBall(w, -5, 0)
    expect(looseBallCount(w)).toBe(LOOSE_BALL.maxBalls)
    expect(slot).toBe(0)
    expect(w.lastEvictedOwner).toBe(7)
    expect(w.x[slot]).toBe(-5)
  })
})
