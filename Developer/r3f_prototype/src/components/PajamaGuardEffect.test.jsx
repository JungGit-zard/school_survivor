// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { URL as NodeURL } from 'node:url'
import * as THREE from 'three'
import {
  PAJAMA_FX_PARTICLE_MS,
  PAJAMA_FX_TOTAL_MS,
  computePajamaFxFrame,
  computePajamaGuardFrame,
  createPajamaGuardFx,
} from './PajamaGuardEffect.jsx'
import { PAJAMA_GUARD_MS, PAJAMA_GUARD_TEXT_MS, PAJAMA_HITSTOP_MS } from '../lib/pajamaGuard.js'
import { playerPos } from '../lib/refs.js'

const camera = new THREE.PerspectiveCamera(30, 390 / 844, 0.1, 500)
camera.position.set(0, 17, 17)
camera.lookAt(0, 0, 0)
camera.updateMatrixWorld()

const noCanvas = () => null

describe('PajamaGuardEffect (real-time pajama activation VFX)', () => {
  let fx
  afterEach(() => { fx?.dispose(); fx = null; playerPos.set(0, 0, 0) })

  it('renders nothing (0 draw calls) while idle', () => {
    fx = createPajamaGuardFx({ createCanvas: noCanvas, label: () => 'x' })
    expect(fx.group.visible).toBe(false)
    for (let now = 0; now < 2000; now += 16) fx.step(now, camera, { pajamaGuardToken: 0, pajamaGuardAtMs: -1 })
    expect(fx.group.visible).toBe(false)
    expect(fx.drawCalls()).toBe(0)
    expect(fx.meshes.particles.count).toBe(0)
  })

  it('does not replay a block that happened before it mounted', () => {
    fx = createPajamaGuardFx({ createCanvas: noCanvas, label: () => 'x' })
    fx.step(5000, camera, { pajamaGuardToken: 3, pajamaGuardAtMs: 4990 })
    expect(fx.group.visible).toBe(false)
  })

  it('bursts on a new block token with bubble, bear, hearts/stars, ground ring and text (≤ 5 draw calls)', () => {
    fx = createPajamaGuardFx({ createCanvas: noCanvas, label: () => 'x' })
    playerPos.set(2, 0, -1)
    fx.step(1000, camera, { pajamaGuardToken: 0, pajamaGuardAtMs: -1 })
    fx.step(1016, camera, { pajamaGuardToken: 1, pajamaGuardAtMs: 1010 })
    fx.step(1060, camera, { pajamaGuardToken: 1, pajamaGuardAtMs: 1010 })
    const { shell, bear, ring, particles, text } = fx.meshes
    expect(fx.group.visible).toBe(true)
    expect(shell.visible && bear.visible && ring.visible && particles.visible && text.visible).toBe(true)
    expect(particles.count).toBe(20)
    expect(fx.drawCalls()).toBe(5)
    expect(shell.position.x).toBeCloseTo(2)
    expect(ring.position.z).toBeCloseTo(-1)
  })

  // opt #29 (2026-12-20): the hearts/stars move in the vertex shader; the CPU only sets two uniforms per frame.
  it('moves the hearts/stars on the GPU: static trajectory table, per-frame uniforms only', () => {
    fx = createPajamaGuardFx({ createCanvas: noCanvas, label: () => 'x' })
    playerPos.set(2, 0, -1)
    fx.step(1000, camera, { pajamaGuardToken: 0, pajamaGuardAtMs: -1 })
    fx.step(1016, camera, { pajamaGuardToken: 1, pajamaGuardAtMs: 1010 })
    const { particles } = fx.meshes
    const matrixVersion = particles.instanceMatrix.version
    const traj = particles.geometry.attributes.iTraj
    const trajVersion = traj.version
    fx.step(1100, camera, { pajamaGuardToken: 1, pajamaGuardAtMs: 1010 })
    fx.step(1200, camera, { pajamaGuardToken: 1, pajamaGuardAtMs: 1010 })
    expect(particles.instanceMatrix.version).toBe(matrixVersion)
    expect(traj.version).toBe(trajVersion)
    expect(particles.material.uniforms.uT.value).toBeGreaterThan(0)
    expect(particles.material.uniforms.uOrigin.value.x).toBeCloseTo(2)
    expect(particles.material.vertexShader).toContain('uOrigin')
  })

  it('animates on the real clock while the sim is frozen (hit-stop), then shrinks to a fading shimmer and hides', () => {
    fx = createPajamaGuardFx({ createCanvas: noCanvas, label: () => 'x' })
    const frozen = { pajamaGuardToken: 0, pajamaGuardAtMs: -1, phase: 'paused', pauseSource: 'hitstop' }
    fx.step(0, camera, frozen)
    frozen.pajamaGuardToken = 1
    frozen.pajamaGuardAtMs = 100
    fx.step(100, camera, frozen)
    const s0 = fx.meshes.shell.scale.x
    fx.step(100 + PAJAMA_HITSTOP_MS / 2, camera, frozen) // still frozen — the effect must keep moving
    expect(fx.meshes.shell.scale.x).toBeGreaterThan(s0)

    fx.step(100 + PAJAMA_FX_PARTICLE_MS + 50, camera, { pajamaGuardToken: 1, pajamaGuardAtMs: 100 })
    expect(fx.meshes.particles.visible).toBe(false)
    expect(fx.meshes.bear.visible).toBe(false)
    expect(fx.meshes.ring.visible).toBe(false)
    expect(fx.meshes.shell.visible).toBe(true) // shimmer only
    expect(fx.drawCalls()).toBe(1)

    fx.step(100 + PAJAMA_FX_TOTAL_MS + 1, camera, { pajamaGuardToken: 1, pajamaGuardAtMs: 100 })
    expect(fx.group.visible).toBe(false)
    expect(fx.drawCalls()).toBe(0)
  })

  it('lasts hit-stop + protection, shimmer fades out by the end, text keeps the 1 s pop', () => {
    expect(PAJAMA_FX_TOTAL_MS).toBe(PAJAMA_HITSTOP_MS + PAJAMA_GUARD_MS)
    const early = computePajamaFxFrame(60)
    expect(early.shellDecay).toBe(0)
    const mid = computePajamaFxFrame(PAJAMA_FX_TOTAL_MS * 0.6)
    expect(mid.shellDecay).toBeGreaterThan(0.1)
    expect(mid.shellDecay).toBeLessThan(1)
    const late = computePajamaFxFrame(PAJAMA_FX_TOTAL_MS - 5)
    expect(late.shellDecay).toBeGreaterThan(0.98)
    expect(computePajamaFxFrame(PAJAMA_FX_TOTAL_MS).visible).toBe(false)
    expect(computePajamaGuardFrame(0).visible).toBe(true)
    expect(computePajamaGuardFrame(PAJAMA_GUARD_TEXT_MS).visible).toBe(false)
  })

  it('allocates nothing per frame: the same frame object is filled in place', () => {
    const out = computePajamaFxFrame(0)
    expect(computePajamaFxFrame(300, out)).toBe(out)
  })

  it('reads real time, not the game-time playing gate, and keeps the no-dark-outline VFX rule', () => {
    const src = readFileSync(new NodeURL('./PajamaGuardEffect.jsx', import.meta.url), 'utf8')
    expect(src).toMatch(/performance\.now\(\)/)
    expect(src).not.toMatch(/^import .*usePlayingFrame/m)
    expect(src).not.toMatch(/AdditiveBlending|#140c18|#000000/)
    expect(src).not.toMatch(/\.zoom\b/)
  })
})
