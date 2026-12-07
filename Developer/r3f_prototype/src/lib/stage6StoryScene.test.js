// Stage 6 탈출 뒤 스토리 컷(Terry 2026-12-07): 언제 뜨는지, 대사, 한 번만 보기 표시(progress.storyFlags.stage6Stranger).
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  STAGE6_STORY_FLAG_ID,
  STAGE6_STORY_LINES,
  STAGE6_STORY_SLASHES,
  STAGE6_STORY_ZOMBIES,
  _resetStage6StoryForTests,
  hasSeenStage6Story,
  isStage6StoryZombieDown,
  markStage6StorySeen,
  shouldPlayStage6Story,
} from './stage6StoryScene.js'
import {
  STORY_FLAG_IDS,
  _resetFirebaseProgressForTests,
  _seedHydratedFirebaseProgressForTests,
  applyCloudProgressSnapshot,
  buildCloudProgressSnapshot,
  readFirebasePlayerProgress,
} from './firebaseProgress.js'
import { getDialogueText } from '../dialogues/dialogueStore.js'

const user = { uid: 'story-user', displayName: 'Tester' }

beforeEach(() => {
  _resetStage6StoryForTests()
  _resetFirebaseProgressForTests()
})
afterEach(() => {
  _resetStage6StoryForTests()
  _seedHydratedFirebaseProgressForTests()
})

describe('trigger', () => {
  it('plays only after a Stage 6 clear', () => {
    _seedHydratedFirebaseProgressForTests(user)
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared' })).toBe(true)
    for (const phase of ['playing', 'paused', 'levelup', 'gameover']) {
      expect(shouldPlayStage6Story({ stageId: 'stage6', phase })).toBe(false)
    }
    for (const stageId of ['stage1', 'stage3', 'stage5', 'stage7']) {
      expect(shouldPlayStage6Story({ stageId, phase: 'cleared' })).toBe(false)
    }
  })
})

describe('lines', () => {
  it('the stranger shouts 「위험해! 어서 피해!」 and Rosari thinks (저 학생은 누구지?)', () => {
    expect(STAGE6_STORY_LINES.stranger.speaker).toBe('stranger')
    expect(getDialogueText(STAGE6_STORY_LINES.stranger.id, 'ko')).toBe('위험해! 어서 피해!')
    expect(STAGE6_STORY_LINES.rosari.speaker).toBe('rosari')
    expect(STAGE6_STORY_LINES.rosari.thought).toBe(true)
    expect(getDialogueText(STAGE6_STORY_LINES.rosari.id, 'ko')).toBe('(저 학생은 누구지?)')
    for (const locale of ['en', 'ja']) {
      expect(getDialogueText(STAGE6_STORY_LINES.stranger.id, locale)).not.toBe(getDialogueText('dialogue.unavailable', locale))
      expect(getDialogueText(STAGE6_STORY_LINES.rosari.id, locale)).not.toBe(getDialogueText('dialogue.unavailable', locale))
    }
  })
})

describe('fight', () => {
  it('uses both weapons — box cutter and the RC sports car — and every zombie goes down', () => {
    const weapons = new Set(STAGE6_STORY_ZOMBIES.map((z) => z.killedBy))
    expect(weapons).toEqual(new Set(['cutter', 'rcCar']))
    for (const z of STAGE6_STORY_ZOMBIES.filter((zz) => zz.killedBy === 'cutter')) {
      expect(STAGE6_STORY_SLASHES.some((s) => s.target === z.key && s.fromMs <= z.killMs && z.killMs <= s.toMs)).toBe(true)
    }
    const last = Math.max(...STAGE6_STORY_ZOMBIES.map((z) => z.killMs))
    for (const z of STAGE6_STORY_ZOMBIES) {
      expect(isStage6StoryZombieDown(z, 0)).toBe(false)
      expect(isStage6StoryZombieDown(z, last)).toBe(true)
      // 탭으로 싸움을 일찍 끝내면 남은 좀비도 그 순간 쓰러진다.
      expect(isStage6StoryZombieDown(z, 200, 200)).toBe(true)
    }
  })
})

describe('plays once per player (progress.storyFlags.stage6Stranger)', () => {
  it('plays when the flag is unset, and the flag is set in progress after the scene', () => {
    _seedHydratedFirebaseProgressForTests(user)
    expect(readFirebasePlayerProgress().storyFlags).toEqual({})
    expect(hasSeenStage6Story()).toBe(false)
    expect(markStage6StorySeen()).toBe(true)
    expect(readFirebasePlayerProgress().storyFlags).toEqual({ stage6Stranger: 1 })
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared' })).toBe(false)
  })

  it('does not play when the saved flag is already set', () => {
    const empty = buildEmptySnapshot()
    empty.progress.storyFlags = { stage6Stranger: 1 }
    applyCloudProgressSnapshot(empty, user)
    expect(hasSeenStage6Story()).toBe(true)
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared' })).toBe(false)
  })

  it('survives a save snapshot → hydrate round trip, and unknown story keys never reach the wire', () => {
    _seedHydratedFirebaseProgressForTests(user)
    markStage6StorySeen()
    const saved = buildCloudProgressSnapshot()
    expect(saved.progress.storyFlags).toEqual({ stage6Stranger: 1 })

    _resetFirebaseProgressForTests()
    _resetStage6StoryForTests()
    const remote = JSON.parse(JSON.stringify(saved))
    remote.progress.storyFlags.somethingElse = 1
    expect(applyCloudProgressSnapshot(remote, user)).toBe(true)
    expect(readFirebasePlayerProgress().storyFlags).toEqual({ stage6Stranger: 1 })
    expect(hasSeenStage6Story()).toBe(true)
  })

  it('an account without the field (saved before this update) sees the scene once', () => {
    const old = buildEmptySnapshot()
    delete old.progress.storyFlags
    applyCloudProgressSnapshot(old, user)
    expect(readFirebasePlayerProgress().storyFlags).toEqual({})
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared' })).toBe(true)
  })

  it('a guest (no hydrated progress) keeps it for this session only', () => {
    expect(hasSeenStage6Story()).toBe(false)
    expect(markStage6StorySeen()).toBe(false) // nothing to write — session memory only
    expect(hasSeenStage6Story()).toBe(true)
    _resetStage6StoryForTests()
    expect(hasSeenStage6Story()).toBe(false)
  })

  it('the client allow-list and database.rules.json agree on the flag id', () => {
    expect(STORY_FLAG_IDS).toEqual([STAGE6_STORY_FLAG_ID])
    const rules = JSON.parse(readFileSync(resolve('database.rules.json'), 'utf8'))
    const progressRules = rules.rules.users.$uid.progress
    const storyRule = progressRules.storyFlags.$storyId['.validate']
    expect(storyRule).toContain("newData.val() === 1")
    expect(storyRule).toContain(`$storyId === '${STAGE6_STORY_FLAG_ID}'`)
  })
})

function buildEmptySnapshot() {
  _seedHydratedFirebaseProgressForTests({ uid: 'template' })
  const snapshot = buildCloudProgressSnapshot()
  _resetFirebaseProgressForTests()
  return { ...snapshot, profile: { uid: user.uid, displayName: '', nickname: '' }, progress: JSON.parse(JSON.stringify(snapshot.progress)) }
}
