// 테스트 페이지 샌드박스 빌드(P3, 2026-12-12): 이번 샌드박스 판 하나에만 패시브 레벨·무기 영구 강화·보스 패시브·옷을 입힌다.
// startTestRun(stageId, { outfitId, build })이 resetGame 직후 부른다. 기준은 메타가 없는 기본 계정(D1)이다 —
// 빌드에 적지 않은 항목은 0(패시브·영구 강화·보스 패시브 없음, 옷은 지금 판 옷 그대로).
// 안전: qaSandboxRun !== true면 아무것도 하지 않고 false. titleSettings·진행도·저장에는 한 글자도 쓰지 않는다
// (스토어 메모리만 바꾼다). 다음 resetGame(새 판·다시 시작)은 전부 기본값으로 다시 만든다 — 아래 구독이
// 테스트 세션에서 resetGame이 그대로 물려받는 보스 패시브까지 원래 값으로 되돌린다.
import { _qaBuildHelpers, buildInitialPlayer, useGameStore } from '../store/useGameStore.js'
import { PASSIVE_CATALOG, clampPassiveLevel } from './passiveCatalog.js'
import { MAX_WEAPON_PERMANENT_LEVEL, WEAPON_PERMANENT_UPGRADE_PLANS } from './weaponPermanentUpgrades.js'
import { BOSS_PASSIVE_ITEMS } from './bossPassiveItems.js'
import { getOutfitStats, isOutfitId } from './outfitCatalog.js'

export const QA_RUN_BUILD_READY = true

export const QA_PASSIVE_IDS = Object.freeze(Object.keys(PASSIVE_CATALOG))
export const QA_PERMANENT_PLAN_IDS = Object.freeze(Object.keys(WEAPON_PERMANENT_UPGRADE_PLANS))
export const QA_BOSS_PASSIVE_IDS = Object.freeze(Object.keys(BOSS_PASSIVE_ITEMS))

const inSandbox = () => useGameStore.getState().qaSandboxRun === true

// 'max' | 숫자(전부 같은 레벨) | { id: level }
export function normalizeQaPassiveLevels(value) {
  const out = {}
  for (const id of QA_PASSIVE_IDS) {
    const raw = value === 'max' ? PASSIVE_CATALOG[id].maxLevel
      : typeof value === 'number' ? value
        : value?.[id] === 'max' ? PASSIVE_CATALOG[id].maxLevel : value?.[id]
    const level = clampPassiveLevel(id, raw)
    if (level > 0) out[id] = level
  }
  return out
}

// 숫자(전 무기 같은 레벨) | { weaponId: level }. 모든 계획 무기에 0..10 정수를 채운다(빠진 무기는 0 —
// 저장된 영구 강화로 떨어지지 않게).
export function normalizeQaPermanentLevels(value) {
  const out = {}
  for (const id of QA_PERMANENT_PLAN_IDS) {
    const raw = typeof value === 'number' ? value : value?.[id]
    const n = Math.floor(Number(raw) || 0)
    out[id] = Math.min(MAX_WEAPON_PERMANENT_LEVEL, Math.max(0, n))
  }
  return out
}

// 'all' | [itemId…] | { itemId: true }
export function normalizeQaBossPassives(value) {
  const ids = value === 'all' ? QA_BOSS_PASSIVE_IDS
    : Array.isArray(value) ? value
      : Object.keys(value ?? {}).filter((id) => value[id] === true)
  const out = {}
  for (const id of ids) if (QA_BOSS_PASSIVE_IDS.includes(id)) out[id] = true
  return out
}

let override = null // { unlocks, base } — 이번 판에 넣은 보스 패시브 객체와 그 전 값

export function applyQaRunBuild({ passiveLevels = null, permanentLevels = null, bossPassives = null, outfitId = null } = {}) {
  if (!inSandbox()) return false
  const { buildInitialWeapons, buildGrowthMultiplier, applyMagnetPassive } = _qaBuildHelpers
  const s = useGameStore.getState()
  const levels = normalizeQaPassiveLevels(passiveLevels)
  const runOutfitId = isOutfitId(outfitId) ? outfitId : s.runOutfitId
  const unlocks = normalizeQaBossPassives(bossPassives)
  applyMagnetPassive(levels)
  if (!override) override = { base: s.bossPassiveUnlocks }
  override.unlocks = unlocks
  useGameStore.setState({
    runOutfitId,
    matildaDeathBlocksLeft: getOutfitStats(runOutfitId).matildaDeathBlocks,
    player: buildInitialPlayer(levels, runOutfitId),
    weapons: buildInitialWeapons(levels, { applyPermanent: true, bossPassiveUnlocks: unlocks, permanentLevels: normalizeQaPermanentLevels(permanentLevels) }),
    bossPassiveUnlocks: unlocks,
    growthMultiplier: buildGrowthMultiplier(levels),
    inucon: null,
  })
  return true
}

// 판이 새로 열릴 때마다(gameKey): 진행도를 불러오지 않은 테스트 세션의 resetGame은 보스 패시브를 지난 판 메모리에서
// 그대로 가져온다(useGameStore resetGame: progressReady ? load : get()). 우리가 넣은 값이면 원래 값으로 되돌리고
// 무기도 그 값으로 다시 만든다 — resetGame이 같은 경우에 쓰는 식(패시브 0, 영구 강화 없음) 그대로다.
useGameStore.subscribe((s) => s.gameKey, () => {
  if (!override) return
  const { unlocks, base } = override
  override = null
  const s = useGameStore.getState()
  if (s.bossPassiveUnlocks !== unlocks) return
  useGameStore.setState({
    bossPassiveUnlocks: base,
    weapons: _qaBuildHelpers.buildInitialWeapons({}, { applyPermanent: false, bossPassiveUnlocks: base }),
  })
})
