// 부서지는 노점·화난 주인 소리 배정(lib/stallSfx.js, 2026-12-05 soundmini).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { subscribeSfx } from './sfxEvents.js'
import { SOUND_MAP } from './sfxRegistry.js'
import {
  BUMP_GAP_MS, BUMP_HEAR_FAR_U, STALL_SFX, VENDOR_VOICE_SFX, cueStallBump, cueStallCover, cueStallShout, cueStallSmash, cueVendorEvents, resetStallSfx,
  stallPreloadSfxIds, vendorVoiceKind,
} from './stallSfx.js'

let events
let unsubscribe
beforeEach(() => {
  resetStallSfx()
  events = []
  unsubscribe = subscribeSfx((e) => events.push(e))
})
afterEach(() => unsubscribe())

const ev = (patch = {}) => ({ enraged: false, telegraphStarted: false, barrageStarted: false, connected: false, tick: false, barrageEnded: false, calmed: false, seated: false, ...patch })

describe('stall / vendor sfx cues', () => {
  it('maps every cue to a registered sound', () => {
    const ids = [...Object.values(STALL_SFX), ...Object.values(VENDOR_VOICE_SFX.male), ...Object.values(VENDOR_VOICE_SFX.female)]
    for (const id of ids) expect(SOUND_MAP[id], id).toMatch(/^\/sfx\/events\/\w+\.ogg$/)
  })

  it('preloads only the man\'s voice for Stage 7 and both voices for a mixed Stage 8 set', () => {
    const s7 = stallPreloadSfxIds(['male'])
    expect(s7).toEqual(expect.arrayContaining([...Object.values(STALL_SFX), 'vendorRageMale', 'vendorSighMale', 'vendorShoutMale']))
    expect(s7.some((id) => id.endsWith('Female'))).toBe(false)
    const s8 = stallPreloadSfxIds(['male', 'female', 'male', 'male'])
    expect(s8).toContain('vendorShoutFemale')
    expect(new Set(s8).size).toBe(s8.length)
  })

  it('gives the ladle-holding pocha vendor the woman\'s voice and everyone else the man\'s', () => {
    expect(vendorVoiceKind({ look: 'pocha' })).toBe('female')
    expect(vendorVoiceKind({ look: 'bungeo' })).toBe('male')
    expect(vendorVoiceKind({ id: 'exp_s7_bungeoppang_stall' })).toBe('male')
  })

  it('gates the bump by game-clock gap and distance, and lowers its pitch as the stall wears', () => {
    expect(cueStallBump(0, 0, 1, 0, 1, 1000)).toBe(true)
    expect(cueStallBump(0, 0, 1, 0, 1, 1000 + BUMP_GAP_MS - 1)).toBe(false)
    expect(cueStallBump(0, 0, BUMP_HEAR_FAR_U + 0.5, 0, 1, 5000)).toBe(false)
    expect(cueStallBump(0, 0, 1, 0, 0.1, 9000)).toBe(true)
    expect(events.map((e) => e.id)).toEqual(['stallBump', 'stallBump'])
    expect(events[1].rate).toBeLessThan(events[0].rate + 0.17)
    for (const e of events) {
      expect(e.rate).toBeGreaterThanOrEqual(0.82)
      expect(e.rate).toBeLessThanOrEqual(1.2)
      expect(e.volume).toBeLessThanOrEqual(0.42)
    }
  })

  it('keeps the smash and the 33% shout audible (quieter) from far away', () => {
    cueStallSmash(0, 0, 30, 0)
    cueStallShout('female', 0, 0, 30, 0)
    expect(events.map((e) => e.id)).toEqual(['stallSmash', 'vendorShoutFemale'])
    for (const e of events) expect(e.volume).toBeGreaterThan(0.3)
  })

  it('drops the cart cover with a preloaded, distance-attenuated cue that stays audible far away', () => {
    expect(STALL_SFX.cover).toBe('stallCover')
    expect(stallPreloadSfxIds(['male'])).toContain('stallCover')
    cueStallCover(0, 0, 1, 0)
    cueStallCover(0, 0, 8, 0)
    cueStallCover(0, 0, 30, 0)
    cueStallCover(0, 0, NaN, NaN)
    expect(events.map((e) => e.id)).toEqual(['stallCover', 'stallCover', 'stallCover', 'stallCover'])
    const [near, mid, far, unknown] = events.map((e) => e.volume)
    expect(mid).toBeLessThan(near)
    expect(far).toBeLessThan(mid)
    expect(far).toBeGreaterThan(0.3)
    expect(unknown).toBe(near)
    expect(near).toBeLessThanOrEqual(0.8)
    for (const e of events) {
      expect(e.rate).toBeGreaterThanOrEqual(0.96)
      expect(e.rate).toBeLessThanOrEqual(1.04)
    }
  })

  it('turns vendor step events into rage+rush, telegraph, connect (instead of the tick) and sigh', () => {
    cueVendorEvents('male', ev({ enraged: true }), { connected: false })
    cueVendorEvents('male', ev({ telegraphStarted: true }), { connected: false })
    cueVendorEvents('male', ev({ barrageStarted: true, tick: true, connected: true }), { connected: true })
    cueVendorEvents('male', ev({ tick: true }), { connected: true })
    cueVendorEvents('female', ev({ tick: true }), { connected: false })
    cueVendorEvents('female', ev({ tick: true, barrageEnded: true, calmed: true }), { connected: false })
    expect(events.map((e) => e.id)).toEqual([
      'vendorRageMale', 'vendorRush', 'vendorTelegraph', 'vendorBarrageConnect', 'vendorBarrageTick', 'vendorBarrageTick',
      'vendorBarrageTick', 'vendorSighFemale',
    ])
    const [hitTick, whiffTick] = events.filter((e) => e.id === 'vendorBarrageTick')
    expect(whiffTick.volume).toBeLessThan(hitTick.volume)
  })
})
