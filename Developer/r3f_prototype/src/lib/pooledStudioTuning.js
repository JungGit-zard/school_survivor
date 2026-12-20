// Studio tuning for pooled (InstancedMesh) effects that replaced a per-event React mount wrapped in StudioTunedGroup
// (2026-12-20 graphics optimisation: death collapse #4, hit spark / critical star #7).
//
// The old mounts were <StudioTunedGroup itemId>…</StudioTunedGroup>: a root transform group plus applyStudioTuning on
// the materials (colour kernel, outline colour/opacity/thickness, emissive). The pooled layers apply the same root
// values from here, with the same functions StudioTunedGroup uses, so Studio, game and preview keep showing one object.
// Part / group tunings (`<item>::part::…`) move single meshes inside the old tree; a pool cannot reproduce those, so a
// caller checks hasStudioPartTunings() and keeps the old React path for as long as such a tuning exists.
// No local storage, no fallback values: this only reads the Firebase runtime dataset (loadStudioTunings), like
// StudioTunedGroup, and an unhydrated runtime reads as "no tuning" exactly as it does there.
import * as THREE from 'three'
import { DEFAULT_STUDIO_TUNING, GRAPHICS_STUDIO_TUNING_EVENT, loadStudioTunings, normalizeStudioTuning } from './graphicsStudioConfig.js'
import { getFirebaseStudioRuntimeState } from './studioRuntimeState.js'
import { getStudioTransformProps } from '../components/StudioTunedGroup.jsx'

const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _e = new THREE.Euler()

export function studioTuningFor(tunings, itemId) {
  return normalizeStudioTuning(tunings?.[itemId] ?? DEFAULT_STUDIO_TUNING)
}

/** out = the StudioTunedGroup root group's local matrix for this tuning (scale · rotation XYZ · position). */
export function composeStudioRootMatrix(out, tuning) {
  const t = getStudioTransformProps(tuning)
  _p.set(t.position[0], t.position[1], t.position[2])
  _q.setFromEuler(_e.set(t.rotation[0], t.rotation[1], t.rotation[2]))
  _s.set(t.scale[0], t.scale[1], t.scale[2])
  return out.compose(_p, _q, _s)
}

export function isIdentityMatrix(m) {
  const e = m.elements
  for (let i = 0; i < 16; i += 1) if (e[i] !== (i % 5 === 0 ? 1 : 0)) return false
  return true
}

/** True when any saved part or group tuning exists for one of these items. */
export function hasStudioPartTunings(tunings, itemIds) {
  if (!tunings) return false
  const ids = Array.isArray(itemIds) ? itemIds : [itemIds]
  for (const key of Object.keys(tunings)) {
    for (const id of ids) {
      if (key.startsWith(`${id}::part::`) || key.startsWith(`${id}::group::`)) return true
    }
  }
  return false
}

/**
 * Calls fn(tunings) now and whenever the Studio runtime tunings change (Apply event or a new hydrated dataset).
 * Returns { check(), dispose() }: check() is a cheap per-frame reference compare that catches a dataset swap that
 * arrived without an event (same guard StudioTunedGroup runs on mount).
 */
export function watchStudioTunings(fn) {
  let datasets = getFirebaseStudioRuntimeState()?.datasets
  const refresh = () => { datasets = getFirebaseStudioRuntimeState()?.datasets; fn(loadStudioTunings()) }
  refresh()
  if (typeof window !== 'undefined') window.addEventListener(GRAPHICS_STUDIO_TUNING_EVENT, refresh)
  return {
    check() { if (getFirebaseStudioRuntimeState()?.datasets !== datasets) refresh() },
    dispose() { if (typeof window !== 'undefined') window.removeEventListener(GRAPHICS_STUDIO_TUNING_EVENT, refresh) },
  }
}
