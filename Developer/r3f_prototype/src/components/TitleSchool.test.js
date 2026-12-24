import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { TITLE_SCHOOL, buildTitleSchoolGeometry } from './TitleSchool.jsx'
import { batchTitleStaticMeshes } from '../lib/titleStaticBatch.js'

const vertices = (built) => (built.isBufferGeometry ? [built] : Object.values(built)).filter((g) => g?.isBufferGeometry).reduce((n, g) => n + g.attributes.position.count, 0)

describe('title school building', () => {
  it('adds snow and string lights only in season and stays light', () => {
    const plain = vertices(buildTitleSchoolGeometry())
    const winter = vertices(buildTitleSchoolGeometry({ snow: true }))
    const christmas = vertices(buildTitleSchoolGeometry({ snow: true, stringLights: true }))
    expect(winter).toBeGreaterThan(plain)
    expect(christmas).toBeGreaterThan(winter)
    expect(christmas).toBeLessThan(40000)
  })

  it('has six windows, a balcony below the roof and a tower above it', () => {
    expect(TITLE_SCHOOL.windowXs).toHaveLength(6)
    expect(TITLE_SCHOOL.balconyY).toBeLessThan(TITLE_SCHOOL.windowBottom)
    expect(TITLE_SCHOOL.towerTopY).toBeGreaterThan(TITLE_SCHOOL.roofY)
  })
})

describe('batchTitleStaticMeshes', () => {
  it('merges same-material meshes in place, hides the originals without deleting them, and is safe to repeat', () => {
    const root = new THREE.Group()
    root.position.set(3, 0, 0)
    const shared = new THREE.MeshBasicMaterial()
    const a = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), shared)
    const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), shared)
    b.position.x = 4
    const lone = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial())
    root.add(a, b, lone)
    const made = batchTitleStaticMeshes(root)
    expect(made).toHaveLength(1)
    made[0].geometry.computeBoundingBox()
    expect(made[0].geometry.boundingBox.min.x).toBeCloseTo(-0.5)
    expect(made[0].geometry.boundingBox.max.x).toBeCloseTo(4.5)
    expect([a, b].every((m) => m.parent === root && m.layers.mask === 0)).toBe(true)
    expect(lone.layers.mask).toBe(1)
    expect(batchTitleStaticMeshes(root)).toHaveLength(0)
  })
})
