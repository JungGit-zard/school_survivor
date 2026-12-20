// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import * as THREE from 'three'
import { createSchoolyardGround, disposeSchoolyardGround, getSchoolyardTrackLayout } from './schoolyardGround.js'
import { EXPANSION_STAGES } from '../../lib/expansionContent.js'
import { getStageBounds } from '../../lib/stageConfig.js'

beforeAll(() => vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillStyle: '', fillRect() {} }))

const goalsAt = (z) => [{ id: 'n', xUnits: 0, zUnits: -z, halfXUnits: 1.6, halfZUnits: 0.45 }, { id: 's', xUnits: 0, zUnits: z, halfXUnits: 1.6, halfZUnits: 0.45 }]
const CASES = [
  ['original 24 × 40', { halfX: 12, halfZ: 20, goals: goalsAt(11), trackX: null }],
  ['shrunk 17 × 28', { halfX: 8.5, halfZ: 14, goals: goalsAt(7.7), trackX: 5.5 }],
  ['current stage data', (() => {
    const { halfX, halfZ } = getStageBounds('stage6'), layout = EXPANSION_STAGES.stage6.layout
    const pts = layout.trackLanePointsUnits ?? []
    return { halfX, halfZ, goals: layout.obstacles, trackX: pts.length ? Math.max(...pts.map((p) => Math.abs(p[0]))) : null, pts }
  })()],
]

describe('stage6 textured ground', () => {
  it('ships small painted CC0 WebP maps with provenance (no photo JPEGs left)', () => {
    const dir = resolve(process.cwd(), 'src/assets/textures/schoolyard')
    const files = readdirSync(dir)
    for (const f of ['grass.webp', 'track.webp', 'sand.webp', 'paving.webp', 'kerb.webp', 'PROVENANCE.json', 'License.txt']) expect(files, f).toContain(f)
    // 2026-12-05: the photographic JPEG maps were replaced by painted WebP maps (Terry 12-04 「갑자기 너무 달라」).
    for (const gone of ['turf.jpg', 'outfield.jpg', 'dirt.jpg', 'grass.jpg', 'track.jpg', 'sand.jpg', 'paving.jpg', 'kerb.jpg']) expect(files, gone).not.toContain(gone)
    const bytes = files.filter((f) => f.endsWith('.webp')).reduce((t, f) => t + statSync(resolve(dir, f)).size, 0)
    expect(bytes).toBeLessThanOrEqual(40 * 1024)
  })

  for (const [label, opts] of CASES) it(`${label}: flat, textured everywhere, track under the relay lane, pitch on the goals`, () => {
    const ground = createSchoolyardGround(opts)
    const L = ground.userData.layout
    const surfaces = ground.children.filter((m) => m.isMesh)
    // Every ground surface except the white paint / lane numbers carries a detail map; no flat single colour.
    for (const m of surfaces) {
      const paint = /markings|lane-numbers/.test(m.name)
      if (!paint) expect(m.material.map, m.name).toBeTruthy()
      if (!paint) expect(m.geometry.attributes.uv, m.name).toBeTruthy()
      // Flat: one height per mesh, all below the telegraph decals (y 0.035).
      const pos = m.geometry.attributes.position, ys = new Set()
      for (let i = 0; i < pos.count; i++) ys.add(pos.getY(i).toFixed(5))
      expect(ys.size, m.name).toBe(1)
      expect(Number([...ys][0]), m.name).toBeLessThan(0.01)
      // Faces up.
      const n = m.geometry.attributes.normal
      expect(n.getY(0), m.name).toBe(1)
      m.geometry.computeBoundingBox()
    }
    // The whole field floor (pitch, surround, outfield) is the Grass004 colour map; the rest keep detail maps.
    for (const name of ['schoolyard-ground-turf', 'schoolyard-ground-dirt', 'schoolyard-ground-outfield']) {
      const map = surfaces.find((m) => m.name === name).material.map
      expect(map.name, name).toBe('schoolyard-ground-grass')
      expect(map.colorSpace, name).toBe(THREE.SRGBColorSpace)
    }
    for (const name of ['schoolyard-ground-track', 'schoolyard-ground-kerb', 'schoolyard-ground-sand', 'schoolyard-ground-gate-walk']) {
      expect(surfaces.find((m) => m.name === name).material.map.colorSpace, name).toBe(THREE.NoColorSpace)
    }
    const box = (name) => surfaces.find((m) => m.name === name).geometry.boundingBox
    // Dirt covers the whole playable rectangle; outfield runs far past anything the camera can frame.
    const dirt = box('schoolyard-ground-dirt')
    expect(dirt.min.x).toBeCloseTo(-opts.halfX, 4); expect(dirt.max.z).toBeCloseTo(opts.halfZ, 4)
    expect(box('schoolyard-ground-outfield').max.z).toBeGreaterThan(opts.halfZ + 20)
    // Track stays inside the arena and its straights pass under the relay lane x.
    expect(L.Ro).toBeLessThan(opts.halfX)
    expect(L.zc + L.Ro).toBeLessThan(opts.halfZ)
    if (opts.trackX) { expect(L.Ri).toBeLessThanOrEqual(opts.trackX); expect(L.Ro).toBeGreaterThanOrEqual(opts.trackX) }
    for (const [x, z] of opts.pts ?? []) { expect(Math.abs(x)).toBeGreaterThanOrEqual(L.Ri); expect(Math.abs(x)).toBeLessThanOrEqual(L.Ro); expect(Math.abs(z)).toBeLessThanOrEqual(L.zc) }
    // Pitch goal lines sit on the goal mouths from the goal data.
    expect(L.goalLineZ).toBeCloseTo(Math.min(...opts.goals.map((g) => Math.abs(g.zUnits) - g.halfZUnits)), 6)
    expect(getSchoolyardTrackLayout(opts, opts.goals).R).toBeCloseTo(L.R, 9)
    const listeners = surfaces.map((m) => { const l = vi.fn(); m.geometry.addEventListener('dispose', l); return l })
    disposeSchoolyardGround(ground)
    for (const l of listeners) expect(l).toHaveBeenCalledTimes(1)
  })

  it('draws the top surfaces before the grass floor and keeps the hidden dirt in its child slot', () => {
    const ground = createSchoolyardGround(CASES[2][1])
    // Child order is the Graphics Studio numeric part path order: it must not shift.
    // (The lane-number decal is appended last only when a 2D canvas can draw text; jsdom here cannot.)
    expect(ground.children.map((m) => m.name).filter((n) => n !== 'schoolyard-ground-lane-numbers')).toEqual([
      'schoolyard-ground-outfield', 'schoolyard-ground-gate-walk', 'schoolyard-ground-dirt', 'schoolyard-ground-track',
      'schoolyard-ground-kerb', 'schoolyard-ground-turf', 'schoolyard-ground-sand', 'schoolyard-ground-markings',
    ])
    const at = (name) => ground.children.find((m) => m.name === name)
    // The dirt surround (same grass material as the outfield, fully over it) is no longer drawn, but stays a
    // full mesh at child 2 with its geometry, and still counts in the static piece total.
    const dirt = ground.children[2]
    expect(dirt.name).toBe('schoolyard-ground-dirt')
    expect(dirt.visible).toBe(false)
    expect(dirt.isMesh).toBe(true)
    expect(dirt.geometry.index.count).toBe(6)
    expect(dirt.material).toBe(at('schoolyard-ground-outfield').material)
    expect(ground.children.filter((m) => !m.visible).map((m) => m.name)).toEqual(['schoolyard-ground-dirt'])
    expect(ground.userData.pieces).toBe(ground.children.reduce((t, m) => t + m.geometry.index.count / 6, 0))
    // Opaque top surfaces draw before the outfield grass (early depth rejection of the hidden grass), in their
    // old bottom-to-top order among themselves so overlapping thin layers resolve as before.
    expect(at('schoolyard-ground-outfield').renderOrder).toBe(0)
    const tops = ['schoolyard-ground-gate-walk', 'schoolyard-ground-track', 'schoolyard-ground-kerb', 'schoolyard-ground-turf', 'schoolyard-ground-sand', 'schoolyard-ground-markings']
    for (const name of tops) {
      expect(at(name).renderOrder, name).toBeLessThan(at('schoolyard-ground-outfield').renderOrder)
      expect(at(name).material.transparent, name).toBe(false)
    }
    expect(at('schoolyard-ground-turf').renderOrder).toBeGreaterThan(at('schoolyard-ground-track').renderOrder)
    expect(at('schoolyard-ground-sand').renderOrder).toBeGreaterThan(at('schoolyard-ground-turf').renderOrder)
    expect(at('schoolyard-ground-markings').renderOrder).toBeGreaterThan(at('schoolyard-ground-sand').renderOrder)
    disposeSchoolyardGround(ground)
  })
})

// AUDIT gap 9 (2026-12-20): flat outdoor ground is unlit, with the lit toon shade pre-multiplied.
describe('stage 6-8 unlit ground', () => {
  const fs = () => import('node:fs')
  it('flat ground surfaces are MeshBasicMaterial carrying their stage shade; the non-flat scatter stays toon', async () => {
    const { getSchoolyardGroundMaterial, getExpansionGroundShade, expansionGroundStageOf } = await import('./schoolyardGround.js')
    const ground = createSchoolyardGround(CASES[0][1])
    const meshes = ground.children.filter((m) => m.isMesh && m.name !== 'schoolyard-ground-lane-numbers')
    expect(meshes.length).toBeGreaterThan(4)
    for (const m of meshes) {
      expect(m.material.isMeshBasicMaterial, m.name).toBe(true)
      expect(m.material.groundShade.equals(getExpansionGroundShade('stage6')), m.name).toBe(true)
    }
    expect(expansionGroundStageOf('market-sidewalk')).toBe('stage8')
    expect(expansionGroundStageOf('village-paver')).toBe('stage7')
    expect(expansionGroundStageOf('wear')).toBe('stage6')
    const scatter = getSchoolyardGroundMaterial('scatter', { map: 'kerb', color: '#ffffff', vertexColors: true, lit: true })
    expect(scatter.isMeshToonMaterial).toBe(true)
    // Shade of the flat +Y toon ground: (ambient + key + rim) / π, both directionals on the top gradient step.
    const s6 = getExpansionGroundShade('stage6')
    expect(s6.r).toBeCloseTo((new THREE.Color('#8A8798').r * 0.42 + 3.4 + new THREE.Color('#FFE2B0').r * 0.85) / Math.PI, 5)
    expect(getExpansionGroundShade('stage7').b).toBeLessThan(s6.b) // warm key light on 7/8
  })

  it('the shader patch keeps colour and emissiveIntensity live (Studio tuning), has no emissive property, and survives clone()', async () => {
    const { getSchoolyardGroundMaterial } = await import('./schoolyardGround.js')
    const m = getSchoolyardGroundMaterial('track')
    const shader = { uniforms: {}, fragmentShader: THREE.ShaderLib.basic.fragmentShader }
    m.onBeforeCompile.call(m, shader)
    expect(shader.fragmentShader).toContain('vec4 diffuseColor = vec4( diffuse * ( uGroundShade + portalGroundGlow() ) + uGroundGlow, opacity );')
    expect(shader.fragmentShader).not.toContain('vec4 diffuseColor = vec4( diffuse, opacity );')
    m.emissiveIntensity = 0.14
    expect(shader.uniforms.uGroundGlow.value.r).toBeCloseTo(m.color.r * 0.14, 6)
    // three r164 writes uniforms.emissive for any material with an `emissive`; MeshBasic has none -> the frame throws.
    expect(m.emissive).toBeUndefined()
    const copy = m.clone()
    expect(copy.isMeshBasicMaterial).toBe(true)
    expect(copy.groundShade).toBe(m.groundShade)
    expect(copy.emissive).toBeUndefined()
    expect(copy.emissiveIntensity).toBe(0.14)
    expect(copy.onBeforeCompile).toBe(m.onBeforeCompile)
    expect(copy.customProgramCacheKey()).toBe('expansion-ground-unlit-v2')
    m.emissiveIntensity = 0.04
  })

  // 2026-12-20: the escape portal's point light cannot reach unlit ground, so the ground adds that light's toon term
  // from shared uniforms that exist from stage mount (compiled by the stage-entry warm-up, zero until the exit opens).
  it('unlit ground carries the escape-portal light term from shared uniforms (off = zero)', async () => {
    const { getSchoolyardGroundMaterial } = await import('./schoolyardGround.js')
    const { portalGroundGlowUniforms: U, setPortalGroundGlow, portalGroundGlowAt } = await import('../../lib/portalGroundGlow.js')
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader }
    const m = getSchoolyardGroundMaterial('village-paver', { map: 'paving', color: '#a0a0a0' })
    m.onBeforeCompile.call(m, shader)
    expect(shader.uniforms.uPortalGlowColor).toBe(U.uPortalGlowColor)
    expect(shader.uniforms.uPortalGlowPos).toBe(U.uPortalGlowPos)
    expect(shader.vertexShader).toContain('vPortalGlowWorld = ( modelMatrix * portalGlowWorld ).xyz;')
    expect(shader.fragmentShader).toContain('vec3 portalGroundGlow()')
    const light = new THREE.Color('#00ffcc')
    setPortalGroundGlow(light, 2.5, new THREE.Vector3(1, 0.5, 2))
    expect(U.uPortalGlowColor.value.g).toBeCloseTo(light.g * 2.5, 6)
    expect(U.uPortalGlowPos.value.toArray()).toEqual([1, 0.5, 2])
    // Straight under the light (N·L = 1, top gradient step): colour × intensity × falloff / π.
    const under = portalGroundGlowAt(U.uPortalGlowColor.value, U.uPortalGlowPos.value, new THREE.Vector3(1, 0, 2))
    expect(under.g).toBeCloseTo((light.g * 2.5 * (1 / 0.25) * (1 - (0.5 / 6) ** 4) ** 2) / Math.PI, 6)
    expect(portalGroundGlowAt(U.uPortalGlowColor.value, U.uPortalGlowPos.value, new THREE.Vector3(8, 0, 2)).g).toBe(0) // past the light's distance
    setPortalGroundGlow(null, 0)
    expect(U.uPortalGlowColor.value.toArray()).toEqual([0, 0, 0])
  })

  it('the light rig matches the lights Game.jsx and BusRampageScene.jsx actually mount', async () => {
    const { readFileSync } = await fs()
    for (const file of ['src/components/Game.jsx', 'src/components/BusRampageScene.jsx']) {
      const src = readFileSync(resolve(process.cwd(), file), 'utf8')
      expect(src, file).toMatch(/position=\{\[-10, 22, 12\]\}/)
      expect(src, file).toMatch(/position=\{\[10, 12, -10\]\} intensity=\{0\.85\}/)
    }
  })
})
