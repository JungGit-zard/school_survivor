import { afterEach, describe, expect, it } from 'vitest'
import {
  MATILDA_KISS_BLOW_MS,
  MATILDA_KISS_GRAYSCALE_DELAY_MS,
  MATILDA_KISS_HAND_TO_LIPS_MS,
  MATILDA_KISS_HEART_HIT_MS,
  MATILDA_KISS_RENDER_UNTIL_MS,
  MATILDA_KISS_RESULT_MS,
  beginMatildaKissDeath,
  getMatildaKissStage,
  getMatildaKissStartedAtMs,
  getMatildaKissStageAt,
  isMatildaKissGrayscale,
  isMatildaKissPlayerFallen,
  resetMatildaKissDeath,
  sampleMatildaKissFrame,
  setMatildaKissStage,
  subscribeMatildaKissStage,
} from './matildaKissDeath.js'

afterEach(() => resetMatildaKissDeath())

describe('Matilda kiss-heart death timeline', () => {
  it('orders hand-to-lips → blow → heart hit → grayscale → result inside ~1.5 s', () => {
    expect(MATILDA_KISS_HAND_TO_LIPS_MS).toBeLessThan(MATILDA_KISS_BLOW_MS)
    expect(MATILDA_KISS_BLOW_MS).toBeLessThan(MATILDA_KISS_HEART_HIT_MS)
    expect(MATILDA_KISS_HEART_HIT_MS).toBeLessThan(MATILDA_KISS_GRAYSCALE_DELAY_MS)
    expect(MATILDA_KISS_GRAYSCALE_DELAY_MS).toBeLessThan(MATILDA_KISS_RESULT_MS)
    expect(MATILDA_KISS_RESULT_MS).toBeLessThanOrEqual(1500)
    // 캔버스 직접 렌더는 버스트가 끝나면 멈춘다(결과창 뒤에서 rAF가 계속 돌지 않는다).
    expect(MATILDA_KISS_RENDER_UNTIL_MS).toBeLessThanOrEqual(MATILDA_KISS_RESULT_MS)
  })

  it('maps elapsed time to stages', () => {
    expect(getMatildaKissStageAt(0)).toBe('kiss')
    expect(getMatildaKissStageAt(MATILDA_KISS_HEART_HIT_MS - 1)).toBe('kiss')
    expect(getMatildaKissStageAt(MATILDA_KISS_HEART_HIT_MS)).toBe('hit')
    expect(getMatildaKissStageAt(MATILDA_KISS_GRAYSCALE_DELAY_MS)).toBe('grayscale')
    expect(getMatildaKissStageAt(MATILDA_KISS_RESULT_MS)).toBe('done')
  })

  it('keeps Rosari standing and the screen in colour until the heart bursts', () => {
    expect(isMatildaKissPlayerFallen('kiss')).toBe(false)
    expect(isMatildaKissGrayscale('kiss')).toBe(false)
    expect(isMatildaKissPlayerFallen('hit')).toBe(true)
    expect(isMatildaKissGrayscale('hit')).toBe(false)
    expect(isMatildaKissGrayscale('grayscale')).toBe(true)
    // 연출이 없을 때(결과창 바로 복귀 등)는 기존처럼 쓰러짐 + 흑백.
    expect(isMatildaKissPlayerFallen('none')).toBe(true)
    expect(isMatildaKissGrayscale('none')).toBe(true)
  })

  it('samples the frame into a reused object (no per-frame allocation)', () => {
    const out = { lipsBlend: 0, blowBlend: 0, heartT: -1, burstT: -1 }
    expect(sampleMatildaKissFrame(0, out)).toBe(out)
    expect(out).toMatchObject({ lipsBlend: 0, blowBlend: 0, heartT: -1, burstT: -1 })
    sampleMatildaKissFrame(MATILDA_KISS_HAND_TO_LIPS_MS, out)
    expect(out.lipsBlend).toBeCloseTo(1, 6)
    expect(out.heartT).toBe(-1)
    sampleMatildaKissFrame((MATILDA_KISS_BLOW_MS + MATILDA_KISS_HEART_HIT_MS) / 2, out)
    expect(out.heartT).toBeCloseTo(0.5, 6)
    expect(out.blowBlend).toBe(1)
    sampleMatildaKissFrame(MATILDA_KISS_HEART_HIT_MS, out)
    expect(out.heartT).toBe(-1)
    expect(out.burstT).toBe(0)
    sampleMatildaKissFrame(MATILDA_KISS_RESULT_MS + 5000, out)
    expect(out.burstT).toBe(-1)
  })

  it('notifies subscribers and resets cleanly for the next run', () => {
    const seen = []
    const off = subscribeMatildaKissStage(() => seen.push(getMatildaKissStage()))
    beginMatildaKissDeath(1234)
    expect(getMatildaKissStartedAtMs()).toBe(1234)
    setMatildaKissStage('hit')
    setMatildaKissStage('hit')
    resetMatildaKissDeath()
    off()
    expect(seen).toEqual(['kiss', 'hit', 'none'])
    expect(getMatildaKissStartedAtMs()).toBeNull()
  })
})
