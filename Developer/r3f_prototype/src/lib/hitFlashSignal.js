// Hit flash without a React re-render (2026-12-20 opt #5).
//
// A mesh's `hitFlash` / `flash` prop may be a boolean (Studio preview, story scenes — unchanged behaviour) or a
// signal object made by createHitFlashSignal() (Enemy). Enemy flips the signal from its frame code; every flash
// consumer swaps its body mesh to the shared white flash material right away, exactly as the boolean prop did after a
// re-render, and restores the same material afterwards. The prop itself never changes, so no component re-renders.
import { useLayoutEffect } from 'react'
import { getFlashMat } from './toon.js'

export function createHitFlashSignal() {
  return { on: false, subs: new Set() }
}

export function isHitFlashSignal(flash) {
  return !!flash && typeof flash === 'object' && flash.subs instanceof Set
}

export function setHitFlashSignal(signal, on) {
  const next = !!on
  if (!signal || signal.on === next) return
  signal.on = next
  signal.subs.forEach((fn) => fn(next))
}

/** The current flash state of a boolean prop or a signal. */
export function flashActive(flash) {
  return isHitFlashSignal(flash) ? flash.on : !!flash
}

/** fn(on) now and on every change of a signal; a boolean is applied once. Returns the unsubscribe. */
export function subscribeHitFlash(flash, fn) {
  fn(flashActive(flash))
  if (!isHitFlashSignal(flash)) return () => {}
  flash.subs.add(fn)
  return () => { flash.subs.delete(fn) }
}

/**
 * Swaps meshRef's material to the shared flash material while flash is on (boolean prop or signal), keeping Studio
 * tuning off the singleton, and puts the mesh's own (possibly Studio-isolated) material back afterwards.
 */
export function useHitFlashSwap(meshRef, flash) {
  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return undefined
    let restore = null
    const apply = (on) => {
      if (on && !restore) {
        restore = mesh.material
        mesh.material = getFlashMat()
        mesh.userData.studioNonTunable = true
      } else if (!on && restore) {
        mesh.material = restore
        restore = null
        delete mesh.userData.studioNonTunable
      }
    }
    const unsubscribe = subscribeHitFlash(flash, apply)
    return () => { unsubscribe(); apply(false) }
  }, [flash])
}
