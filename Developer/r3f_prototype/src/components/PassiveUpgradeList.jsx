// 패시브 강화 카드 리스트. 코인상점(CoinShop)과 로비 능력치 모달(Lobby)이 공유한다.
// 강화 로직 단일 소스: useGameStore.purchasePassive. 종류 수·maxLevel·가격은 passiveCatalog가 정한다(UI는 가정하지 않음).
import { useGameStore } from '../store/useGameStore.js'
import { emitUiSfx } from '../lib/uiSfx.js'
import { PASSIVE_CATALOG, getMvpPassiveIds, getPriceFor, formatEffectLabel } from '../lib/passiveCatalog.js'
import { getLevel } from '../lib/passiveUpgrades.js'
import { schoolButton, uiBorders, uiPalette, uiShadows, uiType } from '../lib/uiStyle.js'
import { passiveLabel, t as translate, useT } from '../lib/i18n.js'
import iconMagnet from '../assets/passive_icon/passive_magnet.webp'
import iconMoveSpeed from '../assets/passive_icon/passive_moveSpeed.webp'
import iconMight from '../assets/passive_icon/passive_might.webp'
import iconMaxHp from '../assets/passive_icon/passive_maxHp.webp'
import iconGrowth from '../assets/passive_icon/passive_growth.webp'

const PASSIVE_ICON_SRCS = {
  magnet: iconMagnet,
  moveSpeed: iconMoveSpeed,
  might: iconMight,
  maxHp: iconMaxHp,
  growth: iconGrowth,
}

// 전용 아이콘이 아직 없는 패시브는 이모지 스탬프로 대체한다(무기 탭 ⚔️ 폴백과 같은 패턴).
const PASSIVE_ICON_FALLBACK = {
  armor: '🛡️',
  cooldown: '⏱️',
  greed: '🐷',
}

// signInRequired: 게스트는 store.purchasePassive가 진행도 미로드(progressUnavailable)로 언제나 거절한다.
// 2026-12-22 UI 디버깅: 그런데도 「구매」가 파랗게 눌려서 아무 일 없이 거절음만 났다 → 게스트에게는 「로그인 필요」로 잠가 보인다.
export default function PassiveUpgradeList({ style, signInRequired = false, progressMissing = false }) {
  useT()
  const goldTotal = useGameStore((s) => s.goldTotal)
  const passiveVersion = useGameStore((s) => s.passiveVersion)
  const purchasePassive = useGameStore((s) => s.purchasePassive)

  // passiveVersion 구독으로 구매 후 재렌더가 보장된다.
  void passiveVersion

  const ids = getMvpPassiveIds()

  return (
    <div style={{ ...styles.list, ...style }}>
      {ids.map((id, index) => {
        const entry = PASSIVE_CATALOG[id]
        const currentLevel = getLevel(id)
        const isMax = currentLevel >= entry.maxLevel
        const nextLevel = currentLevel + 1
        const price = isMax ? null : getPriceFor(id, nextLevel)
        const canAfford = !isMax && goldTotal >= price
        return (
          <PassiveCard
            key={id}
            index={index}
            entry={entry}
            currentLevel={currentLevel}
            isMax={isMax}
            price={price}
            canAfford={canAfford}
            signInRequired={signInRequired}
            progressMissing={progressMissing}
            onBuy={() => emitUiSfx(purchasePassive(id)?.ok ? 'purchase' : 'denied')}
          />
        )
      })}
    </div>
  )
}

function PassiveCard({ index, entry, currentLevel, isMax, price, canAfford, signInRequired = false, progressMissing = false, onBuy }) {
  const levelText = `Lv.${currentLevel} / ${entry.maxLevel}`
  const progressPct = Math.min(100, Math.round((currentLevel / Math.max(1, entry.maxLevel)) * 100))
  const effectText = formatEffectLabel(entry.id, currentLevel)
  const label = passiveLabel(entry.id, entry.label)
  const cardStateStyle = isMax ? styles.cardMax : canAfford ? styles.cardReady : styles.cardLocked

  let buttonLabel = translate('shop.buy')
  let buttonStyle = styles.buyButton
  let disabled = false
  if (isMax) {
    buttonLabel = translate('common.max')
    buttonStyle = styles.maxButton
    disabled = true
  } else if (signInRequired || progressMissing) {
    buttonLabel = translate(signInRequired ? 'shop.short.loginRequired' : 'shop.short.blocked')
    buttonStyle = styles.insufficientButton
    disabled = true
  } else if (!canAfford) {
    buttonLabel = translate('common.notEnoughCoins')
    buttonStyle = styles.insufficientButton
    disabled = true
  }

  return (
    <div className="shop-card" style={{ ...styles.card, ...cardStateStyle }}>
      <div className="shop-card-icon" style={styles.cardStamp}>
        <PassiveIcon id={entry.id} label={translate('shop.iconAria', { name: label })} />
      </div>
      <div style={styles.cardMain}>
        <div style={styles.cardMeta}>
          <span style={styles.cardNumber}>{translate('shop.applyNumber', { number: String(index + 1).padStart(2, '0') })}</span>
          <span style={styles.cardLevel}>{levelText}</span>
        </div>
        <div style={styles.cardLine1}>
          <span style={styles.cardLabel}>{label}</span>
        </div>
        <div style={styles.cardLine2}>{effectText}</div>
        <div style={styles.progressRow} aria-label={translate('shop.progressAria', { name: label, current: currentLevel, max: entry.maxLevel })}>
          <span style={styles.progressLabel}>{translate('shop.progress')}</span>
          <span style={styles.progressTrack}>
            <span style={styles.progressFill(progressPct, isMax)} />
          </span>
        </div>
      </div>
      <div className="shop-card-price" style={styles.cardPriceCol}>
        <div style={styles.cardPrice(isMax)}>{isMax ? translate('common.done') : translate('common.coinPrice', { price })}</div>
        {/* 구매 결과음은 onBuy가 낸다(성공 반짝·실패 트롬본). 코인 부족은 비활성이어도 거절음, MAX는 무음. */}
        <button type="button" data-ui-sfx={isMax ? undefined : canAfford ? 'none' : 'denied'} style={buttonStyle} onClick={onBuy} disabled={disabled}>
          {buttonLabel}
        </button>
      </div>
    </div>
  )
}

function PassiveIcon({ id, label }) {
  const src = PASSIVE_ICON_SRCS[id]
  if (!src) {
    return <span role="img" aria-label={label} style={styles.passiveIconFallback}>{PASSIVE_ICON_FALLBACK[id] ?? '★'}</span>
  }
  return (
    <img
      src={src}
      alt={label}
      style={styles.passiveIcon}
    />
  )
}

const styles = {
  list: {
    width: '100%',
    flex: 1,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 7,
    padding: '1px 2px 4px',
    overflowY: 'auto',
    scrollbarWidth: 'thin',
    boxSizing: 'border-box',
  },
  card: {
    position: 'relative',
    display: 'grid',
    gridTemplateColumns: '42px minmax(0, 1fr) 88px',
    alignItems: 'center',
    gap: 8,
    minHeight: 82,
    flexShrink: 0,
    padding: '8px 9px',
    border: uiBorders.strong,
    borderRadius: 8,
    color: uiPalette.ink,
    boxShadow: uiShadows.pressSmall,
    boxSizing: 'border-box',
  },
  cardReady: {
    background: uiPalette.paperLight,
  },
  cardLocked: {
    background: '#e2dac8',
    opacity: 0.9,
  },
  cardMax: {
    background: '#dff4e7',
  },
  cardStamp: {
    width: 39,
    height: 39,
    display: 'grid',
    placeItems: 'center',
    border: uiBorders.strong,
    borderRadius: 999,
    background: uiPalette.cta,
    color: uiPalette.ink,
    boxShadow: uiShadows.pressSmall,
    transform: 'rotate(-5deg)',
  },
  passiveIcon: {
    width: 31,
    height: 31,
    display: 'block',
    overflow: 'visible',
  },
  passiveIconFallback: {
    fontSize: 21,
    lineHeight: 1,
  },
  cardMain: {
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 3,
  },
  cardMeta: {
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    minWidth: 0,
  },
  cardNumber: {
    padding: '2px 6px',
    border: uiBorders.hairline,
    borderRadius: 999,
    background: 'rgba(24,55,47,0.1)',
    color: 'rgba(5,2,9,0.72)',
    fontSize: 10,
    lineHeight: 1,
    fontWeight: uiType.weightStrong,
    whiteSpace: 'nowrap',
  },
  cardLevel: {
    color: uiPalette.dangerDeep,
    fontFamily: uiType.numeric,
    fontSize: 12,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
    whiteSpace: 'nowrap',
  },
  cardLine1: {
    minWidth: 0,
    display: 'flex',
    alignItems: 'baseline',
    gap: 8,
  },
  // 이름·효과는 길면 줄을 바꾼다(「…」로 끊지 않는다, 2026-12-23).
  cardLabel: {
    minWidth: 0,
    color: uiPalette.ink,
    fontSize: 16,
    lineHeight: 1.08,
    fontWeight: uiType.weightHeavy,
    wordBreak: 'keep-all',
    overflowWrap: 'anywhere',
  },
  cardLine2: {
    minWidth: 0,
    color: '#493f4d',
    fontSize: 11,
    lineHeight: 1.25,
    fontWeight: 800,
    wordBreak: 'keep-all',
    overflowWrap: 'anywhere',
  },
  progressRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    minWidth: 0,
  },
  progressLabel: {
    color: 'rgba(5,2,9,0.64)',
    fontSize: 9,
    lineHeight: 1,
    fontWeight: uiType.weightStrong,
  },
  progressTrack: {
    flex: 1,
    minWidth: 0,
    maxWidth: 110,
    height: 8,
    border: `1.5px solid ${uiPalette.ink}`,
    borderRadius: 999,
    background: 'rgba(5,2,9,0.12)',
    overflow: 'hidden',
    boxSizing: 'border-box',
  },
  progressFill: (pct, isMax) => ({
    display: 'block',
    width: `${pct}%`,
    height: '100%',
    background: isMax ? uiPalette.infection : uiPalette.cta,
  }),
  cardPriceCol: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 7,
    minWidth: 0,
  },
  cardPrice: (isMax) => ({
    alignSelf: 'stretch',
    padding: '4px 4px',
    border: uiBorders.strong,
    borderRadius: 999,
    background: isMax ? uiPalette.infection : uiPalette.reward,
    color: uiPalette.ink,
    fontFamily: uiType.numeric,
    fontSize: 11,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
    textAlign: 'center',
    whiteSpace: 'nowrap',
    boxShadow: uiShadows.pressSmall,
    boxSizing: 'border-box',
  }),
  buyButton: {
    ...schoolButton('primary'),
    width: '100%',
    minHeight: 44,
    fontSize: 14,
    lineHeight: 1,
    boxShadow: uiShadows.pressSmall,
  },
  insufficientButton: {
    ...schoolButton('danger'),
    width: '100%',
    minHeight: 44,
    fontSize: 12,
    lineHeight: 1,
    cursor: 'not-allowed',
    opacity: 0.88,
    boxShadow: uiShadows.pressSmall,
  },
  maxButton: {
    ...schoolButton('chalk'),
    width: '100%',
    minHeight: 44,
    background: uiPalette.chalkboardDeep,
    fontSize: 14,
    lineHeight: 1,
    cursor: 'not-allowed',
    opacity: 0.88,
    boxShadow: uiShadows.pressSmall,
  },
}
