import { useEffect, useRef, useState } from 'react'
import { setStreamingBgmSuspended } from '../lib/streamingBgm.js'
import { setRacerOverlayOpen } from '../lib/racerOverlayState.js'
import { getSfxVolumeScale } from '../lib/audioSettings.js'
import { stopDialogueVoice } from '../lib/dialogueVoice.js'
import { useT } from '../lib/i18n.js'
import { schoolButton } from '../lib/uiStyle.js'

// 슬테라 코스트 런(Stage 3 니쿠오 컷에서 '탑니다'). 같은 출처 정적 페이지를 전체 화면 iframe으로 띄운다.
// 이 컴포넌트는 스토어·저장소에 직접 쓰지 않는다. 레이서 킬 수는 onExit 콜백으로만 넘긴다.
// 레이서 페이지 자체도 브라우저 저장소·네트워크 쓰기가 없다(scripts/sync-sltera-run.mjs가 확인).
// 체육관 → 식당 전용 코스(Stage 3 → Stage 4), embed 모드: 레이서가 끝에서 '학교로 돌아가기'와 exit 메시지를 낸다.
// Cloudflare Pages가 /index.html → / 로 리다이렉트하므로 폴더 경로를 바로 쓴다.
export const SLTERA_RUN_SRC = '/minigame/sltera-run/?course=gym-to-cafeteria&embed=1'
export const SLTERA_RUN_EXIT_MESSAGE = 'sltera-run:exit'
export const SLTERA_RUN_READY_MESSAGE = 'sltera-run:ready'
// 레이서가 이 시간 안에 첫 프레임(ready)을 못 내면 학교로 돌아가는 버튼을 띄운다(WebGL 실패·모듈 404 대비).
export const SLTERA_RUN_READY_TIMEOUT_MS = 8000

export function isSlteraRunExitMessage(event, origin = globalThis.location?.origin) {
  return Boolean(event && event.origin === origin && event.data?.type === SLTERA_RUN_EXIT_MESSAGE)
}

export function isSlteraRunReadyMessage(event, origin = globalThis.location?.origin) {
  return Boolean(event && event.origin === origin && event.data?.type === SLTERA_RUN_READY_MESSAGE)
}

// exit 메시지 → 단일 결과 객체 { kills, arrived }. HUD가 이 값을 finalizeDeferredStageResult로 넘긴다
// (점수 반영 규칙·상한은 스토어/서버 몫). 값이 없거나 이상하면 0 / false.
export function readSlteraRunResult(data) {
  const kills = Number(data?.kills)
  return Object.freeze({
    kills: Number.isFinite(kills) && kills > 0 ? Math.floor(kills) : 0,
    arrived: data?.arrived === true,
  })
}

// src: 레이서 코스 주소. 기본은 Stage 3 체육관 → 식당 코스. QA 전환 컷(Stage 6 → 7)은 다른 코스를 넘긴다.
// revealed=false: 니쿠오 컷 대사 뒤에서 보이지 않게 미리 불러오는 중. 소리·포커스·탈출 타이머는 true가 될 때 시작한다.
export default function SlteraRunOverlay({ onExit, src = SLTERA_RUN_SRC, revealed = true }) {
  const t = useT()
  const frameRef = useRef(null)
  const onExitRef = useRef(onExit)
  onExitRef.current = onExit
  const exitedRef = useRef(false)
  const revealedRef = useRef(revealed)
  revealedRef.current = revealed
  const failedWhileHiddenRef = useRef(false)
  const [ready, setReady] = useState(false)
  const [showFallback, setShowFallback] = useState(false)
  // onExit은 메시지·버튼·오류 어느 경로로 와도 딱 한 번만 부른다.
  const exitOnce = (result) => {
    if (exitedRef.current) return
    exitedRef.current = true
    onExitRef.current?.(result)
  }
  const exitOnceRef = useRef(exitOnce)

  useEffect(() => {
    // 미리 불러올 때부터 게임 캔버스 렌더 정지(흰 층이 다 덮은 뒤다) — WebGL 두 개 동시 구동을 막고 로딩에 CPU를 몰아준다.
    setRacerOverlayOpen(true)
    const onMessage = (event) => {
      // 우리 iframe에서 온 메시지만 받는다(같은 출처의 다른 창·프레임 무시).
      const frameWindow = frameRef.current?.contentWindow
      if (!frameWindow || event.source !== frameWindow) return
      if (isSlteraRunReadyMessage(event)) {
        setReady(true)
        return
      }
      if (!isSlteraRunExitMessage(event)) return
      // 숨은 채 실패하면 컷을 끝내지 않고 기억만 한다 — 질문은 그대로 보이고, 탑니다를 고르면 그때 실패로 처리한다.
      if (!revealedRef.current) { failedWhileHiddenRef.current = true; return }
      exitOnceRef.current(readSlteraRunResult(event.data))
    }
    window.addEventListener('message', onMessage)
    return () => {
      window.removeEventListener('message', onMessage)
      setRacerOverlayOpen(false)
    }
  }, [])

  // 보이는 순간과 로드 직후, 포커스를 iframe으로 넘겨 키보드(방향키·Esc)가 바로 레이서로 간다. 숨어 있을 땐 뺏지 않는다.
  const focusFrame = () => {
    if (!revealedRef.current) return
    try { frameRef.current?.contentWindow?.focus() } catch { /* ignore */ }
  }

  // 레이서 소리(엔진·충돌·좀비)는 전부 효과음이다 — 게임 설정의 효과음 볼륨을 따른다(0이면 무음).
  const applyGameVolume = () => {
    try { frameRef.current?.contentWindow?.SlteraAudio?.setVolume?.(getSfxVolumeScale()) } catch { /* ignore */ }
  }

  useEffect(() => {
    if (!revealed) return undefined
    if (failedWhileHiddenRef.current) {
      exitOnceRef.current({ kills: 0, arrived: false })
      return undefined
    }
    // 레이서는 자기 엔진음·음악이 있다 — 그동안만 게임 BGM을 멈추고(재생 위치 유지) 돌아오면 다시 튼다.
    stopDialogueVoice()
    setStreamingBgmSuspended(true)
    focusFrame()
    return () => setStreamingBgmSuspended(false)
  }, [revealed])

  // 탈출 버튼 8초는 화면에 나온 때부터 센다. 이미 준비됐으면 재지 않는다.
  useEffect(() => {
    if (!revealed || ready) return undefined
    const id = setTimeout(() => setShowFallback(true), SLTERA_RUN_READY_TIMEOUT_MS)
    return () => clearTimeout(id)
  }, [revealed, ready])

  return (
    <div data-testid="sltera-run-overlay" aria-hidden={revealed ? undefined : 'true'} style={revealed ? styles.root : styles.rootHidden}>
      <iframe
        ref={frameRef}
        data-testid="sltera-run-frame"
        title={t('hud.slteraRun.title')}
        src={src}
        allow="autoplay; fullscreen"
        tabIndex={revealed ? undefined : -1}
        onLoad={() => { applyGameVolume(); focusFrame() }}
        style={styles.frame}
      />
      {revealed && !ready && <div data-testid="sltera-run-loading" role="status" style={styles.loading}>{t('loading.game')}</div>}
      {showFallback && !ready ? (
        <button
          type="button"
          data-testid="sltera-run-fallback-exit"
          onClick={() => exitOnce({ kills: 0, arrived: false })}
          style={styles.fallbackButton}
        >
          {t('hud.slteraRun.backToSchool')}
        </button>
      ) : null}
    </div>
  )
}

const styles = {
  root: {
    position: 'fixed',
    inset: 0,
    zIndex: 1000,
    background: '#000',
    pointerEvents: 'auto',
  },
  // display:none·visibility:hidden·화면 밖은 브라우저가 rAF를 멈출 수 있다 — 제 크기 그대로 투명하게, 흰 층(59) 아래에 둬야 셰이더까지 미리 컴파일된다.
  rootHidden: {
    position: 'fixed',
    inset: 0,
    zIndex: 58,
    opacity: 0,
    pointerEvents: 'none',
  },
  // ReadyGameApp의 ScreenLoading과 같은 모양.
  loading: {
    position: 'absolute',
    inset: 0,
    display: 'grid',
    placeItems: 'center',
    background: '#16121d',
    color: '#f8fafc',
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    fontWeight: 800,
  },
  frame: {
    display: 'block',
    width: '100%',
    height: '100%',
    border: 0,
  },
  fallbackButton: {
    ...schoolButton('primary'),
    position: 'absolute',
    left: '50%',
    bottom: 'max(24px, env(safe-area-inset-bottom))',
    transform: 'translateX(-50%)',
    minHeight: 48,
    minWidth: 160,
    padding: '0 22px',
    zIndex: 1,
  },
}
