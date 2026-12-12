// 테스트 페이지 「N초부터 시작」·「건너뛰기」·「빈 경기장」·소환 요청(2026-12-12, P1). 순수 모듈 — R3F·React 없음.
//
// 왜 필요한가: Enemies.jsx는 시계(sec)가 지난 단발 버스트를 전부 그 자리에서 터뜨린다. 판을 147초에서 시작하거나 30초를
// 건너뛰면 그 사이 행이 첫 프레임에 한꺼번에 쏟아진다(실측 스7·스8 147초 전 몸 172개). 그래서 시작/건너뛰기 시각 T 전의
// 행을 「이미 터진 것」으로 표시하고, 반복 행·오버타임은 T 다음 회차부터 이어 가게 장부를 맞춘다.
// 이 모듈은 장부(typed array)만 고친다. 부르는 쪽(Enemies.jsx)이 샌드박스 판일 때만 부른다.
import { isRepeatingBurstEvent, repeatingBurstTickAt, repeatingBurstTickCount } from './burstEvents.js'

// 「빈 경기장」은 시작 시각을 무한대로 둔 것과 같다: 모든 행·반복·오버타임·도지가 이미 지난 것으로 표시된다.
// 행 목록은 그대로 두므로(인덱스 유지) burstRow 요청은 빈 경기장에서도 그 행을 낼 수 있다.
export const QA_ARENA_EMPTY_SEC = Infinity
export const QA_TRACK_LANE_FORMATION = 'track_lanes'
const EPS = 1e-6

// T보다 엄격히 앞선 마지막 회차(없으면 -1). T와 정확히 같은 회차는 남겨 둔다 — 「T부터」 시작이다.
export function lastRepeatTickBefore(evt, sec) {
  if (!isRepeatingBurstEvent(evt)) return -1
  if (sec === Infinity) return repeatingBurstTickCount(evt) - 1
  return repeatingBurstTickAt(evt, sec - EPS) ?? -1
}

/**
 * 시작(또는 건너뛰기) 시각 sec 전의 스폰 장부를 「이미 지남」으로 맞춘다. 값은 올리기만 한다(이미 지난 것을 되돌리지 않는다).
 * refs = { fired: Uint8Array, scheduledRepeatTicks: Int16Array, consumedRepeatTicks: Int16Array, trackLaneCueFired: Uint8Array }
 * options = { overtimeTickAt(sec) -> tick|null, dogeSec = 60, overtimeTick = -1, dogeSpawned = false }
 * 돌려준 값: { overtimeTick, dogeSpawned, marked } — 부르는 쪽이 자기 ref에 넣는다. marked = 이번에 새로 표시한 단발 행 수.
 */
export function seedQaStartAt(burstEvents, sec, refs, options = {}) {
  const { overtimeTickAt = () => null, dogeSec = 60, overtimeTick = -1, dogeSpawned = false } = options
  const events = burstEvents ?? []
  let marked = 0
  if (!(sec > 0)) return { overtimeTick, dogeSpawned, marked }
  for (let index = 0; index < events.length; index += 1) {
    const evt = events[index]
    if (!evt) continue
    if (isRepeatingBurstEvent(evt)) {
      const tick = lastRepeatTickBefore(evt, sec)
      if (tick > refs.scheduledRepeatTicks[index]) refs.scheduledRepeatTicks[index] = tick
      if (tick > refs.consumedRepeatTicks[index]) refs.consumedRepeatTicks[index] = tick
      continue
    }
    if (!(evt.sec < sec)) continue
    if (!refs.fired[index]) marked += 1
    refs.fired[index] = 1
    if (evt.formation === QA_TRACK_LANE_FORMATION && refs.trackLaneCueFired) refs.trackLaneCueFired[index] = 1
  }
  const seededTick = sec === Infinity ? Infinity : (overtimeTickAt(sec - EPS) ?? -1)
  return {
    overtimeTick: Math.max(overtimeTick, seededTick),
    dogeSpawned: dogeSpawned || sec >= dogeSec,
    marked,
  }
}

// 늦게 시작한 판의 스7 노란 버스: 지금 시각 이후(같은 시각 포함) 첫 도로 회차 번호. 0초에서는 0(평소와 같다).
export function firstRoadPassAtOrAfter(cfg, nowMs) {
  if (!cfg || !(nowMs > 0)) return 0
  return Math.max(0, Math.ceil((nowMs / 1000 - cfg.firstSec) / cfg.intervalSec))
}

// ── 소환 요청(lib/qaTestBridge.js requestQaSpawn) 해석 ─────────────────────────────────────────────
// 요청 하나를 handlers의 해당 경로 하나로 보낸다. 실제 몸 만들기(addEnemies·spawnBoss·enqueueScheduled)는 Enemies.jsx 몫이다.
export const QA_FORMATION_NAMES = Object.freeze(['runZombieCrew', 'stage2GuardChase', 'santaSleigh'])
export const QA_SPAWN_MAX_COUNT = 30

function cleanType(type) {
  return typeof type === 'string' && /^[A-Z][A-Z0-9]{1,4}$/.test(type) ? type : null
}

// 돌려준 값: 보낸 경로 이름(enemy·boss·formation·burstRow·doge·lineup) 또는 null(잘못된 요청은 버린다).
export function dispatchQaSpawn(req, handlers) {
  if (!req || !handlers) return null
  switch (req.kind) {
    case 'enemy': {
      const type = cleanType(req.type)
      if (!type) return null
      const count = Math.min(QA_SPAWN_MAX_COUNT, Math.max(1, Math.floor(Number(req.count) || 1)))
      const placement = req.placement === 'ring' ? 'ring' : 'near'
      const textbooks = Math.min(12, Math.max(0, Math.floor(Number(req.textbooks) || 0)))
      handlers.enemy({ type, count, placement, waveRole: typeof req.waveRole === 'string' ? req.waveRole : undefined, textbooks })
      return 'enemy'
    }
    case 'boss': {
      const type = cleanType(req.type)
      if (!type) return null
      handlers.boss({ type })
      return 'boss'
    }
    case 'formation':
      if (!QA_FORMATION_NAMES.includes(req.name)) return null
      handlers.formation({ name: req.name })
      return 'formation'
    case 'burstRow':
      if (!Number.isInteger(req.index) || req.index < 0) return null
      handlers.burstRow({ index: req.index })
      return 'burstRow'
    case 'doge':
      handlers.doge()
      return 'doge'
    case 'lineup':
      handlers.lineup()
      return 'lineup'
    default:
      return null
  }
}
