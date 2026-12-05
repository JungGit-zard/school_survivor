// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import PopupMascotTitle, { MASCOT_IDS, POPUP_MASCOTS } from './PopupMascotTitle.jsx'

// 제목 있는 팝업 전부 — 팝업 키가 실제 그 파일 제목에 붙어 있는지 소스로 확인한다.
const POPUP_FILES = {
  levelUp: 'HUD.jsx',
  pause: 'HUD.jsx',
  escapeSuccess: 'HUD.jsx',
  gameOver: 'HUD.jsx',
  exitConfirm: 'HUD.jsx',
  questBag: 'HUD.jsx',
  vending: 'StageVendingPrompt.jsx',
  stageShop: 'StageShopCard.jsx',
  coinShop: 'CoinShop.jsx',
  weaponModal: 'WeaponModal.jsx',
  abilityModal: 'AbilityModal.jsx',
  settings: 'LobbySettingsModal.jsx',
  consent: 'ConsentGate.jsx',
  musicRoom: 'MusicRoomModal.jsx',
  roomRadio: 'RosariRadioPanel.jsx',
  roomRecord: 'RosariRecordPanel.jsx',
  roomRibbon: 'RosariRoom.jsx',
  roomWardrobe: 'RosariRoom.jsx',
  outfitTable: 'RosariWardrobePanel.jsx',
  roomSignIn: 'RosariRoomSignInPopup.jsx',
  titleCheat: 'TitleScreen.jsx',
  missions: 'MissionCenter.jsx',
  missionGuestLock: 'MissionCenter.jsx',
  updateNotes: 'UpdateNotesModal.jsx',
  stageRanking: 'StageRanking.jsx',
  userRanking: 'UserRanking.jsx',
  zombieBoard: 'ZombieBoard.jsx',
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root
let host
function render(node) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => { root.render(node) })
}
afterEach(() => {
  act(() => { root?.unmount() })
  host?.remove()
  root = null
  host = null
})

describe('PopupMascotTitle', () => {
  it('every listed popup has a mascot in the one map, and the map lists nothing extra', () => {
    expect(Object.keys(POPUP_MASCOTS).sort()).toEqual(Object.keys(POPUP_FILES).sort())
    for (const mascot of Object.values(POPUP_MASCOTS)) expect(MASCOT_IDS).toContain(mascot)
  })

  it.each(Object.entries(POPUP_FILES))('%s title in %s renders its mascot', (popup, file) => {
    const src = readFileSync(resolve(process.cwd(), 'src/components', file), 'utf8')
    expect(src).toContain(`<PopupMascotTitle popup="${popup}">`)

    render(<h2><PopupMascotTitle popup={popup}>제목</PopupMascotTitle></h2>)
    const mascots = host.querySelectorAll('[data-testid="popup-mascot"]')
    expect(mascots).toHaveLength(1)
    const mascot = mascots[0]
    expect(mascot.getAttribute('data-mascot')).toBe(POPUP_MASCOTS[popup])
    expect(mascot.getAttribute('aria-hidden')).toBe('true')
    // 마스코트는 제목 첫 글자 바로 앞, 제목 글자는 그대로.
    expect(mascot.nextElementSibling.textContent).toBe('제목')
    expect(host.querySelector('h2').textContent).toBe('제목')
  })

  it('uses all five mascots by mood', () => {
    expect(new Set(Object.values(POPUP_MASCOTS))).toEqual(new Set(MASCOT_IDS))
    expect(POPUP_MASCOTS.gameOver).toBe('zombie_student')
    expect(POPUP_MASCOTS.vending).toBe('nikuo')
    expect(POPUP_MASCOTS.settings).toBe('rosari')
    expect(POPUP_MASCOTS.updateNotes).toBe('zombie_teacher')
  })
})
