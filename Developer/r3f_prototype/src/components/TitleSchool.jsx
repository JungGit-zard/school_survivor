import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// 2026-12-22 타이틀 시안 B "혼자 온 학교에 맞서는 소녀": 출연진이 실제로 올라설 수 있는 학교 건물.
// 시계탑 꼭대기·지붕·불 켜진 2층 창 6개·현관 위 발코니·교문 울타리가 각자의 자리다.
// 건물 전체 = 합친 지오메트리 1개(정점색에 달빛 명암을 미리 구움, 조명 계산 없음) + 얇은 외곽선 1개 = 드로콜 2회.
// 좌표는 타이틀 sceneRoot 안(바닥 y 0, +Z = 카메라 쪽).

export const TITLE_SCHOOL = Object.freeze({
  frontZ: -6.4,
  halfWidth: 2.46,
  roofY: 2.62,
  towerHalf: 0.6,
  towerFrontZ: -6.1,
  towerTopY: 3.3,
  balconyY: 1.06,
  balconyHalf: 0.86,
  balconyFrontZ: -5.1,
  windowXs: Object.freeze([-2.06, -1.5, -0.94, 0.94, 1.5, 2.06]),
  windowHalf: 0.235,
  windowBottom: 1.42,
  windowTop: 2.24,
  windowBackZ: -7.35,
  fenceZ: -1.9,
  fenceTop: 0.52,
  gateX: 1.02,
})
const S = TITLE_SCHOOL

const COLORS = {
  wall: 0x6a6ea6,
  tower: 0x7f82b8,
  trim: 0xc3c4e4,
  roof: 0x2b3266,
  plinth: 0x474b7d,
  glass: 0x27305f,
  lit: 0xffcf6b,
  litDeep: 0xf0a53c,
  door: 0xfff0b4,
  frame: 0xe6dcc8,
  clock: 0xfff6d8,
  ink: 0x140f26,
  hand: 0x2a1d2e,
  iron: 0x39407a,
  brick: 0x5a5488,
  lamp: 0xfff2b8,
  step: 0x8f90bd,
  tree: 0x16264a,
  snow: 0xffffff,
}
const STRING_LIGHTS = [0xffe27a, 0xff5a4a, 0x7dff8a, 0x8ac8ff]
// 면 방향별 밝기: 상자 면 순서 +x, -x, +y, -y, +z, -z. 달빛은 위에서, 현관 불빛은 앞에서.
const FACE_LIGHT = [0.62, 0.74, 1.28, 0.42, 1, 0.5]

const OUTLINE = 0.018

function paint(geometry, light, colorHex, { glow = false, fade = 1 } = {}) {
  const color = new THREE.Color(colorHex)
  const count = geometry.attributes.position.count
  const colors = new Float32Array(count * 3)
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox
  for (let i = 0; i < count; i += 1) {
    const h = max.y > min.y ? (geometry.attributes.position.getY(i) - min.y) / (max.y - min.y) : 1
    const k = (glow ? 1 : light(i)) * (fade + (1 - fade) * h)
    colors[i * 3] = Math.min(1, color.r * k)
    colors[i * 3 + 1] = Math.min(1, color.g * k)
    colors[i * 3 + 2] = Math.min(1, color.b * k)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}

// 벽돌 무늬는 벽에만: 나머지 부위의 UV는 텍스처의 순백 한 점에 모은다.
function mapUv(geometry, bricks) {
  const { position, uv, normal } = geometry.attributes
  for (let i = 0; i < uv.count; i += 1) {
    if (!bricks) { uv.setXY(i, 0.06, 0.06); continue }
    const side = Math.abs(normal.getX(i)) > 0.5
    uv.setXY(i, (side ? position.getZ(i) : position.getX(i)) * 1.25, position.getY(i) * 1.25)
  }
}

export function buildTitleSchoolGeometry({ snow = false, stringLights = false } = {}) {
  const fills = []
  const hulls = []
  const box = (x0, x1, y0, y1, z0, z1, color, { outline = true, bricks = false, ...rest } = {}) => {
    const make = (grow) => new THREE.BoxGeometry(x1 - x0 + grow * 2, y1 - y0 + grow * 2, z1 - z0 + grow * 2)
      .translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    const fill = paint(make(0), (i) => FACE_LIGHT[Math.floor(i / 4)], color, rest)
    mapUv(fill, bricks)
    fills.push(fill)
    if (outline) hulls.push(make(OUTLINE))
  }
  const both = (fn) => { fn(-1); fn(1) }
  const sideBox = (side, x0, x1, ...rest) => (side < 0 ? box(-x1, -x0, ...rest) : box(x0, x1, ...rest))
  const disc = (x, y, z, r, depth, color, outline = false) => {
    const make = (grow) => new THREE.CylinderGeometry(r + grow, r + grow, depth, r > 0.2 ? 28 : 10).rotateX(Math.PI / 2).translate(x, y, z)
    const fill = paint(make(0), () => 1, color, { glow: true })
    mapUv(fill, false)
    fills.push(fill)
    if (outline) hulls.push(make(OUTLINE))
  }
  const ball = (x, y, z, r, color, { outline = true } = {}) => {
    const make = (grow) => {
      return new THREE.SphereGeometry(r + grow, 9, 6).translate(x, y, z)
    }
    const base = make(0)
    const n = base.attributes.normal
    const fill = paint(base, (i) => 0.8 + n.getY(i) * 0.35, color)
    mapUv(fill, false)
    fills.push(fill)
    if (outline) hulls.push(make(OUTLINE))
  }

  const backZ = S.frontZ - 0.24
  // ── 본관: 2층은 창 구멍이 진짜로 뚫려 있다(기둥 + 위아래 띠). ──
  const wall = { bricks: true, outline: false }
  box(-S.halfWidth, S.halfWidth, 0, S.windowBottom, backZ, S.frontZ, COLORS.wall, { ...wall, fade: 0.72 })
  box(-S.halfWidth, S.halfWidth, S.windowTop, S.roofY, backZ, S.frontZ, COLORS.wall, wall)
  both((side) => {
    const edges = [S.towerHalf, ...S.windowXs.filter((x) => x > 0).flatMap((x) => [x - S.windowHalf, x + S.windowHalf]), S.halfWidth]
    for (let i = 0; i < edges.length; i += 2) sideBox(side, edges[i], edges[i + 1], S.windowBottom, S.windowTop, backZ, S.frontZ, COLORS.wall, wall)
  })
  // 창 안쪽: 따뜻한 불빛 벽(아래로 갈수록 진하다)
  box(-S.halfWidth, S.halfWidth, S.windowBottom - 0.1, S.windowTop + 0.05, S.windowBackZ - 0.1, S.windowBackZ, COLORS.lit, { glow: true, outline: false, fade: 0.8 })
// 외곽선: 창 구멍을 막지 않게 아래 띠·위 띠·양 끝 기둥만.
  const hull = (x0, x1, y0, y1) => hulls.push(new THREE.BoxGeometry(x1 - x0 + OUTLINE * 2, y1 - y0 + OUTLINE * 2, 0.24).translate((x0 + x1) / 2, (y0 + y1) / 2, S.frontZ - 0.14))
  hull(-S.halfWidth, S.halfWidth, 0, S.windowBottom - 0.02)
  hull(-S.halfWidth, S.halfWidth, S.windowTop + 0.02, S.roofY)
  both((side) => { const outer = side * S.halfWidth; const inner = side * (S.halfWidth - 0.1); hull(Math.min(outer, inner), Math.max(outer, inner), 0, S.roofY) })
  for (const x of S.windowXs) {
    const w = S.windowHalf
    box(x - w - 0.05, x + w + 0.05, S.windowBottom - 0.07, S.windowBottom, S.frontZ - 0.02, S.frontZ + 0.1, COLORS.trim)
    box(x - w - 0.04, x + w + 0.04, S.windowTop, S.windowTop + 0.05, S.frontZ - 0.02, S.frontZ + 0.05, COLORS.trim)
    // 1층 창(어두운 유리 — 군데군데만 불)
    const litLow = Math.abs(x) === 2.06 || x === -0.94
    box(x - w, x + w, 0.42, 0.98, S.frontZ - 0.02, S.frontZ + 0.015, litLow ? COLORS.litDeep : COLORS.glass, { glow: litLow, outline: true })
    box(x - 0.018, x + 0.018, 0.42, 0.98, S.frontZ, S.frontZ + 0.03, COLORS.ink, { outline: false })
    box(x - w - 0.05, x + w + 0.05, 0.36, 0.42, S.frontZ - 0.02, S.frontZ + 0.08, COLORS.trim)
  }
  // 층 사이 띠·주춧돌·처마
  both((side) => {
    sideBox(side, S.towerHalf, S.halfWidth + 0.03, 1.12, 1.19, S.frontZ - 0.02, S.frontZ + 0.05, COLORS.trim)
    sideBox(side, S.towerHalf, S.halfWidth + 0.03, 0, 0.2, S.frontZ - 0.02, S.frontZ + 0.06, COLORS.plinth)
    sideBox(side, S.towerHalf, S.halfWidth + 0.1, S.roofY - 0.1, S.roofY, S.frontZ - 1.2, S.frontZ + 0.14, COLORS.trim)
    sideBox(side, S.towerHalf, S.halfWidth + 0.06, S.roofY, S.roofY + 0.05, S.frontZ - 1.2, S.frontZ + 0.1, COLORS.roof)
  })

  // ── 시계탑 ──
  box(-S.towerHalf, S.towerHalf, 0, S.towerTopY, S.frontZ - 0.9, S.towerFrontZ, COLORS.tower, { bricks: true, fade: 0.78 })
  both((side) => sideBox(side, S.towerHalf - 0.1, S.towerHalf + 0.02, 0, S.towerTopY - 0.1, S.towerFrontZ - 0.05, S.towerFrontZ + 0.035, COLORS.trim, { fade: 0.7 }))
  box(-S.towerHalf - 0.12, S.towerHalf + 0.12, S.towerTopY - 0.1, S.towerTopY, S.frontZ - 1, S.towerFrontZ + 0.14, COLORS.trim)
  box(-S.towerHalf - 0.06, S.towerHalf + 0.06, S.towerTopY, S.towerTopY + 0.05, S.frontZ - 1, S.towerFrontZ + 0.1, COLORS.roof)
  // 시계: 3시 30분(탈출구가 열리는 3분 30초)
  const clockY = 2.86
  const clockZ = S.towerFrontZ + 0.02
  disc(0, clockY, clockZ, 0.33, 0.06, COLORS.hand, true)
  disc(0, clockY, clockZ + 0.02, 0.285, 0.06, COLORS.clock)
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2
    const r = 0.235
    const len = i % 3 === 0 ? 0.028 : 0.014
    box(Math.sin(a) * r - len, Math.sin(a) * r + len, clockY + Math.cos(a) * r - len, clockY + Math.cos(a) * r + len, clockZ + 0.05, clockZ + 0.06, COLORS.hand, { outline: false })
  }
  const hand = (angle, length, width) => {
    const g = new THREE.BoxGeometry(width, length, 0.02).translate(0, length / 2 - 0.02, 0).rotateZ(-angle).translate(0, clockY, clockZ + 0.07)
    paint(g, () => 1, COLORS.hand, { glow: true })
    mapUv(g, false)
    fills.push(g)
  }
  hand(Math.PI, 0.23, 0.032)
  hand((3.5 / 12) * Math.PI * 2, 0.16, 0.045)

  // ── 발코니(현관 위): 불 켜진 문 앞, 낮은 난간 ──
  box(-0.44, 0.44, S.balconyY, 2.42, S.towerFrontZ, S.towerFrontZ + 0.03, COLORS.trim)
  box(-0.37, 0.37, S.balconyY, 2.35, S.towerFrontZ + 0.02, S.towerFrontZ + 0.045, COLORS.lit, { glow: true, outline: false, fade: 0.82 })
  box(-S.balconyHalf, S.balconyHalf, S.balconyY - 0.13, S.balconyY, S.towerFrontZ, S.balconyFrontZ, COLORS.trim)
  const railTop = S.balconyY + 0.24
  box(-S.balconyHalf, S.balconyHalf, railTop, railTop + 0.05, S.balconyFrontZ - 0.09, S.balconyFrontZ - 0.02, COLORS.trim)
  for (let i = 0; i <= 8; i += 1) {
    const x = -S.balconyHalf + 0.03 + (i / 8) * (S.balconyHalf * 2 - 0.06)
    box(x - 0.022, x + 0.022, S.balconyY, railTop, S.balconyFrontZ - 0.08, S.balconyFrontZ - 0.03, COLORS.trim)
  }
  both((side) => sideBox(side, S.balconyHalf - 0.06, S.balconyHalf, railTop, railTop + 0.05, S.towerFrontZ, S.balconyFrontZ - 0.05, COLORS.trim))

  // ── 현관: 활짝 열린 밝은 문 + 계단 ──
  box(-0.56, 0.56, 0, 0.9, S.towerFrontZ, S.towerFrontZ + 0.05, COLORS.frame)
  box(-0.47, 0.47, 0.1, 0.84, S.towerFrontZ + 0.03, S.towerFrontZ + 0.07, COLORS.door, { glow: true, outline: false })
  both((side) => sideBox(side, 0.47, 0.6, 0.12, 0.84, S.towerFrontZ + 0.02, S.towerFrontZ + 0.42, 0xa86a3c))
  for (let i = 0; i < 3; i += 1) box(-0.74 - i * 0.07, 0.74 + i * 0.07, 0, 0.15 - i * 0.05, S.towerFrontZ, S.towerFrontZ + 0.45 + i * 0.16, COLORS.step)

  // ── 교문 울타리: 낮은 벽돌담 + 쇠창살, 기둥 위 등불 ──
  both((side) => {
    sideBox(side, S.gateX + 0.1, 3.9, 0, 0.2, S.fenceZ - 0.07, S.fenceZ + 0.07, COLORS.brick, { bricks: true })
    sideBox(side, S.gateX + 0.1, 3.9, S.fenceTop - 0.09, S.fenceTop - 0.04, S.fenceZ - 0.025, S.fenceZ + 0.025, COLORS.iron)
    for (let x = S.gateX + 0.22; x < 3.9; x += 0.17) sideBox(side, x - 0.02, x + 0.02, 0.2, S.fenceTop, S.fenceZ - 0.02, S.fenceZ + 0.02, COLORS.iron)
    sideBox(side, S.gateX - 0.12, S.gateX + 0.12, 0, 0.58, S.fenceZ - 0.12, S.fenceZ + 0.12, COLORS.tower, { bricks: true })
    sideBox(side, S.gateX - 0.16, S.gateX + 0.16, 0.58, 0.65, S.fenceZ - 0.16, S.fenceZ + 0.16, COLORS.trim)
    disc(side * S.gateX, 0.75, S.fenceZ, 0.095, 0.16, COLORS.lamp, true)
  })

  // ── 건물 옆 나무(PC·짧은 폰의 넓은 화면에서만 보인다) ──
  both((side) => {
    ball(side * 3.05, 1.0, -7, 0.75, COLORS.tree)
    ball(side * 3.6, 1.5, -7.4, 0.9, COLORS.tree)
    ball(side * 2.9, 0.35, -6.3, 0.42, COLORS.tree)
  })

  if (snow) {
    // 눈(순백, 2월 20일까지): 처마·탑·난간·담 위에 얹힌 두께.
    const cap = { glow: true, outline: false }
    both((side) => {
      sideBox(side, S.towerHalf + 0.12, S.halfWidth + 0.1, S.roofY - 0.035, S.roofY + 0.07, S.frontZ + 0.08, S.frontZ + 0.17, COLORS.snow, cap)
      sideBox(side, S.gateX - 0.15, S.gateX + 0.15, 0.64, 0.685, S.fenceZ - 0.15, S.fenceZ + 0.165, COLORS.snow, cap)
      sideBox(side, S.gateX + 0.12, 3.9, 0.19, 0.235, S.fenceZ - 0.05, S.fenceZ + 0.085, COLORS.snow, cap)
    })
    box(-S.towerHalf - 0.12, S.towerHalf + 0.12, S.towerTopY - 0.03, S.towerTopY + 0.06, S.towerFrontZ + 0.09, S.towerFrontZ + 0.17, COLORS.snow, cap)
    box(-S.balconyHalf, S.balconyHalf, railTop + 0.045, railTop + 0.075, S.balconyFrontZ - 0.09, S.balconyFrontZ - 0.01, COLORS.snow, cap)
    for (const x of S.windowXs) box(x - S.windowHalf - 0.05, x + S.windowHalf + 0.05, S.windowBottom - 0.02, S.windowBottom + 0.02, S.frontZ + 0.03, S.frontZ + 0.115, COLORS.snow, cap)
  }
  if (stringLights) {
    both((side) => {
      for (let i = 0; i < 9; i += 1) {
        const x = S.towerHalf + 0.16 + i * 0.215
        disc(side * x, S.roofY - 0.16 - (i % 2 ? 0.035 : 0), S.frontZ + 0.15, 0.036, 0.04, STRING_LIGHTS[(i + (side > 0 ? 2 : 0)) % 4])
      }
    })
  }

  const strip = (g) => { const out = g.index ? g.toNonIndexed() : g; for (const name of Object.keys(out.attributes)) if (name !== 'position') out.deleteAttribute(name); return out }
  const fill = mergeGeometries(fills.map((g) => (g.index ? g.toNonIndexed() : g)))
  const outline = mergeGeometries(hulls.map(strip))
  return { fill, outline }
}

// 벽돌: 거의 흰 바탕에 옅은 줄눈·얼룩. 정점색에 곱해진다.
function createBrickTexture() {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (!ctx?.fillRect) return null
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 128, 128)
  const rows = 8
  const h = 128 / rows
  for (let r = 0; r < rows; r += 1) {
    for (let c = -1; c < 4; c += 1) {
      const x = c * 32 + (r % 2 ? 16 : 0)
      // 왼쪽 아래 한 장(UV 0.06, 0.06)은 순백으로 비워 둔다 — 벽돌 아닌 부위가 쓰는 점이다.
      const keep = r === rows - 1 && x < 16 && x + 32 > 0
      const v = keep ? 255 : 226 + ((r * 37 + c * 53 + 200) % 5) * 7
      ctx.fillStyle = `rgb(${v},${v},${v})`
      ctx.fillRect(x + 1, r * h + 1, 30, h - 2)
      ctx.fillStyle = 'rgba(40,36,80,0.34)'
      ctx.fillRect(x, r * h, 32, 1.4)
      ctx.fillRect(x, r * h, 1.4, h)
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

const disableRaycast = () => null

export default function TitleSchool({ snow = false, stringLights = false }) {
  const built = useMemo(() => buildTitleSchoolGeometry({ snow, stringLights }), [snow, stringLights])
  const materials = useMemo(() => ({
    fill: new THREE.MeshBasicMaterial({ map: createBrickTexture(), vertexColors: true, toneMapped: false, fog: false }),
    outline: new THREE.MeshBasicMaterial({ color: COLORS.ink, side: THREE.BackSide }),
  }), [])
  useEffect(() => () => { built.fill.dispose(); built.outline.dispose() }, [built])
  useEffect(() => () => {
    materials.fill.map?.dispose()
    materials.fill.dispose()
    materials.outline.dispose()
  }, [materials])
  return (
    <group name="title-school">
      <mesh geometry={built.fill} material={materials.fill} raycast={disableRaycast} />
      <mesh geometry={built.outline} material={materials.outline} raycast={disableRaycast} />
    </group>
  )
}
