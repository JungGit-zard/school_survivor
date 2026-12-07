// Stage 6 스토리 컷의 배우들(Terry 2026-12-07): 노란 머리 남학생(이름 ???)과 그의 유니크 무기 리모콘 스포츠카.
// - 학생: 스테이지에 쓰러져 있는 학생(StageObjects/UnconsciousStudent.jsx)과 같은 박스 비율·같은 교복 색
//   (SCHOOL_STUDENT_COLORS: 남색 재킷·빨간 넥타이·금색 배지·회색 바지·검은 구두)을 그대로 입고, 같은 툰 재질 + 외곽선을 쓴다.
//   서 있는 자세로 팔·다리에 관절 그룹을 두어 컷이 매 프레임 포즈를 준다. 머리만 노란색으로 바꾸고 옆으로 넘긴 앞머리.
//   얼굴: '절차적 그리기'(E07 SDF 셰이더 얼굴, ProceduralFaceTestZombie.jsx) 방식 — 텍스처 없이 UV 거리장으로
//   또렷한 눈(하이라이트)·짙은 눈썹·작은 코·자신 있는 미소를 그린다.
// - 커터칼: 로자리 무기의 BoxCutterModel(Weapons/BoxCutter.jsx, Studio 'weapon-box-cutter' 튜닝 포함)을 그대로 손에 쥔다.
// - 리모콘 스포츠카: 레포에 RC/장난감 차 모델이 없고 슬테라(SlteraCar)는 운전자 니쿠오가 차체 메시에 병합돼 있어
//   줄여 쓸 수 없다 → 저폴리 툰 박스로 새로 만든다(빨간 차체·흰 줄·검은 바퀴·스포일러·안테나, 외곽선).
// 컷 전용 그림이다: 게임플레이 무기 풀·카드에 들어가지 않는다.
import { useMemo } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import {
  getPropOutlineScale,
  getStagePropDepthWritingToonMaterial,
  getStagePropOutlineMaterial,
  getStagePropOutlineUserData,
  STAGE_PROP_SHARED_OUTLINE_RENDERING,
  STAGE_PROP_SHARED_SURFACE_RENDERING,
  STAGE_PROP_UNIT_BOX_GEOMETRY,
} from '../StageObjects/propRendering.js'
import { SCHOOL_STUDENT_COLORS } from '../StageObjects/UnconsciousStudent.jsx'
import { BoxCutterModel } from '../Weapons/BoxCutter.jsx'
import { getCachedBoxGeo, getCachedCylinderGeo, getCachedToonMat, getSharedOutlineMat, inflateScale } from '../../lib/toon.js'

// 쓰러진 학생 배치 배율(stageObjectPlacements.js의 0.3673)과 같다 — 같은 학교 학생 키.
export const STRANGER_STUDENT_SCALE = 0.3673
export const STRANGER_HAIR_COLOR = 0xf6cf36

const noRaycast = () => null

function Box({ position = [0, 0, 0], rotation = [0, 0, 0], scale, material, outline }) {
  return (
    <group position={position} rotation={rotation}>
      <mesh {...STAGE_PROP_SHARED_SURFACE_RENDERING} scale={scale} material={material} geometry={STAGE_PROP_UNIT_BOX_GEOMETRY} raycast={noRaycast} />
      <mesh {...STAGE_PROP_SHARED_OUTLINE_RENDERING} userData={getStagePropOutlineUserData()} scale={getPropOutlineScale(scale)} material={outline} geometry={STAGE_PROP_UNIT_BOX_GEOMETRY} raycast={noRaycast} />
    </group>
  )
}

const FACE_VERTEX_SHADER = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

// 잘생긴 얼굴: 약간 갸름하게 올라간 눈(흰 하이라이트 두 점), 곧고 짙은 눈썹, 콧대 한 줄, 한쪽이 올라간 미소.
const FACE_FRAGMENT_SHADER = `
  uniform float uTime;
  varying vec2 vUv;

  float softCircle(vec2 point, vec2 center, vec2 radius) {
    vec2 normalized = (point - center) / radius;
    return 1.0 - smoothstep(0.82, 1.0, dot(normalized, normalized));
  }

  float softLine(vec2 point, vec2 start, vec2 end, float width) {
    vec2 segment = end - start;
    float projection = clamp(dot(point - start, segment) / dot(segment, segment), 0.0, 1.0);
    return 1.0 - smoothstep(width * 0.7, width, length(point - (start + segment * projection)));
  }

  void main() {
    vec2 point = vUv - 0.5;
    float blink = pow(max(0.0, sin(uTime * 0.9 + 1.3)), 40.0);
    float eyeH = mix(0.085, 0.01, blink);
    float leftEye = softCircle(point, vec2(-0.16, 0.03), vec2(0.07, eyeH));
    float rightEye = softCircle(point, vec2(0.16, 0.03), vec2(0.07, eyeH));
    float eyes = clamp(leftEye + rightEye, 0.0, 1.0);
    float shine = (softCircle(point, vec2(-0.135, 0.06), vec2(0.022, 0.022)) + softCircle(point, vec2(0.185, 0.06), vec2(0.022, 0.022))
      + softCircle(point, vec2(-0.18, 0.0), vec2(0.011, 0.011)) + softCircle(point, vec2(0.14, 0.0), vec2(0.011, 0.011))) * (1.0 - blink);
    float lash = softLine(point, vec2(-0.235, 0.075), vec2(-0.085, 0.1), 0.016) + softLine(point, vec2(0.085, 0.1), vec2(0.235, 0.075), 0.016);
    float brows = softLine(point, vec2(-0.25, 0.2), vec2(-0.075, 0.175), 0.022) + softLine(point, vec2(0.075, 0.175), vec2(0.25, 0.2), 0.022);
    float nose = softLine(point, vec2(0.005, 0.0), vec2(0.02, -0.085), 0.011);
    float smile = softLine(point, vec2(-0.09, -0.17), vec2(0.03, -0.19), 0.016) + softLine(point, vec2(0.03, -0.19), vec2(0.11, -0.15), 0.016);
    float dark = clamp(max(max(brows, lash), max(nose, smile)), 0.0, 1.0);
    vec3 color = vec3(0.0);
    color = mix(color, vec3(0.13, 0.2, 0.42), eyes);
    color = mix(color, vec3(0.16, 0.09, 0.05), dark);
    color = mix(color, vec3(1.0), clamp(shine, 0.0, 1.0) * eyes);
    float alpha = max(max(eyes, dark), 0.0);
    gl_FragColor = vec4(color, alpha);
  }
`

function StrangerFace() {
  const uniforms = useMemo(() => ({ uTime: { value: 0 } }), [])
  useFrame(({ clock }) => { uniforms.uTime.value = clock.getElapsedTime() })
  return (
    <mesh position={[0, 2.03, 0.202]} renderOrder={22} raycast={noRaycast} userData={{ studioNonFocusable: true, studioNonTunable: true }}>
      <planeGeometry args={[0.46, 0.38]} />
      <shaderMaterial uniforms={uniforms} vertexShader={FACE_VERTEX_SHADER} fragmentShader={FACE_FRAGMENT_SHADER} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

/**
 * 서 있는 노란 머리 남학생. parts(ref 객체)에 관절 그룹(body, head, armL, armR, legL, legR)을 등록한다.
 * 모델 좌표: 발바닥 y=0, 앞 = +z. 바깥 그룹이 STRANGER_STUDENT_SCALE을 준다.
 */
export function StrangerStudentModel({ parts }) {
  const c = SCHOOL_STUDENT_COLORS
  const mats = useMemo(() => ({
    skin: getStagePropDepthWritingToonMaterial(c.skin, 0.12),
    hair: getStagePropDepthWritingToonMaterial(STRANGER_HAIR_COLOR, 0.16),
    uniform: getStagePropDepthWritingToonMaterial(c.uniform, 0.12),
    pants: getStagePropDepthWritingToonMaterial(c.pants, 0.06),
    shoe: getStagePropDepthWritingToonMaterial(c.shoe, 0.02),
    tie: getStagePropDepthWritingToonMaterial(c.tie, 0.08),
    badge: getStagePropDepthWritingToonMaterial(c.badge, 0.12),
    outline: getStagePropOutlineMaterial(0.96, 0x130d0d),
  }), [c])
  const reg = (key) => (node) => { if (node) parts.current[key] = node }
  const o = mats.outline
  return (
    <group scale={STRANGER_STUDENT_SCALE}>
      {/* 다리: 엉덩이(y 1.02) 관절 */}
      <group ref={reg('legL')} position={[-0.17, 1.02, 0]}>
        <Box position={[0, -0.41, 0]} scale={[0.24, 0.82, 0.22]} material={mats.pants} outline={o} />
        <Box position={[0, -0.92, 0.05]} scale={[0.27, 0.2, 0.34]} material={mats.shoe} outline={o} />
      </group>
      <group ref={reg('legR')} position={[0.17, 1.02, 0]}>
        <Box position={[0, -0.41, 0]} scale={[0.24, 0.82, 0.22]} material={mats.pants} outline={o} />
        <Box position={[0, -0.92, 0.05]} scale={[0.27, 0.2, 0.34]} material={mats.shoe} outline={o} />
      </group>
      <group ref={reg('body')} position={[0, 1.02, 0]}>
        {/* 상체: 같은 교복 재킷·넥타이·배지 */}
        <Box position={[0, 0.39, 0]} scale={[0.62, 0.78, 0.28]} material={mats.uniform} outline={o} />
        <Box position={[0, 0.55, 0.15]} scale={[0.14, 0.4, 0.04]} material={mats.tie} outline={o} />
        <Box position={[0.2, 0.58, 0.155]} scale={[0.09, 0.09, 0.035]} material={mats.badge} outline={o} />
        {/* 팔: 어깨(y 0.72) 관절. 오른손에 로자리와 같은 커터칼. */}
        <group ref={reg('armL')} position={[-0.41, 0.72, 0]}>
          <Box position={[0, -0.32, 0]} scale={[0.18, 0.66, 0.2]} material={mats.uniform} outline={o} />
          <Box position={[0, -0.72, 0]} scale={[0.2, 0.2, 0.2]} material={mats.skin} outline={o} />
        </group>
        <group ref={reg('armR')} position={[0.41, 0.72, 0]}>
          <Box position={[0, -0.32, 0]} scale={[0.18, 0.66, 0.2]} material={mats.uniform} outline={o} />
          <Box position={[0, -0.72, 0]} scale={[0.2, 0.2, 0.2]} material={mats.skin} outline={o} />
          {/* 커터칼: 손에서 앞(+z)으로 칼날이 나간다. 부모 배율을 되돌려 로자리 손의 칼과 비슷한 크기로 쥔다. */}
          <group position={[0, -0.76, 0.12]} scale={1 / STRANGER_STUDENT_SCALE * 0.82}>
            <BoxCutterModel />
          </group>
        </group>
        {/* 머리: 목(y 0.78) 관절 */}
        <group ref={reg('head')} position={[0, 0.78, 0]}>
          <group position={[0, -1.8, 0]}>
            <Box position={[0, 2.03, 0]} scale={[0.5, 0.42, 0.38]} material={mats.skin} outline={o} />
            <StrangerFace />
            {/* 노란 머리: 윗덩이 + 뒷머리 + 옆머리 + 한쪽으로 넘긴 앞머리 + 삐죽한 끝 두 가닥 */}
            <Box position={[0, 2.29, -0.01]} scale={[0.56, 0.16, 0.44]} material={mats.hair} outline={o} />
            <Box position={[0, 2.12, -0.2]} scale={[0.54, 0.36, 0.1]} material={mats.hair} outline={o} />
            <Box position={[-0.27, 2.14, -0.02]} rotation={[0, 0, -0.08]} scale={[0.08, 0.28, 0.36]} material={mats.hair} outline={o} />
            <Box position={[0.27, 2.14, -0.02]} rotation={[0, 0, 0.08]} scale={[0.08, 0.28, 0.36]} material={mats.hair} outline={o} />
            <Box position={[-0.1, 2.21, 0.19]} rotation={[0, 0, -0.42]} scale={[0.34, 0.1, 0.08]} material={mats.hair} outline={o} />
            <Box position={[0.13, 2.25, 0.19]} rotation={[0, 0, -0.2]} scale={[0.22, 0.08, 0.08]} material={mats.hair} outline={o} />
            <Box position={[0.12, 2.4, 0.02]} rotation={[0.2, 0, -0.5]} scale={[0.12, 0.14, 0.12]} material={mats.hair} outline={o} />
            <Box position={[-0.08, 2.41, -0.08]} rotation={[-0.2, 0, 0.45]} scale={[0.11, 0.13, 0.11]} material={mats.hair} outline={o} />
          </group>
        </group>
      </group>
    </group>
  )
}

// ── 리모콘 스포츠카 ─────────────────────────────────────────────────────
const RC = Object.freeze({ body: 0xe5332c, stripe: 0xfaf6ec, glass: 0x22303f, tire: 0x17171a, rim: 0xb9c0c8, antennaTip: 0xffd23a })
const RC_PARTS = Object.freeze([
  // [크기, 위치, 회전, 색, 외곽선]
  [[0.3, 0.075, 0.56], [0, 0.085, 0], [0, 0, 0], 'body', true],
  [[0.27, 0.05, 0.17], [0, 0.105, 0.255], [0.32, 0, 0], 'body', true],
  [[0.2, 0.075, 0.19], [0, 0.155, -0.03], [0, 0, 0], 'glass', true],
  [[0.07, 0.078, 0.57], [0, 0.088, 0], [0, 0, 0], 'stripe', false],
  [[0.34, 0.022, 0.08], [0, 0.205, -0.25], [0, 0, 0], 'body', true],
  [[0.025, 0.07, 0.03], [-0.1, 0.165, -0.25], [0, 0, 0], 'tire', false],
  [[0.025, 0.07, 0.03], [0.1, 0.165, -0.25], [0, 0, 0], 'tire', false],
  [[0.012, 0.2, 0.012], [0.11, 0.22, -0.18], [-0.25, 0, 0], 'tire', false],
  [[0.03, 0.03, 0.03], [0.11, 0.32, -0.205], [0, 0, 0], 'antennaTip', false],
])
const RC_WHEELS = Object.freeze([[-0.165, 0.17], [0.165, 0.17], [-0.165, -0.18], [0.165, -0.18]])

/** 작은 장난감 RC 스포츠카. 앞 = +z, 바닥 y=0. wheelsRef에 바퀴 그룹을 등록하면 컷이 굴린다. */
export function RcSportsCar({ wheelsRef = null }) {
  const outline = getSharedOutlineMat()
  return (
    <group name="stage6-stranger-rc-car">
      {RC_PARTS.map(([size, position, rotation, color, outlined], index) => {
        const geometry = getCachedBoxGeo(...size)
        return (
          <group key={index} position={position} rotation={rotation}>
            <mesh renderOrder={2} geometry={geometry} material={getCachedToonMat(RC[color], color === 'antennaTip' ? 0.4 : 0.14)} raycast={noRaycast} />
            {outlined && <mesh renderOrder={1} geometry={geometry} material={outline} scale={inflateScale([1.12, 1.25, 1.08])} userData={{ studioRenderOutline: true }} raycast={noRaycast} />}
          </group>
        )
      })}
      {RC_WHEELS.map(([x, z], index) => (
        <group key={`w${index}`} position={[x, 0.06, z]} ref={(node) => { if (node && wheelsRef) wheelsRef.current[index] = node }}>
          <group rotation={[0, 0, Math.PI / 2]}>
            <mesh renderOrder={2} geometry={getCachedCylinderGeo(0.062, 0.062, 0.055, 10)} material={getCachedToonMat(RC.tire, 0.04)} raycast={noRaycast} />
            <mesh renderOrder={1} geometry={getCachedCylinderGeo(0.062, 0.062, 0.055, 10)} material={outline} scale={inflateScale([1.14, 1.12, 1.14])} userData={{ studioRenderOutline: true }} raycast={noRaycast} />
            <mesh renderOrder={3} geometry={getCachedCylinderGeo(0.028, 0.028, 0.06, 8)} material={getCachedToonMat(RC.rim, 0.1)} raycast={noRaycast} />
          </group>
        </group>
      ))}
    </group>
  )
}

// 커터칼 베기 빛(로자리 커터칼과 같은 L자 리본 지오메트리). 재질만 이 컷 소유.
export function createStrangerSlashMaterial() {
  return new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })
}
