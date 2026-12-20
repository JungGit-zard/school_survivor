import { useRef, useState, useCallback, useMemo, useEffect } from 'react'
import { usePlayingFrame, usePlayingVisualFrame } from '../../lib/usePlayingFrame.js'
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
// 미사일은 발사마다 마운트된다. 몸통 재질·지오메트리는 모듈 싱글턴으로 모든 발사가 공유한다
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

function MissileProjectile({ id, start, target, damage, radius, homingStrength = 1, onExplode }) {
  const controlTime = getGuidedMissileControlTime(homingStrength)
  const groupRef    = useRef()
  const flameRef    = useRef()
  const flameOuterRef = useRef()
  const flameCoreRef  = useRef()
  const smokeRef    = useRef()
  const ageRef      = useRef(0)
  const speedRef    = useRef(0)
  const explodedRef = useRef(false)
  const posRef      = useRef({ x: start[0], y: start[1], z: start[2] })
  const wobbleSeed  = useRef(Math.random() * 100)
  const throwRef    = useRef({
    angle: Math.random() * Math.PI * 2,
    yawOffset: (Math.random() - 0.5) * Math.PI * 0.85,
    pitch: (Math.random() - 0.5) * 1.3,
    roll: (Math.random() > 0.5 ? 1 : -1) * (0.9 + Math.random() * 0.8),
    hop: 0.12 + Math.random() * 0.12,
  })

  // 첫 프레임 깜빡임 방지: opacity 0으로 초기화
  const flameMat = useMemo(() => new THREE.MeshBasicMaterial({
    color: 0xff6eb8, transparent: true, opacity: 0, depthWrite: false,
  }), [])
  const flameCoreMat = useMemo(() => new THREE.MeshBasicMaterial({
    color: 0xffd6f0, transparent: true, opacity: 0, depthWrite: false,
  }), [])
  const smokeMat = useMemo(() => new THREE.MeshBasicMaterial({
    color: 0xdddddd, transparent: true, opacity: 0, depthWrite: false,
  }), [])
  // 화염·연기는 미사일마다 투명도가 따로 움직여서 공유하지 않는다. 대신 언마운트 때 해제한다.
  useEffect(() => () => {
    flameMat.dispose()
    flameCoreMat.dispose()
    smokeMat.dispose()
  }, [flameMat, flameCoreMat, smokeMat])

  usePlayingFrame((_, delta) => {
    if (explodedRef.current || !groupRef.current) return
    ageRef.current += delta

    if (ageRef.current > 9.0) {
      explodedRef.current = true
      onExplode(id, { x: posRef.current.x, z: posRef.current.z, radius, damage })
      return
    }

    const p = posRef.current
    const dx = target.x - p.x
    const dz = target.z - p.z

    // ── 충전 단계: 던져진 뒤 흔들리며 추진력 축적 ────────────────────────
    if (ageRef.current < controlTime) {
      const chargeT = ageRef.current / controlTime
      const settleT = smoothStep(chargeT)

      // 스폰 팝인: 처음 0.12초 동안 0→1 스케일
      const spawnScale = easeOutCubic(Math.min(1, ageRef.current / 0.12))
      groupRef.current.scale.setScalar(spawnScale)

      // 목표 방향으로 미리 회전
      const dist0 = Math.hypot(dx, dz)
      const baseYaw = dist0 > 0.001 ? Math.atan2(dx / dist0, dz / dist0) : 0

      // 랜덤 흔들림 — 차징 끝으로 갈수록 수렴해서 안정됨
      const seed = wobbleSeed.current
      const throwData = throwRef.current
      const decay = 1 - chargeT * chargeT          // 1 → 0
      const freq  = 10 + Math.sin(seed) * 3
      const randomYaw = throwData.angle + throwData.yawOffset * decay + Math.sin(ageRef.current * freq + seed) * 0.32 * decay
      const controlYaw = lerpAngle(randomYaw, baseYaw, settleT)

      const hopY = Math.sin(chargeT * Math.PI) * throwData.hop
      const drift = 0.045 * (1 - settleT)
      const wobbleX = Math.sin(throwData.angle) * drift + Math.sin(ageRef.current * freq + seed) * 0.018 * decay
      const wobbleZ = Math.cos(throwData.angle) * drift + Math.cos(ageRef.current * freq * 0.7 + seed * 1.4) * 0.018 * decay
      const tiltX = throwData.pitch * decay + Math.sin(ageRef.current * freq * 0.9 + seed * 2.1) * 0.25 * decay
      const tiltZ = throwData.roll * decay + Math.cos(ageRef.current * freq * 1.1 + seed * 0.8) * 0.22 * decay

      groupRef.current.position.set(p.x + wobbleX, start[1] + hopY, p.z + wobbleZ)
      groupRef.current.rotation.set(tiltX, controlYaw, tiltZ)

      // 연기: 충전 초반엔 얇게, 끝으로 갈수록 뭉게뭉게
      if (smokeRef.current) {
        setLiveOpacity(smokeRef.current, chargeT * (0.58 + Math.sin(ageRef.current * 12) * 0.10))
        smokeRef.current.scale.set(
          composeStudioPartScale(smokeRef.current, 'x', 1, 0.38 + chargeT * 1.4),
          composeStudioPartScale(smokeRef.current, 'y', 1, 1.0 + chargeT * 3.0),
          composeStudioPartScale(smokeRef.current, 'z', 1, 0.38 + chargeT * 1.4),
        )
      }
      // 화염: 충전이 쌓일수록 점점 밝아짐
      if (flameRef.current) {
        const flameScale = 0.06 + chargeT * 0.20
        flameRef.current.scale.set(
          composeStudioPartScale(flameRef.current, 'x', 1, flameScale),
          composeStudioPartScale(flameRef.current, 'y', 1, flameScale),
          composeStudioPartScale(flameRef.current, 'z', 1, flameScale),
        )
        setLiveOpacity(flameOuterRef.current, 0.06 + chargeT * 0.22)
        setLiveOpacity(flameCoreRef.current, 0.08 + chargeT * 0.25)
      }
      speedRef.current = 0
      return
    }

    // ── 비행 단계: 충전 완료 후 가속 ──────────────────────────────────
    speedRef.current = Math.min(7.5, speedRef.current + 4.75 * delta)

    const dist = Math.hypot(dx, dz)
    if (dist < 0.28) {
      explodedRef.current = true
      onExplode(id, { x: target.x, z: target.z, radius, damage })
      return
    }

    const nx = dx / dist
    const nz = dz / dist
    p.x += nx * speedRef.current * delta
    p.z += nz * speedRef.current * delta

    groupRef.current.position.set(p.x, start[1], p.z)
    groupRef.current.rotation.set(0, Math.atan2(nx, nz), 0)

    const t = speedRef.current / 7.5
    const pulse = 0.82 + Math.sin(ageRef.current * 28) * 0.18

    if (flameRef.current) {
      const flameScale = pulse * (0.18 + t * 0.60)
      flameRef.current.scale.set(
        composeStudioPartScale(flameRef.current, 'x', 1, flameScale),
        composeStudioPartScale(flameRef.current, 'y', 1, flameScale),
        composeStudioPartScale(flameRef.current, 'z', 1, flameScale),
      )
      setLiveOpacity(flameOuterRef.current, 0.18 + t * 0.37)
      setLiveOpacity(flameCoreRef.current, 0.22 + t * 0.43)
    }

    if (smokeRef.current) {
      const smokeT = 1 - t
      setLiveOpacity(smokeRef.current, smokeT * (0.50 + Math.sin(ageRef.current * 9) * 0.08))
      smokeRef.current.scale.set(
        composeStudioPartScale(smokeRef.current, 'x', 1, pulse * (0.55 + smokeT * 0.9)),
        composeStudioPartScale(smokeRef.current, 'y', 1, 1 + smokeT * 2.2),
        composeStudioPartScale(smokeRef.current, 'z', 1, pulse * (0.55 + smokeT * 0.9)),
      )
    }
  })

  return (
    <group ref={groupRef} position={start}>
      <StudioTunedGroup itemId="weapon-guided-missile">
        <MissileBody />
        {/* 발사 직후 연기 구름 — 꼬리 뒤쪽 */}
        <mesh ref={smokeRef} renderOrder={3} material={smokeMat} position={[0, 0, -0.58]} rotation={[Math.PI / 2, 0, 0]} geometry={getWeaponGeo('cylinder', 0.05, 0.09, 0.42, 8)} />
        {/* 배기 화염 */}
        <group ref={flameRef} position={[0, 0, -0.36]}>
          <mesh ref={flameOuterRef} renderOrder={4} material={flameMat} rotation={[Math.PI / 2, 0, 0]} geometry={getWeaponGeo('cone', 0.038, 0.20, 8)} />
          <mesh ref={flameCoreRef} renderOrder={5} material={flameCoreMat} rotation={[Math.PI / 2, 0, 0]} scale={[0.52, 0.58, 0.52]} geometry={getWeaponGeo('cone', 0.038, 0.20, 8)} />
        </group>
      </StudioTunedGroup>
    </group>
  )
}

// 폭발 연출 — 주황 disc + 노랑 ring 2단
function MissileExplosion({ id, x, z, radius, onDone }) {
  const meshRef = useRef(null)
  const ringRef = useRef(null)
  const ageRef  = useRef(0)

  // 화면 연출만 한다(나이에 비례한 크기·투명도) — 렌더 프레임당 한 번, 같은 누적 시간.
  usePlayingVisualFrame((_, delta) => {
    ageRef.current += delta
    const t = Math.min(1, ageRef.current / 0.40)
    if (meshRef.current) {
      meshRef.current.scale.setScalar(0.15 + radius * 2.2 * t)
      meshRef.current.material.opacity = 0.44 * (1 - t)
    }
    if (ringRef.current) {
      ringRef.current.scale.setScalar(0.1 + radius * 2.8 * t)
      ringRef.current.material.opacity = 0.28 * (1 - t)
    }
    if (t >= 1) onDone(id)
  })

  return (
    <>
      <mesh ref={meshRef} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.07, z]} renderOrder={4} geometry={getWeaponGeo('circle', 0.5, 48)}>
        <meshBasicMaterial color={0x4fc3ff} transparent opacity={0.44} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.09, z]} renderOrder={5} geometry={getWeaponGeo('ring', 0.3, 0.55, 48)}>
        <meshBasicMaterial color={0xd6f6ff} transparent opacity={0.28} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </>
  )
}

export function GuidedMissile() {
  const [missiles, setMissiles]     = useState([])
  const [explosions, setExplosions] = useState([])
  const activeMissilesRef           = useRef([])
  const lastFireRef                 = useRef(0)
  const phase   = useGameStore((s) => s.phase)
  const weapons = useGameStore((s) => s.weapons)

  // A replacement card can drop the weapon while a missile is in the air. Rendering null unmounts it
  // without onExplode, so the entry used to stay in the list and re-acquiring the weapon relaunched it
  // from its old throw point (same bug class as balanceqa F1 for onigiri/miniRosari).
  const active = !!weapons.guidedMissile?.active
  useEffect(() => {
    if (active) return
    activeMissilesRef.current = []
    setMissiles([])
    setExplosions([])
  }, [active])

  const removeExplosion = useCallback((id) => {
    setExplosions((prev) => prev.filter((e) => e.id !== id))
  }, [])

  const onExplode = useCallback((id, blast) => {
    activeMissilesRef.current = activeMissilesRef.current.filter((m) => m.id !== id)
    setMissiles([...activeMissilesRef.current])

    emitSfx({ id: 'missileHit', volume: 0.70 })
    applyRadialDamage({
      x: blast.x, z: blast.z, radius: blast.radius, damage: blast.damage,
      knockback: 3.2, knockbackMs: 120, deathStyleOverride: 'shatter5',
      canCrit: false, damageType: 'explosive', attackTags: ['radial', 'explosive', 'missile'],
    })

    setExplosions((prev) => [...prev, { id, x: blast.x, z: blast.z, radius: blast.radius }])
    // Terry 2026-11-15 pick: AD_FX hand-drawn hearts burst out on top of the existing explosion.
    spawnVfxBurst(VFX_BURST.HEART_BURST, blast.x, 0, blast.z, blast.radius)
  }, [])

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
      return {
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
      }
    })
    activeMissilesRef.current = [...activeMissilesRef.current, ...newBatch]
    setMissiles([...activeMissilesRef.current])
  })

  if (!weapons.guidedMissile?.active) return null

  return (
    <>
      {missiles.map((m) => (
        <MissileProjectile key={m.id} {...m} onExplode={onExplode} />
      ))}
      {explosions.map((e) => (
        <MissileExplosion key={e.id} {...e} onDone={removeExplosion} />
      ))}
    </>
  )
}

// 진입 예열(lib/runtimePrewarm.js, 2026-12-20 일반성 규칙): 미사일 불꽃·연기(투명 앞면)와 폭발 원·고리(투명 양면)는 미사일마다 만들고 dispose한다.
// 무기 풀(stageRunProfile.weaponIds)에 이 무기가 있는 스테이지면 같은 키의 숨긴 스텁을 진입 때 붙여 둔다.
registerPrewarm({
  key: 'weapon-fx:Missile.jsx',
  when: { weapons: ['guidedMissile'] },
  create: () => createMaterialStubs('missile-fx', [
    () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
    () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  ]),
  source: 'components/Weapons/Missile.jsx',
})
