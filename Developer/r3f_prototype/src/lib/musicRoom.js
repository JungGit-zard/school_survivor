// Music room (lobby menu): every song the game plays, in game order. The URLs are the
// constants the playing screens use, so this list cannot drift from the game.
import { TITLE_BGM_URL } from './titleBgm.js'
import { LOBBY_BGM_URL } from './lobbyBgm.js'
import { getStageBgmUrl, STAGE1_BGM_URL, STAGE2_BGM_URL, STAGE5_BGM_URL, STAGE6_BGM_URL, STAGE7_BGM_URL, STAGE8_BGM_URL } from '../components/Stage1Bgm.jsx'

export const MUSIC_ROOM_TRACKS = Object.freeze([
  Object.freeze({ id: 'opening', url: TITLE_BGM_URL }),
  Object.freeze({ id: 'lobby', url: LOBBY_BGM_URL }),
  Object.freeze({ id: 'stageOdd', url: STAGE1_BGM_URL }),
  Object.freeze({ id: 'stageEven', url: STAGE2_BGM_URL }),
  // 2026-12-01 soundmini: 스테이지 전용곡(5·6은 11-08부터, 7은 12-01 자체 곡)이 음악실에서 빠져 있었다.
  Object.freeze({ id: 'stage5', url: STAGE5_BGM_URL }),
  Object.freeze({ id: 'stage6', url: STAGE6_BGM_URL }),
  Object.freeze({ id: 'stage7', url: STAGE7_BGM_URL }),
  // 2026-12-09 Stage 8 공개: 스8 전용 곡(stage8_market, soundmini 12-05)을 공개와 함께 싣는다.
  Object.freeze({ id: 'stage8', url: STAGE8_BGM_URL }),
])

// Ascending stage numbers among `stageIds` whose stage music is this track. Opening and
// lobby are no stage's music, so they get [].
export function getTrackStageNumbers(trackId, stageIds) {
  const track = MUSIC_ROOM_TRACKS.find((entry) => entry.id === trackId)
  if (!track) return []
  const numbers = new Set()
  for (const stageId of stageIds ?? []) {
    const match = /^stage(\d+)$/.exec(String(stageId))
    if (match && getStageBgmUrl(stageId) === track.url) numbers.add(Number(match[1]))
  }
  return [...numbers].sort((a, b) => a - b)
}
