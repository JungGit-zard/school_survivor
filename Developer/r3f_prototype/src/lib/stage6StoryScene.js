// Stage 6 탈출 뒤 스토리 컷(Terry 2026-12-07).
// 결승 테이프 연출(useStage6ClearPanelHold) → 이 컷 → 1부 엔딩 컷 → 결과창(이후 흐름은 그대로).
//  - 로자리는 화면 가운데(카메라가 따라가는 실제 플레이어 그대로). 옆에서 노란 머리 남학생(이름 ???)이 좀비 몇 마리를
//    로자리와 같은 커터칼 + 자기 무기 리모콘 스포츠카로 쓰러뜨리며 「위험해! 어서 피해!」를 외치고, 화면 밖으로 사라진다.
//  - 그 뒤 로자리가 속으로 생각한다: (저 학생은 누구지?) — 생각이라 괄호로 쓴다. 탭하면 컷이 끝난다.
//  - 플레이어마다 한 번만(Terry "한 번만 나오게 저장해"): 로그인 계정은 progress.storyFlags.stage6Stranger = 1을
//    메모리 진행도에 켜 두고, 클라우드에는 다른 켜짐 표시(조우 기록 등)처럼 다음 정상 저장(로비 이동·판 끝)에 실린다.
//    이 파일은 저장을 직접 부르지 않는다. 게스트는 다른 게스트 진행도처럼 이번 접속 메모리에만 남는다.
// 3D 장면(components/expansion/Stage6StoryScene.jsx)과 대사(components/Stage6StoryCut.jsx)는 아래 공유 상태 하나로
// 박자를 맞춘다(React 리렌더 없이 매 프레임 읽는다).
import { isFirebaseProgressHydrated, peekFirebaseProgress, updateFirebasePlayerProgress } from './firebaseProgress.js'

export const STAGE6_STORY_STAGE_ID = 'stage6'
export const STAGE6_STORY_FLAG_ID = 'stage6Stranger'
export const STAGE6_STORY_LINES = Object.freeze({
  stranger: Object.freeze({ id: 'story.stage6.stranger.001', speaker: 'stranger' }),
  rosari: Object.freeze({ id: 'story.stage6.rosari.001', speaker: 'rosari', thought: true }),
})

// 박자: fight(외치고 싸움, 탭 대기) → leave(뛰어서 화면 밖으로, 자동) → thought(로자리 생각, 탭 대기) → 끝.
export const STAGE6_STORY_BEATS = Object.freeze(['fight', 'leave', 'thought'])
export const STAGE6_STORY_LEAVE_MS = 1100

// 싸움 시간표(fight 박자 시작부터 ms). 좀비 3마리: 커터칼 1, 리모콘카 1, 리모콘카 들이받기 + 커터칼 마무리 1.
// 위치는 로자리(컷 시작 순간 플레이어 위치) 기준 월드 오프셋. 화면 오른쪽 = +x, 화면 아래 = +z.
// 폰 세로 화면 반폭(약 3 units) 안에 다 들어오게 x ≤ 2.4로 둔다(카메라 줌은 건드리지 않는다).
export const STAGE6_STORY_STUDENT = Object.freeze({
  enterFrom: Object.freeze([4.6, -0.3]),
  stand: Object.freeze([1.05, 0.15]),
  enterMs: 450,
  exitTo: Object.freeze([14, -0.6]),
})
export const STAGE6_STORY_ZOMBIES = Object.freeze([
  Object.freeze({ key: 'z1', type: 'E01', start: Object.freeze([2.05, -0.55]), killMs: 950, killedBy: 'cutter' }),
  Object.freeze({ key: 'z2', type: 'E01', start: Object.freeze([2.4, 0.85]), killMs: 1650, killedBy: 'rcCar' }),
  Object.freeze({ key: 'z3', type: 'E01', start: Object.freeze([1.75, 1.55]), killMs: 2350, killedBy: 'cutter' }),
])
// 커터칼 베기(학생이 대상 쪽으로 한 걸음 들어가며 벤다): [시작, 끝] ms와 대상.
export const STAGE6_STORY_SLASHES = Object.freeze([
  Object.freeze({ target: 'z1', fromMs: 700, toMs: 1050 }),
  Object.freeze({ target: 'z3', fromMs: 2100, toMs: 2450 }),
])
// 리모콘 스포츠카: 학생 발밑에서 출발 → z2 들이받기 → z3 들이받기(커터칼 마무리 직전) → 학생 곁으로 복귀.
export const STAGE6_STORY_RC_CAR = Object.freeze({
  launchMs: 1100,
  waypoints: Object.freeze([
    Object.freeze({ atMs: 1100, to: 'student' }),
    Object.freeze({ atMs: 1650, to: 'z2' }),
    Object.freeze({ atMs: 2150, to: 'z3' }),
    Object.freeze({ atMs: 2700, to: 'studentSide' }),
  ]),
})
export const STAGE6_STORY_FIGHT_DONE_MS = 2700
export const STAGE6_STORY_ZOMBIE_CREEP_SPEED = 0.18

// ── 컷 공유 상태 ─────────────────────────────────────────────────────────
export const stage6StoryState = {
  active: false,
  beat: 'idle',
  beatStartMs: 0,
  fightStartMs: 0,
  // fight 박자를 탭으로 일찍 끝내면 그 순간까지 안 죽은 좀비를 함께 쓰러뜨린다.
  fightCutMs: Infinity,
  anchorX: 0,
  anchorZ: 0,
  token: 0,
}
const listeners = new Set()
function notify() { for (const listener of listeners) listener() }
export function subscribeStage6Story(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export function getStage6StoryToken() { return stage6StoryState.active ? stage6StoryState.token : 0 }

export function startStage6Story({ anchorX = 0, anchorZ = 0, nowMs = performance.now() } = {}) {
  stage6StoryState.active = true
  stage6StoryState.beat = 'fight'
  stage6StoryState.beatStartMs = nowMs
  stage6StoryState.fightStartMs = nowMs
  stage6StoryState.fightCutMs = Infinity
  stage6StoryState.anchorX = Number.isFinite(anchorX) ? anchorX : 0
  stage6StoryState.anchorZ = Number.isFinite(anchorZ) ? anchorZ : 0
  stage6StoryState.token += 1
  notify()
}

export function setStage6StoryBeat(beat, nowMs = performance.now()) {
  if (!stage6StoryState.active || stage6StoryState.beat === beat) return
  if (stage6StoryState.beat === 'fight') stage6StoryState.fightCutMs = Math.max(0, nowMs - stage6StoryState.fightStartMs)
  stage6StoryState.beat = beat
  stage6StoryState.beatStartMs = nowMs
  notify()
}

export function endStage6Story() {
  if (!stage6StoryState.active) return
  stage6StoryState.active = false
  stage6StoryState.beat = 'idle'
  notify()
}

// ── 한 번만 ───────────────────────────────────────────────────────────────
// 이번 접속에서 이미 본 표시(게스트 정본, 로그인 계정은 진행도 표시와 함께 본다).
const sessionSeen = new Set()

export function hasSeenStage6Story() {
  if (sessionSeen.has(STAGE6_STORY_FLAG_ID)) return true
  if (!isFirebaseProgressHydrated()) return false
  return peekFirebaseProgress('storyFlags', STAGE6_STORY_FLAG_ID) === 1
}

// 컷이 끝날 때(탭 끝·건너뛰기) 한 번. 저장 요청은 하지 않는다 — 다음 정상 저장에 실린다.
export function markStage6StorySeen() {
  sessionSeen.add(STAGE6_STORY_FLAG_ID)
  if (!isFirebaseProgressHydrated()) return false
  if (peekFirebaseProgress('storyFlags', STAGE6_STORY_FLAG_ID) === 1) return false
  updateFirebasePlayerProgress((progress) => {
    progress.storyFlags = { ...progress.storyFlags, [STAGE6_STORY_FLAG_ID]: 1 }
    return progress
  })
  return true
}

/** Stage 6 클리어(phase 'cleared')이고 아직 이 컷을 보지 않았으면 true. */
export function shouldPlayStage6Story({ stageId, phase }) {
  return stageId === STAGE6_STORY_STAGE_ID && phase === 'cleared' && !hasSeenStage6Story()
}

export function _resetStage6StoryForTests() {
  sessionSeen.clear()
  stage6StoryState.active = false
  stage6StoryState.beat = 'idle'
  stage6StoryState.beatStartMs = 0
  stage6StoryState.fightStartMs = 0
  stage6StoryState.fightCutMs = Infinity
  stage6StoryState.token = 0
  listeners.clear()
}

// ── 시간표 풀이(순수) ─────────────────────────────────────────────────────
/** fight 시작부터 t ms에 쓰러진 좀비인가. fight를 탭으로 끊었으면 그 시각에 남은 좀비도 쓰러진다. */
export function isStage6StoryZombieDown(zombie, fightMs, fightCutMs = Infinity) {
  return fightMs >= Math.min(zombie.killMs, fightCutMs)
}
