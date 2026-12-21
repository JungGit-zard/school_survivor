// 스테이지 색 구역을 바닥 lightMap 한 장으로 굽는다.
//
// 규약
// - 색·위치·감쇠의 정본은 `stageLightingProfile.js` 하나다. 여기서 좌표나 색을 다시
//   적지 않고 프로파일을 읽어서 굽는다(정본 2벌 금지 — xpCurve.js 3중 복제 사고 참조).
// - 런타임 광원을 늘리지 않는다. 결과물은 바닥 머티리얼의 `lightMap` 슬롯에만 들어가므로
//   씬의 `NUM_SPOT_LIGHTS`는 0으로 유지되고 픽셀당 조명 연산이 늘지 않는다.
// - 굽는 식은 three r164가 SpotLight를 계산하는 식(<lights_pars_begin> +
//   BRDF_Lambert)을 바닥 평면(법선 +Y, y=0)에 대해 그대로 옮긴 것이다. lightMap은
//   indirect irradiance로 들어가 direct 항과 똑같이 diffuseColor에 곱해지므로,
//   같은 값을 넣으면 같은 그림이 나온다.
// - 8bit 캔버스는 0~1만 담는다. 실제 irradiance는 1을 넘으므로 peak로 정규화해 굽고,
//   그 peak를 `lightMapIntensity`로 되돌려 곱한다.
import * as THREE from 'three'
import { SHADOW_KX, SHADOW_KZ } from './planarShadow.js'
import { getStageLightingProfile } from './stageLightingProfile.js'
import { STAGE_CONFIGS } from './stageConfig.js'
import { EXPANSION_STAGE_VISUALS } from './expansionVisuals.js'
import { patchPortalGroundGlow } from './portalGroundGlow.js'
import { applyFloorGrade } from './floorGrade.js'
import { EXPANSION_GROUND_LIGHT_RIG } from '../components/expansion/schoolyardGround.js'
import { keepShaderOnClone } from '../components/expansion/schoolyardProps.js'

// 색 얼룩은 완만한 그라데이션이라 이 해상도로 충분하다. 스테이지 진입 시 1회만 굽는다.
export const STAGE_FLOOR_LIGHT_BAKE_RESOLUTION = 256

// three의 SpotLight 기본 decay. 프로파일이 decay를 지정하지 않으므로 이 값이 정본이다.
const SPOT_LIGHT_DECAY = 2

const _color = new THREE.Color()

// three <common> smoothstep(low, high, x)와 같은 동작.
function smoothstep(low, high, x) {
  if (high <= low) return x < low ? 0 : 1
  let t = (x - low) / (high - low)
  if (t <= 0) return 0
  if (t >= 1) return 1
  return t * t * (3 - 2 * t)
}

// three <lights_pars_begin> getDistanceAttenuation(decay = 2 고정).
function distanceAttenuation(dist, cutoff) {
  const falloff = 1 / Math.max(dist ** SPOT_LIGHT_DECAY, 0.01)
  if (!(cutoff > 0)) return falloff
  const ratio = dist / cutoff
  const ratio4 = ratio * ratio * ratio * ratio
  const t = ratio4 >= 1 ? 0 : 1 - ratio4
  return falloff * t * t
}

// 픽셀 루프 밖에서 한 번만 계산할 수 있는 값들을 미리 뽑는다.
// 프로파일의 angle/penumbra/distance/color가 여기서 반경·가장자리·감쇠로 환산된다.
export function prepareStageFloorLights(lights) {
  const prepared = []
  for (const light of lights) {
    const [lx, ly, lz] = light.position
    const [tx, ty, tz] = light.target ?? [lx, 0, lz]
    // spotDirection = normalize(position - target) (three WebGLLights와 동일 방향)
    const sx = lx - tx
    const sy = ly - ty
    const sz = lz - tz
    const sLen = Math.sqrt(sx * sx + sy * sy + sz * sz)
    if (!(sLen > 0) || !(light.intensity > 0)) continue
    _color.set(light.color)
    prepared.push({
      x: lx,
      y: ly,
      z: lz,
      dirX: sx / sLen,
      dirY: sy / sLen,
      dirZ: sz / sLen,
      coneCos: Math.cos(light.angle),
      penumbraCos: Math.cos(light.angle * (1 - light.penumbra)),
      cutoff: light.distance,
      r: _color.r * light.intensity,
      g: _color.g * light.intensity,
      b: _color.b * light.intensity,
    })
  }
  return prepared
}

// 바닥 한 점 (x, 0, z)이 받는 선형 irradiance를 out에 누적해 돌려준다.
// three의 Lambert 직접광 항과 같은 식: NdotL * (color * intensity) * 거리감쇠 * 콘감쇠.
export function accumulateStageFloorIrradiance(prepared, x, z, out = [0, 0, 0]) {
  out[0] = 0
  out[1] = 0
  out[2] = 0
  for (const light of prepared) {
    const vx = light.x - x
    const vy = light.y
    const vz = light.z - z
    const dist = Math.sqrt(vx * vx + vy * vy + vz * vz)
    if (!(dist > 0)) continue
    const invDist = 1 / dist
    // 바닥 법선은 +Y라 NdotL은 정규화된 방향의 y성분 그대로다.
    const ndotl = vy * invDist
    if (ndotl <= 0) continue
    const angleCos = (vx * light.dirX + vy * light.dirY + vz * light.dirZ) * invDist
    const cone = smoothstep(light.coneCos, light.penumbraCos, angleCos)
    if (cone <= 0) continue
    const k = ndotl * cone * distanceAttenuation(dist, light.cutoff)
    if (k <= 0) continue
    out[0] += light.r * k
    out[1] += light.g * k
    out[2] += light.b * k
  }
  return out
}

// 테스트/디버그용 단축 경로. 굽기 루프는 prepare를 재사용한다.
export function sampleStageFloorIrradiance(lights, x, z, out = [0, 0, 0]) {
  return accumulateStageFloorIrradiance(prepareStageFloorLights(lights), x, z, out)
}

// 광원은 자기 `distance` 컷오프 밖으로 정확히 0을 낸다. 그래서 이 반경까지만 구우면
// 캔버스 가장자리가 검게 나오고, ClampToEdge 덕분에 바깥 영역도 자동으로 무광이 된다.
export function getStageFloorLightHalfExtent(lights) {
  let half = 0
  for (const light of lights) {
    const [lx, , lz] = light.position
    const reach = light.distance > 0 ? light.distance : 0
    half = Math.max(half, Math.abs(lx) + reach, Math.abs(lz) + reach)
  }
  return half
}

// 굽는 영역(원점 중심, 한 변 span)을 바닥 평면(width × depth)의 UV에 맞춘다.
// planeGeometry는 uv(0,0)이 로컬 (-w/2, -h/2)이고, FloorPlane의 rotation
// [-PI/2, 0, 0]을 거치면 로컬 +Y가 월드 -Z가 된다. 따라서
//   u = (x + w/2) / w,  v = (h/2 - z) / h
// 이고, 캔버스는 px가 x를, py가 z를 그대로 따라가도록 굽는다.
export function getStageFloorLightMapTransform(span, width, depth) {
  const repeatX = width / span
  const repeatY = depth / span
  return {
    repeatX,
    repeatY,
    offsetX: 0.5 * (1 - repeatX),
    offsetY: 0.5 * (1 - repeatY),
  }
}

function linearToSrgbByte(value) {
  const c = value <= 0 ? 0 : value >= 1 ? 1 : value
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055
  return Math.round(s * 255)
}

// 접지 음영(가구 발자국)과 맵 경계 띠. lightMap rgb는 스팟 irradiance를 *더하는* 값이라
// 0 아래로 내릴 수 없고, 가구가 몰린 벽가는 스팟 원뿔 밖이다. 그래서 같은 캔버스의 알파에
// 계수를 굽고 바닥 머티리얼이 직접광+간접광 전체에 곱한다(draw·머티리얼·텍스처 증가 0).
export const STAGE_FLOOR_OCCLUSION = Object.freeze({
  strength: 0.24, // 발자국 가장자리 최대 어둡힘(해 그림자가 또렷한 그늘을 맡으므로 은은하게만, 2026-12-18)
  falloff: 0.6, // 발자국 밖으로 번지는 폭(units)
  edgeStrength: 0.45, // 맵 경계 띠 최대 어둡힘
  edgeWidth: 0.45, // 경계 띠 폭(units)
})

// occlusion = { boxes: 시야 장애물 OBB(x,z,halfX,halfZ,cosY,sinY), circles: {x,z,radius}, halfX, halfZ }
// 반환값은 바닥 (x, 0, z)의 빛 계수(1 = 그대로).
export function stageFloorOcclusionAt(occlusion, x, z) {
  const { boxes = [], circles = [], halfX, halfZ } = occlusion
  const { strength, falloff, edgeStrength, edgeWidth } = STAGE_FLOOR_OCCLUSION
  let gap = Infinity
  for (const box of boxes) {
    const dx = x - box.x
    const dz = z - box.z
    // reachX/Z(굽기 전 1회 계산)는 회전 박스의 월드 AABB + falloff. 그 밖이면 gap ≥ falloff라
    // 결과가 1로 같으므로 건너뛴다. reach가 없으면 비교가 false라 전수 검사 그대로다.
    if (Math.abs(dx) > box.reachX || Math.abs(dz) > box.reachZ) continue
    const outX = Math.abs(dx * box.cosY - dz * box.sinY) - box.halfX
    const outZ = Math.abs(dx * box.sinY + dz * box.cosY) - box.halfZ
    gap = Math.min(gap, Math.hypot(Math.max(outX, 0), Math.max(outZ, 0)))
  }
  for (const circle of circles) {
    gap = Math.min(gap, Math.max(Math.hypot(x - circle.x, z - circle.z) - circle.radius, 0))
  }
  const edge = Math.min(halfX - Math.abs(x), halfZ - Math.abs(z))
  return (1 - strength * (1 - smoothstep(0, falloff, gap)))
    * (1 - edgeStrength * (1 - smoothstep(0, edgeWidth, edge)))
}

// 창으로 든 햇빛(2026-12-18): 그림자와 같은 방향으로 비스듬히 눕는 크고 흐린 빛 자리. 바닥에서 어두운 모양은 물체 그림자뿐이어야 하므로
// 빛 자리와 나머지의 차이는 물체 그림자의 0.4배쯤(상한 절반)이고, 창살·책상 윗면 무늬는 없다.
// 바닥 셰이더 안에서 식으로 그린다: 드로콜·텍스처 0. 맵 가장자리에서는 사라진다.
// 좌표: a = z − slope·x (그림자 방향을 가로지르는 축), b = x. 창 한 장 = a·b 격자 한 칸.
export const SUN_WINDOW_LIGHT = [1.24, 1.18, 1.04] // 빛 자리(선형으로 곱하는 값)
export const SUN_WINDOW_DARK = [0.77, 0.77, 0.84] // 나머지 바닥, 살짝 푸르게
const SUN_EDGE_FADE = 1.4
// 창 햇빛이 드는 스테이지와 그 격자 = 스테이지 데이터의 sunWindow 필드(stageConfig.js — 지금 스3 체육관·스5 교무실). 없으면 없음.
export const STAGE_SUN_WINDOWS = Object.freeze(Object.fromEntries(
  Object.keys(STAGE_CONFIGS).filter((stageId) => STAGE_CONFIGS[stageId]?.sunWindow).map((stageId) => [stageId, Object.freeze({ ...STAGE_CONFIGS[stageId].sunWindow })]),
))
const SUN_SLOPE = SHADOW_KZ / SHADOW_KX

const f = (n) => n.toFixed(5)
const vec = (v) => `vec3(${v.map(f).join(', ')})`
// 굽기 캔버스 uv → 월드 x, z(getStageFloorLightMapTransform의 역).
export function sunWindowShaderChunk(sun, span) {
  return `
	{
		vec2 sunXZ = vec2( vLightMapUv.x - 0.5, 0.5 - vLightMapUv.y ) * ${f(span)};
		vec2 sunP = vec2( sunXZ.y - ${f(SUN_SLOPE)} * sunXZ.x + ${f(sun.rowOffset)}, sunXZ.x + ${f(sun.colOffset)} );
		sunP = mod( sunP, vec2( ${f(sun.rowPeriod)}, ${f(sun.colPeriod)} ) );
		vec2 sunOpen = vec2( ${f(sun.rowOpen)}, ${f(sun.colOpen)} );
		vec2 sunIn = 1.0 - smoothstep( sunOpen * 0.5 - ${f(sun.soft)}, sunOpen * 0.5, abs( sunP - sunOpen * 0.5 ) );
		vec2 sunEdge = vec2( ${f(sun.halfX)}, ${f(sun.halfZ)} ) - abs( sunXZ );
		vec3 sunTint = mix( vec3( 1.0 ), mix( ${vec(SUN_WINDOW_DARK)}, ${vec(SUN_WINDOW_LIGHT)}, sunIn.x * sunIn.y ), smoothstep( 0.0, ${f(SUN_EDGE_FADE)}, min( sunEdge.x, sunEdge.y ) ) );
		reflectedLight.directDiffuse *= sunTint;
		reflectedLight.indirectDiffuse *= sunTint;
	}`
}

const STAGE_FLOOR_OCCLUSION_CHUNK = `#include <aomap_fragment>
	float stageFloorOcclusion = texture2D( lightMap, vLightMapUv ).a;
	reflectedLight.directDiffuse *= stageFloorOcclusion;
	reflectedLight.indirectDiffuse *= stageFloorOcclusion;`

function applyStageFloorOcclusion(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', STAGE_FLOOR_OCCLUSION_CHUNK)
}

const stageFloorOcclusionCacheKey = () => 'stage-floor-occlusion'

// 머티리얼 생성 인자에 그대로 펼쳐 넣는다. 굽기 결과가 없으면 빈 객체라 기존 동작 그대로다.
export function stageFloorLightMapProps(bake) {
  if (!bake) return {}
  const props = { lightMap: bake.texture, lightMapIntensity: bake.intensity }
  if (bake.sun) {
    const chunk = (bake.occlusion ? STAGE_FLOOR_OCCLUSION_CHUNK : '#include <aomap_fragment>') + sunWindowShaderChunk(bake.sun, bake.span)
    // span is baked into the shader source (sunWindowShaderChunk), so it belongs in the program key too.
    const key = `stage-floor-sun-${bake.occlusion}-${f(bake.span)}-${JSON.stringify(bake.sun)}`
    return { ...props, onBeforeCompile: (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', chunk) }, customProgramCacheKey: () => key }
  }
  if (!bake.occlusion) return props
  return { ...props, onBeforeCompile: applyStageFloorOcclusion, customProgramCacheKey: stageFloorOcclusionCacheKey }
}

export function buildStageFloorLightMap(stageId, {
  width,
  depth,
  resolution = STAGE_FLOOR_LIGHT_BAKE_RESOLUTION,
  occlusion = null,
  sun = null, // { ...STAGE_SUN_WINDOWS[stageId], halfX, halfZ }
} = {}) {
  const lights = getStageLightingProfile(stageId)
  if (lights.length === 0) return null
  if (typeof document === 'undefined') return null
  if (!(width > 0) || !(depth > 0)) return null

  const prepared = prepareStageFloorLights(lights)
  if (prepared.length === 0) return null

  const span = getStageFloorLightHalfExtent(lights) * 2
  if (!(span > 0)) return null

  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = resolution
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const { falloff } = STAGE_FLOOR_OCCLUSION
  const occ = occlusion && {
    ...occlusion,
    boxes: (occlusion.boxes ?? []).map((box) => ({
      ...box,
      reachX: Math.abs(box.cosY) * box.halfX + Math.abs(box.sinY) * box.halfZ + falloff,
      reachZ: Math.abs(box.sinY) * box.halfX + Math.abs(box.cosY) * box.halfZ + falloff,
    })),
  }
  const values = new Float32Array(resolution * resolution * 3)
  const alpha = occlusion ? new Uint8Array(resolution * resolution) : null
  const rgb = [0, 0, 0]
  let peak = 0
  for (let py = 0; py < resolution; py += 1) {
    const z = ((py + 0.5) / resolution) * span - span / 2
    for (let px = 0; px < resolution; px += 1) {
      const x = ((px + 0.5) / resolution) * span - span / 2
      accumulateStageFloorIrradiance(prepared, x, z, rgb)
      const i = (py * resolution + px) * 3
      values[i] = rgb[0]
      values[i + 1] = rgb[1]
      values[i + 2] = rgb[2]
      if (rgb[0] > peak) peak = rgb[0]
      if (rgb[1] > peak) peak = rgb[1]
      if (rgb[2] > peak) peak = rgb[2]
      if (alpha) alpha[py * resolution + px] = Math.round(stageFloorOcclusionAt(occ, x, z) * 255)
    }
  }
  if (!(peak > 0)) return null

  const image = ctx.createImageData(resolution, resolution)
  const data = image.data
  const invPeak = 1 / peak
  for (let i = 0, p = 0; i < values.length; i += 3, p += 4) {
    data[p] = linearToSrgbByte(values[i] * invPeak)
    data[p + 1] = linearToSrgbByte(values[i + 1] * invPeak)
    data[p + 2] = linearToSrgbByte(values[i + 2] * invPeak)
    data[p + 3] = alpha ? alpha[p / 4] : 255
  }
  ctx.putImageData(image, 0, 0)

  const texture = new THREE.CanvasTexture(canvas)
  // 캔버스 바이트는 sRGB다. three가 선형으로 디코드하게 두면 어두운 감쇠 구간의
  // 8bit 밴딩이 눈에 띄게 줄어든다.
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  const { repeatX, repeatY, offsetX, offsetY } = getStageFloorLightMapTransform(span, width, depth)
  texture.repeat.set(repeatX, repeatY)
  texture.offset.set(offsetX, offsetY)

  return { texture, intensity: peak, span, occlusion: Boolean(alpha), sun }
}

// ── Unlit indoor floors and walls (2026-12-21, graphics methodology 3.12/3.13) ──
// Stage 1-5 floors were MeshLambertMaterial under the fixed Game.jsx rig (ambient + key + rim directional, no
// shadow-casting light). For a flat face that is one constant per face:
//   lambert = diffuse × (ambient + Σ directional × max(N·L, 0) + lightMap × lightMapIntensity) / π × occlusion/sun
// MeshBasicMaterial already adds lightMap × intensity / π; the patch below adds the constant term (plus the escape
// portal's light, lib/portalGroundGlow.js) before <aomap_fragment>, so the occlusion and sun-window chunks still
// multiply everything, exactly as they did on Lambert. Same pixels, no per-pixel light loop.
// The rig is the outdoor ground's mirror of Game.jsx (EXPANSION_GROUND_LIGHT_RIG; SchoolyardGround.test.js keeps it in
// step); a stage's `ambient` override in EXPANSION_STAGE_VISUALS applies here too. Nothing here names a stage.
const _shadeLight = new THREE.Color()
export function getLambertShade(stageId, normal = [0, 1, 0], target = new THREE.Color()) {
  const a = EXPANSION_STAGE_VISUALS[stageId]?.ambient, R = EXPANSION_GROUND_LIGHT_RIG
  const [nx, ny, nz] = normal
  target.set(a?.color ?? R.ambient.color).multiplyScalar(a?.intensity ?? R.ambient.intensity)
  const directional = (position, intensity, color) => {
    const [x, y, z] = position
    const nDotL = (x * nx + y * ny + z * nz) / Math.hypot(x, y, z)
    if (nDotL > 0) target.add(_shadeLight.set(color).multiplyScalar(intensity * nDotL))
  }
  directional(R.key.position, a?.keyIntensity ?? R.key.intensity, a?.keyColor ?? R.key.color)
  directional(R.rim.position, R.rim.intensity, a?.rimColor ?? R.rim.color)
  return target.multiplyScalar(1 / Math.PI)
}

export const UNLIT_FLOOR_PROGRAM_KEY = 'indoor-floor-unlit-v1'

/**
 * Unlit floor material (flat, facing +Y): `params` are MeshBasicMaterial params plus anything stageFloorLightMapProps
 * returns (its onBeforeCompile / customProgramCacheKey are chained after the shade patch). `grade` = floor grade.
 */
export function createUnlitFloorMaterial(params = {}, { stageId = null, grade = null } = {}) {
  const { onBeforeCompile: lightPatch = null, customProgramCacheKey: lightKey = null, ...rest } = params
  const material = new THREE.MeshBasicMaterial(rest)
  const shade = { value: getLambertShade(stageId) }
  material.onBeforeCompile = (shader, renderer) => {
    shader.uniforms.uFloorShade = shade
    shader.fragmentShader = `uniform vec3 uFloorShade;\n${shader.fragmentShader}`
      .replace('reflectedLight.indirectDiffuse += vec3( 1.0 );', '')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse += uFloorShade + portalGroundGlow();\n\t#include <aomap_fragment>')
    patchPortalGroundGlow(shader)
    lightPatch?.call(material, shader, renderer)
  }
  material.customProgramCacheKey = () => (lightKey ? `${UNLIT_FLOOR_PROGRAM_KEY}|${lightKey()}` : UNLIT_FLOOR_PROGRAM_KEY)
  material.userData.unlitFloorShade = shade.value
  if (grade) applyFloorGrade(material, grade)
  return keepShaderOnClone(material)
}

/**
 * Bakes the Lambert shade of each vertex normal into a `color` attribute (walls: boxes, any normals). Pair it with
 * `new THREE.MeshBasicMaterial({ color, vertexColors: true })` — colour × shade is the old Lambert face colour.
 */
export function bakeLambertShadeColors(geometry, stageId) {
  const normal = geometry.attributes.normal
  const colors = new Float32Array(normal.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < normal.count; i += 1) {
    getLambertShade(stageId, [normal.getX(i), normal.getY(i), normal.getZ(i)], c).toArray(colors, i * 3)
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return geometry
}

// What buildStageFloorLightMap returns, minus the texture (null = no light map): enough for the stage-entry prewarm
// stubs to build the exact floor programs without baking.
export function describeStageFloorLightMap(stageId, { occlusion = null, sun = null } = {}) {
  const lights = getStageLightingProfile(stageId)
  const span = getStageFloorLightHalfExtent(lights) * 2
  if (prepareStageFloorLights(lights).length === 0 || !(span > 0)) return null
  return { span, occlusion: Boolean(occlusion), sun }
}
