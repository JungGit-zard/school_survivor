import { useRef, useCallback, useEffect, useMemo } from 'react'
import { usePlayingFrame } from '../../lib/usePlayingFrame.js'
import { createEffectSlotPool, createSlotMaterials, runEntryFixedSteps, runEntryVisualFrame, usePlayingRawFrame, useRenderFrameCounter } from '../../lib/effectSlotPool.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import * as THREE from 'three'
import { createMaterialStubs, registerPrewarm } from '../../lib/runtimePrewarm.js'
import { playerPos } from '../../lib/refs.js'
import { useGameStore } from '../../store/useGameStore.js'
import { outlineMat, toonMat, inflateScale } from '../../lib/toon.js'
import { getWeaponGeo, lazyWeaponAssets } from '../../lib/weaponModelCache.js'
import { findBestSplashTarget, applyRadialDamage } from '../../lib/weaponTargeting.js'
import StudioTunedGroup from '../StudioTunedGroup.jsx'
import { WALL_PUDDLE_OVERLAY_RENDER_ORDER, WALL_PUDDLE_STAGES, wallPuddleOverlayProps } from '../../lib/wallPuddleStencil.js'

let _flaskId = 0
const FLASK_FLIGHT_DURATION = 1.55

// 플라스크 슬롯은 무기를 집을 때 고정 개수만 마운트된다(아래 풀). 재질·지오메트리는 모듈 싱글턴으로 모든 슬롯이 공유한다
// (Pencil.jsx getPencilModelAssets와 같은 이유, lib/weaponModelCache.js).
const getFlaskAssets = lazyWeaponAssets(() => {
  // 유리는 반투명 처리 — 불투명하면 안의 녹색 액체가 가려져 보이지 않는다.
  // depthWrite=false로 두어 불투명 액체(먼저 렌더)가 비쳐 보이도록 한다.
  const glassMat = toonMat(0xc2f2ff, 0.06)
  glassMat.transparent = true
  glassMat.opacity = 0.28
  glassMat.depthWrite = false
  return {
    glassMat,
    // 밝게 빛나는 라임그린 액체 — emissive를 높여 발광감을 준다.
    liquidMat: toonMat(0x53e028, 0.5),
    bubbleMat: toonMat(0xc7ffa6, 0.55),
    corkMat: toonMat(0xd6ad77, 0.08),
    outMat: outlineMat(0.94),
  }
})

export function FlaskModel() {
  const { glassMat, liquidMat, bubbleMat, corkMat, outMat } = getFlaskAssets()

  return (
    <StudioTunedGroup itemId="weapon-science-flask">
      <group scale={[0.42, 0.42, 0.42]} rotation={[0.1, 0, -0.35]}>
      {/* 본체(원뿔) — 둥글게 보이도록 분할수를 높임 */}
      <mesh material={outMat} scale={inflateScale([1.1, 1.1, 1.1])} position={[0, -0.08, 0]} geometry={getWeaponGeo('cone', 0.34, 0.46, 24)} />
      <mesh material={glassMat} position={[0, -0.08, 0]} geometry={getWeaponGeo('cone', 0.34, 0.46, 24)} />
      {/* 녹색 액체 — 원뿔 안쪽을 약 2/3까지 채우는 절두체, 윗면은 평평한 수면 */}
      <mesh material={liquidMat} position={[0, -0.15, 0]} geometry={getWeaponGeo('cylinder', 0.10, 0.31, 0.30, 24)} />
      {/* 기포 */}
      <mesh material={bubbleMat} position={[0.07, -0.18, 0.05]} geometry={getWeaponGeo('sphere', 0.035, 8, 8)} />
      <mesh material={bubbleMat} position={[-0.06, -0.1, 0.04]} geometry={getWeaponGeo('sphere', 0.028, 8, 8)} />
      <mesh material={bubbleMat} position={[0.02, -0.23, -0.05]} geometry={getWeaponGeo('sphere', 0.024, 8, 8)} />
      {/* 목(투명 유리) */}
      <mesh material={outMat} scale={inflateScale([1.14, 1.1, 1.14])} position={[0, 0.25, 0]} geometry={getWeaponGeo('cylinder', 0.09, 0.09, 0.32, 16)} />
      <mesh material={glassMat} position={[0, 0.25, 0]} geometry={getWeaponGeo('cylinder', 0.09, 0.09, 0.32, 16)} />
      {/* 코르크 마개 */}
      <mesh material={outMat} scale={inflateScale([1.12, 1.12, 1.12])} position={[0, 0.46, 0]} geometry={getWeaponGeo('cylinder', 0.1, 0.1, 0.12, 16)} />
      <mesh material={corkMat} position={[0, 0.46, 0]} geometry={getWeaponGeo('cylinder', 0.1, 0.1, 0.12, 16)} />
      </group>
    </StudioTunedGroup>
  )
}

// ── 화학 웅덩이 존 (리워크 2026-07-04) ─────────────────────────────────
// 플라스크가 깨진 자리에 남는 원형 화학액체 웅덩이. durationMs 동안 유지되며
// 위에 있는 모든 좀비에게 1초마다 tickDamage(연필 Lv1)를 입힌다.
const ZONE_TICK_MS = 1000
const ZONE_FADE_SEC = 0.7   // 종료 직전 페이드아웃 구간

// 웅덩이는 어떤 스테이지 바닥 무늬보다도 항상 위에 보여야 한다(Terry 2026-12-06).
// 웅덩이는 depthWrite=false 투명 원판이라 depth test로만 가려진다 — 예전 높이 0.012/0.014는
// Stage 3 체육관 센터 서클 페인트(0.015, 깊이 기록)와 코트 라인(0.02, 불투명) 아래라 그 자리에서
// 웅덩이가 라인·페인트 밑으로 사라졌다. 이 높이는 모든 바닥 무늬 윗면(현재 최대 0.02)보다 높아야
// 하고, 좀비·로사리 발밑(바닥 위 0.03 남짓)을 눈에 띄게 덮지 않을 만큼 낮아야 한다.
// polygonOffset은 깊이 정밀도가 낮은 기기에서 바닥과 z-파이팅하지 않게 카메라 쪽으로 살짝 당긴다.
export const FLASK_ZONE_POOL_Y = 0.032
export const FLASK_ZONE_CORE_Y = 0.034
export const FLASK_ZONE_POLYGON_OFFSET = Object.freeze({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 })

// 벽 위 겹쳐 그리기 사본(Stage 3, Terry 2026-12-07 "회색 띠도 녹색 원 아래로 깔아"): 웅덩이 원판과 같은 모양을
// 깊이 판정 없이, 실제로 보이는 경계 벽 픽셀(스텐실 비트, lib/wallPuddleStencil.js)에만 덧칠한다.
// 바닥 위 웅덩이는 원래 원판이 그대로 그리고, 벽에 가려진 부분만 이 사본이 벽 위로 보이게 한다.
export const FLASK_WALL_OVERLAY_PROPS = Object.freeze(wallPuddleOverlayProps())


// ── 풀(2026-12-21, graphics-methodology 3.2·3.3·3.8) ───────────────────────────────────────────────
// 예전: 던질 때마다 FlaskProjectile, 깨질 때마다 FlaskExplosion(JSX 재질 1개)과 ChemicalZone(JSX 재질 2~4개)을
// React로 마운트했다. 지금: 무기를 집을 때 플라스크·튐·웅덩이 슬롯을 고정 개수만 마운트해 숨겨 두고, 사건은 평범한
// 목록 항목이 슬롯을 빌려 ref로 그린다. 게임 로직(비행·착탄 피해·웅덩이 틱 피해·수명)은 목록에서 예전 콜백 본문
// 그대로 돈다(lib/effectSlotPool.js: 항목마다 자기 고정 스텝 시계, 발사 다음 렌더 프레임부터 = 예전 마운트 시점).
// 플라스크·튐·웅덩이는 한 목록에 만든 순서(= 예전 마운트 순서)대로 있어, 같은 프레임의 착탄 피해와 웅덩이 틱 순서도 예전과 같다.
// 웅덩이 피해는 슬롯과 무관하다 — 슬롯이 모자라도 항목은 목록에 남아 끝까지 틱 피해를 준다(그림만 가장 오래된 것을 넘겨받는다).
export const FLASK_PROJECTILE_SLOTS = 2  // 공중의 플라스크는 늘 1개(발사 게이트: activeFlasks가 비어야 던진다). 여유 1.
export const FLASK_EXPLOSION_SLOTS = 2   // 튐 0.36 s, 착탄은 비행 1.55 s 간격 이상 — 동시 1개. 여유 1.
// 웅덩이 최대 수명 ≈ (5 s × 영구 지속시간 보너스 ≤ +25 %) + 레벨업 4번 × 1 s ≈ 10.3 s, 착탄 간격 ≥ 비행 1.55 s
// → 겹치는 웅덩이 ≤ 7개(쿨다운과 무관한 상한). 8이면 넘겨받기가 일어나지 않는다.
export const FLASK_ZONE_SLOTS = 8

// 슬롯마다 재질 하나씩(투명도가 웅덩이·튐마다 따로 움직인다). 예전 JSX 재질과 같은 값.
const flaskExplosionMaterials = createSlotMaterials(FLASK_EXPLOSION_SLOTS, [
  () => new THREE.MeshBasicMaterial({ color: 0x6dff7a, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide }),
])
const flaskZoneMaterials = createSlotMaterials(FLASK_ZONE_SLOTS, [
  // 웅덩이 본체 — 산성 그린 반투명 원판
  () => new THREE.MeshBasicMaterial({ color: 0x46c81e, transparent: true, opacity: 0.46, depthWrite: false, side: THREE.DoubleSide, ...FLASK_ZONE_POLYGON_OFFSET }),
  // 중심 발광 코어 — 더 밝은 라임
  () => new THREE.MeshBasicMaterial({ color: 0x86ff4f, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, ...FLASK_ZONE_POLYGON_OFFSET }),
  // 벽 위 겹쳐 그리기 사본(Stage 3만 마운트된다)
  () => new THREE.MeshBasicMaterial({ color: 0x46c81e, opacity: 0.46, side: THREE.DoubleSide, ...FLASK_WALL_OVERLAY_PROPS }),
  () => new THREE.MeshBasicMaterial({ color: 0x86ff4f, opacity: 0.5, side: THREE.DoubleSide, ...FLASK_WALL_OVERLAY_PROPS }),
])

// 슬롯 = 예전 FlaskProjectile의 그림 트리 그대로(같은 Studio 아이템·같은 파츠 순서). 무기를 집을 때 한 번 마운트된다.
function FlaskProjectileSlot({ slot }) {
  const refs = slot.refs
  return (
    <group ref={(node) => { refs.group = node }} visible={false}>
      <FlaskModel />
    </group>
  )
}

// 슬롯 = 예전 FlaskExplosion의 원판(위치는 빌릴 때 쓴다).
function FlaskExplosionSlot({ slot }) {
  const [splashMat] = flaskExplosionMaterials.get()[slot.index]
  const refs = slot.refs
  return (
    <mesh ref={(node) => { refs.mesh = node }} visible={false} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4} material={splashMat} geometry={getWeaponGeo('circle', 0.5, 48)} />
  )
}

// 슬롯 = 예전 ChemicalZone의 원판·코어(+ Stage 3 벽 덧칠 사본, 원판의 자식이라 원판 크기를 따른다).
function ChemicalZoneSlot({ slot, wallOverlay }) {
  const [poolMat, coreMat, poolOverlayMat, coreOverlayMat] = flaskZoneMaterials.get()[slot.index]
  const refs = slot.refs
  return (
    <group ref={(node) => { refs.group = node }} visible={false}>
      {/* 웅덩이 본체 — 산성 그린 반투명 원판 */}
      <mesh ref={(node) => { refs.pool = node }} rotation={[-Math.PI / 2, 0, 0]} position={[0, FLASK_ZONE_POOL_Y, 0]} renderOrder={1} material={poolMat} geometry={getWeaponGeo('circle', 1, 40)}>
        {wallOverlay && (
          <mesh ref={(node) => { refs.poolOverlay = node }} name="flask-zone-pool-wall-overlay" renderOrder={WALL_PUDDLE_OVERLAY_RENDER_ORDER.pool} material={poolOverlayMat} geometry={getWeaponGeo('circle', 1, 40)} />
        )}
      </mesh>
      {/* 중심 발광 코어 — 더 밝은 라임 */}
      <mesh ref={(node) => { refs.core = node }} rotation={[-Math.PI / 2, 0, 0]} position={[0, FLASK_ZONE_CORE_Y, 0]} renderOrder={2} material={coreMat} geometry={getWeaponGeo('circle', 1, 32)}>
        {wallOverlay && (
          <mesh ref={(node) => { refs.coreOverlay = node }} name="flask-zone-core-wall-overlay" renderOrder={WALL_PUDDLE_OVERLAY_RENDER_ORDER.core} material={coreOverlayMat} geometry={getWeaponGeo('circle', 1, 32)} />
        )}
      </mesh>
    </group>
  )
}

// 예전 FlaskProjectile의 usePlayingFrame 본문(한 고정 스텝). 그룹 쓰기는 entry.look에 담는다.
function stepFlask(entry, delta, onExplode) {
  if (entry.exploded) return
  entry.age += delta
  const { start, target } = entry
  const look = entry.look
  const t = Math.min(1, entry.age / FLASK_FLIGHT_DURATION)
  const ease = 1 - Math.pow(1 - t, 2)

  look.x = THREE.MathUtils.lerp(start[0], target.x, ease)
  look.z = THREE.MathUtils.lerp(start[2], target.z, ease)
  look.y = start[1] + Math.sin(t * Math.PI) * 1.55 - t * 0.25
  look.rx += delta * 5.2
  look.ry += delta * 7.4
  look.rz -= delta * 6.6

  if (t >= 1) {
    entry.exploded = true
    const { radius, damage, zoneRadius, zoneDurationMs, zoneTickDamage, critChance, critMultiplier } = entry
    onExplode(entry, { x: target.x, z: target.z, radius, damage, zoneRadius, zoneDurationMs, zoneTickDamage, critChance, critMultiplier })
  }
}

// 예전 ChemicalZone의 usePlayingFrame 본문(한 고정 스텝). 원판 쓰기는 entry.look에 담는다.
function stepZone(entry, delta) {
  if (entry.done) return
  entry.age += delta
  const { x, z, radius, durationMs, tickDamage, critChance, critMultiplier } = entry
  const ageMs = entry.age * 1000

  if (ageMs >= durationMs) {
    entry.done = true
    return
  }

  // 1초마다 웅덩이 위 좀비 전원에게 틱 데미지 (넉백 없음 — 지속 피해 존)
  entry.tickTimer += delta * 1000
  if (entry.tickTimer >= ZONE_TICK_MS) {
    entry.tickTimer -= ZONE_TICK_MS
    const hitCount = applyRadialDamage({ x, z, radius, damage: tickDamage, knockback: 0, knockbackMs: 0, critChance, critMultiplier, weaponKey: 'scienceFlask' })
    if (hitCount > 0) emitSfx({ id: 'flaskTick', volume: 0.18 })
  }

  // 표면 일렁임 + 종료 직전 페이드아웃
  const remainSec = durationMs / 1000 - entry.age
  const fade = Math.min(1, remainSec / ZONE_FADE_SEC)
  const wobble = 1 + Math.sin(entry.age * 3.1) * 0.025
  const look = entry.look
  look.poolScale = radius * wobble
  look.poolOpacity = 0.46 * fade
  look.coreScale = radius * 0.62 * (2 - wobble)
  look.coreOpacity = 0.5 * fade
}

// 예전 FlaskExplosion의 usePlayingVisualFrame 본문(화면 연출만).
function stepFlaskExplosion(entry, delta) {
  entry.age += delta
  const t = Math.min(1, entry.age / 0.36)
  const mesh = entry.visual?.refs.mesh
  if (mesh) {
    mesh.scale.setScalar(0.2 + entry.radius * 2 * t)
    mesh.material.opacity = 0.38 * (1 - t)
  }
  if (t >= 1) entry.done = true
}

// 슬롯 초기 상태 = 예전 새 마운트(그룹 위치 start, 회전 0).
function resetFlaskSlot(slot, entry) {
  const group = slot.refs.group
  if (!group) return
  group.visible = false
  group.position.set(entry.start[0], entry.start[1], entry.start[2])
  group.rotation.set(0, 0, 0)
}

function applyFlaskLook(slot, look) {
  const group = slot.refs.group
  if (!group) return
  group.visible = true
  group.position.set(look.x, look.y, look.z)
  group.rotation.set(look.rx, look.ry, look.rz)
}

// 예전 컴포넌트는 마운트된 프레임(발사 다음 렌더 프레임)부터 그려졌다 — 그 프레임에 고정 스텝이 0번이면(120Hz) 새 마운트 모습 그대로.
// 슬롯도 그 프레임부터 보이고, 아직 안 돈 항목은 빌릴 때 맞춘 새 마운트 모습을 보인다.
function isEntryShown(entry, frame) {
  return frame - entry.bornFrame >= entry.startDelayFrames
}

function hideFlaskSlot(slot) {
  if (slot?.refs.group) slot.refs.group.visible = false
}

function resetFlaskExplosionSlot(slot, entry) {
  const mesh = slot.refs.mesh
  if (!mesh) return
  mesh.visible = false
  mesh.position.set(entry.x, 0.07, entry.z)
  mesh.scale.setScalar(1)
  mesh.material.opacity = 0.38
}

function hideFlaskExplosionSlot(slot) {
  if (slot?.refs.mesh) slot.refs.mesh.visible = false
}

function setOpacity(mesh, opacity) {
  if (mesh) mesh.material.opacity = opacity
}

// 슬롯 초기 상태 = 예전 새 마운트(그룹 위치 (x, 0, z), 원판 크기 1, 재질 투명도 JSX 값).
function resetZoneSlot(slot, entry) {
  const { group, pool, core, poolOverlay, coreOverlay } = slot.refs
  if (!group) return
  group.visible = false
  group.position.set(entry.x, 0, entry.z)
  if (pool) pool.scale.setScalar(1)
  if (core) core.scale.setScalar(1)
  setOpacity(pool, 0.46)
  setOpacity(core, 0.5)
  setOpacity(poolOverlay, 0.46)
  setOpacity(coreOverlay, 0.5)
}

function applyZoneLook(slot, look) {
  const { group, pool, core, poolOverlay, coreOverlay } = slot.refs
  if (!group) return
  group.visible = true
  if (pool) {
    pool.scale.setScalar(look.poolScale)
    pool.material.opacity = look.poolOpacity
  }
  if (core) {
    core.scale.setScalar(look.coreScale)
    core.material.opacity = look.coreOpacity
  }
  setOpacity(poolOverlay, look.poolOpacity)
  setOpacity(coreOverlay, look.coreOpacity)
}

function hideZoneSlot(slot) {
  if (slot?.refs.group) slot.refs.group.visible = false
}

export function ScienceFlaskSplash() {
  const frameRef = useRenderFrameCounter()
  const flaskPool = useMemo(() => createEffectSlotPool(FLASK_PROJECTILE_SLOTS, 'flask'), [])
  const explosionPool = useMemo(() => createEffectSlotPool(FLASK_EXPLOSION_SLOTS, 'flask-explosion'), [])
  const zonePool = useMemo(() => createEffectSlotPool(FLASK_ZONE_SLOTS, 'flask-zone'), [])
  // 플라스크·튐·웅덩이 항목을 만든 순서대로(= 예전 컴포넌트 마운트 순서 = 예전 프레임 콜백 순서).
  const effectsRef = useRef([])
  const activeFlasksRef = useRef([])
  const lastFireRef = useRef(0)
  const phase = useGameStore((s) => s.phase)
  const weapons = useGameStore((s) => s.weapons)
  const wallOverlay = useGameStore((s) => WALL_PUDDLE_STAGES.includes(s.currentStageId))

  // A replacement card can drop the weapon while a shot is in the air. The old per-shot components unmounted
  // without their onExplode/onExpire, so the lists are cleared here (same bug class as balanceqa F1 for
  // onigiri/miniRosari). Damaging chemical zones are cleared too, otherwise they restart their full 5 s of ticks.
  const active = !!weapons.scienceFlask?.active
  useEffect(() => {
    if (active) return
    activeFlasksRef.current = []
    effectsRef.current = []
    flaskPool.releaseAll()
    explosionPool.releaseAll()
    zonePool.releaseAll()
  }, [active, flaskPool, explosionPool, zonePool])

  const explode = useCallback((entry, blast) => {
    activeFlasksRef.current = activeFlasksRef.current.filter((item) => item !== entry)
    hideFlaskSlot(entry.visual)
    flaskPool.release(entry.visual)

    emitSfx({ id: 'flaskHit', volume: 0.65 })
    applyRadialDamage({
      x: blast.x, z: blast.z, radius: blast.radius, damage: blast.damage,
      knockback: 2.8, knockbackMs: 100,
      canCrit: false, damageType: 'explosive', attackTags: ['radial', 'explosive', 'chemical'],
      weaponKey: 'scienceFlask',
    })

    // 예전 setExplosions·setZones(useState) 커밋 다음 프레임에 마운트됐다 → startDelayFrames 1.
    const bornFrame = frameRef.current
    const explosion = { kind: 'explosion', id: entry.id, x: blast.x, z: blast.z, radius: blast.radius, age: 0, done: false, bornFrame, startDelayFrames: 1, clock: null, visual: null }
    resetFlaskExplosionSlot(explosionPool.acquire(explosion), explosion)
    // 깨진 자리에 화학 웅덩이 존 생성 (쿨다운 2.8s < 지속 5s+ → 다중 존 허용)
    const zone = {
      kind: 'zone', id: entry.id, x: blast.x, z: blast.z,
      radius: blast.zoneRadius, durationMs: blast.zoneDurationMs, tickDamage: blast.zoneTickDamage,
      critChance: blast.critChance, critMultiplier: blast.critMultiplier,
      age: 0, tickTimer: 0, done: false, bornFrame, startDelayFrames: 1, clock: null, visual: null,
      look: { poolScale: 1, poolOpacity: 0.46, coreScale: 1, coreOpacity: 0.5 },
    }
    resetZoneSlot(zonePool.acquire(zone), zone)
    effectsRef.current.push(explosion, zone)
  }, [flaskPool, explosionPool, zonePool, frameRef])

  usePlayingFrame(({ clock }) => {
    const w = weapons.scienceFlask
    if (phase !== 'playing' || !w?.active) return
    const now = clock.elapsedTime * 1000
    if (now - lastFireRef.current < w.cooldown) return
    if (activeFlasksRef.current.length > 0) return

    const target = findBestSplashTarget(w.range ?? 2, w.radius ?? 1.6)
    if (!target) return
    lastFireRef.current = now
    emitSfx({ id: 'flaskFire' })

    const start = [playerPos.x, playerPos.y + 0.36, playerPos.z]
    const next = {
      kind: 'flask',
      id: ++_flaskId,
      start,
      target: { x: target.x, z: target.z },
      // 발사 게이트와 동일한 폴백을 둬, radius가 undefined여도 폭발 거리 판정이
      // NaN(전 적 타격)이 되지 않게 한다.
      radius: w.radius ?? 1.6,
      damage: w.damage ?? 7.5,
      zoneRadius: w.zoneRadius ?? 1.4,
      zoneDurationMs: w.zoneDurationMs ?? 5000,
      // 카탈로그는 PENCIL_DERIVED_DAMAGE_BASELINE(1.5)을 주입한다 — 폴백 6은 그 4배였다.
      zoneTickDamage: w.zoneTickDamage ?? 1.5,
      critChance: w.critChance,
      critMultiplier: w.critMultiplier,
      // 예전 setFlasks(useState) 커밋 다음 프레임에 마운트됐다.
      bornFrame: frameRef.current, startDelayFrames: 1, clock: null, visual: null,
      age: 0, exploded: false,
      look: { x: start[0], y: start[1], z: start[2], rx: 0, ry: 0, rz: 0 },
    }
    resetFlaskSlot(flaskPool.acquire(next), next)
    activeFlasksRef.current = [next]
    effectsRef.current.push(next)
  })

  // 예전 플라스크·튐·웅덩이 컴포넌트들의 프레임 콜백(마운트 순서 그대로). 무기를 놓으면 예전처럼 아무것도 돌지 않는다.
  usePlayingRawFrame((_, delta) => {
    if (!weapons.scienceFlask?.active) return
    const frame = frameRef.current
    const list = effectsRef.current
    let anyDone = false
    // 착탄이 같은 루프 안에서 튐·웅덩이를 덧붙인다 — 이번 프레임에는 아직 돌지 않는다(startDelayFrames).
    for (let i = 0; i < list.length; i += 1) {
      const entry = list[i]
      if (entry.kind === 'flask') {
        if (entry.exploded) { anyDone = true; continue }
        runEntryFixedSteps(entry, frame, delta, (e, fixedDelta) => stepFlask(e, fixedDelta, explode))
        if (entry.exploded) anyDone = true
        else if (entry.visual && isEntryShown(entry, frame)) applyFlaskLook(entry.visual, entry.look)
      } else if (entry.kind === 'zone') {
        if (entry.done) { anyDone = true; continue }
        runEntryFixedSteps(entry, frame, delta, stepZone)
        if (entry.done) {
          anyDone = true
          hideZoneSlot(entry.visual)
          zonePool.release(entry.visual)
        } else if (entry.visual && isEntryShown(entry, frame)) applyZoneLook(entry.visual, entry.look)
      } else {
        if (entry.done) { anyDone = true; continue }
        if (entry.visual?.refs.mesh && isEntryShown(entry, frame)) entry.visual.refs.mesh.visible = true
        runEntryVisualFrame(entry, frame, delta, stepFlaskExplosion)
        if (entry.done) {
          anyDone = true
          hideFlaskExplosionSlot(entry.visual)
          explosionPool.release(entry.visual)
        }
      }
    }
    if (anyDone) effectsRef.current = effectsRef.current.filter((entry) => !entry.exploded && !entry.done)
  })

  if (!weapons.scienceFlask?.active) return null

  return (
    <>
      {flaskPool.slots.map((slot) => <FlaskProjectileSlot key={slot.index} slot={slot} />)}
      {explosionPool.slots.map((slot) => <FlaskExplosionSlot key={slot.index} slot={slot} />)}
      {zonePool.slots.map((slot) => <ChemicalZoneSlot key={slot.index} slot={slot} wallOverlay={wallOverlay} />)}
    </>
  )
}

// 진입 예열(lib/runtimePrewarm.js, 2026-12-20 일반성 규칙): 웅덩이·벽 덧칠·튐(투명 양면)의 슬롯 재질과 유리(투명 툰) 모델 재질.
// 무기 풀(stageRunProfile.weaponIds)에 이 무기가 있는 스테이지면 게임이 쓰는 바로 그 객체를 숨긴 스텁에 붙여 진입 때 컴파일한다
// (공유 재질이라 스텁이 버리지 않는다). 이후 판 도중 재질을 새로 만들지 않는다.
registerPrewarm({
  key: 'weapon-fx:Flask.jsx',
  when: { weapons: ['scienceFlask'] },
  create: () => createMaterialStubs('science-flask-fx', [], {
    shared: [...flaskZoneMaterials.all(), ...flaskExplosionMaterials.all(), getFlaskAssets().glassMat],
  }),
  source: 'components/Weapons/Flask.jsx',
})
