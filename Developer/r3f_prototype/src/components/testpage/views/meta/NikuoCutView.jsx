// 니쿠오 컷만 띄운다(P4, c-nikuo:cut / c-nikuo-fail). 판이 없으므로 결과는 onResult(아무것도 쓰지 않음)로만 받는다 —
// finalizeDeferredStageResult·점수·저장에 닿지 않는다. 끝나면 목록으로(onClose).
import NikuoCut from '../../../NikuoCut.jsx'
import { nikuoCutDialogueStyles } from '../../../HUD.jsx'

const ignoreResult = () => {}

export default function NikuoCutView({ onClose }) {
  return <NikuoCut dialogueStyles={nikuoCutDialogueStyles} onResult={ignoreResult} onFinish={onClose} />
}
