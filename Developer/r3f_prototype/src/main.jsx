function renderEmergencyBootstrapFailure() {
  const root = document.getElementById('root')
  if (!root) return

  const screen = document.createElement('main')
  screen.setAttribute('role', 'alert')
  screen.setAttribute('aria-live', 'assertive')
  // 다른 모듈을 하나도 못 받은 상태라 문구를 여기 직접 둔다(브라우저 언어, 그 밖의 언어는 영어).
  screen.textContent = {
    ko: '게임을 시작하지 못했습니다. 새로고침 후 다시 시도해 주세요.',
    ja: 'ゲームを開始できませんでした。再読み込みしてもう一度お試しください。',
  }[String(navigator.language ?? '').slice(0, 2).toLowerCase()] ?? 'The game didn’t start. Reload the page to try again.'
  Object.assign(screen.style, {
    minHeight: '100vh', display: 'grid', placeContent: 'center', padding: '24px',
    background: '#0a0a0f', color: '#f8fafc', fontFamily: 'system-ui, sans-serif', textAlign: 'center',
  })
  root.replaceChildren(screen)
}

void import('./lib/rootBootstrap.js')
  .then(({ bootstrapApplication }) => bootstrapApplication())
  .catch(renderEmergencyBootstrapFailure)

// GA4: start after first paint/idle so it never competes with game boot. No-op off production.
function startAnalyticsWhenIdle() {
  void import('./lib/analytics.js').then(({ initAnalytics }) => initAnalytics()).catch(() => {})
}
if (typeof window !== 'undefined') {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(startAnalyticsWhenIdle, { timeout: 5000 })
  else setTimeout(startAnalyticsWhenIdle, 3000)
}
