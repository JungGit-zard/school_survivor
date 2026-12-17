// @vitest-environment jsdom
// 2026-12-05 graphics audit (Terry 12-04 「갑자기 너무 달라」): the Stage 6/7 floors used photo-real CC0 maps (grass blades,
// photo pavers; contrast 34-41 against 6-19 on the painted Stage 1-5 floors). They now use PAINTED WebP maps built by
// scripts/build_schoolyard_ground_textures.mjs (blurred, hard-posterised, median-rounded, low amplitude). Pins:
//  - every Stage 6/7 ground map is one of the painted WebP files, the file exists and is a real 256 px WebP (the textures load);
//  - the provenance records the painted pass with low amplitudes (no photo JPEG left);
//  - still a real texture on every ground surface (project rule: no flat-colour ground), same draw calls (mesh count);
//  - the ground never writes the zombie outline stencil (b6e72c1d; StageGroundOutlineStencil.test.js is the full roster check).
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { readFileSync, existsSync } from 'node:fs'
import { resolve, basename } from 'node:path'
import { createSchoolyardGround, disposeSchoolyardGround } from './schoolyardGround.js'
import { createVillageGround, disposeVillageGround, VILLAGE_GROUND_PIECES } from './villageGround.js'
import { EXPANSION_STAGES } from '../../lib/expansionContent.js'
import { getStageBounds } from '../../lib/stageConfig.js'

vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
  fillStyle: '', font: '', textAlign: '', textBaseline: '',
  fillRect() {}, clearRect() {}, fillText() {}, save() {}, restore() {}, translate() {}, rotate() {}, measureText: (t) => ({ width: t.length * 60 }),
})

// Record what the ground asks the TextureLoader for (jsdom never decodes images). Installed before any ground is built:
// the ground modules cache one texture per map for the whole file.
const requested = []
vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(function load(url) {
  requested.push(url)
  const texture = new THREE.Texture()
  texture.userData.url = url
  return texture
})

const DIR = resolve(process.cwd(), 'src/assets/textures/schoolyard')
const PAINTED = ['grass', 'track', 'sand', 'paving', 'kerb']

// WebP (RIFF/WEBP) canvas size from the VP8 / VP8L / VP8X header.
function webpSize(buf) {
  expect(buf.toString('ascii', 0, 4)).toBe('RIFF')
  expect(buf.toString('ascii', 8, 12)).toBe('WEBP')
  const chunk = buf.toString('ascii', 12, 16)
  if (chunk === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff]
  if (chunk === 'VP8L') { const b = buf.readUInt32LE(21); return [(b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1] }
  if (chunk === 'VP8X') return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)]
  throw new Error(`unknown WebP chunk ${chunk}`)
}

function stage6Ground() {
  const { halfX, halfZ } = getStageBounds('stage6'), layout = EXPANSION_STAGES.stage6.layout
  const pts = layout.trackLanePointsUnits ?? []
  return createSchoolyardGround({ halfX, halfZ, goals: layout.obstacles, trackX: pts.length ? Math.max(...pts.map((p) => Math.abs(p[0]))) : null })
}
function stage7Ground() {
  const { halfX, halfZ } = getStageBounds('stage7')
  return createVillageGround({ halfX, halfZ, zones: EXPANSION_STAGES.stage7.layout.zonesUnits })
}
const groundMaps = (ground) => {
  const maps = new Map()
  ground.traverse((n) => { if (n.isMesh && n.material?.map && /^schoolyard-ground-/.test(n.material.map.name)) maps.set(n.material.map.name, n.material.map) })
  return maps
}
const srcOf = (texture) => String(texture.userData.url ?? '')

describe('Stage 6/7 painted ground maps', () => {
  it('every map file is a painted WebP (256 px, the lawn 512 px) and the photo JPEGs are gone', () => {
    for (const name of PAINTED) {
      const file = resolve(DIR, `${name}.webp`)
      expect(existsSync(file), name).toBe(true)
      expect(webpSize(readFileSync(file)), name).toEqual(name === 'grass' ? [512, 512] : [256, 256])
      expect(existsSync(resolve(DIR, `${name}.jpg`)), `${name}.jpg`).toBe(false)
    }
    const prov = JSON.parse(readFileSync(resolve(DIR, 'PROVENANCE.json'), 'utf8'))
    expect(prov.updated).toBe('2026-12-18')
    for (const name of PAINTED) {
      const m = prov.maps[name]
      expect(m.bytes, name).toBe(readFileSync(resolve(DIR, `${name}.webp`)).byteLength)
      expect(m.amplitude, name).toBeLessThanOrEqual(0.11) // painted: low contrast (the photo maps were 0.09-0.15 + the raw grass photo)
      if (name !== 'grass') expect(m.levels, name).toBeLessThanOrEqual(4)
    }
    expect(prov.maps.grass.kind).toBe('colour')
    // 2026-12-18: the lawn is the Grass004 photo Terry chose, cleaned by its own script (blades visible, no clouds).
    expect(prov.maps.grass.source).toBe('ambientCG Grass004')
    expect(prov.maps.grass.script).toMatch(/paint_schoolyard_grass\.py/)
    expect(prov.script).toMatch(/build_schoolyard_ground_textures\.mjs/)
  })

  for (const [stage, build, dispose] of [['stage6', stage6Ground, disposeSchoolyardGround], ['stage7', stage7Ground, disposeVillageGround]]) {
    it(`${stage}: the ground loads the painted WebP maps, keeps a real texture everywhere and never writes the outline stencil`, () => {
      const ground = build()
      const maps = groundMaps(ground)
      expect(maps.size, stage).toBe(5)
      expect(requested.every((url) => /\.webp(\?|$)/.test(url)), requested.join()).toBe(true)
      for (const [name, texture] of maps) {
        const src = srcOf(texture)
        expect(src, name).toMatch(/\.webp(\?|$)/)
        expect(PAINTED, name).toContain(basename(src.split('?')[0], '.webp'))
        expect(existsSync(resolve(DIR, basename(src.split('?')[0]))), name).toBe(true)
      }
      const meshes = []
      ground.traverse((n) => { if (n.isMesh) meshes.push(n) })
      for (const mesh of meshes) {
        // No flat single-colour floor: every surface but the white paint / lane digits carries a map.
        if (!/markings|lane-numbers/.test(mesh.name)) expect(mesh.material.map, mesh.name).toBeTruthy()
        // b6e72c1d: the ground never writes the zombie outline stencil.
        expect(mesh.material.stencilWrite, mesh.name).toBe(false)
      }
      // Same draw calls as before the painted pass (meshes are unchanged; only the map files changed).
      if (stage === 'stage6') expect(meshes.length).toBe(9)
      else expect(meshes.length).toBe(VILLAGE_GROUND_PIECES.length)
      dispose(ground)
    })
  }
})
