import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { toonMat } from '../../lib/toon.js'
import { TitleGround, makeSoftPoolTexture } from './ground.jsx'
import { LOBBY_CHROME } from './lobbyChrome.jsx'
import { CornerMoonSky, NightSkyGradient, PaperPlane, STROKE, SchoolBell, SchoolWindow, StringLights, TITLE_NIGHT_COLORS, ZombiePeek } from './skyParts.jsx'

// 모습 2 「탈출하는 순간」 — 밤, 학교 정문이 벌컥 열리고 로자리가 화면 앞으로 뛰쳐나온다. 그 뒤로 현관 계단을 따라
// 추격자 전부가 쏟아져 내려온다. 계단이 뒤로 갈수록 높아지므로 뒷줄 얼굴이 앞줄 머리 위로 올라온다.
// 카메라는 낮고 가깝다(시야각 50): 로자리는 크게, 뒤로 갈수록 빠르게 작아진다. 학교 정면 그림은 이 카메라에 맞춰 그렸다.

// 현관 계단: 앞에서 첫 단이 시작하는 z, 단 깊이·높이·개수. 마지막 단 위가 현관 바닥.
const STEPS = { frontZ: -1, run: 0.6, rise: 0.25, count: 4, halfWidth: 2.15, backZ: -6.4 }
const groundY = (z) => (z > STEPS.frontZ ? 0 : Math.min(STEPS.count, Math.floor((STEPS.frontZ - z) / STEPS.run) + 1) * STEPS.rise)

const STAGE = {
  // 앞 위의 차가운 달빛 키 + 남색 반구광 + 정문 쪽에서 등을 비추는 따뜻한 역광 + 현관 불빛.
  light: {
    sky: [0xb4c2f0, 0x5a5270, 1.15],
    sun: { color: 0xe2e8ff, intensity: 2.1, position: [3.5, 8, 8] },
    back: { color: 0xffa848, intensity: 3.0, position: [0, 3.4, -6] },
    door: { color: 0xffc46a, intensity: 8, position: [0, 1.5, -4.8], distance: 9 }, // 더 세면 바로 위로 뛰는 니쿠오가 허옇게 날아간다
  },
  shade: { back: [0.7, 0.7, 0.8], mid: [0.78, 0.78, 0.86], front: [0.88, 0.88, 0.92], ride: [0.36, 0.39, 0.52] },
  cloud: { fill: TITLE_NIGHT_COLORS.cloud },
}

// ── 운동장 바닥: 정문에서 쏟아진 빛 부채 + 앞으로 길게 뻗는 그림자 + 원근으로 모이는 트랙 선 + 보도블록 ──
const FLOOR = { size: [14, 13], position: [0, -0.02, -0.9] }
// [x, z, 폭, 길이] — 발밑에서 정문 반대쪽으로 뻗는 긴 그림자
const LONG_SHADOWS = [[0.04, 1.9, 0.62, 2.4], [-0.98, 1.35, 0.42, 2], [1.08, 1.3, 0.42, 2], [-1.62, -0.5, 0.3, 1.5], [-1.02, 0.2, 0.3, 1.6], [1.05, 0.15, 0.3, 1.6], [1.72, -0.75, 0.3, 1.5], [-0.74, -0.4, 0.26, 1.3], [-0.66, 2.4, 0.34, 1.2], [0.72, 2.35, 0.26, 1.1]]
// 눈 더미 [x, z, 반지름x, 반지름z]
const SNOW_PILES = [[-2.5, -0.7, 0.9, 0.5], [2.6, -0.2, 0.9, 0.5], [-1.75, 1.0, 0.5, 0.26], [1.95, 1.0, 0.42, 0.24], [-1.5, 3.0, 0.62, 0.3], [1.5, 3.25, 0.7, 0.3], [0.15, 3.7, 0.36, 0.13], [-3.2, -3.5, 1.1, 1.6], [3.2, -3.5, 1.1, 1.6]]

function drawYard(ctx, px, snowy) {
  const X = (x) => (x / FLOOR.size[0] + 0.5) * px
  const Z = (z) => ((z - FLOOR.position[2]) / FLOOR.size[1] + 0.5) * px
  const base = ctx.createLinearGradient(0, Z(-3), 0, Z(4.5))
  base.addColorStop(0, '#3d4672')
  base.addColorStop(0.55, '#2b3560')
  base.addColorStop(1, '#161d3e')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, px, px)
  // 보도블록: 줄마다 어긋난 칸, 칸마다 조금씩 다른 밝기
  let seed = 7
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const rowH = px / 26
  const colW = px / 20
  for (let row = 0; row < 26; row += 1) {
    for (let col = -1; col < 20; col += 1) {
      const lift = random()
      ctx.fillStyle = lift > 0.5 ? `rgba(160,176,236,${(lift - 0.5) * 0.3})` : `rgba(6,8,30,${(0.5 - lift) * 0.5})`
      ctx.fillRect(col * colW + (row % 2) * colW * 0.5 + 1.5, row * rowH + 1.5, colW - 3, rowH - 3)
    }
  }
  // 정문 불빛: 계단 앞에서 화면 앞으로 넓어지는 부채
  ctx.save()
  ctx.filter = 'blur(16px)'
  const beam = ctx.createLinearGradient(0, Z(-1.2), 0, Z(4.6))
  beam.addColorStop(0, 'rgba(255,196,96,0.95)')
  beam.addColorStop(0.45, 'rgba(255,176,84,0.7)')
  beam.addColorStop(1, 'rgba(255,150,70,0.12)')
  ctx.fillStyle = beam
  ctx.beginPath()
  ctx.moveTo(X(-1.5), Z(-1.2))
  ctx.lineTo(X(1.5), Z(-1.2))
  ctx.lineTo(X(2.7), Z(5))
  ctx.lineTo(X(-2.7), Z(5))
  ctx.fill()
  ctx.restore()
  // 트랙 선: 정문에서 화면 앞으로 곧게 — 원근으로 모여 눈을 로자리에게 끈다
  ctx.strokeStyle = 'rgba(251,241,218,0.5)'
  ctx.lineWidth = 6
  ;[-2.25, -0.75, 0.75, 2.25].forEach((x) => {
    ctx.beginPath()
    ctx.moveTo(X(x), Z(-1))
    ctx.lineTo(X(x), Z(5.4))
    ctx.stroke()
  })
  // 긴 그림자: 정문(0, -6)에서 멀어지는 방향
  ctx.save()
  ctx.filter = 'blur(7px)'
  LONG_SHADOWS.forEach(([x, z, w, len]) => {
    const dx = x * 0.16 * len
    const fade = ctx.createLinearGradient(0, Z(z), 0, Z(z + len))
    fade.addColorStop(0, 'rgba(40,20,50,0.42)')
    fade.addColorStop(1, 'rgba(14,10,44,0)')
    ctx.fillStyle = fade
    ctx.beginPath()
    ctx.moveTo(X(x - w / 2), Z(z))
    ctx.lineTo(X(x + w / 2), Z(z))
    ctx.lineTo(X(x + dx + w * 0.4), Z(z + len))
    ctx.lineTo(X(x + dx - w * 0.4), Z(z + len))
    ctx.fill()
  })
  ctx.restore()
  if (!snowy) return
  SNOW_PILES.forEach(([x, z, rx, rz]) => {
    ;[[0.05, 'rgba(120,140,205,0.9)'], [0, '#ffffff']].forEach(([drop, fill]) => {
      ctx.fillStyle = fill
      ctx.beginPath()
      for (let k = 0; k < 5; k += 1) {
        const a = k * 1.256 + x
        ctx.ellipse(X(x + Math.cos(a) * rx * 0.42), Z(z + drop + Math.sin(a) * rz * 0.36), (rx * 0.6 / FLOOR.size[0]) * px, (rz * 0.62 / FLOOR.size[1]) * px, 0, 0, Math.PI * 2)
        ctx.closePath()
      }
      ctx.fill()
    })
  })
}
const drawPlainYard = (ctx, px) => drawYard(ctx, px, false)
const drawSnowyYard = (ctx, px) => drawYard(ctx, px, true)

// 현관 계단: 상자 네 개를 합친 메시 하나 + 단마다 불빛이 걸린 앞 모서리 띠 하나.
function createStepGeometries() {
  const { frontZ, run, rise, count, halfWidth, backZ } = STEPS
  const steps = []
  const edges = []
  for (let k = 1; k <= count; k += 1) {
    const front = frontZ - (k - 1) * run
    const back = k === count ? backZ : front - run
    steps.push(new THREE.BoxGeometry(halfWidth * 2, rise * k, front - back).translate(0, (rise * k) / 2, (front + back) / 2))
    edges.push(new THREE.BoxGeometry(halfWidth * 2 + 0.02, 0.035, 0.05).translate(0, rise * k - 0.012, front))
  }
  const merged = { steps: mergeGeometries(steps), edges: mergeGeometries(edges) }
  ;[...steps, ...edges].forEach((geometry) => geometry.dispose())
  return merged
}

function EscapeScenery({ season }) {
  const glowRef = useRef()
  const poolRef = useRef()
  const kit = useMemo(() => {
    const soft = makeSoftPoolTexture()
    const glow = (color) => new THREE.MeshBasicMaterial({ color, map: soft, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false })
    return {
      ...createStepGeometries(),
      soft,
      stepMat: toonMat(0xb09a9c, 0.16),
      edgeMat: new THREE.MeshBasicMaterial({ color: 0xffd68a, toneMapped: false }),
      glowMat: glow(0xffc565), // 정문에서 뿜어 나와 추격자들 사이로 번지는 빛(세움)
      poolMat: glow(0xffd98c), // 현관 바닥의 빛 웅덩이
    }
  }, [])
  useEffect(() => () => Object.values(kit).forEach((part) => part?.dispose()), [kit])
  useFrame((state) => {
    const pulse = Math.sin(state.clock.elapsedTime * 1.6)
    if (glowRef.current) glowRef.current.material.opacity = 0.6 + pulse * 0.08
    if (poolRef.current) poolRef.current.material.opacity = 0.6 + pulse * 0.06
  })
  return (
    <>
      <TitleGround size={FLOOR.size} position={FLOOR.position} draw={season.snow ? drawSnowyYard : drawPlainYard} color={0x2b3560} shadowOpacity={0.34} />
      <group name="title-steps">
        <mesh geometry={kit.steps} material={kit.stepMat} receiveShadow />
        <mesh geometry={kit.edges} material={kit.edgeMat} />
      </group>
      <mesh ref={glowRef} position={[0, 2.3, -6.3]} material={kit.glowMat}>
        <planeGeometry args={[7, 5.6]} />
      </mesh>
      <mesh ref={poolRef} position={[0, 1.012, -4.4]} rotation={[-Math.PI / 2, 0, 0]} material={kit.poolMat} renderOrder={1}>
        <planeGeometry args={[4.2, 3.6]} />
      </mesh>
    </>
  )
}

// ── 배경 그림 ──
const FRONT_WINDOWS = [{ x: 100, y: 143 }, { x: 130, y: 143, curtain: true }, { x: 204, y: 143 }, { x: 40, y: 236 }, { x: 68, y: 236, curtain: true }, { x: 290, y: 236 }]
// 좀비가 내다볼 창: 커튼 없는 2층 창만(1층 창은 추격자들 뒤에 가린다).
const PEEK_WINDOWS = FRONT_WINDOWS.filter(({ y, curtain }) => y < 200 && !curtain)
const DOOR_BULBS = Array.from({ length: 17 }, (_, i) => [94 + i * 10.75, 172 + Math.sin(((i % 8) / 8) * Math.PI) * 6])

function EscapeSky({ season, event }) {
  return (
    <>
      <defs><NightSkyGradient /></defs>
      <rect x="-200" y="-200" width="760" height="560" fill="url(#title-night-sky)" />
      <rect x="-200" y="360" width="760" height="480" fill={TITLE_NIGHT_COLORS.ground} />
      {/* 로고판 오른쪽 틈에 달과 썰매가 어느 화면 비율에서도 통째로 보이는 자리·크기 */}
      <CornerMoonSky cx={309} r={22} sleigh={season.christmas} sleighAt={[3, 3, 0.5]} />
      {event?.type === 'paperPlane' && <PaperPlane key={event.key} />}
    </>
  )
}

// 밤의 학교 정면. 숫자는 카메라로 투영한 자리다(현관 바닥 z -6.4 → y 277, 운동장 끝 → y 324).
function EscapeFront({ season, event }) {
  const K = TITLE_NIGHT_COLORS
  const thin = { ...STROKE, stroke: K.brickLine, strokeWidth: 1.2 }
  const peek = event?.type === 'zombiePeek' ? PEEK_WINDOWS[event.windowIndex] : null
  const bell = event?.type === 'bellSwing'
  return (
    <>
      <defs>
        <radialGradient id="title-door-light" cx="0.5" cy="0.62" r="0.62">
          <stop offset="0" stopColor="#fffbe0" />
          <stop offset="0.45" stopColor="#ffe08a" />
          <stop offset="1" stopColor="#ff9d3c" />
        </radialGradient>
        <radialGradient id="title-door-halo" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffc05a" stopOpacity="1" />
          <stop offset="0.5" stopColor="#ff9a3e" stopOpacity="0.5" />
          <stop offset="1" stopColor="#ff8a30" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="title-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#575a8c" />
          <stop offset="1" stopColor="#8a6f86" />
        </linearGradient>
      </defs>
      {/* 옆 건물(낮은 지붕 — 왼쪽엔 좀론비스크, 오른쪽엔 학생들이 올라가 있다) */}
      <path d="M-200 219 L560 219 L560 326 L-200 326 Z" fill="#4a4d7c" {...STROKE} />
      <path d="M-200 211 L560 211 L560 221 L-200 221 Z" fill={K.dark} {...STROKE} />
      {/* 본관 */}
      <path d="M80 112 L280 112 L280 326 L80 326 Z" fill="url(#title-wall)" {...STROKE} />
      <path d="M80 171 L280 171" {...thin} />
      {[[97, 183, 12], [97, 192, 9], [252, 185, 11], [256, 196, 8], [166, 151, 10], [172, 162, 9], [252, 138, 10]].map(([x, y, w]) => (
        <path key={`${x}-${y}`} d={`M${x} ${y} h${w} v5 h-${w} Z`} fill="none" {...thin} />
      ))}
      {FRONT_WINDOWS.map(({ x, y, curtain }) => <SchoolWindow key={`${x}-${y}`} x={x} y={y} curtain={curtain} colors={K} />)}
      <circle cx="246" cy="155" r="12" fill="#fff4c8" {...STROKE} />
      <path d="M246 155 L246 147 M246 155 L252 158" fill="none" {...STROKE} strokeWidth={2} />
      {/* 활짝 열린 정문과 쏟아지는 불빛 */}
      <ellipse cx="180" cy="232" rx="150" ry="124" fill="url(#title-door-halo)" />
      <path d="M106 173 L254 173 L254 326 L106 326 Z" fill="#ffcf6b" {...STROKE} />
      <path d="M112 179 L248 179 L248 326 L112 326 Z" fill="url(#title-door-light)" {...STROKE} strokeWidth={1.6} />
      {/* 복도 원근: 천장·벽 모서리와 사물함 */}
      <path d="M112 179 L156 216 L156 268 M248 179 L204 216 L204 268 M156 216 L204 216" fill="none" stroke="#e08a34" strokeWidth="1.4" opacity="0.7" />
      <path d="M124 208 L148 224 M124 208 V276 M136 216 V272 M148 224 V270 M236 208 L212 224 M236 208 V276 M224 216 V272 M212 224 V270" fill="none" stroke="#e08a34" strokeWidth="1.2" opacity="0.5" />
      {/* 밖으로 젖혀진 문짝 */}
      <path d="M106 173 L80 186 L80 320 L106 326 Z" fill="#a4553c" {...STROKE} />
      <path d="M254 173 L280 186 L280 320 L254 326 Z" fill="#a4553c" {...STROKE} />
      <path d="M101 224 L86 228 L86 256 L101 254 Z M259 224 L274 228 L274 256 L259 254 Z" fill="#ffe08a" {...STROKE} strokeWidth={1.6} />
      {/* 현관 차양: 옆 건물 지붕과 같은 높이로 이어지는 납작한 지붕 — 니쿠오가 달려와 여기서 뛰어오른다 */}
      <path d="M74 220 L286 220 L280 227 L80 227 Z" fill="#5b4660" {...STROKE} strokeWidth={2} />
      <path d="M68 209 L292 209 L292 220 L68 220 Z" fill="#7d86bd" {...STROKE} />
      {/* 화단 */}
      <path d="M-200 316 C-20 300 10 318 26 308 C38 300 52 304 60 312 C68 304 80 306 84 316 L84 330 L-200 330 Z" fill={K.dark} {...STROKE} />
      <path d="M560 316 C380 300 350 318 334 308 C322 300 308 304 300 312 C292 304 280 306 276 316 L276 330 L560 330 Z" fill={K.dark} {...STROKE} />
      {season.snow && (
        <g fill="#ffffff" data-title-roof-snow>
          <path d="M-200 212 L-200 206 C-40 203 0 208 20 205 C40 202 58 207 70 205 L71 212 C60 217 48 211 40 214 C30 218 22 211 10 214 C-20 216 -120 212 -200 212 Z" />
          <path d="M560 212 L560 206 C400 203 360 208 340 205 C320 202 304 207 290 205 L289 212 C298 217 306 211 314 214 C322 218 336 211 352 214 C380 216 480 212 560 212 Z" />
          <path d="M66 211 C66 204 84 206 104 205 C140 203 170 207 200 205 C236 203 272 206 288 205 C295 205 295 211 292 212 C270 215 250 211 232 214 C206 217 186 211 164 214 C140 217 112 211 92 214 C80 216 66 215 66 211 Z" />
          <path d="M98 168 h28 c1 -4 -6 -4 -9 -3 c-4 -3 -16 -2 -19 3 Z M202 168 h28 c1 -4 -8 -5 -11 -3 c-4 -2 -14 -1 -17 3 Z" />
        </g>
      )}
      {season.christmas && <StringLights points={DOOR_BULBS} wire="M94 171 Q137 183 180 171 Q223 183 266 171" />}
      {peek && <ZombiePeek key={event.key} x={peek.x} y={peek.y} />}
      <SchoolBell swinging={bell} swingKey={bell ? event.key : 0} bracket="M121 287 L138 287 L138 290" transform="translate(147 -112)" />
    </>
  )
}

// 온 힘으로 달리는 자세: 모델이 이번 프레임에 쓴 팔다리 흔들림(걷기)을 키운다. 모델이 매 프레임 값을 새로 쓰므로 쌓이지 않고,
// 박자와 머리 오르내림(걸음 반동)은 모델 그대로다.
export function strideHard({ head, legL, legR, armL, armR }) {
  if (head) head.rotation.x = -0.2 // 몸은 앞으로 숙여도 얼굴은 화면을 본다
  for (const leg of [legL, legR]) if (leg) leg.rotation.x *= 2.3
  for (const arm of [armL, armR]) if (arm) arm.rotation.x = arm.rotation.x * 5.2 - 0.3
}

export const escapeLook = Object.freeze({
  id: 'escape',
  alwaysNight: true,
  logo: 'board',
  chrome: LOBBY_CHROME,
  snowBehind: true,
  stage: () => STAGE,
  Scenery: EscapeScenery,
  Sky: EscapeSky,
  Front: EscapeFront,
  events: ['zombiePeek', 'paperPlane', 'bellSwing'],
  peekWindows: PEEK_WINDOWS.length,

  camera: { fov: 50, position: [0, 1.8, 8], target: [0, 0.18, 0] },
  castShiftX: 0,
  rootYaw: 0,
  chase: [0.05, 2.6],
  outlineBoost: 1, // 낮고 가까운 카메라에서는 헐이 이미 굵게 보인다

  // 신발창 외곽선이 땅에 묻히지 않을 만큼(0.24 + 0.32 × 배율)에서 달린다.
  player: { position: [0.04, 0.96, 1.9], rotation: [0.24, 0.16, 0.03], scale: 2.25, swayX: 0.035, glow: 0.56, pose: strideHard, blobShadow: false },
  cast: {
    zombieE03Far: { position: [-1.64, 0.22, -0.6], scale: 0.56 },
    zombieE02Far: { position: [1.66, 0.2, -0.98], scale: 0.52 },
    zombieE01: { position: [-1.08, 0.22, 0.2], scale: 0.68 },
    zombieE02: { position: [0.98, 0.2, -0.1], scale: 0.62 },
    zombieE03: { position: [1.86, 0.45, -1.32], scale: 0.52 }, // 오른쪽 첫 계단 위
    matilda: { position: [0.86, 0.61, -1.45], scale: 1.44 },
    dogeTwist: { position: [-0.98, 0, 1.55], scale: 0.72, yaw: 0.22 },
    dogeDisco: { position: [1.07, 0, 1.5], scale: 0.72, yaw: -0.22 },
    duck: { position: [-0.66, 0.2, 2.35], rotation: [0, 0.28, -0.03] },
    chibiko: { position: [0.72, 0.27, 2.3], rotation: [0, -0.38, 0.02] },
    satellite: { position: [2.86, 3.45, -7.6], rotation: [0.5, -0.5, -0.5], scale: 0.42 },
    zomlonbisk: { position: [-2.95, 2.75, -8], yaw: 0.28, scale: 0.62, hop: 0.05, turn: 0.5 },
    students: [[1.95, 2.42, -8.9, -0.1], [2.36, 2.42, -8.8, -0.3], [2.76, 2.42, -8.7, -0.4]],
  },
  sway: { zombie: 0.07, matilda: 0.05, boss: 0.08 },
  bossSlots: [
    { x: -1.06, z: -1.55, y: groundY(-1.55), k: 0.92, shade: 'mid' },
    { x: 0.08, z: -3.9, y: groundY(-3.9), k: 0.82, shade: 'back' },
    { x: -1.8, z: -3.1, y: groundY(-3.1), k: 0.86, shade: 'back' },
    { x: 1.8, z: -3.1, y: groundY(-3.1), k: 0.82, shade: 'back' },
    { x: -1.04, z: -4.3, y: groundY(-4.3) + 0.42, k: 0.8, shade: 'back' },
  ],
  props: {
    deskOverturned: { position: [-1.78, 0.02, 0.4], rotation: [0, 0.7, -0.06], scale: 0.42 },
    chairTilted: { position: [1.78, 0.02, 0.3], rotation: [0, -0.6, 0.04], scale: 0.48 },
    chairOverturned: { position: [-0.62, 0.02, -0.7], rotation: [0, 0.9, 0], scale: 0.32 },
    deskAbandoned: { position: [2.5, 0.05, -1.6], rotation: [0, -0.78, 0], scale: 0.6 },
    kaykitChair: { position: [-1.01, 0.02, 2.5], rotation: [0, 0.6, 0], scale: 0.38 }, // 왼쪽 앞 눈 위 — 오른쪽 눈사람과 짝
    kaykitDesk: { position: [-2.4, 0.05, -2.6], rotation: [0, 0.5, 0], scale: 0.6 },
  },
  tree: { position: [-2.05, 2.32, -7.4], scale: 0.46 }, // 왼쪽 옆 건물 지붕 위
  snowman: { edge: 1, inset: 0.23, z: 3.45, yaw: -0.2, scale: 0.29 }, // 시작 버튼 오른쪽
  streaks: [[[-0.42, 0.03, 1.2], [0.09, 1.8]], [[0.04, 0.03, 0.6], [0.09, 2.25]], [[0.5, 0.03, 1.15], [0.1, 1.75]]],

  // 니쿠오: 옆 건물 지붕과 현관 차양 위를 달리다 가운데에서 추격자들 머리 위로 뛰어 한 바퀴 돈다.
  ride: { z: -5.7, y: 2.37, scale: 0.44, jump: 0.6, air: 1.2 },
})
