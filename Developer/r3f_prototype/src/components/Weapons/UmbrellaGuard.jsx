import { useRef, useMemo, useCallback, useEffect } from 'react'
import { usePlayingFrame } from '../../lib/usePlayingFrame.js'
import { createEffectSlotPool, createSlotMaterials, runEntryFixedSteps, runEntryVisualFrame, usePlayingRawFrame, useRenderFrameCounter } from '../../lib/effectSlotPool.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { createMaterialStubs, registerPrewarm } from '../../lib/runtimePrewarm.js'
import { playerPos } from '../../lib/refs.js'
import { useGameStore } from '../../store/useGameStore.js'
import { applyRadialDamage } from '../../lib/weaponTargeting.js'
import { outlineMat, toonMat, inflateScale } from '../../lib/toon.js'
import { getWeaponGeo, lazyWeaponAssets } from '../../lib/weaponModelCache.js'
import StudioTunedGroup, { composeStudioPartPosition, composeStudioPartRotation, composeStudioPartScale } from '../StudioTunedGroup.jsx'

const OPEN_DURATION_MS = 420
const DEFAULT_SPIN_DURATION_MS = 1200
// 카탈로그 umbrellaGuard.base.knockback이 정본. 여기 값은 그 스탯이 없을 때만 쓰는 방어값이다.
const DEFAULT_KNOCKBACK = 3.0
const EXPLOSION_DURATION_MS = 420
const UMBRELLA_COLORS = {
  violet: 0x9c4fe8,
  lilac: 0xd58cff,
  rosyPink: 0xff6dc7,
  petalWhite: 0xffefff,
  deepMagenta: 0xc623a8,
  blueDrop: 0x4cd7ff,
  cottonCandyPink: 0xff8fc4,
  babyBlue: 0x86c8ff,
  lime: 0x78ff62,
  vanillaWhite: 0xffe4a8,
}

let _umbrellaId = 0

// 우산 슬롯은 무기를 집을 때 고정 개수만 마운트된다(아래 풀). 재질·지오메트리는
// 모듈 싱글턴으로 공유한다(Pencil.jsx getPencilModelAssets와 같은 이유, lib/weaponModelCache.js).
// 패널 재질은 예전처럼 패널마다 따로 둔다(파츠 구성 유지).
const UMBRELLA_PANEL_COUNT = 8
const UMBRELLA_PANEL_ARC = (Math.PI * 2) / UMBRELLA_PANEL_COUNT
// 우산은 로자리 머리 위에 펼쳐져 얼굴을 가렸다. 천은 1/3만 칠해 비치게 하고, 테두리와 살만 또렷하게 남긴다(2026-12-25).
// 천이 비치면 뒤집힌 외곽선 껍데기가 검은 원으로 보이므로, 그 자리(같은 파츠 순서)를 테두리·살 한 덩이가 대신한다.
const UMBRELLA_CANOPY_OPACITY = 1 / 3
function canopyMat(color, emissive) {
  const material = toonMat(color, emissive)
  material.transparent = true
  material.opacity = UMBRELLA_CANOPY_OPACITY
  material.depthWrite = false
  material.stencilWrite = false
  return material
}
function createFrameGeometry() {
  const rim = new THREE.TorusGeometry(0.782, 0.03, 6, 48).rotateX(Math.PI / 2)
  const ribs = Array.from({ length: UMBRELLA_PANEL_COUNT / 2 }, (_, index) => new THREE.TorusGeometry(0.782, 0.018, 5, 24, Math.PI).rotateY(index * UMBRELLA_PANEL_ARC))
  return mergeGeometries([rim, ...ribs])
}
const getUmbrellaAssets = lazyWeaponAssets(() => ({
  panelMats: [
    canopyMat(UMBRELLA_COLORS.rosyPink, 0.16),
    canopyMat(UMBRELLA_COLORS.lilac, 0.14),
    canopyMat(UMBRELLA_COLORS.violet, 0.16),
    canopyMat(UMBRELLA_COLORS.rosyPink, 0.16),
    canopyMat(UMBRELLA_COLORS.lilac, 0.14),
    canopyMat(UMBRELLA_COLORS.violet, 0.16),
    canopyMat(UMBRELLA_COLORS.rosyPink, 0.16),
    canopyMat(UMBRELLA_COLORS.lilac, 0.14),
  ],
  shaftMat: toonMat(0xc8d0d0, 0.08),
  gripMat: toonMat(UMBRELLA_COLORS.deepMagenta, 0.20),
  blossomMat: toonMat(UMBRELLA_COLORS.petalWhite, 0.08),
  dropMat: toonMat(UMBRELLA_COLORS.blueDrop, 0.18),
  outMat: outlineMat(0.94),
  frameGeo: createFrameGeometry(),
  panelGeos: Array.from({ length: UMBRELLA_PANEL_COUNT }, (_, index) => (
    getWeaponGeo('sphere', 0.782, 8, 5, index * UMBRELLA_PANEL_ARC, UMBRELLA_PANEL_ARC + 0.018, 0, Math.PI / 2)
  )),
  shaftGeo: getWeaponGeo('cylinder', 0.035, 0.035, 0.86, 8),
  gripGeo: getWeaponGeo('torus', 0.12, 0.028, 8, 16, Math.PI * 1.25),
  blossomGeo: getWeaponGeo('sphere', 1, 8, 4),
  dropGeo: getWeaponGeo('sphere', 1, 10, 5),
}))

// 펼침·회전에 따라 바뀌는 값(예전 UmbrellaModel JSX 그대로). 모델 JSX와 슬롯이 같은 식을 쓴다.
const UMBRELLA_BLOSSOM_INDICES = [1, 3, 5]
const UMBRELLA_DROP_INDICES = [0, 2, 4, 6]
export function getUmbrellaPose(openProgress, spin = 0) {
  const open = 0.18 + openProgress * 0.82
  const canopyScale = [1.08 * open, 0.34 + openProgress * 0.06, 1.08 * open]
  const panelArc = UMBRELLA_PANEL_ARC
  const surfaceAt = (radial, lift) => 0.245 + canopyScale[1] * Math.sqrt(Math.max(0, 0.782 ** 2 - (radial / (1.08 * open)) ** 2)) + lift
  return {
    rotation: [0.12, spin, -0.08],
    canopyScale,
    blossoms: UMBRELLA_BLOSSOM_INDICES.map((index) => {
      const angle = index * panelArc + panelArc * 0.48
      const radial = 0.48 * open
      return { angle, position: [Math.sin(angle) * radial, surfaceAt(radial, 0.01), Math.cos(angle) * radial] }
    }),
    drops: UMBRELLA_DROP_INDICES.map((index) => {
      const angle = index * panelArc + panelArc * 0.5
      const radial = 0.34 * open
      return { angle, position: [Math.sin(angle) * radial, surfaceAt(radial, 0.012), Math.cos(angle) * radial] }
    }),
  }
}

// partRefs(선택): 우산 슬롯이 펼침·회전으로 바뀌는 파츠를 ref로 잡는다. 넘기지 않으면 예전 모델과 같다.
export function UmbrellaModel({ openProgress, spin = 0, partRefs = null }) {
  const {
    panelMats, shaftMat, gripMat, blossomMat, dropMat, outMat,
    frameGeo, panelGeos, shaftGeo, gripGeo, blossomGeo, dropGeo,
  } = getUmbrellaAssets()

  const pose = getUmbrellaPose(openProgress, spin)
  const { canopyScale } = pose
  const partRef = (setter) => (partRefs ? setter : undefined)

  return (
    <StudioTunedGroup itemId="weapon-umbrella">
      <group ref={partRef((node) => { partRefs.inner = node })} scale={[0.52, 0.52, 0.52]} rotation={pose.rotation}>
      <mesh ref={partRef((node) => { partRefs.frame = node })} material={gripMat} position={[0, 0.245, 0]} scale={canopyScale} geometry={frameGeo} />
      {panelMats.map((mat, index) => (
        <mesh key={index} ref={partRef((node) => { partRefs.panels[index] = node })} material={mat} position={[0, 0.245, 0]} scale={canopyScale} geometry={panelGeos[index]} />
      ))}

      <mesh material={outMat} position={[0, -0.24, 0]} scale={inflateScale([1.18, 1.05, 1.18])} geometry={shaftGeo} />
      <mesh material={shaftMat} position={[0, -0.24, 0]} geometry={shaftGeo} />

      <mesh material={outMat} position={[0.12, -0.67, 0]} rotation={[0, 0, Math.PI]} scale={inflateScale([1.1, 1.1, 1.1])} geometry={gripGeo} />
      <mesh material={gripMat} position={[0.12, -0.67, 0]} rotation={[0, 0, Math.PI]} geometry={gripGeo} />

      {pose.blossoms.map(({ angle, position }, slot) => (
        <group key={`umbrella-blossom-${UMBRELLA_BLOSSOM_INDICES[slot]}`} ref={partRef((node) => { partRefs.blossoms[slot] = node })} position={position} rotation={[0.3, angle, 0]}>
          {Array.from({ length: 5 }, (_, petal) => (
            <mesh key={petal} material={blossomMat} position={[Math.sin((petal * Math.PI * 2) / 5) * 0.035, 0, Math.cos((petal * Math.PI * 2) / 5) * 0.035]} scale={[0.026, 0.009, 0.042]} geometry={blossomGeo} />
          ))}
        </group>
      ))}

      {pose.drops.map(({ angle, position }, slot) => (
        <mesh key={`umbrella-drop-${UMBRELLA_DROP_INDICES[slot]}`} ref={partRef((node) => { partRefs.drops[slot] = node })} material={dropMat} position={position} rotation={[0.36, angle, 0]} scale={[0.035, 0.012, 0.06]} geometry={dropGeo} />
      ))}
      </group>
    </StudioTunedGroup>
  )
}

// ── 풀(2026-12-21, graphics-methodology 3.2·3.3·3.8) ───────────────────────────────────────────────
// 예전: 펼칠 때마다 UmbrellaPulse를 마운트하고 펼치는 동안 렌더 프레임마다 setVisual로 모델 전체를 다시 렌더했다.
// 터질 때마다 UmbrellaExplosion(재질 5개 새로 생성·dispose)을 마운트했다. 지금: 무기를 집을 때 우산·터짐 슬롯을 고정 개수만
// 마운트해 숨겨 두고, 사건은 평범한 목록 항목이 슬롯을 빌려 ref로 그린다. 펼침 시간·폭발 피해는 목록에서 예전 콜백 본문 그대로 돈다.
// 자세 쓰기는 예전 React 렌더와 같게 한다: 계산한 자세는 다음 렌더 프레임에 보이고(예전 setVisual 커밋 = 다음 프레임),
// 값이 바뀐 파츠 prop만 JSX 값 그대로 쓴다(R3F가 바뀐 prop만 다시 적용하던 것과 같음 — Studio 파츠 튜닝이 남는 곳도 같다).
export const UMBRELLA_PULSE_SLOTS = 2      // 펼친 우산은 늘 1개(발사 때 목록을 [next]로 바꾼다) + 바뀌는 프레임의 앞 우산 1개.
export const UMBRELLA_EXPLOSION_SLOTS = 2  // 터짐 0.42 s, 터짐은 쿨다운(3.6 s, 강화로 줄어도 1 s 이상) 간격 — 동시 1개. 여유 1.

// 터짐 재질은 폭발마다 투명도가 따로 움직인다 — 슬롯마다 한 벌(고리 1 + 조각 4색). 예전 useMemo 재질과 같은 값.
const umbrellaExplosionMaterials = createSlotMaterials(UMBRELLA_EXPLOSION_SLOTS, [
  () => new THREE.MeshBasicMaterial({ color: UMBRELLA_COLORS.vanillaWhite, transparent: true, opacity: 0.48, depthWrite: false, side: THREE.DoubleSide }),
  () => new THREE.MeshBasicMaterial({ color: UMBRELLA_COLORS.cottonCandyPink, transparent: true, opacity: 0.88, depthWrite: false }),
  () => new THREE.MeshBasicMaterial({ color: UMBRELLA_COLORS.babyBlue, transparent: true, opacity: 0.88, depthWrite: false }),
  () => new THREE.MeshBasicMaterial({ color: UMBRELLA_COLORS.lime, transparent: true, opacity: 0.88, depthWrite: false }),
  () => new THREE.MeshBasicMaterial({ color: UMBRELLA_COLORS.vanillaWhite, transparent: true, opacity: 0.88, depthWrite: false }),
])

// 슬롯 = 예전 UmbrellaPulse의 그림 트리 그대로(같은 Studio 아이템·같은 파츠 순서, 펼침 0·회전 0으로 마운트).
function UmbrellaPulseSlot({ slot }) {
  const refs = slot.refs
  if (!refs.parts) refs.parts = { inner: null, frame: null, panels: [], blossoms: [], drops: [] }
  return (
    <group ref={(node) => { refs.group = node }} visible={false}>
      <UmbrellaModel openProgress={0} spin={0} partRefs={refs.parts} />
    </group>
  )
}

// 슬롯 = 예전 UmbrellaExplosion(고리 + 12조각).
function UmbrellaExplosionSlot({ slot }) {
  const [ringMat, ...burstMats] = umbrellaExplosionMaterials.get()[slot.index]
  const refs = slot.refs
  return (
    <group ref={(node) => { refs.group = node }} visible={false} renderOrder={5}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={ringMat} geometry={getWeaponGeo('ring', 0.35, 0.48, 48)} />
      {Array.from({ length: 12 }, (_, index) => {
        const angle = (index * Math.PI * 2) / 12
        return (
          <mesh
            key={index}
            material={burstMats[index % burstMats.length]}
            position={[Math.sin(angle) * 0.48, 0.04, Math.cos(angle) * 0.48]}
            rotation={[0, angle, 0.35]}
            scale={[0.12, 0.045, 0.22]} geometry={getWeaponGeo('box', 1, 1, 1)} />
        )
      })}
    </group>
  )
}

const UMBRELLA_POSE_ZERO = getUmbrellaPose(0, 0)
const AXES = ['x', 'y', 'z']
const sameTriple = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2]

// 슬롯 초기 상태 = 예전 새 마운트: 바뀌는 파츠는 펼침 0·회전 0 JSX 값에 Studio 파츠 튜닝을 얹은 값(마운트 때 튜닝이 얹힌 상태).
function resetUmbrellaSlot(slot, entry) {
  const { group, parts } = slot.refs
  if (!group) return
  group.visible = false
  group.position.set(entry.x, entry.look.y, entry.z)
  if (!parts) return
  const p0 = UMBRELLA_POSE_ZERO
  const composeEach = (object, compose, values, target) => {
    if (!object) return
    AXES.forEach((axis, i) => { object[target][axis] = compose(object, axis, values[i]) })
  }
  composeEach(parts.inner, composeStudioPartRotation, p0.rotation, 'rotation')
  composeEach(parts.frame, composeStudioPartScale, p0.canopyScale, 'scale')
  parts.panels.forEach((panel) => composeEach(panel, composeStudioPartScale, p0.canopyScale, 'scale'))
  parts.blossoms.forEach((blossom, i) => composeEach(blossom, composeStudioPartPosition, p0.blossoms[i].position, 'position'))
  parts.drops.forEach((drop, i) => composeEach(drop, composeStudioPartPosition, p0.drops[i].position, 'position'))
}

// 예전 커밋 한 번 = 바뀐 prop만 JSX 값 그대로 쓴다.
function applyUmbrellaPose(slot, look) {
  const { group, parts } = slot.refs
  if (!group) return
  group.visible = true
  const next = look.pending
  const prev = look.rendered
  look.pending = null
  group.position.set(slot.owner.x, next.y, slot.owner.z)
  if (!parts || next.pose === prev.pose) return
  const a = next.pose
  const b = prev.pose
  if (parts.inner && !sameTriple(a.rotation, b.rotation)) parts.inner.rotation.set(...a.rotation)
  if (!sameTriple(a.canopyScale, b.canopyScale)) [parts.frame, ...parts.panels].forEach((part) => { if (part) part.scale.set(...a.canopyScale) })
  parts.blossoms.forEach((blossom, i) => { if (blossom && !sameTriple(a.blossoms[i].position, b.blossoms[i].position)) blossom.position.set(...a.blossoms[i].position) })
  parts.drops.forEach((drop, i) => { if (drop && !sameTriple(a.drops[i].position, b.drops[i].position)) drop.position.set(...a.drops[i].position) })
  look.rendered = next
}

function hideUmbrellaSlot(slot) {
  if (slot?.refs.group) slot.refs.group.visible = false
}

// 예전 UmbrellaPulse의 usePlayingFrame 본문(한 고정 스텝).
function stepUmbrella(entry, delta, onExplode) {
  if (entry.exploded) return
  entry.ageMs += delta * 1000

  if (entry.ageMs >= entry.totalMs) {
    entry.exploded = true
    const { x, z, damage, radius, knockback, knockbackMs } = entry
    onExplode(entry, { x, z, damage, radius, knockback, knockbackMs })
  }
}

// 예전 UmbrellaPulse의 usePlayingVisualFrame 본문: 펼침·회전 자세(다음 렌더 프레임에 보인다).
function computeUmbrellaPose(entry) {
  const openProgress = Math.min(1, entry.ageMs / OPEN_DURATION_MS)
  const spinT = Math.max(0, entry.ageMs - OPEN_DURATION_MS) / entry.spinDurationMs
  entry.look.pending = { pose: getUmbrellaPose(openProgress, spinT * Math.PI * 2 * 0.72), y: playerPos.y + 0.52 }
}

function resetUmbrellaExplosionSlot(slot, entry) {
  const group = slot.refs.group
  if (!group) return
  group.visible = false
  group.position.set(entry.x, 0.1, entry.z)
  group.scale.setScalar(1)
  group.rotation.set(0, 0, 0)
  const [ringMat, ...burstMats] = umbrellaExplosionMaterials.get()[slot.index]
  ringMat.opacity = 0.48
  burstMats.forEach((material) => { material.opacity = 0.88 })
}

// 예전 UmbrellaExplosion의 usePlayingVisualFrame 본문(화면 연출만).
function stepUmbrellaExplosion(entry, delta) {
  entry.age += delta
  const t = Math.min(1, entry.age / (EXPLOSION_DURATION_MS / 1000))
  entry.spinY += delta * 3.6
  const group = entry.visual?.refs.group
  if (group) {
    group.scale.setScalar(0.15 + entry.radius * 1.85 * t)
    group.rotation.y = entry.spinY
    group.children.forEach((child) => {
      if (child.material) child.material.opacity = Math.max(0, 0.9 * (1 - t))
    })
  }
  if (t >= 1) entry.done = true
}

export function UmbrellaGuardWeapon() {
  const frameRef = useRenderFrameCounter()
  const pulsePool = useMemo(() => createEffectSlotPool(UMBRELLA_PULSE_SLOTS, 'umbrella'), [])
  const explosionPool = useMemo(() => createEffectSlotPool(UMBRELLA_EXPLOSION_SLOTS, 'umbrella-explosion'), [])
  const lastFireRef = useRef(-Infinity)
  const phase = useGameStore((s) => s.phase)
  const weapons = useGameStore((s) => s.weapons)
  // 펼친 우산 항목. 새로 펼치면 앞 우산은 replaced(예전 setPulses([next])로 언마운트) — 그 프레임까지만 돈다.
  const pulsesRef = useRef([])
  const explosionsRef = useRef([])

  // A replacement card can drop the weapon while a shot is in the air. The old per-shot components unmounted
  // without their onExplode/onExpire, so the lists are cleared here (same bug class as balanceqa F1 for
  // onigiri/miniRosari).
  const active = !!weapons.umbrellaGuard?.active
  useEffect(() => {
    if (active) return
    pulsesRef.current = []
    explosionsRef.current = []
    pulsePool.releaseAll()
    explosionPool.releaseAll()
  }, [active, pulsePool, explosionPool])

  const explode = useCallback((entry, blast) => {
    hideUmbrellaSlot(entry.visual)
    pulsePool.release(entry.visual)

    emitSfx({ id: 'umbrellaHit', volume: 0.62 })
    applyRadialDamage({
      x: blast.x, z: blast.z, radius: blast.radius, damage: blast.damage,
      knockback: blast.knockback ?? DEFAULT_KNOCKBACK, knockbackMs: blast.knockbackMs ?? 220,
      canCrit: false, damageType: 'explosive', attackTags: ['radial', 'explosive', 'guard'],
    })

    // 예전 setExplosions(useState) 커밋 다음 프레임에 마운트됐다 → startDelayFrames 1.
    const explosion = { id: entry.id, x: blast.x, z: blast.z, radius: blast.radius, age: 0, spinY: 0, done: false, bornFrame: frameRef.current, startDelayFrames: 1, clock: null, visual: null }
    resetUmbrellaExplosionSlot(explosionPool.acquire(explosion), explosion)
    explosionsRef.current.push(explosion)
  }, [pulsePool, explosionPool, frameRef])

  usePlayingFrame(({ clock }) => {
    const w = weapons.umbrellaGuard
    if (phase !== 'playing' || !w?.active) return

    const now = clock.elapsedTime * 1000

    if (now - lastFireRef.current >= w.cooldown) {
      lastFireRef.current = now
      emitSfx({ id: 'umbrellaFire' })
      const spinDurationMs = w.spinDurationMs ?? DEFAULT_SPIN_DURATION_MS
      const next = {
        id: ++_umbrellaId,
        x: playerPos.x,
        z: playerPos.z,
        radius: w.radius ?? 1.25,
        damage: w.damage ?? 12,
        spinDurationMs,
        knockback: w.knockback ?? DEFAULT_KNOCKBACK,
        knockbackMs: w.knockbackMs ?? 220,
        totalMs: OPEN_DURATION_MS + spinDurationMs,
        // 예전 setPulses(useState) 커밋 다음 프레임에 마운트됐다.
        bornFrame: frameRef.current, startDelayFrames: 1, clock: null, visual: null,
        ageMs: 0, exploded: false, replaced: false,
        look: { y: playerPos.y + 0.52, pending: null, rendered: null },
      }
      // 마운트 때 그려지는 자세 = 펼침 0·회전 0(첫 프레임에 보인다).
      next.look.rendered = { pose: UMBRELLA_POSE_ZERO, y: next.look.y }
      next.look.pending = next.look.rendered
      // 예전 setPulses([next]): 앞 우산은 이번 프레임 콜백까지 돌고 다음 커밋에 언마운트됐다.
      for (const pulse of pulsesRef.current) pulse.replaced = true
      resetUmbrellaSlot(pulsePool.acquire(next), next)
      pulsesRef.current.push(next)
    }
  })

  // 예전 우산·터짐 컴포넌트들의 프레임 콜백(같은 순서: 우산 → 터짐). 무기를 놓으면 예전처럼 아무것도 돌지 않는다.
  usePlayingRawFrame((_, delta) => {
    if (!weapons.umbrellaGuard?.active) return
    const frame = frameRef.current
    const pulses = pulsesRef.current
    let anyGone = false
    for (let i = 0; i < pulses.length; i += 1) {
      const entry = pulses[i]
      if (entry.exploded) { anyGone = true; continue }
      if (frame - entry.bornFrame < entry.startDelayFrames) continue
      // 지난 프레임에 계산한 자세가 이번 프레임에 보인다(예전 setVisual 커밋).
      if (!entry.replaced && entry.look.pending && entry.visual) applyUmbrellaPose(entry.visual, entry.look)
      const steps = runEntryFixedSteps(entry, frame, delta, (e, fixedDelta) => stepUmbrella(e, fixedDelta, explode))
      if (entry.exploded || entry.replaced) { anyGone = true; continue }
      if (steps > 0) computeUmbrellaPose(entry)
    }
    if (anyGone) {
      for (const entry of pulses) {
        if (entry.replaced && !entry.exploded) {
          hideUmbrellaSlot(entry.visual)
          pulsePool.release(entry.visual)
        }
      }
      pulsesRef.current = pulsesRef.current.filter((entry) => !entry.exploded && !entry.replaced)
    }

    const explosions = explosionsRef.current
    let anyDone = false
    for (let i = 0; i < explosions.length; i += 1) {
      const entry = explosions[i]
      // 예전 터짐은 마운트된 프레임부터 그려졌다(그 프레임에 고정 스텝이 0번이어도 새 마운트 모습으로).
      if (entry.visual?.refs.group && frame - entry.bornFrame >= entry.startDelayFrames) entry.visual.refs.group.visible = true
      runEntryVisualFrame(entry, frame, delta, stepUmbrellaExplosion)
      if (entry.done) {
        anyDone = true
        hideUmbrellaSlot(entry.visual)
        explosionPool.release(entry.visual)
      }
    }
    if (anyDone) explosionsRef.current = explosions.filter((e) => !e.done)
  })

  if (!weapons.umbrellaGuard?.active) return null

  return (
    <>
      {pulsePool.slots.map((slot) => <UmbrellaPulseSlot key={slot.index} slot={slot} />)}
      {explosionPool.slots.map((slot) => <UmbrellaExplosionSlot key={slot.index} slot={slot} />)}
    </>
  )
}

// 진입 예열(lib/runtimePrewarm.js, 2026-12-20 일반성 규칙): 비치는 우산 천(투명 툰)과 터짐 조각(투명 앞면)·고리(투명 양면)의 슬롯 재질.
// 무기 풀(stageRunProfile.weaponIds)에 이 무기가 있는 스테이지면 게임이 쓰는 바로 그 객체를 숨긴 스텁에 붙여 진입 때 컴파일한다
// (공유 재질이라 스텁이 버리지 않는다). 이후 판 도중 재질을 새로 만들지 않는다.
registerPrewarm({
  key: 'weapon-fx:UmbrellaGuard.jsx',
  when: { weapons: ['umbrellaGuard'] },
  create: () => createMaterialStubs('umbrella-fx', [], { shared: [...getUmbrellaAssets().panelMats, ...umbrellaExplosionMaterials.all()] }),
  source: 'components/Weapons/UmbrellaGuard.jsx',
})
