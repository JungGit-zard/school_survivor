// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const frameCallbacks = vi.hoisted(() => new Set())

// Mirrors useFrame subscription (mount order, removed on unmount). usePlayingFrame and
// lib/effectSlotPool.js run for real on top of it: PencilThrow fires, then steps every
// pencil entry (2026-12-21: pencils are plain entries, not one mounted component each).
vi.mock('@react-three/fiber', async () => {
  const ReactModule = await import('react')
  return {
    useFrame: (callback) => {
      const callbackRef = ReactModule.useRef(callback)
      callbackRef.current = callback
      ReactModule.useEffect(() => {
        const entry = (state, delta) => callbackRef.current(state, delta)
        frameCallbacks.add(entry)
        return () => { frameCallbacks.delete(entry) }
      }, [])
    },
  }
})

vi.mock('../../lib/sfxEvents.js', () => ({
  emitSfx: vi.fn(),
}))

vi.mock('../../lib/toon.js', async (importOriginal) => ({
  ...(await importOriginal()),
  outlineMat: vi.fn(() => ({})),
  toonMat: vi.fn(() => ({})),
  inflateScale: (scale) => scale,
}))

vi.mock('../StudioTunedGroup.jsx', () => ({
  default: ({ children }) => <div data-testid="pencil-projectile-model">{children}</div>,
}))

import { PencilThrow, getActivePencilPool } from './Pencil.jsx'
import { enemyBodies, enemyPool, enemySimulationRuntime, playerPos } from '../../lib/refs.js'
import { useGameStore } from '../../store/useGameStore.js'
import { emitSfx } from '../../lib/sfxEvents.js'

// Pencils are drawn from one instanced pool (Pencil.jsx); a pencil on screen = a live pool slot.
const livePencils = () => getActivePencilPool()?.liveCount ?? 0

// One game frame at elapsedTime (seconds), 1/60 s raw delta: PencilThrow's fire check, then its pencil entries.
async function frameAt(elapsedTime) {
  await act(async () => {
    for (const callback of [...frameCallbacks]) callback({ clock: { elapsedTime } }, 1 / 60)
  })
}

const fireCount = () => vi.mocked(emitSfx).mock.calls.filter(([event]) => event?.id === 'pencilFire').length

describe('Pencil pierce fire regression', () => {
  let container
  let root

  beforeEach(async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    Object.defineProperty(HTMLElement.prototype, 'position', {
      configurable: true,
      value: { set: vi.fn() },
    })
    Object.defineProperty(HTMLElement.prototype, 'rotation', {
      configurable: true,
      value: { y: 0 },
    })
    frameCallbacks.clear()
    vi.mocked(emitSfx).mockClear()

    useGameStore.getState().resetGame()
    enemyBodies.clear()
    enemyPool.reset()
    enemySimulationRuntime.reset()
    playerPos.set(0, 0, 0)

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => {
      root.render(<PencilThrow />)
    })
  })

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root.unmount()
      })
    }
    container?.remove()
    vi.unstubAllGlobals()
    delete HTMLElement.prototype.position
    delete HTMLElement.prototype.rotation
    frameCallbacks.clear()
    enemyBodies.clear()
    enemyPool.reset()
    enemySimulationRuntime.reset()
    playerPos.set(0, 0, 0)
  })

  it('keeps firing on cooldown after pencilPierce when the first nearby enemy survives the first pierced hit', async () => {
    // z=2: inside the firing circle and a few frames of flight away, so the pencil is seen on screen before it hits.
    const target = enemyPool.spawn({ type: 'E01', x: 0, y: 0, z: 2, hp: 100, maxHp: 100 })
    const targetHit = vi.fn()
    enemyPool.setHitHandler(target, targetHit)

    // Baseline: the unupgraded weapon finds the same live in-range target and creates one projectile.
    const baseWeapon = useGameStore.getState().weapons.pencilThrow
    expect(baseWeapon).toMatchObject({ active: true, pierce: 1 })
    await frameAt(1)
    expect(fireCount()).toBe(1)
    let peak = 0
    // The base projectile consumes its only hit and leaves the active-projectile gate clear.
    for (let i = 1; i <= 20 && targetHit.mock.calls.length === 0; i += 1) {
      await frameAt(1 + i * 0.01)
      peak = Math.max(peak, livePencils())
    }
    expect(peak).toBe(1)
    expect(targetHit).toHaveBeenCalledTimes(1)
    expect(livePencils()).toBe(0)

    // Real store transition used by the level-up card, not a hand-built weapon object.
    await act(async () => {
      useGameStore.getState().applyUpgrade('pencilPierce')
    })
    const piercedWeapon = useGameStore.getState().weapons.pencilThrow
    expect(piercedWeapon).toMatchObject({ active: true, pierce: 2 })

    // The same target is still alive and remains inside the 3zm / 2.25-unit firing circle.
    await frameAt(2)
    expect(fireCount()).toBe(2)
    for (let i = 1; i <= 20 && targetHit.mock.calls.length < 2; i += 1) await frameAt(2 + i * 0.01)
    // First pierced hit does not kill this target and does not spend the pencil.
    expect(targetHit).toHaveBeenCalledTimes(2)
    expect(livePencils()).toBe(1)

    // So the next normal cooldown must still produce a projectile.
    await frameAt(2.6)
    expect(fireCount()).toBe(3)
    peak = 0
    for (let i = 1; i <= 2; i += 1) {
      await frameAt(2.6 + i * 0.01)
      peak = Math.max(peak, livePencils())
    }
    expect(peak).toBe(2)
  })

  it('removes an in-flight pencil when the real level-up phase pauses projectile frames', async () => {
    const target = enemyPool.spawn({ type: 'E01', x: 0, y: 0, z: 2, hp: 100, maxHp: 100 })
    enemyPool.setHitHandler(target, vi.fn())

    await frameAt(1)
    await frameAt(1.01)
    await frameAt(1.02)
    expect(livePencils()).toBe(1)

    // gainXp is the production transition that changes phase to levelup and
    // stops usePlayingFrame callbacks. The visible projectile must not remain
    // frozen while the choice overlay is open.
    await act(async () => {
      useGameStore.getState().gainXp(useGameStore.getState().player.xpToNext)
    })

    expect(useGameStore.getState().phase).toBe('levelup')
    expect(livePencils()).toBe(0)
  })
})
