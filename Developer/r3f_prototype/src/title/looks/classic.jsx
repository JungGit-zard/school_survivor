import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { toonMat } from '../../lib/toon.js'
import { sunnyPalette as P } from '../../lib/uiStyle.js'
import { TitleGround } from './ground.jsx'
import { CornerMoonSky, NightSkyGradient, PaperPlane, STROKE, SchoolBell, SchoolWindow, StringLights, TITLE_NIGHT_COLORS, ZombiePeek } from './skyParts.jsx'

// 모습 1 「운동장」 — 세 모습이 되기 전(2026-12-23)까지의 타이틀 그대로. Terry: 지금 타이틀은 바꾸지 않고 셋 중 하나로 남긴다.
// 자리·빛·색·칠판·버튼을 여기서 다듬지 말 것. 다른 것은 니쿠오가 달리는 줄뿐이다(폰에서 뒤집힌 배만 보이던 것을 고쳤다).
// 낮이 있는 유일한 모습: 크리스마스 기간(현지 12-26 00:00 전)에는 밤, 그 밖에는 맑은 방과후 낮.

const NIGHT = {
  light: {
    sky: [0x9db0e8, 0x3c4670, 1.0],
    sun: { color: 0xd2deff, intensity: 2.0, position: [5, 10, 6] },
    back: { color: 0xffc27a, intensity: 1.1, position: [2, 4, -5] },
    door: { color: 0xffdf9a, intensity: 4.2, position: [0, 1.1, -3.7], distance: 8 },
  },
  shade: { ride: [0.5, 0.54, 0.7] },
  cloud: { fill: TITLE_NIGHT_COLORS.cloud },
  floorTint: 0x8a9ac4, // 칠판색 바닥 × 이 색 = 배경 그림의 밤 운동장 색(TITLE_NIGHT_COLORS.ground)
}
const DAY = {
  light: {
    sky: [0xcdeeff, 0x8fa678, 1.15],
    sun: { color: 0xfff1d8, intensity: 2.3, position: [-5, 10, 6] },
    back: { color: 0xfff6dc, intensity: 0.65, position: [2, 4, -5] },
    door: { color: 0xffdf9a, intensity: 3, position: [0, 1.1, -3.7], distance: 8 },
  },
  shade: { ride: [0.7, 0.73, 0.8] },
  cloud: { fill: P.cream },
  floorTint: 0xffffff,
}

// 칠판색 땅 + 분필 점선 두 줄. 캔버스 위쪽이 화면 안쪽(먼 쪽)이고, 먼 쪽과 좌우는 투명하게 흐려 배경 그림의 운동장과 잇는다.
function drawYard(ctx, size) {
  ctx.fillStyle = P.chalkboard
  ctx.fillRect(0, 0, size, size)
  ctx.strokeStyle = P.cream
  ctx.globalAlpha = 0.7
  ctx.lineWidth = 3.5
  ctx.lineCap = 'round'
  ctx.setLineDash([16, 14])
  ;[[0.5, 0.42], [0.76, 0.66]].forEach(([edgeY, midY]) => {
    ctx.beginPath()
    ctx.moveTo(-10, size * edgeY)
    ctx.quadraticCurveTo(size / 2, size * midY, size + 10, size * edgeY)
    ctx.stroke()
  })
  ctx.setLineDash([])
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'destination-in'
  const fade = (x1, y1, stops) => {
    const gradient = ctx.createLinearGradient(0, 0, x1, y1)
    stops.forEach(([at, alpha]) => gradient.addColorStop(at, `rgba(0,0,0,${alpha})`))
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
  }
  fade(0, size, [[0, 0], [0.08, 1], [1, 1]])
  fade(size, 0, [[0, 0], [0.12, 1], [0.88, 1], [1, 0]])
  ctx.globalCompositeOperation = 'source-over'
}

function ExitGlow() {
  const ref = useRef()
  const poolRef = useRef()
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: 0xfff3ba, transparent: true, opacity: 0.5, depthWrite: false }), [])
  const poolMat = useMemo(() => new THREE.MeshBasicMaterial({ color: 0xffe6a8, transparent: true, opacity: 0.22, depthWrite: false }), [])
  useFrame((state) => {
    const pulse = Math.sin(state.clock.elapsedTime * 1.6)
    if (ref.current) ref.current.material.opacity = 0.46 + pulse * 0.1
    if (poolRef.current) poolRef.current.material.opacity = 0.2 + pulse * 0.06
  })
  return (
    <group>
      <mesh ref={ref} position={[0, 1.35, -4.35]} material={mat}>
        <boxGeometry args={[1.475, 1.15, 0.08]} />
      </mesh>
      <mesh ref={poolRef} position={[0, 0.015, -3.4]} rotation={[-Math.PI / 2, 0, 0]} material={poolMat} renderOrder={1}>
        <circleGeometry args={[2.6, 36]} />
      </mesh>
    </group>
  )
}

function ClassicScenery({ season }) {
  const doorMat = useMemo(() => toonMat(0x805947, 0.05), [])
  useEffect(() => () => doorMat.dispose(), [doorMat])
  return (
    <>
      <TitleGround size={[18, 14]} position={[0, -0.02, -0.6]} px={512} anisotropy={4} draw={drawYard} color={P.chalkboard} tint={(season.night ? NIGHT : DAY).floorTint} shadowOpacity={0.28} fadedEdges />
      <mesh receiveShadow position={[0, 1.3, -4.62]} material={doorMat}>
        <boxGeometry args={[1.7, 1.3, 0.32]} />
      </mesh>
      <ExitGlow />
    </>
  )
}

const DAY_COLORS = Object.freeze({ wall: P.cream, dark: P.chalkboard, ground: P.chalkboard, window: P.sky, chalk: P.cream })
const WINDOW_COLUMNS = [0, 1, 2, 3, 4, 5, 6]
const WINDOWS = [
  ...WINDOW_COLUMNS.map((i) => ({ x: 64 + i * 34, y: 348, curtain: i === 1 || i === 5 })),
  ...WINDOW_COLUMNS.filter((i) => i !== 3).map((i) => ({ x: 64 + i * 34, y: 393, curtain: i === 4 })), // 가운데는 현관
]
const PEEK_WINDOWS = WINDOWS.filter(({ curtain }) => !curtain)
const ROOF_BULBS = Array.from({ length: 21 }, (_, i) => {
  const x = 50 + i * 13
  return [x, 333.6 - (x - 45) * (2 / 271) + (i % 2 ? 2.2 : 0.4)]
})

function ClassicSky({ season, event }) {
  const { night } = season
  const K = night ? TITLE_NIGHT_COLORS : DAY_COLORS
  const peek = event?.type === 'zombiePeek' ? PEEK_WINDOWS[event.windowIndex] : null
  const bell = event?.type === 'bellSwing'
  const chalkLine = { fill: 'none', stroke: K.chalk, strokeWidth: 2.5, strokeLinecap: 'round', strokeDasharray: '10 9', vectorEffect: 'non-scaling-stroke', opacity: 0.85 }
  return (
    <>
      {night ? (
        <>
          <defs><NightSkyGradient /></defs>
          <rect x="-200" y="-200" width="760" height="660" fill="url(#title-night-sky)" />
          <rect x="-200" y="460" width="760" height="380" fill={K.skyHorizon} />
          <CornerMoonSky cx={296} sleigh={season.christmas} />
        </>
      ) : (
        <>
          <rect x="-200" y="-200" width="760" height="1040" fill={P.sky} />
          <circle cx="304" cy="226" r="24" fill={P.cream} {...STROKE} />
        </>
      )}
      {event?.type === 'paperPlane' && <PaperPlane key={event.key} />}

      {/* 학교·운동장: 3D 바닥 지평선(프레임 높이 약 44%) 위로 시계탑·지붕이 보이게 위로 올린다. */}
      <g transform="translate(0 -64)">
        {/* 학교 옆 나무 */}
        <path d="M22 456 L23 424" fill="none" {...STROKE} />
        <path d="M6 428 C-4 412 6 392 20 394 C24 380 44 384 44 398 C56 402 54 424 40 428 Z" fill={K.dark} {...STROKE} />
        <path d="M339 456 L338 430" fill="none" {...STROKE} />
        <path d="M322 434 C312 420 322 404 334 407 C340 395 358 400 356 413 C366 420 360 436 350 435 Z" fill={K.dark} {...STROKE} />

        {/* 시계탑 + 깃발 */}
        <path d="M201 262 L201 226" fill="none" {...STROKE} />
        <path d="M202 228 C210 226 218 233 228 231 L226 243 C217 245 210 239 202 241 Z" fill={P.red} {...STROKE} />
        <path d="M151 333 L150 273 L212 272 L213 333 Z" fill={K.wall} {...STROKE} />
        <path d="M145 275 L181 258 L218 274 Z" fill={K.dark} {...STROKE} />
        <circle cx="181" cy="302" r="15" fill={night ? K.window : P.cream} {...STROKE} />
        <path d="M181 302 L181 292 M181 302 L189 306" fill="none" {...STROKE} />

        {/* 본관 */}
        <path d="M50 333 L311 330 L310 456 L49 456 Z" fill={K.wall} {...STROKE} />
        <path d="M43 334 L45 319 L316 317 L318 332 Z" fill={K.dark} {...STROKE} />
        {season.christmas && <StringLights points={ROOF_BULBS} wire="M45 333.5 C120 337 240 334 316 331.5" />}
        {WINDOWS.map(({ x, y, curtain }) => <SchoolWindow key={`${x}-${y}`} x={x} y={y} curtain={curtain} colors={K} />)}
        {peek && <ZombiePeek key={event.key} x={peek.x} y={peek.y} />}
        <SchoolBell swinging={bell} swingKey={bell ? event.key : 0} bracket="M151 287 L138 287 L138 290" />
        {/* 현관 */}
        <path d="M163 456 L163 402 L199 401 L199 456" fill={K.dark} {...STROKE} />
        <path d="M181 403 L181 456" fill="none" {...STROKE} />
        {/* 반 팻말 */}
        <g transform="rotate(2 113 340)">
          <rect x="99" y="334" width="28" height="12" rx="2" fill={K.wall} {...STROKE} />
          <text x="113" y="343.6" textAnchor="middle" fontSize="9" fontWeight="800" fill={P.line} fontFamily="'Segoe UI', sans-serif">2-3</text>
        </g>

        {/* 화단 */}
        <path
          d="M28 460 C30 446 44 444 50 450 C56 440 72 442 76 450 C84 441 100 443 104 451 C112 442 128 444 132 451 L158 452 L158 462 L28 462 Z"
          fill={K.dark}
          {...STROKE}
        />
        <path
          d="M204 452 L230 451 C234 443 250 441 256 450 C262 442 278 441 284 450 C292 442 308 443 312 451 C320 444 334 447 334 460 L204 462 Z"
          fill={K.dark}
          {...STROKE}
        />

        {/* 운동장: 칠판색 땅 + 분필 선 */}
        <path d="M-200 458 L560 456 L560 840 L-200 840 Z" fill={K.ground} {...STROKE} />
        <path d="M-10 548 C80 500 280 498 372 546" {...chalkLine} />
        <path d="M-10 612 C90 560 270 558 372 608" {...chalkLine} />
      </g>
    </>
  )
}

export const classicLook = Object.freeze({
  id: 'classic',
  alwaysNight: false,
  logo: 'board',
  chrome: null, // 칠판·이름표 버튼·종이 스티커: TitleScreen의 기본 스타일 그대로
  snowBehind: false,
  stage: ({ night }) => (night ? NIGHT : DAY),
  Scenery: ClassicScenery,
  Sky: ClassicSky,
  events: ['zombiePeek', 'paperPlane', 'bellSwing'],
  peekWindows: PEEK_WINDOWS.length,

  camera: { fov: 34, position: [0, 6.8, 11.8], target: [0.1, 0.48, -1.35] },
  // 2026-11-22 Terry: 출연진 전체를 한 덩어리로 왼쪽으로 밀어 두 도지가 좌우에 비슷한 여백으로 들어온다.
  castShiftX: -0.27,
  rootYaw: -0.09,
  chase: [0.48, 0.08], // 좀비·보스가 바라보는 곳
  outlineBoost: 1.02,

  player: { position: [0.48, 0.88, 0.38], rotation: [-0.08, 0.48, 0.05], scale: 2, swayX: 0.035 },
  cast: {
    zombieE03Far: { position: [-2.45, 0.22, -1.38], scale: 0.58 },
    zombieE02Far: { position: [1.52, 0.2, -1.9], scale: 0.52 },
    zombieE01: { position: [-1.5, 0.22, -0.83], scale: 0.7 },
    zombieE02: { position: [1.4, 0.2, -1.12], scale: 0.62 },
    zombieE03: { position: [-0.5, 0.18, -1.9], scale: 0.52 },
    matilda: { position: [1.04, 0.36, -1.89], scale: 1.44 },
    dogeTwist: { position: [-0.9, 0, 0.88], scale: 0.92, yaw: 0.42 },
    dogeDisco: { position: [1.74, 0, 1.18], scale: 0.92, yaw: -0.5 },
    duck: { position: [-0.04, 0.2, 0.92], rotation: [0, 0.28, -0.03] },
    chibiko: { position: [1.22, 0.27, 0.5], rotation: [0, -0.38, 0.02] },
    satellite: { position: [-2.35, 1.12, -7], rotation: [0.08, -0.42, -1.2], scale: 1.24 },
    zomlonbisk: { position: [1.86, 0.68, -8], yaw: -0.28, scale: 1.16, hop: 0.05, turn: 0.5 },
    students: [[-0.9, 0.37, -8.8, 0.08], [-0.35, 0.37, -9.1, -0.16], [1, 0.37, -8.6, 0.18]],
  },
  sway: { zombie: 0.07, matilda: 0.05, boss: 0.08 },
  // 1: 앞 가운데 / 2: 출구 앞 가운데 / 3: 왼쪽 / 4: 오른쪽 뒤, 마틸다 머리 위 / 5: 왼쪽 뒤, 3번과 트리 사이
  bossSlots: [
    { x: -0.35, z: -1.01, y: 0, k: 1 },
    { x: 0.3, z: -3.3, y: 0, k: 1 },
    { x: -1.56, z: -2.23, y: 0, k: 1 },
    { x: 1.35, z: -4.2, y: 0, k: 1 },
    { x: -1.05, z: -3.65, y: 0, k: 1 },
  ],
  props: {
    deskOverturned: { position: [-2.78, 0.02, 0.95], rotation: [0, 0.42, -0.06], scale: 0.72 },
    chairTilted: { position: [2.42, 0.02, 0.48], rotation: [0, -0.36, 0.04], scale: 1.02 },
    chairOverturned: { position: [-1.72, 0.02, 0.12], rotation: [0, 0.9, 0], scale: 0.84 },
    deskAbandoned: { position: [2.62, 0.05, -1.08], rotation: [0, -0.78, 0], scale: 0.84 },
    kaykitChair: { position: [-2.95, 0.02, -0.4], rotation: [0, 0.6, 0], scale: 0.8 },
    kaykitDesk: { position: [2.4, 0.05, -2.9], rotation: [0, -0.5, 0], scale: 0.72 },
  },
  propsSway: [-0.06, 0.015], // 소품·학생 묶음 전체의 각도와 아주 느린 흔들림
  tree: { position: [-2.08, 0, -4.6], scale: 1.08 },
  snowman: { position: [2.12, 0, -3.95], yaw: -0.35, scale: 0.95 },
  streaks: [[[-0.98, 0.055, 1.9], [0.11, 1.8]], [[0.02, 0.055, 1.3], [0.09, 2.25]], [[1.06, 0.055, 0.98], [0.1, 1.75]]],

  // 니쿠오: 운동장 먼 끝(지평선)을 달리다 탈출구 문 위로 뛰어 한 바퀴 돌고 내려와 계속 간다.
  ride: { z: -5.7, y: 0.8, scale: 0.5, jump: 1.2, air: 1.1 },
  // 배경 그림이 없는 넓은 화면(홈페이지)에서는 땅 위를 달린다.
  rideWide: { z: -5.7, y: 0, scale: 0.9, jump: 1, air: 0.9 },
})
