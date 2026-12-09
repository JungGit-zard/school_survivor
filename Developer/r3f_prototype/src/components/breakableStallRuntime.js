// 부서지는 노점(주인 있는 노점) 공용 런타임 — 스7 붕어빵 노점(VillageBungeoppangStall.jsx, 노점 1개)과
// 스8 「새싹 상점가」 노점 4개(MarketBreakableStalls.jsx)가 같은 길을 탄다(2026-12-05 단계 B, threemini).
// 규칙·값은 lib/bungeoppangStall.js(스테이지별), 여기는 런타임 연결만: 닿음 검사(좀비·로사리), 부서짐 기록(장애물 은퇴 + 스토어),
// 주인 전원 한 스텝 + 피해 넣기(큰 숫자 하나 + 감산 없는 피해), 탈출구 빨려 들어가기 취소. 그림은 각 컴포넌트가 한다.
// 매 프레임 할당 없음: 런타임 객체·스크래치·ctx는 만들 때 한 번.
import { selectPlayerMoveSpeed, useGameStore } from '../store/useGameStore.js'
import { findShopSellerByStallId, hasStageShops } from '../lib/stageShops.js'
import { getSaleCrowdShopIndex, retargetSaleCrowd } from '../lib/expansionSpawns.js'
import { enemyPool, playerPos, portalTarget } from '../lib/refs.js'
import { DAMAGE_NUMBER_COLORS, emitDamageNumber } from '../lib/damageNumbers.js'
import { getStageBounds } from '../lib/stageConfig.js'
import { createWeaponTargetScratch, scanOrientedBoxEnemiesInto } from '../lib/weaponTargeting.js'
import { collidesEnemyObstacle } from '../lib/enemySimulation.js'
import { getStageObjectSightObstacles, retireBreakableStageObstacle } from './StageObjects/stageObjectColliders.js'
import { getExpansionObstacleRotationY } from '../lib/expansionContent.js'
import { cueStallBump, cueStallShout, cueStallSmash, cueVendorEvents, resetStallSfx, vendorVoiceKind } from '../lib/stallSfx.js'
import {
  STALL_DAMAGERS, VENDOR_PHASE, breakStallVendor, cancelStallSetAttacks, claimStallContact, createStallSet, isAnyStallVendorAttacking, isNearRect,
  isPortalSuctionStarted, pruneStallCooldowns, restartStallSetTelegraphs, stepStallSetVendors,
} from '../lib/bungeoppangStall.js'

export const BUNGEOPPANG_VENDOR_DAMAGE_SOURCE = 'bungeoppangVendor'
export const STALL_SCAN_MS = 100
const PRUNE_MS = 3000

// 2026-12-09 스8 배치 A2: 돈 노점(장애물 yawDeg)은 닿음 검사도 회전 상자로 한다. 회전 = rect.rotationY(있으면) 아니면 장애물 데이터
// (getExpansionObstacleRotationY — yawDeg가 없으면 0: 스7 노점·스3/6 리어카는 예전 사각형 그대로). halfX/halfZ는 노점 로컬 반크기.
export function orientStallRect(id, rect) {
  const rotationY = Number.isFinite(rect?.rotationY) ? rect.rotationY : getExpansionObstacleRotationY(id)
  return Object.freeze({ x: rect.x, z: rect.z, halfX: rect.halfX, halfZ: rect.halfZ, rotationY, cosY: rotationY === 0 ? 1 : Math.cos(rotationY), sinY: rotationY === 0 ? 0 : Math.sin(rotationY) })
}

// 회전 사각형(rect.cosY/sinY — 없으면 회전 0)과 점 사이 거리 ≤ pad. 회전 0이면 bungeoppangStall.isNearRect와 같은 식 그대로.
export function isNearStallRect(rect, x, z, pad) {
  if (!rect.sinY) return isNearRect(rect, x, z, pad)
  const dx = x - rect.x, dz = z - rect.z
  const gx = Math.max(0, Math.abs(dx * rect.cosY - dz * rect.sinY) - rect.halfX)
  const gz = Math.max(0, Math.abs(dx * rect.sinY + dz * rect.cosY) - rect.halfZ)
  return gx * gx + gz * gz <= pad * pad
}

/** defs: [{ id, rect: { x, z, halfX, halfZ, rotationY? }, home: { x, z, yaw }, seat: { x, z } }] — 순서 = 주인 스텝 순서. */
export function createBreakableStallRuntime(stageId, defs) {
  const set = createStallSet(stageId, defs)
  const obstacles = getStageObjectSightObstacles(stageId)
  resetStallSfx()
  for (const e of set.entries) initStallHitRecord(e)
  return {
    set, rects: defs.map((d) => orientStallRect(d.id, d.rect)), scratch: createWeaponTargetScratch(), lastScanMs: -Infinity, lastPruneMs: 0,
    // 소리(lib/stallSfx.js): 주인 목소리 종류(노점 순서)와 33% 외침을 이미 냈는지.
    voices: defs.map(vendorVoiceKind), shouted: new Uint8Array(defs.length),
    bounds: getStageBounds(stageId), obstacles,
    // 상점이 있는 스테이지(스8)만: 화난 주인 목록을 스토어(ragingVendorStallIds)에 비추고, 부서지면 그 가게 세일 손님을 놓아준다.
    // 스7은 상점이 없어 둘 다 하지 않는다(스토어·풀을 건드리지 않음).
    // ragingMask = 지금 비춘 주인 비트(노점 순서) — 바뀔 때만 배열을 만들어 넣는다(프레임 경로 할당 없음).
    hasShops: hasStageShops(stageId), ragingMask: 0,
    // 노점을 깎는 몸(STALL_STAGE_RULES[stage].stallDamagers). 떨이 손님만이면 노점마다 그 판매처의 손님 번호(풀 saleShop, 없으면 -1).
    crowdOnly: set.rules.stallDamagers === STALL_DAMAGERS.SALE_CROWD,
    crowdShopIndex: defs.map((d) => { const shopId = findShopSellerByStallId(d.id)?.shopId; return shopId ? getSaleCrowdShopIndex(stageId, shopId) : -1 }),
    collides: (x, z) => collidesEnemyObstacle(x, z, 0.28, obstacles, obstacles.length),
    ctx: { nowMs: 0, dtSec: 0, playerX: 0, playerZ: 0, playerSpeed: 3, playerHp: 0, bounds: null, collides: null },
  }
}

/**
 * 닿음 검사(SCAN_MS마다): 서 있고 셔터가 없는 노점마다 둘레의 좀비(몸마다 1초 쿨다운)와 로사리. 결과는 entry.contact
 * ('hit' | 'broken' | null). 이번 프레임에 검사했으면 true.
 */
export function scanBreakableStallContacts(rt, nowMs) {
  if (nowMs - rt.lastScanMs < STALL_SCAN_MS) return false
  rt.lastScanMs = nowMs
  const { entries, rules } = rt.set
  // 스8: 몸 반경 + slack로 잰다(MARKET_STALL_RULES 주석). 스7: slack 없음 → 고정 여유 그대로.
  const slack = rules.stall.zombieContactBodySlackUnits ?? null
  const pad = slack === null ? rules.stall.zombieContactPadUnits : rules.stall.zombieContactScanPadUnits
  let anyStanding = false
  for (let s = 0; s < entries.length; s += 1) {
    const e = entries[s]
    e.contact = null
    e.hitN = 0; e.hitHpLost = 0; e.hitRosari = false
    if (e.stall.broken || e.stall.shuttered) continue
    anyStanding = true
    const rect = rt.rects[s]
    const hpBefore = e.stall.hp
    // 이번 검사에서 깎은 몸 수·위치 합(맞음 연출용 — breakableStallHitFx.js). 숫자만, 할당 없음.
    let n = 0; let sumX = 0; let sumZ = 0
    const count = scanOrientedBoxEnemiesInto(rt.scratch, rect.x, rect.z, rect.rotationY, rect.halfX + pad, rect.halfZ + pad)
    for (let i = 0; i < count && !e.stall.broken; i += 1) {
      const special = rt.scratch.special[i]
      const index = rt.scratch.indices[i]
      // 떨이 손님만(스8): 그 노점 세일 손님(풀 saleShop = 이 노점 번호, 창 안 saleUntilSec > 0)이 아니면 0 — 보통 좀비·특수 적은 건너뛴다.
      if (rt.crowdOnly && (special != null || index < 0 || rt.crowdShopIndex[s] < 0
        || enemyPool.saleShop[index] !== rt.crowdShopIndex[s] || !(enemyPool.saleUntilSec[index] > 0))) continue
      if (slack !== null && special == null && index >= 0
        && !isNearStallRect(rect, enemyPool.posX[index], enemyPool.posZ[index], 0.28 * (enemyPool.visualScale[index] || 4 / 3) + slack)) continue
      const key = special ?? (index * 65536 + rt.scratch.generations[i])
      const r = claimStallContact(e.stall, key, nowMs, rules.stall)
      if (r) {
        e.contact = r
        n += 1
        if (index >= 0) { sumX += enemyPool.posX[index]; sumZ += enemyPool.posZ[index] } else {
          // 특수 적(풀 밖 몸): 깎은 순간에만(몸마다 1초에 한 번) 위치를 읽는다. 못 읽으면 노점 가운데(방향 기본값으로 떨어짐).
          const t = special?.translation?.()
          sumX += t ? t.x : rect.x; sumZ += t ? t.z : rect.z
        }
      }
    }
    let rosari = false
    if (!rt.crowdOnly && !e.stall.broken && isNearStallRect(rect, playerPos.x, playerPos.z, rules.stall.playerContactPadUnits)) {
      const r = claimStallContact(e.stall, 'player', nowMs, rules.stall)
      if (r) { e.contact = r; n += 1; sumX += playerPos.x; sumZ += playerPos.z; rosari = true }
    }
    if (n > 0) {
      // 로사리가 끼어 있으면 그 쪽에서 민 것으로 보여 준다(플레이어가 보는 몸 — 터짐은 로사리 쪽, 노점은 로사리 반대로 밀린다).
      if (rosari) recordStallHit(e, rect, n, playerPos.x, playerPos.z, true)
      else recordStallHit(e, rect, n, sumX / n, sumZ / n, false)
      e.hitHpLost = hpBefore - e.stall.hp
    }
    if (e.contact === 'hit') stallContactSfx(rt, s, e, rect, nowMs)
  }
  if (anyStanding && nowMs - rt.lastPruneMs > PRUNE_MS) {
    rt.lastPruneMs = nowMs
    for (const e of entries) if (!e.stall.broken) pruneStallCooldowns(e.stall, nowMs, rules.stall)
  }
  return true
}

// ── 맞음 기록(그림만 읽는다 — 규칙·HP·쿨다운과 무관) ──
// 노점 항목에 붙는 숫자 칸: hitSeq(깎인 검사마다 +1), hitN(이번 검사에서 깎은 몸 수), hitHpLost(이번 검사에서 줄어든 HP),
// hitDirX/Z(미는 쪽 → 노점 가운데 XZ 단위 벡터), hitX/Z(접촉점 = 미는 쪽 점을 콜라이더 사각형 가장자리로), hitRosari(로사리가 끼었나).
export function initStallHitRecord(e) {
  e.hitSeq = 0; e.hitN = 0; e.hitHpLost = 0; e.hitRosari = false
  e.hitDirX = 0; e.hitDirZ = 1; e.hitX = 0; e.hitZ = 0
  return e
}

/** 미는 쪽 점(fromX, fromZ)에서 n몸이 이번 검사에 노점을 깎았다고 적는다(할당 없음). QA 훅도 이 길로 연출을 건다. */
export function recordStallHit(e, rect, n, fromX, fromZ, rosari) {
  let dx = rect.x - fromX; let dz = rect.z - fromZ
  const len = Math.hypot(dx, dz)
  if (len > 1e-4) { dx /= len; dz /= len } else { dx = 0; dz = 1 }
  // 접촉점: 사각형 안으로 자른다. 사각형 안쪽 점이면 가장 가까운 변으로 밀어낸다. 돈 사각형(sinY ≠ 0)은 노점 로컬에서 같은 일을 한다.
  if (rect.sinY) {
    const c = rect.cosY, sn = rect.sinY, fx = fromX - rect.x, fz = fromZ - rect.z
    let lx = Math.min(rect.halfX, Math.max(-rect.halfX, fx * c - fz * sn))
    let lz = Math.min(rect.halfZ, Math.max(-rect.halfZ, fx * sn + fz * c))
    const ix = rect.halfX - Math.abs(lx); const iz = rect.halfZ - Math.abs(lz)
    if (ix > 0 && iz > 0) {
      if (ix <= iz) lx = lx >= 0 ? rect.halfX : -rect.halfX
      else lz = lz >= 0 ? rect.halfZ : -rect.halfZ
    }
    e.hitSeq = (e.hitSeq | 0) + 1
    e.hitN = n; e.hitRosari = rosari === true
    e.hitDirX = dx; e.hitDirZ = dz; e.hitX = rect.x + lx * c + lz * sn; e.hitZ = rect.z - lx * sn + lz * c
    return e
  }
  let cx = Math.min(rect.x + rect.halfX, Math.max(rect.x - rect.halfX, fromX))
  let cz = Math.min(rect.z + rect.halfZ, Math.max(rect.z - rect.halfZ, fromZ))
  const inX = rect.halfX - Math.abs(cx - rect.x); const inZ = rect.halfZ - Math.abs(cz - rect.z)
  if (inX > 0 && inZ > 0) {
    if (inX <= inZ) cx = rect.x + (cx >= rect.x ? rect.halfX : -rect.halfX)
    else cz = rect.z + (cz >= rect.z ? rect.halfZ : -rect.halfZ)
  }
  e.hitSeq = (e.hitSeq | 0) + 1
  e.hitN = n; e.hitRosari = rosari === true
  e.hitDirX = dx; e.hitDirZ = dz; e.hitX = cx; e.hitZ = cz
  return e
}

// 닿음 '똑'(간격·거리는 stallSfx가 거른다) + 남은 HP가 처음 마모 2단계(33%) 이하가 된 순간 주인 외침 「그만 좀 밀어!」 한 번.
function stallContactSfx(rt, s, e, rect, nowMs) {
  const { stall } = e
  cueStallBump(rect.x, rect.z, playerPos.x, playerPos.z, stall.hp / stall.maxHp, nowMs)
  if (rt.shouted[s] || !(stall.hp / stall.maxHp <= rt.set.rules.stall.wearThresholds[1])) return
  rt.shouted[s] = 1
  cueStallShout(rt.voices[s], rect.x, rect.z, playerPos.x, playerPos.z)
}

/**
 * 노점이 부서진 순간: 장애물 은퇴(좀비 이동·스폰·무기 사선·탄 막힘이 한 번에 풀림), 스토어 brokenStallIds 기록(가게 닫힘),
 * 주인 격노(단골이면 난타 1번 — 스토어 stallIdsBoughtFrom). 로사리 콜라이더는 컴포넌트가 brokenIds 상태로 뺀다.
 */
export function breakStallEntry(rt, entry, nowMs) {
  retireBreakableStageObstacle(entry.id)
  const live = useGameStore.getState()
  const bought = live.stallIdsBoughtFrom
  const regular = Array.isArray(bought) ? bought.includes(entry.id) : bought instanceof Set ? bought.has(entry.id) : false
  recordBrokenStall(entry.id, nowMs)
  rt.shouted[entry.index] = 1
  const rect = rt.rects[entry.index]
  if (rect) cueStallSmash(rect.x, rect.z, playerPos.x, playerPos.z)
  // 스8 반짝 세일 「떨이 손님」: 이 노점을 밀던 손님은 빈 자리를 밀지 않고 바로 보통 좀비(추격)가 된다. 스7은 상점이 없어 건너뛴다.
  if (rt.hasShops) {
    const shopId = findShopSellerByStallId(entry.id)?.shopId
    if (shopId) retargetSaleCrowd(enemyPool, rt.set.stageId, null, { fromShopId: shopId })
  }
  return breakStallVendor(rt.set, entry, nowMs, { regular })
}

// brokenStallIds(배열) = 상점 담당 isStallShopClosed가 읽는다. brokenStallAtMs(id → 게임 시계 ms) = 세일 순서표가 '예고 전에 부서졌나'를 볼 때 쓴다.
export function recordBrokenStall(id, nowMs = 0) {
  const ids = useGameStore.getState().brokenStallIds
  if (Array.isArray(ids) && ids.includes(id)) return
  useGameStore.setState((s) => ({
    brokenStallIds: [...(Array.isArray(s.brokenStallIds) ? s.brokenStallIds : []), id],
    brokenStallAtMs: { ...(s.brokenStallAtMs && typeof s.brokenStallAtMs === 'object' ? s.brokenStallAtMs : {}), [id]: nowMs },
  }))
}

/**
 * 주인 전원 한 스텝 + 피해. 첫 접촉마다 큰 숫자 하나(1/3 전체)와 빨간 번쩍임(넉백·무적 없음), 틱 피해는 감산 없는 경로.
 * 로사리가 탈출구에 빨려 들어가기 시작하면 예고·난타를 모두 버리고 true를 돌려준다(그림 정리는 부르는 쪽).
 */
export function stepBreakableStallVendors(rt, nowMs, dt, live) {
  const c = rt.ctx
  c.nowMs = nowMs; c.dtSec = dt; c.playerX = playerPos.x; c.playerZ = playerPos.z
  // 추격 속도 = 로사리 지금 이동 속도(상점 이동 속도 버프 포함) × 1.6. 버프가 없으면 player.speed 그대로(스7 값 같음).
  c.playerSpeed = selectPlayerMoveSpeed(live); c.playerHp = live.player?.hp ?? 0
  c.bounds = rt.bounds; c.collides = rt.collides
  stepStallSetVendors(rt.set, c)
  for (const e of rt.set.entries) {
    if (e.ev.connectedCents > 0) emitDamageNumber({ x: playerPos.x, y: 1.6, z: playerPos.z, amount: e.ev.connectedCents / 100, colorHex: DAMAGE_NUMBER_COLORS.player, isCritical: true })
    // 첫 접촉 소리는 cueVendorEvents의 무거운 접촉음이 낸다(스토어 기본 playerHit는 끈다).
    if (e.applyHp > 0) live.applyUnmitigatedPlayerDamage(e.applyHp, { source: BUNGEOPPANG_VENDOR_DAMAGE_SOURCE, flash: e.ev.connected, showNumber: false, hitSfx: null })
    cueVendorEvents(rt.voices[e.index], e.ev, e.vendor)
  }
  if (isAnyStallVendorAttacking(rt.set) && isPortalSuctionStarted(portalTarget, playerPos.x, playerPos.z)) {
    cancelStallSetAttacks(rt.set, nowMs)
    publishRagingVendors(rt)
    return true
  }
  publishRagingVendors(rt)
  return false
}

/**
 * 판 단계가 바뀐 순간(스토어 구독). 'playing'으로 돌아오면 — 정지·레벨업·상점 카드(pauseSource 'shop') 어디서든 — 예고 중인 주인마다
 * 예고를 처음부터 다시(영역 = 지금 로사리 자리) 하고 'restart'. 게임오버·클리어면 'end'(정리는 부르는 쪽). 그 밖은 null.
 */
export function stallPhaseChangeAction(rt, state, prev, nowMs) {
  if (!rt || state.phase === prev.phase) return null
  if (state.phase === 'playing') { restartStallSetTelegraphs(rt.set, nowMs, playerPos.x, playerPos.z); return 'restart' }
  return state.phase === 'gameover' || state.phase === 'cleared' ? 'end' : null
}

// 화난 주인(분노·추격·예고·난타, 난타 사이 숨 고르기 포함 — 한숨(CALM)부터는 아님)이 있는 노점 id를 스토어 ragingVendorStallIds에
// 비춘다. 그동안 상점 카드가 열리지 않는다(stageShops.evaluateShopOpen 'vendor-raging'). 바뀐 순간에만 쓴다.
const RAGING_PHASES = new Set([VENDOR_PHASE.ENRAGED, VENDOR_PHASE.CHASE, VENDOR_PHASE.TELEGRAPH, VENDOR_PHASE.BARRAGE, VENDOR_PHASE.RECOVER])
export function publishRagingVendors(rt) {
  if (!rt.hasShops) return
  const { entries } = rt.set
  let mask = 0
  for (let i = 0; i < entries.length; i += 1) if (RAGING_PHASES.has(entries[i].vendor.phase)) mask |= 1 << i
  if (mask === rt.ragingMask) return
  rt.ragingMask = mask
  const ids = []
  for (let i = 0; i < entries.length; i += 1) if (mask & (1 << i)) ids.push(entries[i].id)
  useGameStore.getState().setRagingVendorStallIds(ids)
}

// 판 끝(게임오버·클리어)·스테이지 전환(언마운트): 비춘 목록을 비운다. 스7(hasShops false)은 아무것도 하지 않는다.
export function clearRagingVendors(rt) {
  if (!rt?.hasShops || rt.ragingMask === 0) return
  rt.ragingMask = 0
  useGameStore.getState().setRagingVendorStallIds([])
}
