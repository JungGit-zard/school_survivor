// 계정 카드 6가지 상태(P4, mt-account-card). 실제 로그인 상태와 상관없이 그림만 그린다 — 로그인·로그아웃 버튼은
// 아무것도 하지 않는다(인증 호출 없음).
import { GoogleAccountPanelView } from '../../../GoogleAccountPanel.jsx'
import { viewStyles as s } from './viewStyles.js'

const noop = () => {}

export const ACCOUNT_CARD_STATES = Object.freeze({
  signedOut: { ko: '로그인 전', props: { status: 'signedOut' } },
  checking: { ko: '확인 중', props: { status: 'checking' } },
  signingIn: { ko: '로그인 중', props: { status: 'signedOut', signingIn: true } },
  signedIn: {
    ko: '로그인됨',
    props: { status: 'signedIn', user: { uid: 'test', displayName: '테스트 사용자', email: 'test@example.com', photoURL: null } },
  },
  error: { ko: '오류', props: { status: 'error', error: '테스트용 오류 문구입니다.' } },
  unconfigured: { ko: '설정 없음', props: { status: 'unconfigured' } },
})

export default function AccountCardView({ state = 'signedOut' }) {
  const entry = ACCOUNT_CARD_STATES[state] ?? ACCOUNT_CARD_STATES.signedOut
  return (
    <main style={s.page} data-testid="test-account-card-view">
      <h1 style={s.title}>계정 카드 — {entry.ko}</h1>
      <p style={s.note}>그림만 봅니다. 버튼을 눌러도 로그인·로그아웃하지 않습니다.</p>
      <div style={s.cardStage}>
        <GoogleAccountPanelView error={null} user={null} signingIn={false} {...entry.props} onSignIn={noop} onSignOut={noop} />
      </div>
    </main>
  )
}
