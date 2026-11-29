import NikuoCut, { STAGE7_RIDE_LINES, STAGE7_RIDE_QUESTION_KEY, STAGE7_RIDE_RACER_SRC } from './NikuoCut.jsx'
import { nikuoCutDialogueStyles } from './HUD.jsx'
import { onQaTransitionRacerResult } from '../lib/qaSandbox.js'

// DEV 전용 QA 전환 컷: Stage 6 → Stage 7(학교 앞 마을) 바이크 이동(Terry 2026-11-29 결정, 일반 플레이어 경로 아님).
// ReadyGameApp이 ?qaStage=stage7&qaRide=1 일 때만 lazy로 불러 앱 층(로비/타이틀 위)에 띄운다.
// 니쿠오 컷 → 탑니다/타지 않습니다 → (탑니다면 레이서 schoolyard-to-village) → onDone(샌드박스 Stage 7 런 시작).
// 레이서 실패·중도 이탈도 에필로그 없이 그대로 Stage 7로 넘어간다(failLine = null).
// 이 경로에는 실제 Stage 6 판이 없어 더할 점수가 없다 — 샌드박스 무기록 규칙대로 결과는
// onQaTransitionRacerResult(아무것도 쓰지 않음)로만 넘긴다. 실제 Stage 6 판의 점수 가산은 HUD 경로
// (finalizeDeferredStageResult, lib/slteraRacerBonus.js의 6→7 구간 스위치)가 맡는다.
export const QA_TRANSITION_LINES = STAGE7_RIDE_LINES
export const QA_TRANSITION_RACER_SRC = STAGE7_RIDE_RACER_SRC

export default function QaStageTransition({ onDone }) {
  return (
    <NikuoCut
      lines={STAGE7_RIDE_LINES}
      failLine={null}
      racerSrc={STAGE7_RIDE_RACER_SRC}
      questionKey={STAGE7_RIDE_QUESTION_KEY}
      dialogueStyles={nikuoCutDialogueStyles}
      onResult={onQaTransitionRacerResult}
      onFinish={onDone}
    />
  )
}
