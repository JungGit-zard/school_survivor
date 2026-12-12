// 「로자리의 방」 로그인 필요 팝업(P4, mt-room-signin). 로그인 버튼은 테스트에서 막는다(눌러도 인증 호출 없음),
// 뒤로가기 기록도 쌓지 않는다(manageHistory=false).
import { useState } from 'react'
import RosariRoomSignInPopup from '../../../RosariRoomSignInPopup.jsx'
import { viewStyles as s } from './viewStyles.js'

const SIGN_IN = '[data-testid="rosari-room-signin-button"]'

export default function RoomSignInView({ onClose }) {
  const [blocked, setBlocked] = useState(false)
  const onClickCapture = (event) => {
    if (!event.target?.closest?.(SIGN_IN)) return
    event.preventDefault()
    event.stopPropagation()
    setBlocked(true)
  }
  return (
    <div style={s.fill} onClickCapture={onClickCapture} data-testid="test-room-signin-view">
      <RosariRoomSignInPopup onClose={onClose} manageHistory={false} />
      {blocked && <p role="status" style={s.blockedNote}>테스트에서는 로그인 버튼이 막혀 있습니다.</p>}
    </div>
  )
}
