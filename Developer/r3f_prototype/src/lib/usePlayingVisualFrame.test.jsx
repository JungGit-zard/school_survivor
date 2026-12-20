// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const frameCallbacks = []
vi.mock('@react-three/fiber', () => ({ useFrame: (callback) => { frameCallbacks.push(callback) } }))

const { usePlayingFrame, usePlayingVisualFrame } = await import('./usePlayingFrame.js')
const { useGameStore } = await import('../store/useGameStore.js')

globalThis.IS_REACT_ACT_ENVIRONMENT = true

function Probe({ onStep, onVisual }) {
  usePlayingFrame((_, delta) => onStep(delta))
  usePlayingVisualFrame((_, delta) => onVisual(delta))
  return null
}

describe('usePlayingVisualFrame', () => {
  let root = null
  afterEach(() => {
    act(() => root?.unmount())
    root = null
    frameCallbacks.length = 0
  })

  it('runs once per render frame with the summed fixed-step delta, and not at all when no step is due', () => {
    useGameStore.setState({ phase: 'playing' })
    const steps = []
    const visuals = []
    root = createRoot(document.createElement('div'))
    act(() => root.render(<Probe onStep={(d) => steps.push(d)} onVisual={(d) => visuals.push(d)} />))
    // React may mount twice in dev; the last two subscriptions belong to the live mount.
    const [stepFrame, visualFrame] = frameCallbacks.slice(-2)
    const frame = (delta) => { stepFrame({}, delta); visualFrame({}, delta) }

    frame(3 / 60) // 20 fps-ish: three fixed steps due
    expect(steps).toHaveLength(3)
    expect(visuals).toHaveLength(1)
    expect(visuals[0]).toBeCloseTo(steps.reduce((sum, d) => sum + d, 0), 10)

    frame(1 / 240) // 240 fps: no step due yet
    expect(steps).toHaveLength(3)
    expect(visuals).toHaveLength(1)

    useGameStore.setState({ phase: 'paused' })
    frame(1 / 30)
    expect(steps).toHaveLength(3)
    expect(visuals).toHaveLength(1)
  })
})
