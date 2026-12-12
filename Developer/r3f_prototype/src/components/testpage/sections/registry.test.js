// 테스트 페이지 버튼 목록 검사(P0): id가 겹치지 않고, 모든 버튼에 한국어 이름·올바른 종류가 있고,
// 판 안 버튼에는 동작이 있다. 15개 섹션 제목은 고정 순서다(맨 위 = 플레이 순서).
import { describe, expect, it } from 'vitest'
import { ALL_BUTTONS, SECTION_ORDER, buttonsForSection, searchButtons, validateButtons } from './index.js'
import { STAGE_CONFIGS } from '../../../lib/stageConfig.js'
import { LOCALE_OPTIONS } from '../../../lib/i18n.js'

describe('test page button registry', () => {
  it('has 15 sections with Korean headings, play order first', () => {
    expect(SECTION_ORDER).toHaveLength(15)
    expect(SECTION_ORDER[0]).toEqual({ id: 'play-order', ko: '플레이 순서 (큰 단위)' })
    for (const section of SECTION_ORDER) expect(section.ko).toMatch(/[가-힣]/)
  })

  it('every button is valid (unique id, ko label, kind, inRun action)', () => {
    expect(validateButtons(ALL_BUTTONS)).toEqual([])
  })

  it('the validator catches the usual mistakes', () => {
    const errors = validateButtons([
      { id: 'a', section: 'foundation', ko: 'A', kind: 'run' },
      { id: 'a', section: 'nope', ko: '', kind: 'zap' },
      { id: 'b', section: 'foundation', ko: 'B', kind: 'action', inRun: true },
      { id: 'c', section: 'foundation', ko: 'C', kind: 'run', badge: '준비중' },
    ])
    expect(errors.join('\n')).toMatch(/a: run needs/)
    expect(errors.join('\n')).toMatch(/a: duplicate id/)
    expect(errors.join('\n')).toMatch(/unknown section/)
    expect(errors.join('\n')).toMatch(/b: inRun button needs action/)
    expect(errors.join('\n')).toMatch(/c: 준비중 needs a reason/)
  })

  it('P0 items are present: every f-* item, u-joystick, u-landscape, one start button per stage, one per language', () => {
    const ids = new Set(ALL_BUTTONS.map((b) => b.id))
    const has = (prefix) => [...ids].some((id) => id === prefix || id.startsWith(`${prefix}:`))
    for (const item of ['f-route', 'f-lock', 'f-badge', 'f-sound-base', 'f-lang', 'f-panel', 'f-god', 'f-hp', 'f-gold', 'f-buttons',
      'f-skip', 'f-restart', 'f-quit', 'f-display', 'f-tap', 'f-perf', 'f-log', 'u-joystick', 'u-landscape']) {
      expect(has(item), item).toBe(true)
    }
    for (const stageId of Object.keys(STAGE_CONFIGS)) expect(ids.has(`st-run:${stageId}`), stageId).toBe(true)
    for (const { id } of LOCALE_OPTIONS) expect(ids.has(`f-lang:${id}`)).toBe(true)
  })

  it('bus rampage and the S5 bike leg are live buttons', () => {
    const bus = ALL_BUTTONS.find((b) => b.id === 'c-bus-rampage')
    expect(bus).toMatchObject({ kind: 'run', section: 'cuts-rides' })
    expect(bus.badge).toBeUndefined()
    expect(ALL_BUTTONS.find((b) => b.id === 'c-s5-bike')).toMatchObject({ kind: 'run', badge: '미공개' })
  })

  it('in-run buttons live in the panel, the rest in the list; search finds by Korean name or id', () => {
    expect(buttonsForSection('foundation', { inRun: true }).map((b) => b.id)).toContain('f-god')
    expect(buttonsForSection('foundation').map((b) => b.id)).not.toContain('f-god')
    expect(searchButtons('처음부터').length).toBe(Object.keys(STAGE_CONFIGS).length)
    expect(searchButtons('c-bus').map((b) => b.id)).toEqual(['c-bus-rampage'])
    expect(searchButtons('   ')).toEqual([])
  })
})
