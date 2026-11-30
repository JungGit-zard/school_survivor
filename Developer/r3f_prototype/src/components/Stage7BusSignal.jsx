import { useEffect, useState } from 'react'
import { getRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { EXPANSION_STAGES } from '../lib/expansionContent.js'
import { VILLAGE_BUS_KIND, VILLAGE_BUS_PHASE, getRoadPassLaneId, getRoadPassStartMs, isVillageBusStage, villageBusLive } from '../lib/villageBus.js'
import { useT } from '../lib/i18n.js'
import { uiBorders, uiPalette, uiShadows, uiType } from '../lib/uiStyle.js'

// Stage 7 「학교 앞 마을」 스쿨존 신호등 HUD + "학원 버스 온다!" 배너(기획 §4 버스·§10 UI, 2026-12-01 Terry "다 만들어").
// - 정본 시계: VillageBus.jsx가 매 프레임 발행하는 villageBusLive(lib/villageBus.js). 이 컴포넌트는 읽기만 한다.
//   발행 전(첫 프레임) 또는 다른 판의 값이면 busHazard 설정의 첫 버스 시각으로 대신한다.
// - 신호: 초록 = 안전, 노랑 = 버스가 STAGE7_BUS_YELLOW_LEAD_MS 안에 들어온다(예고 2.0초 포함), 빨강 = 지나가는 중.
//   불 색만으로 구분하지 않도록 문구(버스 n초 / 곧 온다 n초 / 통과 중!)와 도로 칩(▲ 위 도로 A / ▼ 아래 도로 B / ↕ 세로)을 함께 둔다.
//   도로 A는 z −11(화면 위쪽), 도로 B는 z +5(탈출구 쪽 아래), 보스 B11 호출 버스는 로사리 x의 세로 길.
// - 배너: 버스 예고(phase warning, 도로 2.0초·보스 1.5초) 동안 신호 줄 자리를 배너가 대신한다(스6 순서표 배너 방식).
//   배너 안에도 신호등이 있어 노란불이 계속 보인다(배너는 문구 + 도로 두 줄). 마일스톤 토스트(top 58)가 떠 있으면
//   신호 줄·배너를 통째로 숨긴다(스6 순서표와 같다 — 줄이 토스트를 가린다). 토스트가 끝나면 바로 돌아오고, 예고가 아직 남았으면
//   남은 예고 동안 배너로 돌아온다(배너는 예고 상태에서 바로 읽으므로 따로 줄 세우지 않는다). 경적 소리는 VillageBus.jsx 몫이라 그대로 난다.
// - 자리: 스6 운동회 순서표와 같은 상단 가운데(안전 영역 + 30px), 폭 100% − 136px. 조이스틱(아래)·좌상단 가방·점수와 안 겹친다.
//   pointer-events none(터치를 막지 않음). 외곽선 효과 없음, 실제 브랜드 표시 없음.
// - phase !== 'playing'이거나 hidden이면 아무것도 그리지 않는다. 스테이지 7(busHazard가 있는 스테이지)만.
export const STAGE7_BUS_POLL_MS = 100
export const STAGE7_BUS_YELLOW_LEAD_MS = 5000

export const STAGE7_BUS_LIGHT = Object.freeze({ GREEN: 'green', YELLOW: 'yellow', RED: 'red' })

// 순수 판정(테스트용). live = villageBusLive 모양, cfg = busHazard.
export function getStage7BusSignal({ live, cfg, gameKey, nowMs }) {
  if (!cfg || !Number.isFinite(nowMs)) return null
  const fresh = live && live.gameKey === gameKey
  const phase = fresh ? live.phase : VILLAGE_BUS_PHASE.IDLE
  if (phase === VILLAGE_BUS_PHASE.DRIVING) {
    return { light: STAGE7_BUS_LIGHT.RED, laneId: live.laneId, kind: live.kind, secondsToBus: 0, banner: false }
  }
  if (phase === VILLAGE_BUS_PHASE.WARNING) {
    return { light: STAGE7_BUS_LIGHT.YELLOW, laneId: live.laneId, kind: live.kind, secondsToBus: Math.max(0, (live.driveStartMs - nowMs) / 1000), banner: true }
  }
  const nextStartMs = fresh ? live.nextRoadStartMs : getRoadPassStartMs(cfg, 0)
  const laneId = fresh ? live.nextLaneId : getRoadPassLaneId(cfg, 0)
  const untilMs = Math.max(0, nextStartMs - nowMs)
  return {
    light: untilMs <= STAGE7_BUS_YELLOW_LEAD_MS ? STAGE7_BUS_LIGHT.YELLOW : STAGE7_BUS_LIGHT.GREEN,
    laneId,
    kind: VILLAGE_BUS_KIND.ROAD,
    secondsToBus: untilMs / 1000,
    banner: false,
  }
}

function laneKey(signal) {
  if (signal.kind === VILLAGE_BUS_KIND.BOSS || signal.laneId === 'boss') return 'boss'
  return signal.laneId === 'B' ? 'B' : 'A'
}

function statusText(t, signal) {
  const sec = Math.max(1, Math.ceil(signal.secondsToBus))
  if (signal.light === STAGE7_BUS_LIGHT.RED) return t('hud.stage7.bus.passing')
  if (signal.light === STAGE7_BUS_LIGHT.YELLOW) return t('hud.stage7.bus.soon', { sec })
  return t('hud.stage7.bus.nextIn', { sec })
}

function TrafficLight({ light }) {
  return (
    <span data-testid="stage7-bus-light" data-light={light} aria-hidden="true" style={styles.housing}>
      <span style={{ ...styles.lamp, ...(light === STAGE7_BUS_LIGHT.RED ? styles.lampRed : null) }} />
      <span style={{ ...styles.lamp, ...(light === STAGE7_BUS_LIGHT.YELLOW ? styles.lampYellow : null) }} />
      <span style={{ ...styles.lamp, ...(light === STAGE7_BUS_LIGHT.GREEN ? styles.lampGreen : null) }} />
    </span>
  )
}

export default function Stage7BusSignal({ stageId, phase, gameKey, hidden = false, deferBanner = false }) {
  const t = useT()
  const [, setTick] = useState(0)
  const enabled = isVillageBusStage(stageId)
  const active = enabled && phase === 'playing' && !hidden
  useEffect(() => {
    if (!active) return undefined
    const timer = window.setInterval(() => setTick((value) => (value + 1) % 1000000), STAGE7_BUS_POLL_MS)
    return () => window.clearInterval(timer)
  }, [active])

  if (!active || deferBanner) return null
  const cfg = EXPANSION_STAGES[stageId]?.busHazard
  const signal = getStage7BusSignal({ live: villageBusLive, cfg, gameKey, nowMs: getRuntimeElapsedMs() })
  if (!signal) return null
  const lane = laneKey(signal)
  const laneLabel = t(`hud.stage7.bus.lane.${lane}`)

  if (signal.banner) {
    return (
      <>
        <style>{CSS}</style>
        <div data-testid="stage7-bus-banner" data-lane={lane} className="s7bus-banner" role="alert" aria-live="assertive" style={styles.banner}>
          <TrafficLight light={signal.light} />
          <span style={styles.bannerCol}>
            <span style={styles.bannerText}>{t(lane === 'boss' ? 'hud.stage7.bus.bannerBoss' : 'hud.stage7.bus.banner')}</span>
            <span data-testid="stage7-bus-lane" style={styles.bannerLane}>{laneLabel}</span>
          </span>
        </div>
      </>
    )
  }

  return (
    <div data-testid="stage7-bus-signal" data-light={signal.light} data-lane={lane}
      aria-live="off" title={t('hud.stage7.bus.label')} style={{ ...styles.strip, ...(signal.light === STAGE7_BUS_LIGHT.RED ? styles.stripRed : null) }}>
      <TrafficLight light={signal.light} />
      <span data-testid="stage7-bus-status" style={{ ...styles.status, color: STATUS_COLOR[signal.light] }}>{statusText(t, signal)}</span>
      <span data-testid="stage7-bus-lane" style={styles.lane}>{laneLabel}</span>
    </div>
  )
}

const SAFE_TOP = 'max(14px, env(safe-area-inset-top, 0px))'

const STATUS_COLOR = { green: '#9ff0b8', yellow: '#ffe27a', red: '#ffb3b3' }

const CSS = `
.s7bus-banner { animation: s7busPop 0.22s ease-out both; }
@keyframes s7busPop { 0% { transform: translate(-50%, -6px) scale(0.94); opacity: 0; } 100% { transform: translate(-50%, 0) scale(1); opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .s7bus-banner { animation: none; } }
`

const lampBase = { width: 10, height: 10, borderRadius: '50%', background: 'rgba(255, 255, 255, 0.14)', flex: '0 0 auto' }

const styles = {
  strip: {
    position: 'absolute',
    top: `calc(${SAFE_TOP} + 30px)`,
    left: '50%',
    transform: 'translateX(-50%)',
    boxSizing: 'border-box',
    maxWidth: 'calc(100% - 136px)',
    height: 24,
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '0 9px 0 5px',
    border: '1px solid rgba(255, 230, 150, 0.5)',
    borderRadius: 12,
    background: 'rgba(12, 14, 20, 0.88)',
    color: '#f4f1e6',
    fontFamily: uiType.family,
    fontSize: 13,
    lineHeight: 1,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    pointerEvents: 'none',
  },
  stripRed: { border: '1px solid rgba(255, 110, 110, 0.75)', background: 'rgba(48, 8, 10, 0.9)' },
  // 가로형 신호등(빨강·노랑·초록). 켜진 불만 밝고, 나머지는 어둡다.
  housing: {
    display: 'inline-flex', alignItems: 'center', gap: 3, flex: '0 0 auto',
    padding: '2px 4px', borderRadius: 8, background: '#1b1d22', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.12)',
  },
  lamp: lampBase,
  lampRed: { background: '#ff4a4a', boxShadow: '0 0 6px rgba(255, 74, 74, 0.9)' },
  lampYellow: { background: '#ffd23a', boxShadow: '0 0 6px rgba(255, 210, 58, 0.9)' },
  lampGreen: { background: '#3ee07a', boxShadow: '0 0 6px rgba(62, 224, 122, 0.85)' },
  // 좁은 화면(360px)에서는 도로 칩이 먼저 말줄임으로 줄고, 상태·남은 초는 항상 보인다.
  status: { flex: '0 0 auto', fontWeight: uiType.weightHeavy, fontVariantNumeric: 'tabular-nums' },
  lane: { flex: '0 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 700, color: '#e9eef5' },
  // 스6 순서표 배너(마일스톤 토스트 모양)와 같은 종이 + 굵은 테두리. 버스 예고 동안 신호 줄 자리를 대신한다.
  banner: {
    position: 'absolute',
    top: `calc(${SAFE_TOP} + 26px)`,
    left: '50%',
    transform: 'translateX(-50%)',
    boxSizing: 'border-box',
    maxWidth: 'calc(100% - 136px)',
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '5px 10px 5px 6px',
    border: uiBorders.strong,
    borderRadius: 8,
    background: '#ffd84a',
    color: uiPalette.ink,
    boxShadow: uiShadows.pressSmall,
    fontFamily: uiType.family,
    fontSize: 14,
    fontWeight: uiType.weightHeavy,
    lineHeight: 1.15,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    pointerEvents: 'none',
  },
  // 두 줄: 위 = 경고 문구, 아래 = 어느 도로. 360px 폰에서도 도로 이름이 잘리지 않게(한 줄이면 224px을 넘는다 — 측정 12-01).
  bannerCol: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1, minWidth: 0 },
  bannerText: { maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' },
  bannerLane: { maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 12, fontWeight: uiType.weightStrong },
}
