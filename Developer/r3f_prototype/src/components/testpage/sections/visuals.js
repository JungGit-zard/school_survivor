// 그래픽 뷰어 버튼(테스트 페이지 P5, 2026-12-12). 누르면 ViewerCanvas(캔버스 하나)가 그 모델·장면 하나만 띄운다.
// - 버튼은 게임 목록에서 만든다: 스튜디오 목록(GRAPHICS_STUDIO_CATALOG), 보스(BOSS_BURST_TYPES), 스테이지(STAGE_CONFIGS),
//   로자리 모델 × 옷(PLAYER_APPEARANCE_VALUES × PLAYER_OUTFIT_IDS). 새 항목이 목록에 들어오면 버튼도 생긴다.
// - 보기 전용이다. 그래픽 스튜디오 편집기(GraphicsStudio.jsx — 입력마다 정본에 저장)는 띄우지 않는다.
// - 무거운 3D 모듈은 view()의 lazy import로만 들어온다(목록 화면은 가볍게).
import { GRAPHICS_STUDIO_CATALOG, GRAPHICS_STUDIO_CATEGORIES } from '../../../lib/graphicsStudioConfig.js'
import { BOSS_BURST_TYPES } from '../../../lib/burstEvents.js'
import { STAGE_CONFIGS, VISIBLE_STAGE_IDS } from '../../../lib/stageConfig.js'
import { PLAYER_APPEARANCE_VALUES } from '../../../lib/playerAppearance.js'
import { PLAYER_OUTFIT_IDS } from '../../../lib/playerOutfitIds.js'
import { getZombieTypeLabel } from '../../../lib/zombieEncyclopedia.js'
import ko from '../../../lib/locales/ko.js'

const V = 'visuals'
const viewer = () => import('../ViewerCanvas.jsx')

function view(id, group, label, props, section = V, extra = null) {
  return { id, section, group, ko: label, kind: 'view', badge: '보기 전용', view: viewer, props: { ...props, title: label }, ...extra }
}

function zombieName(type) {
  const name = getZombieTypeLabel(type)
  return name && name !== type ? `${name} (${type})` : type
}

// ── 스튜디오 목록(v-studio, z-model) ─────────────────────────────────────────
export const STUDIO_CATEGORY_KO = Object.freeze({
  actor: '인물·탈것', enemy: '좀비·보스', pickup: '줍는 것', stageObject: '스테이지 소품', floor: '바닥',
  weapon: '무기 모델', vfx: '이펙트', title: '타이틀 장면', ui: 'UI',
})

// 영어 이름만 있는 스튜디오 항목의 한국어 이름. 없으면 스튜디오 이름 그대로.
const STUDIO_KO = Object.freeze({
  player: '로자리 단순 모델', 'player-v9': '로자리 표준 모델', 'player-rosari': '로자리 정밀 모델',
  'actor-doge': '도지', 'enemy-matilda': '마틸다', 'actor-zomlonbisk': '좀론비스크', 'actor-sltera': '슬테라 (멜론마스크)',
  'actor-nikuo-bike': '니쿠오 오토바이', 'zombie-procedural-face-test': '실험 · SDF 절차적 얼굴 좀비',
  'pickup-gold-coin': '금화', 'pickup-xp-textbook': '경험치 교과서', 'pickup-xp-orb': '경험치 구슬',
  'pickup-lunch-meal': '급식 식판', 'pickup-lunch-milk': '급식 우유',
  'stage-object-desk': '교실 책상', 'stage-object-chair': '교실 의자', 'stage-object-classroom-seat': '교실 줄 책걸상', 'stage-object-teacher-podium': '교탁', 'stage-object-unconscious-student': '쓰러진 학생 (스1)',
  'stage-object-class-president-student': '반장 (스1)', 'stage-object-treasure-chest': '보물 상자', 'stage-object-escape-portal': '탈출구',
  'stage-floor-stage1': '스1 교실 바닥', 'stage-floor-stage2': '스2 복도 바닥',
  'weapon-starlink-satellite': '스타링크 위성', 'weapon-starlink-crash-fall': '스타링크 추락 1 - 떨어짐',
  'weapon-starlink-crash-impact': '스타링크 추락 2 - 충돌', 'title-crashed-starlink': '타이틀 · 추락한 스타링크',
  'vfx-hit-spark': '타격 불꽃', 'stage-object-corridor-lockers': '복도 사물함', 'stage-object-corridor-janitor-cart': '복도 청소 카트',
  'stage-object-corridor-lost-found-board': '분실물 게시판', 'stage-object-gym-basketball-hoop': '농구 골대',
  'stage-object-gym-ball-cart': '농구공 카트', 'stage-object-gym-basketballs': '농구공 더미', 'stage-object-gym-bench': '체육관 벤치',
  'stage-object-gym-training-cones': '훈련용 콘', 'stage-object-gym-mats': '체육 매트', 'stage-object-gym-scoreboard': '점수판',
  'stage-object-gym-banner': '운동회 현수막', 'stage-object-gym-exit-door': '체육관 출구 문', 'stage-object-gym-equipment-spill': '쏟아진 체육 용품',
  'stage-object-kitchen-prep-table': '급식실 조리대', 'stage-object-kitchen-cook-line': '급식실 화구 줄', 'stage-object-kitchen-sink-counter': '급식실 개수대',
  'stage-object-kitchen-refrigerator': '급식실 냉장고', 'stage-object-kitchen-tray-rack': '식판 선반', 'stage-object-kitchen-shelf-cart': '급식실 선반 카트',
  'stage-object-kitchen-trash-bins': '급식실 쓰레기통', 'stage-object-kitchen-crate-stack': '급식실 상자 더미', 'stage-object-kitchen-clutter': '급식실 잡동사니',
  'stage-object-staffroom-desk-island': '교무실 책상 섬', 'stage-object-staffroom-vice-desk': '교감 책상', 'stage-object-staffroom-copier': '교무실 복사기',
  'stage-object-staffroom-entrance-door': '중앙 현관 문', 'stage-object-staffroom-speaker': '방송 스피커', 'stage-object-staffroom-clutter': '결재 서류',
  'stage-object-kaykit-classroom-desk': '교실 책상 (KayKit)', 'stage-object-kaykit-classroom-chair': '교실 의자 (KayKit)',
  'stage-object-kaykit-kitchen-prep-table': '급식실 조리대 (KayKit)', 'stage-object-kaykit-kitchen-shelf-cart': '급식실 선반 카트 (KayKit)',
  'stage-object-kaykit-staffroom-desk-island': '교무실 책상 섬 (KayKit)', 'stage-object-kaykit-staffroom-vice-desk': '교감 책상 (KayKit)',
  'stage-object-kaykit-staffroom-clutter': '교무실 잡동사니 (KayKit)', 'stage-object-kaykit-staffroom-board': '교무실 게시판 (KayKit)',
  'stage-object-pressure-cauldron': '스4 압력 가마솥', 'vfx-zombie-spawn-puff': '좀비 등장 연기', 'vfx-charge-warning': '돌진 예고선',
  'vfx-pickup-pop': '줍기 반짝', 'enemy-projectile-e04': '좀비 투사체', 'enemy-death-collapse': '좀비 사망 00 - 차례로 보기',
  'title-scene': '타이틀 3D 장면', 'stage-lock': '잠긴 스테이지 자물쇠', 'ui-mini-health-bar': '작은 체력바',
  'weapon-pencil': '연필', 'weapon-ruler': '30cm 자', 'weapon-tumbler': '텀블러', 'weapon-science-flask': '과학 플라스크', 'weapon-bell': '종',
  'weapon-stun-gun': '전기 충격기', 'weapon-onigiri': '주먹밥', 'weapon-extra-battery': '초콜릿 상자 아이콘', 'weapon-starlink': '스타링크',
  'weapon-compass': '컴퍼스', 'weapon-umbrella': '우산', 'weapon-eraser': '지우개', 'weapon-box-cutter': '커터칼', 'weapon-chibiko': '치비코',
  'weapon-hanako': '하나코', 'weapon-inucon': '이누콘', 'weapon-guided-missile': '유도 미사일', 'weapon-shark-missile': '상어 미사일',
  'weapon-student-lantern': '학생 랜턴', 'weapon-bikitty-cutter': '비키티 커터', 'weapon-line-draw': '선 긋기',
})
const QUEST_KIND_KO = Object.freeze({
  book: '책', 'red-book': '빨간 책', 'attendance-sheet': '출석부', bandage: '붕대', key: '열쇠', whistle: '호루라기', fuse: '퓨즈', list: '명단', valve: '밸브',
})

export function studioItemLabel(item) {
  if (STUDIO_KO[item.id]) return STUDIO_KO[item.id]
  if (item.zombieType) return zombieName(item.zombieType)
  if (item.questVisualKind) return `퀘스트 물건 · ${QUEST_KIND_KO[item.questVisualKind] ?? item.questVisualKind}`
  if (item.deathStyle) return item.label.replace(/^Zombie Death/, '좀비 사망')
  if (/^stage-floor-/.test(item.id)) return `${item.id.replace('stage-floor-stage', '스')} 바닥 · ${String(item.label).split(' · ').pop()}`
  return item.label
}

const catalogIds = new Set(GRAPHICS_STUDIO_CATEGORIES.map((c) => c.id))
const studioButtons = [...GRAPHICS_STUDIO_CATEGORIES.map((c) => c.id), ...new Set(GRAPHICS_STUDIO_CATALOG.map((i) => i.category).filter((c) => !catalogIds.has(c)))]
  .flatMap((category) => GRAPHICS_STUDIO_CATALOG
    .filter((item) => item.category === category)
    .map((item) => view(`v-studio:${item.id}`, `모델 뷰어 · ${STUDIO_CATEGORY_KO[category] ?? category}`, studioItemLabel(item), { kind: 'studio', itemId: item.id })))

// 좀비 섹션: 스튜디오에 있는 좀비·보스 모델. 그 밖의 좀비(E46~·RDZ 등)는 판에서 소환해 본다.
const zombieModelButtons = [
  ...GRAPHICS_STUDIO_CATALOG.filter((item) => item.category === 'enemy')
    .map((item) => view(`z-model:${item.id}`, '좀비 모델 보기', `${studioItemLabel(item)} 모델`, { kind: 'studio', itemId: item.id }, 'enemies')),
  {
    id: 'z-model-note', section: 'enemies', group: '좀비 모델 보기', ko: '목록에 없는 좀비 모델은?', kind: 'note',
    reason: '모델 뷰어에는 그래픽 스튜디오에 등록된 좀비만 나옵니다. E46 이후 좀비·런좀비(RDZ) 등은 뷰어에서 상자로 그려지므로, 「좀비 소환」 버튼으로 판에서 직접 보세요.',
  },
]

// ── 보스 3D 모델(b-model) — 로비 카드 미리보기와 같은 화면 ─────────────────────
// B06·B07은 보관된 보스(게임 스테이지에는 안 나옴, 소환으로만) — 모델은 그대로 볼 수 있다.
export const ARCHIVED_BOSS_TYPES = Object.freeze(['B06', 'B07'])
export const BOSS_MODEL_TYPES = Object.freeze([...new Set([...BOSS_BURST_TYPES, ...ARCHIVED_BOSS_TYPES])])
const bossModelButtons = BOSS_MODEL_TYPES.map((type) => view(
  `b-model:${type}`, '보스 3D 모델', `${zombieName(type)}${ARCHIVED_BOSS_TYPES.includes(type) ? ' · 보관 보스' : ''}`,
  { kind: 'boss', bossType: type }, 'bosses',
))

// ── 로자리 모델 × 옷(v-players) ─────────────────────────────────────────────
export const APPEARANCE_KO = Object.freeze({ v9: '표준', legacy: '단순', rosari: '정밀' })
const outfitKo = (id) => ko[`outfit.${id}.name`] ?? id
const playerButtons = PLAYER_APPEARANCE_VALUES.flatMap((appearance) => PLAYER_OUTFIT_IDS.map((outfit) => view(
  `v-players:${appearance}:${outfit}`, `로자리 ${APPEARANCE_KO[appearance] ?? appearance} 모델 × 옷`,
  `${APPEARANCE_KO[appearance] ?? appearance} · ${outfitKo(outfit)}`, { kind: 'player', appearance, outfit },
)))

// ── 따로 띄우는 모델(v-misc) ─────────────────────────────────────────────────
export const MISC_MODELS = Object.freeze([
  ['nikuoBike', '니쿠오 오토바이'],
  ['nikuoPillion', '뒷자리 로자리 (게임엔 아직 없음)'],
  ['sltera', '슬테라 자동차'],
  ['villageBus', '학원 버스 (스7)'],
  ['strangerStudent', '금발 학생·RC카 (스6 구출 컷)'],
  ['santaXSG', '산타 좀비 · 선물보따리 (XSG)'],
  ['santaXSL', '산타 좀비 · 썰매 (XSL)'],
  ['christmas', '크리스마스 트리·선물·눈사람'],
  ['vending', '자판기 (보통·품절)'],
  ['stageLock', '잠긴 스테이지 자물쇠'],
  ['purifiedStudent', '정화된 학생 (좀비 처치 연출)'],
])
const miscButtons = MISC_MODELS.map(([model, label]) => view(`v-misc:${model}`, '따로 보는 모델', label, { kind: 'misc', model }))

// ── 스테이지 세트(v-stage-set) — 게임 카메라 높이·각도·줌 그대로, 끌어서 옆으로만 이동 ─────
const stageButtons = Object.keys(STAGE_CONFIGS)
  .sort((a, b) => Number(a.replace(/\D/g, '')) - Number(b.replace(/\D/g, '')))
  .map((stageId) => {
    const draft = !VISIBLE_STAGE_IDS.includes(stageId)
    const title = STAGE_CONFIGS[stageId]?.title ?? stageId
    return view(`v-stage-set:${stageId}`, '스테이지 세트 둘러보기', `${stageId.replace('stage', '스')} ${title}${draft ? ' (초안)' : ''}`,
      { kind: 'stage', stageId }, V, draft ? { badge: '초안' } : null)
  })

// ── 이펙트(v-vfx, v-crit) ────────────────────────────────────────────────────
// 장면 목록은 components/VfxPreviewScenes.jsx VFX_PREVIEW_SCENES와 같다(visuals.coverage 테스트가 비교한다).
// 여기서 그 파일을 import하면 3D 모듈이 목록 화면에 실리므로 id·이름만 적는다.
export const VFX_SCENE_BUTTONS = Object.freeze([
  ['hits', '무기 타격 7종·피격 불꽃·치명타 별'],
  ['big', '처치·줍기·하트·상어 폭발·스타링크 충돌'],
  ['heal', '회복'],
  ['levelup', '레벨업'],
  ['guard', '이누콘 막기'],
  ['portal', '탈출구'],
  ['trails', '종이비행기 리본·주먹밥 반짝이 궤적'],
])
const vfxButtons = [
  ...VFX_SCENE_BUTTONS.map(([scene, label]) => view(`v-vfx:${scene}`, '이펙트 모아보기', label, { kind: 'vfx', scene })),
  view('v-crit', '이펙트 모아보기', '치명타 별 터짐', { kind: 'crit' }),
]

export default [
  ...vfxButtons,
  ...stageButtons,
  ...playerButtons,
  ...miscButtons,
  ...studioButtons,
  ...bossModelButtons,
  ...zombieModelButtons,
]
