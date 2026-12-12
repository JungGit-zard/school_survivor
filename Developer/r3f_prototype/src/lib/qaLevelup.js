// 테스트 페이지 레벨업·무기 도구(P3, 2026-12-12). 레벨 올리기, 원하는 카드가 든 레벨업 화면, 무기 받기·만렙,
// 카드 바로 적용, 교과서·급식·단추 떨구기, 이누콘 기절.
// 안전: 모든 함수는 먼저 qaSandboxRun === true를 확인하고 아니면 아무것도 하지 않고 false를 돌려준다(G7).
// 레벨업 화면은 HUD를 고치지 않고 기존 pendingGuaranteedUpgradeChoiceKeys(보장 카드 칸)와 gainXp로 연다.
import { useGameStore } from '../store/useGameStore.js'
import { MAX_OWNED_WEAPONS, UPGRADE_EFFECTS, isUpgradeAvailable } from './upgrades.js'
import { WEAPON_CATALOG, getAllWeaponIds, isStarter } from './weaponCatalog.js'
import { XP_TO_NEXT_START, nextXpThreshold } from './xpCurve.js'
import { INUCON_RESPAWN_MS, resolveInucon } from './inucon.js'
import { getRuntimeElapsedMs } from './gameRuntimeTime.js'
import { playerPos } from './refs.js'
import { emitShopTextbookDrops } from './stageShops.js'
import { placeButtonDrop } from './buttonDrop.js'

export const QA_MAX_WEAPON_LEVEL = 5

const store = () => useGameStore.getState()
const inSandbox = () => store().qaSandboxRun === true

// 무기 하나의 강화 카드(획득 카드 제외), 카드 선언 순서.
export function weaponUpgradeKeys(weaponId) {
  return Object.keys(UPGRADE_EFFECTS).filter((key) => UPGRADE_EFFECTS[key].weapon === weaponId && UPGRADE_EFFECTS[key].kind !== 'acquire')
}

// 무기 획득 카드 키(없으면 null).
export function acquireKeyFor(weaponId) {
  return Object.keys(UPGRADE_EFFECTS).find((key) => UPGRADE_EFFECTS[key].weapon === weaponId && UPGRADE_EFFECTS[key].kind === 'acquire') ?? null
}

// 이 테스트 세션(메타 없는 기본 계정)에서 레벨업 화면에 나올 수 있는 카드인가. 계정 해금 무기의 획득 카드는
// 진행도를 불러오지 않는 테스트 세션에서 절대 나오지 않는다(weaponUnlocks.isUnlocked).
export function canShowInLevelupScreen(key) {
  const effect = UPGRADE_EFFECTS[key]
  if (!effect) return false
  if (effect.kind === 'player') return true
  if (effect.kind !== 'acquire') return false // 보유 무기 강화 카드는 무기 레벨 순번으로만 돈다(HUD limitDuplicate)
  return effect.skipAccountUnlock === true || isStarter(effect.weapon)
}

function xpToNextFor(level) {
  let xpToNext = XP_TO_NEXT_START
  for (let l = 1; l < level; l += 1) xpToNext = nextXpThreshold(xpToNext)
  return xpToNext
}

// 레벨만 N으로(레벨업 화면 없음). 최소 레벨 카드(바이키티 6, 선긋기·치비코 8 …)가 열린다.
export function setPlayerLevel(n) {
  if (!inSandbox()) return false
  const level = Math.max(1, Math.floor(Number(n) || 1))
  const { player } = store()
  useGameStore.setState({ player: { ...player, level, xp: 0, xpToNext: xpToNextFor(level) } })
  return true
}

// n번 레벨업: 다음 n레벨에 필요한 경험치를 채워 두고 gainXp(0) 한 번 — 게임의 레벨업 길 그대로(효과음 한 번,
// 레벨업 화면 n장 대기).
export function levelUpTimes(n = 1) {
  if (!inSandbox()) return false
  const count = Math.max(1, Math.floor(Number(n) || 1))
  const { player } = store()
  let need = 0
  let next = player.xpToNext
  for (let i = 0; i < count; i += 1) {
    need += next
    next = nextXpThreshold(next)
  }
  useGameStore.setState({ player: { ...player, xp: need } })
  store().gainXp(0)
  return true
}

// 카드 바로 적용·만렙 같은 직접 강화는 레벨업 화면 상태(phase·대기 레벨업 수)를 건드리지 않는다.
function keepLevelupState(fn) {
  const { phase, pendingLevelUps, pauseSource } = store()
  const result = fn()
  useGameStore.setState({ phase, pendingLevelUps, pauseSource })
  return result
}

// 무기 받기(계정 해금·10칸 제한 무시 — cheatAcquireWeapon) 후 그 무기 강화 카드로 targetLevel까지.
// 카드 고르는 순서는 게임과 같다: 남은 카드 중 (무기 레벨 − 1) 번째(HUD limitDuplicateWeaponUpgradeOptions).
export function grantWeapon(weaponId, targetLevel = 1) {
  if (!inSandbox() || !WEAPON_CATALOG[weaponId]) return false
  if (store().cheatAcquireWeapon(weaponId) !== true) return false
  const target = Math.min(QA_MAX_WEAPON_LEVEL, Math.max(1, Math.floor(Number(targetLevel) || 1)))
  const keys = weaponUpgradeKeys(weaponId)
  keepLevelupState(() => {
    for (let guard = 0; guard < 16; guard += 1) {
      const { player, weapons } = store()
      const level = weapons[weaponId]?.level ?? 0
      if (level >= target) break
      const available = keys.filter((key) => isUpgradeAvailable(UPGRADE_EFFECTS[key], player.level, weapons, player))
      if (available.length === 0) break
      store().applyUpgrade(available[(Math.max(1, level) - 1) % available.length])
    }
  })
  return true
}

export function maxWeapon(weaponId) {
  return grantWeapon(weaponId, QA_MAX_WEAPON_LEVEL)
}

// 모든 무기 만렙(limit가 있으면 카탈로그 순서로 그 수만큼 — 이미 든 무기 포함 활성 수가 limit를 넘지 않게).
export function grantAllWeapons({ limit = Infinity, level = QA_MAX_WEAPON_LEVEL } = {}) {
  if (!inSandbox()) return false
  for (const id of getAllWeaponIds()) {
    const active = Object.values(store().weapons).filter((w) => w.active).length
    if (!store().weapons[id]?.active && active >= limit) continue
    grantWeapon(id, level)
  }
  return true
}

// 카드 하나를 레벨업 화면 없이 바로 적용. 획득 카드는 무기 받기, 나머지는 applyUpgrade.
// 돌려주는 값: true | false(샌드박스 아님) | 문자열(적용할 수 없는 이유).
export function applyCardNow(key) {
  if (!inSandbox()) return false
  const effect = UPGRADE_EFFECTS[key]
  if (!effect) return '알 수 없는 카드'
  if (effect.kind === 'acquire') return grantWeapon(effect.weapon, 1)
  const { player, weapons } = store()
  if (effect.weapon && !weapons[effect.weapon]?.active) return `${WEAPON_CATALOG[effect.weapon]?.label ?? effect.weapon}을(를) 먼저 받아야 합니다`
  if (!isUpgradeAvailable(effect, player.level, weapons, player)) return '지금은 적용할 수 없는 카드입니다 (최대치·최소 레벨)'
  keepLevelupState(() => store().applyUpgrade(key))
  return true
}

// 이 카드가 레벨업 화면에 나오게 준비: 최소 레벨까지 올리고 선행 무기를 쥐여 준다.
function prepareCard(key) {
  const effect = UPGRADE_EFFECTS[key]
  if (!effect) return
  const needs = [effect.requiresActiveWeapon, ...(effect.requiresActiveWeapons ?? [])].filter(Boolean)
  for (const id of needs) if (!store().weapons[id]?.active) grantWeapon(id, 1)
  // 레벨업 한 번이 더 올라가므로 최소 레벨 − 1에 맞춘다.
  if (effect.minLevel != null && store().player.level < effect.minLevel - 1) setPlayerLevel(effect.minLevel - 1)
}

// keys(문자열 또는 배열)를 보장 카드 칸에 넣고 레벨업 화면 한 장을 연다.
export function openLevelupWith(keys) {
  if (!inSandbox()) return false
  const list = (Array.isArray(keys) ? keys : [keys]).filter((key) => typeof key === 'string' && UPGRADE_EFFECTS[key])
  for (const key of list) prepareCard(key)
  const rest = store().pendingGuaranteedUpgradeChoiceKeys.filter((key) => !list.includes(key))
  useGameStore.setState({ pendingGuaranteedUpgradeChoiceKeys: [...list, ...rest] })
  return levelUpTimes(1)
}

// 무기 10칸 꽉 참 → 교체 창: 치비코 포함 정확히 10개를 쥔 뒤 하나코 획득 카드(계정 해금 없이 나오는 카드)로 레벨업.
export function openWeaponReplacement() {
  if (!inSandbox()) return false
  const fillers = ['chibiko', ...getAllWeaponIds().filter((id) => id !== 'chibiko' && id !== 'hanako' && id !== 'bikittyCutter' && id !== 'lineDraw')]
  for (const id of fillers) {
    const active = Object.values(store().weapons).filter((w) => w.active).length
    if (active >= MAX_OWNED_WEAPONS) break
    if (!store().weapons[id]?.active) grantWeapon(id, 1)
  }
  const active = Object.values(store().weapons).filter((w) => w.active)
  if (active.length !== MAX_OWNED_WEAPONS || !store().weapons.chibiko?.active || store().weapons.hanako?.active) return false
  return openLevelupWith('acquireHanako')
}

// 이누콘을 쥐여 주고 바로 기절시킨다(35초 뒤 복귀).
export function faintInucon() {
  if (!inSandbox()) return false
  if (!store().weapons.inucon?.active) grantWeapon('inucon', 1)
  const s = store()
  const now = getRuntimeElapsedMs(s.elapsedMs)
  const cur = resolveInucon(s, now)
  if (!cur) return false
  useGameStore.setState({ inucon: { ...cur, hp: 0, fainted: true, respawnAtMs: now + INUCON_RESPAWN_MS } })
  return true
}

function nearPlayer(dist = 1.6) {
  const a = Math.random() * Math.PI * 2
  return { x: playerPos.x + Math.sin(a) * dist, z: playerPos.z + Math.cos(a) * dist }
}

// 교과서(경험치) 몇 권을 로자리 옆에 떨군다. 받을 판(Enemies)이 없으면 false.
export function dropTextbooks(count = 3, value = 5) {
  if (!inSandbox()) return false
  const drops = Array.from({ length: count }, () => ({ ...nearPlayer(1.4 + Math.random()), value }))
  return emitShopTextbookDrops(drops)
}

// 급식(우유·밥 중 하나). LunchItems.jsx는 판 화면 청크에 있어 판이 열려 있으면 이미 읽혀 있다 — 목록 청크에 넣지 않으려고 늦게 읽는다.
export function dropLunch() {
  if (!inSandbox()) return false
  const { x, z } = nearPlayer(1.8)
  return import('../components/LunchItems.jsx').then((m) => inSandbox() && m.emitRztLunchFoodDrop({ x, z }))
}

// 단추(옷 화폐) 하나. 한 스테이지 상한(30)은 그대로 지킨다. 주운 단추는 이 페이지 메모리에만 남는다(저장 없음).
export function dropButton() {
  if (!inSandbox()) return false
  const { x, z } = nearPlayer(1.6)
  return placeButtonDrop([x, 0, z], store().runButtons ?? 0)
}

export const qaLevelup = Object.freeze({
  setPlayerLevel, levelUpTimes, grantWeapon, maxWeapon, grantAllWeapons, applyCardNow, openLevelupWith,
  openWeaponReplacement, faintInucon, dropTextbooks, dropLunch, dropButton,
})
