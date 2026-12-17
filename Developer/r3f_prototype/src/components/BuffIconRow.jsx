import React, { useEffect, useState } from 'react'
import './StageShop.css'
import { selectActivePlayerBuffs, useGameStore } from '../store/useGameStore.js'
import { useT } from '../lib/i18n.js'
import { BUFF_BLINK_MS, BUFF_ROW_MAX, buffStatName, getShopItemIcon, shopItemName } from '../lib/stageShopUi.js'
import { getStageShopItem } from '../lib/stageShops.js'

// 버프 아이콘 줄(스8, 기획 §5-4 HUD·§10). 능력치마다 가장 센 버프 하나, 최대 4개, 아이콘마다 남은 초 + 남은 비율 고리.
// 남은 시간 5초 아래면 깜빡인다.
// - 자리: 왼쪽 위 점수 아래 세로 줄. HP 바(아래 가운데)·점수·시간(위 가운데)·세일 배너(위 가운데, 좌우 68px 비움)·
//   웨이브 첫 등장 자막(오른쪽 위)·포털 안내(아래 가운데)·일시정지·가게 열기 버튼(오른쪽 아래)과 겹치지 않는다.
// - 소리 없음: 버프 끝 '띡-띡'은 스토어(tickPlayerBuffs)가 낸다(lib/stageShopSfx.js).
// - 250ms마다 getState()로 읽고, 보이는 초가 바뀔 때만 다시 그린다(1초에 한 번 이하). 게임이 멈추면 게임 시계도 멈춰 그대로다.
export const BUFF_ROW_POLL_MS = 250

function readRow(state) {
  const list = selectActivePlayerBuffs(state)
  if (!list.length) return []
  return list.slice(0, BUFF_ROW_MAX).map((buff) => ({
    stat: buff.stat,
    itemId: buff.itemId,
    remainingSec: buff.remainingSec,
    // 고리는 초 단위로만 움직인다(보이는 숫자와 같은 박자).
    ratio: buff.durationMs > 0 ? Math.min(1, Math.max(0, (buff.remainingSec * 1000) / buff.durationMs)) : 0,
    blink: buff.remainingMs <= BUFF_BLINK_MS,
  }))
}

function rowKey(row) {
  return row.map((b) => `${b.stat}:${b.itemId}:${b.remainingSec}:${b.blink ? 1 : 0}`).join('|')
}

export default function BuffIconRow({ phase, gameKey, hidden = false }) {
  const t = useT()
  const [row, setRow] = useState([])
  const active = !hidden && (phase === 'playing' || phase === 'paused' || phase === 'levelup')

  useEffect(() => {
    if (!active) { setRow([]); return undefined }
    let lastKey = null
    const update = () => {
      const next = readRow(useGameStore.getState())
      const key = rowKey(next)
      if (key === lastKey) return
      lastKey = key
      setRow(next)
    }
    update()
    const timer = window.setInterval(update, BUFF_ROW_POLL_MS)
    return () => window.clearInterval(timer)
  }, [active, gameKey])

  if (!active || row.length === 0) return null
  return (
    <ul data-testid="stage-shop-buff-row" aria-label={t('shop.buff.rowAria')} style={styles.row}>
      {row.map((buff) => {
        const icon = getShopItemIcon(buff.itemId)
        const name = buffStatName(buff.stat)
        const deg = Math.round(buff.ratio * 360)
        return (
          <li
            key={buff.stat}
            data-testid={`stage-shop-buff-${buff.stat}`}
            data-blink={buff.blink ? 'true' : 'false'}
            className={buff.blink ? 'stage-shop-buff-blink' : undefined}
            aria-label={t('shop.buff.aria', { name, item: shopItemName(buff.itemId, getStageShopItem(buff.itemId)?.nameKo), sec: buff.remainingSec })}
            style={{ ...styles.ring, background: `conic-gradient(${buff.blink ? '#ff6b6b' : '#7bf0b0'} ${deg}deg, rgba(10, 8, 14, 0.55) ${deg}deg)` }}
          >
            <span aria-hidden="true" style={{ ...styles.face, background: icon.bg }}>{icon.glyph}</span>
            <span aria-hidden="true" data-testid={`stage-shop-buff-sec-${buff.stat}`} style={styles.sec}>{buff.remainingSec}</span>
          </li>
        )
      })}
    </ul>
  )
}

const styles = {
  row: {
    position: 'absolute',
    // 상단 안내 칸의 두 줄(보스 체력 + 안내) 아래.
    top: 'calc(max(14px, env(safe-area-inset-top, 0px)) + 132px)',
    left: 'max(14px, env(safe-area-inset-left, 0px))',
    zIndex: 12,
    margin: 0,
    padding: 0,
    listStyle: 'none',
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    pointerEvents: 'none',
    userSelect: 'none',
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  // 바깥 고리 = 남은 비율(초록, 5초 아래 빨강). 안쪽 = 품목 아이콘.
  ring: {
    position: 'relative',
    width: 38,
    height: 38,
    borderRadius: '50%',
    display: 'grid',
    placeItems: 'center',
    boxShadow: '0 2px 4px rgba(0,0,0,0.45)',
  },
  face: {
    width: 30,
    height: 30,
    borderRadius: '50%',
    display: 'grid',
    placeItems: 'center',
    fontSize: 16,
    lineHeight: 1,
    border: '1.5px solid rgba(5,2,9,0.7)',
  },
  // 남은 초: 아이콘 오른쪽 아래 배지(화면 가장자리 쪽이 아니라 안쪽으로 내밀어 잘리지 않게).
  sec: {
    position: 'absolute',
    right: -10,
    bottom: -4,
    minWidth: 22,
    padding: '1px 4px',
    borderRadius: 999,
    background: 'rgba(10, 8, 14, 0.9)',
    border: '1px solid rgba(255, 255, 255, 0.35)',
    color: '#fff8e8',
    fontSize: 11,
    fontWeight: 900,
    lineHeight: 1.2,
    textAlign: 'center',
    fontVariantNumeric: 'tabular-nums',
  },
}
