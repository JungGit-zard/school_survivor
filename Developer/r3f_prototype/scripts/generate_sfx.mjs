/**
 * SFX 생성기 — 외부 의존성 없음, Node.js built-in만 사용.
 * SFXR 파라미터 기반 합성으로 57개 WAV 파일 생성.
 * 실행: node scripts/generate_sfx.mjs
 */

import { writeFileSync, mkdirSync, unlinkSync } from 'fs'
import { execFileSync } from 'child_process'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const __dir = dirname(fileURLToPath(import.meta.url))
const OUT = join(__dir, '../public/sfx')

const SR = 44100  // sample rate
const PI2 = Math.PI * 2

// ── WAV 인코더 ────────────────────────────────────────────────────────────────
function writeWav(filepath, samples) {
  const len = samples.length
  const buf = Buffer.alloc(44 + len * 2)
  // RIFF header
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + len * 2, 4)
  buf.write('WAVE', 8); buf.write('fmt ', 12)
  buf.writeUInt32LE(16, 16)       // chunk size
  buf.writeUInt16LE(1, 20)        // PCM
  buf.writeUInt16LE(1, 22)        // mono
  buf.writeUInt32LE(SR, 24)       // sample rate
  buf.writeUInt32LE(SR * 2, 28)   // byte rate
  buf.writeUInt16LE(2, 32)        // block align
  buf.writeUInt16LE(16, 34)       // bits per sample
  buf.write('data', 36); buf.writeUInt32LE(len * 2, 40)
  for (let i = 0; i < len; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    buf.writeInt16LE(Math.floor(s * 32767), 44 + i * 2)
  }
  mkdirSync(dirname(filepath), { recursive: true })
  writeFileSync(filepath, buf)
}

// ── 기본 파형 ─────────────────────────────────────────────────────────────────
const osc = {
  sine:     (p) => Math.sin(PI2 * p),
  square:   (p) => Math.sign(Math.sin(PI2 * p)),
  sawtooth: (p) => 2 * (p % 1) - 1,
  triangle: (p) => 1 - 4 * Math.abs((p % 1) - 0.5),
  noise:    ()  => Math.random() * 2 - 1,
}

// ── 합성 엔진 ─────────────────────────────────────────────────────────────────
function synth({
  wave = 'sine',
  freq = 440,        // 시작 주파수
  freqEnd = null,    // 끝 주파수 (슬라이드)
  dur = 0.3,         // 초
  vol = 0.7,
  attack = 0.01,
  decay = 0.1,
  sustain = 0.5,
  release = 0.1,
  vibRate = 0,       // 비브라토 속도
  vibDepth = 0,      // 비브라토 깊이
  noiseAmt = 0,      // 노이즈 혼합
  pitchBend = 0,     // 초당 Hz 변화
  overtones = [],    // [{ratio, amp}]
}) {
  const n = Math.floor(SR * dur)
  const samples = new Float32Array(n)
  const atkS = Math.floor(SR * attack)
  const decS = Math.floor(SR * decay)
  const relS = Math.floor(SR * release)
  let phase = 0

  for (let i = 0; i < n; i++) {
    const t = i / SR
    const prog = i / n

    // 주파수 슬라이드
    const fSlide = freqEnd != null
      ? freq + (freqEnd - freq) * prog
      : freq + pitchBend * t
    const f = fSlide + (vibDepth > 0 ? Math.sin(PI2 * vibRate * t) * vibDepth : 0)

    phase += f / SR

    // 파형
    let s = osc[wave](phase)
    // 배음 추가
    for (const ov of overtones) {
      s += osc[wave](phase * ov.ratio) * ov.amp
    }
    // 노이즈 혼합
    if (noiseAmt > 0) s = s * (1 - noiseAmt) + osc.noise() * noiseAmt

    // 엔벨로프
    let env
    if (i < atkS) env = i / atkS
    else if (i < atkS + decS) env = 1 - (1 - sustain) * ((i - atkS) / decS)
    else if (i < n - relS) env = sustain
    else env = sustain * (1 - (i - (n - relS)) / relS)

    samples[i] = s * env * vol
  }
  return samples
}

// ── 필터 ──────────────────────────────────────────────────────────────────────
// 1-pole IIR. 이 엔진에는 원래 필터가 없어서 noise 계열 음이 전부 백색(중심주파수
// 6~11kHz)으로 몰린다. 아래 두 헬퍼는 '색이 있는' 마찰/디텐트 질감을 만들기 위한 것이며,
// 명시적으로 호출한 사운드에만 적용된다(기존 정의의 출력은 바뀌지 않는다).
function lowpass(samples, cutoff) {
  const dt = 1 / SR
  const alpha = dt / (1 / (PI2 * cutoff) + dt)
  const out = new Float32Array(samples.length)
  let prev = 0
  for (let i = 0; i < samples.length; i++) { prev += alpha * (samples[i] - prev); out[i] = prev }
  return out
}

function highpass(samples, cutoff) {
  const dt = 1 / SR
  const rc = 1 / (PI2 * cutoff)
  const alpha = rc / (rc + dt)
  const out = new Float32Array(samples.length)
  let prev = 0
  for (let i = 1; i < samples.length; i++) {
    prev = alpha * (prev + samples[i] - samples[i - 1])
    out[i] = prev
  }
  return out
}

const bandpass = (samples, low, high) => highpass(lowpass(samples, high), low)

// 여러 음을 합산
function mix(...layers) {
  const n = Math.max(...layers.map(l => l.length))
  const out = new Float32Array(n)
  for (const layer of layers) {
    for (let i = 0; i < layer.length; i++) out[i] += layer[i]
  }
  // 피크 정규화
  const peak = Math.max(...Array.from(out).map(Math.abs)) || 1
  return out.map(v => v / Math.max(peak, 1))
}

// ── 2026-11-08 추가 헬퍼 (Stage 5·6 / B03 착지 레시피 전용) ────────────────────────
// 기존 정의는 이 헬퍼를 쓰지 않으므로 기존 음원 출력은 바뀌지 않는다.

// 레이어를 sec초 뒤에 놓는다(기존 정의의 offset/padded 패턴을 함수로 묶은 것).
function at(samples, sec) {
  const offset = Math.floor(sec * SR)
  const out = new Float32Array(samples.length + offset)
  out.set(samples, offset)
  return out
}

// 지수 감쇠 부분음 합성. 종('띵')과 저역 충격('쿵')에 쓴다. synth()의 선형 ADSR보다
// 실제 타격음처럼 빨리 떨어진다. partials = [[주파수비, 진폭, 감쇠시간배수?], ...]
function strike({ freq, freqEnd = null, dur, vol = 0.6, tau = 0.2, attack = 0.002, partials = [[1, 1]] }) {
  const n = Math.floor(SR * dur)
  const out = new Float32Array(n)
  const phases = partials.map(() => 0)
  const tailS = Math.floor(SR * 0.008)
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const f = freqEnd != null ? freq * Math.pow(freqEnd / freq, i / n) : freq
    let s = 0
    for (let k = 0; k < partials.length; k++) {
      const [ratio, amp, tauMul = 1] = partials[k]
      phases[k] += (f * ratio) / SR
      s += amp * Math.sin(PI2 * phases[k]) * Math.exp(-t / (tau * tauMul))
    }
    const atk = t < attack ? t / attack : 1
    const tail = i > n - tailS ? (n - i) / tailS : 1
    out[i] = s * atk * tail * vol
  }
  return out
}

// 컷오프가 시간에 따라 움직이는 대역 노이즈('휙', '착', '드르륵'). 2단 1-pole LP + HP(fc/3).
// am > 0이면 그 주파수로 진폭을 흔들어 철문 롤러 같은 덜컹임을 만든다.
function sweptNoise({ dur, from, to, vol = 0.5, attack = 0.005, release = 0.05, am = 0, amDepth = 0 }) {
  const n = Math.floor(SR * dur)
  const out = new Float32Array(n)
  const atkS = Math.max(1, Math.floor(SR * attack))
  const relS = Math.max(1, Math.floor(SR * release))
  let lp1 = 0, lp2 = 0, hp = 0, prevIn = 0
  for (let i = 0; i < n; i++) {
    const fc = from * Math.pow(to / from, i / n)
    const a = 1 - Math.exp(-PI2 * fc / SR)
    lp1 += a * (osc.noise() - lp1)
    lp2 += a * (lp1 - lp2)
    const hpA = Math.exp(-PI2 * (fc / 3) / SR)
    hp = hpA * (hp + lp2 - prevIn)
    prevIn = lp2
    let env = i < atkS ? i / atkS : (i > n - relS ? (n - i) / relS : 1)
    if (am > 0) env *= 1 - amDepth * (0.5 + 0.5 * Math.sin(PI2 * am * i / SR))
    out[i] = hp * env
  }
  return peakTo(out, vol)
}

// 피크를 target으로 맞추고 끝 5ms를 페이드해 클릭을 없앤다.
function peakTo(samples, target) {
  let peak = 0
  for (const v of samples) peak = Math.max(peak, Math.abs(v))
  const g = peak > 0 ? target / peak : 0
  const fadeS = Math.floor(SR * 0.005)
  const out = new Float32Array(samples.length)
  for (let i = 0; i < samples.length; i++) {
    const fade = i > samples.length - fadeS ? (samples.length - i) / fadeS : 1
    out[i] = samples[i] * g * fade
  }
  return out
}

// 정확한 길이로 자른다(스펙 길이 고정용).
function trimTo(samples, sec) {
  return samples.slice(0, Math.min(samples.length, Math.floor(sec * SR)))
}

// 2026-11-14 Terry 청취 지시(soundmini) 값.
// 바이키티 커터칼 딸깍 ×2(+6dB). 합성 피크가 0.77이라 그대로 2배면 클리핑 → louden()의 tanh가 피크만 누른다.
// 리미터가 피크를 깎는 만큼 명목 이득은 2.3(+7.2dB)으로 잡았다 — 배포 음원 실측 평균 -19.8 → -13.9dBFS(+5.9dB).
const BIKITTY_FIRE_GAIN = 2.3
// 랜턴 발사는 자주 울리는 소리라 옛 음원(피크 -20.7dBFS, 평균 -36.9dBFS)과 비슷한 작은 음량에 맞춘다(새 음원 실측 평균 -35.8).
const LANTERN_FIRE_PEAK = 0.24

// 소프트 리미터: gain을 곱한 뒤 tanh로 ceiling 안에 둔다. 작은 신호는 거의 선형이라 체감 음량은 gain만큼 오르고,
// 하드 클리핑 없이 피크만 둥글게 눌린다.
function louden(samples, gain, ceiling = 0.97) {
  return samples.map((v) => ceiling * Math.tanh((gain * v) / ceiling))
}

// ── 2026-11-15 슬테라 코믹 효과음 전용 헬퍼 (soundmini) ─────────────────────────────
// 기존 정의는 이 헬퍼를 쓰지 않으므로 기존 음원 출력은 바뀌지 않는다.

// 꺾은선 곡선: [[초, 값], ...] → t => 값. 피치·음량 윤곽을 그릴 때 쓴다.
function curve(points) {
  return (t) => {
    if (t <= points[0][0]) return points[0][1]
    for (let k = 1; k < points.length; k++) {
      const [t1, v1] = points[k]
      if (t <= t1) {
        const [t0, v0] = points[k - 1]
        return v0 + (v1 - v0) * ((t - t0) / (t1 - t0 || 1))
      }
    }
    return points[points.length - 1][1]
  }
}

// 만화 엔진 '부아앙' 목소리: 톱니파 + 한 옥타브 아래 사각파에, 실린더가 툭툭 터지듯 진폭을 흔드는 AM('부르르').
// freqAt/ampAt/amRateAt은 시간(초) → 값 함수, vibDepth는 피치 대비 비율. 2단 저역통과로 거친 고역만 깎는다.
function engineVoice({ dur, freqAt, ampAt, amRateAt = () => 0, amDepth = 0, vibRate = 0, vibDepth = 0, cutoff = 2600, vol = 0.6 }) {
  const n = Math.floor(SR * dur)
  const out = new Float32Array(n)
  let phase = 0
  let amPhase = 0
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const f = freqAt(t) * (1 + vibDepth * Math.sin(PI2 * vibRate * t))
    phase += f / SR
    amPhase += amRateAt(t) / SR
    const s = 0.7 * osc.sawtooth(phase) + 0.35 * osc.square(phase / 2)
    const am = 1 - amDepth * (0.5 + 0.5 * Math.sin(PI2 * amPhase))
    out[i] = s * am * ampAt(t)
  }
  return peakTo(lowpass(lowpass(out, cutoff), cutoff * 1.5), vol)
}

// 슬라이드 휘슬 '휘리릭~': 사인 + 약한 2배음 + 어두운 숨소리. vibDepth는 피치 대비 비율.
function slideWhistle({ dur, freqAt, ampAt, vibRate = 6, vibDepth = 0.012, breath = 0.12, vol = 0.6 }) {
  const n = Math.floor(SR * dur)
  const out = new Float32Array(n)
  let phase = 0
  let lp = 0
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const f = freqAt(t) * (1 + vibDepth * Math.sin(PI2 * vibRate * t))
    phase += f / SR
    lp += 0.25 * (osc.noise() - lp)
    out[i] = (Math.sin(PI2 * phase) + 0.18 * Math.sin(PI2 * 2 * phase) + breath * lp) * ampAt(t)
  }
  return peakTo(out, vol)
}

// ── 사운드 정의 ────────────────────────────────────────────────────────────────
const sounds = {

  // ── 무기 발사음 ──────────────────────────────────────────────────────────────
  'weapons/pencilFire': () => synth({
    wave:'triangle', freq:800, freqEnd:400, dur:0.18, vol:0.5,
    attack:0.005, decay:0.05, sustain:0.2, release:0.1,
  }),
  'weapons/rulerFire': () => synth({
    wave:'sawtooth', freq:600, freqEnd:200, dur:0.22, vol:0.6,
    attack:0.002, decay:0.08, sustain:0.15, release:0.1, noiseAmt:0.15,
  }),
  'weapons/boxCutterFire': () => synth({
    wave:'sawtooth', freq:1200, freqEnd:500, dur:0.15, vol:0.55,
    attack:0.001, decay:0.05, sustain:0.1, release:0.08, noiseAmt:0.1,
  }),
  'weapons/tumblerFire': () => mix(
    synth({ wave:'sine', freq:300, dur:0.4, vol:0.4, attack:0.05, decay:0.1, sustain:0.6, release:0.15 }),
    synth({ wave:'sine', freq:450, dur:0.4, vol:0.25, attack:0.06, decay:0.1, sustain:0.5, release:0.15 }),
  ),
  'weapons/bellFire': () => mix(
    synth({ wave:'sine', freq:880, dur:0.8, vol:0.7, attack:0.002, decay:0.3, sustain:0.2, release:0.4,
      overtones:[{ratio:2,amp:0.4},{ratio:3,amp:0.2}] }),
    synth({ wave:'sine', freq:1100, dur:0.5, vol:0.3, attack:0.001, decay:0.2, sustain:0.1, release:0.3 }),
  ),
  'weapons/flaskFire': () => synth({
    wave:'triangle', freq:500, freqEnd:200, dur:0.2, vol:0.5,
    attack:0.01, decay:0.06, sustain:0.2, release:0.1, noiseAmt:0.2,
  }),
  'weapons/onigiriFire': () => synth({
    wave:'sine', freq:300, freqEnd:180, dur:0.25, vol:0.45,
    attack:0.01, decay:0.08, sustain:0.3, release:0.12, noiseAmt:0.3,
  }),
  'weapons/stunGunFire': () => synth({
    wave:'square', freq:900, dur:0.3, vol:0.6,
    attack:0.001, decay:0.02, sustain:0.7, release:0.05,
    vibRate:60, vibDepth:80, noiseAmt:0.05,
  }),
  'weapons/missileFire': () => mix(
    synth({ wave:'sawtooth', freq:150, freqEnd:600, dur:0.35, vol:0.7,
      attack:0.01, decay:0.1, sustain:0.5, release:0.15, noiseAmt:0.2 }),
    synth({ wave:'noise', freq:1, dur:0.35, vol:0.3, attack:0.01, decay:0.1, sustain:0.4, release:0.1 }),
  ),
  'weapons/starlinkFire': () => mix(
    synth({ wave:'square', freq:2000, freqEnd:800, dur:0.25, vol:0.5,
      attack:0.001, decay:0.05, sustain:0.3, release:0.12 }),
    synth({ wave:'sine', freq:4000, freqEnd:1000, dur:0.2, vol:0.3,
      attack:0.001, decay:0.04, sustain:0.2, release:0.1 }),
  ),
  'weapons/compassFire': () => synth({
    wave:'sawtooth', freq:700, freqEnd:300, dur:0.2, vol:0.55,
    attack:0.001, decay:0.06, sustain:0.2, release:0.1, noiseAmt:0.08,
  }),
  'weapons/umbrellaFire': () => mix(
    synth({ wave:'triangle', freq:400, dur:0.3, vol:0.5,
      attack:0.05, decay:0.1, sustain:0.4, release:0.15 }),
    synth({ wave:'noise', freq:1, dur:0.15, vol:0.3, attack:0.001, decay:0.1, sustain:0.0, release:0.05 }),
  ),
  'weapons/eraserFire': () => synth({
    wave:'triangle', freq:350, freqEnd:150, dur:0.28, vol:0.55,
    attack:0.01, decay:0.08, sustain:0.25, release:0.15, noiseAmt:0.25,
  }),
  'weapons/chibikoFire': () => synth({
    wave:'square', freq:1400, freqEnd:700, dur:0.12, vol:0.4,
    attack:0.001, decay:0.04, sustain:0.1, release:0.06,
  }),
  // 상어 발사 — 2026-11-14 Terry 청취 지시 "상어 컨셉에 맞는 완전히 다른 소리" (soundmini).
  // 지느러미가 물을 가르는 '촤아-' 돌진 → 만화풍 '콱!' 물기 + 짧은 되물기 '착'. 0.42s, 자체 합성.
  // 옛 톱니파 상승음은 슬테라 돌진음(events/slteraRush)으로만 남는다 — 여기로 되살리지 않는다.
  'weapons/sharkFire': () => peakTo(trimTo(mix(
    // 물보라 — 상승 대역 노이즈 + 34Hz 거품 흔들림
    sweptNoise({ dur: 0.24, from: 700, to: 3800, vol: 0.5, attack: 0.06, release: 0.06, am: 34, amDepth: 0.55 }),
    // 돌진 몸통 '우웅'
    synth({ wave:'sine', freq:110, freqEnd:240, dur:0.22, vol:0.25, attack:0.03, decay:0.06, sustain:0.6, release:0.06 }),
    // '콱' — 턱 충격(저역) + 이빨 딸깍(비정수 배음) + 물 튐
    at(strike({ freq: 170, freqEnd: 70, dur: 0.12, vol: 0.85, tau: 0.035 }), 0.22),
    at(strike({ freq: 1900, dur: 0.05, vol: 0.45, tau: 0.008, partials: [[1, 1], [2.63, 0.5, 0.6], [4.1, 0.25, 0.4]] }), 0.22),
    at(sweptNoise({ dur: 0.03, from: 5000, to: 2000, vol: 0.4, attack: 0.001, release: 0.02 }), 0.22),
    // '착' — 짧은 되물기
    at(strike({ freq: 2300, dur: 0.04, vol: 0.32, tau: 0.007, partials: [[1, 1], [2.63, 0.45, 0.6]] }), 0.31),
    at(strike({ freq: 140, freqEnd: 80, dur: 0.08, vol: 0.45, tau: 0.03 }), 0.31),
  ), 0.42), 0.9),
  // 랜턴 발사 — 2026-11-14 Terry "랜턴 무기에 맞는 다른 소리". 손잡이 쇠고리 '팅' + 유리 갓 '찡' →
  // 불꽃이 확 붙는 '화륵(풕)'. 0.34s. 자주 쏘는 무기라 이전 음원과 비슷한 작은 음량으로 둔다.
  'weapons/lanternFire': () => peakTo(trimTo(mix(
    strike({ freq: 1500, dur: 0.06, vol: 0.35, tau: 0.012, partials: [[1, 1], [2.76, 0.4, 0.5]] }),
    at(strike({ freq: 3100, dur: 0.09, vol: 0.22, tau: 0.02, partials: [[1, 1], [2.4, 0.3, 0.6]] }), 0.012),
    at(sweptNoise({ dur: 0.3, from: 250, to: 1500, vol: 0.7, attack: 0.07, release: 0.16, am: 22, amDepth: 0.35 }), 0.02),
    at(synth({ wave:'sine', freq:85, freqEnd:150, dur:0.22, vol:0.3, attack:0.04, decay:0.06, sustain:0.5, release:0.1 }), 0.02),
  ), 0.34), LANTERN_FIRE_PEAK),

  // ── 무기 타격음 ──────────────────────────────────────────────────────────────
  'weapons/pencilHit': () => synth({
    wave:'noise', freq:1, dur:0.1, vol:0.5,
    attack:0.001, decay:0.04, sustain:0.0, release:0.05,
  }),
  'weapons/rulerHit': () => synth({
    wave:'noise', freq:1, dur:0.15, vol:0.6,
    attack:0.001, decay:0.05, sustain:0.1, release:0.08, pitchBend:-200,
  }),
  'weapons/boxCutterHit': () => mix(
    synth({ wave:'noise', freq:1, dur:0.12, vol:0.55, attack:0.001, decay:0.05, sustain:0.0, release:0.06 }),
    synth({ wave:'sawtooth', freq:800, freqEnd:200, dur:0.1, vol:0.2, attack:0.001, decay:0.04, sustain:0.0, release:0.05 }),
  ),
  'weapons/tumblerHit': () => synth({
    wave:'noise', freq:1, dur:0.15, vol:0.65,
    attack:0.001, decay:0.06, sustain:0.05, release:0.07,
  }),
  'weapons/bellHit': () => mix(
    synth({ wave:'sine', freq:600, dur:0.6, vol:0.6, attack:0.001, decay:0.15, sustain:0.1, release:0.35,
      overtones:[{ratio:2.3,amp:0.3}] }),
    synth({ wave:'noise', freq:1, dur:0.1, vol:0.3, attack:0.001, decay:0.05, sustain:0.0, release:0.04 }),
  ),
  'weapons/flaskHit': () => mix(
    synth({ wave:'noise', freq:1, dur:0.35, vol:0.7, attack:0.001, decay:0.1, sustain:0.2, release:0.2 }),
    synth({ wave:'sine', freq:200, freqEnd:80, dur:0.3, vol:0.4, attack:0.001, decay:0.1, sustain:0.1, release:0.15 }),
  ),
  'weapons/onigiriHit': () => synth({
    wave:'noise', freq:1, dur:0.2, vol:0.5,
    attack:0.001, decay:0.07, sustain:0.1, release:0.1, pitchBend:-100,
  }),
  'weapons/stunGunHit': () => synth({
    wave:'square', freq:600, dur:0.2, vol:0.55,
    attack:0.001, decay:0.03, sustain:0.4, release:0.1,
    vibRate:80, vibDepth:100, noiseAmt:0.1,
  }),
  'weapons/missileHit': () => mix(
    synth({ wave:'noise', freq:1, dur:0.45, vol:0.8, attack:0.001, decay:0.15, sustain:0.2, release:0.25 }),
    synth({ wave:'sine', freq:120, freqEnd:40, dur:0.4, vol:0.5, attack:0.001, decay:0.12, sustain:0.1, release:0.2 }),
  ),
  'weapons/starlinkHit': () => mix(
    synth({ wave:'square', freq:1200, freqEnd:300, dur:0.25, vol:0.5, attack:0.001, decay:0.06, sustain:0.1, release:0.12 }),
    synth({ wave:'noise', freq:1, dur:0.15, vol:0.3, attack:0.001, decay:0.06, sustain:0.0, release:0.07 }),
  ),
  'weapons/compassHit': () => mix(
    synth({ wave:'noise', freq:1, dur:0.5, vol:0.8, attack:0.001, decay:0.15, sustain:0.2, release:0.3 }),
    synth({ wave:'sawtooth', freq:250, freqEnd:60, dur:0.45, vol:0.5, attack:0.001, decay:0.12, sustain:0.15, release:0.25 }),
    synth({ wave:'sine', freq:800, freqEnd:100, dur:0.3, vol:0.3, attack:0.001, decay:0.08, sustain:0.05, release:0.2 }),
  ),
  // ── 오리요강 타격 '꽥' (compassBlade orbit hit) ──
  'weapons/compassQuack': () => mix(
    synth({
      wave:'sawtooth', freq:920, freqEnd:300, dur:0.16, vol:0.6,
      attack:0.004, decay:0.05, sustain:0.4, release:0.06,
      vibRate:22, vibDepth:32, noiseAmt:0.06,
      overtones:[{ratio:2,amp:0.5},{ratio:3,amp:0.28},{ratio:4,amp:0.12}],
    }),
    synth({
      wave:'triangle', freq:1350, freqEnd:560, dur:0.09, vol:0.22,
      attack:0.002, decay:0.03, sustain:0.15, release:0.05,
    }),
  ),
  // ── 바이키티 커터칼 (bikittyCutter) 3종 ────────────────────────────────────
  // 공업용 L형 대형 커터칼. 8단 래칫 → 파단 → 날 교체 루프.
  // 전부 절차 합성이며 외부 샘플/타 게임 음원을 쓰지 않는다.

  // 1) 딸깍 — 날을 한 칸 밀어내는 래칫 디텐트. 건조하게 끊고, 잔향을 남기지 않는다.
  //    8연타 대비: 유효 길이 ~0.07초. 로직이 rate 0.8~1.6으로 단수 피치를 올린다.
  //    의도된 최고 성분이 2.6kHz라 rate 1.6에서도 4.2kHz — 하시(harsh) 영역에 닿지 않는다.
  // 2026-11-14 Terry "볼륨 2배" — 아래 합성 결과에 BIKITTY_FIRE_GAIN을 걸고 피크만 tanh 소프트 리미터로 누른다(louden).
  'weapons/bikittyCutterFire': () => louden((() => {
    const at = (samples, seconds) => {
      const offset = Math.floor(seconds * SR)
      const padded = new Float32Array(samples.length + offset)
      padded.set(samples, offset)
      return padded
    }
    return mix(
      // "딸" 본체 — triangle 이 주역이다. 노이즈가 주역이면 rate 0.8~1.6 피치 사다리가
      // 귀에 안 들린다(백색 노이즈는 리샘플해도 음정이 거의 안 잡힌다).
      at(synth({ wave:'triangle', freq:1500, freqEnd:820, dur:0.05, vol:0.55,
        attack:0.0005, decay:0.016, sustain:0.0, release:0.024 }), 0),
      // 디텐트 grit — 3.4kHz 저역통과로 hiss 대신 '플라스틱 톱니' 질감
      at(lowpass(synth({ wave:'noise', freq:1, dur:0.03, vol:0.30,
        attack:0.0004, decay:0.010, sustain:0.0, release:0.016 }), 3400), 0),
      // 금속 에지 반짝임 — 아주 짧게만, 사각파 상위 배음은 잘라서 밝기가 튀지 않게
      at(lowpass(synth({ wave:'square', freq:2400, freqEnd:1400, dur:0.022, vol:0.14,
        attack:0.0004, decay:0.008, sustain:0.0, release:0.012 }), 6000), 0),
      // 플라스틱 하우징 저역 — 폰 스피커에서 hiss로 들리지 않게 하는 몸통
      at(synth({ wave:'triangle', freq:520, freqEnd:380, dur:0.055, vol:0.22,
        attack:0.001, decay:0.018, sustain:0.0, release:0.026 }), 0),
      // "깍" — 디텐트가 다음 톱니로 빠지는 뒤꿈치. 26ms 뒤라 하나의 딸깍으로 붙는다.
      at(synth({ wave:'triangle', freq:1900, freqEnd:1200, dur:0.035, vol:0.28,
        attack:0.0004, decay:0.012, sustain:0.0, release:0.018 }), 0.026),
      at(lowpass(synth({ wave:'noise', freq:1, dur:0.022, vol:0.16,
        attack:0.0004, decay:0.008, sustain:0.0, release:0.012 }), 3400), 0.026),
    )
  })(), BIKITTY_FIRE_GAIN),

  // 2) 챙 — 8단째 날이 톡 부러지고 조각이 부채꼴로 튀는 파열음. 세 소리 중 최대.
  //    비정수 배음(2.74, 4.2)으로 '두들긴 금속'을 만든다. 정수배음이면 종/악기처럼 들린다.
  'weapons/bikittyCutterSnap': () => (() => {
    const at = (samples, seconds) => {
      const offset = Math.floor(seconds * SR)
      const padded = new Float32Array(samples.length + offset)
      padded.set(samples, offset)
      return padded
    }
    const shard = (freq, delay, vol) => at(synth({
      wave:'triangle', freq, freqEnd:freq*0.62, dur:0.10, vol,
      attack:0.0006, decay:0.03, sustain:0.06, release:0.06, noiseAmt:0.10,
    }), delay)
    return mix(
      // 파단 트랜지언트 — 광대역 크랙. mix()가 피크 정규화를 하므로 층이 전부 t=0에
      // 겹치면 합이 커져 전체가 눌리고 체감 크기(RMS)가 오히려 작아진다.
      // 그래서 아래 층들을 3~10ms씩 어긋나게 둔다 — 하나의 타격으로 들리는 범위다.
      at(lowpass(synth({ wave:'noise', freq:1, dur:0.10, vol:0.62,
        attack:0.0004, decay:0.035, sustain:0.04, release:0.06 }), 7000), 0),
      // 부러지는 순간의 급강하 — 금속이 '찢어지며' 끊기는 에지
      at(synth({ wave:'sawtooth', freq:1900, freqEnd:460, dur:0.12, vol:0.34,
        attack:0.0005, decay:0.04, sustain:0.05, release:0.06, noiseAmt:0.14 }), 0.003),
      // 저역 무게 — 소형 스피커에서 '크다'고 느끼게 하는 몸통
      at(synth({ wave:'sine', freq:230, freqEnd:75, dur:0.30, vol:0.55,
        attack:0.001, decay:0.09, sustain:0.12, release:0.18 }), 0.004),
      // "챙" 상단 금속 링잉 — 비정수 배음(2.74/4.2)이라 악기음이 아닌 두들긴 금속
      at(synth({ wave:'sine', freq:1750, dur:0.62, vol:0.90,
        attack:0.001, decay:0.14, sustain:0.26, release:0.44,
        overtones:[{ratio:2.74,amp:0.40},{ratio:4.2,amp:0.16}] }), 0.006),
      // 하단 링잉 — 금속 체급감을 주고 중심주파수를 끌어내려 hiss화를 막는다
      at(synth({ wave:'sine', freq:980, dur:0.58, vol:0.66,
        attack:0.001, decay:0.13, sustain:0.24, release:0.40,
        overtones:[{ratio:2.41,amp:0.32}] }), 0.010),
      // 부채꼴로 흩어지는 조각 5개 — 시간차 + 음량 감쇠로 확산 방향감
      shard(3100, 0.06, 0.26),
      shard(2650, 0.11, 0.22),
      shard(3450, 0.17, 0.19),
      shard(2300, 0.24, 0.16),
      shard(2900, 0.33, 0.13),
    )
  })(),

  // 3) 철컥 — 새 날 홀더가 레일 끝에 '철' 부딪히고 걸쇠가 '컥' 잠기는 금속 두 타.
  //    2026-11-14 Terry "철컥 같은 소리로" — 옛 0.95초 '스륵' 마찰음을 대체했다(되살리지 않는다). 0.24s.
  'weapons/bikittyCutterReload': () => peakTo(trimTo(mix(
    // '철' — 비정수 배음 = 두들긴 쇠, 짧은 금속 노이즈, 하우징 저역
    strike({ freq: 820, dur: 0.12, vol: 0.7, tau: 0.025, partials: [[1, 1], [2.41, 0.55, 0.6], [4.7, 0.3, 0.35]] }),
    sweptNoise({ dur: 0.03, from: 6000, to: 2500, vol: 0.45, attack: 0.0005, release: 0.02 }),
    strike({ freq: 210, freqEnd: 120, dur: 0.07, vol: 0.4, tau: 0.02 }),
    // '컥' — 85ms 뒤 걸쇠 잠김. 더 높고 짧게
    at(strike({ freq: 1650, dur: 0.07, vol: 0.6, tau: 0.012, partials: [[1, 1], [2.63, 0.5, 0.5], [5.1, 0.25, 0.3]] }), 0.085),
    at(sweptNoise({ dur: 0.02, from: 7000, to: 3500, vol: 0.4, attack: 0.0005, release: 0.015 }), 0.085),
    at(strike({ freq: 300, freqEnd: 160, dur: 0.05, vol: 0.3, tau: 0.015 }), 0.085),
  ), 0.24), 0.85),

  // ── 선긋기 (lineDraw) 3종 ──────────────────────────────────────────────────
  // 30cm 자 + 커터칼. 자를 대고 그은 직선이 2초간 남고, 그 선을 '가로지르는' 적만 잘린다.
  // 반응형 무기가 아니라 길목에 미리 깔아 두는 함정이므로, 소리도 타격감이 아니라
  // 「긋는다 → 지나가다 잘린다 → 사라진다」는 상태 전이를 들려주는 쪽으로 설계한다.
  //
  // 대역 배치(실측 centroid 기준):
  //   bikittyCutterSnap 3.7k · boxCutterHit 4.7k · bikittyCutterFire 4.9k
  //   bikittyCutterReload 6.9k · sharkHit 9.2k
  // 이 사이의 빈 자리에 slash를 아래(2.5k대), cross를 위(7.9k대)로 벌려 배치한다.
  // 전부 절차 합성이며 외부 샘플/타 게임 음원을 쓰지 않는다.

  // 1) 스으윽 — 자에 붙여 6.0 길이를 쭉 미는 직선 마찰음.
  //    bikittyCutterFire(0.058초)의 8배 길이로, '거리'가 시간으로 들리게 한다.
  //    저역통과를 2단으로 걸어 중심주파수를 2.5kHz대까지 끌어내렸다(1단은 6dB/oct라
  //    노이즈 상단이 새어 centroid가 7kHz로 뜬다 — reload가 그 사례다).
  //    커터칼 계열이 전부 3.7~4.9kHz에 몰려 있어, 이 무기만 그 아래에서 운다.
  'weapons/lineDrawSlash': () => (() => {
    const at = (samples, seconds) => {
      const offset = Math.floor(seconds * SR)
      const padded = new Float32Array(samples.length + offset)
      padded.set(samples, offset)
      return padded
    }
    return mix(
      // 마찰 베드 — 자 모서리를 따라 날이 미끄러지는 본체.
      // vib는 아주 얕게: 깊으면 '흔들리는 선'이 되고, 이 무기는 완벽한 직선이어야 한다.
      at(lowpass(lowpass(bandpass(synth({ wave:'sine', freq:430, freqEnd:760, dur:0.44, vol:0.72,
        attack:0.045, decay:0.15, sustain:0.62, release:0.17,
        vibRate:13, vibDepth:26, noiseAmt:0.56 }), 620, 2600), 2600), 2400), 0),
      // 자에 눌린 톤 스파인 — 상승하는 삼각파. 강체 모서리를 긁을 때 생기는 음정감이고,
      // 상승이 '앞으로 나아간다'는 방향감을 준다.
      at(lowpass(synth({ wave:'triangle', freq:880, freqEnd:1480, dur:0.42, vol:0.22,
        attack:0.05, decay:0.14, sustain:0.55, release:0.16 }), 3400), 0),
      // 빠져나가는 끝 — 후반부에만 밝은 대역을 얹어 시작보다 끝이 밝아진다.
      // 날이 재료를 관통해 반대편으로 빠지는 순간의 해방감이고, 이것이 '사거리 6.0을
      // 끝까지 그었다'는 종료 신호도 겸한다. 앞머리에 얹으면 그냥 치찰음이 된다.
      at(lowpass(bandpass(synth({ wave:'sine', freq:620, freqEnd:1150, dur:0.20, vol:0.38,
        attack:0.05, decay:0.05, sustain:0.72, release:0.09, noiseAmt:0.66 }), 2200, 4800), 4800), 0.26),
      // 바닥에 붙은 자의 저역 — 폰 스피커에서 hiss가 아니라 '긋는 물체'로 들리게 하는 몸통.
      at(synth({ wave:'triangle', freq:190, freqEnd:150, dur:0.45, vol:0.10,
        attack:0.04, decay:0.15, sustain:0.5, release:0.18 }), 0),
      // 시작점 접촉 — 날을 대는 순간의 작은 톡. 여기서 선이 시작된다는 표식.
      at(lowpass(lowpass(synth({ wave:'noise', freq:1, dur:0.024, vol:0.26,
        attack:0.0005, decay:0.008, sustain:0.0, release:0.014 }), 2200), 2200), 0),
    )
  })(),

  // 2) 서걱 — 절단선을 가로지른 적이 잘리는 순간. 아주 짧고 건조하게 끊는다.
  //    한 프레임에 여러 마리가 동시에 지날 수 있어 폴리포니가 실제로 겹친다. 그래서
  //    (a) 7.9kHz대 좁은 대역으로 몰아 boxCutterHit(4.7k)·bikittyCutterFire(4.9k)와
  //        1.7옥타브 떨어뜨리고,
  //    (b) 꼬리를 아예 남기지 않아(≈0.046초) 겹쳐도 잔향이 쌓이지 않게 한다.
  //    저역 몸통은 hiss 방지 최소량만 — 키우면 centroid가 커터칼 대역으로 내려온다.
  'weapons/lineDrawCross': () => (() => {
    const at = (samples, seconds) => {
      const offset = Math.floor(seconds * SR)
      const padded = new Float32Array(samples.length + offset)
      padded.set(samples, offset)
      return padded
    }
    return mix(
      // 절단 트랜지언트 — 4.6~8.6kHz 대역통과 위에 8.6kHz 저역통과를 한 번 더.
      // 상단을 12dB/oct로 닫아야 sharkHit(9.2k)·flaskTick(9.7k) 위로 새지 않는다.
      at(lowpass(bandpass(synth({ wave:'noise', freq:1, dur:0.038, vol:0.70,
        attack:0.0004, decay:0.012, sustain:0.0, release:0.021 }), 5000, 9400), 9400), 0),
      // 날의 에지 — 고역 삼각파를 짧게. 노이즈만이면 '치익'이 되고 절단면이 안 보인다.
      at(highpass(synth({ wave:'triangle', freq:4600, freqEnd:3200, dur:0.022, vol:0.24,
        attack:0.0004, decay:0.007, sustain:0.0, release:0.013 }), 2200), 0.001),
      // 최소 몸통 — 순수 hiss가 되지 않을 만큼만. 키우면 centroid가 커터칼 대역으로 내려온다.
      at(lowpass(synth({ wave:'triangle', freq:760, freqEnd:520, dur:0.030, vol:0.055,
        attack:0.0006, decay:0.010, sustain:0.0, release:0.017 }), 2400), 0.001),
    )
  })(),

  // 3) 스륵 — 2초 뒤 절단선이 스스로 지워지는 소멸음. 전투 중 가장 조용해야 한다.
  //    쿨다운 2.2초 + 지속 2초 = 4.2초마다 반복되므로, 존재를 알리되 주의를 끌면 안 된다.
  //    피로 회피 3원칙: (a) 어택 없는 하강 — 놀람 반사를 유발하는 트랜지언트가 없다,
  //    (b) 900Hz 저역통과 — 다른 어떤 무기·적 신호 대역에도 얹히지 않는다,
  //    (c) 피크를 0.3 미만으로 묶어 mix()의 정규화(peak>1일 때만 동작)에 걸리지 않게 한다.
  'weapons/lineDrawExpire': () => mix(
    // 하강하는 숨 — '지워진다'는 방향. 상승이면 무언가 생긴 신호로 오해된다.
    synth({ wave:'sine', freq:430, freqEnd:245, dur:0.22, vol:0.058,
      attack:0.022, decay:0.08, sustain:0.34, release:0.11 }),
    // 흩어지는 가루 — 900Hz 저역통과를 2단(12dB/oct)으로. 1단은 상단이 새어
    // '치이' 하는 hiss가 남고, 그러면 조용해도 존재감이 생겨 피로해진다.
    lowpass(lowpass(synth({ wave:'noise', freq:1, dur:0.20, vol:0.11,
      attack:0.03, decay:0.07, sustain:0.28, release:0.09 }), 900), 900),
    // 아주 옅은 몸통 — 폰 스피커에서 완전히 사라지지 않을 최소한.
    lowpass(lowpass(synth({ wave:'triangle', freq:620, freqEnd:380, dur:0.18, vol:0.038,
      attack:0.025, decay:0.06, sustain:0.3, release:0.09 }), 1100), 1100),
  ),

  'weapons/umbrellaHit': () => synth({
    wave:'noise', freq:1, dur:0.2, vol:0.55,
    attack:0.001, decay:0.07, sustain:0.05, release:0.1,
  }),
  'weapons/eraserHit': () => mix(
    synth({ wave:'noise', freq:1, dur:0.4, vol:0.75, attack:0.001, decay:0.12, sustain:0.2, release:0.22 }),
    synth({ wave:'sine', freq:180, freqEnd:60, dur:0.35, vol:0.4, attack:0.001, decay:0.1, sustain:0.1, release:0.2 }),
  ),
  'weapons/chibikoHit': () => synth({
    wave:'noise', freq:1, dur:0.08, vol:0.4,
    attack:0.001, decay:0.03, sustain:0.0, release:0.04,
  }),
  'weapons/sharkHit': () => mix(
    synth({ wave:'noise', freq:1, dur:0.55, vol:0.9, attack:0.001, decay:0.18, sustain:0.25, release:0.3 }),
    synth({ wave:'sawtooth', freq:80, freqEnd:30, dur:0.5, vol:0.5, attack:0.001, decay:0.15, sustain:0.1, release:0.28 }),
  ),

  // ── 플레이어 ─────────────────────────────────────────────────────────────────
  'player/playerHit': () => mix(
    synth({ wave:'noise', freq:1, dur:0.2, vol:0.6, attack:0.001, decay:0.07, sustain:0.05, release:0.12 }),
    synth({ wave:'sine', freq:300, freqEnd:150, dur:0.18, vol:0.3, attack:0.001, decay:0.06, sustain:0.0, release:0.1 }),
  ),
  // player/playerDeath는 scripts/generate_voice_sfx.mjs(VOICE_SFX.playerDeath)가 정본이다. 여기 있던 옛 노이즈+사인
  // 프리셋은 `generate_sfx.mjs player --encode`로 실행하면 정본 음성을 덮어써서 2026-11-14에 지웠다.
  'player/playerStep': () => synth({
    wave:'noise', freq:1, dur:0.1, vol:0.3,
    attack:0.001, decay:0.04, sustain:0.0, release:0.055,
  }),

  // ── 적 그로울 ────────────────────────────────────────────────────────────────
  // 좀비/보스 발성(zombieGroan/TankGroan/Spawn/RunnerScreech/RangedShoot/ChargeRoar, bossRoar/bossDeath,
  // events/bossSpawn)은 scripts/generate_voice_sfx.mjs(VOICE_SFX, 포먼트 발성)가 정본이다.
  // 여기 있던 옛 톱니/사인 프리셋(최저 20~80Hz)은 2026-11-14 Terry "너무 저음이거나 무거운 좀비 목소리
  // 다 바꿔"로 삭제했다 — 되살리면 이 스크립트 재실행 때 저음 그르렁으로 덮어쓴다.
  'enemies/zombieGiantThud': () => mix(
    synth({ wave:'sine', freq:60, freqEnd:20, dur:0.5, vol:0.8, attack:0.001, decay:0.15, sustain:0.1, release:0.3 }),
    synth({ wave:'noise', freq:1, dur:0.4, vol:0.5, attack:0.001, decay:0.12, sustain:0.05, release:0.25 }),
  ),
  // 마틸다 목소리 큐(Spawn/Dash/Laugh/Death/CountdownEnd)는 2026-11-14부터 scripts/generate_matilda_girl_voice.mjs
  // (CC0 실제 4살 여자아이 녹음, 자르기·정리만)가 만든다. 여기 합성 프리셋을 되살리면 --encode 때 옛 기계음으로
  // 덮어쓰고 src/lib/matildaGirlVoice.test.js가 실패한다. 목소리가 아닌 events/matildaWarningTick 비프만 여기 남는다.

  // ── 적 사망음 ────────────────────────────────────────────────────────────────
  // 좀비 사망음은 여기서 빠졌다 — 노이즈+톱니 버스트라 "음성"이 아니었다.
  // 포먼트가 들리는 발성 5종으로 대체 → scripts/generate_zombie_death_voices.mjs

  // ── UI ────────────────────────────────────────────────────────────────────────
  'ui/buttonClick': () => synth({
    wave:'sine', freq:800, freqEnd:600, dur:0.1, vol:0.5,
    attack:0.001, decay:0.04, sustain:0.0, release:0.05,
  }),
  'ui/coinCollect': () => mix(
    synth({ wave:'sine', freq:880, dur:0.2, vol:0.6, attack:0.001, decay:0.05, sustain:0.2, release:0.1 }),
    synth({ wave:'sine', freq:1100, dur:0.15, vol:0.4, attack:0.001, decay:0.04, sustain:0.1, release:0.08 }),
    synth({ wave:'triangle', freq:1320, dur:0.12, vol:0.3, attack:0.001, decay:0.03, sustain:0.0, release:0.08 }),
  ),
  'ui/levelUp': () => (() => {
    // 상승 아르페지오
    const notes = [523, 659, 784, 1047]
    const layers = notes.map((f, i) => {
      const s = synth({ wave:'sine', freq:f, dur:0.5, vol:0.5, attack:0.01, decay:0.08, sustain:0.3, release:0.15,
        overtones:[{ratio:2,amp:0.2}] })
      const offset = Math.floor(i * 0.09 * SR)
      const padded = new Float32Array(s.length + offset)
      padded.set(s, offset)
      return padded
    })
    return mix(...layers)
  })(),
  'ui/stageClear': () => (() => {
    const notes = [523, 659, 784, 1047, 1318]
    const layers = notes.map((f, i) => {
      const s = synth({ wave:'sine', freq:f, dur:0.6, vol:0.55, attack:0.01, decay:0.1, sustain:0.4, release:0.2,
        overtones:[{ratio:2,amp:0.3},{ratio:3,amp:0.1}] })
      const offset = Math.floor(i * 0.1 * SR)
      const padded = new Float32Array(s.length + offset)
      padded.set(s, offset)
      return padded
    })
    return mix(...layers)
  })(),
  'ui/gameOver': () => (() => {
    const notes = [392, 330, 262, 196]
    const layers = notes.map((f, i) => {
      const s = synth({ wave:'sine', freq:f, dur:0.7, vol:0.5, attack:0.02, decay:0.15, sustain:0.3, release:0.35,
        overtones:[{ratio:2,amp:0.2}] })
      const offset = Math.floor(i * 0.15 * SR)
      const padded = new Float32Array(s.length + offset)
      padded.set(s, offset)
      return padded
    })
    return mix(...layers)
  })(),

  // ── 특수 이벤트 ──────────────────────────────────────────────────────────────
  'events/bossWarning': () => mix(
    synth({ wave:'square', freq:440, dur:0.3, vol:0.5, attack:0.001, decay:0.05, sustain:0.6, release:0.1 }),
    synth({ wave:'square', freq:550, dur:0.3, vol:0.3, attack:0.001, decay:0.05, sustain:0.5, release:0.1 }),
  ),
  'events/portalAppear': () => mix(
    synth({ wave:'sine', freq:300, freqEnd:800, dur:0.7, vol:0.6, attack:0.1, decay:0.15, sustain:0.4, release:0.25,
      vibRate:8, vibDepth:15 }),
    synth({ wave:'triangle', freq:600, freqEnd:1200, dur:0.6, vol:0.4, attack:0.08, decay:0.12, sustain:0.3, release:0.25 }),
    synth({ wave:'sine', freq:1200, freqEnd:2400, dur:0.5, vol:0.2, attack:0.05, decay:0.1, sustain:0.2, release:0.25 }),
  ),
  'events/portalSuction': () => mix(
    synth({ wave:'sine', freq:200, freqEnd:1200, dur:1.0, vol:0.65, attack:0.05, decay:0.2, sustain:0.5, release:0.25,
      noiseAmt:0.15, vibRate:6, vibDepth:20 }),
    synth({ wave:'noise', freq:1, dur:1.0, vol:0.3, attack:0.05, decay:0.15, sustain:0.4, release:0.3 }),
  ),
  'events/matildaWarningTick': () => mix(
    synth({ wave:'sine', freq:660, dur:0.15, vol:0.6, attack:0.001, decay:0.04, sustain:0.3, release:0.07 }),
    synth({ wave:'square', freq:330, dur:0.15, vol:0.3, attack:0.001, decay:0.04, sustain:0.2, release:0.07 }),
  ),
  'events/escapePortalClear': () => (() => {
    const notes = [784, 988, 1175, 1568, 1976]
    const layers = notes.map((f, i) => {
      const s = synth({ wave:'sine', freq:f, dur:0.8, vol:0.55, attack:0.02, decay:0.12, sustain:0.4, release:0.35,
        overtones:[{ratio:2,amp:0.25}], vibRate:6, vibDepth:10 })
      const offset = Math.floor(i * 0.08 * SR)
      const padded = new Float32Array(s.length + offset)
      padded.set(s, offset)
      return padded
    })
    return mix(...layers)
  })(),
  'events/bossClearJingle': () => (() => {
    const notes = [523, 659, 784, 1047, 1319, 1047]
    const layers = notes.map((f, i) => {
      const s = synth({ wave:'sine', freq:f, dur:0.6, vol:0.6, attack:0.01, decay:0.1, sustain:0.4, release:0.2,
        overtones:[{ratio:2,amp:0.3},{ratio:3,amp:0.1}] })
      const offset = Math.floor(i * 0.09 * SR)
      const padded = new Float32Array(s.length + offset)
      padded.set(s, offset)
      return padded
    })
    return mix(...layers)
  })(),
  'events/milestoneGold': () => mix(
    synth({ wave:'sine', freq:659, dur:0.25, vol:0.55, attack:0.001, decay:0.06, sustain:0.3, release:0.12 }),
    synth({ wave:'sine', freq:880, dur:0.2, vol:0.45, attack:0.001, decay:0.05, sustain:0.2, release:0.1 }),
    synth({ wave:'triangle', freq:1100, dur:0.15, vol:0.3, attack:0.001, decay:0.04, sustain:0.1, release:0.08 }),
  ),
  // 코치 호루라기 — 리드미컬 3연(삑·삑·삐이익 상승). RZL 런좀비 크루 출발 신호.
  // 페어 트릴 = 높은 vibRate/vibDepth, 삐침 = 근접 2음 맥놀이, 숨결 = 소량 noise.
  'events/rzlWhistle': () => (() => {
    const blast = (dur, fStart, fEnd, vol) => mix(
      synth({ wave:'sine', freq:fStart, freqEnd:fEnd, dur, vol,
        attack:0.006, decay:0.03, sustain:0.9, release:0.05,
        vibRate:24, vibDepth:150, noiseAmt:0.05, overtones:[{ratio:1.5,amp:0.16}] }),
      synth({ wave:'sine', freq:fStart+140, freqEnd:fEnd+140, dur, vol:vol*0.5,
        attack:0.006, decay:0.03, sustain:0.85, release:0.05, vibRate:24, vibDepth:150 }),
      synth({ wave:'triangle', freq:fStart*2, dur:dur*0.7, vol:vol*0.1,
        attack:0.004, decay:0.03, sustain:0.4, release:0.05 }),
    )
    const parts = [
      { s: blast(0.13, 2850, 2850, 0.8), at: 0.00 },
      { s: blast(0.13, 2850, 2850, 0.8), at: 0.22 },
      { s: blast(0.46, 2820, 3120, 0.9), at: 0.44 },
    ]
    const layers = parts.map(({ s, at }) => {
      const offset = Math.floor(at * SR)
      const padded = new Float32Array(s.length + offset)
      padded.set(s, offset)
      return padded
    })
    return mix(...layers)
  })(),

  // ── Stage 5 「교무실 최종 돌파」 (B_stage5.md §11-2, 2026-11-08 soundmini) ──────────
  // 전부 자체 합성. 실존 교내 방송 차임·기존 게임 음원을 복제하지 않는다.
  // 전교 호출 경고 차임 1.6s — 딩-동-댕-동 4음(G5-E5-C5-G4, 스펙 음정). 사인 종 + 약한 스퀘어.
  'events/stage5CallChime': () => (() => {
    const notes = [784, 659, 523, 392]
    const layers = notes.map((f, i) => {
      const last = i === notes.length - 1
      const dur = last ? 0.52 : 0.5
      return at(mix(
        strike({ freq: f, dur, vol: 0.55, tau: last ? 0.34 : 0.26,
          partials: [[1, 1], [2, 0.18, 0.6], [3, 0.06, 0.4]] }),
        synth({ wave: 'square', freq: f, dur: 0.3, vol: 0.06, attack: 0.003, decay: 0.1, sustain: 0.3, release: 0.15 }),
      ), i * 0.36)
    })
    return peakTo(trimTo(mix(...layers), 1.6), 0.8)
  })(),
  // 호출 시작 0.4s — 마이크 '삑'(1kHz 블립) + 방송 히스 꼬리.
  'events/stage5CallStart': () => peakTo(trimTo(mix(
    sweptNoise({ dur: 0.015, from: 3000, to: 1500, vol: 0.25, attack: 0.001, release: 0.01 }),
    synth({ wave: 'sine', freq: 1000, dur: 0.13, vol: 0.6, attack: 0.002, decay: 0.02, sustain: 0.9, release: 0.025 }),
    synth({ wave: 'square', freq: 1000, dur: 0.13, vol: 0.1, attack: 0.002, decay: 0.02, sustain: 0.9, release: 0.025 }),
    at(sweptNoise({ dur: 0.29, from: 5200, to: 2400, vol: 0.16, attack: 0.01, release: 0.22 }), 0.11),
  ), 0.4), 0.8),
  // 결재 도장 내려찍기 0.35s — 저역 '쿵' + 종이 '착'.
  'enemies/b10StampSlam': () => peakTo(trimTo(mix(
    strike({ freq: 120, freqEnd: 48, dur: 0.3, vol: 0.9, tau: 0.09, partials: [[1, 1], [2, 0.25, 0.5]] }),
    strike({ freq: 240, freqEnd: 150, dur: 0.12, vol: 0.35, tau: 0.03 }),
    at(sweptNoise({ dur: 0.07, from: 6000, to: 3000, vol: 0.45, attack: 0.001, release: 0.05 }), 0.004),
    at(sweptNoise({ dur: 0.25, from: 2500, to: 1200, vol: 0.07, attack: 0.01, release: 0.2 }), 0.05),
  ), 0.35), 0.9),
  // 출석부 휘두르기 0.3s — 휙(상승 노이즈 스윕) + 끝에 장부 '팍'.
  'enemies/b10LedgerSwing': () => peakTo(trimTo(mix(
    sweptNoise({ dur: 0.24, from: 420, to: 3200, vol: 0.6, attack: 0.12, release: 0.09 }),
    at(mix(
      sweptNoise({ dur: 0.06, from: 3000, to: 1500, vol: 0.32, attack: 0.001, release: 0.045 }),
      strike({ freq: 180, freqEnd: 120, dur: 0.07, vol: 0.25, tau: 0.02 }),
    ), 0.22),
  ), 0.3), 0.85),
  // 교무회의 소집 0.5s — 탁상 종 '띵'(비조화 부분음 + 미세 디튠 맥놀이).
  'enemies/b10MeetingBell': () => peakTo(trimTo(mix(
    sweptNoise({ dur: 0.01, from: 6000, to: 4000, vol: 0.2, attack: 0.001, release: 0.006 }),
    strike({ freq: 1568, dur: 0.5, vol: 0.6, tau: 0.22,
      partials: [[1, 1], [1.004, 0.5], [2.76, 0.35, 0.5], [5.4, 0.15, 0.3]] }),
  ), 0.5), 0.75),

  // ── Stage 6 「운동장 최후의 조회」 (C_stage6.md C-11-2, 2026-11-08 soundmini) ───────
  // 국가·실존 교가·실제 교내 차임 선율 미사용. 음정은 전부 자작.
  // 훈화 마이크 하울링 0.5s — 사인 2.4kHz→3.1kHz 상승 + 약한 노이즈, 끝 50ms 페이드.
  'events/stage6MicFeedback': () => peakTo(trimTo(mix(
    synth({ wave: 'sine', freq: 2400, freqEnd: 3100, dur: 0.5, vol: 0.45, attack: 0.15, decay: 0.05,
      sustain: 0.95, release: 0.05, vibRate: 7, vibDepth: 25, noiseAmt: 0.05, overtones: [{ ratio: 2, amp: 0.08 }] }),
    synth({ wave: 'sine', freq: 120, dur: 0.5, vol: 0.06, attack: 0.02, decay: 0.05, sustain: 0.8, release: 0.05 }),
  ), 0.5), 0.6),
  // 훈화 고리 active 0.25s — 120Hz 저역 펄스 + 짧은 '웅' 포먼트.
  'events/stage6SpeechRingPulse': () => peakTo(trimTo(mix(
    strike({ freq: 120, freqEnd: 95, dur: 0.25, vol: 0.8, tau: 0.08, partials: [[1, 1], [2, 0.4, 0.6], [3, 0.2, 0.4]] }),
    peakTo(bandpass(lowpass(synth({ wave: 'sawtooth', freq: 125, freqEnd: 110, dur: 0.22, vol: 0.5,
      attack: 0.01, decay: 0.06, sustain: 0.4, release: 0.12 }), 900), 250, 900), 0.4),
  ), 0.25), 0.85),
  // 첫 훈화 튜토리얼 학교 종 1.6s — 자작 4음 D5-G5-A5-D6, 사각파(부드럽게 LP) + 한 옥타브 아래 사인.
  'events/stage6SchoolChime': () => (() => {
    const notes = [587, 784, 880, 1175]
    const layers = notes.map((f, i) => {
      const last = i === notes.length - 1
      const dur = last ? 0.52 : 0.4
      return at(mix(
        lowpass(synth({ wave: 'square', freq: f, dur, vol: 0.4, attack: 0.004, decay: 0.12, sustain: 0.35,
          release: last ? 0.3 : 0.2 }), 3200),
        synth({ wave: 'sine', freq: f / 2, dur, vol: 0.18, attack: 0.004, decay: 0.12, sustain: 0.3,
          release: last ? 0.3 : 0.2 }),
      ), i * 0.36)
    })
    return peakTo(trimTo(mix(...layers), 1.6), 0.8)
  })(),
  // 계주 호루라기 0.6s — 짧게 두 번, 3.2kHz 트릴.
  'events/stage6RelayWhistle': () => (() => {
    const blast = (dur, fStart, fEnd, vol) => mix(
      synth({ wave: 'sine', freq: fStart, freqEnd: fEnd, dur, vol, attack: 0.006, decay: 0.03, sustain: 0.9,
        release: 0.04, vibRate: 30, vibDepth: 170, noiseAmt: 0.05, overtones: [{ ratio: 1.5, amp: 0.14 }] }),
      synth({ wave: 'sine', freq: fStart + 120, freqEnd: fEnd + 120, dur, vol: vol * 0.45, attack: 0.006,
        decay: 0.03, sustain: 0.85, release: 0.04, vibRate: 30, vibDepth: 170 }),
    )
    return peakTo(trimTo(mix(
      blast(0.18, 3200, 3200, 0.75),
      at(blast(0.26, 3150, 3260, 0.8), 0.3),
    ), 0.6), 0.85)
  })(),
  // 교가 제창 windup 0.9s — 자작 3음 상행 금관풍 칩튠(G4-C5-E5), 마지막 음 비브라토로 끈다.
  'events/stage6AnthemSting': () => (() => {
    const note = (f, dur, last) => lowpass(mix(
      synth({ wave: 'sawtooth', freq: f, dur, vol: 0.45, attack: 0.025, decay: 0.08, sustain: 0.7,
        release: last ? 0.2 : 0.05, vibRate: last ? 5.5 : 0, vibDepth: last ? 6 : 0 }),
      synth({ wave: 'square', freq: f / 2, dur, vol: 0.14, attack: 0.025, decay: 0.08, sustain: 0.6,
        release: last ? 0.2 : 0.05 }),
    ), 2800)
    return peakTo(trimTo(mix(
      note(392, 0.2, false),
      at(note(523, 0.2, false), 0.2),
      at(note(659, 0.5, true), 0.4),
    ), 0.9), 0.85)
  })(),
  // 정문 개방 0.9s — 철문 미닫이 '드르륵'(22Hz 롤러 덜컹 AM 노이즈) + 끝에 '쿵'.
  'events/stage6GateOpen': () => peakTo(trimTo(mix(
    sweptNoise({ dur: 0.72, from: 1800, to: 900, vol: 0.5, attack: 0.04, release: 0.12, am: 22, amDepth: 0.85 }),
    lowpass(synth({ wave: 'sawtooth', freq: 520, freqEnd: 470, dur: 0.6, vol: 0.05, attack: 0.08, decay: 0.1,
      sustain: 0.6, release: 0.15 }), 1500),
    at(mix(
      strike({ freq: 95, freqEnd: 45, dur: 0.2, vol: 0.85, tau: 0.06, partials: [[1, 1], [2.3, 0.3, 0.4]] }),
      sweptNoise({ dur: 0.05, from: 2500, to: 1000, vol: 0.3, attack: 0.001, release: 0.04 }),
      strike({ freq: 620, dur: 0.18, vol: 0.18, tau: 0.05, partials: [[1, 1], [2.7, 0.4, 0.5]] }),
    ), 0.7),
  ), 0.9), 0.9),

  // ── Stage 6 운동회 순서표 (2026-11-19 soundmini, stage6_fun_plan 항목 2·5) ──────────────
  // 전부 자체 합성. 실존 교내 방송 차임·기존 징글·실제 함성 녹음 미사용. 말소리 없음.
  // 종목 안내 방송 1.15s — 자작 4음 C6-G5-A5-E6(내려갔다 두 번 오르는 윤곽, stage5 하행·학교 종 상행과 다름) 비브라폰풍 종
  // + 확성기 '꽥'(카주풍 사각파 대역) + 짧은 하울링 꼬리. 런타임이 rate 3종(0.94/1/1.06)으로 돌려 같은 판 안 반복을 가린다.
  'events/stage6ProgAnnounce': () => (() => {
    const notes = [1047, 784, 880, 1319]
    const bells = notes.map((f, i) => {
      const last = i === notes.length - 1
      return at(mix(
        strike({ freq: f, dur: last ? 0.5 : 0.36, vol: 0.55, tau: last ? 0.22 : 0.15,
          partials: [[1, 1], [4, 0.12, 0.3], [2.01, 0.1, 0.5]] }),
        synth({ wave: 'sine', freq: f * 1.003, dur: last ? 0.4 : 0.25, vol: 0.12, attack: 0.004, decay: 0.08, sustain: 0.3, release: 0.12,
          vibRate: 5, vibDepth: f * 0.004 }),
      ), i * 0.19)
    })
    const squawk = at(mix(
      peakTo(bandpass(synth({ wave: 'square', freq: 330, freqEnd: 290, dur: 0.16, vol: 0.5, attack: 0.008, decay: 0.04, sustain: 0.8,
        release: 0.05, vibRate: 32, vibDepth: 14, noiseAmt: 0.12 }), 600, 2800), 0.32),
      at(synth({ wave: 'sine', freq: 2700, freqEnd: 3050, dur: 0.2, vol: 0.09, attack: 0.05, decay: 0.03, sustain: 0.9, release: 0.07 }), 0.08),
    ), 0.86)
    return peakTo(trimTo(mix(...bells, squawk), 1.15), 0.8)
  })(),
  // 스탠드 함성 '와아!' 1.1s — 자작 의사 군중: 디튠된 톱니 목소리 22개(180~420Hz, 0~0.12s 엇박 시작, 살짝 올랐다 내림)를
  // /a/ 포먼트 대역(F1 600~1100Hz, F2 1100~1700Hz)에 통과 + 숨·박수 노이즈. 말·단어 없음.
  'events/stage6CrowdCheer': () => (() => {
    const voices = []
    for (let k = 0; k < 22; k += 1) {
      const f = 180 + Math.random() * 240
      const start = Math.random() * 0.12
      const dur = 0.85 + Math.random() * 0.2
      voices.push(at(synth({ wave: 'sawtooth', freq: f, freqEnd: f * (0.92 + Math.random() * 0.06), dur, vol: 0.5,
        attack: 0.09 + Math.random() * 0.06, decay: 0.15, sustain: 0.75, release: 0.35,
        vibRate: 4 + Math.random() * 3, vibDepth: f * 0.02 }), start))
    }
    const choir = mix(...voices)
    return peakTo(trimTo(mix(
      peakTo(bandpass(choir, 600, 1100), 0.6),
      peakTo(bandpass(choir, 1100, 1700), 0.35),
      sweptNoise({ dur: 1.1, from: 2600, to: 1800, vol: 0.22, attack: 0.1, release: 0.45, am: 11, amDepth: 0.5 }),
    ), 1.1), 0.8)
  })(),
  // 북 연타 + 심벌 '두루루루-쾅!' 1.15s — 스네어 롤(70ms→42ms 간격으로 빨라지며 커짐) + 큰북·심벌·스네어 강타.
  'events/stage6DrumRollHit': () => (() => {
    const hits = []
    let t = 0
    let gap = 0.07
    while (t < 0.56) {
      const g = 0.25 + 0.55 * (t / 0.56)
      hits.push(at(mix(
        sweptNoise({ dur: 0.045, from: 6500, to: 2500, vol: 0.5 * g, attack: 0.001, release: 0.035 }),
        strike({ freq: 210, freqEnd: 170, dur: 0.05, vol: 0.25 * g, tau: 0.015 }),
      ), t))
      t += gap
      gap = Math.max(0.042, gap * 0.94)
    }
    const accent = at(mix(
      strike({ freq: 72, freqEnd: 45, dur: 0.35, vol: 0.9, tau: 0.11, partials: [[1, 1], [2, 0.3, 0.5]] }),
      sweptNoise({ dur: 0.08, from: 6000, to: 2500, vol: 0.5, attack: 0.001, release: 0.06 }),
      highpass(sweptNoise({ dur: 0.55, from: 9500, to: 5500, vol: 0.4, attack: 0.002, release: 0.48 }), 3000),
    ), 0.6)
    return peakTo(trimTo(mix(...hits, accent), 1.15), 0.85)
  })(),

  // 슬테라 돌진음 — 2026-11-14 sharkFire가 상어 물기로 바뀌면서, 슬테라가 빌려 쓰던 옛 sharkFire 톱니파 상승음을
  // 이 이름으로 옮겼다. 배포 음원은 옛 sharkFire.ogg/mp3 바이트를 그대로 복사했다(Math.random 노이즈라 재생성하면 달라짐).
  'events/slteraRush': () => mix(
    synth({ wave:'sawtooth', freq:80, freqEnd:400, dur:0.4, vol:0.8,
      attack:0.005, decay:0.12, sustain:0.5, release:0.2, noiseAmt:0.3 }),
    synth({ wave:'noise', freq:1, dur:0.4, vol:0.4, attack:0.005, decay:0.1, sustain:0.4, release:0.15 }),
  ),

  // ── 슬테라 코믹 효과음 5종 (2026-11-15 Terry "부아아아앙!!! … 모든 효과음은 최대한 코믹하게", soundmini) ──
  // 전부 자체 합성(만화 엔진·슬라이드 휘슬·용수철·뿅). 실제 자동차 녹음·기존 게임/만화 음원 복제 없음.
  // 재생 배선 정본: src/components/SlteraEvent.jsx. 재생성은 반드시 ID 하나씩 필터로(slteraRush 바이트 보존).
  // 등장 '붕 붕 부아아아앙!!' 1.2s — 시동 블립 두 번 → 피치가 치솟는 레브(부르르 AM) → 끝에 '펑' 역화.
  'events/slteraEngine': () => {
    const blip = (dur) => engineVoice({
      dur, freqAt: curve([[0, 85], [dur * 0.4, 150], [dur, 105]]),
      ampAt: curve([[0, 0], [0.015, 1], [dur * 0.6, 0.8], [dur, 0]]),
      amRateAt: () => 28, amDepth: 0.5, cutoff: 1800, vol: 0.6,
    })
    const rev = engineVoice({
      dur: 0.86,
      freqAt: curve([[0, 90], [0.1, 150], [0.45, 330], [0.7, 400], [0.86, 420]]),
      ampAt: curve([[0, 0], [0.03, 0.85], [0.5, 1], [0.78, 1], [0.86, 0]]),
      amRateAt: curve([[0, 22], [0.5, 46], [0.86, 60]]), amDepth: 0.45,
      vibRate: 9, vibDepth: 0.02, cutoff: 2600, vol: 0.8,
    })
    return peakTo(trimTo(mix(
      blip(0.11),
      at(blip(0.11), 0.15),
      at(rev, 0.3),
      at(peakTo(bandpass(rev, 650, 1400), 0.3), 0.3),
      at(sweptNoise({ dur: 0.86, from: 400, to: 1400, vol: 0.16, attack: 0.08, release: 0.2 }), 0.3),
      at(mix(
        strike({ freq: 190, freqEnd: 75, dur: 0.1, vol: 0.55, tau: 0.03 }),
        sweptNoise({ dur: 0.05, from: 3000, to: 800, vol: 0.35, attack: 0.001, release: 0.04 }),
      ), 1.1),
    ), 1.22), 0.7)
  },
  // 옆으로 한 바퀴 0.76s — 이륙 '뿅' + 올라갔다 내려오는 슬라이드 휘슬 '휘리릭~' + 11Hz로 도는 바람 '휙휙휙'.
  'events/slteraFlip': () => peakTo(trimTo(mix(
    synth({ wave: 'sine', freq: 300, freqEnd: 900, dur: 0.06, vol: 0.4, attack: 0.002, decay: 0.02, sustain: 0.6, release: 0.025 }),
    at(slideWhistle({
      dur: 0.72,
      freqAt: curve([[0, 520], [0.32, 1500], [0.42, 1560], [0.72, 700]]),
      ampAt: curve([[0, 0], [0.03, 0.9], [0.6, 0.8], [0.72, 0]]),
      vibRate: 7, vibDepth: 0.015, breath: 0.12, vol: 0.6,
    }), 0.03),
    sweptNoise({ dur: 0.7, from: 900, to: 2200, vol: 0.3, attack: 0.05, release: 0.2, am: 11, amDepth: 0.85 }),
  ), 0.76), 0.5),
  // 착지 '쾅-보잉' 0.44s — 만화 쿵(130→55Hz) + 폰 스피커용 몸통 + 짧은 바닥 깨짐 + 용수철 '보잉' 꼬리.
  'events/slteraLand': () => peakTo(trimTo(mix(
    strike({ freq: 130, freqEnd: 55, dur: 0.25, vol: 0.9, tau: 0.07, partials: [[1, 1], [2, 0.35, 0.5], [3, 0.15, 0.3]] }),
    strike({ freq: 260, freqEnd: 150, dur: 0.12, vol: 0.55, tau: 0.035, partials: [[1, 1], [2, 0.3, 0.6]] }),
    sweptNoise({ dur: 0.06, from: 3500, to: 900, vol: 0.4, attack: 0.001, release: 0.045 }),
    at(synth({ wave: 'triangle', freq: 160, freqEnd: 380, dur: 0.36, vol: 0.35, attack: 0.004, decay: 0.08, sustain: 0.45, release: 0.22, vibRate: 24, vibDepth: 55 }), 0.05),
    at(synth({ wave: 'sine', freq: 320, freqEnd: 760, dur: 0.3, vol: 0.12, attack: 0.004, decay: 0.06, sustain: 0.4, release: 0.2, vibRate: 24, vibDepth: 110 }), 0.05),
  ), 0.44), 0.9),
  // 치기 '뻥-통-삑' 0.24s — 통통 튀는 만화 충돌. 150ms 연타로 겹쳐도 뭉개지지 않게 짧고, 80Hz 아래는 깎았다.
  'events/slteraCrash': () => peakTo(trimTo(highpass(mix(
    strike({ freq: 300, freqEnd: 120, dur: 0.12, vol: 0.85, tau: 0.03, partials: [[1, 1], [2.2, 0.35, 0.5]] }),
    strike({ freq: 150, freqEnd: 90, dur: 0.08, vol: 0.35, tau: 0.025 }),
    sweptNoise({ dur: 0.05, from: 4200, to: 1200, vol: 0.45, attack: 0.001, release: 0.04 }),
    at(strike({ freq: 360, freqEnd: 200, dur: 0.08, vol: 0.3, tau: 0.02 }), 0.12),
    at(synth({ wave: 'sine', freq: 1300, freqEnd: 1900, dur: 0.15, vol: 0.22, attack: 0.004, decay: 0.03, sustain: 0.5, release: 0.07, vibRate: 35, vibDepth: 90 }), 0.08),
  ), 80), 0.24), 0.85),
  // 퇴장 급가속 '끼익-쓔우웅—!' 0.95s — 타이어 끽 + 치솟는 레브 + 도플러로 피치·음량이 떨어지며 멀어짐.
  'events/slteraBoost': () => peakTo(trimTo(mix(
    synth({ wave: 'sine', freq: 2300, freqEnd: 2600, dur: 0.2, vol: 0.4, attack: 0.005, decay: 0.05, sustain: 0.7, release: 0.08, vibRate: 38, vibDepth: 140 }),
    sweptNoise({ dur: 0.18, from: 3800, to: 2600, vol: 0.18, attack: 0.005, release: 0.08 }),
    at(engineVoice({
      dur: 0.85,
      freqAt: curve([[0, 140], [0.12, 320], [0.35, 560], [0.45, 580], [0.85, 330]]),
      ampAt: curve([[0, 0], [0.04, 0.8], [0.35, 1], [0.5, 0.85], [0.85, 0]]),
      amRateAt: curve([[0, 30], [0.35, 60], [0.85, 40]]), amDepth: 0.35,
      vibRate: 10, vibDepth: 0.015, cutoff: 3200, vol: 0.8,
    }), 0.06),
    at(sweptNoise({ dur: 0.45, from: 900, to: 2600, vol: 0.22, attack: 0.15, release: 0.05 }), 0.08),
    at(sweptNoise({ dur: 0.42, from: 2600, to: 700, vol: 0.22, attack: 0.02, release: 0.3 }), 0.5),
  ), 0.95), 0.7),

  // ── B03 셔틀런 착지 '쿵' (2026-11-08 Terry "쿵쿵쿵") ───────────────────────────────
  // 0.22s. 저역 쿵(95→42Hz) + 폰 스피커용 180Hz 몸통 + 짧은 바닥 트랜지언트. 홉 간격(≥0.33s)보다 짧다.
  'enemies/b03ShuttleStomp': () => peakTo(trimTo(mix(
    strike({ freq: 95, freqEnd: 42, dur: 0.22, vol: 0.95, tau: 0.07, partials: [[1, 1], [2, 0.3, 0.5], [3, 0.12, 0.3]] }),
    strike({ freq: 180, freqEnd: 110, dur: 0.1, vol: 0.5, tau: 0.035, partials: [[1, 1], [2, 0.35, 0.6]] }),
    sweptNoise({ dur: 0.04, from: 900, to: 300, vol: 0.35, attack: 0.001, release: 0.03 }),
  ), 0.22), 0.9),
  // ── 보스 필살기 업그레이드 16종 (2026-12-05 soundmini, Terry 승인) ──────────────────────────
  // 8-bit 카툰 학교 코미디. 전부 자체 합성(사각·삼각·사인 + 대역 노이즈). 사람 목소리·외부 샘플·기존 게임 음원 없음.
  // 보스 신호는 회피 정보라 sfxRegistry PROTECTED_DANGER_SFX에 들어간다. 길이는 각 정의의 trimTo가 정본.
  // B01 칠판 분필 '끼익' 0.3s — 삼각자 휘두르기 예고. 2.7→3.3kHz 사각파 + 스틱슬립 22Hz 끊김.
  'enemies/b01ChalkScreech': () => (() => {
    const tone = bandpass(synth({ wave: 'square', freq: 2700, freqEnd: 3300, dur: 0.3, vol: 0.5, attack: 0.01,
      decay: 0.05, sustain: 0.85, release: 0.06, vibRate: 38, vibDepth: 240 }), 1800, 6500)
    const grit = sweptNoise({ dur: 0.3, from: 4200, to: 5200, vol: 0.18, attack: 0.01, release: 0.06 })
    const out = mix(tone, grit)
    for (let i = 0; i < out.length; i++) out[i] *= 0.5 + 0.5 * (Math.sin(PI2 * 22 * i / SR) > -0.3 ? 1 : 0.15)
    return peakTo(trimTo(out, 0.3), 0.6)
  })(),
  // B01 나무 자 '딱!' 0.18s — 마른 나무 비조화 부분음 + 클릭 + 보스용 낮은 몸통.
  'enemies/b01RulerWhack': () => peakTo(trimTo(mix(
    strike({ freq: 820, freqEnd: 620, dur: 0.16, vol: 0.8, tau: 0.025, partials: [[1, 1], [2.7, 0.5, 0.5], [4.1, 0.25, 0.3]] }),
    strike({ freq: 180, freqEnd: 110, dur: 0.16, vol: 0.55, tau: 0.04, partials: [[1, 1], [2, 0.3, 0.5]] }),
    sweptNoise({ dur: 0.025, from: 5200, to: 2000, vol: 0.5, attack: 0.001, release: 0.02 }),
  ), 0.18), 0.9),
  // B01 컴퍼스 원 긁기 '슥—' 0.8s — 금속 다리 마찰 노이즈(회전 AM 14Hz) + 희미한 금속 울림.
  'enemies/b01CompassSweep': () => peakTo(trimTo(mix(
    sweptNoise({ dur: 0.8, from: 2200, to: 3600, vol: 0.6, attack: 0.08, release: 0.25, am: 14, amDepth: 0.45 }),
    synth({ wave: 'triangle', freq: 1180, freqEnd: 1320, dur: 0.8, vol: 0.08, attack: 0.1, decay: 0.1, sustain: 0.8, release: 0.3, vibRate: 7, vibDepth: 20 }),
  ), 0.8), 0.6),
  // B01 컴퍼스 바닥 꽂기 '탁' 0.2s — 둔탁한 충격 + 바늘 금속 '팅'.
  'enemies/b01CompassThunk': () => peakTo(trimTo(mix(
    strike({ freq: 260, freqEnd: 140, dur: 0.18, vol: 0.85, tau: 0.035, partials: [[1, 1], [2.2, 0.3, 0.5]] }),
    strike({ freq: 2600, dur: 0.12, vol: 0.18, tau: 0.03, partials: [[1, 1], [2.76, 0.4, 0.5]] }),
    sweptNoise({ dur: 0.03, from: 4000, to: 1500, vol: 0.45, attack: 0.001, release: 0.025 }),
  ), 0.2), 0.88),
  // B02 출석부 들어올리기 '펄럭' 0.25s — 종이 노이즈 두 번(올라가고 내려오는 컷오프) + 60Hz 펄럭임.
  'enemies/b02PageFlip': () => peakTo(trimTo(mix(
    sweptNoise({ dur: 0.09, from: 1800, to: 5000, vol: 0.5, attack: 0.02, release: 0.04, am: 60, amDepth: 0.5 }),
    at(sweptNoise({ dur: 0.12, from: 4500, to: 1500, vol: 0.55, attack: 0.01, release: 0.07, am: 48, amDepth: 0.45 }), 0.1),
  ), 0.25), 0.6),
  // B02 출석부 내리치기 '쾅' 0.45s — 무거운 저역 쿵 + 표지 '팍' + 짧은 잔향. 3타는 런타임에서 rate를 낮춰 재사용.
  'enemies/b02BookSlam': () => peakTo(trimTo(mix(
    strike({ freq: 92, freqEnd: 38, dur: 0.45, vol: 1, tau: 0.11, partials: [[1, 1], [2, 0.3, 0.5], [3, 0.12, 0.3]] }),
    strike({ freq: 210, freqEnd: 120, dur: 0.14, vol: 0.45, tau: 0.035 }),
    sweptNoise({ dur: 0.06, from: 3200, to: 900, vol: 0.55, attack: 0.001, release: 0.05 }),
    at(sweptNoise({ dur: 0.3, from: 1400, to: 500, vol: 0.08, attack: 0.01, release: 0.25 }), 0.04),
  ), 0.45), 0.95),
  // B02 출석 호명 '삑삑삐-' 0.4s — 사각파 3음(B5·B5·E6), 목소리 없음.
  'enemies/b02RollCallBeep': () => peakTo(trimTo(mix(
    synth({ wave: 'square', freq: 988, dur: 0.07, vol: 0.4, attack: 0.003, decay: 0.02, sustain: 0.8, release: 0.015 }),
    at(synth({ wave: 'square', freq: 988, dur: 0.07, vol: 0.4, attack: 0.003, decay: 0.02, sustain: 0.8, release: 0.015 }), 0.12),
    at(synth({ wave: 'square', freq: 1319, dur: 0.14, vol: 0.42, attack: 0.003, decay: 0.03, sustain: 0.8, release: 0.04 }), 0.24),
  ), 0.4), 0.4),
  // B03 체육 호루라기 '삐익' 0.5s — 콩 호루라기 트릴(진폭 48Hz 떨림) + 끝 피치 올림.
  // S6 stage6RelayWhistle(3.2kHz, FM 비브라토 끊어 불기 여러 번)과 달리 낮은 2.3kHz 한 번 + AM 트릴이다.
  'enemies/b03Whistle': () => (() => {
    const out = mix(
      synth({ wave: 'sine', freq: 2250, freqEnd: 2550, dur: 0.5, vol: 0.6, attack: 0.008, decay: 0.04, sustain: 0.9, release: 0.07,
        noiseAmt: 0.06, overtones: [{ ratio: 2, amp: 0.12 }] }),
      synth({ wave: 'square', freq: 1125, freqEnd: 1275, dur: 0.5, vol: 0.06, attack: 0.008, decay: 0.04, sustain: 0.9, release: 0.07 }),
    )
    for (let i = 0; i < out.length; i++) out[i] *= 0.62 + 0.38 * Math.sin(PI2 * 48 * i / SR)
    return peakTo(trimTo(out, 0.5), 0.6)
  })(),
  // B03 피구공 던지기 '휙-뽕(-뽕)' 0.65s — 휙 스윕 + 고무공 삼각파 '뽕' 두 번(두 번째는 작게).
  'enemies/b03DodgeballThrow': () => (() => {
    const boing = (vol) => synth({ wave: 'triangle', freq: 150, freqEnd: 300, dur: 0.14, vol, attack: 0.003, decay: 0.05, sustain: 0.4, release: 0.06, vibRate: 22, vibDepth: 25 })
    return peakTo(trimTo(mix(
      sweptNoise({ dur: 0.18, from: 600, to: 2400, vol: 0.45, attack: 0.08, release: 0.06 }),
      at(boing(0.75), 0.2),
      at(sweptNoise({ dur: 0.02, from: 1500, to: 600, vol: 0.3, attack: 0.001, release: 0.015 }), 0.2),
      at(boing(0.35), 0.45),
    ), 0.65), 0.8)
  })(),
  // B04 기름 '치익' 0.6s — 고역 노이즈 + 무작위 탁탁 튀김(시드 고정 LCG라 재생성해도 같은 위치).
  'enemies/b04PanSizzle': () => (() => {
    const base = sweptNoise({ dur: 0.6, from: 5500, to: 7000, vol: 0.4, attack: 0.02, release: 0.2 })
    let seed = 12345
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
    for (let k = 0; k < 16; k++) {
      const s0 = Math.floor(rnd() * 0.5 * SR)
      const len = Math.floor(SR * 0.004)
      for (let j = 0; j < len && s0 + j < base.length; j++) base[s0 + j] += (rnd() * 2 - 1) * 0.6 * (1 - j / len)
    }
    return peakTo(trimTo(highpass(base, 1500), 0.6), 0.75)
  })(),
  // B04 프라이팬 '탕!' 0.5s — 철판 비조화 부분음 + 저역 몸통 + 클릭.
  'enemies/b04PanBang': () => peakTo(trimTo(mix(
    strike({ freq: 520, dur: 0.5, vol: 0.75, tau: 0.16, partials: [[1, 1], [1.59, 0.7, 0.8], [2.13, 0.5, 0.6], [2.92, 0.35, 0.5], [4.1, 0.2, 0.3]] }),
    strike({ freq: 140, freqEnd: 70, dur: 0.18, vol: 0.6, tau: 0.04 }),
    sweptNoise({ dur: 0.02, from: 6000, to: 2500, vol: 0.5, attack: 0.001, release: 0.015 }),
  ), 0.5), 0.92),
  // B05 마이크 훈화 파동 '웅' 0.45s — 낮은 확성 험(톱니 110→95Hz 대역 200~900 + 55Hz 저역), 6Hz 맥동.
  // stage6MicFeedback(2.4kHz 하울링 '삐-')과 정반대 대역이라 섞이지 않는다.
  'enemies/b05WaveHum': () => (() => {
    const out = mix(
      peakTo(bandpass(synth({ wave: 'sawtooth', freq: 110, freqEnd: 95, dur: 0.45, vol: 0.6, attack: 0.08, decay: 0.1, sustain: 0.8, release: 0.15 }), 200, 900), 0.6),
      synth({ wave: 'sine', freq: 55, freqEnd: 48, dur: 0.45, vol: 0.35, attack: 0.06, decay: 0.1, sustain: 0.8, release: 0.15 }),
    )
    for (let i = 0; i < out.length; i++) out[i] *= 0.75 + 0.25 * Math.sin(PI2 * 6 * i / SR)
    return peakTo(trimTo(out, 0.45), 0.8)
  })(),
  // B11 학원 승합차 '빵!' + 지나가는 '쉬익' 0.9s — 494/622Hz 짧은 경적(b11BusCall 415/523, stage7BusHorn과 다른 음),
  // 통과하며 피치가 살짝 내려가고 노이즈가 차올랐다 빠진다.
  'enemies/b11VanHorn': () => (() => {
    const dur = 0.22
    const n = Math.floor(SR * dur)
    const horn = new Float32Array(n)
    const ph = [0, 0]
    for (let i = 0; i < n; i++) {
      const t = i / SR
      const bend = 1 - 0.05 * Math.max(0, (t - 0.1) / 0.12)
      let s = 0
      ;[494, 622].forEach((f, k) => { ph[k] += (f * bend) / SR; const p = ph[k] % 1; s += 0.6 * (2 * p - 1) + 0.4 * (p < 0.5 ? 1 : -1) })
      horn[i] = s * Math.min(1, t / 0.006) * Math.min(1, (dur - t) / 0.04)
    }
    const whoosh = sweptNoise({ dur: 0.65, from: 700, to: 2600, vol: 0.5, attack: 0.3, release: 0.3 })
    for (let i = 0; i < whoosh.length; i++) { const t = i / SR; whoosh[i] *= 0.3 + 0.7 * Math.exp(-Math.pow((t - 0.32) / 0.16, 2)) }
    return peakTo(trimTo(mix(louden(peakTo(lowpass(horn, 3500), 1), 1.8, 0.8), at(whoosh, 0.2)), 0.9), 0.85)
  })(),
  // B11 빨간펜 채점 '슥슥' 0.34s — 두 번 긋기(두 번째가 조금 높고 짧다), 펜촉 80Hz 떨림.
  'enemies/b11GradingScratch': () => peakTo(trimTo(mix(
    sweptNoise({ dur: 0.13, from: 2500, to: 4200, vol: 0.55, attack: 0.02, release: 0.05, am: 80, amDepth: 0.5 }),
    at(sweptNoise({ dur: 0.11, from: 3000, to: 5000, vol: 0.55, attack: 0.015, release: 0.05, am: 90, amDepth: 0.5 }), 0.18),
  ), 0.34), 0.6),
  // B11 빨간펜 '뽁!' 터짐 0.3s — 상승 사인 '뽁' + 짧은 노이즈 터짐 + 사각파 반짝 두 음.
  'enemies/b11RedPenPop': () => peakTo(trimTo(mix(
    synth({ wave: 'sine', freq: 500, freqEnd: 1500, dur: 0.06, vol: 0.75, attack: 0.002, decay: 0.02, sustain: 0.6, release: 0.03 }),
    sweptNoise({ dur: 0.08, from: 3500, to: 1200, vol: 0.4, attack: 0.001, release: 0.06 }),
    at(synth({ wave: 'square', freq: 1568, dur: 0.06, vol: 0.18, attack: 0.002, decay: 0.02, sustain: 0.6, release: 0.03 }), 0.07),
    at(synth({ wave: 'square', freq: 2093, dur: 0.09, vol: 0.16, attack: 0.002, decay: 0.02, sustain: 0.6, release: 0.05 }), 0.13),
  ), 0.3), 0.8),
  // B12 확성기 호객 '떨-이-요!' 칩튠 근사 0.62s — 사각파 세 음절(660·880·740→620 꺾기), 확성기 대역(500~3000Hz)
  // + 약한 포화. 음절 윤곽만 흉내 낸 악기음이고 사람 목소리·발음 합성 없음. Stage 8(다른 세션) 사용분.
  'enemies/b12MegaphoneCall': () => (() => {
    const note = (freq, freqEnd, dur, t0) => at(synth({ wave: 'square', freq, freqEnd, dur, vol: 0.5, attack: 0.004, decay: 0.03, sustain: 0.85, release: 0.03, vibRate: 9, vibDepth: freq * 0.01 }), t0)
    const body = mix(
      note(660, 660, 0.12, 0), note(880, 870, 0.1, 0.14), note(740, 620, 0.32, 0.27),
      sweptNoise({ dur: 0.015, from: 3000, to: 1500, vol: 0.25, attack: 0.001, release: 0.01 }),
    )
    return peakTo(trimTo(louden(peakTo(bandpass(body, 500, 3000), 1), 1.6, 0.9), 0.62), 0.42)
  })(),

  // ── 신규 좀비 행동·사망 개그 21종 (2026-11-14 soundmini, Terry "각종 재미있는 효과음 모두 적용해") ──
  // 전부 자체 합성(용수철·휙·끽·슬픈 트롬본·소품 소리). 기존 게임/만화 음원·실존 멜로디 복제 없음.
  // 런타임 배정·간격 정본: src/lib/enemyAbilitySfx.js. 한 음원을 종마다 다른 피치(rate)로 나눠 쓴다.
  // 용수철 '뾰잉' 0.2s — 예고(신규 근접 12종·E55·E58). 빠른 비브라토가 스프링 떨림이다.
  'enemies/gagWindup': () => peakTo(trimTo(mix(
    synth({ wave: 'triangle', freq: 200, freqEnd: 520, dur: 0.2, vol: 0.6, attack: 0.004, decay: 0.06, sustain: 0.6, release: 0.08, vibRate: 26, vibDepth: 45 }),
    synth({ wave: 'sine', freq: 400, freqEnd: 1040, dur: 0.16, vol: 0.2, attack: 0.004, decay: 0.05, sustain: 0.4, release: 0.06, vibRate: 26, vibDepth: 80 }),
  ), 0.2), 0.8),
  // 휙 0.24s — 돌진·휘두르기. 상승 노이즈 스윕 + 아래로 떨어지는 몸통 사인.
  'enemies/gagSwoosh': () => peakTo(trimTo(mix(
    sweptNoise({ dur: 0.24, from: 500, to: 2800, vol: 0.7, attack: 0.1, release: 0.1 }),
    synth({ wave: 'sine', freq: 320, freqEnd: 150, dur: 0.2, vol: 0.12, attack: 0.05, decay: 0.05, sustain: 0.5, release: 0.08 }),
  ), 0.24), 0.8),
  // 운동화 '끽' 0.14s — 옆걸음·셔틀런. 2kHz대 떨리는 고음 + 고무 마찰 노이즈.
  'enemies/gagSneakerSqueak': () => peakTo(trimTo(mix(
    synth({ wave: 'sine', freq: 1750, freqEnd: 2300, dur: 0.14, vol: 0.5, attack: 0.01, decay: 0.03, sustain: 0.8, release: 0.04, vibRate: 45, vibDepth: 120 }),
    synth({ wave: 'square', freq: 1750, freqEnd: 2300, dur: 0.14, vol: 0.06, attack: 0.01, decay: 0.03, sustain: 0.6, release: 0.04, vibRate: 45, vibDepth: 120 }),
    sweptNoise({ dur: 0.12, from: 3500, to: 2500, vol: 0.12, attack: 0.01, release: 0.05 }),
  ), 0.14), 0.75),
  // 슬픈 트롬본 0.62s — 신규 근접 12종 사망 개그. 두 음(D4 → C4가 G3까지 미끄러짐), 마지막 음 떨림.
  'enemies/gagWahWah': () => (() => {
    const horn = (freq, freqEnd, dur, vib) => lowpass(mix(
      synth({ wave: 'sawtooth', freq, freqEnd, dur, vol: 0.5, attack: 0.03, decay: 0.06, sustain: 0.75, release: 0.08, vibRate: vib ? 6 : 0, vibDepth: vib ? 7 : 0 }),
      synth({ wave: 'square', freq: freq / 2, freqEnd: freqEnd / 2, dur, vol: 0.12, attack: 0.03, decay: 0.06, sustain: 0.6, release: 0.08 }),
    ), 1600)
    return peakTo(trimTo(mix(
      horn(294, 290, 0.2, false),
      at(horn(262, 196, 0.4, true), 0.22),
    ), 0.62), 0.8)
  })(),
  // 던지기 '휙' 0.16s — 지우개·우유갑·분필 투척.
  'enemies/gagToss': () => peakTo(trimTo(mix(
    sweptNoise({ dur: 0.16, from: 900, to: 3500, vol: 0.6, attack: 0.03, release: 0.08 }),
    synth({ wave: 'sine', freq: 600, freqEnd: 1200, dur: 0.12, vol: 0.12, attack: 0.01, decay: 0.03, sustain: 0.5, release: 0.05 }),
  ), 0.16), 0.75),
  // 물 '철퍽' 0.32s — 양동이·배수구·물덩이 착지.
  'enemies/gagSplash': () => peakTo(trimTo(mix(
    sweptNoise({ dur: 0.32, from: 3200, to: 600, vol: 0.6, attack: 0.004, release: 0.22, am: 30, amDepth: 0.5 }),
    synth({ wave: 'sine', freq: 420, freqEnd: 140, dur: 0.12, vol: 0.3, attack: 0.002, decay: 0.04, sustain: 0.4, release: 0.06 }),
  ), 0.32), 0.8),
  // 공 '퍽-뵹' 0.2s — 배구·야구·술래 터치.
  'enemies/gagBallThwack': () => peakTo(trimTo(mix(
    strike({ freq: 180, freqEnd: 90, dur: 0.12, vol: 0.8, tau: 0.035 }),
    sweptNoise({ dur: 0.04, from: 4000, to: 1500, vol: 0.35, attack: 0.001, release: 0.03 }),
    at(synth({ wave: 'sine', freq: 300, freqEnd: 520, dur: 0.12, vol: 0.18, attack: 0.005, decay: 0.04, sustain: 0.4, release: 0.06, vibRate: 22, vibDepth: 30 }), 0.05),
  ), 0.2), 0.8),
  // 합창 '라' 0.22s — 의사 음성(포먼트 /a/ 대역). E51 음표·E70 술래 부르기.
  'enemies/gagChoirLa': () => peakTo(trimTo(mix(
    peakTo(bandpass(synth({ wave: 'sawtooth', freq: 480, freqEnd: 523, dur: 0.22, vol: 0.6, attack: 0.025, decay: 0.05, sustain: 0.75, release: 0.08, vibRate: 5.5, vibDepth: 6 }), 650, 1300), 0.6),
    peakTo(bandpass(synth({ wave: 'sawtooth', freq: 480, freqEnd: 523, dur: 0.22, vol: 0.4, attack: 0.025, decay: 0.05, sustain: 0.7, release: 0.08 }), 1050, 1500), 0.25),
    synth({ wave: 'sine', freq: 523, dur: 0.22, vol: 0.15, attack: 0.025, decay: 0.05, sustain: 0.7, release: 0.08 }),
  ), 0.22), 0.75),
  // 물약 '뽀글' 0.26s — 기포 세 방울(빠른 상승 사인).
  'enemies/gagPotionBlorp': () => peakTo(trimTo(mix(
    synth({ wave: 'sine', freq: 300, freqEnd: 900, dur: 0.05, vol: 0.6, attack: 0.002, decay: 0.02, sustain: 0.6, release: 0.02 }),
    at(synth({ wave: 'sine', freq: 380, freqEnd: 1100, dur: 0.045, vol: 0.5, attack: 0.002, decay: 0.02, sustain: 0.6, release: 0.02 }), 0.08),
    at(synth({ wave: 'sine', freq: 260, freqEnd: 800, dur: 0.06, vol: 0.55, attack: 0.002, decay: 0.02, sustain: 0.6, release: 0.025 }), 0.17),
  ), 0.26), 0.75),
  // 물감 '철썩' 0.2s.
  'enemies/gagPaintSplat': () => peakTo(trimTo(mix(
    sweptNoise({ dur: 0.2, from: 2500, to: 400, vol: 0.6, attack: 0.001, release: 0.15 }),
    strike({ freq: 140, freqEnd: 70, dur: 0.1, vol: 0.4, tau: 0.03 }),
  ), 0.2), 0.8),
  // 확성기 '뿌왕' 0.32s — 카주풍 부저(사각파 + 대역 필터 + 버즈 노이즈).
  'enemies/gagMegaphone': () => peakTo(trimTo(bandpass(mix(
    synth({ wave: 'square', freq: 233, freqEnd: 208, dur: 0.32, vol: 0.5, attack: 0.015, decay: 0.05, sustain: 0.8, release: 0.08, vibRate: 6, vibDepth: 8, noiseAmt: 0.1 }),
    synth({ wave: 'sawtooth', freq: 466, freqEnd: 416, dur: 0.32, vol: 0.2, attack: 0.015, decay: 0.05, sustain: 0.7, release: 0.08, vibRate: 6, vibDepth: 16 }),
  ), 500, 2600), 0.32), 0.75),
  // 반짝 상승 4음 0.3s — 보건실 회복·학생회 방패(적 버프).
  'enemies/gagBuffSparkle': () => peakTo(trimTo(mix(
    ...[1047, 1319, 1568, 2093].map((f, k) => at(strike({ freq: f, dur: 0.14, vol: 0.45, tau: 0.05, partials: [[1, 1], [2, 0.2, 0.5]] }), k * 0.05)),
  ), 0.3), 0.7),
  // 종이 '착' 0.09s — 출석카드·시험지·종이비행기.
  'enemies/gagCardFlick': () => peakTo(trimTo(mix(
    sweptNoise({ dur: 0.06, from: 6000, to: 2500, vol: 0.6, attack: 0.001, release: 0.04 }),
    strike({ freq: 1500, dur: 0.03, vol: 0.2, tau: 0.008 }),
  ), 0.09), 0.7),
  // 줄 '휘리릭' 0.3s — 줄넘기·부메랑 자·지구본 회전(진폭 18Hz 흔들림).
  'enemies/gagRopeWhirr': () => peakTo(trimTo(
    sweptNoise({ dur: 0.3, from: 800, to: 1900, vol: 0.6, attack: 0.04, release: 0.1, am: 18, amDepth: 0.8 }),
  0.3), 0.75),
  // 식판 '쨍그랑' 0.32s — 비조화 금속 부분음 세 번.
  'enemies/gagTrayClatter': () => peakTo(trimTo(mix(
    strike({ freq: 620, dur: 0.3, vol: 0.5, tau: 0.07, partials: [[1, 1], [2.76, 0.6, 0.6], [5.4, 0.4, 0.4], [8.9, 0.2, 0.3]] }),
    at(strike({ freq: 540, dur: 0.2, vol: 0.4, tau: 0.05, partials: [[1, 1], [2.76, 0.5, 0.6], [5.4, 0.3, 0.4]] }), 0.09),
    at(strike({ freq: 700, dur: 0.14, vol: 0.25, tau: 0.04, partials: [[1, 1], [2.76, 0.5, 0.6]] }), 0.17),
    sweptNoise({ dur: 0.06, from: 5000, to: 2500, vol: 0.25, attack: 0.001, release: 0.05 }),
  ), 0.32), 0.75),
  // 분필가루 '풀썩' 0.26s.
  'enemies/gagChalkPuff': () => peakTo(trimTo(mix(
    sweptNoise({ dur: 0.26, from: 1800, to: 500, vol: 0.6, attack: 0.02, release: 0.18 }),
    strike({ freq: 110, freqEnd: 70, dur: 0.1, vol: 0.25, tau: 0.04 }),
  ), 0.26), 0.75),
  // 플라나리아 '쭈왑-뽁' 0.3s — 끈적한 상승음 + 끝에 팝.
  'enemies/gagSplitSquelch': () => peakTo(trimTo(mix(
    synth({ wave: 'sine', freq: 180, freqEnd: 520, dur: 0.22, vol: 0.45, attack: 0.01, decay: 0.05, sustain: 0.7, release: 0.05, vibRate: 30, vibDepth: 40 }),
    lowpass(sweptNoise({ dur: 0.22, from: 900, to: 1400, vol: 0.35, attack: 0.02, release: 0.06, am: 30, amDepth: 0.7 }), 1800),
    at(strike({ freq: 700, freqEnd: 300, dur: 0.07, vol: 0.5, tau: 0.02 }), 0.22),
  ), 0.3), 0.8),
  // 도미노 '딱' 0.08s — 나무 패. 연쇄로 여러 번 울린다.
  'enemies/gagDominoClack': () => peakTo(trimTo(mix(
    strike({ freq: 1100, dur: 0.08, vol: 0.6, tau: 0.012, partials: [[1, 1], [2.3, 0.4, 0.6]] }),
    sweptNoise({ dur: 0.02, from: 4000, to: 2500, vol: 0.3, attack: 0.001, release: 0.015 }),
  ), 0.08), 0.75),
  // 순간이동 '뿅' 0.18s.
  'enemies/gagBlinkPop': () => peakTo(trimTo(mix(
    synth({ wave: 'sine', freq: 400, freqEnd: 1600, dur: 0.12, vol: 0.6, attack: 0.003, decay: 0.04, sustain: 0.6, release: 0.05 }),
    synth({ wave: 'square', freq: 200, freqEnd: 800, dur: 0.12, vol: 0.08, attack: 0.003, decay: 0.04, sustain: 0.5, release: 0.05 }),
    at(strike({ freq: 1600, dur: 0.06, vol: 0.2, tau: 0.02 }), 0.11),
  ), 0.18), 0.75),
  // 우유갑 '펑' 0.25s — 터짐 + 짧은 물 튐 꼬리.
  'enemies/gagCartonPop': () => peakTo(trimTo(mix(
    strike({ freq: 220, freqEnd: 80, dur: 0.12, vol: 0.7, tau: 0.05 }),
    sweptNoise({ dur: 0.06, from: 3500, to: 800, vol: 0.45, attack: 0.001, release: 0.05 }),
    at(sweptNoise({ dur: 0.15, from: 2000, to: 700, vol: 0.18, attack: 0.01, release: 0.12 }), 0.08),
  ), 0.25), 0.8),
  // 소품 '와르르 딸그락' 0.32s — 학용품이 떨어지는 작은 딸깍 네 번.
  'enemies/gagPropClatter': () => peakTo(trimTo(mix(
    ...[[900, 0], [1300, 0.06], [700, 0.13], [1100, 0.2]].map(([f, t]) => at(mix(
      strike({ freq: f, dur: 0.06, vol: 0.5, tau: 0.016, partials: [[1, 1], [2.4, 0.35, 0.5]] }),
      sweptNoise({ dur: 0.015, from: 4500, to: 2500, vol: 0.18, attack: 0.001, release: 0.01 }),
    ), t)),
  ), 0.32), 0.75),
  // 물기 '앙-딱' 0.18s (2026-11-17 soundmini) — E91 교과서 미믹·E98 대식가. 기존 물기 음원(inuconBite)은 동료 강아지 소리라
  // 적 물기에 쓰면 오해를 부른다. 턱 몸통(260→120Hz) + 이빨 딱 두 번(노이즈 클릭 + 나무 같은 비조화 타격).
  'enemies/gagChomp': () => peakTo(trimTo(mix(
    strike({ freq: 260, freqEnd: 120, dur: 0.13, vol: 0.7, tau: 0.035, partials: [[1, 1], [2, 0.4, 0.5]] }),
    sweptNoise({ dur: 0.025, from: 3800, to: 1600, vol: 0.35, attack: 0.001, release: 0.02 }),
    at(strike({ freq: 900, dur: 0.06, vol: 0.4, tau: 0.012, partials: [[1, 1], [2.3, 0.4, 0.6]] }), 0.07),
    at(sweptNoise({ dur: 0.02, from: 4200, to: 2200, vol: 0.25, attack: 0.001, release: 0.015 }), 0.07),
  ), 0.18), 0.8),

  // ── 크리스마스 썰매 산타(XSL) 등장 방울 (2026-11-29 Terry "차임벨 소리", soundmini) ─────────────
  // 썰매 방울 흔들기 1.2s — 작은 구형 방울(2.1~3.6kHz, 비조화 부분음 1·1.49·2.32·3.1) 여러 개가
  // 6번 흔들림(0.15s 간격)마다 30ms 안에 흩어져 울리고, 흔들 때마다 작아지며 마지막 울림이 꼬리로 남는다.
  // 방울 사이 '찰랑' 노이즈(대역 4~9kHz)를 얹는다. 타이밍·음높이는 고정 시드(재현 가능), 노이즈만 Math.random.
  // 실존 캐럴·징글 선율 미사용(음정 없는 방울 흔들기). 밝은 고역이라 피크를 0.62로 낮춘다.
  'events/santaSleighBells': () => (() => {
    let seed = 0x5a17a
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
    const bellFreqs = [2100, 2460, 2780, 3150, 3600]
    const shakes = [1, 0.86, 0.74, 0.6, 0.46, 0.32]
    const layers = []
    shakes.forEach((amp, s) => {
      const t0 = s * 0.15
      const hits = 5 + Math.floor(rnd() * 3)
      for (let h = 0; h < hits; h += 1) {
        const f = bellFreqs[Math.floor(rnd() * bellFreqs.length)] * (0.985 + rnd() * 0.03)
        const last = s === shakes.length - 1
        layers.push(at(strike({ freq: f, dur: last ? 0.42 : 0.26, vol: amp * (0.5 + rnd() * 0.5), tau: last ? 0.11 : 0.06,
          partials: [[1, 1], [1.49, 0.45, 0.7], [2.32, 0.3, 0.5], [3.1, 0.15, 0.35]] }), t0 + rnd() * 0.03))
      }
      layers.push(at(peakTo(bandpass(sweptNoise({ dur: 0.07, from: 9000, to: 5000, vol: 0.5, attack: 0.002, release: 0.05 }),
        4000, 9000), 0.18 * amp), t0))
    })
    // 방울은 순간 피크만 크고 평균이 낮다(-25dBFS). louden() 소프트 리미터로 피크만 눌러 평균을 다른 이벤트음 쪽으로 올린다.
    return peakTo(louden(peakTo(trimTo(mix(...layers), 1.2), 1), 2.6, 0.7), 0.62)
  })(),

  // ── Stage 7 노란 학원 버스(H07) + B11 학원 원장 (2026-12-01 Terry "다 만들어", soundmini) ─────────
  // 전부 자체 합성. 실제 차량 녹음·기존 게임 음원 복제 없음. 재생 배선 정본: src/lib/stage7BusSfx.js.
  // 예고 경적 1.1s — 큰 차 전기 경적(두 음 277/349Hz 장3도, 톱니+사각)을 '빠앙- 빠아아앙' 두 번.
  // 진동판 버즈(31Hz AM)와 소프트 리미터로 나팔처럼 찢어지는 맛을 준다. 피해가 있는 예고라 또렷하게.
  'events/stage7BusHorn': () => (() => {
    const honk = (dur, swell) => {
      const n = Math.floor(SR * dur)
      const out = new Float32Array(n)
      const ph = [0, 0]
      for (let i = 0; i < n; i++) {
        const t = i / SR
        const scoop = 1 - 0.035 * Math.exp(-t / 0.03) // 누르는 순간 음이 살짝 올라붙는다
        let s = 0
        ;[277, 349].forEach((f, k) => {
          ph[k] += (f * scoop) / SR
          const p = ph[k] % 1
          s += 0.6 * (2 * p - 1) + 0.4 * (p < 0.5 ? 1 : -1)
        })
        const buzz = 1 - 0.18 * (0.5 + 0.5 * Math.sin(PI2 * 31 * t))
        const atk = Math.min(1, t / 0.012)
        const rel = Math.min(1, (dur - t) / 0.04)
        const sw = swell ? 0.85 + 0.15 * Math.min(1, t / 0.25) : 1
        out[i] = s * buzz * atk * rel * sw
      }
      const body = lowpass(lowpass(out, 3200), 4200)
      return louden(peakTo(mix(body, peakTo(bandpass(out, 900, 2400), 0.45)), 1), 1.5, 0.9)
    }
    return peakTo(trimTo(mix(honk(0.26, false), at(honk(0.7, true), 0.38)), 1.1), 0.5)
  })(),
  // 주행 통과 3.2s — 디젤 엔진(62Hz '부르르' + 몸통 대역)과 노면 소음이 다가와 가운데(1.55s, 도로 버스가
  // 맵 중앙을 지나는 시점)에서 가장 크고, 도플러로 음이 반음 넘게 떨어지며 멀어진다. 가운데 '쉭' 바람.
  // 도로 통과 시간(약 3.1s)에 맞춘 길이 — 보스 세로 버스(약 4.75s)는 런타임이 rate를 낮춰 늘린다.
  'events/stage7BusPass': () => (() => {
    const dur = 3.2
    const tc = 1.55
    const doppler = (t) => 1 + 0.07 * -Math.tanh((t - tc) / 0.28)
    const near = (t) => 0.18 + 0.82 / (1 + Math.pow((t - tc) / 0.55, 2))
    const fade = (t) => Math.min(1, t / 0.25) * Math.min(1, (dur - t) / 0.35)
    const amp = (t) => near(t) * fade(t)
    const engine = engineVoice({
      dur, freqAt: (t) => 62 * doppler(t), ampAt: amp,
      amRateAt: (t) => 31 * doppler(t), amDepth: 0.55, cutoff: 1100, vol: 0.8,
    })
    const growl = engineVoice({
      dur, freqAt: (t) => 124 * doppler(t), ampAt: (t) => amp(t) * near(t),
      amRateAt: (t) => 31 * doppler(t), amDepth: 0.4, cutoff: 1800, vol: 0.5,
    })
    const road = sweptNoise({ dur, from: 500, to: 900, vol: 0.5, attack: 0.25, release: 0.35 })
    for (let i = 0; i < road.length; i++) road[i] *= near(i / SR)
    const whoosh = at(sweptNoise({ dur: 0.7, from: 2600, to: 700, vol: 0.4, attack: 0.25, release: 0.3 }), tc - 0.35)
    // mix()는 Math.max(...배열)이라 3초가 넘는 음에서 호출 스택이 터진다 — 여기서는 직접 더한다(peakTo가 정규화).
    const layers = [engine, peakTo(bandpass(growl, 250, 900), 0.4), peakTo(road, 0.35), whoosh]
    const sum = new Float32Array(Math.floor(SR * dur))
    for (const layer of layers) for (let i = 0; i < Math.min(sum.length, layer.length); i++) sum[i] += layer[i]
    return peakTo(sum, 0.72)
  })(),
  // B11 학원 원장 로비 쇼타임 '차량 호출!' 0.85s — 원장의 손종 '딸랑딸랑'(놋쇠 종 1.3kHz 비조화 부분음 세 번)
  // 뒤에 높고 짧은 '빵빵!'(415/523Hz, 인게임 예고 경적보다 높고 짧아 헷갈리지 않는다).
  'enemies/b11BusCall': () => (() => {
    const ring = (t0, amp) => at(strike({ freq: 1320, dur: 0.3, vol: amp, tau: 0.09,
      partials: [[1, 1], [2.43, 0.45, 0.6], [3.87, 0.25, 0.4], [5.1, 0.12, 0.3]] }), t0)
    const toot = (t0) => {
      const dur = 0.13
      const n = Math.floor(SR * dur)
      const out = new Float32Array(n)
      const ph = [0, 0]
      for (let i = 0; i < n; i++) {
        const t = i / SR
        let s = 0
        ;[415, 523].forEach((f, k) => { ph[k] += f / SR; const p = ph[k] % 1; s += 0.6 * (2 * p - 1) + 0.4 * (p < 0.5 ? 1 : -1) })
        out[i] = s * Math.min(1, t / 0.008) * Math.min(1, (dur - t) / 0.03)
      }
      return at(louden(peakTo(lowpass(lowpass(out, 3800), 5000), 1), 2, 0.85), t0)
    }
    return peakTo(trimTo(mix(ring(0, 0.8), ring(0.09, 0.7), ring(0.18, 0.6), toot(0.42), toot(0.62)), 0.85), 0.85)
  })(),

  // ── 버스 질주판(스8 클리어 뒤 마을버스 기사 아저씨, 45초 보너스 판) (2026-12-12 Terry 「버스기사 아저씨 만들어 로자리를 태우고
  // 필드를 쓸면서 좀비를 마구 치어 죽이는 판」, soundmini) ──
  // 전부 자체 합성(실제 차량·사람 녹음, 기존 게임 음원 복제 없음). 배정·간격 정본: src/lib/busRampageAudio.js.
  // 엔진 루프는 파일이 아니다 — src/lib/busRampageAudio.js가 판 시작에 1초짜리 루프를 직접 합성해 속도에 따라 재생 속도를 바꾼다.
  // 출발 경적 '빵빵!' 0.45s — 손님 태우고 떠나는 짧고 밝은 두 번(370/466Hz 장3도, 톱니+사각, 37Hz 진동판 버즈).
  // 스7 예고 경적(stage7BusHorn 277/349Hz, 두 번째가 긴 '빠앙- 빠아아앙' = 위험 신호)과 B11 '빵빵'(415/523Hz + 손종)과 음높이·모양이 다르다.
  'events/busRampageHorn': () => (() => {
    const honk = (dur) => {
      const n = Math.floor(SR * dur)
      const out = new Float32Array(n)
      const ph = [0, 0]
      for (let i = 0; i < n; i++) {
        const t = i / SR
        const scoop = 1 - 0.03 * Math.exp(-t / 0.02)
        let s = 0
        ;[370, 466].forEach((f, k) => {
          ph[k] += (f * scoop) / SR
          const p = ph[k] % 1
          s += 0.6 * (2 * p - 1) + 0.4 * (p < 0.5 ? 1 : -1)
        })
        const buzz = 1 - 0.15 * (0.5 + 0.5 * Math.sin(PI2 * 37 * t))
        out[i] = s * buzz * Math.min(1, t / 0.008) * Math.min(1, (dur - t) / 0.03)
      }
      return louden(peakTo(mix(lowpass(lowpass(out, 3600), 4800), peakTo(bandpass(out, 900, 2600), 0.4)), 1), 1.6, 0.9)
    }
    return peakTo(trimTo(mix(honk(0.15), at(honk(0.24), 0.21)), 0.45), 0.5)
  })(),
  // 타는 곳·종점 '딩동-치익 덜컥' 1.02s — 버스 안 전자 차임 두 음(1047→831Hz, 사인 + 약한 3배음 = 8비트 삑 맛) 뒤에
  // 공기 문 '치익'(2~6kHz 대역 노이즈가 빠르게 차고 천천히 빠짐)과 접이문 '덜컥'(나무/철 혼합 160Hz 비조화). 태울 때와 내릴 때 같은 소리.
  // 스8 세일 끝 '딩-동'(784→587Hz 놋쇠 종, 비조화)·스5 '딩-동-댕-동'(4음 방송)과 음높이·재질이 다르다.
  'events/busDoorChime': () => (() => {
    const chime = (freq, t0, dur) => at(peakTo(mix(
      strike({ freq, dur, vol: 1, tau: dur * 0.45, attack: 0.004, partials: [[1, 1], [3, 0.12, 0.5]] }),
      synth({ wave: 'square', freq, dur: 0.05, vol: 0.12, attack: 0.002, decay: 0.02, sustain: 0.3, release: 0.02 }),
    ), 0.7), t0)
    const hiss = at(peakTo(bandpass(sweptNoise({ dur: 0.5, from: 6000, to: 2600, vol: 1, attack: 0.012, release: 0.38 }), 1800, 7000), 0.42), 0.52)
    const clunk = at(mix(
      strike({ freq: 160, freqEnd: 120, dur: 0.12, vol: 0.7, tau: 0.03, partials: [[1, 1], [2.71, 0.45, 0.5], [4.13, 0.2, 0.35]] }),
      peakTo(bandpass(sweptNoise({ dur: 0.03, from: 3000, to: 900, vol: 1, attack: 0.0008, release: 0.02 }), 600, 3500), 0.3),
    ), 0.86)
    return peakTo(trimTo(mix(chime(1047, 0, 0.36), chime(831, 0.24, 0.5), hiss, clunk), 1.05), 0.55)
  })(),
  // 치기 4종 — 판 내내 거의 1초마다, 자주 여러 마리를 한꺼번에 친다. 그래서 전부 짧게(0.12~0.17s, 큰 것 0.41s), 80Hz 아래 컷,
  // 휴대폰 스피커가 듣는 200~800Hz에 '퍽' 몸통을 둔다. 잔혹하지 않게: 뼈·살 찢김 대신 고무·젤리 '뿍/찍/뽁' + 장난감 소리.
  // 1 '퍽-뿍' 0.17s — 둔탁한 몸통 + 낮은 젤리 짓눌림(대역 노이즈 1300→400Hz, 45Hz 떨림) + 내려가는 '뿌웅'(삼각파 420→210Hz).
  'events/busSquish1': () => peakTo(trimTo(highpass(mix(
    strike({ freq: 120, freqEnd: 70, dur: 0.14, vol: 0.85, tau: 0.04, partials: [[1, 1], [2, 0.4, 0.5]] }),
    strike({ freq: 260, freqEnd: 170, dur: 0.08, vol: 0.6, tau: 0.022, partials: [[1, 1], [2.4, 0.3, 0.5]] }),
    at(peakTo(bandpass(sweptNoise({ dur: 0.09, from: 1300, to: 400, vol: 1, attack: 0.004, release: 0.05, am: 45, amDepth: 0.7 }), 250, 2200), 0.55), 0.012),
    at(synth({ wave: 'triangle', freq: 420, freqEnd: 210, dur: 0.11, vol: 0.3, attack: 0.004, decay: 0.03, sustain: 0.5, release: 0.05 }), 0.06),
  ), 80), 0.2), 0.7),
  // 2 '쿵-찍' 0.15s — 조금 높은 몸통 + 높은 짓눌림(2400→800Hz, 55Hz 떨림) + 고무 장난감 '삑'(1200→1700Hz, 떨림).
  'events/busSquish2': () => peakTo(trimTo(highpass(mix(
    strike({ freq: 150, freqEnd: 85, dur: 0.12, vol: 0.8, tau: 0.035, partials: [[1, 1], [2, 0.35, 0.5]] }),
    strike({ freq: 330, freqEnd: 210, dur: 0.07, vol: 0.55, tau: 0.018 }),
    at(peakTo(bandpass(sweptNoise({ dur: 0.07, from: 2400, to: 800, vol: 1, attack: 0.003, release: 0.04, am: 55, amDepth: 0.65 }), 500, 4000), 0.5), 0.01),
    at(synth({ wave: 'sine', freq: 1200, freqEnd: 1700, dur: 0.08, vol: 0.2, attack: 0.004, decay: 0.02, sustain: 0.6, release: 0.04, vibRate: 32, vibDepth: 80 }), 0.07),
  ), 80), 0.19), 0.7),
  // 3 '통-뽁' 0.12s — 속 빈 머리 '통'(300Hz, 비조화 2.4배) + 병마개 '뽁'(사인 600→1400Hz 30ms) + 짧은 젤리 짓눌림.
  'events/busSquish3': () => peakTo(trimTo(highpass(mix(
    strike({ freq: 300, freqEnd: 240, dur: 0.12, vol: 0.85, tau: 0.03, partials: [[1, 1], [2.4, 0.45, 0.5], [3.9, 0.15, 0.3]] }),
    strike({ freq: 110, freqEnd: 70, dur: 0.1, vol: 0.5, tau: 0.03 }),
    at(peakTo(bandpass(sweptNoise({ dur: 0.05, from: 1800, to: 600, vol: 1, attack: 0.002, release: 0.03, am: 50, amDepth: 0.6 }), 400, 3000), 0.4), 0.02),
    at(synth({ wave: 'sine', freq: 600, freqEnd: 1400, dur: 0.035, vol: 0.4, attack: 0.002, decay: 0.01, sustain: 0.7, release: 0.015 }), 0.08),
  ), 80), 0.17), 0.7),
  // 큰 것 '우당탕-휘이웅' 0.41s — 한 순간 셋 이상 쳤을 때 낱개 대신 한 번. 몸통 두 번(40ms 간격) + 볼링 핀 쓰러지는 '따닥딱'
  // (900~1600Hz 짧은 비조화 6개, 고정 시드) + 날아가는 슬라이드 휘슬(1200→420Hz). 낱개보다 길고 밝아 '한꺼번에 쓸었다'가 들린다.
  'events/busSquishBig': () => (() => {
    const rnd = makeRng(0xb05b)
    const layers = [
      strike({ freq: 130, freqEnd: 70, dur: 0.16, vol: 0.9, tau: 0.045, partials: [[1, 1], [2, 0.4, 0.5]] }),
      strike({ freq: 280, freqEnd: 180, dur: 0.09, vol: 0.6, tau: 0.022, partials: [[1, 1], [2.4, 0.3, 0.5]] }),
      at(strike({ freq: 150, freqEnd: 85, dur: 0.14, vol: 0.75, tau: 0.04, partials: [[1, 1], [2, 0.35, 0.5]] }), 0.04),
      at(peakTo(bandpass(sweptNoise({ dur: 0.1, from: 2000, to: 500, vol: 1, attack: 0.003, release: 0.06, am: 48, amDepth: 0.7 }), 300, 3000), 0.5), 0.01),
    ]
    for (let k = 0; k < 6; k++) {
      layers.push(at(strike({ freq: 900 + rnd() * 700, dur: 0.05, vol: 0.18 + rnd() * 0.12, tau: 0.012, partials: [[1, 1], [2.76, 0.5, 0.6], [5.4, 0.2, 0.4]] }), 0.06 + k * 0.022 + rnd() * 0.01))
    }
    layers.push(at(slideWhistle({ dur: 0.26, freqAt: (t) => 1200 * Math.pow(420 / 1200, t / 0.26), ampAt: (t) => Math.min(1, t / 0.02) * Math.min(1, (0.26 - t) / 0.08), vibRate: 9, vibDepth: 0.015, breath: 0.1, vol: 0.32 }), 0.15))
    return peakTo(trimTo(highpass(mix(...layers), 80), 0.42), 0.75)
  })(),

  // ── 부서지는 노점·화난 주인(스7 붕어빵 노점, 스8 상점가 노점 4개) + 스8 상점·반짝 세일·셔터·뻥튀기 (2026-12-05 soundmini) ──
  // 전부 자체 합성(실제 녹음·기존 게임 음원 없음). 배정·간격·거리 감쇠 정본: src/lib/stallSfx.js, src/lib/stageShopSfx.js.
  // 주인 목소리(고함·한숨·「그만 좀 밀어!」)와 할아버지 「뻥이요~」는 scripts/generate_voice_sfx.mjs.
  // 노점 닿음 '똑' 0.11s — 나무 수레를 몸으로 툭 친 소리. 나무 몸통(196Hz, 비조화 2.71·4.13 = 나무 판) + 짧은 마찰 딸깍 +
  // 아주 작은 양철 떨림(진열 판). 자주 울리므로 작고 짧게 — 피치는 런타임이 마모·난수로 흔든다.
  'events/stallBump': () => peakTo(trimTo(mix(
    strike({ freq: 196, dur: 0.11, vol: 0.8, tau: 0.022, partials: [[1, 1], [2.71, 0.55, 0.55], [4.13, 0.3, 0.4]] }),
    peakTo(bandpass(sweptNoise({ dur: 0.018, from: 4200, to: 1800, vol: 1, attack: 0.0005, release: 0.012 }), 900, 4500), 0.3),
    at(strike({ freq: 2380, dur: 0.06, vol: 0.12, tau: 0.014, partials: [[1, 1], [1.53, 0.6]] }), 0.012),
  ), 0.11), 0.5),
  // 노점 부서짐 0.95s — '우지끈'(나무 판 파열) + '쿵'(몸통) → 무너지는 '쿵' → 나무 조각 '딱딱' → 냄비·붕어빵 틀 '쨍그랑 탱 탱'
  // (금속 비조화 1·2.76·5.4·8.93) → 굴러가는 뚜껑 '달달달'. 차 충돌음(slteraCrash) 자리를 대신한다. 타이밍·음높이 고정 시드.
  'events/stallSmash': () => (() => {
    const rnd = makeRng(0x5ba11)
    const layers = [
      peakTo(bandpass(sweptNoise({ dur: 0.09, from: 6000, to: 1400, vol: 1, attack: 0.001, release: 0.06 }), 500, 6000), 0.75),
      strike({ freq: 110, freqEnd: 58, dur: 0.3, vol: 0.85, tau: 0.08, partials: [[1, 1], [1.9, 0.35, 0.5]] }),
      at(strike({ freq: 82, freqEnd: 50, dur: 0.35, vol: 0.7, tau: 0.1, partials: [[1, 1], [2.3, 0.3, 0.4]] }), 0.2),
      at(peakTo(lowpass(sweptNoise({ dur: 0.25, from: 2400, to: 500, vol: 1, attack: 0.002, release: 0.18 }), 2000), 0.35), 0.2),
    ]
    for (let k = 0; k < 7; k += 1) {
      const t0 = 0.03 + rnd() * 0.4
      layers.push(at(strike({ freq: 320 + rnd() * 520, dur: 0.07, vol: 0.25 + rnd() * 0.25, tau: 0.012 + rnd() * 0.01,
        partials: [[1, 1], [2.63, 0.5, 0.5], [4.4, 0.25, 0.35]] }), t0))
    }
    const pans = [[0.26, 640, 0.75], [0.34, 1180, 0.55], [0.43, 880, 0.6], [0.52, 1460, 0.4], [0.63, 720, 0.38], [0.72, 1090, 0.28], [0.8, 900, 0.2]]
    for (const [t0, f, a] of pans) {
      layers.push(at(strike({ freq: f * (0.97 + rnd() * 0.06), dur: 0.22, vol: a, tau: 0.06 + rnd() * 0.04,
        partials: [[1, 1], [2.76, 0.55, 0.7], [5.4, 0.3, 0.5], [8.93, 0.15, 0.35]] }), t0))
    }
    layers.push(at(peakTo(bandpass(sweptNoise({ dur: 0.3, from: 3000, to: 1800, vol: 1, attack: 0.01, release: 0.2, am: 22, amDepth: 0.8 }), 1200, 4000), 0.12), 0.62))
    return peakTo(louden(peakTo(trimTo(mix(...layers), 0.95), 1), 1.6, 0.92), 0.8)
  })(),
  // 수레 천막 덮개 0.5s(2026-12-06 soundmini) — 스3·스6 붕어빵 수레 205초 마감, 이후 피해 없음. 천이 내려오는 '훅'
  // (하강 대역 노이즈 + 14Hz 펄럭임) → 0.24s 천이 수레에 얹히는 '퍽'(둥근 저역 120→68Hz + 막힌 노이즈 숨) →
  // 수레 틀이 받는 아주 작은 나무 '톡'(stallBump과 같은 196Hz 나무 부분음 = 같은 수레 가족). 부서짐보다 작고 부드럽게.
  'events/stallCover': () => peakTo(trimTo(mix(
    peakTo(bandpass(sweptNoise({ dur: 0.3, from: 2200, to: 650, vol: 1, attack: 0.1, release: 0.1, am: 14, amDepth: 0.35 }), 280, 2600), 0.5),
    at(strike({ freq: 120, freqEnd: 68, dur: 0.22, vol: 0.9, tau: 0.055, attack: 0.004, partials: [[1, 1], [1.8, 0.3, 0.5]] }), 0.24),
    at(peakTo(lowpass(lowpass(sweptNoise({ dur: 0.16, from: 1400, to: 450, vol: 1, attack: 0.003, release: 0.12 }), 1300), 1800), 0.5), 0.235),
    at(strike({ freq: 196, dur: 0.07, vol: 0.22, tau: 0.018, partials: [[1, 1], [2.71, 0.5, 0.55], [4.13, 0.25, 0.4]] }), 0.265),
  ), 0.5), 0.6),
  // 주인 돌진 0.45s — 급한 발소리 네 번(낮은 '탁' + 신발 마찰) 위로 올라가는 바람 '휘익'. 첫 돌진에만 고함과 함께.
  'events/vendorRush': () => (() => {
    const step = (t0, f) => at(mix(
      strike({ freq: f, freqEnd: f * 0.7, dur: 0.06, vol: 0.7, tau: 0.016, partials: [[1, 1], [2.2, 0.3, 0.5]] }),
      peakTo(bandpass(sweptNoise({ dur: 0.04, from: 2600, to: 900, vol: 1, attack: 0.001, release: 0.03 }), 500, 3000), 0.3),
    ), t0)
    const whoosh = sweptNoise({ dur: 0.42, from: 500, to: 2600, vol: 0.45, attack: 0.18, release: 0.2 })
    return peakTo(trimTo(mix(step(0, 150), step(0.085, 165), step(0.17, 150), step(0.255, 170), whoosh), 0.45), 0.55)
  })(),
  // 난타 예고 0.12s — 빨간 원 0.2초 안에 끝나는 높은 두 음 '삐삑'(1320→1980Hz 사각파, 고역만 깎음). 다른 경고음과 겹치지 않는 음역.
  'events/vendorTelegraph': () => peakTo(trimTo(mix(
    peakTo(lowpass(synth({ wave: 'square', freq: 1320, freqEnd: 1980, dur: 0.05, vol: 1, attack: 0.002, decay: 0.02, sustain: 0.8, release: 0.01 }), 6000), 0.6),
    at(peakTo(lowpass(synth({ wave: 'square', freq: 1980, dur: 0.065, vol: 1, attack: 0.002, decay: 0.03, sustain: 0.6, release: 0.03 }), 6000), 0.55), 0.055),
  ), 0.12), 0.5),
  // 난타 한 대 0.075s — 붕어빵으로 '퍽'. 말랑한 반죽(230→150Hz 둥근 몸통) + 막힌 노이즈 + 아주 작은 바삭함. 10틱(0.15s 간격)이
  // 귀에 거슬리지 않게 작고 둥글게 — 런타임이 틱마다 피치를 흔든다.
  'events/vendorBarrageTick': () => peakTo(trimTo(mix(
    strike({ freq: 230, freqEnd: 150, dur: 0.07, vol: 0.8, tau: 0.016, partials: [[1, 1], [1.7, 0.4, 0.6]] }),
    peakTo(lowpass(sweptNoise({ dur: 0.04, from: 1800, to: 600, vol: 1, attack: 0.001, release: 0.03 }), 1500), 0.45),
    at(peakTo(bandpass(sweptNoise({ dur: 0.02, from: 3400, to: 2000, vol: 1, attack: 0.001, release: 0.015 }), 1500, 4000), 0.12), 0.008),
  ), 0.075), 0.5),
  // 난타 첫 접촉 0.42s — 체력 1/3이 한 번에 빠지는 무거운 '퍽-쿵' + 만화식 하강 '뿌우웅'(사각파 360→110Hz, 떨림).
  // playerHit(로사리 '아') 자리를 대신한다 — 이 소리가 '크게 맞았다'를 혼자 알린다.
  'events/vendorBarrageConnect': () => peakTo(louden(peakTo(trimTo(mix(
    strike({ freq: 130, freqEnd: 52, dur: 0.3, vol: 1, tau: 0.07, partials: [[1, 1], [2.1, 0.4, 0.5]] }),
    peakTo(lowpass(sweptNoise({ dur: 0.07, from: 3200, to: 700, vol: 1, attack: 0.001, release: 0.05 }), 2600), 0.6),
    at(strike({ freq: 240, freqEnd: 170, dur: 0.08, vol: 0.45, tau: 0.02, partials: [[1, 1], [1.7, 0.4, 0.6]] }), 0.05),
    at(peakTo(lowpass(lowpass(synth({ wave: 'square', freq: 360, freqEnd: 110, dur: 0.3, vol: 1, attack: 0.005, decay: 0.08, sustain: 0.6, release: 0.12, vibRate: 18, vibDepth: 12 }), 1600), 2400), 0.4), 0.07),
  ), 0.42), 1), 1.5, 0.92), 0.85),

  // ── 스8 상점(UI) — /ui/ 경로 = protected 클래스. 버튼 탭음(UI 위임 리스너)과 겹치지 않게 결과음은 스토어가 낸다 ──
  // 「가게 열기」 버튼 등장 0.2s — 둥근 '뽀롱'(784→1046Hz 미끄러짐 + 1568Hz 반짝).
  'ui/shopAppear': () => peakTo(trimTo(mix(
    strike({ freq: 784, freqEnd: 1046, dur: 0.1, vol: 0.7, tau: 0.04, partials: [[1, 1], [2, 0.2]] }),
    at(strike({ freq: 1568, dur: 0.12, vol: 0.45, tau: 0.04, partials: [[1, 1], [2, 0.15]] }), 0.07),
  ), 0.2), 0.42),
  // 상점 카드 열기 0.36s — 가게 미닫이 '드르륵'(롤러 26Hz 덜컹임 노이즈) + 끝에 문틀 '탁'.
  'ui/shopCardOpen': () => peakTo(trimTo(mix(
    peakTo(bandpass(sweptNoise({ dur: 0.3, from: 1600, to: 2400, vol: 1, attack: 0.02, release: 0.06, am: 26, amDepth: 0.75 }), 350, 3200), 0.55),
    at(strike({ freq: 300, dur: 0.07, vol: 0.4, tau: 0.018, partials: [[1, 1], [2.6, 0.4, 0.5]] }), 0.29),
  ), 0.36), 0.5),
  // 사기 성공 0.6s — 동전 '찰랑'(2093·2794Hz 금속) + 작은 기쁨 4음(도-미-솔-도, 부드러운 사각파). 실존 선율 아님.
  'ui/shopBuy': () => (() => {
    const coin = mix(
      strike({ freq: 2093, dur: 0.3, vol: 0.6, tau: 0.07, partials: [[1, 1], [1.5, 0.4, 0.7], [2.76, 0.2, 0.4]] }),
      at(strike({ freq: 2794, dur: 0.3, vol: 0.5, tau: 0.08, partials: [[1, 1], [1.5, 0.3, 0.6]] }), 0.05),
    )
    const note = (f, t0, d) => at(peakTo(lowpass(synth({ wave: 'square', freq: f, dur: d, vol: 1, attack: 0.004, decay: 0.03, sustain: 0.55, release: 0.04 }), 4200), 0.32), t0)
    return peakTo(trimTo(mix(coin, note(1046, 0.12, 0.07), note(1319, 0.19, 0.07), note(1568, 0.26, 0.07), note(2093, 0.33, 0.2)), 0.6), 0.55)
  })(),
  // 못 삼(골드 부족·품절·로그인 필요) 0.3s — 부드러운 '뿌-응' 두 음 하강(311→233Hz 삼각파). 슬픈 트롬본보다 짧고 순하다.
  'ui/shopRefuse': () => (() => {
    const tone = (f, t0, d) => at(peakTo(lowpass(synth({ wave: 'triangle', freq: f, freqEnd: f * 0.94, dur: d, vol: 1, attack: 0.006, decay: 0.04, sustain: 0.6, release: 0.05 }), 2000), 0.5), t0)
    return peakTo(trimTo(mix(tone(311, 0, 0.1), tone(233, 0.12, 0.16)), 0.3), 0.42)
  })(),
  // 물약·버프 시작 0.55s — '꿀꺽' 두 번(올라가는 둥근 음) 뒤 힘이 차오르는 상승 '위이잉'(삼각파 520→1560Hz, 떨림).
  'events/buffStart': () => (() => {
    const gulp = mix(
      strike({ freq: 190, freqEnd: 340, dur: 0.09, vol: 0.6, tau: 0.03 }),
      at(strike({ freq: 210, freqEnd: 380, dur: 0.09, vol: 0.5, tau: 0.03 }), 0.1),
    )
    const rise = at(peakTo(lowpass(synth({ wave: 'triangle', freq: 520, freqEnd: 1560, dur: 0.3, vol: 1, attack: 0.02, decay: 0.05, sustain: 0.8, release: 0.12, vibRate: 14, vibDepth: 25 }), 5000), 0.45), 0.21)
    return peakTo(trimTo(mix(gulp, rise), 0.55), 0.5)
  })(),
  // 버프 끝나감(남은 3초) 0.3s — 작은 하강 '띡-띡'(1760→1319Hz). 경고지만 거슬리지 않게 작게.
  'events/buffEnding': () => peakTo(trimTo(mix(
    strike({ freq: 1760, dur: 0.1, vol: 0.6, tau: 0.03, partials: [[1, 1], [3, 0.15]] }),
    at(strike({ freq: 1319, dur: 0.16, vol: 0.6, tau: 0.04, partials: [[1, 1], [3, 0.15]] }), 0.13),
  ), 0.3), 0.4),

  // ── 스8 반짝 세일·셔터·뻥튀기 ──
  // 세일 종 「딸랑딸랑」 1.2s — 장터 손종 하나(놋쇠 880Hz, 비조화 2.08·2.95·4.2·5.4)를 좌우로 7번 흔든다(0.1s 간격, 양쪽 추가
  // 조금 다른 음높이) + 추 부딪힘 '딸'. 썰매 방울(작은 방울 여럿, 2~3.6kHz)·원장 손종(1320Hz 세 번)과 다른 낮고 큰 종.
  'events/stage8SaleBell': () => (() => {
    const rnd = makeRng(0x5a1e)
    const layers = []
    for (let k = 0; k < 7; k += 1) {
      const last = k === 6
      const side = k % 2 === 0 ? 1 : 0.985
      layers.push(at(strike({ freq: 880 * side * (0.997 + rnd() * 0.006), dur: last ? 0.55 : 0.3, vol: (k % 2 ? 0.75 : 1) * (1 - k * 0.05), tau: last ? 0.16 : 0.09,
        partials: [[1, 1], [2.08, 0.5, 0.6], [2.95, 0.32, 0.45], [4.2, 0.16, 0.3], [5.4, 0.08, 0.2]] }), k * 0.1 + rnd() * 0.012))
      layers.push(at(peakTo(bandpass(sweptNoise({ dur: 0.015, from: 7000, to: 4000, vol: 1, attack: 0.0005, release: 0.01 }), 3000, 8000), 0.12), k * 0.1))
    }
    return peakTo(louden(peakTo(trimTo(mix(...layers), 1.2), 1), 2, 0.8), 0.62)
  })(),
  // 세일 끝 0.7s — 같은 종의 낮은 '딩-동' 하강(784→587Hz).
  'events/stage8SaleEnd': () => peakTo(trimTo(mix(
    strike({ freq: 784, dur: 0.35, vol: 0.8, tau: 0.12, partials: [[1, 1], [2.08, 0.4, 0.6], [2.95, 0.25, 0.45]] }),
    at(strike({ freq: 587, dur: 0.5, vol: 0.8, tau: 0.16, partials: [[1, 1], [2.08, 0.4, 0.6], [2.95, 0.25, 0.45]] }), 0.2),
  ), 0.7), 0.5),
  // 셔터 「드르르륵 쾅」 1.15s — 철 셔터 롤러(30Hz 덜컹임 대역 노이즈) + 철판 마디 '착착'(초당 18개 금속 틱) 0.86s 뒤
  // 바닥에 닿는 '쾅'(저역 몸통 + 철판 비조화 울림). 정문 개방(stage6GateOpen '드르륵…쿵')보다 높고 촘촘하다.
  'events/stage8Shutter': () => (() => {
    const rnd = makeRng(0x5407)
    const rollDur = 0.86
    const roll = peakTo(bandpass(sweptNoise({ dur: rollDur, from: 2400, to: 1500, vol: 1, attack: 0.03, release: 0.05, am: 30, amDepth: 0.85 }), 500, 4200), 0.55)
    const slats = []
    for (let t = 0.01; t < rollDur - 0.02; t += 1 / 18) {
      slats.push(at(strike({ freq: 1250 + rnd() * 500, dur: 0.04, vol: 0.18 + rnd() * 0.1, tau: 0.01, partials: [[1, 1], [2.76, 0.5, 0.6], [5.4, 0.25, 0.4]] }), t))
    }
    const bang = at(mix(
      strike({ freq: 96, freqEnd: 60, dur: 0.3, vol: 0.9, tau: 0.08, partials: [[1, 1], [2.2, 0.3, 0.5]] }),
      strike({ freq: 430, dur: 0.28, vol: 0.55, tau: 0.08, partials: [[1, 1], [2.76, 0.6, 0.7], [5.4, 0.35, 0.5], [8.93, 0.2, 0.35]] }),
      peakTo(lowpass(sweptNoise({ dur: 0.08, from: 4000, to: 900, vol: 1, attack: 0.001, release: 0.06 }), 3500), 0.5),
    ), rollDur)
    return peakTo(louden(peakTo(trimTo(mix(roll, ...slats, bang), 1.15), 1), 1.5, 0.92), 0.72)
  })(),
  // 뻥튀기 예고 휘슬 1.4s — 압력이 차오르는 '삐이이이'(900→2600Hz, 갈수록 빨리 오름) + 새는 김 '쉬이'. 예고 1.5초 안에 끝나고
  // 바로 '뻥!'이 이어진다(단계 C 이벤트 코드가 아직 없다 — 음원만).
  'events/stage8PopWhistle': () => (() => {
    const dur = 1.4
    const whistle = slideWhistle({ dur, freqAt: (t) => 900 * Math.pow(2600 / 900, Math.pow(t / dur, 1.4)),
      ampAt: (t) => Math.min(1, t / 0.15) * (0.45 + 0.55 * t / dur) * Math.min(1, (dur - t) / 0.03), vibRate: 9, vibDepth: 0.01, breath: 0.25, vol: 1 })
    const hiss = sweptNoise({ dur, from: 2500, to: 7000, vol: 1, attack: 0.5, release: 0.03 })
    return peakTo(trimTo(mix(peakTo(whistle, 0.7), peakTo(hiss, 0.22)), dur), 0.45)
  })(),
  // 뻥튀기 「뻥!」 0.85s — 큰 저역 '뻥'(70→34Hz) + 터지는 노이즈 + 김 '쉬이익' + 흩어지는 튀밥 '타닥'(고정 시드 14알).
  'events/stage8PopBlast': () => (() => {
    const rnd = makeRng(0xb00b)
    const layers = [
      strike({ freq: 70, freqEnd: 34, dur: 0.5, vol: 1, tau: 0.13, partials: [[1, 1], [1.8, 0.4, 0.5]] }),
      peakTo(lowpass(sweptNoise({ dur: 0.18, from: 6000, to: 800, vol: 1, attack: 0.0008, release: 0.12 }), 4000), 0.85),
      at(peakTo(sweptNoise({ dur: 0.65, from: 5000, to: 1200, vol: 1, attack: 0.02, release: 0.4 }), 0.35), 0.05),
    ]
    for (let k = 0; k < 14; k += 1) {
      layers.push(at(strike({ freq: 1800 + rnd() * 2200, dur: 0.03, vol: 0.08 + rnd() * 0.1, tau: 0.006, partials: [[1, 1], [2.3, 0.4]] }), 0.12 + rnd() * 0.55))
    }
    return peakTo(louden(peakTo(trimTo(mix(...layers), 0.85), 1), 2.2, 0.95), 0.9)
  })(),

  // ── 스8 치프 E119 떡메 장사(상인 우두머리) 내려찍기 (2026-12-06 soundmini) ──
  // 배정·간격·거리 감쇠 정본: src/lib/enemyAbilitySfx.js MARKET_CHIEF_ABILITY_SFX, 엣지 판정: src/lib/novelZombie2Sfx.js.
  // 떡메 들어 올림 '후웅' 0.52s — 1.0초 빨간 원 예고 시작에 한 번. 손잡이 '덜컥'(나무 180Hz 비조화) 뒤 무거운 나무 덩어리가
  // 올라가는 어두운 바람(대역 노이즈 컷오프 180→700Hz, 0.3초에 걸쳐 차오름) + 힘주는 낮은 '웅'(삼각파 72→118Hz).
  // 고역을 1.2kHz 아래로 눌러 다른 예고음(높은 삐삑·뾰잉)과 겹치지 않는다.
  'enemies/e119MalletWindup': () => peakTo(trimTo(mix(
    strike({ freq: 180, dur: 0.08, vol: 0.32, tau: 0.016, partials: [[1, 1], [2.71, 0.45, 0.5], [4.13, 0.22, 0.35]] }),
    at(peakTo(lowpass(sweptNoise({ dur: 0.5, from: 220, to: 850, vol: 1, attack: 0.3, release: 0.18 }), 1500), 0.65), 0.02),
    at(peakTo(lowpass(synth({ wave: 'triangle', freq: 72, freqEnd: 118, dur: 0.48, vol: 1, attack: 0.26, decay: 0.06, sustain: 0.85, release: 0.16 }), 900), 0.3), 0.03),
  ), 0.52), 0.6),
  // 떡메 내려찍기 '쿵' 0.42s — 빨간 원이 터지는 순간 한 번. 나무 떡판 '둥'(236Hz 비조화 2.71·4.13 — 폰 스피커가 듣는 대역) +
  // 몸통 저역(88→44Hz, 2배음) + 막힌 충격 노이즈(1.4kHz 아래) + 떡 '쩍'(짧은 중역 노이즈) + 짧은 저음 꼬리(52→40Hz).
  // 뻥튀기 「뻥!」(70→34Hz 0.85s + 밝은 6kHz 파열·김·튀밥)과 달리 고역 파열·김이 없고 반 길이다.
  'enemies/e119MalletSlam': () => peakTo(louden(peakTo(trimTo(mix(
    strike({ freq: 88, freqEnd: 44, dur: 0.42, vol: 0.75, tau: 0.07, partials: [[1, 1], [2, 0.5, 0.6], [3.1, 0.25, 0.4]] }),
    strike({ freq: 236, dur: 0.14, vol: 0.9, tau: 0.032, partials: [[1, 1], [2.71, 0.5, 0.5], [4.13, 0.25, 0.35]] }),
    peakTo(lowpass(sweptNoise({ dur: 0.05, from: 2000, to: 500, vol: 1, attack: 0.0008, release: 0.035 }), 1600), 0.55),
    at(peakTo(bandpass(sweptNoise({ dur: 0.035, from: 900, to: 400, vol: 1, attack: 0.001, release: 0.025 }), 250, 1200), 0.22), 0.012),
    at(strike({ freq: 52, freqEnd: 40, dur: 0.38, vol: 0.4, tau: 0.13 }), 0.03),
  ), 0.42), 1), 1.6, 0.92), 0.85),

  // ── 스8 보스 B12 상인회장 「주판알 튕기기」 (2026-12-06 soundmini) ──
  // 배정 정본: src/lib/expansionContent.js B12 b12_p1·b12_p2 windupSfx/strikeSfx — 런타임(expansionAttackRuntime.js)이
  // 기술을 실제로 시작한 프레임에 windup 한 번, 볼리마다 첫 알이 나가는 순간 strike 한 번(bossSpecials.applyAbacusVolley).
  // 재료는 '밝고 딱딱한 작은 나무알': 짧은 지수 감쇠 비조화 부분음(1.0·2.32·4.1배, 4~7ms) + 3ms 고역 노이즈 '틱'.
  // 떡메 '쿵'(88→44Hz 저역)·뻥튀기 「뻥!」(저역 파열 + 김)·확성기(사각파 음절)와 겹치지 않게 저역을 전혀 쓰지 않는다(전부 600Hz 위).
  // 주판 쓸어 모으기 '차르륵' 0.5s — 1.0초 예고 시작에 한 번. 알 17개가 점점 빠르게(간격 34→12ms) 미끄러져 부딪히고
  // 마지막에 한 줄로 모이는 '탁'(두 알 겹침). 밑에 나무 막대 위를 미끄러지는 마찰 노이즈(1.8~4.5kHz)를 아주 작게 깐다.
  'enemies/b12AbacusWindup': () => (() => {
    const rng = makeRng(0xb12a)
    const bead = (freq, vol, t0, tau = 0.006) => at(mix(
      strike({ freq, dur: 0.035, vol, tau, attack: 0.0004, partials: [[1, 1], [2.32, 0.5, 0.6], [4.1, 0.28, 0.4]] }),
      peakTo(bandpass(sweptNoise({ dur: 0.004, from: 7000, to: 4000, vol: 1, attack: 0.0003, release: 0.003 }), 2500, 9000), vol * 0.35),
    ), t0)
    const layers = []
    let t = 0.01
    for (let k = 0; k < 17; k++) {
      const p = k / 16
      layers.push(bead(1750 + 550 * rng() + 250 * p, 0.32 + 0.4 * p * (0.8 + 0.4 * rng()), t))
      t += 0.034 - 0.022 * p + 0.004 * (rng() - 0.5)
    }
    // 마지막 '탁': 한 줄로 모인 알 두 개가 거의 동시에(4ms) — 조금 낮고 길다.
    layers.push(bead(1580, 0.95, t + 0.012, 0.009), bead(2050, 0.7, t + 0.016, 0.008))
    const slide = sweptNoise({ dur: 0.42, from: 1800, to: 4500, vol: 0.09, attack: 0.12, release: 0.1 })
    return peakTo(trimTo(mix(...layers, at(highpass(slide, 1500), 0.02)), 0.5), 0.76)
  })(),
  // 알 7발 튕겨 나감 '따다다닥' 0.38s — 볼리마다 첫 알이 나가는 순간 한 번(7발 50ms 간격 = 게임 판정 간격 그대로).
  // 손가락이 알을 하나씩 튕기는 단단한 '딱'(1.32kHz에서 알마다 조금씩 내려감 — 멀어지는 느낌) + 알마다 짧은 '핏' 바람(3~7kHz).
  // 예고 '차르륵'(불규칙·점점 빠름·높은 알)과 달리 박이 고르고 한 단 낮고 세다. 첫 알에 주판 틀 '톡'(640Hz)으로 시작을 찍는다.
  'enemies/b12AbacusFlick': () => (() => {
    const rng = makeRng(0xb12f)
    const layers = []
    for (let k = 0; k < 7; k++) {
      const t0 = k * 0.05
      const vol = (k === 0 ? 1 : 0.78 + 0.12 * rng()) * (1 - 0.04 * k)
      const freq = 1320 * (1 - 0.018 * k) * (0.98 + 0.04 * rng())
      layers.push(at(strike({ freq, dur: 0.05, vol, tau: 0.0075, attack: 0.0003, partials: [[1, 1], [2.32, 0.55, 0.55], [4.1, 0.3, 0.35]] }), t0))
      layers.push(at(peakTo(bandpass(sweptNoise({ dur: 0.012, from: 7000, to: 3000, vol: 1, attack: 0.0005, release: 0.009 }), 2800, 9000), vol * 0.3), t0 + 0.002))
    }
    layers.push(strike({ freq: 640, dur: 0.06, vol: 0.45, tau: 0.012, attack: 0.0004, partials: [[1, 1], [2.71, 0.4, 0.5]] }))
    return peakTo(louden(peakTo(trimTo(mix(...layers), 0.38), 1), 2, 0.92), 0.84)
  })(),
}

// 고정 시드 난수(타이밍·음높이 재현용). 노이즈 자체는 다른 음원처럼 Math.random(osc.noise)이다.
function makeRng(seed) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}

function encodeDeployPair(wavPath) {
  const ffmpeg = process.env.FFMPEG_BINARY || 'ffmpeg'
  const base = wavPath.replace(/\.wav$/, '')
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', wavPath, '-ac', '1', '-ar', String(SR), '-c:a', 'libvorbis', '-q:a', '2', base + '.ogg'])
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', wavPath, '-ac', '1', '-ar', String(SR), '-c:a', 'libmp3lame', '-b:a', '64k', base + '.mp3'])
  unlinkSync(wavPath)
}

// ── 생성 실행 ─────────────────────────────────────────────────────────────────
// 필터 인자: node generate_sfx.mjs [부분문자열] — 매칭되는 사운드만 재생성.
// (noise 파형이 Math.random 기반이라 전체 재생성 시 모든 파일이 바뀜 → 선택 재생성 필수)
export { sounds, synth, writeWav }
// --encode: WAV를 배포 쌍(OGG libvorbis q2 / MP3 64k, 44.1kHz 모노)으로 바꾸고 WAV는 지운다.
//   ffmpeg 경로는 FFMPEG_BINARY 환경변수(예: node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe).
if (process.argv[1] && process.argv[1].endsWith('generate_sfx.mjs')) {
  const args = process.argv.slice(2)
  const encode = args.includes('--encode')
  const filter = args.find((arg) => !arg.startsWith('--'))
  let count = 0
  for (const [id, gen] of Object.entries(sounds)) {
    if (filter && !id.includes(filter)) continue
    const samples = gen()
    const filepath = join(OUT, id + '.wav')
    writeWav(filepath, samples)
    if (encode) encodeDeployPair(filepath)
    count++
    process.stdout.write(`\r생성 중... ${count}/${Object.keys(sounds).length} — ${id}.wav`)
  }
  console.log(`\n✓ ${count}개 사운드 생성 완료 → public/sfx/`)
}
