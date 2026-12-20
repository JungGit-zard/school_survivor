// @vitest-environment jsdom
// opt #5 (2026-12-20): Enemy's hit flash swaps the body material through a signal — no re-render — and puts the
// mesh's own material back; a boolean prop still works the old way.
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createHitFlashSignal, setHitFlashSignal, useHitFlashSwap } from './hitFlashSignal.js'
import { getFlashMat } from './toon.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillStyle: '', fillRect() {} }) // toon gradient in jsdom

function mount(flash, mesh) {
  let renders = 0
  const ref = { current: mesh }
  function Probe({ flash: f }) { renders += 1; useHitFlashSwap(ref, f); return null }
  const root = createRoot(document.createElement('div'))
  act(() => root.render(<Probe flash={flash} />))
  return { root, renders: () => renders, rerender: (f) => act(() => root.render(<Probe flash={f} />)) }
}

describe('hit flash signal', () => {
  it('swaps to the flash material and back without re-rendering', () => {
    const own = new THREE.MeshToonMaterial()
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), own)
    const signal = createHitFlashSignal()
    const m = mount(signal, mesh)
    expect(mesh.material).toBe(own)
    setHitFlashSignal(signal, true)
    expect(mesh.material).toBe(getFlashMat())
    expect(mesh.userData.studioNonTunable).toBe(true)
    setHitFlashSignal(signal, false)
    expect(mesh.material).toBe(own)
    expect(mesh.userData.studioNonTunable).toBeUndefined()
    expect(m.renders()).toBe(1)
    setHitFlashSignal(signal, true)
    act(() => m.root.unmount())
    expect(mesh.material).toBe(own) // unmounting mid-flash restores too
    expect(signal.subs.size).toBe(0)
  })

  it('keeps the boolean prop behaviour', () => {
    const own = new THREE.MeshToonMaterial()
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), own)
    const m = mount(false, mesh)
    m.rerender(true)
    expect(mesh.material).toBe(getFlashMat())
    m.rerender(false)
    expect(mesh.material).toBe(own)
    act(() => m.root.unmount())
  })
})
