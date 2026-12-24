import { sunnyPalette as P, uiPalette, uiType } from '../../lib/uiStyle.js'

// 화면 옷(chrome): 로고판·시작 버튼·작은 버튼의 겉모습. 새 로비와 같은 결 — 굵은 먹색 테두리, 두툼한 아래 턱, 노란 시작 버튼, 크게 키운 로고.
// TitleScreen의 기본 스타일(운동장 모습의 칠판·종이 이름표) 위에 달라지는 것만 덮어쓴다. 글자·버튼·자리·동작은 TitleScreen에 한 벌만 있다.
const { ink } = uiPalette
const sticker = {
  border: `2px solid ${ink}`,
  borderRadius: 10,
  background: 'linear-gradient(180deg, #fffaf0 0%, #f6e6c4 100%)',
  color: ink,
  boxShadow: `inset 0 2px 0 #ffffff, inset 0 -4px 0 #d9b987, 0 3px 0 ${ink}`,
  fontWeight: uiType.weightHeavy,
  transform: 'none',
}
const LOGO = '#fffaf0'
const LOGO_ACCENT = '#ffc414' // 시작 버튼과 같은 따뜻한 노랑

// 로고 글자 덩어리감: 분필 알갱이는 옅게 남기고, 글자 전체를 둥근 먹색 테두리와 아래로 떨어지는 두툼한 그림자로 받친다.
// 제목 한 줄을 통째로 한 번 거르므로 테두리가 옆 글자를 덮지 않는다.
function LogoFilter() {
  return (
    <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: 'absolute' }}>
      <filter id="title-chalk-texture" x="-4%" y="-20%" width="108%" height="150%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed="7" result="noise" />
        <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0.02  0 0 0 0 0.01  0 0 0 0 0.04  1.2 0 0 0 -0.7" result="grain" />
        <feComposite in="grain" in2="SourceAlpha" operator="in" result="dust" />
        <feGaussianBlur in="SourceAlpha" stdDeviation="1.7" result="soft" />
        <feComponentTransfer in="soft" result="fat"><feFuncA type="linear" slope="14" intercept="-0.7" /></feComponentTransfer>
        <feFlood floodColor={ink} result="ink" />
        <feComposite in="ink" in2="fat" operator="in" result="edge" />
        <feOffset in="edge" dy="2" result="drop1" />
        <feOffset in="edge" dy="4" result="drop2" />
        <feMerge>
          <feMergeNode in="drop2" />
          <feMergeNode in="drop1" />
          <feMergeNode in="edge" />
          <feMergeNode in="SourceGraphic" />
          <feMergeNode in="dust" />
        </feMerge>
      </filter>
    </svg>
  )
}

export const LOBBY_CHROME = Object.freeze({
  LogoFilter,
  // 제목은 한 줄 가로쓰기(Terry 12-11)를 지키므로 폭이 곧 한계다. 남는 세로로 글자를 키워 굵은 간판 글씨로 만든다.
  fontSize: { ko: 'clamp(28px, 14.5vw, 68px)', en: 'clamp(17px, 8.6vw, 42px)', ja: 'clamp(24px, 13vw, 60px)' },
  letterStretch: { ko: 1.2, en: 1.55, ja: 1.22 },
  // --title-squash: 낮은 화면에서 글자 키를 줄이는 배율(아래 css가 정한다).
  css: `
  .title-start-tag { transform: none; }
  .title-start-tag::before, .title-start-tag::after { content: none; }
  .title-start-tag:hover:not(:disabled) { transform: translate3d(0, -1px, 0); }
  .title-start-tag:active:not(:disabled) { transform: translate3d(0, 5px, 0); box-shadow: inset 0 2px 0 #fffbd0, inset 0 -3px 0 #d97f00, 0 1px 0 ${ink} !important; }
  .title-sticker:active, [data-title-look] .google-account-compact button:active:not(:disabled) { box-shadow: inset 0 2px 0 #ffffff, 0 1px 0 ${ink} !important; }
  .title-main-action:focus-visible, .title-language-action:focus-visible, [data-title-look] .google-account-compact button:focus-visible { outline-color: ${P.cream}; }
  /* 로그인 카드가 있으면 로고를 카드 바로 아래에 붙인다 — 뒤쪽 지붕 위 출연진의 얼굴을 덮지 않는다. */
  @media (max-width: 480px) and (min-height: 481px) {
    .title-content.title-content--account { top: calc(env(safe-area-inset-top, 0px) + 72px) !important; }
  }
  @media (min-width: 481px) and (min-height: 481px) {
    .title-content.title-content--account { top: calc(env(safe-area-inset-top, 0px) + 84px) !important; }
  }
  /* 3D는 화면 높이에 맞춰 줄지만 글자·버튼은 그대로라 뒷줄 머리와 앞줄 발을 덮는다 — 낮은 화면에서는 위아래 화면 요소를 조인다. */
  @media (max-height: 800px) and (min-height: 481px) {
    .title-content h1 { --title-squash: 0.92; }
    .title-start-tag { min-height: 60px !important; }
    .title-content [data-title-board="board"] { padding: 8px 10px 4px !important; }
  }
  @media (max-height: 760px) and (min-height: 481px) {
    .title-start-tag { min-height: 54px !important; }
    .title-actions { bottom: max(8px, env(safe-area-inset-bottom, 0px)) !important; }
    .title-main-stack { gap: 3px !important; }
    .title-content [data-title-board="board"] { padding: 5px 10px 2px !important; }
    .title-content [data-title-board="board"] h1 { --title-squash: 0.84; }
    .title-content--account .title-subtitle { display: none; }
    .title-content [data-title-board="sky"] .title-chalk-underline { display: none !important; }
    .title-content [data-title-board="sky"] .title-subtitle { margin-top: 5px !important; padding: 1px 10px 2px !important; font-size: 11.5px !important; }
  }
  @media (max-height: 480px) {
    .title-content { --title-side-gutter: 48px !important; }
    .title-content [data-title-board="board"] { padding: 8px 10px 9px !important; }
    .title-content [data-title-board="sky"] { padding: 0 !important; }
    .title-start-tag { padding: 0 10px 5px !important; }
  }
`,
  styles: {
    accountButton: { ...sticker, padding: '4px 12px 8px' },
    languageButton: { ...sticker, padding: '4px 4px 8px' },
    contactLink: { ...sticker, padding: '4px 4px 8px' },
    contactLinkJa: { padding: '4px 0 8px' },
    // 칠판을 왼쪽으로 넓혀 제목을 키운다. 오른쪽 끝은 보름달·썰매 앞에서 멈춘다.
    content: { top: 'calc(env(safe-area-inset-top, 0px) + 66px)', left: 8, right: '17cqw', '--title-side-gutter': 'calc(17cqw + 38px)' },
    board: {
      width: '100%',
      padding: '10px 10px 6px',
      border: `3px solid ${ink}`,
      borderRadius: 12,
      background: `linear-gradient(180deg, #3b7059 0%, ${P.chalkboard} 100%)`,
      boxShadow: `inset 0 2px 0 rgba(255,255,255,0.22), 0 5px 0 ${ink}`,
    },
    title: { color: LOGO, WebkitTextFillColor: LOGO, textShadow: 'none' },
    titleAccent: { color: LOGO_ACCENT, WebkitTextFillColor: LOGO_ACCENT },
    underline: { height: 5, marginTop: 4 },
    subtitle: { margin: '1px 0 1px' },
    // 칠판 없이 밤하늘에 바로 얹는 로고(logo: 'sky')는 화면 폭을 다 쓴다.
    contentSky: { right: 8, '--title-side-gutter': '20px' },
    logoSky: { position: 'relative', width: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center' },
    subtitleSky: {
      fontSize: 'clamp(12px, 3.5cqw, 15px)',
      lineHeight: 1.3,
      maxWidth: 'calc(100% - 24px)',
      margin: '5px 0 0',
      padding: '3px 12px 4px',
      borderRadius: 999,
      background: 'rgba(10,12,40,0.72)',
      opacity: 1,
    },
    mainActionStack: { gap: 6 },
    mainActionButton: { maxWidth: 'none', padding: '0 14px 7px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 },
    // 새 로비의 입장 버튼과 같은 노란 주 버튼: 화면에서 유일하게 색이 찬 버튼.
    primaryButton: {
      minHeight: 66,
      border: `3px solid ${ink}`,
      borderRadius: 15,
      background: 'linear-gradient(180deg, #fff06a 0%, #ffc414 60%, #ffae00 100%)',
      color: ink,
      boxShadow: `inset 0 3px 0 #fffbd0, inset 0 -7px 0 #d97f00, 0 6px 0 ${ink}`,
      fontSize: 27,
      letterSpacing: 0,
    },
    updateNotesSticker: { ...sticker, padding: '6px 11px 9px 9px' },
    homepageSticker: { ...sticker, padding: '6px 12px 9px' },
  },
})
