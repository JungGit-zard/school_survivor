// 버스기사 아저씨 — Stage 8 클리어 뒤 마을버스 보너스 판(Terry 2026-12-12 "버스기사 아저씨 만들어", threemini).
// 사람(좀비 아님). 몸은 S7 붕어빵 아저씨·S8 노점 주인과 같은 몸(같은 관절 높이·같은 빌더 createStallBuilder({ character: true })
// = 정점색 툰 몸 SkinnedMesh 1 + 뒤집힌 껍질 외곽선 SkinnedMesh 1, 드로콜 2)에 버스기사 옷을 입혔다.
// buildVendorParts는 앞치마·목도리·털모자가 박혀 있고 무릎이 없어서(앉은 자세에 정강이가 필요) 같은 레시피로 여기서 다시 짓는다.
//   차림: 연청 반팔 제복 셔츠 + 짙은 초록 조끼(마을버스 초록) + 남색 넥타이 + 이름표(글자 없음) + 흰 운전 장갑 + 남색 기사 모자(초록 띠, 금색 둥근 배지 — 로고 없음).
//   얼굴: 넓적한 얼굴·턱살, 짙고 안쪽이 내려간 눈썹(무뚝뚝), 덥수룩한 희끗 콧수염, 볼 홍조와 작은 웃는 입(속은 다정).
//   체형: 노점 아저씨보다 배가 더 나오고 어깨가 조금 넓다. 키 약 1.47u(로사리 게임 크기 약 0.80u — 어른과 아이).
// 좌표: 원점 = 서 있을 때 두 발 가운데 바닥, 얼굴 = +z. 앉은 자세에서도 원점은 그대로(바닥)이고 엉덩이가 seatHeight에 온다.
// 뼈: 0 root · 1 body(엉덩이) · 2 head(목) · 3 armL(-x 어깨) · 4 armR(+x 어깨) · 5 legL · 6 legR(엉덩이 관절)
//     · 7 shinL · 8 shinR(무릎) · 9 wheel(핸들 — 앉은 자세에서만 보이고 steer로 돈다. 다른 자세에서는 크기 0).
// 자세(pose): 'stand'(대화 컷) · 'drive'(앉아서 두 손으로 핸들, steer −1..1에 따라 핸들·팔·몸·고개가 따라간다) · 'wave'(한 팔로 "타라" 손짓).
// steer: 숫자 또는 { current } ref. + = 로컬 +x 쪽으로 도는 회전(위에서 볼 때 반시계, yaw 증가) — RampageBus와 같은 규약.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { createStallBuilder, disposeStallObject } from './expansion/bungeoppangStallModel.js'

export const BUS_DRIVER_POSES = Object.freeze(['stand', 'drive', 'wave', 'portrait'])
export const BUS_DRIVER_BONES = Object.freeze({ root: 0, body: 1, head: 2, armL: 3, armR: 4, legL: 5, legR: 6, shinL: 7, shinR: 8, wheel: 9 })
export const BUS_DRIVER_HEIGHT = 1.47
// 앉은 자세: 바닥 → 엉덩이(좌석 윗면) 높이. RampageBus 운전석 방석 윗면이 여기에 맞춰져 있다.
export const BUS_DRIVER_SEAT_HEIGHT = 0.34

export const BUS_DRIVER_PALETTE = Object.freeze({
  shirt: '#A9CBEA', shirtDark: '#86AED4', vest: '#2F6B4A', vestDark: '#245639', tie: '#283457', tag: '#F4F2EA',
  button: '#E2B33C', pants: '#2F3440', shoe: '#1F1D22', skin: '#F0C49C', skinShade: '#D9A47C', blush: '#F2A08A',
  hair: '#6B625A', brow: '#3A332E', mustache: '#55504B', eye: '#1E1B22', eyeWhite: '#FFFFFF', mouth: '#8A3A32',
  glove: '#F7F7F4', capCrown: '#26304F', capBand: '#2F6B4A', brim: '#16181E', badge: '#E2B33C',
  wheel: '#2A2C31', wheelHub: '#5D616B',
})
const C = BUS_DRIVER_PALETTE

// 관절 높이(서 있을 때, 바닥 기준) — 노점 아저씨와 같은 몸.
const HIP_Y = 0.6; const KNEE_Y = 0.32; const NECK_Y = 1.13; const SHOULDER_Y = 1.04; const SHOULDER_X = 0.29; const LEG_X = 0.1
const ARM_LEN = 0.44

// 앉은 자세 팔(핸들 잡기): x = 앞으로 뻗기, z = 안쪽으로 모으기. 이 값으로 손 위치를 풀어 핸들을 그 자리에 둔다.
const DRIVE_ARM_X = -1.2
const DRIVE_ARM_Z = 0.25
// 핸들 바퀴: 수평에서 35° 눕힌 큰 버스 핸들(법선이 위·운전자 쪽). 손이 테 좌우 끝을 잡는다.
const WHEEL_TILT_X = Math.atan2(-Math.cos(35 * Math.PI / 180), -Math.sin(35 * Math.PI / 180)) // 토러스 기본 법선 +Z → (0, cos35, −sin35)
const handInRoot = (() => {
  // Euler XYZ = Rx·Rz: 아래로 늘어진 팔(0, −L, 0)을 z 먼저, x 다음으로 돌린다.
  const cz = Math.cos(DRIVE_ARM_Z); const sz = Math.sin(DRIVE_ARM_Z)
  const ca = Math.cos(DRIVE_ARM_X); const sa = Math.sin(DRIVE_ARM_X)
  return { x: SHOULDER_X - ARM_LEN * sz, y: SHOULDER_Y - ARM_LEN * cz * ca, z: -ARM_LEN * cz * sa }
})()
export const BUS_DRIVER_WHEEL = Object.freeze({
  radius: handInRoot.x,
  // 운전자 root 기준(서 있는 자세 좌표) 핸들 가운데. 앉으면 root가 내려가므로 바닥 기준 높이 = y − (HIP_Y − seatHeight).
  center: Object.freeze([0, handInRoot.y, handInRoot.z + 0.01]),
  tiltX: WHEEL_TILT_X,
  // 핸들 가운데 → 핸들 기둥 방향(법선 반대, 아래·앞)
  columnDir: Object.freeze([0, -Math.cos(35 * Math.PI / 180), Math.sin(35 * Math.PI / 180)]),
})
/** 앉은 자세에서 핸들 가운데의 위치(운전자 원점 = 바닥 기준). RampageBus가 핸들 기둥을 여기에 잇는다. */
export function busDriverWheelCenter(seatHeight = BUS_DRIVER_SEAT_HEIGHT) {
  const [x, y, z] = BUS_DRIVER_WHEEL.center
  return [x, y - (HIP_Y - seatHeight), z]
}

/** 기사 한 명(THREE.Group, 뼈 포함)을 짓는다. userData.bones / userData.stallTriangles. 해제 = disposeStallObject. */
export function buildBusDriver() {
  const b = createStallBuilder({ character: true }) // 사람: 외곽선 원래 두께
  const B = BUS_DRIVER_BONES
  // 다리: 허벅지(엉덩이 관절) + 정강이·신발(무릎). 앉으면 허벅지 앞으로, 정강이 아래로.
  for (const [thigh, shin, x] of [[B.legL, B.shinL, -LEG_X], [B.legR, B.shinR, LEG_X]]) {
    b.bone(thigh)
    b.cyl(0.085, 0.078, HIP_Y - KNEE_Y + 0.02, [x, (HIP_Y + KNEE_Y) / 2, 0], C.pants, { seg: 8 })
    b.bone(shin)
    b.cyl(0.076, 0.068, KNEE_Y - 0.05, [x, (KNEE_Y + 0.07) / 2, 0], C.pants, { seg: 8 })
    b.box([0.16, 0.08, 0.25], [x, 0.04, 0.035], C.shoe, { t: 0.02 })
  }
  // 몸통: 나온 배(조끼) + 바지 허리 + 셔츠 V 앞판 + 넥타이 + 단추 + 이름표 + 깃 + 목
  b.bone(B.body)
  b.cyl(0.2, 0.19, 0.14, [0, HIP_Y + 0.02, 0], C.pants, { seg: 10 })
  b.ball(0.5, [0, 0.86, 0.01], C.vest, { scale: [0.64, 0.62, 0.5], detail: 1 })
  b.box([0.1, 0.16, 0.03], [0, 1.03, 0.19], C.shirt, { r: [-0.4, 0, 0], outline: false }) // 조끼 V 사이로 보이는 셔츠
  b.box([0.045, 0.24, 0.02], [0, 0.95, 0.232], C.tie, { r: [-0.32, 0, 0], outline: false })
  for (const y of [0.78, 0.68]) b.ball(0.018, [0, y, 0.248], C.button, { outline: false })
  b.box([0.09, 0.035, 0.012], [-0.13, 0.98, 0.2], C.tag, { r: [-0.25, 0.35, 0], outline: false }) // 이름표(글자 없음)
  for (const s of [-1, 1]) b.box([0.08, 0.05, 0.02], [s * 0.06, NECK_Y - 0.05, 0.12], C.shirt, { r: [-0.4, 0, s * 0.5], t: 0.012 }) // 깃
  b.cyl(0.095, 0.105, 0.1, [0, NECK_Y - 0.03, 0], C.skin, { seg: 10 })
  // 머리: 넓적한 얼굴 + 턱살 + 귀 + 코 + 희끗한 옆·뒷머리 + 눈 + 무뚝뚝한 눈썹 + 콧수염 + 웃는 입 + 볼 홍조 + 기사 모자
  b.bone(B.head)
  b.ball(0.165, [0, NECK_Y + 0.15, 0.01], C.skin, { scale: [1.05, 1.0, 0.96], detail: 1 })
  b.ball(0.12, [0, NECK_Y + 0.065, 0.03], C.skin, { scale: [1.3, 0.72, 1.0], detail: 1 })
  for (const x of [-0.17, 0.17]) b.ball(0.04, [x, NECK_Y + 0.15, 0], C.skin, { scale: [0.6, 1, 0.9], t: 0.015 })
  b.ball(0.044, [0, NECK_Y + 0.135, 0.17], C.skinShade, { scale: [1, 0.9, 1], t: 0.012 })
  b.ball(0.168, [0, NECK_Y + 0.165, -0.045], C.hair, { scale: [1.05, 0.72, 0.9], detail: 1 })
  // 눈: 흰자 + 짙은 눈동자(게임 캐릭터와 같은 흰 눈 — 붉거나 빛나는 눈 없음)
  for (const x of [-0.062, 0.062]) {
    b.box([0.046, 0.05, 0.012], [x, NECK_Y + 0.18, 0.152], C.eyeWhite, { outline: false })
    b.box([0.024, 0.034, 0.012], [x + (x > 0 ? -0.004 : 0.004), NECK_Y + 0.177, 0.16], C.eye, { outline: false })
  }
  // 눈썹: 짙고 굵게, 안쪽 끝이 내려간다(무뚝뚝).
  for (const x of [-0.066, 0.066]) b.box([0.078, 0.026, 0.02], [x, NECK_Y + 0.222, 0.152], C.brow, { r: [0, 0, x > 0 ? 0.24 : -0.24], outline: false })
  for (const x of [-0.046, 0.046]) b.ball(0.05, [x, NECK_Y + 0.088, 0.158], C.mustache, { scale: [1.35, 0.55, 0.7], t: 0.012 })
  b.box([0.06, 0.014, 0.012], [0, NECK_Y + 0.05, 0.172], C.mouth, { r: [0, 0, 0], outline: false })
  for (const s of [-1, 1]) b.box([0.022, 0.012, 0.012], [s * 0.036, NECK_Y + 0.056, 0.17], C.mouth, { r: [0, 0, s * 0.5], outline: false }) // 입꼬리 위로
  for (const x of [-0.105, 0.105]) b.ball(0.034, [x, NECK_Y + 0.12, 0.135], C.blush, { scale: [1.2, 0.7, 0.45], outline: false })
  b.cyl(0.178, 0.176, 0.06, [0, NECK_Y + 0.255, 0], C.capBand, { seg: 12 })
  b.cyl(0.205, 0.178, 0.1, [0, NECK_Y + 0.33, -0.01], C.capCrown, { seg: 12, r: [-0.06, 0, 0] })
  b.box([0.27, 0.022, 0.13], [0, NECK_Y + 0.232, 0.2], C.brim, { r: [0.28, 0, 0], t: 0.015 })
  b.ball(0.032, [0, NECK_Y + 0.305, 0.185], C.badge, { scale: [1, 1, 0.4], t: 0.012 })
  // 팔: 어깨 덮개 + 반팔 소매(셔츠) + 맨팔 + 흰 장갑(소맷부리 + 손)
  for (const [bone, side] of [[B.armL, -1], [B.armR, 1]]) {
    b.bone(bone)
    const x = side * (SHOULDER_X + 0.015)
    b.ball(0.088, [x, SHOULDER_Y - 0.01, 0.005], C.shirt, { t: 0.02 })
    b.cyl(0.088, 0.08, 0.16, [x, SHOULDER_Y - 0.09, 0.005], C.shirt, { seg: 8 })
    b.cyl(0.058, 0.052, 0.22, [x, SHOULDER_Y - 0.27, 0.01], C.skin, { seg: 8 })
    b.cyl(0.062, 0.062, 0.045, [x, SHOULDER_Y - 0.385, 0.012], C.glove, { seg: 8, t: 0.015 })
    b.ball(0.064, [x, SHOULDER_Y - ARM_LEN, 0.02], C.glove, { t: 0.015 })
  }
  // 핸들(앉은 자세에서만 보인다): 테 + 가로살 + 가운데 뭉치. 뼈 기본 회전 = 기울기라 steer는 뼈 z(=핸들 법선)로만 돈다.
  b.bone(B.wheel)
  const [wx, wy, wz] = BUS_DRIVER_WHEEL.center
  const wheelM = new THREE.Matrix4().compose(new THREE.Vector3(wx, wy, wz), new THREE.Quaternion().setFromEuler(new THREE.Euler(WHEEL_TILT_X, 0, 0)), new THREE.Vector3(1, 1, 1))
  const R = BUS_DRIVER_WHEEL.radius
  b.geo(new THREE.TorusGeometry(R, 0.024, 5, 16), new THREE.TorusGeometry(R, 0.024 + 0.02, 5, 16), wheelM, C.wheel)
  b.geo(new THREE.BoxGeometry(R * 2, 0.03, 0.025), null, wheelM, C.wheel)
  b.geo(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 8).rotateX(Math.PI / 2), null, wheelM, C.wheelHub)

  const bones = []
  for (let i = 0; i < 10; i += 1) bones.push(new THREE.Bone())
  const [root, body, head, armL, armR, legL, legR, shinL, shinR, wheel] = bones
  for (const [bone, name] of [[root, 'root'], [body, 'body'], [head, 'head'], [armL, 'armL'], [armR, 'armR'], [legL, 'legL'], [legR, 'legR'], [shinL, 'shinL'], [shinR, 'shinR'], [wheel, 'wheel']]) bone.name = `bus-driver-bone-${name}`
  body.position.set(0, HIP_Y, 0); root.add(body)
  head.position.set(0, NECK_Y - HIP_Y, 0); body.add(head)
  armL.position.set(-SHOULDER_X, SHOULDER_Y - HIP_Y, 0); body.add(armL)
  armR.position.set(SHOULDER_X, SHOULDER_Y - HIP_Y, 0); body.add(armR)
  legL.position.set(-LEG_X, HIP_Y, 0); root.add(legL)
  legR.position.set(LEG_X, HIP_Y, 0); root.add(legR)
  shinL.position.set(0, KNEE_Y - HIP_Y, 0); legL.add(shinL)
  shinR.position.set(0, KNEE_Y - HIP_Y, 0); legR.add(shinR)
  wheel.position.set(wx, wy, wz); wheel.rotation.set(WHEEL_TILT_X, 0, 0); root.add(wheel)
  const group = b.build('bus-driver', { bones })
  group.userData.bones = { root, body, head, armL, armR, legL, legR, shinL, shinR, wheel }
  return group
}

const clamp1 = (v) => Math.max(-1, Math.min(1, Number(v) || 0))
const readValue = (v) => (v != null && typeof v === 'object' ? v.current : v)

/**
 * 자세 잡기(할당 없음). t = 계속 흐르는 시간(초). steer −1..1(drive에서만 쓴다). seatHeight = 바닥 → 엉덩이.
 */
export function poseBusDriver(driver, pose, t, steer = 0, seatHeight = BUS_DRIVER_SEAT_HEIGHT) {
  const b = driver.userData.bones
  b.root.position.set(0, 0, 0); b.root.rotation.set(0, 0, 0)
  b.body.position.set(0, HIP_Y, 0); b.body.rotation.set(0, 0, 0)
  b.head.rotation.set(0, 0, 0)
  b.armL.rotation.set(0, 0, 0.1); b.armR.rotation.set(0, 0, -0.1)
  b.legL.rotation.set(0, 0, 0); b.legR.rotation.set(0, 0, 0); b.shinL.rotation.set(0, 0, 0); b.shinR.rotation.set(0, 0, 0)
  b.wheel.scale.setScalar(1e-4); b.wheel.rotation.set(WHEEL_TILT_X, 0, 0)
  if (pose === 'drive') {
    const s = clamp1(steer)
    b.root.position.y = seatHeight - HIP_Y
    b.legL.rotation.set(-1.5, 0, -0.1); b.legR.rotation.set(-1.5, 0, 0.1)
    b.shinL.rotation.x = 1.5; b.shinR.rotation.x = 1.5
    b.wheel.scale.setScalar(1)
    b.wheel.rotation.z = s * 0.9 // + = 반시계(운전자가 볼 때) = 로컬 +x 쪽으로 돈다
    // 길 떨림 + 커브 쪽으로 몸·고개
    b.body.position.y = HIP_Y + Math.sin(t * 9) * 0.006
    b.body.rotation.set(0.04, 0, -s * 0.07)
    b.head.rotation.set(-0.04 + Math.sin(t * 1.3) * 0.02, s * 0.32 + Math.sin(t * 0.7) * 0.05, 0)
    // 핸들을 돌리면 +x 손이 올라가고 −x 손이 내려간다
    b.armL.rotation.set(DRIVE_ARM_X + s * 0.14, 0, DRIVE_ARM_Z)
    b.armR.rotation.set(DRIVE_ARM_X - s * 0.14, 0, -DRIVE_ARM_Z)
    return
  }
  if (pose === 'wave') {
    // 오른손(−x 팔)을 높이 들고 "타라"고 크게 손짓, 몸은 그쪽으로 살짝 기울고 고개를 갸웃.
    const w = Math.sin(t * 7)
    b.body.position.y = HIP_Y + Math.abs(Math.sin(t * 3.5)) * 0.01
    b.body.rotation.set(0, 0.12, 0.05)
    b.armL.rotation.set(-2.65 + w * 0.08, 0, -0.18 + w * 0.32)
    b.armR.rotation.set(-0.15, 0, -0.14)
    b.head.rotation.set(-0.06, 0.1, 0.1 + w * 0.03)
    return
  }
  if (pose === 'portrait') {
    // 대화 컷 초상 촬영용 고정 자세(시간에 따라 변하지 않음): 서서 고개를 살짝 들고 카메라(+x 쪽 앞)를 본다 — 모자 챙 밑 눈이 보이게.
    b.armL.rotation.set(-0.08, 0, 0.16); b.armR.rotation.set(-0.08, 0, -0.16)
    b.head.rotation.set(-0.16, 0.32, 0.03)
    return
  }
  // stand: 숨쉬기 + 천천히 둘러보기, 두 팔은 배 옆에 살짝 벌려서.
  b.body.position.y = HIP_Y + Math.sin(t * 2) * 0.008
  b.armL.rotation.set(-0.08, 0, 0.16 + Math.sin(t * 2) * 0.01); b.armR.rotation.set(-0.08, 0, -0.16 - Math.sin(t * 2) * 0.01)
  b.head.rotation.set(0.04, Math.sin(t * 0.5) * 0.2, 0)
}

/**
 * <BusDriverModel pose="stand"|"drive"|"wave" steer={number|ref} seatHeight? {...groupProps} />
 * 마운트마다 지오메트리·뼈를 새로 짓고 언마운트 때 해제한다(재질은 노점과 공유). 표시 조건 게이트 없음.
 */
export default function BusDriverModel({ pose = 'stand', steer = 0, seatHeight = BUS_DRIVER_SEAT_HEIGHT, ...groupProps }) {
  // 첫 그림부터 자세가 잡혀 있게(서 있을 때 핸들은 0 크기) 지은 직후 한 번 자세를 잡는다.
  const driver = useMemo(() => {
    const d = buildBusDriver()
    poseBusDriver(d, pose, 0, readValue(steer), seatHeight)
    return d
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => disposeStallObject(driver), [driver])
  const timeRef = useRef(0)
  const steerRef = useRef(steer)
  steerRef.current = steer
  const poseRef = useRef(pose)
  poseRef.current = pose
  useFrame((_, dt) => {
    timeRef.current += Math.min(dt, 0.1)
    poseBusDriver(driver, poseRef.current, timeRef.current, readValue(steerRef.current), seatHeight)
  })
  return (
    <group name="bus-driver-model" {...groupProps}>
      <primitive object={driver} dispose={null} />
    </group>
  )
}
