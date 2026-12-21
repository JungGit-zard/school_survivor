// 마을버스 판 장면(Terry 2026-12-12 「버스기사 아저씨가 로자리를 태우고 필드를 쓸면서 좀비를 마구 치어 죽이는 판, 배경은 좀비학교 마을」, threemini).
// 따로 도는 작은 장면: Rapier·Enemies·무기 없음. 규칙·스폰·치기·시간은 lib/busRampage.js(Level_Mini)의 순수 시뮬레이션이 전부 한다.
// 스토어 phase는 판 내내 'cleared'로 남는다 — 그래서 이 장면은 usePlayingFrame이 아니라 store.busRampage.active로 돈다.
//
// 이 장면이 하는 일:
//  - Stage 7 「학교 앞 마을」 바닥·환경을 명시 id 'stage7'로 그린다(store.currentStageId는 'stage8' 그대로) + Stage 7 조명.
//  - 조이스틱(refs.joystickDir) / 키보드(keyboardInput.moveKeys) — 플레이어와 같은 입력 — 을 고정 스텝(1/60초)으로 시뮬레이션에 넣는다.
//  - 버스(RampageBus)를 시뮬레이션 자세에 그리고, 지금 판의 로자리(같은 외형·같은 옷, PlayerVisual)를 태운다.
//  - 좀비는 게임 본편과 똑같은 그림으로: 시뮬레이션의 살아 있는 몸을 전역 enemyPool 슬롯에 옮겨 적고, 본편 풀 레이어
//    (ZombieInstanceLayer · ExpansionZombieInstanceLayer · MiniZombieLayer — 다시 마운트하지 않는다)가 그린다.
//    걷기 애니메이션 시계(spawnTimer)·방향(yaw)도 여기서 쓴다. 판이 시작될 때 풀을 비우고, 끝나면(언마운트) 우리 몸을 거둔다.
//    예외: 코스트런 좀비(CRZ, 2026-12-12)는 enemyPool 종이 아니다 — CoastRunZombieLayer가 시뮬레이션 슬롯과 전용 날림 풀에서 바로 그린다.
//  - 처치 이벤트마다 '치여 날아가 펑'(knockFlightDeath, 이 장면 전용 풀 48칸·퍼프 288칸 — 꽉 차면 가장 오래된 몸이 일찍 터져 자리를
//    내준다) + 버스 덜컹(impactAt) + 효과음(playBusRampageHits). 피해 숫자·화면 흔들림 없음.
//  - 카메라: 본편과 같은 높이·각도·줌(줌은 건드리지 않는다 — 본편 Game이 정한 값 그대로), 버스 진행 방향으로 최대 1.5u 앞을 부드럽게
//    더 보여 준다. 실제 카메라에서 바닥에 보이는 사각형을 재서 시뮬레이션 view(화면 밖 스폰)와 refs.screenBounds(풀 레이어 컬링)에 쓴다.
//    풀 레이어는 refs.playerPos와의 거리로 세부 단계를 고르므로 판 동안 playerPos = 버스 위치(언마운트 때 원래 값으로 되돌린다).
//  - 스토어: reportBusRampage({ kills, remainingSec })는 값이 바뀔 때만(남은 초는 올림 정수), finishBusRampage()는 sim.done 때 한 번.
//  - 소리: lib/busRampageAudio.js만 부른다.
//  - 노점 3개(2026-12-12): BusRampageStalls가 sim.stalls를 그리고 부서짐(파편·붕어빵·먼지)을 맞춘다. 부순 프레임에 노점 부서짐 소리 + 버스 덜컹.
//  - 노란 학원 버스(2026-12-12): 세워 둔 버스와 모는 버스를 sim.drivenBus로 갈라 그린다(RampageBus = 0, RampageYellowBus = 1). 기사는 두 버스에
//    다 마운트돼 있고 모는 버스에서만 보인다. 로자리는 하나(riderRef)만 있고 모는 버스의 자리로 따라간다. 갈아탄 프레임에 문 소리 + 연기 한 번.
//    카메라는 늘 모는 버스(sim.bus*)를 따라간다(줌 그대로).
// 매 프레임 할당 없음. 이 장면의 useFrame은 우선순위 −1(풀 레이어보다 먼저). 판 동안 본편 Game 카메라 추적은 쉰다(Game.jsx).
// 마운트: 기사 제안 컷이 떠 있는 동안 숨김·정지로 미리 마운트(환경·셰이더를 컷 뒤에서) → store.busRampage가 켜지면 보이고 시작.
// 끝난 판에 다시 마운트되면(결과 → 상점 → 돌아오기) 소리·초기화 없이 종점 자세만 보인다. playerPos는 되돌리지 않는다(새 판이 스스로 정한다).
import { Suspense, useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import RampageBus, { RAMPAGE_BUS_IMPACT, RAMPAGE_BUS_RIDER_SLOT } from './RampageBus.jsx'
import RampageYellowBus, { YELLOW_BUS_RIDER_SLOT } from './RampageYellowBus.jsx'
import BusRampageStalls from './BusRampageStalls.jsx'
import { FloorVisual } from './Floor.jsx'
import { PlayerVisual, loadSavedPlayerAppearance } from './Player.jsx'
import KnockFlightDeathLayer from './KnockFlightDeathLayer.jsx'
import CoastRunZombieLayer from './CoastRunZombieLayer.jsx'
import { COAST_RUN_PALETTES, COAST_RUN_ZOMBIE_TYPE_CODE } from '../lib/coastRunZombie.js'
import { ENEMY_SIZE_MULTIPLIER, ENEMY_STATS } from './Enemy.jsx'
import { ZOMBIE_PALETTE } from './ZombieMesh.jsx'
import { crowdPalette } from '../lib/crowdPalette.js'
import { createKnockFlightPool, resetKnockFlightPool, spawnKnockFlightDeath } from '../lib/knockFlightDeath.js'
import { BUS_RAMPAGE, BUS_RAMPAGE_BOARD_ID, RAMPAGE_BUS_HALF_LENGTH, RAMPAGE_BUS_HALF_WIDTH, RAMPAGE_FODDER, createRampageSim, getRampageBoard, stepRampageSim } from '../lib/busRampage.js'
import { enemyPool, joystickDir, playerPos, screenBounds } from '../lib/refs.js'
import { moveKeys } from '../lib/keyboardInput.js'
import { enemyTypeFromCode } from '../lib/enemyEntityPool.js'
import { resolvePlayerOutfitId } from '../lib/playerV9Outfits.js'
import { EXPANSION_STAGE_VISUALS } from '../lib/expansionVisuals.js'
import { GAME_CAMERA_BACK, GAME_CAMERA_HEIGHT, getStageCameraEndReveal } from '../lib/gameCameraFraming.js'
import { getStageBounds } from '../lib/stageConfig.js'
import { useGameStore } from '../store/useGameStore.js'
import { skipMatrixWhenHidden } from '../lib/hiddenSubtree.js'
import {
  playBusRampageBusSwitch, playBusRampageHits, playBusRampageStallSmash, setBusRampageEngine, startBusRampageAudio, stopBusRampageAudio,
} from '../lib/busRampageAudio.js'

export const BUS_RAMPAGE_FIXED_STEP = 1 / 60
const MAX_STEPS_PER_FRAME = 6
export const BUS_RAMPAGE_LOOK_AHEAD = 1.5 // u, 최고 속도일 때 진행 방향으로 더 보여 주는 거리
const LOOK_AHEAD_FOLLOW = 3 // 1/s
// '치여 날아가 펑' 전용 풀: 한 프레임에 10마리 넘게 치여도 모자라지 않게 본편(24)의 두 배. 꽉 차면 가장 오래된 몸이 일찍 터진다.
export const BUS_RAMPAGE_FLIGHT_CAPACITY = 48
export const BUS_RAMPAGE_PUFF_CAPACITY = 288
export const busRampageFlightPool = createKnockFlightPool(BUS_RAMPAGE_FLIGHT_CAPACITY, BUS_RAMPAGE_PUFF_CAPACITY)
// 코스트런 좀비(CRZ) 전용 날림 풀: 같은 운동 규칙, 그림은 CoastRunZombieLayer가 원본 몸으로(크기 같음).
export const busRampageCoastRunFlightPool = createKnockFlightPool(BUS_RAMPAGE_FLIGHT_CAPACITY, BUS_RAMPAGE_PUFF_CAPACITY)
const NO_POP = () => {} // 버스 판에서는 터진 자리에 정화 학생을 앉히지 않는다(수백 명이 쌓인다)

const STILL = { current: false }
const STAGE7 = BUS_RAMPAGE_BOARD_ID
// 판 보드(정적 데이터 — 판마다 같다). 노점 그림 층이 같은 stalls 배열로 모델을 한 번 짓는다.
const BOARD = getRampageBoard(STAGE7)

// 풀 몸 크기(본편 Enemies 스폰과 같은 식) · 날아가는 몸 크기(knockFlight 기본 0.333 = 보통 크기).
const visualScaleOf = (type) => (ENEMY_STATS[type]?.scale ?? 1) * ENEMY_SIZE_MULTIPLIER
const flightScaleOf = (type) => visualScaleOf(type) * 0.333 // 본편 Enemies 처치 큐와 같은 식(enemyPool.visualScale × 0.333)

// ── 보이는 바닥 사각형(할당 없음) ───────────────────────────────────────────────
const _ndc = new THREE.Vector3()
const _dir = new THREE.Vector3()
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
/** 실제 카메라에서 바닥(y 0)에 보이는 영역을 감싸는 사각형을 out { minX, maxX, minZ, maxZ }에 쓴다. 지평선 위 모서리는 far로 자른다. */
export function measureGroundView(camera, out) {
  let minX = Infinity; let maxX = -Infinity; let minZ = Infinity; let maxZ = -Infinity
  const o = camera.position
  for (let i = 0; i < 4; i += 1) {
    _ndc.set(CORNERS[i][0], CORNERS[i][1], 0.5).unproject(camera)
    _dir.copy(_ndc).sub(o)
    const t = _dir.y < -1e-6 ? -o.y / _dir.y : camera.far
    const x = o.x + _dir.x * t; const z = o.z + _dir.z * t
    if (x < minX) minX = x; if (x > maxX) maxX = x
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z
  }
  out.minX = minX; out.maxX = maxX; out.minZ = minZ; out.maxZ = maxZ
  return out
}

// 조이스틱 우선, 없으면 키보드(플레이어와 같은 규칙). 월드 축, 길이 ≤ 1.
function readInput(out) {
  if (joystickDir.active) { out.x = joystickDir.x; out.z = joystickDir.z }
  else { out.x = (moveKeys.right ? 1 : 0) - (moveKeys.left ? 1 : 0); out.z = (moveKeys.down ? 1 : 0) - (moveKeys.up ? 1 : 0) }
  const len = Math.hypot(out.x, out.z)
  if (len > 1) { out.x /= len; out.z /= len }
  return out
}

function createRunner() {
  const board = BOARD
  const seed = ((performance.now() * 1000) >>> 0) || 1
  const sim = createRampageSim({ bounds: board.bounds, obstacles: board.obstacles, stalls: board.stalls, parkedBus: board.parkedBus, spawnArea: board.spawnArea, seed })
  const n = sim.zAlive.length
  return {
    sim,
    acc: 0,
    input: { x: 0, z: 0 },
    view: { centerX: sim.busX, centerZ: sim.busZ, halfWidth: 6, up: 8, down: 6 },
    ground: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 },
    // 시뮬레이션 슬롯 → enemyPool 슬롯
    poolIndex: new Int16Array(n).fill(-1),
    poolGen: new Int32Array(n),
    handle: { index: -1, generation: 0 },
    spawnSource: { type: RAMPAGE_FODDER, x: 0, y: 0, z: 0, yaw: 0, hp: 1, maxHp: 1, visualScale: 1, spawnTimer: 0 },
    // 카메라
    focus: new THREE.Vector3(sim.busX, 0, sim.busZ),
    lookAhead: 0,
    cameraReady: false,
    // 버스 연출(지금 모는 버스 값). 버스마다(0 초록 · 1 노랑): 모는 버스만 속도·조향·충격·기사를 받고, 세워 둔 버스는 0.
    speedRef: { current: 0 },
    steerRef: { current: 0 },
    impactRef: { current: null },
    bus: [0, 1].map((i) => ({ speed: { current: 0 }, steer: { current: 0 }, impact: { current: null }, active: { current: i === 0 } })),
    prevHeading: sim.busHeading,
    prevDriven: 0,
    riderT: 0,
    // 스토어·소리 보고
    reportedKills: -1,
    reportedSec: -1,
    started: false, // 판이 실제로 켜졌는가(store.busRampage.active를 처음 본 프레임)
    viewReady: false, // 첫 스텝 전에 실제 카메라로 view를 쟀는가
    finished: false,
    audioStopped: false,
    engineLevel: -1,
  }
}

// 판이 끝난 뒤 화면이 다시 마운트돼도(결과 → 상점·미션 → 돌아오기) 같은 판을 이어 보여 주려고 마지막 러너를 모듈에 둔다(같은 gameKey일 때만).
// 끝난 판은 다시 시작하지 않는다: 소리·풀 초기화·시뮬레이션 없음, 종점 자세 그대로.
let retainedRunner = null // { key, runner }
export function _resetBusRampageSceneForTests() { retainedRunner = null }

/**
 * 마운트·판 시작 규칙(순수에 가깝게 분리 — 테스트 대상).
 *  - store.busRampage가 없으면(기사 제안 컷이 떠 있는 동안) 아무것도 하지 않는다(장면은 숨김·정지, 본편이 카메라를 갖는다).
 *  - 판이 active인데 이 러너가 아직 시작 전이면: 풀 비우기 · 날림 풀 비우기 · 소리 시작 → started.
 *  - 판이 active가 아닌데(끝난 판에 새로 마운트) 시작 전이면: 끝난 것으로 표시만 한다(소리·초기화 없음).
 * 반환 = 이번 호출에서 판을 시작했는가.
 */
export function beginBusRampageIfNeeded(r, round, key, hooks = DEFAULT_BEGIN_HOOKS) {
  if (!round || r.started) return false
  r.started = true
  if (round.active && !round.done) {
    hooks.resetPool()
    hooks.resetFlights()
    hooks.startAudio()
    retainedRunner = { key, runner: r }
    return true
  }
  r.finished = true
  r.audioStopped = true
  return false
}
const DEFAULT_BEGIN_HOOKS = Object.freeze({
  resetPool: () => enemyPool.reset(), // Stage 8에 남은 몸을 비운다(판은 이미 끝났다 — phase 'cleared')
  resetFlights: () => { resetKnockFlightPool(busRampageFlightPool); resetKnockFlightPool(busRampageCoastRunFlightPool) },
  startAudio: () => startBusRampageAudio(),
})
/** 마운트 때 쓸 러너: 같은 gameKey의 끝난(또는 진행 중) 판이 남아 있으면 그것, 아니면 새 러너. */
export function runnerForMount(key) {
  return retainedRunner?.key === key ? retainedRunner.runner : createRunner()
}

// 시뮬레이션의 살아 있는 몸을 enemyPool에 옮겨 적는다(본편 풀 레이어가 같은 그림으로 그린다). 할당 없음.
function syncZombiesToPool(r, dtMs) {
  const { sim, poolIndex, poolGen, handle, spawnSource } = r
  const n = sim.zAlive.length
  for (let i = 0; i < n; i += 1) {
    const alive = sim.zAlive[i] === 1
    let idx = poolIndex[i]
    if (idx >= 0 && (!alive || enemyPool.type[idx] !== sim.zType[i] || !enemyPool.isIndexGenerationAlive(idx, poolGen[i]))) {
      if (enemyPool.isIndexGenerationAlive(idx, poolGen[i])) enemyPool.despawnIndex(idx, poolGen[i])
      poolIndex[i] = -1; idx = -1
    }
    if (!alive || sim.zType[i] === COAST_RUN_ZOMBIE_TYPE_CODE) continue // CRZ는 풀이 아니라 CoastRunZombieLayer가 그린다
    if (idx < 0) {
      const type = enemyTypeFromCode(sim.zType[i])
      if (!type) continue
      spawnSource.type = type
      spawnSource.x = sim.zx[i]; spawnSource.z = sim.zz[i]; spawnSource.yaw = sim.zh[i]
      spawnSource.visualScale = visualScaleOf(type)
      if (!enemyPool.spawnInto(handle, spawnSource)) continue
      poolIndex[i] = idx = handle.index
      poolGen[i] = handle.generation
      continue // 첫 프레임은 스폰 연기부터(spawnTimer 0)
    }
    enemyPool.posX[idx] = sim.zx[i]
    enemyPool.posZ[idx] = sim.zz[i]
    enemyPool.yaw[idx] = sim.zh[i]
    enemyPool.spawnTimer[idx] += dtMs
  }
}
function releasePoolSlots(r) {
  const { poolIndex, poolGen } = r
  for (let i = 0; i < poolIndex.length; i += 1) {
    const idx = poolIndex[i]
    if (idx >= 0 && enemyPool.isIndexGenerationAlive(idx, poolGen[i])) enemyPool.despawnIndex(idx, poolGen[i])
    poolIndex[i] = -1
  }
}

// 날아가는 몸이 버스 안(유리 지붕·창 너머)에 보이지 않게: 시작점 = 이벤트 자리에서 날림 방향으로 버스 몸 상자 밖까지 민 곳(+여유),
// 속도 = 날림 + 버스 속도(버스가 날아가는 몸을 따라잡아 실내로 들어오지 않게).
export const BUS_RAMPAGE_FLIGHT_CLEARANCE = 0.25
const _flightStart = { x: 0, z: 0 }
/** (x, z)에서 방향 (dx, dz)로 가다 버스 몸 상자(반폭 × 반길이 + 여유) 밖에 처음 닿는 점. 이미 밖이면 그대로. 할당 없음.
 *  halfW/halfL = 모는 버스의 판정 반크기(기본 마을버스, 노란 학원 버스는 1 × 2). */
export function flightStartOutsideBus(busX, busZ, heading, x, z, dx, dz, out = _flightStart, halfW = RAMPAGE_BUS_HALF_WIDTH, halfL = RAMPAGE_BUS_HALF_LENGTH) {
  const fx = Math.sin(heading), fz = Math.cos(heading)
  const len = Math.hypot(dx, dz) || 1
  const ux = dx / len, uz = dz / len
  // 버스 기준: a = 오른쪽(cos h, −sin h), b = 앞(sin h, cos h)
  const rx = x - busX, rz = z - busZ
  const pa = rx * fz - rz * fx, pb = rx * fx + rz * fz
  const da = ux * fz - uz * fx, db = ux * fx + uz * fz
  const ha = halfW + BUS_RAMPAGE_FLIGHT_CLEARANCE, hb = halfL + BUS_RAMPAGE_FLIGHT_CLEARANCE
  let t = 0
  if (Math.abs(pa) < ha && Math.abs(pb) < hb) {
    const ta = Math.abs(da) > 1e-6 ? ((da > 0 ? ha : -ha) - pa) / da : Infinity
    const tb = Math.abs(db) > 1e-6 ? ((db > 0 ? hb : -hb) - pb) / db : Infinity
    t = Math.min(ta, tb)
  }
  out.x = x + ux * t; out.z = z + uz * t
  return out
}

// 이번 스텝 처치 이벤트 → 날아가는 몸(본편 Stage 7 학원 버스와 같은 몸: 크기 = 풀 visualScale × 0.333, 팔레트 = ZOMBIE_PALETTE[종] ?? E01).
// 반환 = 이벤트 수.
// CRZ(코스트런 좀비)는 전용 풀로: 크기 = RDZ 날림 몸(CoastRunZombieLayer가 × 1.05로 같은 키), 색 = 그 몸의 피부·교복 조합.
const COAST_RUN_FLIGHT_SCALE = flightScaleOf(RAMPAGE_FODDER)
function emitKillFlights(sim) {
  const bvx = Math.sin(sim.busHeading) * sim.busSpeed, bvz = Math.cos(sim.busHeading) * sim.busSpeed
  for (let e = 0; e < sim.eventCount; e += 1) {
    const coast = sim.eventType[e] === COAST_RUN_ZOMBIE_TYPE_CODE
    const pool = coast ? busRampageCoastRunFlightPool : busRampageFlightPool
    const type = coast ? null : enemyTypeFromCode(sim.eventType[e]) ?? 'E01'
    const p = flightStartOutsideBus(sim.busX, sim.busZ, sim.busHeading, sim.eventX[e], sim.eventZ[e], sim.eventVX[e], sim.eventVZ[e], _flightStart, sim.busHalfW, sim.busHalfL)
    const slot = coast
      ? spawnKnockFlightDeath(pool, p.x, NaN, p.z, sim.eventVX[e], sim.eventVZ[e], COAST_RUN_FLIGHT_SCALE, COAST_RUN_PALETTES[sim.eventColor[e]] ?? COAST_RUN_PALETTES[0])
      : spawnKnockFlightDeath(pool, p.x, NaN, p.z, sim.eventVX[e], sim.eventVZ[e], flightScaleOf(type), crowdPalette(type, ZOMBIE_PALETTE[type] ?? ZOMBIE_PALETTE.E01))
    if (slot >= 0) { pool.vx[slot] += bvx; pool.vz[slot] += bvz }
  }
  return sim.eventCount
}

function updateCamera(r, camera, dt) {
  const sim = r.sim
  const speed01 = Math.min(1, sim.busSpeed / BUS_RAMPAGE.topSpeed)
  r.lookAhead += (BUS_RAMPAGE_LOOK_AHEAD * speed01 - r.lookAhead) * Math.min(1, LOOK_AHEAD_FOLLOW * dt)
  let tx = sim.busX + Math.sin(sim.busHeading) * r.lookAhead
  let tz = sim.busZ + Math.cos(sim.busHeading) * r.lookAhead
  // 위·아래 끝은 본편 Stage 7과 같은 끝 보여 주기 규칙(줌 그대로)으로 멈춘다. 옆은 본편 Stage 7처럼 따라간다.
  const { halfZ } = getStageBounds(STAGE7)
  const reveal = getStageCameraEndReveal(STAGE7, { fov: camera.fov, fitZoom: camera.zoom || 1, halfZ, playerZ: tz })
  if (reveal) tz = reveal.focusZ
  if (!r.cameraReady) { r.focus.set(tx, 0, tz); r.cameraReady = true }
  const a = 1 - Math.pow(0.92, dt * 60) // 본편과 같은 추적 세기
  r.focus.x += (tx - r.focus.x) * a
  r.focus.z += (tz - r.focus.z) * a
  camera.position.set(r.focus.x, GAME_CAMERA_HEIGHT, r.focus.z + GAME_CAMERA_BACK)
  camera.lookAt(r.focus.x, 0, r.focus.z)
  camera.updateMatrixWorld()
}

function publishView(r, camera) {
  const g = measureGroundView(camera, r.ground)
  screenBounds.minX = g.minX; screenBounds.maxX = g.maxX; screenBounds.minZ = g.minZ; screenBounds.maxZ = g.maxZ
  const v = r.view
  v.centerX = (g.minX + g.maxX) / 2
  v.centerZ = (g.minZ + g.maxZ) / 2
  v.halfWidth = (g.maxX - g.minX) / 2
  v.up = v.centerZ - g.minZ
  v.down = g.maxZ - v.centerZ
}

function reportStore(r) {
  const sim = r.sim
  const st = useGameStore.getState()
  const sec = Math.ceil(sim.remainingSec)
  if (sim.kills !== r.reportedKills || sec !== r.reportedSec) {
    r.reportedKills = sim.kills; r.reportedSec = sec
    st.reportBusRampage?.({ kills: sim.kills, remainingSec: sec })
  }
  if (sim.done && !r.finished) {
    r.finished = true
    st.finishBusRampage?.()
    if (!r.audioStopped) { r.audioStopped = true; stopBusRampageAudio({ arrived: true }) }
  }
}

/** 지금 판의 로자리(외형·옷 = 본편 Player와 같은 값). RampageBus의 rider 슬롯 원점 = PlayerVisual 원점. */
function RampageRider() {
  const outfit = resolvePlayerOutfitId(useGameStore((s) => s.runOutfitId))
  const appearance = useMemo(() => loadSavedPlayerAppearance(), [])
  const meshGroup = useRef(null)
  return <PlayerVisual meshGroup={meshGroup} movingRef={STILL} showHealthBar={false} comparisonModel={appearance} gameplay outfit={outfit} />
}

/** 언마운트 정리: 진행 중이던 판만 거둔다(몸 반납·소리 멈춤·보관 러너 버림). 끝난 판은 종점 그대로 남긴다(다시 마운트되면 이어 보인다). */
export function cleanupBusRampageOnUnmount(r, hooks = DEFAULT_CLEANUP_HOOKS) {
  if (!r.started || r.sim.done || r.finished) return
  hooks.releaseSlots(r)
  if (!r.audioStopped) { r.audioStopped = true; hooks.stopAudio({ arrived: false }) }
  if (retainedRunner?.runner === r) retainedRunner = null
}
const DEFAULT_CLEANUP_HOOKS = Object.freeze({ releaseSlots: releasePoolSlots, stopAudio: (opts) => stopBusRampageAudio(opts) })

// 스테이지 진입 예열이 이 화면 구성(본편 숨김 + 이 장면 보임)으로도 한 번 컴파일·그린다(StageEntryRuntimeDiagnostics warmAlternateViews).
const ENTRY_VIEW = { entryView: 'busRampage' }

export default function BusRampageScene({ resetKey = 0, shown: shownProp }) {
  const runner = useMemo(() => runnerForMount(resetKey), [resetKey])
  const busRef = useRef(null) // 초록 마을버스(버스 0)
  const yellowRef = useRef(null) // 노란 학원 버스(버스 1)
  const riderRef = useRef(null) // 로자리: 지금 모는 버스의 자리로 따라간다(다시 마운트하지 않는다)
  const sceneRef = useRef(null)
  const ambient = EXPANSION_STAGE_VISUALS[STAGE7]?.ambient
  // 판(store.busRampage)이 있을 때만 보인다. 기사 제안 컷 동안은 숨긴 채 미리 지어 둔다.
  // GameCanvas가 본편 묶음 숨김과 같은 값(shown)을 넘긴다: 둘이 같은 R3F 커밋에서 바뀐다. 이 장면이 스토어를 따로 구독하면
  // 탑니다 순간 한 프레임은 본편 조명(방향 2·점 3)과 이 장면 조명(방향 2)이 함께 켜져 그 조합으로 셰이더 29개를 새로 만들었다(12-21 쓸기).
  const storeShown = useGameStore((s) => s.busRampage != null)
  const shown = typeof shownProp === 'boolean' ? shownProp : storeShown
  const { gl, camera } = useThree()

  // 컷 뒤 미리 컴파일: 숨긴 장면을 잠깐 보이게 해 이 장면의 조명 구성 그대로 셰이더를 만든다(그리기 없음). 탑니다 순간 첫 그림의 컴파일 대기를 없앤다.
  useEffect(() => {
    const g = sceneRef.current
    if (!g || shown) return
    g.visible = true
    try { gl.compile(g, camera) } catch { /* 컴파일 미리 하기 실패는 첫 그림 때 하던 대로 */ }
    g.visible = false
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => cleanupBusRampageOnUnmount(runner), [runner])

  // 우선순위 −1: 풀 레이어(우선순위 0)보다 먼저 enemyPool·screenBounds·playerPos·카메라를 쓴다. 0보다 크지 않아 자동 렌더는 그대로.
  useFrame((state, delta) => {
    const r = runner
    const sim = r.sim
    const round = useGameStore.getState().busRampage
    if (!round) return // 기사 제안 컷 동안: 정지(본편이 카메라·풀을 가진다)
    beginBusRampageIfNeeded(r, round, resetKey)
    const dt = Math.min(delta, 0.1)
    const active = !!round.active && !sim.done && !r.finished
    if (!r.viewReady) { updateCamera(r, state.camera, 0); publishView(r, state.camera); r.viewReady = true } // 첫 스텝 전에 실제 view
    let hits = 0
    let smashes = 0
    let switched = 0
    if (active) {
      readInput(r.input)
      r.acc += dt
      let steps = 0
      while (r.acc >= BUS_RAMPAGE_FIXED_STEP && steps < MAX_STEPS_PER_FRAME) {
        stepRampageSim(sim, r.input, BUS_RAMPAGE_FIXED_STEP, r.view)
        hits += emitKillFlights(sim) // 이벤트 버퍼는 스텝마다 다시 쓰이므로 스텝마다 읽는다
        smashes += sim.stallBreakCount // 'stall-break' — 그림은 BusRampageStalls가 sim.stallBroken으로 맞춘다
        switched += sim.busSwitched // 'bus-switch'
        r.acc -= BUS_RAMPAGE_FIXED_STEP
        steps += 1
      }
      if (steps === MAX_STEPS_PER_FRAME) r.acc = 0 // 긴 멈춤 뒤 따라잡기 폭주 방지
    }
    // 버스 두 대 자세: 모는 버스 = sim.bus*, 세워 둔 버스 = sim.parked*.
    const driven = sim.drivenBus
    const green = busRef.current; const yellow = yellowRef.current
    const drivenObj = driven === 0 ? green : yellow
    const parkedObj = driven === 0 ? yellow : green
    if (drivenObj) { drivenObj.position.set(sim.busX, 0, sim.busZ); drivenObj.rotation.y = sim.busHeading }
    if (parkedObj) { parkedObj.position.set(sim.parkedX, 0, sim.parkedZ); parkedObj.rotation.y = sim.parkedHeading }
    let dh = Math.atan2(Math.sin(sim.busHeading - r.prevHeading), Math.cos(sim.busHeading - r.prevHeading))
    if (driven !== r.prevDriven) { dh = 0; r.prevDriven = driven } // 갈아탄 프레임: heading이 튀어도 핸들을 꺾지 않는다
    r.prevHeading = sim.busHeading
    r.steerRef.current = active && dt > 0 ? Math.max(-1, Math.min(1, (dh / dt) / BUS_RAMPAGE.turnRate)) : 0
    r.speedRef.current = sim.busSpeed
    if (hits > 0) { r.impactRef.current = performance.now(); playBusRampageHits(hits, dt * 1000) }
    if (smashes > 0) { r.impactRef.current = performance.now(); playBusRampageStallSmash(smashes) }
    if (switched > 0) playBusRampageBusSwitch()
    for (let i = 0; i < 2; i += 1) {
      const b = r.bus[i]
      const mine = i === driven
      b.active.current = mine
      b.speed.current = mine ? sim.busSpeed : 0
      b.steer.current = mine ? r.steerRef.current : 0
      if (mine) b.impact.current = r.impactRef.current
    }
    // 로자리: 모는 버스의 탈 자리(마을버스 = 승강문 앞 실내, 학원 버스 = 지붕 위 기사 옆) + 친 순간 버스와 같이 통 튄다.
    const rider = riderRef.current
    if (rider) {
      const [sx, sy, sz] = driven === 0 ? RAMPAGE_BUS_RIDER_SLOT : YELLOW_BUS_RIDER_SLOT
      const c = Math.cos(sim.busHeading), s = Math.sin(sim.busHeading)
      const hitAt = Number(r.impactRef.current)
      const age = Number.isFinite(hitAt) ? (performance.now() - hitAt) / 1000 : -1
      const hop = age >= 0 && age < RAMPAGE_BUS_IMPACT.durationSec ? RAMPAGE_BUS_IMPACT.hop * (driven === 0 ? 1 : 0.8) * Math.sin(Math.PI * age / RAMPAGE_BUS_IMPACT.durationSec) : 0
      rider.position.set(sim.busX + sx * c + sz * s, sy + hop, sim.busZ - sx * s + sz * c)
      rider.rotation.y = sim.busHeading
    }
    // 좀비 → 풀, 플레이어 위치(풀 레이어 세부 단계 기준) = 버스
    syncZombiesToPool(r, active ? dt * 1000 : 0)
    playerPos.set(sim.busX, playerPos.y, sim.busZ)
    // 카메라 → 보이는 사각형(다음 스텝 스폰 + 이번 프레임 풀 레이어 컬링)
    updateCamera(r, state.camera, dt)
    publishView(r, state.camera)
    // 엔진 소리: 바뀔 때만
    const level = active ? Math.round(Math.min(1, sim.busSpeed / BUS_RAMPAGE.topSpeed) * 50) / 50 : 0
    if (level !== r.engineLevel && !r.audioStopped) { r.engineLevel = level; setBusRampageEngine(level) }
    if (!r.finished || active) reportStore(r)
  }, -1)

  return (
    // 숨어 있는 동안(보너스 판이 있는 스테이지 내내) 월드 행렬 갱신을 건너뛴다(물체 553개, lib/hiddenSubtree.js). 보일 때 다시 켠다.
    <group ref={(g) => { sceneRef.current = g; skipMatrixWhenHidden(g) }} name="bus-rampage-scene" visible={shown} userData={ENTRY_VIEW}>
      <ambientLight intensity={ambient?.intensity ?? 0.38} color={ambient?.color ?? 0x6d6780} />
      <directionalLight position={[-10, 22, 12]} intensity={ambient?.keyIntensity ?? 3.2} color={ambient?.keyColor ?? 0xffffff} />
      <directionalLight position={[10, 12, -10]} intensity={0.85} color={ambient?.rimColor ?? 0xffe2b0} />
      <FloorVisual stageId={STAGE7} />
      <group ref={busRef} name="bus-rampage-bus">
        <RampageBus speed={runner.bus[0].speed} steer={runner.bus[0].steer} impactAt={runner.bus[0].impact} active={runner.bus[0].active} />
      </group>
      <group ref={yellowRef} name="bus-rampage-school-bus" position={[BOARD.parkedBus.x, 0, BOARD.parkedBus.z]} rotation={[0, BOARD.parkedBus.heading, 0]}>
        <RampageYellowBus speed={runner.bus[1].speed} steer={runner.bus[1].steer} impactAt={runner.bus[1].impact} active={runner.bus[1].active} />
      </group>
      <group ref={riderRef} name="bus-rampage-rider">
        <Suspense fallback={null}><RampageRider /></Suspense>
      </group>
      <BusRampageStalls runner={runner} stalls={BOARD.stalls} />
      <KnockFlightDeathLayer pool={busRampageFlightPool} resetKey={resetKey} active={shown} onPop={NO_POP} />
      <CoastRunZombieLayer sim={runner.sim} pool={busRampageCoastRunFlightPool} bodyScale={COAST_RUN_FLIGHT_SCALE} active={shown} resetKey={resetKey} />
    </group>
  )
}
