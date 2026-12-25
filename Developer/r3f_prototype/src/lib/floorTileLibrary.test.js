import { describe, expect, it } from 'vitest'
import {
  FLOOR_TILE_ARRANGEMENTS, FLOOR_TILE_ATLAS, FLOOR_TILE_BORDERS, FLOOR_TILE_FAMILIES, FLOOR_TILE_PRINT_LIFT,
  floorTileUv, floorTileZoneColors, layoutFloorTileGrid, layoutFloorTiles,
} from './floorTileLibrary.js'
import { FLOOR_ART_DECAL_Y, FLOOR_ART_LAYER_Y } from './indoorFloorArt.js'

const palette = ['#F58A5E', '#F79B6E', '#FFC38A', '#8FD3B2']
const accents = ['#FFF0D2', '#F0825A']
const zone = (extra) => ({ rect: [0, 0, 12, 12], cell: 1, palette, accents, seed: 5, ...extra })

describe('floor tile library', () => {
  it('holds at least 64 different drawings in 8 or more families of 6 or more variants', () => {
    const big = Object.entries(FLOOR_TILE_FAMILIES).filter(([name]) => !name.includes('.'))
    expect(big.filter(([, f]) => f.bodies.length + f.prints.length >= 6).length).toBeGreaterThanOrEqual(8)
    expect(new Set(big.flatMap(([, f]) => [...f.bodies, ...f.prints])).size).toBeGreaterThanOrEqual(64)
    for (const [, f] of big) for (const id of [...f.bodies, ...f.prints, ...f.under]) expect(id).toBeLessThan(FLOOR_TILE_ATLAS.cols * FLOOR_TILE_ATLAS.rows)
  })

  it('gives the same floor for the same seed and another one for another seed', () => {
    const a = layoutFloorTiles(zone({ tiles: 'encaustic' }))
    expect(layoutFloorTiles(zone({ tiles: 'encaustic' }))).toEqual(a)
    expect(layoutFloorTiles(zone({ tiles: 'encaustic', seed: 6 }))).not.toEqual(a)
  })

  it('never puts the same drawing next to itself and uses nearly every drawing of the family', () => {
    for (const [name, family] of Object.entries(FLOOR_TILE_FAMILIES)) {
      const count = family.bodies.length + family.prints.length
      if (count < 5) continue
      for (const seed of [1, 2, 3]) {
        const N = 14
        const cells = layoutFloorTileGrid({ tiles: name, palette, accents, seed }, N, N)
        const at = (r, c) => cells[r * N + c]
        for (let r = 0; r < N; r += 1) for (let c = 0; c < N; c += 1) {
          if (c) expect(at(r, c).drawing, `${name} ${seed}`).not.toBe(at(r, c - 1).drawing)
          if (r) expect(at(r, c).drawing, `${name} ${seed}`).not.toBe(at(r - 1, c).drawing)
        }
        expect(new Set(cells.map((k) => k.drawing)).size, name).toBeGreaterThanOrEqual(count * 0.9)
      }
    }
  })

  it('gives every tile its own tint', () => {
    const cells = layoutFloorTileGrid(zone({ tiles: 'glaze' }), 12, 12)
    expect(new Set(cells.map((c) => c.tint.join())).size).toBe(144)
  })

  it('mirrors a symmetric arrangement about both axes and quilts one drawing over 2 x 2', () => {
    const R = 8
    const mirrored = layoutFloorTileGrid(zone({ tiles: 'encaustic', arrange: 'medallion', mirror: true }), R, R)
    for (let r = 0; r < R; r += 1) for (let c = 0; c < R; c += 1) {
      expect(mirrored[r * R + c].drawing).toBe(mirrored[(R - 1 - r) * R + c].drawing)
      expect(mirrored[r * R + c].drawing).toBe(mirrored[r * R + (R - 1 - c)].drawing)
    }
    const quilt = layoutFloorTileGrid(zone({ tiles: 'geometric', arrange: 'quilt', plain: 0 }), R, R)
    for (let r = 0; r < R; r += 2) for (let c = 0; c < R; c += 2) {
      const four = [quilt[r * R + c], quilt[r * R + c + 1], quilt[(r + 1) * R + c + 1], quilt[(r + 1) * R + c]]
      expect(new Set(four.map((k) => k.drawing)).size).toBe(1)
      expect(four.map((k) => (k.turn - four[0].turn + 8) % 4)).toEqual([0, 1, 2, 3])
    }
  })

  it('fills the whole rectangle for every arrangement, with whole tiles only', () => {
    for (const arrange of FLOOR_TILE_ARRANGEMENTS) {
      const tiles = layoutFloorTiles({ ...zone({ mix: { encaustic: 1, glaze: 1 } }), rect: [-3.1, 2, 4.2, 5.3], arrange })
      const area = tiles.reduce((sum, { points: [a, , c] }) => sum + (c[0] - a[0]) * (c[1] - a[1]), 0)
      expect(area, arrange).toBeCloseTo(7.3 * 3.3)
    }
  })

  it('frames a rectangle with one corner piece per corner and straight pieces that close the band', () => {
    for (const border of Object.keys(FLOOR_TILE_BORDERS)) {
      const tiles = layoutFloorTiles({ rect: [0, 0, 6, 4], border, cell: 0.5, palette, accents, seed: 1 })
      const area = tiles.reduce((sum, { points: [a, , c] }) => sum + (c[0] - a[0]) * (c[1] - a[1]), 0)
      expect(area).toBeCloseTo(6 * 4 - 5 * 3)
      expect(new Set(tiles.map((t) => t.drawing)).size).toBe(2)
    }
    const ring = layoutFloorTiles({ ring: true, center: [1, 1], inner: 2, outer: 3, tiles: 'play', palette, accents, seed: 1 })
    for (const { points } of ring) for (const [x, z] of points) expect(Math.hypot(x - 1, z - 1)).toBeLessThanOrEqual(3 + 1e-9)
  })

  it('keeps every UV inside its own atlas cell, turned or flipped', () => {
    const { cols, rows, cell } = FLOOR_TILE_ATLAS
    for (const id of [0, 37, 159]) for (let turn = 0; turn < 4; turn += 1) for (const flip of [false, true]) {
      for (const [u, v] of floorTileUv(id, turn, flip)) {
        expect(Math.floor((u * cols * cell) / cell)).toBe(id % cols)
        expect(Math.floor(((1 - v) * rows * cell) / cell)).toBe(Math.floor(id / cols))
      }
    }
  })

  it('keeps the print of a layer under the next layer and under the decals', () => {
    FLOOR_ART_LAYER_Y.forEach((y, i) => expect(y + FLOOR_TILE_PRINT_LIFT).toBeLessThan(FLOOR_ART_LAYER_Y[i + 1] ?? FLOOR_ART_DECAL_Y))
  })

  it('stops on an unknown name and lists every colour of a zone', () => {
    expect(() => layoutFloorTiles(zone({ tiles: 'marble' }))).toThrow(/marble/)
    expect(() => layoutFloorTiles({ rect: [0, 0, 1, 1], border: 'lace' })).toThrow(/lace/)
    expect(floorTileZoneColors({ palette: [['#111111'], ['#222222']], accents: ['#333333'] })).toEqual(['#111111', '#222222', '#333333'])
  })
})
