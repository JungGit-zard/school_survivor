// 2026-12-05 Terry: "모든 스테이지에서 돌진 좀비들이 스테이지 시작에만 몰려 나온다 — 스테이지 전체에 걸쳐 조금씩 나오게".
// 돌진 좀비 = 웨이브 표준 역할 '돌진'(lib/waveStandard.js WAVE_SPECIAL_ROLE) + 기본 E05. 보스·마틸다 돌진은 대상이 아니다.
// 기본 E05는 밥줄 몫 규칙(waveComposition v3 규칙 8)에 거의 늘 밥줄로 바뀌어 실제로는 나오지 않으므로, 표의 초·중·후반 칸에는
// 신규 돌진 종이 있어야 한다.
import { describe, expect, it } from 'vitest'
import { WAVE_SPECIAL_ROLE, WAVE_STANDARD } from './waveStandard.js'
import { runStageRuntimeProbe } from './stageRuntimeProbe.js'

const isCharger = (type) => type === 'E05' || WAVE_SPECIAL_ROLE[type] === '돌진'
const isNovelCharger = (type) => type !== 'E05' && WAVE_SPECIAL_ROLE[type] === '돌진'

// 240초 판(탈출구 210초)을 초반 0–90 · 중반 90–150 · 후반 150–240으로 본다(웨이브 칸 W1–W3 · W4–W5 · W6–W8).
const WINDOWS = Object.freeze([
  { name: 'early', waves: [0, 1, 2], from: 0, to: 90 },
  { name: 'mid', waves: [3, 4], from: 90, to: 150 },
  { name: 'late', waves: [5, 6, 7], from: 150, to: 240 },
])

describe('돌진 좀비 분산 — 표(웨이브 표준)', () => {
  // 2026-12-05 stage8(새싹 상점가, 개발용 초안): E114 짐수레가 W1·W3(초반)·W5(중반)·W6(후반)에 있다.
  for (const stageId of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7', 'stage8']) {
    it(`${stageId}: 초반·중반·후반 칸마다 신규 돌진 특수가 있다`, () => {
      const waves = WAVE_STANDARD[stageId]
      for (const window of WINDOWS) {
        const chargers = window.waves.flatMap((index) => waves[index].specials.filter(isNovelCharger))
        expect(chargers.length, `${stageId} ${window.name}`).toBeGreaterThan(0)
      }
    })
  }

  it('스2: 빗금엇갈림형(E37)은 초반(W1)에만 몰리지 않고 중반(W5)·후반(W7)에도 나온다', () => {
    const at = (index) => WAVE_STANDARD.stage2[index].specials
    expect(at(0)).toContain('E37')
    expect(at(1)).not.toContain('E37')
    expect(at(4)).toContain('E37')
    expect(at(6)).toContain('E37')
  })
})

// 실제 스폰(런타임 프로브 — 게임과 같은 스폰·웨이브 구성 규칙)으로 확인한다. 스7은 프로브의 불사 봇이 150초 보스(B11)를
// 못 잡아 보스 구간 뒤 행이 프로브에서 거의 나오지 않으므로 표 단언만 둔다(개발 QA 전용 스테이지).
const SEEDS = [1, 2, 3]
function chargerSpawnsByWindow(stageId) {
  const counts = { early: 0, mid: 0, late: 0 }
  for (const seed of SEEDS) {
    const result = runStageRuntimeProbe({ stageId, seed, immortal: true, maxSec: 240 })
    for (const [type, secs] of Object.entries(result.spawnSecsByType)) {
      if (!isCharger(type)) continue
      for (const sec of secs) {
        const window = WINDOWS.find((w) => sec >= w.from && sec < w.to)
        if (window) counts[window.name] += 1
      }
    }
  }
  return counts
}

describe('돌진 좀비 분산 — 실제 스폰(런타임 프로브, 시드 1~3)', () => {
  for (const stageId of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6']) {
    it(`${stageId}: 초반·중반·후반 모두 돌진 좀비가 스폰되고, 초반이 전체의 60%를 넘지 않는다`, () => {
      const counts = chargerSpawnsByWindow(stageId)
      const total = counts.early + counts.mid + counts.late
      expect(counts.early, `${stageId} ${JSON.stringify(counts)}`).toBeGreaterThan(0)
      expect(counts.mid, `${stageId} ${JSON.stringify(counts)}`).toBeGreaterThan(0)
      expect(counts.late, `${stageId} ${JSON.stringify(counts)}`).toBeGreaterThan(0)
      expect(counts.early / total, `${stageId} ${JSON.stringify(counts)}`).toBeLessThanOrEqual(0.6)
    }, 120000)
  }
})
