// Stage 8 상점 — 'unavailable' 거절 까닭(2026-12-05 UI 리뷰 빈칸). 스토어 purchaseShopItem만 내는 까닭이라 evaluateShopPurchase 목록에는 없다.
// 못박는 것: 「문제집 묶음」을 받을 교과서 필드가 없으면 'unavailable' · 카드 문구는 기존 「지금은 살 수 없어요」(shop.reason.blocked, ko/en/ja 있음) ·
// 조용히 넘기는 까닭이 아니다(거절음이 난다).
import { describe, expect, it } from 'vitest'
import { useGameStore } from '../store/useGameStore.js'
import { hasShopTextbookDropListener } from './stageShops.js'
import { SILENT_SHOP_REASONS, shopReasonShort, shopReasonText } from './stageShopUi.js'
import { t } from './i18n.js'
import ko from './locales/ko.js'
import en from './locales/en.js'
import ja from './locales/ja.js'

describe("상점 'unavailable' 까닭", () => {
  it('기존 「지금은 살 수 없어요」 문구로 보이고, 세 언어 모두 그 문구가 있다', () => {
    expect(shopReasonText('unavailable')).toBe(t('shop.reason.blocked'))
    expect(shopReasonShort('unavailable')).toBe(t('shop.short.blocked'))
    for (const dict of [ko, en, ja]) {
      expect(typeof dict['shop.reason.blocked']).toBe('string')
      expect(typeof dict['shop.short.blocked']).toBe('string')
    }
    expect(SILENT_SHOP_REASONS.has('unavailable')).toBe(false)
  })

  it('교과서 필드 구독이 없으면 문제집 묶음은 unavailable로 거절된다(골드는 그대로)', () => {
    expect(hasShopTextbookDropListener()).toBe(false)
    const goldBefore = useGameStore.getState().goldTotal
    const result = useGameStore.getState().purchaseShopItem('stationery', 'workbookBundle')
    expect(result).toMatchObject({ ok: false, reason: 'unavailable', itemId: 'workbookBundle' })
    expect(useGameStore.getState().goldTotal).toBe(goldBefore)
  })
})
