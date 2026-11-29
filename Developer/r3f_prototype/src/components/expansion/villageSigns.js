import * as THREE from 'three'
import { getToonGradient } from '../../lib/toon.js'

// Stage 7 「학교 앞 마을」 lettering (2026-11-29, phase A): every shop sign, the school name board, the school-zone
// sign and the big white 「어린이 보호구역」 road lettering come from ONE generated canvas atlas (no downloaded
// font or image — the browser's own sans-serif, so Korean renders on Windows/Android/iOS), drawn as ONE merged
// mesh per group (props: vertical boards; ground: road paint). Cells are 4:1, so every text quad is 4:1 too.
// Without a 2D canvas (tests, very old WebViews) no text mesh is built; the coloured boards stay as they are.

const CELL_W = 512, CELL_H = 128, COLS = 2, ROWS = 9
// id → text, colours. bg null = transparent (road paint). Order = atlas slot.
export const VILLAGE_SIGN_CELLS = Object.freeze([
  { id: 'roadZone', text: '어린이 보호구역', fg: '#F7F4EA', bg: null },
  { id: 'school', text: '새싹초등학교', fg: '#2E2A24', bg: '#EDE6D2', border: '#8A7650' },
  { id: 'stationery', text: '문방구', fg: '#FFFFFF', bg: '#2F6DB5', border: '#F2C94C' },
  { id: 'stationerySub', text: '문구 · 완구 · 뽑기', fg: '#24324A', bg: '#FFE27A' },
  { id: 'snack', text: '분식', fg: '#FFFFFF', bg: '#D2452F', border: '#FFE27A' },
  { id: 'snackSub', text: '떡볶이 · 순대 · 튀김', fg: '#5A2A10', bg: '#FFD9A6' },
  { id: 'academy', text: '수학학원', fg: '#1F3557', bg: '#F4F6F8', border: '#1F3557' },
  { id: 'store', text: '편의점 24', fg: '#FFFFFF', bg: '#1E9C8A', border: '#F4F6F8' },
  { id: 'zoneSign', text: '어린이 보호구역', fg: '#D2302A', bg: '#FFFFFF', border: '#D2302A' },
  { id: 'busStop', text: '버스 정류장', fg: '#FFFFFF', bg: '#2F6DB5' },
  { id: 'aboardStationery', text: '뽑기 500원', fg: '#24324A', bg: '#FFFFFF', border: '#2F6DB5' },
  { id: 'aboardSnack', text: '떡볶이 1000원', fg: '#5A2A10', bg: '#FFFFFF', border: '#D2452F' },
  { id: 'roadSlow', text: '천천히', fg: '#F7F4EA', bg: null },
  // Vertical banner signs (세로 간판): drawn stacked top-to-bottom; use signs.verticalFacingCamera (quad 1:4).
  { id: 'stationeryV', text: '문방구', fg: '#FFFFFF', bg: '#2F6DB5', border: '#F2C94C', vertical: true },
  { id: 'snackV', text: '분식', fg: '#FFFFFF', bg: '#D2452F', border: '#FFE27A', vertical: true },
  { id: 'storeV', text: '편의점', fg: '#FFFFFF', bg: '#1E9C8A', border: '#F4F6F8', vertical: true },
  { id: 'academyV', text: '수학학원', fg: '#1F3557', bg: '#F4F6F8', border: '#1F3557', vertical: true },
])

let _atlas = null
// Returns { material, uv(id) } or false (no canvas text support).
export function getVillageSignAtlas() {
  if (_atlas !== null) return _atlas
  _atlas = false
  if (typeof document === 'undefined') return _atlas
  const canvas = document.createElement('canvas'); canvas.width = CELL_W * COLS; canvas.height = CELL_H * ROWS
  const ctx = canvas.getContext?.('2d')
  if (!ctx || typeof ctx.fillText !== 'function' || typeof ctx.measureText !== 'function') return _atlas
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  const slots = new Map()
  VILLAGE_SIGN_CELLS.forEach((cell, i) => {
    const cx = (i % COLS) * CELL_W, cy = Math.floor(i / COLS) * CELL_H
    if (cell.bg) {
      ctx.fillStyle = cell.border ?? cell.bg; ctx.fillRect(cx, cy, CELL_W, CELL_H)
      if (cell.border) { ctx.fillStyle = cell.bg; ctx.fillRect(cx + 8, cy + 8, CELL_W - 16, CELL_H - 16) }
    }
    const FONT = '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif'
    if (cell.vertical) {
      // Characters stacked along the cell width, each turned 90° counter-clockwise: on a quad whose text-right
      // axis points down (verticalFacingCamera) they read upright, first character on top.
      const chars = [...cell.text], step = CELL_W / chars.length, size = Math.min(CELL_H * 0.78, step * 0.86)
      ctx.font = `900 ${Math.floor(size)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = cell.fg
      chars.forEach((ch, k) => {
        ctx.save?.(); ctx.translate?.(cx + step * (k + 0.5), cy + CELL_H / 2); ctx.rotate?.(-Math.PI / 2); ctx.fillText(ch, 0, 3); ctx.restore?.()
      })
      slots.set(cell.id, { u0: cx / canvas.width, u1: (cx + CELL_W) / canvas.width, v0: 1 - (cy + CELL_H) / canvas.height, v1: 1 - cy / canvas.height })
      return
    }
    // Fit the text to 88 % of the cell width (bold, as big as the height allows).
    let size = 92
    ctx.font = `900 ${size}px "Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif`
    const width = ctx.measureText(cell.text).width || 1
    if (width > CELL_W * 0.88) size = Math.floor(size * CELL_W * 0.88 / width)
    ctx.font = `900 ${size}px "Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif`
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = cell.fg
    ctx.fillText(cell.text, cx + CELL_W / 2, cy + CELL_H / 2 + 4)
    // uv rect (flipY: canvas top = v 1)
    slots.set(cell.id, { u0: cx / canvas.width, u1: (cx + CELL_W) / canvas.width, v0: 1 - (cy + CELL_H) / canvas.height, v1: 1 - cy / canvas.height })
  })
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4
  texture.name = 'village-sign-atlas'
  const material = new THREE.MeshToonMaterial({ map: texture, gradientMap: getToonGradient(), emissive: '#ffffff', emissiveMap: texture, emissiveIntensity: 0.22, alphaTest: 0.5, side: THREE.FrontSide })
  material.name = 'village-sign-lettering'
  // Same stencil as the ground paint (outline hulls are not stencil-tested over it).
  material.stencilWrite = true; material.stencilRef = 1; material.stencilFunc = THREE.AlwaysStencilFunc; material.stencilZPass = THREE.ReplaceStencilOp
  _atlas = { material, texture, uv: (id) => slots.get(id) ?? null }
  return _atlas
}

// Collects 4:1 text quads, then builds ONE mesh. A quad = centre, right (text +x) and up (text top) unit
// vectors, width (height = width / 4). Normal = right × up (towards the reader).
export function createSignQuadBuilder() {
  const quads = []
  const api = {
    add(id, center, right, up, width) { quads.push({ id, c: new THREE.Vector3(...center), r: new THREE.Vector3(...right).normalize(), u: new THREE.Vector3(...up).normalize(), w: width }) },
    // Vertical board facing +z (towards the game camera).
    facingCamera(id, x, y, z, width) { api.add(id, [x, y, z], [1, 0, 0], [0, 1, 0], width) },
    // Vertical board on a wall facing +x (side = 1) or −x (side = −1); text reads from the arena side.
    facingSide(id, side, x, y, z, width) { api.add(id, [x, y, z], [0, 0, -side], [0, 1, 0], width) },
    // Flat on the ground, top of the text towards −z (reads from the camera).
    onGround(id, x, y, z, width) { api.add(id, [x, y, z], [1, 0, 0], [0, 0, -1], width) },
    // Vertical banner (1 wide × 4 tall) facing +z, for the `vertical` cells: height = 4 × width.
    verticalFacingCamera(id, x, y, z, height) { api.add(id, [x, y, z], [0, -1, 0], [1, 0, 0], height) },
    count: () => quads.length,
    build(name) {
      const atlas = getVillageSignAtlas()
      if (!atlas || !quads.length) return null
      const pos = [], nor = [], uv = [], idx = []
      const n = new THREE.Vector3(), corner = new THREE.Vector3()
      for (const q of quads) {
        const slot = atlas.uv(q.id); if (!slot) continue
        const hw = q.w / 2, hh = q.w / 8, base = pos.length / 3
        n.crossVectors(q.r, q.u).normalize()
        for (const [sx, sy, u, v] of [[-1, -1, slot.u0, slot.v0], [1, -1, slot.u1, slot.v0], [1, 1, slot.u1, slot.v1], [-1, 1, slot.u0, slot.v1]]) {
          corner.copy(q.c).addScaledVector(q.r, sx * hw).addScaledVector(q.u, sy * hh)
          pos.push(corner.x, corner.y, corner.z); nor.push(n.x, n.y, n.z); uv.push(u, v)
        }
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      g.setIndex(idx); g.computeBoundingSphere()
      const mesh = new THREE.Mesh(g, atlas.material); mesh.name = name
      mesh.userData.schoolyardOwnedGeometry = true; mesh.renderOrder = 2
      return mesh
    },
  }
  return api
}
