// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  RANKING_LIMIT,
  buildLocalPlayerRankingEntry,
  buildThisRunEntry,
  createRankingRows,
  formatSurvivalTime,
  formatLastPlayedAt,
  mergeCloudEntries,
} from './userRanking.js'
import { saveNicknameForUser } from './userNickname.js'

describe('user ranking helpers', () => {
  it('retains explicit zero-score entrant rows and rejects missing or invalid zero-time records', () => {
    const rows = createRankingRows([
      { uid: 'guest', displayName: 'Guest', score: 0, timeMs: 0 },
      { uid: 'google', displayName: 'Google', score: 0, timeMs: 0 },
      {}, { uid: 'missing' }, { uid: 'negative', score: -1, timeMs: 0 },
      { uid: 'invalid', score: NaN, timeMs: 0 },
    ])
    expect(rows.filter((row) => !row.empty)).toHaveLength(2)
    expect(rows[0]).toMatchObject({ score: 0, survivalSeconds: 0, empty: false })
  })
  it('sorts entries by survival score and fills ranks through 50', () => {
    const rows = createRankingRows([
      { displayName: '민수', survivalSeconds: 220, stageId: 'stage1', cleared: false },
      { displayName: '지안', survivalSeconds: 180, stageId: 'stage2', cleared: false },
      { displayName: '하린', survivalSeconds: 240, stageId: 'stage1', cleared: true },
    ])

    expect(rows).toHaveLength(RANKING_LIMIT)
    // 240초 stage1 탈출: 240 + 탈출 보너스 15%(36) = 276
    expect(rows[0]).toMatchObject({ rank: 1, displayName: '하린', score: 276, stageId: 'stage1', empty: false })
    expect(rows[1]).toMatchObject({ rank: 2, displayName: '지안', score: 240, stageId: 'stage2', empty: false })
    expect(rows[2]).toMatchObject({ rank: 3, displayName: '민수', score: 220, stageId: 'stage1', empty: false })
    expect(rows[49]).toMatchObject({ rank: 50, displayName: '', score: 0, survivalSeconds: 0, empty: true })
  })

  it('caps ranking rows at the top 50 entries', () => {
    const rows = createRankingRows(
      Array.from({ length: 125 }, (_, index) => ({
        displayName: `User ${index + 1}`,
        survivalSeconds: 125 - index,
        stageId: 'stage1',
      })),
    )

    expect(rows).toHaveLength(RANKING_LIMIT)
    expect(rows[0].score).toBe(125)
    expect(rows[49].score).toBe(76)
  })

  it('builds the local player entry from the best stage record', () => {
    const entry = buildLocalPlayerRankingEntry({
      bestSurvivalSeconds: 180,
      stage2BestSurvivalSec: 220,
    }, { displayName: 'Player One' })

    expect(entry).toMatchObject({
      displayName: 'Player One',
      score: 280,
      survivalSeconds: 220,
      stageLabel: 'Stage 2',
      stageId: 'stage2',
      local: true,
    })
  })

  it('builds the local player entry from a stage4 best record (M4)', () => {
    const entry = buildLocalPlayerRankingEntry({
      bestSurvivalSeconds: 180,
      stage2BestSurvivalSec: 220,
      stage3BestSurvivalSec: 150,
      stage4BestSurvivalSec: 200,
    }, { displayName: 'Player Four' })

    // stage4: 200 + 180 = 380 beats stage2 (220 + 60 = 280) and stage3 (150 + 120 = 270).
    expect(entry).toMatchObject({
      displayName: 'Player Four',
      score: 380,
      survivalSeconds: 200,
      stageLabel: 'Stage 4',
      stageId: 'stage4',
      local: true,
    })
  })

  it('builds the local player entry from a stage3 best record (M4)', () => {
    const entry = buildLocalPlayerRankingEntry({
      stage3BestSurvivalSec: 240,
      stage3Clears: 1,
    }, { displayName: 'Player Three' })

    // stage3 탈출 240: base 240 + 120 = 360, 탈출 보너스 15%(54) = 414.
    expect(entry).toMatchObject({
      score: 414,
      stageId: 'stage3',
      stageLabel: 'Stage 3',
      cleared: true,
      local: true,
    })
  })

  it('does not mark a 240 second local survival as cleared without an exit clear record', () => {
    const entry = buildLocalPlayerRankingEntry({ bestSurvivalSeconds: 240, stage1Clears: 0 })
    expect(entry).toMatchObject({ survivalSeconds: 240, cleared: false, score: 240 })
  })

  it('does not infer a cloud clear from survival time alone', () => {
    const [entry] = createRankingRows([{ displayName: 'Long Runner', survivalSeconds: 240, stageId: 'stage1', cleared: false }], 1)
    expect(entry).toMatchObject({ survivalSeconds: 240, cleared: false, score: 240 })
  })

  it('prefers the saved Google-matched nickname for the local player ranking entry', () => {
    saveNicknameForUser({ uid: 'uid-1' }, '랭킹 생존자')

    const entry = buildLocalPlayerRankingEntry({
      bestSurvivalSeconds: 180,
      stage2BestSurvivalSec: 0,
    }, { uid: 'uid-1', displayName: 'Google Name' })

    expect(entry.displayName).toBe('랭킹 생존자')
  })

  it('formats survival seconds as minutes and seconds', () => {
    expect(formatSurvivalTime(0)).toBe('0:00')
    expect(formatSurvivalTime(82)).toBe('1:22')
    expect(formatSurvivalTime(240)).toBe('4:00')
  })

  it('keeps only the best cloud score for each Google uid', () => {
    const merged = mergeCloudEntries(null, [
      { uid: 'uid-1', displayName: 'A', survivalSeconds: 120, stageId: 'stage1' },
      { uid: 'uid-1', displayName: 'A', survivalSeconds: 180, stageId: 'stage1' },
      { uid: 'uid-2', displayName: 'B', survivalSeconds: 150, stageId: 'stage2' },
    ], 'uid-1')

    expect(merged).toHaveLength(2)
    expect(merged.find((entry) => entry.uid === 'uid-1')).toMatchObject({ score: 180 })
  })

  it('accepts cloud aggregate rows that only carry timeMs', () => {
    const rows = createRankingRows([{ uid: 'uid-1', displayName: '합산왕', score: 500, timeMs: 120000 }], 1)

    expect(rows[0]).toMatchObject({ displayName: '합산왕', score: 500, survivalSeconds: 120, empty: false })
  })
})

describe('actual last-play presentation', () => {
  it('keeps numeric event times through normalization and formats exact KST', () => {
    const value = Date.parse('2026-10-17T15:01:02Z')
    const row = createRankingRows([{ uid: 'real', score: 0, timeMs: 0, lastPlayedAt: value }])[0]
    expect(row.lastPlayedAt).toBe(value)
    expect(formatLastPlayedAt(row.lastPlayedAt)).toBe('2026-10-18 00:01:02 KST')
  })
  it.each([undefined, null, '', 0, -1, NaN, '0', '1', 'not a date'])('marks unknown times without inventing epoch: %s', (value) => {
    expect(formatLastPlayedAt(value)).toBe('시각 기록 없음')
  })
  it('never substitutes submission or login metadata for actual play time', () => {
    const row = createRankingRows([{ uid: 'real', score: 0, timeMs: 0, submittedAt: Date.now(), lastLoginAt: Date.now() }])[0]
    expect(formatLastPlayedAt(row.lastPlayedAt)).toBe('시각 기록 없음')
  })
})

describe('createRankingRows ownUid / buildThisRunEntry (Terry 2026-12-02)', () => {
  it('marks only my own uid as local', () => {
    const rows = createRankingRows([{ uid: 'a', score: 5, timeMs: 0 }, { uid: 'me', score: 3, timeMs: 0 }], RANKING_LIMIT, { ownUid: 'me' })
    expect(rows.filter((row) => row.local).map((row) => row.uid)).toEqual(['me'])
  })

  it('shows the run only where it did not become my best', () => {
    const submission = { status: 'recorded', bestOn: ['daily'], uid: 'me', stageId: 'stage2', score: 518, timeMs: 396000 }
    expect(buildThisRunEntry(submission, 'allTime')).toMatchObject({ uid: 'me', score: 518, stageId: 'stage2', local: true })
    expect(buildThisRunEntry(submission, 'daily')).toBeNull()
    expect(buildThisRunEntry({ ...submission, entrant: true }, 'allTime')).toBeNull()
    expect(buildThisRunEntry({ ...submission, status: 'notSubmitted' }, 'allTime')).toBeNull()
    expect(buildThisRunEntry({ status: 'notBest', bestOn: [], uid: 'me', stageId: 'stage1', score: 0, timeMs: 0 }, 'weekly')).toMatchObject({ score: 0 })
  })
})
