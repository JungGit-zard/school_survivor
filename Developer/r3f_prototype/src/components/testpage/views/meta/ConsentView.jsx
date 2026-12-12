// 약관 동의 창 미리보기(P4, mt-consent). 지금 게임에는 붙어 있지 않은 컴포넌트다. 「확인하고 시작」은 테스트에서 막는다 —
// 동의 기록(진행도 쓰기)에 닿지 않게 클릭을 먼저 가로챈다. 취소는 목록으로.
import { useState } from 'react'
import ConsentGate from '../../../ConsentGate.jsx'
import { t } from '../../../../lib/i18n.js'
import { viewStyles as s } from './viewStyles.js'

const noop = () => {}

function isConfirmButton(target) {
  const button = target?.closest?.('button')
  if (!button) return false
  const text = button.textContent?.trim()
  return text === t('consent.submit') || text === t('consent.submitting')
}

export default function ConsentView({ onClose }) {
  const [blocked, setBlocked] = useState(false)
  const onClickCapture = (event) => {
    if (!isConfirmButton(event.target)) return
    event.preventDefault()
    event.stopPropagation()
    setBlocked(true)
  }
  return (
    <div style={s.fill} onClickCapture={onClickCapture} data-testid="test-consent-view">
      <ConsentGate user={null} onConfirmed={noop} onCancel={onClose} />
      {blocked && <p role="status" style={s.blockedNote}>테스트에서는 확인 버튼이 막혀 있습니다 (동의 기록 안 함).</p>}
    </div>
  )
}
