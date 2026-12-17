// @vitest-environment jsdom
// 2026-12-04 Terry: "스테이지6,7에 등장하는 적좀비들에 테두리가 없어".
//
// Every zombie layer draws its outline as an inverted hull that is stencil-tested "stencil != 1": the zombie
// body writes 1, so the hull only shows outside the body silhouette. A FLOOR that also writes stencil 1
// therefore hides every outline hull drawn over it — all zombie types at once, plus props and the bus.
// The Stage 6/7 textured ground (schoolyardGround.js, reused by villageGround.js) and the road lettering
// (villageSigns.js) did exactly that, while the Stage 1-5 floor (Floor.jsx, meshBasicMaterial) writes none.
//
// jsdom has no WebGL, so a zombie's pixels cannot be read here. The failure is per stage, not per type:
// this test walks each released stage's spawn roster and fails if the ground under that roster writes the
// zombie outline stencil, or if a zombie outline layer stops testing against that same stencil ref.
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createExpansionEnvironment, disposeExpansionEnvironment } from './expansionEnvironment.js'
import { getExpansionStageConfig } from '../../lib/expansionContent.js'
import { VISIBLE_STAGE_IDS, getStageBounds } from '../../lib/stageConfig.js'
import { EXPANSION_STAGE_VISUALS } from '../../lib/expansionVisuals.js'
import { outlineMat } from '../../lib/toon.js'
import { createCrowdOutlineMaterial } from '../../lib/crowdOutline.js'

vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
  fillStyle: '', font: '', textAlign: '', textBaseline: '',
  fillRect() {}, clearRect() {}, fillText() {}, save() {}, restore() {}, translate() {}, rotate() {}, measureText: (t) => ({ width: t.length * 60 }),
})

const ZOMBIE_OUTLINE_STENCIL_REF = 1
// Anything whose top lies at or below this height is floor that zombies walk over (ground, paint, road text).
const FLOOR_TOP_Y = 0.15
const FLOOR_MIN_AREA = 0.5

const writesOutlineStencil = (material) => material?.stencilWrite === true
  && material.stencilRef === ZOMBIE_OUTLINE_STENCIL_REF
  && material.stencilZPass === THREE.ReplaceStencilOp

function floorMeshesWritingOutlineStencil(root) {
  root.updateMatrixWorld(true)
  const bad = []
  const box = new THREE.Box3()
  root.traverse((node) => {
    if (!node.isMesh || !node.geometry) return
    const materials = Array.isArray(node.material) ? node.material : [node.material]
    if (!materials.some(writesOutlineStencil)) return
    if (node.isInstancedMesh) {
      if (node.count === 0) return
      node.computeBoundingBox(); box.copy(node.boundingBox).applyMatrix4(node.matrixWorld)
    } else box.setFromObject(node)
    if (box.isEmpty() || box.max.y > FLOOR_TOP_Y) return
    const area = (box.max.x - box.min.x) * (box.max.z - box.min.z)
    if (area >= FLOOR_MIN_AREA) bad.push(`${node.name || node.parent?.name || '(unnamed)'} top=${box.max.y.toFixed(2)} area=${area.toFixed(1)}`)
  })
  return bad
}

const rosterOf = (stageId) => {
  const config = getExpansionStageConfig(stageId)
  const types = new Set((config?.events ?? []).map((event) => event.type))
  if (config?.bossId) types.add(config.bossId)
  return [...types].sort()
}

const releasedExpansionStages = VISIBLE_STAGE_IDS.filter((id) => EXPANSION_STAGE_VISUALS[id])

describe('zombie outlines are never hidden by the stage ground', () => {
  it('covers every released expansion stage (Stage 6 and Stage 7 today)', () => {
    expect(releasedExpansionStages).toEqual(expect.arrayContaining(['stage6', 'stage7']))
  })

  for (const stageId of releasedExpansionStages) {
    const roster = rosterOf(stageId)
    it(`${stageId}: no floor surface under its ${roster.length} roster types writes the zombie outline stencil`, () => {
      expect(roster.length).toBeGreaterThan(0)
      const root = createExpansionEnvironment(stageId, getStageBounds(stageId))
      try {
        const bad = floorMeshesWritingOutlineStencil(root)
        expect(bad, `outline hulls of ${roster.join(' ')} would vanish over: ${bad.join('; ')}`).toEqual([])
      } finally {
        disposeExpansionEnvironment(root)
      }
    })
  }

  it('the shared toon outline tests against that same stencil ref; the crowd layers no longer depend on it at all', () => {
    const hull = outlineMat()
    expect(hull.stencilRef).toBe(ZOMBIE_OUTLINE_STENCIL_REF)
    expect(hull.stencilFunc).toBe(THREE.NotEqualStencilFunc)
    // 2026-12-18 lib/crowdOutline.js: the hull is pushed back in depth instead, so it also shows on bodies and desks
    // behind a zombie. Only Rosari's pixels (stencil 3) keep it out.
    const line = createCrowdOutlineMaterial()
    expect(line.stencilRef).toBe(3); expect(line.stencilFunc).toBe(THREE.NotEqualStencilFunc); expect(line.stencilZPass).toBe(THREE.KeepStencilOp)
    for (const file of ['../ZombieInstanceLayer.jsx', '../BlockyZombieLayer.jsx', '../MiniZombieLayer.jsx', '../zombieLookAccessories.js']) {
      const source = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')
      expect(source, file).toMatch(/createCrowdOutlineMaterial\(|setCrowdOutlineState\(/)
      expect(source, file).not.toMatch(/stencilFunc = THREE\.NotEqualStencilFunc; return x|stencilFunc = THREE\.NotEqualStencilFunc\n  return material/)
    }
  })
})
