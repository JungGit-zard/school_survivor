// 이 화면은 번역 모듈(i18n)을 받지 못했을 때도 떠야 해서 문구를 여기 직접 둔다. 언어는 브라우저 언어로만 고른다.
const FAILURE_TEXT = {
  ko: { title: '게임을 시작하지 못했습니다', message: '일시적인 로드 오류입니다. 새로고침 후 다시 시도해 주세요.', reload: '새로고침' },
  en: { title: 'The game didn’t start', message: 'Something went wrong while loading. Reload the page to try again.', reload: 'Reload' },
  ja: { title: 'ゲームを開始できませんでした', message: '読み込み中にエラーが発生しました。再読み込みしてもう一度お試しください。', reload: '再読み込み' },
}

function getRoot(documentRef) {
  const existing = documentRef.getElementById('root')
  if (existing) return existing
  if (!documentRef.body) return null
  const root = documentRef.createElement('div')
  root.id = 'root'
  documentRef.body.append(root)
  return root
}

export function renderBootstrapFailure({ documentRef = document, root = getRoot(documentRef), reload = () => window.location.reload() } = {}) {
  if (!root) return false

  const text = FAILURE_TEXT[String(globalThis.navigator?.language ?? '').slice(0, 2).toLowerCase()] ?? FAILURE_TEXT.en
  const screen = documentRef.createElement('main')
  screen.setAttribute('role', 'alert')
  screen.setAttribute('aria-live', 'assertive')
  screen.dataset.testid = 'root-bootstrap-failure'
  Object.assign(screen.style, {
    minHeight: '100vh', display: 'grid', placeContent: 'center', gap: '16px', padding: '24px',
    background: '#0a0a0f', color: '#f8fafc', fontFamily: 'system-ui, sans-serif', textAlign: 'center',
  })

  const title = documentRef.createElement('h1')
  title.textContent = text.title
  const message = documentRef.createElement('p')
  message.textContent = text.message
  const button = documentRef.createElement('button')
  button.type = 'button'
  button.textContent = text.reload
  button.addEventListener('click', reload)
  Object.assign(button.style, {
    justifySelf: 'center', minHeight: '44px', padding: '10px 22px', border: '2px solid #f8fafc',
    borderRadius: '10px', background: '#2b145b', color: '#f8fafc', fontWeight: '800', cursor: 'pointer',
  })

  screen.append(title, message, button)
  root.replaceChildren(screen)
  return true
}

export async function bootstrapApplication({
  documentRef = document,
  root = getRoot(documentRef),
  reload = () => window.location.reload(),
  replaceLocation = (href) => window.location.replace(href),
  loadReact = () => import('react'),
  loadReactDom = () => import('react-dom/client'),
  loadErrorBoundary = () => import('../components/ErrorBoundary.jsx'),
  loadStudioGuard = () => import('./studioLocalStorageGuard.js'),
  loadApp = () => import('../App.jsx'),
  loadFirebaseAuth = () => import('./firebaseAuth.js'),
  // Optional perf guard; a failed load must never block the game from starting.
  loadThreeGuard = () => import('./threeElementsKindGuard.js'),
} = {}) {
  try {
    const [
      { installStudioLocalStorageGuard },
      { createElement },
      { createRoot },
      { default: ErrorBoundary },
      { default: App },
      { getLocalFirebaseAuthRedirect },
      threeGuard,
    ] = await Promise.all([
      loadStudioGuard(), loadReact(), loadReactDom(), loadErrorBoundary(), loadApp(), loadFirebaseAuth(),
      Promise.resolve().then(loadThreeGuard).catch(() => null),
    ])
    installStudioLocalStorageGuard()
    threeGuard?.installThreeElementsKindGuard?.()
    const authSafeHref = getLocalFirebaseAuthRedirect()
    if (authSafeHref) {
      replaceLocation(authSafeHref)
      return { status: 'redirected' }
    }
    createRoot(root).render(createElement(ErrorBoundary, null, createElement(App)))
    return { status: 'mounted-app' }
  } catch (error) {
    renderBootstrapFailure({ documentRef, root, reload })
    return { status: 'failed', error }
  }
}
