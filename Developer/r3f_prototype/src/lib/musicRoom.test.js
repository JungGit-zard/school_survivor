import { describe, expect, it } from 'vitest'
import { getTrackStageNumbers, MUSIC_ROOM_TRACKS } from './musicRoom.js'
import { TITLE_BGM_URL } from './titleBgm.js'
import { STAGE_CONFIGS, VISIBLE_STAGE_IDS } from './stageConfig.js'
import { LOBBY_BGM_URL } from '../components/LobbyBgm.jsx'
import { getStageBgmUrl, STAGE1_BGM_URL, STAGE2_BGM_URL, STAGE5_BGM_URL, STAGE6_BGM_URL, STAGE7_BGM_URL, STAGE8_BGM_URL } from '../components/Stage1Bgm.jsx'

describe('MUSIC_ROOM_TRACKS', () => {
  it('lists the eight songs the game plays, in game order, with the screens\' own URLs', () => {
    expect(MUSIC_ROOM_TRACKS).toEqual([
      { id: 'opening', url: TITLE_BGM_URL },
      { id: 'lobby', url: LOBBY_BGM_URL },
      { id: 'stageOdd', url: STAGE1_BGM_URL },
      { id: 'stageEven', url: STAGE2_BGM_URL },
      { id: 'stage5', url: STAGE5_BGM_URL },
      { id: 'stage6', url: STAGE6_BGM_URL },
      { id: 'stage7', url: STAGE7_BGM_URL },
      { id: 'stage8', url: STAGE8_BGM_URL },
    ])
    expect(new Set(MUSIC_ROOM_TRACKS.map((track) => track.url)).size).toBe(8)
  })

  it('is frozen, entries included', () => {
    expect(Object.isFrozen(MUSIC_ROOM_TRACKS)).toBe(true)
    for (const track of MUSIC_ROOM_TRACKS) expect(Object.isFrozen(track)).toBe(true)
  })

  // 2026-12-05 soundmini: Stage 8은 숨긴 초안인데 전용 곡(/music/stage8_market.mp3)이 생겼다. 음악실은 이름을 보여 주므로
  // 공개 스테이지의 곡만 싣고, 초안 전용 곡은 그 스테이지가 공개될 때 목록·이름과 함께 넣는다(곡 이름이 스포일러가 되지 않게).
  it('holds the song of every released stage', () => {
    const urls = new Set(MUSIC_ROOM_TRACKS.map((track) => track.url))
    for (const stageId of VISIBLE_STAGE_IDS) expect(urls.has(getStageBgmUrl(stageId))).toBe(true)
  })

  it('holds back the own song of a draft stage until that stage is released', () => {
    const urls = new Set(MUSIC_ROOM_TRACKS.map((track) => track.url))
    const visibleUrls = new Set(VISIBLE_STAGE_IDS.map((stageId) => getStageBgmUrl(stageId)))
    for (const stageId of Object.keys(STAGE_CONFIGS)) {
      const url = getStageBgmUrl(stageId)
      if (!VISIBLE_STAGE_IDS.includes(stageId) && !visibleUrls.has(url)) expect(urls.has(url), stageId).toBe(false)
    }
  })
})

describe('getTrackStageNumbers', () => {
  const stageIds = ['stage1', 'stage2', 'stage3', 'stage4']

  it('maps odd stages to stageOdd and even stages to stageEven', () => {
    expect(getTrackStageNumbers('stageOdd', stageIds)).toEqual([1, 3])
    expect(getTrackStageNumbers('stageEven', stageIds)).toEqual([2, 4])
  })

  it('gives [] for opening and lobby', () => {
    expect(getTrackStageNumbers('opening', stageIds)).toEqual([])
    expect(getTrackStageNumbers('lobby', stageIds)).toEqual([])
  })

  it('sorts ascending and skips duplicates and ids that are not stages', () => {
    // stage5는 전용곡(candy_boy)이라 홀수 공용곡 목록에 없다.
    expect(getTrackStageNumbers('stageOdd', ['stage9', 'stage1', 'stage5', 'stage1', 'bonus', null])).toEqual([1, 9])
    expect(getTrackStageNumbers('stage5', ['stage9', 'stage5', 'stage5'])).toEqual([5])
    expect(getTrackStageNumbers('stageEven', ['stage10', 'stage2', 'stage4'])).toEqual([2, 4, 10])
  })

  it('gives [] for an unknown track or no stage ids', () => {
    expect(getTrackStageNumbers('nope', stageIds)).toEqual([])
    expect(getTrackStageNumbers(undefined, stageIds)).toEqual([])
    expect(getTrackStageNumbers('stageOdd', undefined)).toEqual([])
    expect(getTrackStageNumbers('stageOdd', [])).toEqual([])
  })

  it('puts every released stage under exactly one stage song', () => {
    const ids = [...VISIBLE_STAGE_IDS]
    const all = MUSIC_ROOM_TRACKS.flatMap((track) => getTrackStageNumbers(track.id, ids))
    expect(all).toHaveLength(ids.length)
    expect(new Set(all).size).toBe(ids.length)
    expect(getTrackStageNumbers('stage7', ids)).toEqual([7])
    expect(getTrackStageNumbers('stage8', ids)).toEqual([8])
  })
})
