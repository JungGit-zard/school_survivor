// Stage 8 「새싹 상점가」 시장 좀비 E113~E119 몸 표(2026-12-05 단계 C, threemini — 단계 A levelmini 자리표시를 바꿨다).
// 행동·스탯·스폰은 이 표를 읽지 않는다. visualId 열쇠는 lib/marketZombieContent.js MARKET_ROWS[id].visualId와 같다.
//
// 그리는 길: components/MiniZombieLayer.jsx가 2차·마을 표와 같은 레이어에서 그린다. 다만 시장 표는 전부 「모습 묶음」(lookSet,
// lib/marketZombieLookGeometry.js)이다 — 한 종의 모든 모습(몸 파트·소품)을 파트마다 지오메트리 하나에 합치고, 개체마다 비트 마스크와
// 색 채널 칸으로 고른다. 그래서 E113의 모습 12가지도 드로콜은 스7 종 하나와 같다(파트 6 × 몸·외곽선 = 12).
//   - 몸: 이미 GLB에 있는 Kenney Mini Characters 2.0(CC0) 몸 파트(파트마다 다른 몸에서 골라 섞을 수 있다 — 같은 리그·같은 피벗).
//   - 소품: lib/marketZombieProps.js(Kenney Food Kit · Mini Shop CC0 팩 소품을 팔레트 칸으로 구운 것 + 손으로 만든 상자 소품).
//   - 색: Mini 좀비 공용 아틀라스 1장의 이미 구운 팔레트 칸만. 새 바이트는 소품 데이터(삼각형 목록)뿐, 새 텍스처·GLB 없음.
//   - 얼굴: SDF 셰이더(lib/marketZombieFace.js, 시장 좀비 전원 InstancedMesh 1개 = 드로콜 +1). Kenney 눈·입 조각은 피부색으로 지운다.
// 모습 번호는 풀이 정한다(enemyEntityPool pool.look — 살아 있는 수가 가장 적은 모습, lib/zombieLooks.js ZOMBIE_LOOK_COUNT_OVERRIDES).
//
// 실루엣 규칙(Terry "특수는 밥줄보다 세 보여야"): 밥줄 E113은 크기 1.0·작은 손 물건, 특수는 큰 소품 하나 + 강한 색 하나.
//   E113 장보기 손님   모습 12(머리 3 × 모자·머리 6 × 손 물건 7 × 옷 색) — 장바구니·검은 봉지·대파·생선·무·배추·당근
//   E114 짐수레 짐꾼   상자를 높이 쌓은 짐수레(Mini Shop hand-truck) + 주황 조끼 + 흰 수건 머리띠
//   E115 군밤 장수     귀덮개 털모자 + 군밤 팬(Food Kit frying-pan) + 누빔 조끼, 예고 때 오른손에 군밤 한 줌
//   E116 마네킹        흰 플라스틱 몸 + 빨간 원피스 + 가격표, 서 있는 동안 진열 받침(Mini Shop mannequin)·진열 자세·얼굴 없음
//   E117 쌀가마        등에 진 큰 흰 쌀가마니(머리 위로 솟는다) + 민머리 수염
//   E118 확성기 호객꾼 흰·빨강 확성기 + 노란 재킷 + 노란 어깨띠
//   E119 떡메 장사     큰 나무 떡메 + 흰 앞치마·두건 (치프, 1.55배)
// 떨이 손님(반짝 세일 줄, pool.saleShop ≥ 0): E113 몸 그대로 + 빨간 머리띠 + 머리 위로 치켜든 노란 「떨이」 전단(손 물건은 내려놓는다).
//
// 채널: skin · top(윗옷) · bottom(아래옷) · hair · hat · item(손 물건 색) · shoe · accent. 조각의 chan은 Kenney 칸 → 채널.

const ERASE_FACE = Object.freeze({ eye: 'skin', mouth: 'skin' })
// Kenney male-b 몸(파란 바지·빨간 셔츠·갈색 신발)을 밥줄 공용 몸으로 쓴다.
const SHOPPER_BODY = Object.freeze([
  { id: 'torso', body: 'male-b', part: 'torso', chan: { r2c15: 'top', r2c1: 'top', r2c4: 'skin' } },
  { id: 'armL', body: 'male-b', part: 'armL', chan: { skin: 'skin', r2c15: 'top' } },
  { id: 'armR', body: 'male-b', part: 'armR', chan: { skin: 'skin', r2c15: 'top' } },
  { id: 'legL', body: 'male-b', part: 'legL', chan: { skin: 'skin', r1c1: 'bottom', r2c1: 'shoe' } },
  { id: 'legR', body: 'male-b', part: 'legR', chan: { skin: 'skin', r1c1: 'bottom', r2c1: 'shoe' } },
])
const BODY = ['torso', 'armL', 'armR', 'legL', 'legR']
const hand = (id, prop, extra = {}) => ({ id, prop, part: 'armR', anchor: 'hand', hideOn: 'sale', ...extra })
const hat = (id, prop, extra = {}) => ({ id, prop, part: 'head', anchor: 'headCentre', ...extra })

const SHOPPER_LOOK_SET = Object.freeze({
  pieces: [
    ...SHOPPER_BODY,
    // 머리 3가지: 아주머니(올린 머리 female-a) · 수염 아저씨(male-b) · 짧은 머리(male-f)
    { id: 'headF', body: 'female-a', part: 'head', chan: { skin: 'skin', r3c7: 'hair', ...ERASE_FACE } },
    { id: 'headB', body: 'male-b', part: 'head', chan: { skin: 'skin', r2c1: 'hair', r2c3: 'hair', ...ERASE_FACE } },
    { id: 'headM', body: 'male-f', part: 'head', chan: { skin: 'skin', r3c7: 'hair', ...ERASE_FACE } },
    hat('perm', 'v8Perm', { chan: 'hair' }),
    hat('scarf', 'v8Headscarf', { chan: 'hat' }),
    hat('visor', 'v8SunVisor', { chan: 'hat' }),
    hat('flatCap', 'v8FlatCap', { chan: 'hat' }),
    hat('hikingHat', 'v8HikingHat', { chan: 'hat' }),
    hat('ballCap', 'v8BallCap', { chan: 'hat' }),
    { id: 'backpack', prop: 'v8Backpack', part: 'torso', anchor: 'back' },
    hand('leekBag', 'v8LeekBag'),
    hand('blackBag', 'v8BlackBag'),
    hand('basket', 'v8Basket'),
    hand('fish', 'v8Fish'),
    hand('radish', 'v8Radish'),
    hand('cabbage', 'v8Cabbage'),
    hand('carrots', 'v8Carrots'),
    // 떨이 손님 표식(스폰 표식이 있을 때만)
    hat('saleBand', 'v8SaleHeadband', { flag: 'sale' }),
    { id: 'saleFlyer', prop: 'v8SaleFlyer', part: 'armR', anchor: 'hand', flag: 'sale' },
  ],
  // 12가지. face: 1 멍함 · 2 졸림 · 3 찡그림(lib/marketZombieFace.js). 피부 4색을 돌린다.
  looks: [
    { show: [...BODY, 'headF', 'perm', 'leekBag'], face: 1, slots: { skin: 'zGreen', top: 'teamRed', bottom: 'shadowBlack', hair: 'coffeeDark', shoe: 'chairBlack', item: 'mochiPink' } },
    { show: [...BODY, 'headF', 'visor', 'blackBag'], face: 2, slots: { skin: 'zOlive', top: 'eyeViolet', bottom: 'suitCharcoal', hair: 'shadowBlack', hat: 'mochiRose', shoe: 'white' } },
    { show: [...BODY, 'headF', 'scarf', 'radish'], face: 3, slots: { skin: 'zPale', top: 'officeGrey', bottom: 'apronBrown', hair: 'lidGrey', hat: 'chefWhite', shoe: 'chairBlack' } },
    { show: [...BODY, 'headM', 'hikingHat', 'backpack', 'fish'], face: 1, slots: { skin: 'zMoss', top: 'armRed', bottom: 'suitCharcoal', hair: 'shadowBlack', hat: 'bagMustard', shoe: 'apronBrown' } },
    { show: [...BODY, 'headB', 'flatCap', 'fish'], face: 2, slots: { skin: 'zOlive', top: 'woodBrown', bottom: 'shadowCloth', hair: 'lidDark', hat: 'apronBrown', shoe: 'chairBlack' } },
    { show: [...BODY, 'headF', 'basket'], face: 3, slots: { skin: 'zMoss', top: 'capYellow', bottom: 'workBlue', hair: 'coffeeDark', item: 'woodBrown', shoe: 'white' } },
    { show: [...BODY, 'headB', 'cabbage'], face: 1, slots: { skin: 'zGreen', top: 'white', bottom: 'lidGrey', hair: 'coffeeDark', shoe: 'chairBlack' } },
    { show: [...BODY, 'headF', 'perm', 'blackBag'], face: 2, slots: { skin: 'zPale', top: 'mochiRose', bottom: 'shadowBlack', hair: 'apronBrown', shoe: 'chairBlack' } },
    { show: [...BODY, 'headM', 'ballCap', 'leekBag'], face: 3, slots: { skin: 'zOlive', top: 'gymBlue', bottom: 'suitCharcoal', hair: 'shadowBlack', hat: 'teamBlue', item: 'bagMustard', shoe: 'white' } },
    { show: [...BODY, 'headB', 'flatCap', 'carrots'], face: 1, slots: { skin: 'zPale', top: 'lidGrey', bottom: 'apronBrown', hair: 'white', hat: 'officeGrey', shoe: 'apronBrown' } },
    { show: [...BODY, 'headF', 'scarf', 'basket'], face: 2, slots: { skin: 'zGreen', top: 'shirtGreen', bottom: 'shadowBlack', hair: 'shadowBlack', hat: 'teamRed', item: 'bagMustard', shoe: 'chairBlack' } },
    { show: [...BODY, 'headM', 'hikingHat', 'backpack', 'radish'], face: 3, slots: { skin: 'zMoss', top: 'jerseyOrange', bottom: 'suitCharcoal', hair: 'coffeeDark', hat: 'officeGrey', item: 'teamBlue', shoe: 'chairBlack' } },
  ],
})

const single = (pieces, look) => Object.freeze({ pieces, looks: [{ show: pieces.filter((p) => !p.flag && !p.loose).map((p) => p.id), ...look }] })

export const MARKET_MINI_VISUALS = Object.freeze({
  // E113 장보기 손님(밥줄)
  'v8-shopper': { id: 'E113', stage: 8, style: 'shopper', scale: 1.0, pick: 'look', saleMarker: true,
    lookSet: SHOPPER_LOOK_SET, variants: [{ body: 'male-b', lookSet: true }] },
  // E114 짐수레 짐꾼(돌진): 짐수레는 몸 바닥 기준 loose(몸 앞 0.3) — 몸 세트 드로콜 12 + 짐수레 2.
  'v8-hand-cart': { id: 'E114', stage: 8, style: 'cartPush', fast: true, scale: 1.0, pick: 'single',
    lookSet: single([
      { id: 'torso', body: 'worker', part: 'torso', chan: { r1c1: 'bottom', r3c5: 'bottom', r2c1: 'top' } },
      { id: 'armL', body: 'worker', part: 'armL', chan: { r1c1: 'top', skin: 'skin' } },
      { id: 'armR', body: 'worker', part: 'armR', chan: { r1c1: 'top', skin: 'skin' } },
      { id: 'legL', body: 'worker', part: 'legL', chan: { r1c1: 'bottom', r3c1: 'shoe' } },
      { id: 'legR', body: 'worker', part: 'legR', chan: { r1c1: 'bottom', r3c1: 'shoe' } },
      { id: 'head', body: 'male-f', part: 'head', chan: { skin: 'skin', r3c7: 'hair', ...ERASE_FACE } },
      hat('towel', 'v8TowelBand'),
      { id: 'vest', prop: 'v8WorkVest', part: 'torso', anchor: 'chest' },
      { id: 'truck', prop: 'v8HandTruck', loose: true, anchor: 'root', offset: [0, 0, 0.3] },
    ], { face: 4, slots: { skin: 'zOlive', top: 'white', bottom: 'workBlue', hair: 'shadowBlack', shoe: 'chairBlack' } }),
    variants: [{ body: 'worker', lookSet: true }] },
  // E115 군밤 장수(장판·포격): 팬은 왼손, 던질 군밤 한 줌은 오른손(예고·던지기 동안만 — flag 'warn').
  'v8-chestnut': { id: 'E115', stage: 8, style: 'chestnut', scale: 1.1, pick: 'single',
    lookSet: single([
      { id: 'torso', body: 'male-a', part: 'torso', chan: { r2c9: 'top', r2c1: 'top' } },
      { id: 'armL', body: 'male-a', part: 'armL', chan: { r2c9: 'top', skin: 'skin' } },
      { id: 'armR', body: 'male-a', part: 'armR', chan: { r2c9: 'top', skin: 'skin' } },
      { id: 'legL', body: 'male-a', part: 'legL', chan: { r1c1: 'bottom', r3c1: 'shoe', skin: 'skin' } },
      { id: 'legR', body: 'male-a', part: 'legR', chan: { r1c1: 'bottom', r3c1: 'shoe', skin: 'skin' } },
      { id: 'head', body: 'male-a', part: 'head', chan: { skin: 'skin', r3c7: 'hair', ...ERASE_FACE } },
      hat('hat', 'v8TrapperHat'),
      { id: 'vest', prop: 'v8QuiltVest', part: 'torso', anchor: 'chest' },
      { id: 'pan', prop: 'v8ChestnutPan', part: 'armL', anchor: 'hand', scale: 1.35 },
      { id: 'handful', prop: 'v8ChestnutHand', part: 'armR', anchor: 'hand', flag: 'warn' },
    ], { face: 5, slots: { skin: 'zMoss', top: 'bagBrown', bottom: 'shadowBlack', hair: 'shadowBlack', shoe: 'apronBrown' } }),
    variants: [{ body: 'male-a', lookSet: true }] },
  // E116 마네킹(기습): 피부·머리카락 모두 흰 플라스틱(조각한 머리 모양 마네킹). 받침은 loose(hook 'mannequinLurk' — 진열 중에만).
  'v8-mannequin': { id: 'E116', stage: 8, style: 'mannequin', scale: 1.0, pick: 'single', lurk: true,
    lookSet: single([
      { id: 'torso', body: 'female-d', part: 'torso', chan: { r3c3: 'top', r3c15: 'top' } },
      { id: 'armL', body: 'female-d', part: 'armL', chan: { r3c3: 'top', r3c15: 'top', skin: 'skin' } },
      { id: 'armR', body: 'female-d', part: 'armR', chan: { r3c3: 'top', r3c15: 'top', skin: 'skin' } },
      { id: 'legL', body: 'female-d', part: 'legL', chan: { r3c3: 'top', r3c7: 'shoe' } },
      { id: 'legR', body: 'female-d', part: 'legR', chan: { r3c3: 'top', r3c7: 'shoe' } },
      { id: 'head', body: 'female-d', part: 'head', chan: { skin: 'skin', r2c1: 'skin', r3c15: 'skin', ...ERASE_FACE } },
      { id: 'tag', prop: 'v8PriceTag', part: 'armL', anchor: 'hand' },
      { id: 'necklace', prop: 'v8Necklace', part: 'torso', anchor: 'chest' },
      { id: 'stand', prop: 'v8MannequinStand', loose: true, anchor: 'root', offset: [0, 0, 0], hook: 'mannequinLurk' },
    ], { face: 6, slots: { skin: 'mochiWhite', top: 'teamRed', shoe: 'shadowBlack' } }),
    variants: [{ body: 'female-d', lookSet: true }] },
  // E117 쌀가마(탱크): 작업복 몸 + 민머리 수염 머리 + 등에 진 큰 쌀가마니.
  'v8-rice-sack': { id: 'E117', stage: 8, style: 'sackCarry', scale: 1.35, pick: 'single',
    lookSet: single([
      { id: 'torso', body: 'worker', part: 'torso', chan: { r1c1: 'bottom', r3c5: 'bottom', r2c1: 'top' } },
      { id: 'armL', body: 'worker', part: 'armL', chan: { r1c1: 'top', skin: 'skin' } },
      { id: 'armR', body: 'worker', part: 'armR', chan: { r1c1: 'top', skin: 'skin' } },
      { id: 'legL', body: 'worker', part: 'legL', chan: { r1c1: 'bottom', r3c1: 'shoe' } },
      { id: 'legR', body: 'worker', part: 'legR', chan: { r1c1: 'bottom', r3c1: 'shoe' } },
      { id: 'head', body: 'male-b', part: 'head', chan: { skin: 'skin', r2c1: 'hair', r2c3: 'hair', ...ERASE_FACE } },
      { id: 'sack', prop: 'v8RiceSack', part: 'torso', anchor: 'back' },
    ], { face: 7, slots: { skin: 'zGreen', top: 'bibWhite', bottom: 'apronBrown', hair: 'coffeeDark', shoe: 'chairBlack' } }),
    variants: [{ body: 'worker', lookSet: true }] },
  // E118 확성기 호객꾼(지원): 정장 몸(male-d)을 노란 재킷으로 + 어깨띠 + 확성기.
  'v8-megaphone': { id: 'E118', stage: 8, style: 'megaphone', scale: 1.0, pick: 'single',
    lookSet: single([
      { id: 'torso', body: 'male-d', part: 'torso', chan: { r3c7: 'top', r2c15: 'accent' } },
      { id: 'armL', body: 'male-d', part: 'armL', chan: { r3c7: 'top', skin: 'skin' } },
      { id: 'armR', body: 'male-d', part: 'armR', chan: { r3c7: 'top', skin: 'skin' } },
      { id: 'legL', body: 'male-d', part: 'legL', chan: { r3c7: 'bottom' } },
      { id: 'legR', body: 'male-d', part: 'legR', chan: { r3c7: 'bottom' } },
      { id: 'head', body: 'male-d', part: 'head', chan: { skin: 'skin', r2c1: 'hair', ...ERASE_FACE } },
      hat('band', 'v8SaleHeadband'),
      { id: 'sash', prop: 'v8HawkerSash', part: 'torso', anchor: 'chest' },
      { id: 'megaphone', prop: 'v8Megaphone', part: 'armR', anchor: 'hand', scale: 1.5 },
    ], { face: 8, slots: { skin: 'zOlive', top: 'capYellow', bottom: 'suitCharcoal', hair: 'coffeeDark', accent: 'teamRed' } }),
    variants: [{ body: 'male-d', lookSet: true }] },
  // E119 떡메 장사(치프, 1.55배): male-g 머리(두건 = 흰 비니, 안대는 피부로 지운다) + 작업복 몸 + 흰 앞치마 + 큰 떡메.
  'v8-mallet': { id: 'E119', stage: 8, chief: true, style: 'mallet', scale: 1.55, pick: 'single',
    lookSet: single([
      { id: 'torso', body: 'worker', part: 'torso', chan: { r1c1: 'top', r3c5: 'top', r2c1: 'top' } },
      { id: 'armL', body: 'worker', part: 'armL', chan: { r1c1: 'top', skin: 'skin' } },
      { id: 'armR', body: 'worker', part: 'armR', chan: { r1c1: 'top', skin: 'skin' } },
      { id: 'legL', body: 'worker', part: 'legL', chan: { r1c1: 'bottom', r3c1: 'shoe' } },
      { id: 'legR', body: 'worker', part: 'legR', chan: { r1c1: 'bottom', r3c1: 'shoe' } },
      { id: 'head', body: 'male-g', part: 'head', chan: { skin: 'skin', r3c3: 'hat', r3c5: 'hair', r3c7: 'skin', ...ERASE_FACE } },
      { id: 'apron', prop: 'v8WhiteApron', part: 'torso', anchor: 'chest' },
      { id: 'mallet', prop: 'v8Mallet', part: 'armR', anchor: 'hand' },
    ], { face: 9, slots: { skin: 'zMoss', top: 'shadowBlack', bottom: 'suitCharcoal', hair: 'coffeeDark', hat: 'chefWhite', shoe: 'chairBlack' } }),
    variants: [{ body: 'worker', lookSet: true }] },
})

export const MARKET_MINI_VISUAL_IDS = Object.freeze(Object.keys(MARKET_MINI_VISUALS))
// E113 모습 수(lib/zombieLooks.js가 풀의 모습 개수로 쓴다 — 같은 모습 10마리 상한 × 12 = 동시 120마리까지).
export const MARKET_SHOPPER_LOOK_COUNT = SHOPPER_LOOK_SET.looks.length
