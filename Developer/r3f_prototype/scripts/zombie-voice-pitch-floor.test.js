// 2026-11-14 Terry: "너무 너무 저음이거나 무거운 좀비 목소리 다 바꿔".
// 좀비/보스 발성이 다시 공포영화식 저음 그르렁으로 돌아가지 않게 지킨다.
// 마틸다는 별도 생성기(generate_matilda_girl_voice.mjs) 소관이라 여기서 보지 않는다.
import { describe, expect, it } from 'vitest'
import { VOICE_SFX, VOICE_PITCH_SCALE } from './generate_voice_sfx.mjs'
import {
  VOICES,
  ZOMBIE_VOICE_RULES,
  deathVoiceMinF0Hz,
  synthDeathVoice,
  synthVoice,
} from './generate_zombie_death_voices.mjs'
import { sounds } from './generate_sfx.mjs'

const SR = 22050

const ZOMBIE_VOICE_IDS = [
  'zombieSpawn', 'zombieGroan', 'zombieTankGroan', 'zombieRunnerScreech', 'zombieRangedShoot', 'zombieChargeRoar',
  'bossSpawn', 'bossRoar', 'bossDeath',
]

// 일반 사망 5종은 2026-12-12부터 코스트런식(synthDeathVoice, pitch = [시작, 끝] Hz, vib = 센트)이다.
// 바닥 규칙은 다른 발성과 같은 원래 정의: 윤곽 최저값(끝 피치) × 비브라토 골짜기 ≥ 160Hz.
const specs = [
  ...Object.entries(VOICE_SFX)
    .filter(([, entry]) => entry.zombieVoice)
    .map(([id, entry]) => ({ id, spec: entry.spec, scale: entry.spec.pitchScale ?? VOICE_PITCH_SCALE })),
  ...Object.entries(VOICES).map(([id, spec]) => ({ id, spec, deathStyle: true })),
]

function minEffectiveF0({ spec, scale, deathStyle }) {
  if (deathStyle) return deathVoiceMinF0Hz(spec)
  const lowest = Math.min(...spec.f0.map(([, hz]) => hz))
  return lowest * scale * (1 - (spec.vib?.depth ?? 0)) * (1 - (spec.jitter ?? 0))
}

const render = ({ spec, scale, deathStyle }) => (deathStyle ? synthDeathVoice(spec) : synthVoice({ ...spec, pitchScale: scale }))

// 자기상관으로 잰 유성 프레임(최대 에너지의 10% 이상) F0 중앙값.
function medianF0(samples) {
  const win = Math.floor(SR * 0.03), hop = Math.floor(SR * 0.01), energies = []
  for (let i = 0; i + win <= samples.length; i += hop) {
    let e = 0
    for (let j = 0; j < win; j++) e += samples[i + j] * samples[i + j]
    energies.push(e)
  }
  const maxE = Math.max(...energies), found = []
  for (let f = 0, i = 0; i + win <= samples.length; i += hop, f++) {
    if (energies[f] < maxE * 0.1) continue
    let best = 0, bestLag = 0
    for (let lag = Math.floor(SR / 600); lag <= Math.floor(SR / 70); lag++) {
      let r = 0
      for (let j = 0; j + lag < win; j++) r += samples[i + j] * samples[i + j + lag]
      if (r / energies[f] > best) { best = r / energies[f]; bestLag = lag }
    }
    if (best > 0.3) found.push(SR / bestLag)
  }
  found.sort((a, b) => a - b)
  return found[Math.floor(found.length / 2)]
}

// 4차 버터워스 저역통과(120Hz, biquad 2단)로 150Hz 아래 에너지 비율을 근사한다.
function subBassShare(samples) {
  const w = 2 * Math.PI * 120 / SR
  const alpha = Math.sin(w) / (2 * Math.SQRT1_2)
  const cw = Math.cos(w)
  const a0 = 1 + alpha
  const b0 = (1 - cw) / 2 / a0
  const b1 = (1 - cw) / a0
  const a1 = -2 * cw / a0
  const a2 = (1 - alpha) / a0
  let x = Float64Array.from(samples)
  for (let pass = 0; pass < 2; pass++) {
    const y = new Float64Array(x.length)
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0
    for (let i = 0; i < x.length; i++) {
      y[i] = b0 * x[i] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2
      x2 = x1; x1 = x[i]; y2 = y1; y1 = y[i]
    }
    x = y
  }
  let low = 0, total = 0
  for (let i = 0; i < samples.length; i++) { low += x[i] * x[i]; total += samples[i] * samples[i] }
  return total > 0 ? low / total : 0
}

describe('좀비/보스 발성 저음·무거움 금지 규칙', () => {
  it('좀비/보스 발성은 전부 규칙 검사 대상으로 등록돼 있다', () => {
    const ids = specs.map((s) => s.id)
    for (const id of ZOMBIE_VOICE_IDS) expect(ids).toContain(id)
    for (const id of Object.keys(VOICES)) expect(ids).toContain(id)
    // zombie*/boss* 이름의 발성을 zombieVoice() 밖에서 추가하면 규칙을 우회하게 된다.
    for (const [id, entry] of Object.entries(VOICE_SFX)) {
      if (/^(zombie|boss)/.test(id)) expect(entry.zombieVoice, id).toBe(true)
    }
    expect(ids.some((id) => /matilda/i.test(id))).toBe(false)
  })

  it.each(specs)('$id: 실효 F0 바닥과 무거운 질감 상한을 지킨다', (entry) => {
    const { spec } = entry
    const R = ZOMBIE_VOICE_RULES
    const floor = minEffectiveF0(entry)
    expect(floor).toBeGreaterThanOrEqual(R.minF0Hz)
    // 코스트런식에는 드라이브·링모드·다운샘플·비트 감쇄 단계가 아예 없다(synthDeathVoice).
    if (!entry.deathStyle) {
      expect(spec.drive ?? 1.6).toBeLessThanOrEqual(R.maxDrive)
      expect(spec.ring?.depth ?? 0).toBeLessThanOrEqual(R.maxRingDepth)
      expect(spec.hold ?? 1).toBeLessThanOrEqual(R.maxHold)
      expect(spec.bits ?? 8).toBeGreaterThanOrEqual(R.minBits)
    }
    // 이미 충분히 높은 비명(러너/쉬리크)만 저역 컷 없이 둔다.
    if (floor < 250) expect(spec.hpHz ?? 0).toBeGreaterThanOrEqual(R.minHpHz)
  })

  it.each(specs)('$id: 합성 결과에 서브베이스(<150Hz)가 5% 이하다', (entry) => {
    expect(subBassShare(render(entry))).toBeLessThan(0.05)
  })

  // 생성기 머리말의 실측 판정 기준 "중앙 F0 < 180Hz면 저음" — 코스트런식 5종은 합성 결과로 직접 잰다.
  it.each(specs.filter((s) => s.deathStyle))('$id: 사망 발성 실측 중앙 F0가 180Hz 이상이다', (entry) => {
    expect(medianF0(render(entry))).toBeGreaterThanOrEqual(180)
  })

  it('사망 발성 5종: 코스트런 재료(모음 표·가르랑·비브라토)를 쓰고, 가장 높은 건 Shriek, 가장 긴 건 Bellow다', () => {
    const ids = Object.keys(VOICES)
    expect(ids).toEqual(['zombieDeathGrunt', 'zombieDeathHeavy', 'zombieDeathShriek', 'zombieDeathGurgle', 'zombieDeathBellow'])
    const highest = ids.reduce((a, b) => (VOICES[a].pitch[0] >= VOICES[b].pitch[0] ? a : b))
    const longest = ids.reduce((a, b) => (VOICES[a].dur >= VOICES[b].dur ? a : b))
    const shortest = ids.reduce((a, b) => (VOICES[a].dur <= VOICES[b].dur ? a : b))
    expect(highest).toBe('zombieDeathShriek')
    expect(shortest).toBe('zombieDeathShriek')
    expect(longest).toBe('zombieDeathBellow')
    expect(VOICES.zombieDeathGurgle.gargle).toBeGreaterThan(VOICES.zombieDeathHeavy.gargle)
    for (const id of ids) {
      const a = synthDeathVoice(VOICES[id]), b = synthDeathVoice(VOICES[id])
      expect(a).toEqual(b) // 시드 고정 = 재현 가능
      expect(a.length).toBe(Math.floor(SR * VOICES[id].dur))
      expect(a.reduce((m, x) => Math.max(m, Math.abs(x)), 0)).toBeLessThanOrEqual(0.85)
    }
  })

  it('generate_sfx.mjs에 옛 저음 좀비/보스 발성 프리셋이 되살아나지 않았다', () => {
    for (const id of ZOMBIE_VOICE_IDS) {
      const dir = id === 'bossSpawn' ? 'events' : 'enemies'
      expect(sounds[`${dir}/${id}`], id).toBeUndefined()
    }
  })
})
