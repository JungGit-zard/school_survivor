// Stage 8 「새싹 상점가」 시장 좀비 E113~E119 임시 몸 표(2026-12-05, levelmini). threemini가 단계 C에서 진짜 몸으로 바꿀 자리 —
// 행동·스탯·스폰은 이 표를 읽지 않는다.
//
// lib/villageZombieVisuals.js와 같은 모양(visualId → { id, stage, style, scale, pick, variants })이고 components/MiniZombieLayer.jsx가
// 2차·마을 표와 합쳐 같은 경로로 그린다. 몸은 이미 GLB에 있는 Kenney Mini Characters(CC0), 소품은 스7 코드 상자(lib/miniZombieGeometry.js
// MINI_CODE_PROPS의 v7* — GLB를 다시 굽지 않는다), 색은 이미 구운 팔레트 칸만. 새 바이트 0.
// visualId 열쇠는 lib/marketZombieContent.js MARKET_ROWS[id].visualId와 같다.
//
// 일곱 종이 게임 줌에서 서로 달라 보이게(기획 §7-2 역할별): 몸 계열·피부·옷 색·크기·소품을 한 가지 이상씩 다르게 했다.
//   E113 손님(작은 여자 몸·흰 피부·파란 옷, 소품 없음) / E114 짐꾼(작업복 몸·주황 옷·상자) / E115 군밤(남자 몸·갈색 앞치마·그릇)
//   E116 마네킹(흰 옷·흰 피부, 웅크림) / E117 쌀가마(작업복·흰 자루, 1.45배) / E118 확성기(남자 몸·노란 옷·전단 뭉치)
//   E119 떡메(치프, 1.55배·갈색 앞치마·흰 두건)
export const MARKET_MINI_VISUALS = Object.freeze({
  // E113 장보기 손님(밥줄): 파란 장바구니 옷, 소품 없음(밥줄이라 가볍게).
  'v8-shopper': { id: 'E113', stage: 8, scale: 0.95, pick: 'single', variants: [
    { body: 'female-c', skin: 'zPale', eye: 'eyeAmber', recolor: { r3c3: 'workBlue' } },
  ] },
  // E114 짐수레 짐꾼(돌진): 주황 작업복 + 가슴 앞 상자(짐).
  'v8-hand-cart': { id: 'E114', stage: 8, style: 'vault', fast: true, scale: 1.05, pick: 'single', variants: [
    { body: 'worker', skin: 'zOlive', eye: 'eyeOrange', recolor: { r1c1: 'jerseyOrange', r3c1: 'jerseyOrange', r3c0: 'jerseyOrange' },
      codeProps: [{ prop: 'v7Parcel', part: 'torso', anchor: 'chest' }] },
  ] },
  // E115 군밤 장수(장판·포격): 갈색 앞치마 + 오른손 그릇(군밤).
  'v8-chestnut': { id: 'E115', stage: 8, style: 'serve', scale: 1.1, pick: 'single', variants: [
    { body: 'male-e', skin: 'zMoss', eye: 'eyeRed', recolor: { r3c1: 'woodBrown' },
      codeProps: [{ prop: 'v7Apron', part: 'torso', anchor: 'chest' }, { prop: 'v7TteokBowl', part: 'armR', anchor: 'hand' }] },
  ] },
  // E116 마네킹(기습): 흰 옷·흰 피부에 가까운 색(쇼윈도 마네킹처럼 서 있다), 웅크려 다가온다.
  'v8-mannequin': { id: 'E116', stage: 8, style: 'stalk', scale: 1.0, pick: 'single', variants: [
    { body: 'female-f', skin: 'mochiWhite', eye: 'eyeDark', recolor: { r3c15: 'white', r1c1: 'pagesWhite' } },
  ] },
  // E117 쌀가마(탱크): 흰 자루(상자 소품 + 흰 옷)를 안고 걷는 큰 몸.
  'v8-rice-sack': { id: 'E117', stage: 8, style: 'carry', scale: 1.45, pick: 'single', variants: [
    { body: 'worker', skin: 'zGreen', eye: 'eyeRed', recolor: { r1c1: 'bibWhite', r3c1: 'apronBrown', r3c0: 'apronBrown' },
      codeProps: [{ prop: 'v7Parcel', part: 'torso', anchor: 'chest' }] },
  ] },
  // E118 확성기 호객꾼(지원): 노란 옷 + 오른손 전단 뭉치(확성기 자리표시).
  'v8-megaphone': { id: 'E118', stage: 8, style: 'command', scale: 1.0, pick: 'single', variants: [
    { body: 'male-c', skin: 'zOlive', eye: 'eyeAmber', recolor: { r2c15: 'bagMustard' },
      codeProps: [{ prop: 'v7FlyerStack', part: 'armR', anchor: 'hand' }] },
  ] },
  // E119 떡메 장사(치프): 큰 몸 + 갈색 앞치마 + 흰 두건 색. 떡메 소품은 단계 C.
  'v8-mallet': { id: 'E119', stage: 8, chief: true, style: 'command', scale: 1.55, pick: 'single', variants: [
    { body: 'male-g', skin: 'zMoss', eye: 'eyeRed', recolor: { r3c5: 'apronBrown', r2c1: 'chefWhite' },
      codeProps: [{ prop: 'v7Apron', part: 'torso', anchor: 'chest' }] },
  ] },
})

export const MARKET_MINI_VISUAL_IDS = Object.freeze(Object.keys(MARKET_MINI_VISUALS))
