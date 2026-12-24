export const QUEST_DEFINITIONS = Object.freeze([
  {
    id: 'stage1-talk-book',
    stageId: 'stage1',
    title: '말문을 책으로 배운다',
    startDialogueId: 'quest.stage1-talk-book.start',
    objective: '교실 반대편에서 말빨기술책을 찾아 학생에게 돌려주자.',
    item: {
      id: 'talk-book',
      name: '말빨기술책',
      description: '표지부터 말이 많은 붉은색 기술책.',
      visualKind: 'red-book',
    },
    // 교실에 누워 있는 반장은 둘이다. stage1-student-south-01은 비상 출석부 담당이라
    // 나머지 반장(스튜디오 배치)이 말빨기술책을 준다 — 반장 둘 다 퀘스트를 갖게 한다.
    giver: { placementId: 'user-classPresidentStudent-msl7serx-1', name: '말이 막힌 학생' },
    itemTarget: {
      placementId: 'stage1-desk-mid-02',
      type: 'classroomDesk',
      // The book sits near the desk's reachable front edge. This is in desk
      // local space so Studio placement yaw and scale keep it on the tabletop.
      surface: { localPosition: [0.54, 0.89, 0.24] },
    },
    completion: { kind: 'return', placementId: 'user-classPresidentStudent-msl7serx-1', name: '말이 막힌 학생' },
    completionDialogueId: 'quest.stage1-talk-book.completion',
    rewardGold: 2,
  },
  {
    id: 'stage1-attendance',
    stageId: 'stage1',
    title: '반장의 마지막 출석 확인',
    startDialogueId: 'quest.stage1-attendance.start',
    objective: '교실 북서쪽 책상에서 비상 출석부를 찾아 반장에게 돌려주자.',
    item: {
      id: 'emergency-attendance',
      name: '비상 출석부',
      description: '몇몇 이름에 급한 동그라미가 쳐진 출석부.',
      visualKind: 'attendance-sheet',
    },
    giver: { placementId: 'stage1-student-south-01', name: '반장' },
    itemTarget: { placementId: 'stage1-desk-nw-01', type: 'classroomDesk' },
    completion: { kind: 'return', placementId: 'stage1-student-south-01', name: '반장' },
    completionDialogueId: 'quest.stage1-attendance.completion',
    rewardGold: 2,
  },
  {
    id: 'stage2-bandage',
    stageId: 'stage2',
    title: '304번 사물함의 압박붕대',
    startDialogueId: 'quest.stage2-bandage.start',
    objective: '복도 사물함에서 압박붕대를 찾아 다친 학생에게 돌려주자.',
    item: {
      id: 'pressure-bandage',
      name: '압박붕대',
      description: "'체육대회용'이라고 적힌 하얀 붕대 롤.",
      visualKind: 'bandage',
    },
    giver: { placementId: 'stage2-student-east-north', name: '다친 학생' },
    itemTarget: { type: 'corridorLockerBank', fallbackTypes: ['corridorJanitorCart'] },
    completion: { kind: 'return', placementId: 'stage2-student-east-north', name: '다친 학생' },
    completionDialogueId: 'quest.stage2-bandage.completion',
    rewardGold: 2,
  },
  {
    id: 'stage2-broadcast-key',
    stageId: 'stage2',
    title: '분실물 게시판 뒤의 마스터키',
    startDialogueId: 'quest.stage2-broadcast-key.start',
    objective: '복도 남쪽 분실물 게시판에서 방송실 마스터키를 찾자.',
    item: {
      id: 'broadcast-master-key',
      name: '방송실 마스터키',
      description: "'방송실·절대 분실 금지'라고 적힌 은색 열쇠.",
      visualKind: 'key',
    },
    giver: { placementId: 'stage2-student-west-mid', name: '방송부 학생' },
    itemTarget: { type: 'corridorLostFoundBoard', fallbackTypes: ['corridorJanitorCart'] },
    completion: { kind: 'return', placementId: 'stage2-student-west-mid', name: '방송부 학생' },
    completionDialogueId: 'quest.stage2-broadcast-key.completion',
    rewardGold: 2,
  },
  {
    id: 'stage3-whistle',
    stageId: 'stage3',
    title: '주장의 호루라기',
    startDialogueId: 'quest.stage3-whistle.start',
    objective: '북동쪽에 흩어진 농구공 사이에서 주장의 호루라기를 찾자.',
    item: {
      id: 'captains-whistle',
      name: '주장의 호루라기',
      description: '빨간 끈이 달린 작은 호루라기.',
      visualKind: 'whistle',
    },
    giver: { placementId: 'stage3-student-captain-west', name: '농구부 주장' },
    itemTarget: { placementId: 'stage3-balls-ne-scattered', type: 'basketballCluster' },
    completion: { kind: 'return', placementId: 'stage3-student-captain-west', name: '농구부 주장' },
    completionDialogueId: 'quest.stage3-whistle.completion',
    rewardGold: 2,
  },
  {
    id: 'stage3-scoreboard-fuse',
    stageId: 'stage3',
    title: '꺼진 비상 전광판',
    startDialogueId: 'quest.stage3-scoreboard-fuse.start',
    objective: '공 보관 카트에서 예비 퓨즈를 찾아 북쪽 전광판에 설치하자.',
    item: {
      id: 'scoreboard-spare-fuse',
      name: '전광판 예비 퓨즈',
      description: "'점수판용'이라고 굵게 적힌 노란 퓨즈.",
      visualKind: 'fuse',
    },
    giver: { placementId: 'stage3-student-facilities-east', name: '체육부 시설 담당 학생' },
    itemTarget: { placementId: 'stage3-ball-cart-nw', type: 'basketballBallCart' },
    completion: { kind: 'install', placementId: 'stage3-scoreboard-north-wall', name: '북쪽 전광판' },
    completionDialogueId: 'quest.stage3-scoreboard-fuse.completion',
    rewardGold: 2,
  },
  {
    id: 'stage4-allergy-list',
    stageId: 'stage4',
    title: '급식 알레르기 확인',
    startDialogueId: 'quest.stage4-allergy-list.start',
    objective: '동쪽 조리대에서 급식 알레르기 명단을 찾아 당번 학생에게 돌려주자.',
    item: {
      id: 'allergy-list',
      name: '급식 알레르기 명단',
      description: '얼룩졌지만 이름은 읽을 수 있는 코팅 명단.',
      visualKind: 'list',
    },
    giver: { placementId: 'stage4-student-serving-south', name: '급식 당번 학생' },
    itemTarget: {
      placementId: 'stage4-preptable-east-side-counter',
      type: 'kitchenPrepTable',
      fallbackTypes: ['kitchenPrepTable'],
    },
    completion: { kind: 'return', placementId: 'stage4-student-serving-south', name: '급식 당번 학생' },
    completionDialogueId: 'quest.stage4-allergy-list.completion',
    rewardGold: 2,
  },
  {
    id: 'stage4-gas-valve',
    stageId: 'stage4',
    title: '멈추지 않는 가스 밸브',
    startDialogueId: 'quest.stage4-gas-valve.start',
    objective: '싱크대 근처에서 밸브 손잡이를 찾아 북쪽 가스레인지에 설치하자.',
    item: {
      id: 'gas-valve-handle',
      name: '가스 밸브 손잡이',
      description: '기름투성이인 십자 모양의 빨간 금속 손잡이.',
      visualKind: 'valve',
    },
    giver: { placementId: 'stage4-student-kitchen-northeast', name: '조리부 학생' },
    itemTarget: { placementId: 'stage4-sink-north-east', type: 'kitchenSinkCounter', fallbackTypes: ['kitchenClutter'] },
    completion: { kind: 'install', placementId: 'stage4-cookline-north-center', name: '북쪽 가스레인지' },
    completionDialogueId: 'quest.stage4-gas-valve.completion',
    rewardGold: 2,
  },
  // Stage 5 「교무실 최종 돌파」 퀘스트 2개 (spec56 B §10-3). 보상은 골드뿐 — 호출 기믹은 계속된다.
  {
    id: 'stage5-late-slip',
    stageId: 'stage5',
    title: '사라진 지각 확인서',
    startDialogueId: 'quest.stage5-late-slip.start',
    objective: '북동쪽 복사기에서 지각 확인서를 찾아 불려 온 학생에게 돌려주자.',
    item: {
      id: 'late-slip',
      name: '지각 확인서',
      description: '교감 도장만 빼고 다 찍혀 있는 분홍 쪽지.',
      visualKind: 'list',
    },
    giver: { placementId: 'stage5-student-called-southwest', name: '교무실에 불려 온 학생' },
    itemTarget: { placementId: 'stage5-copier-north-east', type: 'staffroomCopier', fallbackTypes: ['staffroomClutter'] },
    completion: { kind: 'return', placementId: 'stage5-student-called-southwest', name: '불려 온 학생' },
    completionDialogueId: 'quest.stage5-late-slip.completion',
    rewardGold: 2,
  },
  {
    id: 'stage5-pa-key',
    stageId: 'stage5',
    title: '끝나지 않는 교내 방송',
    startDialogueId: 'quest.stage5-pa-key.start',
    objective: '교감 책상에서 방송 차단 열쇠를 찾아 서쪽 사물함 옆 방송 단자함에 꽂자.',
    item: {
      id: 'pa-cutoff-key',
      name: '방송 차단 열쇠',
      description: '"교감 전용"이라고 적힌 노란 꼬리표가 달린 열쇠.',
      visualKind: 'valve',
    },
    giver: { placementId: 'stage5-student-broadcast-east', name: '방송부 학생' },
    itemTarget: { placementId: 'stage5-vice-desk-north', type: 'staffroomViceDesk' },
    completion: { kind: 'install', placementId: 'stage5-lockers-west-3', name: '방송 단자함' },
    completionDialogueId: 'quest.stage5-pa-key.completion',
    rewardGold: 2,
  },
  // Stage 6 「운동장 최후의 조회」 퀘스트 2개(2026-11-13). 운동장 solid는 축구 골대 2개뿐이라 물건은 골대 뒤에 둔다.
  // 북쪽 골대(z −11)는 조회대·교장 쪽(위험), 남쪽 골대(z +11)는 정문 쪽(탈출 동선) — 두 퀘스트가 맵 양끝을 한 번씩 훑게 한다.
  // 보상은 다른 스테이지와 같은 골드 2. 게임 기믹(훈화·정문)은 바꾸지 않는다.
  {
    id: 'stage6-relay-baton',
    stageId: 'stage6',
    title: '마지막 주자의 바통',
    startDialogueId: 'quest.stage6-relay-baton.start',
    objective: '북쪽 골대 뒤에서 계주 바통을 찾아 마지막 주자에게 돌려주자.',
    item: {
      id: 'relay-baton',
      name: '계주 바통',
      description: '노란 테이프를 감은 계주 바통. 손때가 반질반질하다.',
      visualKind: 'fuse',
    },
    giver: { placementId: 'stage6-student-relay-east', name: '마지막 주자' },
    itemTarget: { placementId: 'exp_s6_goal_north', type: 'expansionObstacle' },
    completion: { kind: 'return', placementId: 'stage6-student-relay-east', name: '마지막 주자' },
    completionDialogueId: 'quest.stage6-relay-baton.completion',
    rewardGold: 2,
  },
  {
    id: 'stage6-assembly-roll',
    stageId: 'stage6',
    title: '조회 명렬표',
    startDialogueId: 'quest.stage6-assembly-roll.start',
    objective: '남쪽 골대 뒤에서 조회 명렬표를 찾아 반장에게 돌려주자.',
    item: {
      id: 'assembly-roll',
      name: '조회 명렬표',
      description: '"전교생 운동장 집합"이라고 적힌 명렬표. 빈칸이 너무 많다.',
      visualKind: 'list',
    },
    giver: { placementId: 'stage6-student-roll-west', name: '반장' },
    itemTarget: { placementId: 'exp_s6_goal_south', type: 'expansionObstacle' },
    completion: { kind: 'return', placementId: 'stage6-student-roll-west', name: '반장' },
    completionDialogueId: 'quest.stage6-assembly-roll.completion',
    rewardGold: 2,
  },
  // Stage 7 「학교 앞 마을」 퀘스트 2개(2026-12-01, 기획 Planner/stage7_village_plan_20261129.md §6). 보상은 다른 스테이지와 같은 골드 2.
  // 의뢰 학생 2명은 시작점 (0, 0) 좌우 상가 골목에 눕는다(stageObjectPlacements EXPANSION_STAGE_STUDENTS.stage7).
  // ① 셔터 열쇠: 문방구 앞 북쪽 뽑기 기계(−8.2, −6). 기계는 플레이어 이동 한계 |x| ≤ 7.36 밖에 반쯤 걸쳐 있어서
  //    기본 '콜라이더 바깥(맵 바깥쪽)' 자리는 못 줍는다 — 그래서 기계 안쪽 면 1u 앞 (−7.2, −6)에 놓는다(surface).
  //    편의점 알바 기습 앵커(−6.8, −5)와 1.1u: 열쇠 줍기가 기습 자리와 겹치는 긴장.
  // ② 버스표: 큰길(도로 B, z +3~+7) 건너 놀이터 미끄럼틀(−6, 11) 바깥 (≈ −6.6, 12.6). 버스 박자를 보고 도로를 건너게 한다.
  {
    id: 'stage7-shutter-key',
    stageId: 'stage7',
    title: '문방구 셔터 열쇠',
    startDialogueId: 'quest.stage7-shutter-key.start',
    objective: '문방구 앞 뽑기 기계 옆에서 셔터 열쇠를 찾아 문방구 집 아이에게 돌려주자.',
    item: {
      id: 'shutter-key',
      name: '문방구 셔터 열쇠',
      description: '고무줄로 묶인 녹슨 열쇠. 뽑기 캡슐 하나가 열쇠고리로 달려 있다.',
      visualKind: 'key',
    },
    giver: { placementId: 'stage7-student-stationery-west', name: '문방구 집 아이' },
    itemTarget: {
      placementId: 'exp_s7_gacha_north',
      type: 'expansionObstacle',
      surface: { localPosition: [1, 0.12, 0] },
    },
    completion: { kind: 'return', placementId: 'stage7-student-stationery-west', name: '문방구 집 아이' },
    completionDialogueId: 'quest.stage7-shutter-key.completion',
    rewardGold: 2,
  },
  {
    id: 'stage7-bus-pass',
    stageId: 'stage7',
    title: '놓친 학원 버스표',
    startDialogueId: 'quest.stage7-bus-pass.start',
    objective: '큰길 건너 놀이터 미끄럼틀 옆에서 학원 버스표를 찾아 학원 가던 학생에게 돌려주자.',
    item: {
      id: 'academy-bus-pass',
      name: '학원 버스표',
      description: '"학원 셔틀 · 월~금"이라고 찍힌 노란 카드. 구멍이 세 개 뚫려 있다.',
      visualKind: 'list',
    },
    giver: { placementId: 'stage7-student-academy-east', name: '학원 가던 학생' },
    itemTarget: { placementId: 'exp_s7_playground_slide', type: 'expansionObstacle' },
    completion: { kind: 'return', placementId: 'stage7-student-academy-east', name: '학원 가던 학생' },
    completionDialogueId: 'quest.stage7-bus-pass.completion',
    rewardGold: 2,
  },
  // Stage 8 「JY상점가」 퀘스트 2개(2026-12-06, 기획 Planner/stage8_market_street_plan_20261205.md §10 — id·제목·물건 자리는 기획 그대로).
  // 보상은 다른 스테이지와 같은 골드 2. 의뢰 학생 2명은 시계탑 광장(stageObjectPlacements EXPANSION_STAGE_STUDENTS.stage8).
  // 네 자리(의뢰인 2·물건 2) 모두 보스 '셔터 내리기' 줄이 생기지 않는 곳이다 — 셔터 후보 줄은 구역 ②·④(z −14~−4, +4~+14) 안에만
  //   생긴다(lib/marketShutter.js). 그래서 광장(|z| < 4)과 남문 구역(z > 14)에만 둔다.
  // 물건 자리에 기준 소품이 없어서(약국 매대는 경계 밖 건물, 남문 보도는 빈 땅) 같은 보도의 가게 앞 진열대를 기준으로 surface 좌표를 쓴다.
  //   '?' 표시는 진열대가 아니라 물건 바로 위에 뜬다(noticeAtItem — 이 필드가 없는 스1~7 표시는 그대로).
  // ① 할머니 약봉지: 서쪽 보도 JY약국 매대 앞 (−7.0, 0) — 진열대 w2(−7.1, −2.8) 기준. 이동 한계 x −7.36 안, 약국 상호작용 원(반경 1.6) 안.
  // ② 잃어버린 장바구니: 남문 가까운 동쪽 (3.4, 15.6) — 진열대 e4(4.66, 16.4) 기준. 탈출구(0, 14.5)와 3.57u, 진열대 e4 상자와 0.96u.
  //   2026-12-09 배치 A2(Planner/stage8_market_layout_replan_20261206.md §4-3): 옛 자리 (6.2, 15.0)는 남문 앞 닭꼬치 노점 지붕 뒤라 안 보여 옮겼다.
  //   진열대 w2·e4도 옮겨서 기준 좌표(localPosition)를 같이 바꿨다(약봉지 자리는 그대로).
  {
    id: 'stage8-prescription',
    stageId: 'stage8',
    title: '할머니 약봉지',
    startDialogueId: 'quest.stage8-prescription.start',
    objective: '광장 서쪽 JY약국 매대에서 할머니 약봉지를 받아 심부름 온 아이에게 가져다주자.',
    item: {
      id: 'grandma-prescription',
      name: '할머니 약봉지',
      description: '"하루 세 번 · 식후 30분"이라고 적힌 하얀 약봉지. 사탕 하나가 덤으로 들어 있다.',
      visualKind: 'attendance-sheet',
    },
    giver: { placementId: 'stage8-student-errand-east', name: '심부름 온 아이' },
    itemTarget: {
      placementId: 'exp_s8_rack_w2',
      type: 'expansionObstacle',
      surface: { localPosition: [0.04, 0.12, 2.8] }, // 2026-12-10: rack collider centre moved 0.06 to the aisle; same world spot
      noticeAtItem: true,
    },
    completion: { kind: 'return', placementId: 'stage8-student-errand-east', name: '심부름 온 아이' },
    completionDialogueId: 'quest.stage8-prescription.completion',
    rewardGold: 2,
  },
  {
    id: 'stage8-lost-basket',
    stageId: 'stage8',
    title: '잃어버린 장바구니',
    startDialogueId: 'quest.stage8-lost-basket.start',
    objective: '남문 가까운 동쪽 보도에서 장바구니를 찾아 광장의 아이에게 돌려주자.',
    item: {
      id: 'market-basket',
      name: '엄마 장바구니',
      description: '대파가 삐죽 튀어나온 빨간 꽃무늬 장바구니. 붕어빵 봉투도 들어 있다.',
      visualKind: 'red-book',
    },
    giver: { placementId: 'stage8-student-basket-west', name: '장 보러 온 아이' },
    itemTarget: {
      placementId: 'exp_s8_rack_e4',
      type: 'expansionObstacle',
      surface: { localPosition: [-1.2, 0.12, -0.8] }, // 2026-12-10: rack collider centre moved 0.06 to the aisle; same world spot
      noticeAtItem: true,
    },
    completion: { kind: 'return', placementId: 'stage8-student-basket-west', name: '장 보러 온 아이' },
    completionDialogueId: 'quest.stage8-lost-basket.completion',
    rewardGold: 2,
  },
])

const QUESTS_BY_ID = new Map(QUEST_DEFINITIONS.map((quest) => [quest.id, quest]))

export function getQuestDefinition(questId) {
  return QUESTS_BY_ID.get(questId) ?? null
}

export function getStageQuestDefinitions(stageId) {
  return QUEST_DEFINITIONS.filter((quest) => quest.stageId === stageId)
}

export function createStageQuestProgress(stageId) {
  return Object.fromEntries(getStageQuestDefinitions(stageId).map(({ id }) => [id, {
    status: 'undiscovered',
    itemHeld: false,
  }]))
}
