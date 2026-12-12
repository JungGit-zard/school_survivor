// 소리 섹션(P5) 검사: 게임의 소리 목록마다 버튼이 있고, 버튼은 게임과 같은 소리 길(emitSfx)로만 울리며
// 게임 상태(스토어)를 바꾸지 않는다. 음악은 roomRadio로만 바꾼다(acquireStreamingBgm 직접 호출 없음).
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const emitted = []
const voices = []
const radio = []
const played = []

vi.mock('../../../lib/sfxEvents.js', () => ({
  emitSfx: (event) => { emitted.push(event) },
  subscribeSfx: () => () => {},
}))
vi.mock('../../../lib/dialogueVoice.js', async (importOriginal) => ({
  ...(await importOriginal()),
  playDialogueVoice: (text, profile, options) => { voices.push({ text, profile, options }); return () => {} },
  stopDialogueVoice: () => { voices.push({ stop: true }) },
}))
vi.mock('../../../lib/roomRadio.js', async (importOriginal) => {
  const actual = await importOriginal()
  const state = { trackId: null, soundingId: null }
  return {
    ...actual,
    roomRadio: {
      play: (id) => { radio.push(['play', id]); state.trackId = id; return state },
      stop: () => { radio.push(['stop']); state.trackId = null; return state },
      next: () => { radio.push(['next']); return state },
      prev: () => { radio.push(['prev']); return state },
      getState: () => state,
      subscribe: () => () => {},
    },
  }
})
vi.mock('../../../lib/sfxRegistry.js', async (importOriginal) => ({
  ...(await importOriginal()),
  playSfx: (id, volume, options) => { played.push({ id, volume, options }) },
}))
vi.mock('../../../lib/marketAmbience.js', async (importOriginal) => ({
  ...(await importOriginal()),
  startMarketAmbience: () => ({ setLevel: () => {}, stop: () => {} }),
}))
vi.mock('../../../lib/audioDiagnostics.js', async (importOriginal) => ({
  ...(await importOriginal()),
  runAudioDiagnostics: async () => ({ status: 'complete', okCount: 1, errorCount: 0, rows: [{ logicalId: 'x', status: 'ok' }] }),
}))

const { default: AUDIO, BOSS_SHOWTIME_CUES, SILENT_TAP_BUTTON_IDS, markSilentTap } = await import('./audio.js')
const { ALL_BUTTONS, validateButtons } = await import('./index.js')
const { SOUND_MAP, getSfxCatalog } = await import('../../../lib/sfxRegistry.js')
const { UI_SFX, UI_SFX_KINDS } = await import('../../../lib/uiSfx.js')
const { ROOM_RADIO_TRACKS } = await import('../../../lib/roomRadio.js')
const { DIALOGUE_VOICE_PROFILES } = await import('../../../lib/dialogueVoice.js')
const { ENEMY_ABILITY_SFX, EXPANSION_BEHAVIOR_SFX, MARKET_CHIEF_ABILITY_SFX, NOVEL2_ABILITY_SFX } = await import('../../../lib/enemyAbilitySfx.js')
const { STAGE6_SFX } = await import('../../../lib/stage6AssemblySpeech.js')
const { STAGE6_CELEBRATION_SFX } = await import('../../../lib/stage6ProgrammeSfx.js')
const { STALL_SFX, VENDOR_VOICE_SFX } = await import('../../../lib/stallSfx.js')
const { MARKET_EVENT_SFX, SHOP_SFX } = await import('../../../lib/stageShopSfx.js')
const { STAGE5_CALL_SFX } = await import('../../../lib/stage5CallLane.js')
const { B10_SFX } = await import('../../../lib/stage5ViceBoss.js')
const { useGameStore } = await import('../../../store/useGameStore.js')

const ids = new Set(ALL_BUTTONS.map((b) => b.id))
const byId = (id) => ALL_BUTTONS.find((b) => b.id === id)
const ctx = { toast: vi.fn(), info: vi.fn() }

function press(id) {
  const b = byId(id)
  expect(b, id).toBeTruthy()
  b.action(ctx)
  vi.runAllTimers()
}

beforeEach(() => {
  vi.useFakeTimers()
  emitted.length = 0; voices.length = 0; radio.length = 0; played.length = 0
})
afterEach(() => { vi.useRealTimers() })

describe('audio section coverage (P5)', () => {
  it('buttons are valid and live in the audio / bosses sections', () => {
    expect(validateButtons(AUDIO)).toEqual([])
    for (const b of AUDIO) expect(['audio', 'bosses']).toContain(b.section)
    for (const b of AUDIO) expect(b.ko, b.id).toMatch(/\S/)
  })

  it('every SFX id in the registry has a button (a-sfx), labelled under a Korean category', () => {
    const catalog = getSfxCatalog()
    expect(catalog.length).toBe(Object.keys(SOUND_MAP).length)
    for (const { id } of catalog) expect(ids.has(`a-sfx:${id}`), id).toBe(true)
    for (const b of AUDIO.filter((x) => x.id.startsWith('a-sfx:'))) expect(b.group).toMatch(/[가-힣]/)
  })

  it('every UI sound kind, BGM track, voice profile and stage cue table entry has a button', () => {
    for (const kind of UI_SFX_KINDS) expect(ids.has(`a-ui:${kind}`), kind).toBe(true)
    for (const track of ROOM_RADIO_TRACKS) expect(ids.has(`a-bgm:${track.id}`), track.id).toBe(true)
    for (const profile of Object.keys(DIALOGUE_VOICE_PROFILES)) expect(ids.has(`a-voice:${profile}`), profile).toBe(true)
    const tables = [
      ['a-stage:s5', STAGE5_CALL_SFX], ['a-stage:b10', B10_SFX], ['a-stage:s6', STAGE6_SFX], ['a-stage:stall', STALL_SFX],
      ['a-stage:s8', MARKET_EVENT_SFX], ['a-stage:shop', SHOP_SFX],
      ...Object.entries(VENDOR_VOICE_SFX).map(([voice, table]) => [`a-stage:vendor-${voice}`, table]),
    ]
    for (const [prefix, table] of tables) for (const key of Object.keys(table)) expect(ids.has(`${prefix}:${key}`), `${prefix}:${key}`).toBe(true)
    for (const moment of Object.keys(STAGE6_CELEBRATION_SFX)) expect(ids.has(`a-stage:s6-cheer:${moment}`), moment).toBe(true)
    for (const [prefix, table] of [['a-enemy', ENEMY_ABILITY_SFX], ['a-enemy2', NOVEL2_ABILITY_SFX], ['a-enemy-chief', MARKET_CHIEF_ABILITY_SFX], ['a-behavior', EXPANSION_BEHAVIOR_SFX]]) {
      for (const [key, moments] of Object.entries(table)) for (const moment of Object.keys(moments)) expect(ids.has(`${prefix}:${key}:${moment}`), `${prefix}:${key}:${moment}`).toBe(true)
    }
    for (const item of ['a-matilda:countdown', 'a-matilda:spawn', 'a-matilda:caught', 'a-events:portal', 'a-events:sltera-pass', 'a-ambience:on', 'a-ambience:off', 'a-crowd', 'a-check', 'a-bgm-stop', 'a-bgm-handover']) {
      expect(ids.has(item), item).toBe(true)
    }
  })

  it('a SFX button plays exactly that id through emitSfx (the in-game path)', () => {
    press('a-sfx:pencilFire')
    expect(emitted).toEqual([expect.objectContaining({ id: 'pencilFire', volume: 1 })])
    press(`a-ui:${UI_SFX_KINDS[0]}`)
    expect(emitted.at(-1)).toMatchObject({ id: UI_SFX[UI_SFX_KINDS[0]].id, ui: true })
  })

  it('every sound any audio button emits is a registered SFX id, and no button changes game state', () => {
    const before = useGameStore.getState()
    for (const b of AUDIO) {
      b.action(ctx)
      vi.runAllTimers()
    }
    const unknown = [...new Set([...emitted, ...played].map((e) => e.id))].filter((id) => !SOUND_MAP[id])
    expect(unknown).toEqual([])
    expect(useGameStore.getState()).toBe(before)
  })

  it('Matilda speaks with the girl-voice grain profile (never a synth fallback)', () => {
    press('a-matilda:spawn')
    expect(emitted).toEqual([expect.objectContaining({ id: 'matildaSpawn', volume: 0.72 })])
    expect(voices).toEqual([expect.objectContaining({ profile: 'matilda', options: { delayMs: 180, volume: 0.92 } })])
    expect(DIALOGUE_VOICE_PROFILES.matilda.grainUrls.length).toBeGreaterThan(0)
    expect(voices[0].text).toMatch(/[가-힣]/)
  })

  it('the Matilda countdown is 4 ticks then the end cue, one second apart, at 0.7', () => {
    press('a-matilda:countdown')
    expect(emitted.map((e) => [e.id, e.volume])).toEqual([
      ['matildaWarningTick', 0.7], ['matildaWarningTick', 0.7], ['matildaWarningTick', 0.7], ['matildaWarningTick', 0.7], ['matildaCountdownEnd', 0.7],
    ])
  })

  it('BGM switches only through roomRadio; the page never acquires a stream itself', () => {
    const track = ROOM_RADIO_TRACKS[ROOM_RADIO_TRACKS.length - 1]
    press(`a-bgm:${track.id}`)
    expect(radio).toEqual([['play', track.id]])
    press('a-bgm-stop')
    expect(radio.at(-1)).toEqual(['stop'])
    const source = fs.readFileSync(fileURLToPath(new URL('./audio.js', import.meta.url)), 'utf8')
    expect(source).not.toMatch(/acquireStreamingBgm\s*\(/)
    expect(source).not.toMatch(/import\s*\{[^}]*acquireStreamingBgm[^}]*\}/)
  })

  it('starting a run releases the radio song so the stage BGM takes over (no two songs)', () => {
    press(`a-bgm:${ROOM_RADIO_TRACKS[0].id}`)
    radio.length = 0
    useGameStore.setState({ gameKey: (useGameStore.getState().gameKey ?? 0) + 1 })
    expect(radio).toEqual([['stop']])
  })

  it('the boss showtime copy matches Lobby.jsx BOSS_SHOWTIME (without importing the lobby)', () => {
    const lobby = fs.readFileSync(fileURLToPath(new URL('../../Lobby.jsx', import.meta.url)), 'utf8')
    const start = lobby.indexOf('export const BOSS_SHOWTIME = Object.freeze({')
    const block = lobby.slice(start, lobby.indexOf('\n})', start))
    const fromLobby = {}
    for (const m of block.matchAll(/^\s+(B\d+): \{ labelKey: '[^']*', label: '([^']*)', sounds: (\[.*\]) \},?$/gm)) {
      fromLobby[m[1]] = { label: m[2], sounds: Function(`return ${m[3]}`)() }
    }
    expect(Object.keys(fromLobby).length).toBeGreaterThanOrEqual(8)
    expect(BOSS_SHOWTIME_CUES).toEqual(fromLobby)
    for (const type of Object.keys(fromLobby)) {
      expect(ids.has(`a-showtime:${type}`), type).toBe(true)
      expect(byId(`b-showtime:${type}`)?.section).toBe('bosses')
    }
    press('a-showtime:B12')
    expect(played.map((p) => p.id)).toEqual(['b12AbacusWindup', 'b12AbacusFlick'])
  })

  it('audio buttons are marked data-ui-sfx="none" on press so the tap pop does not mask the sample', () => {
    const attrs = {}
    const el = { getAttribute: () => 'a-sfx:pencilFire', setAttribute: (k, v) => { attrs[k] = v } }
    markSilentTap({ closest: () => el })
    expect(attrs).toEqual({ 'data-ui-sfx': 'none' })
    const other = {}
    markSilentTap({ closest: () => ({ getAttribute: () => 'st-run:stage1', setAttribute: (k, v) => { other[k] = v } }) })
    expect(other).toEqual({})
    for (const b of AUDIO) expect(SILENT_TAP_BUTTON_IDS.has(b.id), b.id).toBe(true)
  })
})
