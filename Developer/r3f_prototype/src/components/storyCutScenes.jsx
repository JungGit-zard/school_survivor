// 판 위(게임 캔버스 안)에서 도는 클리어 컷 장면 표(2026-12-21, 판 도중 로딩 금지 + 일반성 규칙).
// 스테이지 데이터 storyCuts(lib/stageConfig.js getStageStoryCuts)가 그 스테이지에서 쓸 컷 id를 적고, 여기서 id → 장면 컴포넌트를 찾아 마운트한다.
// 스테이지 id 목록이 없다: 새 스테이지는 데이터에 컷 id만 적으면 같은 장면이 붙는다.
// 새 컷을 만들 때: (1) 장면 컴포넌트를 아래 표에 한 줄, (2) 장면 파일 안에서 registerPrewarm({ when: { storyCuts: ['<id>'] } })로
// 컷 재질·텍스처 예열 스텁을 등록한다. 감시: components/bossProps/StagePrewarmCoverage.test.js(데이터의 모든 컷이 표와 예열에 있어야 한다).
import Stage6StoryScene from './expansion/Stage6StoryScene.jsx'
import BusRampageScene from './BusRampageScene.jsx'
import { STAGE6_STORY_FLAG_ID } from '../lib/stage6StoryScene.js'
import { getStageStoryCuts } from '../lib/stageConfig.js'

export const STORY_CUT_SCENES = Object.freeze({
  [STAGE6_STORY_FLAG_ID]: Stage6StoryScene,
})

// 클리어 뒤 보너스 판 장면 표(스테이지 데이터 clearBonusRound.id → 장면). GameCanvas가 그 스테이지 시작부터 숨김·정지로 붙여 둔다.
// 장면 루트는 userData.entryView = '<id>'를 단다 — 진입 예열이 그 화면 구성(본편 'main' 묶음 숨김 + 판 장면 보임)으로도 한 번
// 컴파일·그린다(StageEntryRuntimeDiagnostics warmAlternateViews). 감시: StagePrewarmCoverage.test.js.
export const BONUS_ROUND_SCENES = Object.freeze({
  busRampage: BusRampageScene,
})

/** 그 스테이지 데이터가 적은 컷 장면을 모두 마운트한다(평소에는 각 장면이 아무것도 그리지 않는다 — 컷이 시작될 때만 배우를 올린다). */
export default function StoryCutScenes({ stageId }) {
  return getStageStoryCuts(stageId).map((id) => {
    const Scene = STORY_CUT_SCENES[id]
    return Scene ? <Scene key={id} /> : null
  })
}
