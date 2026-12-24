// @vitest-environment jsdom
import React from 'react'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CoinShop from './CoinShop.jsx'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } from '../lib/firebaseProgress.js'
import { resetAllLevels } from '../lib/passiveUpgrades.js'
import { resetWeaponPermanentUpgradeLevels } from '../lib/weaponPermanentUpgrades.js'
import { _resetForTests as resetWeaponUnlocks, setUnlocked } from '../lib/weaponUnlocks.js'
import { useGameStore } from '../store/useGameStore.js'
import { useAuthStore } from '../store/useAuthStore.js'

describe('CoinShop', () => {
  beforeEach(() => {
    _seedHydratedFirebaseProgressForTests()
    resetAllLevels()
    resetWeaponUnlocks()
    resetWeaponPermanentUpgradeLevels()
    useGameStore.setState({ goldTotal: 199, passiveVersion: 0 })
    // 영구 강화는 로그인 사용자만 산다(게스트 잠금은 아래 별도 테스트).
    useAuthStore.setState({ user: { uid: 'shop-user' } })
  })

  afterEach(() => {
    useAuthStore.setState({ user: null })
  })

  it('renders the redesigned school upgrade shop surface', () => {
    const html = renderToStaticMarkup(
      <CoinShop onBack={() => {}} backLabel="타이틀로 돌아가기" />,
    )

    expect(html).toContain('코인상점')
    expect(html).toContain('생존 강화 신청서')
    expect(html).toContain('보유 골드')
    expect(html).toContain('진행도')
    expect(html).toContain('회수 반경 아이콘')
    expect(html).toContain('이동속도 아이콘')
    expect(html).toContain('체력 아이콘')
    expect(html).toContain('공격력 아이콘')
    expect(html).toContain('학습력 아이콘')
    expect(html).toContain('타이틀로 돌아가기')
  })

  it('renders both shop tabs for a guest without hydrated Firebase progress and refuses purchases', () => {
    _resetFirebaseProgressForTests()
    useAuthStore.setState({ user: null })
    useGameStore.setState({ goldTotal: 0, passiveVersion: 0 })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    expect(() => act(() => { root.render(<CoinShop onBack={() => {}} />) })).not.toThrow()
    expect(container.textContent).toContain('Lv.0')
    act(() => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent.includes('무기 강화'))
        .click()
    })
    expect(container.textContent).toContain('무기 기본 능력 영구 강화')
    expect(useGameStore.getState().purchasePassive('magnet')).toEqual({ ok: false, reason: 'progressUnavailable' })

    act(() => root.unmount())
    container.remove()
  })



  it('marks shop filter tabs with semantic selected state and glyph cues', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    act(() => {
      root.render(<CoinShop onBack={() => {}} />)
    })

    const tabs = Array.from(container.querySelectorAll('[role="group"] button'))
    expect(tabs.map((button) => button.getAttribute('aria-pressed'))).toEqual(['true', 'false'])
    expect(tabs[0].getAttribute('data-panel-state')).toBe('selected')
    expect(tabs[0].textContent).toContain('●')
    expect(tabs[1].textContent).toContain('○')

    act(() => root.unmount())
    container.remove()
  })

  it('keeps the passive purchase flow working from the redesigned button', () => {
    const onBack = vi.fn()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    act(() => {
      root.render(<CoinShop onBack={onBack} backLabel="타이틀로 돌아가기" />)
    })

    act(() => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent === '구매')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(useGameStore.getState().goldTotal).toBe(195) // 199 − magnet Lv1 4골드(2026-11-07 balanceqa 가격 하향)
    expect(useGameStore.getState().passiveVersion).toBe(1)

    act(() => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent === '타이틀로 돌아가기')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(onBack).toHaveBeenCalledTimes(1)

    act(() => {
      root.unmount()
    })
    container.remove()
  })

  it('renders the weapon permanent upgrade tab with locked and unlocked weapon states', () => {
    setUnlocked('guidedMissile')
    useGameStore.setState({ goldTotal: 300 })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    act(() => {
      root.render(<CoinShop onBack={() => {}} />)
    })
    act(() => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent.includes('무기 강화'))
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(container.textContent).toContain('무기 기본 능력 영구 강화')
    expect(container.textContent).toContain('연필')
    expect(container.textContent).toContain('초콜릿상자 미사일')
    expect(container.textContent).toContain('상어미사일')
    expect(container.textContent).toContain('무기 해금 후 강화 가능')
    expect(Array.from(container.querySelectorAll('img')).some((img) => /wea_|weapon_icon|\.svg/.test(img.getAttribute('src') ?? ''))).toBe(true)

    act(() => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent === '강화')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(useGameStore.getState().goldTotal).toBe(0)
    expect(container.textContent).toContain('Lv.1 / 10')

    act(() => {
      root.unmount()
    })
    container.remove()
  })

  it('renders 8 passive cards up to Lv10 with 4-digit prices without Lv3 assumptions', async () => {
    vi.resetModules()
    const ids = ['magnet', 'moveSpeed', 'maxHp', 'might', 'growth', 'armor', 'cooldown', 'greed']
    const levels = { magnet: 7, might: 10 }
    vi.doMock('../lib/passiveUpgrades.js', async (importOriginal) => ({
      ...(await importOriginal()),
      getLevel: (id) => levels[id] ?? 0,
    }))
    vi.doMock('../lib/passiveCatalog.js', async (importOriginal) => {
      const original = await importOriginal()
      const catalog = Object.fromEntries(ids.map((id) => [id, { ...original.PASSIVE_CATALOG[id], maxLevel: 10, enabled: true }]))
      return {
        ...original,
        PASSIVE_CATALOG: catalog,
        getMvpPassiveIds: () => ids,
        getPriceFor: (id, next) => (next <= 10 ? next * 125 : null),
        formatEffectLabel: (id, level) => `${id} +${level * 5}% → +${(level + 1) * 5}%`,
      }
    })
    try {
      const { default: PassiveUpgradeList } = await import('./PassiveUpgradeList.jsx')
      const { useGameStore: freshStore } = await import('../store/useGameStore.js')
      freshStore.setState({ goldTotal: 5000, passiveVersion: 0 })
      const html = renderToStaticMarkup(<PassiveUpgradeList />)

      expect((html.match(/<button/g) ?? []).length).toBe(8)
      expect((html.match(/진행도 \d+\/10/g) ?? []).length).toBe(8)
      expect(html).toContain('Lv.7 / 10')
      expect(html).toContain('Lv.10 / 10')
      expect(html).toContain('Lv.0 / 10')
      expect(html).toContain('1000 골드')
      expect(html).toContain('magnet +35% → +40%')
      expect(html).toContain('방어력 아이콘')
      expect(html).toContain('저금통 아이콘')
      expect(html).toContain('완료')
      expect(html).not.toContain('Lv.MAX')
    } finally {
      vi.doUnmock('../lib/passiveCatalog.js')
      vi.doUnmock('../lib/passiveUpgrades.js')
      vi.resetModules()
    }
  })

  it('opens a locked weapon condition detail instead of purchasing it', () => {
    const onOpenWeaponDetails = vi.fn()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    act(() => {
      root.render(<CoinShop onBack={() => {}} onOpenWeaponDetails={onOpenWeaponDetails} />)
    })
    act(() => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent.includes('무기 강화'))
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    act(() => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.dataset.weaponUnlockDetails === 'sharkMissile')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(onOpenWeaponDetails).toHaveBeenCalledWith('sharkMissile')

    act(() => root.unmount())
    container.remove()
  })

  // 2026-11-29 Terry: 로비로 돌아가는 버튼 밑에는 항상 "타이틀로 돌아가기"(로비에서 연 상점만 onGoToTitle을 받는다).
  it('shows "back to title" right under the lobby back button only when given a title route', () => {
    const onBack = vi.fn()
    const onGoToTitle = vi.fn()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    act(() => { root.render(<CoinShop onBack={() => {}} backLabel="결과로 돌아가기" />) })
    expect(container.querySelector('[data-testid="coinshop-to-title"]')).toBeNull()

    act(() => { root.render(<CoinShop onBack={onBack} backLabel="로비로 돌아가기" onGoToTitle={onGoToTitle} />) })
    const buttons = [...container.querySelectorAll('button')]
    const lobbyIndex = buttons.findIndex((button) => button.textContent.trim() === '로비로 돌아가기')
    expect(buttons[lobbyIndex + 1]?.textContent.trim()).toBe('타이틀로 돌아가기')
    act(() => buttons[lobbyIndex + 1].click())
    expect(onGoToTitle).toHaveBeenCalledTimes(1)
    expect(onBack).not.toHaveBeenCalled()

    act(() => root.unmount())
    container.remove()
  })
})
