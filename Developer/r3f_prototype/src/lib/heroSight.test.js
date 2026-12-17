import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { HERO_SIGHT_MAX_PARTS, buildHeroSightGeometry, collectHeroParts, createHeroSightMaterials, crowdMayCoverHero, setHeroRim, stepHeroRim, writeHeroPartRows } from './heroSight.js'
import { HERO_HEALTH_BAR_STYLE, MINI_HEALTH_BAR_STYLE } from './miniHealthBarStyle.js'

describe('hero sight', () => {
  it('merges her visible surfaces only and places each part with its own matrix', () => {
    const root = new THREE.Group(); const mat = () => new THREE.MeshToonMaterial({ color: 0xff0000 })
    const body = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), mat()); body.position.set(3, 4, 5); body.scale.setScalar(2)
    const hull = new THREE.Mesh(body.geometry, mat()); hull.userData.studioRenderOutline = true
    const hidden = new THREE.Mesh(body.geometry, mat()); hidden.visible = false
    const decal = new THREE.Mesh(body.geometry, mat()); decal.name = 'Decal_x'
    root.add(body, hull, hidden, decal); root.updateMatrixWorld(true)
    const parts = collectHeroParts(root); expect(parts).toEqual([body])
    const geometry = buildHeroSightGeometry(parts); expect(geometry.index.count).toBe(36)
    // Rim offset is one world unit at the face of the part, whatever its scale.
    expect(Math.max(...geometry.attributes.aRim.array)).toBeCloseTo(0.5)
    const rows = new Float32Array(HERO_SIGHT_MAX_PARTS * 12); writeHeroPartRows(rows, parts)
    const v = new THREE.Vector3(0.5, 1, -0.5); const world = v.clone().applyMatrix4(body.matrixWorld)
    expect([0, 1, 2].map((r) => rows[r * 4] * v.x + rows[r * 4 + 1] * v.y + rows[r * 4 + 2] * v.z + rows[r * 4 + 3])).toEqual(world.toArray())
  })
  it('draws the rim only behind something, never over her own pixels, and marks both as hers (outlines, bars, sparks stay off)', () => {
    const { rim, edge, fill } = createHeroSightMaterials(new Float32Array(HERO_SIGHT_MAX_PARTS * 12))
    expect(rim.depthFunc).toBe(THREE.GreaterDepth)
    for (const m of [rim, edge, fill]) expect([m.stencilFunc, m.stencilRef, m.stencilZPass]).toEqual([THREE.NotEqualStencilFunc, 3, THREE.ReplaceStencilOp])
  })
  it('closes the line around her whole body while the crowd is on her, and lets go when she is free', () => {
    const materials = createHeroSightMaterials(new Float32Array(HERO_SIGHT_MAX_PARTS * 12))
    let grow = 0; for (let i = 0; i < 10; i += 1) grow = stepHeroRim(grow, true, 1 / 60)
    expect(grow).toBe(1); setHeroRim(materials, grow)
    expect([materials.rim.depthFunc, materials.edge.depthFunc]).toEqual([THREE.AlwaysDepth, THREE.AlwaysDepth])
    expect(materials.edge.uniforms.uRim.value).toBeGreaterThan(materials.rim.uniforms.uRim.value)
    for (let i = 0; i < 10; i += 1) grow = stepHeroRim(grow, false, 1 / 60)
    expect(grow).toBe(0); setHeroRim(materials, grow); expect(materials.rim.depthFunc).toBe(THREE.GreaterDepth)
  })
  it('switches on only for bodies on the camera side of her', () => {
    const pool = { active: [1], highestActive: 0, posX: [0], posZ: [0.5], visualScale: [1] }
    expect(crowdMayCoverHero(pool, 0, 0)).toBe(true)
    pool.posZ[0] = -1; expect(crowdMayCoverHero(pool, 0, 0)).toBe(false)
    pool.posZ[0] = 0.5; pool.active[0] = 0; expect(crowdMayCoverHero(pool, 0, 0)).toBe(false)
  })
  it('gives her a bar no enemy has', () => {
    expect(HERO_HEALTH_BAR_STYLE.fill.color).not.toBe(MINI_HEALTH_BAR_STYLE.fill.color)
    expect(HERO_HEALTH_BAR_STYLE.renderOrder).toBeGreaterThan(MINI_HEALTH_BAR_STYLE.renderOrder ?? 23)
  })
})
