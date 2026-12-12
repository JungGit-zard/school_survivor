// 6→7 바이크 전환 컷(P4, c-ride-cut). 기존 QA 전환 컷을 그대로 띄운다 — 레이서 결과는 qaSandbox의
// onQaTransitionRacerResult(아무것도 쓰지 않음)로만 간다. 끝나면 목록으로(onClose). 스7 판은 「스7 처음부터」로 연다.
import QaStageTransition from '../../../QaStageTransition.jsx'

export default function RideCutView({ onClose }) {
  return <QaStageTransition onDone={onClose} />
}
