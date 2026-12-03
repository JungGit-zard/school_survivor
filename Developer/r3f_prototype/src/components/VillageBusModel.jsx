// Stage 7 노란 학원 버스(H07) — 3차 다듬기(threemini, 2026-12-04 Terry "스테이지 7 버스 좀 더 다듬어").
// 한국 유치원·학원 승합차(11~15인승 '킨더' 밴) 느낌의 둥근 카툰 미니버스. 게임 판정(길이 4u × 폭 2u)·속도·길·예고는 그대로다.
// - 차체: 짧은 코 + 비스듬한 앞유리 + 둥근 지붕(옆모습), 모서리를 크게 굴린 압출 차체, 얇아진 검은 아래 띠.
// - 옆: 긴 유리 띠 한 줄(짙은 기둥) 안에 좌석 머리받침·아이들 머리(운전석 선생님 포함)·유리 반사 줄,
//   아래에 지어낸 학원 이름 「도토리 학원」(실존 상표·로고 아님), 운전석 쪽(+X) 접힌 팔각 정지 표시판, 승강문 쪽(-X) 미닫이문.
// - 지붕: 앞뒤 표시등 막대(바깥 적색 · 안쪽 황색), 작은 에어컨, 짐 레일. 황색 표시등·방향등·옆 깜빡이는 주행 중 비상등처럼 깜빡인다.
// - 앞유리 우측 위·뒤창 아래 가운데 「어린이 보호표지」(아이 두 명 그림), 뒤 「어린이 보호차량」 판.
// - 움직임: 굵은 바퀴(세 갈래 휠캡이라 도는 게 보인다), 차체 살짝 출렁·좌우 흔들림, 꽁무니 배기 연기(외곽선 없음).
// 관례(NikuoBike·SlteraCar와 동일): 로컬 +Z 앞 / +Y 위 / 오른쪽 = -X(한국 승강문 쪽), 바닥 y 0.
//   모든 것(외곽선 헐 포함)이 게임 판정 상자 길이 busLengthUnits(4u) × 폭 busWidthUnits(2u) 안에 들어간다 — VillageBusModel.test.js.
// 저예산(갤럭시 A24): 지오메트리·재질·글자 텍스처는 모듈 수준에서 한 번 만들어 모든 버스가 공유하고 해제하지 않는다.
//   드로콜 8개: 차체 · 차체 외곽선 · 램프 · 깜빡이 램프 · 글자 판 · 배기 연기(인스턴스 1개) · 앞 차축 · 뒤 차축.
//   매 프레임 할당 없음: 흔들림·깜빡임·연기는 모듈 스크래치와 ref만 고친다.
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { getToonGradient, outlineMat } from '../lib/toon.js'
import { usePlayingFrame } from '../lib/usePlayingFrame.js'
import { buildHull, darkPartGeometry, mergeAndDispose, placed, positionsOnly, weld, withColor } from './SlteraCar.jsx'

export const VILLAGE_BUS_MODEL_LENGTH = 4
export const VILLAGE_BUS_MODEL_WIDTH = 2

// 지어낸 학원 이름(실존 학원·브랜드 아님). 글자는 런타임 캔버스로만 그린다(이미지 자산 없음).
export const VILLAGE_BUS_SIGN_TEXT = '도토리 학원'
export const VILLAGE_BUS_PLATE_TEXT = '어린이 보호차량'

export const VILLAGE_BUS_COLORS = Object.freeze({
  yellow: 0xf8c21a,
  skirt: 0x2a2c33,
  glass: 0x22324a,
  glassHi: 0x6d8db8,
  frame: 0x1c1d22,
  bumper: 0x2d2f35,
  grille: 0x18191d,
  chrome: 0xc9ced6,
  roofUnit: 0xe4e7ec,
  roofVent: 0x9aa0a9,
  rail: 0x5d616b,
  stopRed: 0xd8262e,
  signWhite: 0xf5f5f0,
  plateRed: 0xd23a2e,
  markerRedOff: 0xb8262c,
  seat: 0x4a68a8,
  skin: 0xffd3b4,
  hairDark: 0x2b1d14,
  hairBlack: 0x15131a,
  hairBrown: 0x7a4626,
  tire: 0x17171a,
  hub: 0xe9edf2,
  hubSpoke: 0x2a2c31,
  wheelWell: 0x0e0f12,
  puff: 0xe8e5e0,
  // 램프(무광 발광색)
  headlight: 0xfff3cc,
  amber: 0xffa51f,
  tailRed: 0xff2d2d,
})

// 차체 반폭: 창 높이까지는 곧고, 지붕 쪽으로 둥글게 안으로 눕는다.
export const VILLAGE_BUS_HALF_WIDTH = 0.9
const smooth01 = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c) }
export function villageBusHalfWidth(y) {
  return VILLAGE_BUS_HALF_WIDTH * (1 - 0.13 * smooth01((y - 1.6) / 0.28))
}

// 바퀴: 차축 z, 반지름, 타이어 폭, 바퀴 중심 |x|. 2차보다 굵고 크다(카툰 비율).
export const VILLAGE_BUS_WHEELS = Object.freeze({
  front: Object.freeze({ z: 1.2 }),
  rear: Object.freeze({ z: -1.22 }),
  radius: 0.35,
  width: 0.26,
  x: 0.74,
})
const WR = VILLAGE_BUS_WHEELS.radius
const ARCH_R = 0.46
const BOTTOM_Y = 0.22
const SKIRT_TOP = 0.42

function arch(zc, n = 8) {
  const pts = [[zc - ARCH_R, BOTTOM_Y]]
  for (let i = 0; i <= n; i += 1) { const a = Math.PI * (1 - i / n); pts.push([zc + ARCH_R * Math.cos(a), WR + ARCH_R * Math.sin(a)]) }
  pts.push([zc + ARCH_R, BOTTOM_Y])
  return pts
}

// 옆모습(z, y): 뒤 아래 → 뒤 아치 → 앞 아치 → 둥근 짧은 코 → 비스듬한 앞유리 → 둥근 지붕 → 둥근 뒷모서리 → 곧은 뒷면.
const WS_BASE = Object.freeze([1.72, 1.1]) // 앞유리 아래 끝(z, y)
const WS_TOP = Object.freeze([1.46, 1.68]) // 앞유리 위 끝
export const VILLAGE_BUS_PROFILE = Object.freeze([
  [-1.84, BOTTOM_Y],
  ...arch(VILLAGE_BUS_WHEELS.rear.z),
  ...arch(VILLAGE_BUS_WHEELS.front.z),
  [1.86, BOTTOM_Y], [1.92, 0.3], [1.94, 0.78], [1.91, 0.94], [1.84, 1.03], [1.77, 1.08], [...WS_BASE],
  [...WS_TOP], [1.4, 1.76], [1.3, 1.83], [1.14, 1.875], [0.8, 1.898], [-0.4, 1.905], [-1.3, 1.89], [-1.55, 1.87],
  [-1.7, 1.83], [-1.8, 1.76], [-1.86, 1.66], [-1.88, 1.52], [-1.88, 0.3],
].map((p) => Object.freeze(p)))
const BODY_BEVEL = 0.1

// 덧칠 판(같은 단면 압출을 살짝 부풀려 차체 위에 얹는다): [key, colorKey, 다각형(z, y), 들뜸, 반폭 여유]
// 들뜸 0.012 미만은 베벨 있는 둥근 판, 아이 머리·좌석 같은 작은 판은 베벨 없는 납작 판(삼각형 절약)으로 만든다.
const wsZ = (y) => WS_BASE[0] + (WS_TOP[0] - WS_BASE[0]) * ((y - WS_BASE[1]) / (WS_TOP[1] - WS_BASE[1]))
const GLASS_LOW = 1.08
const GLASS_TOP = 1.62
const rect = (z0, y0, z1, y1) => [[z0, y0], [z1, y0], [z1, y1], [z0, y1]]
function circle(zc, yc, r, n = 12, from = 0, to = Math.PI * 2) {
  const closed = to - from >= Math.PI * 2 - 1e-6
  const pts = []
  for (let i = 0; i < (closed ? n : n + 1); i += 1) { const a = from + (to - from) * (i / n); pts.push([zc + Math.cos(a) * r, yc + Math.sin(a) * r]) }
  return pts
}
// 머리받침: 모서리를 깎은 사각형.
function headrest(zc) {
  const w = 0.13; const c = 0.05
  return [[zc - w, GLASS_LOW], [zc + w, GLASS_LOW], [zc + w, 1.25], [zc + w - c, 1.3], [zc - w + c, 1.3], [zc - w, 1.25]]
}
export const VILLAGE_BUS_PILLAR_Z = Object.freeze([0.66, 0.06, -0.56, -1.16])
// 창 칸(기둥 사이) 가운데 z: 운전석 칸 · 1 · 2 · 3 · 4.
const BAY_Z = Object.freeze([1.02, 0.36, -0.25, -0.86, -1.45])
// 아이들: [칸 번호, 머리 높이 보정, 머리색]. 운전석(0)은 선생님.
const RIDERS = Object.freeze([[0, 0.02, 'hairBlack'], [1, -0.02, 'hairBrown'], [3, -0.04, 'hairDark'], [4, -0.01, 'hairBlack']])
const HEAD_R = 0.1
export const VILLAGE_BUS_LIVERY = Object.freeze([
  // 긴 유리 띠(양쪽): 앞 끝은 앞유리와 나란한 A 기둥 뒤에서 멈춘다.
  ['sideGlass', 'glass', [[-1.74, GLASS_LOW], [wsZ(GLASS_LOW) - 0.13, GLASS_LOW], [wsZ(GLASS_TOP) - 0.13, GLASS_TOP], [-1.74, GLASS_TOP]], 0.008, 0],
  // 짙은 창 기둥(유리 띠가 한 줄로 이어져 보이게 차체색이 아니라 검정)
  ...VILLAGE_BUS_PILLAR_Z.map((z, i) => [`pillar${i}`, 'frame', rect(z - 0.03, GLASS_LOW, z + 0.03, GLASS_TOP), 0.012, 0]),
  // 좌석 머리받침(빈 칸 포함 운전석 뒤 네 칸)
  ...BAY_Z.slice(1).map((z, i) => [`seat${i + 1}`, 'seat', headrest(z), 0.014, 0]),
  // 아이들 머리: 살색 얼굴 + 위쪽 반 넘게 덮는 머리카락
  ...RIDERS.flatMap(([bay, dy, hair]) => {
    const z = BAY_Z[bay] + (bay === 0 ? -0.06 : 0.04)
    const y = 1.33 + dy
    return [
      [`head${bay}`, 'skin', circle(z, y, HEAD_R), 0.018, 0],
      [`hair${bay}`, hair, circle(z, y + 0.01, HEAD_R + 0.012, 10, -0.25, Math.PI + 0.25), 0.022, 0],
    ]
  }),
  // 유리 반사 줄: 칸마다 위쪽에 비스듬한 밝은 줄 하나
  ...BAY_Z.map((z, i) => [`glint${i}`, 'glassHi', [[z + 0.05, 1.46], [z + 0.1, 1.46], [z + 0.2, 1.6], [z + 0.15, 1.6]], 0.026, 0]),
  // 검은 아래 띠: 아치 사이 세 토막(뒤 · 가운데 · 앞), 앞뒤 면까지 감싼다. 2차보다 얇다(노란 면이 넓게).
  ['skirtRear', 'skirt', rect(-1.9, 0.2, VILLAGE_BUS_WHEELS.rear.z - ARCH_R, SKIRT_TOP), 0.008, 0],
  ['skirtMid', 'skirt', rect(VILLAGE_BUS_WHEELS.rear.z + ARCH_R, 0.2, VILLAGE_BUS_WHEELS.front.z - ARCH_R, SKIRT_TOP), 0.008, 0],
  ['skirtFront', 'skirt', rect(VILLAGE_BUS_WHEELS.front.z + ARCH_R, 0.2, 1.92, SKIRT_TOP), 0.008, 0],
])
const LIVERY_BEVEL = 0.012
const FLAT_LIVERY_LIFT = 0.012

// 바퀴 아치 테(검은 반원 띠, 차체 옆면보다 살짝 튀어나온다).
export const VILLAGE_BUS_FENDER = Object.freeze({ radiusIn: ARCH_R, radiusOut: ARCH_R + 0.08, flare: 0.016 })

// 경사면 위 판: 앞유리 아래→위 선분의 t0..t1 구간에 lift만큼 띄운 상자 파츠.
function slopeFrame(t0, t1, lift) {
  const [z0, y0] = WS_BASE; const [z1, y1] = WS_TOP
  const tz = z1 - z0; const ty = y1 - y0; const len = Math.hypot(tz, ty)
  const nz = ty / len; const ny = -tz / len // 앞·위로 향한 바깥 법선(z, y)
  const pz = (t) => z0 + tz * t + nz * lift
  const py = (t) => y0 + ty * t + ny * lift
  return { len: len * (t1 - t0), y: (py(t0) + py(t1)) / 2, z: (pz(t0) + pz(t1)) / 2, rx: Math.atan2(tz, ty) }
}
function slopePart(key, t0, t1, lift, widthX, thick, colorKey, x = 0) {
  const f = slopeFrame(t0, t1, lift)
  return Object.freeze([key, 'box', [widthX, f.len, thick], [x, f.y, f.z], [f.rx, 0, 0], colorKey, false])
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
const FACE_Z = [Math.PI / 2, 0, 0] // 원기둥 축 Y → Z(앞뒤 면에 붙는 원판)
// 지붕 표시등 막대: 앞(z 1.0) · 뒤(z -1.5). 바깥 두 개 적색(정차 때만 — 주행 중엔 꺼진 색), 안쪽 두 개 황색(깜빡임).
export const VILLAGE_BUS_LIGHT_BARS = Object.freeze([1.0, -1.5])
const BAR_Y = 1.93
// 차체 파츠(정점색 메시에 병합): [key, shape, size, position, rotation, colorKey, outlined]
export const VILLAGE_BUS_PARTS = Object.freeze([
  // 앞유리 + 와이퍼 두 개
  slopePart('windshield', 0.04, 0.95, 0.012, 1.56, 0.03, 'glass'),
  slopePart('windshieldGlint', 0.5, 0.85, 0.03, 0.08, 0.01, 'glassHi', -0.42),
  slopePart('wiperL', 0.06, 0.12, 0.03, 0.55, 0.02, 'frame', 0.33),
  slopePart('wiperR', 0.06, 0.12, 0.03, 0.55, 0.02, 'frame', -0.33),
  // 앞: 작은 그릴 + 크롬 가로살, 헤드램프 크롬 테, 통 범퍼
  ['grille', 'box', [0.62, 0.2, 0.03], [0, 0.64, 1.945], [0, 0, 0], 'grille', false],
  ['grilleBar', 'box', [0.58, 0.035, 0.02], [0, 0.66, 1.962], [0, 0, 0], 'chrome', false],
  ...mirrorPart(['headlightRim', 'cyl', [0.155, 0.155, 0.03, 12], [0.6, 0.74, 1.945], FACE_Z, 'chrome', false]),
  ['bumperFront', 'rbox', [1.84, 0.18, 0.12], [0, 0.32, 1.9], [0, 0, 0], 'bumper', true],
  // 뒤: 뒤 창, 「어린이 보호차량」 판(빨간 테 + 흰 바탕 — 글자는 글자 판 메시), 통 범퍼, 배기구
  ['rearGlass', 'box', [1.3, 0.42, 0.02], [0, 1.36, -1.888], [0, 0, 0], 'glass', false],
  ['rearPlateFrame', 'box', [0.86, 0.25, 0.02], [0, 0.86, -1.889], [0, 0, 0], 'plateRed', false],
  ['rearPlate', 'box', [0.78, 0.17, 0.02], [0, 0.86, -1.896], [0, 0, 0], 'signWhite', false],
  ['bumperRear', 'rbox', [1.84, 0.18, 0.12], [0, 0.32, -1.88], [0, 0, 0], 'bumper', true],
  ['tailpipe', 'cyl', [0.045, 0.045, 0.12, 6], [0.55, 0.2, -1.88], FACE_Z, 'frame', false],
  // 토끼 귀 사이드미러: A 기둥 위에서 앞·바깥으로 뻗은 다리 + 늘어진 검은 거울
  ...mirrorPart(rod('mirrorStalk', [0.82, 1.56, 1.4], [0.925, 1.44, 1.86], 0.018, 'frame')),
  ...mirrorPart(['mirror', 'rbox', [0.06, 0.3, 0.13], [0.93, 1.27, 1.885], [0, 0, 0], 'frame', true]),
  // 지붕: 낮은 에어컨 + 검은 통풍 살, 짐 레일 두 줄, 앞뒤 표시등 막대(받침 + 꺼진 적색 둘)
  ['roofAc', 'rbox', [0.72, 0.09, 0.46], [0, 1.935, -0.25], [0, 0, 0], 'roofUnit', true],
  ...[-0.12, 0, 0.12].map((dz, i) => Object.freeze([`roofAcVent${i}`, 'box', [0.5, 0.012, 0.05], [0, 1.985, -0.25 + dz], [0, 0, 0], 'roofVent', false])),
  ...mirrorPart(['roofRail', 'box', [0.05, 0.04, 2.1], [0.64, 1.92, -0.35], [0, 0, 0], 'rail', false]),
  ...VILLAGE_BUS_LIGHT_BARS.flatMap((z, i) => [
    Object.freeze([`lightBar${i}`, 'rbox', [1.28, 0.08, 0.2], [0, BAR_Y, z], [0, 0, 0], 'frame', true]),
    ...mirrorPart([`markerRed${i}`, 'rbox', [0.2, 0.1, 0.15], [0.5, BAR_Y + 0.06, z], [0, 0, 0], 'markerRedOff', false]),
  ]),
  // 운전석 쪽(왼쪽 +X) 접힌 정지 표시판: 운전석 문 옆, 흰 팔각 + 빨간 팔각 + 앞쪽 경첩
  ['stopSignRim', 'cyl', [0.13, 0.13, 0.02, 8], [HW + 0.012, 0.98, 0.9], OCT, 'signWhite', false],
  ['stopSign', 'cyl', [0.105, 0.105, 0.02, 8], [HW + 0.024, 0.98, 0.9], OCT, 'stopRed', false],
  ['stopHinge', 'box', [0.03, 0.12, 0.06], [HW + 0.012, 0.98, 1.06], [0, 0, 0], 'frame', false],
  // 오른쪽(-X) 미닫이 승강문(창 기둥 0.06 ~ 0.66 사이): 테두리 + 손잡이 + 뒤로 뻗은 미닫이 레일
  ['doorFrameFront', 'box', [0.02, 1.22, 0.035], [-HW - 0.022, 1.05, 0.64], [0, 0, 0], 'frame', false],
  ['doorFrameRear', 'box', [0.02, 1.22, 0.035], [-HW - 0.022, 1.05, 0.08], [0, 0, 0], 'frame', false],
  ['doorHandle', 'box', [0.03, 0.05, 0.13], [-HW - 0.03, 1.0, 0.18], [0, 0, 0], 'chrome', false],
  ['doorRail', 'box', [0.02, 0.025, 1.1], [-HW - 0.018, 1.02, -0.5], [0, 0, 0], 'frame', false],
])

// 램프(무광 정점색 한 메시, 늘 켜짐): [key, shape, size, position, rotation, colorKey]
export const VILLAGE_BUS_LAMPS = Object.freeze([
  ...mirrorPart(['headlight', 'cyl', [0.12, 0.12, 0.03, 12], [0.6, 0.74, 1.958], FACE_Z, 'headlight']),
  ...mirrorPart(['tailLight', 'box', [0.13, 0.3, 0.03], [0.74, 0.82, -1.9], [0, 0, 0], 'tailRed']),
])
// 깜빡이 램프(무광 정점색 한 메시, 재질 밝기로 깜빡): 지붕 황색 표시등 · 앞뒤 방향등 · 옆 깜빡이 — 비상등처럼 함께 깜빡인다.
export const VILLAGE_BUS_BLINK_LAMPS = Object.freeze([
  ...VILLAGE_BUS_LIGHT_BARS.flatMap((z, i) => mirrorPart([`markerAmber${i}`, 'rbox', [0.2, 0.1, 0.15], [0.24, BAR_Y + 0.06, z], [0, 0, 0], 'amber'])),
  ...mirrorPart(['turnFront', 'box', [0.16, 0.08, 0.03], [0.6, 0.5, 1.95], [0, 0, 0], 'amber']),
  ...mirrorPart(['turnRear', 'box', [0.13, 0.09, 0.03], [0.74, 0.58, -1.9], [0, 0, 0], 'amber']),
  ...mirrorPart(['sideRepeater', 'box', [0.02, 0.06, 0.13], [HW + 0.012, 0.95, 1.5], [0, 0, 0], 'amber']),
])

// 글자 판(텍스처 아틀라스 한 장, 512×256): [key, 아틀라스 영역(px x0, y0, x1, y1), 크기(w, h), 위치, 회전]
// 평면은 +Z를 보고 u가 +X다. 옆면 글자가 밖에서 왼→오로 읽히게: +X 옆은 Y +90°, -X 옆은 Y -90°.
const ATLAS_W = 512
const ATLAS_H = 256
const SIGN_REGION = Object.freeze([0, 0, 512, 128])
const STICKER_REGION = Object.freeze([0, 128, 128, 256])
const PLATE_REGION = Object.freeze([128, 153, 512, 231])
const stickerOnWindshield = (() => { const f = slopeFrame(0.72, 0.92, 0.03); return [[0.5, f.y, f.z], [f.rx, 0, 0]] })() // 밖에서 볼 때 오른쪽 위
export const VILLAGE_BUS_DECALS = Object.freeze([
  Object.freeze(['signL', SIGN_REGION, [1.3, 0.325], [HW + 0.016, 0.76, 0], [0, Math.PI / 2, 0]]),
  Object.freeze(['signR', SIGN_REGION, [1.3, 0.325], [-HW - 0.04, 0.76, 0], [0, -Math.PI / 2, 0]]),
  Object.freeze(['stickerFront', STICKER_REGION, [0.2, 0.2], ...stickerOnWindshield]),
  Object.freeze(['stickerRear', STICKER_REGION, [0.17, 0.17], [0, 1.24, -1.905], [0, Math.PI, 0]]),
  Object.freeze(['plateRear', PLATE_REGION, [0.74, 0.15], [0, 0.86, -1.912], [0, Math.PI, 0]]),
])

export const VILLAGE_BUS_OUTLINE_THICKNESS = 0.024

// ── 지오메트리(모듈 수준 1회) ────────────────────────────────────────────────
// 옆모습 다각형을 X(차폭)로 압출하고 반폭 함수로 폭을 맞춘 용접 지오메트리. bevelOffset = -bevel이라 옆모습 윤곽이 그대로 남는다.
const BASE_WIDTH = 0.5
function profileShape(points) {
  const shape = new THREE.Shape()
  shape.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i += 1) shape.lineTo(points[i][0], points[i][1])
  shape.closePath()
  return shape
}
function profileSolid(points, halfWidth, bevel) {
  const depth = BASE_WIDTH - bevel * 2
  const g = new THREE.ExtrudeGeometry(profileShape(points), {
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
// 작은 덧칠 판: 베벨 없이 납작하게(면 법선 그대로), 옆면이 차체에서 lift만큼 뜬다.
function flatSolid(points, lift) {
  const g = new THREE.ExtrudeGeometry(profileShape(points), { depth: BASE_WIDTH, steps: 1, curveSegments: 4, bevelEnabled: false })
  g.rotateY(-Math.PI / 2)
  g.translate(BASE_WIDTH / 2, 0, 0)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i += 1) p.setX(i, p.getX(i) * ((villageBusHalfWidth(p.getY(i)) + lift) / (BASE_WIDTH / 2)))
  g.deleteAttribute('uv')
  g.computeVertexNormals()
  return g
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

// 한 차축(좌우 바퀴 두 짝, 축 = X, 원점 = 차축 중심): 굵은 타이어 + 흰 휠캡 + 굵은 세 갈래 살(돌아가는 게 보이게) + 허브 너트.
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
    for (let i = 0; i < 3; i += 1) {
      const a = (i / 3) * Math.PI * 2
      const spoke = new THREE.BoxGeometry(0.03, 0.15, 0.06)
      spoke.translate(0, 0.085, 0)
      spoke.rotateX(a)
      spoke.translate(capX + side * 0.02, 0, 0)
      pieces.push(withColor(spoke, VILLAGE_BUS_COLORS.hubSpoke))
    }
    pieces.push(withColor(placed(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 6), [capX + side * 0.03, 0, 0], [0, 0, Math.PI / 2]), VILLAGE_BUS_COLORS.hubSpoke))
  }
  return mergeAndDispose(pieces)
}

function buildDecals() {
  const pieces = VILLAGE_BUS_DECALS.map(([, [x0, y0, x1, y1], [w, h], position, rotation]) => {
    const g = placed(new THREE.PlaneGeometry(w, h), position, rotation)
    const uv = g.attributes.uv
    const u0 = x0 / ATLAS_W; const u1 = x1 / ATLAS_W
    const vTop = 1 - y0 / ATLAS_H; const vBottom = 1 - y1 / ATLAS_H
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), vBottom + uv.getY(i) * (vTop - vBottom))
    return g
  })
  return mergeAndDispose(pieces)
}

function lampGeometry(list) {
  return mergeAndDispose(list.map(([, shape, size, position, rotation, colorKey]) => (
    withColor(positionsOnly(placed(darkPartGeometry(shape, size), position, rotation)), VILLAGE_BUS_COLORS[colorKey])
  )))
}

export const VILLAGE_BUS_PUFF_COUNT = 5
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
    if (lift >= FLAT_LIVERY_LIFT) push(flatSolid(poly, lift + extra), colorKey, false)
    else push(inflate(profileSolid(poly, (y) => villageBusHalfWidth(y) + extra, LIVERY_BEVEL), lift), colorKey, false)
  }
  for (const zc of [VILLAGE_BUS_WHEELS.front.z, VILLAGE_BUS_WHEELS.rear.z]) {
    push(profileSolid(fenderArc(zc), (y) => villageBusHalfWidth(y) + VILLAGE_BUS_FENDER.flare, 0.01), 'skirt', false)
    // 바퀴 집 안쪽 검은 벽: 아치 너머로 반대편 바퀴·바닥이 비쳐 보이지 않게 두 타이어 사이를 막는다.
    push(profileSolid(arch(zc).slice(1, -1), () => VILLAGE_BUS_WHEELS.x - VILLAGE_BUS_WHEELS.width / 2 - 0.02, 0.01), 'wheelWell', false)
  }
  for (const [, shape, size, position, rotation, colorKey, outlined] of VILLAGE_BUS_PARTS) {
    push(placed(darkPartGeometry(shape, size), position, rotation), colorKey, outlined)
  }
  _geometries = Object.freeze({
    body: mergeAndDispose(pieces),
    bodyHull: mergeAndDispose(hullPieces),
    lamps: lampGeometry(VILLAGE_BUS_LAMPS),
    blink: lampGeometry(VILLAGE_BUS_BLINK_LAMPS),
    decals: buildDecals(),
    axle: buildAxle(), // 앞·뒤 차축이 같은 지오메트리를 쓴다
    puff: new THREE.IcosahedronGeometry(1, 1),
  })
  return _geometries
}

// ── 글자 텍스처(모듈 수준 1회): 학원 이름 · 어린이 보호표지 · 「어린이 보호차량」 ─────────
const SIGN_FONT = '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK KR", sans-serif'
function drawAcorn(g, cx, cy, s) {
  g.fillStyle = '#8a5a2b'; g.strokeStyle = '#ffffff'; g.lineWidth = 8
  g.beginPath(); g.ellipse(cx, cy + s * 0.18, s * 0.42, s * 0.5, 0, 0, Math.PI * 2); g.stroke(); g.fill()
  g.fillStyle = '#5a3a1c'
  g.beginPath(); g.ellipse(cx, cy - s * 0.2, s * 0.52, s * 0.24, 0, 0, Math.PI * 2); g.stroke(); g.fill()
  g.fillRect(cx - s * 0.05, cy - s * 0.58, s * 0.1, s * 0.2)
}
function drawKid(g, cx, cy, s) {
  g.beginPath(); g.arc(cx, cy - s * 0.55, s * 0.22, 0, Math.PI * 2); g.fill()
  g.beginPath(); g.moveTo(cx, cy - s * 0.3); g.lineTo(cx + s * 0.38, cy + s * 0.45); g.lineTo(cx - s * 0.38, cy + s * 0.45); g.closePath(); g.fill()
}
function drawAtlas(g) {
  g.clearRect(0, 0, ATLAS_W, ATLAS_H)
  // 학원 이름(노란 차체 위 남색 글자 + 흰 테두리) + 도토리 그림
  drawAcorn(g, 58, 64, 92)
  g.font = `900 80px ${SIGN_FONT}`
  g.textAlign = 'left'; g.textBaseline = 'middle'
  const maxW = 400
  const w = g.measureText(VILLAGE_BUS_SIGN_TEXT).width || maxW
  g.save(); g.translate(112, 68); g.scale(Math.min(1, maxW / w), 1)
  g.lineJoin = 'round'; g.lineWidth = 14; g.strokeStyle = '#ffffff'; g.strokeText(VILLAGE_BUS_SIGN_TEXT, 0, 0)
  g.fillStyle = '#1d2f6b'; g.fillText(VILLAGE_BUS_SIGN_TEXT, 0, 0)
  g.restore()
  // 어린이 보호표지: 노란 원 + 초록 테 + 손잡은 아이 둘
  g.fillStyle = '#ffd21a'; g.strokeStyle = '#1f9d55'; g.lineWidth = 9
  g.beginPath(); g.arc(64, 192, 56, 0, Math.PI * 2); g.fill(); g.stroke()
  g.fillStyle = '#1f9d55'
  drawKid(g, 46, 200, 48); drawKid(g, 82, 204, 40)
  g.fillRect(46, 196, 36, 6)
  // 「어린이 보호차량」: 흰 바탕 빨간 글자
  const [px0, py0, px1, py1] = PLATE_REGION
  g.fillStyle = '#f5f5f0'; g.fillRect(px0, py0, px1 - px0, py1 - py0)
  g.font = `900 54px ${SIGN_FONT}`; g.textAlign = 'center'; g.fillStyle = '#d23a2e'
  const pw = g.measureText(VILLAGE_BUS_PLATE_TEXT).width || 360
  g.save(); g.translate((px0 + px1) / 2, (py0 + py1) / 2 + 2); g.scale(Math.min(1, 360 / pw), 1)
  g.fillText(VILLAGE_BUS_PLATE_TEXT, 0, 0)
  g.restore()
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

// ── 재질(모듈 수준 1회, 모든 버스가 공유) ────────────────────────────────────
const BODY_EMISSIVE = 0x141008
function writeStencil(m) { m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = THREE.AlwaysStencilFunc; m.stencilZPass = THREE.ReplaceStencilOp; return m }
let _materials = null
export function getVillageBusMaterials() {
  if (_materials) return _materials
  const gradientMap = getToonGradient()
  const body = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap, emissive: BODY_EMISSIVE, emissiveIntensity: 0.5, vertexColors: true })
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, toneMapped: false })
  const blink = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, toneMapped: false })
  const decal = new THREE.MeshToonMaterial({ color: 0xffffff, map: createDecalTexture(), gradientMap, emissive: BODY_EMISSIVE, emissiveIntensity: 0.5, alphaTest: 0.5 })
  // 배기 연기: 외곽선 없는 흰 툰 구름(효과에는 외곽선을 그리지 않는다).
  const puff = new THREE.MeshToonMaterial({ color: VILLAGE_BUS_COLORS.puff, gradientMap, emissive: 0x302c28, emissiveIntensity: 0.6 })
  for (const m of [body, lamp, blink, decal]) writeStencil(m)
  _materials = Object.freeze({ body, lamp, blink, decal, puff, outline: outlineMat(0.96) })
  return _materials
}

// ── 움직임(순수 함수, 할당 없음) ─────────────────────────────────────────────
// 바퀴 회전: 앞으로(+Z) 달리면 바퀴 윗부분이 앞으로 간다 = X축 양(+) 회전. 각속도 = 속도 / 반지름.
export function villageBusWheelSpin(speed, dt) {
  return (speed / WR) * dt
}
// 비상등 깜빡임: 0.7초 주기 중 앞 0.38초 켜짐.
export const VILLAGE_BUS_BLINK = Object.freeze({ periodSec: 0.7, onSec: 0.38, offLevel: 0.3 })
export function villageBusBlinkOn(t) {
  const p = VILLAGE_BUS_BLINK.periodSec
  return ((t % p) + p) % p < VILLAGE_BUS_BLINK.onSec
}
// 차체 출렁임: 위로만 살짝 통통(바퀴는 땅에 그대로) + 느린 좌우 흔들림 + 작은 앞뒤 끄덕임.
export const VILLAGE_BUS_SWAY = Object.freeze({ bounce: 0.022, roll: 0.016, pitch: 0.008 })
const _sway = { y: 0, roll: 0, pitch: 0 }
export function villageBusSway(t, out = _sway) {
  out.y = VILLAGE_BUS_SWAY.bounce * (0.5 + 0.5 * Math.sin(t * 11))
  out.roll = VILLAGE_BUS_SWAY.roll * Math.sin(t * 3.7)
  out.pitch = VILLAGE_BUS_SWAY.pitch * Math.sin(t * 5.3 + 1)
  return out
}
// 배기 연기 i번: 배기구에서 나와 커지며 떠오르고 뒤로 처진다(카툰이라 실제보다 천천히 처져 꽁무니에 뭉쳐 보이게 lag < 1). 끝에서 작아지며 사라진다.
export const VILLAGE_BUS_PUFF = Object.freeze({ lifeSec: 0.5, origin: Object.freeze([0.55, 0.22, -1.98]), lag: 0.32 })
const _puff = { x: 0, y: 0, z: 0, s: 0 }
export function villageBusPuff(i, t, speed, out = _puff) {
  const { lifeSec, origin, lag } = VILLAGE_BUS_PUFF
  const phase = (((t / lifeSec + i / VILLAGE_BUS_PUFF_COUNT) % 1) + 1) % 1
  const age = phase * lifeSec
  out.x = origin[0] + 0.18 * phase
  out.y = origin[1] + 0.34 * phase
  out.z = origin[2] - speed * age * lag - 0.2 * phase
  const grow = 0.1 + 0.24 * phase
  out.s = phase < 0.7 ? grow : grow * ((1 - phase) / 0.3)
  return out
}

// 매 프레임 할당 없는 연기 행렬 스크래치(모듈 공유).
const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
function writePuffs(mesh, t, speed) {
  for (let i = 0; i < VILLAGE_BUS_PUFF_COUNT; i += 1) {
    const f = villageBusPuff(i, t, speed)
    _m.compose(_p.set(f.x, f.y, f.z), _q, _s.setScalar(Math.max(1e-4, f.s)))
    mesh.setMatrixAt(i, _m)
  }
  mesh.instanceMatrix.needsUpdate = true
}

export default function VillageBusModel({ speed = 0 }) {
  const geo = getVillageBusGeometries()
  const mats = getVillageBusMaterials()
  const rigRef = useRef(null)
  const frontRef = useRef(null)
  const rearRef = useRef(null)
  const puffRef = useRef(null)
  const timeRef = useRef(0)
  useEffect(() => { if (puffRef.current) writePuffs(puffRef.current, 0, speed) }, [speed])
  usePlayingFrame((_, dt) => {
    if (!speed) return
    const t = (timeRef.current += dt)
    const a = villageBusWheelSpin(speed, dt)
    if (frontRef.current) frontRef.current.rotation.x += a
    if (rearRef.current) rearRef.current.rotation.x += a
    const rig = rigRef.current
    if (rig) {
      const s = villageBusSway(t)
      rig.position.y = s.y
      rig.rotation.set(s.pitch, 0, s.roll)
    }
    // 공유 재질이지만 버스는 한 번에 한 대만 달린다.
    mats.blink.color.setScalar(villageBusBlinkOn(t) ? 1 : VILLAGE_BUS_BLINK.offLevel)
    if (puffRef.current) writePuffs(puffRef.current, t, speed)
  })
  return (
    <group name="village-bus-model">
      <group ref={rigRef} name="village-bus-rig">
        <mesh name="village-bus-body" geometry={geo.body} material={mats.body} renderOrder={2} dispose={null} />
        <mesh name="village-bus-outline" geometry={geo.bodyHull} material={mats.outline} renderOrder={1} dispose={null} />
        <mesh name="village-bus-lamps" geometry={geo.lamps} material={mats.lamp} renderOrder={2} dispose={null} />
        <mesh name="village-bus-blink" geometry={geo.blink} material={mats.blink} renderOrder={2} dispose={null} />
        <mesh name="village-bus-decals" geometry={geo.decals} material={mats.decal} renderOrder={2} dispose={null} />
      </group>
      <instancedMesh ref={puffRef} name="village-bus-exhaust" args={[geo.puff, mats.puff, VILLAGE_BUS_PUFF_COUNT]} frustumCulled={false} dispose={null} />
      <group ref={frontRef} name="village-bus-axle-front" position={[0, WR, VILLAGE_BUS_WHEELS.front.z]}>
        <mesh geometry={geo.axle} material={mats.body} renderOrder={2} dispose={null} />
      </group>
      <group ref={rearRef} name="village-bus-axle-rear" position={[0, WR, VILLAGE_BUS_WHEELS.rear.z]}>
        <mesh geometry={geo.axle} material={mats.body} renderOrder={2} dispose={null} />
      </group>
    </group>
  )
}
