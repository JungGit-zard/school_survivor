// B05 교장(S6) 공격 소품 — plan_v2 W3 (W:/ezs-work/wf1212/out/bossprops/plan_v2.md).
//
// 끝나지 않는 훈화(b05_p1): 고리마다 3D 음표 6개(외곽선 없음)가 퍼지는 고리 띠 가운데(반지름 = 판정 바깥 반지름 − 폭/2)에 붙어 같이 퍼진다.
//   음표는 60° 틈(틈 가장자리 + 음표 반 크기 + 여유) 밖에만 놓여 틈·노란 화살표 안에는 없다. 고리가 나온 뒤 180ms에 커지고 다 퍼지기 300ms 전부터 작아진다.
//   보스 머리 옆에는 "…" 말풍선(글자 없음, 점 3개가 200ms마다 하나씩 켜진다)이 예고 시작부터 마지막 고리가 나올 때(2600ms)까지 떠 있다.
//   손마이크 방풍 스펀지(포즈 소품)는 lib/miniBossRoster.js MINI_BOSS_POSE_PROPS.B05(b05_p1 windup·active).
// 교가 제창 3절(b05_p2): 십자 팔마다 빨간 채움 위에 띄운 얇은 오선 5줄(팔 폭 0.8u의 22%만 덮는다). 지금 터질 절만 진한 남색, 나머지는 옅은 분홍.
//   절 예고 시작(telegraphAtMs)에 바닥 십자와 같이 0.2 → 1로 280ms 동안 펼쳐지고, 그 절이 끝나면(strike + active) 사라진다.
//   타격(1400/2300/3200ms = s.hits[k].strikeAtMs)에 그 절 팔 위에서 음표 8개가 튀어 오른다(650ms). 지휘봉은 포즈 소품(b05_p2 windup·active).
// 시각은 전부 스냅샷 값(elapsedMs·hits·windupMs·ring*)과 규칙 lib(bossSpecials 고리 수식)에서만 읽는다 — 별도 타이머 없음.
// 바닥 고리·화살표·♪ 스프라이트·십자 채움은 bossSpecialTelegraphs가 그대로 그린다(그 파일은 고치지 않는다).
import * as THREE from 'three'
import { registerBossPropModule } from './bossPropRegistry.js'
import { registerPrewarm } from '../../../lib/runtimePrewarm.js'
import { createSchoolBossPropPrewarmStubs } from './schoolBossPropKit.js'
import { EXPANSION_BOSSES } from '../../../lib/expansionContent.js'
import { waveRingEmitMs, waveRingGapCenter, waveRingTravelMs } from '../../../lib/bossSpecials.js'
import { acquireAttackSlot, createAttackSlots, releaseStaleAttackSlots, resetAttackSlots } from './attackSlots.js'
import {
  clamp01, smooth01, clearPropPool, createPropFlatMaterial, createPropGroup, createPropPool, createPropToonMaterial, disposePropGroup,
  flushPropPool, hash01, hashAttackId, mergePaintedParts, paintGeometry, takeInstance,
} from './schoolBossPropKit.js'

export const B05_PROP_PATTERN_IDS = Object.freeze(['b05_p1', 'b05_p2'])
// 동시에 그릴 공격 수 상한(격노 거울 스냅샷 포함).
const ATTACK_CAPACITY = 2
const SPEECH_RULE = EXPANSION_BOSSES.B05.patterns.find((p) => p.id === 'b05_p1')
const CHANT_RULE = EXPANSION_BOSSES.B05.patterns.find((p) => p.id === 'b05_p2')
const RING_NOTES_PER_ATTACK = SPEECH_RULE.ringCount * 6
const POP_NOTES_PER_ATTACK = CHANT_RULE.verseAnglesDeg.length * 8

export const B05_PROP_SPEC = Object.freeze({
  notes: Object.freeze({
    perRing: 6,
    y: 0.3,
    bobUnits: 0.06,
    halfSizeUnits: 0.22,       // 음표 반 크기(≤ 고리 폭 0.8u의 절반)
    gapClearanceRad: 0.04,
    appearMs: 180,
    fadeMs: 300,
    maxNotes: ATTACK_CAPACITY * Math.max(RING_NOTES_PER_ATTACK, POP_NOTES_PER_ATTACK),
  }),
  bubble: Object.freeze({ offset: Object.freeze([0.85, 2.45, 0]), tiltRad: -Math.PI / 4, popMs: 150, dotStepMs: 200, dots: 3 }),
  staff: Object.freeze({
    lines: 5,
    spacingRatio: 0.18,        // 줄 간격 = 팔 폭 × 0.18 → 바깥 줄 중심 ±0.288u(팔 반폭 0.4u 안)
    thicknessUnits: 0.035,     // 5줄 × 0.035 / 0.8 = 22% → 빨간 채움 78% 보임
    heightUnits: 0.015,
    y: 0.09,
    appearMs: 280,             // 바닥 십자 펼침(bossSpecialTelegraphs updateCrossSequence)과 같은 280ms · 0.2 → 1
    startScale: 0.2,
    maxLines: ATTACK_CAPACITY * CHANT_RULE.verseAnglesDeg.length * 2 * 5,
  }),
  pop: Object.freeze({ perVerse: 8, staggerMs: 40, flightMs: 650, innerRatio: 0.3, outerRatio: 0.65, driftUnits: 0.4, jitterUnits: 0.3 }),
})
const NT = B05_PROP_SPEC.notes
const BB = B05_PROP_SPEC.bubble
const SF = B05_PROP_SPEC.staff
const PP = B05_PROP_SPEC.pop
const NOTE_COLOR = '#fff6ec'
const BUBBLE_COLOR = '#fbfbf6'
const DOT_COLOR = '#232046'
const STAFF_HOT = '#1d2340'
const STAFF_COLD = '#f6dfe2'

/** 3D 8분음표(머리 + 기둥 + 꼬리), XY 평면에서 +Z를 본다. 대략 중심 원점, 반 크기 ≈ NT.halfSizeUnits. */
export function buildB05NoteGeometry() {
  const head = paintGeometry(new THREE.SphereGeometry(0.1, 12, 8).scale(1.3, 0.95, 0.75).rotateZ(0.35), NOTE_COLOR)
  const stem = paintGeometry(new THREE.BoxGeometry(0.035, 0.34, 0.035).translate(0.11, 0.17, 0), NOTE_COLOR)
  const flag = paintGeometry(new THREE.BoxGeometry(0.13, 0.045, 0.03).rotateZ(-0.6).translate(0.165, 0.29, 0), NOTE_COLOR)
  return mergePaintedParts([head, stem, flag]).translate(-0.06, -0.12, 0)
}
/** "…" 말풍선 몸 + 꼬리(보스 쪽 왼쪽 아래를 가리킨다). 점은 따로(하나씩 켠다). */
export function buildB05BubbleGeometry() {
  const body = paintGeometry(new THREE.SphereGeometry(1, 20, 12).scale(0.5, 0.34, 0.12), BUBBLE_COLOR)
  const tail = paintGeometry(new THREE.ConeGeometry(0.1, 0.26, 10).rotateZ(Math.PI - 0.467).translate(-0.22, -0.38, 0), BUBBLE_COLOR)
  return mergePaintedParts([body, tail])
}
const DOT_LOCAL = Object.freeze([Object.freeze([-0.2, 0, 0.12]), Object.freeze([0, 0, 0.12]), Object.freeze([0.2, 0, 0.12])])

// ── 순수 배치 함수(테스트가 규칙 수식에 고정한다) ───────────────────────────────────────────────────
/** 고리 k 음표 i의 자리. 안 보이면 out.scale = 0. s = 훈화 스냅샷(bossSpecials 고리 필드). */
export function b05RingNotePlacement(s, k, i, t, out = { x: 0, z: 0, angle: 0, radius: 0, scale: 0 }) {
  out.scale = 0
  const travel = waveRingTravelMs(s)
  const since = t - waveRingEmitMs(s, k)
  if (!(since >= 0) || since > travel) return out
  const outer = s.ringStartRadiusUnits + (s.ringSpeedUnitsPerSec * since) / 1000
  const rr = outer - s.ringWidthUnits / 2
  if (rr <= NT.halfSizeUnits) return out
  const margin = Math.asin(Math.min(1, NT.halfSizeUnits / rr)) + NT.gapClearanceRad
  const span = Math.PI * 2 - s.ringGapRad - 2 * margin
  if (span <= 0) return out
  const a = waveRingGapCenter(s, k) + s.ringGapRad / 2 + margin + ((i + 0.5) / NT.perRing) * span
  out.angle = a
  out.radius = rr
  out.x = s.originXZ[0] + Math.sin(a) * rr
  out.z = s.originXZ[1] + Math.cos(a) * rr
  out.scale = smooth01(since / NT.appearMs) * (1 - smooth01((since - (travel - NT.fadeMs)) / NT.fadeMs))
  return out
}
/** 말풍선 크기(0 = 숨김). 예고 시작 ~ 마지막 고리가 나오는 시각. */
export function b05BubbleScale(s, t) {
  const last = waveRingEmitMs(s, s.ringCount - 1)
  if (!(t >= 0) || t >= last + BB.popMs) return 0
  return smooth01(t / BB.popMs) * (1 - smooth01((t - last) / BB.popMs))
}
/** 지금 진하게 그릴 절(아직 끝나지 않은 첫 절, 없으면 −1). */
export function b05CurrentVerse(hits, t) {
  for (let k = 0; k < hits.length; k += 1) if (t < hits[k].strikeAtMs + hits[k].activeMs) return k
  return -1
}
/** 절 k 오선 펼침 배율(0 = 숨김). 바닥 십자와 같은 0.2 → 1 / 280ms. */
export function b05StaffScale(h, t) {
  if (t < h.telegraphAtMs || t >= h.strikeAtMs + h.activeMs) return 0
  return SF.startScale + (1 - SF.startScale) * smooth01((t - h.telegraphAtMs) / SF.appearMs)
}

const _m = new THREE.Matrix4()
const _m2 = new THREE.Matrix4()
const _t = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _e = new THREE.Euler()
const _up = new THREE.Vector3(0, 1, 0)
const _place = { x: 0, z: 0, angle: 0, radius: 0, scale: 0 }

/** 스테이지 진입(레이어 마운트) 때 한 번. parent = 레이어 그룹. 풀·지오메트리·재질을 여기서 다 만든다. */
export function createB05Props(parent) {
  const group = createPropGroup(parent, 'b05-boss-props')
  const noteGeo = buildB05NoteGeometry()
  const bubbleGeo = buildB05BubbleGeometry()
  const dotGeo = paintGeometry(new THREE.SphereGeometry(0.06, 10, 8), DOT_COLOR)
  const lineGeo = new THREE.BoxGeometry(1, 1, 1)
  const toon = createPropToonMaterial()
  const hotMat = createPropFlatMaterial(STAFF_HOT)
  const coldMat = createPropFlatMaterial(STAFF_COLD)
  const pools = {
    staffCold: createPropPool(lineGeo, coldMat, SF.maxLines, 'b05-chant-staff-lines', 5),
    staffHot: createPropPool(lineGeo, hotMat, SF.maxLines, 'b05-chant-staff-lines-now', 6),
    notes: createPropPool(noteGeo, toon, NT.maxNotes, 'b05-notes', 8),
    bubbles: createPropPool(bubbleGeo, toon, ATTACK_CAPACITY, 'b05-speech-bubble', 9),
    dots: createPropPool(dotGeo, toon, ATTACK_CAPACITY * BB.dots, 'b05-speech-bubble-dots', 10),
  }
  for (const p of Object.values(pools)) group.add(p.mesh)
  return {
    group,
    pools,
    poolList: Object.values(pools),
    geometries: [noteGeo, bubbleGeo, dotGeo, lineGeo],
    materials: [toon, hotMat, coldMat],
    slots: createAttackSlots(ATTACK_CAPACITY, (index) => ({ index, seed: 0 })),
  }
}

function drawSpeech(state, s, t) {
  if (!Number.isFinite(s.ringCount) || !Number.isFinite(s.ringGapRad)) return
  const { notes, bubbles, dots } = state.pools
  for (let k = 0; k < s.ringCount; k += 1) {
    for (let i = 0; i < NT.perRing; i += 1) {
      const p = b05RingNotePlacement(s, k, i, t, _place)
      if (p.scale <= 0) continue
      const n = takeInstance(notes)
      if (n < 0) return
      _e.set(-0.5, 0, 0.25 * Math.sin(t / 150 + i + k))
      notes.mesh.setMatrixAt(n, _m.compose(_p.set(p.x, NT.y + NT.bobUnits * Math.sin(t / 120 + i + k * 2), p.z), _q.setFromEuler(_e), _s.setScalar(p.scale)))
    }
  }
  const pop = b05BubbleScale(s, t)
  if (pop <= 0) return
  const b = takeInstance(bubbles)
  if (b < 0) return
  _e.set(BB.tiltRad, 0, 0)
  _m.compose(_p.set(s.originXZ[0] + BB.offset[0], BB.offset[1], s.originXZ[1] + BB.offset[2]), _q.setFromEuler(_e), _s.setScalar(pop))
  bubbles.mesh.setMatrixAt(b, _m)
  const lit = Math.min(BB.dots, Math.floor(t / BB.dotStepMs) % (BB.dots + 1))
  for (let d = 0; d < lit; d += 1) {
    const j = takeInstance(dots)
    if (j < 0) return
    const L = DOT_LOCAL[d]
    dots.mesh.setMatrixAt(j, _m2.multiplyMatrices(_m, _t.makeTranslation(L[0], L[1], L[2])))
  }
}

function drawChant(state, s, t, seed) {
  const hits = s.hits
  const angles = s.crossAnglesDeg
  if (!Array.isArray(hits) || !Array.isArray(angles)) return
  const { staffHot, staffCold, notes } = state.pools
  const R = s.rangeUnits
  const W = s.widthUnits
  const ox = s.originXZ[0], oz = s.originXZ[1]
  const current = b05CurrentVerse(hits, t)
  const n = Math.min(hits.length, angles.length)
  for (let k = 0; k < n; k += 1) {
    const h = hits[k]
    const base = (angles[k] * Math.PI) / 180
    const sc = b05StaffScale(h, t)
    if (sc > 0) {
      const pool = k === current ? staffHot : staffCold
      for (let arm = 0; arm < 2; arm += 1) {
        const a = base + arm * (Math.PI / 2)
        const px = Math.cos(a), pz = -Math.sin(a)
        _q.setFromAxisAngle(_up, a)
        for (let j = 0; j < SF.lines; j += 1) {
          const i = takeInstance(pool)
          if (i < 0) break
          const off = (j - (SF.lines - 1) / 2) * W * SF.spacingRatio
          pool.mesh.setMatrixAt(i, _m.compose(_p.set(ox + px * off, SF.y, oz + pz * off), _q, _s.set(SF.thicknessUnits, SF.heightUnits, 2 * R * sc)))
        }
      }
    }
    // 타격 순간 그 절의 팔 위에서 음표가 튀어 오른다.
    for (let j = 0; j < PP.perVerse; j += 1) {
      const launch = h.strikeAtMs + (j >> 2) * PP.staggerMs
      const v = (t - launch) / PP.flightMs
      if (!(v >= 0) || v >= 1) continue
      const i = takeInstance(notes)
      if (i < 0) break
      const a = base + (j & 3) * (Math.PI / 2)
      const along = R * (j < 4 ? PP.innerRatio : PP.outerRatio) + (hash01(seed, k * 8 + j) - 0.5) * PP.jitterUnits + PP.driftUnits * v
      const size = smooth01(v / 0.12) * (1 - smooth01((v - 0.7) / 0.3))
      _e.set(-0.5, 0, 0.5 * Math.sin(v * 9 + j))
      notes.mesh.setMatrixAt(i, _m.compose(_p.set(ox + Math.sin(a) * along, 0.12 + 2 * v - 1.4 * v * v, oz + Math.cos(a) * along), _q.setFromEuler(_e), _s.setScalar(Math.max(0.0001, size))))
    }
  }
}

/** 살아 있는 스냅샷 하나(patternId가 위 목록). 같은 attackId면 windup→active→recovery 내내 같은 슬롯이다. */
export function updateB05Props(state, snapshot, frame) {
  const id = snapshot.attackId ?? snapshot.key
  const slot = acquireAttackSlot(state.slots, id, frame)
  if (!slot) return
  if (slot.fresh) slot.seed = hashAttackId(id)
  const t = snapshot.elapsedMs
  if (!Number.isFinite(t) || !Array.isArray(snapshot.originXZ)) return
  if (snapshot.patternId === 'b05_p1') drawSpeech(state, snapshot, t)
  else if (snapshot.patternId === 'b05_p2') drawChant(state, snapshot, t, slot.seed)
}

/** 프레임 끝: 이번 프레임에 채운 만큼만 그린다(사라진 공격은 안 채워져 저절로 숨는다). 슬롯도 비운다. */
export function endB05PropsFrame(state, frame) {
  releaseStaleAttackSlots(state.slots, frame, null)
  for (let i = 0; i < state.poolList.length; i += 1) flushPropPool(state.poolList[i])
}

/** 판 재시작(resetKey): 전부 숨긴다. GPU 버퍼는 그대로. */
export function resetB05Props(state) {
  resetAttackSlots(state.slots, null)
  for (const p of state.poolList) clearPropPool(p)
}

/** 레이어 언마운트(스테이지 끝) 때만. */
export function disposeB05Props(state) {
  disposePropGroup(state.group, state.geometries, state.materials, state.poolList)
}

export const B05_BOSS_PROPS = Object.freeze({
  bossType: 'B05',
  patternIds: B05_PROP_PATTERN_IDS,
  create: createB05Props,
  update: updateB05Props,
  endFrame: endB05PropsFrame,
  reset: resetB05Props,
  dispose: disposeB05Props,
})
// 보스 타입으로만 붙는다(스테이지 id 없음): ExpansionBossPropLayer가 스테이지 데이터의 보스로 고른다.
registerBossPropModule(B05_BOSS_PROPS)

// 진입 예열(lib/runtimePrewarm.js): 소품 재질 4종(툰·외곽선·평면·그림자 × InstancedMesh)은 보스 공격 때 처음 그려진다.
// B05가 나오는 스테이지(데이터 보스 목록)면 같은 재질 설정의 숨긴 스텁을 진입 때 붙인다.
registerPrewarm({
  key: 'school-boss-props:B05',
  when: { bosses: [B05_BOSS_PROPS.bossType] },
  create: () => { const stubs = createSchoolBossPropPrewarmStubs(); return { object: stubs.group, dispose: stubs.dispose } },
  source: 'components/expansion/bossProps/B05.js',
})
