import { useEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { playerPos } from '../lib/refs.js'
import { PLAYER_MESH_WORLD_HEIGHT } from '../lib/characterVisualScale.js'
import { inflateScale, outlineMat, toonMat } from '../lib/toon.js'
import {
  MATILDA_KISS_RENDER_UNTIL_MS,
  getMatildaKissRig,
  getMatildaKissStartedAtMs,
  sampleMatildaKissFrame,
} from '../lib/matildaKissDeath.js'

// 마틸다 손키스 하트 연출(Terry 2026-11-29). 타임라인·단계는 lib/matildaKissDeath.js.
//
// 마틸다 즉사 동안 GameCanvas는 frameloop='never'로 월드를 그 자리에 얼린다(게임 로직 useFrame이
// 하나도 돌지 않는다 = 점수·XP·줍기·적 이동 없음). 이 컴포넌트만 자기 rAF로 하트·마틸다 팔·버스트를
// 갱신하고 gl.render를 직접 부른다. 카메라는 건드리지 않는다(줌 불변).
// 탭이 숨으면 rAF가 멈추고, 돌아오면 같은 시작 시각 기준으로 이어서(또는 끝난 상태로) 그린다.
// 매 프레임 할당 없음: 벡터·행렬은 마운트 때 한 번 만든다. 지오메트리·재질은 언마운트에 dispose.

const HEART_COLOR = 0xff4f9a
const BURST_COLOR = 0xff8cc0
const HEART_SIZE = 0.62
const HEART_ARC_HEIGHT = 1.1
const BURST_COUNT = 10
const BURST_RADIUS = 1.15
const FLASH_MAX_SCALE = 1.35
const ROSARI_CHEST_Y = PLAYER_MESH_WORLD_HEIGHT * 0.55

function createHeartGeometry() {
  // 하트 외곽(두 둥근 혹 + 아래 꼭짓점). 커브 분할을 낮게 둬서 로우폴리 카툰 느낌.
  const shape = new THREE.Shape()
  shape.moveTo(0, -0.5)
  shape.bezierCurveTo(-0.15, -0.32, -0.55, -0.12, -0.55, 0.15)
  shape.bezierCurveTo(-0.55, 0.42, -0.2, 0.52, 0, 0.28)
  shape.bezierCurveTo(0.2, 0.52, 0.55, 0.42, 0.55, 0.15)
  shape.bezierCurveTo(0.55, -0.12, 0.15, -0.32, 0, -0.5)
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.18,
    curveSegments: 6,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 1,
  })
  geometry.center()
  return geometry
}

export default function MatildaKissDeathFx({ active }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)

  const resources = useMemo(() => {
    const geometry = createHeartGeometry()
    const heartMat = toonMat(HEART_COLOR, 0.38)
    // 하트는 캐릭터 위를 지나므로 공용 외곽선(stencil로 캐릭터 위 외곽선을 지움)을 쓰면 테두리가 사라진다.
    // 공용 외곽선 색·불투명도는 그대로 두고 stencil 테스트만 끈 전용 재질을 쓴다.
    const heartOutline = outlineMat(0.96)
    heartOutline.stencilWrite = false
    const burstMat = toonMat(BURST_COLOR, 0.5)
    const flashGeometry = new THREE.SphereGeometry(0.5, 12, 8)
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
    // 버스트 방향: 화면 평면(카메라 기준) 위의 고른 원 + 약간의 흔들림. 마운트 때 한 번만 계산한다.
    const burstDirs = new Float32Array(BURST_COUNT * 2)
    for (let i = 0; i < BURST_COUNT; i += 1) {
      const a = (i / BURST_COUNT) * Math.PI * 2 + (i % 2 ? 0.18 : -0.12)
      burstDirs[i * 2] = Math.cos(a)
      burstDirs[i * 2 + 1] = Math.sin(a)
    }
    return {
      geometry, heartMat, heartOutline, burstMat, flashGeometry, flashMat, burstDirs,
      frame: { lipsBlend: 0, blowBlend: 0, heartT: -1, burstT: -1 },
      from: new THREE.Vector3(),
      to: new THREE.Vector3(),
      tmp: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      dummy: new THREE.Object3D(),
      launched: false,
    }
  }, [])

  useEffect(() => () => {
    resources.geometry.dispose()
    resources.heartMat.dispose()
    resources.heartOutline.dispose()
    resources.burstMat.dispose()
    resources.flashGeometry.dispose()
    resources.flashMat.dispose()
  }, [resources])

  const heartRef = useRef(null)
  const burstRef = useRef(null)
  const flashRef = useRef(null)

  useEffect(() => {
    const heart = heartRef.current
    const burst = burstRef.current
    const flash = flashRef.current
    const hideAll = () => {
      if (heart) heart.visible = false
      if (burst) burst.visible = false
      if (flash) flash.visible = false
    }
    hideAll()
    if (!active) return undefined

    const r = resources
    r.launched = false
    let rafId = 0
    let stopped = false

    const tick = () => {
      if (stopped) return
      const startedAt = getMatildaKissStartedAtMs()
      const elapsed = startedAt == null ? 0 : performance.now() - startedAt
      sampleMatildaKissFrame(elapsed, r.frame)
      const rig = getMatildaKissRig()
      if (rig) rig.applyPose(r.frame.lipsBlend, r.frame.blowBlend)

      // 하트 출발점은 손키스 순간의 입술(없으면 손) 위치로 한 번 고정한다.
      if (r.frame.heartT >= 0 && !r.launched) {
        const ok = rig && (rig.mouthWorldPosition(r.from) || rig.handWorldPosition(r.from))
        if (!ok) r.from.set(playerPos.x, ROSARI_CHEST_Y + 1, playerPos.z - 2)
        r.launched = true
      }
      r.to.set(playerPos.x, ROSARI_CHEST_Y, playerPos.z)

      // 카메라를 향하는 평면 축(버스트용). 카메라는 읽기만 한다.
      r.right.set(1, 0, 0).applyQuaternion(camera.quaternion)
      r.up.set(0, 1, 0).applyQuaternion(camera.quaternion)

      if (heart) {
        const t = r.frame.heartT
        heart.visible = t >= 0
        if (t >= 0) {
          const e = t * t * (3 - 2 * t)
          heart.position.lerpVectors(r.from, r.to, e)
          heart.position.y += Math.sin(Math.PI * t) * HEART_ARC_HEIGHT
          const pop = t < 0.15 ? t / 0.15 : 1
          const pulse = 1 + Math.sin(t * Math.PI * 6) * 0.08
          heart.scale.setScalar(HEART_SIZE * pop * pulse)
          heart.quaternion.copy(camera.quaternion)
          heart.rotateZ(Math.sin(t * Math.PI * 4) * 0.25)
        }
      }

      const b = r.frame.burstT
      if (burst) {
        burst.visible = b >= 0
        if (b >= 0) {
          const spread = 1 - (1 - b) ** 3
          const s = 0.26 * (1 - b * 0.85)
          for (let i = 0; i < BURST_COUNT; i += 1) {
            const dx = r.burstDirs[i * 2]
            const dy = r.burstDirs[i * 2 + 1]
            r.tmp.copy(r.to)
              .addScaledVector(r.right, dx * BURST_RADIUS * spread)
              .addScaledVector(r.up, dy * BURST_RADIUS * spread + b * 0.25)
            r.dummy.position.copy(r.tmp)
            r.dummy.quaternion.copy(camera.quaternion)
            r.dummy.rotateZ(dx * 0.6)
            r.dummy.scale.setScalar(s)
            r.dummy.updateMatrix()
            burst.setMatrixAt(i, r.dummy.matrix)
          }
          burst.instanceMatrix.needsUpdate = true
        }
      }
      if (flash) {
        const f = b >= 0 && b < 0.45 ? b / 0.45 : -1
        flash.visible = f >= 0
        if (f >= 0) {
          flash.position.copy(r.to)
          flash.scale.setScalar(FLASH_MAX_SCALE * (0.35 + f * 0.65))
          r.flashMat.opacity = 0.85 * (1 - f)
        }
      }

      gl.render(scene, camera)
      if (elapsed < MATILDA_KISS_RENDER_UNTIL_MS) {
        rafId = requestAnimationFrame(tick)
      } else {
        hideAll()
        gl.render(scene, camera)
      }
    }
    rafId = requestAnimationFrame(tick)

    return () => {
      stopped = true
      cancelAnimationFrame(rafId)
      hideAll()
    }
  }, [active, resources, gl, scene, camera])

  const outline = inflateScale(1.12)
  return (
    <>
      <group ref={heartRef} visible={false} renderOrder={20}>
        <mesh geometry={resources.geometry} material={resources.heartOutline} scale={[outline, outline, outline]} renderOrder={20} />
        <mesh geometry={resources.geometry} material={resources.heartMat} renderOrder={21} />
      </group>
      <instancedMesh ref={burstRef} args={[resources.geometry, resources.burstMat, BURST_COUNT]} visible={false} frustumCulled={false} renderOrder={22} />
      <mesh ref={flashRef} geometry={resources.flashGeometry} material={resources.flashMat} visible={false} renderOrder={23} />
    </>
  )
}
