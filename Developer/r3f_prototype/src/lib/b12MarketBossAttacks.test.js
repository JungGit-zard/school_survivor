// Stage 8 보스 B12 「상인회장 좀비」 단계 C 공격(2026-12-06) — 주판알 튕기기 · 셔터 내리기 · 떨이 손님 호출.
// 기획 정본 Planner/stage8_market_street_plan_20261205.md §8. 단위 u(1블록 = 4u), ms. 로사리 기본 속도 3u/s.
import { afterEach, describe, expect, it } from 'vitest'
import { EXPANSION_BOSSES, EXPANSION_STAGES } from './expansionContent.js'
import { B12_PATTERN_POSES, MINI_BOSS_POSES, getMiniBossVisual } from './miniBossRoster.js'
import { BOSS_MOVE_MAX_HP_RATIO, abacusBeadFlightMs, abacusRayAnglesRad } from './bossSpecials.js'
import { B12_POP_GATE_RADIUS_UNITS, cancelExpansionAttack, clearExpansionAttacks, createExpansionAttackState, expansionAttackSnapshots, isBossShutterWarning, stepExpansionAttack } from './expansionAttackRuntime.js'
import { certifyExpansionEscape, expansionPolygonContains, expansionSafetyContext } from './expansionAttackSafety.js'
import {
  MARKET_SHUTTER_BODY_RADIUS, MARKET_SHUTTER_GAP_MIN_FREE, MARKET_SHUTTER_MIN_TOTAL, isMarketShutterUp, lowerMarketShutter, marketShutterHazard,
  marketShutterLive, marketShutterObstacles, planMarketShutter, raiseMarketShutter,
} from './marketShutter.js'
import { createBossSummonState, stepBossSummon } from './expansionBossSummons.js'
import { bossSummonSaleTag, getSaleCrowdShops } from './expansionSpawns.js'
import { getStageObjectSightObstacles, isStageObjectSightBlocked } from '../components/StageObjects/stageObjectColliders.js'
import { MARKET_ABSOLUTE_HP } from './marketZombieContent.js'
import { EXPANSION_PATTERN_SHAPES, createExpansionTelegraphVisual, disposeExpansionTelegraphVisual, updateExpansionTelegraphVisual } from '../components/expansion/expansionTelegraphs.js'

afterEach(() => { clearExpansionAttacks(); lowerMarketShutter() })

const B12 = EXPANSION_BOSSES.B12
const S8 = EXPANSION_STAGES.stage8
const ABACUS = B12.patterns.find((p) => p.id === 'b12_p1')
const SHUTTER = B12.patterns.find((p) => p.id === 'b12_shutter')
const OBSTACLES = getStageObjectSightObstacles('stage8')
// 시험 보스 자리 = 실제 보스 앵커 (0, 3)(시계탑 남쪽 광장). 2026-12-09 배치 A2에서 북쪽 중앙통로가 없어져(노점 줄이 가로로 눕고
// 지그재그) 옛 시험 자리 (0, −2.8)의 '북쪽으로 쏘기'는 4u 앞이 왕붕어빵 모서리라 쏘지 않는다. 그래서 앵커에서 남서쪽(탈출구 쪽 광장)으로 쏜다 —
// 부채꼴(±25°, 6u) 안과 그 바깥 띠(x −7.36 ~ 0, z 4 ~ 10.7)에 콜라이더가 없다(줄 ④ 호떡은 x 0.03~, 리어카 wb2는 z 10.75~, 진열대 w3는 z 3.6까지).
const [ANCHOR_X, ANCHOR_Z] = [S8.layout.bossAnchorUnits[0], S8.layout.bossAnchorUnits[2]]
const AIM = -Math.PI / 4 // 남서쪽. rayAnglesRad = atan2(dx, dz).
const towards = (d, extra = 0) => ({ playerX: ANCHOR_X + Math.sin(AIM + extra) * d, playerZ: ANCHOR_Z + Math.cos(AIM + extra) * d })
const PLAYER_SPEED = 3
const DEG = Math.PI / 180

// 보스 하나를 1/60초 프레임으로 돌린다. 첫 공격 지연(2,500ms)을 넘기고 시작. patternIndex로 첫 패턴을 고른다.
// state를 주면 그 보스를 이어서 돌린다(첫 지연·patternIndex·enraged는 새 보스일 때만).
function run({ x = ANCHOR_X, z = ANCHOR_Z, playerX, playerZ, ms, hp = 100, hpRatio = 1, patternIndex = 0, enraged = false, move, nowMs = 0, state: given } = {}) {
  const state = given ?? createExpansionAttackState('B12', `t:B12:${Math.random()}`, 0)
  if (!given) { state.patternIndex = patternIndex; state.enraged = enraged }
  const a = { playing: true, alive: true, gameKey: 0, hpRatio, x, z, playerX, playerZ, playerHp: hp, nowMs }
  if (!given) { a.deltaMs = 2500; stepExpansionAttack(state, a) }
  const snapshot = state.snapshot
  const startHp = a.playerHp
  const hits = []
  let t = 0
  while (t < ms) {
    a.deltaMs = 1000 / 60
    t += a.deltaMs
    a.nowMs += a.deltaMs
    move?.(t, a)
    const out = stepExpansionAttack(state, a)
    if (out.damage > 0) { hits.push({ t, damage: out.damage }); a.playerHp -= out.damage }
  }
  return { state, snapshot, hits, a, startHp }
}

describe('B12 패턴 id = MiniBossMesh 자세 표', () => {
  it('보스 데이터의 패턴 id 셋과 호출 id가 모두 B12_PATTERN_POSES에 있다', () => {
    expect(B12.patterns.map((p) => p.id)).toEqual(['b12_p1', 'b12_p2', 'b12_shutter'])
    expect(B12.summon.id).toBe('b12_summon')
    for (const id of [...B12.patterns.map((p) => p.id), B12.summon.id]) expect(B12_PATTERN_POSES[id], id).toBeTruthy()
    const visual = getMiniBossVisual('B12')
    const P = MINI_BOSS_POSES.B12
    expect(visual.poseFor('warn', 'b12_p1')).toBe(P.warn)
    expect(visual.poseFor('charge', 'b12_p2')).toBe(P.lean)
    expect(visual.poseFor('warn', 'b12_shutter')).toBe(P.shutterPull)
    expect(visual.poseFor('warn', 'b12_summon')).toBe(P.summonCall)
  })
  it('HP·속도·접촉·등장·광폭화는 그대로', () => {
    expect(B12).toMatchObject({ hp: 5832, speedUnitsPerSec: 0.5, contactDamage: 22, scale: 2.2, enrageHpRatio: 0.3, enrageTransitionMs: 1500 })
    expect(S8.events.filter((e) => e.type === 'B12')).toEqual([{ sec: 150, type: 'B12', count: 1 }])
  })
})

describe('주판알 튕기기 — 7발 · 50° · 알마다 지금 HP 8%', () => {
  it('데이터: 7발, 50°, 6u(1.5블록), 알 반지름 0.15u, 12u/s, 50ms 간격, 1.0초 예고, 격노 0.5초 뒤 한 번 더', () => {
    for (const p of B12.patterns.filter((q) => q.special === 'abacus_volley')) {
      expect(p).toMatchObject({ beadCount: 7, angleDeg: 50, damageRatio: 0.08, rangeUnits: 6, rangeBlocks: 1.5, beadRadiusUnits: 0.15, beadRadiusBlocks: 0.0375,
        beadSpeedUnitsPerSec: 12, beadStaggerMs: 50, windupMs: 1000, enragedVolleys: 2, volleyIntervalMs: 500, standAfterMs: 1000 })
      expect(p.rangeBlocks * 4).toBe(p.rangeUnits)
    }
    const angles = abacusRayAnglesRad(ABACUS, 0)
    expect(angles).toHaveLength(7)
    expect((angles[6] - angles[0]) / DEG).toBeCloseTo(50, 9)
    expect((angles[1] - angles[0]) / DEG).toBeCloseTo(50 / 6, 9)
    expect(abacusBeadFlightMs(ABACUS)).toBeCloseTo(500, 9)
  })
  it('런타임 스냅샷: 직선 7개(조각 sourceIndex 0~6), 하위 타격 7개(격노 14개), 50ms 간격, 보스→로사리 방향이 가운데', () => {
    const { snapshot } = run({ ...towards(3), ms: 0 })
    expect(snapshot.special).toBe('abacus_volley')
    expect(snapshot.shape).toBe('rays')
    expect(snapshot.rayAnglesRad[3]).toBeCloseTo(AIM, 9) // 보스 → 로사리(남서쪽) 방향이 가운데
    expect(snapshot.hits).toHaveLength(7)
    expect(new Set(snapshot.safetyPolygons.map((p) => p.sourceIndex))).toEqual(new Set([0, 1, 2, 3, 4, 5, 6]))
    expect(snapshot.hits.map((h) => h.strikeAtMs)).toEqual([1000, 1050, 1100, 1150, 1200, 1250, 1300])
    expect(snapshot.hits.every((h) => h.ratio === 0.08)).toBe(true)
    clearExpansionAttacks()
    const s2 = run({ ...towards(3), ms: 0, hpRatio: 0.2, enraged: true }).snapshot
    expect(s2.hits).toHaveLength(14)
    expect(s2.hits.slice(7).map((h) => h.strikeAtMs)).toEqual([1500, 1550, 1600, 1650, 1700, 1750, 1800])
  })
  it('가운데 직선 위 4u에 서 있으면 알 하나 = 지금 HP 8%', () => {
    const { hits } = run({ ...towards(4), ms: 3000, hp: 100 })
    expect(hits).toHaveLength(1)
    expect(hits[0].damage).toBeCloseTo(8, 6)
  })
  it('4.7u~6u 띠에서는 두 직선 사이 틈에 서면 한 발도 맞지 않는다(5.5u, 이웃 직선 사이 가운데 각)', () => {
    // 직선 3(0°)과 4(8.33°) 사이 = 4.17°. 이웃 간격 5.5u × sin 8.33° = 0.80u > 2 × (알 0.15 + 몸 0.192) = 0.684u.
    const a = (50 / 12) * DEG
    const d = 5.5
    // 조준(가운데 직선) = 남서쪽. 플레이어를 그 방향 5.5u에 두고 조준을 잠근 뒤, 예고 동안 틈 자리로 옮긴다.
    const r = run({ ...towards(d), ms: 3000, move: (t, s) => { if (t < 900) Object.assign(s, towards(d, a)) } })
    expect(r.snapshot.rayAnglesRad[3]).toBeCloseTo(AIM, 9)
    expect(r.hits).toHaveLength(0)
  })
  it('보스 바로 앞(1u)에 서 있어 여러 발이 겹쳐도 기술 하나 합 ≤ 시작 HP 35%(격노 14발도 같다)', () => {
    for (const enraged of [false, true]) {
      clearExpansionAttacks()
      const after = run({ ...towards(1), ms: 3500, hpRatio: enraged ? 0.2 : 1, enraged })
      expect(after.snapshot.hits).toHaveLength(enraged ? 14 : 7)
      const total = after.hits.reduce((sum, h) => sum + h.damage, 0)
      expect(after.hits.length).toBeGreaterThan(1)
      expect(total).toBeLessThanOrEqual(100 * BOSS_MOVE_MAX_HP_RATIO + 1e-9)
    }
  })
  // 피할 수 있음(탈출 인증 = expansionAttackSafety.certifyExpansionEscape, 로사리 3u/s × 예고 1.0초 = 3u 안에 몸 + 1.2u 통로가 비는 자리).
  // 인증이 없는 자리에서는 런타임이 쏘지 않고 0.25초 뒤 다시 본다(확장 보스 공통) — 그래서 '쏜 기술은 늘 피할 수 있다'.
  // 아래는 두 자리에서 부채꼴 안 격자를 돌려, 인증 경로가 늘 3u 안인지와 '쏘지 않는 자리' 비율을 잰다(보고용 숫자).
  function escapeGrid(bossX, bossZ, aimRad) {
    const out = { checked: 0, hugging: 0, noRoute: [] }
    for (let d = 0.8; d <= 6; d += 0.4) {
      for (let deg = -24; deg <= 24; deg += 4) {
        clearExpansionAttacks()
        const { snapshot } = run({ x: bossX, z: bossZ, playerX: bossX + Math.sin(aimRad) * 4, playerZ: bossZ + Math.cos(aimRad) * 4, ms: 0 })
        expect(snapshot, 'aim snapshot').toBeTruthy()
        const px = bossX + Math.sin(aimRad + deg * DEG) * d
        const pz = bossZ + Math.cos(aimRad + deg * DEG) * d
        // 노점 면에 0.8u보다 붙어 선 자리는 통로(1.2u + 몸) 자체가 없다 → 쏘지 않음(B05·B11과 같은 규칙). 따로 센다.
        if (isStageObjectSightBlocked({ x: px, z: pz }, { x: px, z: pz }, OBSTACLES, 0.8)) { out.hugging += 1; continue }
        const ctx = expansionSafetyContext('B12', { x: bossX, z: bossZ, playerX: px, playerZ: pz })
        const route = certifyExpansionEscape(snapshot, { playerX: px, playerZ: pz }, ctx, [])
        out.checked += 1
        if (!route) { out.noRoute.push(`${d.toFixed(1)}u ${deg}°`); continue }
        expect(Math.hypot(route.toXZ[0] - px, route.toXZ[1] - pz)).toBeLessThanOrEqual((ABACUS.windupMs / 1000) * PLAYER_SPEED + 1e-9)
      }
    }
    return out
  }
  it('피할 수 있음: 인증 경로는 늘 1.0초 × 3u/s = 3u 안 — 광장 서쪽(동쪽 조준)에서는 부채꼴 안 모든 자리에 경로가 있다', () => {
    expect((ABACUS.windupMs / 1000) * PLAYER_SPEED).toBe(3)
    const open = escapeGrid(-3.5, 2.5, Math.PI / 2)
    console.log(`[B12 abacus escape / plaza west → east] checked ${open.checked}, hugging ${open.hugging}, no-route ${open.noRoute.length}: ${open.noRoute.join(', ')}`)
    expect(open.checked).toBeGreaterThan(100)
    expect(open.noRoute.length / open.checked).toBeLessThan(0.1)
    // 보스 앵커(0, 3)에서 광장 남서쪽으로 쏠 때(2026-12-09 배치 A2 — 북쪽 중앙통로는 없어졌다). 인증이 없는 자리에서는 B12가 주판알을 쏘지 않고
    // 미룬다(불공정한 탄은 없다). 숫자는 보고용.
    const aisle = escapeGrid(ANCHOR_X, ANCHOR_Z, AIM)
    console.log(`[B12 abacus escape / anchor → plaza south-west] checked ${aisle.checked}, hugging ${aisle.hugging}, no-route ${aisle.noRoute.length}: ${aisle.noRoute.join(', ')}`)
    expect(aisle.checked).toBeGreaterThan(80)
  })
})

describe('셔터 내리기 — 늘 빠져나갈 틈, 콜라이더와 겹쳐 길이 0이 되지 않음', () => {
  const zoneOf = (z) => Object.entries(S8.layout.zonesUnits).find(([, [a, b]]) => z >= Math.min(a, b) && z <= Math.max(a, b))?.[0]
  const exitZ = S8.layout.portalAnchorUnits[2]
  function plans() {
    const out = []
    for (let px = -7.2; px <= 7.2; px += 0.8) {
      for (let pz = -17; pz <= 17; pz += 0.5) {
        const inside = OBSTACLES.some((o) => Math.abs(px - o.x) < o.halfX + 0.2 && Math.abs(pz - o.z) < o.halfZ + 0.2)
        if (inside) continue
        for (const castIndex of [0, 1]) out.push({ px, pz, castIndex, plan: planMarketShutter(SHUTTER, { stageId: 'stage8', playerX: px, playerZ: pz, bossX: NaN, bossZ: NaN, castIndex, obstacles: OBSTACLES }) })
      }
    }
    return out
  }
  const ALL = plans()
  it('데이터: 1.2초 예고, 벽 6초, 두께 0.4u, 열린 보도 2.4u, 로사리 1.2u 안 금지, 쿨다운 순환 18초(격노 14초), 피해 0', () => {
    expect(SHUTTER).toMatchObject({ windupMs: 1200, wallDurationMs: 6000, thicknessUnits: 0.4, gapUnits: 2.4, gapBlocks: 0.6, minPlayerGapUnits: 1.2, damage: 0, zones: ['foodAlley', 'goodsAlley'] })
    expect(B12.patterns.reduce((s, p) => s + p.cooldownMs, 0)).toBe(18000)
    expect(B12.patterns.reduce((s, p) => s + p.phase2CooldownMs, 0)).toBe(14000)
  })
  it('자리가 나오는 곳에서는 모두: 구역 ②·④, 로사리와 탈출구 사이, 몸에서 1.2u 밖, 벽 합 ≥ 4u, 열린 틈 빈 폭 ≥ 1.2u + 몸', () => {
    const made = ALL.filter((c) => c.plan)
    expect(made.length).toBeGreaterThan(200)
    for (const { px, pz, plan } of made) {
      const label = `(${px.toFixed(1)}, ${pz.toFixed(1)}) z ${plan.z}`
      expect(['foodAlley', 'goodsAlley'], label).toContain(zoneOf(plan.z))
      expect((plan.z - pz) * Math.sign(exitZ - pz), label).toBeGreaterThan(0)
      expect(Math.abs(plan.z - pz) - plan.thicknessUnits / 2 - MARKET_SHUTTER_BODY_RADIUS, label).toBeGreaterThanOrEqual(1.2 - 1e-9)
      expect(plan.pieces.reduce((s, [a, b]) => s + (b - a), 0), label).toBeGreaterThanOrEqual(MARKET_SHUTTER_MIN_TOTAL)
      // 벽 조각은 어떤 콜라이더와도 겹치지 않는다(노점·시계탑·진열대 앞에서 끊김).
      for (const [a, b] of plan.pieces) {
        expect(b - a, label).toBeGreaterThan(0)
        for (const o of OBSTACLES) {
          const overlapX = Math.min(b, o.x + o.halfX) - Math.max(a, o.x - o.halfX)
          const overlapZ = Math.min(plan.z + 0.2, o.z + o.halfZ) - Math.max(plan.z - 0.2, o.z - o.halfZ)
          expect(overlapX > 1e-6 && overlapZ > 1e-6, `${label} ${o.id}`).toBe(false)
        }
      }
      // 열린 틈: 벽 조각이 틈 안으로 들어오지 않고, 틈 안 빈 폭(장애물 뺀)이 1.584u 이상.
      const [g0, g1] = plan.gapUnits
      expect(g1 - g0).toBeCloseTo(2.4, 9)
      for (const [a, b] of plan.pieces) expect(Math.min(b, g1) - Math.max(a, g0), label).toBeLessThanOrEqual(1e-9)
      let free = [[g0, g1]]
      for (const o of OBSTACLES) {
        if (!(o.z + o.halfZ > plan.z - 0.2 - MARKET_SHUTTER_BODY_RADIUS && o.z - o.halfZ < plan.z + 0.2 + MARKET_SHUTTER_BODY_RADIUS)) continue
        free = free.flatMap(([a, b]) => { const c0 = o.x - o.halfX, c1 = o.x + o.halfX; if (c1 <= a || c0 >= b) return [[a, b]]; return [[a, c0], [c1, b]].filter(([u, v]) => v > u) })
      }
      expect(Math.max(...free.map(([a, b]) => b - a)), label).toBeGreaterThanOrEqual(MARKET_SHUTTER_GAP_MIN_FREE - 1e-9)
    }
  })
  it('틈은 셔터마다 서쪽·동쪽 번갈아(짝수 회차 서쪽부터)', () => {
    const c = ALL.find((q) => q.castIndex === 0 && q.plan && Math.abs(q.px) < 0.5)
    const plan1 = planMarketShutter(SHUTTER, { stageId: 'stage8', playerX: c.px, playerZ: c.pz, castIndex: 1, obstacles: OBSTACLES })
    expect(c.plan.gapSide).toBe(-1)
    expect(plan1.gapSide).toBe(1)
  })
  it('광장·탈출구 뒤·자리 없음이면 null(그 회차는 건너뛴다) — 탈출구 바로 앞(z 13)', () => {
    expect(planMarketShutter(SHUTTER, { stageId: 'stage8', playerX: 0, playerZ: 13, castIndex: 0, obstacles: OBSTACLES })).toBe(null)
    expect(planMarketShutter(SHUTTER, { stageId: 'stage1', playerX: 0, playerZ: 0, castIndex: 0, obstacles: [] })).toBe(null)
  })
  it('런타임: 1.2초 예고(셔터 소리) → 내려친 순간 벽, 6초 뒤 걷힘. 보스가 죽으면 바로 걷힘. 벽이 서 있으면 다음 셔터는 건너뜀', () => {
    const r = run({ playerX: 0, playerZ: -9, patternIndex: 2, ms: 0 })
    expect(r.snapshot.special).toBe('shutter_wall')
    expect(r.snapshot.damage).toBe(0)
    expect(isBossShutterWarning()).toBe(true)
    expect(isMarketShutterUp()).toBe(false)
    run({ state: r.state, playerX: 0, playerZ: -9, ms: 1250 })
    expect(isMarketShutterUp()).toBe(true)
    expect(marketShutterLive.z).toBe(r.snapshot.shutterZ)
    expect(isBossShutterWarning()).toBe(false)
    // 벽이 있는 동안 장애물 목록 끝에 조각이 붙고, 없으면 같은 배열 그대로.
    const base = OBSTACLES
    const withWall = marketShutterObstacles(base, 0)
    expect(withWall.length).toBe(base.length + marketShutterLive.pieces.length)
    expect(marketShutterHazard().safetyPolygons).toHaveLength(marketShutterLive.pieces.length)
    run({ state: r.state, playerX: 0, playerZ: -9, ms: 4800 })
    expect(isMarketShutterUp()).toBe(true) // 내려친 지 약 4.85초
    run({ state: r.state, playerX: 0, playerZ: -9, ms: 1200 })
    expect(isMarketShutterUp()).toBe(false)
    expect(marketShutterObstacles(base, 0)).toBe(base)
    // 보스가 죽으면(cancel) 벽이 바로 걷힌다.
    raiseMarketShutter(r.snapshot.shutterPlan, { gameKey: 0, ownerKey: r.state.key })
    expect(isMarketShutterUp()).toBe(true)
    cancelExpansionAttack(r.state)
    expect(isMarketShutterUp()).toBe(false)
  })
  it('내려칠 때 로사리가 줄 위에 서 있으면 그 자리 ±0.6u만 비운다(갇히거나 끼지 않음)', () => {
    const plan = planMarketShutter(SHUTTER, { stageId: 'stage8', playerX: 0, playerZ: -9, castIndex: 0, obstacles: OBSTACLES })
    const x = (plan.pieces[0][0] + plan.pieces[0][1]) / 2
    raiseMarketShutter(plan, { gameKey: 0, ownerKey: 'k', playerX: x, playerZ: plan.z })
    for (const [a, b] of marketShutterLive.pieces) expect(b <= x - 0.6 + 1e-9 || a >= x + 0.6 - 1e-9).toBe(true)
  })
})

describe('떨이 손님 호출 — 판당 최대 4번, 떨이 표시', () => {
  it('데이터: E113 6마리, 1.0초 예고(확성기 「떨이요!」), 12초 첫 호출, 30초 간격, 격노 즉시, 최대 4번', () => {
    expect(B12.summon).toMatchObject({ type: 'E113', count: 6, warningMs: 1000, firstDelayMs: 12000, intervalMs: 30000, summonOnEnrage: true, maxCount: 4, warnSfx: 'b12MegaphoneCall', warnStand: true, saleTag: true })
  })
  it('보스가 오래 살아도(300초, 격노 포함) 소환은 4번을 넘지 않는다 → 소환 HP 상한 6 × 28 × 4 = 672', () => {
    const st = createBossSummonState(B12.summon)
    let fired = 0
    for (let t = 0; t < 300000; t += 50) {
      const enraged = t > 70000
      const out = stepBossSummon(st, B12.summon, { deltaMs: 50, playing: true, enraged, enrageDone: t > 71500 })
      if (out.fire) fired += 1
    }
    expect(fired).toBe(4)
    expect(fired * B12.summon.count * MARKET_ABSOLUTE_HP.E113).toBe(672)
  })
  it('호출 손님 표식: 판매처 목록 밖 번호(노점을 깎지 않음), 호출 순간 로사리 자리, 15초 창, ×1.5, 2.5u 안이면 추격', () => {
    const tag = bossSummonSaleTag('stage8', 1.5, -3, 160)
    const shops = getSaleCrowdShops('stage8')
    expect(tag).toMatchObject({ shopIndex: shops.length, goalX: 1.5, goalZ: -3, untilSec: 175, speedMultiplier: 1.5, chaseWithinUnits: 2.5 })
    expect(shops.length).toBe(6)
    expect(bossSummonSaleTag('stage7', 0, 0, 10)).toBe(null)
  })
})

describe('뻥튀기 게이트 — 「뻥이요!」 ±1.5초 안이고 기계 8u 안이면 B12 기술을 미룬다', () => {
  it('160초 뻥 직전 기계 옆이면 미루고, 멀리 있으면 그대로 쏜다', () => {
    const pop = S8.popCannon
    expect(pop.times).toEqual([40, 100, 160, 220])
    const [ox, oz] = pop.originUnits
    const near = createExpansionAttackState('B12', 't:near', 0)
    stepExpansionAttack(near, { playing: true, alive: true, gameKey: 0, hpRatio: 1, x: ox + 2, z: oz - 4, playerX: ox + 2, playerZ: oz - 1.5, deltaMs: 2500, playerHp: 100, nowMs: 159000 })
    expect(near.snapshot).toBe(null)
    expect(Math.hypot(2, 1.5)).toBeLessThan(B12_POP_GATE_RADIUS_UNITS)
    clearExpansionAttacks()
    const far = createExpansionAttackState('B12', 't:far', 0)
    stepExpansionAttack(far, { playing: true, alive: true, gameKey: 0, hpRatio: 1, x: ANCHOR_X, z: ANCHOR_Z, ...towards(3), deltaMs: 2500, playerHp: 100, nowMs: 159000 })
    expect(far.snapshot?.patternId).toBe('b12_p1')
    expect(expansionAttackSnapshots.size).toBe(1)
  })
})

describe('그림 = 판정(바닥 예고·알·셔터 빗금)', () => {
  it('주판알: 직선마다 빨간 띠 7개 + 알 7개, 알은 판정 수식 자리로 날아가고 끝에서 사라진다', () => {
    expect(EXPANSION_PATTERN_SHAPES).toMatchObject({ b12_p1: 'rays', b12_p2: 'rays', b12_shutter: 'shutter' })
    const { snapshot } = run({ ...towards(4), ms: 0 })
    const root = createExpansionTelegraphVisual(snapshot)
    expect(root.userData.bossSpecial).toBe('abacus_volley')
    const names = []
    root.traverse((n) => names.push(n.name))
    expect(names.filter((n) => n.startsWith('b12-abacus-ray-'))).toHaveLength(7)
    const beads = names.filter((n) => n.startsWith('b12-abacus-bead-'))
    expect(beads).toHaveLength(7)
    const h = snapshot.hits[3]
    const bead = root.getObjectByName('b12-abacus-bead-3')
    updateExpansionTelegraphVisual(root, { ...snapshot, elapsedMs: h.strikeAtMs - 1 })
    expect(bead.visible).toBe(false)
    updateExpansionTelegraphVisual(root, { ...snapshot, elapsedMs: h.strikeAtMs + 250 })
    expect(bead.visible).toBe(true)
    const angle = snapshot.rayAnglesRad[3]
    expect(bead.position.x).toBeCloseTo(Math.sin(angle) * 3, 6) // 12u/s × 0.25초 = 3u
    expect(bead.position.z).toBeCloseTo(Math.cos(angle) * 3, 6)
    updateExpansionTelegraphVisual(root, { ...snapshot, elapsedMs: h.strikeAtMs + h.activeMs + 1 })
    expect(bead.visible).toBe(false)
    disposeExpansionTelegraphVisual(root)
  })
  it('셔터: 내려올 조각마다 노랑/검정 빗금 띠 하나, 예고 동안 보이고 내려친 뒤 0.25초에 사라진다', () => {
    const { snapshot } = run({ playerX: 0, playerZ: -9, patternIndex: 2, ms: 0 })
    const root = createExpansionTelegraphVisual(snapshot)
    expect(root.userData.bossSpecial).toBe('shutter_wall')
    const strips = []
    root.traverse((n) => { if (n.name === 'b12-shutter-warning') strips.push(n) })
    expect(strips).toHaveLength(snapshot.shutterPiecesUnits.length)
    updateExpansionTelegraphVisual(root, { ...snapshot, elapsedMs: 600 })
    expect(strips[0].material.opacity).toBeGreaterThan(0.3)
    updateExpansionTelegraphVisual(root, { ...snapshot, elapsedMs: snapshot.windupMs + 300 })
    expect(strips[0].material.opacity).toBeCloseTo(0, 6)
    disposeExpansionTelegraphVisual(root)
  })
})
