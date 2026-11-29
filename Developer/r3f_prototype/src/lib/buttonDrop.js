// 단추(의상 화폐) 드롭 — Terry 2026-11-29. 좀비 처치마다(일반·엘리트·보스·미니보스·마틸다 전부) 1/300 확률로
// 죽은 자리에 단추 하나가 떨어진다. 로사리가 주우면 useGameStore.addRunButtons(1).
// 예외: 산타 좀비(XSG·XSL)는 이 1/300 대신 50% 확정 단추(placeButtonDrop, lib/santaEvent.js rollSantaKillDrop).
// 한 스테이지 상한 MAX_RUN_BUTTONS(30): 이미 주운 수 + 바닥에 떨어져 있는 수가 30이면 더 떨어뜨리지 않는다.
// 판정은 순수 함수(shouldDropButton) + 굴림 함수 주입(rollButtonDrop)이라 시드 rng로 테스트한다.
// 바닥 단추 목록·그리기는 components/ButtonPickups.jsx가 맡는다(이 모듈을 구독).
import { MAX_RUN_BUTTONS } from './outfitButtonPrices.js'

export const BUTTON_DROP_CHANCE = 1 / 300

let fieldButtons = 0
const listeners = new Set()

// 스테이지 상한 판정만(확률 없음). 이미 주운 수 + 바닥 수가 MAX_RUN_BUTTONS 미만이면 하나 더 놓을 수 있다.
export function hasButtonRoom(collectedThisStage = 0, onField = fieldButtons) {
  return Math.max(0, collectedThisStage) + Math.max(0, onField) < MAX_RUN_BUTTONS
}

export function shouldDropButton(roll, collectedThisStage = 0, onField = 0) {
  if (!Number.isFinite(roll) || roll < 0 || roll >= BUTTON_DROP_CHANCE) return false
  return hasButtonRoom(collectedThisStage, onField)
}

function toFieldXZ(position) {
  const x = Array.isArray(position) ? position[0] : position?.x
  const z = Array.isArray(position) ? position[2] : position?.z
  return Number.isFinite(x) && Number.isFinite(z) ? [x, z] : null
}

// 처치 한 번. 떨어뜨렸으면 true. rng는 [0,1) 함수(기본 Math.random — 적 시뮬레이션의 다른 드롭과 같다).
export function rollButtonDrop(position, collectedThisStage, rng = Math.random) {
  if (!toFieldXZ(position)) return false
  if (!shouldDropButton(rng(), collectedThisStage, fieldButtons)) return false
  return placeButtonDrop(position, collectedThisStage)
}

// 확률 없이 단추 하나를 놓는다(산타 좀비 확정 드롭 — lib/santaEvent.js rollSantaKillDrop).
// 스테이지 상한·바닥 집계·구독자 알림은 rollButtonDrop과 같은 길이라 줍기·저장·+30 규칙이 그대로다.
export function placeButtonDrop(position, collectedThisStage) {
  const xz = toFieldXZ(position)
  if (!xz) return false
  if (!hasButtonRoom(collectedThisStage, fieldButtons)) return false
  const [x, z] = xz
  fieldButtons += 1
  const pos = [x, 0, z]
  listeners.forEach((fn) => {
    try { fn(pos) } catch { /* 그리기 실패가 처치 처리를 막으면 안 된다. */ }
  })
  return true
}

// 바닥 단추가 주워졌거나 사라졌을 때.
export function releaseFieldButton() {
  fieldButtons = Math.max(0, fieldButtons - 1)
}

export function getFieldButtonCount() {
  return fieldButtons
}

// 스테이지가 새로 시작될 때(ButtonPickups 마운트 = gameKey 리마운트).
export function resetButtonDrops() {
  fieldButtons = 0
}

export function subscribeButtonDrop(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
