// 도끼다시(테라조) 바닥 캔버스: 밝은 회색 바탕에 흰·검정·갈색 돌 조각, 두 유닛 남짓마다 얇은 줄눈.
// 실제 한국 학교 복도 사진을 보고 정한 색이다(사진은 쓰지 않는다). 스테이지 데이터 floorSurface: 'terrazzo'가 고른다.
// 시드 고정이라 언제 만들어도 같은 바닥이고, 가장자리에 걸친 조각은 반대쪽에도 그려 이음새가 없다.
import * as THREE from 'three'

export const TERRAZZO = Object.freeze({
  canvasSize: 1024,
  slabWorldSize: 2.4,
  slabsPerCanvas: 2,
  slabTones: Object.freeze(['#8F908C', '#959590', '#93948F', '#8C8D8A']),
  joint: '#5F5F5B',
  jointWidth: 0.026,
  // [색, 개수, 최소·최대 반지름(units)]
  chips: Object.freeze([
    Object.freeze(['#A9A9A3', 1700, 0.014, 0.034]),
    Object.freeze(['#767672', 1700, 0.012, 0.03]),
    Object.freeze(['#CFCDC5', 1100, 0.012, 0.036]),
    Object.freeze(['#4E4D49', 1000, 0.01, 0.028]),
    Object.freeze(['#86705A', 380, 0.012, 0.028]),
  ]),
  seed: 0x7e22a220,
})

export function terrazzoRepeat({ width, depth }) {
  const world = TERRAZZO.slabWorldSize * TERRAZZO.slabsPerCanvas
  return { x: width / world, z: depth / world }
}

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function buildTerrazzoTexture(planeSize, { anisotropy = 4 } = {}) {
  if (typeof document === 'undefined') return null
  const T = TERRAZZO
  const size = T.canvasSize
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const random = mulberry32(T.seed)
  const slab = size / T.slabsPerCanvas
  const unit = slab / T.slabWorldSize

  for (let row = 0; row < T.slabsPerCanvas; row += 1) {
    for (let col = 0; col < T.slabsPerCanvas; col += 1) {
      ctx.fillStyle = T.slabTones[(row * T.slabsPerCanvas + col) % T.slabTones.length]
      ctx.fillRect(col * slab, row * slab, slab, slab)
    }
  }
  // 돌 조각: 색마다 한 경로로 모아 한 번에 칠한다(진입 때 한 번).
  for (const [color, count, min, max] of T.chips) {
    ctx.fillStyle = color
    ctx.beginPath()
    for (let i = 0; i < count; i += 1) {
      const x = random() * size
      const y = random() * size
      const r = (min + (max - min) * random() ** 2) * unit
      const sides = 4 + Math.floor(random() * 3)
      const turn = random() * Math.PI
      const pts = Array.from({ length: sides }, (_, k) => {
        const angle = turn + (k / sides) * Math.PI * 2
        const reach = r * (0.65 + random() * 0.6)
        return [Math.cos(angle) * reach, Math.sin(angle) * reach]
      })
      const pad = r * 1.3
      const xs = x < pad ? [0, size] : x > size - pad ? [0, -size] : [0]
      const ys = y < pad ? [0, size] : y > size - pad ? [0, -size] : [0]
      for (const ox of xs) {
        for (const oy of ys) {
          pts.forEach(([px, py], k) => (k ? ctx.lineTo(x + ox + px, y + oy + py) : ctx.moveTo(x + ox + px, y + oy + py)))
          ctx.closePath()
        }
      }
    }
    ctx.fill()
  }
  // 줄눈: 캔버스 가장자리는 반폭씩 나눠 그려 반복해도 한 줄로 이어진다.
  ctx.fillStyle = T.joint
  const joint = T.jointWidth * unit
  for (let i = 0; i <= T.slabsPerCanvas; i += 1) {
    ctx.fillRect(i * slab - joint / 2, 0, joint, size)
    ctx.fillRect(0, i * slab - joint / 2, size, joint)
  }

  const texture = new THREE.CanvasTexture(canvas)
  const repeat = terrazzoRepeat(planeSize)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(repeat.x, repeat.z)
  texture.anisotropy = anisotropy
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}
