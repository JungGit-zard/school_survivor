// 붕어빵 리어카(시안 1 「빨강 줄무늬 나무 리어카」 + 스7과 같은 붕어빵 아저씨) 자리·상점 정본. 지금은 스테이지 6 운동장 하나.
// 기획 Planner/stage8_market_street_plan_20261205.md §12(2026-12-05 levelmini 확정, 2026-12-06 구현). three.js 없는 순수 데이터.
//
// - 자리(콜라이더 사각형)·카운터 지점·반경·아저씨 자리·앉는 자리·파는 것·값·한도를 여기 한 곳에 둔다.
//   배치(장애물)는 components/StageObjects/stageObjectPlacements.js가, 판매처는 lib/stageShops.js가, 그림·런타임은
//   components/ClassicCartStall.jsx가 여기서 읽는다. 모델은 components/expansion/bungeoppangClassicCartModel.js(threemini).
// - 부서짐·격노 값(HP 30, 몸 접촉 1/초, 격노 규칙)과 205초 덮개 시각은 lib/bungeoppangStall.js STALL_STAGE_RULES.stage6
//   (스7 값을 그대로 공유)가 정본이다 — 여기 다시 쓰지 않는다. 리어카를 다른 스테이지에 놓으려면 CLASSIC_CART_STALLS 항목 하나와
//   STALL_STAGE_RULES 줄 하나를 더한다(확장 스테이지는 그것으로 끝 — 기본 스테이지는 배치 경로에 리어카 줄을 더해야 한다).
// - 2026-12-06 스3 체육관 리어카는 뺐다: 스3 카메라가 체육관 바닥 안에 묶여 있어 벽 띠의 리어카·아저씨·카운터가 화면 왼쪽 밖으로 나갔다.
//
// 거리: 1블록 = 4u(Bang_Rules.md). 콜라이더 전체가 로사리 이동 한계 밖(스6 x 6.5)이라 걷는 땅을 줄이지 않는다.
// 카운터 반경 1.6u(0.4블록) = 스8 건물 매대와 같은 값.
//
// 파는 것(기획 §12-4, 반짝 세일·버프 아이템 없음). 스8의 같은 품목(lib/stageShops.js STAGE_SHOP_ITEMS)과 값이 다르다 —
// 여기 값은 이 리어카에서만 쓰이고 스8 값은 바뀌지 않는다. 이름·아이콘·문구 키는 같은 itemId(bungeoppang·fishcakeBroth)를 쓴다.
//   balanceqa 손잡이: 아래 items의 priceGold · limitPerRun · effect(hp / value·durationSec), 자리 xUnits.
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
  // 스6 운동장(반폭 8.5·반길이 14, 로사리 x ±6.5): 동쪽 밖 띠, 긴 쪽 z, 카운터 −x(운동장 쪽).
  //   콜라이더 x 6.8 ~ 8.4, z 0.75 ~ 3.25. 트랙 레인 x 5.5와 1.3u, 탈출구·결승 테이프 (0, 10.5)와 먼 곳(§12-3).
  //   2026-12-06 x 7.3 → 7.6(측정): 앞면이 로사리 한계선(6.5)과 같은 선이면 리어카 앞에 몸 반경만큼 홈이 생겨 로사리가
  //   북쪽 모서리 (6.5, 3.45)에 3~8초 걸리고, +z면 모서리에 5초 넘게 끼는 좀비가 판당 8.3마리(리어카 없음 0.6)였다.
  //   앞면 6.8 = 한계선에서 0.3u(로사리가 걸리지 않음), 뒷면 8.4 = 벽 8.5에서 0.1u(좀비가 뒤로 못 들어감).
  //   로사리는 닿지 않는 자리: 간격 0.3u > 로사리 닿음 여유 0.272u(BUNGEOPPANG_STALL_RULES.playerContactPadUnits) → 이 리어카는
  //   좀비 몸만 깎는다(stallDamagers는 스7과 공유하는 'all' 그대로 — 자리가 로사리를 떼어 놓는다).
  //   카운터 지점 (6.5, 2.0)·반경 1.6은 그대로(로사리가 한계선에 서면 0u). 아저씨 자리·앉는 자리는 리어카와 같이 +0.3
  //   (모델이 콜라이더 가운데 기준 로컬 값으로 놓는다 — bungeoppangClassicCartModel.js CLASSIC_CART_STAGE_SETUP.stage6).
  stage6: cart({
    id: 'exp_s6_bungeoppang_cart', stageId: 'stage6',
    xUnits: 7.6, zUnits: 2.0, halfXUnits: 0.8, halfZUnits: 1.25,
    counterUnits: [6.5, 2.0], counterRadiusUnits: 1.6,
    vendorUnits: [7.8, 3.9], seatUnits: [7.95, 3.75],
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
