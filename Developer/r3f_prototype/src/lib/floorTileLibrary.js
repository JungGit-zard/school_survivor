// 바닥 타일 도서관(2026-12-23): 조금씩 다른 타일 그림 180여 장 + "자리마다 알맞은 한 장"을 고르는 규칙.
// 그림은 아틀라스 한 장(scripts/generate_floor_tile_library.py)이고 색은 정점 색이다. 두 겹으로 그린다:
//   몸통(body)  = 불투명. 줄눈·모서리 빛·닳은 자국이 든 거의 흰 회색 → palette 색을 곱한다.
//   무늬(print) = 흰색 + 알파. 몸통 위에 얹는 인쇄 → accents 색을 곱한다. 그래서 타일 한 장이 두 색이 된다.
// 두 겹 모두 이미 있는 바닥 재질 프로그램(구역·데칼)을 그대로 쓴다. 새 셰이더가 없다.
// 순수 함수다(THREE.Color만 쓴다). 같은 seed면 언제나 같은 바닥이다. 메시로 바꾸는 일은 indoorFloorArt.js가 한다.
//
// 구역 쓰는 법(indoorFloorArt.js zones 배열에 넣는다):
//   { rect: [x0, z0, x1, z1], tiles: 'encaustic', cell: 1.2, palette: ['#…'], accents: ['#…'], seed: 7, layer: 0 }
//     mix: { encaustic: 3, geometric: 2, glaze: 4 }   가족을 섞는다(tiles 대신). 숫자 = 나오는 비율.
//     arrange: 'scatter' | 'checker' | 'diagonal' | 'rows' | 'cols' | 'rings' | 'medallion' | 'quilt'  또는 { kind, width }
//     palette/accents를 [[…],[…]]로 겹쳐 쓰면 띠(band)마다 다른 색 묶음을 쓴다. 한 겹이면 scatter·quilt는 섞고, 나머지는 띠마다 한 색.
//     plain: 0~1   무늬 없는 타일 비율(기본 0.2). ink: 0~1  무늬 진하기(기본 1). vary: 타일마다 밝기 차이(기본 0.05).
//     only: [번호]  그 가족의 그림 중 이것만. mirror: true  가운데를 기준으로 좌우·위아래 대칭.
//   { rect, border: 'wave', cell: 0.6, palette, accents, seed, layer }            사각 테두리(모서리 조각 포함, rect 안쪽으로).
//   { rect, border: 'wave', strip: true, … }                                       긴 띠 하나(긴 축을 따라).
//   { ring: true, center: [x, z], inner, outer, tiles | border, count, palette, … } 둥근 띠(타일이 부채꼴로 눕는다).
import * as THREE from 'three'
import atlasUrl from '../assets/background_floor/floor_tile_library.webp'

export const FLOOR_TILE_ATLAS_URL = atlasUrl
export const FLOOR_TILE_ATLAS = Object.freeze({ cols: 16, rows: 12, cell: 128, pad: 4 })
// 무늬는 자기 몸통 바로 위(겹친 다음 층 0.0025~0.003보다 낮다).
export const FLOOR_TILE_PRINT_LIFT = 0.0009

const range = (row, from = 0, count = 16) => Object.freeze(Array.from({ length: count }, (_, i) => row * FLOOR_TILE_ATLAS.cols + from + i))
const GLAZE = range(1, 0, 8)
const pick = (cells, indexes) => Object.freeze(indexes.map((i) => cells[i]))
const family = (spec) => Object.freeze({ bodies: Object.freeze([]), prints: Object.freeze([]), under: GLAZE, turns: 1, ...spec })
const KITCHEN = range(5)
const WOOD = range(0)

// turns: 돌려 놓을 수 있는 방향 수(무늬 1·2·4, 몸통은 빛 방향이 있어 돌리지 않는다).
export const FLOOR_TILE_FAMILIES = Object.freeze({
  wood: family({ bodies: WOOD }),
  'wood.wide': family({ bodies: pick(WOOD, [0, 1, 2, 3, 4, 5, 6, 7]) }),
  'wood.fine': family({ bodies: pick(WOOD, [8, 9, 10, 11, 12, 13, 14, 15]) }),
  glaze: family({ bodies: GLAZE }),
  bond: family({ bodies: range(1, 8, 8) }), // 벽돌·바구니·청어뼈·네 조각
  encaustic: family({ prints: Object.freeze([...range(2), ...range(10)]), turns: 4 }),
  geometric: family({ prints: Object.freeze([...range(3), ...range(11)]), turns: 4 }),
  checker: family({ bodies: range(1, 8, 8), prints: range(4), turns: 2 }),
  kitchen: family({ bodies: pick(KITCHEN, [0, 1, 2, 3, 4, 5, 6, 7, 14]) }),
  'kitchen.mosaic': family({ bodies: pick(KITCHEN, [0, 1, 2, 3, 4]) }),
  'kitchen.subway': family({ bodies: pick(KITCHEN, [5, 6, 7]) }),
  'kitchen.studs': family({ bodies: pick(KITCHEN, [8, 9, 10, 11, 15]) }), // 미끄럼 방지
  'kitchen.drain': family({ bodies: pick(KITCHEN, [12]) }), // 긴 배수구 뚜껑
  'kitchen.drainRound': family({ bodies: pick(KITCHEN, [13]) }),
  carpet: family({ bodies: range(6, 0, 8), prints: range(6, 8, 8), under: range(6, 0, 8), turns: 2 }),
  terrazzo: family({ bodies: range(7, 0, 8), prints: range(7, 8, 8), under: range(7, 0, 8), turns: 4 }),
  play: family({ prints: range(9) }), // 별·하트·사과·구름·해·꽃·물고기·차·연필·나비·풍선·달·발바닥·음표·집·고양이
})
export const FLOOR_TILE_BORDERS = Object.freeze({ wave: 0, meander: 1, dots: 2, scallop: 3, zigzag: 4, pencil: 5, crayon: 6, bunting: 7 })
const BORDER_ROW = 8 * FLOOR_TILE_ATLAS.cols

export function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const _color = new THREE.Color()
const _hsl = { h: 0, s: 0, l: 0 }
// 타일 한 장의 색: 고른 색에서 밝기·색상이 아주 조금 비켜 난다(약간씩 다른 타일). 반환은 선형 작업 색.
function tintOf(hex, rand, vary) {
  _color.set(hex)
  if (vary > 0) {
    _color.getHSL(_hsl, THREE.SRGBColorSpace)
    const l = _hsl.l * (1 + (rand() * 2 - 1) * vary)
    _color.setHSL((_hsl.h + (rand() * 2 - 1) * vary * 0.16 + 1) % 1, _hsl.s, Math.min(0.97, Math.max(0.03, l)), THREE.SRGBColorSpace)
  }
  return [_color.r, _color.g, _color.b]
}

/** 아틀라스 칸의 네 UV: [북서, 북동, 남동, 남서]. turn = 시계 방향 90° 횟수, flip = 좌우 뒤집기. */
export function floorTileUv(cell, turn = 0, flip = false) {
  const { cols, rows, cell: size, pad } = FLOOR_TILE_ATLAS
  const px = (cell % cols) * size + pad
  const py = Math.floor(cell / cols) * size + pad
  const u0 = px / (cols * size)
  const u1 = (px + size - pad * 2) / (cols * size)
  const v0 = 1 - py / (rows * size)
  const v1 = 1 - (py + size - pad * 2) / (rows * size)
  const corners = flip ? [[u1, v0], [u0, v0], [u0, v1], [u1, v1]] : [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]
  return corners.map((_, i) => corners[(i + 4 - (turn % 4)) % 4])
}

const isNested = (list) => Array.isArray(list?.[0])
// 띠 번호 → 색 묶음. 겹 목록은 띠마다 한 묶음, 한 겹 목록은 섞는 배치면 통째로, 아니면 띠마다 한 색.
function groupsOf(list, blended) {
  if (!list?.length) return null
  if (isNested(list)) return list
  return blended ? [list] : list.map((c) => [c])
}

const ARRANGE = {
  scatter: () => 0,
  quilt: (r, c, w) => Math.floor(r / w) + Math.floor(c / w),
  checker: (r, c) => (r + c) % 2,
  diagonal: (r, c, w) => Math.floor((r + c) / w),
  rows: (r, c, w) => Math.floor(r / w),
  cols: (r, c, w) => Math.floor(c / w),
  rings: (r, c, w, R, C) => Math.floor(Math.min(r, c, R - 1 - r, C - 1 - c) / w),
  medallion: (r, c, w, R, C) => Math.floor(Math.hypot(r - (R - 1) / 2, c - (C - 1) / 2) / w),
}
export const FLOOR_TILE_ARRANGEMENTS = Object.freeze(Object.keys(ARRANGE))

// 구역이 쓰는 그림 목록: [{ body | null, print | null, turns, under }] 과 비율.
function drawingsOf(zone) {
  const mix = zone.mix ?? { [zone.tiles]: 1 }
  const plainShare = zone.plain ?? 0.2
  return Object.entries(mix).map(([name, weight]) => {
    const spec = FLOOR_TILE_FAMILIES[name]
    if (!spec) throw new Error(`floor tile family "${name}" does not exist`)
    const keep = (list) => (zone.only && name === zone.tiles ? list.filter((_, i) => zone.only.includes(i)) : list)
    const prints = keep(spec.prints).map((print) => ({ id: print, print, turns: spec.turns, under: spec.under }))
    const bodies = (spec.prints.length && !zone.only ? spec.bodies : keep(spec.bodies)).map((body) => ({ id: body, body, turns: 1 }))
    if (prints.length && !bodies.length) for (const body of spec.under) bodies.push({ id: body, body, turns: 1 })
    return { weight, prints, bodies, plain: prints.length ? plainShare : 1 }
  })
}

// 이웃과 같은 그림을 피하고, 지금까지 덜 쓴 그림을 먼저 놓는다(모든 그림이 고르게 나온다).
function chooseDrawing(pool, rand, used, avoid) {
  let best = null
  for (let k = 0; k < 7; k += 1) {
    const item = pool[Math.floor(rand() * pool.length)]
    const score = (used.get(item.id) ?? 0) + (avoid.has(item.id) ? 1e6 : 0) + rand() * 0.5
    if (!best || score < best.score) best = { item, score }
    if (k > 2 && best.score < 1e6) break
  }
  if (best.score >= 1e6) {
    const other = pool.find((item) => !avoid.has(item.id))
    if (other) best = { item: other }
  }
  used.set(best.item.id, (used.get(best.item.id) ?? 0) + 1)
  return best.item
}

function chooseColor(group, rand, avoid) {
  const start = Math.floor(rand() * group.length)
  if (group.length < 3) return group[start]
  for (let k = 0; k < group.length; k += 1) if (!avoid.has(group[(start + k) % group.length])) return group[(start + k) % group.length]
  return group[start]
}

/**
 * R × C 칸의 바둑판을 채운다. 반환: 칸마다 { r, c, drawing, body, print, turn, flip, tint, ink, alpha }.
 * 이웃(왼쪽·위·대각선)과 같은 그림이 붙지 않는다. quilt는 2×2 한 묶음이 한 그림의 네 조각이라 묶음끼리만 다르다.
 */
export function layoutFloorTileGrid(zone, R, C) {
  const rand = mulberry32(zone.seed ?? 1)
  const kind = (typeof zone.arrange === 'object' ? zone.arrange.kind : zone.arrange) ?? 'scatter'
  if (!ARRANGE[kind]) throw new Error(`floor tile arrangement "${kind}" does not exist`)
  const quilt = kind === 'quilt'
  const width = zone.arrange?.width ?? (quilt ? 2 : kind === 'diagonal' ? 2 : 1)
  const blended = kind === 'scatter' || quilt
  const palettes = groupsOf(zone.palette, blended) ?? [['#FFFFFF']]
  const inks = groupsOf(zone.accents, true) ?? [['#FFFFFF']]
  const families = drawingsOf(zone)
  const total = families.reduce((sum, f) => sum + f.weight, 0)
  const vary = zone.vary ?? 0.05
  const used = new Map()
  const grid = Array.from({ length: R }, () => new Array(C).fill(null))
  const out = []
  for (let r = 0; r < R; r += 1) {
    for (let c = 0; c < C; c += 1) {
      const band = ARRANGE[kind](r, c, width, R, C)
      // 대칭: 왼쪽 위 사분면만 고르고 나머지는 거울로 옮긴다(색 떨림은 칸마다 따로).
      const mr = zone.mirror ? Math.min(r, R - 1 - r) : r
      const mc = zone.mirror ? Math.min(c, C - 1 - c) : c
      const block = quilt ? grid[r - (r % width)][c - (c % width)] : null
      const twin = (mr !== r || mc !== c) ? grid[mr][mc] : block
      let cell
      if (twin) {
        cell = { ...twin }
        if (block) cell.turn = twin.turn0 + ((r % 2) ? 3 - (c % 2) : c % 2)
        else if (zone.mirror) {
          const fx = mc !== c
          const fz = mr !== r
          cell.flip = fx !== fz
          cell.turn = fz ? twin.turn + 2 : twin.turn
          if (fx && !fz && twin.turn % 2) cell.turn = twin.turn + 2
          if (fz && !fx && twin.turn % 2) cell.turn = twin.turn
        }
      } else {
        let roll = rand() * total
        const fam = families.find((f) => (roll -= f.weight) < 0) ?? families.at(-1)
        const near = [grid[r]?.[c - 1], grid[r - 1]?.[c], grid[r - 1]?.[c - 1], grid[r - 1]?.[c + 1], quilt ? grid[r]?.[c - width] : null].filter(Boolean)
        const pool = rand() < fam.plain ? fam.bodies : fam.prints
        const drawing = chooseDrawing(pool, rand, used, new Set(near.map((n) => n.drawing)))
        const palette = palettes[band % palettes.length]
        const hex = chooseColor(palette, rand, new Set(near.map((n) => n.hex)))
        const ink = inks[band % inks.length]
        const turn = Math.floor(rand() * drawing.turns) * (drawing.turns === 2 ? 2 : 1)
        cell = {
          drawing: drawing.id, hex, inkHex: ink[Math.floor(rand() * ink.length)],
          body: drawing.body ?? drawing.under[Math.floor(rand() * drawing.under.length)],
          print: drawing.print ?? null, turn, turn0: turn, flip: false,
        }
      }
      grid[r][c] = cell
      out.push({ r, c, ...cell, tint: tintOf(cell.hex, rand, vary), ink: tintOf(cell.inkHex, rand, vary * 0.6), alpha: zone.ink ?? 1 })
    }
  }
  return out
}

const quadOf = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]
const record = (points, cell) => ({
  points, drawing: cell.drawing, body: floorTileUv(cell.body), tint: cell.tint,
  print: cell.print === null ? null : floorTileUv(cell.print, cell.turn, cell.flip), ink: cell.ink, alpha: cell.alpha,
})

function gridZone(zone) {
  const [x0, z0, x1, z1] = zone.rect
  const size = zone.cell ?? 1.2
  const C = Math.max(1, Math.round((x1 - x0) / size))
  const R = Math.max(1, Math.round((z1 - z0) / size))
  const w = (x1 - x0) / C
  const d = (z1 - z0) / R
  return layoutFloorTileGrid(zone, R, C).map((cell) => record(quadOf(x0 + cell.c * w, z0 + cell.r * d, x0 + (cell.c + 1) * w, z0 + (cell.r + 1) * d), cell))
}

function borderCells(zone, rand) {
  const id = FLOOR_TILE_BORDERS[zone.border]
  if (id === undefined) throw new Error(`floor tile border "${zone.border}" does not exist`)
  const palette = (zone.palette ?? ['#FFFFFF']).flat()
  const inks = (zone.accents ?? ['#FFFFFF']).flat()
  const vary = zone.vary ?? 0.04
  let last = -1
  let lastColor = null
  return (corner, turn, k) => {
    let body = Math.floor(rand() * GLAZE.length)
    if (body === last) body = (body + 1) % GLAZE.length
    last = body
    lastColor = chooseColor(palette, rand, new Set([lastColor]))
    const print = BORDER_ROW + id + (corner ? 8 : 0)
    return { drawing: print, body: GLAZE[body], print, turn, flip: false, tint: tintOf(lastColor, rand, vary), ink: tintOf(inks[k % inks.length], rand, vary * 0.6), alpha: zone.ink ?? 1 }
  }
}

function borderZone(zone) {
  const [x0, z0, x1, z1] = zone.rect
  const make = borderCells(zone, mulberry32(zone.seed ?? 1))
  const size = zone.cell ?? 0.6
  const out = []
  let k = 0
  if (zone.strip) {
    const along = x1 - x0 >= z1 - z0
    const n = Math.max(1, Math.round((along ? x1 - x0 : z1 - z0) / size))
    const turn = (along ? 0 : 3) + (zone.flipSide ? 2 : 0)
    for (let i = 0; i < n; i += 1, k += 1) {
      const a = i / n
      const b = (i + 1) / n
      const rect = along ? [x0 + (x1 - x0) * a, z0, x0 + (x1 - x0) * b, z1] : [x0, z0 + (z1 - z0) * a, x1, z0 + (z1 - z0) * b]
      out.push(record(quadOf(...rect), make(false, turn, k)))
    }
    return out
  }
  const corners = [[x0, z0], [x1 - size, z0], [x1 - size, z1 - size], [x0, z1 - size]]
  const nx = Math.max(1, Math.round((x1 - x0 - size * 2) / size))
  const nz = Math.max(1, Math.round((z1 - z0 - size * 2) / size))
  const sx = (x1 - x0 - size * 2) / nx
  const sz = (z1 - z0 - size * 2) / nz
  // 위(왼→오) → 오른쪽(위→아래) → 아래(오→왼) → 왼쪽(아래→위): 무늬가 한 방향으로 돈다.
  for (let side = 0; side < 4; side += 1) {
    out.push(record(quadOf(corners[side][0], corners[side][1], corners[side][0] + size, corners[side][1] + size), make(true, side, k)))
    k += 1
    const n = side % 2 ? nz : nx
    for (let i = 0; i < n; i += 1, k += 1) {
      const rect = side === 0 ? [x0 + size + i * sx, z0, x0 + size + (i + 1) * sx, z0 + size]
        : side === 1 ? [x1 - size, z0 + size + i * sz, x1, z0 + size + (i + 1) * sz]
          : side === 2 ? [x1 - size - (i + 1) * sx, z1 - size, x1 - size - i * sx, z1]
            : [x0, z1 - size - (i + 1) * sz, x0 + size, z1 - size - i * sz]
      out.push(record(quadOf(...rect), make(false, side, k)))
    }
  }
  return out
}

// 부채꼴 칸 하나를 잘게 나눈다(사다리꼴에 그림을 그대로 붙이면 대각선으로 꺾여 보인다).
const RING_SPLIT = 3
function ringZone(zone) {
  const [cx, cz] = zone.center
  const { inner, outer } = zone
  const depth = outer - inner
  const count = zone.count ?? Math.max(6, Math.round((Math.PI * (inner + outer)) / (zone.cell ?? depth)))
  const cells = zone.border
    ? (() => { const make = borderCells(zone, mulberry32(zone.seed ?? 1)); return Array.from({ length: count }, (_, k) => make(false, 0, k)) })()
    : layoutFloorTileGrid(zone, 1, count)
  const from = zone.from ?? 0
  const span = (zone.to ?? from + Math.PI * 2) - from
  const lerpUv = (uv, a, b) => {
    const top = [uv[0][0] + (uv[1][0] - uv[0][0]) * a, uv[0][1] + (uv[1][1] - uv[0][1]) * a]
    const low = [uv[3][0] + (uv[2][0] - uv[3][0]) * a, uv[3][1] + (uv[2][1] - uv[3][1]) * a]
    return [top[0] + (low[0] - top[0]) * b, top[1] + (low[1] - top[1]) * b]
  }
  const out = []
  cells.forEach((cell, i) => {
    const full = record(null, cell)
    const at = (a, r) => [cx + Math.cos(a) * r, cz + Math.sin(a) * r]
    for (let s = 0; s < RING_SPLIT; s += 1) {
      const a0 = from + ((i + s / RING_SPLIT) / count) * span
      const a1 = from + ((i + (s + 1) / RING_SPLIT) / count) * span
      const cut = (uv) => uv && [lerpUv(uv, s / RING_SPLIT, 0), lerpUv(uv, (s + 1) / RING_SPLIT, 0), lerpUv(uv, (s + 1) / RING_SPLIT, 1), lerpUv(uv, s / RING_SPLIT, 1)]
      out.push({ ...full, points: [at(a0, outer), at(a1, outer), at(a1, inner), at(a0, inner)], body: cut(full.body), print: cut(full.print), part: s })
    }
  })
  return out
}

export const isFloorTileZone = (zone) => Boolean(zone?.tiles || zone?.mix || zone?.border)

/** 타일 구역 하나 → 그릴 조각 목록 { points[4], body: uv[4], tint: rgb, print: uv[4] | null, ink: rgb, alpha }. */
export function layoutFloorTiles(zone) {
  if (zone.ring) return ringZone(zone)
  return zone.border ? borderZone(zone) : gridZone(zone)
}

/** 구역이 쓰는 모든 색(파랑 금지 검사 등). */
export function floorTileZoneColors(zone) {
  return [...(zone.palette ?? []).flat(), ...(zone.accents ?? []).flat()]
}
