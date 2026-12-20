// Stage 6 스토리 컷의 배우들(Terry 2026-12-07 → 12-09 "노란머리 미남학생 만들어서"): 노란 머리 미남 학생(이름 ???),
// 그의 유니크 무기 장난감 RC 스포츠카, 손에 든 RC 리모콘.
// - 학생: 로자리 표준(PLAYER_v9_final.glb + PlayerV9Model)과 같은 방식의 새 GLB(assets/models/STRANGER_STUDENT_v1.glb).
//   Blender 5.2 헤드리스 스크립트로 만든 치비 비율 저폴리 모델(약 4.2k 삼각형, 메시 17개) — 둥근 머리 + 덩어리 진 금발
//   (앞머리 네 가닥·옆머리·뒤로 넘긴 정수리 세 덩어리), 같은 학교 남학생 교복(SCHOOL_STUDENT_COLORS: 남색 재킷·흰 셔츠 깃·
//   빨간 넥타이·금색 배지·회색 바지·검은 구두). 소스와 빌드 스크립트: F:\ezs-work\backup\stranger-student-20261209\.
//   리깅은 로자리처럼 피벗 그룹(grp_head·grp_armL/R·grp_legL/R) — 스키닝 없이 컷이 매 프레임 회전으로 포즈를 준다.
//   재질은 로자리와 같은 툰 재질 + 같은 인버티드 헐 외곽선(addPlayerV9Outlines, 게임플레이 두께)으로 바꿔 끼운다.
//   얼굴: '절차적 그리기'(SDF 셰이더) — 머리 앞면에 붙은 UV 패치(Decal_face)에 텍스처 없이 날렵한 눈(홍채·동공·하이라이트 둘,
//   굵은 윗눈썹 라인), 곧은 눈썹, 작은 코, 한쪽이 올라간 자신 있는 미소를 그린다.
// - 커터칼: 로자리 무기의 BoxCutterModel(Weapons/BoxCutter.jsx)을 그대로 오른손에 쥔다.
// - 리모콘: 왼손에 쥔 작은 장난감 조종기(몸체·스틱 둘·안테나, 툰 + 외곽선). 싸우는 동안에도 계속 왼손에 쥐고 있다.
// - RC 스포츠카: 저폴리 툰 박스(빨간 차체·흰 줄·검은 바퀴·스포일러·안테나, 외곽선).
// 컷 전용 그림이다: 게임플레이 무기 풀·카드에 들어가지 않는다. 언마운트 때 이 복제가 만든 재질·외곽선 지오메트리를 해제한다.
import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { createPortal, useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { BoxCutterModel } from '../Weapons/BoxCutter.jsx'
import { PLAYER_V9_SCALE } from '../PlayerV9Model.jsx'
import { PLAYER_OUTLINE_THICKNESS, addPlayerV9Outlines } from '../../lib/playerV9Outline.js'
import { getCachedBoxGeo, getCachedCylinderGeo, getCachedToonMat, getSharedOutlineMat, inflateScale, toonMat } from '../../lib/toon.js'
import strangerStudentUrl from '../../assets/models/STRANGER_STUDENT_v1.glb?url'

export const STRANGER_STUDENT_MODEL_URL = strangerStudentUrl
// 로자리 게임플레이 배율과 같다(PlayerV9Model gameplay = PLAYER_V9_SCALE × 0.9). 모델 원본 키가 3.2라 로자리(3.09)보다 조금 크다.
export const STRANGER_STUDENT_SCALE = PLAYER_V9_SCALE * 0.9
export const STRANGER_HAIR_COLOR = 0xf6cf36
export const STRANGER_STUDENT_PARTS = Object.freeze({
  body: 'grp_body',
  head: 'grp_head',
  armL: 'grp_armL',
  armR: 'grp_armR',
  legL: 'grp_legL',
  legR: 'grp_legR',
})
// 손 위치(팔 피벗 그룹 기준, 모델 원본 단위).
const HAND_R = [0.07, -0.69, 0.02]
const HAND_L = [-0.07, -0.69, 0.02]

const noRaycast = () => null

export function preloadStrangerStudentModel() {
  useGLTF.preload(STRANGER_STUDENT_MODEL_URL)
}

const FACE_VERTEX_SHADER = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

// q: 얼굴 패치 위 월드 단위 좌표(원점 = 두 눈 사이, +x = 화면 오른쪽, +y = 위). 패치 UV는 머리 앞면 ±0.92rad × -0.72~0.36rad.
const FACE_FRAGMENT_SHADER = `
  uniform float uTime;
  varying vec2 vUv;

  float ell(vec2 p, vec2 c, vec2 r) {
    vec2 n = (p - c) / r;
    return 1.0 - smoothstep(0.78, 1.0, dot(n, n));
  }
  float seg(vec2 p, vec2 a, vec2 b, float w) {
    vec2 s = b - a;
    float h = clamp(dot(p - a, s) / dot(s, s), 0.0, 1.0);
    return 1.0 - smoothstep(w * 0.55, w, length(p - (a + s * h)));
  }

  void main() {
    vec2 q = vec2((vUv.x - 0.5) * 0.975, (vUv.y - 0.48) * 0.52);
    float blink = pow(max(0.0, sin(uTime * 0.85 + 1.3)), 60.0);
    float eyeH = mix(0.09, 0.006, blink);
    vec3 col = vec3(0.0);
    float alpha = 0.0;
    for (int i = 0; i < 2; i++) {
      float s = i == 0 ? -1.0 : 1.0;
      vec2 e = q - vec2(0.185 * s, 0.0);
      e.x *= s; // +x = 눈꼬리 쪽
      float eye = ell(e, vec2(0.0, -0.004), vec2(0.075, eyeH));
      float iris = ell(e, vec2(-0.006, -0.01), vec2(0.053, eyeH * 0.97)) * eye;
      float pupil = ell(e, vec2(-0.006, -0.006), vec2(0.024, eyeH * 0.5)) * eye;
      float hi = (ell(e, vec2(0.024, 0.036), vec2(0.021, 0.023)) + ell(e, vec2(-0.024, -0.042), vec2(0.011, 0.011))) * eye * (1.0 - blink);
      // 날렵한 윗눈꺼풀 라인(눈꼬리 쪽이 조금 올라가고 끝이 살짝 삐친다) + 짧은 아래 속눈썹
      float lidY = mix(0.0, -0.085, blink);
      float lid = seg(e, vec2(-0.085, 0.07 + lidY), vec2(0.07, 0.092 + lidY), 0.026) + seg(e, vec2(0.07, 0.092 + lidY), vec2(0.108, 0.072 + lidY), 0.017);
      float low = seg(e, vec2(0.025, -0.09), vec2(0.072, -0.068), 0.01) * (1.0 - blink);
      // 곧고 짙은 눈썹(안쪽이 조금 낮아 자신 있는 인상)
      float brow = seg(e, vec2(-0.09, 0.128), vec2(0.085, 0.152), 0.02);
      vec3 irisCol = mix(vec3(0.06, 0.16, 0.36), vec3(0.2, 0.5, 0.82), smoothstep(0.06, -0.08, e.y));
      col = mix(col, vec3(0.98, 0.98, 1.0), eye * (1.0 - alpha));
      alpha = max(alpha, eye);
      col = mix(col, irisCol, iris);
      col = mix(col, vec3(0.03, 0.05, 0.14), pupil);
      col = mix(col, vec3(1.0), clamp(hi, 0.0, 1.0));
      float dark = clamp(lid + low, 0.0, 1.0);
      col = mix(col, vec3(0.14, 0.08, 0.05), dark);
      col = mix(col, vec3(0.5, 0.33, 0.1), brow);
      alpha = max(alpha, max(dark, brow));
    }
    float nose = seg(q, vec2(0.006, -0.1), vec2(0.016, -0.14), 0.009) * 0.55;
    float smile = seg(q, vec2(-0.07, -0.222), vec2(0.03, -0.234), 0.013) + seg(q, vec2(0.03, -0.234), vec2(0.082, -0.204), 0.013);
    col = mix(col, vec3(0.72, 0.45, 0.36), nose);
    col = mix(col, vec3(0.42, 0.16, 0.13), clamp(smile, 0.0, 1.0));
    alpha = max(alpha, max(nose, clamp(smile, 0.0, 1.0)));
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`

// 얼굴 셰이더 재질. 학생 복제(아래)와 스토리 컷 진입 예열 스텁(Stage6StoryScene.jsx registerPrewarm)이 같은 함수로 만든다 —
// 셰이더 원문·설정이 같아야 예열한 프로그램을 컷이 그대로 쓴다(2026-12-20 쓸기: 컷 시작 +1.8 s 컴파일).
export function createStrangerFaceMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: FACE_VERTEX_SHADER,
    fragmentShader: FACE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
}

// GLB 복제 → 툰 재질 + 외곽선 + 셰이더 얼굴. 반환: { scene, parts, dispose }.
function buildStrangerClone(source) {
  const scene = source.clone(true)
  const materials = new Set()
  const geometries = new Set()
  let faceMaterial = null
  scene.traverse((object) => {
    if (!object.isMesh) return
    object.frustumCulled = false
    object.raycast = noRaycast
    if (object.name.startsWith('Decal_face')) {
      faceMaterial = createStrangerFaceMaterial()
      object.material = faceMaterial
      object.renderOrder = 95
      return
    }
    const color = object.material?.color ?? new THREE.Color(0xffffff)
    const material = toonMat(color, object.material?.name === 'hair_blond' ? 0.16 : 0.1)
    material.stencilRef = 3
    object.material = material
  })
  addPlayerV9Outlines(scene, PLAYER_OUTLINE_THICKNESS)
  scene.traverse((object) => {
    if (!object.isMesh) return
    if (object.material) materials.add(object.material)
    if (object.userData.studioRenderOutline) geometries.add(object.geometry)
  })
  const parts = {}
  for (const [key, nodeName] of Object.entries(STRANGER_STUDENT_PARTS)) {
    parts[key] = scene.getObjectByName(nodeName) ?? null
  }
  return {
    scene,
    parts,
    faceMaterial,
    dispose() {
      materials.forEach((material) => material.dispose())
      geometries.forEach((geometry) => geometry.dispose())
    },
  }
}

/**
 * 노란 머리 미남 학생. parts(ref 객체)에 관절 그룹(body, head, armL, armR, legL, legR)을 등록한다.
 * 좌표: 발바닥 y=0, 앞 = +z. 오른손 커터칼, 왼손 리모콘.
 */
export function StrangerStudentModel({ parts }) {
  const gltf = useGLTF(STRANGER_STUDENT_MODEL_URL)
  const clone = useMemo(() => buildStrangerClone(gltf.scene), [gltf.scene])
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (parts) parts.current = clone.parts
    setReady(true)
    return () => clone.dispose()
  }, [clone, parts])
  useFrame(({ clock }) => {
    if (clone.faceMaterial) clone.faceMaterial.uniforms.uTime.value = clock.getElapsedTime()
  })
  return (
    <group scale={STRANGER_STUDENT_SCALE} name="stage6-stranger-student">
      <primitive object={clone.scene} />
      {ready && clone.parts.armR && createPortal(
        // 커터칼: 손에서 앞(+z)으로 칼날이 나간다. 장난감 리모콘과 어울리는 크기(월드 ≈ 0.5배).
        <group position={HAND_R} rotation={[0.1, 0, 0]} scale={0.5 / STRANGER_STUDENT_SCALE}>
          <BoxCutterModel />
        </group>,
        clone.parts.armR,
      )}
      {ready && clone.parts.armL && createPortal(
        <group position={HAND_L} rotation={[0.35, 0, 0]}>
          <RcRemote />
        </group>,
        clone.parts.armL,
      )}
    </group>
  )
}

// ── RC 리모콘(모델 원본 단위, 손에 쥔 채로) ─────────────────────────────
const REMOTE = Object.freeze({ body: 0x353b48, stick: 0x16181d, knob: 0xe5332c, antenna: 0x16181d, tip: 0xffd23a })
const REMOTE_PARTS = Object.freeze([
  // [크기, 위치, 회전, 색, 외곽선]
  [[0.3, 0.1, 0.24], [0, 0.0, 0.1], [0, 0, 0], 'body', true],
  [[0.05, 0.09, 0.05], [-0.07, 0.08, 0.13], [0.2, 0, 0], 'stick', false],
  [[0.05, 0.09, 0.05], [0.07, 0.08, 0.13], [-0.2, 0, 0], 'stick', false],
  [[0.07, 0.04, 0.07], [-0.07, 0.13, 0.14], [0, 0, 0], 'knob', false],
  [[0.07, 0.04, 0.07], [0.07, 0.13, 0.14], [0, 0, 0], 'knob', false],
  [[0.03, 0.46, 0.03], [0.11, 0.26, 0.0], [-0.35, 0, 0], 'antenna', false],
  [[0.06, 0.06, 0.06], [0.11, 0.47, -0.08], [0, 0, 0], 'tip', false],
])

export function RcRemote() {
  const outline = getSharedOutlineMat()
  return (
    <group name="stage6-stranger-rc-remote">
      {REMOTE_PARTS.map(([size, position, rotation, color, outlined], index) => {
        const geometry = getCachedBoxGeo(...size)
        return (
          <group key={index} position={position} rotation={rotation}>
            <mesh renderOrder={92} geometry={geometry} material={getCachedToonMat(REMOTE[color], color === 'tip' || color === 'knob' ? 0.4 : 0.1)} raycast={noRaycast} />
            {outlined && <mesh renderOrder={91} geometry={geometry} material={outline} scale={inflateScale([1.14, 1.3, 1.14])} userData={{ studioRenderOutline: true }} raycast={noRaycast} />}
          </group>
        )
      })}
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
// 장난감답게 학생 키(≈0.83)에 비해 작게 — 예전(1.0)보다 줄였다.
export const RC_CAR_SCALE = 0.82

/** 작은 장난감 RC 스포츠카. 앞 = +z, 바닥 y=0. wheelsRef에 바퀴 그룹을 등록하면 컷이 굴린다. */
export function RcSportsCar({ wheelsRef = null }) {
  const outline = getSharedOutlineMat()
  return (
    <group name="stage6-stranger-rc-car" scale={RC_CAR_SCALE}>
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
