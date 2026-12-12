/*
 * 생물/캐릭터 음성형 SFX 생성기.
 * 외부 샘플 없이 Node.js가 파형을 직접 계산하고 ffmpeg로 ogg/mp3를 만든다.
 * 기반: generate_zombie_death_voices.mjs의 source-filter 합성기.
 * 실행: node scripts/generate_voice_sfx.mjs [id필터]
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { synthVoice, deathTapeArgs } from './generate_zombie_death_voices.mjs'

const __dir = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dir, '..')
const TMP = join(ROOT, 'tmp_voice_sfx')
const FFMPEG = process.env.FFMPEG_BINARY || 'ffmpeg'
const SR = 22050
const PI2 = Math.PI * 2
// 2026-08-22 Terry 피드백: 음성형 SFX 전반이 너무 저음/아저씨톤.
// 휘파람을 제외한 캐릭터/생물 목소리의 기본 F0를 약 +4반음 올린다.
export const VOICE_PITCH_SCALE = 1.26
// 주인공/마틸다는 괴물톤이 아니라 귀여운 여성 음성으로 들려야 해서 별도 고음 스케일을 쓴다.
export const CUTE_FEMALE_VOICE_PITCH_SCALE = 1.8
// 2026-11-14 Terry 청취 지시 "playerDeath 피치를 올려" — 주인공 사망 비명만 +5반음(×2^(5/12) ≈ 1.335) 더 올린다.
// 런타임 rate가 아니라 음원 자체를 다시 합성하므로 재생 속도·길이(0.58s)는 그대로다.
export const PLAYER_DEATH_PITCH_SCALE = CUTE_FEMALE_VOICE_PITCH_SCALE * 2 ** (5 / 12)

function writeWav(filepath, samples) {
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

function envAt(p, attack = 0.02, release = 0.18) {
  if (p < attack) return p / attack
  if (p > 1 - release) return Math.max(0, (1 - p) / release)
  return 1
}

function normalize(samples, peakTarget = 0.82) {
  let peak = 0
  for (const s of samples) peak = Math.max(peak, Math.abs(s))
  const k = peak > 0 ? peakTarget / peak : 1
  for (let i = 0; i < samples.length; i++) samples[i] = Math.tanh(samples[i] * k * 1.25) * 0.86
  return samples
}

function synthWhistle({ dur = 0.46, seed = 1, f0 = [[0, 1200], [1, 2200]], vibRate = 7, vibDepth = 18, noise = 0.015, chirp = false } = {}) {
  const n = Math.floor(SR * dur)
  const out = new Float32Array(n)
  const rnd = mulberry32(seed)
  let phase = 0
  for (let i = 0; i < n; i++) {
    const p = i / n
    let freq = f0[0][1]
    for (let j = 1; j < f0.length; j++) {
      if (p <= f0[j][0]) {
        const [p0, v0] = f0[j - 1]
        const [p1, v1] = f0[j]
        const k = (p - p0) / (p1 - p0 || 1)
        freq = v0 + (v1 - v0) * k
        break
      }
      freq = f0[j][1]
    }
    freq += Math.sin(PI2 * vibRate * i / SR) * vibDepth
    phase += freq / SR
    const tone = Math.sin(PI2 * phase) + Math.sin(PI2 * phase * 2.01) * 0.12
    const air = (rnd() * 2 - 1) * noise
    const trill = chirp ? (0.75 + 0.25 * Math.sin(PI2 * 32 * i / SR)) : 1
    out[i] = (tone * 0.72 + air) * envAt(p, 0.03, 0.16) * trill
  }
  return normalize(out, 0.76)
}

function voice(spec) {
  return synthVoice({ ...spec, pitchScale: spec.pitchScale ?? VOICE_PITCH_SCALE })
}

// 좀비/보스 발성. spec을 노출해 scripts/zombie-voice-pitch-floor.test.js가
// ZOMBIE_VOICE_RULES(F0 바닥·저역 컷·드라이브 상한)를 검사할 수 있게 한다.
// 2026-11-14 Terry "너무 저음이거나 무거운 좀비 목소리 다 바꿔": 보스 포함 전부 카툰 음역으로 올렸다.
function zombieVoice(dir, spec) {
  return { dir, zombieVoice: true, spec, synth: () => voice(spec) }
}

const VOICE_SFX = {
  // 좀비 생존/공격 발성
  zombieSpawn: zombieVoice('enemies', { dur: 0.34, targetLoudness: 0.18, seed: 0x6101, hold: 2, bits: 7, drive: 1.45, hpHz: 140, f0: [[0, 238], [0.45, 206], [1, 179]], jitter: 0.018, frames: [
    { t: 0, v: 'eu', amp: 0, voice: 1, noise: 0.55 }, { t: 0.06, v: 'eu', amp: 0.85, voice: 1, noise: 0.22 }, { t: 0.45, v: 'uh', amp: 0.78, voice: 1, noise: 0.18 }, { t: 0.8, v: 'oh', amp: 0.38, voice: 1, noise: 0.22 }, { t: 1, v: 'oh', amp: 0, voice: 0, noise: 0.8 },
  ] }),
  zombieGroan: zombieVoice('enemies', { dur: 0.58, targetLoudness: 0.16, seed: 0x6102, hold: 2, bits: 7, drive: 1.45, hpHz: 140, f0: [[0, 214], [1, 167]], vib: { rate: 5.6, depth: 0.04 }, jitter: 0.018, frames: [
    { t: 0, v: 'eu', amp: 0, voice: 1, noise: 0.3 }, { t: 0.08, v: 'eu', amp: 0.72, voice: 1, noise: 0.18 }, { t: 0.48, v: 'aw', amp: 0.8, voice: 1, noise: 0.16 }, { t: 0.82, v: 'oo', amp: 0.38, voice: 1, noise: 0.25 }, { t: 1, v: 'oo', amp: 0, voice: 1, noise: 0.3 },
  ] }),
  zombieTankGroan: zombieVoice('enemies', { dur: 0.76, targetLoudness: 0.2, seed: 0x6103, hold: 2, bits: 7, drive: 1.45, hpHz: 130, f0: [[0, 205], [0.5, 185], [1, 159]], vib: { rate: 4.5, depth: 0.055 }, ring: { rate: 29, depth: 0.1 }, jitter: 0.016, frames: [
    { t: 0, v: 'oo', amp: 0, voice: 1, noise: 0.28 }, { t: 0.07, v: 'oo', amp: 0.88, voice: 1, noise: 0.16 }, { t: 0.35, v: 'aw', amp: 0.98, voice: 1, noise: 0.14 }, { t: 0.78, v: 'oh', amp: 0.54, voice: 1, noise: 0.18 }, { t: 1, v: 'oh', amp: 0, voice: 1, noise: 0.22 },
  ] }),
  zombieRunnerScreech: zombieVoice('enemies', { dur: 0.32, targetLoudness: 0.17, seed: 0x6104, hold: 1, bits: 8, drive: 1.35, f0: [[0, 270], [0.22, 420], [1, 310]], vib: { rate: 13, depth: 0.05 }, jitter: 0.025, frames: [
    { t: 0, v: 'ee', amp: 0, voice: 0, noise: 1 }, { t: 0.04, v: 'ee', amp: 0.78, voice: 0, noise: 1 }, { t: 0.12, v: 'ee', amp: 1, voice: 1, noise: 0.24 }, { t: 0.6, v: 'aa', amp: 0.9, voice: 1, noise: 0.2 }, { t: 1, v: 'aa', amp: 0, voice: 0, noise: 0.7 },
  ] }),
  zombieRangedShoot: zombieVoice('enemies', { dur: 0.26, targetLoudness: 0.19, seed: 0x6105, hold: 2, bits: 7, drive: 1.5, hpHz: 140, f0: [[0, 190], [1, 151]], trill: { rate: 30, depth: 0.5 }, jitter: 0.025, frames: [
    { t: 0, v: 'uh', amp: 0, voice: 0, noise: 1 }, { t: 0.05, v: 'uh', amp: 0.95, voice: 0, noise: 1 }, { t: 0.2, v: 'aw', amp: 0.7, voice: 1, noise: 0.55 }, { t: 0.48, v: 'aa', amp: 0.0, voice: 1, noise: 0.6 }, { t: 0.62, v: 'aa', amp: 0.92, voice: 0, noise: 1 }, { t: 1, v: 'aa', amp: 0, voice: 0, noise: 1 },
  ] }),
  zombieChargeRoar: zombieVoice('enemies', { dur: 0.52, targetLoudness: 0.22, seed: 0x6106, hold: 2, bits: 7, drive: 1.45, hpHz: 140, f0: [[0, 206], [0.22, 254], [1, 167]], vib: { rate: 7, depth: 0.05 }, jitter: 0.02, frames: [
    { t: 0, v: 'oo', amp: 0, voice: 1, noise: 0.42 }, { t: 0.06, v: 'oo', amp: 0.9, voice: 1, noise: 0.2 }, { t: 0.35, v: 'aa', amp: 1, voice: 1, noise: 0.18 }, { t: 0.75, v: 'aw', amp: 0.58, voice: 1, noise: 0.24 }, { t: 1, v: 'aw', amp: 0, voice: 0, noise: 0.8 },
  ] }),

  // 보스
  bossSpawn: zombieVoice('events', { dur: 0.72, targetLoudness: 0.21, seed: 0x6201, hold: 2, bits: 7, drive: 1.5, hpHz: 120, f0: [[0, 210], [0.35, 187], [1, 164]], ring: { rate: 24, depth: 0.1 }, vib: { rate: 4.1, depth: 0.045 }, jitter: 0.014, frames: [
    { t: 0, v: 'oo', amp: 0, voice: 1, noise: 0.35 }, { t: 0.06, v: 'oo', amp: 0.85, voice: 1, noise: 0.17 }, { t: 0.36, v: 'aw', amp: 1, voice: 1, noise: 0.16 }, { t: 0.8, v: 'aa', amp: 0.5, voice: 1, noise: 0.22 }, { t: 1, v: 'ng', amp: 0, voice: 1, noise: 0.2 },
  ] }),
  bossRoar: zombieVoice('enemies', { dur: 0.86, targetLoudness: 0.23, seed: 0x6202, hold: 2, bits: 7, drive: 1.5, hpHz: 120, f0: [[0, 184], [0.18, 225], [1, 154]], ring: { rate: 27, depth: 0.1 }, vib: { rate: 5, depth: 0.06 }, jitter: 0.018, frames: [
    { t: 0, v: 'eu', amp: 0, voice: 0, noise: 0.9 }, { t: 0.04, v: 'eu', amp: 0.75, voice: 0, noise: 1 }, { t: 0.12, v: 'aw', amp: 1, voice: 1, noise: 0.16 }, { t: 0.52, v: 'aa', amp: 0.98, voice: 1, noise: 0.14 }, { t: 0.86, v: 'oh', amp: 0.45, voice: 1, noise: 0.22 }, { t: 1, v: 'oh', amp: 0, voice: 1, noise: 0.25 },
  ] }),
  bossDeath: zombieVoice('enemies', { pitchScale: 1.7, /* 2026-11-15 Terry: 피치 더 올려 (기본 1.26) */ dur: 0.95, targetLoudness: 0.22, seed: 0x6203, hold: 2, bits: 7, drive: 1.5, hpHz: 120, f0: [[0, 210], [0.55, 178], [1, 158]], ring: { rate: 22, depth: 0.1 }, vib: { rate: 3.6, depth: 0.06 }, jitter: 0.022, frames: [
    { t: 0, v: 'aa', amp: 0, voice: 1, noise: 0.3 }, { t: 0.05, v: 'aa', amp: 1, voice: 1, noise: 0.18 }, { t: 0.42, v: 'aw', amp: 0.95, voice: 1, noise: 0.19 }, { t: 0.72, v: 'oh', amp: 0.55, voice: 1, noise: 0.25 }, { t: 0.9, v: 'ng', amp: 0.3, voice: 1, noise: 0.28 }, { t: 1, v: 'ng', amp: 0, voice: 1, noise: 0.3 },
  ] }),

  // 마틸다 — 목소리 큐 전부(matildaSpawn/Dash/Laugh/Death/CountdownEnd)는 2026-11-14부터
  // scripts/generate_matilda_girl_voice.mjs(CC0 실제 4살 여자아이 웃음 녹음, 자르기·정리만)가 만든다.
  // Terry: "마틸다 여자아이 목소리 엄수해". 여기 다시 넣으면 옛 합성음으로 덮어쓰고
  // src/lib/matildaGirlVoice.test.js가 실패한다.

  // 주인공
  playerHit: { dir: 'player', synth: () => voice({ dur: 0.2, targetLoudness: 0.18, seed: 0x6401, hold: 1, bits: 8, drive: 1.25, pitchScale: CUTE_FEMALE_VOICE_PITCH_SCALE, f0: [[0, 265], [0.18, 330], [1, 210]], jitter: 0.01, frames: [
    { t: 0, v: 'aa', amp: 0, voice: 0, noise: 0.35 }, { t: 0.04, v: 'aa', amp: 0.95, voice: 1, noise: 0.1 }, { t: 0.45, v: 'uh', amp: 0.65, voice: 1, noise: 0.1 }, { t: 1, v: 'uh', amp: 0, voice: 1, noise: 0.12 },
  ] }) },
  playerDeath: { dir: 'player', synth: () => voice({ dur: 0.58, targetLoudness: 0.18, seed: 0x6402, hold: 1, bits: 8, drive: 1.3, pitchScale: PLAYER_DEATH_PITCH_SCALE, f0: [[0, 245], [0.28, 285], [1, 135]], vib: { rate: 5.4, depth: 0.035 }, jitter: 0.012, frames: [
    { t: 0, v: 'aa', amp: 0, voice: 1, noise: 0.18 }, { t: 0.06, v: 'aa', amp: 0.9, voice: 1, noise: 0.1 }, { t: 0.34, v: 'aw', amp: 0.78, voice: 1, noise: 0.12 }, { t: 0.75, v: 'uh', amp: 0.35, voice: 1, noise: 0.18 }, { t: 1, v: 'uh', amp: 0, voice: 1, noise: 0.24 },
  ] }) },
  playerHeal: { dir: 'player', synth: () => voice({ dur: 0.36, targetLoudness: 0.14, seed: 0x6403, hold: 1, bits: 8, drive: 1.05, pitchScale: CUTE_FEMALE_VOICE_PITCH_SCALE, f0: [[0, 220], [1, 175]], vib: { rate: 4.2, depth: 0.018 }, jitter: 0.006, frames: [
    { t: 0, v: 'oo', amp: 0, voice: 1, noise: 0.18 }, { t: 0.1, v: 'oo', amp: 0.52, voice: 1, noise: 0.08 }, { t: 0.6, v: 'aw', amp: 0.46, voice: 1, noise: 0.08 }, { t: 1, v: 'aw', amp: 0, voice: 1, noise: 0.1 },
  ] }) },

  // 도지/이누콘
  dogeEscape: { dir: 'enemies', synth: () => voice({ dur: 0.22, targetLoudness: 0.17, seed: 0x6501, hold: 1, bits: 8, drive: 1.35, f0: [[0, 390], [0.2, 520], [1, 360]], vib: { rate: 16, depth: 0.04 }, jitter: 0.012, frames: [
    { t: 0, v: 'aw', amp: 0, voice: 0, noise: 0.35 }, { t: 0.04, v: 'aw', amp: 0.9, voice: 1, noise: 0.1 }, { t: 0.42, v: 'aa', amp: 0.65, voice: 1, noise: 0.1 }, { t: 1, v: 'aa', amp: 0, voice: 1, noise: 0.15 },
  ] }) },
  dogeYelp: { dir: 'enemies', synth: () => voice({ dur: 0.18, targetLoudness: 0.16, seed: 0x6502, hold: 1, bits: 8, drive: 1.3, f0: [[0, 520], [0.25, 680], [1, 430]], jitter: 0.016, frames: [
    { t: 0, v: 'ee', amp: 0, voice: 0, noise: 0.4 }, { t: 0.04, v: 'ee', amp: 0.92, voice: 1, noise: 0.12 }, { t: 0.48, v: 'aa', amp: 0.55, voice: 1, noise: 0.12 }, { t: 1, v: 'aa', amp: 0, voice: 1, noise: 0.18 },
  ] }) },
  dogeDeath: { dir: 'enemies', synth: () => voice({ dur: 0.3, targetLoudness: 0.15, seed: 0x6503, hold: 1, bits: 8, drive: 1.2, f0: [[0, 430], [0.2, 530], [1, 280]], vib: { rate: 9, depth: 0.04 }, jitter: 0.014, frames: [
    { t: 0, v: 'ee', amp: 0, voice: 1, noise: 0.18 }, { t: 0.05, v: 'ee', amp: 0.75, voice: 1, noise: 0.1 }, { t: 0.45, v: 'aw', amp: 0.55, voice: 1, noise: 0.12 }, { t: 1, v: 'oo', amp: 0, voice: 1, noise: 0.14 },
  ] }) },
  inuconBite: { dir: 'enemies', synth: () => voice({ dur: 0.2, targetLoudness: 0.17, seed: 0x6504, hold: 1, bits: 8, drive: 1.45, f0: [[0, 330], [0.25, 460], [1, 250]], jitter: 0.012, frames: [
    { t: 0, v: 'aw', amp: 0, voice: 0, noise: 0.55 }, { t: 0.04, v: 'aw', amp: 0.9, voice: 1, noise: 0.12 }, { t: 0.35, v: 'aa', amp: 0.75, voice: 1, noise: 0.12 }, { t: 0.65, v: 'aa', amp: 0, voice: 1, noise: 0.18 }, { t: 0.78, v: 'aa', amp: 0.45, voice: 0, noise: 1 }, { t: 1, v: 'aa', amp: 0, voice: 0, noise: 1 },
  ] }) },
  // inuconBark(대리 피격 = 가드 "멍!멍!")는 2026-11-15부터 generate_inucon_bark.mjs가 CC0 실제 강아지 녹음으로 만든다.
  inuconHeal: { dir: 'enemies', synth: () => voice({ dur: 0.32, targetLoudness: 0.13, seed: 0x6505, hold: 1, bits: 8, drive: 1.1, f0: [[0, 360], [1, 310]], vib: { rate: 5, depth: 0.02 }, jitter: 0.008, frames: [
    { t: 0, v: 'ee', amp: 0, voice: 1, noise: 0.14 }, { t: 0.08, v: 'ee', amp: 0.5, voice: 1, noise: 0.08 }, { t: 0.55, v: 'oo', amp: 0.46, voice: 1, noise: 0.08 }, { t: 1, v: 'oo', amp: 0, voice: 1, noise: 0.1 },
  ] }) },

  // 휘파람/호출 계열
  rzlWhistle: { dir: 'events', synth: () => synthWhistle({ seed: 0x6601, dur: 0.42, f0: [[0, 1300], [0.32, 2250], [0.6, 1850], [1, 2500]], vibRate: 8, vibDepth: 30, noise: 0.012 }) },
  stage2GuardWhistle: { dir: 'events', synth: () => synthWhistle({ seed: 0x6602, dur: 0.5, f0: [[0, 1700], [0.18, 2600], [0.5, 2600], [0.68, 1900], [1, 2350]], vibRate: 11, vibDepth: 24, noise: 0.01, chirp: true }) },
  // matildaCountdownEnd는 generate_matilda_girl_voice.mjs가 만든다(위 마틸다 주석 참고).

  // 노점 주인(스7 붕어빵 아저씨, 스8 상점가 주인 넷 — 국자 든 포차 주인은 여자) 2026-12-05 soundmini.
  // 실제 인물 음성 녹음·모사 없음 — 좀비 발성과 같은 3포먼트 합성(8비트 의사 음성). 남녀는 F0만 다르다(포먼트 표는 하나).
  // 배정 정본: src/lib/stallSfx.js. 사람이라 좀비 F0 바닥 규칙(zombieVoice) 대상이 아니다.
  // 격노 「야아아!」 0.5s — 노점이 부서지고 돌진을 시작할 때.
  vendorRageMale: { dir: 'events', synth: () => vendorVoice('male', { dur: 0.5, targetLoudness: 0.2, seed: 0x6701, drive: 1.45, f0: [[0, 150], [0.2, 205], [0.6, 190], [1, 140]], vib: { rate: 7, depth: 0.03 }, jitter: 0.02, frames: [
    { t: 0, v: 'ee', amp: 0, voice: 1, noise: 0.4 }, { t: 0.05, v: 'ee', amp: 0.85, voice: 1, noise: 0.15 }, { t: 0.2, v: 'aa', amp: 1, voice: 1, noise: 0.14 }, { t: 0.7, v: 'aa', amp: 0.85, voice: 1, noise: 0.18 }, { t: 1, v: 'uh', amp: 0, voice: 1, noise: 0.3 },
  ] }) },
  vendorRageFemale: { dir: 'events', synth: () => vendorVoice('female', { dur: 0.5, targetLoudness: 0.19, seed: 0x6702, drive: 1.4, f0: [[0, 150], [0.2, 205], [0.6, 190], [1, 140]], vib: { rate: 7.5, depth: 0.03 }, jitter: 0.018, frames: [
    { t: 0, v: 'ee', amp: 0, voice: 1, noise: 0.35 }, { t: 0.05, v: 'ee', amp: 0.85, voice: 1, noise: 0.12 }, { t: 0.2, v: 'aa', amp: 1, voice: 1, noise: 0.12 }, { t: 0.7, v: 'aa', amp: 0.85, voice: 1, noise: 0.15 }, { t: 1, v: 'uh', amp: 0, voice: 1, noise: 0.25 },
  ] }) },
  // 한숨 「하아아…」 0.95s — 난타 2번·12초 뒤 진정. 숨(노이즈)이 대부분이고 목소리는 조금, 음이 내려간다.
  vendorSighMale: { dir: 'events', synth: () => vendorVoice('male', { dur: 0.95, targetLoudness: 0.12, seed: 0x6703, drive: 1.1, f0: [[0, 170], [0.3, 160], [1, 110]], vib: { rate: 4, depth: 0.02 }, jitter: 0.012, frames: [
    { t: 0, v: 'aa', amp: 0, voice: 0, noise: 1 }, { t: 0.1, v: 'aa', amp: 0.7, voice: 0.35, noise: 0.8 }, { t: 0.5, v: 'uh', amp: 0.6, voice: 0.4, noise: 0.7 }, { t: 0.85, v: 'uh', amp: 0.25, voice: 0.2, noise: 0.8 }, { t: 1, v: 'uh', amp: 0, voice: 0, noise: 0.8 },
  ] }) },
  vendorSighFemale: { dir: 'events', synth: () => vendorVoice('female', { dur: 0.95, targetLoudness: 0.12, seed: 0x6704, drive: 1.1, f0: [[0, 170], [0.3, 160], [1, 110]], vib: { rate: 4.4, depth: 0.02 }, jitter: 0.01, frames: [
    { t: 0, v: 'aa', amp: 0, voice: 0, noise: 1 }, { t: 0.1, v: 'aa', amp: 0.7, voice: 0.35, noise: 0.8 }, { t: 0.5, v: 'uh', amp: 0.6, voice: 0.4, noise: 0.7 }, { t: 0.85, v: 'uh', amp: 0.25, voice: 0.2, noise: 0.8 }, { t: 1, v: 'uh', amp: 0, voice: 0, noise: 0.8 },
  ] }) },
  // 노점 HP 33% 경고 「그만 좀 밀어!」 0.95s — 음절 리듬과 억양만 옮긴 의사 음성(그-만 / 좀 / 밀-어!).
  // 자음: ㄱ·ㅈ = 무성 노이즈 파열, ㅁ·ㄴ = 비음(ng), ㄹ = 짧은 'eu' 탄음. 끝 '어!'가 가장 높고 크다.
  vendorShoutMale: { dir: 'events', synth: () => vendorVoice('male', { dur: 0.95, targetLoudness: 0.2, seed: 0x6705, drive: 1.4, f0: STOP_PUSHING_F0, vib: { rate: 6, depth: 0.025 }, jitter: 0.015, frames: STOP_PUSHING_FRAMES }) },
  vendorShoutFemale: { dir: 'events', synth: () => vendorVoice('female', { dur: 0.95, targetLoudness: 0.19, seed: 0x6706, drive: 1.35, f0: STOP_PUSHING_F0, vib: { rate: 6.5, depth: 0.025 }, jitter: 0.012, frames: STOP_PUSHING_FRAMES }) },
  // 스8 뻥튀기 할아버지 「뻥이요~」 1.15s — 뻥(ㅃ 파열 + 어 + ㅇ) 이(ㅣ) 요~(길게 끄는 오, 노래하듯 떨림). 단계 C 예고용(이벤트 코드는 아직 없다).
  stage8PopCall: { dir: 'events', synth: () => voice({ dur: 1.15, targetLoudness: 0.19, seed: 0x6707, hold: 1, bits: 8, drive: 1.3, hpHz: 100, pitchScale: 1.0, f0: [[0, 150], [0.25, 140], [0.35, 170], [0.5, 210], [0.75, 200], [1, 165]], vib: { rate: 5.5, depth: 0.04 }, jitter: 0.014, frames: [
    { t: 0, v: 'uh', amp: 0, voice: 0, noise: 1 }, { t: 0.03, v: 'uh', amp: 0.9, voice: 1, noise: 0.15 }, { t: 0.18, v: 'uh', amp: 0.85, voice: 1, noise: 0.12 }, { t: 0.24, v: 'ng', amp: 0.6, voice: 1, noise: 0.1 },
    { t: 0.32, v: 'ee', amp: 0.9, voice: 1, noise: 0.1 }, { t: 0.42, v: 'ee', amp: 0.8, voice: 1, noise: 0.1 }, { t: 0.5, v: 'oh', amp: 1, voice: 1, noise: 0.1 }, { t: 0.9, v: 'oh', amp: 0.7, voice: 1, noise: 0.14 }, { t: 1, v: 'oh', amp: 0, voice: 1, noise: 0.2 },
  ] }) },
  // 버스 질주판 마을버스 기사 아저씨(2026-12-12 soundmini). 노점 주인과 같은 남자 의사 음성(vendorVoice 'male' = 중년 아저씨 F0 ×1.1).
  // 실제 인물 녹음·모사 없음, 음절 리듬과 억양만 옮긴 8비트 3포먼트 합성. 배정 정본: src/lib/busRampageAudio.js.
  // 출발 「꽉 잡아!」 0.8s — 꽉(ㄲ 무성 파열 → 오→아 미끄러짐 → ㄱ 막힘) 잡(ㅈ 파열 → 아 → ㅂ 막힘) 아!(가장 높고 크게, 끝에서 떨어짐).
  busDriverGo: { dir: 'events', synth: () => vendorVoice('male', { dur: 0.8, targetLoudness: 0.2, seed: 0x6711, drive: 1.4, f0: [[0, 150], [0.15, 175], [0.35, 150], [0.5, 165], [0.7, 210], [1, 150]], vib: { rate: 6, depth: 0.025 }, jitter: 0.015, frames: [
    { t: 0, v: 'oh', amp: 0, voice: 0, noise: 1 }, { t: 0.03, v: 'oh', amp: 0.6, voice: 0, noise: 1 }, { t: 0.07, v: 'oh', amp: 0.9, voice: 1, noise: 0.15 }, { t: 0.14, v: 'aa', amp: 1, voice: 1, noise: 0.12 }, { t: 0.27, v: 'aa', amp: 0.7, voice: 1, noise: 0.12 }, { t: 0.31, v: 'aa', amp: 0, voice: 0, noise: 0 },
    { t: 0.36, v: 'ee', amp: 0, voice: 0, noise: 1 }, { t: 0.39, v: 'ee', amp: 0.55, voice: 0, noise: 1 }, { t: 0.43, v: 'aa', amp: 0.95, voice: 1, noise: 0.12 }, { t: 0.55, v: 'aa', amp: 0.8, voice: 1, noise: 0.12 }, { t: 0.59, v: 'aa', amp: 0, voice: 0, noise: 0 },
    { t: 0.63, v: 'aa', amp: 0, voice: 1, noise: 0.1 }, { t: 0.67, v: 'aa', amp: 1, voice: 1, noise: 0.14 }, { t: 0.88, v: 'uh', amp: 0.5, voice: 1, noise: 0.2 }, { t: 1, v: 'uh', amp: 0, voice: 1, noise: 0.3 },
  ] }) },
  // 종점 「종점이다~」 1.1s — 종(ㅈ 파열 → 오 → ㅇ) 점(ㅈ → 어 → ㅁ 비음) 이(ㅣ) 다~(ㄷ 짧은 파열 → 길게 끄는 아, 노래하듯 떨리며 내려감).
  busDriverEnd: { dir: 'events', synth: () => vendorVoice('male', { dur: 1.1, targetLoudness: 0.19, seed: 0x6712, drive: 1.3, f0: [[0, 160], [0.25, 150], [0.32, 175], [0.5, 165], [0.6, 180], [0.72, 200], [0.85, 185], [1, 135]], vib: { rate: 5.5, depth: 0.04 }, jitter: 0.014, frames: [
    { t: 0, v: 'ee', amp: 0, voice: 0, noise: 1 }, { t: 0.03, v: 'ee', amp: 0.5, voice: 0, noise: 1 }, { t: 0.06, v: 'oh', amp: 0.95, voice: 1, noise: 0.12 }, { t: 0.18, v: 'oh', amp: 0.85, voice: 1, noise: 0.12 }, { t: 0.22, v: 'ng', amp: 0.6, voice: 1, noise: 0.1 }, { t: 0.28, v: 'ng', amp: 0.3, voice: 1, noise: 0.1 },
    { t: 0.31, v: 'ee', amp: 0.5, voice: 0, noise: 1 }, { t: 0.34, v: 'uh', amp: 0.95, voice: 1, noise: 0.12 }, { t: 0.45, v: 'uh', amp: 0.8, voice: 1, noise: 0.12 }, { t: 0.49, v: 'ng', amp: 0.55, voice: 1, noise: 0.1 },
    { t: 0.55, v: 'ee', amp: 0.85, voice: 1, noise: 0.1 }, { t: 0.66, v: 'ee', amp: 0.7, voice: 1, noise: 0.1 }, { t: 0.69, v: 'aa', amp: 0.2, voice: 0, noise: 0.8 }, { t: 0.72, v: 'aa', amp: 1, voice: 1, noise: 0.12 }, { t: 0.9, v: 'aa', amp: 0.7, voice: 1, noise: 0.15 }, { t: 1, v: 'aa', amp: 0, voice: 1, noise: 0.25 },
  ] }) },
}

// 「그만 좀 밀어!」 억양(남녀 공용, 여자는 vendorVoice가 F0를 올린다): 그만(높게) → 좀(내려감) → 밀(다시 오름) → 어!(가장 높게, 끝에서 떨어짐).
const STOP_PUSHING_F0 = [[0, 165], [0.18, 185], [0.4, 150], [0.58, 175], [0.75, 215], [1, 150]]
const STOP_PUSHING_FRAMES = [
  { t: 0, v: 'eu', amp: 0, voice: 0, noise: 1 }, { t: 0.03, v: 'eu', amp: 0.8, voice: 1, noise: 0.15 }, { t: 0.13, v: 'ng', amp: 0.55, voice: 1, noise: 0.1 },
  { t: 0.2, v: 'aa', amp: 1, voice: 1, noise: 0.12 }, { t: 0.3, v: 'ng', amp: 0.5, voice: 1, noise: 0.1 },
  { t: 0.35, v: 'ee', amp: 0, voice: 0, noise: 1 }, { t: 0.38, v: 'ee', amp: 0.5, voice: 0, noise: 1 }, { t: 0.42, v: 'oh', amp: 0.9, voice: 1, noise: 0.12 }, { t: 0.5, v: 'ng', amp: 0.45, voice: 1, noise: 0.1 },
  { t: 0.58, v: 'ee', amp: 0.95, voice: 1, noise: 0.1 }, { t: 0.67, v: 'eu', amp: 0.4, voice: 1, noise: 0.1 },
  { t: 0.73, v: 'uh', amp: 1, voice: 1, noise: 0.14 }, { t: 0.92, v: 'uh', amp: 0.35, voice: 1, noise: 0.2 }, { t: 1, v: 'uh', amp: 0, voice: 1, noise: 0.3 },
]

// 노점 주인 목소리: 남자(중년 아저씨) F0 × 1.1, 여자 × 1.85(같은 억양 곡선). 저역 웅웅거림은 110Hz 아래 컷.
function vendorVoice(kind, spec) {
  return voice({ hold: 1, bits: 8, hpHz: 110, ...spec, pitchScale: kind === 'female' ? 1.85 : 1.1 })
}

if (process.argv[1] && process.argv[1].endsWith('generate_voice_sfx.mjs')) {
  const filter = process.argv[2]
  mkdirSync(TMP, { recursive: true })
  let made = 0
  for (const [id, spec] of Object.entries(VOICE_SFX)) {
    if (filter && !id.includes(filter)) continue
    const samples = spec.synth()
    const wav = join(TMP, `${id}.wav`)
    writeWav(wav, samples)
    const outDir = join(ROOT, 'public/sfx', spec.dir)
    mkdirSync(outDir, { recursive: true })
    const ogg = join(outDir, `${id}.ogg`)
    const mp3 = join(outDir, `${id}.mp3`)
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', wav, ...(id === 'bossDeath' ? deathTapeArgs(SR) : []), '-c:a', 'libvorbis', '-q:a', '2', '-ar', String(SR), ogg])
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', wav, ...(id === 'bossDeath' ? deathTapeArgs(SR) : []), '-c:a', 'libmp3lame', '-b:a', '64k', '-ar', String(SR), mp3])
    console.log(`ok ${id} -> public/sfx/${spec.dir}/${id}.ogg`)
    made += 1
  }
  rmSync(TMP, { recursive: true, force: true })
  console.log(`\n${made} voice-like SFX generated.`)
}

export { VOICE_SFX }
