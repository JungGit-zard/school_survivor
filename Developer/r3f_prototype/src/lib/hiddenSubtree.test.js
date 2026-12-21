import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { skipMatrixWhenHidden } from './hiddenSubtree.js'

describe('hidden mounted scenes', () => {
  it('skip world matrices while hidden and are correct on the first visible frame', () => {
    const scene = new THREE.Scene(); const group = new THREE.Group(); const child = new THREE.Object3D()
    scene.add(group); group.add(child); group.visible = false
    skipMatrixWhenHidden(group); skipMatrixWhenHidden(group)
    child.position.x = 3
    scene.updateMatrixWorld()
    expect(child.matrixWorld.elements[12]).toBe(0)
    group.visible = true; group.position.x = 2
    scene.updateMatrixWorld()
    expect(child.matrixWorld.elements[12]).toBe(5)
  })
  it('every root kept hidden from stage entry uses it', () => {
    for (const file of ['BusRampageScene.jsx', 'Stage8ExitBus.jsx', 'bossProps/BossPropShaderPrewarm.jsx']) {
      expect(readFileSync(new URL(`../components/${file}`, import.meta.url), 'utf8'), file).toMatch(/skipMatrixWhenHidden/)
    }
  })
})
