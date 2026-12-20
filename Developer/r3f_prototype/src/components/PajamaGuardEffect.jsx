// 곰돌이 잠옷이 마틸다 즉사를 막은 순간의 발동 연출 (Terry 2026-11-29 "마틸다와 접촉하는 순간 화면이 잠깐 멈추면서
// 잠옷 효과 발현. 효과를 넣어.").
//
// 시작 신호: useGameStore.killPlayer가 막을 때 올리는 pajamaGuardToken + 막은 순간의 실시간 pajamaGuardAtMs
// (performance.now). 판정이 히트스톱(phase 'paused', pauseSource 'hitstop', lib/pajamaGuard.js PAJAMA_HITSTOP_MS)
// 중에도 연출이 돌아야 하므로 usePlayingFrame(게임 시간)이 아니라 실시간 시계로 돈다.
//
// 순서(실시간 ms, 0 = 막은 순간):
//   0~       분홍 거품 방패가 터지듯 커지고(툰 3단 프레넬), 로사리 뒤로 곰돌이(잠옷 후드 곰귀) 실루엣이 퐁 튀어나오고,
//            하트·별이 사방으로 튀고, 바닥에 분홍 링 충격파가 밖으로 번진다(마틸다를 밀어내는 힘의 예고).
//   0~1000   "잠옷이 지켜줬다!"(ko/en/ja, outfit.pajama.guard) 글자.
//   ~500~    방패가 로사리 몸을 감싸는 옅은 분홍 테두리 맥동으로 줄어들어, 보호 끝(히트스톱 + PAJAMA_GUARD_MS)에 사라진다.
//
// 비용: 메시 5개(거품, 곰돌이, 하트·별 인스턴스 1개, 바닥 링, 글자). 평소엔 그룹이 visible=false라 드로콜 0,
// 발동 직후 최대 5, 0.95초 뒤부터는 거품 테두리 1개. 지오메트리·재질·텍스처는 마운트 때 한 번만 만들고 매 프레임
// 할당이 없다. three r164 compile은 숨은 메시도 traverse하므로 스테이지 진입 예열에 셰이더가 함께 컴파일된다.
// 효과에는 어두운 외곽선을 쓰지 않는다(Terry 2026-11-15 규칙) — 테두리는 흰색·분홍뿐이다. 카메라 줌은 건드리지 않는다.
// 로사리 모델·재질은 건드리지 않는다(Studio 정본). 맥동은 로사리를 감싸는 별도 껍질이다.
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { playerPos } from '../lib/refs.js'
import { useGameStore } from '../store/useGameStore.js'
import { PAJAMA_GUARD_MS, PAJAMA_GUARD_TEXT_MS, PAJAMA_HITSTOP_MS } from '../lib/pajamaGuard.js'
import { createBinbunShellMaterial, createReeboMaterial } from '../lib/vfxShaders.js'
import { t } from '../lib/i18n.js'

// 잠옷 색(outfitCatalog 곰돌이 잠옷): 분홍 몸판 + 곰귀 후드.
export const PAJAMA_PINK = '#ffbfd2'
export const PAJAMA_BEAR = '#f2c99a'

const HITSTOP_MS = Number.isFinite(PAJAMA_HITSTOP_MS) ? PAJAMA_HITSTOP_MS : 200
// 전체 연출 길이 = 정지 + 보호 시간(정지 동안 게임 시간이 멈추므로 보호는 정지가 풀린 뒤부터 센다).
export const PAJAMA_FX_TOTAL_MS = HITSTOP_MS + PAJAMA_GUARD_MS
export const PAJAMA_FX_BEAR_MS = 720
export const PAJAMA_FX_PARTICLE_MS = 950
export const PAJAMA_FX_RING_MS = 650
export const PAJAMA_FX_SHIMMER_FROM_MS = 420
const SHIMMER_BLEND_MS = 180

const SHELL_CENTER_Y = 0.34
const SHELL_RADIUS_XZ = 0.44
const SHELL_RADIUS_Y = 0.52
const SHIMMER_SCALE = 0.9
const BEAR_WORLD = 1.15
const BEAR_CENTER_Y = 0.62
const BEAR_BACK = 0.4
const RING_MAX_DIAMETER = 4.2
const TEXT_WORLD_H = 1.05
const TEXT_Y = 1.55
const HEART_COUNT = 10
const STAR_COUNT = 10
const PARTICLE_COUNT = HEART_COUNT + STAR_COUNT

const TEXT_CANVAS_W = 384
const TEXT_CANVAS_H = 192
const BEAR_CANVAS = 256
const ATLAS_CELL = 128

const clamp01 = (x) => Math.min(1, Math.max(0, x))

function makeCanvas(w, h, createCanvas) {
  if (createCanvas) return createCanvas(w, h)
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas
}

function context2d(canvas) {
  try { return canvas?.getContext?.('2d') ?? null } catch { return null }
}

function heartPath(ctx, cx, cy, size) {
  ctx.beginPath()
  ctx.moveTo(cx, cy + size * 0.35)
  ctx.bezierCurveTo(cx - size * 0.9, cy - size * 0.2, cx - size * 0.45, cy - size * 0.85, cx, cy - size * 0.38)
  ctx.bezierCurveTo(cx + size * 0.45, cy - size * 0.85, cx + size * 0.9, cy - size * 0.2, cx, cy + size * 0.35)
  ctx.closePath()
}

function starPath(ctx, cx, cy, outer, inner) {
  ctx.beginPath()
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outer : inner
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const x = cx + Math.cos(a) * r
    const y = cy + Math.sin(a) * r
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
}

// 글자: 흰 글씨 + 분홍 테두리(어두운 외곽선 금지). 막는 순간 현재 언어로 다시 그린다.
export function drawPajamaGuardCanvas(canvas, label) {
  const ctx = context2d(canvas)
  if (!ctx) return
  ctx.clearRect(0, 0, TEXT_CANVAS_W, TEXT_CANVAS_H)
  ctx.lineJoin = 'round'
  heartPath(ctx, TEXT_CANVAS_W / 2, 52, 50)
  ctx.fillStyle = '#ff7eb6'
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 7
  ctx.fill()
  ctx.stroke()
  const fontPx = 54
  ctx.font = `900 ${fontPx}px "Arial Black", Arial, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.strokeStyle = '#ff5fa2'
  ctx.lineWidth = fontPx * 0.32
  ctx.strokeText(label, TEXT_CANVAS_W / 2, 138, TEXT_CANVAS_W - 20)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(label, TEXT_CANVAS_W / 2, 138, TEXT_CANVAS_W - 20)
}

// 곰돌이 실루엣: 잠옷 후드 곰 얼굴(곰귀 + 분홍 귀 안쪽 + 주둥이). 툰 2단(밝은 면 / 아래 그늘), 흰 테두리.
export function drawPajamaBearCanvas(canvas) {
  const ctx = context2d(canvas)
  if (!ctx) return
  const S = BEAR_CANVAS
  const c = S / 2
  ctx.clearRect(0, 0, S, S)
  ctx.lineJoin = 'round'
  const head = () => {
    ctx.beginPath()
    ctx.arc(c - 66, c - 58, 38, 0, Math.PI * 2)
    ctx.moveTo(c + 104, c - 58)
    ctx.arc(c + 66, c - 58, 38, 0, Math.PI * 2)
    ctx.moveTo(c + 92, c + 14)
    ctx.ellipse(c, c + 14, 92, 84, 0, 0, Math.PI * 2)
  }
  // 흰 후광 테두리
  head()
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 14
  ctx.stroke()
  ctx.fillStyle = PAJAMA_BEAR
  ctx.fill()
  // 툰 그늘(아래쪽 한 단)
  ctx.save()
  head()
  ctx.clip()
  ctx.fillStyle = '#e0ad7d'
  ctx.beginPath()
  ctx.ellipse(c + 10, c + 92, 120, 58, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  // 귀 안쪽(잠옷 분홍)
  ctx.fillStyle = PAJAMA_PINK
  ctx.beginPath()
  ctx.arc(c - 66, c - 58, 20, 0, Math.PI * 2)
  ctx.arc(c + 66, c - 58, 20, 0, Math.PI * 2)
  ctx.fill()
  // 볼 터치
  ctx.fillStyle = '#ff9fc0'
  ctx.beginPath()
  ctx.ellipse(c - 52, c + 36, 15, 10, 0, 0, Math.PI * 2)
  ctx.ellipse(c + 52, c + 36, 15, 10, 0, 0, Math.PI * 2)
  ctx.fill()
  // 주둥이
  ctx.fillStyle = '#fff1df'
  ctx.beginPath()
  ctx.ellipse(c, c + 42, 34, 26, 0, 0, Math.PI * 2)
  ctx.fill()
  // 눈·코(갈색 점, 외곽선 아님)
  ctx.fillStyle = '#6b3f2f'
  ctx.beginPath()
  ctx.ellipse(c - 32, c + 6, 9, 11, 0, 0, Math.PI * 2)
  ctx.ellipse(c + 32, c + 6, 9, 11, 0, 0, Math.PI * 2)
  ctx.ellipse(c, c + 32, 11, 8, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(c - 29, c + 2, 3.5, 0, Math.PI * 2)
  ctx.arc(c + 35, c + 2, 3.5, 0, Math.PI * 2)
  ctx.fill()
}

// 파티클 아틀라스: 왼칸 하트(진분홍 + 하이라이트), 오른칸 별(크림 + 분홍 테두리).
export function drawPajamaParticleAtlas(canvas) {
  const ctx = context2d(canvas)
  if (!ctx) return
  const C = ATLAS_CELL
  ctx.clearRect(0, 0, C * 2, C)
  ctx.lineJoin = 'round'
  heartPath(ctx, C / 2, C / 2 + 8, 92)
  ctx.fillStyle = '#ff6fae'
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 10
  ctx.stroke()
  ctx.fill()
  ctx.fillStyle = '#ffd1e6'
  ctx.beginPath()
  ctx.ellipse(C / 2 - 20, C / 2 - 14, 10, 7, -0.6, 0, Math.PI * 2)
  ctx.fill()
  starPath(ctx, C * 1.5, C / 2 + 4, 54, 24)
  ctx.fillStyle = '#fff4b8'
  ctx.strokeStyle = '#ff8fc0'
  ctx.lineWidth = 9
  ctx.stroke()
  ctx.fill()
}

// 하트·별 인스턴스: PARTICLE_VS(빌보드, 궤적은 셰이더), vData.z = 아틀라스 칸(0 하트, 1 별), vData.y = 불투명도.
const PARTICLE_FS = /* glsl */`
uniform sampler2D map;
varying vec2 vUv;
varying vec4 vData;
void main() {
  vec4 t = texture2D(map, vec2((vUv.x + vData.z) * 0.5, vUv.y));
  float a = t.a * vData.y;
  if (a < 0.01) discard;
  gl_FragColor = vec4(t.rgb, a);
}
`

// opt #29 (2026-12-20): the hearts/stars move in the vertex shader. The CPU used to rewrite 20 matrices + data every
// frame (writeParticles); now the fixed trajectory table is uploaded once (iTraj = angle, dist, up, size;
// iData = index, -, kind, delay) and each frame only sets uT (particle progress) and uOrigin. Same formulas as the old
// writeParticles, line for line; billboard sizing as VFX_QUAD_VS BILLBOARD with the instance scale s.
const PARTICLE_VS = /* glsl */`
attribute vec4 iTraj;
attribute vec4 iData;
uniform float uT;
uniform vec3 uOrigin;
varying vec2 vUv;
varying vec4 vData;
void main() {
  vUv = uv;
  float delay = iData.w;
  float kind = iData.z;
  float local = clamp((uT - delay) / (1.0 - delay), 0.0, 1.0);
  float r = 0.18 + iTraj.y * (1.0 - pow(1.0 - local, 3.0));
  float y = 0.4 + iTraj.z * local - 0.6 * local * local;
  float s = iTraj.w * min(1.0, local * 7.0) * (1.0 - 0.35 * local) * (kind > 0.5 ? 0.85 + 0.25 * abs(sin(local * 18.0 + iData.x)) : 1.0);
  vec4 c = modelViewMatrix * vec4(uOrigin.x + cos(iTraj.x) * r, max(0.08, y), uOrigin.z + sin(iTraj.x) * r, 1.0);
  c.xy += position.xy * s * vec2(length(modelViewMatrix[0].xyz), length(modelViewMatrix[1].xyz));
  gl_Position = projectionMatrix * c;
  vData = vec4(local, local < 0.62 ? 1.0 : max(0.0, 1.0 - (local - 0.62) / 0.38), kind, 0.0);
}
`

// 파티클 고정 궤적(시드 고정, 런타임 난수·할당 없음): 방향 각, 위 속도, 거리, 크기.
function buildParticleTable() {
  const n = PARTICLE_COUNT
  const table = { angle: new Float32Array(n), dist: new Float32Array(n), up: new Float32Array(n), size: new Float32Array(n), kind: new Float32Array(n), delay: new Float32Array(n) }
  for (let i = 0; i < n; i += 1) {
    const heart = i < HEART_COUNT
    const k = heart ? i : i - HEART_COUNT
    const count = heart ? HEART_COUNT : STAR_COUNT
    const jitter = Math.sin((i + 1) * 12.9898) * 0.5
    table.angle[i] = (k / count) * Math.PI * 2 + (heart ? 0 : Math.PI / count) + jitter * 0.35
    table.dist[i] = (heart ? 0.62 : 0.8) + Math.abs(Math.sin((i + 3) * 7.13)) * 0.35
    table.up[i] = (heart ? 0.75 : 0.5) + Math.abs(Math.sin((i + 5) * 3.71)) * 0.45
    table.size[i] = heart ? 0.2 + Math.abs(jitter) * 0.07 : 0.15 + Math.abs(jitter) * 0.06
    table.kind[i] = heart ? 0 : 1
    table.delay[i] = (i % 4) * 0.03
  }
  return table
}

// 순수 프레임 계산(실시간 경과 ms). out 객체를 채워 쓰고 새 객체를 만들지 않는다.
export function createPajamaFxFrame() {
  return { visible: false, shellVisible: false, shellScale: 0, shellDecay: 1, bearVisible: false, bearScale: 0, bearOpacity: 0, ringVisible: false, ringProgress: 0, ringOpacity: 0, particlesVisible: false, particleT: 0, textVisible: false, textScale: 1, textRise: 0, textOpacity: 0 }
}

export function computePajamaFxFrame(elapsedMs, out = createPajamaFxFrame()) {
  const e = Math.max(0, elapsedMs)
  out.visible = e < PAJAMA_FX_TOTAL_MS

  // 거품 방패: 0.2→1.18(110ms)→1.0(220ms), 420ms부터 로사리를 감싸는 옅은 테두리 맥동으로 줄어 끝에 사라진다.
  out.shellVisible = out.visible
  const pop = e < 110 ? 0.2 + (e / 110) * 0.98 : e < 220 ? 1.18 - ((e - 110) / 110) * 0.18 : 1
  const blend = clamp01((e - PAJAMA_FX_SHIMMER_FROM_MS) / SHIMMER_BLEND_MS)
  out.shellScale = pop * (1 - blend * (1 - SHIMMER_SCALE))
  const life = clamp01((e - PAJAMA_FX_SHIMMER_FROM_MS) / Math.max(1, PAJAMA_FX_TOTAL_MS - PAJAMA_FX_SHIMMER_FROM_MS))
  const pulse = 0.5 + 0.5 * Math.sin((e / 1000) * Math.PI * 2 * 3.2)
  const shimmerDecay = 1 - (0.62 + 0.24 * pulse) * (1 - life)
  out.shellDecay = blend === 0 ? 0 : blend * shimmerDecay

  // 곰돌이: 0.35→1.15(140ms)→1.0(220ms), 380ms부터 사라짐.
  out.bearVisible = e < PAJAMA_FX_BEAR_MS
  out.bearScale = e < 140 ? 0.35 + (e / 140) * 0.8 : e < 220 ? 1.15 - ((e - 140) / 80) * 0.15 : 1 + ((e - 220) / PAJAMA_FX_BEAR_MS) * 0.08
  out.bearOpacity = e < 380 ? 0.85 : Math.max(0, 0.85 * (1 - (e - 380) / (PAJAMA_FX_BEAR_MS - 380)))

  out.ringVisible = e < PAJAMA_FX_RING_MS
  out.ringProgress = clamp01(e / PAJAMA_FX_RING_MS)
  out.ringOpacity = out.ringProgress < 0.6 ? 1 : Math.max(0, 1 - (out.ringProgress - 0.6) / 0.4)

  out.particlesVisible = e < PAJAMA_FX_PARTICLE_MS
  out.particleT = clamp01(e / PAJAMA_FX_PARTICLE_MS)

  const p = clamp01(e / PAJAMA_GUARD_TEXT_MS)
  out.textVisible = e < PAJAMA_GUARD_TEXT_MS
  out.textScale = p < 0.12 ? 0.6 + (p / 0.12) * 0.55 : p < 0.22 ? 1.15 - ((p - 0.12) / 0.1) * 0.15 : 1
  out.textRise = 0.2 * p
  out.textOpacity = p < 0.7 ? 1 : Math.max(0, 1 - (p - 0.7) / 0.3)
  return out
}

// 옛 이름 호환(글자만).
export function computePajamaGuardFrame(elapsedMs) {
  const f = computePajamaFxFrame(elapsedMs)
  return { visible: f.textVisible, scale: f.textScale, rise: f.textRise, opacity: f.textOpacity }
}

const NO_USER_DATA = Object.freeze({ studioNonFocusable: true, studioNonTunable: true })

// React 밖 시스템(테스트·미리보기용). step(nowMs, camera, storeState) 한 번이 한 프레임이다.
export function createPajamaGuardFx({ createCanvas = null, label = () => t('outfit.pajama.guard') } = {}) {
  const textCanvas = makeCanvas(TEXT_CANVAS_W, TEXT_CANVAS_H, createCanvas)
  const bearCanvas = makeCanvas(BEAR_CANVAS, BEAR_CANVAS, createCanvas)
  const atlasCanvas = makeCanvas(ATLAS_CELL * 2, ATLAS_CELL, createCanvas)
  drawPajamaBearCanvas(bearCanvas)
  drawPajamaParticleAtlas(atlasCanvas)

  const canvasTexture = (canvas) => {
    const texture = canvas ? new THREE.CanvasTexture(canvas) : new THREE.Texture()
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }
  const textTexture = canvasTexture(textCanvas)
  const bearTexture = canvasTexture(bearCanvas)
  const atlasTexture = canvasTexture(atlasCanvas)

  const group = new THREE.Group()
  group.name = 'pajama-guard-fx'
  group.visible = false
  group.userData = { ...NO_USER_DATA }

  const shellGeometry = new THREE.SphereGeometry(1, 32, 20)
  const shellMaterial = createBinbunShellMaterial({ primary: 0xffe6f0, secondary: 0xff8cbe })
  const shell = new THREE.Mesh(shellGeometry, shellMaterial)
  shell.name = 'pajama-guard-bubble'
  shell.renderOrder = 30

  const quad = new THREE.PlaneGeometry(1, 1)
  const bearMaterial = new THREE.MeshBasicMaterial({ map: bearTexture, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
  const bear = new THREE.Mesh(quad, bearMaterial)
  bear.name = 'pajama-guard-bear'
  bear.renderOrder = 29

  const ringMaterial = createReeboMaterial('ring', { core: 0xffffff, mid: 0xffbfd2, edge: 0xff7eb6, u: { r0: 0.08, r1: 0.9, w0: 0.16, w1: 0.02, breakup: 0.25 }, billboard: false })
  ringMaterial.uniforms.uData.value.set(0, 1, 0, 4.2)
  const ring = new THREE.Mesh(quad, ringMaterial)
  ring.name = 'pajama-guard-ring'
  ring.rotation.x = -Math.PI / 2
  ring.renderOrder = 28

  const table = buildParticleTable()
  const particleGeometry = new THREE.PlaneGeometry(1, 1)
  const traj = new Float32Array(PARTICLE_COUNT * 4)
  const tdata = new Float32Array(PARTICLE_COUNT * 4)
  for (let i = 0; i < PARTICLE_COUNT; i += 1) {
    traj.set([table.angle[i], table.dist[i], table.up[i], table.size[i]], i * 4)
    tdata.set([i, 0, table.kind[i], table.delay[i]], i * 4)
  }
  particleGeometry.setAttribute('iTraj', new THREE.InstancedBufferAttribute(traj, 4))
  const particleData = new THREE.InstancedBufferAttribute(tdata, 4)
  particleGeometry.setAttribute('iData', particleData)
  const particleMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    blending: THREE.NormalBlending,
    uniforms: { map: { value: atlasTexture }, uT: { value: 0 }, uOrigin: { value: new THREE.Vector3() } },
    vertexShader: PARTICLE_VS,
    fragmentShader: PARTICLE_FS,
  })
  const particles = new THREE.InstancedMesh(particleGeometry, particleMaterial, PARTICLE_COUNT) // instance matrices stay identity
  particles.name = 'pajama-guard-hearts-stars'
  particles.count = 0
  particles.frustumCulled = false
  particles.renderOrder = 1000

  const textGeometry = new THREE.PlaneGeometry(TEXT_WORLD_H * (TEXT_CANVAS_W / TEXT_CANVAS_H), TEXT_WORLD_H)
  const textMaterial = new THREE.MeshBasicMaterial({ map: textTexture, transparent: true, opacity: 0, depthWrite: false, depthTest: false, toneMapped: false })
  const text = new THREE.Mesh(textGeometry, textMaterial)
  text.name = 'pajama-guard-text'
  text.renderOrder = 1001

  for (const mesh of [shell, bear, ring, particles, text]) {
    mesh.frustumCulled = false
    mesh.userData = { ...NO_USER_DATA }
    mesh.visible = false
    group.add(mesh)
  }

  const frame = createPajamaFxFrame()
  const forward = new THREE.Vector3()
  const origin = new THREE.Vector3()
  const state = { active: false, startMs: 0, seenToken: null }

  function start(nowMs, atMs) {
    state.active = true
    state.startMs = Number.isFinite(atMs) && atMs > 0 && atMs <= nowMs && nowMs - atMs < PAJAMA_FX_TOTAL_MS ? atMs : nowMs
    origin.set(playerPos.x, 0, playerPos.z)
    drawPajamaGuardCanvas(textCanvas, label())
    textTexture.needsUpdate = true
  }

  function writeParticles(pt) {
    particleMaterial.uniforms.uT.value = pt
    particleMaterial.uniforms.uOrigin.value.copy(origin)
    particles.count = PARTICLE_COUNT
  }

  function hideAll() {
    group.visible = false
    shell.visible = false
    bear.visible = false
    ring.visible = false
    particles.visible = false
    particles.count = 0
    text.visible = false
  }

  // nowMs: 실시간(performance.now). storeState: { pajamaGuardToken, pajamaGuardAtMs }.
  function step(nowMs, camera, storeState) {
    const token = storeState?.pajamaGuardToken ?? 0
    if (state.seenToken === null) state.seenToken = token // 마운트 전에 있던 발동은 다시 틀지 않는다.
    else if (token !== state.seenToken) {
      state.seenToken = token
      if (token > 0) start(nowMs, storeState?.pajamaGuardAtMs)
    }
    if (!state.active) {
      if (group.visible) hideAll()
      return false
    }
    computePajamaFxFrame(nowMs - state.startMs, frame)
    if (!frame.visible) {
      state.active = false
      hideAll()
      return false
    }
    group.visible = true
    const px = playerPos.x
    const pz = playerPos.z

    shell.visible = frame.shellVisible && frame.shellDecay < 0.999
    if (shell.visible) {
      shell.position.set(px, SHELL_CENTER_Y, pz)
      shell.scale.set(SHELL_RADIUS_XZ * frame.shellScale, SHELL_RADIUS_Y * frame.shellScale, SHELL_RADIUS_XZ * frame.shellScale)
      shellMaterial.uniforms.decay.value = frame.shellDecay
    }

    bear.visible = frame.bearVisible && frame.bearOpacity > 0.004
    if (bear.visible && camera) {
      camera.getWorldDirection(forward)
      forward.y = 0
      if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1)
      else forward.normalize()
      bear.position.set(px + forward.x * BEAR_BACK, BEAR_CENTER_Y, pz + forward.z * BEAR_BACK)
      bear.quaternion.copy(camera.quaternion)
      bear.scale.setScalar(BEAR_WORLD * frame.bearScale)
      bearMaterial.opacity = frame.bearOpacity
    }

    ring.visible = frame.ringVisible
    if (ring.visible) {
      ring.position.set(origin.x, 0.05, origin.z)
      ring.scale.set(RING_MAX_DIAMETER, RING_MAX_DIAMETER, 1)
      ringMaterial.uniforms.uData.value.x = frame.ringProgress
      ringMaterial.uniforms.uData.value.y = frame.ringOpacity
    }

    particles.visible = frame.particlesVisible
    if (particles.visible) writeParticles(frame.particleT)
    else particles.count = 0

    text.visible = frame.textVisible
    if (text.visible && camera) {
      text.position.set(px, TEXT_Y + frame.textRise, pz)
      text.quaternion.copy(camera.quaternion)
      text.scale.setScalar(frame.textScale)
      textMaterial.opacity = frame.textOpacity
    }
    return true
  }

  function drawCalls() {
    if (!group.visible) return 0
    let n = 0
    for (const mesh of [shell, bear, ring, text]) if (mesh.visible) n += 1
    if (particles.visible && particles.count > 0) n += 1
    return n
  }

  function dispose() {
    for (const res of [shellGeometry, shellMaterial, quad, bearMaterial, ringMaterial, particleGeometry, particleMaterial, textGeometry, textMaterial, textTexture, bearTexture, atlasTexture]) res.dispose()
  }

  return { group, step, drawCalls, dispose, meshes: { shell, bear, ring, particles, text }, state }
}

const realNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

export default function PajamaGuardEffect() {
  const fx = useMemo(() => createPajamaGuardFx(), [])
  useEffect(() => () => fx.dispose(), [fx])
  // 실시간 시계: 히트스톱(phase 'paused') 중에도 돈다. 평소엔 토큰 비교 한 번으로 끝난다.
  useFrame(({ camera }) => {
    fx.step(realNow(), camera, useGameStore.getState())
  })
  return <primitive object={fx.group} />
}
