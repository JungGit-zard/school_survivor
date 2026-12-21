// 학교 복도 양쪽 벽 한 벌(지오메트리 1개, 드로우콜 1개). 색은 정점 색에 면 음영까지 구워 넣는다 — 조명·텍스처·매 프레임 작업 없음.
// 벽면은 맵 경계선(|x| = halfX)에 선다. 안쪽으로 나온 두께는 문틀과 같은 0.12 이하이고, 매다는 반 팻말만 머리 위(y ≥ 1.8)로 나온다.
// 충돌체는 없다: 맵 경계가 이미 막는 자리다. 스테이지 데이터 roomWalls: 'schoolCorridor'가 고른다.
import * as THREE from 'three'
import { getLambertShade } from './stageFloorLightBake.js'

export const CORRIDOR_WALL = Object.freeze({ height: 2.5, thickness: 0.4, reachMax: 0.12, signMinY: 1.8 })
const SHADE_GAIN = 1.35 // 해를 비껴 보는 옆면이라 바닥 음영 그대로면 탁하다

const C = Object.freeze({
  skirting: '#4B3A30', mint: '#A9CDB8', cream: '#EFEBDD', rail: '#C9BFA6', cap: '#D9D5C8', pilaster: '#9CC59F',
  wood: '#8A5632', woodDark: '#6B4126', frost: '#E4EEE8', frostDim: '#C3D2CB', cell: '#3E2A1E',
  sign: '#1F7A72', signRim: '#F2EFE2', board: '#4E8A68', hydrant: '#C6402F', steel: '#C2C8C6', steelDark: '#7D8785', paper: '#F7F3E4',
})
const SHOES = ['#F2EEE2', '#D8A548', null, '#7FA58C', '#C76B55', '#F2EEE2', '#5D5A57', null]

// 창가(왼쪽)와 교실 쪽(오른쪽). z는 가운데 자리. 열린 문 네 개(Stage2CorridorDecor CORRIDOR_DOORS) 자리는 비워 둔다.
export const SCHOOL_CORRIDOR_LAYOUT = Object.freeze({
  left: Object.freeze({
    window: Object.freeze([-17.4, -14.2, -7.8, -4.6, -1.4, 1.8, 8.2, 11.4, 14.6, 17.8]),
    pilaster: Object.freeze([-15.8, -9.4, -6.2, -3, 0.2, 3.4, 6.6, 9.8, 13, 16.2]),
    sign: Object.freeze([[-11.9, 6], [4.1, 5]]),
  }),
  right: Object.freeze({
    slide: Object.freeze([-14.2, 1.8, 17]),
    highWindow: Object.freeze([-17.2, -10.6, -2.6, 5.2, 8.6, 14.6]),
    rack: Object.freeze([-17.2, -10.6, -2.6, 5.2, 14.6]),
    board: Object.freeze([8.6]),
    hydrant: Object.freeze([-8.2, 10.4]),
    fountain: Object.freeze([-4.4]),
    pilaster: Object.freeze([-15.8, -12.4, -8.9, -0.6, 3.6, 6.9, 13.3]),
    sign: Object.freeze([[-15.4, 1], [-6.9, 2], [0.6, 3], [11.1, 4], [15.8, 5]]),
  }),
})

// 3×5 점 숫자(팻말 글씨)
const DIGITS = { 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001', 5: '111100111001111', 6: '111100111101111', '-': '000000111000000' }

const _shade = new THREE.Color()
const _tint = new THREE.Color()

export function buildSchoolCorridorWalls({ halfX, halfZ, stageId = null, layout = SCHOOL_CORRIDOR_LAYOUT }) {
  const position = []
  const normal = []
  const color = []
  const index = []
  // 네 점은 앞에서 볼 때 반시계 방향.
  const quad = (pts, hex) => {
    const a = new THREE.Vector3(...pts[0])
    const n = new THREE.Vector3(...pts[1]).sub(a).cross(new THREE.Vector3(...pts[2]).sub(a)).normalize()
    getLambertShade(stageId, [n.x, n.y, n.z], _shade)
    _tint.set(hex).multiplyScalar(SHADE_GAIN)
    const start = position.length / 3
    for (const p of pts) {
      position.push(...p)
      normal.push(n.x, n.y, n.z)
      color.push(_tint.r * _shade.r, _tint.g * _shade.g, _tint.b * _shade.b)
    }
    index.push(start, start + 1, start + 2)
    if (pts.length === 4) index.push(start, start + 2, start + 3)
  }

  for (const side of [-1, 1]) {
    const L = side < 0 ? layout.left : layout.right
    // 벽에서 안쪽으로 out만큼 나온 상자. 보이는 면만 만든다: 통로 쪽 앞면, 윗면, 남쪽·북쪽 옆면.
    const box = (z0, z1, y0, y1, out, hex, back = 0) => {
      const f = side * (halfX - out)
      const b = side * (halfX - back)
      const flip = (pts) => (side > 0 ? pts : [...pts].reverse())
      quad(flip([[f, y0, z0], [f, y0, z1], [f, y1, z1], [f, y1, z0]]), hex)
      quad(flip([[f, y1, z0], [f, y1, z1], [b, y1, z1], [b, y1, z0]]), hex)
      quad(flip([[f, y0, z1], [b, y0, z1], [b, y1, z1], [f, y1, z1]]), hex)
      quad(flip([[b, y0, z0], [f, y0, z0], [f, y1, z0], [b, y1, z0]]), hex)
    }
    const H = CORRIDOR_WALL.height
    const back = -CORRIDOR_WALL.thickness
    // 벽 바탕: 어두운 갈색 걸레받이 · 옅은 민트 아랫벽 · 크림 윗벽
    box(-halfZ, halfZ, 0, 0.24, 0.05, C.skirting)
    box(-halfZ, halfZ, 0.24, 1.08, 0, C.mint, back)
    box(-halfZ, halfZ, 1.08, 1.14, 0.03, C.rail)
    box(-halfZ, halfZ, 1.14, H, 0, C.cream, back)
    box(-halfZ, halfZ, H - 0.1, H, 0.03, C.pilaster, back)

    for (const z of L.pilaster ?? []) {
      box(z - 0.22, z + 0.22, 0.24, H, 0.1, C.pilaster)
      box(z - 0.24, z + 0.24, 0, 0.24, 0.12, C.skirting)
    }
    // 갈색 나무 창틀 + 간유리. cols × rows 칸, 살대는 앞으로 나온다.
    const windowAt = (z, w, y0, y1, cols, rows, glass) => {
      box(z - w / 2, z + w / 2, y0, y1, 0.02, glass)
      for (let i = 0; i <= cols; i += 1) { const c = z - w / 2 + (w * i) / cols; box(c - 0.045, c + 0.045, y0 - 0.05, y1 + 0.05, 0.07, C.wood) }
      for (let i = 0; i <= rows; i += 1) { const c = y0 + (y1 - y0) * (rows === 2 ? [0, 0.66, 1][i] : i / rows); box(z - w / 2, z + w / 2, c - 0.045, c + 0.045, 0.06, C.wood) }
    }
    for (const z of L.window ?? []) {
      windowAt(z, 2.3, 1.12, 2.28, 4, 2, C.frost)
      box(z - 1.28, z + 1.28, 1.02, 1.1, 0.12, C.cap)
    }
    for (const z of L.highWindow ?? []) windowAt(z, 2, 1.5, 2.28, 3, 1, C.frostDim)
    // 두 짝 나무 미닫이문: 위 간유리 두 칸, 아래 나무판
    for (const z of L.slide ?? []) {
      box(z - 1, z + 1, 0, 2.2, 0.06, C.woodDark)
      for (const [k, out] of [[-1, 0.1], [1, 0.08]]) {
        const c = z + k * 0.46
        box(c - 0.44, c + 0.44, 0.05, 2.08, out, C.wood)
        box(c - 0.32, c + 0.32, 1.12, 1.94, out + 0.01, C.frostDim)
        box(c - 0.025, c + 0.025, 1.12, 1.94, out + 0.02, C.wood)
        box(c - 0.32, c + 0.32, 0.22, 0.94, out + 0.01, C.woodDark)
      }
    }
    // 벽에 짜 넣은 나무 신발장: 세 단, 칸마다 신발 한 켤레
    for (const [r, z] of (L.rack ?? []).entries()) {
      box(z - 1.05, z + 1.05, 0.06, 1.18, 0.05, C.wood)
      box(z - 1.1, z + 1.1, 1.16, 1.24, 0.12, C.wood)
      for (let row = 0; row < 3; row += 1) {
        for (let col = 0; col < 5; col += 1) {
          const z0 = z - 1 + col * 0.4
          const y0 = 0.14 + row * 0.345
          box(z0 + 0.03, z0 + 0.37, y0, y0 + 0.28, 0.06, C.cell)
          const shoe = SHOES[(r * 3 + row * 5 + col) % SHOES.length]
          if (shoe) for (const k of [0.07, 0.21]) box(z0 + k, z0 + k + 0.11, y0, y0 + 0.11, 0.11, shoe)
        }
      }
    }
    for (const z of L.board ?? []) {
      box(z - 1.05, z + 1.05, 0.5, 1.42, 0.05, C.wood)
      box(z - 0.97, z + 0.97, 0.57, 1.35, 0.06, C.board)
      for (const [dz, y, hex] of [[-0.7, 0.85, C.paper], [-0.25, 0.72, '#F0C9B4'], [0.2, 0.9, C.paper], [0.62, 0.74, '#F1DD9A']]) box(z + dz - 0.16, z + dz + 0.16, y, y + 0.4, 0.075, hex)
    }
    for (const z of L.hydrant ?? []) {
      box(z - 0.42, z + 0.42, 0.3, 1.5, 0.1, C.hydrant)
      box(z - 0.33, z + 0.33, 0.38, 1.02, 0.115, C.steel)
      box(z - 0.09, z + 0.09, 1.2, 1.38, 0.12, C.paper)
    }
    for (const z of L.fountain ?? []) {
      box(z - 0.8, z + 0.8, 0, 0.86, 0.1, C.steel)
      box(z - 0.72, z + 0.72, 0.86, 0.9, 0.12, C.steelDark)
      for (const k of [-0.45, 0, 0.45]) box(z + k - 0.035, z + k + 0.035, 0.9, 1.1, 0.12, C.steelDark)
    }
    // 매다는 타원 반 팻말: 통로를 따라 걷는 사람(남쪽 카메라)을 본다. 위쪽을 조금 뒤로 젖혀 글씨가 읽힌다.
    for (const [z, n] of L.sign ?? []) {
      const cx = side * (halfX - 0.5)
      const cy = 2.08
      const at = (u, v, lift = 0) => [cx + u, cy + v * 0.85 + lift * 0.53, z - v * 0.53 + lift * 0.85]
      const ring = (rx, ry, lift, hex) => {
        const n16 = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2)
        for (let i = 0; i < 16; i += 1) {
          const [a, b] = [n16[i], n16[(i + 1) % 16]]
          quad([at(0, 0, lift), at(Math.cos(a) * rx, Math.sin(a) * ry, lift), at(Math.cos(b) * rx, Math.sin(b) * ry, lift)], hex)
        }
      }
      ring(0.47, 0.27, 0, C.signRim)
      ring(0.43, 0.23, 0.01, C.sign)
      const p = 0.055
      for (const [i, ch] of ['2', '-', String(n)].entries()) {
        for (let k = 0; k < 15; k += 1) {
          if (DIGITS[ch][k] !== '1') continue
          const u = (i - 1) * 0.225 + ((k % 3) - 1.5) * p
          const v = (2.5 - Math.floor(k / 3)) * p
          quad([at(u, v - p, 0.02), at(u + p, v - p, 0.02), at(u + p, v, 0.02), at(u, v, 0.02)], C.signRim)
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  geometry.setIndex(index)
  geometry.computeBoundingSphere()
  return geometry
}
