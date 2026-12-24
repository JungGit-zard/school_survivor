// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import GoogleAccountPanel from './GoogleAccountPanel.jsx'
import { useAuthStore } from '../store/useAuthStore.js'
import { t } from '../lib/i18n.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const initial = useAuthStore.getState()
let root
afterEach(() => { act(() => root?.unmount()); document.body.innerHTML = ''; useAuthStore.setState(initial, true) })

// 저장 실패로 멈춤(false)과 네트워크 오류(status 'error') — 둘 다 예전에는 타이틀 카드에 아무 표시도 없었다.
// 알림은 카드 안, 이름이 있던 자리에 들어간다(카드가 커지면 아래 로고를 덮는다).
it.each([
  ['save failed', async () => false],
  ['network error', async () => { useAuthStore.setState({ status: 'error', error: 'offline' }) }],
])('tells the player inside the title card when sign-out fails: %s', async (_name, signOutOfGoogle) => {
  useAuthStore.setState({ status: 'signedIn', user: { uid: 'u1', displayName: 'Rosari' }, initializeAuth: vi.fn(), signOutOfGoogle })
  const container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  act(() => root.render(<GoogleAccountPanel compact />))
  expect(container.querySelector('[role="alert"]')).toBeNull()
  expect(container.textContent).toContain('Rosari')
  await act(async () => { container.querySelector('.google-account-action').click() })
  const note = container.querySelector('[data-account-title-card] .google-account-copy > [role="alert"]')
  expect(note.textContent).toBe(t('account.logoutFailed'))
  expect(container.textContent).not.toContain('Rosari')
  expect(container.querySelector('.google-account-action').textContent).toBe(t('account.logout')) // 다시 누를 수 있다
  await act(async () => { useAuthStore.setState({ status: 'signedOut', user: null, error: null }) })
  expect(container.querySelector('[role="alert"]')).toBeNull()
})
