// @vitest-environment jsdom
// 2026-12-09 regression (peer QA after A2 commit 27648351): Stage 7 (or 6) shown once, then Stage 8 in the same page load → the
// Stage 8 stall shells render pitch black until reload. The earlier stage's Studio pass (applyStudioTuning) stores the untuned
// original colour on the SHARED prop material as userData.studioBaseColor (a THREE.Color). Material.clone() deep-copies userData
// through JSON, so a clone made after that (the Stage 8 stall-shell material, the hit-flash copy) held the number 16777215, and
// the next tuning pass computed NaN from it = black. The clones must keep a real Color.
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { applyStudioTuning } from '../StudioTunedGroup.jsx'
import { DEFAULT_STUDIO_TUNING } from '../../lib/graphicsStudioConfig.js'
import { getSchoolyardPropMaterial } from './schoolyardProps.js'
import { createStallHitFx, attachStallHitSlot, disposeStallHitFx, getStallFlashTwin } from '../breakableStallHitFx.js'

// Canvas stub (the toon gradient / sign atlases draw on a 2D canvas under jsdom).
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
  fillStyle: '', font: '', textAlign: '', textBaseline: '', strokeStyle: '', lineWidth: 0, lineJoin: '',
  fillRect() {}, clearRect() {}, fillText() {}, strokeText() {}, save() {}, restore() {}, translate() {}, rotate() {}, beginPath() {}, arc() {}, fill() {}, ellipse() {},
  measureText: (t) => ({ width: t.length * 30 }), createRadialGradient: () => ({ addColorStop() {} }),
})

const usable = (c) => c?.isColor === true
const finiteNonBlack = (c) => [c.r, c.g, c.b].every(Number.isFinite) && c.r + c.g + c.b > 0.05

describe('Stage 8 stall shell / hit-flash clones survive an earlier stage\'s Studio tuning (no black stalls)', () => {
  // 1 · an earlier stage's board: a prop mesh on the shared material goes through the Studio pass (stores studioBaseColor)
  const shared = getSchoolyardPropMaterial()
  const earlier = new THREE.Group(); earlier.add(new THREE.Mesh(new THREE.BoxGeometry(), shared))
  applyStudioTuning(earlier, DEFAULT_STUDIO_TUNING) // no custom colour → tuned in place on the shared material

  it('the cause: the shared material now holds a Color, and a plain Material.clone() turns it into a number', () => {
    expect(usable(shared.userData.studioBaseColor)).toBe(true)
    const plain = THREE.Material.prototype.clone.call(shared)
    expect(typeof plain.userData.studioBaseColor).toBe('number')
  })

  it('the stall-shell material (built after that) keeps a usable original colour, and tuning it gives a real colour', async () => {
    const { getMarketStallShellMaterial } = await import('./marketStallModel.js') // first built here, after the Stage 7 pass
    const shell = getMarketStallShellMaterial()
    expect(usable(shell.userData.studioBaseColor)).toBe(true)
    expect(shell.userData.studioBaseColor.equals(shared.userData.studioBaseColor)).toBe(true)
    expect(shell.userData.studioMaterialOwner).toBeUndefined()
    const stage8 = new THREE.Group(); stage8.add(new THREE.Mesh(new THREE.BoxGeometry(), shell))
    applyStudioTuning(stage8, DEFAULT_STUDIO_TUNING)
    expect(finiteNonBlack(shell.color)).toBe(true)
    applyStudioTuning(stage8, { ...DEFAULT_STUDIO_TUNING, color: '#c0e0ff' }) // custom tuning: Studio isolates (clones) again
    stage8.traverse((m) => { if (m.isMesh) expect(finiteNonBlack(m.material.color)).toBe(true) })
  })

  it('the hit-flash copy (breakableStallHitFx) keeps a usable original colour too, and restores the shell', async () => {
    const { getMarketStallShellMaterial } = await import('./marketStallModel.js')
    const shell = getMarketStallShellMaterial()
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), shell)
    const visual = new THREE.Group(); visual.add(mesh)
    const fx = createStallHitFx(1)
    attachStallHitSlot(fx, 0, { visual, solidMesh: mesh, rect: { x: 0, z: 0, halfX: 1.2, halfZ: 0.75 }, gaugeY: 2.4 })
    expect(mesh.material).toBe(shell) // opt #32: no per-stall clone; the flash swaps in one shared twin only while flashing
    expect(usable(getStallFlashTwin(shell).userData.studioBaseColor)).toBe(true)
    applyStudioTuning(visual, DEFAULT_STUDIO_TUNING)
    expect(finiteNonBlack(mesh.material.color)).toBe(true)
    disposeStallHitFx(fx)
    expect(mesh.material).toBe(shell)
  })

  it('the shared material\'s own clone() (every prop clone, e.g. Studio isolate) re-seats the Color as well', () => {
    const copy = shared.clone()
    expect(usable(copy.userData.studioBaseColor)).toBe(true)
    expect(copy.userData.studioBaseColor).not.toBe(shared.userData.studioBaseColor)
  })
})
