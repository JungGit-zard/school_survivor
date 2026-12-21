import { useRef, useCallback, useMemo, useEffect } from 'react'
import { usePlayingFrame } from '../../lib/usePlayingFrame.js'
import { createEffectSlotPool, createSlotMaterials, runEntryFixedSteps, runEntryVisualFrame, usePlayingRawFrame, useRenderFrameCounter } from '../../lib/effectSlotPool.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import { VFX_BURST, spawnVfxBurst } from '../../lib/vfxBursts.js'
import * as THREE from 'three'
import { createMaterialStubs, registerPrewarm } from '../../lib/runtimePrewarm.js'
import { playerArmActionState, playerPos } from '../../lib/refs.js'
import { startPlayerArmAction } from '../../lib/playerArmAction.js'
import { useGameStore } from '../../store/useGameStore.js'
import { outlineMat, toonMat } from '../../lib/toon.js'
import { getWeaponGeo, lazyWeaponAssets } from '../../lib/weaponModelCache.js'
import { findBestSplashTarget, applyRadialDamage } from '../../lib/weaponTargeting.js'
import { getGuidedMissileControlTime } from '../../lib/guidedMissileRuntime.js'
import StudioTunedGroup, { composeStudioPartScale } from '../StudioTunedGroup.jsx'

// guidedMissile / 초콜릿상자 미사일 (구 보조배터리 미사일) — legacy 2단계(충전 → 비행) 연출 부활본.
// 던지면 0.95s 동안 흔들리며 추진력 축적, 그 뒤 가속 비행해 target 좌표에 폭발.

let _missileId = 0

// Studio 재질 튜닝은 메시 재질을 복제본으로 교체한다. useMemo로 잡은 원본이 아니라
// 지금 메시에 붙은 재질에 투명도를 써야 연기·화염 연출이 튜닝 후에도 살아 있다.
function setLiveOpacity(mesh, opacity) {
  const material = mesh?.material
  if (material) material.opacity = opacity
}

// Terry 2026-11-25: 보조배터리 → 초콜릿상자. 로우폴리 툰 선물상자(초콜릿 몸통 + 빨간 뚜껑 + 금색 리본·나비매듭).
// 그룹 회전(PI/2 X)·스케일·자식 0~3 순서(외곽선, 몸통, 띠→뚜껑, 코→매듭)는 예전 그대로 둬서
// Studio 'weapon-guided-missile' 파트 인덱스가 같은 역할 메시에 붙게 했다. 리본·고리는 4번부터 덧붙인다.
// 로컬 좌표: X = 폭, Y = 진행 방향(앞), -Z = 위(화면 쪽).
// 미사일 슬롯은 무기 장착 때 고정 개수만 마운트된다(아래 풀). 몸통 재질·지오메트리는 모듈 싱글턴으로 모든 슬롯이 공유한다
// (Pencil.jsx getPencilModelAssets와 같은 이유, lib/weaponModelCache.js).
const getMissileBodyAssets = lazyWeaponAssets(() => ({
  bodyMat: toonMat(0x6b3a1e, 0.12),    // 밀크초콜릿 몸통
  lidMat: toonMat(0xe0304e, 0.22),     // 빨간 뚜껑
  knotMat: toonMat(0xffd34d, 0.24),    // 금색 매듭
  ribbonMat: toonMat(0xffc93c, 0.20),  // 금색 리본
  outMat: outlineMat(0.97),
}))

export function MissileBody() {
  const { bodyMat, lidMat, knotMat, ribbonMat, outMat } = getMissileBodyAssets()

  return (
    <group rotation={[Math.PI / 2, 0, 0]} scale={[0.54, 0.54, 0.54]}>
      <mesh renderOrder={1} material={outMat} scale={[1.09, 1.07, 1.16]} geometry={getWeaponGeo('box', 0.44, 0.58, 0.22)} />
      <mesh renderOrder={2} material={bodyMat} position={[0, 0, 0.03]} geometry={getWeaponGeo('box', 0.42, 0.56, 0.16)} />
      <mesh renderOrder={2} material={lidMat} position={[0, 0, -0.075]} geometry={getWeaponGeo('box', 0.44, 0.58, 0.07)} />
      <mesh renderOrder={2} material={knotMat} position={[0, 0, -0.13]} geometry={getWeaponGeo('box', 0.09, 0.09, 0.05)} />
      <mesh renderOrder={2} material={ribbonMat} position={[0, 0, -0.075]} geometry={getWeaponGeo('box', 0.07, 0.586, 0.08)} />
      <mesh renderOrder={2} material={ribbonMat} position={[0, 0, -0.075]} geometry={getWeaponGeo('box', 0.446, 0.07, 0.08)} />
      <mesh renderOrder={2} material={knotMat} position={[-0.085, 0, -0.13]} rotation={[0, 0.35, 0]} scale={[1, 0.8, 1]} geometry={getWeaponGeo('torus', 0.06, 0.022, 4, 8)} />
      <mesh renderOrder={2} material={knotMat} position={[0.085, 0, -0.13]} rotation={[0, -0.35, 0]} scale={[1, 0.8, 1]} geometry={getWeaponGeo('torus', 0.06, 0.022, 4, 8)} />
    </group>
  )
}


function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3)
}

function smoothStep(t) {
  return t * t * (3 - 2 * t)
}

function lerpAngle(a, b, t) {
  let diff = b - a
  while (diff >  Math.PI) diff -= Math.PI * 2
  while (diff < -Math.PI) diff += Math.PI * 2
  return a + diff * t
}

// ── 풀(2026-12-21, graphics-methodology 3.2·3.3·3.8) ───────────────────────────────────────────────
// 예전: 던질 때마다 MissileProjectile(재질 3개 새로 생성 + 프레임 콜백 + StudioTunedGroup 한 번), 폭발마다 MissileExplosion
// (JSX 재질 2개 새로 생성)을 React로 마운트했다. 지금: 무기를 장착할 때 미사일 슬롯·폭발 슬롯을 고정 개수만 마운트해 숨겨 두고,
// 미사일·폭발은 평범한 목록 항목이 슬롯을 빌려 ref로 그린다. 게임 로직(비행·폭발·피해)은 목록에서 예전 콜백 본문 그대로 돈다
// (lib/effectSlotPool.js runEntryFixedSteps: 항목마다 자기 고정 스텝 시계, 발사 다음 렌더 프레임부터 = 예전 마운트 시점).
// 슬롯이 모자라면 가장 오래된 그림을 넘겨받는다 — 미사일 자체(피해)는 목록에 남아 끝까지 날아가 터진다.
// 불꽃·연기·폭발 원·고리 재질은 슬롯마다 하나씩 모듈에서 한 번 만들고(투명도가 미사일마다 따로 움직인다), 예열 스텁이 같은 객체를 쓴다.
export const MISSILE_VISUAL_SLOTS = 4      // 동시에 날 수 있는 미사일 = count ≤ 2 (발사 게이트). 여유 2.
export const MISSILE_EXPLOSION_SLOTS = 4  // 폭발 0.4 s, 쿨다운 ≥ 수 초 — 2개 동시 폭발 + 여유.

const missileFxMaterials = createSlotMaterials(MISSILE_VISUAL_SLOTS, [
  // 첫 프레임 깜빡임 방지: opacity 0으로 초기화(예전 useMemo 재질과 같은 값)
  () => new THREE.MeshBasicMaterial({ color: 0xff6eb8, transparent: true, opacity: 0, depthWrite: false }), // flame
  () => new THREE.MeshBasicMaterial({ color: 0xffd6f0, transparent: true, opacity: 0, depthWrite: false }), // flame core
  () => new THREE.MeshBasicMaterial({ color: 0xdddddd, transparent: true, opacity: 0, depthWrite: false }), // smoke
])
const missileExplosionMaterials = createSlotMaterials(MISSILE_EXPLOSION_SLOTS, [
  () => new THREE.MeshBasicMaterial({ color: 0x4fc3ff, transparent: true, opacity: 0.44, depthWrite: false, side: THREE.DoubleSide }),
  () => new THREE.MeshBasicMaterial({ color: 0xd6f6ff, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }),
])

// 슬롯 하나 = 예전 MissileProjectile의 그림 트리 그대로(같은 Studio 아이템·같은 자식 순서). 무기 장착 때 한 번 마운트된다.
function MissileSlot({ slot }) {
  const [flameMat, flameCoreMat, smokeMat] = missileFxMaterials.get()[slot.index]
  const refs = slot.refs
  return (
    <group ref={(node) => { refs.group = node }} visible={false}>
      <StudioTunedGroup itemId="weapon-guided-missile">
        <MissileBody />
        {/* 발사 직후 연기 구름 — 꼬리 뒤쪽 */}
        <mesh ref={(node) => { refs.smoke = node }} renderOrder={3} material={smokeMat} position={[0, 0, -0.58]} rotation={[Math.PI / 2, 0, 0]} geometry={getWeaponGeo('cylinder', 0.05, 0.09, 0.42, 8)} />
        {/* 배기 화염 */}
        <group ref={(node) => { refs.flame = node }} position={[0, 0, -0.36]}>
          <mesh ref={(node) => { refs.flameOuter = node }} renderOrder={4} material={flameMat} rotation={[Math.PI / 2, 0, 0]} geometry={getWeaponGeo('cone', 0.038, 0.20, 8)} />
          <mesh ref={(node) => { refs.flameCore = node }} renderOrder={5} material={flameCoreMat} rotation={[Math.PI / 2, 0, 0]} scale={[0.52, 0.58, 0.52]} geometry={getWeaponGeo('cone', 0.038, 0.20, 8)} />
        </group>
      </StudioTunedGroup>
    </group>
  )
}

// 폭발 슬롯 = 예전 MissileExplosion의 원·고리(위치는 빌릴 때 쓴다).
function MissileExplosionSlot({ slot }) {
  const [discMat, ringMat] = missileExplosionMaterials.get()[slot.index]
  const refs = slot.refs
  return (
    <>
      <mesh ref={(node) => { refs.disc = node }} visible={false} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4} material={discMat} geometry={getWeaponGeo('circle', 0.5, 48)} />
      <mesh ref={(node) => { refs.ring = node }} visible={false} rotation={[-Math.PI / 2, 0, 0]} renderOrder={5} material={ringMat} geometry={getWeaponGeo('ring', 0.3, 0.55, 48)} />
    </>
  )
}

function setSlotScale3(mesh, x, y, z) {
  mesh.scale.set(
    composeStudioPartScale(mesh, 'x', 1, x),
    composeStudioPartScale(mesh, 'y', 1, y),
    composeStudioPartScale(mesh, 'z', 1, z),
  )
}

function createMissileEntry(spec, bornFrame) {
  return {
    ...spec,
    bornFrame,
    startDelayFrames: 1, // 예전 setMissiles(useState) 커밋 다음 프레임에 마운트됐다
    clock: null,
    visual: null,
    controlTime: getGuidedMissileControlTime(spec.homingStrength ?? 1),
    age: 0,
    speed: 0,
    exploded: false,
    pos: { x: spec.start[0], y: spec.start[1], z: spec.start[2] },
    wobbleSeed: Math.random() * 100,
    throwData: {
      angle: Math.random() * Math.PI * 2,
      yawOffset: (Math.random() - 0.5) * Math.PI * 0.85,
      pitch: (Math.random() - 0.5) * 1.3,
      roll: (Math.random() > 0.5 ? 1 : -1) * (0.9 + Math.random() * 0.8),
      hop: 0.12 + Math.random() * 0.12,
    },
    // 예전 프레임 콜백이 그룹·메시에 바로 쓰던 값. 렌더 프레임마다 슬롯에 옮긴다(마지막 스텝 값 = 예전 화면).
    look: {
      stepped: false,
      gx: spec.start[0], gy: spec.start[1], gz: spec.start[2], rx: 0, ry: 0, rz: 0, scale: 1,
      smokeOpacity: 0, smokeX: 1, smokeY: 1, smokeZ: 1, smokeSet: false,
      flameScale: 1, flameSet: false, flameOuterOpacity: 0, flameCoreOpacity: 0,
    },
  }
}

// 예전 MissileProjectile의 usePlayingFrame 본문(한 고정 스텝). 그룹·메시 쓰기는 entry.look에 담는다.
function stepMissile(entry, delta, onExplode) {
  if (entry.exploded) return
  entry.age += delta
  const { target, start, radius, damage, controlTime } = entry
  const look = entry.look

  if (entry.age > 9.0) {
    entry.exploded = true
    onExplode(entry, { x: entry.pos.x, z: entry.pos.z, radius, damage })
    return
  }

  const p = entry.pos
  const dx = target.x - p.x
  const dz = target.z - p.z
  look.stepped = true

  // ── 충전 단계: 던져진 뒤 흔들리며 추진력 축적 ────────────────────────
  if (entry.age < controlTime) {
    const chargeT = entry.age / controlTime
    const settleT = smoothStep(chargeT)

    // 스폰 팝인: 처음 0.12초 동안 0→1 스케일
    look.scale = easeOutCubic(Math.min(1, entry.age / 0.12))

    // 목표 방향으로 미리 회전
    const dist0 = Math.hypot(dx, dz)
    const baseYaw = dist0 > 0.001 ? Math.atan2(dx / dist0, dz / dist0) : 0

    // 랜덤 흔들림 — 차징 끝으로 갈수록 수렴해서 안정됨
    const seed = entry.wobbleSeed
    const throwData = entry.throwData
    const decay = 1 - chargeT * chargeT          // 1 → 0
    const freq  = 10 + Math.sin(seed) * 3
    const randomYaw = throwData.angle + throwData.yawOffset * decay + Math.sin(entry.age * freq + seed) * 0.32 * decay
    const controlYaw = lerpAngle(randomYaw, baseYaw, settleT)

    const hopY = Math.sin(chargeT * Math.PI) * throwData.hop
    const drift = 0.045 * (1 - settleT)
    const wobbleX = Math.sin(throwData.angle) * drift + Math.sin(entry.age * freq + seed) * 0.018 * decay
    const wobbleZ = Math.cos(throwData.angle) * drift + Math.cos(entry.age * freq * 0.7 + seed * 1.4) * 0.018 * decay
    const tiltX = throwData.pitch * decay + Math.sin(entry.age * freq * 0.9 + seed * 2.1) * 0.25 * decay
    const tiltZ = throwData.roll * decay + Math.cos(entry.age * freq * 1.1 + seed * 0.8) * 0.22 * decay

    look.gx = p.x + wobbleX; look.gy = start[1] + hopY; look.gz = p.z + wobbleZ
    look.rx = tiltX; look.ry = controlYaw; look.rz = tiltZ

    // 연기: 충전 초반엔 얇게, 끝으로 갈수록 뭉게뭉게
    look.smokeOpacity = chargeT * (0.58 + Math.sin(entry.age * 12) * 0.10)
    look.smokeX = 0.38 + chargeT * 1.4
    look.smokeY = 1.0 + chargeT * 3.0
    look.smokeZ = 0.38 + chargeT * 1.4
    look.smokeSet = true
    // 화염: 충전이 쌓일수록 점점 밝아짐
    look.flameScale = 0.06 + chargeT * 0.20
    look.flameSet = true
    look.flameOuterOpacity = 0.06 + chargeT * 0.22
    look.flameCoreOpacity = 0.08 + chargeT * 0.25
    entry.speed = 0
    return
  }

  // ── 비행 단계: 충전 완료 후 가속 ──────────────────────────────────
  entry.speed = Math.min(7.5, entry.speed + 4.75 * delta)

  const dist = Math.hypot(dx, dz)
  if (dist < 0.28) {
    entry.exploded = true
    onExplode(entry, { x: target.x, z: target.z, radius, damage })
    return
  }

  const nx = dx / dist
  const nz = dz / dist
  p.x += nx * entry.speed * delta
  p.z += nz * entry.speed * delta

  look.gx = p.x; look.gy = start[1]; look.gz = p.z
  look.rx = 0; look.ry = Math.atan2(nx, nz); look.rz = 0

  const t = entry.speed / 7.5
  const pulse = 0.82 + Math.sin(entry.age * 28) * 0.18

  look.flameScale = pulse * (0.18 + t * 0.60)
  look.flameSet = true
  look.flameOuterOpacity = 0.18 + t * 0.37
  look.flameCoreOpacity = 0.22 + t * 0.43

  const smokeT = 1 - t
  look.smokeOpacity = smokeT * (0.50 + Math.sin(entry.age * 9) * 0.08)
  look.smokeX = pulse * (0.55 + smokeT * 0.9)
  look.smokeY = 1 + smokeT * 2.2
  look.smokeZ = pulse * (0.55 + smokeT * 0.9)
  look.smokeSet = true
}

// 슬롯 초기 상태 = 예전 새 마운트(그룹 위치 start, 스케일 1, 회전 0, 화염 그룹 스케일 1, 재질 투명도 0).
function resetMissileSlot(slot, entry) {
  const { group, smoke, flame, flameOuter, flameCore } = slot.refs
  if (group) {
    group.position.set(entry.start[0], entry.start[1], entry.start[2])
    group.rotation.set(0, 0, 0)
    group.scale.setScalar(1)
  }
  if (flame) setSlotScale3(flame, 1, 1, 1)
  if (smoke) { setSlotScale3(smoke, 1, 1, 1); setLiveOpacity(smoke, 0) }
  setLiveOpacity(flameOuter, 0)
  setLiveOpacity(flameCore, 0)
}

function applyMissileLook(slot, look) {
  const { group, smoke, flame, flameOuter, flameCore } = slot.refs
  if (!group) return
  group.visible = true
  group.position.set(look.gx, look.gy, look.gz)
  group.rotation.set(look.rx, look.ry, look.rz)
  // 충전 단계만 스케일을 쓰고 비행 중에는 마지막 값이 남는다(예전 그대로) — look.scale이 그 마지막 값이다.
  group.scale.setScalar(look.scale)
  if (smoke && look.smokeSet) {
    setLiveOpacity(smoke, look.smokeOpacity)
    setSlotScale3(smoke, look.smokeX, look.smokeY, look.smokeZ)
  }
  if (flame && look.flameSet) {
    setSlotScale3(flame, look.flameScale, look.flameScale, look.flameScale)
    setLiveOpacity(flameOuter, look.flameOuterOpacity)
    setLiveOpacity(flameCore, look.flameCoreOpacity)
  }
}

function hideMissileSlot(slot) {
  if (slot?.refs.group) slot.refs.group.visible = false
}

function hideExplosionSlot(slot) {
  if (!slot) return
  if (slot.refs.disc) slot.refs.disc.visible = false
  if (slot.refs.ring) slot.refs.ring.visible = false
}

// 예전 MissileExplosion의 usePlayingVisualFrame 본문.
function stepExplosion(entry, delta) {
  entry.age += delta
  const t = Math.min(1, entry.age / 0.40)
  const slot = entry.visual
  if (slot) {
    const { disc, ring } = slot.refs
    if (disc) {
      disc.visible = true
      disc.scale.setScalar(0.15 + entry.radius * 2.2 * t)
      disc.material.opacity = 0.44 * (1 - t)
    }
    if (ring) {
      ring.visible = true
      ring.scale.setScalar(0.1 + entry.radius * 2.8 * t)
      ring.material.opacity = 0.28 * (1 - t)
    }
  }
  if (t >= 1) entry.done = true
}

export function GuidedMissile() {
  const frameRef                    = useRenderFrameCounter()
  const missilePool                 = useMemo(() => createEffectSlotPool(MISSILE_VISUAL_SLOTS, 'missile'), [])
  const explosionPool               = useMemo(() => createEffectSlotPool(MISSILE_EXPLOSION_SLOTS, 'missile-explosion'), [])
  const activeMissilesRef           = useRef([])
  const explosionsRef               = useRef([])
  const lastFireRef                 = useRef(0)
  const phase   = useGameStore((s) => s.phase)
  const weapons = useGameStore((s) => s.weapons)

  // A replacement card can drop the weapon while a missile is in the air. The old per-missile components unmounted
  // without onExplode, so the list is cleared here (same bug class as balanceqa F1 for onigiri/miniRosari).
  const active = !!weapons.guidedMissile?.active
  useEffect(() => {
    if (active) return
    activeMissilesRef.current = []
    explosionsRef.current = []
    missilePool.releaseAll()
    explosionPool.releaseAll()
  }, [active, missilePool, explosionPool])

  const onExplode = useCallback((entry, blast) => {
    activeMissilesRef.current = activeMissilesRef.current.filter((m) => m !== entry)
    hideMissileSlot(entry.visual)
    missilePool.release(entry.visual)

    emitSfx({ id: 'missileHit', volume: 0.70 })
    applyRadialDamage({
      x: blast.x, z: blast.z, radius: blast.radius, damage: blast.damage,
      knockback: 3.2, knockbackMs: 120, deathStyleOverride: 'shatter5',
      canCrit: false, damageType: 'explosive', attackTags: ['radial', 'explosive', 'missile'],
    })

    const explosion = { id: entry.id, x: blast.x, z: blast.z, radius: blast.radius, age: 0, done: false, bornFrame: frameRef.current, startDelayFrames: 1, clock: null, visual: null }
    const slot = explosionPool.acquire(explosion)
    slot.refs.disc?.position.set(blast.x, 0.07, blast.z)
    slot.refs.ring?.position.set(blast.x, 0.09, blast.z)
    explosionsRef.current.push(explosion)
    // Terry 2026-11-15 pick: AD_FX hand-drawn hearts burst out on top of the existing explosion.
    spawnVfxBurst(VFX_BURST.HEART_BURST, blast.x, 0, blast.z, blast.radius)
  }, [missilePool, explosionPool, frameRef])

  usePlayingFrame(({ clock }) => {
    const w = weapons.guidedMissile
    if (phase !== 'playing' || !w?.active) return

    const now = clock.elapsedTime * 1000
    if (now - lastFireRef.current < w.cooldown) return

    const count = Math.max(1, Math.min(2, w.count ?? 1))
    if (activeMissilesRef.current.length >= count) return

    // 발사 시점의 좀비 밀도 최고 지점 탐색
    const target = findBestSplashTarget(w.range ?? 7.34, w.radius ?? 1.6)
    if (!target) return
    lastFireRef.current = now
    emitSfx({ id: 'missileFire' })
    startPlayerArmAction(playerArmActionState, 'guidedMissileThrow', now)

    // 목표 방향 기준 수직으로 옆에 던지듯 스폰
    const facingAngle = Math.atan2(target.x - playerPos.x, target.z - playerPos.z)
    const newBatch = Array.from({ length: count }, (_, i) => {
      const side = count > 1 ? (i === 0 ? 1 : -1) : (Math.random() > 0.5 ? 1 : -1)
      const perpAngle = facingAngle + Math.PI / 2
      const throwDist = 0.45 + Math.random() * 0.15
      const entry = createMissileEntry({
        id: ++_missileId,
        start: [
          playerPos.x + Math.sin(perpAngle) * side * throwDist,
          playerPos.y + 0.36,
          playerPos.z + Math.cos(perpAngle) * side * throwDist,
        ],
        target: { x: target.x, z: target.z },
        damage: w.damage,
        radius: w.radius ?? 1.6,
        homingStrength: w.homingStrength ?? 1,
      }, frameRef.current)
      const slot = missilePool.acquire(entry)
      resetMissileSlot(slot, entry)
      return entry
    })
    activeMissilesRef.current = [...activeMissilesRef.current, ...newBatch]
  })

  // 예전 미사일·폭발 컴포넌트들의 프레임 콜백(같은 순서: 미사일 → 폭발, 각자 목록 순서).
  usePlayingRawFrame((_, delta) => {
    const frame = frameRef.current
    const missiles = activeMissilesRef.current
    for (let i = 0; i < missiles.length; i += 1) {
      const entry = missiles[i]
      if (entry.exploded) continue
      runEntryFixedSteps(entry, frame, delta, (e, fixedDelta) => stepMissile(e, fixedDelta, onExplode))
      // 고정 스텝이 돈 프레임의 마지막 값을 화면에 쓴다(예전 콜백이 스텝마다 쓰던 것의 마지막 값).
      if (!entry.exploded && entry.visual && entry.look.stepped) applyMissileLook(entry.visual, entry.look)
    }
    const explosions = explosionsRef.current
    let anyDone = false
    for (let i = 0; i < explosions.length; i += 1) {
      const entry = explosions[i]
      runEntryVisualFrame(entry, frame, delta, stepExplosion)
      if (entry.done) {
        anyDone = true
        hideExplosionSlot(entry.visual)
        explosionPool.release(entry.visual)
      }
    }
    if (anyDone) explosionsRef.current = explosions.filter((e) => !e.done)
  })

  if (!weapons.guidedMissile?.active) return null

  return (
    <>
      {missilePool.slots.map((slot) => <MissileSlot key={slot.index} slot={slot} />)}
      {explosionPool.slots.map((slot) => <MissileExplosionSlot key={slot.index} slot={slot} />)}
    </>
  )
}

// 진입 예열(lib/runtimePrewarm.js, 2026-12-20 일반성 규칙): 미사일 불꽃·연기(투명 앞면)와 폭발 원·고리(투명 양면)의 슬롯 재질.
// 무기 풀(stageRunProfile.weaponIds)에 이 무기가 있는 스테이지면 게임이 쓰는 바로 그 슬롯 재질을 숨긴 스텁에 붙여 진입 때 컴파일한다
// (공유 재질이라 스텁이 버리지 않는다). 이후 판 도중 재질을 새로 만들지 않는다.
registerPrewarm({
  key: 'weapon-fx:Missile.jsx',
  when: { weapons: ['guidedMissile'] },
  create: () => createMaterialStubs('missile-fx', [], { shared: [...missileFxMaterials.all(), ...missileExplosionMaterials.all()] }),
  source: 'components/Weapons/Missile.jsx',
})
