// 부서지는 노점·화난 주인 소리 배정 정본 (2026-12-05 soundmini) — 스7 붕어빵 노점(아저씨 하나)과 스8 상점가 노점 넷
// (빨간포차 주인은 국자 든 여자). 음원은 전부 자체 합성: scripts/generate_sfx.mjs(나무·금속·붕어빵 타격·예고음),
// scripts/generate_voice_sfx.mjs(주인 고함·한숨·「그만 좀 밀어!」 의사 음성 — 실제 인물 녹음·모사 없음).
//
// 부르는 곳은 components/breakableStallRuntime.js 한 곳(스7·스8 공용 런타임). 여기는 소리 고르기·간격·거리 감쇠만 한다.
//  - 닿음 '똑': 100ms 검사마다 올 수 있다(좀비 무리) → 앞단 간격 BUMP_GAP_MS(게임 시계) + sfxRegistry 쿨다운 140ms.
//    로사리에게서 BUMP_HEAR_FAR_U보다 먼 노점은 내지 않는다. 마모될수록 음이 조금 낮아진다(헐거운 수레).
//  - 부서짐·33% 외침: 멀어도 들린다(작아질 뿐) — 곧 주인이 달려온다는 정보다.
//  - 천막 덮개(2026-12-06, 스3·스6 붕어빵 수레 205s): 부서짐과 같은 거리 감쇠 — 이제 못 부순다는 정보. 부르는 곳은 ClassicCartStall.jsx.
//    스8 셔터는 금속 「드르르륵 쾅」이 따로 있다(stageShopSfx.js cueShutterDown) — 이 천막 소리를 쓰지 않는다.
//  - 주인 사건(격노·예고·난타·첫 접촉·한숨)은 주인이 로사리 곁에 있으므로 거리 감쇠 없이 낸다.
//  - 난타 틱: 0.15s 간격 10번. 첫 접촉 틱은 무거운 접촉음 하나로 대신한다(playerHit 자리를 대신한다 — 스토어는 hitSfx: null).
//    빗나간 틱(접촉 전)은 더 작게. 두 주인이 겹치면 sfxRegistry 쿨다운(100ms)이 한 줄로 접는다.
// emitSfx는 throw하지 않는다. 여기서도 판정 경로를 막지 않게 전부 try로 감싼다. Math.random 대신 자체 LCG(결정성).
import { emitSfx } from './sfxEvents.js'

export const STALL_SFX = Object.freeze({
  bump: 'stallBump',
  smash: 'stallSmash',
  rush: 'vendorRush',
  telegraph: 'vendorTelegraph',
  tick: 'vendorBarrageTick',
  connect: 'vendorBarrageConnect',
  cover: 'stallCover',
})

export const VENDOR_VOICE_SFX = Object.freeze({
  male: Object.freeze({ rage: 'vendorRageMale', sigh: 'vendorSighMale', shout: 'vendorShoutMale' }),
  female: Object.freeze({ rage: 'vendorRageFemale', sigh: 'vendorSighFemale', shout: 'vendorShoutFemale' }),
})

// 여자 주인 차림 = components/expansion/marketStallModel.js MARKET_VENDOR_LOOKS 키('pocha' — 머릿수건·국자).
// 스7 정의(look 없음)와 나머지는 아저씨.
const FEMALE_VENDOR_LOOKS = new Set(['pocha'])
export function vendorVoiceKind(def) {
  return FEMALE_VENDOR_LOOKS.has(def?.look) ? 'female' : 'male'
}

export const BUMP_GAP_MS = 220
export const BUMP_HEAR_NEAR_U = 3
export const BUMP_HEAR_FAR_U = 9
const FAR_MIN_GAIN = 0.55

/** 판 시작에 미리 받을 id. voiceKinds = 이 스테이지 주인들의 목소리 종류(스7 = ['male']). */
export function stallPreloadSfxIds(voiceKinds = ['male']) {
  const ids = Object.values(STALL_SFX)
  for (const kind of new Set(voiceKinds)) {
    const v = VENDOR_VOICE_SFX[kind]
    if (v) ids.push(v.rage, v.sigh, v.shout)
  }
  return ids
}

let _seed = 0x51a11
let _lastBumpMs = -Infinity
function nextUnit() {
  _seed = (Math.imul(_seed, 1664525) + 1013904223) >>> 0
  return _seed / 4294967296
}

/** 판이 바뀔 때(런타임을 새로 만들 때) 간격 기록을 비운다. */
export function resetStallSfx() {
  _lastBumpMs = -Infinity
  _seed = 0x51a11
}

function distanceGain(x, z, px, pz, near, far, minGain) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(px) || !Number.isFinite(pz)) return 1
  const d = Math.hypot(x - px, z - pz)
  if (d <= near) return 1
  if (d >= far) return minGain
  return 1 - (1 - minGain) * ((d - near) / (far - near))
}

/** 노점 닿음 '똑'. hpFrac = 남은 HP 비율(마모될수록 낮게). 냈으면 true. */
export function cueStallBump(x, z, px, pz, hpFrac, nowMs) {
  try {
    if (Number.isFinite(nowMs) && nowMs - _lastBumpMs < BUMP_GAP_MS) return false
    const d = Number.isFinite(px) && Number.isFinite(pz) ? Math.hypot(x - px, z - pz) : 0
    if (d > BUMP_HEAR_FAR_U) return false
    const gain = distanceGain(x, z, px, pz, BUMP_HEAR_NEAR_U, BUMP_HEAR_FAR_U, 0.3)
    if (Number.isFinite(nowMs)) _lastBumpMs = nowMs
    const wear = Number.isFinite(hpFrac) ? Math.min(1, Math.max(0, 1 - hpFrac)) : 0
    const rate = 1.1 - 0.2 * wear + (nextUnit() - 0.5) * 0.16
    emitSfx({ id: STALL_SFX.bump, volume: 0.42 * gain, rate })
    return true
  } catch {
    return false
  }
}

/** 노점 부서짐(차 충돌음 자리를 대신한다). */
export function cueStallSmash(x, z, px, pz) {
  try {
    emitSfx({ id: STALL_SFX.smash, volume: 0.8 * distanceGain(x, z, px, pz, 4, 12, FAR_MIN_GAIN), rate: 0.97 + nextUnit() * 0.06 })
  } catch { /* 소리는 선택 사항 */ }
}

/**
 * 노점에 천막 덮개가 내려앉음(스3·스6 붕어빵 수레 205s 마감 — 이후 피해 없음). 덮는 '훅-퍽' 한 번.
 * 부서짐처럼 멀어도 작게 들린다(장사 끝 = 이 노점은 이제 못 부순다는 정보). 판에 노점마다 한 번(부르는 쪽 책임).
 */
export function cueStallCover(x, z, px, pz) {
  try {
    emitSfx({ id: STALL_SFX.cover, volume: 0.7 * distanceGain(x, z, px, pz, 4, 12, FAR_MIN_GAIN), rate: 0.96 + nextUnit() * 0.08 })
  } catch { /* 소리는 선택 사항 */ }
}

/** 노점 HP 33% 경고 「그만 좀 밀어!」 — 노점마다 판에 한 번(부르는 쪽이 한 번만 부른다). */
export function cueStallShout(kind, x, z, px, pz) {
  try {
    const voice = VENDOR_VOICE_SFX[kind] ?? VENDOR_VOICE_SFX.male
    emitSfx({ id: voice.shout, volume: 0.8 * distanceGain(x, z, px, pz, 4, 12, FAR_MIN_GAIN) })
  } catch { /* 소리는 선택 사항 */ }
}

/**
 * 주인 한 스텝의 사건(bungeoppangStall stepVendor의 ev)을 소리로. vendor.connected = 이번 난타가 이미 닿았는가.
 * 한 스텝에 여러 사건이 같이 와도 각자 낸다(예: 예고 끝 → 난타 시작 + 첫 틱).
 */
export function cueVendorEvents(kind, ev, vendor) {
  if (!ev) return
  try {
    const voice = VENDOR_VOICE_SFX[kind] ?? VENDOR_VOICE_SFX.male
    if (ev.enraged) {
      emitSfx({ id: voice.rage, volume: 0.8 })
      emitSfx({ id: STALL_SFX.rush, volume: 0.45 })
    }
    if (ev.telegraphStarted) emitSfx({ id: STALL_SFX.telegraph, volume: 0.55 })
    if (ev.connected) emitSfx({ id: STALL_SFX.connect, volume: 0.9 })
    else if (ev.tick) {
      const hit = vendor?.connected === true
      emitSfx({ id: STALL_SFX.tick, volume: hit ? 0.5 : 0.3, rate: (hit ? 1 : 1.12) + (nextUnit() - 0.5) * 0.2 })
    }
    if (ev.calmed) emitSfx({ id: voice.sigh, volume: 0.6 })
  } catch { /* 소리는 선택 사항 */ }
}
