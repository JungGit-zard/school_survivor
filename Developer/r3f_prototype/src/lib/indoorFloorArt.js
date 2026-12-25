// Stage 1~5 바닥 색 구역·페인트 라인·데칼의 배치 정본.
// 스테이지마다 구역 메시 1개(불투명)와 데칼 메시 1개만 만든다. 그림은 다섯 스테이지가 나눠 쓰는 아틀라스 한 장
// (scripts/generate_indoor_floor_art.py)이고 색은 정점 색으로 입힌다. 진입 때 한 번 만들고 매 프레임 작업이 없다.
// 비주얼 전용이다 — 콜라이더·스폰·경고 판정과 무관하다. 물체 그림자는 여기서 그리지 않는다.
import * as THREE from 'three'
import { getStageBounds } from './stageConfig.js'
import { flat, inlay, paper, sheen, tray, windowLight } from './indoorFloorRelief.js'
import { FLOOR_TILE_PRINT_LIFT, isFloorTileZone, layoutFloorTiles } from './floorTileLibrary.js'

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

// 타일 도서관 구역: 몸통은 불투명 타일 메시, 무늬는 그 바로 위 인쇄 메시로 간다.
function pushTiles(tiles, prints, floor, zone) {
  const y = FLOOR_ART_LAYER_Y[zone.layer ?? 0]
  for (const { points, body, tint, print, ink, alpha } of layoutFloorTiles(zone)) {
    pushQuad(tiles, floor, points, body, y, tint)
    if (print) pushQuad(prints, floor, points, print, y + FLOOR_TILE_PRINT_LIFT, ink, alpha)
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

// 데칼 층의 단색 볼록 다각형(위에서 볼 때 북서부터 시계 방향).
function pushPolygon(buffer, floor, { pts, tint, gain = 1, alpha = 1, alphas = null }) {
  const start = buffer.position.length / 3
  const [u, v] = patternUv(FLOOR_PATTERN.plain, 0.5, 0.5)
  const rgb = rgbOf(tint).map((k) => k * gain)
  pts.forEach(([x, z], i) => pushVertex(buffer, floor, x, FLOOR_ART_DECAL_Y, z, u, v, rgb, alphas ? alphas[i] : alpha))
  for (let i = 1; i < pts.length - 1; i += 1) buffer.index.push(start, start + i + 1, start + i)
}

const B = (stageId) => getStageBounds(stageId)
const mirrorX = (rect) => [rect, [-rect[2], rect[1], -rect[0], rect[3]]]

// ── 색 규칙(2026-12-18 4차): 방마다 주인 색 하나를 두되 넓은 면은 밝고 탁하게, 진한 색은 문턱 띠·깔개 테두리 같은 좁은 곳에만 쓴다.
// 기본 좀비가 파란 교복이라 바닥에 파랑·남색을 쓰지 않는다. 싸우는 자리의 표시 그림은 작고 옅게 둔다.
// 걸어 다니는 자리(맵 경계 안 전부 — 좀비는 벽선까지 온다)에는 깔개·띠·타일·종이처럼 납작한 것만 둔다. 충돌체 없는 물건이 서 있으면 장애물로 오해한다.
// 솟아 보이는 그림은 맵 경계 밖에만 둔다(정본 검사: indoorFloorArt.test.js).
// 회갈색 널마루 · 회색 테라조 복도+창문 햇빛 · 단풍나무 농구 코트 · 청록/흰 체커+벽돌색 주방 · 장밋빛 카펫.

// 구역 사이 문턱: 바닥과 같은 높이의 납작한 띠. 양쪽 가장자리가 똑같이 밝아 어느 쪽도 높아 보이지 않는다.
const trim = ([x0, z0, x1, z1], tint, edge = '#F1E0BC', layer = 1) => {
  const k = 0.05
  const inner = x1 - x0 > z1 - z0 ? [x0, z0 + k, x1, z1 - k] : [x0 + k, z0, x1 - k, z1]
  return [{ rect: [x0, z0, x1, z1], tint: edge, layer }, { rect: inner, tint, layer: layer + 1 }]
}
// 납작한 깔개: 천 무늬 한 장과 안쪽 줄. 옆면도 그림자도 없다.
const mat = ([x0, z0, x1, z1], tint, line, { pattern = 'carpet', cell = 1.4, layer = 1, inset = 0.12, width = 0.07, tint2 = tint } = {}) => [
  { rect: [x0, z0, x1, z1], pattern, cell, tint, tint2, layer },
  { frame: true, rect: [x0 + inset, z0 + inset, x1 - inset, z1 - inset], width, tint: line, layer: layer + 1 },
]

// ── Stage 1 교실(2026-12-22, 실제 한국 교실 사진 기준): 닳은 널마루(floorSurface 'classroomPlanks')가 주인이고 바닥 그림은 거의 없다.
// 칠판 앞 교단 널과 왼쪽 창 햇빛, 떨어진 종이 몇 장뿐. 벽·칠판·사물함은 components/ClassroomRoom.jsx(맵 밖), 책걸상은 배치 소품이다.
function classroom() {
  const { halfX, halfZ } = B('stage1')
  const out = 34
  const dark = '#5B5249' // 벽 너머
  const step = -halfZ + 2.5
  const zones = [
    // 교단: 가로로 놓인 조금 짙은 널과 닳은 앞 모서리(납작하다)
    { rect: [-5.4, -halfZ, 5.4, step], pattern: 'boards', cell: 2.5, tint: '#927A60', tint2: '#897158' },
    { rect: [-5.4, step - 0.1, 5.4, step], tint: '#BCA88C', layer: 1 },
    { rect: [-5.4, step, 5.4, step + 0.06], tint: '#6A543F', layer: 1 },
    ...mirrorX([5.4, -halfZ, 5.46, step + 0.06]).map((rect) => ({ rect, tint: '#6A543F', layer: 1 })),
    // 벽 너머
    ...mirrorX([halfX + 0.06, -out, out, out]).map((rect) => ({ rect, tint: dark })),
    { rect: [-halfX - 0.06, -out, halfX + 0.06, -halfZ - 0.12], tint: dark },
    { rect: [-halfX - 0.06, halfZ + 3.4, halfX + 0.06, out], tint: dark },
  ]
  const chalkDust = '#E9E4D6'
  // 펼쳐진 공책 + 연필: 책걸상이 없는 양옆 자리용. 납작한 그림이고, 줍는 교과서(파랑·빨강 표지)와 헷갈리지 않게 흰 속지만 보인다.
  const openNotebook = (x, z, rot) => {
    const at = (u, v) => [x + u * Math.cos(rot) - v * Math.sin(rot), z + u * Math.sin(rot) + v * Math.cos(rot)]
    return [
      ...paper(...at(-0.21, 0), 0.58, rot), ...paper(...at(0.21, 0), 0.58, rot),
      ...inlay(x, z, 0.03, 0.58, rot, '#B9AE98'),
      ...inlay(...at(0.62, 0.1), 0.05, 0.4, rot + 0.5, '#D9A62E'),
    ]
  }
  const decals = [
    // 왼쪽 창 햇빛: 창마다 한 자리씩 널 위로 길게 눕는다
    ...[-12.6, -7.7, -2.8, 2.1, 7].flatMap((z) => windowLight(-9.6, z, 2.8, 9.4, { alpha: 0.26, cols: 4, rows: 2 })),
    ['scuff', -1.2, -11.4, 1.3, chalkDust, 0.35, 0.3], ['scuff', 1.6, -11.2, 1.1, chalkDust, 0.3, -0.4],
    ['scuff', 0.7, 3.6, 1.2, '#5E4A38', 0.3, 0.8], ['scuff', -4.3, 0.9, 1.1, '#5E4A38', 0.28, -0.5], ['scuff', 4.4, -3.9, 1.2, '#5E4A38', 0.28, 0.2],
    ...paper(1.2, -4.1, 0.5, 0.5), ...paper(-0.9, 5.6, 0.5, -0.35), ...paper(4.6, 1.2, 0.5, 0.9), ...paper(-4.7, 6.9, 0.5, 0.2), ...paper(3.2, 9.4, 0.5, -0.7), ...paper(-1.6, -9.2, 0.5, 0.3),
    ...openNotebook(6.3, -4.4, 0.35), ...openNotebook(-6.6, -4.9, -0.3), ...openNotebook(6.1, 6.3, -0.5), ...openNotebook(-7.3, 4, 0.25),
    ...paper(7.6, -5.4, 0.5, -0.4), ...paper(-8.1, -1.9, 0.5, 0.7), ...paper(8, 3.2, 0.5, 0.2), ...paper(7.4, 7.1, 0.5, 1), ...paper(-6.3, 2.6, 0.5, -0.6), ...paper(1.5, -7, 0.5, -0.2), ...paper(-0.8, -6.6, 0.5, 0.8),
  ]
  return { zones, decals }
}

// ── Stage 2 복도: 회색 테라조(FLOOR_SURFACES terrazzo) 위에 창문 햇빛이 일정한 간격으로 비스듬히 눕는다 ─────────────
// 시작 화면(가로 ±3.3)에는 벽이 보이지 않으므로 이 햇빛 줄이 "복도"를 말한다. 벽·문·신발장은 lib/schoolCorridorWalls.js.
export const CORRIDOR_SUN = Object.freeze({ period: 4.8, first: -21.6, count: 9, x: -3.3, width: 2.9 })
function corridor() {
  const { halfX, halfZ } = B('stage2')
  const outside = '#3B3A3A'
  const skirting = '#55443A'
  const course = '#46413D'
  const guide = '#557A69'
  const zones = [
    // 양쪽 벽 밑 어두운 갈색 걸레받이 줄
    ...mirrorX([halfX - 0.34, -halfZ, halfX, halfZ]).map((rect) => ({ rect, pattern: 'carpet', cell: 0.6, tint: skirting })),
    // 벽 바깥
    ...mirrorX([halfX, -32, halfX + 14, 32]).map((rect) => ({ rect, tint: outside })),
    { rect: [-halfX, halfZ, halfX, 32], tint: outside },
    { rect: [-halfX, -32, halfX, -halfZ], tint: outside },
  ]
  const decals = []
  // 복도를 따라 끝까지 가는 어두운 테라조 띠. 반투명이라 돌 조각이 비친다.
  for (const x of [-2.95, 2.95]) decals.push(flat([x - 0.1, -halfZ, x + 0.1, halfZ], course, 0.6))
  // 젖은 듯한 윤: 벽 쪽 창빛이 길게 비친 두 줄과, 햇빛 사이마다 천장 형광등 두 줄이 비친 자리
  for (const x of [-5.2, 4.7]) decals.push(...sheen(x, 0, 0.5, halfZ * 2 - 4, 0.75, 0.2))
  for (let i = 0; i < CORRIDOR_SUN.count; i += 1) {
    const z = CORRIDOR_SUN.first + i * CORRIDOR_SUN.period + 3.7
    if (Math.abs(z) < halfZ - 1.4) for (const x of [2.06, 2.34]) decals.push(...sheen(x, z, 0.08, 1.7, 0.07, 0.5))
  }
  // 창문 햇빛: 큰 창 넉 장, 조금 떨어져 위쪽 작은 창 두 줄. 창가(왼쪽)에서 그림자와 같은 방향으로 눕는다.
  for (let i = 0; i < CORRIDOR_SUN.count; i += 1) {
    const z = CORRIDOR_SUN.first + i * CORRIDOR_SUN.period
    decals.push(
      ...windowLight(CORRIDOR_SUN.x, z, CORRIDOR_SUN.width, 3.1, { alpha: 0.6, cols: 2, rows: 3, gap: 0.16, tint: '#FFE5B8', gain: 1.18 }),
      ...windowLight(CORRIDOR_SUN.x + 3.35, z + 3.35 * 0.525, CORRIDOR_SUN.width, 1.35, { alpha: 0.5, cols: 2, rows: 3, gap: 0.14, tint: '#FFE5B8', gain: 1.18 }),
    )
  }
  // 우측통행 가운데 줄(점선)과 작은 화살표. 로사리 출발 자리(z = 0 둘레)는 비운다.
  for (let z = -18; z < 18; z += 1.6) if (Math.abs(z + 0.5) > 1.6) decals.push(flat([-0.04, z, 0.04, z + 1], guide, 0.7))
  for (const z of [-13.2, -5.6, 4.4, 12]) decals.push(['arrow', 0.75, z, 0.62, guide, 0.62], ['arrow', -0.75, z, 0.62, guide, 0.62, Math.PI])
  decals.push(
    ['crack', 1.9, -8.2, 1, '#6E6C68', 0.5, 0.3],
    ...paper(1.6, -3.9, 0.6, 0.4), ...paper(1.2, -3.5, 0.56, -0.5), ...paper(-1.6, 2.8, 0.6, 1.1), ...paper(1.5, 13.1, 0.6, -0.3), ...paper(-1.4, -14.4, 0.6, 0.9),
  )
  return { zones, decals }
}

// ── Stage 3 체육관: 단풍나무 코트 + 청록 바깥 코트 + 벽돌색 골밑 + 바닥에 편 매트 ─────────────────────────
function gym() {
  const { halfX, halfZ } = B('stage3')
  const outer = { pattern: 'boards', cell: 2.4, tint: '#6FA896', tint2: '#7AB2A0' }
  const white = '#FFF8E8'
  const line = '#C0683F'
  const zones = [
    ...mirrorX([4.7, -11.4, halfX, 11.4]).map((rect) => ({ rect, ...outer })),
    { rect: [-halfX, 11.4, halfX, halfZ], ...outer },
    { rect: [-halfX, -halfZ, halfX, -11.4], ...outer },
    { frame: true, rect: [-4.84, -11.54, 4.84, 11.54], width: 0.24, tint: white, layer: 1 },
    // 배드민턴 선
    { frame: true, rect: [-3.3, -7.4, 3.3, 7.4], width: 0.11, tint: line, layer: 1 },
    { rect: [-3.2, -4.1, 3.2, -3.99], tint: line, layer: 1 }, { rect: [-3.2, 3.99, 3.2, 4.1], tint: line, layer: 1 },
  ]
  for (const dir of [-1, 1]) {
    const z = (a, b) => (dir < 0 ? [-b, -a] : [a, b])
    const [k0, k1] = z(13.2, halfZ)
    zones.push({ rect: [-2.3, k0, 2.3, k1], pattern: 'boards', cell: 2.3, tint: '#D98A5E', tint2: '#DF976D', layer: 1 })
    zones.push({ frame: true, rect: [-2.42, k0 - (dir < 0 ? 0 : 0.12), 2.42, k1 + (dir < 0 ? 0.12 : 0)], width: 0.14, tint: white, layer: 2 })
    const arc = dir < 0 ? [0, Math.PI] : [Math.PI, Math.PI * 2]
    zones.push({ arc: true, center: [0, dir * 13.2], inner: 0, outer: 1.75, from: arc[0], to: arc[1], tint: '#D98A5E', layer: 1, segments: 20 })
    zones.push({ arc: true, center: [0, dir * 13.2], inner: 1.68, outer: 1.82, from: arc[0], to: arc[1], tint: white, layer: 2, segments: 20 })
  }
  // 코트 네 모서리에 한 장씩 펴 놓은 접이식 매트(접는 선 둘)와 뜀뛰기 발판 두 장
  for (const [x, z, tint, tint2] of [[-2.95, 5.6, '#85B8A3', '#92C2AE'], [2.95, 5.9, '#DFA07A', '#E6AC88'], [-3, -9.4, '#DFA07A', '#E6AC88'], [3, -7.6, '#85B8A3', '#92C2AE']]) {
    zones.push(
      { rect: [x - 0.75, z - 1.05, x + 0.75, z + 1.05], pattern: 'plain', tint, layer: 2 },
      ...[-0.35, 0.35].map((k) => ({ rect: [x - 0.75, z + k - 0.02, x + 0.75, z + k + 0.02], tint: white, layer: 3 })),
      { frame: true, rect: [x - 0.65, z - 0.95, x + 0.65, z + 0.95], width: 0.06, tint: tint2, layer: 3 },
    )
  }
  for (const [x, z] of [[-3, 3], [3, -5.1]]) zones.push(...mat([x - 0.7, z - 0.45, x + 0.7, z + 0.45], '#E9CB91', white, { layer: 2, cell: 0.9 }))
  const decals = [
    ['ball', 0, 0, 3.3, white, 0.95],
    [1, 6.1, -9, 1.7, white, 0.95], [2, 6.1, 0.3, 1.7, white, 0.95], [3, 6.1, 9, 1.7, white, 0.95],
    [4, -6.1, -9, 1.7, white, 0.95], [5, -6.1, 3, 1.7, white, 0.95], [6, -6.1, 9, 1.7, white, 0.95],
    ['star', 0, -15.2, 1.8, white, 0.95], ['star', 0, 15.2, 1.8, white, 0.95],
    ['feet', -3, 3, 0.8, '#B9793A', 0.6], ['feet', 3, -5.1, 0.8, '#B9793A', 0.6],
    ...paper(2.2, -6.2, 0.62, 0.5), ...paper(2.6, -5.9, 0.6, -0.3), ...paper(-2.1, 3.9, 0.62, -0.4),
  ]
  return { zones, decals }
}

// ── Stage 4 급식실: 또렷한 청록·흰 체커 식당 + 벽돌색 조리 구역 + 스테인리스 배수로와 설비 바닥 ─────────────
// 노랑·빨강 원은 위험 예고다. 배식 표시 원은 청록이라 경고와 헷갈리지 않는다.
function cafeteria() {
  const { halfX, halfZ } = B('stage4')
  const steel = { pattern: 'plate', cell: 1.5, tint: '#84999A', tint2: '#8FA4A3' }
  const kitchen = [-4.8, -5.2, 4.8, 4.4]
  const sign = '#4B9A86'
  const cream = '#FFF8E6'
  const zones = [
    { rect: kitchen, pattern: 'tile', cell: 1.2, tint: '#D29873', tint2: '#DAA480' },
    { frame: true, rect: kitchen, width: 0.34, tint: '#EBD9B8', pattern: 'hazard', cell: 0.68, layer: 1 },
    { rect: [-halfX, -halfZ, halfX, -10.9], ...steel }, { rect: [-halfX, 12.3, halfX, halfZ], ...steel },
    { rect: [-halfX, -11, halfX, -10.8], tint: '#E9EDE4', layer: 1 },
    // 식당과 뒤쪽 설비 바닥 사이, 조리 구역 둘레의 납작한 띠
    ...trim([-halfX, 12.2, halfX, 12.42], '#8FA4A3', '#E9EDE4'),
    { frame: true, rect: [kitchen[0] - 0.1, kitchen[1] - 0.1, kitchen[2] + 0.1, kitchen[3] + 0.1], width: 0.1, tint: '#B9764F' },
    // 조리 구역 앞쪽 바닥 배수로(뚜껑이 바닥과 같은 높이), 드나드는 자리 깔개
    ...mirrorX([1.5, 3.1, kitchen[2] - 0.34, 3.5]).flatMap((rect) => [{ rect, tint: '#F0E4D8', layer: 1 }, { rect: [rect[0] + 0.06, rect[1] + 0.06, rect[2] - 0.06, rect[3] - 0.06], pattern: 'stripe', cell: 0.28, tint: '#8E9C99', layer: 2 }]),
    ...mat([-1.2, 4.55, 1.2, 5.45], '#7FB09B', cream, { pattern: 'stripe', cell: 0.9 }),
    // 조리대 앞 미끄럼 방지 깔개
    ...[[-3.75, 1.9], [3.75, 1.9], [3.75, -2.8], [-3.75, -2.8]].flatMap(([x, z]) => mat([x - 0.6, z - 0.42, x + 0.6, z + 0.42], '#A9BBA6', cream, { cell: 0.84 })),
    ...mirrorX([6, -10.8, halfX, 12.2]).map((rect) => ({ rect, ...steel })),
    ...mirrorX([5.86, -10.8, 6, 12.2]).map((rect) => ({ rect, tint: '#E9EDE4', layer: 1 })),
    // 배식 줄
    ...mirrorX([1.66, 5.6, 1.78, 12.2]).map((rect) => ({ rect, tint: sign })),
    ...mirrorX([1.66, -10.8, 1.78, -5.2]).map((rect) => ({ rect, tint: sign })),
    ...[8.6, -8.4].flatMap((z) => [
      { arc: true, center: [0, z], inner: 0, outer: 1.5, tint: sign, layer: 1, segments: 32 },
      { arc: true, center: [0, z], inner: 1.26, outer: 1.36, tint: cream, layer: 2, segments: 32 },
    ]),
  ]
  // 돗자리 급식 자리: 자리 표시와 납작한 식판
  const spots = [[-3.05, 8.1], [3.05, 9.2], [-3.2, -8.2], [3.2, -8]]
  zones.push(...spots.flatMap(([x, z]) => mat([x - 0.85, z - 1.5, x + 0.85, z + 1.5], '#E6BE79', '#FFF3D6', { layer: 2 })))
  const picnic = (x, z) => [
    ...tray(x - 0.36, z - 0.75, 0.08), ...tray(x + 0.34, z + 0.1, -0.12), ...tray(x - 0.34, z + 0.9, 0.15),
    ...inlay(x + 0.4, z - 0.85, 0.56, 0.56, 0.2, '#DFA07A', '#FFF3D6'), ...inlay(x - 0.4, z + 0.2, 0.56, 0.56, -0.15, '#F5E8CC', '#DFA07A'), ...inlay(x + 0.4, z + 1, 0.56, 0.56, 0.1, '#8DBBA3', '#FFF3D6'),
  ]
  const decals = [
    ['cutlery', 0, 8.6, 1.9, cream, 0.85], ['cutlery', 0, -8.4, 1.9, cream, 0.85],
    ...windowLight(-5.4, 6.2, 2.3, 4, { alpha: 0.22 }), ...windowLight(-4.6, -10, 2.2, 4, { alpha: 0.22 }),
    ...[[-4, -4.4], [4, -4.4]].map(([x, z]) => ['drain', x, z, 0.8, '#F0E4D8', 0.9]),
    ['crack', 3.4, 1.2, 1.1, '#A66F4C', 0.5, 1.2],
    ...spots.flatMap(([x, z]) => picnic(x, z)),
    ...paper(-2.1, 10.9, 0.46, 0.5, '#FFFBF0', '#E2DACA'), ...paper(-2.5, 11.1, 0.46, -0.3, '#FFFBF0', '#E2DACA'),
  ]
  return { zones, decals }
}

// ── Stage 5 교무실: 크림색 통로 + 바랜 장밋빛 카펫 책상 구역 + 교감 자리 러그 + 청록 현관 매트 ────────────
// 전교 호출 레인은 파란 채움이다(안내문 '파란 통로'). 바닥은 따뜻한 쪽으로만 두고 파랑·남색·푸른 보라를 쓰지 않는다.
function staffroom() {
  const { halfX, halfZ } = B('stage5')
  const carpet = { pattern: 'carpet', cell: 1.6, tint: '#C9ACA3', tint2: '#D2B7AD' }
  const desk = [[-6.4, -10.2, 6.4, -1.5], [-6.4, 2, 6.4, 11.4]]
  const gold = '#DDB868'
  const guide = '#BD8445'
  const zones = [
    ...desk.map((rect) => ({ rect, ...carpet })),
    ...desk.map((rect) => ({ frame: true, rect, width: 0.2, tint: '#85505A', layer: 1 })),
    ...desk.map(([x0, z0, x1, z1]) => ({ frame: true, rect: [x0 + 0.32, z0 + 0.32, x1 - 0.32, z1 - 0.32], width: 0.07, tint: '#F5E9D8', layer: 1 })),
    // 가운데 큰 통로 안내선
    { rect: [-halfX, -1.14, halfX, -1.04], tint: guide }, { rect: [-halfX, 1.64, halfX, 1.74], tint: guide },
    // 교감 자리
    { rect: [-8.5, -15.6, -2.5, -11], tint: gold }, { rect: [-8.3, -15.4, -2.7, -11.2], pattern: 'carpet', cell: 1.4, tint: '#B5767A', tint2: '#BF8385', layer: 1 },
    { frame: true, rect: [-8.1, -15.2, -2.9, -11.4], width: 0.09, tint: gold, layer: 2 },
    // 복사기 구역
    { rect: [3.1, -halfZ, halfX, -11], pattern: 'tile', cell: 1.3, tint: '#A3B2AA', tint2: '#B1BFB7' }, { frame: true, rect: [3.1, -halfZ, halfX, -11], width: 0.14, tint: '#F8F1E0', layer: 1 },
    // 현관 매트
    { rect: [-1.75, -15.6, 1.75, -12], pattern: 'stripe', cell: 1.2, tint: '#6F9E8C', layer: 1 }, { frame: true, rect: [-1.75, -15.6, 1.75, -12], width: 0.16, tint: '#3F6E5E', layer: 2 },
  ]
  const decals = [
    ['crest', 0, 0.25, 2.1, '#C39A58', 0.7], ['crest', 0, 13.6, 2.4, '#C39A58', 0.7],
    ['arrow', -7.8, -6, 1.2, guide, 0.95], ['arrow', 7.8, -6, 1.2, guide, 0.95], ['arrow', -7.6, 8.4, 1.2, guide, 0.95], ['arrow', 7.8, 7, 1.2, guide, 0.95], ['arrow', 0, -11, 1.1, guide, 0.95],
    ['coffee', 2.1, -5.6, 0.7, '#7A5548', 0.7, 0.5], ['coffee', -2.1, 6.6, 0.7, '#7A5548', 0.7, 2],
    // 책상 사이에 쏟아진 서류
    ...paper(1.9, -3, 0.62, 0.4), ...paper(2.35, -2.5, 0.62, -0.5), ...paper(1.95, -2.2, 0.58, 1.1), ...paper(1.8, 4.4, 0.62, 0.7), ...paper(2.3, 4.8, 0.6, -0.3), ...paper(2.2, 8.8, 0.62, -0.6), ...paper(6.9, 0.9, 0.62, 0.9), ...paper(-7, -3.4, 0.62, 0.2),
    ...paper(-2.2, -2.5, 0.62, 0.3), ...paper(-1.9, 3.3, 0.6, -0.5), ...paper(-2.2, 9.8, 0.62, 0.8), ...paper(7.2, 3.6, 0.62, -0.2),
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
// layout을 주면 그 스테이지 배치 대신 그것을 그린다(미리보기 도구·검사용).
export function buildIndoorFloorArt(stageId, floor, layout = getIndoorFloorLayout(stageId)) {
  if (!layout) return null
  const zones = createBuffer()
  const decals = createBuffer()
  const tiles = createBuffer()
  const prints = createBuffer()
  for (const item of layout.zones) {
    if (isFloorTileZone(item)) pushTiles(tiles, prints, floor, item)
    else if (item.arc) pushArc(zones, floor, item)
    else if (item.frame) pushFrame(zones, floor, item)
    else pushZone(zones, floor, item)
  }
  for (const item of layout.decals) (Array.isArray(item) ? pushDecal : pushPolygon)(decals, floor, item)
  // tiles·prints = 타일 도서관 구역(lib/floorTileLibrary.js). 쓰지 않는 스테이지는 null이고 그 아틀라스도 읽지 않는다.
  return {
    zones: toGeometry(zones, 3), decals: toGeometry(decals, 4),
    tiles: tiles.index.length ? toGeometry(tiles, 3) : null, prints: prints.index.length ? toGeometry(prints, 4) : null,
  }
}
