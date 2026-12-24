import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import ErrorBoundary from './ErrorBoundary.jsx'
import TapFeedbackBurst from './TapFeedbackBurst.jsx'
import { getFirebaseProgressRuntimeSnapshot, isFirebaseProgressHydrated } from '../lib/firebaseProgress.js'
import { initPlaytestLogger } from '../lib/playtestLogger.js'
import { isMobileJoystickEnvironment } from '../lib/mobileInput.js'
import { initKeyboardInput } from '../lib/keyboardInput.js'
import { applyLanguage, loadTitleSettings } from '../lib/titleSettings.js'
import { t } from '../lib/i18n.js'
import { clearPendingStartAfterLogin, hasPendingStartAfterLogin } from '../lib/loginContinuation.js'
import LobbyBgm from './LobbyBgm.jsx'
import { loadGameCanvas } from './gameCanvasLoader.js'
import { sunnyPalette } from '../lib/uiStyle.js'
import { readQaBusRampageRequest, readQaStage6RideRequest, readQaStageRequest } from '../lib/qaSandbox.js'
import { setStage6RacerLegDevOverride } from '../lib/slteraRacerBonus.js'
import { readQaBeachRideRequest } from '../lib/qaSandbox.js'
import { setBikeBeachLegDevOverride } from '../lib/slteraRacerBonus.js'

const DARK_GUTTER = '#0a0810'
// 2026-11-08 타이틀 정리 1단계: 로비는 어두운 칠판 화면이라 여백도 어둡게 둔다(크림 띠 충돌 제거). 크림 여백은 타이틀만.
const CREAM_GUTTER_SCREENS = new Set(['title'])

const LOBBY_MUSIC_SUB_SCREENS = new Set(['coinShop', 'ranking', 'missionCenter'])
// 런 종료 후 로비 이동은 클라우드 저장을 기다리되, 저장이 실패·지연(오프라인)돼도 막지 않는다.
// 진행도는 checkpointRun으로 로컬에 남고 5초 재시도 루프가 이어서 올린다.
const LEAVE_GAMEPLAY_SAVE_WAIT_MS = 4000
const GAME_HISTORY_KEY = 'ezsGame'

function pushGameHistoryEntry() {
  if (typeof window === 'undefined' || window.history.state?.[GAME_HISTORY_KEY]) return
  window.history.pushState({ ...(window.history.state || {}), [GAME_HISTORY_KEY]: true }, '')
}

const loadRosariRoom = () => import('./RosariRoom.jsx')
const loadLobby = () => import('./Lobby.jsx')
const loadGameplayScreen = () => import('./GameplayScreen.jsx')
const loadCoinShop = () => import('./CoinShop.jsx')
const loadUserRanking = () => import('./UserRanking.jsx')
const loadStageRanking = () => import('./StageRanking.jsx')
const loadMissionCenter = () => import('./MissionCenter.jsx')

const loadTitleScreen = () => import('./TitleScreen.jsx')

const RosariRoom = lazy(loadRosariRoom)
const TitleScreen = lazy(loadTitleScreen)
const Lobby = lazy(loadLobby)
const GameplayScreen = lazy(loadGameplayScreen)
const SfxLayer = lazy(() => import('./SfxLayer.jsx'))
const CoinShop = lazy(loadCoinShop)
const UserRanking = lazy(loadUserRanking)
const StageRanking = lazy(loadStageRanking)
const MissionCenter = lazy(loadMissionCenter)
// DEV 전용 QA 전환 컷(?qaStage=…&qaRide=1). 프로덕션에서는 import.meta.env.DEV가 false라 청크째 빠진다.
const QaStageTransition = import.meta.env.DEV ? lazy(() => import('./QaStageTransition.jsx')) : null

// 화면 청크는 해시 파일명이라 새 배포가 올라가면 옛 파일이 사라진다. 배포 전에 열어 둔 탭이 그때
// 처음 미션·상점 등을 열면 옛 청크를 받으려다 index.html(SPA 폴백)을 받아 "이 화면을 불러오지
// 못했습니다"가 뜬다(2026-11-01 미션 화면). 접속 직후 한가할 때 모든 화면 청크를 미리 받아 두면
// 모듈이 메모리에 남아 이후 배포와 상관없이 열린다. import()는 같은 모듈을 한 번만 받는다.
export const DEFERRED_SCREEN_PREFETCH_DELAY_MS = 5000
const DEFERRED_SCREEN_LOADERS = [
  loadLobby, loadMissionCenter, loadCoinShop, loadUserRanking, loadStageRanking, loadRosariRoom,
  loadGameplayScreen, () => import('./HUD.jsx'), loadGameCanvas,
  // 런 출구 "타이틀로 돌아가기"(2026-11-29): 로그인 복귀(auth-return)로 시작한 세션은 타이틀 청크가 없어
  // 첫 이동 때 로딩 화면이 끼고 타이틀 BGM이 늦게 붙는다. 미리 받아 둔다.
  loadTitleScreen,
]

export function prefetchDeferredScreens(loaders = DEFERRED_SCREEN_LOADERS) {
  return Promise.allSettled(loaders.map((load) => load()))
}

// 옛 배포의 청크를 못 받은 경우(브라우저마다 문구가 다르다). 이때는 새로고침만이 해결책이다.
export function isStaleChunkError(error) {
  const message = String(error?.message ?? error ?? '')
  return /dynamically imported module|Importing a module script failed|Failed to load module script|Unable to preload CSS/i.test(message)
}

let runtimeUtilitiesInitialized = false

// 스테이지1 스토리 컷은 처음 한 번만 보여준다. 새 저장 키 없이 이미 저장되는 데이터로 판단한다:
// 계정 진행도에 플레이 기록(activity.lastStageId — 스테이지 입장 시 기록)이나 런 기록(totalRuns·
// stage1Clears)이 있으면 이미 본 것이다. 게스트·하이드레이션 전에는 기록이 없으니 이 세션 안에서만
// 한 번 본 것으로 기억한다(새로고침하면 새 게스트라 다시 본다).
function hasPersistedStageEntry(authUser) {
  try {
    if (!authUser?.uid || !isFirebaseProgressHydrated(authUser)) return false
    const { activity, progress } = getFirebaseProgressRuntimeSnapshot()
    const records = progress?.records ?? {}
    return !!activity?.lastStageId || (records.totalRuns ?? 0) > 0 || (records.stage1Clears ?? 0) > 0
  } catch {
    return false
  }
}

// Stage 2~6 인트로: 그 스테이지를 이미 클리어한 계정이면 본 것으로 친다(새 저장 키 없음).
function hasPersistedStageClear(authUser, stageId) {
  try {
    if (!authUser?.uid || !isFirebaseProgressHydrated(authUser)) return false
    const records = getFirebaseProgressRuntimeSnapshot()?.progress?.records ?? {}
    return (records[`${stageId}Clears`] ?? 0) > 0
  } catch {
    return false
  }
}

// 타이틀 START 분기(2026-11-03 Terry 승인): 런을 한 번도 끝내지 않은 첫 플레이어는 로비를 건너뛰고
// 바로 Stage 1 흐름(스토리 → 런)으로 들어간다. 새 저장 키 없이 기존 진행도 records로 판단한다.
// 로그인했는데 진행도가 아직 안 붙었으면 기존 플레이어일 수 있으니 로비(현행)로 보낸다.
// 게스트는 저장 기록이 없으므로 이 세션에서 런에 들어간 적이 있으면(sessionRunOwners) 돌아온 것으로 본다.
export function hasFinishedRun(authUser) {
  try {
    if (!authUser?.uid) return false
    if (!isFirebaseProgressHydrated(authUser)) return true
    const records = getFirebaseProgressRuntimeSnapshot()?.progress?.records ?? {}
    return (records.totalRuns ?? 0) > 0 || (records.stage1Clears ?? 0) > 0
  } catch {
    return true
  }
}

function initializeRuntimeUtilities() {
  if (runtimeUtilitiesInitialized) return
  runtimeUtilitiesInitialized = true
  initPlaytestLogger()
  initKeyboardInput()
}

export default function ReadyGameApp({
  authStatus,
  authUser,
  progressStatus,
}) {
  const [screen, setScreen] = useState(() => hasPendingStartAfterLogin() ? 'auth-return' : 'title')
  const [prevScreen, setPrevScreen] = useState('title')
  const [rankingStageId, setRankingStageId] = useState(null)
  const [mobileJoystickEnabled, setMobileJoystickEnabled] = useState(false)
  const [devCheatsVisible, setDevCheatsVisible] = useState(false)
  const [devAllStagesUnlocked, setDevAllStagesUnlocked] = useState(false)
  const [showGameoverResultImmediately, setShowGameoverResultImmediately] = useState(false)
  const [weaponEncyclopediaRequest, setWeaponEncyclopediaRequest] = useState(null)
  const phoneFrameRef = useRef(null)
  const stageIntroSeenRef = useRef(new Set())
  const sessionRunOwnersRef = useRef(new Set())
  // DEV 전용 QA 샌드박스 진입(?qaStage=stage7). 페이지당 한 번만 처리한다.
  const qaEntryHandledRef = useRef(false)
  const [qaTransitionStageId, setQaTransitionStageId] = useState(null)

  useEffect(() => {
    let stopped = false
    // 5초 주기에서는 클라우드 진행도 저장을 하지 않는다(Terry 2026-11-19): 로그인 계정의 저장 노드
    // 전체를 5초마다 다시 쓰던 것이 로그인 상태에서만 생기는 끊김의 원인이었다. 주기 틱은 랭킹
    // 재시도만 하고, 진행도 재확인은 네트워크가 돌아왔을 때(online)만 한다.
    const retry = (reconcileProgress) => {
      void import('../store/useGameStore.js').then(({useGameStore}) => {
        if (stopped) return
        if (reconcileProgress && authUser?.uid) void useGameStore.getState().reconcileCloudProgress()
        return useGameStore.getState().retryRankingSubmission()
      }).catch(() => {})
    }
    const onTick = () => retry(false)
    const onOnline = () => retry(true)
    const timer = window.setInterval(onTick,5000)
    window.addEventListener('online',onOnline)
    return () => { stopped = true; window.clearInterval(timer); window.removeEventListener('online',onOnline) }
  },[authUser?.uid])

  // 랭킹은 런이 끝날 때 한 번만 쓴다(0점 런 포함, useGameStore.finishRankingRun). 타이틀·로사리 방만
  // 보고 나간 방문은 학교에 들어간 게 아니라 랭킹에 쓰지 않는다(2026-10-27 쓰기 폭주 정리).

  useEffect(() => {
    let stopped = false
    const recordVisit = () => {
      void import('../lib/firebaseAdminVisitors.js').then(({ recordAdminVisitor }) => (
        stopped ? undefined : recordAdminVisitor(authUser ?? null, { enteredStage: screen === 'game' })
      )).catch(() => {
        if (stopped) return
        void import('../store/useGameStore.js').then(({ useGameStore }) => {
          if (!stopped) useGameStore.setState({ progressSaveWarning: t('persistence.saveFailed') })
        })
      })
    }
    recordVisit()
    window.addEventListener('online', recordVisit)
    return () => { stopped = true; window.removeEventListener('online', recordVisit) }
  }, [authUser?.uid, screen])

  useEffect(() => {
    initializeRuntimeUtilities()
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => { void prefetchDeferredScreens() }, DEFERRED_SCREEN_PREFETCH_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (screen !== 'auth-return') return
    if (authStatus === 'signedIn' && authUser?.uid) {
      clearPendingStartAfterLogin()
      setScreen('lobby')
      return
    }
    if (['signedOut', 'unconfigured', 'error'].includes(authStatus)) {
      clearPendingStartAfterLogin()
      setScreen('title')
    }
  }, [authStatus, authUser?.uid, screen])

  useEffect(() => {
    const ready = progressStatus === 'ready' && isFirebaseProgressHydrated(authUser)
    const settings = ready ? loadTitleSettings() : null
    setDevAllStagesUnlocked(settings ? settings.unlockAllStagesCheat : false)
    // 계정 진행도가 준비되면 저장된 언어를 적용한다. 로그인 전에는 브라우저 언어를 쓴다.
    if (settings) applyLanguage(settings.language)
  }, [authUser?.uid, progressStatus])

  const [fullBleedViewport, setFullBleedViewport] = useState(isPortraitViewport)

  useEffect(() => {
    const update = () => setFullBleedViewport(isPortraitViewport())
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [])

  useEffect(() => {
    function updateMobileInputMode() {
      setMobileJoystickEnabled(isMobileJoystickEnvironment())
    }

    updateMobileInputMode()
    const media = window.matchMedia?.('(pointer: coarse)')
    media?.addEventListener?.('change', updateMobileInputMode)
    window.addEventListener('resize', updateMobileInputMode)
    return () => {
      media?.removeEventListener?.('change', updateMobileInputMode)
      window.removeEventListener('resize', updateMobileInputMode)
    }
  }, [])

  const startGame = async (stageId, { qaSandbox = false } = {}) => {
    // Stage entry must never be blocked by Google/Firebase progress hydration.
    // Guest or failed-cloud sessions run on in-memory default progress; cloud save is optional.
    try {
      const { useGameStore } = await import('../store/useGameStore.js')
      // QA 샌드박스(DEV 전용): 스토리 인트로·세션 기록 없이 바로 런. 스토어가 DEV·비공개 스테이지를 다시 확인한다.
      if (qaSandbox === true) {
        if (useGameStore.getState().resetGame(stageId, { qaSandbox: true }) === false) return
        setShowGameoverResultImmediately(false)
        setScreen('game')
        return
      }
      // resetGame이 activity를 이번 입장으로 갱신하므로 "이미 봤는지"는 그 전에 읽는다.
      const introOwner = authUser?.uid ?? 'guest'
      // Stage 1은 기존 규칙(계정 기록 또는 이 세션에서 본 적 있으면 생략), Stage 2~6은 스테이지별로
      // 이 세션에서 한 번 + 그 스테이지 클리어 기록(stage6Clears 등)이 있으면 생략. 대사가 없는 스테이지(7~10)는 store가 무시한다.
      const introKey = stageId === 'stage1' ? introOwner : `${introOwner}:${stageId}`
      const introAlreadySeen = stageIntroSeenRef.current.has(introKey)
        || (stageId === 'stage1' ? hasPersistedStageEntry(authUser) : hasPersistedStageClear(authUser, stageId))
      if (useGameStore.getState().resetGame(stageId) === false) return
      sessionRunOwnersRef.current.add(introOwner)
      if (!introAlreadySeen) {
        stageIntroSeenRef.current.add(introKey)
        if (stageId === 'stage1') useGameStore.getState().startStage1Intro()
        else useGameStore.getState().startStageIntro?.(stageId)
      }
      setShowGameoverResultImmediately(false)
      setScreen('game')
    } catch {
      setScreen('game-load-failed')
    }
  }

  // DEV 전용 URL 진입: ?qaStage=stage7 → 샌드박스 런, ?qaStage=stage7&qaRide=1 → 바이크 전환 컷 → 샌드박스 런.
  // 로그인 상태가 정해진 뒤(로그인 계정은 진행도 불러오기까지 끝난 뒤)에만 시작한다 — 판 도중 진행도가
  // 붙으면 reloadPersistentProgress가 플레이어를 다시 만든다. 프로덕션에서는 아무것도 하지 않는다.
  useEffect(() => {
    if (!import.meta.env.DEV || qaEntryHandledRef.current || screen === 'auth-return') return
    const busRampage = readQaBusRampageRequest(window.location.search)
    const request = busRampage ? null : readQaStageRequest(window.location.search)
    if (!request && !busRampage) return
    const authSettled = ['signedOut', 'unconfigured', 'error'].includes(authStatus)
      || (authStatus === 'signedIn' && ['ready', 'error'].includes(progressStatus))
    if (!authSettled) return
    qaEntryHandledRef.current = true
    // ?qaBusRampage=1 → 버스 판 샌드박스(lib/busRampage.js). 저장·기록·랭킹·GA4 쓰기 없음.
    if (busRampage) {
      console.info('[QA sandbox] bus rampage — 저장·기록·랭킹·GA4 쓰기 없음')
      void import('../store/useGameStore.js').then(({ useGameStore }) => {
        if (!useGameStore.getState().startQaBusRampage()) return
        setShowGameoverResultImmediately(false)
        setScreen('game')
      }).catch(() => setScreen('game-load-failed'))
      return
    }
    console.info(`[QA sandbox] ${request.stageId}${request.ride ? ' (ride transition)' : ''} — 저장·기록·랭킹·GA4 쓰기 없음`)
    if (request.ride) setQaTransitionStageId(request.stageId)
    else void startGame(request.stageId, { qaSandbox: true })
  }, [authStatus, authUser?.uid, progressStatus, screen])

  // DEV 전용: ?qaStage6Ride=1 → 실제 Stage 6 탈출 뒤 6→7 바이크 레이서 구간(점수 가산 포함)을 켠다.
  useEffect(() => {
    if (!import.meta.env.DEV || !readQaStage6RideRequest(window.location.search)) return
    setStage6RacerLegDevOverride(true)
    console.info('[QA] Stage 6 → 7 바이크 레이서 구간 켬 (실제 Stage 6 판: 레이서 킬 × 1점 가산)')
  }, [])

  // DEV 전용: ?qaBeachRide=1 → 실제 스테이지 탈출 뒤 마을 해변 바이크 구간(점수 가산 포함, 결과창으로 복귀)을 켠다.
  useEffect(() => {
    if (!import.meta.env.DEV || !readQaBeachRideRequest(window.location.search)) return
    setBikeBeachLegDevOverride(true)
    console.info('[QA] 마을 해변 바이크 구간 켬 (실제 판: 레이서 킬 × 1점 가산 → 결과창)')
  }, [])

  const finishQaTransition = () => {
    const stageId = qaTransitionStageId
    setQaTransitionStageId(null)
    if (stageId) void startGame(stageId, { qaSandbox: true })
  }

  const startFromTitle = () => {
    const owner = authUser?.uid ?? 'guest'
    if (sessionRunOwnersRef.current.has(owner) || hasFinishedRun(authUser)) {
      setScreen('lobby')
      return
    }
    void startGame('stage1')
  }

  const setImmediateGameoverResultForGameReturn = (from) => {
    if (from === 'game') {
      void import('../store/useGameStore.js').then(({ useGameStore }) => {
        setShowGameoverResultImmediately(useGameStore.getState().phase === 'gameover')
      })
    } else {
      setShowGameoverResultImmediately(false)
    }
  }

  const openCoinShopFrom = (from) => {
    setImmediateGameoverResultForGameReturn(from)
    setPrevScreen(from)
    setScreen('coinShop')
  }

  const openRankingFrom = (from, stageId = null) => {
    setImmediateGameoverResultForGameReturn(from)
    setPrevScreen(from)
    setRankingStageId(stageId)
    setScreen('ranking')
  }

  const openMissionCenterFrom = (from) => {
    setImmediateGameoverResultForGameReturn(from)
    setPrevScreen(from)
    setScreen('missionCenter')
  }

  const openWeaponEncyclopedia = (weaponId = null) => {
    setWeaponEncyclopediaRequest({ weaponId })
    setScreen('lobby')
  }

  const returnToPreviousScreen = () => {
    const nextScreen = prevScreen === 'game' || prevScreen === 'lobby' ? prevScreen : 'title'
    setScreen(nextScreen)
  }

  // 모든 런 종료 출구(결과창·탈출 성공·일시정지 로비 복귀·뒤로가기)는 무조건 로비로 간다.
  // 저장 실패(false)·예외·무응답 어느 것도 이동을 막지 않는다. 실패 경고는 store가 이미 띄운다.
  const leavingGameplayRef = useRef(false)
  // target: 'lobby' (every run exit), 'title' (the "타이틀로 돌아가기" button under every run-exit lobby
  // button, 2026-11-29 Terry — same save/ranking path, only the destination differs) or 'rosariRoom'
  // (escape result "방에서 입어보기", signed-in only).
  const leaveGameplay = async (target = 'lobby') => {
    if (leavingGameplayRef.current) return
    leavingGameplayRef.current = true
    let timer = null
    let restarted = false
    try {
      const { useGameStore } = await import('../store/useGameStore.js')
      const leavingGameKey = useGameStore.getState().gameKey
      // Leaving to the lobby ends the run (e.g. a clear the player did not continue): its one ranking write.
      useGameStore.getState().finishRankingRun?.('end')
      await Promise.race([
        Promise.resolve(useGameStore.getState().flushProgressBeforeTransition?.()),
        new Promise((resolve) => { timer = window.setTimeout(resolve, LEAVE_GAMEPLAY_SAVE_WAIT_MS) }),
      ])
      // 저장을 기다리는 동안 결과창에서 「다시시작」을 눌렀으면 그 새 판을 하게 둔다.
      restarted = useGameStore.getState().gameKey !== leavingGameKey
    } catch {
      // 저장 실패는 로비 이동을 막지 않는다.
    } finally {
      if (timer) window.clearTimeout(timer)
      leavingGameplayRef.current = false
      if (!restarted) setScreen(target === 'rosariRoom' ? 'rosariRoom' : target === 'title' ? 'title' : 'lobby')
    }
  }

  // 브라우저/안드로이드 뒤로가기: 게임 진입 시 history 항목을 하나 쌓아 앱 밖(빈 화면·이전 사이트)으로
  // 나가지 않게 한다. 플레이 중이면 먼저 일시정지, 그 외(일시정지·레벨업·결과창)는 런을 끝내고 로비로.
  const screenRef = useRef(screen)
  const prevScreenRef = useRef(prevScreen)
  screenRef.current = screen
  prevScreenRef.current = prevScreen
  const leaveGameplayRef = useRef(leaveGameplay)
  leaveGameplayRef.current = leaveGameplay

  useEffect(() => {
    if (screen === 'game') pushGameHistoryEntry()
  }, [screen])

  useEffect(() => {
    const onPopState = () => {
      const current = screenRef.current
      const inRunSubScreen = prevScreenRef.current === 'game' && LOBBY_MUSIC_SUB_SCREENS.has(current)
      if (current !== 'game' && !inRunSubScreen) return
      if (inRunSubScreen) {
        setImmediateGameoverResultForGameReturn('game')
        setScreen('game')
        pushGameHistoryEntry()
        return
      }
      void import('../store/useGameStore.js').then(({ useGameStore }) => {
        const store = useGameStore.getState()
        // 잠옷 히트스톱(0.2초 정지, pauseSource 'hitstop') 중 뒤로가기는 진행 중 판처럼 일시정지로 바꾼다(판을 끝내지 않는다).
        if (store.phase === 'playing' || (store.phase === 'paused' && store.pauseSource === 'hitstop')) {
          store.pauseGame?.('manual')
          pushGameHistoryEntry()
          return
        }
        if (store.phase === 'levelup') useGameStore.setState({ phase: 'paused', pauseSource: 'manual' })
        if (useGameStore.getState().phase === 'paused') useGameStore.getState().quitPausedRun?.()
        return leaveGameplayRef.current()
      }).catch(() => setScreen('lobby'))
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  // 넓은 웹 화면: 좌우 단색 여백 + 중앙 9:16 세로 프레임(6a72e281 복원 구조). 2026-10-31 Terry: 거터 그림 제거.
  // 2026-11-03 타이틀 밝게(Terry): 타이틀에서만 하늘·크림과 맞는 크림 단색 여백(11-08부터 로비는 어두운 여백). 게임 플레이 등
  // 나머지 화면은 어두운 #0a0810 그대로 — 어두운 플레이 화면 옆 크림 띠는 눈부시다.
  // 세로로 긴 화면(실제 휴대폰·TWA)은 프레임 없이 전체화면 그대로 쓴다.
  const viewportStyle = {
    ...styles.viewport,
    ...(fullBleedViewport ? null : { backgroundColor: CREAM_GUTTER_SCREENS.has(screen) ? sunnyPalette.cream : DARK_GUTTER }),
  }
  const phoneFrameStyle = fullBleedViewport
    ? { ...styles.phoneFrame, ...styles.phoneFrameFullBleed }
    : styles.phoneFrame

  return (
    <div style={viewportStyle} data-viewport-mode={fullBleedViewport ? 'full' : 'framed'}>
      <ErrorBoundary fallback={null}>
        <TapFeedbackBurst />
        <Suspense fallback={null}><SfxLayer /></Suspense>
        {/* Lobby music keeps playing on lobby-side sub screens; LobbyBgm shares one stream by URL.
            Sub screens opened from a run (results/pause -> shop, ranking, missions) play it too,
            so music never goes silent mid-session (owner rule 2026-10-27). */}
        {/* 로자리의 방은 로비 좌상단에서 들어오는 로비의 자식 화면이라 로비 곡을 그대로 유지한다.
            단, 'rosariRoom'을 LOBBY_MUSIC_SUB_SCREENS에 넣지는 않는다 — 그 Set은 아래 뒤로가기
            판정(inRunSubScreen = prevScreenRef.current === 'game' && LOBBY_MUSIC_SUB_SCREENS.has(current))과
            공유되므로, Set에 넣으면 런이 끝난 뒤 방에서 뒤로가기 할 때 이미 끝난 런의 게임 화면으로 튄다. */}
        {(LOBBY_MUSIC_SUB_SCREENS.has(screen) || screen === 'rosariRoom') && <LobbyBgm />}
      </ErrorBoundary>
      <div ref={phoneFrameRef} style={phoneFrameStyle}>
        {screen === 'auth-return' && <ScreenLoading label={t('loading.game')} />}
        {screen === 'title' && (
          <ErrorBoundary fallback={({ error, retry, reload }) => <ScreenFailure label={t('loading.game')} error={error} retry={retry} reload={reload} />}>
            <Suspense fallback={<ScreenLoading label={t('loading.game')} />}>
              <TitleScreen
                onEnterLobby={() => setScreen('lobby')}
                onStart={startFromTitle}
                devCheatsVisible={devCheatsVisible}
                onRevealDevCheats={() => setDevCheatsVisible(true)}
                onUnlockAllStages={() => setDevAllStagesUnlocked(true)}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {/* 로자리의 방은 로비(스테이지 선택) 좌상단에서 들어온다 → 나갈 때도 로비로 돌아간다.
            타이틀로 보내면 스테이지 선택으로 되돌아갈 길이 없어진다(2026-10-29 Terry 지시). */}
        {screen === 'rosariRoom' && (
          <ErrorBoundary fallback={({ error, retry, reload }) => <ScreenFailure label={t('rosariRoom.title')} error={error} retry={retry} reload={reload} onBack={() => setScreen('lobby')} />}>
            <Suspense fallback={<ScreenLoading label={t('rosariRoom.title')} />}>
              <RosariRoom onBack={() => setScreen('lobby')} />
            </Suspense>
          </ErrorBoundary>
        )}

        {screen === 'lobby' && (
          <ErrorBoundary fallback={({ error, retry, reload }) => <ScreenFailure label={t('loading.game')} error={error} retry={retry} reload={reload} onBack={() => setScreen('title')} />}>
            <Suspense fallback={<ScreenLoading label={t('loading.game')} />}>
              <Lobby
                onStartStage={startGame}
                onOpenCoinShop={() => openCoinShopFrom('lobby')}
                onOpenRanking={(stageId) => openRankingFrom('lobby', stageId)}
                onOpenMissionCenter={() => openMissionCenterFrom('lobby')}
                onOpenRosariRoom={() => setScreen('rosariRoom')}
                onLogoutToTitle={() => setScreen('title')}
                devAllStagesUnlocked={devAllStagesUnlocked}
                weaponEncyclopediaRequest={weaponEncyclopediaRequest}
                onWeaponEncyclopediaRequestHandled={() => setWeaponEncyclopediaRequest(null)}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {/* 상점·랭킹·미션도 화면 단위 경계로 감싼다. 경계가 없으면 이 화면의 오류가 앱 전체를
            빈 화면으로 만들고, 게임에서 왔을 때는 결과 화면까지 잃는다. 이전 화면으로 돌아갈 길을 둔다. */}
        {screen === 'coinShop' && (
          <ErrorBoundary fallback={({ error, retry, reload }) => <ScreenFailure label={t('lobby.shop')} error={error} retry={retry} reload={reload} onBack={returnToPreviousScreen} />}>
            <Suspense fallback={<ScreenLoading label={t('loading.shop')} />}>
              <CoinShop
                onBack={returnToPreviousScreen}
                backLabel={prevScreen === 'game' ? t('back.toResult') : prevScreen === 'lobby' ? t('back.toLobby') : t('back.toTitle')}
                onGoToTitle={prevScreen === 'lobby' ? () => setScreen('title') : undefined}
                onOpenWeaponDetails={openWeaponEncyclopedia}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {screen === 'ranking' && (
          <ErrorBoundary fallback={({ error, retry, reload }) => <ScreenFailure label={t('lobby.ranking')} error={error} retry={retry} reload={reload} onBack={returnToPreviousScreen} />}>
            <Suspense fallback={<ScreenLoading label={t('loading.ranking')} />}>
              {rankingStageId
                ? <StageRanking stageId={rankingStageId} onBack={returnToPreviousScreen} />
                : <UserRanking onBack={returnToPreviousScreen} />}
            </Suspense>
          </ErrorBoundary>
        )}

        {screen === 'missionCenter' && (
          <ErrorBoundary fallback={({ error, retry, reload }) => <ScreenFailure label={t('lobby.missions')} error={error} retry={retry} reload={reload} onBack={returnToPreviousScreen} />}>
            <Suspense fallback={<ScreenLoading label={t('loading.missions')} />}>
              <MissionCenter onBack={returnToPreviousScreen} />
            </Suspense>
          </ErrorBoundary>
        )}

        {(screen === 'game' || (screen === 'ranking' && prevScreen === 'game')) && (
          <div hidden={screen !== 'game'} style={{ display: screen === 'game' ? 'contents' : 'none' }}>
          <ErrorBoundary fallback={({ error, retry, reload }) => <ScreenFailure label={t('loading.game')} error={error} retry={retry} reload={reload} onBack={() => setScreen('lobby')} />}>
            <Suspense fallback={<ScreenLoading label={t('loading.game')} />}>
              <GameplayScreen
                isActive={screen === 'game'}
                mobileJoystickEnabled={mobileJoystickEnabled}
                phoneFrameRef={phoneFrameRef}
                onOpenCoinShop={() => openCoinShopFrom('game')}
                onGoToTitle={() => leaveGameplay('title')}
                onGoToLobby={leaveGameplay}
                onGoToRanking={() => openRankingFrom('game')}
                onOpenMissionCenter={() => openMissionCenterFrom('game')}
                onOpenWeaponEncyclopedia={openWeaponEncyclopedia}
                onOpenRosariRoom={() => leaveGameplay('rosariRoom')}
                devCheatsVisible={devCheatsVisible}
                showGameoverResultImmediately={showGameoverResultImmediately}
              />
            </Suspense>
          </ErrorBoundary>
          </div>
        )}

        {screen === 'game-load-failed' && (
          <ScreenFailure label={t('loading.game')} onBack={() => setScreen('lobby')} />
        )}

        {QaStageTransition && qaTransitionStageId && (
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <QaStageTransition onDone={finishQaTransition} />
            </Suspense>
          </ErrorBoundary>
        )}

      </div>
    </div>
  )
}

function ScreenLoading({ label }) {
  return <div style={styles.screenLoading}>{label}</div>
}

// error를 화면에 그대로 띄운다. 릴리스 AAB에는 WebView 콘솔이 없어서(webContentsDebugging
// 비활성) 실기기에서 터지면 원인을 볼 방법이 이 화면밖에 없다 — 2026-08-11 v40에서
// 로비 설정 버튼이 이 폴백으로 떨어졌는데 메시지가 없어 원인 추적이 막혔다.
function ScreenFailure({ label, error = null, retry = null, reload = () => window.location.reload(), onBack = null }) {
  const detail = error ? (error.stack || error.message || String(error)) : ''
  return (
    <main role="alert" data-testid="deferred-screen-failure" style={styles.screenFailure}>
      <h1 style={styles.screenFailureTitle}>{label}</h1>
      <p style={styles.screenFailureMessage}>{isStaleChunkError(error) ? t('screenFailure.newVersion') : t('screenFailure.body', null, '이 화면을 불러오지 못했습니다.')}</p>
      {detail && <pre data-testid="screen-failure-detail" style={styles.screenFailureDetail}>{detail}</pre>}
      <div style={styles.screenFailureActions}>
        {retry && <button type="button" style={styles.screenFailureButton} onClick={retry}>{t('common.retry')}</button>}
        {onBack && <button type="button" style={styles.screenFailureButton} onClick={onBack}>{t('screenFailure.back', null, '이전 화면')}</button>}
        <button type="button" style={styles.screenFailureButton} onClick={reload}>{t('common.reload', null, '새로고침')}</button>
      </div>
    </main>
  )
}

const styles = {
  screenFailureDetail: {
    maxWidth: '92vw', maxHeight: '38vh', overflow: 'auto', margin: 0, padding: '10px 12px',
    background: '#140f24', border: '1px solid #4c3a7a', borderRadius: 8, color: '#ffd0d0',
    fontSize: 11, lineHeight: 1.45, textAlign: 'left', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
  },
  viewport: {
    width: '100vw',
    height: '100vh',
    maxHeight: '100dvh',
    backgroundColor: DARK_GUTTER,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  screenLoading: {
    position: 'absolute',
    inset: 0,
    display: 'grid',
    placeItems: 'center',
    background: '#16121d',
    color: '#f8fafc',
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    fontWeight: 800,
    zIndex: 20,
  },
  screenFailure: {
    position: 'absolute', inset: 0, display: 'grid', placeContent: 'center', gap: 16, padding: 24,
    background: '#16121d', color: '#f8fafc', textAlign: 'center', zIndex: 20,
  },
  screenFailureTitle: { margin: 0, fontSize: 'clamp(24px, 5vw, 34px)' },
  screenFailureMessage: { margin: 0, fontWeight: 700 },
  screenFailureActions: { display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' },
  screenFailureButton: {
    minHeight: 44, padding: '10px 22px', border: '2px solid #f8fafc', borderRadius: 10,
    background: '#2b145b', color: '#f8fafc', fontWeight: 800, cursor: 'pointer',
  },
  phoneFrame: {
    position: 'relative',

    // 100dvh를 지원하는 프로젝트의 웹 지원 범위에서 동적 주소창 높이를 반영한다.
    width: 'min(100vw, 720px, 56.25dvh)',
    aspectRatio: '9 / 16',
    height: 'auto',
    maxHeight: 'min(100vh, 100dvh, 1280px)',
    flex: '0 0 auto',
    touchAction: 'none',
    overscrollBehavior: 'none',
    userSelect: 'none',
    WebkitUserSelect: 'none',
    overflow: 'hidden',
    background: '#16121d',
  },
  phoneFrameFullBleed: {
    width: '100vw',
    height: '100dvh',
    aspectRatio: 'auto',
    maxHeight: 'none',
  },
}

// 가로:세로가 3:4 이하(세로로 긴 화면)면 휴대폰/TWA로 보고 전체화면으로 쓴다.
function isPortraitViewport() {
  if (typeof window === 'undefined') return true
  const w = window.innerWidth || 0
  const h = window.innerHeight || 0
  if (!w || !h) return true
  return w / h <= 0.75
}
