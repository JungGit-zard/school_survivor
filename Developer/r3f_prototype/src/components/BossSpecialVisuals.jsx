// Stage 1~4 보스 필살기 바닥 경고와 소품(2026-12-05 Terry 승인 보스 필살기 업그레이드).
// 공통 규칙(B02 출석부 내려찍기와 같은 문법): 실제 피격 범위 그대로의 옅은 전체 영역 → 안쪽 진한 채움이 자라 가득 찬 순간 = 타격
// (2026-12-18부터 예고 하나 = 메시 하나: lib/telegraphStyle.js createBossMark. 옅은 영역·채움·번쩍임을 픽셀 안에서 나눈다.)
// → 타격 순간 진한 색 번쩍임. 빨강 = 피해, 파랑 테두리 = 감속. 소품(컴퍼스·피구공·달걀·분필)은 툰 재질 + 검은 외곽선.
// 전부 React 상태 없이 Enemy.jsx가 매 프레임 갱신하는 ref(게임시간)를 useFrame에서 읽어 visible·위치·크기만 바꾼다 — 리렌더·할당 없음.
// 판정·타이밍 수치는 lib/b01CompassCircle.js · b02RollCall.js · b03WhistleDodgeball.js · b04PanFlip.js · b04SoupChain.js · mathTeacherSpecial.js.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { createMaterialStubs, registerPrewarm } from '../lib/runtimePrewarm.js'
import { getCachedOutlineMat, getCachedToonMat, inflateScale } from '../lib/toon.js'
import {
  TELEGRAPH_PALETTE, buildTelegraphFeatherGeometry, circleLoop, createBossMark, createTelegraphFeatherMaterial, muteTelegraphColor,
  rectLoop, setBossMark, syncTelegraphFeather, telegraphOpacity,
} from '../lib/telegraphStyle.js'
import {
  B01_COMPASS_INNER_RADIUS, B01_COMPASS_OUTER_RADIUS, B01_COMPASS_RING_RADIUS, getB01CompassAngle, getB01CompassPhase,
} from '../lib/b01CompassCircle.js'
import {
  B02_ROLL_CALL_MARK_COUNT, B02_ROLL_CALL_RADIUS, getB02RollCallMarkState,
} from '../lib/b02RollCall.js'
import {
  B03_DODGEBALL_BALL_RADIUS, B03_DODGEBALL_COUNT, B03_DODGEBALL_LANE_LENGTH, B03_DODGEBALL_LANE_WIDTH, B03_DODGEBALL_SPEED,
  B03_DODGEBALL_START_DISTANCE, B03_DODGEBALL_TELEGRAPH_MS, getB03DodgeballBounceDistances, getB03DodgeballDistance,
  getB03DodgeballHeight, getB03DodgeballLaneYaw,
} from '../lib/b03WhistleDodgeball.js'
import {
  B04_PAN_EGG_COUNT, B04_PAN_EGG_FLIGHT_MS, B04_PAN_PUDDLE_RADIUS, getB04PanEggFlightProgress, getB04PanPuddleFade, isB04PanPuddleActive,
} from '../lib/b04PanFlip.js'
import { B04_SOUP_CHAIN_COUNT, B04_SOUP_CHAIN_RADIUS, getB04SoupChainCircleStage } from '../lib/b04SoupChain.js'

// ── 공용 색 ─────────────────────────────────────────────────────────────────
export const BOSS_SPECIAL_VISUALS = Object.freeze({
  area: Object.freeze({ surface: TELEGRAPH_PALETTE.boss, surfaceOpacity: telegraphOpacity(0.36) }),
  fill: Object.freeze({ surface: TELEGRAPH_PALETTE.boss, surfaceOpacity: telegraphOpacity(0.66) }),
  impact: Object.freeze({ surface: TELEGRAPH_PALETTE.bossStrike, surfaceOpacity: telegraphOpacity(0.85) }),
  // 감속(피해 없음) = 파랑 테두리. 웅덩이 안쪽은 기름 노랑.
  slowEdge: Object.freeze({ surface: muteTelegraphColor('#3f9bff'), surfaceOpacity: telegraphOpacity(0.7) }),
  oil: Object.freeze({ surface: '#d9b24a', surfaceOpacity: 0.5 }),
  chalk: '#f4f1e6',
})
const IMPACT_FLASH_MS = 140
const FLAT = [-Math.PI / 2, 0, 0]

// 원점이 중심인 닫힌 윤곽에 번짐 띠를 붙인다(부모 메시가 X -90° 눕힌 circle/ring 지오메트리일 때 plane 'xy').
function LoopFeather({ loops, holes = null, renderOrder = 0 }) {
  const geometry = useMemo(() => buildTelegraphFeatherGeometry(loops, { plane: 'xy', holes }), [loops, holes])
  const material = useMemo(() => createTelegraphFeatherMaterial(), [])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => material.dispose(), [material])
  return <mesh ref={(m) => { if (m) m.onBeforeRender = syncTelegraphFeather }} name="telegraph-feather" geometry={geometry} material={material} renderOrder={renderOrder} userData={{ studioNonTunable: true, studioNonFocusable: true }} />
}

// 부채꼴 윤곽(지오메트리 평면 XY에서 φ ∈ [-half, half]).
function fanLoop(radius, half, segments = 24) {
  const pts = [[0, 0]]
  for (let i = 0; i <= segments; i += 1) {
    const a = -half + (2 * half * i) / segments
    pts.push([Math.cos(a) * radius, Math.sin(a) * radius])
  }
  return pts
}

// 툰 재질 + 검은 외곽선 소품 블록(ChargeCueBlock과 같은 방식: 외곽선 메시를 살짝 키워 뒤에 깐다).
function ToonProp({ geometry, color, emissive = 0.08, outline = 1.1, name, ...props }) {
  const os = inflateScale(outline)
  return (
    <group name={name} {...props}>
      <mesh geometry={geometry} material={getCachedOutlineMat()} scale={[os, os, os]} renderOrder={3} />
      <mesh geometry={geometry} material={getCachedToonMat(color, emissive)} renderOrder={4} />
    </group>
  )
}

const _geoCache = new Map()
function cachedGeo(key, make) {
  let g = _geoCache.get(key)
  if (!g) { g = make(); _geoCache.set(key, g) }
  return g
}

// ── 부채꼴 경고(B01 삼각자 140° r1.575 · B04 프라이팬 90° r2.2) ─────────────
// fanRef.current = { active, x, z, yaw, progress(0..1 채움), impactAgeMs }
// yaw는 Enemy.jsx _applyRotation 규약(정면 = (sin yaw, cos yaw)). 지오메트리 정면(+X 평면축)을 정면 벡터로 돌린다: rotation.y = yaw - π/2.
export function BossFanTelegraph({ fanRef, radius, halfAngleRad, name = '보스 부채꼴 경고' }) {
  const groupRef = useRef(null)
  const mark = useMemo(() => createBossMark(fanLoop(radius, halfAngleRad), [0, 0, radius], { plane: 'xy' }), [radius, halfAngleRad])
  useEffect(() => () => mark.dispose(), [mark])
  useFrame(() => {
    const g = groupRef.current
    const fan = fanRef.current
    if (!g) return
    g.visible = !!fan?.active
    if (!g.visible) return
    g.position.set(fan.x, 0, fan.z)
    g.rotation.y = fan.yaw - Math.PI / 2
    setBossMark(mark.material, fan.progress, fan.impactAgeMs < IMPACT_FLASH_MS)
  })
  return (
    <group ref={groupRef} name={name} visible={false}>
      <mesh name="boss-fan-mark" geometry={mark.geometry} material={mark.material} position={[0, 0.045, 0]} rotation={FLAT} renderOrder={8} />
    </group>
  )
}

// ── B01 컴퍼스 원 ───────────────────────────────────────────────────────────
// compassRef.current = { active, x, z, startAngle, elapsedMs }
// 바닥 각도 θ = atan2(z, x). 링 조각 i는 θ ∈ [start + i·s, start + (i+1)·s]. 조각 지오메트리는 θ ∈ [0, s]로 만들고(φ = -θ)
// 그룹을 rotation.y = -(start + i·s)로 돌린다(Y축 회전 β는 바닥 각도를 -β만큼 옮긴다).
const COMPASS_SEGMENTS = 36
const COMPASS_HEAD_Y = 2.3
const WOOD = 0x9a6a3a
const WOOD_DARK = 0x6e4524
const PENCIL_YELLOW = 0xf2c230

// 바닥 각도 θ = 0 → 2π 순서로 조각이 이어지는 고리(RingGeometry는 φ = -θ라 음의 각도로 만든다).
function compassArcGeometry(inner, outer) {
  const geometry = new THREE.RingGeometry(inner, outer, COMPASS_SEGMENTS * 2, 1, 0, -Math.PI * 2)
  const a = geometry.index.array // 음의 각도는 면이 뒤집히므로 감김을 되돌린다(재질은 앞면만 그린다).
  for (let i = 0; i < a.length; i += 3) { const k = a[i]; a[i] = a[i + 1]; a[i + 1] = k }
  return geometry
}
const COMPASS_INDICES_PER_SEGMENT = 2 * 6
function showCompassArc(mesh, segments) {
  if (!mesh) return
  mesh.visible = segments > 0
  mesh.geometry.setDrawRange(0, segments * COMPASS_INDICES_PER_SEGMENT)
}

export function B01CompassVisual({ compassRef }) {
  const groupRef = useRef(null)
  const fillRef = useRef(null)
  const chalkRef = useRef(null)
  const sweepRef = useRef(null)
  const legRef = useRef(null)
  const lineRef = useRef(null)
  const bandGeo = useMemo(() => new THREE.RingGeometry(B01_COMPASS_INNER_RADIUS, B01_COMPASS_OUTER_RADIUS, 64), [])
  // 채움·쓸기·분필: 조각 36개를 메시 36개로 두지 않고, 한 고리 지오메트리의 앞에서부터 그린 만큼만 그린다(drawRange — 드로콜 최대 72 → 3).
  const fillGeo = useMemo(() => compassArcGeometry(B01_COMPASS_INNER_RADIUS, B01_COMPASS_OUTER_RADIUS), [])
  const sweepGeo = useMemo(() => compassArcGeometry(B01_COMPASS_INNER_RADIUS, B01_COMPASS_OUTER_RADIUS), [])
  const chalkGeo = useMemo(() => compassArcGeometry(B01_COMPASS_RING_RADIUS - 0.045, B01_COMPASS_RING_RADIUS + 0.045), [])
  const loops = useMemo(() => [circleLoop(B01_COMPASS_OUTER_RADIUS, { segments: 64 }), circleLoop(B01_COMPASS_INNER_RADIUS, { segments: 48 })], [])
  const holes = useMemo(() => [false, true], [])
  useEffect(() => () => { bandGeo.dispose(); fillGeo.dispose(); sweepGeo.dispose(); chalkGeo.dispose() }, [bandGeo, fillGeo, sweepGeo, chalkGeo])
  // 다리 길이·기울기: 머리(0, HEAD_Y, 0) → 바닥 (RING, 0, 0).
  const legLen = Math.hypot(B01_COMPASS_RING_RADIUS, COMPASS_HEAD_Y)
  const legTilt = Math.atan2(B01_COMPASS_RING_RADIUS, COMPASS_HEAD_Y)
  const legGeo = cachedGeo('compassLeg', () => new THREE.BoxGeometry(0.13, legLen, 0.13))
  const needleGeo = cachedGeo('compassNeedle', () => new THREE.BoxGeometry(0.11, COMPASS_HEAD_Y, 0.11))
  const headGeo = cachedGeo('compassHead', () => new THREE.CylinderGeometry(0.2, 0.2, 0.22, 12))
  const tipGeo = cachedGeo('compassTip', () => new THREE.ConeGeometry(0.09, 0.26, 8))
  const lineGeo = cachedGeo('compassLine', () => new THREE.BoxGeometry(B01_COMPASS_OUTER_RADIUS - B01_COMPASS_INNER_RADIUS, 0.02, 0.06))

  useFrame(() => {
    const g = groupRef.current
    const c = compassRef.current
    if (!g) return
    g.visible = !!c?.active
    if (!g.visible) return
    g.position.set(c.x, 0, c.z)
    const { stage, drawProgress, sweepProgress } = getB01CompassPhase(c.elapsedMs)
    const drawn = Math.floor(drawProgress * COMPASS_SEGMENTS + 1e-6)
    const swept = stage === 'draw' ? 0 : Math.floor(sweepProgress * COMPASS_SEGMENTS + 1e-6)
    showCompassArc(fillRef.current, stage === 'draw' ? drawn : 0)
    showCompassArc(chalkRef.current, drawn)
    showCompassArc(sweepRef.current, stage === 'sweep' ? swept : 0)
    const angle = stage === 'draw'
      ? getB01CompassAngle(c.startAngle, drawProgress)
      : getB01CompassAngle(c.startAngle, sweepProgress)
    if (legRef.current) {
      legRef.current.rotation.y = -angle
      // 그리는 동안은 연필 끝이 살짝 떠 있고(분필 긋기), 쓸 때는 바닥을 긁는다.
      legRef.current.position.y = stage === 'draw' ? 0.12 : 0
    }
    if (lineRef.current) {
      lineRef.current.visible = stage === 'draw' || stage === 'sweep'
      lineRef.current.rotation.y = -angle
    }
  })
  const v = BOSS_SPECIAL_VISUALS
  const arc = (ref, geometry, color, opacity, y, order, name) => (
    <mesh ref={ref} name={name} geometry={geometry} position={[0, y, 0]} rotation={FLAT} renderOrder={order} visible={false}>
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
    </mesh>
  )
  return (
    <group ref={groupRef} name="B01 컴퍼스 원 그리기" visible={false}>
      <mesh name="b01-compass-area" geometry={bandGeo} position={[0, 0.045, 0]} rotation={FLAT} renderOrder={8}>
        <meshBasicMaterial color={v.area.surface} transparent opacity={v.area.surfaceOpacity} depthWrite={false} toneMapped={false} />
        <LoopFeather loops={loops} holes={holes} renderOrder={8} />
      </mesh>
      {/* 시작 각 기준 시계 방향 조각들. startAngle은 바깥 그룹 회전으로 준다(조각 그룹은 고정). */}
      <CompassStartRotation compassRef={compassRef}>
        {arc(fillRef, fillGeo, v.fill.surface, v.fill.surfaceOpacity, 0.047, 9, 'b01-compass-fill')}
        {arc(sweepRef, sweepGeo, v.impact.surface, v.impact.surfaceOpacity, 0.049, 10, 'b01-compass-sweep')}
        {arc(chalkRef, chalkGeo, v.chalk, 0.95, 0.052, 11, 'b01-compass-chalk')}
      </CompassStartRotation>
      {/* 진행선: 지금 그리는(또는 쓰는) 각도의 방사선. */}
      <group ref={lineRef} name="b01-compass-progress-line">
        <mesh geometry={lineGeo} position={[(B01_COMPASS_INNER_RADIUS + B01_COMPASS_OUTER_RADIUS) / 2, 0.056, 0]} renderOrder={12}>
          <meshBasicMaterial color={v.chalk} transparent opacity={0.95} depthWrite={false} toneMapped={false} />
        </mesh>
      </group>
      {/* 나무 컴퍼스: 바늘 다리는 보스 발밑에 꽂히고, 연필 다리가 바닥 원을 따라 돈다. */}
      <group ref={legRef} name="b01-compass-prop">
        <ToonProp name="b01CompassNeedleLeg" geometry={needleGeo} color={WOOD_DARK} position={[0, COMPASS_HEAD_Y / 2, 0]} />
        <ToonProp name="b01CompassHead" geometry={headGeo} color={WOOD} position={[0, COMPASS_HEAD_Y + 0.06, 0]} rotation={[Math.PI / 2, 0, 0]} />
        <ToonProp name="b01CompassPencilLeg" geometry={legGeo} color={WOOD} position={[B01_COMPASS_RING_RADIUS / 2, COMPASS_HEAD_Y / 2, 0]} rotation={[0, 0, legTilt]} />
        <ToonProp name="b01CompassPencilTip" geometry={tipGeo} color={PENCIL_YELLOW} position={[B01_COMPASS_RING_RADIUS, 0.13, 0]} rotation={[0, 0, Math.PI]} />
      </group>
    </group>
  )
}

function CompassStartRotation({ compassRef, children }) {
  const ref = useRef(null)
  useFrame(() => {
    if (ref.current && compassRef.current?.active) ref.current.rotation.y = -compassRef.current.startAngle
  })
  return <group ref={ref}>{children}</group>
}

// ── B02 지각생 호명 ─────────────────────────────────────────────────────────
// rollRef.current = { active, elapsedMs, marks: [{ x, z }] × 3 }
// 떨어지는 소품은 분필 대신 B02WorldProps의 출석부(bossProps/B02Props.jsx)가 맡는다.

export function B02RollCallVisual({ rollRef }) {
  const markRefs = useRef([])
  const marks = useMemo(() => Array.from({ length: B02_ROLL_CALL_MARK_COUNT }, () => createBossMark(circleLoop(B02_ROLL_CALL_RADIUS, { segments: 40 }), [0, 0, B02_ROLL_CALL_RADIUS])), [])
  useEffect(() => () => marks.forEach((m) => m.dispose()), [marks])
  useFrame(() => {
    const r = rollRef.current
    for (let i = 0; i < B02_ROLL_CALL_MARK_COUNT; i += 1) {
      const m = markRefs.current[i]
      if (!m) continue
      const st = r?.active ? getB02RollCallMarkState(r.elapsedMs, i) : null
      m.visible = !!st?.visible
      if (!m.visible) continue
      m.position.set(r.marks[i].x, 0.045, r.marks[i].z)
      setBossMark(marks[i].material, st.progress, st.impactAgeMs < IMPACT_FLASH_MS)
    }
  })
  return (
    <group name="B02 지각생 호명 표식">
      {marks.map((mark, i) => (
        <mesh key={i} ref={(m) => { markRefs.current[i] = m }} name="b02-roll-call-mark" geometry={mark.geometry} material={mark.material} renderOrder={8} visible={false} />
      ))}
    </group>
  )
}

// ── B03 호루라기 피구공 ─────────────────────────────────────────────────────
// dodgeRef.current = { active, x, z, yaw, elapsedMs }
const DUST_MS = 320
const LANE_BLINKS = 2
const BALL_RED = 0xd8382e

export function B03DodgeballVisual({ dodgeRef }) {
  const laneRefs = useRef([])
  const bounceDistances = useMemo(() => getB03DodgeballBounceDistances(), [])
  const ballGeo = cachedGeo('dodgeball', () => new THREE.SphereGeometry(B03_DODGEBALL_BALL_RADIUS, 16, 12))
  const seamGeo = cachedGeo('dodgeballSeam', () => new THREE.TorusGeometry(B03_DODGEBALL_BALL_RADIUS * 1.01, 0.018, 6, 20))
  const dustGeo = cachedGeo('dodgeDust', () => new THREE.RingGeometry(0.12, 0.3, 16))
  const L = B03_DODGEBALL_LANE_LENGTH
  const marks = useMemo(() => Array.from({ length: B03_DODGEBALL_COUNT }, () => (
    createBossMark(rectLoop(B03_DODGEBALL_LANE_WIDTH / 2, L / 2, 0, L / 2), [0, 0, L], { lane: [0, 1] })
  )), [L])
  useEffect(() => () => marks.forEach((m) => m.dispose()), [marks])
  useFrame(() => {
    const d = dodgeRef.current
    const active = !!d?.active
    const t = active ? d.elapsedMs : 0
    const telegraph = t < B03_DODGEBALL_TELEGRAPH_MS
    const dist = getB03DodgeballDistance(t)
    // 깜빡임: 예고 900ms 동안 2번 밝아졌다 어두워진다(읽히는 선 아래로는 내려가지 않는다).
    const blink = telegraph ? 0.7 + 0.3 * (0.5 + 0.5 * Math.cos((t / B03_DODGEBALL_TELEGRAPH_MS) * LANE_BLINKS * Math.PI * 2)) : 0.55
    for (let i = 0; i < B03_DODGEBALL_COUNT; i += 1) {
      const lane = laneRefs.current[i]
      if (!lane?.group) continue
      lane.group.visible = active
      if (!active) continue
      lane.group.position.set(d.x, 0, d.z)
      lane.group.rotation.y = getB03DodgeballLaneYaw(d.yaw, i)
      // 공이 구르는 동안은 옅은 길만 남는다(progress 0).
      setBossMark(marks[i].material, telegraph ? t / B03_DODGEBALL_TELEGRAPH_MS : 0, !telegraph && t - B03_DODGEBALL_TELEGRAPH_MS < IMPACT_FLASH_MS, blink)
      lane.ball.visible = dist != null
      if (dist != null) {
        lane.ball.position.set(0, getB03DodgeballHeight(dist), dist)
        // 굴러가는 회전(레인 방향 = 로컬 +Z → X축 회전).
        lane.ball.rotation.x = dist / B03_DODGEBALL_BALL_RADIUS
      }
      for (let b = 0; b < lane.dust.length; b += 1) {
        const dust = lane.dust[b]
        if (!dust) continue
        const passedMs = dist == null ? -1 : ((dist - bounceDistances[b]) / B03_DODGEBALL_SPEED) * 1000
        // 레인 끝 착지(마지막 바운스)는 공이 거기서 멈추므로 거리 대신 경과로 센다.
        const ageMs = b === lane.dust.length - 1 && dist != null && dist >= L
          ? t - B03_DODGEBALL_TELEGRAPH_MS - ((L - B03_DODGEBALL_START_DISTANCE) / B03_DODGEBALL_SPEED) * 1000
          : passedMs
        dust.visible = ageMs >= 0 && ageMs < DUST_MS
        if (dust.visible) {
          const p = ageMs / DUST_MS
          const s = 0.6 + p * 1.4
          dust.scale.set(s, s, 1)
          dust.material.opacity = 0.75 * (1 - p)
        }
      }
    }
  })
  return (
    <group name="B03 호루라기 피구공">
      {Array.from({ length: B03_DODGEBALL_COUNT }, (_, i) => {
        const slot = { dust: [] }
        return (
          <group key={i} ref={(g) => { slot.group = g; laneRefs.current[i] = slot }} visible={false}>
            <mesh name="b03-dodgeball-lane-mark" geometry={marks[i].geometry} material={marks[i].material} position={[0, 0.045, 0]} renderOrder={8} />
            <group ref={(g) => { slot.ball = g }} name="b03-dodgeball" visible={false}>
              <ToonProp name="b03DodgeballBody" geometry={ballGeo} color={BALL_RED} emissive={0.1} outline={1.08} />
              <mesh geometry={seamGeo} material={getCachedToonMat(0x7a1712, 0.04)} rotation={[0, Math.PI / 2, 0]} renderOrder={5} />
            </group>
            {bounceDistances.map((bd, b) => (
              <mesh key={b} ref={(m) => { slot.dust[b] = m }} name="b03-dodgeball-dust" geometry={dustGeo} position={[0, 0.06, bd]} rotation={FLAT} renderOrder={11} visible={false}>
                <meshBasicMaterial color="#c9b99a" transparent opacity={0.75} depthWrite={false} toneMapped={false} />
              </mesh>
            ))}
          </group>
        )
      })}
    </group>
  )
}

// ── B04 프라이팬 달걀 · 기름 웅덩이 ─────────────────────────────────────────
// panRef.current = { fan: {…BossFanTelegraph}, eggsActive, eggsElapsedMs, eggs: [{ fromX, fromZ, x, z }] × 4 }
const EGG_WHITE = 0xfaf6ea
const EGG_YOLK = 0xf6b520
// 2026-12-13 보스 공격 소품(plan_v2 W2): 달걀은 보스 머리 위 중심이 아니라 프라이팬이 바닥을 친 자리에서 튀어 오른다.
// 팬 자리 = ZombieMesh panFlip 내려친 오른팔(armR −1.27rad, 어깨 [0.53, 0.61, 0], 팬 바닥 중심 팔 로컬 y −1.50 → 메시 [0.53, 0.17, 1.43])
// × 보스 시각 배율 0.888(2.00 × 4/3 × 0.333): 정면 1.27, 오른쪽 0.47, 바닥 위 0.15.
// 정면은 달걀 0(+45°)·3(−45°) 방향의 가운데(lib/b04PanFlip.js B04_PAN_EGG_ANGLES_DEG)로 되찾는다.
// 팬이 내려오는 80ms(ZombieMesh panFlip) 동안은 숨기고, 착지 시각(B04_PAN_EGG_FLIGHT_MS = 웅덩이 시작)은 그대로다.
export const B04_EGG_PAN_FORWARD = 1.27
export const B04_EGG_PAN_SIDE = 0.47
export const B04_EGG_PAN_Y = 0.15
export const B04_EGG_POP_DELAY_MS = 80
const EGG_ARC_HEIGHT = 1.4

export function B04PanEggsVisual({ panRef }) {
  const eggRefs = useRef([])
  const puddleGeo = useMemo(() => new THREE.CircleGeometry(B04_PAN_PUDDLE_RADIUS, 36), [])
  const edgeGeo = useMemo(() => new THREE.RingGeometry(B04_PAN_PUDDLE_RADIUS - 0.09, B04_PAN_PUDDLE_RADIUS, 36), [])
  useEffect(() => () => { puddleGeo.dispose(); edgeGeo.dispose() }, [puddleGeo, edgeGeo])
  const whiteGeo = cachedGeo('eggWhite', () => new THREE.CylinderGeometry(0.34, 0.38, 0.05, 14))
  const yolkGeo = cachedGeo('eggYolk', () => new THREE.SphereGeometry(0.13, 12, 8))
  useFrame(() => {
    const pan = panRef.current
    const active = !!pan?.eggsActive
    const t = active ? pan.eggsElapsedMs : 0
    const fly = getB04PanEggFlightProgress(t)
    const puddle = active && isB04PanPuddleActive(t)
    const fade = getB04PanPuddleFade(t)
    // 팬 자리(위 주석): 정면 = 달걀 0·마지막 착지 방향의 합.
    const first = active ? pan.eggs?.[0] : null
    const last = active ? pan.eggs?.[B04_PAN_EGG_COUNT - 1] : null
    let fwdX = 0
    let fwdZ = 1
    if (first && last) {
      const fx = (first.x - first.fromX) + (last.x - last.fromX)
      const fz = (first.z - first.fromZ) + (last.z - last.fromZ)
      const len = Math.sqrt(fx * fx + fz * fz)
      if (len > 1e-6) { fwdX = fx / len; fwdZ = fz / len }
    }
    // 오른쪽 = 메시 +x = (cos yaw, −sin yaw) = (fwdZ, −fwdX).
    const offX = fwdX * B04_EGG_PAN_FORWARD + fwdZ * B04_EGG_PAN_SIDE
    const offZ = fwdZ * B04_EGG_PAN_FORWARD - fwdX * B04_EGG_PAN_SIDE
    const pop = Math.min(1, Math.max(0, (t - B04_EGG_POP_DELAY_MS) / (B04_PAN_EGG_FLIGHT_MS - B04_EGG_POP_DELAY_MS)))
    for (let i = 0; i < B04_PAN_EGG_COUNT; i += 1) {
      const slot = eggRefs.current[i]
      if (!slot?.group) continue
      slot.group.visible = active && (fly < 1 || puddle)
      if (!slot.group.visible) continue
      const e = pan.eggs[i]
      const sx = e.fromX + offX
      const sz = e.fromZ + offZ
      slot.egg.visible = t >= B04_EGG_POP_DELAY_MS
      slot.egg.position.set(
        sx + (e.x - sx) * pop,
        B04_EGG_PAN_Y + (0.05 - B04_EGG_PAN_Y) * pop + 4 * EGG_ARC_HEIGHT * pop * (1 - pop),
        sz + (e.z - sz) * pop,
      )
      slot.egg.rotation.x = pop < 1 ? pop * Math.PI * 3 : 0
      slot.puddle.visible = puddle
      slot.puddle.position.set(e.x, 0, e.z)
      slot.oilMat.opacity = BOSS_SPECIAL_VISUALS.oil.surfaceOpacity * fade
      slot.edgeMat.opacity = BOSS_SPECIAL_VISUALS.slowEdge.surfaceOpacity * fade
    }
  })
  const v = BOSS_SPECIAL_VISUALS
  return (
    <group name="B04 프라이팬 달걀 웅덩이">
      {Array.from({ length: B04_PAN_EGG_COUNT }, (_, i) => {
        const slot = {}
        return (
          <group key={i} ref={(g) => { slot.group = g; eggRefs.current[i] = slot }} visible={false}>
            <group ref={(g) => { slot.puddle = g }} visible={false}>
              <mesh name="b04-pan-oil-puddle" geometry={puddleGeo} position={[0, 0.043, 0]} rotation={FLAT} renderOrder={8}>
                <meshBasicMaterial ref={(m) => { slot.oilMat = m }} color={v.oil.surface} transparent opacity={v.oil.surfaceOpacity} depthWrite={false} toneMapped={false} />
              </mesh>
              <mesh name="b04-pan-slow-edge" geometry={edgeGeo} position={[0, 0.046, 0]} rotation={FLAT} renderOrder={9}>
                <meshBasicMaterial ref={(m) => { slot.edgeMat = m }} color={v.slowEdge.surface} transparent opacity={v.slowEdge.surfaceOpacity} depthWrite={false} toneMapped={false} />
              </mesh>
            </group>
            <group ref={(g) => { slot.egg = g }} name="b04-fried-egg">
              <ToonProp name="b04EggWhite" geometry={whiteGeo} color={EGG_WHITE} outline={1.08} />
              <ToonProp name="b04EggYolk" geometry={yolkGeo} color={EGG_YOLK} emissive={0.12} outline={1.08} position={[0.04, 0.05, 0.02]} scale={[1, 0.6, 1]} />
            </group>
          </group>
        )
      })}
    </group>
  )
}

// ── B04 국물 연쇄 폭발 ──────────────────────────────────────────────────────
// chainRef.current = createB04SoupChainState() 상태 그대로.
export function B04SoupChainVisual({ chainRef }) {
  const slots = useRef([])
  const marks = useMemo(() => Array.from({ length: B04_SOUP_CHAIN_COUNT }, () => createBossMark(circleLoop(B04_SOUP_CHAIN_RADIUS), [0, 0, B04_SOUP_CHAIN_RADIUS])), [])
  useEffect(() => () => marks.forEach((m) => m.dispose()), [marks])
  useFrame(() => {
    const st = chainRef.current
    for (let i = 0; i < B04_SOUP_CHAIN_COUNT; i += 1) {
      const mesh = slots.current[i]
      if (!mesh) continue
      const circle = st?.circles?.[i]
      const { stage, progress } = circle ? getB04SoupChainCircleStage(st, i) : { stage: 'over', progress: 1 }
      mesh.visible = stage === 'telegraph' || stage === 'explode'
      if (!mesh.visible) continue
      mesh.position.set(circle.x, 0.045, circle.z)
      setBossMark(marks[i].material, progress, stage === 'explode')
    }
  })
  return (
    <group name="B04 국물 연쇄 폭발">
      {marks.map((mark, i) => (
        <mesh key={i} ref={(m) => { slots.current[i] = m }} name="b04-soup-chain-mark" geometry={mark.geometry} material={mark.material} renderOrder={8} visible={false} />
      ))}
    </group>
  )
}

// 진입 예열(lib/runtimePrewarm.js): 보스 특수기 바닥 표시(분필·장애물 그림자·기름 웅덩이 — MeshBasic transparent · toneMapped 끔)는
// 보스와 함께 마운트돼 첫 특수기 때 그려진다. 번짐(createTelegraphFeatherMaterial)·예고(createBossMark)는 telegraphStyle 등록이 덮는다.
registerPrewarm({
  key: 'boss-special-floor',
  when: { bosses: 'any' },
  create: () => createMaterialStubs('boss-special-floor-prewarm', [
    () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }),
  ]),
  source: 'components/BossSpecialVisuals.jsx',
})
