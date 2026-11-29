// Stage 7 노란 학원 버스(H07) — 2차 모델(threemini). 25인승 노란 학원 미니버스를 귀여운 카툰 비율로 줄였다.
// 둥근 지붕, 짧은 코 + 비스듬한 앞유리, 옆 창 줄(짙은 유리 + 노란 기둥), 검은 아래 띠, 바퀴 아치 테,
// 앞 그릴·범퍼·헤드램프·방향등, 뒤 창·꼬리등·「어린이 보호차량」 판(글자 없는 빈 판), 토끼 귀 사이드미러,
// 운전석 쪽(왼쪽 +X) 접힌 정지 표시판(팔각), 오른쪽(-X) 승강문 테두리, 지붕 에어컨·비상 해치·앞뒤 적색/황색 표시등.
// 상표 안전: 실존 브랜드 로고·차명·워드마크·번호판 없음. 글자는 하나도 그리지 않는다.
// 관례(NikuoBike·SlteraCar와 동일): 로컬 +Z 앞 / +Y 위 / 오른쪽 = -X(한국 승강문 쪽), 바닥 y 0.
//   모든 것(외곽선 헐 포함)이 게임 판정 상자 길이 busLengthUnits(4u) × 폭 busWidthUnits(2u) 안에 들어간다 — VillageBusModel.test.js.
// 저예산: 옆모습 다각형을 차폭으로 압출한 차체 + 같은 방식의 덧칠 판, 작은 파츠는 정점색으로 한 메시에 병합.
//   재질 3개(툰 정점색 · 무광 램프 정점색 · 외곽선)는 모듈 수준에서 한 번 만들어 공유하고 해제하지 않는다(지오메트리도 같음).
//   드로콜 5개: 차체 · 차체 외곽선 · 램프 · 앞 차축 바퀴 · 뒤 차축 바퀴. 외곽선은 차체(몸통·범퍼·거울·에어컨)에만, 램프·바퀴엔 없다.
// 바퀴: 같은 차축의 좌우 바퀴는 회전축(X)이 같으므로 차축마다 한 그룹으로 돌린다. speed(u/s)를 주면 게임이 진행 중일 때만 돈다.
import { useRef } from 'react'
import * as THREE from 'three'
import { getToonGradient, outlineMat } from '../lib/toon.js'
import { usePlayingFrame } from '../lib/usePlayingFrame.js'
import { buildHull, darkPartGeometry, mergeAndDispose, placed, positionsOnly, weld, withColor } from './SlteraCar.jsx'

export const VILLAGE_BUS_MODEL_LENGTH = 4
export const VILLAGE_BUS_MODEL_WIDTH = 2

export const VILLAGE_BUS_COLORS = Object.freeze({
  yellow: 0xf6c21b,
  skirt: 0x25272d,
  glass: 0x24344b,
  frame: 0x1c1d22,
  bumper: 0x2d2f35,
  grille: 0x18191d,
  chrome: 0xc9ced6,
  roofUnit: 0xe2e5ea,
  hatch: 0xb9bfc7,
  stopRed: 0xd8262e,
  signWhite: 0xf5f5f0,
  plateRed: 0xd23a2e,
  tire: 0x17171a,
  hub: 0xd3d8df,
  hubHole: 0x2a2c31,
  wheelWell: 0x0e0f12,
  // 램프(무광 발광색)
  headlight: 0xfff3cc,
  amber: 0xffa51f,
  tailRed: 0xff2d2d,
  markerRed: 0xff3b30,
  markerAmber: 0xffbb1a,
})

// 차체 반폭: 창 높이까지는 곧고, 지붕 쪽으로 둥글게 안으로 눕는다.
export const VILLAGE_BUS_HALF_WIDTH = 0.9
const smooth01 = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c) }
export function villageBusHalfWidth(y) {
  return VILLAGE_BUS_HALF_WIDTH * (1 - 0.13 * smooth01((y - 1.6) / 0.28))
}

// 바퀴: 차축 z, 반지름, 타이어 폭, 바퀴 중심 |x|.
export const VILLAGE_BUS_WHEELS = Object.freeze({
  front: Object.freeze({ z: 1.2 }),
  rear: Object.freeze({ z: -1.22 }),
  radius: 0.33,
  width: 0.24,
  x: 0.74,
})
const WR = VILLAGE_BUS_WHEELS.radius
const ARCH_R = 0.46
const BOTTOM_Y = 0.22

function arch(zc, n = 8) {
  const pts = [[zc - ARCH_R, BOTTOM_Y]]
  for (let i = 0; i <= n; i += 1) { const a = Math.PI * (1 - i / n); pts.push([zc + ARCH_R * Math.cos(a), WR + ARCH_R * Math.sin(a)]) }
  pts.push([zc + ARCH_R, BOTTOM_Y])
  return pts
}

// 옆모습(z, y): 뒤 아래 → 뒤 아치 → 앞 아치 → 짧은 코 → 비스듬한 앞유리 → 둥근 지붕 → 곧은 뒷면.
const WS_BASE = Object.freeze([1.7, 1.1]) // 앞유리 아래 끝(z, y)
const WS_TOP = Object.freeze([1.44, 1.7]) // 앞유리 위 끝
export const VILLAGE_BUS_PROFILE = Object.freeze([
  [-1.84, BOTTOM_Y],
  ...arch(VILLAGE_BUS_WHEELS.rear.z),
  ...arch(VILLAGE_BUS_WHEELS.front.z),
  [1.86, BOTTOM_Y], [1.9, 0.3], [1.91, 0.92], [1.86, 1.0], [1.76, 1.06], [...WS_BASE],
  [...WS_TOP], [1.36, 1.79], [1.24, 1.85], [0.4, 1.885], [-0.9, 1.88], [-1.6, 1.86], [-1.74, 1.83], [-1.84, 1.76],
  [-1.88, 1.64], [-1.88, 0.3],
].map((p) => Object.freeze(p)))
const BODY_BEVEL = 0.06

// 덧칠 판(같은 단면 압출을 살짝 부풀려 차체 위에 얹는다): [key, colorKey, 다각형(z, y), 들뜸, 반폭 여유]
const pillar = (key, z) => [key, 'yellow', [[z - 0.045, 1.07], [z + 0.045, 1.07], [z + 0.045, 1.63], [z - 0.045, 1.63]], 0.018, 0]
const wsZ = (y) => WS_BASE[0] + (WS_TOP[0] - WS_BASE[0]) * ((y - WS_BASE[1]) / (WS_TOP[1] - WS_BASE[1]))
export const VILLAGE_BUS_PILLAR_Z = Object.freeze([0.62, 0.02, -0.56, -1.14])
export const VILLAGE_BUS_LIVERY = Object.freeze([
  // 옆 창 줄(양쪽): 앞 끝은 앞유리와 나란한 A 기둥 뒤에서 멈춘다.
  ['sideGlass', 'glass', [[-1.74, 1.1], [wsZ(1.1) - 0.13, 1.1], [wsZ(1.6) - 0.13, 1.6], [-1.74, 1.6]], 0.008, 0],
  ...VILLAGE_BUS_PILLAR_Z.map((z, i) => pillar(`pillar${i}`, z)),
  // 검은 아래 띠: 아치 사이 세 토막(뒤 · 가운데 · 앞), 앞뒤 면까지 감싼다.
  ['skirtRear', 'skirt', [[-1.88, 0.2], [VILLAGE_BUS_WHEELS.rear.z - ARCH_R, 0.2], [VILLAGE_BUS_WHEELS.rear.z - ARCH_R, 0.6], [-1.88, 0.6]], 0.008, 0],
  ['skirtMid', 'skirt', [[VILLAGE_BUS_WHEELS.rear.z + ARCH_R, 0.2], [VILLAGE_BUS_WHEELS.front.z - ARCH_R, 0.2], [VILLAGE_BUS_WHEELS.front.z - ARCH_R, 0.6], [VILLAGE_BUS_WHEELS.rear.z + ARCH_R, 0.6]], 0.008, 0],
  ['skirtFront', 'skirt', [[VILLAGE_BUS_WHEELS.front.z + ARCH_R, 0.2], [1.9, 0.2], [1.9, 0.6], [VILLAGE_BUS_WHEELS.front.z + ARCH_R, 0.6]], 0.008, 0],
])
const LIVERY_BEVEL = 0.012

// 바퀴 아치 테(검은 반원 띠, 차체 옆면보다 살짝 튀어나온다).
export const VILLAGE_BUS_FENDER = Object.freeze({ radiusIn: ARCH_R, radiusOut: ARCH_R + 0.08, flare: 0.016 })

// 경사면 위 판: 앞유리 아래→위 선분의 t0..t1 구간에 lift만큼 띄운 상자 파츠.
function slopePart(key, t0, t1, lift, widthX, thick, colorKey, x = 0) {
  const [z0, y0] = WS_BASE; const [z1, y1] = WS_TOP
  const tz = z1 - z0; const ty = y1 - y0; const len = Math.hypot(tz, ty)
  const nz = ty / len; const ny = -tz / len // 앞·위로 향한 바깥 법선(z, y)
  const pz = (t) => z0 + tz * t + nz * lift
  const py = (t) => y0 + ty * t + ny * lift
  const c = [x, (py(t0) + py(t1)) / 2, (pz(t0) + pz(t1)) / 2]
  return Object.freeze([key, 'box', [widthX, len * (t1 - t0), thick], c, [Math.atan2(tz, ty), 0, 0], colorKey, false])
}
// 두 점을 잇는 원기둥 파츠(형상 +Y가 from→to 축).
const UP = new THREE.Vector3(0, 1, 0)
function rod(key, from, to, radius, colorKey, outlined = false) {
  const a = new THREE.Vector3(...from); const b = new THREE.Vector3(...to)
  const dir = b.clone().sub(a); const len = dir.length()
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()))
  const c = a.add(b).multiplyScalar(0.5)
  return Object.freeze([key, 'cyl', [radius, radius, len, 6], [c.x, c.y, c.z], [e.x, e.y, e.z], colorKey, outlined])
}
const mirrorPart = ([key, shape, size, [x, y, z], [rx, ry, rz], colorKey, outlined]) => [
  Object.freeze([`${key}L`, shape, size, [x, y, z], [rx, ry, rz], colorKey, outlined]),
  Object.freeze([`${key}R`, shape, size, [-x, y, z], [rx, -ry, -rz], colorKey, outlined]),
]

const HW = VILLAGE_BUS_HALF_WIDTH
const OCT = [Math.PI / 8, 0, Math.PI / 2] // 원기둥 축 Y → X(옆면에 붙는 원판), 팔각 윗변이 수평
// 차체 파츠(정점색 메시에 병합): [key, shape, size, position, rotation, colorKey, outlined]
export const VILLAGE_BUS_PARTS = Object.freeze([
  // 앞유리 + 와이퍼 두 개
  slopePart('windshield', 0.04, 0.95, 0.012, 1.56, 0.03, 'glass'),
  slopePart('wiperL', 0.06, 0.12, 0.03, 0.55, 0.02, 'frame', 0.33),
  slopePart('wiperR', 0.06, 0.12, 0.03, 0.55, 0.02, 'frame', -0.33),
  // 앞: 그릴 + 크롬 가로살 두 줄, 통 범퍼
  ['grille', 'box', [0.72, 0.28, 0.03], [0, 0.68, 1.915], [0, 0, 0], 'grille', false],
  ['grilleBarTop', 'box', [0.68, 0.035, 0.02], [0, 0.74, 1.935], [0, 0, 0], 'chrome', false],
  ['grilleBarLow', 'box', [0.68, 0.035, 0.02], [0, 0.62, 1.935], [0, 0, 0], 'chrome', false],
  ['bumperFront', 'rbox', [1.84, 0.18, 0.12], [0, 0.32, 1.9], [0, 0, 0], 'bumper', true],
  // 뒤: 뒤 창, 「어린이 보호차량」 빈 판(빨간 테 + 흰 바탕, 글자 없음), 통 범퍼
  ['rearGlass', 'box', [1.3, 0.42, 0.02], [0, 1.36, -1.888], [0, 0, 0], 'glass', false],
  ['rearPlateFrame', 'box', [0.86, 0.25, 0.02], [0, 0.86, -1.889], [0, 0, 0], 'plateRed', false],
  ['rearPlate', 'box', [0.78, 0.17, 0.02], [0, 0.86, -1.896], [0, 0, 0], 'signWhite', false],
  ['bumperRear', 'rbox', [1.84, 0.18, 0.12], [0, 0.32, -1.88], [0, 0, 0], 'bumper', true],
  // 토끼 귀 사이드미러: A 기둥 위에서 앞·바깥으로 뻗은 다리 + 늘어진 검은 거울
  ...mirrorPart(rod('mirrorStalk', [0.82, 1.56, 1.4], [0.925, 1.44, 1.86], 0.018, 'frame')),
  ...mirrorPart(['mirror', 'rbox', [0.06, 0.3, 0.13], [0.93, 1.27, 1.885], [0, 0, 0], 'frame', true]),
  // 지붕: 에어컨 덮개 + 비상 해치
  ['roofAc', 'rbox', [0.95, 0.13, 0.6], [0, 1.935, 0.15], [0, 0, 0], 'roofUnit', true],
  ['roofHatch', 'box', [0.46, 0.04, 0.4], [0, 1.89, -0.95], [0, 0, 0], 'hatch', false],
  // 운전석 쪽(왼쪽 +X) 접힌 정지 표시판: 흰 팔각 + 빨간 팔각 + 경첩
  ['stopSignRim', 'cyl', [0.17, 0.17, 0.02, 8], [HW + 0.01, 0.86, 0.45], OCT, 'signWhite', false],
  ['stopSign', 'cyl', [0.14, 0.14, 0.02, 8], [HW + 0.022, 0.86, 0.45], OCT, 'stopRed', false],
  ['stopHinge', 'box', [0.03, 0.12, 0.06], [HW + 0.012, 0.86, 0.64], [0, 0, 0], 'frame', false],
  // 오른쪽(-X) 승강문(앞바퀴 뒤, 창 기둥 0.02 ~ 0.62 사이): 테두리 + 가운데 접이문 선 + 아래 유리
  ['doorFrameFront', 'box', [0.02, 1.38, 0.04], [-HW - 0.025, 0.93, 0.62], [0, 0, 0], 'frame', false],
  ['doorFrameRear', 'box', [0.02, 1.38, 0.04], [-HW - 0.025, 0.93, 0.02], [0, 0, 0], 'frame', false],
  ['doorFrameMid', 'box', [0.02, 1.38, 0.03], [-HW - 0.025, 0.93, 0.32], [0, 0, 0], 'frame', false],
  ['doorFrameTop', 'box', [0.02, 0.04, 0.64], [-HW - 0.025, 1.62, 0.32], [0, 0, 0], 'frame', false],
  ['doorGlassLow', 'box', [0.02, 0.37, 0.56], [-HW - 0.012, 0.885, 0.32], [0, 0, 0], 'glass', false],
])

// 램프(무광 정점색 한 메시): [key, shape, size, position, rotation, colorKey]
export const VILLAGE_BUS_LAMPS = Object.freeze([
  ...mirrorPart(['headlight', 'cyl', [0.125, 0.125, 0.04, 12], [0.62, 0.68, 1.925], [Math.PI / 2, 0, 0], 'headlight']),
  ...mirrorPart(['turnFront', 'box', [0.16, 0.08, 0.03], [0.62, 0.47, 1.92], [0, 0, 0], 'amber']),
  ...mirrorPart(['tailLight', 'box', [0.13, 0.32, 0.03], [0.74, 0.8, -1.89], [0, 0, 0], 'tailRed']),
  ...mirrorPart(['turnRear', 'box', [0.13, 0.09, 0.03], [0.74, 0.56, -1.89], [0, 0, 0], 'amber']),
  // 지붕 앞뒤 표시등: 바깥 적색 · 안쪽 황색(어린이 통학버스 표시등)
  ...mirrorPart(['markerFrontRed', 'box', [0.14, 0.08, 0.1], [0.6, 1.885, 1.16], [0, 0, 0], 'markerRed']),
  ...mirrorPart(['markerFrontAmber', 'box', [0.14, 0.08, 0.1], [0.36, 1.9, 1.16], [0, 0, 0], 'markerAmber']),
  ...mirrorPart(['markerRearRed', 'box', [0.14, 0.08, 0.1], [0.6, 1.88, -1.6], [0, 0, 0], 'markerRed']),
  ...mirrorPart(['markerRearAmber', 'box', [0.14, 0.08, 0.1], [0.36, 1.89, -1.6], [0, 0, 0], 'markerAmber']),
])

export const VILLAGE_BUS_OUTLINE_THICKNESS = 0.024

// ── 지오메트리(모듈 수준 1회) ────────────────────────────────────────────────
// 옆모습 다각형을 X(차폭)로 압출하고 반폭 함수로 폭을 맞춘 용접 지오메트리. bevelOffset = -bevel이라 옆모습 윤곽이 그대로 남는다.
const BASE_WIDTH = 0.5
function profileSolid(points, halfWidth, bevel) {
  const shape = new THREE.Shape()
  shape.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i += 1) shape.lineTo(points[i][0], points[i][1])
  shape.closePath()
  const depth = BASE_WIDTH - bevel * 2
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, steps: 1, curveSegments: 4, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2,
  })
  g.rotateY(-Math.PI / 2)
  g.translate(depth / 2, 0, 0)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i += 1) p.setX(i, p.getX(i) * (halfWidth(p.getY(i)) / (BASE_WIDTH / 2)))
  const welded = weld(g)
  g.dispose()
  return welded
}
function inflate(geometry, d) {
  const p = geometry.attributes.position
  const n = geometry.attributes.normal
  for (let i = 0; i < p.count; i += 1) p.setXYZ(i, p.getX(i) + n.getX(i) * d, p.getY(i) + n.getY(i) * d, p.getZ(i) + n.getZ(i) * d)
  return geometry
}
function fenderArc(zc) {
  const { radiusIn, radiusOut } = VILLAGE_BUS_FENDER
  const pts = []
  const n = 8
  for (let i = 0; i <= n; i += 1) { const a = Math.PI * (i / n); pts.push([zc + Math.cos(a) * radiusOut, WR + Math.sin(a) * radiusOut]) }
  for (let i = n; i >= 0; i -= 1) { const a = Math.PI * (i / n); pts.push([zc + Math.cos(a) * radiusIn, WR + Math.sin(a) * radiusIn]) }
  return pts
}

// 한 차축(좌우 바퀴 두 짝, 축 = X, 원점 = 차축 중심): 둥근 타이어 + 은색 휠캡 + 검은 구멍 5개 + 허브 너트.
function buildAxle() {
  const { radius, width, x } = VILLAGE_BUS_WHEELS
  const pieces = []
  for (const side of [1, -1]) {
    const tire = new THREE.TorusGeometry(radius - width / 2, width / 2, 6, 16)
    tire.rotateY(Math.PI / 2)
    tire.translate(side * x, 0, 0)
    pieces.push(withColor(tire, VILLAGE_BUS_COLORS.tire))
    const capX = side * (x + width / 2 - 0.02) // 휠캡 바깥면이 타이어 옆면보다 살짝 밖
    pieces.push(withColor(placed(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 14), [capX, 0, 0], [0, 0, Math.PI / 2]), VILLAGE_BUS_COLORS.hub))
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2
      const hole = new THREE.BoxGeometry(0.03, 0.065, 0.065)
      hole.translate(capX + side * 0.018, Math.cos(a) * 0.12, Math.sin(a) * 0.12)
      pieces.push(withColor(hole, VILLAGE_BUS_COLORS.hubHole))
    }
    pieces.push(withColor(placed(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 6), [capX + side * 0.03, 0, 0], [0, 0, Math.PI / 2]), VILLAGE_BUS_COLORS.hubHole))
  }
  return mergeAndDispose(pieces)
}

let _geometries = null
export function getVillageBusGeometries() {
  if (_geometries) return _geometries
  const pieces = []
  const hullPieces = []
  const push = (geometry, colorKey, outlined) => {
    if (outlined) hullPieces.push(buildHull(geometry, VILLAGE_BUS_OUTLINE_THICKNESS))
    pieces.push(withColor(geometry, VILLAGE_BUS_COLORS[colorKey]))
  }
  push(profileSolid(VILLAGE_BUS_PROFILE, villageBusHalfWidth, BODY_BEVEL), 'yellow', true)
  for (const [, colorKey, poly, lift, extra] of VILLAGE_BUS_LIVERY) {
    push(inflate(profileSolid(poly, (y) => villageBusHalfWidth(y) + extra, LIVERY_BEVEL), lift), colorKey, false)
  }
  for (const zc of [VILLAGE_BUS_WHEELS.front.z, VILLAGE_BUS_WHEELS.rear.z]) {
    push(profileSolid(fenderArc(zc), (y) => villageBusHalfWidth(y) + VILLAGE_BUS_FENDER.flare, 0.01), 'skirt', false)
    // 바퀴 집 안쪽 검은 벽: 아치 너머로 반대편 바퀴·바닥이 비쳐 보이지 않게 두 타이어 사이를 막는다.
    push(profileSolid(arch(zc).slice(1, -1), () => VILLAGE_BUS_WHEELS.x - VILLAGE_BUS_WHEELS.width / 2 - 0.02, 0.01), 'wheelWell', false)
  }
  for (const [, shape, size, position, rotation, colorKey, outlined] of VILLAGE_BUS_PARTS) {
    push(placed(darkPartGeometry(shape, size), position, rotation), colorKey, outlined)
  }
  const lamps = mergeAndDispose(VILLAGE_BUS_LAMPS.map(([, shape, size, position, rotation, colorKey]) => (
    withColor(positionsOnly(placed(darkPartGeometry(shape, size), position, rotation)), VILLAGE_BUS_COLORS[colorKey])
  )))
  _geometries = Object.freeze({
    body: mergeAndDispose(pieces),
    bodyHull: mergeAndDispose(hullPieces),
    lamps,
    axle: buildAxle(), // 앞·뒤 차축이 같은 지오메트리를 쓴다
  })
  return _geometries
}

// ── 재질(모듈 수준 1회, 모든 버스가 공유) ────────────────────────────────────
let _materials = null
export function getVillageBusMaterials() {
  if (_materials) return _materials
  const body = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: getToonGradient(), emissive: 0x141008, emissiveIntensity: 0.5, vertexColors: true })
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, toneMapped: false })
  for (const m of [body, lamp]) { m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = THREE.AlwaysStencilFunc; m.stencilZPass = THREE.ReplaceStencilOp }
  _materials = Object.freeze({ body, lamp, outline: outlineMat(0.96) })
  return _materials
}

// 바퀴 회전: 앞으로(+Z) 달리면 바퀴 윗부분이 앞으로 간다 = X축 양(+) 회전. 각속도 = 속도 / 반지름.
export function villageBusWheelSpin(speed, dt) {
  return (speed / WR) * dt
}

export default function VillageBusModel({ speed = 0 }) {
  const geo = getVillageBusGeometries()
  const mats = getVillageBusMaterials()
  const frontRef = useRef(null)
  const rearRef = useRef(null)
  usePlayingFrame((_, dt) => {
    if (!speed) return
    const a = villageBusWheelSpin(speed, dt)
    if (frontRef.current) frontRef.current.rotation.x += a
    if (rearRef.current) rearRef.current.rotation.x += a
  })
  return (
    <group name="village-bus-model">
      <mesh name="village-bus-body" geometry={geo.body} material={mats.body} renderOrder={2} dispose={null} />
      <mesh name="village-bus-outline" geometry={geo.bodyHull} material={mats.outline} renderOrder={1} dispose={null} />
      <mesh name="village-bus-lamps" geometry={geo.lamps} material={mats.lamp} renderOrder={2} dispose={null} />
      <group ref={frontRef} name="village-bus-axle-front" position={[0, WR, VILLAGE_BUS_WHEELS.front.z]}>
        <mesh geometry={geo.axle} material={mats.body} renderOrder={2} dispose={null} />
      </group>
      <group ref={rearRef} name="village-bus-axle-rear" position={[0, WR, VILLAGE_BUS_WHEELS.rear.z]}>
        <mesh geometry={geo.axle} material={mats.body} renderOrder={2} dispose={null} />
      </group>
    </group>
  )
}
