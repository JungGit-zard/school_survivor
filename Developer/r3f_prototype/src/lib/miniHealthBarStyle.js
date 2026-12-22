// 좀비·로사리 머리 위 작은 HP 막대(components/MiniHealthBar.jsx)의 그림 값 — 한 곳에 둔다.
// 노점 HP 막대(components/breakableStallHitFx.js)도 같은 4겹(검정 테두리 · 빨강 바탕 · 흰 잔상 · 노랑 채움)과 같은 잔상 움직임을 쓴다.
export const MINI_HEALTH_BAR_STYLE = Object.freeze({
  border: Object.freeze({ color: 0x000000, opacity: 0.88 }),
  bg: Object.freeze({ color: 0xd72832, opacity: 0.95 }),
  trail: Object.freeze({ color: 0xffffff, opacity: 0.9 }),
  fill: Object.freeze({ color: 0xffd23c, opacity: 1 }),
  // 테두리는 막대보다 가로·세로로 이만큼 크다(world u).
  borderPad: 0.008,
  // 잔상: 깎인 만큼 흰 띠가 남았다가 이 속도로 따라 줄고(THREE.MathUtils.damp λ), 깎인 순간 번쩍임은 초당 이만큼 꺼진다.
  trailDamp: 4.2,
  flashDecayPerSec: 2.2,
  blinkHz: 58,
  // 맨 앞에 그린다(깊이 무시) — renderOrder 테두리 20 · 바탕 21 · 잔상 22 · 채움 23.
  renderOrder: 20,
})

// Rosari's own bar looks like every other bar again (2026-12-23 Terry "로자리 체력게이지 롤백해"); it is only drawn last,
// above the zombie debris (EnemyDeathCollapse.jsx DEATH_DEBRIS_RENDER_ORDER 101-102).
export const HERO_HEALTH_BAR_STYLE = Object.freeze({ ...MINI_HEALTH_BAR_STYLE, renderOrder: 110 })
