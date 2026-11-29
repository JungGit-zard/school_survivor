// @vitest-environment jsdom
// 옷장 단추 상점(Terry 2026-11-29): 잔액 표시, 가격 카드, 사기 → 확인 → 성공/부족/게스트/진행 중 잠금.
// 저장 경로(트랜잭션·규칙)는 lib/buttonCurrency.test.js가 본다. 여기서는 UI만 — buttonCurrency를 가짜로 바꾼다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const shopState = vi.hoisted(() => ({ balance: 0, owned: new Set(), purchase: null }))

vi.mock('../lib/buttonCurrency.js', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    getButtonBalance: () => shopState.balance,
    purchaseOutfitWithButtons: (id) => shopState.purchase(id),
  }
})

vi.mock('../lib/outfitUnlocks.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, getOwnedOutfitIds: () => new Set([...actual.getOwnedOutfitIds(), ...shopState.owned]) }
})

const { default: RosariWardrobeBody } = await import('./RosariWardrobePanel.jsx')
const { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } = await import('../lib/firebaseProgress.js')
const { getLocale, setLocale } = await import('../lib/i18n.js')

let container, root, originalLocale
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 26, 12, 0, 0))
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  originalLocale = getLocale()
  setLocale('ko')
  shopState.balance = 0
  shopState.owned = new Set()
  shopState.purchase = vi.fn(async () => ({ ok: false, reason: 'error' }))
  _seedHydratedFirebaseProgressForTests() // 로그인 계정
  container = document.createElement('div'); document.body.append(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount()); container.remove()
  _seedHydratedFirebaseProgressForTests()
  setLocale(originalLocale)
  vi.useRealTimers()
})

const click = (node) => act(() => node.dispatchEvent(new MouseEvent('click', { bubbles: true })))
const $ = (sel) => container.querySelector(sel)
const render = (onSelect = vi.fn()) => { act(() => root.render(<RosariWardrobeBody currentOutfitId="default" onSelect={onSelect} saveFailed={false} />)); return onSelect }

describe('wardrobe button shop', () => {
  it('shows the button balance at the top and a price + 44px buy button on locked labcoat/pajama', () => {
    shopState.balance = 7
    render()
    const balance = $('[data-button-balance]')
    expect(balance.dataset.buttonBalance).toBe('7')
    expect(balance.textContent).toBe('단추7')
    expect(balance.getAttribute('aria-label')).toBe('가진 단추 7개')
    expect(container.firstElementChild).toBe(balance)
    expect($('[data-outfit-shop="labcoat"] [data-outfit-price]').textContent).toBe('단추 20개')
    expect($('[data-outfit-shop="pajama"] [data-outfit-price]').textContent).toBe('단추 25개')
    for (const id of ['labcoat', 'pajama']) {
      const buy = $(`[data-outfit-buy="${id}"]`)
      expect(buy.textContent).toBe('사기')
      expect(parseInt(buy.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
      expect(parseInt(buy.style.minWidth, 10)).toBeGreaterThanOrEqual(44)
    }
  })

  it('buy → inline confirm → purchase; the card turns into a wearable owned card', async () => {
    shopState.balance = 30
    let resolve
    shopState.purchase = vi.fn(() => new Promise((r) => { resolve = r }))
    const onSelect = render()
    click($('[data-outfit-buy="labcoat"]'))
    expect(shopState.purchase).not.toHaveBeenCalled()
    expect($('[data-outfit-shop-confirm]').textContent).toBe('단추 20개로 살까요?')
    click($('[data-outfit-buy-confirm="labcoat"]'))
    expect(shopState.purchase).toHaveBeenCalledWith('labcoat')

    // 진행 중: 확인 버튼이 잠기고, 다시 눌러도 두 번 사지 않는다. 다른 옷의 사기 버튼도 잠긴다.
    const pendingButton = $('[data-outfit-buy-confirm="labcoat"]')
    expect(pendingButton.disabled).toBe(true)
    expect(pendingButton.textContent).toBe('사는 중…')
    expect($('[data-outfit-buy="pajama"]').disabled).toBe(true)
    click(pendingButton)
    expect(shopState.purchase).toHaveBeenCalledTimes(1)

    shopState.owned.add('labcoat'); shopState.balance = 10
    await act(async () => { resolve({ ok: true, reason: 'purchased', price: 20, buttonTotal: 10 }) })
    expect($('[data-outfit-shop="labcoat"]')).toBeNull()
    const card = $('[role="group"] [data-outfit-id="labcoat"]')
    expect(card.hasAttribute('aria-disabled')).toBe(false)
    expect($('[data-button-balance]').dataset.buttonBalance).toBe('10')
    expect($('[data-outfit-detail]').dataset.outfitDetail).toBe('labcoat')
    click(card)
    expect(onSelect).not.toHaveBeenCalled()
    click($('[data-outfit-wear="labcoat"]'))
    expect(onSelect).toHaveBeenCalledWith('labcoat')
  })

  it('cancel closes the confirm without buying', () => {
    shopState.balance = 30
    render()
    click($('[data-outfit-buy="pajama"]'))
    click($('[data-outfit-buy-cancel="pajama"]'))
    expect($('[data-outfit-shop-confirm]')).toBeNull()
    expect(shopState.purchase).not.toHaveBeenCalled()
  })

  it('not enough buttons: says how many are missing and never calls the purchase', () => {
    shopState.balance = 3
    render()
    click($('[data-outfit-buy="labcoat"]'))
    expect($('[data-outfit-shop-message]').textContent).toBe('단추가 부족해요 (3/20)')
    expect(shopState.purchase).not.toHaveBeenCalled()
  })

  it('server says insufficient (another tab spent them): shows the server balance', async () => {
    shopState.balance = 25
    shopState.purchase = vi.fn(async () => ({ ok: false, reason: 'insufficient', price: 25, buttonTotal: 4 }))
    render()
    click($('[data-outfit-buy="pajama"]'))
    await act(async () => { click($('[data-outfit-buy-confirm="pajama"]')) })
    expect($('[data-outfit-shop-message]').textContent).toBe('단추가 부족해요 (4/25)')
  })

  it('an error shows a short retry message and the buy button comes back', async () => {
    shopState.balance = 25
    render()
    click($('[data-outfit-buy="labcoat"]'))
    await act(async () => { click($('[data-outfit-buy-confirm="labcoat"]')) })
    expect($('[data-outfit-shop-message]').textContent).toBe('못 샀어요. 다시 눌러 주세요')
    expect($('[data-outfit-buy="labcoat"]').disabled).toBe(false)
  })

  it('a guest is told to sign in and never reaches the purchase', () => {
    _resetFirebaseProgressForTests() // 게스트: 진행도 미수화 + uid 없음
    shopState.balance = 99
    render()
    click($('[data-outfit-buy="labcoat"]'))
    expect($('[data-outfit-shop-message]').textContent).toBe('로그인하면 살 수 있어요')
    expect($('[data-outfit-shop-confirm]')).toBeNull()
    expect(shopState.purchase).not.toHaveBeenCalled()
  })

  it.each([['en', 'Buttons', '20 buttons', 'Buy'], ['ja', 'ボタン', 'ボタン20個', '買う']])('labels the shop in %s', (locale, currency, price, buy) => {
    setLocale(locale)
    shopState.balance = 2
    render()
    expect($('[data-button-balance]').textContent).toBe(`${currency}2`)
    expect($('[data-outfit-shop="labcoat"] [data-outfit-price]').textContent).toBe(price)
    expect($('[data-outfit-buy="labcoat"]').textContent).toBe(buy)
  })
})
