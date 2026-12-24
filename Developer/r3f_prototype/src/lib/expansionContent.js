// Source-authored expansion gameplay data. Not Studio tuning, not Planner runtime import.
const DATA = {
  "stages": [
    {
      "id": "stage6",
      "order": 6,
      "nameKo": "운동장 최후의 조회",
      "descriptionKo": "끝나지 않는 훈화 고리를 넘어, 열린 정문으로 탈출하세요.",
      "themeKey": "schoolyard",
      "palette": "모래색·적토·하늘색",
      "spectacle": "조회대·국기 게양대·학교 건물 정면, 적토 트랙, 운동회 만국기, 정문 기둥",
      "lesson": "개방지 줄 대형 회피 → 고리 선 위만 피하기 → 정문 전력 질주",
      "enemyIds": [
        "E19",
        "E20",
        "E21"
      ],
      "bossId": "B05",
      "durationSec": 240,
      "bossSec": 150,
      "portalSec": 210,
      "matildaWarningSec": 205,
      "matildaSec": 210,
      "e04IntroSec": 8,
      // 2026-11-18 Terry "운동장 맵 30% 축소"(선형 ×0.7): 24 × 40u(6 × 10블록) → 17 × 28u(4.25 × 7블록).
      //   경기장 크기의 단일 정본 — getStageBounds·플레이어 이동 한계·카메라·스폰·공격 안전 판정·비주얼 전부 여기서 읽는다.
      //   좌표 규칙: 필드 안 물건(골대·트랙 계주 지점)은 ×0.7, 경기장 끝에 붙은 물건(조회대 쪽 보스·훈화 원점, 정문 쪽 포탈)은
      //   끝에서 떨어진 거리를 그대로 둔다(보스 끝−3u, 훈화 끝−1u, 포탈 끝−3.5u — 플레이어 이동 한계와의 관계가 예전과 같다).
      "mapHalfXUnits": 8.5,
      "mapHalfXBlocks": 2.125,
      "mapHalfZUnits": 14,
      "mapHalfZBlocks": 3.5,
      "unlockClearsKey": "stage5Clears",
      "unlockClearsRequired": 1,
      "clearRecordKey": "stage6Clears",
      "bestRecordKey": "stage6BestSurvivalSec",
      "nextStageId": "stage7",
      // 판 위(게임 캔버스 안)에서 도는 클리어 컷 장면(2026-12-21). 컷 장면 표(components/storyCutScenes.js)가 이 목록대로 마운트하고,
      // 진입 예열(lib/runtimePrewarm.js when.storyCuts)이 그 컷의 재질·글자 텍스처를 스테이지 진입 때 준비한다.
      // 'stage6Rescue' = 탈출 뒤 노란 머리 학생 구출 컷(lib/stage6StoryScene.js STAGE6_STORY_FLAG_ID).
      "storyCuts": ["stage6Rescue"],
      "spawnClock": "gameplayElapsedSec",
      // Terry 12-01 "6스테이지에 슬테라 안나와 나오게 만들어": 운동장도 슬테라(니쿠오 바이크)가 지나간다(lib/slteraEvent.js가 이 필드를 읽는다).
      "slteraPass": true,
      // 2026-11-19 balanceqa 안 A8(17 × 28u 축소 보정, Terry 크기 유지): 같은 좀비가 좁은 판에 몰려 약한 봇 사망이 옛 판보다 +57/+68%p.
      //   스폰 화면 밖 수정만 넣으면 최대 +8%p 더 나빠졌고, 수정 + A8은 300시드에서 약한 봇 +35.7/+45.3%p · 강한 봇 +1/+1%p —
      //   줄 수·속도·동시 상한·크기 안 중 가장 좋았다. 마릿수·HP·시간표는 그대로다.
      //   ① contactDamageMultiplier: 풀 좀비 접촉 이벤트(몸 접촉·근접 공격, 소스 index ≥ 0) 피해 × 0.6. 보스 B05·마틸다·훈화 고리·
      //      E104 공·폭발(index −1)·탄은 그대로.
      //   ② earlyRowStagger: 90초 전 일반 행(보스 제외, 2마리 이상)은 몸을 한꺼번에 내지 않고 spreadSec 동안 고르게(i/n × 2초) 낸다.
      "contactDamageMultiplier": 0.6,
      "earlyRowStagger": {
        "beforeSec": 90,
        "spreadSec": 2
      },
      "stageHpMultiplier": 1,
      "newEnemyHpMode": "absolute",
      "existingEnemyHpMultiplier": 2.4883199999999994,
      "milestones": [
        {
          "sec": 48,
          "gold": 6,
          "label": "운동장 진입 보너스"
        },
        {
          "sec": 144,
          "gold": 8,
          "label": "조회 버티기 보너스"
        },
        {
          "sec": 192,
          "gold": 13,
          "label": "교장 조우 보너스"
        },
        {
          "sec": 240,
          "gold": 22,
          "label": "정문 탈출 보너스"
        }
      ],
      // 2026-11-16 좀비 배치 총검토(Terry 승인, balanceqa 판정표 76건 — #3·#19·#25·#35·#43·#47·#54·#55·#65·#68·#72~#74): 운동회 총출동.
      //   스1~5에서 운동장 컨셉 종 10행을 받는다 — E87(8초, E04×2 중 1기와 맞바꿈 #43 수정)·E83(44)·E70 술래(84·216)·E80(108)·E88(124)·
      //   E72(132)·E78(168)·E55 강속구(184)·E76(200). 108·132·216초 E04 행은 지운다(216초는 판정 #74의 2 → 1에서
      //   한 걸음 더 — 술래 E70과 완전히 맞바꿔 4회 소환 총 HP 14,057(+2.05%)을 13,977(+1.47%)로 사다리 ±2% 안에 둔다). 술래 E70·강속구 E55는
      //   작성 행만 나온다(투사체 계열은 스6 순환 대상이 아니다 — 순환 코드는 손대지 않았다). 일반 적 193마리·HP 9,063, 오프닝 60초 1,261.
      // 2026-11-17 3차 둘째 묶음: E106 기마전(몸 4 — 기수 1 + 말 3, 절대 HP 30씩)은 예약 자리 192초(#76, 치프 E104 72초와 두 분 떨어짐)에 들어왔다.
      //   192초 정문 조회 줄 E19×12 중 4기 자리(30 × 4 = 120) — 일반 적 193마리·HP 9,063·사다리 +1.47%·오프닝 1,261 그대로.
      // 2026-11-16 3차(wave 3): 치프 E104 공굴리기 대장은 72초 행으로 들어왔다(절대 HP 250, 사다리·오프닝 계산 밖의 순증).
      //   앵커 = 72초: 30초 구간 HP(치프 제외) 60~90 1,329 · 90~120 1,595 · 120~150 1,785 — 예약 메모의 120초는 보스 직전 정점 구간이다.
      //   72초 → 60~90초 1,579로 여전히 90~120초보다 낮아 오르막이 유지된다. 64초 조회 줄 E19×24가 막 서 있는 때라
      //   "조회 줄을 공 길로 유인해 쓸어버리기"(설계 대응법)가 바로 성립하고, 192초 E106 예약 자리와도 두 분 떨어진다.
      // 2026-12-12 난이도 재조정(final-spec perStage.stage6, levelmini WP6): 60~150초 4,709 → 3,149(가장 작은 판에 몸이 몰려 보스 전 사망).
      //   16초 E01 5 → 8, 52초 E01 9 → 12(첫 레벨업 앞당김), 64초 bottom E19 12 → 8, 84초 E05 2 → E21 2, 110초 E02 3 → 1 + E01 4,
      //   144초 E06 1 → E02 2, 216초 E21 4 → 6 + E01 6, 228초 E07 4 → 8 + E01 6(늘린 HP는 탈출구가 열린 뒤). 밥줄 E19 30 → 22, B05 4,050 → 2,150.
      //   일반 적 216마리·HP 7,767, 30초 창 [564, 657, 773, 1135, 1241, 912, 1830, 1303](B05 소환 포함). 옛 사다리(3,710 × 1.3^n, 보스 포함)는 폐기 —
      //   일반 적 스폰 HP 스테이지별 값 + 보스 HP 엄격 증가 사다리(1,150 … 2,150 … 2,450) 두 규칙이 대신한다.
      "events": [
        {
          "sec": 5,
          "type": "E19",
          "count": 10,
          "formation": "assembly_row",
          "side": "top"
        },
        {
          "sec": 8,
          "type": "E04",
          "count": 1
        },
        {
          "sec": 8,
          "type": "E87",
          "count": 1
        },
        {
          "sec": 16,
          "type": "E01",
          "count": 8
        },
        {
          "sec": 16,
          "type": "E79",
          "count": 1
        },
        {
          "sec": 24,
          "type": "E20",
          "count": 1
        },
        {
          "sec": 36,
          "type": "E19",
          "count": 10,
          "formation": "assembly_row",
          "side": "bottom"
        },
        {
          "sec": 44,
          "type": "E21",
          "count": 2
        },
        {
          "sec": 44,
          "type": "E83",
          "count": 1
        },
        {
          "sec": 52,
          "type": "E01",
          "count": 12
        },
        {
          "sec": 52,
          "type": "E71",
          "count": 1
        },
        {
          "sec": 52,
          "type": "E04",
          "count": 1
        },
        {
          "sec": 64,
          "type": "E19",
          "count": 12,
          "formation": "assembly_row",
          "side": "top"
        },
        {
          "sec": 64,
          "type": "E19",
          "count": 8,
          "formation": "assembly_row",
          "side": "bottom"
        },
        {
          "sec": 72,
          "type": "E20",
          "count": 2
        },
        {
          "sec": 72,
          "type": "E21",
          "count": 3
        },
        {
          "sec": 72,
          "type": "E104",
          "count": 1
        },
        {
          "sec": 84,
          "type": "E21",
          "count": 2
        },
        {
          "sec": 84,
          "type": "E70",
          "count": 1
        },
        {
          "sec": 96,
          "type": "E19",
          "count": 12,
          "formation": "assembly_row",
          "side": "top"
        },
        {
          "sec": 96,
          "type": "E19",
          "count": 12,
          "formation": "assembly_row",
          "side": "bottom"
        },
        {
          "sec": 108,
          "type": "E73",
          "count": 1
        },
        {
          "sec": 108,
          "type": "E20",
          "count": 2
        },
        {
          "sec": 108,
          "type": "E80",
          "count": 1
        },
        {
          "sec": 110,
          "type": "E07",
          "count": 3
        },
        {
          "sec": 110,
          "type": "E02",
          "count": 1
        },
        {
          "sec": 110,
          "type": "E01",
          "count": 4
        },
        {
          "sec": 120,
          "type": "E05",
          "count": 1
        },
        {
          "sec": 120,
          "type": "E76",
          "count": 1
        },
        {
          "sec": 124,
          "type": "E21",
          "count": 6,
          "formation": "track_lanes"
        },
        {
          "sec": 124,
          "type": "E88",
          "count": 1
        },
        {
          "sec": 132,
          "type": "E19",
          "count": 12,
          "formation": "assembly_row",
          "side": "auto"
        },
        {
          "sec": 132,
          "type": "E72",
          "count": 1
        },
        {
          "sec": 144,
          "type": "E02",
          "count": 2
        },
        {
          "sec": 150,
          "type": "B05",
          "count": 1
        },
        {
          "sec": 150,
          "type": "E01",
          "count": 5
        },
        {
          "sec": 150,
          "type": "E105",
          "count": 2
        },
        {
          "sec": 150,
          "type": "E07",
          "count": 2
        },
        {
          "sec": 168,
          "type": "E20",
          "count": 2
        },
        {
          "sec": 168,
          "type": "E21",
          "count": 3
        },
        {
          "sec": 168,
          "type": "E07",
          "count": 1
        },
        {
          "sec": 168,
          "type": "E01",
          "count": 5
        },
        {
          "sec": 168,
          "type": "E105",
          "count": 2
        },
        {
          "sec": 168,
          "type": "E78",
          "count": 1
        },
        {
          "sec": 184,
          "type": "E06",
          "count": 1
        },
        {
          "sec": 184,
          "type": "E55",
          "count": 1
        },
        {
          "sec": 192,
          "type": "E19",
          "count": 8,
          "formation": "assembly_row",
          "side": "gate"
        },
        {
          "sec": 192,
          "type": "E106",
          "count": 4
        },
        {
          "sec": 200,
          "type": "E05",
          "count": 1
        },
        {
          "sec": 200,
          "type": "E76",
          "count": 1
        },
        {
          "sec": 216,
          "type": "E19",
          "count": 13,
          "formation": "assembly_row",
          "side": "gate"
        },
        {
          "sec": 216,
          "type": "E21",
          "count": 6
        },
        {
          "sec": 216,
          "type": "E01",
          "count": 6
        },
        {
          "sec": 216,
          "type": "E70",
          "count": 1
        },
        {
          "sec": 228,
          "type": "E07",
          "count": 8
        },
        {
          "sec": 228,
          "type": "E01",
          "count": 6
        }
      ],
      "bonusEvents": [
        {
          "sec": 90,
          "type": "E08",
          "count": 1
        },
        {
          "sec": 180,
          "type": "E08",
          "count": 1
        }
      ],
      "overtime": {
        "startSec": 240,
        "intervalSec": 30,
        "count": 30,
        "mixedTypes": [
          "E19",
          "E20",
          "E21"
        ],
        "scaleStartSec": 300,
        "scaleIntervalSec": 90,
        "scaleStep": 0.1
      },
      "scoreStageBonus": 300,
      "spawnPolicy": {
        "minDistanceUnits": 8.5,
        "minDistanceBlocks": 2.125,
        "maxDistanceUnits": 12.5,
        "maxDistanceBlocks": 3.125,
        "maxAttempts": 24,
        "unsafeAction": "skip_individual",
        "introSpecialDelayMs": 2500,
        "formation": "ring_safe_candidates",
        "bossSpawnDistanceUnits": 6,
        "bossSpawnDistanceBlocks": 1.5,
        // 2026-11-18 축소: 일반 링 스폰은 화면 사각형(+여백 1u + 몸 반경) 밖 후보를 먼저 고른다. 24번 안에 화면 밖 후보가 없으면
        // 맵 안·겹침 없는 첫 후보를 쓴다(마릿수를 버리지 않는다). 보스 앵커·고정 대형(조회 줄·트랙)은 이 규칙 밖이다.
        "offscreenMarginUnits": 1.0,
        "offscreenMarginBlocks": 0.25
      },
      "layout": {
        "layoutId": "expansion_schoolyard",
        "centralSafeHalfXUnits": 0,
        "centralSafeHalfXBlocks": 0.0,
        "clearLaneWidthUnits": 8,
        "clearLaneWidthBlocks": 2.0,
        "obstacles": [
          {
            "id": "exp_s6_goal_north",
            "xUnits": 0,
            "xBlocks": 0.0,
            "zUnits": -7.7,
            "zBlocks": -1.925,
            "halfXUnits": 1.6,
            "halfXBlocks": 0.4,
            "halfZUnits": 0.45,
            "halfZBlocks": 0.1125
          },
          {
            "id": "exp_s6_goal_south",
            "xUnits": 0,
            "xBlocks": 0.0,
            "zUnits": 7.7,
            "zBlocks": 1.925,
            "halfXUnits": 1.6,
            "halfXBlocks": 0.4,
            "halfZUnits": 0.45,
            "halfZBlocks": 0.1125
          }
        ],
        "portalMode": "anchor",
        "portalAnchorUnits": [
          0,
          0,
          10.5
        ],
        "portalAnchorBlocks": [
          0,
          0,
          2.625
        ],
        "bossAnchorUnits": [
          0,
          0,
          -11
        ],
        "bossAnchorBlocks": [
          0,
          0,
          -2.75
        ],
        "speechOriginUnits": [
          0,
          -13
        ],
        "speechOriginBlocks": [
          0,
          -3.25
        ],
        // 트랙 계주 대열(track_lanes: 124초 E21×6 · B05 '운동장 10바퀴')의 6지점 = 트랙 직선 x ±5.5(= 경기장 반폭 − 3, 비주얼 트랙
        // 반지름과 같은 식) × z −4.2/0/+4.2(예전 ±9 × −6/0/+6의 ×0.7 — x는 트랙 직선 위에 맞췄다). 6마리 넘으면 z +2.1u로 한 바퀴 더.
        "trackLanePointsUnits": [
          [-5.5, -4.2], [5.5, -4.2], [-5.5, 0], [5.5, 0], [-5.5, 4.2], [5.5, 4.2]
        ],
        "trackLanePointsBlocks": [
          [-1.375, -1.05], [1.375, -1.05], [-1.375, 0], [1.375, 0], [-1.375, 1.05], [1.375, 1.05]
        ],
        "trackLaneSecondLapZOffsetUnits": 2.1,
        "trackLaneSecondLapZOffsetBlocks": 0.525
      }
    },
    // ── Stage 7 「학교 앞 마을」(2026-11-29 Terry "스테이지7 만들기 시작해", 기획 정본 Planner/stage7_village_plan_20261129.md) ──
    // 옛 「프리즘 과학실」 초안은 lib/expansionStage7LabArchive.js로 보관(E22~E24·B06 행은 typeCode 때문에 아래 DATA에 그대로 있다).
    // id·기록 키(stage7Clears·stage7BestSurvivalSec)·order 7·기존 종 HP 배율 2.986(1.2^6)·마일스톤·점수 보너스 360은 초안 값 그대로.
    // 2026-12-01 Terry "6스테이지 완료되면 7스테이지 출현되도록": 공개(VISIBLE_STAGE_IDS). S5·S6처럼 잠긴 카드로 보이고 S6 보스 처치(stage6BossDefeats)로 열린다.
    //   기록 키는 기존 진행도 구조(stage7Clears·stage7BestSurvivalSec·stage7BossDefeats)가 이미 받으므로 저장·규칙 변경 없음. 6→7 바이크 구간은 별도 결정(STAGE6_RACER_LEG_RELEASED=false).
    // 좌표: 맵 가운데 (0, 0), −Z = 화면 위(학교 쪽), 1블록 = 4u. 구역(위→아래): ① 학교 담장 −16~−13 · ② 도로 A 스쿨존 −13~−9 ·
    //   ③ 상가 골목 −9~+3(시작점 (0, 0)) · ④ 도로 B 큰길 +3~+7 · ⑤ 마을 안쪽 +7~+16(놀이터·편의점·버스정류장·탈출구).
    {
      "id": "stage7",
      "order": 7,
      "nameKo": "학교 앞 마을",
      "descriptionKo": "노란 학원 버스를 피해 마을 끝 니쿠오의 바이크까지 달려가세요.",
      "themeKey": "village",
      "palette": "노을 주황·스쿨존 빨강·아스팔트 회색",
      "spectacle": "학교 정문과 담장, 빨간 스쿨존 도로와 신호등, 문방구·분식집 골목, 마을 큰길, 놀이터·편의점·버스정류장",
      "lesson": "버스 박자를 보고 무리를 도로로 끌어들였다가 빠지기 → 도로 B를 건너 탈출",
      "enemyIds": [
        "RDZ",
        "E107",
        "E108",
        "E109",
        "E110",
        "E111"
      ],
      "chiefId": "E112",
      "bossId": "B11",
      "durationSec": 240,
      "bossSec": 150,
      "portalSec": 210,
      "matildaWarningSec": 205,
      "matildaSec": 210,
      "e04IntroSec": 6,
      // 스테이지 4·5와 같은 18.72 × 32u(4.68 × 8블록) — 같은 카메라 줌으로 이미 두 스테이지를 돌린 크기. 카메라 줌은 그대로.
      "mapHalfXUnits": 9.36,
      "mapHalfXBlocks": 2.34,
      "mapHalfZUnits": 16,
      "mapHalfZBlocks": 4,
      "unlockClearsKey": "stage6Clears",
      "unlockClearsRequired": 1,
      "clearRecordKey": "stage7Clears",
      "bestRecordKey": "stage7BestSurvivalSec",
      "nextStageId": "stage8",
      "spawnClock": "gameplayElapsedSec",
      // 풀 좀비 접촉 피해 × 0.8(초안 0.7 → 2026-12-01 balanceqa 검증 0.8). 보스·마틸다·버스·탄은 그대로.
      "contactDamageMultiplier": 0.8,
      "earlyRowStagger": {
        "beforeSec": 90,
        "spreadSec": 2
      },
      "stageHpMultiplier": 1,
      "newEnemyHpMode": "absolute",
      "existingEnemyHpMultiplier": 2.9859839999999993,
      // 밥줄 RDZ는 스테이지 7에서 절대 HP 23(초안 36 = 스6 밥줄 E19 30 × 1.2). 속도·접촉 피해·XP는 E01 그대로(빨라지지 않는다).
      //   2026-12-01 balanceqa 측정(S7이 S6보다 쉬움 — 판이 26% 넓은데 마릿수가 같아 덜 붐빔) 뒤 levelmini: 36 → 23, 대신 마릿수를 늘렸다(아래 events).
      // 보스 소환(보충수업 출석 체크) RDZ도 같은 값. 이 표에 있는 종만 기존 종 배율 대신 이 값을 쓴다.
      "absoluteHpOverrides": {
        "RDZ": 23
      },
      "milestones": [
        {
          "sec": 48,
          "gold": 7,
          "label": "하굣길 적응 보너스"
        },
        {
          "sec": 144,
          "gold": 9,
          "label": "버스 박자 보너스"
        },
        {
          "sec": 192,
          "gold": 13,
          "label": "학원 원장 조우 보너스"
        },
        {
          "sec": 240,
          "gold": 24,
          "label": "마을 탈출 보너스"
        }
      ],
      // 30초 웨이브 W1~W8(웨이브 표준 lib/waveStandard.js stage7). 일반 적 266마리(RDZ 194)·HP 12,716(치프 E112 제외).
      // 2026-12-01 마릿수 보강(balanceqa: 판이 S6보다 26% 넓은데 마릿수가 같아 S7이 S6보다 쉬웠다 — 붐빔이 난이도를 정한다): 203 → 266마리(RDZ 147 → 194 = balanceqa 안 ×1.3과 같은 수).
      //   늘린 몸을 RDZ에만 몰면 밥줄 몫이 77~80%로 웨이브 표준(65~75%)을 넘어서, RDZ +47 · 마을 특수 E107~E111 +15
      //   (E107 +9 · E108 +3 · E109 +1 · E110 +1 · E111 +1 — 서서 기다리는 E109보다 쫓아오는 E107 위주) · E81 +1로 나눴다.
      //   창별 밥줄 몫 W1~W8 = 73.1 · 72.7 · 73.0 · 72.5 · 73.5 · 72.7 · 73.3 · 72.7%(전체 72.9%). W6에 E107(돌진)을 특수로 더했다(waveStandard).
      //   총 HP는 사다리에 묶여 있으므로 늘어난 마릿수만큼 RDZ HP를 36 → 23으로 낮췄다(사다리 ±2% 상한 — 24면 소환 4회 +2.4%로 넘는다).
      //   더 늘리고 HP를 더 낮춘 안(RDZ 204 · HP 22)은 오히려 쉬워졌다 — 빨리 죽는 몸이 경험치를 빨리 줘 150초 레벨이 오른다.
      // 사다리 목표 3,710 × 1.3^6 = 17,907: 보스 B11 4,860 + 소환 RDZ 6 × 23 × 3~4회 → 17,990(+0.46%) · 18,128(+1.23%), 둘 다 ±2% 안.
      // 30초 창 HP [869, 974, 1629, 1749, 2071, 1503, 2588, 1333] — 60~150초 오르막, 보스 창이 오프닝보다 붐빈다.
      // 'row' = 하굣길 행렬(assembly_row 재사용), 'shop_doors' = 가게 문 앞 기습 앵커(layout.ambushAnchorsUnits).
      // 버스는 이벤트가 아니라 아래 busHazard(20초부터 30초마다 A·B 번갈아)가 낸다.
      // 2026-12-12 난이도 재조정(final-spec perStage.stage7, levelmini WP6 — 첫 60초 완화): 24초 RDZ 4 → 3, 26초 E107 2 → 1, 44초 RDZ 8 → 7,
      //   48초 E107 2 → 1, 52초 RDZ 8 → 6, 56초 E81 2 → 1. 일반 적 259마리(RDZ 190)·HP 12,480, 창 HP [786, 821, 1629, 1749, 2071, 1503, 2588, 1333],
      //   RDZ 몫 W1·W2 0.750. B11 4,860 → 2,300 — 위 사다리 목표 문장은 옛 규칙(보스 HP 엄격 증가 사다리 + 일반 적 스폰 HP로 대체).
      "events": [
        { "sec": 5, "type": "RDZ", "count": 12, "formation": "assembly_row", "side": "top" },
        { "sec": 6, "type": "E04", "count": 1 },
        { "sec": 10, "type": "E72", "count": 1 },
        { "sec": 14, "type": "RDZ", "count": 3 },
        { "sec": 16, "type": "E107", "count": 2 },
        { "sec": 20, "type": "E72", "count": 1 },
        { "sec": 24, "type": "RDZ", "count": 3 },
        { "sec": 26, "type": "E107", "count": 1 },
        { "sec": 32, "type": "RDZ", "count": 8 },
        { "sec": 36, "type": "E109", "count": 1, "formation": "shop_doors" },
        { "sec": 40, "type": "E107", "count": 2 },
        { "sec": 40, "type": "E81", "count": 1 },
        { "sec": 44, "type": "RDZ", "count": 7 },
        { "sec": 48, "type": "E107", "count": 1 },
        { "sec": 52, "type": "RDZ", "count": 6 },
        { "sec": 56, "type": "E81", "count": 1 },
        { "sec": 58, "type": "E107", "count": 1 },
        { "sec": 62, "type": "E02", "count": 1 },
        { "sec": 64, "type": "RDZ", "count": 12, "formation": "assembly_row", "side": "top" },
        { "sec": 64, "type": "RDZ", "count": 12, "formation": "assembly_row", "side": "bottom" },
        { "sec": 68, "type": "E108", "count": 1 },
        { "sec": 72, "type": "E112", "count": 1 },
        { "sec": 76, "type": "E93", "count": 3 },
        { "sec": 80, "type": "E110", "count": 1 },
        { "sec": 82, "type": "E02", "count": 1 },
        { "sec": 84, "type": "E108", "count": 1 },
        { "sec": 86, "type": "RDZ", "count": 3 },
        { "sec": 88, "type": "E108", "count": 2 },
        { "sec": 92, "type": "RDZ", "count": 9 },
        { "sec": 96, "type": "E109", "count": 2, "formation": "shop_doors" },
        { "sec": 100, "type": "E79", "count": 1 },
        { "sec": 104, "type": "E85", "count": 2 },
        { "sec": 104, "type": "RDZ", "count": 9 },
        { "sec": 108, "type": "E109", "count": 1 },
        { "sec": 110, "type": "E02", "count": 3 },
        { "sec": 110, "type": "RDZ", "count": 4 },
        { "sec": 114, "type": "E79", "count": 1 },
        { "sec": 116, "type": "RDZ", "count": 7 },
        { "sec": 118, "type": "E05", "count": 1 },
        { "sec": 122, "type": "RDZ", "count": 8 },
        { "sec": 124, "type": "E111", "count": 2 },
        { "sec": 126, "type": "E107", "count": 2 },
        { "sec": 132, "type": "RDZ", "count": 9 },
        { "sec": 134, "type": "E108", "count": 2 },
        { "sec": 140, "type": "E107", "count": 2 },
        { "sec": 144, "type": "E06", "count": 1 },
        { "sec": 146, "type": "RDZ", "count": 8 },
        { "sec": 150, "type": "B11", "count": 1 },
        { "sec": 150, "type": "RDZ", "count": 8 },
        { "sec": 154, "type": "E56", "count": 1 },
        { "sec": 156, "type": "E107", "count": 1 },
        { "sec": 158, "type": "E72", "count": 1 },
        { "sec": 164, "type": "RDZ", "count": 8 },
        { "sec": 166, "type": "E72", "count": 1 },
        { "sec": 168, "type": "E56", "count": 1 },
        { "sec": 170, "type": "E56", "count": 1 },
        { "sec": 172, "type": "E72", "count": 1 },
        { "sec": 174, "type": "E107", "count": 2 },
        { "sec": 176, "type": "RDZ", "count": 8 },
        { "sec": 184, "type": "E06", "count": 1 },
        { "sec": 186, "type": "RDZ", "count": 7 },
        { "sec": 188, "type": "E110", "count": 3 },
        { "sec": 192, "type": "RDZ", "count": 10, "formation": "assembly_row", "side": "gate" },
        { "sec": 196, "type": "E81", "count": 2 },
        { "sec": 200, "type": "E05", "count": 2 },
        { "sec": 204, "type": "RDZ", "count": 5 },
        { "sec": 212, "type": "E108", "count": 4 },
        { "sec": 216, "type": "RDZ", "count": 16, "formation": "assembly_row", "side": "auto" },
        { "sec": 220, "type": "E109", "count": 2, "formation": "shop_doors" },
        { "sec": 224, "type": "E04", "count": 2 },
        { "sec": 228, "type": "RDZ", "count": 8 },
        { "sec": 232, "type": "E05", "count": 1 }
      ],
      "bonusEvents": [
        {
          "sec": 90,
          "type": "E08",
          "count": 1
        },
        {
          "sec": 180,
          "type": "E08",
          "count": 1
        }
      ],
      // 오버타임 240초부터(초안 300초 → 스6과 같게, 210~300초 압박 공백 제거). 탈출 뒤 반복 웨이브 +10%/회는 공용 규칙 그대로.
      "overtime": {
        "startSec": 240,
        "intervalSec": 30,
        "count": 30,
        "mixedTypes": [
          "RDZ",
          "E107",
          "E108"
        ],
        "scaleStartSec": 300,
        "scaleIntervalSec": 90,
        "scaleStep": 0.1
      },
      "scoreStageBonus": 360,
      "spawnPolicy": {
        "minDistanceUnits": 8.5,
        "minDistanceBlocks": 2.125,
        "maxDistanceUnits": 12.5,
        "maxDistanceBlocks": 3.125,
        "maxAttempts": 24,
        "unsafeAction": "skip_individual",
        "introSpecialDelayMs": 2500,
        "formation": "ring_safe_candidates",
        "bossSpawnDistanceUnits": 6,
        "bossSpawnDistanceBlocks": 1.5,
        "offscreenMarginUnits": 1.0,
        "offscreenMarginBlocks": 0.25
      },
      // 노란 학원 버스(H07, 스테이지 위험 요소 — 기획 §4). DATA.hazards(스6 훈화 고리 스케줄러가 도는 표)에 넣지 않고 여기 둔다.
      // 런타임: lib/villageBus.js(규칙) + components/VillageBus.jsx(판정·그림). 마틸다에게는 아무 영향이 없다(막지도 늦추지도 않음).
      "busHazard": {
        "id": "H07",
        "nameKo": "노란 학원 버스",
        "firstSec": 20,
        "intervalSec": 30,
        "laneOrder": ["A", "B"],
        "lanes": {
          "A": { "zUnits": -11, "zBlocks": -2.75, "roadHalfWidthUnits": 2, "roadHalfWidthBlocks": 0.5, "direction": 1 },
          "B": { "zUnits": 5, "zBlocks": 1.25, "roadHalfWidthUnits": 2, "roadHalfWidthBlocks": 0.5, "direction": -1 }
        },
        "warningMs": 2000,
        "speedUnitsPerSec": 8,
        "speedBlocksPerSec": 2,
        "busLengthUnits": 4,
        "busLengthBlocks": 1,
        "busWidthUnits": 2,
        "busWidthBlocks": 0.5,
        "playerDamageMaxHpRatio": 0.12,
        "zombieDamage": 60,
        "bossDamage": 20,
        "killCapPerPass": 8,
        "affectsMatilda": false,
        // 보스 B11 '학원 차량 호출'(2026-12-05 보스 특수기 업그레이드): 보스 패턴 b11_van이 부른다(자체 타이머 없음).
        // 로사리 z를 지나는 가로 길(폭 2u = 0.5블록, 맵 가로 전체) 노랑/검정 빗금 1.4초 → 작은 학원 승합차(3.2u × 1.6u = 0.8 × 0.4블록)가 8u/s로 지나간다.
        // 로사리 피해 = 지금 HP × 25%. 좀비·보스는 도로 버스와 같은 규칙(60 / 20, 8마리 상한). 도로 버스와 ±3초 안으로 겹치면 보스가 호출을 건너뛴다.
        "bossCall": {
          "bossId": "B11",
          "nameKo": "학원 차량 호출",
          "trigger": "bossPattern",
          "warningMs": 1400,
          "laneHalfWidthUnits": 1,
          "laneHalfWidthBlocks": 0.25,
          "vanLengthUnits": 3.2,
          "vanLengthBlocks": 0.8,
          "vanWidthUnits": 1.6,
          "vanWidthBlocks": 0.4,
          "playerDamageCurrentHpRatio": 0.25,
          "minGapFromRoadPassMs": 3000
        }
      },
      "layout": {
        "layoutId": "expansion_village",
        "centralSafeHalfXUnits": 0,
        "centralSafeHalfXBlocks": 0.0,
        "clearLaneWidthUnits": 2,
        "clearLaneWidthBlocks": 0.5,
        // 구역 경계(바닥·버스 길·테스트가 같은 값을 읽는다).
        "zonesUnits": {
          "schoolWall": [-16, -13],
          "roadA": [-13, -9],
          "alley": [-9, 3],
          "roadB": [3, 7],
          "village": [7, 16]
        },
        // 장애물 7개. 투사체 규칙은 스6 골대와 같다: 로사리 무기는 막고, 좀비 원거리 탄은 통과(탄을 막는 건 스5뿐 — stageRangedBlockers).
        // 도로 위에는 없다. 최소 통로 2u(0.5블록).
        "obstacles": [
          { "id": "exp_s7_planter_west", "xUnits": -3.5, "xBlocks": -0.875, "zUnits": -3, "zBlocks": -0.75, "halfXUnits": 0.6, "halfXBlocks": 0.15, "halfZUnits": 0.6, "halfZBlocks": 0.15 },
          { "id": "exp_s7_planter_east", "xUnits": 3.5, "xBlocks": 0.875, "zUnits": -3, "zBlocks": -0.75, "halfXUnits": 0.6, "halfXBlocks": 0.15, "halfZUnits": 0.6, "halfZBlocks": 0.15 },
          { "id": "exp_s7_gacha_north", "xUnits": -8.2, "xBlocks": -2.05, "zUnits": -6, "zBlocks": -1.5, "halfXUnits": 0.4, "halfXBlocks": 0.1, "halfZUnits": 0.4, "halfZBlocks": 0.1 },
          { "id": "exp_s7_gacha_south", "xUnits": -8.2, "xBlocks": -2.05, "zUnits": -4, "zBlocks": -1, "halfXUnits": 0.4, "halfXBlocks": 0.1, "halfZUnits": 0.4, "halfZBlocks": 0.1 },
          { "id": "exp_s7_bus_stop_bench", "xUnits": 7, "xBlocks": 1.75, "zUnits": 8.2, "zBlocks": 2.05, "halfXUnits": 1.2, "halfXBlocks": 0.3, "halfZUnits": 0.3, "halfZBlocks": 0.075 },
          { "id": "exp_s7_playground_slide", "xUnits": -6, "xBlocks": -1.5, "zUnits": 11, "zBlocks": 2.75, "halfXUnits": 0.8, "halfXBlocks": 0.2, "halfZUnits": 1.4, "halfZBlocks": 0.35 },
          { "id": "exp_s7_parasol_table", "xUnits": 6, "xBlocks": 1.5, "zUnits": 12.5, "zBlocks": 3.125, "halfXUnits": 0.5, "halfXBlocks": 0.125, "halfZUnits": 0.5, "halfZBlocks": 0.125 }
        ],
        // 부서지는 장애물(2026-12-05 Terry 붕어빵 노점 시안 3 + 주인아저씨). 서 있는 동안은 위 장애물과 똑같이 막고(좀비 이동·스폰·사선),
        // 부서지면 콜라이더가 빠져 골목이 다시 열린다. 규칙 lib/bungeoppangStall.js, 그림·로사리 콜라이더 components/VillageBungeoppangStall.jsx.
        // 자리: 골목 동쪽 끝, 분식집 끝 벽(z −1.6)과 도로 B(z 3) 사이. 사각형 x 7.3~9.36(동쪽 경계까지), z −0.5~1.9.
        //   노점 앞(가격판·진열장)은 서쪽 골목을 보고, 아저씨는 노점과 경계 사이 뒤편에 선다. 로사리 이동 한계 x 7.36 — 앞면에 몸이 닿는다.
        //   로사리가 걷는 골목 폭은 0.06u만 준다(x 7.3~7.36). 좀비 쪽은 동쪽 가장자리 2.06u × 2.4u가 막힌다.
        "breakables": [
          { "id": "exp_s7_bungeoppang_stall", "kind": "bungeoppangStall", "xUnits": 8.33, "xBlocks": 2.0825, "zUnits": 0.7, "zBlocks": 0.175, "halfXUnits": 1.03, "halfXBlocks": 0.2575, "halfZUnits": 1.2, "halfZBlocks": 0.3 }
        ],
        // 기습 좀비(편의점 알바 E109)가 서 있는 가게 문 앞: 문방구 · 분식집 · 편의점. 자판기(8.55, 10)와 3u 넘게 떨어진다.
        "ambushAnchorsUnits": [
          [-6.8, -5],
          [6.8, -5],
          [7, 13.4]
        ],
        "ambushAnchorsBlocks": [
          [-1.7, -1.25],
          [1.7, -1.25],
          [1.75, 3.35]
        ],
        // 랜드마크(Terry 2026-11-29 "실제 맵 구성에서는 랜드마크를 만들어") — 구역마다 하나, 보통 줌 플레이 화면에서 바로 읽히는 큰 물건.
        // 비주얼 전용 좌표(콜라이더는 위 obstacles만). 경계 밖(|x| > 9.36 또는 |z| > 16)에 선 몸통은 걷는 땅을 줄이지 않는다.
        "landmarksUnits": {
          "schoolGate": [0, -16.8],
          "schoolZoneCrosswalk": [0, -11],
          "trafficLightWest": [-8.7, -13.5],
          "trafficLightEast": [8.7, -13.5],
          "stationeryShop": [-10.6, -5],
          "snackBar": [10.6, -5],
          "villageCrosswalk": [-3, 5],
          "utilityPole": [-8.8, 3.3],
          "playground": [-6.5, 11.5],
          "convenienceStore": [10.6, 11.5],
          "busStopShelter": [7, 8.4],
          "exitBike": [0, 12.5]
        },
        "portalMode": "anchor",
        // 탈출구 = 마을 끝 니쿠오가 세워 둔 바이크 「비씨알」(끝에서 3.5u 안쪽, 스6 규칙과 같다). 도로 B를 건너야 닿는다.
        "portalAnchorUnits": [
          0,
          0,
          12.5
        ],
        "portalAnchorBlocks": [
          0,
          0,
          3.125
        ],
        // 보스 B11 학원 원장: 도로 B와 탈출구 사이(탈출구 쪽을 지키는 보스).
        "bossAnchorUnits": [
          0,
          0,
          9
        ],
        "bossAnchorBlocks": [
          0,
          0,
          2.25
        ]
      }
    },
    // ── Stage 8 「JY상점가」(2026-12-05 Terry "스테이지 8 구현진행", 기획 정본 Planner/stage8_market_street_plan_20261205.md) ──
    // 옛 「월광 유리온실」 초안은 lib/expansionStage8GreenhouseArchive.js로 보관(E25~E27·B07 행은 typeCode 때문에 아래 DATA에 그대로 있다).
    // id·기록 키(stage8Clears·stage8BestSurvivalSec)·order 8·기존 종 HP 배율 3.5832(1.2^7)·마일스톤 8/10/14/26·점수 보너스 420은 초안 값 그대로.
    // 2026-12-09 Terry "스테이지 8 적용하고 배포해": 공개(VISIBLE_STAGE_IDS). 스5~스7처럼 잠긴 카드로 보이고 스7 보스 처치(stage7BossDefeats)로 열린다.
    // unlockClearsKey(stage7Clears)는 데이터일 뿐 해금에 쓰지 않는다. 배치는 A2(Planner/stage8_market_layout_replan_20261206.md): 노점마다 yawDeg(180 = 카메라 정면).
    // 좌표: 맵 가운데 (0, 0), −Z = 화면 위(북문), 1블록 = 4u. 구역(위→아래): ① 북문 −18~−14(걷지 못함) · ② 먹자골목 −14~−4(시작점 (0, −11)) ·
    //   ③ 시계탑 광장 −4~+4(보스 앵커) · ④ 잡화골목 +4~+14 · ⑤ 남문 +14~+18(탈출구 (0, 14.5)).
    // 단계 A(데이터): 시장 신규 종 E113~E119는 lib/marketZombieContent.js에 행과 번호만 있고 런타임 배선 전이다(스폰되면 거둬진다).
    {
      "id": "stage8",
      "order": 8,
      "nameKo": "JY상점가",
      "descriptionKo": "반짝 세일을 노리며 시장 거리를 뚫고 남문 밖 니쿠오의 바이크까지 달려가세요.",
      "themeKey": "market",
      "palette": "청사초롱 빨강·파라솔 노랑·콘크리트 회색",
      "spectacle": "북문 철골 아치, 양옆 노점 줄과 가게 정면 12채, 대형 붕어빵 간판 리어카, 시장 시계탑 광장, 뻥튀기 기계, 남문 아치",
      "lesson": "반짝 세일 박자로 가게에 들어갔다 빠지기 → 노점을 지키거나 버리기 → 남문까지 거리를 뚫고 탈출",
      "enemyIds": [
        "E113",
        "E114",
        "E115",
        "E116",
        "E117",
        "E118"
      ],
      "chiefId": "E119",
      "bossId": "B12",
      "durationSec": 240,
      "bossSec": 150,
      "portalSec": 210,
      "matildaWarningSec": 205,
      "matildaSec": 210,
      "e04IntroSec": 5,
      // 18.72 × 36u(4.68 × 9블록). 반폭 9.36은 스4·스5·스7과 같아 넓은 화면 zoom도 1.0으로 같다(기획 §3-1). 카메라 줌은 그대로.
      "mapHalfXUnits": 9.36,
      "mapHalfXBlocks": 2.34,
      "mapHalfZUnits": 18,
      "mapHalfZBlocks": 4.5,
      "unlockClearsKey": "stage7Clears",
      "unlockClearsRequired": 1,
      "clearRecordKey": "stage8Clears",
      "bestRecordKey": "stage8BestSurvivalSec",
      "nextStageId": "stage9",
      "spawnClock": "gameplayElapsedSec",
      // 풀 좀비 접촉 피해 × 0.8(스7과 같음, 기획 §9-1 — 새 위협(세일 무리·노점 주인·셔터)이 늘어서 올리지 않음).
      "contactDamageMultiplier": 0.8,
      // 원거리 시야 규칙(2026-12-06, lib/enemySimulation.js → projectileZombieBehavior): 투사체 좀비(E79·E81·E115)는 로사리까지 직선이
      // 노점에 막힌 동안 쏘지 않고 로사리 쪽으로 걸어 나온다. 노점이 로사리 탄을 막아 좀비만 쏘던 한쪽짜리 싸움을 끊는다(balanceqa B12 측정 뒤).
      "rangedNeedsSight": true,
      // 원거리 퇴근(2026-12-06, lib/enemySimulation.js): 20초 넘게 산 투사체 좀비가 화면 밖(+1u)에서 다가오는 중이면 보상 없이 빠진다 —
      //   노점 뒤에서 오래 살며 쏘던 원거리가 쌓이지 않게. 15·20·30초를 재서 20초(강봇 정상 판 클리어·보스전·약봇 세 목표에 가장 가까움).
      "rangedRetireAfterSec": 20,
      "earlyRowStagger": {
        "beforeSec": 90,
        "spreadSec": 2
      },
      "stageHpMultiplier": 1,
      "newEnemyHpMode": "absolute",
      "existingEnemyHpMultiplier": 3.583180799999999,
      // 시장 신규 종은 절대 HP(lib/marketZombieContent.js MARKET_ABSOLUTE_HP와 같은 값 — 테스트가 본다). 기존 종 배율 3.5832를 타지 않는다.
      "absoluteHpOverrides": {
        "E113": 28,
        "E114": 72,
        "E115": 84,
        "E116": 60,
        "E117": 264,
        "E118": 96,
        "E119": 360
      },
      "milestones": [
        {
          "sec": 48,
          "gold": 8,
          "label": "개장 적응 보너스"
        },
        {
          "sec": 144,
          "gold": 10,
          "label": "반짝 세일 단골 보너스"
        },
        {
          "sec": 192,
          "gold": 14,
          "label": "상인회장 조우 보너스"
        },
        {
          "sec": 240,
          "gold": 26,
          "label": "상점가 탈출 보너스"
        }
      ],
      // 30초 웨이브 W1~W8(기획 §9-3 초 단위 표). 일반 적 298마리(밥줄 E113 213 = 71.5%)·HP 16,885(보스 B12·치프 E119 제외).
      // 창별 밥줄 몫 W1~W8 = 70.8 · 68.0 · 73.0 · 74.5 · 65.1 · 73.0 · 73.9 · 71.8%. 창 HP [937, 1410, 1923, 2560, 2704, 2106, 3528, 1717].
      // 사다리 목표 3,710 × 1.3^7 = 23,280: 일반 16,885 + 보스 B12 5,832 + 소환 E113 6 × 28 × 3~4회 → 23,221(−0.25%) · 23,389(+0.47%).
      // 2026-12-06 W5 탱크 교체(balanceqa 104판: 144초 E06 거대 좀비(HP 1,147, 처치 21~23초)가 노점·맵 끝에 로사리를 가둬 강봇 사망 13건):
      //   144초 E06 1 → E117 쌀가마 4(264 × 4 = 1,056 — 한 마리씩 빨리 잡힌다), 148초 E113 5 → 6(창 밥줄 몫 65% 하한). 웨이브 표준 W5 탱크도 E117(lib/waveStandard.js).
      //   전: 294마리·밥줄 212·HP 16,948·W5 2,767.
      // 2026-12-06 보스전 원거리 압박 조정(balanceqa B12 측정: 강한 봇 보스전 사망 80.8%, 원인 58%가 원거리 E79·E81·E115·E04 —
      //   0~150초에 나온 원거리 좀비가 거리를 두고 보스전까지 살아남아 겹친다): 원거리 몸 60~210초 18 → 12.
      //   82초 E81 2 → 1, 112초 E115 2 → 1, 158·172초 E79 2 → 1, 198초 E115 3 → 2, 208초 E115 2 → 1.
      //   빠진 HP는 원거리가 아닌 특수로 채운다: 118초 E05 1 → 2, 168초 E56 2 → 3, 206초 E05 1 → 2. 145초 반짝 세일 줄(E113 6) 삭제(아래 flashSale).
      //   전: 303마리·밥줄 218(71.9%)·HP 16,702·창 HP [937, 1410, 1952, 2393, 2935, 1913, 3445, 1717].
      // 2026-12-06 초반 몸 수 조정(기획 §14-6, balanceqa 2차 필수 수정 ②): 5초 개장 행렬 10 → 6, 22초 E113 3 → 2, 26초 E114 2 → 1,
      //   32초 E113 6 → 4, 42초 5 → 4, 48초 E115 2 → 1, 50초 E113 5 → 3. 회피 봇 약한 봇 생존 중앙 56.7 → 66.9초(104판).
      // 'sale_crowd' = 반짝 세일 「떨이 손님」(layout.marketStalls/marketShops의 saleCrowdDoorsUnits에서 나와 saleTarget 가게로 감, 단계 B).
      //   205·235초 줄은 셔터 뒤라 세일이 없다 — saleTarget 'nearest'(가장 가까운 가게 문). 단계 B 전에는 일반 링 스폰으로 나온다.
      // 'shop_doors' = 마네킹 기습 앵커(layout.ambushAnchorsUnits — 스7 가게 문 앞 기습과 같은 경로).
      // 2026-12-12 난이도 재조정(final-spec perStage.stage8, levelmini WP6 — 첫 60초 완화): 16초 E114 2 → 1, 44초 E02 행 삭제(58초 E02가 W2를 맡는다).
      //   일반 적 296마리(밥줄 E113 213)·HP 16,562, 창 HP [865, 1159, 1923, 2560, 2704, 2106, 3528, 1717]. E113 28·노점 HP 28 그대로.
      //   B12 5,832 → 2,450 — 위 사다리 목표 문장은 옛 규칙(보스 HP 엄격 증가 사다리 + 일반 적 스폰 HP로 대체).
      "events": [
        { "sec": 5, "type": "E113", "count": 6, "formation": "assembly_row", "side": "top" },
        { "sec": 5, "type": "E04", "count": 1 },
        { "sec": 10, "type": "E79", "count": 1 },
        { "sec": 12, "type": "E114", "count": 1 },
        { "sec": 14, "type": "E113", "count": 2 },
        { "sec": 16, "type": "E114", "count": 1 },
        { "sec": 20, "type": "E79", "count": 1 },
        { "sec": 22, "type": "E113", "count": 2 },
        { "sec": 25, "type": "E113", "count": 6, "formation": "sale_crowd", "saleTarget": "redPocha" },
        { "sec": 26, "type": "E114", "count": 1 },
        { "sec": 28, "type": "E113", "count": 1 },
        { "sec": 32, "type": "E113", "count": 4 },
        { "sec": 36, "type": "E116", "count": 1, "formation": "shop_doors" },
        { "sec": 38, "type": "E115", "count": 2 },
        { "sec": 42, "type": "E113", "count": 4 },
        { "sec": 48, "type": "E115", "count": 1 },
        { "sec": 50, "type": "E113", "count": 3 },
        { "sec": 55, "type": "E113", "count": 6, "formation": "sale_crowd", "saleTarget": "honeyHotteok" },
        { "sec": 56, "type": "E116", "count": 2, "formation": "shop_doors" },
        { "sec": 58, "type": "E02", "count": 1 },
        { "sec": 62, "type": "E113", "count": 4 },
        { "sec": 64, "type": "E113", "count": 10, "formation": "assembly_row", "side": "bottom" },
        { "sec": 66, "type": "E114", "count": 2 },
        { "sec": 68, "type": "E81", "count": 2 },
        { "sec": 72, "type": "E119", "count": 1 },
        { "sec": 76, "type": "E117", "count": 2 },
        { "sec": 78, "type": "E113", "count": 5 },
        { "sec": 80, "type": "E114", "count": 2 },
        { "sec": 82, "type": "E81", "count": 1 },
        { "sec": 85, "type": "E113", "count": 6, "formation": "sale_crowd", "saleTarget": "pharmacy" },
        { "sec": 86, "type": "E117", "count": 1 },
        { "sec": 88, "type": "E113", "count": 2 },
        { "sec": 92, "type": "E113", "count": 9 },
        { "sec": 94, "type": "E116", "count": 2, "formation": "shop_doors" },
        { "sec": 98, "type": "E115", "count": 3 },
        { "sec": 102, "type": "E113", "count": 7 },
        { "sec": 104, "type": "E05", "count": 2 },
        { "sec": 108, "type": "E116", "count": 2 },
        { "sec": 110, "type": "E113", "count": 8 },
        { "sec": 112, "type": "E115", "count": 1 },
        { "sec": 115, "type": "E113", "count": 6, "formation": "sale_crowd", "saleTarget": "kingBungeoppang" },
        { "sec": 118, "type": "E05", "count": 2 },
        { "sec": 118, "type": "E113", "count": 5 },
        { "sec": 122, "type": "E113", "count": 8 },
        { "sec": 124, "type": "E118", "count": 2 },
        { "sec": 126, "type": "E114", "count": 3 },
        { "sec": 130, "type": "E113", "count": 8 },
        { "sec": 134, "type": "E114", "count": 3 },
        { "sec": 138, "type": "E113", "count": 6 },
        { "sec": 140, "type": "E118", "count": 1 },
        { "sec": 144, "type": "E117", "count": 4 },
        { "sec": 146, "type": "E114", "count": 2 },
        { "sec": 148, "type": "E113", "count": 6 },
        { "sec": 150, "type": "B12", "count": 1 },
        { "sec": 150, "type": "E113", "count": 6 },
        { "sec": 154, "type": "E56", "count": 1 },
        { "sec": 158, "type": "E79", "count": 1 },
        { "sec": 162, "type": "E113", "count": 7 },
        { "sec": 166, "type": "E114", "count": 2 },
        { "sec": 168, "type": "E56", "count": 3 },
        { "sec": 172, "type": "E79", "count": 1 },
        { "sec": 175, "type": "E113", "count": 6, "formation": "sale_crowd", "saleTarget": "stationery" },
        { "sec": 176, "type": "E114", "count": 2 },
        { "sec": 178, "type": "E113", "count": 8 },
        { "sec": 182, "type": "E113", "count": 8 },
        { "sec": 184, "type": "E117", "count": 1 },
        { "sec": 186, "type": "E117", "count": 3 },
        { "sec": 188, "type": "E113", "count": 6 },
        { "sec": 192, "type": "E113", "count": 10, "formation": "assembly_row", "side": "gate" },
        { "sec": 196, "type": "E05", "count": 2 },
        { "sec": 198, "type": "E115", "count": 2 },
        { "sec": 202, "type": "E113", "count": 4 },
        { "sec": 204, "type": "E117", "count": 1 },
        { "sec": 205, "type": "E113", "count": 6, "formation": "sale_crowd", "saleTarget": "nearest" },
        { "sec": 206, "type": "E05", "count": 2 },
        { "sec": 208, "type": "E115", "count": 1 },
        { "sec": 212, "type": "E116", "count": 3, "formation": "shop_doors" },
        { "sec": 216, "type": "E113", "count": 12, "formation": "assembly_row", "side": "auto" },
        { "sec": 220, "type": "E04", "count": 2 },
        { "sec": 224, "type": "E118", "count": 2 },
        { "sec": 226, "type": "E113", "count": 6 },
        { "sec": 230, "type": "E116", "count": 2 },
        { "sec": 232, "type": "E04", "count": 1 },
        { "sec": 235, "type": "E113", "count": 6, "formation": "sale_crowd", "saleTarget": "nearest" },
        { "sec": 236, "type": "E118", "count": 1 },
        { "sec": 238, "type": "E113", "count": 4 }
      ],
      "bonusEvents": [
        {
          "sec": 90,
          "type": "E08",
          "count": 1
        },
        {
          "sec": 180,
          "type": "E08",
          "count": 1
        }
      ],
      // 오버타임 240초부터(스6·스7과 같음). 탈출 뒤 반복 웨이브 +10%/회는 공용 규칙 그대로.
      "overtime": {
        "startSec": 240,
        "intervalSec": 30,
        "count": 30,
        "mixedTypes": [
          "E113",
          "E114",
          "E115"
        ],
        "scaleStartSec": 300,
        "scaleIntervalSec": 90,
        "scaleStep": 0.1
      },
      "scoreStageBonus": 420,
      "spawnPolicy": {
        "minDistanceUnits": 8.5,
        "minDistanceBlocks": 2.125,
        "maxDistanceUnits": 12.5,
        "maxDistanceBlocks": 3.125,
        "maxAttempts": 24,
        "unsafeAction": "skip_individual",
        "introSpecialDelayMs": 2500,
        "formation": "ring_safe_candidates",
        "bossSpawnDistanceUnits": 6,
        "bossSpawnDistanceBlocks": 1.5,
        "offscreenMarginUnits": 1.0,
        "offscreenMarginBlocks": 0.25
      },
      // 반짝 세일(규칙 R08, 기획 §6-1) — 단계 B가 읽는 데이터. 205초 셔터(마틸다 예고와 같은 순간) 뒤로는 상점이 닫히고 주인 있는 노점이 부서지지 않는다.
      // 2026-12-06 145초 세일(따순손 warmHands) 삭제 — 145초 손님이 보스 등장(150초) 직후 노점을 부숴 보스전 첫 10초에 격노가 몰렸다(balanceqa B12 측정).
      //   세일 5번(25·55·85·115·175초). order의 앞 5개가 times와 짝, 6번째 warmHands는 앞 판매처가 부서졌을 때 넘어갈 자리로만 남는다.
      "flashSale": {
        "id": "R08",
        "nameKo": "반짝 세일",
        "times": [25, 55, 85, 115, 175],
        "order": ["redPocha", "honeyHotteok", "pharmacy", "kingBungeoppang", "stationery", "warmHands"],
        "warningMs": 2000,
        "windowMs": 15000,
        "priceMultiplier": 0.5,
        "extraPurchasesPerItem": 1,
        "crowdType": "E113",
        "crowdCount": 6,
        "crowdSpeedMultiplier": 1.5,
        "crowdChasePlayerWithinUnits": 2.5,
        "crowdChasePlayerWithinBlocks": 0.625,
        "shutterSec": 205
      },
      // 뻥튀기 기계 「뻥이요!」(위험 요소 H08, 기획 §6-2) — 단계 C가 읽는 데이터. 로사리 피해 0.
      "popCannon": {
        "id": "H08",
        "nameKo": "뻥이요!",
        // 2026-12-09 배치 A2(Planner/stage8_market_layout_replan_20261206.md §4-3): 기계와 함께 (−2.6, 12.15) → (4.0, 12.0). 탈출구 중심까지 4.72u(원 2.5u와 탈출구 고리 1.5u 사이 0.72u).
        "originUnits": [4.0, 12.0],
        "originBlocks": [1.0, 3.0],
        "times": [40, 100, 160, 220],
        "warningMs": 1500,
        "radiusUnits": 2.5,
        "radiusBlocks": 0.625,
        "zombieDamage": 40,
        "zombiePushUnits": 1.5,
        "killCapPerPop": 6,
        "bossChiefDamage": 10,
        "playerDamage": 0,
        "playerPushUnits": 1.0,
        "affectsMatilda": false
      },
      // 클리어 뒤 보너스 판(2026-12-12 버스 판, lib/busRampage.js). boardStageId = 판이 도는 보드이자 판 동안 나오는 곡의 스테이지.
      // 이 필드가 정본이다: 버스 판 스테이지·보드(busRampage.js), 판 도중 곡 전환(Stage1Bgm), 진입 곡 미리 받기가 모두 여기서 읽는다.
      "clearBonusRound": { "id": "busRampage", "boardStageId": "stage7" },
      "layout": {
        "layoutId": "expansion_market",
        // 가게 정면 선(경계 밖 건물 앞면 |x|)과 가장자리 띠 안쪽 여유 — threemini 보드(marketProps 등)가 읽는다.
        "marketShopFaceUnits": 8.76,
        "marketEdgeInset": 1.31,
        "centralSafeHalfXUnits": 0,
        "centralSafeHalfXBlocks": 0.0,
        // 장애물 가장자리 돌기(2026-12-05, lib/enemySimulation.js isObstacleSteerStage): 노점 줄 뒤에 막힌 좀비가 가까운 골목 틈으로 돌아간다.
        // 이 스테이지에만 켠다 — 스1~7은 이 키가 없어 이동이 바이트 단위로 그대로다(enemySimulation.obstacleSteer.test.js).
        "obstacleSteer": true,
        // 통로 판정 기준 2.4u(스7 2u보다 올림 — 시장은 막히는 곳이 많다, 기획 §3-6).
        "clearLaneWidthUnits": 2.4,
        "clearLaneWidthBlocks": 0.6,
        "zonesUnits": {
          "northGate": [-18, -14],
          "foodAlley": [-14, -4],
          "plaza": [-4, 4],
          "goodsAlley": [4, 14],
          "southGate": [14, 18]
        },
        // 경기장 안 콜라이더 21개(노점·시계탑·뻥튀기 기계 13 + 가게 앞 진열대 8, 기획 §3-5 표 그대로 — threemini 보드 소품이 id로 읽는다).
        // 투사체 규칙: 로사리 무기는 스7과 같이 막히고, 좀비 탄도 스5처럼 막힌다(lib/stageRangedBlockers.js RANGED_PROP_BLOCK_STAGE_IDS, 2026-12-05).
        // 2026-12-09 배치 A2 「각을 섞은 배치」(Terry 승인 "스테이지 8 적용해", 기획 Planner/stage8_market_layout_replan_20261206.md §4 표가 정본):
        //   노점 11개 + 뻥튀기 기계가 카메라 쪽(남쪽)을 보고 지그재그로 선다. 이름표(wa1 등)는 테스트·모델이 묶여 있어 그대로(w/e 뜻과 안 맞음).
        //   yawDeg = 지도 방향(0 북 · 90 동 · 180 남 = 카메라 정면 · 270 서). 게임 회전 rotation.y = (180 − yawDeg)° — expansionObstacleRotationY.
        //   yawDeg가 있는 장애물의 halfX/halfZ는 노점 자신의 크기(halfX = 가로 반, halfZ = 깊이 반, 로컬 +z = 노점이 보는 쪽)이고
        //   콜라이더는 그 회전 상자 그대로다(로사리 Rapier·좀비 이동·스폰·사선·노점 닿음 전부). yawDeg가 없으면 회전 0(스1~7·시계탑·진열대 그대로).
        //   각 규칙: 170~190°, 붙은 짝은 각이 다르고 차이 12° 이하(셔터 벽 틈 0.19u < 로사리 0.384u — 12° 넘으면 marketShutter를 돈 모양으로 고쳐야 함).
        // 주인 있는 노점 4개(wa3·ea1·wb1·eb1)는 부서지는 노점(breakable)이다. 그 데이터는 아래 marketStalls.
        "obstacles": [
          { "id": "exp_s8_stall_wa1", "xUnits": -6.11, "xBlocks": -1.5275, "zUnits": 16.4, "zBlocks": 4.1, "halfXUnits": 1.25, "halfXBlocks": 0.3125, "halfZUnits": 0.8, "halfZBlocks": 0.2, "yawDeg": 180, "kind": "stallClassic" },
          { "id": "exp_s8_stall_wa2", "xUnits": -3.69, "xBlocks": -0.9225, "zUnits": 16.49, "zBlocks": 4.1225, "halfXUnits": 1.2, "halfXBlocks": 0.3, "halfZUnits": 0.75, "halfZBlocks": 0.1875, "yawDeg": 182, "kind": "stallKitGimbap" },
          { "id": "exp_s8_stall_wa3", "xUnits": -1.22, "xBlocks": -0.305, "zUnits": -7.5, "zBlocks": -1.875, "halfXUnits": 1.2, "halfXBlocks": 0.3, "halfZUnits": 0.7, "halfZBlocks": 0.175, "yawDeg": 180, "kind": "stallMascot" },
          { "id": "exp_s8_stall_ea1", "xUnits": 0.3, "xBlocks": 0.075, "zUnits": -13.31, "zBlocks": -3.3275, "halfXUnits": 1.2, "halfXBlocks": 0.3, "halfZUnits": 0.75, "halfZBlocks": 0.1875, "yawDeg": 183, "kind": "stallKitPocha" },
          { "id": "exp_s8_stall_ea2", "xUnits": -3.55, "xBlocks": -0.8875, "zUnits": -7.23, "zBlocks": -1.8075, "halfXUnits": 1.25, "halfXBlocks": 0.3125, "halfZUnits": 0.8, "halfZBlocks": 0.2, "yawDeg": 172, "kind": "stallClassic" },
          { "id": "exp_s8_stall_ea3", "xUnits": 6.16, "xBlocks": 1.54, "zUnits": 16.45, "zBlocks": 4.1125, "halfXUnits": 1.2, "halfXBlocks": 0.3, "halfZUnits": 0.75, "halfZBlocks": 0.1875, "yawDeg": 180, "kind": "stallKitSkewer" },
          { "id": "exp_s8_clock_tower", "xUnits": 0, "xBlocks": 0.0, "zUnits": 0, "zBlocks": 0.0, "halfXUnits": 0.9, "halfXBlocks": 0.225, "halfZUnits": 0.9, "halfZBlocks": 0.225, "kind": "clockTower" },
          { "id": "exp_s8_stall_wb1", "xUnits": -1.34, "xBlocks": -0.335, "zUnits": 11.3, "zBlocks": 2.825, "halfXUnits": 1.2, "halfXBlocks": 0.3, "halfZUnits": 0.75, "halfZBlocks": 0.1875, "yawDeg": 170, "kind": "stallKitEggBread" },
          { "id": "exp_s8_stall_wb2", "xUnits": -3.63, "xBlocks": -0.9075, "zUnits": 11.55, "zBlocks": 2.8875, "halfXUnits": 1.25, "halfXBlocks": 0.3125, "halfZUnits": 0.8, "halfZBlocks": 0.2, "yawDeg": 181, "kind": "stallClassic" },
          { "id": "exp_s8_pop_machine", "xUnits": 4.0, "xBlocks": 1.0, "zUnits": 12.0, "zBlocks": 3.0, "halfXUnits": 0.7, "halfXBlocks": 0.175, "halfZUnits": 0.7, "halfZBlocks": 0.175, "yawDeg": 180, "kind": "popMachine" },
          { "id": "exp_s8_stall_eb1", "xUnits": 1.34, "xBlocks": 0.335, "zUnits": 6.8, "zBlocks": 1.7, "halfXUnits": 1.2, "halfXBlocks": 0.3, "halfZUnits": 0.75, "halfZBlocks": 0.1875, "yawDeg": 190, "kind": "stallKitHotteok" },
          { "id": "exp_s8_stall_eb2", "xUnits": -2.42, "xBlocks": -0.605, "zUnits": -12.91, "zBlocks": -3.2275, "halfXUnits": 1.6, "halfXBlocks": 0.4, "halfZUnits": 1.15, "halfZBlocks": 0.2875, "yawDeg": 178, "kind": "stallTent" },
          { "id": "exp_s8_stall_eb3", "xUnits": 3.64, "xBlocks": 0.91, "zUnits": 7.1, "zBlocks": 1.775, "halfXUnits": 1.2, "halfXBlocks": 0.3, "halfZUnits": 0.75, "halfZBlocks": 0.1875, "yawDeg": 184, "kind": "stallKitCottonCandy" },
        // 2026-12-05 가게 앞 진열대 8개(보도 가운데가 비어 보이지 않게, 플레이어 손이 닿는 x 6.8~7.4라 콜라이더가 있다).
        //   서로 2.4u 이상 떨어지고, 약국·문방구 매대(광장)·떨이 손님 문(x ±7.8)·마네킹 앵커·자판기 앞은 비운다.
        //   2026-12-09 A2: w2·e2·w3·e3은 약국·문방구 매대 양옆(z ∓2.8), w4는 남문 앞 리어카 wa1 뒤에 틈 없이(z 14.8),
        //   e4는 닭꼬치 ea3 서쪽 끝에 틈 없이 (4.66, 16.4)(남쪽 이동 한계에도 붙음). w1·e1은 그대로.
        //   2026-12-10 콜라이더만 보도 쪽으로 0.12u 넓힘(그림·자리 그대로 — 그림 중심 = drawXUnits, 옛 xUnits): 진열대 틀은 반폭 0.27u인데
        //   로사리 몸 상자는 반폭 0.136u이고 그려진 몸(팔·어깨)은 걸을 때 옆으로 0.24~0.26u까지 나와서, 보도 쪽에서 붙으면 어깨가
        //   진열대 안으로 7cm쯤 파묻혔다(QA _crop_s8_tr). 벽 쪽 면(|x| 7.4, e4는 닭꼬치 ea3에 붙은 동쪽 면)은 그대로 —
        //   건물 문 세일 손님(x ±7.8) 자리가 그 면에 붙어 있다. 상자 = 중심 xUnits(그림 중심에서 보도 쪽으로 0.06) · 반폭 0.36.
        //   몸 중심은 틀 면에서 0.29u 떨어진 데서 멈춘다. 틀 반폭은 marketProps buildRackFrame이 min(halfX, 0.3)으로 고정.
          { "id": "exp_s8_rack_w1", "xUnits": -7.04, "xBlocks": -1.76, "zUnits": -13.0, "zBlocks": -3.25, "halfXUnits": 0.36, "halfXBlocks": 0.09, "halfZUnits": 0.8, "halfZBlocks": 0.2, "drawXUnits": -7.1, "drawXBlocks": -1.775, "kind": "displayRack" },
          { "id": "exp_s8_rack_w2", "xUnits": -7.04, "xBlocks": -1.76, "zUnits": -2.8, "zBlocks": -0.7, "halfXUnits": 0.36, "halfXBlocks": 0.09, "halfZUnits": 0.8, "halfZBlocks": 0.2, "drawXUnits": -7.1, "drawXBlocks": -1.775, "kind": "displayRack" },
          { "id": "exp_s8_rack_w3", "xUnits": -7.04, "xBlocks": -1.76, "zUnits": 2.8, "zBlocks": 0.7, "halfXUnits": 0.36, "halfXBlocks": 0.09, "halfZUnits": 0.8, "halfZBlocks": 0.2, "drawXUnits": -7.1, "drawXBlocks": -1.775, "kind": "displayRack" },
          { "id": "exp_s8_rack_w4", "xUnits": -7.04, "xBlocks": -1.76, "zUnits": 14.8, "zBlocks": 3.7, "halfXUnits": 0.36, "halfXBlocks": 0.09, "halfZUnits": 0.8, "halfZBlocks": 0.2, "drawXUnits": -7.1, "drawXBlocks": -1.775, "kind": "displayRack" },
          { "id": "exp_s8_rack_e1", "xUnits": 7.04, "xBlocks": 1.76, "zUnits": -13.0, "zBlocks": -3.25, "halfXUnits": 0.36, "halfXBlocks": 0.09, "halfZUnits": 0.8, "halfZBlocks": 0.2, "drawXUnits": 7.1, "drawXBlocks": 1.775, "kind": "displayRack" },
          { "id": "exp_s8_rack_e2", "xUnits": 7.04, "xBlocks": 1.76, "zUnits": -2.8, "zBlocks": -0.7, "halfXUnits": 0.36, "halfXBlocks": 0.09, "halfZUnits": 0.8, "halfZBlocks": 0.2, "drawXUnits": 7.1, "drawXBlocks": 1.775, "kind": "displayRack" },
          { "id": "exp_s8_rack_e3", "xUnits": 7.04, "xBlocks": 1.76, "zUnits": 2.8, "zBlocks": 0.7, "halfXUnits": 0.36, "halfXBlocks": 0.09, "halfZUnits": 0.8, "halfZBlocks": 0.2, "drawXUnits": 7.1, "drawXBlocks": 1.775, "kind": "displayRack" },
          { "id": "exp_s8_rack_e4", "xUnits": 4.6, "xBlocks": 1.15, "zUnits": 16.4, "zBlocks": 4.1, "halfXUnits": 0.36, "halfXBlocks": 0.09, "halfZUnits": 0.8, "halfZBlocks": 0.2, "drawXUnits": 4.66, "drawXBlocks": 1.165, "kind": "displayRack" }
        ],
        // 주인 있는 노점 4개 = 판매 노점(기획 §5-2·§5-7). Terry 결정 12-05 "노점 주인은 모두 격노한다": 부서지면 주인이 격노(상한 없음).
        // 노점 HP는 여기 두지 않는다 — 정본은 lib/bungeoppangStall.js MARKET_STALL_RULES.maxHp(28 — 2026-12-09 배치 A2 뒤 balanceqa HP 쓸기, 판당 격노 1.34. 12-06 46, 12-05 52). 카운터 지점 = 상호작용 원 중심(반경 1.0u, 건물 매대는 1.6u), 떨이 손님 문 = 건물 판매처는 매대 z ±2.5의 x ±7.8(노점 판매처는 아래 D60).
        // 2026-12-09 A2(기획 §4-2): 카운터 = 노점 앞면 가운데에서 노점이 보는 쪽으로 0.3u 앞. 주인 = 노점 옆 끝에서 0.4u(로컬 x ±(반가로 + 0.4), z −0.15),
        //   vendorYawDeg = 주인이 보는 지도 방향(노점 yawDeg와 같음 — 그림·주인 자세가 읽는다).
        // 2026-12-09 떨이 손님 문 「D60」(balanceqa A2 측정 — 가장자리 x ±7.8 문에서 +0.9u 자리 손님이 진열대 e1에 막혔다, 판당 1.34건):
        //   노점 판매처 문은 보도 x ±6.0(진열대 x ±6.8보다 안쪽). 문마다 손님 3명이 z 0 · +0.9 · −0.9에 서고, 셋 모두 노점까지 곧은 길이
        //   몸 반지름(0.373u) 안에 다른 콜라이더가 없다(expansionContent.stage8.test.js). 빨간포차·왕붕어빵 동쪽, 꿀단지 호떡 서쪽.
        //   따순손(대체 세일 자리): 동쪽 x 6.0에서 세 자리가 다 트이는 z는 8.70~9.75뿐(위는 뻥튀기 기계, 아래는 솜사탕 노점)이라 문 두 개가
        //   들어가지 않는다 — 동쪽 (6.0, 9.2) 하나 + 서쪽 (−6.0, 4.0) 하나. 건물 판매처(약국·문방구) 문은 그대로 x ±7.8.
        "marketStalls": [
          { "shopId": "kingBungeoppang", "obstacleId": "exp_s8_stall_wa3", "nameKo": "왕붕어빵", "design": "mascot", "hasVendor": true, "counterRadiusUnits": 1.0, "counterRadiusBlocks": 0.25,
            "counterUnits": [-1.22, -6.5], "counterBlocks": [-0.305, -1.625], "vendorUnits": [0.38, -7.65], "vendorBlocks": [0.095, -1.9125], "vendorYawDeg": 180,
            "saleCrowdDoorsUnits": [[6.0, -9.0], [6.0, -6.0]], "saleCrowdDoorsBlocks": [[1.5, -2.25], [1.5, -1.5]],
            "itemIds": ["bungeoppang"] },
          { "shopId": "redPocha", "obstacleId": "exp_s8_stall_ea1", "nameKo": "빨간포차", "design": "kitPocha", "hasVendor": true, "counterRadiusUnits": 1.0, "counterRadiusBlocks": 0.25,
            "counterUnits": [0.25, -12.27], "counterBlocks": [0.0625, -3.0675], "vendorUnits": [1.91, -13.38], "vendorBlocks": [0.4775, -3.345], "vendorYawDeg": 183,
            "saleCrowdDoorsUnits": [[6.0, -14.81], [6.0, -11.81]], "saleCrowdDoorsBlocks": [[1.5, -3.7025], [1.5, -2.9525]],
            "itemIds": ["fishcakeBroth", "spicyTteokbokki"] },
          { "shopId": "warmHands", "obstacleId": "exp_s8_stall_wb1", "nameKo": "따순손", "design": "kitEggBread", "hasVendor": true, "counterRadiusUnits": 1.0, "counterRadiusBlocks": 0.25,
            "counterUnits": [-1.16, 12.33], "counterBlocks": [-0.29, 3.0825], "vendorUnits": [0.21, 10.87], "vendorBlocks": [0.0525, 2.7175], "vendorYawDeg": 170,
            "saleCrowdDoorsUnits": [[6.0, 9.2], [-6.0, 4.0]], "saleCrowdDoorsBlocks": [[1.5, 2.3], [-1.5, 1.0]],
            "itemIds": ["eggBread", "roastedSweetPotato"] },
          { "shopId": "honeyHotteok", "obstacleId": "exp_s8_stall_eb1", "nameKo": "꿀단지 호떡", "design": "kitHotteok", "hasVendor": true, "counterRadiusUnits": 1.0, "counterRadiusBlocks": 0.25,
            "counterUnits": [1.16, 7.83], "counterBlocks": [0.29, 1.9575], "vendorUnits": [-0.21, 6.37], "vendorBlocks": [-0.0525, 1.5925], "vendorYawDeg": 190,
            "saleCrowdDoorsUnits": [[-6.0, 5.8], [-6.0, 8.8]], "saleCrowdDoorsBlocks": [[-1.5, 1.45], [-1.5, 2.2]],
            "itemIds": ["honeyHotteok"] }
        ],
        // 가게 건물(경계 밖 정면, 매대는 가장자리 띠) — 부서지지 않는다.
        "marketShops": [
          { "shopId": "pharmacy", "nameKo": "JY약국", "building": true, "hasVendor": false, "counterRadiusUnits": 1.6, "counterRadiusBlocks": 0.4,
            "counterUnits": [-7.36, 0], "counterBlocks": [-1.84, 0.0],
            "saleCrowdDoorsUnits": [[-7.8, -2.5], [-7.8, 2.5]], "saleCrowdDoorsBlocks": [[-1.95, -0.625], [-1.95, 0.625]],
            "itemIds": ["redPotion", "orangePotion", "bluePotion", "greenPotion", "purplePotion", "yellowPotion"] },
          { "shopId": "stationery", "nameKo": "참잘했어요 문방구", "building": true, "hasVendor": false, "counterRadiusUnits": 1.6, "counterRadiusBlocks": 0.4,
            "counterUnits": [7.36, 0], "counterBlocks": [1.84, 0.0],
            "saleCrowdDoorsUnits": [[7.8, -2.5], [7.8, 2.5]], "saleCrowdDoorsBlocks": [[1.95, -0.625], [1.95, 0.625]],
            "itemIds": ["workbookBundle", "cheerSticker"] }
        ],
        // 마네킹 기습 앵커(E116, 'shop_doors' 경로): 옷가게 「꼬까옷」 앞 둘, 「반짝액세서리」 앞 하나.
        "ambushAnchorsUnits": [
          [-6.8, 4.5],
          [-6.8, 7.0],
          [6.8, 5.5]
        ],
        "ambushAnchorsBlocks": [
          [-1.7, 1.125],
          [-1.7, 1.75],
          [1.7, 1.375]
        ],
        // 랜드마크(구역마다 하나, 기획 §3-7). 비주얼 전용 좌표(콜라이더는 위 obstacles만).
        "landmarksUnits": {
          "northGateArch": [0, -18.6],
          "bungeoppangMascotStall": [-1.22, -7.5],
          "clockTower": [0, 0],
          "popMachine": [4.0, 12.0],
          "southGateArch": [0, 18.6],
          "exitBike": [0, 14.5]
        },
        "portalMode": "anchor",
        // 2026-12-06 탈출구는 늘 남문 앵커(lib/portalPlacement.js) — 접근 경로 검사(L자·옆 통로)가 노점 콜라이더에 막혀
        //   서 있을 수 있는 자리의 17%에서 무작위 먼 자리로 넘어갔다(balanceqa 210초 생존 94판 중 34판). 지도는 노점 사이 틈으로 늘 이어져 있다.
        "portalAnchorAlways": true,
        // 탈출구 = 남문 밖 주차장 입구, 끝에서 3.5u 안쪽(스6·스7 규칙과 같다).
        "portalAnchorUnits": [
          0,
          0,
          14.5
        ],
        "portalAnchorBlocks": [
          0,
          0,
          3.625
        ],
        // 보스 B12 상인회장: 시계탑 남쪽 광장(2026-12-06 — 예전 (0, −2.8) 북쪽은 게임 카메라에서 시계탑에 가렸다).
        // 시계탑 콜라이더(z ±0.9)와 2.1u, 그 밖 방향 콜라이더와 2.87u 이상(2026-12-09 A2 — 예전 노점 wb1·eb1 안쪽 면과 2.18u).
        "bossAnchorUnits": [
          0,
          0,
          3
        ],
        "bossAnchorBlocks": [
          0,
          0,
          0.75
        ]
      }
    },
    {
      "id": "stage9",
      "order": 9,
      "nameKo": "가면 축제극장",
      "themeKey": "theater",
      "palette": "보라·호박",
      "spectacle": "층층이 떠 있는 관람석, 거대 가면 장식, 외곽 커튼과 회전 조명",
      "lesson": "조명 직선 → 리본 부채꼴 → 고리 내부",
      "enemyIds": [
        "E28",
        "E29",
        "E30"
      ],
      "bossId": "B08",
      "durationSec": 240,
      "bossSec": 150,
      "portalSec": 210,
      "matildaWarningSec": 205,
      "matildaSec": 210,
      "mapHalfXUnits": 7.5,
      "mapHalfXBlocks": 1.875,
      "mapHalfZUnits": 19.2,
      "mapHalfZBlocks": 4.8,
      "unlockClearsKey": "stage8Clears",
      "unlockClearsRequired": 1,
      "clearRecordKey": "stage9Clears",
      "bestRecordKey": "stage9BestSurvivalSec",
      "nextStageId": "stage10",
      "spawnClock": "gameplayElapsedSec",
      "stageHpMultiplier": 1,
      "newEnemyHpMode": "absolute",
      "existingEnemyHpMultiplier": 4.2998169599999985,
      "milestones": [
        {
          "sec": 48,
          "gold": 9
        },
        {
          "sec": 144,
          "gold": 11
        },
        {
          "sec": 192,
          "gold": 15
        },
        {
          "sec": 240,
          "gold": 28
        }
      ],
      "events": [
        {
          "sec": 5,
          "type": "E28",
          "count": 6
        },
        {
          "sec": 24,
          "type": "E28",
          "count": 8
        },
        {
          "sec": 40,
          "type": "E29",
          "count": 2
        },
        {
          "sec": 60,
          "type": "E28",
          "count": 8
        },
        {
          "sec": 60,
          "type": "E29",
          "count": 3
        },
        {
          "sec": 72,
          "type": "E30",
          "count": 1
        },
        {
          "sec": 96,
          "type": "E28",
          "count": 8
        },
        {
          "sec": 96,
          "type": "E29",
          "count": 4
        },
        {
          "sec": 110,
          "type": "E07",
          "count": 3
        },
        {
          "sec": 110,
          "type": "E02",
          "count": 3
        },
        {
          "sec": 120,
          "type": "E28",
          "count": 8
        },
        {
          "sec": 120,
          "type": "E30",
          "count": 2
        },
        {
          "sec": 144,
          "type": "E29",
          "count": 4
        },
        {
          "sec": 144,
          "type": "E30",
          "count": 2
        },
        {
          "sec": 150,
          "type": "B08",
          "count": 1
        },
        {
          "sec": 168,
          "type": "E28",
          "count": 8
        },
        {
          "sec": 168,
          "type": "E29",
          "count": 3
        },
        {
          "sec": 184,
          "type": "E28",
          "count": 8
        },
        {
          "sec": 184,
          "type": "E30",
          "count": 2
        },
        {
          "sec": 200,
          "type": "E29",
          "count": 4
        },
        {
          "sec": 216,
          "type": "E28",
          "count": 8
        },
        {
          "sec": 216,
          "type": "E29",
          "count": 3
        },
        {
          "sec": 216,
          "type": "E30",
          "count": 2
        }
      ],
      "bonusEvents": [
        {
          "sec": 90,
          "type": "E08",
          "count": 1
        },
        {
          "sec": 180,
          "type": "E08",
          "count": 1
        }
      ],
      "overtime": {
        "startSec": 300,
        "intervalSec": 30,
        "count": 30,
        "mixedTypes": [
          "E28",
          "E29",
          "E30"
        ],
        "scaleStartSec": 300,
        "scaleIntervalSec": 90,
        "scaleStep": 0.1
      },
      "scoreStageBonus": 480,
      "spawnPolicy": {
        "minDistanceUnits": 8.5,
        "minDistanceBlocks": 2.125,
        "maxDistanceUnits": 12.5,
        "maxDistanceBlocks": 3.125,
        "maxAttempts": 16,
        "unsafeAction": "skip_individual",
        "introSpecialDelayMs": 2500,
        "formation": "ring_safe_candidates",
        "bossSpawnDistanceUnits": 6,
        "bossSpawnDistanceBlocks": 1.5
      },
      "layout": {
        "layoutId": "expansion_theater",
        "centralSafeHalfXUnits": 2,
        "centralSafeHalfXBlocks": 0.5,
        "clearLaneWidthUnits": 2,
        "clearLaneWidthBlocks": 0.5,
        "obstacles": [
          {
            "id": "exp_s9_prop_1",
            "xUnits": -4,
            "xBlocks": -1.0,
            "zUnits": -10,
            "zBlocks": -2.5,
            "halfXUnits": 0.6,
            "halfXBlocks": 0.15,
            "halfZUnits": 1,
            "halfZBlocks": 0.25
          },
          {
            "id": "exp_s9_prop_2",
            "xUnits": 4,
            "xBlocks": 1.0,
            "zUnits": -5,
            "zBlocks": -1.25,
            "halfXUnits": 0.6,
            "halfXBlocks": 0.15,
            "halfZUnits": 1,
            "halfZBlocks": 0.25
          },
          {
            "id": "exp_s9_prop_3",
            "xUnits": -4,
            "xBlocks": -1.0,
            "zUnits": 2,
            "zBlocks": 0.5,
            "halfXUnits": 0.6,
            "halfXBlocks": 0.15,
            "halfZUnits": 1,
            "halfZBlocks": 0.25
          },
          {
            "id": "exp_s9_prop_4",
            "xUnits": 4,
            "xBlocks": 1.0,
            "zUnits": 9,
            "zBlocks": 2.25,
            "halfXUnits": 0.6,
            "halfXBlocks": 0.15,
            "halfZUnits": 1,
            "halfZBlocks": 0.25
          }
        ],
        "portalAnchorUnits": [
          0,
          0,
          -16
        ],
        "portalAnchorBlocks": [
          0,
          0,
          -4
        ]
      }
    },
    {
      "id": "stage10",
      "order": 10,
      "nameKo": "폭풍 옥상발전소",
      "themeKey": "rooftop",
      "palette": "군청·전기노랑",
      "spectacle": "거대한 외곽 터빈, 번개 구름과 도심 실루엣, 하늘을 가르는 피뢰탑",
      "lesson": "십자 격자 빈칸 → 고리 안쪽 → 최종 복합 회피",
      "enemyIds": [
        "E31",
        "E32",
        "E33"
      ],
      "bossId": "B09",
      "durationSec": 240,
      "bossSec": 150,
      "portalSec": 210,
      "matildaWarningSec": 205,
      "matildaSec": 210,
      "mapHalfXUnits": 7.5,
      "mapHalfXBlocks": 1.875,
      "mapHalfZUnits": 19.2,
      "mapHalfZBlocks": 4.8,
      "unlockClearsKey": "stage9Clears",
      "unlockClearsRequired": 1,
      "clearRecordKey": "stage10Clears",
      "bestRecordKey": "stage10BestSurvivalSec",
      "nextStageId": null,
      "spawnClock": "gameplayElapsedSec",
      "stageHpMultiplier": 1,
      "newEnemyHpMode": "absolute",
      "existingEnemyHpMultiplier": 5.1597803519999985,
      "milestones": [
        {
          "sec": 48,
          "gold": 10
        },
        {
          "sec": 144,
          "gold": 12
        },
        {
          "sec": 192,
          "gold": 16
        },
        {
          "sec": 240,
          "gold": 30
        }
      ],
      "events": [
        {
          "sec": 5,
          "type": "E31",
          "count": 6
        },
        {
          "sec": 24,
          "type": "E31",
          "count": 8
        },
        {
          "sec": 40,
          "type": "E32",
          "count": 2
        },
        {
          "sec": 60,
          "type": "E31",
          "count": 8
        },
        {
          "sec": 60,
          "type": "E32",
          "count": 3
        },
        {
          "sec": 72,
          "type": "E33",
          "count": 1
        },
        {
          "sec": 96,
          "type": "E31",
          "count": 8
        },
        {
          "sec": 96,
          "type": "E32",
          "count": 4
        },
        {
          "sec": 110,
          "type": "E07",
          "count": 3
        },
        {
          "sec": 110,
          "type": "E02",
          "count": 3
        },
        {
          "sec": 120,
          "type": "E31",
          "count": 8
        },
        {
          "sec": 120,
          "type": "E33",
          "count": 2
        },
        {
          "sec": 144,
          "type": "E32",
          "count": 4
        },
        {
          "sec": 144,
          "type": "E33",
          "count": 2
        },
        {
          "sec": 150,
          "type": "B09",
          "count": 1
        },
        {
          "sec": 168,
          "type": "E31",
          "count": 8
        },
        {
          "sec": 168,
          "type": "E32",
          "count": 3
        },
        {
          "sec": 184,
          "type": "E31",
          "count": 8
        },
        {
          "sec": 184,
          "type": "E33",
          "count": 2
        },
        {
          "sec": 200,
          "type": "E32",
          "count": 4
        },
        {
          "sec": 216,
          "type": "E31",
          "count": 8
        },
        {
          "sec": 216,
          "type": "E32",
          "count": 3
        },
        {
          "sec": 216,
          "type": "E33",
          "count": 2
        }
      ],
      "bonusEvents": [
        {
          "sec": 90,
          "type": "E08",
          "count": 1
        },
        {
          "sec": 180,
          "type": "E08",
          "count": 1
        }
      ],
      "overtime": {
        "startSec": 300,
        "intervalSec": 30,
        "count": 30,
        "mixedTypes": [
          "E31",
          "E32",
          "E33"
        ],
        "scaleStartSec": 300,
        "scaleIntervalSec": 90,
        "scaleStep": 0.1
      },
      "scoreStageBonus": 540,
      "spawnPolicy": {
        "minDistanceUnits": 8.5,
        "minDistanceBlocks": 2.125,
        "maxDistanceUnits": 12.5,
        "maxDistanceBlocks": 3.125,
        "maxAttempts": 16,
        "unsafeAction": "skip_individual",
        "introSpecialDelayMs": 2500,
        "formation": "ring_safe_candidates",
        "bossSpawnDistanceUnits": 6,
        "bossSpawnDistanceBlocks": 1.5
      },
      "layout": {
        "layoutId": "expansion_rooftop",
        "centralSafeHalfXUnits": 2,
        "centralSafeHalfXBlocks": 0.5,
        "clearLaneWidthUnits": 2,
        "clearLaneWidthBlocks": 0.5,
        "obstacles": [
          {
            "id": "exp_s10_prop_1",
            "xUnits": -4,
            "xBlocks": -1.0,
            "zUnits": -10,
            "zBlocks": -2.5,
            "halfXUnits": 0.6,
            "halfXBlocks": 0.15,
            "halfZUnits": 1,
            "halfZBlocks": 0.25
          },
          {
            "id": "exp_s10_prop_2",
            "xUnits": 4,
            "xBlocks": 1.0,
            "zUnits": -5,
            "zBlocks": -1.25,
            "halfXUnits": 0.6,
            "halfXBlocks": 0.15,
            "halfZUnits": 1,
            "halfZBlocks": 0.25
          },
          {
            "id": "exp_s10_prop_3",
            "xUnits": -4,
            "xBlocks": -1.0,
            "zUnits": 2,
            "zBlocks": 0.5,
            "halfXUnits": 0.6,
            "halfXBlocks": 0.15,
            "halfZUnits": 1,
            "halfZBlocks": 0.25
          },
          {
            "id": "exp_s10_prop_4",
            "xUnits": 4,
            "xBlocks": 1.0,
            "zUnits": 9,
            "zBlocks": 2.25,
            "halfXUnits": 0.6,
            "halfXBlocks": 0.15,
            "halfZUnits": 1,
            "halfZBlocks": 0.25
          }
        ],
        "portalAnchorUnits": [
          0,
          0,
          -16
        ],
        "portalAnchorBlocks": [
          0,
          0,
          -4
        ]
      }
    }
  ],
  "enemies": [
    {
      "id": "E19",
      "typeCode": 17,
      "nameKo": "조회 줄서기 좀비",
      "stageId": "stage6",
      // 2026-12-12 난이도 재조정(final-spec perStage.stage6): 30 → 22 — 밥줄 HP S5 17 < S6 22 < S7 23 < S8 28 단조. xp 6 그대로.
      "hp": 22,
      "speedUnitsPerSec": 0.6,
      "speedBlocksPerSec": 0.15,
      "contactDamage": 10,
      "xpPerTextbook": 6,
      "textbookChance": 0.3,
      "goldDrop": 0,
      "scale": 1.0,
      "contactDistUnits": 0.28,
      "contactDistBlocks": 0.07,
      "behaviorId": "chase",
      "silhouette": "앞으로 나란히 뻗은 두 팔, 챙 달린 체육모자, 가슴 흰 명찰",
      "studioItemId": "zombie-e19",
      "modelKey": "expansion-e19",
      "maxConcurrentSpecial": 2
    },
    {
      "id": "E20",
      "typeCode": 18,
      "nameKo": "국민체조 좀비",
      "stageId": "stage6",
      "hp": 64,
      "speedUnitsPerSec": 0.55,
      "speedBlocksPerSec": 0.1375,
      "contactDamage": 10,
      "xpPerTextbook": 12,
      "textbookChance": 0.3,
      "goldDrop": 0,
      "scale": 1.1,
      "contactDistUnits": 0.3,
      "contactDistBlocks": 0.075,
      "behaviorId": "ring",
      "silhouette": "옆으로 쭉 벌린 T자 팔, 빨간 머리띠, 가슴 등번호판",
      "studioItemId": "zombie-e20",
      "modelKey": "expansion-e20",
      "maxConcurrentSpecial": 2,
      "attackDamage": 7
    },
    {
      "id": "E21",
      "typeCode": 19,
      "nameKo": "계주 바통 좀비",
      "stageId": "stage6",
      "hp": 36,
      "speedUnitsPerSec": 1.1,
      "speedBlocksPerSec": 0.275,
      "contactDamage": 9,
      "xpPerTextbook": 8,
      "textbookChance": 0.3,
      "goldDrop": 0,
      "scale": 0.9,
      "contactDistUnits": 0.25,
      "contactDistBlocks": 0.0625,
      "behaviorId": "dash",
      "silhouette": "앞으로 숙인 몸, 오른손 노란 바통, 대각선 어깨띠",
      "studioItemId": "zombie-e21",
      "modelKey": "expansion-e21",
      "maxConcurrentSpecial": 2
    },
    {
      "id": "E22",
      "typeCode": 20,
      "nameKo": "배양액 좀비",
      "stageId": "stage7",
      "hp": 56,
      "speedUnitsPerSec": 0.56,
      "speedBlocksPerSec": 0.14,
      "contactDamage": 11,
      "xpPerTextbook": 12,
      "textbookChance": 0.3,
      "goldDrop": 0,
      "scale": 1.05,
      "contactDistUnits": 0.3,
      "contactDistBlocks": 0.075,
      "behaviorId": "trail",
      "silhouette": "투명 원통 배낭과 방울 형태 어깨",
      "studioItemId": "zombie-e22",
      "modelKey": "expansion-e22",
      "maxConcurrentSpecial": 2
    },
    {
      "id": "E23",
      "typeCode": 21,
      "nameKo": "자석실험 좀비",
      "stageId": "stage7",
      "hp": 88,
      "speedUnitsPerSec": 0.46,
      "speedBlocksPerSec": 0.115,
      "contactDamage": 13,
      "xpPerTextbook": 18,
      "textbookChance": 0.3,
      "goldDrop": 0,
      "scale": 1.2,
      "contactDistUnits": 0.34,
      "contactDistBlocks": 0.085,
      "behaviorId": "pulse",
      "silhouette": "커다란 U자 자석과 벌어진 장갑 손",
      "studioItemId": "zombie-e23",
      "modelKey": "expansion-e23",
      "maxConcurrentSpecial": 2
    },
    {
      "id": "E24",
      "typeCode": 22,
      "nameKo": "보안경돌격 좀비",
      "stageId": "stage7",
      "hp": 44,
      "speedUnitsPerSec": 0.72,
      "speedBlocksPerSec": 0.18,
      "contactDamage": 10,
      "xpPerTextbook": 11,
      "textbookChance": 0.3,
      "goldDrop": 0,
      "scale": 0.95,
      "contactDistUnits": 0.26,
      "contactDistBlocks": 0.065,
      "behaviorId": "dash",
      "silhouette": "넓은 고글과 앞으로 숙인 삼각 어깨",
      "studioItemId": "zombie-e24",
      "modelKey": "expansion-e24",
      "maxConcurrentSpecial": 2
    },
    {
      "id": "E25",
      "typeCode": 23,
      "nameKo": "분무정원 좀비",
      "stageId": "stage8",
      "hp": 64,
      "speedUnitsPerSec": 0.52,
      "speedBlocksPerSec": 0.13,
      "contactDamage": 11,
      "xpPerTextbook": 14,
      "textbookChance": 0.3,
      "goldDrop": 0,
      "scale": 1.05,
      "contactDistUnits": 0.3,
      "contactDistBlocks": 0.075,
      "behaviorId": "fan",
      "silhouette": "꽃잎 후드와 길게 뻗은 분무기",
      "studioItemId": "zombie-e25",
      "modelKey": "expansion-e25",
      "maxConcurrentSpecial": 2
    },
    {
      "id": "E26",
      "typeCode": 24,
      "nameKo": "덩굴견인 좀비",
      "stageId": "stage8",
      "hp": 100,
      "speedUnitsPerSec": 0.44,
      "speedBlocksPerSec": 0.11,
      "contactDamage": 14,
      "xpPerTextbook": 20,
      "textbookChance": 0.3,
      "goldDrop": 0,
      "scale": 1.25,
      "contactDistUnits": 0.34,
      "contactDistBlocks": 0.085,
      "behaviorId": "rootline",
      "silhouette": "덩굴 한쪽 팔과 둥근 화분 하체",
      "studioItemId": "zombie-e26",
      "modelKey": "expansion-e26",
      "maxConcurrentSpecial": 2
    },
    {
      "id": "E27",
      "typeCode": 25,
      "nameKo": "종자도약 좀비",
      "stageId": "stage8",
      "hp": 40,
      "speedUnitsPerSec": 0.8,
      "speedBlocksPerSec": 0.2,
      "contactDamage": 9,
      "xpPerTextbook": 10,
      "textbookChance": 0.3,
      "goldDrop": 0,
      "scale": 0.85,
      "contactDistUnits": 0.24,
      "contactDistBlocks": 0.06,
      "behaviorId": "hop",
      "silhouette": "씨앗 꼬투리 등과 긴 접힌 무릎",
      "studioItemId": "zombie-e27",
      "modelKey": "expansion-e27",
      "maxConcurrentSpecial": 2
    },
    {
      "id": "E28",
      "typeCode": 26,
      "nameKo": "조명기사 좀비",
      "stageId": "stage9",
      "hp": 76,
      "speedUnitsPerSec": 0.55,
      "speedBlocksPerSec": 0.1375,
      "contactDamage": 12,
      "xpPerTextbook": 16,
      "textbookChance": 0.3,
      "goldDrop": 0,
      "scale": 1.1,
      "contactDistUnits": 0.3,
      "contactDistBlocks": 0.075,
      "behaviorId": "beam",
      "silhouette": "사각 스포트라이트 머리와 긴 스탠드 팔",
      "studioItemId": "zombie-e28",
      "modelKey": "expansion-e28",
      "maxConcurrentSpecial": 2
    },
    {
      "id": "E29",
      "typeCode": 27,
      "nameKo": "리본무용 좀비",
      "stageId": "stage9",
      "hp": 46,
      "speedUnitsPerSec": 1.0,
      "speedBlocksPerSec": 0.25,
      "contactDamage": 9,
      "xpPerTextbook": 12,
      "textbookChance": 0.3,
      "goldDrop": 0,
      "scale": 0.9,
      "contactDistUnits": 0.24,
      "contactDistBlocks": 0.06,
      "behaviorId": "orbit",
      "silhouette": "S자 리본 팔과 넓은 주름 치마",
      "studioItemId": "zombie-e29",
      "modelKey": "expansion-e29",
      "maxConcurrentSpecial": 2
    },
    {
      "id": "E30",
      "typeCode": 28,
      "nameKo": "북채행진 좀비",
      "stageId": "stage9",
      "hp": 120,
      "speedUnitsPerSec": 0.42,
      "speedBlocksPerSec": 0.105,
      "contactDamage": 15,
      "xpPerTextbook": 24,
      "textbookChance": 0.3,
      "goldDrop": 0,
      "scale": 1.3,
      "contactDistUnits": 0.36,
      "contactDistBlocks": 0.09,
      "behaviorId": "ring",
      "silhouette": "큰 원형 북 배와 양손 북채",
      "studioItemId": "zombie-e30",
      "modelKey": "expansion-e30",
      "maxConcurrentSpecial": 2
    },
    {
      "id": "E31",
      "typeCode": 29,
      "nameKo": "전선수리 좀비",
      "stageId": "stage10",
      "hp": 84,
      "speedUnitsPerSec": 0.6,
      "speedBlocksPerSec": 0.15,
      "contactDamage": 13,
      "xpPerTextbook": 18,
      "textbookChance": 0.3,
      "goldDrop": 0,
      "scale": 1.05,
      "contactDistUnits": 0.3,
      "contactDistBlocks": 0.075,
      "behaviorId": "cross",
      "silhouette": "번개 모양 절연 머리와 케이블 릴 등",
      "studioItemId": "zombie-e31",
      "modelKey": "expansion-e31",
      "maxConcurrentSpecial": 2
    },
    {
      "id": "E32",
      "typeCode": 30,
      "nameKo": "풍향계질주 좀비",
      "stageId": "stage10",
      "hp": 52,
      "speedUnitsPerSec": 1.15,
      "speedBlocksPerSec": 0.2875,
      "contactDamage": 10,
      "xpPerTextbook": 13,
      "textbookChance": 0.3,
      "goldDrop": 0,
      "scale": 0.9,
      "contactDistUnits": 0.24,
      "contactDistBlocks": 0.06,
      "behaviorId": "dash",
      "silhouette": "화살표 풍향계 어깨와 납작한 날개 소매",
      "studioItemId": "zombie-e32",
      "modelKey": "expansion-e32",
      "maxConcurrentSpecial": 2
    },
    {
      "id": "E33",
      "typeCode": 31,
      "nameKo": "축전지운반 좀비",
      "stageId": "stage10",
      "hp": 140,
      "speedUnitsPerSec": 0.4,
      "speedBlocksPerSec": 0.1,
      "contactDamage": 16,
      "xpPerTextbook": 28,
      "textbookChance": 0.3,
      "goldDrop": 0,
      "scale": 1.35,
      "contactDistUnits": 0.38,
      "contactDistBlocks": 0.095,
      "behaviorId": "pulse",
      "silhouette": "등의 거대한 원통 축전지 두 개",
      "studioItemId": "zombie-e33",
      "modelKey": "expansion-e33",
      "maxConcurrentSpecial": 2
    }
  ],
  "bosses": [
    {
      "id": "B05",
      "typeCode": 32,
      "nameKo": "교장 선생님 좀비",
      "stageId": "stage6",
      "hp": 2150,
      "speedUnitsPerSec": 0.5,
      "speedBlocksPerSec": 0.125,
      "contactDamage": 22,
      "scale": 2.2,
      "contactDistUnits": 0.4,
      "contactDistBlocks": 0.1,
      "xp": 0,
      "studioItemId": "zombie-b05",
      "modelKey": "expansion-b05",
      "silhouette": "넓은 정장 어깨, 대머리와 동그란 안경, 입가의 손마이크",
      "enrageHpRatio": 0.5,
      "enrageTransitionMs": 1500,
      "firstAttackDelayMs": 2500,
      "textbooks": 4,
      "textbookXp": 45,
      "gold": 10,
      "patterns": [
        // 2026-12-05 보스 특수기 업그레이드(Terry 승인) — 규칙 정본 lib/bossSpecials.js. 피해 = 지금 HP의 %(damageRatio), 기술 하나 합 ≤ 35%.
        // damage = HP를 읽지 못할 때만 쓰는 고정 폴백(100 HP 기준 같은 값).
        // 「끝나지 않는 훈화」(훈화 고리 대체): 1.2초 노란 화살표(틈 방향) 뒤 보스에서 음파 고리 3개가 0.7초 간격으로 퍼진다.
        //   3u/s(0.75블록/s), 폭 0.8u(0.2블록), 반지름 0.8 → 8u(2 블록), 고리마다 60° 틈, 틈은 고리마다 40°씩 돈다. 고리당 14%.
        {
          "id": "b05_p1",
          "nameKo": "끝나지 않는 훈화",
          "special": "wave_rings",
          "windupMs": 1200,
          "activeMs": 3800,
          "recoveryMs": 1000,
          "standAfterMs": 1000,
          "cooldownMs": 9000,
          "phase2CooldownMs": 8000,
          "rangeUnits": 8,
          "rangeBlocks": 2,
          "widthUnits": 0.8,
          "widthBlocks": 0.2,
          "arrowLeadMs": 1200,
          "ringCount": 3,
          "ringIntervalMs": 700,
          "ringSpeedUnitsPerSec": 3,
          "ringSpeedBlocksPerSec": 0.75,
          "ringWidthUnits": 0.8,
          "ringWidthBlocks": 0.2,
          "ringStartRadiusUnits": 0.8,
          "ringStartRadiusBlocks": 0.2,
          "ringMaxRadiusUnits": 8,
          "ringMaxRadiusBlocks": 2,
          "gapDeg": 60,
          "gapStepDeg": 40,
          "variantAttempts": 6,
          "damageRatio": 0.14,
          "damage": 14,
          "ringSfx": "b05WaveHum",
          "maxHitsPerTarget": 3,
          "shape": "wave_rings",
          "origin": "boss_snapshot",
          "targetLockedAtWindupStart": true,
          "ignoresSightBlockers": true
        },
        // 「교가 제창 3절」: 플레이어 자리에 잠긴 십자(팔 7u, 폭 0.8u)를 0.9초 간격으로 3번(기본 → 45° → 기본). 절마다 예고 1.4초, 12%.
        {
          "id": "b05_p2",
          "nameKo": "교가 제창 3절",
          "special": "cross_seq",
          "windupMs": 1400,
          "activeMs": 350,
          "recoveryMs": 1000,
          "standAfterMs": 1000,
          "cooldownMs": 7000,
          "phase2CooldownMs": 6000,
          "rangeUnits": 7,
          "rangeBlocks": 1.75,
          "widthUnits": 0.8,
          "widthBlocks": 0.2,
          "verseIntervalMs": 900,
          "verseAnglesDeg": [0, 45, 0],
          "verseSfx": "anthemSting",
          "damageRatio": 0.12,
          "damage": 12,
          "maxHitsPerTarget": 3,
          "shape": "cross",
          "origin": "player_snapshot",
          "angleDeg": 0,
          "targetLockedAtWindupStart": true
        }
      ],
      "summon": {
        "id": "b05_summon",
        "nameKo": "운동장 10바퀴",
        "type": "E21",
        "count": 6,
        "formation": "track_lanes",
        "warningMs": 1200,
        "firstDelayMs": 12000,
        "intervalMs": 30000,
        "phase2IntervalMs": 25000,
        "summonOnEnrage": true
      }
    },
    {
      "id": "B06",
      "typeCode": 33,
      "nameKo": "융합과학교사",
      "stageId": "stage7",
      "hp": 2000,
      "speedUnitsPerSec": 0.5,
      "speedBlocksPerSec": 0.125,
      "contactDamage": 21,
      "scale": 2,
      "contactDistUnits": 0.4,
      "contactDistBlocks": 0.1,
      "xp": 0,
      "studioItemId": "zombie-b06",
      "modelKey": "expansion-b06",
      "silhouette": "쌍구형 반응기 어깨와 길고 가는 집게 팔",
      "enrageHpRatio": 0.5,
      "enrageTransitionMs": 1500,
      "firstAttackDelayMs": 2500,
      "textbooks": 3,
      "textbookXp": 40,
      "gold": 10,
      "patterns": [
        {
          "id": "b06_p1",
          "nameKo": "반응폭발",
          "windupMs": 1400,
          "activeMs": 350,
          "recoveryMs": 1400,
          "cooldownMs": 6000,
          "phase2CooldownMs": 5200,
          "rangeUnits": 1.6,
          "rangeBlocks": 0.4,
          "widthUnits": 0,
          "widthBlocks": 0.0,
          "damage": 20,
          "maxHitsPerTarget": 1,
          "shape": "disk",
          "origin": "player_snapshot",
          "targetLockedAtWindupStart": true
        },
        {
          "id": "b06_p2",
          "nameKo": "시험관삼연",
          "windupMs": 1600,
          "activeMs": 350,
          "recoveryMs": 1400,
          "cooldownMs": 6000,
          "phase2CooldownMs": 5200,
          "rangeUnits": 1.2,
          "rangeBlocks": 0.3,
          "widthUnits": 0,
          "widthBlocks": 0.0,
          "damage": 20,
          "maxHitsPerTarget": 1,
          "shape": "three_disks",
          "origin": "player_snapshot",
          "offsetsUnits": [
            [
              -2,
              0
            ],
            [
              0,
              0
            ],
            [
              2,
              0
            ]
          ],
          "offsetsBlocks": [
            [
              -0.5,
              0
            ],
            [
              0,
              0
            ],
            [
              0.5,
              0
            ]
          ],
          "targetLockedAtWindupStart": true
        }
      ]
    },
    {
      "id": "B07",
      "typeCode": 34,
      "nameKo": "온실관리장",
      "stageId": "stage8",
      "hp": 2200,
      "speedUnitsPerSec": 0.48,
      "speedBlocksPerSec": 0.12,
      "contactDamage": 22,
      "scale": 2,
      "contactDistUnits": 0.4,
      "contactDistBlocks": 0.1,
      "xp": 0,
      "studioItemId": "zombie-b07",
      "modelKey": "expansion-b07",
      "silhouette": "꽃봉오리 머리와 계단식 화분 망토",
      "enrageHpRatio": 0.5,
      "enrageTransitionMs": 1500,
      "firstAttackDelayMs": 2500,
      "textbooks": 3,
      "textbookXp": 40,
      "gold": 12,
      "patterns": [
        {
          "id": "b07_p1",
          "nameKo": "덩굴쐐기",
          "windupMs": 1400,
          "activeMs": 350,
          "recoveryMs": 1400,
          "cooldownMs": 6000,
          "phase2CooldownMs": 5200,
          "rangeUnits": 4,
          "rangeBlocks": 1.0,
          "widthUnits": 0.7,
          "widthBlocks": 0.175,
          "damage": 22,
          "maxHitsPerTarget": 1,
          "shape": "three_lines",
          "origin": "boss_snapshot",
          "anglesDeg": [
            -30,
            0,
            30
          ],
          "targetLockedAtWindupStart": true
        },
        {
          "id": "b07_p2",
          "nameKo": "개화원환",
          "windupMs": 1600,
          "activeMs": 350,
          "recoveryMs": 1400,
          "cooldownMs": 6000,
          "phase2CooldownMs": 5200,
          "rangeUnits": 2.4,
          "rangeBlocks": 0.6,
          "widthUnits": 0.5,
          "widthBlocks": 0.125,
          "damage": 22,
          "maxHitsPerTarget": 1,
          "shape": "annulus",
          "origin": "boss_snapshot",
          "targetLockedAtWindupStart": true
        }
      ]
    },
    {
      "id": "B08",
      "typeCode": 35,
      "nameKo": "가면지휘자",
      "stageId": "stage9",
      "hp": 2400,
      "speedUnitsPerSec": 0.52,
      "speedBlocksPerSec": 0.13,
      "contactDamage": 23,
      "scale": 2,
      "contactDistUnits": 0.4,
      "contactDistBlocks": 0.1,
      "xp": 0,
      "studioItemId": "zombie-b08",
      "modelKey": "expansion-b08",
      "silhouette": "반쪽 가면과 부채꼴 지휘봉 날개",
      "enrageHpRatio": 0.5,
      "enrageTransitionMs": 1500,
      "firstAttackDelayMs": 2500,
      "textbooks": 3,
      "textbookXp": 40,
      "gold": 14,
      "patterns": [
        {
          "id": "b08_p1",
          "nameKo": "교차조명",
          "windupMs": 1400,
          "activeMs": 350,
          "recoveryMs": 1400,
          "cooldownMs": 6000,
          "phase2CooldownMs": 5200,
          "rangeUnits": 5,
          "rangeBlocks": 1.25,
          "widthUnits": 0.7,
          "widthBlocks": 0.175,
          "damage": 24,
          "maxHitsPerTarget": 1,
          "shape": "cross",
          "origin": "boss_snapshot",
          "angleDeg": 0,
          "targetLockedAtWindupStart": true
        },
        {
          "id": "b08_p2",
          "nameKo": "커튼일격",
          "windupMs": 1600,
          "activeMs": 350,
          "recoveryMs": 1400,
          "cooldownMs": 6000,
          "phase2CooldownMs": 5200,
          "rangeUnits": 3.2,
          "rangeBlocks": 0.8,
          "widthUnits": 0,
          "widthBlocks": 0.0,
          "damage": 24,
          "maxHitsPerTarget": 1,
          "shape": "sector",
          "origin": "boss_snapshot",
          "angleDeg": 120,
          "targetLockedAtWindupStart": true
        }
      ]
    },
    {
      "id": "B09",
      "typeCode": 36,
      "nameKo": "폭풍교장",
      "stageId": "stage10",
      "hp": 2600,
      "speedUnitsPerSec": 0.54,
      "speedBlocksPerSec": 0.135,
      "contactDamage": 24,
      "scale": 2,
      "contactDistUnits": 0.4,
      "contactDistBlocks": 0.1,
      "xp": 0,
      "studioItemId": "zombie-b09",
      "modelKey": "expansion-b09",
      "silhouette": "피뢰침 왕관과 번개형 코트, 원형 발전기 지팡이",
      "enrageHpRatio": 0.5,
      "enrageTransitionMs": 1500,
      "firstAttackDelayMs": 2500,
      "textbooks": 3,
      "textbookXp": 40,
      "gold": 16,
      "patterns": [
        {
          "id": "b09_p1",
          "nameKo": "번개격자",
          "windupMs": 1400,
          "activeMs": 350,
          "recoveryMs": 1400,
          "cooldownMs": 6000,
          "phase2CooldownMs": 5200,
          "rangeUnits": 4.8,
          "rangeBlocks": 1.2,
          "widthUnits": 0.6,
          "widthBlocks": 0.15,
          "damage": 26,
          "maxHitsPerTarget": 1,
          "shape": "grid",
          "origin": "boss_snapshot",
          "lineOffsetsUnits": [
            -1.6,
            1.6
          ],
          "lineOffsetsBlocks": [
            -0.4,
            0.4
          ],
          "targetLockedAtWindupStart": true
        },
        {
          "id": "b09_p2",
          "nameKo": "폭풍눈",
          "windupMs": 1600,
          "activeMs": 350,
          "recoveryMs": 1400,
          "cooldownMs": 6000,
          "phase2CooldownMs": 5200,
          "rangeUnits": 2.8,
          "rangeBlocks": 0.7,
          "widthUnits": 0.5,
          "widthBlocks": 0.125,
          "damage": 26,
          "maxHitsPerTarget": 1,
          "shape": "annulus",
          "origin": "boss_snapshot",
          "targetLockedAtWindupStart": true
        }
      ]
    },
    // ── Stage 7 보스 B11 「학원 원장 좀비」(2026-11-29, 기획 정본 Planner/stage7_village_plan_20261129.md §5) ──
    // typeCode 121 = ENEMY_TYPE_NAMES 끝(115~120 마을 좀비 E107~E112 다음). 17~36 자리에는 들어가지 않는다(enemyEntityPool이 거른다).
    // 패턴은 '전단지 폭풍' 하나지만 확장 보스 런타임이 두 패턴을 번갈아 쓰므로 같은 수치 두 행(p1·p2)으로 둔다.
    // phase2MirrorSector: 격노(HP 30% 이하)에 같은 부채꼴을 반대쪽(180°)에도 하나 더 낸다(두 방향 전단지 폭풍).
    // '학원 차량 호출'(세로 버스)은 stage7 busHazard.bossCall — components/VillageBus.jsx가 낸다.
    {
      "id": "B11",
      "typeCode": 121,
      "nameKo": "학원 원장 좀비",
      "stageId": "stage7",
      "hp": 2300,
      "speedUnitsPerSec": 0.5,
      "speedBlocksPerSec": 0.125,
      "contactDamage": 22,
      "scale": 2.2,
      "contactDistUnits": 0.4,
      "contactDistBlocks": 0.1,
      "xp": 0,
      "studioItemId": "zombie-b11",
      "modelKey": "expansion-b11",
      "silhouette": "남색 정장과 노란 학원 배지, 안경, 서류 가방",
      "enrageHpRatio": 0.3,
      "enrageTransitionMs": 1500,
      "firstAttackDelayMs": 2500,
      "textbooks": 4,
      "textbookXp": 50,
      "gold": 11,
      "patterns": [
        // 2026-12-05 보스 특수기 업그레이드(Terry 승인) — 규칙 정본 lib/bossSpecials.js. 피해 = 지금 HP의 %, 기술 하나 합 ≤ 35%.
        // 패턴 선택: hpRatioMin(HP가 이보다 클 때만)·hpRatioMax(이하일 때만). 1페이즈(HP > 60%) = 전단지 ↔ 차량 호출,
        // 2페이즈(HP ≤ 60%) = 시험지 ↔ 차량 호출. 격노(HP ≤ 30%, enrageHpRatio)는 시험지 X 칸 5개·예고 1.2초.
        // 「전단지 폭풍」: 약한 견제(부채꼴 60°, 6u = 1.5블록), 지금 HP 10%, 1페이즈만.
        {
          "id": "b11_p1",
          "nameKo": "전단지 폭풍",
          "windupMs": 1000,
          "activeMs": 350,
          "recoveryMs": 1000,
          "standAfterMs": 1000,
          "cooldownMs": 7000,
          "phase2CooldownMs": 6000,
          "rangeUnits": 6,
          "rangeBlocks": 1.5,
          "widthUnits": 0,
          "widthBlocks": 0.0,
          "damageRatio": 0.1,
          "damage": 10,
          "hpRatioMin": 0.6,
          "maxHitsPerTarget": 1,
          "shape": "sector",
          "origin": "boss_snapshot",
          "angleDeg": 60,
          "targetLockedAtWindupStart": true
        },
        // 「레벨테스트 시험지」(2페이즈, 예전 2페이즈 전단지 중복 대체): 플레이어 발밑 3×3 시험지(칸 1.6u = 0.4블록), 1.4초 뒤 X 칸 4개가
        // 빨간 펜으로 터진다(지금 HP 18%). O 칸 5개는 안전. 격노: X 5개·예고 1.2초. 칸 번호 0~8 행 우선(4 = 가운데).
        {
          "id": "b11_p2",
          "nameKo": "레벨테스트 시험지",
          "special": "test_grid",
          "windupMs": 1400,
          "enragedWindupMs": 1200,
          "activeMs": 250,
          "recoveryMs": 1000,
          "standAfterMs": 1000,
          "cooldownMs": 6000,
          "phase2CooldownMs": 6000,
          "rangeUnits": 2.4,
          "rangeBlocks": 0.6,
          "widthUnits": 0,
          "widthBlocks": 0.0,
          "cellUnits": 1.6,
          "cellBlocks": 0.4,
          "xCellSets": [[1, 3, 4, 8], [0, 4, 5, 7], [1, 4, 5, 6], [2, 3, 4, 7]],
          "enragedXCellSets": [[1, 3, 4, 5, 7], [0, 2, 4, 6, 8], [0, 1, 4, 7, 8], [1, 2, 3, 4, 6]],
          "variantAttempts": 4,
          "windupSfx": "b11GradingScratch",
          "strikeSfx": "b11RedPenPop",
          "damageRatio": 0.18,
          "damage": 18,
          "hpRatioMax": 0.6,
          "maxHitsPerTarget": 1,
          "shape": "cells",
          "origin": "player_snapshot",
          "targetLockedAtWindupStart": true
        },
        // 「학원 차량 호출」: 손종(b11BusCall) → 로사리 z 가로 길(폭 2u) 노랑/검정 빗금 1.4초 → 승합차(stage7 busHazard.bossCall, VillageBus.jsx)가
        // 지나가며 지금 HP 25%·좀비도 친다. 이 스냅샷은 피해 0(길 예고·보스 정지만). 보스는 예고 + 0.6초 서 있는다(약 2초).
        // 도로 버스와 ±3초 안으로 겹치면(villageBus.canCallBossVan) 이번 호출은 건너뛰고 다음 패턴을 쓴다.
        {
          "id": "b11_van",
          "nameKo": "학원 차량 호출",
          "special": "van_lane",
          "gate": "bossVan",
          "windupMs": 1400,
          "activeMs": 600,
          "recoveryMs": 1000,
          "standAfterMs": 0,
          "cooldownMs": 9000,
          "phase2CooldownMs": 8000,
          "rangeUnits": 12,
          "rangeBlocks": 3,
          "widthUnits": 2,
          "widthBlocks": 0.5,
          "laneWidthUnits": 2,
          "laneWidthBlocks": 0.5,
          "windupSfx": "b11BusCall",
          "damage": 0,
          "maxHitsPerTarget": 0,
          "shape": "lane",
          "origin": "player_snapshot",
          "targetLockedAtWindupStart": true
        }
      ],
      "summon": {
        "id": "b11_summon",
        "nameKo": "보충수업 출석 체크",
        "type": "RDZ",
        "count": 6,
        "formation": "assembly_row",
        "warningMs": 1000,
        "firstDelayMs": 12000,
        "intervalMs": 30000,
        "phase2IntervalMs": 25000,
        "summonOnEnrage": true
      }
    },
    // ── Stage 8 보스 B12 「상인회장 좀비」(2026-12-05, 기획 정본 Planner/stage8_market_street_plan_20261205.md §8) ──
    // typeCode 129 = ENEMY_TYPE_NAMES 끝(122~128 시장 좀비 E113~E119 다음). 17~36 자리에는 들어가지 않는다(enemyEntityPool이 거른다).
    // 단계 A 자리표시: 몸은 B11 모델 열쇠를 빌린다(그림은 MiniBossMesh B12 — 패턴 id로 자세를 고른다, lib/miniBossRoster.js B12_PATTERN_POSES).
    // 2026-12-06 단계 C 공격(규칙 정본 lib/bossSpecials.js·lib/marketShutter.js): 순서 b12_p1 → b12_p2 → b12_shutter, 쿨다운 6 + 6 + 6초 = 셔터 18초마다
    //   (격노 4.5 + 4.5 + 5 = 14초). 주판알 7발 = 알마다 지금 HP 8%(기획 '알마다 10' 대신 — 옆 세션 합의), 기술 하나 합 ≤ 시작 HP 35%.
    //   떨이 손님 호출 = summon(12초 첫 호출, 30초 간격, 격노 즉시 1번, 판당 최대 4번 — 사다리 '6마리 × 3~4회'), 예고 1.0초 동안 확성기 자세로 선다.
    // 보상은 B11과 같은 값(교과서 4 × 50XP + 골드 11).
    {
      "id": "B12",
      "typeCode": 129,
      "nameKo": "상인회장 좀비",
      "stageId": "stage8",
      "hp": 2450,
      "speedUnitsPerSec": 0.5,
      "speedBlocksPerSec": 0.125,
      "contactDamage": 22,
      "scale": 2.2,
      "contactDistUnits": 0.4,
      "contactDistBlocks": 0.1,
      "xp": 0,
      "studioItemId": "zombie-b11",
      "modelKey": "expansion-b11",
      "silhouette": "번영회 어깨띠, 주판, 확성기",
      "enrageHpRatio": 0.3,
      "enrageTransitionMs": 1500,
      "firstAttackDelayMs": 2500,
      "textbooks": 4,
      "textbookXp": 50,
      "gold": 11,
      // 뻥튀기 「뻥이요!」 앞뒤 ±1.5초 + 로사리가 기계 8u 안이면 기술을 미룬다(expansionAttackRuntime marketBossGate).
      "hazardGate": "popCannon",
      "patterns": [
        // 「주판알 튕기기」: 1.0초 예고(주판 튕기기 예비동작 + 빨간 직선 7줄) → 50° 부채꼴에 알 7발(50ms 간격, 12u/s, 6u = 1.5블록).
        // 알 반지름 0.15u(0.0375블록) — 4.7u~6u 띠에서는 알 사이 틈에 설 수 있다. 격노: 0.5초 뒤 같은 줄로 한 번 더.
        // activeMs는 한 줄(6발 간격 300ms + 비행 500ms) — 런타임이 격노 두 줄이면 다시 잰다(bossSpecials applyAbacusVolley).
        // 소리(2026-12-06 soundmini): 기술을 실제로 시작한 프레임에 windupSfx 「차르륵」 한 번(미뤄진 회차는 무음),
        // 줄마다 첫 알이 나가는 순간 strikeSfx 「따다다닥」 한 번(7발이라도 한 번, 격노 두 줄이면 두 번).
        {
          "id": "b12_p1",
          "nameKo": "주판알 튕기기",
          "special": "abacus_volley",
          "windupMs": 1000,
          "activeMs": 800,
          "recoveryMs": 800,
          "standAfterMs": 1000,
          "cooldownMs": 6000,
          "phase2CooldownMs": 4500,
          "rangeUnits": 6,
          "rangeBlocks": 1.5,
          "widthUnits": 0.3,
          "widthBlocks": 0.075,
          "angleDeg": 50,
          "beadCount": 7,
          "beadRadiusUnits": 0.15,
          "beadRadiusBlocks": 0.0375,
          "beadSpeedUnitsPerSec": 12,
          "beadSpeedBlocksPerSec": 3,
          "beadStaggerMs": 50,
          "enragedVolleys": 2,
          "volleyIntervalMs": 500,
          "damageRatio": 0.08,
          "damage": 8,
          "maxHitsPerTarget": 1,
          "windupSfx": "b12AbacusWindup",
          "strikeSfx": "b12AbacusFlick",
          "shape": "rays",
          "origin": "boss_snapshot",
          "targetLockedAtWindupStart": true
        },
        {
          "id": "b12_p2",
          "nameKo": "주판알 튕기기",
          "special": "abacus_volley",
          "windupMs": 1000,
          "activeMs": 800,
          "recoveryMs": 800,
          "standAfterMs": 1000,
          "cooldownMs": 6000,
          "phase2CooldownMs": 4500,
          "rangeUnits": 6,
          "rangeBlocks": 1.5,
          "widthUnits": 0.3,
          "widthBlocks": 0.075,
          "angleDeg": 50,
          "beadCount": 7,
          "beadRadiusUnits": 0.15,
          "beadRadiusBlocks": 0.0375,
          "beadSpeedUnitsPerSec": 12,
          "beadSpeedBlocksPerSec": 3,
          "beadStaggerMs": 50,
          "enragedVolleys": 2,
          "volleyIntervalMs": 500,
          "damageRatio": 0.08,
          "damage": 8,
          "maxHitsPerTarget": 1,
          "windupSfx": "b12AbacusWindup",
          "strikeSfx": "b12AbacusFlick",
          "shape": "rays",
          "origin": "boss_snapshot",
          "targetLockedAtWindupStart": true
        },
        // 「셔터 내리기」: 셔터 소리(stage8Shutter '드르르륵 쾅' 1.15초) + 1.2초 노랑/검정 빗금 줄 → 가로 셔터 벽 6초(로사리·좀비 모두 막음, 피해 0).
        // 자리(lib/marketShutter.js): 로사리와 탈출구 사이 구역 ②·④(광장 제외), 로사리 앞 3u(0.75블록)에 가장 가까운 줄, 로사리 몸에서 1.2u 밖,
        // 탈출구에서 1u 밖. 한쪽 보도 2.4u(x ±4.96~±7.36, 0.6블록)는 열어 둠(번갈아). 닫힌 쪽은 맵 끝 ±9.36까지. 노점·시계탑·진열대 앞에서 끊김.
        {
          "id": "b12_shutter",
          "nameKo": "셔터 내리기",
          "special": "shutter_wall",
          "windupMs": 1200,
          "activeMs": 300,
          "recoveryMs": 600,
          "standAfterMs": 1000,
          "cooldownMs": 6000,
          "phase2CooldownMs": 5000,
          "rangeUnits": 0,
          "rangeBlocks": 0.0,
          "widthUnits": 0,
          "widthBlocks": 0.0,
          "thicknessUnits": 0.4,
          "thicknessBlocks": 0.1,
          "wallDurationMs": 6000,
          "gapUnits": 2.4,
          "gapBlocks": 0.6,
          "playerHalfXUnits": 7.36,
          "playerHalfXBlocks": 1.84,
          "minPlayerGapUnits": 1.2,
          "minPlayerGapBlocks": 0.3,
          "preferAheadUnits": 3,
          "preferAheadBlocks": 0.75,
          "exitClearUnits": 1,
          "exitClearBlocks": 0.25,
          "bossClearUnits": 1,
          "bossClearBlocks": 0.25,
          "zones": ["foodAlley", "goodsAlley"],
          "windupSfx": "stage8Shutter",
          "damage": 0,
          "maxHitsPerTarget": 0,
          "shape": "shutter",
          "origin": "player_snapshot",
          "targetLockedAtWindupStart": true
        }
      ],
      // 「떨이 손님 호출」: 확성기 「떨이요!」(b12MegaphoneCall) 1.0초 예고 동안 보스가 확성기 자세(b12_summon)로 서 있다가 E113 6마리.
      // maxCount 4 = 판당 상한(사다리 'E113 6 × 28 × 3~4회'). saleTag = 떨이 표시(빨간 머리띠·전단) — 호출 순간 로사리 자리로 ×1.5 몰려가다
      // 로사리나 그 자리 2.5u 안이거나 15초가 지나면 보통 추격(노점은 깎지 않고 돌아간다 — lib/expansionSpawns.js bossSummonSaleTag).
      "summon": {
        "id": "b12_summon",
        "nameKo": "떨이 손님 호출",
        "type": "E113",
        "count": 6,
        "formation": "assembly_row",
        "warningMs": 1000,
        "firstDelayMs": 12000,
        "intervalMs": 30000,
        "phase2IntervalMs": 25000,
        "summonOnEnrage": true,
        "maxCount": 4,
        "warnSfx": "b12MegaphoneCall",
        "warnStand": true,
        "saleTag": true
      }
    }
  ],
  "hazards": [
    {
      "id": "H06",
      "stageId": "stage6",
      "nameKo": "훈화 말씀",
      // 2026-11-18 축소: stage6 layout.speechOriginUnits와 같은 점(경기장 위 끝 − 1u). 테스트가 둘이 같은지 못박는다.
      "originUnits": [
        0,
        -13
      ],
      "originBlocks": [
        0,
        -3.25
      ],
      "firstSec": 30,
      "intervalSec": 30,
      "endExclusiveSec": 150,
      "ringDelaysMs": [
        0,
        800
      ],
      "followUpRingOffsetUnits": 1.8,
      "followUpRingOffsetBlocks": 0.45,
      "preCueLeadMs": 1000,
      "pattern": {
        "id": "h06_ring",
        "shape": "annulus",
        "origin": "fixed",
        "windupMs": 1600,
        "activeMs": 350,
        "recoveryMs": 600,
        "widthUnits": 1.2,
        "widthBlocks": 0.3,
        "rangeUnits": 6,
        "rangeBlocks": 1.5,
        "radiusMode": "player_distance",
        "radiusPaddingUnits": 0.6,
        "minRangeUnits": 2,
        "maxRangeUnits": 40,
        "damage": 9,
        "maxHitsPerTarget": 1,
        "ignoresSightBlockers": true,
        "targetLockedAtWindupStart": true
      },
      "retryMs": 250,
      "maxRetries": 4
    }
  ],
  "behaviors": {
    "chase": {
      "windupMs": 0,
      "activeMs": 0,
      "recoveryMs": 0,
      "cooldownMs": 0,
      "rangeUnits": 0,
      "rangeBlocks": 0.0,
      "widthUnits": 0,
      "widthBlocks": 0.0,
      "attackDamage": 0,
      "attackSpeedUnitsPerSec": 0,
      "attackSpeedBlocksPerSec": 0.0,
      "rule": "추적만; 추가 공격 없음"
    },
    "sidestep": {
      "windupMs": 700,
      "activeMs": 300,
      "recoveryMs": 500,
      "cooldownMs": 5000,
      "rangeUnits": 1.2,
      "rangeBlocks": 0.3,
      "widthUnits": 0.48,
      "widthBlocks": 0.12,
      "attackDamage": 0,
      "attackSpeedUnitsPerSec": 4,
      "attackSpeedBlocksPerSec": 1.0,
      "rule": "좌우 번갈아 측면 이동; 접촉 피해만, 무적 없음"
    },
    "lob": {
      "windupMs": 1000,
      "activeMs": 500,
      "recoveryMs": 600,
      "cooldownMs": 5200,
      "rangeUnits": 4,
      "rangeBlocks": 1.0,
      "widthUnits": 0.8,
      "widthBlocks": 0.2,
      "attackDamage": 10,
      "attackSpeedUnitsPerSec": 0,
      "attackSpeedBlocksPerSec": 0.0,
      "rule": "고정 목표 원형 착탄; 투사체는 시각만, 착탄 1회 판정"
    },
    "trail": {
      "windupMs": 900,
      "activeMs": 1800,
      "recoveryMs": 700,
      "cooldownMs": 6200,
      "rangeUnits": 1.2,
      "rangeBlocks": 0.3,
      "widthUnits": 0.6,
      "widthBlocks": 0.15,
      "attackDamage": 8,
      "attackSpeedUnitsPerSec": 0,
      "attackSpeedBlocksPerSec": 0.0,
      "rule": "경고 당시 자신의 위치에 웅덩이 1개; 대상당 1회"
    },
    "pulse": {
      "windupMs": 1100,
      "activeMs": 250,
      "recoveryMs": 900,
      "cooldownMs": 6500,
      "rangeUnits": 1.6,
      "rangeBlocks": 0.4,
      "widthUnits": 0.3,
      "widthBlocks": 0.075,
      "attackDamage": 12,
      "attackSpeedUnitsPerSec": 0,
      "attackSpeedBlocksPerSec": 0.0,
      "rule": "고정 원형 펄스; 끌어당김/입력 방해 없음"
    },
    "dash": {
      "windupMs": 900,
      "activeMs": 700,
      "recoveryMs": 1000,
      "cooldownMs": 5600,
      "rangeUnits": 1.4,
      "rangeBlocks": 0.35,
      "widthUnits": 0.5,
      "widthBlocks": 0.125,
      "attackDamage": 12,
      "attackSpeedUnitsPerSec": 2,
      "attackSpeedBlocksPerSec": 0.5,
      "rule": "고정 방향 돌진; 장애물에서 중단; 공격당 1회"
    },
    "fan": {
      "windupMs": 1000,
      "activeMs": 250,
      "recoveryMs": 700,
      "cooldownMs": 5800,
      "rangeUnits": 2.4,
      "rangeBlocks": 0.6,
      "widthUnits": 1.2,
      "widthBlocks": 0.3,
      "attackDamage": 10,
      "attackSpeedUnitsPerSec": 0,
      "attackSpeedBlocksPerSec": 0.0,
      "rule": "정면 60도 부채꼴; 투사체 없이 단일 범위 판정"
    },
    "rootline": {
      "windupMs": 1200,
      "activeMs": 300,
      "recoveryMs": 1000,
      "cooldownMs": 6800,
      "rangeUnits": 3.2,
      "rangeBlocks": 0.8,
      "widthUnits": 0.48,
      "widthBlocks": 0.12,
      "attackDamage": 13,
      "attackSpeedUnitsPerSec": 0,
      "attackSpeedBlocksPerSec": 0.0,
      "rule": "고정 직선 덩굴; 속박/당김 없음"
    },
    "hop": {
      "windupMs": 1100,
      "activeMs": 300,
      "recoveryMs": 900,
      "cooldownMs": 5600,
      "rangeUnits": 2,
      "rangeBlocks": 0.5,
      "widthUnits": 0.8,
      "widthBlocks": 0.2,
      "attackDamage": 11,
      "attackSpeedUnitsPerSec": 0,
      "attackSpeedBlocksPerSec": 0.0,
      "rule": "XZ 목표 이동 거리 최대 2; 착지 원형 반경 .8; 비행 중 접촉 없음/피격 가능"
    },
    "beam": {
      "windupMs": 1200,
      "activeMs": 350,
      "recoveryMs": 900,
      "cooldownMs": 6400,
      "rangeUnits": 4,
      "rangeBlocks": 1.0,
      "widthUnits": 0.48,
      "widthBlocks": 0.12,
      "attackDamage": 13,
      "attackSpeedUnitsPerSec": 0,
      "attackSpeedBlocksPerSec": 0.0,
      "rule": "직선 조명; 벽에서 차단; 경고 고정 후 추적 없음"
    },
    "orbit": {
      "windupMs": 900,
      "activeMs": 700,
      "recoveryMs": 700,
      "cooldownMs": 5400,
      "rangeUnits": 1.6,
      "rangeBlocks": 0.4,
      "widthUnits": 0.48,
      "widthBlocks": 0.12,
      "attackDamage": 11,
      "attackSpeedUnitsPerSec": 0,
      "attackSpeedBlocksPerSec": 0.0,
      "rule": "정면 120도 리본 부채꼴 1회; orbit은 모델 동작명"
    },
    "ring": {
      "windupMs": 1200,
      "activeMs": 300,
      "recoveryMs": 1000,
      "cooldownMs": 7000,
      "rangeUnits": 1.8,
      "rangeBlocks": 0.45,
      "widthUnits": 0.3,
      "widthBlocks": 0.075,
      "attackDamage": 14,
      "attackSpeedUnitsPerSec": 0,
      "attackSpeedBlocksPerSec": 0.0,
      "rule": "외반경 1.8/폭 .3 고정 고리; 내부 안전"
    },
    "cross": {
      "windupMs": 1200,
      "activeMs": 300,
      "recoveryMs": 1000,
      "cooldownMs": 6800,
      "rangeUnits": 3.2,
      "rangeBlocks": 0.8,
      "widthUnits": 0.48,
      "widthBlocks": 0.12,
      "attackDamage": 14,
      "attackSpeedUnitsPerSec": 0,
      "attackSpeedBlocksPerSec": 0.0,
      "rule": "중심 기준 직교 두 선; 경고 위치 고정"
    }
  },
  "limits": {
    "globalActiveAndDeferredEnemies": 150,
    "bosses": 1,
    "simultaneousNewTelegraphs": 2,
    "simultaneousDamagingAreas": 4
  }
}
// 2026-11-19 A8: 스테이지별 풀 좀비 접촉 피해 배수(없으면 1). Enemies.jsx 접촉 이벤트 소비와 stageRuntimeProbe가 같은 값을 쓴다.
export function getStageContactDamageMultiplier(stageId) {
 const m=DATA.stages.find(s=>s.id===stageId)?.contactDamageMultiplier
 return Number.isFinite(m)&&m>0?m:1
}
function freeze(v) { if(v && typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v)} return v }
const map = rows => freeze(Object.fromEntries(rows.map(v => [v.id,v])))
export const EXPANSION_STAGES = map(DATA.stages)
export const EXPANSION_ENEMIES = map(DATA.enemies)
export const EXPANSION_BOSSES = map(DATA.bosses)
export const EXPANSION_BEHAVIORS = freeze(DATA.behaviors)
export const EXPANSION_LIMITS = freeze(DATA.limits)
// 비보스 해저드 발신원(Stage 6 조회대 스피커 '훈화 말씀' H06). Game.jsx가 스케줄하고 확장 공격 런타임이 판정한다.
export const EXPANSION_HAZARDS = freeze(Object.fromEntries((DATA.hazards ?? []).map(h => [h.id, h])))
export const getExpansionStageHazards = stageId => Object.values(EXPANSION_HAZARDS).filter(h => h.stageId === stageId)
export const isExpansionStage = id => Object.hasOwn(EXPANSION_STAGES,id)
// 장애물 지도 방향 yawDeg(0 북 · 90 동 · 180 남 = 카메라 정면 · 270 서) → 게임 회전 rotation.y(라디안) = (180 − yawDeg)°.
// yawDeg가 없으면 0 — 스1~7 장애물과 스8 시계탑·진열대는 예전과 바이트 단위로 같다(2026-12-09 스8 배치 A2).
export const expansionObstacleRotationY = o => (Number.isFinite(o?.yawDeg) && o.yawDeg !== 180 ? (180 - o.yawDeg) * Math.PI / 180 : 0)
let obstacleRotationById = null
// 장애물 id → 회전(라디안). 모든 확장 스테이지의 layout.obstacles·breakables에서 찾는다(id는 스테이지 접두어로 겹치지 않는다). 없으면 0.
export function getExpansionObstacleRotationY(id) {
  if (!obstacleRotationById) {
    obstacleRotationById = new Map()
    for (const st of Object.values(EXPANSION_STAGES)) for (const o of [...(st.layout?.obstacles ?? []), ...(st.layout?.breakables ?? [])]) obstacleRotationById.set(o.id, expansionObstacleRotationY(o))
  }
  return obstacleRotationById.get(id) ?? 0
}
export const isExpansionEnemy = id => Object.hasOwn(EXPANSION_ENEMIES,id)
export const isExpansionBoss = id => Object.hasOwn(EXPANSION_BOSSES,id)
export const getExpansionStage = id => EXPANSION_STAGES[id] ?? null
export const getExpansionEnemy = id => EXPANSION_ENEMIES[id] ?? null
export const getExpansionBoss = id => EXPANSION_BOSSES[id] ?? null
export function getExpansionStats(id) {
 const e=EXPANSION_ENEMIES[id] ?? EXPANSION_BOSSES[id]
 return e ? {hp:e.hp,speed:e.speedUnitsPerSec,damage:e.contactDamage,scale:e.scale,xp:e.xpPerTextbook??e.xp,contactDist:e.contactDistUnits,expansion:true} : null
}
export const EXPANSION_STATS = freeze(Object.fromEntries([...DATA.enemies,...DATA.bosses].map(e=>[e.id,getExpansionStats(e.id)])))
// descriptionKo·milestone label·portalMode 'anchor'는 Stage 6 운동장(2026-11-08)부터 쓰는 선택 필드다.
// stage7~10은 세 필드가 없어 결과가 그대로다. portalMode 'anchor'면 portalPlacement가 앵커를 고정 정문으로 쓴다
// (플레이어 최소 거리 규칙 없이 접근 경로만 검사). 앵커 좌표만 있고 모드가 없으면(7~10) 기존 무작위 배치.
export function getExpansionStageConfig(id) {
 const s=EXPANSION_STAGES[id]; if(!s)return null
 const anchor=s.layout?.portalMode==='anchor'?s.layout.portalAnchorUnits:null
 return {...s,label:`Stage ${s.order}`,title:s.nameKo,description:s.descriptionKo??'3분 30초 후 열린 탈출구로 탈출하기',bossType:s.bossId,bossWarningSec:s.bossSec,escapePortalSec:s.portalSec,mapHalfX:s.mapHalfXUnits,mapHalfZ:s.mapHalfZUnits,
  ...(anchor?{portalAnchor:{x:anchor[0],z:anchor[2],fixed:true}}:{}),
  survivalMilestones:s.milestones.map(m=>({atMs:m.sec*1000,gold:m.gold,label:m.label??s.nameKo+' 생존 보너스'}))}
}
