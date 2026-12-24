import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import TitleSchool, { TITLE_SCHOOL as SCHOOL } from '../../components/TitleSchool.jsx'
import { TitleGround, makeSoftPoolTexture } from './ground.jsx'
import { LOBBY_CHROME } from './lobbyChrome.jsx'
import { NightSkyGradient, PaperPlane, STROKE, SantaSleigh, ShootingStar, Stars } from './skyParts.jsx'

// 모습 3 「혼자 온 학교에 맞서는 소녀」 — 영화 포스터 구도. 카메라는 사람 눈높이보다 조금 위에서 달밤의 학교를 바라본다.
// 가운데 축(로고 → 달 → 마틸다 → 시계 → 발코니의 보스 → 밝은 현관 → 로자리)이 화면을 세로로 꿰고, 나머지 출연진은
// 건물의 실제 자리(지붕·창·계단 옆·울타리 뒤)에 좌우로 나뉘어 아치처럼 로자리를 둘러싼다. 건물은 TitleSchool(드로콜 2회).

const STAGE = {
  // 앞 위에서 오는 밝은 달빛 키 + 남색 반구광 + 뒤에서 어깨를 밝히는 보조광 + 현관 불빛.
  light: {
    sky: [0xb9c6ff, 0x55507a, 1.25],
    sun: { color: 0xf0f0ff, intensity: 2.3, position: [-3.5, 8, 9] },
    back: { color: 0xffc27a, intensity: 1.2, position: [2, 4, -5] },
    door: { color: 0xffdf9a, intensity: 2.4, position: [0, -0.3, -3.9], distance: 8 },
    // 그림자 카메라 [왼, 오, 위, 아래, 가까이, 멀리]: 앞마당만 — 지붕·창가 출연진을 그림자 패스에서 뺀다.
    shadowBox: [-2.7, 2.7, 1.6, -3, 4, 17],
  },
  // 건물 자체가 어두워 얼굴이 이미 떠 보이므로 아주 옅게만 낮춘다.
  shade: { back: [0.9, 0.92, 1], mid: [0.95, 0.96, 1], front: [0.96, 0.96, 1], ride: [0.62, 0.66, 0.84] },
  cloud: { fill: '#33407f', stroke: '#0c1238' },
}

// ── 바닥: 현관 불빛이 흘러나오는 돌길 + 양옆 잔디 ──
const FLOOR = { size: [9, 11.4], position: [0, -0.02, -1.5] }
const PATH_HALF = 0.98

function drawYard(ctx, size, snowy) {
  let seed = 20261222
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
  const [w, d] = FLOOR.size
  const kx = size / w
  const kz = size / d
  const px = (x) => (x + w / 2) * kx
  const pz = (z) => (z - FLOOR.position[2] + d / 2) * kz
  // 땅: 군데군데 색이 다른 잔디 + 풀잎
  ctx.fillStyle = '#2a4a5c'
  ctx.fillRect(0, 0, size, size)
  for (let i = 0; i < 420; i += 1) {
    ctx.fillStyle = rand() < 0.5 ? 'rgba(58,104,104,0.2)' : 'rgba(18,34,66,0.22)'
    ctx.beginPath()
    ctx.ellipse(rand() * size, rand() * size, 14 + rand() * 46, 8 + rand() * 20, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  for (let i = 0; i < 2600; i += 1) {
    const x = rand() * size
    const y = rand() * size
    ctx.strokeStyle = rand() < 0.55 ? 'rgba(104,160,140,0.42)' : 'rgba(14,28,54,0.5)'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (rand() - 0.5) * 7, y - 5 - rand() * 7)
    ctx.stroke()
  }
  if (snowy) {
    ctx.fillStyle = '#ffffff'
    for (let i = 0; i < 150; i += 1) {
      const side = rand() < 0.5 ? -1 : 1
      ctx.beginPath()
      ctx.ellipse(px(side * (1.25 + rand() * 2.6)), pz(-6.6 + rand() * 10), 3 + rand() * 13, 2 + rand() * 5, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  // 길: 가장자리 턱 + 어긋나게 깐 네모 돌(돌마다 색·모서리가 다르다)
  const half = PATH_HALF
  const zFar = -6.2
  const zNear = 4.3
  ctx.fillStyle = '#26264c'
  ctx.fillRect(px(-half - 0.12), pz(zFar), (half + 0.12) * 2 * kx, pz(zNear) - pz(zFar))
  const rowDepth = 0.42
  let row = 0
  for (let z = zFar; z < zNear; z += rowDepth, row += 1) {
    const cols = 4
    const cell = (half * 2) / cols
    for (let c = -1; c <= cols; c += 1) {
      const x0 = Math.max(-half, -half + c * cell + (row % 2 ? cell / 2 : 0))
      const x1 = Math.min(half, -half + (c + 1) * cell + (row % 2 ? cell / 2 : 0))
      if (x1 - x0 < 0.05) continue
      const v = rand()
      ctx.fillStyle = `hsl(${234 + v * 18}, ${20 + v * 8}%, ${56 + rand() * 13}%)`
      const X = px(x0) + 3
      const Y = pz(z) + 3
      const W = (x1 - x0) * kx - 6
      const H = rowDepth * kz - 6
      ctx.beginPath()
      if (ctx.roundRect) ctx.roundRect(X, Y, W, H, 7)
      else ctx.rect(X, Y, W, H)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.2)'
      ctx.fillRect(X + 5, Y + 2, W - 10, 3)
      ctx.fillStyle = 'rgba(24,20,60,0.24)'
      ctx.fillRect(X + 4, Y + H - 5, W - 8, 4)
      for (let k = 0; k < 5; k += 1) {
        ctx.fillStyle = 'rgba(30,26,70,0.16)'
        ctx.fillRect(X + rand() * W * 0.9, Y + rand() * H * 0.85, 3 + rand() * 5, 2 + rand() * 3)
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let z = zFar; z < zNear; z += 0.62) {
      ctx.fillStyle = rand() < 0.5 ? '#a8a8d0' : '#9595c2'
      ctx.fillRect(px(side * (half + 0.06)) - 0.055 * kx, pz(z) + 2, 0.11 * kx, 0.62 * kz - 4)
    }
  }
  // 빛: 현관에서 로자리 발밑까지 퍼지는 따뜻한 빛줄기 — 길이 화면에서 가장 밝은 바닥이 된다.
  ctx.globalCompositeOperation = 'overlay'
  const beam = ctx.createLinearGradient(0, pz(zFar), 0, pz(2.6))
  beam.addColorStop(0, 'rgba(255,214,120,1)')
  beam.addColorStop(0.55, 'rgba(255,214,140,0.75)')
  beam.addColorStop(1, 'rgba(255,220,160,0.3)')
  ctx.fillStyle = beam
  ctx.beginPath()
  ctx.moveTo(px(-0.55), pz(zFar))
  ctx.lineTo(px(0.55), pz(zFar))
  ctx.lineTo(px(1.25), pz(2.6))
  ctx.lineTo(px(-1.25), pz(2.6))
  ctx.fill()
  ctx.globalCompositeOperation = 'screen'
  const pool = (x, z, r, color) => {
    ctx.save()
    ctx.translate(px(x), pz(z))
    ctx.scale(kx, kz)
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
    g.addColorStop(0, color)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(-r, -r, r * 2, r * 2)
    ctx.restore()
  }
  pool(0, 1.0, 1.7, 'rgba(255,226,160,0.55)')
  pool(-SCHOOL.gateX, SCHOOL.fenceZ + 0.2, 1.2, 'rgba(255,196,110,0.4)')
  pool(SCHOOL.gateX, SCHOOL.fenceZ + 0.2, 1.2, 'rgba(255,196,110,0.4)')
  ctx.globalCompositeOperation = 'source-over'
  // 버튼이 놓이는 맨 앞은 밤으로 가라앉힌다.
  const near = ctx.createLinearGradient(0, pz(1.7), 0, pz(3.9))
  near.addColorStop(0, 'rgba(12,14,40,0)')
  near.addColorStop(1, 'rgba(12,14,40,0.88)')
  ctx.fillStyle = near
  ctx.fillRect(0, pz(1.7), size, size)
}
const drawPlainYard = (ctx, px) => drawYard(ctx, px, false)
const drawSnowyYard = (ctx, px) => drawYard(ctx, px, true)

function PosterScenery({ season }) {
  const glowRef = useRef()
  const poolRef = useRef()
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: 0xfff3ba, transparent: true, opacity: 0.32, depthWrite: false }), [])
  const poolMat = useMemo(() => new THREE.MeshBasicMaterial({ color: 0xffe6a8, map: makeSoftPoolTexture(), transparent: true, opacity: 0.22, depthWrite: false }), [])
  useEffect(() => () => {
    mat.dispose()
    poolMat.map?.dispose()
    poolMat.dispose()
  }, [mat, poolMat])
  useFrame((state) => {
    const pulse = Math.sin(state.clock.elapsedTime * 1.6)
    if (glowRef.current) glowRef.current.material.opacity = 0.32 + pulse * 0.08
    if (poolRef.current) poolRef.current.material.opacity = 0.2 + pulse * 0.06
  })
  return (
    <>
      <TitleGround size={FLOOR.size} position={FLOOR.position} draw={season.snow ? drawSnowyYard : drawPlainYard} color={0x4a5a86} shadowOpacity={0.42} />
      <TitleSchool snow={season.snow} stringLights={season.christmas} />
      <mesh ref={glowRef} position={[0, 0.47, SCHOOL.towerFrontZ + 0.12]} material={mat}>
        <planeGeometry args={[0.94, 0.74]} />
      </mesh>
      <mesh ref={poolRef} position={[0, 0.015, -4.2]} rotation={[-Math.PI / 2, 0, 0]} material={poolMat} renderOrder={1}>
        <circleGeometry args={[1.9, 36]} />
      </mesh>
    </>
  )
}

// ── 하늘: 별·큰 달·먼 숲. 학교는 3D라 여기에는 하늘만 남는다 ──
const COLORS = Object.freeze({
  skyTop: '#0a0f33',
  sky: '#1c2763',
  skyLow: '#4a4a94',
  skyHorizon: '#8a6fae',
  forestFar: '#2c3571',
  forest: '#1a2450',
  moon: '#fff4c8',
  moonShade: '#f0e0a4',
})
const MOON = { cx: 180, cy: 172, r: 82 } // 시계탑 바로 뒤, 탑 꼭대기에 선 마틸다의 등 뒤
const CRATERS = [[-46, -20, 13], [44, -34, 9], [58, 6, 12], [-26, -52, 7], [-62, 18, 6]]
const FOREST_FAR = 'M-200 420 L-200 318 C-170 300 -140 322 -110 304 C-80 288 -50 316 -20 296 C6 280 30 306 60 300 L300 300 C330 306 352 278 380 296 C412 316 440 290 470 306 C500 320 530 300 560 318 L560 420 Z'
const FOREST = 'M-200 440 L-200 356 C-180 336 -160 352 -146 342 C-128 326 -108 350 -92 340 C-72 324 -56 348 -36 338 C-18 324 0 346 20 338 L340 338 C358 346 376 322 396 338 C414 350 432 326 450 340 C468 352 488 328 508 342 C524 352 540 338 560 356 L560 440 Z'

function PosterSky({ season, event }) {
  const { cx, cy, r } = MOON
  return (
    <>
      <defs>
        <NightSkyGradient stops={[[0.24, COLORS.skyTop], [0.62, COLORS.sky], [0.86, COLORS.skyLow], [1, COLORS.skyHorizon]]} />
        <radialGradient id="title-moon-glow">
          <stop offset="0.5" stopColor={COLORS.moon} stopOpacity="0.5" />
          <stop offset="0.72" stopColor="#b9b4ff" stopOpacity="0.2" />
          <stop offset="1" stopColor="#b9b4ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="-200" y="-200" width="760" height="600" fill="url(#title-night-sky)" />
      <rect x="-200" y="399" width="760" height="450" fill={COLORS.forest} />
      <g data-title-night-sky>
        <Stars />
        <circle cx={cx} cy={cy} r={r * 1.75} fill="url(#title-moon-glow)" />
        <circle data-title-moon cx={cx} cy={cy} r={r} fill={COLORS.moon} />
        {CRATERS.map(([x, y, size]) => <circle key={x} cx={cx + x} cy={cy + y} r={size} fill={COLORS.moonShade} />)}
        {season.christmas && <g transform={`translate(${cx - 58} ${cy - 14}) rotate(-8) scale(0.8)`}><SantaSleigh /></g>}
      </g>
      {event?.type === 'paperPlane' && <PaperPlane key={event.key} />}
      {event?.type === 'shootingStar' && <ShootingStar key={event.key} />}
      <path d={FOREST_FAR} fill={COLORS.forestFar} />
      <path d={FOREST} fill={COLORS.forest} {...STROKE} stroke={STAGE.cloud.stroke} />
    </>
  )
}

// 당당한 준비 자세: 한 팔은 번쩍 들고 다른 팔은 살짝 벌린다. 표준 모델이 매 프레임 팔 각도를 새로 쓴 뒤에 더하기만 한다.
export function standReady({ armL, armR }) {
  if (armR) {
    armR.rotation.x -= 2.6
    armR.rotation.z += 0.5
  }
  if (armL) armL.rotation.z += 0.45
}

const ROOF = SCHOOL.roofY + 0.05

export const posterLook = Object.freeze({
  id: 'poster',
  alwaysNight: true,
  logo: 'sky',
  chrome: LOBBY_CHROME,
  snowBehind: true,
  stage: () => STAGE,
  Scenery: PosterScenery,
  Sky: PosterSky,
  events: ['paperPlane', 'shootingStar'],
  peekWindows: 0,

  camera: { fov: 34, position: [0, 2.85, 12.5], target: [0, 1.05, 0] },
  castShiftX: 0,
  rootYaw: 0,
  chase: [0, 9],
  outlineBoost: 1.02,

  player: { position: [0, 0.896, 1.15], rotation: [-0.05, 0.2, 0], scale: 2.05, swayX: 0.012, glow: 0.42, pose: standReady },
  cast: {
    zombieE03Far: { position: [-2.06, 1.45, -6.85], scale: 0.42 }, // 불 켜진 2층 창
    zombieE02Far: { position: [2.32, 2.81, -6.6], scale: 0.44 }, // 지붕 오른쪽 끝
    zombieE01: { position: [-1.78, 0.24, -2.5], scale: 0.62 },
    zombieE02: { position: [1.78, 0.24, -2.5], scale: 0.58 },
    zombieE03: { position: [-0.94, 1.45, -6.85], scale: 0.4 },
    matilda: { position: [0, 3.4, -6.5], scale: 0.76 }, // 시계탑 꼭대기
    dogeTwist: { position: [-1.16, 0, 0.7], scale: 0.68, yaw: 0.3 },
    dogeDisco: { position: [1.16, 0, 0.7], scale: 0.68, yaw: -0.3 },
    duck: { position: [-0.66, 0.2, 0.92], rotation: [0, 0.28, -0.03] },
    chibiko: { position: [0.66, 0.27, 0.92], rotation: [0, -0.25, 0.02] },
    satellite: { position: [-2.3, 2.98, -7.1], rotation: [0.1, 0.5, 0.75], scale: 0.42 },
    zomlonbisk: { position: [1.5, 1.36, -6.85], yaw: -0.12, scale: 0.57, hop: 0.03, turn: 0.3 },
    students: [[-1.5, 1.53, -6.85, 0.08], [0.94, 1.53, -6.85, -0.1], [2.06, 1.53, -6.85, -0.16]],
  },
  sway: { zombie: 0.025, matilda: 0.03, boss: 0.03 },
  bossSlots: [
    { x: 0, z: -5.6, y: SCHOOL.balconyY, k: 0.78, shade: 'back' }, // 현관 위 발코니 — 로자리 바로 위, 가장 최근에 만난 보스
    { x: -1.14, z: -4.9, y: 0, k: 0.74, shade: 'back' }, // 계단 양옆
    { x: 1.14, z: -4.9, y: 0, k: 0.76, shade: 'back' },
    { x: -1.3, z: -6.7, y: ROOF, k: 0.7, shade: 'back' }, // 지붕 양쪽
    { x: 1.38, z: -6.7, y: ROOF, k: 0.7, shade: 'back' },
  ],
  props: {
    deskOverturned: { position: [-1.5, 0.02, -0.25], rotation: [0, 0.42, -0.06], scale: 0.36 },
    chairTilted: { position: [1.52, 0.02, -0.2], rotation: [0, -0.36, 0.04], scale: 0.42 },
    chairOverturned: { position: [-1.15, 0.02, -1.1], rotation: [0, 0.9, 0], scale: 0.4 },
    deskAbandoned: { position: [1.12, 0.05, -1.15], rotation: [0, -0.78, 0], scale: 0.4 },
    kaykitChair: { position: [-1.52, 0.02, -0.95], rotation: [0, 0.6, 0], scale: 0.42 },
    kaykitDesk: { position: [1.5, 0.05, -0.75], rotation: [0, -0.5, 0], scale: 0.4 },
  },
  // 시작 버튼 양옆 잔디: 화면 가장자리(edge)에서 inset만큼 안쪽 — 어느 폰에서도 잘리거나 버튼 뒤로 들어가지 않는다.
  tree: { edge: -1, inset: 0.285, z: 2.75, scale: 0.27 },
  snowman: { edge: 1, inset: 0.27, z: 2.75, yaw: -0.2, scale: 0.385 },
  streaks: [[[-0.8, 0.02, 0.2], [0.05, 1.8]], [[0.02, 0.02, -1.6], [0.05, 2.25]], [[0.8, 0.02, -0.2], [0.05, 1.75]]],

  // 니쿠오: 지붕 앞 턱을 달리다 시계탑 앞을 뛰어넘는다 — 마틸다의 발과 발코니 보스의 머리 사이.
  ride: { z: -6.25, y: ROOF, scale: 0.44, jump: 0.3, air: 1.1, swerve: 0.5 },
})
