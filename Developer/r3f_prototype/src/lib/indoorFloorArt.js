// Stage 1~5 바닥 색 구역·페인트 라인·데칼의 배치 정본.
// 스테이지마다 구역 메시 1개(불투명)와 데칼 메시 1개만 만든다. 그림은 다섯 스테이지가 나눠 쓰는 아틀라스 한 장
// (scripts/generate_indoor_floor_art.py)이고 색은 정점 색으로 입힌다. 진입 때 한 번 만들고 매 프레임 작업이 없다.
// 비주얼 전용이다 — 콜라이더·스폰·경고 판정과 무관하다. 물체 그림자는 여기서 그리지 않는다.
import * as THREE from 'three'
import { getStageBounds } from './stageConfig.js'
import { books, counter, fade, flat, kerbSide, pad, paper, rack, riser, solid, tray, windowLight } from './indoorFloorRelief.js'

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

// 데칼 층의 단색 볼록 다각형(위에서 볼 때 북서부터 시계 방향). alphas가 있으면 꼭짓점마다 다르다.
function pushPolygon(buffer, floor, { pts, tint, gain = 1, alpha = 1, alphas = null }) {
  const start = buffer.position.length / 3
  const [u, v] = patternUv(FLOOR_PATTERN.plain, 0.5, 0.5)
  const rgb = rgbOf(tint).map((k) => k * gain)
  pts.forEach(([x, z], i) => pushVertex(buffer, floor, x, FLOOR_ART_DECAL_Y, z, u, v, rgb, alphas ? alphas[i] : alpha))
  for (let i = 1; i < pts.length - 1; i += 1) buffer.index.push(start, start + i + 1, start + i)
}

const B = (stageId) => getStageBounds(stageId)
const mirrorX = (rect) => [rect, [-rect[2], rect[1], -rect[0], rect[3]]]

// ── 색 규칙(2026-12-18 4차): 방마다 주인 색 하나를 두되 넓은 면은 밝고 탁하게, 진한 색은 턱·수납장·테두리처럼 선 물건에만 쓴다.
// 기본 좀비가 파란 교복이라 바닥에 파랑·남색을 쓰지 않는다. 싸우는 자리의 표시 그림은 작고 옅게, 물건은 가장자리에 모아 세운다.
// 꿀색 마루+칠판색 교단 · 크림 통로+벽돌색 벽쪽+세이지 건널목 · 단풍 코트+청록 · 청록/흰 체커+벽돌색 주방 · 장밋빛 카펫.

const WOOD = '#B5804E'
const SPINES = Object.freeze(['#D9785A', '#F0E2C6', '#6FA98E', '#E7BE5B', '#B95B45', '#F0E2C6', '#3F8571'])
const BAGS = Object.freeze(['#D9785A', '#6FA98E', '#E7BE5B'])
const SHOES = Object.freeze(['#F4E7CC', '#E0AE4C', null, '#F4E7CC', '#7FA58C', '#D9785A', '#F4E7CC'])
const shoesFrom = (n) => SHOES.map((_, i) => SHOES[(i + n * 2) % SHOES.length])

// ── Stage 1 교실: 꿀색 마루 + 한 단 높은 칠판색 교단 + 놀이 러그 + 책 읽는 자리 + 한 단 낮은 현관 ──────────────
function classroom() {
  const { halfX, halfZ } = B('stage1')
  const zones = [
    { rect: [-halfX, -halfZ, halfX, -6.6], pattern: 'tile', cell: 1.6, tint: '#7DAA90', tint2: '#88B49A' },
    ...mirrorX([4.9, -6.6, halfX, 6.8]).map((rect) => ({ rect, pattern: 'parquet', cell: 1.5, tint: '#C8925C', tint2: '#BB8550' })),
    ...mirrorX([4.74, -6.6, 4.9, 6.8]).map((rect) => ({ rect, tint: '#8F6238' })),
    { rect: [-halfX, 6.8, halfX, halfZ], pattern: 'tile', cell: 1.6, tint: '#CF8F6B', tint2: '#E6C39B' },
    // 놀이 러그
    { rect: [-2.5, -3.3, 2.5, 2.7], tint: '#5C9C86' },
    { rect: [-2.22, -3.02, 2.22, 2.42], tint: '#F3E7CB', layer: 1 },
    { rect: [-2.1, -2.9, 2.1, 2.3], pattern: 'carpet', cell: 1.4, tint: '#E4CB9B', tint2: '#EFDDB5', layer: 2 },
    // 사방치기(분필)
    ...[0, 1, 2, 3].map((i) => ({ frame: true, rect: [3.15, 2.2 + i * 0.95, 4.15, 3.2 + i * 0.95], width: 0.07, tint: '#FFF8E6' })),
  ]
  const chalk = '#FBF7E8'
  const sunny = '#FFE9A6'
  const decals = [
    // 교단 앞턱 + 디딤판 2개, 현관으로 내려가는 턱
    ...riser(-halfX, halfX, -6.6, 0.62, '#9A6236'),
    ...solid(-1.9, -5.72, 1.7, 0.56, 0.24, 0, '#DDB27E'), ...solid(6.6, -5.72, 1.7, 0.56, 0.24, 0, '#DDB27E'),
    ...riser(-halfX, halfX, 6.8, 0.46, '#9A6236'),
    // 러그 두께
    flat([-2.5, 2.7, 2.5, 2.82], '#356655'), fade([-2.44, 2.82, 2.56, 3.1], 'south', 0.4), fade([2.5, -3.2, 2.74, 2.82], 'east', 0.4),
    // 왼쪽 창 햇빛: 화면에 하나씩 크게
    ...windowLight(-4.7, -4.9, 2.1, 3.6, { alpha: 0.3 }), ...windowLight(-4.9, 3.2, 2.3, 4, { alpha: 0.3 }), ...windowLight(-5.2, -13, 2.2, 4, { alpha: 0.2 }), ...windowLight(-4, 8.8, 2.2, 4, { alpha: 0.28 }),
    ['A', -1.25, -1.95, 1.15, '#D9694C', 0.68], ['B', 0, -1.95, 1.15, '#3F8571', 0.68], ['C', 1.25, -1.95, 1.15, '#D69A2C', 0.68],
    [1, -1.25, 1.35, 1.15, '#D69A2C', 0.68], [2, 0, 1.35, 1.15, '#D9694C', 0.68], [3, 1.25, 1.35, 1.15, '#3F8571', 0.68],
    ['star', 0, -0.3, 1.6, '#DFA236', 0.68],
    [1, 3.65, 5.55, 0.7, '#FFF8E6', 0.95], [2, 3.65, 4.6, 0.7, '#FFF8E6', 0.95], [3, 3.65, 3.65, 0.7, '#FFF8E6', 0.95], [4, 3.65, 2.7, 0.7, '#FFF8E6', 0.95],
    // 교단 분필 그림: 크고 또렷하게 몇 개만
    ['sun', -3.6, -9.1, 2.1, sunny, 0.95, 0.2], ['house', -1.3, -8.8, 2.3, chalk, 0.95, -0.06],
    [1, 1, -8.6, 1.15, chalk, 0.95, 0.04], ['plus', 1.8, -8.6, 1.15, chalk, 0.95, 0.04], [2, 2.6, -8.6, 1.15, chalk, 0.95, 0.04], ['equals', 3.4, -8.6, 1.15, chalk, 0.95, 0.04], [3, 4.2, -8.6, 1.15, sunny, 0.95, 0.04],
    ['flower', -7.8, -11, 2, '#F7D6C4', 0.95], ['heart', 7.3, -12.3, 1.5, '#F7D6C4', 0.95, -0.2],
    ['star', 0, 10.4, 2.6, '#FFF3DC', 0.9, 0.2],
    // 책 읽는 자리: 러그 왼쪽에 돗자리·방석 셋·책 더미
    ...pad([-4.5, -0.9, -2.86, 2.5], '#CE8567', { line: '#F7E6C6' }),
    ...solid(-3.95, -0.1, 0.72, 0.72, 0.16, 0.2, '#E7BE5B', 'seam'), ...solid(-3.4, 1, 0.72, 0.72, 0.16, -0.25, '#6FA98E', 'seam'), ...solid(-4, 2, 0.72, 0.72, 0.16, 0.4, '#F0E2C6', 'seam'),
    ...books(-3.25, 0.02, 0.2, ['#3F8571', '#D9A23A', '#B95B45']), ...paper(-3.3, 2.05, 0.56, 0.4),
    // 러그 오른쪽 같은 자리
    ...solid(3.5, -1.9, 0.72, 0.72, 0.16, 0.3, '#6FA98E', 'seam'), ...solid(3.75, -0.95, 0.72, 0.72, 0.16, -0.2, '#E7BE5B', 'seam'), ...books(3.1, -1.1, -0.3, ['#B95B45', '#F0E2C6']),
    // 교단 앞 분실 상자 무더기
    ...solid(-4.3, -5, 0.8, 0.56, 0.46, -0.12, '#C99458', 'tape'), ...solid(-3.5, -4.7, 0.56, 0.44, 0.34, 0.25, '#DDB47C', 'tape'), ...paper(-2.95, -4.6, 0.56, 0.6),
    // 책 자리 위 책장, 러그 오른쪽 책장
    ...rack(-3.9, -1.75, 1.75, WOOD, SPINES, { kind: 'book' }), ...books(-4.35, -2.32, 0.1, ['#E7BE5B', '#B95B45']),
    ...rack(3.7, -2.95, 1.7, WOOD, SPINES, { kind: 'book' }), ...solid(3.4, -3.5, 0.4, 0.3, 0.22, 0.1, '#6FA98E'),
    // 아래 벽 쪽 가방장 줄과 쏟아진 짐
    ...rack(-4, 4.15, 1.75, WOOD, BAGS, { kind: 'bag', rows: 1, cols: 3 }), ...rack(-4, 5.75, 1.75, WOOD, SPINES, { kind: 'book' }),
    ...solid(-2.65, 5.8, 0.66, 0.5, 0.42, 0.18, '#C99458', 'tape'), ...books(-2.7, 4.75, 0.3, ['#3F8571', '#D9A23A', '#F0E2C6']), ...paper(-2, 5.2, 0.6, -0.4),
    ...rack(1.6, 5.75, 1.75, WOOD, BAGS, { kind: 'bag', rows: 1, cols: 3 }), ...solid(2.95, 5.8, 0.6, 0.46, 0.4, -0.2, '#DDB47C', 'tape'),
    // 러그 앞 나무 블록 무더기
    ...solid(-0.85, 3.9, 0.36, 0.36, 0.32, 0.12, '#D9785A'), ...solid(-0.42, 4, 0.36, 0.36, 0.32, -0.1, '#E7BE5B'), ...solid(-0.64, 3.64, 0.36, 0.36, 0.32, 0.3, '#6FA98E'), ...solid(0.2, 4.25, 0.36, 0.36, 0.32, 0.5, '#F0E2C6'),
    ...solid(1.1, -7.15, 0.36, 0.2, 0.12, 0.3, '#EADFC8'), ...paper(1.7, -7.3, 0.62, -0.4), ...paper(2.1, 8.2, 0.62, 0.2), ...paper(2.6, 8.6, 0.62, 1),
    // 현관 신발 줄
    ...[-3.6, -1.75, 1.75, 3.6].flatMap((x, i) => rack(x, 8.55, 1.7, WOOD, shoesFrom(i))),
  ]
  return { zones, decals }
}

// ── Stage 2 복도: 크림색 통행로 + 한 단 높은 벽돌색 벽쪽(신발장 줄) + 교실 문 앞 세이지색 건널목 ─────────────
const CROSSINGS = Object.freeze([-10.4, 0.2, 10.8])
function corridor() {
  const { halfX, halfZ } = B('stage2')
  const kerb = '#84492F'
  const cream = '#FFF3D6'
  const dark = '#4C3E38'
  const zones = [
    ...mirrorX([2.5, -halfZ, halfX, halfZ]).map((rect) => ({ rect, pattern: 'tile', cell: 1.25, tint: '#CC9C7E', tint2: '#D5A88B' })),
    // 통행로 가장자리를 따라가는 진한 타일 띠
    ...mirrorX([1.84, -halfZ, 2.5, halfZ]).map((rect) => ({ rect, pattern: 'tile', cell: 0.625, tint: '#D2AE7C', tint2: '#D9B787' })),
    // 벽 바깥: 걸레받이와 어두운 벽 밑동
    ...mirrorX([halfX, -halfZ, halfX + 0.28, halfZ]).map((rect) => ({ rect, tint: '#F4EBD6' })),
    ...mirrorX([halfX + 0.28, -32, halfX + 14, 32]).map((rect) => ({ rect, tint: dark })),
    { rect: [-halfX - 0.28, halfZ, halfX + 0.28, 32], tint: dark },
    { rect: [-halfX - 0.28, -32, halfX + 0.28, -halfZ], tint: dark },
  ]
  const decals = []
  const ends = [-halfZ, ...CROSSINGS.flatMap((z) => [z - 1.25, z + 1.25]), halfZ]
  for (const [i, z] of CROSSINGS.entries()) {
    zones.push(
      { rect: [-halfX, z - 1.25, halfX, z + 1.25], pattern: 'tile', cell: 1.25, tint: '#6FA184', tint2: '#7BAD90', layer: 1 },
      { rect: [-halfX, z - 1.25, halfX, z - 1.13], tint: cream, layer: 2 },
      { rect: [-halfX, z + 1.13, halfX, z + 1.25], tint: cream, layer: 2 },
    )
    // 교실 번호는 화면 폭(약 ±3.3) 안에 든다. 가운데 건널목은 로사리 출발 자리라 문양을 두지 않는다(Terry: 로사리 밑 표시 금지).
    if (i !== 1) decals.push(['crest', 0, z, 1.8, '#FFE9B4', 1])
    for (const x of [-2.5, 2.5]) {
      const n = i * 2 + (x > 0 ? 2 : 1)
      decals.push([2, x - 0.52, z, 0.92, cream, 0.85], ['minus', x, z, 0.64, cream, 0.85], [n, x + 0.52, z, 0.92, cream, 0.85])
    }
  }
  // 벽쪽 바닥은 통행로보다 한 단 높다. 왼쪽 턱은 통행로에 그림자를, 건널목 북쪽 끝은 남쪽 앞면을 보인다.
  for (let k = 0; k < ends.length; k += 2) {
    const [z0, z1] = [ends[k], ends[k + 1]]
    if (z1 < halfZ) decals.push(...riser(-halfX, -2.12, z1, 0.6, kerb), ...riser(2.12, halfX, z1, 0.6, kerb))
    decals.push(...kerbSide(-2.5, z0, z1, 0.38, kerb, 1), ...kerbSide(2.5, z0, z1, 0.38, kerb, -1))
  }
  // 왼쪽 창에서 들어온 햇빛: 칸마다 하나
  for (const z of [-17, -7.6, 3.4, 13.4]) decals.push(...windowLight(-1.65, z, 2.3, 3.6, { alpha: 0.24 }))
  // 우측 통행 화살표: 칸마다 한 쌍, 타일에 닳아 옅게
  for (const z of [-15.6, -5.2, 5.6, 16]) {
    decals.push(['arrow', 1.05, z, 1.1, '#C58C4E', 0.8], ['arrow', -1.05, z - 0.6, 1.1, '#C58C4E', 0.8, Math.PI])
  }
  // 칸마다 벽쪽에 줄지어 선 신발장(앞면이 남쪽). 좌우 같은 간격이라 복도가 한 줄로 읽힌다.
  const shelves = [-17.4, -15.4, -13.4, -7.5, -5.5, -3.5, 2.8, 4.8, 13.4, 15.4, 17.4]
  decals.push(
    ['crack', 1.3, -8, 1.1, '#B4925F', 0.55, 0.3],
    ...shelves.flatMap((z, i) => [-1, 1].flatMap((side) => rack(side * 3.55, z, 1.75, '#A8764A', shoesFrom(i + (side > 0 ? 3 : 0))))),
    // 신발장 위·사이의 분실물 상자와 유인물 무더기
    ...solid(3.4, -2.2, 0.78, 0.56, 0.46, 0.12, '#D8AC74', 'tape'), ...solid(4.1, -2.1, 0.56, 0.46, 0.34, -0.2, '#E4C08E', 'tape'), ...solid(-3.4, -2.2, 0.78, 0.56, 0.46, -0.14, '#D8AC74', 'tape'), ...books(-4.1, -2.15, 0.15, ['#B95B45', '#E0AE4C', '#F4E7CC']),
    ...solid(3.4, 6.7, 0.78, 0.56, 0.46, -0.14, '#D8AC74', 'tape'), ...books(3.4, 6.12, 0.1, ['#3F8571', '#E0AE4C']), ...solid(4.1, 7.2, 0.56, 0.46, 0.34, 0.2, '#E4C08E', 'tape'), ...solid(-3.45, 6.8, 0.78, 0.56, 0.46, 0.1, '#D8AC74', 'tape'), ...solid(-3.35, 8.2, 0.56, 0.46, 0.34, -0.25, '#E4C08E', 'tape'), ...books(3.5, 8.3, -0.2, ['#3F8571', '#E0AE4C', '#F4E7CC']),
    ...paper(1.6, -3.9, 0.6, 0.4), ...paper(1.2, -3.5, 0.56, -0.5), ...paper(-1.6, 2.8, 0.6, 1.1), ...paper(1.5, 13.1, 0.6, -0.3), ...paper(-1.4, -14.4, 0.6, 0.9),
  )
  return { zones, decals }
}

// ── Stage 3 체육관: 단풍나무 코트 + 한 단 진한 청록 바깥 코트 + 벽돌색 골밑 + 매트 ─────────────────────────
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
  const MATS = ['#D98A5E', '#E9C07A', '#6FA98E']
  // 나무 뜀틀: 세 단 + 흰 쿠션
  const vault = (x, z) => [...solid(x, z, 1.5, 0.66, 0.34, 0, '#C98F55'), ...solid(x, z - 0.36, 1.36, 0.58, 0.3, 0, '#D9A469').slice(1), ...solid(x, z - 0.68, 1.22, 0.52, 0.2, 0, '#F7EFDC').slice(1)]
  const mat = (x, z, w, d, rot, tint) => solid(x, z, w, d, 0.3, rot, tint, 'seam')
  const decals = [
    // 높은 창 햇빛: 코트 반쪽마다 하나
    ...[-8.4, 1.8, 8.6].flatMap((z) => windowLight(-3, z, 2.6, 5, { cols: 3, alpha: 0.2 })),
    ['ball', 0, 0, 3.3, white, 0.95],
    [1, 6.1, -9, 1.7, white, 0.95], [2, 6.1, 0.3, 1.7, white, 0.95], [3, 6.1, 9, 1.7, white, 0.95],
    [4, -6.1, -9, 1.7, white, 0.95], [5, -6.1, 3, 1.7, white, 0.95], [6, -6.1, 9, 1.7, white, 0.95],
    ['star', 0, -15.2, 1.8, white, 0.95], ['star', 0, 15.2, 1.8, white, 0.95],
    // 코트 네 모서리에 포개 쌓은 구르기 매트와 뜀틀
    ...[[-2.95, 5.6, 1], [2.95, 5.9, 0], [-3, -9.4, 0], [3, -7.6, 1]].flatMap(([x, z, k]) => [
      ...mat(x, z, 1.5, 1.9, 0.05 - k * 0.1, MATS[k]), ...mat(x + 0.05, z - 0.36, 1.45, 1.8, 0.02 + k * 0.08, MATS[k + 1]),
    ]),
    ...vault(-3, 3.2), ...vault(3, -5),
    ...paper(2.7, -5.4, 0.62, 0.5), ...paper(3.1, -5.1, 0.6, -0.3), ...paper(-2.7, 3, 0.62, -0.4),
  ]
  return { zones, decals }
}

// ── Stage 4 급식실: 또렷한 청록·흰 체커 식당 + 한 단 높은 벽돌색 조리 구역 + 스테인리스 배식 라인 ─────────────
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
  // 돗자리 급식 자리: 식판과 방석
  const picnic = (x, z) => [
    ...pad([x - 0.85, z - 1.5, x + 0.85, z + 1.5], '#E2B15F', { line: '#FFF3D6' }),
    ...tray(x - 0.36, z - 0.75, 0.08), ...tray(x + 0.34, z + 0.1, -0.12), ...tray(x - 0.34, z + 0.9, 0.15),
    ...solid(x + 0.4, z - 0.85, 0.56, 0.56, 0.14, 0.2, '#D98A5E', 'seam'), ...solid(x - 0.4, z + 0.2, 0.56, 0.56, 0.14, -0.15, '#F5E8CC', 'seam'), ...solid(x + 0.4, z + 1, 0.56, 0.56, 0.14, 0.1, '#6FA98E', 'seam'),
  ]
  const decals = [
    ['cutlery', 0, 8.6, 1.9, cream, 0.85], ['cutlery', 0, -8.4, 1.9, cream, 0.85],
    // 조리 구역은 한 단 높다: 남쪽 앞면과 오른쪽 그림자, 남쪽 계단 두 칸
    ...riser(kitchen[0], kitchen[2], kitchen[3], 0.5, '#94523A'), fade([kitchen[2], kitchen[1] + 0.1, kitchen[2] + 0.55, kitchen[3] + 0.45], 'east', 0.45),
    ...solid(0, 5.35, 2.3, 0.5, 0.2, 0, '#E2B48D'), ...solid(0, 4.92, 2.3, 0.5, 0.36, 0, '#EBC5A2').slice(1),
    // 조리 구역 앞턱을 따라 길게 이어진 배식대와 식판, 그릇 더미. 가운데는 드나드는 자리
    ...counter(kitchen[0], -1.3, kitchen[3] - 0.02), ...counter(1.3, kitchen[2], kitchen[3] - 0.02),
    ...mirrorX([1.3, 0, kitchen[2], 0]).flatMap(([x0]) => [0.62, 1.6, 2.58].flatMap((k, i) => (i === 1 ? solid(x0 + k, 3.56, 0.5, 0.4, 0.3, 0, '#E9B45C') : tray(x0 + k, 3.52, i ? 0.06 : -0.05)))),
    // 식당과 뒤쪽 설비 바닥 사이의 턱
    ...riser(-halfX, halfX, 12.2, 0.3, '#7E8E8B'), fade([-halfX, -10.8, halfX, -10.4], 'south', 0.3),
    ...windowLight(-5.4, 6.2, 2.3, 4, { alpha: 0.22 }), ...windowLight(-4.6, -10, 2.2, 4, { alpha: 0.22 }),
    ...[[-4, -4.4], [4, -4.4], [-4, 3.4], [4, 3.4]].map(([x, z]) => ['drain', x, z, 0.8, '#F0E4D8', 0.9]),
    ['crack', 3.4, 1.2, 1.1, '#A66F4C', 0.5, 1.2],
    // 조리 구역 모서리의 받침·상자 무더기
    ...solid(-4, 2, 1.05, 0.7, 0.26, 0.06, '#B98755'), ...solid(-3.95, 1.78, 0.66, 0.5, 0.4, -0.15, '#E0BE8C', 'tape'), ...solid(-4.05, 0.85, 0.6, 0.5, 0.44, 0.2, '#E0BE8C', 'tape'),
    ...solid(4.02, 2.1, 1.05, 0.7, 0.26, -0.08, '#B98755'), ...solid(4, -2.8, 1.05, 0.7, 0.26, 0.1, '#B98755'), ...solid(4.02, -3.02, 0.62, 0.5, 0.42, -0.1, '#E0BE8C', 'tape'), ...solid(-4, -3, 1.05, 0.7, 0.26, -0.12, '#B98755'),
    ...picnic(-3.05, 8.1), ...picnic(3.05, 9.2), ...picnic(-3.2, -8.2), ...picnic(3.2, -8),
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
    // 카펫·러그 두께
    ...[[-6.4, 6.4, -1.5], [-6.4, 6.4, 11.4]].flatMap(([x0, x1, z]) => [flat([x0, z, x1, z + 0.12], '#57323A'), fade([x0, z + 0.12, x1 + 0.05, z + 0.38], 'south', 0.38)]),
    ...desk.map(([, z0, x1, z1]) => fade([x1, z0 + 0.05, x1 + 0.28, z1 + 0.1], 'east', 0.38)),
    flat([-8.5, -11, -2.5, -10.88], '#8A6530'), flat([-1.75, -12, 1.75, -11.88], '#294D40'),
    // 창 햇빛: 통로에 크게 둘, 책상 사이에 하나씩
    ...windowLight(-4.6, -0.95, 2, 3.4, { alpha: 0.3 }), ...windowLight(4.6, -0.95, 2, 3.4, { alpha: 0.3 }), ...windowLight(-1.5, 11.9, 2.1, 3.6, { alpha: 0.36 }),
    ...windowLight(-2.7, 7.6, 2, 2.6, { alpha: 0.2 }), ...windowLight(-2.7, -7.8, 2, 2.6, { alpha: 0.2 }),
    ['crest', 0, 0.25, 2.1, '#C39A58', 0.7], ['crest', 0, 13.6, 2.4, '#C39A58', 0.7],
    ['arrow', -7.8, -6, 1.2, guide, 0.95], ['arrow', 7.8, -6, 1.2, guide, 0.95], ['arrow', -7.6, 8.4, 1.2, guide, 0.95], ['arrow', 7.8, 7, 1.2, guide, 0.95], ['arrow', 0, -11, 1.1, guide, 0.95],
    ['coffee', 2.1, -5.6, 0.7, '#7A5548', 0.7, 0.5], ['coffee', -2.1, 6.6, 0.7, '#7A5548', 0.7, 2],
    // 책상 사이에 쏟아진 서류 무더기와 서류 상자
    ...paper(1.9, -3, 0.62, 0.4), ...paper(2.35, -2.5, 0.62, -0.5), ...paper(1.95, -2.2, 0.58, 1.1), ...paper(1.8, 4.4, 0.62, 0.7), ...paper(2.3, 4.8, 0.6, -0.3), ...paper(2.2, 8.8, 0.62, -0.6), ...paper(6.9, 0.9, 0.62, 0.9), ...paper(-7, -3.4, 0.62, 0.2),
    ...solid(-2.1, -2.3, 0.72, 0.54, 0.44, 0.15, '#CFA468', 'tape'), ...books(-2.15, -3.2, 0.2, ['#3F8571', '#E0AE4C', '#F4E7CC']), ...solid(2.2, 5.9, 0.72, 0.54, 0.44, -0.15, '#CFA468', 'tape'), ...solid(-2.2, 9.9, 0.72, 0.54, 0.44, 0.2, '#CFA468', 'tape'), ...books(-2.1, 3.2, -0.2, ['#B95B45', '#F4E7CC', '#3F8571']), ...solid(7.2, 3.6, 0.72, 0.54, 0.44, 0.1, '#CFA468', 'tape'),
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
  for (const item of layout.decals) (Array.isArray(item) ? pushDecal : pushPolygon)(decals, floor, item)
  return { zones: toGeometry(zones, 3), decals: toGeometry(decals, 4) }
}
