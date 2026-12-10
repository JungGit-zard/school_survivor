import { useState } from 'react'
import { useThree } from '@react-three/fiber'
import ErrorBoundary from './ErrorBoundary.jsx'
import TitleSnow from './TitleSnow.jsx'
import { ChristmasDecorSet } from './ChristmasDecor.jsx'
import {
  CHRISTMAS_STAGE_DECOR_SCALE,
  gameplaySnowCount,
  getChristmasStageDecor,
  isChristmasSeason,
} from '../lib/christmasSeason.js'

// 2026-11-29 Terry: "12월 25일 자정까지 모든 스테이지에 보이게 해" — 트리(큰 별)·선물·3단 눈사람 + 내리는 눈.
// 밤하늘·달·썰매는 타이틀 전용이라 여기 없다. 기간(현지 2026-12-26 00:00 전)이 지나면 이 레이어는 아무것도 그리지 않는다.
// 그림뿐: 콜라이더·Rapier·적 풀과 무관(GameCanvas의 Physics 밖에 붙는다). 로사리·좀비·마틸다는 장식을 그냥 지나간다.
// 눈: 타이틀 눈과 같은 화면 공간 결정(드로콜 1회)을 훨씬 적게. 움직임 줄이기/효과 줄이기면 눈은 아예 없다.
// 2026-12-05: 게임 화면 눈만 크기 절반·살짝 반투명·캐릭터 뒤(스텐실)(TitleSnow gameplay). 12-11부터 눈은 타이틀·게임 모두 순백·테두리 없음.

function reducedEffectsPreferred() {
  try {
    if (typeof document !== 'undefined' && document.documentElement?.dataset?.reducedEffects === 'true') return true
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true
  } catch {
    return false
  }
}

function GameplaySnow() {
  const getState = useThree((state) => state.get)
  const [count] = useState(() => gameplaySnowCount(getState?.()?.size ?? {}))
  return <TitleSnow count={count} gameplay />
}

export default function ChristmasGameplayLayer({ stageId }) {
  // 판정은 마운트 때 한 번(런 도중 자정이 지나도 그 판은 그대로).
  const [active] = useState(() => isChristmasSeason())
  const [reduced] = useState(reducedEffectsPreferred)
  if (!active) return null
  const decor = getChristmasStageDecor(stageId)
  return (
    <>
      {decor.map((set) => (
        <ErrorBoundary key={`${stageId}:decor`} fallback={null}>
          <ChristmasDecorSet x={set.x} z={set.z} snowman={set.snowman} scale={CHRISTMAS_STAGE_DECOR_SCALE} animate={!reduced} />
        </ErrorBoundary>
      ))}
      {!reduced && (
        <ErrorBoundary fallback={null}>
          <GameplaySnow />
        </ErrorBoundary>
      )}
    </>
  )
}
