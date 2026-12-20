import { useRef, useState, useCallback, useEffect } from 'react'
import { usePlayingFrame, usePlayingVisualFrame } from '../../lib/usePlayingFrame.js'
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

// 플라스크는 발사마다 마운트된다. 재질·지오메트리는 모듈 싱글턴으로 모든 발사가 공유한다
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

function FlaskProjectile({ id, start, target, radius, damage, zoneRadius, zoneDurationMs, zoneTickDamage, critChance, critMultiplier, onExplode }) {
  const groupRef = useRef(null)
  const ageRef = useRef(0)
  const explodedRef = useRef(false)
  const posRef = useRef(new THREE.Vector3(start[0], start[1], start[2]))

  usePlayingFrame((_, delta) => {
    if (!groupRef.current) return
    if (explodedRef.current) return
    ageRef.current += delta
    const t = Math.min(1, ageRef.current / FLASK_FLIGHT_DURATION)
    const ease = 1 - Math.pow(1 - t, 2)

    posRef.current.x = THREE.MathUtils.lerp(start[0], target.x, ease)
    posRef.current.z = THREE.MathUtils.lerp(start[2], target.z, ease)
    posRef.current.y = start[1] + Math.sin(t * Math.PI) * 1.55 - t * 0.25
    groupRef.current.position.copy(posRef.current)
    groupRef.current.rotation.x += delta * 5.2
    groupRef.current.rotation.y += delta * 7.4
    groupRef.current.rotation.z -= delta * 6.6

    if (t >= 1) {
      explodedRef.current = true
      onExplode(id, { x: target.x, z: target.z, radius, damage, zoneRadius, zoneDurationMs, zoneTickDamage, critChance, critMultiplier })
      return
    }
  })

  return (
    <group ref={groupRef} position={start}>
      <FlaskModel />
    </group>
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

function ChemicalZone({ id, x, z, radius, durationMs, tickDamage, critChance, critMultiplier, wallOverlay = false, onDone }) {
  const ageRef = useRef(0)
  const tickTimerRef = useRef(0)
  const doneRef = useRef(false)
  const poolRef = useRef(null)
  const coreRef = useRef(null)
  const poolOverlayRef = useRef(null)
  const coreOverlayRef = useRef(null)

  usePlayingFrame((_, delta) => {
    if (doneRef.current) return
    ageRef.current += delta
    const ageMs = ageRef.current * 1000

    if (ageMs >= durationMs) {
      doneRef.current = true
      onDone(id)
      return
    }

    // 1초마다 웅덩이 위 좀비 전원에게 틱 데미지 (넉백 없음 — 지속 피해 존)
    tickTimerRef.current += delta * 1000
    if (tickTimerRef.current >= ZONE_TICK_MS) {
      tickTimerRef.current -= ZONE_TICK_MS
      const hitCount = applyRadialDamage({ x, z, radius, damage: tickDamage, knockback: 0, knockbackMs: 0, critChance, critMultiplier, weaponKey: 'scienceFlask' })
      if (hitCount > 0) emitSfx({ id: 'flaskTick', volume: 0.18 })
    }

    // 표면 일렁임 + 종료 직전 페이드아웃
    const remainSec = durationMs / 1000 - ageRef.current
    const fade = Math.min(1, remainSec / ZONE_FADE_SEC)
    const wobble = 1 + Math.sin(ageRef.current * 3.1) * 0.025
    if (poolRef.current) {
      poolRef.current.scale.setScalar(radius * wobble)
      poolRef.current.material.opacity = 0.46 * fade
    }
    if (coreRef.current) {
      coreRef.current.scale.setScalar(radius * 0.62 * (2 - wobble))
      coreRef.current.material.opacity = 0.5 * fade
    }
    if (poolOverlayRef.current) poolOverlayRef.current.material.opacity = 0.46 * fade
    if (coreOverlayRef.current) coreOverlayRef.current.material.opacity = 0.5 * fade
  })

  return (
    <group position={[x, 0, z]}>
      {/* 웅덩이 본체 — 산성 그린 반투명 원판 */}
      <mesh ref={poolRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, FLASK_ZONE_POOL_Y, 0]} renderOrder={1} geometry={getWeaponGeo('circle', 1, 40)}>
        <meshBasicMaterial color={0x46c81e} transparent opacity={0.46} depthWrite={false} side={THREE.DoubleSide} {...FLASK_ZONE_POLYGON_OFFSET} />
        {wallOverlay && (
          <mesh ref={poolOverlayRef} name="flask-zone-pool-wall-overlay" renderOrder={WALL_PUDDLE_OVERLAY_RENDER_ORDER.pool} geometry={getWeaponGeo('circle', 1, 40)}>
            <meshBasicMaterial color={0x46c81e} opacity={0.46} side={THREE.DoubleSide} {...FLASK_WALL_OVERLAY_PROPS} />
          </mesh>
        )}
      </mesh>
      {/* 중심 발광 코어 — 더 밝은 라임 */}
      <mesh ref={coreRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, FLASK_ZONE_CORE_Y, 0]} renderOrder={2} geometry={getWeaponGeo('circle', 1, 32)}>
        <meshBasicMaterial color={0x86ff4f} transparent opacity={0.5} depthWrite={false} side={THREE.DoubleSide} {...FLASK_ZONE_POLYGON_OFFSET} />
        {wallOverlay && (
          <mesh ref={coreOverlayRef} name="flask-zone-core-wall-overlay" renderOrder={WALL_PUDDLE_OVERLAY_RENDER_ORDER.core} geometry={getWeaponGeo('circle', 1, 32)}>
            <meshBasicMaterial color={0x86ff4f} opacity={0.5} side={THREE.DoubleSide} {...FLASK_WALL_OVERLAY_PROPS} />
          </mesh>
        )}
      </mesh>
    </group>
  )
}

function FlaskExplosion({ id, x, z, radius, onDone }) {
  const meshRef = useRef(null)
  const ageRef = useRef(0)

  // 화면 연출만 한다(나이에 비례한 크기·투명도) — 렌더 프레임당 한 번, 같은 누적 시간.
  usePlayingVisualFrame((_, delta) => {
    ageRef.current += delta
    const t = Math.min(1, ageRef.current / 0.36)
    if (meshRef.current) {
      meshRef.current.scale.setScalar(0.2 + radius * 2 * t)
      meshRef.current.material.opacity = 0.38 * (1 - t)
    }
    if (t >= 1) onDone(id)
  })

  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.07, z]} renderOrder={4} geometry={getWeaponGeo('circle', 0.5, 48)}>
      <meshBasicMaterial color={0x6dff7a} transparent opacity={0.38} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  )
}

export function ScienceFlaskSplash() {
  const [flasks, setFlasks] = useState([])
  const [explosions, setExplosions] = useState([])
  const [zones, setZones] = useState([])
  const activeFlasksRef = useRef([])
  const lastFireRef = useRef(0)
  const phase = useGameStore((s) => s.phase)
  const weapons = useGameStore((s) => s.weapons)
  const wallOverlay = useGameStore((s) => WALL_PUDDLE_STAGES.includes(s.currentStageId))

  // A replacement card can drop the weapon while a shot is in the air. Rendering null unmounts it
  // without its onExplode/onExpire, so the entry stayed in the list and re-acquiring the weapon
  // relaunched it from its old spot (same bug class as balanceqa F1 for onigiri/miniRosari).
  // Damaging chemical zones are cleared too, otherwise they restart their full 5 s of ticks.
  const active = !!weapons.scienceFlask?.active
  useEffect(() => {
    if (active) return
    activeFlasksRef.current = []
    setFlasks([])
    setExplosions([])
    setZones([])
  }, [active])

  const removeExplosion = useCallback((id) => {
    setExplosions((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const removeZone = useCallback((id) => {
    setZones((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const explode = useCallback((id, blast) => {
    activeFlasksRef.current = activeFlasksRef.current.filter((item) => item.id !== id)
    setFlasks([...activeFlasksRef.current])

    emitSfx({ id: 'flaskHit', volume: 0.65 })
    applyRadialDamage({
      x: blast.x, z: blast.z, radius: blast.radius, damage: blast.damage,
      knockback: 2.8, knockbackMs: 100,
      canCrit: false, damageType: 'explosive', attackTags: ['radial', 'explosive', 'chemical'],
      weaponKey: 'scienceFlask',
    })

    setExplosions((prev) => [...prev, { id, x: blast.x, z: blast.z, radius: blast.radius }])
    // 깨진 자리에 화학 웅덩이 존 생성 (쿨다운 2.8s < 지속 5s+ → 다중 존 허용)
    setZones((prev) => [...prev, {
      id, x: blast.x, z: blast.z,
      radius: blast.zoneRadius, durationMs: blast.zoneDurationMs, tickDamage: blast.zoneTickDamage,
      critChance: blast.critChance, critMultiplier: blast.critMultiplier,
    }])
  }, [])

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

    const next = {
      id: ++_flaskId,
      start: [playerPos.x, playerPos.y + 0.36, playerPos.z],
      target: { x: target.x, z: target.z },
      // 발사 게이트(167줄)와 동일한 폴백을 둬, radius가 undefined여도 폭발 거리 판정이
      // NaN(전 적 타격)이 되지 않게 한다.
      radius: w.radius ?? 1.6,
      damage: w.damage ?? 7.5,
      zoneRadius: w.zoneRadius ?? 1.4,
      zoneDurationMs: w.zoneDurationMs ?? 5000,
      // 카탈로그는 PENCIL_DERIVED_DAMAGE_BASELINE(1.5)을 주입한다 — 폴백 6은 그 4배였다.
      zoneTickDamage: w.zoneTickDamage ?? 1.5,
      critChance: w.critChance,
      critMultiplier: w.critMultiplier,
    }
    activeFlasksRef.current = [next]
    setFlasks([next])
  })

  if (!weapons.scienceFlask?.active) return null

  return (
    <>
      {flasks.map((flask) => (
        <FlaskProjectile key={flask.id} {...flask} onExplode={explode} />
      ))}
      {explosions.map((explosion) => (
        <FlaskExplosion key={explosion.id} {...explosion} onDone={removeExplosion} />
      ))}
      {zones.map((zone) => (
        <ChemicalZone key={zone.id} {...zone} wallOverlay={wallOverlay} onDone={removeZone} />
      ))}
    </>
  )
}

// 진입 예열(lib/runtimePrewarm.js, 2026-12-20 일반성 규칙): 플라스크 웅덩이·벽 덧칠·튐(투명 양면)은 던질 때마다 마운트된다. 유리(투명 툰)는 모델 싱글턴 재질을 그대로 붙인다(버리지 않는다).
// 무기 풀(stageRunProfile.weaponIds)에 이 무기가 있는 스테이지면 같은 키의 숨긴 스텁을 진입 때 붙여 둔다.
registerPrewarm({
  key: 'weapon-fx:Flask.jsx',
  when: { weapons: ['scienceFlask'] },
  create: () => createMaterialStubs('science-flask-fx', [
    () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  ], { shared: [getFlaskAssets().glassMat] }),
  source: 'components/Weapons/Flask.jsx',
})
