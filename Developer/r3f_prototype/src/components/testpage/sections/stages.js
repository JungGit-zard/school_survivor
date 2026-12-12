// 스테이지 · 타임라인 · 위험요소 버튼(P0 「처음부터」 + P1, 2026-12-12). 목록은 스테이지 표에서 만든다 — 새 스테이지·행·순서가
// 생기면 버튼도 저절로 생긴다. 「N초부터 시작」은 그 전 행을 이미 지난 것으로 표시하고 시작한다(lib/qaStartAtSeed.js) —
// 지난 웨이브가 한꺼번에 쏟아지지 않는다. 생존 보너스도 시작 시각 전 것은 이미 받은 것으로 친다.
import { STAGE_CONFIGS, getStageConfig, isStageVisible } from '../../../lib/stageConfig.js'
import { STAGE_INTRO_IDS, useGameStore } from '../../../store/useGameStore.js'
import { getRuntimeSpawnEventsForStage, isBossType, isRepeatingBurstEvent } from '../../../lib/burstEvents.js'
import { EXPANSION_STAGES, isExpansionStage } from '../../../lib/expansionContent.js'
import { STAGE6_PROGRAMME } from '../../../lib/stage6Programme.js'
import { getE04IntroSec } from '../../../lib/stage2ProjectileRules.js'
import { CHIEF_IDS } from '../../../lib/stageChiefContent.js'
import { getRuntimeElapsedMs } from '../../../lib/gameRuntimeTime.js'
import { requestQaSkip, requestQaTeleport } from '../../../lib/qaTestBridge.js'
import { formationName, mmss, stageNo, zombieName } from './enemies.js'

const S = 'stages'
const STAGE_IDS = Object.keys(STAGE_CONFIGS)
const OVERTIME_START_SEC = 240 // Enemies.jsx OVERTIME_REINFORCEMENT_START_SEC(확장 스테이지는 데이터 overtime.startSec)
const DOGE_SEC = 60 // Enemies.jsx DOGE_SPAWN_SEC(스1~5만, 확장 스테이지는 도지 없음)

const at = (stageId, startSec, extra = {}) => ({ stageId, startSec: Math.max(0, startSec), ...extra })
const run = (id, group, ko, runOpts, more = {}) => ({ id, section: S, group, ko, kind: 'run', run: runOpts, ...more })

// 타임라인 행: 대형·치프·반복 증원이 붙은 행. 보스 행(보스 섹션)·코인 행(아래 코인 버튼)은 뺀다. 같은 초의 행은 하나로 묶는다.
export function namedTimelineRows(stageId) {
  const rows = []
  const bySec = new Map()
  getRuntimeSpawnEventsForStage(stageId).forEach((evt, index) => {
    if (isBossType(evt.type) || evt.rewardEvent) return
    const repeating = isRepeatingBurstEvent(evt)
    if (!evt.formation && !CHIEF_IDS.includes(evt.type) && !repeating) return
    const name = evt.formation ? formationName(evt.formation)
      : repeating ? `${evt.repeatIntervalSec}초마다 증원` : `치프 ${zombieName(evt.type)}`
    let row = bySec.get(evt.sec)
    if (!row) {
      row = { stageId, sec: evt.sec, indexes: [], names: [] }
      bySec.set(evt.sec, row)
      rows.push(row)
    }
    row.indexes.push(index)
    if (!row.names.includes(name)) row.names.push(name)
  })
  return rows.sort((a, b) => a.sec - b.sec)
}

const overtimeStartSec = (stageId) => EXPANSION_STAGES[stageId]?.overtime?.startSec ?? OVERTIME_START_SEC
const stageUsesE04 = (stageId) => getRuntimeSpawnEventsForStage(stageId).some((evt) => evt.type === 'E04' || evt.mixedTypes?.includes('E04'))
const coinRows = (stageId) => getRuntimeSpawnEventsForStage(stageId).filter((evt) => evt.rewardEvent === 'coinMonster' || evt.type === 'E08')

function perStageButtons(stageId) {
  const cfg = getStageConfig(stageId)
  const n = stageNo(stageId)
  const out = []
  // 시작 대사(인트로): 샌드박스 판은 원래 인트로를 건너뛴다 — 이 버튼만 대사를 띄운다.
  if (STAGE_INTRO_IDS[stageId]) out.push(run(`st-intro:${stageId}`, '시작 대사', `${n} 시작 대사`, { stageId, intro: true }))
  for (const row of namedTimelineRows(stageId)) {
    out.push(run(`st-row:${stageId}:${row.sec}`, `${n} 타임라인`, `${n} ${mmss(row.sec)} ${row.names.join(' · ')}`, at(stageId, row.sec - 3)))
  }
  for (const m of cfg.survivalMilestones ?? []) {
    out.push(run(`st-milestone:${stageId}:${m.atMs}`, '생존 보너스 알림', `${n} ${m.label ?? '생존 보너스'} (${mmss(m.atMs / 1000)})`, at(stageId, m.atMs / 1000 - 2)))
  }
  const ot = overtimeStartSec(stageId)
  out.push(run(`st-overtime:${stageId}`, '오버타임 · 탈출 뒤 압박', `${n} 오버타임 웨이브 (${mmss(ot)}~)`, at(stageId, ot - 3)))
  out.push(run(`st-post-exit:${stageId}`, '오버타임 · 탈출 뒤 압박', `${n} 탈출구 개방 후 압박 (+10%/회)`, at(stageId, (cfg.escapePortalSec ?? 210) - 2)))
  if (!isExpansionStage(stageId)) out.push(run(`st-doge:${stageId}`, '도지 · 코인 몬스터', `${n} 춤추는 도지 (1:00)`, at(stageId, DOGE_SEC - 3)))
  for (const evt of coinRows(stageId)) {
    out.push(run(`st-coin:${stageId}:${evt.sec}`, '도지 · 코인 몬스터', `${n} 코인 몬스터 (${mmss(evt.sec)})`, at(stageId, evt.sec - 3)))
  }
  if (stageUsesE04(stageId)) {
    const sec = getE04IntroSec(stageId)
    out.push(run(`st-e04:${stageId}`, '원거리 좀비 첫 경고', `${n} 원거리 좀비 첫 발사 (${mmss(sec)})`, at(stageId, sec - 3)))
  }
  return out
}

// 판 안: 앞으로 건너뛰기(지난 행은 쏟아지지 않는다). 지금보다 앞선 시각이면 아무 일도 없다.
const nowSec = () => getRuntimeElapsedMs(useGameStore.getState().elapsedMs) / 1000
const currentConfig = () => getStageConfig(useGameStore.getState().currentStageId)
function skipTo(ctx, toSec, label) {
  if (!(toSec > nowSec())) { ctx.toast(`이미 ${label} 뒤입니다`); return }
  if (requestQaSkip(toSec)) ctx.toast(`${label}(${mmss(toSec)})로 건너뜀`)
}
const inRun = (id, ko, action) => ({ id, section: S, group: '판 안 시간 이동', ko, kind: 'action', inRun: true, action })

export default [
  // P0: 스테이지마다 처음부터(새 스테이지는 자동으로 생긴다).
  ...STAGE_IDS.map((stageId) => ({
    id: `st-run:${stageId}`,
    section: S,
    group: '처음부터',
    ko: `${stageNo(stageId)} 처음부터 (${STAGE_CONFIGS[stageId].title})`,
    kind: 'run',
    ...(isStageVisible(stageId) ? {} : { badge: '초안' }),
    run: { stageId },
  })),
  {
    id: 'st-draft', section: S, group: '처음부터', ko: '스9·스10 초안 안내', kind: 'note',
    reason: '초안 스테이지(공개 전)는 위 「처음부터」 목록에 「초안」 표시로 함께 있습니다. 행이 적은 임시 타임라인입니다.',
  },

  // 주요 순간(자주 보는 것). 아래 스테이지별 타임라인에도 같은 행이 있다.
  run('st-first-run', '주요 순간', '첫 플레이 흐름 (스1 인트로)', { stageId: 'stage1', intro: true }),
  run('st-s2-guard', '주요 순간', '스2 경비 추격 크루 (0:40)', at('stage2', 37)),
  run('st-s3-crew', '주요 순간', '스3 런좀비 크루 (1:12)', at('stage3', 69)),
  run('st-s3-reinforce', '주요 순간', '스3 보스 구간 10초 증원 (2:30~)', at('stage3', 148)),
  run('st-s4-cauldron', '주요 순간', '스4 압력 가마솥 폭발 (15초마다)', at('stage4', 12)),
  run('st-s4-ring', '주요 순간', '스4 사방 급식판 (2:48)', at('stage4', 165)),
  run('st-s5-call', '주요 순간', '스5 전교 호출 방송 (1:13)', at('stage5', 70)),
  run('st-s6-speech', '주요 순간', '스6 훈화 말씀 고리 (+첫 안내 종)', at('stage6', 26)),
  run('st-s6-relay', '주요 순간', '스6 이어달리기 대열 (2:04)', at('stage6', 120)),
  run('st-s7-bus', '주요 순간', '스7 노란 학원 버스 (0:20, 30초마다)', at('stage7', 16)),
  run('st-s7-ambush', '주요 순간', '스7 편의점 알바 기습 (0:36)', at('stage7', 33)),
  run('st-s8-pop', '주요 순간', '스8 뻥이요! 뻥튀기 (0:40)', at('stage8', 37)),
  {
    id: 'st-guides', section: S, group: '주요 순간', ko: '스테이지 안내 (스4 위험·스5 호출·스6 큐)', kind: 'note',
    reason: '따로 안내 화면은 없습니다. 안내는 시간에 맞춰 뜹니다 — 위 「스4 압력 가마솥」「스5 전교 호출 방송」「스6 훈화 말씀」 버튼으로 보세요.',
  },

  // 스6 운동회 순서(STAGE6_PROGRAMME): 순서 2초 전부터.
  ...STAGE6_PROGRAMME.map((entry) => run(`st-s6-prog:${entry.id}`, '스6 운동회 순서', `스6 순서: ${entry.titleKo} (${mmss(entry.startSec)})`, at('stage6', entry.startSec - 2))),

  ...STAGE_IDS.flatMap(perStageButtons),

  inRun('st-skip:10', '+10초', (ctx) => skipTo(ctx, nowSec() + 10, '+10초')),
  inRun('st-skip:60', '+60초', (ctx) => skipTo(ctx, nowSec() + 60, '+60초')),
  inRun('st-skip:boss', '보스 3초 전으로', (ctx) => skipTo(ctx, (useGameStore.getState().bossSpawnSec ?? 150) - 3, '보스 3초 전')),
  inRun('st-skip:matilda', '마틸다 경고 직전으로', (ctx) => skipTo(ctx, (currentConfig().matildaWarningSec ?? 205) - 3, '마틸다 경고 직전')),
  inRun('st-skip:portal', '탈출구 개방 직전으로', (ctx) => skipTo(ctx, (currentConfig().escapePortalSec ?? 210) - 2, '탈출구 개방 직전')),
  inRun('st-skip:overtime', '오버타임 직전으로', (ctx) => skipTo(ctx, overtimeStartSec(useGameStore.getState().currentStageId) - 3, '오버타임 직전')),
  // 스4 가마솥은 무대 가운데(0, 2) — 로자리 이동(Player.jsx 쪽 처리는 P2 패키지).
  inRun('st-s4-cauldron:go', '스4 가마솥 앞으로 (로자리 이동)', (ctx) => {
    if (requestQaTeleport({ x: 0, z: 2 })) ctx.toast('가마솥 앞으로 이동 요청')
  }),
]
