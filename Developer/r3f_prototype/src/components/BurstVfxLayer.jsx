// Terry 2026-11-15 VFX picks — one pooled layer for every one-shot effect Terry chose on the trial page
// (per-weapon hits, Chibiko pencil hit, kill puff, pickup, heal, level-up, heart burst, shark explosion,
// starlink impact, onigiri twinkle trail). Port of trial_src.js S.* build() functions, without any outline.
//
// Performance (phones): every effect piece type is ONE InstancedMesh with a fixed capacity, built once.
// Gameplay code queues bursts with spawnVfxBurst() (typed-array ring buffer, no allocation); this layer drains
// the queue, advances every live burst and rewrites only the used front of each instance buffer per frame.
// Idle cost: each InstancedMesh draws 0 instances. Meshes stay visible (count 0) so the stage-entry
// compileAsync prewarm (traverseVisible) compiles their programs before the run starts.
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { playerPos } from '../lib/refs.js'
import { pushOffRosari } from '../lib/rosariClearZone.js'
import { useGameStore } from '../store/useGameStore.js'
import { markInstanceUpload } from '../lib/templateInstanceLayer.js'
import {
  VFX_TEXTURES,
  createBinbunStarMaterial,
  createReeboMaterial,
  createVfxSpriteMaterial,
  vfxEase as ease,
  vfxPop as pop,
} from '../lib/vfxShaders.js'
import { VFX_BURST, VFX_BURST_KIND_COUNT, clearVfxBursts, drainVfxBursts, spawnVfxBurst } from '../lib/vfxBursts.js'
import { COMMON_ENEMY_CRITICAL_HIT_BURST, COMMON_ENEMY_HIT_SPARK, setPooledEnemyHitVfx } from '../lib/enemyHitVfx.js'
import { VFX_COLORS } from '../lib/vfxPalette.js'
import { composeStudioRootMatrix, hasStudioPartTunings, studioTuningFor, watchStudioTunings } from '../lib/pooledStudioTuning.js'
import { tuneStudioColorInto } from './StudioTunedGroup.jsx'
import { createMaterialStubs, registerPrewarm } from '../lib/runtimePrewarm.js'

// 2026-12-18: 빨강·주황은 위험 예고 전용 → 플레이어 타격은 흰 심 + 노랑(Terry 2026-11-15 선택한 모양·크기·노랑 그대로, 바깥 주황만 금색).
// 하늘색은 쓰지 않는다 — 파란 교복 좀비와 파란 바닥에 묻힌다.
const PLAYER_HIT_COLORS = { core: 0xffffff, mid: 0xffec5c, edge: 0xffc21a }
// 타격 바탕 별(2026-12-18): 호박색 겉별 + 노란 별 + 흰 속별(겉이 짙어야 크림·나무 바닥에서도 보인다)을 한 지오메트리에 담은 단색·딱딱한 모서리 그림. 무리 속에서도 "맞았다"가 읽힌다.
// Terry가 고른 무기별 그림은 그대로 이 위에 얹힌다. 튀는 조각도 같은 메시를 작게 쓴다 → 타격 전체에 드로콜 +1, 셰이더 프로그램 +0
// (as-is 스프라이트 프로그램에 3픽셀짜리 색 텍스처만 물린다). 검은 테두리 없음(이펙트 공통 규칙).
const REEBO_FLASH_U = Object.freeze({ peak: 0.2, core: 0.35, crossAmt: 1, crossW: 0.09 })
const REEBO_FLASH_QUAD = 0.9
const REEBO_RAYS_QUAD = 1.1
// 2026-12-21 look gap #3 (critics: hits too weak): star 0.72 → 0.84, chips 5 → 6, flung 0.6 → 0.72, chip 0.2 → 0.23.
const HIT_POP = Object.freeze({ size: 0.84, life: 0.4, chips: 6, chipSize: 0.23, chipFrom: 0.22, chipTo: 0.72 })
// Hit flash (same date): a white 4-point glint (Kenney star_07, soft) that pops 0.55 → 1.15 and is gone in 0.1 s,
// under the star, on every zombie hit (weapon hit bursts + the common hit spark). Never over Rosari (stencil 3, like
// the spark). Same sprite program and the same cached texture as the lantern star: +0 programs, +0 textures, +1 draw
// while a flash is live. Registered for the entry warm-up below.
export const HIT_FLASH = Object.freeze({ life: 0.1, from: 0.55, to: 1.15 })
export function createHitFlashMaterial() {
  const material = createVfxSpriteMaterial('kenney_star_07', { mode: 'soft', color: 0xffffff })
  Object.assign(material, { stencilWrite: true, stencilRef: 3, stencilFuncMask: 3, stencilFunc: THREE.NotEqualStencilFunc })
  return material
}
function createHitPopGeometry() {
  const pos = []; const uv = []
  const star = (scale, u) => {
    const at = (i) => {
      const k = ((i % 16) + 16) % 16
      const r = scale * (k % 2 ? 0.25 : k % 4 ? 0.37 : 0.5)
      const a = k / 16 * Math.PI * 2 + 0.2
      return [Math.cos(a) * r, Math.sin(a) * r, 0]
    }
    for (let i = 0; i < 16; i += 1) { pos.push(0, 0, 0, ...at(i), ...at(i + 1)); uv.push(u, 0.5, u, 0.5, u, 0.5) }
  }
  star(1, 5 / 6) // 호박색
  star(0.78, 3 / 6) // 노랑
  star(0.48, 1 / 6) // 흰 심
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  return g
}
function createHitPopMaterial() {
  const material = createVfxSpriteMaterial('codemanu_impact_white', { mode: 'asis' })
  const map = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255, 255, 222, 56, 255, 240, 138, 12, 255]), 3, 1)
  map.needsUpdate = true
  material.uniforms.map.value = map
  material.uniforms.grid.value.set(1, 1)
  material.addEventListener('dispose', () => map.dispose())
  return material
}

// ── 2026-12-20 opt #7: zombie hit spark + critical star, pooled (were one VFXLayer React mount per hit) ──
// Same pieces as VFXLayer HitSpark / CriticalHitBurst: spark = octahedron (radius 1) + 4 flat shards at 0.9, colour
// #fff0a6, never over Rosari (stencil 3), core opacity (1 − t²)(0.75 + 0.25 sin πt), shards a steady 0.86, size
// 0.16 + 0.22t, spinning 0.32 rad per 60 fps frame. Critical star = 10-point gold star (outer 1, inner 0.45), additive,
// size (0.226 + 0.414 sin πt) × 1.18 if strong, opacity (1 − t²)(0.72 + 0.28 sin πt), tilted −0.35 and turning
// 0.045 rad per 60 fps frame. Studio root tuning of 'vfx-hit-spark' / 'vfx-critical-hit-burst' is applied exactly as
// StudioTunedGroup did around the effect spot (anchor · root · local); see lib/pooledStudioTuning.js.
export const SPARK_ITEM_ID = 'vfx-hit-spark'
export const CRIT_STAR_ITEM_ID = 'vfx-critical-hit-burst'
const SPARK_SPIN_PER_SEC = 0.32 * 60
const CRIT_SPIN_PER_SEC = 0.045 * 60
const CRIT_TILT_X = -0.35
const NEVER_OVER_ROSARI = Object.freeze({ stencilWrite: true, stencilRef: 3, stencilFuncMask: 3, stencilFunc: THREE.NotEqualStencilFunc })

function createSparkGeometry() {
  const parts = [new THREE.OctahedronGeometry(1, 0)]
  for (let k = 0; k < 4; k += 1) {
    const a = (k * Math.PI) / 2
    const g = new THREE.BoxGeometry(0.24, 0.08, 0.52).toNonIndexed()
    g.rotateY(a); g.translate(Math.sin(a) * 0.9, 0, Math.cos(a) * 0.9)
    parts.push(g)
  }
  const position = []; const normal = []; const shard = []
  parts.forEach((g, i) => {
    position.push(...g.attributes.position.array); normal.push(...g.attributes.normal.array)
    for (let v = 0; v < g.attributes.position.count; v += 1) shard.push(i === 0 ? 0 : 1)
    g.dispose()
  })
  const merged = new THREE.BufferGeometry()
  merged.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  merged.setAttribute('aShard', new THREE.Float32BufferAttribute(shard, 1))
  return merged
}
function createCritStarGeometry() {
  const shape = new THREE.Shape()
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? 1 : 0.45
    const angle = -Math.PI / 2 + i * Math.PI / 5
    if (i === 0) shape.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
    else shape.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
  }
  shape.closePath()
  return new THREE.ShapeGeometry(shape)
}
// Per-instance opacity from iData.y (spark shards keep 0.86 through aShard). The basic material otherwise stays the
// same program family as the old mount (colour, blending, tone mapping, stencil unchanged).
function instancedOpacityMaterial(params, key, withShard) {
  const material = new THREE.MeshBasicMaterial(params)
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec4 iData;${withShard ? '\nattribute float aShard;' : ''}\nvarying float vPooledAlpha;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvPooledAlpha = ${withShard ? 'mix(iData.y, 0.86, aShard)' : 'iData.y'};`)
    shader.fragmentShader = `varying float vPooledAlpha;\n${shader.fragmentShader}`
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= vPooledAlpha;')
  }
  material.customProgramCacheKey = () => key
  return material
}
function createSparkMaterial() {
  return instancedOpacityMaterial({ color: COMMON_ENEMY_HIT_SPARK.color, transparent: true, opacity: 1, depthWrite: false, ...NEVER_OVER_ROSARI }, 'pooled-hit-spark-v1', true)
}
function createCritStarMaterial() {
  return instancedOpacityMaterial({ color: VFX_COLORS.criticalGold, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }, 'pooled-crit-star-v1', false)
}
const _sparkM = new THREE.Matrix4()
const _sparkLocal = new THREE.Matrix4()
const _sparkTmp = new THREE.Matrix4()
const _sparkEuler = new THREE.Euler(0, 0, 0, 'XYZ')
const _sparkQ = new THREE.Quaternion()
const _sparkPos = new THREE.Vector3()
const _sparkScale = new THREE.Vector3()
// out = T(x, 0, z) · studioRoot · T(0, y, 0) · R(euler) · S(scale)   (VfxAnchor · StudioTunedGroup · effect group)
function composeAnchoredEffect(out, root, x, y, z, rx, ry, rz, scale) {
  _sparkPos.set(0, y, 0); _sparkQ.setFromEuler(_sparkEuler.set(rx, ry, rz)); _sparkScale.set(scale, scale, scale)
  _sparkLocal.compose(_sparkPos, _sparkQ, _sparkScale)
  _sparkTmp.makeTranslation(x, 0, z).multiply(root)
  return out.multiplyMatrices(_sparkTmp, _sparkLocal)
}

// 로자리를 비켜 갈 때 쓰는 타격 그림의 보이는 반지름(world units) = 타격 별 반지름(HIT_POP.size / 2).
const HIT_CLEAR_RADIUS = 0.42
const _clear = { x: 0, z: 0 }
const LEVEL_UP_COLORS = { core: 0xffffff, mid: 0x9ff0ff, edge: 0x3aa0ff }

// Piece layers in draw order (renderOrder = index + 20, after the floor/decals and below HUD-like sprites).
// ground: quad lies flat on the floor (trial quad(mat, true)); otherwise it faces the camera.
export const BURST_PIECE_LAYERS = Object.freeze([
  { key: 'chibikoRing', cap: 24, ground: true, make: () => createVfxSpriteMaterial('kenney_circle_02', { mode: 'toon', color: 0xffe36a, billboard: false }) },
  { key: 'pickupRing', cap: 24, ground: true, make: () => createReeboMaterial('ring', { core: 0xffffff, mid: 0xffe36a, edge: 0xe0a020, u: { r0: 0.15, r1: 0.85, w0: 0.25, w1: 0, breakup: 0.3 }, billboard: false }) },
  { key: 'healMagic', cap: 4, ground: true, make: () => createVfxSpriteMaterial('kenney_magic_03', { mode: 'toon', color: 0x9ff0ff, billboard: false }) },
  { key: 'healCircle', cap: 4, ground: true, make: () => createVfxSpriteMaterial('kenney_circle_03', { mode: 'toon', color: 0xffffff, billboard: false }) },
  { key: 'levelRing', cap: 8, ground: true, make: () => createReeboMaterial('ring', { ...LEVEL_UP_COLORS, u: { r0: 0.1, r1: 0.9, w0: 0.25, w1: 0, breakup: 0.3 }, billboard: false }) },
  { key: 'fireRing', cap: 12, ground: true, make: () => createReeboMaterial('ring', { u: { r0: 0.1, r1: 0.9, w0: 0.3, w1: 0, breakup: 0.45 }, billboard: false }) },
  { key: 'killPuff', cap: 120, make: () => createVfxSpriteMaterial('reebo_puff', { mode: 'asis' }) },
  { key: 'fireBlob', cap: 12, make: () => createReeboMaterial('blob', { u: { s0: 0.25, s1: 0.85, distort: 0.45, ns: 1.4, e0: 0, e1: 0.95, drift: 0.35, cool: 1.2 } }) },
  { key: 'fireRays', cap: 12, make: () => createReeboMaterial('flashRays', { u: { count: 15, fill: 0.7, rw: 0.05, flashScale: 0, ...REEBO_FLASH_U } }) },
  { key: 'sharkExplosion', cap: 8, make: () => createVfxSpriteMaterial('codemanu_explosion', { mode: 'asis' }) },
  { key: 'heart', cap: 36, make: () => createVfxSpriteMaterial('adfx_heart', { mode: 'asis' }) },
  { key: 'levelPillar', cap: 4, make: () => createReeboMaterial('pillar', { ...LEVEL_UP_COLORS, u: { width: 0.4, rise: 0.22, scrollS: 1.6, streaks: 0.5 } }) },
  { key: 'healStar', cap: 16, make: () => createVfxSpriteMaterial('kenney_star_07', { mode: 'toon', color: 0xfff6b0 }) },
  { key: 'pickupTwinkle', cap: 24, make: () => createVfxSpriteMaterial('reebo_twinkle', { mode: 'toon', color: 0xffffff }) },
  { key: 'onigiriTwinkle', cap: 96, make: () => createVfxSpriteMaterial('reebo_twinkle', { mode: 'toon', color: 0xfff27a }) },
  { key: 'hitFlash', cap: 96, make: createHitFlashMaterial },
  { key: 'hitPop', cap: 280, geometry: createHitPopGeometry, make: createHitPopMaterial },
  { key: 'pencilDot', cap: 48, make: () => createVfxSpriteMaterial('kenney_circle_05', { mode: 'toon', color: 0xffffff }) },
  { key: 'pencilStar', cap: 48, make: () => createVfxSpriteMaterial('kenney_star_07', { mode: 'toon', color: 0xfff27a }) },
  { key: 'lanternStar', cap: 64, make: () => createVfxSpriteMaterial('kenney_star_07', { mode: 'soft', color: 0xffe840 }) },
  // opt #27: the flash (quad 0.9) and its rays (quad 1.1) are one program and one draw; see vfxShaders REEBO_KINDS.flashRays.
  { key: 'reeboFlashRays', cap: 32, make: () => createReeboMaterial('flashRays', { ...PLAYER_HIT_COLORS, u: { ...REEBO_FLASH_U, count: 11, fill: 0.75, rw: 0.06, flashScale: REEBO_FLASH_QUAD / REEBO_RAYS_QUAD } }) },
  { key: 'binbunStar', cap: 32, make: () => createBinbunStarMaterial() },
  { key: 'codemanuImpact', cap: 48, make: () => createVfxSpriteMaterial('codemanu_impact_white', { mode: 'asis' }) },
  { key: 'pixelSpark', cap: 48, make: () => createVfxSpriteMaterial('px_hit_spark_48', { mode: 'asis', pixel: true }) },
  { key: 'chibikoStar', cap: 48, make: () => createVfxSpriteMaterial('kenney_star_06', { mode: 'toon', color: 0xfff6b0 }) },
  // opt #7: 3D mesh layers (instance matrix carries rotation + Studio root), sorted with the scene's renderOrder-0
  // transparent objects like the old per-hit mounts were.
  { key: 'spark', cap: 96, mesh3d: true, renderOrder: 0, geometry: createSparkGeometry, make: createSparkMaterial },
  { key: 'critStar', cap: 48, mesh3d: true, renderOrder: 0, geometry: createCritStarGeometry, make: createCritStarMaterial },
])

// 타격 섬광: 흰 반짝임이 0.1초 동안 확 커지며 사라진다(크기 HIT_FLASH.from → to, 투명도 (1 − p)²). age = 초.
function writeHitFlash(e, age, put) {
  const p = age / HIT_FLASH.life
  if (p >= 1) return
  const s = HIT_FLASH.from + (HIT_FLASH.to - HIT_FLASH.from) * ease(p)
  put('hitFlash', e.x, e.y, e.z, s, s, 0, p, (1 - p) * (1 - p), 0)
}

// 타격 공통: 맞은 자리에 단색 별이 톡 튀고 조각이 사방으로 흩어진다(투명도 없이 크기로만 사라진다). age = 초.
function writeHitPop(e, age, put) {
  writeHitFlash(e, age, put)
  const p = age / HIT_POP.life
  if (p >= 1) return
  // 톡 커져 잠깐 버티다가(읽히는 시간) 쪼그라든다.
  const s = HIT_POP.size * (p < 0.15 ? 0.6 + p / 0.375 : p < 0.45 ? 1 : Math.sqrt(1 - (p - 0.45) / 0.55))
  put('hitPop', e.x, e.y, e.z, s, s, 0, p, 1, 0)
  const d = HIT_POP.chipFrom + (HIT_POP.chipTo - HIT_POP.chipFrom) * ease(p)
  const c = HIT_POP.chipSize * Math.sqrt(1 - p)
  for (let i = 0; i < HIT_POP.chips; i += 1) {
    const a = e.seed + i * 1.7
    const y = e.y + Math.sin(a) * d
    pushOffRosari(_clear, e.x + Math.cos(a) * d, y, e.z, c * 0.5)
    put('hitPop', _clear.x, y, _clear.z, c, c, 0, p, 1, 0)
  }
}

const frameOf = (key, p) => {
  const frames = VFX_TEXTURES[key].frames
  return Math.min(frames - 1, Math.floor(p * frames))
}

// Kind table. life = seconds (trial `life`), cap = simultaneous bursts kept (oldest replaced),
// follow = sits on the player each frame. hit = player hit on a zombie: drawn beside Rosari, never over her. write(e, p, put) emits the pieces of one burst at progress p.
// put(layerKey, x, y, z, sx, sy, rotZ, d0, d1, d2) — d0 progress/decay, d1 opacity, d2 frame/toon threshold.
// 상어 미사일 폭발 그림 배율(2026-11-22 Terry: 이전 크기의 70%, 11-29 Terry: 다시 절반 → 0.35). 피해 반경과 무관한 그림 전용 값.
export const SHARK_EXPLOSION_VISUAL_SCALE = 0.35
export const BURST_KINDS = Object.freeze({
  [VFX_BURST.HIT_PENCIL]: { life: 0.3, cap: 48, hit: true, write(e, p, put) {
    const dot = 0.55 * pop(Math.min(1, p * 1.8))
    put('pencilDot', e.x, e.y, e.z, dot, dot, 0, p, 1, 0.4 + 0.5 * p)
    const s = (0.6 + 0.6 * ease(p * 1.6))
    put('pencilStar', e.x, e.y, e.z, s, s, 0, p, p < 0.8 ? 1 : (1 - p) / 0.2, 0.3 + 0.5 * p)
  } },
  [VFX_BURST.HIT_REEBO]: { life: 0.3, cap: 32, hit: true, write(e, p, put) {
    // flash 0.9 + rays 1.1 at the same spot, one quad (the shader shrinks the flash back to 0.9).
    put('reeboFlashRays', e.x, e.y, e.z, REEBO_RAYS_QUAD, REEBO_RAYS_QUAD, 0, p, 1, 0)
  } },
  [VFX_BURST.HIT_BINBUN]: { life: 0.25, cap: 32, hit: true, write(e, p, put) {
    const s = (0.4 + 0.6 * ease(p * 2))
    put('binbunStar', e.x, e.y, e.z, s, s, 0, 1 - 0.75 * p, 1 - p * p, 0)
  } },
  [VFX_BURST.HIT_CODEMANU]: { life: 0.35, cap: 48, hit: true, write(e, p, put) {
    put('codemanuImpact', e.x, e.y, e.z, 1.1, 1.1, 0, p, 1, frameOf('codemanu_impact_white', p))
  } },
  [VFX_BURST.HIT_LANTERN]: { life: 0.22, cap: 64, hit: true, write(e, p, put) {
    const s = (0.4 + 0.5 * ease(p * 1.6))
    put('lanternStar', e.x, e.y, e.z, s, s, 0, p, 1 - p, 0)
  } },
  [VFX_BURST.HIT_PIXEL]: { life: 0.45, cap: 48, hit: true, write(e, p, put) {
    put('pixelSpark', e.x, e.y, e.z, 0.9, 0.9, 0, p, 1, frameOf('px_hit_spark_48', p))
  } },
  [VFX_BURST.HIT_CHIBIKO]: { life: 0.35, cap: 16, hit: true, write(e, p, put) {
    const r = 0.4 + 0.6 * ease(p)
    put('chibikoRing', e.x, 0.05, e.z, r, r, 0, p, 1 - p, 0.5)
    const spread = 0.25 * ease(p)
    const baseY = Math.max(0.3, e.y - 0.15) + 0.35 * p
    const s = 0.32 * pop(p)
    for (let i = 0; i < 3; i += 1) {
      const a = i * 2.1
      put('chibikoStar', e.x + Math.cos(a) * spread, baseY, e.z + Math.sin(a) * spread, s, s, 0, p, 1, 0.45)
    }
  } },
  [VFX_BURST.KILL_PUFF]: { life: 0.45, cap: 24, write(e, p, put) {
    const d = (0.16 + 0.52 * ease(p)) * e.s
    const s = 0.54 * (1 - p * 0.8) * e.s
    const y = e.y + (0.35 + 0.25 * p) * e.s
    const o = p < 0.7 ? 1 : (1 - p) / 0.3
    for (let i = 0; i < 5; i += 1) {
      const a = i / 5 * Math.PI * 2 + 0.3
      // 바로 옆에서 쓰러진 좀비의 연기도 로자리 얼굴을 덮지 않는다.
      pushOffRosari(_clear, e.x + Math.cos(a) * d, y, e.z + Math.sin(a) * d, s * 0.42)
      put('killPuff', _clear.x, y, _clear.z, s, s, 0, p, o, 0)
    }
  } },
  [VFX_BURST.PICKUP]: { life: 0.35, cap: 24, write(e, p, put) {
    put('pickupRing', e.x, 0.05, e.z, 1, 1, 0, p, 1, 0)
    const s = 0.4 * pop(p)
    put('pickupTwinkle', e.x, 0.35 + 0.3 * p, e.z, s, s, 0, p, 1, 0.5)
  } },
  [VFX_BURST.HEAL]: { life: 0.8, cap: 4, follow: true, write(e, p, put) {
    const m = 1.6 + 0.4 * ease(p)
    put('healMagic', e.x, 0.05, e.z, m, m, p * 2, p, p < 0.7 ? 1 : (1 - p) / 0.3, 0.5)
    const c = 0.5 + 2.0 * ease(p)
    put('healCircle', e.x, 0.06, e.z, c, c, 0, p, 1 - p, 0.5)
    const s = 0.38 * pop(p)
    for (let i = 0; i < 4; i += 1) {
      const a = i * Math.PI / 2 + 0.4 + p * 2
      put('healStar', e.x + Math.cos(a) * 0.55, 0.2 + 1.4 * p, e.z + Math.sin(a) * 0.55, s, s, 0, p, 1, 0.45)
    }
  } },
  [VFX_BURST.LEVEL_UP]: { life: 0.8, cap: 4, follow: true, write(e, p, put) {
    put('levelRing', e.x, 0.05, e.z, 2.2, 2.2, 0, Math.min(1, p * 1.4), 1, 0)
    // Terry's pick is "빛기둥 + 링 2개": the second ring trails the first.
    if (p >= 0.18) put('levelRing', e.x, 0.055, e.z, 1.5, 1.5, 0, Math.min(1, (p - 0.18) * 1.4), 1, 0)
    put('levelPillar', e.x, 1.05, e.z, 1.2, 2.2, 0, p, 1, 0)
  } },
  [VFX_BURST.HEART_BURST]: { life: 0.55, cap: 6, write(e, p, put) {
    const frame = frameOf('adfx_heart', p)
    const center = 0.75 * e.s
    put('heart', e.x, 0.55 * Math.min(1.4, e.s / 1.6) + 0.1, e.z, center, center, 0, p, 1, frame)
    const d = (0.15 + 0.55 * ease(p)) * e.s
    const small = 0.35 * e.s
    for (let i = 0; i < 5; i += 1) {
      const a = i / 5 * Math.PI * 2 + 0.3
      put('heart', e.x + Math.cos(a) * d, 0.45 + 0.25 * p, e.z + Math.sin(a) * d, small, small, 0, p, 1, frame)
    }
  } },
  [VFX_BURST.SHARK_EXPLOSION]: { life: 0.6, cap: 8, write(e, p, put) {
    // 2026-11-22 Terry "상어미사일 폭발효과 크기 지금의 70퍼센트로": 그림만 0.7배(높이도 같이 내려 바닥에 붙은 채 작아진다).
    // e.s = 실제 피해 반경(그대로) — 피해·반경은 SharkMissile.jsx applyRadialDamage가 정하고 여기서는 바꾸지 않는다.
    const k = (e.s / 1.6) * SHARK_EXPLOSION_VISUAL_SCALE
    put('sharkExplosion', e.x, 0.8 * k, e.z, 2.8 * k, 2.8 * k, 0, p, 1, frameOf('codemanu_explosion', p))
  } },
  [VFX_BURST.STARLINK_IMPACT]: { life: 0.6, cap: 12, write(e, p, put) {
    const k = e.s / 1.6
    put('fireRing', e.x, 0.05, e.z, 3.4 * k, 3.4 * k, 0, Math.min(1, p * 1.2), 1, 0)
    put('fireBlob', e.x, 0.7 * k, e.z, 2.4 * k, 2.4 * k, 0, p, 1, 0)
    put('fireRays', e.x, 0.7 * k, e.z, 3 * k, 3 * k, 0, Math.min(1, p * 1.5), 1, 0)
  } },
  [VFX_BURST.ONIGIRI_TWINKLE]: { life: 0.3, cap: 96, write(e, p, put) {
    const s = 0.28 * (1 - p * 0.8)
    put('onigiriTwinkle', e.x, e.y + Math.sin(e.seed * 2.3) * 0.1, e.z, s, s, 0, p, p < 0.7 ? 1 : (1 - p) / 0.3, 0.5)
  } },
  [VFX_BURST.SPARK]: { life: COMMON_ENEMY_HIT_SPARK.life / 1000, cap: 96, realtime: true, write(e, p, put, putMatrix, studio) {
    const scale = COMMON_ENEMY_HIT_SPARK.baseScale + p * COMMON_ENEMY_HIT_SPARK.growScale
    const opacity = Math.max(0, 1 - p * p) * (0.75 + Math.sin(p * Math.PI) * 0.25)
    const spin = p * (COMMON_ENEMY_HIT_SPARK.life / 1000) * SPARK_SPIN_PER_SEC
    putMatrix('spark', composeAnchoredEffect(_sparkM, studio.sparkRoot, e.x, e.y, e.z, 0, spin, 0, scale), p, opacity, 0)
    writeHitFlash(e, p * (COMMON_ENEMY_HIT_SPARK.life / 1000), put)
  } },
  [VFX_BURST.CRIT_STAR]: { life: COMMON_ENEMY_CRITICAL_HIT_BURST.life / 1000, cap: 48, realtime: true, write(e, p, put, putMatrix, studio) {
    const pulse = Math.sin(p * Math.PI)
    const scale = (COMMON_ENEMY_CRITICAL_HIT_BURST.baseScale + pulse * COMMON_ENEMY_CRITICAL_HIT_BURST.growScale) * e.s
    const opacity = Math.max(0, 1 - p * p) * (0.72 + pulse * 0.28)
    const spin = p * (COMMON_ENEMY_CRITICAL_HIT_BURST.life / 1000) * CRIT_SPIN_PER_SEC
    putMatrix('critStar', composeAnchoredEffect(_sparkM, studio.critRoot, e.x, e.y, e.z, CRIT_TILT_X, 0, spin, scale), p, opacity, 0)
  } },
})

function createPieceLayer(def, index) {
  const material = def.make()
  const geometry = def.geometry ? def.geometry() : new THREE.PlaneGeometry(1, 1)
  const data = new THREE.InstancedBufferAttribute(new Float32Array(def.cap * 4), 4)
  data.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('iData', data)
  const mesh = new THREE.InstancedMesh(geometry, material, def.cap)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.renderOrder = def.renderOrder ?? 20 + index
  mesh.name = `vfx-burst-${def.key}`
  mesh.userData.studioNonFocusable = true
  mesh.userData.studioNonTunable = true
  return { key: def.key, cap: def.cap, ground: !!def.ground, mesh3d: !!def.mesh3d, mesh, material, geometry, matrix: mesh.instanceMatrix.array, data: data.array, dataAttr: data, n: 0, lastN: 0, baseColor: material.color?.clone?.() ?? null }
}

function createKindPool(cap) {
  return { cap, head: 0, active: new Uint8Array(cap), t0: new Float32Array(cap), x: new Float32Array(cap), y: new Float32Array(cap), z: new Float32Array(cap), s: new Float32Array(cap), seed: new Float32Array(cap) }
}

// Creates the whole layer state (no React). Exposed for tests and the Graphics Studio-free preview page.
export function createBurstVfxSystem() {
  const layers = BURST_PIECE_LAYERS.map(createPieceLayer)
  const byKey = {}
  for (const layer of layers) byKey[layer.key] = layer
  const pools = new Array(VFX_BURST_KIND_COUNT).fill(null)
  for (const [kind, def] of Object.entries(BURST_KINDS)) pools[kind] = createKindPool(def.cap)
  const reeboMaterials = layers.map((l) => l.material).filter((m) => m.uniforms?.uTime)
  // Studio root tuning for the pooled spark / critical star (identity until a tuning exists).
  const studio = { sparkRoot: new THREE.Matrix4(), critRoot: new THREE.Matrix4() }
  const group = new THREE.Group()
  group.name = 'burst-vfx-layer'
  for (const layer of layers) group.add(layer.mesh)

  const state = { time: 0, realTime: 0, seedCounter: 0, steps: 0 }
  const effect = { x: 0, y: 0, z: 0, s: 1, seed: 0 }

  // put(): write one instance into the named piece layer (column-major instance matrix + iData).
  const put = (key, x, y, z, sx, sy, rotZ, d0, d1, d2) => {
    const layer = byKey[key]
    if (!layer || layer.n >= layer.cap) return
    const o = layer.n * 16
    const te = layer.matrix
    if (layer.ground) {
      // T * Rx(-PI/2) * Rz(rotZ) * S(sx, sy, 1)
      const c = Math.cos(rotZ)
      const s = Math.sin(rotZ)
      te[o] = c * sx; te[o + 1] = 0; te[o + 2] = -s * sx; te[o + 3] = 0
      te[o + 4] = -s * sy; te[o + 5] = 0; te[o + 6] = -c * sy; te[o + 7] = 0
      te[o + 8] = 0; te[o + 9] = 1; te[o + 10] = 0; te[o + 11] = 0
    } else {
      te[o] = sx; te[o + 1] = 0; te[o + 2] = 0; te[o + 3] = 0
      te[o + 4] = 0; te[o + 5] = sy; te[o + 6] = 0; te[o + 7] = 0
      te[o + 8] = 0; te[o + 9] = 0; te[o + 10] = 1; te[o + 11] = 0
    }
    te[o + 12] = x; te[o + 13] = y; te[o + 14] = z; te[o + 15] = 1
    const d = layer.data
    const k = layer.n * 4
    d[k] = d0; d[k + 1] = d1; d[k + 2] = d2; d[k + 3] = effect.seed
    layer.n += 1
  }

  // putMatrix(): write one instance with a full matrix (3D mesh layers: spark, critStar).
  const putMatrix = (key, matrix, d0, d1, d2) => {
    const layer = byKey[key]
    if (!layer || layer.n >= layer.cap) return
    matrix.toArray(layer.matrix, layer.n * 16)
    const d = layer.data
    const k = layer.n * 4
    d[k] = d0; d[k + 1] = d1; d[k + 2] = d2; d[k + 3] = effect.seed
    layer.n += 1
  }

  const spawn = (kind, x, y, z, scale) => {
    const pool = pools[kind]
    if (!pool) return
    const slot = pool.head
    pool.head = (slot + 1) % pool.cap
    pool.active[slot] = 1
    pool.t0[slot] = BURST_KINDS[kind].realtime ? state.realTime : state.time
    pool.x[slot] = x; pool.y[slot] = y; pool.z[slot] = z; pool.s[slot] = scale
    state.seedCounter = (state.seedCounter + 1) % 997
    pool.seed[slot] = (state.seedCounter * 7.31) % 10
  }

  // playing = false (pause, level-up, hit-stop): the game clock stands still and every effect holds its pose, except
  // `realtime` kinds (the hit spark / critical star), which kept animating on the wall clock as VFXLayer mounts.
  function step(delta, playing = true) {
    const dt = Math.min(0.1, Math.max(0, delta))
    if (playing) state.time += dt
    state.realTime += dt
    state.steps += 1
    drainVfxBursts(spawn)
    for (const layer of layers) layer.n = 0
    for (let kind = 1; kind < VFX_BURST_KIND_COUNT; kind += 1) {
      const pool = pools[kind]
      if (!pool) continue
      const def = BURST_KINDS[kind]
      for (let i = 0; i < pool.cap; i += 1) {
        if (!pool.active[i]) continue
        const now = def.realtime ? state.realTime : state.time
        const p = (now - pool.t0[i]) / def.life
        // 타격 바탕 별(HIT_POP.life)이 무기별 그림보다 조금 오래 남는다.
        if (p >= 1 && !(def.hit && state.time - pool.t0[i] < HIT_POP.life)) { pool.active[i] = 0; continue }
        effect.x = def.follow ? playerPos.x : pool.x[i]
        effect.y = pool.y[i]
        effect.z = def.follow ? playerPos.z : pool.z[i]
        effect.s = pool.s[i]
        if (def.hit) {
          pushOffRosari(_clear, effect.x, effect.y, effect.z, HIT_CLEAR_RADIUS)
          effect.x = _clear.x; effect.z = _clear.z
        }
        effect.seed = pool.seed[i]
        if (def.hit) writeHitPop(effect, state.time - pool.t0[i], put)
        if (p < 1) def.write(effect, p, put, putMatrix, studio)
      }
    }
    for (const material of reeboMaterials) material.uniforms.uTime.value = state.time
    for (const layer of layers) {
      // 빈 층(25개 안팎)은 렌더 목록에서 뺀다 — count 0이어도 three는 프로그램·유니폼·텍스처를 매 프레임 묶는다.
      // 첫 프레임들은 보이는 채로 두어 텍스처가 판 시작 때 올라가게 한다.
      layer.mesh.visible = layer.n > 0 || state.steps <= 2
      if (layer.n === 0 && layer.lastN === 0) continue
      layer.mesh.count = layer.n
      markInstanceUpload(layer.mesh.instanceMatrix, layer.n, 16)
      markInstanceUpload(layer.dataAttr, layer.n, 4)
      layer.lastN = layer.n
    }
  }

  // Studio runtime tunings → root matrices and tuned colours (applyStudioTuning's colour kernel), same as the old mounts.
  function applyStudioTunings(tunings) {
    composeStudioRootMatrix(studio.sparkRoot, studioTuningFor(tunings, SPARK_ITEM_ID))
    composeStudioRootMatrix(studio.critRoot, studioTuningFor(tunings, CRIT_STAR_ITEM_ID))
    const spark = byKey.spark; const crit = byKey.critStar
    tuneStudioColorInto(spark.material.color, spark.baseColor, studioTuningFor(tunings, SPARK_ITEM_ID))
    tuneStudioColorInto(crit.material.color, crit.baseColor, studioTuningFor(tunings, CRIT_STAR_ITEM_ID))
    // A part/group tuning moves single meshes of the old tree, which a pool cannot do: keep the old mount meanwhile.
    const pooled = !hasStudioPartTunings(tunings, [SPARK_ITEM_ID, CRIT_STAR_ITEM_ID])
    setPooledEnemyHitVfx(pooled)
    return pooled
  }

  function reset() {
    clearVfxBursts()
    for (const pool of pools) if (pool) pool.active.fill(0)
    for (const layer of layers) { layer.n = 0; layer.lastN = 0; layer.mesh.count = 0 }
  }

  function dispose() {
    for (const layer of layers) { layer.geometry.dispose(); layer.material.dispose() }
  }

  function activeCount(kind) {
    const pool = pools[kind]
    if (!pool) return 0
    let n = 0
    for (let i = 0; i < pool.cap; i += 1) n += pool.active[i]
    return n
  }

  return { group, layers, step, reset, dispose, activeCount, applyStudioTunings, studio }
}

// 진입 예열(lib/runtimePrewarm.js): 타격 섬광 재질은 이 층과 함께 진입 때 만들어지지만, 같은 프로그램의 숨긴 스텁을
// 등록해 둬 판 도중 컴파일이 없음을 등록부가 보장한다(모든 스테이지 — 모든 무기가 좀비를 때린다).
registerPrewarm({
  key: 'vfx-hit-flash',
  when: { always: true },
  create: () => createMaterialStubs('hit-flash', [createHitFlashMaterial], { instanced: true }),
  source: 'components/BurstVfxLayer.jsx',
})

export default function BurstVfxLayer() {
  const system = useMemo(() => createBurstVfxSystem(), [])
  const gameKey = useGameStore((s) => s.gameKey)

  useEffect(() => () => system.dispose(), [system])
  useEffect(() => { system.reset() }, [system, gameKey])
  const studioWatch = useMemo(() => ({ current: null }), [])
  useEffect(() => {
    studioWatch.current = watchStudioTunings((tunings) => system.applyStudioTunings(tunings))
    return () => { studioWatch.current?.dispose(); studioWatch.current = null; setPooledEnemyHitVfx(false) }
  }, [system, studioWatch])

  // Level-up moment: the player's level rises within the same run.
  useEffect(() => useGameStore.subscribe((state, prev) => {
    if (state.gameKey !== prev.gameKey) return
    if ((state.player?.level ?? 0) > (prev.player?.level ?? 0)) {
      spawnVfxBurst(VFX_BURST.LEVEL_UP, playerPos.x, 0, playerPos.z, 1)
    }
  }), [])

  // Effects freeze with the game (pause / level-up modal) and resume with it, like the gameplay they mark.
  useFrame((_, delta) => {
    studioWatch.current?.check()
    system.step(delta, useGameStore.getState().phase === 'playing')
  })

  return <primitive object={system.group} />
}
