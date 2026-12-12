// Stage 8 「JY상점가」 단계 A 데이터 검사 (기획 Planner/stage8_market_street_plan_20261205.md §14 받아들임 A1~A5).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { EXPANSION_BOSSES, EXPANSION_ENEMIES, EXPANSION_STAGES, expansionObstacleRotationY, getExpansionStageConfig, getExpansionStats, getStageContactDamageMultiplier } from './expansionContent.js'
import { EXPANSION_STAGE8_GREENHOUSE_ARCHIVE } from './expansionStage8GreenhouseArchive.js'
import { ENEMY_TYPE_CODES, ENEMY_TYPE_NAMES, enemyTypeFromCode } from './enemyEntityPool.js'
import { MARKET_ABSOLUTE_HP, MARKET_BOSS_TYPE_CODE, MARKET_ROWS, MARKET_TYPE_CODES, MARKET_TYPE_IDS } from './marketZombieContent.js'
import { getStageBounds, isStageVisible, VISIBLE_STAGE_IDS } from './stageConfig.js'
import { SALE_CROWD_SLOT_SPACING, expansionSaleCrowdPositions, getSaleCrowdGoal } from './expansionSpawns.js'
import { getStageObjectSightObstacles } from '../components/StageObjects/stageObjectColliders.js'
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
const isBossRow = (type) => /^B\d/.test(type)
const normalEvents = () => S8.events.filter((e) => !isBossRow(e.type) && e.type !== 'E119')
const sum = (list, f) => list.reduce((n, e) => n + f(e), 0)
// 역할: 기존 종은 웨이브 표준 역할표, 시장 신규 종은 marketZombieContent 행(두 표가 같은지는 웨이브 표준 stage8 테스트가 본다).
const roleOf = (type) => MARKET_ROWS[type]?.role ?? WAVE_SPECIAL_ROLE[type]

// 콜라이더 표(정본) — 2026-12-09 배치 A2 「각을 섞은 배치」(Planner/stage8_market_layout_replan_20261206.md §4-1·§4-3). threemini 보드 소품이 이 id로 읽는다.
// [id, x, z, halfX, halfZ, yawDeg]. yawDeg가 있으면 halfX/halfZ는 노점 자신의 크기(가로 반·깊이 반)이고 콜라이더는 회전 상자다.
// 시계탑·진열대는 yawDeg 없음(회전 0). 노점 크기 = 모델 실측(리어카 2.5 × 1.6, 키트 2.4 × 1.5, 왕붕어빵 2.4 × 1.4, 천막 3.2 × 2.3, 뻥튀기 1.4 × 1.4).
const OBSTACLE_TABLE = [
  ['exp_s8_stall_wa1', -6.11, 16.4, 1.25, 0.8, 180],
  ['exp_s8_stall_wa2', -3.69, 16.49, 1.2, 0.75, 182],
  ['exp_s8_stall_wa3', -1.22, -7.5, 1.2, 0.7, 180],
  ['exp_s8_stall_ea1', 0.3, -13.31, 1.2, 0.75, 183],
  ['exp_s8_stall_ea2', -3.55, -7.23, 1.25, 0.8, 172],
  ['exp_s8_stall_ea3', 6.16, 16.45, 1.2, 0.75, 180],
  ['exp_s8_clock_tower', 0, 0, 0.9, 0.9, undefined],
  ['exp_s8_stall_wb1', -1.34, 11.3, 1.2, 0.75, 170],
  ['exp_s8_stall_wb2', -3.63, 11.55, 1.25, 0.8, 181],
  ['exp_s8_pop_machine', 4, 12, 0.7, 0.7, 180],
  ['exp_s8_stall_eb1', 1.34, 6.8, 1.2, 0.75, 190],
  ['exp_s8_stall_eb2', -2.42, -12.91, 1.6, 1.15, 178],
  ['exp_s8_stall_eb3', 3.64, 7.1, 1.2, 0.75, 184],
  ['exp_s8_rack_w1', -7.04, -13, 0.36, 0.8, undefined],
  ['exp_s8_rack_w2', -7.04, -2.8, 0.36, 0.8, undefined],
  ['exp_s8_rack_w3', -7.04, 2.8, 0.36, 0.8, undefined],
  ['exp_s8_rack_w4', -7.04, 14.8, 0.36, 0.8, undefined],
  ['exp_s8_rack_e1', 7.04, -13, 0.36, 0.8, undefined],
  ['exp_s8_rack_e2', 7.04, -2.8, 0.36, 0.8, undefined],
  ['exp_s8_rack_e3', 7.04, 2.8, 0.36, 0.8, undefined],
  ['exp_s8_rack_e4', 4.6, 16.4, 0.36, 0.8, undefined],
]

// ── 회전 상자 기하(테스트 전용) — 게임과 같은 회전: rotation.y = (180 − yawDeg)°, 로컬 (lx, lz) → 월드 (x + lx·c + lz·s, z − lx·s + lz·c). ──
const rotOf = (o) => expansionObstacleRotationY(o)
const toWorld = (o, lx, lz) => { const t = rotOf(o), c = Math.cos(t), s = Math.sin(t); return [o.xUnits + lx * c + lz * s, o.zUnits - lx * s + lz * c] }
const toLocal = (o, x, z) => { const t = rotOf(o), c = Math.cos(t), s = Math.sin(t), dx = x - o.xUnits, dz = z - o.zUnits; return [dx * c - dz * s, dx * s + dz * c] }
// 꼭짓점: 뒤-서, 뒤-동, 앞-동, 앞-서(로컬 +z = 노점이 보는 쪽 = 앞).
const cornersOf = (o) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => toWorld(o, a * o.halfXUnits, b * o.halfZUnits))
const insideBox = (o, x, z, pad = 0) => { const [lx, lz] = toLocal(o, x, z); return Math.abs(lx) <= o.halfXUnits + pad && Math.abs(lz) <= o.halfZUnits + pad }
const closestOnSeg = (p, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz)))
  return [a[0] + t * dx, a[1] + t * dz]
}
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1])
const segPointDist = (p, a, b) => dist(p, closestOnSeg(p, a, b))
const edgesOf = (P) => P.map((p, i) => [p, P[(i + 1) % P.length]])
const polysOverlap = (A, B) => [...edgesOf(A), ...edgesOf(B)].every(([p, q]) => {
  const ax = -(q[1] - p[1]), az = q[0] - p[0]
  const pa = A.map((v) => v[0] * ax + v[1] * az), pb2 = B.map((v) => v[0] * ax + v[1] * az)
  return Math.max(...pa) >= Math.min(...pb2) - 1e-12 && Math.max(...pb2) >= Math.min(...pa) - 1e-12
})
// 두 회전 상자 사이 실제 최단 거리와 그 두 점(겹치거나 맞닿으면 0).
function boxGap(a, b) {
  const A = cornersOf(a), B = cornersOf(b)
  if (polysOverlap(A, B)) return { d: 0 }
  let best = { d: Infinity }
  for (const [P, Q] of [[A, B], [B, A]]) for (const p of P) for (const [u, v] of edgesOf(Q)) {
    const q = closestOnSeg(p, u, v), d = dist(p, q)
    if (d < best.d) best = { d, p, q }
  }
  return best
}
// 선분이 상자에서 떨어진 최단 거리(가로지르면 0).
function segBoxDist(a, b, o) {
  const P = cornersOf(o)
  if (insideBox(o, a[0], a[1]) || insideBox(o, b[0], b[1])) return 0
  if (polysOverlap([a, b], P)) return 0
  let m = Infinity
  for (const p of P) m = Math.min(m, segPointDist(p, a, b))
  for (const [u, v] of edgesOf(P)) m = Math.min(m, segPointDist(a, u, v), segPointDist(b, u, v))
  return m
}
const xSpan = (o) => { const xs = cornersOf(o).map((p) => p[0]); return [Math.min(...xs), Math.max(...xs)] }
const zSpan = (o) => { const zs = cornersOf(o).map((p) => p[1]); return [Math.min(...zs), Math.max(...zs)] }
const facing = (o) => { const t = rotOf(o); return [Math.sin(t), Math.cos(t)] }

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
    expect(EXPANSION_BOSSES.B12).toMatchObject({ typeCode: 129, stageId: 'stage8', hp: 2450, speedUnitsPerSec: 0.5, contactDamage: 22, enrageHpRatio: 0.3 })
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
  // 2026-12-12 난이도 재조정(WP6, final-spec perStage.stage8 — 첫 60초 완화, 밥줄 몫 안전): 16초 E114 2 → 1, 44초 E02 행 삭제
  //   (58초 E02가 남아 웨이브 표준 W2 'E02' 행이 있다). 0~60초 2,347 → 2,024(−13.8%). E113 HP 28·sale_crowd 행·팝 캐논 그대로.
  it('A1: 일반 적 296마리(밥줄 213)·HP 16,562(2026-12-12 초반 완화 — 전 298·213·16,885; 2026-12-06 W5 탱크 E06 → E117 4 — 전 294·212·16,948, 보스전 원거리 조정 전 303·218·16,702, 그 전 초반 몸 수 조정 315·228·17,138), 보스 B12 150초 1행, 치프 E119 72초 1행, 보너스 E08 90·180초', () => {
    const normal = normalEvents()
    expect(sum(normal, (e) => e.count)).toBe(296)
    expect(sum(normal.filter((e) => e.type === 'E113'), (e) => e.count)).toBe(213)
    for (const e of normal) expect(S8_HP[e.type], e.type).toBeGreaterThan(0)
    expect(sum(normal, (e) => e.count * S8_HP[e.type])).toBe(16562)
    expect(S8.events.filter((e) => isBossRow(e.type))).toEqual([{ sec: 150, type: 'B12', count: 1 }])
    expect(S8.events.filter((e) => e.type === 'E119')).toEqual([{ sec: 72, type: 'E119', count: 1 }])
    expect(S8.bonusEvents.map((e) => [e.sec, e.type])).toEqual([[90, 'E08'], [180, 'E08']])
    // 시간 순서대로 적혀 있다.
    expect(S8.events.map((e) => e.sec)).toEqual([...S8.events.map((e) => e.sec)].sort((a, b) => a - b))
  })

  // 2026-12-12 사다리 재기준(final-spec G6, Terry 승인 fix 1): 옛 '3,710 × 1.3^7 = 23,280(보스 B12 5,832 + 소환 포함) ±2%'는
  //   두 규칙으로 갈렸다 — (a) 일반 적 스폰 HP(보스·보스 소환·치프 제외)를 스테이지 값 ±2%로 못박는다(S4 < S5 < S6 < S7 < S8 증가는
  //   burstEvents.test.js), (b) 보스 HP는 S1~S8 엄격 증가 사다리(stage5ViceBoss.test.js) — B12 5,832 → 2,450(사다리 꼭대기).
  //   S7 → S8 일반 적 스폰 HP ×1.33.
  it('A2: 일반 적 스폰 HP 16,562 ±2%(S7 12,480보다 크다), 보스 B12 2,450은 S7 B11보다 크다', () => {
    const normal = sum(normalEvents(), (e) => e.count * S8_HP[e.type])
    expect(Math.abs(normal / 16562 - 1)).toBeLessThanOrEqual(0.02)
    expect(normal).toBeGreaterThan(12480)
    expect(EXPANSION_BOSSES.B12.hp).toBe(2450)
    expect(EXPANSION_BOSSES.B12.hp).toBeGreaterThan(EXPANSION_BOSSES.B11.hp)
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
    // 2026-12-12 첫 60초 완화(WP6): [937, 1410, ...] → [865, 1159, ...], W3~W8 그대로.
    expect(hp).toEqual([865, 1159, 1923, 2560, 2704, 2106, 3528, 1717])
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

describe('stage8 맵 — 배치 A2 「각을 섞은 배치」 콜라이더·통로·앞면 가림·각·판매처 (Planner/stage8_market_layout_replan_20261206.md §4·§7·§9-3)', () => {
  const lay = S8.layout
  const pb = getPlayerMovementBounds('stage8')
  const obs = lay.obstacles
  const byId = (id) => obs.find((o) => o.id === id)
  const turned = obs.filter((o) => o.yawDeg !== undefined)
  const stalls = turned.filter((o) => /^exp_s8_stall_/.test(o.id))
  // 앞면을 가릴 수 있는 높은 물체: 노점·뻥튀기 기계·시계탑(진열대는 높이 0.95u 이하라 아무것도 가리지 않는다).
  const tall = obs.filter((o) => o.yawDeg !== undefined || o.id === 'exp_s8_clock_tower')
  const touching = (a, b) => boxGap(a, b).d <= 1e-6

  it('콜라이더 21개의 id·중심·크기·각이 기획 §4 표와 같고, Blocks 짝이 Units / 4, 맵 안에 있다', () => {
    expect(obs.map((o) => [o.id, o.xUnits, o.zUnits, o.halfXUnits, o.halfZUnits, o.yawDeg])).toEqual(OBSTACLE_TABLE)
    for (const o of obs) {
      for (const k of ['x', 'z', 'halfX', 'halfZ']) expect(o[`${k}Blocks`], `${o.id} ${k}`).toBeCloseTo(o[`${k}Units`] / 4, 9)
      const [x0, x1] = xSpan(o), [z0, z1] = zSpan(o)
      expect(Math.max(-x0, x1), o.id).toBeLessThanOrEqual(S8.mapHalfXUnits)
      expect(Math.max(-z0, z1), o.id).toBeLessThanOrEqual(S8.mapHalfZUnits)
    }
    // 소품은 하나도 지우지 않았다(자리·각만 옮김): 바닥 넓이 합 = 노점 11 + 기계 + 시계탑 + 진열대 8.
    // 2026-12-10 진열대 콜라이더만 보도 쪽으로 0.12u(반폭 0.3 → 0.36, 중심 0.06 보도 쪽, 그림 중심 drawXUnits 그대로): 57.2 + 8 × 4 × 0.06 × 0.8.
    expect(obs.reduce((n, o) => n + 4 * o.halfXUnits * o.halfZUnits, 0)).toBeCloseTo(58.736, 9)
    // 게임 회전 = (180 − yawDeg)°. 정면(180)과 각 없는 장애물은 0.
    expect(expansionObstacleRotationY(byId('exp_s8_stall_wb1'))).toBeCloseTo(10 * Math.PI / 180, 12)
    expect(expansionObstacleRotationY(byId('exp_s8_stall_eb1'))).toBeCloseTo(-10 * Math.PI / 180, 12)
    expect(expansionObstacleRotationY(byId('exp_s8_stall_wa1'))).toBe(0)
    expect(expansionObstacleRotationY(byId('exp_s8_clock_tower'))).toBe(0)
  })

  it('각 규칙: 노점 11개 + 기계 모두 170~190°(남쪽 = 카메라 쪽), 붙어 있는 짝은 각이 다르고 차이 12° 이하, 크게·살짝·정면이 섞였다', () => {
    expect(stalls).toHaveLength(11)
    for (const o of turned) {
      expect(o.yawDeg, o.id).toBeGreaterThanOrEqual(170)
      expect(o.yawDeg, o.id).toBeLessThanOrEqual(190)
    }
    const pairs = []
    for (let i = 0; i < stalls.length; i += 1) for (let j = i + 1; j < stalls.length; j += 1) {
      const a = stalls[i], b = stalls[j]
      if (!touching(a, b)) continue
      pairs.push([a.id.slice(13), b.id.slice(13)].sort().join('|'))
      expect(a.yawDeg, `${a.id}|${b.id}`).not.toBe(b.yawDeg)
      expect(Math.abs(a.yawDeg - b.yawDeg), `${a.id}|${b.id}`).toBeLessThanOrEqual(12)
    }
    // 짝 5개(§4-1 각 섞기 요약): 천막|빨간포차 · 리어카|왕붕어빵 · 호떡|솜사탕 · 따순손|리어카 · 리어카|김밥.
    expect(pairs.sort()).toEqual(['ea1|eb2', 'ea2|wa3', 'eb1|eb3', 'wa1|wa2', 'wb1|wb2'])
    const turn = stalls.map((o) => Math.abs(180 - o.yawDeg))
    expect(turn.filter((t) => t >= 8)).toHaveLength(3)
    expect(turn.filter((t) => t >= 2 && t <= 4)).toHaveLength(4)
    expect(turn.filter((t) => t <= 1)).toHaveLength(4)
  })

  it('통로: 회전 상자 사이 실제 최단 거리(돈 모양 그대로)가 2.4u 이상이거나 막힘 — 콜라이더끼리, 콜라이더와 이동 한계 사이', () => {
    // 막힘 = 맞닿음(0), 또는 몸(로사리 지름 0.768u, 좀비 0.747u)이 못 들어가는 0.5u 미만 틈. 두 물체 사이 가장 가까운 점 사이에
    // 세 번째 콜라이더가 끼어 있으면(그 선분 가운데가 다른 상자 안) 길이 아니다(예: w4 ↔ 남쪽 한계 사이의 리어카 wa1).
    const blockedByThird = (p, q, skip) => {
      const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
      return obs.some((o) => !skip.includes(o) && insideBox(o, m[0], m[1], 1e-6))
    }
    const lanes = []
    const bad = []
    for (let i = 0; i < obs.length; i += 1) {
      const a = obs[i]
      const P = cornersOf(a)
      // 이동 한계 4변(넘어간 꼭짓점이 있으면 맞닿음 = 0).
      for (const [name, f] of [['minX', (p) => p[0] - pb.minX], ['maxX', (p) => pb.maxX - p[0]], ['minZ', (p) => p[1] - pb.minZ], ['maxZ', (p) => pb.maxZ - p[1]]]) {
        const ds = P.map(f), d = Math.max(0, Math.min(...ds))
        if (d >= 2.4 - 1e-9 || d < 0.5) continue
        const p = P[ds.indexOf(Math.min(...ds))]
        const q = name === 'minX' ? [pb.minX, p[1]] : name === 'maxX' ? [pb.maxX, p[1]] : name === 'minZ' ? [p[0], pb.minZ] : [p[0], pb.maxZ]
        if (blockedByThird(p, q, [a])) continue
        bad.push(`${a.id}~${name} ${d.toFixed(3)}`)
      }
      for (let j = i + 1; j < obs.length; j += 1) {
        const b = obs[j]
        const g = boxGap(a, b)
        if (g.d >= 2.4 - 1e-9) { lanes.push(g.d); continue }
        if (g.d < 0.5) {
          // 노점끼리 0.5u 안이면 반드시 맞닿음(기획 §2-6 이음매 — 한쪽 끝 맞닿고 다른 끝 0.05~0.29u 겹침, 빈틈 0).
          if (a.yawDeg !== undefined && b.yawDeg !== undefined) expect(g.d, `${a.id}|${b.id}`).toBeLessThanOrEqual(1e-6)
          continue
        }
        if (blockedByThird(g.p, g.q, [a, b])) continue
        bad.push(`${a.id}|${b.id} ${g.d.toFixed(3)}`)
      }
    }
    expect(bad).toEqual([])
    expect(lay.clearLaneWidthUnits).toBe(2.4)
    expect(lay.marketShopFaceUnits).toBe(8.76)
    expect(lay.marketEdgeInset).toBe(1.31)
  })

  it('가장 좁은 길(§7): ② 리어카 ea2 옆 서쪽 보도 2.46u, 줄마다 바깥 끝과 벽 사이 2.46u 이상 — 어느 줄이든 양쪽으로 돌아갈 수 있다', () => {
    const toWest = (o) => xSpan(o)[0] - pb.minX
    const toEast = (o) => pb.maxX - xSpan(o)[1]
    expect(toWest(byId('exp_s8_stall_ea2'))).toBeCloseTo(2.46, 2)
    expect(toWest(byId('exp_s8_stall_wb2'))).toBeCloseTo(2.47, 2)
    expect(toEast(byId('exp_s8_stall_eb3'))).toBeCloseTo(2.47, 2)
    expect(toEast(byId('exp_s8_pop_machine'))).toBeCloseTo(2.66, 2)
    // 줄 ①②④⑤(경계에 붙지 않은 줄)는 양쪽 다 열려 있다.
    for (const [w, e] of [['exp_s8_stall_eb2', 'exp_s8_stall_ea1'], ['exp_s8_stall_ea2', 'exp_s8_stall_wa3'], ['exp_s8_stall_eb1', 'exp_s8_stall_eb3'], ['exp_s8_stall_wb2', 'exp_s8_stall_wb1']]) {
      const west = Math.min(toWest(byId(w)), toWest(byId(e))), east = Math.min(toEast(byId(w)), toEast(byId(e)))
      expect(west, w).toBeGreaterThanOrEqual(2.4)
      expect(east, e).toBeGreaterThanOrEqual(2.4)
    }
    // 보스 셔터(lib/marketShutter.js, 그대로): 셔터 줄 구역(z −14~−4, 4~14)에 걸친 노점·기계·시계탑의 바깥 끝 |x| ≤ 4.96 →
    // 한쪽 끝 2.4u 보도(4.96 ~ 7.36)가 늘 비어 서·동 번갈아 열기가 지켜진다.
    for (const o of tall) {
      const [z0, z1] = zSpan(o)
      if (!(z1 > -14 && z0 < -4) && !(z1 > 4 && z0 < 14)) continue
      const [x0, x1] = xSpan(o)
      expect(Math.max(-x0, x1), o.id).toBeLessThanOrEqual(pb.maxX - 2.4 + 1e-9)
    }
  })

  it('앞면 가림 0건(§2-4): 좌우로 겹치는 두 물체는 북쪽 노점 앞면 ~ 남쪽 물체 뒷면 3.2u 이상, 시계탑 북쪽 노점은 시계탑에서 5.5u 이상', () => {
    const fails = []
    let checked = 0
    for (const a of turned) {
      const [ax0, ax1] = xSpan(a)
      const C = cornersOf(a)
      const frontZ = Math.max(C[2][1], C[3][1])
      for (const b of tall) {
        if (a === b || b.zUnits <= a.zUnits || touching(a, b)) continue
        const [bx0, bx1] = xSpan(b)
        if (!(ax1 > bx0 && bx1 > ax0)) continue
        const gap = zSpan(b)[0] - frontZ
        const need = b.id === 'exp_s8_clock_tower' ? 5.5 : 3.2
        checked += 1
        if (gap < need) fails.push(`${a.id} → ${b.id} ${gap.toFixed(3)} < ${need}`)
      }
    }
    expect(fails).toEqual([])
    expect(checked).toBeGreaterThan(10)
    // 시계탑 북쪽 노점(왕붕어빵)은 5.9u — 판매 노점이 광장 위에서 가리지 않는다.
    const wa3 = byId('exp_s8_stall_wa3')
    expect(zSpan(byId('exp_s8_clock_tower'))[0] - (wa3.zUnits + wa3.halfZUnits)).toBeCloseTo(5.9, 9)
  })

  it('시작점·탈출구·보스 앵커·자판기·마네킹 앵커·퀘스트 학생·퀘스트 물건은 회전 콜라이더 밖', () => {
    const inside = ([x, z], pad = 0) => obs.some((o) => insideBox(o, x, z, pad))
    expect(inside([0, -11], 0.5)).toBe(false)
    expect(inside([0, 14.5], 0.5)).toBe(false)
    expect(inside([lay.bossAnchorUnits[0], lay.bossAnchorUnits[2]], 0.5)).toBe(false)
    for (const a of lay.ambushAnchorsUnits) {
      expect(inside(a, 0.3), String(a)).toBe(false)
      expect(a[0] >= pb.minX && a[0] <= pb.maxX).toBe(true)
    }
    expect(lay.ambushAnchorsBlocks).toEqual(lay.ambushAnchorsUnits.map(([x, z]) => [x / 4, z / 4]))
    for (const p of [[5.2, -2.6], [-4.5, 2.6], [-7.0, 0], [3.4, 15.6], [7.36, -6]]) expect(inside(p, 0.3), String(p)).toBe(false)
    // 보스 자리 (0, 3) 둘레: 북쪽 시계탑 2.1u, 그 밖 콜라이더는 2.87u 이상(§7).
    const boss = [lay.bossAnchorUnits[0], lay.bossAnchorUnits[2]]
    const near = obs.filter((o) => o.id !== 'exp_s8_clock_tower').map((o) => {
      const [lx, lz] = toLocal(o, boss[0], boss[1])
      return Math.hypot(Math.max(0, Math.abs(lx) - o.halfXUnits), Math.max(0, Math.abs(lz) - o.halfZUnits))
    })
    expect(Math.min(...near)).toBeGreaterThanOrEqual(2.87 - 0.005)
    // 탈출구 (0, 14.5)에서 가장 가까운 노점 2.63u — 탈출구 고리(1.5u) 밖.
    const exitGap = Math.min(...stalls.map((o) => { const [lx, lz] = toLocal(o, 0, 14.5); return Math.hypot(Math.max(0, Math.abs(lx) - o.halfXUnits), Math.max(0, Math.abs(lz) - o.halfZUnits)) }))
    expect(exitGap).toBeGreaterThan(1.5)
    expect(exitGap).toBeCloseTo(2.63, 1)
  })

  it('랜드마크·뻥튀기 원이 기계·왕붕어빵과 함께 옮겼다 — 뻥튀기 원(2.5u)과 탈출구 고리(1.5u)가 0.72u 떨어진다', () => {
    const pop = byId('exp_s8_pop_machine'), wa3 = byId('exp_s8_stall_wa3')
    expect(S8.popCannon.originUnits).toEqual([pop.xUnits, pop.zUnits])
    expect(S8.popCannon.originBlocks).toEqual(S8.popCannon.originUnits.map((v) => v / 4))
    expect(lay.landmarksUnits.popMachine).toEqual([pop.xUnits, pop.zUnits])
    expect(lay.landmarksUnits.bungeoppangMascotStall).toEqual([wa3.xUnits, wa3.zUnits])
    const toExit = Math.hypot(pop.xUnits - lay.portalAnchorUnits[0], pop.zUnits - lay.portalAnchorUnits[2])
    // 기획 §4-3 비고는 4.79u(틈 0.79u)라고 적었지만 (4, 12) ↔ (0, 14.5)는 실제 4.72u(틈 0.72u) — 겹치지 않는다는 결론은 같다.
    expect(toExit).toBeCloseTo(Math.hypot(4, 2.5), 12)
    expect(toExit - S8.popCannon.radiusUnits - 1.5).toBeGreaterThan(0.7)
    // 숫자(시각·피해·반경)는 그대로.
    expect(S8.popCannon).toMatchObject({ times: [40, 100, 160, 220], radiusUnits: 2.5, zombieDamage: 40, playerDamage: 0 })
  })

  it('판매 노점 4개(wa3·ea1·wb1·eb1 — HP는 layout에 없고 bungeoppangStall MARKET_STALL_RULES 28 하나)와 가게 2곳: 카운터는 노점이 보는 면 앞, 주인은 노점 옆 끝 밖·이동 한계 안·노점과 같은 각, 떨이 손님 문 D60', () => {
    expect(lay.marketStalls.map((s) => [s.shopId, s.obstacleId])).toEqual([
      ['kingBungeoppang', 'exp_s8_stall_wa3'], ['redPocha', 'exp_s8_stall_ea1'], ['warmHands', 'exp_s8_stall_wb1'], ['honeyHotteok', 'exp_s8_stall_eb1'],
    ])
    expect(lay.marketShops.map((s) => s.shopId)).toEqual(['pharmacy', 'stationery'])
    const shopIds = [...lay.marketStalls, ...lay.marketShops].map((s) => s.shopId)
    expect([...S8.flashSale.order].sort()).toEqual([...shopIds].sort())
    // 기획 §4-2 표 그대로.
    expect(lay.marketStalls.map((s) => [s.shopId, s.counterUnits, s.vendorUnits, s.vendorYawDeg, s.saleCrowdDoorsUnits])).toEqual([
      // 문은 2026-12-09 balanceqa 「D60」(보도 x ±6.0, 진열대 안쪽). 따순손은 동쪽에 세 자리가 다 트이는 z가 한 곳뿐이라 동·서 하나씩.
      ['kingBungeoppang', [-1.22, -6.5], [0.38, -7.65], 180, [[6, -9], [6, -6]]],
      ['redPocha', [0.25, -12.27], [1.91, -13.38], 183, [[6, -14.81], [6, -11.81]]],
      ['warmHands', [-1.16, 12.33], [0.21, 10.87], 170, [[6, 9.2], [-6, 4]]],
      ['honeyHotteok', [1.16, 7.83], [-0.21, 6.37], 190, [[-6, 5.8], [-6, 8.8]]],
    ])
    const start = getPlayerStartPosition('stage8')
    for (const s of lay.marketStalls) {
      const o = byId(s.obstacleId)
      expect(s).toMatchObject({ hasVendor: true, counterRadiusUnits: 1.0 })
      expect(s).not.toHaveProperty('maxHp')
      // 카운터 = 앞면 가운데에서 노점이 보는 쪽으로 0.3u(로컬 (0, 반깊이 + 0.3)) — 표의 둘째 자리 반올림 안.
      const [cx, cz] = toWorld(o, 0, o.halfZUnits + 0.3)
      expect(Math.abs(s.counterUnits[0] - cx), s.shopId).toBeLessThanOrEqual(0.011)
      expect(Math.abs(s.counterUnits[1] - cz), s.shopId).toBeLessThanOrEqual(0.011)
      const [clx, clz] = toLocal(o, ...s.counterUnits)
      expect(clz, s.shopId).toBeGreaterThan(o.halfZUnits)
      expect(Math.abs(clx), s.shopId).toBeLessThan(0.05)
      expect(obs.some((b) => insideBox(b, ...s.counterUnits)), s.shopId).toBe(false)
      // 카운터 원은 시작점에서 열리지 않는다(빨간포차 1.29u).
      expect(Math.hypot(s.counterUnits[0] - start[0], s.counterUnits[1] - start[2]), s.shopId).toBeGreaterThan(s.counterRadiusUnits)
      // 주인 = 노점 옆 끝에서 0.4u(로컬 x ±(반가로 + 0.4), z −0.15), 노점 밖, 다른 콜라이더 밖, 이동 한계 안, 노점과 같은 각.
      const [vlx, vlz] = toLocal(o, ...s.vendorUnits)
      expect(Math.abs(Math.abs(vlx) - (o.halfXUnits + 0.4)), s.shopId).toBeLessThanOrEqual(0.011)
      expect(Math.abs(vlz + 0.15), s.shopId).toBeLessThanOrEqual(0.011)
      expect(obs.some((b) => insideBox(b, ...s.vendorUnits, 0.3)), s.shopId).toBe(false)
      expect(s.vendorUnits[0]).toBeGreaterThanOrEqual(pb.minX)
      expect(s.vendorUnits[0]).toBeLessThanOrEqual(pb.maxX)
      expect(s.vendorUnits[1]).toBeGreaterThanOrEqual(pb.minZ)
      expect(s.vendorUnits[1]).toBeLessThanOrEqual(pb.maxZ)
      expect(s.vendorYawDeg, s.shopId).toBe(o.yawDeg)
      // 떨이 손님 문(보도 x ±6.0)은 이동 한계 안, 진열대(x ±6.8~)보다 안쪽.
      for (const d of s.saleCrowdDoorsUnits) expect(Math.abs(d[0]), s.shopId).toBe(6)
      expect(s.counterBlocks).toEqual(s.counterUnits.map((v) => v / 4))
      expect(s.vendorBlocks).toEqual(s.vendorUnits.map((v) => v / 4))
      expect(s.saleCrowdDoorsBlocks).toEqual(s.saleCrowdDoorsUnits.map((d) => d.map((v) => v / 4)))
    }
    for (const s of lay.marketShops) expect(Math.abs(s.counterUnits[0])).toBeCloseTo(pb.maxX, 9)
    // 장식 노점은 주인이 없다(부서지지 않음).
    const vendorObstacles = new Set(lay.marketStalls.map((s) => s.obstacleId))
    expect(obs.filter((o) => vendorObstacles.has(o.id)).map((o) => o.id)).toHaveLength(4)
    // 앞면이 카메라(남쪽) 쪽: 노점이 보는 방향의 z 성분이 0.98 이상(10° 이하).
    for (const o of stalls) expect(facing(o)[1], o.id).toBeGreaterThanOrEqual(Math.cos(10 * Math.PI / 180) - 1e-12)
  })

  it('떨이 손님 6명 모두(문마다 z 0 · +0.9 · −0.9 세 자리): 실제 나오는 자리 그대로 서고, 노점까지 곧게 걷는 길에 다른 콜라이더가 몸 반지름 안에 없다', () => {
    // 2026-12-09 balanceqa A2 측정: 문 가운데만 재서 빨간포차 동쪽 문의 +0.9u 손님이 진열대 e1에 막혔다(판당 1.34건). 이제 세 자리 모두 잰다.
    // 걷는 길 = 그 자리 → 목표(노점 중심, getSaleCrowdGoal)로 곧게, 몸이 노점에 닿을 때까지(세일 손님은 장애물 돌기를 끈다 — enemySimulation).
    const r = 0.28 * (getExpansionStats('E113')?.scale ?? 1) * 4 / 3 // expansionSpawns bodyRadius와 같은 식(E113 0.373u)
    const sight = getStageObjectSightObstacles('stage8')
    const far = { x: 0, z: 60 } // 로사리는 멀리(문 앞 2u 규칙이 자리를 옮기지 않게)
    const gapToBox = (o, x, z) => { const [lx, lz] = toLocal(o, x, z); return Math.hypot(Math.max(0, Math.abs(lx) - o.halfXUnits), Math.max(0, Math.abs(lz) - o.halfZUnits)) }
    let checked = 0
    for (const s of lay.marketStalls) {
      const o = byId(s.obstacleId)
      const goal = getSaleCrowdGoal('stage8', s.shopId)
      expect([goal.x, goal.z]).toEqual([o.xUnits, o.zUnits])
      const pos = expansionSaleCrowdPositions('E113', 'stage8', s.shopId, far, getStageBounds('stage8'), 6, sight)
      expect(pos, s.shopId).toHaveLength(6)
      pos.forEach(([x, , z], i) => {
        // 문 자리 그대로(막혀서 다른 자리로 옮겨지지 않았다): 문 i % 2, z 오프셋 0 · +0.9 · −0.9.
        const [dx, dz] = s.saleCrowdDoorsUnits[i % 2]
        const slot = Math.floor(i / 2)
        const off = slot === 0 ? 0 : (slot % 2 === 1 ? 1 : -1) * Math.ceil(slot / 2) * SALE_CROWD_SLOT_SPACING
        expect([x, z], `${s.shopId} ${i}`).toEqual([dx, dz + off])
        // 곧게 걷다 노점에 닿는 자리까지.
        const len = Math.hypot(goal.x - x, goal.z - z)
        let t = 0
        while (t < len && gapToBox(o, x + (goal.x - x) * t / len, z + (goal.z - z) * t / len) > r) t += 0.005
        expect(t, `${s.shopId} ${i}`).toBeLessThan(len)
        const end = [x + (goal.x - x) * t / len, z + (goal.z - z) * t / len]
        for (const b of obs) if (b !== o) expect(segBoxDist([x, z], end, b), `${s.shopId} ${i} (${x}, ${z.toFixed(2)}) ${b.id}`).toBeGreaterThanOrEqual(r)
        checked += 1
      })
    }
    expect(checked).toBe(24)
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
