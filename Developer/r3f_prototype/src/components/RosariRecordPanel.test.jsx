// @vitest-environment jsdom
// 로자리의 방 기록 선반 패널: 공개 스테이지 트로피(클리어/잠김), 쓰러뜨린 보스 이름, 최고 점수, 닫기, 44px, 세로/가로 배치.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RosariRecordPanel, { RosariRecordButton, getRecordShelfRows } from './RosariRecordPanel.jsx'
import { ROOM_RECORD_STAGE_IDS } from '../lib/stageConfig.js'
import { setLocale } from '../lib/i18n.js'
import ko from '../lib/locales/ko.js'
import en from '../lib/locales/en.js'
import ja from '../lib/locales/ja.js'

let root, container

const render = (element) => act(() => root.render(element))
const q = (selector) => container.querySelector(selector)
const qa = (selector) => [...container.querySelectorAll(selector)]
const click = (element) => act(() => { element.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
const RECORDS = { stagesCleared: [1, 2, 3], bossesDefeated: ['B01', 'B03', 'B10'], bestScore: 12345 }

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  setLocale('ko')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  setLocale('ko')
  vi.unstubAllGlobals()
})

describe('RosariRecordPanel', () => {
  it('닫혀 있으면 아무것도 그리지 않는다', () => {
    render(<RosariRecordPanel open={false} onClose={() => {}} records={RECORDS} />)
    expect(container.innerHTML).toBe('')
  })

  it('공개 스테이지(S1~S7) 전부 트로피 줄로 보이고, 깬 곳은 클리어·못 깬 곳은 잠김 실루엣', () => {
    // 2026-12-01: 선반이 일곱 칸으로 넓어져 S7(학교 앞 마을)도 방 기록 줄에 들어온다. 초안 S8은 숨긴다.
    expect(ROOM_RECORD_STAGE_IDS).toEqual(['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7'])
    render(<RosariRecordPanel open onClose={() => {}} records={RECORDS} />)
    const rows = qa('[data-room-record-stage]')
    expect(rows.map((row) => row.getAttribute('data-room-record-stage'))).toEqual(ROOM_RECORD_STAGE_IDS)
    expect(rows.map((row) => row.getAttribute('data-room-record-trophy'))).toEqual(['cleared', 'cleared', 'cleared', 'locked', 'locked', 'locked', 'locked'])
    expect(q('[data-room-record-stage="stage1"]').textContent).toBe('Stage 1클리어')
    expect(q('[data-room-record-stage="stage4"]').textContent).toBe('Stage 4아직 못 깸')
    expect(q('[data-room-record-stage="stage7"]').textContent).toBe('Stage 7아직 못 깸')
    expect(q('[data-room-record-stage="stage8"]')).toBe(null)
  })

  it('Stage 7을 깨고 학원 원장을 쓰러뜨리면 트로피와 보스 이름이 보인다', () => {
    render(<RosariRecordPanel open onClose={() => {}} records={{ stagesCleared: [7], bossesDefeated: ['B11'], bestScore: 1 }} />)
    expect(q('[data-room-record-stage="stage7"]').getAttribute('data-room-record-trophy')).toBe('cleared')
    expect(q('[data-room-record-stage="stage7"]').textContent).toBe('Stage 7클리어')
    expect(q('[data-room-record-boss="B11"]').textContent).toBe('Stage 7학원 원장 좀비')
  })

  it('쓰러뜨린 보스를 스테이지 순서대로 도감 이름으로 보여 준다', () => {
    render(<RosariRecordPanel open onClose={() => {}} records={RECORDS} />)
    const bosses = qa('[data-room-record-boss]')
    expect(bosses.map((boss) => boss.getAttribute('data-room-record-boss'))).toEqual(['B01', 'B03', 'B10'])
    expect(bosses[0].textContent).toBe('Stage 1수학 선생님 좀비')
    expect(bosses[2].textContent).toBe('Stage 5교감 좀비')
    expect(q('[data-room-record-bosses-empty]')).toBe(null)
  })

  it('스테이지 ID로 넘긴 보스 기록도 그 스테이지 보스로 친다(Stage 6 = 교장 선생님 좀비)', () => {
    expect(getRecordShelfRows({ bossesDefeated: ['stage6'] }).bosses.map((stage) => stage.bossType)).toEqual(['B05'])
  })

  it('최고 점수는 천 단위 쉼표로, 기록이 없으면 0점과 빈 보스 안내', () => {
    render(<RosariRecordPanel open onClose={() => {}} records={RECORDS} />)
    expect(q('[data-room-record-best]').textContent).toBe('최고 점수12,345점')
    render(<RosariRecordPanel open onClose={() => {}} />)
    expect(q('[data-room-record-best]').textContent).toBe('최고 점수0점')
    expect(qa('[data-room-record-trophy="locked"]').length).toBe(ROOM_RECORD_STAGE_IDS.length)
    expect(q('[data-room-record-bosses-empty]').textContent).toBe('아직 쓰러뜨린 보스가 없어요')
  })

  it('× 와 Escape로 닫힌다. Escape는 방(타이틀로 돌아가기)까지 가지 않는다', () => {
    const onClose = vi.fn()
    const roomEscape = vi.fn()
    window.addEventListener('keydown', roomEscape)
    render(<RosariRecordPanel open onClose={onClose} records={RECORDS} />)
    expect(document.activeElement).toBe(q('[data-room-record-close]'))
    click(q('[data-room-record-close]'))
    expect(onClose).toHaveBeenCalledTimes(1)
    act(() => { q('[data-room-record-close]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(roomEscape).not.toHaveBeenCalled()
    window.removeEventListener('keydown', roomEscape)
  })

  it('닫기 버튼은 44px 이상 터치 타깃', () => {
    render(<RosariRecordPanel open onClose={() => {}} records={RECORDS} />)
    const buttons = qa('button')
    expect(buttons.length).toBe(1)
    expect(parseFloat(buttons[0].style.minHeight)).toBeGreaterThanOrEqual(44)
    expect(parseFloat(buttons[0].style.minWidth)).toBeGreaterThanOrEqual(44)
  })

  it('세로 화면은 높이 40% 이하 아래 시트, 가로 화면은 오른쪽 패널. 가로 넘침 없이 세로로만 스크롤', () => {
    render(<RosariRecordPanel open onClose={() => {}} records={RECORDS} sheet="bottom" />)
    let panel = q('[data-room-record-panel]')
    expect(panel.getAttribute('data-room-record-sheet')).toBe('bottom')
    expect(panel.style.maxHeight).toBe('40%')
    expect(panel.style.left).toBe('4px')
    expect(panel.style.right).toBe('4px')
    expect(panel.style.overflow).toBe('hidden')
    render(<RosariRecordPanel open onClose={() => {}} records={RECORDS} sheet="side" />)
    panel = q('[data-room-record-panel]')
    expect(panel.getAttribute('data-room-record-sheet')).toBe('side')
    expect(panel.style.right).toBe('4px')
    expect(panel.style.top).toBe('4px')
    const scroll = q('[data-room-record-scroll]')
    expect(scroll.style.overflowY).toBe('auto')
    expect(scroll.style.overflowX).toBe('hidden')
  })

  it('패널 문구는 세 언어 모두에 있고, 영어·일본어로도 보스 이름이 나온다', () => {
    const keys = Object.keys(ko).filter((key) => key.startsWith('roomRecord.'))
    expect(keys.length).toBeGreaterThanOrEqual(12)
    for (const dict of [en, ja]) for (const key of keys) expect(typeof dict[key], key).toBe('string')
    setLocale('en')
    render(<RosariRecordPanel open onClose={() => {}} records={RECORDS} />)
    expect(q('[data-room-record-boss="B01"]').textContent).toContain('Math Teacher Zombie')
    expect(q('[data-room-record-best]').textContent).toContain('12,345 pts')
    setLocale('ja')
    render(<RosariRecordPanel open onClose={() => {}} records={RECORDS} sheet="side" />)
    expect(q('[data-room-record-boss="B10"]').textContent).toContain('教頭ゾンビ')
  })
})

describe('RosariRecordButton', () => {
  it('선반에서 멀면 누를 수 없고, 가까우면 「기록 보기」, 열려 있으면 「기록 닫기」', () => {
    const onToggle = vi.fn()
    render(<RosariRecordButton near={false} open={false} onToggle={onToggle} />)
    expect(q('[data-room-record-open]').disabled).toBe(true)
    render(<RosariRecordButton near open={false} onToggle={onToggle} />)
    expect(q('[data-room-record-open]').textContent).toBe('기록 보기')
    click(q('[data-room-record-open]'))
    expect(onToggle).toHaveBeenCalledTimes(1)
    render(<RosariRecordButton near={false} open onToggle={onToggle} />)
    expect(q('[data-room-record-open]').disabled).toBe(false)
    expect(q('[data-room-record-open]').textContent).toBe('기록 닫기')
    expect(parseFloat(q('[data-room-record-open]').style.minHeight)).toBeGreaterThanOrEqual(44)
  })
})
