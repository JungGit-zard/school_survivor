// @vitest-environment jsdom
import { getMatildaKissStage } from '../lib/matildaKissDeath.js'
import { seedStageEntryForTests } from '../../test/progressTransactionClient.js'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HUD, {
  UpgradeIcon,
  UPGRADES,
  getNextUnlockPreview,
  getUpgradeChoiceDesc,
  getUpgradeChoiceLabel,
  getWeaponUpgradeIconSrc,
  enforceSafeLevelupChoice,
  isSafeLevelupChoiceKey,
  limitDuplicateWeaponUpgradeOptions,
  limitPencilUpgradeOptions,
} from './HUD.jsx'
import { WEAPON_CATALOG, isStarter } from '../lib/weaponCatalog.js'
import { useGameStore } from '../store/useGameStore.js'
import { _resetForTests as resetWeaponUnlocks, setUnlocked } from '../lib/weaponUnlocks.js'
import { load as loadPlayerRecords } from '../lib/playerRecords.js'
import { buildLocalPlayerRankingEntry } from '../lib/userRanking.js'
import { DEFAULT_STAGE_BOSS_PREVIEW, saveStudioTunings } from '../lib/graphicsStudioConfig.js'
import { getStageConfig } from '../lib/stageConfig.js'
import { STAGE4_SPAWN_TELEGRAPHS } from '../lib/waveTimelines.js'
import { STAGE4_BURST_EVENTS } from '../lib/burstEvents.js'
import { _seedHydratedFirebaseProgressForTests } from '../lib/firebaseProgress.js'
import { hydrateFirebaseStudio, setFirebaseStudioUser } from '../lib/firebaseStudio.js'
import { blockFirebaseStudioRuntime } from '../lib/studioRuntimeState.js'
import { MATILDA_DIALOGUE_MS } from '../lib/matildaEntryGrace.js'
import { getDialogueText } from '../dialogues/dialogueStore.js'
import { clearPortalTarget, playerPos, publishPortalTarget } from '../lib/refs.js'
import { setLocale } from '../lib/i18n.js'
import { setScientificNotation } from '../lib/numberFormat.js'
import { getRankingScore } from '../lib/rankingScorePolicy.js'
import { subscribeSfx } from '../lib/sfxEvents.js'
import { resetCriticalScreenShakeForTest, subscribeWholeScreenCriticalShake } from '../lib/criticalScreenShake.js'
import { UPGRADE_EFFECTS, applyChibikoAllWeaponBoost, applyUpgradeToWeapon, isUpgradeAvailable } from '../lib/upgrades.js'
import { applyWeaponPermanentUpgradesToBaseWeapon, getChibikoAllWeaponBoost } from '../lib/weaponPermanentUpgrades.js'
import { installProgressTransactionTestClient } from '../../test/progressTransactionClient.js'

const TEST_STUDIO_USER = { uid: 'hud-test-user' }
const EMPTY_STUDIO_SNAPSHOT = {
  schemaVersion: 1,
  revision: 1,
  updatedAt: '2026-07-18T00:00:00.000Z',
  datasets: {
    tunings: {},
    sfxTunings: {},
    stageBossPreview: DEFAULT_STAGE_BOSS_PREVIEW,
    decals: {},
    propPlacements: { stage1: null, stage2: [], stage3: null },
  },
}

let progressFixtureId = 0
beforeEach(async () => {
  _seedHydratedFirebaseProgressForTests({ uid: `hud-progress-${++progressFixtureId}` })
  installProgressTransactionTestClient()
  setFirebaseStudioUser(TEST_STUDIO_USER)
  await hydrateFirebaseStudio({
    user: TEST_STUDIO_USER,
    client: { load: vi.fn().mockResolvedValue(EMPTY_STUDIO_SNAPSHOT) },
  })
})

afterEach(() => {
  vi.useRealTimers()
  _seedHydratedFirebaseProgressForTests()
  useGameStore.getState().resetGame()
  resetWeaponUnlocks()
  setLocale('ko')
  setFirebaseStudioUser(null)
  blockFirebaseStudioRuntime()
  clearPortalTarget()
  playerPos.set(0, 0, 0)
})

describe('portal direction objective', () => {
  it('shows a low-frequency visual objective only while an active portal is playable', () => {
    vi.useFakeTimers()
    useGameStore.getState().resetGame('stage1')
    playerPos.set(0, 0, 0)
    publishPortalTarget(0, -1.5)
    useGameStore.setState({ phase: 'playing', escapePortalActive: true })
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      const objective = container.querySelector('[data-testid="portal-objective"]')
      expect(objective?.textContent).toBe('탈출구 ↑ 2zm')
      expect(objective?.getAttribute('aria-hidden')).toBe('true')
      expect(objective?.style.bottom).toBe('102px')
      const status = container.querySelector('[role="status"][aria-label="탈출구로 이동"]')
      expect(status?.getAttribute('aria-label')).toBe('탈출구로 이동')
      expect(status?.textContent).toBe('탈출구로 이동')

      act(() => {
        useGameStore.setState({ phase: 'paused' })
      })
      expect(container.querySelector('[data-testid="portal-objective"]')).toBeNull()
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })
})

describe('persistent player level label', () => {
  it('keeps the current level at the left end of the XP row and updates immediately', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState((state) => ({ player: { ...state.player, level: 7 } }))
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      const levelLabel = container.querySelector('[data-testid="player-level-label"]')
      const xpRow = container.querySelector('[data-testid="hud-xp-row"]')
      const xpBar = container.querySelector('[data-testid="player-xp-bar"]')
      expect(levelLabel?.textContent).toBe('Lv.7')
      expect(levelLabel?.parentElement).toBe(xpRow)
      expect(levelLabel?.nextElementSibling).toBe(xpBar)
      expect(levelLabel?.style.position).toBe('')

      act(() => {
        useGameStore.setState((state) => ({ player: { ...state.player, level: 8 } }))
      })
      expect(container.querySelector('[data-testid="player-level-label"]')?.textContent).toBe('Lv.8')
    } finally {
      act(() => { root.unmount() })
    }
  })
})

describe('bottom-right pause control', () => {
  it('keeps mobile bottom HUD lanes separated by safe-area variables', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ phase: 'playing' })
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      const score = container.querySelector('[data-testid="live-score"]')
      const hp = container.querySelector('[data-testid="hud-hp-row"]')
      const weaponBar = container.querySelector('[data-testid="weapon-icon-bar"]')

      // 점수는 상단 띠 안에 있고 스스로 자리를 잡지 않는다.
      expect(score?.closest('[data-testid="hud-header"]')).not.toBeNull()
      expect(score?.style.position).toBe('')
      expect(hp?.style.bottom).toBe('var(--hud-hp-bottom)')
      expect(hp?.style.getPropertyValue('--hud-hp-bottom')).toBe('calc(16px + env(safe-area-inset-bottom, 0px))')
      expect(weaponBar?.style.bottom).toBe('var(--hud-weapon-bottom)')
      expect(weaponBar?.style.getPropertyValue('--hud-weapon-bottom')).toBe('calc(46px + env(safe-area-inset-bottom, 0px))')
    } finally {
      act(() => { root.unmount() })
    }
  })

  it('switches the level-up choices to a 2x2 mobile grid with clamped Korean copy', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ phase: 'levelup' })
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      const choiceGrid = container.querySelector('[data-testid="levelup-upgrade-choices"]')
      const injectedCss = document.getElementById('hud-keyframes')?.textContent ?? ''

      expect(choiceGrid?.className).toBe('levelup-upgrade-choices')
      expect(choiceGrid?.style.gridTemplateColumns).toBe('repeat(4, minmax(0, 1fr))')
      // Frame-based (HUD root is the container), so a ~202px landscape frame also gets 2 columns.
      expect(container.firstElementChild.style.containerType).toBe('size')
      expect(injectedCss).toContain('@container (max-width:520px)')
      expect(injectedCss).not.toContain('@media (max-width:520px)')
      expect(injectedCss).toContain('.levelup-upgrade-choices { grid-template-columns:repeat(2, minmax(0, 1fr)) !important; }')
      expect(injectedCss).toContain('-webkit-line-clamp:2')
      expect(injectedCss).toContain('-webkit-line-clamp:3')
    } finally {
      act(() => { root.unmount() })
    }
  })

  it('moves only pause to the safe bottom-right while keeping the quest bag in the top-left controls', () => {

    useGameStore.setState({ phase: 'playing' })
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      const pause = container.querySelector('[data-testid="bottom-right-pause"]')
      const topLeftControls = container.querySelector('[data-testid="top-left-controls"]')
      expect(pause?.style.right).toBe('var(--hud-safe-right)')
      expect(pause?.style.bottom).toBe('var(--hud-pause-bottom)')
      expect(pause?.style.getPropertyValue('--hud-safe-right')).toBe('max(14px, env(safe-area-inset-right, 0px))')
      expect(pause?.style.getPropertyValue('--hud-pause-bottom')).toBe('calc(100px + env(safe-area-inset-bottom, 0px))')
      expect(topLeftControls?.contains(pause)).toBe(false)
      expect(topLeftControls?.querySelector('.hud-quest-bag-button')).not.toBeNull()

      act(() => pause.click())
      expect(useGameStore.getState().phase).toBe('paused')
      expect(pause.getAttribute('aria-label')).toBe('게임 재개')
    } finally {
      act(() => { root.unmount() })
    }
  })
})

describe('student dialogue IDs', () => {
  it('renders the resolved known text and never renders an unknown raw ID', () => {
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        useGameStore.getState().openStudentDialogue('quest.stage1-talk-book.start')
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })
      expect(container.textContent).toContain(getDialogueText('quest.stage1-talk-book.start'))

      act(() => {
        useGameStore.getState().closeStudentDialogue()
        useGameStore.getState().openStudentDialogue('missing.dialogue.id')
      })
      expect(container.textContent).not.toContain('missing.dialogue.id')
    } finally {
      act(() => { root.unmount() })
    }
  })

  it('renders the laid student profile image above the game canvas layer', () => {
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        useGameStore.getState().openStudentDialogue('quest.stage1-talk-book.start', null, { subjectType: 'student' })
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      const portrait = container.querySelector('[data-testid="student-dialogue-catcher"] img')
      expect(portrait).not.toBeNull()
      expect(portrait.getAttribute('src')).toContain('laid_man')
      expect(container.firstElementChild.style.zIndex).toBe('10')
    } finally {
      act(() => { root.unmount() })
    }
  })

  it('shows a started quest with the giver profile and short direct action notice, then dismisses on tap', () => {
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        useGameStore.setState({ phase: 'playing', questToast: { type: 'started', questId: 'stage1-talk-book' } })
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      const popup = container.querySelector('[data-testid="quest-start-popup"]')
      expect(popup).not.toBeNull()
      expect(popup.querySelector('[data-testid="quest-giver-profile"]')?.getAttribute('src')).toContain('laid_man')
      expect(popup.querySelector('[data-testid="quest-reward"]')).not.toBeNull()
      expect(popup.textContent).toContain('다음 행동')
      expect(popup.style.background).toContain('rgb(47, 52, 64)')
      expect(popup.style.color).toBe('rgb(255, 243, 214)')

      act(() => {
        popup.dispatchEvent(new Event('pointerdown', { bubbles: true }))
      })
      expect(container.querySelector('[data-testid="quest-start-popup"]')).toBeNull()
    } finally {
      act(() => { root.unmount() })
    }
  })

  it('shows a quest item acquisition popup for 1000ms without auto-opening the quest inventory', () => {
    vi.useFakeTimers()
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        useGameStore.setState({ phase: 'playing', questToast: { type: 'item', questId: 'stage1-talk-book' } })
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      const popup = container.querySelector('[data-testid="quest-item-popup"]')
      expect(popup).not.toBeNull()
      expect(popup.textContent).toContain('퀘스트 아이템 획득: 말빨기술책')
      expect(popup.querySelector('svg')).not.toBeNull()

      act(() => {
        vi.advanceTimersByTime(999)
      })
      expect(container.querySelector('[data-testid="quest-item-popup"]')).not.toBeNull()
      expect(useGameStore.getState()).toMatchObject({ phase: 'playing', pauseSource: null })
      expect(container.querySelector('#quest-inventory-panel')).toBeNull()

      act(() => {
        vi.advanceTimersByTime(1)
      })

      expect(container.querySelector('[data-testid="quest-item-popup"]')).toBeNull()
      expect(useGameStore.getState()).toMatchObject({ phase: 'playing', pauseSource: null })
      expect(container.querySelector('#quest-inventory-panel')).toBeNull()

      const questBagButton = container.querySelector('.hud-quest-bag-button')
      expect(questBagButton).not.toBeNull()
      act(() => {
        questBagButton.click()
      })
      expect(useGameStore.getState()).toMatchObject({ phase: 'paused', pauseSource: 'quest' })
      expect(container.querySelector('#quest-inventory-panel')).not.toBeNull()
    } finally {
      act(() => { root.unmount() })
    }
  })
})

describe('active weapon HUD icons', () => {
  it('renders the active weapon image above the game canvas layer', () => {
    useGameStore.getState().resetGame('stage1')
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      const icon = container.querySelector('img[src*="01_wea_pencil"]')
      expect(icon).not.toBeNull()
      expect(container.firstElementChild.style.zIndex).toBe('10')
    } finally {
      act(() => { root.unmount() })
    }
  })
})

describe('upgrade choice filtering', () => {
  it('커터칼 피해 카드는 고정 수치 대신 현재 피해의 40% 증가로 표시한다', () => {
    const weapons = { boxCutter: { level: 1, damage: 72 } }
    const damageCard = UPGRADES.find((option) => option.key === 'boxCutterDamage')
    const powerCard = UPGRADES.find((option) => option.key === 'boxCutterPower')
    const bikittyDamageCard = UPGRADES.find((option) => option.key === 'bikittyCutterDamage')
    const bikittyPowerCard = UPGRADES.find((option) => option.key === 'bikittyCutterPower')

    expect(getUpgradeChoiceLabel(damageCard, weapons)).toBe('커터칼 피해 +40% (Lv2)')
    expect(getUpgradeChoiceLabel(powerCard, weapons)).toBe('커터칼 위력 +40% (Lv2)')
    expect(getUpgradeChoiceLabel(bikittyDamageCard, { bikittyCutter: { level: 1, damage: 54 } })).toBe('바이키티 피해 +15% (Lv2)')
    expect(getUpgradeChoiceLabel(bikittyPowerCard, { bikittyCutter: { level: 1, damage: 54 } })).toBe('바이키티 위력 +15% (Lv2)')
  })

  it('labels run weapon acquisition as 획득, not account 해금', () => {
    expect(getUpgradeChoiceLabel({ key: 'acquireBag' })).toContain('획득')
    expect(getUpgradeChoiceLabel({ key: 'acquireChibiko' })).toBe('치비코 획득')
    expect(getUpgradeChoiceLabel({ key: 'acquireSharkMissile' })).toBe('상어미사일 획득')
    expect(getUpgradeChoiceLabel({ key: 'acquireCompassBlade' })).toBe('오리요강 획득')
    expect(getUpgradeChoiceLabel({ key: 'compassBladeCount', label: '오리요강 개수 +1' })).toBe('오리요강 개수 +1')
    expect(getUpgradeChoiceDesc({ key: 'compassBladeDamage', desc: '회전 오리요강 피해 증가' })).toBe('회전 오리요강 피해 증가')
    expect(getUpgradeChoiceDesc({ key: 'acquireBell', desc: '벨 스킬 해금' })).toBe('벨 스킬 획득')
  })

  it('카드에 적힌 최대치는 한 판에서 실제로 닿는 값이다 (ko·en·ja)', () => {
    // 카드는 무기 레벨마다 정해진 한 장씩만 뜬다. 영구 강화 Lv10과 치비코 응원까지 다 모은 판의 마지막 값과 견준다.
    const finished = (id) => {
      const cards = UPGRADES.filter(({ key }) => UPGRADE_EFFECTS[key].weapon === id && UPGRADE_EFFECTS[key].kind !== 'acquire')
      let weapon = { ...applyWeaponPermanentUpgradesToBaseWeapon(id, WEAPON_CATALOG[id].base, 10), active: true, level: 1 }
      while (weapon.level < 5) {
        const owned = { [id]: weapon }
        const [card] = limitDuplicateWeaponUpgradeOptions(cards.filter(({ key }) => isUpgradeAvailable(UPGRADE_EFFECTS[key], 50, owned)), owned)
        weapon = applyUpgradeToWeapon(weapon, UPGRADE_EFFECTS[card.key])
      }
      return applyChibikoAllWeaponBoost(weapon, getChibikoAllWeaponBoost(10))
    }
    const wrong = []
    let checked = 0
    for (const locale of ['ko', 'en', 'ja']) {
      setLocale(locale)
      for (const option of UPGRADES) {
        const effect = UPGRADE_EFFECTS[option.key]
        const max = getUpgradeChoiceDesc(option)?.match(/(?:최대|max|最大) ?(\d+(?:\.\d+)?)/)?.[1]
        if (!max || !effect.weapon || effect.kind === 'acquire') continue
        checked += 1
        const stat = effect.weapon === 'onigiri' ? 'bounces' : effect.stat
        const reached = finished(effect.weapon)[stat] / (stat.endsWith('Ms') ? 1000 : 1)
        if (Number(max) !== Math.round(reached * 10) / 10) wrong.push(`${locale} ${option.key}: 글 ${max}, 실제 ${reached}`)
      }
    }
    expect(wrong).toEqual([])
    expect(checked).toBe(12 * 3)
  })

  it('translates Hanako upgrade copy through the locale dictionaries', () => {
    const option = {
      key: 'acquireHanako',
      label: '하나코 해금',
      desc: '치비코를 획득해야 등장; 20초마다 주인공 최대 체력의 5% 회복',
    }

    setLocale('en')
    expect(getUpgradeChoiceLabel(option)).toBe('Acquire Hanako')
    expect(getUpgradeChoiceDesc(option)).toBe('Needs Chibiko · every 20s heals 15% of lost HP · crit damage +10%')

    setLocale('ja')
    expect(getUpgradeChoiceLabel(option)).toBe('ハナコ 獲得')
    expect(getUpgradeChoiceDesc(option)).toBe('チビコが必要・20秒ごとに失った体力の15%回復・クリティカル威力 +10%')
  })

  it('shows the box cutter crit card as +4% in every shipped locale', () => {
    const option = {
      key: 'boxCutterCrit',
      label: '커터칼 치명타 강화',
      desc: '치명타 확률 +4% (치명타 피해는 150% 고정)',
    }

    expect(getUpgradeChoiceDesc(option)).toBe('치명타 확률 +4% (치명타 피해는 150% 고정)')
    setLocale('en')
    expect(getUpgradeChoiceDesc(option)).toBe('Crit chance +4% (crits deal 150%)')
    setLocale('ja')
    expect(getUpgradeChoiceDesc(option)).toBe('クリティカル率 +4%（威力は基本150%）')
  })

  it('limits pencil upgrade options to one card', () => {
    const options = [
      { key: 'pencilDamage' },
      { key: 'pencilCount' },
      { key: 'pencilPierce' },
      { key: 'acquireBag' },
      { key: 'maxHealth' },
    ]

    const filtered = limitPencilUpgradeOptions(options, () => 0.4)
    const pencilCount = filtered.filter((option) => option.key.startsWith('pencil')).length

    expect(pencilCount).toBe(1)
    expect(filtered.map((option) => option.key)).toContain('acquireBag')
    expect(filtered.map((option) => option.key)).toContain('maxHealth')
  })

  it('limits every weapon to one card in the four upgrade choices', () => {
    const options = [
      { key: 'umbrellaDamage' },
      { key: 'umbrellaRadius' },
      { key: 'onigiiriDamage' },
      { key: 'onigiiriBounce' },
      { key: 'maxHealth' },
    ]

    // 레벨 2 → 그룹의 두 번째 카드(umbrellaRadius, onigiiriBounce)
    const filtered = limitDuplicateWeaponUpgradeOptions(options, { umbrellaGuard: { level: 2 }, onigiri: { level: 2 } })
    const umbrellaCount = filtered.filter((option) => option.key.startsWith('umbrella')).length
    const onigiriCount = filtered.filter((option) => option.key.startsWith('onigiiri')).length

    expect(umbrellaCount).toBe(1)
    expect(onigiriCount).toBe(1)
    expect(filtered.map((option) => option.key)).toEqual(['umbrellaRadius', 'onigiiriBounce', 'maxHealth'])
  })


  it('rotates same-weapon upgrade cards by weapon level instead of always the first card', () => {
    // 회귀(balanceqa 2026-10-31): 예전엔 기본값 () => 0이라 무기마다 첫 강화 카드만 나왔다(연필은 데미지만).
    // Math.random을 쓰면 같은 화면에서 weapons가 바뀔 때 카드가 재셔플되므로, 무기 레벨로 결정적으로 돌린다.
    const options = ['pencilDamage', 'pencilCount', 'pencilPower', 'pencilPierce'].map((key) => UPGRADES.find((upgrade) => upgrade.key === key))
    expect(options.every(Boolean)).toBe(true)
    const pick = (level) => limitDuplicateWeaponUpgradeOptions(options, { pencilThrow: { level } }).map((option) => option.key)

    expect(pick(1)).toEqual(['pencilDamage'])
    expect(pick(2)).toEqual(['pencilCount'])
    expect(pick(5)).toEqual(['pencilDamage'])
    expect(limitDuplicateWeaponUpgradeOptions(options).map((option) => option.key)).toEqual(['pencilDamage'])
  })

  it('guarantees at least one safe level-up choice once eight weapons are owned', () => {
    const weapons = buildWeaponsWithStarterWeaponsOwned()
    for (const id of ['scienceFlask', 'bell', 'stunGun', 'onigiri']) {
      weapons[id] = { ...weapons[id], active: true, level: 1 }
    }
    for (const id of ['pencilThrow', 'schoolBag', 'boxCutter', 'tumbler']) {
      weapons[id] = { ...weapons[id], active: true, level: id === 'pencilThrow' ? 5 : 1 }
    }

    const choiceKeys = ['acquireMissile', 'acquireStarlink', 'acquireUmbrella', 'acquireEraserBomb']
    const safe = enforceSafeLevelupChoice(choiceKeys, [...choiceKeys, 'boxCutterDamage', 'maxHealth'], weapons)

    expect(safe).toHaveLength(4)
    expect(safe.some((key) => isSafeLevelupChoiceKey(key, weapons))).toBe(true)
    expect(safe).toEqual(expect.arrayContaining(['boxCutterDamage']))
  })

  it('does not preview account-locked weapons as next run cards', () => {
    const weapons = buildWeaponsWithStarterWeaponsOwned()

    expect(getNextUnlockPreview('gameover', weapons)).toBeNull()

    setUnlocked('guidedMissile')

    expect(getNextUnlockPreview('gameover', weapons)).toMatchObject({
      weapon: 'guidedMissile',
      minLevel: 4,
    })
  })
})

function buildWeaponsWithStarterWeaponsOwned() {
  const weapons = {}
  for (const [id, entry] of Object.entries(WEAPON_CATALOG)) {
    weapons[id] = {
      ...entry.base,
      label: entry.label,
      active: isStarter(id),
      level: isStarter(id) ? 1 : 0,
    }
  }
  return weapons
}

describe('weapon upgrade icon assets', () => {
  it('maps every weapon upgrade icon type to an image asset', () => {
    const weaponIconTypes = [
      'pencil',
      'ruler',
      'boxCutter',
      'tumbler',
      'flask',
      'bell',
      'stun',
      'onigiri',
      'miniRosari',
      'missile',
      'starlink',
      'compassBlade',
      'umbrella',
      'eraser',
      'chibiko',
      'hanako',
      'sharkMissile',
      'lantern',
    ]

    for (const type of weaponIconTypes) {
      expect(getWeaponUpgradeIconSrc(type), `${type} icon`).toMatch(/wea_|weapon_icon|^data:image\//)
    }
    expect(getWeaponUpgradeIconSrc('lantern')).toContain('16_wea_lantern.webp')
  })

  it('leaves non-weapon upgrade icons on the fallback UI path', () => {
    expect(getWeaponUpgradeIconSrc('speed')).toBeNull()
    expect(getWeaponUpgradeIconSrc('health')).toBeNull()
  })

  it('falls back to the drawn weapon icon when an image asset fails to load', () => {
    const container = document.createElement('div')
    const root = createRoot(container)

    act(() => {
      root.render(<UpgradeIcon type="pencil" />)
    })

    const image = container.querySelector('img')
    expect(image).not.toBeNull()

    act(() => {
      image.dispatchEvent(new Event('error', { bubbles: true }))
    })

    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('[data-upgrade-fallback-icon="pencil"]')).not.toBeNull()

    act(() => {
      root.unmount()
    })
  })

  it('keeps the extra-battery weapon icon visible while Firebase Studio is blocked', () => {
    blockFirebaseStudioRuntime()
    const container = document.createElement('div')
    const root = createRoot(container)
    act(() => root.render(<UpgradeIcon type="missile" />))
    expect(container.querySelector('img')?.getAttribute('src')).toContain('08_wea_extrabattery.png.webp')
    act(() => root.unmount())
  })

  it('applies Graphics Studio tuning to the image-only extra battery icon', () => {
    saveStudioTunings({
      'weapon-extra-battery': {
        scale: 1.4,
        scaleX: 1.2,
        scaleY: 0.8,
        rotationZ: 25,
        brightness: 1.25,
        saturation: 1.35,
      },
    })

    const container = document.createElement('div')
    const root = createRoot(container)

    act(() => {
      root.render(<UpgradeIcon type="missile" />)
    })

    const image = container.querySelector('img')
    expect(image.style.transform).toContain('scale(1.68, 1.12)')
    expect(image.style.transform).toContain('rotateZ(25deg)')
    expect(image.style.filter).toContain('brightness(1.25)')
    expect(image.style.filter).toContain('saturate(1.35)')

    act(() => {
      root.unmount()
    })
  })
})

describe('gameover presentation', () => {
  it('runs a one-second grayscale transition before showing the result popup', () => {
    vi.useFakeTimers()
    useGameStore.getState().resetGame()
    useGameStore.setState({
      phase: 'gameover',
      elapsedMs: 65_000,
      goldSession: 7,
      goldTotal: 19,
    })

    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      expect(container.querySelector('[data-testid="gameover-grayscale-transition"]')).not.toBeNull()
      expect(container.querySelector('[data-testid="gameover-result-overlay"]')).toBeNull()
      expect(container.textContent).not.toContain('GAME OVER')

      act(() => {
        vi.advanceTimersByTime(999)
      })

      expect(container.querySelector('[data-testid="gameover-result-overlay"]')).toBeNull()
      expect(container.textContent).not.toContain('GAME OVER')

      act(() => {
        vi.advanceTimersByTime(1)
      })

      expect(container.querySelector('[data-testid="gameover-result-overlay"]')).not.toBeNull()
      expect(container.textContent).toContain('GAME OVER')
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })

  it('shows an already-confirmed game over result immediately after the coin-shop return', () => {
    vi.useFakeTimers()
    useGameStore.getState().resetGame()
    useGameStore.setState({
      phase: 'gameover',
      elapsedMs: 65_000,
      goldSession: 7,
      goldTotal: 19,
    })

    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(
          <React.StrictMode>
            <HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} showGameoverResultImmediately />
          </React.StrictMode>,
        )
      })

      expect(container.querySelector('[data-testid="gameover-result-overlay"]')).not.toBeNull()
      expect(container.textContent).toContain('GAME OVER')

      act(() => {
        useGameStore.setState({ phase: 'playing' })
      })
      expect(container.querySelector('[data-testid="gameover-result-overlay"]')).toBeNull()

      act(() => {
        useGameStore.setState({ phase: 'gameover' })
      })
      expect(container.querySelector('[data-testid="gameover-result-overlay"]')).toBeNull()

      act(() => {
        vi.advanceTimersByTime(1_000)
      })
      expect(container.querySelector('[data-testid="gameover-result-overlay"]')).not.toBeNull()
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })

  it('returns a confirmed Matilda game over directly to its result popup without replaying the death presentation', () => {
    vi.useFakeTimers()
    seedStageEntryForTests('stage3'); useGameStore.getState().resetGame('stage3')
    useGameStore.setState({
      phase: 'gameover',
      deathCause: 'matilda',
      elapsedMs: 65_000,
      goldSession: 7,
      goldTotal: 19,
    })

    const sfxIds = []
    const shakes = []
    const unsubscribeSfx = subscribeSfx((event) => sfxIds.push(event.id))
    const unsubscribeShake = subscribeWholeScreenCriticalShake((event) => shakes.push(event))
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} showGameoverResultImmediately />)
      })

      expect(container.querySelector('[data-testid="gameover-result-overlay"]')).not.toBeNull()
      expect(container.querySelector('[data-testid="matilda-dialogue"]')).toBeNull()

      act(() => {
        vi.advanceTimersByTime(1_000)
      })

      expect(sfxIds).not.toContain('matildaDeath')
      expect(shakes).toHaveLength(0)
      expect(container.querySelector('[data-testid="gameover-grayscale-transition"]')).toBeNull()
    } finally {
      act(() => {
        root.unmount()
      })
      unsubscribeSfx()
      unsubscribeShake()
    }
  })
})

describe('level-up upgrade layout', () => {
  it('marks only cards for already-owned weapons with a small owned badge on the icon', () => {
    useGameStore.getState().resetGame('stage1')
    setUnlocked('scienceFlask')
    const activeWeaponIds = new Set(['pencilThrow', 'schoolBag', 'boxCutter', 'tumbler', 'bell', 'stunGun', 'onigiri', 'guidedMissile', 'sharkMissile', 'chibiko'])
    useGameStore.setState((state) => ({
      phase: 'levelup',
      pendingLevelUps: 1,
      player: { ...state.player, level: 8 },
      levelUpChoiceSerial: state.levelUpChoiceSerial + 1,
      pendingGuaranteedUpgradeChoiceKeys: ['bagDamage'],
      weapons: Object.fromEntries(Object.entries(state.weapons).map(([id, weapon]) => [
        id,
        activeWeaponIds.has(id) ? { ...weapon, active: true, level: 1 } : weapon,
      ])),
    }))
    const container = document.createElement('div')
    const root = createRoot(container)
    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })
      const cards = [...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
      const newWeaponCard = cards.find((card) => card.getAttribute('aria-label').includes('과학 플라스크 획득'))
      // bagDamage is guaranteed on this level-up and the bag is already owned.
      const ownedWeaponCard = cards.find((card) => card.querySelector('[data-testid="levelup-owned-badge"]'))
      expect(newWeaponCard).toBeTruthy()
      expect(ownedWeaponCard).toBeTruthy()
      expect(ownedWeaponCard.getAttribute('aria-label')).not.toContain('획득')
      expect(newWeaponCard.querySelector('[data-testid="levelup-owned-badge"]')).toBeNull()
      const badge = ownedWeaponCard.querySelector('[data-testid="levelup-owned-badge"]')
      expect(badge?.textContent).toBe('보유 중')
      expect(badge.style.position).toBe('absolute')
      expect(badge.style.fontSize).toBe('9px')
    } finally {
      act(() => root.unmount())
    }
  })

  it('fullCapReplacement shows an acquire card at ten weapons, cancels unchanged, then replaces the chosen weapon', () => {
    useGameStore.getState().resetGame('stage1')
    setUnlocked('scienceFlask')
    const activeWeaponIds = new Set(['pencilThrow', 'schoolBag', 'boxCutter', 'tumbler', 'bell', 'stunGun', 'onigiri', 'guidedMissile', 'sharkMissile', 'chibiko'])
    let originalPencil
    useGameStore.setState((state) => {
      originalPencil = state.weapons.pencilThrow
      return {
        phase: 'levelup',
        pendingLevelUps: 1,
        player: { ...state.player, level: 8 },
        levelUpChoiceSerial: state.levelUpChoiceSerial + 1,
        pendingGuaranteedUpgradeChoiceKeys: ['bagDamage'],
        weapons: Object.fromEntries(Object.entries(state.weapons).map(([id, weapon]) => [
          id,
          activeWeaponIds.has(id)
            ? { ...weapon, active: true, level: id === 'pencilThrow' ? 5 : 1, damage: id === 'pencilThrow' ? 999 : weapon.damage }
            : weapon,
        ])),
      }
    })
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })
      const readyEvent = new window.Event('webkitAnimationEnd', { bubbles: true })
      Object.defineProperty(readyEvent, 'animationName', { value: 'levelupCardPop' })
      act(() => {
        const buttons = container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')
        buttons[buttons.length - 1]?.dispatchEvent(readyEvent)
      })

      const flaskChoice = [...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
        .find((choice) => choice.getAttribute('aria-label').includes('과학 플라스크 획득'))
      expect(flaskChoice).toBeTruthy()

      act(() => {
        useGameStore.getState().applyUpgrade('acquireFlask')
      })

      expect(container.querySelector('[data-testid="weapon-replacement-prompt"]')).not.toBeNull()
      expect(useGameStore.getState().weapons.scienceFlask.active).toBe(false)
      expect(useGameStore.getState().pendingLevelUps).toBe(1)

      const ownedUpgradeDuringReplacement = [...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
        .find((choice) => choice.getAttribute('aria-label').includes('30cm'))
      expect(ownedUpgradeDuringReplacement).toBeTruthy()
      expect(ownedUpgradeDuringReplacement.disabled).toBe(false)

      act(() => {
        container.querySelector('[data-testid="weapon-replacement-cancel"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))
      })
      expect(container.querySelector('[data-testid="weapon-replacement-prompt"]')).toBeNull()
      expect(useGameStore.getState().weapons.pencilThrow).toMatchObject({ active: true, level: 5, damage: 999 })
      expect(useGameStore.getState().pendingLevelUps).toBe(1)

      act(() => {
        useGameStore.getState().applyUpgrade('acquireFlask')
      })
      act(() => {
        container.querySelector('[data-replacement-weapon="pencilThrow"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))
      })

      const state = useGameStore.getState()
      expect(state.weapons.pencilThrow).toEqual({ ...originalPencil, active: false, level: 0 })
      expect(state.weapons.scienceFlask).toMatchObject({ active: true, level: 1 })
      expect(Object.values(state.weapons).filter((weapon) => weapon.active)).toHaveLength(10)
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('chibikoCrit shows the critical card at Chibiko level 2 instead of always selecting damage', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState((state) => ({
      phase: 'levelup',
      pendingLevelUps: 1,
      player: { ...state.player, level: 2 },
      weapons: {
        ...Object.fromEntries(Object.entries(state.weapons).map(([id, weapon]) => [
          id,
          { ...weapon, active: true, level: 5 },
        ])),
        chibiko: { ...state.weapons.chibiko, active: true, level: 2 },
      },
      levelUpChoiceSerial: state.levelUpChoiceSerial + 1,
    }))
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      const labels = [...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
        .map((choice) => choice.getAttribute('aria-label'))
      expect(labels.some((label) => label.includes('치비코 치명타 강화'))).toBe(true)
      expect(labels.some((label) => label.includes('치비코 위력'))).toBe(false)
    } finally {
      act(() => root.unmount())
    }
  })

  it('reserves one owned-weapon upgrade while exposing unseen acquisition cards in order', () => {
    useGameStore.getState().resetGame('stage1')
    for (const weaponId of ['scienceFlask', 'bell', 'stunGun', 'onigiri', 'guidedMissile']) setUnlocked(weaponId)
    useGameStore.setState((state) => ({
      phase: 'levelup',
      pendingLevelUps: 1,
      player: { ...state.player, level: 8 },
      levelUpChoiceSerial: 100,
    }))
    const container = document.createElement('div')
    const root = createRoot(container)
    const random = vi.spyOn(Math, 'random')

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      const firstLabels = [...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
        .map((button) => button.getAttribute('aria-label').split(':')[0])
      expect(firstLabels).toEqual(['연필 피해 +1.2 (Lv2)', '커터칼 획득', '30cm 자 획득', '텀블러 획득'])
      expect(useGameStore.getState().levelUpAcquireExposureKeys).toEqual([
        'acquireBoxCutter', 'acquireBag', 'acquireTumbler',
      ])
      // strict weapon rotation must advance by every displayed weapon group, not only the picked one.
      expect(useGameStore.getState().levelUpWeaponCycleIds).toEqual([
        'pencilThrow', 'boxCutter', 'schoolBag', 'tumbler',
      ])
      expect(useGameStore.getState().levelUpOwnedWeaponCycleIds).toEqual(['pencilThrow'])
      expect(random).not.toHaveBeenCalled()

      act(() => {
        useGameStore.getState().applyUpgrade('acquireBoxCutter')
        useGameStore.setState((state) => ({
          phase: 'levelup',
          pendingLevelUps: 1,
          player: { ...state.player, level: 8 },
          levelUpChoiceSerial: state.levelUpChoiceSerial + 1,
        }))
      })

      const secondLabels = [...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
        .map((button) => button.getAttribute('aria-label').split(':')[0])
      expect(secondLabels).toEqual(['커터칼 피해 +40% (Lv2)', '바이키티 커터칼 획득', '과학 플라스크 획득', '벨 획득'])
      expect(secondLabels).toEqual(expect.not.arrayContaining(firstLabels))
      expect(useGameStore.getState().levelUpAcquireExposureKeys).toEqual([
        'acquireBikittyCutter', 'acquireFlask', 'acquireBell',
      ])
      expect(useGameStore.getState().levelUpWeaponCycleIds).toEqual([
        'pencilThrow', 'boxCutter', 'schoolBag', 'tumbler',
        'bikittyCutter', 'scienceFlask', 'bell',
      ])
      expect(useGameStore.getState().levelUpOwnedWeaponCycleIds).toEqual(['pencilThrow', 'boxCutter'])
    } finally {
      random.mockRestore()
      act(() => root.unmount())
    }
  })

  it('shows four upgrade choices side by side without a full-screen overlay', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState((state) => ({
      phase: 'levelup',
      player: { ...state.player, level: 2 },
    }))
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      const overlay = container.querySelector('[data-testid="levelup-upgrade-overlay"]')
      const choices = container.querySelector('[data-testid="levelup-upgrade-choices"]')
      const choiceButtons = container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')

      expect(overlay).not.toBeNull()
      expect(overlay.style.inset).toBe('')
      expect(choices).not.toBeNull()
      expect(choices.style.gridTemplateColumns).toBe('repeat(4, minmax(0, 1fr))')
      expect(choiceButtons).toHaveLength(4)
      expect([...choiceButtons].every((choice) => choice.getAttribute('aria-label')?.includes(': '))).toBe(true)
      expect([...choiceButtons].every((choice) => choice.classList.contains('levelup-upgrade-choice'))).toBe(true)

      const accessibilityCss = document.getElementById('hud-keyframes')?.textContent ?? ''
      expect(accessibilityCss).toContain('@container (max-width:360px)')
      expect(accessibilityCss).toContain('.levelup-upgrade-choice:focus-visible')
      expect(accessibilityCss).toContain('font-size:11px !important')
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })

  it('blocks selection until the last upgrade card finishes opening', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState((state) => ({
      phase: 'levelup',
      pendingLevelUps: 1,
      player: { ...state.player, level: 2 },
    }))
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const animationEnd = (name) => {
      // jsdom에는 AnimationEvent가 없어 React가 WebKit 이벤트명으로 폴백한다.
      const event = new window.Event('webkitAnimationEnd', { bubbles: true })
      Object.defineProperty(event, 'animationName', { value: name })
      return event
    }

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      let buttons = [...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
      expect(buttons).toHaveLength(4)
      expect(buttons.every((button) => button.disabled)).toBe(true)

      act(() => buttons[0].click())
      expect(useGameStore.getState().phase).toBe('levelup')

      act(() => buttons[1].dispatchEvent(animationEnd('levelupCardPop')))
      expect(buttons.every((button) => button.disabled)).toBe(true)

      act(() => buttons[3].dispatchEvent(animationEnd('otherAnimation')))
      expect(buttons.every((button) => button.disabled)).toBe(true)

      act(() => buttons[3].dispatchEvent(animationEnd('levelupCardPop')))
      buttons = [...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
      expect(buttons.every((button) => button.disabled)).toBe(false)

      act(() => buttons[0].click())
      expect(useGameStore.getState().phase).toBe('playing')

      act(() => {
        useGameStore.setState((state) => ({
          phase: 'levelup',
          pendingLevelUps: 1,
          levelUpChoiceSerial: state.levelUpChoiceSerial + 1,
        }))
      })
      expect([...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
        .every((button) => button.disabled)).toBe(true)
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('guarantees eligible follow-up cards once on the next level-up screen', () => {
    useGameStore.getState().resetGame('stage1')
    setUnlocked('chibiko')
    useGameStore.setState((state) => ({ player: { ...state.player, level: 8 } }))
    useGameStore.getState().applyUpgrade('acquireChibiko')
    useGameStore.getState().applyUpgrade('acquireBoxCutter')
    useGameStore.setState((state) => ({
      phase: 'levelup',
      pendingLevelUps: 1,
      player: { ...state.player, level: 6 },
      levelUpChoiceSerial: state.levelUpChoiceSerial + 1,
    }))
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      const choices = [...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
      expect(choices).toHaveLength(4)
      expect(choices.some((choice) => choice.textContent.includes('하나코 획득'))).toBe(true)
      expect(choices.some((choice) => choice.textContent.includes('바이키티 커터칼 획득'))).toBe(true)
      expect(useGameStore.getState().pendingGuaranteedUpgradeChoiceKeys).toEqual([])
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('does not display or consume unavailable follow-up cards', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState((state) => ({
      phase: 'levelup',
      pendingLevelUps: 1,
      player: { ...state.player, level: 5 },
      levelUpChoiceSerial: state.levelUpChoiceSerial + 1,
      pendingGuaranteedUpgradeChoiceKeys: ['acquireHanako', 'acquireBikittyCutter'],
      weapons: {
        ...state.weapons,
        chibiko: { ...state.weapons.chibiko, active: true },
        hanako: { ...state.weapons.hanako, active: true },
        boxCutter: { ...state.weapons.boxCutter, active: true },
      },
    }))
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      const choices = [...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
      expect(choices.some((choice) => choice.textContent.includes('하나코 획득'))).toBe(false)
      expect(choices.some((choice) => choice.textContent.includes('바이키티 커터칼 획득'))).toBe(false)
      expect(useGameStore.getState().pendingGuaranteedUpgradeChoiceKeys)
        .toEqual(['acquireBikittyCutter'])

      act(() => {
        useGameStore.setState((state) => ({
          player: { ...state.player, level: 6 },
          levelUpChoiceSerial: state.levelUpChoiceSerial + 1,
        }))
      })
      const eligibleChoices = [...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
      expect(eligibleChoices.some((choice) => choice.textContent.includes('바이키티 커터칼 획득'))).toBe(true)
      expect(useGameStore.getState().pendingGuaranteedUpgradeChoiceKeys).toEqual([])
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('keeps a follow-up acquisition guarantee visible as an 8-slot replacement candidate', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState((state) => {
      const activeWeaponIds = new Set(['pencilThrow', 'schoolBag', 'boxCutter', 'tumbler', 'scienceFlask', 'bell', 'stunGun', 'chibiko'])
      return {
        phase: 'levelup',
        pendingLevelUps: 1,
        player: { ...state.player, level: 6 },
        levelUpChoiceSerial: state.levelUpChoiceSerial + 1,
        pendingGuaranteedUpgradeChoiceKeys: ['acquireHanako'],
        weapons: Object.fromEntries(Object.entries(state.weapons).map(([id, weapon]) => [
          id,
          activeWeaponIds.has(id) ? { ...weapon, active: true, level: Math.max(1, weapon.level ?? 0) } : weapon,
        ])),
      }
    })
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      const choices = [...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
      expect(choices.some((choice) => choice.textContent.includes('하나코 획득'))).toBe(true)
      expect(useGameStore.getState().pendingGuaranteedUpgradeChoiceKeys).toEqual([])
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('opens a 10-slot weapon replacement prompt and supports cancel, discard, and replacement actions', () => {
    useGameStore.getState().resetGame('stage1')
    setUnlocked('starlink')
    const activeAtCap = ['pencilThrow', 'schoolBag', 'boxCutter', 'tumbler', 'scienceFlask', 'bell', 'stunGun', 'onigiri', 'guidedMissile', 'sharkMissile']
    useGameStore.setState((state) => ({
      phase: 'levelup',
      pendingLevelUps: 1,
      player: { ...state.player, level: 8 },
      weapons: Object.fromEntries(Object.entries(state.weapons).map(([id, weapon]) => [
        id,
        { ...weapon, active: activeAtCap.includes(id), level: activeAtCap.includes(id) ? 5 : weapon.level },
      ])),
      levelUpChoiceSerial: state.levelUpChoiceSerial + 1,
    }))
    const container = document.createElement('div')
    const root = createRoot(container)
    const animationEnd = (name) => {
      const event = new window.Event('webkitAnimationEnd', { bubbles: true })
      Object.defineProperty(event, 'animationName', { value: name })
      return event
    }

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      let choices = [...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
      const starlinkChoice = choices.find((choice) => choice.textContent.includes('고장 난 스타링크 획득'))
      expect(starlinkChoice).not.toBeUndefined()
      act(() => choices[choices.length - 1].dispatchEvent(animationEnd('levelupCardPop')))
      act(() => starlinkChoice.click())

      let prompt = container.querySelector('[data-testid="weapon-replacement-prompt"]')
      expect(prompt).not.toBeNull()
      expect(prompt.textContent).toContain('무기 10/10')
      expect(prompt.textContent).toContain('고장 난 스타링크')
      expect(prompt.querySelectorAll('[data-replacement-choice="true"]')).toHaveLength(10)

      clickButtonByText(prompt, '취소')
      expect(container.querySelector('[data-testid="weapon-replacement-prompt"]')).toBeNull()
      expect(useGameStore.getState().weapons.starlink.active).toBe(false)
      expect(useGameStore.getState().phase).toBe('levelup')

      choices = [...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
      act(() => choices.find((choice) => choice.textContent.includes('고장 난 스타링크 획득')).click())
      prompt = container.querySelector('[data-testid="weapon-replacement-prompt"]')
      clickButtonByText(prompt, '새 무기 버리기')
      expect(useGameStore.getState().weapons.starlink.active).toBe(false)
      expect(useGameStore.getState().phase).toBe('playing')

      act(() => {
        useGameStore.setState((state) => ({
          phase: 'levelup',
          pendingLevelUps: 1,
          levelUpAcquireExposureKeys: [],
          levelUpWeaponCycleIds: [],
          levelUpChoiceSerial: state.levelUpChoiceSerial + 1,
        }))
      })
      choices = [...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
      act(() => choices[choices.length - 1].dispatchEvent(animationEnd('levelupCardPop')))
      act(() => choices.find((choice) => choice.textContent.includes('고장 난 스타링크 획득')).click())
      prompt = container.querySelector('[data-testid="weapon-replacement-prompt"]')
      clickButtonByText(prompt, '30cm 자')
      expect(useGameStore.getState().weapons.schoolBag.active).toBe(false)
      expect(useGameStore.getState().weapons.starlink).toMatchObject({ active: true, level: 1 })
      expect(useGameStore.getState().phase).toBe('playing')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })
})

describe('HUD mobile accessibility', () => {
  it('uses P and Escape for the same guarded pause transition', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ phase: 'playing' })
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', key: 'p', bubbles: true }))
      })
      expect(useGameStore.getState().phase).toBe('paused')

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }))
      })
      expect(useGameStore.getState().phase).toBe('playing')

      act(() => {
        useGameStore.setState({ phase: 'levelup' })
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }))
      })
      expect(useGameStore.getState().phase).toBe('levelup')
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })

  it('keeps the release pause control touch-safe in the bottom-right safe area', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ phase: 'playing' })
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      const pauseButton = container.querySelector('.hud-pause-button')
      expect(pauseButton).not.toBeNull()
      expect(pauseButton.getAttribute('aria-label')).toBe('게임 일시정지')
      expect(pauseButton.style.width).toBe('44px')
      expect(pauseButton.style.height).toBe('44px')
      expect(pauseButton.style.getPropertyValue('--hud-safe-right')).toContain('safe-area-inset-right')
      expect(pauseButton.style.getPropertyValue('--hud-pause-bottom')).toContain('safe-area-inset-bottom')

      const accessibilityCss = document.getElementById('hud-keyframes')?.textContent ?? ''
      expect(accessibilityCss).toContain('.hud-pause-button:focus-visible')
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })
})

describe('development weapon cheat panel', () => {
  it('hides development run buttons until cheat UI is revealed', () => {
    useGameStore.getState().resetGame('stage1')
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      expect(container.textContent).toContain('Ⅱ')
      expect(container.querySelector('[aria-label="Restart"]')).toBeNull()
      expect(container.textContent).not.toContain('M')
      expect(container.textContent).not.toContain('W')
      expect(container.querySelector('[data-testid="weapon-cheat-panel"]')).toBeNull()
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })

  it('opens from the W button and acquires the selected weapon for the current run', () => {
    useGameStore.getState().resetGame('stage1')
    expect(useGameStore.getState().weapons.guidedMissile.active).toBe(false)

    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} devCheatsVisible />)
      })

      clickButtonByText(container, 'W')

      const panel = container.querySelector('[data-testid="weapon-cheat-panel"]')
      expect(panel).not.toBeNull()
      expect(panel.textContent).toContain(WEAPON_CATALOG.guidedMissile.label)

      clickButtonByText(panel, WEAPON_CATALOG.guidedMissile.label)

      expect(useGameStore.getState().weapons.guidedMissile).toMatchObject({
        active: true,
        level: 1,
      })
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })
})

describe('matilda entrance presentation', () => {
  it('starts the Stage 3 Matilda countdown at five seconds before spawn', () => {
    seedStageEntryForTests('stage3'); useGameStore.getState().resetGame('stage3')
    const spawnMs = getStageConfig('stage3').matildaSec * 1000
    useGameStore.setState({
      phase: 'playing',
      elapsedMs: spawnMs - 6000,
      matildaSpawned: false,
    })
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      expect(container.querySelector('[data-testid="matilda-warning"]')).toBeNull()

      act(() => {
        useGameStore.setState({ elapsedMs: spawnMs - 5000, matildaSpawned: true })
      })

      expect(container.querySelector('[data-testid="matilda-warning-count"]').textContent).toBe('5')

      act(() => {
        useGameStore.setState({ elapsedMs: spawnMs - 1000 })
      })

      expect(container.querySelector('[data-testid="matilda-warning-count"]').textContent).toBe('1')

      act(() => {
        useGameStore.setState({ elapsedMs: spawnMs })
      })

      expect(container.querySelector('[data-testid="matilda-warning"]')).toBeNull()
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })

  it('shows Matilda profile and RPG dialogue when she spawns', () => {
    vi.useFakeTimers()
    seedStageEntryForTests('stage3'); useGameStore.getState().resetGame('stage3')
    useGameStore.setState({
      phase: 'playing',
      elapsedMs: getStageConfig('stage3').matildaSec * 1000,
      matildaSpawned: false,
    })
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })

      expect(container.querySelector('[data-testid="matilda-dialogue"]')).toBeNull()

      act(() => {
        useGameStore.setState({ matildaSpawned: true })
      })

      const dialogue = container.querySelector('[data-testid="matilda-dialogue"]')
      expect(dialogue).not.toBeNull()
      expect(dialogue.textContent).toContain('마틸다')
      expect(dialogue.textContent).toContain('오호호호! 떡 하나 주면 안 잡아먹지!')
      expect(dialogue.querySelector('img')?.getAttribute('alt')).toBe('마틸다 프로필')

      act(() => {
        vi.advanceTimersByTime(MATILDA_DIALOGUE_MS)
      })

      expect(container.querySelector('[data-testid="matilda-dialogue"]')).toBeNull()
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })
})

describe('result action layout', () => {
  it('keeps the game over result popup compact and orders actions from restart to ranking', () => {
    vi.useFakeTimers()
    useGameStore.setState({
      phase: 'gameover',
      goldSession: 8,
      goldTotal: 20,
      newlyUnlockedWeaponIds: [],
    })
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} onGoToRanking={() => {}} />)
      })
      act(() => {
        vi.advanceTimersByTime(1000)
      })

      const labels = [...container.querySelector('[data-testid="result-primary-actions"]').querySelectorAll('button')]
        .map((button) => button.textContent.trim())
      const primaryActions = container.querySelector('[data-testid="result-primary-actions"]')
      const modal = container.querySelector('[data-testid="gameover-result-overlay"] > div')

      expect(labels).toEqual(['다시 시작', '로비로', '코인상점', '랭킹'])
      expect(container.textContent).not.toContain('다음에 만날 무기')
      expect(primaryActions.style.flexDirection).toBe('column')
      expect(modal.style.maxWidth).toBe('220px')
      // A 360px-tall landscape frame cannot fit the whole popup: it scrolls instead of clipping buttons.
      expect(modal.style.maxHeight).toBe('100%')
      expect(modal.style.overflowY).toBe('auto')
      expect([...primaryActions.querySelectorAll('button')].every((button) => button.style.width === '136px')).toBe(true)
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })

  it('shows Matilda death dialogue before the game over popup and prints the Matilda death line', () => {
    vi.useFakeTimers()
    seedStageEntryForTests('stage3'); useGameStore.getState().resetGame('stage3')
    useGameStore.setState({
      phase: 'gameover',
      deathCause: 'matilda',
      goldSession: 8,
      goldTotal: 20,
    })
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} onGoToRanking={() => {}} />)
      })

      expect(container.querySelector('[data-testid="matilda-dialogue"]')).not.toBeNull()
      expect(container.textContent).toContain('오호호호!!!!! 맛있게 먹을게!!!!')
      expect(container.querySelector('[data-testid="gameover-result-overlay"]')).toBeNull()
      // 손키스·하트 비행 동안에는 흑백 레이어가 아예 없다.
      expect(container.querySelector('[data-testid="gameover-grayscale-transition"]')).toBeNull()

      act(() => {
        vi.advanceTimersByTime(940)
      })
      const grayscale = container.querySelector('[data-testid="gameover-grayscale-transition"]')
      expect(grayscale).not.toBeNull()
      expect(grayscale.style.animation).toContain('gameoverGrayscaleFade 520ms')

      // 결과창은 접촉 기준 1500ms(손키스 하트 연출 끝)에 뜬다.
      act(() => {
        vi.advanceTimersByTime(559)
      })
      expect(container.querySelector('[data-testid="gameover-result-overlay"]')).toBeNull()
      expect(container.querySelector('[data-testid="matilda-dialogue"]')).not.toBeNull()

      act(() => {
        vi.advanceTimersByTime(1)
      })
      expect(container.querySelector('[data-testid="matilda-dialogue"]')).toBeNull()
      expect(container.querySelector('[data-testid="gameover-result-overlay"]')).not.toBeNull()
      expect(container.querySelector('[data-testid="gameover-death-line"]').textContent)
        .toBe('마틸다에게 영혼을 빼앗겨 버렸다!!')
      // 띄어쓰기 없는 일본어 문구도 창 안에서 꺾이고, 레벨 칸은 결과창 위로 올라오지 않는다.
      expect(container.querySelector('[data-testid="gameover-death-line"]').style.overflowWrap).toBe('anywhere')
      expect(container.querySelector('[data-testid="hud-xp-row"]').style.isolation).toBe('isolate')
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })
})

describe('matilda contact death impact presentation', () => {
  // 사용자 지시(2026-08-16): 맞닿은 지점에서 정지 → 효과음과 함께 크리티컬처럼 흔들고
  // → 그걸 보여주고 흑백 → 게임오버 ui. 순서가 이 스위트의 전부다.
  function renderMatildaDeath({ reducedEffects = false } = {}) {
    const sfxIds = []
    const shakes = []
    resetCriticalScreenShakeForTest()
    if (reducedEffects) document.documentElement.dataset.reducedEffects = 'true'
    const unsubscribeSfx = subscribeSfx((event) => sfxIds.push(event.id))
    const unsubscribeShake = subscribeWholeScreenCriticalShake((event) => shakes.push(event))

    const container = document.createElement('div')
    const root = createRoot(container)
    const cleanup = () => {
      act(() => { root.unmount() })
      unsubscribeSfx()
      unsubscribeShake()
      delete document.documentElement.dataset.reducedEffects
      resetCriticalScreenShakeForTest()
    }
    return { container, root, sfxIds, shakes, cleanup }
  }

  it('plays the blown-kiss heart: sparkle at the blow, pop + sting + shake when it bursts, then grayscale, then the result', () => {
    vi.useFakeTimers()
    seedStageEntryForTests('stage3'); useGameStore.getState().resetGame('stage3')
    useGameStore.setState({ phase: 'gameover', deathCause: 'matilda' })
    const { container, root, sfxIds, shakes, cleanup } = renderMatildaDeath()

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} onGoToRanking={() => {}} />)
      })

      // 0ms — 판정은 이미 끝났고 연출 시계가 시작됐다. 아직 효과음·흔들림·흑백·결과창 없음.
      expect(getMatildaKissStage()).toBe('kiss')
      expect(sfxIds).not.toContain('gagBuffSparkle')
      expect(sfxIds).not.toContain('matildaDeath')
      expect(container.querySelector('[data-testid="gameover-grayscale-transition"]')).toBeNull()

      // 380ms — 손키스(반짝).
      act(() => { vi.advanceTimersByTime(380) })
      expect(sfxIds).toContain('gagBuffSparkle')
      expect(sfxIds).not.toContain('gagBlinkPop')
      expect(shakes).toHaveLength(0)

      // 820ms — 하트가 로사리에게 닿아 터진다.
      act(() => { vi.advanceTimersByTime(439) })
      expect(sfxIds).not.toContain('gagBlinkPop')
      act(() => { vi.advanceTimersByTime(1) })
      expect(sfxIds).toContain('gagBlinkPop')
      expect(sfxIds).toContain('matildaDeath')
      expect(shakes).toHaveLength(1)
      expect(shakes[0].strong).toBe(false)
      expect(getMatildaKissStage()).toBe('hit')
      expect(container.querySelector('[data-testid="gameover-grayscale-transition"]')).toBeNull()

      // 940ms — 흑백 페이드.
      act(() => { vi.advanceTimersByTime(120) })
      const grayscale = container.querySelector('[data-testid="gameover-grayscale-transition"]')
      expect(grayscale).not.toBeNull()
      expect(grayscale.style.animation).toContain('gameoverGrayscaleFade 520ms')
      expect(getMatildaKissStage()).toBe('grayscale')
      expect(container.querySelector('[data-testid="gameover-result-overlay"]')).toBeNull()

      // 1500ms — 결과창.
      act(() => { vi.advanceTimersByTime(560) })
      expect(container.querySelector('[data-testid="gameover-result-overlay"]')).not.toBeNull()
      expect(getMatildaKissStage()).toBe('done')
    } finally {
      cleanup()
    }
    // 언마운트(재시작·로비 복귀)하면 흑백·연출 상태가 남지 않는다.
    expect(getMatildaKissStage()).toBe('none')
  })

  it('clears the kiss sequence when a new run starts during it', () => {
    vi.useFakeTimers()
    seedStageEntryForTests('stage3'); useGameStore.getState().resetGame('stage3')
    useGameStore.setState({ phase: 'gameover', deathCause: 'matilda' })
    const { container, root, sfxIds, cleanup } = renderMatildaDeath()

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} onGoToRanking={() => {}} />)
      })
      act(() => { vi.advanceTimersByTime(300) })
      act(() => { useGameStore.getState().resetGame('stage3') })
      expect(getMatildaKissStage()).toBe('none')
      act(() => { vi.advanceTimersByTime(2000) })
      expect(sfxIds).not.toContain('gagBlinkPop')
      expect(container.querySelector('[data-testid="gameover-grayscale-transition"]')).toBeNull()
      expect(container.querySelector('[data-testid="gameover-result-overlay"]')).toBeNull()
    } finally {
      cleanup()
    }
  })

  it('skips the shake when reduced effects are enabled but still plays sfx and grayscale', () => {
    vi.useFakeTimers()
    seedStageEntryForTests('stage3'); useGameStore.getState().resetGame('stage3')
    useGameStore.setState({ phase: 'gameover', deathCause: 'matilda' })
    const { container, root, sfxIds, shakes, cleanup } = renderMatildaDeath({ reducedEffects: true })

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} onGoToRanking={() => {}} />)
      })
      act(() => { vi.advanceTimersByTime(940) })

      expect(shakes).toHaveLength(0)
      expect(sfxIds).toContain('matildaDeath')
      expect(container.querySelector('[data-testid="gameover-grayscale-transition"]')).not.toBeNull()
    } finally {
      cleanup()
    }
  })

  it('does not shake or play the matilda sting on an ordinary zombie death', () => {
    vi.useFakeTimers()
    seedStageEntryForTests('stage3'); useGameStore.getState().resetGame('stage3')
    useGameStore.setState({ phase: 'gameover', deathCause: 'zombie' })
    const { container, root, sfxIds, shakes, cleanup } = renderMatildaDeath()

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} onGoToRanking={() => {}} />)
      })

      // 일반 사망은 기존대로 즉시 흑백 페이드(1000ms)로 들어간다.
      const grayscale = container.querySelector('[data-testid="gameover-grayscale-transition"]')
      expect(grayscale).not.toBeNull()
      expect(grayscale.style.animation).toContain('gameoverGrayscaleFade 1000ms')

      act(() => { vi.advanceTimersByTime(1000) })
      expect(shakes).toHaveLength(0)
      expect(sfxIds).not.toContain('matildaDeath')
      expect(sfxIds).not.toContain('gagBlinkPop')
      expect(getMatildaKissStage()).toBe('none')
      expect(container.querySelector('[data-testid="gameover-result-overlay"]')).not.toBeNull()
    } finally {
      cleanup()
    }
  })
})

describe('pause lobby return', () => {
  it('asks before returning to lobby and records the paused score for ranking', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({
      phase: 'paused',
      pauseSource: 'manual',
      elapsedMs: 42_500,
      runKills: 7,
      goldSession: 3,
      runLevelUps: 1,
    })
    const onGoToLobby = vi.fn()
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} onGoToLobby={onGoToLobby} />)
      })

      clickButtonByText(container, '로비로 돌아가기')

      expect(onGoToLobby).not.toHaveBeenCalled()
      expect(container.textContent).toContain('정말 로비로 돌아갈까요?')

      clickButtonByText(container, '돌아가기')

      expect(onGoToLobby).toHaveBeenCalledTimes(1)
      const records = loadPlayerRecords()
      expect(records.bestSurvivalSeconds).toBe(42)
      expect(records.stage1Clears).toBe(0)

      const localEntry = buildLocalPlayerRankingEntry(records, { displayName: 'Tester' })
      expect(localEntry).toMatchObject({
        displayName: 'Tester',
        score: 42,
        survivalSeconds: 42,
        cleared: false,
      })
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })

  // 2026-11-29 Terry: 로비로 나가는 버튼 밑에 항상 "타이틀로 돌아가기". 같은 확인창 → quitPausedRun 경로, 도착지만 타이틀.
  it('puts "back to title" right under the lobby button and exits through the same confirm + quit path', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ phase: 'paused', pauseSource: 'manual', elapsedMs: 42_500 })
    const onGoToLobby = vi.fn()
    const onGoToTitle = vi.fn()
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={onGoToTitle} onGoToLobby={onGoToLobby} />)
      })

      const labels = [...container.querySelectorAll('.hud-pause-panel button')].map((button) => button.textContent.trim())
      expect(labels.indexOf('타이틀로 돌아가기')).toBe(labels.indexOf('로비로 돌아가기') + 1)

      clickButtonByText(container, '타이틀로 돌아가기')
      expect(onGoToTitle).not.toHaveBeenCalled()
      expect(container.textContent).toContain('타이틀로 돌아갈까요?')
      expect(container.querySelector('[role="dialog"]').getAttribute('aria-label')).toBe('타이틀 복귀 확인')

      clickButtonByText(container, '취소')
      expect(useGameStore.getState().phase).toBe('paused')
      clickButtonByText(container, '로비로 돌아가기')
      expect(container.textContent).toContain('정말 로비로 돌아갈까요?')
      clickButtonByText(container, '취소')

      clickButtonByText(container, '타이틀로 돌아가기')
      clickButtonByText(container, '돌아가기')

      expect(onGoToTitle).toHaveBeenCalledTimes(1)
      expect(onGoToLobby).not.toHaveBeenCalled()
      // quitPausedRun과 같은 런 종료(로비 출구와 동일): 판이 끝나고 생존 기록이 남는다.
      expect(useGameStore.getState().phase).not.toBe('paused')
      expect(loadPlayerRecords().bestSurvivalSeconds).toBe(42)
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })

  it('shows no separate title button when the HUD has no lobby callback (lobby button already falls back)', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ phase: 'paused', pauseSource: 'manual' })
    const container = document.createElement('div')
    const root = createRoot(container)
    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })
      expect(container.querySelector('[data-testid="pause-to-title"]')).toBeNull()
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })

  it('puts "back to title" right under the game-over result lobby button', () => {
    vi.useFakeTimers()
    useGameStore.getState().resetGame()
    useGameStore.setState({ phase: 'gameover', elapsedMs: 65_000 })
    const onGoToLobby = vi.fn()
    const onGoToTitle = vi.fn()
    const container = document.createElement('div')
    const root = createRoot(container)
    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={onGoToTitle} onGoToLobby={onGoToLobby} showGameoverResultImmediately />)
      })
      const actions = container.querySelector('[data-testid="gameover-result-overlay"] [data-testid="result-primary-actions"]')
      const labels = [...actions.querySelectorAll('button')].map((button) => button.textContent.trim())
      expect(labels.slice(0, 3)).toEqual(['다시 시작', '로비로', '타이틀로'])
      // 2026-12-09 Terry: 결과창의 타이틀/로비 출구는 한 번 더 확인받는다.
      act(() => actions.querySelector('[data-testid="result-to-title"]').click())
      expect(onGoToTitle).not.toHaveBeenCalled()
      expect(container.querySelector('[data-testid="result-exit-confirm"]').textContent).toContain('타이틀로 돌아갈까요?')
      act(() => container.querySelector('[data-testid="result-exit-go"]').click())
      expect(onGoToTitle).toHaveBeenCalledTimes(1)
      expect(onGoToLobby).not.toHaveBeenCalled()
    } finally {
      act(() => {
        root.unmount()
      })
      vi.useRealTimers()
    }
  })

  // 2026-12-09 Terry: "타이틀로 돌아가기 버튼이 있는 모달에서는 타이틀로/로비로 돌아가기에 한 번 더 확인받는다".
  it.each([
    ['lobby', 'result-to-lobby', '정말 로비로 돌아갈까요?'],
    ['title', 'result-to-title', '타이틀로 돌아갈까요?'],
  ])('game-over result %s exit asks once more; cancel keeps the result, confirm leaves', (target, testId, heading) => {
    vi.useFakeTimers()
    useGameStore.getState().resetGame()
    useGameStore.setState({ phase: 'gameover', elapsedMs: 65_000 })
    const onGoToLobby = vi.fn()
    const onGoToTitle = vi.fn()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={onGoToTitle} onGoToLobby={onGoToLobby} showGameoverResultImmediately />)
      })
      const scoreBefore = container.querySelector('[data-testid="gameover-final-score"]').textContent
      act(() => container.querySelector(`[data-testid="${testId}"]`).click())
      const confirm = container.querySelector('[data-testid="result-exit-confirm"]')
      expect(confirm.getAttribute('role')).toBe('dialog')
      expect(confirm.getAttribute('aria-modal')).toBe('true')
      expect(confirm.textContent).toContain(heading)
      expect(confirm.textContent).toContain('결과 화면을 닫고 나가요. 점수는 랭킹에 기록돼요.')
      expect(document.activeElement).toBe(container.querySelector('[data-testid="result-exit-cancel"]'))
      expect(onGoToLobby).not.toHaveBeenCalled()
      expect(onGoToTitle).not.toHaveBeenCalled()

      act(() => container.querySelector('[data-testid="result-exit-cancel"]').click())
      expect(container.querySelector('[data-testid="result-exit-confirm"]')).toBeNull()
      expect(container.querySelector('[data-testid="gameover-result-overlay"]')).not.toBeNull()
      expect(container.querySelector('[data-testid="gameover-final-score"]').textContent).toBe(scoreBefore)
      expect(useGameStore.getState().phase).toBe('gameover')
      expect(onGoToLobby).not.toHaveBeenCalled()
      expect(onGoToTitle).not.toHaveBeenCalled()

      act(() => container.querySelector(`[data-testid="${testId}"]`).click())
      act(() => container.querySelector('[data-testid="result-exit-go"]').click())
      expect(target === 'title' ? onGoToTitle : onGoToLobby).toHaveBeenCalledTimes(1)
      expect(target === 'title' ? onGoToLobby : onGoToTitle).not.toHaveBeenCalled()
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
      vi.useRealTimers()
    }
  })

  it('opens the shared settings (music/SFX volume) from the pause screen and stays paused', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ phase: 'paused', pauseSource: 'manual' })
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} onGoToLobby={() => {}} />)
      })

      clickButtonByText(container, '설정')

      expect(container.querySelector('#settings-music-volume')).not.toBeNull()
      expect(container.querySelector('#settings-sfx-volume')).not.toBeNull()
      expect(container.textContent).not.toContain('계정 삭제')
      // Escape closes the settings only; the run stays paused.
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      })
      expect(container.querySelector('#settings-music-volume')).toBeNull()
      expect(useGameStore.getState().phase).toBe('paused')
      expect(container.textContent).toContain('로비로 돌아가기')
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })
})

describe('stage clear presentation', () => {
  it('uses 다음 스테이지 계속 as the primary Stage 1 escape action after a boss clear', async () => {
    seedStageEntryForTests('stage2')
    useGameStore.getState().resetGame('stage1')
    // 2026-10-28 Terry: 이어 가기의 최소 조건은 이번 런의 보스 처치다.
    useGameStore.setState({
      phase: 'playing',
      elapsedMs: 240_000,
      goldSession: 12,
      goldTotal: 40,
      bossDefeated: true,
    })
    useGameStore.getState().clearStage()
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} devCheatsVisible />)
      })

      const buttons = [...container.querySelector('[data-testid="result-primary-actions"]').querySelectorAll('button')]
      expect(buttons[0].textContent.trim()).toBe('다음 스테이지 계속')

      await act(async () => buttons[0].click())

      expect(useGameStore.getState()).toMatchObject({
        currentStageId: 'stage2',
        phase: 'playing',
      })
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })

  it('keeps playtest log send out of the primary result actions', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({
      phase: 'cleared',
      elapsedMs: 240_000,
      goldSession: 12,
      goldTotal: 40,
    })
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} devCheatsVisible />)
      })

      const primaryActions = container.querySelector('[data-testid="result-primary-actions"]')
      const devTools = container.querySelector('[data-testid="result-dev-tools"]')

      expect(primaryActions).not.toBeNull()
      expect(primaryActions.textContent).not.toContain('로그 전송')
      expect(devTools).not.toBeNull()
      expect(devTools.textContent).toContain('개발 로그 전송')
    } finally {
      act(() => {
        root.unmount()
      })
    }
  })

  it('sends the full playtest log to the assistant from the dev result tool', async () => {
    seedStageEntryForTests('stage4'); useGameStore.getState().resetGame('stage4')
    useGameStore.setState({
      phase: 'cleared',
      elapsedMs: 987_000,
      goldSession: 77,
      goldTotal: 123,
    })
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ ok: true, chunks: 1 }),
    })
    const originalFetch = globalThis.fetch
    globalThis.fetch = fetchSpy
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} devCheatsVisible />)
      })

      await act(async () => {
        container.querySelector('[data-testid="result-dev-tools"] button').click()
      })

      expect(fetchSpy).toHaveBeenCalledWith('/__playtest-log/send-to-hana', expect.objectContaining({ method: 'POST' }))
      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.summary).toMatchObject({ stageId: 'stage4', result: 'cleared', goldSession: 77 })
      expect(body.message).toContain('stage: stage4')
      expect(container.querySelector('[data-testid="result-dev-tools"]').textContent).toContain('개발 로그 전송됨')
    } finally {
      globalThis.fetch = originalFetch
      act(() => {
        root.unmount()
      })
    }
  })
})

describe('stage4 HUD telegraphs', () => {
  function renderPlayingStage(stageId, elapsedMs, extra = {}) {
    seedStageEntryForTests(stageId); useGameStore.getState().resetGame(stageId)
    useGameStore.setState({
      phase: 'playing',
      elapsedMs,
      bossSpawned: false,
      matildaSpawned: false,
      ...extra,
    })
    const container = document.createElement('div')
    const root = createRoot(container)
    act(() => {
      root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
    })
    return { container, root }
  }

  it('shows the E04 projectile intro warning at stage4 e04IntroSec', () => {
    const introSec = getStageConfig('stage4').e04IntroSec
    expect(introSec).toBe(18)
    const { container, root } = renderPlayingStage('stage4', (introSec - 1) * 1000)
    try {
      expect(container.textContent).toContain('날아오는 탄환 주의')
      // 게이트(18s) 도달 이후에는 사라진다.
      act(() => {
        useGameStore.setState({ elapsedMs: introSec * 1000 })
      })
      expect(container.textContent).not.toContain('날아오는 탄환 주의')
    } finally {
      act(() => { root.unmount() })
    }
  })

  it('does NOT show the E04 intro warning on stage3 (hint-only e04IntroSec, avoids false banner)', () => {
    const introSec = getStageConfig('stage3').e04IntroSec
    const { container, root } = renderPlayingStage('stage3', (introSec - 1) * 1000)
    try {
      expect(container.textContent).not.toContain('날아오는 탄환 주의')
    } finally {
      act(() => { root.unmount() })
    }
  })

  it('shows each stage4 formation telegraph label within its lead window', () => {
    for (const telegraph of STAGE4_SPAWN_TELEGRAPHS) {
      const elapsedMs = (telegraph.sec - 1) * 1000 // sec-1 은 [sec-leadSec, sec) 구간 내
      const { container, root } = renderPlayingStage('stage4', elapsedMs)
      try {
        expect(container.textContent).toContain(telegraph.label)
      } finally {
        act(() => { root.unmount() })
      }
    }
    // 예고 개수는 리터럴이 아니라 형태 버스트 개수에서 파생한다 — 예고 없는 형태 버스트가
    // 생기면 즉시 깨지게 하는 것이 목적이다(2026-08-17 1.3배 사다리로 4 → 5가 됐다).
    expect(STAGE4_SPAWN_TELEGRAPHS.length).toBe(STAGE4_BURST_EVENTS.filter((event) => event.formation).length)
  })

  it('shows the boss warning 3s before the run-scoped randomized spawn second', () => {
    const bossSpawnSec = 173
    const { container, root } = renderPlayingStage('stage4', (bossSpawnSec - 2) * 1000, { bossSpawnSec })
    try {
      expect(container.textContent).toContain('보스 출현')
      // 스폰 시각 도달 후엔 경고를 감춘다.
      act(() => {
        useGameStore.setState({ elapsedMs: bossSpawnSec * 1000 })
      })
      expect(container.textContent).not.toContain('보스 출현')
    } finally {
      act(() => { root.unmount() })
    }
  })

  it('rotates one upgrade through the nine non-pencil weapons at full slots, wraps, and ignores same-serial rerenders', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState((state) => {
      const ownedIds = [...new Set(UPGRADES
        .map((upgrade) => UPGRADE_EFFECTS[upgrade.key])
        .filter((effect) => effect?.weapon && effect.kind !== 'acquire')
        .map((effect) => effect.weapon))]
        .filter((id) => state.weapons[id])
        .slice(0, 10)
      return {
        phase: 'levelup',
        pendingLevelUps: 1,
        player: { ...state.player, level: 20 },
        weapons: Object.fromEntries(Object.entries(state.weapons).map(([id, weapon]) => [
          id,
          ownedIds.includes(id) ? { ...weapon, active: true, level: 1 } : weapon,
        ])),
        levelUpChoiceSerial: 300,
      }
    })
    const container = document.createElement('div')
    const root = createRoot(container)

    try {
      act(() => root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />))
      const expectVisibleOwnedUpgrade = () => {
        const weaponId = useGameStore.getState().levelUpOwnedWeaponCycleIds.at(-1)
        const expectedLabels = UPGRADES
          .filter((upgrade) => UPGRADE_EFFECTS[upgrade.key]?.weapon === weaponId && UPGRADE_EFFECTS[upgrade.key]?.kind !== 'acquire')
          .map((upgrade) => getUpgradeChoiceLabel(upgrade, useGameStore.getState().weapons))
        expect([...container.querySelectorAll('[data-testid="levelup-upgrade-choice"]')]
          .some((button) => expectedLabels.includes(button.getAttribute('aria-label').split(':')[0]))).toBe(true)
      }
      const firstCycleId = useGameStore.getState().levelUpOwnedWeaponCycleIds[0]
      expect(firstCycleId).toEqual(expect.any(String))
      expectVisibleOwnedUpgrade()
      // Terry 2026-11-25: 슬롯이 꽉 차면 예약 칸은 연필을 뺀 9개 보유 무기만 돈다(연필+획득 3장 화면 금지).
      for (let serial = 301; serial <= 308; serial += 1) {
        act(() => useGameStore.setState({ levelUpChoiceSerial: serial }))
        expect(useGameStore.getState().levelUpOwnedWeaponCycleIds).toHaveLength(serial - 299)
        expectVisibleOwnedUpgrade()
      }
      const completedCycle = useGameStore.getState().levelUpOwnedWeaponCycleIds
      expect(new Set(completedCycle)).toHaveLength(9)
      expect(completedCycle).not.toContain('pencilThrow')

      act(() => useGameStore.setState({ levelUpChoiceSerial: 309 }))
      expect(useGameStore.getState().levelUpOwnedWeaponCycleIds).toEqual([firstCycleId])
      expectVisibleOwnedUpgrade()

      act(() => root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />))
      expect(useGameStore.getState().levelUpOwnedWeaponCycleIds).toEqual([firstCycleId])

      act(() => useGameStore.getState().resetGame('stage1'))
      expect(useGameStore.getState().levelUpOwnedWeaponCycleIds).toEqual([])
    } finally {
      act(() => root.unmount())
    }
  })

  it('anchors the boss warning to the real clock', () => {
    const bossSpawnSec = 173
    const { container, root } = renderPlayingStage('stage4', 51_000, { bossSpawnSec })
    try {
      act(() => {
        root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
      })
      expect(container.textContent).not.toContain('보스 출현')
      act(() => {
        useGameStore.setState({ elapsedMs: 171_000 })
      })
      expect(container.textContent).toContain('보스 출현')
      act(() => {
        useGameStore.setState({ elapsedMs: 173_000 })
      })
      expect(container.textContent).not.toContain('보스 출현')
    } finally {
      act(() => { root.unmount() })
    }
  })
})

function clickButtonByText(container, label) {
  const button = [...container.querySelectorAll('button')]
    .find((item) => item.textContent.trim() === label)
  expect(button).not.toBeUndefined()
  act(() => {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

describe('gameover final score', () => {
  // 결과창 점수와 랭킹 제출 점수가 갈리면, 사용자가 결과창에서 본 숫자를 랭킹보드에서 못 찾는다.
  // 그래서 useGameStore가 제출에 쓰는 인자(stageId / floor(elapsedMs/1000) / cleared:false)로
  // getRankingScore를 직접 불러 나온 값과 화면 텍스트를 맞춘다.
  const renderGameover = ({ elapsedMs, stageId }) => {
    vi.useFakeTimers()
    useGameStore.getState().resetGame()
    useGameStore.setState({ phase: 'gameover', elapsedMs, currentStageId: stageId, goldSession: 5, goldTotal: 11 })
    const container = document.createElement('div')
    const root = createRoot(container)
    act(() => {
      root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
    })
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    return { container, root }
  }

  it('shows the score the ranking submit would send, between the survival time and the gold line', () => {
    const { container, root } = renderGameover({ elapsedMs: 210_000, stageId: 'stage2' })
    try {
      const overlay = container.querySelector('[data-testid="gameover-result-overlay"]')
      expect(overlay).not.toBeNull()
      const finalScore = overlay.querySelector('[data-testid="gameover-final-score"]')
      expect(finalScore).not.toBeNull()

      // 게임오버는 미클리어라 탈출/보스 보너스가 붙지 않는다 — 제출부와 같은 cleared:false.
      const submittedScore = getRankingScore({ stageId: 'stage2', survivalSeconds: 210, cleared: false })
      expect(submittedScore).toBe(270)
      expect(finalScore.textContent).toContain(String(submittedScore))

      const lines = [...overlay.querySelectorAll('p')].map((line) => line.textContent)
      const survivalIndex = lines.findIndex((text) => text.includes('생존 시간'))
      const scoreIndex = lines.findIndex((text) => text.includes('최종 점수'))
      const goldIndex = lines.findIndex((text) => text.includes('획득 골드'))
      expect(survivalIndex).toBeGreaterThanOrEqual(0)
      expect(scoreIndex).toBe(survivalIndex + 1)
      expect(goldIndex).toBe(scoreIndex + 1)
    } finally {
      act(() => root.unmount())
    }
  })

  it('folds the stage bonus in, so the same survival time scores higher on a later stage', () => {
    const stage3 = renderGameover({ elapsedMs: 200_000, stageId: 'stage3' })
    try {
      // 200초 + stage3 보너스 120 = 320.
      expect(getRankingScore({ stageId: 'stage3', survivalSeconds: 200, cleared: false })).toBe(320)
      expect(stage3.container.querySelector('[data-testid="gameover-final-score"]').textContent).toContain('320')
    } finally {
      act(() => stage3.root.unmount())
    }

    const stage1 = renderGameover({ elapsedMs: 200_000, stageId: 'stage1' })
    try {
      expect(getRankingScore({ stageId: 'stage1', survivalSeconds: 200, cleared: false })).toBe(200)
      expect(stage1.container.querySelector('[data-testid="gameover-final-score"]').textContent).toContain('200')
    } finally {
      act(() => stage1.root.unmount())
    }
  })
})

describe('live score readout', () => {
  // 무한 모드의 저울질("더 버틸까 / 지금 나갈까")은 지금 점수가 보여야 성립한다.
  const renderPlaying = ({ elapsedMs, stageId = 'stage1' }) => {
    useGameStore.getState().resetGame()
    useGameStore.setState({ phase: 'playing', elapsedMs, currentStageId: stageId })
    const container = document.createElement('div')
    const root = createRoot(container)
    act(() => {
      root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />)
    })
    return { container, root }
  }

  afterEach(() => {
    setScientificNotation(false)
    setLocale('ko')
  })

  it('shows the same score the ranking would award for the run so far', () => {
    const { container, root } = renderPlaying({ elapsedMs: 210_000, stageId: 'stage2' })
    try {
      // 210초 + stage2 보너스 60 = 270. 런 중에는 아직 미클리어라 탈출 보너스가 붙지 않는다.
      expect(getRankingScore({ stageId: 'stage2', survivalSeconds: 210, cleared: false })).toBe(270)
      expect(container.textContent).toContain('270')
    } finally {
      act(() => root.unmount())
    }
  })

  it('keeps the clock readable past an hour instead of overflowing minutes', () => {
    const { container, root } = renderPlaying({ elapsedMs: 360_000 * 1000 })
    try {
      expect(container.textContent).toContain('100:00:00')
      expect(container.textContent).not.toContain('6000:00:')
    } finally {
      act(() => root.unmount())
    }
  })

  it('switches the score to scientific notation when the setting is on', () => {
    setScientificNotation(true)
    const { container, root } = renderPlaying({ elapsedMs: 360_000 * 1000 })
    try {
      expect(container.textContent).toContain('3.6e5')
      expect(container.textContent).not.toContain('360,000')
    } finally {
      act(() => root.unmount())
    }
  })
})

describe('landscape game-frame HUD fixes', () => {
  const HANGUL = /[가-힣]/

  function renderHud() {
    const container = document.createElement('div')
    const root = createRoot(container)
    act(() => { root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />) })
    return { container, root }
  }

  it('lets touches on the HUD readouts reach the canvas and keeps dims above the XP bar', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ phase: 'playing' })
    const { container, root } = renderHud()
    try {
      // VirtualJoystick starts only from touches whose target is the canvas.
      for (const testId of ['hud-hp-row', 'weapon-icon-bar', 'gold-chip']) {
        expect(container.querySelector(`[data-testid="${testId}"]`).style.pointerEvents).toBe('none')
      }
      expect(container.querySelector('[data-testid="player-xp-bar"]').style.zIndex).toBe('')
      const css = document.getElementById('hud-keyframes')?.textContent ?? ''
      // Warnings are centred by the notice stack, so their pulse only scales.
      expect(css).toContain('@keyframes bossPulse { 0%,100%{transform:scale(1)} 50%{transform:scale(1.06)} }')
      expect(css).toContain('@container (max-width:300px)')
    } finally {
      act(() => root.unmount())
    }
  })

  it('shows quest and boss-passive HUD copy without Korean in en and ja', () => {
    useGameStore.getState().resetGame('stage1')
    for (const locale of ['en', 'ja']) {
      setLocale(locale)
      useGameStore.setState({ phase: 'playing', pauseSource: null, questToast: { type: 'item', questId: 'stage1-talk-book' } })
      const { container, root } = renderHud()
      try {
        expect(container.querySelector('[data-testid="quest-item-popup"] strong').textContent).not.toMatch(HANGUL)
        act(() => useGameStore.setState({ questToast: { type: 'started', questId: 'stage1-talk-book' } }))
        expect(container.querySelector('[data-testid="quest-reward"]').textContent).not.toMatch(HANGUL)
        act(() => useGameStore.setState({ questToast: null, phase: 'paused', pauseSource: 'quest' }))
        const passive = container.querySelector('#quest-inventory-panel section:last-of-type')
        expect(passive.getAttribute('aria-label')).not.toMatch(HANGUL)
        expect(passive.querySelector('h3').textContent).not.toMatch(HANGUL)
        expect(passive.querySelector('[role="listitem"]').getAttribute('aria-label')).not.toMatch(HANGUL)
      } finally {
        act(() => root.unmount())
      }
    }
  })
})
