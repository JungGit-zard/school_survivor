// 노점 주인 몸 자세(뼈만) — 스7 붕어빵 아저씨와 스8 노점 주인 4명이 같은 리그(bungeoppangStallModel.js buildVendorParts)를 쓴다.
// 스7 VillageBungeoppangStall.jsx에서 그대로 옮긴 것(값 하나도 바꾸지 않음). 머리 김·얼굴 붉힘은 부르는 쪽.
// t = 계속 흐르는 시간(초), pt = 지금 단계에 들어온 뒤 시간(초). 할당 없음. react(선택) = 노점이 깎일 때 주인 반응(아래).
import { VENDOR_PHASE, stallWearLevel } from '../lib/bungeoppangStall.js'

// ── 노점이 깎일 때 주인 반응(2026-12-06 Terry "리어카 전체가 좀비처럼 타격받는 것처럼", threemini) ──
// 가게 자리에서 평소 자세(IDLE)일 때만 — 분노·추격·예고·난타·한숨·돌아옴·앉음, 덮개·셔터·부서짐 뒤에는 없다.
// 맞을 때마다 움찔(VENDOR_FLINCH_SEC). 마모 1단계(HP 66% 이하): 리어카 쪽으로 돌아보고 가끔 고개를 젓는다.
// 마모 2단계(33% 이하): 한 팔을 흔들고 머리 위에 작은 김(김은 부르는 쪽 — 이미 있는 머리 김 메시를 켠다).
export const VENDOR_FLINCH_SEC = 0.28
export const VENDOR_HEAD_SHAKE = Object.freeze({ periodSec: 2.4, shakeSec: 0.6, rad: 0.32, hz: 28 })

export function isVendorCalmAtStall(phase, stall) {
  return phase === VENDOR_PHASE.IDLE && !!stall && !stall.broken && !stall.shuttered
}
/** 0 평소 · 1 돌아보며 고개 젓기(마모 1) · 2 팔 흔들기 + 머리 김(마모 2). 가게 자리 평소 자세가 아니면 0. */
export function vendorStallMood(phase, stall, rules) {
  if (!isVendorCalmAtStall(phase, stall)) return 0
  return Math.min(2, stallWearLevel(stall, rules))
}

const clampRad = (a, m) => Math.max(-m, Math.min(m, a))
// react = { flinch 0..1, mood 0|1|2, rel = 주인 정면에서 리어카 가운데까지 각(rad) }. IDLE 자세 위에 더한다(할당 없음).
function applyStallReaction(b, react, t) {
  if (react.mood >= 1) {
    const rel = clampRad(react.rel, 1.3)
    b.body.rotation.y = rel * 0.35
    const cyc = t % VENDOR_HEAD_SHAKE.periodSec
    const shake = cyc < VENDOR_HEAD_SHAKE.shakeSec ? Math.sin(cyc * VENDOR_HEAD_SHAKE.hz) * VENDOR_HEAD_SHAKE.rad * Math.sin((cyc / VENDOR_HEAD_SHAKE.shakeSec) * Math.PI) : 0
    b.head.rotation.y = rel * 0.6 + shake
    b.head.rotation.x = 0.04
  }
  if (react.mood >= 2) {
    // 왼팔을 들어 좌우로 흔든다(오른손은 집게 그대로).
    const w = Math.sin(t * 9)
    b.armL.rotation.set(-2.55 + w * 0.1, 0, 0.3 + w * 0.32)
  }
  const f = react.flinch
  if (f > 0) {
    // 움찔: 몸이 뒤로 젖고 어깨가 들리고 고개가 뒤로.
    b.body.rotation.x -= 0.16 * f
    b.body.position.y += 0.02 * f
    b.head.rotation.x -= 0.22 * f
    b.armL.rotation.z += 0.22 * f; b.armR.rotation.z -= 0.22 * f
  }
}

export function poseVendorRig(vendor, v, t, pt, react = null) {
  const b = vendor.userData.bones
  vendor.position.set(v.x, 0, v.z); vendor.rotation.y = v.yaw
  b.root.position.y = 0; b.body.position.y = 0.6; b.body.rotation.set(0, 0, 0); b.head.rotation.set(0, 0, 0)
  b.armL.rotation.set(0, 0, 0.12); b.armR.rotation.set(0, 0, -0.12); b.legL.rotation.set(0, 0, 0); b.legR.rotation.set(0, 0, 0)
  switch (v.phase) {
    case VENDOR_PHASE.IDLE: {
      // 손님 기다리며 틀 뒤집기(2.4초마다 오른손 집게로 휙) + 숨쉬기
      b.body.position.y = 0.6 + Math.sin(t * 2) * 0.008
      const p = (t % 2.4) / 2.4
      b.armR.rotation.x = -0.95 - (p < 0.22 ? Math.sin(p / 0.22 * Math.PI) * 0.55 : 0)
      b.armR.rotation.z = -0.05
      b.armL.rotation.x = -0.55
      b.head.rotation.y = Math.sin(t * 0.5) * 0.22
      b.head.rotation.x = 0.12 + (p < 0.22 ? 0.12 : 0)
      if (react) applyStallReaction(b, react, t)
      break
    }
    case VENDOR_PHASE.ENRAGED: {
      // 두 주먹을 머리 위로 들고 부르르 + 제자리 콩콩
      b.root.position.y = Math.abs(Math.sin(pt * 14)) * 0.07
      b.body.rotation.z = Math.sin(pt * 42) * 0.06
      b.armL.rotation.set(-2.7 + Math.sin(pt * 34) * 0.25, 0, 0.35)
      b.armR.rotation.set(-2.7 - Math.sin(pt * 34) * 0.25, 0, -0.35)
      b.head.rotation.x = -0.12
      break
    }
    case VENDOR_PHASE.CHASE:
    case VENDOR_PHASE.RETURN: {
      const run = v.phase === VENDOR_PHASE.CHASE
      const w = run ? 15 : 7; const amp = run ? 0.95 : 0.45
      const sw = Math.sin(t * w)
      b.legL.rotation.x = sw * amp; b.legR.rotation.x = -sw * amp
      b.armL.rotation.x = -sw * amp * 0.9 - (run ? 0.35 : 0); b.armR.rotation.x = sw * amp * 0.9 - (run ? 0.35 : 0)
      b.body.rotation.x = run ? 0.3 : 0.08
      b.root.position.y = Math.abs(Math.cos(t * w)) * (run ? 0.07 : 0.025)
      if (!run) b.head.rotation.x = 0.35
      break
    }
    case VENDOR_PHASE.RECOVER:
      b.body.position.y = 0.6 + Math.sin(pt * 18) * 0.012
      b.body.rotation.x = 0.2; b.armL.rotation.x = -0.4; b.armR.rotation.x = -0.4
      break
    case VENDOR_PHASE.TELEGRAPH:
      // 웅크려 두 팔을 뒤로(장전)
      b.root.position.y = -0.05; b.body.rotation.x = -0.18
      b.armL.rotation.x = 0.75; b.armR.rotation.x = 0.75
      b.legL.rotation.x = -0.3; b.legR.rotation.x = 0.25
      break
    case VENDOR_PHASE.BARRAGE: {
      // 「붕어빵 백열난타」: 몸을 비틀며 좌우 주먹을 번갈아 뻗는다(빠름)
      const j = Math.sin(pt * 30)
      b.body.rotation.set(0.16, j * 0.28, 0)
      b.armL.rotation.set(-1.55 - Math.max(0, j) * 0.35, 0, 0.05 + Math.max(0, j) * 0.2)
      b.armR.rotation.set(-1.55 - Math.max(0, -j) * 0.35, 0, -0.05 - Math.max(0, -j) * 0.2)
      b.legL.rotation.x = -0.35; b.legR.rotation.x = 0.3
      b.root.position.y = Math.abs(j) * 0.02
      break
    }
    case VENDOR_PHASE.CALM: {
      // 크게 한숨: 어깨가 올라갔다(0~0.7초) 푹 처진다
      const up = pt < 0.7 ? Math.sin(pt / 0.7 * Math.PI) : 0
      b.body.position.y = 0.6 + up * 0.05
      b.armL.rotation.x = -0.2 * up; b.armR.rotation.x = -0.2 * up
      b.head.rotation.x = pt < 0.6 ? -0.25 * up : Math.min(0.5, (pt - 0.6) * 1.2)
      break
    }
    case VENDOR_PHASE.SEATED:
      // 부서진 노점 옆 바닥에 털썩, 고개 숙이고 가끔 한숨
      b.root.position.y = -0.44
      b.legL.rotation.set(-1.45, 0, -0.12); b.legR.rotation.set(-1.45, 0, 0.12)
      b.body.rotation.x = 0.28 + Math.sin(t * 0.8) * 0.03
      b.head.rotation.x = 0.42 + Math.sin(t * 0.8) * 0.05
      b.armL.rotation.set(-0.85, 0, 0.25); b.armR.rotation.set(-0.85, 0, -0.25)
      break
    default:
      break
  }
}
