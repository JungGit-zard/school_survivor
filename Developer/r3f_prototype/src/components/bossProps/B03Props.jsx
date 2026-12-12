// B03 체육 선생(S3) 공격 소품 — plan_v2 W2 (W:/ezs-work/wf1212/out/bossprops/plan_v2.md).
//
// 읽는 ref(props.refs, bossPropRefs.js): b03ShuttleRef { phase, passIndex, laneZ, startX, endX, ... } · dodgeRef { active, x, z, yaw, elapsedMs, thrown, hit } ·
//   chargeStateRef · chargeStateElapsedRef · groupRef.
// 월드 소품 props: refs, shuttle(Enemy의 b03ShuttleVisual), bounds({ halfX, halfZ }), stageId.
// 공통 규칙(plan_v2): 그림만 · useFrame 할당 0 · Math.random 금지 · 라바콘은 어떤 collider/sight 목록에도 넣지 않는다.
// 피구공: 손 공이 숨는 프레임 = 월드 공이 나오는 프레임(dodgeRef.elapsedMs가 예고 900ms를 넘는 프레임).
//
// ① 셔틀런 라바콘: 레인(폭 1.2) 양 끝 네 모서리 "바깥"에 흰 띠 두른 콘(전체 높이 0.37 ≤ 0.4, 외곽선 1.08).
//    위치는 바닥 레인과 같은 React 상태(b03ShuttleVisual)에서 바로 나온다 → HP 30% 세 번째 레인 이동(retelegraph) 때 레인과 같은 커밋에 옮겨진다.
//    레인이 보이는 단계(idle 아님, stage3)에서만 보인다. 바닥 채움 위를 덮지 않는다(받침 가장자리가 레인 밖 0.05).
// ② 피구공 안기: 예고 0~900ms 동안 두 팔(왼손 1개, 오른손 2개)에 공 3개(반지름 = 판정 0.26, 외곽선 1.08)를 안는다.
//    900ms(B03_DODGEBALL_TELEGRAPH_MS)에 손 공이 숨고 같은 프레임에 BossSpecialVisuals의 레인 공 3개가 나온다.
//    프레임 순서: 월드 소품(B03WorldProps)은 보스와 함께 마운트돼 Enemy 판정 useFrame보다 먼저 돈다 — B03DodgeballVisual과 같은 자리다.
//    손 소품은 RigidBody(스폰 연출 뒤)에 늦게 붙어 Enemy 뒤에 돈다. 그래서 월드 쪽이 매 프레임 dodgeRef를 표본으로 떠 두고(sampleB03Frame)
//    손 공·팔 포즈(ZombieMesh whistle)는 그 표본을 읽는다 → 레인 공과 정확히 같은 프레임 값을 본다.
// ③ 호루라기: 3D 추가 없음(얼굴 SDF에 이미 그려져 있다).
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { getCachedOutlineMat, getCachedToonMat, inflateScale } from '../../lib/toon.js'
import { B03_DODGEBALL_BALL_RADIUS, B03_DODGEBALL_TELEGRAPH_MS } from '../../lib/b03WhistleDodgeball.js'
import { B03_SHUTTLE_LANE_WIDTH, getB03ShuttleRunLaneGeometry } from '../../lib/b03ShuttleRun.js'

const NON_TUNABLE = Object.freeze({ studioNonTunable: true, studioNonFocusable: true })
const noRaycast = () => null

// 단단한 소품 외곽선(plan_v2 규칙 8). BossSpecialVisuals ToonProp과 같은 inflateScale 규약.
export const B03_PROP_OUTLINE = 1.08
// = BossSpecialVisuals.jsx BALL_RED / 솔기 색(던진 공과 같은 공이다).
export const B03_DODGEBALL_COLOR = 0xd8382e
export const B03_DODGEBALL_SEAM_COLOR = 0x7a1712
// 예고 시작 때 손 공이 커지며 나타나는 시간(ms). 판정 경과(dodgeRef.elapsedMs) 기준.
export const B03_HELD_BALL_SCALE_IN_MS = 120

// ── 피구공 안기 포즈(ZombieMesh whistle 구역이 읽는다). 팔 rotation.x: 0 = 아래, −π/2 = 정면. z: +면 오른쪽(+x)으로 벌어진다.
// 안기: 두 팔을 앞으로 뻗어 주먹이 공 두 개를 바깥에서 감싼다. 흩뿌리기: 900ms부터 150ms 동안 앞·바깥으로 활짝 편다.
export const B03_DODGEBALL_HUG_POSE = Object.freeze({ armX: -1.36, armLZ: -0.10, armRZ: 0.10 })
export const B03_DODGEBALL_SCATTER_POSE = Object.freeze({ armX: -1.62, armLZ: -0.72, armRZ: 0.72 })
export const B03_DODGEBALL_SCATTER_MS = 150

// B03 메시(ZombieMesh B03PhysicalEducationBossMesh) 어깨 = 팔 그룹 위치.
const B03_SHOULDER = Object.freeze({ L: Object.freeze([-0.55, 0.57, 0]), R: Object.freeze([0.55, 0.57, 0]) })
// 공 중심(보스 메시 좌표, 배율 적용 전). 메시 1 = 월드 0.888(2.00 × 4/3 × 0.333) → 공 반지름 0.26은 메시 0.293.
// 가슴 앞면(z 0.32)보다 공 반지름만큼 앞, 아래 두 개는 맞닿고(중심 간격 0.60) 위 하나가 그 사이에 얹힌다.
// lane = BossSpecialVisuals 레인 번호(0 = −20° = 보스 왼쪽, 1 = 정면, 2 = +20°).
const B03_HELD_BALL_MESH_POINTS = Object.freeze([
  Object.freeze({ lane: 0, side: 'L', point: Object.freeze([-0.30, 0.40, 0.70]) }),
  Object.freeze({ lane: 1, side: 'R', point: Object.freeze([0, 0.92, 0.66]) }),
  Object.freeze({ lane: 2, side: 'R', point: Object.freeze([0.30, 0.40, 0.70]) }),
])

// 메시 좌표 → 안기 포즈 팔 로컬 좌표(모듈 로드 때 한 번). 팔 회전 순서는 Object3D 기본 'XYZ'.
function toArmLocal(point, shoulder, armX, armZ) {
  const inverse = new THREE.Quaternion().setFromEuler(new THREE.Euler(armX, 0, armZ)).invert()
  const v = new THREE.Vector3(point[0] - shoulder[0], point[1] - shoulder[1], point[2] - shoulder[2]).applyQuaternion(inverse)
  return Object.freeze([v.x, v.y, v.z])
}

/** side('L' | 'R') → 그 팔이 드는 공 [{ lane, local(팔 로컬 위치) }]. */
export const B03_HELD_BALLS = Object.freeze(['L', 'R'].reduce((out, side) => {
  const armZ = side === 'L' ? B03_DODGEBALL_HUG_POSE.armLZ : B03_DODGEBALL_HUG_POSE.armRZ
  out[side] = Object.freeze(B03_HELD_BALL_MESH_POINTS.filter((b) => b.side === side).map((b) => Object.freeze({
    lane: b.lane, meshPoint: b.point, local: toArmLocal(b.point, B03_SHOULDER[side], B03_DODGEBALL_HUG_POSE.armX, armZ),
  })))
  return out
}, {}))

// ── 프레임 표본(월드 소품 → 손 소품·팔 포즈). 보스(refs 묶음)마다 하나. ─────────────────────────
const frameSamples = new WeakMap()

/** 렌더(useMemo) 때 부른다 — useFrame 안에서 만들지 않는다. */
export function getB03PropFrameSample(refs) {
  let sample = frameSamples.get(refs)
  if (!sample) {
    sample = { dodgeActive: false, dodgeElapsedMs: 0 }
    frameSamples.set(refs, sample)
  }
  return sample
}

/** 월드 소품 useFrame(Enemy 판정보다 먼저 = B03DodgeballVisual과 같은 값)에서 dodgeRef를 떠 둔다. 할당 없음. */
export function sampleB03Frame(sample, refs) {
  const d = refs?.dodgeRef?.current
  sample.dodgeActive = !!d?.active
  sample.dodgeElapsedMs = sample.dodgeActive ? d.elapsedMs : 0
  return sample
}

/** 손 공이 보이는가 = 피구공 시전 중이고 아직 던지기 전(< 900ms). 레인 공(getB03DodgeballDistance ≠ null)과 정확히 여집합. */
export function isB03HeldBallVisible(sample) {
  return !!sample?.dodgeActive && sample.dodgeElapsedMs < B03_DODGEBALL_TELEGRAPH_MS
}

export function getB03HeldBallScale(sample) {
  return Math.max(0.001, Math.min(1, (sample?.dodgeElapsedMs ?? 0) / B03_HELD_BALL_SCALE_IN_MS))
}

/** ZombieMesh whistle 포즈 시계: 표본이 있으면(게임 보스) 판정과 같은 경과, 없으면 포즈 나이(fallbackMs). 할당 없음. */
export function getB03DodgePoseMs(refs, fallbackMs) {
  const sample = refs ? frameSamples.get(refs) : undefined
  return sample && sample.dodgeActive ? sample.dodgeElapsedMs : fallbackMs
}

// 부모(팔) 월드 배율 → 손 공 월드 반지름을 판정 반지름 그대로 맞춘다. matrixWorld는 직전 렌더 값(배율은 팔 회전과 무관).
function getParentWorldScale(object) {
  const e = object?.parent?.matrixWorld?.elements
  if (!e) return 1
  const s = Math.sqrt(e[0] * e[0] + e[1] * e[1] + e[2] * e[2])
  return s > 1e-6 ? s : 1
}

// ── 라바콘 ───────────────────────────────────────────────────────────────────
// 월드 단위. 받침(0.3 × 0.03 × 0.3) + 원뿔(반지름 0.13, 높이 0.34) + 흰 띠. 전체 높이 0.37.
export const B03_CONE = Object.freeze({
  baseRadius: 0.13, height: 0.34, plinthSize: 0.3, plinthHeight: 0.03,
  // 받침 중심을 레인 모서리에서 X·Z 각각 이만큼 바깥으로 → 받침 가장자리가 레인 밖 0.05.
  gap: 0.2,
})
export const B03_CONE_TOTAL_HEIGHT = B03_CONE.plinthHeight + B03_CONE.height
export const B03_CONE_COUNT = 4
const CONE_ORANGE = 0xf07c1e
const CONE_WHITE = 0xf4f1e6
const CONE_SLOTS = Object.freeze([0, 1, 2, 3])
const ORIGIN = Object.freeze([0, 0, 0])

/**
 * 레인 네 모서리 바깥 콘 자리 [{ x, z }] × 4 — 레인이 안 보이면 null. React 렌더에서만 부른다(상태가 바뀔 때만).
 * 레인 X 범위·중심은 바닥 레인과 같은 getB03ShuttleRunLaneGeometry, 폭은 판정과 같은 B03_SHUTTLE_LANE_WIDTH.
 */
export function getB03ConeSpots(shuttle) {
  if (!shuttle || shuttle.phase === 'idle' || shuttle.phase == null) return null
  const { centerX, length } = getB03ShuttleRunLaneGeometry(shuttle.startX, shuttle.endX)
  const hx = length / 2 + B03_CONE.gap
  const hz = B03_SHUTTLE_LANE_WIDTH / 2 + B03_CONE.gap
  const z = Number.isFinite(shuttle.laneZ) ? shuttle.laneZ : 0
  return [
    { x: centerX - hx, z: z - hz }, { x: centerX + hx, z: z - hz },
    { x: centerX - hx, z: z + hz }, { x: centerX + hx, z: z + hz },
  ]
}

export function createB03ConeGeometries() {
  const c = B03_CONE
  // 흰 띠: 원뿔 높이 0.125~0.195 구간을 살짝 두껍게 감싼다(원뿔 반지름 0.082 → 0.055).
  return {
    plinth: new THREE.BoxGeometry(c.plinthSize, c.plinthHeight, c.plinthSize),
    cone: new THREE.ConeGeometry(c.baseRadius, c.height, 12),
    band: new THREE.CylinderGeometry(0.064, 0.09, 0.07, 12),
  }
}

// 툰 재질 + 검은 외곽선(BossSpecialVisuals ToonProp과 같은 방식 — 기존 프로그램만 쓴다).
// 손 소품은 보스 StudioTunedGroup 안에 붙는다: 그 traverse는 표시된 객체 "자신"만 건너뛰므로 메시마다 studioNonTunable을 단다
// (공유 캐시 재질 색·외곽선 배율이 Studio 튜닝에 물들지 않게).
function ToonPart({ geometry, color, emissive = 0.08, outline = B03_PROP_OUTLINE, name, ...props }) {
  const os = inflateScale(outline)
  return (
    <group name={name} userData={NON_TUNABLE} {...props}>
      <mesh geometry={geometry} material={getCachedOutlineMat()} scale={[os, os, os]} renderOrder={3} raycast={noRaycast} userData={NON_TUNABLE} />
      <mesh geometry={geometry} material={getCachedToonMat(color, emissive)} renderOrder={4} raycast={noRaycast} userData={NON_TUNABLE} />
    </group>
  )
}

/** 월드 소품(셔틀런 라바콘 + 피구공 프레임 표본). Enemy.jsx의 보스 특수기 바닥 표시 옆에 마운트된다. */
export function B03WorldProps({ refs, shuttle, stageId }) {
  const sample = useMemo(() => getB03PropFrameSample(refs), [refs])
  useFrame(() => { sampleB03Frame(sample, refs) })
  const geos = useMemo(() => createB03ConeGeometries(), [])
  useEffect(() => () => { geos.plinth.dispose(); geos.cone.dispose(); geos.band.dispose() }, [geos])
  // 바닥 레인(Enemy B03ShuttleRunVisual)은 stage3에서만 그린다 — 콘도 같다.
  const spots = getB03ConeSpots(stageId === 'stage3' ? shuttle : null)
  const c = B03_CONE
  return (
    <group name="b03-world-props" userData={NON_TUNABLE}>
      <group name="b03-shuttle-cones" visible={!!spots} userData={NON_TUNABLE}>
        {CONE_SLOTS.map((i) => (
          <group key={i} name="b03ShuttleCone" position={spots ? [spots[i].x, 0, spots[i].z] : ORIGIN} userData={NON_TUNABLE}>
            <ToonPart name="b03ShuttleConePlinth" geometry={geos.plinth} color={CONE_ORANGE} position={[0, c.plinthHeight / 2, 0]} />
            <ToonPart name="b03ShuttleConeBody" geometry={geos.cone} color={CONE_ORANGE} emissive={0.1} position={[0, c.plinthHeight + c.height / 2, 0]} />
            <ToonPart name="b03ShuttleConeBand" geometry={geos.band} color={CONE_WHITE} emissive={0.12} position={[0, c.plinthHeight + 0.16, 0]} />
          </group>
        ))}
      </group>
    </group>
  )
}

/**
 * 손 소품(피구공 안기). ZombieMesh B03의 두 팔(b01PeTeacherArmRRig · b01PeTeacherArmLRig) 각각의 마지막 자식.
 * props: reg, animPhase, refs, hitFlash, side('R' | 'L').
 */
export function B03HeldProps({ refs, side }) {
  const sample = useMemo(() => getB03PropFrameSample(refs), [refs])
  const groupRef = useRef(null)
  const ballRefs = useRef([])
  const geos = useMemo(() => ({
    ball: new THREE.SphereGeometry(B03_DODGEBALL_BALL_RADIUS, 16, 12),
    seam: new THREE.TorusGeometry(B03_DODGEBALL_BALL_RADIUS * 1.01, 0.018, 6, 20),
  }), [])
  useEffect(() => () => { geos.ball.dispose(); geos.seam.dispose() }, [geos])
  const balls = B03_HELD_BALLS[side] ?? B03_HELD_BALLS.R
  useFrame(() => {
    const group = groupRef.current
    if (!group) return
    const on = isB03HeldBallVisible(sample)
    group.visible = on
    if (!on) return
    const s = getB03HeldBallScale(sample) / getParentWorldScale(group)
    const list = ballRefs.current
    for (let i = 0; i < list.length; i += 1) if (list[i]) list[i].scale.setScalar(s)
  })
  return (
    <group ref={groupRef} name="b03-held-dodgeballs" visible={false} userData={NON_TUNABLE}>
      {balls.map((ball, i) => (
        <group key={ball.lane} name="b03HeldDodgeball" position={ball.local} userData={NON_TUNABLE}>
          <group ref={(o) => { ballRefs.current[i] = o }} userData={NON_TUNABLE}>
            <ToonPart name="b03HeldDodgeballBody" geometry={geos.ball} color={B03_DODGEBALL_COLOR} emissive={0.1} />
            <mesh geometry={geos.seam} material={getCachedToonMat(B03_DODGEBALL_SEAM_COLOR, 0.04)} rotation={[0, Math.PI / 2, 0]} renderOrder={5} raycast={noRaycast} userData={NON_TUNABLE} />
          </group>
        </group>
      ))}
    </group>
  )
}
