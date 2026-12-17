import { describe, expect, it } from 'vitest'
import { ZOMBIE_LOOKS } from './zombieLooks.js'
import { ZOMBIE_PALETTE } from '../components/ZombieMesh.jsx'
import { MARKET_MINI_VISUALS } from './marketZombieVisuals.js'
import { MINI_PALETTE_SLOT_INDEX } from './miniZombieRoster.js'
import { CROWD_LOOK_SLOTS, CROWD_UNIFORMS, crowdLeafHex, crowdLook, crowdLookSet, crowdPalette, hexToHsl, hslToHex, isHeroHue } from './crowdPalette.js'

const L = (hex) => hexToHsl(hex)[2]

describe('play-screen crowd colours', () => {
  it('round-trips colours', () => {
    for (const hex of [0x3f62c4, 0xb4dc82, 0x1a1a1a, 0xffffff, 0xd23a2e]) expect(hslToHex(...hexToHsl(hex))).toBe(hex)
  })
  it('keeps skin apart from the shirt and nothing near black, for every kind and look', () => {
    for (const type of Object.keys(ZOMBIE_PALETTE).filter((t) => /^E\d/.test(t))) {
      const p = crowdPalette(type, ZOMBIE_PALETTE[type])
      expect(L(p.body), type).toBeGreaterThanOrEqual(0.3)
      // Green skin may sit nearer in lightness when the shirt is another hue.
      const turn = Math.abs(hexToHsl(p.skin)[0] - hexToHsl(p.body)[0])
      expect(Math.abs(L(p.skin) - L(p.body)), type).toBeGreaterThanOrEqual(Math.min(turn, 1 - turn) > 0.12 ? 0.08 : 0.12)
      for (const look of ZOMBIE_LOOKS[type] ?? []) {
        const c = crowdLook(type, look)
        if (c.pants != null) expect(L(c.pants), type).toBeGreaterThanOrEqual(0.24)
        if (c.shirt != null) expect(L(c.shirt), type).toBeGreaterThanOrEqual(0.3)
      }
    }
  })
  it('reads as a zombie: the basic kind is one light green head on one dark, dull body of another hue', () => {
    const { shirt, skin, hat, pants } = CROWD_UNIFORMS.E01
    const green = (hex) => { const [h, s] = hexToHsl(hex); return h > 0.18 && h < 0.5 && s > 0.2 }
    for (const hex of [skin, hat]) expect(green(hex)).toBe(true)
    const [h, s] = hexToHsl(shirt); expect(h > 0.75 && h < 0.95).toBe(true); expect(s).toBeLessThan(0.3) // dull plum: not police blue, not Rosari's red
    expect(L(skin) - L(shirt)).toBeGreaterThan(0.15); expect(L(hat)).toBeGreaterThan(L(skin)); expect(L(pants)).toBeLessThan(L(shirt))
    for (const look of ZOMBIE_LOOKS.E01.map((l) => crowdLook('E01', l)).filter((l) => l.shirt != null)) {
      expect(look.sleeve).toBeUndefined() // long sleeves: bare arms bridged the gaps between neighbours
      // hair and headgear never put another colour on the head; bags and scarves only lean to the uniform
      for (const item of look.acc) if (!['bag', 'tie', 'scarf', 'mask'].includes(item.kind)) expect(green(item.color), item.kind).toBe(true)
    }
    expect(crowdLook('E02', ZOMBIE_LOOKS.E02[1]).sleeve).toBeUndefined()
  })
  it('paints the Stage 8 shoppers the same way and keeps every hat and shopping bag', () => {
    const from = MARKET_MINI_VISUALS['v8-shopper'].lookSet; const to = crowdLookSet('v8-shopper', from)
    expect(to.pieces).toBe(from.pieces)
    to.looks.forEach((look, i) => {
      expect(look.show).toBe(from.looks[i].show); expect(Object.keys(look.slots)).toEqual(Object.keys(from.looks[i].slots))
      expect(look.slots.item).toBe(from.looks[i].slots.item); expect(look.slots.top).toBe('zShadow')
    })
    for (const cell of Object.values(CROWD_LOOK_SLOTS['v8-shopper'])) expect(MINI_PALETTE_SLOT_INDEX[cell]).toBeGreaterThanOrEqual(0)
    const cart = MARKET_MINI_VISUALS['v8-hand-cart'].lookSet; expect(crowdLookSet('v8-hand-cart', cart)).toBe(cart)
  })
  it('green and teal specials stay clearly lighter than the crowd', () => {
    for (const type of ['E34', 'E35', 'E39', 'E41', 'E45', 'E58']) expect(L(crowdPalette(type, ZOMBIE_PALETTE[type]).body), type).toBeGreaterThan(L(CROWD_UNIFORMS.E01.shirt) + 0.2)
  })
  it('one uniform per fodder kind, no red or pink headgear, looks still differ by what they wear', () => {
    for (const type of ['E01', 'E03', 'E07']) {
      const looks = (ZOMBIE_LOOKS[type] ?? []).map((look) => crowdLook(type, look)).filter((look) => look.shirt != null)
      expect(new Set(looks.map((look) => look.shirt))).toEqual(new Set([CROWD_UNIFORMS[type].shirt]))
      for (const look of looks) for (const item of look.acc) expect(isHeroHue(item.color)).toBe(false)
      expect(looks.map((look) => look.acc.map((a) => a.id ?? a.kind ?? a.type))).toEqual((ZOMBIE_LOOKS[type] ?? []).filter((l) => l.shirt != null).map((l) => l.acc.map((a) => a.id ?? a.kind ?? a.type)))
    }
    const caps = ZOMBIE_LOOKS.E19.filter((l) => l.cap != null).map((l) => crowdLeafHex('E19', 'cap', l.cap))
    expect(new Set(caps).size).toBe(caps.length)
    expect(caps.some(isHeroHue)).toBe(false)
  })
  it('leaves the canonical data and bosses alone', () => {
    expect(ZOMBIE_PALETTE.E01.body).toBe(0x4a7a2c)
    expect(crowdPalette('B01', ZOMBIE_PALETTE.B01)).toBe(ZOMBIE_PALETTE.B01)
  })
})
