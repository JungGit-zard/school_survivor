import { memo, useRef, useState, useCallback, useMemo, useEffect, useLayoutEffect } from 'react'
import { useFrame } from '@react-three/fiber'
import { usePlayingFrame } from '../../lib/usePlayingFrame.js'
import { createEffectSlotPool, createSlotMaterials, runEntryFixedSteps, usePlayingRawFrame, useRenderFrameCounter } from '../../lib/effectSlotPool.js'
import { getWeaponGeo } from '../../lib/weaponModelCache.js'
import { useBeforePhysicsStep } from '@react-three/rapier'
import { emitSfx } from '../../lib/sfxEvents.js'
import * as THREE from 'three'
import { createMaterialStubs, registerPrewarm } from '../../lib/runtimePrewarm.js'
import { enemyBodies, enemyPool, playerPos, screenBounds } from '../../lib/refs.js'
import { useGameStore } from '../../store/useGameStore.js'
import { applyRadialDamage, isPlayerWeaponSightBlocked } from '../../lib/weaponTargeting.js'
import { isEnemyHitLive } from '../../lib/weaponCollision.js'
import { applyEraserBombImpact } from '../../lib/eraserBombImpact.js'
import { scaleEffectVisual } from '../../lib/effectVisualScale.js'
import { advanceCrashCounter, selectCrashLandingPoint } from '../../lib/starlinkCrash.js'
import { STARLINK_CRASH_SLOTS, StarlinkCrashSlot, applyStarlinkCrashLook, createStarlinkCrashEntry, hideStarlinkCrashSlot, stepStarlinkCrash } from './StarlinkSatellite.jsx'
import StudioTunedGroup, { composeStudioPartScale } from '../StudioTunedGroup.jsx'

// starlink / 고장난 스타링크
// 역할: 플레이어 주변 strikeCenter 안에서 적이 있는 지점에 무작위 낙뢰.
// strikeCount만큼 번개를 strikeSpacingMs 간격으로 순차 낙하시켜 strikeRadius 안 모든 적에 데미지.

let _strikeId = 0
let _crashId = 0
const STRIKE_DURATION_MS = 480
export const STARLINK_CHEAT_CRASH_EVENT = 'escape-zombie-school:starlink-cheat-crash'
export const STARLINK_CRASH_NO_SIGHT_BLOCK = () => false

export function dispatchStarlinkCheatCrash() {
  window.dispatchEvent(new CustomEvent(STARLINK_CHEAT_CRASH_EVENT))
}

export function createStarlinkCrash({ playerPosition, bodies, bounds, random }) {
  const landing = selectCrashLandingPoint({
    playerPos: playerPosition,
    enemyBodies: bodies,
    screenBounds: bounds,
    random,
  })
  return {
    x: landing.x,
    z: landing.z,
    bossId: landing.bossId,
  }
}

export function applyStarlinkCrashImpact(crash, eraserBomb, applyImpact = applyEraserBombImpact, impactCenter = crash) {
  return applyImpact({
    x: impactCenter.x,
    z: impactCenter.z,
    damage: eraserBomb?.damage,
    radius: eraserBomb?.radius,
    sightBlocker: STARLINK_CRASH_NO_SIGHT_BLOCK,
    ignoreSightBlock: true,
  })
}

export function enqueueStarlinkCrashImpact(queue, crash, impactCenter) {
  if (!Number.isFinite(impactCenter?.x) || !Number.isFinite(impactCenter?.z)) return false

  queue.push({
    crash,
    // The landing callback receives a mutable tracked boss end. Preserve its
    // coordinates now so a later physics step cannot damage a different spot.
    impactCenter: { x: impactCenter.x, z: impactCenter.z },
  })
  return true
}

export function flushStarlinkCrashImpactQueue(queue, eraserBomb, applyImpact = applyStarlinkCrashImpact) {
  for (let index = 0; index < queue.length; index += 1) {
    const { crash, impactCenter } = queue[index]
    applyImpact(crash, eraserBomb, undefined, impactCenter)
  }
  queue.length = 0
}

function isPoolProxy(rb) {
  return Number.isInteger(rb?.index) && rb.index >= 0 && rb.index < enemyPool.proxies.length
    && enemyPool.proxies[rb.index] === rb
}

// 낙뢰 지점 후보를 고른다. 실제 데미지는 applyRadialDamage(x,z 반경 재스캔)로 별도 적용되므로
// 여기서는 위치(x,z)만 있으면 충분하다 — pool+Map을 함께 훑되 rb 참조는 반환하지 않는다.
export function pickStrikeTargets(strikeCenter, strikeCount) {
  // 플레이어 주변 strikeCenter 안 적들을 모은 뒤 무작위로 strikeCount개 선택.
  const candidates = []
  const strikeCenterSq = strikeCenter * strikeCenter
  for (let index = 0; index <= enemyPool.highestActive; index += 1) {
    if (!enemyPool.active[index]) continue
    const x = enemyPool.posX[index]
    const z = enemyPool.posZ[index]
    const dx = x - playerPos.x
    const dz = z - playerPos.z
    if (dx * dx + dz * dz > strikeCenterSq || isPlayerWeaponSightBlocked(enemyPool.proxies[index].translation())) continue // 벽 뒤 낙뢰는 피해가 없다
    candidates.push({ x, z })
  }
  enemyBodies.forEach((rb) => {
    if (isPoolProxy(rb)) return // 풀 프록시가 Map에 중복 등록되어도 위 루프에서 이미 처리했다.
    if (!isEnemyHitLive(rb)) return
    const t = rb.translation()
    const dx = t.x - playerPos.x
    const dz = t.z - playerPos.z
    if (dx * dx + dz * dz > strikeCenterSq || isPlayerWeaponSightBlocked(t)) return
    candidates.push({ x: t.x, z: t.z })
  })
  if (candidates.length === 0) return []

  // 무작위 셔플 후 N개.
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[candidates[i], candidates[j]] = [candidates[j], candidates[i]]
  }
  return candidates.slice(0, Math.max(1, Math.floor(strikeCount)))
}

// 영구 강화 Lv10 「추가 소형 낙하 타격」: 발사마다 permanentBonusStrikeChance로 작은 낙뢰 하나 더(피해 절반, 반경 60%).
const STARLINK_SMALL_STRIKE = Object.freeze({ damage: 0.5, radius: 0.6 })

export function createStarlinkStrikeQueue(targets, weapon) {
  const spacingMs = Math.max(0, Number(weapon?.strikeSpacingMs ?? 450))
  return targets.map((target, index) => ({
    ...target,
    damage: weapon?.damage * (target.small ? STARLINK_SMALL_STRIKE.damage : 1),
    radius: (weapon?.strikeRadius ?? 1.2) * (target.small ? STARLINK_SMALL_STRIKE.radius : 1),
    critChance: weapon?.critChance,
    critMultiplier: weapon?.critMultiplier,
    delayMs: index * spacingMs,
  }))
}

// 번개 한 겹의 표시·투명도. Studio 재질 튜닝은 재질을 복제본으로 바꾸므로 원본 재질이 아니라
// 지금 메시에 붙은 재질에 쓴다. 겹은 항상 마운트해 두고 보이기만 끈다 — 늦게 마운트된 메시는
// Studio 튜닝을 못 받고, 자식 순서가 밀리면 저장된 파츠 경로가 엉뚱한 대상을 가리킨다.
function setStrikeLayer(mesh, opacity) {
  if (!mesh) return
  mesh.visible = opacity > 0
  if (mesh.material) mesh.material.opacity = opacity
}

// 확산 링의 선언 배율은 Studio 미리보기 기본 자세(age 180ms)의 확산 배율이다. 미리보기에서 보던
// 기준 크기를 base로 두고, 애니메이션은 그 base 대비 배율로만 곱한다(Studio 파츠 배율 보존).
const STRIKE_RING_REST_SCALE = 1.4

// fallback base는 선언 배율과 같아야 한다. 미리보기 루트는 이 layout effect 뒤에 base를 잡는데,
// age 180에서는 애니메이션 배율이 정확히 1이라 선언값 그대로 base가 된다.
function setStrikeRingScale(mesh, restScale, flashScale) {
  if (!mesh) return
  const animation = flashScale / STRIKE_RING_REST_SCALE
  mesh.scale.set(
    composeStudioPartScale(mesh, 'x', restScale, animation),
    composeStudioPartScale(mesh, 'y', restScale, animation),
    composeStudioPartScale(mesh, 'z', 1, 1),
  )
}

// 0..1 진행도. 처음 55%는 번개 줄기, 나머지는 ground flash. (예전 StrikeVisual applyStrike 본문)
function applyStrikeLook(refs, currentAge) {
  const t = Math.min(1, currentAge / STRIKE_DURATION_MS)
  const boltOpacity = t < 0.55 ? 1 - t / 0.55 : 0
  const flashOpacity = t >= 0.35 ? Math.max(0, 1 - (t - 0.35) / 0.65) : 0
  const flashScale = 0.5 + t * 2.4
  setStrikeLayer(refs.boltOuter, boltOpacity * 0.9)
  setStrikeLayer(refs.boltCore, boltOpacity)
  setStrikeLayer(refs.flashCore, flashOpacity * 0.95)
  setStrikeLayer(refs.flashYellow, flashOpacity * 0.88)
  setStrikeLayer(refs.ringInner, flashOpacity * 0.9)
  setStrikeLayer(refs.ringOuter, flashOpacity * 0.45)
  setStrikeRingScale(refs.ringInner, STRIKE_RING_REST_SCALE, flashScale)
  setStrikeRingScale(refs.ringOuter, STRIKE_RING_REST_SCALE * 1.6, flashScale)
}

// 번개 재질 6종(줄기 외곽·코어, 백색·노란 플래시, 안·밖 링). 예전 JSX 재질과 같은 값.
const STRIKE_MATERIAL_MAKERS = [
  () => new THREE.MeshBasicMaterial({ color: 0x44aaff, transparent: true, opacity: 0, depthWrite: false }),                         // 번개 줄기 외곽
  () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }),                         // 번개 줄기 코어
  () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), // 백색 코어 플래시
  () => new THREE.MeshBasicMaterial({ color: 0xffee00, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), // 노란 플래시
  () => new THREE.MeshBasicMaterial({ color: 0x88ddff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), // 1차 확산 링
  () => new THREE.MeshBasicMaterial({ color: 0xffff88, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), // 2차 확산 링
]

// 번개 하나의 그림 트리(예전 StrikeVisual과 같은 Studio 아이템·같은 자식 순서). 게임 슬롯과 미리보기가 함께 쓴다.
function StrikeVisualTree({ x = 0, z = 0, refs, materials, visible = true }) {
  const [boltOuterMat, boltCoreMat, flashCoreMat, flashYellowMat, ringInnerMat, ringOuterMat] = materials
  return (
    <group ref={(node) => { refs.group = node }} position={[x, 0, z]} visible={visible}>
      <StudioTunedGroup itemId="weapon-starlink">
      {/* 번개 줄기 외곽 — 선명한 청백색 두꺼운 기둥 */}
      <mesh ref={(node) => { refs.boltOuter = node }} position={[0, 2.4, 0]} material={boltOuterMat} geometry={getWeaponGeo('cylinder', 0.14, 0.06, 4.8, 8)} />
      {/* 번개 줄기 코어 — 순백색 날카로운 중심 */}
      <mesh ref={(node) => { refs.boltCore = node }} position={[0, 2.4, 0]} material={boltCoreMat} geometry={getWeaponGeo('cylinder', 0.045, 0.016, 4.8, 6)} />
      {/* 충돌 지점 백색 코어 플래시 */}
      <mesh ref={(node) => { refs.flashCore = node }} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} renderOrder={6} material={flashCoreMat} geometry={getWeaponGeo('circle', scaleEffectVisual(0.5), 32)} />
      {/* 충돌 지점 노란 플래시 */}
      <mesh ref={(node) => { refs.flashYellow = node }} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]} renderOrder={5} material={flashYellowMat} geometry={getWeaponGeo('circle', scaleEffectVisual(1.0), 32)} />
      {/* 1차 확산 링 — 청백색 */}
      <mesh ref={(node) => { refs.ringInner = node }} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]} scale={[STRIKE_RING_REST_SCALE, STRIKE_RING_REST_SCALE, 1]} renderOrder={4} material={ringInnerMat} geometry={getWeaponGeo('ring', scaleEffectVisual(0.8), scaleEffectVisual(1.05), 32)} />
      {/* 2차 확산 링 — 넓게 퍼지는 옅은 황색 외곽 glow */}
      <mesh ref={(node) => { refs.ringOuter = node }} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} scale={[STRIKE_RING_REST_SCALE * 1.6, STRIKE_RING_REST_SCALE * 1.6, 1]} renderOrder={3} material={ringOuterMat} geometry={getWeaponGeo('ring', scaleEffectVisual(0.85), scaleEffectVisual(1.15), 32)} />
      </StudioTunedGroup>
    </group>
  )
}

// Studio 미리보기(고정 age)용. 게임은 아래 StrikeSlot이 같은 트리를 슬롯 재질로 그린다.
export function StrikeVisual({ x, z, age = 0, ageRef = null }) {
  const refsRef = useRef(null)
  if (!refsRef.current) refsRef.current = {}
  const materials = useMemo(() => STRIKE_MATERIAL_MAKERS.map((make) => make()), [])
  useEffect(() => () => { for (const material of materials) material.dispose() }, [materials])
  const applyStrike = () => applyStrikeLook(refsRef.current, ageRef ? ageRef.current : age)
  // StudioTunedGroup(자식)의 튜닝·재질 복제가 끝난 뒤, 첫 페인트 전에 한 번 적용한다.
  useLayoutEffect(applyStrike)
  useFrame(applyStrike)
  return <StrikeVisualTree x={x} z={z} refs={refsRef.current} materials={materials} />
}

// ── 풀(2026-12-21, graphics-methodology 3.2·3.3·3.8) ───────────────────────────────────────────────
// 예전: 낙뢰마다 StrikeWrapper(프레임 콜백) + 지연이 끝나면 StrikeVisual(재질 6개 새로 생성 + StudioTunedGroup)을, 추락마다
// StarlinkCrashSequence를 React로 마운트했다. 지금: 무기를 장착할 때 번개 슬롯·추락 슬롯을 고정 개수만 마운트해 숨겨 두고,
// 낙뢰·추락은 평범한 목록 항목이 슬롯을 빌려 ref로 그린다. 게임 로직(지연·피해·추락 충격·좀론비스크)은 목록에서 예전 콜백 본문
// 그대로 돈다(lib/effectSlotPool.js runEntryFixedSteps: 항목마다 자기 고정 스텝 시계, 발사 다음 렌더 프레임부터 = 예전 마운트 시점).
// 낙뢰와 추락은 한 목록에 만든 순서대로 둔다 — 예전 프레임 콜백도 마운트 순서대로 돌았다.
// 번개 슬롯 수: 한 번 발사에 strikeCount ≤ 3(카드 상한)개가 450 ms 간격, 하나는 480 ms만 보인다 → 한 발사 안에서 동시에 2개.
// 쿨다운(기본 5 s) ≫ 3 × 450 + 480 ms라 발사끼리 겹치지 않는다. 쿨다운이 1 s대로 줄어도 3개. 여유 1.
export const STARLINK_STRIKE_SLOTS = 4

const strikeSlotMaterials = createSlotMaterials(STARLINK_STRIKE_SLOTS, STRIKE_MATERIAL_MAKERS)

const StrikeSlot = memo(function StrikeSlot({ slot }) {
  return <StrikeVisualTree refs={slot.refs} materials={strikeSlotMaterials.get()[slot.index]} visible={false} />
})

function createStrikeEntry(strike, bornFrame) {
  const started = (strike.delayMs ?? 0) <= 0
  return {
    kind: 'strike',
    ...strike,
    delayMs: strike.delayMs ?? 0,
    bornFrame,
    startDelayFrames: 1, // 예전 setStrikes(useState) 커밋 다음 프레임에 마운트됐다
    clock: null,
    visual: null,
    shown: false,
    age: 0,
    strikeAge: 0,
    // 지연이 없으면 StrikeVisual이 StrikeWrapper와 함께 마운트됐다(예전 useState(delayMs <= 0)).
    started,
    visualFrom: started ? bornFrame + 1 : Infinity,
    damageDealt: false,
    done: false,
  }
}

// 예전 StrikeWrapper의 usePlayingFrame 본문(한 고정 스텝).
function stepStrike(entry, delta, frame, onStart, onDone) {
  if (entry.done) return
  entry.age += delta * 1000
  if (entry.age < entry.delayMs) return
  // 지연이 끝난 스텝: 예전에는 setStarted로 다음 커밋에 번개를 마운트했다 → 다음 렌더 프레임부터 보인다.
  if (!entry.started) {
    entry.started = true
    entry.visualFrom = frame + 1
    onStart(entry)
  }
  const strikeAge = entry.age - entry.delayMs
  entry.strikeAge = strikeAge
  if (strikeAge > STRIKE_DURATION_MS) {
    entry.done = true
    onDone(entry)
    return
  }

  // strike가 떨어진 직후(t≈0.3-0.5 구간)에 1회 데미지 적용.
  if (!entry.damageDealt && strikeAge >= STRIKE_DURATION_MS * 0.3) {
    entry.damageDealt = true
    const { x, z, radius, damage, critChance, critMultiplier } = entry
    const hitCount = applyRadialDamage({ x, z, radius, damage, knockback: 1.4, knockbackMs: 80, critChance, critMultiplier })
    if (hitCount > 0) emitSfx({ id: 'starlinkHit' })
  }
}

function hideStrikeSlot(slot) {
  if (slot?.refs.group) slot.refs.group.visible = false
}

export function StarlinkWeapon() {
  const frameRef = useRenderFrameCounter()
  const strikePool = useMemo(() => createEffectSlotPool(STARLINK_STRIKE_SLOTS, 'starlink-strike'), [])
  const crashPool = useMemo(() => createEffectSlotPool(STARLINK_CRASH_SLOTS, 'starlink-crash'), [])
  // 낙뢰·추락 항목(만든 순서). 비활성이 되어도 남은 낙뢰·추락은 끝까지 돈다(예전 목록도 비우지 않았다).
  const effectsRef = useRef([])
  // 끝난 추락 그림은 다음 프레임에 숨긴다(예전 컴포넌트는 끝난 프레임까지 그려지고 다음 커밋에 언마운트됐다).
  const pendingCrashHidesRef = useRef([])
  const lastFireRef = useRef(0)
  // 추락: 15회 발사마다 위성이 지우개 폭탄 위력으로 착지한다.
  const fireCountRef = useRef(0)
  // 슬롯 마운트 여부가 바뀔 때만(비활성 상태의 치트 추락 시작·마지막 항목 끝) 다시 렌더한다. 사건마다가 아니다.
  const [, bumpMount] = useState(0)
  const phase = useGameStore((s) => s.phase)
  const weapons = useGameStore((s) => s.weapons)
  const phaseRef = useRef(phase)
  const eraserBombRef = useRef(weapons.eraserBomb)
  const pendingCrashImpactsRef = useRef([])
  const active = !!weapons.starlink?.active
  const activeRef = useRef(active)
  phaseRef.current = phase
  eraserBombRef.current = weapons.eraserBomb
  activeRef.current = active
  // 예전 조건 `!weapons.starlink?.active && strikes.length === 0 && crashes.length === 0`이면 null — 남은 항목이 있으면 슬롯을 유지한다.
  const slotsMounted = active || effectsRef.current.length > 0
  const slotsMountedRef = useRef(slotsMounted)
  slotsMountedRef.current = slotsMounted

  const removeEffect = useCallback((entry) => {
    effectsRef.current = effectsRef.current.filter((e) => e !== entry)
    if (effectsRef.current.length === 0 && !activeRef.current) bumpMount((n) => n + 1)
  }, [])

  const startStrikeVisual = useCallback((entry) => {
    // 모든 슬롯이 바쁘면 가장 오래된 그림을 넘겨받는다 — 그 그림은 새 낙뢰가 보이기 전까지 숨긴다.
    hideStrikeSlot(strikePool.acquire(entry))
  }, [strikePool])

  const finishStrike = useCallback((entry) => {
    // 끝 스텝의 t = 1 → 모든 겹이 투명 0(예전에도 보이지 않았다) — 바로 숨겨도 화면이 같다.
    hideStrikeSlot(entry.visual)
    strikePool.release(entry.visual)
    removeEffect(entry)
  }, [strikePool, removeEffect])

  const finishCrash = useCallback((entry) => {
    if (entry.visual) pendingCrashHidesRef.current.push({ entry, slot: entry.visual, frame: frameRef.current })
    removeEffect(entry)
  }, [removeEffect, frameRef])

  const queueCrashImpact = useCallback((crash, impactCenter) => {
    enqueueStarlinkCrashImpact(pendingCrashImpactsRef.current, crash, impactCenter)
  }, [])

  const appendCrash = useCallback(() => {
    const crash = createStarlinkCrash({
      playerPosition: playerPos,
      bodies: enemyBodies,
      bounds: screenBounds,
    })
    const c = { id: ++_crashId, ...crash }
    const entry = createStarlinkCrashEntry(c, frameRef.current, (impactCenter) => queueCrashImpact(c, impactCenter))
    crashPool.acquire(entry)
    effectsRef.current = [...effectsRef.current, entry]
    // 비활성 무기의 치트 추락: 슬롯을 마운트하려고 한 번 다시 렌더한다(예전 setCrashes와 같은 커밋 시점).
    if (!slotsMountedRef.current) bumpMount((n) => n + 1)
  }, [crashPool, frameRef, queueCrashImpact])

  useBeforePhysicsStep(() => {
    const queue = pendingCrashImpactsRef.current
    if (queue.length === 0) return

    // Do not allow a callback queued at the phase boundary to deal damage
    // after the game has stopped. Dropping it also prevents stale replay hits.
    if (phaseRef.current !== 'playing') {
      queue.length = 0
      return
    }

    flushStarlinkCrashImpactQueue(queue, eraserBombRef.current)
  })

  useEffect(() => {
    if (phase !== 'playing') pendingCrashImpactsRef.current.length = 0
  }, [phase])

  useEffect(() => {
    const triggerCrash = () => appendCrash()
    window.addEventListener(STARLINK_CHEAT_CRASH_EVENT, triggerCrash)
    return () => window.removeEventListener(STARLINK_CHEAT_CRASH_EVENT, triggerCrash)
  }, [appendCrash])

  usePlayingFrame(({ clock }) => {
    const w = weapons.starlink
    if (phase !== 'playing' || !w?.active) return
    const now = clock.elapsedTime * 1000
    if (now - lastFireRef.current < w.cooldown) return

    const targets = pickStrikeTargets(w.strikeCenter ?? 5, w.strikeCount ?? 1)
    if (targets.length === 0) return
    if (Math.random() < (w.permanentBonusStrikeChance ?? 0)) targets.push({ ...pickStrikeTargets(w.strikeCenter ?? 5, 1)[0], small: true })

    lastFireRef.current = now
    emitSfx({ id: 'starlinkFire' })
    const nextStrikes = createStarlinkStrikeQueue(targets, w).map((strike) => createStrikeEntry({
      id: ++_strikeId,
      ...strike,
    }, frameRef.current))
    for (const entry of nextStrikes) if (entry.started) startStrikeVisual(entry)
    effectsRef.current = [...effectsRef.current, ...nextStrikes]

    // 15회 발사 카운트 — trigger 시 위성 추락을 시작하고 카운터를 리셋한다.
    const adv = advanceCrashCounter(fireCountRef.current)
    fireCountRef.current = adv.count
    if (adv.trigger) {
      appendCrash()
    }
  })

  // 예전 StrikeWrapper·StarlinkCrashSequence들의 usePlayingFrame(마운트 순서 = 목록 순서, 항목마다 자기 고정 스텝 시계).
  const stepStrikeFn = useCallback((entry, delta) => stepStrike(entry, delta, frameRef.current, startStrikeVisual, finishStrike), [frameRef, startStrikeVisual, finishStrike])
  const stepCrashFn = useCallback((entry, delta) => stepStarlinkCrash(entry, delta, finishCrash), [finishCrash])
  usePlayingRawFrame((_, delta) => {
    const frame = frameRef.current
    const list = effectsRef.current
    for (let i = 0; i < list.length; i += 1) {
      const entry = list[i]
      if (entry.done) continue
      runEntryFixedSteps(entry, frame, delta, entry.kind === 'strike' ? stepStrikeFn : stepCrashFn)
    }
  })

  // 그림(예전 StrikeVisual의 일반 useFrame, 추락은 예전 렌더 본문). 일시정지 중에도 돈다 — 값은 스텝에서만 바뀐다.
  useFrame(() => {
    const frame = frameRef.current
    const pending = pendingCrashHidesRef.current
    if (pending.length > 0) {
      let kept = 0
      for (let i = 0; i < pending.length; i += 1) {
        const item = pending[i]
        if (item.frame >= frame) { pending[kept++] = item; continue }
        if (item.slot.owner === item.entry) {
          hideStarlinkCrashSlot(item.slot)
          crashPool.release(item.slot)
        }
      }
      pending.length = kept
    }
    const list = effectsRef.current
    for (let i = 0; i < list.length; i += 1) {
      const entry = list[i]
      const slot = entry.visual
      if (!slot || entry.done) continue
      if (entry.kind === 'strike') {
        if (frame < entry.visualFrom) continue
        const group = slot.refs.group
        if (!group) continue
        if (!entry.shown) { entry.shown = true; group.position.set(entry.x, 0, entry.z) }
        group.visible = true
        applyStrikeLook(slot.refs, entry.strikeAge)
      } else if (frame - entry.bornFrame >= entry.startDelayFrames) {
        applyStarlinkCrashLook(slot, entry)
      }
    }
  })

  if (!slotsMounted) return null

  return (
    <>
      {strikePool.slots.map((slot) => <StrikeSlot key={slot.index} slot={slot} />)}
      {crashPool.slots.map((slot) => <StarlinkCrashSlot key={slot.index} slot={slot} />)}
    </>
  )
}

// 진입 예열(lib/runtimePrewarm.js, 2026-12-20 일반성 규칙): 번개 기둥(투명 앞면)·충돌 플래시·고리(투명 양면)의 슬롯 재질.
// 무기 풀(stageRunProfile.weaponIds)에 이 무기가 있는 스테이지면 게임이 쓰는 바로 그 슬롯 재질을 숨긴 스텁에 붙여 진입 때 컴파일한다
// (공유 재질이라 스텁이 버리지 않는다). 이후 판 도중 재질을 새로 만들지 않는다.
registerPrewarm({
  key: 'weapon-fx:Starlink.jsx',
  when: { weapons: ['starlink'] },
  create: () => createMaterialStubs('starlink-fx', [], { shared: strikeSlotMaterials.all() }),
  source: 'components/Weapons/Starlink.jsx',
})
