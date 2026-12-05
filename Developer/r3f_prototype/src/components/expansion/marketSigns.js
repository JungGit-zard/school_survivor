import * as THREE from 'three'
import { getToonGradient } from '../../lib/toon.js'

// Stage 8 「새싹 상점가」 lettering (2026-12-05, phase A; plan Planner/stage8_market_street_plan_20261205.md §11-1).
// Same recipe as Stage 7 (villageSigns.js): ONE generated canvas atlas (browser sans-serif, no downloaded font or image),
// 1024 × 1024, cells 256 × 64 (4 cols × 16 rows). Every text quad is 4:1 (vertical banners 1:4). All shop/stall names are
// made up; no real brand, logo or chain name. Without a 2D canvas (tests, very old WebViews) no text mesh is built.
const CELL_W = 256, CELL_H = 64, COLS = 4, ROWS = 16
const FONT = '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif'

// Shop fronts (plan §4-3): id → [name, fg, bg, border]. Each also gets a vertical banner cell `${id}V`.
export const MARKET_SHOP_SIGNS = Object.freeze({
  bunsik: ['새싹분식', '#FFFFFF', '#D2452F', '#FFE27A'],
  bakery: ['달콤제과', '#5A2A10', '#FFE9C2', '#C27A3A'],
  pharmacy: ['새싹약국', '#FFFFFF', '#2E9E5B', '#FFFFFF'],
  clothes: ['꼬까옷', '#FFFFFF', '#C2508A', '#FFD3E6'],
  arcade: ['별빛오락실', '#FFF35A', '#3A2A7A', '#FF5AD2'],
  fruit: ['싱싱청과', '#FFFFFF', '#3C8E3A', '#F2C94C'],
  oilmill: ['고소당', '#3A2410', '#F2D48A', '#8A5A2A'],
  mart: ['새싹마트', '#FFFFFF', '#1E9C8A', '#F4F6F8'],
  stationery: ['참잘했어요 문방구', '#FFFFFF', '#2F6DB5', '#F2C94C'],
  accessory: ['반짝액세서리', '#7A2A6A', '#FFE3F4', '#D25AB4'],
  florist: ['봄날꽃집', '#FFFFFF', '#E0708A', '#FFF2C2'],
  hardware: ['뚝딱철물', '#FFFFFF', '#5A6470', '#F2C230'],
})

const cells = []
const cell = (id, text, fg, bg = null, border = null, extra = {}) => cells.push({ id, text, fg, bg, border, ...extra })
// Arches
cell('archNorth', '새싹상점가', '#FFF6D8', '#C8312A', '#FFD34A')
cell('archSouth', '새싹상점가 남문', '#FFFFFF', '#2F5FB5', '#FFD34A')
cell('archSub', '어서 오세요', '#3A2410', '#FFE9A8', '#C8312A')
cell('clockTop', '새싹', '#FFFFFF', '#3C8E3A', '#FFE27A')
// Selling stalls (plan §3-4 G·O·E·H) + their pricing boards (placeholder prices: phase B defines the items).
cell('stallBungeo', '왕붕어빵', '#FFFFFF', '#2F6DB5', '#FFE27A')
cell('stallPocha', '빨간포차', '#FFF6D8', '#C8312A', '#FFD34A')
cell('stallEgg', '따순손', '#FFFFFF', '#3C8E3A', '#FFE9A8')
cell('stallHotteok', '꿀단지 호떡', '#5A2A10', '#FFD34A', '#C27A3A')
// Unattended decorative stalls (plan §4-4)
cell('stallGimbap', '김밥', '#24324A', '#BFE6F5', '#2F6DB5')
cell('stallSkewer', '닭꼬치', '#FFFFFF', '#2B2A30', '#E2583A')
cell('stallCotton', '솜사탕', '#C2508A', '#FFE3F4', '#C2508A')
cell('stallBungeoClassic', '붕어빵', '#C0281E', '#F5E6C4', '#9A6A3A')
cell('stallBungeoTent', '붕어빵', '#FFF6E6', '#F07F22', '#B8471A')
cell('away', '잠깐 자리 비움', '#2B2A30', '#FFFFFF', '#2B2A30')
cell('menuBungeo', '붕어빵 3개 2천원', '#1E1B22', '#F5E6C4', '#9A6A3A')
cell('menuPocha', '떡볶이 · 어묵', '#1E1B22', '#FFF1D6', '#C8312A')
cell('menuEgg', '계란빵 · 군고구마', '#1E1B22', '#FFF1D6', '#3C8E3A')
cell('menuHotteok', '찹쌀 꿀호떡', '#1E1B22', '#FFF1D6', '#C27A3A')
cell('menuGimbap', '꼬마김밥 한 줄', '#1E1B22', '#FFFFFF', '#2F6DB5')
cell('menuSkewer', '숯불 닭꼬치', '#FFFFFF', '#2B2A30', '#E2583A')
cell('menuCotton', '솜사탕 · 뽑기', '#C2508A', '#FFFFFF', '#C2508A')
// Gold-coin price tags (selling stalls only; the number is a placeholder until phase B)
for (const n of [1, 2, 3, 4, 5]) cell(`price${n}`, `${n}`, '#3A2410', '#FFF6D8', '#C9A227', { coin: true })
cell('popMachine', '뻥이요~', '#C8312A', '#FFF6D8', '#2B2A30')
cell('parking', '공영주차장', '#FFFFFF', '#2F5FB5', '#FFFFFF')
cell('sale', '반짝 세일!', '#FFFFFF', '#E2433A', '#FFE27A')
for (const [id, [text, fg, bg, border]] of Object.entries(MARKET_SHOP_SIGNS)) cell(id, text, fg, bg, border)
for (const [id, [text, fg, bg, border]] of Object.entries(MARKET_SHOP_SIGNS)) cell(`${id}V`, text.replace(/ .*/, ''), fg, bg, border, { vertical: true })
cell('pharmacyCross', '약', '#FFFFFF', '#2E9E5B', '#FFFFFF')
export const MARKET_SIGN_CELLS = Object.freeze(cells.map((c) => Object.freeze(c)))
if (MARKET_SIGN_CELLS.length > COLS * ROWS) throw new Error('market sign atlas overflow')

let _atlas = null
// Returns { material, uv(id) } or false (no canvas text support).
export function getMarketSignAtlas() {
  if (_atlas !== null) return _atlas
  _atlas = false
  if (typeof document === 'undefined') return _atlas
  const canvas = document.createElement('canvas'); canvas.width = CELL_W * COLS; canvas.height = CELL_H * ROWS
  const ctx = canvas.getContext?.('2d')
  if (!ctx || typeof ctx.fillText !== 'function' || typeof ctx.measureText !== 'function') return _atlas
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  const slots = new Map()
  MARKET_SIGN_CELLS.forEach((c, i) => {
    const cx = (i % COLS) * CELL_W, cy = Math.floor(i / COLS) * CELL_H
    if (c.bg) {
      ctx.fillStyle = c.border ?? c.bg; ctx.fillRect(cx, cy, CELL_W, CELL_H)
      if (c.border) { ctx.fillStyle = c.bg; ctx.fillRect(cx + 4, cy + 4, CELL_W - 8, CELL_H - 8) }
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = c.fg
    if (c.vertical) {
      const chars = [...c.text], step = CELL_W / chars.length, size = Math.min(CELL_H * 0.78, step * 0.86)
      ctx.font = `900 ${Math.floor(size)}px ${FONT}`
      chars.forEach((ch, k) => { ctx.save?.(); ctx.translate?.(cx + step * (k + 0.5), cy + CELL_H / 2); ctx.rotate?.(-Math.PI / 2); ctx.fillText(ch, 0, 2); ctx.restore?.() })
    } else if (c.coin) {
      // gold coin + number
      if (typeof ctx.arc === 'function') { ctx.fillStyle = '#E8B83A'; ctx.beginPath?.(); ctx.arc(cx + 84, cy + 32, 22, 0, Math.PI * 2); ctx.fill?.(); ctx.fillStyle = '#C9902A'; ctx.beginPath?.(); ctx.arc(cx + 84, cy + 32, 14, 0, Math.PI * 2); ctx.fill?.() }
      ctx.fillStyle = c.fg; ctx.font = `900 48px ${FONT}`; ctx.fillText(c.text, cx + 156, cy + 34)
    } else {
      let size = 46
      ctx.font = `900 ${size}px ${FONT}`
      const width = ctx.measureText(c.text).width || 1
      if (width > CELL_W * 0.88) size = Math.floor(size * CELL_W * 0.88 / width)
      ctx.font = `900 ${size}px ${FONT}`
      ctx.fillText(c.text, cx + CELL_W / 2, cy + CELL_H / 2 + 2)
    }
    slots.set(c.id, { u0: cx / canvas.width, u1: (cx + CELL_W) / canvas.width, v0: 1 - (cy + CELL_H) / canvas.height, v1: 1 - cy / canvas.height })
  })
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4
  texture.name = 'market-sign-atlas'
  const material = new THREE.MeshToonMaterial({ map: texture, gradientMap: getToonGradient(), emissive: '#ffffff', emissiveMap: texture, emissiveIntensity: 0.22, alphaTest: 0.5, side: THREE.FrontSide })
  material.name = 'market-sign-lettering'
  material.stencilWrite = false // like the village atlas: no stencil write (would cut outline hulls)
  _atlas = { material, texture, uv: (id) => slots.get(id) ?? null }
  return _atlas
}

// Collects 4:1 text quads, then builds ONE mesh. Same API as villageSigns.createSignQuadBuilder.
// build(name, { skeleton, bone }) — with a skeleton the mesh is a SkinnedMesh bound to that bone (selling-stall
// name boards ride the stall's sign bone, so a breaking stall drops its own lettering).
export function createMarketSignQuadBuilder() {
  const quads = []
  let bone = 0
  const api = {
    // Later quads ride bone i (only used when build gets a skeleton).
    bone(i) { bone = i; return api },
    add(id, center, right, up, width) { quads.push({ id, bone, c: new THREE.Vector3(...center), r: new THREE.Vector3(...right).normalize(), u: new THREE.Vector3(...up).normalize(), w: width }) },
    facingCamera(id, x, y, z, width) { api.add(id, [x, y, z], [1, 0, 0], [0, 1, 0], width) },
    // Vertical board facing +x (side = 1) or −x (side = −1).
    facingSide(id, side, x, y, z, width) { api.add(id, [x, y, z], [0, 0, -side], [0, 1, 0], width) },
    onGround(id, x, y, z, width) { api.add(id, [x, y, z], [1, 0, 0], [0, 0, -1], width) },
    verticalFacingCamera(id, x, y, z, height) { api.add(id, [x, y, z], [0, -1, 0], [1, 0, 0], height) },
    // Board turned by yaw (text normal = (sin yaw, 0, cos yaw)), tilted back by pitch.
    yawed(id, x, y, z, width, yaw, pitch = 0) {
      const r = [Math.cos(yaw), 0, -Math.sin(yaw)], u = [Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), Math.cos(yaw) * Math.sin(pitch)]
      api.add(id, [x, y, z], r, u, width)
    },
    count: () => quads.length,
    build(name, { skeleton = null } = {}) {
      const atlas = getMarketSignAtlas()
      if (!atlas || !quads.length) return null
      const pos = [], nor = [], uv = [], idx = [], bones = []
      const n = new THREE.Vector3(), corner = new THREE.Vector3()
      for (const q of quads) {
        const slot = atlas.uv(q.id); if (!slot) continue
        const hw = q.w / 2, hh = q.w / 8, base = pos.length / 3
        bones.push(q.bone, q.bone, q.bone, q.bone)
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
      let mesh
      if (skeleton) {
        const count = pos.length / 3
        const si = new Uint16Array(count * 4), sw = new Float32Array(count * 4)
        for (let i = 0; i < count; i++) { si[i * 4] = bones[i]; sw[i * 4] = 1 }
        g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4))
        mesh = new THREE.SkinnedMesh(g, atlas.material)
      } else mesh = new THREE.Mesh(g, atlas.material)
      mesh.name = name
      mesh.userData.schoolyardOwnedGeometry = true; mesh.renderOrder = 2
      return mesh
    },
  }
  return api
}
