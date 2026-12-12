// Stage 5 B10 「교감 좀비」 / Stage 6 B05 「교장 선생님 좀비」 — Kenney Mini 보스 메시(Terry 2026-11-21 "둘 다 안 A").
//
// 몸·색판·외곽선은 Mini 좀비(MiniZombieLayer)와 같은 GLB·같은 재질 규약이다. 보스는 한 마리씩이라 인스턴싱 없이 그린다
// (파트 6개 × 몸·외곽선 = 12 + SDF 얼굴 1, 정지 포즈 소품 +2). 게임 수치(HP·속도·크기·접촉 거리·공격)는 건드리지 않는다.
// 포즈는 Enemy.jsx가 넘기는 animPhase(normal/warn/charge/special/stun)를 lib/miniBossRoster.js 포즈 표로 옮겨 보간한다.
// 예전 모델(B10ViceBossMesh, 확장 리그 B05)은 지우지 않는다 — GLB를 읽는 동안·실패 시 ZombieMesh가 그 모델을 대신 그린다.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import miniZombiesUrl from '../assets/models/kenney_mini/mini_zombies_kenney.glb?url'
import { getFlashMat, getToonGradient } from '../lib/toon.js'
import { createOutlineGeometry } from '../lib/projectileZombieShotGeometry.js'
import { getMiniBossAssets } from '../lib/miniBossGeometry.js'
import { B05_CHANT_STRIKE, b05ChantVersePose, createB05ChantVersePose, getMiniBossVisual, isMiniBossPosePropVisible, MINI_BOSS_POSES } from '../lib/miniBossRoster.js'
import { B10_FACE_FRAGMENT_SHADER } from './B10ViceBossMesh.jsx'
import { composeStudioPartOffset, composeStudioPartRotation } from './StudioTunedGroup.jsx'

export const MINI_BOSS_GLB_URL = miniZombiesUrl
const OUTLINE_STENCIL = 1
const disableRaycast = () => null

// Mini 좀비 레이어와 같은 툰 재질·스텐실 외곽선 값(아틀라스 1장당 1벌).
const materialCache = new WeakMap()
export function getMiniBossMaterials(atlas) {
  const key = atlas ?? materialCache
  let entry = materialCache.get(key)
  if (entry) return entry
  const body = new THREE.MeshToonMaterial({ color: 0xffffff, map: atlas ?? null, emissive: 0xffffff, emissiveMap: atlas ?? null, emissiveIntensity: 0.16, gradientMap: getToonGradient() })
  body.name = 'mini-boss-toon'
  body.stencilWrite = true; body.stencilRef = OUTLINE_STENCIL; body.stencilFunc = THREE.AlwaysStencilFunc; body.stencilZPass = THREE.ReplaceStencilOp
  const outline = new THREE.MeshBasicMaterial({ color: 0x050209, side: THREE.BackSide, transparent: true, opacity: 0.96, depthWrite: false })
  outline.name = 'mini-boss-outline'
  outline.stencilWrite = true; outline.stencilRef = OUTLINE_STENCIL; outline.stencilFunc = THREE.NotEqualStencilFunc
  entry = { body, outline }
  materialCache.set(key, entry)
  return entry
}

// B05 엄한 얼굴: 동그란 눈(안경 고리 안), 치켜뜬 눈썹, 훈화하듯 동그랗게 벌린 입. 경고(warn) 때 눈이 공통 경고색(밝은 노랑 #FFDB1A — 2026-12-11 Terry "붉은 눈은 하지 마라", 주황이었다).
// 평소 눈은 순백 vec3(1.0)(2026-12-12 Terry "교장들 눈깔 … 희게 다시 다 바꿔" — 크림색이었다). 타이틀은 calmFace라 늘 평소 눈.
// B10 얼굴 셰이더와 같은 좌표 규약(p.x × 1.27, 눈 ±0.165) — 그래서 같은 얼굴 판 배치를 쓴다. 텍스처 없음.
export const B05_FACE_FRAGMENT_SHADER = /* glsl */`
uniform float uTime;
uniform float uWarn;
varying vec2 vUv;
float cov(float d) { float a = max(fwidth(d), 1e-5) * 0.75; return 1.0 - smoothstep(-a, a, d); }
float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
float sdEll(vec2 p, vec2 c, vec2 r) { vec2 q = (p - c) / r; return (length(q) - 1.0) * min(r.x, r.y); }
float stroke(float d, float w) { return cov(d - max(w, 0.75 * fwidth(d))); }
void main() {
  vec2 p = vUv - 0.5;
  p.x *= 1.27;
  float blink = pow(max(0.0, sin(uTime * 0.7 + 1.3)), 30.0);
  float ry = mix(0.05, 0.008, blink);
  float eyes = max(cov(sdEll(p, vec2(-0.165, 0.035), vec2(0.05, ry))), cov(sdEll(p, vec2(0.165, 0.035), vec2(0.05, ry))));
  float pupils = max(cov(sdEll(p, vec2(-0.165, 0.035), vec2(0.018, min(ry, 0.018)))), cov(sdEll(p, vec2(0.165, 0.035), vec2(0.018, min(ry, 0.018)))));
  float brows = max(stroke(sdSeg(p, vec2(-0.24, 0.13), vec2(-0.1, 0.15)), 0.018), stroke(sdSeg(p, vec2(0.1, 0.15), vec2(0.24, 0.13)), 0.018));
  float talk = 0.5 + 0.5 * sin(uTime * 9.0);
  float mouth = cov(sdEll(p, vec2(0.0, -0.2), vec2(0.05, mix(0.018, 0.04, talk * (0.4 + 0.6 * uWarn)))));
  vec3 eyeColor = mix(vec3(1.0), vec3(1.0, 0.86, 0.1), uWarn);
  vec3 color = vec3(0.0);
  float alpha = 0.0;
  color = mix(color, eyeColor, eyes); alpha = max(alpha, eyes);
  color = mix(color, vec3(0.02), pupils * eyes * (1.0 - uWarn * 0.7));
  color = mix(color, vec3(0.06, 0.04, 0.05), brows); alpha = max(alpha, brows);
  color = mix(color, vec3(0.23, 0.05, 0.05), mouth); alpha = max(alpha, mouth);
  gl_FragColor = vec4(color, alpha);
}
`

// B12 상인회장(2026-12-05 단계 C): 금테 안경 안의 실눈 웃음(위로 굽은 호), 넉살 좋게 벌어진 입꼬리 + 금니 하나, 볼 홍조.
// 경고(warn) 때 눈을 번쩍 뜬다(동그란 경고색 눈). B05·B10과 같은 좌표 규약(p.x × 1.27, 눈 ±0.165). 텍스처 없음.
export const B12_FACE_FRAGMENT_SHADER = /* glsl */`
uniform float uTime;
uniform float uWarn;
varying vec2 vUv;
float cov(float d) { float a = max(fwidth(d), 1e-5) * 0.75; return 1.0 - smoothstep(-a, a, d); }
float sdEll(vec2 p, vec2 c, vec2 r) { vec2 q = (p - c) / r; return (length(q) - 1.0) * min(r.x, r.y); }
float sdArcUp(vec2 p, vec2 c, float R) { vec2 q = p - c; return q.y >= 0.0 ? abs(length(q) - R) : length(vec2(abs(q.x) - R, q.y)); }
float stroke(float d, float w) { return cov(d - max(w, 0.75 * fwidth(d))); }
void main() {
  vec2 p = vUv - 0.5;
  p.x *= 1.27;
  vec3 color = vec3(0.0);
  float alpha = 0.0;
  float cheeks = max(cov(sdEll(p, vec2(-0.27, -0.09), vec2(0.06, 0.035))), cov(sdEll(p, vec2(0.27, -0.09), vec2(0.06, 0.035)))) * 0.55;
  color = mix(color, vec3(0.86, 0.36, 0.34), cheeks); alpha = max(alpha, cheeks);
  float smile = max(stroke(sdArcUp(p, vec2(-0.165, 0.015), 0.06), 0.018), stroke(sdArcUp(p, vec2(0.165, 0.015), 0.06), 0.018));
  float wide = max(cov(sdEll(p, vec2(-0.165, 0.035), vec2(0.055))), cov(sdEll(p, vec2(0.165, 0.035), vec2(0.055))));
  float eyes = mix(smile, wide, uWarn);
  vec3 eyeColor = mix(vec3(0.07, 0.04, 0.05), vec3(1.0, 0.86, 0.1), uWarn);
  color = mix(color, eyeColor, eyes); alpha = max(alpha, eyes);
  float talk = 0.5 + 0.5 * sin(uTime * 6.0);
  float mouth = cov(sdEll(p, vec2(0.0, -0.19), vec2(0.12, mix(0.035, 0.055, talk * (0.4 + 0.6 * uWarn))))) * (1.0 - cov(sdEll(p, vec2(0.0, -0.15), vec2(0.14, 0.045))));
  color = mix(color, vec3(0.23, 0.05, 0.05), mouth); alpha = max(alpha, mouth);
  float tooth = cov(sdEll(p, vec2(0.05, -0.175), vec2(0.022, 0.018))) * mouth;
  color = mix(color, vec3(1.0, 0.8, 0.25), tooth);
  gl_FragColor = vec4(color, alpha);
}
`
const FACE_SHADERS = Object.freeze({ stern: B05_FACE_FRAGMENT_SHADER, merchant: B12_FACE_FRAGMENT_SHADER })

const FACE_VERTEX_SHADER = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

// 얼굴 판 배치(머리 피벗 기준, Kenney 단위). 셰이더 눈 중심(u ±0.165/1.27, v +0.035)이 Kenney 눈 조각 중심
// (male-a·male-d 모두 x ±0.0721, y 0.1417)에 오게 한 값. z = 머리 앞면(0.17, 안경알 포함) 바로 앞.
const EYE_X = 0.0721
const EYE_Y = 0.1417
const FACE_W = EYE_X / (0.165 / 1.27)
const FACE_H = FACE_W * (0.44 / 0.56)
export const MINI_BOSS_FACE_PLANE = Object.freeze({ width: FACE_W, height: FACE_H, position: Object.freeze([0, EYE_Y - 0.035 * FACE_H, 0.176]) })

function MiniBossFace({ type, warn }) {
  const materialRef = useRef(null)
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uWarn: { value: 0 } }), [])
  useFrame(({ clock }, delta) => {
    const material = materialRef.current
    if (!material) return
    material.uniforms.uTime.value = clock.getElapsedTime()
    const current = material.uniforms.uWarn.value
    material.uniforms.uWarn.value = current + ((warn ? 1 : 0) - current) * Math.min(1, delta * 10)
  })
  return (
    <mesh
      name={`miniBoss${type}ProceduralFace`}
      position={MINI_BOSS_FACE_PLANE.position}
      renderOrder={3}
      raycast={disableRaycast}
      userData={{ studioNonFocusable: true, studioNonTunable: true }}
    >
      <planeGeometry args={[MINI_BOSS_FACE_PLANE.width, MINI_BOSS_FACE_PLANE.height]} />
      <shaderMaterial
        ref={materialRef}
        uniforms={uniforms}
        vertexShader={FACE_VERTEX_SHADER}
        fragmentShader={FACE_SHADERS[getMiniBossVisual(type)?.face] ?? B10_FACE_FRAGMENT_SHADER}
        transparent
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  )
}

function PartMesh({ name, geometry, outlineGeometry, materials, hitFlash }) {
  const bodyRef = useRef(null)
  // ZombieMesh·B10ViceBossMesh와 같은 플래시 규약: 히트 순간에만 공유 플래시 재질로 바꿔 끼운다.
  useLayoutEffect(() => {
    const mesh = bodyRef.current
    if (!hitFlash || !mesh) return undefined
    const restore = mesh.material
    mesh.material = getFlashMat()
    mesh.userData.studioNonTunable = true
    return () => { mesh.material = restore; delete mesh.userData.studioNonTunable }
  }, [hitFlash])
  return (
    <>
      {outlineGeometry && (
        <mesh name={`${name}Outline`} renderOrder={1} geometry={outlineGeometry} material={materials.outline} userData={{ studioRenderOutline: true }} raycast={disableRaycast} />
      )}
      <mesh ref={bodyRef} name={name} renderOrder={2} geometry={geometry} material={materials.body} />
    </>
  )
}

function composeRotation(object, axis, target) {
  if (!object) return
  const base = object.userData?.studioPartBaseRotation?.[axis] ?? 0
  object.rotation[axis] = composeStudioPartRotation(object, axis, 0, target - base)
}
function approach(current, target, delta, rate) { return current + (target - current) * Math.min(1, delta * rate) }

const CHANT_KEYS = Object.freeze(['armL', 'armR', 'torso'])

/**
 * GLB 장면을 이미 가진 쪽(테스트·미리보기)이 바로 쓰는 본체.
 * attackStateRef(선택): Enemy.jsx의 확장 공격 상태 ref. B05 교가 제창(b05_p2) 스냅샷이 있으면 그 elapsedMs로 타격 몸 연출을
 * 그린다(읽기만 한다 — 공격 타이밍·피해·범위는 건드리지 않는다). 없으면(미리보기·스튜디오) 예전 그대로.
 * calmFace(선택, 기본 false = 예전 그대로): true면 자세가 warn/charge/special이어도 얼굴은 평소 얼굴(게임에서 걸어 다닐 때의
 * 흰 눈 + 검은 눈동자)이다. 타이틀 진열용(2026-12-11 Terry "타이틀 교장 교감 좀비 눈이 너무 무섭다. 붉은 눈은 하지 마라",
 * "게임화면안의 눈은 완전한 흰색 … 타이틀에서 눈도 흰색") — 타이틀은 자세 때문에 animPhase="charge"를 넘기는데, 그게 얼굴까지
 * 경고색(주황) 눈으로 바꿨다. 게임 보스는 이 값을 넘기지 않으므로 경고 얼굴이 그대로다.
 */
export function MiniBossModel({ type, scene, animPhase = 'normal', hitFlash = false, staticPose = false, attackStateRef = null, calmFace = false }) {
  const visual = getMiniBossVisual(type)
  const assets = useMemo(() => getMiniBossAssets(scene, type, createOutlineGeometry), [scene, type])
  const materials = useMemo(() => getMiniBossMaterials(assets?.map), [assets])
  const nodes = useRef({})
  const reg = (key) => (node) => { if (node) nodes.current[key] = node }
  const rest = MINI_BOSS_POSES[type].normal
  const state = useRef({ armL: [...rest.armL], armR: [...rest.armR], torso: [...rest.torso] })
  const rootRef = useRef(null)
  const chant = useRef(null)
  const stunned = animPhase === 'stun'
  // 확성기 자세(B12 summonCall)에서도 정지 포즈 소품(확성기)을 든다(2026-12-06 threemini — 예전엔 'stun'에서만 보여
  // '떨이 손님 호출' 예고 1초 동안 빈손으로 입에 손만 대고 있었다). 다른 보스는 summonCall이 없어 예전과 같다.
  const megaphonePose = MINI_BOSS_POSES[type]?.summonCall ?? null
  const stunList = useRef(null)
  // 공격 포즈 소품(2026-12-13, miniBossRoster MINI_BOSS_POSE_PROPS): 지금 공격 패턴·phase가 맞을 때만 보인다. 타이틀(calmFace)은 늘 숨김.
  const poseList = useRef(null)

  useEffect(() => { for (const p of assets?.built.stunProps ?? []) { const n = nodes.current[`stun:${p.name}`]; if (n) n.visible = stunned } }, [assets, stunned])

  useFrame(({ clock }, delta) => {
    // B12는 공격 패턴 id로 예고 자세를 고른다(lib/miniBossRoster.js B12_PATTERN_POSES — 다른 보스는 두 번째 인자를 쓰지 않는다).
    // posePatternId(2026-12-06): 스냅샷이 없는 자세(B12 '떨이 손님 호출' 예고 = b12_summon)를 Enemy.jsx가 공격 상태에 적어 둔다.
    // 매 프레임 다시 고른다: animPhase가 'warn' 그대로인 채 공격 예고 → 호출 예고로 넘어가도(다시 그리기 없음) 자세가 따라간다.
    const pose = visual.poseFor(animPhase, attackStateRef?.current?.posePatternId ?? attackStateRef?.current?.snapshot?.patternId)
    const holdProps = stunned || (megaphonePose !== null && pose === megaphonePose)
    const stunProps = assets?.built.stunProps
    if (stunProps?.length) {
      if (!stunList.current || stunList.current.assets !== assets) {
        const list = []
        for (let i = 0; i < stunProps.length; i += 1) { const n = nodes.current[`stun:${stunProps[i].name}`]; if (n) list.push(n) }
        stunList.current = list.length === stunProps.length ? { assets, list } : null
      }
      const list = stunList.current?.list
      if (list) for (let i = 0; i < list.length; i += 1) if (list[i].visible !== holdProps) list[i].visible = holdProps
    }
    const poseProps = assets?.built.poseProps
    if (poseProps?.length) {
      if (!poseList.current || poseList.current.assets !== assets) {
        const list = []
        for (let i = 0; i < poseProps.length; i += 1) { const n = nodes.current[`pose:${poseProps[i].name}`]; if (n) list.push(n) }
        poseList.current = list.length === poseProps.length ? { assets, list } : null
      }
      const list = poseList.current?.list
      if (list) {
        const attack = attackStateRef?.current
        const patternId = attack?.posePatternId ?? attack?.snapshot?.patternId ?? null
        const attackPhase = attack?.snapshot?.phase ?? null
        for (let i = 0; i < list.length; i += 1) {
          const show = !calmFace && isMiniBossPosePropVisible(poseProps[i], patternId, attackPhase)
          if (list[i].visible !== show) list[i].visible = show
        }
      }
    }
    if (staticPose) return
    const pt = nodes.current
    if (!pt.legL || !pt.legR || !pt.torso) return
    const t = clock.getElapsedTime()
    const s = state.current
    const windup = animPhase === 'warn' || animPhase === 'charge' || animPhase === 'special'
    const rate = windup ? 14 : 9
    for (const key of ['armL', 'armR', 'torso']) for (let a = 0; a < 3; a += 1) s[key][a] = approach(s[key][a], pose[key][a], delta, key === 'torso' ? 10 : rate)
    // B10 warn: 치켜든 도장이 결재 직전처럼 떨린다. stun: 종(B10)·호루라기(B05)를 톡톡.
    const jitter = animPhase === 'warn' && type === 'B10' ? Math.sin(t * 30) * 0.05 : 0
    const tap = stunned ? Math.max(0, Math.sin(t * 16)) * 0.25 : 0
    // B05 교가 제창: 준비(팔 더 치켜들고 몸 뒤로) → 타격 순간 내려치기·숙이기·눌림(정점 = 피해 판정 시작 시각) → 평소 자세로.
    const snap = type === 'B05' ? attackStateRef?.current?.snapshot : null
    let w = 0
    let quiver = 0
    if (snap && snap.patternId === B05_CHANT_STRIKE.patternId) {
      // 3절 모두(hits[k].strikeAtMs = 1400/2300/3200ms) 다운비트 — 지금 절 기준 시각으로 곡선을 돌린다(절 사이는 교차, miniBossRoster.b05ChantVersePose).
      const c = (chant.current ??= createB05ChantVersePose())
      b05ChantVersePose(snap.elapsedMs, snap.windupMs, snap.hits, c)
      w = c.weight
      // 준비가 꽉 찼을 때 팔이 박자를 기다리며 떨린다(B10 도장 떨림과 같은 30Hz, 내려치기가 시작되면 멈춘다).
      quiver = Math.sin(t * 30) * 0.045 * c.quiver
      // 따라가는 자세 상태 자체를 곡선 쪽으로 당긴다 → weight가 0으로 돌아갈 때 이어받기가 끊기지 않는다.
      if (w > 0) for (let k = 0; k < CHANT_KEYS.length; k += 1) { const key = CHANT_KEYS[k]; for (let a = 0; a < 3; a += 1) s[key][a] += (c[key][a] - s[key][a]) * w }
    }
    // 교가 제창 타격 동안(w)은 발을 땅에 붙이고(걷기 0), 감쇠가 끝나면서 걷기가 서서히 돌아온다.
    const walkAmount = !stunned && !windup ? 1 - w : 0
    const walking = walkAmount > 0
    const stride = walking ? Math.sin(t * 6.2) * 0.32 * walkAmount : 0
    const sway = walking ? Math.sin(t * 3.1) * 0.06 * walkAmount : 0
    composeRotation(pt.armR, 'x', s.armR[0] + jitter + quiver - tap + sway)
    composeRotation(pt.armR, 'z', s.armR[2])
    composeRotation(pt.armL, 'x', s.armL[0] - quiver - sway)
    composeRotation(pt.armL, 'z', s.armL[2])
    composeRotation(pt.legL, 'x', stride)
    composeRotation(pt.legR, 'x', -stride)
    composeRotation(pt.torso, 'x', s.torso[0])
    // 스쿼시·스트레치(루트 비율). 발바닥이 땅(legacyFootY)에서 뜨거나 묻히지 않게 루트 높이를 같이 옮긴다.
    const root = rootRef.current
    if (root && assets) {
      const c = chant.current
      const sy = w > 0 ? 1 + (c.scaleY - 1) * w : 1
      const sxz = w > 0 ? 1 + (c.scaleXZ - 1) * w : 1
      root.scale.set(visual.fit * sxz, visual.fit * sy, visual.fit * sxz)
      root.position.y = visual.legacyFootY - visual.fit * sy * assets.built.footY
    }
    // 몸통 높이 = 설계 피벗(빌드 값) + Studio 오프셋 + 걷기 들썩임. Studio가 잡아 둔 base를 읽지 않는다 — base는 다시 잡힐 때
    // 들썩임이 얹힌 높이로 굳을 수 있고, 그러면 맞을 때마다 몸통이 조금씩 올라가 다리에서 떨어졌다(2026-12-05 Terry, S6+ 보스).
    const torsoPivotY = assets ? (assets.built.parts.find((p) => p.key === 'torso')?.pivot[1] ?? 0) : 0
    pt.torso.position.y = composeStudioPartOffset(torsoPivotY, pt.torso.userData.studioPartPositionOffset?.y ?? 0, walking ? Math.abs(Math.sin(t * 6.2)) * 0.006 * walkAmount : 0)
    if (pt.head) composeRotation(pt.head, 'z', walking ? Math.sin(t * 1.5) * 0.05 * walkAmount : 0)
  })

  if (!visual || !assets) return null
  const { built } = assets
  const byKey = Object.fromEntries(built.parts.map((p) => [p.key, p]))
  const restRotation = (key) => (key === 'armL' || key === 'armR' || key === 'torso' ? rest[key] : [0, 0, 0])
  const stunFor = (key) => built.stunProps.filter((p) => p.part === key).map((p) => (
    <group key={p.name} name={`miniBoss${type}Stun_${p.name}`} ref={reg(`stun:${p.name}`)} visible={stunned}>
      <PartMesh name={`miniBoss${type}_${p.name}`} geometry={p.geometry} outlineGeometry={p.outlineGeometry} materials={materials} hitFlash={hitFlash} />
    </group>
  ))
  // 공격 포즈 소품: 파트 그룹의 마지막 자식(자식 파트 뒤)이라 기존 Studio 숫자 경로가 밀리지 않는다. 처음엔 숨김 — useFrame이 켠다.
  const poseFor = (key) => (built.poseProps ?? []).filter((p) => p.part === key).map((p) => (
    <group key={`pose:${p.name}`} name={`miniBoss${type}Pose_${p.name}`} ref={reg(`pose:${p.name}`)} visible={false}>
      <PartMesh name={`miniBoss${type}_${p.name}`} geometry={p.geometry} outlineGeometry={p.outlineGeometry} materials={materials} hitFlash={hitFlash} />
    </group>
  ))
  // 파트 그룹에 userData prop을 주지 않는다: 다시 그릴 때마다 R3F가 userData를 새 객체로 바꿔 Studio base 기록을 지운다.
  const part = (key, children = null) => {
    const p = byKey[key]
    if (!p) return null
    return (
      <group key={key} name={`miniBoss${type}_${key}Rig`} ref={reg(key)} position={p.pivot} rotation={restRotation(key)}>
        <PartMesh name={`miniBoss${type}_${key}`} geometry={p.geometry} outlineGeometry={p.outlineGeometry} materials={materials} hitFlash={hitFlash} />
        {stunFor(key)}
        {children}
        {poseFor(key)}
      </group>
    )
  }
  const footOffset = visual.legacyFootY - visual.fit * built.footY
  return (
    <group ref={rootRef} name={`miniBoss${type}Root`} position={[0, footOffset, 0]} scale={visual.fit}>
      {part('legL')}
      {part('legR')}
      {part('torso', <>
        {part('armL')}
        {part('armR')}
        {part('head', <MiniBossFace type={type} warn={!calmFace && (animPhase === 'warn' || animPhase === 'charge' || animPhase === 'special')} />)}
      </>)}
    </group>
  )
}

/** 게임용: Mini 좀비와 같은 GLB(useGLTF 캐시 공유)를 읽어 그린다. 읽는 동안은 ZombieMesh의 Suspense가 예전 모델을 보여 준다. */
export default function MiniBossMesh(props) {
  const gltf = useGLTF(MINI_BOSS_GLB_URL, false, true)
  return <MiniBossModel {...props} scene={gltf.scene} />
}
