// Stage 5~7 보스 특수기(2026-12-05) 바닥 예고·잔상 그림 — 읽기 전용 뷰. 규칙·판정 정본은 lib/bossSpecials.js + expansionAttackRuntime.
// 정적 기하(도장·십자·시험지 X 칸)는 스냅샷의 safetyPolygons(sourceIndex = 하위 타격 번호)를 그대로 삼각형으로 깐다 → 바닥 = 실제 피격 범위.
// 퍼지는 고리는 판정 함수와 같은 수식(반지름·폭·틈)을 셰이더 하나로 그린다(매 프레임 할당 없음).
// 색 규칙(공통): 진홍 = 보스 피해(TELEGRAPH_PALETTE.boss/bossStrike), 노랑 = 방향 안내(caution — 고리 틈 화살표). 테두리 굵은 선 없음(2026-11-14 Terry).
// 잉크 자국·글자(결재·X·O·♪)는 캔버스 텍스처를 모듈 수명 동안 한 장씩만 만든다(캔버스가 없으면 글자 없이 그린다).
import * as THREE from 'three'
import { registerPrewarm } from '../../lib/runtimePrewarm.js'
import { TELEGRAPH_FEATHER, TELEGRAPH_PALETTE, addOpaqueVertexAlpha, addTelegraphGrow, buildTelegraphFeatherGeometry, createGrowingTelegraphMaterial, setTelegraphGrow, setTelegraphLane, telegraphBoundaryEdges, telegraphOpacity } from '../../lib/telegraphStyle.js'
import { abacusBeadAlong, waveRingEmitMs, waveRingGapCenter, waveRingTravelMs } from '../../lib/bossSpecials.js'
import { b11GridOrder, b11GridStrikeMs, b11OPopScale, b11PenPlan, b11SafeCellPopMs, b11XCellDoneMs, createB11GridOrder } from './bossProps/b11PenSchedule.js'

export const BOSS_SPECIAL_VISUAL = Object.freeze({
  windupOpacity: telegraphOpacity(0.44),
  windupGain: telegraphOpacity(0.2),
  strikeOpacity: telegraphOpacity(0.7),
  fadeOutMs: 420,
  inkOpacity: 0.9,
  ringOpacity: 0.9,
  arrowRadiusUnits: 2.2,
  paperColor: '#f4f1e8',
})
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth01 = (v) => { const t = clamp01(v); return t * t * (3 - 2 * t) }

// ── 글자 텍스처(모듈 공유) ─────────────────────────────────────────────────────────────────────
const glyphCache = new Map()
function glyphTexture(key, draw) {
  if (glyphCache.has(key)) return glyphCache.get(key)
  let texture = null
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const ctx = canvas.getContext?.('2d')
    if (ctx && typeof ctx.fillText === 'function') {
      ctx.clearRect(0, 0, 128, 128)
      draw(ctx)
      texture = new THREE.CanvasTexture(canvas)
      texture.colorSpace = THREE.SRGBColorSpace
    }
  }
  glyphCache.set(key, texture)
  return texture
}
const INK = '#c81e32'
export function getApprovalInkTexture() {
  return glyphTexture('approval', (g) => {
    g.strokeStyle = INK; g.fillStyle = INK
    g.lineWidth = 9; g.beginPath(); g.arc(64, 64, 56, 0, Math.PI * 2); g.stroke()
    g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('결재', 64, 68)
  })
}
function getXTexture() {
  return glyphTexture('x', (g) => {
    g.strokeStyle = INK; g.lineWidth = 16; g.lineCap = 'round'
    g.beginPath(); g.moveTo(28, 28); g.lineTo(100, 100); g.moveTo(100, 28); g.lineTo(28, 100); g.stroke()
  })
}
function getOTexture() {
  return glyphTexture('o', (g) => {
    g.strokeStyle = '#1d2b4f'; g.lineWidth = 12
    g.beginPath(); g.arc(64, 64, 38, 0, Math.PI * 2); g.stroke()
  })
}

function decalMaterial(map, opacity, color = 0xffffff) {
  return new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })
}
// 월드 다각형 조각들 → 그룹 원점 기준 채움 메시(+ 바깥 번짐). 판정 조각 그대로.
// centre = 채움이 자라기 시작하는 점(그룹 기준). 'each'면 조각마다 제 가운데에서 자란다(시험지 칸).
function polygonsMesh(polys, ox, oz, material, centre = [0, 0]) {
  const fill = []
  const owner = []
  const each = centre === 'each'
  const centres = []
  polys.forEach((p, k) => {
    const slot = each ? k : 0
    if (!centres[slot]) centres[slot] = each ? [p.reduce((n, v) => n + v[0], 0) / p.length - ox, p.reduce((n, v) => n + v[1], 0) / p.length - oz, 0] : [centre[0], centre[1], 0]
    const c = centres[slot]
    for (const v of p) c[2] = Math.max(c[2], Math.hypot(v[0] - ox - c[0], v[1] - oz - c[1]))
    for (let i = 1; i + 1 < p.length; i += 1) for (const v of [p[0], p[i], p[i + 1]]) { fill.push(v[0] - ox, 0, v[1] - oz); owner.push(slot) }
  })
  const group = new THREE.Group()
  if (!fill.length) return group
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(fill, 3))
  addOpaqueVertexAlpha(geometry)
  addTelegraphGrow(geometry, centres, { pick: (i) => owner[i] })
  const mesh = new THREE.Mesh(geometry, material); mesh.renderOrder = 3; group.add(mesh)
  const loops = polys.filter((p) => p.length >= 3).map((p) => p.map((v) => [v[0] - ox, v[1] - oz]))
  if (loops.length) {
    const feather = new THREE.Mesh(addTelegraphGrow(buildTelegraphFeatherGeometry(loops, { boundary: telegraphBoundaryEdges(loops) }), centres), material)
    feather.name = TELEGRAPH_FEATHER.name; feather.renderOrder = 3; group.add(feather)
  }
  return group
}
function flatDecal(material, size, x, z, y = 0.01) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material)
  mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, y, z); mesh.renderOrder = 6
  return mesh
}
const piecesFor = (d, index) => (d.safetyPolygons ?? []).filter((p) => (p.sourceIndex ?? 0) === index)

// ── 결재 라인 ────────────────────────────────────────────────────────────────────────────────────
function buildStampLine(root, d, [ox, oz]) {
  const parts = d.hits.map((h, k) => {
    const fill = createGrowingTelegraphMaterial(TELEGRAPH_PALETTE.boss, BOSS_SPECIAL_VISUAL.windupOpacity)
    const [sx, sz] = d.diskOffsetsUnits[k]
    const area = polygonsMesh(piecesFor(d, k), ox, oz, fill, [d.originXZ[0] + sx - ox, d.originXZ[1] + sz - oz])
    area.name = `b10-stamp-${k}`
    root.add(area)
    const tex = getApprovalInkTexture()
    const ink = tex ? decalMaterial(tex, 0) : null
    const inkMesh = ink ? flatDecal(ink, d.rangeUnits * 1.7, d.originXZ[0] + sx - ox, d.originXZ[1] + sz - oz) : null
    if (inkMesh) { inkMesh.name = `b10-approval-ink-${k}`; root.add(inkMesh) }
    return { area, fill, ink }
  })
  root.userData.parts = parts
}
function updateStampLine(root, d) {
  const t = d.elapsedMs
  const V = BOSS_SPECIAL_VISUAL
  d.hits.forEach((h, k) => {
    const part = root.userData.parts[k]
    const before = t < h.strikeAtMs
    part.area.visible = before || t < h.strikeAtMs + h.activeMs
    if (before) {
      const progress = clamp01(t / h.strikeAtMs)
      setTelegraphGrow(part.fill, progress)
      part.fill.opacity = V.windupOpacity + V.windupGain * progress
      part.fill.color.set(TELEGRAPH_PALETTE.boss)
    } else {
      setTelegraphGrow(part.fill, 1, true)
      part.fill.opacity = V.strikeOpacity
      part.fill.color.set(TELEGRAPH_PALETTE.bossStrike)
    }
    if (part.ink) part.ink.opacity = before ? 0 : V.inkOpacity * (1 - smooth01((t - h.strikeAtMs - (d.inkMarkMs ?? 2000) + 400) / 400))
  })
}

// ── 교가 제창 3절 ────────────────────────────────────────────────────────────────────────────────
function buildCrossSequence(root, d, [ox, oz]) {
  root.userData.parts = d.hits.map((h, k) => {
    const fill = createGrowingTelegraphMaterial(TELEGRAPH_PALETTE.boss, 0)
    const area = polygonsMesh(piecesFor(d, k), ox, oz, fill)
    area.name = `b05-chant-verse-${k}`
    root.add(area)
    return { area, fill }
  })
}
function updateCrossSequence(root, d) {
  const t = d.elapsedMs
  const V = BOSS_SPECIAL_VISUAL
  d.hits.forEach((h, k) => {
    const part = root.userData.parts[k]
    const end = h.strikeAtMs + h.activeMs
    const shown = t >= h.telegraphAtMs && t < end + V.fadeOutMs
    part.area.visible = shown
    if (!shown) return
    if (t < h.strikeAtMs) {
      const p = clamp01((t - h.telegraphAtMs) / (h.strikeAtMs - h.telegraphAtMs))
      setTelegraphGrow(part.fill, p)
      part.fill.color.set(TELEGRAPH_PALETTE.boss)
      part.fill.opacity = (V.windupOpacity + V.windupGain * p) * smooth01((t - h.telegraphAtMs) / 280)
      const s = 0.2 + 0.8 * smooth01((t - h.telegraphAtMs) / 280)
      part.area.scale.set(s, 1, s)
    } else {
      setTelegraphGrow(part.fill, 1, true)
      part.fill.color.set(TELEGRAPH_PALETTE.bossStrike)
      part.area.scale.set(1, 1, 1)
      part.fill.opacity = t < end ? V.strikeOpacity : V.strikeOpacity * (1 - smooth01((t - end) / V.fadeOutMs))
    }
  })
}

// ── 레벨테스트 시험지 ────────────────────────────────────────────────────────────────────────────
function buildTestGrid(root, d) {
  const cell = d.gridCellUnits
  const paperMat = new THREE.MeshBasicMaterial({ color: BOSS_SPECIAL_VISUAL.paperColor, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(cell * 3, cell * 3), paperMat)
  paper.rotation.x = -Math.PI / 2; paper.position.y = 0.002; paper.renderOrder = 2; paper.name = 'b11-test-paper'
  root.add(paper)
  // 칸 구분선(얇은 남색 줄 4개) — 시험지 칸이 읽히게. 굵은 테두리 아님.
  const lineMat = new THREE.MeshBasicMaterial({ color: '#2b3a63', transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
  for (const o of [-cell / 2, cell / 2]) {
    const a = new THREE.Mesh(new THREE.PlaneGeometry(0.04, cell * 3), lineMat); a.rotation.x = -Math.PI / 2; a.position.set(o, 0.004, 0); root.add(a)
    const b = new THREE.Mesh(new THREE.PlaneGeometry(cell * 3, 0.04), lineMat); b.rotation.x = -Math.PI / 2; b.position.set(0, 0.004, o); root.add(b)
  }
  const fill = createGrowingTelegraphMaterial(TELEGRAPH_PALETTE.boss, 0)
  const area = polygonsMesh(d.safetyPolygons ?? [], d.originXZ[0], d.originXZ[1], fill, 'each')
  area.name = 'b11-test-x-cells'
  root.add(area)
  // X·O 글자(2026-12-13 QA): 칸마다 재질 하나 — 불투명도를 B11 빨간 펜 일정(bossProps/b11PenSchedule.js, 소품과 같은 함수)이 정한다.
  // X는 펜이 그 칸의 두 획을 다 그은 순간 켜지고(그 전엔 소품 잉크 획이 긋는 중), O는 같은 일정에서 톡 튀어나온다. 모든 X는 타격 150ms 전에 다 보인다.
  const xTex = getXTexture()
  const oTex = getOTexture()
  const order = b11GridOrder(d, createB11GridOrder())
  const glyphs = []
  for (let i = 0; i < 9; i += 1) {
    const x = ((i % 3) - 1) * cell
    const z = (Math.floor(i / 3) - 1) * cell
    const isX = d.gridXCells.includes(i)
    const tex = isX ? xTex : oTex
    if (!tex) continue
    const mat = decalMaterial(tex, 0)
    const mesh = flatDecal(mat, cell * 0.78, x, z)
    mesh.name = isX ? `b11-test-x-glyph-${i}` : `b11-test-o-glyph-${i}`
    root.add(mesh)
    glyphs.push({ cell: i, isX, mat, mesh, slot: isX ? order.penSlot[i] : order.safeSlot[i] })
  }
  root.userData.parts = { paperMat, lineMat, fill, area, glyphs, penCount: order.penCount, safeCount: order.safeCount, plan: { startMs: 0, endMs: 0 } }
}
function updateTestGrid(root, d) {
  const t = d.elapsedMs
  const V = BOSS_SPECIAL_VISUAL
  const h = d.hits[0]
  const part = root.userData.parts
  const end = h.strikeAtMs + h.activeMs
  const appear = smooth01(t / 220)
  const fade = t < end ? 1 : 1 - smooth01((t - end) / V.fadeOutMs)
  part.paperMat.opacity = 0.78 * appear * fade
  part.lineMat.opacity = 0.7 * appear * fade
  const plan = b11PenPlan(b11GridStrikeMs(d), part.plan)
  for (let g = 0; g < part.glyphs.length; g += 1) {
    const glyph = part.glyphs[g]
    if (glyph.isX) {
      glyph.mat.opacity = t >= b11XCellDoneMs(plan, glyph.slot, part.penCount) ? 0.95 * fade : 0
    } else {
      const s = b11OPopScale(t, b11SafeCellPopMs(plan, glyph.slot, part.safeCount))
      glyph.mat.opacity = s > 0 || t >= plan.endMs ? 0.9 * fade : 0
      const k = s > 0 ? s : 1
      glyph.mesh.scale.set(k, k, 1)
    }
  }
  if (t < h.strikeAtMs) {
    const p = clamp01(t / h.strikeAtMs)
    setTelegraphGrow(part.fill, p)
    part.fill.color.set(TELEGRAPH_PALETTE.boss)
    part.fill.opacity = (V.windupOpacity + V.windupGain * p) * appear
    part.area.scale.set(1, 1, 1)
  } else {
    setTelegraphGrow(part.fill, 1, true)
    part.fill.color.set(TELEGRAPH_PALETTE.bossStrike)
    part.fill.opacity = V.strikeOpacity * fade
  }
}

// ── 끝나지 않는 훈화(퍼지는 음파 고리) ─────────────────────────────────────────────────────────
const RING_VERTEX = `varying vec2 vXZ; void main(){ vXZ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
// vXZ = 평면 로컬(x, y). 평면은 x축 −90° 회전 → 로컬 y = 월드 −z. 판정 각도 atan2(x, z)와 맞추려고 z = −y.
const RING_FRAGMENT = `
uniform vec3 uOuter; uniform vec3 uGap; uniform float uWidth; uniform float uHalfGap; uniform float uOpacity; uniform vec3 uColor;
varying vec2 vXZ;
float band(float d, float outer, float gc){
  if(outer <= 0.0) return 0.0;
  float inner = max(0.0, outer - uWidth);
  if(d < inner || d > outer) return 0.0;
  float a = atan(vXZ.x, -vXZ.y);
  float diff = abs(mod(a - gc + 3.14159265, 6.2831853) - 3.14159265);
  if(diff < uHalfGap) return 0.0;
  float edge = min(d - inner, outer - d) / (uWidth * 0.5);
  return 0.62 + 0.38 * smoothstep(0.0, 0.7, edge);
}
void main(){
  float d = length(vXZ);
  float b = max(max(band(d, uOuter.x, uGap.x), band(d, uOuter.y, uGap.y)), band(d, uOuter.z, uGap.z));
  if(b <= 0.0) discard;
  gl_FragColor = vec4(uColor, uOpacity * b);
  #include <colorspace_fragment>
}`
function buildWaveRings(root, d) {
  const size = d.ringMaxRadiusUnits * 2 + 0.4
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uOuter: { value: new THREE.Vector3(-1, -1, -1) },
      uGap: { value: new THREE.Vector3(waveRingGapCenter(d, 0), waveRingGapCenter(d, 1), waveRingGapCenter(d, 2)) },
      uWidth: { value: d.ringWidthUnits },
      uHalfGap: { value: d.ringGapRad / 2 },
      uOpacity: { value: BOSS_SPECIAL_VISUAL.ringOpacity },
      uColor: { value: new THREE.Color(TELEGRAPH_PALETTE.boss) },
    },
    vertexShader: RING_VERTEX, fragmentShader: RING_FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  })
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material)
  plane.rotation.x = -Math.PI / 2; plane.position.y = 0.004; plane.renderOrder = 4; plane.name = 'b05-speech-wave-rings'
  root.add(plane)
  // 틈 방향 노란 화살표(고리마다 1개, 바깥을 가리킨다).
  const arrowShape = new THREE.Shape()
  arrowShape.moveTo(-0.16, -0.5); arrowShape.lineTo(0.16, -0.5); arrowShape.lineTo(0.16, 0.05); arrowShape.lineTo(0.38, 0.05)
  arrowShape.lineTo(0, 0.55); arrowShape.lineTo(-0.38, 0.05); arrowShape.lineTo(-0.16, 0.05); arrowShape.closePath()
  const arrowGeo = new THREE.ShapeGeometry(arrowShape)
  const arrows = []
  for (let k = 0; k < d.ringCount; k += 1) {
    const mat = new THREE.MeshBasicMaterial({ color: TELEGRAPH_PALETTE.caution, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
    const pivot = new THREE.Group()
    pivot.rotation.y = waveRingGapCenter(d, k)
    const mesh = new THREE.Mesh(arrowGeo, mat)
    // 셰이프 +Y(화살 끝) → 월드 +Z(pivot 기준 바깥). 고리 순서대로 바깥으로 조금씩 밀어 겹치지 않게.
    mesh.rotation.x = Math.PI / 2
    mesh.position.set(0, 0.012 + k * 0.002, BOSS_SPECIAL_VISUAL.arrowRadiusUnits + k * 1.1)
    mesh.renderOrder = 5; mesh.name = `b05-gap-arrow-${k}`
    pivot.add(mesh); root.add(pivot)
    arrows.push({ mat, pivot })
  }
  // 고리 위 음표는 3D 인스턴스(bossProps/B05.js, 2026-12-13)가 그린다 — 예전 ♪ 스프라이트는 뺐다.
  root.userData.parts = { material, arrows, arrowGeo }
}
function updateWaveRings(root, d) {
  const t = d.elapsedMs
  const { material, arrows } = root.userData.parts
  const outer = material.uniforms.uOuter.value
  const travel = waveRingTravelMs(d)
  const radius = (k) => {
    const since = t - waveRingEmitMs(d, k)
    return since < 0 || since > travel ? -1 : d.ringStartRadiusUnits + (d.ringSpeedUnitsPerSec * since) / 1000
  }
  outer.set(radius(0), d.ringCount > 1 ? radius(1) : -1, d.ringCount > 2 ? radius(2) : -1)
  arrows.forEach((arrow, k) => {
    const emit = waveRingEmitMs(d, k)
    const fadeIn = smooth01(t / 240)
    const fadeOut = 1 - smooth01((t - emit) / 500)
    arrow.mat.opacity = 0.92 * fadeIn * fadeOut * (k === 0 || t > emit - 700 ? 1 : 0.55)
  })
  const end = waveRingEmitMs(d, d.ringCount - 1) + travel
  material.uniforms.uOpacity.value = BOSS_SPECIAL_VISUAL.ringOpacity * (t < end ? 1 : 1 - smooth01((t - end) / 300))
}

// ── B12 주판알 튕기기(Stage 8, 2026-12-06) ───────────────────────────────────────────────────────
// 바닥: 직선마다 빨간 띠(판정 조각 sourceIndex = 직선 번호 그대로). 예고 동안 진해지고, 그 직선의 마지막 알이 지나가면 사라진다.
// 알: 밤색 주판알(위아래 원뿔 두 개를 맞붙인 모양 + 가운데 구멍, 반지름 = 판정 반지름) — 날아가는 자리 = 판정 수식(bossSpecials.abacusBeadAlong) 그대로. 외곽선 없음.
// 2026-12-06 그림 손질(threemini, 실제 판 폰 세로 화면): 예전 '세워 굴리는 납작 원기둥'은 위 카메라에서 0.3u 갈색 네모 조각으로 보였고
//   빨간 띠·벽돌 바닥·보스 모자(같은 고동색)에 묻혔다. → 축을 세운 주판알(위 카메라에서 동그라미 + 구멍)로 바꾸고, 몸은 짙은 밤색 그대로
//   가장 넓은 둘레에만 가는 크림색 띠(빛 받는 모서리)를 둬 빨간 띠 위에서도 테두리가 읽히게 했다. 바닥에 그림자 원(인스턴스 1개 = 드로콜 +1)을 깔아
//   허리 높이(0.35u)에 떠 있는 알의 실제 바닥 자리를 보여 준다. 크기·높이·속도·자리는 그대로.
const BEAD_TIP = new THREE.Color('#3f1d0c')     // 구멍 둘레(가장 짙은 밤색)
const BEAD_BODY = new THREE.Color('#6e3618')    // 위 원뿔 몸(짙은 밤색 — 예전 알 색 계열)
const BEAD_BOTTOM = new THREE.Color('#2a1207')  // 아래 원뿔(그늘)
const BEAD_RIM = new THREE.Color('#f0c890')     // 가장 넓은 둘레의 가는 띠(빛 받는 모서리)
const BEAD_SHADOW_OPACITY = 0.42
const _beadMatrix = new THREE.Matrix4()
const _beadHidden = new THREE.Matrix4().makeScale(0, 0, 0)
function buildBeadGeometry(r) {
  // 주판알: 구멍 반지름 0.27r, 위아래 높이 ±0.5r. 둘레에서 위아래 원뿔이 만난다. 위 원뿔 25% 지점에 고리 하나를 더 둬
  // 밝은 색이 바깥 띠(약 18%)에만 머물게 한다(세그먼트 12 → 삼각형 72개).
  const h = r * 0.5
  const ring = new THREE.Vector2(r - 0.25 * (r - r * 0.27), 0.25 * h)
  const geometry = new THREE.LatheGeometry([new THREE.Vector2(r * 0.27, -h), new THREE.Vector2(r, 0), ring, new THREE.Vector2(r * 0.27, h)], 12)
  const pos = geometry.getAttribute('position')
  const colors = new Float32Array(pos.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i += 1) {
    const y = pos.getY(i)
    if (y > h * 0.5) c.copy(BEAD_TIP)
    else if (y > 1e-6) c.copy(BEAD_BODY)
    else if (y < -1e-6) c.copy(BEAD_BOTTOM)
    else c.copy(BEAD_RIM)
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}
function buildAbacusVolley(root, d, [ox, oz]) {
  const rays = d.rayAnglesRad.map((angle, k) => {
    const fill = createGrowingTelegraphMaterial(TELEGRAPH_PALETTE.boss, BOSS_SPECIAL_VISUAL.windupOpacity)
    setTelegraphLane(fill, Math.sin(angle), Math.cos(angle), d.rayLengthsUnits?.[k] ?? d.rangeUnits)
    const area = polygonsMesh(piecesFor(d, k), ox, oz, fill)
    area.name = `b12-abacus-ray-${k}`
    root.add(area)
    // 이 직선의 마지막 알이 끝나는 시각(격노 두 줄이면 두 번째 줄).
    let endMs = 0
    for (const h of d.hits) if (h.index === k) endMs = Math.max(endMs, h.strikeAtMs + h.activeMs)
    return { area, fill, endMs }
  })
  const beadGeo = buildBeadGeometry(d.beadRadiusUnits)
  const beadMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
  const beads = d.hits.map((h, i) => {
    const mesh = new THREE.Mesh(beadGeo, beadMat)
    mesh.visible = false
    mesh.renderOrder = 6
    mesh.name = `b12-abacus-bead-${i}`
    root.add(mesh)
    return mesh
  })
  // 알 그림자: 바닥(빨간 띠 바로 위)에 알 수만큼 인스턴스 하나. 날지 않는 알은 크기 0.
  const shadowGeo = new THREE.CircleGeometry(d.beadRadiusUnits * 1.05, 12)
  shadowGeo.rotateX(-Math.PI / 2)
  const shadowMat = new THREE.MeshBasicMaterial({ color: '#1a0c05', transparent: true, opacity: BEAD_SHADOW_OPACITY, depthWrite: false, toneMapped: false })
  const shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, Math.max(1, d.hits.length))
  shadows.name = 'b12-abacus-shadows'
  shadows.renderOrder = 5
  shadows.frustumCulled = false
  for (let i = 0; i < shadows.count; i += 1) shadows.setMatrixAt(i, _beadHidden)
  root.add(shadows)
  root.userData.parts = { rays, beads, shadows }
}
function updateAbacusVolley(root, d) {
  const t = d.elapsedMs
  const V = BOSS_SPECIAL_VISUAL
  const { rays, beads, shadows } = root.userData.parts
  const progress = clamp01(t / d.windupMs)
  rays.forEach((ray) => {
    const struck = t >= d.windupMs
    ray.area.visible = t < ray.endMs + V.fadeOutMs
    setTelegraphGrow(ray.fill, progress, struck)
    ray.fill.color.set(struck ? TELEGRAPH_PALETTE.bossStrike : TELEGRAPH_PALETTE.boss)
    ray.fill.opacity = !struck ? V.windupOpacity + V.windupGain * progress
      : t < ray.endMs ? V.strikeOpacity * 0.75 : V.strikeOpacity * 0.75 * (1 - smooth01((t - ray.endMs) / V.fadeOutMs))
  })
  d.hits.forEach((h, i) => {
    const mesh = beads[i]
    const along = abacusBeadAlong(d, h, t)
    // 노점 등에 막힌 직선(rayLengthsUnits)은 알이 그 면에 닿는 순간 사라진다.
    const end = d.rayLengthsUnits?.[h.index] ?? d.rangeUnits
    const live = t >= h.strikeAtMs && t < h.strikeAtMs + h.activeMs && along < end - 1e-3
    mesh.visible = live
    if (!live) { shadows?.setMatrixAt(i, _beadHidden); return }
    const angle = d.rayAnglesRad[h.index]
    // root 원점 = 보스 원점(originXZ). 알 높이 0.35u(허리춤에서 튕겨 나간다).
    const x = Math.sin(angle) * along
    const z = Math.cos(angle) * along
    mesh.position.set(x, 0.35, z)
    // 튕겨진 알이 날면서 팽이처럼 기울어 흔들린다(그림만).
    mesh.rotation.set(0.35 * Math.sin(along * 9), 0, 0.35 * Math.cos(along * 9))
    shadows?.setMatrixAt(i, _beadMatrix.makeTranslation(x, 0.012, z))
  })
  if (shadows) shadows.instanceMatrix.needsUpdate = true
}

// ── B12 셔터 내리기(Stage 8, 2026-12-06) — 예고만 ─────────────────────────────────────────────────
// 노랑/검정 줄(공통 규칙: 노랑/검정 = 길 막힘, 피해 없음). 조각 = 실제로 내려올 벽 조각 그대로. 내려친 뒤의 셔터 벽(3D)·콜라이더는
// components/MarketShutterWall.jsx가 그린다 — 여기서는 내려치는 순간까지만 보이고 짧게 사라진다.
// 2026-12-06 그림 손질(threemini, 폰 세로 실제 판): 열린 보도 틈(x ±4.96~±7.36)은 폰 세로 화면(로사리 둘레 ±3u) 밖이라 예고 줄이
//   화면 끝에서 끝까지 막힌 것처럼만 보였다. → 빗금 대신 '열린 쪽을 가리키는 꺾쇠(>>>)' 무늬로 바꿔 어느 쪽으로 돌아가야 하는지 읽히게 했다.
//   벽 조각은 모두 틈의 반대편에 있으므로(lib/marketShutter.js planMarketShutter) 꺾쇠 방향 = gapSide. 같은 무늬를 셔터 벽 바닥 턱도 쓴다.
export const SHUTTER_CHEVRON_TILE_UNITS = 0.8
// 꺾쇠 한 칸(128×128) — u(+x)쪽을 가리킨다. 반대쪽은 반복 수를 음수로 줘 뒤집는다(shutterChevronRepeatX).
export function getShutterChevronTexture() {
  return glyphTexture('shutter-chevron', (g) => {
    g.fillStyle = '#FFC61A'; g.fillRect(0, 0, 128, 128)
    g.strokeStyle = '#14120F'; g.lineWidth = 24; g.lineJoin = 'miter'; g.lineCap = 'butt'
    g.beginPath(); g.moveTo(30, -6); g.lineTo(94, 64); g.lineTo(30, 134); g.stroke()
  })
}
export function shutterChevronRepeatX(length, gapSide) {
  const n = Math.max(1, Math.round(length / SHUTTER_CHEVRON_TILE_UNITS))
  return gapSide < 0 ? -n : n
}
function buildShutterWall(root, d) {
  const tex = getShutterChevronTexture()
  const pieces = []
  const z = d.shutterZ - d.originXZ[1]
  const depth = d.shutterThicknessUnits
  const gapSide = d.shutterPlan?.gapSide ?? 1
  for (const [x0, x1] of d.shutterPiecesUnits) {
    const length = x1 - x0
    let map = null
    if (tex) { map = tex.clone(); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(shutterChevronRepeatX(length, gapSide), 1); map.needsUpdate = true }
    const mat = new THREE.MeshBasicMaterial({ map, color: map ? 0xffffff : TELEGRAPH_PALETTE.caution, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
    // 예고 띠는 벽 두께보다 넓게(0.8u) — 멀리서도 읽히게. 판정(피해 0)과 무관한 안내 그림이다.
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(length, Math.max(depth, 0.8)), mat)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set((x0 + x1) / 2 - d.originXZ[0], 0.006, z)
    mesh.renderOrder = 4
    mesh.name = 'b12-shutter-warning'
    root.add(mesh)
    pieces.push({ mesh, mat, map })
  }
  root.userData.parts = { pieces }
}
function updateShutterWall(root, d) {
  const t = d.elapsedMs
  const appear = smooth01(t / 200)
  const fade = t < d.windupMs ? 1 : 1 - smooth01((t - d.windupMs) / 250)
  // 남은 시간이 줄수록 깜박임이 빨라진다(0.8 ↔ 0.5).
  const blink = t < d.windupMs ? 0.65 + 0.15 * Math.sin((t / 1000) * Math.PI * (4 + 8 * clamp01(t / d.windupMs))) : 0.8
  for (const p of root.userData.parts.pieces) p.mat.opacity = appear * fade * blink
}

// ── 진입점(expansionTelegraphs가 부른다) ─────────────────────────────────────────────────────────
const BUILDERS = { stamp_line: buildStampLine, cross_seq: buildCrossSequence, test_grid: buildTestGrid, wave_rings: buildWaveRings, abacus_volley: buildAbacusVolley, shutter_wall: buildShutterWall }
const UPDATERS = { stamp_line: updateStampLine, cross_seq: updateCrossSequence, test_grid: updateTestGrid, wave_rings: updateWaveRings, abacus_volley: updateAbacusVolley, shutter_wall: updateShutterWall }
export function isBossSpecialTelegraph(d) { return Boolean(d?.special) }
// van_lane은 null(노랑/검정 빗금 길은 VillageBus.jsx가 그린다 — 두 번 그리지 않는다).
export function createBossSpecialVisual(d) {
  const build = BUILDERS[d?.special]
  if (!build || !Array.isArray(d.hits) || !d.originXZ) return null
  const origin = d.originXZ
  if (!Number.isFinite(origin[0] + origin[1])) return null
  const root = new THREE.Group()
  root.name = `boss-special-${d.special}`
  root.position.set(origin[0], 0.035, origin[1])
  root.userData.bossSpecial = d.special
  build(root, d, origin)
  root.userData.expansionSnapshot = d
  updateBossSpecialVisual(root, d)
  return root
}
export function updateBossSpecialVisual(root, d) {
  const update = UPDATERS[root?.userData.bossSpecial]
  if (update && Number.isFinite(d?.elapsedMs)) update(root, d)
}
export function disposeBossSpecialVisual(root) {
  if (!root) return
  const mats = new Set()
  root.traverse((n) => {
    if (n.isMesh) { n.geometry.dispose(); mats.add(n.material) }
    if (n.isInstancedMesh) n.dispose()   // B12 알 그림자 인스턴스 버퍼
  })
  for (const m of mats) m?.dispose?.()
  // B12 셔터 예고 빗금은 조각마다 반복 수를 다르게 하려고 공유 텍스처를 복제한다 — 복제본만 버린다(원본 캔버스는 모듈 공유).
  for (const p of root.userData.parts?.pieces ?? []) p.map?.dispose?.()
}

// ── 진입 예열 스텁(2026-12-20 A24 실측) ─────────────────────────────────────────────────────────────
// 위 기술 그림은 시전마다 재질을 새로 만들고 끝나면 dispose한다 → 그 키를 쓰는 재질이 0개가 되면 three가 프로그램을 지우고,
// 다음 시전 때 판 한가운데서 다시 컴파일했다(B05 고리 셰이더가 시전마다 새로 컴파일 — A24에서 회당 13~24 ms+).
// 같은 생성자·같은 셰이더 원문·같은 플래그의 재질을 숨긴 메시에 하나씩 붙여 둔다: 진입 예열(gl.compile)이 프로그램을 만들고,
// 스텁이 붙어 있는 동안 프로그램이 지워지지 않는다. 글자·꺾쇠 텍스처도 같은 객체를 물려 진입 예열이 GPU에 올려 둔다.
// 아래 registerPrewarm으로 보스 기술(패턴 special)이 있는 스테이지(데이터)에서만 붙고, 판 도중 떼지 않는다.
export function createBossSpecialPrewarmStubs() {
  const group = new THREE.Group()
  group.name = 'boss-special-prewarm'
  const plane = new THREE.PlaneGeometry(0.01, 0.01)
  const beadGeo = buildBeadGeometry(0.01)
  const chevron = getShutterChevronTexture()
  const shutterMap = chevron ? chevron.clone() : null
  if (shutterMap) { shutterMap.wrapS = shutterMap.wrapT = THREE.RepeatWrapping; shutterMap.needsUpdate = true }
  const ring = new THREE.ShaderMaterial({
    uniforms: {
      uOuter: { value: new THREE.Vector3(-1, -1, -1) }, uGap: { value: new THREE.Vector3() }, uWidth: { value: 0 }, uHalfGap: { value: 0 },
      uOpacity: { value: 0 }, uColor: { value: new THREE.Color(TELEGRAPH_PALETTE.boss) },
    },
    vertexShader: RING_VERTEX, fragmentShader: RING_FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  })
  const materials = [
    ring,
    // 결재·X·O 글자 자국(decalMaterial). 같은 프로그램, 텍스처 셋을 모두 GPU에 올린다.
    ...[getApprovalInkTexture(), getXTexture(), getOTexture()].filter(Boolean).map((map) => decalMaterial(map, 0)),
    // 시험지·줄·고리 틈 화살표(지도 없는 투명 양면).
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    // 셔터 예고 꺾쇠(복제 + 반복 감기) — 지도 있는 투명 양면.
    new THREE.MeshBasicMaterial({ map: shutterMap, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
  ]
  for (const material of materials) group.add(new THREE.Mesh(plane, material))
  // 주판알(정점색, 불투명).
  const beadMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
  group.add(new THREE.Mesh(beadGeo, beadMat))
  // 주판알 그림자(인스턴스 메시 — instancing 플래그가 키에 들어간다).
  const shadowMat = new THREE.MeshBasicMaterial({ color: '#1a0c05', transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
  const shadows = new THREE.InstancedMesh(plane, shadowMat, 1)
  group.add(shadows)
  const dispose = () => {
    for (const material of [...materials, beadMat, shadowMat]) material.dispose()
    shadows.dispose()
    plane.dispose(); beadGeo.dispose(); shutterMap?.dispose()
  }
  return { group, dispose }
}

registerPrewarm({
  key: 'boss-special-telegraphs',
  when: { bossSpecials: 'any' },
  create: () => { const stubs = createBossSpecialPrewarmStubs(); return { object: stubs.group, dispose: stubs.dispose } },
  source: 'components/expansion/bossSpecialTelegraphs.js',
})
