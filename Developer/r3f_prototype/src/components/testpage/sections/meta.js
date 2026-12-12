// 로비 · 메타 화면(P4) — 읽기 전용 보기. 테스트 세션은 진행도를 불러오지 않으므로 화면은 새 계정 모습이고,
// 구매·미션 받기·동의 기록은 진행도 클라이언트가 막혀 실패한다(저장 없음). 랭킹은 실제 순위를 읽기만 한다.
// 로비·설정 창(계정 삭제·로그아웃·닉네임)은 이 청크에 절대 넣지 않는다 — 회색 버튼으로만 남긴다(metaViewImports.test.js).
import { STAGE_CONFIGS, VISIBLE_STAGE_IDS } from '../../../lib/stageConfig.js'

const S = 'meta'

const view = (id, group, ko, load, extra = {}) => ({ id, section: S, group, ko, kind: 'view', view: load, ...extra })
const grey = (id, group, ko, reason, section = S) => ({ id, section, group, ko, kind: 'note', badge: '준비중', reason })

// 계정 카드 상태 — views/meta/AccountCardView.jsx의 ACCOUNT_CARD_STATES와 같은 키(meta 커버리지 테스트가 맞춰 본다).
export const ACCOUNT_CARD_KEYS = Object.freeze([
  ['signedOut', '로그인 전'], ['checking', '확인 중'], ['signingIn', '로그인 중'],
  ['signedIn', '로그인됨'], ['error', '오류'], ['unconfigured', '설정 없음'],
])

const SHOP = '상점 · 미션'
const RANK = '랭킹 (실제 순위 읽기만)'
const SCREENS = '안내 · 설정 화면'
const CARDS = '계정 카드'
const LATER = '다음 판(v2) — 아직 없음'
const MOCK_REASON = '가짜 계정(프리셋)이 아직 없습니다(v2). 테스트 세션은 진행도를 불러오지 않아 늘 새 계정 모습입니다.'

export default [
  view('mt-coinshop', SHOP, '코인상점 (보기만 — 구매 안 됨)', () => import('../../CoinShop.jsx'), { resultTarget: 'coinShop' }),
  view('mt-missions', SHOP, '미션 (받기는 막힘 — 저장 안 됨)', () => import('../../MissionCenter.jsx'), { resultTarget: 'missionCenter' }),

  view('mt-ranking:all', RANK, '랭킹: 전체', () => import('../../UserRanking.jsx'), { resultTarget: 'ranking' }),
  ...VISIBLE_STAGE_IDS.map((stageId) => view(
    `mt-ranking:${stageId}`, RANK, `랭킹: 스${stageId.slice(5)} (${STAGE_CONFIGS[stageId]?.title ?? stageId})`,
    () => import('../../StageRanking.jsx'), { props: { stageId } },
  )),

  view('mt-notes', SCREENS, '업데이트 노트', () => import('../../UpdateNotesModal.jsx')),
  view('mt-music-room', SCREENS, '음악실', () => import('../../MusicRoomModal.jsx')),
  view('mt-inspection', SCREENS, '점검 화면 미리보기 (가짜 30분)', () => import('../views/meta/InspectionView.jsx')),
  view('mt-legal:terms', SCREENS, '설정: 이용약관 전문', () => import('../views/meta/LegalView.jsx'), { props: { doc: 'terms' } }),
  view('mt-legal:privacy', SCREENS, '설정: 개인정보처리방침 전문', () => import('../views/meta/LegalView.jsx'), { props: { doc: 'privacy' } }),
  view('mt-room-signin', SCREENS, '방: 로그인 필요 팝업 (로그인 버튼 막힘)', () => import('../views/meta/RoomSignInView.jsx')),
  view('mt-consent', SCREENS, '약관 동의 창 (지금 안 쓰는 화면, 확인 막힘)', () => import('../views/meta/ConsentView.jsx')),

  ...ACCOUNT_CARD_KEYS.map(([state, ko]) => view(
    `mt-account-card:${state}`, CARDS, `계정 카드: ${ko}`, () => import('../views/meta/AccountCardView.jsx'), { props: { state } },
  )),

  grey('mt-mock', LATER, '가짜 계정 적용 (프리셋)', MOCK_REASON),
  grey('mt-lobby', LATER, '로비 (새 계정 / 전부 열림 / 불러오는 중 / 실패 / 메뉴 / 시즌)',
    '로비는 설정 창(계정 삭제·로그아웃)을 열 수 있어 테스트 페이지에 넣지 않았습니다. 가짜 계정과 함께 v2에서 안전하게 막은 뒤 넣습니다.'),
  grey('mt-mission-toast', LATER, '미션 완료 토스트', `미션 진행도를 꾸며 넣어야 뜹니다. ${MOCK_REASON}`),
  grey('mt-settings', LATER, '설정 창 (가짜 로그아웃·닉네임·계정삭제)',
    '설정 창의 계정 삭제·로그아웃은 실제 계정에 닿는 인증 동작이라 v1 테스트 페이지에는 넣지 않습니다. 약관·개인정보 글은 위 버튼으로 봅니다.'),
  grey('r-shelf', LATER, '방 선반: 빈 / 스N까지 / 전부', `선반은 계정 기록대로 채워집니다. ${MOCK_REASON}`, 'room-outfits'),
  grey('r-tryon', LATER, '옷장 전체 옷 입어보기', '가지고 있지 않은 옷을 입어 보려면 보유 덮어쓰기가 필요합니다(v2).', 'room-outfits'),
  grey('r-save-failed', LATER, '옷장: 착용 저장 실패 문구', '저장 실패를 일부러 일으키는 가짜 클라이언트 스위치가 필요합니다(v2).', 'room-outfits'),
]
