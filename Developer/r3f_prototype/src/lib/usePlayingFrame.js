import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { useGameStore } from '../store/useGameStore.js'
import { GAMEPLAY_FIXED_STEP, consumeGameplayFixedSteps, createGameplayFixedStepClock, runGameplayFixedSteps } from './gameplayFrameTime.js'

// 게임이 진행 중('playing')일 때만 프레임 콜백을 돌릴지 결정하는 순수 게이트.
// 일시정지/레벨업/게임오버 등 'playing'이 아닌 모든 상태에서는 false.
export function shouldRunGameFrame(phase) {
  return phase === 'playing'
}

// useFrame 래퍼: 게임이 'playing'일 때만 콜백을 실행한다.
// 발사체·이펙트처럼 물리(Physics paused)에 묶이지 않고 직접 위치를 갱신하거나
// 데미지를 가하는 컴포넌트가, 일시정지/레벨업 중에도 계속 움직이며 피해를 주는 것을 막는다.
// (Canvas에 frameloop가 없어 useFrame은 정지 중에도 매 프레임 실행되므로 게이트가 필요하다.)
export function usePlayingFrame(callback) {
  const clockRef = useRef(null)
  if (clockRef.current === null) clockRef.current = createGameplayFixedStepClock()
  useFrame((state, delta) => {
    if (!shouldRunGameFrame(useGameStore.getState().phase)) return
    runGameplayFixedSteps(clockRef.current, delta, (fixedDelta) => callback(state, fixedDelta))
  })
}

// 화면 연출만 하는 콜백용(위치·회전·투명도 쓰기). usePlayingFrame은 1/60 고정 스텝마다 돌아서
// 30fps면 같은 프레임에 2번, 20fps면 3번 같은 쓰기를 반복한다. 이 훅은 렌더 프레임당 한 번만,
// 그 프레임에 쌓인 고정 스텝 시간의 합(steps × 1/60)을 delta로 넘긴다. 그래서 `age += delta` 후
// age로 모양을 정하는 연출은 usePlayingFrame과 프레임마다 같은 결과를 낸다. 고정 스텝이 0인
// 프레임(120Hz 화면의 절반)에는 usePlayingFrame처럼 부르지 않는다.
// 피해·이동·쿨다운·스폰 같은 게임 로직은 여기에 두지 않는다 — 그건 usePlayingFrame에 남긴다.
// 콜백 안에서 delta를 비선형으로 쓰는 연출(min(1, delta*k) 지수 감쇠 등)은 결과가 달라지므로 옮기지 않는다.
export function usePlayingVisualFrame(callback) {
  const clockRef = useRef(null)
  if (clockRef.current === null) clockRef.current = createGameplayFixedStepClock()
  useFrame((state, delta) => {
    if (!shouldRunGameFrame(useGameStore.getState().phase)) return
    const steps = consumeGameplayFixedSteps(clockRef.current, delta)
    if (steps > 0) callback(state, steps * GAMEPLAY_FIXED_STEP)
  })
}
