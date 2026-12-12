// 버스 판 소리 정본 (2026-12-12 soundmini, Terry 「버스기사 아저씨 만들어 로자리를 태우고 필드를 쓸면서 좀비를 마구 치어 죽이는 판」).
// 버스 판(45초) 쪽 코드(HUD·BusRampageScene.jsx)는 소리를 직접 내지 않고 이 다섯 함수만 부른다:
//   prepareBusRampageAudio()               기사 컷(offer)이 열릴 때 — 음원 미리 받기 + 엔진 루프 합성(한 번, 수 ms). 소리는 내지 않는다
//   startBusRampageAudio()                 탑니다 → 문 '딩동-치익 덜컥' + 엔진 시동(0.4초 페이드인) → 0.9초 뒤 경적 '빵빵!' → 1.35초 뒤 기사 「꽉 잡아!」
//   setBusRampageEngine(speed01)           0..1 — 엔진 재생 속도(피치) 0.8~1.5배, 음량 0.75~1.0배. 매 프레임 불러도 된다
//   playBusRampageHits(count, dtMs)        시뮬레이션 스텝마다 한 번: 이 스텝에 친 마릿수, 이 스텝의 길이(ms). 치기 간격은 이 dtMs를 더한
//                                          판 자체 시계로 잰다(페이지가 숨어 프레임이 멈추면 시계도 멈춘다). dtMs가 없으면 벽시계(performance.now)
//   stopBusRampageAudio({ arrived })       엔진 0.6초 페이드 정지. arrived면 문 '딩동-치익 덜컥' → 1.05초 뒤 기사 「종점이다~」
// 다섯 함수 모두 오디오 잠금 해제 전·효과음 음소거 중·두 번 연달아 불러도 안전하고 절대 throw하지 않는다.
// 버스 판은 일반 처치 경로를 타지 않아 좀비 사망 발성이 없다 — 치기 소리 혼자 손맛을 낸다(그래서 음량을 0.7부터 잡았다).
//
// 음원: scripts/generate_sfx.mjs 'events/busRampageHorn'·'events/busDoorChime'·'events/busSquish1~3'·'events/busSquishBig',
//       scripts/generate_voice_sfx.mjs busDriverGo·busDriverEnd(노점 주인과 같은 남자 의사 음성, 실제 인물 녹음·모사 없음).
//       SOUND_MAP에 아직 없는 id는 playSfx가 조용히 건너뛴다 — 레지스트리 배선 전에도 이 모듈은 안전하다.
// 엔진 루프는 파일이 아니다(추가 용량 0바이트): 시장 환경음(marketAmbience.js)처럼 1초짜리 모노 루프를 처음 한 번 직접 합성해
// AudioBufferSourceNode loop로 돌린다. 음색은 스7 노란 버스 통과음(stage7BusPass)과 같은 재료 — 62Hz 톱니 + 31Hz 사각,
// 31Hz 실린더 '부르르' AM, 124Hz 그르렁(250~900Hz), 낮은 노면 소음. 62·31Hz가 1초에 정수 번 돌아 루프 끝과 처음이 같은 위상이고,
// 비주기인 노면 소음만 루프 뒤 80ms 꼬리를 첫머리에 교차 페이드로 접는다(틈·딸깍 없음). 효과음 볼륨 슬라이더를 따르고(0이면 무음),
// 탭이 숨겨지면 0. BGM(streamingBgm)은 이 모듈이 절대 건드리지 않는다 — BGM never stops.
//
// 치기 소리 겹침 규칙(평균 45초 150~200마리, 한 프레임 ~10마리 몰림):
//   1) 125ms에 한 번만 낸다 = 초당 최대 8번, 한 프레임 최대 1번. 막힌 동안 친 수는 모아 다음 소리 하나에 합친다.
//   2) 1~2마리 = 낱개 셋 중 하나(직전 것은 빼고 무작위), 3마리 이상 = 큰 것 '우당탕-휘이웅'(500ms에 한 번까지 — 그 사이엔 낱개를 크게).
//      음량은 마릿수로 조금만 오른다(0.7 → 0.8 → 0.9) — 열 마리가 열 배로 커지지 않는다.
//   3) 피치는 황금비 수열로 0.9~1.12배에 고르게 흩는다.
//   4) 음원이 짧아(낱개 0.12~0.17초, 큰 것 0.41초) 동시에 울리는 치기 소리는 최대 3~4개 — 45초 몰아치기 시뮬레이션 합 피크는
//      클리핑 없이 -6dBFS 안쪽이다. /events/ 경로라 전투 보이스 상한(6)에 안 걸린다.
import { emitSfx } from './sfxEvents.js'
import { preloadSfx } from './sfxRegistry.js'
import { getSharedAudioContext } from './sharedAudioContext.js'
import { getSfxVolumeScale, onAudioVolumesChange } from './audioSettings.js'

export const BUS_RAMPAGE_HORN_SFX = 'busRampageHorn'
export const BUS_DOOR_CHIME_SFX = 'busDoorChime'
export const BUS_DRIVER_GO_SFX = 'busDriverGo'
export const BUS_DRIVER_END_SFX = 'busDriverEnd'
export const BUS_SQUISH_SFX_IDS = Object.freeze(['busSquish1', 'busSquish2', 'busSquish3'])
export const BUS_SQUISH_BIG_SFX = 'busSquishBig'
export const BUS_RAMPAGE_SFX_IDS = Object.freeze([
  BUS_RAMPAGE_HORN_SFX, BUS_DOOR_CHIME_SFX, BUS_DRIVER_GO_SFX, BUS_DRIVER_END_SFX, ...BUS_SQUISH_SFX_IDS, BUS_SQUISH_BIG_SFX,
])

export const BUS_HIT_MIN_INTERVAL_MS = 125 // 초당 최대 8번
export const BUS_HIT_BIG_COUNT = 3
export const BUS_HIT_BIG_MIN_INTERVAL_MS = 500
export const BUS_HIT_RATE_MIN = 0.9
export const BUS_HIT_RATE_SPAN = 0.22
export const BUS_HORN_DELAY_MS = 900 // 문 '딩동-치익'(1.02초)이 거의 끝난 뒤
export const BUS_DRIVER_GO_DELAY_MS = 1350 // 경적(0.45초) 바로 뒤
export const BUS_DRIVER_END_DELAY_MS = 1050
const MAX_STEP_MS = 250 // 한 스텝 dtMs 상한 — 멈췄다 돌아온 첫 스텝이 시계를 크게 건너뛰지 않게

export const BUS_ENGINE_SAMPLE_RATE = 22050
export const BUS_ENGINE_LOOP_SEC = 1
// 최종 게인(효과음 배율 1일 때). 루프 RMS -18dBFS × 0.25 → 약 -30dBFS 바닥 — 치기 소리(피크 약 -14dBFS)가 엔진 위로 뚫고 나온다.
// 귀로 들어 보고 0.2~0.35 안에서 고친다.
export const BUS_ENGINE_GAIN = 0.25
export const BUS_ENGINE_RATE_IDLE = 0.8
export const BUS_ENGINE_RATE_FULL = 1.5
export const BUS_ENGINE_FADE_IN_SEC = 0.4
export const BUS_ENGINE_STOP_FADE_SEC = 0.6
const SPEED_GLIDE_SEC = 0.12
const TARGET_RMS_DB = -18
const GOLDEN = 0.6180339887498949
const PI2 = Math.PI * 2

// ── 테스트 주입점 ─────────────────────────────────────────────────────────────
const defaultHooks = () => ({
  now: () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()),
  random: Math.random,
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (id) => clearTimeout(id),
  getContext: getSharedAudioContext,
})
let hooks = defaultHooks()

// ── 엔진 루프 합성(순수 함수) ─────────────────────────────────────────────────
function makeRng(seed) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}

export function renderBusEngineLoop(sampleRate = BUS_ENGINE_SAMPLE_RATE) {
  const loop = Math.round(BUS_ENGINE_LOOP_SEC * sampleRate)
  const warm = Math.round(0.5 * sampleRate)
  const fade = Math.round(0.08 * sampleRate)
  const total = warm + loop + fade
  const rng = makeRng(0xb05e)
  const noiseRng = makeRng(0x0ad5)
  // 실린더마다 조금씩 다른 세기(31개, 1초마다 같은 순서) — 기계처럼 똑같지 않은 '부르릉'.
  const pulseAmp = Array.from({ length: 31 }, () => 0.78 + 0.22 * rng())
  const out = new Float32Array(total)
  const lpA = 1 - Math.exp(-PI2 * 1100 / sampleRate)
  const lpB = 1 - Math.exp(-PI2 * 1650 / sampleRate)
  const bpLo = 1 - Math.exp(-PI2 * 900 / sampleRate)
  const bpHi = Math.exp(-PI2 * 250 / sampleRate)
  const roadLp = 1 - Math.exp(-PI2 * 700 / sampleRate)
  let l1 = 0, l2 = 0, g1 = 0, gh = 0, gPrev = 0, r1 = 0, r2 = 0
  for (let i = 0; i < total; i++) {
    const t = i / sampleRate
    const p62 = (62 * t) % 1
    const p31 = (31 * t) % 1
    const p124 = (124 * t) % 1
    const pulse = pulseAmp[Math.floor(31 * t) % 31]
    const am = 1 - 0.55 * (0.5 + 0.5 * Math.sin(PI2 * 31 * t)) // generate_sfx engineVoice와 같은 AM 모양
    const body = (0.7 * (2 * p62 - 1) + 0.35 * (p31 < 0.5 ? 1 : -1)) * am * pulse
    l1 += lpA * (body - l1)
    l2 += lpB * (l1 - l2)
    const growlIn = (2 * p124 - 1) * (1 - 0.4 * (0.5 + 0.5 * Math.sin(PI2 * 31 * t))) * pulse
    g1 += bpLo * (growlIn - g1)
    gh = bpHi * (gh + g1 - gPrev)
    gPrev = g1
    r1 += roadLp * ((noiseRng() * 2 - 1) - r1)
    r2 += roadLp * (r1 - r2)
    out[i] = l2 + 0.55 * gh + 0.9 * r2
  }
  const res = new Float32Array(loop)
  for (let i = 0; i < loop; i++) res[i] = out[warm + i]
  // 꼬리(루프 바로 뒤)를 첫머리에 선형 교차 페이드로 접는다. 주기 성분은 꼬리와 첫머리가 같은 값이라 그대로다.
  for (let i = 0; i < fade; i++) {
    const b = 1 - i / fade
    res[i] = res[i] * (1 - b) + out[warm + loop + i] * b
  }
  // 직류 제거(시동·정지 램프의 '툭' 방지). 루프 전체에서 같은 값을 빼므로 이음매는 그대로다.
  let mean = 0
  for (let i = 0; i < loop; i++) mean += res[i]
  mean /= loop
  let sum = 0
  for (let i = 0; i < loop; i++) { res[i] -= mean; sum += res[i] * res[i] }
  const gain = Math.pow(10, TARGET_RMS_DB / 20) / (Math.sqrt(sum / loop) || 1)
  for (let i = 0; i < loop; i++) res[i] = Math.max(-1, Math.min(1, res[i] * gain))
  return res
}

let cachedLoop = null
function engineLoopSamples() {
  try { if (!cachedLoop) cachedLoop = renderBusEngineLoop() } catch { cachedLoop = null }
  return cachedLoop
}

export function busEngineRateForSpeed(speed01) {
  return BUS_ENGINE_RATE_IDLE + (BUS_ENGINE_RATE_FULL - BUS_ENGINE_RATE_IDLE) * clamp01(speed01)
}

function clamp01(value) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0
}

function isHidden() {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden'
}

const NOOP_ENGINE = Object.freeze({ setSpeed() {}, stop() {} })

function startEngine() {
  let context = null
  try { context = hooks.getContext() } catch { context = null }
  if (!context) return NOOP_ENGINE
  const samples = engineLoopSamples()
  if (!samples) return NOOP_ENGINE
  let master = null
  let source = null
  try {
    master = context.createGain()
    master.gain.value = 0
    master.connect(context.destination)
    const buffer = context.createBuffer(1, samples.length, BUS_ENGINE_SAMPLE_RATE)
    buffer.copyToChannel(samples, 0)
    source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.playbackRate.value = BUS_ENGINE_RATE_IDLE
    source.connect(master)
    source.start()
  } catch {
    try { source?.disconnect() } catch { /* ignore */ }
    try { master?.disconnect() } catch { /* ignore */ }
    return NOOP_ENGINE
  }

  let speed = 0
  let stopped = false
  const targetGain = () => {
    let scale = 0
    try { scale = getSfxVolumeScale() } catch { scale = 0 }
    return isHidden() ? 0 : BUS_ENGINE_GAIN * (0.75 + 0.25 * speed) * scale
  }
  const rampTo = (value, seconds) => {
    try {
      const now = context.currentTime
      const param = master.gain
      param.cancelScheduledValues(now)
      param.setValueAtTime(param.value, now)
      param.linearRampToValueAtTime(value, now + Math.max(0.01, seconds))
    } catch { /* 오디오는 게임을 깨지 않는다 */ }
  }
  const apply = (seconds) => { if (!stopped) rampTo(targetGain(), seconds) }
  const onVisibility = () => apply(0.2)
  let unsubscribeVolume = () => {}
  try { unsubscribeVolume = onAudioVolumesChange(() => apply(0.15)) ?? (() => {}) } catch { /* ignore */ }
  try { if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility) } catch { /* ignore */ }
  rampTo(targetGain(), BUS_ENGINE_FADE_IN_SEC)

  return {
    setSpeed(next) {
      if (stopped) return
      const k = clamp01(next)
      if (Math.abs(k - speed) < 0.02) return // 매 프레임 호출 — 거의 같으면 아무것도 예약하지 않는다
      speed = k
      try { source.playbackRate.setTargetAtTime(busEngineRateForSpeed(k), context.currentTime, SPEED_GLIDE_SEC) } catch { /* ignore */ }
      apply(SPEED_GLIDE_SEC)
    },
    stop() {
      if (stopped) return
      stopped = true
      try { unsubscribeVolume() } catch { /* ignore */ }
      try { if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility) } catch { /* ignore */ }
      rampTo(0, BUS_ENGINE_STOP_FADE_SEC)
      const end = () => {
        try { source.stop() } catch { /* 이미 멈춤 */ }
        try { source.disconnect() } catch { /* ignore */ }
        try { master.disconnect() } catch { /* ignore */ }
      }
      try { hooks.setTimer(end, BUS_ENGINE_STOP_FADE_SEC * 1000 + 50) } catch { end() }
    },
  }
}

// ── 판 상태 ───────────────────────────────────────────────────────────────────
let engine = NOOP_ENGINE
let running = false
let timers = []
let roundClockMs = 0
let lastHitMs = -Infinity
let lastBigMs = -Infinity
let pendingHits = 0
let hitCount = 0
let lastSquish = -1

function emit(id, volume, rate = 1) {
  try { emitSfx({ id, volume, rate }) } catch { /* emitSfx는 원래 throw하지 않는다 — 이중 안전망 */ }
}

function later(fn, ms) {
  try { timers.push(hooks.setTimer(() => { try { fn() } catch { /* ignore */ } }, ms)) } catch { /* ignore */ }
}

function clearTimers() {
  for (const id of timers) { try { hooks.clearTimer(id) } catch { /* ignore */ } }
  timers = []
}

function resetHits() {
  roundClockMs = 0
  lastHitMs = -Infinity
  lastBigMs = -Infinity
  pendingHits = 0
  hitCount = 0
  lastSquish = -1
}

// 기사 컷(offer)이 열릴 때 HUD가 부른다. 소리는 내지 않는다. 여러 번 불러도 한 번만 일한다(음원 Howl·엔진 버퍼 모두 캐시).
export function prepareBusRampageAudio() {
  try { preloadSfx(BUS_RAMPAGE_SFX_IDS) } catch { /* 첫 재생이 다시 받는다 */ }
  try { engineLoopSamples() } catch { /* 시동 때 다시 만든다 */ }
}

// 탑니다. 이미 도는 중이면(두 번째 호출) 아무것도 하지 않는다 — 경적·문·엔진이 겹쳐 쌓이지 않는다.
export function startBusRampageAudio() {
  try {
    if (running) return
    running = true
    clearTimers()
    resetHits()
    prepareBusRampageAudio()
    emit(BUS_DOOR_CHIME_SFX, 0.7)
    engine = startEngine()
    later(() => emit(BUS_RAMPAGE_HORN_SFX, 0.75), BUS_HORN_DELAY_MS)
    later(() => emit(BUS_DRIVER_GO_SFX, 0.85), BUS_DRIVER_GO_DELAY_MS)
  } catch { /* 소리가 없어도 판은 돈다 */ }
}

export function setBusRampageEngine(speed01) {
  try { engine.setSpeed(speed01) } catch { /* ignore */ }
}

// 시뮬레이션 스텝마다 한 번. dtMs(그 스텝의 길이)를 더한 판 자체 시계로 간격을 잰다 — 스텝이 멈추면(숨은 페이지) 시계도 멈춘다.
// dtMs가 숫자가 아니면 벽시계를 쓴다(장면이 시계를 넘기지 않는 경우의 대비).
export function playBusRampageHits(count, dtMs) {
  try {
    const dt = Number(dtMs)
    const gameClock = Number.isFinite(dt)
    if (gameClock) roundClockMs += Math.min(MAX_STEP_MS, Math.max(0, dt))
    const n = Math.floor(Number(count))
    if (Number.isFinite(n) && n > 0) pendingHits += n
    if (pendingHits <= 0) return
    const now = gameClock ? roundClockMs : Number(hooks.now())
    if (!Number.isFinite(now) || now - lastHitMs < BUS_HIT_MIN_INTERVAL_MS) return
    lastHitMs = now
    const hits = pendingHits
    pendingHits = 0
    hitCount += 1
    const rate = BUS_HIT_RATE_MIN + BUS_HIT_RATE_SPAN * ((hitCount * GOLDEN) % 1)
    if (hits >= BUS_HIT_BIG_COUNT && now - lastBigMs >= BUS_HIT_BIG_MIN_INTERVAL_MS) {
      lastBigMs = now
      emit(BUS_SQUISH_BIG_SFX, 0.9, rate)
      return
    }
    const r = Math.min(0.999999, Math.max(0, Number(hooks.random()) || 0))
    const pool = BUS_SQUISH_SFX_IDS.length
    let index
    if (lastSquish < 0) index = Math.floor(r * pool)
    else {
      index = Math.floor(r * (pool - 1)) // 직전 음원은 빼고 남은 둘 중 하나
      if (index >= lastSquish) index += 1
    }
    lastSquish = index
    emit(BUS_SQUISH_SFX_IDS[index], hits >= BUS_HIT_BIG_COUNT ? 0.9 : hits === 2 ? 0.8 : 0.7, rate)
  } catch { /* ignore */ }
}

export function stopBusRampageAudio(options) {
  try {
    const arrived = options?.arrived === true // null·undefined·이상한 값도 throw하지 않게 매개변수 구조 분해를 쓰지 않는다
    if (!running) return // 두 번째 호출·시작 전 호출은 아무것도 하지 않는다(문 소리 두 번 방지)
    running = false
    clearTimers()
    engine.stop()
    engine = NOOP_ENGINE
    resetHits()
    if (arrived) {
      emit(BUS_DOOR_CHIME_SFX, 0.7)
      later(() => emit(BUS_DRIVER_END_SFX, 0.85), BUS_DRIVER_END_DELAY_MS)
    }
  } catch { /* ignore */ }
}

// 테스트 전용: 시계·난수·타이머·AudioContext를 바꾸고 상태를 비운다. 인자 없이 부르면 기본값으로 되돌린다.
export function _setBusRampageAudioHooksForTests(next = null) {
  try { engine.stop() } catch { /* ignore */ }
  engine = NOOP_ENGINE
  running = false
  clearTimers()
  resetHits()
  hooks = next ? { ...defaultHooks(), ...next } : defaultHooks()
}
