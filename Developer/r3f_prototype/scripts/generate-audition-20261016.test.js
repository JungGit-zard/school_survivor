import { describe, it, expect } from 'vitest'
import { designCandidate, getSoundEntries, makeSource } from './generate-audition-20261016.mjs'

describe('audition generator', () => {
  it('covers every current SOUND_MAP entry without fallback copies', () => {
    const entries = getSoundEntries()
    // 2026-11-15: 125 → 130 (슬테라 코믹 효과음 5종 slteraEngine/Flip/Land/Crash/Boost).
    // 2026-12-01: 130 → 138 (11-17 gagChomp, 11-19 Stage 6 순서표 3종, 11-29 santaSleighBells — 갱신 누락분 — 과 Stage 7 버스 2종 + B11 b11BusCall).
    // 2026-12-05: 138 → 162 (노점·주인 12종 + 스8 상점·세일·셔터·뻥튀기 12종 — lib/stallSfx.js, lib/stageShopSfx.js).
    // 2026-12-05: 162 → 178 (보스 필살기 업그레이드 16종, soundmini).
    // 2026-12-06: 178 → 180 (스8 치프 E119 떡메 e119MalletWindup/e119MalletSlam, soundmini).
    // 2026-12-06: 180 → 182 (스8 보스 B12 주판알 튕기기 b12AbacusWindup/b12AbacusFlick, soundmini).
    // 2026-12-06: 182 → 183 (리어카 덮개 stallCover).
    // 2026-12-12: 183 → 191 (버스 판 8종 busRampageHorn/busDoorChime/busSquish1~3/busSquishBig — generate_sfx.mjs, busDriverGo/busDriverEnd — generate_voice_sfx.mjs, soundmini).
    expect(entries).toHaveLength(191)
    for (const entry of entries) {
      const source = makeSource(entry)
      expect(source.samples.length, entry.id).toBeGreaterThan(100)
      expect(source.generator, entry.id).toMatch(/generate[-_]/)
    }
    // 162개 음원을 전부 합성한다 — 이 PC에서 약 5~6초라 기본 5초 제한에 걸린다(2026-12-05).
  }, 30_000)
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
