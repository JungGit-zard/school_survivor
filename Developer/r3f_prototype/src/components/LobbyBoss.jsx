import { useEffect, useState } from 'react'
import { LOBBY_BOSS_ART } from '../lib/lobbyBossArt.js'
import { DEFAULT_STAGE_BOSS_PREVIEW } from '../lib/graphicsStudioConfig.js'

// 로비 카드의 보스(2026-12-18 2차). 우리 게임 모델을 자세 잡아 구운 그림 한 장이다 — 카드마다 쓰던 WebGL 캔버스가 없다(폰 컨텍스트 상한).
// 숨쉬기·입장 쇼타임은 transform만 쓰는 CSS(로비 키프레임)라 다시 칠하지 않는다. 굽는 법: scripts/lobby_places.
// 스튜디오 카드 구도: zoom은 줄일 때만(그림 크기의 상한), panX는 조금만 따른다. 스튜디오 미리보기 자체는 3D StageBossPreview 그대로다.
const SHOWTIME_MS = 1000

export default function LobbyBoss({ bossType = 'B01', framing = DEFAULT_STAGE_BOSS_PREVIEW, motionToken = 0, hero = false, bodyHeight = 120, style, testId = 'stage-boss-preview', ariaLabel }) {
  const art = LOBBY_BOSS_ART[bossType] ?? LOBBY_BOSS_ART.B01
  const [active, setActive] = useState(false)
  useEffect(() => {
    if (!motionToken) return undefined
    setActive(true)
    const timer = window.setTimeout(() => setActive(false), SHOWTIME_MS)
    return () => window.clearTimeout(timer)
  }, [motionToken])

  const zoom = Number.isFinite(framing?.zoom) ? framing.zoom : DEFAULT_STAGE_BOSS_PREVIEW.zoom
  const height = (bodyHeight / art.body) * Math.max(0.6, Math.min(1, zoom / DEFAULT_STAGE_BOSS_PREVIEW.zoom))
  const width = (height * art.w) / art.h
  const shift = Math.max(-12, Math.min(12, (Number(framing?.panX) || 0) * 24))
  return (
    <div
      className="lobby-boss"
      data-testid={testId}
      data-zoom={framing?.zoom}
      data-pan-x={framing?.panX}
      data-pan-y={framing?.panY}
      data-boss-type={bossType}
      data-motion-active={active}
      role="img"
      aria-label={ariaLabel}
      style={style}
    >
      <span aria-hidden="true" className="lobby-contact-shadow" style={{ width: bodyHeight * 0.78, height: bodyHeight * 0.13, left: shift, marginLeft: bodyHeight * -0.39, bottom: bodyHeight * -0.05 }} />
      <img
        // 쇼타임은 사용자가 직접 누른 반응이라 동작 줄이기에서도 재생한다(lobby-anim을 붙이지 않는다).
        key={active ? 'showtime' : 'idle'}
        className={active ? 'lobby-boss-showtime' : 'lobby-anim lobby-boss-idle'}
        src={hero ? art.url : art.small}
        alt=""
        draggable={false}
        decoding="async"
        style={{ position: 'absolute', bottom: 0, left: shift - width * art.cx, width, height, maxWidth: 'none', transformOrigin: `${art.cx * 100}% 100%` }}
      />
    </div>
  )
}
