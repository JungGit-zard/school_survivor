import { useCallback, useEffect, useRef, useState } from 'react'
import { emitUiSfx } from '../lib/uiSfx.js'
import { useT } from '../lib/i18n.js'
import { schoolButton, schoolPanel, uiPalette } from '../lib/uiStyle.js'
import busDriverPortraitSrc from '../assets/character/bus_driver.webp'

// Stage 8 「JY상점가」 클리어 뒤 마을버스 기사 아저씨 컷(Terry 2026-12-12 「버스기사 아저씨 만들어 로자리를 태우고
// 필드를 쓸면서 좀비를 마구 치어 죽이는 판」). Stage 3 니쿠오 컷(NikuoCut.jsx)과 같은 대사 상자·버튼·건너뛰기 모양이다.
// - mode 'offer'  : 기사 대사 → 「버스에 타시겠습니까?」 → 탑니다(onBoard) / 타지 않습니다(onDecline).
// - mode 'arrival': 버스 판(45초, 스토어 busRampage)이 끝난 뒤 기사 한 줄 → 탭(또는 건너뛰기) → onFinish.
// - 한 인스턴스 = 컷 하나. 닫힌 뒤 mode만 바꿔서는 다시 열리지 않는다 — 부르는 쪽은 제안/종점에 서로 다른 key를 준다
//   (HUD: `bus-offer-${gameKey}` / `bus-arrival-${gameKey}`).
// - 세 콜백은 컷마다 한 번만 부른다(연타·건너뛰기 겹침 방지).
// - 오탭 방지: 컷이 뜬 직후와 선택지가 나타난 직후 BUS_DRIVER_TAP_GUARD_MS 동안 탭·건너뛰기·선택 버튼을 무시한다
//   (버스를 몰던 손가락이 「종점」 카드를 바로 닫거나, 대사 넘기기 탭이 커진 상자의 탑니다/타지 않습니다에 떨어지는 것을 막는다).
//   니쿠오 컷은 500ms 화이트아웃이 같은 일을 한다.
// - 저장·랭킹·BGM을 직접 건드리지 않는다(BGM은 컷 동안에도 계속 — 멈춤·덕킹 없음). 확정은 부르는 쪽(HUD) 몫이다.
// - 버스 판 소리 미리 준비(prepareBusRampageAudio)는 HUD가 부른다 — 이 컴포넌트는 소리를 건드리지 않는다.
// - 초상: portrait 슬롯(DOM 노드) → 없으면 BUS_DRIVER_PORTRAIT_SRC 이미지 → 없으면 초록·흰 마을버스 앞모습 SVG.
// - dialogueStyles: HUD가 니쿠오 컷과 같은 nikuoCutDialogueStyles를 넘긴다. 없으면 같은 값을 복사한 FALLBACK_DS.
// - 접근성: 대화 상자 역할은 바깥 층(건너뛰기 버튼 포함)에 있고, 선택지가 나타나면 「탑니다」에 포커스를 옮긴다.
export const BUS_DRIVER_CUT_STAGE_ID = 'stage8'
export const BUS_DRIVER_OFFER_LINES = Object.freeze(['hud.busDriverCut.offer.001'])
export const BUS_DRIVER_ARRIVAL_LINES = Object.freeze(['hud.busDriverCut.arrival.001'])
export const BUS_DRIVER_QUESTION_KEY = 'hud.busDriverCut.question'
export const BUS_DRIVER_TAP_GUARD_MS = 300
// ▼ 기사 초상 이미지 교체 자리(하나뿐): threemini가 BusDriverModel에서 찍은 정지 초상(256×256, 투명 배경).
//   이미지를 바꾸려면 위 import 한 줄만 바꾼다. null이면 초록·흰 마을버스 앞모습 SVG로 대신한다.
//   (3D 모델은 대사 칸에 직접 못 넣는다 — 두 번째 WebGL 캔버스 금지.)
export const BUS_DRIVER_PORTRAIT_SRC = busDriverPortraitSrc ?? null

const defaultClock = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now())
let clock = defaultClock
// 테스트 전용: 오탭 방지 시계를 바꾼다(null = 기본).
export function _setBusDriverCutClockForTests(fn = null) {
  clock = typeof fn === 'function' ? fn : defaultClock
}

export function isBusDriverCutStage(phase, stageId) {
  return phase === 'cleared' && stageId === BUS_DRIVER_CUT_STAGE_ID
}

export default function BusDriverCut({
  mode = 'offer',
  onBoard,
  onDecline,
  onFinish,
  portrait = null,
  dialogueStyles,
}) {
  const t = useT()
  const ds = dialogueStyles ?? FALLBACK_DS
  const isOffer = mode !== 'arrival'
  const lines = isOffer ? BUS_DRIVER_OFFER_LINES : BUS_DRIVER_ARRIVAL_LINES
  const choiceStep = lines.length
  // 0..대사 수-1 = 대사, choiceStep = 선택지(offer만), -1 = 닫힘.
  const [step, setStep] = useState(0)
  const doneRef = useRef(false)
  const guardUntilRef = useRef(null)
  if (guardUntilRef.current === null) guardUntilRef.current = clock() + BUS_DRIVER_TAP_GUARD_MS
  const guarded = () => clock() < guardUntilRef.current
  const yesRef = useRef(null)
  // 초상 이미지를 못 읽으면(오프라인 캐시 누락 등) 그림으로 대신한다.
  const [portraitFailed, setPortraitFailed] = useState(false)
  const lineKey = step >= 0 && step < choiceStep ? lines[step] : null
  const choiceOpen = isOffer && step === choiceStep

  const toChoice = () => {
    guardUntilRef.current = clock() + BUS_DRIVER_TAP_GUARD_MS
    setStep(choiceStep)
  }
  useEffect(() => {
    if (choiceOpen) yesRef.current?.focus?.()
  }, [choiceOpen])

  const close = useCallback((callback) => {
    if (doneRef.current) return
    doneRef.current = true
    setStep(-1)
    callback?.()
  }, [])
  const board = () => { if (!guarded()) close(onBoard) }
  const decline = () => { if (!guarded()) close(onDecline) }
  const finish = () => close(onFinish)

  const advance = () => {
    if (step < 0 || step >= choiceStep || doneRef.current) return // 선택지 화면의 빈 곳 탭은 아무 것도 하지 않는다.
    if (guarded()) return
    emitUiSfx('advance')
    if (step + 1 < choiceStep) setStep(step + 1)
    else if (isOffer) toChoice()
    else finish()
  }
  // 건너뛰기: offer는 대사만 건너뛰고 탑니다/타지 않습니다는 그대로 묻는다. arrival은 바로 끝낸다.
  const skip = () => {
    if (step < 0 || step >= choiceStep || guarded()) return
    if (isOffer) toChoice()
    else finish()
  }

  if (step < 0) return null

  return (
    <div
      data-testid="bus-driver-cut-catcher"
      data-mode={isOffer ? 'offer' : 'arrival'}
      role="dialog"
      aria-modal="true"
      aria-label={t('hud.busDriverCut.aria')}
      style={{ ...ds.catcher, ...styles.catcherSafe }}
      onPointerDown={advance}
    >
      {lineKey && (
        <button
          type="button"
          data-testid="bus-driver-cut-skip"
          data-ui-sfx="close"
          style={ds.skipButton}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={skip}
        >
          {t('hud.skipIntro')}
        </button>
      )}
      <div data-testid="bus-driver-cut-box" style={{ ...ds.box, ...styles.boxFit }}>
        <div style={ds.row}>
          <div data-testid="bus-driver-cut-portrait" role="img" aria-label={t('hud.busDriverCut.portraitAlt')} style={ds.portraitFrame}>
            {portrait ?? (BUS_DRIVER_PORTRAIT_SRC && !portraitFailed
              ? <img data-testid="bus-driver-cut-portrait-img" src={BUS_DRIVER_PORTRAIT_SRC} alt="" draggable={false} style={styles.portraitImg} onError={() => setPortraitFailed(true)} />
              : <BusFrontFallback />)}
          </div>
          <div data-testid="bus-driver-cut-line" style={ds.line} aria-live="polite">
            {t(lineKey ?? BUS_DRIVER_QUESTION_KEY)}
          </div>
        </div>
        {lineKey ? (
          <div style={ds.hint}>{t('hud.tapToContinue')}</div>
        ) : (
          <div data-testid="bus-driver-cut-choice" style={styles.choiceRow}>
            <button
              ref={yesRef}
              type="button"
              data-testid="bus-driver-cut-yes"
              data-ui-sfx="confirm"
              style={styles.choiceYes}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={board}
            >
              {t('hud.busDriverCut.yes')}
            </button>
            <button
              type="button"
              data-testid="bus-driver-cut-no"
              data-ui-sfx="close"
              style={styles.choiceNo}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={decline}
            >
              {t('hud.busDriverCut.no')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// 초상이 아직 없을 때의 대체 그림: 초록·흰 마을버스 앞모습(이름·로고 없음). 노란색은 스7 학원 버스(위험물)라 쓰지 않는다.
// 장식이라 스크린리더에는 프레임 라벨만 읽힌다.
function BusFrontFallback() {
  return (
    <svg data-testid="bus-driver-cut-portrait-fallback" data-bus-color="green" viewBox="0 0 96 96" width="100%" height="100%" aria-hidden="true" focusable="false" style={{ display: 'block' }}>
      <rect x="14" y="14" width="68" height="64" rx="10" fill="#3fae5a" stroke="#14301c" strokeWidth="3" />
      <rect x="15.5" y="50" width="65" height="18" fill="#f8f7f2" />
      <rect x="22" y="22" width="52" height="24" rx="4" fill="#9fd8f2" stroke="#14301c" strokeWidth="2.5" />
      <rect x="22" y="54" width="52" height="5" rx="2" fill="#3fae5a" />
      <circle cx="28" cy="68" r="5" fill="#fff8e8" stroke="#14301c" strokeWidth="2" />
      <circle cx="68" cy="68" r="5" fill="#fff8e8" stroke="#14301c" strokeWidth="2" />
      <rect x="20" y="78" width="12" height="8" rx="2" fill="#14301c" />
      <rect x="64" y="78" width="12" height="8" rx="2" fill="#14301c" />
    </svg>
  )
}

const SAFE = (side, min) => `max(${min}px, env(safe-area-inset-${side}, 0px))`

const styles = {
  // 가로 폰(노치) 대비: 니쿠오 컷의 좌우 16px 여백을 안전 영역까지 넓힌다. 위 여백은 건너뛰기 버튼 자리.
  // padding 한 덩어리로 덮어써 React 단축/개별 속성 충돌 경고를 피한다.
  catcherSafe: {
    padding: `${SAFE('top', 8)} ${SAFE('right', 16)} ${SAFE('bottom', 8)} ${SAFE('left', 16)}`,
    boxSizing: 'border-box',
  },
  // 낮은 가로 화면(높이 ~320px)에서도 버튼이 화면 밖으로 밀리지 않게 상자 높이를 화면 안으로 묶는다.
  boxFit: { maxHeight: '100%', overflowY: 'auto' },
  portraitImg: { width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center', display: 'block', userSelect: 'none' },
  // 탑니다/타지 않습니다: 니쿠오 컷과 같은 게임 공용 버튼, 높이 52px(터치 44px 이상), 나란히 두 개.
  // 가로 폰의 좁은 게임 틀(~202px)에서는 「타지 않습니다」가 두 줄로 깨지지 않게 위아래로 쌓인다(각 최소 120px).
  choiceRow: { display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 6 },
  choiceYes: { ...schoolButton('primary'), flex: '1 1 120px', minHeight: 52, padding: '12px 10px', fontSize: 18 },
  choiceNo: { ...schoolButton('paper'), flex: '1 1 120px', minHeight: 52, padding: '12px 10px', fontSize: 18 },
}

// HUD.jsx nikuoCutDialogueStyles와 같은 값(2026-12-12 복사). 컷을 HUD 밖(QA·미리보기)에서 띄울 때만 쓰인다.
// HUD 스타일이 바뀌면 HUD가 넘기는 값이 이긴다 — 이 복사본은 단독 렌더용 기본값일 뿐이다.
const FALLBACK_DS = Object.freeze({
  catcher: {
    position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
    padding: '0 16px', background: 'rgba(6,10,14,0.82)', pointerEvents: 'auto', cursor: 'pointer', zIndex: 60,
  },
  skipButton: {
    position: 'absolute',
    top: 'var(--hud-safe-top)', '--hud-safe-top': 'max(14px, env(safe-area-inset-top, 0px))',
    right: 'var(--hud-safe-right)', '--hud-safe-right': 'max(14px, env(safe-area-inset-right, 0px))',
    minWidth: 72, minHeight: 44, padding: '0 16px', border: '1px solid #c9b98d', borderRadius: 8,
    background: '#181d28', color: '#f4e4bd', fontSize: 14, fontWeight: 800, cursor: 'pointer', touchAction: 'manipulation',
  },
  box: {
    ...schoolPanel('dark'), width: '100%', maxWidth: 460, boxSizing: 'border-box', padding: '18px 20px',
    display: 'flex', flexDirection: 'column', gap: 8, textAlign: 'center',
  },
  row: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 12, textAlign: 'left' },
  portraitFrame: {
    flex: '0 0 96px', width: 96, height: 96, borderRadius: 10, border: '3px solid #211404',
    background: 'linear-gradient(180deg, #352044, #15101f)',
    boxShadow: 'inset 0 0 0 2px rgba(255,255,255,0.16), 0 4px 0 rgba(0,0,0,0.45)', overflow: 'hidden',
  },
  line: {
    color: uiPalette.paperLight, fontSize: 15, fontWeight: 800, lineHeight: 1.4,
    wordBreak: 'keep-all', overflowWrap: 'anywhere', flex: '1 1 140px', minWidth: 0,
  },
  hint: { color: uiPalette.mutedChalk, fontSize: 11, fontWeight: 700, marginTop: 2, opacity: 0.85 },
})
