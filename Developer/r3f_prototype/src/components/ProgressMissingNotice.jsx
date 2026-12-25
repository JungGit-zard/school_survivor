// 로그인은 됐는데 계정 진행도가 아직 없을 때(불러오는 중·실패) 사는 화면에 띄우는 한 줄.
// 예전에는 「구매」가 눌리는 모양인데 아무 말 없이 거절됐다(2026-12-23). 사는 규칙은 그대로다 — store가 원래 거절하던 상태를 보여 주기만 한다.
import { isFirebaseProgressHydrated } from '../lib/firebaseProgress.js'
import { useT } from '../lib/i18n.js'
import { schoolButton } from '../lib/uiStyle.js'
import { useAuthStore } from '../store/useAuthStore.js'

// null = 살 수 있다(게스트도 null — 게스트에게는 로그인 안내가 따로 있다). 'loading' | 'error' = 아직 살 수 없다.
export function useProgressMissing() {
  const status = useAuthStore((s) => (s.user ? s.progressStatus : null))
  return (status === 'loading' || status === 'error') && !isFirebaseProgressHydrated() ? status : null
}

export default function ProgressMissingNotice({ status, style }) {
  const t = useT()
  if (!status) return null
  return (
    <div role="status" data-testid="progress-missing" style={style}>
      {t(status === 'loading' ? 'ranking.progressLoading' : 'ranking.progressFailed')}
      {status === 'error' && (
        <button type="button" style={retryButton} onClick={() => { void useAuthStore.getState().retryCloudProgress() }}>{t('common.retry')}</button>
      )}
    </div>
  )
}

const retryButton = { ...schoolButton('paper'), minHeight: 44, marginLeft: 10, padding: '6px 14px', fontSize: 14 }
