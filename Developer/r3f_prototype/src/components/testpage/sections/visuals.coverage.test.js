// 그래픽 뷰어 섹션(P5) 검사: 스튜디오 목록·보스·스테이지·VFX 장면·로자리 모델×옷마다 버튼이 있고,
// 모든 보기 버튼은 ViewerCanvas(캔버스 하나)를 연다. 이름은 한국어다.
import { describe, expect, it } from 'vitest'
import VISUALS, { ARCHIVED_BOSS_TYPES, VFX_SCENE_BUTTONS } from './visuals.js'
import { ALL_BUTTONS, validateButtons } from './index.js'
import { GRAPHICS_STUDIO_CATALOG } from '../../../lib/graphicsStudioConfig.js'
import { BOSS_BURST_TYPES } from '../../../lib/burstEvents.js'
import { STAGE_CONFIGS } from '../../../lib/stageConfig.js'
import { PLAYER_APPEARANCE_VALUES } from '../../../lib/playerAppearance.js'
import { PLAYER_OUTFIT_IDS } from '../../../lib/playerOutfitIds.js'
import { ENEMY_TYPE_NAMES } from '../../../lib/enemyEntityPool.js'
import { VFX_PREVIEW_SCENE_IDS, VFX_PREVIEW_SCENES } from '../../VfxPreviewScenes.jsx'

const ids = new Set(ALL_BUTTONS.map((b) => b.id))
const HANGUL = /[가-힣]/
const KINDS = ['studio', 'boss', 'player', 'misc', 'crit', 'vfx', 'stage']

describe('visuals section coverage (P5)', () => {
  it('buttons are valid view buttons that open the one-canvas viewer', async () => {
    expect(validateButtons(VISUALS)).toEqual([])
    for (const b of VISUALS.filter((x) => x.kind === 'view')) {
      expect(KINDS, b.id).toContain(b.props.kind)
      expect(b.props.title).toBe(b.ko)
      expect(b.view).toBe(VISUALS[0].view) // 같은 lazy 뷰어 하나
    }
    expect(['visuals', 'bosses', 'enemies']).toEqual(expect.arrayContaining([...new Set(VISUALS.map((b) => b.section))]))
  })

  it('every Graphics Studio catalog item has a viewer button with a Korean name; zombies also appear in the zombie section', () => {
    for (const item of GRAPHICS_STUDIO_CATALOG) {
      const b = ALL_BUTTONS.find((x) => x.id === `v-studio:${item.id}`)
      expect(b, item.id).toBeTruthy()
      expect(b.props).toMatchObject({ kind: 'studio', itemId: item.id })
      expect(b.ko, item.id).toMatch(HANGUL)
      expect(b.group).toMatch(HANGUL)
    }
    for (const item of GRAPHICS_STUDIO_CATALOG.filter((x) => x.category === 'enemy')) {
      expect(ALL_BUTTONS.find((x) => x.id === `z-model:${item.id}`)?.section, item.id).toBe('enemies')
    }
  })

  it('every boss (burst list + archived B06/B07) has a 3D model button in the boss section', () => {
    for (const type of ARCHIVED_BOSS_TYPES) expect(ENEMY_TYPE_NAMES).toContain(type)
    for (const type of [...BOSS_BURST_TYPES, ...ARCHIVED_BOSS_TYPES]) {
      const b = ALL_BUTTONS.find((x) => x.id === `b-model:${type}`)
      expect(b?.section, type).toBe('bosses')
      expect(b.props).toMatchObject({ kind: 'boss', bossType: type })
    }
  })

  it('every stage (drafts marked) has a stage-set button', () => {
    for (const stageId of Object.keys(STAGE_CONFIGS)) {
      const b = ALL_BUTTONS.find((x) => x.id === `v-stage-set:${stageId}`)
      expect(b?.props, stageId).toMatchObject({ kind: 'stage', stageId })
      expect(b.ko).toMatch(HANGUL)
    }
  })

  it('the 6 VFX scenes match components/VfxPreviewScenes.jsx, plus the critical star burst', () => {
    expect(VFX_SCENE_BUTTONS.map(([id]) => id)).toEqual([...VFX_PREVIEW_SCENE_IDS])
    expect(VFX_SCENE_BUTTONS.map(([, ko]) => ko)).toEqual(VFX_PREVIEW_SCENES.map((s) => s.ko))
    expect(VFX_PREVIEW_SCENE_IDS).toHaveLength(6)
    for (const scene of VFX_PREVIEW_SCENE_IDS) expect(ids.has(`v-vfx:${scene}`), scene).toBe(true)
    expect(ids.has('v-crit')).toBe(true)
  })

  it('every player model x outfit pair has a button (3 models x every outfit)', () => {
    expect(PLAYER_APPEARANCE_VALUES).toHaveLength(3)
    for (const appearance of PLAYER_APPEARANCE_VALUES) {
      for (const outfit of PLAYER_OUTFIT_IDS) {
        const b = ALL_BUTTONS.find((x) => x.id === `v-players:${appearance}:${outfit}`)
        expect(b?.props, `${appearance}:${outfit}`).toMatchObject({ kind: 'player', appearance, outfit })
        expect(b.ko).toMatch(HANGUL)
      }
    }
  })

  it('the hand-written misc list covers the planned models', () => {
    for (const model of ['nikuoBike', 'nikuoPillion', 'sltera', 'villageBus', 'strangerStudent', 'santaXSG', 'santaXSL', 'christmas', 'vending', 'stageLock', 'purifiedStudent']) {
      expect(ids.has(`v-misc:${model}`), model).toBe(true)
    }
    expect(ALL_BUTTONS.find((b) => b.id === 'v-misc:nikuoPillion').ko).toMatch(/게임엔 아직 없음/)
  })
})
