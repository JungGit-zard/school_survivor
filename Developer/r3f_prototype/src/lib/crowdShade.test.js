// Crowd shade (2026-12-21 look gap #1): small per-zombie value/hue shifts so a crowd of one kind splits into bodies.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CROWD_SHADES, CROWD_SHADE_COUNT, applyCrowdShade, crowdShadeIndex, crowdShadeOf } from './crowdShade.js'

const SRC = fileURLToPath(new URL('..', import.meta.url))
const srgbLuma = (c) => { const s = c.clone().convertLinearToSRGB(); return 0.2126 * s.r + 0.7152 * s.g + 0.0722 * s.b }
const hueOf = (c) => { const hsl = {}; c.clone().convertLinearToSRGB().getHSL(hsl); return hsl.h }

describe('crowd shade', () => {
  it('is subtle: about ±6–10 % on-screen brightness, a few degrees of hue, no huge outliers', () => {
    // the fodder greens and a skin tone as they are painted (lib/crowdPalette.js range)
    for (const hex of [0x6fbf4a, 0x4f9a3a, 0x8fd06a, 0xc9a07a]) {
      const base = new THREE.Color(hex)
      const lumas = []
      for (let s = 1; s <= CROWD_SHADE_COUNT; s += 1) {
        const c = applyCrowdShade(base.clone(), s)
        const ratio = srgbLuma(c) / srgbLuma(base)
        lumas.push(ratio)
        expect(ratio).toBeGreaterThan(0.9); expect(ratio).toBeLessThan(1.1)
        let dh = Math.abs(hueOf(c) - hueOf(base)); dh = Math.min(dh, 1 - dh)
        expect(dh * 360).toBeLessThan(8)
      }
      // a real spread (not a no-op) in both directions
      expect(Math.min(...lumas)).toBeLessThan(0.95); expect(Math.max(...lumas)).toBeGreaterThan(1.05)
    }
    const mean = CROWD_SHADES.slice(1).reduce((a, s) => a + s[0], 0) / CROWD_SHADE_COUNT
    expect(mean).toBeCloseTo(1, 1) // the crowd as a whole keeps its brightness
  })

  it('shade 0 leaves a colour untouched (hit flash stays pure white, eyes untouched)', () => {
    const white = new THREE.Color(0xffffff)
    expect(applyCrowdShade(white, 0).getHex()).toBe(0xffffff)
  })

  it('is deterministic per pool slot + generation, and spreads over every shade', () => {
    expect(crowdShadeIndex(5, 3)).toBe(crowdShadeIndex(5, 3))
    const seen = new Set()
    for (let i = 0; i < 150; i += 1) {
      const s = crowdShadeIndex(i, 1)
      expect(s).toBeGreaterThanOrEqual(1); expect(s).toBeLessThanOrEqual(CROWD_SHADE_COUNT)
      seen.add(s)
    }
    expect(seen.size).toBe(CROWD_SHADE_COUNT)
    // neighbours in the pool rarely share a shade, so a pile of one kind reads as separate bodies
    let same = 0
    for (let i = 0; i < 149; i += 1) if (crowdShadeIndex(i, 1) === crowdShadeIndex(i + 1, 1)) same += 1
    expect(same).toBeLessThan(149 / 4)
    const pool = { generation: new Uint16Array([0, 4]) }
    expect(crowdShadeOf(pool, 1)).toBe(crowdShadeIndex(1, 4))
    expect(crowdShadeOf(null, 2)).toBe(crowdShadeIndex(2, 0))
  })

  // Generic guard: any layer that paints pooled zombies (reads the pool's hit flash and writes per-instance colours)
  // must go through the crowd shade. A new crowd layer that skips it fails here — no hand list of layers.
  it('every source that paints pooled zombies per instance applies the crowd shade', () => {
    const files = []
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name)
        if (statSync(full).isDirectory()) { if (name !== 'node_modules' && name !== 'assets') walk(full); continue }
        if (/\.(js|jsx)$/.test(name) && !/\.test\.(js|jsx)$/.test(name)) files.push(full)
      }
    }
    walk(SRC)
    const painters = files.filter((f) => { const src = readFileSync(f, 'utf8'); return /pool\.hitFlashTimer\[/.test(src) && /\.setColorAt\(/.test(src) })
    expect(painters.length).toBeGreaterThanOrEqual(4)
    const missing = painters.filter((f) => !/applyCrowdShade\(/.test(readFileSync(f, 'utf8'))).map((f) => relative(SRC, f).split(sep).join('/'))
    expect(missing).toEqual([])
  })
})
