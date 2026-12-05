/**
 * Stage 8 「새싹 상점가」 전용 BGM 생성기 (2026-12-05 soundmini, 기획 Planner/stage8_market_street_plan_20261205.md §10).
 *
 * 외부 샘플·기존 곡 없음. 이 파일의 악보(코드 진행·선율)와 합성 레시피가 곡의 전부다.
 * 엔진(악기 함수·딜레이·리버브·꼬리 접기·음량 맞춤·MP3 인코딩)은 scripts/generate_stage7_bgm.mjs와 같은 방식이다.
 * - 108 BPM, F장조(B 구간은 D단조 색), 40마디 ≈ 88.9초, 처음으로 이음매 없이 돈다(꼬리를 첫머리에 접는다).
 * - 장날 시장 느낌: 쿵-짝 베이스(근음·5도), 뒷박 아코디언 화음, 아코디언풍 리드(A), 피리풍 리드(B), 나무 마림바, 목탁(우드블록).
 * - 게임 신호와 헷갈리지 않게 피한 음색:
 *     · 손종·쇳소리 종(「반짝 세일」 딸랑딸랑 stage8SaleBell) → 곡에는 나무 마림바만, 종 아르페지오 없음.
 *     · 길게 긁는 잡음 롤(셔터 드르르륵 stage8Shutter) → 스네어 롤 없음, 크래시도 작게.
 *     · 휘파람 상승음(뻥튀기 예고 stage8PopWhistle) → 피리풍 리드는 비브라토만, 긴 상승 글리산도 없음.
 * - 1·2·5·6·7스테이지 곡과 같은 음량대(평균 RMS -18dBFS 목표·천장 약 -3dBFS, 약 -16 LUFS)로 맞춘다.
 *   스테이지 사이 브리지(streamingBgm)에서 음량이 튀지 않게 하기 위해서다.
 * - 잡음은 고정 시드라 몇 번을 돌려도 같은 곡이 나온다(재현 가능).
 *
 * 실행:  FFMPEG_BINARY=node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe node scripts/generate_stage8_bgm.mjs
 * 출력:  public/music/stage8_market.mp3 (MP3 96kbps 스테레오 44.1kHz)
 */

import { mkdirSync, unlinkSync, writeFileSync } from 'fs'
import { execFileSync } from 'child_process'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const __dir = dirname(fileURLToPath(import.meta.url))
const OUT_MP3 = join(__dir, '../public/music/stage8_market.mp3')

const SR = 44100
const PI2 = Math.PI * 2
const BPM = 108
const SIXTEENTH = 60 / BPM / 4
const BAR = SIXTEENTH * 16
const TAIL_SEC = 4 // 리버브·딜레이 꼬리. 끝에서 넘친 꼬리는 곡 첫머리에 겹쳐 이음매를 지운다.
// 지각 음량을 스7 곡(-16.4 LUFS)·1·2·5·6 곡(약 -16 LUFS)에 맞춘 평균 목표(-18.0이면 -16.8 LUFS로 0.4dB 작았다).
const TARGET_RMS_DB = -17.6
const CEILING = 0.7 // 약 -3.1dBFS

// ── 고정 시드 난수 ───────────────────────────────────────────────────────────
let seed = 0x5e7a8b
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
  F: [41, [57, 60, 65]],
  Dm: [38, [57, 62, 65]],
  Bb: [46, [58, 62, 65]],
  C: [48, [55, 60, 64]],
  Gm: [43, [55, 58, 62]],
  Am: [45, [57, 60, 64]],
}
const INTRO = [['F'], ['Dm'], ['Bb'], ['C']]
const A_CHORDS = [['F'], ['F'], ['Bb'], ['C'], ['F'], ['Dm'], ['Gm', 'C'], ['F']]
const B_CHORDS = [['Dm'], ['Bb'], ['F'], ['C'], ['Dm'], ['Bb'], ['Gm'], ['C']]
const C_CHORDS = [['Bb'], ['C'], ['Am'], ['Dm'], ['Bb'], ['C'], ['Gm'], ['C']]

// 선율: 마디마다 [MIDI 또는 null(쉼), 16분음표 길이] — 각 마디 합 16. A는 F 5음 음계(F G A C D) 위주.
const MEL_A = [
  [[72, 2], [74, 2], [77, 4], [74, 2], [72, 2], [69, 4]],
  [[72, 3], [69, 1], [67, 2], [65, 2], [67, 4], [null, 2], [69, 2]],
  [[74, 2], [77, 2], [74, 2], [72, 2], [74, 4], [77, 2], [79, 2]],
  [[79, 6], [null, 2], [76, 2], [77, 2], [79, 2], [81, 2]],
  [[81, 2], [79, 2], [77, 4], [79, 2], [77, 2], [74, 2], [72, 2]],
  [[74, 6], [72, 2], [69, 2], [72, 2], [74, 4]],
  [[79, 2], [77, 2], [74, 2], [70, 2], [72, 2], [74, 2], [76, 4]],
  [[77, 8], [null, 4], [72, 2], [74, 2]],
]
const MEL_B = [
  [[74, 4], [77, 4], [81, 6], [null, 2]],
  [[82, 4], [81, 2], [79, 2], [77, 8]],
  [[77, 2], [79, 2], [81, 4], [84, 4], [81, 4]],
  [[79, 8], [76, 4], [72, 4]],
  [[74, 2], [77, 2], [81, 2], [86, 6], [84, 2], [81, 2]],
  [[82, 6], [81, 2], [79, 4], [77, 4]],
  [[79, 4], [74, 4], [70, 4], [74, 4]],
  [[76, 4], [79, 4], [84, 8]],
]
const MEL_C = [
  [[77, 16]], [[79, 16]], [[76, 8], [81, 8]], [[77, 8], [74, 8]],
  [[74, 4], [77, 4], [82, 8]], [[84, 8], [79, 8]], [[82, 8], [79, 4], [74, 4]], [[76, 8], [79, 4], [84, 4]],
]
const MEL_TURN = [
  [[null, 8], [72, 2], [77, 2], [81, 4]],
  [[81, 4], [77, 4], [74, 8]],
  [[74, 2], [77, 2], [82, 2], [86, 2], [84, 4], [82, 4]],
  [[79, 4], [76, 4], [72, 2], [74, 2], [76, 2], [79, 2]],
]

// 구간표(40마디): 인트로4 → A8(아코디언) → B8(피리) → A'8(아코디언+마림바 겹침) → C8(가벼운 리듬, 마림바 16분) → 되돌이4
const SECTIONS = [
  { name: 'intro', chords: INTRO, melody: null, drums: 'intro', marimbaArp: 'eighths' },
  { name: 'A', chords: A_CHORDS, melody: MEL_A, lead: 'accordion', drums: 'full' },
  { name: 'B', chords: B_CHORDS, melody: MEL_B, lead: 'flute', drums: 'drive', pad: true },
  { name: 'A2', chords: A_CHORDS, melody: MEL_A, lead: 'accordion', drums: 'full', marimbaDouble: true },
  { name: 'C', chords: C_CHORDS, melody: MEL_C, lead: 'flute', drums: 'light', pad: true, marimbaArp: 'sixteenths', softLead: true },
  { name: 'turn', chords: INTRO, melody: MEL_TURN, lead: 'accordion', drums: 'fill' },
]
for (const s of SECTIONS) {
  if (s.melody && s.melody.length !== s.chords.length) throw new Error(`${s.name}: melody bars ${s.melody.length} != chord bars ${s.chords.length}`)
  s.melody?.forEach((bar, i) => {
    const len = bar.reduce((n, [, l]) => n + l, 0)
    if (len !== 16) throw new Error(`${s.name} bar ${i + 1}: ${len} sixteenths, expected 16`)
  })
}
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
// 음 하나: ADSR + 2단 저역통과 + (선택) 트레몰로. render(ph, dt, t) → 원파형.
function note({ start, dur, freq, vol, pan = 0, attack = 0.005, decay = 0.1, sustain = 0.7, release = 0.06,
  cutoff = 3000, wave, vibDepth = 0, vibRate = 5.5, vibDelay = 0.15, rev = 0, dly = 0, detune = 0,
  tremDepth = 0, tremRate = 6 }) {
  const [gl, gr] = panGains(pan)
  const i0 = Math.round(start * SR)
  const total = dur + release
  const n = Math.round(total * SR)
  const a = 1 - Math.exp(-PI2 * cutoff / SR)
  let ph = rnd(), lp1 = 0, lp2 = 0
  const tremPhase = rnd() * PI2
  const f0 = freq * Math.pow(2, detune / 1200)
  for (let k = 0; k < n; k++) {
    const t = k / SR
    let env
    if (t < attack) env = t / attack
    else if (t < attack + decay) env = 1 - (1 - sustain) * ((t - attack) / decay)
    else env = sustain
    if (t > dur) env *= Math.max(0, 1 - (t - dur) / release)
    const vib = vibDepth && t > vibDelay ? 1 + vibDepth * Math.sin(PI2 * vibRate * (t - vibDelay)) * Math.min(1, (t - vibDelay) / 0.2) : 1
    const trem = tremDepth ? 1 - tremDepth * (0.5 + 0.5 * Math.sin(PI2 * tremRate * t + tremPhase)) : 1
    const f = f0 * vib
    const dt = f / SR
    ph += dt; if (ph >= 1) ph -= 1
    const s = wave(ph, dt, t)
    lp1 += a * (s - lp1); lp2 += a * (lp1 - lp2)
    put(i0 + k, lp2 * env * trem * vol, gl, gr, rev, dly)
  }
}

// 아코디언풍 리드: 살짝 어긋난 리드 두 장(펄스 폭 0.32·0.46)을 한 음으로. 트레몰로 5.8Hz로 풀무 숨결.
function accordion({ start, dur, freq, vol, pan = 0.08 }) {
  for (const [det, width, p] of [[-6, 0.32, pan - 0.12], [6, 0.46, pan + 0.12]]) {
    note({ start, dur, freq, vol: vol * 0.62, pan: p, detune: det, attack: 0.018, decay: 0.12, sustain: 0.78, release: 0.08,
      cutoff: 3600, tremDepth: 0.16, tremRate: 5.8, rev: 0.22, dly: 0.22,
      wave: (ph, dt) => 0.7 * pulse(ph, dt, width) + 0.3 * saw(ph, dt) })
  }
}

// 피리풍 리드(B·C 구간): 사인+삼각에 숨소리 조금, 늦게 붙는 비브라토. 긴 상승 글리산도는 쓰지 않는다(뻥튀기 휘슬과 구별).
function flute({ start, dur, freq, vol, soft = false }) {
  note({ start, dur, freq, vol, pan: -0.06, attack: soft ? 0.06 : 0.035, decay: 0.15, sustain: 0.8, release: 0.14,
    cutoff: 4800, vibDepth: 0.007, vibRate: 5.2, vibDelay: 0.18, rev: 0.38, dly: soft ? 0.32 : 0.2,
    wave: (ph) => 0.75 * Math.sin(PI2 * ph) + 0.25 * tri(ph) + 0.05 * noise() })
}

// 나무 마림바: 1·3.93·9.2배 부분음, 짧은 감쇠(종처럼 오래 울리지 않는다 — 세일 손종과 구별).
function marimba({ start, freq, vol, pan = -0.35, tau = 0.16, rev = 0.25 }) {
  const [gl, gr] = panGains(pan)
  const i0 = Math.round(start * SR)
  const partials = [[1, 1, 1], [3.93, 0.28, 0.35], [9.2, 0.06, 0.12]]
  const n = Math.round(tau * 6 * SR)
  for (let k = 0; k < n; k++) {
    const t = k / SR
    let s = 0
    for (const [ratio, amp, tm] of partials) s += amp * Math.sin(PI2 * freq * ratio * t) * Math.exp(-t / (tau * tm))
    const atk = t < 0.0015 ? t / 0.0015 : 1
    put(i0 + k, s * atk * vol, gl, gr, rev, 0)
  }
}

// 목탁(우드블록) '똑': 짧은 공명 사인 + 딸깍. 시장 노점의 나무 소리.
function woodblock(start, vol, freq = 1050, pan = 0.4) {
  const [gl, gr] = panGains(pan)
  const i0 = Math.round(start * SR)
  const n = Math.round(0.09 * SR)
  for (let k = 0; k < n; k++) {
    const t = k / SR
    const body = Math.sin(PI2 * freq * t) * Math.exp(-t / 0.022) + 0.35 * Math.sin(PI2 * freq * 2.6 * t) * Math.exp(-t / 0.008)
    const click = noise() * Math.exp(-t / 0.0015) * 0.3
    put(i0 + k, (body + click) * vol, gl, gr, 0.08, 0)
  }
}

// 손뼉(B 구간 뒷박): 2~3번 빠르게 겹친 대역 잡음.
function clap(start, vol) {
  const i0 = Math.round(start * SR)
  const n = Math.round(0.22 * SR)
  let lp = 0, hpPrev = 0, hp = 0
  for (let k = 0; k < n; k++) {
    const t = k / SR
    const w = noise()
    lp += 0.5 * (w - lp)
    hp = 0.85 * (hp + lp - hpPrev); hpPrev = lp
    let env = 0
    for (const off of [0, 0.011, 0.022]) if (t >= off) env = Math.max(env, Math.exp(-(t - off) / (off === 0.022 ? 0.06 : 0.006)))
    put(i0 + k, hp * env * vol, 0.66, 0.75, 0.3, 0)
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
// 쿵-짝 장터 베이스: 정박에 근음, 3박에 5도, 그 사이 짧은 경과음. [반음 간격, 16분 위치, 길이(16분)]
const BASS_PATTERN = [[0, 0, 3], [7, 4, 2], [0, 8, 3], [7, 12, 2], [12, 14, 1]]
// 뒷박(8분 뒤) 아코디언 화음 '짝'
const STAB_STEPS = [2, 6, 10, 14]
// 목탁: 당김음 자리
const WOOD_STEPS = [[3, 1050], [6, 780], [11, 1050], [14, 780]]

function chordsAt(chords, step) {
  return chords.length === 2 && step >= 8 ? CH[chords[1]] : CH[chords[0]]
}

function renderBar(section, barInSection, barStart, globalBar) {
  const chords = section.chords[barInSection]
  const s16 = (step) => barStart + step * SIXTEENTH
  const lastBarOfSong = globalBar === TOTAL_BARS - 1

  // 드럼
  const d = section.drums
  const quietIntro = d === 'intro' && barInSection < 2
  for (let step = 0; step < 16; step++) {
    const t = s16(step)
    const kickSteps = d === 'light' || quietIntro ? [0, 8] : [0, 8, 11]
    if (kickSteps.includes(step)) kick(t, step === 0 ? 0.6 : 0.5)
    const snareOn = !quietIntro
    if (snareOn && (step === 4 || step === 12)) snare(t, d === 'light' ? 0.4 : 0.55)
    if (d === 'drive' && (step === 4 || step === 12)) clap(t, 0.3)
    if (step % 2 === 0) hat(t, step % 4 === 2 ? 0.46 : 0.3)
    else if (d === 'drive' || (d === 'full' && step === 7)) hat(t, 0.18)
    if (step === 14 && barInSection % 2 === 1 && d !== 'light') hat(t, 0.28, true)
    if (d !== 'light' && !quietIntro) shaker(t, step % 2 ? 0.2 : 0.11)
  }
  // 목탁: 인트로부터 깔리고 C 구간은 절반만
  for (const [step, f] of WOOD_STEPS) {
    if (d === 'light' && step % 2 === 1) continue
    woodblock(s16(step), d === 'intro' ? 0.2 : 0.16, f, step < 8 ? 0.45 : 0.3)
  }
  if (lastBarOfSong) {
    // 마지막 두 박: 목탁·킥으로 짧은 필(롤 잡음 없이 — 셔터 소리와 구별) → 첫 마디로 이어진다.
    for (const step of [8, 10, 12, 13, 14, 15]) woodblock(s16(step), 0.14 + 0.012 * step, step % 2 ? 780 : 1050, 0.35)
    kick(s16(14), 0.45)
  }
  if (barInSection === 0) crash(barStart, 0.16)

  // 베이스: 둥근 삼각+사인 뜯는 소리
  for (const [semi, step, len] of BASS_PATTERN) {
    const [root] = chordsAt(chords, step)
    note({ start: s16(step), dur: len * SIXTEENTH * 0.8, freq: mtof(root + semi), vol: semi === 12 ? 0.12 : 0.2, pan: 0,
      attack: 0.004, decay: 0.09, sustain: 0.6, release: 0.04, cutoff: 850,
      wave: (ph, dt) => 0.55 * tri(ph) + 0.6 * Math.sin(PI2 * ph) + 0.25 * pulse(ph, dt, 0.5) })
  }

  // 뒷박 아코디언 화음 '짝'(좌우로 번갈아)
  STAB_STEPS.forEach((step, idx) => {
    const [, triad] = chordsAt(chords, step)
    for (const m of triad) {
      for (const [det, pan] of [[-8, -0.4], [8, 0.4]]) {
        note({ start: s16(step), dur: SIXTEENTH * 1.15, freq: mtof(m), vol: 0.105, pan: pan * (idx % 2 ? 1 : 0.55), detune: det,
          attack: 0.008, decay: 0.08, sustain: 0.45, release: 0.05, cutoff: 3000, rev: 0.2,
          wave: (ph, dt) => pulse(ph, dt, 0.38) })
      }
    }
  })

  // 패드(B·C 구간): 부드러운 삼각파 화음
  if (section.pad) {
    const halves = chords.length === 2 ? [[0, 8], [8, 8]] : [[0, 16]]
    for (const [step, len] of halves) {
      const [, triad] = chordsAt(chords, step)
      triad.forEach((m, j) => {
        note({ start: s16(step), dur: len * SIXTEENTH, freq: mtof(m), vol: 0.085, pan: [-0.5, 0, 0.5][j],
          attack: 0.25, decay: 0.3, sustain: 0.8, release: 0.35, cutoff: 2200, rev: 0.5, wave: (ph) => tri(ph) })
      })
    }
  }

  // 마림바 아르페지오
  if (section.marimbaArp) {
    const every = section.marimbaArp === 'sixteenths' ? 1 : 2
    const order = [0, 1, 2, 1, 0, 2, 1, 2]
    for (let step = 0; step < 16; step += every) {
      const [, triad] = chordsAt(chords, step)
      const m = triad[order[(step / every) % order.length]] + 12
      marimba({ start: s16(step), freq: mtof(m), vol: section.marimbaArp === 'sixteenths' ? 0.13 : 0.17, tau: 0.14 })
    }
  }

  // 선율
  if (section.melody) {
    let step = 0
    for (const [m, len] of section.melody[barInSection]) {
      if (m != null) {
        const start = s16(step)
        const dur = len * SIXTEENTH * (len <= 2 ? 0.8 : 0.93)
        if (section.lead === 'flute') flute({ start, dur, freq: mtof(m), vol: section.softLead ? 0.21 : 0.23, soft: !!section.softLead })
        else accordion({ start, dur, freq: mtof(m), vol: 0.22 })
        if (section.marimbaDouble) marimba({ start, freq: mtof(m + 12), vol: 0.1, pan: -0.4, tau: 0.13 })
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
  for (let i = 0; i < NT; i++) {
    const tapL = i >= d ? bufL[i - d] : 0
    const tapR = i >= d ? bufR[i - d] : 0
    lp += 0.35 * (tapR - lp)
    bufL[i] = delaySend[i] + lp * 0.36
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
  '-metadata', 'title=Stage 8 Market Street (procedural)', '-metadata', 'artist=Escape! zombie school', OUT_MP3])
if (!process.argv.includes('--keep-wav')) unlinkSync(wavPath)
console.log(`stage8 BGM: ${TOTAL_BARS} bars, ${LOOP_SEC.toFixed(2)}s, gain ${gain.toFixed(2)}, peak ${(20 * Math.log10(peak)).toFixed(1)}dBFS -> ${OUT_MP3}`)
