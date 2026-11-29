// 2부 후보 보존 데이터 — 옛 Stage 7 「프리즘 과학실」 초안(2026-11-29 「학교 앞 마을」로 교체 전, Planner/stage7_village_plan_20261129.md §8).
// 런타임 어디에도 연결하지 않는다(아무도 import하지 않는다). 삭제 금지 — 우리 자산이다.
// E22~E24·B06 행 자체는 typeCode(20~22·33)가 위치로 묶여 있어 expansionContent.js DATA에 그대로 남아 있다(스폰되는 스테이지만 없다).
// 되살릴 때는 새 stage id를 받는다 — stage7 id·기록 키는 학교 앞 마을이 쓴다. 과학실 바닥 소품(components/expansion/expansionEnvironment.js의
// stageId==='stage7' lab-console 분기)은 코드에 그대로 남아 있지만, 마을 테마('village')가 먼저 갈라져 지금은 쓰이지 않는다.
// 옛 조명 프로필(stageLightingProfile.js stage7)도 아래 stageLighting에 옮겨 두었다.
function freeze(v) { if (v && typeof v === 'object') { Object.values(v).forEach(freeze); Object.freeze(v) } return v }
export const EXPANSION_STAGE7_LAB_ARCHIVE = freeze({
  "source": "zombie_only 424c417f:Developer/r3f_prototype/src/lib/expansionContent.js",
  "note": "2026-11-29 Stage 7 학교 앞 마을 교체 전 프리즘 과학실 초안. 런타임 미연결 데이터.",
  "stage": {
    "id": "stage7",
    "order": 7,
    "nameKo": "프리즘 과학실",
    "themeKey": "laboratory",
    "palette": "청록·자홍",
    "spectacle": "거대 유리 반응탑, 천장 프리즘 광선, 벽 밖 회전 분자 구조물",
    "lesson": "지면 잔류 위험 → 고정 방향 돌진",
    "enemyIds": [
      "E22",
      "E23",
      "E24"
    ],
    "bossId": "B06",
    "durationSec": 240,
    "bossSec": 150,
    "portalSec": 210,
    "matildaWarningSec": 205,
    "matildaSec": 210,
    "mapHalfXUnits": 7.5,
    "mapHalfXBlocks": 1.875,
    "mapHalfZUnits": 19.2,
    "mapHalfZBlocks": 4.8,
    "unlockClearsKey": "stage6Clears",
    "unlockClearsRequired": 1,
    "clearRecordKey": "stage7Clears",
    "bestRecordKey": "stage7BestSurvivalSec",
    "nextStageId": "stage8",
    "spawnClock": "gameplayElapsedSec",
    "stageHpMultiplier": 1,
    "newEnemyHpMode": "absolute",
    "existingEnemyHpMultiplier": 2.9859839999999993,
    "milestones": [
      {
        "sec": 48,
        "gold": 7
      },
      {
        "sec": 144,
        "gold": 9
      },
      {
        "sec": 192,
        "gold": 13
      },
      {
        "sec": 240,
        "gold": 24
      }
    ],
    "events": [
      {
        "sec": 5,
        "type": "E22",
        "count": 6
      },
      {
        "sec": 24,
        "type": "E22",
        "count": 8
      },
      {
        "sec": 40,
        "type": "E23",
        "count": 2
      },
      {
        "sec": 60,
        "type": "E22",
        "count": 8
      },
      {
        "sec": 60,
        "type": "E23",
        "count": 3
      },
      {
        "sec": 72,
        "type": "E24",
        "count": 1
      },
      {
        "sec": 96,
        "type": "E22",
        "count": 8
      },
      {
        "sec": 96,
        "type": "E23",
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
        "type": "E22",
        "count": 8
      },
      {
        "sec": 120,
        "type": "E24",
        "count": 2
      },
      {
        "sec": 144,
        "type": "E23",
        "count": 4
      },
      {
        "sec": 144,
        "type": "E24",
        "count": 2
      },
      {
        "sec": 150,
        "type": "B06",
        "count": 1
      },
      {
        "sec": 168,
        "type": "E22",
        "count": 8
      },
      {
        "sec": 168,
        "type": "E23",
        "count": 3
      },
      {
        "sec": 184,
        "type": "E22",
        "count": 8
      },
      {
        "sec": 184,
        "type": "E24",
        "count": 2
      },
      {
        "sec": 200,
        "type": "E23",
        "count": 4
      },
      {
        "sec": 216,
        "type": "E22",
        "count": 8
      },
      {
        "sec": 216,
        "type": "E23",
        "count": 3
      },
      {
        "sec": 216,
        "type": "E24",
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
        "E22",
        "E23",
        "E24"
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
      "maxAttempts": 16,
      "unsafeAction": "skip_individual",
      "introSpecialDelayMs": 2500,
      "formation": "ring_safe_candidates",
      "bossSpawnDistanceUnits": 6,
      "bossSpawnDistanceBlocks": 1.5
    },
    "layout": {
      "layoutId": "expansion_laboratory",
      "centralSafeHalfXUnits": 2,
      "centralSafeHalfXBlocks": 0.5,
      "clearLaneWidthUnits": 2,
      "clearLaneWidthBlocks": 0.5,
      "obstacles": [
        {
          "id": "exp_s7_prop_1",
          "xUnits": -4,
          "xBlocks": -1,
          "zUnits": -10,
          "zBlocks": -2.5,
          "halfXUnits": 0.6,
          "halfXBlocks": 0.15,
          "halfZUnits": 1,
          "halfZBlocks": 0.25
        },
        {
          "id": "exp_s7_prop_2",
          "xUnits": 4,
          "xBlocks": 1,
          "zUnits": -5,
          "zBlocks": -1.25,
          "halfXUnits": 0.6,
          "halfXBlocks": 0.15,
          "halfZUnits": 1,
          "halfZBlocks": 0.25
        },
        {
          "id": "exp_s7_prop_3",
          "xUnits": -4,
          "xBlocks": -1,
          "zUnits": 2,
          "zBlocks": 0.5,
          "halfXUnits": 0.6,
          "halfXBlocks": 0.15,
          "halfZUnits": 1,
          "halfZBlocks": 0.25
        },
        {
          "id": "exp_s7_prop_4",
          "xUnits": 4,
          "xBlocks": 1,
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
  "enemies": [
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
    }
  ],
  "boss": {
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
        "widthBlocks": 0,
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
        "widthBlocks": 0,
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
  "stageLighting": [
    {"kind":"spot","position":[0,7,-14],"target":[0,0,-10],"color":"#8FE8DA","intensity":150,"distance":16,"angle":0.75,"penumbra":0.5},
    {"kind":"spot","position":[-4,7,0],"target":[0,0,0],"color":"#AEBFF1","intensity":142,"distance":14,"angle":0.72,"penumbra":0.5},
    {"kind":"spot","position":[1,7,14],"target":[0,0,10],"color":"#C5ECE7","intensity":158,"distance":16,"angle":0.75,"penumbra":0.5}
  ],
  "stageVisual": {
    "theme": "laboratory",
    "label": "프리즘 과학실",
    "coat": "#e4e8d3",
    "trim": "#63e5d3",
    "skin": "#a9c879",
    "dark": "#224352",
    "light": "#b8f9f0",
    "floor": "#49696d",
    "accent": "#65e6d4",
    "spectacleCount": 16
  }
})
