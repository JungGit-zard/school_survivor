import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { StudioAppliedListenerContext } from '../StudioTunedGroup.jsx'
import { GRAPHICS_STUDIO_TUNING_EVENT, TEXTURE_DECALS_EVENT } from '../../lib/graphicsStudioConfig.js'
import {
  buildStaticPropRunMesh,
  collectStaticPropParts,
  getBakeForward,
  hideStaticPropSources,
  planStaticPropRuns,
  restoreStaticPropSources,
  staticPropBakeSignature,
} from '../../lib/staticPropBake.js'

// Renders `children` (static props under their StudioTunedGroups) as the hidden source and draws the merged
// result (lib/staticPropBake.js) next to it.
// When it bakes: at mount, when `bakeKey` changes (placement revision), and after any StudioTunedGroup inside
// has applied a Studio change. All of that happens at stage entry or on a Studio Apply — never from gameplay.
// A bake whose inputs did not change (same signature) does nothing.
export default function StaticPropBake({ name = 'static-prop-bake', bakeKey = null, disabled = false, children }) {
  const rootRef = useRef(null)
  const sourceRef = useRef(null)
  const output = useMemo(() => {
    const group = new THREE.Group()
    group.name = `${name}-merged`
    return group
  }, [name])
  const state = useRef({ hidden: { meshes: [], groups: [] }, signature: null, pending: false, mounted: false, retired: [] })

  const clearOutput = useCallback((immediate = false) => {
    // Old run materials are disposed a moment later, once the new ones hold the shared program,
    // so a re-bake never drops and recompiles the program.
    const old = output.children.slice()
    old.forEach((mesh) => { output.remove(mesh); mesh.geometry.dispose() })
    const materials = old.map((mesh) => mesh.material)
    if (immediate) { materials.forEach((material) => material.dispose()); return }
    if (!materials.length) return
    const retired = state.current.retired
    const entry = { materials, timer: null }
    entry.timer = setTimeout(() => {
      materials.forEach((material) => material.dispose())
      retired.splice(retired.indexOf(entry), 1)
    }, 2000)
    retired.push(entry)
  }, [output])

  const bakeNow = useCallback(() => {
    const s = state.current
    s.pending = false
    const root = rootRef.current
    const source = sourceRef.current
    if (!s.mounted || !root || !source) return
    if (disabled) {
      restoreStaticPropSources(s.hidden)
      clearOutput()
      s.signature = null
      return
    }
    restoreStaticPropSources(s.hidden)
    const { parts, fullyBaked } = collectStaticPropParts(source, root)
    const signature = staticPropBakeSignature(parts)
    if (signature !== s.signature) {
      s.signature = signature
      clearOutput()
      const runs = planStaticPropRuns(parts, getBakeForward(root))
      runs.forEach((run, index) => output.add(buildStaticPropRunMesh(run, name, index)))
      output.userData.staticPropBakeStats = { parts: parts.length, runs: runs.length }
    }
    hideStaticPropSources(source, parts, fullyBaked, s.hidden)
  }, [clearOutput, disabled, name, output])

  // Deferred to a microtask: every StudioTunedGroup of the same commit has applied by then.
  const requestBake = useCallback(() => {
    const s = state.current
    if (s.pending) return
    s.pending = true
    queueMicrotask(bakeNow)
  }, [bakeNow])

  useLayoutEffect(() => {
    state.current.mounted = true
    return () => {
      const s = state.current
      s.mounted = false
      restoreStaticPropSources(s.hidden)
      s.signature = null
      clearOutput(true)
      s.retired.splice(0).forEach(({ materials, timer }) => { clearTimeout(timer); materials.forEach((material) => material.dispose()) })
    }
  }, [clearOutput])

  useLayoutEffect(() => { requestBake() }, [requestBake, bakeKey])

  // Shared cached materials can be retuned by a Studio Apply outside this subtree: re-check after the
  // commit that event causes.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    let timer = null
    const later = () => { clearTimeout(timer); timer = setTimeout(requestBake, 0) }
    window.addEventListener(GRAPHICS_STUDIO_TUNING_EVENT, later)
    window.addEventListener(TEXTURE_DECALS_EVENT, later)
    return () => {
      clearTimeout(timer)
      window.removeEventListener(GRAPHICS_STUDIO_TUNING_EVENT, later)
      window.removeEventListener(TEXTURE_DECALS_EVENT, later)
    }
  }, [requestBake])

  return (
    <group ref={rootRef} name={name}>
      <StudioAppliedListenerContext.Provider value={requestBake}>
        <group ref={sourceRef} name={`${name}-source`}>{children}</group>
      </StudioAppliedListenerContext.Provider>
      <primitive object={output} />
    </group>
  )
}
