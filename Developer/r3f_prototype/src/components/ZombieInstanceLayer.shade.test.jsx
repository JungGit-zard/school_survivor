// 2026-12-21 look gap #1 guard: EVERY zombie type the instanced crowd draws gets its per-zombie crowd shade
// (lib/crowdShade.js) on its body colour; the hit flash stays pure white and eyes are never shaded. The type list comes
// from the enemy registry (lib/enemyEntityPool.js), so a new type is covered without touching this file.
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

const { default: ZombieInstanceLayer, PART_MESH, resolvePooledZombieVisual } = await import('./ZombieInstanceLayer.jsx')
const { ENEMY_TYPE_NAMES } = await import('../lib/enemyEntityPool.js')
const { isExpansionNormalCode } = await import('../lib/expansionVisuals.js')
const { CROWD_SHADES, crowdShadeOf } = await import('../lib/crowdShade.js')
const { commitFirebaseStudioRuntime } = await import('../lib/studioRuntimeState.js')
const { enemyPool } = await import('../lib/refs.js')

function collect(el, out = []) {
  if (!el) return out
  if (Array.isArray(el)) { el.forEach((x) => collect(x, out)); return out }
  if (el.props?.object) out.push(el.props.object)
  if (el.props?.children) collect(el.props.children, out)
  return out
}
const bodies = collect(ZombieInstanceLayer({ resetKey: 0 })).filter((x) => x.userData?.instanceEmissive)

function clearPool() {
  for (let i = 0; i <= enemyPool.highestActive; i++) if (enemyPool.active[i]) enemyPool.despawnIndex(i, enemyPool.generation[i])
}
// One zombie of a type in the pool, original look, drawn once. Returns its pool slot.
function drawOne(type, flash = false) {
  clearPool()
  expect(enemyPool.spawnInto({}, { type, x: 0, y: 0, z: 1, hp: 10, maxHp: 10, visualScale: 1, runDirX: 1, runDirZ: 0, spawnTimer: 5000 })).toBe(true)
  const i = enemyPool.active.indexOf(1)
  enemyPool.look[i] = 0
  enemyPool.hitFlashTimer[i] = flash ? 200 : 0
  frameCb({}, 0.016)
  return i
}
const colorAt = (mesh, n) => { const c = new THREE.Color(); mesh.getColorAt(n, c); return c }
// The shade multiplier of a zombie as a colour (applyCrowdShade on white).
const shadeRgb = (shade) => { const s = CROWD_SHADES[shade]; return s ? [s[0] * (1 + s[1]), s[0], s[0] * (1 - s[1])] : [1, 1, 1] }

// Every registry type whose body this layer draws (bodies drawn by the face/blocky/mini/santa/expansion layers have
// 0 parts here and are guarded in lib/crowdShade.test.js).
const TYPES = ENEMY_TYPE_NAMES.map((name, code) => ({ name, code })).filter(({ name, code }) => name && !isExpansionNormalCode(code) && resolvePooledZombieVisual(code).partCount > 0)

describe('crowd shade on every instanced crowd zombie type', () => {
  commitFirebaseStudioRuntime({ tunings: {} }, { revision: 1 })
  effects.forEach((effect) => effect())

  it('covers the box crowd (fodder, runners, posed, projectile kinds)', () => {
    expect(TYPES.length).toBeGreaterThan(30)
    expect(TYPES.map((t) => t.name)).toEqual(expect.arrayContaining(['E01', 'E02', 'RZL', 'RZT', 'RZG']))
  })

  it.each(TYPES)('$name: two spawns differ only by their crowd shade; flash white; eyes untouched', ({ name, code }) => {
    const v = resolvePooledZombieVisual(code)
    const head = bodies[PART_MESH[v.slotBase]]
    const eyes = v.partRoles[1] === 'eye' && !v.hidesEyeSlots ? bodies[PART_MESH[v.slotBase + 1]] : null
    const first = drawOne(name); const shadeA = crowdShadeOf(enemyPool, first)
    // Types with part data whose body another renderer owns (bosses: boss meshes) draw nothing here at all.
    if (head.count === 0) { expect(bodies.every((mesh) => mesh.count === 0)).toBe(true); return }
    const a = colorAt(head, 0); const eyeA = eyes && colorAt(eyes, 0)
    let shadeB = shadeA; let b = a; let eyeB = eyeA
    for (let tries = 0; tries < 12 && shadeB === shadeA; tries += 1) {
      const i = drawOne(name); shadeB = crowdShadeOf(enemyPool, i); b = colorAt(head, 0); eyeB = eyes && colorAt(eyes, 0)
    }
    expect(shadeA).toBeGreaterThan(0); expect(shadeB).toBeGreaterThan(0)
    expect(shadeB).not.toBe(shadeA)
    // same base colour once each shade is divided out, and visibly different as drawn
    const ma = shadeRgb(shadeA); const mb = shadeRgb(shadeB)
    expect(a.r / ma[0]).toBeCloseTo(b.r / mb[0], 4); expect(a.g / ma[1]).toBeCloseTo(b.g / mb[1], 4); expect(a.b / ma[2]).toBeCloseTo(b.b / mb[2], 4)
    expect(a.getHex()).not.toBe(b.getHex())
    if (eyes) expect(eyeA.getHex()).toBe(eyeB.getHex())
    drawOne(name, true)
    expect(colorAt(head, 0).getHex()).toBe(0xffffff)
  })
})
