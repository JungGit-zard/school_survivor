// 판 위 장면 층(「플레이 순서」 섹션, 2026-12-12). 실제 게임에서는 HUD가 띄우는 스테이지 사이 장면 중, 샌드박스 판에서는
// HUD가 띄울 수 없는 것을 테스트 페이지가 같은 컴포넌트로 대신 띄운다:
// - 'bike-beach' : 스5 탈출 → 니쿠오 해변 장면 → 바이크 해변 레이서 → 스5 결과창. HUD 경로는 BIKE_BEACH_LEG_RELEASED(꺼짐)·
//                  DEV 덮어쓰기와 랭킹 보류(deferredStageResult — 샌드박스는 만들지 않는다)가 있어야 뜬다.
// - 'bus-offer'  : 스8 탈출 → 버스 기사 제안 장면 → 탑니다 = 버스 판 / 타지 않습니다 = 스8 결과창. HUD 경로는 랭킹 보류가 있어야 뜬다.
// 판을 시작할 때 걸어 두면(arm) 그 판이 'cleared'가 되는 순간 RunOverlayHost가 장면을 띄운다(자동 탈출이든 직접 들어가든).
// 안전: 샌드박스 판에서만 걸린다. 판이 바뀌면(gameKey) 걸린 장면은 버려진다. 아무 데도 쓰지 않는다 — 장면 결과는 버린다.
import { useGameStore } from '../../store/useGameStore.js'

export const RUN_OVERLAY_LOADERS = Object.freeze({
  'bike-beach': () => import('./views/flow/BikeBeachCutView.jsx'),
  'bus-offer': () => import('./views/flow/BusOfferView.jsx'),
})
export const RUN_OVERLAY_KEYS = Object.freeze(Object.keys(RUN_OVERLAY_LOADERS))

let armed = null
const listeners = new Set()
const emit = () => { for (const fn of [...listeners]) fn() }

// 지금 샌드박스 판에 장면을 건다. 샌드박스가 아니거나 모르는 장면이면 false.
export function armRunOverlay(key) {
  const s = useGameStore.getState()
  if (s.qaSandboxRun !== true || !Object.hasOwn(RUN_OVERLAY_LOADERS, key)) return false
  armed = Object.freeze({ key, gameKey: s.gameKey })
  // 탈출 순간 빈 틈이 없게 미리 읽어 둔다(실패해도 장면을 띄울 때 다시 읽는다).
  RUN_OVERLAY_LOADERS[key]().catch(() => {})
  emit()
  return true
}

export function clearRunOverlay() {
  if (!armed) return false
  armed = null
  emit()
  return true
}

export function getRunOverlay() {
  return armed
}

export function subscribeRunOverlay(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// 장면을 지금 띄울 때인가: 걸어 둔 그 판(같은 gameKey, 샌드박스)이 끝났고(cleared) 버스 판이 아직 없다.
export function shouldShowRunOverlay(state, entry = armed) {
  return entry != null && state.qaSandboxRun === true && state.gameKey === entry.gameKey
    && state.phase === 'cleared' && state.busRampage == null
}
