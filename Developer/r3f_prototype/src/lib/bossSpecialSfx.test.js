// 보스 필살기 업그레이드 효과음 16종(2026-12-05 soundmini). 구현 워커들이 emitSfx('<id>')로 부르는 id가
// 전부 등록돼 있고, OGG+MP3 쌍이 실제로 있고 작으며(15KB 이하), 전투 캡에 버려지지 않는 보호 클래스이고,
// 자기 위에 겹치지 않게 쿨다운이 있는지 확인한다. 음원 레시피 정본은 scripts/generate_sfx.mjs.
import { statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { POLYPHONY_COOLDOWN, SOUND_MAP, isProtectedSfx } from './sfxRegistry.js'
import { sounds } from '../../scripts/generate_sfx.mjs'

const BOSS_SPECIAL_SFX_IDS = [
  'b01ChalkScreech', 'b01RulerWhack', 'b01CompassSweep', 'b01CompassThunk',
  'b02PageFlip', 'b02BookSlam', 'b02RollCallBeep',
  'b03Whistle', 'b03DodgeballThrow',
  'b04PanSizzle', 'b04PanBang',
  'b05WaveHum',
  'b11VanHorn', 'b11GradingScratch', 'b11RedPenPop',
  'b12MegaphoneCall',
]

describe('boss special upgrade cues', () => {
  it('registers every id as a small protected OGG + MP3 pair with a cooldown', () => {
    for (const id of BOSS_SPECIAL_SFX_IDS) {
      expect(SOUND_MAP[id], id).toBe(`/sfx/enemies/${id}.ogg`)
      expect(isProtectedSfx(id), id).toBe(true)
      expect(POLYPHONY_COOLDOWN[id], `${id} cooldown`).toBeGreaterThanOrEqual(120)
      for (const ext of ['ogg', 'mp3']) {
        const size = statSync(new URL(`../../public/sfx/enemies/${id}.${ext}`, import.meta.url)).size
        expect(size, `${id} ${ext}`).toBeGreaterThan(1000)
        expect(size, `${id} ${ext}`).toBeLessThanOrEqual(15 * 1024)
      }
    }
  })

  it('keeps a reproducible procedural recipe for every cue', () => {
    for (const id of BOSS_SPECIAL_SFX_IDS) {
      expect(typeof sounds[`enemies/${id}`], id).toBe('function')
    }
  })

  it('gives B03 its own whistle instead of the Stage 6 relay whistle', () => {
    expect(SOUND_MAP.b03Whistle).not.toBe(SOUND_MAP.stage6RelayWhistle)
    expect(SOUND_MAP.b05WaveHum).not.toBe(SOUND_MAP.stage6MicFeedback)
  })
})
