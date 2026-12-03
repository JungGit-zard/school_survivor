// @vitest-environment jsdom
// 타이틀 업데이트 노트(Terry 2026-12-04): 노트 데이터는 최신순·ko/en 완비, 버튼이 시트를 열고 X·바깥 탭으로 닫는다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UPDATE_NOTES, UPDATE_NOTE_TAGS, countUpdateNoteItems } from '../data/updateNotes.js'
import { LATEST_UPDATE_NOTE_DATE } from '../data/updateNotesLatest.js'
import TitleScreen from './TitleScreen.jsx'
// lazy 시트 모듈을 미리 불러 두면 클릭 뒤 Suspense가 바로 풀린다(느린 디스크에서 시간 초과 방지).
import './UpdateNotesModal.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../lib/i18n.js', () => ({ useLocale: () => 'ko', useT: () => (key) => key, t: (key) => key, LOCALE_OPTIONS: [{ id: 'ko', label: '한국어' }] }))
vi.mock('../store/useAuthStore.js', () => ({ useAuthStore: (selector) => selector({ user: null }) }))
vi.mock('./GoogleAccountPanel.jsx', () => ({ default: () => <div className="google-account-panel" /> }))
vi.mock('./TitleSceneCanvas.jsx', () => ({ default: () => <div data-testid="original-title-scene" /> }))
vi.mock('./TitleBackdrop.jsx', () => ({ default: () => null }))
vi.mock('howler', () => ({ Howl: vi.fn(function () { return { load: vi.fn(), play: () => 1, pause: vi.fn(), unload: vi.fn() } }) }))
vi.mock('../lib/firebaseProgress.js', () => ({ isFirebaseProgressHydrated: () => false, requestCloudProgressSave: vi.fn() }))
vi.mock('../lib/adminConfig.js', () => ({ getAdminOperationsConfig: () => ({ cheatMenuButtonVisible: false }) }))

describe('update notes data', () => {
  it('lists batches newest first, with ko and en text on every batch and line', () => {
    expect(UPDATE_NOTES.length).toBeGreaterThan(5)
    expect(UPDATE_NOTES[0].date).toBe(LATEST_UPDATE_NOTE_DATE)
    for (let i = 0; i < UPDATE_NOTES.length; i += 1) {
      const batch = UPDATE_NOTES[i]
      expect(batch.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(batch.date >= '2026-09-01').toBe(true)
      if (i > 0) expect(batch.date < UPDATE_NOTES[i - 1].date).toBe(true)
      for (const lang of ['ko', 'en', 'ja']) expect(batch.title[lang]?.trim()).toBeTruthy()
      expect(batch.items.length).toBeGreaterThan(0)
      for (const item of batch.items) {
        expect(UPDATE_NOTE_TAGS[item.tag], `${batch.date} tag ${item.tag}`).toBeTruthy()
        for (const lang of ['ko', 'en', 'ja']) expect(item[lang]?.trim(), `${batch.date} ${lang}`).toBeTruthy()
      }
    }
    expect(countUpdateNoteItems()).toBe(UPDATE_NOTES.reduce((sum, batch) => sum + batch.items.length, 0))
  })

  it('never advertises the unreleased draft stages 8-10', () => {
    const text = JSON.stringify(UPDATE_NOTES)
    expect(text).not.toMatch(/Stage ?(8|9|10)\b/)
  })
})

describe('title update notes button', () => {
  let root
  let container
  afterEach(() => {
    if (root) act(() => root.unmount())
    root = null
    container?.remove()
  })

  async function flushLazy() {
    await act(async () => {
      await import('./UpdateNotesModal.jsx')
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  it('opens the notes sheet from the title and closes it by X and by the backdrop', async () => {
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    act(() => root.render(<TitleScreen />))

    const button = container.querySelector('button[data-title-update-notes]')
    expect(button?.textContent).toContain('title.updateNotes')
    expect(button.style.minHeight).toBe('44px')
    expect(button.getAttribute('aria-expanded')).toBe('false')
    // 홈페이지로 링크는 그대로 남는다.
    expect(container.querySelector('a[data-title-homepage]')).not.toBeNull()

    act(() => button.click())
    await flushLazy()
    const dialog = container.querySelector('[role="dialog"][aria-labelledby="update-notes-heading"]')
    expect(dialog).not.toBeNull()
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(container.querySelectorAll('[data-update-note-batch]').length).toBe(UPDATE_NOTES.length)
    expect(container.querySelector('[data-update-note-batch]').getAttribute('data-update-note-batch')).toBe(UPDATE_NOTES[0].date)
    expect(container.querySelectorAll('[data-update-notes-new]').length).toBe(1)
    expect(container.querySelector('[data-update-notes-close]').style.width).toBe('44px')
    // 이번 접속에서 한 번 열었으면 버튼의 NEW는 사라진다(저장소 없음).
    expect(container.querySelector('[data-title-update-notes-new]')).toBeNull()

    act(() => container.querySelector('[data-update-notes-close]').click())
    expect(container.querySelector('[data-update-notes-layer]')).toBeNull()
    expect(button.getAttribute('aria-expanded')).toBe('false')

    act(() => button.click())
    await flushLazy()
    expect(container.querySelector('[data-update-notes-layer]')).not.toBeNull()
    act(() => container.querySelector('[data-update-notes-backdrop]').click())
    expect(container.querySelector('[data-update-notes-layer]')).toBeNull()

    act(() => button.click())
    await flushLazy()
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(container.querySelector('[data-update-notes-layer]')).toBeNull()
  }, 30000)
})
