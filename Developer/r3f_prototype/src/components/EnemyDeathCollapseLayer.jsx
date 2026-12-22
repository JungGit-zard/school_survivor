// 2026-12-20 opt #4: the zombie death collapse, pooled.
//
// Before: every kill mounted <EnemyDeathCollapse> = 12 CollapsePart components, each with its own toon + outline
// material, two box geometries and a frame callback (24 materials, 24 geometries, 24 draws per kill, up to 12 kills
// live = 288 draws), plus an Enemies re-render on spawn and on removal.
// Now: one body InstancedMesh + one outline InstancedMesh (2 draws, built once), the same 12 parts, the same motion
// (lib/enemyDeathCollapse.js createCollapseMotion, ported line for line from CollapsePart below), the same colours
// (EnemyDeathCollapse resolvePartColor on crowdPalette(type) — every enemy type from its own palette data, no type
// list here) and the same look as the runtime StudioTunedGroup pair produced:
//   body    = displayColor (Studio colour kernel of 'enemy-death-collapse'), emissive = that colour × emissiveIntensity,
//             transparent, depthWrite off, toneMapped off, stencil ref 1 (toonMat), part opacity per instance
//   outline = outlineMat hull × inflateScale(part.outlineScale) × Studio thickness factor, tuned outline colour,
//             part opacity × 0.72 (eyes 0.25) per instance, like the old per-frame material.opacity write
//   matrix  = studioRoot('enemy-death-collapse') · studioRoot('enemy-death-NN') · part group · box size
// Instances are drawn back to front (the old meshes were sorted by three as separate transparent objects).
// Studio part/group tunings of these items move single meshes of the old tree; while any exists the pool switches off
// and Enemies falls back to the old <EnemyDeathCollapse> mount (Studio = game). Studio preview and the Stage 6 story
// scene keep using EnemyDeathCollapse directly.
// New shader programs (stage-entry warm-up must learn them): 'pooled-collapse-body-v1' (toon + instancing colour +
// instance alpha/emissive) and the outline's MeshBasic + instancing + 'pooled-instance-alpha-v1'. The layer is visible
// with count 0 from mount, so compileAsync of the scene picks both up.
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { createOutlineHullMaterial, getToonGradient, inflateScale, setOutlineHullOpacity } from '../lib/toon.js'
import {
  ENEMY_DEATH_COLLAPSE_LIFETIME_MS,
  ENEMY_DEATH_COLLAPSE_STYLES,
  ZOMBIE_COLLAPSE_PARTS,
  collapsePieceScaleForStyle,
  collapseStyleForIntensity,
  createCollapseMotion,
  resolveCollapsePartOpacity,
  seededCollapseNoise,
} from '../lib/enemyDeathCollapse.js'
import { crowdPalette } from '../lib/crowdPalette.js'
import { ZOMBIE_PALETTE } from './ZombieMesh.jsx'
import { DEATH_DEBRIS_RENDER_ORDER, resolvePartColor } from './EnemyDeathCollapse.jsx'
import { installInstanceAlpha, markInstanceAttributePrefix } from './ZombieInstanceLayer.jsx'
import { getStudioOutlineScaleFactor, tuneStudioColorInto } from './StudioTunedGroup.jsx'
import { composeStudioRootMatrix, hasStudioPartTunings, studioTuningFor, watchStudioTunings } from '../lib/pooledStudioTuning.js'

export const DEATH_COLLAPSE_POOL_CAP = 12 // = the old pushBounded(collapses, …, 12) / slice(-12)
export const DEATH_COLLAPSE_ITEM_ID = 'enemy-death-collapse'
const STYLE_ITEM_IDS = ENEMY_DEATH_COLLAPSE_STYLES.map((_, i) => `enemy-death-${String(i + 1).padStart(2, '0')}`)
const PARTS = ZOMBIE_COLLAPSE_PARTS
const PART_COUNT = PARTS.length
const INSTANCE_CAP = DEATH_COLLAPSE_POOL_CAP * PART_COUNT

const clamp01 = (v) => Math.max(0, Math.min(1, v))
const easeOut = (v) => 1 - Math.pow(1 - clamp01(v), 3)
const WHITE = new THREE.Color(0xffffff)
const _c = new THREE.Color()
const _base = new THREE.Color()
const _m = new THREE.Matrix4()
const _part = new THREE.Matrix4()
const _pos = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _e = new THREE.Euler(0, 0, 0, 'XYZ')

// Same seed as EnemyDeathCollapse collapseVariantSeed (kept for parity; the style bag ignores it today).
function variantSeed(id, position) {
  const n = Number(id)
  const idSeed = Number.isFinite(n) ? n : String(id).split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0)
  return idSeed * 17.17 + (position?.[0] ?? 0) * 19.31 + (position?.[2] ?? 0) * 23.73
}

function bodyMaterial() {
  // toonMat(): MeshToon + toon gradient + stencil write ref 1. Colour comes from the instance colour; emissive white ×
  // intensity × instance colour = applyStudioTuning's emissive.copy(color) × emissiveIntensity.
  const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: getToonGradient(), emissive: 0xffffff, emissiveIntensity: 0.14 })
  m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = THREE.AlwaysStencilFunc; m.stencilZPass = THREE.ReplaceStencilOp
  m.transparent = true; m.depthWrite = false; m.depthTest = true; m.toneMapped = false
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float instanceAlpha; varying float pooledInstanceAlpha;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\npooledInstanceAlpha = instanceAlpha;')
    shader.fragmentShader = `varying float pooledInstanceAlpha;\n${shader.fragmentShader}`
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance *= vColor;\n#endif')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= pooledInstanceAlpha;')
  }
  m.customProgramCacheKey = () => 'pooled-collapse-body-v1'
  return m
}

function instanced(geometry, material, alphaInstall) {
  const mesh = new THREE.InstancedMesh(geometry, material, INSTANCE_CAP)
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const alpha = alphaInstall(geometry, material)
  alpha.setUsage(THREE.DynamicDrawUsage)
  mesh.count = 0
  mesh.visible = true // visible at count 0 so the scene warm-up compiles it
  return { mesh, alpha }
}

export function createDeathCollapseSystem() {
  const bodyMat = bodyMaterial()
  const body = instanced(new THREE.BoxGeometry(1, 1, 1), bodyMat, (g, m) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(INSTANCE_CAP).fill(1), 1)
    g.setAttribute('instanceAlpha', a)
    return a
  })
  body.mesh.setColorAt(0, _c.set(0xffffff))
  body.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
  // 2026-12-23 Terry "좀비 파편되는 거 절대로 가리지 마": after every effect (20-50) and the spawn smoke (100).
  body.mesh.renderOrder = DEATH_DEBRIS_RENDER_ORDER + 1
  body.mesh.name = 'death-collapse-bodies'
  // 몸(투명, 인스턴스 알파)과 함께 사라지는 헐: 투명 패스에 남긴다(fades, lib/toon.js 규칙 3.9).
  const outlineMaterial = createOutlineHullMaterial({ opacity: 1, fades: true })
  outlineMaterial.depthTest = true
  const outline = instanced(new THREE.BoxGeometry(1, 1, 1), outlineMaterial, (g, m) => installInstanceAlpha(g, m, INSTANCE_CAP))
  outline.mesh.renderOrder = DEATH_DEBRIS_RENDER_ORDER
  outline.mesh.name = 'death-collapse-outlines'

  const slots = Array.from({ length: DEATH_COLLAPSE_POOL_CAP }, () => ({
    live: false, startedAt: 0, order: 0, styleIndex: -1, ox: 0, oy: 0, oz: 0, vs: 1, piece: 1,
    motion: new Array(PART_COUNT), p: Array.from({ length: PART_COUNT }, () => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 })),
    color: new Float32Array(PART_COUNT * 3),
  }))
  const studio = {
    tuning: studioTuningFor({}, DEATH_COLLAPSE_ITEM_ID),
    outer: new THREE.Matrix4(), styles: STYLE_ITEM_IDS.map(() => new THREE.Matrix4()), outlineFactor: 1,
  }
  const roots = STYLE_ITEM_IDS.map(() => new THREE.Matrix4())
  const refreshRoots = () => roots.forEach((r, i) => r.multiplyMatrices(studio.outer, studio.styles[i]))
  refreshRoots()
  let order = 0
  // per-instance scratch for the back-to-front sort
  const depth = new Float32Array(INSTANCE_CAP)
  const idx = Array.from({ length: INSTANCE_CAP }, (_, i) => i)
  const world = new Float32Array(INSTANCE_CAP * 16)
  const sizeOf = new Float32Array(INSTANCE_CAP * 4) // sx, sy, sz, outline scale
  const alphaOf = new Float32Array(INSTANCE_CAP * 2) // body, outline
  const colorOf = new Float32Array(INSTANCE_CAP * 3)
  const byDepth = (a, b) => depth[a] - depth[b]

  function spawn(entry, now = performance.now()) {
    let slot = slots.find((s) => !s.live)
    if (!slot) slot = slots.reduce((a, b) => (a.order <= b.order ? a : b)) // the oldest goes, as slice(-12) dropped it
    const position = entry.position ?? [0, 0, 0]
    const style = ENEMY_DEATH_COLLAPSE_STYLES.includes(entry.styleOverride)
      ? entry.styleOverride
      : collapseStyleForIntensity(entry.intensity ?? 'medium', variantSeed(entry.id, position))
    const palette = crowdPalette(entry.type, ZOMBIE_PALETTE[entry.type] ?? ZOMBIE_PALETTE.E01)
    const vs = entry.visualScale
    slot.live = true; slot.startedAt = now; slot.order = ++order
    slot.styleIndex = ENEMY_DEATH_COLLAPSE_STYLES.indexOf(style)
    slot.ox = position[0]; slot.oy = position[1]; slot.oz = position[2]; slot.vs = vs
    slot.piece = collapsePieceScaleForStyle(style)
    for (let i = 0; i < PART_COUNT; i += 1) {
      const part = PARTS[i]
      const seed = position[0] * 17.1 + position[2] * 31.7 + i * 13.37
      slot.motion[i] = createCollapseMotion({ seed, part, index: i, style })
      const base = part.rotation ?? [0, 0, 0]
      const p = slot.p[i]
      p.x = position[0] + part.offset[0] * vs; p.y = position[1] + part.offset[1] * vs; p.z = position[2] + part.offset[2] * vs
      p.rx = base[0] + (seededCollapseNoise(seed + 5) - 0.5) * 0.18
      p.ry = base[1] + seededCollapseNoise(seed + 6) * Math.PI * 2
      p.rz = base[2] + (seededCollapseNoise(seed + 7) - 0.5) * 0.18
      _base.set(resolvePartColor(part, palette))
      if (part.color !== 'eye') _base.setHex(_base.lerp(WHITE, 0.12).getHex()) // displayColor, hex-rounded as before
      tuneStudioColorInto(_c, _base, studio.tuning).toArray(slot.color, i * 3)
    }
    return slot
  }

  // CollapsePart's useFrame, writing into _pos/_e instead of a group. Returns the part opacity.
  function movePart(slot, i, elapsed, delta) {
    const part = PARTS[i]; const v = slot.motion[i]; const p = slot.p[i]; const vs = slot.vs
    const ox = slot.ox; const oy = slot.oy; const oz = slot.oz
    if (v.mode === 'sidePivot') {
      const baseX = ox + part.offset[0] * vs; const baseY = oy + part.offset[1] * vs; const baseZ = oz + part.offset[2] * vs
      const pivotX = ox + v.pivotXOffset * vs; const pivotY = oy + v.pivotYOffset * vs; const pivotZ = oz + v.pivotZOffset * vs
      const fallT = easeOut(elapsed / 430)
      const angle = -v.pivotDirection * v.pivotAngle * fallT
      const cos = Math.cos(angle); const sin = Math.sin(angle)
      const dx = baseX - pivotX; const dy = baseY - pivotY
      _pos.set(pivotX + dx * cos - dy * sin, pivotY + dx * sin + dy * cos, pivotZ + (baseZ - pivotZ) + v.z * vs * fallT)
      _e.set(p.rx + v.rx * fallT, p.ry + v.ry * fallT, p.rz + angle)
      return resolveCollapsePartOpacity(elapsed, v)
    }
    if (v.mode === 'proneSink') {
      const baseX = ox + part.offset[0] * vs; const baseY = oy + part.offset[1] * vs; const baseZ = oz + part.offset[2] * vs
      const proneT = easeOut(elapsed / 300)
      const sinkT = easeOut((elapsed - 380) / 260)
      _pos.set(baseX + v.x * vs * proneT, baseY + v.y * 0.45 * vs * proneT - v.sinkDepth * vs * sinkT, baseZ + v.z * vs * proneT)
      _e.set(p.rx + v.rx * proneT, p.ry + v.ry * proneT, p.rz + v.rz * proneT)
      return resolveCollapsePartOpacity(elapsed, v)
    }
    if (elapsed - v.delayMs >= 0) {
      v.y -= v.gravity * delta
      const linDamping = Math.max(0, 1 - (v.linearDamping ?? 2.6) * delta)
      const spinDamping = Math.max(0, 1 - (v.spinDamping ?? 1.1) * delta)
      v.x *= linDamping; v.z *= linDamping
      v.rx *= spinDamping; v.ry *= spinDamping; v.rz *= spinDamping
      const motionScale = (v.distanceScale ?? vs) * 0.5
      p.x += v.x * delta * motionScale; p.y += v.y * delta * motionScale; p.z += v.z * delta * motionScale
      p.rx += v.rx * delta; p.ry += v.ry * delta; p.rz += v.rz * delta
      const floorY = oy + v.settleY * vs
      if (p.y < floorY) { p.y = floorY; v.y = 0; v.x *= 0.72; v.z *= 0.72 }
    }
    const sink = Math.min(1, Math.max(0, elapsed / 380))
    _pos.set(p.x, p.y - sink * 0.08 * vs, p.z)
    _e.set(p.rx, p.ry, p.rz)
    return resolveCollapsePartOpacity(elapsed, v)
  }

  /** Advance every live collapse and write both instanced meshes. viewMatrix (camera.matrixWorldInverse) orders them. */
  function step(delta, now = performance.now(), viewMatrix = null) {
    let n = 0
    for (const slot of slots) {
      if (!slot.live) continue
      const elapsed = now - slot.startedAt
      if (elapsed >= ENEMY_DEATH_COLLAPSE_LIFETIME_MS) { slot.live = false; continue } // the old onDone timer
      const root = slot.styleIndex >= 0 ? roots[slot.styleIndex] : studio.outer
      for (let i = 0; i < PART_COUNT; i += 1) {
        const part = PARTS[i]
        const opacity = movePart(slot, i, elapsed, delta)
        _part.compose(_pos, _q.setFromEuler(_e), _s.set(1, 1, 1))
        _m.multiplyMatrices(root, _part).toArray(world, n * 16)
        const k = slot.vs * slot.piece
        sizeOf[n * 4] = part.size[0] * k; sizeOf[n * 4 + 1] = part.size[1] * k; sizeOf[n * 4 + 2] = part.size[2] * k
        sizeOf[n * 4 + 3] = inflateScale(part.outlineScale ?? 1.06) * studio.outlineFactor
        alphaOf[n * 2] = opacity; alphaOf[n * 2 + 1] = opacity * (part.color === 'eye' ? 0.25 : 0.72)
        colorOf[n * 3] = slot.color[i * 3]; colorOf[n * 3 + 1] = slot.color[i * 3 + 1]; colorOf[n * 3 + 2] = slot.color[i * 3 + 2]
        if (viewMatrix) {
          const e = viewMatrix.elements; const o = n * 16
          depth[n] = e[2] * world[o + 12] + e[6] * world[o + 13] + e[10] * world[o + 14] + e[14] // view z (more negative = farther)
        } else depth[n] = 0
        n += 1
      }
    }
    const order = idx.slice(0, n)
    if (viewMatrix) order.sort(byDepth) // far → near, like three's transparent painter sort
    for (let j = 0; j < n; j += 1) {
      const src = order[j]
      _m.fromArray(world, src * 16)
      const sx = sizeOf[src * 4]; const sy = sizeOf[src * 4 + 1]; const sz = sizeOf[src * 4 + 2]; const os = sizeOf[src * 4 + 3]
      _part.copy(_m).scale(_s.set(sx, sy, sz))
      body.mesh.setMatrixAt(j, _part)
      _part.copy(_m).scale(_s.set(sx * os, sy * os, sz * os))
      outline.mesh.setMatrixAt(j, _part)
      body.alpha.array[j] = alphaOf[src * 2]
      outline.alpha.array[j] = alphaOf[src * 2 + 1]
      body.mesh.instanceColor.array[j * 3] = colorOf[src * 3]
      body.mesh.instanceColor.array[j * 3 + 1] = colorOf[src * 3 + 1]
      body.mesh.instanceColor.array[j * 3 + 2] = colorOf[src * 3 + 2]
    }
    for (const x of [body, outline]) {
      x.mesh.count = n
      markInstanceAttributePrefix(x.mesh.instanceMatrix, n, 16)
      markInstanceAttributePrefix(x.alpha, n, 1)
    }
    markInstanceAttributePrefix(body.mesh.instanceColor, n, 3)
    return n
  }

  // Root tuning of the outer item = materials + transform; each style item adds its transform (its own material
  // tuning was always overwritten by the outer group's apply, which runs last). Returns whether the pool may run.
  function applyStudioTunings(tunings) {
    studio.tuning = studioTuningFor(tunings, DEATH_COLLAPSE_ITEM_ID)
    composeStudioRootMatrix(studio.outer, studio.tuning)
    STYLE_ITEM_IDS.forEach((id, i) => composeStudioRootMatrix(studio.styles[i], studioTuningFor(tunings, id)))
    refreshRoots()
    studio.outlineFactor = getStudioOutlineScaleFactor(studio.tuning)
    outlineMaterial.color.set(studio.tuning.outlineColor)
    setOutlineHullOpacity(outlineMaterial, outlineMaterial.opacity) // 사망 붕괴 헐은 fades(투명 패스 유지, lib/toon.js)
    bodyMat.emissiveIntensity = studio.tuning.emissiveIntensity
    outlineMaterial.needsUpdate = true
    return !hasStudioPartTunings(tunings, [DEATH_COLLAPSE_ITEM_ID, ...STYLE_ITEM_IDS])
  }

  const liveCount = () => slots.reduce((sum, s) => sum + (s.live ? 1 : 0), 0)
  function reset() { for (const s of slots) s.live = false; step(0) }
  function dispose() {
    for (const x of [body, outline]) { x.mesh.geometry.dispose(); x.mesh.material.dispose(); x.mesh.dispose() }
  }
  return { body: body.mesh, outline: outline.mesh, spawn, step, reset, dispose, liveCount, applyStudioTunings, studio }
}

// The mounted layer (Enemies) registers itself here; emitEnemyDeathVisual spawns into it, or falls back to the old
// per-kill React mount when no layer is mounted or a Studio part tuning needs the real tree.
let activeSystem = null
let pooledAllowed = true
export function spawnPooledDeathCollapse(entry) {
  if (!activeSystem || !pooledAllowed || !entry?.position) return false
  activeSystem.spawn(entry)
  return true
}

export default function EnemyDeathCollapseLayer() {
  const system = useMemo(() => createDeathCollapseSystem(), [])
  const watch = useMemo(() => ({ current: null }), [])
  useEffect(() => {
    activeSystem = system
    watch.current = watchStudioTunings((tunings) => { pooledAllowed = system.applyStudioTunings(tunings) })
    return () => {
      watch.current?.dispose(); watch.current = null
      if (activeSystem === system) activeSystem = null
      system.dispose()
    }
  }, [system, watch])
  // Runs whatever the game phase, like the old per-part frame callbacks (performance.now() clock).
  useFrame(({ camera }, delta) => {
    watch.current?.check()
    system.step(delta, performance.now(), camera.matrixWorldInverse)
  })
  return (
    <>
      <primitive object={system.outline} />
      <primitive object={system.body} />
    </>
  )
}
