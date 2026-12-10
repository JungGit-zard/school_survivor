// @vitest-environment jsdom
// 2026-11-14 타이틀 롤백 리뷰: 로그인 후 계정 카드가 폰 폭에서 KO 언어 버튼 밑으로 깔려 로그아웃을 못 눌렀다.
// jsdom에는 레이아웃이 없으므로, 컴포넌트가 실제로 내보내는 style/CSS 문자열을 그대로 꺼내 프레임 폭별로 계산한다.
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import TitleScreen from './TitleScreen.jsx'
import { GoogleAccountPanelView, TITLE_ACCOUNT_CARD_LANDSCAPE_WIDTH, TITLE_ACCOUNT_CARD_NARROW_WIDTH, TITLE_ACCOUNT_CARD_WIDTH } from './GoogleAccountPanel.jsx'
import { useLocaleStore } from '../lib/i18n.js'

vi.mock('./TitleSceneCanvas.jsx', () => ({ default: () => null }))
// SSR에서 zustand는 초기 상태(로그아웃)를 돌려주므로, 로그인 상태를 선택자 가짜로 고정한다.
vi.mock('../store/useAuthStore.js', () => {
  const state = {
    status: 'signedIn',
    user: { uid: 'overlap-user', displayName: '아주아주긴이름의테스트사용자', email: 'very.long.email.address@example.com' },
    error: null,
    signingIn: false,
    initializeAuth: () => {},
    signInWithGoogle: () => {},
    signOutOfGoogle: () => {},
  }
  const useAuthStore = (selector) => selector(state)
  useAuthStore.getState = () => state
  useAuthStore.setState = () => {}
  useAuthStore.subscribe = () => () => {}
  return { useAuthStore }
})

// 이 폭 이하(화면 폭 media query)에서는 카드가 한 열로 접히고 NARROW 폭을 쓴다.
const NARROW_BREAKPOINT = 360

afterEach(() => {
  useLocaleStore.setState({ locale: 'ko' })
})

describe('signed-in title account card vs the KO language button', () => {
  it.each([320, 360, 390, 430])('at %ipx the card ends left of the language button and logout stays tappable', (frameWidth) => {
    const doc = renderTitle()
    const card = doc.querySelector('[data-account-title-card]')
    expect(card).not.toBeNull()
    const languageAnchor = doc.querySelector('[data-title-language]')
    const languageButton = languageAnchor.querySelector('button[aria-haspopup]')

    const cardStyle = inlineStyle(card)
    const cardLeft = cssPx(cardStyle.left, frameWidth)
    const cardWidth = cssPx(
      frameWidth <= NARROW_BREAKPOINT ? narrowTitleCardWidth(doc) : cardStyle.width,
      frameWidth,
    )
    const cardRight = cardLeft + cardWidth

    const languageRight = cssPx(inlineStyle(languageAnchor).right, frameWidth)
    const languageWidth = cssPx(inlineStyle(languageButton).width, frameWidth)
    const languageLeft = frameWidth - languageRight - languageWidth

    expect(cardRight).toBeLessThan(languageLeft)

    const logout = Array.from(card.querySelectorAll('button')).find((button) => button.textContent.trim() === '로그아웃')
    expect(logout).toBeTruthy()
    const logoutStyle = inlineStyle(logout)
    expect(cssPx(logoutStyle['min-height'], frameWidth)).toBeGreaterThanOrEqual(44)
    expect(cssPx(logoutStyle['min-width'], frameWidth)).toBeGreaterThanOrEqual(44)
    // 폰 폭(<=480)의 타이틀 카드는 한 줄이다: 테두리 2px*2 + 좌우 패딩(5+4) = 13px,
    // 아바타(22)+간격(7) | 이름 | 간격(6) + 로그아웃(min 58). 360px 이하에서도 한 열로 접지 않는다.
    const inner = cardWidth - 13
    const nameColumn = inner - 29 - 6 - cssPx(logoutStyle['min-width'], frameWidth)
    expect(nameColumn).toBeGreaterThanOrEqual(frameWidth >= 360 ? 40 : 20)
  })

  // 2026-11-30 실폰(Galaxy A24, 384x700) QA: 3줄 카드가 y=77까지 내려와 "탈출! 좀비학교" 리본(y=64~)을 덮었다.
  it.each([360, 384, 390, 430])('at %ipx the one-line card ends above the chalkboard name ribbon', () => {
    const doc = renderTitle()
    const css = doc.querySelector('style[data-google-account-accessibility-css]').textContent
    const phone = mediaBlock(css, '@media (max-width: 480px), (max-height: 480px) {', /google-account-detail \{ display: none/)
    expect(phone).toMatch(/\.google-account-avatar \{ width: 22px !important; height: 22px !important;/)
    expect(phone).toMatch(/grid-template-columns: minmax\(0, 1fr\) auto !important;/)
    const padding = phone.match(/padding: (\d+)px \d+px (\d+)px \d+px !important;/)
    expect(padding).not.toBeNull()
    const card = doc.querySelector('[data-account-title-card]')
    const cardTop = cssPx(inlineStyle(card).top, 384)
    // 한 줄 카드 높이 = 가장 큰 칸(로그아웃 min-height 44) + 위아래 패딩 + 테두리 2px*2.
    const logout = Array.from(card.querySelectorAll('button')).find((button) => button.textContent.trim() === '로그아웃')
    const cardBottom = cardTop + cssPx(inlineStyle(logout)['min-height'], 384) + Number(padding[1]) + Number(padding[2]) + 4
    expect(cardBottom).toBeLessThanOrEqual(68)

    // 로그인 상태면 칠판(리본 포함)이 폰 폭에서 내려간다 — 리본 회전(2.2deg)분 여유를 두고 6px 이상 띄운다.
    const content = doc.querySelector('.title-content')
    expect(content.classList.contains('title-content--account')).toBe(true)
    const titleCss = doc.querySelector('style[data-title-intro-css]').textContent
    const shift = titleCss.match(/@media \(max-width: 480px\) and \(min-height: 481px\) \{\s*\.title-content\.title-content--account \{ top: (calc\([^;]+\)) !important; \}/)
    expect(shift).not.toBeNull()
    expect(cssPx(shift[1], 384)).toBeGreaterThanOrEqual(cardBottom + 6)
  })

  // 2026-12-11 가로 폰(844x390): 9:16 프레임이 ~220px라 카드가 문의하기 옆에서 32px로 찌그러져 로그아웃만 보였다.
  // 가로 폰에서는 카드가 첫 줄 전체를 쓰고, 언어·문의하기는 둘째 줄로, 칠판은 그 아래로 내려간다.
  it.each([202, 220, 242])('landscape frame %ipx: one-line card spans row 1, language + contact sit on row 2 above the board', (frameWidth) => {
    const doc = renderTitle()
    const root = doc.querySelector('[data-title-account]')
    expect(root).not.toBeNull()
    expect(root.querySelector('[data-title-contact]')).not.toBeNull()
    const accountCss = doc.querySelector('style[data-google-account-accessibility-css]').textContent
    const landscape = mediaBlock(accountCss, '@media (max-height: 480px) {', /google-account-panel--title \{ width:/)
    expect(landscape).toContain(`width: ${TITLE_ACCOUNT_CARD_LANDSCAPE_WIDTH} !important;`)
    // 한 줄 카드 규칙이 가로 폰에도 걸린다.
    mediaBlock(accountCss, '@media (max-width: 480px), (max-height: 480px) {', /google-account-detail \{ display: none/)

    const cardWidth = cssPx(TITLE_ACCOUNT_CARD_LANDSCAPE_WIDTH, frameWidth)
    const logout = Array.from(doc.querySelectorAll('[data-account-title-card] button')).find((button) => button.textContent.trim() === '로그아웃')
    // 이름 칸 = 카드 − 테두리·패딩 13 − 아바타 22 − 간격 4 − 간격 6 − 로그아웃(min 58). 이름이 몇 글자는 보여야 한다.
    expect(cardWidth - 13 - 22 - 4 - 6 - cssPx(inlineStyle(logout)['min-width'], frameWidth)).toBeGreaterThanOrEqual(70)

    const titleCss = doc.querySelector('style[data-title-intro-css]').textContent
    const block = titleCss.slice(titleCss.indexOf('[data-title-account] [data-title-language]') - 200)
    const rowTwoTop = block.match(/\[data-title-account\] \[data-title-language\] \{ top: (max\([^;]+\)) !important; right: (max\([^;]+\)) !important; \}/)
    expect(rowTwoTop).not.toBeNull()
    expect(block).toMatch(/\[data-title-account\] \[data-title-contact\] \{ top: max\(74px/)
    const cardBottom = 14 + 44 + 3 + 3 + 4
    const rowTop = cssPx(rowTwoTop[1], frameWidth)
    expect(rowTop).toBeGreaterThanOrEqual(cardBottom + 4)
    // 언어 버튼(폭 72)이 문의하기(오른쪽 12 + 폭 72) 왼쪽에 겹치지 않고 앉는다.
    expect(cssPx(rowTwoTop[2], frameWidth)).toBeGreaterThanOrEqual(12 + 72 + 6)
    const boardTop = block.match(/\.title-content\.title-content--account \{ top: (calc\([^;]+\)) !important; \}/)
    expect(boardTop).not.toBeNull()
    expect(cssPx(boardTop[1], frameWidth)).toBeGreaterThanOrEqual(rowTop + 44 + 4)
  })

  it('uses the shared width constants and one-line ellipsis rules for the title card', () => {
    const doc = renderTitle()
    const card = doc.querySelector('[data-account-title-card]')
    expect(inlineStyle(card).width).toBe(TITLE_ACCOUNT_CARD_WIDTH)
    expect(narrowTitleCardWidth(doc)).toBe(TITLE_ACCOUNT_CARD_NARROW_WIDTH)
    const css = doc.querySelector('style[data-google-account-accessibility-css]').textContent
    expect(css).toMatch(/@media \(max-width: 480px\), \(max-height: 480px\) \{\s*\.google-account-panel\.google-account-panel--title strong,[\s\S]*?-webkit-line-clamp: 1 !important;/)
    // 데스크톱 프레임(≈506px)은 300px 상한 그대로라 모습이 같다.
    expect(cssPx(TITLE_ACCOUNT_CARD_WIDTH, 506)).toBe(300)
  })

  it('leaves the signed-out sticker and the non-title card untouched', () => {
    const signedOut = renderToStaticMarkup(
      <GoogleAccountPanelView compact status="signedOut" signingIn={false} onSignIn={() => {}} onSignOut={() => {}} />,
    )
    expect(signedOut).toContain('data-account-compact')
    expect(signedOut).not.toContain('data-account-title-card')
    expect(signedOut).not.toContain('google-account-panel--title')

    const bootstrapCard = renderToStaticMarkup(
      <GoogleAccountPanelView status="signedIn" user={{ uid: 'u1', displayName: 'Tester' }} signingIn={false} onSignIn={() => {}} onSignOut={() => {}} />,
    )
    expect(bootstrapCard).toContain('width:min(300px, calc(100% - 112px))')
    expect(bootstrapCard).not.toContain('data-account-title-card')
  })
})

function renderTitle() {
  const html = renderToStaticMarkup(<TitleScreen onEnterLobby={() => {}} />)
  const doc = document.implementation.createHTMLDocument('title')
  doc.body.innerHTML = html
  return doc
}

function mediaBlock(css, opener, mustMatch) {
  let from = 0
  for (;;) {
    const start = css.indexOf(opener, from)
    expect(start).toBeGreaterThanOrEqual(0)
    const next = css.indexOf('@media', start + 1)
    const block = css.slice(start, next < 0 ? undefined : next)
    if (mustMatch.test(block)) return block
    from = start + 1
  }
}

function narrowTitleCardWidth(doc) {
  const css = doc.querySelector('style[data-google-account-accessibility-css]').textContent
  const start = css.indexOf('@media (max-width: 360px) {')
  expect(start).toBeGreaterThanOrEqual(0)
  const block = css.slice(start, css.indexOf('@media', start + 1))
  const match = block.match(/\.google-account-panel\.google-account-panel--title \{\s*width: ([^;]+?) !important;/)
  expect(match).not.toBeNull()
  return match[1]
}

// SSR이 내보낸 style 속성을 그대로 읽는다(jsdom CSSOM은 min()/env()를 버릴 수 있다).
function inlineStyle(element) {
  const raw = element.getAttribute('style') || ''
  const out = {}
  for (const part of raw.split(';')) {
    const index = part.indexOf(':')
    if (index < 0) continue
    out[part.slice(0, index).trim()] = part.slice(index + 1).trim()
  }
  return out
}

// px / % / calc() / min() / max() / env() 만 쓰는 길이 식을 프레임 폭 기준 px로 계산한다(safe-area = 0).
function cssPx(value, frameWidth) {
  expect(typeof value).toBe('string')
  const expr = value
    .replace(/env\([^)]*\)/g, '0px')
    .replace(/(\d+(?:\.\d+)?)%/g, (_, pct) => `${(Number(pct) / 100) * frameWidth}px`)
    .replace(/calc\(/g, '(')
    .replace(/min\(/g, 'Math.min(')
    .replace(/max\(/g, 'Math.max(')
    .replace(/(\d+(?:\.\d+)?)px/g, '$1')
  expect(expr).toMatch(/^[\d\s+\-*/().,a-zA-Z]+$/)
  return Function(`return (${expr})`)()
}
