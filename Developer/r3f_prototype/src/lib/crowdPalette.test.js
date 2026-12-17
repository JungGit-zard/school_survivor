import { describe, expect, it } from 'vitest'
import { ZOMBIE_LOOKS } from './zombieLooks.js'
import { ZOMBIE_PALETTE } from '../components/ZombieMesh.jsx'
import { CROWD_UNIFORMS, crowdLeafHex, crowdLook, crowdPalette, hexToHsl, hslToHex, isHeroHue } from './crowdPalette.js'

const L = (hex) => hexToHsl(hex)[2]

describe('play-screen crowd colours', () => {
  it('round-trips colours', () => {
    for (const hex of [0x3f62c4, 0xb4dc82, 0x1a1a1a, 0xffffff, 0xd23a2e]) expect(hslToHex(...hexToHsl(hex))).toBe(hex)
  })
  it('keeps skin apart from the shirt and nothing near black, for every kind and look', () => {
    for (const type of Object.keys(ZOMBIE_PALETTE).filter((t) => /^E\d/.test(t))) {
      const p = crowdPalette(type, ZOMBIE_PALETTE[type])
      expect(L(p.body), type).toBeGreaterThanOrEqual(0.35)
      expect(Math.abs(L(p.skin) - L(p.body)), type).toBeGreaterThanOrEqual(0.12)
      for (const look of ZOMBIE_LOOKS[type] ?? []) {
        const c = crowdLook(type, look)
        if (c.pants != null) expect(L(c.pants), type).toBeGreaterThanOrEqual(0.31)
        if (c.shirt != null) expect(L(c.shirt), type).toBeGreaterThanOrEqual(0.35)
      }
    }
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
