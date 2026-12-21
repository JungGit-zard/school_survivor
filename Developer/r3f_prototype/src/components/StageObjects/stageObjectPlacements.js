import { UNCONSCIOUS_STUDENT_PLAYER_SCALE } from '../../lib/characterVisualScale.js'
import { getStageBounds } from '../../lib/stageConfig.js'
import { EXPANSION_STAGES, expansionObstacleRotationY } from '../../lib/expansionContent.js'
import { getStagePropOverride } from '../../lib/stagePropPlacements.js'
import { getClassicCartPlacements } from '../../lib/classicCartStalls.js'
import { fitBasketballCourt } from '../../lib/basketballCourt.js'

// Rule: stage1(교실, mapHalfX=10 / mapHalfZ=14.4) = 칠판(-Z)을 보는 줄 맞춘 책걸상(2026-12-22, 실제 한국 교실 기준).
//  1) 줄: classroomSeat는 x = ±2.35(안쪽 두 줄), ±8.4(창가·복도 쪽 바깥 두 줄) / z = ±2.35, ±5.25 에만 둔다. 안쪽 줄은 4벌씩, 바깥 줄은 3벌씩이다.
//     바깥 줄을 안쪽으로 당기거나 벌수를 늘리면 슬테라가 책상 사이에 끼여 뚫고 나가는 일이 는다(x=±6.6에서 11%, ±8.4에서 4.6%).
//     줄 안의 책걸상은 이 한 종류뿐이다. 살짝 틀어진 것(|회전| ≤ 0.1)과 넘어진 것(variant 'toppled')도 같은 자리에 있다.
//  2) 시작점: 모든 콜라이더는 (0, 0)에서 2.4 이상 떨어진다.
//  3) 가운데(|x| < 6 이고 |z| < 12): solid는 책걸상 8벌까지, 다른 solid는 없다.
//  4) 통로: 모든 solid 두 개 사이 틈은 가로나 세로로 1.6 이상이다. 벽과의 틈은 0.272 이하(막힘)이거나 0.847 이상(가장 넓은 일반 좀비 0.747이 지나간다).
//  5) 옛 책상·의자(classroomDesk / classroomChair)는 줄 밖 — 교실 뒷벽에 붙은 자리(z ≥ 12, 뒤로 돌아 들어갈 틈 없음), 칠판 옆(z ≤ -12), 바깥쪽(|x| ≥ 6)의 빈자리 — 에만 둔다.
//  6) 교탁은 칠판 앞 가운데(|z| ≥ 12). 쓰러진 학생은 콜라이더가 없고 통로에 누워 있다.
//  7) 막는 상자(getStageObjectSightObstacles)는 모두 합쳐 30개까지. 공격 안전 계산은 32개(EXPANSION_SAFETY_LIMITS.obstacles)를 넘으면
//     그 스테이지의 확장 적·보스 공격을 아예 내지 않는다.
//  감시: stageObjectPlacements.test.js 「Stage 1 classroom rows」.
// Rule: stage4(급식실/주방, mapHalfX=9.36 / mapHalfZ=16)는 프랍 X를 새 가로 경계에 맞게 재배치하고,
// |z| <= 15.5 안에 있어야 한다. 벽면 프랍의 rotation Y 기준 — 북 0 / 남 Math.PI /
// 서 +Math.PI/2 / 동 -Math.PI/2.
// 중앙에는 사용자 정본인 압력 가마솥 1기만 정확히 [0, 0, 0]에 들어간다.
// 대형 가구와 중앙 가마솥은 콜라이더가 붙으므로 관통이 없고, 나머지 타입은 중앙 진입 금지.
// kitchenClutter만 콜라이더 없이 통과 가능(BLOCKING_STAGE_OBJECT_TYPES에서 타입 제외).

// Stage 3 농구 코트 배율과 골대 자리: 바닥 선(indoorFloorArt gym())과 같은 식에서 나온다.
const STAGE3_COURT = fitBasketballCourt(getStageBounds('stage3'))
const STAGE3_COURT_UNIT = Number(STAGE3_COURT.unit.toFixed(4))
const STAGE3_BASKET_Z = Number(STAGE3_COURT.basketZ.toFixed(3))

export const STAGE_OBJECT_PLACEMENTS = {
  stage1: [
    // 교실 뒤·앞 구석으로 밀린 옛 책상과 의자. 첫 책상(stage1-desk-ne-01)이 비상 출석부 퀘스트가 가리키는 「교실 북서쪽 책상」이다.
    { id: 'stage1-chair-nw-01', type: 'classroomChair', position: [-4.25, 0, -12.3], rotation: [0, -0.92, 0], scale: 0.736, props: { variant: 'tilted' } },
    { id: 'stage1-desk-ne-01', type: 'classroomDesk', position: [-6.1, 0, -8.6], rotation: [0, 0.08, 0], scale: 0.784, props: { variant: 'abandoned' } },
    { id: 'stage1-chair-ne-01', type: 'classroomChair', position: [6.8, 0, -11], rotation: [0, 1.28, 0], scale: 0.704, props: { variant: 'overturned' } },
    { id: 'stage1-desk-sw-01', type: 'classroomDesk', position: [-5.12, 0, 13.41], rotation: [0, 1.35, 0], scale: 0.816, props: { variant: 'overturned' } },
    { id: 'stage1-student-sw-02', type: 'unconsciousStudent', position: [-7.104, 0, 9.732], rotation: [0, 2.16, 0], scale: 0.3673, props: { variant: 'sideRightFlipped' } },
    { id: 'stage1-student-south-01', type: 'classPresidentStudent', position: [-5.796, 0, -0.031], rotation: [0, 1.42, 0], scale: 0.3673, props: { variant: 'sideLeftFlipped' } },
    { id: 'stage1-desk-se-01', type: 'classroomDesk', position: [6.85, 0, 13.31], rotation: [0, -1.18, 0], scale: 0.8, props: { variant: 'abandoned' } },
    { id: 'stage1-student-se-02', type: 'unconsciousStudent', position: [7.582, 0, 10.126], rotation: [0, -2.28, 0], scale: 0.3673, props: { variant: 'faceUpFlipped' } },
    { id: 'stage1-desk-west-02', type: 'classroomDesk', position: [-8.25, 0, 13.48], rotation: [0, 2.55, 0], scale: 0.768, props: { variant: 'tilted' } },
    { id: 'stage1-chair-west-02', type: 'classroomChair', position: [0.9, 0, 13.78], rotation: [0, -2.8, 0], scale: 0.688, props: { variant: 'abandoned' } },
    { id: 'stage1-student-nw-01', type: 'unconsciousStudent', position: [-4.5, 0, -3.3], rotation: [0, 0.52, 0], scale: 0.3673, props: { variant: 'sideLeftFlipped' } },
    { id: 'stage1-desk-east-02', type: 'classroomDesk', position: [3.8, 0, 13.42], rotation: [0, -2.35, 0], scale: 0.752, props: { variant: 'abandoned' } },
    { id: 'stage1-student-east-01', type: 'unconsciousStudent', position: [7.3, 0, 0.05], rotation: [0, 1.94, 0], scale: 0.3673, props: { variant: 'sideRightFlipped' } },
    { id: 'stage1-student-ne-01', type: 'unconsciousStudent', position: [4.4, 0, -8.6], rotation: [0, -0.48, 0], scale: 0.3673, props: { variant: 'faceUpFlipped' } },
    { id: 'stage1-student-mid-02', type: 'unconsciousStudent', position: [2.6, 0, -12.2], rotation: [0, -0.52, 0], scale: 0.3673, props: { variant: 'faceUp' } },
    { id: 'stage1-desk-mid-02', type: 'classroomDesk', position: [6.9, 0, -8.2], rotation: [0, 3.09, 0], scale: 0.83, props: { variant: 'abandoned' } },
    { id: 'stage1-chair-mid-02', type: 'classroomChair', position: [-6.8, 0, 8.15], rotation: [0, 0.12, 0], scale: 0.676, props: { variant: 'tilted' } },
    { id: 'stage1-student-mid-03', type: 'unconsciousStudent', position: [-3.9, 0, -9.6], rotation: [0, 2.62, 0], scale: 0.3673, props: { variant: 'sideLeftFlipped' } },
    { id: 'stage1-desk-mid-03', type: 'classroomDesk', position: [-2.04, 0, 13.4], rotation: [0, -0.84, 0], scale: 0.79, props: { variant: 'tilted' } },
    { id: 'stage1-student-mid-07', type: 'unconsciousStudent', position: [-4.4, 0, 3.7], rotation: [0, 1.32, 0], scale: 0.3673, props: { variant: 'sideLeftFlipped' } },
    { id: 'user-classPresidentStudent-msl7serx-1', type: 'classPresidentStudent', position: [-4.54, 0, -6.587], rotation: [0, 0, 0], scale: 0.3673, props: { variant: 'faceUp' } },
    // 칠판 앞 교탁과 줄 맞춘 책걸상(책상+의자 한 벌 = 콜라이더 한 상자 1.1 × 1.2).
    { id: 'stage1-podium', type: 'teacherPodium', position: [0, 0, -12.55], rotation: [0, 0, 0], scale: 1 },
    { id: 'stage1-seat-w-1', type: 'classroomSeat', position: [-2.35, 0, -5.25], rotation: [0, 0.04, 0], scale: 1, props: { variant: 'notebook' } },
    { id: 'stage1-seat-w-2', type: 'classroomSeat', position: [-2.35, 0, -2.35], rotation: [0, 0, 0], scale: 1, props: { variant: 'books' } },
    { id: 'stage1-seat-w-3', type: 'classroomSeat', position: [-2.35, 0, 2.35], rotation: [0, -0.05, 0], scale: 1, props: { variant: 'notebook' } },
    { id: 'stage1-seat-w-4', type: 'classroomSeat', position: [-2.35, 0, 5.25], rotation: [0, 0.1, 0], scale: 1, props: { variant: 'bag' } },
    { id: 'stage1-seat-e-1', type: 'classroomSeat', position: [2.35, 0, -5.25], rotation: [0, 0, 0], scale: 1, props: { variant: 'toppled' } },
    { id: 'stage1-seat-e-2', type: 'classroomSeat', position: [2.35, 0, -2.35], rotation: [0, -0.03, 0], scale: 1, props: { variant: 'bag' } },
    { id: 'stage1-seat-e-3', type: 'classroomSeat', position: [2.35, 0, 2.35], rotation: [0, 0, 0], scale: 1, props: { variant: 'notebook' } },
    { id: 'stage1-seat-e-4', type: 'classroomSeat', position: [2.35, 0, 5.25], rotation: [0, -0.04, 0], scale: 1, props: { variant: 'books' } },
    { id: 'stage1-seat-ww-1', type: 'classroomSeat', position: [-8.4, 0, -5.25], rotation: [0, 0, 0], scale: 1, props: { variant: 'tidy' } },
    { id: 'stage1-seat-ww-2', type: 'classroomSeat', position: [-8.4, 0, -2.35], rotation: [0, 0.05, 0], scale: 1, props: { variant: 'bag' } },
    { id: 'stage1-seat-ww-3', type: 'classroomSeat', position: [-8.4, 0, 2.35], rotation: [0, 0, 0], scale: 1, props: { variant: 'toppled' } },
    { id: 'stage1-seat-ee-2', type: 'classroomSeat', position: [8.4, 0, -2.35], rotation: [0, 0, 0], scale: 1, props: { variant: 'tidy' } },
    { id: 'stage1-seat-ee-3', type: 'classroomSeat', position: [8.4, 0, 2.35], rotation: [0, 0.04, 0], scale: 1, props: { variant: 'notebook' } },
    { id: 'stage1-seat-ee-4', type: 'classroomSeat', position: [8.4, 0, 5.25], rotation: [0, 0, 0], scale: 1, props: { variant: 'bag' } },
  ],
  stage2: [
    {
      "id": "stage2-locker-bank-left-north-copy-1",
      "type": "corridorLockerBank",
      "position": [-1.539, 0, -14.226],
      "rotation": [0, -0.1391, 0],
      "scale": 1.1,
      "blocking": true
    },
    {
      "id": "stage2-locker-bank-left-north-copy-2",
      "type": "corridorLockerBank",
      "position": [5.139, 0, -1.163],
      "rotation": [0, -0.0101, 0],
      "scale": 1.1,
      "blocking": true
    },
    {
      "id": "stage2-locker-bank-left-north-copy-3",
      "type": "corridorLockerBank",
      "position": [4.933, 0, 10.563],
      "rotation": [0, 0.1418, 0],
      "scale": 1.1,
      "blocking": true
    },
    {
      "id": "stage2-janitor-cart-right-mid-copy-1",
      "type": "corridorJanitorCart",
      "position": [0.104, 0, 15.191],
      "rotation": [0, -1.4914, 0],
      "scale": 0.902,
      "blocking": true
    },
    {
      "id": "stage2-janitor-cart-right-mid-copy-2",
      "type": "corridorJanitorCart",
      "position": [5.19, 0, -5.792],
      "rotation": [0, -1.2703, 0],
      "scale": 0.902,
      "blocking": true
    },
    {
      "id": "stage2-lost-found-board-left-south-copy-1",
      "type": "corridorLostFoundBoard",
      "position": [5.036, 0, 5.626],
      "rotation": [0, 0.733, 0],
      "scale": 1.1,
      "blocking": true
    },
    {
      "id": "stage2-lost-found-board-left-south-copy-2",
      "type": "corridorLostFoundBoard",
      "position": [-3.183, 0, -11.552],
      "rotation": [0, 0.8004, 0],
      "scale": 1.1,
      "blocking": true
    },
    {
      "id": "stage2-lost-found-board-left-south-copy-3",
      "type": "corridorLostFoundBoard",
      "position": [-5.033, 0, 0.071],
      "rotation": [0, 0.7486, 0],
      "scale": 1.1,
      "blocking": true
    },
    {
      "id": "stage2-desk-left-top-copy-1",
      "type": "classroomDesk",
      "position": [-2.361, 0, 6.037],
      "rotation": [0, 1.1784, 0],
      "scale": 0.8448,
      "blocking": true
    },
    {
      "id": "stage2-desk-right-bottom-copy-1",
      "type": "classroomDesk",
      "position": [-4.416, 0, -6.1],
      "rotation": [0, -1.3915, 0],
      "scale": 0.88,
      "blocking": true
    },
    {
      "id": "stage2-student-east-north-copy-1",
      "type": "unconsciousStudent",
      "position": [3.135, 0, -11.14],
      "rotation": [0, 0.4107, 0],
      "scale": 0.404,
      "blocking": false,
      "props": {
        "variant": "faceUpFlipped"
      }
    },
    {
      "id": "stage2-student-west-mid-copy-1",
      "type": "unconsciousStudent",
      "position": [-3.081, 0, 8.917],
      "rotation": [0, -0.4588, 0],
      "scale": 0.404,
      "blocking": false,
      "props": {
        "variant": "sideLeft"
      }
    },
    {
      "id": "stage2-student-south-copy-1",
      "type": "unconsciousStudent",
      "position": [-4.827, 0, 11.591],
      "rotation": [0, 1.5193, 0],
      "scale": 0.404,
      "blocking": false,
      "props": {
        "variant": "sideRightFlipped"
      }
    }
  ],
  stage3: [
    {
      // 골대 원점 = 바스켓 중심. FIBA 자리(엔드라인에서 1.575 m)와 코트 배율을 그대로 쓴다(lib/basketballCourt.js).
      id: 'stage3-hoop-north-normal',
      type: 'basketballHoop',
      position: [0, 0, -STAGE3_BASKET_Z],
      rotation: [0, 0, 0],
      scale: STAGE3_COURT_UNIT,
    },
    {
      id: 'stage3-hoop-south-playful',
      type: 'basketballHoop',
      position: [0, 0, STAGE3_BASKET_Z],
      rotation: [0, Math.PI, 0],
      scale: STAGE3_COURT_UNIT,
      props: { playful: true },
    },
    {
      id: 'stage3-ball-cart-nw',
      type: 'basketballBallCart',
      position: [-5.5, 0, -13.4], // 엔드라인 밖
      rotation: [0, 0.48, 0],
      scale: 1.05,
    },
    {
      id: 'stage3-balls-ne-scattered',
      type: 'basketballCluster',
      // 2026-10-28: x 5.0 → 3.55. 예전 위치는 공 2·3이 플레이어 이동 클램프선(x=5.5)을
      // 걸쳐서, 자판기(x 6.25) 앞 북동 구석에서 클램프(서쪽 밀기)와 Rapier 밀어내기
      // (동쪽 밀기)가 맞붙어 플레이어가 끼었다. 이제 공 무리 maxX ≈ 4.63 → 클램프선까지
      // 0.87 units(≈0.22블록) 통로로, 좀비 최소 직경 0.747+0.1도 통과하는 개방 통로다.
      position: [3.55, 0, -13.0],
      rotation: [0, -0.28, 0],
      scale: 1.15,
      props: { count: 6 },
      blocking: false,
    },
    {
      id: 'stage3-bench-west-long',
      type: 'gymBench',
      position: [0.4, 0, 16.9], // 남쪽 골대 뒤 선수 벤치(코트 밖, 로사리가 닿는 자리)
      rotation: [0, 0, 0],
      scale: 1.0,
    },
    {
      id: 'stage3-bench-east-knocked',
      type: 'gymBench',
      position: [4.3, 0, 14.2], // 엔드라인 밖
      rotation: [0, 0.18, 0],
      scale: 1.0,
      props: { knockedOver: true },
    },
    {
      id: 'stage3-cones-mid-left-zigzag',
      type: 'gymTrainingCones',
      // 2026-10-28: x -5.0 → -5.3. 콘 2·3과 플레이어 클램프선(x=-5.5) 사이 0.52~0.56
      // 틈이 플레이어 전용 띠였다. 0.3 서쪽으로 붙여 틈 <0.272(밀폐)로 닫는다.
      position: [-5.3, 0, 6.8],
      rotation: [0, -0.58, 0],
      scale: 1.1,
      blocking: false,
    },
    {
      id: 'stage3-mats-east-stack',
      type: 'gymMats',
      position: [-5.2, 0, 16.4], // 남서 비품 자리(코트 밖)
      rotation: [0, 0.12, 0],
      scale: 1.12,
    },
    {
      id: 'stage3-scoreboard-north-wall',
      type: 'gymScoreboard',
      position: [-4.0, 0, -16.4],
      rotation: [0, 0.08, 0],
      scale: 1.0,
    },
    {
      id: 'stage3-banner-south-wall',
      type: 'gymBanner',
      // 2026-10-28: z 17.6 → 18.0. 배너와 플레이어 클램프선(z=18.4) 사이 0.63 틈이
      // 플레이어 전용 띠였다. 남벽 쪽으로 0.4 붙여 틈 ≈0.23(밀폐), 벽까지는 ≈1.03(개방).
      position: [4.7, 0, 18.0],
      rotation: [0, Math.PI + 0.08, 0],
      scale: 1.05,
      blocking: false,
    },
    {
      id: 'stage3-exit-door-east-wall',
      type: 'gymExitDoor',
      // 안쪽으로 당김(개방): 동벽 +X 틈 0.590 → 0.890. 문 뒤에 플레이어만 숨는
      // 무적포켓이었다. 벽 밀착(밀폐)은 불가 — stage3 시야 장애물은 벽에서 0.4 이상
      // 안쪽이어야 하고(0.4는 포켓 구간 안), 그래서 개방만이 유일한 해다.
      // 조사 접촉면은 문 기준 상대 위치라 조사 트리거는 영향받지 않는다.
      position: [6.5, 0, -8.7],
      rotation: [0, -Math.PI / 2, 0],
      scale: 1.0,
    },
    {
      id: 'stage3-equipment-spill-sw',
      type: 'gymEquipmentSpill',
      position: [-4.9, 0, 12.9],
      rotation: [0, 0.34, 0],
      scale: 1.08,
      blocking: false,
    },
    {
      id: 'stage3-student-captain-west',
      type: 'unconsciousStudent',
      position: [-5.25, 0, 0.2],
      rotation: [0, Math.PI / 2, 0],
      scale: UNCONSCIOUS_STUDENT_PLAYER_SCALE,
      props: { variant: 'sideRight' },
    },
    {
      id: 'stage3-student-facilities-east',
      type: 'unconsciousStudent',
      position: [5.25, 0, 7.3],
      rotation: [0, -Math.PI / 2, 0],
      scale: UNCONSCIOUS_STUDENT_PLAYER_SCALE,
      props: { variant: 'sideLeft' },
    },
  ],
  // stage4: 급식실/주방(mapHalfX 9.36 · mapHalfZ 16). 원화 st4_concept.png 매핑.
  // 프랍은 전부 시각 전용(blocking: false) — 충돌체가 없으므로 중앙 전투 공간은 완전히 비운다.
  stage4: [
    // ── 북벽: 쿡라인 + 후드(최대 랜드마크), 북서 냉장고 열, 북동 싱크대 ──
    {
      id: 'stage4-cookline-north-center',
      type: 'kitchenCookLine',
      // 북벽에서 한 타일 이상 떨어진 시각 안전 여백.
      position: [-0.39, 0, -13.75],
      rotation: [0, 0, 0],
      scale: 1.16,
    },
    {
      id: 'stage4-refrigerator-north-west-closed',
      type: 'kitchenRefrigerator',
      // 북·서벽에서 한 타일 이상 떨어진 시각 안전 여백.
      position: [-7.35, 0, -13.72],
      rotation: [0, 0.12, 0],
      scale: 1.08,
      props: { open: false },
    },
    {
      id: 'stage4-refrigerator-north-west-open',
      type: 'kitchenRefrigerator',
      // 북벽에서 한 타일 이상 떨어진 시각 안전 여백.
      position: [-5.85, 0, -13.72],
      rotation: [0, -0.18, 0],
      scale: 1.05,
      props: { open: true },
    },
    {
      id: 'stage4-crates-north-west-corner',
      type: 'kitchenCrateStack',
      // 서벽에서 한 타일 이상 떨어진 시각 안전 여백.
      position: [-7.12, 0, -11.45],
      rotation: [0, 0.36, 0],
      scale: 1.02,
      props: { count: 3 },
    },
    {
      id: 'stage4-clutter-north-cookline-spill',
      type: 'kitchenClutter',
      position: [2.15, 0, -13.42],
      rotation: [0, -0.24, 0],
      scale: 1.0,
      props: { variant: 'pots' },
      blocking: false,
    },
    {
      id: 'stage4-sink-north-east',
      type: 'kitchenSinkCounter',
      position: [4.45, 0, -13.72],
      rotation: [0, 0.08, 0],
      scale: 1.12,
    },
    {
      id: 'stage4-crates-north-east-corner',
      type: 'kitchenCrateStack',
      position: [6.45, 0, -12.25],
      rotation: [0, -0.42, 0],
      scale: 0.96,
      props: { count: 2 },
    },
    {
      id: 'stage4-trayrack-north-east-inner',
      type: 'kitchenTrayRack',
      // 개방 유지: 동쪽 선반카트와의 X 틈 0.626 → 0.876 (좀비 직경 0.747 통과).
      position: [5.3, 0, -9.2],
      rotation: [0, -0.62, 0],
      scale: 1.06,
    },
    // ── 동벽: 배식 랙 · 선반 · 사이드 카운터 · 쓰레기통 라인 ──
    {
      id: 'stage4-shelfcart-east-north',
      type: 'kitchenShelfCart',
      position: [7.08, 0, -10.15],
      rotation: [0, -Math.PI / 2 + 0.16, 0],
      scale: 1.04,
    },
    {
      id: 'stage4-shelfcart-east-upper',
      type: 'kitchenShelfCart',
      position: [7.08, 0, -7.0],
      rotation: [0, -Math.PI / 2 - 0.12, 0],
      scale: 1.0,
    },
    {
      id: 'stage4-preptable-east-side-counter',
      type: 'kitchenPrepTable',
      position: [6.96, 0, -3.9],
      rotation: [0, -Math.PI / 2 + 0.1, 0],
      scale: 1.06,
      props: { variant: 'side' },
    },
    {
      id: 'stage4-trash-east-wheelie',
      type: 'kitchenTrashBins',
      // 동벽에서 한 타일 이상 떨어진 시각 안전 여백.
      position: [7.04, 0, -0.72],
      rotation: [0, -Math.PI / 2 - 0.22, 0],
      scale: 1.02,
      props: { variant: 'wheelie' },
    },
    {
      id: 'stage4-trayrack-east-mid',
      type: 'kitchenTrayRack',
      position: [7.02, 0, 2.52],
      rotation: [0, -Math.PI / 2 + 0.24, 0],
      scale: 1.08,
    },
    {
      id: 'stage4-crates-east-mid',
      type: 'kitchenCrateStack',
      // 동벽에서 한 타일 이상 떨어진 시각 안전 여백.
      position: [7.06, 0, 5.62],
      rotation: [0, -0.28, 0],
      scale: 1.05,
      props: { count: 4 },
    },
    {
      id: 'stage4-clutter-east-trays',
      type: 'kitchenClutter',
      position: [6.86, 0, 8.52],
      rotation: [0, -0.52, 0],
      scale: 0.98,
      props: { variant: 'trays' },
      blocking: false,
    },
    {
      id: 'stage4-preptable-east-south-counter',
      type: 'kitchenPrepTable',
      // 개방 유지: 남동 배식랙과의 Z 틈 0.812 → 0.862.
      position: [6.94, 0, 11.2],
      rotation: [0, -Math.PI / 2 - 0.14, 0],
      scale: 1.04,
      props: { variant: 'side' },
    },
    // ── 서벽: 선반 카트 · 냄비 더미 · 쓰레기통 · 서측 싱크대 ──
    {
      id: 'stage4-shelfcart-west-north',
      type: 'kitchenShelfCart',
      position: [-7.08, 0, -8.58],
      rotation: [0, Math.PI / 2 - 0.18, 0],
      scale: 1.06,
    },
    {
      id: 'stage4-clutter-west-pots',
      type: 'kitchenClutter',
      position: [-6.92, 0, -5.45],
      rotation: [0, 0.44, 0],
      scale: 1.0,
      props: { variant: 'pots' },
      blocking: false,
    },
    {
      id: 'stage4-trash-west-wheelie',
      type: 'kitchenTrashBins',
      // 서벽에서 한 타일 이상 떨어진 시각 안전 여백.
      position: [-7.05, 0, -3.08],
      rotation: [0, Math.PI / 2 + 0.2, 0],
      scale: 1.0,
      props: { variant: 'wheelie' },
    },
    {
      id: 'stage4-sink-west-mid',
      type: 'kitchenSinkCounter',
      // 서벽에서 한 타일 이상 떨어진 시각 안전 여백.
      position: [-6.98, 0, 0.95],
      rotation: [0, Math.PI / 2 + 0.06, 0],
      scale: 1.1,
    },
    {
      id: 'stage4-trash-west-round',
      type: 'kitchenTrashBins',
      position: [-7.04, 0, 4.62],
      rotation: [0, 0.32, 0],
      scale: 0.96,
      props: { variant: 'round' },
    },
    {
      id: 'stage4-clutter-west-bags',
      type: 'kitchenClutter',
      position: [-6.92, 0, 7.18],
      rotation: [0, 0.66, 0],
      scale: 1.02,
      props: { variant: 'bags' },
      blocking: false,
    },
    {
      id: 'stage4-shelfcart-west-south',
      type: 'kitchenShelfCart',
      position: [-7.08, 0, 10.25],
      rotation: [0, Math.PI / 2 + 0.22, 0],
      scale: 1.02,
    },
    {
      id: 'stage4-crates-south-west-corner',
      type: 'kitchenCrateStack',
      // 서벽에서 한 타일 이상 떨어진 시각 안전 여백.
      position: [-7.10, 0, 12.85],
      rotation: [0, 0.5, 0],
      scale: 1.0,
      props: { count: 3 },
    },
    // ── 남벽: 배식 카운터 라인 + 적재 상자 + 잔반 정리 구역 ──
    {
      id: 'stage4-preptable-south-serving-left',
      type: 'kitchenPrepTable',
      // 남벽에서 한 타일 이상 떨어진 시각 안전 여백.
      position: [-2.02, 0, 13.72],
      rotation: [0, Math.PI + 0.08, 0],
      scale: 1.1,
      props: { variant: 'side' },
    },
    {
      id: 'stage4-preptable-south-serving-right',
      type: 'kitchenPrepTable',
      // 개방 유지: 좌측 배식대와의 X 틈 0.633 → 0.853.
      position: [1.3, 0, 13.72],
      rotation: [0, Math.PI - 0.1, 0],
      scale: 1.1,
      props: { variant: 'side' },
    },
    {
      id: 'stage4-crates-south-west-stack',
      type: 'kitchenCrateStack',
      position: [-6.45, 0, 13.78],
      rotation: [0, Math.PI - 0.34, 0],
      scale: 1.04,
      props: { count: 3 },
    },
    {
      id: 'stage4-crates-south-center-stack',
      type: 'kitchenCrateStack',
      // 안쪽으로 당김(개방): 벽 틈 0.525 → 0.905.
      // 개방 유지: 좌측 배식대와의 X 틈 0.684 → 0.854.
      position: [-4.52, 0, 13.82],
      rotation: [0, Math.PI + 0.26, 0],
      scale: 0.98,
      props: { count: 2 },
    },
    {
      id: 'stage4-clutter-south-trays',
      type: 'kitchenClutter',
      position: [3.42, 0, 13.68],
      rotation: [0, Math.PI - 0.42, 0],
      scale: 1.0,
      props: { variant: 'trays' },
      blocking: false,
    },
    {
      id: 'stage4-trash-south-round',
      type: 'kitchenTrashBins',
      position: [4.92, 0, 13.78],
      rotation: [0, Math.PI + 0.18, 0],
      scale: 0.98,
      props: { variant: 'round' },
    },
    {
      id: 'stage4-trayrack-south-east',
      type: 'kitchenTrayRack',
      position: [6.72, 0, 13.7],
      rotation: [0, Math.PI - 0.12, 0],
      scale: 1.05,
    },
    // Canonical Stage 4 center landmark: one pressure cauldron exactly at [0, 0, 0].
    // The Stage 4 player uses the safe southern start [0, 0, 7].
    {
      id: 'stage4-pressure-cauldron-center',
      type: 'pressureCauldron',
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: 1,
      blocking: true,
    },
    {
      id: 'stage4-student-serving-south',
      type: 'unconsciousStudent',
      position: [2.28, 0, 11.65],
      rotation: [0, Math.PI, 0],
      scale: UNCONSCIOUS_STUDENT_PLAYER_SCALE,
      props: { variant: 'faceUp' },
    },
    {
      id: 'stage4-student-kitchen-northeast',
      type: 'unconsciousStudent',
      position: [4.95, 0, -6.2],
      rotation: [0, -2.5, 0],
      scale: UNCONSCIOUS_STUDENT_PLAYER_SCALE,
      props: { variant: 'sideLeft' },
    },
  ],
  // stage5: 1층 교무실 + 중앙 현관(mapHalfX 9.36 · mapHalfZ 16). 스펙 Part B §3-4.
  // 책상 섬 3열(X −4.2 / 0 / +4.2, 폭 2.0)이 세로 레인 4개를, 섬 4줄(R1~R4)이 가로 통로를 만든다.
  // solid 20개(섬 12 + 교감 책상 1 + 복사기 2 + 사물함 5) + 비주얼 14개(현관 문 1 + 스피커 8 + 서류 3 + 학생 2).
  // 사물함 x는 ±8.25(footprint 끝 ±8.52, 경계 여백 0.84 ≥ 0.8). 벽면 rotation Y — 북 0 / 남 π / 서 +π/2 / 동 −π/2.
  stage5: [
    // ── 책상 섬 R1(z −8.1, long) ──
    { id: 'stage5-desk-r1-west', type: 'staffroomDeskIsland', position: [-4.2, 0, -8.1], rotation: [0, 0, 0], scale: 1, props: { variant: 'long' } },
    { id: 'stage5-desk-r1-center', type: 'staffroomDeskIsland', position: [0, 0, -8.1], rotation: [0, 0, 0], scale: 1, props: { variant: 'long' } },
    { id: 'stage5-desk-r1-east', type: 'staffroomDeskIsland', position: [4.2, 0, -8.1], rotation: [0, 0, 0], scale: 1, props: { variant: 'long' } },
    // ── 책상 섬 R2(z −3.1, short) ──
    { id: 'stage5-desk-r2-west', type: 'staffroomDeskIsland', position: [-4.2, 0, -3.1], rotation: [0, 0, 0], scale: 1, props: { variant: 'short' } },
    { id: 'stage5-desk-r2-center', type: 'staffroomDeskIsland', position: [0, 0, -3.1], rotation: [0, 0, 0], scale: 1, props: { variant: 'short' } },
    { id: 'stage5-desk-r2-east', type: 'staffroomDeskIsland', position: [4.2, 0, -3.1], rotation: [0, 0, 0], scale: 1, props: { variant: 'short' } },
    // ── 책상 섬 R3(z +3.7, long) ──
    { id: 'stage5-desk-r3-west', type: 'staffroomDeskIsland', position: [-4.2, 0, 3.7], rotation: [0, 0, 0], scale: 1, props: { variant: 'long' } },
    { id: 'stage5-desk-r3-center', type: 'staffroomDeskIsland', position: [0, 0, 3.7], rotation: [0, 0, 0], scale: 1, props: { variant: 'long' } },
    { id: 'stage5-desk-r3-east', type: 'staffroomDeskIsland', position: [4.2, 0, 3.7], rotation: [0, 0, 0], scale: 1, props: { variant: 'long' } },
    // ── 책상 섬 R4(z +9.5, long) ──
    { id: 'stage5-desk-r4-west', type: 'staffroomDeskIsland', position: [-4.2, 0, 9.5], rotation: [0, 0, 0], scale: 1, props: { variant: 'long' } },
    { id: 'stage5-desk-r4-center', type: 'staffroomDeskIsland', position: [0, 0, 9.5], rotation: [0, 0, 0], scale: 1, props: { variant: 'long' } },
    { id: 'stage5-desk-r4-east', type: 'staffroomDeskIsland', position: [4.2, 0, 9.5], rotation: [0, 0, 0], scale: 1, props: { variant: 'long' } },
    // ── 북쪽 벽 띠(z −16 ~ −12, 플레이어 진입 불가): 교감 책상 · 복사기 2 ──
    { id: 'stage5-vice-desk-north', type: 'staffroomViceDesk', position: [-5.4, 0, -13.0], rotation: [0, 0, 0], scale: 1 },
    { id: 'stage5-copier-north-center-east', type: 'staffroomCopier', position: [4.4, 0, -13.4], rotation: [0, 0, 0], scale: 1, props: { variant: 'normal' } },
    { id: 'stage5-copier-north-east', type: 'staffroomCopier', position: [6.0, 0, -13.4], rotation: [0, 0, 0], scale: 1, props: { variant: 'jammed' } },
    // ── 교사용 사물함(재사용) — 서벽 3 · 동벽 2 ──
    { id: 'stage5-lockers-west-1', type: 'corridorLockerBank', position: [-8.25, 0, 2.4], rotation: [0, Math.PI / 2, 0], scale: 1 },
    { id: 'stage5-lockers-west-2', type: 'corridorLockerBank', position: [-8.25, 0, 3.8], rotation: [0, Math.PI / 2, 0], scale: 1 },
    // 퀘스트 Q2 완료 지점 '방송 단자함'.
    { id: 'stage5-lockers-west-3', type: 'corridorLockerBank', position: [-8.25, 0, 5.2], rotation: [0, Math.PI / 2, 0], scale: 1 },
    { id: 'stage5-lockers-east-1', type: 'corridorLockerBank', position: [8.25, 0, 12.0], rotation: [0, -Math.PI / 2, 0], scale: 1 },
    { id: 'stage5-lockers-east-2', type: 'corridorLockerBank', position: [8.25, 0, 13.4], rotation: [0, -Math.PI / 2, 0], scale: 1 },
    // ── 비주얼 전용(콜라이더·시야 차단 없음) ──
    // 중앙 현관 유리 이중문. 탈출구가 열리면 문짝이 바깥(−Z)으로 열린다(비주얼만).
    { id: 'stage5-entrance-door-north', type: 'staffroomEntranceDoor', position: [0, 0, -15.75], rotation: [0, 0, 0], scale: 1, blocking: false },
    // 교내 방송 스피커 — 레인 L1~L4의 북·남 끝. 장착 높이 y 2.4는 컴포넌트가 정한다(남쪽은 낮은 남벽 앞 기둥형).
    { id: 'stage5-speaker-n-l1', type: 'staffroomSpeaker', position: [-7.0, 0, -15.85], rotation: [0, 0, 0], scale: 1, blocking: false, props: { lane: 'L1' } },
    { id: 'stage5-speaker-n-l2', type: 'staffroomSpeaker', position: [-2.1, 0, -15.85], rotation: [0, 0, 0], scale: 1, blocking: false, props: { lane: 'L2' } },
    { id: 'stage5-speaker-n-l3', type: 'staffroomSpeaker', position: [2.1, 0, -15.85], rotation: [0, 0, 0], scale: 1, blocking: false, props: { lane: 'L3' } },
    { id: 'stage5-speaker-n-l4', type: 'staffroomSpeaker', position: [7.0, 0, -15.85], rotation: [0, 0, 0], scale: 1, blocking: false, props: { lane: 'L4' } },
    { id: 'stage5-speaker-s-l1', type: 'staffroomSpeaker', position: [-7.0, 0, 15.85], rotation: [0, Math.PI, 0], scale: 1, blocking: false, props: { lane: 'L1', mount: 'stand' } },
    { id: 'stage5-speaker-s-l2', type: 'staffroomSpeaker', position: [-2.1, 0, 15.85], rotation: [0, Math.PI, 0], scale: 1, blocking: false, props: { lane: 'L2', mount: 'stand' } },
    { id: 'stage5-speaker-s-l3', type: 'staffroomSpeaker', position: [2.1, 0, 15.85], rotation: [0, Math.PI, 0], scale: 1, blocking: false, props: { lane: 'L3', mount: 'stand' } },
    { id: 'stage5-speaker-s-l4', type: 'staffroomSpeaker', position: [7.0, 0, 15.85], rotation: [0, Math.PI, 0], scale: 1, blocking: false, props: { lane: 'L4', mount: 'stand' } },
    // 바닥 서류·바인더(통과 가능 — BLOCKING 집합에 넣지 않는다).
    { id: 'stage5-papers-x2-l3', type: 'staffroomClutter', position: [2.1, 0, 6.6], rotation: [0, 0.35, 0], scale: 1, blocking: false, props: { variant: 'papers' } },
    { id: 'stage5-papers-plaza-west', type: 'staffroomClutter', position: [-6.0, 0, 0.8], rotation: [0, -0.5, 0], scale: 1, blocking: false, props: { variant: 'papers' } },
    { id: 'stage5-papers-plaza-east', type: 'staffroomClutter', position: [6.2, 0, -0.8], rotation: [0, 0.8, 0], scale: 1, blocking: false, props: { variant: 'binders' } },
    // ── 학생 NPC(퀘스트 의뢰인) ──
    {
      id: 'stage5-student-called-southwest',
      type: 'unconsciousStudent',
      position: [-6.2, 0, 13.0],
      rotation: [0, 0, 0],
      scale: UNCONSCIOUS_STUDENT_PLAYER_SCALE,
      props: { variant: 'sideRight' },
    },
    {
      id: 'stage5-student-broadcast-east',
      type: 'unconsciousStudent',
      position: [6.4, 0, 0.9],
      rotation: [0, 0, 0],
      scale: UNCONSCIOUS_STUDENT_PLAYER_SCALE,
      props: { variant: 'sideLeft' },
    },
  ],
}

const STAGE4_LEGACY_CENTER_PREP_TABLE_IDS = new Set([
  'stage4-preptable-center-north',
  'stage4-preptable-center-mid-west',
  'stage4-preptable-center-mid-east',
  'stage4-preptable-center-south',
])

export const STAGE4_PRESSURE_CAULDRON_PLACEMENT = Object.freeze({
  id: 'stage4-pressure-cauldron-center',
  type: 'pressureCauldron',
  position: Object.freeze([0, 0, 0]),
  rotation: Object.freeze([0, 0, 0]),
  scale: 1,
  blocking: true,
})

function withStage4PressureCauldron(placements) {
  return [
    ...placements.filter(({ id }) => (
      id !== STAGE4_PRESSURE_CAULDRON_PLACEMENT.id
      && !STAGE4_LEGACY_CENTER_PREP_TABLE_IDS.has(id)
    )),
    STAGE4_PRESSURE_CAULDRON_PLACEMENT,
  ]
}

const STAGE4_LEGACY_FULL_WIDTH_HALF_X = 14.4

function withStage4CurrentWidthOverrideCoordinates(placements) {
  const { halfX } = getStageBounds('stage4')
  if (!placements.some(({ position: [x] }) => Math.abs(x) > halfX)) return placements
  const legacyToCurrentXScale = halfX / STAGE4_LEGACY_FULL_WIDTH_HALF_X
  return placements.map((placement) => ({
    ...placement,
    position: [placement.position[0] * legacyToCurrentXScale, placement.position[1], placement.position[2]],
  }))
}

const FLIPPED_UNCONSCIOUS_STUDENT_VARIANTS = {
  faceUp: 'faceUpFlipped',
  sideLeft: 'sideLeftFlipped',
  sideRight: 'sideRightFlipped',
}

export const STAGE1_VISIBLE_PROP_PADDING = 3

export function isStage1VisiblePropPlacement({ position: [x, , z] }) {
  const { halfX, halfZ } = getStageBounds('stage1')
  return Math.abs(x) <= halfX + STAGE1_VISIBLE_PROP_PADDING
    && Math.abs(z) <= halfZ + STAGE1_VISIBLE_PROP_PADDING
}

function shouldFlipUnconsciousStudent(id) {
  let hash = 0

  for (let index = 0; index < id.length; index += 1) {
    hash += id.charCodeAt(index) * (index + 1)
  }

  return hash % 2 === 0
}

function withMixedUnconsciousStudentFacing(item) {
  if (!['unconsciousStudent', 'classPresidentStudent'].includes(item.type) || !shouldFlipUnconsciousStudent(item.id)) {
    return item
  }

  const variant = item.props?.variant ?? 'faceUp'
  const flippedVariant = FLIPPED_UNCONSCIOUS_STUDENT_VARIANTS[variant]

  if (!flippedVariant) {
    return item
  }

  return {
    ...item,
    props: {
      ...item.props,
      variant: flippedVariant,
    },
  }
}

function withDedicatedClassPresidentModel(item) {
  if (item.id !== 'stage1-student-south-01' || item.type !== 'unconsciousStudent') {
    return item
  }

  return {
    ...item,
    type: 'classPresidentStudent',
    props: Object.fromEntries(
      Object.entries(item.props ?? {}).filter(([key]) => key !== 'uniformColor'),
    ),
  }
}

function enlargeScale(scale = 1) {
  return Array.isArray(scale)
    ? scale.map((value) => value * 1.1)
    : scale * 1.1
}

function seededUnit(key) {
  let hash = 2166136261
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  hash ^= hash >>> 16
  hash = Math.imul(hash, 0x85ebca6b)
  hash ^= hash >>> 13
  hash = Math.imul(hash, 0xc2b2ae35)
  hash ^= hash >>> 16
  return (hash >>> 0) / 4294967296
}

const STAGE2_SCATTERED_PROP_COUNTS = {
  corridorLockerBank: 3,
  corridorJanitorCart: 2,
  corridorLostFoundBoard: 3,
}

function getInstanceCount(stageId, item) {
  if (stageId !== 'stage2') return 5
  if (item.type === 'classroomDesk' || item.type === 'unconsciousStudent') return 1
  return STAGE2_SCATTERED_PROP_COUNTS[item.type] ?? 5
}

function getDistributedPosition(stageId, key, stage2Index = 0) {
  const { halfX, halfZ } = getStageBounds(stageId)
  const xUnit = seededUnit(`${key}:x`)
  const zUnit = seededUnit(`${key}:z`)
  const side = Math.floor(seededUnit(`${key}:side`) * 4)

  if (stageId === 'stage2') {
    // 사용자 지시(2026-07-12): 테두리 배치 절대 금지 — 스테이지 전역에 시드 랜덤 균등 산포.
    const columns = 4
    const cell = (stage2Index * 13 + 5) % 36
    const column = cell % columns
    const row = Math.floor(cell / columns)
    const x = -3.6 + column * 2.4 + (xUnit - 0.5) * 0.62
    const z = -12.4 + row * 3.1 + (zUnit - 0.5) * 1.1
    return [x, 0, z]
  }

  if (side < 2) {
    const x = (side === 0 ? -1 : 1) * (6.1 + xUnit * (halfX - 6.8))
    const z = -halfZ + 0.8 + zUnit * (halfZ * 2 - 1.6)
    return [x, 0, z]
  }

  const x = -halfX + 0.8 + xUnit * (halfX * 2 - 1.6)
  const z = (side === 2 ? -1 : 1) * (12 + zUnit * (halfZ - 12.6))
  return [x, 0, z]
}

function getStage2Rotation(item, id) {
  if (item.type === 'corridorLockerBank') {
    // Locker doors are on local +Z; the gameplay camera sits on +Z as well.
    // Keep their fronts visible, with only a deliberate slight natural tilt.
    return [0, (seededUnit(`${id}:rotation`) - 0.5) * 0.32, 0]
  }

  if (item.type === 'corridorLostFoundBoard') {
    // 게시판의 안내면은 local +Z다. 카메라(+Z)를 향해 45°로 기울여
    // 옆면이 아니라 게시물과 코르크 전면을 읽을 수 있게 한다.
    return [0, Math.PI / 4 + (seededUnit(`${id}:rotation`) - 0.5) * 0.24, 0]
  }

  return [0, (item.rotation?.[1] ?? 0) + (seededUnit(`${id}:rotation`) - 0.5) * 0.8, 0]
}

// 기본(오버라이드 미적용) 배치 파이프라인. 그래픽 스튜디오 에디터가 pristine 시드로 쓴다.
export function computeDefaultStageObjectPlacements(stageId = 'stage1') {
  const authored = STAGE_OBJECT_PLACEMENTS[stageId] ?? []
  // Stage defaults are now the canonical Graphics Studio placements baked into the release.
  // Do not regenerate/scatter stage2 here: that path re-created the old corridor look in signed-out AABs.
  return authored.map(withMixedUnconsciousStudentFacing)
}

// Stage 6 운동장 퀘스트 의뢰 학생 2명(2026-11-13). 쓰러진 학생은 BLOCKING_STAGE_OBJECT_TYPES 밖이라 콜라이더·시야
// 장애물·스폰 장애물이 되지 않는다(골대 2개만 solid 그대로). 위치(월드 유닛, 1블록 = 4u):
// 2026-11-18 경기장 축소(17 × 28u)로 옮김(옛 위치 (8.0, −3.0) · (−7.6, −1.5)):
//   계주 선수 (5.6, −3.15) = (1.4, −0.7875블록): 동쪽 트랙 위. 트랙 계주 지점(±5.5, −4.2/0/+4.2, 둘째 바퀴 −2.1/2.1/6.3)과 1u 이상 떨어진다.
//   반장     (−5.3, −1.05) = (−1.325, −0.2625블록): 서쪽 스탠드 앞(×0.7). 매점 자판기(−7.0, 4.2)와 5.5u 떨어진다.
// 둘 다 플레이어 이동 범위(|x| ≤ 6.5, −10 ≤ z ≤ 13.2) 안이고 정문 앵커(0, 10.5)·보스 앵커(0, −11)와 겹치지 않는다.
const EXPANSION_STAGE_STUDENTS = Object.freeze({
  stage6: Object.freeze([
    Object.freeze({ id: 'stage6-student-relay-east', type: 'unconsciousStudent', position: [5.6, 0, -3.15], rotation: [0, 0, 0], scale: UNCONSCIOUS_STUDENT_PLAYER_SCALE, props: { variant: 'sideLeft' } }),
    Object.freeze({ id: 'stage6-student-roll-west', type: 'unconsciousStudent', position: [-5.3, 0, -1.05], rotation: [0, 0, 0], scale: UNCONSCIOUS_STUDENT_PLAYER_SCALE, props: { variant: 'sideRight' } }),
  ]),
  // Stage 7 학교 앞 마을 퀘스트 의뢰 학생 2명(2026-12-01). 시작점 (0, 0) 양옆 상가 골목(z −9~+3), 첫 화면 안.
  //   문방구 집 아이 (−4.8, −0.6) = (−1.2, −0.15블록): 가로수 화단(−3.5, −3)과 2.7u, 기습 앵커(−6.8, −5)와 4.8u.
  //   학원 가던 학생 (5.0, −1.2) = (1.25, −0.3블록): 가로수 화단(3.5, −3)과 2.3u, 기습 앵커(6.8, −5)와 4.2u.
  // 둘 다 이동 범위(|x| ≤ 7.36, −12 ≤ z ≤ 15.2) 안, 도로 A(z −13~−9)·도로 B(z +3~+7) 밖이라 버스 길에 눕지 않는다.
  stage7: Object.freeze([
    Object.freeze({ id: 'stage7-student-stationery-west', type: 'unconsciousStudent', position: [-4.8, 0, -0.6], rotation: [0, 0, 0], scale: UNCONSCIOUS_STUDENT_PLAYER_SCALE, props: { variant: 'sideRight' } }),
    Object.freeze({ id: 'stage7-student-academy-east', type: 'unconsciousStudent', position: [5.0, 0, -1.2], rotation: [0, 0, 0], scale: UNCONSCIOUS_STUDENT_PLAYER_SCALE, props: { variant: 'sideLeft' } }),
  ]),
  // Stage 8 새싹 상점가 퀘스트 의뢰 학생 2명(2026-12-06). 둘 다 시계탑 광장(구역 ③ z −4~+4) 보도 — 보스 셔터 줄(구역 ②·④에만 생김) 밖.
  //   심부름 온 아이 (5.2, −2.6) = (1.3, −0.65블록): 동쪽 보도. 노점 ea3 상자(x 1.85~3.35, z −6.85~−4.45)와 2.8u, 문방구 매대(7.36, 0)와 3.4u,
  //     떨이 손님 문(7.8, −2.5)과 2.6u. 물건(약국 매대 앞 (−7.0, 0))은 광장 건너 서쪽 — 약국 자리를 가르친다.
  //   장 보러 온 아이 (−4.5, 2.6) = (−1.125, 0.65블록): 기획 §10 그대로. 노점 wb1 상자(x −3.35~−1.85, z 4.15~6.55)와 1.9u, 마네킹 앵커(−6.8, 4.5)와 3.0u.
  // 둘 다 이동 범위(|x| ≤ 7.36, −14 ≤ z ≤ 17.2) 안, 시계탑 상자(±0.9)·보스 앵커(0, 3)와 떨어져 있다.
  stage8: Object.freeze([
    Object.freeze({ id: 'stage8-student-errand-east', type: 'unconsciousStudent', position: [5.2, 0, -2.6], rotation: [0, 0, 0], scale: UNCONSCIOUS_STUDENT_PLAYER_SCALE, props: { variant: 'sideLeft' } }),
    Object.freeze({ id: 'stage8-student-basket-west', type: 'unconsciousStudent', position: [-4.5, 0, 2.6], rotation: [0, 0, 0], scale: UNCONSCIOUS_STUDENT_PLAYER_SCALE, props: { variant: 'sideRight' } }),
  ]),
})

// 게임 런타임이 소비하는 배치. 사용자 오버라이드가 있으면 그것을 정본으로,
// 없으면 기본 파이프라인(computeDefaultStageObjectPlacements)을 반환한다.
// 오버라이드 항목에도 학생 방향 다양화(withMixedUnconsciousStudentFacing)는 유지한다.
export function getStageObjectPlacements(stageId = 'stage1') {
  const expansion=EXPANSION_STAGES[stageId]
  if(expansion) {
  // S8 주인 있는 노점(layout.marketStalls hasVendor, 2026-12-05 단계 B): layout.obstacles 사각형 그대로지만 breakable — 부서지면 빠진다
  // (로사리 콜라이더는 components/MarketBreakableStalls.jsx가 직접 가진다). marketStalls가 없는 스테이지(스1~7)는 배치가 예전과 같다.
  // 2026-12-09 스8 배치 A2: yawDeg가 있는 장애물은 회전 상자 — rotation.y = (180 − yawDeg)°(expansionObstacleRotationY). 없으면 [0, 0, 0] 그대로.
  //   콜라이더(stageObjectColliders.js)가 이 회전을 로사리 Rapier·좀비 이동·스폰·사선에 그대로 넘긴다.
  const vendorStallIds=new Set((expansion.layout.marketStalls??[]).filter(s=>s.hasVendor).map(s=>s.obstacleId))
  return [
    ...expansion.layout.obstacles.map(o=>({id:o.id,type:'expansionObstacle',position:[o.xUnits,0,o.zUnits],rotation:[0,expansionObstacleRotationY(o),0],scale:1,blocking:true,...(vendorStallIds.has(o.id)?{breakable:true}:{}),props:{halfX:o.halfXUnits,halfZ:o.halfZUnits}})),
    // 부서지는 장애물(S7 붕어빵 노점): 같은 사각형 장애물이지만 breakable — 로사리 콜라이더는 노점 컴포넌트가 직접 가진다(stageObjectColliders.js).
    ...(expansion.layout.breakables ?? []).map(o=>({id:o.id,type:'expansionObstacle',position:[o.xUnits,0,o.zUnits],rotation:[0,0,0],scale:1,blocking:true,breakable:true,props:{halfX:o.halfXUnits,halfZ:o.halfZUnits}})),
    ...(EXPANSION_STAGE_STUDENTS[stageId] ?? []).map(withMixedUnconsciousStudentFacing),
    // 붕어빵 리어카(breakable, 스6 — lib/classicCartStalls.js, 로사리 콜라이더는 ClassicCartStall.jsx). 리어카가 없는 스테이지는 빈 배열.
    ...getClassicCartPlacements(stageId),
  ]
  }
  const override = getStagePropOverride(stageId)
  const placements = override
    ? (stageId === 'stage4' ? withStage4CurrentWidthOverrideCoordinates(override) : override)
    : computeDefaultStageObjectPlacements(stageId)
  const canonicalPlacements = stageId === 'stage4'
    ? withStage4PressureCauldron(placements)
    : placements
  const visiblePlacements = stageId === 'stage1'
    ? canonicalPlacements.filter(isStage1VisiblePropPlacement)
    : canonicalPlacements
  return [
    ...visiblePlacements
      .map(withDedicatedClassPresidentModel)
      .map(withMixedUnconsciousStudentFacing),
    // 붕어빵 리어카(breakable, 스3 체육관 — lib/classicCartStalls.js, 로사리 콜라이더는 ClassicCartStall.jsx). 그래픽 스튜디오 오버라이드
    // 위에도 붙는다(스튜디오 편집 대상이 아니다 — computeDefaultStageObjectPlacements 씨앗에는 없다). 리어카가 없는 스테이지는 빈 배열.
    ...getClassicCartPlacements(stageId),
  ]
}
