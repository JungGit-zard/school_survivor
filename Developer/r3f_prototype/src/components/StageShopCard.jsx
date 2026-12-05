import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import './StageShop.css'
import PopupMascotTitle from './PopupMascotTitle.jsx'
import { selectShopItems, useGameStore } from '../store/useGameStore.js'
import { emitUiSfx } from '../lib/uiSfx.js'
import { cueShopPurchaseResult, cueShopRefuse } from '../lib/stageShopSfx.js'
import { useLocale, useT } from '../lib/i18n.js'
import { getStageShopSeller } from '../lib/stageShops.js'
import {
  SHOP_CARD_UI_GUARD_MS,
  SHOP_FEEDBACK_MS,
  SILENT_SHOP_REASONS,
  formatShopEffect,
  getShopItemIcon,
  recordShopRunSpend,
  shopItemName,
  shopReasonShort,
  shopReasonText,
  shopSellerName,
} from '../lib/stageShopUi.js'

// 상점 카드(스8, 기획 §5-5 2~6·§10). 「가게 열기」를 누르면 스토어가 게임을 멈추고(pauseSource 'shop') 이 카드가 뜬다.
// - 판매처 이름, 가진 골드, 품목마다 아이콘·효과 한 줄·값(세일이면 정가에 줄 긋고 세일 값)·남은 수·「사기」.
// - 살 수 없는 품목은 회색 + 까닭을 쉬운 말로. 게스트는 「로그인하면 살 수 있어요」.
// - 열리고 300ms 안의 누름(사기·닫기·바깥)은 조용히 무시한다 — 조이스틱에서 이어진 손가락이 잘못 사는 것 방지.
// - 「사기」 한 번 = 한 번 구매(확인 없음, 자판기와 같음). 카드는 열린 채로 남는다. 닫기·바깥 누르기·ESC/P로 닫는다(ESC/P는 HUD가 닫는다).
// - 카드 동안 게임은 멈춰 있으므로 구독하는 값(골드·구매 기록·HP)은 사는 순간에만 바뀐다 — 프레임마다 다시 그리지 않는다.
export default function StageShopCard() {
  const t = useT()
  const locale = useLocale()
  const phase = useGameStore((s) => s.phase)
  const pauseSource = useGameStore((s) => s.pauseSource)
  const openShopId = useGameStore((s) => s.openShopId)
  const currentStageId = useGameStore((s) => s.currentStageId)
  const gameKey = useGameStore((s) => s.gameKey)
  const goldTotal = useGameStore((s) => s.goldTotal)
  const shopPurchases = useGameStore((s) => s.shopPurchases)
  const hp = useGameStore((s) => s.player?.hp)
  const maxHp = useGameStore((s) => s.player?.maxHp)
  const isOpen = phase === 'paused' && pauseSource === 'shop' && !!openShopId
  const shopId = isOpen ? openShopId : null

  const openedAtRef = useRef(0)
  const [feedback, setFeedback] = useState(null)
  // 열린 순간을 그리기 직후(레이아웃 단계)에 적어 둔다 — 첫 누름보다 반드시 먼저.
  useLayoutEffect(() => {
    if (!shopId) return
    openedAtRef.current = Date.now()
    setFeedback(null)
  }, [shopId])

  useEffect(() => {
    if (!feedback) return undefined
    const timer = window.setTimeout(() => setFeedback(null), SHOP_FEEDBACK_MS)
    return () => window.clearTimeout(timer)
  }, [feedback])

  // 카드가 열려 있는 동안 품목 줄은 골드·구매 기록·HP가 바뀔 때만 다시 계산한다.
  const items = useMemo(
    () => (shopId ? selectShopItems(useGameStore.getState(), shopId) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shopId, goldTotal, shopPurchases, hp, maxHp, currentStageId, locale],
  )

  const guarded = () => Date.now() - openedAtRef.current < SHOP_CARD_UI_GUARD_MS

  const onClose = useCallback((event) => {
    event.preventDefault()
    event.stopPropagation()
    if (guarded()) return
    emitUiSfx('close')
    useGameStore.getState().closeShop()
  }, [])

  const onBuy = useCallback((event, item) => {
    event.preventDefault()
    event.stopPropagation()
    if (!shopId || guarded()) return
    if (!item.canBuy) {
      cueShopRefuse()
      setFeedback({ type: 'blocked', itemId: item.itemId, message: shopReasonText(item.reason) })
      return
    }
    const result = useGameStore.getState().purchaseShopItem(shopId, item.itemId, { stageId: currentStageId, gameKey })
    // 사기 성공(동전 + 먹는 것·물약이면 '꿀꺽-위이잉') 또는 거절. 두 번 누름·카드 직후는 무음.
    cueShopPurchaseResult(result)
    if (result?.ok) {
      recordShopRunSpend(gameKey, result.goldSpent)
      setFeedback({ type: 'success', itemId: item.itemId, message: t('shop.bought', { name: shopItemName(item.itemId, item.nameKo) }) })
      return
    }
    if (SILENT_SHOP_REASONS.has(result?.reason)) return
    setFeedback({ type: 'blocked', itemId: item.itemId, message: shopReasonText(result?.reason) })
  }, [currentStageId, gameKey, shopId, t])

  if (!shopId) return null
  const seller = getStageShopSeller(currentStageId, shopId)
  const sellerName = shopSellerName(shopId, seller?.nameKo)
  const loginBlocked = items.length > 0 && items.every((item) => item.reason === 'login-required')
  const stopTouch = (event) => event.stopPropagation()

  return (
    <>
      <div
        data-testid="stage-shop-backdrop"
        aria-hidden="true"
        // 닫기음은 onClose가 낸다(300ms 안의 누름은 무음으로 무시).
        data-ui-sfx="none"
        style={styles.backdrop}
        onPointerDown={stopTouch}
        onPointerMove={stopTouch}
        onTouchStart={stopTouch}
        onClick={onClose}
      />
      <div className="stage-shop-card-root" style={styles.root} onPointerDown={stopTouch} onPointerMove={stopTouch} onTouchStart={stopTouch}>
        <section
          data-testid="stage-shop-card"
          data-shop-id={shopId}
          role="dialog"
          aria-modal="true"
          aria-label={t('shop.cardAria', { name: sellerName })}
          style={styles.card}
        >
          <header style={styles.header}>
            <span aria-hidden="true" style={styles.headerIcon}>🏪</span>
            <div style={styles.headerText}>
              <div data-testid="stage-shop-name" style={styles.title}><PopupMascotTitle popup="stageShop">{sellerName}</PopupMascotTitle></div>
              <div data-testid="stage-shop-gold" style={styles.gold}>
                <span aria-hidden="true" style={styles.coin} />
                {t('shop.gold', { gold: Number.isFinite(goldTotal) ? goldTotal : 0 })}
              </div>
            </div>
            <button type="button" data-testid="stage-shop-x" data-ui-sfx="none" aria-label={t('shop.closeAria')} style={styles.xButton} onClick={onClose}>✕</button>
          </header>
          {loginBlocked && <div data-testid="stage-shop-login" role="note" style={styles.loginNote}>{shopReasonText('login-required')}</div>}
          <ul style={styles.grid}>
            {items.map((item) => {
              const icon = getShopItemIcon(item.itemId)
              const name = shopItemName(item.itemId, item.nameKo)
              const itemFeedback = feedback?.itemId === item.itemId ? feedback : null
              return (
                <li key={item.itemId} data-testid={`stage-shop-item-${item.itemId}`} data-can-buy={item.canBuy ? 'true' : 'false'} style={{ ...styles.tile, ...(item.canBuy ? null : styles.tileDisabled) }}>
                  <div style={styles.tileTop}>
                    <span aria-hidden="true" style={{ ...styles.itemIcon, background: icon.bg }}>{icon.glyph}</span>
                    <span style={styles.itemName}>{name}</span>
                  </div>
                  <div data-testid={`stage-shop-effect-${item.itemId}`} style={styles.effect}>{formatShopEffect(item.effect)}</div>
                  <div style={styles.priceRow}>
                    <span data-testid={`stage-shop-price-${item.itemId}`} style={styles.price}>
                      <span aria-hidden="true" style={styles.coinSmall} />
                      {item.onSale && <s data-testid={`stage-shop-list-price-${item.itemId}`} style={styles.listPrice}>{item.listPrice}</s>}
                      <span style={item.onSale ? styles.salePrice : null}>{item.price}</span>
                      {item.onSale && <span style={styles.saleTag}>{t('shop.saleTag')}</span>}
                    </span>
                    <span data-testid={`stage-shop-left-${item.itemId}`} style={styles.left}>{t('shop.remaining', { left: item.remaining, limit: item.limit })}</span>
                  </div>
                  <div
                    data-testid={`stage-shop-reason-${item.itemId}`}
                    role={itemFeedback ? 'status' : undefined}
                    aria-live="polite"
                    style={{ ...styles.reason, ...(itemFeedback?.type === 'success' ? styles.reasonOk : null) }}
                  >
                    {itemFeedback ? itemFeedback.message : item.canBuy ? '' : shopReasonText(item.reason)}
                  </div>
                  <button
                    type="button"
                    className="stage-shop-buy"
                    data-testid={`stage-shop-buy-${item.itemId}`}
                    // 구매·거절음은 onBuy가 낸다.
                    data-ui-sfx="none"
                    aria-disabled={item.canBuy ? undefined : 'true'}
                    aria-label={`${name} · ${item.canBuy ? t('shop.buyItem') : shopReasonShort(item.reason)}`}
                    style={{ ...styles.buy, ...(item.canBuy ? styles.buyEnabled : styles.buyDisabled) }}
                    onClick={(event) => onBuy(event, item)}
                  >
                    {item.canBuy ? t('shop.buyItem') : shopReasonShort(item.reason)}
                  </button>
                </li>
              )
            })}
          </ul>
          <button type="button" data-testid="stage-shop-close" data-ui-sfx="none" style={styles.close} onClick={onClose}>{t('shop.close')}</button>
        </section>
      </div>
    </>
  )
}

const FONT = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
const coinBase = {
  display: 'inline-block',
  borderRadius: '50%',
  background: 'radial-gradient(circle at 35% 35%, #fff5b0 0%, #ffd23c 55%, #aa7000 100%)',
  border: '1px solid rgba(5,2,9,0.6)',
  flex: '0 0 auto',
}

const styles = {
  // 자판기 카드와 같은 층(바깥 23, 카드 24).
  backdrop: {
    position: 'absolute',
    inset: 0,
    zIndex: 23,
    pointerEvents: 'auto',
    touchAction: 'none',
    background: 'rgba(8, 12, 20, 0.36)',
  },
  root: {
    position: 'absolute',
    inset: 0,
    zIndex: 24,
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
    padding: 'max(12px, env(safe-area-inset-top, 0px)) max(12px, env(safe-area-inset-right, 0px)) calc(var(--stage-shop-card-pad-bottom, 20px) + env(safe-area-inset-bottom, 0px)) max(12px, env(safe-area-inset-left, 0px))',
    pointerEvents: 'none',
    fontFamily: FONT,
  },
  card: {
    pointerEvents: 'auto',
    touchAction: 'pan-y',
    overscrollBehavior: 'contain',
    width: '100%',
    maxWidth: 380,
    maxHeight: '100%',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--stage-shop-card-gap, 8px)',
    padding: '10px 12px 12px',
    borderRadius: 16,
    border: '2px solid rgba(156, 200, 216, 0.92)',
    background: 'linear-gradient(180deg, rgba(17,24,39,0.96), rgba(31,41,55,0.95))',
    boxShadow: '0 10px 28px rgba(0,0,0,0.36)',
    color: '#f8fafc',
  },
  header: { display: 'flex', alignItems: 'center', gap: 10 },
  headerIcon: {
    display: 'grid', placeItems: 'center', width: 38, height: 38, borderRadius: 12,
    background: '#c6f4ff', color: '#111827', fontSize: 22, flex: '0 0 auto',
  },
  headerText: { flex: 1, minWidth: 0 },
  title: { fontSize: 16, fontWeight: 900, lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  gold: { marginTop: 2, display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 800, color: '#ffe08a', whiteSpace: 'nowrap' },
  coin: { ...coinBase, width: 12, height: 12 },
  coinSmall: { ...coinBase, width: 11, height: 11, marginRight: 3 },
  xButton: {
    flex: '0 0 auto', width: 44, height: 44, borderRadius: 12,
    border: '2px solid rgba(156, 200, 216, 0.6)', background: 'transparent', color: '#f8fafc',
    fontSize: 18, fontWeight: 900, cursor: 'pointer',
  },
  loginNote: {
    padding: '6px 10px', borderRadius: 10, background: 'rgba(255, 224, 138, 0.14)',
    border: '1px solid rgba(255, 224, 138, 0.5)', color: '#ffe08a', fontSize: 13, fontWeight: 800, textAlign: 'center',
  },
  // 폭이 넓으면 2열(약국 6품목 = 2 × 3), 가로 화면의 좁은 틀(~200px)에서는 1열.
  grid: {
    listStyle: 'none', margin: 0, padding: 0,
    display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(138px, 1fr))', gap: 10,
  },
  tile: {
    display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0,
    padding: 8, borderRadius: 12,
    background: 'rgba(255, 255, 255, 0.07)', border: '1px solid rgba(156, 200, 216, 0.35)',
  },
  tileDisabled: { background: 'rgba(255, 255, 255, 0.03)' },
  tileTop: { display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 },
  itemIcon: {
    display: 'grid', placeItems: 'center', width: 32, height: 32, borderRadius: 10, flex: '0 0 auto',
    fontSize: 18, lineHeight: 1, border: '1.5px solid rgba(5,2,9,0.55)',
  },
  itemName: { fontSize: 14, fontWeight: 900, lineHeight: 1.2, wordBreak: 'keep-all', overflowWrap: 'anywhere' },
  effect: { fontSize: 12, fontWeight: 700, lineHeight: 1.3, color: '#c6f4ff' },
  priceRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' },
  price: { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 15, fontWeight: 900, color: '#ffe08a', fontVariantNumeric: 'tabular-nums' },
  listPrice: { fontSize: 12, fontWeight: 700, color: '#9ca3af' },
  salePrice: { color: '#ff8a8a' },
  saleTag: { padding: '1px 5px', borderRadius: 6, background: '#e03040', color: '#fff', fontSize: 10, fontWeight: 900, lineHeight: 1.3 },
  left: { fontSize: 11, fontWeight: 800, color: '#cbd5e1', whiteSpace: 'nowrap' },
  reason: { minHeight: 15, fontSize: 11.5, fontWeight: 800, lineHeight: 1.3, color: '#fecaca' },
  reasonOk: { color: '#bbf7d0' },
  // 사기: 높이 48(자판기 46보다 크게, 기획 §10). 타일 사이 10px 간격 + 타일 안쪽 여백으로 옆 버튼과 18px 이상 떨어진다.
  buy: {
    marginTop: 'auto', minHeight: 48, minWidth: 44, width: '100%',
    border: 0, borderRadius: 14, padding: '0 10px',
    fontSize: 15, fontWeight: 950, letterSpacing: '-0.01em', fontFamily: FONT,
    touchAction: 'manipulation',
  },
  buyEnabled: { color: '#102018', background: 'linear-gradient(180deg, #7bf0b0, #4dffbd)', boxShadow: '0 5px 0 #20705a', cursor: 'pointer' },
  buyDisabled: { color: '#e5e7eb', background: '#64748b', boxShadow: 'none', cursor: 'not-allowed', fontSize: 13 },
  close: {
    minHeight: 46, minWidth: 44, width: '100%', flex: '0 0 auto',
    borderRadius: 14, padding: '0 16px', fontSize: 15, fontWeight: 950, fontFamily: FONT,
    color: '#f8fafc', background: 'transparent', border: '2px solid rgba(156, 200, 216, 0.6)', cursor: 'pointer',
  },
}
