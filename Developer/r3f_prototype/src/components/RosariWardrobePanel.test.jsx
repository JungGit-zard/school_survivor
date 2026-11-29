// @vitest-environment jsdom
// Wardrobe locked state + the outfit feature table, both driven by outfitCatalog.js only.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RosariWardrobeBody, { OutfitFeatureTable, OutfitStatSidePanel, OutfitTableButton, WardrobeAngleControls } from './RosariWardrobePanel.jsx'
import { OUTFIT_IDS, getOutfit, getOutfitAbilities, listOutfits } from '../lib/outfitCatalog.js'
import { _resetGuestOutfitUnlocksForTests, grantOutfitUnlocksFromRecords } from '../lib/outfitUnlocks.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } from '../lib/firebaseProgress.js'
import { getLocale, setLocale, t } from '../lib/i18n.js'

// 산타 코트(기간 한정, 12-25까지 누구나 보유)가 끼지 않는 날짜로 고정한다. 산타 동작은 lib/santaOutfit.test.js.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 26, 12, 0, 0))
})
afterEach(() => vi.useRealTimers())

let container, root, originalLocale
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  originalLocale = getLocale()
  setLocale('ko')
  // Guest session (not hydrated, no uid): ownership lives in this module's memory only.
  _resetFirebaseProgressForTests()
  _resetGuestOutfitUnlocksForTests()
  container = document.createElement('div'); document.body.append(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount()); container.remove()
  _resetGuestOutfitUnlocksForTests()
  _seedHydratedFirebaseProgressForTests()
  setLocale(originalLocale)
})

const optionFor = (id) => container.querySelector(`[role="group"] [data-outfit-id="${id}"]`)
// Owned cards describe the condition via aria-describedby; locked cards hold it inside the button.
const conditionFor = (option) => option.querySelector('[data-outfit-condition]') ?? document.getElementById(option.getAttribute('aria-describedby'))
const click = (node) => act(() => node.dispatchEvent(new MouseEvent('click', { bubbles: true })))

function renderBody(props = {}) {
  const onSelect = vi.fn()
  act(() => root.render(<RosariWardrobeBody currentOutfitId="default" onSelect={onSelect} saveFailed={false} {...props} />))
  return { onSelect }
}

describe('wardrobe outfit cards (picture + how to get it)', () => {
  it('every card shows a picture and its unlock condition; locked ones are a dark silhouette', () => {
    renderBody()
    for (const outfit of listOutfits()) {
      const option = optionFor(outfit.id)
      const icon = option.querySelector(`[data-outfit-icon="${outfit.id}"]`)
      expect(icon).not.toBeNull()
      const locked = outfit.id !== 'default'
      expect(icon.dataset.outfitIconLocked).toBe(locked ? 'true' : 'false')
      expect(conditionFor(option).textContent).toBe(t(outfit.unlock.labelKey ?? 'outfit.unlock.always', outfit.unlock.labelParams))
    }
    expect(optionFor('default').textContent).toBe('학교 교복')
    expect(conditionFor(optionFor('default')).textContent).toBe('처음부터 있어요')
    expect(optionFor('grad').textContent).toContain('Stage 1~4 모두 탈출')
  })

  it('an owned outfit shows its picture in colour', () => {
    grantOutfitUnlocksFromRecords({ stage2Clears: 1 })
    renderBody()
    const icon = optionFor('raincoat').querySelector('[data-outfit-icon="raincoat"]')
    expect(icon.dataset.outfitIconLocked).toBe('false')
    expect(optionFor('raincoat').hasAttribute('aria-disabled')).toBe(false)
    expect(optionFor('raincoat').textContent).toBe('비옷')
    expect(conditionFor(optionFor('raincoat')).textContent).toBe('Stage 2 탈출 1회')
  })
})

describe('wardrobe locked state', () => {
  it('a new guest owns only the school uniform; the other five show a lock and their condition', () => {
    const { onSelect } = renderBody()
    expect([...container.querySelectorAll('[role="group"] button[data-outfit-id]')].map((b) => b.dataset.outfitId)).toEqual(listOutfits().map((o) => o.id))
    expect(optionFor('default').getAttribute('aria-pressed')).toBe('true')
    expect(optionFor('default').hasAttribute('aria-disabled')).toBe(false)
    const expected = { winter: 'Stage 1 탈출 1회', raincoat: 'Stage 2 탈출 1회', gym: 'Stage 3 탈출 1회', apron: 'Stage 4 탈출 1회', grad: 'Stage 1~4 모두 탈출' }
    for (const [id, condition] of Object.entries(expected)) {
      const option = optionFor(id)
      expect(option.getAttribute('aria-disabled')).toBe('true')
      expect(option.dataset.outfitLocked).toBe('true')
      expect(option.querySelector('svg')).not.toBeNull()
      expect(option.textContent).toContain(condition)
      expect(option.getAttribute('aria-label')).toContain(condition)
      expect(parseInt(option.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    }
    // Pressing a locked outfit previews it but never wears it.
    click(optionFor('gym'))
    expect(onSelect).not.toHaveBeenCalled()
    const detail = container.querySelector('[data-outfit-detail]')
    expect(detail.dataset.outfitDetail).toBe('gym')
    expect(detail.textContent).toContain('아직 없는 옷이에요')
    expect(detail.textContent).toContain('이동속도 +6%')
    expect(detail.textContent).toContain('최대 체력 -12')
    expect(container.textContent).toContain('로그인하면 옷이 계정에 저장돼요')
  })

  it('an unlocked outfit can be worn and shows one pro and one con line', () => {
    grantOutfitUnlocksFromRecords({ stage1Clears: 1 })
    const { onSelect } = renderBody()
    const winter = optionFor('winter')
    expect(winter.hasAttribute('aria-disabled')).toBe(false)
    expect(winter.getAttribute('aria-pressed')).toBe('false')
    click(winter)
    // Selecting only previews: nothing is worn until 착용 is pressed.
    expect(onSelect).not.toHaveBeenCalled()
    expect(winter.getAttribute('aria-pressed')).toBe('true')
    click(container.querySelector('[data-outfit-wear="winter"]'))
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('winter')
    act(() => root.render(<RosariWardrobeBody currentOutfitId="winter" onSelect={onSelect} saveFailed={false} />))
    expect(container.querySelector('[data-outfit-wearing]').textContent).toBe('현재 착용: 동복받는 피해 -8% / 이동속도 -4%')
    const detail = container.querySelector('[data-outfit-detail]')
    expect([...detail.querySelectorAll('[data-outfit-ability]')].map((n) => [n.dataset.outfitAbility, n.textContent])).toEqual([
      ['pro', '장점받는 피해 -8%'],
      ['con', '단점이동속도 -4%'],
    ])
    expect(optionFor('raincoat').getAttribute('aria-disabled')).toBe('true')
  })

  it('a locked outfit never gets a 착용 button; the worn one shows 착용 중 instead', () => {
    const { onSelect } = renderBody()
    expect(container.querySelector('[data-outfit-wear]')).toBeNull()
    expect(container.querySelector('[data-outfit-worn-label]').textContent).toBe('착용 중')
    click(optionFor('gym'))
    expect(container.querySelector('[data-outfit-detail]').dataset.outfitDetail).toBe('gym')
    expect(container.querySelector('[data-outfit-wear]')).toBeNull()
    expect(container.querySelector('[data-outfit-worn-label]')).toBeNull()
    expect(container.querySelector('[data-outfit-detail]').textContent).toContain('아직 없는 옷이에요')
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('the stat card beside Rosari reads the same ability lines and says whether it is worn', () => {
    act(() => root.render(<OutfitStatSidePanel outfitId="winter" worn={false} />))
    const card = container.querySelector('[data-outfit-stat-side="winter"]')
    expect(card.querySelector('[data-outfit-stat-side-state]').textContent).toBe('미리보기')
    expect([...card.querySelectorAll('[data-outfit-ability]')].map((n) => n.textContent)).toEqual(['장점받는 피해 -8%', '단점이동속도 -4%'])
    act(() => root.render(<OutfitStatSidePanel outfitId="winter" worn />))
    expect(container.querySelector('[data-outfit-stat-side-state]').textContent).toBe('착용 중')
  })

  it('the feature-table device is a 44px button', () => {
    const onOpenTable = vi.fn()
    act(() => root.render(<OutfitTableButton onOpen={onOpenTable} />))
    const device = container.querySelector('[data-outfit-table-open]')
    expect(device.textContent).toBe('의상 능력표')
    expect(device.style.minHeight).toBe('44px')
    click(device)
    expect(onOpenTable).toHaveBeenCalledTimes(1)
  })
})

describe('outfit feature table', () => {
  it('lists every released outfit from the catalog with condition, owned/locked, upside and downside', () => {
    grantOutfitUnlocksFromRecords({ stage2Clears: 1 })
    act(() => root.render(<OutfitFeatureTable onClose={() => {}} />))
    const rows = [...container.querySelectorAll('tbody tr')]
    // Stage 5·6 의상(prefect·sportsDay)도 외형이 생겨(2026-11-08) 표에 나온다.
    // 산타 코트(기간 한정)는 기간 밖(이 파일의 고정 날짜 12-26)이라 표에서 빠진다.
    expect(rows.map((row) => row.dataset.outfitRow)).toEqual(OUTFIT_IDS.filter((id) => id !== 'santa'))
    for (const row of rows) {
      const id = row.dataset.outfitRow
      const outfit = getOutfit(id)
      expect(row.textContent).toContain(t(outfit.nameKey))
      const condition = outfit.unlock.labelKey ? t(outfit.unlock.labelKey, outfit.unlock.labelParams) : t('outfit.unlock.always')
      expect(row.textContent).toContain(condition)
      const owned = id === 'default' || id === 'raincoat'
      expect(row.dataset.outfitOwned).toBe(String(owned))
      expect(row.textContent).toContain(owned ? '보유' : '잠김')
      const lines = [...row.querySelectorAll('[data-outfit-ability]')]
      const abilities = getOutfitAbilities(id)
      if (abilities.length === 0) {
        expect(lines.map((n) => n.dataset.outfitAbility)).toEqual(['none'])
        expect(row.textContent).toContain('능력 없음')
      } else {
        // 보통은 장점 1 + 단점 1. 곰돌이 잠옷(pajama)은 장점(마틸다 즉사 1회 막기) 하나뿐이고 단점이 없다.
        expect(lines.map((n) => n.dataset.outfitAbility)).toEqual(abilities.map((a) => (a.positive ? 'pro' : 'con')))
        if (id === 'pajama') expect(lines.map((n) => n.dataset.outfitAbility)).toEqual(['pro'])
        else expect(lines.map((n) => n.dataset.outfitAbility)).toEqual(['pro', 'con'])
        abilities.forEach((ability, i) => expect(lines[i].textContent).toContain(t(ability.labelKey, { v: ability.display })))
      }
    }
  })

  it('focuses the close button and closes from it', () => {
    const onClose = vi.fn()
    act(() => root.render(<OutfitFeatureTable onClose={onClose} />))
    const close = container.querySelector('[data-outfit-feature-table] button')
    expect(document.activeElement).toBe(close)
    expect(close.style.minHeight).toBe('44px')
    click(close)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('renders the table in English', () => {
    setLocale('en')
    act(() => root.render(<OutfitFeatureTable onClose={() => {}} />))
    const text = container.textContent
    for (const fragment of ['Outfit chart', 'Lunch Duty Smock', 'Escape all of Stages 1–4', 'XP gain +8%', 'Damage taken +8%', 'Locked', 'Owned']) {
      expect(text).toContain(fragment)
    }
  })
})

describe('wardrobe view angle bar', () => {
  it.each([
    ['ko', ['앞', '3/4', '옆', '뒤'], '보는 각도', '←/→'],
    ['en', ['Front', '3/4', 'Side', 'Back'], 'View angle', '←/→'],
    ['ja', ['前', '3/4', '横', '後ろ'], '見る角度', '←/→'],
  ])('labels the four angles and the turn hint in %s', (locale, labels, groupLabel, hintFragment) => {
    setLocale(locale)
    const onChoose = vi.fn()
    act(() => root.render(<WardrobeAngleControls active="side" onChoose={onChoose} />))
    const group = container.querySelector(`[role="group"][aria-label="${groupLabel}"]`)
    const buttons = [...group.querySelectorAll('button')]
    expect(buttons.map((node) => node.textContent)).toEqual(labels)
    expect(buttons.map((node) => node.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true', 'false'])
    for (const node of buttons) expect(node.style.minHeight).toBe('44px')
    expect(container.textContent).toContain(hintFragment)
    click(buttons[3])
    expect(onChoose).toHaveBeenCalledWith('back')
  })
})
