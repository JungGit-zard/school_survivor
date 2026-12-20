import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  getStagePropDepthWritingToonMaterial,
  getStagePropOutlineMaterial,
  getStagePropOutlineUserData,
  STAGE_PROP_OUTLINE_RENDERING,
  STAGE_PROP_SURFACE_RENDERING,
  STAGE_PROP_UNIT_BOX_GEOMETRY,
} from './propRendering.js'
import { getCachedCylinderGeo } from '../../lib/toon.js'
import { backgroundOutline } from '../../lib/backgroundOutline.js'
import { getRuntimeElapsedMs } from '../../lib/gameRuntimeTime.js'
import {
  PRESSURE_CAULDRON_BOIL_LEAD_MS,
  PRESSURE_CAULDRON_BURST_DURATION_MS,
  PRESSURE_CAULDRON_EXPLOSION_INTERVAL_MS,
  getPressureCauldronHazardVisual,
} from '../../lib/stage4PressureCauldronHazard.js'
import { useGameStore } from '../../store/useGameStore.js'
import { SpawnSmokeEffect } from '../Enemy.jsx'
import StudioTunedGroup, {
  composeStudioPartRotation,
  studioPartPositionOffset,
  studioPartRotationOffset,
  studioPartScaleMultiplier,
} from '../StudioTunedGroup.jsx'
import StaticPropBake from './StaticPropBake.jsx'
import Stage4CauldronGroundWarning from './Stage4CauldronGroundWarning.jsx'

const OUTLINE_SCALE = 1.035
export const PRESSURE_CAULDRON_BASE_SCALE = 0.4
// Parts that move or pulse during a boil stay out of the static bake: the flag is set on the node itself
// (not through a userData prop, which a re-render would replace along with the Studio's own userData).
function liveRef(ref, live) {
  return (node) => {
    if (node && live) node.userData.noStaticPropBake = true
    if (typeof ref === 'function') ref(node)
    else if (ref) ref.current = node
  }
}

// Background hull (Terry 12-10 "배경 외곽선 30% 얇게, 로자리보다 굵지 않게"): the old hull was the part scaled by 1.035, so
// the 3.3-radius vessel got a ~0.05 u line. Now every axis is pushed out by an absolute width — 0.7x the old push, capped at
// Rosari's line (model units under the 0.4 base scale).
function backgroundHullAxis(half) {
  if (!(half > 1e-6)) return 1
  return 1 + backgroundOutline(half * (OUTLINE_SCALE - 1), PRESSURE_CAULDRON_BASE_SCALE) / half
}

const BOILING_SMOKE_PUFFS = [
  [0, 4.10, 0],
  [-0.70, 3.95, 0.36],
  [0.66, 4.22, -0.30],
]
const BURST_DEBRIS = Object.freeze([
  { angle: 0.08, lift: 1.10, size: [0.30, 0.17, 0.24] },
  { angle: 1.12, lift: 0.84, size: [0.24, 0.28, 0.18] },
  { angle: 2.20, lift: 1.34, size: [0.28, 0.16, 0.30] },
  { angle: 3.26, lift: 0.96, size: [0.20, 0.30, 0.20] },
  { angle: 4.30, lift: 1.22, size: [0.32, 0.18, 0.22] },
  { angle: 5.42, lift: 0.76, size: [0.22, 0.24, 0.28] },
])

// P7: self-lit boil cue without any runtime light. Needle sweeps toward the red
// end and the cauldron-owned glow material ramps up, pulsing 3x in the last 0.45s.
const CAULDRON_RED = 0xc8382d
const NEEDLE_REST_Z = -0.58
const NEEDLE_RED_SWEEP_Z = -0.62
const GLOW_REST = 0.12
const GLOW_PEAK = 0.9
const GLOW_PULSE_MS = 450

export function getPressureCauldronBoilCue(boilProgress) {
  const progress = Math.min(1, Math.max(0, boilProgress || 0))
  const remainingMs = (1 - progress) * PRESSURE_CAULDRON_BOIL_LEAD_MS
  const pulse = remainingMs < GLOW_PULSE_MS
    ? 0.775 + 0.225 * Math.cos(((GLOW_PULSE_MS - remainingMs) / GLOW_PULSE_MS) * 3 * 2 * Math.PI)
    : null
  return {
    needleOffsetZ: NEEDLE_RED_SWEEP_Z * progress,
    emissiveIntensity: pulse === null ? GLOW_REST + (GLOW_PEAK - GLOW_REST) * progress : GLOW_PEAK * pulse,
  }
}

function scaleToBaseScale(scale) {
  const source = Array.isArray(scale) ? scale : [scale ?? 1, scale ?? 1, scale ?? 1]
  return source.map((value) => value * PRESSURE_CAULDRON_BASE_SCALE)
}

function Box({ position = [0, 0, 0], rotation = [0, 0, 0], scale, material, outlined = false, groupRef, live = false }) {
  const outline = outlined ? getStagePropOutlineMaterial(0.96, 0x050209) : null
  return (
    <group ref={liveRef(groupRef, live)} position={position} rotation={rotation}>
      <mesh {...STAGE_PROP_SURFACE_RENDERING} geometry={STAGE_PROP_UNIT_BOX_GEOMETRY} material={material} scale={scale} />
      {outline && (
        <mesh {...STAGE_PROP_OUTLINE_RENDERING} userData={getStagePropOutlineUserData()} geometry={STAGE_PROP_UNIT_BOX_GEOMETRY} material={outline} scale={scale.map((value) => value * backgroundHullAxis(Math.abs(value) / 2))} />
      )}
    </group>
  )
}

function Cylinder({ position = [0, 0, 0], rotation = [0, 0, 0], args, material, outlined = false, meshRef, live = false }) {
  const geometry = getCachedCylinderGeo(...args)
  const radial = backgroundHullAxis(Math.max(args[0], args[1]))
  const vertical = backgroundHullAxis(args[2] / 2)
  const outline = outlined ? getStagePropOutlineMaterial(0.96, 0x050209) : null
  return (
    <mesh ref={liveRef(meshRef, live)} {...STAGE_PROP_SURFACE_RENDERING} position={position} rotation={rotation} geometry={geometry} material={material}>
      {outline && (
        <mesh {...STAGE_PROP_OUTLINE_RENDERING} userData={getStagePropOutlineUserData()} geometry={geometry} material={outline} scale={[radial, vertical, radial]} />
      )}
    </mesh>
  )
}

function GaugeTicks({ dark }) {
  return [0, 1, 2, 3, 4, 5].map((index) => {
    const angle = -0.9 + index * 0.36
    return (
      <Box
        key={index}
        position={[Math.sin(angle) * 0.22, Math.cos(angle) * 0.22, 0.13]}
        rotation={[0, 0, -angle]}
        scale={[0.035, 0.11, 0.02]}
        material={dark}
      />
    )
  })
}

function Latch({ position, dark, yellow, rotation = [0, 0, 0] }) {
  return (
    <group position={position} rotation={rotation}>
      <Box scale={[0.46, 0.34, 0.26]} material={dark} />
      <Box position={[0, 0.01, 0.15]} scale={[0.24, 0.14, 0.08]} material={yellow} />
    </group>
  )
}

function PressureCauldronHazardVisual({ basePosition = [0, 0, 0], cauldronRootRef, needleRef, glowMeshesRef, steam, warning, dark }) {
  const bubblesRef = useRef(null)
  const burstRef = useRef(null)
  const smokeRefs = useRef([])
  const debrisRefs = useRef([])
  const wasBurstingRef = useRef(false)
  // Baseline per material actually on the glow meshes (Studio may swap in an owner clone).
  const glowRestRef = useRef(new Map())
  const [burstSmokeId, setBurstSmokeId] = useState(0)
  const bubbleGeometry = getCachedCylinderGeo(0.24, 0.19, 0.36, 8)

  useFrame((_, delta) => {
    const state = useGameStore.getState()
    const elapsedMs = getRuntimeElapsedMs(state.elapsedMs)
    const visual = getPressureCauldronHazardVisual(
      elapsedMs,
      state.currentStageId,
      state.phase,
    )
    if (cauldronRootRef?.current) {
      // Root position is world-space, so keep the visible shiver at ±0.04.
      const shiver = visual.boiling ? Math.sin(elapsedMs * 0.052) * 0.04 : 0
      cauldronRootRef.current.position.set(basePosition[0] + shiver, basePosition[1], basePosition[2] - shiver * 0.45)
    }
    const cycleProgress = (
      elapsedMs % PRESSURE_CAULDRON_EXPLOSION_INTERVAL_MS
      - (PRESSURE_CAULDRON_EXPLOSION_INTERVAL_MS - PRESSURE_CAULDRON_BOIL_LEAD_MS)
    ) / PRESSURE_CAULDRON_BOIL_LEAD_MS
    const cue = visual.boiling ? getPressureCauldronBoilCue(cycleProgress) : null
    const needle = needleRef?.current
    // Absolute rest pose + Studio part offset + boil sweep; Studio rotation is never overwritten.
    if (needle) needle.rotation.z = composeStudioPartRotation(needle, 'z', NEEDLE_REST_Z, cue ? cue.needleOffsetZ : 0)
    const rest = glowRestRef.current
    if (cue) {
      glowMeshesRef?.current.forEach((mesh) => {
        const material = mesh?.material
        if (!material) return
        if (!rest.has(material)) rest.set(material, material.emissiveIntensity)
        material.emissiveIntensity = cue.emissiveIntensity
      })
    } else if (rest.size) {
      rest.forEach((value, material) => { material.emissiveIntensity = value })
      rest.clear()
    }
    if (bubblesRef.current) {
      bubblesRef.current.visible = visual.boiling
      if (visual.boiling) {
        smokeRefs.current.forEach((smoke, index) => {
          if (!smoke) return
          const [, baseY] = BOILING_SMOKE_PUFFS[index]
          smoke.position.y = baseY + cycleProgress * (0.70 + index * 0.16) + studioPartPositionOffset(smoke, 'y')
          const puff = 0.82 + cycleProgress * 0.62 + Math.min(delta, 1 / 30) * 0.05
          smoke.scale.set(
            puff * studioPartScaleMultiplier(smoke, 'x'),
            puff * studioPartScaleMultiplier(smoke, 'y'),
            puff * studioPartScaleMultiplier(smoke, 'z'),
          )
        })
      }
    }
    if (burstRef.current) burstRef.current.visible = visual.bursting
    if (visual.bursting && !wasBurstingRef.current) {
      setBurstSmokeId((current) => current + 1)
    }
    wasBurstingRef.current = visual.bursting
    if (visual.bursting) {
      const burstProgress = Math.min(
        1,
        (elapsedMs % PRESSURE_CAULDRON_EXPLOSION_INTERVAL_MS) / PRESSURE_CAULDRON_BURST_DURATION_MS,
      )
      debrisRefs.current.forEach((debris, index) => {
        if (!debris) return
        const spec = BURST_DEBRIS[index]
        const distance = 0.32 + burstProgress * (3.90 + index * 0.14)
        // Absolute burst pose + Studio part offset so per-part tuning is not wiped each frame.
        debris.position.set(
          Math.cos(spec.angle) * distance + studioPartPositionOffset(debris, 'x'),
          3.28 + spec.lift * burstProgress - burstProgress * burstProgress * 0.58 + studioPartPositionOffset(debris, 'y'),
          Math.sin(spec.angle) * distance + studioPartPositionOffset(debris, 'z'),
        )
        debris.rotation.set(
          burstProgress * (3.2 + index * 0.3) + studioPartRotationOffset(debris, 'x'),
          spec.angle + burstProgress * (2.4 + index * 0.2) + studioPartRotationOffset(debris, 'y'),
          burstProgress * (2.8 + index * 0.25) + studioPartRotationOffset(debris, 'z'),
        )
      })
    }
  })

  return (
    <>
      <group name="pressure-cauldron-hazard-visual" userData={{ studioRenderOutline: false, noStaticPropBake: true }}>
      <group ref={bubblesRef} visible={false} name="pressure-cauldron-boiling-steam">
        {BOILING_SMOKE_PUFFS.map((position, index) => (
          <mesh ref={(node) => { smokeRefs.current[index] = node }} key={index} {...STAGE_PROP_SURFACE_RENDERING} position={position} geometry={bubbleGeometry} material={steam} />
        ))}
      </group>
      <group ref={burstRef} visible={false} name="pressure-cauldron-burst-ring">
        <group name="pressure-cauldron-burst-debris">
          {BURST_DEBRIS.map((debris, index) => (
            <group ref={(node) => { debrisRefs.current[index] = node }} key={index}>
              <Box
                rotation={[debris.angle, debris.angle * 0.6, 0]}
                scale={debris.size}
                material={index % 2 === 0 ? dark : warning}
              />
            </group>
          ))}
        </group>
      </group>
      </group>
      {burstSmokeId > 0 && (
        <SpawnSmokeEffect key={burstSmokeId} position={[0, 1.8, 0]} visualScale={2.2} />
      )}
    </>
  )
}

// The runtime and Studio preview both render this exact component. Keep this
// shared base-scale seam inside the model, while placement and Studio/Firebase
// tuning stay on their existing canonical paths.
export function PressureCauldronModel({ scale, position = [0, 0, 0], cauldronRootRef, needleRef, glowMaterial, glowMeshesRef, bake = false, ...props }) {
  const white = getStagePropDepthWritingToonMaterial(0xf3f4ef, 0.04)
  const whiteShade = getStagePropDepthWritingToonMaterial(0xd7dcd8, 0.04)
  const dark = getStagePropDepthWritingToonMaterial(0x262b30, 0.02)
  const darkEdge = getStagePropDepthWritingToonMaterial(0x101316, 0.01)
  const yellow = getStagePropDepthWritingToonMaterial(0xf0c432, 0.12)
  const red = getStagePropDepthWritingToonMaterial(CAULDRON_RED, 0.12)
  // Cauldron-owned clone so the boil pulse never touches the shared cached red.
  const glow = glowMaterial ?? red
  const gauge = getStagePropDepthWritingToonMaterial(0xf7f7ef, 0.02)
  const gray = getStagePropDepthWritingToonMaterial(0x697078, 0.04)

  return (
    <group {...props} ref={liveRef(cauldronRootRef, true)} name="pressure-cauldron" position={position} scale={scaleToBaseScale(scale)}>
      {/* Only this fixed 0.4 model uses parent-base inverse position compensation. */}
      {/* In play the fixed parts draw from one merged solid + hull inside the shivering root (StaticPropBake);
          needle, glow lamps and the steam/burst visual stay live. The Studio preview renders it unbaked. */}
      <StaticPropBake name="pressure-cauldron-bake" disabled={!bake}>
      <StudioTunedGroup itemId="stage-object-pressure-cauldron" transformPositionMultiplier={1 / PRESSURE_CAULDRON_BASE_SCALE}>
        <group name="pressure-cauldron-dark-industrial-base">
          <Cylinder position={[0, 0.24, 0]} args={[3.34, 3.48, 0.48, 10]} material={dark} outlined />
          <Cylinder position={[0, 0.52, 0]} args={[3.16, 3.30, 0.16, 10]} material={darkEdge} outlined />
          <Box position={[-2.50, 0.28, 0]} scale={[0.44, 0.38, 1.40]} material={dark} />
          <Box position={[2.50, 0.28, 0]} scale={[0.44, 0.38, 1.40]} material={dark} />
        </group>

        <group name="pressure-cauldron-faceted-white-vessel">
          <Cylinder position={[0, 1.64, 0]} args={[3.18, 2.86, 2.34, 10]} material={white} outlined />
          <Cylinder position={[0, 2.88, 0]} args={[3.22, 3.18, 0.18, 10]} material={whiteShade} outlined />
          <Cylinder position={[0, 3.06, 0]} args={[3.18, 2.78, 0.26, 10]} material={white} outlined />
          <Cylinder position={[0, 3.25, 0]} args={[2.76, 2.42, 0.16, 10]} material={white} outlined />
          <Cylinder position={[0, 3.33, 0]} args={[2.46, 2.40, 0.09, 10]} material={dark} outlined />
          <group name="pressure-cauldron-white-safety-valve" position={[-0.88, 3.52, 0.08]}>
            <Cylinder args={[0.13, 0.13, 0.20, 8]} material={dark} />
            <Cylinder position={[0, 0.18, 0]} args={[0.27, 0.27, 0.18, 10]} material={white} outlined />
            <Cylinder position={[0, 0.31, 0]} args={[0.07, 0.07, 0.09, 8]} material={glow} live meshRef={(node) => { if (glowMeshesRef) glowMeshesRef.current[0] = node }} />
          </group>
          <group name="pressure-cauldron-lid-latches-and-hinges">
            <Latch position={[-1.55, 2.77, 2.48]} dark={dark} yellow={yellow} rotation={[0, -0.28, 0]} />
            <Latch position={[0, 2.77, 2.64]} dark={dark} yellow={yellow} />
            <Latch position={[1.55, 2.77, 2.48]} dark={dark} yellow={yellow} rotation={[0, 0.28, 0]} />
            <Latch position={[-2.95, 2.74, 0.52]} dark={dark} yellow={yellow} rotation={[0, Math.PI / 2, 0]} />
            <Latch position={[2.95, 2.74, 0.52]} dark={dark} yellow={yellow} rotation={[0, Math.PI / 2, 0]} />
            {[-1.30, 1.30].map((x) => <Box key={x} position={[x, 2.78, -2.52]} scale={[0.48, 0.36, 0.30]} material={dark} />)}
          </group>
        </group>

        <group name="pressure-cauldron-yellow-top-handle">
          <Box position={[0, 3.67, -0.04]} scale={[1.72, 0.28, 0.42]} material={yellow} outlined />
          <Box position={[-0.74, 3.47, -0.04]} rotation={[0, 0, -0.40]} scale={[0.28, 0.58, 0.42]} material={yellow} outlined />
          <Box position={[0.74, 3.47, -0.04]} rotation={[0, 0, 0.40]} scale={[0.28, 0.58, 0.42]} material={yellow} outlined />
          {[-0.74, 0.74].map((x) => <Box key={x} position={[x, 3.23, -0.04]} scale={[0.44, 0.18, 0.52]} material={dark} />)}
        </group>

        <group name="pressure-cauldron-gauge-and-red-indicator" position={[1.16, 3.46, 0.28]}>
          <Cylinder rotation={[Math.PI / 2, 0, 0]} args={[0.43, 0.43, 0.18, 10]} material={dark} outlined />
          <Cylinder position={[0, 0, 0.105]} rotation={[Math.PI / 2, 0, 0]} args={[0.33, 0.33, 0.035, 10]} material={gauge} outlined />
          <Box groupRef={needleRef} live position={[0.02, 0.08, 0.155]} rotation={[0, 0, NEEDLE_REST_Z]} scale={[0.045, 0.23, 0.035]} material={red} />
          <Cylinder position={[0.76, -0.02, 0.07]} rotation={[Math.PI / 2, 0, 0]} args={[0.17, 0.17, 0.14, 8]} material={glow} live meshRef={(node) => { if (glowMeshesRef) glowMeshesRef.current[1] = node }} />
          <group name="pressure-cauldron-gauge-ticks-and-needle">
            <GaugeTicks dark={dark} />
            <Cylinder position={[0, 0, 0.16]} rotation={[Math.PI / 2, 0, 0]} args={[0.06, 0.06, 0.035, 8]} material={dark} />
          </group>
        </group>

        <group name="pressure-cauldron-red-side-handwheel" position={[3.18, 1.18, 2.04]} rotation={[0, 0, Math.PI / 2]}>
          <Cylinder args={[0.68, 0.68, 0.20, 10]} material={red} outlined />
          <Cylinder position={[0, 0.11, 0]} args={[0.20, 0.20, 0.26, 8]} material={dark} />
          <Box position={[0, 0.18, 0]} scale={[1.30, 0.09, 0.09]} material={red} />
          <Box position={[0, 0.18, 0]} rotation={[0, Math.PI / 2, 0]} scale={[1.30, 0.09, 0.09]} material={red} />
          <group name="pressure-cauldron-right-front-red-handwheel">
            <Cylinder position={[0, -0.34, 0]} args={[0.16, 0.16, 0.42, 8]} material={dark} />
          </group>
        </group>

        <group name="pressure-cauldron-front-step-and-pipe">
          <Box position={[-0.76, 0.28, 3.38]} scale={[1.10, 0.34, 0.76]} material={dark} outlined />
          <Box position={[-0.76, 0.51, 3.79]} scale={[1.10, 0.12, 0.10]} material={yellow} />
          <Cylinder position={[-1.26, 0.62, 3.08]} rotation={[0, Math.PI / 2, 0]} args={[0.14, 0.14, 0.82, 8]} material={dark} />
          <group name="pressure-cauldron-front-twin-steps-and-pipes">
            <Box position={[0.76, 0.28, 3.38]} scale={[1.10, 0.34, 0.76]} material={dark} outlined />
            <Box position={[0.76, 0.51, 3.79]} scale={[1.10, 0.12, 0.10]} material={yellow} />
            <Cylinder position={[1.26, 0.62, 3.08]} rotation={[0, Math.PI / 2, 0]} args={[0.14, 0.14, 0.82, 8]} material={dark} />
          </group>
        </group>

        <group name="pressure-cauldron-side-control-housings">
          <Box position={[-3.46, 1.45, 0.18]} scale={[0.78, 2.18, 1.18]} material={gray} outlined />
          <Box position={[-2.98, 1.07, 0.84]} scale={[0.16, 0.32, 0.06]} material={yellow} />
          <Box position={[3.38, 0.92, -0.16]} scale={[1.24, 1.38, 1.58]} material={white} outlined />
          <group name="pressure-cauldron-left-gray-control-cabinet">
            <Box position={[-3.46, 2.63, 0.18]} scale={[0.86, 0.18, 1.26]} material={dark} />
            <Box position={[-3.06, 1.55, 0.80]} scale={[0.52, 0.62, 0.05]} material={dark} />
            {[1.78, 1.56, 1.34].map((y) => <Box key={y} position={[-3.02, y, 0.84]} scale={[0.44, 0.07, 0.04]} material={whiteShade} />)}
            {[[ -3.24, 1.17 ], [ -2.88, 1.17 ], [ -3.24, 1.93 ], [ -2.88, 1.93 ]].map(([x, y]) => <Box key={`${x}-${y}`} position={[x, y, 0.85]} scale={[0.10, 0.10, 0.04]} material={darkEdge} />)}
          </group>
          <group name="pressure-cauldron-right-white-auxiliary-housing">
            <Box position={[3.38, 1.68, -0.16]} scale={[0.96, 0.16, 1.08]} material={dark} />
            {[-0.35, 0.35].map((z) => <Cylinder key={z} position={[2.75, 1.02, z]} rotation={[0, 0, Math.PI / 2]} args={[0.16, 0.16, 0.18, 8]} material={dark} />)}
          </group>
        </group>
        <PressureCauldronHazardVisual basePosition={position} cauldronRootRef={cauldronRootRef} needleRef={needleRef} glowMeshesRef={glowMaterial ? glowMeshesRef : null} steam={whiteShade} warning={yellow} dark={dark} />
      </StudioTunedGroup>
      </StaticPropBake>
    </group>
  )
}

export default function PressureCauldron(props) {
  const cauldronRootRef = useRef(null)
  const needleRef = useRef(null)
  const glowMeshesRef = useRef([])
  const glowMaterial = useMemo(() => {
    const material = getStagePropDepthWritingToonMaterial(CAULDRON_RED, GLOW_REST).clone()
    material.name = 'pressure-cauldron-boil-glow'
    return material
  }, [])
  useEffect(() => () => glowMaterial.dispose(), [glowMaterial])
  return <><PressureCauldronModel {...props} bake cauldronRootRef={cauldronRootRef} needleRef={needleRef} glowMaterial={glowMaterial} glowMeshesRef={glowMeshesRef} /><Stage4CauldronGroundWarning /></>
}
