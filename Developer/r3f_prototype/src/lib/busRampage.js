// 버스 판(Terry 2026-12-12 「스테이지 8에 나오는 버스기사 아저씨 만들어 로자리를 태우고 필드를 쓸면서 좀비를 마구 치어 죽이는 판을 만들어,
// 배경은 좀비학교 마을이다」) — 시뮬레이션 정본. Level_Mini 소유.
//
// 구조(설계 리뷰 확정): 버스 판은 따로 도는 작은 장면이다. Rapier·Enemies·무기·applyEnemyHit 없음. 스토어 phase는 판 내내 'cleared'
// (Stage 3 레이서 iframe과 같다). 이 모듈이 판 전체를 돈다: 버스 운전, 좀비 스폰·걷기, 치기, 시간, 처치 수.
//  - 순수·결정적: Date.now/Math.random 없음. 시간 = 넘겨받은 dt의 합. 난수 = seed로 만든 내부 mulberry32.
//  - 스텝마다 할당 없음: 상태는 고정 크기 typed array, 처치 이벤트 버퍼는 재사용(eventCount).
//  - 엔진 모듈을 들이지 않는다. 정적 데이터만 읽는다(스7 보드·장애물, 이동 한계, 좀비 속도·타입 코드).
// 좌표·heading 규칙은 lib/villageBus.js와 같다: 앞 = (sin h, cos h), 오른쪽 = (cos h, −sin h), 화면 위 = −z. 1블록 = 4u.
// 점수: 처치 1마리 = 1점, killCap으로 클램프 — 점수만(골드·XP·드롭·미션 없음). 가산은 store finalizeDeferredStageResult가 한다.

import { EXPANSION_STAGES } from './expansionContent.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { ROAD_ZOMBIE_STATS, ROAD_ZOMBIE_TYPE, ROAD_ZOMBIE_TYPE_CODE } from './roadZombieRoster.js'
import { VILLAGE_TYPE_CODES, VILLAGE_ZOMBIE_STATS } from './villageZombieContent.js'
import { COAST_RUN_COLOR_COMBOS, COAST_RUN_ZOMBIE_SPEED, COAST_RUN_ZOMBIE_TYPE, COAST_RUN_ZOMBIE_TYPE_CODE } from './coastRunZombie.js'

// 두 값 모두 스테이지 데이터의 clearBonusRound에서 읽는다(expansionContent stage8 — 정본은 데이터 한 곳).
const BUS_RAMPAGE_SOURCE = Object.values(EXPANSION_STAGES).find((stage) => stage.clearBonusRound?.id === 'busRampage')
export const BUS_RAMPAGE_STAGE_ID = BUS_RAMPAGE_SOURCE?.id ?? null // 점수를 받는 스테이지(기사 컷) = 'stage8'
export const BUS_RAMPAGE_BOARD_ID = BUS_RAMPAGE_SOURCE?.clearBonusRound.boardStageId ?? null // 판이 도는 보드(학교 앞 마을) = 'stage7'

// 작은 버스(학원 승합차 크기 3.2u × 1.6u = 0.8 × 0.4블록). threemini가 모델 크기를 이 값에서 잰다.
export const RAMPAGE_BUS_HALF_WIDTH = 0.8
export const RAMPAGE_BUS_HALF_LENGTH = 1.6

export const BUS_RAMPAGE = Object.freeze({
  durationSec: 45,
  killCap: 300, // 점수 상한: Stage 8에 더해지는 보너스 = min(처치, 300). 처치 수 자체는 자르지 않는다.
  spawnBudget: 380, // 판 전체에서 나오는 몸(판이 마르지 않게 상한보다 크다). 처치 수의 정직한 최대값.
  poolCapacity: 150,
  // 버스: 고정 7u/s(1.75블록/s, 로사리 기본 3의 2.3배). 옷·카드·감속 무엇도 바꾸지 않는다.
  topSpeed: 7,
  accel: 10, // 0 → 7 0.7초
  coastDecel: 6, // 손 떼면 1.2초에 선다
  turnRate: 2.8, // rad/s(≈160°/s). 최고 속도 회전 반경 2.5u — 판 폭 안에서 유턴
  turnSpeedFloor: 0.6, // 스틱이 뒤를 가리키면 목표 속도 60%로 크게 돈다
  deadZone: 0.15,
  // 치기 판정(버스 몸 + 여유). 옆 여유를 넉넉히 — 옆구리를 스친 좀비도 죽는다. 좀비는 버스를 밀거나 막지 않는다.
  hitSidePad: 0.55, // 옆: 0.8 + 0.55 = 1.35u
  hitEndPad: 0.35, // 앞뒤: 1.6 + 0.35 = 1.95u
  // 날림(처치 이벤트 vx/vz): 범퍼 앞 1 : 옆 0.8, 세기 버스 속도 비례.
  knockMin: 4, knockMax: 10, knockSideWeight: 0.8,
  // 좀비 무리: 6~10마리, 보이는 사각형 밖으로 viewMargin + groupRadius 이상 떨어진 곳에 무리 중심.
  groupMin: 6, groupMax: 10, groupRadius: 1.2, groupIntervalSec: 0.2,
  viewMargin: 1,
  spawnDepth: 1, // 무리 중심이 보이는 가장자리 밖으로 더 들어가는 범위(0..spawnDepth u) — 가까울수록 처치가 끊기지 않는다
  zombieRadius: 0.25,
  // 살아 있는 목표: 0초 23 → 30초 47, 마지막 15초 47(가장 빽빽). 시험 봇 기준 보통 174~216, 잘하는 플레이는 대개 40초 넘어 300.
  aliveStart: 23, aliveEnd: 47, rampSec: 30,
  // 종 비율(2026-12-12 Terry 「버스에 치어죽는 좀비에 슬테라 코스트런 좀비도 다 넣어」, 리드 결정): RDZ 50% · 코스트런 30% · 마을 특수 20%.
  fodderShare: 0.5,
  coastRunShare: 0.3,
  // 출발: 마을 버스정류장 옆, 북쪽(학교 쪽)을 본다.
  start: Object.freeze({ x: 3, z: 11, heading: Math.PI }),
  // 갈아타기(2026-12-12 Terry 「이미 게임에 지나가는 노란버스도 스테이지에 배치해서 갈아탈 수 있게 만들어」):
  // 모는 버스 몸이 세워 둔 버스 몸에서 switchPadUnits(0.6u = 0.15블록) 안으로 들어오면 그 자리에서 바로 갈아탄다.
  // 갈아탄 뒤 switchCooldownSec(2초)가 지나고 두 버스가 한 번 떨어져야 다시 갈아탈 수 있다(닿은 채로 왔다 갔다 하지 않는다).
  switchPadUnits: 0.6,
  switchCooldownSec: 2,
  // 노란 학원 버스 주차 자리: 도로 A(학교 앞 차로 z −11u = −2.75블록) 서쪽, 동쪽(+x)을 본다. 출발점·노점과 멀다.
  parkedBus: Object.freeze({ x: -3, xBlocks: -0.75, z: -11, zBlocks: -2.75, heading: Math.PI / 2 }),
})

// 버스 두 대(판정 반크기 u). 0 = 초록 마을버스(처음 모는 버스, 3.2 × 1.6u = 0.8 × 0.4블록),
// 1 = Stage 7 노란 학원 버스 H07(스7 판정 그대로 4 × 2u = 1 × 0.5블록 — VillageBusModel이 이 상자 안에 들어간다).
const S7_BUS = EXPANSION_STAGES[BUS_RAMPAGE_BOARD_ID].busHazard
export const RAMPAGE_BUSES = Object.freeze([
  Object.freeze({ id: 'village', halfW: RAMPAGE_BUS_HALF_WIDTH, halfL: RAMPAGE_BUS_HALF_LENGTH }),
  Object.freeze({ id: 'school', halfW: S7_BUS.busWidthUnits / 2, halfL: S7_BUS.busLengthUnits / 2 }),
])

// 부서지는 노점(2026-12-12 Terry 「버스게임에 노점 3개정도 배치하고 버스가 받으면 뿌서지게 만들어」). 주인 없음(격노·난타 없음), 점수 없음.
// 하나는 스7 마을의 붕어빵 노점 자리 그대로(layout.breakables — 본편과 같은 자리·같은 모델), 둘은 버스 판에만 있는 붕어빵 리어카(스3·스6 모델).
// 리어카 사각형 = 스3·스6 리어카 콜라이더(0.8 × 1.25u)를 가로로 눕힌 것(yaw 0 = 카운터가 카메라 쪽 +z). 좌표는 장애물·출발 자리와 겹치지 않는다(테스트).
export const BUS_RAMPAGE_EXTRA_STALLS = Object.freeze([
  // 골목 서쪽(서쪽 화분 남쪽 2.2u — 버스가 그 사이로 지나간다)
  Object.freeze({ id: 'bus_s7_cart_west', model: 'classic', yaw: 0, x: -4.8, xBlocks: -1.2, z: 0.6, zBlocks: 0.15, halfX: 1.25, halfXBlocks: 0.3125, halfZ: 0.8, halfZBlocks: 0.2 }),
  // 골목 북동쪽(도로 A 가까이, 동쪽 화분 북쪽)
  Object.freeze({ id: 'bus_s7_cart_north', model: 'classic', yaw: 0, x: 3.6, xBlocks: 0.9, z: -7, zBlocks: -1.75, halfX: 1.25, halfXBlocks: 0.3125, halfZ: 0.8, halfZBlocks: 0.2 }),
])

// 판에 나오는 종. 밥줄 RDZ 50% + 코스트런 좀비(CRZ) 30% + 마을 특수 20%(그림용). E108(웅덩이 감속)·E112(치프)는 뺀다.
// 속도는 각 종 스탯 그대로(u/s), CRZ는 코스트런 건너기 속도(0.7~1.4) 안의 값.
// CRZ 코드는 enemyPool 코드가 아니다 — 풀 레이어가 아니라 CoastRunZombieLayer가 시뮬레이션에서 바로 그린다.
// CRZ는 몸마다 색 조합(피부 4 × 교복 6 = 24) 하나를 seed 난수로 받는다(zColor / eventColor).
export const RAMPAGE_FODDER = ROAD_ZOMBIE_TYPE
export const RAMPAGE_COAST_RUN = COAST_RUN_ZOMBIE_TYPE
export const RAMPAGE_SPECIALS = Object.freeze(['E107', 'E109', 'E110', 'E111'])
const COAST_RUN_INDEX = 1 + RAMPAGE_SPECIALS.length
const TYPE_CODES = Uint16Array.from([ROAD_ZOMBIE_TYPE_CODE, ...RAMPAGE_SPECIALS.map((id) => VILLAGE_TYPE_CODES[id]), COAST_RUN_ZOMBIE_TYPE_CODE])
const TYPE_SPEEDS = Float32Array.from([ROAD_ZOMBIE_STATS.speed, ...RAMPAGE_SPECIALS.map((id) => VILLAGE_ZOMBIE_STATS[id].speed), COAST_RUN_ZOMBIE_SPEED])
export const RAMPAGE_TYPE_CODES = TYPE_CODES

// ── 점수 ─────────────────────────────────────────────────────────────────────────────
export function clampBusRampageKills(value, cfg = BUS_RAMPAGE) {
  const kills = Number(value)
  if (!Number.isFinite(kills) || kills <= 0) return 0
  return Math.min(cfg.killCap, Math.floor(kills))
}
// HUD에 보이는 처치 수: 자르지 않는다(스폰 예산으로만 sanity 범위). 보너스는 rampageBonus·store finalize가 300으로 자른다.
export function clampRampageKillCount(value, cfg = BUS_RAMPAGE) {
  return clampBusRampageKills(value, { killCap: cfg.spawnBudget })
}
export function rampageBonus(kills, cfg = BUS_RAMPAGE) {
  return clampBusRampageKills(kills, cfg) // 1점 / 처치
}

// ── 보드(스7 정적 데이터에서) ─────────────────────────────────────────────────────────
// bounds = 버스 중심 이동 한계(= 로사리 이동 한계 그대로), obstacles = 고정 장애물 AABB(버스를 막는다, 좀비는 무시),
// stalls = 부서지는 노점 AABB(버스는 막지 않고 닿으면 부순다, 서 있는 동안 좀비를 막는다), parkedBus = 노란 학원 버스 주차 자세,
// spawnArea = 좀비가 설 수 있는 땅(맵 가장자리 0.4 안, 위는 학교 담장 선). 장면은 이 값만 넘긴다(숫자 중복 없음).
export function getRampageBoard(stageId = BUS_RAMPAGE_BOARD_ID) {
  const stage = EXPANSION_STAGES[stageId]
  const layout = stage.layout
  const box = (o) => Object.freeze({ x: o.xUnits, z: o.zUnits, halfX: o.halfXUnits, halfZ: o.halfZUnits })
  const edge = 0.4
  const villageStalls = (layout.breakables ?? []).map((o) => Object.freeze({ id: o.id, model: 'mascot', ...box(o) }))
  return Object.freeze({
    bounds: Object.freeze(getPlayerMovementBounds(stageId)),
    obstacles: Object.freeze((layout.obstacles ?? []).map(box)),
    stalls: Object.freeze([...villageStalls, ...(stageId === BUS_RAMPAGE_BOARD_ID ? BUS_RAMPAGE_EXTRA_STALLS : [])]),
    parkedBus: stageId === BUS_RAMPAGE_BOARD_ID ? BUS_RAMPAGE.parkedBus : null,
    spawnArea: Object.freeze({
      minX: -stage.mapHalfXUnits + edge, maxX: stage.mapHalfXUnits - edge,
      minZ: layout.zonesUnits?.schoolWall?.[1] ?? -stage.mapHalfZUnits + edge, maxZ: stage.mapHalfZUnits - edge,
    }),
  })
}

// ── 난수 ─────────────────────────────────────────────────────────────────────────────
function rand(sim) {
  sim.rng = (sim.rng + 0x6d2b79f5) >>> 0
  let t = sim.rng
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

// ── 생성 ─────────────────────────────────────────────────────────────────────────────
export function createRampageSim({ bounds, obstacles = [], stalls = [], parkedBus = null, spawnArea, seed = 1, start = BUS_RAMPAGE.start, cfg = BUS_RAMPAGE } = {}) {
  const n = cfg.poolCapacity
  const ns = stalls.length
  return {
    cfg, bounds, obstacles, stalls, spawnArea: spawnArea ?? bounds,
    rng: (seed >>> 0) || 1,
    // 버스(지금 모는 버스). drivenBus = RAMPAGE_BUSES 번호, busHalfW/L = 그 버스의 판정 반크기.
    busX: start.x, busZ: start.z, busHeading: start.heading, busSpeed: 0,
    drivenBus: 0, busHalfW: RAMPAGE_BUSES[0].halfW, busHalfL: RAMPAGE_BUSES[0].halfL,
    slideX: 0, slideZ: 0, // 정면으로 박혔을 때 미끄러지는 쪽(면에서 떨어지면 0)
    // 세워 둔 버스(처음엔 노란 학원 버스). 갈아타면 두 버스의 자세가 서로 바뀐다.
    hasParked: !!parkedBus,
    parkedX: parkedBus?.x ?? 0, parkedZ: parkedBus?.z ?? 0, parkedHeading: parkedBus?.heading ?? 0,
    switchArmed: true, switchCooldown: 0, switchCount: 0,
    busSwitched: 0, // 'bus-switch' 이벤트: 이번 스텝에 갈아탔으면 1
    switchX: 0, switchZ: 0, // 마지막 갈아탄 자리(두 버스 가운데)
    // 노점(고정 개수). stallBroken = 부서졌는가(판 동안 되돌아오지 않는다). stallHitVX/VZ = 부순 순간 버스 속도(파편 방향).
    stallBroken: new Uint8Array(ns), stallHitVX: new Float32Array(ns), stallHitVZ: new Float32Array(ns),
    // 'stall-break' 이벤트: 이번 스텝에 부서진 노점 번호(재사용 버퍼).
    stallBreakIndex: new Uint8Array(ns), stallBreakCount: 0, stallsBroken: 0,
    // 좀비(고정 크기)
    zx: new Float32Array(n), zz: new Float32Array(n), zh: new Float32Array(n), zSpeed: new Float32Array(n),
    zType: new Uint16Array(n), zAlive: new Uint8Array(n),
    zColor: new Uint8Array(n), // CRZ 색 조합 0..23(다른 종은 0, 쓰지 않는다)
    zSlide: new Int8Array(n), // 노점·세워 둔 버스에 수직으로 막혔을 때 면을 따라 미끄러지는 쪽(±1, 풀리면 0)
    aliveCount: 0,
    spawned: 0,
    kills: 0,
    elapsedSec: 0,
    remainingSec: cfg.durationSec,
    done: false,
    spawnCooldown: 0,
    // 이번 스텝 처치 이벤트(재사용 버퍼). vx/vz = 날림 속도(knockFlight는 방향만 쓴다).
    eventX: new Float32Array(n), eventZ: new Float32Array(n), eventType: new Uint16Array(n),
    eventVX: new Float32Array(n), eventVZ: new Float32Array(n),
    eventColor: new Uint8Array(n),
    eventCount: 0,
  }
}

// 지금 살아 있어야 할 마릿수.
export function rampageTargetAlive(elapsedSec, cfg = BUS_RAMPAGE) {
  if (!(elapsedSec >= 0) || elapsedSec >= cfg.durationSec) return 0
  return Math.round(cfg.aliveStart + (cfg.aliveEnd - cfg.aliveStart) * Math.min(1, elapsedSec / cfg.rampSec))
}

const TAU = Math.PI * 2
function wrapAngle(a) {
  let d = a % TAU
  if (d > Math.PI) d -= TAU
  else if (d < -Math.PI) d += TAU
  return d
}

// view = { centerX?, centerZ?, halfWidth, halfWidthFar?, up, down } — 실제 카메라에서 잰 보이는 사각형(중심 생략 = 버스).
// up = 화면 위(−z)로 보이는 거리, down = 아래(+z). 원근으로 위쪽이 더 넓으면 halfWidthFar를 같이 넘긴다(큰 쪽을 쓴다).
// 넓은 화면(데스크톱)에서 맵 전체가 보이면 무리는 맵 밖(보이는 사각형 밖)에서 걸어 들어온다.
let viewMinX = 0, viewMaxX = 0, viewMinZ = 0, viewMaxZ = 0
function readView(sim, view) {
  const cx = Number.isFinite(view?.centerX) ? view.centerX : sim.busX
  const cz = Number.isFinite(view?.centerZ) ? view.centerZ : sim.busZ
  const hw = Math.max(Number.isFinite(view?.halfWidth) ? view.halfWidth : 0, Number.isFinite(view?.halfWidthFar) ? view.halfWidthFar : 0)
  viewMinX = cx - hw; viewMaxX = cx + hw
  viewMinZ = cz - (Number.isFinite(view?.up) ? view.up : 0)
  viewMaxZ = cz + (Number.isFinite(view?.down) ? view.down : 0)
}
export function isInsideView(sim, view, x, z) {
  readView(sim, view)
  return x >= viewMinX && x <= viewMaxX && z >= viewMinZ && z <= viewMaxZ
}

// ── 장애물 밀어내기(원 vs AABB) ─────────────────────────────────────────────────────
let pushX = 0, pushZ = 0
// 원(x, z, r)을 상자 밖으로 미는 양을 pushX/pushZ에 더한다. 상자 = 가운데 (cx, cz), 축 a = (ca, −sa)(오른쪽) · b = (sa, ca)(앞),
// 반크기 ha × hb. 축 정렬 상자는 sa 0 · ca 1(ha = halfX, hb = halfZ). 할당 없음.
function addBoxPush(x, z, r, cx, cz, ca, sa, ha, hb) {
  const wx = x - cx, wz = z - cz
  const da = wx * ca - wz * sa, db = wx * sa + wz * ca
  const qa = Math.max(-ha, Math.min(ha, da)), qb = Math.max(-hb, Math.min(hb, db))
  const ea = da - qa, eb = db - qb
  const d = Math.hypot(ea, eb)
  if (d >= r) return
  let pa = 0, pb = 0
  if (d > 1e-6) { pa = (ea / d) * (r - d); pb = (eb / d) * (r - d) } else {
    // 중심이 상자 안: 가장 얕은 축으로 꺼낸다.
    const oa = ha - Math.abs(da) + r, ob = hb - Math.abs(db) + r
    if (oa < ob) pa = (da >= 0 ? 1 : -1) * oa
    else pb = (db >= 0 ? 1 : -1) * ob
  }
  pushX += pa * ca + pb * sa
  pushZ += -pa * sa + pb * ca
}
function circlePush(x, z, r, obstacles) {
  pushX = 0; pushZ = 0
  for (let i = 0; i < obstacles.length; i += 1) {
    const o = obstacles[i]
    addBoxPush(x, z, r, o.x, o.z, 1, 0, o.halfX, o.halfZ)
  }
}
// 맵(spawnArea) 안인가 · 맵 안으로 자르기.
const insideArea = (a, x, z) => x >= a.minX && x <= a.maxX && z >= a.minZ && z <= a.maxZ
const clampAreaX = (a, x) => Math.max(a.minX, Math.min(a.maxX, x))
const clampAreaZ = (a, z) => Math.max(a.minZ, Math.min(a.maxZ, z))
// 막힌 좀비 미끄러짐: 걷는 방향과 면 법선이 거의 나란할 때(버스 쪽 접선 성분 ≤ 20%) 자기 걸음의 80%만큼 면을 따라 간다.
const ZOMBIE_SLIDE_PERP = 0.2
const ZOMBIE_SLIDE_SHARE = 0.8
const ZOMBIE_SLIDE_REALIGN = 0.5 // 정한 쪽과 반대로 끄는 걸음이 이 비율을 넘으면 걸음 쪽으로 다시 맞춘다
// 좀비만 막는 것: 서 있는 노점 + 세워 둔 버스(pushX/pushZ에 더한다 — circlePush 뒤에 부르거나 먼저 0으로 둔다).
// blockCX/blockCZ = 이번에 가장 세게 민 상자의 가운데(미끄러질 쪽 = 그 면의 가까운 끝).
let blockCX = 0, blockCZ = 0
function addBlockerPush(sim, x, z, r) {
  const stalls = sim.stalls
  let best = 0
  for (let i = 0; i < stalls.length; i += 1) {
    if (sim.stallBroken[i]) continue
    const o = stalls[i]
    const bx = pushX, bz = pushZ
    addBoxPush(x, z, r, o.x, o.z, 1, 0, o.halfX, o.halfZ)
    const m = Math.abs(pushX - bx) + Math.abs(pushZ - bz)
    if (m > best) { best = m; blockCX = o.x; blockCZ = o.z }
  }
  if (sim.hasParked) {
    const p = RAMPAGE_BUSES[1 - sim.drivenBus]
    const bx = pushX, bz = pushZ
    addBoxPush(x, z, r, sim.parkedX, sim.parkedZ, Math.cos(sim.parkedHeading), Math.sin(sim.parkedHeading), p.halfW, p.halfL)
    const m = Math.abs(pushX - bx) + Math.abs(pushZ - bz)
    if (m > best) { blockCX = sim.parkedX; blockCZ = sim.parkedZ }
  }
}

// 돌린 사각형 둘이 겹치는가(분리축). 사각형 = 가운데, heading(앞 = (sin h, cos h)), 반폭 w(오른쪽 축), 반길이 l(앞 축). 할당 없음.
// 축 정렬 상자는 heading 0, w = halfX, l = halfZ. pad = B를 사방으로 늘리는 여유.
export function rampageRectsOverlap(ax, az, ah, aw, al, bx, bz, bh, bw, bl, pad = 0) {
  const sa = Math.sin(ah), ca = Math.cos(ah), sb = Math.sin(bh), cb = Math.cos(bh)
  const w2 = bw + pad, l2 = bl + pad
  const dx = bx - ax, dz = bz - az
  // 축 4개: A 오른쪽(ca, −sa) · A 앞(sa, ca) · B 오른쪽(cb, −sb) · B 앞(sb, cb)
  for (let k = 0; k < 4; k += 1) {
    const ux = k === 0 ? ca : k === 1 ? sa : k === 2 ? cb : sb
    const uz = k === 0 ? -sa : k === 1 ? ca : k === 2 ? -sb : cb
    const ra = aw * Math.abs(ca * ux - sa * uz) + al * Math.abs(sa * ux + ca * uz)
    const rb = w2 * Math.abs(cb * ux - sb * uz) + l2 * Math.abs(sb * ux + cb * uz)
    if (Math.abs(dx * ux + dz * uz) > ra + rb) return false
  }
  return true
}

// 버스 몸 = 원 3개(반지름 반폭, 앞·가운데·뒤). 밀어내기는 법선 성분만 없앤다 → 비스듬히 닿으면 면을 따라 미끄러진다.
// 정면으로 박아도 서지 않는다: 면에 막힌 이동량을 면을 따라(버스 앞쪽에 가까운 방향, 정확히 정면이면 맵 가운데 쪽) 돌려준다.
// 세워 둔 버스도 여기서 막는다(갈아탈 수 없는 동안). 노점은 버스를 막지 않는다(닿으면 부서진다).
function resolveBusObstacles(sim) {
  const obstacles = sim.obstacles
  if (!obstacles.length && !sim.hasParked) return
  const r = sim.busHalfW
  const off = sim.busHalfL - sim.busHalfW
  const fx = Math.sin(sim.busHeading), fz = Math.cos(sim.busHeading)
  const parked = sim.hasParked ? RAMPAGE_BUSES[1 - sim.drivenBus] : null
  const pc = Math.cos(sim.parkedHeading), ps = Math.sin(sim.parkedHeading)
  let totalX = 0, totalZ = 0
  for (let iter = 0; iter < 2; iter += 1) {
    for (let k = -1; k <= 1; k += 1) {
      const x = sim.busX + fx * off * k, z = sim.busZ + fz * off * k
      circlePush(x, z, r, obstacles)
      if (parked) addBoxPush(x, z, r, sim.parkedX, sim.parkedZ, pc, ps, parked.halfW, parked.halfL)
      sim.busX += pushX; sim.busZ += pushZ
      totalX += pushX; totalZ += pushZ
    }
  }
  const blocked = Math.hypot(totalX, totalZ)
  const nx = blocked > 1e-6 ? totalX / blocked : 0, nz = blocked > 1e-6 ? totalZ / blocked : 0
  if (blocked < 1e-6 || fx * nx + fz * nz > -0.2) { sim.slideX = 0; sim.slideZ = 0; return } // 비스듬히 닿았거나 안 닿았다
  let tx = -nz, tz = nx
  if (sim.slideX * tx + sim.slideZ * tz !== 0) {
    // 같은 면에 계속 박혀 있으면 처음 고른 쪽으로 계속 간다(좌우로 떨지 않는다).
    if (sim.slideX * tx + sim.slideZ * tz < 0) { tx = -tx; tz = -tz }
  } else {
    const along = tx * fx + tz * fz
    if (along < 0 || (Math.abs(along) < 0.05 && tx * -sim.busX + tz * -sim.busZ < 0)) { tx = -tx; tz = -tz }
  }
  // 그쪽이 이동 한계 밖이면(소품과 판 가장자리 사이 구석) 반대쪽으로 빠져나간다.
  const b = sim.bounds
  const cx = sim.busX + tx * blocked, cz = sim.busZ + tz * blocked
  if (cx < b.minX || cx > b.maxX || cz < b.minZ || cz > b.maxZ) { tx = -tx; tz = -tz }
  sim.slideX = tx; sim.slideZ = tz
  sim.busX += tx * blocked; sim.busZ += tz * blocked
}

// ── 스폰 ─────────────────────────────────────────────────────────────────────────────
function freeSlot(sim) {
  for (let i = 0; i < sim.zAlive.length; i += 1) if (!sim.zAlive[i]) return i
  return -1
}

// 무리 중심 고르기: 보이는 사각형 네 변 바깥(viewMargin + groupRadius). 맵 안 후보를 우선, 버스가 보는 쪽 변에 가중치 ×4.
let groupX = 0, groupZ = 0
function pickGroupCenter(sim) {
  const a = sim.spawnArea
  const off = sim.cfg.viewMargin + sim.cfg.groupRadius
  const depth = sim.cfg.spawnDepth
  const fx = Math.sin(sim.busHeading), fz = Math.cos(sim.busHeading)
  // 변: 0 위(−z) 1 아래(+z) 2 왼쪽(−x) 3 오른쪽(+x)
  const w0 = 1 + 3 * Math.max(0, -fz), w1 = 1 + 3 * Math.max(0, fz), w2 = 1 + 3 * Math.max(0, -fx), w3 = 1 + 3 * Math.max(0, fx)
  const lo0 = viewMinZ - off, lo1 = viewMaxZ + off, lo2 = viewMinX - off, lo3 = viewMaxX + off
  const ok0 = lo0 >= a.minZ, ok1 = lo1 <= a.maxZ
  // 옆 변은 보이는 z 범위와 맵 z 범위가 겹쳐야 한다.
  const sideZmin = Math.max(viewMinZ, a.minZ), sideZmax = Math.min(viewMaxZ, a.maxZ)
  const ok2 = lo2 >= a.minX && sideZmax > sideZmin, ok3 = lo3 <= a.maxX && sideZmax > sideZmin
  const total = (ok0 ? w0 : 0) + (ok1 ? w1 : 0) + (ok2 ? w2 : 0) + (ok3 ? w3 : 0)
  const totalAny = w0 + w1 + w2 + w3
  const inMap = total > 0
  const pick = rand(sim) * (inMap ? total : totalAny)
  const v0 = !inMap || ok0 ? w0 : 0, v1 = !inMap || ok1 ? w1 : 0, v2 = !inMap || ok2 ? w2 : 0
  const side = pick < v0 ? 0 : pick < v0 + v1 ? 1 : pick < v0 + v1 + v2 ? 2 : 3
  const u = rand(sim)
  if (side <= 1) {
    // 위·아래 변: 가로 위치는 맵 가로 안(맵 밖 대체면 보이는 폭 안).
    const minX = inMap ? a.minX : viewMinX, maxX = inMap ? a.maxX : viewMaxX
    groupX = minX + (maxX - minX) * u
    groupZ = side === 0 ? (inMap ? Math.max(a.minZ, lo0 - rand(sim) * depth) : lo0) : (inMap ? Math.min(a.maxZ, lo1 + rand(sim) * depth) : lo1)
  } else {
    const minZ = inMap ? sideZmin : viewMinZ, maxZ = inMap ? sideZmax : viewMaxZ
    groupZ = minZ + (maxZ - minZ) * u
    groupX = side === 2 ? (inMap ? Math.max(a.minX, lo2 - rand(sim) * depth) : lo2) : (inMap ? Math.min(a.maxX, lo3 + rand(sim) * depth) : lo3)
  }
}

function spawnGroup(sim, maxCount) {
  const cfg = sim.cfg
  const size = Math.min(maxCount, cfg.groupMin + Math.floor(rand(sim) * (cfg.groupMax - cfg.groupMin + 1)))
  pickGroupCenter(sim)
  let made = 0
  for (let m = 0; m < size; m += 1) {
    const slot = freeSlot(sim)
    if (slot < 0) break
    const ang = rand(sim) * TAU, rad = Math.sqrt(rand(sim)) * cfg.groupRadius
    let x = groupX + Math.cos(ang) * rad
    let z = groupZ + Math.sin(ang) * rad
    // 서 있는 노점·세워 둔 버스 안(또는 닿는 자리)은 버린다 — 밀어내면 맵 끝 노점(스7 붕어빵, 동쪽 경계까지)에서 맵 밖으로 밀려난다.
    pushX = 0; pushZ = 0
    addBlockerPush(sim, x, z, cfg.zombieRadius)
    if (pushX !== 0 || pushZ !== 0) continue
    circlePush(x, z, cfg.zombieRadius, sim.obstacles)
    const inArea = insideArea(sim.spawnArea, x, z)
    x += pushX; z += pushZ
    if (inArea) { x = clampAreaX(sim.spawnArea, x); z = clampAreaZ(sim.spawnArea, z) } // 소품이 맵 밖으로 밀어내지 않게
    if (x >= viewMinX && x <= viewMaxX && z >= viewMinZ && z <= viewMaxZ) continue // 밀려서 보이는 곳으로 들어오면 버린다
    const pick = rand(sim)
    const type = pick < cfg.fodderShare ? 0
      : pick < cfg.fodderShare + (cfg.coastRunShare ?? 0) ? COAST_RUN_INDEX
        : 1 + Math.min(RAMPAGE_SPECIALS.length - 1, Math.floor(rand(sim) * RAMPAGE_SPECIALS.length))
    sim.zColor[slot] = type === COAST_RUN_INDEX ? Math.min(COAST_RUN_COLOR_COMBOS - 1, Math.floor(rand(sim) * COAST_RUN_COLOR_COMBOS)) : 0
    sim.zx[slot] = x; sim.zz[slot] = z
    sim.zSlide[slot] = 0
    sim.zh[slot] = Math.atan2(sim.busX - x, sim.busZ - z)
    sim.zType[slot] = TYPE_CODES[type]
    sim.zSpeed[slot] = TYPE_SPEEDS[type]
    sim.zAlive[slot] = 1
    sim.aliveCount += 1
    sim.spawned += 1
    made += 1
  }
  return made
}

// ── 갈아타기 · 노점 ──────────────────────────────────────────────────────────────────
// 모는 버스 몸이 세워 둔 버스 몸에서 switchPadUnits 안이면(겹침 포함) 그 자리에서 갈아탄다: 두 버스의 자세(x, z, heading)를 맞바꾸고
// 속도는 그대로(최고 속도 7u/s도 그대로). 갈아탄 뒤에는 쿨다운이 끝나고 두 버스가 한 번 떨어져야 다시 무장된다 — 그동안 세워 둔 버스는 막는다.
// 반환 = 이번 스텝에 갈아탔는가.
function stepBusSwitch(sim, step) {
  const cfg = sim.cfg
  sim.switchCooldown = Math.max(0, sim.switchCooldown - step)
  const parked = RAMPAGE_BUSES[1 - sim.drivenBus]
  const touching = rampageRectsOverlap(sim.busX, sim.busZ, sim.busHeading, sim.busHalfW, sim.busHalfL,
    sim.parkedX, sim.parkedZ, sim.parkedHeading, parked.halfW, parked.halfL, cfg.switchPadUnits ?? 0.6)
  if (!touching) {
    if (sim.switchCooldown <= 0) sim.switchArmed = true
    return false
  }
  if (!sim.switchArmed) return false
  breakStalls(sim) // 내리는 버스가 이번 스텝 마지막 움직임으로 닿은 노점도 부순다(갈아탄 뒤에는 새 버스로 한 번 더 본다)
  const x = sim.busX, z = sim.busZ, h = sim.busHeading
  sim.switchX = (x + sim.parkedX) / 2; sim.switchZ = (z + sim.parkedZ) / 2
  sim.busX = sim.parkedX; sim.busZ = sim.parkedZ; sim.busHeading = sim.parkedHeading
  sim.parkedX = x; sim.parkedZ = z; sim.parkedHeading = h
  sim.drivenBus = 1 - sim.drivenBus
  sim.busHalfW = RAMPAGE_BUSES[sim.drivenBus].halfW; sim.busHalfL = RAMPAGE_BUSES[sim.drivenBus].halfL
  sim.slideX = 0; sim.slideZ = 0
  sim.switchArmed = false
  sim.switchCooldown = cfg.switchCooldownSec ?? 2
  sim.switchCount += 1
  sim.busSwitched = 1
  return true
}

// 모는 버스 몸(여유 없음)이 서 있는 노점 사각형에 닿으면 그 자리에서 부서진다. 버스는 막히지도 느려지지도 않는다. 점수 없음.
function breakStalls(sim) {
  const stalls = sim.stalls
  for (let i = 0; i < stalls.length; i += 1) {
    if (sim.stallBroken[i]) continue
    const o = stalls[i]
    if (!rampageRectsOverlap(sim.busX, sim.busZ, sim.busHeading, sim.busHalfW, sim.busHalfL, o.x, o.z, 0, o.halfX, o.halfZ)) continue
    sim.stallBroken[i] = 1
    sim.stallsBroken += 1
    sim.stallHitVX[i] = Math.sin(sim.busHeading) * sim.busSpeed
    sim.stallHitVZ[i] = Math.cos(sim.busHeading) * sim.busSpeed
    sim.stallBreakIndex[sim.stallBreakCount] = i
    sim.stallBreakCount += 1
  }
}

// ── 스텝 ─────────────────────────────────────────────────────────────────────────────
// input = 조이스틱 { x, z }(월드 축, 길이 0..1): 방향 = 가고 싶은 쪽, 길이 = 액셀. dt = 이번 프레임 시뮬레이션 시간(초).
// 반환 = sim(같은 객체). 이번 스텝 사건: 처치 sim.eventCount개(event* 버퍼), 'stall-break' sim.stallBreakCount개(stallBreakIndex),
// 'bus-switch' sim.busSwitched(0/1, 자리 switchX/Z). 셋 다 스텝마다 다시 쓴다.
export function stepRampageSim(sim, input, dt, view) {
  sim.eventCount = 0
  sim.stallBreakCount = 0
  sim.busSwitched = 0
  if (sim.done) return sim
  const cfg = sim.cfg
  const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1, sim.remainingSec) : 0
  if (step <= 0) return sim
  sim.elapsedSec += step
  sim.remainingSec = Math.max(0, cfg.durationSec - sim.elapsedSec)

  // 버스 운전: heading은 turnRate로만 돌고, 속도는 늘 heading 쪽(옆으로 미끄러지지 않는다).
  const ix = Number.isFinite(input?.x) ? input.x : 0
  const iz = Number.isFinite(input?.z) ? input.z : 0
  const mag = Math.min(1, Math.hypot(ix, iz))
  let target = 0
  if (mag > cfg.deadZone) {
    const diff = wrapAngle(Math.atan2(ix, iz) - sim.busHeading)
    const maxTurn = cfg.turnRate * step
    sim.busHeading = wrapAngle(sim.busHeading + Math.max(-maxTurn, Math.min(maxTurn, diff)))
    target = mag * cfg.topSpeed * (cfg.turnSpeedFloor + (1 - cfg.turnSpeedFloor) * Math.max(0, Math.cos(diff)))
  }
  sim.busSpeed = target > sim.busSpeed ? Math.min(target, sim.busSpeed + cfg.accel * step) : Math.max(target, sim.busSpeed - cfg.coastDecel * step)
  let prevX = sim.busX, prevZ = sim.busZ
  sim.busX += Math.sin(sim.busHeading) * sim.busSpeed * step
  sim.busZ += Math.cos(sim.busHeading) * sim.busSpeed * step
  if (sim.hasParked && stepBusSwitch(sim, step)) { prevX = sim.busX; prevZ = sim.busZ } // 갈아탄 스텝: 치기 상자를 늘리지 않는다
  resolveBusObstacles(sim)
  const b = sim.bounds
  // 큰 버스(노란 학원 버스)는 반길이 차이만큼 안쪽에서 멈춘다 — 코끝이 마을버스보다 맵 끝(북쪽 학교 담장 띠)으로 더 들어가지 않는다.
  const edge = Math.max(0, sim.busHalfL - RAMPAGE_BUSES[0].halfL)
  sim.busX = Math.max(b.minX + edge, Math.min(b.maxX - edge, sim.busX))
  sim.busZ = Math.max(b.minZ + edge, Math.min(b.maxZ - edge, sim.busZ))
  const fx = Math.sin(sim.busHeading), fz = Math.cos(sim.busHeading)
  breakStalls(sim)

  // 스폰(보이는 사각형 밖, 예산 안).
  readView(sim, view)
  sim.spawnCooldown -= step
  const want = rampageTargetAlive(sim.elapsedSec, cfg)
  while (sim.spawnCooldown <= 0 && sim.spawned < cfg.spawnBudget && sim.aliveCount + cfg.groupMin <= want) {
    const made = spawnGroup(sim, Math.min(cfg.spawnBudget - sim.spawned, want - sim.aliveCount))
    sim.spawnCooldown += sim.elapsedSec < cfg.groupIntervalSec * 2 ? 0 : cfg.groupIntervalSec // 첫 무리들은 한 번에
    if (made === 0) break
  }
  if (sim.spawnCooldown < 0) sim.spawnCooldown = 0

  // 치기 판정 박스 = 버스 몸 + 여유 + 이번 스텝 이동량(현재 heading 축).
  const moved = Math.hypot(sim.busX - prevX, sim.busZ - prevZ)
  const cx = (sim.busX + prevX) / 2, cz = (sim.busZ + prevZ) / 2
  const halfW = sim.busHalfW + cfg.hitSidePad
  const halfL = sim.busHalfL + cfg.hitEndPad + moved / 2
  const knock = cfg.knockMin + (cfg.knockMax - cfg.knockMin) * Math.min(1, sim.busSpeed / cfg.topSpeed)

  const zx = sim.zx, zz = sim.zz
  for (let i = 0; i < zx.length; i += 1) {
    if (!sim.zAlive[i]) continue
    // 걷기: 버스 쪽으로, 자기 속도. 피해 없음, 버스를 밀지 않는다.
    const dx = sim.busX - zx[i], dz = sim.busZ - zz[i]
    const d = Math.hypot(dx, dz)
    if (d > 1e-6) {
      const s = sim.zSpeed[i] * step
      zx[i] += (dx / d) * s; zz[i] += (dz / d) * s
      sim.zh[i] = Math.atan2(dx, dz)
    }
    // 좀비는 고정 장애물을 무시한다(작은 소품뿐 — 막히면 버스 반대편에 끼어 판이 멈춘다). 스폰 자리만 소품 밖으로 뺀다.
    // 서 있는 노점과 세워 둔 버스는 뚫고 지나가지 못한다(밀려 나와 면을 따라 돈다). 부서진 노점은 막지 않는다.
    // 거의 수직으로 면에 박히면(버스가 면 바로 너머) 밀어내기만으로는 영영 서 있으므로 면을 따라 조금 미끄러진다
    // (버스 쪽 성분이 있으면 그쪽, 없으면 맵 가운데 쪽). 맵 안에 있던 좀비는 밀려도 맵(spawnArea) 밖으로 나가지 않는다.
    pushX = 0; pushZ = 0
    addBlockerPush(sim, zx[i], zz[i], cfg.zombieRadius)
    const pl = Math.hypot(pushX, pushZ)
    if (pl > 1e-9) {
      const wasIn = insideArea(sim.spawnArea, zx[i], zz[i])
      const tx = -pushZ / pl, tz = pushX / pl
      const walkT = d > 1e-6 ? (tx * dx + tz * dz) / d : 0 // 자기 걸음의 접선 성분(걸음 대비 −1..1)
      // 쪽은 수직으로 막힌 순간(|walkT| ≤ 0.2) 맵 가운데 쪽으로 정해 지킨다(버스가 정확히 맞은편이면 '버스 쪽' 부호가 스텝마다 뒤집혀
      // 제자리에서 떤다). 버스가 움직여 자기 걸음이 정한 쪽과 반대로 걸음의 절반 넘게 끌면 그 걸음 쪽으로 다시 맞춘다
      // (0.8 미끄러짐과 걸음이 맞서 멈추지 않게). 맞추는 문턱(0.5)이 정하는 문턱(0.2)보다 커서 면 가운데에서 왔다 갔다 하지 않는다.
      if (!sim.zSlide[i]) { if (Math.abs(walkT) <= ZOMBIE_SLIDE_PERP) sim.zSlide[i] = tx * (zx[i] - blockCX) + tz * (zz[i] - blockCZ) >= 0 ? 1 : -1 }
      else if (walkT * sim.zSlide[i] < -ZOMBIE_SLIDE_REALIGN) sim.zSlide[i] = walkT > 0 ? 1 : -1
      const slide = sim.zSlide[i] * sim.zSpeed[i] * step * ZOMBIE_SLIDE_SHARE
      zx[i] += pushX + tx * slide; zz[i] += pushZ + tz * slide
      // 맵 안에 있던 좀비는 밀려도 맵 밖으로 나가지 않는다. 맵 밖에서 걸어 들어오다 스7 노점(사각형이 맵 끝 0.4u 밖까지)의 바깥 면에
      // 닿은 몸은 자르지 않는다 — 자르면 노점 몸 안으로 순간이동한다. 그 몸은 위 미끄러짐으로 면 끝까지 가서 빠져나온다(멈추지 않는다).
      if (wasIn) { zx[i] = clampAreaX(sim.spawnArea, zx[i]); zz[i] = clampAreaZ(sim.spawnArea, zz[i]) }
    } else sim.zSlide[i] = 0
    // 치기.
    const rx = zx[i] - cx, rz = zz[i] - cz
    const side = rx * fz - rz * fx
    if (Math.abs(side) > halfW || Math.abs(rx * fx + rz * fz) > halfL) continue
    sim.zAlive[i] = 0
    sim.aliveCount -= 1
    sim.kills += 1
    const sgn = side >= 0 ? 1 : -1
    let kx = fx + fz * sgn * cfg.knockSideWeight, kz = fz - fx * sgn * cfg.knockSideWeight
    const kl = Math.hypot(kx, kz) || 1
    kx /= kl; kz /= kl
    const e = sim.eventCount
    sim.eventX[e] = zx[i]; sim.eventZ[e] = zz[i]; sim.eventType[e] = sim.zType[i]
    sim.eventVX[e] = kx * knock; sim.eventVZ[e] = kz * knock
    sim.eventColor[e] = sim.zColor[i]
    sim.eventCount = e + 1
  }

  if (sim.remainingSec <= 0) sim.done = true
  return sim
}
