// Stage 7 「학교 앞 마을」 데이터 계약(2026-11-29, 기획 정본 Planner/stage7_village_plan_20261129.md).
import { describe, expect, it } from 'vitest'
import { EXPANSION_BOSSES, EXPANSION_ENEMIES, EXPANSION_STAGES, getExpansionStageConfig, getStageContactDamageMultiplier } from './expansionContent.js'
import { EXPANSION_STAGE7_LAB_ARCHIVE } from './expansionStage7LabArchive.js'
import { getBurstEventsForStage } from './burstEvents.js'
import { getNextStageId, getStageBounds, isStageVisible, PART1_FINAL_STAGE_ID, VISIBLE_STAGE_IDS } from './stageConfig.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { getStageVendingPlacement } from './stageVending.js'
import { getE04IntroSec } from './stage2ProjectileRules.js'
import { WAVE_SPECIAL_ROLE, WAVE_STANDARD } from './waveStandard.js'
import { SANTA_EVENT_STAGE_IDS } from './santaEvent.js'
import { isSlteraStage } from './slteraEvent.js'

const S7 = EXPANSION_STAGES.stage7
// 스테이지 7 실효 HP: 기존 종 = round(기본 × 1.2^6 = 2.986), RDZ = 절대 23(absoluteHpOverrides, 2026-12-01 36 → 23), 마을 신규 종 = 절대 HP(villageZombieContent.js).
const S7_HP = { RDZ: 23, E02: 209, E04: 96, E05: 209, E06: 956, E07: 48, E72: 48, E79: 24, E81: 24, E85: 24, E93: 30, E56: 209,
  E107: 60, E108: 70, E109: 50, E110: 220, E111: 80 }
const isBossRow = (type) => /^B\d/.test(type)
const normalEvents = () => S7.events.filter((e) => !isBossRow(e.type) && e.type !== 'E112')

describe('stage7 학교 앞 마을 — 정체·경계·시간표', () => {
  it('같은 id·기록 키·order·마일스톤·점수 보너스(초안 값), 내용은 마을', () => {
    expect(S7).toMatchObject({
      id: 'stage7', order: 7, nameKo: '학교 앞 마을', themeKey: 'village', bossId: 'B11', chiefId: 'E112',
      durationSec: 240, bossSec: 150, portalSec: 210, matildaWarningSec: 205, matildaSec: 210, e04IntroSec: 6,
      mapHalfXUnits: 9.36, mapHalfXBlocks: 2.34, mapHalfZUnits: 16, mapHalfZBlocks: 4,
      clearRecordKey: 'stage7Clears', bestRecordKey: 'stage7BestSurvivalSec', scoreStageBonus: 360, contactDamageMultiplier: 0.8,
    })
    expect(S7.existingEnemyHpMultiplier).toBeCloseTo(1.2 ** 6, 9)
    expect(S7.absoluteHpOverrides).toEqual({ RDZ: 23 })
    expect(S7.milestones.map((m) => [m.sec, m.gold])).toEqual([[48, 7], [144, 9], [192, 13], [240, 24]])
    expect(S7.overtime).toMatchObject({ startSec: 240, intervalSec: 30 })
    expect(getStageContactDamageMultiplier('stage7')).toBe(0.8)
    expect(getE04IntroSec('stage7')).toBe(6)
    const config = getExpansionStageConfig('stage7')
    expect(config).toMatchObject({ title: '학교 앞 마을', bossType: 'B11', mapHalfX: 9.36, mapHalfZ: 16, portalAnchor: { x: 0, z: 12.5, fixed: true } })
    expect(getStageBounds('stage7')).toEqual({ halfX: 9.36, halfZ: 16 })
  })

  // 2026-12-01 Terry 공개(S6 보스 처치로 열림). 2026-12-23부터 스테이지 6 결과창 "다음 스테이지 계속"으로도 이어진다.
  it('공개: 일반 플레이어 목록에 있고, 스테이지 6 "다음 스테이지 계속"이 여기로 이어진다', () => {
    expect(VISIBLE_STAGE_IDS).toContain('stage7')
    expect(isStageVisible('stage7')).toBe(true)
    expect(PART1_FINAL_STAGE_ID).toBe('stage6')
    expect(getNextStageId('stage6')).toBe('stage7')
  })

  it('산타 좀비·슬테라 질주는 스테이지 7에 없다(시즌 이벤트는 1~6 전용)', () => {
    expect(SANTA_EVENT_STAGE_IDS).not.toContain('stage7')
    expect(isSlteraStage('stage7')).toBe(false)
    expect(S7.events.some((e) => /^XS/.test(e.type))).toBe(false)
  })
})

describe('stage7 웨이브 — 밥줄 RDZ 70%, HP 사다리 한 칸', () => {
  // 2026-12-12 난이도 재조정(WP6, final-spec perStage.stage7 — 첫 60초 완화): 24초 RDZ 4 → 3, 26초 E107 2 → 1, 44초 RDZ 8 → 7,
  //   48초 E107 2 → 1, 52초 RDZ 8 → 6, 56초 E81 2 → 1. 0~60초 1,843 → 1,607(−12.8%), 행은 지우지 않았다(사건 간격 ≤ 15초 그대로).
  //   일반 적 266 → 259마리, RDZ 194 → 190, HP 12,716 → 12,480. 창별 RDZ 몫 W1 18/24 = 0.750, W2 21/28 = 0.750(65~75% 상한 끝).
  it('일반 적 259마리(RDZ 190)·HP 12,480, 보스 B11 150초 1행, 치프 E112 72초 1행, 런타임 버스트 = 작성 행 + 보너스 E08 2', () => {
    const normal = normalEvents()
    expect(normal.reduce((n, e) => n + e.count, 0)).toBe(259)
    expect(normal.filter((e) => e.type === 'RDZ').reduce((n, e) => n + e.count, 0)).toBe(190)
    expect(normal.reduce((n, e) => n + e.count * S7_HP[e.type], 0)).toBe(12480)
    expect(S7.events.filter((e) => isBossRow(e.type))).toEqual([{ sec: 150, type: 'B11', count: 1 }])
    expect(S7.events.filter((e) => e.type === 'E112')).toEqual([{ sec: 72, type: 'E112', count: 1 }])
    expect(getBurstEventsForStage('stage7')).toHaveLength(S7.events.length)
    expect(S7.bonusEvents.map((e) => [e.sec, e.type])).toEqual([[90, 'E08'], [180, 'E08']])
  })

  // 2026-12-12 사다리 재기준(final-spec G6, Terry 승인 fix 1): 옛 '3,710 × 1.3^6 = 17,907(보스 B11 4,860 + 소환 포함) ±2%'는
  //   두 규칙으로 갈렸다 — (a) 일반 적 스폰 HP(보스·보스 소환·치프 제외)를 스테이지 값 ±2%로 못박는다(S4 < S5 < S6 < S7 < S8 증가는
  //   burstEvents.test.js), (b) 보스 HP는 S1~S8 엄격 증가 사다리(stage5ViceBoss.test.js) — B11 4,860 → 2,300.
  //   S6 → S7 원시 합 ×1.61, 판 면적(S6 476u² → S7 599u²)당 ×1.28.
  it('일반 적 스폰 HP 12,480 ±2%, 보스 B11 2,300은 S6 B05 < B11 < S8 B12', () => {
    const normal = normalEvents().reduce((n, e) => n + e.count * S7_HP[e.type], 0)
    expect(Math.abs(normal / 12480 - 1)).toBeLessThanOrEqual(0.02)
    expect(EXPANSION_BOSSES.B11.hp).toBe(2300)
    expect(EXPANSION_BOSSES.B05.hp < EXPANSION_BOSSES.B11.hp && EXPANSION_BOSSES.B11.hp < EXPANSION_BOSSES.B12.hp).toBe(true)
  })

  it('30초 창마다 밥줄 RDZ 몫 65~75%(마릿수 기준), 60~150초 오르막, 보스 창이 오프닝보다 붐빈다', () => {
    const windows = Array.from({ length: 8 }, (_, w) => normalEvents().filter((e) => e.sec >= w * 30 && e.sec < w * 30 + 30))
    const shares = windows.map((evts) => evts.filter((e) => e.type === 'RDZ').reduce((n, e) => n + e.count, 0) / evts.reduce((n, e) => n + e.count, 0))
    for (const [w, share] of shares.entries()) expect(share, `W${w + 1}`).toBeGreaterThanOrEqual(0.65 - 1e-9)
    for (const [w, share] of shares.entries()) expect(share, `W${w + 1}`).toBeLessThanOrEqual(0.75 + 1e-9)
    const hp = windows.map((evts) => evts.reduce((n, e) => n + e.count * S7_HP[e.type], 0))
    // 2026-12-12 첫 60초 완화(WP6): [869, 974, ...] → [786, 821, ...], W3~W8 그대로.
    expect(hp).toEqual([786, 821, 1629, 1749, 2071, 1503, 2588, 1333])
    expect(hp[2] < hp[3] && hp[3] < hp[4]).toBe(true)
    expect(hp[5]).toBeGreaterThan(Math.max(hp[0], hp[1]))
  })

  it('스테이지 사건(작성 행·버스)이 없는 최장 구간 15초 이하(0~240초)', () => {
    const bus = S7.busHazard
    const times = [...new Set([0, ...S7.events.map((e) => e.sec), ...Array.from({ length: 8 }, (_, k) => bus.firstSec + bus.intervalSec * k), 240])].sort((a, b) => a - b)
    const gaps = times.slice(1).map((t, i) => t - times[i])
    expect(Math.max(...gaps)).toBeLessThanOrEqual(15)
  })

  it('웨이브 표준 stage7: W1~W10 밥줄(240초 전 전부 RDZ), 특수 2~3종·웨이브 안 역할이 전부 다르다', () => {
    const waves = WAVE_STANDARD.stage7
    expect(waves).toHaveLength(10)
    expect(waves.slice(0, 8).every((w) => w.fodder === 'RDZ')).toBe(true)
    for (const [i, w] of waves.entries()) {
      expect(w.specials.length, `W${i + 1}`).toBeGreaterThanOrEqual(2)
      expect(w.specials.length, `W${i + 1}`).toBeLessThanOrEqual(3)
      const roles = w.specials.map((id) => WAVE_SPECIAL_ROLE[id])
      expect(roles.every(Boolean), `W${i + 1} ${w.specials}`).toBe(true)
      expect(new Set(roles).size, `W${i + 1}`).toBe(roles.length)
    }
    // 신규 마을 종 5종이 다 한 번 이상 특수로 나온다(치프 E112는 웨이브 구성 밖).
    for (const id of ['E107', 'E108', 'E109', 'E110', 'E111']) expect(waves.some((w) => w.specials.includes(id)), id).toBe(true)
    // 작성 행의 특수는 그 웨이브 표에 있다(기본 종 E02·E04·E05·E06과 E08 보너스·보스·치프 제외).
    for (const e of normalEvents()) {
      if (e.type === 'RDZ' || ['E02', 'E04', 'E05', 'E06'].includes(e.type)) continue
      const w = Math.min(7, Math.floor(e.sec / 30))
      expect(waves[w].specials, `${e.sec}s ${e.type}`).toContain(e.type)
    }
  })

  it('하굣길 행렬(assembly_row)과 가게 문 앞 기습(shop_doors)', () => {
    expect(S7.events.filter((e) => e.formation === 'assembly_row').map((e) => [e.sec, e.side, e.count]))
      .toEqual([[5, 'top', 12], [64, 'top', 12], [64, 'bottom', 12], [192, 'gate', 10], [216, 'auto', 16]])
    expect(S7.events.filter((e) => e.formation === 'shop_doors').map((e) => [e.sec, e.type, e.count])).toEqual([[36, 'E109', 1], [96, 'E109', 2], [220, 'E109', 2]])
  })
})

describe('stage7 맵 좌표 — 전부 경기장 안, 도로 위 장애물 없음', () => {
  const B = getStageBounds('stage7')
  const move = getPlayerMovementBounds('stage7')
  const L = S7.layout
  const inArena = ([x, z]) => Math.abs(x) <= B.halfX && Math.abs(z) <= B.halfZ
  const inObstacle = ([x, z], pad = 0) => L.obstacles.some((o) => Math.abs(x - o.xUnits) < o.halfXUnits + pad && Math.abs(z - o.zUnits) < o.halfZUnits + pad)

  it('구역(위→아래) 학교 담장·도로 A·상가 골목·도로 B·마을 안쪽이 맵 세로를 빈틈없이 덮고, 버스 길과 같다', () => {
    const z = L.zonesUnits
    expect([z.schoolWall, z.roadA, z.alley, z.roadB, z.village]).toEqual([[-16, -13], [-13, -9], [-9, 3], [3, 7], [7, 16]])
    const { A, B: laneB } = S7.busHazard.lanes
    expect([A.zUnits - A.roadHalfWidthUnits, A.zUnits + A.roadHalfWidthUnits]).toEqual(z.roadA)
    expect([laneB.zUnits - laneB.roadHalfWidthUnits, laneB.zUnits + laneB.roadHalfWidthUnits]).toEqual(z.roadB)
  })

  it('장애물 7개는 경기장 안, 서로 2u 이상 떨어지고, 시작점·탈출구·보스 앵커와 겹치지 않는다', () => {
    expect(L.obstacles).toHaveLength(7)
    for (const o of L.obstacles) {
      expect(Math.abs(o.xUnits) + o.halfXUnits, o.id).toBeLessThanOrEqual(B.halfX)
      expect(Math.abs(o.zUnits) + o.halfZUnits, o.id).toBeLessThanOrEqual(B.halfZ)
      expect(o.xBlocks * 4, o.id).toBeCloseTo(o.xUnits, 9)
      expect(o.zBlocks * 4, o.id).toBeCloseTo(o.zUnits, 9)
    }
    for (let i = 0; i < L.obstacles.length; i += 1) {
      for (let j = i + 1; j < L.obstacles.length; j += 1) {
        const a = L.obstacles[i], b = L.obstacles[j]
        const gap = Math.max(Math.abs(a.xUnits - b.xUnits) - a.halfXUnits - b.halfXUnits, Math.abs(a.zUnits - b.zUnits) - a.halfZUnits - b.halfZUnits)
        expect(gap, `${a.id}–${b.id}`).toBeGreaterThanOrEqual(0.5)
      }
    }
    for (const p of [[0, 0], [L.portalAnchorUnits[0], L.portalAnchorUnits[2]], [L.bossAnchorUnits[0], L.bossAnchorUnits[2]]]) expect(inObstacle(p, 0.5)).toBe(false)
  })

  it('탈출구(니쿠오 바이크 (0, 12.5))는 도로 B 아래, 플레이어 이동 범위 안, 끝에서 3.5u 안쪽', () => {
    expect(L.portalMode).toBe('anchor')
    expect(L.portalAnchorUnits).toEqual([0, 0, 12.5])
    expect(L.portalAnchorUnits[2]).toBeGreaterThan(L.zonesUnits.roadB[1])
    expect(B.halfZ - L.portalAnchorUnits[2]).toBe(3.5)
    expect(L.portalAnchorUnits[2]).toBeLessThanOrEqual(move.maxZ)
    expect(L.bossAnchorUnits).toEqual([0, 0, 9])
  })

  it('자판기(편의점 앞)·기습 앵커·랜드마크', () => {
    const vend = getStageVendingPlacement('stage7').position
    expect(vend).toMatchObject({ x: 8.55, z: 10 })
    expect(Math.hypot(vend.x - move.maxX, 0)).toBeLessThanOrEqual(2.25)
    for (const [x, z] of L.ambushAnchorsUnits) {
      expect(inArena([x, z])).toBe(true)
      expect(inObstacle([x, z], 0.3)).toBe(false)
      expect(Math.hypot(x - vend.x, z - vend.z)).toBeGreaterThan(3)
      for (const lane of Object.values(S7.busHazard.lanes)) expect(Math.abs(z - lane.zUnits)).toBeGreaterThan(lane.roadHalfWidthUnits)
    }
    // 구역마다 랜드마크 하나 이상(Terry 2026-11-29).
    expect(Object.keys(L.landmarksUnits)).toEqual(expect.arrayContaining(['schoolGate', 'schoolZoneCrosswalk', 'trafficLightWest', 'stationeryShop', 'snackBar', 'villageCrosswalk', 'playground', 'convenienceStore', 'busStopShelter', 'exitBike']))
    expect(L.landmarksUnits.exitBike).toEqual([L.portalAnchorUnits[0], L.portalAnchorUnits[2]])
  })
})

describe('옛 Stage 7 「프리즘 과학실」 초안 보관(삭제 금지)', () => {
  it('보관본이 옛 stage7 블록·E22~E24·B06을 그대로 담고, 그 행들은 DATA에도 남아 있다', () => {
    const a = EXPANSION_STAGE7_LAB_ARCHIVE
    expect(a.stage).toMatchObject({ id: 'stage7', nameKo: '프리즘 과학실', themeKey: 'laboratory', bossId: 'B06', enemyIds: ['E22', 'E23', 'E24'], mapHalfXUnits: 7.5, mapHalfZUnits: 19.2 })
    expect(a.stage.events).toHaveLength(23)
    expect(a.enemies.map((e) => e.id)).toEqual(['E22', 'E23', 'E24'])
    expect(a.boss).toMatchObject({ id: 'B06', nameKo: '융합과학교사', hp: 2000 })
    expect(a.stageLighting).toHaveLength(3)
    for (const id of ['E22', 'E23', 'E24']) expect(EXPANSION_ENEMIES[id]).toBeTruthy()
    expect(EXPANSION_BOSSES.B06).toBeTruthy()
    // 스테이지 7 시간표에는 더 이상 나오지 않는다.
    expect(S7.events.some((e) => ['E22', 'E23', 'E24', 'B06'].includes(e.type))).toBe(false)
  })
})
