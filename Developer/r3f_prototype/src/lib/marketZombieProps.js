// Stage 8 「새싹 상점가」 시장 좀비(E113~E119) 소품 지오메트리. 2026-12-05, threemini. three만 의존(React 없음).
//
// 두 출처:
//  - 팩 소품(pk*): Kenney Food Kit · Mini Shop(CC0)을 scripts/build_market_zombie_props.mjs가 Mini 좀비 팔레트 칸으로 옮겨 구운
//    삼각형 목록(lib/marketZombieProps.data.js). 출처 기록 src/assets/models/market_zombies/PROVENANCE.json.
//  - 손으로 만든 소품(v8*): 상자·원기둥·이십면체를 팔레트 칸 UV로 찍은 프로젝트 소유 지오메트리.
// 둘 다 Mini 좀비와 같은 아틀라스(mini_zombies_kenney.glb 안의 팔레트 칸)만 쓰므로 몸 파트에 합쳐도 드로콜이 늘지 않는다.
// 새 텍스처·새 GLB·새 팔레트 칸 없음.
//
// 좌표는 Kenney 단위(몸 키 0.671). 원점 = 소품을 붙이는 닻(손 소품은 손, 머리 소품은 머리 상자 가운데 'headCentre',
// 몸통 소품은 몸통 피벗 기준), +y = 위, +z = 몸 앞. 손 소품은 팔을 내린 쉬는 자세에서 아래로 늘어지게(−y) 만든다.
// 지오메트리는 non-indexed, 속성은 position·uv뿐이다(법선은 몸 빌드가 면 법선으로 다시 만든다).
// chan(선택) = 삼각형 묶음의 색 채널(lib/marketZombieLookGeometry.js — 모습마다 다른 팔레트 칸으로 바뀐다).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { miniPaletteRectOf } from './miniZombieRoster.js'
import MARKET_ZOMBIE_PACK_PROPS from './marketZombieProps.data.js'

function slotUv(slot) {
  const rect = miniPaletteRectOf(slot)
  if (!rect) throw new Error(`market zombie prop: palette slot ${slot} missing`)
  return [(rect.x + rect.width / 2) / 512, (rect.y + rect.height * 0.5) / 512]
}

// 한 조각 = non-indexed position·uv(+ 삼각형마다 같은 값인 채널 표시 'lookChan' — 0 = 채널 없음).
function finishPiece(geometry, slot, chan = 0) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  if (g !== geometry) geometry.dispose()
  for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name)
  const [u, v] = slotUv(slot)
  const n = g.attributes.position.count
  const uv = new Float32Array(n * 2)
  for (let i = 0; i < n; i += 1) { uv[i * 2] = u; uv[i * 2 + 1] = v }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('lookChan', new THREE.BufferAttribute(new Float32Array(n).fill(chan), 1))
  return g
}
const _e = new THREE.Euler(); const _q = new THREE.Quaternion(); const _m = new THREE.Matrix4()
function place(g, at = [0, 0, 0], rot = [0, 0, 0], scale = 1) {
  const s = Array.isArray(scale) ? scale : [scale, scale, scale]
  _m.compose(new THREE.Vector3(...at), _q.setFromEuler(_e.set(rot[0], rot[1], rot[2])), new THREE.Vector3(...s))
  return g.applyMatrix4(_m)
}
// 상자: 두 모서리(min, max).
function box(min, max, slot, chan = 0) {
  const g = new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2])
  g.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2)
  return finishPiece(g, slot, chan)
}
// 원기둥(기본 축 = y): 가운데 at, 회전 rot.
function cyl(rTop, rBottom, h, segs, at, rot, slot, chan = 0) {
  return finishPiece(place(new THREE.CylinderGeometry(rTop, rBottom, h, segs, 1), at, rot), slot, chan)
}
// 둥근 덩어리(이십면체 1단 = 20 삼각형): 가운데 at, 반지름 r(축별 배율 가능).
function lump(r, at, slot, chan = 0, stretch = [1, 1, 1]) {
  return finishPiece(place(new THREE.IcosahedronGeometry(r, 0), at, [0, 0, 0], stretch), slot, chan)
}
// 팩 소품 → 같은 모양 조각(삼각형마다 굽힌 칸). slotMap으로 칸을 바꿀 수 있다.
export function marketPackPropGeometry(name, { at = [0, 0, 0], rot = [0, 0, 0], scale = 1, slotMap = null, chanOf = null } = {}) {
  const data = MARKET_ZOMBIE_PACK_PROPS[name]
  if (!data) throw new Error(`market zombie prop: pack prop ${name} missing`)
  const n = data.slots.length * 3
  const position = new Float32Array(data.position)
  const uv = new Float32Array(n * 2)
  const chan = new Float32Array(n)
  for (let t = 0; t < data.slots.length; t += 1) {
    const baked = data.slotNames[data.slots[t]]
    const slot = slotMap?.[baked] ?? baked
    const [u, v] = slotUv(slot)
    const c = chanOf?.[baked] ?? 0
    for (let k = 0; k < 3; k += 1) { uv[(t * 3 + k) * 2] = u; uv[(t * 3 + k) * 2 + 1] = v; chan[t * 3 + k] = c }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('lookChan', new THREE.BufferAttribute(chan, 1))
  return place(g, at, rot, scale)
}
const merge = (list) => mergeGeometries(list, false)

// 색 채널 번호(lib/marketZombieLookGeometry.js MARKET_LOOK_CHANNELS와 같다): 1 피부 · 2 윗옷 · 3 아래옷 · 4 머리카락 · 5 모자 · 6 물건 · 7 신발 · 8 장식.
const HAT = 5; const ITEM = 6; const HAIR = 4

// ── 손으로 만든 소품 + 팩 소품 조합(이름 → 빌더). 빌더는 매번 새 지오메트리를 돌려준다(몸 빌드가 한 번만 부른다). ──
export const MARKET_ZOMBIE_PROPS = Object.freeze({
  // ── E113 장보기 손님: 머리 ──
  // 뽀글 파마: 머리 위·옆·뒤를 덮는 머리숱 + 위쪽 곱슬 덩어리 6개(얼굴 앞면 z 0.16은 가리지 않는다). 채널 = 머리카락.
  v8Perm: () => merge([
    box([-0.178, 0.1, -0.178], [0.178, 0.205, 0.13], 'coffeeDark', HAIR),
    box([-0.182, -0.04, -0.18], [-0.15, 0.12, 0.08], 'coffeeDark', HAIR),
    box([0.15, -0.04, -0.18], [0.182, 0.12, 0.08], 'coffeeDark', HAIR),
    box([-0.17, -0.06, -0.19], [0.17, 0.12, -0.15], 'coffeeDark', HAIR),
    lump(0.072, [-0.1, 0.2, 0.06], 'coffeeDark', HAIR), lump(0.072, [0.1, 0.2, 0.06], 'coffeeDark', HAIR),
    lump(0.075, [-0.1, 0.21, -0.08], 'coffeeDark', HAIR), lump(0.075, [0.1, 0.21, -0.08], 'coffeeDark', HAIR),
    lump(0.07, [0, 0.235, -0.01], 'coffeeDark', HAIR), lump(0.065, [0, 0.18, -0.16], 'coffeeDark', HAIR),
  ]),
  // 머릿수건: 정수리·양옆을 덮고 턱 밑에서 묶은 수건. 채널 = 모자.
  v8Headscarf: () => merge([
    box([-0.176, 0.105, -0.18], [0.176, 0.19, 0.15], 'chefWhite', HAT),
    box([-0.184, -0.15, -0.16], [-0.158, 0.15, 0.1], 'chefWhite', HAT),
    box([0.158, -0.15, -0.16], [0.184, 0.15, 0.1], 'chefWhite', HAT),
    box([-0.17, -0.12, -0.19], [0.17, 0.15, -0.155], 'chefWhite', HAT),
    box([-0.045, -0.2, 0.08], [0.045, -0.15, 0.15], 'chefWhite', HAT),
    box([0.02, -0.25, 0.1], [0.06, -0.19, 0.13], 'chefWhite', HAT),
  ]),
  // 선캡: 이마 띠 + 앞으로 크게 뻗은 챙(위 카메라에서 크게 보인다). 채널 = 모자.
  v8SunVisor: () => merge([
    box([-0.168, 0.075, 0.148], [0.168, 0.12, 0.172], 'mochiRose', HAT),
    box([-0.172, 0.075, -0.17], [-0.155, 0.12, 0.16], 'mochiRose', HAT),
    box([0.155, 0.075, -0.17], [0.172, 0.12, 0.16], 'mochiRose', HAT),
    box([-0.165, 0.075, -0.175], [0.165, 0.12, -0.158], 'mochiRose', HAT),
    box([-0.19, 0.07, 0.16], [0.19, 0.088, 0.37], 'mochiRose', HAT),
  ]),
  // 헌팅캡: 납작한 모자 + 짧은 챙. 채널 = 모자.
  v8FlatCap: () => merge([
    box([-0.172, 0.115, -0.175], [0.172, 0.185, 0.165], 'apronBrown', HAT),
    box([-0.16, 0.165, -0.15], [0.16, 0.2, 0.12], 'apronBrown', HAT),
    box([-0.14, 0.11, 0.16], [0.14, 0.13, 0.25], 'apronBrown', HAT),
  ]),
  // 등산 벙거지: 둥근 모자 + 넓은 챙. 채널 = 모자.
  v8HikingHat: () => merge([
    cyl(0.135, 0.165, 0.11, 8, [0, 0.215, 0], [0, Math.PI / 8, 0], 'bagMustard', HAT),
    cyl(0.25, 0.25, 0.018, 8, [0, 0.158, 0.01], [0, Math.PI / 8, 0], 'bagMustard', HAT),
  ]),
  // 야구모자(뒤로 쓴 학생 모자는 학교 톤이라 앞으로): 둥근 모자 + 앞 챙. 채널 = 모자.
  v8BallCap: () => merge([
    box([-0.17, 0.11, -0.175], [0.17, 0.2, 0.165], 'teamBlue', HAT),
    box([-0.13, 0.115, 0.16], [0.13, 0.13, 0.3], 'teamBlue', HAT),
  ]),
  // ── E113: 등 ──
  // 등산 배낭(몸통 'back' 닻 = 몸통 뒷면). 채널 = 물건.
  v8Backpack: () => merge([
    box([-0.1, -0.06, -0.105], [0.1, 0.17, 0], 'shirtGreen', ITEM),
    box([-0.105, 0.12, -0.115], [0.105, 0.18, -0.01], 'shadowBlack'),
    box([-0.07, -0.03, -0.13], [0.07, 0.07, -0.1], 'shadowBlack'),
  ]),
  // ── E113: 손(오른손 닻, 아래로 늘어진다) ──
  // 대파 꽂힌 장바구니: 팩 종이 봉투(Food Kit bag) + 팩 대파(Food Kit leek) 두 줄기가 위로 삐죽.
  v8LeekBag: () => merge([
    marketPackPropGeometry('pkGroceryBag', { at: [0, -0.215, 0], scale: 0.32, slotMap: { bagMustard: 'mochiPink', ballOrange: 'mochiRose' }, chanOf: { bagMustard: ITEM } }),
    marketPackPropGeometry('pkLeek', { at: [-0.012, -0.17, 0.02], rot: [0.12, 0, 0.18], scale: 0.3 }),
    marketPackPropGeometry('pkLeek', { at: [0.018, -0.17, -0.015], rot: [-0.1, 0, -0.12], scale: 0.27 }),
  ]),
  // 검은 비닐봉지: 봉지 + 손잡이 둘 + 삐져나온 쪽파.
  v8BlackBag: () => merge([
    box([-0.065, -0.2, -0.05], [0.065, -0.055, 0.05], 'chairBlack'),
    lump(0.07, [0, -0.17, 0], 'chairBlack', 0, [1, 0.7, 0.8]),
    box([-0.05, -0.06, -0.008], [-0.03, 0.005, 0.008], 'chairBlack'),
    box([0.03, -0.06, -0.008], [0.05, 0.005, 0.008], 'chairBlack'),
    box([-0.02, -0.09, 0.0], [-0.004, 0.06, 0.016], 'shirtGreen'),
    box([0.006, -0.09, -0.01], [0.022, 0.04, 0.006], 'eyeGreen'),
  ]),
  // 장바구니 바구니: 등나무 바구니 + 손잡이 + 사과 두 알. 채널 = 물건(바구니 색).
  v8Basket: () => merge([
    box([-0.085, -0.2, -0.065], [0.085, -0.115, 0.065], 'woodBrown', ITEM),
    box([-0.09, -0.125, -0.07], [0.09, -0.108, 0.07], 'apronBrown'),
    box([-0.085, -0.115, -0.01], [-0.07, -0.005, 0.01], 'apronBrown'),
    box([0.07, -0.115, -0.01], [0.085, -0.005, 0.01], 'apronBrown'),
    box([-0.085, -0.012, -0.01], [0.085, 0.006, 0.01], 'apronBrown'),
    lump(0.04, [-0.035, -0.105, 0.015], 'giantBallRed'), lump(0.038, [0.035, -0.1, -0.015], 'giantBallRed'),
  ]),
  // 고등어 한 손(손으로 만든 것 — 팩 fish는 210 삼각형이라 밥줄 예산에 비쌌다): 꼬리를 쥐고 은빛 몸이 아래로, 등은 남색.
  v8Fish: () => merge([
    box([-0.006, -0.05, -0.03], [0.006, 0.0, 0.03], 'lidGrey'),
    lump(0.05, [0, -0.13, 0], 'silver', 0, [0.45, 1.7, 0.9]),
    box([-0.012, -0.2, 0.0], [0.012, -0.07, 0.038], 'conductorNavy'),
    box([-0.022, -0.2, 0.025], [0.022, -0.18, 0.04], 'shadowBlack'),
  ]),
  // 무 한 개(팩 Food Kit radish): 잎을 쥐고 흰 뿌리가 아래로.
  v8Radish: () => marketPackPropGeometry('pkRadish', { at: [0, 0.02, 0], rot: [Math.PI, 0, 0], scale: 0.36 }),
  // 배추 한 통(팩 Food Kit cabbage): 손바닥 위에.
  v8Cabbage: () => marketPackPropGeometry('pkCabbage', { at: [0, -0.12, 0.02], rot: [0, 0.4, 0], scale: 0.42 }),
  // 당근 한 단(팩 Food Kit carrot 두 개): 잎을 쥐고 아래로.
  v8Carrots: () => merge([
    marketPackPropGeometry('pkCarrot', { at: [-0.018, 0.03, 0], rot: [Math.PI, 0, 0.12], scale: 0.27 }),
    marketPackPropGeometry('pkCarrot', { at: [0.02, 0.03, 0.01], rot: [Math.PI, 0, -0.1], scale: 0.25 }),
  ]),
  // ── 떨이 손님 표식 ──
  // 빨간 머리띠(이마 둘레, 눈썹 위 — 머리 'headCentre' 닻 기준 y 0.045~0.09) + 뒤 매듭 꼬리.
  v8SaleHeadband: () => merge([
    box([-0.18, 0.045, 0.15], [0.18, 0.09, 0.182], 'teamRed'),
    box([-0.186, 0.045, -0.17], [-0.158, 0.09, 0.16], 'teamRed'),
    box([0.158, 0.045, -0.17], [0.186, 0.09, 0.16], 'teamRed'),
    box([-0.17, 0.045, -0.192], [0.17, 0.09, -0.162], 'teamRed'),
    box([-0.05, -0.04, -0.205], [-0.01, 0.07, -0.185], 'teamRed'),
    box([0.01, -0.05, -0.205], [0.05, 0.06, -0.185], 'teamRed'),
  ]),
  // 치켜든 「떨이」 전단: 손에 쥔 막대 + 노란 판 + 앞뒤 빨간 글씨 줄 + 빨간 테두리. 판은 팔 끝 방향(쉬는 자세 −y) 0.15~0.33 —
  // 팔을 머리 위로 들면 머리 위로 솟는다.
  v8SaleFlyer: () => merge([
    box([-0.009, -0.2, -0.009], [0.009, 0.02, 0.009], 'woodBrown'),
    box([-0.12, -0.335, -0.012], [0.12, -0.15, 0.012], 'capYellow'),
    box([-0.125, -0.34, -0.016], [0.125, -0.315, 0.016], 'teamRed'),
    box([-0.125, -0.165, -0.016], [0.125, -0.145, 0.016], 'teamRed'),
    box([-0.09, -0.29, -0.018], [0.09, -0.265, 0.018], 'teamRed'),
    box([-0.09, -0.225, -0.018], [0.03, -0.2, 0.018], 'teamRed'),
    box([0.055, -0.235, -0.018], [0.09, -0.19, 0.018], 'teamRed'),
  ]),
  // ── E114 짐수레 짐꾼 ──
  // 수건 머리띠(흰 띠 + 옆 매듭). 머리 'headCentre' 닻.
  v8TowelBand: () => merge([
    box([-0.18, 0.045, 0.15], [0.18, 0.095, 0.182], 'chefWhite'),
    box([-0.186, 0.045, -0.17], [-0.158, 0.095, 0.16], 'chefWhite'),
    box([0.158, 0.045, -0.17], [0.186, 0.095, 0.16], 'chefWhite'),
    box([-0.17, 0.045, -0.192], [0.17, 0.095, -0.162], 'chefWhite'),
    box([0.18, 0.02, 0.02], [0.225, 0.11, 0.07], 'chefWhite'),
  ]),
  // 짐수레(팩 Mini Shop hand-truck, 상자 포함) + 위에 쌓은 상자 두 개(노란 테이프). 몸 바닥 기준 loose, 앞 0.3.
  v8HandTruck: () => merge([
    marketPackPropGeometry('pkHandTruck', { at: [0, 0, 0], rot: [0, Math.PI, 0], scale: 0.92 }),
    box([-0.13, 0.36, -0.03], [0.13, 0.53, 0.2], 'bagBrown'),
    box([-0.135, 0.43, 0.07], [0.135, 0.455, 0.11], 'capYellow'),
    box([-0.11, 0.53, 0.0], [0.11, 0.66, 0.17], 'apronBrown'),
    box([-0.115, 0.585, 0.065], [0.115, 0.605, 0.1], 'capYellow'),
  ]),
  // 주황 작업 조끼(몸통 앞면 'chest' 닻): 반사띠 두 줄.
  v8WorkVest: () => merge([
    box([-0.11, -0.11, -0.005], [0.11, 0.07, 0.014], 'jerseyOrange'),
    box([-0.112, -0.06, 0.012], [0.112, -0.04, 0.02], 'silver'),
    box([-0.112, 0.01, 0.012], [0.112, 0.03, 0.02], 'silver'),
  ]),
  // ── E115 군밤 장수 ──
  // 군밤 모자(귀덮개 털모자): 갈색 모자 + 흰 털 테 + 양쪽 귀덮개. 머리 'headCentre' 닻.
  v8TrapperHat: () => merge([
    box([-0.18, 0.13, -0.18], [0.18, 0.245, 0.17], 'bagBrown'),
    box([-0.186, 0.11, 0.155], [0.186, 0.165, 0.2], 'chefWhite'),
    box([-0.2, -0.13, -0.11], [-0.162, 0.15, 0.1], 'bagBrown'),
    box([0.162, -0.13, -0.11], [0.2, 0.15, 0.1], 'bagBrown'),
    box([-0.205, -0.15, -0.1], [-0.165, -0.11, 0.09], 'chefWhite'),
    box([0.165, -0.15, -0.1], [0.205, -0.11, 0.09], 'chefWhite'),
    lump(0.05, [0, 0.26, 0], 'apronBrown'),
  ]),
  // 누빔 조끼(몸통 앞면): 갈색 + 가로 누빔 줄.
  v8QuiltVest: () => merge([
    box([-0.112, -0.11, -0.005], [0.112, 0.08, 0.016], 'apronBrown'),
    box([-0.114, -0.05, 0.014], [0.114, -0.035, 0.022], 'coffeeDark'),
    box([-0.114, 0.015, 0.014], [0.114, 0.03, 0.022], 'coffeeDark'),
  ]),
  // 군밤 굽는 팬(팩 Food Kit frying-pan)에 군밤 다섯 알(왼손 닻). 손잡이를 쥐고 팬이 팔 끝 방향(쉬는 자세 −y), 팬 바닥이 +z —
  // 팔을 앞으로 수평으로 들면 팬이 앞으로 나오고 군밤이 위를 향한다.
  v8ChestnutPan: () => merge([
    marketPackPropGeometry('pkFryingPan', { at: [0, -0.12, 0], rot: [Math.PI / 2, 0, 0], scale: 0.27, slotMap: { jerseyOrange: 'chairBlack', ballOrange: 'shadowBlack' } }),
    lump(0.03, [-0.04, -0.15, 0.04], 'coffeeDark'), lump(0.03, [0.035, -0.17, 0.04], 'coffeeDark'), lump(0.03, [0, -0.2, 0.04], 'coffeeDark'),
    lump(0.028, [0.04, -0.21, 0.038], 'apronBrown'), lump(0.028, [-0.04, -0.2, 0.038], 'apronBrown'),
  ]),
  // 던질 군밤 한 줌(오른손, 예고·던지기 때만 보인다).
  v8ChestnutHand: () => merge([
    lump(0.035, [0, -0.03, 0.02], 'coffeeDark'), lump(0.03, [0.03, -0.01, 0], 'apronBrown'), lump(0.03, [-0.028, -0.012, -0.01], 'coffeeDark'),
  ]),
  // ── E116 마네킹 ──
  // 진열대 받침(팩 Mini Shop mannequin의 받침만, 몸 바닥 기준 loose — 서 있는 동안만 보인다).
  v8MannequinStand: () => merge([
    marketPackPropGeometry('pkMannequinStand', { at: [0, -0.002, 0], scale: [1.25, 1, 1.25], slotMap: { ballOrange: 'suitCharcoal', jerseyOrange: 'shadowBlack' } }),
    box([-0.012, 0.04, -0.012], [0.012, 0.2, 0.012], 'silver'),
  ]),
  // 손목에 매단 가격표(흰 표 + 빨간 끈 + 빨간 줄).
  v8PriceTag: () => merge([
    box([-0.004, -0.06, -0.004], [0.004, 0.0, 0.004], 'teamRed'),
    box([-0.035, -0.12, -0.006], [0.035, -0.06, 0.006], 'pagesWhite'),
    box([-0.025, -0.1, 0.006], [0.025, -0.09, 0.01], 'teamRed'),
  ]),
  // 목걸이(몸통 앞면): 금색 줄 + 큰 펜던트.
  v8Necklace: () => merge([
    box([-0.07, 0.05, 0.0], [0.07, 0.065, 0.02], 'conductorGold'),
    box([-0.02, 0.0, 0.0], [0.02, 0.05, 0.024], 'conductorGold'),
  ]),
  // ── E117 쌀가마 ──
  // 쌀가마니(몸통 'back' 닻, 어깨 위로 크게 솟는다): 흰 자루 + 빨간·파란 띠 + 묶은 주둥이.
  v8RiceSack: () => merge([
    box([-0.2, 0.08, -0.25], [0.2, 0.37, 0.02], 'pagesWhite'),
    lump(0.16, [0, 0.24, -0.12], 'pagesWhite', 0, [1.3, 0.95, 0.95]),
    box([-0.205, 0.17, -0.255], [0.205, 0.2, 0.025], 'teamRed'),
    box([-0.205, 0.23, -0.255], [0.205, 0.25, 0.025], 'teamBlue'),
    box([-0.2, 0.37, -0.15], [-0.14, 0.42, -0.08], 'bagMustard'),
    box([0.14, 0.37, -0.15], [0.2, 0.42, -0.08], 'bagMustard'),
  ]),
  // ── E118 확성기 호객꾼 ──
  // 확성기(오른손 닻): 흰 몸통 + 빨간 나팔 테 + 검은 손잡이. 나팔이 팔 끝 방향(쉬는 자세 −y) — 팔을 앞으로 들면 앞을 향한다.
  v8Megaphone: () => merge([
    cyl(0.03, 0.03, 0.06, 8, [0, -0.035, 0.03], [0, 0, 0], 'white'),
    cyl(0.085, 0.035, 0.14, 10, [0, -0.135, 0.03], [0, 0, 0], 'white'),
    cyl(0.09, 0.09, 0.02, 10, [0, -0.21, 0.03], [0, 0, 0], 'teamRed'),
    box([-0.012, -0.02, -0.02], [0.012, 0.03, 0.01], 'chairBlack'),
  ]),
  // 호객 띠(어깨에서 허리로 비스듬한 노란 띠, 몸통 앞면 닻).
  v8HawkerSash: () => merge([
    place(box([-0.02, -0.15, 0.0], [0.02, 0.15, 0.022], 'capYellow'), [0, -0.02, 0.004], [0, 0, 0.62]),
  ]),
  // ── E119 떡메 장사(치프) ──
  // 떡메: 긴 나무 자루 + 굵은 나무 머리(둥근 테 두 줄) + 치는 면에 붙은 하얀 떡. 오른손 닻, 자루가 팔 끝 방향(쉬는 자세 −y)으로 뻗는다 —
  // 팔을 머리 위로 들면 떡메 머리가 위로, 내려치면 앞 바닥으로 간다. 치는 면 = +z(앞).
  v8Mallet: () => merge([
    box([-0.017, -0.46, -0.017], [0.017, 0.07, 0.017], 'woodBrown'),
    cyl(0.085, 0.085, 0.24, 8, [0, -0.52, 0], [Math.PI / 2, 0, 0], 'woodBrown'),
    cyl(0.089, 0.089, 0.025, 8, [0, -0.52, -0.08], [Math.PI / 2, 0, 0], 'apronBrown'),
    cyl(0.089, 0.089, 0.025, 8, [0, -0.52, 0.08], [Math.PI / 2, 0, 0], 'apronBrown'),
    lump(0.05, [0, -0.52, 0.125], 'mochiWhite', 0, [1, 1, 0.7]),
  ]),
  // 흰 앞치마(몸통 앞면) + 빨간 끈.
  v8WhiteApron: () => merge([
    box([-0.105, -0.16, 0.0], [0.105, 0.06, 0.014], 'chefWhite'),
    box([-0.11, -0.02, 0.012], [0.11, 0.0, 0.018], 'teamRed'),
  ]),
})

export function marketZombiePropGeometry(name) {
  const build = MARKET_ZOMBIE_PROPS[name]
  return build ? build() : null
}
