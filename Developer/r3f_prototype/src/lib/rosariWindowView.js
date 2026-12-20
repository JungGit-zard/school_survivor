// Rosari's room: the live window view, the window's light on the bed, and the best-score card on the
// record shelf. All three share ONE canvas texture (an atlas) and ONE mesh, so they cost one draw call.
// The atlas is repainted only when the sky phase / season / score changes (checked every 30 s), never
// per frame. Snow and the Santa sleigh are a second small canvas, animated at ~12 fps and mounted only
// while their season is on (snow until Feb 20, Santa until Dec 25 — the title snow / Santa zombie dates).
import * as THREE from 'three'
import { ROSARI_ROOM_FURNITURE as F, ROSARI_ROOM_SHELL as SHELL } from './rosariRoom.js'
import { ROSARI_SCORE_CARD } from './rosariBedroomMesh.js'

const ATLAS = 512
// Atlas regions in canvas pixels [x, y, w, h] (y down).
export const ROSARI_DECOR_REGIONS = Object.freeze({
  sky: Object.freeze([0, 0, 512, 358]),
  score: Object.freeze([0, 384, 256, 128]),
  light: Object.freeze([272, 384, 240, 128]),
})
export const ROSARI_WINDOW_GLASS = Object.freeze({ x: F.window.x, y: F.window.y, z: SHELL.backZ + 0.009, width: 1.2, height: 0.84 })

const HILLS = Object.freeze({ day: '#9ad47f', evening: '#7d6aa3', night: '#262a63', dawn: '#8d9ed8' })
const SNOW_HILLS = Object.freeze({ day: '#f4f8ff', evening: '#e7d9f2', night: '#bcc6ec', dawn: '#e3e8fb' })

function hash(n) {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453
  return v - Math.floor(v)
}

export function formatRosariScore(score) {
  return Math.max(0, Math.floor(Number(score) || 0)).toLocaleString('en-US')
}

export function paintWindowSky(ctx, scene, x, y, w, h) {
  const sky = scene.sky
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  const gradient = ctx.createLinearGradient(0, y, 0, y + h)
  gradient.addColorStop(0, sky.top)
  gradient.addColorStop(1, sky.bottom)
  ctx.fillStyle = gradient
  ctx.fillRect(x, y, w, h)
  if (scene.stars) {
    for (let i = 0; i < 46; i += 1) {
      const r = hash(i * 3) < 0.15 ? 2.4 : 1.3
      ctx.fillStyle = `rgba(255,250,220,${0.55 + hash(i * 5) * 0.45})`
      ctx.beginPath()
      ctx.arc(x + hash(i) * w, y + hash(i + 50) * h * 0.62, r, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  if (scene.sun) {
    const evening = scene.phase === 'evening'
    const sx = x + w * (evening ? 0.28 : 0.76)
    const sy = y + h * (evening ? 0.6 : 0.24)
    const glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, 70)
    glow.addColorStop(0, evening ? 'rgba(255,210,140,0.75)' : 'rgba(255,250,200,0.8)')
    glow.addColorStop(1, 'rgba(255,240,200,0)')
    ctx.fillStyle = glow
    ctx.fillRect(sx - 70, sy - 70, 140, 140)
    ctx.fillStyle = evening ? '#ff8f5a' : '#ffe066'
    ctx.beginPath()
    ctx.arc(sx, sy, evening ? 34 : 28, 0, Math.PI * 2)
    ctx.fill()
  }
  if (scene.moon) {
    const mx = x + w * 0.72
    const my = y + h * 0.26
    const glow = ctx.createRadialGradient(mx, my, 10, mx, my, 60)
    glow.addColorStop(0, 'rgba(255,248,210,0.45)')
    glow.addColorStop(1, 'rgba(255,248,210,0)')
    ctx.fillStyle = glow
    ctx.fillRect(mx - 60, my - 60, 120, 120)
    // crescent: the moon disc minus an offset disc (even-odd, clipped to the moon)
    ctx.save()
    ctx.beginPath()
    ctx.arc(mx, my, 24, 0, Math.PI * 2)
    ctx.clip()
    ctx.fillStyle = '#fff4c8'
    ctx.beginPath()
    ctx.arc(mx, my, 24, 0, Math.PI * 2)
    ctx.arc(mx + 11, my - 7, 21, 0, Math.PI * 2)
    ctx.fill('evenodd')
    ctx.restore()
  }
  if (!scene.stars) {
    // soft clouds
    const cloudColor = scene.phase === 'evening' ? 'rgba(255,205,215,0.85)' : 'rgba(255,255,255,0.88)'
    ctx.fillStyle = cloudColor
    for (const [cx, cy, s] of [[0.2, 0.32, 1], [0.5, 0.18, 0.7], [0.86, 0.5, 0.8]]) {
      for (const [dx, dy, r] of [[-26, 4, 18], [-6, -6, 24], [18, 2, 19], [34, 8, 13]]) {
        ctx.beginPath()
        ctx.arc(x + w * cx + dx * s, y + h * cy + dy * s, r * s, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  // rolling hills, a little school and two trees on the horizon
  const hill = (scene.snow ? SNOW_HILLS : HILLS)[scene.phase]
  // far hills: a little lighter (haze), or a little greyer on snow
  ctx.fillStyle = shade(hill, scene.snow ? -0.07 : 0.07)
  ctx.beginPath()
  ctx.moveTo(x, y + h)
  for (let i = 0; i <= 24; i += 1) ctx.lineTo(x + w * i / 24, y + h * (0.74 - Math.sin(i * 0.5 + 1) * 0.05))
  ctx.lineTo(x + w, y + h)
  ctx.fill()
  const sx = x + w * 0.58
  const by = y + h * 0.66
  ctx.fillStyle = scene.phase === 'night' ? '#3b3f7a' : '#f3d9c9'
  ctx.fillRect(sx, by, 120, 50)
  ctx.fillRect(sx + 44, by - 22, 32, 24)
  ctx.fillStyle = scene.phase === 'night' ? '#ffe27a' : '#9bc7e8'
  for (let i = 0; i < 5; i += 1) ctx.fillRect(sx + 8 + i * 23, by + 12, 12, 12)
  ctx.fillStyle = scene.phase === 'night' ? '#ffe27a' : '#ffffff'
  ctx.beginPath()
  ctx.arc(sx + 60, by - 10, 7, 0, Math.PI * 2)
  ctx.fill()
  for (const tx of [0.14, 0.34]) {
    ctx.fillStyle = scene.phase === 'night' ? '#1b1f4d' : '#7a5a3f'
    ctx.fillRect(x + w * tx - 3, by + 14, 6, 26)
    ctx.fillStyle = scene.snow ? '#ffffff' : scene.phase === 'night' ? '#20285c' : '#6fb85a'
    ctx.beginPath()
    ctx.moveTo(x + w * tx - 22, by + 20)
    ctx.lineTo(x + w * tx, by - 26)
    ctx.lineTo(x + w * tx + 22, by + 20)
    ctx.fill()
  }
  ctx.fillStyle = hill
  ctx.beginPath()
  ctx.moveTo(x, y + h)
  for (let i = 0; i <= 24; i += 1) ctx.lineTo(x + w * i / 24, y + h * (0.86 - Math.sin(i * 0.7) * 0.04))
  ctx.lineTo(x + w, y + h)
  ctx.fill()
  ctx.restore()
}

function shade(hex, amount) {
  const color = new THREE.Color(hex)
  color.offsetHSL(0, 0, amount)
  return `#${color.getHexString()}`
}

export function paintScoreCard(ctx, { bestScore, label }, x, y, w, h) {
  ctx.save()
  ctx.fillStyle = '#fff7df'
  ctx.fillRect(x, y, w, h)
  ctx.strokeStyle = '#f2b6cf'
  ctx.lineWidth = 6
  ctx.strokeRect(x + 6, y + 6, w - 12, h - 12)
  ctx.fillStyle = '#ffcf4a'
  starPath(ctx, x + 30, y + 34, 14, 6)
  ctx.fill()
  starPath(ctx, x + w - 30, y + 34, 14, 6)
  ctx.fill()
  ctx.fillStyle = '#a8577f'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '900 24px system-ui, sans-serif'
  ctx.fillText(String(label ?? 'BEST'), x + w / 2, y + 36, w - 90)
  ctx.fillStyle = '#5f2d58'
  ctx.font = '1000 46px system-ui, sans-serif'
  ctx.fillText(formatRosariScore(bestScore), x + w / 2, y + 86, w - 28)
  ctx.restore()
}

function starPath(ctx, cx, cy, outer, inner) {
  ctx.beginPath()
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 ? inner : outer
    const a = -Math.PI / 2 + i * Math.PI / 5
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
  }
  ctx.closePath()
}

// Sunlight through the four window panes, soft edged. White; the material colour tints it.
export function paintWindowLight(ctx, x, y, w, h) {
  ctx.save()
  ctx.clearRect(x, y, w, h)
  ctx.filter = 'blur(5px)'
  ctx.fillStyle = '#ffffff'
  const pad = 12
  const gap = 8
  const pw = (w - pad * 2 - gap) / 2
  const ph = (h - pad * 2 - gap) / 2
  for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) ctx.fillRect(x + pad + i * (pw + gap), y + pad + j * (ph + gap), pw, ph)
  ctx.restore()
}

function regionUV([x, y, w, h], inset = 1.5) {
  return {
    u0: (x + inset) / ATLAS, u1: (x + w - inset) / ATLAS,
    v0: 1 - (y + h - inset) / ATLAS, v1: 1 - (y + inset) / ATLAS,
  }
}

// One quad from 4 world corners (bottom-left, bottom-right, top-right, top-left) and an atlas region.
function quad(corners, region) {
  const { u0, u1, v0, v1 } = regionUV(region)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(corners.flat()), 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([u0, v0, u1, v0, u1, v1, u0, v1]), 2))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  return geometry
}

function wallQuad(cx, cy, z, w, h, region) {
  return quad([[cx - w / 2, cy - h / 2, z], [cx + w / 2, cy - h / 2, z], [cx + w / 2, cy + h / 2, z], [cx - w / 2, cy + h / 2, z]], region)
}

// The window light lies on the quilt, skewed toward the room like light from a high window.
function bedLightQuad() {
  const bx = F.bed.x
  const bz = F.bed.z
  const y = 0.7245
  return quad([[bx - 0.32, y, bz + 0.78], [bx + 0.62, y, bz + 0.78], [bx + 0.46, y, bz - 0.12], [bx - 0.48, y, bz - 0.12]], ROSARI_DECOR_REGIONS.light)
}

function makeCanvas(width, height) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext?.('2d')
  return ctx ? { canvas, ctx } : null
}

export function createRosariRoomDecor() {
  const surface = makeCanvas(ATLAS, ATLAS)
  const texture = surface ? new THREE.CanvasTexture(surface.canvas) : new THREE.Texture()
  texture.colorSpace = THREE.SRGBColorSpace
  texture.minFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  const glass = ROSARI_WINDOW_GLASS
  const card = ROSARI_SCORE_CARD
  const parts = [
    wallQuad(glass.x, glass.y, glass.z, glass.width, glass.height, ROSARI_DECOR_REGIONS.sky),
    wallQuad(card.position[0], card.position[1], card.position[2], card.width, card.height, ROSARI_DECOR_REGIONS.score),
    bedLightQuad(),
  ]
  // Light colour per vertex: sky and card stay white (untinted), the bed light takes the sky tint.
  const geometry = new THREE.BufferGeometry()
  const positions = []
  const uvs = []
  const indices = []
  const colors = []
  let offset = 0
  parts.forEach((part, partIndex) => {
    positions.push(...part.attributes.position.array)
    uvs.push(...part.attributes.uv.array)
    for (const index of part.index.array) indices.push(index + offset)
    for (let i = 0; i < 4; i += 1) colors.push(1, 1, 1, partIndex === 2 ? 0.25 : 1)
    offset += 4
    part.dispose()
  })
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
  geometry.setIndex(indices)
  const material = new THREE.MeshBasicMaterial({
    name: 'rosari_room_decor', map: texture, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'rosari_room_decor'
  mesh.renderOrder = 2
  mesh.matrixAutoUpdate = false
  const lightColors = geometry.attributes.color
  let key = ''
  const update = (scene, { bestScore = 0, label = 'BEST' } = {}) => {
    const next = `${scene.phase}|${scene.snow}|${bestScore}|${label}`
    if (next === key) return false
    key = next
    // tint + strength of the bed light follow the sky
    const tint = new THREE.Color(scene.sky.light)
    for (let i = 8; i < 12; i += 1) lightColors.setXYZW(i, tint.r, tint.g, tint.b, scene.sky.lightOpacity)
    lightColors.needsUpdate = true
    if (!surface) return true
    const { ctx } = surface
    paintWindowSky(ctx, scene, ...ROSARI_DECOR_REGIONS.sky)
    paintScoreCard(ctx, { bestScore, label }, ...ROSARI_DECOR_REGIONS.score)
    paintWindowLight(ctx, ...ROSARI_DECOR_REGIONS.light)
    texture.needsUpdate = true
    return true
  }
  const dispose = () => {
    geometry.dispose()
    material.dispose()
    texture.dispose()
  }
  return { mesh, update, dispose }
}

// ---- seasonal overlay: falling snow + Santa zombie sleigh across the window ----------------------
const OVERLAY_W = 240
const OVERLAY_H = 168
const OVERLAY_FPS = 12
export const SANTA_PASS_PERIOD_SEC = 16
export const SANTA_PASS_DURATION_SEC = 7

// Where the sleigh is (canvas px) at time t, or null while it is off screen.
export function santaSleighPosition(t, width = OVERLAY_W, height = OVERLAY_H) {
  const phase = ((t % SANTA_PASS_PERIOD_SEC) + SANTA_PASS_PERIOD_SEC) % SANTA_PASS_PERIOD_SEC
  if (phase > SANTA_PASS_DURATION_SEC) return null
  const p = phase / SANTA_PASS_DURATION_SEC
  return { x: -70 + (width + 140) * p, y: height * 0.3 + Math.sin(p * Math.PI * 3) * 8 - p * 14 }
}

function paintSleigh(ctx, x, y) {
  // two reindeer in front
  for (const [dx, dy] of [[52, -6], [30, -2]]) {
    ctx.fillStyle = '#a0673d'
    ctx.beginPath()
    ctx.ellipse(x + dx, y + dy, 9, 5, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(x + dx + 6, y + dy - 9, 4, 7)
    ctx.beginPath()
    ctx.arc(x + dx + 10, y + dy - 10, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#6b4226'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(x + dx - 6, y + dy + 4); ctx.lineTo(x + dx - 9, y + dy + 10)
    ctx.moveTo(x + dx + 5, y + dy + 4); ctx.lineTo(x + dx + 8, y + dy + 10)
    ctx.moveTo(x + dx + 9, y + dy - 13); ctx.lineTo(x + dx + 6, y + dy - 19)
    ctx.moveTo(x + dx + 11, y + dy - 13); ctx.lineTo(x + dx + 15, y + dy - 19)
    ctx.stroke()
    ctx.fillStyle = dx === 52 ? '#ff3b3b' : '#3d2230'
    ctx.beginPath()
    ctx.arc(x + dx + 14, y + dy - 10, 1.8, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.strokeStyle = '#ffd86b'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(x + 14, y); ctx.lineTo(x + 42, y - 4)
  ctx.stroke()
  // sleigh
  ctx.fillStyle = '#e2333b'
  ctx.beginPath()
  ctx.moveTo(x - 20, y - 8); ctx.lineTo(x + 14, y - 8); ctx.lineTo(x + 18, y + 4); ctx.lineTo(x - 16, y + 6)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = '#ffcf4a'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x - 22, y + 9); ctx.lineTo(x + 18, y + 9); ctx.quadraticCurveTo(x + 24, y + 8, x + 22, y + 3)
  ctx.stroke()
  // Santa zombie: red coat, green face, hat with a pom
  ctx.fillStyle = '#d72b35'
  ctx.fillRect(x - 10, y - 18, 12, 11)
  ctx.fillStyle = '#9fcf86'
  ctx.beginPath()
  ctx.arc(x - 4, y - 22, 6, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#d72b35'
  ctx.beginPath()
  ctx.moveTo(x - 10, y - 25); ctx.lineTo(x + 2, y - 25); ctx.lineTo(x - 9, y - 34)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(x - 11, y - 27, 14, 3)
  ctx.beginPath()
  ctx.arc(x - 9, y - 34, 2.5, 0, Math.PI * 2)
  ctx.fill()
  // gift sack
  ctx.fillStyle = '#7fd3c0'
  ctx.beginPath()
  ctx.arc(x - 16, y - 12, 6, 0, Math.PI * 2)
  ctx.fill()
}

// Snow + sleigh without a canvas re-upload (2026-12-20, AUDIT gap 34): the 240x168 canvas used to be repainted and
// re-uploaded to the GPU 12 times a second. Now the sleigh drawing is painted ONCE into a small sprite and the window
// shader places it and draws the 44 flakes. Same flakes (same hash, speed, radius, 0.92 white), same sleigh path, same
// 12 updates a second; only uniforms change per update. Canvas pixel space throughout (x right, y down).
const SNOW_FLAKES = Object.freeze(Array.from({ length: 44 }, (_, i) => Object.freeze({
  x: hash(i) * OVERLAY_W,
  y: hash(i + 20) * OVERLAY_H,
  speed: 9 + hash(i + 3) * 12,
  r: 0.9 + hash(i + 9) * 1.5,
  phase: i,
})))
// The sleigh drawing spans x -24..69, y -38..12 around santaSleighPosition; the sprite holds it with a margin.
export const SLEIGH_SPRITE = Object.freeze({ width: 96, height: 52, originX: 26, originY: 40 })

// Flake i at time t, canvas px — the exact formula the canvas painter used.
export function snowFlakePosition(i, t, width = OVERLAY_W, height = OVERLAY_H) {
  const f = SNOW_FLAKES[i]
  return {
    x: (f.x + Math.sin(t * 0.9 + f.phase) * 5 + width) % width,
    y: (f.y + t * f.speed) % height,
    r: f.r,
  }
}

const OVERLAY_VERTEX = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const OVERLAY_FRAGMENT = /* glsl */`
varying vec2 vUv;
uniform vec2 uSize;
uniform vec3 uFlakes[${SNOW_FLAKES.length}];
uniform float uSnow;
uniform vec3 uSleigh;
uniform sampler2D uSprite;
uniform vec4 uSpriteRect;
void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uSize;
  vec4 sleigh = vec4(0.0);
  if (uSleigh.z > 0.5) {
    vec2 s = (px - uSleigh.xy + uSpriteRect.zw) / uSpriteRect.xy;
    if (s.x >= 0.0 && s.y >= 0.0 && s.x <= 1.0 && s.y <= 1.0) sleigh = texture2D(uSprite, vec2(s.x, 1.0 - s.y));
  }
  float snow = 0.0;
  if (uSnow > 0.5) {
    for (int i = 0; i < ${SNOW_FLAKES.length}; i++) {
      vec3 f = uFlakes[i];
      float c = 0.92 * clamp(f.z + 0.5 - distance(px, f.xy), 0.0, 1.0);
      snow += c * (1.0 - snow);
    }
  }
  float a = snow + sleigh.a * (1.0 - snow);
  if (a <= 0.0) discard;
  gl_FragColor = vec4((vec3(snow) + sleigh.rgb * sleigh.a * (1.0 - snow)) / a, a);
  #include <colorspace_fragment>
}`

export function createRosariWindowOverlay() {
  const sprite = makeCanvas(SLEIGH_SPRITE.width, SLEIGH_SPRITE.height)
  if (sprite) paintSleigh(sprite.ctx, SLEIGH_SPRITE.originX, SLEIGH_SPRITE.originY)
  const texture = sprite ? new THREE.CanvasTexture(sprite.canvas) : new THREE.Texture()
  texture.colorSpace = THREE.SRGBColorSpace
  texture.minFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  const glass = ROSARI_WINDOW_GLASS
  const geometry = new THREE.PlaneGeometry(glass.width, glass.height)
  const flakes = SNOW_FLAKES.map(() => new THREE.Vector3())
  const uniforms = {
    uSize: { value: new THREE.Vector2(OVERLAY_W, OVERLAY_H) },
    uFlakes: { value: flakes },
    uSnow: { value: 0 },
    uSleigh: { value: new THREE.Vector3() },
    uSprite: { value: texture },
    uSpriteRect: { value: new THREE.Vector4(SLEIGH_SPRITE.width, SLEIGH_SPRITE.height, SLEIGH_SPRITE.originX, SLEIGH_SPRITE.originY) },
  }
  const material = new THREE.ShaderMaterial({
    name: 'rosari_window_overlay',
    uniforms,
    vertexShader: OVERLAY_VERTEX,
    fragmentShader: OVERLAY_FRAGMENT,
    transparent: true,
    depthWrite: false,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'rosari_window_overlay'
  mesh.position.set(glass.x, glass.y, glass.z + 0.002)
  mesh.renderOrder = 3
  mesh.updateMatrix()
  mesh.matrixAutoUpdate = false
  let scene = null
  let lastPaint = -Infinity
  const setScene = (next) => {
    scene = next
    mesh.visible = Boolean(next && (next.snow || next.santa))
  }
  setScene(null)
  // Move the flakes and the sleigh at most OVERLAY_FPS times a second, and only while visible (uniforms only).
  const tick = (t) => {
    if (!mesh.visible || t - lastPaint < 1 / OVERLAY_FPS) return false
    lastPaint = t
    uniforms.uSnow.value = scene.snow ? 1 : 0
    if (scene.snow) {
      for (let i = 0; i < flakes.length; i += 1) {
        const f = snowFlakePosition(i, t)
        flakes[i].set(f.x, f.y, f.r)
      }
    }
    const sleigh = scene.santa ? santaSleighPosition(t) : null
    uniforms.uSleigh.value.set(sleigh?.x ?? 0, sleigh?.y ?? 0, sleigh ? 1 : 0)
    return true
  }
  const dispose = () => {
    geometry.dispose()
    material.dispose()
    texture.dispose()
  }
  return { mesh, setScene, tick, dispose }
}
