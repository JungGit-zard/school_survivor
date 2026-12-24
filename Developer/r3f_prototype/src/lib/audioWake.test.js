// @vitest-environment jsdom
// 2026-12-23 soundmini: a call, an alarm or a lost audio device stops the sound engine from outside. Howler never
// resumed it (its own state still said 'running' and its unlock listeners are gone after the first tap), so effects
// stayed silent whatever the player tapped. Real Howler on a fake phone engine.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFakeAudio, setVisibility } from './fakeStreamingAudio.testUtil.js'

const MUSIC_URL = 'https://music.escapezombie.com/zombie_3rd.mp3'
const COMBAT = ['pencilHit', 'rulerHit', 'boxCutterHit', 'bellHit', 'flaskHit', 'onigiriHit', 'missileHit', 'compassHit']

let heldBy = null // who holds the phone's sound: 'webkit' keeps resume() pending, 'chrome' (136+) rejects it
let audible = 0 // sources started on a running clock

const param = () => ({ value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} })
const node = () => ({ connect() {}, disconnect() {}, gain: param(), playbackRate: param() })

class FakeContext extends EventTarget {
  state = 'suspended'
  sampleRate = 48000 // phones: Howler closes its first context and opens a second one
  currentTime = 0
  destination = {}
  pending = []
  go(state) {
    if (this.state === state || this.state === 'closed') return
    this.state = state
    if (state === 'running') for (const done of this.pending.splice(0)) done()
    this.dispatchEvent(new Event('statechange'))
  }
  resume() {
    if (!heldBy) { this.go('running'); return Promise.resolve() }
    if (heldBy === 'chrome') return Promise.reject(new Error('Cannot resume an interrupted AudioContext.'))
    return new Promise((done) => { this.pending.push(done) })
  }
  close() { this.state = 'closed'; return Promise.resolve() }
  createGain() { return node() }
  createBuffer() { return {} }
  decodeAudioData(bytes) { return Promise.resolve({ duration: 0.2, bytes }) }
  createBufferSource() {
    return Object.assign(node(), {
      start() {
        if (this.buffer?.duration && Howler.ctx.state === 'running') audible += 1
        setTimeout(() => this.onended?.(), 0)
      },
    })
  }
}
class FakeXhr {
  open() {}
  send() { setTimeout(() => { this.status = 200; this.response = new ArrayBuffer(8); this.onload() }, 0) }
}

let fake, Howler, sfx, bgm, shared
const settle = (ms = 400) => vi.advanceTimersByTimeAsync(ms)
const send = (type) => document.body.dispatchEvent(new Event(type, { bubbles: true }))
const tap = () => ['pointerdown', 'touchstart', 'pointerup', 'touchend', 'click'].forEach(send)
const heard = (id) => { const before = audible; sfx.playSfx(id, 0.5); return audible > before }
const callStarts = (engine) => { heldBy = engine; Howler.ctx.go('interrupted') }
const callEnds = (state) => { heldBy = null; Howler.ctx.go(state) }

beforeAll(async () => {
  vi.useFakeTimers()
  fake = installFakeAudio()
  Audio.prototype.canPlayType = () => 'probably'
  vi.stubGlobal('AudioContext', FakeContext)
  vi.stubGlobal('XMLHttpRequest', FakeXhr)
  ;({ Howler } = await import('howler'))
  shared = await import('./sharedAudioContext.js')
  sfx = await import('./sfxRegistry.js')
  bgm = await import('./streamingBgm.js')
  // The player's first taps, as in the app: master volume, first UI sound (Howler builds its real context), unlock.
  sfx.applySfxMasterVolume()
  sfx.playSfx('gagBlinkPop', 0.4, { ui: true })
  tap(); await settle(); tap(); await settle()
  sfx.preloadSfx([...COMBAT, 'sharkHit', 'eraserHit'])
  await settle()
  return () => { vi.useRealTimers(); vi.unstubAllGlobals() }
})
beforeEach(async () => {
  heldBy = null
  setVisibility('visible')
  Howler.ctx.go('running')
  await settle(5000)
  expect(heard('eraserHit')).toBe(true)
  await settle()
})
afterEach(() => bgm._resetStreamingBgmForTests())

describe('the phone stopped the sound engine', () => {
  it.each(['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'])('%s wakes the effects', async (type) => {
    Howler.ctx.go('suspended')
    expect(heard('pencilHit')).toBe(false)
    send(type)
    expect(Howler.ctx.state).toBe('running')
    await settle()
    expect(heard('rulerHit')).toBe(true)
  })

  it('a tap wakes them after a call that ended without giving the sound back (iPhone)', async () => {
    callStarts('webkit')
    tap()
    expect(Howler.ctx.state).toBe('interrupted')
    callEnds('suspended')
    tap()
    await settle()
    expect(Howler.ctx.state).toBe('running')
    expect(heard('pencilHit')).toBe(true)
  })

  it('coming back to the page wakes them without a tap, a hidden page is left alone', async () => {
    setVisibility('hidden')
    Howler.ctx.go('suspended')
    tap()
    await settle(60_000)
    expect(Howler.ctx.state).toBe('suspended')
    setVisibility('visible')
    expect(Howler.ctx.state).toBe('running')
  })

  it('they come back by themselves while a finger stays on the joystick (no new tap)', async () => {
    Howler.ctx.go('suspended')
    await settle(shared.AUDIO_WAKE_RETRY_MS)
    expect(Howler.ctx.state).toBe('running')
  })
})

describe('music on the same wake-up', () => {
  it('is never paused, restarted or moved by it', async () => {
    const { audio } = bgm.acquireStreamingBgm(MUSIC_URL)
    audio.currentTime = 42
    callStarts('webkit'); tap(); callEnds('suspended'); tap()
    await settle(5000)
    expect(Howler.ctx.state).toBe('running')
    expect(audio.play).toHaveBeenCalledOnce()
    expect(audio.pause).not.toHaveBeenCalled()
    expect(audio.currentTime).toBe(42)
  })

  it('starts with the finger lifting when the touch itself was refused', async () => {
    fake.setRejectPlay(true) // phones: a finger going down is no permission to play yet, lifting it is
    const { audio } = bgm.acquireStreamingBgm(MUSIC_URL)
    send('pointerdown')
    await settle(0)
    expect(audio.paused).toBe(true)
    fake.setRejectPlay(false)
    send('touchend')
    expect(audio.paused).toBe(false)
  })
})

describe('a call holds the sound', () => {
  it.each(['webkit', 'chrome'])('effects asked during a call are dropped: no late burst, no combat voice lost (%s)', async (engine) => {
    callStarts(engine)
    for (const id of COMBAT) sfx.playSfx(id, 0.5)
    tap()
    await settle(1000)
    const before = audible
    callEnds('running')
    await settle(1000)
    expect(audible).toBe(before)
    expect(heard('sharkHit')).toBe(true)
  })
})
