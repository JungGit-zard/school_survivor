// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  _resetMarketAmbienceCacheForTests,
  createAmbienceLayerJob,
  loadMarketAmbienceLayers,
  MARKET_AMBIENCE_DUCK_LEVEL,
  MARKET_AMBIENCE_FADE_IN_SEC,
  MARKET_AMBIENCE_GAIN,
  MARKET_AMBIENCE_LAYERS,
  MARKET_AMBIENCE_STOP_FADE_SEC,
  marketAmbienceLevelForPhase,
  renderMarketAmbienceLayers,
  startMarketAmbience,
} from './marketAmbience.js'
import { _resetAudioSettingsForTests, setSfxVolume } from './audioSettings.js'

// 합성은 한 번만 해 두고 여러 검사에서 같이 쓴다(약 0.3초).
let rendered = null
const layers = () => (rendered ??= renderMarketAmbienceLayers())

function rmsDb([L, R]) {
  let sum = 0
  for (let i = 0; i < L.length; i += 1) sum += L[i] * L[i] + R[i] * R[i]
  return 10 * Math.log10(sum / (2 * L.length))
}

describe('market ambience synthesis (지글지글 + 웅성, 파일 0바이트)', () => {
  it('makes two stereo loops of co-prime length (11 s murmur, 7 s sizzle) at the target loudness', () => {
    const [murmur, sizzle] = layers()
    expect(MARKET_AMBIENCE_LAYERS.map((layer) => layer.id)).toEqual(['murmur', 'sizzle'])
    expect(murmur).toMatchObject({ id: 'murmur', sampleRate: 12000, frames: 11 * 12000 })
    expect(sizzle).toMatchObject({ id: 'sizzle', sampleRate: 22050, frames: 7 * 22050 })
    for (const layer of [murmur, sizzle]) {
      const target = MARKET_AMBIENCE_LAYERS.find((entry) => entry.id === layer.id).targetRmsDb
      expect(rmsDb(layer.channels)).toBeCloseTo(target, 0)
      for (const channel of layer.channels) {
        expect(channel).toHaveLength(layer.frames)
        expect(channel.every((value) => Number.isFinite(value) && Math.abs(value) <= 1)).toBe(true)
      }
      // 두 채널이 똑같지 않다(좌우로 퍼진 소리).
      expect(layer.channels[0].some((value, i) => value !== layer.channels[1][i])).toBe(true)
    }
  })

  it('has no seam: the step from the last sample back to the first is no bigger than steps inside the loop', () => {
    for (const layer of layers()) {
      for (const channel of layer.channels) {
        let maxStep = 0
        for (let i = 1; i < channel.length; i += 1) maxStep = Math.max(maxStep, Math.abs(channel[i] - channel[i - 1]))
        expect(Math.abs(channel[0] - channel[channel.length - 1])).toBeLessThanOrEqual(maxStep)
      }
    }
  })

  it('never goes quiet for long inside the loop (no audible hole)', () => {
    for (const layer of layers()) {
      const [L, R] = layer.channels
      const window = Math.round(layer.sampleRate * 0.25)
      let quietest = Infinity
      for (let start = 0; start + window <= L.length; start += window) {
        let sum = 0
        for (let i = start; i < start + window; i += 1) sum += L[i] * L[i] + R[i] * R[i]
        quietest = Math.min(quietest, 10 * Math.log10(sum / (2 * window) + 1e-12))
      }
      const target = MARKET_AMBIENCE_LAYERS.find((entry) => entry.id === layer.id).targetRmsDb
      expect(quietest).toBeGreaterThan(target - 15)
    }
  })

  it('is deterministic (fixed seeds) and the sliced job gives the same samples as one pass', () => {
    const layer = MARKET_AMBIENCE_LAYERS[1]
    const sliced = createAmbienceLayerJob(layer)
    let steps = 0
    while (!sliced.step(512)) steps += 1
    expect(steps).toBeGreaterThan(100)
    const whole = layers()[1]
    expect(sliced.result().channels[0]).toEqual(whole.channels[0])
    expect(sliced.result().channels[1]).toEqual(whole.channels[1])
  })
})

describe('loadMarketAmbienceLayers (잘라서 합성, 캐시)', () => {
  afterEach(() => _resetMarketAmbienceCacheForTests())

  it('works in small slices handed to the scheduler, then caches the result', async () => {
    const queue = []
    const schedule = (fn) => queue.push(fn)
    const promise = loadMarketAmbienceLayers({ schedule, budgetMs: 1 })
    expect(loadMarketAmbienceLayers({ schedule })).toBe(promise)
    let slices = 0
    while (queue.length) { queue.shift()(); slices += 1 }
    const result = await promise
    expect(slices).toBeGreaterThan(5)
    expect(result.map((layer) => layer.id)).toEqual(['murmur', 'sizzle'])
    const again = await loadMarketAmbienceLayers({ schedule: () => { throw new Error('must not re-render') } })
    expect(again).toBe(result)
  })
})

// ── 재생기 ──
function makeParam(initial = 0) {
  const param = {
    value: initial,
    cancelScheduledValues: vi.fn(),
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn((value) => { param.value = value }),
  }
  return param
}

function makeContext() {
  const created = { gains: [], sources: [], buffers: [] }
  const context = {
    currentTime: 0,
    destination: { id: 'destination' },
    created,
    createGain() {
      const node = { gain: makeParam(1), connect: vi.fn(), disconnect: vi.fn() }
      created.gains.push(node)
      return node
    },
    createBuffer(channels, length, sampleRate) {
      const buffer = { numberOfChannels: channels, length, sampleRate, copyToChannel: vi.fn() }
      created.buffers.push(buffer)
      return buffer
    },
    createBufferSource() {
      const node = { buffer: null, loop: false, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() }
      created.sources.push(node)
      return node
    },
  }
  return context
}

const tinyLayers = () => Promise.resolve([
  { id: 'murmur', sampleRate: 12000, frames: 8, channels: [new Float32Array(8), new Float32Array(8)] },
  { id: 'sizzle', sampleRate: 22050, frames: 8, channels: [new Float32Array(8), new Float32Array(8)] },
])
const flush = async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve() }
const lastRamp = (gainNode) => gainNode.gain.linearRampToValueAtTime.mock.calls.at(-1)

function setVisibility(value) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('startMarketAmbience', () => {
  let timers
  const setTimer = (fn, ms) => timers.push({ fn, ms })
  beforeEach(() => {
    timers = []
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
  })
  afterEach(() => _resetAudioSettingsForTests())

  it('maps game phases to levels: play 1, pause/level-up/shop card ducked (not stopped), game over and clear 0', () => {
    expect(marketAmbienceLevelForPhase('playing')).toBe(1)
    expect(marketAmbienceLevelForPhase('warning')).toBe(1)
    expect(marketAmbienceLevelForPhase('paused')).toBe(MARKET_AMBIENCE_DUCK_LEVEL)
    expect(marketAmbienceLevelForPhase('levelup')).toBe(MARKET_AMBIENCE_DUCK_LEVEL)
    expect(MARKET_AMBIENCE_DUCK_LEVEL).toBeGreaterThan(0)
    expect(marketAmbienceLevelForPhase('gameover')).toBe(0)
    expect(marketAmbienceLevelForPhase('cleared')).toBe(0)
  })

  it('starts two looping buffer sources and fades in from silence', async () => {
    const context = makeContext()
    const handle = startMarketAmbience({ getContext: () => context, load: tinyLayers, setTimer })
    const master = context.created.gains[0]
    expect(master.gain.value).toBe(0)
    expect(master.connect).toHaveBeenCalledWith(context.destination)
    await flush()
    expect(context.created.sources).toHaveLength(2)
    for (const source of context.created.sources) {
      expect(source.loop).toBe(true)
      expect(source.start).toHaveBeenCalledTimes(1)
      expect(source.connect).toHaveBeenCalledWith(master)
    }
    expect(context.created.buffers.map((buffer) => buffer.sampleRate)).toEqual([12000, 22050])
    expect(lastRamp(master)).toEqual([MARKET_AMBIENCE_GAIN, MARKET_AMBIENCE_FADE_IN_SEC])
    expect(handle.isSounding()).toBe(true)
    handle.stop()
  })

  it('ducks on pause, follows the sfx volume slider, and goes silent while the tab is hidden', async () => {
    const context = makeContext()
    const handle = startMarketAmbience({ getContext: () => context, load: tinyLayers, setTimer })
    await flush()
    const master = context.created.gains[0]
    handle.setLevel(MARKET_AMBIENCE_DUCK_LEVEL)
    expect(lastRamp(master)[0]).toBeCloseTo(MARKET_AMBIENCE_GAIN * MARKET_AMBIENCE_DUCK_LEVEL)
    handle.setLevel(1)
    setSfxVolume(50)
    expect(lastRamp(master)[0]).toBeCloseTo(MARKET_AMBIENCE_GAIN * 0.5)
    setVisibility('hidden')
    expect(lastRamp(master)[0]).toBe(0)
    setVisibility('visible')
    expect(lastRamp(master)[0]).toBeCloseTo(MARKET_AMBIENCE_GAIN * 0.5)
    // 소스는 그동안 한 번도 멈추지 않았다(낮추기만 함).
    for (const source of context.created.sources) expect(source.stop).not.toHaveBeenCalled()
    handle.stop()
  })

  it('stop fades out, then stops and disconnects everything; later volume changes do nothing', async () => {
    const context = makeContext()
    const handle = startMarketAmbience({ getContext: () => context, load: tinyLayers, setTimer })
    await flush()
    const master = context.created.gains[0]
    handle.stop()
    expect(lastRamp(master)).toEqual([0, MARKET_AMBIENCE_STOP_FADE_SEC])
    for (const source of context.created.sources) expect(source.stop).not.toHaveBeenCalled()
    expect(timers).toHaveLength(1)
    expect(timers[0].ms).toBeGreaterThanOrEqual(MARKET_AMBIENCE_STOP_FADE_SEC * 1000)
    timers[0].fn()
    for (const source of context.created.sources) {
      expect(source.stop).toHaveBeenCalled()
      expect(source.disconnect).toHaveBeenCalled()
    }
    expect(master.disconnect).toHaveBeenCalled()
    const calls = master.gain.linearRampToValueAtTime.mock.calls.length
    setSfxVolume(30)
    setVisibility('hidden')
    setVisibility('visible')
    expect(master.gain.linearRampToValueAtTime.mock.calls.length).toBe(calls)
    expect(handle.isSounding()).toBe(false)
  })

  it('leaving before the synthesis finishes never starts a source', async () => {
    const context = makeContext()
    let resolveLoad
    const load = () => new Promise((resolve) => { resolveLoad = resolve })
    const handle = startMarketAmbience({ getContext: () => context, load, setTimer })
    await flush()
    handle.stop()
    resolveLoad((await tinyLayers()))
    await flush()
    expect(context.created.sources).toHaveLength(0)
  })

  it('does nothing without an audio context', () => {
    const handle = startMarketAmbience({ getContext: () => null, load: tinyLayers, setTimer })
    expect(() => { handle.setLevel(0.4); handle.stop() }).not.toThrow()
    expect(handle.isSounding()).toBe(false)
  })
})
