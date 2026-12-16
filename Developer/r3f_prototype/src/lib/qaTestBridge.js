// 테스트 페이지 ↔ 게임 컴포넌트 다리(2026-12-12). 순수 모듈 — qaSandbox.js만 읽는다.
// 테스트 페이지 버튼이 요청을 넣고, 게임 컴포넌트(Enemies·Player·Enemy)가 다음 프레임에 꺼내 쓴다.
// QA 샌드박스 판이 아닐 때는 모든 setter/request가 false, take/peek가 null·0을 돌려준다 —
// 일반 판은 프레임마다 isQaSandboxRunActive() 한 번 말고는 아무 비용도 내지 않는다.
// 이름은 고정이다: P1~P5 패키지가 이 이름으로 코딩한다.
import { isQaSandboxRunActive } from './qaSandbox.js'

export const QA_SPAWN_QUEUE_MAX = 32
const SPAWN_KINDS = new Set(['enemy', 'boss', 'formation', 'burstRow', 'doge', 'lineup'])

let startSec = 0
let skipToSec = 0
let spawnQueue = []
let arenaEmpty = false
let teleport = null
let appearance = null

const active = () => isQaSandboxRunActive()

export function resetQaTestBridge() {
  startSec = 0
  skipToSec = 0
  spawnQueue = []
  arenaEmpty = false
  teleport = null
  appearance = null
}

// 판 시작 시각(초). Enemies 초기화 효과가 한 번 꺼내 간다(takeQaStartSec).
export function setQaStartSec(sec) {
  if (!active()) return false
  startSec = Number.isFinite(sec) && sec > 0 ? sec : 0
  return startSec > 0
}

export function takeQaStartSec() {
  const sec = startSec
  startSec = 0
  return active() ? sec : 0
}

// 앞으로 건너뛰기: 목표 시각(초). Enemies 프레임 루프가 꺼내 간다.
export function requestQaSkip(toSec) {
  if (!active() || !(Number.isFinite(toSec) && toSec > 0)) return false
  skipToSec = Math.max(skipToSec, toSec)
  return true
}

export function takeQaSkipSec() {
  const sec = skipToSec
  skipToSec = 0
  return active() ? sec : 0
}

// req = {kind:'enemy',type,count=1,placement:'near'|'ring'} | {kind:'boss',type}
//     | {kind:'formation',name:'runZombieCrew'|'stage2GuardChase'|'santaSleigh'} | {kind:'burstRow',index}
//     | {kind:'doge'} | {kind:'lineup'}
export function requestQaSpawn(req) {
  if (!active() || !req || !SPAWN_KINDS.has(req.kind)) return false
  if (spawnQueue.length >= QA_SPAWN_QUEUE_MAX) return false
  spawnQueue.push(Object.freeze({ ...req }))
  return true
}

// fn(req)를 요청마다 한 번 부르고 큐를 비운다. 돌려준 값 = 처리한 요청 수.
export function drainQaSpawns(fn) {
  if (spawnQueue.length === 0) return 0
  const list = spawnQueue
  spawnQueue = []
  if (!active()) return 0
  for (const req of list) fn(req)
  return list.length
}

// 빈 경기장: 예약 웨이브·초과시간·빈 화면 채우기 없이 시작한다(Enemies 초기화 효과가 읽는다).
export function setQaArenaEmpty(on) {
  if (!active()) return false
  arenaEmpty = on === true
  return true
}

export function isQaArenaEmpty() {
  return active() && arenaEmpty
}

export function requestQaTeleport(pos) {
  if (!active() || !pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return false
  teleport = { x: pos.x, z: pos.z }
  return true
}

export function takeQaTeleport() {
  const pos = teleport
  teleport = null
  return active() ? pos : null
}

// 이번 샌드박스 판의 로자리 모델/옷 덮어쓰기(Player.jsx loadSavedPlayerAppearance가 먼저 본다).
export function setQaAppearance(id) {
  if (!active()) return false
  appearance = typeof id === 'string' && id ? id : null
  return true
}

export function getQaAppearance() {
  return active() ? appearance : null
}
