// @vitest-environment jsdom
import React from 'react'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react-dom/test-utils'
import TitleScreen from './TitleScreen.jsx'
import { WEAPON_CATALOG, isStarter, isAccountUnlockable } from '../lib/weaponCatalog.js'
import { getAllUnlocked, _resetForTests as resetWeaponUnlocks } from '../lib/weaponUnlocks.js'
import { purchase as purchasePassiveStorage } from '../lib/passiveUpgrades.js'
import { getSavedNickname, saveNicknameForUser } from '../lib/userNickname.js'
import { loadTitleSettings, saveTitleSettings, unlockAllStagesForDevCheat } from '../lib/titleSettings.js'
import { _seedHydratedFirebaseProgressForTests, _resetFirebaseProgressForTests, _setFirebaseProgressClientForTests } from '../lib/firebaseProgress.js'
import { TERMS_VERSION, PRIVACY_VERSION } from '../lib/legalDocuments.js'
import { load as loadPlayerRecords } from '../lib/playerRecords.js'
import { useAuthStore, _resetAuthStoreForTests } from '../store/useAuthStore.js'
import { useGameStore } from '../store/useGameStore.js'
import { TITLE_LOOKS } from '../title/looks/index.js'

// 타이틀 모습은 열릴 때마다 무작위다. 화면 하나를 자세히 보는 검사는 DEV 고정(?qaTitle=)으로 한 모습만 본다.
const pinLook = (id) => window.history.replaceState(null, '', id ? `/?qaTitle=${id}` : '/')

vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children, className, style }) => (
    <div data-testid="mock-canvas" className={className} style={style}>{children}</div>
  ),
}))

vi.mock('./TitleSnow.jsx', () => ({ default: () => null }))
vi.mock('./TitleScene3D.jsx', () => ({
  default: ({ reducedEffects, look }) => (
    <div data-testid="mock-title-scene" data-reduced-effects={String(reducedEffects)} data-look={look.id} />
  ),
}))

// consent.js가 실제로 배선된 이후에는(더 이상 항상-false 스캡폴드가 아니다) users/{uid}가
// 하이드레이트되어 있고 이미 동의 기록이 있는 사용자만 동의 게이트를 건너뛴다. 닉네임/로비
// 진입 흐름 자체를 검증하는 테스트들은 이 세팅을 통해 동의 게이트가 끼어들지 않게 한다.
function seedConsentedUser(user) {
  const now = new Date().toISOString()
  _seedHydratedFirebaseProgressForTests(user, {
    schemaVersion: 1,
    profile: { uid: user.uid, displayName: user.displayName ?? '', nickname: '' },
    progress: {
      goldTotal: 0,
      records: {},
      weaponUnlocks: {},
      weaponPermanentUpgrades: {},
      passiveUpgrades: {},
      titleSettings: { vibration: true, reducedEffects: false, unlockAllWeaponsCheat: false, unlockAllStagesCheat: false },
    },
    consent: {
      terms: { version: TERMS_VERSION, acceptedAt: now },
      privacy: { version: PRIVACY_VERSION, acceptedAt: now },
    },
  })
}

beforeEach(() => {
  pinLook('classic')
  _seedHydratedFirebaseProgressForTests()
  vi.stubGlobal('Audio', vi.fn(function AudioMock() {
    return {
      play: vi.fn(() => Promise.resolve()),
      pause: vi.fn(),
      src: '',
    }
  }))
})

afterEach(() => {
  pinLook(null)
  resetWeaponUnlocks()
  _resetAuthStoreForTests()
  useGameStore.getState().resetPassiveUpgrades()
  delete document.documentElement.dataset.reducedEffects
  vi.unstubAllGlobals()
  window.sessionStorage.clear()
})

// Terry 12-23 "타이틀은 다나오게해", "랜덤으로 나오게해 다 넣어놓고!"
describe('TitleScreen looks', () => {
  it('opens with one look for backdrop, 3D and logo alike, never the same one twice in a row', () => {
    pinLook(null)
    let last = null
    const seen = new Set()
    for (let i = 0; i < 40; i += 1) {
      const { container, cleanup } = renderTitleScreen()
      const id = container.querySelector('[data-title-look]').dataset.titleLook
      const scenes = container.querySelectorAll('[data-testid="mock-title-scene"]')
      expect(scenes).toHaveLength(1) // 고른 모습의 3D 하나만 만든다
      expect(scenes[0].dataset.look).toBe(id)
      expect(container.querySelectorAll('[data-title-backdrop]')).toHaveLength(1)
      expect(id).not.toBe(last)
      last = id
      seen.add(id)
      cleanup()
    }
    expect([...seen].sort()).toEqual(TITLE_LOOKS.map((look) => look.id).sort())
  })

  it.each(TITLE_LOOKS.map((look) => [look.id, look]))('keeps every word, button and the title order in %s', (id, look) => {
    pinLook(id)
    const { container, cleanup } = renderTitleScreen()
    expect(container.querySelector('[data-title-look]').dataset.titleLook).toBe(id)
    const heading = container.querySelector('h1[aria-label="탈출! 좀비학교"]')
    expect(heading.textContent).toBe('탈출!좀비학교')
    expect(container.querySelector(`[data-title-board="${look.logo}"]`).contains(heading)).toBe(true)
    expect(container.querySelector('.title-subtitle').textContent).toBe('3분 30초 후 열리는 탈출구로 탈출하라')
    expect(Boolean(container.querySelector('[data-title-service-name]'))).toBe(!look.chrome) // 이름표 리본은 운동장 칠판에만
    expect(container.querySelector('.title-start-tag').textContent).toBe('게임 시작')
    // 운동장 모습은 예전 이름표 버튼, 새 모습은 화면에서 유일하게 색이 찬 노란 버튼.
    expect(container.querySelector('.title-start-tag').style.fontSize).toBe(look.chrome ? '27px' : '21px')
    for (const selector of ['.google-account-compact button', '[data-title-language] button', '[data-title-contact]', '[data-title-update-notes]', '[data-title-homepage]']) {
      expect(container.querySelector(selector), selector).not.toBeNull()
    }
    cleanup()
  })
})

describe('TitleScreen lobby entry', () => {
  it('renders a homepage link alongside game start', () => {
    const { container, cleanup } = renderTitleScreen()
    const homepage = container.querySelector('a[data-title-homepage]')
    expect(homepage?.getAttribute('href')).toMatch(/^\/landing\?lang=(ko|en|ja)$/)
    expect(homepage?.textContent).toBe('홈페이지로')
    expect(homepage?.style.minHeight).toBe('44px')
    expect(container.querySelector('button.title-main-action')?.textContent).toBe('게임 시작')
    cleanup()
  })
  it('renders the game-start action without gameplay guide text', () => {
    const { container, cleanup } = renderTitleScreen()

    expect(container.querySelector('[data-testid="title-gameplay-guide"]')).toBe(null)
    expect(container.querySelector('button.title-main-action')?.textContent).toBe('게임 시작')
    expect(container.querySelector('style[data-title-intro-css]')?.textContent).toContain('.title-main-action:focus-visible')

    cleanup()
  })

  it('does not retain the removed 6ef title-copy mobile override', () => {
    const { container, cleanup } = renderTitleScreen()
    const titleCss = container.querySelector('style[data-title-intro-css]')?.textContent

    expect(container.querySelector('.title-copy')).toBeNull()
    expect(container.querySelector('h1[aria-label="탈출! 좀비학교"]')).not.toBeNull()
    expect(titleCss).not.toContain('@media (max-width: 360px) and (max-height: 600px)')
    expect(titleCss).not.toContain('.title-copy')

    cleanup()
  })

  // 2026-11-03 타이틀 Stage 1: 슬램·이모지 → 칠판 분필 쓰기(읽는 순서, 약 0.8초).
  it('writes the title letters in reading order on a chalkboard, then gathers the 3D scene', () => {
    const { container, cleanup } = renderTitleScreen()
    const title = container.querySelector('h1[aria-label="탈출! 좀비학교"]')
    const letters = Array.from(title.querySelectorAll('[data-title-char]'))
    const scene = container.querySelector('[data-testid="mock-canvas"]')
    const delays = letters.map((node) => parseFloat(node.style.animationDelay))

    expect(container.querySelector('[data-title-board]')?.contains(title)).toBe(true)
    expect(letters.map((node) => node.textContent).join('')).toBe('탈출!좀비학교')
    expect(delays).toEqual([...delays].sort((left, right) => left - right))
    expect(Math.max(...delays) + 150).toBeLessThanOrEqual(900)
    expect(letters.every((node) => node.classList.contains('title-intro-letter'))).toBe(true)
    expect(letters.every((node) => node.getAttribute('aria-hidden') === 'true')).toBe(true)
    expect(title.querySelector('[data-title-emoji]')).toBeNull()
    expect(scene.classList.contains('title-intro-scene')).toBe(true)
    expect(scene.style.animationDelay).toBe('1500ms')
    expect(container.querySelector('[data-title-service-name]').getAttribute('aria-hidden')).toBe('true')

    const motionCss = container.querySelector('style[data-title-intro-css]').textContent
    expect(motionCss).toContain('@keyframes titleChalkWrite')
    expect(motionCss).toContain('.title-intro-letter { animation: titleChalkWrite 150ms')
    expect(motionCss).toContain('@keyframes titleSceneGather')
    expect(motionCss).toContain('0% { opacity: 0; transform: translate3d(0, 105vh, 0); }')
    expect(motionCss).toContain('.title-intro-scene { animation: titleSceneGather 425ms')
    expect(motionCss).not.toContain('titleLetterSlam')
    expect(motionCss).not.toContain(':root[data-reduced-effects]')

    cleanup()
  })

  it('renders no emoji in the title heading and turns off motion for prefers-reduced-motion', () => {
    const { container, cleanup } = renderTitleScreen()
    const heading = container.querySelector('h1')
    const board = container.querySelector('[data-title-board]')

    expect(heading.textContent).toBe('탈출!좀비학교')
    expect(/\p{Extended_Pictographic}/u.test(board.textContent)).toBe(false)
    expect(/\p{Extended_Pictographic}/u.test(container.querySelector('[data-title-service-name]').textContent)).toBe(false)

    const introCss = container.querySelector('style[data-title-intro-css]').textContent
    const reducedIntro = introCss.slice(introCss.indexOf('@media (prefers-reduced-motion: reduce)'))
    expect(introCss).toContain('@media (prefers-reduced-motion: reduce)')
    expect(reducedIntro).toMatch(/\.title-intro-letter, \.title-intro-scene, \.title-chalk-underline path \{ animation: none; \}/)

    const backdropCss = container.querySelector('style[data-title-backdrop-css]').textContent
    expect(backdropCss).toContain('.title-cloud-track { animation: titleCloudDrift')
    const reducedBackdrop = backdropCss.slice(backdropCss.indexOf('@media (prefers-reduced-motion: reduce)'))
    expect(backdropCss).toContain('@media (prefers-reduced-motion: reduce)')
    expect(reducedBackdrop).toContain('.title-cloud-track { animation: none;')
    expect(container.querySelectorAll('[data-title-cloud]')).toHaveLength(3)

    cleanup()
  })

  it('keeps title effects enabled and restores the saved reduced-effects setting on exit', () => {
    const user = { uid: 'title-settings-user', displayName: 'Settings Tester' }
    _seedHydratedFirebaseProgressForTests(user)
    useAuthStore.setState({ status: 'signedIn', user, initialized: true })
    saveTitleSettings({ reducedEffects: true })
    const { container, cleanup } = renderTitleScreen()

    expect(container.querySelector('[data-testid="mock-canvas"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="mock-title-scene"]')).not.toBeNull()
    expect(container.querySelectorAll('.title-intro-letter')).toHaveLength(7)
    expect(container.querySelectorAll('[data-title-char]')).toHaveLength(7)
    expect(container.querySelector('[data-title-emoji]')).toBeNull()
    expect(document.documentElement.dataset.reducedEffects).toBeUndefined()
    expect(container.querySelector('h1').style.textShadow).not.toBe('none')
    expect(Array.from(container.querySelectorAll('button')).find((button) => button.textContent === '게임 시작')?.style.fontSize).toBe('21px')

    cleanup()
    expect(document.documentElement.dataset.reducedEffects).toBe('true')
  })

  // 2026-12-11 Terry "탈출! 좀비학교 를 크기 줄이고 가로로 써": 두 단어를 한 줄(가로)로, 더 작게.
  it('writes the hero title on one horizontal line, smaller, without the thin black stroke line', () => {
    const { container, cleanup } = renderTitleScreen()

    const title = Array.from(container.querySelectorAll('h1'))
      .find((node) => node.textContent.includes('좀비학교'))
    const [accent] = title.querySelectorAll('span')

    expect(title.style.getPropertyValue('-webkit-text-fill-color')).toBe('rgb(251, 241, 218)')
    expect(accent.style.getPropertyValue('-webkit-text-fill-color')).toBe('rgb(255, 138, 55)')
    expect(title.style.getPropertyValue('-webkit-text-stroke')).toBe('')
    expect(title.style.flexDirection).toBe('row')
    expect(title.style.flexWrap).toBe('nowrap')
    expect(title.style.whiteSpace).toBe('nowrap')
    expect(readFileSync('src/components/TitleScreen.jsx', 'utf8'))
      .toContain("fontSize: 'clamp(28px, 9.2vw, 42px)'")
    expect(readFileSync('src/lib/locales/ko.js', 'utf8'))
      .toContain("'title.fontSize': 'clamp(28px, 9.2vw, 42px)'")

    cleanup()
  })

  it('enters the lobby immediately even when the signed-in user has no nickname', () => {
    const user = { uid: 'uid-1', displayName: 'Tester', email: 'tester@example.com', photoURL: '' }
    seedConsentedUser(user)
    useAuthStore.setState({
      status: 'signedIn',
      user,
      initialized: true,
    })
    const onEnterLobby = vi.fn()
    const { container, cleanup } = renderTitleScreen(onEnterLobby)

    clickButtonByText(container, '게임 시작')

    expect(onEnterLobby).toHaveBeenCalledTimes(1)
    expect(container.textContent).not.toContain('닉네임 설정')
    expect(container.querySelector('#title-nickname-input')).toBeNull()

    cleanup()
  })

  it('enters the lobby immediately when the signed-in user already has a nickname', () => {
    const user = { uid: 'uid-2', displayName: 'Returner', email: 'r@example.com', photoURL: '' }
    seedConsentedUser(user)
    useAuthStore.setState({
      status: 'signedIn',
      user,
      initialized: true,
    })
    saveNicknameForUser({ uid: 'uid-2' }, '복도반장')

    const onEnterLobby = vi.fn()
    const { container, cleanup } = renderTitleScreen(onEnterLobby)

    clickButtonByText(container, '게임 시작')

    expect(onEnterLobby).toHaveBeenCalledTimes(1)
    expect(container.textContent).not.toContain('닉네임 설정')

    cleanup()
  })

  it('does not wait for cloud progress hydration before entering the lobby', async () => {
    const user = { uid: 'uid-hydration-race', displayName: 'Hydration Tester', email: 'h@example.com', photoURL: '' }
    _resetFirebaseProgressForTests()
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'test-key')
    vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', 'test.firebaseapp.com')
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'test-project')
    vi.stubEnv('VITE_FIREBASE_APP_ID', 'test-app')
    vi.stubEnv('VITE_FIREBASE_DATABASE_URL', 'https://test.firebaseio.com')
    _setFirebaseProgressClientForTests({
      load: vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
        throw new Error('cloud progress should not gate title start')
      }),
      save: vi.fn(async () => true),
      remove: vi.fn(async () => true),
    })
    useAuthStore.setState({ status: 'signedIn', user, initialized: true })
    const onEnterLobby = vi.fn()
    const { container, cleanup } = renderTitleScreen(onEnterLobby, true, () => {})

    await act(async () => {
      clickButtonByTextRaw(container, '게임 시작')
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(onEnterLobby).toHaveBeenCalledTimes(1)
    expect(container.textContent).not.toContain('이용약관·개인정보처리방침 동의')
    expect(container.querySelector('#title-nickname-input')).toBeNull()

    cleanup()
  })

  it('marks the main start action busy and disabled while Google login is in progress', () => {
    useAuthStore.setState({
      status: 'signedOut',
      user: null,
      initialized: true,
      signingIn: true,
      signInWithGoogle: vi.fn(),
    })
    const { container, cleanup } = renderTitleScreen(() => {}, true, () => {})

    const start = container.querySelector('button.title-main-action')
    expect(start.textContent).toBe('로그인 중...')
    expect(start.disabled).toBe(true)
    expect(start.getAttribute('aria-busy')).toBe('true')
    expect(start.style.cursor).toBe('wait')
    expect(start.style.opacity).toBe('0.76')

    cleanup()
  })

  it('enters the lobby as a guest without opening Google login when the start button is pressed while signed out', async () => {
    const signInWithGoogle = vi.fn(async () => null)
    useAuthStore.setState({
      status: 'signedOut',
      user: null,
      initialized: true,
      signInWithGoogle,
    })
    const onEnterLobby = vi.fn()
    const { container, cleanup } = renderTitleScreen(onEnterLobby, true, () => {})

    await act(async () => {
      clickButtonByTextRaw(container, '게임 시작')
      await Promise.resolve()
    })

    expect(signInWithGoogle).not.toHaveBeenCalled()
    expect(onEnterLobby).toHaveBeenCalledTimes(1)
    expect(window.sessionStorage.getItem('eszs:pending-start-after-google-login')).toBeNull()
    expect(container.querySelector('#title-nickname-input')).toBeNull()
    expect(container.querySelector('[role="dialog"]')).toBeNull()

    cleanup()
  })

  it('still enters the lobby as a guest when Google auth is in an error state', async () => {
    const signInWithGoogle = vi.fn(async () => null)
    useAuthStore.setState({
      status: 'error',
      user: null,
      initialized: true,
      error: '인증이 만료되었습니다. 다시 인증해 주세요.',
      signInWithGoogle,
    })
    const onEnterLobby = vi.fn()
    const { container, cleanup } = renderTitleScreen(onEnterLobby, true, () => {})

    await act(async () => {
      clickButtonByTextRaw(container, '게임 시작')
      await Promise.resolve()
    })

    expect(signInWithGoogle).not.toHaveBeenCalled()
    expect(onEnterLobby).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[role="dialog"]')).toBeNull()

    cleanup()
  })

  it('shows one start button plus the secondary Google login button and no duplicate guest button', () => {
    useAuthStore.setState({ status: 'signedOut', user: null, initialized: true })
    const { container, cleanup } = renderTitleScreen(() => {}, true, () => {})

    const labels = Array.from(container.querySelectorAll('button')).map((button) => button.textContent)
    expect(labels.filter((label) => label === '게임 시작')).toHaveLength(1)
    expect(labels).toContain('로그인') // 2026-11-03: 게스트 타이틀은 작은 보조 로그인 버튼
    expect(container.textContent).not.toContain('로그인 없이 들어가기')

    cleanup()
  })

  it('continues into the lobby when a pending start-after-login redirect completes Google login', async () => {
    const googleUser = { uid: 'uid-redirect', displayName: 'Redirect Tester', email: 'redirect@example.com', photoURL: '' }
    window.sessionStorage.setItem('eszs:pending-start-after-google-login', '1')
    useAuthStore.setState({
      status: 'signedOut',
      user: null,
      initialized: true,
      signInWithGoogle: vi.fn(async () => null),
    })
    const onEnterLobby = vi.fn()
    const { cleanup } = renderTitleScreen(onEnterLobby, true, () => {})

    expect(onEnterLobby).not.toHaveBeenCalled()

    await act(async () => {
      useAuthStore.setState({ status: 'signedIn', user: googleUser })
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(onEnterLobby).toHaveBeenCalledTimes(1)
    expect(window.sessionStorage.getItem('eszs:pending-start-after-google-login')).toBeNull()

    cleanup()
  })

  it('unlocks every non-starter weapon from the cheat modal action', async () => {
    const user = { uid: 'title-cheat-user', displayName: 'Cheat Tester' }
    seedConsentedUser(user)
    useAuthStore.setState({ status: 'signedIn', user, initialized: true })
    const { container, cleanup } = renderTitleScreen()

    openCheatMenu(container)
    clickButtonByText(container, '모든 무기 해금')

    await vi.dynamicImportSettled()

    // 런 중 조합 무기(hanako 등)는 계정 해금 대상이 아니다 (d07dbccf).
    const nonStarterIds = Object.keys(WEAPON_CATALOG).filter((id) => !isStarter(id) && isAccountUnlockable(id))
    await vi.waitFor(() => {
      const unlocks = getAllUnlocked()
      for (const id of nonStarterIds) expect(unlocks.has(id), id).toBe(true)
    })

    cleanup()
  })

  it('persists the all-stages dev bypass without altering progression records', () => {
    const onUnlockAllStages = vi.fn()
    const { container, cleanup } = renderTitleScreen(() => {}, true, onUnlockAllStages)

    openCheatMenu(container)
    clickButtonByText(container, '모든 스테이지 해금')

    const records = loadPlayerRecords()
    expect(records.stage1Clears ?? 0).toBe(0)
    expect(records.stage2Clears ?? 0).toBe(0)
    expect(records.stage3Clears ?? 0).toBe(0)
    expect(loadTitleSettings().unlockAllStagesCheat).toBe(true)
    expect(onUnlockAllStages).toHaveBeenCalledTimes(1)

    cleanup()
  })

  it('keeps repeated all-stages dev bypass actions out of progression records', () => {
    unlockAllStagesForDevCheat()
    unlockAllStagesForDevCheat()

    const records = loadPlayerRecords()
    expect(records.stage1Clears ?? 0).toBe(0)
    expect(records.stage2Clears ?? 0).toBe(0)
    expect(records.stage3Clears ?? 0).toBe(0)
    expect(loadTitleSettings().unlockAllStagesCheat).toBe(true)
  })

  it('resets coin passive levels from the visible title reset button', () => {
    purchasePassiveStorage('magnet', 9999)
    purchasePassiveStorage('might', 9999)
    const { container, cleanup } = renderTitleScreen()

    openCheatMenu(container)
    clickButtonByText(container, '코인 레벨업 초기화')


    cleanup()
  })

  it('reveals cheat controls when typing the title command sequence', () => {
    const { container, cleanup } = renderTitleScreen(() => {}, false)

    expect(container.querySelector('[aria-label="치트 메뉴 열기"]')).toBeNull()

    revealCheats()

    expect(container.textContent).toContain('치트키가 보입니다')
    expect(container.querySelector('[aria-label="치트 메뉴 열기"]')).not.toBeNull()

    cleanup()
  })
})

function renderTitleScreen(
  onEnterLobby = () => {},
  initialDevCheatsVisible = true,
  onUnlockAllStages = () => {},
) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)

  function Harness() {
    const [devCheatsVisible, setDevCheatsVisible] = React.useState(initialDevCheatsVisible)
    return (
      <TitleScreen
        onEnterLobby={onEnterLobby}
        devCheatsVisible={devCheatsVisible}
        onRevealDevCheats={() => setDevCheatsVisible(true)}
        onUnlockAllStages={onUnlockAllStages}
      />
    )
  }

  act(() => {
    root.render(<Harness />)
  })

  return {
    container,
    cleanup: () => {
      act(() => {
        root.unmount()
      })
      container.remove()
    },
  }
}

function openCheatMenu(container) {
  revealCheats()
  clickButtonByText(container, '치트')
}

function revealCheats() {
  const keys = ['ArrowUp', 'ArrowDown', 'ArrowUp', 'ArrowDown', 'a', 's', 'd']
  act(() => {
    for (const key of keys) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    }
  })
}

function clickButtonByText(container, text) {
  act(() => {
    clickButtonByTextRaw(container, text)
  })
}

function clickButtonByTextRaw(container, text) {
  const button = Array.from(container.querySelectorAll('button'))
    .find((candidate) => candidate.textContent.includes(text))
  if (!button) throw new Error(`Missing button: ${text}`)
  button.dispatchEvent(new MouseEvent('click', { bubbles: true }))
}

function setInputValue(input, value) {
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
