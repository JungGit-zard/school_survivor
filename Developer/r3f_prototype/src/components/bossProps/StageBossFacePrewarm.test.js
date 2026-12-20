// 스테이지 진입 예열에 그 스테이지 보스 얼굴이 빠지면 실패한다(2026-12-20 A24: 보스 등장 프레임에 얼굴 셰이더 컴파일 13~57 ms).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { VISIBLE_STAGE_IDS, getStageBossType } from '../../lib/stageConfig.js'
import { getMiniBossVisual } from '../../lib/miniBossRoster.js'
import { BOSS_PROCEDURAL_FACE_SPECS } from '../BossProceduralFace.jsx'
import { getStageBossPrewarmTypes } from './BossPropShaderPrewarm.jsx'

const source = readFileSync(new URL('./BossPropShaderPrewarm.jsx', import.meta.url), 'utf8')

describe('stage-entry warm-up covers the stage boss face', () => {
  it.each(VISIBLE_STAGE_IDS)('%s: its boss is in the warm-up list and has a face to compile', (stageId) => {
    const boss = getStageBossType(stageId)
    expect(boss).toBeTruthy()
    expect(getStageBossPrewarmTypes(stageId)).toContain(boss)
    expect(Boolean(BOSS_PROCEDURAL_FACE_SPECS[boss] || getMiniBossVisual(boss))).toBe(true)
  })

  it('the warm-up mounts the real boss visual (same face material) under the hidden prewarm group', () => {
    expect(source).toMatch(/getStageBossPrewarmTypes\(stageId\)\.map\(\(type\) =>[\s\S]*<EnemyVisual type=\{type\} staticPose \/>/)
    expect(source).toMatch(/\{stageId && <StageBossVisualStub stageId=\{stageId\} \/>\}/)
  })
})
