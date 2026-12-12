// 스5 뒤 마을 해변 바이크 장면(트렁크 d5670efc): HUD가 띄우는 것과 같은 니쿠오 컷 — 니쿠오 한 줄 → 탑니다(레이서
// ?course=village-beach) / 타지 않습니다. 실패 에필로그 없음. 결과(레이서 처치 수)는 버린다 — 점수·저장·랭킹에 닿지 않는다.
// 판 위 장면 층(runOverlay 'bike-beach')에서 쓰면 끝난 뒤 아래 스5 결과창이 보이고, 목록 보기 버튼에서 쓰면 목록으로 돌아간다.
import NikuoCut, { BIKE_BEACH_LINES, BIKE_BEACH_QUESTION_KEY, BIKE_BEACH_RACER_SRC } from '../../../NikuoCut.jsx'
import { nikuoCutDialogueStyles } from '../../../HUD.jsx'

const ignoreResult = () => {}

export default function BikeBeachCutView({ onClose }) {
  return (
    <NikuoCut
      lines={BIKE_BEACH_LINES}
      failLine={null}
      racerSrc={BIKE_BEACH_RACER_SRC}
      questionKey={BIKE_BEACH_QUESTION_KEY}
      dialogueStyles={nikuoCutDialogueStyles}
      onResult={ignoreResult}
      onFinish={onClose}
    />
  )
}
