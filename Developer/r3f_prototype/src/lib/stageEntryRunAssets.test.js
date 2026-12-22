import { afterEach, describe, expect, it, vi } from 'vitest'
import { getStageEntryRunAssetPlan, getStageQuestActionText, preloadStageEntryRunAssets, QUEST_ACTION_FONT, STAGE_ENTRY_SFX_IDS } from './stageEntryRunAssets.js'
import { getStageQuestDefinitions } from './quests.js'
import { SOUND_MAP } from './sfxRegistry.js'
import { getEffectiveBgmStageId, getStageBgmUrl, STAGE7_BGM_URL, STAGE8_BGM_URL } from '../components/Stage1Bgm.jsx'
import { STAGE_CONFIGS } from './stageConfig.js'
import { _resetBgmPrefetchForTests, prefetchBgm } from './bgmPrefetch.js'

const STAGE_IDS = [...new Set([...Object.keys(STAGE_CONFIGS ?? {}), ...Array.from({ length: 10 }, (_, i) => `stage${i + 1}`)])]

describe('stage-entry run assets (nothing loads mid-run)', () => {
  it("every track a stage's run can play is in that stage's entry preload", () => {
    for (const stageId of STAGE_IDS) {
      const { bgmUrls } = getStageEntryRunAssetPlan(stageId)
      const own = getStageBgmUrl(getEffectiveBgmStageId(stageId, null))
      if (own) expect(bgmUrls, stageId).toContain(own)
    }
    // Stage 8 clear → bus round switches to the village song mid-run.
    expect(getStageEntryRunAssetPlan('stage8').bgmUrls).toEqual([STAGE8_BGM_URL, STAGE7_BGM_URL])
    expect(getStageEntryRunAssetPlan('stage8').bgmUrls).toContain(getStageBgmUrl(getEffectiveBgmStageId('stage8', true)))
    // No other stage pays for the bus song.
    expect(getStageEntryRunAssetPlan('stage6').bgmUrls).toHaveLength(1)
  })

  it('loads the quest-notice font pieces for every character the stage quests can show', async () => {
    const withQuests = STAGE_IDS.filter((id) => getStageQuestDefinitions(id).length > 0)
    expect(withQuests).toContain('stage1')
    for (const id of withQuests) {
      const text = getStageQuestActionText(id)
      for (const quest of getStageQuestDefinitions(id)) for (const ch of quest.objective) expect(text, `${id} ${ch}`).toContain(ch)
    }
    const load = vi.fn(async () => [])
    vi.stubEnv('MODE', 'production')
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('Image', class { decode() { return Promise.resolve() } })
    vi.stubGlobal('fetch', vi.fn(async () => ({ type: 'basic', ok: true, arrayBuffer: async () => new ArrayBuffer(4) })))
    vi.stubGlobal('document', { fonts: { load } })
    try {
      void preloadStageEntryRunAssets('stage1')
      expect(load).toHaveBeenCalledWith(QUEST_ACTION_FONT, getStageQuestActionText('stage1'))
    } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs() }
  })

  it('preloads every registered sound effect', () => {
    expect([...STAGE_ENTRY_SFX_IDS].sort()).toEqual(Object.keys(SOUND_MAP).sort())
  })
})

describe('bgmPrefetch', () => {
  afterEach(() => { vi.unstubAllGlobals(); _resetBgmPrefetchForTests() })

  it('reads a same-origin track to the end once per session and never rejects on failure', async () => {
    const arrayBuffer = vi.fn(async () => new ArrayBuffer(4))
    const fetchMock = vi.fn(async () => ({ type: 'basic', ok: true, arrayBuffer }))
    vi.stubGlobal('fetch', fetchMock)
    await prefetchBgm('https://example.test/music/a.mp3')
    await prefetchBgm('https://example.test/music/a.mp3')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ mode: 'no-cors', credentials: 'include' })
    expect(arrayBuffer).toHaveBeenCalledTimes(1)

    const failing = vi.fn(async () => { throw new Error('offline') })
    vi.stubGlobal('fetch', failing)
    await expect(prefetchBgm('https://example.test/music/b.mp3')).resolves.toBeUndefined()
    await prefetchBgm('https://example.test/music/b.mp3') // failure is retried on the next entry
    expect(failing).toHaveBeenCalledTimes(2)
  })
})
