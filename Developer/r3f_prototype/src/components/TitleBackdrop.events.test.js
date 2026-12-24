import { describe, expect, it } from 'vitest'
import { pickNextTitleEvent } from './TitleBackdrop.jsx'
import { TITLE_LOOKS } from '../title/looks/index.js'

function seeded(seed) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

describe.each(TITLE_LOOKS.map((look) => [look.id, look]))('pickNextTitleEvent in %s', (_, look) => {
  it('picks a delay between 6000 and 10000 ms, a known event and a valid window', () => {
    for (const r of [() => 0, () => 0.5, () => 0.999999, seeded(7)]) {
      for (let i = 0; i < 50; i += 1) {
        const next = pickNextTitleEvent({ look, random: r })
        expect(next.delay).toBeGreaterThanOrEqual(6000)
        expect(next.delay).toBeLessThanOrEqual(10000)
        expect(look.events).toContain(next.type)
        if (next.type === 'zombiePeek') expect(next.windowIndex).toBeLessThan(look.peekWindows)
        expect(next.windowIndex).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('never repeats the previous event', () => {
    const random = seeded(42)
    let previous = null
    for (let i = 0; i < 300; i += 1) {
      const next = pickNextTitleEvent({ look, previous, random })
      expect(next.type).not.toBe(previous)
      previous = next.type
    }
  })

  it('returns no event when reduced motion is preferred', () => {
    expect(pickNextTitleEvent({ look, reducedMotion: true })).toBeNull()
    expect(pickNextTitleEvent({ look, previous: 'paperPlane', reducedMotion: true })).toBeNull()
  })
})
