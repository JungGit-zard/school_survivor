// 붕어빵 노점(시안 3 「대형 붕어빵 간판 리어카」) + 붕어빵 주인아저씨 — Stage 7 「학교 앞 마을」 (2026-12-05 threemini).
// Terry 12-05: 시안 3 선택 → S7 골목 동쪽 끝에 세우고, 옆에 주인아저씨. 노점은 부서진다(VillageBungeoppangStall.jsx, 규칙 lib/bungeoppangStall.js).
// 굴러다니는 E112 리어카(lib/bungeoppangCartGeometry.js)와는 별개 물건이다.
//
// 그리는 방식 = Stage 6/7 손수 만든 소품과 같은 레시피(schoolyardProps.js): 정점 색 툰 몸(병합 1개) + 뒤집힌 껍질 외곽선(병합 1개).
// 노점과 아저씨는 몸·외곽선을 SkinnedMesh로 만들어 파트(차양·큰 붕어빵 간판 / 팔·다리·머리)를 뼈로 움직인다 — 드로콜은 그대로 2.
// 김·빛·유리·가격판·파편·붕어빵 탄에는 외곽선이 없다.
// 좌표: 원점 = 바닥 가운데, +z = 손님 쪽 앞, x = 노점 긴 방향(손잡이 = +x). 크기 = 월드 u(로사리 키 약 0.89u).
// 글자는 지어낸 일반 문구뿐(상호·로고 없음).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { getToonGradient } from '../../lib/toon.js'
import { getSchoolyardPropMaterial, getSchoolyardOutlineMaterial } from './schoolyardProps.js'
import { backgroundOutline } from '../../lib/backgroundOutline.js'

const OUTLINE = 0.03
const FONT = '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif'

export const STALL_PALETTE = Object.freeze({
  wood: '#B8743E', woodDark: '#7A4626', steel: '#C9CDD1', steelDark: '#8C9399', pole: '#8C9399',
  rubber: '#2B2A30', hub: '#D9D4C7', spoke: '#C9C2B0',
  iron: '#34343B', ironLid: '#4A4A52', ironHandle: '#26252B', flame: '#FF8A3D',
  fish: '#E1A040', fishDark: '#C47F2C', fishGold: '#ECAE4A',
  kraft: '#C69C6D', kraftLight: '#D9B88F', bagWhite: '#F3EBDD',
  lpg: '#E2583A', lpgCap: '#9AA0A6', stoolRed: '#E04B4B', stoolBlue: '#3D7BD9',
  red: '#D93B3B', cream: '#FFF1D6', orange: '#F07F22', orangeDark: '#C2591B', blue: '#2F6DB5', white: '#F4F6F8',
  warm: '#F7D08A', bulb: '#FFF4C8', black: '#1E1B22', eyeWhite: '#FFFFFF',
})

// ── 조각 빌더(몸 + 외곽선 껍질, hullOnly · 뼈 지정 지원) ─────────────────────────────
const _m = new THREE.Matrix4(); const _q = new THREE.Quaternion(); const _e = new THREE.Euler()
const _p = new THREE.Vector3(); const _s = new THREE.Vector3(1, 1, 1); const _up = new THREE.Vector3(0, 1, 0); const _d = new THREE.Vector3()
const _c = new THREE.Color()

export function flatten(g) {
  if (g.attributes.uv) g.deleteAttribute('uv')
  const f = g.index ? g.toNonIndexed() : g
  if (f !== g) g.dispose()
  return f
}
function paint(g, hex) {
  const n = g.attributes.position.count
  const colors = new Float32Array(n * 3)
  _c.set(hex)
  for (let i = 0; i < n; i += 1) { colors[i * 3] = _c.r; colors[i * 3 + 1] = _c.g; colors[i * 3 + 2] = _c.b }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return g
}
export const triCount = (g) => (g ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0)
function addSkin(g, bone) {
  const n = g.attributes.position.count
  const idx = new Uint16Array(n * 4); const w = new Float32Array(n * 4)
  for (let i = 0; i < n; i += 1) { idx[i * 4] = bone; w[i * 4] = 1 }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4))
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4))
}

/**
 * builder.bone(i): 이후 조각은 뼈 i에 붙는다(build에 skeleton을 넘길 때만 의미). builder.mark(name)/end(name): 몸 정점 범위 기록
 * (아저씨 얼굴 붉힘처럼 정점 색을 한 번 바꿀 때). build(name, { bones }) — bones가 있으면 SkinnedMesh 2개(몸·외곽선)가 같은 뼈대를 쓴다.
 * 외곽선 두께(2026-12-10 Terry 「배경 외곽선 30% 얇게 + 로자리보다 굵지 않게」): 기본 = 배경(노점·시장 건물·소품) → 모든 껍질 두께 t가
 * backgroundOutline(t)(0.7배, 로자리 선 상한)로 줄어든다. 사람(노점 아저씨) = createStallBuilder({ character: true }) → 원래 두께 그대로.
 * b.geo()로 직접 만든 껍질은 b.outlineWidth(t)로 두께를 받아 만든다.
 */
export function createStallBuilder({ character = false } = {}) {
  const solids = []; const hulls = []; const marks = {}
  const ow = (t) => (character ? t : backgroundOutline(t))
  let bone = 0
  // outlines(false) … outlines(true): 그 사이 조각은 껍질 없이(옵트아웃, 기본 = 켜짐 — 스7 노점은 그대로). 스8 시장 건물·노점 뼈대용.
  let outlined = true
  const matrixOf = (p, r, axis) => {
    if (axis) _q.setFromUnitVectors(_up, _d.fromArray(axis).normalize())
    else _q.setFromEuler(_e.set(r[0], r[1], r[2], 'YXZ'))
    return _m.compose(_p.fromArray(p), _q, _s)
  }
  // solid·hull = 원점 기준 지오메트리. matrix로 옮긴다. hullOnly = 몸은 안 그리고 껍질만(줄무늬 덩어리 외곽선).
  const add = (solid, hull, matrix, color, { hullOnly = false } = {}) => {
    if (!outlined && hull) { hull.dispose(); hull = null }
    if (solid) {
      if (hullOnly) solid.dispose()
      else { const g = paint(flatten(solid), color); if (g.attributes.normal == null) g.computeVertexNormals(); g.applyMatrix4(matrix); g.userData.bone = bone; solids.push(g) }
    }
    if (hull) { const h = flatten(hull); h.applyMatrix4(matrix); if (h.attributes.normal) h.deleteAttribute('normal'); h.userData.bone = bone; hulls.push(h) }
  }
  const api = {
    bone(i) { bone = i; return api },
    outlines(on) { outlined = on !== false; return api },
    mark(name) { marks[name] = { from: solids.length, to: solids.length } },
    end(name) { if (marks[name]) marks[name].to = solids.length },
    outlineWidth: ow,
    box(size, p, color, { r = [0, 0, 0], axis = null, t: t0 = OUTLINE, outline = true, hullOnly = false } = {}) {
      const M = matrixOf(p, r, axis); const t = ow(t0)
      add(new THREE.BoxGeometry(...size), outline || hullOnly ? new THREE.BoxGeometry(size[0] + t * 2, size[1] + t * 2, size[2] + t * 2) : null, M, color, { hullOnly })
    },
    cyl(rTop, rBottom, h, p, color, { r = [0, 0, 0], axis = null, seg = 8, t: t0 = OUTLINE, outline = true } = {}) {
      const M = matrixOf(p, r, axis); const t = ow(t0)
      add(new THREE.CylinderGeometry(rTop, rBottom, h, seg), outline ? new THREE.CylinderGeometry(rTop + t, rBottom + t, h + t * 2, seg) : null, M, color)
    },
    ball(radius, p, color, { scale = [1, 1, 1], detail = 0, t: t0 = OUTLINE, outline = true, r = [0, 0, 0] } = {}) {
      const M = matrixOf(p, r, null); const t = ow(t0)
      const solid = new THREE.IcosahedronGeometry(radius, detail).scale(...scale)
      const hull = outline ? new THREE.IcosahedronGeometry(radius, detail).scale(scale[0] + t / radius, scale[1] + t / radius, scale[2] + t / radius) : null
      add(solid, hull, M, color)
    },
    bar(a, b, thick, color, opts = {}) {
      const va = new THREE.Vector3(...a); const vb = new THREE.Vector3(...b)
      api.box([thick, va.distanceTo(vb), thick], va.clone().add(vb).multiplyScalar(0.5).toArray(), color, { ...opts, axis: vb.clone().sub(va).toArray() })
    },
    // 임의 지오메트리(로컬) + 행렬. hull은 같은 모양을 중심 기준으로 부풀린 것.
    geo(solid, hull, matrix, color, opts) { add(solid, hull, matrix, color, opts) },
    build(name, { bones = null } = {}) {
      const group = new THREE.Group(); group.name = name
      if (bones) { for (const g of solids) addSkin(g, g.userData.bone); for (const g of hulls) addSkin(g, g.userData.bone) }
      // 표시한 정점 범위(병합 뒤 정점 인덱스)
      const ranges = {}
      let offset = 0; const starts = solids.map((g) => { const s = offset; offset += g.attributes.position.count; return s })
      for (const [k, { from, to }] of Object.entries(marks)) ranges[k] = { start: starts[from] ?? offset, end: to < solids.length ? starts[to] : offset }
      const solidGeo = mergeGeometries(solids, false); const hullGeo = hulls.length ? mergeGeometries(hulls, false) : null
      solids.forEach((g) => g.dispose()); hulls.forEach((g) => g.dispose())
      let solid; let hull = null
      if (bones) {
        const root = bones[0]
        group.add(root)
        group.updateMatrixWorld(true)
        const skeleton = new THREE.Skeleton(bones)
        solid = new THREE.SkinnedMesh(solidGeo, getSchoolyardPropMaterial())
        group.add(solid); solid.bind(skeleton, solid.matrixWorld)
        solid.frustumCulled = false
        if (hullGeo) { hull = new THREE.SkinnedMesh(hullGeo, getSchoolyardOutlineMaterial()); group.add(hull); hull.bind(skeleton, hull.matrixWorld); hull.frustumCulled = false }
        group.userData.skeleton = skeleton
      } else {
        solid = new THREE.Mesh(solidGeo, getSchoolyardPropMaterial())
        group.add(solid)
        if (hullGeo) { hull = new THREE.Mesh(hullGeo, getSchoolyardOutlineMaterial()); group.add(hull) }
      }
      solid.name = `${name}-solid`
      if (hull) { hull.name = `${name}-outline`; hull.renderOrder = 1 }
      group.userData.stallTriangles = { solid: triCount(solidGeo), outline: triCount(hullGeo) }
      group.userData.colorRanges = ranges
      group.userData.solidMesh = solid
      return group
    },
  }
  return api
}

// ── 붕어빵 한 마리 ───────────────────────────────────────────────────────────────
// 로컬: 머리 = +x, 넓은 옆면 = xz 평면(눕힌 상태). thick = 두께 비율.
export function fishGeometries(len, thick, detail, t) {
  const make = (pad) => {
    const body = new THREE.IcosahedronGeometry(0.5, detail).scale(len * 0.8 + pad * 2, len * thick + pad * 2, len * 0.48 + pad * 2)
    body.translate(len * 0.08, 0, 0)
    // 꼬리 지느러미: 3각 원뿔(뾰족한 끝 = 몸 쪽 +x, 넓은 끝 = 뒤 −x), 위아래로 납작
    const tail = new THREE.ConeGeometry(len * 0.26 + pad, len * 0.32 + pad * 2, 3).rotateZ(-Math.PI / 2).scale(1, thick * 0.6 + pad, 1).translate(-len * 0.44, 0, 0)
    return mergeGeometries([flatten(body), flatten(tail)], false)
  }
  return { solid: make(0), hull: t > 0 ? make(t) : null }
}
export function fishMatrix(x, y, z, { yaw = 0, roll = 0, pitch = 0 } = {}) {
  _q.setFromEuler(_e.set(pitch, yaw, roll, 'YXZ'))
  return _m.compose(_p.set(x, y, z), _q, _s).clone()
}
export function addFish(b, len, pos, color, { yaw = 0, roll = 0, pitch = 0, thick = 0.3, outline = false, detail = 0 } = {}) {
  const { solid, hull } = fishGeometries(len, thick, detail, outline ? b.outlineWidth(0.02) : 0)
  b.geo(solid, hull, fishMatrix(pos[0], pos[1], pos[2], { yaw, roll, pitch }), color)
}

// ── 공용 부품 ─────────────────────────────────────────────────────────────────────
const P = STALL_PALETTE

// 바퀴 2(축 = z, 리어카 옆면이 앞을 본다): 고무 + 허브 + 바퀴살 십자.
export function wheels(b, { x, zHalf, r = 0.3 }) {
  for (const side of [-1, 1]) {
    const z = side * zHalf
    b.cyl(r, r, 0.08, [x, r, z], P.rubber, { axis: [0, 0, 1], seg: 12 })
    b.cyl(0.08, 0.08, 0.1, [x, r, z], P.hub, { axis: [0, 0, 1], seg: 8, outline: false })
    const oz = z + side * 0.045
    b.box([r * 1.7, 0.03, 0.02], [x, r, oz], P.spoke, { outline: false })
    b.box([0.03, r * 1.7, 0.02], [x, r, oz], P.spoke, { outline: false })
  }
}

// LPG 통(밑) + 호스.
export function lpgTank(b, [x, z], hoseTo = null) {
  b.cyl(0.15, 0.15, 0.36, [x, 0.2, z], P.lpg, { seg: 10 })
  b.ball(0.15, [x, 0.38, z], P.lpg, { scale: [1, 0.45, 1], detail: 1 })
  b.cyl(0.08, 0.08, 0.08, [x, 0.46, z], P.lpgCap, { seg: 8, t: 0.015 })
  b.box([0.05, 0.06, 0.05], [x, 0.53, z], P.lpgCap, { t: 0.015 })
  if (hoseTo) b.bar([x, 0.52, z], hoseTo, 0.025, P.black, { outline: false })
}

// 빨강 플라스틱 의자.
export function stool(b, [x, z], color = P.stoolRed) {
  b.cyl(0.15, 0.18, 0.38, [x, 0.19, z], color, { seg: 8 })
  b.cyl(0.16, 0.16, 0.03, [x, 0.395, z], color, { seg: 8, t: 0.02 })
}

// 무쇠 붕어빵 틀: 바닥 철판 + 틀 N개(누운 붕어빵이 보인다, 몇 개는 뚜껑이 열려 서 있다) + 손잡이 + 불꽃 줄.
export function fishGrill(b, { x0, x1, z0, z1, y }) {
  const w = x1 - x0; const d = z1 - z0; const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2
  b.box([w, 0.13, d], [cx, y + 0.065, cz], P.iron)
  b.box([w * 0.92, 0.025, 0.02], [cx, y + 0.03, z1 + 0.005], P.flame, { outline: false }) // 앞면 불꽃 줄
  const n = Math.max(3, Math.round(w / 0.2)); const step = w / n
  for (let i = 0; i < n; i += 1) {
    const x = x0 + step * (i + 0.5)
    const open = i % 3 === 1
    b.box([step * 0.86, 0.035, d * 0.78], [x, y + 0.148, cz], P.ironLid, { t: 0.015 })
    addFish(b, Math.min(d * 0.72, step * 1.7), [x, y + 0.18, cz], i % 2 ? P.fishDark : P.fish, { yaw: -Math.PI / 2, thick: 0.28 })
    if (open) b.box([step * 0.86, d * 0.72, 0.03], [x, y + 0.17 + d * 0.36, z0 + 0.02], P.ironLid, { r: [-0.18, 0, 0], t: 0.015 })
    else b.box([step * 0.86, 0.03, d * 0.4], [x, y + 0.2, z0 + d * 0.28], P.iron, { t: 0.015 })
    b.bar([x, y + 0.16, z1 - 0.02], [x, y + 0.2, z1 + 0.13], 0.025, P.ironHandle, { t: 0.012 })
    b.box([0.04, 0.04, 0.07], [x, y + 0.205, z1 + 0.16], P.black, { t: 0.012 })
  }
}

// 따끈한 진열장(유리는 따로 반투명 메시): 쇠 틀 + 따뜻한 바닥판 + 2단 선반 붕어빵.
export function warmerCase(b, glass, { x0, x1, z0, z1, y, h = 0.38, frame = P.steel }) {
  const w = x1 - x0; const d = z1 - z0; const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2
  b.box([w, 0.04, d], [cx, y + 0.02, cz], frame)
  b.box([w * 0.94, 0.012, d * 0.9], [cx, y + 0.046, cz], P.warm, { outline: false })
  for (const sx of [x0 + 0.015, x1 - 0.015]) for (const sz of [z0 + 0.015, z1 - 0.015]) b.box([0.03, h, 0.03], [sx, y + h / 2, sz], frame, { t: 0.015 })
  b.box([w + 0.02, 0.035, d + 0.02], [cx, y + h, cz], frame, { t: 0.015 })
  b.box([w * 0.9, 0.12, d * 0.35], [cx, y + 0.1, z0 + d * 0.25], frame, { outline: false })
  const n = Math.max(3, Math.round(w / 0.2))
  for (const [row, zz, yy] of [[0, z0 + d * 0.27, y + 0.215], [1, z0 + d * 0.68, y + 0.105]]) {
    for (let i = 0; i < n; i += 1) {
      const x = x0 + (w / n) * (i + 0.5)
      addFish(b, Math.min((w / n) * 0.95, 0.24), [x, yy, zz], (i + row) % 2 ? P.fishDark : P.fish, { yaw: (i % 2 ? 0.1 : -0.1), pitch: 1.05, thick: 0.3 })
    }
  }
  glass.push(new THREE.BoxGeometry(w - 0.02, h - 0.04, d - 0.02).translate(cx, y + h / 2 + 0.01, cz))
}

// 종이봉투 더미(납작한 크라프트 봉투 4장) + 세운 흰 봉투.
export function paperBags(b, [x, y, z], yaw = 0) {
  for (let i = 0; i < 4; i += 1) b.box([0.22, 0.022, 0.3], [x + (i % 2 ? 0.012 : -0.01), y + 0.012 + i * 0.024, z + (i % 2 ? -0.01 : 0.01)], i % 2 ? P.kraftLight : P.kraft, { r: [0, yaw + (i - 1.5) * 0.07, 0], t: 0.012 })
  b.box([0.14, 0.2, 0.07], [x + 0.2, y + 0.1, z], P.bagWhite, { r: [0, yaw + 0.2, 0], t: 0.015 })
  b.box([0.145, 0.035, 0.075], [x + 0.2, y + 0.215, z], P.kraftLight, { r: [0, yaw + 0.2, 0], outline: false })
}

// 줄무늬 차양(기울어진 판, 줄 = z 방향 띠). 외곽선은 덩어리 하나에만(hullOnly). front valance = 앞 드림.
export function stripedAwning(b, { x0, x1, z0, z1, yBack, yFront, colors, stripes = 7, thick = 0.05, valance = 0.1 }) {
  const w = (x1 - x0) / stripes
  const depth = Math.hypot(z1 - z0, yBack - yFront)
  const tilt = Math.atan2(yBack - yFront, z1 - z0)
  const cz = (z0 + z1) / 2; const cy = (yBack + yFront) / 2
  for (let i = 0; i < stripes; i += 1) {
    const x = x0 + w * (i + 0.5)
    b.box([w, thick, depth], [x, cy, cz], colors[i % colors.length], { r: [tilt, 0, 0], outline: false })
    b.box([w, valance, 0.025], [x, yFront - valance / 2, z1], colors[i % colors.length], { outline: false })
    b.cyl(w * 0.45, w * 0.45, 0.025, [x, yFront - valance, z1], colors[i % colors.length], { axis: [0, 0, 1], seg: 8, outline: false })
  }
  b.box([x1 - x0, thick, depth], [(x0 + x1) / 2, cy, cz], colors[0], { r: [tilt, 0, 0], hullOnly: true })
  b.box([x1 - x0, valance, 0.025], [(x0 + x1) / 2, yFront - valance / 2, z1], colors[0], { hullOnly: true })
}

// ── 손글씨 가격판(캔버스) ─────────────────────────────────────────────────────────
// lines: [{ text, size, color, y, rot }] — y = 캔버스 높이 비율. 2D 캔버스가 없으면(테스트·아주 오래된 WebView) null.
export function drawBoardTexture({ w = 512, h = 256, bg = '#D3AE7C', border = '#8A5A2E', lines }) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h
  const ctx = canvas.getContext?.('2d')
  if (!ctx || typeof ctx.fillText !== 'function') return null
  ctx.fillStyle = border; ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = bg; ctx.fillRect(10, 10, w - 20, h - 20)
  ctx.fillStyle = 'rgba(120,80,40,0.10)'
  if (typeof ctx.ellipse === 'function') for (let i = 0; i < 6; i += 1) { ctx.beginPath(); ctx.ellipse((i * 97 + 40) % w, (i * 53 + 30) % h, 40, 14, i, 0, Math.PI * 2); ctx.fill() }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'
  for (const L of lines) {
    ctx.save?.()
    ctx.translate?.(w / 2 + (L.dx ?? 0) * w, L.y * h)
    ctx.rotate?.(L.rot ?? 0)
    ctx.font = `900 ${L.size}px ${FONT}`
    if (L.stroke && typeof ctx.strokeText === 'function') { ctx.strokeStyle = L.stroke; ctx.lineWidth = L.size * 0.16; ctx.strokeText(L.text, 0, 0) }
    ctx.fillStyle = L.color
    ctx.fillText(L.text, 0, 0)
    ctx.restore?.()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}
export function boardMaterial(texture) {
  if (!texture) return new THREE.MeshToonMaterial({ color: '#F5E6C4', gradientMap: getToonGradient() })
  return new THREE.MeshToonMaterial({ map: texture, gradientMap: getToonGradient(), emissive: '#ffffff', emissiveMap: texture, emissiveIntensity: 0.28, side: THREE.FrontSide })
}
// 평면 하나(w×h)를 놓을 행렬로.
export function planeAt(w, h, p, r = [0, 0, 0]) {
  const g = new THREE.PlaneGeometry(w, h)
  _q.setFromEuler(_e.set(r[0], r[1], r[2], 'YXZ'))
  g.applyMatrix4(_m.compose(_p.fromArray(p), _q, _s))
  return g
}

// ── 김(인스턴스) · 빛 번짐 ────────────────────────────────────────────────────────
export const STEAM_PER_SOURCE = 6
export function createSteamMesh(sources, { color = '#FFFFFF', opacity = 0.9 } = {}) {
  const material = new THREE.MeshToonMaterial({ color, gradientMap: getToonGradient(), emissive: color, emissiveIntensity: 0.6, transparent: true, opacity, depthWrite: false })
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), material, Math.max(1, sources.length * STEAM_PER_SOURCE))
  mesh.name = 'stall-steam'; mesh.frustumCulled = false; mesh.renderOrder = 3
  mesh.userData.sources = sources
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  return mesh
}
const _sm = new THREE.Matrix4(); const _sp = new THREE.Vector3(); const _ss = new THREE.Vector3(); const _sq = new THREE.Quaternion()
// 김: 소스마다 6덩이가 0→1 위상으로 올라가며 앞(+z)으로 번지고 커졌다가 끝에서 줄어든다.
// activeSources: 앞에서부터 몇 개 소스만 보일지(노점이 망가지면 김이 줄어든다). 나머지 덩이는 크기 0.
export function animateSteam(mesh, time, activeSources = Infinity) {
  if (!mesh) return
  let k = 0
  let s = 0
  for (const src of mesh.userData.sources) {
    const on = s < activeSources
    for (let i = 0; i < STEAM_PER_SOURCE; i += 1) {
      const u = ((time * src.speed) + i / STEAM_PER_SOURCE + src.phase) % 1
      const sway = Math.sin(time * 1.7 + i * 2.1 + src.phase * 6) * 0.06
      _sp.set(src.p[0] + sway + u * (src.drift?.[0] ?? 0), src.p[1] + u * src.rise, src.p[2] + u * (src.drift?.[2] ?? 0.25))
      const grow = on ? src.size * (0.45 + u * 1.25) * (u < 0.75 ? 1 : Math.max(0, (1 - u) / 0.25)) : 0
      _ss.set(grow, grow * 0.85, grow)
      mesh.setMatrixAt(k, _sm.compose(_sp, _sq, _ss))
      k += 1
    }
    s += 1
  }
  mesh.instanceMatrix.needsUpdate = true
}

let _glowTex = null
export function glowTexture() {
  if (_glowTex) return _glowTex
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas'); c.width = 128; c.height = 128
  const ctx = c.getContext?.('2d')
  if (ctx && typeof ctx.createRadialGradient === 'function') {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(0.18, 'rgba(255,205,120,0.85)'); g.addColorStop(0.5, 'rgba(255,160,70,0.28)'); g.addColorStop(1, 'rgba(255,140,60,0)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128)
  }
  _glowTex = new THREE.CanvasTexture(c); _glowTex.colorSpace = THREE.SRGBColorSpace
  return _glowTex
}
export function isSharedGlowTexture(t) { return t != null && t === _glowTex }
export function createGlow({ p, size, opacity = 0.6 }) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#FFD08A', blending: THREE.AdditiveBlending, transparent: true, opacity, depthWrite: false }))
  sprite.position.fromArray(p); sprite.scale.set(size, size, 1); sprite.name = 'stall-glow'; sprite.renderOrder = 4
  return sprite
}
export function createGroundPool({ p, radius, opacity = 0.32 }) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTexture(), color: '#FFB866', blending: THREE.AdditiveBlending, transparent: true, opacity, depthWrite: false }))
  mesh.position.set(p[0], 0.02, p[2]); mesh.name = 'stall-ground-glow'; mesh.renderOrder = 2
  return mesh
}
export function createGlass(geos) {
  if (!geos.length) return null
  const mesh = new THREE.Mesh(mergeGeometries(geos.map(flatten), false), new THREE.MeshBasicMaterial({ color: '#D8F2FF', transparent: true, opacity: 0.26, depthWrite: false }))
  geos.forEach((g) => g.dispose())
  mesh.name = 'stall-glass'; mesh.renderOrder = 2
  return mesh
}

// ── 시안 3: 대형 붕어빵 간판 리어카(파랑·흰 차양 위 큰 붕어빵) ─────────────────────
// 뼈(skinned=true일 때): 0 root(정점 없음, 부모) · 1 base(리어카 몸·바퀴·틀·진열장·가격판·의자) · 2 awning(차양 + 기둥 4, 뒤 위 모서리 경첩)
// · 3 sign(큰 붕어빵 간판) · 4 signPost(간판 받침 2, sign의 자식). base·awning·sign은 root의 자식이라 부서질 때 base·awning만 접고
// 간판은 따로 떨어뜨린다. 떨어진 간판의 받침(signPost)은 잔해에서 감춘다.
export const MASCOT_STALL_BONES = Object.freeze({ root: 0, base: 1, awning: 2, sign: 3, signPost: 4 })
export const MASCOT_AWNING_PIVOT = Object.freeze([0, 1.8, -0.72])
export const MASCOT_SIGN_PIVOT = Object.freeze([0, 1.74, 0.1])
// shellOutline: false = 뼈대(몸통·바퀴·손잡이·기둥·차양·붕어빵 간판·가격판)는 외곽선 없이, 판매대 위 물건(틀·진열장·봉투·LPG)과 전구·의자만 외곽선(스8 시장).
export function buildMascotStallParts({ skinned = false, withStool = true, shellOutline = true } = {}) {
  const b = createStallBuilder(); const glass = []
  const shell = (on) => { if (!shellOutline) b.outlines(!on) }
  const top = 0.9
  b.bone(MASCOT_STALL_BONES.base)
  shell(true)
  // 흰 몸통 + 파랑 띠 + 테두리
  b.box([1.6, 0.46, 0.82], [0, 0.65, 0], P.white)
  b.box([1.62, 0.08, 0.84], [0, 0.5, 0], P.blue, { outline: false })
  b.box([1.68, 0.06, 0.9], [0, top - 0.03, 0], P.steel)
  b.box([1.64, 0.05, 0.86], [0, 0.42, 0], P.steelDark)
  wheels(b, { x: -0.42, zHalf: 0.48 })
  for (const z of [-0.28, 0.28]) b.bar([0.8, 0.74, z], [1.25, 0.82, z], 0.045, P.steelDark)
  b.box([0.05, 0.05, 0.66], [1.25, 0.82, 0], P.black)
  for (const z of [-0.28, 0.28]) b.box([0.05, 0.42, 0.05], [0.66, 0.21, z], P.steelDark)
  shell(false)
  lpgTank(b, [0.15, 0.0], [0.3, top + 0.04, 0.0])
  fishGrill(b, { x0: -0.02, x1: 0.76, z0: -0.12, z1: 0.36, y: top })
  warmerCase(b, glass, { x0: -0.76, x1: -0.1, z0: -0.12, z1: 0.36, y: top, frame: P.blue })
  paperBags(b, [0.35, top, -0.3], -0.12)
  // 차양: 기둥 2(뒤) + 앞 받침대 2, 파랑·흰 줄
  b.bone(MASCOT_STALL_BONES.awning)
  shell(true)
  for (const x of [-0.95, 0.95]) for (const z of [-0.6, 0.45]) b.cyl(0.025, 0.025, z > 0 ? 1.66 : 1.78, [x, (z > 0 ? 1.66 : 1.78) / 2, z], P.pole, { seg: 6, t: 0.02 })
  stripedAwning(b, { x0: -1.05, x1: 1.05, z0: -0.72, z1: 0.55, yBack: 1.8, yFront: 1.68, colors: [P.blue, P.white], stripes: 7 })
  shell(false)
  // 전구(차양 아래 가운데)
  b.bar([0, 1.67, 0.4], [0, 1.48, 0.4], 0.015, P.black, { outline: false })
  b.ball(0.06, [0, 1.43, 0.4], P.bulb, { detail: 1, t: 0.015 })
  // 큰 붕어빵 간판: 차양 위 받침 2 + 카메라 쪽으로 기울어 선 붕어빵(길이 1.5u)
  b.bone(MASCOT_STALL_BONES.signPost)
  shell(true)
  const fy = 2.28; const fz = -0.1; const tiltX = -0.62
  for (const x of [-0.32, 0.32]) b.bar([x, 1.74, fz + 0.2], [x * 0.9, fy - 0.26, fz + 0.2], 0.05, P.steelDark)
  b.bone(MASCOT_STALL_BONES.sign)
  const len = 1.5
  const fm = fishMatrix(0, fy, fz, { pitch: Math.PI / 2 + tiltX, yaw: 0 })
  const big = fishGeometries(len, 0.3, 2, b.outlineWidth(0.035))
  b.geo(big.solid, big.hull, fm, P.fishGold)
  const local = (geo, color, outline = false, t0 = 0.02) => {
    let hull = null; const t = b.outlineWidth(t0)
    if (outline) { geo.computeBoundingBox(); const c = geo.boundingBox.getCenter(new THREE.Vector3()); const sz = geo.boundingBox.getSize(new THREE.Vector3()); hull = geo.clone().translate(-c.x, -c.y, -c.z).scale((sz.x + 2 * t) / Math.max(sz.x, 1e-4), (sz.y + 2 * t) / Math.max(sz.y, 1e-4), (sz.z + 2 * t) / Math.max(sz.z, 1e-4)).translate(c.x, c.y, c.z) }
    b.geo(geo, hull, fm, color)
  }
  const ax = len * 0.4; const ay = len * 0.15; const az = len * 0.24; const cx0 = len * 0.08
  const surf = (x, z) => ay * Math.sqrt(Math.max(0, 1 - ((x - cx0) / ax) ** 2 - (z / az) ** 2))
  const ex = len * 0.3; const ez = -0.07
  local(new THREE.IcosahedronGeometry(0.095, 1).scale(1, 0.35, 1).translate(ex, surf(ex, ez) + 0.005, ez), P.eyeWhite, true, 0.015)
  local(new THREE.IcosahedronGeometry(0.048, 1).scale(1, 0.35, 1).translate(ex + 0.02, surf(ex, ez) + 0.03, ez - 0.005), P.black)
  const mx = len * 0.43; const mz = 0.05
  local(new THREE.BoxGeometry(0.1, 0.02, 0.022).rotateY(-0.5).translate(mx, surf(mx, mz) + 0.005, mz), P.fishDark)
  for (const [k, xr] of [[0, 0.1], [1, -0.04], [2, -0.18]]) {
    for (const z of k % 2 ? [-0.08, 0.08] : [-0.15, 0, 0.15]) {
      const x = len * xr
      local(new THREE.CylinderGeometry(0.065, 0.065, 0.02, 8, 1, false, 0, Math.PI).translate(x, surf(x, z) - 0.003, z), P.fishDark)
    }
  }
  local(new THREE.ConeGeometry(0.1, 0.14, 3).rotateX(-Math.PI / 2).scale(1, 0.4, 1).translate(-0.05, 0, -az - 0.03), '#D8973A', true)
  // 앞면 나무 가격판(걸이)
  b.bone(MASCOT_STALL_BONES.base)
  b.box([0.92, 0.34, 0.025], [0.25, 0.68, 0.425], P.wood, { t: 0.015 })
  const tex = drawBoardTexture({ bg: '#F5E6C4', border: '#2F6DB5', lines: [
    { text: '붕어빵 3개 2천원', size: 70, color: '#1E1B22', y: 0.38, rot: -0.025 },
    { text: '팥 · 슈크림', size: 58, color: '#C0281E', y: 0.74, rot: 0.03 },
  ] })
  // 가격 글씨판은 나무판 앞면(0.4375)에서 0.0065 앞 — 0.0015였을 때 판·글씨가 번갈아 번쩍였다(입간판 깜빡임 정리 12-11)
  const sign = new THREE.Mesh(planeAt(0.88, 0.3, [0.25, 0.68, 0.444], [0, 0, 0]), boardMaterial(tex)); sign.name = 'stall-sign'
  shell(false)
  if (withStool) stool(b, [-0.25, -0.72], P.stoolRed)
  let bones = null
  if (skinned) {
    const root = new THREE.Bone(); root.name = 'stall-bone-root'
    const base = new THREE.Bone(); base.name = 'stall-bone-base'
    const awning = new THREE.Bone(); awning.name = 'stall-bone-awning'; awning.position.fromArray(MASCOT_AWNING_PIVOT)
    const signBone = new THREE.Bone(); signBone.name = 'stall-bone-sign'; signBone.position.fromArray(MASCOT_SIGN_PIVOT)
    const signPost = new THREE.Bone(); signPost.name = 'stall-bone-sign-post'
    root.add(base); root.add(awning); root.add(signBone); signBone.add(signPost)
    bones = [root, base, awning, signBone, signPost]
  }
  return {
    body: b.build('bungeoppang-stall-mascot', { bones }), glass: createGlass(glass), sign,
    steam: [{ p: [0.2, top + 0.26, 0.16], rise: 1.05, size: 0.15, speed: 0.4, phase: 0.2, drift: [0.05, 0, 0.75] }, { p: [0.55, top + 0.26, 0.16], rise: 0.95, size: 0.13, speed: 0.35, phase: 0.7, drift: [0.1, 0, 0.7] }],
    glow: { p: [0, 1.43, 0.4], size: 0.9, opacity: 0.5 }, pool: { p: [0, 0, 0.5], radius: 1.0, opacity: 0.22 },
    footprint: { x: [-1.08, 1.3], z: [-0.8, 0.58] }, height: fy + 0.5,
  }
}

// ── 붕어빵 주인아저씨(사람, 좀비 아님) ─────────────────────────────────────────────
// 겨울 차림: 누빔 패딩 + 흰 앞치마 + 빨강 털모자 + 목도리, 오른손에 붕어빵 집게. 키 약 1.45u(로사리 0.89u — 어른과 아이).
// 리어카 판 높이 0.9u가 허리께에 온다. 로컬: 발 가운데 원점, 얼굴 = +z.
// 뼈: 0 root(발) · 1 body(엉덩이, 몸통·앞치마·목도리) · 2 head(목) · 3 armL · 4 armR(어깨) · 5 legL · 6 legR(엉덩이 관절).
export const VENDOR_BONES = Object.freeze({ root: 0, body: 1, head: 2, armL: 3, armR: 4, legL: 5, legR: 6 })
export const VENDOR_HEIGHT = 1.47
export const VENDOR_PALETTE = Object.freeze({
  jacket: '#3E5A70', jacketDark: '#2E4456', apron: '#F1EBDD', apronTie: '#C9BFA9', pants: '#3A3630', shoe: '#2A2622',
  skin: '#F0C49C', skinShade: '#D9A47C', rage: '#E2432F', cap: '#C0392B', capFold: '#9E2E23', pom: '#F4F1EA',
  scarf: '#C98A2E', hair: '#3B2E26', mustache: '#3B2E26', eye: '#1E1B22', tong: '#C9CDD1',
})
const V = VENDOR_PALETTE
const HIP_Y = 0.6; const NECK_Y = 1.13; const SHOULDER_Y = 1.04; const SHOULDER_X = 0.27; const LEG_X = 0.095
// 옷차림 바꾸기(S8 상점가 노점 주인 4명, 2026-12-05): palette = VENDOR_PALETTE 일부 덮어쓰기, hat = 'beanie'(기본, 털모자) ·
// 'cap'(챙 모자) · 'headband'(수건 머리띠, 머리카락 보임) · 'scarf'(머릿수건), tool = 'tongs'(기본) · 'ladle'(국자) · 'spatula'(뒤집개),
// mustache = false면 콧수염 없음. 인자 없이 부르면 S7 아저씨와 정점 하나까지 같다(뼈 배치도 같음).
export function buildVendorParts({ palette = null, hat = 'beanie', tool = 'tongs', mustache = true } = {}) {
  const V = palette ? { ...VENDOR_PALETTE, ...palette } : VENDOR_PALETTE
  const b = createStallBuilder({ character: true }) // 사람: 외곽선 원래 두께
  // 다리(바지 + 신발): 엉덩이 관절에서 매단다
  for (const [bone, x] of [[VENDOR_BONES.legL, -LEG_X], [VENDOR_BONES.legR, LEG_X]]) {
    b.bone(bone)
    b.cyl(0.075, 0.068, HIP_Y - 0.06, [x, (HIP_Y + 0.06) / 2, 0], V.pants, { seg: 8 })
    b.box([0.15, 0.08, 0.24], [x, 0.04, 0.035], V.shoe, { t: 0.02 })
  }
  // 몸통: 누빔 패딩(부푼 타원체 + 누빔 줄 2) + 앞치마 + 목도리
  b.bone(VENDOR_BONES.body)
  b.ball(0.5, [0, 0.86, 0], V.jacket, { scale: [0.6, 0.62, 0.44], detail: 1 })
  for (const y of [0.78, 0.96]) b.cyl(0.285, 0.285, 0.025, [0, y, 0], V.jacketDark, { seg: 12, outline: false, r: [0, 0, 0] })
  b.box([0.36, 0.5, 0.03], [0, 0.74, 0.205], V.apron, { r: [0.12, 0, 0], t: 0.015 })
  b.box([0.16, 0.08, 0.012], [0, 0.66, 0.226], V.apronTie, { r: [0.12, 0, 0], outline: false }) // 앞주머니
  b.box([0.46, 0.035, 0.02], [0, 0.95, 0.19], V.apronTie, { outline: false }) // 허리끈
  b.cyl(0.13, 0.15, 0.09, [0, NECK_Y - 0.02, 0], V.scarf, { seg: 10 })
  b.box([0.08, 0.2, 0.03], [0.07, 0.98, 0.15], V.scarf, { r: [0.2, 0, -0.15], t: 0.015 }) // 목도리 끝
  // 머리: 얼굴(분노 때 붉어지는 정점 범위 'face') + 귀 + 코 + 눈 + 콧수염 + 털모자
  b.bone(VENDOR_BONES.head)
  b.mark('face')
  b.ball(0.165, [0, NECK_Y + 0.15, 0.01], V.skin, { scale: [1, 1.04, 0.96], detail: 1 })
  for (const x of [-0.16, 0.16]) b.ball(0.04, [x, NECK_Y + 0.15, 0], V.skin, { scale: [0.6, 1, 0.9], t: 0.015 })
  b.ball(0.035, [0, NECK_Y + 0.13, 0.17], V.skinShade, { t: 0.012 })
  b.end('face')
  for (const x of [-0.065, 0.065]) b.box([0.032, 0.05, 0.015], [x, NECK_Y + 0.185, 0.155], V.eye, { outline: false })
  for (const x of [-0.065, 0.065]) b.box([0.06, 0.016, 0.015], [x, NECK_Y + 0.225, 0.155], V.hair, { r: [0, 0, x > 0 ? -0.15 : 0.15], outline: false }) // 눈썹
  if (mustache) b.box([0.13, 0.035, 0.03], [0, NECK_Y + 0.09, 0.16], V.mustache, { t: 0.012 })
  if (hat === 'cap') {
    b.ball(0.168, [0, NECK_Y + 0.2, 0], V.cap, { scale: [1.02, 0.7, 1.02], detail: 1 })
    b.box([0.24, 0.025, 0.16], [0, NECK_Y + 0.21, 0.2], V.capFold, { r: [-0.12, 0, 0], t: 0.015 }) // 챙
  } else if (hat === 'headband') {
    b.ball(0.166, [0, NECK_Y + 0.2, -0.01], V.hair, { scale: [1.02, 0.78, 1.02], detail: 1 })
    b.cyl(0.172, 0.172, 0.055, [0, NECK_Y + 0.24, 0], V.cap, { seg: 12 })
    b.box([0.05, 0.1, 0.03], [0.05, NECK_Y + 0.2, -0.17], V.cap, { r: [0.3, 0, 0.4], t: 0.015 }) // 매듭
  } else if (hat === 'scarf') {
    b.ball(0.178, [0, NECK_Y + 0.19, -0.01], V.cap, { scale: [1.04, 0.86, 1.04], detail: 1 })
    b.box([0.16, 0.06, 0.05], [0, NECK_Y + 0.05, 0.12], V.capFold, { t: 0.015 }) // 턱 밑 매듭
  } else {
    b.ball(0.168, [0, NECK_Y + 0.21, 0], V.cap, { scale: [1.02, 0.82, 1.02], detail: 1 })
    b.cyl(0.172, 0.172, 0.06, [0, NECK_Y + 0.2, 0], V.capFold, { seg: 12 })
    b.ball(0.055, [0, NECK_Y + 0.36, 0], V.pom, { t: 0.015 })
  }
  // 팔(패딩 소매 + 손). 오른손 집게.
  for (const [bone, side] of [[VENDOR_BONES.armL, -1], [VENDOR_BONES.armR, 1]]) {
    b.bone(bone)
    const x = side * (SHOULDER_X + 0.02)
    b.cyl(0.075, 0.065, 0.4, [x, SHOULDER_Y - 0.2, 0.01], V.jacket, { seg: 8 })
    b.ball(0.058, [x, SHOULDER_Y - 0.44, 0.02], V.skin, { t: 0.015 })
    if (side > 0 && tool === 'ladle') {
      b.bar([x, SHOULDER_Y - 0.44, 0.05], [x, SHOULDER_Y - 0.7, 0.12], 0.02, V.tong, { t: 0.01 })
      b.ball(0.05, [x, SHOULDER_Y - 0.72, 0.13], V.tong, { scale: [1, 0.55, 1], t: 0.01 })
    } else if (side > 0 && tool === 'spatula') {
      b.bar([x, SHOULDER_Y - 0.44, 0.05], [x, SHOULDER_Y - 0.6, 0.12], 0.02, V.tong, { t: 0.01 })
      b.box([0.1, 0.012, 0.1], [x, SHOULDER_Y - 0.62, 0.17], V.tong, { t: 0.01 })
    } else if (side > 0) {
      b.bar([x, SHOULDER_Y - 0.44, 0.05], [x + 0.01, SHOULDER_Y - 0.62, 0.11], 0.018, V.tong, { t: 0.01 })
      b.bar([x, SHOULDER_Y - 0.44, 0.05], [x - 0.02, SHOULDER_Y - 0.62, 0.13], 0.018, V.tong, { t: 0.01 })
    }
  }
  const bones = []
  for (let i = 0; i < 7; i += 1) { const bone = new THREE.Bone(); bones.push(bone) }
  const [root, body, head, armL, armR, legL, legR] = bones
  root.name = 'vendor-bone-root'; body.name = 'vendor-bone-body'; head.name = 'vendor-bone-head'
  armL.name = 'vendor-bone-armL'; armR.name = 'vendor-bone-armR'; legL.name = 'vendor-bone-legL'; legR.name = 'vendor-bone-legR'
  body.position.set(0, HIP_Y, 0); root.add(body)
  head.position.set(0, NECK_Y - HIP_Y, 0); body.add(head)
  armL.position.set(-SHOULDER_X, SHOULDER_Y - HIP_Y, 0); body.add(armL)
  armR.position.set(SHOULDER_X, SHOULDER_Y - HIP_Y, 0); body.add(armR)
  legL.position.set(-LEG_X, HIP_Y, 0); root.add(legL)
  legR.position.set(LEG_X, HIP_Y, 0); root.add(legR)
  const group = b.build('bungeoppang-vendor', { bones })
  group.userData.bones = { root, body, head, armL, armR, legL, legR }
  return group
}

// 얼굴 정점 색을 피부 ↔ 분노 빨강 사이 t로(상태가 바뀔 때만 부른다 — 매 프레임 아님).
export function setVendorFaceRage(vendor, t) {
  const mesh = vendor?.userData.solidMesh; const range = vendor?.userData.colorRanges?.face
  if (!mesh || !range) return
  const attr = mesh.geometry.attributes.color
  const base = vendor.userData.faceBase ?? (vendor.userData.faceBase = attr.array.slice(range.start * 3, range.end * 3))
  _c.set(V.rage)
  const k = Math.max(0, Math.min(1, t))
  for (let i = range.start; i < range.end; i += 1) {
    const j = (i - range.start) * 3
    attr.array[i * 3] = base[j] + (_c.r - base[j]) * k
    attr.array[i * 3 + 1] = base[j + 1] + (_c.g - base[j + 1]) * k
    attr.array[i * 3 + 2] = base[j + 2] + (_c.b - base[j + 2]) * k
  }
  attr.needsUpdate = true
}

// ── 파편(부서질 때) · 붕어빵 탄(백열난타) — 외곽선 없음, 인스턴스 1개씩 ───────────────
export const STALL_DEBRIS_COLORS = Object.freeze([P.white, P.blue, P.white, P.steel, P.fishGold, P.blue, P.rubber, P.wood, P.white, P.fish])
export function createDebrisMesh(count) {
  const material = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: getToonGradient() })
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, count)
  mesh.name = 'stall-debris'; mesh.frustumCulled = false; mesh.visible = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  for (let i = 0; i < count; i += 1) mesh.setColorAt(i, _c.set(STALL_DEBRIS_COLORS[i % STALL_DEBRIS_COLORS.length]))
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  return mesh
}
export function createFishShotMesh(count) {
  const { solid } = fishGeometries(0.26, 0.32, 1, 0)
  const material = new THREE.MeshToonMaterial({ color: P.fishGold, gradientMap: getToonGradient(), emissive: P.fishGold, emissiveIntensity: 0.18 })
  const mesh = new THREE.InstancedMesh(solid, material, count)
  mesh.name = 'vendor-fish-shots'; mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 3
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  return mesh
}

/** 노점 하나(시안 3)를 THREE.Group으로. skinned=true면 차양·간판을 뼈로 움직일 수 있다. userData.stats = 드로콜·삼각형. */
export function createMascotStall({ skinned = false, withStool = true } = {}) {
  const parts = buildMascotStallParts({ skinned, withStool })
  const root = new THREE.Group(); root.name = 'bungeoppang-stall-mascot'
  root.add(parts.body)
  if (parts.glass) root.add(parts.glass)
  root.add(parts.sign)
  const steam = createSteamMesh(parts.steam); root.add(steam)
  const glow = createGlow(parts.glow); root.add(glow)
  const pool = createGroundPool(parts.pool); root.add(pool)
  animateSteam(steam, 0)
  Object.assign(root.userData, { steamMesh: steam, glow, pool, glass: parts.glass, sign: parts.sign, body: parts.body, footprint: parts.footprint, height: parts.height, stats: meshStats(root) })
  return root
}

export function meshStats(root) {
  let drawCalls = 0; let triangles = 0
  root.traverse((o) => {
    if (!(o.isMesh || o.isSprite)) return
    drawCalls += 1
    if (o.isInstancedMesh) triangles += triCount(o.geometry) * o.count
    else if (o.isSprite) triangles += 2
    else triangles += triCount(o.geometry)
  })
  return { drawCalls, triangles: Math.round(triangles) }
}

export function disposeStallObject(root) {
  const shared = new Set([getSchoolyardPropMaterial(), getSchoolyardOutlineMaterial()])
  root?.traverse((o) => {
    o.geometry?.dispose?.()
    if (o.isSkinnedMesh) o.skeleton?.dispose?.()
    if (!o.material || shared.has(o.material)) return
    if (o.material.map && !isSharedGlowTexture(o.material.map)) o.material.map.dispose()
    o.material.dispose()
  })
}

// ── S7 배치(노점 + 아저씨 + 연출 메시) ──────────────────────────────────────────────
// 노점 앞(로컬 +z) = 월드 −x(서쪽 골목), 손잡이(로컬 +x) = 월드 +z(카메라 쪽). 아저씨는 노점 뒤(동쪽 경계 쪽)에서 골목을 본다.
export const BUNGEOPPANG_STALL_YAW = -Math.PI / 2
// 아저씨 자리(노점 로컬): 틀 바로 뒤, 손잡이 쪽으로 조금 비켜 서서 차양 뒤 끝 밖에 머리가 나온다(게임 카메라에서 보인다).
export const BUNGEOPPANG_VENDOR_LOCAL = Object.freeze([0.62, -0.8])
// 한숨 뒤 주저앉는 자리(노점 로컬, 잔해 옆 손잡이 쪽 — 사각형 안).
export const BUNGEOPPANG_SEAT_LOCAL = Object.freeze([1.0, -0.55])
// 노점 로컬(x, z) → 월드
export function localToWorld(origin, yaw, lx, lz, out) {
  const c = Math.cos(yaw); const s = Math.sin(yaw)
  out.x = origin.x + lx * c + lz * s
  out.z = origin.z - lx * s + lz * c
  return out
}
/** data = layout.breakables 항목(사각형). 노점 앞면이 사각형 서쪽 끝, 아저씨는 그 뒤 — 사각형 하나가 노점과 아저씨를 함께 덮는다. */
export function createBungeoppangStallScene(data, { debrisCount = 26, shotCount = 16 } = {}) {
  const rect = { x: data.xUnits, z: data.zUnits, halfX: data.halfXUnits, halfZ: data.halfZUnits }
  const yaw = BUNGEOPPANG_STALL_YAW
  const origin = { x: rect.x - rect.halfX + 0.65, z: rect.z - 0.1 }
  const stall = createMascotStall({ skinned: true, withStool: true })
  stall.name = 'village-bungeoppang-stall'
  stall.position.set(origin.x, 0, origin.z); stall.rotation.y = yaw
  const vendor = buildVendorParts()
  const home = localToWorld(origin, yaw, BUNGEOPPANG_VENDOR_LOCAL[0], BUNGEOPPANG_VENDOR_LOCAL[1], { x: 0, z: 0 })
  const seat = localToWorld(origin, yaw, BUNGEOPPANG_SEAT_LOCAL[0], BUNGEOPPANG_SEAT_LOCAL[1], { x: 0, z: 0 })
  vendor.position.set(home.x, 0, home.z); vendor.rotation.y = yaw
  const headSteam = createSteamMesh([{ p: [0, 1.6, 0], rise: 0.55, size: 0.08, speed: 1.6, phase: 0, drift: [0, 0, 0] }], { opacity: 0.85 })
  headSteam.name = 'vendor-head-steam'; headSteam.visible = false
  const debris = createDebrisMesh(debrisCount)
  const shots = createFishShotMesh(shotCount)
  const root = new THREE.Group(); root.name = 'village-bungeoppang-stall-root'
  root.add(stall); root.add(vendor); root.add(headSteam); root.add(debris); root.add(shots)
  root.userData.stats = { stall: meshStats(stall), vendor: meshStats(vendor), headSteam: meshStats(headSteam), debris: meshStats(debris), shots: meshStats(shots) }
  return { id: data.id, rect, yaw, origin, stall, vendor, home, seat, headSteam, debris, shots, root, bones: stall.userData.body.userData.skeleton.bones }
}
