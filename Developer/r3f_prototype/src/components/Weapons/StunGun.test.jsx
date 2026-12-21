import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { playerPos } from '../../lib/refs.js'

describe('StunGunWeapon pool targeting', () => {
  it('uses pool-aware targeting instead of raw enemyBodies iteration for both fire and chain', () => {
    const source = readFileSync(new URL('./StunGun.jsx', import.meta.url), 'utf8')

    expect(source).not.toContain('enemyBodies.forEach')
    expect(source).not.toContain('enemyBodies.get')
    expect(source).toContain('findClosestEnemy(STUN_GUN_TARGET_RANGE)')
    expect(source).toContain('pickStunGunChainTarget')
    expect(source).toContain('isEnemyHitLive(targetRb, targetGeneration)')
    expect(source).toContain('applyEnemyHit(targetRb, targetGeneration')
    // 볼트/체인은 여러 프레임에 걸쳐 타깃을 추적하므로 {rb, generation}을 보관해야 한다 —
    // enemyId로 재조회(enemyBodies.get)하면 pooled 프록시에는 통하지 않는다.
    expect(source).toContain('targetRb')
    expect(source).toContain('targetGeneration')
  })
})

describe('StunGun projectile visual pose', () => {
  it('aligns LightningBoltModel local long axis with the target delta', async () => {
    const { getStunBoltVisualPose } = await import('./StunGun.jsx')

    // LightningBoltModel is drawn along its local Y axis (Shape y=-0.48…0.48).
    // The pose must rotate that axis onto the projectile's XZ target delta, not
    // merely yaw a still-vertical bolt around Y.
    expect(getStunBoltVisualPose).toBeTypeOf('function')
    const reusablePose = getStunBoltVisualPose(0, 1)
    expect(getStunBoltVisualPose(1, 0)).toBe(reusablePose)

    for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0], [3, 4]]) {
      const pose = getStunBoltVisualPose(dx, dz)
      const visualLongAxis = new THREE.Vector3(0, 1, 0)
        .applyEuler(new THREE.Euler(pose.x, pose.y, pose.z, pose.order))
      const targetDirection = new THREE.Vector3(dx, 0, dz).normalize()

      expect(visualLongAxis.dot(targetDirection)).toBeCloseTo(1, 8)
      expect(visualLongAxis.y).toBeCloseTo(0, 8)
    }
  })

  it('applies the pure projectile pose helper instead of assigning only yaw', () => {
    const source = readFileSync(new URL('./StunGun.jsx', import.meta.url), 'utf8')

    expect(source).toContain('export function getStunBoltVisualPose(dx, dz)')
    expect(source).toContain('const pose = getStunBoltVisualPose(dx, dz)')
    // 볼트 스텝(예전 StunBoltProjectile 프레임 콜백)이 자세 전체를 담고, 그림 슬롯이 그 자세를 그대로 쓴다(풀, 2026-12-21).
    expect(source).toMatch(/look\.rx = pose\.x[\s\S]*look\.ry = pose\.y[\s\S]*look\.rz = pose\.z[\s\S]*look\.order = pose\.order/)
    expect(source).toContain('group.rotation.set(look.rx, look.ry, look.rz, look.order)')
    expect(source).not.toContain('rotation.y = Math.atan2(dx, dz)')
  })
})

describe('StunGun chain arc live endpoints', () => {
  it('resolves player and same-generation pooled targets live, but preserves fallback coordinates for a reused slot', async () => {
    const { resolveStunArcEndpoint } = await import('./StunGun.jsx')
    expect(resolveStunArcEndpoint).toBeTypeOf('function')

    const originalPlayer = { x: playerPos.x, z: playerPos.z }
    const out = { x: 0, z: 0 }
    const target = {
      _enemyDead: false,
      _enemyHit: () => true,
      generation: 7,
      translation: () => ({ x: 6, z: -4 }),
    }

    try {
      playerPos.x = -2
      playerPos.z = 5
      expect(resolveStunArcEndpoint(out, { isPlayer: true, fallbackX: 10, fallbackZ: 11 })).toBe(out)
      expect(out).toEqual({ x: -2, z: 5 })

      playerPos.x = 3
      playerPos.z = 9
      resolveStunArcEndpoint(out, { isPlayer: true, fallbackX: 10, fallbackZ: 11 })
      expect(out).toEqual({ x: 3, z: 9 })

      resolveStunArcEndpoint(out, { rb: target, generation: 7, fallbackX: 1, fallbackZ: 2 })
      expect(out).toEqual({ x: 6, z: -4 })

      target.generation = 8 // pooled slot is despawned and reused by another enemy
      target.translation = () => ({ x: 99, z: 88 })
      resolveStunArcEndpoint(out, { rb: target, generation: 7, fallbackX: 1, fallbackZ: 2 })
      expect(out).toEqual({ x: 1, z: 2 })

      resolveStunArcEndpoint(out, undefined)
      expect(out).toEqual({ x: 0, z: 0 })
    } finally {
      playerPos.x = originalPlayer.x
      playerPos.z = originalPlayer.z
    }
  })

  it('updates both chain arc endpoints and segment transforms in its frame step instead of relying on initial coordinates', () => {
    const source = readFileSync(new URL('./StunGun.jsx', import.meta.url), 'utf8')
    // 풀(2026-12-21): 예전 ChainArcVisual의 usePlayingFrame 본문 = stepChainArc, 무기의 고정 스텝 루프가 호마다 부른다.
    const start = source.indexOf('function stepChainArc')
    const end = source.indexOf('\nconst StunBoltSlot', start)
    expect(start).toBeGreaterThan(0)
    const chainArcSource = source.slice(start, end)

    expect(source).toContain('export function resolveStunArcEndpoint(out, endpoint)')
    expect(source).toContain("runEntryFixedSteps(entry, frame, delta, entry.kind === 'bolt' ? stepBoltFn : stepArcFn)")
    expect(source).toContain('usePlayingRawFrame')
    expect(chainArcSource).toMatch(/resolveStunArcEndpoint\([^\n]+from/)
    expect(chainArcSource).toMatch(/resolveStunArcEndpoint\([^\n]+to/)
    expect(chainArcSource).toMatch(/\w+Refs\[i\]\.position\.set/)
    expect(chainArcSource).toMatch(/\w+Refs\[i\]\.rotation\.y/)
    expect(chainArcSource).not.toContain('}, [fromX, fromZ, toX, toZ])')
    expect(chainArcSource).toContain('if (entry.done) return')
    expect(chainArcSource).toContain('entry.done = true')
    expect(chainArcSource).not.toContain('mats.forEach')
  })
})

describe('StunGun mobile readability (2026-10-28: nearly invisible on Stage 2)', () => {
  const source = readFileSync(new URL('./StunGun.jsx', import.meta.url), 'utf8')

  it('uses a thicker, longer-lived arc and a larger bolt than the old hairline values', async () => {
    const mod = await import('./StunGun.jsx')
    expect(mod.STUN_ARC_DURATION_SECS).toBeGreaterThanOrEqual(0.2)
    expect(mod.STUN_ARC_CORE_WIDTH).toBeGreaterThanOrEqual(0.04)
    expect(mod.STUN_ARC_EDGE_WIDTH).toBeGreaterThan(mod.STUN_ARC_CORE_WIDTH)
    expect(mod.STUN_BOLT_VISUAL_SCALE).toBeGreaterThanOrEqual(0.19)
  })

  it('renders the electric effect unlit with a blue (not black) edge so it reads on the light Stage 2 floor', async () => {
    const mod = await import('./StunGun.jsx')
    // 2026-10-29 Terry: 검은 테두리 금지, 푸른색 테두리.
    expect(mod.STUN_ELECTRIC_EDGE).toBe(0x1e6bff)
    expect(source).not.toContain('0x1a1440')
    expect(source).toContain('new THREE.MeshBasicMaterial({ color: STUN_ELECTRIC_EDGE')
    expect(source).toContain('createStunEffectMaterial(STUN_ELECTRIC_EDGE)')
    expect(source).toContain('createStunEffectMaterial(STUN_ELECTRIC_YELLOW)')
    expect(source).not.toContain('toonMat(0xffe840')
  })

  it('shares arc geometry at module level and creates arc materials once per slot (no material per arc)', () => {
    expect(source).toContain('const STUN_ARC_UNIT_BOX = new THREE.BoxGeometry(1, 1, 1)')
    // 풀(2026-12-21): 호마다 재질 3개를 만들고 버리던 것을 슬롯마다 한 번(모듈)으로 바꿨다.
    expect(source).toContain('const stunArcMaterials = createSlotMaterials(STUN_ARC_SLOTS, [')
    expect(source).not.toMatch(/useMemo\(\(\) => \(\{\s*edge: createStunEffectMaterial/)
    expect(source).not.toContain('<boxGeometry')
  })
})
