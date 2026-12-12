import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const emitted = []
let sfxScale = 1
const preloadSfx = vi.fn(() => 0)
vi.mock('./sfxEvents.js', () => ({ emitSfx: (event) => { emitted.push(event) } }))
vi.mock('./sfxRegistry.js', () => ({ preloadSfx: (...args) => preloadSfx(...args) }))
vi.mock('./sharedAudioContext.js', () => ({ getSharedAudioContext: () => null }))
vi.mock('./audioSettings.js', () => ({ getSfxVolumeScale: () => sfxScale, onAudioVolumesChange: () => () => {} }))

const {
  prepareBusRampageAudio, startBusRampageAudio, setBusRampageEngine, playBusRampageHits, stopBusRampageAudio,
  renderBusEngineLoop, busEngineRateForSpeed, _setBusRampageAudioHooksForTests,
  BUS_SQUISH_SFX_IDS, BUS_SQUISH_BIG_SFX, BUS_RAMPAGE_SFX_IDS, BUS_ENGINE_SAMPLE_RATE,
} = await import('./busRampageAudio.js')

function fakeParam(value = 0) {
  return {
    value,
    events: [],
    cancelScheduledValues() {},
    setValueAtTime(v) { this.value = v },
    linearRampToValueAtTime(v, t) { this.events.push(['ramp', v, t]) },
    setTargetAtTime(v, t, c) { this.events.push(['target', v, t, c]) },
  }
}
function fakeContext() {
  const ctx = {
    currentTime: 0,
    destination: {},
    sources: [],
    gains: [],
    createGain() { const g = { gain: fakeParam(1), connect() {}, disconnect: vi.fn() }; ctx.gains.push(g); return g },
    createBuffer(channels, frames, rate) { return { channels, frames, rate, copyToChannel: vi.fn() } },
    createBufferSource() {
      const s = { playbackRate: fakeParam(1), loop: false, connect() {}, disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() }
      ctx.sources.push(s)
      return s
    },
  }
  return ctx
}

let clock = 0
let timers = []
let timerSeq = 0
function useHooks(extra = {}) {
  clock = 0
  timers = []
  _setBusRampageAudioHooksForTests({
    now: () => clock,
    random: () => 0.5,
    setTimer: (fn, ms) => { timerSeq += 1; timers.push({ id: timerSeq, fn, ms }); return timerSeq },
    clearTimer: (id) => { timers = timers.filter((t) => t.id !== id) },
    getContext: () => null,
    ...extra,
  })
}
const runTimers = () => { const list = [...timers].sort((a, b) => a.ms - b.ms); timers = []; list.forEach((t) => t.fn()) }
const ids = () => emitted.map((e) => e.id)
const hitEvents = () => emitted.filter((e) => e.id.startsWith('busSquish'))

beforeEach(() => { emitted.length = 0; sfxScale = 1; preloadSfx.mockClear(); useHooks() })
afterEach(() => _setBusRampageAudioHooksForTests())

describe('busRampageAudio — safety', () => {
  it('never throws with no AudioContext, before start, after stop, twice, or with junk input', () => {
    expect(() => {
      prepareBusRampageAudio()
      prepareBusRampageAudio()
      setBusRampageEngine(0.5)
      playBusRampageHits(3, 16)
      stopBusRampageAudio()
      stopBusRampageAudio({ arrived: true })
      startBusRampageAudio()
      startBusRampageAudio()
      setBusRampageEngine(NaN)
      setBusRampageEngine(undefined)
      playBusRampageHits(-4, 16)
      playBusRampageHits('x', 'y')
      playBusRampageHits(Infinity, -5)
      stopBusRampageAudio(undefined)
      stopBusRampageAudio(null)
      stopBusRampageAudio({ arrived: true })
    }).not.toThrow()
  })

  it('never throws when the AudioContext getter or nodes throw', () => {
    useHooks({ getContext: () => { throw new Error('locked') } })
    expect(() => { prepareBusRampageAudio(); startBusRampageAudio(); setBusRampageEngine(1); stopBusRampageAudio({ arrived: true }) }).not.toThrow()
    useHooks({ getContext: () => ({ createGain() { throw new Error('closed') } }) })
    expect(() => { startBusRampageAudio(); setBusRampageEngine(1); stopBusRampageAudio() }).not.toThrow()
  })

  it('keeps the engine silent (gain 0) when SFX volume is muted', () => {
    sfxScale = 0
    const ctx = fakeContext()
    useHooks({ getContext: () => ctx })
    startBusRampageAudio()
    setBusRampageEngine(1)
    const ramps = ctx.gains[0].gain.events.filter((e) => e[0] === 'ramp')
    expect(ramps.length).toBeGreaterThan(0)
    expect(ramps.every((e) => e[1] === 0)).toBe(true)
  })
})

describe('busRampageAudio — prepare / start / engine / stop', () => {
  it('prepare preloads every cue and plays nothing', () => {
    prepareBusRampageAudio()
    expect(preloadSfx).toHaveBeenCalledWith(BUS_RAMPAGE_SFX_IDS)
    expect(emitted).toHaveLength(0)
    expect(BUS_RAMPAGE_SFX_IDS).toEqual(expect.arrayContaining(['busRampageHorn', 'busDoorChime', 'busDriverGo', 'busDriverEnd', ...BUS_SQUISH_SFX_IDS, BUS_SQUISH_BIG_SFX]))
  })

  it('start: door chime now + engine loop on, then horn, then the driver go bark', () => {
    const ctx = fakeContext()
    useHooks({ getContext: () => ctx })
    startBusRampageAudio()
    expect(ids()).toEqual(['busDoorChime'])
    expect(ctx.sources).toHaveLength(1)
    expect(ctx.sources[0].loop).toBe(true)
    expect(ctx.sources[0].start).toHaveBeenCalled()
    const delays = timers.map((t) => t.ms).sort((a, b) => a - b)
    expect(delays[0]).toBeLessThan(delays[1])
    runTimers()
    expect(ids()).toEqual(['busDoorChime', 'busRampageHorn', 'busDriverGo'])
  })

  it('a second start while running does nothing (no doubled chime, horn or engine)', () => {
    const ctx = fakeContext()
    useHooks({ getContext: () => ctx })
    startBusRampageAudio()
    startBusRampageAudio()
    runTimers()
    expect(ids()).toEqual(['busDoorChime', 'busRampageHorn', 'busDriverGo'])
    expect(ctx.sources).toHaveLength(1)
  })

  it('speed moves playbackRate between idle 0.8 and full 1.5', () => {
    expect(busEngineRateForSpeed(0)).toBeCloseTo(0.8)
    expect(busEngineRateForSpeed(1)).toBeCloseTo(1.5)
    expect(busEngineRateForSpeed(7)).toBeCloseTo(1.5)
    const ctx = fakeContext()
    useHooks({ getContext: () => ctx })
    startBusRampageAudio()
    setBusRampageEngine(1)
    const target = ctx.sources[0].playbackRate.events.find((e) => e[0] === 'target')
    expect(target[1]).toBeCloseTo(1.5)
  })

  it('stop fades the engine out; arrived adds door chime then the end bark; a second stop does nothing', () => {
    const ctx = fakeContext()
    useHooks({ getContext: () => ctx })
    startBusRampageAudio()
    runTimers()
    emitted.length = 0
    stopBusRampageAudio({ arrived: true })
    stopBusRampageAudio({ arrived: true })
    expect(ids()).toEqual(['busDoorChime'])
    runTimers()
    expect(ids()).toEqual(['busDoorChime', 'busDriverEnd'])
    expect(ctx.sources[0].stop).toHaveBeenCalled()
  })

  it('stop right after start cancels the pending horn and bark; without arrived it adds nothing', () => {
    startBusRampageAudio()
    stopBusRampageAudio()
    runTimers()
    expect(ids()).toEqual(['busDoorChime'])
  })

  it('a new round after a stop starts cleanly again', () => {
    startBusRampageAudio()
    stopBusRampageAudio({ arrived: true })
    runTimers()
    emitted.length = 0
    startBusRampageAudio()
    runTimers()
    expect(ids()).toEqual(['busDoorChime', 'busRampageHorn', 'busDriverGo'])
  })
})

describe('busRampageAudio — hit limiter (round clock fed by dtMs)', () => {
  const STEP = 1000 / 60

  it('at most one hit sound per step even when several steps land in the same instant', () => {
    startBusRampageAudio()
    emitted.length = 0
    playBusRampageHits(4, 0)
    playBusRampageHits(4, 0)
    playBusRampageHits(4, 0)
    expect(hitEvents()).toHaveLength(1)
  })

  it('at most 8 hit sounds per second of round time under a 60 fps kill stream, bursts of 10 included', () => {
    const times = []
    let t = 0
    for (let f = 0; f < 60 * 5; f += 1) {
      t += STEP
      const before = hitEvents().length
      playBusRampageHits(f % 7 === 0 ? 10 : 1, STEP)
      if (hitEvents().length > before) times.push(t)
    }
    let worst = 0
    for (const start of times) worst = Math.max(worst, times.filter((x) => x >= start && x < start + 1000).length)
    expect(worst).toBeLessThanOrEqual(8)
    expect(times.length).toBeGreaterThan(30)
  })

  it('the round clock only advances with dtMs (a hidden page that stops steps also stops the clock)', () => {
    clock = 999999 // the wall clock is ignored when dtMs is given
    playBusRampageHits(1, STEP)
    clock = 0
    playBusRampageHits(1, 50)
    expect(hitEvents()).toHaveLength(1)
    playBusRampageHits(1, 80) // 16.7 + 50 + 80 ≥ 125
    expect(hitEvents()).toHaveLength(2)
  })

  it('a huge dtMs after a stall moves the clock by at most 250 ms', () => {
    playBusRampageHits(1, STEP)
    playBusRampageHits(1, 60000)
    expect(hitEvents()).toHaveLength(2)
    playBusRampageHits(1, 0)
    expect(hitEvents()).toHaveLength(2)
  })

  it('without dtMs it falls back to the wall clock', () => {
    clock = 1000
    playBusRampageHits(1)
    clock = 1050
    playBusRampageHits(1)
    expect(hitEvents()).toHaveLength(1)
    clock = 1200
    playBusRampageHits(1)
    expect(hitEvents()).toHaveLength(2)
  })

  it('a burst of 3+ picks the big variation; big is spaced 500 ms and singles never repeat back to back', () => {
    playBusRampageHits(10, STEP)
    expect(emitted.at(-1).id).toBe(BUS_SQUISH_BIG_SFX)
    playBusRampageHits(10, 200)
    expect(BUS_SQUISH_SFX_IDS).toContain(emitted.at(-1).id) // big still cooling → loud single
    expect(emitted.at(-1).volume).toBeCloseTo(0.9)
    playBusRampageHits(0, 200) // steps are capped at 250 ms each, so advance in two steps
    playBusRampageHits(10, 200)
    expect(emitted.at(-1).id).toBe(BUS_SQUISH_BIG_SFX)
    emitted.length = 0
    for (let k = 0; k < 20; k += 1) playBusRampageHits(1, 200)
    const list = ids()
    for (let k = 1; k < list.length; k += 1) expect(list[k]).not.toBe(list[k - 1])
  })

  it('kills blocked inside the window are folded into the next sound, not lost', () => {
    playBusRampageHits(1, STEP)
    playBusRampageHits(1, 40)
    playBusRampageHits(1, 40)
    playBusRampageHits(1, 50) // 3 pending at ≥125 ms → big
    expect(ids()).toEqual([expect.stringMatching(/^busSquish[123]$/), BUS_SQUISH_BIG_SFX])
  })

  it('pitch spread 0.9–1.12, volume 0.7–0.9 by count', () => {
    for (let k = 0; k < 30; k += 1) playBusRampageHits(1 + (k % 2), 200)
    for (const e of emitted) {
      expect(e.rate).toBeGreaterThanOrEqual(0.9)
      expect(e.rate).toBeLessThanOrEqual(1.12)
      expect(e.volume).toBeGreaterThanOrEqual(0.7)
      expect(e.volume).toBeLessThanOrEqual(0.9)
    }
    expect(new Set(emitted.map((e) => e.rate.toFixed(3))).size).toBeGreaterThan(10)
  })

  it('zero or negative counts make no sound', () => {
    playBusRampageHits(0, STEP)
    playBusRampageHits(-2, 500)
    expect(emitted).toHaveLength(0)
  })
})

describe('busRampageAudio — engine loop render', () => {
  it('renders a 1 s mono loop at -18 dBFS RMS, no DC, seamless at the wrap', () => {
    const loop = renderBusEngineLoop()
    expect(loop).toHaveLength(BUS_ENGINE_SAMPLE_RATE)
    let sum = 0, mean = 0, peak = 0, maxStep = 0
    for (let i = 0; i < loop.length; i += 1) {
      sum += loop[i] * loop[i]; mean += loop[i]; peak = Math.max(peak, Math.abs(loop[i]))
      if (i > 0) maxStep = Math.max(maxStep, Math.abs(loop[i] - loop[i - 1]))
    }
    expect(20 * Math.log10(Math.sqrt(sum / loop.length))).toBeCloseTo(-18, 1)
    expect(Math.abs(mean / loop.length)).toBeLessThan(1e-6)
    expect(peak).toBeLessThan(1)
    // the wrap step is no larger than the loop's own biggest step (a sawtooth reset), i.e. no extra click
    expect(Math.abs(loop[0] - loop[loop.length - 1])).toBeLessThanOrEqual(maxStep)
  })
})
