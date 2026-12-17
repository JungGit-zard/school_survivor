// Rosari's ground ring and see-through body (lib/heroSight.js has the why and the builders). Play screen only:
// Player.jsx mounts both; title, Studio and her room never do. Costs at most 4 draw calls and 2 shader programs.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { GRAPHICS_STUDIO_TUNING_EVENT } from '../lib/graphicsStudioConfig.js'
import { enemyBodies, enemyPool, playerPos } from '../lib/refs.js'
import { HERO_SIGHT_MAX_PARTS, buildHeroRingGeometry, buildHeroSightGeometry, collectHeroParts, createHeroRingMaterials, createHeroSightMaterials, crowdMayCoverHero, writeHeroPartRows } from '../lib/heroSight.js'

// World radius: a little wider than her shoulders, always wider than a fodder zombie's feet.
export const HERO_RING_RADIUS = 0.46
export const HERO_RING_Y = 0.034 // over floor decals, shadows (0.018) and enemy rings (0.026)
const noRaycast = () => null

export function HeroGroundRing({ y = HERO_RING_Y }) {
  const geometry = useMemo(() => buildHeroRingGeometry(), [])
  const materials = useMemo(() => createHeroRingMaterials(), [])
  useEffect(() => () => { geometry.dispose(); materials.ring.dispose(); materials.through.dispose() }, [geometry, materials])
  return (
    <group name="hero-ground-ring" position={[0, y, 0]} scale={[HERO_RING_RADIUS, 1, HERO_RING_RADIUS]}>
      <mesh geometry={geometry} material={materials.ring} renderOrder={3} raycast={noRaycast} />
      <mesh geometry={geometry} material={materials.through} renderOrder={89} raycast={noRaycast} />
    </group>
  )
}

// Sits next to the model inside its group (so the hit blink hides both). buildKey = model + outfit.
export function HeroSeeThrough({ rootRef, buildKey }) {
  const state = useMemo(() => {
    const rows = new Float32Array(HERO_SIGHT_MAX_PARTS * 12)
    const materials = createHeroSightMaterials(rows)
    // A one-triangle stand-in lets the stage-entry warm-up compile the shader before the first crowd.
    const empty = new THREE.BufferGeometry()
    for (const [name, size] of [['position', 3], ['normal', 3], ['aRim', 3], ['aColor', 3], ['aPart', 1]]) empty.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3 * size), size))
    const mesh = (material, order) => { const x = new THREE.Mesh(empty, material); x.frustumCulled = false; x.renderOrder = order; x.raycast = noRaycast; x.userData.heroSight = true; return x }
    const rim = mesh(materials.rim, 91); const fill = mesh(materials.fill, 92)
    const parts = []
    rim.onBeforeRender = () => { writeHeroPartRows(rows, parts); materials.rim.uniformsNeedUpdate = true }
    fill.onBeforeRender = () => { materials.fill.uniformsNeedUpdate = true }
    return { rows, materials, empty, rim, fill, parts }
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
    state.empty.dispose(); state.materials.rim.dispose(); state.materials.fill.dispose()
  }, [state])
  useFrame(() => {
    if (wait.current > 0 && --wait.current === 0) {
      const root = rootRef.current
      root?.updateWorldMatrix(true, true)
      collectHeroParts(root, state.parts)
      if (!state.parts.length) wait.current = 10 // model still loading
      else {
        const old = state.fill.geometry
        const geometry = buildHeroSightGeometry(state.parts)
        state.rim.geometry = geometry; state.fill.geometry = geometry
        if (old !== state.empty) old.dispose()
      }
    }
    const built = state.fill.geometry !== state.empty
    // Bosses, Matilda and event actors live outside the pool (enemyBodies): keep the copy on while any of them is alive.
    const show = !built || enemyBodies.size > 0 || crowdMayCoverHero(enemyPool, playerPos.x, playerPos.z)
    state.rim.visible = show; state.fill.visible = show
  })
  return <><primitive object={state.rim} /><primitive object={state.fill} /></>
}
