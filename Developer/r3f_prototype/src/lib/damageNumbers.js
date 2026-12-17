// 데미지 숫자 플로팅 표시 전용 이벤트 버스 + 순수 헬퍼.
// 게임플레이 코드는 emitDamageNumber만 호출하고, DamageNumbersLayer가 풀링·렌더·정리를 책임진다.
// VFX 버스(vfxEvents)와 분리한 이유: 데미지 숫자는 자체 풀(고정 슬롯 재활용) 정책을 쓰므로
// VFXLayer의 MAX_ACTIVE 큐에 섞이면 안 된다.

const listeners = new Set()

// 적 피해는 흰색(치명타는 노랑), 플레이어 피해는 빨강.
export const DAMAGE_NUMBER_COLORS = {
  enemy: '#ffffff',
  player: '#ff5347',
  critical: '#ffd91a',
}

// 수명/상승/페이드 파라미터. "아주 작게 · 짧게 떴다 사라짐".
export const DAMAGE_NUMBER_LIFE_MS = 620
export const DAMAGE_NUMBER_RISE = 0.42     // 수명 동안 위로 떠오르는 월드 거리(맞은 대상 곁에 머문다)
export const DAMAGE_NUMBER_FADE_START = 0.78 // t가 이 값을 넘으면 작아지기 시작 — 그 전까지는 또렷한 불투명

// 게임플레이 → 레이어. y는 대상 머리 위 높이(월드).
export function emitDamageNumber(event) {
  if (listeners.size === 0) return
  listeners.forEach((fn) => fn(event))
}

export function subscribeDamageNumber(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// 표시 문자열. 반올림 후 0 이하면 null(표시 생략).
export function formatDamageAmount(amount) {
  if (!Number.isFinite(amount)) return null
  const rounded = Math.round(amount)
  if (rounded <= 0) return null
  return String(rounded)
}

// 숫자 아틀라스: 가로 0~9, 세로 색(흰·노랑·빨강). 칸 번호 = 색 줄 × 10 + 숫자.
export const DAMAGE_NUMBER_ATLAS_COLORS = Object.freeze([DAMAGE_NUMBER_COLORS.enemy, DAMAGE_NUMBER_COLORS.critical, DAMAGE_NUMBER_COLORS.player])
export const MAX_DAMAGE_DIGITS = 5
/** 문자열 → 아틀라스 칸 번호들을 out에 쓰고 자릿수를 돌려준다(할당 없음). 모르는 색은 흰 줄. 자릿수 상한을 넘으면 99999. */
export function writeDamageDigits(text, colorHex, out) {
  const row = Math.max(0, DAMAGE_NUMBER_ATLAS_COLORS.indexOf(colorHex)) * 10
  const over = text.length > MAX_DAMAGE_DIGITS
  const n = over ? MAX_DAMAGE_DIGITS : text.length
  for (let i = 0; i < n; i += 1) out[i] = row + (over ? 9 : text.charCodeAt(i) - 48)
  return n
}

// 풀에서 슬롯 하나 고르기: 비활성 우선, 없으면 가장 오래된 활성 슬롯 재활용.
export function pickDamageNumberSlot(slots, now = performance.now()) {
  let oldestIdx = 0
  let oldestStart = Infinity
  for (let i = 0; i < slots.length; i += 1) {
    if (!slots[i].active) return i
    if (slots[i].startMs < oldestStart) {
      oldestStart = slots[i].startMs
      oldestIdx = i
    }
  }
  return oldestIdx
}

function clamp01(v) {
  if (v < 0) return 0
  if (v > 1) return 1
  return v
}

// 슬롯 한 개의 프레임 상태(순수). y(월드 높이), opacity, scale(팝), done 반환.
export function computeDamageNumberFrame(slot, now = performance.now()) {
  const life = slot.life || DAMAGE_NUMBER_LIFE_MS
  const age = now - slot.startMs
  const t = clamp01(age / life)
  const done = age >= life
  // 상승: ease-out(초반 빠르게, 후반 느리게)
  const rise = DAMAGE_NUMBER_RISE * (1 - (1 - t) * (1 - t))
  const y = (slot.y0 ?? 0) + rise
  // 사라짐: FADE_START 전까지 또렷하게 있다가 빠르게 작아진다. 투명해지는 것은 맨 끝뿐 — 회색 얼룩으로 남지 않는다.
  const left = t < DAMAGE_NUMBER_FADE_START ? 1 : clamp01((1 - t) / (1 - DAMAGE_NUMBER_FADE_START))
  const opacity = clamp01(left * 3)
  // 팝: 처음 아주 잠깐 살짝 커졌다 원래 크기로.
  const pop = 1 + 0.35 * Math.max(0, 1 - t / 0.16)
  const criticalScale = Number.isFinite(slot.criticalScale) ? slot.criticalScale : 1
  return { t, y, opacity, scale: pop * criticalScale * Math.sqrt(left), done }
}

// 겹침 완화용 소량 랜덤 오프셋.
export function damageNumberJitter() {
  return { x: (Math.random() - 0.5) * 0.3, z: (Math.random() - 0.5) * 0.16 }
}

// reducedEffects 설정 시 데미지 숫자 생략(기존 가드 패턴과 동일).
export function damageNumbersEnabled() {
  if (typeof document === 'undefined') return true
  return document.documentElement?.dataset?.reducedEffects !== 'true'
}

// reduced-effects에서는 일반 숫자만 숨기고, 크리티컬은 색상/크기 피드백을 유지한다.
export function shouldRenderDamageNumber(event) {
  return damageNumbersEnabled() || event?.isCritical === true
}
