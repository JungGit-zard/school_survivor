import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { createMaterialStubs, registerPrewarm } from '../../lib/runtimePrewarm.js'
import { createSlotMaterials } from '../../lib/effectSlotPool.js'
import { getWeaponGeo } from '../../lib/weaponModelCache.js'
import { enemyBodies, screenBounds } from '../../lib/refs.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import { inflateScale, getCachedBoxGeo, getCachedCylinderGeo, getCachedToonMat, getSharedOutlineMat } from '../../lib/toon.js'
import { scaleEffectVisual } from '../../lib/effectVisualScale.js'
import {
  CRASH_FALL_MS,
  ZOMLON_SPAWN_DELAY_MS,
  getCrashPose,
  getCrashPhase,
  consumeCrashImpactEnd,
  refreshCrashLandingEnd,
  pickEscapeDirection,
  getZomlonPosition,
  isEscapeDone,
  runOverZombiesWithZomlon,
} from '../../lib/starlinkCrash.js'
import StudioTunedGroup, { composeStudioPartPosition, composeStudioPartRotation, composeStudioPartScale } from '../StudioTunedGroup.jsx'

const ZOMLON_ESCAPE_SCALE = 0.5
const SATELLITE_CRASH_PIVOT_Y = 0.34

// 고장난 스타링크 — 추락 연출 전용 비주얼.
// 30회 발사 후 위성 본체가 지면에 추락·폭발하고, 폭발에서 좀론비스크가 튀어나와
// 화면 밖으로 도망간다. 도주 중 부딪힌 일반 좀비는 즉사(보스 제외, runOverZombiesWithZomlon).

// ── 팔레트 ──────────────────────────────────────────────────────────────────
// 위성: 흰-회색 4단계 + 파랑 2 + 노랑 1 (+ 스파크 블루 액센트)
const SAT = {
  dish: 0xe8e8e8,
  dishRim: 0xb8b8b8,
  bodyTop: 0x9a9a9a,
  bodyBottom: 0x6a6a6a,
  crack: 0x4c5054,
  hub: 0xf0c020,
  dot: 0xf0c020,
  windowBlue: 0x4a78c8,
  panelFrame: 0x4a4a4a,
  panelBase: 0x2a4a9a,
  panelCell: 0x4a78c8,
  spark: 0x39c1ff,
}

// 좀론비스크: 살구 피부 + 짙은 갈색 헤어 + 올블랙 수트 + 흰 X 로고
const ZOM = {
  skin: 0xf0c8a0,
  hair: 0x4a3320,
  eye: 0x101010,
  tee: 0x181818,
  jacket: 0x070707,
  pants: 0x121212,
  shoe: 0x060606,
  logo: 0xf4f4f4,
}

// ── 공용 블록/실린더 (툰 머티리얼 + 인버티드 헐 아웃라인) ────────────────────
function SBox({ size, position, rotation, color, emissive = 0.1, outlineScale = 1.08 }) {
  const geo = getCachedBoxGeo(...size)
  const os = inflateScale(outlineScale)
  return (
    <group position={position} rotation={rotation}>
      <mesh renderOrder={1} geometry={geo} material={getSharedOutlineMat()} scale={[os, os, os]} />
      <mesh renderOrder={2} geometry={geo} material={getCachedToonMat(color, emissive)} />
    </group>
  )
}

function SCyl({ args, position, rotation, color, emissive = 0.1, outlineScale = 1.08 }) {
  const geo = getCachedCylinderGeo(...args)
  const os = inflateScale(outlineScale)
  return (
    <group position={position} rotation={rotation}>
      <mesh renderOrder={1} geometry={geo} material={getSharedOutlineMat()} scale={[os, os, os]} />
      <mesh renderOrder={2} geometry={geo} material={getCachedToonMat(color, emissive)} />
    </group>
  )
}

// 태양광 패널 1장: 어두운 프레임 + 파란 바탕 + 3×2 셀 그리드
function SolarPanel({ position }) {
  const cells = []
  for (let cx = 0; cx < 3; cx++) {
    for (let cz = 0; cz < 2; cz++) {
      cells.push(
        <SBox
          key={`${cx}-${cz}`}
          size={[0.185, 0.02, 0.15]}
          position={[(cx - 1) * 0.215, 0.032, (cz - 0.5) * 0.175]}
          color={SAT.panelCell}
          emissive={0.16}
          outlineScale={1.0}
        />,
      )
    }
  }
  return (
    <group position={position}>
      <SBox size={[0.72, 0.04, 0.42]} position={[0, 0, 0]} color={SAT.panelFrame} emissive={0.05} outlineScale={1.05} />
      <SBox size={[0.68, 0.025, 0.38]} position={[0, 0.025, 0]} color={SAT.panelBase} emissive={0.1} outlineScale={1.0} />
      {cells}
    </group>
  )
}

// 마스트 끝 파란 전기 스파크 — 플랫 번개 도형이 깜빡이며 회전
function MastSparks() {
  const groupRef = useRef(null)
  const matA = useMemo(
    () => new THREE.MeshBasicMaterial({ color: SAT.spark, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }),
    [],
  )
  const matB = useMemo(
    () => new THREE.MeshBasicMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }),
    [],
  )

  useFrame(({ clock }) => {
    const g = groupRef.current
    if (!g) return
    const t = clock.elapsedTime
    g.rotation.y = composeStudioPartRotation(g, 'y', 0, t * 5.2)
    // 불규칙 깜빡임 (고장난 느낌)
    const flickerA = Math.sin(t * 21) > -0.35 ? 1 : 0.12
    const flickerB = Math.sin(t * 17 + 1.7) > -0.2 ? 1 : 0.1
    matA.opacity = 0.95 * flickerA
    matB.opacity = 0.9 * flickerB
  })

  // 번개 느낌: 지그재그를 이루는 가는 박스 조각들
  return (
    <group ref={groupRef}>
      <mesh material={matA} position={[0.07, 0.05, 0]} rotation={[0, 0, 0.7]}>
        <boxGeometry args={[0.028, 0.16, 0.012]} />
      </mesh>
      <mesh material={matA} position={[0.13, -0.05, 0]} rotation={[0, 0, -0.6]}>
        <boxGeometry args={[0.024, 0.13, 0.012]} />
      </mesh>
      <mesh material={matB} position={[-0.08, 0.02, 0.05]} rotation={[0.4, 0.8, 0.5]}>
        <boxGeometry args={[0.024, 0.15, 0.012]} />
      </mesh>
      <mesh material={matB} position={[-0.05, -0.07, -0.06]} rotation={[-0.3, -0.5, -0.7]}>
        <boxGeometry args={[0.02, 0.11, 0.012]} />
      </mesh>
    </group>
  )
}

// ── 스타링크 위성 모델 (원화 1 번역) ─────────────────────────────────────────
export function StarlinkSatelliteModel({ studioItemId = 'weapon-starlink-satellite' }) {
  return (
    <StudioTunedGroup itemId={studioItemId}>
      <group>
      {/* 본체: 원기둥 2단 */}
      <SCyl args={[0.22, 0.22, 0.22, 14]} position={[0, 0.11, 0]} color={SAT.bodyTop} emissive={0.08} />
      <SCyl args={[0.185, 0.185, 0.2, 14]} position={[0, -0.1, 0]} color={SAT.bodyBottom} emissive={0.06} />
      {/* 정면 노란 점 3개 */}
      <SBox size={[0.05, 0.05, 0.03]} position={[-0.09, 0.12, 0.215]} color={SAT.dot} emissive={0.3} outlineScale={1.0} />
      <SBox size={[0.05, 0.05, 0.03]} position={[0, 0.12, 0.225]} color={SAT.dot} emissive={0.3} outlineScale={1.0} />
      <SBox size={[0.05, 0.05, 0.03]} position={[0.09, 0.12, 0.215]} color={SAT.dot} emissive={0.3} outlineScale={1.0} />
      {/* 옆면 파란 창 패널 */}
      <SBox size={[0.03, 0.11, 0.15]} position={[-0.215, 0.1, 0]} color={SAT.windowBlue} emissive={0.22} outlineScale={1.0} />

      {/* 접시: 테두리 링 + 밝은 원반 (위로 살짝 오목한 얕은 볼) */}
      <SCyl args={[0.58, 0.52, 0.05, 18]} position={[0, 0.26, 0]} color={SAT.dishRim} emissive={0.06} outlineScale={1.04} />
      <SCyl args={[0.5, 0.56, 0.06, 18]} position={[0, 0.315, 0]} color={SAT.dish} emissive={0.1} outlineScale={1.03} />
      {/* 접시 표면 균열 라인 2-3개 */}
      <SBox size={[0.44, 0.012, 0.03]} position={[0.12, 0.35, 0.1]} rotation={[0, 0.55, 0]} color={SAT.crack} emissive={0.02} outlineScale={1.0} />
      <SBox size={[0.34, 0.012, 0.026]} position={[-0.14, 0.35, -0.06]} rotation={[0, -0.8, 0]} color={SAT.crack} emissive={0.02} outlineScale={1.0} />
      <SBox size={[0.2, 0.012, 0.022]} position={[0.03, 0.35, -0.24]} rotation={[0, 0.25, 0]} color={SAT.crack} emissive={0.02} outlineScale={1.0} />
      {/* 접시 중앙 허브 (노랑 낮은 원기둥) */}
      <SCyl args={[0.11, 0.11, 0.09, 12]} position={[0, 0.38, 0]} color={SAT.hub} emissive={0.25} outlineScale={1.05} />

      {/* 마스트 + 끝 전기 스파크 */}
      <SCyl args={[0.035, 0.045, 0.5, 8]} position={[0, 0.66, 0]} color={SAT.bodyTop} emissive={0.06} outlineScale={1.1} />
      <group position={[0, 0.95, 0]}>
        <MastSparks />
      </group>

      {/* 태양광 패널 2장 (본체 좌우 연결대 + 패널) */}
      <SBox size={[0.18, 0.045, 0.05]} position={[-0.31, 0.05, 0]} color={SAT.panelFrame} emissive={0.04} outlineScale={1.05} />
      <SBox size={[0.18, 0.045, 0.05]} position={[0.31, 0.05, 0]} color={SAT.panelFrame} emissive={0.04} outlineScale={1.05} />
      <SolarPanel position={[-0.76, 0.05, 0]} />
      <SolarPanel position={[0.76, 0.05, 0]} />
      </group>
    </StudioTunedGroup>
  )
}

// ── 좀론비스크 (원화 2 번역: 블록 미니피겨) ──────────────────────────────────
// running=true면 달리기 애니메이션(팔다리 스윙 + 앞 기울임).
export function ZomlonbiskModel({ running = true }) {
  const parts = useRef({})
  const reg = (key) => (el) => {
    if (el) parts.current[key] = el
  }

  useFrame(({ clock }) => {
    const p = parts.current
    if (!p.legL) return
    if (!running) {
      p.legL.rotation.x = composeStudioPartRotation(p.legL, 'x', 0, 0)
      p.legR.rotation.x = composeStudioPartRotation(p.legR, 'x', 0, 0)
      p.armL.rotation.x = composeStudioPartRotation(p.armL, 'x', 0, 0)
      p.armR.rotation.x = composeStudioPartRotation(p.armR, 'x', 0, 0)
      if (p.root) p.root.rotation.x = composeStudioPartRotation(p.root, 'x', 0, 0)
      return
    }
    const t = clock.elapsedTime
    const sw = Math.sin(t * 11.5) * 0.75
    p.legL.rotation.x = composeStudioPartRotation(p.legL, 'x', 0, sw)
    p.legR.rotation.x = composeStudioPartRotation(p.legR, 'x', 0, -sw)
    p.armL.rotation.x = composeStudioPartRotation(p.armL, 'x', 0, -sw * 0.9)
    p.armR.rotation.x = composeStudioPartRotation(p.armR, 'x', 0, sw * 0.9)
    if (p.root) {
      p.root.rotation.x = composeStudioPartRotation(p.root, 'x', 0, 0.24)  // 필사적으로 앞으로 기울여 달림
      p.root.position.y = composeStudioPartPosition(p.root, 'y', 0, Math.abs(Math.sin(t * 11.5)) * 0.05)
    }
    if (p.head) p.head.rotation.z = composeStudioPartRotation(p.head, 'z', 0, Math.sin(t * 6) * 0.08)
  })

  return (
    <StudioTunedGroup itemId="actor-zomlonbisk">
      <group ref={reg('root')}>
      {/* ── 머리 ── */}
      <group ref={reg('head')} position={[0, 0.84, 0]}>
        <SBox size={[0.5, 0.46, 0.44]} position={[0, 0, 0]} color={ZOM.skin} emissive={0.09} outlineScale={1.08} />
        {/* 옆가르마 헤어: 위(가르마 사선) + 뒤 + 오른쪽 옆 블록 */}
        <SBox size={[0.54, 0.15, 0.48]} position={[0.01, 0.26, -0.01]} rotation={[0, 0, -0.09]} color={ZOM.hair} emissive={0.04} outlineScale={1.05} />
        <SBox size={[0.46, 0.13, 0.2]} position={[-0.05, 0.21, 0.16]} rotation={[0.08, 0, -0.09]} color={ZOM.hair} emissive={0.04} outlineScale={1.0} />
        <SBox size={[0.52, 0.3, 0.1]} position={[0, 0.08, -0.2]} color={ZOM.hair} emissive={0.04} outlineScale={1.0} />
        <SBox size={[0.09, 0.24, 0.4]} position={[0.24, 0.12, -0.02]} color={ZOM.hair} emissive={0.04} outlineScale={1.0} />
        {/* 굵은 눈썹 */}
        <SBox size={[0.13, 0.04, 0.03]} position={[-0.12, 0.09, 0.225]} rotation={[0, 0, 0.12]} color={ZOM.hair} emissive={0.04} outlineScale={1.0} />
        <SBox size={[0.13, 0.04, 0.03]} position={[0.12, 0.09, 0.225]} rotation={[0, 0, -0.12]} color={ZOM.hair} emissive={0.04} outlineScale={1.0} />
        {/* 작은 검정 눈 */}
        <SBox size={[0.06, 0.06, 0.03]} position={[-0.12, 0.0, 0.225]} color={ZOM.eye} emissive={0.02} outlineScale={1.0} />
        <SBox size={[0.06, 0.06, 0.03]} position={[0.12, 0.0, 0.225]} color={ZOM.eye} emissive={0.02} outlineScale={1.0} />
      </group>

      {/* ── 몸통: 검정 티셔츠 + 열린 재킷 패널 + 흰 X 로고 ── */}
      <group ref={reg('body')} position={[0, 0.3, 0]}>
        <SBox size={[0.5, 0.56, 0.34]} position={[0, 0, 0]} color={ZOM.tee} emissive={0.06} outlineScale={1.09} />
        {/* 열린 수트 재킷: 좌우 패널이 앞으로 살짝 돌출 */}
        <SBox size={[0.17, 0.58, 0.4]} position={[-0.19, -0.01, 0.02]} rotation={[0, 0.08, 0]} color={ZOM.jacket} emissive={0.04} outlineScale={1.04} />
        <SBox size={[0.17, 0.58, 0.4]} position={[0.19, -0.01, 0.02]} rotation={[0, -0.08, 0]} color={ZOM.jacket} emissive={0.04} outlineScale={1.04} />
        {/* 가슴 중앙 흰색 X 로고 (얇은 박스 2개 45° 교차) */}
        <SBox size={[0.2, 0.045, 0.02]} position={[0, 0.1, 0.185]} rotation={[0, 0, Math.PI / 4]} color={ZOM.logo} emissive={0.18} outlineScale={1.0} />
        <SBox size={[0.2, 0.045, 0.02]} position={[0, 0.1, 0.185]} rotation={[0, 0, -Math.PI / 4]} color={ZOM.logo} emissive={0.18} outlineScale={1.0} />
      </group>

      {/* ── 팔 (어깨 pivot) ── */}
      <group ref={reg('armL')} position={[-0.35, 0.52, 0]}>
        <SBox size={[0.17, 0.44, 0.17]} position={[0, -0.22, 0]} color={ZOM.jacket} emissive={0.04} outlineScale={1.05} />
        <SBox size={[0.15, 0.13, 0.15]} position={[0, -0.48, 0]} color={ZOM.skin} emissive={0.08} outlineScale={1.03} />
      </group>
      <group ref={reg('armR')} position={[0.35, 0.52, 0]}>
        <SBox size={[0.17, 0.44, 0.17]} position={[0, -0.22, 0]} color={ZOM.jacket} emissive={0.04} outlineScale={1.05} />
        <SBox size={[0.15, 0.13, 0.15]} position={[0, -0.48, 0]} color={ZOM.skin} emissive={0.08} outlineScale={1.03} />
      </group>

      {/* ── 다리 (힙 pivot) + 검정 신발 ── */}
      <group ref={reg('legL')} position={[-0.13, 0.02, 0]}>
        <SBox size={[0.19, 0.46, 0.22]} position={[0, -0.23, 0]} color={ZOM.pants} emissive={0.05} outlineScale={1.06} />
        <SBox size={[0.21, 0.11, 0.3]} position={[0, -0.51, 0.04]} color={ZOM.shoe} emissive={0.03} outlineScale={1.03} />
      </group>
      <group ref={reg('legR')} position={[0.13, 0.02, 0]}>
        <SBox size={[0.19, 0.46, 0.22]} position={[0, -0.23, 0]} color={ZOM.pants} emissive={0.05} outlineScale={1.06} />
        <SBox size={[0.21, 0.11, 0.3]} position={[0, -0.51, 0.04]} color={ZOM.shoe} emissive={0.03} outlineScale={1.03} />
      </group>
      </group>
    </StudioTunedGroup>
  )
}

// ── 추락 폭발 이펙트 (데미지 없음, 순수 비주얼) ──────────────────────────────
// Studio 재질 튜닝은 메시 재질을 복제본으로 교체한다. 원본 재질이 아니라 지금 메시에 붙은 재질에
// 투명도를 써야 튜닝 후에도 폭발이 사라진다.
function setLiveOpacity(mesh, opacity) {
  const material = mesh?.material
  if (material) material.opacity = opacity
}

// 폭발 재질 5종(코어·화염·노란 링·청백 링·기둥). 예전 JSX 재질과 같은 값(초기 투명도 = t 0일 때 값).
const CRASH_EXPLOSION_MATERIAL_MAKERS = [
  () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }), // 백색 코어 플래시
  () => new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }), // 주황 화염 플래시
  () => new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }),  // 노란 확산 링
  () => new THREE.MeshBasicMaterial({ color: 0x88ddff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }),  // 청백 외곽 링
  () => new THREE.MeshBasicMaterial({ color: 0xffc46a, transparent: true, opacity: 0.7, depthWrite: false }),                          // 섬광 기둥
]

// 예전에는 t가 바뀔 때마다(=매 고정 스텝 리렌더) 원·기둥 지오메트리를 새 반지름으로 다시 만들었다.
// 지금은 t 0의 지오메트리 하나를 공유하고 같은 비율만큼 메시 배율을 곱한다(원·원기둥 정점은 반지름에 정비례 → 같은 모양).
// 배율은 Studio 파츠 배율 위에 곱한다(composeStudioPartScale: base × 스튜디오 × 애니메이션).
const CRASH_CORE_R0 = 0.7
const CRASH_FIRE_R0 = 1.35
const CRASH_YELLOW_RING_REST = 0.6   // ringScale(t 0)
const CRASH_BLUE_RING_REST = 0.9     // ringScale(t 0) × 1.5

function CrashExplosionTree({ refs, materials, x = 0, z = 0 }) {
  const [coreMat, fireMat, yellowMat, blueMat, pillarMat] = materials
  return (
    <StudioTunedGroup itemId="weapon-starlink-crash-impact">
    <group ref={(node) => { refs.group = node }} position={[x, 0, z]}>
      {/* 백색 코어 플래시 */}
      <mesh ref={(node) => { refs.coreFlash = node }} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]} renderOrder={6} material={coreMat} geometry={getWeaponGeo('circle', scaleEffectVisual(CRASH_CORE_R0), 32)} />
      {/* 주황 화염 플래시 */}
      <mesh ref={(node) => { refs.fireFlash = node }} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} renderOrder={5} material={fireMat} geometry={getWeaponGeo('circle', scaleEffectVisual(CRASH_FIRE_R0), 32)} />
      {/* 노란 확산 링 */}
      <mesh ref={(node) => { refs.yellowRing = node }} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, 0]} scale={[CRASH_YELLOW_RING_REST, CRASH_YELLOW_RING_REST, 1]} renderOrder={4} material={yellowMat} geometry={getWeaponGeo('ring', scaleEffectVisual(0.85), scaleEffectVisual(1.1), 32)} />
      {/* 청백 외곽 링 (스타링크 전기 느낌 잔향) */}
      <mesh ref={(node) => { refs.blueRing = node }} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]} scale={[CRASH_BLUE_RING_REST, CRASH_BLUE_RING_REST, 1]} renderOrder={3} material={blueMat} geometry={getWeaponGeo('ring', scaleEffectVisual(0.9), scaleEffectVisual(1.12), 32)} />
      {/* 솟는 섬광 기둥 (짧게, t < 0.45에서만 보인다) */}
      <mesh ref={(node) => { refs.pillar = node }} position={[0, 1.1, 0]} material={pillarMat} geometry={getWeaponGeo('cylinder', 0.3, 0.55, 2.2, 10)} />
    </group>
    </StudioTunedGroup>
  )
}

function setPartScale(mesh, base, x, y, z) {
  if (!mesh) return
  mesh.scale.set(
    composeStudioPartScale(mesh, 'x', base, x),
    composeStudioPartScale(mesh, 'y', base, y),
    composeStudioPartScale(mesh, 'z', 1, z),
  )
}

// 예전 CrashExplosionVisual의 렌더(t → 투명도·크기)와 layout effect 본문.
function applyCrashExplosionLook(refs, t) {
  const fade = Math.max(0, 1 - t)
  const ringScale = 0.6 + t * 3.4
  setLiveOpacity(refs.coreFlash, fade * 0.95)
  setLiveOpacity(refs.fireFlash, fade * 0.85)
  setLiveOpacity(refs.yellowRing, fade * 0.9)
  setLiveOpacity(refs.blueRing, fade * 0.5)
  const coreScale = (CRASH_CORE_R0 + t * 0.5) / CRASH_CORE_R0
  const fireScale = (CRASH_FIRE_R0 + t * 0.8) / CRASH_FIRE_R0
  setPartScale(refs.coreFlash, 1, coreScale, coreScale, 1)
  setPartScale(refs.fireFlash, 1, fireScale, fireScale, 1)
  setPartScale(refs.yellowRing, CRASH_YELLOW_RING_REST, ringScale / CRASH_YELLOW_RING_REST, ringScale / CRASH_YELLOW_RING_REST, 1)
  setPartScale(refs.blueRing, CRASH_BLUE_RING_REST, (ringScale * 1.5) / CRASH_BLUE_RING_REST, (ringScale * 1.5) / CRASH_BLUE_RING_REST, 1)
  const pillar = refs.pillar
  if (pillar) {
    pillar.visible = t < 0.45
    if (t < 0.45) {
      setLiveOpacity(pillar, (1 - t / 0.45) * 0.7)
      // 원기둥 반지름 0.3·0.55 × (1 - t), 높이 2.2 그대로 → XZ 배율 (1 - t)
      pillar.scale.set(
        composeStudioPartScale(pillar, 'x', 1, 1 - t),
        composeStudioPartScale(pillar, 'y', 1, 1),
        composeStudioPartScale(pillar, 'z', 1, 1 - t),
      )
    }
  }
}

// Studio 미리보기·테스트 페이지용(고정 t). 게임은 아래 추락 슬롯이 같은 트리를 쓴다.
export function CrashExplosionVisual({ x, z, t }) {
  const refsRef = useRef(null)
  if (!refsRef.current) refsRef.current = {}
  const materials = useMemo(() => CRASH_EXPLOSION_MATERIAL_MAKERS.map((make) => make()), [])
  useEffect(() => () => { for (const material of materials) material.dispose() }, [materials])
  const apply = () => applyCrashExplosionLook(refsRef.current, t)
  // StudioTunedGroup(자식)의 튜닝·재질 복제가 끝난 뒤, 첫 페인트 전에 한 번 적용하고, 튜닝이 바뀌어도 다음 프레임에 다시 맞춘다.
  useLayoutEffect(apply)
  useFrame(apply)
  return <CrashExplosionTree refs={refsRef.current} materials={materials} x={x} z={z} />
}

// ── 추락 시퀀스: 낙하 → 폭발 → 좀론비스크 도주 ───────────────────────────────
// 풀(2026-12-21, graphics-methodology 3.2·3.3·3.8). 예전: 추락마다 StarlinkCrashSequence(위성 모델 + 폭발 + 좀론비스크 트리,
// StudioTunedGroup 3개)를 React로 마운트하고, 고정 스텝마다 setState로 다시 렌더했다(폭발 원·기둥 지오메트리도 매번 새로).
// 지금: 무기를 장착할 때 추락 슬롯을 고정 개수만 마운트해 두고, 추락은 평범한 목록 항목(createStarlinkCrashEntry)이
// stepStarlinkCrash(예전 usePlayingFrame 본문 그대로)로 돈다. 그림은 applyStarlinkCrashLook이 ref로 쓴다(리렌더 없음).
// 착지 피해(onImpact)·좀론비스크 치기·소리는 목록 항목에서 돌고 슬롯 유무와 상관없다.
// 슬롯 수: 추락은 발사 15회마다 한 번(쿨다운 ≥ 수 초 × 15)이고 한 번은 길어야 낙하 2.7 s + 0.26 s + 도주 2 s ≈ 5 s → 동시에 1개.
// 개발 치트로 겹치면 가장 오래된 그림을 넘겨받는다(앞 추락의 피해·도주는 그림 없이 끝까지 돈다).
// 쉬는 슬롯(위성·좀론비스크 트리 ≈ 190 노드)은 장면에서 떼어 둔다 — 숨겨도 three.js는 매 프레임 행렬을 갱신하기 때문.
export const STARLINK_CRASH_SLOTS = 1

const crashExplosionMaterials = createSlotMaterials(STARLINK_CRASH_SLOTS, CRASH_EXPLOSION_MATERIAL_MAKERS)

function setCrashSlotRoot(slot, node) {
  const refs = slot.refs
  refs.root = node
  if (!node) return
  if (node.parent) refs.home = node.parent
  if (!slot.live) node.parent?.remove(node)
}

export const StarlinkCrashSlot = memo(function StarlinkCrashSlot({ slot }) {
  const refs = slot.refs
  if (!refs.explosion) refs.explosion = {}
  return (
    <group ref={(node) => setCrashSlotRoot(slot, node)} visible={false}>
      {/* 1) 낙하 중인 위성 */}
      <group ref={(node) => { refs.fall = node }} visible={false}>
        <group ref={(node) => { refs.fallSpin = node }} position={[0, SATELLITE_CRASH_PIVOT_Y, 0]}>
          <group position={[0, -SATELLITE_CRASH_PIVOT_Y, 0]}>
            <StarlinkSatelliteModel studioItemId="weapon-starlink-crash-fall" />
          </group>
        </group>
      </group>
      {/* 2) 착지 후: 폭발 + 좀론비스크 도주 */}
      <group ref={(node) => { refs.landed = node }} visible={false}>
        <group ref={(node) => { refs.explosionRoot = node }} visible={false}>
          <CrashExplosionTree refs={refs.explosion} materials={crashExplosionMaterials.get()[slot.index]} />
        </group>
        <group ref={(node) => { refs.zomlon = node }} visible={false}>
          <ZomlonbiskModel running />
        </group>
      </group>
    </group>
  )
})

export function createStarlinkCrashEntry(crash, bornFrame, onImpact) {
  return {
    kind: 'crash',
    crash,
    bossId: crash.bossId,
    // 착지 전에는 보스를 따라 같은 객체를 갱신한다(예전 endRef).
    end: { x: crash.x, z: crash.z },
    onImpact,
    bornFrame,
    startDelayFrames: 1, // 예전 setCrashes(useState) 커밋 다음 프레임에 마운트됐다
    clock: null,
    visual: null,
    shown: false,
    age: 0,
    escapeDir: null,
    fallSfx: false,
    impacted: false,
    done: false,
  }
}

// 예전 StarlinkCrashSequence의 usePlayingFrame 본문(한 고정 스텝). 첫 착지 스텝에서만 onImpact를 부른다.
export function stepStarlinkCrash(entry, delta, onDone) {
  if (entry.done) return
  entry.age += delta * 1000
  if (!entry.fallSfx) {
    entry.fallSfx = true
    emitSfx({ id: 'starlinkFall' })
  }
  if (!entry.impacted) refreshCrashLandingEnd(entry.end, entry.bossId, enemyBodies)
  const { phase } = getCrashPhase(entry.age)
  const impactEnd = consumeCrashImpactEnd(entry.impacted, phase, entry.end)
  if (impactEnd) {
    entry.impacted = true
    entry.onImpact?.(impactEnd)
  }

  if (phase === 'landed' && !entry.escapeDir) {
    // 착지 순간: 도주 방향 확정 + 충돌음 (기존 등록 사운드 재사용)
    entry.escapeDir = pickEscapeDirection(entry.end.x, entry.end.z, screenBounds)
    emitSfx({ id: 'starlinkExplosion' })
  }

  if (entry.escapeDir) {
    const escapeElapsed = entry.age - CRASH_FALL_MS - ZOMLON_SPAWN_DELAY_MS
    if (escapeElapsed > 0) {
      const pos = getZomlonPosition(entry.end, entry.escapeDir, escapeElapsed)
      if (isEscapeDone(pos, screenBounds, escapeElapsed)) {
        entry.done = true
        onDone(entry)
        return
      }
      runOverZombiesWithZomlon(pos.x, pos.z)
    }
  }
}

/** 빌린 슬롯을 장면에 다시 붙이고 지금 상태(예전 렌더 본문)를 쓴다. */
export function applyStarlinkCrashLook(slot, entry) {
  const refs = slot?.refs
  const root = refs?.root
  if (!root) return
  if (refs.home && root.parent !== refs.home) refs.home.add(root)
  root.visible = true
  entry.shown = true

  const age = entry.age
  const { phase, t } = getCrashPhase(age)
  const end = entry.end

  // 1) 낙하 중인 위성
  if (phase === 'falling') {
    if (refs.landed) refs.landed.visible = false
    if (refs.fall) {
      refs.fall.visible = true
      const pose = getCrashPose(end, t)
      refs.fall.position.set(pose.x, pose.y, pose.z)
      refs.fallSpin?.rotation.set(pose.tilt, pose.spin, pose.tilt * 0.6)
    }
    return
  }

  // 2) 착지 후: 폭발 + 좀론비스크 도주
  if (refs.fall) refs.fall.visible = false
  if (refs.landed) refs.landed.visible = true
  if (refs.explosionRoot) {
    refs.explosionRoot.visible = t < 1
    if (t < 1) {
      const group = refs.explosion.group
      if (group) {
        group.position.set(
          composeStudioPartPosition(group, 'x', 0, end.x),
          composeStudioPartPosition(group, 'y', 0, 0),
          composeStudioPartPosition(group, 'z', 0, end.z),
        )
      }
      applyCrashExplosionLook(refs.explosion, t)
    }
  }
  const dir = entry.escapeDir
  const escapeElapsed = age - CRASH_FALL_MS - ZOMLON_SPAWN_DELAY_MS
  const zomPos = dir && escapeElapsed > 0 ? getZomlonPosition(end, dir, escapeElapsed) : null
  const zomlon = refs.zomlon
  if (!zomlon) return
  zomlon.visible = !!zomPos
  if (!zomPos) return
  const zomFacing = dir ? Math.atan2(dir.x, dir.z) : 0
  // 등장 팝: 폭발에서 튀어나오며 커진다
  const popScale = Math.min(1, Math.max(0.25, escapeElapsed / 220))
  zomlon.position.set(zomPos.x, 0.55 * ZOMLON_ESCAPE_SCALE, zomPos.z)
  zomlon.rotation.set(0, zomFacing, 0)
  zomlon.scale.setScalar(popScale * ZOMLON_ESCAPE_SCALE)
}

/** 추락이 끝난 슬롯을 숨기고 장면에서 뗀다(null-safe). */
export function hideStarlinkCrashSlot(slot) {
  const refs = slot?.refs
  if (!refs?.root) return
  refs.root.visible = false
  if (refs.fall) refs.fall.visible = false
  if (refs.landed) refs.landed.visible = false
  if (refs.explosionRoot) refs.explosionRoot.visible = false
  if (refs.zomlon) refs.zomlon.visible = false
  refs.root.parent?.remove(refs.root)
}

// 진입 예열(lib/runtimePrewarm.js, 2026-12-20 일반성 규칙): 추락 폭발(투명 양면 4 + 투명 앞면 기둥)은 슬롯 재질을 모듈에서 한 번 만들고,
// 위성 스파크(MastSparks, 투명 양면)는 슬롯 마운트(무기 장착) 때 만들어진다 — 둘 다 같은 프로그램 키다.
// 무기 풀(stageRunProfile.weaponIds)에 이 무기가 있는 스테이지면 게임이 쓰는 바로 그 슬롯 재질을 숨긴 스텁에 붙여 진입 때 컴파일한다.
registerPrewarm({
  key: 'weapon-fx:StarlinkSatellite.jsx',
  when: { weapons: ['starlink'] },
  create: () => createMaterialStubs('starlink-satellite-fx', [
    () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  ], { shared: crashExplosionMaterials.all() }),
  source: 'components/Weapons/StarlinkSatellite.jsx',
})
