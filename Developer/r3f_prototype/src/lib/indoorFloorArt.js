// Stage 1~5 바닥 색 구역·페인트 라인·데칼의 배치 정본.
// 스테이지마다 구역 메시 1개(불투명)와 데칼 메시 1개만 만든다. 그림은 다섯 스테이지가 나눠 쓰는 아틀라스 한 장
// (scripts/generate_indoor_floor_art.py)이고 색은 정점 색으로 입힌다. 진입 때 한 번 만들고 매 프레임 작업이 없다.
// 비주얼 전용이다 — 콜라이더·스폰·경고 판정과 무관하다. 물체 그림자는 여기서 그리지 않는다.
import * as THREE from 'three'
import { getStageBounds } from './stageConfig.js'

export const FLOOR_PATTERN = Object.freeze({ tile: 0, parquet: 1, carpet: 2, plain: 3, stripe: 4, hazard: 5, plate: 6, boards: 7 })
export const FLOOR_DECAL = Object.freeze({
  A: 10, B: 11, C: 12, plus: 13, equals: 14, minus: 15, arrow: 16, feet: 17, star: 18, sun: 19, flower: 20, splat: 21,
  crack: 22, heart: 23, drain: 24, cutlery: 25, ball: 26, scuff: 27, house: 28, crest: 29, coffee: 30,
})

// 구역은 바닥(y=0) 바로 위, 겹치는 순서대로 층을 올린다. 모든 층은 화학 웅덩이(0.025↑)와 보스 경고(0.043↑)보다 낮다.
export const FLOOR_ART_LAYER_Y = Object.freeze([0.004, 0.007, 0.01, 0.0125])
export const FLOOR_ART_DECAL_Y = 0.018

const ATLAS = 1024
const PATTERN_CELL = 256
const PATTERN_PAD = 12
const PATTERN_CORE = PATTERN_CELL - PATTERN_PAD * 2
const DECAL_CELL = 128
const _color = new THREE.Color()

function createBuffer() {
  return { position: [], normal: [], floorUv: [], atlasUv: [], color: [], index: [] }
}

function pushVertex(buffer, floor, x, y, z, u, v, rgb, alpha) {
  buffer.position.push(x, y, z)
  buffer.normal.push(0, 1, 0)
  // FloorPlane과 같은 월드→UV 식이라 바닥 lightMap(색 구역·접지 음영)을 그대로 받는다.
  buffer.floorUv.push((x + floor.width / 2) / floor.width, (floor.depth / 2 - z) / floor.depth)
  buffer.atlasUv.push(u, v)
  buffer.color.push(rgb[0], rgb[1], rgb[2])
  if (alpha !== null) buffer.color.push(alpha)
}

function rgbOf(hex) {
  _color.set(hex) // 16진 sRGB → 선형 작업 색
  return [_color.r, _color.g, _color.b]
}

// 네 점은 위에서 볼 때 [북서, 북동, 남동, 남서](−Z가 북). 감기는 위(+Y)를 향한다.
function pushQuad(buffer, floor, points, uvs, y, rgb, alpha = null) {
  const start = buffer.position.length / 3
  for (let i = 0; i < 4; i += 1) pushVertex(buffer, floor, points[i][0], y, points[i][1], uvs[i][0], uvs[i][1], rgb, alpha)
  buffer.index.push(start, start + 3, start + 2, start, start + 2, start + 1)
}

function patternUv(pattern, fx, fz) {
  const px = (pattern % 4) * PATTERN_CELL + PATTERN_PAD + fx * PATTERN_CORE
  const py = Math.floor(pattern / 4) * PATTERN_CELL + PATTERN_PAD + fz * PATTERN_CORE
  return [px / ATLAS, 1 - py / ATLAS]
}

// rect = [x0, z0, x1, z1]. cell 간격으로 잘라 무늬를 반복한다. tint2가 있으면 칸마다 번갈아 칠한다.
function pushZone(buffer, floor, { rect: [x0, z0, x1, z1], pattern = 'plain', cell = 0, tint, tint2 = tint, layer = 0 }) {
  const id = FLOOR_PATTERN[pattern]
  const y = FLOOR_ART_LAYER_Y[layer]
  const stepX = cell || x1 - x0
  const stepZ = cell || z1 - z0
  const colors = [rgbOf(tint), rgbOf(tint2)]
  for (let row = 0; z0 + row * stepZ < z1 - 1e-6; row += 1) {
    const az = z0 + row * stepZ
    const bz = Math.min(az + stepZ, z1)
    for (let col = 0; x0 + col * stepX < x1 - 1e-6; col += 1) {
      const ax = x0 + col * stepX
      const bx = Math.min(ax + stepX, x1)
      const fx = (bx - ax) / stepX
      const fz = (bz - az) / stepZ
      pushQuad(
        buffer, floor, [[ax, az], [bx, az], [bx, bz], [ax, bz]],
        [patternUv(id, 0, 0), patternUv(id, fx, 0), patternUv(id, fx, fz), patternUv(id, 0, fz)],
        y, colors[(row + col) % 2],
      )
    }
  }
}

// 테두리만 그린 사각형(안쪽으로 width).
function pushFrame(buffer, floor, { rect: [x0, z0, x1, z1], width, tint, layer = 0, pattern = 'plain', cell = 0 }) {
  for (const rect of [[x0, z0, x1, z0 + width], [x0, z1 - width, x1, z1], [x0, z0 + width, x0 + width, z1 - width], [x1 - width, z0 + width, x1, z1 - width]]) {
    pushZone(buffer, floor, { rect, tint, layer, pattern, cell })
  }
}

// 원호 띠. inner 0이면 부채꼴(채움). 각도는 라디안, 0 = +X, PI/2 = +Z.
function pushArc(buffer, floor, { center: [cx, cz], inner, outer, from = 0, to = Math.PI * 2, tint, layer = 0, segments = 24 }) {
  const y = FLOOR_ART_LAYER_Y[layer]
  const rgb = rgbOf(tint)
  const uv = patternUv(FLOOR_PATTERN.plain, 0.5, 0.5)
  for (let i = 0; i < segments; i += 1) {
    const a = from + ((to - from) * i) / segments
    const b = from + ((to - from) * (i + 1)) / segments
    const at = (angle, r) => [cx + Math.cos(angle) * r, cz + Math.sin(angle) * r]
    pushQuad(buffer, floor, [at(a, inner), at(a, outer), at(b, outer), at(b, inner)], [uv, uv, uv, uv], y, rgb)
  }
}

// decal = [이름 또는 숫자 0~9, x, z, 크기, 색, 불투명도, 회전(라디안)]
function pushDecal(buffer, floor, [name, x, z, size, tint, alpha = 1, rot = 0]) {
  const id = typeof name === 'number' ? name : FLOOR_DECAL[name]
  const u0 = ((id % 8) * DECAL_CELL + 1) / ATLAS
  const v0 = (512 + Math.floor(id / 8) * DECAL_CELL + 1) / ATLAS
  const s = (DECAL_CELL - 2) / ATLAS
  const c = Math.cos(rot) * size / 2
  const k = Math.sin(rot) * size / 2
  const at = (sx, sz) => [x + sx * c - sz * k, z + sx * k + sz * c]
  pushQuad(
    buffer, floor, [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)],
    [[u0, 1 - v0], [u0 + s, 1 - v0], [u0 + s, 1 - v0 - s], [u0, 1 - v0 - s]],
    FLOOR_ART_DECAL_Y, rgbOf(tint), alpha,
  )
}

const B = (stageId) => getStageBounds(stageId)
const mirrorX = (rect) => [rect, [-rect[2], rect[1], -rect[0], rect[3]]]

// 러그 바탕은 크림색이다 — 특수 좀비의 파랑·보라·빨강 발밑 고리가 모두 잘 보여야 한다.
// ── Stage 1 교실: 밝은 꿀색 마루 + 파란 교단 + 놀이 러그 + 양옆 쪽마루 + 뒤쪽 살구색 타일 ──────────────
function classroom() {
  const { halfX, halfZ } = B('stage1')
  const zones = [
    { rect: [-halfX, -halfZ, halfX, -6.6], pattern: 'tile', cell: 1.6, tint: '#5A99CA', tint2: '#6AA7D4' },
    { rect: [-halfX, -6.9, halfX, -6.6], tint: '#F6EBD0', layer: 1 },
    { rect: [-halfX, -6.6, halfX, -6.42], tint: '#8A5630' },
    ...mirrorX([4.9, -6.42, halfX, 6.8]).map((rect) => ({ rect, pattern: 'parquet', cell: 1.7, tint: '#EBC68C', tint2: '#E0B676' })),
    ...mirrorX([4.78, -6.42, 4.9, 6.8]).map((rect) => ({ rect, tint: '#9C6436' })),
    { rect: [-halfX, 6.8, halfX, halfZ], pattern: 'tile', cell: 1.6, tint: '#E0906F', tint2: '#EFCFA8' },
    { rect: [-halfX, 6.8, halfX, 7], tint: '#9C6436', layer: 1 },
    // 놀이 러그
    { rect: [-2.5, -3.3, 2.5, 2.7], tint: '#2F78B8' },
    { rect: [-2.22, -3.02, 2.22, 2.42], tint: '#E0583F', layer: 1 },
    { rect: [-2.05, -2.85, 2.05, 2.25], pattern: 'carpet', cell: 1.37, tint: '#EDD9B0', tint2: '#F3E1BC', layer: 2 },
    // 사방치기(분필)
    ...[0, 1, 2, 3].map((i) => ({ frame: true, rect: [3.15, 2.2 + i * 0.95, 4.15, 3.2 + i * 0.95], width: 0.07, tint: '#FFFDF2' })),
  ]
  const decals = [
    ['A', -1.2, -1.85, 1.15, '#E0583F', 0.95], ['B', 0, -1.85, 1.15, '#2F78B8', 0.95], ['C', 1.2, -1.85, 1.15, '#E8A32E', 0.95],
    [1, -1.2, 1.3, 1.15, '#E8A32E', 0.95], [2, 0, 1.3, 1.15, '#E0583F', 0.95], [3, 1.2, 1.3, 1.15, '#2F78B8', 0.95],
    ['star', 0, -0.3, 1.5, '#F0B93C', 0.95],
    [1, 3.65, 5.55, 0.7, '#FFFDF2', 0.95], [2, 3.65, 4.6, 0.7, '#FFFDF2', 0.95], [3, 3.65, 3.65, 0.7, '#FFFDF2', 0.95], [4, 3.65, 2.7, 0.7, '#FFFDF2', 0.95],
    // 교단 분필 낙서
    ['sun', -3.4, -8.6, 1.5, '#FFF0A8', 0.95, 0.2], ['house', -1.4, -8.5, 1.5, '#FFFFFF', 0.92, -0.1], ['flower', 5.2, -8.7, 1.3, '#FFD3DC', 0.95, 0.3],
    [1, 0.7, -8.4, 0.95, '#FFFFFF', 0.92, 0.06], ['plus', 1.35, -8.4, 0.95, '#FFFFFF', 0.92, 0.06], [2, 2, -8.4, 0.95, '#FFFFFF', 0.92, 0.06],
    ['equals', 2.65, -8.4, 0.95, '#FFFFFF', 0.92, 0.06], [3, 3.35, -8.4, 0.95, '#FFF0A8', 0.95, 0.06],
    ['heart', -6, -9.6, 1.1, '#FFD3DC', 0.95, -0.3], ['flower', -7.8, -11.4, 1.5, '#FFF0A8', 0.9], ['sun', 7.4, -12, 1.8, '#FFF0A8', 0.9], ['star', 2.6, -11.6, 1.2, '#FFFFFF', 0.9, 0.3],
    // 물감 자국
    ['splat', -3.7, -4.5, 1.1, '#E2745E', 0.8, 0.4], ['splat', -3.6, 4.4, 1.25, '#5FAFC0', 0.8, 1.7], ['splat', 3.7, -2.6, 0.85, '#F2C14E', 0.85, 2.6],
    ['splat', 3.9, -5.2, 0.7, '#5FAFC0', 0.8, 0.9], ['splat', -1.2, 5.4, 0.7, '#F2C14E', 0.85, 3.1], ['splat', -6.2, 9, 1, '#78ADD6', 0.8], ['splat', 3, 10.5, 1.1, '#E2745E', 0.8, 2],
    ['scuff', 1.4, 4, 0.9, '#A9713F', 0.6, 0.5], ['scuff', -4, 0.6, 0.9, '#A9713F', 0.6, -0.7], ['scuff', 2.6, 8.6, 0.9, '#B77F63', 0.6, 1],
    ['star', 0, 10.2, 2.2, '#FFFDF2', 0.85, 0.2], ['heart', -3.6, 11.6, 1.3, '#E2745E', 0.75, 0.3], ['sun', 7, 9.2, 1.6, '#F2C14E', 0.85],
  ]
  return { zones, decals }
}

// ── Stage 2 복도: 크림색 가운데 통행로 + 하늘색 벽쪽 + 남색 유도선 + 살구색 건널목(반 번호) ─────────────
function corridor() {
  const { halfX, halfZ } = B('stage2')
  const zones = [
    ...mirrorX([2.5, -halfZ, halfX, halfZ]).map((rect) => ({ rect, pattern: 'tile', cell: 1.25, tint: '#5C9FD0', tint2: '#6DADDA' })),
    ...mirrorX([2.28, -halfZ, 2.5, halfZ]).map((rect) => ({ rect, tint: '#1F5E93' })),
    ...mirrorX([2.16, -halfZ, 2.28, halfZ]).map((rect) => ({ rect, tint: '#FFFBEF' })),
    // 벽 바깥: 걸레받이와 어두운 벽 밑동
    ...mirrorX([halfX, -halfZ, halfX + 0.28, halfZ]).map((rect) => ({ rect, tint: '#F4EBD6' })),
    ...mirrorX([halfX + 0.28, -32, halfX + 14, 32]).map((rect) => ({ rect, tint: '#46566B' })),
    { rect: [-halfX - 0.28, halfZ, halfX + 0.28, 32], tint: '#46566B' },
    { rect: [-halfX - 0.28, -32, halfX + 0.28, -halfZ], tint: '#46566B' },
  ]
  const decals = []
  for (const [i, z] of [-10.4, 0.2, 10.8].entries()) {
    zones.push(
      { rect: [-halfX, z - 1.25, halfX, z + 1.25], pattern: 'tile', cell: 1.25, tint: '#E47C58', tint2: '#EA906E', layer: 1 },
      { rect: [-halfX, z - 1.37, halfX, z - 1.25], tint: '#FFFBEF', layer: 1 },
      { rect: [-halfX, z + 1.25, halfX, z + 1.37], tint: '#FFFBEF', layer: 1 },
    )
    for (const x of [0, -4.9, 4.9]) {
      const s = x ? 1.1 : 1.6
      const n = x ? (i * 2 + (x > 0 ? 2 : 1)) : null
      if (n) decals.push([2, x - s * 0.62, z, s, '#FFFBEF', 0.95], ['minus', x, z, s * 0.8, '#FFFBEF', 0.95], [n, x + s * 0.62, z, s, '#FFFBEF', 0.95])
      else decals.push(['crest', 0, z, 1.9, '#FFE08A', 1])
    }
  }
  // 우측 통행: 오른쪽 줄은 북쪽, 왼쪽 줄은 남쪽
  for (let z = -17; z <= 17; z += 2.65) {
    if ([-10.4, 0.2, 10.8].some((band) => Math.abs(band - z) < 1.9)) continue
    const odd = Math.round((z + 17) / 2.65) % 2
    decals.push([odd ? 'arrow' : 'feet', 1.1, z, odd ? 1.05 : 0.85, '#2F78B0', 0.9])
    decals.push([odd ? 'feet' : 'arrow', -1.1, z, odd ? 0.85 : 1.05, '#2F78B0', 0.9, Math.PI])
  }
  decals.push(
    ['crack', 4.2, -15.5, 1.5, '#2F6C9A', 0.7, 0.5], ['crack', -4.6, 5.4, 1.4, '#2F6C9A', 0.7, 2.2], ['crack', 5.4, 15.4, 1.6, '#2F6C9A', 0.7, 1.1],
    ['splat', 3.6, 3.6, 0.9, '#F2C14E', 0.8, 0.5], ['splat', -3.7, -4.2, 0.8, '#E2745E', 0.75, 1.4], ['scuff', 3.8, -3.4, 1, '#3F7FAE', 0.7, 0.8], ['scuff', -3.6, 14, 1, '#3F7FAE', 0.7, -0.5],
  )
  return { zones, decals }
}

// ── Stage 3 체육관: 단풍나무 코트 + 파란 바깥 코트 + 주황 골밑 + 색색의 코트선 ─────────────────────────
function gym() {
  const { halfX, halfZ } = B('stage3')
  const blue = { pattern: 'boards', cell: 2.4, tint: '#3585C6', tint2: '#4091D0' }
  const white = '#FFFBEF'
  const zones = [
    ...mirrorX([4.7, -11.4, halfX, 11.4]).map((rect) => ({ rect, ...blue })),
    { rect: [-halfX, 11.4, halfX, halfZ], ...blue },
    { rect: [-halfX, -halfZ, halfX, -11.4], ...blue },
    { frame: true, rect: [-4.8, -11.5, 4.8, 11.5], width: 0.2, tint: white, layer: 1 },
    // 배드민턴 선(얇은 초록 대신 빨강 — 좀비 초록과 겹치지 않게)
    { frame: true, rect: [-3.3, -7.4, 3.3, 7.4], width: 0.1, tint: '#D9523C', layer: 1 },
    { rect: [-3.2, -4.1, 3.2, -4], tint: '#D9523C', layer: 1 }, { rect: [-3.2, 4, 3.2, 4.1], tint: '#D9523C', layer: 1 },
  ]
  for (const dir of [-1, 1]) {
    const z = (a, b) => (dir < 0 ? [-b, -a] : [a, b])
    const [k0, k1] = z(13.2, halfZ)
    zones.push({ rect: [-2.3, k0, 2.3, k1], pattern: 'boards', cell: 2.3, tint: '#EE9155', tint2: '#F29C62', layer: 1 })
    zones.push({ frame: true, rect: [-2.42, k0 - (dir < 0 ? 0 : 0.12), 2.42, k1 + (dir < 0 ? 0.12 : 0)], width: 0.14, tint: white, layer: 2 })
    const arc = dir < 0 ? [0, Math.PI] : [Math.PI, Math.PI * 2]
    zones.push({ arc: true, center: [0, dir * 13.2], inner: 0, outer: 1.75, from: arc[0], to: arc[1], tint: '#EE9155', layer: 1, segments: 20 })
    zones.push({ arc: true, center: [0, dir * 13.2], inner: 1.68, outer: 1.82, from: arc[0], to: arc[1], tint: white, layer: 2, segments: 20 })
  }
  const decals = [
    ['ball', 0, 0, 3.1, white, 0.95],
    [1, 6.1, -9, 1.7, white, 0.9], [2, 6.1, 0.3, 1.7, white, 0.9], [3, 6.1, 9, 1.7, white, 0.9],
    [4, -6.1, -9, 1.7, white, 0.9], [5, -6.1, 3, 1.7, white, 0.9], [6, -6.1, 9, 1.7, white, 0.9],
    ['star', 0, -15.2, 1.7, white, 0.9], ['star', 0, 15.2, 1.7, white, 0.9],
    ['scuff', 2, -2.9, 1, '#A87634', 0.55, 0.6], ['scuff', -2.1, 5.6, 1.1, '#A87634', 0.55, -0.4], ['scuff', 1.6, 9.2, 1, '#A87634', 0.55, 1.2], ['scuff', -1.8, -8.8, 1, '#A87634', 0.55, 2],
  ]
  return { zones, decals }
}

// ── Stage 4 급식실: 민트·흰 타일 식당 + 가마솥 둘레 벽돌색 조리 구역 + 스테인리스 배식 라인 ───────────────
// 노랑·빨강 원은 위험 예고다. 구역 띠에는 노랑을, 배식 표시 원에는 따뜻한 색을 쓰지 않는다(표시는 청록 파랑). 벽돌색 위에서 가마솥 경고 원(반경 3.2)이 흰 타일보다 잘 보인다.
function cafeteria() {
  const { halfX, halfZ } = B('stage4')
  const steel = { pattern: 'plate', cell: 1.5, tint: '#7B99B3', tint2: '#87A4BD' }
  const kitchen = [-4.8, -5.2, 4.8, 4.4]
  const zones = [
    { rect: kitchen, pattern: 'tile', cell: 1.2, tint: '#C46F4C', tint2: '#CE7C5A' },
    { frame: true, rect: kitchen, width: 0.34, tint: '#FFF3DC', pattern: 'hazard', cell: 0.68, layer: 1 },
    { rect: [-halfX, -halfZ, halfX, -10.9], ...steel }, { rect: [-halfX, 12.3, halfX, halfZ], ...steel },
    { rect: [-halfX, -11, halfX, -10.8], tint: '#E9F2F4', layer: 1 }, { rect: [-halfX, 12.2, halfX, 12.4], tint: '#E9F2F4', layer: 1 },
    ...mirrorX([6, -10.8, halfX, 12.2]).map((rect) => ({ rect, ...steel })),
    ...mirrorX([5.86, -10.8, 6, 12.2]).map((rect) => ({ rect, tint: '#E9F2F4', layer: 1 })),
    // 배식 줄
    ...mirrorX([1.05, 5.2, 1.2, 12.2]).map((rect) => ({ rect, tint: '#2B7C9E' })),
    ...mirrorX([1.05, -10.8, 1.2, -6]).map((rect) => ({ rect, tint: '#2B7C9E' })),
    { arc: true, center: [0, 8.6], inner: 0, outer: 1.5, tint: '#2B7C9E', layer: 1, segments: 32 }, { arc: true, center: [0, 8.6], inner: 1.28, outer: 1.38, tint: '#FFF8E8', layer: 2, segments: 32 },
    { arc: true, center: [0, -8.4], inner: 0, outer: 1.5, tint: '#2B7C9E', layer: 1, segments: 32 }, { arc: true, center: [0, -8.4], inner: 1.28, outer: 1.38, tint: '#FFF8E8', layer: 2, segments: 32 },
  ]
  const decals = [
    ['cutlery', 0, 8.6, 1.9, '#FFF8E8', 0.98], ['cutlery', 0, -8.4, 1.9, '#FFF8E8', 0.98],
    ...[[-4, -4.4], [4, -4.4], [-4, 3.6], [4, 3.6]].map(([x, z]) => ['drain', x, z, 0.85, '#FFFFFF', 1]),
    ['drain', -3.4, 10, 0.8, '#FFFFFF', 1], ['drain', 3.6, -8.2, 0.8, '#FFFFFF', 1],
    ['feet', 0, 6.1, 0.85, '#2B7C9E', 0.9], ['feet', 0, 11, 0.85, '#2B7C9E', 0.9], ['feet', 0, -6.3, 0.85, '#2B7C9E', 0.9, Math.PI],
    ['arrow', 3.5, 6.6, 1.1, '#2B7C9E', 0.8, -Math.PI / 2], ['arrow', -3.5, 6.6, 1.1, '#2B7C9E', 0.8, Math.PI / 2], ['arrow', 3.5, 9.4, 1.1, '#2B7C9E', 0.8, -Math.PI / 2],
    ['crack', -3.4, -7.6, 1.5, '#5E948A', 0.75, 0.4], ['crack', 3.2, 11, 1.4, '#5E948A', 0.75, 2.4], ['crack', 3.4, 1.4, 1.3, '#9C5A40', 0.7, 1.2], ['crack', -3.6, -1.2, 1.3, '#9C5A40', 0.7, 2.9],
    ['splat', -4.6, 7.8, 0.9, '#6BA8CC', 0.75, 0.8], ['splat', 4.6, -6.9, 0.8, '#6BA8CC', 0.75, 2],
  ]
  return { zones, decals }
}

// ── Stage 5 교무실: 크림색 통로 + 보라색 카펫 책상 구역 + 교감 자리 포도주색 러그 + 청록 현관 매트 ────────
function staffroom() {
  const { halfX, halfZ } = B('stage5')
  const carpet = { pattern: 'carpet', cell: 1.6, tint: '#8286C8', tint2: '#8E92D0' }
  const desk = [[-6.4, -10.2, 6.4, -1.5], [-6.4, 2, 6.4, 11.4]]
  const gold = '#E9C46A'
  const zones = [
    ...desk.map((rect) => ({ rect, ...carpet })),
    ...desk.map((rect) => ({ frame: true, rect, width: 0.14, tint: '#443D8C', layer: 1 })),
    ...desk.map(([x0, z0, x1, z1]) => ({ frame: true, rect: [x0 + 0.26, z0 + 0.26, x1 - 0.26, z1 - 0.26], width: 0.07, tint: '#F3E9CF', layer: 1 })),
    // 가운데 큰 통로 안내선
    { rect: [-halfX, -1.28, halfX, -1.16], tint: '#B06A34' }, { rect: [-halfX, 1.66, halfX, 1.78], tint: '#B06A34' },
    // 교감 자리
    { rect: [-8.5, -15.6, -2.5, -11], tint: gold }, { rect: [-8.34, -15.44, -2.66, -11.16], pattern: 'carpet', cell: 1.42, tint: '#B03F58', tint2: '#BA4C65', layer: 1 },
    { frame: true, rect: [-8.1, -15.2, -2.9, -11.4], width: 0.08, tint: gold, layer: 2 },
    // 복사기 구역
    { rect: [3.1, -halfZ, halfX, -11], pattern: 'tile', cell: 1.3, tint: '#9FBFD2', tint2: '#ADCADB' }, { frame: true, rect: [3.1, -halfZ, halfX, -11], width: 0.12, tint: '#FFFBEF', layer: 1 },
    // 현관 매트
    { rect: [-1.75, -15.6, 1.75, -12], pattern: 'stripe', cell: 1.2, tint: '#4F8C93', layer: 1 }, { frame: true, rect: [-1.75, -15.6, 1.75, -12], width: 0.14, tint: '#2F6168', layer: 2 },
  ]
  const decals = [
    ['crest', 0, 0.25, 2.1, '#5A52A0', 0.95], ['crest', 0, 13.6, 2.4, '#5A52A0', 0.95],
    ['arrow', -3.6, 0.25, 1.1, '#B06A34', 0.85, Math.PI / 2], ['arrow', 3.6, 0.25, 1.1, '#B06A34', 0.85, -Math.PI / 2],
    ['arrow', -7.8, -6, 1.1, '#B06A34', 0.85], ['arrow', 7.8, -6, 1.1, '#B06A34', 0.85], ['arrow', -7.6, 8.4, 1.1, '#B06A34', 0.85], ['arrow', 7.8, 7, 1.1, '#B06A34', 0.85], ['arrow', 0, -11, 1.1, '#B06A34', 0.85],
    ['coffee', 2.1, -5.6, 0.75, '#6A4A4E', 0.6, 0.5], ['coffee', -2.1, 6.6, 0.75, '#6A4A4E', 0.6, 2], ['coffee', 1.7, 1.1, 0.6, '#9A7444', 0.65, 4], ['splat', -2.2, -1.9, 0.55, '#6A4A4E', 0.55, 1],
    ['star', -2.1, -8, 0.7, '#F3E9CF', 0.55], ['star', 2.1, -8, 0.7, '#F3E9CF', 0.55], ['star', -2.1, 9.4, 0.7, '#F3E9CF', 0.55], ['star', 2.1, 9.4, 0.7, '#F3E9CF', 0.55],
    ['scuff', 5.2, 1, 0.9, '#B08F5E', 0.6, 0.6], ['scuff', -5.2, -0.5, 0.9, '#B08F5E', 0.6, -0.8], ['scuff', 4.4, 12.6, 0.9, '#B08F5E', 0.6, 1.3],
  ]
  return { zones, decals }
}

const LAYOUTS = Object.freeze({ stage1: classroom, stage2: corridor, stage3: gym, stage4: cafeteria, stage5: staffroom })

export function getIndoorFloorLayout(stageId) {
  return LAYOUTS[stageId]?.() ?? null
}

function toGeometry(buffer, colorSize) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffer.position, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(buffer.normal, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buffer.floorUv, 2)) // lightMap
  geometry.setAttribute('uv1', new THREE.Float32BufferAttribute(buffer.atlasUv, 2)) // 아틀라스(map.channel = 1)
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(buffer.color, colorSize))
  geometry.setIndex(buffer.index)
  geometry.computeBoundingSphere()
  return geometry
}

// floor = { width, depth }: FloorPlane 크기(lightMap UV 기준). Stage 1~5 밖이면 null.
export function buildIndoorFloorArt(stageId, floor) {
  const layout = getIndoorFloorLayout(stageId)
  if (!layout) return null
  const zones = createBuffer()
  const decals = createBuffer()
  for (const item of layout.zones) {
    if (item.arc) pushArc(zones, floor, item)
    else if (item.frame) pushFrame(zones, floor, item)
    else pushZone(zones, floor, item)
  }
  for (const item of layout.decals) pushDecal(decals, floor, item)
  return { zones: toGeometry(zones, 3), decals: toGeometry(decals, 4) }
}
