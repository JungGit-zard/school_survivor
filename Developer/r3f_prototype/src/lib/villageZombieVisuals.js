// Stage 7 마을 좀비 E107~E112 임시 몸 표(2026-11-29, levelmini). threemini가 다듬을 자리 — 행동·스탯·스폰은 이 표를 읽지 않는다.
//
// lib/miniZombieRoster.js MINI_ZOMBIE_VISUALS와 같은 모양(visualId → { id, stage, style, scale, pick, variants })이고
// components/MiniZombieLayer.jsx가 두 표를 합쳐 쓴다. 2차 좀비 표(E89~E106 18종)와 섞지 않는 이유: 그 표는 18종·스테이지 1~6 계약을
// 테스트가 못박는다(miniZombies.test.js). 몸은 이미 GLB에 있는 Kenney Mini Characters(CC0), 소품은 코드 상자
// (lib/miniZombieGeometry.js MINI_CODE_PROPS의 v7* — GLB를 다시 굽지 않는다), 색은 이미 구운 팔레트 칸만.
// visualId 열쇠는 lib/villageZombieContent.js VILLAGE_ROWS[id].visualId와 같다(테스트가 본다).
//
// 같은 스테이지 기존 종과 몸이 겹치지 않게: E72 교통지도·E79 학부모회장·E81 PC방·E85 매점(블록 몸)과는 몸 계열이 다르고,
// 2차 몸 중 스7에 다시 나오는 E93 그림자밟기는 'zombie' 몸이라 아래 몸들과 다르다.
export const VILLAGE_MINI_VISUALS = Object.freeze({
  // E107 전동킥보드: 발밑 검은 발판 + 은색 손잡이 기둥(loose, 몸 바닥 기준). 파란 바람막이.
  'v7-kickboard': { id: 'E107', stage: 7, style: 'vault', fast: true, scale: 1.0, pick: 'single', variants: [
    { body: 'male-f', skin: 'zGreen', eye: 'eyeWhite', recolor: { r2c9: 'gymBlue' },
      loose: [{ prop: 'v7KickDeck', anchor: 'root', offset: [0, 0, 0.02] }] },
  ] },
  // E108 떡볶이: 빨간 앞치마(가슴) + 오른손에 떡볶이 그릇(흰 그릇·빨간 국물).
  'v7-tteokbokki': { id: 'E108', stage: 7, style: 'serve', scale: 1.1, pick: 'single', variants: [
    { body: 'female-d', skin: 'zOlive', eye: 'eyeWhite', recolor: { r3c3: 'jerseyOrange' },
      codeProps: [{ prop: 'v7Apron', part: 'torso', anchor: 'chest' }, { prop: 'v7TteokBowl', part: 'armR', anchor: 'hand' }] },
  ] },
  // E109 편의점 알바: 파란 조끼 몸(셔츠 칸) + 가슴 초록 띠(편의점 조끼 줄무늬) + 노란 명찰.
  'v7-store-clerk': { id: 'E109', stage: 7, style: 'stalk', scale: 1.0, pick: 'single', variants: [
    { body: 'female-e', skin: 'zMoss', eye: 'eyeWhite', recolor: { r3c15: 'workBlue', r1c1: 'shadowCloth' },
      codeProps: [{ prop: 'v7ClerkStripe', part: 'torso', anchor: 'chest' }] },
  ] },
  // E110 택배 상자: 몸 앞에 큰 갈색 상자(노란 테이프)를 안고 걷는다.
  'v7-parcel-box': { id: 'E110', stage: 7, style: 'carry', scale: 1.35, pick: 'single', variants: [
    { body: 'worker', skin: 'zPale', eye: 'eyeWhite', recolor: { r1c1: 'apronBrown', r3c1: 'capYellow', r3c0: 'capYellow' },
      codeProps: [{ prop: 'v7Parcel', part: 'torso', anchor: 'chest' }] },
  ] },
  // E111 전단지 알바: 오른손에 흰 전단지 뭉치(맨 위 노란 장), 노란 모자 칸.
  'v7-flyer': { id: 'E111', stage: 7, style: 'command', scale: 1.0, pick: 'single', variants: [
    { body: 'male-b', skin: 'zGreen', eye: 'eyeAmber', recolor: { r2c15: 'capYellow' },
      codeProps: [{ prop: 'v7FlyerStack', part: 'armR', anchor: 'hand' }] },
  ] },
  // E112 붕어빵 리어카(치프): 리어카(나무 몸통·바퀴 2·줄무늬 차양·붕어빵 판)는 든 동안·밀어 낸 뒤·바닥에 놓인 뒤 모두
  // RollingBallLayer가 한 모양으로 그린다(2026-12-05 threemini — drawnBy: 몸 레이어는 메시를 만들지 않는다, 드로콜 0).
  'v7-bungeoppang-cart': { id: 'E112', stage: 7, chief: true, style: 'roll', scale: 1.55, pick: 'single', variants: [
    { body: 'male-g', skin: 'zGreen', eye: 'eyeWhite', recolor: { r3c5: 'chefWhite', r2c1: 'white' },
      loose: [{ prop: 'v7Cart', anchor: 'root', offset: [0, 0, 0.32], hook: 'ballHeld', drawnBy: 'rollingBall' }] },
  ] },
})

export const VILLAGE_MINI_VISUAL_IDS = Object.freeze(Object.keys(VILLAGE_MINI_VISUALS))
