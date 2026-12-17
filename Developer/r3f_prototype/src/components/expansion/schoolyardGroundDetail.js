import * as THREE from 'three'
import { createGroundPaint, createGroundScatter, groundHash as hash } from './groundPaint.js'

// Stage 6 「운동장」 wear and small dressing on the pitch (2026-12-18): stepped mud in the goal mouths, worn spots where
// matches start and corners are taken, grass tufts, daisies and the balls left in the goal nets. Two draw calls.
// No colliders: everything is flat or ankle-high; the balls lie inside the goals' own collider rectangles.
const C = { dry: '#8F7048', mud: '#74532F', clod: '#553A20', bare: '#84703F', tuftDark: '#3C8A2B', tuftLight: '#8FD65A', daisy: '#F4F1E4', pink: '#E7A3B8', heart: '#E0B23C' }
// Between the sand (−4) and the white lines (−3) of SCHOOLYARD_GROUND_RENDER_ORDER, so the lines stay crisp on the mud.
export const SCHOOLYARD_WEAR_RENDER_ORDER = -3.5
const WEAR_Y = -0.0025

export function createSchoolyardGroundDetail({ layout, goals = [] }) {
  const group = new THREE.Group(); group.name = 'schoolyard-ground-detail'
  const { k, turfR, touchX, zc, goalLineZ } = layout
  const paint = createGroundPaint(), opts = { tile: 2.4 }
  const onTurf = (x, z, margin = 0.2) => Math.abs(x) < turfR - margin && Math.hypot(x, Math.max(0, Math.abs(z) - zc)) < turfR - margin

  // small bare patches all over the pitch
  for (let i = 0, n = 0; n < 15 && i < 200; i++) {
    const x = (hash(i * 2.3) - 0.5) * 2 * turfR, z = (hash(i * 4.7 + 9) - 0.5) * 2 * (goalLineZ + 2)
    if (!onTurf(x, z, 0.6) || Math.hypot(x, z) < 1) continue
    paint.stepped(x, z, 0.2 + hash(i) * 0.3, 0.12 + hash(i + 5) * 0.16, C.bare, { cell: 0.1, seed: i, ...opts }); n++
  }
  // kick-off spot, penalty spots, corners
  paint.stepped(0, 0, 0.62, 0.4, C.dry, { cell: 0.1, seed: 3, ...opts })
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) paint.stepped(sx * (touchX - 0.2), sz * (goalLineZ - 0.2), 0.5, 0.36, C.dry, { cell: 0.1, seed: sx * 3 + sz, ...opts })
  for (const g of goals) {
    const f = g.zUnits < 0 ? 1 : -1, front = g.zUnits + f * g.halfZUnits, seed = f * 7 + 11
    paint.stepped(g.xUnits, front + f * 2.2 * k, 0.5, 0.3, C.dry, { cell: 0.1, seed, ...opts })
    // mouth: dry rim, dark mud where the keeper stands, clods; runs through the goal to behind the net
    const cz = front + f * 0.28
    paint.stepped(g.xUnits, cz, g.halfXUnits + 0.75, 1.02, C.dry, { cell: 0.14, seed, rough: 0.22, ...opts })
    paint.stepped(g.xUnits - 0.1, cz + f * 0.1, g.halfXUnits + 0.15, 0.66, C.mud, { cell: 0.14, seed: seed + 2, rough: 0.3, ...opts })
    for (let i = 0; i < 16; i++) {
      const x = g.xUnits + (hash(i * 3.1 + seed) - 0.5) * 2 * (g.halfXUnits + 0.5), z = cz + (hash(i * 5.9 + seed) - 0.5) * 1.5, s = 0.07 + hash(i + seed) * 0.08
      paint.rect(x, z, s * 1.5, s, i % 3 ? C.clod : C.dry, opts)
    }
    // clods kicked out onto the grass
    for (let i = 0; i < 10; i++) { const a = hash(i * 7.7 + seed) * Math.PI * 2; paint.rect(g.xUnits + Math.cos(a) * (g.halfXUnits + 0.95), cz + Math.sin(a) * 1.15, 0.12, 0.08, i % 2 ? C.dry : C.mud, opts) }
  }
  group.add(paint.build('schoolyard-ground-wear', { y: WEAR_Y, map: 'sand', surface: 'wear', renderOrder: SCHOOLYARD_WEAR_RENDER_ORDER }))

  const scatter = createGroundScatter()
  const muddy = (x, z) => goals.some((g) => Math.abs(x - g.xUnits) < g.halfXUnits + 0.7 && Math.abs(z - g.zUnits) < 1.7)
  // tufts stand in little groups of 1–3, daisies in patches
  for (let i = 0; i < 105; i++) {
    const x = (hash(i * 1.9 + 2) - 0.5) * 2 * turfR, z = (hash(i * 3.3 + 4) - 0.5) * 2 * (zc + turfR)
    if (!onTurf(x, z) || muddy(x, z) || Math.hypot(x, z) < 0.8) continue
    for (let j = 0, n = 1 + Math.floor(hash(i * 6.1) * 3); j < n; j++) scatter.tuft(x + j * 0.17, z + (hash(i + j * 9) - 0.5) * 0.16, 0.8 + hash(i * 2 + j) * 0.5, C.tuftDark, C.tuftLight, i * 3 + j)
  }
  for (let i = 0; i < 22; i++) {
    const x = (hash(i * 8.3 + 1) - 0.5) * 2 * turfR, z = (hash(i * 2.9 + 6) - 0.5) * 2 * (zc + turfR * 0.8)
    if (!onTurf(x, z, 0.5) || muddy(x, z) || Math.hypot(x, z) < 1.2) continue
    for (let j = 0; j < 4; j++) scatter.flower(x + (hash(i * 4 + j) - 0.5) * 0.6, z + (hash(i * 5 + j * 3) - 0.5) * 0.45, 0.9 + hash(i + j) * 0.35, i % 4 ? C.daisy : C.pink, C.heart)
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
