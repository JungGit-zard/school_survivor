// 테스트 페이지 P2(2026-12-12): 판 안의 몸(보스·로자리·노점)을 바로 움직이는 손잡이.
// 보스 체력 깎기(85/70/50/30%)·패턴/소환 강제·보스 처치(마틸다 제외)·로자리 순간이동·노점 부수기·셔터·퀘스트 단계·상점 품목 효과.
// 안전 규칙: 모든 함수는 먼저 스토어의 qaSandboxRun === true를 확인하고, 아니면 아무것도 하지 않고 false(또는 빈 값)를 돌려준다.
// Enemy.jsx가 부르는 forceQaBossPattern/forceQaBossSummon은 그쪽 메서드가 isQaSandboxRunActive()로 한 번 더 막는다.
// 노점 창 훅(window.__*StallQa)은 개발 빌드나 테스트 세션(/test)에서만 설치된다(stallQaHooksEnabled). 그 훅의 heroCam은 쓰지 않는다.
// 카메라는 건드리지 않는다(줌 고정 규칙).
import { useGameStore } from '../store/useGameStore.js'
import { enemyBodies, playerPos } from './refs.js'
import { isBossType } from './burstEvents.js'
import { isTestSession } from './testSession.js'
import { requestQaTeleport, takeQaTeleport } from './qaTestBridge.js'
import { clampPlayerPosition } from './playerMovementBounds.js'
import { EXPANSION_BOSSES } from './expansionContent.js'
import { AUTHORED_ATTACK_BOSSES } from './stage5ViceBoss.js'
import { eligibleBossPatterns } from './bossSpecials.js'
import { createBossSummonState, publishBossSummonWarning } from './expansionBossSummons.js'
import { pushBossSummon } from './bossSummonQueue.js'
import { createB02CorridorBlockadeState } from './b02CorridorBlockade.js'
import { createB03ShuttleRunState } from './b03ShuttleRun.js'
import { CHEF_PHASE2 } from './chefBossPhase.js'
import { getRuntimeElapsedMs } from './gameRuntimeTime.js'
import { SHOP_EFFECT_KINDS, emitShopTextbookDrops, getStageShopItem, hasShopTextbookDropListener } from './stageShops.js'
import { applyBuffPurchase } from './playerBuffs.js'

const store = () => useGameStore.getState()
const inSandbox = () => store().qaSandboxRun === true

// 노점 창 훅을 설치할지: 개발 빌드 또는 테스트 세션(/test, QA 앱)만. 일반 주소(/)의 배포 빌드에는 없다.
export function stallQaHooksEnabled(env = import.meta.env) {
  return env?.DEV === true || isTestSession()
}

// ── 보스 목록 ───────────────────────────────────────────────────────────────────────────────────
// 살아 있는 보스 몸(enemyBodies). 마틸다(B01 모양)는 _isMatilda 표시로 뺀다 — 「보스 처치」가 마틸다를 죽이면 안 된다.
export function findLiveBosses({ type = null } = {}) {
  if (!inSandbox()) return []
  const out = []
  for (const body of enemyBodies.values()) {
    if (!body || body._enemyDead || body._isMatilda === true || typeof body._enemyHit !== 'function') continue
    if (!isBossType(body._enemyType) || (type && body._enemyType !== type)) continue
    out.push(body)
  }
  return out
}

function hitBody(body, damage) {
  if (!(damage > 0) || typeof body._enemyHit !== 'function') return false
  body._enemyHit(damage, { ignoreSightBlock: true, canCrit: false })
  return true
}

// 살아 있는 보스마다 체력을 비율 ratio(0~1)까지 깎는다(이미 그 아래면 그대로). 깎은 보스 수 > 0이면 true.
// 실제 피격 경로(_enemyHit)를 지나므로 격노 전환·HP 트리거(봉쇄선·왕복달리기·교무회의 소집)가 평소처럼 일어난다.
export function cutBossHpTo(ratio, { type = null } = {}) {
  if (!inSandbox() || !Number.isFinite(ratio) || ratio <= 0 || ratio >= 1) return false
  let cut = 0
  for (const body of findLiveBosses({ type })) {
    const now = body._enemyHpRatio?.()
    const maxHp = body._enemyMaxHp
    if (!Number.isFinite(now) || !(maxHp > 0) || now <= ratio) continue
    if (hitBody(body, (now - ratio) * maxHp)) cut += 1
  }
  return cut > 0
}

// 보스마다 격노 전환 체력까지(확장 보스 표의 enrageHpRatio — B11/B12 30%, 나머지 50%).
export function cutBossHpToEnrage() {
  if (!inSandbox()) return false
  let cut = 0
  for (const body of findLiveBosses()) {
    const ratio = (EXPANSION_BOSSES[body._enemyType]?.enrageHpRatio ?? 0.5) - 0.005
    if (cutBossHpTo(ratio, { type: body._enemyType })) cut += 1
  }
  return cut > 0
}

// 살아 있는 보스를 모두 처치한다(마틸다 제외). 처치 수를 돌려준다(0이면 실패).
export function killBosses() {
  if (!inSandbox()) return 0
  let killed = 0
  for (const body of findLiveBosses()) {
    const now = body._enemyHpRatio?.()
    const maxHp = body._enemyMaxHp
    const damage = Number.isFinite(now) && maxHp > 0 ? now * maxHp + 1 : 1e9
    if (hitBody(body, damage)) killed += 1
  }
  return killed
}

// ── 패턴 목록(버튼은 이 목록에서 만든다) ──────────────────────────────────────────────────────────
// B01~B04는 Enemy.jsx 안의 상태 머신이 기술을 고른다 — 아래 표의 id는 그 기술을 지금 시전 가능하게 만드는 손잡이다.
// hpMax: 그 기술이 체력 조건(이하)에서만 나오면, 강제 전에 체력을 그 아래로 깎는다. stageId: 그 스테이지에서만 나온다.
export const CLASSIC_BOSS_PATTERNS = Object.freeze([
  { bossType: 'B01', id: 'b01_charge', ko: '돌진 + 삼각자' },
  { bossType: 'B01', id: 'b01_compass', ko: '컴퍼스 원 그리기 (50%)', hpMax: 0.5 },
  { bossType: 'B02', id: 'b02_charge', ko: '돌진 + 출석부 내려찍기' },
  { bossType: 'B02', id: 'b02_blockade', ko: '복도 봉쇄선 (70·35%)', hpMax: 0.7, stageId: 'stage2' },
  { bossType: 'B02', id: 'b02_rollCall', ko: '지각생 호명 (50%)', hpMax: 0.5 },
  { bossType: 'B03', id: 'b03_charge', ko: '돌진 + 호루라기 피구공' },
  { bossType: 'B03', id: 'b03_shuttle', ko: '왕복달리기 (65·30%)', hpMax: 0.65, stageId: 'stage3' },
  { bossType: 'B04', id: 'b04_soupBlast', ko: '격노 국물 (50%)', hpMax: 0.5, stageId: 'stage4' },
  { bossType: 'B04', id: 'b04_charge', ko: '돌진 + 프라이팬 (2페이즈)', hpMax: 0.5 },
  { bossType: 'B04', id: 'b04_soupChain', ko: '국물 연쇄 폭발 (2페이즈)', hpMax: 0.5, stageId: 'stage4' },
].map((p) => Object.freeze(p)))

// 확장 보스(B05~B09·B11·B12)와 B10의 패턴 표. 같은 이름(B12 주판알 둘)은 하나로 묶는다(첫 id).
export function listTableBossPatterns() {
  const out = []
  const tables = [...Object.entries(EXPANSION_BOSSES), ...Object.entries(AUTHORED_ATTACK_BOSSES)]
  for (const [bossType, boss] of tables) {
    const seen = new Set()
    for (const p of boss.patterns ?? []) {
      const ko = p.nameKo ?? p.id
      if (seen.has(ko)) continue
      seen.add(ko)
      out.push(Object.freeze({
        bossType, id: p.id, ko,
        ...(Number.isFinite(p.hpRatioMax) ? { hpMax: p.hpRatioMax } : {}),
        ...(Number.isFinite(p.hpRatioMin) ? { hpMin: p.hpRatioMin } : {}),
      }))
    }
  }
  return Object.freeze(out)
}

export function listBossPatterns() {
  return Object.freeze([...CLASSIC_BOSS_PATTERNS, ...listTableBossPatterns()])
}

// 소환이 있는 보스(B05·B11·B12는 타이머, B10은 체력 85/50/25% 트리거).
export function listBossSummons() {
  const out = []
  for (const [bossType, boss] of [...Object.entries(EXPANSION_BOSSES), ...Object.entries(AUTHORED_ATTACK_BOSSES)]) {
    if (boss.summon) out.push(Object.freeze({ bossType, id: boss.summon.id, ko: boss.summon.nameKo ?? boss.summon.id }))
  }
  return Object.freeze(out)
}

function patternMeta(patternId) {
  return listBossPatterns().find((p) => p.id === patternId) ?? null
}

// 패턴을 지금 나오게 한다: 체력 조건이 있으면 먼저 깎고, 보스 몸의 _qaForceBossPattern을 부른다. 하나라도 받으면 true.
export function forceBossPattern(patternId) {
  if (!inSandbox()) return false
  const meta = patternMeta(patternId)
  if (!meta) return false
  let forced = 0
  for (const body of findLiveBosses({ type: meta.bossType })) {
    if (Number.isFinite(meta.hpMax) && (body._enemyHpRatio?.() ?? 1) > meta.hpMax) cutBossHpTo(meta.hpMax - 0.01, { type: meta.bossType })
    if (body._qaForceBossPattern?.(patternId) === true) forced += 1
  }
  return forced > 0
}

export function forceBossSummon({ type = null } = {}) {
  if (!inSandbox()) return false
  let forced = 0
  for (const body of findLiveBosses({ type })) if (body._qaForceSummon?.() === true) forced += 1
  return forced > 0
}

// ── Enemy.jsx 쪽(보스 한 마리의 ref 묶음을 받아 상태만 바꾼다 — 순수, 가짜 ref로 시험한다) ─────────────
// refs = { type, stats, hpRef, rb, chargeState, chargeStateElapsedRef, chargeDir, chefPhaseRef, compassRef, rollCallRef,
//          b02BlockadeRef, b03ShuttleRef, soupChainRef, expansionAttackRef, expansionSummonRef, queueVisualState }
export function forceQaBossPattern(refs, patternId) {
  if (!refs || typeof patternId !== 'string') return false
  const { type, stats } = refs
  const table = EXPANSION_BOSSES[type] ?? AUTHORED_ATTACK_BOSSES[type]
  if (table) {
    const state = refs.expansionAttackRef?.current
    if (!state || state.cancelled) return false
    const list = eligibleBossPatterns(table.patterns, refs.hpRef.current / stats.hp)
    const index = list.findIndex((p) => p.id === patternId)
    if (index < 0) return false
    // 다음 고르기(patterns[patternIndex % 길이])가 이 패턴이 되고, 지금 기술이 끝나면 쿨다운 없이 바로 고른다.
    state.patternIndex = index
    state.nextMs = state.ageMs
    state.nextSafetyMs = 0
    return true
  }
  const meta = CLASSIC_BOSS_PATTERNS.find((p) => p.id === patternId)
  if (!meta || meta.bossType !== type) return false
  switch (patternId) {
    case 'b01_compass':
      if (!stats.compassCircle) return false
      refs.compassRef.current.lastStartAgeMs = -Infinity
      return true
    case 'b02_rollCall':
      if (!stats.rollCall) return false
      refs.rollCallRef.current.lastStartAgeMs = -Infinity
      return true
    case 'b02_blockade':
      if (refs.b02BlockadeRef.current.phase !== 'idle') return false
      refs.b02BlockadeRef.current = createB02CorridorBlockadeState()
      return true
    case 'b03_shuttle':
      if (refs.b03ShuttleRef.current.phase !== 'idle') return false
      refs.b03ShuttleRef.current = createB03ShuttleRunState()
      return true
    case 'b04_soupBlast':
      // 체력 50% 아래로 깎이는 순간 한 번 나온다(위 forceBossPattern이 깎는다). 따로 바꿀 상태는 없다.
      return stats.chefBoss === true
    case 'b04_soupChain': {
      const chain = refs.soupChainRef.current
      if (!stats.soupChain || refs.chefPhaseRef.current !== CHEF_PHASE2 || chain.phase !== 'idle') return false
      chain.cooldownMs = Number.MAX_SAFE_INTEGER
      return true
    }
    default: {
      // 돌진(그 뒤 삼각자·출석부·피구공·프라이팬). 추격 중일 때만, 지금 로자리 쪽으로.
      if (!patternId.endsWith('_charge')) return false
      if (stats.chefBoss && refs.chefPhaseRef.current !== CHEF_PHASE2) return false
      if (!stats.charger && !stats.chefBoss) return false
      if (refs.chargeState.current !== 'chase') return false
      const t = refs.rb.current?.translation?.()
      if (!t) return false
      refs.chargeDir.current.set(playerPos.x - t.x, 0, playerPos.z - t.z)
      refs.chargeState.current = 'warn'
      refs.chargeStateElapsedRef.current = 0
      refs.queueVisualState?.('animPhase', 'warn')
      return true
    }
  }
}

export function forceQaBossSummon(refs) {
  if (!refs) return false
  const { type } = refs
  const expansion = EXPANSION_BOSSES[type]
  if (expansion?.summon) {
    const summon = expansion.summon
    const state = refs.expansionSummonRef.current ??= createBossSummonState(summon)
    if (Number.isFinite(summon.maxCount) && state.fired >= summon.maxCount) return false
    // 경고(배너·예고음) 뒤 소환 — 보스 프레임 루프가 평소 길로 낸다.
    state.nextFireMs = state.ageMs + (summon.warningMs ?? 0)
    state.warned = false
    return true
  }
  const authored = AUTHORED_ATTACK_BOSSES[type]
  if (authored?.summon) {
    const t = refs.rb.current?.translation?.()
    if (!t) return false
    const gameKey = store().gameKey
    pushBossSummon(gameKey, t.x, t.z, authored.typeCode)
    publishBossSummonWarning(gameKey, type)
    return true
  }
  return false
}

// ── 로자리 순간이동 ─────────────────────────────────────────────────────────────────────────────
export function teleportPlayerTo(x, z) {
  if (!inSandbox()) return false
  return requestQaTeleport({ x, z })
}

// Player.jsx가 프레임마다 부른다: 요청이 있으면 스테이지 이동 경계 안으로 당긴 자리(한 번만), 없으면 null.
export function takeClampedQaTeleport(stageId) {
  const pos = takeQaTeleport()
  return pos ? clampPlayerPosition(stageId, pos) : null
}

// 보스 옆(경기장 가운데 쪽으로 3u = 0.75블록)으로.
export function teleportNearBoss() {
  const body = findLiveBosses()[0]
  const t = body?.translation?.()
  if (!t) return false
  const len = Math.hypot(t.x, t.z)
  if (len < 0.01) return teleportPlayerTo(t.x, t.z + 3)
  return teleportPlayerTo(t.x - (t.x / len) * 3, t.z - (t.z / len) * 3)
}

// ── 조건이 맞으면 한 번 ────────────────────────────────────────────────────────────────────────
// 판 화면이 막 열리는 버튼(판 시작 직후)에서 쓴다: check()가 참이 되면 fn()을 한 번 부른다. 샌드박스가 끝나거나 시간이 지나면 그만둔다.
export function runWhenReady(check, fn, { timeoutMs = 8000, intervalMs = 100 } = {}) {
  if (!inSandbox()) return false
  const gameKey = store().gameKey
  const startedAt = Date.now()
  const timer = setInterval(() => {
    if (!inSandbox() || store().gameKey !== gameKey || Date.now() - startedAt > timeoutMs) { clearInterval(timer); return }
    let ready = false
    try { ready = check() === true } catch { ready = false }
    if (!ready) return
    clearInterval(timer)
    fn()
  }, intervalMs)
  return true
}

export const isPlaying = () => store().phase === 'playing'
export const isPlayerNear = (x, z, radius) => Math.hypot(playerPos.x - x, playerPos.z - z) <= radius

// ── 노점(창 훅을 감싼다) ─────────────────────────────────────────────────────────────────────────
function stallHook() {
  if (typeof window === 'undefined') return null
  return window.__classicCartQa ?? window.__bungeoppangStallQa ?? window.__marketStallQa ?? null
}

export function hasStallHook() {
  return inSandbox() && stallHook() != null
}

// 노점 하나를 부순다(주인이 화를 낸다). id는 스8 노점 장애물 id, 'all'이면 스8 넷 모두. 리어카·스7 노점은 id 없이.
export function smashStall(id = null) {
  if (!inSandbox()) return false
  const market = typeof window === 'undefined' ? null : window.__marketStallQa
  if (market) {
    if (id === 'all' || id == null) market.smashAll()
    else market.smash(id)
    return true
  }
  const hook = stallHook()
  if (!hook?.smash) return false
  hook.smash()
  return true
}

// 205초 덮개·셔터를 지금 내린다(리어카 덮개 / 스8 셔터). 스7 노점은 덮개가 없다.
export function shutterStallsNow() {
  if (!inSandbox() || typeof window === 'undefined') return false
  if (window.__marketStallQa?.shutter) { window.__marketStallQa.shutter(); return true }
  if (window.__classicCartQa?.cover) { window.__classicCartQa.cover(); return true }
  return false
}

// ── 퀘스트·상점·마틸다 ─────────────────────────────────────────────────────────────────────────
// 이번 샌드박스 판의 퀘스트 한 개를 그 단계로 놓는다: 'active'(물건 줍기 차례) | 'item-acquired'(돌려주기 차례).
export function setQaQuestStatus(questId, status) {
  if (!inSandbox() || !['active', 'item-acquired'].includes(status)) return false
  const s = store()
  const progress = s.questProgress?.[questId]
  if (!progress) return false
  const itemHeld = status === 'item-acquired'
  useGameStore.setState({ questProgress: { ...s.questProgress, [questId]: { ...progress, status, itemHeld } } })
  return true
}

// 상점 품목의 효과만 받는다(값·한도·거리 확인 없음). 사는 길(purchaseShopItem)과 같은 효과 계산.
export function applyShopItemEffect(itemId) {
  if (!inSandbox()) return false
  const effect = getStageShopItem(itemId)?.effect
  if (!effect) return false
  const s = store()
  const nowMs = getRuntimeElapsedMs(s.elapsedMs)
  let player = s.player
  if (effect.kind === SHOP_EFFECT_KINDS.HEAL) {
    player = { ...player, hp: Math.min(player.maxHp, player.hp + effect.hp), healFlashToken: (player.healFlashToken ?? 0) + 1 }
  } else if (effect.kind === SHOP_EFFECT_KINDS.MAX_HP) {
    player = { ...player, maxHp: player.maxHp + effect.hp, hp: player.hp + effect.hp, healFlashToken: (player.healFlashToken ?? 0) + 1 }
  } else if (effect.kind === SHOP_EFFECT_KINDS.BUFF) {
    player = { ...player, buffs: applyBuffPurchase(player.buffs, { itemId, stat: effect.stat, value: effect.value, durationMs: effect.durationMs }, nowMs) }
  } else if (effect.kind === SHOP_EFFECT_KINDS.TEXTBOOKS) {
    if (!hasShopTextbookDropListener()) return false
    emitShopTextbookDrops(Array.from({ length: effect.count }, (_, i) => {
      const angle = (i / effect.count) * Math.PI * 2
      return { x: playerPos.x + Math.cos(angle) * 0.35, z: playerPos.z + Math.sin(angle) * 0.35, value: effect.xpEach }
    }))
    return true
  } else {
    return false
  }
  useGameStore.setState({ player })
  return true
}

// 곰돌이 잠옷 막기: 이번 판에 막기 1회를 주고 마틸다 즉사 지점(killPlayer('matilda'))을 지금 부른다. 무적은 끈다.
export function matildaPajamaBlockNow() {
  if (!inSandbox() || store().phase !== 'playing') return false
  useGameStore.setState({ godMode: false, matildaDeathBlocksLeft: 1, pajamaGuardUntilMs: -1 })
  return store().killPlayer('matilda', { matildaId: null, matildaX: playerPos.x + 1.2, matildaZ: playerPos.z }) === false
}
