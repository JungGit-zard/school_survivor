// Stage 1~5 바닥의 "높이"와 햇빛. 전부 바닥에 그린 평평한 면이다.
// 카메라 각도가 고정(45°, 회전 없음)이라 높이 h인 모서리는 바닥에서 북쪽(−Z)으로 h만큼 밀린 자리에 보인다.
// 그래서 윗면·앞면·그림자를 그 비율로 칠하면 턱이나 매트가 실제로 솟은 것처럼 보인다.
// 진짜 높이를 주지 않는 이유: 발이 파묻히고, 바닥 경고(0.025↑)가 가려지고, 충돌체 없는 벽이 생긴다.
// 순수 함수다. 반환값은 그리는 순서대로 쌓은 다각형 목록 { pts: [[x, z], …](볼록), tint, alpha | alphas }.
import { SHADOW_KX, SHADOW_KZ } from './planarShadow.js'
import { convexHull } from './planarShadowBake.js'

export const RELIEF_SHADOW = '#5A4A48'
const SHADOW_ALPHA = 0.38

export const rectPts = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]
export const flat = (rect, tint, alpha = 1) => ({ pts: rectPts(...rect), tint, alpha })

// 한쪽에서 진하고 반대쪽에서 사라지는 띠. dir = 사라지는 쪽.
export function fade([x0, z0, x1, z1], dir, alpha = 0.34, tint = RELIEF_SHADOW) {
  const a = alpha
  const alphas = { south: [a, a, 0, 0], east: [a, 0, 0, a], north: [0, 0, a, a], west: [0, a, a, 0] }[dir]
  return { pts: rectPts(x0, z0, x1, z1), tint, alphas }
}

function mix(hex, k) {
  const n = parseInt(hex.slice(1), 16)
  const to = k > 1 ? 255 : 0
  const t = k > 1 ? k - 1 : 1 - k
  return `#${[16, 8, 0].map((s) => Math.round(((n >> s) & 255) * (1 - t) + to * t).toString(16).padStart(2, '0')).join('')}`
}

// 남쪽을 보는 단. 북쪽이 h만큼 높다: 밝은 윗모서리, 어두운 앞면, 아래쪽으로 번지는 그림자.
export function riser(x0, x1, z, h, tint) {
  return [
    flat([x0, z - 0.16, x1, z], mix(tint, 1.58)),
    flat([x0, z, x1, z + h], mix(tint, 0.74)),
    flat([x0, z + h * 0.82, x1, z + h], mix(tint, 0.6)),
    fade([x0, z + h, x1, z + h + 0.18 + h], 'south', 0.4),
  ]
}

// 상자 하나: 바닥 자리 (x, z), 크기 w × d, 높이 h, 회전 rot(라디안). mark: 'tape' = 상자 테이프, 'seam' = 방석·매트 박음선.
export function solid(x, z, w, d, h, rot, tint, mark = null) {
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
  const top = (kx, kz) => base.map(([px, pz], i) => {
    const u = [-1, 1, 1, -1][i] * w * kx / 2
    const v = [-1, -1, 1, 1][i] * d * kz / 2
    return kx === 1 && kz === 1 ? [px, pz - h] : [x + u * c - v * s, z + u * s + v * c - h]
  })
  out.push({ pts: top(1, 1), tint, alpha: 1 })
  if (mark === 'tape') out.push({ pts: top(0.16, 1), tint: mix(tint, 1.4), alpha: 1 })
  if (mark === 'seam') out.push({ pts: top(0.8, 0.8), tint: mix(tint, 0.86), alpha: 1 }, { pts: top(0.72, 0.72), tint: mix(tint, 1.16), alpha: 1 })
  return out
}

// 왼쪽 위 창에서 들어온 햇빛. 색을 1보다 밝게(gain) 줘서 밝은 바닥 위에서도 햇빛으로 보인다. (x, z) = 북서 모서리, w = 창 폭(Z), len = 뻗은 길이. 살대 자리는 비운다.
export function windowLight(x, z, w, len, { alpha = 0.42, cols = 2, rows = 2, tint = '#FFF6DC' } = {}) {
  const run = Math.hypot(SHADOW_KX, SHADOW_KZ)
  const at = (u, v) => [x + (u * SHADOW_KX) / run, z + v + (u * SHADOW_KZ) / run]
  const gap = 0.1
  const pu = (len - gap * (cols - 1)) / cols
  const pv = (w - gap * (rows - 1)) / rows
  const out = []
  for (let i = 0; i < cols; i += 1) {
    for (let j = 0; j < rows; j += 1) {
      const u = i * (pu + gap)
      const v = j * (pv + gap)
      out.push({ pts: [at(u, v), at(u + pu, v), at(u + pu, v + pv), at(u, v + pv)], tint, gain: 1.3, alpha: Math.min(0.75, alpha * 1.4) * (1 - 0.3 * (i / cols)) })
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
    { pts: quad(-0.36, -0.5, 0.36, 0.5, 0.035, 0.035), tint: RELIEF_SHADOW, alpha: 0.26 },
    { pts: quad(-0.36, -0.5, 0.36, 0.5), tint, alpha: 1 },
    ...[-0.3, -0.1, 0.1].map((v, i) => ({ pts: quad(-0.25, v, i === 2 ? 0.08 : 0.25, v + 0.06), tint: ink, alpha: 0.75 })),
  ]
}

// 바닥에 깐 얇은 자리(돗자리·발판): 윗면, 안쪽 줄, 남쪽 두께, 아래·오른쪽 그림자.
export function pad([x0, z0, x1, z1], tint, { line = null, inset = 0.14, h = 0.09 } = {}) {
  const out = [
    fade([x0 + 0.06, z1 + h, x1 + 0.1, z1 + h + 0.2], 'south', 0.36), fade([x1, z0 + 0.08, x1 + 0.2, z1 + h], 'east', 0.36),
    flat([x0, z1, x1, z1 + h], mix(tint, 0.62)), flat([x0, z0, x1, z1], tint),
  ]
  if (line) out.push(flat([x0 + inset, z0 + inset, x1 - inset, z1 - inset], line), flat([x0 + inset + 0.07, z0 + inset + 0.07, x1 - inset - 0.07, z1 - inset - 0.07], tint))
  return out
}

// 세로(Z) 방향 단의 옆면. 높은 쪽이 바깥이고, side = 낮은 통로가 있는 쪽(+1 동, −1 서). 왼쪽 위 해라 동쪽 아래에만 그림자가 진다.
export function kerbSide(x, z0, z1, w, tint, side) {
  const rect = (a, b) => (side > 0 ? [x + a, z0, x + b, z1] : [x - b, z0, x - a, z1])
  const out = [flat(rect(-0.2, 0), mix(tint, 1.58)), flat(rect(0, w), mix(tint, side > 0 ? 0.74 : 1)), flat(rect(w * 0.8, w), mix(tint, 0.56))]
  if (side > 0) out.push(fade([x + w, z0, x + w + 0.55, z1 + 0.12], 'east', 0.45))
  return out
}

const step = (x, z, rot, u, v) => [x + u * Math.cos(rot) - v * Math.sin(rot), z + u * Math.sin(rot) + v * Math.cos(rot)]

// 쌓인 책 더미.
export function books(x, z, rot, tints) {
  return tints.flatMap((tint, i) => solid(x, z - i * 0.1, 0.5, 0.38, 0.1, rot + (i % 2 ? 0.22 : -0.1), tint))
}

// 남쪽을 보고 선 낮은 칸막이 수납장. 어두운 칸마다 물건(items 색, null = 빈칸)이 보인다. (x, z) = 바닥 자리 중심.
// kind: 'shoe' = 낮은 덩어리 둘, 'book' = 세운 책등 셋, 'bag' = 큰 덩어리 하나.
export function rack(x, z, w, tint, items, { h = 0.7, d = 0.46, rows = 2, cols = 3, kind = 'shoe' } = {}) {
  const out = solid(x, z, w, d, h, 0, tint)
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
      const bars = { shoe: [[0.1, 0.44, 0.52], [0.54, 0.88, 0.52]], book: [[0.08, 0.3, 0.86], [0.34, 0.54, 0.7], [0.58, 0.84, 0.8]], bag: [[0.14, 0.86, 0.76]] }[kind]
      bars.forEach(([a, b, t], i) => out.push(flat([x0 + cw * a, z1 - ch * t, x0 + cw * b, z1], kind === 'book' ? items[(row * cols + col + i) % items.length] ?? item : item)))
    }
  }
  return out
}

// 길게 이어진 배식대: 밝은 상판, 어두운 앞판과 세로 이음선, 아래 그림자. (x0~x1, 앞면 바닥선 z)
export function counter(x0, x1, z, { h = 0.62, d = 0.62, top = '#F2F2E8', front = '#6F948A' } = {}) {
  const out = [
    flat([x0, z - h - d, x1, z - h], top), flat([x0, z - h, x1, z], front),
    flat([x0, z - h, x1, z - h + 0.07], mix(top, 0.82)), flat([x0, z - 0.1, x1, z], mix(front, 0.62)),
  ]
  for (let x = x0 + 1.15; x < x1 - 0.3; x += 1.15) out.push(flat([x, z - h + 0.07, x + 0.04, z - 0.1], mix(front, 0.72)))
  return out
}

// 급식 식판: 테두리, 밥·국·반찬 칸.
export function tray(x, z, rot) {
  const cell = (u, v, w, d, tint) => ({ pts: [[-w, -d], [w, -d], [w, d], [-w, d]].map(([a, b]) => step(x, z - 0.06, rot, u + a, v + b)), tint, alpha: 1 })
  return [...solid(x, z, 0.74, 0.5, 0.06, rot, '#DDE4DF'), cell(-0.17, 0.08, 0.13, 0.1, '#FBF6E8'), cell(0.17, 0.08, 0.12, 0.1, '#D98A5B'), cell(-0.2, -0.14, 0.09, 0.06, '#8DB56E'), cell(0.02, -0.14, 0.08, 0.06, '#E3B65C'), cell(0.22, -0.14, 0.08, 0.06, '#A9B7B1')]
}
