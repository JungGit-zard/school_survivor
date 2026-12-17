// Rosari's see-through body (lib/heroSight.js has the why and the builders). Play screen only:
// Player.jsx mounts it; title, Studio and her room never do. Costs at most 3 draw calls and 1 shader program.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { GRAPHICS_STUDIO_TUNING_EVENT } from '../lib/graphicsStudioConfig.js'
import { enemyBodies, enemyPool, playerPos } from '../lib/refs.js'
import { HERO_SIGHT_MAX_PARTS, buildHeroSightGeometry, collectHeroParts, createHeroSightMaterials, crowdMayCoverHero, setHeroRim, stepHeroRim, writeHeroPartRows } from '../lib/heroSight.js'

const noRaycast = () => null

// Sits next to the model inside its group (so the hit blink hides both). buildKey = model + outfit.
export function HeroSeeThrough({ rootRef, buildKey }) {
  const state = useMemo(() => {
    const rows = new Float32Array(HERO_SIGHT_MAX_PARTS * 12)
    const materials = createHeroSightMaterials(rows)
    // A one-triangle stand-in lets the stage-entry warm-up compile the shader before the first crowd.
    const empty = new THREE.BufferGeometry()
    for (const [name, size] of [['position', 3], ['normal', 3], ['aRim', 3], ['aColor', 3], ['aPart', 1]]) empty.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3 * size), size))
    const mesh = (material, order) => { const x = new THREE.Mesh(empty, material); x.frustumCulled = false; x.renderOrder = order; x.raycast = noRaycast; x.userData.heroSight = true; return x }
    const fill = mesh(materials.fill, 91); const rim = mesh(materials.rim, 92); const edge = mesh(materials.edge, 93)
    const parts = []
    fill.onBeforeRender = () => { writeHeroPartRows(rows, parts); materials.fill.uniformsNeedUpdate = true }
    rim.onBeforeRender = () => { materials.rim.uniformsNeedUpdate = true }
    edge.onBeforeRender = () => { materials.edge.uniformsNeedUpdate = true }
    return { rows, materials, empty, rim, edge, fill, parts, grow: 0 }
  }, [])
  const wait = useRef(0)
  useEffect(() => {
    const rebuild = () => { wait.current = 2 } // two frames later: the model and its Studio colours are in place by then
    rebuild()
    window.addEventListener(GRAPHICS_STUDIO_TUNING_EVENT, rebuild)
    return () => window.removeEventListener(GRAPHICS_STUDIO_TUNING_EVENT, rebuild)
  }, [buildKey])
  useEffect(() => () => {
    if (state.fill.geometry !== state.empty) state.fill.geometry.dispose()
    state.empty.dispose(); state.materials.rim.dispose(); state.materials.edge.dispose(); state.materials.fill.dispose()
  }, [state])
  useFrame((_, delta) => {
    if (wait.current > 0 && --wait.current === 0) {
      const root = rootRef.current
      root?.updateWorldMatrix(true, true)
      collectHeroParts(root, state.parts)
      if (!state.parts.length) wait.current = 10 // model still loading
      else {
        const old = state.fill.geometry
        const geometry = buildHeroSightGeometry(state.parts)
        state.rim.geometry = state.edge.geometry = state.fill.geometry = geometry
        if (old !== state.empty) old.dispose()
      }
    }
    const built = state.fill.geometry !== state.empty
    // Bosses, Matilda and event actors live outside the pool (enemyBodies): keep the copy on while any of them is alive.
    const crowded = built && crowdMayCoverHero(enemyPool, playerPos.x, playerPos.z)
    state.grow = stepHeroRim(state.grow, crowded, delta); setHeroRim(state.materials, state.grow)
    const show = !built || state.grow > 0 || enemyBodies.size > 0
    state.rim.visible = state.edge.visible = state.fill.visible = show
  })
  return <><primitive object={state.rim} /><primitive object={state.edge} /><primitive object={state.fill} /></>
}
