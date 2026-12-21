// 2026-12-21 look gap #2 + methodology 3.12/3.13 guard, across EVERY registered stage (the list comes from stage data,
// so a new stage is covered without touching this file):
// - every stage has a sane floor grade; indoor floors get a real (non-neutral) one, a stage can override it in data;
// - indoor floors are unlit MeshBasic with the baked Lambert shade, textured (never a flat colour), graded;
// - the floor kind comes from stage data (floorSurface / tile), not from stage ids in ClassroomFloor.jsx;
// - the stage-entry prewarm builds the same unlit programs for each indoor stage.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import {
  DEFAULT_FLOOR_GRADE, FLOOR_GRADE_LIMITS, FLOOR_GRADE_PROGRAM_KEY, NEUTRAL_FLOOR_GRADE,
  applyFloorGrade, getStageFloorGrade, resolveFloorGrade,
} from './floorGrade.js'
import {
  UNLIT_FLOOR_PROGRAM_KEY, bakeLambertShadeColors, createUnlitFloorMaterial, getLambertShade, stageFloorLightMapProps,
} from './stageFloorLightBake.js'
import { STAGE_CONFIGS } from './stageConfig.js'
import { getAllRegisteredStageIds } from './stageRunProfile.js'
import { EXPANSION_STAGE_VISUALS } from './expansionVisuals.js'
import { EXPANSION_GROUND_LIGHT_RIG } from '../components/expansion/schoolyardGround.js'
import {
  FLOOR_SURFACES, createIndoorFloorPrewarmStubs, getFloorPlaneSize, getStageFloorSurface, getStageFloorTile,
} from '../components/ClassroomFloor.jsx'

const STAGES = getAllRegisteredStageIds()
const INDOOR = STAGES.filter((id) => !EXPANSION_STAGE_VISUALS[id])
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const compileBasic = (material) => {
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader }
  material.onBeforeCompile(shader, null)
  return shader
}

describe('floor grade from stage data', () => {
  it('covers every registered stage with finite, in-range values; indoor floors are graded', () => {
    expect(INDOOR.length).toBeGreaterThanOrEqual(5)
    for (const id of STAGES) {
      const g = getStageFloorGrade(id)
      for (const [key, [lo, hi]] of Object.entries(FLOOR_GRADE_LIMITS)) {
        expect(Number.isFinite(g[key]), `${id}.${key}`).toBe(true)
        expect(g[key]).toBeGreaterThanOrEqual(lo)
        expect(g[key]).toBeLessThanOrEqual(hi)
      }
    }
    for (const id of INDOOR) {
      const g = getStageFloorGrade(id)
      expect(g.contrast > NEUTRAL_FLOOR_GRADE.contrast || g.saturation > NEUTRAL_FLOOR_GRADE.saturation, id).toBe(true)
    }
  })

  it('reads a stage override, fills gaps with the default and clamps typos', () => {
    expect(resolveFloorGrade(undefined)).toEqual(DEFAULT_FLOOR_GRADE)
    expect(resolveFloorGrade({ contrast: 1.1 })).toEqual({ ...DEFAULT_FLOOR_GRADE, contrast: 1.1 })
    expect(resolveFloorGrade({ contrast: 9, saturation: -3, pivot: 'x' })).toEqual({
      contrast: FLOOR_GRADE_LIMITS.contrast[1], saturation: FLOOR_GRADE_LIMITS.saturation[0], pivot: DEFAULT_FLOOR_GRADE.pivot,
    })
    const id = INDOOR[0]
    const saved = STAGE_CONFIGS[id].floorGrade
    try {
      STAGE_CONFIGS[id].floorGrade = { saturation: 1.05 }
      expect(getStageFloorGrade(id).saturation).toBe(1.05)
    } finally {
      if (saved === undefined) delete STAGE_CONFIGS[id].floorGrade
      else STAGE_CONFIGS[id].floorGrade = saved
    }
  })

  it('injects after the texture read with uniforms and chains an earlier patch and key', () => {
    const material = new THREE.MeshBasicMaterial()
    material.onBeforeCompile = (shader) => { shader.fragmentShader += '\n// earlier' }
    material.customProgramCacheKey = () => 'earlier'
    applyFloorGrade(material, DEFAULT_FLOOR_GRADE)
    const shader = compileBasic(material)
    expect(shader.fragmentShader).toContain('// earlier')
    expect(shader.fragmentShader.indexOf('uFloorContrast + uFloorPivot')).toBeGreaterThan(shader.fragmentShader.indexOf('#include <color_fragment>'))
    expect(shader.uniforms.uFloorSaturation.value).toBe(DEFAULT_FLOOR_GRADE.saturation)
    expect(material.customProgramCacheKey()).toBe(`${FLOOR_GRADE_PROGRAM_KEY}|earlier`)
    material.dispose()
  })
})

describe('unlit indoor floors (methodology 3.12/3.13)', () => {
  it('bakes the Game.jsx Lambert rig: ambient + Σ directional × N·L, over π', () => {
    const R = EXPANSION_GROUND_LIGHT_RIG
    const expected = new THREE.Color(R.ambient.color).multiplyScalar(R.ambient.intensity)
    for (const light of [R.key, R.rim]) {
      const [x, y, z] = light.position
      expected.add(new THREE.Color(light.color).multiplyScalar(light.intensity * y / Math.hypot(x, y, z)))
    }
    expected.multiplyScalar(1 / Math.PI)
    for (const id of INDOOR) {
      const shade = getLambertShade(id)
      for (const ch of ['r', 'g', 'b']) expect(shade[ch]).toBeCloseTo(expected[ch], 6)
    }
    // A face no directional light reaches keeps only the ambient term.
    const down = getLambertShade(INDOOR[0], [0, -1, 0])
    expect(down.r).toBeCloseTo(new THREE.Color(R.ambient.color).r * R.ambient.intensity / Math.PI, 6)
  })

  it('adds the shade before the occlusion / sun chunks, drops the unlit +1 and keeps the grade', () => {
    const bake = { texture: new THREE.Texture(), intensity: 2, span: 40, occlusion: true }
    const material = createUnlitFloorMaterial({ map: new THREE.Texture(), ...stageFloorLightMapProps(bake) }, { stageId: INDOOR[0], grade: DEFAULT_FLOOR_GRADE })
    expect(material).toBeInstanceOf(THREE.MeshBasicMaterial)
    expect(material.lightMap).toBe(bake.texture)
    expect(material.lightMapIntensity).toBe(2)
    const fs = compileBasic(material).fragmentShader
    expect(fs).not.toContain('reflectedLight.indirectDiffuse += vec3( 1.0 );')
    const shadeAt = fs.indexOf('reflectedLight.indirectDiffuse += uFloorShade + portalGroundGlow();')
    expect(shadeAt).toBeGreaterThan(fs.indexOf('lightMapTexel.rgb * lightMapIntensity'))
    expect(fs.indexOf('stageFloorOcclusion = texture2D')).toBeGreaterThan(shadeAt)
    expect(fs.indexOf('reflectedLight.indirectDiffuse *= diffuseColor.rgb;')).toBeGreaterThan(shadeAt)
    expect(fs).toContain('uFloorContrast + uFloorPivot')
    expect(material.customProgramCacheKey()).toBe(`${FLOOR_GRADE_PROGRAM_KEY}|${UNLIT_FLOOR_PROGRAM_KEY}|stage-floor-occlusion`)
    // Studio clones keep the shader patch.
    const copy = material.clone()
    expect(copy.onBeforeCompile).toBe(material.onBeforeCompile)
    expect(copy.customProgramCacheKey()).toBe(material.customProgramCacheKey())
    for (const m of [material, copy]) m.dispose()
  })

  it('bakes per-face Lambert shade into wall vertex colours (top = floor shade, faces differ)', () => {
    const geometry = bakeLambertShadeColors(new THREE.BoxGeometry(1, 1, 1), INDOOR[0])
    const { color, normal } = geometry.attributes
    const floor = getLambertShade(INDOOR[0])
    const seen = new Set()
    for (let i = 0; i < normal.count; i += 1) {
      if (normal.getY(i) > 0.99) expect(color.getX(i)).toBeCloseTo(floor.r, 6)
      seen.add(color.getX(i).toFixed(4))
    }
    expect(seen.size).toBeGreaterThanOrEqual(3)
    geometry.dispose()
  })

  it('floor and wall sources hold no lit Lambert material and no stage-id floor branches', () => {
    for (const file of ['../components/ClassroomFloor.jsx', '../components/IndoorFloorArt.jsx']) {
      expect(read(file)).not.toMatch(/MeshLambertMaterial|meshLambertMaterial/)
    }
    const floor = read('../components/ClassroomFloor.jsx')
    expect(floor).not.toContain('STAGE_FLOOR_TILES.stage1')
    expect(floor).not.toMatch(/stageId === 'stage[35]'/)
    expect(floor).not.toMatch(/getFloorPlaneSize\('stage|getStageBounds\('stage5'\)/)
  })
})

describe('floor kind from stage data, every indoor stage', () => {
  it('each indoor floor is a known procedural surface or an image tile — textured, sized, never a flat colour', () => {
    for (const id of INDOOR) {
      const kind = STAGE_CONFIGS[id]?.floorSurface
      if (kind !== undefined) expect(Object.keys(FLOOR_SURFACES), `${id}.floorSurface`).toContain(kind)
      const surface = getStageFloorSurface(id)
      if (surface) expect(typeof surface.build).toBe('function')
      else expect(getStageFloorTile(id).src, id).toBeTruthy()
      const { width, depth } = getFloorPlaneSize(id)
      expect(width > 0 && Number.isFinite(width) && depth > 0 && Number.isFinite(depth), id).toBe(true)
    }
    // The data really picks the procedural ones (not a silent fallback to the default tile).
    expect(INDOOR.filter((id) => getStageFloorSurface(id)).length).toBeGreaterThanOrEqual(2)
  })

  it('the stage-entry prewarm builds unlit, graded, textured programs for every indoor stage and nothing outdoors', () => {
    for (const id of STAGES) {
      const stub = createIndoorFloorPrewarmStubs(id)
      const materials = []
      stub.object.traverse((o) => { if (o.isMesh) materials.push(o.material) })
      if (!INDOOR.includes(id)) { expect(materials, id).toHaveLength(0); stub.dispose(); continue }
      expect(materials.length, id).toBeGreaterThanOrEqual(5)
      for (const m of materials) expect(m, id).toBeInstanceOf(THREE.MeshBasicMaterial)
      const floors = materials.filter((m) => m.map)
      expect(floors.length, id).toBeGreaterThanOrEqual(4)
      for (const m of floors) expect(m.customProgramCacheKey(), id).toContain(UNLIT_FLOOR_PROGRAM_KEY)
      stub.dispose()
    }
  })

  it('the Stage 6 lawn stays Grass004', () => {
    expect(read('../components/expansion/schoolyardGround.js')).toContain('Grass004')
  })
})
