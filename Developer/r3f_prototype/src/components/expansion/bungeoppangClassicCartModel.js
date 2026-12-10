// 붕어빵 노점 시안 1 「빨강 줄무늬 나무 리어카」 정식 모델 — Stage 3 체육관 · Stage 6 운동장 (2026-12-05 threemini).
// 기획 Planner/stage8_market_street_plan_20261205.md §12: 두 판 모두 이 리어카 + 스7과 같은 붕어빵 아저씨, 부서지고(HP 30) 아저씨가 격노,
// 205초 마틸다 예고 때 덮개를 내려 그 뒤로는 안 부서진다. 이 파일은 모델만이다(자리·콜라이더·규칙·상점 연결은 다른 작업).
//
// 모양 = 시안 1(components/BungeoppangCartDesigns.jsx buildClassic)을 그대로 옮기고, 스7 시안 3 정식 모델(bungeoppangStallModel.js)과
// 같은 계약으로 묶었다: 정점 색 툰 몸(SkinnedMesh 1) + 뒤집힌 껍질 외곽선(SkinnedMesh 1)이 한 뼈대를 쓴다. 김·빛·유리·글씨에는 외곽선 없음.
// 좌표(시안 그대로): 원점 = 시안 바닥 가운데, x = 리어카 긴 방향(손잡이 = −x, 바퀴 = +x), +z = 카운터·손님 쪽. 크기 = 월드 u.
// 콜라이더(반크기 0.8 × 1.25) 가운데에 발자국이 오도록 원점을 CLASSIC_CART_MODEL_OFFSET만큼 옮겨 놓는다(스8 MODEL_OFFSET.classic과 같은 값).
//
// 뼈(스7·스8 노점과 0~4번이 같다 — 같은 렌더러가 인덱스로 찾는다):
//   0 root · 1 base(리어카 몸·바퀴·틀·진열장·봉투·의자) · 2 awning(기둥 4 + 줄무늬 차양 6줄 + 전구, 뒤 위 경첩)
//   · 3 sign(골판지 손글씨 판 + 글씨, 오른쪽 위 못이 축) · 4 signPost(판을 거는 끈, sign의 자식 — 잔해에서 감춤)
//   · 5 cover(덮개 — 205초, awning의 자식) · 6 wreck(잔해 덤 — 빠진 바퀴·흩어진 붕어빵·널조각) · 7 flap(차양 끝 줄 하나 — 마모 때 찢어져 늘어짐)
//   5·6은 쉬는 자세에서 크기 1e-4로 감춘다(묶은 뒤에 줄인다). 쉬는 자세 = 멀쩡한 리어카.
// 상태(poseClassicCart 하나로): 멀쩡 · 마모 1(HP 66% 이하) · 마모 2(33% 이하) · 잔해(납작해진 몸 위에 차양 천이 내려앉고 판이 바닥에) · 덮개.
// 글자는 지어낸 일반 문구뿐(상호·로고 없음). 새 텍스처 없음: 손글씨 판 캔버스 1장(시안과 같은 그림) + 공용 빛 번짐.
import * as THREE from 'three'
import { getToonGradient } from '../../lib/toon.js'
import {
  STALL_PALETTE, createStallBuilder, addFish, wheels, lpgTank, stool, fishGrill, warmerCase, paperBags,
  drawBoardTexture, boardMaterial, planeAt, createSteamMesh, animateSteam, createGlow, createGroundPool, createGlass,
  meshStats, disposeStallObject, buildVendorParts, createFishShotMesh, localToWorld, setVendorFaceRage, triCount,
} from './bungeoppangStallModel.js'

export { animateSteam, disposeStallObject, localToWorld, setVendorFaceRage, meshStats }

const P = STALL_PALETTE
export const CLASSIC_CART_PALETTE = Object.freeze({ tarp: '#5E7FA8', tarpDark: '#4A6890', rope: '#E3CFA0' })
const C = CLASSIC_CART_PALETTE

export const CLASSIC_CART_BONES = Object.freeze({ root: 0, base: 1, awning: 2, sign: 3, signPost: 4, cover: 5, wreck: 6, flap: 7 })
const HIDDEN = 1e-4

// ── 치수(시안 1 그대로) ──
const TOP = 0.9
const AW = Object.freeze({ x0: -1.12, x1: 1.12, z0: -0.86, z1: 0.6, yBack: 1.88, yFront: 1.74, stripes: 7, thick: 0.05, valance: 0.1 })
const AW_DEPTH = Math.hypot(AW.z1 - AW.z0, AW.yBack - AW.yFront)
const AW_TILT = Math.atan2(AW.yBack - AW.yFront, AW.z1 - AW.z0)
const AW_STRIPE = (AW.x1 - AW.x0) / AW.stripes
export const CLASSIC_CART_AWNING_PIVOT = Object.freeze([0, AW.yBack, AW.z0]) // 차양 뒤 위 경첩
// 골판지 판: 시안 [0.88 × 0.36] (−0.3, 0.64, 0.445), z로 0.03 기울어짐. 축 = 오른쪽 위 모서리 못(마모 때 왼쪽 끝이 처진다).
const BOARD = Object.freeze({ w: 0.88, h: 0.36, p: [-0.3, 0.64, 0.445], rz: 0.03 })
export const CLASSIC_CART_SIGN_PIVOT = Object.freeze([BOARD.p[0] + BOARD.w / 2, BOARD.p[1] + BOARD.h / 2 + 0.013, BOARD.p[2] + 0.012])
const COVER_PIVOT = Object.freeze([0, 1.98, (AW.z0 + AW.z1) / 2]) // 덮개는 위에서 아래로 펼쳐진다(y 크기)
const FLAP_PIVOT = Object.freeze([AW.x1 - AW_STRIPE, (AW.yBack + AW.yFront) / 2, (AW.z0 + AW.z1) / 2]) // 끝 줄 안쪽 솔기
const FLAP_AXIS = new THREE.Vector3(0, AW.yFront - AW.yBack, AW.z1 - AW.z0).normalize() // 솔기 방향(차양 경사)

// 시안 발자국(외곽선 포함 근사) — 콜라이더 반크기 0.8 × 1.25(로컬 z × x) 가운데로 옮기는 값.
export const CLASSIC_CART_FOOTPRINT = Object.freeze({ x: Object.freeze([-1.4, 1.14]), z: Object.freeze([-0.95, 0.62]) })
export const CLASSIC_CART_HEIGHT = 1.9
export const CLASSIC_CART_MODEL_OFFSET = Object.freeze([0.13, 0.165])
// 방향(기획 §12-3): 긴 쪽 = 월드 z. 스3 카운터 +x(코트 쪽) = yaw +π/2, 스6 카운터 −x(운동장 쪽) = yaw −π/2(스7 노점과 같은 값).
export const CLASSIC_CART_YAW = Object.freeze({ stage3: Math.PI / 2, stage6: -Math.PI / 2 })
// 아저씨 자리(콜라이더 가운데 기준 로컬 x, z): 손잡이 끝(붕어빵 틀 쪽) 바깥, 카운터 쪽을 본다(yaw = 리어카 yaw).
// 스3 (−6.5, 3.4) yaw +π/2 → 월드 (−6.6, 5.2) = 기획 §12-3b 그대로. 몸(어깨 ±0.35)이 콜라이더 끝에서 0.2u, 손잡이 끝에서 0.18u 떨어진다.
export const CLASSIC_CART_VENDOR_LOCAL = Object.freeze([-1.8, -0.1])
// 반대 끝(바퀴·진열장 쪽) 자리 — 스6 기획 §12-3b 월드 (7.5, 3.9)(yaw −π/2면 손잡이가 북쪽을 보므로 남쪽 = 바퀴 끝).
export const CLASSIC_CART_VENDOR_LOCAL_WHEEL_END = Object.freeze([1.9, -0.2])
// 한숨 뒤 주저앉는 자리(콜라이더 가운데 기준): 잔해 손잡이 끝 옆 — 콜라이더가 빠진 뒤의 땅.
export const CLASSIC_CART_SEAT_LOCAL = Object.freeze([-1.75, -0.35])
export const CLASSIC_CART_SEAT_LOCAL_WHEEL_END = Object.freeze([1.75, -0.35])
// 스테이지별 한 묶음(기획 §12-3·§12-3b): 아저씨는 두 판 모두 남쪽 끝(= 게임 카메라 쪽, 차양에 가리지 않음).
// 스3 yaw +π/2 → 손잡이 끝이 남쪽, 스6 yaw −π/2 → 바퀴 끝이 남쪽. 월드 자리는 리어카 가운데 + 이 로컬 값
// (2026-12-06 자리: 스3 (−3.8, −7.0) → 아저씨 (−3.9, −5.2), 스6 (4.0, 5.8) → 아저씨 (4.2, 7.7) — lib/classicCartStalls.js).
export const CLASSIC_CART_STAGE_SETUP = Object.freeze({
  stage3: Object.freeze({ yaw: CLASSIC_CART_YAW.stage3, vendorLocal: CLASSIC_CART_VENDOR_LOCAL, seatLocal: CLASSIC_CART_SEAT_LOCAL }),
  stage6: Object.freeze({ yaw: CLASSIC_CART_YAW.stage6, vendorLocal: CLASSIC_CART_VENDOR_LOCAL_WHEEL_END, seatLocal: CLASSIC_CART_SEAT_LOCAL_WHEEL_END }),
})

// ── 차양: 줄 6개(awning 뼈) + 끝 줄 1개(flap 뼈). 외곽선은 덩어리마다 하나(hullOnly) — 끝 줄이 떨어져도 구멍이 검게 보이지 않게 나눈다. ──
function classicAwning(b, skinned) {
  const cz = (AW.z0 + AW.z1) / 2; const cy = (AW.yBack + AW.yFront) / 2
  const colors = [P.red, P.cream]
  const stripe = (i) => {
    const x = AW.x0 + AW_STRIPE * (i + 0.5); const col = colors[i % 2]
    b.box([AW_STRIPE, AW.thick, AW_DEPTH], [x, cy, cz], col, { r: [AW_TILT, 0, 0], outline: false })
    b.box([AW_STRIPE, AW.valance, 0.025], [x, AW.yFront - AW.valance / 2, AW.z1], col, { outline: false })
    // 가장자리 반달: 시안은 얇은 원기둥(32삼각형)이었지만 앞에서만 보이므로 앞을 보는 원판(8삼각형)으로.
    b.geo(new THREE.CircleGeometry(AW_STRIPE * 0.45, 8), null, new THREE.Matrix4().makeTranslation(x, AW.yFront - AW.valance, AW.z1 + 0.0135), col)
  }
  const main = AW_STRIPE * (AW.stripes - 1)
  for (let i = 0; i < AW.stripes - 1; i += 1) stripe(i)
  b.box([main, AW.thick, AW_DEPTH], [AW.x0 + main / 2, cy, cz], P.red, { r: [AW_TILT, 0, 0], hullOnly: true })
  b.box([main, AW.valance, 0.025], [AW.x0 + main / 2, AW.yFront - AW.valance / 2, AW.z1], P.red, { hullOnly: true })
  if (skinned) b.bone(CLASSIC_CART_BONES.flap)
  stripe(AW.stripes - 1)
  b.box([AW_STRIPE, AW.thick, AW_DEPTH], [AW.x1 - AW_STRIPE / 2, cy, cz], P.red, { r: [AW_TILT, 0, 0], hullOnly: true })
  b.box([AW_STRIPE, AW.valance, 0.025], [AW.x1 - AW_STRIPE / 2, AW.yFront - AW.valance / 2, AW.z1], P.red, { hullOnly: true })
}

// ── 덮개(205초): 파랑 방수포를 차양 위에 씌우고 앞·양옆·뒤로 늘어뜨려 카운터(틀·진열장)를 가린다. 끈 2줄. 아래 몸과 손글씨 판은 보인다. ──
function classicCover(b) {
  const cz = (AW.z0 + AW.z1) / 2; const cy = (AW.yBack + AW.yFront) / 2
  const hem = TOP + 0.1 // 늘어진 끝(카운터 바로 위)
  const zF = AW.z1 + 0.07; const zB = AW.z0 - 0.05; const xS = AW.x1 + 0.06
  b.box([xS * 2 + 0.04, 0.04, AW_DEPTH + 0.14], [0, cy + 0.075, cz + 0.01], C.tarp, { r: [AW_TILT, 0, 0], t: 0.025 })
  b.box([xS * 2 + 0.04, AW.yFront + 0.07 - hem, 0.03], [0, (AW.yFront + 0.07 + hem) / 2, zF], C.tarpDark, { r: [0.04, 0, 0], t: 0.025 })
  for (const s of [-1, 1]) b.box([0.03, (AW.yBack + AW.yFront) / 2 + 0.06 - hem, zF - zB], [s * xS, ((AW.yBack + AW.yFront) / 2 + 0.06 + hem) / 2, (zF + zB) / 2], C.tarpDark, { t: 0.025 })
  b.box([xS * 2 + 0.04, AW.yBack + 0.07 - (hem + 0.15), 0.03], [0, (AW.yBack + 0.07 + hem + 0.15) / 2, zB], C.tarpDark, { t: 0.025 })
  // 끈: 앞 드림을 타고 올라가 지붕을 넘어 뒤로
  for (const x of [-0.62, 0.62]) {
    b.bar([x, hem + 0.02, zF + 0.025], [x, AW.yFront + 0.1, zF + 0.025], 0.022, C.rope, { t: 0.012 })
    b.bar([x, AW.yFront + 0.11, zF], [x, AW.yBack + 0.11, zB], 0.022, C.rope, { t: 0.012 })
  }
  b.box([xS * 2 + 0.06, 0.03, 0.04], [0, hem + 0.02, zF + 0.02], C.rope, { t: 0.012 }) // 아래 끝 묶은 줄
}

// ── 잔해 덤(부서진 뒤에만): 쏟아진 붕어빵, 부러진 널조각·기둥 토막. 전부 바닥에 낮게(좀비가 지나간다). ──
function classicWreckExtras(b) {
  b.box([0.62, 0.04, 0.12], [0.55, 0.025, 0.78], P.wood, { r: [0, 0.42, 0], t: 0.015 })
  b.box([0.48, 0.04, 0.1], [-1.05, 0.025, 0.7], P.woodDark, { r: [0, -0.7, 0], t: 0.015 })
  b.bar([-1.42, 0.03, -0.2], [-1.0, 0.03, -0.92], 0.05, P.pole, { t: 0.015 })
  const fish = [[0.2, 0.71, 0.4, P.fish], [-0.05, 0.86, -0.9, P.fishDark], [0.82, 0.66, 1.9, P.fish], [1.08, 0.5, -2.2, P.fishDark]]
  for (const [x, z, yaw, col] of fish) addFish(b, 0.2, [x, 0.035, z], col, { yaw, thick: 0.3 })
}

function makeClassicBones() {
  const root = new THREE.Bone(); root.name = 'stall-bone-root'
  const base = new THREE.Bone(); base.name = 'stall-bone-base'
  const awning = new THREE.Bone(); awning.name = 'stall-bone-awning'; awning.position.fromArray(CLASSIC_CART_AWNING_PIVOT)
  const sign = new THREE.Bone(); sign.name = 'stall-bone-sign'; sign.position.fromArray(CLASSIC_CART_SIGN_PIVOT)
  const signPost = new THREE.Bone(); signPost.name = 'stall-bone-sign-post'
  const cover = new THREE.Bone(); cover.name = 'stall-bone-cover'
  cover.position.set(COVER_PIVOT[0] - CLASSIC_CART_AWNING_PIVOT[0], COVER_PIVOT[1] - CLASSIC_CART_AWNING_PIVOT[1], COVER_PIVOT[2] - CLASSIC_CART_AWNING_PIVOT[2])
  const wreck = new THREE.Bone(); wreck.name = 'stall-bone-wreck'
  const flap = new THREE.Bone(); flap.name = 'stall-bone-awning-flap'
  flap.position.set(FLAP_PIVOT[0] - CLASSIC_CART_AWNING_PIVOT[0], FLAP_PIVOT[1] - CLASSIC_CART_AWNING_PIVOT[1], FLAP_PIVOT[2] - CLASSIC_CART_AWNING_PIVOT[2])
  root.add(base); root.add(awning); root.add(sign); root.add(wreck)
  sign.add(signPost); awning.add(cover); awning.add(flap)
  return [root, base, awning, sign, signPost, cover, wreck, flap]
}

/**
 * 리어카 부품. skinned=true면 뼈 8개(CLASSIC_CART_BONES) + 덮개·잔해 덤 + 글씨가 sign 뼈에 붙은 SkinnedMesh.
 * skinned=false면 멀쩡한 정지 모델(덮개·잔해 없음, 글씨 = 보통 메시).
 */
export function buildClassicCartParts({ skinned = true, withStool = true } = {}) {
  const b = createStallBuilder(); const glass = []
  const bone = (i) => { if (skinned) b.bone(i) }
  bone(CLASSIC_CART_BONES.base)
  // 나무 몸통 + 위·아래 테두리 + 앞면 널빤지 홈
  b.box([1.7, 0.46, 0.84], [0, 0.65, 0], P.wood)
  b.box([1.78, 0.06, 0.92], [0, TOP - 0.03, 0], P.woodDark)
  b.box([1.74, 0.05, 0.88], [0, 0.42, 0], P.woodDark)
  for (const x of [-0.42, 0.42]) b.box([0.03, 0.4, 0.015], [x, 0.65, 0.425], P.woodDark, { outline: false })
  wheels(b, { x: 0.45, zHalf: 0.5 })
  // 손잡이(−x) + 받침다리 2
  for (const z of [-0.3, 0.3]) b.bar([-0.85, 0.74, z], [-1.32, 0.82, z], 0.05, P.woodDark)
  b.box([0.06, 0.06, 0.72], [-1.32, 0.82, 0], P.woodDark)
  for (const z of [-0.3, 0.3]) b.box([0.06, 0.42, 0.06], [-0.7, 0.21, z], P.woodDark)
  lpgTank(b, [-0.18, 0.02], [-0.45, TOP + 0.04, 0.0])
  // 붕어빵 틀(손잡이 쪽 앞) · 진열장(바퀴 쪽) · 종이봉투(틀 뒤) · 반죽 주전자 · 팥통
  fishGrill(b, { x0: -0.8, x1: 0.02, z0: -0.12, z1: 0.36, y: TOP })
  warmerCase(b, glass, { x0: 0.12, x1: 0.8, z0: -0.12, z1: 0.36, y: TOP, frame: P.steel })
  paperBags(b, [-0.55, TOP, -0.3], 0.1)
  b.box([0.36, 0.06, 0.2], [0.45, TOP + 0.03, -0.3], P.steelDark, { t: 0.015 })
  b.cyl(0.08, 0.07, 0.16, [0.36, TOP + 0.14, -0.3], P.white, { seg: 8, t: 0.015 })
  b.cyl(0.07, 0.06, 0.12, [0.56, TOP + 0.12, -0.3], '#6B3D22', { seg: 8, t: 0.015 })
  if (withStool) stool(b, [-0.2, -0.78])
  // 차양 기둥 4 + 빨강·크림 줄무늬 차양(앞 낮음) + 전구(빛 자체라 외곽선 없음)
  bone(CLASSIC_CART_BONES.awning)
  for (const x of [-1.02, 1.02]) for (const z of [-0.72, 0.5]) b.cyl(0.025, 0.025, z > 0 ? 1.72 : 1.86, [x, (z > 0 ? 1.72 : 1.86) / 2, z], P.pole, { seg: 6, t: 0.02 })
  classicAwning(b, skinned)
  bone(CLASSIC_CART_BONES.awning)
  b.bar([0.28, 1.73, 0.38], [0.28, 1.5, 0.38], 0.015, P.black, { outline: false })
  b.ball(0.065, [0.28, 1.45, 0.38], P.bulb, { detail: 1, outline: false })
  // 앞면 골판지 가격판(손글씨) — 판 몸통은 몸, 글씨는 캔버스 평면(skinned면 같은 뼈대의 SkinnedMesh)
  bone(CLASSIC_CART_BONES.sign)
  b.box([BOARD.w, BOARD.h, 0.02], BOARD.p, P.kraft, { r: [0, 0, BOARD.rz], t: 0.015 })
  bone(CLASSIC_CART_BONES.signPost)
  b.bar([CLASSIC_CART_SIGN_PIVOT[0] - 0.02, CLASSIC_CART_SIGN_PIVOT[1] - 0.03, BOARD.p[2] + 0.014], [CLASSIC_CART_SIGN_PIVOT[0] - 0.02, CLASSIC_CART_SIGN_PIVOT[1] + 0.005, BOARD.p[2] + 0.02], 0.012, C.rope, { outline: false })
  if (skinned) {
    b.bone(CLASSIC_CART_BONES.cover); classicCover(b)
    b.bone(CLASSIC_CART_BONES.wreck); classicWreckExtras(b)
  }
  const bones = skinned ? makeClassicBones() : null
  const body = b.build('bungeoppang-cart-classic', { bones })
  // 손글씨(시안 1과 같은 그림)
  const tex = drawBoardTexture({ bg: '#D7B282', border: '#9A6A3A', lines: [
    { text: '붕어빵', size: 108, color: '#C0281E', y: 0.36, rot: -0.04, stroke: '#FFF4DC' },
    { text: '3개 2천원', size: 64, color: '#1E1B22', y: 0.74, rot: 0.03, dx: -0.12 },
    { text: '팥·슈크림', size: 38, color: '#6B3D22', y: 0.78, rot: -0.06, dx: 0.33 },
  ] })
  // 글씨 평면은 골판지 앞면(+0.01)에서 0.007 앞(+0.017) — 0.004였을 때 판과 번갈아 깜빡였다(12-11)
  const letterGeo = planeAt(BOARD.w - 0.04, BOARD.h - 0.04, [BOARD.p[0], BOARD.p[1], BOARD.p[2] + 0.017], [0, 0, BOARD.rz])
  let lettering
  if (skinned) {
    const n = letterGeo.attributes.position.count
    const idx = new Uint16Array(n * 4); const w = new Float32Array(n * 4)
    for (let i = 0; i < n; i += 1) { idx[i * 4] = CLASSIC_CART_BONES.sign; w[i * 4] = 1 }
    letterGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4))
    letterGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4))
    lettering = new THREE.SkinnedMesh(letterGeo, boardMaterial(tex))
    body.add(lettering)
    body.updateMatrixWorld(true)
    lettering.bind(body.userData.skeleton, lettering.matrixWorld)
    lettering.frustumCulled = false
    // 묶은 뒤에 감춘다(묶기 전에 줄이면 쉬는 자세가 줄어든 상태로 굳는다).
    const sk = body.userData.skeleton.bones
    sk[CLASSIC_CART_BONES.cover].scale.setScalar(HIDDEN)
    sk[CLASSIC_CART_BONES.wreck].scale.setScalar(HIDDEN)
  } else {
    lettering = new THREE.Mesh(letterGeo, boardMaterial(tex))
  }
  lettering.name = 'stall-sign-lettering'
  return {
    body, glass: createGlass(glass), lettering,
    steam: [{ p: [-0.58, TOP + 0.26, 0.16], rise: 1.15, size: 0.15, speed: 0.4, phase: 0, drift: [0.05, 0, 0.75] }, { p: [-0.2, TOP + 0.26, 0.16], rise: 1.05, size: 0.13, speed: 0.34, phase: 0.5, drift: [-0.05, 0, 0.7] }],
    glow: { p: [0.28, 1.45, 0.38], size: 1.0, opacity: 0.55 }, pool: { p: [0.1, 0, 0.55], radius: 1.15, opacity: 0.26 },
    footprint: CLASSIC_CART_FOOTPRINT, height: CLASSIC_CART_HEIGHT,
  }
}

/**
 * 리어카 하나(THREE.Group). createMascotStall과 같은 꼴: userData = { steamMesh, glow, pool, glass, sign, lettering, body, bones, footprint,
 * height, stats }. sign = null(글씨는 판과 함께 떨어지므로 렌더러가 부서질 때 감추지 않게 — VillageBungeoppangStall은 `if (ud.sign)`로 감춘다).
 */
export function createClassicCart({ skinned = true, withStool = true } = {}) {
  const parts = buildClassicCartParts({ skinned, withStool })
  const root = new THREE.Group(); root.name = 'bungeoppang-cart-classic'
  root.add(parts.body)
  if (parts.glass) root.add(parts.glass)
  if (!skinned) root.add(parts.lettering)
  const steam = createSteamMesh(parts.steam); root.add(steam)
  const glow = createGlow(parts.glow); root.add(glow)
  const pool = createGroundPool(parts.pool); root.add(pool)
  animateSteam(steam, 0)
  Object.assign(root.userData, {
    variant: 'classic', steamMesh: steam, glow, pool, glass: parts.glass, sign: null, lettering: parts.lettering, body: parts.body,
    bones: skinned ? parts.body.userData.skeleton.bones : null, footprint: parts.footprint, height: parts.height,
    glowOpacity: parts.glow.opacity, stats: meshStats(root),
  })
  return root
}

// ── 자세: 멀쩡 · 마모 · 잔해 · 덮개 (뼈만 + 덮개/잔해 때 유리·빛 보이기). 할당 없음. ──
// wear = 렌더러가 부드럽게 따라가는 값 { sign, signX, awning, lean } — 목표값은 스7 렌더러(VillageBungeoppangStall poseStall)와 같다.
export const CLASSIC_CART_WEAR = Object.freeze([
  Object.freeze({ sign: 0, signX: 0, awning: 0, lean: 0 }),
  Object.freeze({ sign: 0.26, signX: 0, awning: 0.05, lean: 0 }),
  Object.freeze({ sign: 0.55, signX: -0.22, awning: 0.13, lean: 0.04 }),
])
export const CLASSIC_CART_FALL_SEC = 0.45
export const CLASSIC_CART_COVER_SEC = 1.0 // 덮개 내려오는 시간(스8 셔터 MARKET_SHUTTER_DROP_SEC와 같은 1.0초)
// 잔해 목표: 몸은 납작(높이 12%)하게 눌리고, 차양 천은 수평으로 그 위(꼭대기 y 약 0.3)에 내려앉는다(진열장 틀이 뚫고 나오지 않게). 기둥은 바닥 아래로 들어가 그루터기만 보인다.
// 판은 오른쪽 위 못을 축으로 돌며 앞(+z)으로 떨어져 바닥에 눕는다(글씨가 위를 본다).
export const CLASSIC_CART_WRECK = Object.freeze({
  baseSquash: 0.12, baseYaw: 0.08, baseRoll: -0.02,
  awning: Object.freeze([0.06, 0.28, AW.z0 + 0.04]), awningRot: Object.freeze([-AW_TILT, 0.1, -0.03]), flap: -0.35,
  sign: Object.freeze({ y: 0.035, dz: 0.22, rx: -Math.PI / 2, rz: 0.14 }),
})
const FLAP_PER_AWNING = 1.2 / 0.13 // 차양 처짐 0.05 → 끝 줄 0.46rad, 0.13 → 1.2rad(거의 수직으로 늘어짐)
const lerp = (a, b, k) => a + (b - a) * k
const AP = CLASSIC_CART_AWNING_PIVOT; const SP = CLASSIC_CART_SIGN_PIVOT
const W = CLASSIC_CART_WRECK

/**
 * state: { wear = CLASSIC_CART_WEAR[0], breakSec = -1 (부서진 뒤 흐른 초, 서 있으면 −1), cover = 0 (덮개 0..1), signSwing = 0 (맞을 때 판 흔들림 rad) }.
 * 흔들림 위치 이동·김·빛 세기는 부르는 쪽(스7 렌더러와 같음). 덮개·잔해에서는 유리·빛·바닥 빛을 감춘다.
 */
export function poseClassicCart(stall, { wear = CLASSIC_CART_WEAR[0], breakSec = -1, cover = 0, signSwing = 0 } = {}) {
  const ud = stall.userData
  const bones = ud.bones
  if (!bones) return
  const base = bones[1]; const awning = bones[2]; const sign = bones[3]; const post = bones[4]; const coverBone = bones[5]; const wreck = bones[6]; const flap = bones[7]
  if (breakSec >= 0) {
    const k = Math.min(1, breakSec / CLASSIC_CART_FALL_SEC); const f = k * k
    const bounce = breakSec > CLASSIC_CART_FALL_SEC && breakSec < CLASSIC_CART_FALL_SEC + 0.3 ? Math.sin((breakSec - CLASSIC_CART_FALL_SEC) / 0.3 * Math.PI) * 0.04 : 0
    base.position.set(0, 0, 0); base.rotation.set(0, lerp(0, W.baseYaw, f), lerp(wear.lean, W.baseRoll, f)); base.scale.set(1, lerp(1, W.baseSquash, f), 1)
    awning.position.set(lerp(AP[0], W.awning[0], f), lerp(AP[1], W.awning[1], f) + bounce, lerp(AP[2], W.awning[2], f))
    awning.rotation.set(lerp(wear.awning, W.awningRot[0], f), lerp(0, W.awningRot[1], f), lerp(0, W.awningRot[2], f)); awning.scale.setScalar(1)
    flap.quaternion.setFromAxisAngle(FLAP_AXIS, -lerp(wear.awning * FLAP_PER_AWNING, W.flap, f))
    sign.position.set(SP[0], lerp(SP[1], W.sign.y, f) + bounce * 0.5, lerp(SP[2], SP[2] + W.sign.dz, f))
    sign.rotation.set(lerp(wear.signX, W.sign.rx, f), 0, lerp(wear.sign, W.sign.rz, f))
    post.scale.setScalar(HIDDEN); coverBone.scale.setScalar(HIDDEN)
    wreck.scale.set(1, Math.max(HIDDEN, f), 1)
    if (ud.glass) ud.glass.visible = false
    ud.glow.visible = false; ud.pool.visible = false
    return
  }
  base.position.set(0, 0, 0); base.rotation.set(0, 0, wear.lean); base.scale.setScalar(1)
  awning.position.fromArray(AP); awning.rotation.set(wear.awning, 0, 0); awning.scale.setScalar(1)
  flap.quaternion.setFromAxisAngle(FLAP_AXIS, -wear.awning * FLAP_PER_AWNING)
  sign.position.fromArray(SP); sign.rotation.set(wear.signX, 0, wear.sign + signSwing)
  post.scale.setScalar(1); wreck.scale.setScalar(HIDDEN)
  const c = Math.max(0, Math.min(1, cover))
  if (c <= 0) coverBone.scale.setScalar(HIDDEN)
  else { const e = c * c * (3 - 2 * c); coverBone.scale.set(1, Math.max(0.02, e), 1) }
  const lit = c <= 0
  if (ud.glass) ud.glass.visible = true
  ud.glow.visible = lit; ud.pool.visible = lit
}

/** 김 줄기 수(animateSteam activeSources): 멀쩡 2 · 마모 1단계 1 · 2단계·덮개·잔해 0. */
export function classicCartSteamSources(level, { broken = false, cover = 0 } = {}) {
  if (broken || cover > 0) return 0
  return level === 0 ? 2 : level === 1 ? 1 : 0
}

// ── 파편(나무·빨강·크림 — 외곽선 없음, 인스턴스 1) ──
export const CLASSIC_CART_DEBRIS_COLORS = Object.freeze([P.wood, P.red, P.cream, P.woodDark, P.red, P.kraft, P.rubber, P.cream, P.wood, P.fish])
const _c = new THREE.Color()
export function createClassicCartDebrisMesh(count) {
  const material = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: getToonGradient() })
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, count)
  mesh.name = 'stall-debris'; mesh.frustumCulled = false; mesh.visible = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  for (let i = 0; i < count; i += 1) mesh.setColorAt(i, _c.set(CLASSIC_CART_DEBRIS_COLORS[i % CLASSIC_CART_DEBRIS_COLORS.length]))
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  return mesh
}

/** 콜라이더 가운데 기준 로컬(x, z) → 월드. */
export function classicCartLocalToWorld(rect, yaw, lx, lz, out = { x: 0, z: 0 }) {
  return localToWorld({ x: rect.x, z: rect.z }, yaw, lx, lz, out)
}

/**
 * 리어카 + 붕어빵 아저씨(스7과 같은 사람, buildVendorParts 기본 차림) + 연출 메시. createBungeoppangStallScene과 같은 꼴을 돌려준다:
 * { id, rect, yaw, origin, stall, vendor, home, seat, headSteam, debris, shots, root, bones }.
 * data = 콜라이더 사각형 { id, xUnits, zUnits, halfXUnits, halfZUnits } (월드 축 반크기 — 스3·스6은 0.8 × 1.25).
 * stage: 'stage3' | 'stage6' → CLASSIC_CART_STAGE_SETUP(yaw·아저씨 자리·앉는 자리 한 번에). yaw/vendorLocal/seatLocal을 따로 주면 그 값이 이긴다.
 */
export function createClassicCartScene(data, { stage = 'stage3', yaw: yawIn, vendorLocal: vendorIn, seatLocal: seatIn, debrisCount = 26, shotCount = 16, withStool = true } = {}) {
  const setup = CLASSIC_CART_STAGE_SETUP[stage] ?? CLASSIC_CART_STAGE_SETUP.stage3
  const yaw = yawIn ?? setup.yaw; const vendorLocal = vendorIn ?? setup.vendorLocal; const seatLocal = seatIn ?? setup.seatLocal
  const rect = { x: data.xUnits, z: data.zUnits, halfX: data.halfXUnits, halfZ: data.halfZUnits }
  const origin = classicCartLocalToWorld(rect, yaw, CLASSIC_CART_MODEL_OFFSET[0], CLASSIC_CART_MODEL_OFFSET[1], { x: 0, z: 0 })
  const stall = createClassicCart({ skinned: true, withStool })
  stall.name = 'bungeoppang-classic-cart'
  stall.position.set(origin.x, 0, origin.z); stall.rotation.y = yaw
  const vendor = buildVendorParts()
  const home = classicCartLocalToWorld(rect, yaw, vendorLocal[0], vendorLocal[1], { x: 0, z: 0 })
  const seat = classicCartLocalToWorld(rect, yaw, seatLocal[0], seatLocal[1], { x: 0, z: 0 })
  vendor.position.set(home.x, 0, home.z); vendor.rotation.y = yaw
  const headSteam = createSteamMesh([{ p: [0, 1.6, 0], rise: 0.55, size: 0.08, speed: 1.6, phase: 0, drift: [0, 0, 0] }], { opacity: 0.85 })
  headSteam.name = 'vendor-head-steam'; headSteam.visible = false
  const debris = createClassicCartDebrisMesh(debrisCount)
  const shots = createFishShotMesh(shotCount)
  const root = new THREE.Group(); root.name = 'bungeoppang-classic-cart-root'
  root.add(stall); root.add(vendor); root.add(headSteam); root.add(debris); root.add(shots)
  root.userData.stats = { stall: meshStats(stall), vendor: meshStats(vendor), headSteam: meshStats(headSteam), debris: meshStats(debris), shots: meshStats(shots) }
  return { id: data.id, rect, yaw, origin, stall, vendor, home, seat, headSteam, debris, shots, root, bones: stall.userData.bones }
}

/** 몸·외곽선 삼각형 중 덮개(5)·잔해 덤(6) 뼈에 붙은 몫(측정·예산용). */
export function classicCartBoneTriangles(stall) {
  const out = { cover: 0, wreck: 0 }
  for (const mesh of [stall.userData.body.userData.solidMesh, stall.userData.body.children.find((o) => /-outline$/.test(o.name))]) {
    if (!mesh?.geometry?.attributes.skinIndex) continue
    const si = mesh.geometry.attributes.skinIndex
    for (let v = 0; v < si.count; v += 3) {
      const bone = si.getX(v)
      if (bone === CLASSIC_CART_BONES.cover) out.cover += 1
      else if (bone === CLASSIC_CART_BONES.wreck) out.wreck += 1
    }
  }
  return out
}
export { triCount }
