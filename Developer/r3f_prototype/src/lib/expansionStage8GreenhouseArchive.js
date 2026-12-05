// 2부 후보 보존 데이터 — 옛 Stage 8 「월광 유리온실」 초안(2026-12-05 「새싹 상점가」로 교체 전, Planner/stage8_market_street_plan_20261205.md §13).
// 런타임 어디에도 연결하지 않는다(아무도 import하지 않는다). 삭제 금지 — 우리 자산이다.
// E25~E27·B07 행 자체는 typeCode(23~25·34)가 위치로 묶여 있어 expansionContent.js DATA에 그대로 남아 있다(스폰되는 스테이지만 없다).
// 되살릴 때는 새 stage id를 받는다 — stage8 id·기록 키는 새싹 상점가가 쓴다. 옛 조명 프로필(stageLightingProfile.js stage8)과
// 옛 화면 팔레트(expansionVisuals.js stage8)는 원래 파일에 그대로 있고(다른 담당 파일), 같은 값을 아래 stageLighting·stageVisual에 옮겨 두었다.
// stage·enemies·boss는 expansionContent.js(70850baf)의 행을 주석까지 글자 그대로 옮겼다.
function freeze(v) { if (v && typeof v === 'object') { Object.values(v).forEach(freeze); Object.freeze(v) } return v }
export const EXPANSION_STAGE8_GREENHOUSE_ARCHIVE = freeze({
  "source": "zombie_only 70850baf:Developer/r3f_prototype/src/lib/expansionContent.js",
  "note": "2026-12-05 Stage 8 새싹 상점가 교체 전 월광 유리온실 초안. 런타임 미연결 데이터.",
  "stage": {
    "id": "stage8",
    "order": 8,
    "nameKo": "월광 유리온실",
    "themeKey": "greenhouse",
    "palette": "옥색·분홍",
    "spectacle": "별빛 유리 돔, 외곽 거대 발광 꽃, 공중 수로와 꽃가루 흐름",
    "lesson": "부채꼴 빈틈 → 직선 경고 → 착지 회피",
    "enemyIds": [
      "E25",
      "E26",
      "E27"
    ],
    "bossId": "B07",
    "durationSec": 240,
    "bossSec": 150,
    "portalSec": 210,
    "matildaWarningSec": 205,
    "matildaSec": 210,
    "mapHalfXUnits": 7.5,
    "mapHalfXBlocks": 1.875,
    "mapHalfZUnits": 19.2,
    "mapHalfZBlocks": 4.8,
    "unlockClearsKey": "stage7Clears",
    "unlockClearsRequired": 1,
    "clearRecordKey": "stage8Clears",
    "bestRecordKey": "stage8BestSurvivalSec",
    "nextStageId": "stage9",
    "spawnClock": "gameplayElapsedSec",
    "stageHpMultiplier": 1,
    "newEnemyHpMode": "absolute",
    "existingEnemyHpMultiplier": 3.583180799999999,
    "milestones": [
      {
        "sec": 48,
        "gold": 8
      },
      {
        "sec": 144,
        "gold": 10
      },
      {
        "sec": 192,
        "gold": 14
      },
      {
        "sec": 240,
        "gold": 26
      }
    ],
    "events": [
      {
        "sec": 5,
        "type": "E25",
        "count": 6
      },
      {
        "sec": 24,
        "type": "E25",
        "count": 8
      },
      {
        "sec": 40,
        "type": "E26",
        "count": 2
      },
      {
        "sec": 60,
        "type": "E25",
        "count": 8
      },
      {
        "sec": 60,
        "type": "E26",
        "count": 3
      },
      {
        "sec": 72,
        "type": "E27",
        "count": 1
      },
      {
        "sec": 96,
        "type": "E25",
        "count": 8
      },
      {
        "sec": 96,
        "type": "E26",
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
        "type": "E25",
        "count": 8
      },
      {
        "sec": 120,
        "type": "E27",
        "count": 2
      },
      {
        "sec": 144,
        "type": "E26",
        "count": 4
      },
      {
        "sec": 144,
        "type": "E27",
        "count": 2
      },
      {
        "sec": 150,
        "type": "B07",
        "count": 1
      },
      {
        "sec": 168,
        "type": "E25",
        "count": 8
      },
      {
        "sec": 168,
        "type": "E26",
        "count": 3
      },
      {
        "sec": 184,
        "type": "E25",
        "count": 8
      },
      {
        "sec": 184,
        "type": "E27",
        "count": 2
      },
      {
        "sec": 200,
        "type": "E26",
        "count": 4
      },
      {
        "sec": 216,
        "type": "E25",
        "count": 8
      },
      {
        "sec": 216,
        "type": "E26",
        "count": 3
      },
      {
        "sec": 216,
        "type": "E27",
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
        "E25",
        "E26",
        "E27"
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
      "maxAttempts": 16,
      "unsafeAction": "skip_individual",
      "introSpecialDelayMs": 2500,
      "formation": "ring_safe_candidates",
      "bossSpawnDistanceUnits": 6,
      "bossSpawnDistanceBlocks": 1.5
    },
    "layout": {
      "layoutId": "expansion_greenhouse",
      "centralSafeHalfXUnits": 2,
      "centralSafeHalfXBlocks": 0.5,
      "clearLaneWidthUnits": 2,
      "clearLaneWidthBlocks": 0.5,
      "obstacles": [
        {
          "id": "exp_s8_prop_1",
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
          "id": "exp_s8_prop_2",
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
          "id": "exp_s8_prop_3",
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
          "id": "exp_s8_prop_4",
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
  "enemies": [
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
    }
  ],
  "boss": {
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
  "stageLighting": [
    {"kind":"spot","position":[-1,7,-14],"target":[0,0,-10],"color":"#C2E3D9","intensity":152,"distance":16,"angle":0.75,"penumbra":0.5},
    {"kind":"spot","position":[4,7,0],"target":[0,0,0],"color":"#F1BBD4","intensity":132,"distance":14,"angle":0.72,"penumbra":0.5},
    {"kind":"spot","position":[0,7,14],"target":[0,0,10],"color":"#C8EAA2","intensity":148,"distance":16,"angle":0.75,"penumbra":0.5}
  ],
  "stageVisual": {
    "theme": "greenhouse",
    "label": "월광 유리온실",
    "coat": "#286455",
    "trim": "#e39cae",
    "skin": "#9fd572",
    "dark": "#163d36",
    "light": "#f5dda6",
    "floor": "#3a675c",
    "accent": "#e9a1c7",
    "spectacleCount": 20
  }
})
