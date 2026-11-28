// 니쿠오 바이크 뒷자리에 탄 로자리 — 모델 전용 연출(게임플레이·레이서·NikuoCut 연결 없음).
// Terry 2026-11-28 "이제 오토바이 뒤에 로자리를 태우고 달리는 씬을 만들어라".
//
// 새 로자리를 만들지 않는다: 플레이어가 기본으로 보는 그 모델(DEFAULT_PLAYER_APPEARANCE = 'v9' → PlayerV9Model,
// 게임플레이 크기·외곽선)을 그대로 쓰고, 바깥 연출 그룹(위치·앞숙임·배율)과 파츠 자세만 더한다.
// 파츠 자세는 PlayerV9Model의 pose 콜백으로 걷기 애니메이션 대신 잡고, 값은 composeStudioPart*로 합성한다(Studio 값 보존).
//
// 자세: 꼬리 혹(NIKUO_BIKE_PILLION.seat)에 앉아 앞으로 살짝 숙이고, 두 손은 니쿠오 등 양옆(holds)을 잡고, 무릎을 굽혀
// 발은 뒷자리 발판(pegs)에. GLB 다리는 무릎 관절이 없는 한 덩어리(grp_leg* 아래 허벅지·양말·신발 메시)라서,
// 다리 그룹은 허벅지 방향으로 돌리고 양말·신발 메시만 무릎 피벗을 축으로 다시 돌려 굽힌다(2본 IK).
// 달리는 맛: 뒷머리·옆머리와 치마가 바람에 뒤로 날린다(파츠 회전만, 할당 없음).
import * as THREE from 'three'
import PlayerV9Model, { PLAYER_V9_RAW_MIN_Y, PLAYER_V9_SCALE } from './PlayerV9Model.jsx'
import { captureStudioPartBaseTransform, composeStudioPartPosition, composeStudioPartRotation } from './StudioTunedGroup.jsx'
import { NIKUO_BIKE_PILLION } from './NikuoBike.jsx'
import { SLTERA_SIZE_SCALE } from '../lib/slteraEvent.js'

// ── 크기 ────────────────────────────────────────────────────────────────────
// 바이크는 SlteraCar와 같은 로컬 스케일로 만들었고, 게임에서 Sltera는 SLTERA_SIZE_SCALE(0.56)배로 로자리 옆을 지나간다.
// 같은 비율을 지키려고 게임플레이 크기의 로자리(gameplay → 0.9배)를 바이크 단위로 1/0.56배 해서 태운다.
export const ROSARI_PILLION_MODEL_SCALE = PLAYER_V9_SCALE * 0.9 // PlayerV9Model gameplay 배율(GLB 원본 → 모델 그룹)
export const ROSARI_PILLION_SIZE = 0.6 // Terry 11-28 "로자리 크기 70퍼센트로" → "10퍼센트 더 줄여" (원래의 60%)
export const ROSARI_PILLION_SCALE = ROSARI_PILLION_SIZE / SLTERA_SIZE_SCALE // 월드 크기 로자리 → 바이크 로컬 단위
const K = ROSARI_PILLION_SCALE * ROSARI_PILLION_MODEL_SCALE // GLB 원본 단위 → 바이크 단위
const FLOOR_Y = -0.32 - PLAYER_V9_RAW_MIN_Y * ROSARI_PILLION_MODEL_SCALE // PlayerV9Model 모델 그룹 y

// GLB 원본 좌표(+Z 앞)의 관절. PLAYER_v9_final.glb 노드 트리에서 읽은 값.
export const ROSARI_V9_JOINTS = Object.freeze({
  hipCenter: Object.freeze([0, 0.86, 0.125]), // grp_hips(0,1.345,0.12) + grp_leg*(±0.275,-0.485,0.005)의 가운데
  hipR: Object.freeze([0.275, 0.86, 0.125]),
  hipL: Object.freeze([-0.275, 0.86, 0.125]),
  shoulderR: Object.freeze([0.34, 1.885, 0.22]), // grp_armR
  shoulderL: Object.freeze([-0.34, 1.885, 0.22]),
  handR: Object.freeze([0.35, -0.722, 0.02]), // Hand_R, grp_armR 기준
  handL: Object.freeze([-0.35, -0.722, 0.02]),
  knee: Object.freeze([0, -0.29, 0]), // 허벅지 메시 아래 끝 = 양말 위 끝, grp_leg* 기준
  arch: Object.freeze([0, -0.845, 0.08]), // 신발 밑창 아래면의 발 가운데(발판에 닿는 점), grp_leg* 기준
  thighRadius: 0.13, // 앉았을 때 엉덩이 피벗에서 시트까지(허벅지 반두께)
})
const LOWER_LEG_MESHES = Object.freeze({
  R: Object.freeze(['Leg_R_sock', 'Shoe_R', 'Shoe_sole_R', 'Shoe_tongue_R']),
  L: Object.freeze(['Leg_L_sock', 'Shoe_L', 'Shoe_sole_L', 'Shoe_tongue_L']),
})

// ── 자리·자세 ─────────────────────────────────────────────────────────────────
export const ROSARI_PILLION = Object.freeze({
  // 60% 로자리는 팔이 짧아 더 숙여야 니쿠오 등에 손이 닿는다. 대신 고개를 더 들어(headPitch) 얼굴은 거의 똑바로 앞을 보고,
  // 머리띠 꼬리(머리 높이와 비슷해졌다) 뒤에 남는다.
  pitch: 0.59, // 엉덩이를 축으로 앞으로 숙임(라디안)
  hipLift: ROSARI_V9_JOINTS.thighRadius * K, // 시트 윗면 → 엉덩이 피벗
  headPitch: -0.7, // 숙인 몸에서 고개를 들어 니쿠오 어깨 너머 앞을 본다(얼굴이 머리띠 꼬리에 닿지 않게)
  headYaw: 0.24, // 니쿠오 어깨 너머로 살짝 고개를 돌려 앞을 본다(+X 쪽)
  headRoll: 0.06,
  kneePole: Object.freeze([0.45, 0.25, 1]), // 무릎이 굽는 쪽: 앞 + 바깥 + 조금 위(바이크 좌표, 오른쪽 기준)
})

// 바이크 슬롯(seat 원점) 안의 로자리 그룹 배치: 엉덩이 가운데가 seat 위 hipLift에 오도록 모델을 옮긴다.
export const ROSARI_PILLION_MODEL_OFFSET = Object.freeze([
  0,
  -ROSARI_PILLION_SCALE * (FLOOR_Y + ROSARI_PILLION_MODEL_SCALE * ROSARI_V9_JOINTS.hipCenter[1]),
  -ROSARI_PILLION_SCALE * ROSARI_PILLION_MODEL_SCALE * ROSARI_V9_JOINTS.hipCenter[2],
])

const V = (a) => new THREE.Vector3(...a)
const SEAT = V(NIKUO_BIKE_PILLION.seat)
const HIP_BIKE = SEAT.clone().add(new THREE.Vector3(0, ROSARI_PILLION.hipLift, 0))
const PITCH_Q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), ROSARI_PILLION.pitch)
const PITCH_INV = PITCH_Q.clone().invert()
const HIP_RAW = V(ROSARI_V9_JOINTS.hipCenter)

// GLB 원본 좌표 ↔ 바이크 로컬 좌표(앞숙임·배율 포함). 테스트와 자세 풀이가 같은 변환을 쓴다.
export function rosariRawToBike(raw, out = new THREE.Vector3()) {
  return out.copy(raw).sub(HIP_RAW).multiplyScalar(K).applyQuaternion(PITCH_Q).add(HIP_BIKE)
}
export function rosariBikeToRaw(bike, out = new THREE.Vector3()) {
  return out.copy(bike).sub(HIP_BIKE).applyQuaternion(PITCH_INV).multiplyScalar(1 / K).add(HIP_RAW)
}

const DOWN = new THREE.Vector3(0, -1, 0)
const eulerOf = (q) => Object.freeze(new THREE.Euler().setFromQuaternion(q, 'XYZ').toArray().slice(0, 3))
const aim = (from, to) => new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize())

// 팔: 어깨 → 손 방향을 니쿠오 등 양옆(holds)으로 돌린다. 팔은 한 덩어리라 길이가 모자라면 그 방향으로 뻗은 데서 멈춘다.
function solveArm(shoulder, handRest, holdBike) {
  const want = rosariBikeToRaw(V(holdBike)).sub(V(shoulder))
  return eulerOf(aim(V(handRest), want))
}

// 다리: 엉덩이(hip) → 무릎(a) → 발 가운데(b) 2본 IK. 발 가운데를 발판 윗면(pegs)에 정확히 올린다.
function solveLeg(hip, pegBike, side) {
  const h = V(hip)
  const knee0 = V(ROSARI_V9_JOINTS.knee)
  const archRest = V(ROSARI_V9_JOINTS.arch).sub(knee0) // 무릎 → 발 가운데(다리 그룹 기준, 굽히기 전)
  const a = knee0.length()
  const b = archRest.length()
  const foot = rosariBikeToRaw(V(pegBike).add(new THREE.Vector3(0, 0.015, 0))) // 페그 반지름만큼 위 = 페그 윗면
  const toFoot = foot.clone().sub(h)
  const d = THREE.MathUtils.clamp(toFoot.length(), Math.abs(a - b) + 1e-4, a + b - 1e-4)
  const u = toFoot.clone().normalize()
  const pole = V(ROSARI_PILLION.kneePole)
  pole.x *= side
  pole.applyQuaternion(PITCH_INV)
  const w = pole.sub(u.clone().multiplyScalar(pole.dot(u))).normalize()
  const cosA = (a * a + d * d - b * b) / (2 * a * d)
  const kneeRaw = h.clone().add(u.clone().multiplyScalar(a * cosA)).add(w.multiplyScalar(a * Math.sqrt(Math.max(0, 1 - cosA * cosA))))
  const legQ = aim(DOWN, kneeRaw.clone().sub(h))
  // 다리 그룹 안에서 본 발 위치 → 무릎에서 그쪽으로 아랫다리를 굽힌다
  const footLocal = foot.clone().sub(h).applyQuaternion(legQ.clone().invert())
  const kneeQ = aim(archRest, footLocal.sub(knee0))
  return Object.freeze({ leg: eulerOf(legQ), knee: eulerOf(kneeQ), kneeQ: Object.freeze(kneeQ.toArray()) })
}

const [PEG_R, PEG_L] = NIKUO_BIKE_PILLION.pegs
const [HOLD_R, HOLD_L] = NIKUO_BIKE_PILLION.holds
export const ROSARI_PILLION_POSE = Object.freeze({
  armR: solveArm(ROSARI_V9_JOINTS.shoulderR, ROSARI_V9_JOINTS.handR, HOLD_R),
  armL: solveArm(ROSARI_V9_JOINTS.shoulderL, ROSARI_V9_JOINTS.handL, HOLD_L),
  legR: solveLeg(ROSARI_V9_JOINTS.hipR, PEG_R, 1),
  legL: solveLeg(ROSARI_V9_JOINTS.hipL, PEG_L, -1),
})

// ── 바람 ────────────────────────────────────────────────────────────────────
// 뒷머리·옆머리: 정수리 쪽 위 끝을 축으로 아래 끝이 뒤로 들린다. 치마: 허리(grp_skirt 원점)를 축으로 뒤로 날린다.
// 피벗은 각 메시 부모(grp_head / grp_skirt) 기준 GLB 원본 좌표.
export const ROSARI_PILLION_WIND = Object.freeze({
  hair: Object.freeze([
    Object.freeze({ name: 'Hair_bob_back', pivot: Object.freeze([0, 0.7, -0.47]), base: 0.24, amp: 0.06 }),
    Object.freeze({ name: 'Hair_bob_side_L', pivot: Object.freeze([-0.56, 0.7, -0.15]), base: 0.13, amp: 0.05 }),
    Object.freeze({ name: 'Hair_bob_side_R', pivot: Object.freeze([0.56, 0.7, -0.15]), base: 0.13, amp: 0.05 }),
  ]),
  skirt: Object.freeze({ name: 'grp_skirt', base: 0.07, amp: 0.035 }),
  freq: Object.freeze([21, 34]), // rad/s 두 겹 — 펄럭임이 기계적으로 반복돼 보이지 않게
})

// 장면당 한 번: 자세에 쓰는 노드를 찾아 Studio base를 확정해 둔다.
const _nodes = new WeakMap()
function pillionNodes(scene) {
  let n = _nodes.get(scene)
  if (n) return n
  const find = (name) => {
    const o = scene.getObjectByName(name)
    if (o) captureStudioPartBaseTransform(o)
    return o ?? null
  }
  n = {
    lowerR: LOWER_LEG_MESHES.R.map(find).filter(Boolean),
    lowerL: LOWER_LEG_MESHES.L.map(find).filter(Boolean),
    hair: ROSARI_PILLION_WIND.hair.map((h) => ({ ...h, object: find(h.name), pivotV: V(h.pivot) })).filter((h) => h.object),
    skirt: find(ROSARI_PILLION_WIND.skirt.name),
  }
  _nodes.set(scene, n)
  return n
}

function setRotation(object, [x, y, z]) {
  if (!object) return
  object.rotation.set(
    composeStudioPartRotation(object, 'x', 0, x),
    composeStudioPartRotation(object, 'y', 0, y),
    composeStudioPartRotation(object, 'z', 0, z),
  )
}

// 피벗(부모 기준)을 축으로 회전: 위치 오프셋 = 피벗 + q(base − 피벗) − base, 회전 오프셋 = euler(q). 할당 없음.
const _off = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _axisX = new THREE.Vector3(1, 0, 0)
function setPivoted(object, pivot, q, euler) {
  const base = object.userData.studioPartBasePosition ?? object.position
  _off.copy(base).sub(pivot).applyQuaternion(q).add(pivot).sub(base)
  object.position.set(
    composeStudioPartPosition(object, 'x', 0, _off.x),
    composeStudioPartPosition(object, 'y', 0, _off.y),
    composeStudioPartPosition(object, 'z', 0, _off.z),
  )
  setRotation(object, euler)
}

const KNEE_V = V(ROSARI_V9_JOINTS.knee)
const KNEE_Q = {
  R: new THREE.Quaternion().fromArray(ROSARI_PILLION_POSE.legR.kneeQ),
  L: new THREE.Quaternion().fromArray(ROSARI_PILLION_POSE.legL.kneeQ),
}
const _windEuler = [0, 0, 0]

// PlayerV9Model pose 콜백: 걷기 대신 뒷자리 자세 + 바람.
export function poseRosariPillion(parts, scene, timeSec = 0) {
  const n = pillionNodes(scene)
  const P = ROSARI_PILLION_POSE
  setRotation(parts.slvR, P.armR)
  setRotation(parts.slvL, P.armL)
  setRotation(parts.legR, P.legR.leg)
  setRotation(parts.legL, P.legL.leg)
  for (const o of n.lowerR) setPivoted(o, KNEE_V, KNEE_Q.R, P.legR.knee)
  for (const o of n.lowerL) setPivoted(o, KNEE_V, KNEE_Q.L, P.legL.knee)
  setRotation(parts.head, [ROSARI_PILLION.headPitch, ROSARI_PILLION.headYaw, ROSARI_PILLION.headRoll])
  if (parts.head) parts.head.position.y = composeStudioPartPosition(parts.head, 'y', 0, 0)
  const [f1, f2] = ROSARI_PILLION_WIND.freq
  const gust = 0.6 * Math.sin(timeSec * f1) + 0.4 * Math.sin(timeSec * f2 + 1.3)
  for (const h of n.hair) {
    const angle = h.base + h.amp * gust
    _q.setFromAxisAngle(_axisX, angle)
    _windEuler[0] = angle
    setPivoted(h.object, h.pivotV, _q, _windEuler)
  }
  if (n.skirt) {
    const s = ROSARI_PILLION_WIND.skirt
    _windEuler[0] = s.base + s.amp * Math.sin(timeSec * f1 * 0.9 + 0.7)
    setRotation(n.skirt, _windEuler)
  }
}

const STILL = { current: false }

// NikuoBike의 passenger 슬롯에 넣는다: <NikuoBike passenger={<NikuoBikeRosari />} />
export default function NikuoBikeRosari({ outfit = 'default', hitFlashToken = 0 }) {
  return (
    <group name="nikuoBikeRosari" position={[0, ROSARI_PILLION.hipLift, 0]} rotation={[ROSARI_PILLION.pitch, 0, 0]}>
      <group position={ROSARI_PILLION_MODEL_OFFSET} scale={ROSARI_PILLION_SCALE}>
        <PlayerV9Model movingRef={STILL} hitFlashToken={hitFlashToken} gameplay outfit={outfit} pose={poseRosariPillion} shadow={false} />
      </group>
    </group>
  )
}
