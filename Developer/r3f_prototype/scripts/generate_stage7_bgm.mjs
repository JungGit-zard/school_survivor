/**
 * Stage 7 「학교 앞 마을」 전용 BGM 생성기 (2026-12-01 soundmini, Terry "다 만들어").
 *
 * 외부 샘플·기존 곡 없음. 이 파일의 악보(코드 진행·선율)와 합성 레시피가 곡의 전부다.
 * - 104 BPM, C장조(B 구간은 A단조 색), 40마디 ≈ 92.3초, 처음으로 이음매 없이 돈다.
 * - 1·2·5·6스테이지 곡(약 103 BPM·C장조·평균 -19.6dBFS·피크 약 -3dBFS)과 같은 음량대로 맞춘다.
 *   스테이지 사이 브리지(streamingBgm)에서 음량이 튀지 않게 하기 위해서다.
 * - 버스 경적과 헷갈리지 않게 경적·브라스 같은 음색은 곡에 넣지 않는다(경적은 피해가 있는 예고음이다).
 * - 잡음은 고정 시드라 몇 번을 돌려도 같은 곡이 나온다(재현 가능).
 *
 * 실행:  FFMPEG_BINARY=node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe node scripts/generate_stage7_bgm.mjs
 * 출력:  public/music/stage7_village.mp3 (MP3 96kbps 스테레오 44.1kHz)
 */

import { mkdirSync, unlinkSync, writeFileSync } from 'fs'
import { execFileSync } from 'child_process'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const __dir = dirname(fileURLToPath(import.meta.url))
const OUT_MP3 = join(__dir, '../public/music/stage7_village.mp3')

const SR = 44100
const PI2 = Math.PI * 2
const BPM = 104
const SIXTEENTH = 60 / BPM / 4
const BAR = SIXTEENTH * 16
const TAIL_SEC = 4 // 리버브·딜레이 꼬리. 끝에서 넘친 꼬리는 곡 첫머리에 겹쳐 이음매를 지운다.
// 지각 음량(LUFS)을 1·2·5·6스테이지 곡(약 -16 LUFS)에 가깝게 맞추는 평균 목표. 이 곡은 저역 비중이 커서
// 같은 RMS면 더 작게 들리므로 RMS는 기존 곡(-19.6)보다 조금 높게 잡는다. 천장 -3dBFS는 그대로.
const TARGET_RMS_DB = -18.0
const CEILING = 0.7 // 약 -3.1dBFS

// ── 고정 시드 난수 ───────────────────────────────────────────────────────────
let seed = 0x57a9e7
function rnd() {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const noise = () => rnd() * 2 - 1

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12)

// ── 악보 ─────────────────────────────────────────────────────────────────────
// 코드: [베이스 MIDI, 화음 MIDI 셋]. 한 마디에 한 개 또는 두 개(반 마디씩).
const CH = {
  C: [48, [60, 64, 67]],
  Am: [45, [57, 60, 64]],
  F: [41, [57, 60, 65]],
  G: [43, [59, 62, 67]],
  Dm: [38, [57, 62, 65]],
  Em: [40, [55, 59, 64]],
}
const INTRO = [['C'], ['Am'], ['F'], ['G']]
const A_CHORDS = [['C'], ['Am'], ['F'], ['G'], ['C'], ['Am'], ['Dm', 'G'], ['C']]
const B_CHORDS = [['Am'], ['F'], ['C'], ['G'], ['Am'], ['F'], ['Dm'], ['G']]
const C_CHORDS = [['F'], ['G'], ['Em'], ['Am'], ['F'], ['G'], ['Dm'], ['G']]

// 선율: 마디마다 [MIDI 또는 null(쉼), 16분음표 길이] — 각 마디 합 16.
const MEL_A = [
  [[76, 2], [79, 2], [84, 4], [83, 2], [79, 2], [76, 4]],
  [[81, 4], [79, 2], [76, 2], [72, 4], [null, 2], [76, 2]],
  [[77, 2], [81, 2], [84, 2], [81, 2], [79, 4], [77, 2], [76, 2]],
  [[74, 6], [null, 2], [67, 2], [71, 2], [74, 2], [77, 2]],
  [[76, 2], [79, 2], [84, 4], [86, 2], [84, 2], [83, 2], [79, 2]],
  [[81, 6], [76, 2], [81, 2], [83, 2], [84, 4]],
  [[86, 2], [84, 2], [81, 2], [77, 2], [79, 2], [83, 2], [86, 4]],
  [[84, 8], [null, 4], [79, 2], [76, 2]],
]
const MEL_B = [
  [[69, 2], [72, 2], [76, 2], [81, 2], [79, 2], [76, 2], [72, 2], [76, 2]],
  [[77, 4], [76, 2], [77, 2], [81, 4], [null, 4]],
  [[79, 2], [76, 2], [72, 2], [76, 2], [79, 2], [84, 2], [83, 2], [79, 2]],
  [[74, 4], [79, 4], [77, 4], [74, 4]],
  [[81, 2], [81, 2], [null, 2], [81, 2], [83, 2], [84, 2], [83, 2], [81, 2]],
  [[77, 4], [81, 4], [84, 6], [null, 2]],
  [[86, 2], [84, 2], [81, 2], [77, 2], [74, 4], [77, 4]],
  [[86, 2], [83, 2], [79, 2], [74, 2], [77, 2], [79, 2], [83, 4]],
]
const MEL_C = [
  [[81, 16]], [[83, 16]], [[79, 16]], [[84, 8], [88, 8]],
  [[89, 8], [88, 4], [84, 4]], [[86, 16]], [[77, 8], [81, 8]], [[83, 8], [86, 4], [89, 4]],
]
const MEL_TURN = [
  [[null, 8], [79, 2], [84, 2], [88, 4]],
  [[84, 4], [81, 4], [76, 8]],
  [[77, 2], [81, 2], [84, 2], [89, 2], [88, 4], [84, 4]],
  [[86, 4], [83, 4], [79, 2], [74, 2], [71, 2], [67, 2]],
]

// 구간표(40마디): 인트로4 → A8 → B8 → A'8(종 겹침) → C8(가벼운 리듬) → 되돌이4
const SECTIONS = [
  { name: 'intro', chords: INTRO, melody: null, drums: 'intro', bellArp: 'eighths' },
  { name: 'A', chords: A_CHORDS, melody: MEL_A, drums: 'full' },
  { name: 'B', chords: B_CHORDS, melody: MEL_B, drums: 'drive', pad: true },
  { name: 'A2', chords: A_CHORDS, melody: MEL_A, drums: 'full', bellDouble: true },
  { name: 'C', chords: C_CHORDS, melody: MEL_C, drums: 'light', pad: true, bellArp: 'sixteenths', softLead: true },
  { name: 'turn', chords: INTRO, melody: MEL_TURN, drums: 'fill' },
]
const TOTAL_BARS = SECTIONS.reduce((n, s) => n + s.chords.length, 0)
const LOOP_SEC = TOTAL_BARS * BAR
const N = Math.round(LOOP_SEC * SR)
const NT = N + Math.round(TAIL_SEC * SR)

// ── 버스(출력 버퍼) ──────────────────────────────────────────────────────────
const L = new Float32Array(NT)
const R = new Float32Array(NT)
const reverbSend = new Float32Array(NT)
const delaySend = new Float32Array(NT)

function panGains(pan) {
  const a = (pan + 1) * Math.PI / 4
  return [Math.cos(a), Math.sin(a)]
}
function put(i, v, gl, gr, rev = 0, dly = 0) {
  if (i < 0 || i >= NT) return
  L[i] += v * gl; R[i] += v * gr
  if (rev) reverbSend[i] += v * rev
  if (dly) delaySend[i] += v * dly
}

// polyBLEP — 사각·톱니의 접힘(에일리어싱)을 줄여 '쇳소리'를 누그러뜨린다.
function blep(t, dt) {
  if (t < dt) { t /= dt; return t + t - t * t - 1 }
  if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1 }
  return 0
}
function pulse(ph, dt, width) {
  const naive = ph < width ? 1 : -1
  return naive + blep(ph, dt) - blep((ph - width + 1) % 1, dt)
}
function saw(ph, dt) { return 2 * ph - 1 - blep(ph, dt) }
function tri(ph) { return 1 - 4 * Math.abs(ph - 0.5) }

// ── 악기 ─────────────────────────────────────────────────────────────────────
// 음 하나: ADSR + 2단 저역통과. render(ph, dt, t) → 원파형.
function note({ start, dur, freq, vol, pan = 0, attack = 0.005, decay = 0.1, sustain = 0.7, release = 0.06,
  cutoff = 3000, wave, vibDepth = 0, vibRate = 5.5, vibDelay = 0.15, rev = 0, dly = 0, detune = 0 }) {
  const [gl, gr] = panGains(pan)
  const i0 = Math.round(start * SR)
  const total = dur + release
  const n = Math.round(total * SR)
  const a = 1 - Math.exp(-PI2 * cutoff / SR)
  let ph = rnd(), lp1 = 0, lp2 = 0
  const f0 = freq * Math.pow(2, detune / 1200)
  for (let k = 0; k < n; k++) {
    const t = k / SR
    let env
    if (t < attack) env = t / attack
    else if (t < attack + decay) env = 1 - (1 - sustain) * ((t - attack) / decay)
    else env = sustain
    if (t > dur) env *= Math.max(0, 1 - (t - dur) / release)
    const vib = vibDepth && t > vibDelay ? 1 + vibDepth * Math.sin(PI2 * vibRate * (t - vibDelay)) * Math.min(1, (t - vibDelay) / 0.2) : 1
    const f = f0 * vib
    const dt = f / SR
    ph += dt; if (ph >= 1) ph -= 1
    const s = wave(ph, dt, t)
    lp1 += a * (s - lp1); lp2 += a * (lp1 - lp2)
    put(i0 + k, lp2 * env * vol, gl, gr, rev, dly)
  }
}

// 지수 감쇠 부분음(종·마림바 계열). 버스 경적과 겹치지 않는 맑은 타악 음색.
function bell({ start, freq, vol, pan = -0.35, tau = 0.35, rev = 0.35 }) {
  const [gl, gr] = panGains(pan)
  const i0 = Math.round(start * SR)
  const partials = [[1, 1, 1], [2.76, 0.32, 0.45], [5.4, 0.12, 0.25], [2, 0.18, 0.7]]
  const n = Math.round(tau * 6 * SR)
  for (let k = 0; k < n; k++) {
    const t = k / SR
    let s = 0
    for (const [ratio, amp, tm] of partials) s += amp * Math.sin(PI2 * freq * ratio * t) * Math.exp(-t / (tau * tm))
    const atk = t < 0.002 ? t / 0.002 : 1
    put(i0 + k, s * atk * vol, gl, gr, rev, 0)
  }
}

function kick(start, vol) {
  const i0 = Math.round(start * SR)
  const n = Math.round(0.45 * SR)
  let ph = 0
  for (let k = 0; k < n; k++) {
    const t = k / SR
    const f = 45 + 105 * Math.exp(-t / 0.035)
    ph += f / SR
    const body = Math.sin(PI2 * ph) * Math.exp(-t / 0.16)
    const click = noise() * Math.exp(-t / 0.003) * 0.25
    put(i0 + k, (body + click) * vol, 0.707, 0.707, 0.02, 0)
  }
}

function snare(start, vol) {
  const i0 = Math.round(start * SR)
  const n = Math.round(0.35 * SR)
  let ph = 0, lp = 0, hpPrev = 0, hp = 0
  for (let k = 0; k < n; k++) {
    const t = k / SR
    ph += (190 - 30 * Math.min(1, t / 0.05)) / SR
    const tone = Math.sin(PI2 * ph) * Math.exp(-t / 0.05) * 0.55
    const w = noise()
    lp += 0.45 * (w - lp)
    hp = 0.9 * (hp + lp - hpPrev); hpPrev = lp
    const rattle = hp * Math.exp(-t / 0.085)
    put(i0 + k, (tone + rattle) * vol, 0.72, 0.69, 0.22, 0)
  }
}

function hat(start, vol, open = false) {
  const i0 = Math.round(start * SR)
  const tau = open ? 0.11 : 0.022
  const n = Math.round(tau * 6 * SR)
  let prevIn = 0, hp = 0
  const [gl, gr] = panGains(0.25)
  for (let k = 0; k < n; k++) {
    const t = k / SR
    const w = noise()
    hp = 0.55 * (hp + w - prevIn); prevIn = w
    put(i0 + k, hp * Math.exp(-t / tau) * vol, gl, gr, 0.05, 0)
  }
}

// 셰이커: 5~10kHz 대역 잡음의 짧은 '착'. 왼쪽으로 살짝(하이햇은 오른쪽).
function shaker(start, vol) {
  const i0 = Math.round(start * SR)
  const n = Math.round(0.07 * SR)
  let prevIn = 0, hp = 0, lp = 0
  const [gl, gr] = panGains(-0.35)
  for (let k = 0; k < n; k++) {
    const t = k / SR
    const w = noise()
    hp = 0.4 * (hp + w - prevIn); prevIn = w
    lp += 0.6 * (hp - lp)
    const env = (t < 0.008 ? t / 0.008 : 1) * Math.exp(-t / 0.025)
    put(i0 + k, lp * env * vol, gl, gr, 0, 0)
  }
}

function crash(start, vol) {
  const i0 = Math.round(start * SR)
  const n = Math.round(2.2 * SR)
  let prevIn = 0, hp = 0
  for (let k = 0; k < n; k++) {
    const t = k / SR
    const w = noise()
    hp = 0.7 * (hp + w - prevIn); prevIn = w
    const env = Math.exp(-t / 0.55) * (t < 0.004 ? t / 0.004 : 1)
    put(i0 + k, hp * env * vol, 0.6, 0.8, 0.25, 0)
  }
}

// ── 패턴 ─────────────────────────────────────────────────────────────────────
// 통통 튀는 마을 베이스: 근음·옥타브·5도를 오간다. [반음 간격, 16분 위치, 길이(16분)]
const BASS_PATTERN = [[0, 0, 2], [0, 3, 1], [12, 4, 2], [0, 6, 2], [7, 8, 2], [0, 10, 2], [12, 12, 2], [7, 14, 2]]
const STAB_STEPS = [2, 6, 10, 14]

function chordsAt(chords, step) {
  return chords.length === 2 && step >= 8 ? CH[chords[1]] : CH[chords[0]]
}

function renderBar(section, barInSection, barStart, globalBar) {
  const chords = section.chords[barInSection]
  const s16 = (step) => barStart + step * SIXTEENTH
  const lastBarOfSong = globalBar === TOTAL_BARS - 1

  // 드럼
  const d = section.drums
  for (let step = 0; step < 16; step++) {
    const t = s16(step)
    const kickSteps = d === 'light' ? [0, 8] : d === 'intro' && barInSection < 2 ? [0, 8] : [0, 8, 10]
    if (kickSteps.includes(step)) kick(t, step === 0 ? 0.6 : 0.5)
    const snareOn = d !== 'intro' || barInSection >= 2
    if (snareOn && (step === 4 || step === 12)) snare(t, d === 'light' ? 0.42 : 0.58)
    if (d === 'drive' && step === 15 && barInSection % 2 === 1) snare(t, 0.22)
    if (step % 2 === 0) hat(t, step % 4 === 2 ? 0.5 : 0.32)
    else if (d === 'drive' || (d === 'full' && step === 7)) hat(t, 0.2)
    if (step === 14 && barInSection % 2 === 1 && d !== 'light') hat(t, 0.32, true)
    // 셰이커: 고역을 채워 1·2·5·6스테이지 곡과 비슷한 밝기로(조용한 C 구간·인트로 앞 두 마디 제외)
    if (d !== 'light' && !(d === 'intro' && barInSection < 2)) shaker(t, step % 2 ? 0.2 : 0.11)
  }
  if (lastBarOfSong) {
    // 마지막 두 박 스네어 롤(점점 세게) → 첫 마디 크래시로 이어진다.
    for (let step = 8; step < 16; step++) snare(s16(step), 0.16 + 0.04 * (step - 8))
  }
  if (barInSection === 0) crash(barStart, 0.24)

  // 베이스
  for (const [semi, step, len] of BASS_PATTERN) {
    const [root] = chordsAt(chords, step)
    note({ start: s16(step), dur: len * SIXTEENTH * 0.85, freq: mtof(root + semi), vol: 0.19, pan: 0,
      attack: 0.004, decay: 0.08, sustain: 0.65, release: 0.03, cutoff: 900,
      wave: (ph, dt) => 0.6 * pulse(ph, dt, 0.5) + 0.7 * Math.sin(PI2 * ph) })
  }

  // 뒷박 화음 스탭(좌우로 번갈아)
  STAB_STEPS.forEach((step, idx) => {
    const [, triad] = chordsAt(chords, step)
    for (const m of triad) {
      for (const [det, pan] of [[-7, -0.45], [7, 0.45]]) {
        note({ start: s16(step), dur: SIXTEENTH * 1.1, freq: mtof(m), vol: 0.12, pan: pan * (idx % 2 ? 1 : 0.6), detune: det,
          attack: 0.003, decay: 0.09, sustain: 0.25, release: 0.05, cutoff: 3400, rev: 0.25, wave: saw })
      }
    }
  })

  // 패드(B·C 구간): 부드러운 삼각파 화음
  if (section.pad) {
    const halves = chords.length === 2 ? [[0, 8], [8, 8]] : [[0, 16]]
    for (const [step, len] of halves) {
      const [, triad] = chordsAt(chords, step)
      triad.forEach((m, j) => {
        note({ start: s16(step), dur: len * SIXTEENTH, freq: mtof(m), vol: 0.09, pan: [-0.5, 0, 0.5][j],
          attack: 0.25, decay: 0.3, sustain: 0.8, release: 0.35, cutoff: 2200, rev: 0.5, wave: (ph) => tri(ph) })
      })
    }
  }

  // 종 아르페지오
  if (section.bellArp) {
    const every = section.bellArp === 'sixteenths' ? 1 : 2
    const order = [0, 1, 2, 1, 0, 2, 1, 2]
    for (let step = 0; step < 16; step += every) {
      const [, triad] = chordsAt(chords, step)
      const m = triad[order[(step / every) % order.length]] + 12
      bell({ start: s16(step), freq: mtof(m), vol: section.bellArp === 'sixteenths' ? 0.09 : 0.13, tau: 0.22 })
    }
  }

  // 선율
  if (section.melody) {
    let step = 0
    for (const [m, len] of section.melody[barInSection]) {
      if (m != null) {
        const start = s16(step)
        const dur = len * SIXTEENTH * (len <= 2 ? 0.78 : 0.92)
        if (section.softLead) {
          note({ start, dur, freq: mtof(m), vol: 0.22, pan: 0.05, attack: 0.03, decay: 0.2, sustain: 0.75, release: 0.18,
            cutoff: 4200, vibDepth: 0.006, vibRate: 5, rev: 0.4, dly: 0.35,
            wave: (ph, dt) => 0.55 * tri(ph) + 0.45 * pulse(ph, dt, 0.5) })
        } else {
          note({ start, dur, freq: mtof(m), vol: 0.2, pan: 0.05, attack: 0.006, decay: 0.12, sustain: 0.7, release: 0.07,
            cutoff: 5200, vibDepth: 0.004, vibRate: 5.5, rev: 0.25, dly: 0.3, wave: (ph, dt) => pulse(ph, dt, 0.25) })
        }
        if (section.bellDouble) bell({ start, freq: mtof(m + 12), vol: 0.08, pan: -0.4, tau: 0.25 })
      }
      step += len
    }
  }
}

// ── 이펙트 ───────────────────────────────────────────────────────────────────
function pingPongDelay() {
  const d = Math.round(SIXTEENTH * 3 * SR) // 점8분
  const bufL = new Float32Array(NT), bufR = new Float32Array(NT)
  let lp = 0
  // 왼쪽 → 오른쪽 → 왼쪽(되먹임 0.38, 되먹임 경로만 저역통과로 어둡게)으로 메아리가 오간다.
  for (let i = 0; i < NT; i++) {
    const tapL = i >= d ? bufL[i - d] : 0
    const tapR = i >= d ? bufR[i - d] : 0
    lp += 0.35 * (tapR - lp)
    bufL[i] = delaySend[i] + lp * 0.38
    bufR[i] = tapL
    L[i] += tapL * 0.5
    R[i] += tapR * 0.5
  }
}

function reverb() {
  const combs = [1116, 1188, 1277, 1356]
  const aps = [556, 441]
  for (const [out, spread] of [[L, 0], [R, 23]]) {
    const wet = new Float32Array(NT)
    for (const base of combs) {
      const len = base + spread
      const buf = new Float32Array(len)
      let idx = 0, filt = 0
      for (let i = 0; i < NT; i++) {
        const y = buf[idx]
        filt = y * 0.7 + filt * 0.3
        buf[idx] = reverbSend[i] + filt * 0.8
        wet[i] += y
        if (++idx >= len) idx = 0
      }
    }
    for (const base of aps) {
      const len = base + spread
      const buf = new Float32Array(len)
      let idx = 0
      for (let i = 0; i < NT; i++) {
        const b = buf[idx]
        const y = -wet[i] + b
        buf[idx] = wet[i] + b * 0.5
        wet[i] = y
        if (++idx >= len) idx = 0
      }
    }
    for (let i = 0; i < NT; i++) out[i] += wet[i] * 0.045
  }
}

// ── 렌더 ─────────────────────────────────────────────────────────────────────
let globalBar = 0
for (const section of SECTIONS) {
  for (let b = 0; b < section.chords.length; b++) {
    renderBar(section, b, globalBar * BAR, globalBar)
    globalBar++
  }
}
pingPongDelay()
reverb()

// 끝에서 넘친 꼬리를 첫머리에 접어 넣는다 → 마지막 샘플 다음이 첫 샘플로 자연스럽게 이어진다.
for (let i = N; i < NT; i++) { L[i - N] += L[i]; R[i - N] += R[i] }

// 직류 제거(아주 낮은 고역통과) 후 목표 평균 음량·천장으로 맞춘다.
function dcBlock(x) {
  let prevIn = 0, y = 0
  for (let i = 0; i < N; i++) { const v = x[i]; y = v - prevIn + 0.9995 * y; prevIn = v; x[i] = y }
}
dcBlock(L); dcBlock(R)
function rmsDb(gain) {
  let sum = 0
  for (let i = 0; i < N; i++) {
    const l = CEILING * Math.tanh(gain * L[i] / CEILING), r = CEILING * Math.tanh(gain * R[i] / CEILING)
    sum += l * l + r * r
  }
  return 10 * Math.log10(sum / (2 * N))
}
let lo = 0.1, hi = 40
for (let k = 0; k < 40; k++) {
  const mid = Math.sqrt(lo * hi)
  if (rmsDb(mid) < TARGET_RMS_DB) lo = mid; else hi = mid
}
const gain = Math.sqrt(lo * hi)

const wavPath = OUT_MP3.replace(/\.mp3$/, '.wav')
const buf = Buffer.alloc(44 + N * 4)
buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4)
buf.write('WAVE', 8); buf.write('fmt ', 12)
buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22)
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34)
buf.write('data', 36); buf.writeUInt32LE(N * 4, 40)
let peak = 0
for (let i = 0; i < N; i++) {
  const l = CEILING * Math.tanh(gain * L[i] / CEILING)
  const r = CEILING * Math.tanh(gain * R[i] / CEILING)
  peak = Math.max(peak, Math.abs(l), Math.abs(r))
  buf.writeInt16LE(Math.round(l * 32767), 44 + i * 4)
  buf.writeInt16LE(Math.round(r * 32767), 46 + i * 4)
}
mkdirSync(dirname(OUT_MP3), { recursive: true })
writeFileSync(wavPath, buf)
const ffmpeg = process.env.FFMPEG_BINARY || 'ffmpeg'
execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', wavPath, '-c:a', 'libmp3lame', '-b:a', '96k', '-ar', String(SR),
  '-metadata', 'title=Stage 7 Village (procedural)', '-metadata', 'artist=Escape! zombie school', OUT_MP3])
if (!process.argv.includes('--keep-wav')) unlinkSync(wavPath)
console.log(`stage7 BGM: ${TOTAL_BARS} bars, ${LOOP_SEC.toFixed(2)}s, gain ${gain.toFixed(2)}, peak ${(20 * Math.log10(peak)).toFixed(1)}dBFS -> ${OUT_MP3}`)
