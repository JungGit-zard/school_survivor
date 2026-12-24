import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import GoogleAccountPanel from './GoogleAccountPanel.jsx'
import { ZOMBIE_BOARD_COPY } from './zombieBoardCopy.js'
import TitleSceneCanvas from './TitleSceneCanvas.jsx'
import TitleBackdrop from './TitleBackdrop.jsx'
import { isFirebaseProgressHydrated, requestCloudProgressSave } from '../lib/firebaseProgress.js'
import {
  applyHitCameraShake,
  applyLanguage,
  applyReducedEffects,
  loadGuestSessionSettings,
  loadTitleSettings,
  saveGuestSessionSettings,
  saveTitleSettings,
  unlockAllStagesForDevCheat,
} from '../lib/titleSettings.js'
import { paperSticker, schoolButton, schoolPanel, sunnyPalette, uiBorders, uiPalette, uiShadows, uiType } from '../lib/uiStyle.js'
import { LOCALE_OPTIONS, useLocale, useT } from '../lib/i18n.js'
import { useAuthStore } from '../store/useAuthStore.js'
import {
  clearPendingStartAfterLogin,
  consumePendingStartAfterLogin,
} from '../lib/loginContinuation.js'
import { acquireStreamingBgm } from '../lib/streamingBgm.js'
import { TITLE_BGM_URL as titleBgmUrl } from '../lib/titleBgm.js'
import { isLatestUpdateNoteFresh } from '../data/updateNotesLatest.js'
import LobbyIcon from './LobbyIcons.jsx'
import { pickTitleLook, rememberTitleLook } from '../title/looks/index.js'
import { readTitleQaOverrides } from '../lib/titleQaOverrides.js'

// 업데이트 노트 시트는 본문이 커서(ko/en/ja 170여 줄) 버튼을 누를 때만 불러온다.
const loadUpdateNotesModal = () => import('./UpdateNotesModal.jsx')
const UpdateNotesModal = lazy(loadUpdateNotesModal)
// NEW 표시는 저장소 없이(AGENTS.md localStorage 금지) 이번 접속 메모리에서만 지운다.
let updateNotesOpenedThisSession = false

const REVEAL_CHEATS_CODE = ['arrowup', 'arrowdown', 'arrowup', 'arrowdown', 'a', 's', 'd']
import { SlteraInstantSpawnToggle, SlteraMasterTitleToggle } from './SlteraInstantSpawn.jsx'
import PopupMascotTitle from './PopupMascotTitle.jsx'
const DEV_CHEATS_ENABLED = import.meta.env.DEV
const P = sunnyPalette

// 2026-11-03 타이틀 Stage 1(Terry "밝고 예쁘게, AI 티 안 나게"): 글자가 사방에서 날아드는 슬램 대신
// 칠판에 분필로 왼쪽부터 쓰듯 읽는 순서대로 나타난다(전체 약 0.8초). 이모지는 쓰지 않는다.
// 글자마다 살짝 다른 기울기·높이로 손글씨처럼 고르지 않게 둔다(결정적 값 — 매번 같은 모양).
const TITLE_LETTER_JITTER = [
  { rotate: -3, lift: 0 },
  { rotate: 2, lift: -1 },
  { rotate: -1, lift: 1 },
  { rotate: 3, lift: 0 },
  { rotate: -2, lift: 1 },
  { rotate: 1, lift: -1 },
]
const TITLE_WRITE_SPAN_MS = 640
const TITLE_LETTER_WRITE_MS = 150

function buildTitleLetters(word, startOrder) {
  return Array.from(word, (char, index) => ({
    // 띄어쓰기는 NBSP로 — inline-block 글자 안의 일반 공백은 0폭으로 접힌다.
    char: char === ' ' ? '\u00a0' : char,
    order: startOrder + index,
    ...TITLE_LETTER_JITTER[(startOrder + index) % TITLE_LETTER_JITTER.length],
  }))
}

function getTitleWords(translate) {
  const accent = buildTitleLetters(translate('title.wordAccent'), 0)
  const school = buildTitleLetters(translate('title.wordSchool'), accent.length)
  return { accent, school }
}

// 제목 글자 크기는 게임 프레임(=TitleScreen 루트, container-type) 폭 기준이다. 로케일 문자열의 vw는
// 창 폭이라, 짧은 가로 화면(915x412 → 프레임 232px)에서 "MBIE SCHOO"처럼 잘렸다(2026-11-03).
// 2026-12-11 Terry "탈출! 좀비학교 를 크기 줄이고 가로로 써": 두 단어를 한 줄로 쓴다.
// 한 줄 전체(두 단어 + 사이 간격)의 대략적 em 폭으로 프레임 안에 들어가는 상한을 함께 건다 — 줄바꿈·잘림 없이 줄어든다.
// 여백 = 좌우 content 22px*2 + 칠판 안쪽 여백 12px*2 + 테두리 3px*2 + 여유 6px.
const TITLE_SIDE_GUTTER_PX = 80
// 두 단어 사이 간격(em). styles.title의 columnGap과 같은 값.
const TITLE_WORD_GAP_EM = 0.28
function estimateTitleLineEm(letters) {
  let em = 0
  for (const { char } of letters) {
    if (char === ' ' || char === '\u00a0') em += 0.3
    else if (/[　-鿿가-힯＀-￯]/.test(char)) em += 1
    // 라틴 대문자 굵은 글꼴 실측 평균 ≈ 0.62em(ESCAPE! ZOMBIE SCHOOL 262px @ 20.56px, 2026-12-11) + 여유.
    else em += 0.66
  }
  return em
}

export function fitTitleFontSize(base, words) {
  if (!/\d/.test(String(base))) return base
  const frameBase = String(base).replace(/(\d)vw\b/g, '$1cqw')
  const lineEm = estimateTitleLineEm(words.accent) + TITLE_WORD_GAP_EM + estimateTitleLineEm(words.school)
  // 짧은 가로 화면은 칠판 좌우 여백을 줄이고 --title-side-gutter로 알린다(TITLE_INTRO_CSS max-height: 480px).
  return `min(${frameBase}, calc((100cqw - var(--title-side-gutter, ${TITLE_SIDE_GUTTER_PX}px)) / ${lineEm.toFixed(2)}))`
}

// 짧은 가로 화면(높이 390)에서는 높이로도 상한을 걸어 칠판이 START 이름표까지 내려오지 않게 한다.
function titleHeadingFontSize(base, words) {
  const fit = fitTitleFontSize(base, words)
  return /\d/.test(String(fit)) ? `min(${fit}, 6.6vh)` : fit
}

export function titleLetterDelayMs(order, total) {
  return 60 + Math.round((order * TITLE_WRITE_SPAN_MS) / Math.max(1, total))
}

const TITLE_INTRO_CSS = `
  @keyframes titleChalkWrite {
    0% { opacity: 0; clip-path: inset(0 100% 0 0); }
    35% { opacity: 1; }
    100% { opacity: 1; clip-path: inset(0 0 0 0); }
  }
  @keyframes titleChalkUnderline {
    from { stroke-dashoffset: 1; }
    to { stroke-dashoffset: 0; }
  }
  @keyframes titleSceneGather {
    0% { opacity: 0; transform: translate3d(0, 105vh, 0); }
    72% { opacity: 1; transform: translate3d(0, -2vh, 0); }
    100% { opacity: 1; transform: translate3d(0, 0, 0); }
  }
  .title-intro-letter { animation: titleChalkWrite ${TITLE_LETTER_WRITE_MS}ms cubic-bezier(.3,.7,.4,1) backwards; }
  .title-chalk-underline path { stroke-dasharray: 1; animation: titleChalkUnderline 220ms ease-out 760ms backwards; }
  .title-intro-scene { animation: titleSceneGather 425ms cubic-bezier(.16,.84,.28,1.04) backwards; }
  .title-start-tag { transform: rotate(-1.6deg); transition: transform 90ms ease-out, box-shadow 90ms ease-out; }
  .title-start-tag::before { content: ''; position: absolute; top: -10px; right: 18px; width: 46px; height: 17px; background: rgba(159,216,242,0.82); border: 1.5px solid rgba(31,58,48,0.4); transform: rotate(7deg); }
  .title-start-tag::after { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 12px; background: ${P.red}; border-right: 2.5px solid ${P.line}; border-radius: 3px 0 0 3px; }
  .title-start-tag:hover:not(:disabled) { transform: rotate(-1.6deg) translate3d(0, -1px, 0); }
  .title-start-tag:active:not(:disabled) { transform: rotate(-1.6deg) translate3d(2px, 4px, 0); box-shadow: 1px 1px 0 ${P.line}; }
  .title-sticker:active { transform: translate3d(1px, 2px, 0) !important; box-shadow: 0 1px 0 ${P.line} !important; }
  .title-main-action:focus-visible, .title-language-action:focus-visible { outline: 3px solid ${P.line}; outline-offset: 3px; }
  /* 로그인 카드(폰 폭에서 54px, 위 14px → 68px)와 칠판 이름표 리본이 겹치지 않게 칠판만 12px 내린다. 3D 카메라는 그대로. */
  @media (max-width: 480px) and (min-height: 481px) {
    .title-content.title-content--account { top: calc(env(safe-area-inset-top, 0px) + 78px) !important; }
  }
  /* 넓은 화면(PC)의 로그인 카드는 두 줄(이름+이메일)이라 아래 끝이 74~82px — 리본(칠판 위 -2px)이 가려졌다(2026-12-11). 칠판만 22px 내린다. 3D 카메라는 그대로. */
  @media (min-width: 481px) and (min-height: 481px) {
    .title-content.title-content--account { top: calc(env(safe-area-inset-top, 0px) + 88px) !important; }
  }
  @media (max-height: 480px) {
    [data-title-language] { top: max(66px, calc(env(safe-area-inset-top, 0px) + 60px)) !important; right: max(12px, calc(env(safe-area-inset-right, 0px) + 8px)) !important; }
    /* 프레임 폭이 ~220px뿐이라 한 줄 제목이 읽히게 칠판 좌우 여백을 22 → 6px로 줄인다. 여백 = 6*2 + 칠판 안쪽 12*2 + 테두리 3*2 + 여유 6. */
    .title-content { top: calc(env(safe-area-inset-top, 0px) + 116px) !important; left: 6px !important; right: 6px !important; --title-side-gutter: 48px; }
    .title-content [data-title-service-name], .title-content .title-subtitle { display: none; }
    .title-content [data-title-board] { padding: 8px 12px 9px !important; }
    .title-chalk-underline { display: none !important; }
    .title-main-stack { gap: 2px !important; }
    .title-start-tag { min-height: 48px !important; font-size: 16px !important; letter-spacing: 0 !important; white-space: nowrap; padding: 0 10px 0 22px !important; }
  }
  /* 가로 폰 + 로그인(2026-12-11, 844x390): 프레임이 ~220px라 카드가 문의하기 옆에서 32px로 찌그러져 로그아웃만 보였다.
     카드가 첫 줄 전체(GoogleAccountPanel 한 줄 카드, 14 → 68px)를 쓰고, 문의하기·언어 버튼은 둘째 줄(74 → 118px)에
     세로 화면과 같은 순서(언어 왼쪽, 문의하기 오른쪽)로 나란히 내려간다. 칠판은 그 아래로 8px 내린다(116 → 124). */
  @media (max-height: 480px) {
    [data-title-account] [data-title-language] { top: max(74px, calc(env(safe-area-inset-top, 0px) + 68px)) !important; right: max(92px, calc(env(safe-area-inset-right, 0px) + 88px)) !important; }
    [data-title-account] [data-title-contact] { top: max(74px, calc(env(safe-area-inset-top, 0px) + 68px)) !important; }
    .title-content.title-content--account { top: calc(env(safe-area-inset-top, 0px) + 124px) !important; }
  }
  @media (prefers-reduced-motion: reduce) {
    .title-intro-letter, .title-intro-scene, .title-chalk-underline path { animation: none; }
    .title-start-tag, .title-sticker { transition: none; }
  }
`

function TitleLetter({ config, total }) {
  return (
    <span
      aria-hidden="true"
      className="title-intro-letter"
      data-title-char={config.char}
      style={{
        ...baseStyles.titleLetter,
        transform: `translateY(${config.lift}px) rotate(${config.rotate}deg) scaleY(var(--title-letter-stretch, 1))`,
        animationDelay: `${titleLetterDelayMs(config.order, total)}ms`,
      }}
    >
      {config.char}
    </span>
  )
}

// 분필 질감: 글자 가장자리를 1px 남짓 흔들고 군데군데 가루가 빠진 듯 알파를 깎는다.
function ChalkFilterDefs() {
  return (
    <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: 'absolute' }}>
      <filter id="title-chalk-texture" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="noise" />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.1" xChannelSelector="R" yChannelSelector="G" result="rough" />
        <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1.5 0 0 0 1.55" result="speckle" />
        <feComposite in="rough" in2="speckle" operator="in" />
      </filter>
    </svg>
  )
}

function GlobeIcon() {
  return (
    <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true" focusable="false" style={{ display: 'block' }}>
      <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <circle cx="10" cy="10" r="7.6" />
        <path d="M2.6 10 H17.4 M10 2.4 C6.6 6 6.6 14 10 17.6 M10 2.4 C13.4 6 13.4 14 10 17.6" />
      </g>
    </svg>
  )
}

// "게임 시작"은 로그인 여부와 무관하게 바로 로비(onEnterLobby)로 들어간다 — 미로그인은 게스트 플레이.
// Google 로그인은 좌상단 GoogleAccountPanel의 "Google 로그인" 버튼(보조 동선)으로만 한다
// (2026-10-31 첫 20명 확보: 첫 탭이 로그인 창으로 튀지 않게).
// 스테이지 선택·상점·랭킹·설정은 로비에서 처리한다.
// 「로자리의 방」 진입점도 로비(스테이지 선택) 좌상단으로 옮겼다 — 타이틀에는 두지 않는다
// (2026-10-29 Terry: "로그인 - 게임시작 - 스테이지선택 화면 좌상단").
// 코나미식 치트 시퀀스 + devCheatsVisible 치트 메뉴 노출 경로는 그대로 보존한다.
export default function TitleScreen({
  onEnterLobby,
  onStart,
  devCheatsVisible = false,
  onRevealDevCheats,
  onUnlockAllStages,
}) {
  const t = useT()
  const locale = useLocale()
  const currentLocaleLabel = (LOCALE_OPTIONS.find((option) => option.id === (locale || 'ko')) || LOCALE_OPTIONS[0]).label
  // 타이틀 모습은 열릴 때마다 하나(Terry 12-23 "랜덤으로 나오게 해"). 배경·3D·로고·버튼이 첫 그림부터 같은 모습을 받는다.
  const [look] = useState(() => pickTitleLook({ pinned: readTitleQaOverrides()?.look }))
  useEffect(() => rememberTitleLook(look.id), [look])
  const { chrome } = look
  const styles = useMemo(() => dressStyles(chrome), [chrome])
  const LogoFilter = chrome?.LogoFilter ?? ChalkFilterDefs
  const onBoard = look.logo === 'board'
  const letterStretch = chrome?.letterStretch[locale || 'ko']
  const [cheatOpen, setCheatOpen] = useState(false)
  const [languageMenuOpen, setLanguageMenuOpen] = useState(false)
  const [updateNotesOpen, setUpdateNotesOpen] = useState(false)
  const [updateNotesNew, setUpdateNotesNew] = useState(() => !updateNotesOpenedThisSession && isLatestUpdateNoteFresh())
  const updateNotesButtonRef = useRef(null)
  const authUser = useAuthStore((s) => s.user)
  const authSigningIn = useAuthStore((s) => s.signingIn)
  const [settings] = useState(() => (
    isFirebaseProgressHydrated(authUser) ? loadTitleSettings() : !authUser?.uid ? loadGuestSessionSettings() : {
      vibration: true,
      reducedEffects: false,
      hitCameraShake: true,
      unlockAllWeaponsCheat: false,
      unlockAllStagesCheat: false,
    }
  ))
  const [cheatRevealMessage, setCheatRevealMessage] = useState(false)
  const cheatBufferRef = useRef([])
  const cheatMenuButtonVisible = DEV_CHEATS_ENABLED && devCheatsVisible
  const titleWords = getTitleWords(t)
  const titleLetterTotal = titleWords.accent.length + titleWords.school.length
  const mainActionBusy = !authUser?.uid && authSigningIn
  const mainActionStyle = mainActionBusy
    ? { ...styles.primaryButton, ...styles.mainActionButton, ...styles.mainActionButtonBusy }
    : { ...styles.primaryButton, ...styles.mainActionButton }

  // 타이틀 연출은 항상 재생하고, 화면을 벗어날 때 저장된 전역 설정을 복원한다.
  useEffect(() => {
    applyReducedEffects(false)
    applyHitCameraShake(settings.hitCameraShake)
    return () => {
      applyReducedEffects(settings.reducedEffects)
      applyHitCameraShake(settings.hitCameraShake)
    }
  }, [settings.hitCameraShake, settings.reducedEffects])

  // 타이틀 BGM: 타이틀 DOM 커밋 직후(첫 페인트 전) 루프 재생을 시도한다.
  // 공유 스트리밍 플레이어(streamingBgm)가 네이티브 <audio loop>로 끊김 없이 반복하고,
  // 자동재생 거부 시 첫 제스처·탭 복귀·bfcache 복귀에서 재시도하며, 스트림 정지/오류 시 이어서 재로드한다.
  // 300ms/1500ms 지연 재시도는 Chrome MEI 첫 시도 레이스를 커버한다.
  useLayoutEffect(() => {
    let handle
    try {
      handle = acquireStreamingBgm(titleBgmUrl, { volume: 0.5 })
    } catch {
      return undefined
    }
    if (typeof window !== 'undefined') window.__titleBgm = handle.audio
    const timers = [300, 1500].map((delay) => setTimeout(() => handle.setActive(true), delay))
    return () => {
      timers.forEach(clearTimeout)
      handle.release()
    }
  }, [])

  useEffect(() => {
    if (!cheatOpen) return undefined

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setCheatOpen(false)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [cheatOpen])

  // 슬테라 즉시 출현 스위치는 평소 숨기고 ↑↓↑↓ASD를 쳐야 나온다(Terry 11-29). 라이브에서도 같은 코드로 열리지만
  // SlteraMasterTitleToggle이 프로젝트 마스터 계정에게만 그린다. 새로고침하면 다시 숨는다.
  const [slteraToggleRevealed, setSlteraToggleRevealed] = useState(false)

  useEffect(() => {
    const handleCheatKeyDown = (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return

      const key = normalizeRevealCheatKey(event.key)
      if (!key) return

      cheatBufferRef.current = [...cheatBufferRef.current, key].slice(-REVEAL_CHEATS_CODE.length)
      if (!REVEAL_CHEATS_CODE.every((part, index) => cheatBufferRef.current[index] === part)) return

      cheatBufferRef.current = []
      setSlteraToggleRevealed(true)
      if (!DEV_CHEATS_ENABLED) return
      onRevealDevCheats?.()
      setCheatRevealMessage(true)
    }

    window.addEventListener('keydown', handleCheatKeyDown)
    return () => window.removeEventListener('keydown', handleCheatKeyDown)
  }, [onRevealDevCheats])

  useEffect(() => {
    if (!cheatRevealMessage) return undefined
    const timer = setTimeout(() => setCheatRevealMessage(false), 1800)
    return () => clearTimeout(timer)
  }, [cheatRevealMessage])

  const handleUnlockAllWeapons = () => {
    void import('../lib/titleSettings.js')
      .then(({ unlockAllNonStarterWeapons }) => unlockAllNonStarterWeapons())
      .catch(() => {})
  }

  const handleUnlockAllStages = () => {
    unlockAllStagesForDevCheat()
    onUnlockAllStages?.()
    requestCloudProgressSave()
  }

  const handleResetPassiveUpgrades = () => {
    void import('../store/useGameStore.js')
      .then(({ useGameStore }) => useGameStore.getState().resetPassiveUpgrades())
      .catch(() => {})
  }

  const enterLobbyFromStart = () => {
    clearPendingStartAfterLogin()
    onEnterLobby?.()
  }

  useEffect(() => {
    if (!authUser?.uid) return
    if (!consumePendingStartAfterLogin()) return
    setCheatOpen(false)
    enterLobbyFromStart()
  }, [authUser?.uid])

  // 게임 시작: Google 로그인은 계정 패널에서만 띄운다. 어디로 갈지(첫 플레이어는 Stage 1 바로 진입,
  // 돌아온 플레이어는 로비)는 onStart를 준 부모(ReadyGameApp)가 정한다. 없으면 로비로.
  // 패널에서 로그인 진행 중(mainActionBusy)에는 중복 진입을 막는다.
  const handleStartClick = () => {
    if (mainActionBusy) return
    setCheatOpen(false)
    if (onStart) {
      clearPendingStartAfterLogin()
      onStart()
      return
    }
    enterLobbyFromStart()
  }

  const closeCheat = () => {
    setCheatOpen(false)
  }

  const openUpdateNotes = () => {
    setLanguageMenuOpen(false)
    updateNotesOpenedThisSession = true
    setUpdateNotesNew(false)
    setUpdateNotesOpen(true)
  }

  const closeUpdateNotes = () => {
    setUpdateNotesOpen(false)
    updateNotesButtonRef.current?.focus({ preventScroll: true })
  }

  // 타이틀 언어 선택: 로비 설정 모달과 같은 저장 경로(titleSettings)를 쓴다.
  // 계정이 하이드레이트됐으면 계정 설정에, 게스트면 이번 접속 메모리에 둔다. 새 저장소는 없다.
  const selectLanguage = (language) => {
    setLanguageMenuOpen(false)
    if (isFirebaseProgressHydrated(authUser)) {
      saveTitleSettings({ language })
      Promise.resolve(requestCloudProgressSave()).catch(() => {})
    } else if (!authUser?.uid) {
      saveGuestSessionSettings({ language })
    }
    applyLanguage(language)
  }

  return (
    <div style={styles.root} data-title-look={look.id} data-title-account={authUser?.uid ? '' : undefined}>
      <style data-title-intro-css>{chrome ? TITLE_INTRO_CSS + chrome.css : TITLE_INTRO_CSS}</style>
      <LogoFilter />
      <TitleBackdrop look={look} />
      <TitleSceneCanvas
        look={look}
        className="title-intro-scene"
        style={{ ...styles.canvas, animationDelay: '1500ms' }}
      />

      <GoogleAccountPanel compact compactStyle={styles.accountButton} />
      <a href={`/landing?lang=${encodeURIComponent(locale || 'ko')}#inquiry`} data-title-contact className="title-main-action title-sticker" style={{
        ...styles.contactLink,
        ...(locale === 'ja' ? styles.contactLinkJa : {}),
        ...(cheatMenuButtonVisible ? { top: 'max(66px, calc(env(safe-area-inset-top, 0px) + 60px))' } : {}),
      }}>{(ZOMBIE_BOARD_COPY[locale] || ZOMBIE_BOARD_COPY.ko).contact}</a>
      <div
        data-title-language
        onKeyDown={(event) => { if (event.key === 'Escape') setLanguageMenuOpen(false) }}
        style={{
          ...styles.languageAnchor,
          ...(cheatMenuButtonVisible ? { top: 'max(66px, calc(env(safe-area-inset-top, 0px) + 60px))' } : {}),
        }}
      >
        <button
          type="button"
          className="title-language-action title-sticker"
          aria-label={t('title.languageCurrent', { language: currentLocaleLabel })}
          aria-haspopup="true"
          aria-expanded={languageMenuOpen}
          style={styles.languageButton}
          onClick={() => setLanguageMenuOpen((open) => !open)}
        >
          <GlobeIcon />
          <span>{(locale || 'ko').toUpperCase()}</span>
        </button>
        {languageMenuOpen && (
          <>
            <button
              type="button"
              aria-label={t('common.close')}
              tabIndex={-1}
              data-ui-sfx="close"
              style={styles.languageScrim}
              onClick={() => setLanguageMenuOpen(false)}
            />
            <div role="group" aria-label={t('settings.languageAria')} style={styles.languageMenu}>
              {LOCALE_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  lang={option.id}
                  className="title-language-action"
                  aria-pressed={locale === option.id}
                  style={styles.languageOption(locale === option.id)}
                  onClick={() => selectLanguage(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      {cheatRevealMessage && (
        <div style={styles.cheatRevealToast}>{t('title.cheatToast')}</div>
      )}
      {cheatMenuButtonVisible && (
        <button
          type="button"
          aria-label={t('title.cheatOpenAria')}
          aria-haspopup="dialog"
          aria-expanded={cheatOpen}
          style={styles.cheatMenuButton}
          onClick={() => setCheatOpen(true)}
        >
          {t('title.cheatButton')}
        </button>
      )}
      {slteraToggleRevealed && <SlteraMasterTitleToggle />}
      {/* 로고: 칠판(board)에 쓰거나, 칠판 없이 밤하늘(sky)에 바로 얹는다 — 모습이 고른다. 글자는 같다. */}
      <div className={authUser?.uid ? 'title-content title-content--account' : 'title-content'} style={onBoard ? styles.content : { ...styles.content, ...styles.contentSky }}>
        {/* 이름표 리본은 예전 칠판(운동장)에만 — 같은 글자를 크게 키운 새 로고 위에서는 글자를 덮는다. */}
        {!chrome && <div aria-hidden="true" data-title-service-name style={styles.serviceName}>{t('title.serviceName')}</div>}
        <div data-title-board={look.logo} style={onBoard ? styles.board : styles.logoSky}>
          <h1
            aria-label={t('title.serviceName')}
            style={{
              ...styles.title,
              fontSize: titleHeadingFontSize(chrome?.fontSize[locale || 'ko'] ?? t('title.fontSize'), titleWords),
              ...(letterStretch ? { '--title-letter-stretch': `calc(${letterStretch} * var(--title-squash, 1))`, lineHeight: 'var(--title-letter-stretch)' } : {}),
            }}
          >
            <span style={{ ...styles.titleAccent, ...styles.titleWord }}>
              {titleWords.accent.map((config) => (
                <TitleLetter key={`${config.char}-${config.order}`} config={config} total={titleLetterTotal} />
              ))}
            </span>
            <span style={styles.titleWord}>
              {titleWords.school.map((config) => (
                <TitleLetter key={`${config.char}-${config.order}`} config={config} total={titleLetterTotal} />
              ))}
            </span>
          </h1>
          <svg className="title-chalk-underline" viewBox="0 0 200 10" preserveAspectRatio="none" aria-hidden="true" focusable="false" style={styles.underline}>
            <path d="M3 6 C40 2 78 8 116 4 C146 1 172 7 197 4" pathLength="1" fill="none" stroke={P.orange} strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <p className="title-subtitle" style={onBoard ? styles.subtitle : { ...styles.subtitle, ...styles.subtitleSky }}>{t('title.subtitle')}</p>
          {onBoard && (
            <div aria-hidden="true" style={styles.chalkTray}>
              <span style={styles.chalkPiece} />
              <span style={{ ...styles.chalkPiece, ...styles.chalkPieceOrange }} />
            </div>
          )}
        </div>
      </div>

      <div className="title-actions" style={styles.actions}>
        <div className="title-main-stack" style={styles.mainActionStack}>
          <button
            type="button"
            className="title-main-action title-start-tag"
            data-ui-sfx="confirm"
            style={mainActionStyle}
            disabled={mainActionBusy}
            aria-busy={mainActionBusy ? 'true' : undefined}
            onClick={handleStartClick}
          >
            {mainActionBusy ? t('account.signingIn') : chrome ? <><LobbyIcon name="play" size={30} /><span>{t('title.start')}</span></> : t('title.start')}
          </button>
          {/* 업데이트 노트(Terry 12-04)는 홈페이지로 쪽지 옆 같은 줄 — 칠판 리본·윗줄 스티커를 가리지 않고 높이도 늘리지 않는다. */}
          <div style={styles.secondaryRow}>
            <button
              ref={updateNotesButtonRef}
              type="button"
              className="title-main-action"
              data-title-update-notes
              data-ui-sfx="open"
              aria-haspopup="dialog"
              aria-expanded={updateNotesOpen}
              style={styles.updateNotesButton}
              onPointerEnter={() => { void loadUpdateNotesModal().catch(() => {}) }}
              onClick={openUpdateNotes}
            >
              <span style={styles.updateNotesSticker}>
                <NotebookIcon />
                <span>{t('title.updateNotes')}</span>
                {updateNotesNew && (
                  <span data-title-update-notes-new aria-label={t('updateNotes.newAria')} style={styles.updateNotesNewBadge}>
                    {t('updateNotes.new')}
                  </span>
                )}
              </span>
            </button>
            <a href={`/landing?lang=${encodeURIComponent(locale || 'ko')}`} className="title-main-action" data-title-homepage style={styles.homepageLink}>
              <span style={styles.homepageSticker}>{t('title.homepage')}</span>
            </a>
          </div>
        </div>
      </div>

      {updateNotesOpen && (
        <Suspense fallback={<div data-update-notes-loading style={styles.updateNotesFallback} aria-live="polite">{t('updateNotes.loading')}</div>}>
          <UpdateNotesModal onClose={closeUpdateNotes} />
        </Suspense>
      )}

      {cheatOpen && cheatMenuButtonVisible && (
        <div style={styles.modalLayer}>
          <button type="button" data-ui-sfx="close" aria-label={t('title.cheatCloseAria')} style={styles.modalScrim} onClick={closeCheat} />
          <section role="dialog" aria-modal="true" aria-labelledby="title-cheat-heading" style={styles.cheatModal}>
            <div style={styles.modalHeader}>
              <h2 id="title-cheat-heading" style={styles.modalTitle}><PopupMascotTitle popup="titleCheat">{t('title.cheatHeading')}</PopupMascotTitle></h2>
              <button type="button" data-ui-sfx="close" aria-label={t('common.close')} style={styles.closeButton} onClick={closeCheat}>
                ×
              </button>
            </div>

            <div style={styles.sectionLabel}>{t('title.devSection')}</div>
            <div style={styles.cheatButtons}>
              <button type="button" style={styles.cheatButton} onClick={handleUnlockAllWeapons}>
                {t('title.unlockWeapons')}
              </button>
              <button type="button" style={styles.cheatButton} onClick={handleUnlockAllStages}>
                {t('title.unlockStages')}
              </button>
              <button type="button" style={styles.resetButton} onClick={handleResetPassiveUpgrades}>
                {t('title.resetPassives')}
              </button>
              <SlteraInstantSpawnToggle style={styles.cheatButton} />
            </div>
          </section>
        </div>
      )}

    </div>
  )
}

// 업데이트 노트 버튼의 작은 공책 아이콘(GlobeIcon과 같은 선 굵기).
function NotebookIcon() {
  return (
    <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true" focusable="false" style={{ display: 'block', flex: '0 0 auto' }}>
      <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 2.8h9.5a1.5 1.5 0 0 1 1.5 1.5v11.4a1.5 1.5 0 0 1-1.5 1.5H5z" />
        <path d="M5 2.8v14.4 M3.4 6h3.2 M3.4 10h3.2 M3.4 14h3.2 M9 7h4.4 M9 10.5h3.2" />
      </g>
    </svg>
  )
}

function normalizeRevealCheatKey(key) {
  if (key === 'ArrowUp') return 'arrowup'
  if (key === 'ArrowDown') return 'arrowdown'
  if (typeof key !== 'string' || key.length !== 1) return null
  const lower = key.toLowerCase()
  return lower >= 'a' && lower <= 'z' ? lower : null
}

// 모습의 화면 옷(chrome)이 있으면 기본 스타일 위에 달라지는 것만 덮어쓴다.
function dressStyles(chrome) {
  if (!chrome) return baseStyles
  const dressed = Object.entries(chrome.styles).map(([key, over]) => [key, { ...baseStyles[key], ...over }])
  return { ...baseStyles, ...Object.fromEntries(dressed) }
}

const baseStyles = {
  // 문의 스티커 왼쪽, 같은 맨 윗줄. 칠판이 위쪽(66px)부터 시작해도 겹치지 않는다(2026-11-03).
  // 높이 480px 이하의 좁은 프레임(가로 화면 219px)은 한 줄에 다 안 들어가 문의 아래 열로 돌아간다(CSS).
  languageAnchor: {
    position: 'absolute',
    top: 'max(14px, calc(env(safe-area-inset-top, 0px) + 8px))',
    right: 'max(92px, calc(env(safe-area-inset-right, 0px) + 88px))',
    zIndex: 4,
  },
  languageButton: {
    ...paperSticker(1.5),
    position: 'relative',
    zIndex: 1,
    width: 72,
    minHeight: 44,
    padding: '6px 4px',
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    fontFamily: uiType.family,
    fontSize: 13,
    lineHeight: 1,
  },
  languageScrim: {
    position: 'fixed',
    inset: 0,
    border: 0,
    padding: 0,
    background: 'transparent',
    cursor: 'default',
  },
  languageMenu: {
    position: 'absolute',
    top: 'calc(100% + 6px)',
    right: 0,
    zIndex: 1,
    width: 132,
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    padding: 6,
    boxSizing: 'border-box',
    border: `2px solid ${P.line}`,
    borderRadius: 6,
    background: P.cream,
    boxShadow: `3px 4px 0 ${P.line}`,
  },
  languageOption: (active) => ({
    ...paperSticker(0),
    background: active ? P.chalkboard : P.cream,
    color: active ? P.cream : P.line,
    boxShadow: 'none',
    width: '100%',
    minHeight: 44,
    padding: '6px 8px',
    boxSizing: 'border-box',
    fontFamily: uiType.family,
    fontSize: 15,
    lineHeight: 1.1,
  }),
  contactLink: {
    ...paperSticker(-1.5),
    position: 'absolute',
    top: 'max(14px, calc(env(safe-area-inset-top, 0px) + 8px))',
    right: 'max(12px, calc(env(safe-area-inset-right, 0px) + 8px))',
    width: 72,
    minWidth: 44,
    minHeight: 44,
    padding: '6px 4px',
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: uiType.family,
    fontSize: 12,
    lineHeight: 1.2,
    overflowWrap: 'anywhere',
    textAlign: 'center',
    textDecoration: 'none',
    zIndex: 3,
  },
  // 일본어 「お問い合わせ」 여섯 글자가 72px 버튼 한 줄에 들어가게(두 줄로 접히던 문제).
  contactLinkJa: { padding: '6px 0', fontSize: 11, letterSpacing: '-0.4px', whiteSpace: 'nowrap', overflowWrap: 'normal' },
  root: {
    position: 'relative',
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    // 제목 글자 크기(cqw)의 기준 — 창이 아니라 게임 프레임 폭.
    containerType: 'inline-size',
    background: P.sky,
    fontFamily: uiType.family,
  },
  // 캔버스는 투명 — 뒤의 TitleBackdrop(하늘·학교·운동장)이 비친다.
  canvas: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    background: 'transparent',
  },
  cheatMenuButton: {
    position: 'absolute',
    top: 'max(14px, calc(env(safe-area-inset-top, 0px) + 8px))',
    right: 'max(12px, calc(env(safe-area-inset-right, 0px) + 8px))',
    width: 52,
    height: 44,
    display: 'grid',
    placeItems: 'center',
    border: uiBorders.strong,
    borderRadius: 999,
    background: uiPalette.reward,
    color: uiPalette.ink,
    fontSize: 13,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
    cursor: 'pointer',
    boxShadow: uiShadows.pressSmall,
    zIndex: 3,
  },
  cheatRevealToast: {
    position: 'absolute',
    top: 'max(68px, calc(env(safe-area-inset-top, 0px) + 62px))',
    left: '50%',
    transform: 'translateX(-50%)',
    padding: '8px 12px',
    border: uiBorders.strong,
    borderRadius: 8,
    background: uiPalette.chalkboard,
    color: uiPalette.reward,
    fontSize: 13,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
    boxShadow: uiShadows.pressSmall,
    zIndex: 4,
    pointerEvents: 'none',
    whiteSpace: 'nowrap',
  },
  content: {
    position: 'absolute',
    // 윗줄 스티커(아래 끝 58px) 바로 밑에서 시작한다 — 칠판 아래로 3D 보스 얼굴이 보이게 위로 붙인다.
    top: 'calc(env(safe-area-inset-top, 0px) + 66px)',
    left: 22,
    right: 22,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    pointerEvents: 'none',
    zIndex: 2,
  },
  // 칠판 위에 테이프로 붙인 작은 이름표.
  serviceName: {
    position: 'relative',
    zIndex: 1,
    marginBottom: -8,
    padding: '4px 10px 5px',
    border: `2px solid ${P.line}`,
    borderRadius: 3,
    background: P.cream,
    color: P.line,
    fontSize: 12,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
    letterSpacing: 0,
    boxShadow: `2px 2px 0 ${P.line}`,
    transform: 'rotate(2.2deg)',
  },
  board: {
    position: 'relative',
    maxWidth: '100%',
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '13px 12px 11px',
    border: `3px solid ${P.line}`,
    borderRadius: 8,
    background: P.chalkboard,
    boxShadow: `3px 5px 0 ${P.line}`,
    transform: 'rotate(-1.2deg)',
  },
  underline: {
    display: 'block',
    width: '62%',
    height: 8,
    marginTop: 1,
    overflow: 'visible',
  },
  chalkTray: {
    position: 'absolute',
    left: '12%',
    right: '12%',
    bottom: -9,
    height: 7,
    border: `2px solid ${P.line}`,
    borderRadius: 2,
    background: P.cream,
  },
  chalkPiece: {
    position: 'absolute',
    left: '18%',
    top: -7,
    width: 18,
    height: 5,
    border: `1.5px solid ${P.line}`,
    borderRadius: 2,
    background: P.cream,
    transform: 'rotate(-6deg)',
  },
  chalkPieceOrange: {
    left: 'auto',
    right: '22%',
    width: 12,
    background: P.orange,
    transform: 'rotate(4deg)',
  },
  title: {
    margin: 0,
    display: 'flex',
    // 한 줄 가로쓰기(2026-12-11). 두 단어는 절대 줄바꿈하지 않고, 넘칠 땐 fitTitleFontSize가 글자를 줄인다.
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'baseline',
    justifyContent: 'center',
    columnGap: `${TITLE_WORD_GAP_EM}em`,
    whiteSpace: 'nowrap',
    color: P.cream,
    fontSize: 'clamp(28px, 9.2vw, 42px)',
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
    letterSpacing: 0,
    WebkitTextFillColor: P.cream,
    // 번짐·네온 없음. 분필 가루가 아래로 살짝 밀린 정도의 납작한 그림자.
    textShadow: '0 1px 0 rgba(31,58,48,0.55)',
    filter: 'url(#title-chalk-texture)',
  },
  titleAccent: {
    color: P.orange,
    WebkitTextFillColor: P.orange,
  },
  titleWord: {
    display: 'inline-flex',
    alignItems: 'baseline',
    justifyContent: 'center',
    whiteSpace: 'nowrap',
  },
  titleLetter: {
    display: 'inline-block',
    transformOrigin: '50% 80%',
  },
  subtitle: {
    color: P.cream,
    fontSize: 'clamp(11px, 3.4cqw, 14px)',
    lineHeight: 1.35,
    fontWeight: uiType.weightStrong,
    letterSpacing: 0,
    maxWidth: 300,
    textWrap: 'balance',
    wordBreak: 'keep-all',
    margin: '3px 0 2px',
    opacity: 0.92,
  },
  actions: {
    position: 'absolute',
    left: 'max(20px, calc(env(safe-area-inset-left, 0px) + 18px))',
    right: 'max(20px, calc(env(safe-area-inset-right, 0px) + 18px))',
    bottom: 'max(16px, calc(env(safe-area-inset-bottom, 0px) + 8px))',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    zIndex: 3,
  },
  mainActionStack: {
    width: 'min(252px, 100%)',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 8,
    pointerEvents: 'auto',
  },
  // 출석부 이름표: 크림 종이 + 왼쪽 빨간 띠(::after) + 테이프(::before). 기울기·눌림은 .title-start-tag CSS.
  mainActionButton: {
    position: 'relative',
    width: '100%',
    minWidth: 180,
    maxWidth: 240,
    padding: '0 14px 0 26px',
  },
  mainActionButtonBusy: {
    cursor: 'wait',
    opacity: 0.76,
    filter: 'saturate(0.78)',
  },
  primaryButton: {
    minHeight: 60,
    border: `2.5px solid ${P.line}`,
    borderRadius: 5,
    background: P.cream,
    color: P.line,
    boxShadow: `3px 5px 0 ${P.line}`,
    fontFamily: uiType.family,
    fontWeight: uiType.weightHeavy,
    fontSize: 21,
    letterSpacing: 1,
    cursor: 'pointer',
  },
  // 보조 동선: 버튼이 아닌 작은 텍스트 링크. START GAME만 눈에 띄는 주 행동으로 남긴다.
  // 터치 타깃은 44px 높이를 유지한다.
  // 보조 동선: 작은 종이 쪽지 링크. START GAME만 눈에 띄는 주 행동으로 남긴다.
  // 터치 타깃은 44px 높이를 유지하고, 쪽지는 그 안에서 작게 보인다.
  homepageLink: {
    minHeight: 44,
    minWidth: 44,
    padding: '0 4px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxSizing: 'border-box',
    color: P.line,
    fontFamily: uiType.family,
    fontSize: 13,
    fontWeight: uiType.weightStrong,
    lineHeight: 1,
    textDecoration: 'none',
  },
  // 252px 스택보다 넓어도(일본어 두 쪽지 ≈ 264px) 한 줄로 가운데 둔다 — 프레임 폭(cqw) 안에서만.
  secondaryRow: {
    width: 'max-content',
    maxWidth: 'calc(100cqw - 40px)',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: 10,
    rowGap: 2,
  },
  updateNotesButton: {
    position: 'relative',
    minHeight: 44,
    minWidth: 44,
    padding: '0 4px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: 0,
    background: 'transparent',
    color: P.line,
    fontFamily: uiType.family,
    fontSize: 13,
    fontWeight: uiType.weightStrong,
    lineHeight: 1,
    cursor: 'pointer',
    touchAction: 'manipulation',
  },
  updateNotesSticker: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    padding: '6px 11px 6px 9px',
    border: `2px solid ${P.line}`,
    borderRadius: 3,
    background: P.cream,
    boxShadow: `2px 2px 0 ${P.line}`,
    whiteSpace: 'nowrap',
    transform: 'rotate(-1.6deg)',
  },
  updateNotesNewBadge: {
    position: 'absolute',
    top: -10,
    right: -12,
    padding: '2px 5px',
    border: `1.5px solid ${P.line}`,
    borderRadius: 999,
    background: P.red,
    color: P.cream,
    fontSize: 9.5,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
    letterSpacing: 0.4,
    transform: 'rotate(10deg)',
    pointerEvents: 'none',
  },
  updateNotesFallback: {
    position: 'absolute',
    inset: 0,
    zIndex: 8,
    display: 'grid',
    placeItems: 'center',
    background: 'rgba(16,30,24,0.52)',
    color: P.cream,
    fontSize: 14,
    fontWeight: uiType.weightStrong,
  },
  homepageSticker: {
    display: 'block',
    padding: '6px 12px',
    border: `2px solid ${P.line}`,
    borderRadius: 3,
    background: P.cream,
    boxShadow: `2px 2px 0 ${P.line}`,
    textDecoration: 'underline',
    textUnderlineOffset: 3,
    transform: 'rotate(1.4deg)',
  },
  cheatButtons: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 6,
  },
  cheatButton: {
    ...schoolButton('reward'),
    minHeight: 30,
    fontSize: 11,
    lineHeight: 1.15,
    boxShadow: uiShadows.pressSmall,
  },
  resetButton: {
    ...schoolButton('paper'),
    minHeight: 30,
    fontSize: 11,
    lineHeight: 1.15,
    boxShadow: uiShadows.pressSmall,
  },
  modalLayer: {
    position: 'absolute',
    inset: 0,
    zIndex: 5,
  },
  modalScrim: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    border: 0,
    padding: 0,
    background: 'rgba(5,2,9,0.42)',
    backdropFilter: 'blur(2px)',
    cursor: 'pointer',
  },
  cheatModal: {
    ...schoolPanel('dark'),
    position: 'absolute',
    top: '50%',
    left: 'max(24px, calc(env(safe-area-inset-left, 0px) + 16px))',
    right: 'max(24px, calc(env(safe-area-inset-right, 0px) + 16px))',
    transform: 'translateY(-50%)',
    padding: 14,
  },
  modalHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 9,
  },
  modalTitle: {
    margin: 0,
    fontSize: 18,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
    letterSpacing: 0,
  },
  closeButton: {
    width: 34,
    height: 34,
    display: 'grid',
    placeItems: 'center',
    border: uiBorders.strong,
    borderRadius: 8,
    background: uiPalette.paperLight,
    color: uiPalette.ink,
    fontSize: 20,
    fontWeight: uiType.weightHeavy,
    cursor: 'pointer',
  },
  sectionLabel: {
    margin: '11px 0 7px',
    color: uiPalette.reward,
    fontSize: 12,
    fontWeight: uiType.weightStrong,
    letterSpacing: 0,
  },
}
