// 마을버스(초록·흰색) — Stage 8 클리어 뒤 보너스 판 「마을버스 폭주」에서 플레이어가 모는 버스(Terry 2026-12-12, threemini).
// "버스기사 아저씨가 로자리를 태우고 필드를 쓸면서 좀비를 마구 치어 죽이는 판". 배경은 Stage 7 「학교 앞 마을」.
// 지어낸 노선판 「JY 마을 08」만 쓴다(실존 운수회사·노선 브랜드·로고 없음).
//
// Stage 7 노란 학원 버스(VillageBusModel.jsx)와 같은 크기 상자(길이 4u × 폭 2u)·같은 좌표 관례·같은 저예산 레시피(모듈 수준 1회 병합,
// 정점색 툰 몸)로 새로 지었다. 학원 버스는 통짜 압출 차체에 아이 머리를 그림으로 붙인 것이라 실제 사람을 태울 수 없어서,
// 이 버스는 속이 빈 차체(옆벽·앞뒤판·바닥) + 투명 유리 + 앞쪽 천장 유리(선루프)로 짓고 안에 진짜 기사(BusDriverModel)와 로자리를 태운다.
// 게임 카메라(45° 내려다봄)에서 어느 방향으로 달려도 운전석과 로자리가 보이도록 앞 절반 천장이 유리다.
//
// 규칙: 큰 껍데기(차체)에는 외곽선 없음. 사람(기사·로자리)은 자기 외곽선 그대로. 전조등 빛(바닥)·유리에는 외곽선 없음. 주인공 둘레 원·표식 없음.
// 좌표: 로컬 +Z = 앞(플레이어 모델과 같은 앞), +Y = 위, 원점 = 바닥 가운데, 오른쪽(-X) = 승강문 쪽, 운전석 = 왼쪽(+X).
//   설계는 학원 버스와 같은 4u × 2u 상자에서 하고, 차체·바퀴·기사를 RAMPAGE_BUS_MODEL_SCALE(0.8)로 줄여 그린다 →
//   몸체·바퀴·거울·범퍼 전부 RAMPAGE_BUS_HALF_WIDTH(0.8) × RAMPAGE_BUS_HALF_LENGTH(1.6) 상자 안. 바닥 전조등 빛만 앞으로 뻗는다(효과).
//   로자리(rider)는 배율 밖 — 게임과 같은 크기로 탄다. 기사는 차와 함께 0.8배(앉은 키가 지붕 안에 들어가게).
// 드로콜(버스 자체 6 + 기사 2 = 8, 로자리 별도): 차체(정점색 툰, 노점과 같은 재질) · 유리(투명 1) · 램프(무광 정점색) · 글자 판(텍스처 1장)
//   · 바퀴(인스턴스 1개 = 앞뒤 차축 2개) · 전조등 바닥 빛(가산 1) · 기사(몸 + 외곽선 SkinnedMesh 2).
// 매 프레임 할당 없음.
//
// <RampageBus speed steer impactAt rider={<node/>} headlightBeams? />
//   speed    : u/s(숫자 또는 { current } ref). 바퀴 회전·차체 진동. 음수 = 후진.
//   steer    : −1..1(숫자 또는 ref). + = 로컬 +X 쪽으로 도는 중(위에서 볼 때 반시계, yaw 증가). 차체가 바깥으로 기울고 기사가 핸들을 돌린다.
//   impactAt : 좀비를 친 시각 = performance.now() ms(숫자 또는 ref). 그 뒤 0.36초 동안 통 튀고 덜컹인다. 값이 바뀔 때마다 다시.
//   rider    : 태울 로자리 노드. 슬롯 원점 = Player.jsx PlayerVisual에서 모델이 놓이는 원점(플레이어 몸 중심, 발 = 로컬 y −0.32)이라
//              PlayerVisual이 쓰는 그 모델 요소를 그대로 넘기면 된다(발밑 그림자는 shadow={false} 권장). 앞(+Z)을 본다.
// 부모 group이 위치·회전을 준다. 움직임은 그림 연출뿐이라 일반 useFrame으로 돈다(버스 판 동안 store phase는 'cleared'로 남기 때문에
// usePlayingFrame을 쓰면 멈춘다). 멈춰 서 있으면(speed 0, 충격 없음) 저절로 가만히 있다.
import { Suspense, useEffect, useRef } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { useFrame } from '@react-three/fiber'
import { mergeAndDispose, placed, positionsOnly, withColor } from './SlteraCar.jsx'
import { getSchoolyardPropMaterial } from './expansion/schoolyardProps.js'
import BusDriverModel, { BUS_DRIVER_SEAT_HEIGHT, BUS_DRIVER_WHEEL, busDriverWheelCenter } from './BusDriverModel.jsx'
import { RAMPAGE_BUS_HALF_LENGTH, RAMPAGE_BUS_HALF_WIDTH } from '../lib/busRampage.js'

// ── 크기 ──────────────────────────────────────────────────────────────────────
// 판정 상자(월드 u) = 3.2u × 1.6u(2026-12-12 디자인 리뷰: 학원 버스 0.8배 = B11 승합차 크기. 세로 폰 화면 가로 약 5.9u에 맞춘다).
// 정본 = lib/busRampage.js(Level_Mini)의 RAMPAGE_BUS_HALF_WIDTH/LENGTH(0.8 / 1.6). 여기서는 그대로 다시 내보낸다.
export { RAMPAGE_BUS_HALF_WIDTH, RAMPAGE_BUS_HALF_LENGTH }
// 아래 치수는 전부 '설계 단위'(학원 버스와 같은 4 × 2 상자)로 적었고, 차체·바퀴·기사를 통째로 이 배율로 줄여 그린다.
// 로자리만 배율 밖(월드 크기 그대로)에 태운다 — 게임과 같은 크기의 로자리가 작은 마을버스에 탄 모습.
export const RAMPAGE_BUS_DESIGN_HALF_WIDTH = 1.0
export const RAMPAGE_BUS_DESIGN_HALF_LENGTH = 2.0
export const RAMPAGE_BUS_MODEL_SCALE = RAMPAGE_BUS_HALF_LENGTH / RAMPAGE_BUS_DESIGN_HALF_LENGTH // 0.8

export const RAMPAGE_BUS_ROUTE_TEXT = 'JY 마을 08'
export const RAMPAGE_BUS_COLORS = Object.freeze({
  green: 0x3aa84a, greenDark: 0x2b7f39, lime: 0xc6df3c, white: 0xf4f4ee, roofGray: 0xdde1e6, vent: 0x9aa0a9,
  skirt: 0x2a2c33, bumper: 0x2d2f35, grille: 0x18191d, chrome: 0xc9ced6, frame: 0x1c1d22, doorGlass: 0x2a3f5c,
  floor: 0x6b7480, chassis: 0x1e1f24, housing: 0x4a4f58, dash: 0x33363d, seat: 0x3e6fb0, driverSeat: 0x2d3a4f,
  pole: 0xf2c418, fareBox: 0x8c939b, glint: 0xf4fbff,
  tire: 0x17171a, hub: 0xe9edf2, hubSpoke: 0x2b7f39,
  glass: 0xcfeaf2,
  headlight: 0xfff3cc, amber: 0xffa51f, tailRed: 0xff2d2d, gauge: 0x7fe6ff,
})
const K = RAMPAGE_BUS_COLORS

// ── 치수(설계 단위) ───────────────────────────────────────────────────────────
const RAMPAGE_BUS_FLOOR_Y = 0.42 // 실내 바닥 윗면
const BELT = 0.98 // 창 아래 끝(허리선)
const WIN_TOP = 1.76
const ROOF_Y = 1.85 // 지붕 판 가운데(1.78~1.92)
const WALL_OUT = 0.96 // 옆벽 바깥면 |x|
const WALL_T = 0.08
const BOTTOM_Y = 0.2
export const RAMPAGE_BUS_WHEELS = Object.freeze({ front: 1.28, rear: -1.2, radius: 0.33, width: 0.24, x: 0.74 })
const WR = RAMPAGE_BUS_WHEELS.radius
const ARCH_R = 0.42
// 운전석(+X, 설계 단위 — 기사도 배율 안)과 로자리 자리(-X, 승강문 앞 — 월드 u, 배율 밖).
// 로자리 슬롯 원점 = PlayerVisual 모델 원점(발 = 로컬 y −0.32)이라 y = 실내 바닥(월드) + 0.32.
const RAMPAGE_BUS_DRIVER_SLOT = Object.freeze([0.42, RAMPAGE_BUS_FLOOR_Y, 1.1])
export const RAMPAGE_BUS_RIDER_SLOT = Object.freeze([-0.45 * RAMPAGE_BUS_MODEL_SCALE, RAMPAGE_BUS_FLOOR_Y * RAMPAGE_BUS_MODEL_SCALE + 0.32, 1.3 * RAMPAGE_BUS_MODEL_SCALE])
// 앞유리: 아래 끝(z, y) → 위 끝
const WS_BASE = Object.freeze([1.92, BELT])
const WS_TOP = Object.freeze([1.72, WIN_TOP])
const PILLAR_Z = Object.freeze([0.66, 0.0, -0.62, -1.24])

// ── 조각 도우미(전부 정점색, 병합 전) ─────────────────────────────────────────
function arch(zc, n = 8) {
  const pts = [[zc - ARCH_R, BOTTOM_Y]]
  for (let i = 0; i <= n; i += 1) { const a = Math.PI * (1 - i / n); pts.push([zc + ARCH_R * Math.cos(a), WR + ARCH_R * Math.sin(a)]) }
  pts.push([zc + ARCH_R, BOTTOM_Y])
  return pts
}
// 옆벽 옆모습(z, y): 바닥 → 뒤 아치 → 앞 아치 → 앞 → 허리선 → 뒤.
const SIDE_WALL = Object.freeze([[-1.9, BOTTOM_Y], ...arch(RAMPAGE_BUS_WHEELS.rear), ...arch(RAMPAGE_BUS_WHEELS.front), [1.9, BOTTOM_Y], [1.9, BELT], [-1.9, BELT]])
const SIDE_GLASS = Object.freeze([[-1.86, BELT], [WS_BASE[0], BELT], [WS_TOP[0], WIN_TOP], [-1.86, WIN_TOP]])
function fenderArc(zc) {
  const rIn = ARCH_R; const rOut = ARCH_R + 0.07; const n = 8; const pts = []
  for (let i = 0; i <= n; i += 1) { const a = Math.PI * (i / n); pts.push([zc + Math.cos(a) * rOut, WR + Math.sin(a) * rOut]) }
  for (let i = n; i >= 0; i -= 1) { const a = Math.PI * (i / n); pts.push([zc + Math.cos(a) * rIn, WR + Math.sin(a) * rIn]) }
  return pts
}
// (z, y) 다각형을 X 방향 두께로 압출: |x| = xOuter − thick … xOuter, side = ±1.
function sideSlab(points, side, xOuter, thick) {
  const shape = new THREE.Shape()
  shape.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i += 1) shape.lineTo(points[i][0], points[i][1])
  shape.closePath()
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, steps: 1, bevelEnabled: false })
  g.rotateY(-Math.PI / 2) // 모양 x → 버스 z, 압출 → 버스 −x(0 … −thick)
  g.translate(side > 0 ? xOuter : -(xOuter - thick), 0, 0)
  return g
}
// 앞유리 경사면 위 t0..t1 구간 상자(lift = 바깥 법선 방향 띄움).
function slopeFrame(t0, t1, lift) {
  const [z0, y0] = WS_BASE; const [z1, y1] = WS_TOP
  const tz = z1 - z0; const ty = y1 - y0; const len = Math.hypot(tz, ty)
  const nz = ty / len; const ny = -tz / len
  const pz = (t) => z0 + tz * t + nz * lift
  const py = (t) => y0 + ty * t + ny * lift
  return { len: len * (t1 - t0), y: (py(t0) + py(t1)) / 2, z: (pz(t0) + pz(t1)) / 2, rx: Math.atan2(tz, ty) }
}
const UP = new THREE.Vector3(0, 1, 0)
function rodGeometry(from, to, radius, seg = 6) {
  const a = new THREE.Vector3(...from); const b = new THREE.Vector3(...to)
  const dir = b.clone().sub(a); const len = dir.length()
  const g = new THREE.CylinderGeometry(radius, radius, len, seg)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()))
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
  return g
}
const FACE_Z = [Math.PI / 2, 0, 0] // 원기둥 축 Y → Z

function buildBody() {
  const parts = []
  const add = (g, color) => parts.push(withColor(g, color))
  const box = (size, pos, color, rot = [0, 0, 0]) => add(placed(new THREE.BoxGeometry(...size), pos, rot), color)
  const rbox = (size, pos, color, radius = 0.04, rot = [0, 0, 0]) => add(placed(new RoundedBoxGeometry(size[0], size[1], size[2], 2, radius), pos, rot), color)
  const cyl = (rTop, rBottom, h, pos, color, rot = [0, 0, 0], seg = 10) => add(placed(new THREE.CylinderGeometry(rTop, rBottom, h, seg), pos, rot), color)
  const rod = (a, b, r, color) => add(rodGeometry(a, b, r), color)
  const both = (fn) => { fn(1); fn(-1) }

  // 차체 아래(속이 빈 통): 옆벽 · 앞뒤판 · 바닥 · 차대 · 바퀴집
  both((s) => add(sideSlab(SIDE_WALL, s, WALL_OUT, WALL_T), K.green))
  rbox([1.92, BELT - BOTTOM_Y, 0.12], [0, (BELT + BOTTOM_Y) / 2, 1.9], K.green, 0.05)
  rbox([1.92, BELT - BOTTOM_Y, 0.12], [0, (BELT + BOTTOM_Y) / 2, -1.9], K.green, 0.05)
  box([1.76, 0.06, 3.76], [0, RAMPAGE_BUS_FLOOR_Y - 0.03, 0], K.floor)
  box([1.7, 0.18, 3.66], [0, 0.3, 0], K.chassis)
  for (const z of [RAMPAGE_BUS_WHEELS.front, RAMPAGE_BUS_WHEELS.rear]) both((s) => box([0.28, 0.36, 0.84], [s * 0.74, 0.6, z], K.housing))

  // 옆 꾸밈: 연두 허리띠 · 흰 창턱 · 검은 아래 띠 · 바퀴 아치 테
  both((s) => {
    box([0.02, 0.06, 3.8], [s * 0.97, 0.87, 0], K.lime)
    box([0.04, 0.05, 3.8], [s * 0.965, BELT - 0.005, 0], K.white)
    const fz = RAMPAGE_BUS_WHEELS.front; const rz = RAMPAGE_BUS_WHEELS.rear
    for (const [z0, z1] of [[-1.9, rz - ARCH_R], [rz + ARCH_R, fz - ARCH_R], [fz + ARCH_R, 1.9]]) box([0.02, 0.1, z1 - z0], [s * 0.97, 0.25, (z0 + z1) / 2], K.skirt)
    for (const z of [fz, rz]) add(sideSlab(fenderArc(z), s, WALL_OUT + 0.025, 0.03), K.skirt)
  })
  // 승강문(-X, 앞바퀴 뒤 ~ 앞유리 사이): 테두리 · 가운데 이음 · 아래 짙은 유리 두 칸 · 발판
  for (const z of [0.72, 1.17, 1.62]) box([0.02, 0.74, 0.04], [-0.972, 0.6, z], K.frame)
  for (const z of [0.95, 1.39]) box([0.015, 0.5, 0.36], [-0.97, 0.66, z], K.doorGlass)
  box([0.03, 0.05, 0.94], [-0.972, 0.24, 1.17], K.chrome)

  // 창: 기둥(흰) · 뒤 모서리 C 기둥 · 앞유리 A 기둥 · 유리 반사 줄
  both((s) => {
    for (const z of PILLAR_Z) box([0.06, WIN_TOP - BELT, 0.08], [s * 0.94, (BELT + WIN_TOP) / 2, z], K.white)
    box([0.1, WIN_TOP - BELT, 0.1], [s * 0.91, (BELT + WIN_TOP) / 2, -1.89], K.white)
    const f = slopeFrame(0, 1, 0)
    box([0.09, f.len, 0.09], [s * 0.915, f.y, f.z], K.white, [f.rx, 0, 0])
    for (const z of [1.2, 0.33, -0.31, -0.93, -1.56]) box([0.012, 0.32, 0.05], [s * 0.953, 1.5, z + 0.1], K.glint, [0.55, 0, 0])
  })
  for (const x of [-0.5, -0.36]) { const f = slopeFrame(0.45, 0.85, 0.02); box([0.06, f.len, 0.008], [x, f.y, f.z], K.glint, [f.rx, 0, 0]) }
  for (const x of [0.36, -0.36]) { const f = slopeFrame(0.02, 0.08, 0.02); box([0.5, f.len, 0.02], [x, f.y, f.z], K.frame, [f.rx, 0, 0]) } // 와이퍼

  // 지붕: 뒤 절반 판 + 앞 절반 유리 테(옆 레일·가운데 살·앞 머리) + 에어컨 + 초록 테
  rbox([1.96, 0.14, 1.78], [0, ROOF_Y, -1.07], K.white, 0.05)
  both((s) => {
    box([0.12, 0.14, 1.9], [s * 0.9, ROOF_Y, 0.76], K.white)
    box([0.02, 0.04, 3.86], [s * 0.985, 1.79, -0.06], K.green)
  })
  box([1.72, 0.06, 0.08], [0, ROOF_Y + 0.03, 0.72], K.white)
  rbox([1.96, 0.2, 0.16], [0, 1.87, 1.79], K.white, 0.05)
  rbox([0.9, 0.12, 0.62], [0, 1.98, -1.1], K.roofGray, 0.04)
  for (const dz of [-0.14, 0, 0.14]) box([0.62, 0.012, 0.05], [0, 2.045, -1.1 + dz], K.vent)

  // 앞: 연두 띠 · 그릴 · 크롬 살 · 전조등 크롬 테 · 범퍼 · 거울
  box([1.9, 0.06, 0.02], [0, 0.87, 1.965], K.lime)
  box([0.66, 0.14, 0.02], [0, 0.48, 1.965], K.grille)
  box([0.6, 0.03, 0.02], [0, 0.5, 1.975], K.chrome)
  both((s) => cyl(0.115, 0.115, 0.03, [s * 0.62, 0.62, 1.962], K.chrome, FACE_Z, 12))
  rbox([1.94, 0.14, 0.1], [0, 0.27, 1.94], K.bumper, 0.04)
  both((s) => {
    rod([s * 0.93, 1.7, 1.74], [s * 0.95, 1.46, 1.93], 0.018, K.frame)
    rbox([0.05, 0.24, 0.09], [s * 0.95, 1.33, 1.93], K.frame, 0.02)
  })
  // 뒤: 연두 띠 · 범퍼 · 배기구
  box([1.9, 0.06, 0.02], [0, 0.87, -1.965], K.lime)
  rbox([1.94, 0.14, 0.1], [0, 0.27, -1.94], K.bumper, 0.04)
  cyl(0.04, 0.04, 0.1, [0.55, 0.2, -1.95], K.frame, FACE_Z, 6)

  // 실내: 계기판 · 운전석 · 핸들 기둥 · 요금함 · 손잡이 기둥 · 천장 손잡이 봉 · 승객 좌석
  box([1.76, BELT - 0.02 - RAMPAGE_BUS_FLOOR_Y, 0.2], [0, (BELT - 0.02 + RAMPAGE_BUS_FLOOR_Y) / 2, 1.8], K.dash)
  const [dx, dy, dz] = RAMPAGE_BUS_DRIVER_SLOT
  box([0.44, 0.08, 0.4], [dx, dy + BUS_DRIVER_SEAT_HEIGHT - 0.04, dz - 0.02], K.driverSeat)
  box([0.46, 0.62, 0.08], [dx, dy + BUS_DRIVER_SEAT_HEIGHT + 0.3, dz - 0.27], K.driverSeat, [-0.1, 0, 0])
  cyl(0.03, 0.04, BUS_DRIVER_SEAT_HEIGHT - 0.08, [dx, dy + (BUS_DRIVER_SEAT_HEIGHT - 0.08) / 2, dz - 0.02], K.frame, [0, 0, 0], 6)
  const wc = busDriverWheelCenter(BUS_DRIVER_SEAT_HEIGHT)
  const wheelWorld = [dx + wc[0], dy + wc[1], dz + wc[2]]
  const cd = BUS_DRIVER_WHEEL.columnDir
  rod(wheelWorld.map((v, i) => v + cd[i] * 0.04), wheelWorld.map((v, i) => v + cd[i] * 0.34), 0.03, K.frame)
  cyl(0.02, 0.02, 0.4, [0.15, RAMPAGE_BUS_FLOOR_Y + 0.2, 1.63], K.chrome, [0, 0, 0], 6)
  rbox([0.16, 0.22, 0.13], [0.15, RAMPAGE_BUS_FLOOR_Y + 0.5, 1.63], K.fareBox, 0.03)
  cyl(0.022, 0.022, 1.78 - RAMPAGE_BUS_FLOOR_Y, [-0.12, (1.78 + RAMPAGE_BUS_FLOOR_Y) / 2, 0.98], K.pole, [0, 0, 0], 8)
  both((s) => rod([s * 0.6, 1.7, -1.8], [s * 0.6, 1.7, 0.6], 0.018, K.pole))
  const seat = (x, z) => {
    box([0.66, 0.08, 0.36], [x, RAMPAGE_BUS_FLOOR_Y + 0.3, z], K.seat)
    box([0.66, 0.42, 0.07], [x, RAMPAGE_BUS_FLOOR_Y + 0.55, z - 0.18], K.seat, [-0.08, 0, 0])
    box([0.1, 0.26, 0.3], [x, RAMPAGE_BUS_FLOOR_Y + 0.13, z], K.frame)
  }
  for (const z of [0.25, -0.4, -1.05, -1.65]) seat(0.5, z)
  for (const z of [-0.4, -1.05, -1.65]) seat(-0.5, z)
  return mergeAndDispose(parts)
}

// 유리(투명 한 메시): 앞유리 · 옆 창 띠(앞 끝 비스듬) · 뒤 창 · 앞 절반 천장 유리
function buildGlass() {
  const f = slopeFrame(0, 1, 0)
  const pieces = [
    placed(new THREE.BoxGeometry(1.8, f.len, 0.02), [0, f.y, f.z], [f.rx, 0, 0]),
    sideSlab(SIDE_GLASS, 1, 0.945, 0.015),
    sideSlab(SIDE_GLASS, -1, 0.945, 0.015),
    placed(new THREE.BoxGeometry(1.7, 0.66, 0.015), [0, 1.38, -1.935], [0, 0, 0]),
    placed(new THREE.BoxGeometry(1.68, 0.015, 1.9), [0, ROOF_Y + 0.02, 0.76], [0, 0, 0]),
  ]
  return mergeAndDispose(pieces.map((g) => positionsOnly(g)))
}

// 램프(무광 정점색 한 메시, 늘 켜짐)
const LAMPS = [
  ...[1, -1].map((s) => ['cyl', [0.095, 0.095, 0.03, 12], [s * 0.62, 0.62, 1.972], FACE_Z, K.headlight]),
  ...[1, -1].map((s) => ['box', [0.14, 0.06, 0.02], [s * 0.62, 0.44, 1.966], [0, 0, 0], K.amber]),
  ...[1, -1].map((s) => ['box', [0.14, 0.24, 0.02], [s * 0.72, 0.66, -1.968], [0, 0, 0], K.tailRed]),
  ...[1, -1].map((s) => ['box', [0.14, 0.08, 0.02], [s * 0.72, 0.48, -1.968], [0, 0, 0], K.amber]),
  ...[1, -1].map((s) => ['box', [0.02, 0.05, 0.12], [s * 0.975, 0.95 - 0.07, 1.62], [0, 0, 0], K.amber]),
  ['box', [0.3, 0.012, 0.1], [RAMPAGE_BUS_DRIVER_SLOT[0], BELT - 0.015, 1.76], [0, 0, 0], K.gauge],
]
function buildLamps() {
  return mergeAndDispose(LAMPS.map(([shape, size, pos, rot, color]) => {
    const g = shape === 'cyl' ? new THREE.CylinderGeometry(...size) : new THREE.BoxGeometry(...size)
    return withColor(positionsOnly(placed(g, pos, rot)), color)
  }))
}

// 글자 판(아틀라스 512×256): 앞뒤 행선판(검은 바탕 주황 글자) · 옆 노선판(흰 판 초록 글자)
const ATLAS_W = 512
const ATLAS_H = 256
const LED_REGION = Object.freeze([0, 0, 512, 80])
const SIDE_REGION = Object.freeze([0, 96, 512, 224])
const DECALS = Object.freeze([
  [LED_REGION, [1.3, 0.13], [0, 1.87, 1.873], [0, 0, 0]],
  [LED_REGION, [1.1, 0.11], [0, ROOF_Y, -1.963], [0, Math.PI, 0]],
  [SIDE_REGION, [1.0, 0.25], [0.978, 0.56, -0.2], [0, Math.PI / 2, 0]],
  [SIDE_REGION, [1.0, 0.25], [-0.978, 0.56, -0.2], [0, -Math.PI / 2, 0]],
])
function buildDecals() {
  return mergeAndDispose(DECALS.map(([[x0, y0, x1, y1], [w, h], pos, rot]) => {
    const g = placed(new THREE.PlaneGeometry(w, h), pos, rot)
    const uv = g.attributes.uv
    const u0 = x0 / ATLAS_W; const u1 = x1 / ATLAS_W; const vTop = 1 - y0 / ATLAS_H; const vBottom = 1 - y1 / ATLAS_H
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), vBottom + uv.getY(i) * (vTop - vBottom))
    return g
  }))
}
const SIGN_FONT = '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK KR", sans-serif'
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath()
}
function fitText(g, text, cx, cy, maxW) {
  const w = g.measureText(text).width || maxW
  g.save(); g.translate(cx, cy); g.scale(Math.min(1, maxW / w), 1); g.fillText(text, 0, 0); g.restore()
}
function drawAtlas(g) {
  g.clearRect(0, 0, ATLAS_W, ATLAS_H)
  const [, ly0, , ly1] = LED_REGION
  g.fillStyle = '#121316'; roundRect(g, 0, ly0, ATLAS_W, ly1 - ly0, 12); g.fill()
  g.fillStyle = '#ffb21e'; g.font = `900 58px ${SIGN_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'
  fitText(g, RAMPAGE_BUS_ROUTE_TEXT, ATLAS_W / 2, (ly0 + ly1) / 2 + 2, 470)
  const [, sy0, , sy1] = SIDE_REGION
  g.fillStyle = '#ffffff'; roundRect(g, 4, sy0 + 4, ATLAS_W - 8, sy1 - sy0 - 8, 22); g.fill()
  g.strokeStyle = '#2b7f39'; g.lineWidth = 8; g.stroke()
  g.fillStyle = '#2b7f39'; g.beginPath(); g.arc(70, (sy0 + sy1) / 2, 48, 0, Math.PI * 2); g.fill()
  g.fillStyle = '#ffffff'; g.font = `900 56px ${SIGN_FONT}`
  fitText(g, '08', 70, (sy0 + sy1) / 2 + 2, 80)
  g.fillStyle = '#2b7f39'; g.font = `900 70px ${SIGN_FONT}`
  fitText(g, 'JY 마을버스', 310, (sy0 + sy1) / 2 + 3, 360)
}
function createDecalTexture() {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = ATLAS_W; c.height = ATLAS_H
  const g = c.getContext?.('2d')
  if (g && typeof g.fillText === 'function') drawAtlas(g)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// 차축 하나(좌우 바퀴 두 짝, 축 = X, 원점 = 차축 중심): 타이어 + 흰 휠캡 + 초록 세 갈래 살 + 너트
function buildAxle() {
  const { radius, width, x } = RAMPAGE_BUS_WHEELS
  const pieces = []
  for (const side of [1, -1]) {
    const tire = new THREE.TorusGeometry(radius - width / 2, width / 2, 6, 14)
    tire.rotateY(Math.PI / 2); tire.translate(side * x, 0, 0)
    pieces.push(withColor(tire, K.tire))
    const capX = side * (x + width / 2 - 0.02)
    pieces.push(withColor(placed(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 12), [capX, 0, 0], [0, 0, Math.PI / 2]), K.hub))
    for (let i = 0; i < 3; i += 1) {
      const spoke = new THREE.BoxGeometry(0.03, 0.14, 0.06)
      spoke.translate(0, 0.08, 0); spoke.rotateX((i / 3) * Math.PI * 2); spoke.translate(capX + side * 0.02, 0, 0)
      pieces.push(withColor(spoke, K.hubSpoke))
    }
    pieces.push(withColor(placed(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 6), [capX + side * 0.03, 0, 0], [0, 0, Math.PI / 2]), K.frame))
  }
  return mergeAndDispose(pieces)
}

// 전조등 바닥 빛(가산, 정점색이 멀수록 0으로 → 저절로 흐려진다). 외곽선 없음.
const BEAM = Object.freeze({ nearZ: 2.0, farZ: 4.3, nearW: 0.45, farW: 1.5, x: 0.58, y: 0.02, color: Object.freeze([0.045, 0.04, 0.026]) }) // 낮 장면이라 은은하게(선형 가산)
function buildBeams() {
  const pos = []; const col = []
  const { nearZ, farZ, nearW, farW, x, y, color } = BEAM
  for (const s of [1, -1]) {
    const cx = s * x
    const nl = [cx - nearW / 2, y, nearZ]; const nr = [cx + nearW / 2, y, nearZ]
    const fl = [cx - farW / 2 + s * 0.2, y, farZ]; const fr = [cx + farW / 2 + s * 0.2, y, farZ]
    for (const v of [nl, fr, nr, nl, fl, fr]) pos.push(...v)
    for (const v of [nl, fr, nr, nl, fl, fr]) col.push(...(v[2] === nearZ ? color : [0, 0, 0]))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  return g
}

let _geometries = null
export function getRampageBusGeometries() {
  if (_geometries) return _geometries
  _geometries = Object.freeze({ body: buildBody(), glass: buildGlass(), lamps: buildLamps(), decals: buildDecals(), axle: buildAxle(), beams: buildBeams() })
  return _geometries
}
let _materials = null
export function getRampageBusMaterials() {
  if (_materials) return _materials
  _materials = Object.freeze({
    body: getSchoolyardPropMaterial(), // 노점·노점 주인과 같은 정점색 툰(스텐실 기록)
    glass: new THREE.MeshBasicMaterial({ color: K.glass, transparent: true, opacity: 0.24, depthWrite: false }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, toneMapped: false }),
    decal: new THREE.MeshBasicMaterial({ color: 0xffffff, map: createDecalTexture(), alphaTest: 0.5, toneMapped: false }),
    beam: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), // 앞면(위)만 — 양면 투명은 2패스
  })
  return _materials
}

// ── 움직임(순수 함수, 할당 없음) ─────────────────────────────────────────────
export const RAMPAGE_BUS_IMPACT = Object.freeze({ durationSec: 0.36, hop: 0.13, pitch: 0.07, shake: 0.035, shakeHz: 55 })
export const RAMPAGE_BUS_SWAY = Object.freeze({ bounce: 0.018, roll: 0.06, steerFollow: 8 })
const _motion = { y: 0, pitch: 0, roll: 0 }
/** t = 누적 초, speed u/s, steer(부드럽게 한 값), impactAgeSec = 친 뒤 경과 초(없으면 음수/Infinity). */
export function rampageBusMotion(t, speed, steer, impactAgeSec, out = _motion) {
  const moving = Math.min(1, Math.abs(speed) / 3)
  out.y = RAMPAGE_BUS_SWAY.bounce * moving * (0.5 + 0.5 * Math.sin(t * 13))
  out.pitch = 0.006 * moving * Math.sin(t * 7 + 1)
  out.roll = steer * RAMPAGE_BUS_SWAY.roll * (0.35 + 0.65 * moving)
  const { durationSec, hop, pitch, shake, shakeHz } = RAMPAGE_BUS_IMPACT
  if (impactAgeSec >= 0 && impactAgeSec < durationSec) {
    const p = impactAgeSec / durationSec
    const arc = Math.sin(Math.PI * p)
    out.y += hop * arc
    out.pitch -= pitch * arc // 코가 들린다
    out.roll += shake * Math.sin(impactAgeSec * shakeHz) * (1 - p)
  }
  return out
}
// speed = 월드 u/s. 바퀴 월드 반지름 = WR × 배율.
export function rampageBusWheelSpin(speed, dt) { return (speed / (WR * RAMPAGE_BUS_MODEL_SCALE)) * dt }

const readValue = (v) => (v != null && typeof v === 'object' ? v.current : v)
const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _p = new THREE.Vector3()
const _one = new THREE.Vector3(1, 1, 1)
const AXLE_Z = [RAMPAGE_BUS_WHEELS.front, RAMPAGE_BUS_WHEELS.rear]
function writeAxles(mesh, spin) {
  _q.setFromEuler(_e.set(spin, 0, 0))
  for (let i = 0; i < 2; i += 1) { _m.compose(_p.set(0, WR, AXLE_Z[i]), _q, _one); mesh.setMatrixAt(i, _m) }
  mesh.instanceMatrix.needsUpdate = true
}

// showDriver=false: 운전석을 비운다(기사가 밖에 서서 손짓하는 주차 장면 — Stage8ExitBus.jsx).
// active(숫자·불 또는 ref, 기본 true): false면 기사·전조등 빛을 감춘다(버스 판에서 노란 학원 버스로 갈아타 세워 둔 마을버스 — 2026-12-12).
//   기사는 마운트된 채 보이기만 바뀐다(갈아탈 때 새로 짓지 않는다).
export default function RampageBus({ speed = 0, steer = 0, impactAt = null, rider = null, headlightBeams = true, showDriver = true, active = true }) {
  const geo = getRampageBusGeometries()
  const mats = getRampageBusMaterials()
  const rigRef = useRef(null)
  const axleRef = useRef(null)
  const driverRef = useRef(null)
  const beamRef = useRef(null)
  const st = useRef({ t: 0, spin: 0 })
  const steerSmoothRef = useRef(0) // 기사 핸들도 이 부드러운 값을 본다
  const props = useRef({ speed, steer, impactAt, active })
  props.current.speed = speed; props.current.steer = steer; props.current.impactAt = impactAt; props.current.active = active
  useEffect(() => { if (axleRef.current) writeAxles(axleRef.current, st.current.spin) }, [])
  useFrame((_, delta) => {
    const on = readValue(props.current.active) !== false
    if (driverRef.current) driverRef.current.visible = on
    if (beamRef.current) beamRef.current.visible = on
    const dt = Math.min(delta, 0.1)
    const s = st.current
    const spd = Number(readValue(props.current.speed)) || 0
    const target = Math.max(-1, Math.min(1, Number(readValue(props.current.steer)) || 0))
    s.t += dt
    s.spin = (s.spin + rampageBusWheelSpin(spd, dt)) % (Math.PI * 2)
    steerSmoothRef.current += (target - steerSmoothRef.current) * Math.min(1, RAMPAGE_BUS_SWAY.steerFollow * dt)
    const hitAt = Number(readValue(props.current.impactAt))
    const age = Number.isFinite(hitAt) ? (performance.now() - hitAt) / 1000 : -1
    const m = rampageBusMotion(s.t, spd, steerSmoothRef.current, age)
    const rig = rigRef.current
    if (rig) { rig.position.y = m.y; rig.rotation.set(m.pitch, 0, m.roll) }
    if (axleRef.current) writeAxles(axleRef.current, s.spin)
  })
  return (
    <group name="rampage-bus">
      <group ref={rigRef} name="rampage-bus-rig">
        <group name="rampage-bus-shell" scale={RAMPAGE_BUS_MODEL_SCALE}>
          <mesh name="rampage-bus-body" geometry={geo.body} material={mats.body} dispose={null} />
          <mesh name="rampage-bus-lamps" geometry={geo.lamps} material={mats.lamp} dispose={null} />
          <mesh name="rampage-bus-decals" geometry={geo.decals} material={mats.decal} dispose={null} />
          {showDriver && <group ref={driverRef} name="rampage-bus-driver-seat"><BusDriverModel pose="drive" steer={steerSmoothRef} position={RAMPAGE_BUS_DRIVER_SLOT} /></group>}
          <mesh name="rampage-bus-glass" geometry={geo.glass} material={mats.glass} renderOrder={3} dispose={null} />
        </group>
        {rider && (
          <group name="rampage-bus-rider" position={RAMPAGE_BUS_RIDER_SLOT}>
            <Suspense fallback={null}>{rider}</Suspense>
          </group>
        )}
      </group>
      <group name="rampage-bus-ground" scale={RAMPAGE_BUS_MODEL_SCALE}>
        <instancedMesh ref={axleRef} name="rampage-bus-wheels" args={[geo.axle, mats.body, 2]} frustumCulled={false} dispose={null} />
        {headlightBeams && <mesh ref={beamRef} name="rampage-bus-headlight-beams" geometry={geo.beams} material={mats.beam} renderOrder={2} dispose={null} />}
      </group>
    </group>
  )
}
