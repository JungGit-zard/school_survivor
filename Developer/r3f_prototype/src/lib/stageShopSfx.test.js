// 스8 상점·세일·셔터·뻥튀기 소리 배정(lib/stageShopSfx.js, 2026-12-05 soundmini).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { subscribeSfx } from './sfxEvents.js'
import { SOUND_MAP } from './sfxRegistry.js'
import {
  BUFF_ENDING_WARN_MS, BUFF_START_DELAY_MS, MARKET_EVENT_SFX, SHOP_SFX, createFlashSaleSfxTracker, cueBuffEndingWarnings,
  cuePopCannonBlast, cuePopCannonWarning, cueShopButtonAppear, cueShopOpenResult, cueShopPurchaseResult, cueShopRefuse, cueShutterDown,
  stage8ShopPreloadSfxIds, stepFlashSaleSfx,
} from './stageShopSfx.js'

let events
let unsubscribe
beforeEach(() => {
  events = []
  unsubscribe = subscribeSfx((e) => events.push(e))
})
afterEach(() => unsubscribe())
const ids = () => events.map((e) => e.id)

describe('Stage 8 shop sfx cues', () => {
  it('maps every cue to a registered sound and preloads only the wired ones', () => {
    for (const id of [...Object.values(SHOP_SFX), ...Object.values(MARKET_EVENT_SFX)]) expect(SOUND_MAP[id], id).toBeTruthy()
    const preload = stage8ShopPreloadSfxIds()
    expect(preload).toEqual(expect.arrayContaining([SHOP_SFX.buy, SHOP_SFX.cardOpen, MARKET_EVENT_SFX.saleBell, MARKET_EVENT_SFX.shutter]))
    // 2026-12-05 단계 C: 뻥튀기(MarketPopCannon.jsx)가 배선되어 세 소리도 미리 받는다.
    expect(preload).toEqual(expect.arrayContaining([MARKET_EVENT_SFX.popWhistle, MARKET_EVENT_SFX.popCall, MARKET_EVENT_SFX.popBlast]))
  })

  it('plays the button appear and the card open as UI sounds, and refuses a failed open', () => {
    cueShopButtonAppear()
    cueShopOpenResult({ ok: true, reason: null })
    cueShopOpenResult({ ok: false, reason: 'vendor-raging' })
    cueShopOpenResult({ ok: false, reason: 'not-playing' })
    cueShopRefuse()
    expect(ids()).toEqual(['shopAppear', 'shopCardOpen', 'shopRefuse', 'shopRefuse'])
    expect(events.every((e) => e.ui === true)).toBe(true)
  })

  it('buys with coin + sting, delays the potion/buff gulp, refuses real failures and ignores input guards', () => {
    const scheduled = []
    const schedule = (fn, ms) => scheduled.push({ fn, ms })
    cueShopPurchaseResult({ ok: true, effect: 'buff' }, schedule)
    cueShopPurchaseResult({ ok: true, effect: 'textbooks' }, schedule)
    cueShopPurchaseResult({ ok: false, reason: 'insufficient-gold' }, schedule)
    cueShopPurchaseResult({ ok: false, reason: 'double-tap' }, schedule)
    cueShopPurchaseResult({ ok: false, reason: 'card-just-opened' }, schedule)
    expect(ids()).toEqual(['shopBuy', 'shopBuy', 'shopRefuse'])
    expect(scheduled).toHaveLength(1)
    expect(scheduled[0].ms).toBe(BUFF_START_DELAY_MS)
    scheduled[0].fn()
    expect(ids().at(-1)).toBe('buffStart')
  })

  it('warns once when a buff crosses 3 s left', () => {
    const buffs = [{ expiresAtMs: 10_000 }]
    expect(cueBuffEndingWarnings(buffs, 6_000, 6_500)).toBe(false)
    expect(cueBuffEndingWarnings(buffs, 6_984, 7_000)).toBe(true)
    expect(cueBuffEndingWarnings(buffs, 7_000, 7_016)).toBe(false)
    expect(cueBuffEndingWarnings(buffs, 10_000, 10_016)).toBe(false)
    expect(ids()).toEqual(['buffEnding'])
    expect(BUFF_ENDING_WARN_MS).toBe(3000)
  })

  it('rings the sale bell when a sale appears and the end chime when its window closes', () => {
    const tracker = createFlashSaleSfxTracker()
    stepFlashSaleSfx(tracker, null)
    stepFlashSaleSfx(tracker, { saleKey: 'stage8:25', phase: 'warning' })
    stepFlashSaleSfx(tracker, { saleKey: 'stage8:25', phase: 'warning' })
    stepFlashSaleSfx(tracker, { saleKey: 'stage8:25', phase: 'active' })
    stepFlashSaleSfx(tracker, null)
    stepFlashSaleSfx(tracker, { saleKey: 'stage8:55', phase: 'warning' })
    expect(ids()).toEqual(['stage8SaleBell', 'stage8SaleEnd', 'stage8SaleBell'])
  })

  it('has shutter and puffed-rice cannon cues ready', () => {
    cueShutterDown()
    cuePopCannonWarning()
    cuePopCannonBlast()
    expect(ids()).toEqual(['stage8Shutter', 'stage8PopWhistle', 'stage8PopCall', 'stage8PopBlast'])
  })
})
