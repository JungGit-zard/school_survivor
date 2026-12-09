// Stage 8 「JY상점가」 단계 A 데이터 검사 (기획 Planner/stage8_market_street_plan_20261205.md §14 받아들임 A1~A5).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { EXPANSION_BOSSES, EXPANSION_ENEMIES, EXPANSION_STAGES, getExpansionStageConfig, getStageContactDamageMultiplier } from './expansionContent.js'
import { EXPANSION_STAGE8_GREENHOUSE_ARCHIVE } from './expansionStage8GreenhouseArchive.js'
import { ENEMY_TYPE_CODES, ENEMY_TYPE_NAMES, enemyTypeFromCode } from './enemyEntityPool.js'
import { MARKET_ABSOLUTE_HP, MARKET_BOSS_TYPE_CODE, MARKET_ROWS, MARKET_TYPE_CODES, MARKET_TYPE_IDS } from './marketZombieContent.js'
import { getStageBounds, isStageVisible, VISIBLE_STAGE_IDS } from './stageConfig.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { getPlayerStartPosition } from './playerStartPosition.js'
import { getStageVendingPlacement, isWithinStageVendingRange } from './stageVending.js'
import { getE04IntroSec } from './stage2ProjectileRules.js'
import { WAVE_SPECIAL_ROLE, WAVE_STANDARD } from './waveStandard.js'
import { hasWaveStandard } from './waveComposition.js'

const S8 = EXPANSION_STAGES.stage8
// 스테이지 8 실효 HP: 기존 종 = round(기본 × 1.2^7 = 3.5832), 시장 신규 종 = 절대 HP(marketZombieContent.js).
const S8_HP = { E02: 251, E04: 115, E05: 251, E06: 1147, E56: 251, E79: 29, E81: 29,
  E113: 28, E114: 72, E115: 84, E116: 60, E117: 264, E118: 96 }
const LADDER_TARGET = Math.round(3710 * 1.3 ** 7)
const isBossRow = (type) => /^B\d/.test(type)
const normalEvents = () => S8.events.filter((e) => !isBossRow(e.type) && e.type !== 'E119')
const sum = (list, f) => list.reduce((n, e) => n + f(e), 0)
// 역할: 기존 종은 웨이브 표준 역할표, 시장 신규 종은 marketZombieContent 행(두 표가 같은지는 웨이브 표준 stage8 테스트가 본다).
const roleOf = (type) => MARKET_ROWS[type]?.role ?? WAVE_SPECIAL_ROLE[type]

// 기획 §3-5 콜라이더 표(정본). threemini 보드 소품이 이 id로 읽는다.
// 2026-12-05 중앙통로 반폭 1.8u 개편: 노점 x ±3.5 → ±2.6(반크기·z 그대로), 가게 앞 진열대 8개(x ±7.1, 0.6 × 1.6u) 추가.
const OBSTACLE_TABLE = [
  ['exp_s8_stall_wa1', -2.6, -12.6, 0.8, 1.25],
  ['exp_s8_stall_wa2', -2.6, -10.15, 0.75, 1.2],
  ['exp_s8_stall_wa3', -2.6, -5.2, 0.7, 1.2],
  ['exp_s8_stall_ea1', 2.6, -12.95, 0.75, 1.2],
  ['exp_s8_stall_ea2', 2.6, -8.1, 0.8, 1.25],
  ['exp_s8_stall_ea3', 2.6, -5.65, 0.75, 1.2],
  ['exp_s8_clock_tower', 0, 0, 0.9, 0.9],
  ['exp_s8_stall_wb1', -2.6, 5.35, 0.75, 1.2],
  ['exp_s8_stall_wb2', -2.6, 7.8, 0.8, 1.25],
  ['exp_s8_pop_machine', -2.6, 12.15, 0.7, 0.7],
  ['exp_s8_stall_eb1', 2.6, 5.35, 0.75, 1.2],
  ['exp_s8_stall_eb2', 2.6, 10.55, 1.15, 1.6],
  ['exp_s8_stall_eb3', 2.6, 13.35, 0.75, 1.2],
  ['exp_s8_rack_w1', -7.1, -13, 0.3, 0.8],
  ['exp_s8_rack_w2', -7.1, -5.3, 0.3, 0.8],
  ['exp_s8_rack_w3', -7.1, 10.3, 0.3, 0.8],
  ['exp_s8_rack_w4', -7.1, 16.4, 0.3, 0.8],
  ['exp_s8_rack_e1', 7.1, -13, 0.3, 0.8],
  ['exp_s8_rack_e2', 7.1, -8.2, 0.3, 0.8],
  ['exp_s8_rack_e3', 7.1, 10.3, 0.3, 0.8],
  ['exp_s8_rack_e4', 7.1, 16.4, 0.3, 0.8],
]

describe('stage8 JY상점가 — 정체·경계 (A4)', () => {
  it('같은 id·기록 키·order·마일스톤 금액·점수 보너스(초안 값), 내용은 시장', () => {
    expect(S8).toMatchObject({
      id: 'stage8', order: 8, nameKo: 'JY상점가', themeKey: 'market', bossId: 'B12', chiefId: 'E119',
      durationSec: 240, bossSec: 150, portalSec: 210, matildaWarningSec: 205, matildaSec: 210, e04IntroSec: 5,
      mapHalfXUnits: 9.36, mapHalfXBlocks: 2.34, mapHalfZUnits: 18, mapHalfZBlocks: 4.5,
      unlockClearsKey: 'stage7Clears', clearRecordKey: 'stage8Clears', bestRecordKey: 'stage8BestSurvivalSec',
      nextStageId: 'stage9', scoreStageBonus: 420, contactDamageMultiplier: 0.8,
    })
    expect(S8.enemyIds).toEqual(['E113', 'E114', 'E115', 'E116', 'E117', 'E118'])
    expect(S8.existingEnemyHpMultiplier).toBeCloseTo(1.2 ** 7, 9)
    expect(S8.milestones.map((m) => [m.sec, m.gold])).toEqual([[48, 8], [144, 10], [192, 14], [240, 26]])
    expect(S8.overtime).toMatchObject({ startSec: 240, intervalSec: 30, mixedTypes: ['E113', 'E114', 'E115'] })
    expect(getStageContactDamageMultiplier('stage8')).toBe(0.8)
    // E04 발사 게이트 정본 getE04IntroSec(stage2ProjectileRules.js) — 데이터 e04IntroSec과 같은 5초.
    expect(getE04IntroSec('stage8')).toBe(5)
    expect(getStageBounds('stage8')).toEqual({ halfX: 9.36, halfZ: 18 })
    const pb = getPlayerMovementBounds('stage8')
    expect(pb.minX).toBeCloseTo(-7.36, 9)
    expect(pb.maxX).toBeCloseTo(7.36, 9)
    expect(pb.minZ).toBe(-14)
    expect(pb.maxZ).toBeCloseTo(17.2, 9)
  })

  it('시작점 (0, −11), 탈출구 (0, 14.5) 고정, 보스 앵커 (0, 3) 시계탑 남쪽', () => {
    expect(getPlayerStartPosition('stage8')).toEqual([0, 0, -11])
    const config = getExpansionStageConfig('stage8')
    expect(config).toMatchObject({ title: 'JY상점가', bossType: 'B12', mapHalfX: 9.36, mapHalfZ: 18, portalAnchor: { x: 0, z: 14.5, fixed: true } })
    expect(S8.layout.portalMode).toBe('anchor')
    expect(S8.layout.portalAnchorUnits).toEqual([0, 0, 14.5])
    expect(S8.layout.bossAnchorUnits).toEqual([0, 0, 3])
    expect(S8.layout.bossAnchorBlocks).toEqual([0, 0, 0.75])
    // 게임 카메라(남쪽에서 봄)에서 시계탑(0, 0)이 가리는 띠 |x| < 1.2, z −4.5 ~ 0 밖(2026-12-06).
    { const [ax, , az] = S8.layout.bossAnchorUnits; expect(Math.abs(ax) < 1.2 && az >= -4.5 && az <= 0).toBe(false) }
    // 끝에서 3.5u 안쪽(스6·스7 규칙)이고 플레이어 이동 범위 안.
    expect(S8.mapHalfZUnits - S8.layout.portalAnchorUnits[2]).toBe(3.5)
  })

  // 2026-12-09 Terry "스테이지 8 적용하고 배포해": 공개. 로비 카드로 보이고 스7 보스 처치(stage7BossDefeats)로 열린다.
  it('공개: 일반 플레이어 목록에 있다(스7 보스 처치로 열림)', () => {
    expect(VISIBLE_STAGE_IDS).toContain('stage8')
    expect(isStageVisible('stage8')).toBe(true)
  })

  it('자판기는 동쪽 벽 「JY마트」 앞 (8.3, −6.0), 플레이어가 x 7.36에서 닿는다', () => {
    const v = getStageVendingPlacement('stage8')
    expect(v).toMatchObject({ id: 'vending-stage8', wallSide: 'east', position: { x: 8.3, y: 0, z: -6 } })
    expect(isWithinStageVendingRange({ x: 7.36, z: -6 }, v)).toBe(true)
  })
})

describe('stage8 시장 좀비 번호·HP (A1 바탕)', () => {
  it('E113~E119 = typeCode 122~128, B12 = 129, 배열 끝에 붙었다', () => {
    expect(MARKET_TYPE_IDS.map((id) => MARKET_TYPE_CODES[id])).toEqual([122, 123, 124, 125, 126, 127, 128])
    for (const id of MARKET_TYPE_IDS) {
      expect(ENEMY_TYPE_CODES[id]).toBe(MARKET_TYPE_CODES[id])
      expect(enemyTypeFromCode(MARKET_TYPE_CODES[id])).toBe(id)
    }
    expect(MARKET_BOSS_TYPE_CODE).toBe(129)
    expect(ENEMY_TYPE_CODES.B12).toBe(129)
    expect(ENEMY_TYPE_NAMES).toHaveLength(130)
    expect(ENEMY_TYPE_NAMES[121]).toBe('B11')
    expect(EXPANSION_BOSSES.B12).toMatchObject({ typeCode: 129, stageId: 'stage8', hp: 5832, speedUnitsPerSec: 0.5, contactDamage: 22, enrageHpRatio: 0.3 })
    expect(EXPANSION_BOSSES.B12.summon).toMatchObject({ type: 'E113', count: 6 })
  })

  it('절대 HP = 스7 마을 종 × 1.2 반올림, 스테이지 절대 HP 표와 같다', () => {
    expect(MARKET_ABSOLUTE_HP).toEqual({ E113: 28, E114: 72, E115: 84, E116: 60, E117: 264, E118: 96, E119: 360 })
    expect(S8.absoluteHpOverrides).toEqual(MARKET_ABSOLUTE_HP)
    expect(MARKET_ROWS.E113.stats).toMatchObject({ speed: 0.5225, damage: 8, xp: 4 })
    expect(MARKET_ROWS.E119.chief).toBe(true)
  })
})

describe('stage8 웨이브 — 밥줄 E113 70%, HP 사다리 한 칸 (A1~A3)', () => {
  it('A1: 일반 적 298마리(밥줄 213)·HP 16,885(2026-12-06 W5 탱크 E06 → E117 4 — 전 294·212·16,948, 보스전 원거리 조정 전 303·218·16,702, 그 전 초반 몸 수 조정 315·228·17,138), 보스 B12 150초 1행, 치프 E119 72초 1행, 보너스 E08 90·180초', () => {
    const normal = normalEvents()
    expect(sum(normal, (e) => e.count)).toBe(298)
    expect(sum(normal.filter((e) => e.type === 'E113'), (e) => e.count)).toBe(213)
    for (const e of normal) expect(S8_HP[e.type], e.type).toBeGreaterThan(0)
    expect(sum(normal, (e) => e.count * S8_HP[e.type])).toBe(16885)
    expect(S8.events.filter((e) => isBossRow(e.type))).toEqual([{ sec: 150, type: 'B12', count: 1 }])
    expect(S8.events.filter((e) => e.type === 'E119')).toEqual([{ sec: 72, type: 'E119', count: 1 }])
    expect(S8.bonusEvents.map((e) => [e.sec, e.type])).toEqual([[90, 'E08'], [180, 'E08']])
    // 시간 순서대로 적혀 있다.
    expect(S8.events.map((e) => e.sec)).toEqual([...S8.events.map((e) => e.sec)].sort((a, b) => a - b))
  })

  it('A2: 잡몹 총 HP(일반 + 보스 5,832 + 보스 소환 E113 6 × 28, 3~4회)가 사다리 23,280의 ±2% 안', () => {
    expect(LADDER_TARGET).toBe(23280)
    const normal = sum(normalEvents(), (e) => e.count * S8_HP[e.type])
    for (const summons of [3, 4]) {
      const total = normal + EXPANSION_BOSSES.B12.hp + summons * EXPANSION_BOSSES.B12.summon.count * MARKET_ABSOLUTE_HP.E113
      expect(Math.abs(total / LADDER_TARGET - 1), `${summons} summons`).toBeLessThanOrEqual(0.02)
    }
  })

  it('A3: 30초 창마다 밥줄 몫 65~75%, 특수 역할이 창 안에서 전부 다르다, 60~150초 오르막, 보스 창이 오프닝보다 붐빈다', () => {
    const windows = Array.from({ length: 8 }, (_, w) => normalEvents().filter((e) => e.sec >= w * 30 && e.sec < w * 30 + 30))
    for (const [w, evts] of windows.entries()) {
      const share = sum(evts.filter((e) => e.type === 'E113'), (e) => e.count) / sum(evts, (e) => e.count)
      expect(share, `W${w + 1}`).toBeGreaterThanOrEqual(0.65 - 1e-9)
      expect(share, `W${w + 1}`).toBeLessThanOrEqual(0.75 + 1e-9)
      // E04 첫 등장(e04IntroSec 행)은 스7처럼 웨이브 표준 특수에서 뺀다.
      const specials = [...new Set(evts.filter((e) => e.type !== 'E113' && !(e.type === 'E04' && e.sec === S8.e04IntroSec)).map((e) => e.type))]
      const roles = specials.map(roleOf)
      for (const [i, r] of roles.entries()) expect(r, `W${w + 1} ${specials[i]}`).toBeTruthy()
      expect(new Set(roles).size, `W${w + 1} ${specials.join(',')}`).toBe(roles.length)
      expect(specials.length, `W${w + 1}`).toBeGreaterThanOrEqual(2)
    }
    const hp = windows.map((evts) => sum(evts, (e) => e.count * S8_HP[e.type]))
    expect(hp).toEqual([937, 1410, 1923, 2560, 2704, 2106, 3528, 1717])
    expect(hp[2] < hp[3] && hp[3] < hp[4]).toBe(true)
    expect(hp[5]).toBeGreaterThan(hp[0])
  })

  it('스테이지 사건이 없는 최장 구간 20초 이하(0~240초, 기획 §9-5)', () => {
    const sale = S8.flashSale.times
    const pops = S8.popCannon.times
    const debuts = [36, 124, 144]
    const rows = S8.events.filter((e) => e.formation === 'assembly_row' || e.formation === 'sale_crowd' || isBossRow(e.type) || e.type === 'E119').map((e) => e.sec)
    const times = [...new Set([0, ...sale, ...pops, ...debuts, ...rows, ...S8.bonusEvents.map((e) => e.sec), S8.matildaWarningSec, S8.matildaSec, 240])].sort((a, b) => a - b)
    const gaps = times.slice(1).map((t, i) => t - times[i])
    expect(Math.max(...gaps)).toBeLessThanOrEqual(20)
  })

  it('웨이브 표준 stage8 줄(W1~W10, 기획 §9-6): 240초 전 밥줄 전부 E113, 특수 2~3종·역할이 전부 다르고 작성 행의 특수가 그 칸에 있다', () => {
    const waves = WAVE_STANDARD.stage8
    expect(waves).toHaveLength(10)
    expect(waves.every((w) => w.fodder === 'E113')).toBe(true)
    expect(waves.map((w) => w.specials)).toEqual([
      ['E79', 'E114'], ['E116', 'E115', 'E02'], ['E114', 'E81', 'E117'], ['E116', 'E115', 'E05'], ['E118', 'E114', 'E117'],
      ['E56', 'E79', 'E114'], ['E117', 'E05', 'E115'], ['E116', 'E04', 'E118'], ['E05', 'E06', 'E93'], ['E114', 'E02', 'E115'],
    ])
    for (const [i, w] of waves.entries()) {
      expect(w.specials.length, `W${i + 1}`).toBeGreaterThanOrEqual(2)
      expect(w.specials.length, `W${i + 1}`).toBeLessThanOrEqual(3)
      const roles = w.specials.map((id) => WAVE_SPECIAL_ROLE[id])
      expect(roles.every(Boolean), `W${i + 1} ${w.specials}`).toBe(true)
      expect(new Set(roles).size, `W${i + 1}`).toBe(roles.length)
    }
    // 시장 신규 종의 웨이브 역할 = marketZombieContent 행 역할(밥줄 E113·치프 E119는 역할 없음).
    for (const id of ['E114', 'E115', 'E116', 'E117', 'E118']) {
      expect(WAVE_SPECIAL_ROLE[id], id).toBe(MARKET_ROWS[id].role)
      expect(waves.some((w) => w.specials.includes(id)), id).toBe(true)
    }
    expect(WAVE_SPECIAL_ROLE.E113).toBeUndefined()
    expect(WAVE_SPECIAL_ROLE.E119).toBeUndefined()
    expect(hasWaveStandard('stage8')).toBe(true)
    // 작성 행의 특수는 그 웨이브 칸 표에 있다(밥줄 E113, 30초 전 E04 첫 등장 행, 보스·치프 제외).
    for (const e of normalEvents()) {
      if (e.type === 'E113' || (e.type === 'E04' && e.sec === S8.e04IntroSec)) continue
      const w = Math.min(7, Math.floor(e.sec / 30))
      expect(waves[w].specials, `${e.sec}s ${e.type}`).toContain(e.type)
    }
  })

  it('행렬·반짝 세일 손님·마네킹 기습 줄', () => {
    const rows = S8.events.filter((e) => e.formation === 'assembly_row').map((e) => [e.sec, e.side])
    expect(rows).toEqual([[5, 'top'], [64, 'bottom'], [192, 'gate'], [216, 'auto']])
    const sale = S8.events.filter((e) => e.formation === 'sale_crowd')
    expect(sale.map((e) => [e.sec, e.saleTarget, e.count])).toEqual([
      [25, 'redPocha', 6], [55, 'honeyHotteok', 6], [85, 'pharmacy', 6], [115, 'kingBungeoppang', 6],
      [175, 'stationery', 6], [205, 'nearest', 6], [235, 'nearest', 6],
    ])
    expect(sale.every((e) => e.type === 'E113')).toBe(true)
    // 세일 순서표와 세일 손님 줄이 같은 가게를 가리킨다. 2026-12-06 145초 세일(warmHands) 삭제 → 세일 5번, order 6번째 warmHands는 건너뛸 때만 쓰는 자리.
    expect(S8.flashSale.times).toEqual([25, 55, 85, 115, 175])
    expect(S8.flashSale.order).toEqual(['redPocha', 'honeyHotteok', 'pharmacy', 'kingBungeoppang', 'stationery', 'warmHands'])
    expect(sale.slice(0, 5).map((e) => e.saleTarget)).toEqual(S8.flashSale.order.slice(0, 5))
    expect(sale.slice(0, 5).map((e) => e.sec)).toEqual(S8.flashSale.times)
    // 보스(150초) 앞뒤 20초 안에 세일 손님 줄이 없다 — 보스전 첫 10초 노점 격노의 원인이었다(balanceqa B12 측정).
    expect(sale.filter((e) => e.sec >= 130 && e.sec < 170)).toEqual([])
    expect(S8.events.filter((e) => e.formation === 'shop_doors').every((e) => e.type === 'E116')).toBe(true)
  })
})

describe('stage8 맵 — 콜라이더 13개·판매처·통로 (기획 §3-5·§3-6·§5-2)', () => {
  const lay = S8.layout
  const pb = getPlayerMovementBounds('stage8')

  it('콜라이더 21개의 id·사각형이 기획 §3-5 표와 같다', () => {
    expect(lay.obstacles.map((o) => [o.id, o.xUnits, o.zUnits, o.halfXUnits, o.halfZUnits])).toEqual(OBSTACLE_TABLE)
    for (const o of lay.obstacles) {
      for (const k of ['x', 'z', 'halfX', 'halfZ']) expect(o[`${k}Blocks`], `${o.id} ${k}`).toBeCloseTo(o[`${k}Units`] / 4, 9)
      expect(Math.abs(o.xUnits) + o.halfXUnits).toBeLessThanOrEqual(S8.mapHalfXUnits)
      expect(Math.abs(o.zUnits) - o.halfZUnits).toBeLessThanOrEqual(S8.mapHalfZUnits)
    }
    const area = lay.obstacles.reduce((n, o) => {
      const z0 = Math.max(o.zUnits - o.halfZUnits, pb.minZ), z1 = Math.min(o.zUnits + o.halfZUnits, pb.maxZ)
      return n + 2 * o.halfXUnits * Math.max(0, z1 - z0)
    }, 0)
    expect(area).toBeCloseTo(56.975, 6)
  })

  it('통로: 가로·세로로 맞닿은 콜라이더 사이와 콜라이더–이동 한계 사이가 2.4u 이상이거나 0.5u 미만(막힘)이다', () => {
    const gaps = []
    for (const o of lay.obstacles) {
      // 이동 한계까지(콜라이더와 같은 z에 걸친 x 방향 틈)
      gaps.push(['wall-x', o.id, Math.min(o.xUnits - o.halfXUnits - pb.minX, pb.maxX - (o.xUnits + o.halfXUnits))])
    }
    for (let i = 0; i < lay.obstacles.length; i += 1) for (let j = i + 1; j < lay.obstacles.length; j += 1) {
      const a = lay.obstacles[i], b = lay.obstacles[j]
      const gx = Math.abs(a.xUnits - b.xUnits) - a.halfXUnits - b.halfXUnits
      const gz = Math.abs(a.zUnits - b.zUnits) - a.halfZUnits - b.halfZUnits
      if (gz < 0 && gx > 0) gaps.push(['x', `${a.id}|${b.id}`, gx])
      if (gx < 0 && gz > 0) gaps.push(['z', `${a.id}|${b.id}`, gz])
    }
    for (const [axis, id, g] of gaps) {
      expect(g >= 2.4 - 1e-9 || g < 0.5, `${axis} ${id} ${g.toFixed(3)}`).toBe(true)
    }
    // 기획 §3-6의 가장 좁은 값.
    const ea2 = lay.obstacles.find((o) => o.id === 'exp_s8_stall_ea2'), ea1 = lay.obstacles.find((o) => o.id === 'exp_s8_stall_ea1')
    expect(+((ea2.zUnits - ea2.halfZUnits) - (ea1.zUnits + ea1.halfZUnits)).toFixed(6)).toBe(2.4)
    // 가장 좁은 중앙통로 = 천막 eb2 앞(x 1.45)과 서쪽 줄 앞(x −1.8) 사이 3.25u, 가장 좁은 보도 = eb2 뒤(3.75)와 진열대 e3 앞(6.8) 사이 3.05u.
    const eb2 = lay.obstacles.find((o) => o.id === 'exp_s8_stall_eb2'), e3 = lay.obstacles.find((o) => o.id === 'exp_s8_rack_e3')
    expect(+((e3.xUnits - e3.halfXUnits) - (eb2.xUnits + eb2.halfXUnits)).toFixed(6)).toBe(3.05)
    expect(+((eb2.xUnits - eb2.halfXUnits) - (-1.8)).toFixed(6)).toBe(3.25)
    expect(lay.marketShopFaceUnits).toBe(8.76)
    expect(lay.marketEdgeInset).toBe(1.31)
  })

  it('시작점·탈출구·보스 앵커·자판기·마네킹 앵커는 콜라이더 밖', () => {
    const inside = ([x, z], pad = 0) => lay.obstacles.some((o) => Math.abs(x - o.xUnits) < o.halfXUnits + pad && Math.abs(z - o.zUnits) < o.halfZUnits + pad)
    expect(inside([0, -11], 0.5)).toBe(false)
    expect(inside([0, 14.5], 0.5)).toBe(false)
    expect(inside([S8.layout.bossAnchorUnits[0], S8.layout.bossAnchorUnits[2]], 0.5)).toBe(false)
    for (const a of lay.ambushAnchorsUnits) {
      expect(inside(a, 0.3), String(a)).toBe(false)
      expect(a[0] >= pb.minX && a[0] <= pb.maxX).toBe(true)
    }
    expect(lay.ambushAnchorsBlocks).toEqual(lay.ambushAnchorsUnits.map(([x, z]) => [x / 4, z / 4]))
  })

  it('주인 있는 판매 노점 4개(wa3·ea1·wb1·eb1 — HP는 layout에 없고 bungeoppangStall MARKET_STALL_RULES 46 하나)와 가게 2곳 — 카운터는 걸을 수 있는 땅에서 닿고, 주인 자리는 노점 뒤 보도', () => {
    expect(lay.marketStalls.map((s) => [s.shopId, s.obstacleId])).toEqual([
      ['kingBungeoppang', 'exp_s8_stall_wa3'], ['redPocha', 'exp_s8_stall_ea1'], ['warmHands', 'exp_s8_stall_wb1'], ['honeyHotteok', 'exp_s8_stall_eb1'],
    ])
    expect(lay.marketShops.map((s) => s.shopId)).toEqual(['pharmacy', 'stationery'])
    const shopIds = [...lay.marketStalls, ...lay.marketShops].map((s) => s.shopId)
    expect([...S8.flashSale.order].sort()).toEqual([...shopIds].sort())
    for (const s of lay.marketStalls) {
      const o = lay.obstacles.find((x) => x.id === s.obstacleId)
      expect(s).toMatchObject({ hasVendor: true })
      expect(s).not.toHaveProperty('maxHp')
      // 카운터 = 노점 중앙통로 쪽 면(로사리가 카운터 지점에 설 수 있다).
      expect(Math.abs(Math.abs(s.counterUnits[0] - o.xUnits) - o.halfXUnits)).toBeLessThanOrEqual(0.05 + 1e-9)
      expect(Math.abs(s.counterUnits[0])).toBeLessThan(Math.abs(o.xUnits))
      // 주인 = 노점 뒤(보도 쪽), 노점 밖, 이동 한계 안.
      expect(Math.abs(s.vendorUnits[0])).toBeGreaterThan(Math.abs(o.xUnits) + o.halfXUnits)
      expect(Math.abs(s.vendorUnits[0])).toBeLessThanOrEqual(pb.maxX)
      for (const d of s.saleCrowdDoorsUnits) expect(Math.abs(d[1] - s.counterUnits[1])).toBeCloseTo(2.5, 9)
      expect(s.counterBlocks).toEqual(s.counterUnits.map((v) => v / 4))
    }
    for (const s of lay.marketShops) expect(Math.abs(s.counterUnits[0])).toBeCloseTo(pb.maxX, 9)
    // 장식 노점은 주인이 없다(부서지지 않음).
    const vendorObstacles = new Set(lay.marketStalls.map((s) => s.obstacleId))
    expect(lay.obstacles.filter((o) => vendorObstacles.has(o.id)).map((o) => o.id)).toHaveLength(4)
  })
})

describe('옛 Stage 8 「월광 유리온실」 초안 보관 (A5, 삭제 금지)', () => {
  it('보관본이 옛 stage8 블록·E25~E27·B07을 담고, 그 행들은 DATA에도 그대로 남아 있다', () => {
    const a = EXPANSION_STAGE8_GREENHOUSE_ARCHIVE
    expect(a.stage).toMatchObject({ id: 'stage8', nameKo: '월광 유리온실', themeKey: 'greenhouse', bossId: 'B07', enemyIds: ['E25', 'E26', 'E27'], mapHalfXUnits: 7.5, mapHalfZUnits: 19.2 })
    expect(a.stage.events).toHaveLength(23)
    expect(a.stage.layout.obstacles.map((o) => o.id)).toEqual(['exp_s8_prop_1', 'exp_s8_prop_2', 'exp_s8_prop_3', 'exp_s8_prop_4'])
    expect(a.enemies.map((e) => e.id)).toEqual(['E25', 'E26', 'E27'])
    for (const e of a.enemies) expect(e).toEqual(EXPANSION_ENEMIES[e.id])
    expect(a.boss).toEqual(EXPANSION_BOSSES.B07)
    expect(a.stageLighting).toHaveLength(3)
    expect(a.stageVisual).toMatchObject({ theme: 'greenhouse', label: '월광 유리온실' })
    // 새 스테이지 8 시간표에는 더 이상 나오지 않는다.
    expect(S8.events.some((e) => ['E25', 'E26', 'E27', 'B07'].includes(e.type))).toBe(false)
  })

  it('보관 파일은 아무도 import하지 않는다(이 테스트 제외)', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const hits = []
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) { if (name !== 'node_modules') walk(p); continue }
        if (!/\.(js|jsx|ts|tsx)$/.test(name) || /\.test\./.test(name) || name === 'expansionStage8GreenhouseArchive.js') continue
        if (/(from\s*|import\s*\(\s*|require\s*\(\s*)['"][^'"]*expansionStage8GreenhouseArchive/.test(readFileSync(p, 'utf8'))) hits.push(p)
      }
    }
    walk(root)
    expect(hits).toEqual([])
  })
})
