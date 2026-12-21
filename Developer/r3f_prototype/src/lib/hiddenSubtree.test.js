import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { holdMatrixWhileHidden, skipMatrixWhenHidden } from './hiddenSubtree.js'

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

describe('hidden sources whose world matrices are still read (static prop bake)', () => {
  const setup = () => {
    const scene = new THREE.Scene(); const stage = new THREE.Group(); const group = new THREE.Group(); const child = new THREE.Object3D()
    scene.add(stage); stage.add(group); group.add(child); child.position.x = 3; group.visible = false
    let passes = 0
    const update = child.updateMatrixWorld
    child.updateMatrixWorld = function count(force) { passes += 1; update.call(this, force) }
    holdMatrixWhileHidden(group)
    return { scene, stage, group, child, passes: () => passes, x: () => child.matrixWorld.elements[12] }
  }
  it('updates once after hiding, then costs nothing while nothing above it moves', () => {
    const s = setup()
    for (let i = 0; i < 5; i += 1) s.scene.updateMatrixWorld()
    expect(s.x()).toBe(3)
    expect(s.passes()).toBe(1)
  })
  it('follows a moved parent, a re-hide after a change inside, and showing it again', () => {
    const s = setup()
    s.scene.updateMatrixWorld()
    s.stage.position.x = 10; s.scene.updateMatrixWorld()
    expect(s.x()).toBe(13)
    s.child.position.x = 4; holdMatrixWhileHidden(s.group); s.scene.updateMatrixWorld()
    expect(s.x()).toBe(14)
    s.group.visible = true; s.child.position.x = 5; s.scene.updateMatrixWorld()
    expect(s.x()).toBe(15)
  })
})
