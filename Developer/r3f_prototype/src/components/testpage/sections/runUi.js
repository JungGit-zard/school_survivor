// 판 화면 · 결과 버튼(P4). 목록 버튼은 샌드박스 판을 열고, 판이 실제로 돌기 시작하면(런타임 시계가 흐른 뒤)
// 그 화면을 띄운다. 같은 동작은 판 안 테스트 패널(왼쪽 위 「테스트」)에도 있다 — 지금 판에서 바로 누를 수 있다.
// 안전: 여기 동작은 전부 먼저 qaSandboxRun을 확인하고, 아니면 아무것도 하지 않고 false를 돌려준다(일반 판 치트 금지).
// 결과창 카드(새 무기·새 옷)는 화면에만 띄운다 — 샌드박스 판은 해금·기록·저장을 하지 않는다.
import { useGameStore } from '../../../store/useGameStore.js'
import { getRuntimeElapsedMs } from '../../../lib/gameRuntimeTime.js'
import { emitSfx } from '../../../lib/sfxEvents.js'
import { getAccountUnlockableWeaponIds, isStarter } from '../../../lib/weaponCatalog.js'
import { isAccountUnlockableOutfitId, listOutfits } from '../../../lib/outfitCatalog.js'
import { STUDENT_SEARCH_GOLD_AMOUNT } from '../../../lib/studentSearchRewards.js'
import { qaTestActions as qa } from '../../../lib/qaTestActions.js'

const S = 'run-ui'
const store = () => useGameStore.getState()

export const inSandbox = () => store().qaSandboxRun === true

// 샌드박스 판이 아니면 false. 판 안 버튼·목록 버튼이 같은 함수를 쓴다.
export function sandboxOnly(fn) {
  return (...args) => (inSandbox() ? fn(...args) : false)
}

// 판이 실제로 돌기 시작한 뒤(런타임 시계가 afterMs 흐른 뒤) fn을 한 번 부른다. 폰에서 셰이더 준비가 길어도 기다린다.
// 그 사이 판이 바뀌거나(다시 시작·다른 버튼) 목록으로 나가면(일시정지 → 시계 멈춤) 부르지 않는다.
export function whenRunning(fn, { afterMs = 800, timeoutMs = 30000 } = {}) {
  const first = store()
  if (first.qaSandboxRun !== true) return false
  const key = first.gameKey
  const startMs = getRuntimeElapsedMs(first.elapsedMs)
  const startedAt = Date.now()
  const tick = () => {
    const s = store()
    if (s.qaSandboxRun !== true || s.gameKey !== key) return
    if (getRuntimeElapsedMs(s.elapsedMs) - startMs >= afterMs) { fn(); return }
    if (Date.now() - startedAt < timeoutMs) setTimeout(tick, 150)
  }
  setTimeout(tick, 150)
  return true
}

const playing = () => store().phase === 'playing'
const ended = () => store().phase === 'cleared' || store().phase === 'gameover'

// 결과창 카드 미리보기용 id(카탈로그에서 고른다 — 무기·옷이 바뀌어도 따라간다).
export const RESULT_WEAPON_ID = getAccountUnlockableWeaponIds().find((id) => !isStarter(id)) ?? null
export const RESULT_OUTFIT_ID = listOutfits().map((o) => o.id).find(isAccountUnlockableOutfitId) ?? null

// 판을 끝내고(진행 중이면 탈출 성공) 결과 칸을 채운다. 샌드박스 _onRunEnd가 칸을 비운 다음에 넣는다.
function endWith(patch) {
  return sandboxOnly(() => {
    if (playing() && !qa.clearNow()) return false
    if (!ended()) return false
    useGameStore.setState(patch)
    return true
  })
}

// 쓰러진 학생 대화. 대사 id는 지금 스테이지의 학생 대사 풀에서 고른다(조사 대사 모듈은 판 청크에 있어 늦게 읽는다).
function openStudent(rewardType) {
  if (!inSandbox() || !playing()) return false
  return import('../../../lib/investigationDialogue.js').then(({ getInvestigationDialogue }) => {
    const s = store()
    if (s.qaSandboxRun !== true || s.phase !== 'playing') return false
    const d = getInvestigationDialogue(s.currentStageId, 'unconsciousStudent') ?? {}
    const reward = rewardType === 'gold' ? { type: 'gold', amount: STUDENT_SEARCH_GOLD_AMOUNT } : { type: 'upgrade' }
    s.openStudentDialogue(d.dialogueId, reward, { subjectType: d.subjectType, subjectName: d.subjectName })
    return true
  })
}

export const runUiActions = Object.freeze({
  lowHp: () => qa.setHpRatio(0.2),
  portal: sandboxOnly(() => {
    if (!playing() || !qa.openPortal()) return false
    emitSfx({ id: 'portalAppear' })
    return true
  }),
  pause: () => qa.pause(),
  pauseAway: sandboxOnly(() => {
    if (!playing()) return false
    store().pauseGame('auto')
    return true
  }),
  bag: sandboxOnly(() => {
    if (!playing()) return false
    store().toggleQuestInventory()
    return true
  }),
  studentGold: () => openStudent('gold'),
  studentUpgrade: () => openStudent('upgrade'),
  die: () => qa.dieNow('qa'),
  escape: () => qa.clearNow(),
  resultWeapon: endWith({ newlyUnlockedWeaponIds: Object.freeze(RESULT_WEAPON_ID ? [RESULT_WEAPON_ID] : []) }),
  resultOutfit: endWith({ newlyUnlockedOutfitIds: Object.freeze(RESULT_OUTFIT_ID ? [RESULT_OUTFIT_ID] : []) }),
})

// 스1 샌드박스 판 → 돌기 시작하면 fn.
function runThen(id, group, ko, fn, run = {}) {
  return { id, section: S, group, ko, kind: 'run', run: { stageId: 'stage1', ...run }, then: () => { whenRunning(fn) } }
}

function inRun(id, ko, fn) {
  return { id, section: S, group: '판 안', ko, kind: 'action', inRun: true, action: () => fn() }
}

function grey(id, group, ko, badge, reason) {
  return { id, section: S, group, ko, kind: 'note', badge, reason }
}

const A = runUiActions
const G1 = '판 화면 (스1에서 열기)'
const G2 = '결과창 (스1에서 열기)'

export default [
  { id: 'u-hud', section: S, group: G1, ko: '플레이 화면(HUD) 기본', kind: 'run', run: { stageId: 'stage1' } },
  runThen('u-lowhp', G1, '체력 낮음 깜빡임 (HP 20%)', A.lowHp),
  { id: 'u-boss-warn', section: S, group: G1, ko: '보스 등장 경고 3초 (146초부터)', kind: 'run', run: { stageId: 'stage1', startSec: 146 } },
  runThen('u-portal', G1, '탈출구 열림 + 방향 안내', A.portal),
  runThen('u-pause', G1, '일시정지 / 설정 / 나가기 확인 (설정은 저장 안 됨)', A.pause),
  runThen('u-pause:away', G1, '자리 비움 일시정지', A.pauseAway),
  runThen('u-bag', G1, '퀘스트 가방', A.bag),
  runThen('u-student:gold', G1, '쓰러진 학생 대화 (골드)', A.studentGold),
  runThen('u-student:upgrade', G1, '쓰러진 학생 대화 (업그레이드)', A.studentUpgrade),

  runThen('u-death', G2, '사망 결과창', A.die),
  runThen('u-escape', G2, '탈출 성공 (보스 미처치)', A.escape),
  runThen('u-next-unlock', G2, '결과창 다음 해금 미리보기 (탈출 결과)', A.escape),
  runThen('u-result-exit', G2, '결과창 나가기 확인창 (사망 → 「로비로」 누르기)', A.die),
  runThen('u-result-weapon', G2, '결과창 새 무기 해금 카드 (보기만)', A.resultWeapon),
  runThen('u-result-outfit', G2, '결과창 새 옷 카드 (보기만)', A.resultOutfit),
  grey('u-result-now', G2, '결과창 즉시 표시 (다른 화면에서 돌아올 때)', '준비중',
    '결과창에서 상점·랭킹을 열었다가 판으로 돌아오는 길이 테스트 페이지 틀에 아직 없습니다(지금은 닫으면 목록으로). 틀이 showGameoverResultImmediately를 넘기면 켭니다.'),
  grey('u-continue', G2, '다음 스테이지 이어하기', '불가',
    '테스트 판(샌드박스)은 다음 스테이지로 이어 가지 않습니다 — 이어 가기는 이어지는 점수·저장 흐름을 써서 막아 두었습니다. 다음 스테이지는 「스테이지」 섹션의 처음부터 버튼으로 여세요.'),
  grey('u-fail-screen', G2, '화면 불러오기 실패', '불가',
    '이 화면은 본 게임 틀(ReadyGameApp) 안에만 있고 테스트 페이지에는 들어오지 않습니다. 테스트 페이지 자체의 불러오기 실패 화면은 비슷하게 생겼습니다.'),

  inRun('u-lowhp:now', '체력 20%', A.lowHp),
  inRun('u-portal:now', '탈출구 열기', A.portal),
  inRun('u-pause:now', '일시정지', A.pause),
  inRun('u-pause:away-now', '자리 비움 일시정지', A.pauseAway),
  inRun('u-bag:now', '퀘스트 가방', A.bag),
  inRun('u-student:gold-now', '학생 대화 (골드)', A.studentGold),
  inRun('u-student:upgrade-now', '학생 대화 (업그레이드)', A.studentUpgrade),
  inRun('u-death:now', '지금 사망', A.die),
  inRun('u-escape:now', '지금 탈출 성공', A.escape),
  inRun('u-result-weapon:now', '결과창 + 새 무기 카드', A.resultWeapon),
  inRun('u-result-outfit:now', '결과창 + 새 옷 카드', A.resultOutfit),
]
