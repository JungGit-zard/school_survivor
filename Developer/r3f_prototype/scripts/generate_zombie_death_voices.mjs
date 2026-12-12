/**
 * 좀비 사망 "음성" 5종 생성기 — 외부 의존성 없음(Node 내장 + ffmpeg만).
 *
 * 2026-12-12 Terry 「그 죽는 음성이 재미있으니까 그런 스타일로 전부 교체해」 (슬테라 코스트런 좀비 사망음을 듣고).
 * 사망 발성 5종(VOICES)은 이제 synthDeathVoice() — public/minigame/sltera-run/audio.js zombieDeath()의 WebAudio 그래프를
 * 오프라인 순수 JS로 옮긴 것 — 로 만든다(아래 "코스트런식 사망 발성" 절). 녹음·외부 음원 없음, 일반 모음 음향값만 쓴다.
 *
 * 아래 synthVoice()는 그대로 남는다 — generate_voice_sfx.mjs(그르렁·보스·기사 등 다른 발성 전부)가 이것을 쓴다.
 * synthVoice는 8비트 시대 음성 표현 기법을 그대로 옮긴 source-filter 합성기다.
 *   - 여기(excitation): 성문 펄스열(TMS5220의 chirp ROM = 글로탈 펄스 루프) +
 *     LFSR 노이즈(무성음/마찰음). TI LPC 칩이 유성/무성을 이 둘로 갈랐다.
 *   - 필터: 2-pole 공명기 3개(F1/F2/F3) 병렬. SAM(Software Automatic Mouth, C64 1982)이
 *     A1*sin(f1t)+A2*sin(f2t)+A3*rect(f3t)로 근사했던 그 3포먼트 구조를,
 *     고정 사인 대신 공명기로 바꿔 성문 펄스의 배음이 포먼트에 걸리게 했다.
 *     -> 모음 색깔(ㅡ/ㅓ/ㅏ/ㅜ/ㅣ)이 실제로 들린다.
 *   - 포먼트 궤적: SAM의 phoneme transition table처럼 키프레임 사이를 선형 보간한다.
 *     모음이 시간에 따라 움직여야 "으윽", "끄아앙"처럼 읽힌다.
 *   - 자음: amp=0 구간(폐쇄) -> noise 버스트(파열). 8비트기가 파열음을 만든 방식.
 *   - 8비트 질감: sample-and-hold 다운샘플(NES DPCM의 낮은 고정 샘플레이트) +
 *     6~8비트 양자화(DPCM 출력이 7비트 0~127이었다).
 *
 * 난수는 전부 시드 고정(LFSR + mulberry32)이라 재실행해도 바이트가 동일하다.
 * generate_sfx.mjs가 Math.random을 써서 전체 재생성 시 모든 파일이 바뀌던 문제를 피한다.
 *
 * 실행: node scripts/generate_zombie_death_voices.mjs [id필터]
 * ffmpeg 경로는 FFMPEG_BINARY 환경변수로 덮어쓸 수 있다.
 */

import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dir = dirname(fileURLToPath(import.meta.url))
const OUT = join(__dir, '../public/sfx/enemies')
const TMP = join(__dir, '../tmp_zombie_voice')
const FFMPEG = process.env.FFMPEG_BINARY || 'ffmpeg'

const SR = 22050 // 음성은 8kHz 위에 정보가 거의 없다. 파일 용량 절반.
const PI2 = Math.PI * 2

// 2026-11-15 Terry: "지금 너무 기괴하고 무섭다 — 피치 올리고 속도 빠르게, 캐주얼하게".
// bossDeath(generate_voice_sfx.mjs)를 테이프 빨리감기처럼 돌린다: 피치·포먼트·속도가 함께 올라가
// 공포 신음이 아니라 만화 '꺅/으익'으로 들린다. 인코딩 직전 ffmpeg asetrate로 적용한다.
// 일반 사망 5종은 2026-12-12부터 코스트런식이라 이것을 쓰지 않는다 — 포먼트까지 올리면 코스트런 음색이 아니게 된다.
// 대신 톱니파 피치 자체를 올리고(VOICES 주석) 길이를 지금 파일 길이에 맞췄다.
export const ZOMBIE_DEATH_TAPE_SPEED = 1.45
export const deathTapeArgs = (sr) => ['-af', 'asetrate=' + Math.round(sr * ZOMBIE_DEATH_TAPE_SPEED)]

// 2026-11-14 Terry: "너무 너무 저음이거나 무거운 좀비 목소리 다 바꿔".
// 좀비/보스 발성 공통 하한·상한. 카툰 학교 좀비라 공포영화식 저음 그르렁은 금지다.
//   minF0Hz  — 실효 F0(윤곽 최저값 × pitchScale × (1 - 비브라토 깊이))의 바닥. 보스도 이 아래로 못 내려간다.
//   minHpHz  — 저역 컷(서브베이스 제거) 하한.
//   maxDrive / maxRingDepth / maxHold / minBits — 찌그러짐·덜덜거림·뭉갬(무거움)의 상한.
// 실측 판정 기준(디코드 파일): 중앙 F0 < 180Hz, 250Hz 아래 에너지 > 15%, 150Hz 아래 > 5% 중 하나라도면 "저음/무거움".
// scripts/zombie-voice-pitch-floor.test.js가 이 값을 지킨다.
export const ZOMBIE_VOICE_RULES = Object.freeze({
  minF0Hz: 160,
  minHpHz: 100,
  maxDrive: 1.5,
  maxRingDepth: 0.12,
  maxHold: 2,
  minBits: 7,
})

// ── 모음 포먼트 표 ────────────────────────────────────────────────────────────
// [F1, F2, F3, BW1, BW2, BW3, A1, A2, A3]
// 남성 화자 기준값에서 출발해 좀비용으로 F1을 조금 낮췄다(목이 눌린 소리).
const VOWELS = {
  aa: [700, 1150, 2600, 90, 110, 160, 1.0, 0.5, 0.2], // ㅏ
  aw: [570, 850, 2400, 85, 100, 150, 1.0, 0.45, 0.16], // ㅓ(원순)
  oh: [450, 800, 2550, 80, 95, 150, 1.0, 0.4, 0.14], // ㅗ
  oo: [320, 800, 2400, 75, 95, 150, 1.0, 0.32, 0.1], // ㅜ
  eu: [330, 1300, 2200, 80, 110, 160, 1.0, 0.42, 0.16], // ㅡ
  uh: [640, 1190, 2390, 90, 110, 160, 1.0, 0.48, 0.18], // ㅓ
  ee: [280, 2250, 2950, 70, 130, 180, 1.0, 0.6, 0.3], // ㅣ
  ng: [260, 1100, 2300, 200, 200, 260, 1.0, 0.35, 0.12], // ㅇ 받침(비음: 대역폭 넓음)
}

// ── 결정적 난수 ───────────────────────────────────────────────────────────────
function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// NES/TMS5220 계열 15비트 LFSR 노이즈. 순수 white noise보다 살짝 색이 있다.
function makeLfsr(seed) {
  let reg = (seed & 0x7fff) || 1
  return () => {
    const bit = (reg ^ (reg >> 1)) & 1
    reg = (reg >> 1) | (bit << 14)
    return reg & 1 ? 1 : -1
  }
}

// ── 보간 ──────────────────────────────────────────────────────────────────────
function lerp(a, b, k) {
  return a + (b - a) * k
}

function sampleContour(points, t) {
  if (t <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++) {
    if (t <= points[i][0]) {
      const [t0, v0] = points[i - 1]
      const [t1, v1] = points[i]
      const k = t1 === t0 ? 0 : (t - t0) / (t1 - t0)
      return lerp(v0, v1, k)
    }
  }
  return points[points.length - 1][1]
}

function sampleFrames(frames, t) {
  let lo = frames[0]
  let hi = frames[0]
  let k = 0
  if (t > frames[0].t) {
    lo = frames[frames.length - 1]
    hi = frames[frames.length - 1]
    for (let i = 1; i < frames.length; i++) {
      if (t <= frames[i].t) {
        lo = frames[i - 1]
        hi = frames[i]
        const span = hi.t - lo.t
        k = span === 0 ? 0 : (t - lo.t) / span
        break
      }
    }
  }
  const a = VOWELS[lo.v]
  const b = VOWELS[hi.v]
  const formants = new Array(9)
  for (let i = 0; i < 9; i++) formants[i] = lerp(a[i], b[i], k)
  return {
    formants,
    amp: lerp(lo.amp, hi.amp, k),
    voice: lerp(lo.voice, hi.voice, k),
    noise: lerp(lo.noise, hi.noise, k),
  }
}

// ── 합성 본체 ─────────────────────────────────────────────────────────────────
export function synthVoice(spec) {
  const n = Math.floor(SR * spec.dur)
  const out = new Float32Array(n)
  const rnd = mulberry32(spec.seed)
  const lfsr = makeLfsr(spec.seed ^ 0x5a5a)

  // 3개 공명기 상태 (Klatt 2-pole: y = A x + B y[-1] + C y[-2])
  const state = [
    [0, 0],
    [0, 0],
    [0, 0],
  ]

  let glottalPhase = 0
  let prevGlottal = 0
  let jitterHold = 0
  let jitterValue = 0

  const Tp = 0.4 // 성문 개방 상승 구간
  const Tn = 0.16 // 폐쇄(하강) 구간

  for (let i = 0; i < n; i++) {
    const t = i / SR
    const p = i / n

    const fr = sampleFrames(spec.frames, p)
    let f0 = sampleContour(spec.f0, p) * (spec.pitchScale ?? 1)

    // 비브라토 + 지터(피치 흔들림) — 기계음을 유기적으로 만든다
    if (spec.vib) f0 *= 1 + spec.vib.depth * Math.sin(PI2 * spec.vib.rate * t)
    if (spec.jitter) {
      if (i >= jitterHold) {
        jitterValue = (rnd() * 2 - 1) * spec.jitter
        jitterHold = i + Math.floor(SR / f0)
      }
      f0 *= 1 + jitterValue
    }

    // 성문 펄스 (Rosenberg 근사) -> 미분해서 여기 신호로 사용
    glottalPhase += f0 / SR
    if (glottalPhase >= 1) glottalPhase -= 1
    let g = 0
    if (glottalPhase < Tp) g = 0.5 * (1 - Math.cos(Math.PI * glottalPhase / Tp))
    else if (glottalPhase < Tp + Tn) g = Math.cos(Math.PI * (glottalPhase - Tp) / (2 * Tn))
    const glottal = (g - prevGlottal) * 6
    prevGlottal = g

    const excitation = fr.voice * glottal + fr.noise * lfsr() * 0.55

    // 병렬 포먼트 뱅크
    let acc = 0
    for (let b = 0; b < 3; b++) {
      const F = fr.formants[b]
      const BW = fr.formants[3 + b]
      const A = fr.formants[6 + b]
      const r = Math.exp(-Math.PI * BW / SR)
      const B = 2 * r * Math.cos(PI2 * F / SR)
      const C = -r * r
      const gain = 1 - B - C
      const y = gain * excitation + B * state[b][0] + C * state[b][1]
      state[b][1] = state[b][0]
      state[b][0] = y
      acc += A * y
    }

    let v = acc * fr.amp

    // 진동음(르륵) — 진폭 게이팅. 목젖 떨림/구개수 전동음의 8비트식 근사.
    if (spec.trill) {
      const shape = Math.pow(0.5 + 0.5 * Math.cos(PI2 * spec.trill.rate * t), 1.6)
      v *= 1 - spec.trill.depth + spec.trill.depth * shape
    }
    // 링 모듈레이션 — SID 시절 괴물 목소리 트릭. 저주파 부화음이 덩치를 만든다.
    if (spec.ring) v *= 1 - spec.ring.depth + spec.ring.depth * Math.sin(PI2 * spec.ring.rate * t)

    out[i] = Math.tanh(v * (spec.drive ?? 1.6)) * 0.85
  }

  // ── 저역 컷(선택) ───────────────────────────────────────────────────────────
  // 2026-11-14 Terry "너무 저음이거나 무거운 좀비 목소리 다 바꿔": 좀비/보스 발성은
  // hpHz 아래 웅웅거림(서브베이스)을 2-pole 하이패스(RBJ biquad, Q=0.707)로 걷어낸다.
  // hpHz가 없으면 건너뛰므로 도지/주인공 등 다른 음성은 바이트 단위로 그대로다.
  if (spec.hpHz) highpassInPlace(out, spec.hpHz)

  // ── 8비트 질감: sample-and-hold 다운샘플 + 비트 양자화 ──────────────────────
  const hold = spec.hold ?? 1
  if (hold > 1) {
    for (let i = 0; i < n; i += hold) {
      const s = out[i]
      for (let j = 1; j < hold && i + j < n; j++) out[i + j] = s
    }
  }
  const levels = Math.pow(2, spec.bits ?? 8) / 2
  for (let i = 0; i < n; i++) out[i] = Math.round(out[i] * levels) / levels

  return levelToTarget(out, spec.targetLoudness ?? 0.2)
}

function highpassInPlace(out, hz) {
  const n = out.length
  const w = PI2 * hz / SR
  const alpha = Math.sin(w) / (2 * Math.SQRT1_2)
  const cw = Math.cos(w)
  const a0 = 1 + alpha
  const b0 = (1 + cw) / 2 / a0
  const b1 = -(1 + cw) / a0
  const a1 = -2 * cw / a0
  const a2 = (1 - alpha) / a0
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < n; i++) {
    const x = out[i]
    const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2
    x2 = x1; x1 = x; y2 = y1; y1 = y
    out[i] = y
  }
}

// ── 음량 정렬 ───────────────────────────────────────────────────────────────
// 피크 정규화는 쓰면 안 된다. 실측했더니 bellow RMS 0.17 vs shriek 0.52로
// 약 10dB 벌어졌다 — 거대 좀비가 러너보다 작게 죽는 역전이 생긴다.
// 단순 전체 RMS도 안 된다. bellow는 꼬리가 길어서 조용한 구간이 평균을 끌어내린다.
// 그래서 EBU R128식 게이팅: 10ms 프레임 중 큰 쪽 40%만으로 라우드니스를 잰다.
// = "소리의 큰 부분"끼리 맞추므로 길이가 달라도 체감 음량이 맞는다.
export function gatedLoudness(buf) {
  const hop = Math.max(1, Math.floor(SR * 0.01))
  const frames = []
  for (let i = 0; i + hop <= buf.length; i += hop) {
    let s = 0
    for (let j = 0; j < hop; j++) s += buf[i + j] * buf[i + j]
    frames.push(s / hop)
  }
  if (!frames.length) return 0
  frames.sort((a, b) => b - a)
  const keep = Math.max(1, Math.round(frames.length * 0.4))
  let sum = 0
  for (let i = 0; i < keep; i++) sum += frames[i]
  return Math.sqrt(sum / keep)
}

// targetLoudness 기준값은 이 소리들이 대체한 구 자산의 실측치다:
// zombieDeath gated=0.200 / zombieHeavyDeath gated=0.229 (라이브러리 87개 중앙값 0.190).
// 처음엔 0.36~0.40으로 뽑았다가 라이브러리 전체를 다시 재고 되돌렸다 — 그 값이면
// 사망음이 전 음원 중 최상위권 라우드니스가 되어 난전에서 믹스를 다 잡아먹는다.
// 등청감 보정은 유지: 고음(shriek)은 낮게, 저음(bellow)은 높게.
function levelToTarget(out, target) {
  const n = out.length
  const loud0 = gatedLoudness(out)
  const norm = loud0 > 0 ? target / loud0 : 1

  // tanh 소프트 리미터 — 크레스트 팩터를 줄여 피크를 잡으면서 몸통은 살린다.
  // 하드 리니어 감쇠로 피크를 맞추면 bellow처럼 스파이크가 큰 소리만 확 작아진다.
  const SHAPE = 1.4
  // 0.89: 손실 압축(ogg/mp3)은 디코드 시 원본보다 피크가 살짝 넘친다.
  // 0.95로 두면 bellow 디코드 피크가 1.00까지 올라가 재생 클리핑 위험이 있었다.
  const shapeNorm = 0.89 / Math.tanh(SHAPE)
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * norm * SHAPE) * shapeNorm

  // 리미팅으로 달라진 라우드니스를 다시 목표에 맞춘다(피크는 0.97로 하드 가드).
  const loud1 = gatedLoudness(out)
  let trim = loud1 > 0 ? target / loud1 : 1
  let peak = 0
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i] * trim))
  // 0.85: 0.90으로 두면 bellow의 ogg 디코드에서 4샘플이 -32768로 포화했다(실측).
  // Vorbis 디코드 오버슈트를 흡수할 여유를 더 준다.
  if (peak > 0.85) trim *= 0.85 / peak

  const fadeIn = Math.floor(SR * 0.0015)
  const fadeOut = Math.floor(SR * 0.006)
  for (let i = 0; i < n; i++) {
    let k = trim
    if (i < fadeIn) k *= i / fadeIn
    if (i > n - fadeOut) k *= (n - i) / fadeOut
    out[i] *= k
  }
  return out
}

// ── WAV ───────────────────────────────────────────────────────────────────────
export function writeWav(filepath, samples) {
  const len = samples.length
  const buf = Buffer.alloc(44 + len * 2)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + len * 2, 4)
  buf.write('WAVE', 8)
  buf.write('fmt ', 12)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(SR, 24)
  buf.writeUInt32LE(SR * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(len * 2, 40)
  for (let i = 0; i < len; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2)
  }
  mkdirSync(dirname(filepath), { recursive: true })
  writeFileSync(filepath, buf)
}

// ── 코스트런식 사망 발성 (2026-12-12) ─────────────────────────────────────────
// public/minigame/sltera-run/audio.js zombieDeath()의 WebAudio 그래프를 샘플 단위로 그대로 옮겼다:
//   톱니파(PolyBLEP — 22.05kHz에서 접힘 잡음 억제) f0→f1 지수 하강 + 사인 비브라토(detune, 센트)
//   + 숨소리 노이즈(0.08) → 병렬 밴드패스 3개(WebAudio/RBJ bandpass, Q 6/9/12, 게인 1/0.6/0.25)가
//   모음 v0→v1로 미끄러짐(+0.03초부터 길이의 70% 지점까지 선형) → 꼬리 가르랑(사각파 AM, 깊이 0.55, 0.06초 페이드인)
//   → 35ms 지수 어택, 마지막 35% 지수 릴리스.
// 코스트런은 매번 피치 0.85~1.25배·길이 ±10%를 무작위로 주지만, 여기서는 파일 하나에 값을 고정한다(시드 고정 = 재현 가능).
// 무작위 폭은 게임 쪽 playbackRate가 맡는다(버스 판 busRampageAudio.js).
export const FORMANTS = Object.freeze({
  u: [300, 870, 2240], er: [490, 1350, 1690], e: [530, 1840, 2480], schwa: [500, 1500, 2500],
  o: [570, 840, 2410], a: [730, 1090, 2440],
})
const BAND_Q = [6, 9, 12]
const BAND_GAIN = [1, 0.6, 0.25]
const ATTACK_SEC = 0.035
const RELEASE_FRAC = 0.35
const GLIDE_START_SEC = 0.03
const GLIDE_END_FRAC = 0.7
const GARGLE_DEPTH = 0.55
const GARGLE_FADE_SEC = 0.06
const ENV_FLOOR = 0.0001

function polyBlep(t, dt) {
  if (t < dt) { t /= dt; return t + t - t * t - 1 }
  if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1 }
  return 0
}

// 2026-11-14 저음 금지 규칙의 원래 정의 그대로: 윤곽 최저값(끝 피치) × 비브라토 골짜기. 꺼져 가는 꼬리까지 포함한다.
export function deathVoiceMinF0Hz(spec) {
  return Math.min(...spec.pitch) * Math.pow(2, -spec.vib / 1200)
}

export function synthDeathVoice(spec) {
  const dur = spec.dur
  const n = Math.floor(SR * dur)
  const out = new Float32Array(n)
  const rnd = mulberry32(spec.seed)
  const [f0, f1] = spec.pitch
  const v0 = FORMANTS[spec.v0]
  const v1 = FORMANTS[spec.v1]
  const st = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]] // x1, x2, y1, y2
  const relStart = dur * (1 - RELEASE_FRAC)
  const glideEnd = dur * GLIDE_END_FRAC
  const gargStart = dur * (1 - (spec.gargle || 0))
  let phase = 0
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const cents = spec.vib * Math.sin(PI2 * spec.vibHz * t)
    const f = f0 * Math.pow(f1 / f0, t / dur) * Math.pow(2, cents / 1200)
    const dt = f / SR
    phase += dt
    if (phase >= 1) phase -= 1
    const src = 2 * phase - 1 - polyBlep(phase, dt) + (spec.breath ?? 0.08) * (rnd() * 2 - 1)

    const k = t <= GLIDE_START_SEC ? 0 : t >= glideEnd ? 1 : (t - GLIDE_START_SEC) / (glideEnd - GLIDE_START_SEC)
    let acc = 0
    for (let b = 0; b < 3; b++) {
      const F = v0[b] + (v1[b] - v0[b]) * k
      const w = PI2 * F / SR
      const alpha = Math.sin(w) / (2 * BAND_Q[b])
      const a0 = 1 + alpha
      const b0 = alpha / a0
      const a1 = -2 * Math.cos(w) / a0
      const a2 = (1 - alpha) / a0
      const s = st[b]
      const y = b0 * src - b0 * s[1] - a1 * s[2] - a2 * s[3]
      s[1] = s[0]; s[0] = src; s[3] = s[2]; s[2] = y
      acc += BAND_GAIN[b] * y
    }

    let garg = 1
    if (spec.gargle && t >= gargStart) {
      const depth = GARGLE_DEPTH * Math.min(1, (t - gargStart) / GARGLE_FADE_SEC)
      garg = 1 + depth * (Math.sin(PI2 * spec.gargleHz * (t - gargStart)) >= 0 ? 1 : -1)
    }

    let env = 1
    if (t < ATTACK_SEC) env = ENV_FLOOR * Math.pow(1 / ENV_FLOOR, t / ATTACK_SEC)
    else if (t > relStart) env = Math.pow(ENV_FLOOR, (t - relStart) / (dur - relStart))
    out[i] = acc * garg * env
  }
  if (spec.hpHz) highpassInPlace(out, spec.hpHz)
  return levelToTarget(out, spec.targetLoudness ?? 0.2)
}

// ── 5종 사망 발성 사양 ────────────────────────────────────────────────────────
// 코스트런 4종(uurgh/bleh/ohhh/gwaa)에서 출발. 음색(모음·밴드패스·가르랑·비브라토)은 그대로, 피치만 올렸다(테이프 배속 없음 —
// 포먼트는 코스트런 값 그대로). 리뷰(2026-12-12): 1차안(코스트런 × 1.2~1.4)은 지금 나가는 파일보다 6~13반음 낮아
// 11-15 Terry 「피치 올리고 캐주얼하게」를 되돌렸다 → 1차안 × 1.2로 올려, 2026-11-14 저음 금지 규칙의 원래 정의
// (윤곽 최저값 × 비브라토 골짜기 ≥ 160Hz)를 끝 피치까지 지킨다. Bellow만 끝 피치를 × 1.34로 더 올렸다(하강 폭이 가장 커서).
// 버스 판은 여기에 playbackRate 1.0~1.2배를 더 얹는다(내리지 않는다). 길이는 지금까지의 파일(테이프 1.45배속 후) 길이에 맞췄다.
// pitch = [시작 Hz, 끝 Hz], vib = 센트, gargle = 꼬리 가르랑이 차지하는 길이 비율(0 = 없음).
// targetLoudness = 교체 전 파일의 게이트 라우드니스(디코드 실측 0.198/0.212/0.177/0.200/0.231)와 같은 값.
export const VOICES = {
  // "블레" — 짧고 가벼운 기본 사망음. 코스트런 bleh(235→150Hz, 0.32초) × 약 1.48.
  zombieDeathGrunt: {
    dur: 0.26, pitch: [348, 222], v0: 'e', v1: 'schwa', gargle: 0, gargleHz: 0, vib: 15, vibHz: 6.4,
    seed: 0x1001, targetLoudness: 0.2, hpHz: 110,
  },
  // "우어억" — 낮은 uurgh + 꼬리 가르랑. 코스트런 uurgh(175→100Hz, 0.55초) × 약 1.63.
  zombieDeathHeavy: {
    dur: 0.43, pitch: [282, 166], v0: 'u', v1: 'er', gargle: 0.45, gargleHz: 27, vib: 30, vibHz: 5.8,
    seed: 0x2002, targetLoudness: 0.21, hpHz: 110,
  },
  // "과아" — 가장 높고 가장 짧다. 코스트런 gwaa(265→170Hz, 0.38초) × 약 1.56.
  zombieDeathShriek: {
    dur: 0.24, pitch: [414, 264], v0: 'u', v1: 'a', gargle: 0.3, gargleHz: 31, vib: 25, vibHz: 7.3,
    seed: 0x3003, targetLoudness: 0.175, hpHz: 110,
  },
  // "우르르륵" — 가르랑이 거의 전부인 uurgh. 가르랑을 길이의 75%로 늘리고 조금 빠르게(30Hz).
  zombieDeathGurgle: {
    dur: 0.35, pitch: [294, 174], v0: 'u', v1: 'er', gargle: 0.75, gargleHz: 30, vib: 30, vibHz: 6.6,
    seed: 0x4004, targetLoudness: 0.2, hpHz: 110,
  },
  // "오오우" — 가장 긴 ohhh, 깊은 비브라토로 김 빠지듯 내려간다. 코스트런 ohhh(205→85Hz, 0.62초) × 약 1.7(시작)~2.0(끝).
  zombieDeathBellow: {
    dur: 0.58, pitch: [348, 168], v0: 'o', v1: 'u', gargle: 0, gargleHz: 0, vib: 55, vibHz: 5.6,
    seed: 0x5005, targetLoudness: 0.23, hpHz: 110,
  },
}

// ── 실행 ──────────────────────────────────────────────────────────────────────
// import 되었을 때는 생성하지 않는다(테스트가 VOICES/synthDeathVoice만 읽을 수 있게).
if (process.argv[1] && process.argv[1].endsWith('generate_zombie_death_voices.mjs')) {
  const filter = process.argv[2]
  mkdirSync(TMP, { recursive: true })
  mkdirSync(OUT, { recursive: true })
  let made = 0
  for (const [id, spec] of Object.entries(VOICES)) {
    if (filter && !id.includes(filter)) continue
    const wav = join(TMP, `${id}.wav`)
    writeWav(wav, synthDeathVoice(spec))
    const ogg = join(OUT, `${id}.ogg`)
    const mp3 = join(OUT, `${id}.mp3`)
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', wav, '-c:a', 'libvorbis', '-q:a', '2', '-ar', String(SR), ogg])
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', wav, '-c:a', 'libmp3lame', '-b:a', '64k', '-ar', String(SR), mp3])
    console.log(`ok ${id}  (${spec.dur.toFixed(2)}s, ${spec.pitch[0]}→${spec.pitch[1]}Hz, ${spec.v0}→${spec.v1})`)
    made++
  }
  rmSync(TMP, { recursive: true, force: true })
  console.log(`\n${made}개 좀비 사망 발성 생성 완료 -> public/sfx/enemies/`)
}
