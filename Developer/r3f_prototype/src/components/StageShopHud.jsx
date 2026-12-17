import React from 'react'
import { hasStageShops } from '../lib/stageShops.js'
import StageShopButton from './StageShopButton.jsx'
import StageShopCard from './StageShopCard.jsx'
import BuffIconRow from './BuffIconRow.jsx'
import StageShopNotices from './StageShopNotices.jsx'

// 스8 「새싹 상점가」 상점 화면 묶음(uimini). 상점이 있는 스테이지(지금은 stage8 초안뿐)에서만 그린다 —
// 스테이지 1~7은 HUD가 이 컴포넌트를 아예 마운트하지 않고(HUD.jsx), 여기서도 한 번 더 막는다.
export default function StageShopHud({ stageId, phase, gameKey, hidden = false, deferBanner = false, notices = true }) {
  if (!hasStageShops(stageId)) return null
  return (
    <>
      {/* 플레이 HUD는 세일·셔터 안내를 상단 안내 칸에 따로 그린다(notices={false}). */}
      {notices && <StageShopNotices stageId={stageId} phase={phase} gameKey={gameKey} hidden={hidden} deferBanner={deferBanner} />}
      <BuffIconRow phase={phase} gameKey={gameKey} />
      <StageShopButton stageId={stageId} phase={phase} gameKey={gameKey} hidden={hidden} />
      <StageShopCard />
    </>
  )
}
