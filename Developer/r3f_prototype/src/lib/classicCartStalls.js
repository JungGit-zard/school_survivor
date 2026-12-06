// 붕어빵 리어카(시안 1 「빨강 줄무늬 나무 리어카」 + 스7과 같은 붕어빵 아저씨) 자리·상점 정본. 스테이지 3 체육관 + 스테이지 6 운동장.
// 기획 Planner/stage8_market_street_plan_20261205.md §12(2026-12-05 levelmini 확정, 2026-12-06 구현). three.js 없는 순수 데이터.
//
// - 자리(콜라이더 사각형)·카운터 지점·반경·아저씨 자리·앉는 자리·파는 것·값·한도를 여기 한 곳에 둔다.
//   배치(장애물)는 components/StageObjects/stageObjectPlacements.js가, 판매처는 lib/stageShops.js가, 그림·런타임은
//   components/ClassicCartStall.jsx가 여기서 읽는다. 모델은 components/expansion/bungeoppangClassicCartModel.js(threemini).
// - 부서짐·격노 값(HP 30, 몸 접촉 1/초, 격노 규칙)과 205초 덮개 시각은 lib/bungeoppangStall.js STALL_STAGE_RULES.stage3·stage6
//   (스7 값을 그대로 공유)가 정본이다 — 여기 다시 쓰지 않는다. 리어카를 다른 스테이지에 놓으려면 CLASSIC_CART_STALLS 항목 하나와
//   STALL_STAGE_RULES 줄 하나를 더한다(확장 스테이지는 그것으로 끝 — 기본 스테이지는 getStageObjectPlacements 기본 경로가
//   getClassicCartPlacements를 이미 붙인다).
//
// 2026-12-06 Terry 판정 ① "모든 리어카는 모두 로자리가 닿게 조정해" ② 스3 "코트 안으로 들여, 엉뚱해도 상관없어":
//   두 리어카 모두 로사리 이동 범위 안(걷는 땅 위)에 놓아 로사리 몸이 콜라이더에 닿고(스7 규칙대로 로사리·좀비 몸 모두 1/초 깎음),
//   네 면 모두 로사리 이동 한계선(Player.jsx 클램프)과 0.85u 이상 떨어뜨려 리어카를 한 바퀴 돌아 걸을 수 있게 했다.
//   0.85u = 스1~4 소품 '비대칭 포켓' 규칙(stageObjectColliders.test.js)의 개방 기준(가장 작은 좀비 직경 0.747 + 0.1) — 로사리 몸
//   (0.272, 대각 0.384)보다 넓고 좀비도 따라 들어오는 통로라, 예전 스6(앞면이 한계선 위)처럼 클램프와 콜라이더 사이 홈에 끼지 않는다.
//   (예전 스6: x 7.3 → 7.6으로 밀어 로사리가 못 닿게 했고 좀비만 깎았다 — 이 판정으로 되돌림.)
//
// 거리: 1블록 = 4u(Bang_Rules.md). 카운터 반경 1.6u(0.4블록) = 스8 건물 매대와 같은 값. 카운터 지점 = 카운터 면에서 0.3u 바깥.
//
// 파는 것(기획 §12-4, 반짝 세일·버프 아이템 없음). 스8의 같은 품목(lib/stageShops.js STAGE_SHOP_ITEMS)과 값이 다르다 —
// 여기 값은 이 리어카에서만 쓰이고 스8 값은 바뀌지 않는다. 이름·아이콘·문구 키는 같은 itemId(bungeoppang·fishcakeBroth)를 쓴다.
//   balanceqa 손잡이: 아래 items의 priceGold · limitPerRun · effect(hp / value·durationSec), 자리 xUnits·zUnits.
import { BUFF_STATS } from './playerBuffs.js'

// 리어카 판매처 id(같은 붕어빵 아저씨, 문구 키 shop.seller.bungeoppangCart 하나). 판매처는 스테이지마다 하나뿐이다.
export const CLASSIC_CART_SHOP_ID = 'bungeoppangCart'
export const CLASSIC_CART_SHOP_NAME_KO = '붕어빵 리어카'

const heal = (hp) => Object.freeze({ kind: 'heal', hp })
const regen = (perSec, durationSec) => Object.freeze({ kind: 'buff', stat: BUFF_STATS.REGEN, value: perSec, durationMs: durationSec * 1000 })
const sell = (itemId, priceGold, limitPerRun, effect) => Object.freeze({ itemId, priceGold, limitPerRun, effect })
const pair = (u) => Object.freeze([u[0], u[1]])
const blocks = (u) => Object.freeze([u[0] / 4, u[1] / 4])

function cart(o) {
  return Object.freeze({
    ...o,
    kind: 'classicCart',
    xBlocks: o.xUnits / 4, zBlocks: o.zUnits / 4, halfXBlocks: o.halfXUnits / 4, halfZBlocks: o.halfZUnits / 4,
    counterUnits: pair(o.counterUnits), counterBlocks: blocks(o.counterUnits),
    counterRadiusBlocks: o.counterRadiusUnits / 4,
    vendorUnits: pair(o.vendorUnits), vendorBlocks: blocks(o.vendorUnits),
    seatUnits: pair(o.seatUnits), seatBlocks: blocks(o.seatUnits),
    items: Object.freeze(o.items),
  })
}

export const CLASSIC_CART_STALLS = Object.freeze({
  // 스3 체육관(반폭 7.5·반길이 19.2, 로사리 x ±5.5 · z −15.2 ~ +18.4): 코트 안 서쪽 위, 긴 쪽 z, 카운터 +x(코트 가운데 쪽, yaw +π/2).
  //   콜라이더 x −4.6 ~ −3.0, z −8.25 ~ −5.75 (= −1.15 ~ −0.75블록 × −2.0625 ~ −1.4375블록).
  //   한계선 간격: 서 0.9u(−5.5 → −4.6) · 동 8.5u · 북 6.95u(−15.2 → −8.25) · 남 24.15u — 모두 개방(≥ 0.85u).
  //   스3 소품 규칙도 지킨다: 원점 |x| 3.8 ≥ 3.6(가운데 전투 구역 |x| < 3.6 · |z| < 5.5 밖), 콜라이더 |z| ≥ 5.75(구역과 안 겹침),
  //   다른 소품 원점과 3u 이상(서쪽 벤치 (−5.7, −2.8) 4.6u · 공 수레 (−5.5, −11.8) 5.1u · 주장 학생 (−5.25, 0.2) 7.3u).
  //   시작점 (0, 0)에서 콜라이더까지 6.5u. 세로 화면에서도 카메라 클램프(|초점 x| ≤ 3.31) 안에서 카운터에 서면 리어카 전체가 보인다
  //   (classicCartStalls.test.js 카메라 투영 검사). 카운터 (−2.7, −7.0) = 동쪽 면 + 0.3u.
  //   아저씨 (−3.9, −5.2)·앉는 자리 (−4.15, −5.25)는 손잡이 끝(남쪽) — 모델 로컬 값(CLASSIC_CART_STAGE_SETUP.stage3) 그대로.
  stage3: cart({
    id: 'exp_s3_bungeoppang_cart', stageId: 'stage3',
    xUnits: -3.8, zUnits: -7.0, halfXUnits: 0.8, halfZUnits: 1.25,
    counterUnits: [-2.7, -7.0], counterRadiusUnits: 1.6,
    vendorUnits: [-3.9, -5.2], seatUnits: [-4.15, -5.25],
    items: [
      // 따끈 붕어빵 HP +18 · 3골드 (기획 §12-4 값 그대로, 골드당 6 HP). 판당 한도는 기획의 2 대신 1 —
      // 스6 같은 품목을 2개로 했을 때 자판기 구매율이 −45%(기준 −20%) 떨어져 1로 내린 balanceqa 12-06 측정을 스3에도 적용.
      sell('bungeoppang', 3, 1, heal(18)),
    ],
  }),
  // 스6 운동장(반폭 8.5·반길이 14, 로사리 x ±6.5 · z −10 ~ +13.2): 운동장 안 동쪽, 트랙 안쪽, 긴 쪽 z, 카운터 −x(운동장 가운데 쪽).
  //   콜라이더 x 3.2 ~ 4.8, z 4.55 ~ 7.05 (= 0.8 ~ 1.2블록 × 1.1375 ~ 1.7625블록).
  //   한계선 간격: 동 1.7u(4.8 → 6.5) · 서 9.7u · 북 14.55u · 남 6.15u — 모두 개방(≥ 0.85u), 로사리가 한 바퀴 돈다.
  //   동쪽 트랙 레인 x 5.5(계주 대열 track_lanes 지점 (5.5, 4.2)·(5.5, 6.3) 포함)와 0.7u — E21 몸 반경 0.373u가 겹치지 않아 계주 지점이 그대로 쓰인다.
  //   z 4.55부터: 공 차는 대장 E104가 골대 옆 (4, 4)에서 북쪽으로 차는 공(반폭 여유 0.45u) 길을 막지 않는다. 남쪽 골대(z 7.25~8.15, x ±1.6)와 x로 1.6u.
  //   시작점 (0, 0)에서 콜라이더까지 5.6u, 탈출구·결승 테이프 (0, 10.5)와 4.7u, 보스 앵커 (0, −11)·훈화 고리(z −7까지)와 먼 곳.
  //   카운터 (2.9, 5.8) = 서쪽 면 + 0.3u. 아저씨 (4.2, 7.7)·앉는 자리 (4.35, 7.55)는 바퀴 끝(남쪽) — 모델 로컬 값(CLASSIC_CART_STAGE_SETUP.stage6).
  //   (2026-12-06 오전의 x 7.6 · z 2.0 동쪽 밖 띠 자리는 로사리가 못 닿게 한 자리였다 — Terry 판정 ①로 옮김.)
  stage6: cart({
    id: 'exp_s6_bungeoppang_cart', stageId: 'stage6',
    xUnits: 4.0, zUnits: 5.8, halfXUnits: 0.8, halfZUnits: 1.25,
    counterUnits: [2.9, 5.8], counterRadiusUnits: 1.6,
    vendorUnits: [4.2, 7.7], seatUnits: [4.35, 7.55],
    items: [
      sell('bungeoppang', 4, 1, heal(24)),          // 따끈 붕어빵 HP +24 · 4골드 · 판당 1 (골드당 6 HP). 2개면 자판기 구매율이 −45% 떨어져 1로(balanceqa 12-06)
      sell('fishcakeBroth', 3, 1, regen(0.5, 30)),  // 어묵 국물 초당 HP +0.5 × 30초(합 15) · 3골드 · 판당 1 (골드당 5 HP)
    ],
  }),
})

export function getClassicCartStall(stageId) {
  return Object.hasOwn(CLASSIC_CART_STALLS, stageId) ? CLASSIC_CART_STALLS[stageId] : null
}

/** 장애물 배치(breakable — 로사리 콜라이더는 ClassicCartStall.jsx가 직접 가진다, 부서지면 빠진다). 없으면 빈 배열. */
export function getClassicCartPlacements(stageId) {
  const c = getClassicCartStall(stageId)
  if (!c) return []
  return [{
    id: c.id, type: 'expansionObstacle', position: [c.xUnits, 0, c.zUnits], rotation: [0, 0, 0], scale: 1,
    blocking: true, breakable: true, props: { halfX: c.halfXUnits, halfZ: c.halfZUnits },
  }]
}
