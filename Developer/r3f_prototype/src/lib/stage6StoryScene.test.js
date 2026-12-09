// Stage 6 탈출 뒤 스토리 컷(Terry 2026-12-07): 언제 뜨는지, 대사, 한 번만 보기 표시(progress.storyFlags.stage6Rescue — 12-09 새 id, 옛 stage6Stranger는 막지 않는다).
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import {
  STAGE6_STORY_AUTO_BEATS,
  STAGE6_STORY_BEATS,
  STAGE6_STORY_BEAT_LINES,
  STAGE6_STORY_BEAT_START_MS,
  STAGE6_STORY_FLAG_ID,
  STAGE6_STORY_LINES,
  STAGE6_STORY_LUNGE,
  STAGE6_STORY_SLASHES,
  STAGE6_STORY_STUDENT,
  STAGE6_STORY_TIMELINE,
  STAGE6_STORY_ZOMBIES,
  _resetStage6StoryForTests,
  applyStage6StoryRosariPose,
  getStage6StoryAutoBeatDuration,
  getStage6StoryCameraPanX,
  getStage6StoryNextAutoBeat,
  getStage6StoryNextBeatOnTap,
  getStage6StoryTimelineMs,
  getStage6StoryZombieOffset,
  hasSeenStage6Story,
  isStage6StoryZombieDown,
  markStage6StorySeen,
  pickStage6StorySide,
  setStage6StoryBeat,
  shouldPlayStage6Story,
  stage6StoryRosari,
  stage6StoryState,
  startStage6Story,
} from './stage6StoryScene.js'
import {
  STORY_FLAG_IDS,
  _resetFirebaseProgressForTests,
  _seedHydratedFirebaseProgressForTests,
  applyCloudProgressSnapshot,
  buildCloudProgressSnapshot,
  readFirebasePlayerProgress,
  setCloudProgressUser,
} from './firebaseProgress.js'
import { PROJECT_MASTER_EMAIL } from './projectAdmin.js'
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
  it('Rosari screams 「아아악!!!」 (spoken), he shouts 「위험해! 어서 피해!」, asks 「괜찮아?」, and she thinks (저 학생은 누구지?)', () => {
    expect(STAGE6_STORY_LINES.scream.speaker).toBe('rosari')
    expect(STAGE6_STORY_LINES.scream.thought).toBeUndefined()
    expect(getDialogueText(STAGE6_STORY_LINES.scream.id, 'ko')).toBe('아아악!!!')
    expect(STAGE6_STORY_LINES.stranger.speaker).toBe('stranger')
    expect(getDialogueText(STAGE6_STORY_LINES.stranger.id, 'ko')).toBe('위험해! 어서 피해!')
    expect(STAGE6_STORY_LINES.ask.speaker).toBe('stranger')
    expect(getDialogueText(STAGE6_STORY_LINES.ask.id, 'ko')).toBe('괜찮아?')
    expect(STAGE6_STORY_LINES.rosari.speaker).toBe('rosari')
    expect(STAGE6_STORY_LINES.rosari.thought).toBe(true)
    expect(getDialogueText(STAGE6_STORY_LINES.rosari.id, 'ko')).toBe('(저 학생은 누구지?)')
    expect(getDialogueText(STAGE6_STORY_LINES.scream.id, 'en')).toBe('Aaaah!!!')
    expect(getDialogueText(STAGE6_STORY_LINES.ask.id, 'en')).toBe('You okay?')
    expect(getDialogueText(STAGE6_STORY_LINES.ask.id, 'ja')).toBe('大丈夫か？')
    for (const locale of ['en', 'ja']) {
      for (const line of Object.values(STAGE6_STORY_LINES)) {
        expect(getDialogueText(line.id, locale)).not.toBe(getDialogueText('dialogue.unavailable', locale))
      }
    }
  })

  it('beats run in Terry\'s order with the right line on each', () => {
    expect(STAGE6_STORY_BEATS).toEqual(['threat', 'scream', 'reveal', 'rush', 'ask', 'leave', 'thought'])
    expect(STAGE6_STORY_BEAT_LINES).toEqual({ scream: 'scream', rush: 'stranger', ask: 'ask', thought: 'rosari' })
    // 자동 박자 사슬: threat → scream → reveal → rush → ask(탭 대기), leave → thought
    let beat = 'threat'
    const chain = [beat]
    while (STAGE6_STORY_AUTO_BEATS.includes(beat)) { beat = getStage6StoryNextAutoBeat(beat); chain.push(beat) }
    expect(chain).toEqual(['threat', 'scream', 'reveal', 'rush', 'ask'])
    expect(getStage6StoryAutoBeatDuration('ask')).toBeNull()
    expect(getStage6StoryAutoBeatDuration('thought')).toBeNull()
    expect(getStage6StoryNextAutoBeat('leave')).toBe('thought')
    // 탭: 싸움 중이면 「괜찮아?」로 건너뛰고, 그 뒤는 leave → thought → 끝.
    for (const auto of STAGE6_STORY_AUTO_BEATS) expect(getStage6StoryNextBeatOnTap(auto)).toBe('ask')
    expect(getStage6StoryNextBeatOnTap('ask')).toBe('leave')
    expect(getStage6StoryNextBeatOnTap('leave')).toBe('thought')
    expect(getStage6StoryNextBeatOnTap('thought')).toBeNull()
  })
})

describe('rescue timeline', () => {
  const tl = STAGE6_STORY_TIMELINE
  const B = STAGE6_STORY_BEAT_START_MS

  it('5-6 zombies close in around Rosari for a visible moment before anything happens', () => {
    expect(STAGE6_STORY_ZOMBIES.length).toBeGreaterThanOrEqual(5)
    expect(STAGE6_STORY_ZOMBIES.length).toBeLessThanOrEqual(6)
    expect(B.scream).toBeGreaterThanOrEqual(1000)
    expect(B.scream).toBeLessThanOrEqual(1500)
    for (const z of STAGE6_STORY_ZOMBIES) {
      const [sx, sz] = getStage6StoryZombieOffset(z, 0)
      const [cx, cz] = getStage6StoryZombieOffset(z, B.scream)
      expect(Math.hypot(cx, cz)).toBeLessThan(Math.hypot(sx, sz)) // 조여 온다
      expect(Math.hypot(cx, cz)).toBeLessThan(1.5)
      expect(isStage6StoryZombieDown(z, B.scream - 1)).toBe(false)
    }
    // 둘러싼다: 로자리 위·아래·왼쪽·오른쪽 모두에 있다.
    const closes = STAGE6_STORY_ZOMBIES.map((z) => getStage6StoryZombieOffset(z, B.scream))
    expect(closes.some(([x]) => x > 0.5)).toBe(true)
    expect(closes.some(([x]) => x < -0.5)).toBe(true)
    expect(closes.some(([, z]) => z > 0.5)).toBe(true)
    expect(closes.some(([, z]) => z < -0.5)).toBe(true)
  })

  it('one zombie lunges at her during 「아아악!!!」 and the RC car blows it away first — 펑', () => {
    const lungers = STAGE6_STORY_ZOMBIES.filter((z) => z.lunger)
    expect(lungers).toHaveLength(1)
    const lunger = lungers[0]
    expect(lunger.killedBy).toBe('rcCar')
    expect(lunger.killMs).toBe(tl.boomMs)
    expect(Math.min(...STAGE6_STORY_ZOMBIES.map((z) => z.killMs))).toBe(lunger.killMs)
    // 덮치기·펑 모두 비명 박자 안.
    expect(tl.lungeCrouchMs).toBeGreaterThanOrEqual(B.scream)
    expect(tl.lungeLeapMs).toBeGreaterThan(tl.lungeCrouchMs)
    expect(tl.boomMs).toBeGreaterThan(tl.lungeLeapMs)
    expect(tl.boomMs).toBeLessThan(B.reveal)
    expect(tl.carEnterMs).toBeLessThan(tl.boomMs)
    // 도약하면 로자리에게 바짝 다가간다(아직 닿지는 않는다).
    const [lx, lz] = getStage6StoryZombieOffset(lunger, tl.boomMs)
    expect(Math.hypot(lx, lz)).toBeLessThan(0.8)
    expect(Math.hypot(lx, lz)).toBeGreaterThan(0.5)
    expect(Math.hypot(...STAGE6_STORY_LUNGE.blownTo)).toBeGreaterThan(Math.hypot(lx, lz) + 1)
    // RC카는 튕겨 나와 주인에게 돌아간다(카메라가 학생을 비추는 동안 도착).
    expect(tl.carHomeMs).toBeGreaterThan(B.reveal)
    expect(tl.carHomeMs).toBeLessThan(B.rush)
  })

  it('he clears the rest with both weapons during the rush, every cutter kill inside a slash', () => {
    const rest = STAGE6_STORY_ZOMBIES.filter((z) => !z.lunger)
    expect(new Set(rest.map((z) => z.killedBy))).toEqual(new Set(['cutter', 'rcCar']))
    for (const z of rest) {
      expect(z.killMs).toBeGreaterThan(B.rush + tl.rushRunMs)
      expect(z.killMs).toBeLessThan(B.ask)
      expect(isStage6StoryZombieDown(z, B.ask)).toBe(true)
    }
    for (const z of rest.filter((zz) => zz.killedBy === 'cutter')) {
      expect(STAGE6_STORY_SLASHES.some((s) => s.target === z.key && s.fromMs <= z.killMs && z.killMs <= s.toMs)).toBe(true)
    }
  })

  it('the fight stays inside the phone portrait view (|x|, |z| ≤ 2.6 around Rosari)', () => {
    for (const side of [1, -1]) {
      for (const z of STAGE6_STORY_ZOMBIES) {
        for (let t = 0; t <= B.ask; t += 50) {
          const [x, zz] = getStage6StoryZombieOffset(z, t, side)
          expect(Math.abs(x)).toBeLessThanOrEqual(2.6)
          expect(Math.abs(zz)).toBeLessThanOrEqual(2.6)
        }
      }
      for (const wp of STAGE6_STORY_STUDENT.path) {
        expect(Math.abs(wp.to[0] * side)).toBeLessThanOrEqual(2.2)
        expect(Math.abs(wp.to[1])).toBeLessThanOrEqual(2.2)
      }
    }
  })

  it('the camera only pans: 0 → the student (reveal, hold) → back to Rosari, smoothly, and is 0 again from 「괜찮아?」', () => {
    const off = 4.2
    expect(getStage6StoryCameraPanX(0, off)).toBe(0)
    expect(getStage6StoryCameraPanX(B.reveal, off)).toBe(0)
    expect(getStage6StoryCameraPanX(B.reveal + tl.revealPanMs, off)).toBeCloseTo(off)
    expect(getStage6StoryCameraPanX(B.rush, off)).toBeCloseTo(off) // 잠깐 머문다
    expect(B.rush - (B.reveal + tl.revealPanMs)).toBeGreaterThanOrEqual(600)
    expect(getStage6StoryCameraPanX(B.rush + tl.rushRunMs, off)).toBeCloseTo(0)
    expect(getStage6StoryCameraPanX(B.ask, off)).toBeCloseTo(0)
    let prev = 0
    for (let t = 0; t <= B.ask; t += 16) {
      const x = getStage6StoryCameraPanX(t, off)
      expect(Math.abs(x - prev)).toBeLessThan(off * 0.06) // 끊김(스냅) 없음
      prev = x
    }
  })

  it('the scene clock follows the beat and never runs past the beat it is in', () => {
    startStage6Story({ anchorX: 0, anchorZ: 0, nowMs: 1000 })
    expect(stage6StoryState.beat).toBe('threat')
    expect(getStage6StoryTimelineMs(1500)).toBe(500)
    expect(getStage6StoryTimelineMs(99_999)).toBe(B.scream) // 타이머가 늦어도 박자 끝에서 기다린다
    setStage6StoryBeat('rush', 5000)
    expect(getStage6StoryTimelineMs(5100)).toBe(B.rush + 100)
    setStage6StoryBeat('ask', 6000) // 탭으로 건너뛰기
    expect(getStage6StoryTimelineMs(6001)).toBe(B.ask)
  })

  it('the student appears on the side away from the nearer wall', () => {
    expect(pickStage6StorySide(0)).toBe(1)
    expect(pickStage6StorySide(-20)).toBe(1)
    expect(pickStage6StorySide(20)).toBe(-1)
  })

  it('Rosari\'s pose goes only on her model group and is put back exactly when the scene ends', () => {
    const group = new THREE.Group()
    group.rotation.y = 0.7
    stage6StoryRosari.active = true
    Object.assign(stage6StoryRosari, { yaw: -1.2, lean: -0.2, tilt: 0.17, dx: 0.1, dz: -0.05 })
    applyStage6StoryRosariPose(group)
    expect(group.rotation.y).toBeCloseTo(-1.2)
    expect(group.rotation.z).toBeCloseTo(0.17)
    expect(group.position.x).toBeCloseTo(0.1)
    stage6StoryRosari.active = false
    applyStage6StoryRosariPose(group)
    expect(group.rotation.x).toBe(0)
    expect(group.rotation.z).toBe(0)
    expect(group.rotation.y).toBeCloseTo(0.7)
    expect(group.position.toArray()).toEqual([0, 0, 0])
  })
})

describe('plays once per player (progress.storyFlags.stage6Rescue)', () => {
  it('plays when the flag is unset, and the flag is set in progress after the scene', () => {
    _seedHydratedFirebaseProgressForTests(user)
    expect(readFirebasePlayerProgress().storyFlags).toEqual({})
    expect(hasSeenStage6Story()).toBe(false)
    expect(markStage6StorySeen()).toBe(true)
    expect(readFirebasePlayerProgress().storyFlags).toEqual({ stage6Rescue: 1 })
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared' })).toBe(false)
  })

  it('does not play when the saved flag is already set', () => {
    const empty = buildEmptySnapshot()
    empty.progress.storyFlags = { stage6Rescue: 1 }
    applyCloudProgressSnapshot(empty, user)
    expect(hasSeenStage6Story()).toBe(true)
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared' })).toBe(false)
  })

  it('survives a save snapshot → hydrate round trip, and unknown story keys never reach the wire', () => {
    _seedHydratedFirebaseProgressForTests(user)
    markStage6StorySeen()
    const saved = buildCloudProgressSnapshot()
    expect(saved.progress.storyFlags).toEqual({ stage6Rescue: 1 })

    _resetFirebaseProgressForTests()
    _resetStage6StoryForTests()
    const remote = JSON.parse(JSON.stringify(saved))
    remote.progress.storyFlags.somethingElse = 1
    expect(applyCloudProgressSnapshot(remote, user)).toBe(true)
    expect(readFirebasePlayerProgress().storyFlags).toEqual({ stage6Rescue: 1 })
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

  it('the client allow-list and database.rules.json agree on the flag ids (new + legacy)', () => {
    expect(STAGE6_STORY_FLAG_ID).toBe('stage6Rescue')
    expect([...STORY_FLAG_IDS].sort()).toEqual(['stage6Rescue', 'stage6Stranger'])
    const rules = JSON.parse(readFileSync(resolve('database.rules.json'), 'utf8'))
    const progressRules = rules.rules.users.$uid.progress
    const storyRule = progressRules.storyFlags.$storyId['.validate']
    const ruleIds = [...storyRule.matchAll(/\$storyId === '([^']*)'/g)].map((m) => m[1])
    expect(ruleIds.sort()).toEqual([...STORY_FLAG_IDS].sort())
    expect(storyRule).toContain("newData.val() === 1")
  })
})

// 2026-12-09 장면 교체(Terry "보여줘"): 옛 장면(stage6Stranger)을 본 계정도 새 구출 장면을 한 번 본다.
describe('legacy stage6Stranger flag (saw the 12-07 scene)', () => {
  function hydrateWith(storyFlags) {
    const snapshot = buildEmptySnapshot()
    snapshot.progress.storyFlags = storyFlags
    expect(applyCloudProgressSnapshot(snapshot, user)).toBe(true)
  }

  it('old flag only → the new scene still plays once, then not again', () => {
    hydrateWith({ stage6Stranger: 1 })
    expect(readFirebasePlayerProgress().storyFlags).toEqual({ stage6Stranger: 1 })
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared' })).toBe(true)
    expect(markStage6StorySeen()).toBe(true)
    expect(readFirebasePlayerProgress().storyFlags).toEqual({ stage6Stranger: 1, stage6Rescue: 1 })
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared' })).toBe(false)
  })

  it('new flag set → does not play', () => {
    hydrateWith({ stage6Rescue: 1 })
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared' })).toBe(false)
  })

  it('old flag survives load → save round trip alongside the new one', () => {
    hydrateWith({ stage6Stranger: 1 })
    markStage6StorySeen()
    const saved = buildCloudProgressSnapshot()
    expect(saved.progress.storyFlags).toEqual({ stage6Stranger: 1, stage6Rescue: 1 })
  })
})

// Terry 2026-12-09 "무조건 나는 계속 봐야돼": 최고관리자(projectAdmin.isProjectMaster)는 클리어마다 본다.
describe('project master sees it on every clear', () => {
  const master = { uid: user.uid, email: PROJECT_MASTER_EMAIL, emailVerified: true, providerIds: ['google.com'] }

  it('admin with the flag already set → plays', () => {
    const snapshot = buildEmptySnapshot()
    snapshot.progress.storyFlags = { stage6Rescue: 1 }
    applyCloudProgressSnapshot(snapshot, user)
    expect(hasSeenStage6Story()).toBe(true)
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared', user: master })).toBe(true)
    markStage6StorySeen() // also the session memory
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared', user: master })).toBe(true)
  })

  it('non-admin with the flag set → does not play', () => {
    const snapshot = buildEmptySnapshot()
    snapshot.progress.storyFlags = { stage6Rescue: 1 }
    applyCloudProgressSnapshot(snapshot, user)
    const plain = { ...master, email: 'someone@example.com' }
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared', user: plain })).toBe(false)
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared', user: { ...master, emailVerified: false } })).toBe(false)
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared', user: null })).toBe(false)
  })

  it('admin still only on a Stage 6 clear', () => {
    expect(shouldPlayStage6Story({ stageId: 'stage5', phase: 'cleared', user: master })).toBe(false)
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'gameover', user: master })).toBe(false)
  })
})

// 2026-12-09 "어떤식으로든 화면에 나타나야돼": 클리어 경로마다 처음 한 번은 반드시 나온다.
describe('first clear on every trigger path plays the scene', () => {
  it('signed in but progress not read yet at the clear moment (hydration race): plays', () => {
    setCloudProgressUser({ uid: 'late-user' })
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared' })).toBe(true)
  })

  it('a guest who saw it, then signs in to an account that never saw it: plays for that account', () => {
    expect(markStage6StorySeen()).toBe(false) // guest
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared' })).toBe(false)
    _seedHydratedFirebaseProgressForTests(user)
    expect(readFirebasePlayerProgress().storyFlags).toEqual({})
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared' })).toBe(true)
  })

  it('one account saw it; a different account on the same device still gets it once', () => {
    _seedHydratedFirebaseProgressForTests({ uid: 'first-user' })
    markStage6StorySeen()
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared' })).toBe(false)
    _resetFirebaseProgressForTests()
    _seedHydratedFirebaseProgressForTests({ uid: 'second-user' })
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared' })).toBe(true)
  })

  it('signed in, seen while progress was still loading: not again in this session for the same account', () => {
    setCloudProgressUser({ uid: 'late-user' })
    expect(markStage6StorySeen()).toBe(false) // nothing to write yet
    expect(shouldPlayStage6Story({ stageId: 'stage6', phase: 'cleared' })).toBe(false)
  })
})

function buildEmptySnapshot() {
  _seedHydratedFirebaseProgressForTests({ uid: 'template' })
  const snapshot = buildCloudProgressSnapshot()
  _resetFirebaseProgressForTests()
  return { ...snapshot, profile: { uid: user.uid, displayName: '', nickname: '' }, progress: JSON.parse(JSON.stringify(snapshot.progress)) }
}
