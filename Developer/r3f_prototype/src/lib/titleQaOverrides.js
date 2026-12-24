// DEV-only title preview overrides (2026-12-07), so the title can be screenshotted without an account:
//   ?qaTitleBosses=B05,B10,B04   boss line-up for this page load (newest first, at most 5; `none` = today's trio)
//   ?qaTitleOutfit=kendo         Rosari's outfit for this page load
//   ?qaTitleNikuoAt=0.5          park Nikuo at this point of his pass (cycle + fraction; 0.5 = first pass, halfway)
//   ?qaTitle=classic|escape|poster   pin one title look instead of the random pick (ids: src/title/looks/index.js)
// Read only: nothing is written anywhere. In a production build import.meta.env.DEV is false, so the reader is
// the constant `() => null` and the parsing code is dropped from the bundle.
import { isKnownPlayerOutfitId } from './playerOutfitIds.js'

function parseTitleQaOverrides(search, { displayableBosses = [], maxBosses = 5 } = {}) {
  const params = new URLSearchParams(search ?? '')
  const out = { bosses: null, outfit: null, nikuoAt: null, look: params.get('qaTitle') }
  if (params.has('qaTitleBosses')) {
    const raw = params.get('qaTitleBosses') ?? ''
    out.bosses = raw === '' || raw === 'none'
      ? []
      : [...new Set(raw.split(',').map((id) => id.trim().toUpperCase()))].filter((id) => displayableBosses.includes(id)).slice(0, maxBosses)
  }
  const outfit = params.get('qaTitleOutfit')
  if (isKnownPlayerOutfitId(outfit)) out.outfit = outfit
  const nikuoAt = Number(params.get('qaTitleNikuoAt') ?? NaN)
  if (params.has('qaTitleNikuoAt') && Number.isFinite(nikuoAt) && nikuoAt >= 0) out.nikuoAt = nikuoAt
  return out
}

export const readTitleQaOverrides = import.meta.env.DEV
  ? (options, search = typeof window !== 'undefined' ? window.location?.search : '') => parseTitleQaOverrides(search, options)
  : () => null
