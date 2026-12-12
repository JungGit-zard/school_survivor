// Stage 6 탈출 뒤 스토리 컷 — 위기의 로자리를 구하는 노란 머리 미남 학생(Terry 2026-12-07, 구출 장면 개편 2026-12-09).
// 결승 테이프 연출(useStage6ClearPanelHold) → 이 컷 → 1부 엔딩 컷 → 결과창(이후 흐름은 그대로).
// 박자(Terry 12-09 정리본):
//   1) threat  — 화면 가운데 로자리를 좀비 6마리가 둘러싸고 조여 온다. 로자리는 움찔 물러선다.
//   2) scream  — 한 마리가 덮친다. 로자리 「아아악!!!」(말, 속생각 아님). 장난감 RC카가 달려와 들이받는다 — 펑!
//                덮치던 좀비는 날아간다. RC카는 튕겨 나와 주인에게 돌아간다(그의 재사용 무기).
//   3) reveal  — 카메라가 옆으로 미끄러져(팬만, 줌·높이·각도 그대로) 화면 밖에 서 있던 학생을 비춘다. 리모콘을 든 채 잠깐 멈춤.
//   4) rush    — 그가 「위험해! 어서 피해!」 외치며 달려 들어와 커터칼 + RC카로 남은 좀비를 쓰러뜨린다. 카메라는 로자리로 돌아온다.
//   5) ask     — 로자리를 돌아보며 「괜찮아?」(탭 대기).
//   6) leave   — 뛰어서 화면 밖으로 사라진다(자동).
//   7) thought — 로자리가 그가 간 쪽을 보며 고개를 갸웃, 머리 위에 「?」. (저 학생은 누구지?) 탭하면 끝.
// 1~4는 자동으로 흐르고, 그 사이 탭하면 싸움을 건너뛰고 바로 「괜찮아?」로 간다. 건너뛰기는 언제나 컷 전체를 끝낸다.
// 플레이어마다 한 번만(Terry "한 번만 나오게 저장해"): 로그인 계정은 progress.storyFlags.stage6Rescue = 1을
// 메모리 진행도에 켜 두고, 클라우드에는 다음 정상 저장(로비 이동·판 끝)에 실린다. 이 파일은 저장을 직접 부르지 않는다.
// 3D 장면(components/expansion/Stage6StoryScene.jsx)·대사(components/Stage6StoryCut.jsx)·카메라(Game.jsx)·
// 로자리 자세(Player.jsx)는 아래 공유 상태로 박자를 맞춘다(React 리렌더 없이 매 프레임 읽는다).
import {
  getFirebaseProgressRuntimeSnapshot,
  isFirebaseProgressHydrated,
  peekFirebaseProgress,
  updateFirebasePlayerProgress,
} from './firebaseProgress.js'
import { isProjectMaster } from './projectAdmin.js'
import { isQaSandboxRunActive } from './qaSandbox.js'

export const STAGE6_STORY_STAGE_ID = 'stage6'
// 12-09 구출 장면으로 바뀌며 새 id(Terry "보여줘"): 12-07 장면을 본 계정(stage6Stranger = 1)도 새 장면을 한 번 본다.
// 옛 id는 firebaseProgress STORY_FLAG_IDS·규칙에 남아 옛 저장이 그대로 읽히고 다시 저장되지만, 여기서는 아무것도 막지 않는다.
export const STAGE6_STORY_FLAG_ID = 'stage6Rescue'
export const STAGE6_STORY_LINES = Object.freeze({
  scream: Object.freeze({ id: 'story.stage6.rosari.scream', speaker: 'rosari' }),
  stranger: Object.freeze({ id: 'story.stage6.stranger.001', speaker: 'stranger' }),
  ask: Object.freeze({ id: 'story.stage6.stranger.002', speaker: 'stranger' }),
  rosari: Object.freeze({ id: 'story.stage6.rosari.001', speaker: 'rosari', thought: true }),
})

// ── 박자와 시간표 ─────────────────────────────────────────────────────────
export const STAGE6_STORY_BEATS = Object.freeze(['threat', 'scream', 'reveal', 'rush', 'ask', 'leave', 'thought'])
// 자동으로 흐르는 박자의 시작 시각(컷 시작부터 ms). ask는 싸움이 다 끝난 시각.
export const STAGE6_STORY_BEAT_START_MS = Object.freeze({ threat: 0, scream: 1300, reveal: 2600, rush: 4200, ask: 7000 })
export const STAGE6_STORY_AUTO_BEATS = Object.freeze(['threat', 'scream', 'reveal', 'rush'])
// 박자마다 보이는 대사(없으면 상자 없음). scream은 덮치는 순간부터 펑 뒤까지, 외침은 달려 들어오는 동안.
export const STAGE6_STORY_BEAT_LINES = Object.freeze({
  scream: 'scream',
  rush: 'stranger',
  ask: 'ask',
  thought: 'rosari',
})
export const STAGE6_STORY_LEAVE_MS = 1100

export const STAGE6_STORY_TIMELINE = Object.freeze({
  lungeCrouchMs: 1300, // 덮칠 좀비가 몸을 움츠린다
  lungeLeapMs: 1500, // 로자리에게 뛰어든다
  carEnterMs: 1520, // RC카가 화면 밖에서 달려든다
  boomMs: 1900, // RC카가 들이받는다 — 펑!
  carBackMs: 2200, // 튕겨 나온 RC카가 주인에게 돌아가기 시작
  carHomeMs: 3150, // 학생 발밑 도착(카메라가 학생을 비추는 동안)
  revealPanMs: 800, // reveal 시작부터 카메라가 학생에게 닿기까지
  rushRunMs: 900, // rush 시작부터 학생이 싸움 자리에 닿기까지(카메라도 같은 시간에 로자리로 돌아온다)
})

// 위치는 로자리(컷 시작 순간 플레이어 위치) 기준 월드 오프셋. 화면 오른쪽 = +x, 화면 아래 = +z.
// 학생이 나타나는 쪽(side)이 +1이면 오른쪽, -1이면 왼쪽 — 맵 가운데 쪽을 고른다(벽 안으로 들어가지 않게).
// 좀비·싸움은 폰 세로 화면 반폭(약 3 units) 안(|x| ≤ 2.2)에서 끝난다. 카메라 줌은 건드리지 않는다.
// 학생의 첫 자리(화면 밖)는 실제 화면 폭으로 정한다(STAGE6_STORY_STUDENT.offscreenMargin).
export const STAGE6_STORY_STUDENT = Object.freeze({
  offscreenMargin: 0.9, // 화면 반폭 + 이만큼 밖에 서 있다가 카메라가 다가간다
  revealZ: 0.3,
  // 싸움 동선(rush 시작부터 ms, 좀비 근처로 대시 → 벤다). side=+1 기준.
  path: Object.freeze([
    Object.freeze({ atMs: 4200 + 900, to: Object.freeze([1.55, 0.95]) }),
    Object.freeze({ atMs: 5400, to: Object.freeze([1.55, 0.95]) }),
    Object.freeze({ atMs: 5750, to: Object.freeze([-0.25, 1.45]) }),
    Object.freeze({ atMs: 6050, to: Object.freeze([-0.25, 1.45]) }),
    Object.freeze({ atMs: 6350, to: Object.freeze([-1.3, -1.25]) }),
    Object.freeze({ atMs: 6650, to: Object.freeze([-1.3, -1.25]) }),
    Object.freeze({ atMs: 7000, to: Object.freeze([-0.85, -0.45]) }),
  ]),
  askStand: Object.freeze([-0.85, -0.45]),
  exitBeyondMargin: 1.6, // 떠날 때는 화면 반폭 + 이만큼 밖으로
})

// 좀비 6마리. start → (threat 끝) close 로 조여 오고, 그 뒤엔 아주 천천히 더 다가온다.
// z1은 덮치는 놈(RC카 펑), 나머지는 커터칼/RC카. side=+1 기준 좌표(실제는 x × side).
export const STAGE6_STORY_ZOMBIES = Object.freeze([
  Object.freeze({ key: 'z1', type: 'E01', start: Object.freeze([0.5, -2.4]), close: Object.freeze([0.15, -1.05]), killMs: 1900, killedBy: 'rcCar', lunger: true }),
  Object.freeze({ key: 'z3', type: 'E01', start: Object.freeze([2.1, 1.7]), close: Object.freeze([0.95, 0.78]), killMs: 5250, killedBy: 'cutter' }),
  Object.freeze({ key: 'z6', type: 'E01', start: Object.freeze([2.2, -1.5]), close: Object.freeze([1.0, -0.72]), killMs: 5650, killedBy: 'rcCar' }),
  Object.freeze({ key: 'z4', type: 'E01', start: Object.freeze([-1.2, 2.3]), close: Object.freeze([-0.55, 1.05]), killMs: 5900, killedBy: 'cutter' }),
  Object.freeze({ key: 'z2', type: 'E01', start: Object.freeze([-2.2, 0.2]), close: Object.freeze([-1.15, 0.05]), killMs: 6250, killedBy: 'rcCar' }),
  Object.freeze({ key: 'z5', type: 'E01', start: Object.freeze([-1.9, -2.0]), close: Object.freeze([-0.8, -0.95]), killMs: 6500, killedBy: 'cutter' }),
])
// 커터칼 베기: [시작, 끝] ms와 대상(대상이 쓰러지는 killMs가 그 안에 든다).
export const STAGE6_STORY_SLASHES = Object.freeze([
  Object.freeze({ target: 'z3', fromMs: 5100, toMs: 5400 }),
  Object.freeze({ target: 'z4', fromMs: 5750, toMs: 6050 }),
  Object.freeze({ target: 'z5', fromMs: 6350, toMs: 6650 }),
])
// 덮치기: 움츠림(lungeCrouchMs~lungeLeapMs) → 로자리 쪽으로 도약(lungeLeapMs~boomMs). 펑에 맞으면 날아간다.
export const STAGE6_STORY_LUNGE = Object.freeze({
  reach: Object.freeze([0.12, -0.7]), // 도약이 닿을 뻔한 자리(로자리 바로 앞 — 펑이 로자리를 가리지 않을 만큼만 떨어져)
  hop: 0.32, // 도약 높이
  blownTo: Object.freeze([-1.7, -1.75]), // 펑에 날아가 떨어지는 자리
  blownMs: 520, // 날아가는 시간
  blownHop: 0.9,
})
// RC카(rush 동안): 학생과 같이 들어와 z6, z2를 들이받고 학생 곁에 선다. side=+1 기준.
export const STAGE6_STORY_RC_CAR = Object.freeze({
  hitY: -0.5, // 펑 때 달려드는 줄(z): 덮치는 좀비 높이
  rush: Object.freeze([
    Object.freeze({ atMs: 4200, to: 'student' }),
    Object.freeze({ atMs: 5150, to: 'studentSide' }),
    Object.freeze({ atMs: 5650, to: 'z6' }),
    Object.freeze({ atMs: 5950, to: Object.freeze([0.2, -1.75]) }),
    Object.freeze({ atMs: 6250, to: 'z2' }),
    Object.freeze({ atMs: 7000, to: 'studentSide' }),
  ]),
})
export const STAGE6_STORY_ZOMBIE_CREEP_SPEED = 0.1

// ── 컷 공유 상태 ─────────────────────────────────────────────────────────
export const stage6StoryState = {
  active: false,
  beat: 'idle',
  beatStartMs: 0,
  anchorX: 0,
  anchorZ: 0,
  side: 1,
  token: 0,
}
// 카메라 팬(월드 오프셋). Game.jsx가 매 프레임 일반 추적 목표에 더한다(줌·높이·각도는 그대로). 컷이 끝나면 0.
export const stage6StoryCamera = { x: 0, z: 0 }
// 로자리 자세(Player.jsx가 'cleared' 동안 모델 그룹에 준다). 컷이 끝나면 원래대로 되돌린다.
export const stage6StoryRosari = { active: false, yaw: 0, lean: 0, tilt: 0, dx: 0, dz: 0, applied: false, baseYaw: 0 }

const listeners = new Set()
function notify() { for (const listener of listeners) listener() }
export function subscribeStage6Story(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export function getStage6StoryToken() { return stage6StoryState.active ? stage6StoryState.token : 0 }

/** 맵 가운데 쪽(벽에서 먼 쪽)에서 학생이 나타나게 고른다. 가운데면 오른쪽. */
export function pickStage6StorySide(anchorX) {
  return Number.isFinite(anchorX) && anchorX > 0.5 ? -1 : 1
}

export function startStage6Story({ anchorX = 0, anchorZ = 0, nowMs = performance.now() } = {}) {
  stage6StoryState.active = true
  stage6StoryState.beat = 'threat'
  stage6StoryState.beatStartMs = nowMs
  stage6StoryState.anchorX = Number.isFinite(anchorX) ? anchorX : 0
  stage6StoryState.anchorZ = Number.isFinite(anchorZ) ? anchorZ : 0
  stage6StoryState.side = pickStage6StorySide(stage6StoryState.anchorX)
  stage6StoryState.token += 1
  stage6StoryCamera.x = 0
  stage6StoryCamera.z = 0
  notify()
}

export function setStage6StoryBeat(beat, nowMs = performance.now()) {
  if (!stage6StoryState.active || stage6StoryState.beat === beat) return
  stage6StoryState.beat = beat
  stage6StoryState.beatStartMs = nowMs
  notify()
}

/** 다음 박자. 탭: 싸움 중(1~4)이면 「괜찮아?」로 건너뛰고, ask → leave → thought → (끝 = null). */
export function getStage6StoryNextBeatOnTap(beat) {
  if (STAGE6_STORY_AUTO_BEATS.includes(beat)) return 'ask'
  if (beat === 'ask') return 'leave'
  if (beat === 'leave') return 'thought'
  return null
}

/** 자동 박자의 길이(ms). 탭 대기 박자는 null. */
export function getStage6StoryAutoBeatDuration(beat) {
  const index = STAGE6_STORY_AUTO_BEATS.indexOf(beat)
  if (index < 0) return beat === 'leave' ? STAGE6_STORY_LEAVE_MS : null
  const next = STAGE6_STORY_AUTO_BEATS[index + 1] ?? 'ask'
  return STAGE6_STORY_BEAT_START_MS[next] - STAGE6_STORY_BEAT_START_MS[beat]
}

export function getStage6StoryNextAutoBeat(beat) {
  const index = STAGE6_STORY_AUTO_BEATS.indexOf(beat)
  if (index >= 0) return STAGE6_STORY_AUTO_BEATS[index + 1] ?? 'ask'
  return beat === 'leave' ? 'thought' : null
}

/**
 * 컷 시작부터의 장면 시각(ms). 자동 박자 안에서는 그 박자 끝을 넘지 않는다(대사 타이머와 어긋나지 않게).
 * ask 이후는 싸움이 다 끝난 시각(ask 시작) 그대로.
 */
export function getStage6StoryTimelineMs(nowMs = performance.now(), state = stage6StoryState) {
  if (!state.active) return 0
  const start = STAGE6_STORY_BEAT_START_MS[state.beat]
  if (start === undefined || state.beat === 'ask') return STAGE6_STORY_BEAT_START_MS.ask
  const duration = getStage6StoryAutoBeatDuration(state.beat)
  return start + Math.max(0, Math.min(duration, nowMs - state.beatStartMs))
}

export function endStage6Story() {
  stage6StoryCamera.x = 0
  stage6StoryCamera.z = 0
  stage6StoryRosari.active = false
  if (!stage6StoryState.active) return
  stage6StoryState.active = false
  stage6StoryState.beat = 'idle'
  notify()
}

// Player.jsx: 컷 동안 로자리 모델 그룹(meshGroup)에 자세를 준다. 컷이 끝나면 한 번 원래대로(기울기·물러섬 0, 방향 복귀).
export function applyStage6StoryRosariPose(group) {
  const pose = stage6StoryRosari
  if (!group) return
  if (pose.active) {
    if (!pose.applied) pose.baseYaw = group.rotation.y
    // 기울기·갸웃은 로자리가 바라보는 방향 기준(YXZ). x·z가 0이면 원래 순서와 같은 자세다.
    group.rotation.order = 'YXZ'
    group.rotation.y = pose.yaw
    group.rotation.x = pose.lean
    group.rotation.z = pose.tilt
    group.position.set(pose.dx, 0, pose.dz)
    pose.applied = true
    return
  }
  if (pose.applied) {
    group.rotation.x = 0
    group.rotation.z = 0
    group.rotation.y = pose.baseYaw
    group.position.set(0, 0, 0)
    pose.applied = false
  }
}

// ── 한 번만 ───────────────────────────────────────────────────────────────
// 이번 접속에서 이미 본 표시. 플레이어(로그인 uid / 게스트)마다 따로 둔다 — 게스트로 본 뒤 로그인하면
// 그 계정은 아직 못 봤으므로 다시 나와야 한다(2026-12-09 "어떤식으로든 화면에 나타나야돼" 경로 점검).
const sessionSeen = new Set()

function currentStoryOwnerKey() {
  try {
    const uid = getFirebaseProgressRuntimeSnapshot()?.uid
    return typeof uid === 'string' && uid ? `uid:${uid}` : 'guest'
  } catch {
    return 'guest'
  }
}

export function hasSeenStage6Story() {
  if (sessionSeen.has(currentStoryOwnerKey())) return true
  if (!isFirebaseProgressHydrated()) return false
  return peekFirebaseProgress('storyFlags', STAGE6_STORY_FLAG_ID) === 1
}

// 컷이 끝날 때(탭 끝·건너뛰기) 한 번. 저장 요청은 하지 않는다 — 다음 정상 저장에 실린다.
export function markStage6StorySeen() {
  sessionSeen.add(currentStoryOwnerKey())
  // QA 샌드박스 판(테스트 페이지 포함)은 스토리 플래그를 계정에 쓰지 않는다 — 이번 세션 메모리만.
  if (isQaSandboxRunActive()) return false
  if (!isFirebaseProgressHydrated()) return false
  if (peekFirebaseProgress('storyFlags', STAGE6_STORY_FLAG_ID) === 1) return false
  updateFirebasePlayerProgress((progress) => {
    progress.storyFlags = { ...progress.storyFlags, [STAGE6_STORY_FLAG_ID]: 1 }
    return progress
  })
  return true
}

/**
 * Stage 6 클리어(phase 'cleared')이고 아직 이 컷을 보지 않았으면 true.
 * 최고관리자(projectAdmin.isProjectMaster — Terry 계정)는 한 번만 규칙을 건너뛰고 클리어마다 본다
 * (Terry 2026-12-09 "무조건 나는 계속 봐야돼"). 봤음 표시는 그대로 켜져도 된다. 건너뛰기는 언제나 컷을 끝낸다.
 */
export function shouldPlayStage6Story({ stageId, phase, user = null }) {
  if (stageId !== STAGE6_STORY_STAGE_ID || phase !== 'cleared') return false
  if (isProjectMaster(user)) return true
  return !hasSeenStage6Story()
}

export function _resetStage6StoryForTests() {
  sessionSeen.clear()
  stage6StoryState.active = false
  stage6StoryState.beat = 'idle'
  stage6StoryState.beatStartMs = 0
  stage6StoryState.side = 1
  stage6StoryState.token = 0
  stage6StoryCamera.x = 0
  stage6StoryCamera.z = 0
  stage6StoryRosari.active = false
  stage6StoryRosari.applied = false
  listeners.clear()
}

// ── 시간표 풀이(순수) ─────────────────────────────────────────────────────
/** 장면 시각 t(ms)에 쓰러진 좀비인가. */
export function isStage6StoryZombieDown(zombie, timelineMs) {
  return timelineMs >= zombie.killMs
}

const clamp01 = (v) => Math.max(0, Math.min(1, v))
export const stage6StoryEaseInOut = (t) => { const k = clamp01(t); return k * k * (3 - 2 * k) }

/**
 * 카메라 팬 오프셋 x(월드, side 적용 전 절대값 기준이 아니라 실제 방향 포함).
 * reveal: 0 → 학생 자리로 미끄러짐, 잠깐 머묾 → rush: 로자리로 돌아옴. 그 밖은 0.
 */
export function getStage6StoryCameraPanX(timelineMs, studentOffsetX) {
  const { reveal, rush } = STAGE6_STORY_BEAT_START_MS
  const { revealPanMs, rushRunMs } = STAGE6_STORY_TIMELINE
  if (timelineMs <= reveal) return 0
  if (timelineMs < rush) return studentOffsetX * stage6StoryEaseInOut((timelineMs - reveal) / revealPanMs)
  return studentOffsetX * (1 - stage6StoryEaseInOut((timelineMs - rush) / rushRunMs))
}

/** 좀비의 장면 시각 t 위치(로자리 기준 오프셋, side 적용). 쓰러진 뒤는 쓰러진 자리. */
export function getStage6StoryZombieOffset(zombie, timelineMs, side = 1) {
  const t = Math.min(timelineMs, zombie.killMs)
  const closeAt = STAGE6_STORY_BEAT_START_MS.scream
  let x
  let z
  if (t <= closeAt) {
    const k = stage6StoryEaseInOut(t / closeAt)
    x = zombie.start[0] + (zombie.close[0] - zombie.start[0]) * k
    z = zombie.start[1] + (zombie.close[1] - zombie.start[1]) * k
  } else {
    // 조금씩 더 다가온다(로자리 쪽으로).
    const extra = Math.min(0.35, STAGE6_STORY_ZOMBIE_CREEP_SPEED * (t - closeAt) / 1000)
    const len = Math.hypot(zombie.close[0], zombie.close[1]) || 1
    x = zombie.close[0] - (zombie.close[0] / len) * extra
    z = zombie.close[1] - (zombie.close[1] / len) * extra
  }
  if (zombie.lunger && t > STAGE6_STORY_TIMELINE.lungeLeapMs) {
    const { lungeLeapMs, boomMs } = STAGE6_STORY_TIMELINE
    const k = clamp01((t - lungeLeapMs) / (boomMs - lungeLeapMs))
    const [cx, cz] = zombie.close
    x = cx + (STAGE6_STORY_LUNGE.reach[0] - cx) * k
    z = cz + (STAGE6_STORY_LUNGE.reach[1] - cz) * k
  }
  return [x * side, z]
}
