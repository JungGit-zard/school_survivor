// Stage 6 B05 교장 「교가 제창」(b05_p2) 타격 몸 연출 곡선(Terry 2026-11-22 "공격순간 보스의 몸 움직임을 좀 넣어").
// 그림만 — 곡선의 정점은 게임 피해 판정이 시작되는 시각(elapsedMs === windupMs)과 정확히 같아야 한다.
import { describe, expect, it } from 'vitest'
import { B05_CHANT_STRIKE, MINI_BOSS_POSES, b05ChantStrikeCurve, b05ChantStrikePose, b05ChantVersePose, createB05ChantStrikePose, createB05ChantVersePose } from './miniBossRoster.js'
import { EXPANSION_BOSSES } from './expansionContent.js'
import { applyBossSpecial } from './bossSpecials.js'

const chant = EXPANSION_BOSSES.B05.patterns.find((p) => p.id === B05_CHANT_STRIKE.patternId)
const W = chant.windupMs

describe('B05 chant strike body-motion curve', () => {
  // 2026-12-05 보스 특수기 업그레이드(교가 제창 3절): 절마다 예고 1.4초·active 0.35초는 그대로, 쿨다운 9,000 → 7,000ms, 피해 9 → 지금 HP 12%(폴백 12).
  // 몸짓 곡선은 첫 절 타격(elapsedMs === windupMs)에 맞춘다.
  it('reads the real b05_p2 timing (verse windup 1.4s stays; cooldown/damage from the 2026-12-05 upgrade)', () => {
    expect(chant).toMatchObject({ windupMs: 1400, activeMs: 350, recoveryMs: 1000, cooldownMs: 7000, rangeUnits: 7, widthUnits: 0.8, damage: 12, damageRatio: 0.12, shape: 'cross', special: 'cross_seq' })
  })

  it('strike peaks exactly at the impact time (elapsedMs === windupMs) and nowhere else', () => {
    let best = -1, bestAt = -1
    for (let e = 0; e <= W + 1200; e += 5) {
      const s = b05ChantStrikeCurve(e, W).strike
      if (s > best) { best = s; bestAt = e }
    }
    expect(bestAt).toBe(W)
    expect(best).toBe(1)
    expect(b05ChantStrikeCurve(W - 10, W).strike).toBeLessThan(1)
    expect(b05ChantStrikeCurve(W + 10, W).strike).toBeLessThan(1)
    // 내려치기는 타격 strikeLeadMs 전에 시작하고, 그 전에는 0(준비 자세).
    expect(b05ChantStrikeCurve(W - B05_CHANT_STRIKE.strikeLeadMs - 1, W).strike).toBe(0)
  })

  it('anticipation builds during the windup; weight eases in from 0 and hands back to 0 after the strike decays', () => {
    const at = (e) => ({ ...b05ChantStrikeCurve(e, W) })
    expect(at(0)).toEqual({ anticipation: 0, strike: 0, weight: 0 })
    expect(at(B05_CHANT_STRIKE.blendInMs).weight).toBe(1)
    expect(at(W * 0.3).anticipation).toBe(0)
    expect(at(W - B05_CHANT_STRIKE.strikeLeadMs).anticipation).toBe(1)
    let prev = 0
    for (let e = 0; e <= W - B05_CHANT_STRIKE.strikeLeadMs; e += 20) { const a = at(e).anticipation; expect(a).toBeGreaterThanOrEqual(prev); prev = a }
    expect(at(W + B05_CHANT_STRIKE.strikeDecayMs)).toEqual({ anticipation: 0, strike: 0, weight: 0 })
    // 감쇠는 피해 창(active 350ms)보다 길다 → 타격 자세가 판정 동안 보인다.
    expect(B05_CHANT_STRIKE.strikeDecayMs).toBeGreaterThan(chant.activeMs)
    expect(at(W + chant.activeMs).strike).toBeGreaterThan(0.5)
  })

  it('pose: windup pose at the start, full strike pose + deepest squash at impact, back to normal at the end', () => {
    const out = createB05ChantStrikePose()
    const P = MINI_BOSS_POSES.B05
    b05ChantStrikePose(0, W, out)
    expect(out.armL).toEqual([...P.warn.armL])
    expect(out.weight).toBe(0)
    b05ChantStrikePose(W - B05_CHANT_STRIKE.strikeLeadMs, W, out)
    for (const k of ['armL', 'armR', 'torso']) out[k].forEach((v, i) => expect(v).toBeCloseTo(P.chantWindup[k][i], 9))
    expect(out.torso[0]).toBeLessThan(0) // 몸을 뒤로 젖힌다
    expect(out.scaleY).toBeGreaterThan(1) // 위로 늘인다
    b05ChantStrikePose(W, W, out)
    for (const k of ['armL', 'armR', 'torso']) out[k].forEach((v, i) => expect(v).toBeCloseTo(P.chantStrike[k][i], 9))
    expect(out.torso[0]).toBeGreaterThan(0.3) // 앞으로 숙인다
    let minY = Infinity, minAt = -1
    for (let e = 0; e <= W + 1000; e += 5) { b05ChantStrikePose(e, W, out); if (out.scaleY < minY) { minY = out.scaleY; minAt = e } }
    expect(minAt).toBe(W)
    expect(minY).toBeCloseTo(1 + B05_CHANT_STRIKE.squashY, 9)
    b05ChantStrikePose(W + B05_CHANT_STRIKE.strikeDecayMs - 1, W, out)
    for (const k of ['armL', 'armR', 'torso']) out[k].forEach((v, i) => expect(v).toBeCloseTo(P.normal[k][i], 3))
  })

  it('fills the given object (no per-frame allocation) and ignores missing timing', () => {
    const out = createB05ChantStrikePose()
    const armL = out.armL
    expect(b05ChantStrikePose(700, W, out)).toBe(out)
    expect(out.armL).toBe(armL)
    expect(b05ChantStrikeCurve(NaN, W)).toEqual({ anticipation: 0, strike: 0, weight: 0 })
    expect(b05ChantStrikeCurve(100, 0)).toEqual({ anticipation: 0, strike: 0, weight: 0 })
  })
})

// 2026-12-13 리뷰(plan_v2 B05): 다운비트는 첫 절만이 아니라 3절 모두(1400/2300/3200ms). hits는 피해 판정과 같은 규칙 스냅샷(applyBossSpecial)에서 읽는다.
describe('B05 chant downbeat on every verse (b05ChantVersePose)', () => {
  const s = { ...chant, patternId: chant.id, originXZ: [0, 0], elapsedMs: 0 }
  applyBossSpecial(s, chant, { x: 0, z: 0, playerX: 1, playerZ: 1 }, { enraged: false, castIndex: 0, attempt: 0, halfX: 40, halfZ: 40, stageId: 'stage6', obstacles: [] })
  const strikes = s.hits.map((h) => h.strikeAtMs)
  const P = MINI_BOSS_POSES.B05

  it('reads the verse strikes from the rule snapshot: 1400 / 2300 / 3200ms', () => {
    expect(strikes).toEqual([1400, 2300, 3200])
    expect(s.hits.map((h) => h.strikeAtMs - h.telegraphAtMs)).toEqual([W, W, W])
  })

  it('full strike pose + deepest squash exactly at 1400, 2300 and 3200ms', () => {
    const out = createB05ChantVersePose()
    strikes.forEach((at, k) => {
      b05ChantVersePose(at, W, s.hits, out)
      expect(out.verse).toBe(k)
      expect(out.curve.strike).toBe(1)
      expect(out.weight).toBe(1)
      expect(out.scaleY).toBeCloseTo(1 + B05_CHANT_STRIKE.squashY, 9)
      expect(out.scaleXZ).toBeCloseTo(1 + B05_CHANT_STRIKE.squashXZ, 9)
      for (const key of ['armL', 'armR', 'torso']) out[key].forEach((v, i) => expect(v).toBeCloseTo(P.chantStrike[key][i], 9))
      // 정점 바로 앞뒤는 정점이 아니다.
      b05ChantVersePose(at - 10, W, s.hits, out)
      expect(out.curve.strike).toBeLessThan(1)
      b05ChantVersePose(at + 10, W, s.hits, out)
      expect(out.scaleY).toBeGreaterThan(1 + B05_CHANT_STRIKE.squashY)
    })
    // 5ms 간격으로 훑으면 눌림 극소가 정확히 세 타격 시각에만 있다.
    const minima = []
    let a = Infinity, b = Infinity
    for (let e = 0; e <= 3200 + B05_CHANT_STRIKE.strikeDecayMs + 100; e += 5) {
      b05ChantVersePose(e, W, s.hits, out)
      const c = out.scaleY
      if (b < a && b <= c && b < 1 + B05_CHANT_STRIKE.squashY / 2) minima.push(e - 5)
      a = b; b = c
    }
    expect(minima).toEqual(strikes)
  })

  it('verse hand-over is continuous (no anticipation pop) and the windup stretch comes back before verses 2 and 3', () => {
    const out = createB05ChantVersePose()
    const snapshotOf = (e) => { b05ChantVersePose(e, W, s.hits, out); return { y: out.scaleY, xz: out.scaleXZ, w: out.weight, q: out.quiver, armL: out.armL[0], armR: out.armR[0], torso: out.torso[0], v: out.verse } }
    const KEYS = ['y', 'xz', 'armL', 'armR', 'torso', 'q']
    // 기준: 한 절짜리 원래 곡선에서 1ms 사이 가장 큰 변화(= 설계된 내려치기 순간).
    const one = createB05ChantStrikePose()
    let designStep = 0
    let p1 = null
    for (let e = 0; e <= W + B05_CHANT_STRIKE.strikeDecayMs - 1; e += 1) {
      b05ChantStrikePose(e, W, one)
      const cur = { y: one.scaleY, xz: one.scaleXZ, armL: one.armL[0], armR: one.armR[0], torso: one.torso[0], q: e < W ? one.curve.anticipation * (1 - one.curve.strike) : 0 }
      if (p1) for (const key of KEYS) designStep = Math.max(designStep, Math.abs(cur[key] - p1[key]))
      p1 = cur
    }
    let prev = snapshotOf(0)
    let maxStep = 0
    let handOverStep = 0
    const handOvers = [strikes[0], strikes[1]].map((x) => x + B05_CHANT_STRIKE.strikeDecayMs)
    for (let e = 1; e <= 3200 + B05_CHANT_STRIKE.strikeDecayMs - 1; e += 1) {
      const cur = snapshotOf(e)
      if (e > B05_CHANT_STRIKE.blendInMs) expect(cur.w).toBe(1)
      for (const key of KEYS) {
        const d = Math.abs(cur[key] - prev[key])
        maxStep = Math.max(maxStep, d)
        if (handOvers.some((x) => Math.abs(e - x) <= 40)) handOverStep = Math.max(handOverStep, d)
      }
      prev = cur
    }
    // 3절 내내 1ms 변화가 원래 한 절 곡선보다 크지 않다 → 절 전환이 새 튐을 만들지 않는다(그냥 시각만 바꾸면 2160ms에 팔이 2.85rad 한 번에 튄다).
    expect(maxStep).toBeLessThanOrEqual(designStep + 1e-9)
    // 절 전환 2160ms·3060ms 앞뒤 40ms는 거의 정지(교차 끝 기울기 0).
    expect(handOverStep).toBeLessThan(0.01)
    // 절 전환 시각 = 앞 절 strike + strikeDecayMs.
    expect(snapshotOf(strikes[0] + B05_CHANT_STRIKE.strikeDecayMs - 1).v).toBe(0)
    expect(snapshotOf(strikes[0] + B05_CHANT_STRIKE.strikeDecayMs).v).toBe(1)
    expect(snapshotOf(strikes[1] + B05_CHANT_STRIKE.strikeDecayMs).v).toBe(2)
    // 2·3절 타격 직전에도 몸을 뒤로 젖히고 늘인다(준비 자세가 다시 나온다).
    for (const at of strikes.slice(1)) {
      b05ChantVersePose(at - B05_CHANT_STRIKE.strikeLeadMs, W, s.hits, out)
      expect(out.scaleY).toBeGreaterThan(1)
      expect(out.torso[0]).toBeLessThan(-0.15)
      expect(out.quiver).toBeGreaterThan(0.9)
    }
    // 마지막 절 감쇠가 끝나면 평소 자세로 돌려준다(weight 0).
    expect(snapshotOf(strikes[2] + B05_CHANT_STRIKE.strikeDecayMs).w).toBe(0)
  })

  it('without hits it is the first-verse curve; fills the given object (no per-frame allocation)', () => {
    const a = createB05ChantVersePose()
    const b = createB05ChantStrikePose()
    for (const e of [0, 700, W - 50, W, W + 300]) {
      expect(b05ChantVersePose(e, W, undefined, a)).toBe(a)
      b05ChantStrikePose(e, W, b)
      expect(a.scaleY).toBe(b.scaleY)
      expect(a.armL).toEqual(b.armL)
    }
    const armL = a.armL, next = a.next
    b05ChantVersePose(2000, W, s.hits, a)
    expect(a.armL).toBe(armL)
    expect(a.next).toBe(next)
  })
})
