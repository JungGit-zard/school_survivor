// E112 붕어빵 리어카(Stage 7 치프) 로우폴리 툰 메시. 2026-12-05, threemini.
// 2026-11-29부터 임시로 Stage 6 E104의 빨강·흰 공으로 그려지던 리어카를 제 모양으로: 나무 리어카 몸통 + 바퀴 2(바퀴살) +
// 빨강·크림 줄무늬 차양(기둥 4) + 붕어빵 틀(무쇠) + 붕어빵 6마리 판 + 앞면 붕어빵 간판 + 뒤 손잡이 + 앞 받침다리.
//
// 한 지오메트리 = 몸통 + 외곽선 껍질(aOutline 1 → 프래그먼트에서 #050209, 뒤집힌 껍질)이라 InstancedMesh 1개 = 드로콜 1개
// (RollingBallLayer의 공과 같은 방식). 색은 정점 색(팔레트 아래), 재질은 MeshToonMaterial(공용 그라디언트) + 발광 0.16(몸 레이어와 같다).
// 바퀴(aWheel 1, 껍질 포함)는 인스턴스 속성 iWheel(rad)만큼 바퀴 축(x축, y = axleY, z = 0) 둘레로 셰이더에서 돈다 — 리어카는
// 공처럼 통째로 구르지 않고 서서 간다.
//
// 좌표: 원점 = 바닥 가운데, +z = 앞(진행 방향, 간판 쪽), 손잡이 = -z(미는 대장 쪽), 바퀴 축 = x. 크기 = 월드 u 그대로(인스턴스 배율 1):
// 발자국 약 1.42 × 1.37u — 판정 원 지름 1.6u(E112_CART.ballRadius 0.8) 안. 높이(차양 위) 1.12u — 미는 대장(치프 배율 1.55, 약 1.16u)보다
// 낮아 위에서 내려다보는 카메라에서 대장을 가리지 않는다.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { getToonGradient } from './toon.js'
import { createOutlineGeometry } from './projectileZombieShotGeometry.js'
import { E112_CART_VISUAL } from './novelZombie2Wave3Visuals.js'

export const CART_PALETTE = Object.freeze({
  wood: '#B8743E', woodDark: '#7A4626', pole: '#6B3D22',
  rubber: '#2B2A30', hub: '#D9D4C7', spoke: '#C9C2B0',
  tray: '#5B5C64', mold: '#34343B', moldLid: '#4A4A52',
  awningRed: '#D93B3B', awningCream: '#FFF1D6',
  fish: '#E1A040', fishDark: '#C47F2C',
  signBoard: '#FFE7A3', signFish: '#C8572E',
})
const OUTLINE_RGB = [0x05 / 255, 0x02 / 255, 0x09 / 255]
const linear = (hex) => new THREE.Color(hex) // THREE.Color(hex) → 작업 색공간(선형) 값

// 조각 하나: 비색인·면 법선(툰 단이 면마다 끊긴다), 정점 색, aWheel. outline=false면 껍질을 만들지 않는다(작은 장식).
// hullOnly = 몸은 그리지 않고 껍질만(줄무늬 차양처럼 여러 조각이 한 덩어리로 보여야 할 때 그 덩어리 외곽선).
function piece(geometry, hex, { wheel = 0, outline = true, hullOnly = false } = {}) {
  let g = geometry.index ? geometry.toNonIndexed() : geometry
  if (g !== geometry) geometry.dispose()
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  g.computeVertexNormals()
  const n = g.attributes.position.count
  const c = linear(hex)
  const colors = new Float32Array(n * 3)
  for (let i = 0; i < n; i += 1) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  g.setAttribute('aWheel', new THREE.BufferAttribute(new Float32Array(n).fill(wheel), 1))
  g.userData.outline = outline || hullOnly
  g.userData.hullOnly = hullOnly
  return g
}
const box = (x0, y0, z0, x1, y1, z1, hex, opts) => piece(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), hex, opts)

// 붕어빵 한 마리(머리 = +x): 납작한 타원체 몸 + 납작한 삼각 꼬리.
function fish(parts, x, y, z, len, hex, { outline = true, flat = 0.32, yaw = 0 } = {}) {
  const body = new THREE.SphereGeometry(0.5, 8, 5).scale(len * 0.78, len * flat, len * 0.46)
  body.translate(len * 0.08, 0, 0)
  const tail = new THREE.ConeGeometry(len * 0.24, len * 0.3, 3).rotateZ(Math.PI / 2).scale(1, flat * 1.6, 1).translate(-len * 0.43, 0, 0)
  for (const g of [body, tail]) {
    g.rotateY(yaw).translate(x, y, z)
    parts.push(piece(g, hex, { outline }))
  }
}

function wheelParts(parts, side) {
  const { wheelRadius: r, axleY } = E112_CART_VISUAL
  const x = side * 0.62
  parts.push(piece(new THREE.CylinderGeometry(r, r, 0.08, 12).rotateZ(Math.PI / 2).translate(x, axleY, 0), CART_PALETTE.rubber, { wheel: 1 }))
  parts.push(piece(new THREE.CylinderGeometry(0.08, 0.08, 0.1, 8).rotateZ(Math.PI / 2).translate(x, axleY, 0), CART_PALETTE.hub, { wheel: 1, outline: false }))
  // 바퀴살 십자(바깥 면): 도는 게 보이도록 고무와 대비되는 밝은 색.
  const ox = x + side * 0.045
  parts.push(box(ox - 0.012, axleY - 0.25, -0.03, ox + 0.012, axleY + 0.25, 0.03, CART_PALETTE.spoke, { wheel: 1, outline: false }))
  parts.push(box(ox - 0.012, axleY - 0.03, -0.25, ox + 0.012, axleY + 0.03, 0.25, CART_PALETTE.spoke, { wheel: 1, outline: false }))
}

/** 리어카 몸 조각들(병합 전). 테스트가 크기·색을 본다. */
export function createBungeoppangCartParts() {
  const P = CART_PALETTE
  const parts = []
  const { axleY } = E112_CART_VISUAL
  // 나무 몸통 + 위아래 테두리 + 앞면 널빤지 홈
  parts.push(box(-0.55, axleY + 0.02, -0.5, 0.55, 0.7, 0.5, P.wood))
  parts.push(box(-0.58, 0.68, -0.53, 0.58, 0.74, 0.53, P.woodDark))
  parts.push(box(-0.57, axleY, -0.52, 0.57, axleY + 0.06, 0.52, P.woodDark))
  for (const x of [-0.46, 0.46]) parts.push(box(x - 0.02, axleY + 0.06, 0.5, x + 0.02, 0.68, 0.515, P.woodDark, { outline: false }))
  // 앞면 간판(크림 판 + 붕어빵 그림)
  parts.push(box(-0.38, 0.4, 0.5, 0.38, 0.64, 0.53, P.signBoard))
  fish(parts, 0.0, 0.52, 0.545, 0.4, P.signFish, { outline: false, flat: 0.5 })
  // 판(쟁반)·붕어빵 틀(무쇠, 차양 밑 뒤쪽)·틀 뚜껑 줄
  parts.push(box(-0.52, 0.74, -0.46, 0.52, 0.78, 0.46, P.tray))
  parts.push(box(-0.45, 0.78, -0.42, 0.45, 0.88, -0.02, P.mold))
  parts.push(box(-0.42, 0.88, -0.39, 0.42, 0.9, -0.05, P.moldLid, { outline: false }))
  // 붕어빵 6마리(차양 밖 앞쪽 판, 2줄 × 3) — 위에서 내려다보는 게임 카메라에 보이도록 차양이 덮지 않는다.
  for (const [k, z] of [[0, 0.16], [1, 0.35]]) {
    for (const [j, x] of [[0, -0.3], [1, 0], [2, 0.3]]) fish(parts, x, 0.82, z, 0.27, (j + k) % 2 ? P.fishDark : P.fish, { yaw: (j - 1) * 0.12, flat: 0.36 })
  }
  // 차양 기둥 4(뒤 모서리 2 + 판 가운데 2)
  for (const x of [-0.52, 0.52]) for (const z of [-0.44, 0.02]) parts.push(box(x - 0.025, 0.74, z - 0.025, x + 0.025, 1.06, z + 0.025, P.pole))
  // 줄무늬 차양(빨강·크림 6줄, x 방향, 뒤쪽 절반 + 조금) + 앞·뒤 드림(같은 줄무늬). 줄마다 외곽선을 두르면 줄 사이에 검은 선이
  // 생기므로 줄은 외곽선 없이, 차양·드림 덩어리마다 껍질만(hullOnly) 하나씩.
  const stripes = 6, x0 = -0.66, w = 1.32 / stripes
  const roof = [1.06, 1.12, -0.62, 0.1], front = [0.96, 1.06, 0.07, 0.11], back = [0.99, 1.06, -0.63, -0.59]
  for (let i = 0; i < stripes; i += 1) {
    const hex = i % 2 ? P.awningCream : P.awningRed
    const a = x0 + i * w, b = a + w
    for (const [y0, y1, z0, z1] of [roof, front, back]) parts.push(box(a, y0, z0, b, y1, z1, hex, { outline: false }))
  }
  for (const [y0, y1, z0, z1] of [roof, front, back]) parts.push(box(x0, y0, z0, -x0, y1, z1, P.awningRed, { hullOnly: true }))
  // 손잡이(뒤, 미는 쪽) 2 + 손잡이 가로대
  for (const x of [-0.4, 0.4]) parts.push(box(x - 0.025, 0.6, -0.66, x + 0.025, 0.65, -0.5, P.woodDark))
  parts.push(box(-0.44, 0.585, -0.7, 0.44, 0.665, -0.64, P.woodDark))
  // 앞 받침다리 2(리어카가 수평으로 선다) + 바퀴 축 막대
  for (const x of [-0.4, 0.4]) parts.push(box(x - 0.03, 0, 0.36, x + 0.03, axleY + 0.04, 0.42, P.woodDark))
  parts.push(box(-0.6, axleY - 0.02, -0.02, 0.6, axleY + 0.02, 0.02, P.woodDark, { outline: false }))
  wheelParts(parts, -1)
  wheelParts(parts, 1)
  return parts
}

/** 몸 + 외곽선 껍질 + 인스턴스 바퀴각(iWheel) 한 지오메트리. aOutline: 몸 0 / 껍질 1. */
export function createBungeoppangCartGeometry(capacity = E112_CART_VISUAL.capacity, outlineWidth = E112_CART_VISUAL.outlineWidth) {
  const parts = createBungeoppangCartParts()
  const flag = (g, value) => g.setAttribute('aOutline', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(value), 1))
  const hulls = parts.filter((g) => g.userData.outline).map((g) => {
    const hull = createOutlineGeometry(g, outlineWidth) // color는 지운다 — 병합을 위해 0으로 다시 단다
    flipWinding(hull)
    hull.setAttribute('color', new THREE.BufferAttribute(new Float32Array(hull.attributes.position.count * 3), 3))
    return hull
  })
  const bodies = parts.filter((g) => !g.userData.hullOnly)
  for (const g of bodies) flag(g, 0)
  for (const g of hulls) flag(g, 1)
  const merged = mergeGeometries([...bodies, ...hulls], false)
  for (const g of [...parts, ...hulls]) g.dispose()
  const wheel = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1)
  wheel.setUsage(THREE.DynamicDrawUsage)
  merged.setAttribute('iWheel', wheel)
  merged.computeBoundingSphere()
  return merged
}

function flipWinding(geometry) {
  for (const name of Object.keys(geometry.attributes)) {
    const attribute = geometry.attributes[name]
    const n = attribute.itemSize
    const a = attribute.array
    for (let tri = 0; tri < attribute.count; tri += 3) {
      for (let k = 0; k < n; k += 1) {
        const i1 = (tri + 1) * n + k; const i2 = (tri + 2) * n + k
        const t = a[i1]; a[i1] = a[i2]; a[i2] = t
      }
    }
  }
  return geometry
}

export function createBungeoppangCartMaterial() {
  const { axleY } = E112_CART_VISUAL
  const material = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: getToonGradient() })
  material.name = 'e112-bungeoppang-cart-toon'
  const f = (v) => v.toFixed(4)
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aOutline;\nattribute float aWheel;\nattribute float iWheel;\nvarying float vCartOutline;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  float cartC = cos(iWheel); float cartS = sin(iWheel);
  if (aWheel > 0.5) objectNormal.yz = vec2(cartC * objectNormal.y - cartS * objectNormal.z, cartS * objectNormal.y + cartC * objectNormal.z);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vCartOutline = aOutline;
  if (aWheel > 0.5) {
    vec2 cartP = transformed.yz - vec2(${f(axleY)}, 0.0);
    transformed.yz = vec2(${f(axleY)}, 0.0) + vec2(cartC * cartP.x - cartS * cartP.y, cartS * cartP.x + cartC * cartP.y);
  }`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vCartOutline;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * 0.16;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
  if (vCartOutline > 0.5) gl_FragColor = vec4(${OUTLINE_RGB.map(f).join(', ')}, 1.0);`)
  }
  material.customProgramCacheKey = () => 'e112-bungeoppang-cart-v1'
  return material
}
