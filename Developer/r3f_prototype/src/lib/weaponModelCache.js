import * as THREE from 'three'

// Weapon projectiles and effects mount once per fire. Building their geometry or
// toon materials inside the component (JSX <boxGeometry>, useMemo(toonMat)) meant a
// new GPU upload and new materials on every throw. Weapons share module-level
// resources instead, the way Pencil.jsx getPencilModelAssets() already does.
//
// Materials are NOT taken from the global lib/toon.js getCachedToonMat cache on
// purpose: StudioTunedGroup rewrites shared materials in place (emissive 0.14,
// outline opacity 0.96 under default tuning). A global cache entry could be shared
// by a Studio-tuned group and an untuned mesh elsewhere, and the untuned one would
// change look. Each weapon keeps its own lazily created singletons, used only by
// that weapon's model under the same Studio item, so the tuned result is identical
// for every copy.

const GEOMETRY_CTORS = Object.freeze({
  box: THREE.BoxGeometry,
  circle: THREE.CircleGeometry,
  cone: THREE.ConeGeometry,
  cylinder: THREE.CylinderGeometry,
  icosahedron: THREE.IcosahedronGeometry,
  octahedron: THREE.OctahedronGeometry,
  plane: THREE.PlaneGeometry,
  ring: THREE.RingGeometry,
  sphere: THREE.SphereGeometry,
  torus: THREE.TorusGeometry,
})

const _weaponGeoCache = new Map()

// Same arguments as the matching R3F JSX element (<coneGeometry args={[...]} />).
// Geometry is never mutated by Studio tuning, so one instance per shape is safe.
export function getWeaponGeo(kind, ...args) {
  const key = `${kind}:${args.join(',')}`
  let geometry = _weaponGeoCache.get(key)
  if (!geometry) {
    const Ctor = GEOMETRY_CTORS[kind]
    if (!Ctor) throw new Error(`Unknown weapon geometry kind: ${kind}`)
    geometry = new Ctor(...args)
    _weaponGeoCache.set(key, geometry)
  }
  return geometry
}

// Lazy module singleton: the factory runs on first use (after a WebGL-capable
// document exists), then every caller gets the same object.
export function lazyWeaponAssets(factory) {
  let assets = null
  return () => {
    if (!assets) assets = factory()
    return assets
  }
}

export function getWeaponGeoCacheSize() {
  return _weaponGeoCache.size
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    _weaponGeoCache.forEach((geometry) => geometry.dispose())
    _weaponGeoCache.clear()
  })
}
