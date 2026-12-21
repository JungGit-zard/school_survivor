import { STAGE_PROP_PALETTE } from './stagePropEditorGeometry.js'
import { pickDialogueId } from '../dialogues/dialogueStore.js'
import { propLabel, t } from './i18n.js'

// Authored hazards can be investigated without becoming editor palette entries.
const SUBJECT_NAMES = new Map([
  ...STAGE_PROP_PALETTE.filter(({ investigable }) => investigable !== false).map(({ type, label }) => [type, label]),
  ['pressureCauldron', '압력 가마솥'],
])

const REWARD_SUBJECT_TYPES = Object.freeze({
  classroomDesk: 'desk',
  corridorLockerBank: 'locker',
  corridorJanitorCart: 'janitorCart',
  corridorLostFoundBoard: 'bulletinBoard',
})

const STUDENT_POOLS = Object.freeze({
  stage1: 'student.stage1',
  stage2: 'investigation.student.stage2',
  stage3: 'investigation.student.stage3',
  stage4: 'investigation.student.stage4',
  stage5: 'investigation.student.stage5',
  stage6: 'investigation.student.stage6',
  stage7: 'investigation.student.stage7',
  stage8: 'investigation.student.stage8',
})

export function getInvestigationDialogue(stageId, type, { random } = {}) {
  if (type === 'unconsciousStudent' || type === 'classPresidentStudent') {
    const poolId = STUDENT_POOLS[stageId] ?? STUDENT_POOLS.stage1
    return {
      subjectType: 'student',
      subjectName: t('dialogue.studentName', null, '좀비가 된 학생'),
      dialogueId: pickDialogueId(poolId, { random }),
    }
  }

  const koreanName = SUBJECT_NAMES.get(type)
  if (!koreanName) return null

  return {
    subjectType: REWARD_SUBJECT_TYPES[type] ?? type,
    subjectName: propLabel(type, koreanName),
    dialogueId: pickDialogueId(`investigation.${type}`, { random }),
  }
}
