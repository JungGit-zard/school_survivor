import { useEffect, useRef, useState } from 'react'
import { EXTRA_PACK_NOTICE_SHOW_MS, resetExtraPackNotice, setExtraPackListener } from '../lib/extraPackNotice.js'
import { useT } from '../lib/i18n.js'
import { uiBorders, uiPalette, uiShadows, uiType } from '../lib/uiStyle.js'

const TICK_MS = 100
// HUD가 상태로 모르는 가운데 위쪽 경고(치프 등장, 스6 트랙 소환·훈화). 떠 있으면 이쪽이 물러난다.
const WARNING_BAND_SELECTOR = '[data-testid="chief-spawn-banner"], [data-testid="stage6-track-summon"], [data-testid="stage6-speech-cue"]'
const warningBandTaken = () => document.querySelector(WARNING_BAND_SELECTOR) != null

// 잘 싸워서 추가 무리가 왔을 때의 짧은 보상 알림(lib/extraPackNotice.js). 경고가 떠 있으면 건너뛰고,
// 보이는 중에 경고가 뜨면 바로 사라진다(다시 나오지 않는다). 안 보일 때는 타이머도 없다.
export default function ExtraPackToast({ gameKey, hidden = false }) {
  const t = useT()
  const hiddenRef = useRef(hidden)
  hiddenRef.current = hidden
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    setVisible(false)
    resetExtraPackNotice()
    return setExtraPackListener(() => {
      if (hiddenRef.current || warningBandTaken()) return false
      setVisible(true)
      return true
    })
  }, [gameKey])

  useEffect(() => {
    if (!visible) return undefined
    if (hidden) {
      setVisible(false)
      return undefined
    }
    const done = window.setTimeout(() => setVisible(false), EXTRA_PACK_NOTICE_SHOW_MS)
    const watch = window.setInterval(() => { if (warningBandTaken()) setVisible(false) }, TICK_MS)
    return () => {
      window.clearTimeout(done)
      window.clearInterval(watch)
    }
  }, [visible, hidden])

  if (!visible || hidden) return null
  return (
    <div data-testid="extra-pack-toast" role="status" aria-live="polite" className="extra-pack-in" style={styles.root}>
      <style>{TOAST_CSS}</style>
      {t('hud.extraPack')}
    </div>
  )
}

const TOAST_CSS = `
@keyframes extraPackIn { 0% { transform: translateX(-50%) scale(0.8); opacity: 0 } 70% { transform: translateX(-50%) scale(1.06); opacity: 1 } 100% { transform: translateX(-50%) scale(1); opacity: 1 } }
.extra-pack-in { animation: extraPackIn 220ms ease-out both }
@media (prefers-reduced-motion: reduce) { .extra-pack-in { animation: none } }
`

// 편대 예고 배너(HUD formationWarning, top 188)와 같은 자리·모양. 어두운 경고색 대신 밝은 금색이라 보상으로 읽힌다.
const styles = {
  root: {
    position: 'absolute',
    left: '50%',
    top: 188,
    transform: 'translateX(-50%)',
    maxWidth: 'min(88vw, 320px)',
    boxSizing: 'border-box',
    padding: '9px 18px',
    border: uiBorders.strong,
    borderRadius: 10,
    background: uiPalette.reward,
    boxShadow: `${uiShadows.press}, ${uiShadows.glowReward}`,
    color: uiPalette.ink,
    fontFamily: uiType.family,
    fontSize: 18,
    fontWeight: uiType.weightHeavy,
    lineHeight: 1.25,
    textAlign: 'center',
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
    userSelect: 'none',
  },
}
