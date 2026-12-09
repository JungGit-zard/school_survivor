// @vitest-environment jsdom
// 스8 「JY상점가」 상점 화면(uimini): 「가게 열기」 버튼 머무름, 상점 카드, 300ms 무시, 살 수 없는 까닭, 세일 값,
// 버프 아이콘 줄, 세일 배너·셔터 한 줄, 스테이지 1~7에서 아무것도 그리지 않음, 카드 동안 일시정지 메뉴 숨김.
// 기획 Planner/stage8_market_street_plan_20261205.md §5-5·§5-6·§6-1·§10·§14 단계 B(B4·B5·B8).
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HUD from './HUD.jsx'
import StageShopHud from './StageShopHud.jsx'
import StageShopNotices from './StageShopNotices.jsx'
import BuffIconRow from './BuffIconRow.jsx'
import { selectShopItems, useGameStore } from '../store/useGameStore.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } from '../lib/firebaseProgress.js'
import { getLocale, setLocale } from '../lib/i18n.js'
import { playerPos, screenBounds } from '../lib/refs.js'
import { STAGE_SHOP_ITEMS, getStageShopSeller, hasStageShops } from '../lib/stageShops.js'
import { resetRuntimeTime, setRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { STAGE_CONFIGS } from '../lib/stageConfig.js'
import {
  SHOP_BUTTON_DWELL_MS,
  _resetShopRunSpendForTests,
  createShopButtonTracker,
  formatShopEffect,
  getShopRunSpend,
} from '../lib/stageShopUi.js'

// 값·한도·시간은 levelmini가 바꿀 수 있다 — 데이터에서 읽는다(하드코딩 금지).
const ITEM = STAGE_SHOP_ITEMS
const SALE_EXTRA = 1

const sfx = vi.hoisted(() => ({ calls: [] }))
vi.mock('../lib/uiSfx.js', async (importOriginal) => ({
  ...(await importOriginal()),
  emitUiSfx: (kind) => { sfx.calls.push(kind) },
}))
// 상점 소리는 soundmini의 lib/stageShopSfx.js가 정본 — 화면은 어느 신호를 언제 부르는지만 확인한다.
vi.mock('../lib/stageShopSfx.js', async (importOriginal) => ({
  ...(await importOriginal()),
  cueShopButtonAppear: () => { sfx.calls.push('appear') },
  cueShopOpenResult: (result) => { sfx.calls.push(result?.ok ? 'cardOpen' : 'openRefused') },
  cueShopRefuse: () => { sfx.calls.push('refuse') },
  cueShopPurchaseResult: (result) => { sfx.calls.push(result?.ok ? 'buy' : `buyResult:${result?.reason}`) },
}))

let root, container, originalState, originalLocale
const live = () => useGameStore.getState()
const q = (id) => container.querySelector(`[data-testid="${id}"]`)
const click = (el) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
const tick = (ms) => act(() => { vi.advanceTimersByTime(ms) })

function standAt(shopId, dx = 0) {
  const seller = getStageShopSeller('stage8', shopId)
  playerPos.set(seller.position.x + dx, 0, seller.position.z)
}

function setClock(ms) {
  setRuntimeElapsedMs(ms)
  act(() => useGameStore.setState({ elapsedMs: ms }))
}

function stage8(extra = {}) {
  act(() => useGameStore.setState((s) => ({
    currentStageId: 'stage8',
    phase: 'playing',
    pauseSource: null,
    qaSandboxRun: true,
    goldTotal: 50,
    openShopId: null,
    shopPurchases: [],
    brokenStallIds: [],
    ragingVendorStallIds: [],
    player: { ...s.player, hp: 60, maxHp: 100, buffs: [] },
    ...extra,
  })))
}

function renderHud(node = <StageShopHud stageId="stage8" phase={live().phase} gameKey={live().gameKey} />) {
  act(() => root.render(node))
}

// 스토어처럼 상태를 다시 읽어 그리는 작은 래퍼(HUD가 phase를 넘겨 주는 방식 그대로).
function LiveShopHud() {
  const phase = useGameStore((s) => s.phase)
  const stageId = useGameStore((s) => s.currentStageId)
  const gameKey = useGameStore((s) => s.gameKey)
  return <StageShopHud stageId={stageId} phase={phase} gameKey={gameKey} />
}

function openCardAt(shopId) {
  standAt(shopId)
  renderHud(<LiveShopHud />)
  tick(SHOP_BUTTON_DWELL_MS + 100)
  click(q('stage-shop-open'))
  expect(live()).toMatchObject({ phase: 'paused', pauseSource: 'shop', openShopId: shopId })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(performance, 'now').mockImplementation(() => Date.now())
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  sfx.calls.length = 0
  originalState = useGameStore.getState()
  originalLocale = getLocale()
  setLocale('ko')
  _resetFirebaseProgressForTests()
  _resetShopRunSpendForTests()
  useAuthStore.setState({ user: null, status: 'signedOut' })
  useGameStore.getState().resetGame('stage1')
  setClock(10_000)
  stage8()
  playerPos.set(0, 0, -20)
  Object.assign(screenBounds, { minX: -6, maxX: 6, minZ: -26, maxZ: -14 })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useGameStore.setState(originalState, true)
  _seedHydratedFirebaseProgressForTests()
  setLocale(originalLocale)
  resetRuntimeTime()
  Object.assign(screenBounds, { minX: -20, maxX: 20, minZ: -20, maxZ: 20 })
  playerPos.set(0, 0, 0)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('「가게 열기」 버튼 머무름(기획 §5-5 1)', () => {
  it('카운터 반경 안에 0.3초 머물러야 뜨고, 저절로 카드를 열지 않는다', () => {
    standAt('redPocha')
    renderHud(<LiveShopHud />)
    tick(200)
    expect(q('stage-shop-open')).toBeNull()
    tick(150)
    const button = q('stage-shop-open')
    expect(button).not.toBeNull()
    expect(button.textContent).toContain('가게 열기')
    expect(button.textContent).toContain('빨간포차')
    tick(2000)
    expect(live().phase).toBe('playing')
    expect(q('stage-shop-card')).toBeNull()
  })

  it('노점 줄 옆 길을 멈추지 않고 걸어 지나가면 뜨지 않는다', () => {
    // 2026-12-09 배치 A2: 북문 첫 줄·② 줄의 동쪽 트인 길(x 2.6). 빨간포차 카운터(0.25, −12.27)와 왕붕어빵 카운터(−1.22, −6.5) 옆을 지나간다.
    playerPos.set(2.6, 0, -15)
    renderHud(<LiveShopHud />)
    // 이동 속도 3u/s, 100ms에 0.3u.
    for (let z = -15; z <= -3; z += 0.3) {
      playerPos.set(2.6, 0, z)
      tick(100)
      expect(q('stage-shop-open')).toBeNull()
    }
  })

  it('카운터를 스치듯(0.3초 미만) 지나가면 뜨지 않는다', () => {
    // 2026-12-09 배치 A2: 빨간포차 카운터(0.25, −12.27) 앞 0.65u를 동서로 스친다(예전 배치와 같은 상대 자리).
    playerPos.set(-1.0, 0, -11.62)
    renderHud(<LiveShopHud />)
    for (const x of [-0.4, -0.1, 0.2]) { playerPos.set(x, 0, -11.62); tick(100) }
    playerPos.set(1.7, 0, -11.62)
    tick(100)
    expect(q('stage-shop-open')).toBeNull()
    tick(1000)
    expect(q('stage-shop-open')).toBeNull()
  })

  it('반경 경계 흔들림 한 번으로 꺼지지 않고, 확실히 떠나면 사라진다', () => {
    standAt('redPocha')
    renderHud(<LiveShopHud />)
    tick(400)
    expect(q('stage-shop-open')).not.toBeNull()
    standAt('redPocha', 1.1) // 반경 1.0 밖으로 한 번
    tick(100)
    standAt('redPocha', 0.6)
    tick(100)
    expect(q('stage-shop-open')).not.toBeNull()
    standAt('redPocha', 3)
    tick(400)
    expect(q('stage-shop-open')).toBeNull()
  })

  it('화난 주인·셔터·부서진 가게면 뜨지 않는다', () => {
    standAt('redPocha')
    renderHud(<LiveShopHud />)
    tick(400)
    expect(q('stage-shop-open')).not.toBeNull()
    act(() => useGameStore.setState({ ragingVendorStallIds: ['exp_s8_stall_wa3'] }))
    tick(100)
    expect(q('stage-shop-open')).toBeNull()
    act(() => useGameStore.setState({ ragingVendorStallIds: [] }))
    tick(400)
    expect(q('stage-shop-open')).not.toBeNull()
    act(() => useGameStore.setState({ brokenStallIds: ['exp_s8_stall_ea1'] }))
    tick(100)
    expect(q('stage-shop-open')).toBeNull()
    act(() => useGameStore.setState({ brokenStallIds: [] }))
    setClock(205_500)
    tick(500)
    expect(q('stage-shop-open')).toBeNull()
  })

  it('머무름 판정기: 다른 가게로 옮기면 처음부터 다시 머문다', () => {
    const tracker = createShopButtonTracker()
    const a = { shopId: 'a', canOpen: true }
    const b = { shopId: 'b', canOpen: true }
    expect(tracker.step(0, a)).toBeNull()
    expect(tracker.step(300, a)).toBe('a')
    expect(tracker.step(400, b)).toBeNull()
    expect(tracker.step(600, b)).toBeNull()
    expect(tracker.step(700, b)).toBe('b')
    expect(tracker.step(800, { shopId: 'b', canOpen: false })).toBeNull()
    expect(tracker.step(900, b)).toBeNull()
  })
})

describe('상점 카드(기획 §5-5 2~6)', () => {
  it('누르면 멈추고 판매처 이름·가진 골드·품목(아이콘·효과·값·남은 수·사기)을 보인다', () => {
    openCardAt('redPocha')
    expect(sfx.calls).toEqual(['appear', 'cardOpen'])
    expect(q('stage-shop-name').textContent).toBe('빨간포차')
    expect(q('stage-shop-gold').textContent).toContain('50')
    expect(q('stage-shop-item-fishcakeBroth')).not.toBeNull()
    const tteok = ITEM.spicyTteokbokki
    expect(q('stage-shop-effect-spicyTteokbokki').textContent).toBe(`공격력 ×${tteok.effect.value} · ${tteok.effect.durationMs / 1000}초`)
    expect(q('stage-shop-effect-fishcakeBroth').textContent).toBe(formatShopEffect(ITEM.fishcakeBroth.effect))
    expect(q('stage-shop-effect-fishcakeBroth').textContent).toMatch(/^초당 HP \+[\d.]+ · \d+초$/)
    expect(q('stage-shop-price-spicyTteokbokki').textContent).toBe(String(tteok.priceGold))
    expect(q('stage-shop-left-spicyTteokbokki').textContent).toBe(`남은 ${tteok.limitPerRun}/${tteok.limitPerRun}`)
    expect(q('stage-shop-buy-spicyTteokbokki').textContent).toBe('사기')
    // 버튼은 카드 동안 숨는다.
    expect(q('stage-shop-open')).toBeNull()
  })

  it('열리고 300ms 안의 누름은 조용히 무시하고, 그 뒤에는 한 번 누름 = 한 번 구매', () => {
    openCardAt('redPocha')
    sfx.calls.length = 0
    click(q('stage-shop-buy-spicyTteokbokki'))
    click(q('stage-shop-close'))
    click(q('stage-shop-backdrop'))
    expect(live().goldTotal).toBe(50)
    expect(live().pauseSource).toBe('shop')
    expect(q('stage-shop-reason-spicyTteokbokki').textContent).toBe('')
    expect(sfx.calls).toEqual([])
    tick(320)
    const tteok = ITEM.spicyTteokbokki
    const after = 50 - tteok.priceGold
    click(q('stage-shop-buy-spicyTteokbokki'))
    expect(live().goldTotal).toBe(after)
    expect(sfx.calls).toEqual(['buy'])
    expect(q('stage-shop-reason-spicyTteokbokki').textContent).toBe('매운 떡볶이 샀어요!')
    expect(q('stage-shop-left-spicyTteokbokki').textContent).toBe(`남은 ${tteok.limitPerRun - 1}/${tteok.limitPerRun}`)
    expect(q('stage-shop-gold').textContent).toContain(String(after))
    expect(getShopRunSpend(live().gameKey)).toBe(tteok.priceGold)
    // 두 번 누름(300ms 안)은 스토어가 조용히 거절 — 오류 문구 없음(소리는 cueShopPurchaseResult가 무음 처리).
    click(q('stage-shop-buy-spicyTteokbokki'))
    expect(live().goldTotal).toBe(after)
    expect(sfx.calls).toEqual(['buy', 'buyResult:double-tap'])
    expect(q('stage-shop-reason-spicyTteokbokki').textContent).toBe('매운 떡볶이 샀어요!')
    // 카드는 열린 채로 남는다.
    expect(live().pauseSource).toBe('shop')
  })

  it('닫기·✕·바깥 누르기로 닫히고 게임이 다시 돈다', () => {
    openCardAt('pharmacy')
    tick(320)
    click(q('stage-shop-close'))
    expect(live()).toMatchObject({ phase: 'playing', pauseSource: null, openShopId: null })
    expect(q('stage-shop-card')).toBeNull()
    expect(sfx.calls).toContain('close')
    // 같은 자리에 서 있으면 버튼이 바로 다시 보인다(카드는 다시 열리지 않는다).
    tick(100)
    expect(q('stage-shop-open')).not.toBeNull()
    click(q('stage-shop-open'))
    tick(320)
    click(q('stage-shop-x'))
    expect(live().phase).toBe('playing')
    click(q('stage-shop-open'))
    tick(320)
    click(q('stage-shop-backdrop'))
    expect(live().phase).toBe('playing')
    // 등장음은 처음 나타날 때 한 번 — 카드를 닫고 같은 자리에서 다시 보일 때는 울리지 않는다.
    expect(sfx.calls.filter((kind) => kind === 'appear')).toHaveLength(1)
    expect(sfx.calls.filter((kind) => kind === 'cardOpen')).toHaveLength(3)
  })

  it('누르는 순간 반경을 막 벗어났으면 거절음과 함께 버튼이 숨는다', () => {
    standAt('redPocha')
    renderHud(<LiveShopHud />)
    tick(400)
    standAt('redPocha', 1.2) // 반경 밖, 아직 여유 시간 안
    click(q('stage-shop-open'))
    expect(live().phase).toBe('playing')
    expect(sfx.calls).toEqual(['appear', 'openRefused'])
    expect(q('stage-shop-open')).toBeNull()
  })

  it('살 수 없는 품목은 회색 + 쉬운 말로 까닭(골드 부족·HP 가득·품절)', () => {
    const cheap = ITEM.yellowPotion
    const pricey = ITEM.orangePotion
    expect(pricey.priceGold).toBeGreaterThan(cheap.priceGold)
    // 노란 물약은 한도만큼 살 수 있고, 남은 골드로는 주황 물약을 못 산다.
    const gold = cheap.priceGold * cheap.limitPerRun + (pricey.priceGold - 1)
    act(() => useGameStore.setState((s) => ({ goldTotal: gold - cheap.priceGold * cheap.limitPerRun, player: { ...s.player, hp: 100, maxHp: 100 } })))
    openCardAt('pharmacy')
    tick(320)
    expect(q('stage-shop-item-orangePotion').dataset.canBuy).toBe('false')
    expect(q('stage-shop-reason-orangePotion').textContent).toBe('골드가 모자라요')
    expect(q('stage-shop-buy-orangePotion').textContent).toBe('골드 부족')
    expect(q('stage-shop-buy-orangePotion').getAttribute('aria-disabled')).toBe('true')
    expect(q('stage-shop-reason-redPotion').textContent).toBe('HP가 가득해요')
    expect(q('stage-shop-buy-redPotion').textContent).toBe('HP 가득')
    // 노란 물약을 한도까지 사면 품절.
    act(() => useGameStore.setState({ goldTotal: gold }))
    for (let i = 0; i < cheap.limitPerRun; i += 1) {
      click(q('stage-shop-buy-yellowPotion'))
      expect(q('stage-shop-reason-yellowPotion').textContent).toBe('노란 물약(자석) 샀어요!')
      tick(400)
    }
    expect(live().goldTotal).toBe(pricey.priceGold - 1)
    tick(1700) // 성공 문구가 사라진 뒤에는 까닭이 보인다
    expect(q('stage-shop-reason-yellowPotion').textContent).toBe('품절이에요')
    expect(q('stage-shop-buy-yellowPotion').textContent).toBe('품절')
    sfx.calls.length = 0
    click(q('stage-shop-buy-orangePotion'))
    expect(sfx.calls).toEqual(['refuse'])
    expect(live().goldTotal).toBe(pricey.priceGold - 1)
  })

  it('게스트는 「로그인하면 살 수 있어요」', () => {
    stage8({ qaSandboxRun: false })
    openCardAt('kingBungeoppang')
    expect(q('stage-shop-login').textContent).toBe('로그인하면 살 수 있어요')
    expect(q('stage-shop-buy-bungeoppang').textContent).toBe('로그인 필요')
  })

  it('세일 중에는 정가에 줄을 긋고 세일 값과 늘어난 한도를 보인다', () => {
    setClock(26_000) // 첫 세일 = 빨간포차 25~40초
    openCardAt('redPocha')
    // 화면은 스토어 선택자 값을 그대로 보인다(세일 값·늘어난 한도).
    const row = selectShopItems(live(), 'redPocha').find((item) => item.itemId === 'spicyTteokbokki')
    expect(row.onSale).toBe(true)
    expect(row.price).toBeLessThan(row.listPrice)
    expect(q('stage-shop-list-price-spicyTteokbokki').textContent).toBe(String(ITEM.spicyTteokbokki.priceGold))
    expect(q('stage-shop-price-spicyTteokbokki').textContent).toBe(`${row.listPrice}${row.price}세일`)
    expect(q('stage-shop-left-spicyTteokbokki').textContent).toBe(`남은 ${row.remaining}/${row.limit}`)
    expect(row.limit).toBe(ITEM.spicyTteokbokki.limitPerRun + SALE_EXTRA)
    tick(320)
    click(q('stage-shop-buy-spicyTteokbokki'))
    expect(live().goldTotal).toBe(50 - row.price)
  })

  it('en·ja에서도 판매처·품목 이름이 번역돼 나온다', () => {
    act(() => setLocale('en'))
    openCardAt('pharmacy')
    expect(q('stage-shop-name').textContent).toBe('JY Pharmacy')
    expect(q('stage-shop-item-bluePotion').textContent).toContain('Blue Potion (Speed)')
    act(() => setLocale('ja'))
    expect(q('stage-shop-name').textContent).toBe('JY薬局')
  })
})

describe('버프 아이콘 줄(기획 §5-4 HUD)', () => {
  it('능력치마다 하나, 남은 초가 줄고 5초 아래면 깜빡인다', () => {
    act(() => useGameStore.setState((s) => ({
      player: {
        ...s.player,
        buffs: [
          { itemId: 'orangePotion', stat: 'attack', value: 1.2, durationMs: 120_000, startedAtMs: 10_000, expiresAtMs: 130_000 },
          { itemId: 'spicyTteokbokki', stat: 'attack', value: 1.15, durationMs: 60_000, startedAtMs: 10_000, expiresAtMs: 70_000 },
          { itemId: 'bluePotion', stat: 'moveSpeed', value: 1.12, durationMs: 120_000, startedAtMs: -96_000, expiresAtMs: 17_000 },
        ],
      },
    })))
    renderHud(<BuffIconRow phase="playing" gameKey={live().gameKey} />)
    const row = q('stage-shop-buff-row')
    expect(row.children).toHaveLength(2)
    expect(q('stage-shop-buff-sec-attack').textContent).toBe('120')
    expect(q('stage-shop-buff-sec-moveSpeed').textContent).toBe('7')
    expect(q('stage-shop-buff-moveSpeed').dataset.blink).toBe('false')
    setRuntimeElapsedMs(12_500)
    tick(250)
    expect(q('stage-shop-buff-sec-attack').textContent).toBe('118')
    expect(q('stage-shop-buff-sec-moveSpeed').textContent).toBe('5')
    expect(q('stage-shop-buff-moveSpeed').dataset.blink).toBe('true')
    expect(q('stage-shop-buff-moveSpeed').className).toContain('stage-shop-buff-blink')
    setRuntimeElapsedMs(17_100)
    tick(250)
    expect(q('stage-shop-buff-moveSpeed')).toBeNull()
    expect(q('stage-shop-buff-attack')).not.toBeNull()
    expect(sfx.calls).toEqual([])
  })

  it('버프가 없으면 아무것도 그리지 않는다', () => {
    renderHud(<BuffIconRow phase="playing" gameKey={live().gameKey} />)
    expect(q('stage-shop-buff-row')).toBeNull()
  })
})

describe('반짝 세일 배너·셔터(기획 §6-1)', () => {
  it('예고·창 동안 가게 이름과 남은 초, 화면 밖이면 방향 화살표', () => {
    setClock(23_500)
    playerPos.set(0, 0, -20)
    renderHud(<StageShopNotices stageId="stage8" phase="playing" gameKey={live().gameKey} />)
    const banner = q('stage-shop-sale-banner')
    expect(banner.dataset.phase).toBe('warning')
    expect(banner.textContent).toContain('반짝 세일! 빨간포차 반값')
    expect(q('stage-shop-sale-count').textContent).toBe('2초 뒤 시작')
    // 빨간포차(1.85, −12.95)는 screenBounds(z −26~−14) 밖, 로사리 아래쪽 → ↓ 계열 화살표.
    expect(q('stage-shop-sale-arrow').textContent).toBe('↓')
    setClock(26_000)
    tick(100)
    expect(q('stage-shop-sale-banner').dataset.phase).toBe('active')
    expect(q('stage-shop-sale-count').textContent).toBe('14초 남음')
    Object.assign(screenBounds, { minX: -6, maxX: 6, minZ: -18, maxZ: -6 })
    tick(100)
    expect(q('stage-shop-sale-arrow')).toBeNull()
    setClock(41_000)
    tick(100)
    expect(q('stage-shop-sale-banner')).toBeNull()
    // 세일 종·끝 소리는 노점 컴포넌트가 낸다 — 배너는 소리를 내지 않는다.
    expect(sfx.calls).toEqual([])
  })

  it('마일스톤 토스트가 뜨면 배너는 잠깐 숨는다', () => {
    setClock(26_000)
    renderHud(<StageShopNotices stageId="stage8" phase="playing" gameKey={live().gameKey} deferBanner />)
    expect(q('stage-shop-sale-banner')).toBeNull()
  })

  it('205초에 셔터 한 줄을 잠깐 띄운다(판을 셔터 뒤에서 시작하면 띄우지 않는다)', () => {
    setClock(204_800)
    renderHud(<StageShopNotices stageId="stage8" phase="playing" gameKey={live().gameKey} />)
    expect(q('stage-shop-shutter')).toBeNull()
    setClock(205_100)
    tick(100)
    expect(q('stage-shop-shutter').textContent).toContain('가게들이 셔터를 내렸어요')
    tick(3000)
    expect(q('stage-shop-shutter')).toBeNull()
    expect(sfx.calls).toEqual([])
  })
})

describe('스테이지 1~7은 그대로', () => {
  // 스3·스6은 붕어빵 리어카 판매처 하나가 있다(기획 §12, lib/classicCartStalls.js) — 아래 '붕어빵 리어카' 묶음에서 본다.
  const allLiveStages = Object.keys(STAGE_CONFIGS).filter((id) => /^stage[1-7]$/.test(id))
  const liveStages = allLiveStages.filter((id) => id !== 'stage3' && id !== 'stage6')

  it('상점 판정이 스8과 스3·스6 리어카에만 있다', () => {
    expect(allLiveStages).toHaveLength(7)
    for (const id of liveStages) expect(hasStageShops(id)).toBe(false)
    expect(hasStageShops('stage3')).toBe(true)
    expect(hasStageShops('stage6')).toBe(true)
    expect(hasStageShops('stage8')).toBe(true)
  })

  it.each(liveStages)('%s: HUD에 상점 버튼·카드·버프 줄·세일 배너가 하나도 없다', (stageId) => {
    standAt('redPocha')
    setClock(26_000)
    act(() => useGameStore.setState((s) => ({
      currentStageId: stageId,
      phase: 'playing',
      player: { ...s.player, buffs: [{ itemId: 'orangePotion', stat: 'attack', value: 1.2, durationMs: 120_000, startedAtMs: 10_000, expiresAtMs: 130_000 }] },
    })))
    act(() => root.render(<HUD onGoToTitle={() => {}} onOpenCoinShop={() => {}} />))
    tick(1000)
    expect(container.querySelector('[data-testid^="stage-shop"]')).toBeNull()
    expect(container.querySelector('[data-testid="result-shop-spent"]')).toBeNull()
  })

  it.each(liveStages)('%s: StageShopHud를 직접 붙여도 아무것도 그리지 않는다', (stageId) => {
    renderHud(<StageShopHud stageId={stageId} phase="playing" gameKey={0} />)
    expect(container.innerHTML).toBe('')
  })
})

describe('스3·스6 붕어빵 리어카(기획 §12) — 스8 상점 UI 그대로', () => {
  it.each(['stage3', 'stage6'])('%s: 카운터에 서면 상점 버튼이 뜨고 카드가 리어카 값으로 판다, 205초 뒤 닫힘', (stageId) => {
    const seller = getStageShopSeller(stageId, 'bungeoppangCart')
    act(() => useGameStore.setState((s) => ({
      currentStageId: stageId, phase: 'playing', pauseSource: null, qaSandboxRun: true, goldTotal: 50, openShopId: null,
      shopPurchases: [], brokenStallIds: [], ragingVendorStallIds: [], player: { ...s.player, hp: 60, maxHp: 100, buffs: [] },
    })))
    playerPos.set(seller.position.x, 0, seller.position.z)
    setClock(26_000)
    renderHud(<LiveShopHud />)
    tick(SHOP_BUTTON_DWELL_MS + 100)
    click(q('stage-shop-open'))
    expect(live()).toMatchObject({ phase: 'paused', pauseSource: 'shop', openShopId: 'bungeoppangCart' })
    const rows = selectShopItems(live(), 'bungeoppangCart')
    expect(rows.map((r) => r.itemId)).toEqual([...seller.itemIds])
    for (const r of rows) expect([r.price, r.limit, r.onSale], r.itemId).toEqual([seller.items[r.itemId].priceGold, seller.items[r.itemId].limitPerRun, false])
    // 산다: 리어카 값·효과(HP +24 · 4골드) — 스8 STAGE_SHOP_ITEMS 값(HP +20)이 아니다.
    tick(400)
    const bun = seller.items.bungeoppang
    let bought
    act(() => { bought = live().purchaseShopItem('bungeoppangCart', 'bungeoppang') })
    expect(bought).toMatchObject({ ok: true })
    expect(live().goldTotal).toBe(50 - bun.priceGold)
    expect(live().player.hp).toBe(60 + bun.effect.hp)
    act(() => useGameStore.setState({ phase: 'playing', pauseSource: null, openShopId: null }))
    setClock(205_000)
    expect(selectShopItems(live(), 'bungeoppangCart').every((r) => !r.canBuy)).toBe(true)
  })

  it.each(['stage3', 'stage6'])('%s: 205초 알림은 리어카 문구(스8 「가게들이 셔터를 내렸어요」가 아님)', (stageId) => {
    act(() => useGameStore.setState({ currentStageId: stageId, phase: 'playing', pauseSource: null, openShopId: null }))
    setClock(204_800)
    renderHud(<StageShopNotices stageId={stageId} phase="playing" gameKey={live().gameKey} />)
    expect(q('stage-shop-shutter')).toBeNull()
    setClock(205_100)
    tick(100)
    expect(q('stage-shop-shutter').textContent).toContain('리어카가 덮개를 내렸어요')
    expect(q('stage-shop-shutter').textContent).not.toContain('셔터')
  })
})

describe('HUD 안에서(스8)', () => {
  it('카드가 열려 있는 동안 일시정지 메뉴·일시정지 버튼이 없고, ESC/P는 카드를 닫는다', () => {
    standAt('stationery')
    act(() => root.render(<HUD onGoToTitle={() => {}} onOpenCoinShop={() => {}} />))
    tick(400)
    expect(q('bottom-right-pause')).not.toBeNull()
    click(q('stage-shop-open'))
    expect(live().pauseSource).toBe('shop')
    expect(q('stage-shop-card')).not.toBeNull()
    expect(container.querySelector('.hud-pause-panel')).toBeNull()
    expect(q('bottom-right-pause')).toBeNull()
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape' })) })
    expect(live()).toMatchObject({ phase: 'playing', pauseSource: null, openShopId: null })
    expect(container.querySelector('.hud-pause-panel')).toBeNull()
    tick(100)
    click(q('stage-shop-open'))
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', code: 'KeyP' })) })
    expect(live()).toMatchObject({ phase: 'playing', pauseSource: null, openShopId: null })
    // 카드가 없을 때 P는 예전처럼 일시정지 메뉴를 연다.
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', code: 'KeyP' })) })
    expect(live().pauseSource).toBe('manual')
    expect(container.querySelector('.hud-pause-panel')).not.toBeNull()
  })
})
