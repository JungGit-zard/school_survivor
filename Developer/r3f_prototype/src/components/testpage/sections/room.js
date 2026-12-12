// 로자리 방 · 옷 · 모델 버튼(P3) + 시즌 섹션의 산타 코트·창밖. 옷은 listOutfits({ includeHidden: true }),
// 모델은 PLAYER_APPEARANCE_VALUES에서 만든다 — 새 옷·모델이 생기면 버튼도 생긴다.
// 옷·모델은 그 샌드박스 판에만 입힌다(runOutfitId·QA 외형). 계정 옷장·titleSettings에는 쓰지 않는다.
// 방(RosariRoom)은 보기 전용: 테스트 세션은 진행도를 불러오지 않고 저장 클라이언트가 막혀 있어 옷장 선택이 저장되지 않는다.
import ko from '../../../lib/locales/ko.js'
import { listOutfits } from '../../../lib/outfitCatalog.js'
import { PLAYER_APPEARANCE_VALUES } from '../../../lib/playerAppearance.js'

const S = 'room-outfits'
const STAGE = 'stage1'

// 모델 덮어쓰기는 Player.jsx가 getQaAppearance()를 먼저 읽어야 보인다(P2가 넣는 한 줄).
// P2가 합쳐지면 true로 바꾼다 — room.coverage.test.js가 Player.jsx를 읽어 이 값이 맞는지 확인한다.
export const QA_MODEL_OVERRIDE_READY = false

export const outfitName = (id) => ko[`outfit.${id}.name`] ?? id
export const appearanceName = (id) => ko[`settings.playerAppearance.${id}`] ?? id

const roomView = () => import('../../RosariRoom.jsx')

export default [
  {
    id: 'r-room', section: S, group: '로자리 방', ko: '로자리 방 들어가기', kind: 'view', badge: '보기 전용', resultTarget: 'rosariRoom',
    view: roomView,
  },
  {
    id: 'r-panels', section: S, group: '로자리 방', ko: '방: 옷장 / 거울 / 리본 / 침대 / 인형 / 라디오 / 기록판 (걸어가서 열기)', kind: 'view', badge: '보기 전용',
    view: roomView,
  },
  {
    id: 'r-feature-table', section: S, group: '로자리 방', ko: '옷장: 의상 능력표', kind: 'view', badge: '보기 전용',
    view: () => import('../../RosariWardrobePanel.jsx').then((m) => ({ default: m.OutfitFeatureTable })),
  },
  {
    id: 'r-outfit-note', section: S, group: '옷 입고 바로 플레이', ko: '옷·모델 버튼 안내', kind: 'note',
    reason: '스테이지 1 판을 그 옷(또는 모델)으로 새로 엽니다. 옷 능력(체력·속도·받는 피해·경험치·급식·마틸다 막기)도 그대로 걸립니다. '
      + '숨김·기간 지난 옷도 입어 볼 수 있습니다. 계정 옷장에는 저장되지 않습니다.',
  },
  ...listOutfits({ includeHidden: true }).map((outfit) => ({
    id: `r-outfit-run:${outfit.id}`, section: S, group: '옷 입고 바로 플레이', ko: `${outfitName(outfit.id)} 입고 플레이`, kind: 'run',
    run: { stageId: STAGE, outfitId: outfit.id },
  })),
  ...PLAYER_APPEARANCE_VALUES.map((id) => ({
    id: `r-model-run:${id}`, section: S, group: '모델로 플레이', ko: `로자리 ${appearanceName(id)} 모델로 플레이${id === 'rosari' ? ' (걸음 흔들림 확인)' : ''}`, kind: 'run',
    run: { stageId: STAGE, appearance: id },
    ...(QA_MODEL_OVERRIDE_READY ? {} : { badge: '준비중', reason: '게임 화면(Player.jsx)이 테스트용 모델 덮어쓰기를 읽는 한 줄(P2)이 아직 합쳐지지 않았습니다.' }),
  })),

  // 시즌 섹션
  {
    id: 'se-santa-coat', section: 'seasonal', group: '산타 코트', ko: '산타 코트 입고 플레이 (12-25까지 무료)', kind: 'run',
    run: { stageId: STAGE, outfitId: 'santa' },
  },
  {
    id: 'se-window', section: 'seasonal', group: '방 창밖', ko: '방 창밖 새벽/낮/저녁/밤·눈·썰매 (지금 시계 기준)', kind: 'view', badge: '보기 전용',
    view: roomView,
  },
]
