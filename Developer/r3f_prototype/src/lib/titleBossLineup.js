// 타이틀 배경 보스 = "이 플레이어가 만난 보스"(Terry 2026-12-07).
// - 만난 보스를 최근에 만난 순서로, 많아야 TITLE_BOSS_LINEUP_MAX(5)마리.
// - 기록이 하나도 없으면(새 계정·게스트 첫 화면) isDefault: true — 타이틀이 오늘의 고정 3마리(B01·B02·B03)를 직접 그린다.
// - "만났다" = 도감 조우 기록과 같은 순간(zombieEncyclopedia.recordZombieEncounter, 스폰 시). 마틸다(B01 몸)는 빼고,
//   스테이지 보스(stageConfig bossType 중 조우 저장 대상)만 센다.
// 출처:
// - 로그인 + 진행도 수화: progress.bossLastMetAt(보스 id → 그 보스를 만난 스테이지 결과의 at, ms). 판 끝 결과 쓰기
//   한 번에 같이 실린다(firebaseProgress.js). 시각이 없는 보스는 progress.encounteredZombieTypes에 있으면 스테이지
//   순서(뒤 스테이지 = 더 최근)로 시각 있는 보스들 뒤에 붙는다 — 이 기능 전부터 있던 계정의 첫 화면.
// - 로그인했지만 아직 수화 전: isDefault: true.
// - 게스트: 이 탭 메모리의 기록(이 탭에서 게스트로 한 판들에서 만난 순서). 새로고침하면 사라진다.
// 브라우저 저장소(localStorage·sessionStorage·기기 스테이지 칸)에는 아무것도 남기지 않는다.
import { STAGE_CONFIGS, VISIBLE_STAGE_IDS } from './stageConfig.js'
import {
  isFirebaseProgressSignedIn,
  isBossMetId,
  isFirebaseProgressHydrated,
  noteFirebaseRunBossMet,
  readFirebasePlayerProgressOrDefault,
  subscribeFirebaseProgressRuntime,
} from './firebaseProgress.js'

export const TITLE_BOSS_LINEUP_MAX = 5

// 스테이지 순서의 보스 id(앞 = 앞 스테이지). 공개된 스테이지(VISIBLE_STAGE_IDS)만 — 초안 스테이지 보스는
// 그 스테이지가 공개되면 저절로 들어온다. 모듈 순환을 피하려고 처음 쓸 때 만든다.
let stageBossOrder = null
let stageBossRank = null
function getStageBossRank() {
  if (stageBossRank) return stageBossRank
  const order = []
  for (const stageId of VISIBLE_STAGE_IDS) {
    const boss = STAGE_CONFIGS[stageId]?.bossType
    if (isBossMetId(boss) && !order.includes(boss)) order.push(boss)
  }
  stageBossOrder = Object.freeze(order)
  stageBossRank = new Map(order.map((id, index) => [id, index]))
  return stageBossRank
}

// 타이틀이 셀 수 있는 보스 id 전부(스테이지 순서).
export function getTitleStageBossIds() {
  getStageBossRank()
  return [...stageBossOrder]
}

export function isTitleStageBoss(id) {
  return typeof id === 'string' && getStageBossRank().has(id)
}

function toAllowSet(displayable) {
  if (displayable == null) return null
  if (displayable instanceof Set) return displayable
  if (Array.isArray(displayable)) return new Set(displayable)
  return null
}

// 순수 함수. bossLastMetAt: { id: ms }, encounteredZombieTypes: { id: 1 }, displayable: 그릴 수 있는 id(배열/Set, 생략 = 전부).
export function resolveTitleBossLineup({ bossLastMetAt, encounteredZombieTypes, displayable } = {}) {
  const rank = getStageBossRank()
  const allow = toAllowSet(displayable)
  const timed = []
  const untimed = []
  for (const [id, stageIndex] of rank) {
    const at = Number(bossLastMetAt?.[id])
    if (Number.isFinite(at) && at > 0) timed.push({ id, at, stageIndex })
    else if (encounteredZombieTypes?.[id] === 1 || encounteredZombieTypes?.[id] === true) untimed.push({ id, stageIndex })
  }
  // 최근 먼저. 같은 시각이면 뒤 스테이지 보스가 먼저.
  timed.sort((a, b) => (b.at - a.at) || (b.stageIndex - a.stageIndex))
  untimed.sort((a, b) => b.stageIndex - a.stageIndex)
  const bosses = []
  for (const { id } of [...timed, ...untimed]) {
    if (allow && !allow.has(id)) continue
    bosses.push(id)
    if (bosses.length >= TITLE_BOSS_LINEUP_MAX) break
  }
  // 그릴 보스가 하나도 없으면(기록 없음, 또는 기록된 보스를 타이틀이 못 그림) 오늘의 고정 3마리.
  return { bosses, isDefault: bosses.length === 0 }
}

// --- 게스트: 이 탭 메모리의 기록 ------------------------------------------------------------------

const sessionMet = new Map() // id -> 순번(클수록 최근)
let sessionSeq = 0
let sessionNewest = ''

// recordZombieEncounter가 스폰마다 부른다 — 보스가 아닌 몸은 첫 글자 비교 한 번으로 끝난다.
// 로그인(수화) 중이면 진행도 모듈 메모리에 "이번 스테이지에서 만남"을 적어 판 끝 결과 쓰기에 실리게 하고,
// 게스트면 이 탭 메모리에 적는다. 어느 쪽도 기기 저장소(localStorage·기기 칸)에는 남기지 않는다.
export function noteTitleBossMet(type, { matilda = false } = {}) {
  if (typeof type !== 'string' || type.charCodeAt(0) !== 66 /* 'B' */) return false
  if (matilda || !isTitleStageBoss(type)) return false
  if (isFirebaseProgressHydrated()) return noteFirebaseRunBossMet(type)
  // 로그인했지만 수화 전: 저장할 계정도, 게스트 기록도 아니다.
  if (isFirebaseProgressSignedIn()) return false
  if (sessionNewest === type) return false
  sessionMet.set(type, ++sessionSeq)
  sessionNewest = type
  emit()
  return true
}

// --- 읽기 ---------------------------------------------------------------------------------------

export function loadTitleBossLineup({ displayable } = {}) {
  if (isFirebaseProgressHydrated()) {
    const progress = readFirebasePlayerProgressOrDefault()
    return resolveTitleBossLineup({
      bossLastMetAt: progress.bossLastMetAt,
      encounteredZombieTypes: progress.encounteredZombieTypes,
      displayable,
    })
  }
  if (isFirebaseProgressSignedIn()) return { bosses: [], isDefault: true }
  return resolveTitleBossLineup({ bossLastMetAt: Object.fromEntries(sessionMet), displayable })
}

// --- 구독 ---------------------------------------------------------------------------------------

const listeners = new Set()
let unsubscribeRuntime = null

function emit() {
  for (const listener of [...listeners]) {
    try {
      listener()
    } catch (error) {
      console.warn('Title boss lineup listener failed.', error?.message ?? error)
    }
  }
}

// 진행도 수화·계정 전환(로그인/로그아웃)·판 끝 결과 반영·게스트 기록 변화 때 listener()를 인자 없이 부른다.
// 받는 쪽은 loadTitleBossLineup(자기 displayable)을 다시 부르면 된다. 반환값 = 구독 해제.
export function subscribeTitleBossLineup(listener) {
  if (typeof listener !== 'function') return () => {}
  listeners.add(listener)
  if (!unsubscribeRuntime) unsubscribeRuntime = subscribeFirebaseProgressRuntime(emit)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && unsubscribeRuntime) {
      unsubscribeRuntime()
      unsubscribeRuntime = null
    }
  }
}

export function _resetTitleBossLineupForTests() {
  sessionMet.clear()
  sessionSeq = 0
  sessionNewest = ''
  listeners.clear()
  if (unsubscribeRuntime) unsubscribeRuntime()
  unsubscribeRuntime = null
}
