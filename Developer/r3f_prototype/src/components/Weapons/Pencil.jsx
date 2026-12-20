import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { registerPrewarm } from '../../lib/runtimePrewarm.js'
import { usePlayingFrame, usePlayingVisualFrame } from '../../lib/usePlayingFrame.js'
import { createTemplateInstancePool } from '../../lib/templateInstancePool.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import { playerPos } from '../../lib/refs.js'
import { useGameStore } from '../../store/useGameStore.js'
import { outlineMat, toonMat, inflateScale } from '../../lib/toon.js'
import { createWeaponTargetScratch, resolveWeaponTarget, scanClosestEnemiesInto, scanSweptCapsuleEnemiesInto } from '../../lib/weaponTargeting.js'
import { applyEnemyHit, isEnemyHitLive } from '../../lib/weaponCollision.js'
import { useDeferredProjectileState } from '../../lib/useDeferredProjectileState.js'
import { PENCIL_FIRE_RANGE_WORLD_UNITS } from '../../lib/gameplayUnits.js'
import StudioTunedGroup from '../StudioTunedGroup.jsx'

let _projId = 0
export const PENCIL_MODEL_SCALE = 0.29 * 1.5

// 최초 homing target을 맞힌 뒤에만 해제한다. pooled target은 index+generation,
// special target은 객체 identity가 같아야 하므로 관통 중 다른 적 명중은 조향을 바꾸지 않는다.
export function releasePencilHomingTargetAfterHit(target, index, generation, special) {
  const matched = special
    ? target.special === special
    : target.special == null && target.index === index && target.generation === generation
  if (!matched) return false
  target.index = -1
  target.generation = null
  target.special = null
  return true
}

// 연필은 발사마다 Projectile이 마운트/언마운트된다. 지오메트리·재질을 인스턴스마다
// useMemo로 새로 만들면 dispose되지 않고 renderer.info.memory.geometries가 초당 ~10개씩
// 쌓인다(2026-10-31 poststay 부하 테스트). 모든 연필이 같은 모듈 싱글턴을 공유한다.
// Studio 튜닝은 applyStudioTuning이 원본 색을 userData에 한 번만 저장하고 같은 값으로
// 덮어쓰므로 공유해도 결과가 같고, 커스텀 재질 튜닝은 mesh별 clone으로 분리된다.
let _pencilAssets = null
export function getPencilModelAssets() {
  if (!_pencilAssets) {
    _pencilAssets = {
      pencilOutlineMat: outlineMat(0.98),
      woodMat: toonMat(0xd89646, 0.04),
      graphiteMat: toonMat(0x1c1c22, 0),
      bodyMat: toonMat(0xffcf24, 0.035),
      bandMat: toonMat(0xd9d9e8, 0.025),
      eraserMat: toonMat(0xf05a78, 0.035),
      bodyGeo: new THREE.CylinderGeometry(0.075, 0.075, 0.58, 6),
      tipGeo: new THREE.ConeGeometry(0.085, 0.22, 6),
      leadGeo: new THREE.ConeGeometry(0.042, 0.10, 6),
      bandGeo: new THREE.CylinderGeometry(0.078, 0.078, 0.08, 6),
      eraserGeo: new THREE.CylinderGeometry(0.073, 0.073, 0.14, 6),
    }
  }
  return _pencilAssets
}

export function PencilModel() {
  const {
    pencilOutlineMat, woodMat, graphiteMat, bodyMat, bandMat, eraserMat,
    bodyGeo, tipGeo, leadGeo, bandGeo, eraserGeo,
  } = getPencilModelAssets()

  return (
    <StudioTunedGroup itemId="weapon-pencil">
      <group rotation={[Math.PI / 2, 0, 0]} scale={[PENCIL_MODEL_SCALE, PENCIL_MODEL_SCALE, PENCIL_MODEL_SCALE]}>
      <mesh geometry={bodyGeo} material={pencilOutlineMat} scale={inflateScale([1.55, 1.55, 1.14])} />
      <mesh geometry={tipGeo} material={pencilOutlineMat} position={[0, 0.40, 0]} scale={inflateScale([1.55, 1.42, 1.55])} />
      <mesh geometry={eraserGeo} material={pencilOutlineMat} position={[0, -0.43, 0]} scale={inflateScale([1.52, 1.40, 1.52])} />

      <mesh geometry={bodyGeo} material={bodyMat} />
      <mesh geometry={tipGeo} material={woodMat} position={[0, 0.40, 0]} />
      <mesh geometry={leadGeo} material={graphiteMat} position={[0, 0.56, 0]} />
      <mesh geometry={bandGeo} material={bandMat} position={[0, -0.33, 0]} />
      <mesh geometry={eraserGeo} material={eraserMat} position={[0, -0.43, 0]} />
      </group>
    </StudioTunedGroup>
  )
}

// 날아가는 연필은 연필마다 모델을 마운트하지 않는다. PencilThrow가 숨긴 PencilModel 하나를
// Studio 튜닝 그대로 들고, 파츠마다 InstancedMesh 하나(lib/templateInstancePool.js)로 모든 연필을
// 그린다: 연필 N개 = 드로우콜 8개. 연필은 풀 슬롯 하나를 빌려 자기 월드 행렬만 쓴다.
const PENCIL_POOL_CAPACITY = 64
let _activePencilPool = null
// 테스트용: 지금 화면에 있는 연필 수 = 풀의 사용 중 슬롯 수.
export function getActivePencilPool() {
  return _activePencilPool
}

const _pencilObjectMatrix = new THREE.Matrix4()
function writePencilSlot(pool, slot, p, yaw) {
  // 예전 <group position={p} rotation={[0, yaw, 0]}>와 같은 행렬.
  _pencilObjectMatrix.makeRotationY(yaw).setPosition(p.x, p.y, p.z)
  pool.writeSlot(slot, _pencilObjectMatrix)
}

function Projectile({ id, position, yaw, damage, speed, pierce, targetIndex, targetGeneration, targetSpecial, critChance, critMultiplier, onExpire, pool }) {
  const slotRef = useRef(-1)
  const yawRef = useRef(yaw)
  const visualDirtyRef = useRef(false)
  const hitsLeftRef = useRef(pierce ?? 1)    // pierce=N: N명까지 관통
  const hitIndicesRef = useRef(new Int16Array(16))
  const hitGenerationsRef = useRef(new Uint16Array(16))
  const hitSpecialRef = useRef(new Array(16))
  const hitCountRef = useRef(0)
  const targetRef = useRef({ index: targetIndex, generation: targetGeneration, special: targetSpecial })
  const sweepScratchRef = useRef(createWeaponTargetScratch())
  const impactRef = useRef({ critChance, critMultiplier, weaponKey: 'pencilThrow' })
  const ageRef = useRef(0)
  const positionRef = useRef({ x: position[0], y: position[1], z: position[2] })
  const velocityRef = useRef({ x: Math.sin(yaw) * speed, z: Math.cos(yaw) * speed })

  const tryHit = (rb, generation, index, special) => {
    if (!isEnemyHitLive(rb, generation)) return false
    for (let hitIndex = 0; hitIndex < hitCountRef.current; hitIndex += 1) {
      if (special ? hitSpecialRef.current[hitIndex] === special : (hitIndicesRef.current[hitIndex] === index && hitGenerationsRef.current[hitIndex] === generation)) return false
    }
    const impact = impactRef.current
    impact.critChance = critChance
    impact.critMultiplier = critMultiplier
    if (!applyEnemyHit(rb, generation, damage, impact)) return false
    releasePencilHomingTargetAfterHit(targetRef.current, index, generation, special)
    const slot = hitCountRef.current
    if (slot < hitIndicesRef.current.length) {
      hitIndicesRef.current[slot] = index
      hitGenerationsRef.current[slot] = generation ?? 0
      hitSpecialRef.current[slot] = special
      hitCountRef.current += 1
    }
    emitSfx({
      id: 'pencilHit',
      volume: 0.48 + Math.random() * 0.12,
      rate: 0.94 + Math.random() * 0.14,
    })
    hitsLeftRef.current -= 1
    if (hitsLeftRef.current <= 0) onExpire(id)
    return true
  }

  usePlayingFrame((_, delta) => {
    if (hitsLeftRef.current <= 0) return
    ageRef.current += delta
    if (ageRef.current > 3.5) { onExpire(id); return }

    // 타겟이 살아있는 동안 호밍
    const tgt = targetRef.current
    let targetRb = null
    if (tgt.index >= 0 || tgt.special) {
      targetRb = resolveWeaponTarget(tgt.index, tgt.generation, tgt.special)
    }
    const p = positionRef.current
    if (targetRb && isEnemyHitLive(targetRb, tgt.generation)) {
      const t = targetRb.translation()
      const dx = t.x - p.x
      const dz = t.z - p.z
      const len = Math.hypot(dx, dz)
      if (len >= 0.001) {
        velocityRef.current.x = (dx / len) * speed
        velocityRef.current.z = (dz / len) * speed
      }
    } else {
      // 타겟이 despawn/reuse되어도 마지막 속도로 직선 비행한다.
    }
    const vx = velocityRef.current.x
    const vz = velocityRef.current.z
    const nextX = p.x + vx * delta
    const nextZ = p.z + vz * delta
    const sweepScratch = sweepScratchRef.current
    const sweepCandidateLimit = Math.min(sweepScratch.indices.length, hitsLeftRef.current + hitCountRef.current)
    const sweepCount = scanSweptCapsuleEnemiesInto(sweepScratch, p.x, p.z, nextX, nextZ, 0.34, sweepCandidateLimit)
    p.x = nextX
    p.z = nextZ
    yawRef.current = Math.atan2(vx, vz)
    visualDirtyRef.current = true
    for (let hitIndex = 0; hitIndex < sweepCount && hitsLeftRef.current > 0; hitIndex += 1) {
      const special = sweepScratch.special[hitIndex]
      const index = sweepScratch.indices[hitIndex]
      const generation = special ? (sweepScratch.generations[hitIndex] || null) : sweepScratch.generations[hitIndex]
      const rb = special ?? resolveWeaponTarget(index, generation, null)
      tryHit(rb, generation, index, special)
    }
  })

  // 슬롯은 마운트 직후(첫 프레임 전)에 빌려 시작 위치를 바로 쓴다 — 예전 그룹의 첫 프레임과 같다.
  useLayoutEffect(() => {
    if (!pool) return undefined
    const slot = pool.allocate()
    slotRef.current = slot
    writePencilSlot(pool, slot, positionRef.current, yawRef.current)
    return () => {
      pool.release(slot)
      slotRef.current = -1
    }
  }, [pool])

  // 화면 쓰기는 렌더 프레임당 한 번. 고정 스텝이 여러 번 돌아도 마지막 위치만 쓴다.
  usePlayingVisualFrame(() => {
    if (!visualDirtyRef.current || !pool || slotRef.current < 0) return
    visualDirtyRef.current = false
    writePencilSlot(pool, slotRef.current, positionRef.current, yawRef.current)
  })

  return null
}

export function PencilThrow() {
  const [projectiles, activeProjectilesRef, requestProjectiles, expire] = useDeferredProjectileState()
  const templateRef = useRef(null)
  const pool = useMemo(() => createTemplateInstancePool({ name: 'pencil-pool', capacity: PENCIL_POOL_CAPACITY }), [])
  // 템플릿의 StudioTunedGroup 레이아웃 이펙트(튜닝 적용)가 먼저 돈 뒤 파츠 행렬·재질을 읽는다.
  useLayoutEffect(() => {
    pool.syncTemplate(templateRef.current)
  })
  useLayoutEffect(() => {
    _activePencilPool = pool
    return () => {
      if (_activePencilPool === pool) _activePencilPool = null
      pool.dispose()
    }
  }, [pool])
  // Studio Apply가 실행 중에 오면 다음 프레임에 같은 값이 모든 연필에 반영된다.
  // 연필 슬롯 쓰기보다 먼저 구독되므로(연필보다 먼저 마운트) 같은 프레임 안에서 순서가 맞다.
  usePlayingVisualFrame(() => {
    pool.syncTemplate(templateRef.current)
  })
  const lastFireRef = useRef(0)
  const targetScratchRef = useRef(createWeaponTargetScratch(8))
  const weapons = useGameStore((s) => s.weapons)
  const phase = useGameStore((s) => s.phase)

  // Projectile frames are intentionally paused outside gameplay, so their
  // ordinary hit/lifetime expiry cannot run there. Clear the visible list at
  // the phase boundary instead of leaving pencils frozen under an overlay.
  useEffect(() => {
    if (phase !== 'playing') requestProjectiles([])
  }, [phase, requestProjectiles])

  usePlayingFrame(({ clock }) => {
    const w = weapons.pencilThrow
    if (!w?.active) return

    const now = clock.elapsedTime * 1000
    if (now - lastFireRef.current < w.cooldown) return

    const count = w.projectileCount ?? 1
    const targetScratch = targetScratchRef.current
    const targetCount = scanClosestEnemiesInto(targetScratch, w.range ?? PENCIL_FIRE_RANGE_WORLD_UNITS, count)
    if (targetCount === 0) return
    lastFireRef.current = now
    emitSfx({ id: 'pencilFire' })

    const activeProjectiles = activeProjectilesRef.current
    let validTargetCount = 0
    for (let targetIndex = 0; targetIndex < targetCount; targetIndex += 1) {
      const special = targetScratch.special[targetIndex]
      const poolIndex = targetScratch.indices[targetIndex]
      const generation = targetScratch.generations[targetIndex]
      if (special ?? resolveWeaponTarget(poolIndex, generation, null)) validTargetCount += 1
    }
    if (validTargetCount === 0) return

    const next = new Array(activeProjectiles.length + validTargetCount)
    for (let activeIndex = 0; activeIndex < activeProjectiles.length; activeIndex += 1) {
      next[activeIndex] = activeProjectiles[activeIndex]
    }
    let nextIndex = activeProjectiles.length
    for (let targetIndex = 0; targetIndex < targetCount; targetIndex += 1) {
      const special = targetScratch.special[targetIndex]
      const poolIndex = targetScratch.indices[targetIndex]
      const generation = targetScratch.generations[targetIndex]
      // `special ?? …` used to skip resolveWeaponTarget entirely for boss/special
      // bodies, so a freed Rapier handle reached translation() and panicked the
      // physics world. Passing `special` through keeps both branches on the one
      // guarded resolver.
      const targetRb = resolveWeaponTarget(poolIndex, generation, special)
      if (!targetRb) continue
      const targetPos = targetRb.translation()
      const facingAngle = Math.atan2(targetPos.x - playerPos.x, targetPos.z - playerPos.z)
      next[nextIndex] = {
        id: ++_projId,
        position: [
          playerPos.x + Math.sin(facingAngle) * 0.35,
          playerPos.y + 0.22,
          playerPos.z + Math.cos(facingAngle) * 0.35,
        ],
        yaw: facingAngle,
        damage: w.damage,
        speed: w.speed,
        pierce: w.pierce ?? 1,
        targetIndex: poolIndex,
        targetGeneration: special ? (generation || null) : generation,
        targetSpecial: special,
        critChance: w.critChance,
        critMultiplier: w.critMultiplier,
      }
      nextIndex += 1
    }
    requestProjectiles(next)
  })

  return (
    <>
      {/* 보이지 않는 Studio 튜닝 원본. 실제 그리기는 pool.root의 InstancedMesh가 한다. */}
      <group ref={templateRef} visible={false}>
        <PencilModel />
      </group>
      <primitive object={pool.root} />
      {projectiles.map((p) => (
        <Projectile key={p.id} {...p} pool={pool} onExpire={expire} />
      ))}
    </>
  )
}

// 진입 예열(lib/runtimePrewarm.js, 2026-12-20 일반성 규칙): 연필 풀(파츠당 InstancedMesh — 인스턴싱 툰 + 인스턴싱 BackSide 외곽선)과
// 숨긴 원본(일반 툰·외곽선)의 프로그램. 연필은 시작 무기라 PencilThrow가 스테이지 시작부터 풀을 붙이지만, 그 사실에 기대지 않고
// 무기 풀에 연필이 있는 스테이지면 같은 모델·같은 풀 생성 함수의 스텁을 진입 때 붙인다(시작 무기가 바뀌어도 그대로 덮인다).
// 툰/외곽선만 쓰는 무기 모델(lib/toon.js toonMat·outlineMat)은 이 스텁의 일반 툰·외곽선 프로그램과 같은 키다.
const _pencilPrewarmZero = new THREE.Matrix4().makeScale(0, 0, 0)
function PencilPoolPrewarm() {
  const templateRef = useRef(null)
  const pool = useMemo(() => createTemplateInstancePool({ name: 'pencil-pool-prewarm', capacity: 1 }), [])
  useLayoutEffect(() => {
    pool.syncTemplate(templateRef.current)
    const slot = pool.allocate()
    pool.writeSlot(slot, _pencilPrewarmZero)
    return () => pool.release(slot)
  }, [pool])
  useEffect(() => () => pool.dispose(), [pool])
  return (
    <>
      <group ref={templateRef}>
        <PencilModel />
      </group>
      <primitive object={pool.root} />
    </>
  )
}
registerPrewarm({ key: 'weapon-pool:Pencil.jsx', when: { weapons: ['pencilThrow'] }, Component: PencilPoolPrewarm, source: 'components/Weapons/Pencil.jsx' })
