// 런타임 정합 프로브(T-P1~T-P7) 자체의 테스트. 판정 임계값이 아니라 "프로브가 런타임 규칙을 그대로 따르는가"를 본다.
// 기준선 수치(100시드 이상)는 stageRuntimeProbe.baseline.test.js(환경변수 게이트)가 만든다.
import { describe, expect, it } from 'vitest'
import { DAMAGE_BIN_SEC, damageInWindow, probeBossPressure, runStageRuntimeProbe, SOURCE_CAULDRON, SOURCE_E04_SHOT } from './stageRuntimeProbe.js'
import { REF_BUILD_V1, refBuildPencilStats } from './refBuildV1.js'
import { WEAPON_CATALOG } from './weaponCatalog.js'
import { MAX_ENEMY_PROJECTILES } from './enemyProjectilePool.js'
import { getBossSpawnSec } from './burstEvents.js'
import { INV_DURATION, PLAYER_HIT_KNOCKBACK_MS } from '../components/Player.jsx'
import { ZOMBIE_CONTACT_DAMAGE_MULTIPLIER } from './outfitCatalog.js'
import { enemyPool, playerPos } from './refs.js'
import { enemyTypeToCode } from './enemyEntityPool.js'
import { pairedProportionDiff, pairedRatioMedian } from './balanceProbeStats.js'
import { getRuntimeSpawnEventsForStage, postExitRepeatWaveIndex, postExitWaveCount } from './burstEvents.js'
import { overtimeReinforcementCountForTick, OVERTIME_REINFORCEMENT_COUNT, stageHpOverride } from '../components/Enemies.jsx'
import { EXPANSION_BOSSES } from './expansionContent.js'
import { PRESSURE_CAULDRON_DAMAGE_RADIUS } from './stage4PressureCauldronHazard.js'

const KITE4 = { kind: 'KITE', radius: 4, direction: 1 }
const LONG = 5 * 60 * 1000

describe('REF_BUILD_V1 성장 모델 (T-P4)', () => {
  it('레벨업마다 피해 ×1.12, 쿨다운 ×0.97, 5레벨마다 관통 +1', () => {
    const base = WEAPON_CATALOG.pencilThrow.base
    const start = REF_BUILD_V1.startDamageMultiplier.stage2
    const l1 = refBuildPencilStats(base, 1, 'stage2')
    expect(l1.damage).toBeCloseTo(base.damage * start, 10)
    expect(l1.cooldown).toBe(base.cooldown)
    expect(l1.pierce).toBe(base.pierce)
    const l6 = refBuildPencilStats(base, 6, 'stage2')
    expect(l6.damage).toBeCloseTo(base.damage * start * 1.12 ** 5, 10)
    expect(l6.cooldown).toBeCloseTo(base.cooldown * 0.97 ** 5, 10)
    expect(l6.pierce).toBe(base.pierce + 1)
    expect(refBuildPencilStats(base, 5, 'stage2').pierce).toBe(base.pierce)
    expect(refBuildPencilStats(base, 11, 'stage2').pierce).toBe(base.pierce + 2)
  })

  it('시작 배수는 S1~S5 모두 1.0 고정(맞춤 없음)이고 동결돼 있다', () => {
    expect(Object.isFrozen(REF_BUILD_V1)).toBe(true)
    expect(Object.isFrozen(REF_BUILD_V1.startDamageMultiplier)).toBe(true)
    expect(REF_BUILD_V1.startDamageMultiplier).toEqual({ stage1: 1, stage2: 1, stage3: 1, stage4: 1, stage5: 1 })
    expect(REF_BUILD_V1.calibrated).toBe(true)
    expect(REF_BUILD_V1.calibrationMethod).toBe('fixed')
    expect(REF_BUILD_V1.includesPostEscapeTenPercentWave).toBe(true)
  })
})

describe('T-P2 bossPressure', () => {
  it('런타임 정의 그대로: stage4 예외, [보스 등장, 포탈 개방) 반열림', () => {
    const boss = getBossSpawnSec('stage2')
    expect(probeBossPressure('stage2', boss - 0.01)).toBe(false)
    expect(probeBossPressure('stage2', boss)).toBe(true)
    expect(probeBossPressure('stage2', 209.99)).toBe(true)
    expect(probeBossPressure('stage2', 210)).toBe(false)
    expect(probeBossPressure('stage1', 180)).toBe(true)
    expect(probeBossPressure('stage4', 180)).toBe(false)
  })
})

describe('결정론', () => {
  it('다른 판을 먼저 돌린 뒤에도(두 번째 판부터) 같은 시드는 같은 결과다', () => {
    runStageRuntimeProbe({ stageId: 'stage3', seed: 99, bot: KITE4, maxSec: 40 })
    const a = runStageRuntimeProbe({ stageId: 'stage2', seed: 41, bot: KITE4, maxSec: 60 })
    runStageRuntimeProbe({ stageId: 'stage4', seed: 7, bot: { kind: 'IDLE' }, maxSec: 30 })
    const b = runStageRuntimeProbe({ stageId: 'stage2', seed: 41, bot: KITE4, maxSec: 60 })
    expect(b).toEqual(a)
  }, LONG)

  it('같은 시드·같은 구성은 4회 모두 결과가 같다', () => {
    const runs = Array.from({ length: 4 }, () => runStageRuntimeProbe({ stageId: 'stage2', seed: 41, bot: KITE4, maxSec: 120 }))
    for (const run of runs.slice(1)) expect(run).toEqual(runs[0])
    expect(runs[0].randomDraws).toBeGreaterThan(0)
  }, LONG)

  it('같은 시드 짝비교(기준선 대 기준선)는 차이 CI가 [0, 0]이다', () => {
    const seeds = [3, 4, 5]
    const a = seeds.map((seed) => runStageRuntimeProbe({ stageId: 'stage1', seed, bot: KITE4, maxSec: 90 }))
    const b = seeds.map((seed) => runStageRuntimeProbe({ stageId: 'stage1', seed, bot: KITE4, maxSec: 90 }))
    expect(pairedProportionDiff(a.map((r) => [r.died]), b.map((r) => [r.died]))).toMatchObject({ diff: 0, low: 0, high: 0 })
    const hashesA = a.map((r) => r.spawnHash)
    expect(b.map((r) => r.spawnHash)).toEqual(hashesA)
    const ratio = pairedRatioMedian(a.map((r) => [r.damageTotal + 1]), b.map((r) => [r.damageTotal + 1]))
    expect(ratio.ratio).toBe(1)
  }, LONG)
})

describe('T-P1 스폰 완전성 (런타임 경로)', () => {
  it('stage3: 단발 버스트·반복 증원·보스·마틸다가 런타임 표 그대로 나온다', () => {
    const run = runStageRuntimeProbe({ stageId: 'stage3', seed: 2, bot: { ...KITE4, portalMode: 'refuse' }, immortal: true, maxSec: 215 })
    expect(run.spawnCountBySource.burst).toBeGreaterThan(30)
    expect(run.spawnCountBySource['burst-repeat']).toBeGreaterThan(30)
    expect(run.spawnCountBySource.boss).toBe(1)
    expect(run.spawnCountBySource.matilda).toBe(1)
    expect(run.maxActiveEnemies).toBeLessThanOrEqual(150)
  }, LONG)

  it('마틸다는 210s(경고 205s + 대사 5s) 전에는 나오지 않는다', () => {
    const before = runStageRuntimeProbe({ stageId: 'stage1', seed: 9, bot: { ...KITE4, portalMode: 'refuse' }, immortal: true, maxSec: 209.9 })
    expect(before.spawnCountBySource.matilda ?? 0).toBe(0)
    expect(before.portal).toBeNull()
  }, LONG)
})

describe('C1 런타임 스폰 함수 짝 검사 (749d779 탈출 이후 +10%)', () => {
  it('오버타임 요청 마릿수가 런타임 함수와 같고, 스테이지 이름을 인자로 넘기지 않는다', () => {
    for (const tick of [0, 1, 2, 5]) {
      expect(overtimeReinforcementCountForTick(tick)).toBe(postExitWaveCount(OVERTIME_REINFORCEMENT_COUNT, tick))
    }
    const run = runStageRuntimeProbe({ stageId: 'stage1', seed: 21, bot: { ...KITE4, portalMode: 'refuse' }, immortal: true, maxSec: 335 })
    const overtime = run.spawnRequests.filter((r) => r.kind === 'overtime')
    expect(overtime.length).toBeGreaterThanOrEqual(3)
    for (const request of overtime) {
      expect(request.requested).toBe(overtimeReinforcementCountForTick(request.tick))
      expect(request.requested).toBeGreaterThan(0)
    }
    expect(overtime.at(-1).requested).toBeGreaterThan(OVERTIME_REINFORCEMENT_COUNT)
  }, LONG)

  it('Stage 3 반복 증원: 210s 이후 회차 마릿수가 런타임 함수와 같고 회차마다 늘어난다', () => {
    const events = getRuntimeSpawnEventsForStage('stage3')
    const run = runStageRuntimeProbe({ stageId: 'stage3', seed: 4, bot: { ...KITE4, portalMode: 'refuse' }, immortal: true, maxSec: 262 })
    const repeats = run.spawnRequests.filter((r) => r.kind === 'repeat')
    expect(repeats.length).toBeGreaterThan(0)
    for (const request of repeats) {
      const evt = events[request.eventIndex]
      expect(request.requested).toBe(postExitWaveCount(evt.count ?? 1, postExitRepeatWaveIndex(evt, request.tick, 210)))
      expect(request.spawned).toBeLessThanOrEqual(request.requested)
    }
    const postExitE01 = repeats.filter((r) => events[r.eventIndex].type === 'E01' && events[r.eventIndex].count === 10 && postExitRepeatWaveIndex(events[r.eventIndex], r.tick, 210) >= 0)
    expect(postExitE01.length).toBeGreaterThanOrEqual(4)
    expect(postExitE01[0].requested).toBe(10)
    expect(postExitE01.at(-1).requested).toBeGreaterThan(10)
  }, LONG)
})

describe('C2 Stage 5', () => {
  it('Stage 5도 버스트·보스·포탈·마틸다가 런타임 그대로 돈다', () => {
    let exitDistance = null
    const run = runStageRuntimeProbe({ stageId: 'stage5', seed: 3, bot: KITE4, immortal: true, maxSec: 230,
      onFrame: ({ portal }) => { if (portal.active) exitDistance ??= Math.hypot(playerPos.x - portal.x, playerPos.z - portal.z) } })
    expect(run.spawnCountBySource.burst).toBeGreaterThan(20)
    expect(run.spawnCountBySource.boss).toBe(1)
    // 교무실 개편(2026-11-08): 보스는 B10 교감 좀비(150초 = 30초 bin 5). 실효 HP는 게임과 같은 경로(stageHpOverride)로 본다 —
    // 2026-12-12 스4~8 재조정에서 3,241 → 2,001(B10_BASE_HP 965). 사다리 숫자 자체는 stage5ViceBoss.test.js가 고정한다.
    expect(run.spawnHpByBin[Math.floor(150 / 30)].boss).toBe(stageHpOverride('B10', 'stage5').hp)
    // 전교 호출(73·133·193)과 보스 구간 잡몹(160·180·200·220)은 반복 경로로 나온다.
    expect(run.spawnCountBySource['burst-repeat']).toBeGreaterThan(0)
    expect(run.maxActiveEnemies).toBeLessThanOrEqual(150)
    // 2026-12-22: 책상에 붙은 봇의 발밑에 출구가 열려 바로 탈출하던 버그를 고쳤다. 곧장만 걷는 이 봇은 책상 섬을 돌아가지 못하므로
    // 탈출 여부 대신 출구가 떨어진 곳에 열렸는지를 본다(걸어서 닿는지는 portalPlacement.test.js).
    expect(exitDistance).toBeGreaterThanOrEqual(5)
  }, LONG)

  // 게이트 자체(11.9s 불가·12s 가능)는 stage2ProjectileRules.test.js가 본다. 여기서는 프로브가 그 게이트를
  // 실제로 타서 Stage 5 사수가 초반에 쏘는지만 확인한다 — 옛 72초 게이트였다면 40초 창의 E04 피해는 0이다.
  // wave 4(2026-11-08): Stage 5는 책상 섬이 E04 사선을 끊는다 — 가운데 광장에 가만히 선 IDLE은 대개 사선 밖이라
  // 움직이는 KITE 봇으로 본다(레인에 들어서면 사선이 열린다). 여러 시드 중 하나라도 맞으면 게이트가 살아 있는 것이다.
  // 400판 실측(seed 1~200 × KITE 2종): E04 피해는 판당 약 5(≈ 0.6발) — 줄었지만 0은 아니다.
  it('Stage 5 원거리 E04는 사선이 열린 레인에서 실제로 맞힌다(시드 1~8 × 120초 합계 > 0)', () => {
    const hits = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => runStageRuntimeProbe({ stageId: 'stage5', seed, bot: KITE4, immortal: true, maxSec: 120 }).damageBySource[SOURCE_E04_SHOT] ?? 0)
    expect(hits.reduce((a, b) => a + b, 0)).toBeGreaterThan(0)
  }, LONG)
})

describe('C3 압력솥 회피 / C5 분해 지표', () => {
  it('stage4: 예고를 보지 않는 KITE·IDLE도 끓는 압력솥에서 벗어난다(폭발 4회 중 최대 1회만 맞는다)', () => {
    // 피격 넉백(facing 반대 방향)이 탈출 중인 봇을 안쪽으로 되밀 수 있어 0회를 요구하지 않는다(런타임 그대로).
    for (const bot of [KITE4, { kind: 'IDLE' }]) {
      const run = runStageRuntimeProbe({ stageId: 'stage4', seed: 5, bot, immortal: true, maxSec: 62 })
      expect(run.damageBySource[SOURCE_CAULDRON] ?? 0).toBeLessThanOrEqual(20)
    }
  }, LONG)

  it('210s 생존 여부, 30s 구간 출처별 스폰 HP를 남긴다', () => {
    const run = runStageRuntimeProbe({ stageId: 'stage2', seed: 6, bot: KITE4, immortal: true })
    expect(run.alive210).toBe(true)
    expect(run.spawnHpByBin[0].burst).toBeGreaterThan(0)
    const bossBin = run.spawnHpByBin[Math.floor(150 / 30)]
    expect(bossBin.boss).toBeGreaterThan(1000)
    // 마틸다는 210s 프레임(부동소수 209.99s)에 나와 180~210 구간에 잡힐 수 있다.
    expect((run.spawnHpByBin[6].matilda ?? 0) + (run.spawnHpByBin[7].matilda ?? 0)).toBeGreaterThan(0)
    // 마틸다 HP = 연필 DPS × 1,800s(사실상 불사). 무기 active 표시가 빠지면 DPS 0 → HP 1이 되어 한 발에 죽는다.
    expect(run.matildaSpawnHp).toBeGreaterThan(5000)
  }, LONG)
})

describe('T-P5 불사 기록 모드', () => {
  it('HP를 깎지 않고 합산만 하며, 520ms 피격 무적을 유지하고, 출처별로 나눠 적는다', () => {
    const run = runStageRuntimeProbe({ stageId: 'stage3', seed: 1, bot: { kind: 'IDLE' }, immortal: true, maxSec: 120 })
    expect(run.died).toBe(false)
    expect(run.finalHp).toBe(100)
    expect(run.damageTotal).toBeGreaterThan(100)
    expect(run.minHitGapMs).toBeGreaterThanOrEqual(INV_DURATION)
    const sourceSum = Object.values(run.damageBySource).reduce((a, b) => a + b, 0)
    expect(sourceSum).toBeCloseTo(run.damageTotal, 6)
    expect(run.damageByBin.reduce((a, b) => a + b, 0)).toBeCloseTo(run.damageTotal, 6)
    expect(Object.keys(run.damageBySource).every((key) => key.includes(':'))).toBe(true)
    expect(damageInWindow(run, 0, 120)).toBeCloseTo(run.damageTotal, 6)
    expect(DAMAGE_BIN_SEC).toBe(10)
  }, LONG)
})

describe('T-P6 적 투사체·지대·변위', () => {
  it('stage4: E04 탄이 런타임 풀로 날아와 맞고, 동시 비행 수는 풀 상한을 넘지 않는다', () => {
    const run = runStageRuntimeProbe({ stageId: 'stage4', seed: 3, bot: { kind: 'IDLE' }, immortal: true, maxSec: 90 })
    expect(run.damageBySource[SOURCE_E04_SHOT]).toBeGreaterThan(0)
    expect(run.maxActiveProjectiles).toBeGreaterThan(0)
    expect(run.maxActiveProjectiles).toBeLessThanOrEqual(MAX_ENEMY_PROJECTILES)
  }, LONG)

  it('stage4 압력솥: 중앙(반경 3.2u) 안에서 15초마다 최대 HP 20%를 무적 관통으로 받는다', () => {
    const run = runStageRuntimeProbe({ stageId: 'stage4', seed: 5, bot: { kind: 'IDLE', ignoreHazards: true }, immortal: true, maxSec: 46 })
    const cauldron = run.damageBySource[SOURCE_CAULDRON] ?? 0
    expect(cauldron).toBeGreaterThanOrEqual(20)
    expect(cauldron % 20).toBe(0)
    expect(cauldron).toBeLessThanOrEqual(60)
  }, LONG)

  it('피격 넉백: 스스로 움직이지 않는 IDLE도 맞을 때만 밀리고, 한 번에 4u/s × 160ms 이하로 밀린다', () => {
    let moves = 0
    let maxStep = 0
    let previous = null
    const run = runStageRuntimeProbe({
      stageId: 'stage2', seed: 7, bot: { kind: 'IDLE' }, immortal: true, maxSec: 60,
      onFrame: () => {
        const now = { x: playerPos.x, z: playerPos.z }
        if (previous) {
          const step = Math.hypot(now.x - previous.x, now.z - previous.z)
          if (step > 1e-9) moves += 1
          maxStep = Math.max(maxStep, step)
        }
        previous = now
      },
    })
    expect(run.hitsApplied).toBeGreaterThan(0)
    expect(moves).toBeGreaterThan(0)
    expect(moves).toBeLessThanOrEqual(run.hitsApplied * Math.ceil(PLAYER_HIT_KNOCKBACK_MS / (1000 / 60)) + 1)
    expect(maxStep).toBeLessThanOrEqual(4 / 60 + 1e-6)
  }, LONG)
})

describe('T-P7 클리어 = 210s 이후 포탈 진입', () => {
  it('rush 봇은 210s 개방 후 포탈에 들어가 흡입 1s 뒤 클리어한다(240s 자동 클리어 없음)', () => {
    const run = runStageRuntimeProbe({ stageId: 'stage1', seed: 11, bot: KITE4, immortal: true })
    expect(run.cleared).toBe(true)
    expect(run.clearSec).toBeGreaterThanOrEqual(211)
    expect(run.portal).not.toBeNull()
  }, LONG)

  it('포탈 거부 봇은 들어가지 않고 maxSec까지 간다(불사 모드)', () => {
    let maxEnemies = 0
    const run = runStageRuntimeProbe({
      stageId: 'stage1', seed: 11, bot: { ...KITE4, portalMode: 'refuse' }, immortal: true, maxSec: 260,
      onFrame: () => { maxEnemies = Math.max(maxEnemies, enemyPool.activeCount) },
    })
    expect(run.cleared).toBe(false)
    expect(run.survivedSec).toBe(260)
    expect(run.spawnCountBySource.overtime).toBeGreaterThan(0)
    expect(maxEnemies).toBeGreaterThan(0)
  }, LONG)
})

// 2026-11-13 levelmini: Enemies.jsx와 같은 B05 시간 소환 미루기. 동시 천장(150)에 잘린 몫은 버리지 않고,
// 보스가 살아 있는 동안 자리가 나면 한 소환 크기(6)씩 다시 낸다. 보스 처치 시 폐기. 천장은 그대로 지킨다.
describe('S6 B05 시간 소환: 천장에 잘린 몫은 미뤘다가 자리가 나면 낸다', () => {
  const REFUSE = { kind: 'KITE', radius: 4, direction: 1, portalMode: 'refuse' }
  const E21_CODE = 19
  // 테스트 전용 처치 흉내: 소환체(E21)가 아닌 풀 적을 n마리 치운다.
  const freePooled = (n) => {
    let freed = 0
    for (let i = 0; i <= enemyPool.highestActive && freed < n; i += 1) {
      if (enemyPool.active[i] && enemyPool.type[i] !== E21_CODE) { enemyPool.despawnIndex(i, enemyPool.generation[i]); freed += 1 }
    }
  }
  // 마틸다는 원래 천장 밖에서 등장한다(210초, 기존 규칙) — 소환이 지키는 천장(풀 + 보스)만 센다.
  const aliveSpecials = (specials) => specials.filter((s) => s.alive && !s.isMatilda).length
  // 2026-12-12 스4~8 재조정(WP4): 스6 표가 덜 붐비면 192·222초 소환이 천장에 안 막혀 이 테스트가 메커니즘 대신
  // 스6 혼잡도를 재게 된다. 그래서 천장을 테스트가 직접 채운다 — 풀의 몸을 전부 치우고 연필로 못 죽는 채움몸(HP 1e6)으로
  // 풀 + 보스 = 150을 만든다. 채움몸은 E01이라 freePooled(소환체 E21 제외)가 그대로 치울 수 있다.
  const FILLER_HP = 1e6
  const fillCapWithFillers = (specials) => {
    for (let i = 0; i <= enemyPool.highestActive; i += 1) {
      if (enemyPool.active[i]) enemyPool.despawnIndex(i, enemyPool.generation[i])
    }
    const room = 150 - (enemyPool.activeCount + aliveSpecials(specials))
    for (let k = 0; k < room; k += 1) {
      const angle = (k / Math.max(1, room)) * Math.PI * 2
      enemyPool.spawn({ type: 'E01', x: playerPos.x + Math.cos(angle) * 6, y: 0, z: playerPos.z + Math.sin(angle) * 6, hp: FILLER_HP, maxHp: FILLER_HP })
    }
  }

  it('레벨 1 프로브: 192·222초 소환이 천장에 막혀도 225초에 자리가 나면 12마리 모두 도착, 동시 적 ≤ 150', () => {
    let freedAt = null
    let maxTotal = 0
    // 2026-11-16 wave 3: 스6 72초 치프 E104의 공이 잡몹을 쓸어(60) 천장을 비우고 XP를 내므로, 소환 천장만 보는 이 두 테스트는 치프 행을 뺀다.
    let filledAt = null
    const run = runStageRuntimeProbe({ stageId: 'stage6', seed: 1, bot: REFUSE, immortal: true, maxSec: 232, includeChiefs: false, onFrame: ({ sec, specials }) => {
      if (filledAt === null && sec >= 189) { filledAt = sec; fillCapWithFillers(specials) }
      maxTotal = Math.max(maxTotal, enemyPool.activeCount + aliveSpecials(specials))
      if (freedAt === null && sec >= 225) { freedAt = sec; freePooled(30) }
    } })
    expect(filledAt).not.toBeNull()
    // 2026-11-18 경기장 축소(24 × 40u → 17 × 28u): 같은 좀비가 좁은 판에 몰려 연필 봇이 레벨 1에 머물지 않는다(시드 1에서 4).
    // 이 테스트의 주장은 소환 미루기(아래)이고 레벨은 전제가 아니어서 레벨 고정 단언은 뺐다. 난이도 변화 측정은 balanceqa 몫이다.
    const summons = run.spawnRequests.filter((q) => q.kind === 'bossSummon')
    const original = summons.filter((q) => !q.retry && q.sec >= 190)
    // 시간표 그대로 192·222초에 요청이 나오고, 그 순간에는 천장에 막혀 0마리.
    expect(original.map((q) => [Math.round(q.sec), q.spawned, q.requested])).toEqual([[192, 0, 6], [222, 0, 6]])
    // 미룬 몫은 재시도로 나오고, 합계가 요청 수(12)와 같다 — 버려지지도, 더 나오지도 않는다.
    const delivered = summons.filter((q) => q.sec >= 190).reduce((n, q) => n + q.spawned, 0)
    // 2026-12-16 빈 화면 채우기: 처치가 거의 없는 이 봇은 190초 전 소환도 천장에 걸릴 수 있다 — 그때 미뤄 둔 몫도 함께 와야 한다.
    const early = summons.filter((q) => q.sec < 190)
    const carried = early.filter((q) => !q.retry).reduce((n, q) => n + q.requested, 0) - early.reduce((n, q) => n + q.spawned, 0)
    expect(delivered).toBe(12 + carried)
    expect(summons.filter((q) => q.retry && q.sec >= freedAt).length).toBeGreaterThan(0)
    expect(run.stageMechanics.bosses[0].killSec).toBeNull()
    expect(maxTotal).toBeLessThanOrEqual(150)
    expect(run.maxActiveEnemies).toBeLessThanOrEqual(150)
  }, LONG)

  it('보스가 죽으면 미룬 몫은 폐기된다 — 처치 뒤에 자리가 나도 소환체가 나오지 않는다', () => {
    let freedAt = null
    let filledAt = null
    // 외부 DPS = B05 HP / 45: B05가 150초 등장 후 약 45초 뒤 처치 — 격노 소환(175초)이 천장에 막혀 미뤄진 다음이다.
    // 2026-12-12 스4~8 재조정: B05 4,050 → 2,150이라 DPS를 HP에서 끌어낸다(4,050이면 예전 값 90 그대로).
    // 천장은 170초에 테스트가 직접 채운다(위 fillCapWithFillers) — 스6 표 혼잡도와 무관하게 격노 소환이 막힌다.
    const bossExternalDps = EXPANSION_BOSSES.B05.hp / 45
    const run = runStageRuntimeProbe({ stageId: 'stage6', seed: 1, bot: REFUSE, immortal: true, maxSec: 232, bossExternalDps, includeChiefs: false, onFrame: ({ sec, specials }) => {
      if (filledAt === null && sec >= 170) { filledAt = sec; fillCapWithFillers(specials) }
      const boss = specials.find((s) => s.type === 'B05')
      if (freedAt === null && boss && !boss.alive) { freedAt = sec; freePooled(30) }
    } })
    expect(filledAt).not.toBeNull()
    const killSec = run.stageMechanics.bosses[0].killSec
    expect(killSec).toBeGreaterThan(175)
    const summons = run.spawnRequests.filter((q) => q.kind === 'bossSummon')
    // 처치 순간 아직 못 나온 몫이 남아 있었다(요청 합 − 도착 합 > 0).
    const requestedBeforeKill = summons.filter((q) => !q.retry).reduce((n, q) => n + q.requested, 0)
    const deliveredBeforeKill = summons.reduce((n, q) => n + q.spawned, 0)
    expect(requestedBeforeKill - deliveredBeforeKill).toBeGreaterThan(0)
    // 처치 뒤에는 자리가 30칸 나도 소환 요청·재시도가 하나도 없다.
    expect(summons.filter((q) => q.sec > killSec)).toEqual([])
    expect(freedAt).not.toBeNull()
  }, LONG)
})

// 2026-11-19 balanceqa 안 A8(stage6 축소 보정): 프로브가 게임(Enemies.jsx)과 같은 규칙을 탄다.
describe('S6 A8: 풀 좀비 접촉 ×0.6 · 90초 전 행 2초 나눠 내기', () => {
  it('stage6 풀 접촉 피해는 작성값 × 0.6, stage5 접촉은 그대로(정수)', () => {
    const contactAmounts = (stageId) => {
      const run = runStageRuntimeProbe({ stageId, seed: 3, bot: { kind: 'IDLE' }, immortal: true, maxSec: 70 })
      const out = []
      for (let i = 0; i < run.hitEvents.length; i += 3) if (String(run.hitEvents[i + 1]).startsWith('contact:')) out.push(run.hitEvents[i + 2])
      return out
    }
    const s6 = contactAmounts('stage6')
    expect(s6.length).toBeGreaterThan(0)
    // 스6 작성 접촉 피해는 정수(E19 10 · E21 9 …) — 0.6 × 좀비 접촉 1.5(Terry 2026-11-22) = 0.9로 나누면 정수로 돌아온다.
    const s6Mult = 0.6 * ZOMBIE_CONTACT_DAMAGE_MULTIPLIER
    for (const amount of s6) expect(Math.abs(amount / s6Mult - Math.round(amount / s6Mult))).toBeLessThan(1e-9)
    expect(Math.max(...s6)).toBeLessThanOrEqual(s6Mult * 22)
    const s5 = contactAmounts('stage5')
    expect(s5.length).toBeGreaterThan(0)
    // 스5는 스테이지 배수 없이 좀비 접촉 ×1.5만: 1.5로 나누면 작성 정수.
    expect(s5.every((amount) => Number.isInteger(amount / ZOMBIE_CONTACT_DAMAGE_MULTIPLIER))).toBe(true)
  }, LONG)

  it('5초 조회 줄 E19×10은 한꺼번에가 아니라 약 2초에 걸쳐 고르게 나오고, 하나도 빠지지 않는다', () => {
    const e19 = enemyTypeToCode('E19')
    let now = 0
    const times = []
    const origInto = enemyPool.spawnInto.bind(enemyPool)
    enemyPool.spawnInto = (out, src) => { if (src && enemyTypeToCode(src.type) === e19) times.push(now); return origInto(out, src) }
    try {
      runStageRuntimeProbe({ stageId: 'stage6', seed: 1, bot: { kind: 'IDLE' }, immortal: true, maxSec: 9, onFrame: ({ sec }) => { now = sec } })
    } finally { enemyPool.spawnInto = origInto }
    // 빈 화면 채우기(2026-12-16)는 빈 화면이 2초 이어진 7.0초부터 같은 종 E19를 더 부른다. 그 전까지가 작성 행의 몫이다.
    const row = times.filter((t) => t >= 4.9 && t < 6.95)
    expect(row).toHaveLength(10)
    expect(Math.min(...row)).toBeLessThan(5.2)
    // i번째 몸 = 5 + 2 × i / 10초 → 마지막 몸 6.8초 무렵(드레인 한 프레임 여유).
    expect(Math.max(...row)).toBeGreaterThan(6.6)
    expect(Math.max(...row)).toBeLessThan(7.2)
    // 0.5초 안에 4마리 이상 몰려 나오지 않는다(예전: 같은 프레임에 10마리 큐 → 4프레임 안에 전부).
    for (const t of row) expect(row.filter((u) => u >= t && u < t + 0.5).length).toBeLessThanOrEqual(3)
  }, LONG)
})

describe('플레이어 시작점 = 게임 시작점(getPlayerStartPosition)', () => {
  it('S8은 (0, −11)에서 시작해, 소품 충돌을 켜도 시계탑 안에 갇히지 않고 움직인다', () => {
    const at = []
    runStageRuntimeProbe({ stageId: 'stage8', seed: 1, bot: KITE4, immortal: true, maxSec: 3, playerCollidesProps: true,
      onFrame: ({ frame }) => { if (frame === 0 || frame === 179) at.push([playerPos.x, playerPos.z]) } })
    expect(Math.hypot(at[0][0], at[0][1] + 11)).toBeLessThan(0.2)
    expect(Math.hypot(at[1][0] - at[0][0], at[1][1] - at[0][1])).toBeGreaterThan(1)
  }, LONG)
  it('S4는 (0, 7)에서 시작한다', () => {
    let first = null
    runStageRuntimeProbe({ stageId: 'stage4', seed: 1, bot: { kind: 'IDLE' }, immortal: true, maxSec: 1,
      onFrame: ({ frame }) => { if (frame === 0) first = [playerPos.x, playerPos.z] } })
    expect(Math.hypot(first[0], first[1] - 7)).toBeLessThan(0.2)
  }, LONG)
})
