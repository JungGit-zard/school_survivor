import * as THREE from 'three'

// 2026-12-18 한 개의 고정된 해: 왼쪽 위에서 비치고 그림자는 어디서나 오른쪽 아래로 눕는다.
// 실시간 그림자맵 없이 형상을 바닥 평면에 눌러 그린다: (x, y, z) → (x + KX·y, FLOOR_Y, z + KZ·y).
// 왼→오른쪽은 Game.jsx 키 라이트(−10, 22, 12)와 같은 쪽이다. z는 화면 아래(카메라 쪽)로 둔다 — 키 라이트를 그대로
// 따르면 그림자가 물체 뒤로 숨어 안 보인다. 길이 ≈ 물체 높이의 0.69배.
export const SHADOW_KX = 0.6
export const SHADOW_KZ = 0.34
// 바닥 선(.020)보다 위, 역할 고리(.026)·공격 예고(.035~)보다 아래.
export const SHADOW_FLOOR_Y = 0.024
// 스텐실 한 비트로 겹친 그림자를 한 번만 어둡게 한다. 1·3 = 툰 외곽선/로사리, 128 = 벽 웅덩이(lib/wallPuddleStencil.js).
export const SHADOW_STENCIL_BIT = 64
// 인물 그림자가 먼저(발밑 접지 얼룩이 더 어둡다), 그다음 배경 그림자.
export const CHARACTER_SHADOW_RENDER_ORDER = 1
export const STATIC_SHADOW_RENDER_ORDER = 1.1
// 바닥색에 곱하는 값(화면 색 기준). 검정이 아니라 바닥색이 그대로 어두워진다.
export const SHADOW_TINT = Object.freeze([0.63, 0.63, 0.7])
export const CONTACT_TINT = Object.freeze([0.44, 0.43, 0.52])

export const PLANAR_SHADOW_MATRIX = Object.freeze(new THREE.Matrix4().set(
  1, SHADOW_KX, 0, 0,
  0, 0, 0, SHADOW_FLOOR_Y,
  0, SHADOW_KZ, 1, 0,
  0, 0, 0, 1,
))

// 바닥색 × 정점색(곱하기 합성). 정점색은 tintAttribute로만 만든다.
export function createPlanarShadowMaterial() {
  return new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    stencilWrite: true,
    stencilRef: SHADOW_STENCIL_BIT,
    stencilFuncMask: SHADOW_STENCIL_BIT,
    stencilWriteMask: SHADOW_STENCIL_BIT,
    stencilFunc: THREE.NotEqualStencilFunc,
    stencilFail: THREE.KeepStencilOp,
    stencilZFail: THREE.KeepStencilOp,
    stencilZPass: THREE.ReplaceStencilOp,
  })
}

const tintColor = new THREE.Color()
export function linearTint(tint) {
  tintColor.setRGB(tint[0], tint[1], tint[2], THREE.SRGBColorSpace)
  return [tintColor.r, tintColor.g, tintColor.b]
}

function builder() {
  const pos = []; const col = []
  const quad = (tint, a, b, c, d) => { for (const p of [a, b, c, a, c, d]) { pos.push(p[0], p[1], p[2]); col.push(...tint) } }
  const box = (tint, [x0, x1], [y0, y1], [z0, z1], top = true, [a0, a1] = [x0, x1], [c0, c1] = [z0, z1]) => { // a·c = 아랫변
    quad(tint, [a0, y0, c1], [a1, y0, c1], [x1, y1, z1], [x0, y1, z1]); quad(tint, [a0, y0, c0], [a1, y0, c0], [x1, y1, z0], [x0, y1, z0])
    quad(tint, [a0, y0, c0], [a0, y0, c1], [x0, y1, z1], [x0, y1, z0]); quad(tint, [a1, y0, c0], [a1, y0, c1], [x1, y1, z1], [x1, y1, z0])
    if (top) quad(tint, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1])
  }
  const oval = (tint, rx, rz, n = 8) => {
    for (let i = 1; i < n - 1; i += 1) for (const k of [0, i, i + 1]) { const a = k / n * Math.PI * 2; pos.push(Math.cos(a) * rx, 0, Math.sin(a) * rz); col.push(...tint) }
  }
  const build = () => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    return g
  }
  return { quad, box, oval, build }
}

// 풀 좀비 공용 비율(모델 단위 × visualScale·0.333): 발 −0.63 ~ 머리끝 1.06.
export const ZOMBIE_SHADOW_HEIGHT = 1.69
export const ZOMBIE_SHADOW_WIDTH = 1.75

// 키 1, 발 y=0인 사람 모양(삼각형 44개). 접지 얼룩이 먼저 들어가야 스텐실에서 더 어두운 색이 이긴다.
export function createHumanoidShadowGeometry() {
  const b = builder(); const shade = linearTint(SHADOW_TINT)
  b.oval(linearTint(CONTACT_TINT), 0.25, 0.19)
  b.box(shade, [-0.19, 0.19], [0.58, 0.9], [-0.16, 0.16], false)
  // 모서리를 깎은 정수리: 머리 그림자가 네모 딱지로 보이지 않게.
  b.box(shade, [-0.115, 0.115], [0.9, 1], [-0.09, 0.09], true, [-0.19, 0.19], [-0.16, 0.16])
  b.box(shade, [-0.14, 0.14], [0.2, 0.6], [-0.09, 0.09], false)
  for (const side of [-1, 1]) {
    b.quad(shade, [side * 0.14, 0.5, -0.04], [side * 0.25, 0.5, -0.04], [side * 0.25, 0.5, 0.3], [side * 0.14, 0.5, 0.3])
    b.quad(shade, [side * 0.03, 0, 0], [side * 0.14, 0, 0], [side * 0.14, 0.24, 0], [side * 0.03, 0.24, 0])
    b.quad(shade, [side * 0.085, 0, -0.06], [side * 0.085, 0, 0.06], [side * 0.085, 0.24, 0.06], [side * 0.085, 0.24, -0.06])
  }
  return b.build()
}

// 탈것용 상자(밑면 중심 원점, 1×1×1).
export function createBoxShadowGeometry() {
  const b = builder()
  b.quad(linearTint(CONTACT_TINT), [-0.46, 0, -0.46], [0.46, 0, -0.46], [0.46, 0, 0.46], [-0.46, 0, 0.46])
  b.box(linearTint(SHADOW_TINT), [-0.5, 0.5], [0, 1], [-0.5, 0.5])
  return b.build()
}

export function createCharacterShadowMesh(capacity, geometry = createHumanoidShadowGeometry()) {
  const mesh = new THREE.InstancedMesh(geometry, createPlanarShadowMaterial(), capacity)
  mesh.name = 'planar-character-shadow'
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.instanceMatrix.array.fill(0)
  mesh.frustumCulled = false
  mesh.raycast = () => null
  mesh.count = 0
  mesh.visible = false
  mesh.renderOrder = CHARACTER_SHADOW_RENDER_ORDER
  return mesh
}

// 발 높이 footY에 선 사람 하나. width·height = 월드 크기. 할당 없음.
export function writeCharacterShadow(mesh, index, x, z, yaw, width, height, footY = 0) {
  const e = mesh.instanceMatrix.array; const o = index * 16
  const c = Math.cos(yaw) * width; const s = Math.sin(yaw) * width
  e[o] = c; e[o + 1] = 0; e[o + 2] = -s; e[o + 3] = 0
  e[o + 4] = SHADOW_KX * height; e[o + 5] = 0; e[o + 6] = SHADOW_KZ * height; e[o + 7] = 0
  e[o + 8] = s; e[o + 9] = 0; e[o + 10] = c; e[o + 11] = 0
  e[o + 12] = x + SHADOW_KX * footY; e[o + 13] = SHADOW_FLOOR_Y; e[o + 14] = z + SHADOW_KZ * footY; e[o + 15] = 1
}

// ── 풀 밖의 움직이는 것(로사리·보스·마틸다·산타·탈것) ──
// ref의 월드 행렬을 매 프레임 그대로 눌러 그린다. 안 보이거나 떨어져 나가면 그림자도 없다.
// fit = 그 물체 로컬 단위의 { width, height, depth, footY, z }, shape = 'humanoid' | 'box'.
export const planarShadowCasters = new Set()
export function registerPlanarShadowCaster(ref, { width, height, depth = width, footY = 0, x = 0, z = 0, shape = 'humanoid' }) {
  const caster = { ref, shape, fit: new THREE.Matrix4().makeScale(width, height, depth).setPosition(x, footY, z) }
  planarShadowCasters.add(caster)
  return () => { planarShadowCasters.delete(caster) }
}

export function isShownInScene(object) {
  let node = object
  while (node) { if (!node.visible) return false; if (node.isScene) return true; node = node.parent }
  return false
}

// 화면에 나온 캐스터만 앞에서부터 채운다. meshes = { humanoid, box }.
export function writeCasterShadows(casters, meshes) {
  let humanoid = 0; let box = 0
  for (const caster of casters) {
    const object = caster.ref.current
    const mesh = meshes[caster.shape]
    const slot = caster.shape === 'box' ? box : humanoid
    if (!object || slot >= mesh.instanceMatrix.count || !isShownInScene(object)) continue
    object.updateWorldMatrix(true, false)
    matrix.multiplyMatrices(PLANAR_SHADOW_MATRIX, object.matrixWorld).multiply(caster.fit)
    matrix.toArray(mesh.instanceMatrix.array, slot * 16)
    if (caster.shape === 'box') box += 1
    else humanoid += 1
  }
  finishShadowFrame(meshes.humanoid, humanoid); finishShadowFrame(meshes.box, box)
}
const matrix = new THREE.Matrix4()

function finishShadowFrame(mesh, count) {
  mesh.count = count
  mesh.visible = count > 0
  if (count > 0) mesh.instanceMatrix.needsUpdate = true
}
