import { describe, it, expect } from 'vitest'
import { designCandidate, getSoundEntries, makeSource } from './generate-audition-20261016.mjs'

describe('audition generator', () => {
  it('covers every current SOUND_MAP entry without fallback copies', () => {
    const entries = getSoundEntries()
    // 2026-11-15: 125 → 130 (슬테라 코믹 효과음 5종 slteraEngine/Flip/Land/Crash/Boost).
    // 2026-12-01: 130 → 138 (11-17 gagChomp, 11-19 Stage 6 순서표 3종, 11-29 santaSleighBells — 갱신 누락분 — 과 Stage 7 버스 2종 + B11 b11BusCall).
    expect(entries).toHaveLength(138)
    for (const entry of entries) {
      const source = makeSource(entry)
      expect(source.samples.length, entry.id).toBeGreaterThan(100)
      expect(source.generator, entry.id).toMatch(/generate[-_]/)
    }
  })
  it('creates deterministic candidates with distinct rhythm and spectral shape, not scalar copies', () => {
    const entry = getSoundEntries()[0]
    const source = makeSource(entry)
    const variants = ['A', 'B', 'C'].map(v => designCandidate(entry, source, v))
    expect(variants[0]).toEqual(designCandidate(entry, source, 'A'))
    expect(new Set(variants.map(v => v.length)).size).toBe(3)
    for (const v of variants) {
      const peak = v.reduce((a, x) => Math.max(a, Math.abs(x)), 0)
      expect(peak).toBeLessThanOrEqual(0.71)
      expect(peak).toBeGreaterThan(0.05)
      expect(Math.abs(v[0])).toBe(0)
      expect(Math.abs(v.at(-1))).toBeLessThan(0.001)
    }
  })
})
