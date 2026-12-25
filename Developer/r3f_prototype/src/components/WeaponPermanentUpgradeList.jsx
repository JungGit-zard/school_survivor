import { useGameStore } from '../store/useGameStore.js'
import { emitUiSfx } from '../lib/uiSfx.js'
import {
  getWeaponPermanentUpgradeLevel,
  getWeaponPermanentUpgradePlan,
  getWeaponPermanentUpgradePrice,
} from '../lib/weaponPermanentUpgrades.js'
import { getAllWeaponIds } from '../lib/weaponCatalog.js'
import { isUnlocked } from '../lib/weaponUnlocks.js'
import { schoolButton, uiBorders, uiPalette, uiShadows, uiType } from '../lib/uiStyle.js'
import { permanentSummary, t as translate, useT, weaponLabel } from '../lib/i18n.js'
import pencilIconSrc from '../assets/weapon_icon/01_wea_pencil.png.webp'
import rulerIconSrc from '../assets/weapon_icon/02_wea_30ruller.png.webp'
import boxCutterIconSrc from '../assets/weapon_icon/13_wea_boxcutter.webp'
import tumblerIconSrc from '../assets/weapon_icon/03_wea_tumbler.png.webp'
import flaskIconSrc from '../assets/weapon_icon/04_wea_science.png.webp'
import bellIconSrc from '../assets/weapon_icon/05_wea_bell.png.webp'
import stunIconSrc from '../assets/weapon_icon/06_wea_stungun.png.webp'
import onigiriIconSrc from '../assets/weapon_icon/07_wea_onigiri.png.webp'
import miniRosariIconSrc from '../assets/weapon_icon/20_wea_mini_rosari.svg'
import paperPlaneIconSrc from '../assets/weapon_icon/21_wea_paper_plane.svg'
import missileIconSrc from '../assets/weapon_icon/08_wea_extrabattery.png.webp'
import starlinkIconSrc from '../assets/weapon_icon/09_wea_starlink.png.webp'
import compassBladeIconSrc from '../assets/weapon_icon/10_wea_compass.png.webp'
import umbrellaIconSrc from '../assets/weapon_icon/11_wea_umb.png.webp'
import eraserIconSrc from '../assets/weapon_icon/12_wea_eraser.png.webp'
import chibikoIconSrc from '../assets/weapon_icon/14_wea_chibiko.webp'
import inuconIconSrc from '../assets/weapon_icon/19_wea_inucon.webp'
import sharkMissileIconSrc from '../assets/weapon_icon/14_wea_shark_missile.webp'
import lanternIconSrc from '../assets/weapon_icon/16_wea_lantern.webp'

const WEAPON_PERMANENT_ICON_SRC = {
  pencilThrow: pencilIconSrc,
  schoolBag: rulerIconSrc,
  boxCutter: boxCutterIconSrc,
  tumbler: tumblerIconSrc,
  scienceFlask: flaskIconSrc,
  bell: bellIconSrc,
  stunGun: stunIconSrc,
  onigiri: onigiriIconSrc,
  miniRosari: miniRosariIconSrc,
  paperPlane: paperPlaneIconSrc,
  guidedMissile: missileIconSrc,
  starlink: starlinkIconSrc,
  compassBlade: compassBladeIconSrc,
  umbrellaGuard: umbrellaIconSrc,
  eraserBomb: eraserIconSrc,
  chibiko: chibikoIconSrc,
  inucon: inuconIconSrc,
  sharkMissile: sharkMissileIconSrc,
  studentLantern: lanternIconSrc,
}

// signInRequired: PassiveUpgradeList와 같은 이유(게스트 구매는 store가 언제나 거절) — 게스트에게는 「로그인 필요」로 잠가 보인다.
export default function WeaponPermanentUpgradeList({ style, onOpenUnlockDetails, signInRequired = false, progressMissing = false }) {
  const t = useT()
  const goldTotal = useGameStore((s) => s.goldTotal)
  const passiveVersion = useGameStore((s) => s.passiveVersion)
  const purchaseWeaponPermanentUpgrade = useGameStore((s) => s.purchaseWeaponPermanentUpgrade)
  void passiveVersion

  const ids = getAllWeaponIds().sort((a, b) => {
    const aUnlocked = isUnlocked(a)
    const bUnlocked = isUnlocked(b)
    if (aUnlocked !== bUnlocked) return aUnlocked ? -1 : 1
    return a.localeCompare(b)
  })

  return (
    <div style={{ ...styles.list, ...style }}>
      <div style={styles.notice}>{t('shop.permanentNotice')}</div>
      {ids.map((id) => {
        const plan = getWeaponPermanentUpgradePlan(id)
        if (!plan) return null
        const unlocked = isUnlocked(id)
        const currentLevel = getWeaponPermanentUpgradeLevel(id)
        const isMax = currentLevel >= plan.maxLevel
        const nextLevel = currentLevel + 1
        const price = isMax ? null : getWeaponPermanentUpgradePrice(nextLevel)
        const canAfford = unlocked && !isMax && goldTotal >= price
        return (
          <WeaponPermanentCard
            key={id}
            plan={plan}
            unlocked={unlocked}
            currentLevel={currentLevel}
            isMax={isMax}
            price={price}
            canAfford={canAfford}
            signInRequired={signInRequired}
            progressMissing={progressMissing}
            onBuy={() => emitUiSfx(purchaseWeaponPermanentUpgrade(id)?.ok ? 'purchase' : 'denied')}
            onOpenUnlockDetails={onOpenUnlockDetails}
          />
        )
      })}
    </div>
  )
}

function WeaponPermanentCard({ plan, unlocked, currentLevel, isMax, price, canAfford, signInRequired = false, progressMissing = false, onBuy, onOpenUnlockDetails }) {
  const next = plan.levels[Math.min(currentLevel + 1, plan.maxLevel)]
  const current = currentLevel > 0 ? plan.levels[currentLevel] : null
  const iconSrc = WEAPON_PERMANENT_ICON_SRC[plan.id]
  let buttonLabel = translate('shop.upgrade')
  let disabled = false
  let buttonStyle = styles.buyButton
  if (!unlocked) {
    buttonLabel = translate('shop.viewUnlockCondition', null, '해금 조건 보기')
    disabled = !onOpenUnlockDetails
    buttonStyle = onOpenUnlockDetails ? styles.unlockDetailButton : styles.lockedButton
  } else if (isMax) {
    buttonLabel = translate('common.max')
    disabled = true
    buttonStyle = styles.maxButton
  } else if (signInRequired || progressMissing) {
    buttonLabel = translate(signInRequired ? 'shop.short.loginRequired' : 'shop.short.blocked')
    disabled = true
    buttonStyle = styles.insufficientButton
  } else if (!canAfford) {
    buttonLabel = translate('common.notEnoughCoins')
    disabled = true
    buttonStyle = styles.insufficientButton
  }

  return (
    <div className="shop-card" style={{ ...styles.card, ...(unlocked ? styles.cardReady : styles.cardLocked), ...(isMax ? styles.cardMax : null) }}>
      <div className="shop-card-icon" style={styles.weaponIcon}>
        {iconSrc ? (
          <img
            src={iconSrc}
            alt=""
            aria-hidden="true"
            draggable={false}
            style={{ ...styles.weaponIconImage, ...(!unlocked ? styles.weaponIconImageLocked : null) }}
          />
        ) : (
          <span style={styles.weaponIconFallback}>⚔️</span>
        )}
        {!unlocked ? <span style={styles.lockBadge} aria-hidden="true">🔒</span> : null}
      </div>
      <div style={styles.cardMain}>
        <div style={styles.metaRow}>
          <span style={styles.weaponName}>{weaponLabel(plan.id, plan.label)}</span>
          <span style={styles.level}>Lv.{currentLevel} / {plan.maxLevel}</span>
        </div>
        <div style={styles.effectLine}>
          {unlocked
            ? (current
              ? translate('shop.currentIs', { value: permanentSummary(current.summary) })
              : translate('shop.currentBase'))
            : translate('shop.needUnlock')}
        </div>
        <div style={styles.nextLine}>
          {unlocked
            ? (isMax
              ? translate('shop.allPermanentDone')
              : translate('shop.nextIs', { value: permanentSummary(next.summary) }))
            : translate('shop.upgradeDirection', {
              value: next?.summary ? permanentSummary(next.summary) : translate('shop.checkAfterUnlock'),
            })}
        </div>
      </div>
      <div className="shop-card-price" style={styles.priceCol}>
        <div style={styles.price}>{isMax ? translate('common.done') : unlocked ? translate('common.coinPrice', { price }) : translate('common.locked')}</div>
        <button
          type="button"
          data-weapon-unlock-details={!unlocked ? plan.id : undefined}
          // 구매 결과음은 onBuy가 낸다. 잠김(상세 없음)·코인 부족은 비활성이어도 거절음, MAX는 무음.
          data-ui-sfx={!unlocked ? (onOpenUnlockDetails ? 'open' : 'denied') : isMax ? undefined : canAfford ? 'none' : 'denied'}
          style={buttonStyle}
          onClick={() => (unlocked ? onBuy() : onOpenUnlockDetails?.(plan.id))}
          disabled={disabled}
        >
          {buttonLabel}
        </button>
      </div>
    </div>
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
  notice: {
    padding: '7px 9px',
    border: uiBorders.hairline,
    borderRadius: 8,
    background: 'rgba(255,244,188,0.94)',
    color: uiPalette.ink,
    fontSize: 12,
    fontWeight: uiType.weightHeavy,
  },
  card: {
    display: 'grid',
    gridTemplateColumns: '56px minmax(0, 1fr) 88px',
    alignItems: 'center',
    gap: 8,
    minHeight: 94,
    flexShrink: 0,
    padding: '8px 9px',
    border: uiBorders.strong,
    borderRadius: 8,
    color: uiPalette.ink,
    boxShadow: uiShadows.pressSmall,
    boxSizing: 'border-box',
  },
  cardReady: { background: uiPalette.paperLight },
  cardLocked: { background: '#d8d2c4', opacity: 0.86 },
  cardMax: { background: '#dff4e7' },
  weaponIcon: {
    width: 52,
    height: 52,
    position: 'relative',
    display: 'grid',
    placeItems: 'center',
    border: uiBorders.strong,
    borderRadius: 999,
    background: 'radial-gradient(circle at 35% 28%, #bff2ff 0%, #6fd8ff 58%, #2da4dc 100%)',
    boxShadow: uiShadows.pressSmall,
    overflow: 'visible',
  },
  weaponIconImage: {
    width: 44,
    height: 44,
    objectFit: 'contain',
    imageRendering: 'auto',
    filter: 'drop-shadow(0 2px 0 rgba(5,2,9,0.36))',
    pointerEvents: 'none',
  },
  weaponIconImageLocked: {
    opacity: 0.48,
    filter: 'grayscale(0.85) drop-shadow(0 2px 0 rgba(5,2,9,0.26))',
  },
  weaponIconFallback: {
    fontSize: 26,
    lineHeight: 1,
  },
  lockBadge: {
    position: 'absolute',
    right: -5,
    bottom: -5,
    width: 22,
    height: 22,
    display: 'grid',
    placeItems: 'center',
    border: uiBorders.hairline,
    borderRadius: 999,
    background: uiPalette.paperLight,
    fontSize: 12,
    lineHeight: 1,
    boxShadow: uiShadows.pressSmall,
  },
  cardMain: {
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  },
  metaRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  weaponName: {
    minWidth: 0,
    wordBreak: 'keep-all',
    fontSize: 15,
    fontWeight: uiType.weightHeavy,
  },
  level: {
    color: uiPalette.dangerDeep,
    fontFamily: uiType.numeric,
    fontSize: 12,
    fontWeight: uiType.weightHeavy,
    whiteSpace: 'nowrap',
  },
  effectLine: {
    wordBreak: 'keep-all',
    color: '#493f4d',
    fontSize: 11,
    fontWeight: 800,
  },
  nextLine: {
    wordBreak: 'keep-all',
    color: 'rgba(5,2,9,0.66)',
    fontSize: 10,
    fontWeight: 800,
  },
  priceCol: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 5,
  },
  price: {
    color: uiPalette.ink,
    fontFamily: uiType.numeric,
    fontSize: 12,
    fontWeight: uiType.weightHeavy,
    textAlign: 'center',
  },
  buyButton: { ...schoolButton('cta'), minHeight: 44, padding: '6px 8px', fontSize: 13 },
  insufficientButton: { ...schoolButton('paper'), minHeight: 44, padding: '6px 8px', fontSize: 12, opacity: 0.72 },
  lockedButton: { ...schoolButton('paper'), minHeight: 44, padding: '6px 8px', fontSize: 13, opacity: 0.66 },
  unlockDetailButton: { ...schoolButton('primary'), minHeight: 44, padding: '6px 5px', fontSize: 11 },
  maxButton: { ...schoolButton('chalk'), minHeight: 44, padding: '6px 8px', fontSize: 13 },
}
