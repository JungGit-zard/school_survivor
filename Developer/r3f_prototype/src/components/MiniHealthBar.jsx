import { useLayoutEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import StudioTunedGroup from './StudioTunedGroup.jsx'
import { HERO_HEALTH_BAR_STYLE, MINI_HEALTH_BAR_STYLE } from '../lib/miniHealthBarStyle.js'
import { createMaterialStubs, registerPrewarm } from '../lib/runtimePrewarm.js'
import { getWeaponGeo, lazyWeaponAssets } from '../lib/weaponModelCache.js'

function clamp01(value) {
  return Math.max(0, Math.min(1, value))
}

// ── 재질·지오메트리 공유(2026-12-21, graphics-methodology 3.2·3.8) ─────────────────────────────────────────
// 예전: 막대가 마운트될 때마다(특수 좀비·도지·이누콘·로자리) MeshBasicMaterial 4~5개 + 평면 지오메트리 4~5개를 새로 만들었다.
// 지금: 테두리·바탕·채움·흰 테두리(로자리) 재질은 스타일(일반/로자리)마다 모듈에서 한 번 만들어 모든 막대가 같이 쓴다
// (색·투명도·깊이 설정은 예전과 같은 값, Studio 'ui-mini-health-bar' 튜닝은 공유 재질에 같은 값으로 쓰이거나
// 아이템·원본 재질마다 공유 복제본 하나로 분리된다 — Pencil.jsx와 같은 이유). 지오메트리는 크기마다 하나(lib/weaponModelCache.js).
// 잔상(흰 띠) 재질은 막대마다 투명도가 따로 움직이므로 막대마다 하나가 필요하다: 모듈 빈 목록에서 마운트 때 빌리고
// 언마운트 때 돌려준다. 진입 예열이 목록을 미리 채워 두므로 평소 판 도중에는 재질을 새로 만들지 않는다.
function barMaterial(part) {
  return new THREE.MeshBasicMaterial({
    color: part.color,
    transparent: true,
    opacity: part.opacity,
    depthWrite: false,
    depthTest: false,
  })
}

const getMiniBarMaterials = lazyWeaponAssets(() => ({
  border: barMaterial(MINI_HEALTH_BAR_STYLE.border),
  bg: barMaterial(MINI_HEALTH_BAR_STYLE.bg),
  fill: barMaterial(MINI_HEALTH_BAR_STYLE.fill),
  frame: null,
}))
const getHeroBarMaterials = lazyWeaponAssets(() => ({
  border: barMaterial(HERO_HEALTH_BAR_STYLE.border),
  bg: barMaterial(HERO_HEALTH_BAR_STYLE.bg),
  fill: barMaterial(HERO_HEALTH_BAR_STYLE.fill),
  frame: barMaterial(HERO_HEALTH_BAR_STYLE.frame),
}))

// 동시에 떠 있는 막대: 특수 좀비 ≤ 3(MAX_SPECIAL_ENEMIES) + 도지·이누콘 몇 개 + 스튜디오 미리보기 → 일반 8개면 넉넉하다.
// 로자리 막대는 하나(재시작·미리보기 겹침 여유 1). 모자라면 그때 하나 더 만든다(평소에는 일어나지 않는다).
export const MINI_HEALTH_BAR_TRAIL_PREFILL = 8
export const HERO_HEALTH_BAR_TRAIL_PREFILL = 2
const trailPools = new Map() // style → { free: [], all: [] }

function trailPoolFor(style) {
  let pool = trailPools.get(style)
  if (!pool) {
    pool = { free: [], all: [] }
    trailPools.set(style, pool)
  }
  return pool
}

function ensureTrailMaterials(style, count) {
  const pool = trailPoolFor(style)
  while (pool.all.length < count) {
    const material = barMaterial(style.trail)
    pool.all.push(material)
    pool.free.push(material)
  }
  return pool
}

function acquireTrailMaterial(style) {
  const pool = trailPoolFor(style)
  if (pool.free.length === 0) ensureTrailMaterials(style, pool.all.length + 1)
  const material = pool.free.pop()
  material.opacity = style.trail.opacity // 새로 만든 재질과 같은 처음 값
  return material
}

function releaseTrailMaterial(style, material) {
  if (!material) return
  const pool = trailPoolFor(style)
  if (!pool.free.includes(material)) pool.free.push(material)
}

/** 테스트·진단용: 스타일별 잔상 재질 수(전체/빈 것). */
export function getHealthBarTrailPoolStats() {
  const stats = {}
  for (const [style, pool] of trailPools) stats[style === HERO_HEALTH_BAR_STYLE ? 'hero' : 'mini'] = { all: pool.all.length, free: pool.free.length }
  return stats
}

export default function MiniHealthBar({
  current,
  currentRef = null, // opt #5 (2026-12-20): Enemy hands its hp ref, read each frame, so a hit needs no re-render
  max,
  width = 0.371,
  height = 0.124,
  y = 0.9,
  hero = false, // Rosari's own bar on the play screen: green, framed in white, drawn over every enemy bar
}) {
  const S = hero ? HERO_HEALTH_BAR_STYLE : MINI_HEALTH_BAR_STYLE
  const { camera } = useThree()
  const groupRef = useRef(null)
  const fillRef = useRef(null)
  const trailRef = useRef(null)
  const trailRatioRef = useRef(clamp01((currentRef ? currentRef.current : current) / max))
  const lastRatioRef = useRef(clamp01((currentRef ? currentRef.current : current) / max))
  const flashRef = useRef(0)

  // 재질은 마운트 때의 스타일로 정해진다(예전 useMemo([])도 첫 렌더의 hero 값으로 재질을 만들었다).
  const trailStyleRef = useRef(S)
  const { border: borderMat, bg: bgMat, fill: fillMat, frame: frameMat } = trailStyleRef.current === HERO_HEALTH_BAR_STYLE ? getHeroBarMaterials() : getMiniBarMaterials()
  // 잔상 재질: 마운트 동안 이 막대 것(예전 useMemo와 같은 수명).
  const trailMatRef = useRef(null)
  if (trailMatRef.current === null) trailMatRef.current = acquireTrailMaterial(trailStyleRef.current)
  const trailMat = trailMatRef.current
  useLayoutEffect(() => () => {
    releaseTrailMaterial(trailStyleRef.current, trailMatRef.current)
    trailMatRef.current = null
  }, [])

  // STUDIO_OUTER_MOTION_ONLY — 이 useFrame은 StudioTunedGroup의 바깥 그룹만 움직인다.
  // 스튜디오 파츠는 건드리지 않으므로 튜닝을 덮어쓰지 않고 부모 변형으로 곱해질 뿐이다.
  useFrame(({ clock }, delta) => {
    const ratio = clamp01((currentRef ? currentRef.current : current) / max)

    if (ratio < lastRatioRef.current) {
      trailRatioRef.current = Math.max(trailRatioRef.current, lastRatioRef.current)
      flashRef.current = 1
    } else if (ratio > lastRatioRef.current) {
      trailRatioRef.current = ratio
    }
    lastRatioRef.current = ratio

    trailRatioRef.current = THREE.MathUtils.damp(trailRatioRef.current, ratio, S.trailDamp, delta)
    flashRef.current = Math.max(0, flashRef.current - delta * S.flashDecayPerSec)

    if (groupRef.current) groupRef.current.quaternion.copy(camera.quaternion)
    if (fillRef.current) {
      fillRef.current.scale.x = Math.max(0.001, ratio)
      fillRef.current.position.x = -(width * (1 - ratio)) / 2
    }
    if (trailRef.current) {
      const trailRatio = Math.max(ratio, trailRatioRef.current)
      const hasTrail = trailRatio - ratio > 0.006
      const blink = Math.sin(clock.elapsedTime * S.blinkHz) > 0 ? 1 : 0
      trailRef.current.scale.x = Math.max(0.001, trailRatio)
      trailRef.current.position.x = -(width * (1 - trailRatio)) / 2
      trailRef.current.material.opacity = hasTrail ? 0.18 + flashRef.current * (blink ? 0.82 : 0.05) : 0
    }
  })

  return (
    <StudioTunedGroup itemId="ui-mini-health-bar">
      <group ref={groupRef} position={[0, y, 0]} renderOrder={S.renderOrder}>
        <mesh position={[0, 0, -0.003]} renderOrder={S.renderOrder} material={borderMat}
          geometry={getWeaponGeo('plane', width + S.borderPad, height + S.borderPad)} />
        {frameMat && (
          <mesh position={[0, 0, -0.0025]} renderOrder={S.renderOrder + 0.5} material={frameMat}
            geometry={getWeaponGeo('plane', width + S.framePad, height + S.framePad)} />
        )}
        <mesh position={[0, 0, -0.002]} renderOrder={S.renderOrder + 1} material={bgMat}
          geometry={getWeaponGeo('plane', width, height)} />
        <mesh ref={trailRef} position={[0, 0, -0.001]} renderOrder={S.renderOrder + 2} material={trailMat}
          geometry={getWeaponGeo('plane', width, height)} />
        <mesh ref={fillRef} position={[0, 0, 0]} renderOrder={S.renderOrder + 3} material={fillMat}
          geometry={getWeaponGeo('plane', width, height)} />
      </group>
    </StudioTunedGroup>
  )
}

// 진입 예열(lib/runtimePrewarm.js, 모든 스테이지): 막대 재질(투명·깊이 무시 MeshBasic) — 게임이 쓰는 바로 그 공유 재질과
// 잔상 재질 빈 목록(미리 채움)을 스텁에 붙여 진입 때 컴파일한다. 공유 재질이라 스텁이 버리지 않는다.
registerPrewarm({
  key: 'ui-mini-health-bar',
  when: { always: true },
  create: () => {
    const mini = getMiniBarMaterials()
    const heroMats = getHeroBarMaterials()
    const miniTrails = ensureTrailMaterials(MINI_HEALTH_BAR_STYLE, MINI_HEALTH_BAR_TRAIL_PREFILL).all
    const heroTrails = ensureTrailMaterials(HERO_HEALTH_BAR_STYLE, HERO_HEALTH_BAR_TRAIL_PREFILL).all
    return createMaterialStubs('mini-health-bar', [], {
      shared: [mini.border, mini.bg, mini.fill, heroMats.border, heroMats.bg, heroMats.fill, heroMats.frame, ...miniTrails, ...heroTrails],
    })
  },
  source: 'components/MiniHealthBar.jsx',
})
