// 스8 뒤 마을버스 기사 제안 장면(판 위 장면 층 'bus-offer'). HUD와 같은 BusDriverCut(offer).
// 탑니다 → 샌드박스 버스 판(스토어 startQaBusRampage — 저장·기록·랭킹·GA4 없음). 판 끝 「종점」 카드 → 스8 결과창은 HUD가 맡는다.
// 타지 않습니다 → 층이 걷히고 아래 스8 결과창.
import { useEffect } from 'react'
import BusDriverCut from '../../../BusDriverCut.jsx'
import { nikuoCutDialogueStyles } from '../../../HUD.jsx'
import { prepareBusRampageAudio } from '../../../../lib/busRampageAudio.js'
import { flowActions } from '../../sections/playOrder.js'

export default function BusOfferView({ onClose }) {
  useEffect(() => { prepareBusRampageAudio() }, [])
  return (
    <BusDriverCut
      onBoard={() => { flowActions.boardBus(); onClose?.() }}
      onDecline={() => onClose?.()}
      dialogueStyles={nikuoCutDialogueStyles}
    />
  )
}
