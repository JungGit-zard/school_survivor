// 점검 화면 미리보기(P4, mt-inspection). 실제 점검 노드는 읽지 않고, 30분 뒤 끝나는 가짜 점검으로 그린다.
import { useState } from 'react'
import InspectionModeScreen from '../../../InspectionModeScreen.jsx'

export default function InspectionView() {
  const [state] = useState(() => ({ message: '테스트용 점검 안내입니다. (미리보기)', endsAt: Date.now() + 30 * 60 * 1000 }))
  return <InspectionModeScreen state={state} />
}
