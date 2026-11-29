// Player title/settings runtime layer.
// Durable player settings live only in Firebase users/{uid}. Admin/dev config remains separate.
import { getFirebaseProgressRuntimeSnapshot, isFirebaseProgressHydrated, peekFirebaseProgress, readFirebasePlayerProgressOrDefault, requestCloudProgressSave, updateFirebasePlayerProgress } from './firebaseProgress.js'
import { detectInitialLocale, isSupportedLocale, setLocale } from './i18n.js'
import { isPlayerAppearance } from './playerAppearance.js'
import { DEFAULT_PLAYER_OUTFIT as CANONICAL_DEFAULT_PLAYER_OUTFIT, PLAYER_OUTFIT_IDS as CANONICAL_PLAYER_OUTFIT_IDS, isPlayerOutfitId, isSeasonalOutfitId } from './playerOutfitIds.js'
import { isOutfitSeasonOpen } from './outfitCatalog.js'
import { setScientificNotation } from './numberFormat.js'

export const SETTINGS_STORAGE_KEY = 'school_survivor:titleSettings'

export const DEFAULT_SETTINGS = {
  vibration: true,
  reducedEffects: false,
  hitCameraShake: true,
  // 무한 모드에서 점수가 끝없이 자란다. 켜면 3.6e5처럼 짧게 적는다.
  scientificNotation: false,
  // 계정에 저장된 언어가 없으면 브라우저 언어를 그대로 쓴다.
  language: null,
  unlockAllWeaponsCheat: false,
  unlockAllStagesCheat: false,
}

// 게스트 설정은 이번 접속(탭) 메모리에만 둔다. 영구 저장은 Firebase users/{uid}뿐이라
// localStorage에는 쓰지 않는다. 새로고침하면 사라지는 것이 정책이다.
let guestSessionSettings = {}

export function loadGuestSessionSettings() {
  return { ...DEFAULT_SETTINGS, ...guestSessionSettings }
}

export function saveGuestSessionSettings(patch) {
  if (!patch || typeof patch !== 'object') return
  guestSessionSettings = { ...guestSessionSettings, ...patch }
}

export function _resetGuestSessionSettingsForTests() {
  guestSessionSettings = {}
  sessionSeasonalOutfit = null
}

// 기간 한정 의상(산타 코트) 선택은 이번 탭 메모리에만 둔다 — 로그인 여부와 무관하게 클라우드·저장소에 쓰지 않는다
// (database.rules.json이 'santa'를 받지 않는다, 2026-11-29). 저장된 playerOutfit은 그대로 남아 있다가
// 기간이 끝나거나 다른 옷을 고르면 다시 쓰인다.
let sessionSeasonalOutfit = null

// 지금 입기로 고른 기간 한정 의상 id. 기간이 닫혔으면 null (→ 저장된 옷으로 돌아간다).
export function loadSessionSeasonalOutfit(date = new Date()) {
  return sessionSeasonalOutfit && isOutfitSeasonOpen(sessionSeasonalOutfit, date) ? sessionSeasonalOutfit : null
}

export function loadTitleSettings() {
  const settings = readFirebasePlayerProgressOrDefault().titleSettings ?? DEFAULT_SETTINGS
  return {
    ...(isPlayerAppearance(settings.playerAppearance)
      ? { playerAppearance: settings.playerAppearance } : {}),
    // Rosari wardrobe outfit: separate axis from playerAppearance. Unknown values are dropped (=> 'default').
    ...(isPlayerOutfitId(settings.playerOutfit)
      ? { playerOutfit: settings.playerOutfit } : {}),
    language: isSupportedLocale(settings.language) ? settings.language : DEFAULT_SETTINGS.language,
    vibration: typeof settings.vibration === 'boolean' ? settings.vibration : DEFAULT_SETTINGS.vibration,
    reducedEffects: typeof settings.reducedEffects === 'boolean' ? settings.reducedEffects : DEFAULT_SETTINGS.reducedEffects,
    hitCameraShake: typeof settings.hitCameraShake === 'boolean' ? settings.hitCameraShake : DEFAULT_SETTINGS.hitCameraShake,
    unlockAllWeaponsCheat: typeof settings.unlockAllWeaponsCheat === 'boolean'
      ? settings.unlockAllWeaponsCheat
      : DEFAULT_SETTINGS.unlockAllWeaponsCheat,
    unlockAllStagesCheat: typeof settings.unlockAllStagesCheat === 'boolean'
      ? settings.unlockAllStagesCheat
      : DEFAULT_SETTINGS.unlockAllStagesCheat,
  }
}

export function saveTitleSettings(settings) {
  updateFirebasePlayerProgress((progress) => {
    progress.titleSettings = {
      ...loadTitleSettings(),
      ...settings,
    }
    return progress
  })
}

// Rosari wardrobe outfit (titleSettings.playerOutfit). Separate axis from playerAppearance.
// Canonical ids live in src/lib/playerOutfitIds.js (also read by firebaseProgress.js and pinned
// against database.rules.json by tests); absent or unknown => 'default'.
export const PLAYER_OUTFIT_IDS = CANONICAL_PLAYER_OUTFIT_IDS
export const DEFAULT_PLAYER_OUTFIT = CANONICAL_DEFAULT_PLAYER_OUTFIT
const isPlayerOutfit = isPlayerOutfitId

// Same source rule as Player.jsx appearance: hydrated account => account setting,
// guest => this tab's session memory, signed-in but not yet hydrated => default.
export function loadPlayerOutfit() {
  const seasonal = loadSessionSeasonalOutfit()
  if (seasonal) return seasonal
  if (isFirebaseProgressHydrated()) {
    const outfit = loadTitleSettings().playerOutfit
    return isPlayerOutfit(outfit) ? outfit : DEFAULT_PLAYER_OUTFIT
  }
  if (getFirebaseProgressRuntimeSnapshot().uid) return DEFAULT_PLAYER_OUTFIT
  const outfit = loadGuestSessionSettings().playerOutfit
  return isPlayerOutfit(outfit) ? outfit : DEFAULT_PLAYER_OUTFIT
}

// Resolves true when the choice is stored where it belongs (account cloud save or guest
// session memory), false when it could not be stored (unknown id, account not hydrated,
// cloud save rejected/failed).
// A seasonal id (santa) is kept in session memory only and resolves true without any write.
export async function savePlayerOutfit(playerOutfit) {
  if (isSeasonalOutfitId(playerOutfit)) {
    if (!isOutfitSeasonOpen(playerOutfit)) return false
    sessionSeasonalOutfit = playerOutfit
    return true
  }
  if (!isPlayerOutfit(playerOutfit)) return false
  sessionSeasonalOutfit = null
  if (isFirebaseProgressHydrated()) {
    const uid = getFirebaseProgressRuntimeSnapshot().uid
    const previous = readFirebasePlayerProgressOrDefault().titleSettings?.playerOutfit
    saveTitleSettings({ playerOutfit })
    let saved = false
    try { saved = (await requestCloudProgressSave()) === true } catch { saved = false }
    // A rejected/failed save must not leave the unsaved value in the runtime: every later
    // whole-progress save would carry it again (and be rejected again if Rules refuse it).
    if (!saved && isFirebaseProgressHydrated() && getFirebaseProgressRuntimeSnapshot().uid === uid) {
      updateFirebasePlayerProgress((progress) => {
        const { playerOutfit: _unsaved, ...rest } = progress.titleSettings ?? {}
        progress.titleSettings = isPlayerOutfit(previous) ? { ...rest, playerOutfit: previous } : rest
        return progress
      })
    }
    return saved
  }
  if (getFirebaseProgressRuntimeSnapshot().uid) return false
  saveGuestSessionSettings({ playerOutfit })
  return true
}

// 계정에 저장된 언어를 런타임에 적용한다. 저장값이 없으면 브라우저 언어로 되돌린다.
export function applyLanguage(language) {
  setLocale(isSupportedLocale(language) ? language : detectInitialLocale())
}

export function applyReducedEffects(reducedEffects) {
  if (typeof document === 'undefined') return
  if (reducedEffects) {
    document.documentElement.dataset.reducedEffects = 'true'
  } else {
    document.documentElement.removeAttribute('data-reduced-effects')
  }
}

export function applyHitCameraShake(hitCameraShake) {
  if (typeof document === 'undefined') return
  if (hitCameraShake === false) {
    document.documentElement.dataset.hitCameraShake = 'false'
  } else {
    document.documentElement.removeAttribute('data-hit-camera-shake')
  }
}

export function applyScientificNotation(scientific) {
  setScientificNotation(scientific === true)
}

export function vibrateFeedback(pattern = 18) {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  // Remote account settings are only readable after the authenticated snapshot is applied.
  if (!isFirebaseProgressHydrated()) return
  // Per-hit path: read the one flag, never clone the whole progress.
  if (peekFirebaseProgress('titleSettings', 'vibration') === false) return
  navigator.vibrate(pattern)
}

export async function unlockAllNonStarterWeapons() {
  const [{ getAllWeaponIds, isStarter }, { setUnlocked: setWeaponUnlocked }] = await Promise.all([
    import('./weaponCatalog.js'),
    import('./weaponUnlocks.js'),
  ])
  for (const id of getAllWeaponIds()) {
    if (!isStarter(id)) setWeaponUnlocked(id)
  }
}

export function unlockAllStagesForDevCheat() {
  saveTitleSettings({ unlockAllStagesCheat: true })
}
