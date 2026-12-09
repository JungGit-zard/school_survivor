// Stage 6 스토리 컷(구출 장면)이 도는 동안 true. 판에 남은 적 그림을 숨기는 데 쓴다(GameCanvas·Game).
// 3D 장면 모듈(Stage6StoryScene.jsx)을 끌어오지 않도록 가벼운 훅만 따로 둔다.
import { useSyncExternalStore } from 'react'
import { getStage6StoryToken, subscribeStage6Story } from '../../lib/stage6StoryScene.js'

export function useStage6StoryActive() {
  return useSyncExternalStore(subscribeStage6Story, getStage6StoryToken, () => 0) !== 0
}
