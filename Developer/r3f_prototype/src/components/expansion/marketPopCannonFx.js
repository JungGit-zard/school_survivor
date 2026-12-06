import * as THREE from 'three'
import { getToonGradient } from '../../lib/toon.js'
import { getMarketPopMachineAnchors, poseMarketPopDrum } from './marketPopMachineModel.js'

// Stage 8 뻥튀기 「뻥이요!」 (H08) — dedicated effects (2026-12-06 threemini). Rules/timing are lib/marketPopCannon.js (untouched);
// this module only draws what that state machine says. Two instance pools, made once, reused every pop (no per-frame objects,
// no runtime textures, no outline on any effect):
//   mist (transparent unlit, 1 draw call) — idle wisps from the lid seam, the 1.5 s warning ring (pale-yellow dashed circle,
//          radius = cfg.radiusUnits on the blast origin — not the red "danger" look: Rosari takes 0 damage), the white steam
//          column at the bang (≈ 1.7 u up, ≈ 0.6 s) and the ring's outward flick at the bang.
//   bits (opaque toon, 1 draw call)       — the gauge needle (slot 0) and the puffed-rice grains (20–40) that fly out, land on
//          the floor inside the radius, lie for ≈ 2.6 s and shrink away.
// Only live instances are drawn (mesh.count = live slots), so the idle cost is 6 wisps + the needle.
// The drum (board prop, marketPopMachineModel.js) is posed through poseMarketPopDrum: shake + heat during the warning,
// recoil and cool-down after the bang.

export const POP_FX = Object.freeze({
  wisps: 6,
  ringDashes: 28,
  columnPuffs: 12,
  sidePuffs: 4,
  grains: 26,
  grainRestSec: 2.6, // on the floor before shrinking (brief: 2–3 s)
  grainFadeSec: 0.35,
  columnRise: 1.7, // u above the lid (brief: 1.5–2 u)
  columnSec: 0.6, // ≈ life of the column (brief: ≈ 0.6 s)
  ringY: 0.035,
  mistOpacity: 0.62,
  heatCoolSec: 1.2,
})
export const POP_FX_COLORS = Object.freeze({ steam: '#FFFFFF', steamShade: '#E4E9EE', ring: '#FFD95E', grainA: '#F4E6C0', grainB: '#E3C077', needle: '#B3241B' })
const MIST_CAPACITY = POP_FX.wisps + POP_FX.ringDashes + POP_FX.columnPuffs + POP_FX.sidePuffs
const BITS_CAPACITY = 1 + POP_FX.grains
// needle angle (rad, 0 = dial up, + = clockwise on the face): rest pressure, full (red zone)
const NEEDLE_LOW = -1.85
const NEEDLE_HIGH = 0.95

function instancedPool(name, capacity, material) {
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), material, capacity)
  mesh.name = name
  mesh.frustumCulled = false
  mesh.count = 0
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.setColorAt(0, new THREE.Color('#ffffff')) // allocate instanceColor once
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
  mesh.userData.studioNonTunable = true
  mesh.userData.studioNonFocusable = true
  return mesh
}

/** Build the effect pools for one board (cfg = stage8.popCannon). Returns the fx handle; add fx.root to the scene. */
export function createMarketPopCannonFx(cfg) {
  const [ox, oz] = cfg.originUnits
  const anchors = getMarketPopMachineAnchors(ox, oz)
  const root = new THREE.Group(); root.name = 'market-pop-cannon-fx'
  // unlit: low-poly puffs read as soft overlapping cloud (no lit facets), the ring keeps its flat telegraph colour
  const mistMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: POP_FX.mistOpacity, depthWrite: false })
  mistMat.name = 'market-pop-mist'
  const bitsMat = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: getToonGradient(), emissive: '#ffffff', emissiveIntensity: 0.08 })
  bitsMat.name = 'market-pop-bits'
  const mist = instancedPool('market-pop-mist', MIST_CAPACITY, mistMat)
  mist.renderOrder = 3
  const bits = instancedPool('market-pop-bits', BITS_CAPACITY, bitsMat)
  root.add(mist, bits)
  const n = POP_FX.grains
  return {
    root, mist, bits, cfg, anchors,
    origin: [ox, oz], radius: cfg.radiusUnits,
    drum: null,
    lastPopCount: null, popAtMs: -Infinity, lastNowMs: null,
    wispPhase: 0, pulsePhase: 0,
    // per-pop grain flights (filled at the bang, read every frame)
    grain: { sx: new Float32Array(n), sz: new Float32Array(n), ex: new Float32Array(n), ez: new Float32Array(n), t: new Float32Array(n), h: new Float32Array(n), rest: new Float32Array(n), spin: new Float32Array(n), size: new Float32Array(n) },
    // scratch (reused)
    m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), p: new THREE.Vector3(), s: new THREE.Vector3(), c: new THREE.Color(),
    d: new THREE.Vector3(), yAxis: new THREE.Vector3(0, 1, 0), colors: {
      steam: new THREE.Color(POP_FX_COLORS.steam), steamShade: new THREE.Color(POP_FX_COLORS.steamShade), ring: new THREE.Color(POP_FX_COLORS.ring), grainA: new THREE.Color(POP_FX_COLORS.grainA),
      grainB: new THREE.Color(POP_FX_COLORS.grainB), needle: new THREE.Color(POP_FX_COLORS.needle),
    },
  }
}

/** The board's drum (marketProps popMachine.userData.popDrum) once the environment is in the scene; null detaches. */
export function attachMarketPopDrum(fx, drum) {
  if (!fx) return
  if (fx.drum && fx.drum !== drum) poseMarketPopDrum(fx.drum, 0, 0, 0, 0)
  fx.drum = drum ?? null
}

const hash = (i, seed) => { const v = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453; return v - Math.floor(v) }
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const easeOut = (u) => 1 - (1 - u) * (1 - u)
const easeOutCubic = (u) => 1 - (1 - u) * (1 - u) * (1 - u)

function seedGrains(fx, seed) {
  const g = fx.grain, [ox, oz] = fx.origin, lid = fx.anchors.lid, R = fx.radius
  for (let i = 0; i < POP_FX.grains; i++) {
    // landing: uniform over the ring 0.8 … R − 0.1 around the blast origin (outside the machine's own rectangle)
    const a = (i / POP_FX.grains) * Math.PI * 2 + hash(i, seed) * 0.9
    const r = Math.sqrt(0.8 * 0.8 + hash(i + 31, seed) * ((R - 0.1) * (R - 0.1) - 0.64))
    g.sx[i] = lid[0] + (hash(i + 7, seed) - 0.5) * 0.12
    g.sz[i] = lid[2] + (hash(i + 11, seed) - 0.5) * 0.12
    g.ex[i] = ox + Math.cos(a) * r
    g.ez[i] = oz + Math.sin(a) * r
    g.t[i] = 0.32 + hash(i + 13, seed) * 0.38
    g.h[i] = 0.55 + hash(i + 17, seed) * 0.95
    g.rest[i] = POP_FX.grainRestSec + (hash(i + 19, seed) - 0.5) * 0.5
    g.spin[i] = hash(i + 23, seed) * 6.28
    g.size[i] = 0.045 + hash(i + 29, seed) * 0.02
  }
}

function put(fx, mesh, k, x, y, z, sx, sy, sz, color, q = null) {
  fx.p.set(x, y, z); fx.s.set(sx, sy, sz)
  mesh.setMatrixAt(k, fx.m.compose(fx.p, q ?? fx.q.identity(), fx.s))
  mesh.setColorAt(k, color)
}

/**
 * One frame. cannon = lib/marketPopCannon state (phase, warnStartMs, popAtMs, popCount), nowMs = game clock (ms).
 * Pure function of the state + clock apart from the smooth phases (wisps, ring pulse) and the seeded grain flights.
 */
export function updateMarketPopCannonFx(fx, cannon, nowMs) {
  if (!fx || !cannon) return
  const dt = fx.lastNowMs == null ? 0 : Math.max(0, Math.min(0.1, (nowMs - fx.lastNowMs) / 1000))
  fx.lastNowMs = nowMs
  if (fx.lastPopCount == null) fx.lastPopCount = cannon.popCount
  if (cannon.popCount !== fx.lastPopCount) {
    fx.lastPopCount = cannon.popCount
    fx.popAtMs = Math.min(nowMs, cannon.popAtMs)
    seedGrains(fx, cannon.popCount)
  }
  const t = nowMs / 1000
  const warning = cannon.phase === 'warning'
  const span = Math.max(1, cannon.popAtMs - cannon.warnStartMs)
  const p = warning ? clamp01((nowMs - cannon.warnStartMs) / span) : 0
  const since = (nowMs - fx.popAtMs) / 1000 // s after the last bang (Infinity before the first)
  const A = fx.anchors, side = A.side

  // ── drum: shake + heat (warning), recoil + cool-down (after the bang) ──
  let heat = 0, amp = 0, kick = 0
  if (warning) { heat = p * p * (3 - 2 * p); amp = 0.004 + 0.022 * p }
  else if (since >= 0 && since < POP_FX.heatCoolSec) heat = 1 - since / POP_FX.heatCoolSec
  if (!warning && since >= 0 && since < 0.18) kick = -side * 0.06 * (1 - since / 0.18)
  const shx = amp * Math.sin(t * 81.7) + kick, shy = amp * 0.5 * Math.sin(t * 106.8 + 1), shz = amp * Math.sin(t * 69.1 + 2)
  poseMarketPopDrum(fx.drum, shx, shy, shz, heat)

  // ── bits: needle (slot 0) + grains ──
  const bits = fx.bits, col = fx.colors
  const rest = NEEDLE_LOW + 0.22 + 0.05 * Math.sin(t * 2.3)
  let ang = rest
  if (warning) ang = rest + (NEEDLE_HIGH - rest) * (p * p * (3 - 2 * p)) + 0.06 * p * Math.sin(t * 47)
  else if (since >= 0 && since < 0.45) ang = NEEDLE_HIGH + (rest - NEEDLE_HIGH) * easeOut(since / 0.45)
  {
    const g = A.gauge, ca = Math.cos(ang), sa = Math.sin(ang)
    fx.d.set(g.up[0] * ca + g.right[0] * sa, g.up[1] * ca + g.right[1] * sa, g.up[2] * ca + g.right[2] * sa)
    fx.q.setFromUnitVectors(fx.yAxis, fx.d)
    const L = 0.036, lift = 0.026
    put(fx, bits, 0, g.c[0] + g.n[0] * lift + fx.d.x * L + shx, g.c[1] + g.n[1] * lift + fx.d.y * L + shy, g.c[2] + g.n[2] * lift + fx.d.z * L + shz, 0.011, L * 1.05, 0.006, col.needle, fx.q)
  }
  let nb = 1
  const gr = fx.grain
  if (since >= 0 && since < 4.5) { // longest grain: flight 0.7 + rest 2.85 + fade 0.35
    for (let i = 0; i < POP_FX.grains; i++) {
      const u = since / gr.t[i]
      let x, y, z, k = gr.size[i]
      if (u < 1) {
        x = gr.sx[i] + (gr.ex[i] - gr.sx[i]) * u
        z = gr.sz[i] + (gr.ez[i] - gr.sz[i]) * u
        y = A.lid[1] + (POP_FX.ringY + 0.02 - A.lid[1]) * u + 4 * gr.h[i] * u * (1 - u)
      } else {
        const onFloor = since - gr.t[i]
        if (onFloor > gr.rest[i] + POP_FX.grainFadeSec) continue
        if (onFloor > gr.rest[i]) k *= 1 - (onFloor - gr.rest[i]) / POP_FX.grainFadeSec
        x = gr.ex[i]; z = gr.ez[i]; y = POP_FX.ringY + 0.02
      }
      fx.e.set(gr.spin[i] + (u < 1 ? u * 7 : 7), gr.spin[i] * 1.7, 0)
      fx.q.setFromEuler(fx.e)
      put(fx, bits, nb++, x, y, z, k * 1.15, k * 0.85, k, i % 3 === 0 ? col.grainB : col.grainA, fx.q)
    }
  }
  bits.count = nb
  bits.instanceMatrix.needsUpdate = true
  bits.instanceColor.needsUpdate = true

  // ── mist: wisps, warning ring, steam column ──
  const mist = fx.mist
  let nm = 0
  const lid = A.lid
  const afterBang = since >= 0 && since < 0.75
  if (!afterBang) {
    const speed = 0.35 + 1.1 * p
    fx.wispPhase += dt * speed
    const size = 0.055 * (1 + 0.9 * p), rise = 0.45 * (1 + 0.7 * p)
    for (let i = 0; i < POP_FX.wisps; i++) {
      const u = (fx.wispPhase + i / POP_FX.wisps) % 1
      const fromGauge = i % 3 === 2 // every third wisp hisses out of the gauge valve
      const bx = fromGauge ? A.gauge.c[0] : lid[0] - side * 0.02, by = fromGauge ? A.gauge.c[1] + 0.06 : lid[1] + 0.18, bz = fromGauge ? A.gauge.c[2] : lid[2]
      const sway = Math.sin(t * 1.7 + i * 2.1) * 0.05
      const grow = size * (0.45 + u * 1.25) * (u < 0.75 ? 1 : (1 - u) / 0.25)
      put(fx, mist, nm++, bx + sway + shx, by + u * rise + shy, bz + u * 0.12 + shz, grow, grow * 0.85, grow, i % 2 ? col.steamShade : col.steam)
    }
  }
  const [ox, oz] = fx.origin, R = fx.radius
  const flick = !warning && since >= 0 && since < 0.22
  if (warning || flick) {
    fx.pulsePhase += dt * Math.PI * 2 * (2 + 5 * p)
    const shown = warning ? Math.min(POP_FX.ringDashes, Math.ceil((p / 0.18) * POP_FX.ringDashes)) : POP_FX.ringDashes
    const pulse = warning ? 1 + 0.22 * Math.sin(fx.pulsePhase) * (0.4 + 0.6 * p) : 1 - since / 0.22
    const rr = flick ? R + 0.45 * (since / 0.22) : R
    const arc = (Math.PI * 2 * rr) / POP_FX.ringDashes
    const rot = t * 0.35
    for (let k = 0; k < shown; k++) {
      const th = (k / POP_FX.ringDashes) * Math.PI * 2 + rot
      fx.q.setFromAxisAngle(fx.yAxis, -(th + Math.PI / 2))
      put(fx, mist, nm++, ox + Math.cos(th) * rr, POP_FX.ringY, oz + Math.sin(th) * rr, arc * 0.3 * Math.max(0.2, pulse), 0.012, 0.075 * (0.8 + 0.35 * pulse), col.ring, fx.q)
    }
  }
  if (afterBang) {
    for (let j = 0; j < POP_FX.columnPuffs; j++) {
      const life = POP_FX.columnSec * (0.92 + (j % 4) * 0.1)
      const u = (since - j * 0.012) / life
      if (u < 0 || u >= 1) continue
      const tier = 0.55 + 0.45 * (j / (POP_FX.columnPuffs - 1))
      const jitter = (hash(j, 3) - 0.5) * 0.22
      // big from the first frame and front-loaded (cubic ease): the bang reads at once, then the column climbs and thins
      const size = (0.24 + 0.26 * u + 0.08 * hash(j, 5)) * (u < 0.7 ? 1 : (1 - u) / 0.3)
      put(fx, mist, nm++, lid[0] + side * (0.06 + 0.2 * u) + jitter, lid[1] + 0.08 + POP_FX.columnRise * tier * easeOutCubic(u), lid[2] + (hash(j, 9) - 0.5) * 0.2, size, size * 0.9, size, j % 3 === 1 ? col.steamShade : col.steam)
    }
    // the blast out of the lid into the catch cage: a fan of puffs (15° … 75° above the cage line)
    for (let j = 0; j < POP_FX.sidePuffs; j++) {
      const u = since / 0.45
      if (u >= 1) continue
      const a = (15 + 20 * j) * (Math.PI / 180), reach = 0.2 + 0.75 * easeOutCubic(u)
      const size = (0.2 + 0.22 * u) * (u < 0.6 ? 1 : (1 - u) / 0.4)
      put(fx, mist, nm++, lid[0] + side * Math.cos(a) * reach, lid[1] + Math.sin(a) * reach * 0.8, lid[2] + (j - 1.5) * 0.09, size, size * 0.85, size, col.steam)
    }
  }
  mist.count = nm
  mist.instanceMatrix.needsUpdate = true
  mist.instanceColor.needsUpdate = true
}

/** Back to rest (drum cold and still, no effects) — stage change, game over, unmount. */
export function resetMarketPopCannonFx(fx) {
  if (!fx) return
  poseMarketPopDrum(fx.drum, 0, 0, 0, 0)
  fx.mist.count = 0
  fx.bits.count = 0
  fx.popAtMs = -Infinity
  fx.lastNowMs = null
}

export function disposeMarketPopCannonFx(fx) {
  if (!fx) return
  resetMarketPopCannonFx(fx)
  fx.drum = null
  for (const mesh of [fx.mist, fx.bits]) { mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose?.() }
}

/** Worst case (every pool slot live at once): draw calls and triangles of the effects. */
export function marketPopCannonFxWorstCase(fx) {
  const tri = (m) => (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3
  return { drawCalls: 2, triangles: tri(fx.mist) * MIST_CAPACITY + tri(fx.bits) * BITS_CAPACITY, mistCapacity: MIST_CAPACITY, bitsCapacity: BITS_CAPACITY }
}
