// 스테이지 진입 예열에 그 스테이지 보스 얼굴이 빠지면 실패한다(2026-12-20 A24: 보스 등장 프레임에 얼굴 셰이더 컴파일 13~57 ms).
// 2026-12-20 일반성 규칙: 보이는 스테이지만이 아니라 데이터에 있는 모든 스테이지(초안 9·10 포함)를 돈다.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { VISIBLE_STAGE_IDS, getStageBossType } from '../../lib/stageConfig.js'
import { getMiniBossVisual } from '../../lib/miniBossRoster.js'
import { getAllRegisteredStageIds, getStageRunProfile } from '../../lib/stageRunProfile.js'
import { getRegisteredPrewarm, selectStagePrewarms } from '../../lib/runtimePrewarm.js'
import { BOSS_PROCEDURAL_FACE_SPECS } from '../BossProceduralFace.jsx'
import { getStageBossPrewarmTypes } from '../Enemy.jsx'

const source = readFileSync(new URL('../Enemy.jsx', import.meta.url), 'utf8')

describe('stage-entry warm-up covers the stage boss face', () => {
  it.each(getAllRegisteredStageIds())('%s: its boss is in the warm-up list and has a face to compile', (stageId) => {
    const boss = getStageBossType(stageId)
    expect(boss).toBeTruthy()
    const profile = getStageRunProfile(stageId)
    expect(getStageBossPrewarmTypes(profile)).toContain(boss)
    expect(selectStagePrewarms(profile).map((entry) => entry.key)).toContain('stage-boss-visuals')
    // 초안(9·10) 보스는 아직 전용 얼굴이 없다(일반 ZombieMesh) — 그래도 게임과 같은 비주얼이 예열 목록에 있다.
    if (VISIBLE_STAGE_IDS.includes(stageId)) expect(Boolean(BOSS_PROCEDURAL_FACE_SPECS[boss] || getMiniBossVisual(boss))).toBe(true)
  })

  it('the warm-up mounts the real boss visual (same face material) for every boss the stage data names', () => {
    expect(getRegisteredPrewarm('stage-boss-visuals')?.when).toEqual({ bosses: 'any' })
    expect(source).toMatch(/getStageBossPrewarmTypes\(profile\)\.map\(\(type\) =>[\s\S]*<EnemyVisual type=\{type\} staticPose \/>/)
  })
})
