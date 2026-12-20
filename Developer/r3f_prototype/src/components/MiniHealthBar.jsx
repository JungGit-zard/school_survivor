import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import StudioTunedGroup from './StudioTunedGroup.jsx'
import { HERO_HEALTH_BAR_STYLE, MINI_HEALTH_BAR_STYLE } from '../lib/miniHealthBarStyle.js'

function clamp01(value) {
  return Math.max(0, Math.min(1, value))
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

  const borderMat = useMemo(() => new THREE.MeshBasicMaterial({
    color: S.border.color,
    transparent: true,
    opacity: S.border.opacity,
    depthWrite: false,
    depthTest: false,
  }), [])
  const bgMat = useMemo(() => new THREE.MeshBasicMaterial({
    color: S.bg.color,
    transparent: true,
    opacity: S.bg.opacity,
    depthWrite: false,
    depthTest: false,
  }), [])
  const trailMat = useMemo(() => new THREE.MeshBasicMaterial({
    color: S.trail.color,
    transparent: true,
    opacity: S.trail.opacity,
    depthWrite: false,
    depthTest: false,
  }), [])
  const frameMat = useMemo(() => hero ? new THREE.MeshBasicMaterial({
    color: HERO_HEALTH_BAR_STYLE.frame.color,
    transparent: true,
    opacity: HERO_HEALTH_BAR_STYLE.frame.opacity,
    depthWrite: false,
    depthTest: false,
  }) : null, [])
  const fillMat = useMemo(() => new THREE.MeshBasicMaterial({
    color: S.fill.color,
    transparent: true,
    opacity: S.fill.opacity,
    depthWrite: false,
    depthTest: false,
  }), [])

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
        <mesh position={[0, 0, -0.003]} renderOrder={S.renderOrder}>
          <planeGeometry args={[width + S.borderPad, height + S.borderPad]} />
          <primitive object={borderMat} attach="material" />
        </mesh>
        {frameMat && (
          <mesh position={[0, 0, -0.0025]} renderOrder={S.renderOrder + 0.5}>
            <planeGeometry args={[width + S.framePad, height + S.framePad]} />
            <primitive object={frameMat} attach="material" />
          </mesh>
        )}
        <mesh position={[0, 0, -0.002]} renderOrder={S.renderOrder + 1}>
          <planeGeometry args={[width, height]} />
          <primitive object={bgMat} attach="material" />
        </mesh>
        <mesh ref={trailRef} position={[0, 0, -0.001]} renderOrder={S.renderOrder + 2}>
          <planeGeometry args={[width, height]} />
          <primitive object={trailMat} attach="material" />
        </mesh>
        <mesh ref={fillRef} position={[0, 0, 0]} renderOrder={S.renderOrder + 3}>
          <planeGeometry args={[width, height]} />
          <primitive object={fillMat} attach="material" />
        </mesh>
      </group>
    </StudioTunedGroup>
  )
}
