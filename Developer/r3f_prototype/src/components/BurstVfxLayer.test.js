// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { URL as NodeURL } from 'node:url'
import { BURST_KINDS, BURST_PIECE_LAYERS, HIT_EFFECT_SCALE, SHARK_EXPLOSION_VISUAL_SCALE, createBurstVfxSystem } from './BurstVfxLayer.jsx'
import { DEATH_DEBRIS_RENDER_ORDER } from './EnemyDeathCollapse.jsx'
import { VFX_BURST, VFX_BURST_KIND_COUNT, clearVfxBursts, spawnVfxBurst } from '../lib/vfxBursts.js'
import { playerPos } from '../lib/refs.js'

const counts = (system) => Object.fromEntries(system.layers.map((l) => [l.key, l.mesh.count]))

describe('BurstVfxLayer pooled system', () => {
  let system
  afterEach(() => { system?.dispose(); clearVfxBursts() })

  it('defines every burst kind and builds one InstancedMesh per piece type', () => {
    for (let kind = 1; kind < VFX_BURST_KIND_COUNT; kind += 1) expect(BURST_KINDS[kind], `kind ${kind}`).toBeTruthy()
    system = createBurstVfxSystem()
    expect(system.layers).toHaveLength(BURST_PIECE_LAYERS.length)
    for (const layer of system.layers) {
      expect(layer.mesh).toBeInstanceOf(THREE.InstancedMesh)
      expect(layer.mesh.count).toBe(0)
      expect(layer.mesh.visible).toBe(true) // stays visible so compileAsync prewarms it
      expect(layer.material.depthWrite).toBe(false)
      if (layer.mesh3d) continue // spark / critStar keep the old VFXLayer mount's material settings (checked below)
      expect(layer.material.toneMapped).toBe(false)
      expect(layer.material.blending).toBe(THREE.NormalBlending) // no additive wash-out on the beige floor
    }
  })

  // opt #7 (2026-12-20): the zombie hit spark and critical star are pooled layers with the old mounts' look.
  it('pools the zombie hit spark and critical star: one draw each however many are live, old materials kept', () => {
    system = createBurstVfxSystem()
    const spark = system.layers.find((l) => l.key === 'spark')
    const crit = system.layers.find((l) => l.key === 'critStar')
    expect(spark.material.color.getHex()).toBe(0xfff0a6)
    expect(spark.material.toneMapped).toBe(true) // HitSpark's meshBasicMaterial default
    expect(spark.material.stencilRef).toBe(3) // never over Rosari
    expect(spark.material.stencilFunc).toBe(THREE.NotEqualStencilFunc)
    expect(crit.material.blending).toBe(THREE.AdditiveBlending)
    expect(crit.material.side).toBe(THREE.DoubleSide)
    expect(crit.material.toneMapped).toBe(false)
    for (let i = 0; i < 15; i += 1) spawnVfxBurst(VFX_BURST.SPARK, i * 0.3, 0.42, 0, 1) // area hit on 15 zombies
    spawnVfxBurst(VFX_BURST.CRIT_STAR, 1, 0.6, 1, 1.18)
    system.step(0.016)
    expect(spark.mesh.count).toBe(15)
    expect(crit.mesh.count).toBe(1)
    // size curve (0.16 + 0.22t) × HIT_EFFECT_SCALE at the spawn spot, y = spark height (column 1 length = scale, no Studio root)
    const t = 0 // spawned during this step: progress starts at 0
    const sx = Math.hypot(spark.matrix[0], spark.matrix[1], spark.matrix[2])
    expect(sx).toBeCloseTo((0.16 + 0.22 * t) * HIT_EFFECT_SCALE, 5)
    expect(spark.matrix[13]).toBeCloseTo(0.42, 6)
    expect(spark.data[1]).toBeCloseTo((1 - t * t) * (0.75 + 0.25 * Math.sin(t * Math.PI)), 5)
    const cs = Math.hypot(crit.matrix[0], crit.matrix[1], crit.matrix[2])
    expect(cs).toBeCloseTo((0.226 + 0.414 * Math.sin(t * Math.PI)) * 1.18 * HIT_EFFECT_SCALE, 5)
    for (let i = 0; i < 3; i += 1) system.step(0.1)
    expect(spark.mesh.count).toBe(0)
    expect(crit.mesh.count).toBe(0)
  })

  // Terry 2026-12-23 "좀비 쳐 맞는 효과 전부 크기 3분의 1로" + "파편 절대로 가리지 마": every hit effect stays small and below the debris (101+)
  it('draws every hit effect at a third of its size, inside a small spot, below the zombie debris', () => {
    expect(HIT_EFFECT_SCALE).toBeCloseTo(1 / 3, 6)
    for (const kind of Object.keys(BURST_KINDS).map(Number)) {
      system?.dispose(); system = createBurstVfxSystem()
      spawnVfxBurst(kind, 10, 0.5, 10, 1)
      const isHit = !!(BURST_KINDS[kind].hit || BURST_KINDS[kind].hitSize) || kind === VFX_BURST.CRIT_STAR
      for (let f = 0; f < 12; f += 1) {
        system.step(0.016)
        for (const layer of system.layers) {
          expect(layer.mesh.renderOrder).toBeLessThan(DEATH_DEBRIS_RENDER_ORDER)
          if (!isHit) continue
          for (let i = 0; i < layer.mesh.count; i += 1) {
            const m = layer.matrix.subarray(i * 16, i * 16 + 16)
            const half = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6])) / 2
            expect(half, `${kind} ${layer.key}`).toBeLessThan(0.62)
            expect(Math.hypot(m[12] - 10, m[13] - 0.5, m[14] - 10), `${kind} ${layer.key}`).toBeLessThan(0.75)
          }
        }
      }
    }
  })

  it('keeps the spark and critical star animating through a pause/hit-stop while other bursts hold still', () => {
    system = createBurstVfxSystem()
    spawnVfxBurst(VFX_BURST.SPARK, 0, 0.42, 0, 1)
    spawnVfxBurst(VFX_BURST.KILL_PUFF, 1, 0, 1, 1)
    system.step(0.016, false)
    for (let i = 0; i < 3; i += 1) system.step(0.1, false) // 300 ms paused: the 180 ms spark is over, the puff waits
    const c = counts(system)
    expect(c.spark).toBe(0)
    expect(c.killPuff).toBe(5)
  })

  it('applies the Studio root tuning of the spark around the effect spot, and hands part tunings back to the old mount', async () => {
    const { isPooledEnemyHitVfx } = await import('../lib/enemyHitVfx.js')
    system = createBurstVfxSystem()
    expect(system.applyStudioTunings({ 'vfx-hit-spark': { scale: 2, positionY: 0.5 } })).toBe(true)
    spawnVfxBurst(VFX_BURST.SPARK, 2, 0.4, -1, 1)
    system.step(0.0001)
    const spark = system.layers.find((l) => l.key === 'spark')
    expect(spark.matrix[12]).toBeCloseTo(2, 5)
    expect(spark.matrix[13]).toBeCloseTo(0.5 + 0.4 * 2, 4) // anchor · root(scale 2, +0.5 y) · T(0, y, 0)
    expect(Math.hypot(spark.matrix[0], spark.matrix[1], spark.matrix[2])).toBeCloseTo(0.16 * 2 * HIT_EFFECT_SCALE, 3)
    expect(system.applyStudioTunings({ 'vfx-hit-spark::part::0.0.1': { scale: 1.2 } })).toBe(false)
    expect(isPooledEnemyHitVfx()).toBe(false)
    expect(system.applyStudioTunings({})).toBe(true)
    expect(isPooledEnemyHitVfx()).toBe(true)
  })

  it('draws the REEBOO flash and rays as one layer (opt #27: one program, one draw)', () => {
    expect(BURST_PIECE_LAYERS.find((l) => l.key === 'reeboFlash')).toBeUndefined()
    expect(BURST_PIECE_LAYERS.find((l) => l.key === 'reeboRays')).toBeUndefined()
    system = createBurstVfxSystem()
    spawnVfxBurst(VFX_BURST.HIT_REEBO, 0, 0.4, 0, 1)
    system.step(0.016)
    const merged = system.layers.find((l) => l.key === 'reeboFlashRays')
    expect(merged.mesh.count).toBe(1)
    expect(merged.material.uniforms.flashScale.value).toBeCloseTo(0.9 / 1.1, 6)
    const fire = system.layers.find((l) => l.key === 'fireRays')
    expect(fire.material.fragmentShader).toBe(merged.material.fragmentShader) // same program as the Starlink rays
    expect(fire.material.uniforms.flashScale.value).toBe(0)
  })

  it('shares one sprite program per billboard/ground: mode is a uniform, not a define (opt #27)', () => {
    system = createBurstVfxSystem()
    const sprites = system.layers.filter((l) => l.material.uniforms?.mode)
    expect(sprites.length).toBeGreaterThan(5)
    for (const l of sprites) expect(l.material.defines.MODE).toBeUndefined()
    const keys = new Set(sprites.map((l) => `${l.material.fragmentShader}|${Object.keys(l.material.defines).join(',')}`))
    expect(keys.size).toBe(2)
  })

  it('draws each burst for its life then frees it, with no per-burst objects', () => {
    system = createBurstVfxSystem()
    spawnVfxBurst(VFX_BURST.KILL_PUFF, 1, 0, 1, 1)
    spawnVfxBurst(VFX_BURST.HIT_PENCIL, 0, 0.42, 0)
    spawnVfxBurst(VFX_BURST.STARLINK_IMPACT, 2, 0, 2, 1.2)
    system.step(0.016)
    const live = counts(system)
    expect(live.killPuff).toBe(5) // REEBOO puff x5 flung out
    expect(live.pencilDot).toBe(1)
    expect(live.pencilStar).toBe(1)
    expect(live.fireBlob).toBe(1)
    expect(live.fireRing).toBe(1)
    expect(live.fireRays).toBe(1)
    for (let i = 0; i < 12; i += 1) system.step(0.1)
    expect(Object.values(counts(system)).every((n) => n === 0)).toBe(true)
  })

  it('keeps level-up on the player and shows two level-up rings', () => {
    system = createBurstVfxSystem()
    playerPos.set(3, 0, -2)
    spawnVfxBurst(VFX_BURST.LEVEL_UP, 0, 0, 0)
    system.step(0.05)
    for (let i = 0; i < 3; i += 1) system.step(0.05)
    const live = counts(system)
    expect(live.levelPillar).toBe(1)
    expect(live.levelRing).toBe(2)
    const ring = system.layers.find((l) => l.key === 'levelRing')
    expect(ring.matrix[12]).toBeCloseTo(3)
    expect(ring.matrix[14]).toBeCloseTo(-2)
    playerPos.set(0, 0, 0)
  })

  it('caps simultaneous bursts per kind instead of growing', () => {
    system = createBurstVfxSystem()
    for (let i = 0; i < 400; i += 1) spawnVfxBurst(VFX_BURST.HIT_PIXEL, i * 0.01, 0.4, 0)
    system.step(0.016)
    expect(system.activeCount(VFX_BURST.HIT_PIXEL)).toBe(BURST_KINDS[VFX_BURST.HIT_PIXEL].cap)
    expect(counts(system).pixelSpark).toBeLessThanOrEqual(BURST_PIECE_LAYERS.find((l) => l.key === 'pixelSpark').cap)
  })

  it('draws the shark missile explosion at 0.35x the original (11-22 0.7x, 11-29 halved); the damage radius and damage stay untouched', () => {
    expect(SHARK_EXPLOSION_VISUAL_SCALE).toBe(0.35)
    system = createBurstVfxSystem()
    const radius = 1.6 // world damage radius handed to the burst (k = 1)
    spawnVfxBurst(VFX_BURST.SHARK_EXPLOSION, 3, 0, -1, radius)
    system.step(0.016)
    const layer = system.layers.find((l) => l.key === 'sharkExplosion')
    expect(layer.mesh.count).toBe(1)
    // camera-facing sprite: matrix diagonal = sprite size. Before: 2.8 x 2.8 at height 0.8 for a 1.6 radius.
    expect(layer.matrix[0]).toBeCloseTo(2.8 * 0.35, 5)
    expect(layer.matrix[5]).toBeCloseTo(2.8 * 0.35, 5)
    expect(layer.matrix[13]).toBeCloseTo(0.8 * 0.35, 5)
    expect(layer.matrix[12]).toBeCloseTo(3, 5)
    expect(layer.matrix[14]).toBeCloseTo(-1, 5)
    // Gameplay is not touched: the blast still hits with the missile's own radius and damage.
    const shark = readFileSync(new NodeURL('./Weapons/SharkMissile.jsx', import.meta.url), 'utf8')
    expect(shark).toContain('radius: blast.radius,')
    expect(shark).toContain('damage: blast.damage,')
    expect(shark).toContain('spawnVfxBurst(VFX_BURST.SHARK_EXPLOSION, blast.x, 0, blast.z, blast.radius)')
  })
})
