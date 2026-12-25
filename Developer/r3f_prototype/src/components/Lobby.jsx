// 로비(허브). 타이틀 "게임 시작" 게이트 통과 후 진입한다.
// 상단 sticky 상태바 + 스테이지 리스트 스크롤. 스테이지 선택·상점·랭킹·무기·설정 진입점.
//
// App.jsx가 주입할 prop 계약:
//   onStartStage(stageId)  — 스테이지 카드 "입장하기" → 게임 시작(App.startGame)
//   onOpenCoinShop()       — 코인상점 화면 진입
//   onOpenRanking(stageId?) — 랭킹 상세 화면 진입(stageId 있으면 해당 스테이지 보드, 없으면 글로벌)
//   onOpenRosariRoom()     — 「로자리의 방」 화면 진입. 상태바 우상단 버튼이 호출한다.
//                            로그인 유저에게만 보인다(게스트는 저장이 탭 메모리뿐이라 서버 검증이 없다 —
//                            rosari_model_generations_outfit_contract_2026-10-28.md §5).
// (설정/닉네임/무기/음악실 모달은 로비 내부에서 자체 처리 — App 배선 불필요)
import { useEffect, useMemo, useRef, useState } from 'react'
import { VISIBLE_STAGE_IDS, getStageConfig, isStageUnlocked } from '../lib/stageConfig.js'
import { load as loadPlayerRecords } from '../lib/playerRecords.js'
import { isFirebaseProgressHydrated } from '../lib/firebaseProgress.js'
import { formatSurvivalTime } from '../lib/userRanking.js'
import { displayNickname, getSavedNickname } from '../lib/userNickname.js'
import { getGuestRankingNickname, getRankingUser } from '../lib/guestRankingIdentity.js'
import { fetchMyStageBests, getActiveSeason } from '../lib/firebaseRanking.js'
import { loadStageBossPreview, STAGE_BOSS_PREVIEW_EVENT } from '../lib/graphicsStudioConfig.js'
import { playSfx } from '../lib/sfxRegistry.js'
import { schoolButton, schoolPanel, uiBorders, uiPalette, uiShadows, uiType } from '../lib/uiStyle.js'
import { stageTitle, t as translate, useLocale, useT } from '../lib/i18n.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { useGameStore } from '../store/useGameStore.js'
import { countClaimableVisibleMissions } from '../lib/missionProgress.js'
import LobbyBgm from './LobbyBgm.jsx'
import WeaponModal from './WeaponModal.jsx'
import { isLongUnspaced } from '../lib/unspacedTitle.js'
import LobbySettingsModal from './LobbySettingsModal.jsx'
import MusicRoomModal from './MusicRoomModal.jsx'
import RosariRoomSignInPopup from './RosariRoomSignInPopup.jsx'
import LobbyBoss from './LobbyBoss.jsx'
import StageLockSprite from './StageLockSprite.jsx'
import LobbyIcon from './LobbyIcons.jsx'
import { lobbyPlaceBackground } from '../lib/lobbyPlaces.js'
import doodleUrl from '../assets/lobby_icons/doodle.svg'
import { preloadGameCanvasChunk } from './gameCanvasLoader.js'
import { preloadStageEntryAssets } from '../lib/stageEntryPreload.js'

const STAGE_UNLOCK_HINT_KEYS = {
  stage2: 'lobby.unlock.stage2',
  stage3: 'lobby.unlock.stage3',
  stage5: 'lobby.unlock.stage5',
  stage4: 'lobby.unlock.stage4',
  stage6: 'lobby.unlock.stage6',
  stage7: 'lobby.unlock.stage7',
  stage8: 'lobby.unlock.stage8',
  stage9: 'lobby.unlock.stage9',
  stage10: 'lobby.unlock.stage10',
}

// 카드 클릭 뒤 약 1초 동안 보스별 쇼타임을 보여준 뒤 해당 스테이지를 시작한다.
const STAGE_SHOWTIME_MS = 1000
const AMBIENT_DRIFT_INTERVAL_MS = 2400
const TOUCH_FEEDBACK_MS = 320
// 카드 그림 높이와 보스 몸 높이. 큰 카드에서는 모자·들어 올린 소품이 카드 틀 위로 살짝 넘어온다.
const HERO_STAGE_HEIGHT = 272
const HERO_BODY_HEIGHT = 236
const TILE_STAGE_HEIGHT = 112
const TILE_BODY_HEIGHT = 103
const STROKE = [[-2, 0], [2, 0], [0, -2], [0, 2], [-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5], [0, 3.5]].map(([x, y]) => `${x}px ${y}px 0 ${uiPalette.ink}`).join(', ')

export const BOSS_SHOWTIME = Object.freeze({
  B01: { labelKey: 'lobby.showtime.B01', label: '돌진!', sounds: [{ id: 'bossRoar', volume: 0.9, rate: 0.9 }, { id: 'bossSpawn', volume: 0.62, delay: 170 }] },
  B02: { labelKey: 'lobby.showtime.B02', label: '출석부 내려찍기!', sounds: [{ id: 'zombieTankGroan', volume: 0.78, rate: 1.12 }, { id: 'zombieRangedShoot', volume: 0.52, delay: 210, rate: 0.9 }] },
  B03: { labelKey: 'lobby.showtime.B03', label: '근육 포즈!', sounds: [{ id: 'zombieChargeRoar', volume: 0.82, rate: 0.82 }, { id: 'zombieGiantThud', volume: 0.72, delay: 240, rate: 1.05 }] },
  // 2026-11-08 Stage 5·6 공개: B04·B10·B05가 B01 '돌진!'으로 대체되던 것을 각 보스 라벨/기존 패턴 SFX로 연결.
  B04: { labelKey: 'lobby.showtime.B04', label: '국자 휘두르기!', sounds: [{ id: 'zombieTankGroan', volume: 0.78, rate: 0.95 }, { id: 'zombieGiantThud', volume: 0.66, delay: 220, rate: 1.1 }] },
  B10: { labelKey: 'lobby.showtime.B10', label: '결재!', sounds: [{ id: 'b10StampSlam', volume: 0.8 }] },
  B05: { labelKey: 'lobby.showtime.B05', label: '훈화 시작!', sounds: [{ id: 'stage6MicFeedback', volume: 0.6 }] },
  // 2026-12-01 Stage 7 공개: B11 학원 원장 '학원 차량 호출' — 전용 큐 b11BusCall(손종 '딸랑딸랑' + 짧은 '빵빵!', soundmini).
  B11: { labelKey: 'lobby.showtime.B11', label: '차량 호출!', sounds: [{ id: 'b11BusCall', volume: 0.8 }] },
  // 2026-12-09 Stage 8 공개: B12 상인회장 '주판알 튕기기' — 인게임 기술과 같은 큐(예고 '차르륵' → 발사 '따다다닥', soundmini 2026-12-06).
  B12: { labelKey: 'lobby.showtime.B12', label: '주판알 튕기기!', sounds: [{ id: 'b12AbacusWindup', volume: 0.75 }, { id: 'b12AbacusFlick', volume: 0.75, delay: 300 }] },
})

function lobbyMotionAllowed() {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true
  return !reduced && document.documentElement?.dataset?.reducedEffects !== 'true'
}

function nextAmbientPosition(random = Math.random) {
  return {
    x: Math.round((random() * 70 - 35) * 10) / 10,
    y: Math.round((random() * 70 - 35) * 10) / 10,
    scale: 1.08,
  }
}

function formatSeasonCountdown(season, nowMs = Date.now()) {
  if (!season.active) return translate('lobby.seasonPreparing')
  if (season.endsAt == null) return translate('lobby.seasonAlways')
  const remain = season.endsAt - nowMs
  if (remain <= 0) return translate('lobby.seasonEndingSoon')
  const days = Math.floor(remain / 86_400_000)
  const hours = Math.floor((remain % 86_400_000) / 3_600_000)
  if (days > 0) return translate('lobby.seasonEndsDays', { days, hours })
  const minutes = Math.floor((remain % 3_600_000) / 60_000)
  return translate('lobby.seasonEndsHours', { hours, minutes })
}

export default function Lobby({ onStartStage, onOpenCoinShop, onOpenRanking, onOpenMissionCenter, onOpenRosariRoom, onLogoutToTitle, devAllStagesUnlocked = false, weaponEncyclopediaRequest = null, onWeaponEncyclopediaRequestHandled }) {
  const t = useT()
  const authUser = useAuthStore((s) => s.user)
  const progressStatus = useAuthStore((s) => s.progressStatus)
  const missionProgress = useGameStore((s) => s.missionProgress)
  // 받을 수 있는 미션 보상 수. 게스트는 미션 체인이 없으므로 배지를 띄우지 않는다.
  const claimableMissionCount = useMemo(
    () => (authUser?.uid ? countClaimableVisibleMissions(missionProgress) : 0),
    [authUser?.uid, missionProgress],
  )
  const [nickname, setNickname] = useState(() => authUser ? getSavedNickname(authUser) : getGuestRankingNickname())
  useEffect(() => {
    let active = true
    if (authUser) setNickname(getSavedNickname(authUser))
    else {
      setNickname(getGuestRankingNickname())
      void getRankingUser(null).then(() => {
        if (active) setNickname(getGuestRankingNickname())
      }).catch(() => {})
    }
    return () => { active = false }
  }, [authUser?.uid, progressStatus])
  const goldTotal = useGameStore((s) => s.goldTotal)
  const [recordsRefreshVersion, setRecordsRefreshVersion] = useState(0)
  const [modal, setModal] = useState(() => weaponEncyclopediaRequest ? 'weapon' : null) // 'weapon' | 'settings' | 'music' | null
  const [weaponModalInitialId, setWeaponModalInitialId] = useState(() => weaponEncyclopediaRequest?.weaponId ?? null)
  const newlyUnlockedWeaponIds = useGameStore((s) => s.newlyUnlockedWeaponIds)
  const acknowledgeNewWeaponUnlocks = useGameStore((s) => s.acknowledgeNewWeaponUnlocks)
  const [stageBossPreview, setStageBossPreview] = useState(() => loadStageBossPreview())
  const [showtimeStageId, setShowtimeStageId] = useState(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButtonRef = useRef(null)
  const [rosariGateOpen, setRosariGateOpen] = useState(false)
  // 바깥 클릭 닫기는 생략(YAGNI) — 버튼 재클릭·Escape로 닫는다.
  useEffect(() => {
    if (!menuOpen) return undefined
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])
  const showtimeStageRef = useRef(null)
  const ambientDriftRef = useRef(null)
  const touchAmbientRef = useRef(null)
  const touchPulseRef = useRef(null)
  const touchAmbientTimerRef = useRef(null)
  const feedbackTimerRef = useRef(null)
  const feedbackButtonRef = useRef(null)

  const stageIds = VISIBLE_STAGE_IDS
  const locale = useLocale()
  // 시즌명은 로케일 문구일 수 있어 언어가 바뀌면 다시 계산한다.
  const season = useMemo(() => getActiveSeason(), [locale])

  useEffect(() => {
    const update = (event) => setStageBossPreview(event.detail ?? loadStageBossPreview())
    window.addEventListener(STAGE_BOSS_PREVIEW_EVENT, update)
    return () => window.removeEventListener(STAGE_BOSS_PREVIEW_EVENT, update)
  }, [])

  useEffect(() => {
    if (!weaponEncyclopediaRequest) return
    setWeaponModalInitialId(weaponEncyclopediaRequest.weaponId ?? null)
    setModal('weapon')
    onWeaponEncyclopediaRequestHandled?.()
  }, [weaponEncyclopediaRequest, onWeaponEncyclopediaRequestHandled])

  const records = useMemo(() => {
    if (!authUser?.uid) return {}
    if (progressStatus !== 'ready' || !isFirebaseProgressHydrated(authUser)) return null
    return loadPlayerRecords()
  }, [authUser?.uid, progressStatus, recordsRefreshVersion])

  // 입장 버튼 무한 펄스는 추천 카드 하나(열린 스테이지 중 가장 마지막)만 돌린다(transform만 바꿔 다시 칠하지 않는다).
  // 그 카드가 맨 위 큰 카드(hero)가 된다. DOM 순서(1→8)는 그대로 두고 보이는 순서만 바꾼다.
  const recommendedStageId = [...stageIds].reverse().find((id) => (
    (records == null ? id === 'stage1' : isStageUnlocked(id, records))
    && (getStageConfig(id).playable !== false || devAllStagesUnlocked)
  )) ?? null

  // "내 최고기록"은 본인 all-time 스테이지 랭킹 엔트리가 단일 출처다. 게스트는 users/{uid} 진행도가
  // 없어 위 records가 항상 비어 있으므로, 이 엔트리 없이는 방금 끝낸 판도 '기록 없음'으로 보였다.
  // 런 제출 상태가 바뀔 때마다 다시 읽어 로비 진입 직후 아직 쓰는 중이던 기록도 반영한다.
  const rankingSubmission = useGameStore((s) => s.rankingSubmission)
  const bestsOwner = authUser?.uid ?? 'guest'
  const [myStageBestsState, setMyStageBestsState] = useState({ owner: bestsOwner, bests: {} })
  // 계정이 바뀌면 이전 계정의 기록을 절대 보여주지 않는다.
  const myStageBests = myStageBestsState.owner === bestsOwner ? myStageBestsState.bests : {}
  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const rankingUser = authUser?.uid ? authUser : await getRankingUser(null)
        const bests = await fetchMyStageBests(rankingUser, stageIds)
        if (active) setMyStageBestsState({ owner: bestsOwner, bests: bests ?? {} })
      } catch {
        // 랭킹 읽기 실패는 로비를 막지 않는다. 로컬 기록만으로 표시한다.
      }
    })()
    return () => { active = false }
  }, [authUser?.uid, rankingSubmission])

  // 배경 빛덩이는 터치/포인터 지점으로 서서히 따라간다(CSS transform transition으로 이징).
  // ref로 transform만 직접 갱신 → 리렌더 없음. transform은 GPU 컴포지터 처리라 무부하.
  useEffect(() => {
    if (!lobbyMotionAllowed()) return
    const timer = window.setInterval(() => {
      const ambient = ambientDriftRef.current
      if (!ambient) return
      const next = nextAmbientPosition()
      ambient.style.transform = `translate3d(${next.x}%, ${next.y}%, 0) scale(${next.scale})`
    }, AMBIENT_DRIFT_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => () => {
    window.clearTimeout(touchAmbientTimerRef.current)
    window.clearTimeout(feedbackTimerRef.current)
  }, [])

  // The title/lobby keeps no WebGL context alive.  Only warm the JS chunk while
  // idle; GPU upload/compile remains in the actual gameplay Canvas.
  useEffect(() => {
    const warm = () => { preloadGameCanvasChunk().catch(() => {}) }
    const idleId = window.requestIdleCallback?.(warm, { timeout: 900 })
    const timeoutId = idleId == null ? window.setTimeout(warm, 80) : 0
    return () => {
      if (idleId != null) window.cancelIdleCallback?.(idleId)
      if (timeoutId) window.clearTimeout(timeoutId)
    }
  }, [])

  const handleLobbyPointerDown = (event) => {
    if (!lobbyMotionAllowed()) return
    // 가로 화면·데스크톱은 9:16 프레임 안에 로비를 그리므로 window가 아니라 로비 루트 기준으로 잰다.
    const rect = event.currentTarget.getBoundingClientRect()
    const fx = (event.clientX - rect.left) / (rect.width || 1)
    const fy = (event.clientY - rect.top) / (rect.height || 1)
    const x = fx - 0.5
    const y = fy - 0.5
    const touchAmbient = touchAmbientRef.current
    if (touchAmbient) {
      touchAmbient.style.opacity = '1'
      touchAmbient.style.transform = `translate3d(${Math.round(x * 45 * 10) / 10}%, ${Math.round(y * 45 * 10) / 10}%, 0) scale(1.1)`
      window.clearTimeout(touchAmbientTimerRef.current)
      touchAmbientTimerRef.current = window.setTimeout(() => {
        touchAmbient.style.opacity = '0'
      }, 620)
    }
    const pulse = touchPulseRef.current
    if (pulse) {
      pulse.style.left = `${Math.max(0, Math.min(100, fx * 100))}%`
      pulse.style.top = `${Math.max(0, Math.min(100, fy * 100))}%`
      pulse.classList.remove('lobby-touch-pulse-active')
      void pulse.offsetWidth
      pulse.classList.add('lobby-touch-pulse-active')
    }
    const button = event.target.closest?.('button')
    if (!button) return
    feedbackButtonRef.current?.classList.remove('lobby-touch-feedback')
    window.clearTimeout(feedbackTimerRef.current)
    feedbackButtonRef.current = button
    button.classList.add('lobby-touch-feedback')
    feedbackTimerRef.current = window.setTimeout(() => {
      button.classList.remove('lobby-touch-feedback')
      if (feedbackButtonRef.current === button) feedbackButtonRef.current = null
    }, TOUCH_FEEDBACK_MS)
  }

  // 로비 "생기(juice)"용 CSS 키프레임 + :active/게이트 규칙 주입. 최초 1회만.
  // 인라인 styles 객체에는 @keyframes·:active를 담을 수 없어 HUD.jsx와 동일한 idiom을 쓴다.
  useEffect(() => {
    const style = document.createElement('style')
    style.id = 'lobby-keyframes'
    style.textContent = `
      @keyframes lobbyCardEnter { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:translateY(0)} }
      @keyframes lobbyCtaPulse {
        0%,100%{transform:scale(1)}
        50%{transform:scale(1.045)}
      }
      @keyframes lobbyBossIdle {
        0%,100%{transform:rotate(-0.8deg) scale(1,1)}
        50%{transform:rotate(1deg) scale(0.985,1.022)}
      }
      @keyframes lobbyBossShowtime {
        0%{transform:scale(1)}
        14%{transform:scale(1.05,0.93)}
        36%{transform:translateY(-5%) rotate(5deg) scale(1.15)}
        52%{transform:rotate(-4deg) scale(1.13)}
        68%{transform:rotate(3deg) scale(1.1)}
        100%{transform:scale(1)}
      }
      .lobby-boss-idle{ animation:lobbyBossIdle 2600ms ease-in-out infinite }
      .lobby-boss-showtime{ animation:lobbyBossShowtime 1000ms ease-out both }
      @keyframes lobbyLockSpin { to{transform:translate3d(-100%,0,0)} }
      @keyframes lobbyTouchPulse {
        from{opacity:0.8;transform:translate(-50%,-50%) scale(0.25)}
        to{opacity:0;transform:translate(-50%,-50%) scale(1)}
      }
      /* 눌림 마이크로 인터랙션(인라인으로 불가) */
      .lobby-press{ transition: transform 90ms ease, filter 180ms ease, box-shadow 180ms ease }
      .lobby-press:active{ transform: scale(0.96); animation: none !important }
      .lobby-press.lobby-touch-feedback{ filter:brightness(1.18);box-shadow:0 0 16px rgba(126,228,200,0.78) }
      .lobby-touch-pulse-active{ animation:lobbyTouchPulse 520ms ease-out both }
      /* ≡ 메뉴 항목 hover(마우스 기기만 — 터치에서 hover가 남지 않게) */
      @media (hover: hover){ .lobby-menu-item:hover{ background: rgba(89,199,255,0.24) !important } }
      /* 접근성/멀미 게이트: 모션 정지 */
      @media (prefers-reduced-motion: reduce){ .lobby-anim{ animation: none !important } }
      :root[data-reduced-effects] .lobby-anim{ animation: none !important }
      /* 카드 장식(모두 고정 모양) */
      .lobby-contact-shadow{ position:absolute;pointer-events:none;background:radial-gradient(closest-side, rgba(8,6,20,0.78) 0%, rgba(8,6,20,0.5) 55%, rgba(8,6,20,0) 100%) }
      .lobby-hero-tag{ position:absolute;top:-14px;right:10px;z-index:4;padding:5px 12px 6px;border:${uiBorders.strong};border-radius:999px;background:${uiPalette.danger};color:${uiPalette.paperLight};font-size:13px;line-height:1;font-weight:${uiType.weightHeavy};box-shadow:${uiShadows.pressSmall};pointer-events:none }
      .lobby-locked-text{ position:absolute;top:7px;left:8px;right:8px;z-index:2;pointer-events:none;text-align:left }
      .lobby-locked-title{ display:grid;gap:2px;color:${uiPalette.paperLight};font-size:14px;line-height:1.15;font-weight:${uiType.weightHeavy};word-break:keep-all;text-shadow:${STROKE} }
      .lobby-locked-number{ color:${uiPalette.reward};font-size:17px }
      .lobby-lock-sprite{ position:absolute;left:5px;bottom:5px;z-index:4 }
      .lobby-lock-hint{ position:absolute;left:0;right:0;bottom:0;z-index:3;min-height:34px;padding:4px 4px 4px 45px;border:0;background:rgba(8,10,28,0.78);color:#ffe9a8;font-family:inherit;font-size:11px;line-height:1.15;letter-spacing:-0.2px;font-weight:${uiType.weightHeavy};text-align:left;text-wrap:balance;word-break:keep-all;cursor:not-allowed }
      /* 배경 레이어(inset -15%)가 스크롤 영역을 넓혀 포커스 이동 때 컬럼이 옆으로 밀리지 않게 한다(clip 미지원이면 인라인 hidden). */
      .lobby-root{ overflow: clip !important }
      /* 가로 폰(세로 고정 컬럼 약 219px): 닉네임+코인을 첫 줄, 버튼 셋을 둘째 줄 오른쪽에 둔다. */
      @media (orientation: landscape) and (max-height: 500px){
        .lobby-profile-row{ flex-wrap: wrap; row-gap: 6px }
        .lobby-profile-block{ flex: 1 0 calc(100% - 110px) !important }
        .lobby-rosari-btn{ margin-left: auto }
        .lobby-rosari-btn img{ display: none }
        /* 너비 0 상자라 발 위치를 기준으로 줄어든다. */
        [data-hero] > [data-testid=stage-card-preview-row]{ height: 226px !important }
        .lobby-hero-actions{ width: auto !important; left: 10px }
        [data-hero] .lobby-boss{ transform: scale(0.64); transform-origin: 0 100% }
      }
      /* 좁은 폰: 닉네임이 먼저 보이도록 얼굴 그림을 뺀다. */
      @media (max-width: 379px){ .lobby-rosari-btn img{ display: none } }
      /* 세로로 든 폰: 이름이 자기 줄을 갖는다. 버튼 줄에 끼면 344~412px 폰에서 15~88px만 남아 거의 다 잘렸다(2026-12-23).
         기준은 창이 아니라 상태바의 폭이다(PC의 세로 틀 포함). 가로로 든 폰(219px 칸)은 위 규칙 그대로. */
      @container lobby-status (min-width: 240px) and (max-width: 519px){
        .lobby-profile-row{ flex-wrap: wrap; row-gap: 6px }
        .lobby-profile-block{ flex: 1 0 100% !important; flex-direction: row !important; align-items: baseline; gap: 6px !important }
        .lobby-coin{ margin-right: auto }
      }
    `
    // StrictMode 이중 마운트 안전: 항상 교체(remove → append).
    document.getElementById('lobby-keyframes')?.remove()
    document.head.appendChild(style)
    return () => { if (document.getElementById('lobby-keyframes') === style) style.remove() }
  }, [])

  // 설정/무기 모달을 닫을 때 최신 기록/코인 반영을 위해 기록을 다시 읽는다.
  const refreshRecords = () => {
    if (progressStatus !== 'ready' || !isFirebaseProgressHydrated(authUser)) return
    setRecordsRefreshVersion((version) => version + 1)
  }

  const closeModal = () => {
    setModal(null)
    setWeaponModalInitialId(null)
    refreshRecords()
  }

  const closeWeaponModal = () => {
    acknowledgeNewWeaponUnlocks()
    closeModal()
  }

  const beginStageShowtime = (stageId) => {
    if (showtimeStageRef.current) return false
    showtimeStageRef.current = stageId
    setShowtimeStageId(stageId)
    return true
  }

  const finishStageShowtime = (stageId) => {
    if (showtimeStageRef.current !== stageId) return
    showtimeStageRef.current = null
    setShowtimeStageId(null)
  }

  return (
    <div className="lobby-root" style={styles.root} onPointerDown={handleLobbyPointerDown}>
      <LobbyBgm />
      {/* 배경 앰비언트 드리프트(콘텐츠 뒤, 클릭 방해 없음) */}
      <div
        ref={ambientDriftRef}
        className="lobby-anim"
        data-testid="lobby-ambient-drift"
        style={styles.ambientDrift}
        aria-hidden="true"
      />
      <div ref={touchAmbientRef} data-testid="lobby-touch-ambient" style={styles.touchAmbient} aria-hidden="true" />
      <div ref={touchPulseRef} data-testid="lobby-touch-pulse" style={styles.touchPulse} aria-hidden="true" />

      {/* 상단 sticky 상태바 */}
      <header style={styles.statusBar}>
        <div className="lobby-profile-row" style={styles.profileRow}>
          <div className="lobby-profile-block" style={styles.profileBlock}>
            <span style={styles.profileEyebrow}>{t('lobby.player')}</span>
            <strong style={styles.profileName}>{displayNickname(nickname) || authUser?.displayName?.trim() || authUser?.email?.trim() || ''}</strong>
          </div>
          <div className="lobby-coin" style={styles.coinBadge}>
            <span style={styles.coinDot} />
            <strong style={styles.coinValue}>{goldTotal}</strong>
          </div>
          {/* 우상단 「로자리의 방」 진입점(메뉴와 별개의 독립 버튼). 상태바 flex 흐름 안에 있어
              스테이지 카드 오버레이(previewClearBadge/rankingButton, 카드 좌측·z3)와 겹치지 않는다. */}
          {/* 라벨은 로그인 상태와 무관하게 항상 방 이름(언어 설정 따름). 게스트가 누르면 로그인 안내 팝업. */}
          <button
            type="button"
            className="lobby-press lobby-rosari-btn"
            data-testid="lobby-rosari-room"
            data-ui-sfx="open"
            style={styles.rosariRoomButton}
            onClick={() => {
              if (showtimeStageId) return
              if (authUser?.uid) onOpenRosariRoom?.()
              else setRosariGateOpen(true)
            }}
          >
            <LobbyIcon name="rosari" size={26} />
            {t('rosariRoom.title')}
          </button>
          <button
            ref={menuButtonRef}
            type="button"
            className="lobby-press"
            data-testid="lobby-menu-button"
            aria-label={t('title.more')}
            aria-expanded={menuOpen}
            aria-controls="lobby-menu-panel"
            style={styles.gearButton}
            onClick={() => !showtimeStageId && setMenuOpen((open) => !open)}
          >
            <LobbyIcon name="menu" size={24} />
          </button>
          <button type="button" data-ui-sfx="open" aria-label={t('lobby.openSettings')} style={styles.gearButton} onClick={() => !showtimeStageId && setModal('settings')}>
            <LobbyIcon name="gear" size={27} />
          </button>
        </div>
        {menuOpen ? (
          <div id="lobby-menu-panel" data-testid="lobby-menu-panel" role="menu" style={styles.menuPanel}>
            {/* 항목 순서는 Terry 지정(2026-11-08): 음악실 → 홈페이지 → 문의하기. 링크는 타이틀과 같은 /landing(같은 탭). */}
            <button
              type="button"
              role="menuitem"
              className="lobby-press lobby-menu-item"
              data-testid="lobby-menu-music-room"
              data-ui-sfx="open"
              style={styles.menuItem}
              onClick={() => {
                setMenuOpen(false)
                if (!showtimeStageId) setModal('music')
              }}
            >
              {t('lobby.menu.musicRoom')}
            </button>
            <a role="menuitem" className="lobby-press lobby-menu-item" data-testid="lobby-menu-homepage" style={styles.menuItem} href={`/landing?lang=${encodeURIComponent(locale || 'ko')}`}>
              {t('lobby.menu.homepage')}
            </a>
            <a role="menuitem" className="lobby-press lobby-menu-item" data-testid="lobby-menu-contact" style={styles.menuItem} href={`/landing?lang=${encodeURIComponent(locale || 'ko')}#inquiry`}>
              {t('lobby.menu.contact')}
            </a>
          </div>
        ) : null}

        <div style={styles.seasonStrip}>
          <div style={styles.seasonMainRow}>
            <span style={styles.seasonLabel}>{t('lobby.season')}</span>
            <span style={styles.seasonName}>{season.name}</span>
            <span style={styles.seasonCountdown}>{formatSeasonCountdown(season)}</span>
          </div>
        </div>

      </header>

      {/* 스테이지 리스트 */}
      <div style={styles.stageList} role="region" tabIndex={0} aria-label={t('lobby.stageListAria')}>
        {records == null ? <div data-testid="lobby-records-pending" aria-busy="true" style={styles.recordsPending}>{t('loading.game')}</div> : null}
        {stageIds.map((stageId, index) => {
          const stage = getStageConfig(stageId)
          const recordsReady = records != null
          const unlocked = recordsReady ? isStageUnlocked(stageId, records) : stageId === 'stage1'
          const localBestSec = recordsReady ? (records[stage.bestRecordKey] ?? 0) : 0
          const rankingBest = myStageBests[stageId]
          const rankingBestSec = rankingBest ? Math.floor(rankingBest.timeMs / 1000) : 0
          const hasBestRecord = rankingBest != null || localBestSec > 0
          const bestSurvivalSec = recordsReady || hasBestRecord ? Math.max(localBestSec, rankingBestSec) : null
          const cleared = recordsReady ? (records[stage.clearRecordKey] ?? 0) > 0 : false
          return (
            <StageCard
              key={stageId}
              index={index}
              stageId={stageId}
              recommended={stageId === recommendedStageId}
              stage={stage}
              unlocked={unlocked}
              cleared={cleared}
              bestSurvivalSec={bestSurvivalSec}
              hasBestRecord={hasBestRecord}
              recordsPending={!recordsReady}
              stageBossPreview={stageBossPreview}
              showtimeStageId={showtimeStageId}
              devAllStagesUnlocked={devAllStagesUnlocked}
              onBeginShowtime={beginStageShowtime}
              onFinishShowtime={finishStageShowtime}
              onStart={() => onStartStage?.(stageId)}
              onRanking={() => onOpenRanking?.(stageId)}
            />
          )
        })}
      </div>

      <nav aria-label={t('lobby.menuAria')} style={styles.bottomNav}>
        <button type="button" className="lobby-press" data-ui-sfx="open" style={styles.bottomNavButton} onClick={() => { if (!showtimeStageId) { setWeaponModalInitialId(null); setModal('weapon') } }}>
          <LobbyIcon name="weapon" />
          {t('lobby.weapons')}
          {newlyUnlockedWeaponIds?.length > 0 && <span data-testid="weapon-nav-new-badge" style={styles.weaponNewBadge}>NEW</span>}
        </button>
        <button type="button" className="lobby-press" data-ui-sfx="open" style={styles.bottomNavButton} onClick={() => !showtimeStageId && onOpenRanking?.()}><LobbyIcon name="trophy" />{t('lobby.ranking')}</button>
        <button type="button" className="lobby-press" data-ui-sfx="open" style={styles.bottomNavButton} onClick={() => !showtimeStageId && onOpenCoinShop?.()}><LobbyIcon name="shop" />{t('lobby.shop')}</button>
        <button type="button" className="lobby-press" data-ui-sfx="open" style={styles.bottomNavButton} onClick={() => !showtimeStageId && onOpenMissionCenter?.()}>
          <LobbyIcon name="mission" />
          {t('lobby.missions')}
          {claimableMissionCount > 0 && <span data-testid="mission-nav-badge" aria-label={t('missions.badgeAria', { count: claimableMissionCount })} style={styles.missionCountBadge}>{claimableMissionCount}</span>}
        </button>
      </nav>

      {modal === 'weapon' && <WeaponModal onClose={closeWeaponModal} initialWeaponId={weaponModalInitialId} newlyUnlockedWeaponIds={newlyUnlockedWeaponIds} playerRecords={records} recordsStatus={progressStatus} onRetryRecords={() => { void useAuthStore.getState().retryCloudProgress?.() }} />}
      {modal === 'settings' && (
        <LobbySettingsModal onClose={closeModal} onNicknameChange={setNickname} onLogoutToTitle={onLogoutToTitle} />
      )}
      {/* 음악실은 ≡ 메뉴에서 열린다. 메뉴 항목은 이미 닫혔으므로 닫을 때 포커스를 ≡ 버튼으로 돌려준다. */}
      {modal === 'music' && (
        <MusicRoomModal stageIds={stageIds} onClose={() => { closeModal(); menuButtonRef.current?.focus() }} />
      )}
      {rosariGateOpen && <RosariRoomSignInPopup onClose={() => setRosariGateOpen(false)} />}
    </div>
  )
}

// 영어 제목은 한국어보다 길다 — 길이에 따라 한 단계씩 줄인다(한국어·일본어는 12자 이하라 그대로).
function longTitleStyle(title) {
  // 띄어쓰기 없는 7자 이상 제목(일본어 教室サバイバル 등)은 꺾을 곳이 없어 한 글자만 다음 줄로 떨어진다 → 한 단계 작게.
  if (isLongUnspaced(title) && title.length <= 12) return { fontSize: 'clamp(12px, 5.6cqw, 21px)', lineHeight: 1.15 }
  if (title.length <= 12) return undefined
  return { fontSize: title.length > 20 ? 'clamp(11px, 4.8cqw, 18px)' : 'clamp(12px, 5.6cqw, 21px)', lineHeight: 1.15 }
}

function showtimeLabel(translateFn, bossType) {
  const entry = BOSS_SHOWTIME[bossType] ?? BOSS_SHOWTIME.B01
  return translateFn(entry.labelKey, null, entry.label)
}

function StageCard({ index = 0, stageId, recommended = false, stage, unlocked, cleared, bestSurvivalSec, hasBestRecord = bestSurvivalSec > 0, recordsPending = false, stageBossPreview, showtimeStageId, devAllStagesUnlocked = false, onBeginShowtime, onFinishShowtime, onStart, onRanking }) {
  const t = useT()
  const localizedStageTitle = stageTitle(stageId, stage.title)
  const isExpansionStage = ['stage6', 'stage7', 'stage8', 'stage9', 'stage10'].includes(stageId)
  const [showtimeToken, setShowtimeToken] = useState(0)
  const [showtimeActive, setShowtimeActive] = useState(false)
  const startTimerRef = useRef(null)
  const soundTimerRefs = useRef([])
  const showtimePendingRef = useRef(false)
  const lobbyBossType = stage.lobbyBossType ?? stage.bossType
  // 보스 그림은 장식이다 — 누르기는 카드/입장 버튼이 받고, 세로 스와이프는 목록으로 넘긴다.
  const hero = recommended && unlocked
  const picStyle = { ...styles.previewStack, ...lobbyPlaceBackground(stageId, true, hero) }
  // 발 위치(왼쪽 %)와 바닥선. 높이는 큰 카드 그림보다 커서 소품이 틀 위로 나온다.
  const bossStyle = { ...styles.cardBoss, left: hero ? '30%' : '53%', bottom: hero ? 17 : 8, height: hero ? HERO_STAGE_HEIGHT + 8 : TILE_BODY_HEIGHT }
  const playable = stage.playable !== false || devAllStagesUnlocked
  const unlockUnknown = recordsPending && !devAllStagesUnlocked && stageId !== 'stage1'
  const canStart = unlocked && playable && !unlockUnknown
  // 카드 탭 소리: 시작 가능하면 보스 쇼타임 큐가 따로 울리므로 무음, 기록 확인 중이면 무음(잠시 비활성),
  // 그 밖(잠김·준비 중)은 거절 트롬본. 카드 안 비활성 버튼도 같은 값을 쓴다(lib/uiSfx.js).
  const cardUiSfx = canStart || unlockUnknown ? 'none' : 'denied'
  const bestRecordValue = bestSurvivalSec == null
    ? t('loading.game')
    : (hasBestRecord ? formatSurvivalTime(bestSurvivalSec) : t('lobby.noRecord'))

  useEffect(() => {
    return () => {
      if (startTimerRef.current) window.clearTimeout(startTimerRef.current)
      soundTimerRefs.current.forEach((timer) => window.clearTimeout(timer))
    }
  }, [])

  const queueStart = () => {
    if (!canStart || showtimePendingRef.current || !onBeginShowtime?.(stageId)) return
    preloadGameCanvasChunk().catch(() => {})
    preloadStageEntryAssets(stageId)
    showtimePendingRef.current = true
    setShowtimeActive(true)
    setShowtimeToken((token) => token + 1)
    const cues = BOSS_SHOWTIME[lobbyBossType]?.sounds ?? BOSS_SHOWTIME.B01.sounds
    cues.forEach(({ id, volume, delay = 0, rate = 1 }) => {
      if (delay) soundTimerRefs.current.push(window.setTimeout(() => playSfx(id, volume, { rate }), delay))
      else playSfx(id, volume, { rate })
    })
    if (startTimerRef.current) window.clearTimeout(startTimerRef.current)
    startTimerRef.current = window.setTimeout(() => {
      setShowtimeActive(false)
      onFinishShowtime?.(stageId)
      onStart?.()
    }, STAGE_SHOWTIME_MS)
  }

  const handleCardClick = (event) => {
    if (event.target.closest?.('button')) return
    queueStart()
  }

  const boss = unlocked ? (
    <LobbyBoss hero={hero} bodyHeight={hero ? HERO_BODY_HEIGHT : TILE_BODY_HEIGHT} framing={stageBossPreview} bossType={lobbyBossType} motionToken={showtimeToken} ariaLabel={t('lobby.bossPreviewAria', { stage: stageId })} style={bossStyle} />
  ) : null

  return (
    <section
      className="lobby-anim"
      style={{
        ...styles.card,
        ...(hero ? styles.cardHero : null),
        ...(unlocked ? (hero ? null : styles.cardTile) : styles.cardLocked),
        ...(unlocked
          ? {
              animation: 'lobbyCardEnter 420ms cubic-bezier(0.22, 1, 0.36, 1) both',
              animationDelay: `${index * 70}ms`,
            }
          : null),
      }}
      aria-label={`${stage.label} ${localizedStageTitle}`}
      aria-describedby={isExpansionStage ? `${stageId}-description` : undefined}
      data-ui-sfx={cardUiSfx}
      data-hero={hero ? 'true' : undefined}
      onClick={handleCardClick}
      onPointerEnter={() => preloadStageEntryAssets(stageId)}
      onFocus={() => preloadStageEntryAssets(stageId)}
    >
      {unlocked ? (
        <div style={hero ? { ...picStyle, height: HERO_STAGE_HEIGHT } : styles.tileStack} data-testid="stage-card-preview-row">
          {hero ? boss : <div style={{ ...picStyle, height: TILE_STAGE_HEIGHT }}>{boss}</div>}
          {hero ? <span aria-hidden="true" style={styles.heroShade} /> : null}
          {hero ? <span data-testid="stage-card-hero-tag" className="lobby-hero-tag">{t('lobby.playNext')}</span> : null}
          {showtimeActive ? <span data-testid="stage-card-showtime" style={hero ? styles.showtimeLabel : { ...styles.showtimeLabel, top: TILE_STAGE_HEIGHT - 26, right: 6 }}>{isExpansionStage ? t(`stage.${stageId}.boss`) : showtimeLabel(t, lobbyBossType)}</span> : null}
          {cleared ? <span style={hero ? styles.previewClearBadge : { ...styles.previewClearBadge, left: 'auto', right: 1, top: TILE_STAGE_HEIGHT + 2, padding: '2px 7px', fontSize: 9 }}>{t('lobby.cleared')}</span> : null}
          <div style={hero ? styles.heroText : styles.tileText} data-testid="stage-card-preview-overlay">
            <span style={hero ? styles.heroNumber : styles.tileNumber}>{stage.label}</span>
            <span style={hero ? { ...styles.heroTitle, ...longTitleStyle(localizedStageTitle) } : styles.tileTitle}>{localizedStageTitle}</span>
            <span style={hero ? styles.heroBest : styles.tileBest}>{t('lobby.bestRecord', { value: bestRecordValue })}</span>
          </div>
          <div className={hero ? 'lobby-hero-actions' : undefined} style={hero ? styles.heroActions : styles.tileActions}>
            {playable && !unlockUnknown ? (
              <>
                <button
                  type="button"
                  data-ui-sfx="none"
                  className="lobby-press lobby-anim"
                  style={hero ? { ...styles.enterButton, ...styles.enterButtonHero, animation: 'lobbyCtaPulse 1600ms ease-in-out infinite' } : styles.enterButton}
                  onClick={(event) => {
                    event.stopPropagation()
                    queueStart()
                  }}
                >{hero ? <LobbyIcon name="play" size={20} /> : null}{t('lobby.enter')}</button>
                <button type="button" className="lobby-press" data-ui-sfx="open" style={styles.rankingButton} onClick={(event) => {
                  event.stopPropagation()
                  if (!showtimeStageId) onRanking()
                }}><LobbyIcon name="trophy" size={25} /><span style={styles.srOnly}>{t('lobby.scoreRecord')}</span></button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  style={{ ...styles.enterButton, ...styles.previewDisabledButton }}
                  data-ui-sfx={cardUiSfx}
                  disabled
                  onClick={(event) => event.stopPropagation()}
                >{unlockUnknown ? t('loading.game') : t('lobby.comingSoon')}</button>
                <button
                  type="button"
                  style={{ ...styles.rankingButton, ...styles.previewDisabledButton }}
                  data-ui-sfx={cardUiSfx}
                  disabled
                  onClick={(event) => event.stopPropagation()}
                ><LobbyIcon name="trophy" size={25} /><span style={styles.srOnly}>{t('lobby.scoreRecord')}</span></button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div style={{ ...styles.previewStack, ...styles.lockedStack, ...lobbyPlaceBackground(stageId, false) }} data-testid="stage-card-preview-row">
          {cleared ? <span style={{ ...styles.previewClearBadge, top: 'auto', bottom: 50 }}>{t('lobby.cleared')}</span> : null}
          <div className="lobby-locked-text" data-testid="stage-card-preview-overlay">
            <span className="lobby-locked-title">
              <span className="lobby-locked-number">{stage.label}</span>
              <span>{localizedStageTitle}</span>
            </span>
            {/* 잠긴 카드의 기록은 예전 기록이 남아 있을 때만 보인다("기록 없음"은 고장처럼 보였다). */}
            {hasBestRecord ? <div style={styles.lockedBest}>{t('lobby.bestRecord', { value: bestRecordValue })}</div> : null}
          </div>
          <StageLockSprite ariaLabel={t('lobby.lockPreviewAria', { stage: stageId })} className="lobby-lock-sprite" />
          <button
            type="button"
            className="lobby-lock-hint"
            data-ui-sfx={cardUiSfx}
            disabled
            onClick={(event) => event.stopPropagation()}
          >{t(STAGE_UNLOCK_HINT_KEYS[stageId] ?? 'lobby.lockedDefault')}</button>
        </div>
      )}
      {isExpansionStage && (
        <p id={`${stageId}-description`} style={hero ? styles.expansionDescription : styles.srOnly}>
          {t(`stage.${stageId}.description`, null, stage.description)}
        </p>
      )}
    </section>
  )
}

// 로비 버튼 한 벌: 위는 밝은 모서리, 아래는 두툼한 턱. 노란색은 지금 도전할 판의 입장 버튼만 쓴다.
const chunkButton = {
  ...schoolButton('paper'),
  minHeight: 44,
  borderRadius: 10,
  background: 'linear-gradient(180deg, #fffaf0 0%, #f6e6c4 100%)',
  boxShadow: 'inset 0 2px 0 #ffffff, inset 0 -4px 0 #d9b987, 0 3px 0 #050209',
}

const bottomNavLayout = {
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 3,
  minWidth: 0,
  minHeight: 58,
  padding: '3px 4px 7px',
  fontSize: 'clamp(10px, 3.6cqw, 13px)',
  lineHeight: 1,
  overflowWrap: 'anywhere',
}

const styles = {
  root: {
    position: 'relative',
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: '#2f8a70',
    backgroundImage: `url("${doodleUrl}"), linear-gradient(180deg, #4fb896 0%, #359478 45%, #236f5b 100%)`,
    backgroundSize: '220px 220px, 100% 100%',
    color: uiPalette.paperLight,
    fontFamily: uiType.family,
    boxSizing: 'border-box',
    overflow: 'hidden',
  },
  ambientDrift: {
    position: 'absolute',
    inset: '-15%',
    zIndex: 0,
    pointerEvents: 'none',
    background:
      'radial-gradient(34% 55% at 28% 7%, rgba(126,228,200,0.6) 0%, rgba(126,228,200,0) 60%),' +
      'radial-gradient(36% 55% at 72% 95%, rgba(89,199,255,0.55) 0%, rgba(89,199,255,0) 60%)',
    transition: `transform ${AMBIENT_DRIFT_INTERVAL_MS}ms ease-in-out`,
    transform: 'translate3d(0%, 0%, 0) scale(1.08)',
    willChange: 'transform',
  },
  touchAmbient: {
    position: 'absolute',
    inset: '-15%',
    zIndex: 0,
    pointerEvents: 'none',
    opacity: 0,
    background: 'radial-gradient(30% 44% at 50% 50%, rgba(236,255,191,0.32) 0%, rgba(126,228,200,0) 70%)',
    transform: 'translate3d(0%, 0%, 0) scale(1.1)',
    transition: 'opacity 620ms ease-out, transform 900ms ease-out',
    willChange: 'opacity, transform',
  },
  touchPulse: {
    position: 'absolute',
    zIndex: 4,
    width: 180,
    height: 180,
    left: '50%',
    top: '50%',
    border: '2px solid rgba(236,255,191,0.72)',
    borderRadius: '50%',
    boxShadow: '0 0 24px rgba(126,228,200,0.55)',
    opacity: 0,
    pointerEvents: 'none',
  },
  statusBar: {
    containerType: 'inline-size', containerName: 'lobby-status',
    position: 'sticky',
    top: 0,
    zIndex: 5,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    padding: 'max(12px, calc(env(safe-area-inset-top, 0px) + 10px)) 12px 10px',
    background: 'linear-gradient(180deg, #256150 0%, #184638 100%)',
    borderBottom: uiBorders.strong,
    boxShadow: 'inset 0 -3px 0 rgba(126,228,200,0.22), 0 3px 0 rgba(5,2,9,0.35)',
  },
  profileRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 7,
  },
  // 우상단 진입점. 상태바의 compact 버튼 언어(rankingButton)를 따르고, 색만 로자리 아이덴티티
  // (분홍→크림, 잉크빛 자주 글자)를 쓴다. 44px 터치 타깃. 2026-12-05 폰 QA: 고정 폭 58px에서 「로자리의 방」이
  // 두 줄로 꺾였다 → 글자 폭만큼 넓히고 한 줄 고정. 좁아지는 쪽은 닉네임(말줄임)이 흡수한다.
  rosariRoomButton: {
    ...chunkButton,
    flex: '0 0 auto',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 3,
    width: 'auto',
    minWidth: 58,
    minHeight: 44,
    padding: '0 8px 3px 5px',
    fontSize: 12,
    lineHeight: 1.1,
    letterSpacing: 0,
    whiteSpace: 'nowrap',
    wordBreak: 'keep-all',
  },
  profileBlock: {
    flex: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
  },
  profileEyebrow: {
    color: uiPalette.reward,
    fontSize: 10,
    lineHeight: 1,
    fontWeight: uiType.weightStrong,
    // 좁은 폰(344~360px)·영어에서 칸이 15~30px로 줄면 「PLAYER」가 코인 배지 밑으로 넘쳐 겹쳤다 → 닉네임처럼 말줄임.
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  profileName: {
    minWidth: 0,
    overflow: 'hidden',
    fontSize: 19,
    lineHeight: 1.1,
    fontWeight: uiType.weightHeavy,
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    textShadow: `0 2px 0 ${uiPalette.ink}`,
  },
  coinBadge: {
    flex: '0 0 auto',
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '5px 9px',
    border: uiBorders.strong,
    borderRadius: 999,
    background: uiPalette.reward,
    color: uiPalette.ink,
    boxShadow: uiShadows.pressSmall,
  },
  coinDot: {
    width: 14,
    height: 14,
    borderRadius: '50%',
    background: 'radial-gradient(circle at 35% 35%, #fff5b0 0%, #ffd23c 55%, #aa7000 100%)',
    border: `1.5px solid ${uiPalette.ink}`,
    flexShrink: 0,
  },
  coinValue: {
    fontFamily: uiType.numeric,
    fontSize: 16,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
  },
  // 상태바(sticky=positioned) 기준 우측 정렬 드롭다운. 스테이지 카드 오버레이(z≤4) 위.
  menuPanel: {
    position: 'absolute',
    top: '100%',
    right: 12,
    zIndex: 6,
    minWidth: 160,
    marginTop: 4,
    padding: 6,
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    border: uiBorders.strong,
    borderRadius: 8,
    background: uiPalette.paperLight,
    boxShadow: uiShadows.pressSmall,
  },
  // 버튼(음악실)과 링크(홈페이지·문의하기)가 같은 모양이 되도록 기본 스타일을 지운다. 터치 타깃 44px.
  menuItem: {
    width: '100%',
    minHeight: 44,
    display: 'flex',
    alignItems: 'center',
    padding: '0 12px',
    border: 0,
    borderRadius: 6,
    background: 'transparent',
    color: uiPalette.ink,
    font: 'inherit',
    fontSize: 15,
    lineHeight: 1.2,
    fontWeight: uiType.weightHeavy,
    textAlign: 'left',
    textDecoration: 'none',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    boxSizing: 'border-box',
  },
  gearButton: {
    ...chunkButton,
    flex: '0 0 auto',
    width: 44,
    height: 44,
    display: 'grid',
    placeItems: 'center',
    padding: '0 0 3px',
  },
  seasonStrip: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    padding: '4px 10px 4px 4px',
    borderRadius: 999,
    background: 'rgba(5,2,9,0.34)',
    color: uiPalette.paperLight,
  },
  seasonMainRow: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  },
  seasonLabel: {
    flex: '0 0 auto',
    padding: '2px 7px',
    border: uiBorders.strong,
    borderRadius: 999,
    background: uiPalette.reward,
    color: uiPalette.ink,
    fontSize: 10,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
  },
  seasonName: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    fontSize: 13,
    lineHeight: 1.1,
    fontWeight: uiType.weightHeavy,
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  seasonCountdown: {
    flex: '0 0 auto',
    fontSize: 11,
    lineHeight: 1,
    fontWeight: 900,
    color: uiPalette.mutedChalk,
  },
  stageList: {
    position: 'relative',
    zIndex: 1,
    flex: 1,
    minHeight: 0,
    width: '100%',
    maxWidth: 1080,
    alignSelf: 'center',
    // 열린 카드는 한 줄 전체, 잠긴 카드는 둘씩. 가로 화면의 좁은 컬럼(약 219px)에서는 잠긴 카드도 한 줄에 하나.
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
    alignContent: 'start',
    containerType: 'inline-size', // 카드 글자가 컬럼 폭(cqw)에 맞춰 줄어든다
    gap: 12,
    padding: '20px 12px max(16px, calc(env(safe-area-inset-bottom, 0px) + 12px))',
    overflowY: 'auto',
    boxSizing: 'border-box',
  },
  recordsPending: {
    gridColumn: '1 / -1',
    order: -2,
    minHeight: 44,
    display: 'grid',
    placeItems: 'center',
    color: uiPalette.paperLight,
    fontWeight: uiType.weightStrong,
  },
  bottomNav: {
    position: 'relative',
    zIndex: 1,
    flex: '0 0 auto',
    display: 'grid',
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    gap: 7,
    // 버튼 라벨이 nav 폭(cqw)에 맞춰 줄어든다 — 가로 화면 9:16 프레임은 ~200px뿐이다.
    containerType: 'inline-size',
    padding: '8px 10px max(10px, calc(env(safe-area-inset-bottom, 0px) + 8px))',
    borderTop: uiBorders.strong,
    background: 'linear-gradient(180deg, #256150 0%, #153d31 100%)',
    boxShadow: 'inset 0 3px 0 rgba(126,228,200,0.22)',
    boxSizing: 'border-box',
  },
  bottomNavButton: {
    ...chunkButton,
    ...bottomNavLayout,
  },
  weaponNewBadge: {
    position: 'absolute',
    top: -6,
    right: -4,
    padding: '2px 4px',
    border: uiBorders.hairline,
    borderRadius: 999,
    background: uiPalette.reward,
    color: uiPalette.ink,
    fontSize: 8,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
  },
  missionCountBadge: {
    position: 'absolute',
    top: -8,
    right: -6,
    minWidth: 20,
    height: 20,
    padding: '0 5px',
    boxSizing: 'border-box',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: uiBorders.hairline,
    borderRadius: 999,
    background: '#e5484d',
    color: '#ffffff',
    fontSize: 12,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
    fontFamily: uiType.numeric,
  },
  expansionDescription: {
    margin: 0,
    padding: '6px 8px',
    color: uiPalette.ink,
    fontSize: 13,
    lineHeight: 1.4,
    overflowWrap: 'anywhere',
  },
  card: {
    ...schoolPanel('paper'),
    gridColumn: '1 / -1',
    minWidth: 0,
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    padding: 5,
    boxSizing: 'border-box',
  },
  cardHero: {
    order: -1,
    background: 'linear-gradient(180deg, #fff0a0 0%, #ffcf45 30%, #ef9f1f 100%)',
    borderRadius: 14,
    boxShadow: 'inset 0 2px 0 rgba(255,255,255,0.75), 0 5px 0 #050209',
  },
  cardTile: {
    gridColumn: 'auto',
    background: 'linear-gradient(180deg, #fffaf0 0%, #f3e0bb 100%)',
    borderRadius: 12,
  },
  cardLocked: {
    gridColumn: 'auto',
    background: '#4a5ca6',
    borderRadius: 12,
  },
  previewStack: {
    position: 'relative',
    minWidth: 0,
    border: uiBorders.strong,
    borderRadius: 9,
    boxSizing: 'border-box',
  },
  // 너비 0: 발 위치가 원점이고 그림은 LobbyBoss가 그 점에 맞춰 놓는다.
  cardBoss: {
    position: 'absolute',
    zIndex: 1,
    width: 0,
    pointerEvents: 'none',
    touchAction: 'pan-y',
  },
  tileStack: {
    position: 'relative',
    flex: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 5,
  },
  lockedStack: {
    flex: 1,
    minHeight: 132,
    overflow: 'hidden',
  },
  srOnly: {
    position: 'absolute',
    width: 1,
    height: 1,
    margin: -1,
    padding: 0,
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
  },
  // 글자 쪽만 어둡게: 위는 방이 보이고 아래(제목·버튼)로 갈수록 짙다.
  heroShade: {
    position: 'absolute',
    inset: 0,
    zIndex: 0,
    borderRadius: 7,
    pointerEvents: 'none',
    background: 'radial-gradient(78% 92% at 100% 92%, rgba(18,10,48,0.90) 0%, rgba(18,10,48,0.80) 42%, rgba(18,10,48,0.34) 76%, rgba(18,10,48,0) 100%)',
  },
  heroText: {
    position: 'absolute',
    right: 12,
    bottom: 80,
    left: '47%',
    zIndex: 2,
    display: 'grid',
    // 2026-12-22 UI 디버깅: 트랙이 max-content로 커지면 띄어쓰기 없는 일본어 제목(教室サバイバル)이 카드 밖으로 잘렸다.
    // 트랙을 글자 칸 폭에 묶고, 더 꺾을 곳이 없을 때만 글자 사이에서 꺾는다(한국어·영어 띄어쓰기 줄바꿈은 그대로).
    gridTemplateColumns: 'minmax(0, 1fr)',
    overflowWrap: 'anywhere',
    gap: 3,
    justifyItems: 'end',
    pointerEvents: 'none',
    textAlign: 'right',
    wordBreak: 'keep-all',
  },
  heroNumber: {
    color: uiPalette.reward,
    fontSize: 'clamp(12px, 4.4cqw, 17px)',
    lineHeight: 1.1,
    fontWeight: uiType.weightHeavy,
    textShadow: `0 2px 0 ${uiPalette.ink}`,
  },
  heroTitle: {
    color: '#ffffff',
    fontSize: 'clamp(15px, 7.4cqw, 28px)',
    lineHeight: 1.08,
    fontWeight: uiType.weightHeavy,
    textShadow: STROKE,
  },
  heroBest: {
    marginTop: 4,
    color: '#f3ecff',
    fontSize: 'clamp(9px, 3.4cqw, 13px)',
    lineHeight: 1.2,
    fontWeight: 800,
  },
  heroActions: {
    position: 'absolute',
    right: 10,
    bottom: 12,
    zIndex: 3,
    width: '54%',
    display: 'flex',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
  },
  tileText: {
    display: 'grid',
    gap: 1,
    padding: '0 4px',
    color: uiPalette.ink,
    textAlign: 'left',
    pointerEvents: 'none',
    wordBreak: 'keep-all',
  },
  tileNumber: {
    color: '#a3561b',
    fontSize: 11,
    lineHeight: 1.15,
    fontWeight: uiType.weightHeavy,
  },
  tileTitle: {
    fontSize: 15,
    lineHeight: 1.15,
    letterSpacing: -0.3,
    fontWeight: uiType.weightHeavy,
  },
  tileBest: {
    color: '#5d4a3c',
    fontSize: 11,
    lineHeight: 1.25,
    fontWeight: 800,
  },
  tileActions: {
    marginTop: 'auto',
    display: 'flex',
    flexDirection: 'row-reverse',
    gap: 6,
  },
  previewClearBadge: {
    position: 'absolute',
    top: 9,
    left: 10,
    zIndex: 3,
    padding: '3px 8px',
    border: uiBorders.strong,
    borderRadius: 999,
    background: uiPalette.infection,
    color: uiPalette.ink,
    fontSize: 10,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
  },
  showtimeLabel: {
    position: 'absolute',
    right: 10,
    top: 24,
    zIndex: 4,
    padding: '4px 8px',
    border: uiBorders.strong,
    borderRadius: 999,
    background: uiPalette.infection,
    color: uiPalette.paperLight,
    fontSize: 12,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
    textShadow: `0 2px 0 ${uiPalette.ink}`,
  },
  // 큰 노란 버튼은 다음 판 하나, 나머지는 종이색.
  enterButton: {
    ...chunkButton,
    flex: 1,
    minWidth: 0,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: '0 6px 3px',
    whiteSpace: 'nowrap',
    fontSize: 'clamp(12px, 4.2cqw, 15px)',
  },
  enterButtonHero: {
    background: 'linear-gradient(180deg, #fff06a 0%, #ffc414 60%, #ffae00 100%)',
    boxShadow: 'inset 0 2px 0 #fffbd0, inset 0 -5px 0 #d97f00, 0 4px 0 #050209',
    minHeight: 58,
    padding: '0 6px 5px',
    borderRadius: 13,
    fontSize: 'clamp(14px, 6cqw, 22px)',
  },
  lockedBest: {
    marginTop: 4,
    color: uiPalette.paperLight,
    fontSize: 11,
    lineHeight: 1.2,
    fontWeight: 900,
    textShadow: STROKE,
  },
  rankingButton: {
    ...chunkButton,
    flex: '0 0 auto',
    width: 44,
    display: 'grid',
    placeItems: 'center',
    padding: '0 0 3px',
  },
  previewDisabledButton: {
    background: '#9aa0a6',
    color: '#31363f',
    cursor: 'not-allowed',
    animation: 'none',
    opacity: 0.92,
    filter: 'none',
  },
}
