// 버스 판의 노란 학원 버스(2026-12-12 Terry 「이미 게임에 지나가는 노란버스도 스테이지에 배치해서 갈아탈 수 있게 만들어」, threemini).
// 모델 = Stage 7에서 도로를 지나가는 그 버스(VillageBusModel.jsx의 지오메트리·재질을 그대로 공유 — 새 모델·새 재질 없음), 크기도 스7 그대로
// 4u × 2u(1 × 0.5블록, 초록 마을버스 3.2 × 1.6u보다 한눈에 크다). 판정 상자 = lib/busRampage.js RAMPAGE_BUSES[1].
// 본편 VillageBusModel은 usePlayingFrame으로 도는데 버스 판 동안 store phase는 'cleared'라 멈춘다 → 같은 메시를 일반 useFrame으로 다시 묶었다.
//
// 학원 버스는 통짜 차체(아이 머리는 창에 그린 그림)라 안에 사람을 태울 수 없다. 그래서 모는 동안 기사 아저씨(BusDriverModel 'drive', 마을버스와 같은
// 0.8배)가 지붕 위 빨간 노점 의자(bungeoppangStallModel stool)에 앉아 핸들을 잡는다. 로자리는 장면이 같은 지붕 위 자리(YELLOW_BUS_RIDER_SLOT)에 태운다.
// 세워 둔 동안: 지붕 위 기사·의자 감춤, 바퀴·흔들림·배기 연기 멈춤, 비상등 꺼진 밝기. 기사·의자는 마운트된 채 보이기만 바뀐다.
// 매 프레임 할당 없음. 드로콜: 버스 8 + 기사 2 + 의자 2.
//
// <RampageYellowBus speed steer impactAt active />  — 값은 숫자 또는 { current } ref. 부모 group이 위치·회전(heading)을 준다(로컬 +Z = 앞).
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import {
  VILLAGE_BUS_BLINK, VILLAGE_BUS_PUFF_COUNT, VILLAGE_BUS_WHEELS, getVillageBusGeometries, getVillageBusMaterials,
  villageBusBlinkOn, villageBusPuff, villageBusSway, villageBusWheelSpin,
} from './VillageBusModel.jsx'
import BusDriverModel from './BusDriverModel.jsx'
import { RAMPAGE_BUS_IMPACT, RAMPAGE_BUS_MODEL_SCALE } from './RampageBus.jsx'
import { createStallBuilder, disposeStallObject, stool } from './expansion/bungeoppangStallModel.js'

const WR = VILLAGE_BUS_WHEELS.radius
// 지붕 윗면 높이(VILLAGE_BUS_PROFILE 지붕 꼭대기 1.905) · 앞 표시등 막대(z 1.0)와 에어컨(z −0.25) 사이 빈 자리.
export const YELLOW_BUS_ROOF_Y = 1.905
const CREW_Z = 0.42
const STOOL_TOP = 0.41 // stool() 방석 윗면
export const YELLOW_BUS_DRIVER_SPOT = Object.freeze([0.34, YELLOW_BUS_ROOF_Y, CREW_Z])
// 로자리 슬롯 원점 = PlayerVisual 모델 원점(발 = 로컬 y −0.32) — 지붕 위에 선다. 기사 옆(승강문 쪽 −X).
export const YELLOW_BUS_RIDER_SLOT = Object.freeze([-0.34, YELLOW_BUS_ROOF_Y + 0.32, CREW_Z])

const readValue = (v) => (v != null && typeof v === 'object' ? v.current : v)
const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
function writePuffs(mesh, t, speed, on) {
  for (let i = 0; i < VILLAGE_BUS_PUFF_COUNT; i += 1) {
    const f = villageBusPuff(i, t, speed)
    _m.compose(_p.set(f.x, f.y, f.z), _q, _s.setScalar(on ? Math.max(1e-4, f.s) : 1e-4))
    mesh.setMatrixAt(i, _m)
  }
  mesh.instanceMatrix.needsUpdate = true
}

export default function RampageYellowBus({ speed = 0, steer = 0, impactAt = null, active = false }) {
  const geo = getVillageBusGeometries()
  const mats = getVillageBusMaterials()
  const rigRef = useRef(null)
  const frontRef = useRef(null)
  const rearRef = useRef(null)
  const puffRef = useRef(null)
  const crewRef = useRef(null)
  const st = useRef({ t: 0, steer: 0 })
  const steerSmoothRef = useRef(0)
  const props = useRef({ speed, steer, impactAt, active })
  props.current.speed = speed; props.current.steer = steer; props.current.impactAt = impactAt; props.current.active = active
  const seat = useMemo(() => {
    const b = createStallBuilder()
    stool(b, [0, 0])
    const g = b.build('rampage-school-bus-roof-stool')
    g.position.set(YELLOW_BUS_DRIVER_SPOT[0], YELLOW_BUS_DRIVER_SPOT[1], YELLOW_BUS_DRIVER_SPOT[2] - 0.02)
    return g
  }, [])
  useEffect(() => () => disposeStallObject(seat), [seat])
  useEffect(() => { if (puffRef.current) writePuffs(puffRef.current, 0, 0, false) }, [])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1)
    const s = st.current
    const on = !!readValue(props.current.active)
    const spd = on ? Number(readValue(props.current.speed)) || 0 : 0
    s.t += dt
    // 지붕 위 기사·의자: 모는 버스일 때만. 첫 프레임 전(장면 미리 컴파일)에는 보이는 채로 두어 셰이더가 같이 만들어진다.
    if (crewRef.current) crewRef.current.visible = on
    const target = Math.max(-1, Math.min(1, Number(readValue(props.current.steer)) || 0))
    steerSmoothRef.current += (target - steerSmoothRef.current) * Math.min(1, 8 * dt)
    const a = villageBusWheelSpin(spd, dt)
    if (frontRef.current) frontRef.current.rotation.x += a
    if (rearRef.current) rearRef.current.rotation.x += a
    const rig = rigRef.current
    if (rig) {
      const moving = Math.min(1, Math.abs(spd) / 3)
      const w = villageBusSway(s.t)
      let y = w.y * moving, pitch = w.pitch * moving, roll = w.roll * moving + steerSmoothRef.current * 0.05 * moving
      const hitAt = Number(readValue(props.current.impactAt))
      const age = on && Number.isFinite(hitAt) ? (performance.now() - hitAt) / 1000 : -1
      if (age >= 0 && age < RAMPAGE_BUS_IMPACT.durationSec) {
        const p = age / RAMPAGE_BUS_IMPACT.durationSec
        const arc = Math.sin(Math.PI * p)
        y += RAMPAGE_BUS_IMPACT.hop * 0.8 * arc // 큰 차라 마을버스보다 조금 덜 튄다
        pitch -= RAMPAGE_BUS_IMPACT.pitch * 0.7 * arc
        roll += RAMPAGE_BUS_IMPACT.shake * Math.sin(age * RAMPAGE_BUS_IMPACT.shakeHz) * (1 - p)
      }
      rig.position.y = y
      rig.rotation.set(pitch, 0, roll)
    }
    // 비상등: 모는 동안만 깜빡인다(공유 재질 — 버스 판 동안 스7 도로 버스는 마운트돼 있지 않다).
    mats.blink.color.setScalar(on && villageBusBlinkOn(s.t) ? 1 : VILLAGE_BUS_BLINK.offLevel)
    if (puffRef.current && (on || s.puffOn)) writePuffs(puffRef.current, s.t, spd, on)
    s.puffOn = on
  })

  return (
    <group name="rampage-school-bus">
      <group ref={rigRef} name="rampage-school-bus-rig">
        <mesh name="village-bus-body" geometry={geo.body} material={mats.body} renderOrder={2} dispose={null} />
        <mesh name="village-bus-outline" geometry={geo.bodyHull} material={mats.outline} renderOrder={1} dispose={null} />
        <mesh name="village-bus-lamps" geometry={geo.lamps} material={mats.lamp} renderOrder={2} dispose={null} />
        <mesh name="village-bus-blink" geometry={geo.blink} material={mats.blink} renderOrder={2} dispose={null} />
        <mesh name="village-bus-decals" geometry={geo.decals} material={mats.decal} renderOrder={2} dispose={null} />
        <group ref={crewRef} name="rampage-school-bus-roof-crew">
          <primitive object={seat} dispose={null} />
          <group position={YELLOW_BUS_DRIVER_SPOT} scale={RAMPAGE_BUS_MODEL_SCALE}>
            <BusDriverModel pose="drive" steer={steerSmoothRef} seatHeight={STOOL_TOP / RAMPAGE_BUS_MODEL_SCALE} />
          </group>
        </group>
      </group>
      <instancedMesh ref={puffRef} name="village-bus-exhaust" args={[geo.puff, mats.puff, VILLAGE_BUS_PUFF_COUNT]} frustumCulled={false} dispose={null} />
      <group ref={frontRef} name="village-bus-axle-front" position={[0, WR, VILLAGE_BUS_WHEELS.front.z]}>
        <mesh geometry={geo.axle} material={mats.body} renderOrder={2} dispose={null} />
      </group>
      <group ref={rearRef} name="village-bus-axle-rear" position={[0, WR, VILLAGE_BUS_WHEELS.rear.z]}>
        <mesh geometry={geo.axle} material={mats.body} renderOrder={2} dispose={null} />
      </group>
    </group>
  )
}
