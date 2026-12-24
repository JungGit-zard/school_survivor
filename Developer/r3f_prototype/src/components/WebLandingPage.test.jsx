// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import WebLandingPage, { LANDING_FEATURE_VIDEO_URL, LANDING_HERO_VIDEO_URL } from './WebLandingPage.jsx'
import { LANDING_COPY, LANDING_LANGUAGES } from './webLandingCopy.js'
import webLandingSource from './WebLandingPage.jsx?raw'
import { WEB_BACKGROUND_THUMB_URLS, WEB_BACKGROUND_URLS, WEB_LANDING_ART_URLS, selectedWebBackgroundUrl } from '../lib/webBackgroundAssets.js'
import webBackgroundAssetsSource from '../lib/webBackgroundAssets.js?raw'
import { MEDIA_SITE_URL, getMediaSiteComicsUrl } from '../lib/mediaSite.js'

vi.mock('./TitleSceneCanvas.jsx', () => ({ default: ({ style }) => <div data-testid="title-scene-canvas" style={style} /> }))
vi.mock('../lib/firebaseBoard.js', () => ({ subscribeBoardPosts: (onData) => { onData([]); return () => {} } }))
vi.mock('./ZombieBoard.jsx', () => ({
  default: ({ open, onClose, copy }) => open ? (
    <section role="dialog" aria-label={copy.title} data-testid="zombie-board-mock">
      <button type="button" aria-label={copy.close} onClick={onClose}>close</button>
    </section>
  ) : null,
}))

function renderLanding() {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => root.render(<WebLandingPage />))
  return { container, unmount: () => act(() => { root.unmount(); container.remove() }) }
}

function setBrowserLanguages(languages) {
  Object.defineProperty(navigator, 'language', { configurable: true, value: languages[0] })
  Object.defineProperty(navigator, 'languages', { configurable: true, value: languages })
}

afterEach(() => {
  vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.innerHTML = ''
  delete navigator.language; delete navigator.languages
  window.history.replaceState(null, '', '/')
})

describe('WebLandingPage browser language default', () => {
  const gameHrefs = (container) => Array.from(container.querySelectorAll('a[href^="/game"]'), (link) => link.getAttribute('href'))

  it.each([
    [['en-US', 'en'], 'en'],
    [['ja-JP', 'ja'], 'ja'],
    [['ko-KR', 'ko'], 'ko'],
    [['fr-FR', 'fr'], 'en'],
    [['fr-FR', 'ja'], 'ja'],
    [['zh-TW'], 'zh-CN'],
    [['vi-VN'], 'vi'],
    [['id-ID'], 'id'],
  ])('with no ?lang, browser %j opens the homepage and the game in %s', (languages, expected) => {
    setBrowserLanguages(languages)
    window.history.replaceState(null, '', '/landing')
    const view = renderLanding()
    expect(view.container.querySelector('main.web-landing').getAttribute('lang')).toBe(expected)
    expect(view.container.querySelector('#web-landing-language').value).toBe(expected)
    const hrefs = gameHrefs(view.container)
    expect(hrefs.length).toBeGreaterThan(0)
    for (const href of hrefs) expect(href).toBe(`/game?lang=${expected}`)
    view.unmount()
  })

  it('lets an explicit ?lang beat the browser language', () => {
    setBrowserLanguages(['en-US', 'en'])
    window.history.replaceState(null, '', '/landing?lang=ko')
    const view = renderLanding()
    expect(view.container.querySelector('main.web-landing').getAttribute('lang')).toBe('ko')
    for (const href of gameHrefs(view.container)) expect(href).toBe('/game?lang=ko')
    view.unmount()
  })

  it('falls back to the browser language when ?lang is unsupported', () => {
    setBrowserLanguages(['ja-JP'])
    window.history.replaceState(null, '', '/landing?lang=xx')
    const view = renderLanding()
    expect(view.container.querySelector('main.web-landing').getAttribute('lang')).toBe('ja')
    view.unmount()
  })
})

describe('WebLandingPage', () => {
  // 아래 기존 테스트는 한국어 브라우저 기준이다(?lang 없으면 브라우저 언어를 따른다).
  beforeEach(() => setBrowserLanguages(['ko-KR', 'ko']))

  it('shows the sticky game link only after passing the hero actions and hides it when returning', () => {
    let onVisibility
    const disconnect = vi.fn()
    const observe = vi.fn()
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback) { onVisibility = callback }
      observe = observe
      disconnect = disconnect
    })
    const view = renderLanding()
    const sticky = () => view.container.querySelector('.web-landing__mobile-sticky-cta')
    expect(sticky()).toBeNull()
    expect(observe).toHaveBeenCalledWith(view.container.querySelector('.web-landing__hero-actions'))
    act(() => onVisibility([{ isIntersecting: false, boundingClientRect: { bottom: 900 } }]))
    expect(sticky()).toBeNull()
    act(() => onVisibility([{ isIntersecting: false, boundingClientRect: { bottom: -1 } }]))
    expect(sticky()?.getAttribute('href')).toBe('/game?lang=ko')
    act(() => onVisibility([{ isIntersecting: true, boundingClientRect: { bottom: 200 } }]))
    expect(sticky()).toBeNull()
    view.unmount()
    expect(disconnect).toHaveBeenCalledOnce()
  })
  it('keeps a 16:9 hero while the official homepage itself scrolls internally', () => {
    const view = renderLanding()
    const hero = view.container.querySelector('[data-testid="web-landing-stage"]')
    expect(webLandingSource).toContain('aspect-ratio:16 / 9')
    expect(hero.style.backgroundImage).toContain(selectedWebBackgroundUrl)
    expect(hero.style.backgroundSize).toBe('cover')
    expect(webLandingSource).toContain('height:100dvh')
    expect(webLandingSource).toContain('overflow-y:auto')
    expect(webLandingSource).toContain('scroll-margin-top: 76px')
    expect(webLandingSource).toContain('grid-template-rows: auto auto auto auto auto auto;')
    expect(webLandingSource).not.toContain('grid-template-rows: auto minmax(360px, 1fr)')
    expect(view.container.querySelector('#game-intro')).not.toBe(null)
    expect(view.container.querySelector('#media')).not.toBe(null)
    view.unmount()
  })

  it('uses the confirmed Korean hero copy by default, outlined Nanum Myeongjo title, and real game CTAs', () => {
    const view = renderLanding()
    const gameLinks = Array.from(view.container.querySelectorAll('a[href="/game?lang=ko"]'))
    const navCta = view.container.querySelector('.web-landing__nav-cta')
    const heroCta = view.container.querySelector('.web-landing__hero-actions .web-landing__cta')
    const languageSelect = view.container.querySelector('#web-landing-language')
    expect(languageSelect.value).toBe('ko')
    expect(Array.from(languageSelect.options, (option) => option.textContent)).toEqual(['한국어', 'English', '日本語', '简体中文', 'Tiếng Việt', 'Bahasa Indonesia'])
    expect(view.container.querySelector('h1').textContent).toBe('탈출! 좀비학교')
    expect(view.container.textContent).toContain('종이 울리기 전에 탈출하자')
    expect(view.container.textContent).toContain('3분 30초 동안 몰려오는 좀비를 버티고 열린 탈출구로 빠져나가라.')
    expect(view.container.textContent).toContain('8개 스테이지')
    expect(view.container.textContent).not.toContain('4개 스테이지')
    expect(gameLinks.length).toBeGreaterThanOrEqual(3)
    expect(navCta?.getAttribute('href')).toBe('/game?lang=ko')
    expect(heroCta?.getAttribute('href')).toBe('/game?lang=ko')
    expect(view.container.querySelector('.web-landing__mobile-cta')).toBeNull()
    expect(view.container.querySelector('.web-landing__nav-links a[href="/graphics-studio"]')).toBe(null)
    expect(webLandingSource).toContain("import '../assets/fonts/nanumMyeongjo.css'")
    expect(webLandingSource).toContain("font-family: 'Nanum Myeongjo', serif")
    expect(webLandingSource).toContain('-webkit-text-stroke: 2px #05070b')
    expect(webLandingSource).toContain('@media (max-width: 760px)')
    expect(webLandingSource).toContain('.web-landing__nav-cta {\n    display: none;')
    expect(webLandingSource).toContain('min-height: 44px')
    expect(webLandingSource).toContain('min-width: 44px')
    view.unmount()
  })

  it('renders five uniform hero actions and opens the localized free board dialog', () => {
    const view = renderLanding()
    const actions = Array.from(view.container.querySelectorAll('.web-landing__hero-actions a'))
    expect(actions).toHaveLength(5)
    expect(actions.map((action) => action.textContent)).toEqual(['웹에서 바로 플레이', '4컷 만화 보기', '음악 듣기', '동영상 보기', '자유게시판'])
    expect(actions.every((action) => action.classList.contains('web-landing__link'))).toBe(true)
    expect(view.container.querySelector('[data-testid="zombie-board-mock"]')).toBeNull()
    act(() => actions[4].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
    expect(view.container.querySelector('[data-testid="zombie-board-mock"]')?.getAttribute('aria-label')).toBe('🧟 좀비학교 자유게시판')
    act(() => view.container.querySelector('[aria-label="게시판 닫기"]').click())
    expect(view.container.querySelector('[data-testid="zombie-board-mock"]')).toBeNull()
    view.unmount()
  })

  it('switches every rendered homepage copy cluster and aria labels with no persistence', () => {
    const previousLang = document.documentElement.lang
    const view = renderLanding()
    const languageSelect = view.container.querySelector('#web-landing-language')
    expect(document.documentElement.lang).toBe('ko')
    act(() => {
      languageSelect.value = 'en'
      languageSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(view.container.querySelector('main').getAttribute('aria-label')).toBe('Escape! Zombie School official website')
    expect(document.documentElement.lang).toBe('en')
    expect(view.container.querySelector('.web-landing__brand').getAttribute('aria-label')).toBe('Escape! Zombie School home')
    expect(view.container.textContent).toContain('Escape before the bell rings')
    expect(view.container.textContent).toContain('Play Instantly Online')
    expect(view.container.textContent).toContain('8 stages')
    expect(view.container.textContent).toContain('School Background Preview')
    expect(view.container.textContent).not.toContain('종이 울리기 전에 탈출하자')
    expect(view.container.textContent).not.toContain('웹에서 바로 플레이')
    expect(view.container.textContent).not.toContain('학교 배경 미리보기')

    act(() => {
      languageSelect.value = 'ja'
      languageSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(view.container.textContent).toContain('チャイムが鳴る前に脱出しよう')
    expect(document.documentElement.lang).toBe('ja')
    expect(view.container.textContent).toContain('8つのステージ')
    expect(view.container.querySelector('.web-landing__media-controls').getAttribute('aria-label')).toBe('公式メディアを選択')

    act(() => {
      languageSelect.value = 'zh-CN'
      languageSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(view.container.querySelector('main').getAttribute('aria-label')).toBe('《逃出！僵尸学校》官方网站')
    expect(document.documentElement.lang).toBe('zh-CN')
    expect(view.container.textContent).toContain('在上课铃响起前逃出去')
    expect(view.container.textContent).toContain('8 个关卡')
    expect(view.container.querySelector('.web-landing__media-controls').getAttribute('aria-label')).toBe('选择官方媒体')

    act(() => {
      languageSelect.value = 'vi'
      languageSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(view.container.textContent).toContain('Thoát ra trước khi chuông reo')
    expect(document.documentElement.lang).toBe('vi')
    expect(view.container.textContent).toContain('8 màn chơi')
    expect(view.container.querySelector('.web-landing__final-cta a').textContent).toBe('Bắt đầu chơi')

    act(() => {
      languageSelect.value = 'id'
      languageSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(view.container.querySelector('main').getAttribute('aria-label')).toBe('Situs resmi Escape! Zombie School')
    expect(document.documentElement.lang).toBe('id')
    expect(view.container.textContent).toContain('Kabur sebelum bel berbunyi')
    expect(view.container.textContent).toContain('8 stage')
    expect(view.container.querySelector('.web-landing__final-cta a').textContent).toBe('Mulai Game')
    expect(webLandingSource).not.toContain('localStorage')
    expect(webLandingSource).not.toContain('sessionStorage')
    view.unmount()
    expect(document.documentElement.lang).toBe(previousLang)
  })

  it('keeps all six locale copy objects complete and renders their main labels without missing keys', () => {
    const expectedCodes = ['ko', 'en', 'ja', 'zh-CN', 'vi', 'id']
    expect(LANDING_LANGUAGES.map((language) => language.code)).toEqual(expectedCodes)
    expect(LANDING_LANGUAGES.map((language) => language.label)).toEqual(['한국어', 'English', '日本語', '简体中文', 'Tiếng Việt', 'Bahasa Indonesia'])
    const collectShape = (value) => {
      if (Array.isArray(value)) return value.map((item) => collectShape(item))
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, collectShape(item)]))
      return typeof value
    }
    const baseShape = collectShape(LANDING_COPY.ko)
    expectedCodes.forEach((code) => expect(collectShape(LANDING_COPY[code])).toEqual(baseShape))

    const view = renderLanding()
    const languageSelect = view.container.querySelector('#web-landing-language')
    expectedCodes.forEach((code) => {
      const copy = LANDING_COPY[code]
      act(() => {
        languageSelect.value = code
        languageSelect.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(view.container.querySelector('main').getAttribute('aria-label')).toBe(copy.homeAria)
      expect(view.container.querySelector('#web-landing-language').getAttribute('aria-label')).toBe(copy.languageLabel)
      expect(view.container.textContent).toContain(copy.headline)
      expect(view.container.textContent).toContain(copy.playWeb)
      act(() => view.container.querySelectorAll('.web-landing__media-controls button')[0].click())
      expect(view.container.textContent).toContain(copy.musicTitle)
      expect(view.container.textContent).toContain(copy.musicIdle)
      act(() => view.container.querySelectorAll('.web-landing__media-controls button')[1].click())
      expect(view.container.textContent).toContain(copy.noVideo)
      expect(view.container.textContent).toContain(copy.videos[0])
    })
    view.unmount()
  })

  it('keeps the three media panels collapsed until their single-row controls are selected', () => {
    const view = renderLanding()
    expect(LANDING_HERO_VIDEO_URL).toBe('')
    expect(LANDING_FEATURE_VIDEO_URL).toBe('')
    expect(view.container.querySelector('.web-landing__hero-video')).toBe(null)
    expect(view.container.querySelector('.web-landing__feature-video')).toBe(null)
    const controls = view.container.querySelectorAll('.web-landing__media-controls button')
    expect(controls).toHaveLength(2)
    expect(Array.from(controls, (button) => button.textContent)).toEqual(['음악 듣기', '동영상 보기'])
    expect(view.container.querySelector('.web-landing__media-controls a.web-landing__media-link')?.textContent).toContain('만화 보기')
    expect(webLandingSource).toContain('grid-template-columns: repeat(3, minmax(0, 1fr))')
    expect(view.container.querySelector('#comics')).toBe(null)
    expect(view.container.querySelector('#music')).toBe(null)
    expect(view.container.querySelector('#videos')).toBe(null)
    expect(Array.from(controls, (button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'false'])
    act(() => controls[1].click())
    expect(view.container.querySelector('#videos')).not.toBe(null)
    expect(view.container.querySelector('#music')).toBe(null)
    expect(view.container.textContent).toContain('아직 영상이 없습니다')
    expect(view.container.querySelectorAll('.web-landing__video-card img[loading="lazy"]')).toHaveLength(3)
    expect(view.container.querySelectorAll('img.web-landing__gallery-item[loading="lazy"][decoding="async"]')).toHaveLength(WEB_BACKGROUND_THUMB_URLS.length)
    WEB_BACKGROUND_THUMB_URLS.forEach((url) => expect(view.container.innerHTML).toContain(url))
    Object.values(WEB_LANDING_ART_URLS).forEach((url) => expect(view.container.innerHTML).toContain(url))
    expect(view.container.querySelectorAll('.web-landing__info-card img[loading="lazy"][decoding="async"]')).toHaveLength(3)
    expect(webLandingSource).toContain('web-landing__mobile-sticky-cta')
    expect(webLandingSource).toContain('position: sticky')
    expect(view.container.querySelector('#news')).not.toBe(null)
    expect(view.container.querySelector('[data-testid="title-scene-canvas"]').style.pointerEvents).toBe('none')
    expect(webLandingSource).toContain('prefers-reduced-motion:reduce')
    expect(webLandingSource).toContain('본문으로 건너뛰기')
    view.unmount()
  })

  it('serves no comic images in the game app and only links out to the separate media site', () => {
    const view = renderLanding()
    const comicLinks = Array.from(view.container.querySelectorAll(`a[href="${getMediaSiteComicsUrl('ko')}"]`))
    expect(comicLinks).toHaveLength(3)
    comicLinks.forEach((link) => {
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toBe('noopener')
      expect(link.querySelector('img')).toBe(null)
    })
    expect(view.container.querySelector('.web-landing__nav-links a[href^="https://"]')?.textContent).toBe('4컷 만화 보기')
    expect(getMediaSiteComicsUrl('ko').startsWith(MEDIA_SITE_URL)).toBe(true)
    expect(new URL(MEDIA_SITE_URL).hostname).not.toBe('escapezombie.com')
    act(() => comicLinks[0].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
    expect(view.container.querySelector('[role="dialog"]')).toBe(null)
    expect(view.container.querySelector('a[href="#comics"]')).toBe(null)
    expect(webLandingSource).toContain('web-landing__mobile-sticky-cta')
    const imageSources = Array.from(view.container.querySelectorAll('img'), (image) => image.getAttribute('src'))
    imageSources.forEach((src) => expect(src).not.toMatch(/comic/i))
    for (const source of [webLandingSource, webBackgroundAssetsSource]) {
      expect(source).not.toMatch(/web-comics|\/comics\/|backlog-20261015|COMIC_EPISODES|comic-viewer/)
      expect(source).not.toContain('assets.web.app')
      expect(source).not.toMatch(/\.png['"]/)
    }
    view.unmount()
  })

  it('points the comic link at the media site in the selected language', () => {
    const view = renderLanding()
    const languageSelect = view.container.querySelector('#web-landing-language')
    for (const language of ['ko', 'en', 'ja', 'vi']) {
      act(() => {
        languageSelect.value = language
        languageSelect.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(view.container.querySelector('.web-landing__media-link').getAttribute('href')).toBe(getMediaSiteComicsUrl(language))
      expect(view.container.querySelector('.web-landing__nav-link[target="_blank"]').getAttribute('href')).toBe(`${MEDIA_SITE_URL}?lang=${language}`)
    }
    view.unmount()
  })

  it('passes the selected language to every game link and shows localized privacy/terms footer links', () => {
    const view = renderLanding()
    const languageSelect = view.container.querySelector('#web-landing-language')
    for (const language of ['ko', 'en', 'ja', 'vi']) {
      act(() => {
        languageSelect.value = language
        languageSelect.dispatchEvent(new Event('change', { bubbles: true }))
      })
      const gameLinks = [...view.container.querySelectorAll('a[href^="/game"]')]
      expect(gameLinks.length).toBeGreaterThanOrEqual(3)
      for (const link of gameLinks) expect(link.getAttribute('href')).toBe(`/game?lang=${language}`)
      const legal = view.container.querySelector('.web-landing__footer .web-landing__legal')
      expect(legal.querySelector('a[href="/privacy.html"]').textContent).toBe(LANDING_COPY[language].privacy)
      expect(legal.querySelector('a[href="/terms.html"]').textContent).toBe(LANDING_COPY[language].terms)
    }
    for (const copy of Object.values(LANDING_COPY)) {
      expect(copy.privacy && copy.terms && copy.legalAria).toBeTruthy()
    }
    view.unmount()
  })

  it('bundles local WebP landing art and loads every content image lazily', () => {
    const view = renderLanding()
    ;[...WEB_BACKGROUND_URLS, ...WEB_BACKGROUND_THUMB_URLS, ...Object.values(WEB_LANDING_ART_URLS)].forEach((url) => {
      expect(url).toMatch(/\.webp$/)
      expect(url).not.toMatch(/^https?:/)
    })
    expect(WEB_BACKGROUND_URLS).toContain(selectedWebBackgroundUrl)
    const eagerImages = Array.from(view.container.querySelectorAll('img')).filter((image) => image.getAttribute('loading') !== 'lazy')
    expect(eagerImages).toHaveLength(0)
    expect(view.container.querySelectorAll('[style*="background-image"]')).toHaveLength(1)
    view.unmount()
  })

  it('keeps all reveal sections visible by default and enables native scroll motion only when allowed', () => {
    const view = renderLanding()
    expect(view.container.querySelectorAll('[data-reveal]').length).toBeGreaterThan(6)
    expect(webLandingSource).toContain('@supports (animation-timeline: view())')
    expect(webLandingSource).toContain('animation-timeline: view()')
    expect(webLandingSource).toContain('@media (prefers-reduced-motion: no-preference)')
    expect(webLandingSource).toContain('@media (prefers-reduced-motion: reduce)')
    expect(webLandingSource).toContain('animation: none !important')
    view.unmount()
  })

  it('adds an accessible manual music player using only the existing locked title BGM source', () => {
    const view = renderLanding()
    act(() => view.container.querySelectorAll('.web-landing__media-controls button')[0].click())
    const player = view.container.querySelector('audio')
    const musicButton = view.container.querySelector('.web-landing__music-button')
    expect(view.container.querySelector('#music')).not.toBe(null)
    expect(player).not.toBe(null)
    expect(player.getAttribute('src')).toBe('https://music.escapezombie.com/zombie_openning.mp3')
    expect(player.querySelector('source').getAttribute('src')).toBe('https://music.escapezombie.com/zombie_openning.mp3')
    expect(webLandingSource).not.toContain('assets/audio/')
    expect(player.hasAttribute('controls')).toBe(false)
    expect(player.getAttribute('preload')).toBe('metadata')
    expect(player.hasAttribute('loop')).toBe(true)
    expect(player.hasAttribute('autoplay')).toBe(false)
    expect(musicButton.getAttribute('aria-pressed')).toBe('false')
    expect(musicButton.textContent).toContain('재생')
    expect(view.container.textContent).toContain('재생을 누르면 시작합니다')
    expect(webLandingSource).not.toContain('localStorage')
    expect(webLandingSource).not.toContain('sessionStorage')
    expect(webLandingSource).toMatch(/\.web-landing__hero-video\s*\{\s*position: absolute;/)
    expect(webLandingSource).toMatch(/\.web-landing__hero-shell\s*\{\s*position: relative;/)
    expect(webLandingSource).not.toMatch(/\.web-landing__hero-video\s*\{[^}]*position: (fixed|sticky)/)
    view.unmount()
  })

  it('opens the matching collapsed panel from the existing music and video links', () => {
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    const view = renderLanding()
    const links = view.container.querySelectorAll('.web-landing__nav-links a[href="#music"], .web-landing__nav-links a[href="#videos"]')
    expect(links).toHaveLength(2)
    act(() => links[0].click())
    expect(view.container.querySelector('#music')).not.toBe(null)
    act(() => links[1].click())
    expect(view.container.querySelector('#videos')).not.toBe(null)
    expect(view.container.querySelector('#music')).toBe(null)
    expect(pause).toHaveBeenCalled()
    expect(webLandingSource).toContain("document.getElementById('media')?.scrollIntoView?.({ block: 'start' })")
    expect(webLandingSource).toContain('#media {\n  scroll-margin-top: 76px;')
    expect(webLandingSource).not.toContain('activeMediaRef.current?.scrollIntoView')
    view.unmount()
  })

  it('locks the official landing palette to white with clear blue and purple accents', () => {
    expect(webLandingSource).toContain('#2563EB')
    expect(webLandingSource).toContain('#7C3AED')
    expect(webLandingSource).toContain('#16A34A')
    expect(webLandingSource).toContain('#FFFFFF')
    expect(webLandingSource).toContain('#F6F8FF')
    expect(webLandingSource).toContain('#172033')
    expect(webLandingSource).toContain('linear-gradient(135deg, #2563EB 0%, #7C3AED 100%)')
    expect(webLandingSource).toContain('justify-content: flex-start;')
    expect(webLandingSource).not.toContain('#74bda9')
    expect(webLandingSource).not.toContain('#b9e2d6')
    expect(webLandingSource).not.toContain('#ff6a1a')
    expect(webLandingSource).not.toContain('#ff7a1a')
    expect(webLandingSource).not.toContain('#ff4b1f')
  })

})
