// Escape result notice: "새 옷을 얻었다!" + outfit picture, name, upside/downside and a
// "방에서 입어보기" button. Shown when the store's newlyUnlockedOutfitIds (the outfits this run's
// result unlocked: owned-after minus owned-before, filled only on a cleared escape) is non-empty.
// Signed in → onOpenRosariRoom (leaves the run like the lobby button, then opens Rosari's room).
// Guest → the same sign-in popup the lobby's room button shows.
import { useState } from 'react'
import { isOutfitId } from '../lib/outfitCatalog.js'
import { outfitEffectSummary, outfitName } from '../lib/outfitDisplay.js'
import { useT } from '../lib/i18n.js'
import { uiPalette, uiType } from '../lib/uiStyle.js'
import { useAuthStore } from '../store/useAuthStore.js'
import OutfitIcon from './OutfitIcon.jsx'
import RosariRoomSignInPopup from './RosariRoomSignInPopup.jsx'

export default function OutfitUnlockCard({ outfitIds, onOpenRosariRoom }) {
  const t = useT()
  const signedIn = useAuthStore((s) => Boolean(s.user?.uid))
  const [gateOpen, setGateOpen] = useState(false)
  const ids = (outfitIds ?? []).filter(isOutfitId)
  if (ids.length === 0) return null
  const openRoom = () => {
    if (signedIn) onOpenRosariRoom?.()
    else setGateOpen(true)
  }
  return (
    <div data-testid="outfit-unlock-card" role="status" style={styles.card}>
      <div style={styles.heading}>{t('outfit.newUnlock.heading')}</div>
      {ids.map((id) => (
        <div key={id} data-outfit-unlocked={id} style={styles.item}>
          <div style={styles.iconFrame}><OutfitIcon outfitId={id} size={44} /></div>
          <div style={styles.itemText}>
            <div style={styles.name}>{outfitName(id)}</div>
            <div style={styles.effect}>{outfitEffectSummary(id)}</div>
          </div>
        </div>
      ))}
      {onOpenRosariRoom ? (
        <button type="button" data-testid="outfit-unlock-try-on" data-ui-sfx="open" style={styles.tryOnBtn} onClick={openRoom}>
          {t('outfit.newUnlock.tryOn')}
        </button>
      ) : (
        <div style={styles.body}>{t('outfit.newUnlock.body')}</div>
      )}
      {/* manageHistory off: the run screen owns the back button (a history.back() here would end the run). */}
      {gateOpen && <RosariRoomSignInPopup manageHistory={false} onClose={() => setGateOpen(false)} />}
    </div>
  )
}

const styles = {
  card: {
    margin: '0 0 14px',
    padding: '10px 12px',
    background: 'rgba(247, 209, 126, 0.16)',
    border: `2px solid ${uiPalette.reward}`,
    borderRadius: 10,
    textAlign: 'center',
    overflowWrap: 'anywhere',
  },
  heading: { color: uiPalette.reward, fontSize: 17, fontWeight: uiType.weightHeavy, lineHeight: 1.25, marginBottom: 6 },
  item: { display: 'flex', alignItems: 'center', gap: 10, margin: '0 0 8px', textAlign: 'left' },
  iconFrame: { flexShrink: 0, display: 'grid', placeItems: 'center', width: 52, height: 52, borderRadius: 10, background: 'rgba(255, 247, 230, 0.92)', border: `1.5px solid ${uiPalette.reward}` },
  itemText: { minWidth: 0, flex: 1 },
  name: { color: uiPalette.paperLight, fontSize: 16, fontWeight: uiType.weightHeavy, lineHeight: 1.3 },
  effect: { color: uiPalette.paperLight, fontSize: 13, fontWeight: 800, marginTop: 2, lineHeight: 1.35 },
  body: { color: uiPalette.mutedChalk, fontSize: 12, lineHeight: 1.4 },
  tryOnBtn: {
    width: '100%',
    minHeight: 44,
    padding: '8px 12px',
    border: `2px solid ${uiPalette.reward}`,
    borderRadius: 10,
    background: uiPalette.reward,
    color: '#2a1a08',
    fontSize: 15,
    fontWeight: uiType.weightHeavy,
    cursor: 'pointer',
    touchAction: 'manipulation',
    userSelect: 'none',
  },
}
