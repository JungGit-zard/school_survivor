// Stage 7 「학교 앞 마을」 노란 학원 버스(H07) — 규칙 정본. Level_Mini 소유. 순수 모듈(three/React/store 없음).
// 데이터: expansionContent.js stage7.busHazard. 런타임: components/VillageBus.jsx(판정 적용·그림).
// 기획: Planner/stage7_village_plan_20261129.md §4 "노란 학원 버스", §5 보스 '학원 차량 호출'.
//
// 규칙:
//  - 도로 버스: firstSec(20초)부터 intervalSec(30초)마다 laneOrder(A, B) 번갈아. 예고 warningMs(2.0초) 동안 도로 전체에 빨간 빗금,
//    예고가 끝나는 순간(= 예정 시각) 버스가 맵 밖에서 들어와 speed(8u/s)로 맵 가로를 지나간다. 탈출 뒤에도 계속.
//  - 보스 승합차(2026-12-05 보스 특수기 업그레이드 「학원 차량 호출」): 보스 B11의 패턴(b11_van, lib/bossSpecials.js van_lane)이 부른다.
//    보스가 손종(b11BusCall)을 치면 로사리 z를 지나는 가로 길(폭 2u)에 노랑/검정 빗금 1.4초, 그 뒤 작은 학원 승합차(길이 3.2u × 폭 1.6u)가
//    8u/s로 맵 가로를 지나간다(방향은 호출마다 번갈아). 도로 버스 예고·주행과 ±minGapFromRoadPassMs(3초) 안으로 겹치면 보스가 그 호출을 건너뛴다
//    (canCallBossVan — 런타임이 패턴을 고를 때 확인). 한 번에 차 한 대.
//  - 로사리: 도로 버스는 지나갈 때마다 1회 최대 HP × playerDamageMaxHpRatio(12%), 보스 승합차는 지금 HP × playerDamageCurrentHpRatio(25%)
//    + 밀려남(무적 판정은 damagePlayer 일반 규칙).
//  - 좀비: 처음 닿은 좀비에 zombieDamage(60)·보스 bossDamage(20) + 밀려남. 한 번 지나갈 때 피해를 받는 좀비는 killCapPerPass(8)마리까지,
//    그 뒤로는 밀어내기만 한다(XP 폭주 방지). 마틸다는 건드리지 않는다(affectsMatilda false — 막지도 늦추지도 않음).
// 단위: u(1블록 = 4u), 시간 ms(게임 시계, 일시정지 제외). heading 규칙은 슬테라와 같다: 앞 방향 = (sin h, cos h).

import { EXPANSION_STAGES } from './expansionContent.js'

export const VILLAGE_BUS_PHASE = Object.freeze({ IDLE: 'idle', WARNING: 'warning', DRIVING: 'driving' })
export const VILLAGE_BUS_KIND = Object.freeze({ ROAD: 'road', BOSS: 'boss' })
export const VILLAGE_BUS_DAMAGE_SOURCE = 'villageBus'
// 맵 밖에서 들어와 맵 밖으로 나가는 여유(버스 끝이 경계에서 이만큼 더 밖).
export const VILLAGE_BUS_OFFMAP_PAD = 1
// 몸 판정 여유(좀비·로사리 몸 반경 근사). 보스는 더 크다.
export const VILLAGE_BUS_BODY_PAD = 0.3
export const VILLAGE_BUS_BOSS_PAD = 0.9
// 밀려남(슬테라 수치를 빌린다): 좀비 3.2u / 0.55초, 로사리 2u / 0.4초, 보스 0.3u / 0.2초.
export const VILLAGE_BUS_ZOMBIE_SHOVE = Object.freeze({ distance: 3.2, sec: 0.55 })
export const VILLAGE_BUS_PLAYER_SHOVE = Object.freeze({ distance: 2, sec: 0.4 })
export const VILLAGE_BUS_BOSS_SHOVE = Object.freeze({ distance: 0.3, sec: 0.2 })

// 버스가 있는 스테이지인가(지금은 stage7만). Game.jsx가 VillageBus를 올릴지 정한다.
export function isVillageBusStage(stageId) {
  return Boolean(EXPANSION_STAGES[stageId]?.busHazard)
}

export function getVillageBusConfig(stageConfigOrData) {
  return stageConfigOrData?.busHazard ?? null
}

// 도로 버스 k번째(0부터)의 예정 시각(ms) = 주행 시작 시각. 예고는 그보다 warningMs 앞.
export function getRoadPassStartMs(cfg, k) {
  return (cfg.firstSec + cfg.intervalSec * k) * 1000
}
export function getRoadPassLaneId(cfg, k) {
  return cfg.laneOrder[k % cfg.laneOrder.length]
}
// 경과 untilMs까지 시작하는 도로 버스 목록(테스트·HUD용).
export function listRoadPasses(cfg, untilMs) {
  const out = []
  for (let k = 0; getRoadPassStartMs(cfg, k) <= untilMs; k += 1) out.push({ k, startMs: getRoadPassStartMs(cfg, k), laneId: getRoadPassLaneId(cfg, k) })
  return out
}

// 한 번 지나가는 경로(버스 중심). bounds = { halfX, halfZ }.
export function planRoadPass(cfg, laneId, bounds) {
  const lane = cfg.lanes[laneId]
  const dir = lane.direction >= 0 ? 1 : -1
  const reach = bounds.halfX + cfg.busLengthUnits / 2 + VILLAGE_BUS_OFFMAP_PAD
  return {
    kind: VILLAGE_BUS_KIND.ROAD, laneId,
    fromX: -dir * reach, fromZ: lane.zUnits, toX: dir * reach, toZ: lane.zUnits,
    heading: dir > 0 ? Math.PI / 2 : -Math.PI / 2,
    // 예고 사각형 = 도로 전체(맵 가로 전체 × 도로 폭).
    warn: { centerX: 0, centerZ: lane.zUnits, halfX: bounds.halfX, halfZ: lane.roadHalfWidthUnits },
  }
}
// 보스 승합차 경로: 가로 길(z = laneZ, 맵 안으로 끼움), direction +1 = −x → +x. 몸 크기는 승합차(vanLength × vanWidth).
export function planBossPass(cfg, laneZ, bounds, direction = 1) {
  const call = cfg.bossCall
  const halfW = call.laneHalfWidthUnits
  const z = Math.max(-bounds.halfZ + halfW, Math.min(bounds.halfZ - halfW, laneZ))
  const dir = direction >= 0 ? 1 : -1
  const reach = bounds.halfX + call.vanLengthUnits / 2 + VILLAGE_BUS_OFFMAP_PAD
  return {
    kind: VILLAGE_BUS_KIND.BOSS, laneId: 'boss',
    fromX: -dir * reach, fromZ: z, toX: dir * reach, toZ: z,
    heading: dir > 0 ? Math.PI / 2 : -Math.PI / 2,
    lengthUnits: call.vanLengthUnits, widthUnits: call.vanWidthUnits,
    warn: { centerX: 0, centerZ: z, halfX: bounds.halfX, halfZ: halfW },
  }
}
const planLength = (cfg, plan) => plan?.lengthUnits ?? cfg.busLengthUnits
const planWidth = (cfg, plan) => plan?.widthUnits ?? cfg.busWidthUnits
export function getPassDurationMs(cfg, plan) {
  return (Math.hypot(plan.toX - plan.fromX, plan.toZ - plan.fromZ) / cfg.speedUnitsPerSec) * 1000
}

export function createVillageBusState() {
  return {
    phase: VILLAGE_BUS_PHASE.IDLE,
    nextRoadK: 0,
    plan: null,
    warnStartMs: 0, driveStartMs: 0, durationMs: 0,
    x: 0, z: 0, prevX: 0, prevZ: 0, heading: 0,
    hitPool: new Set(), hitSpecial: new Set(), damagedCount: 0, playerHit: false,
    passCount: 0,
    nowMs: 0, lastPassEndMs: -Infinity, lastVanAttackId: null,
  }
}

function startWarning(state, plan, nowMs, warningMs, driveStartMs) {
  state.phase = VILLAGE_BUS_PHASE.WARNING
  state.plan = plan
  state.warnStartMs = nowMs
  state.driveStartMs = driveStartMs ?? nowMs + warningMs
  state.heading = plan.heading
  state.x = state.prevX = plan.fromX
  state.z = state.prevZ = plan.fromZ
  state.hitPool.clear(); state.hitSpecial.clear()
  state.damagedCount = 0
  state.playerHit = false
}

// 보스 승합차 출발 요청(보스 패턴 스냅샷 b11_van이 windup에 들어온 프레임에 VillageBus.jsx가 부른다). 버스가 쉬고 있을 때만 받는다.
// driveStartMs = 스냅샷 예고가 끝나는 시각(게임 시계). 같은 스냅샷(attackId)은 한 번만 받는다. 받으면 true.
export function startBossVanPass(state, cfg, { attackId, laneZ, direction, driveStartMs }, nowMs, bounds) {
  if (!cfg.bossCall || state.phase !== VILLAGE_BUS_PHASE.IDLE || attackId == null || state.lastVanAttackId === attackId) return false
  state.lastVanAttackId = attackId
  startWarning(state, planBossPass(cfg, laneZ, bounds, direction), nowMs, cfg.bossCall.warningMs, Math.max(nowMs, driveStartMs))
  return true
}

/**
 * 한 고정 스텝. 반환 이벤트 플래그는 out에 쓴다(할당 없음).
 * ctx = { nowMs, bounds }. 보스 승합차는 startBossVanPass로만 시작한다(예전 자체 타이머 호출은 2026-12-05에 보스 패턴으로 옮겼다).
 */
export function stepVillageBus(state, cfg, ctx, out = {}) {
  out.warningStarted = false; out.driveStarted = false; out.passEnded = false
  const { nowMs, bounds } = ctx
  state.nowMs = nowMs
  if (state.phase === VILLAGE_BUS_PHASE.IDLE) {
    const roadStart = getRoadPassStartMs(cfg, state.nextRoadK)
    if (nowMs >= roadStart - cfg.warningMs) {
      // 늦게 들어온 스텝(따라잡기)도 예고를 빼먹지 않는다: 예고는 지금부터 온전히 warningMs, 주행은 그 뒤.
      const k = state.nextRoadK
      state.nextRoadK += 1
      const driveAt = Math.max(roadStart, nowMs + cfg.warningMs)
      startWarning(state, planRoadPass(cfg, getRoadPassLaneId(cfg, k), bounds), nowMs, cfg.warningMs, driveAt)
      out.warningStarted = true
    }
  }
  if (state.phase === VILLAGE_BUS_PHASE.WARNING && nowMs >= state.driveStartMs) {
    state.phase = VILLAGE_BUS_PHASE.DRIVING
    state.durationMs = getPassDurationMs(cfg, state.plan)
    out.driveStarted = true
  }
  if (state.phase === VILLAGE_BUS_PHASE.DRIVING) {
    const t = Math.min(1, (nowMs - state.driveStartMs) / state.durationMs)
    state.prevX = state.x; state.prevZ = state.z
    state.x = state.plan.fromX + (state.plan.toX - state.plan.fromX) * t
    state.z = state.plan.fromZ + (state.plan.toZ - state.plan.fromZ) * t
    if (t >= 1) {
      state.phase = VILLAGE_BUS_PHASE.IDLE
      state.passCount += 1
      state.lastPassEndMs = nowMs
      out.passEnded = true
    }
  }
  return out
}

// 이번 스텝에 버스가 쓸고 간 박스(몸 + 이동량). isPointInOrientedBox2D와 같은 축: halfDepth = 진행 방향.
export function getVillageBusSweepBox(state, cfg, out = {}) {
  const dx = state.x - state.prevX, dz = state.z - state.prevZ
  out.centerX = (state.x + state.prevX) / 2
  out.centerZ = (state.z + state.prevZ) / 2
  out.yaw = state.heading
  out.halfWidth = planWidth(cfg, state.plan) / 2
  out.halfDepth = planLength(cfg, state.plan) / 2 + Math.hypot(dx, dz) / 2
  return out
}

// 좀비 하나에 대한 피해 결정(지나갈 때마다 좀비당 1회). 반환 = 피해(0 = 이미 맞았거나 상한 — 밀기만).
export function claimVillageBusZombieHit(state, cfg, key, { special = false, boss = false } = {}) {
  const set = special ? state.hitSpecial : state.hitPool
  if (set.has(key)) return -1 // 이미 처리 — 아무것도 하지 않는다
  set.add(key)
  if (boss) return cfg.bossDamage
  if (state.damagedCount >= cfg.killCapPerPass) return 0
  state.damagedCount += 1
  return cfg.zombieDamage
}

// 로사리 피해(지나갈 때마다 1회). 반환 = 피해(0 = 이미 맞음).
// 도로 버스 = 최대 HP × 12%(반올림), 보스 승합차 = 지금 HP × 25%(보스 특수기 공통 규칙: 지금 HP의 %, 혼자서는 죽이지 않는다).
export function claimVillageBusPlayerHit(state, cfg, maxHp, hp) {
  if (state.playerHit) return 0
  if (state.plan?.kind === VILLAGE_BUS_KIND.BOSS) {
    if (!(hp > 0)) return 0
    state.playerHit = true
    return hp * cfg.bossCall.playerDamageCurrentHpRatio
  }
  if (!(maxHp > 0)) return 0
  state.playerHit = true
  return Math.round(maxHp * cfg.playerDamageMaxHpRatio)
}

// 밀려나는 방향: 진행 방향의 옆(버스 중심선에서 먼 쪽). 정확히 선 위면 진행 방향 오른쪽.
export function getVillageBusShoveDir(state, x, z, out = {}) {
  const fx = Math.sin(state.heading), fz = Math.cos(state.heading)
  // 오른쪽 법선 = (fz, -fx)
  const side = (x - state.x) * fz - (z - state.z) * fx
  const s = side >= 0 ? 1 : -1
  out.x = fz * s
  out.z = -fx * s
  return out
}

// 지금 그릴 예고 빗금 사각형 = 버스가 아직 지나가지 않은 길. (balanceqa 2026-12-01: 빗금이 주행 내내 길 전체에 남아
// 플레이어가 30초마다 약 5초씩 길 밖 좀비 떼로 밀려나던 문제.)
//  - 예고 중: 길 전체(plan.warn 그대로).
//  - 주행 중: 버스 뒤끝(몸 판정 여유 VILLAGE_BUS_BODY_PAD 포함)보다 앞쪽만. 지나간 구간은 바로 비워 버스 뒤로 건널 수 있게 한다.
//    뒤끝은 다음 스텝 쓸기 박스(getVillageBusSweepBox)의 뒤끝과 같다 — 판정·시간은 바꾸지 않고 그림만 실제 버스 위치를 따른다.
// 길은 축 정렬(도로 = x축, 보스 = z축). out = { visible, centerX, centerZ, halfX, halfZ } (할당 없음).
export function getVillageBusWarnRect(state, cfg, out = {}) {
  const plan = state.plan
  if (!plan || state.phase === VILLAGE_BUS_PHASE.IDLE) { out.visible = false; return out }
  const w = plan.warn
  out.visible = true
  out.centerX = w.centerX; out.centerZ = w.centerZ; out.halfX = w.halfX; out.halfZ = w.halfZ
  if (state.phase !== VILLAGE_BUS_PHASE.DRIVING) return out
  const alongX = plan.toX !== plan.fromX
  const dir = (alongX ? plan.toX - plan.fromX : plan.toZ - plan.fromZ) >= 0 ? 1 : -1
  const center = alongX ? w.centerX : w.centerZ
  const half = alongX ? w.halfX : w.halfZ
  const rear = (alongX ? state.x : state.z) - dir * (planLength(cfg, plan) / 2 + VILLAGE_BUS_BODY_PAD)
  const far = center + dir * half
  const near = dir > 0 ? Math.max(center - half, rear) : Math.min(center + half, rear)
  const len = (far - near) * dir
  if (!(len > 0)) { out.visible = false; return out }
  if (alongX) { out.centerX = (far + near) / 2; out.halfX = len / 2 } else { out.centerZ = (far + near) / 2; out.halfZ = len / 2 }
  return out
}

// 예고 사각형 안인가(테스트·HUD용).
export function isInsideVillageBusWarning(plan, x, z) {
  if (!plan) return false
  const w = plan.warn
  return Math.abs(x - w.centerX) <= w.halfX && Math.abs(z - w.centerZ) <= w.halfZ
}

// HUD·환경 비주얼(신호등 노란불 등)이 읽는 공개 상태. VillageBus.jsx만 쓴다. 읽는 쪽은 값만 본다(구독 없음, 매 프레임 폴링).
// phase: 'idle'|'warning'|'driving', kind: 'road'|'boss', laneId: 'A'|'B'|'boss', nextRoadStartMs·nextLaneId: 다음 도로 버스.
export const villageBusLive = { gameKey: -1, phase: VILLAGE_BUS_PHASE.IDLE, kind: null, laneId: null, warnStartMs: 0, driveStartMs: 0, nextRoadStartMs: 0, nextLaneId: null, nowMs: 0, lastPassEndMs: -Infinity, roadWarningMs: 0, roadPassMs: 0 }
export function publishVillageBusLive(state, cfg, gameKey) {
  villageBusLive.gameKey = gameKey
  villageBusLive.phase = state.phase
  villageBusLive.kind = state.plan?.kind ?? null
  villageBusLive.laneId = state.plan?.laneId ?? null
  villageBusLive.warnStartMs = state.warnStartMs
  villageBusLive.driveStartMs = state.driveStartMs
  villageBusLive.nextRoadStartMs = getRoadPassStartMs(cfg, state.nextRoadK)
  villageBusLive.nextLaneId = getRoadPassLaneId(cfg, state.nextRoadK)
  villageBusLive.nowMs = state.nowMs
  villageBusLive.lastPassEndMs = state.lastPassEndMs
  villageBusLive.roadWarningMs = cfg.warningMs
  return villageBusLive
}
export function resetVillageBusLive() {
  villageBusLive.gameKey = -1
  villageBusLive.phase = VILLAGE_BUS_PHASE.IDLE
  villageBusLive.kind = null
  villageBusLive.laneId = null
  villageBusLive.lastPassEndMs = -Infinity
}

// ── 보스 기술과 버스가 겹치지 않게(보스 특수기 공통 규칙) ─────────────────────────────────────────────
// 이 판(gameKey)의 버스가 돌고 있지 않으면 live는 남의 값이다 → 겹칠 버스가 없다.
const liveFor = (live, gameKey) => live && live.gameKey === gameKey && live.gameKey >= 0
// 보스 기술 하나(지속 needMs)를 지금 시작해도 버스 예고·주행과 ±marginMs 안으로 겹치지 않는가.
export function isVillageBusQuietFor(live, gameKey, needMs, marginMs) {
  if (!liveFor(live, gameKey)) return true
  if (live.phase !== VILLAGE_BUS_PHASE.IDLE) return false
  if (live.nowMs - live.lastPassEndMs < marginMs) return false
  return live.nextRoadStartMs - live.roadWarningMs - live.nowMs >= needMs + marginMs
}
// 보스 승합차 호출 가능? 버스가 이 판에 있어야 하고(없으면 차가 안 온다 — 호출을 건너뛴다), 예고 + 주행 + 3초가 도로 버스와 안 겹쳐야 한다.
export function canCallBossVan(live, gameKey, cfg, bounds) {
  if (!cfg?.bossCall || !liveFor(live, gameKey)) return false
  const passMs = getPassDurationMs(cfg, planBossPass(cfg, 0, bounds, 1))
  return isVillageBusQuietFor(live, gameKey, cfg.bossCall.warningMs + passMs, cfg.bossCall.minGapFromRoadPassMs)
}
