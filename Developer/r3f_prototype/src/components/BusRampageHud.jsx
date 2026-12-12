import { memo, useEffect, useRef, useState } from 'react'
import { useT } from '../lib/i18n.js'
import { useGameStore } from '../store/useGameStore.js'
import { uiPalette, uiType } from '../lib/uiStyle.js'

// Stage 8 뒤 마을버스 보너스 판(45초, 스토어가 넘기는 남은 초를 그대로 보인다) 전용 HUD(Terry 2026-12-12). 화면에 두 가지만 둔다:
//  1) 남은 시간 — 크게, 상단 가운데.  2) 친 좀비 수 — 시간 바로 아래, 칠 때마다 살짝 튄다.
// HP 바·무기 칸·XP 바·주인공 둘레 링/표식은 없다(버스는 다치지 않는다, 주인공 표식 금지 규칙).
// - 상단에만 그린다: 조이스틱(화면 아래 어디든 터치한 곳)과 겹치지 않는다. pointer-events none이라 터치를 막지 않는다.
//   left/right 8px로 폭을 잡고 가운데 정렬한다(50% + translate는 가로 폰 ~202px 틀에서 쓸 폭을 반으로 줄인다).
// - 튀는 효과: CSS transform만. 직전 튐에서 BUS_RAMPAGE_BUMP_GAP_MS 안의 처치는 다시 튀기지 않는다(연속 처치에 숫자가 떨지 않게).
//   움직임 줄이기(OS prefers-reduced-motion · 설정 data-reduced-effects)에서는 튀지 않는다.
// - 값: remainingSec이 유한한 수가 아니면(아직 안 옴) 아무것도 그리지 않는다. 음수 → 0, 소수 → 올림 초.
//   kills는 내림 정수(0 미만·NaN → 0). 장면은 정수 초를 바뀔 때만 넘긴다 — memo로 같은 값 재렌더를 거른다.
export const BUS_RAMPAGE_URGENT_SEC = 10
export const BUS_RAMPAGE_BUMP_GAP_MS = 200

const defaultClock = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now())
let clock = defaultClock
// 테스트 전용: 튐 간격 시계를 바꾼다(null = 기본).
export function _setBusRampageHudClockForTests(fn = null) {
  clock = typeof fn === 'function' ? fn : defaultClock
}

// 유한한 수가 아니면 null(= 그리지 않음).
export function formatBusRampageSeconds(remainingSec) {
  if (remainingSec === null || remainingSec === undefined || remainingSec === '') return null
  const value = Number(remainingSec)
  if (!Number.isFinite(value)) return null
  return value > 0 ? Math.ceil(value) : 0
}

export function normalizeBusRampageKills(kills) {
  const value = Number(kills)
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

// props를 주지 않으면 스토어 busRampage에서 숫자 두 개만 직접 구독한다 — 처치마다 HUD 전체(3000줄)가 다시 그려지지 않게.
// props를 주면(테스트·미리보기) 그 값이 이긴다.
function BusRampageHud({ remainingSec, kills }) {
  const t = useT()
  const storeSec = useGameStore((s) => s.busRampage?.remainingSec)
  const storeKills = useGameStore((s) => s.busRampage?.kills)
  const sec = formatBusRampageSeconds(remainingSec !== undefined ? remainingSec : storeSec)
  const count = normalizeBusRampageKills(kills !== undefined ? kills : storeKills)
  const [bump, setBump] = useState(0)
  const lastRef = useRef({ count, at: -Infinity })
  useEffect(() => {
    const last = lastRef.current
    if (count > last.count) {
      const now = clock()
      if (now - last.at >= BUS_RAMPAGE_BUMP_GAP_MS) {
        last.at = now
        setBump((value) => value + 1)
      }
    }
    last.count = count
  }, [count])

  if (sec === null) return null
  const urgent = sec <= BUS_RAMPAGE_URGENT_SEC

  return (
    <div data-testid="bus-rampage-hud" className="busr-root" style={styles.root}>
      <style>{CSS}</style>
      <div
        data-testid="bus-rampage-time"
        data-urgent={urgent ? 'true' : 'false'}
        role="timer"
        aria-live="off"
        aria-label={t('hud.busRampage.timeLabel')}
        className="busr-time"
        style={{ ...styles.time, ...(urgent ? styles.timeUrgent : null) }}
      >
        {t('hud.busRampage.seconds', { sec })}
      </div>
      <div data-testid="bus-rampage-kills" className="busr-kills" aria-live="off" style={styles.kills}>
        <span className="busr-kills-label" style={styles.killsLabel}>{t('hud.busRampage.killsLabel')}</span>
        <span
          key={bump}
          data-testid="bus-rampage-kills-count"
          data-bump={bump}
          className={bump > 0 ? 'busr-count busr-bump' : 'busr-count'}
          style={styles.killsCount}
        >
          {count}
        </span>
      </div>
    </div>
  )
}

export default memo(BusRampageHud)

const SAFE_TOP = 'max(10px, env(safe-area-inset-top, 0px))'

const CSS = `
.busr-bump { animation: busrBump 180ms ease-out; }
@keyframes busrBump { 0% { transform: scale(1.45); } 100% { transform: scale(1); } }
@media (prefers-reduced-motion: reduce) { .busr-bump { animation: none; } }
:root[data-reduced-effects="true"] .busr-bump { animation: none; }
/* 좁거나 낮은 게임 틀(가로 폰 ~202×360): 작은 시간 + 같은 줄 처치 알약. HUD 루트(container-type: size) 기준이라 레이아웃 측정이 없다. */
@container (max-width: 260px), (max-height: 420px) {
  .busr-root { flex-direction: row !important; flex-wrap: wrap; justify-content: center; align-items: center !important; gap: 6px !important; }
  .busr-time { font-size: 26px !important; }
  .busr-kills { padding: 2px 8px !important; gap: 4px !important; }
  .busr-kills-label { font-size: 12px !important; }
  .busr-count { font-size: 17px !important; }
}
`

// 3D 마을 위에서 읽히도록 밝은 글자 + 진한 외곽 그림자(배경 판 없이). 대비는 글자 그림자가 맡는다.
const OUTLINE = `0 2px 0 ${uiPalette.ink}, 0 -1px 0 ${uiPalette.ink}, 1px 0 0 ${uiPalette.ink}, -1px 0 0 ${uiPalette.ink}, 0 0 8px rgba(0,0,0,0.55)`

const styles = {
  root: {
    position: 'absolute',
    top: `calc(${SAFE_TOP} + 4px)`,
    left: 8,
    right: 8,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 2,
    pointerEvents: 'none',
    userSelect: 'none',
    fontFamily: uiType.family,
    zIndex: 30,
  },
  time: {
    color: uiPalette.paperLight,
    fontSize: 44,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
    fontVariantNumeric: 'tabular-nums',
    textShadow: OUTLINE,
    whiteSpace: 'nowrap',
  },
  // 10초 이하: 색으로 재촉(움직임 없음 — 줄이기 설정과 무관하게 안전).
  timeUrgent: { color: '#ffb3b3' },
  kills: {
    display: 'flex',
    alignItems: 'baseline',
    gap: 6,
    padding: '3px 10px',
    borderRadius: 12,
    background: 'rgba(12, 14, 20, 0.78)',
    border: '1px solid rgba(255, 230, 150, 0.5)',
    color: '#f4f1e6',
    whiteSpace: 'nowrap',
    maxWidth: '100%',
    boxSizing: 'border-box',
  },
  killsLabel: { fontSize: 14, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 },
  killsCount: {
    display: 'inline-block', // transform이 먹으려면 inline-block.
    fontSize: 22,
    fontWeight: uiType.weightHeavy,
    color: uiPalette.reward,
    fontVariantNumeric: 'tabular-nums',
    transformOrigin: 'center',
  },
}
