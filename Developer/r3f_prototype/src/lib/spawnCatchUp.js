// 스폰 시계 앞당김(캐치업)은 2026-12-16에 없앴다 — 모든 일정은 실제 경과 시간으로만 돈다.
// 화면이 비면 시간표 대신 lib/screenFill.js가 그 자리에서 채운다. 여기에는 남은 소비자가 쓰는 상수만 둔다.
// 화면 안 좀비가 이 수 이하면 「화면이 비었다」로 본다.
export const LOW_DENSITY_ENEMY_THRESHOLD = 3

// 보스 HUD가 쓰는 고정 예고 시간이다. 보스는 실제 game clock에서만 등장한다.
export const BOSS_TELEGRAPH_LEAD_SEC = 3
