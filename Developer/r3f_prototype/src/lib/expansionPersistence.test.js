// @vitest-environment jsdom
// Local snapshots/injected transports only. Never connects to Firebase.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { _resetFirebaseProgressForTests, _setFirebaseProgressClientForTests, applyCloudProgressSnapshot, buildCloudProgressSnapshot, requestCloudProgressSave } from './firebaseProgress.js'
import { load, incrementRecord, setBestIfHigher } from './playerRecords.js'
import { getZombieTypeLabel, isKnownZombieType, normalizeZombieEncounterMap, recordZombieEncounter } from './zombieEncyclopedia.js'
import { getRankingScorePolicy, getStagePriority, getRankingScore, getBossKillBonus } from './rankingScorePolicy.js'
import { ALLOWED_STAGE_IDS, SERVER_STAGE_BONUS, expectedScore, normalizeRun } from '../../functions/src/ranking.js'
import { EXPANSION_ENEMIES, EXPANSION_BOSSES } from './expansionContent.js'
import { EXPANSION_PART2_LIBRARY_ARCHIVE } from './expansionPart2Archive.js'

const contract = JSON.parse(readFileSync(resolve('../../Planner/expansion_20261016/content_data.json'), 'utf8'))
const actors = [...contract.enemies, ...contract.bosses]
// 2026-11-08 Stage 6 운동장 교체: E19/E20/E21/B05는 금서 도서관 원안 라벨 대신 운동장 라벨을 쓴다.
// 라벨 정본은 런타임 저작 데이터(expansionContent), 도서관 원안은 2부 보존 데이터(expansionPart2Archive)에 남는다.
const STAGE6_REPLACED_IDS = ['E19', 'E20', 'E21', 'B05']
const authoredLabel = (id) => (EXPANSION_ENEMIES[id] ?? EXPANSION_BOSSES[id]).nameKo
const user = { uid: 'expansion-unit-fixture' }
const snapshot = (progress = {}) => ({ schemaVersion: 1, profile: { uid: user.uid, displayName: 'Fixture', nickname: '' }, progress: { goldTotal: 42, weaponUnlockSchemaVersion: 2, ...progress } })

beforeEach(() => _resetFirebaseProgressForTests())
afterEach(() => vi.unstubAllEnvs())

describe('expansion persistence contract', () => {
  it('preserves all ten new record fields through hydrate, mutation, save and rehydrate without losing Stage1-5', async () => {
    const records = { totalRuns: 8, bestSurvivalSeconds: 766, stage1Clears: 3, stage2Clears: 2, stage2BestSurvivalSec: 366, stage3Clears: 1, stage3BestSurvivalSec: 321, stage4Clears: 1, stage4BestSurvivalSec: 481, stage5Clears: 1, stage5BestSurvivalSec: 300 }
    for (const stage of contract.stages) Object.assign(records, { [stage.clearRecordKey]: 2, [stage.bestRecordKey]: 600 })
    applyCloudProgressSnapshot(snapshot({ records }), user)
    // 원격 노드 = 하이드레이트 직후 상태. 저장은 origin의 트랜잭션 계약으로 이 노드 위에 병합된다.
    let remote = structuredClone(buildCloudProgressSnapshot())
    for (const stage of contract.stages) {
      expect(load()[stage.clearRecordKey]).toBe(2)
      incrementRecord(stage.clearRecordKey)
      setBestIfHigher(stage.bestRecordKey, 700)
      setBestIfHigher(stage.bestRecordKey, 200)
    }
    // 저장 계약(3984b1b4): 진행도는 users/{uid}/progress 트랜잭션, profile 등 상위 필드는 users/{uid} update.
    const progressPath = `users/${user.uid}/progress`
    _setFirebaseProgressClientForTests({
      load: async () => structuredClone(remote),
      transaction: async (path, mutate) => {
        expect(path).toBe(progressPath)
        const next = mutate(structuredClone(remote.progress))
        if (next === undefined) return { committed: false, snapshot: { val: () => structuredClone(remote.progress) } }
        remote = { ...remote, progress: structuredClone(next) }
        return { committed: true, snapshot: { val: () => structuredClone(remote.progress) } }
      },
      update: async (path, values) => {
        expect(path).toBe(`users/${user.uid}`)
        remote = { ...remote, ...structuredClone(values) }
      },
    })
    for (const [key, value] of Object.entries({ VITE_FIREBASE_API_KEY: 'fixture', VITE_FIREBASE_AUTH_DOMAIN: 'fixture.invalid', VITE_FIREBASE_DATABASE_URL: 'https://fixture.invalid', VITE_FIREBASE_PROJECT_ID: 'fixture', VITE_FIREBASE_APP_ID: 'fixture' })) vi.stubEnv(key, value)
    expect(await requestCloudProgressSave(user)).toBe(true)
    const saved = structuredClone(remote)
    expect(saved.schemaVersion).toBe(1)
    applyCloudProgressSnapshot(saved, user)
    for (const stage of contract.stages) {
      expect(load()[stage.clearRecordKey]).toBe(3)
      expect(load()[stage.bestRecordKey]).toBe(700)
    }
    for (const [key, value] of Object.entries(records).filter(([key]) => !/^stage(?:[6-9]|10)/.test(key))) expect(load()[key]).toBe(value)
    expect(buildCloudProgressSnapshot().progress.goldTotal).toBe(42)
  })

  it('defaults missing additive fields, strips unknown records and preserves only real boss passives', () => {
    applyCloudProgressSnapshot(snapshot({ records: { stage6Clears: -3, stage7BestSurvivalSec: 'bad', stage11Clears: 9 }, bossPassiveUnlocks: { b01SetSquare: true, b05Invented: true } }), user)
    const progress = buildCloudProgressSnapshot().progress
    for (const stage of contract.stages) {
      expect(progress.records[stage.clearRecordKey]).toBe(0)
      expect(progress.records[stage.bestRecordKey]).toBe(0)
    }
    expect(progress.records).not.toHaveProperty('stage11Clears')
    expect(progress.bossPassiveUnlocks).toEqual({ b01SetSquare: true })
  })

  it('keeps the Stage 6 library originals of E19/E20/E21/B05 in the Part 2 archive while runtime uses the schoolyard labels', () => {
    const archive = EXPANSION_PART2_LIBRARY_ARCHIVE
    const archived = Object.fromEntries([...archive.enemies, archive.boss].map((actor) => [actor.id, actor.nameKo]))
    expect(archived).toEqual({ E19: '서가운반 좀비', E20: '색인질주 좀비', E21: '반납투척 좀비', B05: '금서관장' })
    for (const id of STAGE6_REPLACED_IDS) {
      expect(contract.enemies.concat(contract.bosses).find((actor) => actor.id === id).nameKo).toBe(archived[id])
      expect(authoredLabel(id)).not.toBe(archived[id])
    }
    expect(STAGE6_REPLACED_IDS.map(authoredLabel)).toEqual(['조회 줄서기 좀비', '국민체조 좀비', '계주 바통 좀비', '교장 선생님 좀비'])
  })

  it.each(actors)('records $id with its exact authored label without waiting for runtime pool registration', ({ id, nameKo }) => {
    applyCloudProgressSnapshot(snapshot({ encounteredZombieTypes: { E01: 1 } }), user)
    expect(isKnownZombieType(id)).toBe(true)
    expect(getZombieTypeLabel(id)).toBe(STAGE6_REPLACED_IDS.includes(id) ? authoredLabel(id) : nameKo)
    expect(recordZombieEncounter(id)).toBe(true)
    expect(recordZombieEncounter(id)).toBe(false)
    const saved = buildCloudProgressSnapshot()
    applyCloudProgressSnapshot(saved, user)
    expect(buildCloudProgressSnapshot().progress.encounteredZombieTypes).toEqual({ E01: 1, [id]: 1 })
  })

  it('keeps unknown encounter IDs and malformed values out of both normalizers', () => {
    // E71~E88(블록 좀비)·E89~E106(2차 신규 좀비)은 정식 id다 — '모르는 id' 예시는 아직 없는 E107을 쓴다.
    const invalid = { E18: 1, E107: 1, B11: 1, E19: '1', E20: 2, B05: false }
    expect(normalizeZombieEncounterMap(invalid)).toEqual({})
    applyCloudProgressSnapshot(snapshot({ encounteredZombieTypes: invalid }), user)
    expect(buildCloudProgressSnapshot().progress.encounteredZombieTypes).toEqual({})
    expect(recordZombieEncounter('E107')).toBe(false)
  })

  it.each(Array.from({ length: 10 }, (_, i) => i + 1))('keeps stage%s client/server bonus, priority and score parity', (order) => {
    const stageId = `stage${order}`
    const bonus = 60 * (order - 1)
    if (order >= 6) expect(contract.stages.find((stage) => stage.id === stageId).scoreStageBonus).toBe(bonus)
    expect(getRankingScorePolicy({}).stageBonus[stageId]).toBe(bonus)
    expect(SERVER_STAGE_BONUS[stageId]).toBe(bonus)
    expect(getStagePriority(stageId)).toBe(order)
    expect(ALLOWED_STAGE_IDS.has(stageId)).toBe(true)
    for (const cleared of [false, true]) {
      for (const bossDefeated of [false, true]) {
        // 보스는 300000초에 잡혔다고 본다 — 이후 점수에는 20%가 곱해지지 않는다.
        const bossBonus = bossDefeated ? getBossKillBonus({ stageId, survivalSeconds: 300000 }) : 0
        const score = getRankingScore({ stageId, survivalSeconds: 360000, cleared, bossBonus })
        expect(expectedScore(stageId, 360000000, cleared, bossDefeated ? { bossKillTimeMs: 300000000 } : {})).toBe(score)
        expect(normalizeRun({ runId: 'expansion_test_run', stageId, score, timeMs: 360000000, cleared }).stageId).toBe(stageId)
      }
    }
  })

  it.each(['stage11', 'stage0', 'stage6/other', 'stage01'])('rejects unknown server stage %s', (stageId) => {
    expect(() => normalizeRun({ runId: 'expansion_test_run', stageId, score: 1, timeMs: 1000 })).toThrow('Unknown stageId')
  })
})
