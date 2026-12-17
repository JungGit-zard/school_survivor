import * as THREE from 'three'
import { createGroundPaint, createGroundScatter, groundHash as hash } from './groundPaint.js'
import { schoolyardLawnTone } from './schoolyardGround.js'

// Stage 6 「운동장」 wear and small dressing on the pitch (2026-12-18): worn earth in the goal mouths and where matches start
// and corners are taken, slide-tackle scrapes, grass tufts, a little clover and the balls left in the goal nets. Every worn
// patch fades into the lawn's own tone at its rim (opaque, no see-through layer). Two draw calls.
// No white flowers: they mixed with the snowflakes and read as pickups.
// No colliders: everything is flat or ankle-high; the balls lie inside the goals' own collider rectangles.
const C = { dry: '#957850', mud: '#7A5936', deep: '#664827', clod: '#573C22', pebble: '#A99474', bare: '#8A7848', tuftDark: '#3A7F33', tuftLight: '#8CC95C', clover: '#C99BC4', heart: '#A8719F' }
// Between the sand (−4) and the white lines (−3) of SCHOOLYARD_GROUND_RENDER_ORDER, so the lines stay crisp on the mud.
export const SCHOOLYARD_WEAR_RENDER_ORDER = -3.5
const WEAR_Y = -0.0025

export function createSchoolyardGroundDetail({ layout, goals = [] }) {
  const group = new THREE.Group(); group.name = 'schoolyard-ground-detail'
  const { k, turfR, touchX, zc, goalLineZ } = layout
  const paint = createGroundPaint(), opts = { tile: 2.4 }
  const onTurf = (x, z, margin = 0.2) => Math.abs(x) < turfR - margin && Math.hypot(x, Math.max(0, Math.abs(z) - zc)) < turfR - margin

  const lawn = (x, z) => schoolyardLawnTone(layout, z)
  // small bare patches and long slide-tackle scrapes all over the pitch
  const placed = []
  for (let i = 0, n = 0; n < 13 && i < 200; i++) {
    const x = (hash(i * 2.3) - 0.5) * 2 * turfR, z = (hash(i * 4.7 + 9) - 0.5) * 2 * (goalLineZ + 2)
    if (!onTurf(x, z, 0.6) || Math.hypot(x, z) < 1.4 || placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 1.7)) continue
    placed.push([x, z])
    const scrape = n % 3 === 1
    paint.soft(x, z, scrape ? 0.62 : 0.3 + hash(i) * 0.24, scrape ? 0.13 : 0.16 + hash(i + 5) * 0.14, C.bare, lawn, { n: 11, seed: i, core: 0.35, yaw: scrape ? (hash(i * 3) - 0.5) * 2.4 : 0, ...opts }); n++
  }
  // kick-off spot, penalty spots, corners
  paint.soft(0, 0, 0.74, 0.46, C.dry, lawn, { n: 14, seed: 3, core: 0.5, ...opts })
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) paint.soft(sx * (touchX - 0.2), sz * (goalLineZ - 0.2), 0.62, 0.46, C.dry, lawn, { n: 12, seed: sx * 3 + sz, core: 0.45, ...opts })
  const clod = (x, z, r, hex, seed) => paint.poly(Array.from({ length: 5 }, (_, i) => { const a = (i / 5 + hash(seed) * 0.2) * Math.PI * 2, d = r * (0.7 + hash(seed * 3 + i) * 0.5); return [x + Math.cos(a) * d * 1.3, z + Math.sin(a) * d * 0.8] }), hex, opts.tile)
  for (const g of goals) {
    const f = g.zUnits < 0 ? 1 : -1, front = g.zUnits + f * g.halfZUnits, seed = f * 7 + 11
    paint.soft(g.xUnits, front + f * 2.2 * k, 0.56, 0.34, C.dry, lawn, { n: 12, seed, core: 0.45, ...opts })
    // mouth: dry earth fading into the grass, trodden mud where the keeper stands, two hollows; it runs under the net
    const cz = front + f * 0.3, w = g.halfXUnits
    paint.soft(g.xUnits, cz, w + 0.95, 1.22, C.dry, lawn, { n: 28, seed, rough: 0.26, core: 0.78, ...opts })
    paint.soft(g.xUnits - 0.1, cz + f * 0.06, w + 0.2, 0.74, C.mud, C.dry, { n: 22, seed: seed + 2, core: 0.74, ...opts })
    for (const s of [-1, 1]) paint.soft(g.xUnits + s * w * 0.42, cz + f * (0.02 + 0.1 * s), 0.5, 0.2, C.deep, C.mud, { n: 10, seed: seed + s, core: 0.5, ...opts })
    for (let i = 0; i < 14; i++) clod(g.xUnits + (hash(i * 3.1 + seed) - 0.5) * 2 * (w + 0.4), cz + (hash(i * 5.9 + seed) - 0.5) * 1.3, 0.035 + hash(i + seed) * 0.04, i % 3 ? C.clod : C.pebble, i + seed)
    // clods kicked out onto the grass
    for (let i = 0; i < 9; i++) { const a = hash(i * 7.7 + seed) * Math.PI * 2; clod(g.xUnits + Math.cos(a) * (w + 1.1), cz + Math.sin(a) * 1.3, 0.045, i % 2 ? C.dry : C.mud, i * 2 + seed) }
  }
  group.add(paint.build('schoolyard-ground-wear', { y: WEAR_Y, map: 'sand', surface: 'wear', renderOrder: SCHOOLYARD_WEAR_RENDER_ORDER }))

  const scatter = createGroundScatter()
  const muddy = (x, z) => goals.some((g) => Math.abs(x - g.xUnits) < g.halfXUnits + 0.7 && Math.abs(z - g.zUnits) < 1.7)
  // tufts grow in clumps and leave the middle of the pitch, where the fight is, open
  for (let i = 0; i < 46; i++) {
    const x = (hash(i * 1.9 + 2) - 0.5) * 2 * turfR, z = (hash(i * 3.3 + 4) - 0.5) * 2 * (zc + turfR)
    if (!onTurf(x, z) || muddy(x, z) || Math.hypot(x, z) < 2.4) continue
    for (let j = 0, n = 2 + Math.floor(hash(i * 6.1) * 4); j < n; j++) scatter.tuft(x + (hash(i * 5 + j) - 0.5) * 0.6, z + (hash(i + j * 9) - 0.5) * 0.34, 0.75 + hash(i * 2 + j) * 0.55, C.tuftDark, C.tuftLight, i * 3 + j)
  }
  // a few low clover patches near the touchlines
  for (let i = 0, n = 0; n < 6 && i < 60; i++) {
    const x = (hash(i * 8.3 + 1) > 0.5 ? 1 : -1) * (turfR - 0.6 - hash(i * 2.2) * 1.1), z = (hash(i * 2.9 + 6) - 0.5) * 2 * zc
    if (!onTurf(x, z, 0.4) || muddy(x, z)) continue
    for (let j = 0; j < 4; j++) scatter.flower(x + (hash(i * 4 + j) - 0.5) * 0.5, z + (hash(i * 5 + j * 3) - 0.5) * 0.36, 0.7 + hash(i + j) * 0.25, C.clover, C.heart)
    n++
  }
  // tufts hugging the goal posts, two balls in each net
  for (const g of goals) {
    for (const s of [-1, 1]) for (let j = 0; j < 3; j++) scatter.tuft(g.xUnits + s * (g.halfXUnits + 0.95 + j * 0.15), g.zUnits + (j - 1) * 0.24, 1.2, C.tuftDark, C.tuftLight, j + s * 5)
    scatter.ball(g.xUnits - 0.85, g.zUnits + 0.05, 0.16, '#F7F5EE', '#2E3238')
    scatter.ball(g.xUnits + 1.05, g.zUnits - 0.1, 0.16, '#F7F5EE', '#2F66B0')
  }
  group.add(scatter.build('schoolyard-ground-scatter'))
  group.updateMatrixWorld(true)
  for (const m of group.children) m.updateMatrix()
  return group
}
