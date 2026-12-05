// Stage 8 「새싹 상점가」 시장 환경음 (2026-12-05 soundmini, 기획 Planner/stage8_market_street_plan_20261205.md §10
// "시장 환경음(지글지글·호객 소리 웅성)").
//
// 파일을 내려받지 않는다(추가 용량 0바이트). 스테이지 8에 들어올 때 이 모듈이 두 겹의 짧은 루프를 직접 합성한다.
//   · murmur (11초, 12kHz 스테레오): 멀리서 웅성대는 장꾼들. 가짜 말소리(뜻 없는 모음 음절) 7명 + 낮은 군중 잡음.
//       톱니 성대음 → 모음 포먼트 두 개(대역통과) → 음절마다 피치·모음·길이를 바꾸고 구절 끝으로 갈수록 피치가 내려간다.
//       실제 사람 목소리 녹음·흉내 없음, 알아들을 수 있는 말 없음(gibberish pseudo-voice).
//   · sizzle (7초, 22.05kHz 스테레오): 철판 두 개의 지글지글. 고역 쉿 소리 + 기름 튀는 딱딱 소리(감쇠 공명 팝),
//       가끔 한 번씩 확 끓어오르는 치익.
// 두 루프 길이가 서로소(11초·7초)라 겹친 모양은 77초마다 한 번 반복된다 — 짧은 루프인데도 되풀이가 잘 안 들린다.
//
// 이음매: 루프 길이보다 0.5초 더 만든 뒤, 넘친 꼬리를 첫머리 0.5초에 등전력 교차 페이드로 접는다. 마지막 샘플 다음이
// 꼬리의 바로 다음 샘플(= 새 첫 샘플)이라 루프 지점에 틈·딸깍이 없다. AudioBufferSourceNode loop라 MP3 앞뒤 무음(인코더 지연)
// 같은 문제도 없다.
//
// 버벅임 방지(Terry 11-19 "게임은 절대 버벅이면 안 된다"): 합성은 한 번에 몇 ms씩 잘라 타이머로 나눠 돌린다. 한 번 만든
// 소리는 모듈에 남겨 두고 다시 쓰므로(재도전·재입장) 판마다 다시 만들지 않는다.
//
// 재생 규칙:
//   · BGM과 별개다. BGM(streamingBgm)은 이 모듈이 절대 건드리지 않는다 — BGM never stops.
//   · 효과음 볼륨 슬라이더를 따른다(대화 음성처럼 AudioContext.destination에 직접 연결하고 sfx 배율을 곱한다).
//   · 플레이 중 1, 일시정지·레벨업·상점 카드·대화 동안 0.4로 낮춤(멈추지 않음), 게임오버·클리어에서 0으로 페이드,
//     탭이 숨겨지면 0, 스테이지를 떠나면 0.6초 페이드 후 정지. 모든 변화는 램프라 '툭' 끊기는 소리가 없다.
//   · 오디오 오류는 게임으로 던지지 않는다.
import { getSharedAudioContext } from './sharedAudioContext.js'
import { getSfxVolumeScale, onAudioVolumesChange } from './audioSettings.js'

export const MARKET_AMBIENCE_STAGE_ID = 'stage8'
// 최종 게인(효과음 배율 1일 때). 정규화된 웅성 루프(RMS -22dBFS)가 약 -32dBFS로 깔린다 — BGM(원소 볼륨 0.5, 약 -22 LUFS)보다
// 10dB쯤 아래라 곡과 효과음을 덮지 않는다.
export const MARKET_AMBIENCE_GAIN = 0.32
export const MARKET_AMBIENCE_DUCK_LEVEL = 0.4
export const MARKET_AMBIENCE_FADE_IN_SEC = 1.5
export const MARKET_AMBIENCE_LEVEL_RAMP_SEC = 0.35
export const MARKET_AMBIENCE_STOP_FADE_SEC = 0.6
export const MARKET_AMBIENCE_CROSSFADE_SEC = 0.5

export const MARKET_AMBIENCE_LAYERS = Object.freeze([
  Object.freeze({ id: 'murmur', sampleRate: 12000, seconds: 11, seed: 0x8a11c3, targetRmsDb: -22 }),
  Object.freeze({ id: 'sizzle', sampleRate: 22050, seconds: 7, seed: 0x51227e, targetRmsDb: -28 }),
])

const PI2 = Math.PI * 2

function mulberry32(seed) {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function panGains(pan) {
  const a = (pan + 1) * Math.PI / 4
  return [Math.cos(a), Math.sin(a)]
}

function onePole(freq, sampleRate) {
  return 1 - Math.exp(-PI2 * freq / sampleRate)
}

// RBJ 대역통과(봉우리 0dB).
function bandpass(sampleRate) {
  let b0 = 0, b2 = 0, a1 = 0, a2 = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0
  return {
    set(freq, q) {
      const w = PI2 * Math.min(freq, sampleRate * 0.45) / sampleRate
      const alpha = Math.sin(w) / (2 * q)
      const a0 = 1 + alpha
      b0 = alpha / a0; b2 = -alpha / a0; a1 = -2 * Math.cos(w) / a0; a2 = (1 - alpha) / a0
    },
    run(x) {
      const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2
      x2 = x1; x1 = x; y2 = y1; y1 = y
      return y
    },
  }
}

// ── 웅성(가짜 말소리) ─────────────────────────────────────────────────────────
// 모음 포먼트 [F1, F2] Hz. 아·에·이·오·우·어·으 근처 — 알아들을 말을 만들지 않고 모음 색만 바꾼다.
const VOWELS = [[750, 1250], [480, 1850], [300, 2250], [480, 880], [330, 780], [600, 1050], [380, 1450]]

function makeVoice(rng, sampleRate, { pan, gain, f0 }) {
  const f1 = bandpass(sampleRate)
  const f2 = bandpass(sampleRate)
  const tilt = onePole(800, sampleRate)
  const [gl, gr] = panGains(pan)
  let phase = rng(), lp = 0
  let talking = false
  let left = Math.floor(rng() * 1.6 * sampleRate) // 처음 말 꺼내는 때를 사람마다 다르게
  let pos = 0, length = 1, fStart = f0, fEnd = f0
  let phraseSyllables = 0, phraseIndex = 0

  function nextSyllable() {
    if (phraseIndex >= phraseSyllables) {
      talking = false
      left = Math.floor((0.3 + rng() * 1.3) * sampleRate)
      return
    }
    talking = true
    pos = 0
    length = Math.floor((0.1 + rng() * 0.16) * sampleRate)
    const [v1, v2] = VOWELS[Math.floor(rng() * VOWELS.length)]
    const shift = 0.92 + rng() * 0.16
    f1.set(v1 * shift, 5)
    f2.set(v2 * shift, 7)
    const progress = phraseIndex / Math.max(1, phraseSyllables - 1)
    const stress = rng() < 0.18 ? 1.18 : 1
    fStart = f0 * (1.12 - 0.25 * progress) * stress * (0.95 + rng() * 0.1)
    fEnd = fStart * (0.9 + rng() * 0.15)
    phraseIndex += 1
  }

  return {
    gl,
    gr,
    tick() {
      if (!talking) {
        left -= 1
        if (left <= 0) {
          phraseSyllables = 3 + Math.floor(rng() * 9)
          phraseIndex = 0
          nextSyllable()
        }
        return 0
      }
      const p = pos / length
      const env = 0.5 - 0.5 * Math.cos(PI2 * p)
      phase += (fStart + (fEnd - fStart) * p) / sampleRate
      if (phase >= 1) phase -= 1
      lp += tilt * ((2 * phase - 1) - lp)
      const breath = (rng() * 2 - 1) * 0.15
      const s = f1.run(lp) + 0.5 * f2.run(lp + breath)
      pos += 1
      if (pos >= length) nextSyllable()
      return s * env * gain
    },
  }
}

// 멀리 깔린 군중 잡음: 중역 대역 잡음, 크기가 천천히 출렁인다.
function makeCrowdBed(rng, sampleRate, { gain }) {
  const band = bandpass(sampleRate)
  band.set(550, 0.8)
  let level = 0.7, target = 0.7, count = 0
  const smooth = onePole(3, sampleRate)
  return {
    gl: Math.SQRT1_2,
    gr: Math.SQRT1_2,
    tick() {
      count -= 1
      if (count <= 0) { target = 0.4 + rng() * 0.6; count = Math.floor((0.3 + rng() * 0.6) * sampleRate) }
      level += smooth * (target - level)
      return band.run(rng() * 2 - 1) * level * gain
    },
  }
}

function murmurSources(rng, sampleRate) {
  const people = [
    { f0: 112, pan: -0.8, gain: 0.8 }, { f0: 128, pan: -0.5, gain: 1 }, { f0: 145, pan: -0.2, gain: 0.7 },
    { f0: 196, pan: 0.15, gain: 0.9 }, { f0: 215, pan: 0.4, gain: 0.75 }, { f0: 232, pan: 0.7, gain: 0.6 },
    { f0: 170, pan: 0, gain: 0.5 },
  ]
  return [...people.map((p) => makeVoice(rng, sampleRate, p)), makeCrowdBed(rng, sampleRate, { gain: 0.5 })]
}

// ── 지글지글(철판) ────────────────────────────────────────────────────────────
function makeGriddle(rng, sampleRate, { pan, gain }) {
  const [gl, gr] = panGains(pan)
  const hpCoef = onePole(2200, sampleRate)
  const lpCoef = onePole(7000, sampleRate)
  const smooth = onePole(1.5, sampleRate)
  let hpState = 0, lp = 0, level = 0.7, target = 0.7, count = 0, burst = 0
  const pops = []

  function addPop(scale) {
    if (pops.length >= 48) return
    const w = PI2 * (2000 + rng() * 4500) / sampleRate
    const tau = (0.0006 + rng() * 0.003) * sampleRate
    pops.push({ re: (0.15 + 0.85 * rng() ** 3) * scale, im: 0, c: Math.cos(w), s: Math.sin(w), d: Math.exp(-1 / tau) })
  }

  return {
    gl,
    gr,
    tick() {
      const white = rng() * 2 - 1
      hpState += hpCoef * (white - hpState)
      lp += lpCoef * ((white - hpState) - lp)
      count -= 1
      if (count <= 0) { target = 0.45 + rng() * 0.55; count = Math.floor((0.15 + rng() * 0.5) * sampleRate) }
      level += smooth * (target - level)
      // 평소 초당 ~38번 딱딱, 가끔(초당 0.7번) 0.12초 동안 확 끓어오른다.
      if (rng() < 0.7 / sampleRate) burst = 1
      if (rng() < (38 + burst * 260) / sampleRate) addPop(1)
      let pop = 0
      for (let k = pops.length - 1; k >= 0; k -= 1) {
        const p = pops[k]
        const re = (p.re * p.c - p.im * p.s) * p.d
        const im = (p.re * p.s + p.im * p.c) * p.d
        p.re = re; p.im = im
        pop += im
        if (Math.abs(re) + Math.abs(im) < 1e-4) pops.splice(k, 1)
      }
      const hiss = lp * level * (0.55 + 0.45 * burst) * 0.6
      if (burst > 0) burst = Math.max(0, burst - 1 / (0.12 * sampleRate))
      return (hiss + pop) * gain
    },
  }
}

function sizzleSources(rng, sampleRate) {
  return [makeGriddle(rng, sampleRate, { pan: -0.45, gain: 1 }), makeGriddle(rng, sampleRate, { pan: 0.5, gain: 0.6 })]
}

// ── 한 겹 합성 작업(잘라서 돌릴 수 있다) ───────────────────────────────────────
// step(maxFrames)가 true를 돌려주면 끝. result()는 { id, sampleRate, frames, channels: [L, R] }.
export function createAmbienceLayerJob(layer) {
  const { id, sampleRate, seconds, seed, targetRmsDb } = layer
  const rng = mulberry32(seed)
  const loopFrames = Math.round(seconds * sampleRate)
  const fadeFrames = Math.round(MARKET_AMBIENCE_CROSSFADE_SEC * sampleRate)
  const total = loopFrames + fadeFrames
  const L = new Float32Array(total)
  const R = new Float32Array(total)
  const sources = id === 'murmur' ? murmurSources(rng, sampleRate) : sizzleSources(rng, sampleRate)
  // 웅성은 멀리서 들리게 저역통과 두 번(2.6kHz).
  const distance = id === 'murmur' ? onePole(2600, sampleRate) : 0
  let dl1 = 0, dl2 = 0, dr1 = 0, dr2 = 0
  let cursor = 0
  let finished = false
  let output = null

  function finish() {
    // 꼬리 접기(등전력 교차 페이드) → 루프 길이로 자른다.
    const outL = L.subarray(0, loopFrames)
    const outR = R.subarray(0, loopFrames)
    for (let i = 0; i < fadeFrames; i += 1) {
      const theta = (Math.PI / 2) * (i / fadeFrames)
      const a = Math.sin(theta), b = Math.cos(theta)
      outL[i] = L[i] * a + L[loopFrames + i] * b
      outR[i] = R[i] * a + R[loopFrames + i] * b
    }
    let sum = 0
    for (let i = 0; i < loopFrames; i += 1) sum += outL[i] * outL[i] + outR[i] * outR[i]
    const rms = Math.sqrt(sum / (2 * loopFrames)) || 1
    const gain = Math.pow(10, targetRmsDb / 20) / rms
    const left = new Float32Array(loopFrames)
    const right = new Float32Array(loopFrames)
    for (let i = 0; i < loopFrames; i += 1) {
      left[i] = Math.max(-1, Math.min(1, outL[i] * gain))
      right[i] = Math.max(-1, Math.min(1, outR[i] * gain))
    }
    output = Object.freeze({ id, sampleRate, frames: loopFrames, channels: [left, right] })
    finished = true
  }

  return {
    step(maxFrames = 4096) {
      if (finished) return true
      const end = Math.min(total, cursor + maxFrames)
      for (let i = cursor; i < end; i += 1) {
        let l = 0, r = 0
        for (const source of sources) {
          const v = source.tick()
          l += v * source.gl
          r += v * source.gr
        }
        if (distance) {
          dl1 += distance * (l - dl1); dl2 += distance * (dl1 - dl2)
          dr1 += distance * (r - dr1); dr2 += distance * (dr1 - dr2)
          l = dl2; r = dr2
        }
        L[i] = l
        R[i] = r
      }
      cursor = end
      if (cursor >= total) finish()
      return finished
    },
    result() {
      return output
    },
  }
}

// 동기 합성(테스트·미리듣기 파일용).
export function renderMarketAmbienceLayers() {
  return MARKET_AMBIENCE_LAYERS.map((layer) => {
    const job = createAmbienceLayerJob(layer)
    while (!job.step(1 << 16)) { /* 끝까지 */ }
    return job.result()
  })
}

// ── 잘라서 합성하기(모듈 캐시) ────────────────────────────────────────────────
let cachedLayers = null
let pendingRender = null

const nowMs = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now())
const defaultSchedule = (fn) => setTimeout(fn, 16)
// 한 번에 이만큼만 일하고 다음 프레임에 양보한다.
const SLICE_BUDGET_MS = 4

export function loadMarketAmbienceLayers({ schedule = defaultSchedule, budgetMs = SLICE_BUDGET_MS } = {}) {
  if (cachedLayers) return Promise.resolve(cachedLayers)
  if (pendingRender) return pendingRender
  pendingRender = new Promise((resolve, reject) => {
    const jobs = MARKET_AMBIENCE_LAYERS.map((layer) => createAmbienceLayerJob(layer))
    let index = 0
    const slice = () => {
      try {
        const started = nowMs()
        while (index < jobs.length && nowMs() - started < budgetMs) {
          if (jobs[index].step(512)) index += 1
        }
        if (index < jobs.length) { schedule(slice); return }
        cachedLayers = Object.freeze(jobs.map((job) => job.result()))
        pendingRender = null
        resolve(cachedLayers)
      } catch (error) {
        pendingRender = null
        reject(error)
      }
    }
    schedule(slice)
  })
  return pendingRender
}

export function _resetMarketAmbienceCacheForTests() {
  cachedLayers = null
  pendingRender = null
}

// ── 재생기 ───────────────────────────────────────────────────────────────────
export function marketAmbienceLevelForPhase(phase) {
  if (phase === 'gameover' || phase === 'cleared') return 0
  if (phase === 'paused' || phase === 'levelup') return MARKET_AMBIENCE_DUCK_LEVEL
  return 1
}

function isHidden() {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden'
}

const NOOP_HANDLE = Object.freeze({ setLevel() {}, stop() {}, isSounding: () => false })

// 시장 환경음 한 벌을 시작한다. 반환값: { setLevel(level), stop(), isSounding() }.
export function startMarketAmbience({
  getContext = getSharedAudioContext,
  load = loadMarketAmbienceLayers,
  setTimer = (fn, ms) => setTimeout(fn, ms),
} = {}) {
  let context = null
  try { context = getContext() } catch { context = null }
  if (!context) return NOOP_HANDLE

  let master
  try {
    master = context.createGain()
    master.gain.value = 0
    master.connect(context.destination)
  } catch {
    return NOOP_HANDLE
  }

  let level = 1
  let sources = []
  let stopped = false
  let started = false

  const targetGain = () => (isHidden() ? 0 : MARKET_AMBIENCE_GAIN * level * getSfxVolumeScale())

  function rampTo(value, seconds) {
    try {
      const now = context.currentTime
      const param = master.gain
      param.cancelScheduledValues(now)
      param.setValueAtTime(param.value, now)
      param.linearRampToValueAtTime(value, now + Math.max(0.01, seconds))
    } catch { /* 오디오는 게임을 깨지 않는다 */ }
  }

  const apply = (seconds = MARKET_AMBIENCE_LEVEL_RAMP_SEC) => { if (started && !stopped) rampTo(targetGain(), seconds) }
  const onVisibility = () => apply(0.2)
  const unsubscribeVolume = onAudioVolumesChange(() => apply(0.15))
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)

  function detachListeners() {
    unsubscribeVolume()
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
  }

  Promise.resolve()
    .then(() => load())
    .then((layers) => {
      if (stopped) return
      for (const layer of layers) {
        const buffer = context.createBuffer(2, layer.frames, layer.sampleRate)
        buffer.copyToChannel(layer.channels[0], 0)
        buffer.copyToChannel(layer.channels[1], 1)
        const source = context.createBufferSource()
        source.buffer = buffer
        source.loop = true
        source.connect(master)
        source.start()
        sources.push(source)
      }
      started = true
      rampTo(targetGain(), MARKET_AMBIENCE_FADE_IN_SEC)
    })
    .catch(() => { /* 환경음이 없어도 게임은 계속된다 */ })

  return {
    setLevel(next) {
      const value = Number(next)
      level = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1
      apply()
    },
    stop() {
      if (stopped) return
      stopped = true
      detachListeners()
      rampTo(0, MARKET_AMBIENCE_STOP_FADE_SEC)
      const ending = sources
      sources = []
      setTimer(() => {
        for (const source of ending) {
          try { source.stop() } catch { /* 이미 멈춤 */ }
          try { source.disconnect() } catch { /* ignore */ }
        }
        try { master.disconnect() } catch { /* ignore */ }
      }, MARKET_AMBIENCE_STOP_FADE_SEC * 1000 + 50)
    },
    isSounding: () => started && !stopped,
  }
}
