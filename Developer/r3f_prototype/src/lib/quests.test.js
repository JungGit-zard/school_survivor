import { describe, expect, it } from 'vitest'
import { getDialogueText } from '../dialogues/dialogueStore.js'
import {
  QUEST_DEFINITIONS,
  createStageQuestProgress,
  getQuestDefinition,
  getStageQuestDefinitions,
} from './quests.js'

describe('stage quest definitions', () => {
  it('exposes the sixteen planned quests as two independent quests per stage', () => {
    expect(QUEST_DEFINITIONS.map(({ id }) => id)).toEqual([
      'stage1-talk-book',
      'stage1-attendance',
      'stage2-bandage',
      'stage2-broadcast-key',
      'stage3-whistle',
      'stage3-scoreboard-fuse',
      'stage4-allergy-list',
      'stage4-gas-valve',
      'stage5-late-slip',
      'stage5-pa-key',
      'stage6-relay-baton',
      'stage6-assembly-roll',
      'stage7-shutter-key',
      'stage7-bus-pass',
      'stage8-prescription',
      'stage8-lost-basket',
    ])
    for (const stageId of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7', 'stage8']) {
      expect(getStageQuestDefinitions(stageId)).toHaveLength(2)
    }
    // 퀘스트는 stageId로만 묶여 다른 스테이지로 새지 않는다. 초안 Stage 9~10은 퀘스트가 없다(Stage 8은 2026-12-06에 2개).
    for (const stageId of ['stage9', 'stage10']) expect(getStageQuestDefinitions(stageId)).toEqual([])
    expect(getQuestDefinition('missing-quest')).toBeNull()
    expect(createStageQuestProgress('stage2')).toEqual({
      'stage2-bandage': { status: 'undiscovered', itemHeld: false },
      'stage2-broadcast-key': { status: 'undiscovered', itemHeld: false },
    })
  })

  it('keeps the planned start and completion dialogue with item and target metadata', () => {
    for (const quest of QUEST_DEFINITIONS) {
      expect(quest.startDialogueId).toBe(`quest.${quest.id}.start`)
      expect(quest.completionDialogueId).toBe(`quest.${quest.id}.completion`)
      for (const locale of ['ko', 'en', 'ja']) {
        expect(getDialogueText(quest.startDialogueId, locale)).not.toBe('')
        expect(getDialogueText(quest.completionDialogueId, locale)).not.toBe('')
      }
      expect(quest.item).toMatchObject({ id: expect.any(String), name: expect.any(String), description: expect.any(String), visualKind: expect.any(String) })
      expect(quest.giver.placementId).toBeTruthy()
      expect(quest.itemTarget.type).toBeTruthy()
      expect(['return', 'install']).toContain(quest.completion.kind)
      expect(quest.rewardGold).toBe(2)
    }
  })

  it('places the Stage 1 speech book on the designated middle desk as a red book', () => {
    const talkBook = getQuestDefinition('stage1-talk-book')

    expect(talkBook.item.visualKind).toBe('red-book')
    expect(talkBook.itemTarget).toMatchObject({
      placementId: 'stage1-desk-mid-02',
      surface: { localPosition: [0.54, 0.89, 0.24] },
    })
  })

  // Stage 6 운동장(2026-11-13): 의뢰 학생 2명은 확장 배치에 실제로 있고, 물건은 골대 2개 뒤(밖)에 놓인다.
  it('places the Stage 6 quests on real schoolyard placements behind the two goals', async () => {
    const { getStageObjectPlacements } = await import('../components/StageObjects/stageObjectPlacements.js')
    const { getStageObjectColliders } = await import('../components/StageObjects/stageObjectColliders.js')
    const { getQuestTargetPosition } = await import('../components/QuestWorldLayer.jsx')
    const placements = getStageObjectPlacements('stage6')
    const ids = new Set(placements.map(({ id }) => id))
    for (const quest of getStageQuestDefinitions('stage6')) {
      expect(ids.has(quest.giver.placementId)).toBe(true)
      expect(ids.has(quest.completion.placementId)).toBe(true)
      expect(ids.has(quest.itemTarget.placementId)).toBe(true)
    }
    // 학생은 콜라이더가 아니다 — solid는 골대 2개 그대로.
    expect(getStageObjectColliders('stage6')).toHaveLength(2)
    const baton = getQuestTargetPosition('stage6', 'stage6-relay-baton', getQuestDefinition('stage6-relay-baton').itemTarget, placements)
    const roll = getQuestTargetPosition('stage6', 'stage6-assembly-roll', getQuestDefinition('stage6-assembly-roll').itemTarget, placements)
    expect(baton.sourceId).toBe('exp_s6_goal_north')
    expect(roll.sourceId).toBe('exp_s6_goal_south')
    // 2026-11-18 축소(골대 z ±7.7): 골대 반폭 z 0.45 + 0.38 바깥 — 북쪽은 z < −8.15, 남쪽은 z > 8.15. 플레이어 이동 범위(−10 ≤ z ≤ 13.2) 안.
    expect(baton.position[2]).toBeLessThan(-8.15)
    expect(roll.position[2]).toBeGreaterThan(8.15)
    expect(baton.position[2]).toBeGreaterThanOrEqual(-10)
    expect(roll.position[2]).toBeLessThanOrEqual(13.2)
  }, 20000) // 첫 동적 import(QuestWorldLayer → three/drei)가 차가운 캐시에서 5초 가까이 걸린다.

  // Stage 7 학교 앞 마을(2026-12-01): 의뢰 학생 2명은 상가 골목, 열쇠는 문방구 뽑기 기계 안쪽 앞, 버스표는 큰길 건너 미끄럼틀 옆.
  // 물건은 플레이어가 실제로 설 수 있는 자리(이동 한계 안, 콜라이더 밖, 도로 밖)에서 상호작용 반경 안에 있어야 한다.
  it('places the Stage 7 quests on real village placements the player can reach', async () => {
    const { getStageObjectPlacements } = await import('../components/StageObjects/stageObjectPlacements.js')
    const { getStageObjectColliders, getStageObjectSightObstacles } = await import('../components/StageObjects/stageObjectColliders.js')
    const { getQuestTargetPosition, QUEST_ITEM_INTERACTION_RADIUS } = await import('../components/QuestWorldLayer.jsx')
    const { getPlayerMovementBounds } = await import('./playerMovementBounds.js')
    const { EXPANSION_STAGES } = await import('./expansionContent.js')
    const placements = getStageObjectPlacements('stage7')
    const ids = new Set(placements.map(({ id }) => id))
    const quests = getStageQuestDefinitions('stage7')
    expect(quests.map(({ id }) => id)).toEqual(['stage7-shutter-key', 'stage7-bus-pass'])
    for (const quest of quests) {
      expect(ids.has(quest.giver.placementId)).toBe(true)
      expect(ids.has(quest.completion.placementId)).toBe(true)
      expect(ids.has(quest.itemTarget.placementId)).toBe(true)
      expect(quest.completion.kind).toBe('return')
    }
    // 학생은 콜라이더가 아니다 — solid는 장애물 7개 그대로.
    expect(getStageObjectColliders('stage7')).toHaveLength(7)
    const bounds = getPlayerMovementBounds('stage7')
    const { roadA, roadB } = EXPANSION_STAGES.stage7.layout.zonesUnits
    const onRoad = (z) => (z > roadA[0] && z < roadA[1]) || (z > roadB[0] && z < roadB[1])
    const students = placements.filter(({ type }) => type === 'unconsciousStudent')
    expect(students.map(({ id }) => id)).toEqual(['stage7-student-stationery-west', 'stage7-student-academy-east'])
    for (const { position: [x, , z] } of students) {
      expect(x).toBeGreaterThanOrEqual(bounds.minX); expect(x).toBeLessThanOrEqual(bounds.maxX)
      expect(z).toBeGreaterThanOrEqual(bounds.minZ); expect(z).toBeLessThanOrEqual(bounds.maxZ)
      expect(onRoad(z)).toBe(false)
    }
    const obstacles = getStageObjectSightObstacles('stage7')
    const inside = (x, z) => obstacles.some((o) => Math.abs(x - o.x) <= o.halfX && Math.abs(z - o.z) <= o.halfZ)
    const key = getQuestTargetPosition('stage7', 'stage7-shutter-key', getQuestDefinition('stage7-shutter-key').itemTarget, placements)
    const pass = getQuestTargetPosition('stage7', 'stage7-bus-pass', getQuestDefinition('stage7-bus-pass').itemTarget, placements)
    expect(key.sourceId).toBe('exp_s7_gacha_north')
    expect(pass.sourceId).toBe('exp_s7_playground_slide')
    expect(key.position[0]).toBeCloseTo(-7.2); expect(key.position[2]).toBeCloseTo(-6)
    for (const { position: [x, , z] } of [key, pass]) {
      // 가장 가까운 설 수 있는 점까지 상호작용 반경 안.
      const cx = Math.min(Math.max(x, bounds.minX), bounds.maxX)
      const cz = Math.min(Math.max(z, bounds.minZ), bounds.maxZ)
      expect(Math.hypot(x - cx, z - cz)).toBeLessThan(QUEST_ITEM_INTERACTION_RADIUS)
      expect(inside(x, z)).toBe(false)
      expect(onRoad(z)).toBe(false)
    }
    // 버스표는 큰길(도로 B) 건너편 마을 안쪽에 있다 — 시작점(0, 0) 쪽 골목에서 도로를 건너야 한다.
    expect(pass.position[2]).toBeGreaterThan(roadB[1])
  }, 20000)

  // Stage 8 새싹 상점가(2026-12-06): 의뢰 학생 2명은 시계탑 광장, 약봉지는 서쪽 약국 매대 앞, 장바구니는 남문 가까운 동쪽 보도.
  // 네 자리 모두 이동 한계 안, 노점·시계탑·진열대 콜라이더 밖(상호작용 반경만큼 띄움), 보스 셔터 줄이 생길 수 있는 띠 밖.
  it('places the Stage 8 quests on real market placements away from colliders and shutter lines', async () => {
    const { getStageObjectPlacements } = await import('../components/StageObjects/stageObjectPlacements.js')
    const { getStageObjectColliders, getStageObjectSightObstacles } = await import('../components/StageObjects/stageObjectColliders.js')
    const { getQuestTargetPosition, getQuestNoticeMarkerPosition, QUEST_ITEM_INTERACTION_RADIUS } = await import('../components/QuestWorldLayer.jsx')
    const { getPlayerMovementBounds } = await import('./playerMovementBounds.js')
    const { EXPANSION_STAGES, EXPANSION_BOSSES } = await import('./expansionContent.js')
    const { planMarketShutter } = await import('./marketShutter.js')
    const { getStageShopSeller } = await import('./stageShops.js')
    const placements = getStageObjectPlacements('stage8')
    const ids = new Set(placements.map(({ id }) => id))
    const quests = getStageQuestDefinitions('stage8')
    expect(quests.map(({ id }) => id)).toEqual(['stage8-prescription', 'stage8-lost-basket'])
    for (const quest of quests) {
      expect(ids.has(quest.giver.placementId)).toBe(true)
      expect(ids.has(quest.completion.placementId)).toBe(true)
      expect(ids.has(quest.itemTarget.placementId)).toBe(true)
      expect(quest.completion.kind).toBe('return')
      expect(quest.rewardGold).toBe(2)
    }
    // 학생은 콜라이더가 아니다 — 고정·시야 장애물 목록에 들어가지 않는다.
    const colliderIds = getStageObjectColliders('stage8').map(({ id }) => id)
    expect(colliderIds.some((id) => id.startsWith('stage8-student'))).toBe(false)
    const bounds = getPlayerMovementBounds('stage8')
    const obstacles = getStageObjectSightObstacles('stage8')
    expect(obstacles.some(({ id }) => String(id).startsWith('stage8-student'))).toBe(false)
    // 상자 밖으로 떨어진 거리(0 = 안쪽). 2026-12-09 배치 A2: 돈 노점은 회전 상자 — 상자 로컬로 잰다.
    const gapToBox = (x, z, o) => {
      const dx = x - o.x, dz = z - o.z, c = o.cosY ?? 1, sn = o.sinY ?? 0
      return Math.hypot(Math.max(0, Math.abs(dx * c - dz * sn) - o.halfX), Math.max(0, Math.abs(dx * sn + dz * c) - o.halfZ))
    }
    const clearOfColliders = (x, z, margin) => obstacles.every((o) => gapToBox(x, z, o) >= margin)
    // 보스 셔터 후보 줄은 패턴 행의 구역(②·④) 안에서만 나온다 — 그 띠(상호작용 반경 포함) 밖이어야 한다.
    const SHUTTER = EXPANSION_BOSSES.B12.patterns.find((p) => p.id === 'b12_shutter')
    const { zonesUnits } = EXPANSION_STAGES.stage8.layout
    const shutterBands = SHUTTER.zones.map((name) => [Math.min(...zonesUnits[name]), Math.max(...zonesUnits[name])])
    const offShutterLines = (z, radius) => shutterBands.every(([z0, z1]) => z + radius <= z0 || z - radius >= z1)

    const students = placements.filter(({ type }) => type === 'unconsciousStudent')
    expect(students.map(({ id }) => id)).toEqual(['stage8-student-errand-east', 'stage8-student-basket-west'])
    for (const { id, position: [x, , z] } of students) {
      expect(x, id).toBeGreaterThanOrEqual(bounds.minX); expect(x, id).toBeLessThanOrEqual(bounds.maxX)
      expect(z, id).toBeGreaterThanOrEqual(bounds.minZ); expect(z, id).toBeLessThanOrEqual(bounds.maxZ)
      expect(clearOfColliders(x, z, 1), id).toBe(true)
      expect(offShutterLines(z, 1), id).toBe(true)
    }

    const medicine = getQuestTargetPosition('stage8', 'stage8-prescription', getQuestDefinition('stage8-prescription').itemTarget, placements)
    const basket = getQuestTargetPosition('stage8', 'stage8-lost-basket', getQuestDefinition('stage8-lost-basket').itemTarget, placements)
    expect(medicine.sourceId).toBe('exp_s8_rack_w2')
    expect(basket.sourceId).toBe('exp_s8_rack_e4')
    // 기획 §10 자리: 약봉지 = JY약국 매대 앞 (−7.0, 0). 장바구니 = 남문 가까운 동쪽 (3.4, 15.6)
    // (2026-12-09 배치 A2 §4-3 — 옛 (6.2, 15.0)은 남문 앞 닭꼬치 노점 지붕 뒤라 안 보였다).
    expect(medicine.position[0]).toBeCloseTo(-7.0); expect(medicine.position[2]).toBeCloseTo(0)
    expect(basket.position[0]).toBeCloseTo(3.4); expect(basket.position[2]).toBeCloseTo(15.6)
    const pharmacy = getStageShopSeller('stage8', 'pharmacy')
    expect(Math.hypot(medicine.position[0] - pharmacy.position.x, medicine.position[2] - pharmacy.position.z)).toBeLessThanOrEqual(pharmacy.interactionRadiusUnits)
    for (const target of [medicine, basket]) {
      const [x, , z] = target.position
      // 물건 자리 자체가 설 수 있는 자리(이동 한계 안)이고, 콜라이더와 상호작용 반경만큼 떨어져 있다.
      expect(x).toBeGreaterThanOrEqual(bounds.minX); expect(x).toBeLessThanOrEqual(bounds.maxX)
      expect(z).toBeGreaterThanOrEqual(bounds.minZ); expect(z).toBeLessThanOrEqual(bounds.maxZ)
      expect(clearOfColliders(x, z, QUEST_ITEM_INTERACTION_RADIUS)).toBe(true)
      expect(offShutterLines(z, QUEST_ITEM_INTERACTION_RADIUS)).toBe(true)
    }
    // '?' 표시는 기준 진열대가 아니라 물건 바로 위에 뜬다.
    for (const quest of quests) {
      const item = getQuestTargetPosition('stage8', quest.id, quest.itemTarget, placements)
      const marker = getQuestNoticeMarkerPosition('stage8', quest.id, quest.itemTarget, placements)
      expect(marker.position[0]).toBeCloseTo(item.position[0]); expect(marker.position[2]).toBeCloseTo(item.position[2])
    }

    // 실제 셔터 자리 정하기로도 확인: 로사리가 어디에 서 있든(이동 한계 안 1u 격자, 회차 짝·홀) 셔터 벽 띠가 네 자리의 상호작용 원에 닿지 않는다.
    const spots = [...students.map(({ position: [x, , z] }) => [x, z]), [medicine.position[0], medicine.position[2]], [basket.position[0], basket.position[2]]]
    let planned = 0
    for (let pz = Math.ceil(bounds.minZ); pz <= bounds.maxZ; pz += 1) {
      for (let px = Math.ceil(bounds.minX); px <= bounds.maxX; px += 1) {
        for (const castIndex of [0, 1]) {
          const plan = planMarketShutter(SHUTTER, { stageId: 'stage8', playerX: px, playerZ: pz, castIndex, obstacles })
          if (!plan) continue
          planned += 1
          const half = plan.thicknessUnits / 2
          for (const [sx, sz] of spots) {
            const hitsWall = plan.pieces.some(([x0, x1]) => sx + QUEST_ITEM_INTERACTION_RADIUS > x0 && sx - QUEST_ITEM_INTERACTION_RADIUS < x1)
              && Math.abs(sz - plan.z) < half + QUEST_ITEM_INTERACTION_RADIUS
            expect(hitsWall, `player (${px}, ${pz}) cast ${castIndex} wall z ${plan.z} vs spot (${sx}, ${sz})`).toBe(false)
          }
        }
      }
    }
    expect(planned).toBeGreaterThan(100)
  }, 20000)
})
