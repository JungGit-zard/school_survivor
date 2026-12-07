// Stage 6 탈출 뒤 스토리 컷의 3D 장면(lib/stage6StoryScene.js 시간표). 대사·탭은 HUD의 Stage6StoryCut.jsx가 맡는다.
// - 로자리는 실제 플레이어 모델 그대로(카메라가 따라가므로 화면 가운데). 이 장면은 플레이어·카메라·줌을 건드리지 않는다.
// - 컷이 시작될 때만 배우를 마운트한다(평소 플레이에는 그릴 것이 없다). 좀비는 게임의 ZombieMesh(E01),
//   쓰러짐은 게임의 EnemyDeathCollapse를 그대로 쓴다. 시계는 performance.now() — 게임 시계는 클리어 순간 멈춘다.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import ZombieMesh from '../ZombieMesh.jsx'
import EnemyDeathCollapse from '../EnemyDeathCollapse.jsx'
import { ENEMY_SIZE_MULTIPLIER } from '../Enemy.jsx'
import { getSlashRibbonGeometry } from '../Weapons/BoxCutter.jsx'
import { RcSportsCar, StrangerStudentModel, createStrangerSlashMaterial } from './Stage6StrangerStudent.jsx'
import {
  STAGE6_STORY_FIGHT_DONE_MS,
  STAGE6_STORY_LEAVE_MS,
  STAGE6_STORY_RC_CAR,
  STAGE6_STORY_SLASHES,
  STAGE6_STORY_STUDENT,
  STAGE6_STORY_ZOMBIES,
  STAGE6_STORY_ZOMBIE_CREEP_SPEED,
  getStage6StoryToken,
  isStage6StoryZombieDown,
  stage6StoryState,
  subscribeStage6Story,
} from '../../lib/stage6StoryScene.js'

// 일반 좀비 그림 배율(Enemy.jsx: stats.scale × ENEMY_SIZE_MULTIPLIER × 0.333, E01 scale 1).
const ZOMBIE_VISUAL_SCALE = ENEMY_SIZE_MULTIPLIER * 0.333
// ZombieMesh 원점은 발보다 약 0.55(모델 단위) 위 — 바닥에 발이 닿게 올린다.
const ZOMBIE_BASE_Y = 0.55 * ZOMBIE_VISUAL_SCALE
const SLASH_REACH = 0.62

const clamp01 = (v) => Math.max(0, Math.min(1, v))
const easeOut = (t) => 1 - (1 - t) * (1 - t)
const easeIn = (t) => t * t
const lerp = (a, b, t) => a + (b - a) * t

function zombieOffsetAt(zombie, fightMs, fightCutMs) {
  const t = Math.min(fightMs, zombie.killMs, fightCutMs) / 1000
  // 로자리 쪽(-x)으로 천천히 다가온다.
  return [zombie.start[0] - STAGE6_STORY_ZOMBIE_CREEP_SPEED * t, zombie.start[1]]
}

function targetOffset(key, fightMs, fightCutMs) {
  const zombie = STAGE6_STORY_ZOMBIES.find((z) => z.key === key)
  return zombie ? zombieOffsetAt(zombie, fightMs, fightCutMs) : STAGE6_STORY_STUDENT.stand
}

function carWaypointOffset(to, fightMs, fightCutMs) {
  const [sx, sz] = STAGE6_STORY_STUDENT.stand
  if (to === 'student') return [sx + 0.12, sz + 0.28]
  if (to === 'studentSide') return [sx + 0.34, sz + 0.42]
  return targetOffset(to, fightMs, fightCutMs)
}

export default function Stage6StoryScene() {
  const token = useSyncExternalStore(subscribeStage6Story, getStage6StoryToken, () => 0)
  if (!token) return null
  return <Stage6StoryActors key={token} />
}

function Stage6StoryActors() {
  const anchor = useMemo(() => [stage6StoryState.anchorX, stage6StoryState.anchorZ], [])
  const studentRef = useRef(null)
  const parts = useRef({})
  const carRef = useRef(null)
  const wheels = useRef([])
  const slashRef = useRef(null)
  const zombieRefs = useRef([])
  const slashMat = useMemo(createStrangerSlashMaterial, [])
  useEffect(() => () => slashMat.dispose(), [slashMat])
  const [downMask, setDownMask] = useState(0)
  const downRef = useRef(0)
  const lastCar = useRef({ x: 0, z: 0, ok: false })
  const leaveFrom = useRef(null)

  useFrame((_, delta) => {
    const s = stage6StoryState
    if (!s.active) return
    const now = performance.now()
    const fightMs = now - s.fightStartMs
    const cut = s.fightCutMs
    const beat = s.beat
    const [ax, az] = anchor

    // 좀비 쓰러짐(시간표 또는 탭으로 끊은 순간).
    let mask = 0
    STAGE6_STORY_ZOMBIES.forEach((zombie, index) => {
      const down = isStage6StoryZombieDown(zombie, fightMs, cut)
      if (down) mask |= 1 << index
      const node = zombieRefs.current[index]
      if (!node || down) return
      const [ox, oz] = zombieOffsetAt(zombie, fightMs, cut)
      node.position.set(ax + ox, ZOMBIE_BASE_Y, az + oz)
      node.rotation.y = Math.atan2(-ox, -oz)
    })
    if (mask !== downRef.current) { downRef.current = mask; setDownMask(mask) }

    // 학생 위치·방향·포즈.
    const student = studentRef.current
    const p = parts.current
    let sx = STAGE6_STORY_STUDENT.stand[0]
    let sz = STAGE6_STORY_STUDENT.stand[1]
    let yaw = -0.55 // 싸움이 끝나면 로자리와 카메라 쪽을 본다(얼굴이 보이게).
    let run = 0
    let armSwing = 0
    let slashOpacity = 0
    let slashYaw = 0
    const fightOver = beat !== 'fight' || fightMs >= STAGE6_STORY_FIGHT_DONE_MS
    if (beat === 'fight') {
      if (fightMs < STAGE6_STORY_STUDENT.enterMs) {
        const k = easeOut(clamp01(fightMs / STAGE6_STORY_STUDENT.enterMs))
        sx = lerp(STAGE6_STORY_STUDENT.enterFrom[0], sx, k)
        sz = lerp(STAGE6_STORY_STUDENT.enterFrom[1], sz, k)
        yaw = -Math.PI / 2
        run = 1
      } else if (!fightOver) {
        yaw = Math.PI * 0.5 // 좀비 쪽
      }
      for (const slash of STAGE6_STORY_SLASHES) {
        if (fightMs < slash.fromMs || fightMs > slash.toMs || fightMs > cut) continue
        const k = (fightMs - slash.fromMs) / (slash.toMs - slash.fromMs)
        const [tx, tz] = targetOffset(slash.target, fightMs, cut)
        const dx = tx - sx
        const dz = tz - sz
        const len = Math.hypot(dx, dz) || 1
        const lunge = Math.sin(k * Math.PI) * Math.min(0.4, Math.max(0, len - 0.45))
        sx += (dx / len) * lunge
        sz += (dz / len) * lunge
        yaw = Math.atan2(dx, dz)
        // 팔: 들어 올렸다가(0~0.35) 앞으로 크게 벤다(0.35~0.7) → 복귀.
        armSwing = k < 0.35 ? -2.6 * (k / 0.35) : k < 0.7 ? lerp(-2.6, -0.6, (k - 0.35) / 0.35) : lerp(-0.6, 0, (k - 0.7) / 0.3)
        const sk = clamp01((k - 0.35) / 0.4)
        slashOpacity = k >= 0.35 ? clamp01(sk / 0.2) * (1 - clamp01((sk - 0.45) / 0.55)) : 0
        slashYaw = yaw
      }
    } else if (beat === 'leave') {
      if (!leaveFrom.current) leaveFrom.current = [sx, sz]
      const k = easeIn(clamp01((now - s.beatStartMs) / STAGE6_STORY_LEAVE_MS))
      sx = lerp(leaveFrom.current[0], STAGE6_STORY_STUDENT.exitTo[0], k)
      sz = lerp(leaveFrom.current[1], STAGE6_STORY_STUDENT.exitTo[1], k)
      yaw = Math.atan2(STAGE6_STORY_STUDENT.exitTo[0] - leaveFrom.current[0], STAGE6_STORY_STUDENT.exitTo[1] - leaveFrom.current[1])
      run = 1.4
    }
    if (student) {
      student.visible = beat === 'fight' || beat === 'leave'
      student.position.set(ax + sx, 0, az + sz)
      student.rotation.y = yaw
      const cycle = now * 0.018 * Math.max(run, 0.001)
      const bob = run > 0 ? Math.abs(Math.sin(cycle)) * 0.05 : Math.sin(now * 0.004) * 0.008
      student.position.y = bob
      if (p.legL) p.legL.rotation.x = run > 0 ? Math.sin(cycle) * 0.8 : 0
      if (p.legR) p.legR.rotation.x = run > 0 ? -Math.sin(cycle) * 0.8 : 0
      if (p.armL) p.armL.rotation.x = run > 0 ? -Math.sin(cycle) * 0.7 : (fightOver ? 0 : -0.35)
      if (p.armR) {
        p.armR.rotation.x = armSwing !== 0 ? armSwing : run > 0 ? Math.sin(cycle) * 0.7 : fightOver ? -0.15 : -0.7
        p.armR.rotation.z = armSwing !== 0 ? 0.25 : 0
      }
      if (p.body) p.body.rotation.x = run > 0 ? 0.18 : armSwing < -1 ? -0.08 : 0
      if (p.head) p.head.rotation.y = fightOver && beat === 'fight' ? 0.25 : 0
    }

    const slash = slashRef.current
    if (slash) {
      slashMat.opacity = slashOpacity
      slash.visible = slashOpacity > 0.01
      slash.position.set(ax + sx, 0.24, az + sz)
      slash.rotation.y = slashYaw
      slash.scale.set(SLASH_REACH, 1, SLASH_REACH)
    }

    // 리모콘 스포츠카.
    const car = carRef.current
    if (car) {
      let cx
      let cz
      let visible = true
      if (beat === 'fight' && fightMs < STAGE6_STORY_RC_CAR.launchMs && fightMs < cut) {
        visible = false
        cx = sx; cz = sz
      } else if (beat === 'fight' && fightMs < STAGE6_STORY_FIGHT_DONE_MS && fightMs < cut) {
        const wps = STAGE6_STORY_RC_CAR.waypoints
        let i = 0
        while (i < wps.length - 2 && fightMs >= wps[i + 1].atMs) i += 1
        const a = wps[i]
        const b = wps[i + 1]
        const k = clamp01((fightMs - a.atMs) / (b.atMs - a.atMs))
        const [x0, z0] = carWaypointOffset(a.to, fightMs, cut)
        const [x1, z1] = carWaypointOffset(b.to, fightMs, cut)
        const dx = x1 - x0
        const dz = z1 - z0
        const len = Math.hypot(dx, dz) || 1
        // 직선이 아니라 옆으로 휘며 달려 '부웅' 하고 들이받는 느낌을 준다.
        const swerve = Math.sin(k * Math.PI) * 0.35 * (i % 2 === 0 ? 1 : -1)
        cx = lerp(x0, x1, k) + (-dz / len) * swerve
        cz = lerp(z0, z1, k) + (dx / len) * swerve
      } else if (beat === 'leave') {
        // 학생 옆에서 같이 달려 나간다.
        cx = sx + 0.25
        cz = sz + 0.35
      } else if (beat === 'fight') {
        ;[cx, cz] = carWaypointOffset('studentSide', fightMs, cut)
      } else {
        visible = false
        cx = sx; cz = sz
      }
      car.visible = visible
      const wx = ax + cx
      const wz = az + cz
      const last = lastCar.current
      if (last.ok) {
        const mx = wx - last.x
        const mz = wz - last.z
        const moved = Math.hypot(mx, mz)
        if (moved > 1e-4) {
          car.rotation.y = Math.atan2(mx, mz)
          for (const wheel of wheels.current) if (wheel) wheel.rotation.x += moved / 0.062
        }
      } else {
        car.rotation.y = -Math.PI / 2
      }
      last.x = wx; last.z = wz; last.ok = visible
      car.position.set(wx, 0, wz)
    }
    void delta
  })

  return (
    <group name="stage6-story-scene">
      <group ref={studentRef} visible={false}>
        <StrangerStudentModel parts={parts} />
      </group>
      <group ref={carRef} visible={false}>
        <RcSportsCar wheelsRef={wheels} />
      </group>
      <mesh ref={slashRef} geometry={getSlashRibbonGeometry()} material={slashMat} renderOrder={20} visible={false} />
      {STAGE6_STORY_ZOMBIES.map((zombie, index) => {
        const down = (downMask & (1 << index)) !== 0
        if (!down) {
          return (
            <group key={zombie.key} ref={(node) => { zombieRefs.current[index] = node }} position={[anchor[0] + zombie.start[0], ZOMBIE_BASE_Y, anchor[1] + zombie.start[1]]}>
              <group scale={ZOMBIE_VISUAL_SCALE}>
                <ZombieMesh type={zombie.type} />
              </group>
            </group>
          )
        }
        const killAt = Math.min(zombie.killMs, stage6StoryState.fightCutMs)
        const [ox, oz] = zombieOffsetAt(zombie, killAt, Infinity)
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
