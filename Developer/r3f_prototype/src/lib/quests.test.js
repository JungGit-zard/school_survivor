import { describe, expect, it } from 'vitest'
import { getDialogueText } from '../dialogues/dialogueStore.js'
import {
  QUEST_DEFINITIONS,
  createStageQuestProgress,
  getQuestDefinition,
  getStageQuestDefinitions,
} from './quests.js'

describe('stage quest definitions', () => {
  it('exposes the fourteen planned quests as two independent quests per stage', () => {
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
    ])
    for (const stageId of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7']) {
      expect(getStageQuestDefinitions(stageId)).toHaveLength(2)
    }
    // 퀘스트는 stageId로만 묶여 다른 스테이지로 새지 않는다. 초안 Stage 8~10은 퀘스트가 없다.
    for (const stageId of ['stage8', 'stage9', 'stage10']) expect(getStageQuestDefinitions(stageId)).toEqual([])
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
})
