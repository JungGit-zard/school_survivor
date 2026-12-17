import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { createPortal, useFrame, useThree } from '@react-three/fiber'
import { useGameStore } from '../../store/useGameStore.js'
import { getRuntimeElapsedMs } from '../../lib/gameRuntimeTime.js'
import {
  getPressureCauldronHazardVisual,
  PRESSURE_CAULDRON_BOIL_LEAD_MS,
  PRESSURE_CAULDRON_DAMAGE_RADIUS,
  PRESSURE_CAULDRON_EXPLOSION_INTERVAL_MS,
} from '../../lib/stage4PressureCauldronHazard.js'
import { TELEGRAPH_PALETTE, addOpaqueVertexAlpha, addTelegraphGrow, createGrowingTelegraphMaterial, setTelegraphGrow, telegraphOpacity } from '../../lib/telegraphStyle.js'
import TelegraphFeather from '../TelegraphFeather.jsx'

// Game's blast consumer measures distance from WORLD (0, 0), not from the
// Studio-authored vessel. Portal out of all prop/model scale, shiver and yaw.
// No audio here: the single fixed-step Game owner owns the cauldron cue edges.
// The filled disc radius IS the damage radius (3.2 units / 0.8 blocks) and never pulses.
// 2026-11-22 Terry "공격궤도 표시자는 채도를 낮추고 끝에 블러": 공용 팔레트(채도 낮춤) + 불투명도 ×1.3(대비 보정,
// 예전 .3→.48 / .55 → .39→.624 / .715) + 원 바깥쪽 부드러운 번짐(TelegraphFeather). 원 반경은 피해 반경 그대로.
const CAULDRON_WARNING_OPACITY = telegraphOpacity(0.3)
export const STAGE4_CAULDRON_GROUND_FILL = Object.freeze({
  warningColor: TELEGRAPH_PALETTE.cauldron, warningOpacity: CAULDRON_WARNING_OPACITY,
  warningOpacityGain: Math.round((telegraphOpacity(0.48) - CAULDRON_WARNING_OPACITY) * 1000) / 1000,
  fireColor: TELEGRAPH_PALETTE.cauldronFire, fireOpacity: telegraphOpacity(0.55),
})
export default function Stage4CauldronGroundWarning() {
  const scene = useThree((state) => state.scene)
  const root = useRef()
  const fill = useRef()
  const fire = useRef()
  // 자라는 채움은 다른 바닥 예고와 같은 재질 하나가 픽셀 안에서 나눈다(2026-12-18): 큰 반투명 원을 두 장 겹치지 않는다.
  const material = useMemo(() => createGrowingTelegraphMaterial(STAGE4_CAULDRON_GROUND_FILL.warningColor, STAGE4_CAULDRON_GROUND_FILL.warningOpacity), [])
  useEffect(() => () => material.dispose(), [material])
  useLayoutEffect(() => {
    const geometry = fill.current?.geometry
    if (geometry) addTelegraphGrow(addOpaqueVertexAlpha(geometry), [[0, 0, PRESSURE_CAULDRON_DAMAGE_RADIUS]], { plane: 'xy' })
  }, [])
  useFrame(() => {
    const state = useGameStore.getState()
    if (!root.current) return
    if (state.currentStageId !== 'stage4' || !['playing', 'paused', 'levelup'].includes(state.phase)) {
      root.current.visible = false
      return
    }
    // Pause/overlays never advance or restart the simulation warning.
    const ms = getRuntimeElapsedMs(state.elapsedMs)
    const visual = getPressureCauldronHazardVisual(ms, state.currentStageId, 'playing')
    const progress = visual.boiling
      ? (ms % PRESSURE_CAULDRON_EXPLOSION_INTERVAL_MS - (PRESSURE_CAULDRON_EXPLOSION_INTERVAL_MS - PRESSURE_CAULDRON_BOIL_LEAD_MS)) / PRESSURE_CAULDRON_BOIL_LEAD_MS
      : 0
    root.current.visible = visual.boiling || visual.bursting
    root.current.userData.progress = progress
    root.current.userData.hazardState = visual.bursting ? 'fire' : visual.boiling ? 'warning' : 'idle'
    // 2026-11-14 Terry: 테두리·눈금 없이 원형 색상만(맥동 없음). 2026-12-18: 안쪽 진한 채움이 0 → 피해 반경으로 자라 닿는 순간 = 분출.
    const clamped = Math.min(1, Math.max(0, progress))
    const W = STAGE4_CAULDRON_GROUND_FILL
    setTelegraphGrow(material, clamped, visual.bursting)
    material.color.set(visual.bursting ? W.fireColor : W.warningColor)
    material.opacity = visual.bursting ? W.fireOpacity : W.warningOpacity + W.warningOpacityGain * clamped
    fire.current.visible = visual.bursting
  })
  const radius = PRESSURE_CAULDRON_DAMAGE_RADIUS
  return createPortal(
    <group ref={root} name="pressure-cauldron-world-warning" visible={false} userData={{ studioRenderOutline: false }}>
      <mesh ref={fill} name="pressure-cauldron-world-boundary" position={[0, 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={8}>
        <circleGeometry args={[radius, 64]} />
        <primitive object={material} attach="material" />
        <TelegraphFeather disc={radius} segments={64} renderOrder={8} />
      </mesh>
      <group ref={fire} visible={false} name="pressure-cauldron-world-fire">
        {Array.from({ length: 8 }, (_, index) => {
          const angle = index * Math.PI / 4
          return <mesh key={index} position={[Math.sin(angle) * (radius - 0.72), 0.055, Math.cos(angle) * (radius - 0.72)]} rotation={[0, angle, 0]} renderOrder={10}>
            <boxGeometry args={[0.12, 0.035, 0.48]} />
            <meshBasicMaterial color="#fff2ce" depthWrite={false} toneMapped={false} />
          </mesh>
        })}
      </group>
    </group>, scene,
  )
}
