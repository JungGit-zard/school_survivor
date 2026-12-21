import { describe, expect, it } from 'vitest'
import { STAGE_CONFIGS } from './stageConfig.js'
import { getStageEntryAssets, getStageEntryModelUrls, getStageEntryTextureUrls } from './stageEntryPreload.js'

// 목록은 스테이지 데이터(entryAssets)에서 온다. 보드가 실제로 읽는 주소와 맞는지는 stageEntryAssets.coverage.test.jsx가 본다.
const STAGE_IDS = Object.keys(STAGE_CONFIGS)
const joined = (stageId) => getStageEntryTextureUrls(stageId).join(' ')

describe('stage entry preload mapping', () => {
  it('preloads only the selected stage floor assets', () => {
    expect(joined('stage1')).toMatch(/tile_stage01/)
    expect(joined('stage2')).toMatch(/stage02_corridor_end_wall/)
    expect(joined('stage2')).not.toMatch(/tile_stage0/) // 2026-12-22: 절차적 테라조 바닥이라 타일 그림을 받지 않는다
    expect(joined('stage3')).not.toMatch(/tile_stage0[12]/)
    expect(joined('stage4')).toMatch(/tile_stage04_white_ceramic/)
  })

  it('warms the shared indoor floor art atlas exactly on the indoor (non-expansion) boards', () => {
    for (const stageId of STAGE_IDS) {
      const indoor = Boolean(STAGE_CONFIGS[stageId].entryAssets)
      expect(joined(stageId).includes('indoor_floor_atlas'), stageId).toBe(indoor)
    }
  })

  it('keeps the Stage 2 end-wall exclusive to Stage 2', () => {
    for (const stageId of STAGE_IDS) {
      expect(joined(stageId).includes('stage02_corridor_end_wall'), stageId).toBe(stageId === 'stage2')
    }
  })

  it('never hands a stage another stage list (stages 6+ used to fall back to the Stage 1 tile)', () => {
    for (const stageId of STAGE_IDS) {
      expect(getStageEntryAssets(stageId), stageId).not.toBeNull()
      if (stageId !== 'stage1') expect(joined(stageId), stageId).not.toMatch(/tile_stage01/)
    }
  })

  it('includes spawn smoke for every stage and no boss face image (faces are procedural)', () => {
    for (const stageId of STAGE_IDS) {
      expect(joined(stageId)).toMatch(/spawn_smoke_puff/)
      expect(joined(stageId)).not.toMatch(/_face/)
    }
  })

  it('lists the outdoor ground maps and the board dressing GLB for the outdoor boards, plus the bonus-round board', () => {
    expect(joined('stage6')).toMatch(/schoolyard\/grass/)
    expect(getStageEntryModelUrls('stage6').join(' ')).toMatch(/schoolyard_dressing\.glb/)
    expect(getStageEntryModelUrls('stage8').join(' ')).toMatch(/market_dressing\.glb/)
    // 스8 버스 판은 스7 마을 보드에서 돈다(데이터 clearBonusRound.boardStageId).
    const board = STAGE_CONFIGS.stage8.clearBonusRound.boardStageId
    for (const url of getStageEntryAssets(board).models) expect(getStageEntryModelUrls('stage8')).toContain(url)
  })
})
