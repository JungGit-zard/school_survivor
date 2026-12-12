// 보스 · 마틸다 버튼(P2). 보스·패턴·소환 버튼은 카탈로그(STAGE_CONFIGS·BOSS_BURST_TYPES·확장 보스 표·B10 표)에서 만든다 —
// 새 보스나 패턴이 들어오면 버튼이 저절로 생긴다. 판 안 버튼(inRun)은 판 화면 왼쪽 위 「테스트」 패널에 보인다.
// 모든 동작은 lib/qaBodyControls.js·qaTestActions.js·qaTestBridge.js를 지나고, 샌드박스 판이 아니면 false로 끝난다.
import { STAGE_CONFIGS, isStageVisible } from '../../../lib/stageConfig.js'
import { BOSS_BURST_TYPES } from '../../../lib/burstEvents.js'
import { EXPANSION_BOSSES } from '../../../lib/expansionContent.js'
import { AUTHORED_ATTACK_BOSSES } from '../../../lib/stage5ViceBoss.js'
import { getZombieTypeLabel } from '../../../lib/zombieEncyclopedia.js'
import { requestQaSpawn } from '../../../lib/qaTestBridge.js'
import { useGameStore } from '../../../store/useGameStore.js'
import {
  cutBossHpTo, cutBossHpToEnrage, findLiveBosses, forceBossPattern, forceBossSummon, killBosses, listBossPatterns,
  listBossSummons, matildaPajamaBlockNow, runWhenReady, teleportNearBoss,
} from '../../../lib/qaBodyControls.js'

const S = 'bosses'
// 보스전은 150초에 시작한다. 3초 앞에서 시작해 경고·호위까지 실제 순서대로 본다.
export const BOSS_NOW_START_SEC = 147
export const MATILDA_WARN_START_SEC = 202
export const BOSS_HP_STEPS = Object.freeze([85, 70, 50, 30])
// 보스별 묶음 id(기획 목록 b01·b02…). 표에 없는 보스(B06~B09)는 b-pattern.
const BOSS_ITEM_IDS = Object.freeze({ B01: 'b01', B02: 'b02', B03: 'b03', B04: 'b04', B10: 'b10', B05: 'b05', B11: 'b11', B12: 'b12' })
const itemIdFor = (bossType) => BOSS_ITEM_IDS[bossType] ?? 'b-pattern'

const stageNo = (stageId) => stageId.slice(5)
export function bossName(type) {
  return EXPANSION_BOSSES[type]?.nameKo ?? AUTHORED_ATTACK_BOSSES[type]?.nameKo ?? getZombieTypeLabel(type)
}
const inSandbox = () => useGameStore.getState().qaSandboxRun === true

function inRun(id, ko, action, { section = S, group } = {}) {
  return { id, section, group, ko, kind: 'action', inRun: true, action }
}

// 보스가 있어야 하는 판 안 버튼: 보스가 없으면 무엇을 먼저 누를지 알려 준다(샌드박스가 아니면 false → 패널이 알린다).
const withBoss = (fn) => (ctx) => {
  if (!inSandbox()) return false
  if (findLiveBosses().length === 0) {
    ctx.toast('살아 있는 보스가 없습니다 — 「보스전 바로」나 「소환」을 먼저 누르세요')
    return undefined
  }
  return fn(ctx)
}

const toastResult = (ctx, ok, okText, failText = '지금은 이 보스 상태에서 할 수 없습니다') => {
  ctx.toast(ok ? okText : failText)
  return undefined
}

const bossNow = Object.keys(STAGE_CONFIGS).map((stageId) => {
  const bossType = STAGE_CONFIGS[stageId].bossType
  return {
    id: `b-now:${stageId}`, section: S, group: '보스전 바로 (147초부터)',
    ko: `스${stageNo(stageId)} 보스전 바로 (${bossName(bossType)})`, kind: 'run',
    ...(isStageVisible(stageId) ? {} : { badge: '초안' }),
    run: { stageId, startSec: BOSS_NOW_START_SEC },
  }
})

const bossSpawn = BOSS_BURST_TYPES.map((type) => inRun(
  `b-spawn:${type}`, `${type} ${bossName(type)} 소환`,
  (ctx) => {
    if (!requestQaSpawn({ kind: 'boss', type })) return false
    ctx.toast(`${type} 소환 요청`)
    return undefined
  },
  { group: '보스 소환 (아무 판에나)' },
))

const bossBody = [
  ...BOSS_HP_STEPS.map((pct) => inRun(`b-hp:${pct}`, `보스 체력 ${pct}%`, withBoss((ctx) => toastResult(ctx, cutBossHpTo(pct / 100), `보스 체력 ${pct}%로`, `이미 ${pct}% 아래입니다`)), { group: '보스 체력' })),
  inRun('b-enrage', '보스 격노 전환 (50%, B11·B12는 30%)', withBoss((ctx) => toastResult(ctx, cutBossHpToEnrage(), '격노 체력으로 깎았습니다', '이미 격노 체력 아래입니다')), { group: '보스 체력' }),
  inRun('b-kill', '보스 처치 (마틸다 제외)', withBoss((ctx) => toastResult(ctx, killBosses() > 0, '보스 처치')), { group: '보스 체력' }),
  inRun('b-near', '보스 옆으로 이동', withBoss((ctx) => toastResult(ctx, teleportNearBoss(), '보스 옆으로 이동')), { group: '보스 체력' }),
]

// 패턴: 지금 시전 가능하게(체력 조건이 있으면 먼저 깎는다). 보스가 기술 중이면 그 기술이 끝난 뒤 바로 나온다.
const bossPatterns = listBossPatterns().map((p) => inRun(
  `${itemIdFor(p.bossType)}:${p.id}`, `${p.bossType} ${p.ko} 지금`,
  withBoss((ctx) => toastResult(ctx, forceBossPattern(p.id), `${p.ko} — 곧 나옵니다 (가까이 가야 나오는 기술도 있습니다)`, `${p.bossType}가 없거나 지금 체력·단계에서는 안 나오는 기술입니다`)),
  { group: `${p.bossType} ${bossName(p.bossType)} 패턴` },
))

const bossSummons = listBossSummons().map((summon) => inRun(
  `${itemIdFor(summon.bossType)}:${summon.id}`, `${summon.bossType} ${summon.ko} 지금`,
  withBoss((ctx) => toastResult(ctx, forceBossSummon({ type: summon.bossType }), `${summon.ko} — 경고 뒤 소환`, `${summon.bossType}가 없거나 소환 횟수를 다 썼습니다`)),
  { group: `${summon.bossType} ${bossName(summon.bossType)} 패턴` },
))

// B10 교무회의 소집은 체력 85/50/25%에서 한 번씩(50%는 격노 전환 뒤). 決 도장은 패턴 버튼(b10_p1).
const b10Hp = [85, 50, 25].map((pct) => inRun(
  `b10:hp-${pct}`, `B10 체력 ${pct}% (교무회의 소집)`,
  withBoss((ctx) => toastResult(ctx, cutBossHpTo(pct / 100 - 0.005, { type: 'B10' }), `B10 체력 ${pct}%`, 'B10이 없거나 이미 그 아래입니다')),
  { group: `B10 ${bossName('B10')} 패턴` },
))

const b04Barrage = inRun('b04:barrage', 'B04 재료 포격 (설명)', (ctx) => {
  ctx.info('B04 재료 포격', '주방장 좀비는 체력 50% 위(1페이즈)에서는 계속 재료를 던집니다. 「스4 보스전 바로」로 들어가 보스 가까이 서 있으면 됩니다.')
  return undefined
}, { group: `B04 ${bossName('B04')} 패턴` })

const matilda = [
  ...Object.keys(STAGE_CONFIGS).map((stageId) => ({
    id: `m-warn:${stageId}`, section: S, group: '마틸다 경고 (202초부터)', ko: `스${stageNo(stageId)} 마틸다 경고 카운트다운`, kind: 'run',
    ...(isStageVisible(stageId) ? {} : { badge: '초안' }),
    run: { stageId, startSec: MATILDA_WARN_START_SEC },
  })),
  inRun('m-now', '마틸다 바로 소환', (ctx) => ctx.actions.spawnMatildaNow(), { group: '마틸다' }),
  inRun('m-dash', '마틸다 돌진 가속 보기', (ctx) => {
    if (!ctx.actions.spawnMatildaNow()) return false
    ctx.toast('계속 피하세요 — 돌진할 때마다 빨라집니다(상한 없음)')
    return undefined
  }, { group: '마틸다' }),
  inRun('m-kiss', '마틸다 손키스 사망', (ctx) => ctx.actions.matildaKiss(), { group: '마틸다' }),
  inRun('m-pajama', '곰돌이 잠옷 막기 (무적 꺼짐)', (ctx) => {
    if (!inSandbox()) return false
    ctx.actions.setGod(false)
    return toastResult(ctx, matildaPajamaBlockNow(), '잠옷이 손키스를 막았습니다 (무적 꺼짐)', '지금은 막기를 볼 수 없습니다')
  }, { group: '마틸다' }),
  inRun('v-kiss-fx', '마틸다 손키스 연출', (ctx) => ctx.actions.matildaKiss(), { section: 'visuals', group: '판 안 연출' }),
]

// 보스 처치 → 처치 표시가 서면 탈출(결과창: 보스 처치 탈출).
const escapeAfterBoss = inRun('u-escape-boss', '보스 처치 후 탈출', withBoss((ctx) => {
  if (killBosses() === 0) return toastResult(ctx, false, '')
  runWhenReady(
    () => useGameStore.getState().bossDefeated === true || findLiveBosses().length === 0,
    () => ctx.actions.clearNow(),
    { timeoutMs: 4000 },
  )
  ctx.toast('보스 처치 — 곧 탈출합니다')
  return undefined
}), { section: 'run-ui', group: '결과' })

export default [
  ...bossNow, ...bossSpawn, ...bossBody, ...bossPatterns, ...bossSummons, ...b10Hp, b04Barrage, ...matilda, escapeAfterBoss,
]
