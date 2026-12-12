// 스테이지 버튼 — P1 패키지가 이 파일을 채운다. P0은 「처음부터」 버튼만 스테이지 목록에서 만들어 둔다(새 스테이지는 자동으로 생긴다).
import { STAGE_CONFIGS, isStageVisible } from '../../../lib/stageConfig.js'

export default Object.keys(STAGE_CONFIGS).map((stageId) => ({
  id: `st-run:${stageId}`,
  section: 'stages',
  group: '처음부터',
  ko: `스${stageId.slice(5)} 처음부터 (${STAGE_CONFIGS[stageId].title})`,
  kind: 'run',
  ...(isStageVisible(stageId) ? {} : { badge: '초안' }),
  run: { stageId },
}))
