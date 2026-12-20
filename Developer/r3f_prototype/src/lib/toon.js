import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

let _gradient = null

export function getToonGradient() {
  if (_gradient) return _gradient
  const c = document.createElement('canvas')
  c.width = 5; c.height = 1
  const ctx = c.getContext('2d')
  ;['#09070c', '#18131f', '#5c5368', '#beb4cc', '#ffffff'].forEach((col, i) => {
    ctx.fillStyle = col
    ctx.fillRect(i, 0, 1, 1)
  })
  _gradient = new THREE.CanvasTexture(c)
  _gradient.minFilter = _gradient.magFilter = THREE.NearestFilter
  _gradient.generateMipmaps = false
  _gradient.colorSpace = THREE.SRGBColorSpace
  return _gradient
}

// Lambert와 같은 명암을 내는 툰 램프(규칙 3.12 — 게임 재질은 툰/basic/프로젝트 셰이더만). three r164 툰 직사광 =
// gradientMap(dotNL×0.5+0.5).r × 빛, Lambert 직사광 = max(dotNL, 0) × 빛, 나머지(환경광·점광원 감쇠·안개)는 같다.
// 그래서 값이 max(0, 2u−1)인 선형 램프(선형 필터, 256칸)를 쓰면 MeshLambertMaterial과 같은 그림이 나온다(오차 ≤ 1/256).
let _lambertRamp = null
export function getLambertToonGradient() {
  if (_lambertRamp) return _lambertRamp
  const N = 256
  const data = new Uint8Array(N)
  for (let i = 0; i < N; i++) data[i] = Math.round(Math.max(0, 2 * ((i + 0.5) / N) - 1) * 255)
  _lambertRamp = new THREE.DataTexture(data, N, 1, THREE.RedFormat)
  _lambertRamp.minFilter = _lambertRamp.magFilter = THREE.LinearFilter
  _lambertRamp.generateMipmaps = false
  _lambertRamp.needsUpdate = true
  return _lambertRamp
}

// 외곽선 굵기 글로벌 곱수. 모든 인버티드 헐 메쉬의 인플레이션 오프셋 (s - 1)에 곱한다.
// 예: 1.08 (8% 인플레이션) × 2 = 1.16 (16% 인플레이션). scale === 1 인 경우는 변화 없음 (1 + 0×N = 1).
// 모든 외곽선 메쉬의 scale은 inflateScale(...)로 감싸 일관된 굵기를 유지한다.
export const OUTLINE_THICKNESS_MULT = 2

export function inflateScale(s) {
  if (Array.isArray(s)) return s.map(inflateScale)
  return 1 + (s - 1) * OUTLINE_THICKNESS_MULT
}

// Inverted Hull Outline의 Stencil Layer 기법 (Delt06/toon-rp wiki).
// 1) 모든 toonMat 지오메트리는 자기 픽셀에 stencil=OUTLINE_STENCIL_REF를 기록한다.
// 2) outlineMat(BackSide 인플레이션 헐)은 stencil != ref인 픽셀에만 그린다.
// 결과: 다중 부품 모델(예: 플라스크 body+neck)이 겹치는 영역의 헐은 stencil 차단으로
//       그려지지 않아, 부품 사이 seam이 아닌 외곽 silhouette만 외곽선으로 남는다.
const OUTLINE_STENCIL_REF = 1

export function toonMat(hex, emissiveIntensity = 0.08, side = THREE.FrontSide) {
  const m = new THREE.MeshToonMaterial({
    color: hex,
    gradientMap: getToonGradient(),
    emissive: hex,
    emissiveIntensity,
    side,
  })
  m.stencilWrite = true
  m.stencilRef   = OUTLINE_STENCIL_REF
  m.stencilFunc  = THREE.AlwaysStencilFunc
  m.stencilZPass = THREE.ReplaceStencilOp
  return m
}

// 외곽선 위계 프리셋 — opacity·color 두 축을 prose가 아닌 코드에서 페어링.
// PROP·ATMOSPHERE 추가 시 ATMOSPHERE는 색을 부드럽게(0x3a2a2a) + opacity 낮춤(0.5).
export const OUTLINE_PRESETS = {
  PROP:       { opacity: 0.96, color: 0x050209 },  // 캐릭터·props 기본 진한 외곽선
  ATMOSPHERE: { opacity: 0.5,  color: 0x3a2a2a },  // 분위기 overlay 부드러운 약 외곽선
}

// ── 외곽선 헐 그리기 상태 (2026-12-21, docs/graphics-methodology.md 규칙 3.9) ─────────────────────────
// 예전 헐은 transparent(투명 패스)라 three가 매 프레임 깊이순으로 다시 정렬하고, 몸·소품 사이를 오가며 프로그램을 바꿨다.
// 이제 잉크처럼 진한 헐(불투명도 ≥ 0.9)은 불투명 목록에 넣는다(transparent:false). 그림은 그대로 둔다:
//  - 색: 블렌딩 식을 NormalBlending과 같은 식(SrcAlpha, 1-SrcAlpha / One, 1-SrcAlpha)의 CustomBlending으로 둔다.
//    0.96 잉크가 뒤를 4% 비치는 것, 인스턴스별 알파(crowdOutline)가 그대로다. 불투명도 1이면 덮어쓰기와 같다.
//    프로그램 키(opaque=false)도 예전 투명 헐과 같아서 새 셰이더 변형이 생기지 않는다.
//  - 순서: 그리는 순서를 명시한다. 모든 제품 캔버스(lib/productCanvas.js)가 outlineHullOpaqueSort를 쓴다 —
//    헐(userData.outlineHull)은 다른 불투명 물체를 전부 그린 뒤(예전 투명 패스 자리), 투명 물체보다 먼저 그린다.
//    그래서 헐이 그려질 때 몸·소품의 스텐실이 이미 다 찍혀 있다(부품 사이 선 없음, 예전과 같다).
//  - 깊이: 진한 헐은 깊이를 쓴다. 이제 투명 물체(바닥 경고 원·그림자)가 헐 뒤에 그려지므로, 깊이를 안 쓰면 바닥 원이
//    선 위를 덮는다. 깊이를 쓰면 예전처럼 선이 그 위에 남는다(예전: 원 위에 0.96 잉크).
// 옅은 헐(< 0.9, 예: 사망 붕괴 0.72·0.25, 분위기 0.5)과 몸과 같이 사라지는 헐(fades)은 예전 그대로 투명 패스에 둔다:
// 투명한 몸이 헐보다 먼저 그려져야 몸 안쪽이 검게 비치지 않는다.
export const OUTLINE_HULL_SOLID_MIN_OPACITY = 0.9

export function isSolidOutlineHull(material) {
  return material?.userData?.outlineHull === true
}

// 헐의 불투명도를 바꾸는 유일한 길(Studio 튜닝·사망 레이어 포함). 불투명도에 맞춰 목록·깊이·블렌딩을 함께 맞춘다.
export function setOutlineHullOpacity(material, opacity = material.opacity) {
  material.opacity = opacity
  const solid = opacity >= OUTLINE_HULL_SOLID_MIN_OPACITY && material.userData.outlineHullFades !== true
  material.transparent = !solid
  material.depthWrite = solid
  if (solid) {
    material.blending = THREE.CustomBlending
    material.blendEquation = THREE.AddEquation
    material.blendSrc = THREE.SrcAlphaFactor
    material.blendDst = THREE.OneMinusSrcAlphaFactor
    material.blendEquationAlpha = THREE.AddEquation
    material.blendSrcAlpha = THREE.OneFactor
    material.blendDstAlpha = THREE.OneMinusSrcAlphaFactor
  } else {
    material.blending = THREE.NormalBlending
  }
  material.userData.outlineHull = solid
  return material
}

// 외곽선 헐 재질의 공용 공장. stencil:false = 스텐실 없이 깊이만으로 테두리를 남기는 헐(인스턴스 레이어·보스 소품·탄).
// fades:true = 몸과 함께 사라지는 헐(투명 패스 유지).
export function createOutlineHullMaterial({ opacity = 0.96, color = 0x050209, stencil = true, fades = false } = {}) {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide })
  if (stencil) {
    // 주의: three.js에서 material.stencilWrite는 "stencil test enable" 스위치다.
    // false로 두면 NotEqual 비교 자체가 동작하지 않으므로 true로 켜되,
    // stencilZPass를 Keep으로 두어 "테스트만 하고 버퍼는 안 건드린다"를 구현한다.
    m.stencilWrite = true
    m.stencilRef   = OUTLINE_STENCIL_REF
    m.stencilFunc  = THREE.NotEqualStencilFunc
    // 해 그림자(64)·벽 웅덩이(128) 비트는 보지 않는다: 그늘진 책상 윗면에서도 외곽선 규칙이 같다.
    m.stencilFuncMask = 63
    m.stencilZPass = THREE.KeepStencilOp
    m.stencilFail  = THREE.KeepStencilOp
    m.stencilZFail = THREE.KeepStencilOp
  }
  if (fades || opacity < OUTLINE_HULL_SOLID_MIN_OPACITY) m.userData.outlineHullFades = true
  return setOutlineHullOpacity(m, opacity)
}

// 불투명 목록 정렬: 헐이 아닌 것 먼저(three 기본 painterSortStable 그대로), 그다음 헐(같은 규칙).
export function outlineHullOpaqueSort(a, b) {
  const ha = a.material?.userData?.outlineHull === true
  const hb = b.material?.userData?.outlineHull === true
  if (ha !== hb) return ha ? 1 : -1
  if (a.groupOrder !== b.groupOrder) return a.groupOrder - b.groupOrder
  if (a.renderOrder !== b.renderOrder) return a.renderOrder - b.renderOrder
  if (a.material.id !== b.material.id) return a.material.id - b.material.id
  if (a.z !== b.z) return a.z - b.z
  return a.id - b.id
}

// color 기본값 0x050209는 캐릭터·props의 진한 외곽선 톤. 분위기 overlay는 softOutlineMat() 사용.
export function outlineMat(opacity = 0.96, color = 0x050209) {
  return createOutlineHullMaterial({ opacity, color })
}

// 분위기 overlay 전용 — 위계 페어링을 코드에서 강제.
export function softOutlineMat() {
  const { opacity, color } = OUTLINE_PRESETS.ATMOSPHERE
  return outlineMat(opacity, color)
}

// ── 렌더링 캐시 (동일 파라미터 인스턴스 공유) ──────────────────────────────
// BoxGeometry: 같은 크기의 박스를 여러 메쉬가 공유
const _geoCache = new Map()
export function getCachedBoxGeo(w, h, d) {
  const key = `${w},${h},${d}`
  let g = _geoCache.get(key)
  if (!g) { g = new THREE.BoxGeometry(w, h, d); _geoCache.set(key, g) }
  return g
}

const _chamferedBoxGeoCache = new Map()
export function getCachedChamferedBoxGeo(w, h, d, steps = 2, radiusRatio = 0.14) {
  const minAxis = Math.max(0.001, Math.min(w, h, d))
  const radius = Math.min(minAxis * radiusRatio, minAxis * 0.45)
  const segments = Math.max(1, Math.floor(steps))
  const key = `${w},${h},${d},${segments},${radiusRatio}`
  let g = _chamferedBoxGeoCache.get(key)
  if (!g) {
    // 2 segments = Terry가 말한 "두 번 깎은" 정도. 반경은 작게 제한해 육면체 실루엣을 유지한다.
    g = new RoundedBoxGeometry(w, h, d, segments, radius)
    _chamferedBoxGeoCache.set(key, g)
  }
  return g
}

const _cylinderGeoCache = new Map()
export function getCachedCylinderGeo(...args) {
  const key = args.join(',')
  let g = _cylinderGeoCache.get(key)
  if (!g) { g = new THREE.CylinderGeometry(...args); _cylinderGeoCache.set(key, g) }
  return g
}

const _icosahedronGeoCache = new Map()
export function getCachedIcosahedronGeo(radius = 1, detail = 0) {
  const key = `${radius},${detail}`
  let g = _icosahedronGeoCache.get(key)
  if (!g) { g = new THREE.IcosahedronGeometry(radius, detail); _icosahedronGeoCache.set(key, g) }
  return g
}

// toonMat: 동일 색상+발광 조합의 머티리얼 공유
const _toonMatCache = new Map()
export function getCachedToonMat(color, emissive = 0.08, side = THREE.FrontSide, depthWrite = true) {
  const key = `${color},${emissive},${side},${depthWrite}`
  let m = _toonMatCache.get(key)
  if (!m) {
    m = toonMat(color, emissive, side)
    m.depthWrite = depthWrite
    _toonMatCache.set(key, m)
  }
  return m
}

// outlineMat도 프랍마다 새로 만들면 Stage 1 진입 시 같은 GPU 프로그램/재질이 대량으로
// 생성된다. 색상과 투명도 조합별로만 한 번 만들고, Studio 조정이 필요할 때에는
// StudioTunedGroup이 이 원본을 개별 mesh 소유 clone으로 분리한다.
const _outlineMatCache = new Map()
export function getCachedOutlineMat(opacity = 0.96, color = 0x050209) {
  const key = `${opacity},${color}`
  let m = _outlineMatCache.get(key)
  if (!m) { m = outlineMat(opacity, color); _outlineMatCache.set(key, m) }
  return m
}

// outlineMat(0.96): 모든 캐릭터 아웃라인이 동일 → 싱글턴
let _sharedOutlineMat = null
export function getSharedOutlineMat() {
  if (!_sharedOutlineMat) _sharedOutlineMat = outlineMat(0.96)
  return _sharedOutlineMat
}

// 피격 플래시: 순백색 싱글턴 (모든 적이 공유해도 무방 — 머티리얼 교체 방식이라 상호 간섭 없음)
let _flashMat = null
export function getFlashMat() {
  if (!_flashMat) _flashMat = toonMat(0xffffff, 1.0)
  return _flashMat
}

// HMR: 모듈 교체 시 WebGL 리소스 해제 (stale context 방지)
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    _toonMatCache.forEach((m) => m.dispose())
    _toonMatCache.clear()
    _outlineMatCache.forEach((m) => m.dispose())
    _outlineMatCache.clear()
    _sharedOutlineMat?.dispose(); _sharedOutlineMat = null
    _flashMat?.dispose(); _flashMat = null
    _geoCache.forEach((g) => g.dispose())
    _geoCache.clear()
    _chamferedBoxGeoCache.forEach((g) => g.dispose())
    _chamferedBoxGeoCache.clear()
    _cylinderGeoCache.forEach((g) => g.dispose())
    _cylinderGeoCache.clear()
    _icosahedronGeoCache.forEach((g) => g.dispose())
    _icosahedronGeoCache.clear()
    _gradient?.dispose(); _gradient = null
  })
}
