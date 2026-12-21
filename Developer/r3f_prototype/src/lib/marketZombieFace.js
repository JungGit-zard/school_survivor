// Stage 8 시장 좀비(E113~E119) 절차적 얼굴 — SDF 셰이더(「절차적 그리기」, E07·투사체 좀비·Mini 보스와 같은 방식). 2026-12-05, threemini.
//
// 한 InstancedMesh(평면 1장 × 인스턴스)가 시장 좀비 전원의 얼굴을 그린다 → 스테이지 8 전체 드로콜 +1.
// 얼굴 판은 머리 파트 행렬에 붙는다(Mini 보스 얼굴 판과 같은 배치: 눈 중심 = Kenney 눈 조각 중심 x ±0.0721, y 0.1417).
// Kenney 눈·입 조각은 몸 빌드에서 피부색 채널로 지운다(lib/marketZombieVisuals.js chan eye/mouth → skin).
// 피부는 그리지 않는다(feature-only alpha, 이미지·텍스처 없음). 예고 중에도 눈은 흰색(2026-12-21 그림 규칙: 색 있는·빛나는 눈은 마틸다만 —
// 예전 노란 경고 눈 금지). 예고는 모양으로 읽힌다: 동공이 사라진 흰 눈, 실눈·>< 눈이 굵은 흰 선으로, 마네킹은 눈 틈이 벌어진다. 맞으면 하얗게.
// 효과 규칙대로 외곽선 없음.
//
// 인스턴스 속성: aFace = (얼굴 번호, 개체 씨앗 0..1, 예고 0/1, 모습 번호), aFaceAux = (피격 플래시 0/1, 예비).
import * as THREE from 'three'

// 얼굴 번호(표의 face 이름 → 셰이더 분기). 0 = 그리지 않음.
export const MARKET_FACE_IDS = Object.freeze({
  shopperDazed: 1, shopperSleepy: 2, shopperGrimace: 3,
  porter: 4, chestnut: 5, mannequin: 6, sack: 7, hawker: 8, chief: 9,
})
export const MARKET_FACE_COUNT = 9

// 얼굴 판(머리 피벗 기준, Kenney 단위) — MiniBossMesh MINI_BOSS_FACE_PLANE과 같은 값.
const EYE_X = 0.0721
const EYE_Y = 0.1417
export const MARKET_FACE_PLANE = Object.freeze((() => {
  const width = EYE_X / (0.165 / 1.27)
  const height = width * (0.44 / 0.56)
  return { width, height, position: Object.freeze([0, EYE_Y - 0.035 * height, 0.172]) }
})())
export const MARKET_FACE_LOCAL = new THREE.Matrix4()
  .makeTranslation(...MARKET_FACE_PLANE.position)
  .multiply(new THREE.Matrix4().makeScale(MARKET_FACE_PLANE.width, MARKET_FACE_PLANE.height, 1))

export const MARKET_FACE_VERTEX_SHADER = /* glsl */`
attribute vec4 aFace;
attribute vec2 aFaceAux;
varying vec2 vUv;
varying vec4 vFace;
varying vec2 vAux;
void main() {
  vUv = uv;
  vFace = aFace;
  vAux = aFaceAux;
  vec4 local = vec4(position, 1.0);
#ifdef USE_INSTANCING
  local = instanceMatrix * local;
#endif
  gl_Position = projectionMatrix * modelViewMatrix * local;
}
`

export const MARKET_FACE_FRAGMENT_SHADER = /* glsl */`
uniform float uTime;
varying vec2 vUv;
varying vec4 vFace;
varying vec2 vAux;
const vec3 WARN = vec3(1.0); // telegraph eyes stay white (2026-12-21: coloured/glowing eyes are Matilda's only; was yellow #FFDB1A)
float gT; float gWarn; float gSeed;
float cov(float d) { float a = max(fwidth(d), 1e-5) * 0.75; return 1.0 - smoothstep(-a, a, d); }
float strokeCov(float d, float w) { return cov(d - max(w, 0.75 * fwidth(d))); }
float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
float sdEll(vec2 p, vec2 c, vec2 r) { vec2 q = (p - c) / r; return (length(q) - 1.0) * min(r.x, r.y); }
float sdBox(vec2 p, vec2 c, vec2 h) { vec2 d = abs(p - c) - h; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float sdArcUp(vec2 p, vec2 c, float R) { vec2 q = p - c; return q.y >= 0.0 ? abs(length(q) - R) : length(vec2(abs(q.x) - R, q.y)); }
float blink(float period) { float ph = fract(gT / period + gSeed); return smoothstep(0.0, 0.035, ph) * (1.0 - smoothstep(0.045, 0.08, ph)); }
void lay(inout vec4 acc, vec3 c, float a) {
  a = clamp(a, 0.0, 1.0);
  float na = a + acc.a * (1.0 - a);
  if (na > 1e-5) acc.rgb = (c * a + acc.rgb * acc.a * (1.0 - a)) / na;
  acc.a = na;
}
const vec3 CREAM = vec3(1.0, 0.95, 0.74);
const vec3 INK = vec3(0.07, 0.04, 0.05);
const vec3 MOUTH = vec3(0.26, 0.05, 0.06);
// 좀비 눈 한 쌍: 크림 흰자 + 작은 검은 동공, 깜박임. 빨간 동공은 쓰지 않는다(2026-12-11).
void eyes(inout vec4 acc, vec2 p, vec2 r, vec2 pupil, vec3 pupilColor, float lid) {
  float sy = mix(1.0, 0.12, max(blink(3.6), lid));
  vec3 white = gWarn > 0.5 ? WARN : CREAM;
  for (int i = 0; i < 2; i++) {
    vec2 c = vec2(i == 0 ? -0.165 : 0.165, 0.035);
    lay(acc, INK, cov(sdEll(p, c, vec2(r.x + 0.018, r.y * sy + 0.018))));
    lay(acc, white, cov(sdEll(p, c, vec2(r.x, r.y * sy))));
    if (gWarn < 0.5) lay(acc, pupilColor, cov(sdEll(p, c + vec2(0.0, -0.006), vec2(pupil.x, min(pupil.y, r.y * sy)))));
  }
}
// 1 손님(멍함): 동그란 눈, 작은 o 입.
void face1(vec2 p, inout vec4 acc) {
  eyes(acc, p, vec2(0.058, 0.058), vec2(0.02, 0.02), INK, 0.0);
  lay(acc, MOUTH, cov(sdEll(p, vec2(0.02, -0.19), vec2(0.04, 0.05))));
}
// 2 손님(졸림): 반쯤 감긴 눈, 처진 입꼬리.
void face2(vec2 p, inout vec4 acc) {
  eyes(acc, p, vec2(0.06, 0.05), vec2(0.022, 0.02), INK, 0.45);
  lay(acc, INK, strokeCov(sdSeg(p, vec2(-0.08, -0.2), vec2(0.0, -0.175)), 0.016));
  lay(acc, INK, strokeCov(sdSeg(p, vec2(0.0, -0.175), vec2(0.08, -0.21)), 0.016));
}
// 3 손님(찡그림): 짝짝이 눈, 이를 드러낸 입.
void face3(vec2 p, inout vec4 acc) {
  vec3 white = gWarn > 0.5 ? WARN : CREAM;
  float sy = mix(1.0, 0.12, blink(4.1));
  lay(acc, INK, cov(sdEll(p, vec2(-0.165, 0.04), vec2(0.07, 0.07 * sy + 0.016))));
  lay(acc, white, cov(sdEll(p, vec2(-0.165, 0.04), vec2(0.052, 0.052 * sy))));
  lay(acc, INK, cov(sdEll(p, vec2(0.165, 0.03), vec2(0.055, 0.04 * sy + 0.016))));
  lay(acc, white, cov(sdEll(p, vec2(0.165, 0.03), vec2(0.038, 0.026 * sy))));
  if (gWarn < 0.5) { lay(acc, INK, cov(sdEll(p, vec2(-0.16, 0.035), vec2(0.018)))); lay(acc, INK, cov(sdEll(p, vec2(0.17, 0.028), vec2(0.014)))); }
  lay(acc, MOUTH, cov(sdBox(p, vec2(0.0, -0.19), vec2(0.1, 0.035))));
  lay(acc, CREAM, cov(sdBox(p, vec2(0.0, -0.172), vec2(0.085, 0.012))));
}
// 4 짐꾼(화남): V자 눈썹, 이를 악문 입.
void face4(vec2 p, inout vec4 acc) {
  eyes(acc, p, vec2(0.052, 0.046), vec2(0.022, 0.022), INK, 0.0);
  lay(acc, INK, strokeCov(sdSeg(p, vec2(-0.26, 0.15), vec2(-0.08, 0.095)), 0.026));
  lay(acc, INK, strokeCov(sdSeg(p, vec2(0.08, 0.095), vec2(0.26, 0.15)), 0.026));
  lay(acc, INK, cov(sdBox(p, vec2(0.0, -0.19), vec2(0.13, 0.05))));
  lay(acc, CREAM, cov(sdBox(p, vec2(0.0, -0.19), vec2(0.11, 0.032))));
  lay(acc, INK, strokeCov(sdSeg(p, vec2(-0.11, -0.19), vec2(0.11, -0.19)), 0.007));
}
// 5 군밤 장수: 실눈 웃음 + 검댕 볼.
void face5(vec2 p, inout vec4 acc) {
  vec3 eye = gWarn > 0.5 ? WARN : INK;
  float w = gWarn > 0.5 ? 0.028 : 0.02;
  lay(acc, vec3(0.2, 0.14, 0.12), cov(sdEll(p, vec2(-0.27, -0.1), vec2(0.06, 0.04))) * 0.75);
  lay(acc, vec3(0.2, 0.14, 0.12), cov(sdEll(p, vec2(0.27, -0.12), vec2(0.05, 0.035))) * 0.75);
  lay(acc, eye, strokeCov(sdArcUp(p, vec2(-0.165, 0.01), 0.065), w));
  lay(acc, eye, strokeCov(sdArcUp(p, vec2(0.165, 0.01), 0.065), w));
  lay(acc, MOUTH, cov(sdEll(p, vec2(0.0, -0.17), vec2(0.11, 0.06))) * (1.0 - cov(sdEll(p, vec2(0.0, -0.13), vec2(0.13, 0.06)))));
}
// 6 마네킹: 깨어나면 하얀 가는 눈(2026-12-11 빨강→흰색) + 꿰맨 입(진열 중에는 그리지 않는다 — 인스턴스를 넣지 않는다).
// 예고 때도 흰색 그대로, 눈 틈이 1.5배로 벌어지는 모양으로 읽힌다.
void face6(vec2 p, inout vec4 acc) {
  vec3 glow = gWarn > 0.5 ? WARN : vec3(1.0);
  float pulse = 0.85 + 0.15 * sin(gT * 9.0 + gSeed * 6.0);
  float slit = gWarn > 0.5 ? 0.033 : 0.022;
  for (int i = 0; i < 2; i++) {
    vec2 c = vec2(i == 0 ? -0.165 : 0.165, 0.035);
    lay(acc, glow * pulse, cov(sdEll(p, c, vec2(0.07, slit))));
    lay(acc, vec3(1.0, 0.9, 0.7), cov(sdEll(p, c, vec2(0.025, 0.01))));
  }
  lay(acc, INK, strokeCov(sdSeg(p, vec2(-0.11, -0.18), vec2(0.11, -0.18)), 0.01));
  for (int k = 0; k < 4; k++) { float x = -0.075 + float(k) * 0.05; lay(acc, INK, strokeCov(sdSeg(p, vec2(x, -0.205), vec2(x, -0.155)), 0.008)); }
}
// 7 쌀가마(용쓰기): >< 눈, 땀방울, 악문 입.
void face7(vec2 p, inout vec4 acc) {
  vec3 eye = gWarn > 0.5 ? WARN : INK;
  float w = 0.022;
  lay(acc, eye, strokeCov(sdSeg(p, vec2(-0.23, 0.08), vec2(-0.12, 0.035)), w));
  lay(acc, eye, strokeCov(sdSeg(p, vec2(-0.12, 0.035), vec2(-0.23, -0.01)), w));
  lay(acc, eye, strokeCov(sdSeg(p, vec2(0.23, 0.08), vec2(0.12, 0.035)), w));
  lay(acc, eye, strokeCov(sdSeg(p, vec2(0.12, 0.035), vec2(0.23, -0.01)), w));
  float drop = cov(sdEll(p, vec2(0.33, 0.15 - fract(gT * 0.5 + gSeed) * 0.08), vec2(0.03, 0.045)));
  lay(acc, vec3(0.55, 0.85, 1.0), drop);
  lay(acc, INK, cov(sdBox(p, vec2(0.0, -0.19), vec2(0.12, 0.04))));
  lay(acc, CREAM, cov(sdBox(p, vec2(0.0, -0.19), vec2(0.1, 0.022))));
}
// 8 호객꾼(고함): 치켜뜬 눈썹, 크게 벌린 입 + 혀.
void face8(vec2 p, inout vec4 acc) {
  eyes(acc, p, vec2(0.062, 0.062), vec2(0.018, 0.018), INK, 0.0);
  lay(acc, INK, strokeCov(sdSeg(p, vec2(-0.24, 0.13), vec2(-0.1, 0.165)), 0.02));
  lay(acc, INK, strokeCov(sdSeg(p, vec2(0.1, 0.165), vec2(0.24, 0.13)), 0.02));
  float open = 0.075 + 0.02 * sin(gT * 11.0 + gSeed * 5.0);
  lay(acc, MOUTH, cov(sdEll(p, vec2(0.0, -0.19), vec2(0.09, open))));
  lay(acc, vec3(0.95, 0.45, 0.5), cov(sdEll(p, vec2(0.0, -0.19 - open * 0.55), vec2(0.05, open * 0.4))));
}
// 9 떡메 치프: 굵은 일자 눈썹, 흰 눈(검은 동공), 크게 찡그린 입, 볼 흉터.
void face9(vec2 p, inout vec4 acc) {
  eyes(acc, p, vec2(0.056, 0.05), vec2(0.026, 0.026), INK, 0.0);
  lay(acc, INK, strokeCov(sdSeg(p, vec2(-0.27, 0.12), vec2(-0.07, 0.085)), 0.034));
  lay(acc, INK, strokeCov(sdSeg(p, vec2(0.07, 0.085), vec2(0.27, 0.12)), 0.034));
  lay(acc, MOUTH, cov(sdEll(p, vec2(0.0, -0.21), vec2(0.13, 0.05))) * (1.0 - cov(sdEll(p, vec2(0.0, -0.25), vec2(0.15, 0.05)))));
  lay(acc, INK, strokeCov(sdSeg(p, vec2(0.25, -0.02), vec2(0.31, -0.13)), 0.01));
  lay(acc, INK, strokeCov(sdSeg(p, vec2(0.25, -0.09), vec2(0.31, -0.06)), 0.008));
}
void main() {
  vec2 p = vUv - 0.5;
  p.x *= 1.27;
  gT = uTime; gWarn = vFace.z; gSeed = vFace.y;
  int id = int(vFace.x + 0.5);
  vec4 acc = vec4(0.0);
  if (id == 1) face1(p, acc);
  else if (id == 2) face2(p, acc);
  else if (id == 3) face3(p, acc);
  else if (id == 4) face4(p, acc);
  else if (id == 5) face5(p, acc);
  else if (id == 6) face6(p, acc);
  else if (id == 7) face7(p, acc);
  else if (id == 8) face8(p, acc);
  else if (id == 9) face9(p, acc);
  if (acc.a < 0.004) discard;
  acc.rgb = mix(acc.rgb, vec3(1.0), clamp(vAux.x, 0.0, 1.0) * 0.8);
  gl_FragColor = vec4(acc.rgb, acc.a);
}
`

// 소프트 알파, depthWrite 끔, polygonOffset(투사체 좀비 얼굴과 같은 규약). renderOrder 3(외곽선 1 · 몸 2 뒤).
export function createMarketZombieFaceMaterial() {
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: MARKET_FACE_VERTEX_SHADER,
    fragmentShader: MARKET_FACE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
    side: THREE.FrontSide,
    toneMapped: false,
  })
  material.name = 'market-zombie-face'
  return material
}

/** 얼굴 InstancedMesh 1개(시장 좀비 전원 공용). aFace·aFaceAux는 프레임마다 앞쪽 count개만 올린다. */
export function createMarketZombieFaceMesh(capacity) {
  const geometry = new THREE.PlaneGeometry(1, 1)
  const face = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  const aux = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2)
  face.setUsage(THREE.DynamicDrawUsage); aux.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('aFace', face)
  geometry.setAttribute('aFaceAux', aux)
  const mesh = new THREE.InstancedMesh(geometry, createMarketZombieFaceMaterial(), capacity)
  mesh.name = 'market-zombie-face'
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.renderOrder = 3
  mesh.count = 0
  mesh.userData.studioNonFocusable = true
  mesh.userData.studioNonTunable = true
  return { mesh, face, aux }
}
