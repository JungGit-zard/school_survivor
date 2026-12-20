// B01 수학 선생(S1) 공격 소품 — plan_v2 W1.
//
// 읽는 ref(props.refs, bossPropRefs.js): mathSwingFanRef { active, x, z, yaw, progress, impactAgeMs } · compassRef ·
//   chargeStateRef · chargeStateElapsedRef · groupRef.
// 공통 규칙(plan_v2): 그림만 · useFrame 할당 0 · Math.random 금지 · 마운트 때 생성 · 단단한 물체만 외곽선 1.08 ·
//   userData studioNonTunable/studioNonFocusable · 판정 방향은 몸통 회전 그대로(자식만 회전).
//
// 휘두르기 시간축(전부 lib/mathTeacherSpecial.js 값, 판정과 같은 ref):
//   swingMs = 예고 중 progress × 480, 타격 뒤 480 + impactAgeMs(Enemy.jsx가 매 프레임 쓰는 값). 별도 타이머 없음.
//   0~150ms  손 삼각자 꺼냄(돌진 창 자세에서 이어지면 그대로 들고 있다)
//   0~380ms  +70°(팔 바깥쪽)에 들고 버팀
//   380~480ms +70° → −70° 휘두름. 바닥 분필 쓸기 자국(반경 1.575 띠 + 삼각자 모양 날)이 같은 곡선으로 그려져 480ms에 다 그려짐
//   480~620ms 자국이 옅어지며 사라짐(MATH_TEACHER_SWING_IMPACT_FLASH_MS = 140)
// 각도 규약: 몸 로컬 yaw 오프셋 θ, 정면 = (sin θ, cos θ) — Enemy.jsx _applyRotation과 같다. 판정은 ±70° 전체를 480ms에 한 번 본다.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { getCachedToonMat } from '../../lib/toon.js'
import { createMaterialStubs, registerPrewarm } from '../../lib/runtimePrewarm.js'
import {
  MATH_TEACHER_SWING_ARC_HALF_RAD, MATH_TEACHER_SWING_IMPACT_FLASH_MS, MATH_TEACHER_SWING_RADIUS,
  MATH_TEACHER_SWING_RECOVERY_MS, MATH_TEACHER_SWING_WINDUP_MS,
} from '../../lib/mathTeacherSpecial.js'
import { B01_COMPASS_DRAW_MS, B01_COMPASS_RING_RADIUS } from '../../lib/b01CompassCircle.js'

// ── 휘두르기 타이밍(판정 수치에서만 파생) ────────────────────────────────────
export const B01_SWING_DRAW_MS = 150
export const B01_SWING_SWEEP_MS = 100
export const B01_SWING_SWEEP_START_MS = MATH_TEACHER_SWING_WINDUP_MS - B01_SWING_SWEEP_MS // 380
export const B01_SWING_MARK_END_MS = MATH_TEACHER_SWING_WINDUP_MS + MATH_TEACHER_SWING_IMPACT_FLASH_MS // 620
export const B01_SWING_HALF_RAD = MATH_TEACHER_SWING_ARC_HALF_RAD // 70°
// 분필 쓸기 자국 = 판정 반경 바깥 띠(바닥 빨간 채움의 81% 이상이 그대로 보인다). 날 = 삼각자 모양 삼각형.
export const B01_SWIPE_OUTER_RADIUS = MATH_TEACHER_SWING_RADIUS
export const B01_SWIPE_INNER_RADIUS = 1.42
export const B01_SWIPE_SEGMENTS = 28
export const B01_BLADE_POINTS = Object.freeze([[0.62, 0], [MATH_TEACHER_SWING_RADIUS, 0], [0.62, 0.4]])
// 컴퍼스 원이 다 그려지는 순간 분필 먼지 5점.
export const B01_COMPASS_DUST_COUNT = 5
export const B01_COMPASS_DUST_MS = 360

const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u))

/** 판정과 같은 ref 값 → 휘두르기 경과(ms). 비활성이면 -1. */
export function getB01SwingMs(fan) {
  if (!fan?.active) return -1
  if (Number.isFinite(fan.impactAgeMs)) return MATH_TEACHER_SWING_WINDUP_MS + Math.max(0, fan.impactAgeMs)
  return Math.max(0, Math.min(1, fan.progress || 0)) * MATH_TEACHER_SWING_WINDUP_MS
}

/** 쓸기 진행 0..1(380ms 0 → 480ms 1). 팔·날·바닥 자국이 같은 곡선을 쓴다. */
export function getB01SweepProgress(swingMs) {
  return smooth((swingMs - B01_SWING_SWEEP_START_MS) / B01_SWING_SWEEP_MS)
}

/** 삼각자(팔) 몸 로컬 yaw 오프셋: 버팀 +70° → 휘두름 −70° → 자국이 사라진 뒤 회복 시간 안에 정면으로. */
export function getB01SwingYawOffset(swingMs) {
  const A = B01_SWING_HALF_RAD
  if (swingMs < MATH_TEACHER_SWING_WINDUP_MS) return A - 2 * A * getB01SweepProgress(swingMs)
  const back = smooth((swingMs - B01_SWING_MARK_END_MS) / (MATH_TEACHER_SWING_WINDUP_MS + MATH_TEACHER_SWING_RECOVERY_MS - B01_SWING_MARK_END_MS))
  return -A * (1 - back)
}

/** 손 삼각자 꺼내기 0..1(0~150ms). */
export function getB01DrawScale(elapsedMs) {
  return smooth(Math.max(0, elapsedMs) / B01_SWING_DRAW_MS)
}

/** 바닥 분필 자국 표시 상태 → out { visible, drawn(0..1), opacity }. out을 재사용한다(프레임 할당 0). */
export function getB01SwipeMarkState(swingMs, out = { visible: false, drawn: 0, opacity: 0 }) {
  if (swingMs < B01_SWING_SWEEP_START_MS || swingMs >= B01_SWING_MARK_END_MS) {
    out.visible = false; out.drawn = 0; out.opacity = 0
    return out
  }
  const drawn = getB01SweepProgress(swingMs)
  const fade = swingMs <= MATH_TEACHER_SWING_WINDUP_MS ? 1 : 1 - (swingMs - MATH_TEACHER_SWING_WINDUP_MS) / MATH_TEACHER_SWING_IMPACT_FLASH_MS
  out.visible = drawn > 0; out.drawn = drawn; out.opacity = 0.95 * fade
  return out
}

// (castIndex, i) → [0,1). Math.random 대신.
export function hash01(a, b) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

/** 컴퍼스 먼지 i의 바닥 각도 오프셋(시작 각 기준)·반경 → out. 띠 안(반경 2.4±0.15). */
export function getB01CompassDustSpot(castIndex, i, out = { angle: 0, radius: 0 }) {
  out.angle = (i / B01_COMPASS_DUST_COUNT) * Math.PI * 2 + (hash01(castIndex, i) - 0.5) * 0.7
  out.radius = B01_COMPASS_RING_RADIUS + (hash01(castIndex, i + 17) - 0.5) * 0.3
  return out
}

const FLAT = [-Math.PI / 2, 0, 0]
const CHALK = '#f4f1e6'
const PROP_UD = Object.freeze({ studioNonTunable: true, studioNonFocusable: true })
const ud = () => ({ ...PROP_UD })

/** 월드 소품(분필 쓸기 자국·분필 먼지). Enemy.jsx의 보스 특수기 바닥 표시 옆에 마운트된다(마틸다 제외). */
export function B01WorldProps({ refs }) {
  const swipeRef = useRef(null)
  const bladeRef = useRef(null)
  const dustGroupRef = useRef(null)
  const dustRefs = useRef([])
  const castRef = useRef({ lastStart: -Infinity, index: 0 })
  const scratch = useRef({ mark: { visible: false, drawn: 0, opacity: 0 }, spot: { angle: 0, radius: 0 } }).current

  // 마운트 때 한 번 만든다. 띠: φ ∈ [-70°, 70°], 인덱스는 φ가 커지는 순서 → +70° 쪽부터 그리려면 drawRange 시작을 뒤로 민다.
  const bandGeo = useMemo(() => new THREE.RingGeometry(B01_SWIPE_INNER_RADIUS, B01_SWIPE_OUTER_RADIUS, B01_SWIPE_SEGMENTS, 1, -B01_SWING_HALF_RAD, B01_SWING_HALF_RAD * 2), [])
  const bladeGeo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const p = B01_BLADE_POINTS
    g.setAttribute('position', new THREE.Float32BufferAttribute([p[0][0], p[0][1], 0, p[1][0], p[1][1], 0, p[2][0], p[2][1], 0], 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2))
    return g
  }, [])
  const dustGeo = useMemo(() => new THREE.IcosahedronGeometry(0.11, 0), [])
  const swipeMat = useMemo(() => createB01SwipeMaterial(), [])
  useEffect(() => () => { bandGeo.dispose(); bladeGeo.dispose(); dustGeo.dispose(); swipeMat.dispose() }, [bandGeo, bladeGeo, dustGeo, swipeMat])

  useFrame(() => {
    // ── 삼각자 쓸기 자국 ──
    const swipe = swipeRef.current
    const fan = refs?.mathSwingFanRef?.current
    if (swipe) {
      const swingMs = getB01SwingMs(fan)
      const st = getB01SwipeMarkState(swingMs, scratch.mark)
      swipe.visible = st.visible
      if (st.visible) {
        swipe.position.set(fan.x, 0, fan.z)
        swipe.rotation.y = fan.yaw - Math.PI / 2
        const k = Math.max(1, Math.round(st.drawn * B01_SWIPE_SEGMENTS))
        bandGeo.setDrawRange((B01_SWIPE_SEGMENTS - k) * 6, k * 6)
        swipeMat.opacity = st.opacity
        if (bladeRef.current) bladeRef.current.rotation.z = getB01SwingYawOffset(swingMs)
      }
    }
    // ── 컴퍼스 분필 먼지(원 완성 = DRAW_MS) ──
    const dustGroup = dustGroupRef.current
    const c = refs?.compassRef?.current
    if (dustGroup) {
      const cast = castRef.current
      if (c && c.lastStartAgeMs !== cast.lastStart) { cast.lastStart = c.lastStartAgeMs; cast.index += 1 }
      const ageMs = c?.active ? c.elapsedMs - B01_COMPASS_DRAW_MS : -1
      dustGroup.visible = ageMs >= 0 && ageMs < B01_COMPASS_DUST_MS
      if (dustGroup.visible) {
        dustGroup.position.set(c.x, 0, c.z)
        const u = ageMs / B01_COMPASS_DUST_MS
        for (let i = 0; i < B01_COMPASS_DUST_COUNT; i += 1) {
          const m = dustRefs.current[i]
          if (!m) continue
          const spot = getB01CompassDustSpot(cast.index, i, scratch.spot)
          const a = c.startAngle + spot.angle
          m.position.set(Math.cos(a) * spot.radius, 0.1 + u * 0.45, Math.sin(a) * spot.radius)
          const s = Math.max(0.001, (1 - u) * (0.8 + hash01(cast.index, i + 31) * 0.5))
          m.scale.set(s, s, s)
        }
      }
    }
  })

  return (
    <group name="B01 공격 소품">
      <group ref={swipeRef} name="b01-swipe-mark" visible={false}>
        <mesh name="b01-swipe-band" geometry={bandGeo} material={swipeMat} position={[0, 0.056, 0]} rotation={FLAT} renderOrder={11} userData={ud()} />
        <mesh ref={bladeRef} name="b01-swipe-blade" geometry={bladeGeo} material={swipeMat} position={[0, 0.058, 0]} rotation={FLAT} renderOrder={12} userData={ud()} />
      </group>
      <group ref={dustGroupRef} name="b01-compass-dust" visible={false}>
        {Array.from({ length: B01_COMPASS_DUST_COUNT }, (_, i) => (
          <mesh key={i} ref={(m) => { dustRefs.current[i] = m }} name="b01-compass-dust-puff" geometry={dustGeo} material={getCachedToonMat(0xf4f1e6, 0.3)} userData={ud()} />
        ))}
      </group>
    </group>
  )
}

/**
 * 손 소품 자리(ZombieMesh B01 armR의 마지막 자식). B01은 기존 Studio 파트 삼각자(reg('mathSetSquare'))가 손 소품이다 —
 * 꺼내기·창 자세·휘두르기는 ZombieMesh 공격 분기가 위 함수들(getB01SwingMs·getB01SwingYawOffset·getB01DrawScale)로 그린다.
 * 같은 손에 두 번째 삼각자를 만들지 않도록 여기서는 아무것도 그리지 않는다.
 */
export function B01HeldProps() {
  return null
}

/** 분필 쓸기 자국 재질(텔레그래프 바닥 표시와 같은 MeshBasic 플래그 — transparent · depthWrite 끔 · toneMapped 끔). */
export function createB01SwipeMaterial() {
  return new THREE.MeshBasicMaterial({ color: CHALK, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false })
}
// 진입 예열(lib/runtimePrewarm.js): 쓸기 자국은 B01이 나올 때 처음 그려졌다 — B01이 나오는 스테이지면 같은 재질 스텁을 진입 때 붙인다.
registerPrewarm({ key: 'b01-swipe', when: { bosses: ['B01'] }, create: () => createMaterialStubs('b01-swipe-prewarm', [createB01SwipeMaterial]), source: 'components/bossProps/B01Props.jsx' })
