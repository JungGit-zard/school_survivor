// 2026-12-20 (opt1220 gap #3): the crowd's per-part pose is baked into rows (lib/crowdPartPose.js) instead of a THREE
// matrix chain per part per frame. Studio parity guard: for EVERY zombie type the instanced crowd draws, every state, a
// range of walk times and random Studio part/root tunings, the new matrices must equal the old chain's. A new type whose
// part rows carry something the baked path does not know fails here.
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'

let frameCb = null
const effects = []
vi.mock('react', async (orig) => {
  const real = await orig()
  return { ...real, useMemo: (f) => f(), useRef: (v) => ({ current: v }), useEffect: (f) => { effects.push(f) }, useLayoutEffect: (f) => { f() } }
})
vi.mock('../lib/toon.js', async (orig) => ({ ...(await orig()), getToonGradient: () => new THREE.DataTexture(new Uint8Array(4), 1, 1) }))
vi.mock('@react-three/fiber', () => ({
  useFrame: (cb) => { frameCb = cb },
  useThree: () => ({ camera: new THREE.PerspectiveCamera() }),
  useLoader: () => new THREE.Texture(),
}))
vi.mock('@react-three/drei', () => { const useGLTF = () => null; useGLTF.preload = () => {}; return { useGLTF } })
globalThis.window = globalThis.window || { addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true }, navigator: globalThis.navigator ?? { userAgent: 'node', platform: '', maxTouchPoints: 0 } }

const { default: ZombieInstanceLayer, PART_COUNT, PART_MESH, buildPooledPoseRows, getPooledPoseSource, resolvePooledZombieVisual } = await import('./ZombieInstanceLayer.jsx')
const { CROWD_POSE_PHASES, CROWD_POSE_ROW, composeCrowdPartFrame, writeCrowdPartMatrix } = await import('../lib/crowdPartPose.js')
const { composeStudioPartMultiplier, composeStudioPartOffset, getStudioTransformProps } = await import('./StudioTunedGroup.jsx')
const { applyPooledZombieStudioPartTunings, getPooledEnemyAnimationTime, pooledZombiePartSlotsForNumericPath, shouldRenderPooledEnemyPart, getPooledEnemyRenderTier, ENEMY_RENDER_NEAR } = await import('./PooledEnemyVisuals.js')
const { composeStudioPartTransformCache } = await import('./StudioTunedGroup.jsx')
const { commitFirebaseStudioRuntime } = await import('../lib/studioRuntimeState.js')
const { enemyPool, playerPos, screenBounds } = await import('../lib/refs.js')

// ---- The old per-frame chain, verbatim (ZombieInstanceLayer.jsx before 2026-12-20) ----
const SCREEN_RUNNER_TYPES = new Set([7, 8, 13, 14])
function legacySetPartRotation(dst, key, time, type, state, posed = 0) {
  if (SCREEN_RUNNER_TYPES.has(type)) {
    const stride = Math.sin(time * 13.5); const pump = Math.sin(time * 13.5 + Math.PI)
    const chase = type === 13 || type === 14
    if (key === 'armL') return dst.set((chase ? -1.18 : -1.05) + pump * .5, 0, (chase ? -.20 : -.22) + Math.sin(time * 6.5) * .08)
    if (key === 'armR') return dst.set((chase ? -1.50 : -1.05) - pump * .5, 0, (chase ? .20 : .22) - Math.sin(time * 6.5) * .08)
    if (key === 'shortsL' || key === 'shoeL' || key === 'soleL') return dst.set(stride * .82, 0, 0)
    if (key === 'shortsR' || key === 'shoeR' || key === 'soleR') return dst.set(-stride * .82, 0, 0)
    if (key === 'legL') return dst.set(stride * .82, 0, 0)
    if (key === 'legR') return dst.set(-stride * .82, 0, 0)
    const torso = key === 'jersey' || key === 'body'
    return dst.set(key === 'head' ? -.08 : torso ? .36 : 0, 0, torso ? Math.sin(time * 7.2) * .055 : 0)
  }
  const planted = state === 'stun' || (posed > 0 && state === 'warn')
  const walk = planted ? 0 : Math.sin(time * (type === 2 ? 9 : type === 3 ? 5 : 7)) * (state === 'charge' ? .55 : .38)
  if (key === 'legL' || key === 'footL') return dst.set(walk, 0, 0)
  if (key === 'legR' || key === 'footR') return dst.set(-walk, 0, 0)
  if (key === 'armL' || key === 'handL') return dst.set(-1.15 + (planted ? 0 : Math.sin(time * 2.8) * .06), 0, .12)
  if (key === 'armR' || key === 'handR') return dst.set(-1.15 + (planted ? 0 : Math.sin(time * 2.8 + Math.PI) * .06), 0, -.12)
  if (key === 'head') return dst.set(0, 0, planted ? 0 : Math.sin(time * 1.6) * .07)
  return dst.set(state === 'charge' ? .45 : 0, 0, 0)
}
const e = new THREE.Euler(0, 0, 0, 'XYZ'); const translate = new THREE.Matrix4(); const rotate = new THREE.Matrix4(); const inflate = new THREE.Matrix4()
// Returns { full, parent, frame } exactly as the old loop built a, parentMats[...] and headFrame/bodyFrame.
function legacyPart(m, part, j, type, state, time, T, partBase, statePose, posed) {
  const a = m.clone(); const pose = part[7]
  translate.makeTranslation(composeStudioPartOffset(part[3][0], T[partBase]), composeStudioPartOffset(part[3][1], T[partBase + 1]), composeStudioPartOffset(part[3][2], T[partBase + 2])); a.multiply(translate)
  legacySetPartRotation(e, part[0], time, type, state, posed)
  e.set(composeStudioPartOffset(e.x, T[partBase + 3], (pose ? pose[0] : 0) + (statePose ? statePose[j][0] : 0)), composeStudioPartOffset(e.y, T[partBase + 4], (pose ? pose[1] : 0) + (statePose ? statePose[j][1] : 0)), composeStudioPartOffset(e.z, T[partBase + 5], (pose ? pose[2] : 0) + (statePose ? statePose[j][2] : 0)))
  rotate.makeRotationFromEuler(e); a.multiply(rotate)
  inflate.makeScale(composeStudioPartMultiplier(1, T[partBase + 6]), composeStudioPartMultiplier(1, T[partBase + 7]), composeStudioPartMultiplier(1, T[partBase + 8])); a.multiply(inflate)
  const parent = a.clone()
  translate.makeTranslation(part[4][0], part[4][1], part[4][2]); a.multiply(translate)
  const frame = a.clone()
  const box = part[8]; if (box) { inflate.makeScale(box[0], box[1], box[2]); a.multiply(inflate) }
  return { full: a, parent, frame }
}

function expectClose(actual, expected, label) {
  for (let n = 0; n < 16; n += 1) if (!(Math.abs(actual[n] - expected[n]) <= 2e-6 * Math.max(1, Math.abs(expected[n])))) throw new Error(`${label} element ${n}: ${actual[n]} != ${expected[n]}`)
}
let seed = 12345
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const between = (lo, hi) => lo + (hi - lo) * rnd()
function randomRoot() {
  return new THREE.Matrix4().compose(new THREE.Vector3(between(-40, 40), between(0, .5), between(-40, 40)), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, between(-7, 7), 0)), new THREE.Vector3(.33, .36, .33))
    .multiply(new THREE.Matrix4().compose(new THREE.Vector3(between(-.1, .1), between(-.1, .1), between(-.1, .1)), new THREE.Quaternion().setFromEuler(new THREE.Euler(between(-.3, .3), between(-.3, .3), between(-.3, .3))), new THREE.Vector3(between(.8, 1.2), between(.8, 1.2), between(.8, 1.2))))
}

// Every type code the crowd layer can draw box parts for (E07 = face-layer overflow uses the box body too).
const CROWD_TYPES = []
for (let code = 0; code < 256; code += 1) { const v = resolvePooledZombieVisual(code); if (v.name && (v.partCount > 0 || code === 15)) CROWD_TYPES.push(code) }
const TIMES = [0, .0167, .25, 1.3, 7.77, 61.234, 299.9]
const KNOWN_FAMILIES = new Set([undefined, 'chamfer2', 'leader', 'posed'])

describe('crowd pose rows = old THREE chain for every instanced zombie type', () => {
  it('covers the whole instanced roster', () => {
    // E01-E06, RZL/RZC, RZT/RZG, E07 overflow, E08, posed E34-E45, projectile E46-E70, RDZ — derived, not listed.
    expect(CROWD_TYPES.length).toBeGreaterThanOrEqual(45)
    expect(CROWD_TYPES).toEqual(expect.arrayContaining([1, 6, 7, 8, 13, 14, 15, 16, 37, 48, 49]))
  })

  it.each(CROWD_TYPES.map((code) => [resolvePooledZombieVisual(code).name, code]))('%s (%i): every part, state and time, with random Studio tuning', (name, type) => {
    const { parts, slotBase, posed, statePose } = getPooledPoseSource(type)
    for (const part of parts) {
      // Unsupported part data must fail here, not render differently.
      expect(part.length, `${name} ${part[0]} row length`).toBeLessThanOrEqual(9)
      expect(KNOWN_FAMILIES.has(part[6]), `${name} ${part[0]} family ${part[6]}`).toBe(true)
      for (const field of [part[2], part[3], part[4]]) expect(field.length).toBe(3)
      if (part[7] != null) expect(part[7].length).toBe(3)
      if (part[8] != null) expect(part[8].length).toBe(3)
    }
    for (let trial = 0; trial < 3; trial += 1) {
      const T = new Float32Array((type + 1) * PART_COUNT * 9)
      for (let j = 0; j < parts.length; j += 1) {
        const b = type * PART_COUNT * 9 + (slotBase + j) * 9
        const tuned = trial > 0
        for (let axis = 0; axis < 3; axis += 1) {
          T[b + axis] = tuned ? between(-.12, .12) : 0; T[b + 3 + axis] = tuned ? between(-.6, .6) : 0; T[b + 6 + axis] = tuned ? between(.6, 1.4) : 1
        }
      }
      const rows = buildPooledPoseRows(type, T)
      const m = randomRoot(); const out = new Float32Array(16); const frame = new THREE.Matrix4()
      CROWD_POSE_PHASES.forEach((phase, k) => {
        for (const time of TIMES) {
          for (let j = 0; j < parts.length; j += 1) {
            const r = (k * parts.length + j) * CROWD_POSE_ROW
            const old = legacyPart(m, parts[j], j, type, phase, time, T, type * PART_COUNT * 9 + (slotBase + j) * 9, statePose(phase), posed)
            const label = `${name} ${parts[j][0]}#${j} ${phase} t=${time} trial ${trial}`
            writeCrowdPartMatrix(out, 0, m.elements, rows, r, time)
            expectClose(out, Float32Array.from(old.full.elements), label)
            expectClose(composeCrowdPartFrame(frame, m.elements, rows, r, time, false).elements, old.parent.elements, `${label} parent`)
            expectClose(composeCrowdPartFrame(frame, m.elements, rows, r, time, true).elements, old.frame.elements, `${label} frame`)
          }
        }
      })
    }
  })
})

// ---- The live layer with real Firebase-shaped Studio tunings: the instance buffer holds the old chain's matrices ----
const tree = ZombieInstanceLayer({ resetKey: 0 })
function collect(el, out = []) {
  if (!el) return out
  if (Array.isArray(el)) { el.forEach((x) => collect(x, out)); return out }
  if (el.props?.object) out.push(el.props.object)
  if (el.props?.children) collect(el.props.children, out)
  return out
}
const bodies = collect(tree).filter((x) => x.userData?.instanceEmissive)
const outlines = collect(tree).filter((x) => x.userData?.instanceOutline && bodies.some((b) => b.instanceMatrix === x.instanceMatrix))

function studioTuningsFor(types) {
  const tunings = {}; const scratch = new Int16Array(32)
  for (const type of types) {
    const id = resolvePooledZombieVisual(type).itemId
    if (!id) continue
    tunings[id] = { positionX: .03, positionY: -.02, rotationY: 9, scale: 1.07 }
    for (const path of ['0.0.0.0.1', '0.0.0.0.2', '0.0.0.0.3', '0.0.1', '0.0.2', '0.0.3', '0.0.4', '0.1', '0.2', '0.3', '0.4', '0.5', '0.0.0.1', '0.0.0.2', '0.0.0.3', '0.0.0.4', '0.0.0.5']) {
      if (pooledZombiePartSlotsForNumericPath(type, path, scratch) > 0) tunings[`${id}::part::${path}`] = { positionX: between(-.1, .1), positionY: between(-.1, .1), rotationX: between(-25, 25), rotationZ: between(-25, 25), scaleY: between(.8, 1.25) }
    }
  }
  return tunings
}

describe('live crowd layer with Studio part tuning', () => {
  const TYPES = [1, 2, 3, 5, 7, 8, 13, 14, 16, 37, 42, 49, 60]
  it('every drawn body instance equals the old chain (all states, Studio root + part tuning)', () => {
    const tunings = studioTuningsFor(TYPES)
    expect(Object.keys(tunings).some((key) => key.includes('::part::'))).toBe(true)
    commitFirebaseStudioRuntime({ tunings }, { revision: 1 })
    effects.forEach((effect) => effect())
    playerPos.set(0, 0, 0); Object.assign(screenBounds, { minX: -20, maxX: 20, minZ: -20, maxZ: 20 })
    const scratchT = new Float32Array((256) * PART_COUNT * 9)
    let checked = 0
    for (const type of TYPES) {
      for (const [state, phase] of [[1, 'normal'], [2, 'warn'], [3, 'charge'], [4, 'stun']]) {
        for (let i = 0; i <= enemyPool.highestActive; i++) if (enemyPool.active[i]) enemyPool.despawnIndex(i, enemyPool.generation[i])
        const name = resolvePooledZombieVisual(type).name
        expect(enemyPool.spawnInto({}, { type: name, x: 1.5, y: 0, z: -1, hp: 10, maxHp: 10, visualScale: 1, yaw: .7, state, spawnTimer: 4321 })).toBe(true)
        frameCb({}, 0.016)
        const idx = enemyPool.highestActive
        const tier = getPooledEnemyRenderTier(screenBounds, 1.5, -1, 0, 0)
        expect(tier).toBe(ENEMY_RENDER_NEAR)
        const { parts, slotBase, posed, statePose } = getPooledPoseSource(type)
        // Same Studio maths as the layer's refresh(): root compose + packed part transforms.
        const tuned = resolvePooledZombieVisual(type).studioTuned
        const transform = getStudioTransformProps(tunings[resolvePooledZombieVisual(type).itemId])
        const studioRoot = !tuned ? new THREE.Matrix4() : new THREE.Matrix4().compose(new THREE.Vector3(...transform.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...transform.rotation)), new THREE.Vector3(...transform.scale))
        scratchT.fill(0); for (let n = 6; n < scratchT.length; n += 9) { scratchT[n] = 1; scratchT[n + 1] = 1; scratchT[n + 2] = 1 }
        const lift = type === 13 || type === 14 ? .333 * .45 : 0
        const m = new THREE.Matrix4().compose(new THREE.Vector3(1.5, lift, -1), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, enemyPool.yaw[idx], 0)), new THREE.Vector3(.333, .333, .333)).multiply(studioRoot)
        // Rebuild the part transforms exactly as refresh() does.
        if (tuned) applyPooledZombieStudioPartTunings(scratchT, type, PART_COUNT, resolvePooledZombieVisual(type).itemId, tunings, getStudioTransformProps, composeStudioPartTransformCache, new Int16Array(12))
        const counts = new Map()
        for (let j = 0; j < parts.length; j += 1) {
          const slot = slotBase + j
          if ((posed && resolvePooledZombieVisual(type).projectileIndex && (j === 1 || j === 2 || j === 12)) || (type === 15 && (j === 1 || j === 2)) || !shouldRenderPooledEnemyPart(type, posed ? j : slot, tier) || (parts[j][6] === 'leader' && type !== 7)) continue
          const mesh = PART_MESH[slot]; const n = counts.get(mesh) || 0; counts.set(mesh, n + 1)
          const old = legacyPart(m, parts[j], j, type, phase, getPooledEnemyAnimationTime(4321, ENEMY_RENDER_NEAR), scratchT, type * PART_COUNT * 9 + slot * 9, statePose(phase), posed)
          const got = bodies[mesh].instanceMatrix.array.subarray(n * 16, n * 16 + 16)
          expectClose(got, Float32Array.from(old.full.elements), `${name} ${parts[j][0]} ${phase}`)
          checked += 1
        }
        for (const [mesh, n] of counts) expect(bodies[mesh].count).toBe(n)
      }
    }
    expect(checked).toBeGreaterThan(400)
    // The outline hulls still read the body's matrices.
    expect(outlines.length).toBeGreaterThan(0)
  })
})
