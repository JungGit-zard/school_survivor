import { useRef, useState, useMemo, useCallback, useEffect } from 'react'
import { usePlayingFrame, usePlayingVisualFrame } from '../../lib/usePlayingFrame.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import * as THREE from 'three'
import { createMaterialStubs, registerPrewarm } from '../../lib/runtimePrewarm.js'
import { playerPos } from '../../lib/refs.js'
import { useGameStore } from '../../store/useGameStore.js'
import { applyRadialDamage } from '../../lib/weaponTargeting.js'
import { outlineMat, toonMat, inflateScale } from '../../lib/toon.js'
import { getWeaponGeo, lazyWeaponAssets } from '../../lib/weaponModelCache.js'
import StudioTunedGroup from '../StudioTunedGroup.jsx'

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

// 우산은 펼칠 때마다 마운트되고 펼치는 동안 매 프레임 다시 그려진다. 재질·지오메트리는
// 모듈 싱글턴으로 공유한다(Pencil.jsx getPencilModelAssets와 같은 이유, lib/weaponModelCache.js).
// 패널 재질은 예전처럼 패널마다 따로 둔다(파츠 구성 유지).
const UMBRELLA_PANEL_COUNT = 8
const UMBRELLA_PANEL_ARC = (Math.PI * 2) / UMBRELLA_PANEL_COUNT
const getUmbrellaAssets = lazyWeaponAssets(() => ({
  panelMats: [
    toonMat(UMBRELLA_COLORS.rosyPink, 0.16),
    toonMat(UMBRELLA_COLORS.lilac, 0.14),
    toonMat(UMBRELLA_COLORS.violet, 0.16),
    toonMat(UMBRELLA_COLORS.rosyPink, 0.16),
    toonMat(UMBRELLA_COLORS.lilac, 0.14),
    toonMat(UMBRELLA_COLORS.violet, 0.16),
    toonMat(UMBRELLA_COLORS.rosyPink, 0.16),
    toonMat(UMBRELLA_COLORS.lilac, 0.14),
  ],
  shaftMat: toonMat(0xc8d0d0, 0.08),
  gripMat: toonMat(UMBRELLA_COLORS.deepMagenta, 0.20),
  blossomMat: toonMat(UMBRELLA_COLORS.petalWhite, 0.08),
  dropMat: toonMat(UMBRELLA_COLORS.blueDrop, 0.18),
  outMat: outlineMat(0.94),
  canopyOutlineGeo: getWeaponGeo('sphere', 0.78, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  panelGeos: Array.from({ length: UMBRELLA_PANEL_COUNT }, (_, index) => (
    getWeaponGeo('sphere', 0.782, 8, 5, index * UMBRELLA_PANEL_ARC, UMBRELLA_PANEL_ARC + 0.018, 0, Math.PI / 2)
  )),
  shaftGeo: getWeaponGeo('cylinder', 0.035, 0.035, 0.86, 8),
  gripGeo: getWeaponGeo('torus', 0.12, 0.028, 8, 16, Math.PI * 1.25),
  blossomGeo: getWeaponGeo('sphere', 1, 8, 4),
  dropGeo: getWeaponGeo('sphere', 1, 10, 5),
}))

export function UmbrellaModel({ openProgress, spin = 0 }) {
  const {
    panelMats, shaftMat, gripMat, blossomMat, dropMat, outMat,
    canopyOutlineGeo, panelGeos, shaftGeo, gripGeo, blossomGeo, dropGeo,
  } = getUmbrellaAssets()

  const open = 0.18 + openProgress * 0.82
  const canopyScale = [1.08 * open, 0.34 + openProgress * 0.06, 1.08 * open]
  const panelArc = UMBRELLA_PANEL_ARC

  return (
    <StudioTunedGroup itemId="weapon-umbrella">
      <group scale={[0.52, 0.52, 0.52]} rotation={[0.12, spin, -0.08]}>
      <mesh material={outMat} position={[0, 0.24, 0]} scale={inflateScale(canopyScale)} geometry={canopyOutlineGeo} />
      {panelMats.map((mat, index) => (
        <mesh key={index} material={mat} position={[0, 0.245, 0]} scale={canopyScale} geometry={panelGeos[index]} />
      ))}

      <mesh material={outMat} position={[0, -0.24, 0]} scale={inflateScale([1.18, 1.05, 1.18])} geometry={shaftGeo} />
      <mesh material={shaftMat} position={[0, -0.24, 0]} geometry={shaftGeo} />

      <mesh material={outMat} position={[0.12, -0.67, 0]} rotation={[0, 0, Math.PI]} scale={inflateScale([1.1, 1.1, 1.1])} geometry={gripGeo} />
      <mesh material={gripMat} position={[0.12, -0.67, 0]} rotation={[0, 0, Math.PI]} geometry={gripGeo} />

      {[1, 3, 5].map((index) => {
        const angle = index * panelArc + panelArc * 0.48
        const radial = 0.48 * open
        const surfaceY = 0.245 + canopyScale[1] * Math.sqrt(Math.max(0, 0.782 ** 2 - (radial / (1.08 * open)) ** 2)) + 0.01
        return (
          <group key={`umbrella-blossom-${index}`} position={[Math.sin(angle) * radial, surfaceY, Math.cos(angle) * radial]} rotation={[0.3, angle, 0]}>
            {Array.from({ length: 5 }, (_, petal) => (
              <mesh key={petal} material={blossomMat} position={[Math.sin((petal * Math.PI * 2) / 5) * 0.035, 0, Math.cos((petal * Math.PI * 2) / 5) * 0.035]} scale={[0.026, 0.009, 0.042]} geometry={blossomGeo} />
            ))}
          </group>
        )
      })}

      {[0, 2, 4, 6].map((index) => {
        const angle = index * panelArc + panelArc * 0.5
        const radial = 0.34 * open
        const surfaceY = 0.245 + canopyScale[1] * Math.sqrt(Math.max(0, 0.782 ** 2 - (radial / (1.08 * open)) ** 2)) + 0.012
        return (
          <mesh key={`umbrella-drop-${index}`} material={dropMat} position={[Math.sin(angle) * radial, surfaceY, Math.cos(angle) * radial]} rotation={[0.36, angle, 0]} scale={[0.035, 0.012, 0.06]} geometry={dropGeo} />
        )
      })}
      </group>
    </StudioTunedGroup>
  )
}

function UmbrellaExplosion({ id, x, z, radius, onDone }) {
  const groupRef = useRef(null)
  const ageRef = useRef(0)
  const burstMats = useMemo(() => [
    new THREE.MeshBasicMaterial({ color: UMBRELLA_COLORS.cottonCandyPink, transparent: true, opacity: 0.88, depthWrite: false }),
    new THREE.MeshBasicMaterial({ color: UMBRELLA_COLORS.babyBlue, transparent: true, opacity: 0.88, depthWrite: false }),
    new THREE.MeshBasicMaterial({ color: UMBRELLA_COLORS.lime, transparent: true, opacity: 0.88, depthWrite: false }),
    new THREE.MeshBasicMaterial({ color: UMBRELLA_COLORS.vanillaWhite, transparent: true, opacity: 0.88, depthWrite: false }),
  ], [])
  const ringMat = useMemo(() => new THREE.MeshBasicMaterial({
    color: UMBRELLA_COLORS.vanillaWhite,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    side: THREE.DoubleSide,
  }), [])
  // 폭발마다 투명도가 따로 움직여 재질은 폭발별이다. <primitive>·prop 재질은 R3F가 해제하지 않으므로
  // 언마운트 때 직접 해제한다.
  useEffect(() => () => {
    burstMats.forEach((material) => material.dispose())
    ringMat.dispose()
  }, [burstMats, ringMat])

  // 화면 연출만 한다(나이에 비례한 크기·투명도) — 렌더 프레임당 한 번, 같은 누적 시간.
  usePlayingVisualFrame((_, delta) => {
    ageRef.current += delta
    const t = Math.min(1, ageRef.current / (EXPLOSION_DURATION_MS / 1000))
    if (groupRef.current) {
      groupRef.current.scale.setScalar(0.15 + radius * 1.85 * t)
      groupRef.current.rotation.y += delta * 3.6
      groupRef.current.children.forEach((child) => {
        if (child.material) child.material.opacity = Math.max(0, 0.9 * (1 - t))
      })
    }
    if (t >= 1) onDone(id)
  })

  return (
    <group ref={groupRef} position={[x, 0.1, z]} renderOrder={5}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} geometry={getWeaponGeo('ring', 0.35, 0.48, 48)}>
        <primitive object={ringMat} attach="material" />
      </mesh>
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

function UmbrellaPulse({ id, x, z, damage, radius, spinDurationMs, knockback, knockbackMs, onExplode }) {
  const groupRef = useRef(null)
  const ageRef = useRef(0)
  const explodedRef = useRef(false)
  const [visual, setVisual] = useState({ openProgress: 0, spin: 0 })
  const totalMs = OPEN_DURATION_MS + spinDurationMs

  usePlayingFrame((_, delta) => {
    if (!groupRef.current || explodedRef.current) return
    ageRef.current += delta * 1000

    if (ageRef.current >= totalMs) {
      explodedRef.current = true
      onExplode(id, { x, z, damage, radius, knockback, knockbackMs })
    }
  })

  // 펼침·회전 자세는 렌더 프레임당 한 번만 상태로 올린다. 예전에는 고정 스텝마다 setVisual을
  // 불러 저프레임에서 프레임당 2~3번 상태를 썼다(커밋되는 건 마지막 값 하나라 화면은 같다).
  usePlayingVisualFrame(() => {
    if (!groupRef.current) return
    const openProgress = Math.min(1, ageRef.current / OPEN_DURATION_MS)
    const spinT = Math.max(0, ageRef.current - OPEN_DURATION_MS) / spinDurationMs
    setVisual({ openProgress, spin: spinT * Math.PI * 2 * 0.72 })
  })

  return (
    <group ref={groupRef} position={[x, playerPos.y + 0.52, z]}>
      <UmbrellaModel openProgress={visual.openProgress} spin={visual.spin} />
    </group>
  )
}

export function UmbrellaGuardWeapon() {
  const lastFireRef = useRef(-Infinity)
  const phase = useGameStore((s) => s.phase)
  const weapons = useGameStore((s) => s.weapons)
  const [pulses, setPulses] = useState([])
  const [explosions, setExplosions] = useState([])
  const activePulsesRef = useRef([])

  // A replacement card can drop the weapon while a shot is in the air. Rendering null unmounts it
  // without its onExplode/onExpire, so the entry stayed in the list and re-acquiring the weapon
  // relaunched it from its old spot (same bug class as balanceqa F1 for onigiri/miniRosari).
  const active = !!weapons.umbrellaGuard?.active
  useEffect(() => {
    if (active) return
    activePulsesRef.current = []
    setPulses([])
    setExplosions([])
  }, [active])

  const removeExplosion = useCallback((id) => {
    setExplosions((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const explode = useCallback((id, blast) => {
    activePulsesRef.current = activePulsesRef.current.filter((item) => item.id !== id)
    setPulses([...activePulsesRef.current])

    emitSfx({ id: 'umbrellaHit', volume: 0.62 })
    applyRadialDamage({
      x: blast.x, z: blast.z, radius: blast.radius, damage: blast.damage,
      knockback: blast.knockback ?? DEFAULT_KNOCKBACK, knockbackMs: blast.knockbackMs ?? 220,
      canCrit: false, damageType: 'explosive', attackTags: ['radial', 'explosive', 'guard'],
    })

    setExplosions((prev) => [...prev, { id, x: blast.x, z: blast.z, radius: blast.radius }])
  }, [])

  usePlayingFrame(({ clock }) => {
    const w = weapons.umbrellaGuard
    if (phase !== 'playing' || !w?.active) return

    const now = clock.elapsedTime * 1000

    if (now - lastFireRef.current >= w.cooldown) {
      lastFireRef.current = now
      emitSfx({ id: 'umbrellaFire' })
      const next = {
        id: ++_umbrellaId,
        x: playerPos.x,
        z: playerPos.z,
        radius: w.radius ?? 1.25,
        damage: w.damage ?? 12,
        spinDurationMs: w.spinDurationMs ?? DEFAULT_SPIN_DURATION_MS,
        knockback: w.knockback ?? DEFAULT_KNOCKBACK,
        knockbackMs: w.knockbackMs ?? 220,
      }
      activePulsesRef.current = [next]
      setPulses([next])
    }
  })

  if (!weapons.umbrellaGuard?.active) return null

  return (
    <>
      {pulses.map((pulse) => (
        <UmbrellaPulse key={pulse.id} {...pulse} onExplode={explode} />
      ))}
      {explosions.map((explosion) => (
        <UmbrellaExplosion key={explosion.id} {...explosion} onDone={removeExplosion} />
      ))}
    </>
  )
}

// 진입 예열(lib/runtimePrewarm.js, 2026-12-20 일반성 규칙): 우산 터짐 패널(투명 앞면)·고리(투명 양면)는 터질 때마다 만들고 dispose한다.
// 무기 풀(stageRunProfile.weaponIds)에 이 무기가 있는 스테이지면 같은 키의 숨긴 스텁을 진입 때 붙여 둔다.
registerPrewarm({
  key: 'weapon-fx:UmbrellaGuard.jsx',
  when: { weapons: ['umbrellaGuard'] },
  create: () => createMaterialStubs('umbrella-fx', [
    () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
    () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  ]),
  source: 'components/Weapons/UmbrellaGuard.jsx',
})
