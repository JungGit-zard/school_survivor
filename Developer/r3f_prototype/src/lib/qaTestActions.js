// 테스트 페이지 동작(2026-12-12). 판 시작(startTestRun)과 판 안 버튼들.
// 안전 규칙: 모든 함수는 먼저 스토어의 qaSandboxRun === true를 확인하고, 아니면 아무것도 하지 않고 false를 돌려준다
// (startTestRun은 resetGame(stageId, { qaSandbox: true })가 true일 때만 나머지를 한다). 패널이 버튼을 숨기는 것은
// 안전장치가 아니다 — 이 확인이 안전장치다. 샌드박스 판은 저장·기록·랭킹·GA4 어디에도 쓰지 않는다.
import { SURVIVAL_MILESTONES, useGameStore } from '../store/useGameStore.js'
import { getStageClearBonusRound, getStageConfig } from './stageConfig.js'
import { getRuntimeElapsedMs, setRuntimeElapsedMs } from './gameRuntimeTime.js'
import { isQaSandboxAllowed } from './qaSandbox.js'
import { applyQaRunBuild } from './qaRunBuild.js'
import { resetQaTestBridge, requestQaSkip, setQaAppearance, setQaArenaEmpty, setQaStartSec } from './qaTestBridge.js'

// 무적은 판 시작·다시 시작마다 기본으로 켠다. 테스터가 끈 뒤에는 다시 시작해도 꺼 둔다.
let godWanted = true

const store = () => useGameStore.getState()
const inSandbox = () => store().qaSandboxRun === true

export function startTestRun(stageId, {
  startSec = 0,
  intro = false,
  outfitId = null,
  appearance = null,
  build = null,
  arenaEmpty = false,
  god = true,
} = {}) {
  resetQaTestBridge()
  const ok = store().resetGame(stageId, { qaSandbox: true }) === true
  if (!ok || !inSandbox()) return false
  setQaArenaEmpty(arenaEmpty === true)
  if (appearance) setQaAppearance(appearance)
  if (outfitId || build) applyQaRunBuild({ ...(build ?? {}), outfitId })
  if (Number.isFinite(startSec) && startSec > 0) {
    const ms = Math.round(startSec * 1000)
    const milestones = getStageConfig(stageId).survivalMilestones ?? SURVIVAL_MILESTONES
    setRuntimeElapsedMs(ms)
    useGameStore.setState({
      elapsedMs: ms,
      survivalMilestonesHit: milestones.filter((m) => m.atMs < ms).map((m) => m.atMs),
    })
    setQaStartSec(startSec)
  }
  // 다시 켜기 구독(TestPage의 gameKey 구독)이 resetGame 안에서 옛 값으로 먼저 돌 수 있어 끄는 쪽도 명시한다.
  godWanted = god !== false
  store().setGodMode(godWanted)
  if (intro) {
    if (stageId === 'stage1') store().startStage1Intro()
    else store().startStageIntro(stageId)
  }
  return true
}

// 스8 버스 판(3d_work, lib/busRampage.js): 스토어의 샌드박스 진입을 그대로 쓴다. 테스트 세션에서만 열린다.
export function startBusRampageRun() {
  if (!isQaSandboxAllowed()) return false
  return store().startQaBusRampage?.() === true
}

// 판이 새로 마운트될 때(결과창 「다시 시작」 포함) TestPage가 부른다: 원하던 무적을 다시 켠다.
export function reapplyGodAfterReset() {
  if (!inSandbox() || !godWanted) return false
  return store().setGodMode(true)
}

export function setGod(on) {
  if (!inSandbox()) return false
  godWanted = on === true
  return store().setGodMode(godWanted)
}

export function isGodOn() {
  return inSandbox() && store().godMode === true
}

// r: 1 = 가득, 0.5 = 절반, 0 = HP 1.
export function setHpRatio(r) {
  if (!inSandbox()) return false
  const { player } = store()
  const maxHp = Math.max(1, player.maxHp ?? 1)
  const hp = Math.min(maxHp, Math.max(1, Math.round(maxHp * (Number(r) || 0))))
  useGameStore.setState({ player: { ...player, hp } })
  return true
}

// 판 안 골드만 늘린다. 샌드박스 판은 끝나면(또는 목록으로 나가면) 시작 값으로 되돌린다.
export function addGold(n = 100) {
  if (!inSandbox()) return false
  store().gainGold(n)
  return true
}

// 단추 칸(HUD)을 보이게 한다. addRunButtons는 게스트 세션 단추에도 더하므로 쓰지 않고 판 안 숫자만 올린다.
export function showRunButtons() {
  if (!inSandbox()) return false
  useGameStore.setState((s) => ({ runButtons: (s.runButtons ?? 0) + 1 }))
  return true
}

export function skipForward(sec = 30) {
  if (!inSandbox()) return false
  const nowSec = getRuntimeElapsedMs(store().elapsedMs) / 1000
  return requestQaSkip(nowSec + sec)
}

export function restartRun() {
  if (!inSandbox()) return false
  if (store().restartCurrentStage() !== true) return false
  reapplyGodAfterReset()
  return true
}

// 판 화면을 내린다(TestPage가 목록으로 돌아간다). 스토어는 샌드박스로 남고, 판 안 골드는 시작 값으로 되돌린다.
export function quitToList() {
  if (!inSandbox()) return false
  const s = store()
  if (s.qaSandboxGoldBase != null) useGameStore.setState({ goldTotal: s.qaSandboxGoldBase })
  if (s.phase === 'playing') s.pauseGame('manual')
  return true
}

export function openPortal() {
  if (!inSandbox()) return false
  store().activateEscapePortal()
  return true
}

export function clearNow() {
  if (!inSandbox()) return false
  return store().clearStage() === true
}

export function dieNow(cause = 'qa') {
  if (!inSandbox()) return false
  godWanted = false
  store().setGodMode(false)
  return store().killPlayer(cause) === true
}

export function spawnMatildaNow() {
  if (!inSandbox()) return false
  store().spawnMatilda()
  return true
}

// 마틸다 손키스 사망 연출(즉사 판정 지점은 killPlayer('matilda') 하나).
export function matildaKiss() {
  return dieNow('matilda')
}

export function pause() {
  if (!inSandbox()) return false
  store().pauseGame('manual')
  return true
}

// 클리어 → 보너스 판 제안 컷(스8 기사 컷 → 탑니다 → 버스 판, 플레이어와 같은 길, 2026-12-21). 샌드박스 판은 랭킹이 없어 결과를
// 보류하지 않으므로 제안 컷이 뜨지 않았다. 지금 스테이지 데이터에 보너스 판(clearBonusRound)이 있을 때만, 클리어 뒤 보류 표시를 샌드박스
// 안에서 세운다(빈 rankingRun — 샌드박스는 finishRankingRun·finishBusRampage에서 아무것도 쓰지 않는다). 그 뒤는 실제 흐름 그대로:
// 제안 컷(이때 버스 판 장면이 붙는다) → 탑니다/타지 않습니다 → 버스 판 → 종점 카드 → 결과창.
export function clearIntoBonusRoundOffer() {
  if (!inSandbox()) return false
  const stageId = store().currentStageId
  if (!getStageClearBonusRound(stageId)) return false
  if (store().phase === 'playing' && store().clearStage() !== true) return false
  const s = store()
  if (s.phase !== 'cleared' || s.qaSandboxRun !== true || s.busRampage != null) return false
  useGameStore.setState({
    deferredStageResult: { stageId, runId: s.progressRunId },
    rankingRun: s.rankingRun ?? { id: s.progressRunId, stages: [], written: null, writtenScore: 0 },
  })
  return true
}

export const qaTestActions = Object.freeze({
  startTestRun, startBusRampageRun, reapplyGodAfterReset, setGod, isGodOn, setHpRatio, addGold, showRunButtons,
  skipForward, restartRun, quitToList, openPortal, clearNow, dieNow, spawnMatildaNow, matildaKiss, pause, clearIntoBonusRoundOffer,
})
