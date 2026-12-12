// @vitest-environment jsdom
// 테스트 페이지 P4 보기 화면: 그림은 진짜 컴포넌트 그대로, 계정·동의에 닿는 버튼은 막혀 있다.
// - 방 로그인 팝업: 로그인 버튼을 눌러도 signInWithGoogle을 부르지 않는다. 뒤로가기 기록도 쌓지 않는다.
// - 약관 동의 창: 모두 체크하고 확인을 눌러도 동의 기록 함수를 부르지 않는다. 취소는 목록으로(onClose).
// - 계정 카드: 6상태가 그려지고 로그인·로그아웃 버튼은 아무 데도 닿지 않는다.
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ consent: vi.fn(async () => true) }))
vi.mock('../../../../lib/consent.js', () => ({ recordConsent: mocks.consent }))

import { useAuthStore } from '../../../../store/useAuthStore.js'
import { TERMS_TITLE, PRIVACY_TITLE } from '../../../../lib/legalDocuments.js'
import RoomSignInView from './RoomSignInView.jsx'
import ConsentView from './ConsentView.jsx'
import AccountCardView, { ACCOUNT_CARD_STATES } from './AccountCardView.jsx'
import LegalView from './LegalView.jsx'
import InspectionView from './InspectionView.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let host
let root
function render(element) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(element))
  return host
}
const click = (el) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
const buttonByText = (container, text) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === text)

let originalAuth
beforeEach(() => {
  originalAuth = useAuthStore.getState()
  mocks.consent.mockClear()
})
afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  useAuthStore.setState(originalAuth, true)
})

describe('P4 read-only meta views', () => {
  it('room sign-in popup: the sign-in button is blocked and no history entry is pushed', () => {
    const signIn = vi.fn(async () => null)
    useAuthStore.setState({ signInWithGoogle: signIn, signingIn: false, status: 'signedIn' })
    const pushState = vi.spyOn(window.history, 'pushState')
    const onClose = vi.fn()
    const c = render(<RoomSignInView onClose={onClose} />)
    click(c.querySelector('[data-testid="rosari-room-signin-button"]'))
    expect(signIn).not.toHaveBeenCalled()
    expect(c.textContent).toContain('로그인 버튼이 막혀')
    expect(pushState).not.toHaveBeenCalled()
    click(c.querySelector('[data-testid="rosari-room-signin-cancel"]'))
    expect(onClose).toHaveBeenCalled()
    pushState.mockRestore()
  })

  it('consent gate: confirm never records consent; cancel closes', () => {
    const onClose = vi.fn()
    const c = render(<ConsentView onClose={onClose} />)
    for (const box of c.querySelectorAll('input[type="checkbox"]')) if (!box.checked) click(box)
    const confirm = buttonByText(c, '확인하고 시작')
    expect(confirm.disabled).toBe(false)
    click(confirm)
    expect(mocks.consent).not.toHaveBeenCalled()
    expect(c.textContent).toContain('확인 버튼이 막혀')
    click(buttonByText(c, '취소'))
    expect(onClose).toHaveBeenCalled()
  })

  it('account card: all six states render and their buttons reach nothing', () => {
    const signIn = vi.fn()
    const signOut = vi.fn()
    useAuthStore.setState({ signInWithGoogle: signIn, signOutOfGoogle: signOut })
    expect(Object.keys(ACCOUNT_CARD_STATES)).toHaveLength(6)
    for (const state of Object.keys(ACCOUNT_CARD_STATES)) {
      const c = render(<AccountCardView state={state} />)
      expect(c.textContent, state).toContain(ACCOUNT_CARD_STATES[state].ko)
      for (const b of c.querySelectorAll('button')) if (!b.disabled) click(b)
      act(() => root.unmount())
      host.remove()
    }
    expect(signIn).not.toHaveBeenCalled()
    expect(signOut).not.toHaveBeenCalled()
    root = null
  })

  it('legal texts and the inspection preview render', () => {
    expect(render(<LegalView doc="terms" />).textContent).toContain(TERMS_TITLE)
    act(() => root.unmount()); host.remove()
    expect(render(<LegalView doc="privacy" />).textContent).toContain(PRIVACY_TITLE)
    act(() => root.unmount()); host.remove()
    const c = render(<InspectionView />)
    expect(c.querySelector('[data-testid="inspection-mode-screen"]')).not.toBeNull()
    expect(c.textContent).toContain('테스트용 점검 안내')
  })
})
