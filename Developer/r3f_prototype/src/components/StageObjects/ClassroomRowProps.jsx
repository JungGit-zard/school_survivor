// Stage 1 교실의 줄 맞춘 책걸상과 교탁(2026-12-22 — 실제 한국 교실 사진 기준).
// 책상+의자 한 벌이 한 덩어리다: 콜라이더도 한 상자라 책상과 의자 사이에 끼일 틈이 없다(stageObjectColliders.js).
// 로컬 -Z가 칠판 쪽(책상), +Z가 카메라 쪽(의자 등받이). 모든 변형은 같은 1.1 × 1.2 발자국 안에 들어간다.
// 타이틀이 쓰는 ClassroomDesk / ClassroomChair는 건드리지 않는다.
import {
  getBackgroundPropOutlineScale,
  getStagePropDepthWritingToonMaterial,
  getStagePropOutlineMaterial,
  getStagePropOutlineUserData,
  STAGE_PROP_SHARED_OUTLINE_RENDERING,
  STAGE_PROP_SHARED_SURFACE_RENDERING,
  STAGE_PROP_UNIT_BOX_GEOMETRY,
} from './propRendering.js'
import StudioTunedGroup from '../StudioTunedGroup.jsx'

const TOP = 0xcf9a5e // 밝은 황갈색 상판
const EDGE = 0x4a3322 // 상판의 가는 짙은 테두리
const STEEL = 0xa9afb0
const SHELF = 0x767c7e
const SEAT = 0x8e5a34 // 성형 합판 갈색
const SEAT_LIGHT = 0xa26c42

// 카메라는 늘 남쪽 위에서 본다 — 상판과 앉는 판에 가려 안 보이는 부품(의자 앞다리 등)은 만들지 않는다.
// 파츠 = [위치, 크기, 색, 외곽선?, 회전?]
const DESK = [
  [[0, 0.6, -0.24], [1.08, 0.05, 0.68], EDGE, true],
  [[0, 0.63, -0.24], [1.02, 0.03, 0.62], TOP],
  [[0, 0.51, -0.26], [0.86, 0.12, 0.5], SHELF],
  ...[-0.46, 0.46].flatMap((x) => [
    [[x, 0.3, -0.24], [0.06, 0.56, 0.07], STEEL, true],
    [[x, 0.035, -0.24], [0.07, 0.07, 0.64], STEEL],
  ]),
]
const CHAIR = [
  [[0, 0.38, 0.28], [0.56, 0.05, 0.42], SEAT, true],
  [[0, 0.7, 0.53], [0.58, 0.24, 0.05], SEAT, true],
  ...[-0.24, 0.24].flatMap((x) => [
    [[x, 0.42, 0.51], [0.045, 0.8, 0.045], STEEL, true],
    [[x, 0.03, 0.31], [0.05, 0.05, 0.42], STEEL],
  ]),
]
const move = (parts, [dx, dy, dz]) => parts.map(([[x, y, z], ...rest]) => [[x + dx, y + dy, z + dz], ...rest])

const NOTEBOOK = [
  [[-0.2, 0.655, -0.22], [0.3, 0.02, 0.36], 0xf4efe0, false, [0, 0.12, 0]],
  [[0.12, 0.655, -0.16], [0.03, 0.025, 0.26], 0xe0ac2f, false, [0, -0.5, 0]],
]
const BOOKS = [
  [[0.26, 0.67, -0.32], [0.34, 0.06, 0.26], 0x4f7f5f, true, [0, 0.2, 0]],
  [[0.24, 0.72, -0.32], [0.3, 0.05, 0.24], 0xb5573e, false, [0, -0.1, 0]],
]
const BAG = [[[0.5, 0.36, 0.0], [0.1, 0.32, 0.3], 0x6b5a78, true]]

// 넘어진 책상: 상판이 카메라 쪽으로 서고 다리가 뒤로 눕는다. 의자는 그 앞에 뒤로 넘어졌다(등받이가 바닥, 앉는 판이 선다).
const TOPPLED = [
  [[0, 0.36, 0.02], [1.08, 0.68, 0.05], EDGE, true],
  [[0, 0.36, 0.05], [1.02, 0.62, 0.03], TOP],
  [[0, 0.34, -0.09], [0.86, 0.5, 0.12], SHELF],
  ...[-0.46, 0.46].flatMap((x) => [
    [[x, 0.36, -0.28], [0.06, 0.07, 0.54], STEEL, true],
    [[x, 0.36, -0.55], [0.07, 0.64, 0.07], STEEL, true],
  ]),
  [[0.12, 0.27, 0.2], [0.54, 0.42, 0.05], SEAT, true],
  [[0.12, 0.05, 0.47], [0.56, 0.05, 0.22], SEAT_LIGHT, true],
  ...[-0.12, 0.36].map((x) => [[x, 0.05, 0.32], [0.045, 0.045, 0.5], STEEL, true]),
  ...[-0.12, 0.36].map((x) => [[x, 0.46, 0.24], [0.045, 0.045, 0.1], STEEL]),
]

export const CLASSROOM_SEAT_FOOTPRINT = Object.freeze({ width: 1.1, depth: 1.2, height: 0.84 })
export const CLASSROOM_SEAT_VARIANTS = Object.freeze({
  tidy: [...DESK, ...CHAIR],
  notebook: [...DESK, ...CHAIR, ...NOTEBOOK],
  books: [...DESK, ...CHAIR, ...BOOKS],
  bag: [...DESK, ...move(CHAIR, [-0.1, 0, 0]), ...BAG, NOTEBOOK[0]],
  toppled: TOPPLED,
})

const WOOD = 0x9a6236
const WOOD_LIGHT = 0xc08a52
export const TEACHER_PODIUM_FOOTPRINT = Object.freeze({ width: 1.6, depth: 0.8, height: 1.0 })
const PODIUM = [
  [[0, 0.44, 0], [1.4, 0.88, 0.66], WOOD, true],
  [[0, 0.92, 0], [1.58, 0.07, 0.78], EDGE, true],
  [[0, 0.96, 0], [1.5, 0.03, 0.7], WOOD_LIGHT],
  [[0, 0.46, 0.335], [1.16, 0.6, 0.03], WOOD_LIGHT],
  [[0, 0.46, 0.355], [1.04, 0.48, 0.02], WOOD],
  [[0, 0.05, 0], [1.46, 0.1, 0.7], EDGE, true],
  [[-0.32, 0.995, 0.02], [0.42, 0.04, 0.32], 0x35503f, true, [0, 0.12, 0]],
  [[0.36, 0.995, 0.06], [0.3, 0.05, 0.14], 0xf4efe0, false, [0, -0.25, 0]],
]

function Parts({ parts }) {
  const outline = getStagePropOutlineMaterial(0.9, 0x24170f)
  return parts.map(([position, scale, color, hull = false, rotation = [0, 0, 0]], index) => (
    <group key={index} position={position} rotation={rotation}>
      <mesh {...STAGE_PROP_SHARED_SURFACE_RENDERING} scale={scale} material={getStagePropDepthWritingToonMaterial(color, 0.05)} geometry={STAGE_PROP_UNIT_BOX_GEOMETRY} />
      {hull && <mesh {...STAGE_PROP_SHARED_OUTLINE_RENDERING} userData={getStagePropOutlineUserData()} scale={getBackgroundPropOutlineScale(scale)} material={outline} geometry={STAGE_PROP_UNIT_BOX_GEOMETRY} />}
    </group>
  ))
}

export function ClassroomSeat({ variant = 'tidy', ...props }) {
  return (
    <group {...props}>
      <StudioTunedGroup itemId="stage-object-classroom-seat">
        <group><Parts parts={CLASSROOM_SEAT_VARIANTS[variant] ?? CLASSROOM_SEAT_VARIANTS.tidy} /></group>
      </StudioTunedGroup>
    </group>
  )
}

export function TeacherPodium(props) {
  return (
    <group {...props}>
      <StudioTunedGroup itemId="stage-object-teacher-podium">
        <group><Parts parts={PODIUM} /></group>
      </StudioTunedGroup>
    </group>
  )
}
