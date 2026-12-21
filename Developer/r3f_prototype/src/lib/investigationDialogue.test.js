import { describe, expect, it } from 'vitest'
import { getDialogueText } from '../dialogues/dialogueStore.js'
import { STAGE_PROP_PALETTE } from './stagePropEditorGeometry.js'
import { getInvestigationDialogue } from './investigationDialogue.js'

describe('getInvestigationDialogue', () => {
  it('returns an ID, never an executable dialogue string, for every inspectable prop', () => {
    for (const { type } of STAGE_PROP_PALETTE.filter(({ investigable }) => investigable !== false)) {
      const dialogue = getInvestigationDialogue('stage2', type, { random: () => 0 })
      expect(dialogue?.subjectName).toBeTruthy()
      expect(dialogue?.dialogueId).toMatch(/^[a-zA-Z0-9.]+$/)
      expect(getDialogueText(dialogue.dialogueId)).not.toBe('')
    }
  })

  it('gives the plain classroom row furniture no dialogue (no popup, no search reward)', () => {
    const plain = STAGE_PROP_PALETTE.filter(({ investigable }) => investigable === false).map(({ type }) => type)
    expect(plain).toEqual(['classroomSeat', 'teacherPodium'])
    for (const type of plain) expect(getInvestigationDialogue('stage1', type, { random: () => 0 })).toBeNull()
  })

  it('uses the 300-target Stage 1 generic student ID pool for both fallen-student models', () => {
    for (const type of ['unconsciousStudent', 'classPresidentStudent']) {
      const dialogue = getInvestigationDialogue('stage1', type, { random: () => 0.999999 })
      expect(dialogue).toMatchObject({ subjectType: 'student' })
      expect(dialogue.dialogueId).toMatch(/^student\.stage1\./)
    }
  })

  it('keeps Stage 2–4 fixed student IDs outside the Stage 1 generic pool', () => {
    for (const stageId of ['stage2', 'stage3', 'stage4']) {
      const dialogue = getInvestigationDialogue(stageId, 'unconsciousStudent', { random: () => 0 })
      expect(dialogue.dialogueId).toMatch(new RegExp(`^investigation\\.student\\.${stageId}\\.`))
    }
  })

  // 2026-11-08 Stage 5 교무실 프롭 6종: 어느 것을 조사해도 "대사 없음" 문구가 나오지 않는다(ko/en/ja 각 5줄).
  it('gives every staff-room prop its own five-line pool in ko, en and ja', () => {
    const types = ['staffroomDeskIsland', 'staffroomViceDesk', 'staffroomCopier', 'staffroomEntranceDoor', 'staffroomSpeaker', 'staffroomClutter']
    for (const type of types) {
      for (const locale of ['ko', 'en', 'ja']) {
        const ids = new Set()
        for (let index = 0; index < 5; index += 1) {
          const dialogue = getInvestigationDialogue('stage5', type, { random: () => (index + 0.5) / 5 })
          expect(dialogue?.dialogueId, type).not.toBe('dialogue.unavailable')
          ids.add(dialogue.dialogueId)
          expect(getDialogueText(dialogue.dialogueId, locale)).not.toBe(getDialogueText('dialogue.unavailable', locale))
        }
        expect(ids.size, type).toBe(5)
      }
    }
    expect(getInvestigationDialogue('stage5', 'unconsciousStudent', { random: () => 0 }).dialogueId).toMatch(/^investigation\.student\.stage5\./)
  })

  // 2026-12-06 Stage 8 새싹 상점가: 스7처럼 스테이지 전용 학생 조사 3줄(시장 소품 — 장바구니·뻥튀기 기계·시계탑)을 ko/en/ja로 갖는다.
  it('gives Stage 8 its own three market student lines in ko, en and ja', () => {
    const ids = new Set()
    for (let index = 0; index < 3; index += 1) {
      const dialogue = getInvestigationDialogue('stage8', 'unconsciousStudent', { random: () => (index + 0.5) / 3 })
      expect(dialogue.dialogueId).toMatch(/^investigation\.student\.stage8\.00[1-3]$/)
      ids.add(dialogue.dialogueId)
      for (const locale of ['ko', 'en', 'ja']) {
        const text = getDialogueText(dialogue.dialogueId, locale)
        expect(text, `${locale}/${dialogue.dialogueId}`).not.toBe(getDialogueText('dialogue.unavailable', locale))
        if (locale !== 'ko') expect(text, `${locale}/${dialogue.dialogueId}`).not.toMatch(/[가-힣]/)
      }
    }
    expect(ids.size).toBe(3)
  })
})
