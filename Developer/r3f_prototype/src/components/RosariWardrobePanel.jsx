// Rosari room wardrobe body + the outfit feature table ("의상 능력표").
// Everything shown here comes from outfitCatalog.js through outfitDisplay.js: names, unlock
// conditions and ability lines are never typed twice. Ownership comes from outfitUnlocks.js.
import { useEffect, useRef, useState } from 'react'
import { listOutfits } from '../lib/outfitCatalog.js'
import { getOwnedOutfitIds } from '../lib/outfitUnlocks.js'
import { getFirebaseProgressRuntimeSnapshot, isFirebaseProgressHydrated } from '../lib/firebaseProgress.js'
import { outfitAbilityLines, outfitEffectSummary, outfitName, outfitUnlockText } from '../lib/outfitDisplay.js'
import { useT } from '../lib/i18n.js'
import OutfitIcon from './OutfitIcon.jsx'
import ButtonCurrencyIcon from './ButtonCurrencyIcon.jsx'
import { getButtonBalance, getOutfitButtonPrice, isButtonShopOutfitId, purchaseOutfitWithButtons } from '../lib/buttonCurrency.js'
import PopupMascotTitle from './PopupMascotTitle.jsx'
import ProgressMissingNotice, { useProgressMissing } from './ProgressMissingNotice.jsx'

const PRO_COLOR = '#16703a'
const CON_COLOR = '#b3261e'

function isGuest() {
  return !isFirebaseProgressHydrated() && !getFirebaseProgressRuntimeSnapshot().uid
}

function LockIcon({ size = 14 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 16 16" style={{ flexShrink: 0, verticalAlign: '-2px' }}>
      <rect x="2.5" y="7" width="11" height="8" rx="2" fill="currentColor" />
      <path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

export function OutfitTableIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" style={{ flexShrink: 0 }}>
      <rect x="2" y="2" width="14" height="14" rx="2.5" fill="#fff7fb" stroke="currentColor" strokeWidth="2" />
      <path d="M2 7h14M2 11.5h14M7 2v14" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  )
}

// Keeps the number glued to the word before it ("taken -8%", "Stage 1"), so a narrow column never drops
// the value alone onto its own line. Text content is unchanged; only the wrap points move.
function AbilityText({ text }) {
  const lastSpace = text.lastIndexOf(' ')
  // Only a trailing number/value is glued; plain words ("처음부터 있어요") wrap normally.
  if (lastSpace <= 0 || !/\d/.test(text.slice(lastSpace + 1))) return text
  const glueFrom = text.lastIndexOf(' ', lastSpace - 1) + 1
  return <>{text.slice(0, glueFrom)}<span style={styles.nowrap}>{text.slice(glueFrom)}</span></>
}

export function OutfitAbilityList({ outfitId, compact = false }) {
  const t = useT()
  const lines = outfitAbilityLines(outfitId)
  const fontSize = compact ? 12 : 13
  if (lines.length === 0) {
    return <p data-outfit-ability="none" style={{ ...styles.abilityLine, fontSize, color: '#6d4f66' }}>{t('outfit.ability.none')}</p>
  }
  return (
    <ul style={styles.abilityList}>
      {lines.map((line) => (
        <li
          key={line.stat}
          data-outfit-ability={line.positive ? 'pro' : 'con'}
          style={{ ...styles.abilityLine, fontSize, color: line.positive ? PRO_COLOR : CON_COLOR }}
        >
          <span style={{ ...styles.abilityTag, borderColor: line.positive ? PRO_COLOR : CON_COLOR }}>{t(line.positive ? 'outfit.pro' : 'outfit.con')}</span>
          <AbilityText text={line.text} />
        </li>
      ))}
    </ul>
  )
}

// 단추 옷(OUTFIT_BUTTON_PRICES에 있는 옷) 사기: 사기 → 확인(인라인) → purchaseOutfitWithButtons. 진행 중에는 버튼을 잠근다.
// shop = { id, step: 'confirm'|'pending'|'message', message?, tone? } — 한 번에 한 옷만.
function useButtonShop(onBought) {
  const [shop, setShop] = useState(null)
  const pendingRef = useRef(false)
  const mountedRef = useRef(true)
  useEffect(() => () => { mountedRef.current = false }, [])

  const start = (id) => {
    if (pendingRef.current) return
    const price = getOutfitButtonPrice(id)
    if (isGuest()) return setShop({ id, step: 'message', tone: 'warn', message: { key: 'outfit.shop.guest' } })
    const have = getButtonBalance()
    if (have < price) return setShop({ id, step: 'message', tone: 'warn', message: { key: 'outfit.shop.insufficient', params: { have, price } } })
    setShop({ id, step: 'confirm' })
  }
  const cancel = () => { if (!pendingRef.current) setShop(null) }
  const confirm = async (id) => {
    if (pendingRef.current) return
    pendingRef.current = true
    const price = getOutfitButtonPrice(id)
    setShop({ id, step: 'pending' })
    let result
    try { result = await purchaseOutfitWithButtons(id) } catch { result = { ok: false, reason: 'error' } }
    pendingRef.current = false
    if (!mountedRef.current) return
    if (result?.ok || result?.reason === 'already-owned') {
      setShop({ id, step: 'message', tone: 'ok', message: { key: 'outfit.shop.bought' } })
      onBought(id)
    } else if (result?.reason === 'insufficient') {
      setShop({ id, step: 'message', tone: 'warn', message: { key: 'outfit.shop.insufficient', params: { have: result.buttonTotal ?? getButtonBalance(), price } } })
    } else {
      setShop({ id, step: 'message', tone: 'warn', message: { key: 'outfit.shop.error' } })
    }
  }
  return { shop, start, cancel, confirm }
}

function ButtonShopControls({ outfitId, shop, blocked, onStart, onCancel, onConfirm }) {
  const t = useT()
  const price = getOutfitButtonPrice(outfitId)
  const mine = shop?.id === outfitId ? shop : null
  const pending = mine?.step === 'pending'
  return (
    <div data-outfit-shop-controls={outfitId} style={styles.shopControls}>
      {mine?.step === 'confirm' || pending ? (
        <>
          <span data-outfit-shop-confirm style={styles.shopConfirmText}>{t('outfit.shop.confirm', { price })}</span>
          <div style={styles.shopConfirmRow}>
            <button type="button" data-outfit-buy-confirm={outfitId} data-ui-sfx="confirm" disabled={pending} aria-busy={pending} style={pending ? styles.shopBuyPending : styles.shopBuy} onClick={() => onConfirm(outfitId)}>
              {t(pending ? 'outfit.shop.pending' : 'outfit.shop.confirmYes')}
            </button>
            {!pending && <button type="button" data-outfit-buy-cancel={outfitId} style={styles.shopCancel} onClick={onCancel}>{t('outfit.shop.confirmNo')}</button>}
          </div>
        </>
      ) : (
        <button
          type="button"
          data-outfit-buy={outfitId}
          data-ui-sfx="open"
          disabled={blocked || Boolean(shop && shop.step === 'pending')}
          aria-label={t('outfit.shop.buyAria', { name: outfitName(outfitId), price })}
          style={blocked ? styles.shopBuyPending : styles.shopBuy}
          onClick={() => onStart(outfitId)}
        >
          <ButtonCurrencyIcon size={13} />{t('outfit.shop.buy')}
        </button>
      )}
      {mine?.step === 'message' && (
        <span role="status" data-outfit-shop-message={mine.tone} style={mine.tone === 'ok' ? styles.shopMessageOk : styles.shopMessageWarn}>
          {t(mine.message.key, mine.message.params)}
        </span>
      )}
    </div>
  )
}

// The room shows it in the wardrobe header, never in the scrolling list (Terry 2026-12-08 "내 단추 보유량
//보여야한다": the old 13px line read as decoration and scrolled away on PC). inline: inside the portrait
// sheet's header row (icon + number only); otherwise its own header line under the title (side panel).
export function ButtonBalance({ inline = false }) {
  const t = useT()
  const n = getButtonBalance()
  return (
    <div data-button-balance={n} aria-label={t('outfit.shop.balanceAria', { n })} style={inline ? styles.balanceInline : styles.balance}>
      <ButtonCurrencyIcon size={20} />
      {/* The narrow portrait header has no room for the word; the 단추 icon + number carry it there. */}
      {!inline && <span aria-hidden="true">{t('button.currency')}</span>}
      <strong aria-hidden="true" style={styles.balanceNum}>{n}</strong>
    </div>
  )
}

// Choosing an outfit is two steps (Terry 2026-11-29): tapping a card only selects it (the room previews it),
// then the 착용 button wears it (onSelect = wear + save). The worn card shows a 착용 중 badge.
// previewId/onPreview may be lifted to the room so its model can preview the selection; without them the
// panel keeps the selection itself.
const WORN_TOAST_MS = 1200
// dense: the portrait bottom sheet (2026-12-05 phone QA). The balance moves to the sheet header (the room
// renders it there) and the cards get shorter, so more rows fit above the pinned 착용 bar.
// onPurchased: told after a 단추 purchase, so a balance shown outside this body (the room header) re-reads.
// headerBalance: the host shows the balance in its own header, so the body leaves it out.
export default function RosariWardrobeBody({ currentOutfitId, onSelect, saveFailed, previewId: controlledPreviewId, onPreview, onPurchased, dense = false, headerBalance = false }) {
  const t = useT()
  const iconSize = dense ? 30 : 36
  const card = dense ? DENSE_CARD : null
  const owned = getOwnedOutfitIds()
  const outfits = listOutfits()
  const [ownPreviewId, setOwnPreviewId] = useState(null)
  const previewId = controlledPreviewId !== undefined ? controlledPreviewId : ownPreviewId
  const setPreviewId = onPreview ?? setOwnPreviewId
  const focusedId = previewId ?? currentOutfitId
  const focusedOwned = owned.has(focusedId)
  const focusedWorn = focusedId === currentOutfitId
  const { shop, start, cancel, confirm } = useButtonShop((id) => { setPreviewId(id); onPurchased?.(id) })
  const progressMissing = useProgressMissing()
  const [wornToast, setWornToast] = useState(null)
  useEffect(() => {
    if (!wornToast) return undefined
    const timer = setTimeout(() => setWornToast(null), WORN_TOAST_MS)
    return () => clearTimeout(timer)
  }, [wornToast])
  const wear = (id) => {
    if (!owned.has(id) || id === currentOutfitId) return
    onSelect(id)
    setPreviewId(null)
    setWornToast({ id, at: Date.now() })
  }

  return (
    <>
      {!dense && !headerBalance && <ButtonBalance />}
      <ProgressMissingNotice status={progressMissing} style={styles.note} />
      <div role="group" aria-label={t('outfit.wardrobe.listAria')} style={styles.outfitList}>
        {outfits.map((outfit) => {
          const isOwned = owned.has(outfit.id)
          const active = outfit.id === currentOutfitId
          if (!isOwned && isButtonShopOutfitId(outfit.id)) {
            const price = getOutfitButtonPrice(outfit.id)
            return (
              <div key={outfit.id} data-outfit-shop={outfit.id} style={styles.shopCard}>
                <button
                  type="button"
                  data-outfit-id={outfit.id}
                  data-outfit-locked="true"
                  aria-disabled="true"
                  aria-label={t('outfit.lockedAria', { name: outfitName(outfit.id), condition: outfitUnlockText(outfit.id) })}
                  style={{ ...(previewId === outfit.id ? styles.outfitButtonLockedFocused : styles.outfitButtonLocked), ...card }}
                  onClick={() => setPreviewId(outfit.id)}
                >
                  <OutfitIcon outfitId={outfit.id} size={iconSize} locked />
                  <span style={styles.lockedName}><LockIcon />{outfitName(outfit.id)}</span>
                  <span data-outfit-price={price} data-outfit-condition style={styles.priceChip}><ButtonCurrencyIcon size={12} />{outfitUnlockText(outfit.id)}</span>
                </button>
                <ButtonShopControls outfitId={outfit.id} shop={shop} blocked={!!progressMissing} onStart={start} onCancel={cancel} onConfirm={confirm} />
              </div>
            )
          }
          if (!isOwned) {
            return (
              <button
                key={outfit.id}
                type="button"
                data-outfit-id={outfit.id}
                data-outfit-locked="true"
                data-ui-sfx="denied"
                aria-disabled="true"
                aria-label={t('outfit.lockedAria', { name: outfitName(outfit.id), condition: outfitUnlockText(outfit.id) })}
                style={{ ...(previewId === outfit.id ? styles.outfitButtonLockedFocused : styles.outfitButtonLocked), ...card }}
                onClick={() => setPreviewId(outfit.id)}
              >
                <OutfitIcon outfitId={outfit.id} size={iconSize} locked />
                <span style={styles.lockedName}><LockIcon />{outfitName(outfit.id)}</span>
                <span data-outfit-condition style={styles.lockedCondition}>{outfitUnlockText(outfit.id)}</span>
              </button>
            )
          }
          return (
            // The condition sits over the card's bottom edge as a sibling (pointer-events none), so the
            // button's own text and accessible name stay just the outfit name; the condition is its description.
            <div key={outfit.id} style={styles.ownedCard}>
              <button
                type="button"
                data-outfit-id={outfit.id}
                data-outfit-selected={outfit.id === focusedId ? 'true' : 'false'}
                aria-pressed={outfit.id === focusedId}
                aria-describedby={`wardrobe-outfit-condition-${outfit.id}`}
                style={{ ...(outfit.id === focusedId ? styles.outfitButtonActive : styles.outfitButton), ...(dense ? DENSE_OWNED_CARD : null) }}
                onClick={() => setPreviewId(outfit.id === currentOutfitId ? null : outfit.id)}
              >
                <OutfitIcon outfitId={outfit.id} size={iconSize} />
                <span>{outfitName(outfit.id)}</span>
              </button>
              {active && <span data-outfit-worn-badge style={styles.wornBadge}>{t('outfit.worn')}</span>}
              <span id={`wardrobe-outfit-condition-${outfit.id}`} data-outfit-condition style={styles.ownedCondition}>{outfitUnlockText(outfit.id)}</span>
            </div>
          )
        })}
      </div>
      <div data-outfit-detail={focusedId} aria-live="polite" style={styles.detail}>
        <div style={styles.detailHeader}>
          <strong>{outfitName(focusedId)}</strong>
          <span style={focusedOwned ? styles.badgeOwned : styles.badgeLocked}>
            {!focusedOwned && <LockIcon size={11} />}{t(focusedOwned ? 'outfit.owned' : 'outfit.lockedBadge')}
          </span>
        </div>
        {!focusedOwned && <p style={styles.detailLocked}>{t('outfit.locked')} · {outfitUnlockText(focusedId)}</p>}
        <OutfitAbilityList outfitId={focusedId} />
      </div>
      <div data-outfit-wearing style={styles.currentOutfit}>
        {t('outfit.wearing', { name: outfitName(currentOutfitId) })}
        <span style={styles.currentEffect}>{outfitEffectSummary(currentOutfitId)}</span>
      </div>
      {isGuest() && <p style={styles.note}>{t('outfit.guestSaveHint')}</p>}
      {saveFailed && <p role="alert" style={{ ...styles.note, color: CON_COLOR }}>{t('outfit.saveFailed')}</p>}
      {/* Sticky action bar (2026-11-30 phone QA): the selected card's 착용 / 착용 중 / locked state stays pinned to the
          bottom of the scroll area, so on a short phone sheet it is never ~460px below the visible list. */}
      <div data-outfit-action-bar={focusedId} style={styles.actionBar}>
        <span style={styles.actionName}>{!focusedOwned && <LockIcon size={12} />}{outfitName(focusedId)}</span>
        {focusedOwned && !focusedWorn && (
          <button
            type="button"
            data-outfit-wear={focusedId}
            data-ui-sfx="confirm"
            aria-label={t('outfit.wearAria', { name: outfitName(focusedId) })}
            style={styles.wearButton}
            onClick={() => wear(focusedId)}
          >
            {t('outfit.wear')}
          </button>
        )}
        {focusedOwned && focusedWorn && (
          <p data-outfit-worn-label style={styles.wornLabel}>
            {t('outfit.worn')}
            {wornToast?.id === focusedId && <span role="status" data-outfit-worn-toast style={styles.wornToast}>{t('outfit.wornToast')}</span>}
          </p>
        )}
        {!focusedOwned && <span data-outfit-action-locked style={styles.actionLocked}>{outfitUnlockText(focusedId)}</span>}
      </div>
    </>
  )
}

// Compact stat card shown on screen to the right of Rosari while the wardrobe is open (Terry 2026-11-29).
// Same ability source as the wardrobe detail and the feature table (outfitAbilityLines); nothing typed twice.
export function OutfitStatSidePanel({ outfitId, worn, style, compact = false }) {
  const t = useT()
  return (
    <aside
      data-outfit-stat-side={outfitId}
      aria-label={t('outfit.statSide.aria', { name: outfitName(outfitId) })}
      style={{ ...styles.statSide, ...(compact ? styles.statSideCompact : null), ...style }}
    >
      <strong style={{ display: 'block', fontSize: compact ? 12 : 14, lineHeight: 1.2 }}>{outfitName(outfitId)}</strong>
      <span data-outfit-stat-side-state={worn ? 'worn' : 'preview'} style={worn ? styles.statSideWorn : styles.statSidePreview}>
        {t(worn ? 'outfit.worn' : 'outfit.statSide.preview')}
      </span>
      <OutfitAbilityList outfitId={outfitId} compact />
    </aside>
  )
}

// Wardrobe view mode angle bar: 앞 / 3/4 / 옆 / 뒤 presets plus the drag/arrow-key hint.
export const WARDROBE_VIEW_ANGLE_NAMES = ['front', 'threeQuarter', 'side', 'back']
// touch: touch devices get a drag-only hint (no ←/→ key mention).
export function WardrobeAngleControls({ active, onChoose, style, touch = false }) {
  const t = useT()
  return (
    <div data-wardrobe-angle-bar style={{ ...styles.angleBar, ...style }}>
      <div role="group" aria-label={t('outfit.wardrobe.angleAria')} style={styles.angleButtons}>
        {WARDROBE_VIEW_ANGLE_NAMES.map((name) => (
          <button
            key={name}
            type="button"
            data-view-angle={name}
            aria-pressed={active === name}
            style={active === name ? styles.angleButtonActive : styles.angleButton}
            onClick={() => onChoose(name)}
          >
            {t(`outfit.wardrobe.angle.${name}`)}
          </button>
        ))}
      </div>
      <p style={styles.angleHint}>{t(touch ? 'outfit.wardrobe.rotateHintTouch' : 'outfit.wardrobe.rotateHint')}</p>
    </div>
  )
}

// The feature-table device: an always-visible button in the wardrobe header.
export function OutfitTableButton({ buttonRef, onOpen }) {
  const t = useT()
  return (
    <button ref={buttonRef} type="button" data-outfit-table-open data-ui-sfx="open" style={styles.tableButton} onClick={onOpen}>
      <OutfitTableIcon />{t('outfit.table.open')}
    </button>
  )
}

// The feature table: every wardrobe outfit, its condition, owned/locked, upside, downside.
export function OutfitFeatureTable({ onClose }) {
  const t = useT()
  const owned = getOwnedOutfitIds()
  const outfits = listOutfits()
  const closeRef = useRef(null)
  useEffect(() => { closeRef.current?.focus() }, [])
  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-labelledby="outfit-feature-table-title"
      data-outfit-feature-table
      style={styles.tableOverlay}
      onKeyDown={(event) => { if (event.key !== 'Escape') event.stopPropagation() }}
    >
      <div style={styles.tablePanel}>
        <div style={styles.tableHeader}>
          <h2 id="outfit-feature-table-title" style={styles.tableTitle}><PopupMascotTitle popup="outfitTable">{t('outfit.table.title')}</PopupMascotTitle></h2>
          <button ref={closeRef} type="button" aria-label={t('outfit.table.closeAria')} style={styles.closeButton} onClick={onClose}>×</button>
        </div>
        <div style={styles.tableScroll}>
          <table style={styles.table}>
            <thead>
              <tr>
                <th scope="col" style={{ ...styles.th, width: '26%' }}>{t('outfit.table.colOutfit')}</th>
                <th scope="col" style={{ ...styles.th, width: '25%' }}>{t('outfit.table.colUnlock')}</th>
                <th scope="col" style={styles.th}>{t('outfit.table.colEffect')}</th>
              </tr>
            </thead>
            <tbody>
              {outfits.map((outfit) => {
                const isOwned = owned.has(outfit.id)
                return (
                  <tr key={outfit.id} data-outfit-row={outfit.id} data-outfit-owned={isOwned ? 'true' : 'false'}>
                    <th scope="row" style={styles.tdName}>
                      <span style={{ display: 'block' }}>{outfitName(outfit.id)}</span>
                      <span style={isOwned ? styles.badgeOwned : styles.badgeLocked}>
                        {!isOwned && <LockIcon size={11} />}{t(isOwned ? 'outfit.owned' : 'outfit.lockedBadge')}
                      </span>
                    </th>
                    <td style={styles.td}><AbilityText text={outfitUnlockText(outfit.id)} /></td>
                    <td style={styles.td}><OutfitAbilityList outfitId={outfit.id} compact /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}

const buttonBase = { minHeight: 44, padding: '6px 8px', borderRadius: 12, cursor: 'pointer', touchAction: 'manipulation', userSelect: 'none', boxSizing: 'border-box' }
// Outfit list card: picture on top, name, then how to get it.
const cardBase = { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', gap: 2, minHeight: 92, padding: '6px 4px', lineHeight: 1.2 }
// Portrait sheet cards: same content, less height (92 -> 74px; owned cards keep room for the condition line).
const DENSE_CARD = Object.freeze({ minHeight: 74, padding: '4px 4px', gap: 1 })
const DENSE_OWNED_CARD = Object.freeze({ ...DENSE_CARD, paddingBottom: 24 })
const badgeBase = { display: 'inline-flex', alignItems: 'center', gap: 3, marginTop: 2, padding: '1px 6px', borderRadius: 999, fontSize: 11, fontWeight: 900, lineHeight: 1.4, whiteSpace: 'nowrap' }

const styles = {
  nowrap: { whiteSpace: 'nowrap' },
  angleBar: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 3, pointerEvents: 'none' },
  angleButtons: { display: 'flex', flexWrap: 'wrap', gap: 4, pointerEvents: 'auto' },
  angleButton: { ...buttonBase, minWidth: 48, padding: '6px 10px', border: '2px solid #7c416e', background: 'rgba(255,247,251,0.94)', color: '#5f2d58', fontSize: 15, fontWeight: 900 },
  angleButtonActive: { ...buttonBase, minWidth: 48, padding: '6px 10px', border: '3px solid #7c416e', background: '#ffacd0', color: '#4e2449', fontSize: 15, fontWeight: 1000 },
  angleHint: { margin: 0, padding: '1px 8px', borderRadius: 999, background: 'rgba(255,247,230,0.88)', color: '#5f2d58', fontSize: 12, fontWeight: 800, lineHeight: 1.4 },
  currentOutfit: { marginTop: 8, padding: 8, border: '2px solid #8a4a73', borderRadius: 12, background: '#fff3fa', fontWeight: 1000, lineHeight: 1.3 },
  currentEffect: { display: 'block', marginTop: 2, fontSize: 12, fontWeight: 800, color: '#6d4f66' },
  outfitList: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))', gap: 6, marginTop: 4 },
  outfitButton: { ...buttonBase, ...cardBase, paddingBottom: 30, border: '2px solid #b991ab', background: '#fff7fb', color: '#5f2d58', fontWeight: 900 },
  outfitButtonActive: { ...buttonBase, ...cardBase, paddingBottom: 30, border: '3px solid #7c416e', background: '#ffacd0', color: '#4e2449', fontWeight: 1000 },
  outfitButtonLocked: { ...buttonBase, ...cardBase, border: '2px dashed #a99aa4', background: '#ece6ea', color: '#5e5560', fontWeight: 900, cursor: 'help' },
  outfitButtonLockedFocused: { ...buttonBase, ...cardBase, border: '2px solid #6f6570', background: '#e2dae0', color: '#4a424c', fontWeight: 900, cursor: 'help' },
  lockedName: { display: 'inline-flex', alignItems: 'center', gap: 4 },
  lockedCondition: { fontSize: 11, fontWeight: 800, lineHeight: 1.2, textAlign: 'center', wordBreak: 'keep-all', overflowWrap: 'anywhere' },
  ownedCard: { position: 'relative', display: 'grid' },
  wornBadge: { ...badgeBase, position: 'absolute', top: 2, right: 2, marginTop: 0, pointerEvents: 'none', background: '#7c416e', color: '#fff', fontSize: 10 },
  // Sticky footer of the wardrobe scroll area: name on the left, 착용 / 착용 중 / lock condition on the right.
  actionBar: { position: 'sticky', bottom: 0, zIndex: 2, display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, padding: '4px 2px 2px', borderTop: '2px solid #d6b3c8', background: '#fff7e6', boxShadow: '0 -6px 8px -6px rgba(85,45,75,0.25)' },
  actionName: { flex: '1 1 auto', minWidth: 0, display: 'inline-flex', alignItems: 'center', gap: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 14, fontWeight: 1000, color: '#4e2449' },
  actionLocked: { flex: '0 1 auto', maxWidth: '60%', minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: '2px 10px', boxSizing: 'border-box', borderRadius: 12, background: '#e5e0e3', color: '#4f4751', fontSize: 12, fontWeight: 900, lineHeight: 1.25, wordBreak: 'keep-all', overflowWrap: 'anywhere' },
  wearButton: { ...buttonBase, flex: '0 0 auto', minWidth: 120, minHeight: 44, border: '3px solid #7c416e', background: '#ffacd0', color: '#4e2449', fontSize: 18, fontWeight: 1000 },
  wornLabel: { flex: '0 0 auto', minWidth: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap', minHeight: 44, margin: 0, padding: '4px 8px', boxSizing: 'border-box', borderRadius: 12, background: '#d9f2df', color: '#14572d', fontSize: 16, fontWeight: 1000 },
  wornToast: { padding: '1px 8px', borderRadius: 999, background: '#fff', border: '2px solid #16703a', color: '#16703a', fontSize: 14, fontWeight: 1000 },
  statSide: { position: 'absolute', zIndex: 3, boxSizing: 'border-box', padding: 8, border: '2px solid #8a4a73', borderRadius: 12, background: 'rgba(255,250,240,0.94)', color: '#5f2d58', pointerEvents: 'none', overflowWrap: 'anywhere', wordBreak: 'keep-all', boxShadow: '0 4px 0 rgba(85,45,75,0.18)' },
  statSideCompact: { padding: 5, borderRadius: 10 },
  statSideWorn: { ...badgeBase, background: '#7c416e', color: '#fff' },
  statSidePreview: { ...badgeBase, background: '#fff3cd', color: '#6b4a00' },
  ownedCondition: { position: 'absolute', left: 6, right: 6, bottom: 6, pointerEvents: 'none', fontSize: 10, fontWeight: 700, lineHeight: 1.2, color: '#7a5a72', textAlign: 'center', wordBreak: 'keep-all', overflowWrap: 'anywhere' },
  detail: { marginTop: 8, padding: 8, border: '2px solid #d6b3c8', borderRadius: 12, background: '#fffaf0' },
  detailHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' },
  detailLocked: { margin: '4px 0 0', fontSize: 12, fontWeight: 800, color: '#5e5560' },
  abilityList: { margin: '4px 0 0', padding: 0, listStyle: 'none', display: 'grid', gap: 2 },
  abilityLine: { margin: 0, fontWeight: 900, lineHeight: 1.35 },
  abilityTag: { display: 'inline-block', marginRight: 4, padding: '0 4px', border: '1.5px solid', borderRadius: 6, fontSize: 10, lineHeight: 1.4, verticalAlign: '1px' },
  badgeOwned: { ...badgeBase, background: '#d9f2df', color: '#14572d' },
  badgeLocked: { ...badgeBase, background: '#e5e0e3', color: '#4f4751' },
  tableButton: { ...buttonBase, minWidth: 44, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4, padding: '6px 10px', border: '3px solid #7c416e', borderRadius: 999, background: '#fff3cd', color: '#4e2449', fontSize: 14, fontWeight: 1000, whiteSpace: 'nowrap' },
  note: { margin: '8px 0 0', fontSize: 12, lineHeight: 1.4, fontWeight: 800 },
  // A white chip with a dark rim + big number, so it reads as "my 단추" next to the 44px header buttons.
  balanceChip: { display: 'inline-flex', alignItems: 'center', gap: 3, flexShrink: 0, boxSizing: 'border-box', minHeight: 34, padding: '2px 8px 2px 5px', borderRadius: 999, background: '#fff', border: '2px solid #7c416e', color: '#4e2449', fontSize: 14, fontWeight: 1000, lineHeight: 1, whiteSpace: 'nowrap' },
  balanceNum: { minWidth: 14, color: '#5a1d31', fontSize: 18, fontWeight: 1000, lineHeight: 1, textAlign: 'center', fontVariantNumeric: 'tabular-nums' },
  shopCard: { display: 'flex', flexDirection: 'column', gap: 4 },
  priceChip: { display: 'inline-flex', alignItems: 'center', gap: 3, padding: '1px 6px', borderRadius: 999, background: '#fff', border: '1.5px solid #b9506a', color: '#5a1d31', fontSize: 12, fontWeight: 1000, lineHeight: 1.3, whiteSpace: 'nowrap' },
  shopControls: { display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 3 },
  shopBuy: { ...buttonBase, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4, flex: '1 1 auto', minWidth: 44, padding: '4px 8px', border: '2px solid #7c416e', background: '#ffacd0', color: '#4e2449', fontSize: 14, fontWeight: 1000, whiteSpace: 'nowrap' },
  shopBuyPending: { ...buttonBase, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '1 1 auto', minWidth: 44, padding: '4px 8px', border: '2px solid #a99aa4', background: '#ece6ea', color: '#5e5560', fontSize: 13, fontWeight: 900, cursor: 'progress', whiteSpace: 'nowrap' },
  shopCancel: { ...buttonBase, flex: '1 1 auto', minWidth: 44, padding: '4px 8px', border: '2px solid #b991ab', background: '#fff7fb', color: '#5f2d58', fontSize: 13, fontWeight: 900, whiteSpace: 'nowrap' },
  shopConfirmRow: { display: 'flex', flexWrap: 'wrap', gap: 4 },
  shopConfirmText: { fontSize: 12, fontWeight: 900, lineHeight: 1.25, textAlign: 'center', color: '#4e2449', wordBreak: 'keep-all' },
  shopMessageOk: { fontSize: 12, fontWeight: 900, lineHeight: 1.25, textAlign: 'center', color: PRO_COLOR, wordBreak: 'keep-all' },
  shopMessageWarn: { fontSize: 12, fontWeight: 900, lineHeight: 1.25, textAlign: 'center', color: CON_COLOR, wordBreak: 'keep-all' },
  tableOverlay: { position: 'absolute', inset: 0, zIndex: 10, display: 'flex', alignItems: 'stretch', justifyContent: 'center', padding: 'max(8px, env(safe-area-inset-top, 0px)) max(8px, env(safe-area-inset-right, 0px)) max(8px, env(safe-area-inset-bottom, 0px)) max(8px, env(safe-area-inset-left, 0px))', boxSizing: 'border-box', background: 'rgba(78,36,73,0.45)', touchAction: 'pan-y', userSelect: 'none' },
  tablePanel: { width: '100%', maxWidth: 520, display: 'flex', flexDirection: 'column', minHeight: 0, padding: 8, boxSizing: 'border-box', border: '3px solid #8a4a73', borderRadius: 18, background: '#fff7e6', color: '#5f2d58', boxShadow: '0 10px 0 rgba(85,45,75,0.22)' },
  tableHeader: { display: 'flex', flexShrink: 0, alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 },
  tableTitle: { margin: 0, fontSize: 20, lineHeight: 1.1, fontWeight: 1000 },
  closeButton: { minWidth: 44, minHeight: 44, flexShrink: 0, border: '3px solid #7c416e', borderRadius: 999, background: '#fff3cd', color: '#4e2449', fontSize: 24, fontWeight: 1000, cursor: 'pointer', touchAction: 'manipulation', userSelect: 'none' },
  tableScroll: { minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', touchAction: 'pan-y' },
  table: { width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: 12, overflowWrap: 'anywhere', wordBreak: 'keep-all' },
  th: { position: 'sticky', top: 0, padding: '4px', background: '#f6dbe8', textAlign: 'left', fontSize: 12, fontWeight: 1000, borderBottom: '2px solid #8a4a73' },
  tdName: { padding: '6px 4px', textAlign: 'left', verticalAlign: 'top', fontSize: 13, fontWeight: 1000, borderBottom: '1px solid #e2c4d5' },
  td: { padding: '6px 4px', verticalAlign: 'top', fontWeight: 800, borderBottom: '1px solid #e2c4d5' },
}
// Inline: a chip in the portrait sheet's header row. Block: its own right-aligned header line (side panel).
styles.balanceInline = styles.balanceChip
styles.balance = { ...styles.balanceChip, display: 'flex', width: 'fit-content', marginLeft: 'auto' }
