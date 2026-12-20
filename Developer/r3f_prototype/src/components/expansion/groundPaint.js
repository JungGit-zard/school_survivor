import * as THREE from 'three'
import { upTris, getSchoolyardGroundMaterial } from './schoolyardGround.js'

// Flat, vertex-coloured ground paint shared by the outdoor boards (Stage 6/7/8, 2026-12-18): zones, borders, inlays and
// decals of one surface become ONE mesh (one draw call). All pieces lie at one height; the mesh is drawn after the ground
// under it and never writes depth, so later pieces cover earlier ones by build order and cannot z-fight (same rule as the
// Stage 8 details mesh). Every piece keeps a real detail map; `tile` = world units per repeat for that piece.
export const groundHash = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v) }

export function createGroundPaint() {
  const P = [], UV = [], C = [], I = [], color = new THREE.Color()
  // `hex` is one colour, or a function (point index, x, z) => hex | [r, g, b] (linear) for shaded pieces
  const push = (points, tris, hex, tile = 1.6) => {
    const base = P.length / 2
    const tone = (c) => (Array.isArray(c) ? color.setRGB(c[0], c[1], c[2]) : color.set(c))
    if (typeof hex !== 'function') tone(hex)
    points.forEach(([x, z], i) => { if (typeof hex === 'function') tone(hex(i, x, z)); P.push(x, z); UV.push(x / tile, -z / tile); C.push(color.r, color.g, color.b) })
    I.push(...upTris(P, tris.map((i) => i + base)))
  }
  const api = {
    poly(points, hex, tile) { // convex polygon
      const tris = []
      for (let i = 1; i < points.length - 1; i++) tris.push(0, i, i + 1)
      push(points, tris, hex, tile)
    },
    rect(cx, cz, w, d, hex, { yaw = 0, tile } = {}) {
      const c = Math.cos(yaw), s = Math.sin(yaw), at = (x, z) => [cx + x * c + z * s, cz - x * s + z * c]
      api.poly([at(-w / 2, -d / 2), at(w / 2, -d / 2), at(w / 2, d / 2), at(-w / 2, d / 2)], hex, tile)
    },
    box(x0, x1, z0, z1, hex, opts) { api.rect((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, hex, opts) },
    line(ax, az, bx, bz, w, hex, opts) { api.rect((ax + bx) / 2, (az + bz) / 2, w, Math.hypot(bx - ax, bz - az), hex, { ...opts, yaw: Math.atan2(bx - ax, bz - az) }) },
    disc(cx, cz, r, hex, { n = 32, tile, rz = r } = {}) {
      api.poly(Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [cx + Math.cos(a) * r, cz + Math.sin(a) * rz] }), hex, tile)
    },
    ring(cx, cz, r1, r2, hex, { n = 48, a0 = 0, a1 = Math.PI * 2, tile } = {}) {
      const points = [], tris = []
      for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; points.push([cx + Math.cos(a) * r1, cz + Math.sin(a) * r1], [cx + Math.cos(a) * r2, cz + Math.sin(a) * r2]) }
      for (let i = 0; i < n; i++) { const k = i * 2; tris.push(k, k + 1, k + 2, k + 2, k + 1, k + 3) }
      push(points, tris, hex, tile)
    },
    // Patch with a soft uneven edge, still opaque: the middle is `hex`, the rim fades into `around` (the tone of the ground
    // under it: hex, or (x, z) => [r, g, b] linear), so no see-through layer is needed.
    soft(cx, cz, rx, rz, hex, around, { n = 18, seed = 1, rough = 0.3, core = 0.7, yaw = 0, tile } = {}) {
      const c = Math.cos(yaw), s = Math.sin(yaw), points = [[cx, cz]], tris = []
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, wave = Math.sin(a * 2 + seed * 1.7) * 0.3 + Math.sin(a * 3 + seed * 4.1) * 0.3 + (groundHash(seed * 13.7 + i) - 0.5) * 0.8
        const r = 1 - rough * (0.5 + 0.5 * wave), inner = r * (core + (groundHash(seed * 7.9 + i) - 0.5) * 0.16)
        for (const k of [inner, r]) { const x = Math.cos(a) * rx * k, z = Math.sin(a) * rz * k; points.push([cx + x * c + z * s, cz - x * s + z * c]) }
      }
      for (let i = 0; i < n; i++) { const a = 1 + i * 2, b = 1 + ((i + 1) % n) * 2; tris.push(0, a, b, a, a + 1, b, b, a + 1, b + 1) }
      push(points, tris, (i, x, z) => (i && i % 2 === 0 ? (typeof around === 'function' ? around(x, z) : around) : hex), tile)
    },
    quads: () => I.length / 6,
    build(name, { y, map, surface, renderOrder }) {
      const n = P.length / 2, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) { pos[i * 3] = P[i * 2]; pos[i * 3 + 1] = y; pos[i * 3 + 2] = P[i * 2 + 1]; nor[i * 3 + 1] = 1 }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
      g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(UV), 2))
      g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(C), 3))
      g.setIndex(I)
      g.computeBoundingSphere()
      const material = getSchoolyardGroundMaterial(surface, { map, color: '#ffffff', vertexColors: true })
      material.depthWrite = false
      const mesh = new THREE.Mesh(g, material)
      mesh.name = name; mesh.renderOrder = renderOrder
      mesh.userData.schoolyardOwnedGeometry = true; mesh.matrixAutoUpdate = false
      return mesh
    },
  }
  return api
}

// ── Low 3D scatter (grass tufts, flowers, leaves, balls): a few centimetres tall, no colliders, one merged mesh ──
// The material is a ground material, so it never writes the outline stencil (zombie outlines stay visible over it).
// It stays lit toon (`lit: true`): blades, flowers and balls are not flat, unlike the unlit ground under them.
export function createGroundScatter() {
  const pos = [], nor = [], uv = [], col = [], color = new THREE.Color()
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3()
  const tri = (p, q, r, normal = null) => {
    if (normal) n.fromArray(normal)
    else n.crossVectors(a.fromArray(q).sub(b.fromArray(p)), new THREE.Vector3().fromArray(r).sub(b)).normalize()
    for (const v of [p, q, r]) { pos.push(...v); nor.push(n.x, n.y, n.z); uv.push(v[0] / 1.6, (v[1] - v[2]) / 1.6); col.push(color.r, color.g, color.b) }
  }
  const api = {
    // upright blade leaning (lx, lz): a two-sided pair would double the cost, so it faces the fixed camera (+z)
    blade(x, z, h, w, hex, lx = 0, lz = 0) {
      color.set(hex)
      tri([x - w / 2, 0, z], [x + w / 2, 0, z], [x + lx, h, z + lz], [0, 0.8, 0.6])
    },
    tuft(x, z, s, dark, light, seed) {
      const j = (k) => groundHash(seed * 5.1 + k) - 0.5
      api.blade(x - 0.07 * s, z - 0.02, 0.15 * s, 0.07 * s, dark, -0.06 * s, 0)
      api.blade(x + 0.07 * s, z - 0.02, 0.17 * s, 0.07 * s, dark, 0.07 * s, 0)
      api.blade(x + 0.02 * j(1), z + 0.01, 0.22 * s, 0.08 * s, light, 0.04 * j(2), 0)
    },
    flower(x, z, s, petal, heart) {
      const y = 0.09 * s, r = 0.06 * s, q = (dx, dz, k, h, hex) => { color.set(hex); tri([x + dx - k, h, z + dz + k], [x + dx + k, h, z + dz + k], [x + dx + k, h, z + dz - k], [0, 1, 0]); tri([x + dx - k, h, z + dz + k], [x + dx + k, h, z + dz - k], [x + dx - k, h, z + dz - k], [0, 1, 0]) }
      for (const [dx, dz] of [[-r, 0], [r, 0], [0, -r], [0, r]]) q(dx, dz, 0.034 * s, y, petal)
      q(0, 0, 0.03 * s, y + 0.004, heart)
    },
    leaf(x, z, s, yaw, hex, lift = 0.02) { // flat-ish fallen leaf, one tip raised
      color.set(hex)
      const c = Math.cos(yaw), k = Math.sin(yaw), at = (lx, y, lz) => [x + lx * c + lz * k, y, z - lx * k + lz * c]
      tri(at(-0.1 * s, 0.006, 0), at(0, 0.006, 0.055 * s), at(0.11 * s, lift, 0), [0, 1, 0]); tri(at(-0.1 * s, 0.006, 0), at(0.11 * s, lift, 0), at(0, 0.006, -0.055 * s), [0, 1, 0])
    },
    ball(x, z, r, hex, patch = null, detail = 1) { // `patch` colours the middle facet of every other face (football)
      const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position
      for (let i = 0, f = 0; i < p.count; i += 3, f++) { color.set(patch && f % 8 === 1 ? patch : hex); tri(...[0, 1, 2].map((k) => [p.getX(i + k) + x, p.getY(i + k) + r * 0.9, p.getZ(i + k) + z])) }
      g.dispose()
    },
    count: () => pos.length / 9,
    build(name) {
      const g = new THREE.BufferGeometry()
      for (const [key, array, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) g.setAttribute(key, new THREE.BufferAttribute(Float32Array.from(array), size))
      g.computeBoundingSphere()
      const mesh = new THREE.Mesh(g, getSchoolyardGroundMaterial('scatter', { map: 'kerb', color: '#ffffff', vertexColors: true, lit: true }))
      mesh.name = name; mesh.userData.schoolyardOwnedGeometry = true; mesh.matrixAutoUpdate = false
      return mesh
    },
  }
  return api
}
