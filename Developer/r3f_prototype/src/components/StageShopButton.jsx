import React, { useCallback, useEffect, useRef, useState } from 'react'
import './StageShop.css'
import { selectShopInRange, useGameStore } from '../store/useGameStore.js'
import { cueShopButtonAppear, cueShopOpenResult } from '../lib/stageShopSfx.js'
import { useT } from '../lib/i18n.js'
import { getStageShopSeller } from '../lib/stageShops.js'
import { SHOP_PROXIMITY_POLL_MS, createShopButtonTracker, shopSellerName } from '../lib/stageShopUi.js'

// 「가게 열기」 버튼(스8, 기획 §5-5 1~2·§10). 판매처 카운터 반경 안에 0.3초 머물면 뜨고, 눌러야만 카드가 열린다.
// - 100ms마다 getState()로 selectShopInRange를 읽는다(자판기 프롬프트와 같은 주기). 띄울 가게가 바뀔 때만 다시 그린다.
// - 화난 주인·셔터·닫힌 가게(canOpen false)면 숨긴다. 반경 밖이면 짧은 여유(경계 흔들림) 뒤 숨긴다.
// - 자리: 오른쪽, 일시정지 버튼 바로 위. 조이스틱은 캔버스 어디서나 뜨지만 이 버튼에서 시작한 터치는 조이스틱이 무시한다.
export default function StageShopButton({ stageId, phase, gameKey, hidden = false }) {
  const t = useT()
  const trackerRef = useRef(null)
  if (!trackerRef.current) trackerRef.current = createShopButtonTracker()
  const [shopId, setShopId] = useState(null)
  const active = phase === 'playing' && !hidden
  // 버튼이 새로 나타날 때만 '뽀롱'(카드를 닫고 같은 자리에서 다시 보일 때는 울리지 않는다).
  const cuedShopRef = useRef(null)
  useEffect(() => {
    if (!shopId) { cuedShopRef.current = null; return }
    if (cuedShopRef.current === shopId) return
    cuedShopRef.current = shopId
    cueShopButtonAppear()
  }, [shopId])

  useEffect(() => {
    trackerRef.current.forget()
    setShopId(null)
  }, [stageId, gameKey])

  useEffect(() => {
    if (!active) return undefined
    const update = () => {
      const state = useGameStore.getState()
      const alive = Number.isFinite(state.player?.hp) && state.player.hp > 0
      const hit = alive && state.phase === 'playing' ? selectShopInRange(state) : null
      setShopId(trackerRef.current.step(Date.now(), hit))
    }
    update()
    const timer = window.setInterval(update, SHOP_PROXIMITY_POLL_MS)
    return () => window.clearInterval(timer)
  }, [active, stageId, gameKey])

  const onOpen = useCallback((event) => {
    event.preventDefault()
    event.stopPropagation()
    if (!shopId) return
    const result = useGameStore.getState().openShop(shopId)
    // 카드 열기 '드르륵' 또는 거절 '뿌-응'(lib/stageShopSfx.js — 스토어 동작은 소리를 내지 않는다).
    cueShopOpenResult(result)
    if (result?.ok) return
    // 반경 경계에서 막 벗어났거나(여유 시간) 그 사이 주인이 화났다 — 버튼을 숨기고 처음부터 머물게 한다.
    trackerRef.current.forget()
    setShopId(null)
  }, [shopId])

  if (!active || !shopId) return null
  const seller = getStageShopSeller(stageId, shopId)
  const name = shopSellerName(shopId, seller?.nameKo)

  return (
    <button
      type="button"
      key={shopId}
      data-testid="stage-shop-open"
      data-shop-id={shopId}
      // 열림·거절음은 onOpen이 낸다(위임 리스너의 기본 '탭' 소리와 겹치지 않게).
      data-ui-sfx="none"
      className="stage-shop-open"
      aria-label={t('shop.openAria', { name })}
      style={styles.button}
      onPointerDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
      onClick={onOpen}
    >
      <span aria-hidden="true" style={styles.icon}>🏪</span>
      <span style={styles.textCol}>
        <span style={styles.label}>{t('shop.open')}</span>
        <span style={styles.name}>{name}</span>
      </span>
    </button>
  )
}

const styles = {
  button: {
    position: 'absolute',
    right: 'var(--stage-shop-button-right, max(14px, env(safe-area-inset-right, 0px)))',
    bottom: 'var(--stage-shop-button-bottom, calc(158px + env(safe-area-inset-bottom, 0px)))',
    zIndex: 22,
    pointerEvents: 'auto',
    touchAction: 'manipulation',
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    minWidth: 60,
    minHeight: 60,
    maxWidth: 'min(156px, calc(100% - 28px))',
    padding: '6px 12px 6px 8px',
    border: '2px solid #20705a',
    borderRadius: 16,
    color: '#102018',
    background: 'linear-gradient(180deg, #7bf0b0, #4dffbd)',
    boxShadow: '0 5px 0 #20705a, 0 8px 18px rgba(0,0,0,0.32)',
    cursor: 'pointer',
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    textAlign: 'left',
  },
  icon: { fontSize: 24, lineHeight: 1, flex: '0 0 auto' },
  textCol: { display: 'flex', flexDirection: 'column', minWidth: 0, gap: 1 },
  label: { fontSize: 15, fontWeight: 950, lineHeight: 1.1, whiteSpace: 'nowrap' },
  name: { fontSize: 11, fontWeight: 800, lineHeight: 1.15, color: '#174a36', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
}
