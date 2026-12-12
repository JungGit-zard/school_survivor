// 좀비 버튼(P1, 2026-12-12). 목록은 게임 표에서 만든다 — 새 좀비·치프·대형이 생기면 버튼도 저절로 생긴다.
// 시험 몸은 그 좀비의 「홈 스테이지」 빈 경기장(웨이브 없음) 샌드박스 판에서 로사리 곁에 나온다(lib/qaTestBridge.js 소환 요청 →
// Enemies.jsx가 다음 프레임에 기존 addEnemies 경로로 낸다). 샌드박스 판이 아니면 요청은 모두 false로 버려진다.
import { STAGE_CONFIGS } from '../../../lib/stageConfig.js'
import { ENEMY_TYPE_NAMES } from '../../../lib/enemyEntityPool.js'
import { getRuntimeSpawnEventsForStage, isBossType, isRepeatingBurstEvent } from '../../../lib/burstEvents.js'
import { getStageRotationRoster } from '../../../lib/stageRosterRotation.js'
import { CHIEF_IDS, chiefBodyCount } from '../../../lib/stageChiefContent.js'
import { SANTA_SLEIGH_TYPE, SANTA_TYPES } from '../../../lib/santaEvent.js'
import { getZombieTypeLabel } from '../../../lib/zombieEncyclopedia.js'
import { requestQaSpawn } from '../../../lib/qaTestBridge.js'

const S = 'enemies'

export const stageNo = (stageId) => `스${String(stageId).replace(/^stage/, '')}`
export const mmss = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

// 도감 표에 이름이 없는 셋은 여기서 붙인다(getZombieTypeLabel은 id를 그대로 돌려준다).
const NAME_FALLBACK = Object.freeze({ RDZ: '도로 좀비', XSG: '산타 좀비(선물보따리)', XSL: '썰매 산타' })
export function zombieName(type) {
  return NAME_FALLBACK[type] ?? getZombieTypeLabel(type)
}

// 스테이지 표의 대형(formation) 이름. 표에 새 대형이 생기면 id가 그대로 이름이 된다(버튼은 그래도 생긴다).
export const FORMATION_KO = Object.freeze({
  swarm: '일렬 몰이', ring: '포위 고리', pincer: '양쪽 협공',
  runZombieCrew: '런좀비 크루', stage2GuardChase: '경비 추격 크루', stage5CallLane: '전교 호출 레인',
  assembly_row: '조회 줄', track_lanes: '이어달리기 계주', shop_doors: '가게 문 기습', sale_crowd: '세일 손님',
})
export const formationName = (formation) => FORMATION_KO[formation] ?? formation

// 표에서 나오지 않는 몸의 홈 스테이지(대형 빌더가 내는 종·날짜 한정 산타).
const HOME_OVERRIDE = Object.freeze({ RZC: 'stage3', RZG: 'stage2', XSG: 'stage1', XSL: 'stage1' })
const STAGE_IDS = Object.keys(STAGE_CONFIGS)

function buildHomeStages() {
  const home = new Map()
  for (const stageId of STAGE_IDS) {
    const types = []
    for (const evt of getRuntimeSpawnEventsForStage(stageId)) types.push(evt.type, ...(evt.mixedTypes ?? []))
    types.push(...getStageRotationRoster(stageId))
    for (const type of types) if (type && !home.has(type)) home.set(type, stageId)
  }
  return home
}
const HOME = buildHomeStages()

// 보스가 아닌 모든 좀비(ENEMY_TYPE_NAMES). 어느 표에도 없는 보관 초안은 스1 빈 경기장에서 본다.
export const NON_BOSS_TYPES = Object.freeze(ENEMY_TYPE_NAMES.filter((type) => type && !isBossType(type)))
export function homeStageOf(type) {
  return HOME_OVERRIDE[type] ?? HOME.get(type) ?? null
}

const emptyArenaRun = (stageId) => ({ stageId: stageId ?? 'stage1', arenaEmpty: true })
const spawn = (req) => () => { requestQaSpawn(req) }

// 표에서 「이름 있는」 대형 행: 스테이지마다 대형 하나당 첫 행 하나. 크루 두 가지는 아래 전용 버튼이 맡는다.
const CREW_FORMATIONS = new Set(['runZombieCrew', 'stage2GuardChase'])
export function namedFormationRows() {
  const rows = []
  for (const stageId of STAGE_IDS) {
    const seen = new Set()
    getRuntimeSpawnEventsForStage(stageId).forEach((evt, index) => {
      if (!evt.formation || CREW_FORMATIONS.has(evt.formation) || seen.has(evt.formation)) return
      seen.add(evt.formation)
      rows.push({ stageId, index, evt })
    })
  }
  return rows
}

function spawnButtons() {
  const out = []
  for (const type of NON_BOSS_TYPES) {
    const stageId = homeStageOf(type)
    const group = stageId ? `${stageNo(stageId)} 좀비` : '보관 초안 (스테이지 없음 · 스1에서)'
    const name = `${zombieName(type)} (${type})`
    // 썰매 산타는 위에서 아래로 지나가는 몸이라 고리 배치가 없다 — ×5도 한 마리씩 차례로 위에서 나온다.
    out.push(
      { id: `z-spawn:${type}`, section: S, group, ko: `${name} 소환`, kind: 'run', run: emptyArenaRun(stageId), then: spawn({ kind: 'enemy', type, count: 1, placement: 'near' }) },
      { id: `z-spawn:${type}:x5`, section: S, group, ko: `${name} ×5`, kind: 'run', run: emptyArenaRun(stageId), then: spawn({ kind: 'enemy', type, count: 5, placement: type === SANTA_SLEIGH_TYPE ? 'near' : 'ring' }) },
    )
  }
  return out
}

const CREWS = [
  { name: 'runZombieCrew', ko: '런좀비 크루', stageId: 'stage3' },
  { name: 'stage2GuardChase', ko: '바바리맨 추격 (경비 크루)', stageId: 'stage2' },
  { name: 'santaSleigh', ko: '썰매 산타', stageId: 'stage1' },
]

// 웨이브 특수 첫 등장 자막: 역할(발밑 고리 색)을 단 몸 셋을 차례로 낸다(HUD가 줄 세워 보여 준다).
const DEBUT_SPECIMENS = [
  { type: 'E06', waveRole: 'tank' },
  { type: 'E05', waveRole: 'rush' },
  { type: 'E04', waveRole: 'ranged' },
]

export default [
  // 빈 경기장: 스테이지마다(위험요소·배경만 보고 싶을 때). 소환 버튼들도 이 상태에서 시작한다.
  ...STAGE_IDS.map((stageId) => ({
    id: `z-arena:${stageId}`, section: S, group: '빈 경기장 (웨이브 끄기)', ko: `${stageNo(stageId)} 빈 경기장`, kind: 'run',
    run: emptyArenaRun(stageId),
  })),

  ...CHIEF_IDS.map((type) => ({
    id: `z-chief:${type}`, section: S, group: '중간보스(치프) 등장 배너', ko: `${zombieName(type)} 등장 배너`, kind: 'run',
    run: emptyArenaRun(homeStageOf(type)),
    then: spawn({ kind: 'enemy', type, count: chiefBodyCount(type), placement: 'near' }),
  })),
  ...CHIEF_IDS.map((type) => ({
    id: `z-chief:${type}:now`, section: S, group: '판 안 소환', ko: `치프 ${zombieName(type)} 지금`, kind: 'action', inRun: true,
    action: spawn({ kind: 'enemy', type, count: chiefBodyCount(type), placement: 'near' }),
  })),

  ...CREWS.map(({ name, ko, stageId }) => ({
    id: `z-crew:${name}`, section: S, group: '크루 · 대형', ko, kind: 'run', run: emptyArenaRun(stageId), then: spawn({ kind: 'formation', name }),
  })),
  ...CREWS.map(({ name, ko }) => ({
    id: `z-crew:${name}:now`, section: S, group: '판 안 소환', ko: `${ko} 지금`, kind: 'action', inRun: true, action: spawn({ kind: 'formation', name }),
  })),

  // 이름 있는 대형 행: 홈 스테이지 빈 경기장에서 그 행을 바로 낸다. 반복 행(전교 호출)은 표 시각 3초 전부터 시작한다.
  ...namedFormationRows().map(({ stageId, index, evt }) => (isRepeatingBurstEvent(evt)
    ? { id: `z-row:${stageId}:${index}`, section: S, group: '크루 · 대형', ko: `${stageNo(stageId)} ${formationName(evt.formation)} (${mmss(evt.sec)}부터)`, kind: 'run', run: { stageId, startSec: Math.max(0, evt.sec - 3) } }
    : { id: `z-row:${stageId}:${index}`, section: S, group: '크루 · 대형', ko: `${stageNo(stageId)} ${formationName(evt.formation)} (${zombieName(evt.type)})`, kind: 'run', run: emptyArenaRun(stageId), then: spawn({ kind: 'burstRow', index }) })),

  { id: 'z-lineup', section: S, group: '검수', ko: '투사체 좀비 25종 한 줄', kind: 'run', run: emptyArenaRun('stage1'), then: spawn({ kind: 'lineup' }) },
  { id: 'z-lineup:now', section: S, group: '판 안 소환', ko: '투사체 좀비 25종 한 줄 지금', kind: 'action', inRun: true, action: spawn({ kind: 'lineup' }) },
  {
    id: 'z-debut', section: S, group: '검수', ko: '웨이브 특수 좀비 첫 등장 자막 (탱크·돌진·원거리)', kind: 'run', run: emptyArenaRun('stage1'),
    then: () => { for (const { type, waveRole } of DEBUT_SPECIMENS) requestQaSpawn({ kind: 'enemy', type, count: 1, placement: 'near', waveRole }) },
  },
  {
    id: 'z-thief', section: S, group: '검수', ko: `E90 ${zombieName('E90')}이 교과서 훔치기`, kind: 'run', run: emptyArenaRun(homeStageOf('E90')),
    then: spawn({ kind: 'enemy', type: 'E90', count: 1, placement: 'near', textbooks: 6 }),
  },
  { id: 'z-doge:now', section: S, group: '판 안 소환', ko: '춤추는 도지 지금', kind: 'action', inRun: true, action: spawn({ kind: 'doge' }) },
  { id: 'z-coin:now', section: S, group: '판 안 소환', ko: '코인 몬스터 지금', kind: 'action', inRun: true, action: spawn({ kind: 'enemy', type: 'E08', count: 1 }) },

  // 산타(날짜 한정)는 소환 요청으로 언제든 나온다(12-25 뒤에도).
  ...SANTA_TYPES.map((type) => ({
    id: `z-santa:${type}`, section: S, group: '산타 좀비', ko: `${zombieName(type)} 바로`, kind: 'run', run: emptyArenaRun('stage1'),
    then: spawn(type === SANTA_SLEIGH_TYPE ? { kind: 'formation', name: 'santaSleigh' } : { kind: 'enemy', type, count: 1 }),
  })),

  ...spawnButtons(),
]
