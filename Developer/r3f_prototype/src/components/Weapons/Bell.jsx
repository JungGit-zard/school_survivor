import { useRef, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { createMaterialStubs, registerPrewarm } from '../../lib/runtimePrewarm.js'
import { usePlayingFrame, usePlayingVisualFrame } from '../../lib/usePlayingFrame.js'
import { createEffectSlotPool, createSlotMaterials, runEntryVisualFrame, usePlayingRawFrame, useRenderFrameCounter } from '../../lib/effectSlotPool.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import { playerPos } from '../../lib/refs.js'
import { useGameStore } from '../../store/useGameStore.js'
import { getBellSonicRingConfigs, BELL_VISUAL_SCALE, BELL_NOTE_LIFETIME_MS, createBellNoteSpecs } from '../../lib/bell.js'
import { applyRadialDamage } from '../../lib/weaponTargeting.js'
import { scaleEffectVisual } from '../../lib/effectVisualScale.js'
import { outlineMat, toonMat, inflateScale } from '../../lib/toon.js'
import { getWeaponGeo, lazyWeaponAssets } from '../../lib/weaponModelCache.js'
import StudioTunedGroup from '../StudioTunedGroup.jsx'

let _bellPulseId = 0
export const BELL_KNOCKBACK = 4.8 * 1.5

// 재질은 모듈 싱글턴(Pencil.jsx getPencilModelAssets와 같은 이유, lib/weaponModelCache.js).
const getBellAssets = lazyWeaponAssets(() => ({
  bellMat: toonMat(0xffd040, 0.2),
  rimMat: toonMat(0xf0a820, 0.16),
  handleMat: toonMat(0x8a4a18, 0.08),
  outMat: outlineMat(0.94),
}))

export function BellModel() {
  const { bellMat, rimMat, handleMat, outMat } = getBellAssets()

  return (
    <StudioTunedGroup itemId="weapon-bell">
      <group scale={[0.36, 0.36, 0.36]}>
      <mesh material={outMat} scale={inflateScale([1.12, 1.1, 1.12])} position={[0, -0.05, 0]} geometry={getWeaponGeo('cone', 0.34, 0.48, 12)} />
      <mesh material={bellMat} position={[0, -0.05, 0]} geometry={getWeaponGeo('cone', 0.34, 0.48, 12)} />
      <mesh material={rimMat} position={[0, -0.31, 0]} geometry={getWeaponGeo('cylinder', 0.36, 0.36, 0.08, 12)} />
      <mesh material={outMat} scale={inflateScale([1.12, 1.12, 1.12])} position={[0, 0.24, 0]} geometry={getWeaponGeo('torus', 0.13, 0.035, 6, 14)} />
      <mesh material={handleMat} position={[0, 0.24, 0]} geometry={getWeaponGeo('torus', 0.13, 0.035, 6, 14)} />
      <mesh material={outMat} position={[0, -0.42, 0]} geometry={getWeaponGeo('sphere', 0.08, 8, 8)} />
      </group>
    </StudioTunedGroup>
  )
}

// 2D 음표 (♪/♫) — 평면 도형 조합, 카메라 각도(-45°)로 눕혀 빌보드처럼 보이게.
function MusicNoteShape({ variant, material, outlineMaterial }) {
  const single = variant === 'single'
  const parts = (mat, inflate = 0) => (
    <group scale={[1 + inflate, 1 + inflate, 1]}>
      {/* 머리(타원) */}
      <mesh material={mat} position={[0, 0, 0]} scale={[1.25, 0.9, 1]} geometry={getWeaponGeo('circle', 0.075, 20)} />
      {/* 기둥 */}
      <mesh material={mat} position={[0.082, 0.16, 0]} geometry={getWeaponGeo('plane', 0.028, 0.36)} />
      {single ? (
        /* 8분음표 깃발 */
        <mesh material={mat} position={[0.15, 0.29, 0]} rotation={[0, 0, -0.65]} geometry={getWeaponGeo('plane', 0.13, 0.05)} />
      ) : (
        <>
          {/* 두 번째 머리+기둥, 상단 빔 (♫) */}
          <mesh material={mat} position={[0.26, 0.02, 0]} scale={[1.25, 0.9, 1]} geometry={getWeaponGeo('circle', 0.075, 20)} />
          <mesh material={mat} position={[0.342, 0.18, 0]} geometry={getWeaponGeo('plane', 0.028, 0.36)} />
          <mesh material={mat} position={[0.212, 0.345, 0]} rotation={[0, 0, 0.08]} geometry={getWeaponGeo('plane', 0.3, 0.06)} />
        </>
      )}
    </group>
  )
  return (
    <>
      {/* 뒤에 살짝 큰 어두운 사본 = 2D 외곽선 */}
      <group position={[0, 0, -0.005]}>{parts(outlineMaterial, 0.28)}</group>
      {parts(material)}
    </>
  )
}

// ── 풀(2026-12-21, graphics-methodology 3.2·3.3·3.8) ───────────────────────────────────────────────
// 예전: 울릴 때마다 BellPulse를 React로 마운트했다(고리 JSX 재질 4개 + 음표 재질 6개를 새로 만들고 끝나면 dispose).
// 지금: 무기를 집을 때 펄스 슬롯을 고정 개수만 마운트해 숨겨 두고, 펄스는 평범한 목록 항목이 슬롯을 빌려 ref로 그린다.
// 펄스는 화면 연출만 한다 — 피해는 예전처럼 발사 콜백에서 바로 준다(슬롯과 무관).
// 펄스 수명 = max(고리 520 ms, 마지막 음표 2×90 + 780 = 960 ms) ≈ 1 s, 쿨다운 3200 ms(패시브·영구 강화로 줄어도 ~1.5 s 이상)
// → 동시에 보이는 펄스 1~2개. 3이면 쿨다운이 0.5 s까지 줄어도 넘겨받기가 일어나지 않는다.
export const BELL_PULSE_SLOTS = 3
const BELL_RING_CONFIGS = getBellSonicRingConfigs()
const BELL_NOTE_COUNT = 3
// 음표 모양(♪/♫)은 순서로 정해진다(createBellNoteSpecs: 짝수 ♪, 홀수 ♫) — 슬롯은 그 모양을 미리 마운트한다.
const BELL_NOTE_VARIANTS = createBellNoteSpecs(BELL_NOTE_COUNT, () => 0).map((spec) => spec.variant)

// 슬롯마다 재질: 고리 4개 + 음표 3개 × (채움, 테두리). 음표별 개별 머티리얼 — 등장 딜레이가 달라 페이드도 개별이어야 한다.
const bellPulseMaterials = createSlotMaterials(BELL_PULSE_SLOTS, [
  ...BELL_RING_CONFIGS.map(() => () => new THREE.MeshBasicMaterial({ color: 0xffdf5a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })),
  ...BELL_NOTE_VARIANTS.flatMap(() => [
    () => new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
    // Terry 2026-11-15: no dark outline on any effect — the note rim was dark brown, now warm orange.
    () => new THREE.MeshBasicMaterial({ color: 0xff9f2e, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  ]),
])

let bellSlotMaterialSets = null
function getBellSlotMaterials(index) {
  if (!bellSlotMaterialSets) {
    const ringCount = BELL_RING_CONFIGS.length
    bellSlotMaterialSets = bellPulseMaterials.get().map((mats) => ({
      rings: mats.slice(0, ringCount),
      notes: BELL_NOTE_VARIANTS.map((_, idx) => ({ fill: mats[ringCount + idx * 2], out: mats[ringCount + idx * 2 + 1] })),
    }))
  }
  return bellSlotMaterialSets[index]
}

// 슬롯 = 예전 BellPulse의 고리·음표 트리 그대로(같은 순서·renderOrder). 위치는 빌린 동안 프레임마다 쓴다.
function BellPulseSlot({ slot }) {
  const { rings, notes } = getBellSlotMaterials(slot.index)
  const refs = slot.refs
  if (!refs.rings) refs.rings = []
  if (!refs.notes) refs.notes = []
  return (
    <>
      {BELL_RING_CONFIGS.map((config, idx) => (
        <mesh
          key={`${config.shape}-${idx}`}
          ref={(node) => { refs.rings[idx] = node }}
          visible={false}
          rotation={[-Math.PI / 2, 0, 0]}
          renderOrder={5}
          material={rings[idx]}
          geometry={getWeaponGeo('torus', 0.48, 0.035, 8, 96)}
        />
      ))}
      {BELL_NOTE_VARIANTS.map((variant, idx) => (
        <group
          key={`note-${idx}`}
          ref={(node) => { refs.notes[idx] = node }}
          visible={false}
          renderOrder={6}
        >
          <MusicNoteShape variant={variant} material={notes[idx].fill} outlineMaterial={notes[idx].out} />
        </group>
      ))}
    </>
  )
}

// 슬롯 초기 상태 = 예전 새 마운트(재질 투명도 0, 위치 = 발사 때 플레이어 자리). 숨긴 채로 두고 첫 프레임에 보인다.
function resetBellSlot(slot) {
  const { rings = [], notes = [] } = slot.refs
  const mats = getBellSlotMaterials(slot.index)
  rings.forEach((ring, idx) => {
    if (!ring) return
    ring.visible = false
    ring.position.set(playerPos.x, 0.075 + idx * 0.003, playerPos.z)
    ring.scale.setScalar(1)
    ring.material.opacity = 0
  })
  notes.forEach((note, idx) => {
    if (!note) return
    note.visible = false
    note.position.set(playerPos.x, 0.55, playerPos.z)
    note.rotation.set(0, 0, 0)
    note.scale.setScalar(1)
  })
  mats.notes.forEach(({ fill, out }) => { fill.opacity = 0; out.opacity = 0 })
}

function setBellSlotVisible(slot, visible) {
  if (!slot) return
  const { rings = [], notes = [] } = slot.refs
  rings.forEach((ring) => { if (ring) ring.visible = visible })
  notes.forEach((note) => { if (note) note.visible = visible })
}

// 예전 BellPulse의 usePlayingVisualFrame 본문(clock·플레이어 위치로 고리·음표를 쓴다). 끝나면 entry.done.
function stepBellPulse(entry, elapsedTime) {
  const slot = entry.visual
  const ringRefs = slot?.refs.rings ?? []
  const noteRefs = slot?.refs.notes ?? []
  const noteMats = slot ? getBellSlotMaterials(slot.index).notes : null
  const { startMs, radius, noteSpecs } = entry
  if (slot) setBellSlotVisible(slot, true)

  const age = elapsedTime * 1000 - startMs
  const t = Math.min(1, age / 520)
  const ease = 1 - Math.pow(1 - t, 3)

  ringRefs.forEach((ring, idx) => {
    if (!ring) return
    const config = BELL_RING_CONFIGS[idx]
    const waveProgress = Math.min(1, ease + config.scaleOffset)
    // BELL_VISUAL_SCALE: 그래픽만 1.5배 — 공격 판정(radius)은 불변
    const scale = scaleEffectVisual(0.2 + radius * 2 * waveProgress) * BELL_VISUAL_SCALE
    const opacity = 0.55 * (1 - t) * config.opacityMult
    ring.position.set(playerPos.x, 0.075 + idx * 0.003, playerPos.z)
    ring.scale.setScalar(scale)
    ring.material.opacity = opacity
  })

  // 2D 음표: 벨 주변에서 순차 등장 → 흔들리며 상승 → 페이드아웃.
  // 슬롯을 넘겨받혀 그림이 없어도 끝나는 시점은 예전과 같게 음표 수명으로 판정한다.
  let anyNoteAlive = false
  noteSpecs.forEach((spec, idx) => {
    const note = slot ? noteRefs[idx] : null
    if (slot && !note) return
    const noteAge = age - spec.delayMs
    if (noteAge < 0) { anyNoteAlive = true; return }
    const nt = Math.min(1, noteAge / BELL_NOTE_LIFETIME_MS)
    if (nt < 1) anyNoteAlive = true
    if (!note) return
    const sway = Math.sin(noteAge * 0.006 + spec.swayPhase) * 0.09
    note.position.set(
      playerPos.x + Math.sin(spec.angle) * spec.dist + sway,
      0.55 + nt * spec.riseHeight,
      playerPos.z + Math.cos(spec.angle) * spec.dist,
    )
    note.rotation.set(-Math.PI / 4, 0, Math.sin(noteAge * 0.004 + spec.swayPhase) * 0.18)
    note.scale.setScalar(spec.scale * BELL_VISUAL_SCALE)
    // 빠른 등장(12%) 후 서서히 소멸
    const fade = Math.max(0, nt < 0.12 ? nt / 0.12 : 1 - (nt - 0.12) / 0.88)
    noteMats[idx].fill.opacity = fade * 0.95
    noteMats[idx].out.opacity = fade * 0.85
  })

  if (t >= 1 && !anyNoteAlive) entry.done = true
}

export function BellShockwave() {
  const frameRef = useRenderFrameCounter()
  const pulsePool = useMemo(() => createEffectSlotPool(BELL_PULSE_SLOTS, 'bell-pulse'), [])
  const pulsesRef = useRef([])
  const bellRef = useRef(null)
  const lastFireRef = useRef(0)
  const weapons = useGameStore((s) => s.weapons)

  // 예전에는 무기를 놓으면 펄스 컴포넌트만 언마운트되고 목록은 남아, 다시 집으면 이미 끝난(투명도 0) 펄스가
  // 한 프레임 다시 마운트됐다가 사라졌다. 보이는 것이 없으므로 목록을 비우고 슬롯을 돌려준다.
  const active = !!weapons.bell?.active
  useEffect(() => {
    if (active) return
    pulsesRef.current = []
    pulsePool.releaseAll()
  }, [active, pulsePool])

  // 벨이 떠다니는 화면 연출 — 렌더 프레임당 한 번. 발사 로직보다 먼저 구독해서, 예전처럼
  // 이번 프레임 발사 전의 lastFire로 흔들림을 고른다.
  usePlayingVisualFrame(({ clock }) => {
    const w = weapons.bell
    if (!w?.active) return
    const nowSec = clock.elapsedTime
    const nowMs = nowSec * 1000
    const floatAngle = nowSec * 2.3
    if (bellRef.current) {
      bellRef.current.position.set(
        playerPos.x + 0.58 + Math.sin(floatAngle) * 0.05,
        playerPos.y + 0.74 + Math.sin(nowSec * 4.4) * 0.045,
        playerPos.z - 0.32,
      )
      const ringShake = nowMs - lastFireRef.current < 360
        ? Math.sin(nowSec * 52) * 0.28
        : Math.sin(nowSec * 2.2) * 0.08
      bellRef.current.rotation.set(0.15, 0.28, ringShake)
    }
  })

  usePlayingFrame(({ clock }) => {
    const w = weapons.bell
    if (!w?.active) return

    const nowMs = clock.elapsedTime * 1000
    if (nowMs - lastFireRef.current < w.cooldown) return
    lastFireRef.current = nowMs
    // volume 0.55: 벨은 발사음과 타격음이 같은 프레임에 나가는 유일한 무기다.
    // 두 음원 모두 generate_sfx.mjs의 mix()가 피크 1.0으로 정규화하므로, 예전처럼
    // bellFire를 기본 1.0으로 두면 순간 합이 1.0+0.45=1.45(풀스케일 +3.2dB)가 되어
    // destination에서 클리핑된다. 0.55+0.45=1.00이라 합이 정확히 풀스케일에 닿는다.
    // 2026-08-22부터 SFX_MASTER_VOLUME이 전역을 0.5로 눌러 여유가 생겼지만, 그건 모든
    // 소리에 똑같이 걸리는 배율이라 벨 안에서의 발사:타격 비율은 여전히 여기서 잡아야 한다.
    // 부수 효과도 옳다 — 헛친 펄스는 0.55 링만, 맞힌 펄스는 1.00으로 울려
    // 명중/빗나감 구분이 오히려 또렷해진다.
    emitSfx({ id: 'bellFire', volume: 0.55 })

    const radius = w.radius ?? 1.7
    const hitCount = applyRadialDamage({
      x: playerPos.x, z: playerPos.z, radius, damage: w.damage,
      knockback: BELL_KNOCKBACK, knockbackMs: 180,
      critChance: w.critChance, critMultiplier: w.critMultiplier,
      vfxKey: 'bell',
    })
    if (hitCount > 0) {
      useGameStore.getState().recordMissionEvent({ type: 'weapon_hit', weaponKey: 'bell', value: hitCount })
      emitSfx({ id: 'bellHit', volume: 0.45 })
    }

    // 예전 setPulses(useState) 커밋 다음 프레임에 마운트됐다 → startDelayFrames 1.
    const pulse = { id: ++_bellPulseId, startMs: nowMs, radius, noteSpecs: createBellNoteSpecs(BELL_NOTE_COUNT), done: false, bornFrame: frameRef.current, startDelayFrames: 1, clock: null, visual: null }
    resetBellSlot(pulsePool.acquire(pulse))
    pulsesRef.current.push(pulse)
  })

  // 예전 펄스 컴포넌트들의 프레임 콜백(마운트 순서 그대로). 무기를 놓으면 예전처럼 아무것도 돌지 않는다.
  usePlayingRawFrame((state, delta) => {
    if (!weapons.bell?.active) return
    const frame = frameRef.current
    const pulses = pulsesRef.current
    let anyDone = false
    for (let i = 0; i < pulses.length; i += 1) {
      const entry = pulses[i]
      if (entry.done) { anyDone = true; continue }
      runEntryVisualFrame(entry, frame, delta, (e) => stepBellPulse(e, state.clock.elapsedTime))
      if (entry.done) {
        anyDone = true
        setBellSlotVisible(entry.visual, false)
        pulsePool.release(entry.visual)
      }
    }
    if (anyDone) pulsesRef.current = pulsesRef.current.filter((entry) => !entry.done)
  })

  if (!weapons.bell?.active) return null

  return (
    <>
      <group ref={bellRef}>
        <BellModel />
      </group>
      {pulsePool.slots.map((slot) => <BellPulseSlot key={slot.index} slot={slot} />)}
    </>
  )
}

// 진입 예열(lib/runtimePrewarm.js, 2026-12-20 일반성 규칙): 종 고리·음표(투명 양면)의 슬롯 재질.
// 무기 풀(stageRunProfile.weaponIds)에 이 무기가 있는 스테이지면 게임이 쓰는 바로 그 객체를 숨긴 스텁에 붙여 진입 때 컴파일한다
// (공유 재질이라 스텁이 버리지 않는다). 이후 판 도중 재질을 새로 만들지 않는다.
registerPrewarm({
  key: 'weapon-fx:Bell.jsx',
  when: { weapons: ['bell'] },
  create: () => createMaterialStubs('bell-fx', [], { shared: bellPulseMaterials.all() }),
  source: 'components/Weapons/Bell.jsx',
})
