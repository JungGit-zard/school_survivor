import * as THREE from 'three'
import { expansionObstacleRotationY } from '../../lib/expansionContent.js'
import { createGroundPaint, createGroundScatter, groundHash as hash } from './groundPaint.js'
import { MARKET_GROUND_COLORS, MARKET_PATH_HALF_WIDTH, MARKET_PATH_KERB_WIDTH, MARKET_STALL_TILE } from './marketGround.js'

// Stage 8 「JY상점가」 paving design that lies UNDER the street path (2026-12-18): a two-tone checker on both alleys, kerbs of
// the plaza and gates, painted gate lines, and one solid border with a side face round every stall plot. Being a separate
// mesh below the path, none of it can cut across the bricks any more. Plus low scatter: tangerines and cabbage leaves
// that rolled off the stalls. Two draw calls, no colliders.
const C = { slabFood: '#A39786', slabGoods: '#93999C', joint: '#746F69', cabochon: '#7C5244', plotFace: '#5E4A41', plotBorder: '#CBBFA8', asphaltPatch: '#4B4E52', seam: '#36393D' }
const LEAF = ['#7FAE4E', '#A9C96C', '#5F9040']
// After the base ground (0), before the stall tiles (0.5): MARKET_GROUND_TILES_RENDER_ORDER covers the plots' insides.
export const MARKET_UNDERLAY_RENDER_ORDER = 0.4
const UNDERLAY_Y = -0.018

export function createMarketGroundDetail({ ground, obstacles = [] }) {
  const group = new THREE.Group(); group.name = 'market-ground-detail'
  const L = ground.userData.layout, path = ground.userData.streetPath ?? [], X = L.halfX, edge = X + 0.6, G = MARKET_GROUND_COLORS
  const stalls = obstacles.filter((o) => /^exp_s8_stall_/.test(o.id))
  const paint = createGroundPaint()
  // checker between the shop fronts
  const inner = X - 2.6, cols = 8, cw = (inner * 2) / cols
  for (const [[z0, z1], slab] of [[L.foodAlley, C.slabFood], [L.goodsAlley, C.slabGoods]]) {
    const rows = Math.round((z1 - z0) / cw), ch = (z1 - z0) / rows
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if ((i + j) % 2) paint.box(-inner + i * cw, -inner + (i + 1) * cw, z0 + j * ch, z0 + (j + 1) * ch, slab, { tile: 2.2 })
    for (let i = 0; i <= cols; i++) paint.box(-inner + i * cw - 0.03, -inner + i * cw + 0.03, z0, z1, C.joint)
    for (let j = 1; j < rows; j++) paint.box(-inner, inner, z0 + j * ch - 0.03, z0 + j * ch + 0.03, C.joint)
    for (let i = 1; i < cols; i++) for (let j = 1; j < rows; j++) paint.rect(-inner + i * cw, z0 + j * ch, 0.2, 0.2, C.cabochon, { yaw: Math.PI / 4 })
  }
  // repaired asphalt and painted lines at the gates, then the kerbs of the gates and the plaza
  for (const [x, z, w, d] of [[-3.4, -15.6, 2.2, 1.3], [4.6, -16.6, 1.8, 1], [1.8, 15.2, 2, 0.9]]) { paint.rect(x, z, w + 0.12, d + 0.12, C.seam); paint.rect(x, z, w, d, C.asphaltPatch) }
  // hatched keep-clear box on the gate asphalt, just inside the arch
  {
    const x0 = -3.6, x1 = 1.9, z0 = -L.halfZ + 0.5, z1 = -L.halfZ + 1.7, w = 0.08, h = z1 - z0
    for (const z of [z0, z1]) paint.box(x0, x1, z - w / 2, z + w / 2, G.line)
    for (const x of [x0, x1]) paint.box(x - w / 2, x + w / 2, z0 - w / 2, z1 + w / 2, G.line)
    for (let x = x0; x < x1 - 0.05; x += 0.7) { const t = Math.min(1, (x1 - x) / h); paint.line(x, z1, x + h * t, z1 - h * t, w, G.line) }
  }
  for (const z of L.stopLines) paint.box(-X + 0.4, X - 0.4, z - 0.12, z + 0.12, G.line)
  for (const z of [L.north[1], L.south[0], L.plaza[0], L.plaza[1]]) { paint.box(-edge, edge, z - 0.1, z + 0.1, G.kerb); paint.box(-edge, edge, z + 0.1, z + 0.19, G.pathKerbFace) }
  // stall plots: side faces first, then borders (the tiles of neighbouring stalls join into one plot)
  const T = MARKET_STALL_TILE, bw = 0.17
  for (const pass of ['face', 'border']) for (const o of stalls) {
    const yaw = expansionObstacleRotationY(o), c = Math.cos(yaw), s = Math.sin(yaw), lz = (T.front - T.back) / 2
    const x = o.xUnits + lz * s, z = o.zUnits + lz * c, w = (o.halfXUnits + T.side + bw) * 2, d = o.halfZUnits * 2 + T.front + T.back + bw * 2
    paint.rect(x, z + (pass === 'face' ? 0.11 : 0), w, d, pass === 'face' ? C.plotFace : C.plotBorder, { yaw })
  }
  group.add(paint.build('market-ground-underlay', { y: UNDERLAY_Y, map: 'paving', surface: 'market-underlay', renderOrder: MARKET_UNDERLAY_RENDER_ORDER }))

  const scatter = createGroundScatter()
  const offPath = (x, z) => path.every((p) => Math.hypot(p.x - x, p.z - z) > MARKET_PATH_HALF_WIDTH + MARKET_PATH_KERB_WIDTH + 0.12)
  stalls.forEach((o, k) => {
    const yaw = expansionObstacleRotationY(o), c = Math.cos(yaw), s = Math.sin(yaw)
    for (let i = 0; i < 12; i++) {
      const lx = (hash(k * 9.1 + i) - 0.5) * 2 * (o.halfXUnits + 0.5), lz = o.halfZUnits + 0.15 + hash(k * 4.3 + i * 2) * 0.9
      const x = o.xUnits + lx * c + lz * s, z = o.zUnits - lx * s + lz * c
      if (!offPath(x, z)) continue
      if (k % 2 && i < 5) scatter.ball(x, z, 0.085, '#F08324', null, 0)
      else scatter.leaf(x, z, 1.5, hash(i + k * 3) * 6.28, LEAF[i % 3], 0.05)
    }
  })
  // weeds in the paving joints along the kerbs
  for (let i = 0; i < 30; i++) {
    const x = (hash(i * 2.7 + 3) - 0.5) * 2 * inner, z = [L.foodAlley[0] + 0.28, L.foodAlley[1] - 0.16, L.goodsAlley[0] + 0.28, L.goodsAlley[1] - 0.16][i % 4]
    if (offPath(x, z)) scatter.tuft(x, z, 0.8 + hash(i) * 0.4, '#47702F', '#7FAE4E', i)
  }
  group.add(scatter.build('market-ground-scatter'))
  group.updateMatrixWorld(true)
  for (const m of group.children) m.updateMatrix()
  return group
}
