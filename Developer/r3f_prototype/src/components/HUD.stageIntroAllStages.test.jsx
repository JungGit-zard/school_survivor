// @vitest-environment jsdom
// Stage 1~8 스토리 인트로: 스테이지마다 자기 첫 대사를 띄우고, 마지막 탭에 플레이를 시작한다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('./Enemy.jsx', () => ({ ENEMY_SIZE_MULTIPLIER: 1, ENEMY_STATS: {} }))
vi.mock('../lib/sfxEvents.js', () => ({ emitSfx: vi.fn() }))
vi.mock('../lib/dialogueVoice.js', () => ({ playDialogueVoice: () => () => {}, stopDialogueVoice: () => {} }))
vi.mock('./Weapons/Starlink.jsx', () => ({ dispatchStarlinkCheatCrash: () => {} }))
import HUD from './HUD.jsx'
import { useGameStore, STAGE_INTRO_IDS } from '../store/useGameStore.js'
import { getDialogueText } from '../dialogues/dialogueStore.js'

const INTRO_STAGES = ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7', 'stage8']

let root, container, initial
const line = () => container.querySelector('[role="dialog"] [aria-live="polite"]')?.textContent
const tap = () => act(() => { container.querySelector('[data-testid="stage-intro-catcher"]').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  initial = useGameStore.getState()
  useGameStore.setState({ studentDialogue: null, questToast: null, introDialogue: null })
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
  act(() => root.render(<HUD devCheatsVisible={false} />))
})
afterEach(() => {
  act(() => root.unmount()); container.remove()
  useGameStore.setState(initial, true)
})

describe('stage intro for Stages 1-8', () => {
  it.each(INTRO_STAGES)('%s shows its own lines and the last tap starts play', (stageId) => {
    const ids = STAGE_INTRO_IDS[stageId]
    expect(ids).toHaveLength(3)
    act(() => useGameStore.getState().startStageIntro(stageId))
    expect(line()).toBe(getDialogueText(`intro.${stageId}.001`))
    expect(container.querySelector('[data-testid="stage-intro-portrait"]')).not.toBeNull()
    tap(); expect(line()).toBe(getDialogueText(ids[1]))
    tap(); expect(line()).toBe(getDialogueText(ids[2]))
    tap()
    const s = useGameStore.getState()
    expect({ phase: s.phase, pauseSource: s.pauseSource, introDialogue: s.introDialogue })
      .toEqual({ phase: 'playing', pauseSource: null, introDialogue: null })
    expect(container.querySelector('[data-testid="stage-intro-catcher"]')).toBeNull()
  })

  it('stage lines are distinct per stage', () => {
    const firsts = INTRO_STAGES.map((id) => getDialogueText(`intro.${id}.001`))
    expect(new Set(firsts).size).toBe(INTRO_STAGES.length)
  })

  // stage7은 2026-12-01 공개와 함께, stage8은 2026-12-06(숨김 초안이지만 대사 먼저)에 인트로가 생겼다. 대사 없는 초안 대표는 stage9로 본다.
  it('draft stages (9-10) have no intro and startStageIntro is a no-op', () => {
    const before = useGameStore.getState().phase
    act(() => useGameStore.getState().startStageIntro('stage9'))
    expect(useGameStore.getState().introDialogue).toBeNull()
    expect(useGameStore.getState().phase).toBe(before)
  })

  // spec56 B §10-2: 교무실 개편 인트로 3줄 (옛 체육교사 재대결 문구 교체).
  it('stage5 intro reads the staff-room rewrite in ko/en/ja', () => {
    const expected = {
      ko: ['급식실을 나오니 중앙 현관이다. 현관 옆 교무실에… 선생님 좀비들이 전부 모여 있다.', '교감 선생님 좀비가 결재 도장을 들었다. 책상 사이 길을 잘 골라야 해.', '현관만 뚫으면 운동장이야. 여기서 끝낼 수는 없어!'],
      en: ['Past the cafeteria is the main entrance. And in the staff room next to it… every teacher zombie is gathered.', 'The Vice Principal Zombie raises an approval stamp. I have to pick my path between the desks.', "Break through the entrance and it's the schoolyard. I can't stop here!"],
      ja: ['給食室を出ると中央玄関だ。玄関の隣の職員室に…先生ゾンビが全員集まっている。', '教頭先生ゾンビが決裁印を構えた。机の間の道をうまく選ばないと。', '玄関さえ抜ければ運動場だ。ここで終わるわけにはいかない！'],
    }
    for (const [locale, lines] of Object.entries(expected)) {
      expect(STAGE_INTRO_IDS.stage5.map((id) => getDialogueText(id, locale)), locale).toEqual(lines)
    }
  })

  // spec56 C-10-1: Stage 6 인트로 3줄과 1부 엔딩 3줄은 세 로케일 모두 실제 번역으로 존재한다(한국어 폴백 금지).
  it('stage6 intro and part-1 ending lines exist in ko/en/ja', () => {
    const ids = ['intro.stage6.001', 'intro.stage6.002', 'intro.stage6.003', 'ending.part1.001', 'ending.part1.002', 'ending.part1.003']
    expect(getDialogueText('intro.stage6.001', 'ko')).toBe('현관문을 밀고 나오자 햇빛이 쏟아졌다. 드디어 밖… 아니, 운동장이다.')
    expect(getDialogueText('ending.part1.003', 'en')).toBe("Escape from Zombie School: Part 1 complete. But school isn't over yet!")
    for (const id of ids) {
      expect(getDialogueText(id, 'ko'), id).toMatch(/[가-힣]/)
      for (const locale of ['en', 'ja']) expect(getDialogueText(id, locale), `${locale}/${id}`).not.toMatch(/[가-힣]/)
    }
  })

  // 2026-12-01 Terry "다 만들어": 스테이지 7 = 2부 첫 판. 1부 엔딩 첫 줄(정문을 지나 아스팔트로) 바로 다음 장면에서 시작한다.
  // 니쿠오의 대사는 「타려면 타라」 한 줄뿐 — 인트로는 니쿠오의 말을 옮기지 않고, 니쿠오가 로사리를 구하거나 기다린다고 하지 않는다.
  it('stage7 intro opens part 2 after the gate line, in ko/en/ja, without new Nikuo lines', () => {
    expect(STAGE_INTRO_IDS.stage7).toEqual(['intro.stage7.001', 'intro.stage7.002', 'intro.stage7.003'])
    const ko = STAGE_INTRO_IDS.stage7.map((id) => getDialogueText(id, 'ko'))
    expect(ko).toEqual([
      '정문 밖 아스팔트 길. 조용할 줄 알았는데… 학교 앞 골목까지 좀비 천지다.',
      '노란 학원 버스가 도로를 쌩쌩 지나간다. 좀비든 나든 안 가려… 버스가 오면 도로에서 빠져!',
      '마을 끝에 니쿠오의 바이크가 세워져 있다. 탈지 말지는… 일단 거기까지 가서 정하자!',
    ])
    // 1부 엔딩 첫 줄의 "아스팔트"를 이어받는다.
    expect(getDialogueText('ending.part1.001', 'ko')).toMatch(/아스팔트/)
    expect(ko[0]).toMatch(/^정문 밖 아스팔트/)
    for (const id of STAGE_INTRO_IDS.stage7) {
      for (const locale of ['en', 'ja']) expect(getDialogueText(id, locale), `${locale}/${id}`).not.toMatch(/[가-힣]/)
      for (const locale of ['ko', 'en', 'ja']) {
        const text = getDialogueText(id, locale)
        expect(text, `${locale}/${id}`).not.toBe(id)
        // 니쿠오의 한 줄을 인트로에 옮기지 않는다.
        expect(text).not.toContain(getDialogueText('transition.stage7.nikuo.001', locale).replace(/[.。]$/, ''))
        // 구해 주거나 기다려 주는 니쿠오는 없다.
        expect(text).not.toMatch(/구하러|데리러|기다려|rescue|waiting for me|迎えに|助けに/)
      }
    }
  })

  // 2026-12-06 스테이지 8 「새싹 상점가」 인트로(기획 §10을 바탕으로 4가지: 마을을 지나 상점가로 · 골드로 사는 가게 · 반짝 세일 · 남문 밖 니쿠오의 바이크).
  // 니쿠오의 대사는 「타려면 타라」 한 줄뿐 — 옮기지 않고, 니쿠오가 로사리를 구하거나 기다린다고 하지 않는다. 일본어 스테이지 이름은 「新芽商店街」.
  it('stage8 intro enters the market from the village, in ko/en/ja, without new Nikuo lines', () => {
    expect(STAGE_INTRO_IDS.stage8).toEqual(['intro.stage8.001', 'intro.stage8.002', 'intro.stage8.003'])
    const ko = STAGE_INTRO_IDS.stage8.map((id) => getDialogueText(id, 'ko'))
    expect(ko).toEqual([
      '학교 앞 마을을 지나 새싹 상점가 북문으로 들어섰다. 장날인데… 손님도 상인도 반은 좀비다.',
      '가게에선 골드로 살 수 있어. 「반짝 세일!」 종이 울리면 반값! 대신 좀비 손님도 우르르.',
      '남문 밖에 니쿠오의 바이크가 서 있다. 노점은 부수지 말자… 아저씨들 화나면 진짜 무섭거든!',
    ])
    expect(getDialogueText('intro.stage8.001', 'en')).toMatch(/Sprout Market Street/)
    expect(getDialogueText('intro.stage8.001', 'ja')).toMatch(/新芽商店街/)
    expect(getDialogueText('intro.stage8.003', 'ko')).toMatch(/니쿠오의 바이크/)
    for (const id of STAGE_INTRO_IDS.stage8) {
      for (const locale of ['en', 'ja']) expect(getDialogueText(id, locale), `${locale}/${id}`).not.toMatch(/[가-힣]/)
      for (const locale of ['ko', 'en', 'ja']) {
        const text = getDialogueText(id, locale)
        expect(text, `${locale}/${id}`).not.toBe(id)
        expect(text).not.toContain(getDialogueText('transition.stage7.nikuo.001', locale).replace(/[.。]$/, ''))
        expect(text).not.toMatch(/구하러|데리러|기다려|rescue|waiting for me|迎えに|助けに/)
      }
    }
  })
})
