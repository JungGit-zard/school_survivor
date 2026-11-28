// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const scene = vi.hoisted(() => ({ props: null }))
vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children }) => { scene.props = children.props.children.props; return null },
  useFrame: vi.fn(), useThree: vi.fn(), useStore: vi.fn(),
}))
vi.mock('@react-three/drei', () => ({ Html: ({ children }) => children, useGLTF: Object.assign(vi.fn(), { preload: vi.fn(), clear: vi.fn() }) }))
import RosariRoom, { readRosariRoomRecords } from './RosariRoom.jsx'
import { roomRadio } from '../lib/roomRadio.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } from '../lib/firebaseProgress.js'

let container, root
const q = (selector) => container.querySelector(selector)
const click = (node) => act(() => { node.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
const key = (k) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })) })
const near = (prop) => act(() => scene.props.onNearbyPropChange(prop))
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  container = document.createElement('div'); document.body.append(container)
  root = createRoot(container)
  act(() => root.render(<RosariRoom onBack={vi.fn()} />))
})
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); _resetFirebaseProgressForTests() })

describe('Rosari room furniture reactions', () => {
  it('opens the record panel at the shelf and closes it when walking away', () => {
    expect(q('[data-room-record-panel]')).toBeNull()
    near('shelf')
    expect(q('[data-room-record-panel]')).not.toBeNull()
    expect(q('[data-room-record-open]').getAttribute('aria-expanded')).toBe('true')
    near(null)
    expect(q('[data-room-record-panel]')).toBeNull()
    expect(q('[data-room-record-open]')).toBeNull()
  })

  it('sits on the bed and gets up again (button, E key and Escape)', () => {
    near('bed')
    const bed = q('[data-room-action="bed"]')
    expect(bed.textContent).toBe('침대에 앉기')
    click(bed)
    expect(scene.props.seated).toBe(true)
    expect(q('[data-room-action="bed"]').textContent).toBe('일어나기')
    key('Escape')
    expect(scene.props.seated).toBe(false)
    key('e')
    expect(scene.props.seated).toBe(true)
    act(() => scene.props.onStandUp())
    expect(scene.props.seated).toBe(false)
  })

  it('pets the dolls (hearts trigger) without touching the music', () => {
    const stop = vi.spyOn(roomRadio, 'stop')
    near('plush')
    click(q('[data-room-action="pet"]'))
    click(q('[data-room-action="pet"]'))
    expect(scene.props.petCount).toBe(2)
    expect(stop).not.toHaveBeenCalled()
    stop.mockRestore()
  })

  it('vanity: the mirror view frames Rosari with today\'s outfit and blocks walking; the ribbon box is look-only', () => {
    near('vanity')
    click(q('[data-room-action="mirror"]'))
    expect(scene.props.mirrorOpen).toBe(true)
    expect(q('[data-room-mirror-caption]').textContent).toContain('학교 교복')
    expect(container.querySelector('[aria-label="이동: 위"]').disabled).toBe(true)
    key('Escape')
    expect(scene.props.mirrorOpen).toBe(false)
    click(q('[data-room-action="ribbons"]'))
    const pink = q('[data-room-ribbon="pink"]')
    click(pink)
    expect(q('[data-room-ribbon="pink"]').getAttribute('aria-pressed')).toBe('true')
    expect(q('[data-room-ribbon-panel]').textContent).toContain('분홍 리본')
    near(null)
    expect(q('[data-room-ribbon-panel]')).toBeNull()
  })
})

describe('readRosariRoomRecords', () => {
  it('reads the account records already kept (clears, boss defeats), never writes', () => {
    _seedHydratedFirebaseProgressForTests({ uid: 'room-test' }, {
      schemaVersion: 1,
      profile: { uid: 'room-test', displayName: '', nickname: '' },
      progress: { goldTotal: 0, records: { stage1Clears: 2, stage3Clears: 1, bestSurvivalSeconds: 200, stage3BestSurvivalSec: 210 } },
      ledgerSummary: { bossDefeats: { stage1BossDefeats: 1, stage6BossDefeats: 1 } },
    })
    const records = readRosariRoomRecords()
    expect(records.stagesCleared).toEqual([1, 3])
    expect(records.bossesDefeated).toEqual(['B01', 'B05'])
    expect(records.bestScore).toBeGreaterThanOrEqual(0)
  })
})
