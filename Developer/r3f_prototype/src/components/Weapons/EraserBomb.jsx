import { useRef, useCallback, useEffect, useMemo } from 'react'
import { usePlayingFrame } from '../../lib/usePlayingFrame.js'
import { createEffectSlotPool, createSlotMaterials, runEntryFixedSteps, runEntryVisualFrame, usePlayingRawFrame, useRenderFrameCounter } from '../../lib/effectSlotPool.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import { VFX_BURST, spawnVfxBurst } from '../../lib/vfxBursts.js'
import * as THREE from 'three'
import { createMaterialStubs, registerPrewarm } from '../../lib/runtimePrewarm.js'
import { enemyPool, playerPos } from '../../lib/refs.js'
import { useGameStore } from '../../store/useGameStore.js'
import { outlineMat, toonMat, inflateScale } from '../../lib/toon.js'
import { getWeaponGeo, lazyWeaponAssets } from '../../lib/weaponModelCache.js'
import { createWeaponTargetScratch, findBestSplashTarget, scanRadiusEnemiesInto } from '../../lib/weaponTargeting.js'
import { applyEraserBombImpact } from '../../lib/eraserBombImpact.js'
import { scaleEffectVisual } from '../../lib/effectVisualScale.js'
import StudioTunedGroup from '../StudioTunedGroup.jsx'

// eraserBomb / 지우개 폭탄
// 역할: 원거리 투척 폭탄. range:12, cooldown:6000ms — 느리지만 안전 거리에서 강한 한 방.
// 하얀 지우개가 높은 포물선을 그리며 날아가 먼지 폭발 (쓰리미니 설계 2026-06-14).

let _eraserId = 0
const FLIGHT_DURATION = 2.0  // 1.2→2.0: 사거리 2배에 맞춰 비행 시간 연장
const ERASER_APEX_T = 2 / 3  // 상승:하강 시간 2:1 = 상승 속도가 하강 속도의 절반
export const ERASER_MODEL_VISUAL_SCALE = scaleEffectVisual(1.2)

export function getEraserExplosionVisualScale(radius, progress) {
  return scaleEffectVisual(0.3 + radius * 2 * progress)
}

// 지우개 슬롯은 무기를 집을 때 고정 개수만 마운트된다(아래 풀). 재질·지오메트리는 모듈 싱글턴으로 모든 슬롯이 공유한다
// (Pencil.jsx getPencilModelAssets와 같은 이유, lib/weaponModelCache.js).
// 하얀 지우개: 따뜻한 오프화이트 본체 + 파란 브랜드 띠 + 닳은 끝부분 디테일
const getEraserAssets = lazyWeaponAssets(() => ({
  bodyMat: toonMat(0xf5f0e8, 0.08),    // 오프화이트 (지우개 본체)
  stripeMat: toonMat(0x1a3a7a, 0.10),  // 파란 브랜드 띠
  wornMat: toonMat(0xe8e0d0, 0.06),    // 살짝 어두운 오프화이트 (닳은 끝)
  // 흰 오브젝트는 기본 검은 outline이 흐려지므로 opacity를 높이고 약간 짙은 회색 사용
  outMat: outlineMat(0.98, 0x1a1a1a),
}))

export function EraserModel() {
  const { bodyMat, stripeMat, wornMat, outMat } = getEraserAssets()

  return (
    <StudioTunedGroup itemId="weapon-eraser">
      <group scale={[
        ERASER_MODEL_VISUAL_SCALE,
        ERASER_MODEL_VISUAL_SCALE,
        ERASER_MODEL_VISUAL_SCALE,
      ]}>
      {/* 외곽선 hull */}
      <mesh material={outMat} scale={inflateScale([1.08, 1.16, 1.16])} geometry={getWeaponGeo('box', 0.5, 0.22, 0.22)} />
      {/* 지우개 본체 */}
      <mesh material={bodyMat} geometry={getWeaponGeo('box', 0.5, 0.22, 0.22)} />
      {/* 파란 브랜드 띠 — 본체 중앙 */}
      <mesh material={stripeMat} position={[0, 0, 0]} geometry={getWeaponGeo('box', 0.52, 0.065, 0.225)} />
      {/* 닳은 끝부분 디테일 — 한쪽 끝 약간 좁은 블록으로 표현 */}
      <mesh material={wornMat} position={[0.22, 0, 0]} geometry={getWeaponGeo('box', 0.06, 0.20, 0.21)} />
      </group>
    </StudioTunedGroup>
  )
}

// ── 풀(2026-12-21, graphics-methodology 3.2·3.3·3.8) ───────────────────────────────────────────────
// 예전: 던질 때마다 EraserProjectile, 터질 때마다 DustExplosion(JSX 재질 1개)을 React로 마운트했다. 지금: 무기를 집을 때
// 지우개·먼지 슬롯을 고정 개수만 마운트해 숨겨 두고, 사건은 평범한 목록 항목이 슬롯을 빌려 ref로 그린다.
// 비행·착탄 피해는 목록에서 예전 콜백 본문 그대로 돈다(항목마다 자기 고정 스텝 시계, 발사 다음 렌더 프레임부터 = 예전 마운트 시점).
export const ERASER_PROJECTILE_SLOTS = 2  // 공중의 지우개는 늘 1개(발사 게이트: activeErasers가 비어야 던진다). 여유 1.
export const ERASER_EXPLOSION_SLOTS = 2   // 먼지 0.5 s, 착탄은 비행 2.0 s 간격 이상 — 동시 1개. 여유 1.

// 슬롯마다 재질 하나(투명도가 폭발마다 따로 움직인다). 예전 JSX 재질과 같은 값.
const eraserDustMaterials = createSlotMaterials(ERASER_EXPLOSION_SLOTS, [
  () => new THREE.MeshBasicMaterial({ color: 0xc9cb9f, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }),
])

// 슬롯 = 예전 EraserProjectile의 그림 트리 그대로(같은 Studio 아이템·같은 파츠 순서). 무기를 집을 때 한 번 마운트된다.
function EraserProjectileSlot({ slot }) {
  const refs = slot.refs
  return (
    <group ref={(node) => { refs.group = node }} visible={false}>
      <EraserModel />
    </group>
  )
}

// 슬롯 = 예전 DustExplosion의 원판(위치는 빌릴 때 쓴다).
function DustExplosionSlot({ slot }) {
  const [dustMat] = eraserDustMaterials.get()[slot.index]
  const refs = slot.refs
  return (
    <mesh ref={(node) => { refs.mesh = node }} visible={false} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4} material={dustMat} geometry={getWeaponGeo('circle', 0.5, 48)} />
  )
}

// 예전 EraserProjectile의 usePlayingFrame 본문(한 고정 스텝). 그룹 쓰기는 entry.look에 담는다.
function stepEraser(entry, delta, onExplode) {
  if (entry.exploded) return
  entry.age += delta
  const { start, target, damage, radius } = entry
  const look = entry.look
  const t = Math.min(1, entry.age / FLIGHT_DURATION)

  const x = THREE.MathUtils.lerp(start[0], target.x, t)
  const z = THREE.MathUtils.lerp(start[2], target.z, t)
  // 수직 솟구침: 시작 높이→지면 선형 + 높은 포물선 (7유닛 정점).
  // 상승 속도 = 하강 속도의 절반 (기획 정본): 정점을 t=2/3에 둬 상승 2/3·하강 1/3로 시간 배분.
  const arcPhase = t < ERASER_APEX_T
    ? (t / ERASER_APEX_T) * 0.5
    : 0.5 + ((t - ERASER_APEX_T) / (1 - ERASER_APEX_T)) * 0.5
  const y = THREE.MathUtils.lerp(start[1], 0, t) + Math.sin(arcPhase * Math.PI) * 7.0
  look.x = x; look.y = y; look.z = z
  look.rx += delta * 3.2
  look.rz -= delta * 4.0

  if (t >= 1) {
    entry.exploded = true
    onExplode(entry, { x: target.x, z: target.z, damage, radius, slowField: entry.slowField })
  }
}

// 영구 강화 Lv10 「짧은 둔화 장판」: 터진 뒤 같은 원판이 실제 폭발 반경으로 바닥에 깔려 SLOW_FIELD_SECS 동안 밟은 풀 좀비를 늦춘다.
const SLOW_FIELD_SECS = 2
const SLOW_FIELD_HOLD_MS = 250 // 장판을 벗어나면 이만큼 뒤 풀린다. 렌더 프레임마다 다시 채워 프레임 수와 무관하다.
const _slowScratch = createWeaponTargetScratch()
function stepSlowField(entry) {
  const t = (entry.age - 0.5) / SLOW_FIELD_SECS
  const mesh = entry.visual?.refs.mesh
  if (mesh) {
    mesh.position.y = 0.03
    mesh.scale.setScalar(entry.radius * 2)
    mesh.material.opacity = 0.3 * Math.min(1, (1 - t) * 4)
  }
  const count = scanRadiusEnemiesInto(_slowScratch, entry.x, entry.z, entry.radius)
  for (let i = 0; i < count; i += 1) {
    if (!_slowScratch.special[i]) enemyPool.slowTimer[_slowScratch.indices[i]] = SLOW_FIELD_HOLD_MS
  }
  if (t >= 1) entry.done = true
}

// 예전 DustExplosion의 usePlayingVisualFrame 본문(화면 연출만).
function stepDust(entry, delta) {
  entry.age += delta
  if (entry.slowField && entry.age >= 0.5) { stepSlowField(entry); return }
  const t = Math.min(1, entry.age / 0.5)
  const mesh = entry.visual?.refs.mesh
  if (mesh) {
    mesh.scale.setScalar(getEraserExplosionVisualScale(entry.radius, t))
    mesh.material.opacity = 0.5 * (1 - t)
  }
  if (t >= 1 && !entry.slowField) entry.done = true
}

// 슬롯 초기 상태 = 예전 새 마운트(그룹 위치 start, 회전 0).
function resetEraserSlot(slot, entry) {
  const group = slot.refs.group
  if (!group) return
  group.visible = false
  group.position.set(entry.start[0], entry.start[1], entry.start[2])
  group.rotation.set(0, 0, 0)
}

function applyEraserLook(slot, look) {
  const group = slot.refs.group
  if (!group) return
  group.visible = true
  group.position.set(look.x, look.y, look.z)
  group.rotation.x = look.rx
  group.rotation.z = look.rz
}

// 예전 컴포넌트는 마운트된 프레임(발사 다음 렌더 프레임)부터 그려졌다 — 그 프레임에 고정 스텝이 0번이면(120Hz) 새 마운트 모습 그대로.
// 슬롯도 그 프레임부터 보이고, 아직 안 돈 항목은 빌릴 때 맞춘 새 마운트 모습을 보인다.
function isEntryShown(entry, frame) {
  return frame - entry.bornFrame >= entry.startDelayFrames
}

function hideEraserSlot(slot) {
  if (slot?.refs.group) slot.refs.group.visible = false
}

function resetDustSlot(slot, entry) {
  const mesh = slot.refs.mesh
  if (!mesh) return
  mesh.visible = false
  mesh.position.set(entry.x, 0.08, entry.z)
  mesh.scale.setScalar(1)
  mesh.material.opacity = 0.5
}

function hideDustSlot(slot) {
  if (slot?.refs.mesh) slot.refs.mesh.visible = false
}

export function EraserBombWeapon() {
  const frameRef = useRenderFrameCounter()
  const eraserPool = useMemo(() => createEffectSlotPool(ERASER_PROJECTILE_SLOTS, 'eraser'), [])
  const dustPool = useMemo(() => createEffectSlotPool(ERASER_EXPLOSION_SLOTS, 'eraser-explosion'), [])
  const activeErasersRef = useRef([])
  const explosionsRef = useRef([])
  const lastFireRef = useRef(0)
  const phase = useGameStore((s) => s.phase)
  const weapons = useGameStore((s) => s.weapons)

  // A replacement card can drop the weapon while a shot is in the air. The old per-shot components unmounted
  // without their onExplode/onExpire, so the lists are cleared here (same bug class as balanceqa F1 for
  // onigiri/miniRosari).
  const active = !!weapons.eraserBomb?.active
  useEffect(() => {
    if (active) return
    activeErasersRef.current = []
    explosionsRef.current = []
    eraserPool.releaseAll()
    dustPool.releaseAll()
  }, [active, eraserPool, dustPool])

  const explode = useCallback((entry, blast) => {
    activeErasersRef.current = activeErasersRef.current.filter((item) => item !== entry)
    hideEraserSlot(entry.visual)
    eraserPool.release(entry.visual)

    emitSfx({ id: 'eraserHit', volume: 0.66 })
    applyEraserBombImpact({ x: blast.x, z: blast.z, radius: blast.radius, damage: blast.damage })

    // 예전 setExplosions(useState) 커밋 다음 프레임에 마운트됐다 → startDelayFrames 1.
    const explosion = { id: entry.id, x: blast.x, z: blast.z, radius: blast.radius, slowField: blast.slowField, age: 0, done: false, bornFrame: frameRef.current, startDelayFrames: 1, clock: null, visual: null }
    resetDustSlot(dustPool.acquire(explosion), explosion)
    explosionsRef.current.push(explosion)
    // Terry 2026-11-15 pick: AD_FX hand-drawn hearts burst out on top of the existing dust explosion.
    spawnVfxBurst(VFX_BURST.HEART_BURST, blast.x, 0, blast.z, blast.radius)
  }, [eraserPool, dustPool, frameRef])

  usePlayingFrame(({ clock }) => {
    const w = weapons.eraserBomb
    if (phase !== 'playing' || !w?.active) return
    const now = clock.elapsedTime * 1000
    if (now - lastFireRef.current < w.cooldown) return
    if (activeErasersRef.current.length > 0) return

    const raw = findBestSplashTarget(w.range ?? 12, w.radius ?? 1.35)
    if (!raw) return   // 범위 내 적 없으면 쿨다운 소비 없이 스킵

    // 착지점: 클러스터 방향으로 최대 3유닛 이내 (수직 솟구침 스타일)
    const LAND_RADIUS = 3.0
    const dx = (raw?.x ?? playerPos.x) - playerPos.x
    const dz = (raw?.z ?? playerPos.z) - playerPos.z
    const d = Math.hypot(dx, dz) || 1
    const scale = Math.min(d, LAND_RADIUS) / d
    const landTarget = { x: playerPos.x + dx * scale, z: playerPos.z + dz * scale }

    lastFireRef.current = now
    emitSfx({ id: 'eraserFire' })
    const start = [playerPos.x, playerPos.y + 0.36, playerPos.z]
    const next = {
      id: ++_eraserId,
      start,
      target: landTarget,
      damage: w.damage,
      radius: w.radius ?? 1.35,
      slowField: w.permanentSlowDust === true,
      // 예전 setErasers(useState) 커밋 다음 프레임에 마운트됐다.
      bornFrame: frameRef.current, startDelayFrames: 1, clock: null, visual: null,
      age: 0, exploded: false,
      look: { x: start[0], y: start[1], z: start[2], rx: 0, rz: 0 },
    }
    resetEraserSlot(eraserPool.acquire(next), next)
    activeErasersRef.current = [next]
  })

  // 예전 지우개·먼지 컴포넌트들의 프레임 콜백(같은 순서: 지우개 → 먼지). 무기를 놓으면 예전처럼 아무것도 돌지 않는다.
  usePlayingRawFrame((_, delta) => {
    if (!weapons.eraserBomb?.active) return
    const frame = frameRef.current
    const erasers = activeErasersRef.current
    for (let i = 0; i < erasers.length; i += 1) {
      const entry = erasers[i]
      if (entry.exploded) continue
      runEntryFixedSteps(entry, frame, delta, (e, fixedDelta) => stepEraser(e, fixedDelta, explode))
      if (!entry.exploded && entry.visual && isEntryShown(entry, frame)) applyEraserLook(entry.visual, entry.look)
    }
    const explosions = explosionsRef.current
    let anyDone = false
    for (let i = 0; i < explosions.length; i += 1) {
      const entry = explosions[i]
      if (entry.visual?.refs.mesh && isEntryShown(entry, frame)) entry.visual.refs.mesh.visible = true
      runEntryVisualFrame(entry, frame, delta, stepDust)
      if (entry.done) {
        anyDone = true
        hideDustSlot(entry.visual)
        dustPool.release(entry.visual)
      }
    }
    if (anyDone) explosionsRef.current = explosions.filter((e) => !e.done)
  })

  if (!weapons.eraserBomb?.active) return null

  return (
    <>
      {eraserPool.slots.map((slot) => <EraserProjectileSlot key={slot.index} slot={slot} />)}
      {dustPool.slots.map((slot) => <DustExplosionSlot key={slot.index} slot={slot} />)}
    </>
  )
}

// 진입 예열(lib/runtimePrewarm.js, 2026-12-20 일반성 규칙): 지우개 먼지 원판(투명 양면)의 슬롯 재질.
// 무기 풀(stageRunProfile.weaponIds)에 이 무기가 있는 스테이지면 게임이 쓰는 바로 그 객체를 숨긴 스텁에 붙여 진입 때 컴파일한다
// (공유 재질이라 스텁이 버리지 않는다). 이후 판 도중 재질을 새로 만들지 않는다.
registerPrewarm({
  key: 'weapon-fx:EraserBomb.jsx',
  when: { weapons: ['eraserBomb'] },
  create: () => createMaterialStubs('eraser-bomb-fx', [], { shared: eraserDustMaterials.all() }),
  source: 'components/Weapons/EraserBomb.jsx',
})
