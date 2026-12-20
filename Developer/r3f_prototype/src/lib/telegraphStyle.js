// 공격 예고(바닥 경고) 공용 스타일 — 2026-11-22 Terry "모든 공격궤도 표시자는 채도를 낮추고 끝에 블러를 넣어 세련되게 표시할 것".
//
// 1) 색: lib/telegraphPalette.js(three 없는 순수 모듈) 한 곳에서 나오고 여기서 그대로 다시 내보낸다. 원래(네온) 색을
//    TELEGRAPH_SOURCE_COLORS에 두고 같은 규칙 muteTelegraphColor로 한 번에 누른다. 사이트는 TELEGRAPH_PALETTE 역할 이름만 쓴다.
// 2) 가장자리 번짐(feather): 채움(=실제 피격 범위) 바깥쪽에 폭 TELEGRAPH_FEATHER.widthUnits의 띠를 덧대고 정점 알파를
//    안쪽 1 → 가운데 midAlpha → 바깥 0으로 준다. 채움 자체는 한 치도 줄이지 않는다 — 불투명도 그대로인 영역 = 피격 범위.
//    후처리·텍스처 없이 정점 알파(vertexColors + rgba color attribute)만 쓰며, 지오메트리는 경고가 생길 때 한 번 만든다
//    (프레임마다 할당 없음).
import * as THREE from 'three'
import { TELEGRAPH_PALETTE, telegraphOpacity } from './telegraphPalette.js'
import { registerPrewarm } from './runtimePrewarm.js'

export * from './telegraphPalette.js'

// ── 가장자리 번짐 ─────────────────────────────────────────────────────────────
// widthUnits 0.15u(2026-12-18 이전 0.32): 부드럽되 어디까지 맞는지 읽히는 폭. 피격 범위 바깥에만 그린다.
// midAlpha: 띠 가운데(폭 절반)의 알파 — 0.4면 선형보다 바깥이 빨리 사라져 가우시안 블러 꼬리처럼 보인다.
export const TELEGRAPH_FEATHER = Object.freeze({ widthUnits: 0.15, midAlpha: 0.4, arcStepRad: Math.PI / 10, name: 'telegraph-feather' })

const KEY_SCALE = 1e4
const pointKey = (p) => `${Math.round(p[0] * KEY_SCALE)},${Math.round(p[1] * KEY_SCALE)}`
/** 여러 다각형이 맞닿은 안쪽 변(같은 두 점을 공유하는 변)은 경계가 아니다 — 거기에 번짐을 그리면 채움 안에 줄무늬가 생긴다. */
export function telegraphBoundaryEdges(loops) {
  const count = new Map()
  const keys = loops.map((loop) => loop.map((a, i) => {
    const b = loop[(i + 1) % loop.length]
    const ka = pointKey(a); const kb = pointKey(b)
    const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`
    count.set(key, (count.get(key) ?? 0) + 1)
    return key
  }))
  return keys.map((list) => list.map((key) => count.get(key) === 1))
}

/**
 * 닫힌 다각형들(점 [u, v] 배열) 바깥쪽 번짐 띠 지오메트리. 위치와 rgba color(알파 = 번짐)만 가진 비인덱스 BufferGeometry.
 * plane 'xz': (u, y, v) — 바닥에 바로 놓는 메시. plane 'xy': (u, v, 0) — CircleGeometry처럼 X축 -90° 회전해 눕히는 메시.
 * boundary[loop][edge] === false인 변은 건너뛴다(맞닿은 안쪽 변). 각 변의 바깥쪽 = 다각형 넓이 부호로 정한다(감김 방향 무관).
 * holes[loop] === true인 윤곽은 구멍(도넛 안쪽 원)이라 번짐이 구멍 쪽으로 난다.
 */
export function buildTelegraphFeatherGeometry(loops, { width = TELEGRAPH_FEATHER.widthUnits, midAlpha = TELEGRAPH_FEATHER.midAlpha, plane = 'xz', y = 0, boundary = null, holes = null } = {}) {
  const pos = []; const col = []
  const put = (u, v, a) => {
    if (plane === 'xy') pos.push(u, v, 0)
    else pos.push(u, y, v)
    col.push(1, 1, 1, a)
  }
  const half = width / 2
  loops.forEach((loop, li) => {
    const n = loop.length
    if (n < 3) return
    let area = 0
    for (let i = 0; i < n; i += 1) { const a = loop[i]; const b = loop[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1] }
    if (Math.abs(area) < 1e-9) return
    // holes[li]: 구멍 윤곽(도넛 안쪽 원) — 바깥쪽 = 구멍 중심 쪽.
    const sign = (area > 0 ? 1 : -1) * (holes?.[li] ? -1 : 1)
    const nu = new Float64Array(n); const nv = new Float64Array(n); const edge = new Uint8Array(n)
    for (let i = 0; i < n; i += 1) {
      const a = loop[i]; const b = loop[(i + 1) % n]
      const du = b[0] - a[0]; const dv = b[1] - a[1]; const len = Math.hypot(du, dv)
      if (len < 1e-9 || (boundary && boundary[li]?.[i] === false)) continue
      edge[i] = 1
      nu[i] = (sign * dv) / len; nv[i] = (-sign * du) / len
      const [au, av] = a; const [bu, bv] = b
      // 안쪽(1) → 가운데(midAlpha) → 바깥(0) 두 띠.
      const am = [au + nu[i] * half, av + nv[i] * half]; const bm = [bu + nu[i] * half, bv + nv[i] * half]
      const ao = [au + nu[i] * width, av + nv[i] * width]; const bo = [bu + nu[i] * width, bv + nv[i] * width]
      put(au, av, 1); put(bu, bv, 1); put(bm[0], bm[1], midAlpha)
      put(au, av, 1); put(bm[0], bm[1], midAlpha); put(am[0], am[1], midAlpha)
      put(am[0], am[1], midAlpha); put(bm[0], bm[1], midAlpha); put(bo[0], bo[1], 0)
      put(am[0], am[1], midAlpha); put(bo[0], bo[1], 0); put(ao[0], ao[1], 0)
    }
    // 볼록한 모서리는 두 변의 띠 사이가 비므로 부채꼴로 메운다(오목한 모서리는 띠끼리 겹쳐 이미 덮인다).
    for (let i = 0; i < n; i += 1) {
      const p = (i - 1 + n) % n
      if (!edge[p] || !edge[i]) continue
      const cross = nu[p] * nv[i] - nv[p] * nu[i]; const dot = nu[p] * nu[i] + nv[p] * nv[i]
      if (cross * sign <= 1e-9) continue
      const theta = Math.atan2(cross, dot)
      const steps = Math.max(1, Math.ceil(Math.abs(theta) / TELEGRAPH_FEATHER.arcStepRad))
      const [cu, cv] = loop[i]
      for (let k = 0; k < steps; k += 1) {
        const t0 = (theta * k) / steps; const t1 = (theta * (k + 1)) / steps
        const c0 = Math.cos(t0); const s0 = Math.sin(t0); const c1 = Math.cos(t1); const s1 = Math.sin(t1)
        const u0 = nu[p] * c0 - nv[p] * s0; const v0 = nu[p] * s0 + nv[p] * c0
        const u1 = nu[p] * c1 - nv[p] * s1; const v1 = nu[p] * s1 + nv[p] * c1
        put(cu, cv, 1); put(cu + u0 * half, cv + v0 * half, midAlpha); put(cu + u1 * half, cv + v1 * half, midAlpha)
        put(cu + u0 * half, cv + v0 * half, midAlpha); put(cu + u1 * half, cv + v1 * half, midAlpha); put(cu + u1 * width, cv + v1 * width, 0)
        put(cu + u0 * half, cv + v0 * half, midAlpha); put(cu + u1 * width, cv + v1 * width, 0); put(cu + u0 * width, cv + v0 * width, 0)
      }
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  g.name = TELEGRAPH_FEATHER.name
  return g
}

// ── 자라는 채움(2026-12-18) ───────────────────────────────────────────────────
// 전체 피격 범위는 처음부터 옅게 다 보이고, 그 안에서 진한 채움이 중심 → 실제 경계로 자란다. 경계에 닿는 순간 = 타격
// (BossSpecialVisuals·출석부·국물 원과 같은 문법). 메시를 더하지 않고 같은 채움 재질의 픽셀 셰이더에서만 나눈다(드로콜 +0).
// 테두리는 그리지 않는다(2026-11-14 Terry). 정점 속성 telegraphGrow = (du, dv, inner)/(reach - inner) → 길이 - z가 0(시작)..1(경계).
// 두 단계 빨강: 아직 안 찬 곳은 옅고, 찬 곳은 짙다(타격 순간엔 전체가 밝아진다. 경계는 또렷한 한 번의 단차 — 크림색 빛띠는 분홍 얼룩으로 떠서 뺐다).
// 실제 경계에 가까울수록 서서히 짙어진다(edgeGain) → 선을 긋지 않고도 어디까지 맞는지 읽힌다. 테두리 선은 없다(Terry).
// 길(레인) 예고는 setTelegraphLane으로 방향을 주면 공격이 가는 쪽을 가리키는 꺾쇠가 채움과 함께 나아간다(안 찬 곳은 짙은 빨강, 찬 곳은 달군 주황).
export const TELEGRAPH_GROW = Object.freeze({ pendingAlpha: 0.8, filledAlpha: 1.6, edgeGain: 1.35, maxAlpha: 0.86, full: 4 })
const GROW_VERTEX = 'attribute vec3 telegraphGrow;\nvarying vec3 vTelegraphGrow;\n'
const GROW_FRAGMENT = `
  float tgAt = length(vTelegraphGrow.xy) - vTelegraphGrow.z;
  float tgFilled = 1.0 - smoothstep(uTelegraphGrow - 0.008, uTelegraphGrow + 0.008, tgAt);
  float tgEdge = clamp((tgAt - 0.5) * 2.0, 0.0, 1.0);
  diffuseColor.a = min(${TELEGRAPH_GROW.maxAlpha}, diffuseColor.a * mix(${TELEGRAPH_GROW.pendingAlpha}, ${TELEGRAPH_GROW.filledAlpha}, tgFilled) * mix(1.0, ${TELEGRAPH_GROW.edgeGain}, tgEdge * tgEdge));
  diffuseColor.rgb *= 1.0 - 0.26 * tgFilled * step(uTelegraphGrow, 1.5);
  if (uTelegraphLane.z > 0.0) {
    vec2 tgP = vTelegraphGrow.xy * uTelegraphLane.z;
    float tgC = fract(dot(tgP, uTelegraphLane.xy) + abs(tgP.x * uTelegraphLane.y - tgP.y * uTelegraphLane.x) * 0.9 - uTelegraphGrow * 2.0);
    float tgBand = smoothstep(0.0, 0.07, tgC) * (1.0 - smoothstep(0.36, 0.43, tgC));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.3, 0.07), tgBand * 0.8 * tgFilled);
    diffuseColor.a = min(0.86, diffuseColor.a * (1.0 + 0.5 * tgBand * (1.0 - tgFilled)));
  }
`
const growCacheKey = () => 'telegraph-grow'
/** 채움+번짐 공용 재질. 진행도는 setTelegraphGrow로만 바꾼다(유니폼 하나, 할당 없음). */
export function createGrowingTelegraphMaterial(color, opacity, uniform = { value: 0 }) {
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, vertexColors: true })
  const lane = { value: new THREE.Vector3(0, 0, 0) }
  material.userData.telegraphGrow = uniform
  material.userData.telegraphLane = lane
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTelegraphGrow = uniform
    shader.uniforms.uTelegraphLane = lane
    shader.vertexShader = GROW_VERTEX + shader.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n  vTelegraphGrow = telegraphGrow;')
    shader.fragmentShader = `uniform float uTelegraphGrow;\nuniform vec3 uTelegraphLane;\nvarying vec3 vTelegraphGrow;\n${shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>${GROW_FRAGMENT}`)}`
  }
  material.customProgramCacheKey = growCacheKey
  return material
}
/** progress 0..1 = 채움이 자라는 중, struck = 타격(전체가 진하다). */
export function setTelegraphGrow(material, progress, struck = false) {
  material.userData.telegraphGrow.value = struck ? TELEGRAPH_GROW.full : progress
}
/** 길 예고: 공격이 가는 방향(지오메트리 평면의 du, dv 단위 벡터)과 채움 길이(reach)를 주면 꺾쇠를 그린다. 안 부르면 꺾쇠 없음. */
export function setTelegraphLane(material, du, dv, reach) {
  material.userData.telegraphLane.value.set(du, dv, reach)
}
/** 중심 하나([u, v], 도넛이면 inner)에서 가장 먼 채움 꼭짓점까지의 거리 = 채움이 타격 순간 닿는 곳. */
export function telegraphReach(geometry, cu, cv, plane = 'xz') {
  const p = geometry.attributes.position
  let reach = 0
  for (let i = 0; i < p.count; i += 1) reach = Math.max(reach, Math.hypot(p.getX(i) - cu, (plane === 'xy' ? p.getY(i) : p.getZ(i)) - cv))
  return reach
}
/** centres: [u, v, reach, inner=0][]. 꼭짓점마다 pick(i)번(없으면 가장 가까운) 중심을 쓴다. */
export function addTelegraphGrow(geometry, centres, { plane = 'xz', pick = null } = {}) {
  const p = geometry.attributes.position
  const out = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i += 1) {
    const u = p.getX(i); const v = plane === 'xy' ? p.getY(i) : p.getZ(i)
    let c = pick ? centres[pick(i)] : centres[0]
    if (!pick) for (const o of centres) if (Math.hypot(u - o[0], v - o[1]) < Math.hypot(u - c[0], v - c[1])) c = o
    const inner = c[3] ?? 0; const span = Math.max(1e-4, c[2] - inner)
    out[i * 3] = (u - c[0]) / span; out[i * 3 + 1] = (v - c[1]) / span; out[i * 3 + 2] = inner / span
  }
  geometry.setAttribute('telegraphGrow', new THREE.Float32BufferAttribute(out, 3))
  return geometry
}

/** 같은 재질(vertexColors)을 채움과 번짐이 함께 쓸 때, 채움 지오메트리에 알파 1 color를 붙인다(없으면 검게 그려진다). */
export function addOpaqueVertexAlpha(geometry) {
  const count = geometry.attributes.position.count
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(count * 4).fill(1), 4))
  return geometry
}

/**
 * 원·부채꼴 윤곽 [u, v]. angle < 2π면 중심점을 포함한 부채꼴. start·angle·segments는 CircleGeometry(radius, segments,
 * thetaStart, thetaLength)와 같은 뜻(u=cos, v=sin, 호 전체를 segments등분) — 같은 인자면 채움의 바깥 꼭짓점과 정확히 겹친다.
 */
export function circleLoop(radius, { segments = 48, start = 0, angle = Math.PI * 2, cu = 0, cv = 0 } = {}) {
  const full = angle >= Math.PI * 2 - 1e-9
  const n = Math.max(3, segments)
  const out = full ? [] : [[cu, cv]]
  for (let i = 0; i < (full ? n : n + 1); i += 1) {
    const a = start + (angle * i) / n
    out.push([cu + Math.cos(a) * radius, cv + Math.sin(a) * radius])
  }
  return out
}
/** 축 정렬 직사각형 윤곽 [u, v](가로 halfU, 세로 halfV, 중심 cu, cv). */
export function rectLoop(halfU, halfV, cu = 0, cv = 0) {
  return [[cu - halfU, cv - halfV], [cu + halfU, cv - halfV], [cu + halfU, cv + halfV], [cu - halfU, cv + halfV]]
}

/** 채움 + 번짐을 지오메트리 하나에 담는다(InstancedMesh용 단위 도형). 채움 = 중심 부채 삼각형(알파 1). */
export function createSoftFillGeometry(loop, { width = TELEGRAPH_FEATHER.widthUnits, plane = 'xz', core = 'fan' } = {}) {
  const feather = buildTelegraphFeatherGeometry([loop], { width, plane })
  const pos = []
  const at = (p) => (plane === 'xy' ? pos.push(p[0], p[1], 0) : pos.push(p[0], 0, p[1]))
  if (core === 'fan') {
    let cu = 0; let cv = 0
    for (const p of loop) { cu += p[0]; cv += p[1] }
    cu /= loop.length; cv /= loop.length
    for (let i = 0; i < loop.length; i += 1) { at([cu, cv]); at(loop[i]); at(loop[(i + 1) % loop.length]) }
  }
  const fp = feather.attributes.position.array; const fc = feather.attributes.color.array
  const corePos = new Float32Array(pos)
  const merged = new Float32Array(corePos.length + fp.length); merged.set(corePos); merged.set(fp, corePos.length)
  const color = new Float32Array((merged.length / 3) * 4).fill(1); color.set(fc, (corePos.length / 3) * 4)
  feather.dispose()
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(merged, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4))
  g.userData.coreVertexCount = corePos.length / 3
  return g
}

/** 축마다 번짐 폭이 다른 직사각형(채움+번짐, 단위 도형). 비균등 스케일(폭 × 길이) InstancedMesh 조준선용. */
export function createSoftRectGeometry(halfU, halfV, featherU, featherV, { midAlpha = TELEGRAPH_FEATHER.midAlpha, plane = 'xz' } = {}) {
  const us = [-halfU - featherU, -halfU - featherU / 2, -halfU, halfU, halfU + featherU / 2, halfU + featherU]
  const vs = [-halfV - featherV, -halfV - featherV / 2, -halfV, halfV, halfV + featherV / 2, halfV + featherV]
  const ramp = [0, midAlpha, 1, 1, midAlpha, 0]
  const pos = []; const col = []
  const put = (i, j) => {
    if (plane === 'xy') pos.push(us[i], vs[j], 0)
    else pos.push(us[i], 0, vs[j])
    col.push(1, 1, 1, Math.min(ramp[i], ramp[j]))
  }
  for (let i = 0; i < 5; i += 1) {
    for (let j = 0; j < 5; j += 1) { put(i, j); put(i + 1, j); put(i + 1, j + 1); put(i, j); put(i + 1, j + 1); put(i, j + 1) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  return g
}

/** 번짐 전용 재질(채움 재질의 색·불투명도를 syncTelegraphFeather가 매 렌더 직전에 복사해 온다). */
export function createTelegraphFeatherMaterial() {
  return new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 1, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
}
/** Object3D.onBeforeRender — 부모(채움) 메시 재질의 색·불투명도를 번짐 재질로 복사한다. 할당 없음. */
export function syncTelegraphFeather(_renderer, _scene, _camera, _geometry, material) {
  const source = this.parent?.material
  if (!source || Array.isArray(source)) return
  material.color.copy(source.color)
  material.opacity = source.opacity
}

// ── 보스 바닥 예고 한 장(2026-12-18) ──────────────────────────────────────────
// 예전엔 옅은 영역 + 자라는 채움 + 번쩍임 + 번짐 둘 = 반투명 원 최대 5장이 겹쳤다. 이제 채움과 번짐을 한 지오메트리에 담아 자라는 재질 하나로 그린다
// → 예고 하나 = 드로콜 1, 겹침 1장. 판정 모양(loop)은 그대로다.
const BOSS_MARK = Object.freeze({ windup: telegraphOpacity(0.44), gain: telegraphOpacity(0.16), strike: telegraphOpacity(0.66) })
const BOSS_COLOR = new THREE.Color(TELEGRAPH_PALETTE.boss)
const BOSS_STRIKE_COLOR = new THREE.Color(TELEGRAPH_PALETTE.bossStrike)
/** loop = 판정 윤곽 [u, v][]. centre [u, v, reach] = 채움이 자라기 시작하는 점. lane [du, dv] = 길 예고의 공격 방향. plane 'xz'면 바닥에 바로 놓는다. */
export function createBossMark(loop, centre, { lane = null, plane = 'xz' } = {}) {
  const geometry = addTelegraphGrow(createSoftFillGeometry(loop, { plane }), [centre], { plane })
  const material = createGrowingTelegraphMaterial(TELEGRAPH_PALETTE.boss, BOSS_MARK.windup)
  if (lane) setTelegraphLane(material, lane[0], lane[1], centre[2])
  return { geometry, material, dispose() { geometry.dispose(); material.dispose() } }
}
/** 매 프레임: progress 0..1 채움, struck = 타격 순간 번쩍. fade = 불투명도 배수. 할당 없음. */
export function setBossMark(material, progress, struck = false, fade = 1) {
  const p = progress < 0 ? 0 : progress > 1 ? 1 : progress
  setTelegraphGrow(material, p, struck)
  material.color.copy(struck ? BOSS_STRIKE_COLOR : BOSS_COLOR)
  material.opacity = (struck ? BOSS_MARK.strike : BOSS_MARK.windup + BOSS_MARK.gain * p) * fade
}

// ── 진입 예열(lib/runtimePrewarm.js, 2026-12-20 일반성 규칙) ─────────────────────────────
// 자라는 바닥 경고(확장 보스·확장 적·2차 좀비 공용, 프로그램 1개)는 모든 스테이지에서, 번짐(vertexColors·양면)은 보스가 있는
// 스테이지에서 진입 때 만든다 — 둘 다 공격이 마운트될 때 처음 그려졌다(S1·S2 첫 휘두르기 실측).
function createTelegraphStub(name, geometry, material) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = name
  mesh.frustumCulled = false
  return { object: mesh, dispose() { geometry.dispose(); material.dispose() } }
}
registerPrewarm({
  key: 'telegraph-grow',
  when: { always: true },
  create: () => createTelegraphStub('telegraph-grow-prewarm', addTelegraphGrow(buildTelegraphFeatherGeometry([circleLoop(0.1, { segments: 8 })]), [[0, 0, 0.1]]), createGrowingTelegraphMaterial(0xffffff, 0.5)),
  source: 'lib/telegraphStyle.js',
})
registerPrewarm({
  key: 'telegraph-feather',
  when: { bosses: 'any' },
  create: () => createTelegraphStub('telegraph-feather-prewarm', buildTelegraphFeatherGeometry([circleLoop(0.1, { segments: 8 })], { plane: 'xy' }), createTelegraphFeatherMaterial()),
  source: 'lib/telegraphStyle.js',
})
