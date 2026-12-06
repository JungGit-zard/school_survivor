import React, { useEffect, useRef, useState } from 'react'
import './StageShop.css'
import { selectFlashSale, selectShopShutterDown, useGameStore } from '../store/useGameStore.js'
import { useT } from '../lib/i18n.js'
import { playerPos, screenBounds } from '../lib/refs.js'
import { getStageShopSeller } from '../lib/stageShops.js'
import { getClassicCartStall } from '../lib/classicCartStalls.js'
import { getPortalDirectionArrow } from '../lib/portalObjective.js'
import { SHOP_PROXIMITY_POLL_MS, SHOP_SHUTTER_NOTICE_MS, shopSellerName } from '../lib/stageShopUi.js'
import { uiBorders, uiPalette, uiShadows, uiType } from '../lib/uiStyle.js'

// 반짝 세일 배너 + 205초 셔터 한 줄(스8, 기획 §6-1·§10).
// - 세일 예고(2초)·창(15초) 동안 위 가운데에 「반짝 세일! ○○ 반값」 + 남은 초. 그 가게가 화면 밖이면 방향 화살표.
//   자리·모양은 스7 버스 배너와 같다(안전 영역 + 26px, 좌우 68px 비움, 터치를 막지 않음). 마일스톤 토스트가 뜨면 잠깐 숨는다.
// - 셔터: 205초에 「가게들이 셔터를 내렸어요」 한 줄을 2.6초 동안. 판을 셔터 뒤에서 시작했으면 띄우지 않는다.
// - 100ms마다 getState()로 읽고, 보이는 글자(초·화살표)가 바뀔 때만 다시 그린다.
const OFFSCREEN_MARGIN_UNITS = 0.4

function isOffScreen(position) {
  return position.x < screenBounds.minX + OFFSCREEN_MARGIN_UNITS
    || position.x > screenBounds.maxX - OFFSCREEN_MARGIN_UNITS
    || position.z < screenBounds.minZ + OFFSCREEN_MARGIN_UNITS
    || position.z > screenBounds.maxZ - OFFSCREEN_MARGIN_UNITS
}

export function readSaleBanner(state) {
  const sale = selectFlashSale(state)
  if (!sale) return null
  const seller = getStageShopSeller(state.currentStageId, sale.shopId)
  if (!seller) return null
  const arrow = isOffScreen(seller.position)
    ? getPortalDirectionArrow(seller.position.x - playerPos.x, seller.position.z - playerPos.z)
    : null
  return { saleKey: sale.saleKey, shopId: sale.shopId, nameKo: seller.nameKo, phase: sale.phase, sec: Math.max(1, Math.ceil(sale.secondsLeft)), arrow }
}

export default function StageShopNotices({ stageId, phase, gameKey, hidden = false, deferBanner = false }) {
  const t = useT()
  const [banner, setBanner] = useState(null)
  const [shutterShown, setShutterShown] = useState(false)
  const shutterPrevRef = useRef(null)
  const active = phase === 'playing' && !hidden

  useEffect(() => { shutterPrevRef.current = null; setShutterShown(false) }, [stageId, gameKey])

  useEffect(() => {
    if (!active) { setBanner(null); return undefined }
    let lastKey = null
    const update = () => {
      const state = useGameStore.getState()
      const next = readSaleBanner(state)
      const key = next ? `${next.saleKey}|${next.phase}|${next.sec}|${next.arrow ?? ''}` : ''
      if (key !== lastKey) { lastKey = key; setBanner(next) }
      const down = selectShopShutterDown(state)
      // 막 내려간 순간에만 알린다(이미 내려간 뒤에 처음 본 것은 알리지 않는다).
      if (down && shutterPrevRef.current === false) setShutterShown(true)
      shutterPrevRef.current = down
    }
    update()
    const timer = window.setInterval(update, SHOP_PROXIMITY_POLL_MS)
    return () => window.clearInterval(timer)
  }, [active, stageId, gameKey])

  useEffect(() => {
    if (!shutterShown) return undefined
    const timer = window.setTimeout(() => setShutterShown(false), SHOP_SHUTTER_NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [shutterShown])

  if (!active) return null
  if (shutterShown) {
    return (
      <div data-testid="stage-shop-shutter" className="stage-shop-banner" role="status" aria-live="polite" style={{ ...styles.banner, ...styles.shutter }}>
        <span aria-hidden="true">🔒</span>
        <span style={styles.text}>{t(getClassicCartStall(stageId) ? 'shop.cartCover' : 'shop.shutter')}</span>
      </div>
    )
  }
  if (!banner || deferBanner) return null
  const name = shopSellerName(banner.shopId, banner.nameKo)
  return (
    <div
      data-testid="stage-shop-sale-banner"
      data-phase={banner.phase}
      data-shop-id={banner.shopId}
      className="stage-shop-banner"
      role="status"
      aria-live="polite"
      style={styles.banner}
    >
      <span aria-hidden="true" style={styles.bell}>🔔</span>
      <span style={styles.col}>
        <span style={styles.text}>{t('shop.sale.banner', { name })}</span>
        <span data-testid="stage-shop-sale-count" style={styles.sub}>
          {t(banner.phase === 'active' ? 'shop.sale.endsIn' : 'shop.sale.startsIn', { sec: banner.sec })}
        </span>
      </span>
      {banner.arrow && <span data-testid="stage-shop-sale-arrow" aria-label={t('shop.sale.directionAria', { arrow: banner.arrow })} style={styles.arrow}>{banner.arrow}</span>}
    </div>
  )
}

const SAFE_TOP = 'max(14px, env(safe-area-inset-top, 0px))'

const styles = {
  // 스7 버스 배너와 같은 종이 + 굵은 테두리.
  banner: {
    position: 'absolute',
    top: `calc(${SAFE_TOP} + 26px)`,
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 12,
    boxSizing: 'border-box',
    maxWidth: 'calc(100% - 136px)',
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '5px 8px 5px 6px',
    border: uiBorders.strong,
    borderRadius: 8,
    background: '#ffd84a',
    color: uiPalette.ink,
    boxShadow: uiShadows.pressSmall,
    fontFamily: uiType.family,
    fontSize: 14,
    fontWeight: uiType.weightHeavy,
    lineHeight: 1.15,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    pointerEvents: 'none',
  },
  shutter: { background: '#d9dee5', padding: '6px 10px' },
  bell: { fontSize: 16, flex: '0 0 auto' },
  col: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1, minWidth: 0 },
  text: { maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' },
  sub: { fontSize: 12, fontWeight: uiType.weightStrong, fontVariantNumeric: 'tabular-nums' },
  arrow: {
    flex: '0 0 auto', display: 'grid', placeItems: 'center', width: 26, height: 26, borderRadius: '50%',
    background: uiPalette.ink, color: '#ffd84a', fontSize: 17, fontWeight: uiType.weightHeavy, lineHeight: 1,
  },
}
