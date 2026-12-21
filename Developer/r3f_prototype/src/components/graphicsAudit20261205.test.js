// @vitest-environment jsdom
// 2026-12-05 graphics audit (Terry "그래픽 전수 검토해"): material/config fixes that keep Stage 6, the Stage 4
// floor, health bars and the giant ball in the Stage 1-5 house look.
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as THREE from 'three'
import { EXPANSION_VISUALS } from '../lib/expansionVisuals.js'
import { ZOMBIE_LOOKS } from '../lib/zombieLooks.js'
import { ZOMBIE_PALETTE } from './ZombieMesh.jsx'
import { createExpansionRig, collectExpansionLeaves, disposeExpansionRig, expansionOutlineInflation } from './expansion/expansionRig.js'
import { createExpansionInstanceState, refreshExpansionInstanceTunings, updateExpansionInstances, disposeExpansionInstanceState } from './expansion/expansionInstances.js'
import { createEnemyEntityPool } from '../lib/enemyEntityPool.js'
import { ENEMY_RENDER_FAR, ENEMY_RENDER_MID, ENEMY_RENDER_NEAR, shouldDrawPooledHealthBar } from './PooledEnemyVisuals.js'
import { FLOOR_TILE, STAGE_FLOOR_TILES, createFloorBackdropMaterial, floorTileTintColor } from './ClassroomFloor.jsx'
import { inflateScale } from '../lib/toon.js'
import { E104_BALL_VISUAL } from '../lib/novelZombie2Wave3Visuals.js'

beforeAll(() => vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillStyle: '', fillRect() {} }))

// HSL saturation/lightness of a 0xRRGGBB colour (sRGB, no colour management).
function hsl(hex) {
  const c = new THREE.Color(); c.setHex(hex, THREE.LinearSRGBColorSpace)
  const out = {}; c.getHSL(out, THREE.LinearSRGBColorSpace); return out
}
const hexOf = (css) => Number.parseInt(css.replace('#', ''), 16)

describe('Stage 6 zombies match the Stage 1-5 look', () => {
  it('outline hulls use the Stage 1-5 per-part inflation (head 1.08, body 1.09, arms 1.05, hands/feet 1.03, legs 1.06)', () => {
    const rig = createExpansionRig('E19')
    const leaves = collectExpansionLeaves(rig)
    const expected = { 'head-shell': 1.08, coat: 1.09, sleeveL: 1.05, sleeveR: 1.05, handL: 1.03, handR: 1.03, trouserL: 1.06, trouserR: 1.06, shoeL: 1.03, shoeR: 1.03 }
    for (const [name, k] of Object.entries(expected)) {
      const solid = leaves.find((l) => l.name === name), hull = leaves.find((l) => l.name === `${name}-outline`)
      expect(expansionOutlineInflation(name)).toBe(k)
      expect(hull.scale.x / solid.scale.x, name).toBeCloseTo(inflateScale(k), 6)
    }
    // Leaves without a Stage 1-5 counterpart (gear, collar, belt, badge) keep the earlier 1.035.
    for (const hull of leaves.filter((l) => l.userData.expansionOutline)) {
      const name = hull.name.replace(/-outline$/, '')
      if (name in expected || /^(eye|brow|mouth|tooth)/.test(name)) continue
      const solid = leaves.find((l) => l.name === name)
      expect(hull.scale.x / solid.scale.x, hull.name).toBeCloseTo(inflateScale(1.035), 6)
    }
    disposeExpansionRig(rig)
  })

  it('Stage 6 skin sits in the Stage 1 olive range, not the old pastel #9CC79A', () => {
    const skin = hexOf(EXPANSION_VISUALS.E19.rig[0].children[0].color)
    expect(EXPANSION_VISUALS.E19.rig[0].children[0].color).not.toMatch(/9CC79A/i)
    const s1 = hsl(ZOMBIE_PALETTE.E01.skin), s6 = hsl(skin)
    expect(Math.abs(s6.l - s1.l)).toBeLessThan(0.06)
    expect(Math.abs(s6.h - s1.h)).toBeLessThan(0.04)
    expect(s6.s).toBeGreaterThan(0.25)
  })

  it('E19/E21 looks: skins in the olive range, caps and shirts saturated (no pastel), caps still distinct', () => {
    for (const type of ['E19', 'E21']) {
      for (const look of ZOMBIE_LOOKS[type].slice(1)) {
        if (look.skin != null) {
          const { l, s } = hsl(look.skin)
          expect(l, `${type} skin ${look.skin.toString(16)}`).toBeLessThan(0.58)
          expect(s, `${type} skin ${look.skin.toString(16)}`).toBeGreaterThan(0.2)
        }
        for (const field of ['shirt', 'cap']) {
          const v = look[field]
          if (v == null) continue
          const { l, s } = hsl(v)
          // Pastel = light AND desaturated-ish. White (l > .9, s ~ 0) is allowed as a clean contrast colour.
          const pastel = l > 0.62 && l < 0.9 && s < 0.85
          expect(pastel, `${type} ${field} ${v.toString(16)} is pastel`).toBe(false)
        }
      }
    }
    const caps = ZOMBIE_LOOKS.E19.slice(1).map((l) => l.cap)
    expect(new Set(caps).size).toBe(caps.length)
    expect(caps).not.toContain(hexOf(EXPANSION_VISUALS.E19.rig[6].children[0].color)) // base look cap (trim yellow)
  })
})

describe('health bars: yellow everywhere, hidden until the first hit (chiefs unchanged)', () => {
  it('pooled layer: ordinary zombies at full HP draw no bar; damaged ones do; chiefs always do', () => {
    for (const tier of [ENEMY_RENDER_NEAR, ENEMY_RENDER_MID]) {
      expect(shouldDrawPooledHealthBar(tier, false, 1)).toBe(false)
      expect(shouldDrawPooledHealthBar(tier, false, 0.99)).toBe(true)
      expect(shouldDrawPooledHealthBar(tier, true, 1)).toBe(true)
    }
    expect(shouldDrawPooledHealthBar(ENEMY_RENDER_FAR, false, 0.5)).toBe(false)
    expect(shouldDrawPooledHealthBar(ENEMY_RENDER_FAR, true, 1)).toBe(true)
    expect(shouldDrawPooledHealthBar(0, true, 0.5)).toBe(false)
  })

  it('pooled layer keeps tracking HP at full health so the first hit still flashes the trail', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/components/ZombieInstanceLayer.jsx'), 'utf8')
    expect(src).toContain('if(shouldDrawPooledHealthBar(tier,chief)){const ratio=')
    expect(src).toContain('updateHealthVisualState(health.current,i,pool.generation[i],ratio,delta);if(!disguised&&shouldDrawPooledHealthBar(tier,chief,ratio)){')
  })

  it('Stage 6-10 instanced layer: yellow 0xffd23c fill, no bar at full HP, bar after a hit', () => {
    const state = createExpansionInstanceState(4)
    refreshExpansionInstanceTunings(state, {})
    expect(state.health.material.color.getHex()).toBe(0xffd23c)
    const pool = createEnemyEntityPool()
    pool.active[0] = 1; pool.type[0] = 17; pool.spawnTimer[0] = 1200; pool.visualScale[0] = 1; pool.hp[0] = pool.maxHp[0] = 30
    const frame = { time: 1, cameraQuaternion: new THREE.Quaternion() }
    updateExpansionInstances(state, pool, frame)
    expect(state.buckets.reduce((n, b) => n + b.mesh.count, 0)).toBeGreaterThan(0) // body still drawn
    expect(state.health.count).toBe(0)
    expect(state.healthBack.count).toBe(0)
    pool.hp[0] = 29
    updateExpansionInstances(state, pool, frame)
    expect(state.health.count).toBe(1)
    expect(state.healthBack.count).toBe(1)
    disposeExpansionInstanceState(state)
  })
})

describe('Stage 4 floor is darkened so zombies and snow read', () => {
  it('white ceramic tile gets an sRGB 0.8 tint; other tiles stay white', () => {
    expect(STAGE_FLOOR_TILES.stage4.tint).toBe(0.8)
    const c = floorTileTintColor(STAGE_FLOOR_TILES.stage4)
    expect(c.getHexString(THREE.SRGBColorSpace)).toBe('cccccc')
    for (const tile of [FLOOR_TILE, STAGE_FLOOR_TILES.stage2]) expect(floorTileTintColor(tile).getHex()).toBe(0xffffff)
  })

  it('the stage 4 backdrop ring carries the same tint; untinted stages keep the old backdrop colour', () => {
    const plain = createFloorBackdropMaterial(null), s1 = createFloorBackdropMaterial(null, FLOOR_TILE)
    const s4 = createFloorBackdropMaterial(null, STAGE_FLOOR_TILES.stage4)
    expect(s1.color.getHex()).toBe(plain.color.getHex())
    expect(s4.color.r).toBeLessThan(plain.color.r)
    for (const m of [plain, s1, s4]) m.dispose()
  })
})

describe('giant ball outline (E104 / E112)', () => {
  it('is about twice the old 0.03 world units', () => {
    expect(E104_BALL_VISUAL.outlineWidth).toBe(0.06)
  })
})
