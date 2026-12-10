import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import {
  TITLE_BOSS_LOOKS,
  TITLE_BOSS_SLOTS,
  TITLE_DEFAULT_BOSS_LINEUP,
  TITLE_DISPLAYABLE_BOSSES,
  TITLE_NIKUO_PASS,
  TITLE_PLAYER_FIT,
  TITLE_PLAYER_RUN_BASE_POSITION,
  TITLE_PLAYER_RUN_BOUNCE_Y,
  TITLE_PLAYER_RUN_SPEED,
  TITLE_BOARD_BACK_LIMIT_Z,
  applyTitlePlayerRunFrame,
  getTitleNikuoPass,
  resolveTitleBossCast,
} from './TitleScene3D.jsx'
import { TITLE_IDLE_ACTOR_BY_ID, createTitleActorRig, resetTitleIdleRig } from './titleIdleMotion.js'
import { runWithTitleIdleRig } from '../lib/titleIdleRig.js'
import { NIKUO_BIKE_LEAN } from './NikuoBike.jsx'
import { NIKUO_BIKE_SIZE_SCALE, SLTERA_JUMP_AIR_SEC, SLTERA_SIZE_SCALE, SLTERA_VEHICLE, getSlteraJumpRoll, getSlteraJumpSpinInto } from '../lib/slteraEvent.js'
import { TITLE_BOSS_LINEUP_MAX } from '../lib/titleBossLineup.js'
import { readTitleQaOverrides } from '../lib/titleQaOverrides.js'
import { PLAYER_OUTFIT_IDS } from '../lib/playerOutfitIds.js'
import { ROSARI_OUTFIT_IDS, isRosariOutfitSupportedOn } from '../lib/rosariOutfits.js'

const slim = (cast) => cast.map(({ type, position, scale, delay, idleId }) => ({ type, position, scale, delay, idleId }))
const slotOf = (cast, type) => TITLE_BOSS_SLOTS.findIndex((slot) => {
  const boss = cast.find((b) => b.type === type)
  return boss && boss.position[0] === slot.x && boss.position[2] === slot.z
})

describe('title background bosses = bosses this player met (Terry 2026-12-07)', () => {
  it('draws today’s trio exactly as before when there is no record', () => {
    const today = [
      { type: 'B02', position: [-1.56, 0.18, -2.23], scale: 0.93, delay: 0.9, idleId: 'bossB02' },
      { type: 'B03', position: [0.3, 0.4, -3.3], scale: 1.344, delay: 1.35, idleId: 'bossB03' },
      { type: 'B01', position: [-0.35, 0.34, -1.01], scale: 1.02, delay: 0, idleId: 'bossB01' },
    ]
    expect(slim(resolveTitleBossCast([]))).toEqual(today)
    expect(slim(resolveTitleBossCast(undefined))).toEqual(today)
    expect(slim(resolveTitleBossCast(['B99']))).toEqual(today) // nothing drawable → trio, never an empty stage
    expect(TITLE_DEFAULT_BOSS_LINEUP).toEqual(['B01', 'B03', 'B02'])
  })

  it('puts the most recently met boss in the front-centre slot', () => {
    const cast = resolveTitleBossCast(['B05', 'B10', 'B04', 'B03', 'B02'])
    expect(cast).toHaveLength(5)
    expect(slotOf(cast, 'B05')).toBe(0)
    expect(slotOf(cast, 'B10')).toBe(1)
    expect(slotOf(cast, 'B04')).toBe(2)
    expect(slotOf(cast, 'B03')).toBe(3)
    expect(slotOf(cast, 'B02')).toBe(4)
    expect(TITLE_BOSS_SLOTS[0]).toMatchObject({ x: -0.35, z: -1.01 }) // nearest the camera, centre
  })

  it('shows only the met bosses when there are one or two', () => {
    expect(resolveTitleBossCast(['B11']).map((b) => b.type)).toEqual(['B11'])
    const two = resolveTitleBossCast(['B04', 'B01'])
    expect(two.map((b) => b.type).sort()).toEqual(['B01', 'B04'])
    expect(slotOf(two, 'B04')).toBe(0)
    expect(slotOf(two, 'B01')).toBe(1)
  })

  it('keeps at most five, drops duplicates and anything the title cannot draw', () => {
    expect(TITLE_BOSS_LINEUP_MAX).toBe(5)
    expect(TITLE_BOSS_SLOTS).toHaveLength(TITLE_BOSS_LINEUP_MAX)
    const cast = resolveTitleBossCast(['B01', 'B01', 'B12', 'B02', 'B03', 'B04', 'B05', 'B10', 'B11'])
    expect(cast.map((b) => b.type).sort()).toEqual(['B01', 'B02', 'B03', 'B04', 'B05'])
    expect(new Set(cast.map((b) => b.idleId)).size).toBe(5)
  })

  it('gives every drawable boss its own look and every slot its own idle actor', () => {
    expect(TITLE_DISPLAYABLE_BOSSES).toEqual(['B01', 'B02', 'B03', 'B04', 'B10', 'B05', 'B11'])
    for (const id of TITLE_DISPLAYABLE_BOSSES) {
      expect(TITLE_BOSS_LOOKS[id].scale).toBeGreaterThan(0.5)
      expect(TITLE_BOSS_LOOKS[id].scale).toBeLessThan(1.5)
    }
    for (const slot of TITLE_BOSS_SLOTS) expect(TITLE_IDLE_ACTOR_BY_ID[slot.idleId]?.kind).toBe('boss')
  })

  it('places the two new slots on free floor, away from the rest of the cast', () => {
    const others = [
      [-2.45, -1.38], [1.52, -1.9], [-1.5, -0.83], [1.4, -1.12], [-0.5, -1.9], // zombies
      [1.04, -1.89], // Matilda
      [-0.9, 0.88], [1.74, 1.18], [-0.04, 0.92], [1.22, 0.5], // doges, duck, Chibiko
      [2.4, -2.9], [2.62, -1.08], [-2.08, -4.6], [2.12, -3.95], // desks, Christmas tree, snowman
      ...TITLE_BOSS_SLOTS.slice(0, 3).map(({ x, z }) => [x, z]),
    ]
    for (const { x, z } of TITLE_BOSS_SLOTS.slice(3)) {
      const nearest = Math.min(...others.map(([ox, oz]) => Math.hypot(ox - x, oz - z)))
      expect(nearest).toBeGreaterThan(0.75)
      expect(z).toBeGreaterThan(TITLE_BOARD_BACK_LIMIT_Z) // in front of the exit door
    }
  })
})

describe('Nikuo zips past behind the cast (pure function of time)', () => {
  const at = (t) => getTitleNikuoPass(t, {})

  it('waits, crosses fast, rests, then comes back the other way', () => {
    expect(at(0).visible).toBe(false)
    const P = TITLE_NIKUO_PASS
    const first = at(P.firstDelay + P.duration * 0.5)
    expect(first.visible).toBe(true)
    expect(first.x).toBeCloseTo(0, 6)
    expect(at(P.firstDelay + P.duration * 0.1).x).toBeLessThan(0) // left → right
    expect(at(P.firstDelay + P.duration + 0.5).visible).toBe(false) // resting
    const second = at(P.firstDelay + P.period + P.duration * 0.1)
    expect(second.visible).toBe(true)
    expect(second.x).toBeGreaterThan(0) // right → left
    // 2026-12-11 Terry "지나가는 속도 절반으로": the 24-unit lane now takes 4 s (was 2 s), the rest between passes is unchanged.
    expect(P.duration).toBe(4)
    expect(first.speed).toBeCloseTo((2 * P.halfSpan) / 4, 1) // ≈6 u/s, half the old 12 u/s
    expect(first.speed).toBeLessThan(6.5)
    expect(P.period - P.duration).toBeCloseTo(2.4, 9) // same pause between passes as before
  })

  // 2026-12-11 Terry "오토바이와 슬테라를 번갈아 가면서 등장", "게임 내에서처럼 공중 1회전".
  it('alternates bike → Sltera → bike, one pass each', () => {
    const P = TITLE_NIKUO_PASS
    const mid = (cycle) => at(P.firstDelay + cycle * P.period + P.duration * 0.5)
    expect([0, 1, 2, 3].map((c) => mid(c).vehicle)).toEqual([SLTERA_VEHICLE.BIKE, SLTERA_VEHICLE.CAR, SLTERA_VEHICLE.BIKE, SLTERA_VEHICLE.CAR])
    expect(TITLE_NIKUO_PASS.carScale / TITLE_NIKUO_PASS.scale).toBeCloseTo(SLTERA_SIZE_SCALE / NIKUO_BIKE_SIZE_SCALE, 9) // in-game car:bike ratio
  })

  it('jumps once per pass with the in-game one-turn arc, peaking mid-pass (screen centre)', () => {
    const P = TITLE_NIKUO_PASS
    for (const cycle of [0, 1]) {
      const base = P.firstDelay + cycle * P.period
      const peak = at(base + P.duration * 0.5)
      expect(peak.airborne).toBe(true)
      expect(Math.abs(peak.x)).toBeLessThan(0.01)
      expect(peak.jumpHeight).toBeCloseTo(P.jumpHeight, 6)
      expect(peak.jumpRoll).toBeCloseTo(getSlteraJumpRoll(0.5), 9) // same smoothstep turn as the game
      expect(peak.lean).toBe(0) // no corner lean in the air, as in the game
      const takeoff = base + P.duration * 0.5 - SLTERA_JUMP_AIR_SEC / 2
      expect(at(takeoff - 0.01).airborne).toBe(false)
      expect(at(takeoff - 0.01).jumpRoll).toBe(0)
      const landed = at(takeoff + SLTERA_JUMP_AIR_SEC + 0.01)
      expect(landed.airborne).toBe(false)
      expect(landed.jumpHeight).toBe(0)
      expect(landed.jumpRoll).toBeCloseTo(Math.PI * 2, 9) // exactly one full turn → upright
      let airTime = 0
      for (let t = base; t < base + P.duration; t += 0.01) if (at(t).airborne) airTime += 0.01
      expect(airTime).toBeCloseTo(SLTERA_JUMP_AIR_SEC, 1)
    }
    // Same axes as the game: bike = front flip about its left-right axis, Sltera = side roll about its length.
    const spin = {}
    getSlteraJumpSpinInto(at(P.firstDelay + P.duration * 0.5), spin)
    expect(spin.x).toBeGreaterThan(0); expect(spin.z).toBe(0)
    getSlteraJumpSpinInto(at(P.firstDelay + P.period + P.duration * 0.5), spin)
    expect(spin.x).toBe(0); expect(Math.abs(spin.z)).toBeGreaterThan(0)
  })

  it('starts and ends off screen and stays behind the cast, in front of the far props', () => {
    const P = TITLE_NIKUO_PASS
    expect(Math.abs(at(P.firstDelay + 0.0001).x)).toBeGreaterThan(11)
    for (let t = P.firstDelay; t < P.firstDelay + P.period * 3; t += 0.05) {
      const pass = at(t)
      if (!pass.visible) continue
      expect(pass.z).toBeLessThan(TITLE_BOARD_BACK_LIMIT_Z) // behind the exit door
      expect(pass.z).toBeGreaterThan(-7) // in front of the crashed satellite / students
    }
  })

  it('leans into its weave within the bike’s own lean limit and faces where it goes', () => {
    const P = TITLE_NIKUO_PASS
    let maxLean = 0
    let signs = new Set()
    for (let u = 0.02; u < 1; u += 0.02) {
      const pass = at(P.firstDelay + u * P.duration)
      maxLean = Math.max(maxLean, Math.abs(pass.lean))
      if (Math.abs(pass.lean) > 0.05) signs.add(Math.sign(pass.lean))
      expect(Math.sin(pass.heading)).toBeGreaterThan(0.9) // going +x
    }
    expect(maxLean).toBeGreaterThan(0.15)
    expect(maxLean).toBeLessThanOrEqual(NIKUO_BIKE_LEAN.maxRad + 1e-9)
    expect(signs.size).toBe(2)
    signs = null
  })

  it('reuses the output object (no per-frame allocation)', () => {
    const out = {}
    expect(getTitleNikuoPass(3, out)).toBe(out)
  })
})

describe('title Rosari (표준 model, Terry 2026-12-08 "로자리는 표준으로 가고")', () => {
  it('keeps the old title model’s on-screen height and foot line', () => {
    // Measured standing bounds (outline hulls excluded): PlayerMesh −0.3237..0.4945; 표준 at gameplay size (×0.9)
    // −0.3262..0.4836. The title draws 표준 at its non-gameplay size (×1): bounds about the −0.32 floor ÷ 0.9.
    const top = -0.32 + (0.4836 + 0.32) / 0.9
    const foot = -0.32 + (-0.3262 + 0.32) / 0.9
    const { scale, lift } = TITLE_PLAYER_FIT
    expect(scale * (top - foot)).toBeCloseTo(0.4945 + 0.3237, 3)
    expect(scale * foot + lift).toBeCloseTo(-0.3237, 3)
  })

  it('tilts the 표준 head (grp_head) from the title side and gives it back untouched', () => {
    const rig = createTitleActorRig(TITLE_IDLE_ACTOR_BY_ID.player)
    const head = new THREE.Group()
    head.rotation.z = 0.05 // a Studio base value
    head.position.set(0, 0.475, 0.205)
    const parts = { head }
    const walkBob = (y) => () => { head.position.y = y } // the model's own frame writes head y only
    rig.headTilt = 0.07
    runWithTitleIdleRig(rig, parts, walkBob(0.48), {}, 0.016)
    expect(head.rotation.z).toBeCloseTo(0.12, 6)
    expect(head.position.y).toBeCloseTo(0.48, 6) // the step bob is never touched
    resetTitleIdleRig(rig)
    runWithTitleIdleRig(rig, parts, walkBob(0.49), {}, 0.016)
    expect(head.rotation.z).toBeCloseTo(0.05, 6)
    expect(head.position.y).toBeCloseTo(0.49, 6)
  })

  it('hops in step with the model’s own walk bob instead of beating against it', () => {
    // The 정밀/표준 walk: legs sin(8t), head bob |sin(8t)| with t = performance.now() s.
    expect(TITLE_PLAYER_RUN_SPEED).toBe(8)
    const node = new THREE.Group()
    for (let t = 10; t < 13; t += 0.037) {
      applyTitlePlayerRunFrame(node, t, false)
      const modelBob = Math.abs(Math.sin(t * 8))
      expect(node.position.y - TITLE_PLAYER_RUN_BASE_POSITION[1]).toBeCloseTo(modelBob * TITLE_PLAYER_RUN_BOUNCE_Y, 6)
    }
    expect(TITLE_PLAYER_RUN_BOUNCE_Y).toBeLessThan(0.13) // trimmed so the model's own step stays readable
  })

  it('every wardrobe outfit, including the button-bought ones and santa, has a look on the 표준 model', () => {
    for (const id of PLAYER_OUTFIT_IDS) {
      expect(ROSARI_OUTFIT_IDS).toContain(id)
      expect(isRosariOutfitSupportedOn(id, 'v9')).toBe(true)
    }
    for (const id of ['kendo', 'baseball', 'marchingBand', 'library', 'santa']) expect(PLAYER_OUTFIT_IDS).toContain(id)
  })
})

describe('DEV-only title preview overrides', () => {
  const options = { displayableBosses: TITLE_DISPLAYABLE_BOSSES, maxBosses: 5 }
  it('reads the line-up, outfit and Nikuo freeze from the query', () => {
    const qa = readTitleQaOverrides(options, '?qaTitleBosses=B05,b10,B99,B05,B04,B03,B02,B01&qaTitleOutfit=kendo&qaTitleNikuoAt=0.5')
    expect(qa.bosses).toEqual(['B05', 'B10', 'B04', 'B03', 'B02'])
    expect(qa.outfit).toBe('kendo')
    expect(qa.nikuoAt).toBe(0.5)
  })
  it('ignores what it does not know and maps none to today’s trio', () => {
    const qa = readTitleQaOverrides(options, '?qaTitleBosses=none&qaTitleOutfit=tuxedo&qaTitlePlayerModel=v9')
    expect(qa.bosses).toEqual([])
    expect(qa.outfit).toBe(null)
    expect(qa).not.toHaveProperty('playerModel') // the 정밀/표준 switch is gone
    expect(readTitleQaOverrides(options, '').bosses).toBe(null)
    expect(readTitleQaOverrides(options, '?qaTitleOutfit=santa').outfit).toBe('santa')
  })
})
