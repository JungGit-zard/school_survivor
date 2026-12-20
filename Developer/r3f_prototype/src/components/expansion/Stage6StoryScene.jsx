// Stage 6 탈출 뒤 스토리 컷의 3D 장면 — 위기의 로자리를 구하는 노란 머리 미남 학생(lib/stage6StoryScene.js 시간표).
// 대사·탭은 HUD의 Stage6StoryCut.jsx가 맡는다.
// - 로자리는 실제 플레이어 모델 그대로(카메라가 따라가므로 화면 가운데). 자세(움찔·뒤로 물러섬·돌아봄·고개 갸웃)는
//   stage6StoryRosari에 써 두면 Player.jsx가 모델 그룹에만 준다(물리 몸체·좌표 불변).
// - 카메라: stage6StoryCamera.x에 팬 오프셋을 써 두면 Game.jsx가 일반 추적 목표에 더한다 — 줌·높이·각도는 그대로, 미끄러지기만.
// - 컷이 시작될 때만 배우를 마운트한다(평소 플레이에는 그릴 것이 없다). 좀비는 게임의 ZombieMesh(E01),
//   쓰러짐은 게임의 EnemyDeathCollapse를 그대로 쓴다. 시계는 performance.now() — 게임 시계는 클리어 순간 멈춘다.
// - 펑!: 섬광 + 땅 링 + 연기 덩어리 + 파편 + 「펑!」 글자(툰, 짧게). 소리는 기존 효과음 재사용(stage8PopBlast 「뻥!」).
// - 이 장면이 만든 재질은 언마운트 때 해제한다. 학생 GLB·효과음은 Stage 6 판이 시작될 때 미리 받아 둔다.
// - 판 도중 로딩 금지(2026-12-20 Terry, 12-21 쓸기): 이 컷을 쓰는 스테이지(데이터 storyCuts에 'stage6Rescue')는 진입 예열이
//   아래 registerPrewarm 스텁으로 컷 재질(학생 얼굴 셰이더 포함)을 컴파일하고 글자 텍스처(「펑!」·「?」)를 올린다.
//   글자 텍스처는 모듈에 한 번만 만들어 두고(getStoryCutTextTexture) 컷과 스텁이 같은 객체를 쓴다 — 컷마다 새로 만들지 않는다.
import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import ZombieMesh from '../ZombieMesh.jsx'
import EnemyDeathCollapse from '../EnemyDeathCollapse.jsx'
import { ENEMY_SIZE_MULTIPLIER } from '../Enemy.jsx'
import { getSlashRibbonGeometry } from '../Weapons/BoxCutter.jsx'
import { RcSportsCar, StrangerStudentModel, createStrangerFaceMaterial, createStrangerSlashMaterial, preloadStrangerStudentModel } from './Stage6StrangerStudent.jsx'
import { createMaterialStubs, registerPrewarm } from '../../lib/runtimePrewarm.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import { preloadSfx } from '../../lib/sfxRegistry.js'
import { getLocale } from '../../lib/i18n.js'
import { toonMat } from '../../lib/toon.js'
import { GAME_CAMERA_BACK, GAME_CAMERA_HEIGHT } from '../../lib/gameCameraFraming.js'
import {
  STAGE6_STORY_BEAT_START_MS,
  STAGE6_STORY_FLAG_ID,
  STAGE6_STORY_LEAVE_MS,
  STAGE6_STORY_LUNGE,
  STAGE6_STORY_RC_CAR,
  STAGE6_STORY_SLASHES,
  STAGE6_STORY_STUDENT,
  STAGE6_STORY_TIMELINE,
  STAGE6_STORY_ZOMBIES,
  getStage6StoryCameraPanX,
  getStage6StoryTimelineMs,
  getStage6StoryToken,
  getStage6StoryZombieOffset,
  stage6StoryCamera,
  stage6StoryEaseInOut,
  stage6StoryRosari,
  stage6StoryState,
  subscribeStage6Story,
} from '../../lib/stage6StoryScene.js'

export const STAGE6_STORY_SFX = Object.freeze({ boom: 'stage8PopBlast', cutter: 'boxCutterHit', ram: 'gagCartonPop' })

// 일반 좀비 그림 배율(Enemy.jsx: stats.scale × ENEMY_SIZE_MULTIPLIER × 0.333, E01 scale 1).
const ZOMBIE_VISUAL_SCALE = ENEMY_SIZE_MULTIPLIER * 0.333
// ZombieMesh 원점은 발보다 약 0.55(모델 단위) 위 — 바닥에 발이 닿게 올린다.
const ZOMBIE_BASE_Y = 0.55 * ZOMBIE_VISUAL_SCALE
const SLASH_REACH = 0.62
const BOOM_MS = 950
const BOOM_TEXT = Object.freeze({ ko: '펑!', en: 'POW!', ja: 'ボン!' })
const QUESTION_STYLE = Object.freeze({ color: '#fff6d8', stroke: '#2b2140', font: 'bold 190px system-ui, sans-serif' })

const clamp01 = (v) => Math.max(0, Math.min(1, v))
const easeOut = (t) => 1 - (1 - t) * (1 - t)
const easeIn = (t) => t * t
const lerp = (a, b, t) => a + (b - a) * t
const ease = stage6StoryEaseInOut

// 화면 가운데 줄의 바닥 반폭(월드). 학생은 이 바깥에 서 있다가 카메라가 다가간다(폰·PC 모두 처음엔 화면 밖).
function getGroundHalfWidth(camera) {
  const vfov = ((camera?.fov || 30) * Math.PI) / 180
  return (Math.hypot(GAME_CAMERA_BACK, GAME_CAMERA_HEIGHT) * Math.tan(vfov / 2) * (camera?.aspect || 1)) / (camera?.zoom || 1)
}

export default function Stage6StoryScene() {
  const token = useSyncExternalStore(subscribeStage6Story, getStage6StoryToken, () => 0)
  // Stage 6 판 동안 미리 받아 둔다: 컷 첫 프레임에 내려받기·디코드가 끼지 않게.
  useEffect(() => {
    preloadStrangerStudentModel()
    preloadSfx(Object.values(STAGE6_STORY_SFX))
  }, [])
  if (!token) return null
  return <Stage6StoryActors key={token} />
}

// 컷 글자 텍스처(256² 캔버스). 같은 글자·모양은 한 번만 만들어 모듈에 둔다 — 예전에는 컷이 돌 때마다 새로 만들어 그 순간 GPU에 올렸다
// (2026-12-20 쓸기, 컷 시작 +3.6 s). 진입 예열 스텁(아래 registerPrewarm)이 같은 객체를 물고 있어 진입 때 올라가고,
// 컷은 이미 올라간 텍스처를 쓴다. 작은 캔버스 몇 장이라 버리지 않는다(버리면 다음 컷이 판 도중 다시 올린다).
const textTextureCache = new Map()
export function getStoryCutTextTexture(text, { color = '#ffe14a', stroke = '#2a1206', size = 256, font = 'bold 150px system-ui, sans-serif' } = {}) {
  if (typeof document === 'undefined') return null
  const key = `${text}|${color}|${stroke}|${size}|${font}`
  const cached = textTextureCache.get(key)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = font
  ctx.lineJoin = 'round'
  ctx.lineWidth = size * 0.09
  ctx.strokeStyle = stroke
  ctx.strokeText(text, size / 2, size / 2 + size * 0.03)
  ctx.fillStyle = color
  ctx.fillText(text, size / 2, size / 2 + size * 0.03)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.name = `story-cut-text:${text}`
  textTextureCache.set(key, tex)
  return tex
}

/** 이 컷 장면이 소유하는 재질 묶음(장면과 진입 예열 스텁이 같은 함수로 만든다 — 키가 같아야 예열한 프로그램을 그대로 쓴다). */
export function createStage6StoryMaterials() {
  const boomText = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false })
  boomText.map = getStoryCutTextTexture(BOOM_TEXT[getLocale()] ?? BOOM_TEXT.ko)
  const question = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false })
  question.map = getStoryCutTextTexture('?', QUESTION_STYLE)
  return {
    slash: createStrangerSlashMaterial(),
    flash: new THREE.MeshBasicMaterial({ color: 0xfff2a8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    ring: new THREE.MeshBasicMaterial({ color: 0xffa630, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false }),
    puff: (() => { const m = toonMat(0xf1ece2, 0.35); m.transparent = true; m.depthWrite = false; return m })(),
    debris: toonMat(0x3b3340, 0.05),
    boomText,
    question,
  }
}

// 진입 예열(lib/runtimePrewarm.js): 이 컷을 쓰는 스테이지(데이터 storyCuts)에서만 고른다. 학생 얼굴 셰이더 + 컷 소유 재질 전부 +
// 글자 텍스처(재질 map — 진입 예열이 올린다). 학생 몸·외곽선·RC카·좀비는 게임 툰/외곽선과 같은 프로그램이라 따로 두지 않는다.
registerPrewarm({
  key: `story-cut:${STAGE6_STORY_FLAG_ID}`,
  when: { storyCuts: [STAGE6_STORY_FLAG_ID] },
  create: () => {
    const mats = createStage6StoryMaterials()
    return createMaterialStubs(`story-cut-${STAGE6_STORY_FLAG_ID}-prewarm`, [createStrangerFaceMaterial, ...Object.values(mats).map((m) => () => m)])
  },
  source: 'components/expansion/Stage6StoryScene.jsx',
})

function Stage6StoryActors() {
  const { camera } = useThree()
  const anchor = useMemo(() => [stage6StoryState.anchorX, stage6StoryState.anchorZ], [])
  const side = useMemo(() => stage6StoryState.side, [])
  const halfWidth = useMemo(() => getGroundHalfWidth(camera), [camera])
  const studentOffX = side * (halfWidth + STAGE6_STORY_STUDENT.offscreenMargin)
  const exitX = -side * (halfWidth + STAGE6_STORY_STUDENT.exitBeyondMargin)

  const studentRef = useRef(null)
  const parts = useRef({})
  const carRef = useRef(null)
  const wheels = useRef([])
  const slashRef = useRef(null)
  const zombieRefs = useRef([])
  const boomRef = useRef(null)
  const boomParts = useRef({ puffs: [], debris: [] })
  const boomTextRef = useRef(null)
  const questionRef = useRef(null)
  const firedSfx = useRef(new Set())
  const lastCar = useRef({ x: 0, z: 0, ok: false, yaw: -Math.PI / 2 })
  const [downMask, setDownMask] = useState(0)
  const downRef = useRef(0)

  // 이 장면 소유 재질(해제 대상). 글자 텍스처는 모듈 캐시 것이라 해제하지 않는다.
  const mats = useMemo(() => createStage6StoryMaterials(), [])
  const geos = useMemo(() => ({
    sphere: new THREE.IcosahedronGeometry(1, 1),
    ring: new THREE.RingGeometry(0.75, 1, 24),
    debris: new THREE.BoxGeometry(0.07, 0.07, 0.07),
    plane: new THREE.PlaneGeometry(1, 1),
  }), [])
  const boomTexture = mats.boomText.map
  const questionTexture = mats.question.map
  useEffect(() => () => {
    Object.values(mats).forEach((m) => m.dispose())
    Object.values(geos).forEach((g) => g.dispose())
    stage6StoryRosari.active = false
    stage6StoryCamera.x = 0
    stage6StoryCamera.z = 0
  }, [mats, geos])

  // 파편 방향(고정).
  const debrisDirs = useMemo(() => Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2 + 0.4
    return [Math.cos(a), 0.9 + (i % 3) * 0.35, Math.sin(a)]
  }), [])
  const puffDirs = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const a = (i / 7) * Math.PI * 2
    return [Math.cos(a), Math.sin(a)]
  }), [])

  const lunger = STAGE6_STORY_ZOMBIES.find((z) => z.lunger)
  const hitX = STAGE6_STORY_LUNGE.reach[0] * side // 펑 자리 = 덮치던 좀비가 닿을 뻔한 자리
  const hitZ = STAGE6_STORY_LUNGE.reach[1]

  useFrame(() => {
    const s = stage6StoryState
    if (!s.active) return
    const now = performance.now()
    const T = getStage6StoryTimelineMs(now)
    const beat = s.beat
    const [ax, az] = anchor
    const tl = STAGE6_STORY_TIMELINE
    const B = STAGE6_STORY_BEAT_START_MS
    const auto = beat === 'threat' || beat === 'scream' || beat === 'reveal' || beat === 'rush'

    // 카메라 팬(자동 박자 동안만).
    stage6StoryCamera.x = auto ? getStage6StoryCameraPanX(T, studentOffX) : 0
    stage6StoryCamera.z = 0

    // ── 좀비 ──
    let mask = 0
    STAGE6_STORY_ZOMBIES.forEach((zombie, index) => {
      const collapseMs = zombie.lunger ? zombie.killMs + STAGE6_STORY_LUNGE.blownMs : zombie.killMs
      const down = T >= collapseMs
      if (down) mask |= 1 << index
      const node = zombieRefs.current[index]
      if (!node || down) return
      let [ox, oz] = getStage6StoryZombieOffset(zombie, T, side)
      let y = ZOMBIE_BASE_Y
      let lean = 0
      let squash = 1
      let spin = 0
      if (zombie.lunger) {
        if (T >= tl.lungeCrouchMs && T < tl.lungeLeapMs) {
          const k = (T - tl.lungeCrouchMs) / (tl.lungeLeapMs - tl.lungeCrouchMs)
          squash = 1 - 0.18 * Math.sin(k * Math.PI * 0.5)
          lean = 0.25 * k
        } else if (T >= tl.lungeLeapMs && T < zombie.killMs) {
          const k = (T - tl.lungeLeapMs) / (zombie.killMs - tl.lungeLeapMs)
          y += Math.sin(Math.min(1, k * 1.15) * Math.PI) * STAGE6_STORY_LUNGE.hop
          lean = 0.75
        } else if (T >= zombie.killMs) {
          // 펑 — 날아간다.
          const k = clamp01((T - zombie.killMs) / STAGE6_STORY_LUNGE.blownMs)
          ox = lerp(hitX, STAGE6_STORY_LUNGE.blownTo[0] * side, easeOut(k))
          oz = lerp(hitZ, STAGE6_STORY_LUNGE.blownTo[1], easeOut(k))
          y += Math.sin(k * Math.PI) * STAGE6_STORY_LUNGE.blownHop
          spin = k * Math.PI * 2.5 * -side
          lean = -0.6
        }
      }
      node.position.set(ax + ox, y, az + oz)
      node.rotation.set(lean, Math.atan2(-ox, -oz) + spin, 0, 'YXZ')
      node.scale.set(1, squash, 1)
    })
    if (mask !== downRef.current) { downRef.current = mask; setDownMask(mask) }

    // 소리: 자연스럽게 지나간 순간만(탭으로 건너뛴 경우 한꺼번에 울리지 않게).
    const fire = (key, atMs, id) => {
      if (firedSfx.current.has(key) || T < atMs) return
      firedSfx.current.add(key)
      if (T - atMs < 220) emitSfx({ id })
    }
    fire('boom', tl.boomMs, STAGE6_STORY_SFX.boom)
    for (const z of STAGE6_STORY_ZOMBIES) {
      if (z.lunger) continue
      fire(z.key, z.killMs, z.killedBy === 'cutter' ? STAGE6_STORY_SFX.cutter : STAGE6_STORY_SFX.ram)
    }

    // ── 학생 ──
    const student = studentRef.current
    const p = parts.current
    let sx = studentOffX
    let sz = STAGE6_STORY_STUDENT.revealZ
    let yaw = Math.atan2(-side, 0.8) // 로자리 쪽 + 카메라 쪽으로 살짝(얼굴이 보이게)
    let run = 0
    let armSwing = 0
    let remoteUp = 0
    let slashOpacity = 0
    let slashYaw = 0
    let headTilt = 0
    let visible = beat !== 'thought'
    const path = STAGE6_STORY_STUDENT.path
    const pathTo = (wp) => [wp.to[0] * side, wp.to[1]]
    if (auto) {
      if (T < B.rush) {
        // 화면 밖에서 리모콘으로 RC카를 몬다 → 카메라가 오면 리모콘을 든 채 잠깐 멈춤.
        const driving = T >= tl.carEnterMs && T < tl.carHomeMs
        remoteUp = driving ? 1 : T >= tl.carHomeMs ? 0.75 : 0.4
        headTilt = T >= tl.carHomeMs ? 0.12 : 0
        // 카메라가 닿으면 얼굴이 보이게 카메라 쪽으로 몸을 돌린 채 리모콘을 들고 선다(공개 컷).
        if (T >= B.reveal) yaw = Math.atan2(-side * 0.45, 1)
      } else if (T < path[0].atMs) {
        const k = easeOut(clamp01((T - B.rush) / (path[0].atMs - B.rush)))
        const [tx, tz] = pathTo(path[0])
        sx = lerp(studentOffX, tx, k)
        sz = lerp(STAGE6_STORY_STUDENT.revealZ, tz, k)
        yaw = Math.atan2(tx - studentOffX, tz - STAGE6_STORY_STUDENT.revealZ)
        run = 1.5
        remoteUp = 0.3
      } else {
        let i = 0
        while (i < path.length - 2 && T >= path[i + 1].atMs) i += 1
        const a = path[i]
        const b = path[i + 1] ?? a
        const k = b.atMs > a.atMs ? clamp01((T - a.atMs) / (b.atMs - a.atMs)) : 1
        const [x0, z0] = pathTo(a)
        const [x1, z1] = pathTo(b)
        const moving = Math.hypot(x1 - x0, z1 - z0) > 0.05 && k < 1
        sx = lerp(x0, x1, ease(k))
        sz = lerp(z0, z1, ease(k))
        if (moving) { yaw = Math.atan2(x1 - x0, z1 - z0); run = 1.5 } else { yaw = Math.atan2(-sx, -sz) }
        remoteUp = 0.3
      }
      for (const slash of STAGE6_STORY_SLASHES) {
        if (T < slash.fromMs || T > slash.toMs) continue
        const k = (T - slash.fromMs) / (slash.toMs - slash.fromMs)
        const target = STAGE6_STORY_ZOMBIES.find((z) => z.key === slash.target)
        const [tx, tz] = getStage6StoryZombieOffset(target, T, side)
        const dx = tx - sx
        const dz = tz - sz
        const len = Math.hypot(dx, dz) || 1
        const lunge = Math.sin(k * Math.PI) * Math.min(0.4, Math.max(0, len - 0.45))
        sx += (dx / len) * lunge
        sz += (dz / len) * lunge
        yaw = Math.atan2(dx, dz)
        run = 0
        // 팔: 들어 올렸다가(0~0.35) 앞으로 크게 벤다(0.35~0.7) → 복귀.
        armSwing = k < 0.35 ? -2.6 * (k / 0.35) : k < 0.7 ? lerp(-2.6, -0.6, (k - 0.35) / 0.35) : lerp(-0.6, 0, (k - 0.7) / 0.3)
        const sk = clamp01((k - 0.35) / 0.4)
        slashOpacity = k >= 0.35 ? clamp01(sk / 0.2) * (1 - clamp01((sk - 0.45) / 0.55)) : 0
        slashYaw = yaw
      }
    } else if (beat === 'ask') {
      ;[sx, sz] = [STAGE6_STORY_STUDENT.askStand[0] * side, STAGE6_STORY_STUDENT.askStand[1]]
      // 로자리를 돌아본다(얼굴이 카메라 쪽으로 조금 보이게).
      yaw = Math.atan2(-sx, -sz + 0.6)
      headTilt = 0.1
    } else if (beat === 'leave') {
      const [fx, fz] = [STAGE6_STORY_STUDENT.askStand[0] * side, STAGE6_STORY_STUDENT.askStand[1]]
      const k = easeIn(clamp01((now - s.beatStartMs) / STAGE6_STORY_LEAVE_MS))
      sx = lerp(fx, exitX, k)
      sz = lerp(fz, -0.6, k)
      yaw = Math.atan2(exitX - fx, -0.6 - fz)
      run = 1.6
    }
    if (student) {
      student.visible = visible
      const cycle = now * 0.018 * Math.max(run, 0.001)
      const bob = run > 0 ? Math.abs(Math.sin(cycle)) * 0.05 : Math.sin(now * 0.004) * 0.008
      student.position.set(ax + sx, bob, az + sz)
      student.rotation.y = yaw
      if (p.legL) p.legL.rotation.x = run > 0 ? Math.sin(cycle) * 0.8 : 0
      if (p.legR) p.legR.rotation.x = run > 0 ? -Math.sin(cycle) * 0.8 : 0
      if (p.armL) {
        // 왼손 리모콘: 몰 때는 가슴 앞으로 들고 엄지를 까딱인다.
        const jiggle = remoteUp >= 1 ? Math.sin(now * 0.035) * 0.06 : 0
        p.armL.rotation.x = run > 0 ? -Math.sin(cycle) * 0.6 - remoteUp * 0.5 : -1.15 * remoteUp + jiggle
        p.armL.rotation.z = remoteUp > 0 && run === 0 ? 0.25 * remoteUp : 0
      }
      if (p.armR) {
        p.armR.rotation.x = armSwing !== 0 ? armSwing : run > 0 ? Math.sin(cycle) * 0.7 : -0.12
        p.armR.rotation.z = armSwing !== 0 ? -0.25 : 0
      }
      if (p.body) p.body.rotation.x = run > 0 ? 0.16 : armSwing < -1 ? -0.08 : 0
      if (p.head) {
        p.head.rotation.z = headTilt * side
        p.head.rotation.x = remoteUp >= 1 ? 0.12 : 0
      }
    }

    const slash = slashRef.current
    if (slash) {
      mats.slash.opacity = slashOpacity
      slash.visible = slashOpacity > 0.01
      slash.position.set(ax + sx, 0.24, az + sz)
      slash.rotation.y = slashYaw
      slash.scale.set(SLASH_REACH, 1, SLASH_REACH)
    }

    // ── RC카 ──
    const car = carRef.current
    if (car) {
      let cx = studentOffX + side * 0.3
      let cz = STAGE6_STORY_STUDENT.revealZ + 0.4
      let fixedYaw = null
      let carVisible = beat !== 'thought'
      const zombiePos = (key) => {
        const z = STAGE6_STORY_ZOMBIES.find((zz) => zz.key === key)
        return getStage6StoryZombieOffset(z, T, side)
      }
      const point = (to) => {
        if (to === 'student') return [sx + 0.12 * side, sz + 0.3]
        if (to === 'studentSide') return [sx + 0.34 * side, sz + 0.42]
        if (Array.isArray(to)) return [to[0] * side, to[1]]
        return zombiePos(to)
      }
      if (auto && T >= tl.carEnterMs && T < tl.boomMs) {
        // 화면 밖에서 덮치는 좀비에게로 '부웅' — 가속하며 들이받는다.
        const k = easeIn(clamp01((T - tl.carEnterMs) / (tl.boomMs - tl.carEnterMs)))
        cx = lerp(studentOffX, hitX + side * 0.18, k)
        cz = lerp(STAGE6_STORY_RC_CAR.hitY, hitZ, k)
      } else if (auto && T >= tl.boomMs && T < tl.carBackMs) {
        // 튕겨 나온다(뒤로 밀리며 빙글).
        const k = easeOut(clamp01((T - tl.boomMs) / (tl.carBackMs - tl.boomMs)))
        cx = hitX + side * (0.18 + 0.7 * k)
        cz = hitZ + 0.12 * k
        fixedYaw = -side * Math.PI / 2 + Math.sin(k * Math.PI) * 0.9 * side
      } else if (auto && T >= tl.carBackMs && T < tl.carHomeMs) {
        const k = ease(clamp01((T - tl.carBackMs) / (tl.carHomeMs - tl.carBackMs)))
        cx = lerp(hitX + side * 0.88, studentOffX + side * 0.3, k)
        cz = lerp(hitZ + 0.12, STAGE6_STORY_STUDENT.revealZ + 0.4, k)
      } else if (auto && T >= B.rush) {
        const wps = STAGE6_STORY_RC_CAR.rush
        let i = 0
        while (i < wps.length - 2 && T >= wps[i + 1].atMs) i += 1
        const a = wps[i]
        const b = wps[i + 1]
        const k = clamp01((T - a.atMs) / (b.atMs - a.atMs))
        const [x0, z0] = point(a.to)
        const [x1, z1] = point(b.to)
        const dx = x1 - x0
        const dz = z1 - z0
        const len = Math.hypot(dx, dz) || 1
        const swerve = Math.sin(k * Math.PI) * 0.3 * (i % 2 === 0 ? 1 : -1)
        cx = lerp(x0, x1, k) + (-dz / len) * swerve
        cz = lerp(z0, z1, k) + (dx / len) * swerve
      } else if (beat === 'ask' || beat === 'leave') {
        ;[cx, cz] = point('studentSide')
      } else if (auto && T < tl.carEnterMs) {
        ;[cx, cz] = [studentOffX + side * 0.3, STAGE6_STORY_STUDENT.revealZ + 0.4]
      }
      car.visible = carVisible
      const wx = ax + cx
      const wz = az + cz
      const last = lastCar.current
      if (last.ok) {
        const mx = wx - last.x
        const mz = wz - last.z
        const moved = Math.hypot(mx, mz)
        if (fixedYaw !== null) last.yaw = fixedYaw
        else if (moved > 1e-3) last.yaw = Math.atan2(mx, mz)
        if (moved > 1e-4) for (const wheel of wheels.current) if (wheel) wheel.rotation.x += moved / 0.05
      } else {
        last.yaw = -side * Math.PI / 2
      }
      car.rotation.y = last.yaw
      last.x = wx; last.z = wz; last.ok = carVisible
      car.position.set(wx, 0, wz)
    }

    // ── 펑! ──
    const boom = boomRef.current
    const bt = T - tl.boomMs
    const boomOn = auto && bt >= 0 && bt < BOOM_MS
    if (boom) {
      boom.visible = boomOn
      if (boomOn) {
        boom.position.set(ax + hitX, 0, az + hitZ)
        const bp = boomParts.current
        const fk = clamp01(bt / 120)
        if (bp.flash) {
          bp.flash.scale.setScalar(0.12 + 0.6 * easeOut(fk))
          mats.flash.opacity = bt < 120 ? 1 : 1 - clamp01((bt - 120) / 260)
        }
        if (bp.ring) {
          bp.ring.scale.setScalar(0.2 + 1.1 * easeOut(clamp01(bt / 450)))
          mats.ring.opacity = 0.9 * (1 - clamp01(bt / 450))
        }
        const pk = clamp01(bt / 700)
        mats.puff.opacity = 1 - clamp01((bt - 250) / 550)
        bp.puffs.forEach((puff, i) => {
          if (!puff) return
          const [dx, dz] = puffDirs[i]
          const r = 0.1 + 0.36 * easeOut(pk)
          puff.position.set(dx * r, 0.12 + 0.25 * easeOut(pk), dz * r * 0.8)
          puff.scale.setScalar(0.1 + 0.16 * easeOut(clamp01(bt / 300)))
        })
        const dt = bt / 1000
        bp.debris.forEach((d, i) => {
          if (!d) return
          const [dx, vy, dz] = debrisDirs[i]
          d.visible = bt < 700
          d.position.set(dx * 1.6 * dt, Math.max(0.03, 0.15 + vy * 3.2 * dt - 9 * dt * dt), dz * 1.6 * dt)
          d.rotation.set(dt * 14, dt * 9, 0)
        })
      }
    }
    const text = boomTextRef.current
    if (text) {
      text.visible = boomOn && !!boomTexture
      if (text.visible) {
        const pop = bt < 160 ? easeOut(bt / 160) * 1.3 : bt < 260 ? lerp(1.3, 1, (bt - 160) / 100) : 1
        text.position.set(ax + hitX, 0.95 + 0.15 * clamp01(bt / BOOM_MS), az + hitZ)
        text.quaternion.copy(camera.quaternion)
        text.scale.setScalar(0.62 * pop)
        mats.boomText.opacity = 1 - clamp01((bt - 700) / 250)
      }
    }

    // ── 로자리 자세 ──
    const pose = stage6StoryRosari
    pose.active = true
    const tremble = (beat === 'threat' || beat === 'scream') && T < tl.boomMs ? Math.sin(now * 0.06) * 0.012 : 0
    const lungerPos = getStage6StoryZombieOffset(lunger, Math.min(T, lunger.killMs), side)
    let lookX = lungerPos[0]
    let lookZ = lungerPos[1]
    let back = 0
    let lean = 0
    let tilt = 0
    if (auto && T < tl.boomMs) {
      back = 0.1 * ease(T / B.scream) + (T >= tl.lungeLeapMs ? 0.12 * ease((T - tl.lungeLeapMs) / (tl.boomMs - tl.lungeLeapMs)) : 0)
      lean = -0.08 * ease(T / B.scream) - (T >= tl.lungeCrouchMs ? 0.14 : 0)
    } else if (auto && T < B.rush) {
      // 펑 → RC카가 돌아가는 쪽(학생 쪽)을 본다.
      lookX = side * 2
      lookZ = 0.4
      back = 0.22 * (1 - ease((T - tl.boomMs) / 600))
    } else if (auto || beat === 'ask' || beat === 'leave') {
      lookX = sx
      lookZ = sz
    } else if (beat === 'thought') {
      // 그가 사라진 쪽을 보며 고개를 갸웃.
      lookX = exitX
      lookZ = -0.6
      tilt = -0.17 * side * ease((now - s.beatStartMs) / 350)
    }
    const len = Math.hypot(lookX, lookZ) || 1
    pose.yaw = Math.atan2(lookX, lookZ)
    pose.lean = lean
    pose.tilt = tilt
    pose.dx = -(lookX / len) * back + tremble
    pose.dz = -(lookZ / len) * back

    // ── 「?」 ──
    const q = questionRef.current
    if (q) {
      q.visible = beat === 'thought' && !!questionTexture
      if (q.visible) {
        const k = (now - s.beatStartMs) / 1000
        const pop = k < 0.16 ? easeOut(k / 0.16) * 1.25 : k < 0.28 ? lerp(1.25, 1, (k - 0.16) / 0.12) : 1
        q.position.set(ax + pose.dx + 0.16 * -side, 1.32 + Math.sin(k * 4) * 0.03, az + pose.dz)
        q.quaternion.copy(camera.quaternion)
        q.scale.setScalar(0.52 * pop)
      }
    }
  })

  return (
    <group name="stage6-story-scene">
      <group ref={studentRef} visible={false}>
        <Suspense fallback={null}>
          <StrangerStudentModel parts={parts} />
        </Suspense>
      </group>
      <group ref={carRef} visible={false}>
        <RcSportsCar wheelsRef={wheels} />
      </group>
      <mesh ref={slashRef} geometry={getSlashRibbonGeometry()} material={mats.slash} renderOrder={20} visible={false} />
      <group ref={boomRef} visible={false} name="stage6-story-boom">
        <mesh ref={(n) => { boomParts.current.flash = n }} geometry={geos.sphere} material={mats.flash} position={[0, 0.22, 0]} renderOrder={30} />
        <mesh ref={(n) => { boomParts.current.ring = n }} geometry={geos.ring} material={mats.ring} position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={29} />
        {puffDirs.map((_, i) => (
          <mesh key={`p${i}`} ref={(n) => { boomParts.current.puffs[i] = n }} geometry={geos.sphere} material={mats.puff} renderOrder={31} />
        ))}
        {debrisDirs.map((_, i) => (
          <mesh key={`d${i}`} ref={(n) => { boomParts.current.debris[i] = n }} geometry={geos.debris} material={mats.debris} />
        ))}
      </group>
      <mesh ref={boomTextRef} geometry={geos.plane} material={mats.boomText} renderOrder={40} visible={false} />
      <mesh ref={questionRef} geometry={geos.plane} material={mats.question} renderOrder={40} visible={false} />
      {STAGE6_STORY_ZOMBIES.map((zombie, index) => {
        const down = (downMask & (1 << index)) !== 0
        if (!down) {
          const [ox, oz] = getStage6StoryZombieOffset(zombie, 0, side)
          return (
            <group key={zombie.key} ref={(node) => { zombieRefs.current[index] = node }} position={[anchor[0] + ox, ZOMBIE_BASE_Y, anchor[1] + oz]}>
              <group scale={ZOMBIE_VISUAL_SCALE}>
                <ZombieMesh type={zombie.type} />
              </group>
            </group>
          )
        }
        const [ox, oz] = zombie.lunger
          ? [STAGE6_STORY_LUNGE.blownTo[0] * side, STAGE6_STORY_LUNGE.blownTo[1]]
          : getStage6StoryZombieOffset(zombie, zombie.killMs, side)
        return (
          <EnemyDeathCollapse
            key={`${zombie.key}-down`}
            id={`stage6-story-${zombie.key}`}
            type={zombie.type}
            position={[anchor[0] + ox, ZOMBIE_BASE_Y, anchor[1] + oz]}
            visualScale={ZOMBIE_VISUAL_SCALE}
            intensity={zombie.killedBy === 'rcCar' ? 'heavy' : 'medium'}
          />
        )
      })}
    </group>
  )
}
