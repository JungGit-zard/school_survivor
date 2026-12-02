// Canonical list of savable Rosari wardrobe outfit ids (`titleSettings.playerOutfit`,
// `progress.outfitUnlocks/{id}`, ranking entry `outfitId`).
// Leaf module on purpose: titleSettings.js imports firebaseProgress.js, so the id list
// cannot live in titleSettings.js without an import cycle. Every JS allow-list reads this
// constant; database.rules.json cannot import JS, so databaseRules.test.js and
// firebaseProgressRules.test.js assert the rule strings match this list exactly.
// A rule that is missing an id silently rejects the whole progress save or the whole
// six-bucket ranking write, so deploy the rules before any client that emits a new id.
// 'prefect'(Stage 5 clear) and 'sportsDay'(Stage 6 clear) were added 2026-11-08 with their looks in
// rosariOutfits.js; outfitCatalog.js lists them and grants them on the matching stage clear.
//
// 'santa'(2026-11-29 Terry, 산타 코트) is a SEASONAL outfit: everyone may wear it until 12-25
// (lib/santaEvent.js isSantaEventActive). It is in PLAYER_OUTFIT_IDS (catalog / looks / wardrobe) but
// NOT in SAVABLE_PLAYER_OUTFIT_IDS: database.rules.json does not accept it, so it is never written to
// titleSettings.playerOutfit, progress.outfitUnlocks or a ranking entry. isPlayerOutfitId() keeps its
// old meaning (= savable / server-safe) so every save, normalizer and ranking path drops 'santa' on its own;
// isKnownPlayerOutfitId() is the "any id that has a look" check.
export const SEASONAL_OUTFIT_IDS = Object.freeze(['santa'])

// 'labcoat'(과학실 가운)·'pajama'(곰돌이 잠옷): 단추로 사는 옷(2026-11-29, outfitButtonPrices.js). 저장되는 id다.
// 'kendo'(검도부 도복)·'baseball'(야구부 유니폼)·'marchingBand'(밴드부 마칭 제복)·'library'(도서부 카디건):
// 단추 옷 2차(Terry 2026-12-02). database.rules.json이 이 id들을 받기 전에는 이 목록을 실은 클라이언트를 배포하지 않는다.
export const SAVABLE_PLAYER_OUTFIT_IDS = Object.freeze([
  'default', 'winter', 'raincoat', 'gym', 'apron', 'grad', 'prefect', 'sportsDay', 'labcoat', 'pajama',
  'kendo', 'baseball', 'marchingBand', 'library',
])

export const PLAYER_OUTFIT_IDS = Object.freeze([...SAVABLE_PLAYER_OUTFIT_IDS, ...SEASONAL_OUTFIT_IDS])

export const DEFAULT_PLAYER_OUTFIT = 'default'

// `default` is always owned and never stored under progress.outfitUnlocks; seasonal ids are never stored.
export const UNLOCKABLE_OUTFIT_IDS = Object.freeze(SAVABLE_PLAYER_OUTFIT_IDS.filter((id) => id !== DEFAULT_PLAYER_OUTFIT))

// Savable / server-safe ids only (the RTDB rule list). 'santa' is false here on purpose.
export function isPlayerOutfitId(value) {
  return typeof value === 'string' && SAVABLE_PLAYER_OUTFIT_IDS.includes(value)
}

// Any id with a wardrobe look, seasonal ones included. Never use this to gate a server write.
export function isKnownPlayerOutfitId(value) {
  return typeof value === 'string' && PLAYER_OUTFIT_IDS.includes(value)
}

export function isSeasonalOutfitId(value) {
  return typeof value === 'string' && SEASONAL_OUTFIT_IDS.includes(value)
}
