import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CHRISTMAS_STAGE_DECOR,
  christmasStageDecorPieces,
  gameplaySnowCount,
  GAMEPLAY_SNOW_COUNT_PHONE,
  getChristmasDecorPortalObstacles,
  getChristmasStageDecor,
  isChristmasNightTitle,
  isChristmasSeason,
} from './christmasSeason.js'
import { SANTA_EVENT_STAGE_IDS, santaEventEndExclusive } from './santaEvent.js'
import { getStageBounds, getStageConfig } from './stageConfig.js'
import { getPlayerStartPosition } from './playerStartPosition.js'
import { getPortalBlockers } from './portalPlacement.js'
import { getStageObjectPlacements } from '../components/StageObjects/stageObjectPlacements.js'
import { PRESSURE_CAULDRON_DAMAGE_RADIUS } from './stage4PressureCauldronHazard.js'
import { STAGE5_CALL_LANES } from './stage5CallLane.js'
import { TITLE_SNOW_COUNT_PHONE } from '../components/TitleSnow.jsx'
import { getVillagePassableFootprints } from '../components/expansion/villageProps.js'

const IN_SEASON = new Date(2026, 11, 25, 23, 59, 59, 999)
const AFTER = new Date(2026, 11, 26, 0, 0, 0, 0)

describe('Christmas season gate (same end as the Santa event: local 2026-12-26 00:00, exclusive)', () => {
  afterEach(() => vi.useRealTimers())

  it('is on through the whole of Dec 25 local and off from Dec 26 00:00 local', () => {
    for (const fn of [isChristmasSeason, isChristmasNightTitle]) {
      expect(fn(new Date(2026, 10, 29, 12, 0))).toBe(true)
      expect(fn(new Date(2026, 11, 25, 0, 0))).toBe(true)
      expect(fn(IN_SEASON)).toBe(true)
      expect(fn(AFTER)).toBe(false)
      expect(fn(new Date(2026, 11, 26, 0, 0, 0, 1))).toBe(false)
      expect(fn(new Date(2027, 11, 25))).toBe(false)
      expect(fn(new Date(Number.NaN))).toBe(false)
      expect(fn('2026-12-01')).toBe(false)
    }
  })

  it('reuses the Santa event boundary instead of a new date constant', () => {
    const end = santaEventEndExclusive().getTime()
    expect(isChristmasSeason(new Date(end - 1))).toBe(true)
    expect(isChristmasSeason(new Date(end))).toBe(false)
  })

  it('defaults to the current clock', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(IN_SEASON)
    expect(isChristmasNightTitle()).toBe(true)
    expect(getChristmasStageDecor('stage1')).toHaveLength(1)
    vi.setSystemTime(AFTER)
    expect(isChristmasNightTitle()).toBe(false)
    expect(getChristmasStageDecor('stage1')).toHaveLength(0)
    expect(getChristmasDecorPortalObstacles('stage1')).toHaveLength(0)
  })
})

describe('stage decor list', () => {
  it('gives every public stage 1-6 exactly one set in season and nothing afterwards', () => {
    for (const stageId of SANTA_EVENT_STAGE_IDS) {
      expect(getChristmasStageDecor(stageId, IN_SEASON)).toEqual([CHRISTMAS_STAGE_DECOR[stageId]])
      expect(getChristmasStageDecor(stageId, AFTER)).toEqual([])
      expect(getChristmasDecorPortalObstacles(stageId, IN_SEASON)).toHaveLength(2)
      expect(getChristmasDecorPortalObstacles(stageId, AFTER)).toEqual([])
    }
  })

  // 2026-12-05: Stage 7 gets the tree + snowman (it already had the falling snow) but stays outside the Santa
  // zombie event (spawns unchanged). Drafts, the racer and unknown boards stay bare.
  it('decorates stage 7 in season without making it a Santa spawn stage', () => {
    expect(getChristmasStageDecor('stage7', IN_SEASON)).toEqual([CHRISTMAS_STAGE_DECOR.stage7])
    expect(getChristmasStageDecor('stage7', AFTER)).toEqual([])
    expect(SANTA_EVENT_STAGE_IDS).not.toContain('stage7')
  })

  it('never decorates draft stages, the racer or unknown boards', () => {
    for (const stageId of ['stage8', 'stage10', 'racer', 'tutorial', undefined]) {
      expect(getChristmasStageDecor(stageId, IN_SEASON)).toEqual([])
    }
  })

  // 2026-12-11: 타이틀 눈만 절반(80 → 40). 게임 화면 눈 개수는 그대로 18/26이고 여전히 타이틀보다 적다.
  it('keeps gameplay snow below the title snow count and unchanged by the title halving', () => {
    expect(gameplaySnowCount({ width: 390, height: 844 })).toBe(GAMEPLAY_SNOW_COUNT_PHONE)
    expect(GAMEPLAY_SNOW_COUNT_PHONE).toBe(18)
    expect(gameplaySnowCount({ width: 1280, height: 800 })).toBe(26)
    expect(GAMEPLAY_SNOW_COUNT_PHONE).toBeLessThan(TITLE_SNOW_COUNT_PHONE / 2)
  })
})

// 장식은 콜라이더가 없지만, 보이는 자리가 시작점·프롭·학생·출구·위험 지대에 겹치면 안 된다.
describe('stage decor placement safety', () => {
  const PROP_ORIGIN_CLEARANCE = 0.8
  const PLAYER_START_CLEARANCE = 2.4
  const EXIT_RING_RADIUS = 1.5
  // 폰(390x844) 시작 화면에 보이는 범위(시작점 기준 가로 ±3.1u, 세로 ±5u)에 트리가 들어온다(stage5 제외 — 아래 주석).
  const VIEW_HALF_X = 3.1

  for (const stageId of [...SANTA_EVENT_STAGE_IDS, 'stage7']) {
    it(`${stageId}: tree and snowman sit on open floor near the start`, () => {
      const { halfX, halfZ } = getStageBounds(stageId)
      const [sx, , sz] = getPlayerStartPosition(stageId)
      const blockers = getPortalBlockers(stageId)
      const props = getStageObjectPlacements(stageId)
      const anchor = getStageConfig(stageId).portalAnchor
      for (const piece of christmasStageDecorPieces(stageId)) {
        const { x, z, radius: r } = piece
        expect(Math.abs(x), `${piece.id} inside map x`).toBeLessThan(halfX - r)
        expect(Math.abs(z), `${piece.id} inside map z`).toBeLessThan(halfZ - r)
        for (const b of blockers) {
          const overlaps = x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r
          expect(overlaps, `${piece.id} overlaps a prop collider`).toBe(false)
        }
        for (const p of props) {
          expect(Math.hypot(x - p.position[0], z - p.position[2]), `${piece.id} on prop ${p.id}`).toBeGreaterThan(PROP_ORIGIN_CLEARANCE + r)
        }
        expect(Math.hypot(x - sx, z - sz), `${piece.id} near the player start`).toBeGreaterThan(PLAYER_START_CLEARANCE)
        if (anchor) expect(Math.hypot(x - anchor.x, z - anchor.z), `${piece.id} near the fixed exit`).toBeGreaterThan(EXIT_RING_RADIUS + 1 + r)
        if (stageId === 'stage4') {
          expect(Math.hypot(x, z), `${piece.id} inside the cauldron blast`).toBeGreaterThan(PRESSURE_CAULDRON_DAMAGE_RADIUS + r)
        }
        if (stageId === 'stage7') {
          // Village decor without a collider (sandwich boards, jungle gym) — keep the tree/snowman off it too.
          for (const list of Object.values(getVillagePassableFootprints())) for (const f of list) {
            const overlaps = x > f.x - f.hx - r && x < f.x + f.hx + r && z > f.z - f.hz - r && z < f.z + f.hz + r
            expect(overlaps, `${piece.id} on village decor`).toBe(false)
          }
        }
        if (stageId === 'stage5') {
          for (const lane of STAGE5_CALL_LANES) {
            const inLane = x + r > lane.minX && x - r < lane.maxX
            expect(inLane, `${piece.id} inside call lane ${lane.id}`).toBe(false)
          }
        }
      }
      // stage5는 통로(호출 레인)를 비우려고 서쪽 책상 열 사이에 둔다 — 시작 화면 가장자리라 가로 범위 검사는 건너뛴다.
      if (stageId !== 'stage5') {
        const [tree] = christmasStageDecorPieces(stageId)
        expect(Math.abs(tree.x - sx)).toBeLessThan(VIEW_HALF_X)
        expect(Math.abs(tree.z - sz)).toBeLessThan(5)
      }
    })
  }
})
