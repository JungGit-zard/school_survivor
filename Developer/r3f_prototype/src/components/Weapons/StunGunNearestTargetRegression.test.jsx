import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { enemyBodies, playerPos } from '../../lib/refs.js'
import { findClosestEnemy } from '../../lib/weaponTargeting.js'
import { createStunBoltEntry, stepStunBolt } from './StunGun.jsx'

// 풀(2026-12-21): 예전 StunBoltProjectile의 usePlayingFrame 본문은 이제 stepStunBolt(entry, delta, ctx)다.
// 예전 하니스가 넣던 의존성(ref·콜백·게임 함수)을 그대로 받아 같은 본문을 돌리고, 스텝이 볼트를 옮기면
// 예전처럼 그룹에 위치·자세를 쓴다(그림 슬롯이 렌더 프레임마다 하는 일).
function compileProductionProjectileFrame(dependencies) {
  const entry = createStunBoltEntry({
    id: dependencies.id,
    startX: dependencies.posRef.current.x,
    startZ: dependencies.posRef.current.z,
    sourceEndpoint: dependencies.sourceEndpoint,
    targetRb: dependencies.targetRb,
    targetGeneration: dependencies.targetGeneration,
    hitSet: dependencies.hitSet,
    chainsLeft: dependencies.chainsLeft,
    chainDepth: dependencies.chainDepth,
  }, 0)
  entry.age = dependencies.ageRef.current
  entry.done = dependencies.doneRef.current
  const ctx = {
    damage: dependencies.damage,
    critChance: dependencies.critChance,
    critMultiplier: dependencies.critMultiplier,
    onHit: dependencies.onHit,
    onExpire: (bolt) => dependencies.onExpire(bolt.id),
    isEnemyHitLive: dependencies.isEnemyHitLive,
    applyEnemyHit: dependencies.applyEnemyHit,
    emitSfx: dependencies.emitSfx,
  }
  const group = dependencies.groupRef.current
  return (delta) => {
    const wasDone = entry.done
    stepStunBolt(entry, delta, ctx)
    dependencies.doneRef.current = entry.done
    if (wasDone || entry.done) return
    const { look } = entry
    group.position.set(look.x, 0.55, look.z)
    group.rotation.set(look.rx, look.ry, look.rz, look.order)
  }
}

function directionStillFacesInitialNearestTarget(pose) {
  const visualLongAxis = new THREE.Vector3(0, 1, 0)
    .applyEuler(new THREE.Euler(pose.x, pose.y, pose.z, pose.order))
  return visualLongAxis.dot(new THREE.Vector3(1, 0, 0)) > 0.999999
}

describe('StunGun nearest-target projectile regression', () => {
  const originalPlayer = { x: playerPos.x, z: playerPos.z }

  afterEach(() => {
    enemyBodies.clear()
    playerPos.set(originalPlayer.x, 0, originalPlayer.z)
  })

  it('does not overshoot the closest target and turn its graphic back toward the player on the next normal frame', () => {
    // Minimal live call-site fixture: player (0, 0), nearest target (1, 0),
    // farther target (2, 0), and the largest delta usePlayingFrame permits.
    playerPos.set(0, 0, 0)
    const nearest = {
      _enemyDead: false,
      _enemyHit: vi.fn(() => true),
      translation: () => ({ x: 1, z: 0 }),
    }
    enemyBodies.set('farther-target', {
      _enemyDead: false,
      _enemyHit: vi.fn(() => true),
      translation: () => ({ x: 2, z: 0 }),
    })
    enemyBodies.set('nearest-target', nearest)

    const selected = findClosestEnemy(60)
    expect(selected?.rb).toBe(nearest)

    const positions = []
    const poses = []
    const projectileGroup = {
      position: { set: (x, _y, z) => positions.push({ x, z }) },
      rotation: { set: (x, y, z, order) => poses.push({ x, y, z, order }) },
    }
    const runProductionFrame = compileProductionProjectileFrame({
      doneRef: { current: false },
      groupRef: { current: projectileGroup },
      posRef: { current: { x: 0, z: 0 } },
      ageRef: { current: 0 },
      targetRb: selected.rb,
      targetGeneration: selected.generation,
      id: 1,
      onExpire: vi.fn(),
      isEnemyHitLive: () => true,
      applyEnemyHit: vi.fn(),
      damage: 1,
      critChance: 0,
      critMultiplier: 1,
      emitSfx: vi.fn(),
      chainDepth: 0,
      onHit: vi.fn(),
      sourceEndpoint: { isPlayer: true },
      hitSet: new Set([selected.rb]),
      chainsLeft: 0,
    })

    runProductionFrame(0.1)
    runProductionFrame(0.1)

    expect(positions).not.toHaveLength(0)
    let previousX = 0
    for (const { x } of positions) {
      expect(x).toBeGreaterThanOrEqual(previousX)
      expect(x).toBeLessThanOrEqual(1)
      previousX = x
    }
    expect(positions.at(-1)?.x).toBeCloseTo(1, 8)
    expect(poses.every(directionStillFacesInitialNearestTarget)).toBe(true)
  })

  it('keeps the existing 2.5-second playing-time expiry even while travel delta is clamped', () => {
    const onExpire = vi.fn()
    const doneRef = { current: false }
    const targetRb = {
      _enemyDead: false,
      _enemyHit: vi.fn(() => true),
      translation: () => ({ x: 100, z: 0 }),
    }
    const runProductionFrame = compileProductionProjectileFrame({
      doneRef,
      groupRef: {
        current: {
          position: { set: vi.fn() },
          rotation: { set: vi.fn() },
        },
      },
      posRef: { current: { x: 0, z: 0 } },
      ageRef: { current: 0 },
      targetRb,
      targetGeneration: undefined,
      id: 2,
      onExpire,
      isEnemyHitLive: () => true,
      applyEnemyHit: vi.fn(),
      damage: 1,
      critChance: 0,
      critMultiplier: 1,
      emitSfx: vi.fn(),
      chainDepth: 0,
      onHit: vi.fn(),
      sourceEndpoint: { isPlayer: true },
      hitSet: new Set([targetRb]),
      chainsLeft: 0,
    })

    for (let frame = 0; frame < 26; frame += 1) runProductionFrame(0.1)
    for (let frame = 0; frame < 10; frame += 1) runProductionFrame(0.1)

    expect(onExpire).toHaveBeenCalledTimes(1)
    expect(onExpire).toHaveBeenCalledWith(2)
    expect(doneRef.current).toBe(true)
  })
})
