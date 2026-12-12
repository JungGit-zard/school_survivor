import { SOUND_MAP } from './sfxRegistry.js'
import { TITLE_BGM_URL as titleBgmUrl } from './titleBgm.js'

// SFX를 추가하면 이 두 상수를 의도적으로 올려야 한다. 자동 파생이 아니라 tripwire다.
// 2026-08-09: 78 → 81 (바이키티 커터칼 fire/snap/reload 3종).
// 2026-08-09: 81 → 84 (선긋기 slash/cross/expire 3종).
// 이전 값 75/76은 dogeYelp·stage2GuardWhistle·rzlWhistle 추가 때 갱신되지 않아
// 이미 실제 등록 수(78)와 어긋나 있었다.
// 2026-08-22: 84 → 87 (좀비 사망 발성 5종 추가, 구 zombieDeath/zombieHeavyDeath 2종 폐기).
// 2026-08-22: 87 → 90 (playerHeal/inuconBite/inuconHeal 음성형 SFX 추가).
// 2026-10-31: 90 → 91 (inuconBark 대리 피격 짖음 추가).
// 2026-11-08: 91 → 103 (Stage 5 호출 2종, B10 패턴 3종, Stage 6 6종, B03 셔틀런 착지 1종).
// 2026-11-14: 103 → 124 (신규 좀비 행동·사망 개그 21종, lib/enemyAbilitySfx.js).
// 2026-11-14: 124 → 125 (slteraRush — 상어 물기로 바뀐 옛 sharkFire 바이트를 슬테라 등장음으로 이전).
// 2026-11-15: 125 → 130 (슬테라 코믹 효과음 5종 slteraEngine/Flip/Land/Crash/Boost).
// 2026-11-17: 130 → 131 (gagChomp — 신규 좀비 2차 E91·E98 물기).
// 2026-11-19: 131 → 134 (Stage 6 운동회 순서표 stage6ProgAnnounce/CrowdCheer/DrumRollHit).
// 2026-11-29: 134 → 135 (santaSleighBells — 크리스마스 썰매 산타 등장 방울).
// 2026-12-01: 135 → 138 (Stage 7 버스 stage7BusHorn/stage7BusPass, B11 쇼타임 b11BusCall).
// 2026-12-05: 138 → 162 (노점·주인 12종 stall*/vendor*, 스8 상점·세일·셔터·뻥튀기 12종 shop*/buff*/stage8* — lib/stallSfx.js, lib/stageShopSfx.js).
// 2026-12-05: 162 → 178 (보스 필살기 업그레이드 16종 B01·B02·B03·B04·B05·B11·B12, soundmini).
// 2026-12-06: 178 → 180 (스8 치프 E119 떡메 e119MalletWindup/e119MalletSlam, soundmini).
// 2026-12-06: 180 → 182 (스8 보스 B12 주판알 튕기기 b12AbacusWindup/b12AbacusFlick, soundmini).
// 2026-12-06: 182 → 183 (리어카 덮개 stallCover).
// 2026-12-12: 183 → 191 (버스 판 8종 busRampageHorn/busDoorChime/busSquish1~3/busSquishBig/busDriverGo/busDriverEnd — lib/busRampageAudio.js, soundmini).
export const AUDIO_DIAGNOSTIC_SFX_COUNT = 191
export const AUDIO_DIAGNOSTIC_EXPECTED_COUNT = 192

// This is intentionally derived from the runtime SFX authority plus the
// shared title BGM CDN URL. It is not a second audio manifest.
export function getAudioDiagnosticCatalog() {
  return [
    ...Object.entries(SOUND_MAP).map(([logicalId, url]) => ({ logicalId, url, kind: 'sfx' })),
    { logicalId: 'titleBgm', url: titleBgmUrl, kind: 'bgm' },
  ]
}

export function validateAudioDiagnosticCatalog(catalog = getAudioDiagnosticCatalog()) {
  const ids = catalog.map((entry) => entry.logicalId)
  const uniqueIds = new Set(ids)
  const sfxEntries = catalog.filter((entry) => entry.kind === 'sfx')
  const bgmEntries = catalog.filter((entry) => entry.kind === 'bgm')
  return {
    valid: catalog.length === AUDIO_DIAGNOSTIC_EXPECTED_COUNT
      && sfxEntries.length === AUDIO_DIAGNOSTIC_SFX_COUNT
      && bgmEntries.length === 1
      && uniqueIds.size === catalog.length
      && ids.includes('titleBgm'),
    expectedCount: AUDIO_DIAGNOSTIC_EXPECTED_COUNT,
    actualCount: catalog.length,
    sfxCount: sfxEntries.length,
    bgmCount: bgmEntries.length,
    duplicateIds: ids.filter((id, index) => ids.indexOf(id) !== index),
  }
}

export function measureDecodedAudioBuffer(buffer) {
  const channels = Number(buffer?.numberOfChannels)
  const sampleRate = Number(buffer?.sampleRate)
  const durationSec = Number(buffer?.duration)
  const length = Number(buffer?.length)
  if (!Number.isInteger(channels) || channels < 1 || channels > 64) {
    throw new Error('Decoded audio has an invalid channel count.')
  }
  if (!Number.isFinite(sampleRate) || sampleRate < 1 || sampleRate > 384000) {
    throw new Error('Decoded audio has an invalid sample rate.')
  }
  if (!Number.isFinite(durationSec) || durationSec <= 0 || durationSec > 3600) {
    throw new Error('Decoded audio has an invalid duration.')
  }
  if (!Number.isInteger(length) || length < 1) {
    throw new Error('Decoded audio has no PCM samples.')
  }

  let samplePeak = 0
  let sumSquares = 0
  let sampleCount = 0
  let clippedSampleCount = 0
  for (let channel = 0; channel < channels; channel += 1) {
    const samples = buffer.getChannelData(channel)
    if (!samples || samples.length !== length) throw new Error('Decoded audio channel data is invalid.')
    for (const sample of samples) {
      if (!Number.isFinite(sample)) throw new Error('Decoded audio contains a non-finite PCM sample.')
      const magnitude = Math.abs(sample)
      samplePeak = Math.max(samplePeak, magnitude)
      sumSquares += sample * sample
      sampleCount += 1
      if (magnitude > 1) clippedSampleCount += 1
    }
  }

  const pcmRms = Math.sqrt(sumSquares / sampleCount)
  const pcmRmsDbfs = pcmRms > 0 ? 20 * Math.log10(pcmRms) : null
  const samplePeakDbfs = samplePeak > 0 ? 20 * Math.log10(samplePeak) : null
  const clippedSampleRatio = clippedSampleCount / sampleCount
  if (!Number.isFinite(sumSquares)
    || !Number.isFinite(samplePeak)
    || !Number.isFinite(pcmRms)
    || !Number.isFinite(clippedSampleRatio)
    || (pcmRmsDbfs !== null && !Number.isFinite(pcmRmsDbfs))
    || (samplePeakDbfs !== null && !Number.isFinite(samplePeakDbfs))) {
    throw new Error('Decoded audio measurement contains a non-finite derived value.')
  }

  return {
    durationSec,
    channels,
    sampleRate,
    samplePeak,
    samplePeakDbfs,
    pcmRms,
    pcmRmsDbfs,
    clippedSampleCount,
    clippedSampleRatio,
    hasSampleOvers: clippedSampleCount > 0,
  }
}

export async function runAudioDiagnostics({
  catalog = getAudioDiagnosticCatalog(),
  audioContext,
  fetchImpl = globalThis.fetch,
  signal,
  onProgress,
} = {}) {
  const catalogValidation = validateAudioDiagnosticCatalog(catalog)
  if (!catalogValidation.valid) {
    return buildFailureResult(catalog, catalogValidation, new Error('Audio diagnostic catalog contract is invalid.'))
  }
  if (!audioContext || typeof audioContext.decodeAudioData !== 'function') {
    return buildFailureResult(catalog, catalogValidation, new Error('Web Audio decodeAudioData is unavailable.'))
  }
  if (typeof fetchImpl !== 'function') {
    return buildFailureResult(catalog, catalogValidation, new Error('fetch is unavailable.'))
  }

  const rows = []
  for (const entry of catalog) {
    throwIfAborted(signal)
    let row
    try {
      const response = await fetchImpl(entry.url, { signal })
      if (!response?.ok) throw new Error(`Fetch failed (${response?.status ?? 'unknown status'}).`)
      const payload = await response.arrayBuffer()
      throwIfAborted(signal)
      const decoded = await audioContext.decodeAudioData(payload)
      row = { logicalId: entry.logicalId, url: entry.url, kind: entry.kind, status: 'ok', ...measureDecodedAudioBuffer(decoded) }
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) throw error
      row = { logicalId: entry.logicalId, url: entry.url, kind: entry.kind, status: 'error', error: formatDiagnosticError(error) }
    }
    rows.push(row)
    onProgress?.({ completed: rows.length, total: catalog.length, row })
  }

  const errorCount = rows.filter((row) => row.status === 'error').length
  return {
    status: errorCount === 0 ? 'complete' : 'complete-with-errors',
    catalog: catalogValidation,
    completed: rows.length,
    okCount: rows.length - errorCount,
    errorCount,
    rows,
  }
}

export function buildFailureResult(catalog, catalogValidation, error) {
  const message = formatDiagnosticError(error)
  const rows = catalog.map((entry) => ({
    logicalId: entry.logicalId,
    url: entry.url,
    kind: entry.kind,
    status: 'error',
    error: message,
  }))
  return {
    status: 'complete-with-errors',
    catalog: catalogValidation,
    completed: rows.length,
    okCount: 0,
    errorCount: rows.length,
    rows,
  }
}

function throwIfAborted(signal) {
  if (signal?.aborted) throw createAbortError()
}

function createAbortError() {
  const error = new Error('Audio diagnostics aborted.')
  error.name = 'AbortError'
  return error
}

function isAbortError(error) {
  return error?.name === 'AbortError'
}

function formatDiagnosticError(error) {
  const message = error instanceof Error ? error.message : String(error ?? 'Unknown error')
  return message.slice(0, 300)
}
