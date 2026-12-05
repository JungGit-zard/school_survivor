// Stage 8 보스 B12 「주판알 튕기기」 소리(2026-12-06 soundmini).
// 못박는 것: 기술을 실제로 시작한 프레임(1.0초 예고 시작)에 b12AbacusWindup 한 번, 줄마다 첫 알이 나가는 순간 b12AbacusFlick 한 번
// (7발이어도 한 번, 격노 두 줄이면 두 번). 탈출 자리·뻥튀기 게이트로 기술이 미뤄지면 예고음이 나지 않는다. 일시정지(상점 카드 포함) 중 무음.
// 숫자·판정은 b12MarketBossAttacks.test.js가 못박는다 — 여기는 소리만 본다.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EXPANSION_BOSSES, EXPANSION_STAGES } from './expansionContent.js'
import { clearExpansionAttacks, createExpansionAttackState, stepExpansionAttack } from './expansionAttackRuntime.js'
import { expansionBossPreloadSfxIds } from './enemyAbilitySfx.js'
import { lowerMarketShutter } from './marketShutter.js'
import { subscribeSfx } from './sfxEvents.js'
import { POLYPHONY_COOLDOWN, SOUND_MAP, isProtectedSfx } from './sfxRegistry.js'

const WINDUP = 'b12AbacusWindup'
const FLICK = 'b12AbacusFlick'
const B12 = EXPANSION_BOSSES.B12
const S8 = EXPANSION_STAGES.stage8
// 시험 보스 자리 = 시계탑 북쪽 광장 (0, −2.8)(옛 보스 앵커). 앵커는 2026-12-06 시계탑 남쪽 (0, 3)으로 옮겼다(카메라 가림) —
// 패턴 판정은 보스가 서 있는 자리 기준이라 북쪽 중앙통로 쪽 기하를 그대로 시험한다.
const [ANCHOR_X, ANCHOR_Z] = [0, -2.8]
const FRAME = 1000 / 60

let heard
let unsubscribe

beforeEach(() => {
  clearExpansionAttacks()
  heard = []
  unsubscribe = subscribeSfx((event) => heard.push({ ...event }))
})

afterEach(() => {
  unsubscribe()
  clearExpansionAttacks()
  lowerMarketShutter()
})

const count = (id) => heard.filter((event) => event.id === id).length

// b12_p1(주판알)을 첫 패턴으로 고른 보스. 첫 스텝(2,500ms)이 첫 공격 지연을 넘겨 기술을 시작한다.
function startAbacus({ enraged = false, hpRatio = 1, nowMs = 0 } = {}) {
  const state = createExpansionAttackState('B12', `t:B12:sfx:${Math.random()}`, 0)
  state.patternIndex = 0
  state.enraged = enraged
  const a = { playing: true, alive: true, gameKey: 0, hpRatio, x: ANCHOR_X, z: ANCHOR_Z, playerX: ANCHOR_X, playerZ: ANCHOR_Z - 3, playerHp: 100, nowMs, deltaMs: 2500 }
  stepExpansionAttack(state, a)
  return { state, a }
}

// 프레임을 돌리며 소리가 난 시각(기술 시작 기준 ms)을 기록한다.
function runFrames(state, a, ms, onFrame) {
  const times = []
  let t = 0
  while (t < ms) {
    a.deltaMs = FRAME
    t += FRAME
    a.nowMs += FRAME
    onFrame?.(t, a)
    const before = heard.length
    stepExpansionAttack(state, a)
    for (const event of heard.slice(before)) times.push({ id: event.id, t: state.snapshot?.elapsedMs ?? t })
  }
  return times
}

describe('B12 주판알 튕기기 소리', () => {
  it('데이터: 두 주판알 패턴 모두 windupSfx 차르륵 · strikeSfx 따다다닥', () => {
    const abacus = B12.patterns.filter((p) => p.special === 'abacus_volley')
    expect(abacus.map((p) => p.id)).toEqual(['b12_p1', 'b12_p2'])
    for (const p of abacus) expect(p).toMatchObject({ windupSfx: WINDUP, strikeSfx: FLICK })
  })

  it('예고 시작 프레임에 windup 한 번, 첫 알이 나가는 순간(1.0초) flick 한 번 — 7발이어도 한 번', () => {
    const { state, a } = startAbacus()
    expect(state.snapshot?.patternId).toBe('b12_p1')
    expect(state.snapshot.phase).toBe('windup')
    expect(count(WINDUP)).toBe(1)
    expect(count(FLICK)).toBe(0)
    const windup = heard.find((event) => event.id === WINDUP)
    expect(windup.volume).toBeGreaterThan(0)

    const times = runFrames(state, a, 2600)
    expect(count(WINDUP)).toBe(1)
    expect(count(FLICK)).toBe(1)
    const flick = times.find((event) => event.id === FLICK)
    expect(flick.t).toBeGreaterThanOrEqual(1000)
    expect(flick.t).toBeLessThan(1000 + FRAME + 1)
  })

  it('격노: 0.5초 뒤 두 번째 줄에서 flick 한 번 더(합 2번), windup은 그대로 한 번', () => {
    const { state, a } = startAbacus({ enraged: true, hpRatio: 0.2 })
    expect(state.snapshot?.special).toBe('abacus_volley')
    expect(state.snapshot.hits).toHaveLength(14)
    expect(count(WINDUP)).toBe(1)
    const times = runFrames(state, a, 3000)
    expect(count(WINDUP)).toBe(1)
    expect(count(FLICK)).toBe(2)
    const flicks = times.filter((event) => event.id === FLICK).map((event) => event.t)
    expect(flicks[0]).toBeGreaterThanOrEqual(1000)
    expect(flicks[0]).toBeLessThan(1000 + FRAME + 1)
    expect(flicks[1]).toBeGreaterThanOrEqual(1500)
    expect(flicks[1]).toBeLessThan(1500 + FRAME + 1)
  })

  it('알 순서가 뒤집힌 회차(홀수 번째 주판알)도 flick 한 번', () => {
    const { state, a } = startAbacus()
    runFrames(state, a, 3000)
    expect(state.snapshot).toBe(null)
    heard = []
    state.patternIndex = 1 // 다음도 주판알(b12_p2) — specialCasts가 1이라 알 순서가 뒤집힌다
    state.nextMs = 0
    runFrames(state, a, 4000)
    expect(state.specialCasts.b12_p2).toBe(1)
    // 셔터가 끼어들지 않게 4초 안에서 주판알 한 번만 본다.
    expect(count(WINDUP)).toBe(1)
    expect(count(FLICK)).toBe(1)
  })

  it('뻥튀기 게이트로 기술이 미뤄지면(스냅샷 없음) 예고음도 발사음도 없다', () => {
    const [ox, oz] = S8.popCannon.originUnits
    const near = createExpansionAttackState('B12', 't:B12:sfx:near', 0)
    const a = { playing: true, alive: true, gameKey: 0, hpRatio: 1, x: ox + 2, z: oz - 4, playerX: ox + 2, playerZ: oz - 1.5, deltaMs: 2500, playerHp: 100, nowMs: 159000 }
    stepExpansionAttack(near, a)
    expect(near.snapshot).toBe(null)
    for (let k = 0; k < 30; k += 1) { a.deltaMs = FRAME; a.nowMs += FRAME; stepExpansionAttack(near, a) }
    expect(near.snapshot).toBe(null)
    expect(count(WINDUP)).toBe(0)
    expect(count(FLICK)).toBe(0)
  })

  it('일시정지(상점 카드 포함 — phase paused)면 예고·발사 모두 무음이고, 다시 플레이하면 이어서 한 번씩', () => {
    const paused = createExpansionAttackState('B12', 't:B12:sfx:paused', 0)
    paused.patternIndex = 0
    const a = { playing: false, alive: true, gameKey: 0, hpRatio: 1, x: ANCHOR_X, z: ANCHOR_Z, playerX: ANCHOR_X, playerZ: ANCHOR_Z - 3, playerHp: 100, nowMs: 0, deltaMs: 2500 }
    stepExpansionAttack(paused, a)
    expect(paused.snapshot).toBe(null)
    expect(heard).toHaveLength(0)

    a.playing = true
    stepExpansionAttack(paused, a)
    expect(count(WINDUP)).toBe(1)
    // 예고 도중 멈춤: 아무리 프레임이 지나도 발사음 없음.
    a.playing = false
    runFrames(paused, a, 3000)
    expect(count(FLICK)).toBe(0)
    a.playing = true
    runFrames(paused, a, 1200)
    expect(count(WINDUP)).toBe(1)
    expect(count(FLICK)).toBe(1)
  })

  it('전용 음원 2종: 보호 클래스·쿨다운(격노 두 번째 줄 0.5초를 막지 않음)·스8 미리 받기 목록', () => {
    expect(SOUND_MAP[WINDUP]).toBe('/sfx/enemies/b12AbacusWindup.ogg')
    expect(SOUND_MAP[FLICK]).toBe('/sfx/enemies/b12AbacusFlick.ogg')
    for (const id of [WINDUP, FLICK]) {
      expect(isProtectedSfx(id), id).toBe(true)
      expect(POLYPHONY_COOLDOWN[id], id).toBeGreaterThanOrEqual(120)
    }
    expect(POLYPHONY_COOLDOWN[FLICK]).toBeLessThan(B12.patterns[0].volleyIntervalMs)
    const ids = expansionBossPreloadSfxIds(B12)
    expect(ids).toEqual(expect.arrayContaining([WINDUP, FLICK, 'b12MegaphoneCall']))
    expect(new Set(ids).size).toBe(ids.length)
  })
})
