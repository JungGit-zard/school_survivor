import { useCallback, useEffect, useMemo, useRef } from 'react'
import { usePlayingFrame } from '../../lib/usePlayingFrame.js'
import { createEffectSlotPool, runEntryFixedSteps, usePlayingRawFrame, useRenderFrameCounter } from '../../lib/effectSlotPool.js'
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

// 상어 미사일 슬롯은 무기 장착 때 고정 개수만 마운트된다(아래 풀). 재질·지오메트리는 모듈 싱글턴으로 모든 슬롯이 공유한다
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

// ── 풀(2026-12-21, graphics-methodology 3.2·3.3·3.8) ───────────────────────────────────────────────
// 예전: 발사마다 SharkMissileProjectile(상어 모델 메시 ~40개 + StudioTunedGroup 한 번 + 화염 + 프레임 콜백)을 React로 마운트했다.
// 지금: 무기를 장착할 때 상어 슬롯을 고정 개수만 마운트해 숨겨 두고, 발사는 평범한 목록 항목이 슬롯을 빌려 ref로 그린다.
// 비행·폭발·피해는 목록에서 예전 콜백 본문 그대로 돈다(lib/effectSlotPool.js runEntryFixedSteps: 항목마다 자기 고정 스텝 시계,
// 발사 다음 렌더 프레임부터 = 예전 setMissiles 커밋 뒤 마운트 시점). 폭발 그림은 예전처럼 BurstVfxLayer 풀이 그린다.
// 동시에 나는 상어 = 1(canFireSharkMissile: 날고 있는 상어가 있으면 발사하지 않는다, activeMissilesRef = [next]). 여유 1.
export const SHARK_MISSILE_VISUAL_SLOTS = 2

// 슬롯 하나 = 예전 SharkMissileProjectile의 그림 트리 그대로(같은 Studio 아이템·같은 자식 순서). 무기 장착 때 한 번 마운트된다.
function SharkMissileSlot({ slot }) {
  const refs = slot.refs
  return (
    <group ref={(node) => { refs.group = node }} visible={false}>
      <SharkMissileModel />
      <FlameTrail flameRef={(node) => { refs.flame = node }} />
    </group>
  )
}

function createSharkMissileEntry(launch, bornFrame) {
  const { start, initialTarget } = launch
  const initDx = initialTarget.x - start[0]
  const initDz = initialTarget.z - start[2]
  const initDist = Math.hypot(initDx, initDz)
  return {
    ...launch,
    speed: launch.speed === undefined ? SHARK_DART.SPEED : launch.speed, // 예전 prop 기본값(speed = SHARK_DART.SPEED)과 같은 규칙
    homingStartMultiplier: launch.homingStartMultiplier === undefined ? 1 : launch.homingStartMultiplier,
    bornFrame,
    startDelayFrames: 1, // 예전 setMissiles(useState) 커밋 다음 프레임에 마운트됐다
    clock: null,
    visual: null,
    age: 0,
    target: initialTarget,
    retargetAt: 0,
    pos: { x: start[0], y: start[1], z: start[2] },
    exploded: false,
    yaw: initDist > 0.001 ? Math.atan2(initDx / initDist, initDz / initDist) : 0,
    // 예전 프레임 콜백이 그룹·화염에 바로 쓰던 값. 렌더 프레임마다 슬롯에 옮긴다(마지막 스텝 값 = 예전 화면).
    look: { stepped: false, x: start[0], y: start[1], z: start[2], rx: 0, ry: 0, rz: 0, flameScale: 1 },
  }
}

// 예전 SharkMissileProjectile의 usePlayingFrame 본문(한 고정 스텝). 그룹·화염 쓰기는 entry.look에 담는다.
function stepSharkMissile(entry, delta, onExplode) {
  if (entry.exploded) return
  entry.age += delta
  const nowMs = entry.age * 1000
  const p = entry.pos
  const { start, damage, radius, range, speed, homingStartMultiplier } = entry
  const homing = isSharkHomingPhase(entry.age, homingStartMultiplier)

  const explode = () => {
    entry.exploded = true
    onExplode(entry, { x: p.x, z: p.z, damage, radius })
  }

  // 총 비행 시간 만료 → 현재 위치에서 폭발
  if (entry.age >= SHARK_DART.DURATION_SEC) { explode(); return }

  const target = entry.target
  let dx = target.x - p.x
  let dz = target.z - p.z
  let dist = Math.hypot(dx, dz)

  if (homing) {
    // 귀소: 밀집점 추적, 도착 즉시 폭발 (제자리 궤도 선회 방지)
    if (nowMs >= entry.retargetAt) {
      const next = findSharkMissileClusterTarget({ range, radius })
      if (next) entry.target = clampToScreen(next.x, next.z)
      entry.retargetAt = nowMs + 150
    }
    if (dist < SHARK_DART.HOMING_HIT_DIST) { explode(); return }
  } else if (nowMs >= entry.retargetAt || dist < SHARK_DART.WANDER_ARRIVE_DIST) {
    // 방랑: 주기 만료 또는 웨이포인트 도착 → 화면 안 새 랜덤 지점
    entry.target = pickSharkWanderPoint(screenBounds)
    entry.retargetAt = nowMs + SHARK_DART.WANDER_RETARGET_MS
    dx = entry.target.x - p.x
    dz = entry.target.z - p.z
    dist = Math.hypot(dx, dz)
  }

  if (dist > 0.1) {
    const desiredYaw = Math.atan2(dx / dist, dz / dist)
    const turnRate = homing ? SHARK_DART.TURN_RATE_HOMING : SHARK_DART.TURN_RATE_WANDER
    entry.yaw += shortestAngleDelta(entry.yaw, desiredYaw) * Math.min(1, delta * turnRate)
  }

  const prevX = p.x
  const prevZ = p.z
  p.x += Math.sin(entry.yaw) * speed * delta
  p.z += Math.cos(entry.yaw) * speed * delta
  // 화면 밖 이탈 방지 — 클램프 후 yaw도 보정해 벽면 허깅 방지
  const sc = clampToScreen(p.x, p.z)
  if (sc.x !== p.x || sc.z !== p.z) {
    const cdx = sc.x - prevX
    const cdz = sc.z - prevZ
    if (Math.hypot(cdx, cdz) > 0.001) entry.yaw = Math.atan2(cdx, cdz)
  }
  p.x = sc.x
  p.z = sc.z
  p.y = start[1] + Math.sin(entry.age * 10) * 0.04

  const look = entry.look
  look.stepped = true
  look.x = p.x; look.y = p.y; look.z = p.z
  look.rx = 0.06 * Math.sin(entry.age * 8); look.ry = entry.yaw; look.rz = 0.16 * Math.sin(entry.age * 5)
  look.flameScale = 0.72 + Math.sin(entry.age * 32) * 0.16
}

// 슬롯 초기 상태 = 예전 새 마운트(그룹 위치 start, 회전 0, 화염 스케일 1).
function resetSharkMissileSlot(slot, entry) {
  const { group, flame } = slot.refs
  if (group) {
    group.visible = false
    group.position.set(entry.start[0], entry.start[1], entry.start[2])
    group.rotation.set(0, 0, 0)
  }
  flame?.scale.setScalar(1)
}

function applySharkMissileLook(slot, look) {
  const { group, flame } = slot.refs
  if (!group) return
  group.visible = true
  group.position.set(look.x, look.y, look.z)
  group.rotation.set(look.rx, look.ry, look.rz)
  flame?.scale.setScalar(look.flameScale)
}

function hideSharkMissileSlot(slot) {
  if (slot?.refs.group) slot.refs.group.visible = false
}

export function SharkMissileWeapon() {
  const frameRef = useRenderFrameCounter()
  const missilePool = useMemo(() => createEffectSlotPool(SHARK_MISSILE_VISUAL_SLOTS, 'shark-missile'), [])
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
    missilePool.releaseAll()
  }, [active, missilePool])

  const explode = useCallback((entry, blast) => {
    activeMissilesRef.current = activeMissilesRef.current.filter((item) => item !== entry)
    hideSharkMissileSlot(entry.visual)
    missilePool.release(entry.visual)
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
  }, [missilePool])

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
    const entry = createSharkMissileEntry(next, frameRef.current)
    resetSharkMissileSlot(missilePool.acquire(entry), entry)
    activeMissilesRef.current = [entry]
  })

  // 예전 상어 컴포넌트들의 프레임 콜백(무기 콜백 뒤, 목록 순서). 폭발이 목록을 바꾸므로 스냅샷을 돈다.
  usePlayingRawFrame((_, delta) => {
    const missiles = activeMissilesRef.current
    if (missiles.length === 0) return
    const frame = frameRef.current
    for (let i = 0; i < missiles.length; i += 1) {
      const entry = missiles[i]
      if (entry.exploded) continue
      runEntryFixedSteps(entry, frame, delta, (e, fixedDelta) => stepSharkMissile(e, fixedDelta, explode))
      // 고정 스텝이 돈 프레임의 마지막 값을 화면에 쓴다(예전 콜백이 스텝마다 쓰던 것의 마지막 값).
      if (!entry.exploded && entry.visual && entry.look.stepped) applySharkMissileLook(entry.visual, entry.look)
    }
  })

  if (!weapons.sharkMissile?.active) return null

  return (
    <>
      {missilePool.slots.map((slot) => <SharkMissileSlot key={slot.index} slot={slot} />)}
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
