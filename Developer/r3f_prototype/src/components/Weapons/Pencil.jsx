import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { registerPrewarm } from '../../lib/runtimePrewarm.js'
import { usePlayingFrame, usePlayingVisualFrame } from '../../lib/usePlayingFrame.js'
import { createTemplateInstancePool } from '../../lib/templateInstancePool.js'
import { runEntryFixedSteps, usePlayingRawFrame, useRenderFrameCounter } from '../../lib/effectSlotPool.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import { playerPos } from '../../lib/refs.js'
import { useGameStore } from '../../store/useGameStore.js'
import { outlineMat, toonMat, inflateScale } from '../../lib/toon.js'
import { createWeaponTargetScratch, resolveWeaponTarget, scanClosestEnemiesInto, scanSweptCapsuleEnemiesInto } from '../../lib/weaponTargeting.js'
import { applyEnemyHit, isEnemyHitLive } from '../../lib/weaponCollision.js'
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

// 연필 모델은 숨긴 템플릿·예열 스텁·Studio 미리보기에 마운트된다(예전엔 발사마다). 지오메트리·재질을 인스턴스마다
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

// ── 연필 목록(2026-12-21, graphics-methodology 3.8) ───────────────────────────────────────────────
// 예전: 발사마다 <Projectile> React 컴포넌트를 마운트했다(커밋·새 ref·프레임 콜백 2개). 지금: 연필 한 자루 = 평범한 목록 항목.
// PencilThrow가 항목을 예전 Projectile의 usePlayingFrame 본문 그대로(stepPencil) 고정 스텝으로 돌린다
// (lib/effectSlotPool.js runEntryFixedSteps: 항목마다 자기 시계, useDeferredProjectileState의 rAF 커밋 다음 프레임 = 발사 2프레임 뒤부터).
// 풀 슬롯은 예전 레이아웃 이펙트 시점(항목이 처음 준비되는 프레임)에 빌리고, 연필이 끝나거나 목록이 비워지면 바로 돌려준다.
// 목록은 ref라서 끝난 연필은 그 자리에서 빠진다 — 마지막 타격을 쓴 연필이 다시 살아나지 않는다(2026-11-13 잔상 버그).
function createPencilEntry(spec, bornFrame) {
  const { position, yaw, speed, pierce, targetIndex, targetGeneration, targetSpecial, critChance, critMultiplier } = spec
  return {
    ...spec,
    bornFrame,
    startDelayFrames: 2, // 예전 useDeferredProjectileState: rAF 커밋 → 다음 프레임에 첫 콜백
    clock: null,
    slot: -1,
    slotTaken: false,
    done: false,
    yaw,
    visualDirty: false,
    hitsLeft: pierce ?? 1,    // pierce=N: N명까지 관통
    hitIndices: new Int16Array(16),
    hitGenerations: new Uint16Array(16),
    hitSpecial: new Array(16),
    hitCount: 0,
    target: { index: targetIndex, generation: targetGeneration, special: targetSpecial },
    sweepScratch: createWeaponTargetScratch(),
    impact: { critChance, critMultiplier, weaponKey: 'pencilThrow' },
    age: 0,
    pos: { x: position[0], y: position[1], z: position[2] },
    vel: { x: Math.sin(yaw) * speed, z: Math.cos(yaw) * speed },
  }
}

// 예전 Projectile의 tryHit. onExpire = 예전 onExpire(id) 자리(항목을 끝내고 슬롯을 돌려준다).
function tryPencilHit(entry, rb, generation, index, special, onExpire) {
  const { damage, critChance, critMultiplier } = entry
  if (!isEnemyHitLive(rb, generation)) return false
  for (let hitIndex = 0; hitIndex < entry.hitCount; hitIndex += 1) {
    if (special ? entry.hitSpecial[hitIndex] === special : (entry.hitIndices[hitIndex] === index && entry.hitGenerations[hitIndex] === generation)) return false
  }
  const impact = entry.impact
  impact.critChance = critChance
  impact.critMultiplier = critMultiplier
  // 벽 뒤라 막힌 표적도 놓아준다 — 놓지 않으면 연필이 그 좀비를 맴돈다.
  const hit = applyEnemyHit(rb, generation, damage, impact)
  releasePencilHomingTargetAfterHit(entry.target, index, generation, special)
  if (!hit) return false
  const slot = entry.hitCount
  if (slot < entry.hitIndices.length) {
    entry.hitIndices[slot] = index
    entry.hitGenerations[slot] = generation ?? 0
    entry.hitSpecial[slot] = special
    entry.hitCount += 1
  }
  emitSfx({
    id: 'pencilHit',
    volume: 0.48 + Math.random() * 0.12,
    rate: 0.94 + Math.random() * 0.14,
  })
  entry.hitsLeft -= 1
  if (entry.hitsLeft <= 0) onExpire(entry)
  return true
}

// 예전 Projectile의 usePlayingFrame 본문(한 고정 스텝).
function stepPencil(entry, delta, onExpire) {
  if (entry.done || entry.hitsLeft <= 0) return
  const { speed } = entry
  entry.age += delta
  if (entry.age > 3.5) { onExpire(entry); return }

  // 타겟이 살아있는 동안 호밍
  const tgt = entry.target
  let targetRb = null
  if (tgt.index >= 0 || tgt.special) {
    targetRb = resolveWeaponTarget(tgt.index, tgt.generation, tgt.special)
  }
  const p = entry.pos
  if (targetRb && isEnemyHitLive(targetRb, tgt.generation)) {
    const t = targetRb.translation()
    const dx = t.x - p.x
    const dz = t.z - p.z
    const len = Math.hypot(dx, dz)
    if (len >= 0.001) {
      entry.vel.x = (dx / len) * speed
      entry.vel.z = (dz / len) * speed
    }
  } else {
    // 타겟이 despawn/reuse되어도 마지막 속도로 직선 비행한다.
  }
  const vx = entry.vel.x
  const vz = entry.vel.z
  const nextX = p.x + vx * delta
  const nextZ = p.z + vz * delta
  const sweepScratch = entry.sweepScratch
  const sweepCandidateLimit = Math.min(sweepScratch.indices.length, entry.hitsLeft + entry.hitCount)
  const sweepCount = scanSweptCapsuleEnemiesInto(sweepScratch, p.x, p.z, nextX, nextZ, 0.34, sweepCandidateLimit)
  p.x = nextX
  p.z = nextZ
  entry.yaw = Math.atan2(vx, vz)
  entry.visualDirty = true
  for (let hitIndex = 0; hitIndex < sweepCount && entry.hitsLeft > 0; hitIndex += 1) {
    const special = sweepScratch.special[hitIndex]
    const index = sweepScratch.indices[hitIndex]
    const generation = special ? (sweepScratch.generations[hitIndex] || null) : sweepScratch.generations[hitIndex]
    const rb = special ?? resolveWeaponTarget(index, generation, null)
    tryPencilHit(entry, rb, generation, index, special, onExpire)
  }
}

export function PencilThrow() {
  const frameRef = useRenderFrameCounter()
  const pencilsRef = useRef([])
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
  // 연필 슬롯 쓰기(아래 목록 루프)보다 먼저 구독되므로 같은 프레임 안에서 순서가 맞다.
  usePlayingVisualFrame(() => {
    pool.syncTemplate(templateRef.current)
  })
  const lastFireRef = useRef(0)
  const targetScratchRef = useRef(createWeaponTargetScratch(8))
  const weapons = useGameStore((s) => s.weapons)
  const phase = useGameStore((s) => s.phase)

  // 예전 onExpire(id) + 언마운트 때의 pool.release(slot).
  const expirePencil = useCallback((entry) => {
    if (entry.done) return
    entry.done = true
    if (entry.slot >= 0) pool.release(entry.slot)
    entry.slot = -1
  }, [pool])

  // Projectile frames are intentionally paused outside gameplay, so their
  // ordinary hit/lifetime expiry cannot run there. Clear the visible list at
  // the phase boundary instead of leaving pencils frozen under an overlay.
  useEffect(() => {
    if (phase === 'playing') return
    const pencils = pencilsRef.current
    pencilsRef.current = []
    for (let i = 0; i < pencils.length; i += 1) expirePencil(pencils[i])
  }, [phase, expirePencil])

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

    let validTargetCount = 0
    for (let targetIndex = 0; targetIndex < targetCount; targetIndex += 1) {
      const special = targetScratch.special[targetIndex]
      const poolIndex = targetScratch.indices[targetIndex]
      const generation = targetScratch.generations[targetIndex]
      if (special ?? resolveWeaponTarget(poolIndex, generation, null)) validTargetCount += 1
    }
    if (validTargetCount === 0) return

    const pencils = pencilsRef.current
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
      pencils.push(createPencilEntry({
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
      }, frameRef.current))
    }
  })

  // 예전 연필 컴포넌트들의 프레임 콜백(발사 순서대로, 연필마다 고정 스텝 → 화면 쓰기).
  usePlayingRawFrame((_, delta) => {
    const frame = frameRef.current
    const pencils = pencilsRef.current
    let anyDone = false
    for (let i = 0; i < pencils.length; i += 1) {
      const entry = pencils[i]
      if (entry.done) { anyDone = true; continue }
      // 슬롯은 예전 레이아웃 이펙트처럼 첫 프레임 전에 빌려 시작 위치를 바로 쓴다.
      if (!entry.slotTaken && frame - entry.bornFrame >= entry.startDelayFrames) {
        entry.slotTaken = true
        entry.slot = pool.allocate()
        writePencilSlot(pool, entry.slot, entry.pos, entry.yaw)
      }
      const steps = runEntryFixedSteps(entry, frame, delta, (e, fixedDelta) => stepPencil(e, fixedDelta, expirePencil))
      if (entry.done) { anyDone = true; continue }
      // 화면 쓰기는 렌더 프레임당 한 번. 고정 스텝이 여러 번 돌아도 마지막 위치만 쓴다.
      if (steps > 0 && entry.visualDirty && entry.slot >= 0) {
        entry.visualDirty = false
        writePencilSlot(pool, entry.slot, entry.pos, entry.yaw)
      }
    }
    if (anyDone) pencilsRef.current = pencilsRef.current.filter((e) => !e.done)
  })

  return (
    <>
      {/* 보이지 않는 Studio 튜닝 원본. 실제 그리기는 pool.root의 InstancedMesh가 한다. */}
      <group ref={templateRef} visible={false}>
        <PencilModel />
      </group>
      <primitive object={pool.root} />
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
