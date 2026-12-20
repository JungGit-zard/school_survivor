import { useRef, useState, useCallback, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { createMaterialStubs, registerPrewarm } from '../../lib/runtimePrewarm.js'
import { usePlayingFrame, usePlayingVisualFrame } from '../../lib/usePlayingFrame.js'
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

function BellPulse({ id, startMs, radius, onDone }) {
  const ringRefs = useRef([])
  const noteRefs = useRef([])
  const ringConfigs = useMemo(() => getBellSonicRingConfigs(), [])
  const noteSpecs = useMemo(() => createBellNoteSpecs(3), [])
  // 음표별 개별 머티리얼 — 등장 딜레이가 달라 페이드도 개별이어야 한다
  const noteMats = useMemo(() => noteSpecs.map(() => ({
    fill: new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
    // Terry 2026-11-15: no dark outline on any effect — the note rim was dark brown, now warm orange.
    out: new THREE.MeshBasicMaterial({ color: 0xff9f2e, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  })), [noteSpecs])
  // prop으로 넘긴 재질은 R3F가 해제하지 않는다 — 펄스가 끝날 때 직접 해제한다(예전에는 펄스마다 6개가 쌓였다).
  useEffect(() => () => {
    noteMats.forEach(({ fill, out }) => {
      fill.dispose()
      out.dispose()
    })
  }, [noteMats])

  // 화면 연출만 한다(clock·플레이어 위치로 링·음표를 쓴다) — 렌더 프레임당 한 번.
  usePlayingVisualFrame(({ clock }) => {
    const age = clock.elapsedTime * 1000 - startMs
    const t = Math.min(1, age / 520)
    const ease = 1 - Math.pow(1 - t, 3)

    ringRefs.current.forEach((ring, idx) => {
      if (!ring) return
      const config = ringConfigs[idx]
      const waveProgress = Math.min(1, ease + config.scaleOffset)
      // BELL_VISUAL_SCALE: 그래픽만 1.5배 — 공격 판정(radius)은 불변
      const scale = scaleEffectVisual(0.2 + radius * 2 * waveProgress) * BELL_VISUAL_SCALE
      const opacity = 0.55 * (1 - t) * config.opacityMult
      ring.position.set(playerPos.x, 0.075 + idx * 0.003, playerPos.z)
      ring.scale.setScalar(scale)
      ring.material.opacity = opacity
    })

    // 2D 음표: 벨 주변에서 순차 등장 → 흔들리며 상승 → 페이드아웃
    let anyNoteAlive = false
    noteRefs.current.forEach((note, idx) => {
      if (!note) return
      const spec = noteSpecs[idx]
      const noteAge = age - spec.delayMs
      if (noteAge < 0) { anyNoteAlive = true; return }
      const nt = Math.min(1, noteAge / BELL_NOTE_LIFETIME_MS)
      if (nt < 1) anyNoteAlive = true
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

    if (t >= 1 && !anyNoteAlive) onDone(id)
  })

  return (
    <>
      {ringConfigs.map((config, idx) => (
        <mesh
          key={`${config.shape}-${idx}`}
          ref={(node) => { ringRefs.current[idx] = node }}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[playerPos.x, 0.075 + idx * 0.003, playerPos.z]}
          renderOrder={5}
          geometry={getWeaponGeo('torus', 0.48, 0.035, 8, 96)}
        >
          <meshBasicMaterial color={0xffdf5a} transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      ))}
      {noteSpecs.map((spec, idx) => (
        <group
          key={`note-${idx}`}
          ref={(node) => { noteRefs.current[idx] = node }}
          position={[playerPos.x, 0.55, playerPos.z]}
          renderOrder={6}
        >
          <MusicNoteShape variant={spec.variant} material={noteMats[idx].fill} outlineMaterial={noteMats[idx].out} />
        </group>
      ))}
    </>
  )
}

export function BellShockwave() {
  const bellRef = useRef(null)
  const lastFireRef = useRef(0)
  const [pulses, setPulses] = useState([])
  const weapons = useGameStore((s) => s.weapons)

  const removePulse = useCallback((id) => {
    setPulses((prev) => prev.filter((pulse) => pulse.id !== id))
  }, [])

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

    setPulses((prev) => [...prev, { id: ++_bellPulseId, startMs: nowMs, radius }])
  })

  if (!weapons.bell?.active) return null

  return (
    <>
      <group ref={bellRef}>
        <BellModel />
      </group>
      {pulses.map((pulse) => (
        <BellPulse key={pulse.id} {...pulse} onDone={removePulse} />
      ))}
    </>
  )
}

// 진입 예열(lib/runtimePrewarm.js, 2026-12-20 일반성 규칙): 종 음표·고리(투명 양면)는 울릴 때마다 만들고 dispose한다.
// 무기 풀(stageRunProfile.weaponIds)에 이 무기가 있는 스테이지면 같은 키의 숨긴 스텁을 진입 때 붙여 둔다.
registerPrewarm({
  key: 'weapon-fx:Bell.jsx',
  when: { weapons: ['bell'] },
  create: () => createMaterialStubs('bell-fx', [
    () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  ]),
  source: 'components/Weapons/Bell.jsx',
})
