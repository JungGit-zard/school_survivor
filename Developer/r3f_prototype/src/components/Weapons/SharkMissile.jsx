import { useCallback, useEffect, useRef, useState } from 'react'
import { usePlayingFrame } from '../../lib/usePlayingFrame.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import { VFX_BURST, spawnVfxBurst } from '../../lib/vfxBursts.js'
import * as THREE from 'three'
import { createMaterialStubs, registerPrewarm } from '../../lib/runtimePrewarm.js'
import { playerArmActionState, playerPos, screenBounds } from '../../lib/refs.js'
import { startPlayerArmAction } from '../../lib/playerArmAction.js'
import { useGameStore } from '../../store/useGameStore.js'
import { outlineMat, toonMat, inflateScale } from '../../lib/toon.js'
import { getWeaponGeo, lazyWeaponAssets } from '../../lib/weaponModelCache.js'
import { applyRadialDamage } from '../../lib/weaponTargeting.js'
import { findSharkMissileClusterTarget } from '../../lib/sharkMissileTargeting.js'
import { SHARK_DART, canFireSharkMissile, createSharkMissileLaunch, isSharkHomingPhase, pickSharkWanderPoint, shortestAngleDelta } from '../../lib/sharkMissileRuntime.js'
import StudioTunedGroup from '../StudioTunedGroup.jsx'

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
function clampToScreen(x, z, margin = 0) {
  return {
    x: clamp(x, screenBounds.minX + margin, screenBounds.maxX - margin),
    z: clamp(z, screenBounds.minZ + margin, screenBounds.maxZ - margin),
  }
}

let _sharkMissileId = 0

function reportSharkMissileDebug(type, payload = {}) {
  if (typeof window === 'undefined') return
  if (!Array.isArray(window.__sharkMissileDebug)) return
  window.__sharkMissileDebug.push({ type, payload })
}

// 상어 미사일은 발사마다 마운트된다. 재질·지오메트리는 모듈 싱글턴으로 모든 발사가 공유한다
// (Pencil.jsx getPencilModelAssets와 같은 이유, lib/weaponModelCache.js). 같은 Studio 아이템
// 'weapon-shark-missile' 안에서만 쓰이므로 튜닝 결과는 발사마다 같다.
const getSharkAssets = lazyWeaponAssets(() => ({
  bodyMat: toonMat(0x1f9af5, 0.18),
  topMat: toonMat(0x38c7ff, 0.22),
  bellyMat: toonMat(0xf4fbff, 0.06),
  finMat: toonMat(0x1478ce, 0.16),
  engineMat: toonMat(0xb8c2d6, 0.14),
  stripeMat: toonMat(0xf5392f, 0.28),
  toothMat: toonMat(0xfff4db, 0.05),
  eyeMat: toonMat(0xfff7e8, 0.08),
  pupilMat: toonMat(0x151515, 0.0),
  smileMat: toonMat(0x5b0f28, 0.04),
  tongueMat: toonMat(0xff7a9e, 0.12),
  blushMat: toonMat(0xff8aa8, 0.12),
  outMat: outlineMat(0.96),
}))

// 화염은 Studio 그룹 밖에 있고 투명도가 고정이라 발사마다 새로 만들 이유가 없다.
const getSharkFlameAssets = lazyWeaponAssets(() => ({
  flameMat: new THREE.MeshBasicMaterial({
    color: 0xff7b1c,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
  }),
  coreMat: new THREE.MeshBasicMaterial({
    color: 0xffe08a,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  }),
}))

function SharkPart({ args, position, rotation, material, outlineScale = [1.08, 1.08, 1.08] }) {
  const { outMat } = getSharkAssets()
  const geometry = getWeaponGeo('box', ...args)
  return (
    <group position={position} rotation={rotation}>
      <mesh material={outMat} scale={inflateScale(outlineScale)} geometry={geometry} />
      <mesh material={material} geometry={geometry} />
    </group>
  )
}

function SharkEllipsoidPart({ args, position, rotation, material, outlineScale = [1.08, 1.08, 1.08] }) {
  const { outMat } = getSharkAssets()
  const geometry = getWeaponGeo('sphere', 1, 18, 10)
  return (
    <group position={position} rotation={rotation} scale={args}>
      <mesh material={outMat} scale={inflateScale(outlineScale)} geometry={geometry} />
      <mesh material={material} geometry={geometry} />
    </group>
  )
}

function SharkTriFinPart({ args, position, rotation, material, outlineScale = [1.08, 1.08, 1.08] }) {
  const { outMat } = getSharkAssets()
  const geometry = getWeaponGeo('cone', 1, 1, 3)
  return (
    <group position={position} rotation={rotation} scale={args}>
      <mesh material={outMat} scale={inflateScale(outlineScale)} geometry={geometry} />
      <mesh material={material} geometry={geometry} />
    </group>
  )
}

export function SharkMissileModel() {
  const {
    bodyMat, topMat, bellyMat, finMat, engineMat, stripeMat, toothMat,
    eyeMat, pupilMat, smileMat, tongueMat, blushMat, outMat,
  } = getSharkAssets()

  return (
    <StudioTunedGroup itemId="weapon-shark-missile">
      <group scale={[0.62, 0.62, 0.62]}>
      <SharkEllipsoidPart args={[0.34, 0.28, 0.58]} position={[0, 0, 0.02]} material={bodyMat} />
      <SharkEllipsoidPart args={[0.31, 0.1, 0.34]} position={[0, 0.12, 0.05]} material={topMat} outlineScale={[1.05, 1.12, 1.06]} />
      <SharkEllipsoidPart args={[0.29, 0.15, 0.4]} position={[0, -0.13, 0.25]} material={bellyMat} outlineScale={[1.05, 1.1, 1.06]} />

        <mesh material={outMat} position={[0, 0.005, 0.47]} scale={[0.264, 0.192, 0.24]} geometry={getWeaponGeo('sphere', 1, 18, 8)} />
        <mesh material={bodyMat} position={[0, 0.005, 0.47]} scale={[0.22, 0.16, 0.2]} geometry={getWeaponGeo('sphere', 1, 18, 8)} />

      <SharkTriFinPart args={[0.065, 0.42, 0.24]} position={[0, 0.32, -0.08]} rotation={[0.05, 0, 0]} material={finMat} outlineScale={[1.12, 1.08, 1.1]} />
      <SharkTriFinPart args={[0.085, 0.50, 0.24]} position={[-0.4, 0, 0.05]} rotation={[0.35, 0.18, 1.1]} material={finMat} outlineScale={[1.1, 1.08, 1.1]} />
      <SharkTriFinPart args={[0.085, 0.50, 0.24]} position={[0.4, 0, 0.05]} rotation={[0.35, -0.18, -1.1]} material={finMat} outlineScale={[1.1, 1.08, 1.1]} />

      <SharkEllipsoidPart args={[0.3, 0.22, 0.12]} position={[0, 0, -0.5]} material={engineMat} />
      <SharkPart args={[0.38, 0.055, 0.13]} position={[0, 0.075, -0.42]} rotation={[0, 0, -0.55]} material={stripeMat} outlineScale={[1.03, 1.05, 1.04]} />
      <SharkPart args={[0.38, 0.055, 0.13]} position={[0, -0.075, -0.42]} rotation={[0, 0, 0.55]} material={stripeMat} outlineScale={[1.03, 1.05, 1.04]} />

      <mesh material={outMat} scale={inflateScale([1.08, 1.08, 1.08])} position={[0, 0, -0.76]} rotation={[-Math.PI / 2, 0, 0]} geometry={getWeaponGeo('cone', 0.23, 0.42, 4)} />
      <mesh material={engineMat} position={[0, 0, -0.76]} rotation={[-Math.PI / 2, 0, 0]} geometry={getWeaponGeo('cone', 0.23, 0.42, 4)} />

      {[-0.085, 0, 0.085].map((x) => (
        <mesh key={x} material={toothMat} position={[x, 0.006, 0.707]} rotation={[Math.PI, 0, 0]} geometry={getWeaponGeo('cone', 0.022, 0.045, 3)} />
      ))}

      <mesh material={eyeMat} position={[-0.18, 0.105, 0.63]} rotation={[0, 0.35, 0]} scale={[0.10, 0.12, 0.024]} geometry={getWeaponGeo('sphere', 1, 14, 8)} />
      <mesh material={pupilMat} position={[-0.19, 0.098, 0.656]} rotation={[0, 0.35, 0]} scale={[0.058, 0.07, 0.014]} geometry={getWeaponGeo('sphere', 1, 10, 6)} />
      <mesh material={eyeMat} position={[0.18, 0.105, 0.63]} rotation={[0, -0.35, 0]} scale={[0.10, 0.12, 0.024]} geometry={getWeaponGeo('sphere', 1, 14, 8)} />
      <mesh material={pupilMat} position={[0.19, 0.098, 0.656]} rotation={[0, -0.35, 0]} scale={[0.058, 0.07, 0.014]} geometry={getWeaponGeo('sphere', 1, 10, 6)} />
      {[-0.205, 0.205].map((x) => (
        <mesh key={`shark-eye-spark-${x}`} material={eyeMat} position={[x, 0.13, 0.674]} scale={[0.021, 0.024, 0.012]} geometry={getWeaponGeo('sphere', 1, 8, 4)} />
      ))}
      <mesh material={smileMat} position={[0, -0.045, 0.675]} scale={[0.145, 0.082, 0.028]} geometry={getWeaponGeo('sphere', 1, 18, 10)} />
      <mesh material={tongueMat} position={[0.015, -0.079, 0.698]} scale={[0.075, 0.032, 0.014]} geometry={getWeaponGeo('sphere', 1, 10, 5)} />
      {[-0.24, 0.24].map((x) => (
        <mesh key={`shark-blush-${x}`} material={blushMat} position={[x, -0.01, 0.61]} rotation={[0, x < 0 ? 0.32 : -0.32, 0]} scale={[0.035, 0.018, 0.01]} geometry={getWeaponGeo('sphere', 1, 8, 4)} />
      ))}
      </group>
    </StudioTunedGroup>
  )
}

export function FlameTrail({ flameRef }) {
  const { flameMat, coreMat } = getSharkFlameAssets()

  return (
    <group ref={flameRef} position={[0, 0, -0.9]}>
      <mesh material={flameMat} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4} geometry={getWeaponGeo('cone', 0.14, 0.5, 4)} />
      <mesh material={coreMat} rotation={[-Math.PI / 2, 0, 0]} scale={[0.55, 0.7, 0.55]} renderOrder={5} geometry={getWeaponGeo('cone', 0.12, 0.45, 4)} />
    </group>
  )
}

// dart 비행 2단계 (파라미터 정본: sharkMissileRuntime.js SHARK_DART)
// ① 방랑(0~1.05s): 화면 안 랜덤 웨이포인트를 오가는 "어디로 갈지 모르는" 지그재그
// ② 귀소(1.05~1.5s): 밀집지역으로 급선회 → 도착 즉시 or 1.5s에 폭발
// 이전 방식(밀집점만 220ms 재조준)은 표적이 고정점이라 도착 후 제자리 궤도
// 선회(≈3바퀴)로 보이는 문제가 있었다.

function SharkMissileProjectile({ id, start, initialTarget, damage, radius, range, speed = SHARK_DART.SPEED, homingStartMultiplier = 1, onExplode }) {
  const groupRef = useRef(null)
  const ageRef = useRef(0)
  const targetRef = useRef(initialTarget)
  const retargetAtRef = useRef(0)
  const posRef = useRef({ x: start[0], y: start[1], z: start[2] })
  const explodedRef = useRef(false)
  const flameRef = useRef(null)

  const initDx = initialTarget.x - start[0]
  const initDz = initialTarget.z - start[2]
  const initDist = Math.hypot(initDx, initDz)
  const yawRef = useRef(initDist > 0.001 ? Math.atan2(initDx / initDist, initDz / initDist) : 0)

  usePlayingFrame((_, delta) => {
    if (!groupRef.current || explodedRef.current) return
    ageRef.current += delta
    const nowMs = ageRef.current * 1000
    const p = posRef.current
    const homing = isSharkHomingPhase(ageRef.current, homingStartMultiplier)

    const explode = () => {
      explodedRef.current = true
      onExplode(id, { x: p.x, z: p.z, damage, radius })
    }

    // 총 비행 시간 만료 → 현재 위치에서 폭발
    if (ageRef.current >= SHARK_DART.DURATION_SEC) { explode(); return }

    const target = targetRef.current
    let dx = target.x - p.x
    let dz = target.z - p.z
    let dist = Math.hypot(dx, dz)

    if (homing) {
      // 귀소: 밀집점 추적, 도착 즉시 폭발 (제자리 궤도 선회 방지)
      if (nowMs >= retargetAtRef.current) {
        const next = findSharkMissileClusterTarget({ range, radius })
        if (next) targetRef.current = clampToScreen(next.x, next.z)
        retargetAtRef.current = nowMs + 150
      }
      if (dist < SHARK_DART.HOMING_HIT_DIST) { explode(); return }
    } else if (nowMs >= retargetAtRef.current || dist < SHARK_DART.WANDER_ARRIVE_DIST) {
      // 방랑: 주기 만료 또는 웨이포인트 도착 → 화면 안 새 랜덤 지점
      targetRef.current = pickSharkWanderPoint(screenBounds)
      retargetAtRef.current = nowMs + SHARK_DART.WANDER_RETARGET_MS
      dx = targetRef.current.x - p.x
      dz = targetRef.current.z - p.z
      dist = Math.hypot(dx, dz)
    }

    if (dist > 0.1) {
      const desiredYaw = Math.atan2(dx / dist, dz / dist)
      const turnRate = homing ? SHARK_DART.TURN_RATE_HOMING : SHARK_DART.TURN_RATE_WANDER
      yawRef.current += shortestAngleDelta(yawRef.current, desiredYaw) * Math.min(1, delta * turnRate)
    }

    const prevX = p.x
    const prevZ = p.z
    p.x += Math.sin(yawRef.current) * speed * delta
    p.z += Math.cos(yawRef.current) * speed * delta
    // 화면 밖 이탈 방지 — 클램프 후 yaw도 보정해 벽면 허깅 방지
    const sc = clampToScreen(p.x, p.z)
    if (sc.x !== p.x || sc.z !== p.z) {
      const cdx = sc.x - prevX
      const cdz = sc.z - prevZ
      if (Math.hypot(cdx, cdz) > 0.001) yawRef.current = Math.atan2(cdx, cdz)
    }
    p.x = sc.x
    p.z = sc.z
    p.y = start[1] + Math.sin(ageRef.current * 10) * 0.04

    groupRef.current.position.set(p.x, p.y, p.z)
    groupRef.current.rotation.set(0.06 * Math.sin(ageRef.current * 8), yawRef.current, 0.16 * Math.sin(ageRef.current * 5))
    if (flameRef.current) {
      const pulse = 0.72 + Math.sin(ageRef.current * 32) * 0.16
      flameRef.current.scale.setScalar(pulse)
    }
  })

  return (
    <group ref={groupRef} position={start}>
      <SharkMissileModel />
      <FlameTrail flameRef={flameRef} />
    </group>
  )
}

export function SharkMissileWeapon() {
  const [missiles, setMissiles] = useState([])
  const activeMissilesRef = useRef([])
  const lastFireRef = useRef(0)
  const phase = useGameStore((s) => s.phase)
  const weapons = useGameStore((s) => s.weapons)

  // Dropped by a replacement card mid-flight: clear the in-flight dart so re-acquiring the weapon does
  // not relaunch it from its old start point (same bug class as balanceqa F1).
  const active = !!weapons.sharkMissile?.active
  useEffect(() => {
    if (active) return
    activeMissilesRef.current = []
    setMissiles([])
  }, [active])

  const explode = useCallback((id, blast) => {
    activeMissilesRef.current = activeMissilesRef.current.filter((item) => item.id !== id)
    setMissiles([...activeMissilesRef.current])
    reportSharkMissileDebug('explode', blast)

    emitSfx({ id: 'sharkHit', volume: 0.72 })
    applyRadialDamage({
      x: blast.x,
      z: blast.z,
      radius: blast.radius,
      damage: blast.damage,
      knockback: 3.6,
      knockbackMs: 150,
      deathStyleOverride: 'shatter5',
      canCrit: false,
      damageType: 'explosive',
      attackTags: ['radial', 'explosive', 'missile'],
    })

    // Terry 2026-11-15 pick: CodeManu explosion flipbook (codemanu.itch.io/vfx-free-pack) replaces the
    // old blue disc + orange ring. Pooled in BurstVfxLayer — no React mount per explosion.
    spawnVfxBurst(VFX_BURST.SHARK_EXPLOSION, blast.x, 0, blast.z, blast.radius)
  }, [])

  usePlayingFrame(({ clock }) => {
    const w = weapons.sharkMissile
    const now = clock.elapsedTime * 1000
    if (!canFireSharkMissile({
      phase,
      weapon: w,
      nowMs: now,
      lastFireMs: lastFireRef.current,
      activeMissileCount: activeMissilesRef.current.length,
    })) return

    const radius = w.radius ?? 1.8
    const range = w.range ?? 28
    const rawTarget = findSharkMissileClusterTarget({ range, radius })
    if (!rawTarget) {
      reportSharkMissileDebug('no-target', { range, radius })
      return
    }

    const target = clampToScreen(rawTarget.x, rawTarget.z)

    lastFireRef.current = now
    emitSfx({ id: 'sharkFire' })
    startPlayerArmAction(playerArmActionState, 'guidedMissileThrow', now)

    const next = createSharkMissileLaunch({
      id: ++_sharkMissileId,
      playerPosition: playerPos,
      target,
      weapon: w,
    })
    reportSharkMissileDebug('launch', next)
    activeMissilesRef.current = [next]
    setMissiles([next])
  })

  if (!weapons.sharkMissile?.active) return null

  return (
    <>
      {missiles.map((missile) => (
        <SharkMissileProjectile key={missile.id} {...missile} onExplode={explode} />
      ))}
    </>
  )
}

// 진입 예열(lib/runtimePrewarm.js, 2026-12-20 일반성 규칙): 상어 미사일 불꽃(투명 앞면, 모델 싱글턴 — 버리지 않는다)과 폭발(투명 양면)은 발사 때 처음 그려진다.
// 무기 풀(stageRunProfile.weaponIds)에 이 무기가 있는 스테이지면 같은 키의 숨긴 스텁을 진입 때 붙여 둔다.
registerPrewarm({
  key: 'weapon-fx:SharkMissile.jsx',
  when: { weapons: ['sharkMissile'] },
  create: () => createMaterialStubs('shark-missile-fx', [
    () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  ], { shared: [getSharkFlameAssets().flameMat, getSharkFlameAssets().coreMat] }),
  source: 'components/Weapons/SharkMissile.jsx',
})
