// Stage 1~5 바닥의 "높이"와 햇빛. 전부 바닥에 그린 평평한 면이다.
// 카메라 각도가 고정(45°, 회전 없음)이라 높이 h인 모서리는 바닥에서 북쪽(−Z)으로 h만큼 밀린 자리에 보인다.
// 그래서 윗면·앞면·그림자를 그 비율로 칠하면 물건이 실제로 솟은 것처럼 보인다. 충돌체가 없으니 솟아 보이는 그림은 벽 밖에만 둔다.
// 진짜 높이를 주지 않는 이유: 발이 파묻히고, 바닥 경고(0.025↑)가 가려지고, 충돌체 없는 벽이 생긴다.
// 순수 함수다. 반환값은 그리는 순서대로 쌓은 다각형 목록 { pts: [[x, z], …](볼록), tint, alpha | alphas }.
import { SHADOW_KX, SHADOW_KZ } from './planarShadow.js'
import { convexHull } from './planarShadowBake.js'

export const RELIEF_SHADOW = '#5A4A48'
const SHADOW_ALPHA = 0.38

export const rectPts = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]
export const flat = (rect, tint, alpha = 1) => ({ pts: rectPts(...rect), tint, alpha })

function mix(hex, k) {
  const n = parseInt(hex.slice(1), 16)
  const to = k > 1 ? 255 : 0
  const t = k > 1 ? k - 1 : 1 - k
  return `#${[16, 8, 0].map((s) => Math.round(((n >> s) & 255) * (1 - t) + to * t).toString(16).padStart(2, '0')).join('')}`
}

// 보이는 높이(rise)를 다각형마다 적는다. 걸어 다니는 자리(맵 경계 안)에는 FLAT_RISE_MAX보다 높아 보이는 그림을 두지 않는다
// (indoorFloorArt.test.js가 검사한다). 그림자 색을 쓰는 다각형에는 반드시 rise가 있어야 한다.
export const FLAT_RISE_MAX = 0.1
const lift = (rise, polys) => polys.map((poly) => ({ ...poly, rise }))

// 바닥에 박은 납작한 무늬(자리 표시·타일 조각). 두께와 그림자가 없다. line이 있으면 안쪽에 줄 하나.
export function inlay(x, z, w, d, rot, tint, line = null) {
  const c = Math.cos(rot)
  const s = Math.sin(rot)
  const face = (k) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => {
    const u = sx * (w / 2 - k)
    const v = sz * (d / 2 - k)
    return [x + u * c - v * s, z + u * s + v * c]
  })
  const out = [{ pts: face(0), tint, alpha: 1 }]
  if (line) out.push({ pts: face(0.09), tint: line, alpha: 1 }, { pts: face(0.14), tint, alpha: 1 })
  return out
}

// 상자 하나: 바닥 자리 (x, z), 크기 w × d, 높이 h, 회전 rot(라디안).
export function solid(x, z, w, d, h, rot, tint) {
  const c = Math.cos(rot)
  const s = Math.sin(rot)
  const base = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => [x + (sx * w * c - sz * d * s) / 2, z + (sx * w * s + sz * d * c) / 2])
  const out = [{
    pts: convexHull([...base, ...base.map(([px, pz]) => [px + SHADOW_KX * h, pz + SHADOW_KZ * h])]),
    tint: RELIEF_SHADOW, alpha: SHADOW_ALPHA,
  }]
  for (let i = 0; i < 4; i += 1) {
    const a = base[i]
    const b = base[(i + 1) % 4]
    const nx = b[1] - a[1]
    const nz = a[0] - b[0]
    const len = Math.hypot(nx, nz)
    if (nz / len < 0.04) continue // 카메라에 등을 보이는 옆면
    out.push({ pts: [[b[0], b[1] - h], [a[0], a[1] - h], a, b], tint: mix(tint, nx / len < -0.2 ? 0.82 : nx / len > 0.2 ? 0.58 : 0.7), alpha: 1 })
  }
  out.push({ pts: base.map(([px, pz]) => [px, pz - h]), tint, alpha: 1 })
  return lift(h, out)
}

// 왼쪽 위 창에서 들어온 햇빛. 색을 1보다 밝게(gain) 줘서 밝은 바닥 위에서도 햇빛으로 보인다. (x, z) = 북서 모서리, w = 창 폭(Z), len = 뻗은 길이. 살대 자리는 비운다.
export function windowLight(x, z, w, len, { alpha = 0.42, cols = 2, rows = 2, tint = '#FFF6DC', gap = 0.1, gain = 1.3 } = {}) {
  const run = Math.hypot(SHADOW_KX, SHADOW_KZ)
  const at = (u, v) => [x + (u * SHADOW_KX) / run, z + v + (u * SHADOW_KZ) / run]
  const pu = (len - gap * (cols - 1)) / cols
  const pv = (w - gap * (rows - 1)) / rows
  const out = []
  for (let i = 0; i < cols; i += 1) {
    for (let j = 0; j < rows; j += 1) {
      const u = i * (pu + gap)
      const v = j * (pv + gap)
      out.push({ pts: [at(u, v), at(u + pu, v), at(u + pu, v + pv), at(u, v + pv)], tint, gain, alpha: Math.min(0.85, alpha * 1.4) * (1 - 0.3 * (i / cols)) })
    }
  }
  return out
}

// 윤 나는 바닥에 비친 불빛: 가운데 심(w × len)은 고르게 밝고 feather 폭만큼 부드럽게 사라지는 긴 띠. 정점마다 불투명도(alphas)가 다르다.
export function sheen(x, z, w, len, feather, alpha, tint = '#FFFFFF') {
  const xs = [-w / 2 - feather, -w / 2, w / 2, w / 2 + feather].map((k) => x + k)
  const zs = [-len / 2 - feather * 2, -len / 2, len / 2, len / 2 + feather * 2].map((k) => z + k)
  const at = (i, j) => (i % 3 && j % 3 ? alpha : 0)
  const out = []
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      out.push({ pts: [[xs[i], zs[j]], [xs[i + 1], zs[j]], [xs[i + 1], zs[j + 1]], [xs[i], zs[j + 1]]], tint, alphas: [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)] })
    }
  }
  return out
}

// 떨어진 종이 한 장(글줄 포함). size = 긴 변.
export function paper(x, z, size, rot, tint = '#FBF7EA', ink = '#A9B2B0') {
  const c = Math.cos(rot)
  const s = Math.sin(rot)
  const quad = (u0, v0, u1, v1, ox = 0, oz = 0) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]
    .map(([u, v]) => [x + ox + (u * c - v * s) * size, z + oz + (u * s + v * c) * size])
  return [
    { rise: 0.035, pts: quad(-0.36, -0.5, 0.36, 0.5, 0.035, 0.035), tint: RELIEF_SHADOW, alpha: 0.26 },
    { pts: quad(-0.36, -0.5, 0.36, 0.5), tint, alpha: 1 },
    ...[-0.3, -0.1, 0.1].map((v, i) => ({ pts: quad(-0.25, v, i === 2 ? 0.08 : 0.25, v + 0.06), tint: ink, alpha: 0.75 })),
  ]
}

const step = (x, z, rot, u, v) => [x + u * Math.cos(rot) - v * Math.sin(rot), z + u * Math.sin(rot) + v * Math.cos(rot)]

// 남쪽을 보고 선 신발장. 걸을 수 없는 벽 밖에만 세운다. 어두운 칸마다 신발(items 색, null = 빈칸)이 보인다. (x, z) = 바닥 자리 중심.
// 걷는 자리로 넘어오지 않게 바닥 그림자는 그리지 않는다.
export function rack(x, z, w, tint, items, { h = 0.7, d = 0.46, rows = 2, cols = 3 } = {}) {
  const out = solid(x, z, w, d, h, 0, tint).slice(1)
  const left = x - w / 2
  const foot = z + d / 2 // 앞면이 바닥에 닿는 선. 앞면 높이 t는 z = foot − t에 그려진다.
  out.push(flat([left, foot - h - 0.05, left + w, foot - h + 0.03], mix(tint, 1.45)))
  const cw = (w - 0.06 * (cols + 1)) / cols
  const ch = (h - 0.07 - 0.05 * rows) / rows
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const x0 = left + 0.06 + col * (cw + 0.06)
      const z1 = foot - 0.05 - row * (ch + 0.05)
      out.push(flat([x0, z1 - ch, x0 + cw, z1], mix(tint, 0.34)))
      const item = items[(row * cols + col) % items.length]
      if (!item) continue
      for (const [a, b] of [[0.1, 0.44], [0.54, 0.88]]) out.push(flat([x0 + cw * a, z1 - ch * 0.52, x0 + cw * b, z1], item))
    }
  }
  return lift(h, out)
}

// 급식 식판: 테두리, 밥·국·반찬 칸.
export function tray(x, z, rot) {
  const cell = (u, v, w, d, tint) => ({ rise: 0.06, pts: [[-w, -d], [w, -d], [w, d], [-w, d]].map(([a, b]) => step(x, z - 0.06, rot, u + a, v + b)), tint, alpha: 1 })
  return [...solid(x, z, 0.74, 0.5, 0.06, rot, '#DDE4DF'), cell(-0.17, 0.08, 0.13, 0.1, '#FBF6E8'), cell(0.17, 0.08, 0.12, 0.1, '#D98A5B'), cell(-0.2, -0.14, 0.09, 0.06, '#8DB56E'), cell(0.02, -0.14, 0.08, 0.06, '#E3B65C'), cell(0.22, -0.14, 0.08, 0.06, '#A9B7B1')]
}
