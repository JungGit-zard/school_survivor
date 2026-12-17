import { uiBorders, uiPalette, uiShadows, uiType } from './uiStyle.js'

// 플레이 HUD의 한 벌 규격(2026-12-18 uimini). 맨 위 = 초록 칠판색 상단 띠(가방 · 점수 · 시간 · 금화/단추 + 레벨·XP 줄),
// 바로 아래 = 안내 칸(hud-notices): 보스 체력 줄 → 경고 → 안내가 위에서부터 차곡차곡 쌓인다.
// 안내 컴포넌트는 자기 자리(top/left)를 갖지 않는다 — 자리는 안내 칸이 정한다. 그래서 서로 겹칠 수 없다.
export const HUD_SAFE_TOP = 'max(4px, env(safe-area-inset-top, 0px))'
export const HUD_SAFE_LEFT = 'max(14px, env(safe-area-inset-left, 0px))'
export const HUD_SAFE_RIGHT = 'max(14px, env(safe-area-inset-right, 0px))'
// 38px 줄(점수 · 시간 · 금화) + 24px 레벨·XP 줄 + 2px 아래 테두리. 가방 버튼(44px)은 왼쪽에서 두 줄을 함께 차지한다.
export const HUD_HEADER_HEIGHT_PX = 64

// 버튼(chalkboard)보다 한 톤 어둡다. 불투명이라 뒤의 좀비가 비치지 않고 겹쳐 그리는 비용도 없다.
export const HUD_PLATE = uiPalette.chalkboardDeep

// 안내의 뜻은 왼쪽 아이콘 칸 색 하나로만 나타낸다. 바탕·테두리·글자색은 모두 같다.
export const NOTICE_TONES = Object.freeze({
  info: '#cfd7c8',
  danger: '#ffb340',
  reward: uiPalette.reward,
  call: '#8fb3ff',
  exit: uiPalette.infection,
  matilda: '#d991ff',
})

export const noticeBox = Object.freeze({
  position: 'relative',
  boxSizing: 'border-box',
  maxWidth: '100%',
  flex: '0 0 auto',
  display: 'flex',
  alignItems: 'center',
  gap: 9,
  minHeight: 36,
  padding: '3px 13px 3px 5px',
  border: uiBorders.strong,
  borderRadius: 8,
  background: HUD_PLATE,
  color: uiPalette.paperLight,
  boxShadow: uiShadows.pressSmall,
  fontFamily: uiType.family,
  fontSize: 17,
  fontWeight: uiType.weightHeavy,
  lineHeight: 1.15,
  wordBreak: 'keep-all',
  overflowWrap: 'anywhere',
  pointerEvents: 'none',
  userSelect: 'none',
})

// 스테이지 내내 떠 있는 한 줄(스6 순서표 · 스7 신호등). 안내와 같은 판이지만 얇다.
export const noticeStrip = Object.freeze({
  ...noticeBox,
  height: 28,
  gap: 8,
  minHeight: 0,
  padding: '0 11px 0 6px',
  fontSize: 'min(15px, 4.4cqw)', // 영어 신호등 줄이 320px 폭에서도 다 들어간다
  lineHeight: 1,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
})
