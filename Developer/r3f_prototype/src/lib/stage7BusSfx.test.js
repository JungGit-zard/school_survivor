// Stage 7 버스·B11 소리 배정(2026-12-01 soundmini). 임시로 빌려 쓰던 큐(stage5CallStart 삑, slteraEngine)가
// 전용 경적·엔진 통과음으로 바뀌었는지, 음원이 실제로 있고 작고 보호 클래스인지, 통과음 가운데가 버스가 길 한가운데를
// 지나는 순간과 맞는지 확인한다.
import { readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { POLYPHONY_COOLDOWN, SOUND_MAP, isProtectedSfx } from './sfxRegistry.js'
import {
  STAGE7_BUS_HORN_SFX, STAGE7_BUS_PASS_CENTER_MS, STAGE7_BUS_PASS_SFX,
  getStage7BusHornCue, getStage7BusPassCue, getStage7BusPassRate,
} from './stage7BusSfx.js'
import { EXPANSION_STAGES } from './expansionContent.js'
import { getStageBounds } from './stageConfig.js'
import { getPassDurationMs, planBossPass, planRoadPass } from './villageBus.js'

const CUES = {
  stage7BusHorn: '/sfx/events/stage7BusHorn.ogg',
  stage7BusPass: '/sfx/events/stage7BusPass.ogg',
  b11BusCall: '/sfx/enemies/b11BusCall.ogg',
}
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('Stage 7 bus and B11 cues', () => {
  it('registers small OGG + MP3 pairs that the combat voice cap never drops', () => {
    expect(SOUND_MAP).toMatchObject(CUES)
    for (const [id, oggPath] of Object.entries(CUES)) {
      expect(isProtectedSfx(id), id).toBe(true)
      expect(POLYPHONY_COOLDOWN[id], `${id} cooldown`).toBeGreaterThanOrEqual(120)
      for (const ext of ['ogg', 'mp3']) {
        const size = statSync(new URL(`../../public${oggPath.replace(/\.ogg$/, `.${ext}`)}`, import.meta.url)).size
        expect(size, `${id} ${ext}`).toBeGreaterThan(1000)
        expect(size, `${id} ${ext}`).toBeLessThanOrEqual(32 * 1024)
      }
    }
  })

  it('lines the pass-by centre up with the middle of each bus pass', () => {
    const cfg = EXPANSION_STAGES.stage7.busHazard
    const bounds = getStageBounds('stage7')
    for (const plan of [planRoadPass(cfg, 'A', bounds), planRoadPass(cfg, 'B', bounds), planBossPass(cfg, 0, bounds)]) {
      const durationMs = getPassDurationMs(cfg, plan)
      const rate = getStage7BusPassRate(durationMs)
      // 재생 속도 rate로 틀면 음원 가운데(1.55초)가 실제로는 1.55/rate초에 들린다.
      expect(STAGE7_BUS_PASS_CENTER_MS / rate).toBeCloseTo(durationMs / 2, 0)
    }
    expect(getStage7BusPassRate(0)).toBe(1)
    expect(getStage7BusPassRate(100)).toBe(1.25)
    expect(getStage7BusPassRate(60000)).toBe(0.6)
  })

  it('the horn ends before the bus drives in, for road and boss warnings', () => {
    const cfg = EXPANSION_STAGES.stage7.busHazard
    // 경적 음원 1.08초 < 보스 예고 1.5초 < 도로 예고 2.0초
    expect(Math.min(cfg.warningMs, cfg.bossCall.warningMs)).toBeGreaterThan(1100)
  })

  it('VillageBus plays the bus horn and pass-by instead of the borrowed placeholder cues', () => {
    const village = src('../components/VillageBus.jsx')
    // 2026-12-05: 보스 승합차는 예고 소리를 보스 손종(b11BusCall, 런타임)이 내므로 버스 경적은 도로 버스 예고에만, 출발 때 승합차 경적 b11VanHorn.
    expect(village).toMatch(/ev\.warningStarted && !bossVan\) \{ try \{ emitSfx\(getStage7BusHornCue\(\)\)/)
    expect(village).toMatch(/try \{ emitSfx\(getStage7BusPassCue\(bus\.durationMs\)\)/)
    expect(village).toMatch(/id: 'b11VanHorn'/)
    expect(village).not.toMatch(/'stage5CallStart'|'slteraEngine'/)
    expect(getStage7BusHornCue().id).toBe(STAGE7_BUS_HORN_SFX)
    expect(getStage7BusPassCue(3000).id).toBe(STAGE7_BUS_PASS_SFX)
  })

  it('B11 lobby showtime has its own cue like the other bosses', () => {
    const lobby = src('../components/Lobby.jsx')
    expect(lobby).toMatch(/B11: \{[^\n]*sounds: \[\{ id: 'b11BusCall', volume: 0\.8 \}\] \}/)
  })
})
