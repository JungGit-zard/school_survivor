import { useEffect, useRef } from 'react'
import {
  MARKET_AMBIENCE_STAGE_ID,
  marketAmbienceLevelForPhase,
  startMarketAmbience,
} from '../lib/marketAmbience.js'

// Stage 8 「새싹 상점가」 시장 환경음(지글지글 + 웅성). 스테이지 8에서만 켜진다 — 다른 스테이지에서는 아무것도 만들지 않는다.
// BGM(Stage1Bgm)과 독립: 이 컴포넌트는 BGM을 멈추거나 낮추지 않는다.
// 같은 스테이지 8 안에서 재도전해도 환경음은 이어서 돈다(phase만 따라 음량이 바뀐다). 스테이지를 떠나면 페이드 후 정지.
export default function Stage8MarketAmbience({ stageId, phase }) {
  const active = stageId === MARKET_AMBIENCE_STAGE_ID
  const handleRef = useRef(null)
  const phaseRef = useRef(phase)
  phaseRef.current = phase

  useEffect(() => {
    if (!active) return undefined
    let handle
    try {
      handle = startMarketAmbience()
      handle.setLevel(marketAmbienceLevelForPhase(phaseRef.current))
    } catch {
      return undefined
    }
    handleRef.current = handle
    return () => {
      handleRef.current = null
      try { handle.stop() } catch { /* ignore */ }
    }
  }, [active])

  useEffect(() => {
    try { handleRef.current?.setLevel(marketAmbienceLevelForPhase(phase)) } catch { /* ignore */ }
  }, [phase, active])

  return null
}
