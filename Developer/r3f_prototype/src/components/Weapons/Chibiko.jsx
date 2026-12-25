import { useCallback, useEffect, useMemo, useRef } from 'react'
import { emitSfx } from '../../lib/sfxEvents.js'
import * as THREE from 'three'
import { useGameStore } from '../../store/useGameStore.js'
import { playerPos } from '../../lib/refs.js'
import {
  createChibikoAttackConfig,
  createChibikoTrail,
  getChibikoTrailTarget,
  recordChibikoTrailPoint,
} from '../../lib/chibiko.js'
import { usePlayingFrame } from '../../lib/usePlayingFrame.js'
import { createWeaponTargetScratch, resolveWeaponTarget, scanClosestEnemiesInto, scanSweptCapsuleEnemiesInto } from '../../lib/weaponTargeting.js'
import { applyEnemyHit, isEnemyHitLive } from '../../lib/weaponCollision.js'
import { createEffectSlotPool, runEntryFixedSteps, usePlayingRawFrame, useRenderFrameCounter } from '../../lib/effectSlotPool.js'
import { outlineMat, toonMat, inflateScale } from '../../lib/toon.js'
import { getWeaponGeo, lazyWeaponAssets } from '../../lib/weaponModelCache.js'
import StudioTunedGroup, { composeStudioPartPosition, composeStudioPartRotation } from '../StudioTunedGroup.jsx'

let _chibikoPencilId = 0

function Part({ size, position, rotation = [0, 0, 0], material, outlineMaterial, outlineScale = 1.07 }) {
  const geometry = useMemo(() => new THREE.BoxGeometry(...size), [size.join(',')])
  const s = inflateScale(outlineScale)
  return (
    <group position={position} rotation={rotation}>
      {outlineMaterial && (
        <mesh renderOrder={0} geometry={geometry} material={outlineMaterial} scale={[s, s, s]} userData={{ studioRenderOutline: true }} />
      )}
      <mesh renderOrder={2} geometry={geometry} material={material} />
    </group>
  )
}

export function ChibikoModel({ attackPhaseRef }) {
  const parts = useRef({})
  // armR.rotation은 +=로 목표값에 수렴시키는 누적 애니메이션이라, THREE 오브젝트의
  // rotation을 직접 읽어 누적하면 스튜디오 오프셋까지 감쇠 대상이 되어 매 프레임
  // 지워진다. 순수 애니메이션 오프셋만 별도로 들고 있는다.
  const armRAnim = useRef({ x: 0, z: 0 })
  const outline = useMemo(() => outlineMat(0.96), [])
  const hairMat = useMemo(() => toonMat(0x120d14, 0.05), [])
  const hairShadeMat = useMemo(() => toonMat(0x2a1c28, 0.04), [])
  const skinMat = useMemo(() => toonMat(0xefe6e2, 0.07), [])
  const dressMat = useMemo(() => toonMat(0xf3f3f1, 0.07), [])
  const ribbonMat = useMemo(() => toonMat(0xb81f2d, 0.16), [])
  const shoeMat = useMemo(() => toonMat(0x1a151c, 0.05), [])

  const reg = (key) => (el) => {
    if (el) parts.current[key] = el
  }

  usePlayingFrame(({ clock }, delta) => {
    const t = clock.elapsedTime
    const attack = attackPhaseRef.current
    const prep = attack > 0 ? Math.min(1, attack / 0.24) : 0
    const throwSnap = attack > 0.12 ? Math.sin(Math.min(1, (attack - 0.12) / 0.18) * Math.PI) : 0
    const idleBob = Math.sin(t * 4.1) * 0.025
    const sway = Math.sin(t * 3.2) * 0.045

    if (parts.current.root) {
      parts.current.root.position.y = composeStudioPartPosition(parts.current.root, 'y', 0, idleBob - prep * 0.035)
      parts.current.root.rotation.z = composeStudioPartRotation(parts.current.root, 'z', 0, sway * 0.35 + throwSnap * 0.1)
    }
    if (parts.current.hairFront) {
      parts.current.hairFront.position.y = composeStudioPartPosition(parts.current.hairFront, 'y', 0.97, idleBob * 0.7)
      parts.current.hairFront.rotation.x = composeStudioPartRotation(parts.current.hairFront, 'x', 0, -0.06 - throwSnap * 0.08)
    }
    if (parts.current.armR) {
      const anim = armRAnim.current
      anim.x += ((prep ? -1.05 : -0.18) - anim.x) * Math.min(1, delta * 14)
      anim.z += ((prep ? -0.42 : -0.18) - anim.z) * Math.min(1, delta * 14)
      if (throwSnap > 0) anim.x = -1.2 + throwSnap * 1.8
      parts.current.armR.rotation.x = composeStudioPartRotation(parts.current.armR, 'x', 0, anim.x)
      parts.current.armR.rotation.z = composeStudioPartRotation(parts.current.armR, 'z', 0, anim.z)
    }
    if (parts.current.armL) {
      parts.current.armL.rotation.x = composeStudioPartRotation(parts.current.armL, 'x', 0, -0.08 + sway * 0.4)
      parts.current.armL.rotation.z = composeStudioPartRotation(parts.current.armL, 'z', 0, 0.22)
    }
  })

  return (
    <StudioTunedGroup itemId="weapon-chibiko">
      <group ref={reg('root')}>
      <Part size={[0.56, 0.46, 0.46]} position={[0, 0.9, 0]} material={skinMat} outlineMaterial={outline} />

      <Part size={[0.72, 0.34, 0.58]} position={[0, 1.18, 0.02]} material={hairMat} outlineMaterial={outline} outlineScale={1.05} />
      <group ref={reg('hairFront')} position={[0, 0.97, 0.26]}>
        <Part size={[0.68, 0.42, 0.16]} position={[0, 0, 0]} material={hairMat} outlineMaterial={outline} outlineScale={1.04} />
      </group>
      <Part size={[0.18, 0.72, 0.46]} position={[-0.43, 0.78, 0.01]} material={hairMat} outlineMaterial={outline} outlineScale={1.04} />
      <Part size={[0.18, 0.72, 0.46]} position={[0.43, 0.78, 0.01]} material={hairShadeMat} outlineMaterial={outline} outlineScale={1.04} />
      <Part size={[0.5, 0.72, 0.22]} position={[0, 0.73, -0.26]} material={hairMat} outlineMaterial={outline} outlineScale={1.04} />

      <Part size={[0.48, 0.48, 0.38]} position={[0, 0.34, 0]} material={dressMat} outlineMaterial={outline} />
      <Part size={[0.62, 0.34, 0.42]} position={[0, 0.02, 0]} material={dressMat} outlineMaterial={outline} />
      <Part size={[0.08, 0.22, 0.08]} position={[0, 0.56, 0.24]} rotation={[0, 0, 0.18]} material={ribbonMat} outlineMaterial={outline} outlineScale={1.03} />
      <Part size={[0.18, 0.12, 0.08]} position={[-0.09, 0.62, 0.25]} rotation={[0, 0, -0.45]} material={ribbonMat} outlineMaterial={outline} outlineScale={1.03} />
      <Part size={[0.18, 0.12, 0.08]} position={[0.09, 0.62, 0.25]} rotation={[0, 0, 0.45]} material={ribbonMat} outlineMaterial={outline} outlineScale={1.03} />

      <group ref={reg('armL')} position={[-0.38, 0.38, 0]}>
        <Part size={[0.16, 0.48, 0.18]} position={[0, -0.2, 0]} rotation={[0, 0, 0.12]} material={dressMat} outlineMaterial={outline} outlineScale={1.04} />
        <Part size={[0.15, 0.14, 0.14]} position={[0.02, -0.5, 0]} material={skinMat} outlineMaterial={outline} outlineScale={1.04} />
      </group>
      <group ref={reg('armR')} position={[0.38, 0.38, 0]}>
        <Part size={[0.16, 0.48, 0.18]} position={[0, -0.2, 0]} rotation={[0, 0, -0.12]} material={dressMat} outlineMaterial={outline} outlineScale={1.04} />
        <Part size={[0.15, 0.14, 0.14]} position={[-0.02, -0.5, 0]} material={skinMat} outlineMaterial={outline} outlineScale={1.04} />
      </group>

      <Part size={[0.14, 0.28, 0.16]} position={[-0.16, -0.3, 0]} material={skinMat} outlineMaterial={outline} outlineScale={1.04} />
      <Part size={[0.14, 0.28, 0.16]} position={[0.16, -0.3, 0]} material={skinMat} outlineMaterial={outline} outlineScale={1.04} />
      <Part size={[0.24, 0.12, 0.24]} position={[-0.16, -0.5, 0.04]} material={shoeMat} outlineMaterial={outline} outlineScale={1.04} />
      <Part size={[0.24, 0.12, 0.24]} position={[0.16, -0.5, 0.04]} material={shoeMat} outlineMaterial={outline} outlineScale={1.04} />
      </group>
    </StudioTunedGroup>
  )
}

// 치비코 연필 슬롯(아래 풀)이 모두 이 재질·지오메트리 모듈 싱글턴을 공유한다.
// 연필 무기(Pencil.jsx getPencilModelAssets)의 재질과는 일부러 나눈다 — 그쪽은 Studio 튜닝이
// 제자리에서 정규화하고(emissive 등), 이 모델은 StudioTunedGroup 밖이라 원래 값 그대로 그려야 한다.
const getChibikoPencilAssets = lazyWeaponAssets(() => ({
  outline: outlineMat(0.98),
  woodMat: toonMat(0xd89646, 0.04),
  graphiteMat: toonMat(0x1c1c22, 0),
  bodyMat: toonMat(0xffcf24, 0.035),
  bandMat: toonMat(0xd9d9e8, 0.025),
  eraserMat: toonMat(0xf05a78, 0.035),
}))

export function ChibikoPencilModel() {
  const { outline, woodMat, graphiteMat, bodyMat, bandMat, eraserMat } = getChibikoPencilAssets()

  return (
    <group rotation={[Math.PI / 2, 0, 0]} scale={[0.26, 0.26, 0.26]}>
      <mesh material={outline} scale={[1.14, 1.08, 1.14]} geometry={getWeaponGeo('cylinder', 0.075, 0.075, 0.58, 6)} />
      <mesh material={bodyMat} geometry={getWeaponGeo('cylinder', 0.075, 0.075, 0.58, 6)} />
      <mesh material={woodMat} position={[0, 0.4, 0]} geometry={getWeaponGeo('cone', 0.085, 0.22, 6)} />
      <mesh material={graphiteMat} position={[0, 0.56, 0]} geometry={getWeaponGeo('cone', 0.042, 0.1, 6)} />
      <mesh material={bandMat} position={[0, -0.33, 0]} geometry={getWeaponGeo('cylinder', 0.078, 0.078, 0.08, 6)} />
      <mesh material={eraserMat} position={[0, -0.43, 0]} geometry={getWeaponGeo('cylinder', 0.073, 0.073, 0.14, 6)} />
    </group>
  )
}

// ── 치비코 연필 풀(2026-12-21, graphics-methodology 3.2·3.3·3.8) ─────────────────────────────────────
// 예전: 던질 때마다 ChibikoPencilProjectile(그룹 + 메시 6개 + 프레임 콜백)을 React로 마운트했다. 지금: 치비코를 장착할 때
// 연필 슬롯을 고정 개수만 마운트해 숨겨 두고, 연필 한 자루 = 평범한 목록 항목이 슬롯을 빌려 ref로 그린다.
// 게임 로직은 예전 usePlayingFrame 본문 그대로(stepChibikoPencil) 항목마다 자기 고정 스텝 시계로 돈다
// (useDeferredProjectileState의 rAF 커밋 다음 프레임 = 발사 2프레임 뒤부터, lib/effectSlotPool.js).
// 재질·지오메트리는 원래도 모듈 싱글턴(getChibikoPencilAssets·getWeaponGeo)이라 슬롯이 모두 같은 객체를 쓴다 — 새 재질 없음.
// 슬롯 수: 발사 게이트가 목록이 비었을 때만(activeProjectilesRef.length > 0 → return) 한 번에 projectileCount ≤ 2개를 던지고,
// 끝난 연필은 그 자리에서 슬롯을 돌려주므로 동시에 날아가는 연필은 최대 2개다.
export const CHIBIKO_PENCIL_SLOTS = 2
let _activeChibikoPool = null
// 테스트용: 지금 화면에 있는 치비코 연필 수 = 풀의 사용 중 슬롯 수(liveCount()).
export function getActiveChibikoPool() {
  return _activeChibikoPool
}

// 슬롯 하나 = 예전 ChibikoPencilProjectile의 그림 트리 그대로(같은 자식 순서). 치비코 장착 때 한 번 마운트된다.
function ChibikoPencilSlot({ slot }) {
  return (
    <group ref={(node) => { slot.refs.group = node }} visible={false}>
      <ChibikoPencilModel />
    </group>
  )
}

function createChibikoPencilEntry(spec, bornFrame) {
  const { position, yaw, targetIndex, targetGeneration, targetSpecial, critChance, critMultiplier } = spec
  return {
    ...spec,
    bornFrame,
    startDelayFrames: 2, // 예전 useDeferredProjectileState: rAF 커밋 → 다음 프레임에 첫 콜백
    clock: null,
    visual: null,
    slotTaken: false,
    done: false,
    hit: false,
    target: { index: targetIndex, generation: targetGeneration, special: targetSpecial },
    sweepScratch: createWeaponTargetScratch(1),
    // vfxKey: Terry 2026-11-15 pick — Kenney star_06 + circle_02 on every zombie Chibiko's pencil hits.
    impact: { critChance, critMultiplier, vfxKey: 'chibiko' },
    age: 0,
    pos: { x: position[0], y: position[1], z: position[2] },
    // 예전 프레임 콜백이 그룹에 바로 쓰던 값. 렌더 프레임마다 슬롯에 옮긴다(마지막 스텝 값 = 예전 화면).
    look: { x: position[0], y: position[1], z: position[2], yaw, dirty: false },
  }
}

// 예전 ChibikoPencilProjectile의 hitEnemy. onExpire = 예전 onExpire(id) 자리.
function hitChibikoEnemy(entry, rb, generation, onExpire) {
  const { damage, critChance, critMultiplier } = entry
  if (entry.hit || !isEnemyHitLive(rb, generation)) return false
  const impact = entry.impact
  impact.critChance = critChance
  impact.critMultiplier = critMultiplier
  if (!applyEnemyHit(rb, generation, damage, impact)) {
    // 벽에 막혔다 — 노리던 좀비면 소리 없이 사라지고, 지나가던 좀비면 그냥 지나간다.
    if (rb === resolveWeaponTarget(entry.target.index, entry.target.generation, entry.target.special)) onExpire(entry)
    return false
  }
  entry.hit = true
  emitSfx({ id: 'chibikoHit', volume: 0.42 })
  onExpire(entry)
  return true
}

// 예전 ChibikoPencilProjectile의 usePlayingFrame 본문(한 고정 스텝). 그룹 쓰기는 entry.look에 담는다.
function stepChibikoPencil(entry, delta, onExpire) {
  if (entry.done || entry.hit) return
  const { speed } = entry
  entry.age += delta
  if (entry.age > 3.2) {
    onExpire(entry)
    return
  }
  const target = entry.target
  const targetRb = resolveWeaponTarget(target.index, target.generation, target.special)
  if (!targetRb || !isEnemyHitLive(targetRb, target.generation)) {
    onExpire(entry)
    return
  }

  const p = entry.pos
  const t = targetRb.translation()
  const dx = t.x - p.x
  const dz = t.z - p.z
  const len = Math.hypot(dx, dz)
  if (len < 0.001) return

  const vx = (dx / len) * speed
  const vz = (dz / len) * speed
  const nextX = p.x + vx * delta
  const nextZ = p.z + vz * delta
  const sweepScratch = entry.sweepScratch
  const hitCount = scanSweptCapsuleEnemiesInto(sweepScratch, p.x, p.z, nextX, nextZ, 0.32, 1)
  p.x = nextX
  p.z = nextZ
  const look = entry.look
  look.x = p.x; look.y = p.y; look.z = p.z
  look.yaw = Math.atan2(vx, vz)
  look.dirty = true
  if (hitCount > 0) {
    const special = sweepScratch.special[0]
    const generation = special ? (sweepScratch.generations[0] || null) : sweepScratch.generations[0]
    hitChibikoEnemy(entry, special ?? resolveWeaponTarget(sweepScratch.indices[0], generation, null), generation, onExpire)
  }
}

function hideChibikoPencilSlot(slot) {
  if (slot?.refs.group) slot.refs.group.visible = false
}

export function ChibikoWeapon() {
  const frameRef = useRenderFrameCounter()
  const pencilPool = useMemo(() => createEffectSlotPool(CHIBIKO_PENCIL_SLOTS, 'chibiko-pencil'), [])
  const pencilsRef = useRef([])
  const groupRef = useRef()
  const posRef = useRef(new THREE.Vector3())
  const targetRef = useRef(new THREE.Vector3())
  const trailRef = useRef(createChibikoTrail())
  const initializedRef = useRef(false)
  const attackPhaseRef = useRef(0)
  const targetYawRef = useRef(0)
  const lastFireRef = useRef(0)
  const targetScratchRef = useRef(createWeaponTargetScratch(1))
  const weapons = useGameStore((s) => s.weapons)

  useEffect(() => {
    _activeChibikoPool = pencilPool
    return () => { if (_activeChibikoPool === pencilPool) _activeChibikoPool = null }
  }, [pencilPool])

  // 예전 onExpire(id) + 언마운트(그룹이 사라짐).
  const expirePencil = useCallback((entry) => {
    if (entry.done) return
    entry.done = true
    hideChibikoPencilSlot(entry.visual)
    pencilPool.release(entry.visual)
  }, [pencilPool])

  // Dropped by a replacement card mid-flight: clear the in-flight pencils so re-acquiring Chibiko does
  // not relaunch them from their old spot (same bug class as balanceqa F1).
  const active = !!weapons.chibiko?.active
  useEffect(() => {
    if (active) return
    const pencils = pencilsRef.current
    pencilsRef.current = []
    for (let i = 0; i < pencils.length; i += 1) expirePencil(pencils[i])
    pencilPool.releaseAll()
  }, [active, expirePencil, pencilPool])

  usePlayingFrame(({ clock }, delta) => {
    const w = weapons.chibiko
    if (!w?.active || !groupRef.current) return

    const now = clock.elapsedTime * 1000
    recordChibikoTrailPoint(trailRef.current, playerPos, now)
    const follow = getChibikoTrailTarget(trailRef.current, now, {
      followDistance: w.followDistance,
    })
    targetRef.current.set(follow.x, follow.y, follow.z)
    if (!initializedRef.current) {
      posRef.current.copy(targetRef.current)
      initializedRef.current = true
    }

    const moveX = targetRef.current.x - posRef.current.x
    const moveZ = targetRef.current.z - posRef.current.z
    posRef.current.lerp(targetRef.current, Math.min(1, delta * 6.2))

    const bob = Math.sin(clock.elapsedTime * 4.1) * 0.025
    groupRef.current.position.set(posRef.current.x, 0.14 + bob, posRef.current.z)

    const trailYaw = Math.hypot(moveX, moveZ) > 0.001
      ? Math.atan2(moveX, moveZ)
      : groupRef.current.rotation.y
    const desiredYaw = attackPhaseRef.current > 0 ? targetYawRef.current : trailYaw
    let diff = desiredYaw - groupRef.current.rotation.y
    while (diff > Math.PI) diff -= Math.PI * 2
    while (diff < -Math.PI) diff += Math.PI * 2
    groupRef.current.rotation.y += diff * Math.min(1, delta * 10)

    attackPhaseRef.current = Math.max(0, attackPhaseRef.current - delta)

    const attack = createChibikoAttackConfig(w)
    if (now - lastFireRef.current < attack.cooldown) return
    if (pencilsRef.current.length > 0) return

    const targetScratch = targetScratchRef.current
    if (scanClosestEnemiesInto(targetScratch, attack.range, 1) === 0) return
    const special = targetScratch.special[0]
    const targetIndex = targetScratch.indices[0]
    const targetGeneration = targetScratch.generations[0]
    // Same freed-handle hazard as Pencil: `special ?? …` bypassed the resolver's
    // liveness guard for boss/special bodies. Route both branches through it.
    const targetRb = resolveWeaponTarget(targetIndex, targetGeneration, special)
    if (!targetRb) return
    const targetPos = targetRb.translation()
    const yaw = Math.atan2(targetPos.x - posRef.current.x, targetPos.z - posRef.current.z)
    targetYawRef.current = yaw
    attackPhaseRef.current = 0.34
    lastFireRef.current = now
    emitSfx({ id: 'chibikoFire' })

    const projectileCount = Math.max(1, Math.min(2, Math.floor(attack.projectileCount ?? 1)))
    const bornFrame = frameRef.current
    pencilsRef.current = Array.from({ length: projectileCount }, (_, index) => {
      const side = projectileCount === 1 ? 0 : (index === 0 ? -1 : 1)
      return createChibikoPencilEntry({
        id: ++_chibikoPencilId,
        position: [
          posRef.current.x + Math.sin(yaw) * 0.22 + Math.cos(yaw) * side * 0.11,
          0.46,
          posRef.current.z + Math.cos(yaw) * 0.22 - Math.sin(yaw) * side * 0.11,
        ],
        yaw,
        damage: attack.damage,
        speed: attack.speed,
        targetIndex,
        targetGeneration: special ? (targetGeneration || null) : targetGeneration,
        targetSpecial: special,
        critChance: w.critChance,
        critMultiplier: w.critMultiplier,
      }, bornFrame)
    })
  })

  // 예전 연필 컴포넌트들의 프레임 콜백(던진 순서대로).
  usePlayingRawFrame((_, delta) => {
    const frame = frameRef.current
    const pencils = pencilsRef.current
    let anyDone = false
    for (let i = 0; i < pencils.length; i += 1) {
      const entry = pencils[i]
      if (entry.done) { anyDone = true; continue }
      // 슬롯 초기 상태 = 예전 새 마운트(position = 던진 자리, rotation [0, yaw, 0]).
      if (!entry.slotTaken && frame - entry.bornFrame >= entry.startDelayFrames) {
        entry.slotTaken = true
        const slot = pencilPool.acquire(entry)
        const group = slot.refs.group
        if (group) {
          group.position.set(entry.position[0], entry.position[1], entry.position[2])
          group.rotation.set(0, entry.yaw, 0)
        }
      }
      runEntryFixedSteps(entry, frame, delta, (e, fixedDelta) => stepChibikoPencil(e, fixedDelta, expirePencil))
      if (entry.done) { anyDone = true; continue }
      const group = entry.visual?.refs.group
      if (group) {
        // 첫 프레임부터 보인다(예전 컴포넌트가 처음 그려진 프레임). 위치는 그 프레임 마지막 스텝 값.
        group.visible = true
        const look = entry.look
        if (look.dirty) {
          look.dirty = false
          group.position.set(look.x, look.y, look.z)
          group.rotation.y = look.yaw
        }
      }
    }
    if (anyDone) pencilsRef.current = pencilsRef.current.filter((e) => !e.done)
  })

  if (!weapons.chibiko?.active) return null

  return (
    <>
      <group ref={groupRef} scale={[0.255, 0.255, 0.255]}>
        <ChibikoModel attackPhaseRef={attackPhaseRef} />
      </group>
      {pencilPool.slots.map((slot) => <ChibikoPencilSlot key={slot.index} slot={slot} />)}
    </>
  )
}
