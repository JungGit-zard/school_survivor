// 판 위 장면 층을 그린다(runOverlay.js). TestPage의 판 화면 안, 게임 HUD 위·테스트 패널(2000) 아래에 놓인다.
// 장면이 끝나면(onClose) 층을 걷는다 — 아래에 그 스테이지의 결과창(또는 버스 판)이 그대로 있다.
import { Suspense, lazy, useSyncExternalStore } from 'react'
import ErrorBoundary from '../ErrorBoundary.jsx'
import { useGameStore } from '../../store/useGameStore.js'
import { RUN_OVERLAY_LOADERS, clearRunOverlay, getRunOverlay, shouldShowRunOverlay, subscribeRunOverlay } from './runOverlay.js'

const lazyViews = new Map()
function viewFor(key) {
  if (!lazyViews.has(key)) lazyViews.set(key, lazy(RUN_OVERLAY_LOADERS[key]))
  return lazyViews.get(key)
}

const close = () => { clearRunOverlay() }

export default function RunOverlayHost() {
  const armed = useSyncExternalStore(subscribeRunOverlay, getRunOverlay, getRunOverlay)
  const show = useGameStore((s) => shouldShowRunOverlay(s, armed))
  if (!show) return null
  const View = viewFor(armed.key)
  return (
    <div data-testid="qa-run-overlay" data-overlay={armed.key} style={hostStyle}>
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <View key={`${armed.key}-${armed.gameKey}`} onClose={close} />
        </Suspense>
      </ErrorBoundary>
    </div>
  )
}

const hostStyle = { position: 'absolute', inset: 0, zIndex: 1500 }
