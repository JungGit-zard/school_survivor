// 버스트(일회성) 스폰 이벤트 정본 — 순수 데이터, 3D import 없음(2026-07-10 분리).
// 어드민이 3D 체인 없이 읽고, waveTimelines/게임 로직이 보스 구간을 파생하는 단일 소스.
//
// 보스 엔티티 등장(B01/B02)도 여기 버스트로 정의된다 = 보스 등장 시각의 단일 소스.
// '보스 구간(bossPhase)'은 이 등장 시각에서 파생한다 — 어디에도 하드코딩하지 않는다.

// 보스 버스트 타입. 등장 시각 파생의 기준 + 보스 판별 단일 소스.
// (하드코딩 나열이 여러 파일로 번지지 않도록 isBossType 헬퍼로 통일 — Enemy/Enemies/AdminPage가 재사용한다.)
import { EXPANSION_STAGES, EXPANSION_BOSSES } from './expansionContent.js'

// B10(교감 좀비, Stage 5)은 확장 DATA.bosses 밖의 authored-attack 보스다(lib/stage5ViceBoss.js) — 끝에 붙인다.
export const BOSS_BURST_TYPES = ['B01', 'B02', 'B03', 'B04', ...Object.keys(EXPANSION_BOSSES), 'B10']
export const isBossType = (type) => BOSS_BURST_TYPES.includes(type)
export const RUN_ZOMBIE_CREW_FORMATION = 'runZombieCrew'
export const STAGE2_GUARD_CHASE_FORMATION = 'stage2GuardChase'
export const STAGE2_MIXED_REINFORCEMENT = 'stage2MixedReinforcement'
export const STAGE3_25_SECOND_REINFORCEMENT = 'stage3TwentyFiveSecondE01E07'
export const STAGE3_25_SECOND_REINFORCEMENT_START_SEC = 25
export const STAGE3_25_SECOND_REINFORCEMENT_END_EXCLUSIVE_SEC = 150
export const STAGE3_25_SECOND_REINFORCEMENT_INTERVAL_SEC = 25
// 2026-08-24 사용자 지시: "스테이지 3에서 보스가 출현한 뒤부터 5분 이전까지 무조건 10초에 한번씩
// 기본녹색좀비 10마리, 웃는좀비 3마리씩 자동 추가 스폰".
// 시작 150 = 보스 B03 등장 시각, 종료 300 exclusive = 5분 이전. tick = ceil((300-150)/10) = 15회.
// 25초 보강(위)과 창이 겹치지 않는다 — 그쪽은 150에서 끝나고 이쪽이 150에서 시작한다.
export const STAGE3_BOSS_PHASE_REINFORCEMENT = 'stage3BossPhaseE01E07'
export const STAGE3_BOSS_PHASE_REINFORCEMENT_START_SEC = 150
export const STAGE3_BOSS_PHASE_REINFORCEMENT_END_EXCLUSIVE_SEC = 300
export const STAGE3_BOSS_PHASE_REINFORCEMENT_INTERVAL_SEC = 10

// The runtime table holds two repeat descriptors instead of duplicating tick entries.
export const STAGE3_25_SECOND_GREEN_SMILING_REINFORCEMENT_EVENTS = [
  { sec: STAGE3_25_SECOND_REINFORCEMENT_START_SEC, type: 'E01', count: 3, repeatIntervalSec: STAGE3_25_SECOND_REINFORCEMENT_INTERVAL_SEC, endExclusiveSec: STAGE3_25_SECOND_REINFORCEMENT_END_EXCLUSIVE_SEC, reinforcement: STAGE3_25_SECOND_REINFORCEMENT },
  { sec: STAGE3_25_SECOND_REINFORCEMENT_START_SEC, type: 'E07', count: 3, repeatIntervalSec: STAGE3_25_SECOND_REINFORCEMENT_INTERVAL_SEC, endExclusiveSec: STAGE3_25_SECOND_REINFORCEMENT_END_EXCLUSIVE_SEC, reinforcement: STAGE3_25_SECOND_REINFORCEMENT },
]

// 보스 구간 10초 반복 증원. 25초 보강과 같은 반복 기구(repeatIntervalSec/endExclusiveSec)를 쓴다.
export const STAGE3_BOSS_PHASE_GREEN_SMILING_REINFORCEMENT_EVENTS = [
  { sec: STAGE3_BOSS_PHASE_REINFORCEMENT_START_SEC, type: 'E01', count: 10, repeatIntervalSec: STAGE3_BOSS_PHASE_REINFORCEMENT_INTERVAL_SEC, endExclusiveSec: STAGE3_BOSS_PHASE_REINFORCEMENT_END_EXCLUSIVE_SEC, reinforcement: STAGE3_BOSS_PHASE_REINFORCEMENT },
  { sec: STAGE3_BOSS_PHASE_REINFORCEMENT_START_SEC, type: 'E07', count: 3, repeatIntervalSec: STAGE3_BOSS_PHASE_REINFORCEMENT_INTERVAL_SEC, endExclusiveSec: STAGE3_BOSS_PHASE_REINFORCEMENT_END_EXCLUSIVE_SEC, reinforcement: STAGE3_BOSS_PHASE_REINFORCEMENT },
]

export function isRepeatingBurstEvent(event) {
  return Number.isFinite(event?.repeatIntervalSec) && event.repeatIntervalSec > 0 && Number.isFinite(event?.endExclusiveSec) && event.endExclusiveSec > event.sec
}

export function repeatingBurstTickCount(event) {
  if (!isRepeatingBurstEvent(event)) return 0
  return Math.ceil((event.endExclusiveSec - event.sec) / event.repeatIntervalSec)
}

export function repeatingBurstTickAt(event, elapsedSec) {
  if (!isRepeatingBurstEvent(event) || !Number.isFinite(elapsedSec) || elapsedSec < event.sec) return null
  if (elapsedSec >= event.endExclusiveSec) return repeatingBurstTickCount(event) - 1
  return Math.floor((elapsedSec - event.sec) / event.repeatIntervalSec)
}

export function repeatingBurstSecAtTick(event, tick) {
  const safeTick = Math.floor(tick)
  if (!isRepeatingBurstEvent(event) || safeTick < 0 || safeTick >= repeatingBurstTickCount(event)) return null
  return event.sec + safeTick * event.repeatIntervalSec
}
// 2026-10-31 Terry 지시: 탈출구가 열린 뒤의 정기 대량 웨이브는 회차마다 기본 마릿수의 10%씩 늘어난다.
// 설계 의도: 탈출구가 열리면 압박이 끝없이 자라 결국 버티지 못하고 탈출할 수밖에 없게 한다.
// 선형(복리 아님): n번째(첫 회 n=0) 웨이브 = round(base × (1 + 0.10 × n)). 마릿수 자체에 상한을 두지 않는다 —
// 동시 개체 천장(MAX_ENEMIES)만 실제 스폰을 자른다.
export const POST_EXIT_WAVE_GROWTH_RATE = 0.1

export function postExitWaveCount(baseCount, waveIndex) {
  const base = Math.max(0, Math.floor(baseCount) || 0)
  const n = Math.floor(waveIndex)
  if (!Number.isFinite(n) || n <= 0) return base
  return Math.round(base * (1 + POST_EXIT_WAVE_GROWTH_RATE * n))
}

// 반복 버스트 tick의 탈출구 개방 후 회차. 개방 전 tick은 -1(기존 마릿수 그대로).
// 개방 시각 정각에 떨어지는 tick이 첫 회(n=0)다.
export function postExitRepeatWaveIndex(event, tick, portalSec) {
  const tickSec = repeatingBurstSecAtTick(event, tick)
  if (tickSec === null || !Number.isFinite(portalSec) || tickSec < portalSec) return -1
  const firstPostExitTick = Math.max(0, Math.ceil((portalSec - event.sec) / event.repeatIntervalSec))
  return Math.floor(tick) - firstPostExitTick
}

export const ALL_STAGES_110SEC_SMILING_TANKER_REINFORCEMENT_EVENTS = [
  { sec: 110, type: 'E07', count: 3 },
  { sec: 110, type: 'E02', count: 3 },
]

// 코인 몬스터(E08)는 일반 웨이브 예산/랜덤 풀과 분리된 확정 보너스 이벤트다.
// 매 스테이지 90초와 180초에 각 1마리만 등장해 희소성을 유지하고, 런마다 놓치지 않게 한다.
export const COIN_MONSTER_RUNTIME_EVENTS = Object.freeze([
  Object.freeze({ sec: 90, type: 'E08', count: 1, rewardEvent: 'coinMonster' }),
  Object.freeze({ sec: 180, type: 'E08', count: 1, rewardEvent: 'coinMonster' }),
])

// ── 스테이지1·2 스폰 마릿수 +10% & 종류 랜덤화 (2026-08-13 사용자 지시) ──────────────
// 규칙 1(마릿수): count → Math.round(count × 1.1). 1~4마리짜리 "첫 등장 신호" 이벤트는
//   반올림으로 그대로 유지되어 도입 사슬(E02@60·E03@72·E05@120·E06@168)이 깨지지 않는다.
//   실집계: 스1 90→100(+11.1%), 스2 177→196(+10.7%). 보스·경비추격 크루는 대상 아님
//   (크루 인원은 evt.count가 아니라 STAGE2_GUARD_CHASE_SIZE가 정한다).
// 규칙 2(종류 랜덤): 순수 E01 대물량 러시에만 mixedTypes를 달아 매 판 구성이 바뀌게 한다.
//   pickMixedReinforcementTypes(Enemies.jsx)는 풀의 각 타입을 1마리씩 먼저 보장한 뒤 균등 랜덤으로
//   채우므로, 풀에 무거운 타입(E02 70hp·E05 70hp·E06 320hp)을 넣으면 "랜덤"이 아니라 확정 난이도
//   상승이 된다. 그래서 풀은 경량대(E01 8hp·E03 10hp)로만 제한한다 — 템포 개선이 목적이지
//   난이도 상승이 목적이 아니다. (E07은 저 함수의 /^E0[1-6]$/ 필터에 걸려 풀에 못 들어간다.)
// 스테이지1 로스터 제약(추격/돌진형만, E04 금지 — Bang_Rules 2026-05-09 부록 / stage1_replan §3-2)은
//   유지된다: 아래 어떤 mixedTypes에도 E04가 없고, 새 타입을 도입하지도 않는다.
// ALL_STAGES_110SEC_* 는 스3·스4와 공유하는 배열이라 손대지 않는다(round(3×1.1)=3이라 어차피 불변).
const LIGHT_MOB_MIX = ['E01', 'E03']

export const STAGE1_150SEC_SMILING_GREEN_REINFORCEMENT_EVENTS = [
  { sec: 150, type: 'E07', count: 5 },  // 2026-11-15 2차 신규: 6 → 5, 1기는 BURST_EVENTS의 E90(숙제 걷기 당번, hp 16 = E07)
  { sec: 150, type: 'E01', count: 6, mixedTypes: LIGHT_MOB_MIX },
]

export const STAGE1_40SEC_GREEN_SMILING_REINFORCEMENT_EVENTS = [
  // 2026-11-16 좀비 배치 총검토 #10: 6 → 8. 24초 E01 5 → 3(#9)에서 2마리를 옮겨 30~60초가 첫 30초보다 약하던 역전을 푼다.
  { sec: 40, type: 'E01', count: 8 },
  { sec: 40, type: 'E07', count: 3 },
]

// Stage 2 추가 보강. 2026-08-17 총체력 사다리 재설계로 4×17(무거운 혼합 풀) → 2×경량 혼합으로 줄였다.
// 옛 풀은 E02/E04/E05/E06가 섞여 있어 pickMixedReinforcementTypes의 "각 타입 1마리 선보장" 때문에
// 랜덤이 아니라 확정 난이도 상승이었고, 스2 잡몹 예산 9,202 중 2,700 이상을 혼자 먹었다.
// 이제 목적은 "후반 템포 유지"뿐이므로 경량대(E01 8hp·E03 10hp)만 남긴다.
export const STAGE2_MIXED_REINFORCEMENT_EVENTS = [
  // 2026-11-04: 8 → 5, 10 → 6. 덜어 낸 7마리는 STAGE2_BURST_EVENTS의 E37/E34(hp 8) 행으로 옮겼다.
  { sec: 150, type: 'E01', count:  4, mixedTypes: LIGHT_MOB_MIX, reinforcement: STAGE2_MIXED_REINFORCEMENT },  // 2026-11-14 블록 좀비: 5 → 4, 한 마리는 STAGE2_BURST_EVENTS의 E81 행
  { sec: 216, type: 'E01', count:  6, mixedTypes: LIGHT_MOB_MIX, reinforcement: STAGE2_MIXED_REINFORCEMENT },
]

// 4분 타임라인. 5분 기준 sec ×0.8.
// 2026-11-16 좀비 배치 총검토(Terry 승인, balanceqa 판정표 76건): 다른 스테이지 컨셉 종 넷을 옮겨 냈다 —
//   E62 셔틀런·E82 씨름부 → 스3 체육관(스3 기존 표에 184초 행으로 더함), E78 텃밭 할아버지 → 스6 운동장, E49 양동이청소 → 스4 급식실(교실 "탄 쏘는 종 금지"의 유일한 예외 정리).
//   빠진 164 HP는 184·216초 E02 1기씩(70 + 70) + 168초 E66 복습(16) + 216초 E77 복습(8)으로 메워 총 HP 3,710 그대로다.
//   첫 30초가 30~60초보다 무겁던 역전은 24초 E01 2기를 40초로, E35·E36 첫 등장을 40·60초로 당겨 푼다.
//   거대 E06은 168 → 184초(탈출구 직전)로 옮기고, 그로 비는 168초 앵커는 E66 복습이 채운다(13개 앵커 빠짐없이).
export const BURST_EVENTS = [
  { sec:   5, type: 'E01', count: 10 },  // Stage 1 정상 첫 웨이브(5초, 기존 0초 E01×18 대체 아님)
  // Track B 대체(2026-10-25): E01×9 → E01×5 + E34×4. hp(E34)=hp(E01)=8이라 count×hp 합이 그대로다.
  { sec:  24, type: 'E01', count:  3 },  // 2026-11-16 #9: 5 → 3(2기는 40초 E01로)
  { sec:  24, type: 'E34', count:  4 },  // 박자접기형 첫 등장 (Stage 1 좁힘 예고 학습 슬롯)
  ...STAGE1_40SEC_GREEN_SMILING_REINFORCEMENT_EVENTS,
  // 러너 슬롯(E03×2, hp 10)을 모서리비껴형으로 전량 교체한 행. Stage 1에 원거리는 여전히 0이다 — E35는 선회 접촉만 한다.
  { sec:  40, type: 'E35', count:  2 },  // 모서리비껴형 첫 등장 — 2026-11-16 #5: 72 → 40초(빈 30~60초 구간에서 두 번째 동작을 가르친다)
  { sec:  60, type: 'E01', count:  3 },  // 60초 녹색좀비 추가 고정 스폰 — 절반을 Track B로 교체
  { sec:  60, type: 'E34', count:  3 },  // 박자접기형 복습
  { sec:  60, type: 'E07', count:  4 },  // 60초 웃는좀비 추가 고정 스폰
  { sec:  60, type: 'E36', count:  3 },  // 반걸음되짚기형 첫 등장 — 2026-11-16 #6: 108 → 60초(108초는 반장 치프 혼자 주인공). hp 8 = E01
  { sec:  60, type: 'E02', count:  2 },  // 탱커 첫 등장 신호 — 60초 총 2마리로 조정
  // 2026-11-07 2차 10종: 스1은 원거리 금지라 탄이 없는 종만 넣는다(E66 분열).
  { sec:  72, type: 'E66', count:  1 },  // 플라나리아 첫 등장(반피에 둘로 갈라짐, 탄 없음) — 2026-11-16 #7: 60 → 72초. hp 16 = E07
  { sec: 108, type: 'E01', count:  2, mixedTypes: LIGHT_MOB_MIX },  // 90–108초 완화 구간 이후 잡몹 러시 — 경량대 랜덤 구성
  // 2026-11-14 2차 신규 좀비: 치프 E89 반장 좀비(base 400, 런마다 데뷔 1회). 치프는 잡몹 사다리(스1 3,710 정본) 밖의
  // 순증이다 — 기존 행을 깎지 않아 비치프 총 HP·마릿수는 그대로이고, 치프 HP는 burstEvents.test의 치프 단언이 따로 못박는다.
  // 반경 4u 안 일반 좀비를 동결시켰다가 동시 돌진시키는 지휘형 — 108초 E01 러시와 110초 공용 E07·E02가 지휘 대상이다.
  { sec: 108, type: 'E89', count:  1 },  // 반장 좀비(치프) 첫 등장 — "차렷! 경례!"
  ...ALL_STAGES_110SEC_SMILING_TANKER_REINFORCEMENT_EVENTS,
  { sec: 120, type: 'E05', count:  2 },  // 돌진 첫 등장 (E04 탄환형 폐기 — 2026-05-09)
  { sec: 120, type: 'E77', count:  1 },  // 블록 좀비 충돌실험 인형 첫 등장(빠른 돌진 뒤 넘어짐, 탄 없음) — 2026-11-16 #8: 108 → 120초. hp 8 = E01
  { sec: 120, type: 'E02', count:  3 },  // 2026-11-16 #11: 108 → 120초(치프 뒤 정예 단계)
  // 2026-11-04 투사체 좀비 15종 배치(Terry 지시). 스1은 원거리 피해 0 규칙(Bang_Rules: E04 스1 제외)을 지키려고
  // 피해를 주지 않는 종만 넣는다 — E56(회복 지원). 2026-11-16 E49(물웅덩이)는 스4 급식실로 옮겼다.
  { sec: 144, type: 'E05', count:  2 },  // 돌진 압박 강화
  { sec: 144, type: 'E56', count:  1 },  // 보건실 첫 등장(공격 없음, 다친 아군 회복). hp 70 = E05
  ...STAGE1_150SEC_SMILING_GREEN_REINFORCEMENT_EVENTS,
  // 2026-11-15 2차 신규(wave 2): 150초 E07×6 중 1기 → E90. 공격하지 않는 도둑이라 스1 "진짜 사수 없음" 규칙 그대로다.
  { sec: 150, type: 'E90', count:  1 },  // 숙제 걷기 당번 첫 등장(떨어진 교과서를 주워 도망, 처치하면 전부 + 1권). hp 16 = E07
  { sec: 168, type: 'E66', count:  1 },  // 2026-11-16 #14(수정 적용): 플라나리아 복습 — 거대가 184초로 옮겨 비는 168초 앵커를 채운다
  // 2026-11-15 2차 신규(wave 2): 184초 혼합 E01×1(마지막 러시) → E91. 근접 물기만 한다(탄 없음). hp 8 = E01.
  { sec: 184, type: 'E91', count:  1 },  // 교과서 미믹 첫 등장(바닥 교과서로 위장, 1.4u 안이면 0.6초 예고 뒤 물기)
  { sec: 184, type: 'E34', count:  2 },  // 2026-11-04: 후반 조합 — 스1에서 배운 근접 패턴 둘을 함께 다시 보여준다
  { sec: 184, type: 'E36', count:  2 },  //   (E34 사선 밀기 + E36 되짚기). 둘 다 hp 8 = E01
  { sec: 184, type: 'E02', count:  3 },  // 2026-11-16 #15: 2 → 3(스4로 옮긴 E49 70HP 몫)
  { sec: 184, type: 'E05', count:  2 },
  { sec: 184, type: 'E06', count:  1 },  // 거대 첫 등장 — 2026-11-16 #12: 168 → 184초(가장 어려운 구간을 탈출구 개방 직전에)
  { sec: 150, type: 'B01', count:  1 },  // 보스 등장 (2:30) — 보스 구간 파생 기준
  { sec: 216, type: 'E05', count:  2 },
  { sec: 216, type: 'E56', count:  1 },  // 보건실 복습. hp 70 = E05
  { sec: 216, type: 'E02', count:  1 },  // 2026-11-16 #16: 스3로 옮긴 E62 70HP 몫
  { sec: 216, type: 'E77', count:  1 },  // 2026-11-16 #18: 충돌실험 인형 복습. hp 8
]

// 4분 타임라인 — 스테이지2 "복도 돌파". 5분 기준 sec ×0.8.
// 2026-08-17 총체력 사다리(스1 ×1.3^n) 재설계: 잡몹 예산 9,202 → 3,458(목표 3,443, +0.4%).
//   (2026-11-16 좀비 배치 총검토 뒤 잡몹 3,531 · 총 4,911 · 96마리 — 아래 표 첫 주석.)
//   보스 B02 1,380을 더한 총 HP는 4,838 = 스1 3,710 × 1.304.
// 시각은 스1 공통 앵커 13개(5/24/40/60/72/108/110/120/144/150/168/184/216)만 쓴다. 보스는 150초다.
// 편성 판단: (a) 시그니처 경비추격은 크루 1기당 516 HP(RZT 168 + RZG 58×6)로 예산의 15%다.
//   4회(2,064 = 새 예산의 60%)면 나머지 12개 앵커가 굶으므로 2회(도입 40 + 보스구간 재현 144)로 줄였다.
//   (b) 4×17 혼합 보강은 경량 2회로 축소(위 STAGE2_MIXED_REINFORCEMENT_EVENTS 주석 참조).
//   (c) 대신 마릿수는 95마리로 스1(92)과 나란히 두어 "복도가 텅 빈다"는 체감을 막았다.
export const STAGE2_BURST_EVENTS = [
  // 2026-11-16 좀비 배치 총검토(Terry 승인, balanceqa 판정표 76건): 사수 첫 등장 순서를 '단발 → 묶음 → 모여드는 탄'으로 바로잡는다
  //   (40 E46 → 72 E04·E47 → 108 E63 → 120 E65 → 144 E51). 운동장 컨셉 E83·E72는 스6으로, 복도 생활지도 E57·로봇부 E74를
  //   보스 뒤(168·184초)에 더한다(둘 다 스3 표에도 그대로 남는다). E65는 23df529d에서 치프 E92가 옮겨 온 144초를 피해 120초다(판정 #20 수정).
  //   총 HP 4,838 → 4,911(목표 4,823의 +1.8%, ±2% 안).
  { sec:   5, type: 'E01', count:  7 },                       // 오프닝 밀도 — 5마리를 E37로 교체
  // 2026-12-05 Terry "돌진 좀비가 스테이지 시작에만 몰려 나온다 — 스테이지 전체에 조금씩": 5 → 3, 2기는 184초 행으로(총 마릿수·HP 그대로).
  { sec:   5, type: 'E37', count:  3 },                       // 빗금엇갈림형(복도 축 교차). hp 8 = E01
  { sec:  24, type: 'E03', count:  2 },                       // 러너 첫 등장 — 이동 압박 시작
  { sec:  24, type: 'E38', count:  3 },                       // 빈칸반응형(플레이어 이동 읽기). hp 10 = E03
  { sec:  40, type: 'E46', count:  1 },                       // 지우개튕김 첫 등장(화면 가장자리 반사탄) — 2026-11-16 #21: 184 → 40초(가장 단순한 직선 탄이 첫 사수). hp 8
  { sec:  60, type: 'E07', count:  3 },                       // 웃는좀비(E01 2배 스탯) 합류(2026-11-14: 1기를 E94로)
  { sec:  72, type: 'E04', count:  1 },                       // 원거리 첫 등장 — 발사 게이트(e04IntroSec 72)와 동시
  { sec:  72, type: 'E47', count:  1 },                       // 종이비행기 첫 등장(느린 약유도 탄) — 2026-11-16 #23: 60 → 72초(투척과 '직선 탄' 묶음). hp 16 = E07
  { sec: 108, type: 'E07', count:  1 },                       // 웃는좀비 러시 — 절반을 E39로 교체
  { sec: 108, type: 'E63', count:  1 },                       // 2026-11-07 마이크줄 첫 등장(맞으면 끌려감) — 2026-11-16 #24: 72 → 108초. hp 32 = E04
  { sec: 108, type: 'E47', count:  1 },                       // 종이비행기 복습. hp 16 = E07
  { sec: 108, type: 'E39', count:  3 },                       // 선끝접기형(열린 쪽 신호). hp 16 = E07
  { sec: 110, type: 'E94', count:  1 },                       // 대걸레 밀기 첫 등장(1.2초 예고 뒤 직선 3.2u) — 2026-11-16 #22(수정): 60 → 110초(72~120초 사이 데뷔 없는 앵커). hp 16 = E07
  { sec: 120, type: 'E05', count:  1 },                       // 차저 첫 등장 (보스 등장과 동시각)
  { sec: 120, type: 'E49', count:  1 },                       // 스1 양동이청소 복습. hp 70 = E05
  { sec: 120, type: 'E65', count:  1 },                       // 2026-11-07 시험감독 첫 등장(고리에서 가운데로 모이는 시험지) — 2026-11-16 #20(수정): 40 → 120초. hp 8
  { sec: 144, type: 'E51', count:  1 },                       // 합창지휘 첫 등장(물결 음표 3연). hp 8 — 150초 E37에서 옮김
  // 2026-11-15 2차 신규(wave 2): 치프 E92 복도 기차놀이 기관사(런마다 데뷔 1회). 치프는 잡몹 사다리 밖의 순증이다 —
  // 기존 행을 깎지 않는다. 객차 E01(E92_TRAIN.carCount기)은 행이 아니라 머리가 첫 걸음에 풀에 직접 세운다(치프 순증에 포함).
  // 앵커 120 → 144초(2026-11-15 balanceqa 리뷰 후속): 120초에는 머리 HP와 무관하게 스2 사망률이 +5.8%p(240판 짝비교, p=0.02).
  // 객차 6 → 4 → 3기, 대시 간격 6 → 9초만으로는 +5~8%p 그대로였고, 144초 앵커 + 객차 4기 + 간격 9초에서 +1.9%p(480판, p=0.25).
  // 측정 표는 novelZombie2Behavior.js E92_TRAIN 주석.
  { sec: 144, type: 'E92', count:  1 },                       // 기관사(치프) 첫 등장 — 굽이쳐 다가오다 0.9초 예고선 뒤 돌진
  { sec: 168, type: 'E67', count:  1 },                       // 2026-11-07 학생회 방패 첫 등장(아군 추가 체력, 공격 없음) — 2026-11-16 #26: 120 → 168초(보스 뒤 E57 엄호). hp 70
  { sec: 168, type: 'E57', count:  1 },                       // 2026-11-16 #27: 출석부 생활지도(카드 3연) — 스3 72초 행과 같은 종(스3 표에도 그대로 남는다). hp 70
  { sec: 184, type: 'E05', count:  3 },                       // 보스 처치 후 차저 재압박
  { sec: 184, type: 'E74', count:  1 },                       // 2026-11-16 #28: 로봇부 번개(직선 3연발) — 스3 5초 행과 같은 종(스3 표에도 그대로 남는다). hp 8
  { sec: 184, type: 'E06', count:  1 },                       // 거대 첫 등장 — 2026-11-16 #29: 168 → 184초(가장 약하던 180~210초 구간)
  { sec: 184, type: 'E65', count:  1 },                       // 2026-11-16 #30: 시험감독 복습(보스 뒤 조합). hp 8
  { sec: 184, type: 'E37', count:  2 },                       // 2026-12-05 후반 돌진 — 5초 오프닝 E37 2기를 옮겨 왔다(W7 표 특수). hp 8
  { sec: 216, type: 'E05', count:  2 },                       // 마틸다 직전 차저 러시(스1·스3 공통 관용구)
  { sec: 216, type: 'E56', count:  1 },                       // 스1 보건실 복습. hp 70 = E05
  { sec: 150, type: 'B02', count:  1 },                       // 보스 등장 (2:30) — 보스 구간 파생 기준
  // 2026-11-04 분산 재배치: 108초 이후 신규 패턴이 전혀 없던 후반부에 패턴 복습을 넣는다.
  // 경량 혼합 보강(STAGE2_MIXED_REINFORCEMENT_EVENTS)의 E01 몫을 덜어 같은 hp 8 타입으로 바꾼 것이다.
  { sec: 150, type: 'E37', count:  2 },                       // 빗금엇갈림형 복습(보스전 아래 경량)
  { sec: 150, type: 'E81', count:  1 },                       // 2026-11-14 블록 좀비 PC방 게이머 첫 등장(3점사). hp 8 — 150초 혼합 보강 E01에서 옮김
  { sec: 216, type: 'E37', count:  1 },                       // 탈출 스프린트 조합 — 빗금엇갈림형
  { sec: 216, type: 'E51', count:  1 },                       //   + 합창지휘 복습
  { sec: 216, type: 'E34', count:  1 },                       //   + 스1 박자접기형 (전부 hp 8 = E01)
  // Stage 2 only: 도망치는 트렌치코트 좀비 + 경비 6명. 스테이지2 시그니처.
  // 2026-08-17: 4회(40/108/144/216) → 2회. 도입 1회 + 보스 구간 재현 1회로 리듬은 남기고 예산을 뺀다.
  { sec:  40, type: 'RZT', count:  7, formation: STAGE2_GUARD_CHASE_FORMATION },
  { sec: 144, type: 'RZT', count:  7, formation: STAGE2_GUARD_CHASE_FORMATION },
  // ── 형태(formation) 버스트 — 균일 압력을 깨는 스파이크→이완 비트. E04/보스와 시각이 겹치지 않게 배치.
  { sec:  40, type: 'E01', count:  7, formation: 'swarm' },    // 초반 단조 구간 깨기 — 경비추격과 동시각 스파이크
  { sec:  60, type: 'E03', count:  5, formation: 'ring' },     // 러너 포위(2026-11-14: 1기를 E93으로)
  { sec:  60, type: 'E93', count:  1 },                        // 그림자밟기 첫 등장(2초 전 플레이어 위치로 걷는다). hp 10 = E03
  { sec: 150, type: 'E02', count:  2, formation: 'pincer' },   // 탱커 협공(보스 구간)
  ...ALL_STAGES_110SEC_SMILING_TANKER_REINFORCEMENT_EVENTS,
  ...STAGE2_MIXED_REINFORCEMENT_EVENTS,
]

// 4분 타임라인 — 스테이지3 "총력전/혼돈".
// 보스 = 체육교사 B03 단일(150). 로비 카드 광고(체육교사)와 실제 전투를 일치시킨다.
// 보스와 형태/그룹 버스트는 모두 이 표의 sec 그대로 런타임에 발화한다.
// 2026-08-17 총체력 사다리(스1 ×1.3^n) 재설계 → 2026-08-19 25초 반복 상쇄 개정.
//   단발 편성 4,090 + 25초 반복 보강 525 = 잡몹 4,615(목표 4,614, +0.02%).
//   2026-08-24 사용자 지시("스3 보스 hp를 스2 보스보다 1.3배로")로 B03 base가 1150 → 1246이 되어
//   실효 보스 HP는 1,656 → 1,794(= 스2 보스 실효 1,380 × 1.3)다.
//   같은 날 두 번째 지시로 보스 구간 10초 반복 증원(150~300 exclusive, E01×10 + E07×3, 15 tick)이
//   추가됐다. 이 증원분만 2,835 HP·195마리다.
//   실측 총 HP는 8,214(= 잡몹 3,585 + 보스 1,794 + 보스구간 증원 2,835)다.
//   (직전 주석의 "6,271"은 2026-08-19 런좀비 크루 복원 이후 이미 stale이었다. 실측 5,241 → 8,214.)
//   1.3 사다리에서 의도적으로 이탈했다 — 2026-08-24 사용자 판정: E01 증원은 XP 공급도 함께
//   늘리므로 총 HP 사다리로 stage3 난이도를 재지 않는다.
// 시각은 단발 이벤트가 스1 공통 앵커 13개를 전부 쓴다. 25초 반복 보강만 앵커 밖(25/50/75/100/125)에서
//   발화하는 명시적 예외이며, burstEvents.test.js가 "반복 보강" 규칙으로 따로 단언한다(면제가 아니다).
// 편성 판단: 시그니처 RZL 크루는 이전 단일 대형 크루(RZL@72×13)로 복원했다.
//   2026-08-17 감축: 150초 E06×1(461) 삭제, 110초 E02 협공 6→3(-303), 120초 차저 포위 4→3(-101),
//   5초 오프닝 12→10(-24). 거대 벽(184)·216 차저 러시는 불변.
//   2026-08-19 감축(-562): 25초 반복 보강이 25~125초 창에 525 HP(경량 30마리)를 새로 넣었으므로
//   그 창 안에서만 같은 크기를 뺀다 — 110초 E06×1(461) 삭제 + 72초 차저 2→1(-101).
//   2026-08-22 사용자 지시: 40/108/144/168초 RZL×7 4회는 이전 RZL@72×13 단일 크루로 되돌린다.
//   거대는 184초 앞뒤 벽(pincer ×2) 한 곳으로 모았다. 110초의 ×1은 "조기 등장 보장"이 목적이었는데
//   그 창은 이제 반복 보강이 25초마다 채우므로 역할이 겹쳤고, ×1로 남기면 pincer가 성립하지 않는다.
// 형태 버스트는 개방 아레나 안티카이팅용 ring/pincer만 쓴다(swarm/gauntlet 배제 — 넓은 사공간서 자명하게 카이팅됨).
// 예고 정본 STAGE3_SPAWN_TELEGRAPHS와 배열 순서까지 1:1 정렬(waveTimelines.test.js가 검사).
export const STAGE3_BURST_EVENTS = [
  ...STAGE3_25_SECOND_GREEN_SMILING_REINFORCEMENT_EVENTS,
  ...STAGE3_BOSS_PHASE_GREEN_SMILING_REINFORCEMENT_EVENTS,
  { sec:   5, type: 'E01', count:  4 },                         // 온보딩 초기 밀도
  { sec:   5, type: 'E85', count:  1 },                         // 2026-11-14 블록 좀비 매점 아저씨 첫 등장(주먹 내지르기). hp 8 = E01 (6 → 4 + 1 + 1)
  { sec:   5, type: 'E74', count:  1 },                         // 2026-11-14 블록 좀비 로봇부 번개 첫 등장(직선 3연발). hp 8 = E01
  { sec:   5, type: 'E64', count:  1 },                         // 2026-11-07 분필가루 첫 등장(머물면 아픈 가루 구름). hp 8 = E01
  { sec:   5, type: 'E37', count:  2 },                         // 2026-11-04: 스2 빗금엇갈림형 복습(오프닝 3마리 교체). hp 8 = E01
  { sec:   5, type: 'E46', count:  1 },                         // 스2 지우개튕김 복습. hp 8 = E01
  { sec:  24, type: 'E03', count:  1 },                         // 러너 조기 압박 — 절반을 E41로 교체
  { sec:  24, type: 'E80', count:  1 },                         // 2026-11-14 블록 좀비 축제 부채 첫 등장(부채꼴 종이 바람 3장). hp 10 = E03 (2 → 1 + 1)
  { sec:  24, type: 'E41', count:  2 },                         // 쌍박자교대형(낮은 팔/높은 팔). hp 10 = E03
  { sec:  40, type: 'E04', count:  1 },                         // 원거리 조기 등장 신호(e04IntroSec 34 이후)
  // 2026-11-14 2차 신규: 스3에는 단발 E07 행이 없고 유일한 E01 행(5초)은 블록 좀비 E85·E74가 먼저 맞바꿨다 —
  // 같은 hp 자리가 남지 않아 드리블은 40초 앵커에 순증 1기(base 16, 실효 23)로 둔다.
  { sec:  40, type: 'E96', count:  1 },                         // 드리블 첫 등장(0.5초 박자: 걸음·걸음·예고·돌진 1.2u). 순증 hp 16
  // 2026-11-04 투사체 좀비: 스3 단발 행은 반복 증원이 대부분이라 첫 등장 자리가 72초 하나뿐이다
  // (기존 첫 등장 24·120·168과 30초 이상). 72초 차저 첫 등장 신호(E05×1)는 도입 사슬이라 그대로 두고,
  // 216초 E05×1을 72초로 당겨 E57로 바꾼다(1~2분 +7.3% / 3~4분 −4.5%, 총 HP·마릿수 불변).
  { sec:  72, type: 'E05', count:  1 },                         // 차저 첫 등장 신호(2026-08-19: 2→1, 25초 반복 상쇄)
  { sec:  72, type: 'E57', count:  1 },                         // 출석부 생활지도 첫 등장(카드 3연). hp 70 — 216초 E05에서 옮김
  // 2026-11-04 분산 재배치: E40은 216초(탈출구 개방 뒤)에만 있어 바로 탈출하면 한 번도 못 봤다.
  // 216초 E40×2 중 1기를 168초(보스 구간 중반, 다른 첫 등장 없음)로 당겨 탈출 전 첫 등장을 만든다.
  // 2026-11-16 좀비 배치 총검토(S3 재결정): 216초 E40 복습 행은 지운다 — 184초에 들어오는 세 종의 HP 몫. 216초 앵커는 E82 복습 행이 쓴다.
  // 마릿수·총 HP는 그대로이고 2~3분 구간 +101 / 3~4분 구간 −101(각 +7.9% / −4.3%)만 옮겨 간다.
  { sec: 168, type: 'E40', count:  1 },                         // 중심축비틀기형 첫 등장(제자리 비틀림-해제). hp 70 = E05
  // ── 런좀비 크루: 리더 1 + 러닝크루 12, 대각선 화면 횡단. 이전 단일 대형 크루 리듬으로 복원.
  { sec:  72, type: 'RZL', count: 13, formation: RUN_ZOMBIE_CREW_FORMATION },
  ...ALL_STAGES_110SEC_SMILING_TANKER_REINFORCEMENT_EVENTS,
  // 2026-11-15 2차 신규(wave 2): 치프 E95 긴줄넘기 듀오(두 몸, 런마다 데뷔 1회 = 몸 2). 순증. 설계안 96초는 스3 앵커가 아니라
  // (단발 행 초는 공통 13앵커 안, 스3 앵커 목록 고정) 가장 가까운 기존 스3 앵커 110초에 둔다 — 보스(150)까지 40초.
  { sec: 110, type: 'E95', count:  2 },                         // 줄넘기 듀오(치프) 첫 등장 — 2.0초 주기 줄 내려치기
  // ── 보스: 체육교사 B03 단일 등장(150). 로비 카드(체육교사)와 실제 전투 일치. ──
  { sec: 150, type: 'B03', count:  1 },
  // ── 형태(formation) 버스트 — 배열 순서 = STAGE3_SPAWN_TELEGRAPHS 순서(60 → 120 → 150 → 184).
  { sec:  60, type: 'E03', count:  4, formation: 'ring' },      // 첫 완전 포위(2026-11-14: 1기를 E97로)
  // 2026-11-14 2차 신규: 24초 E03 행은 블록 좀비 E80이 먼저 맞바꿔 같은 hp(10)의 가장 가까운 E03 행(60초 포위)에서 받는다.
  { sec:  60, type: 'E97', count:  1 },                         // 뜀틀 첫 등장(1.1초 웅크림 뒤 최대 2u 도약, 착지 r 0.8u). hp 10 = E03
  { sec:  60, type: 'E68', count:  1 },                         // 2026-11-07 지구본 첫 등장(둘레를 도는 지구본 3개) — 포위 러너 1기. hp 10 = E03
  // Track B 대체(2026-10-25): 120초 포위를 차저(E05×3)에서 반원발맞춤형(E42×3)으로 통째로 바꾼다.
  // hp(E42) = hp(E05) = 70, count 3, sec·formation 그대로라 총 HP·마릿수·예고 1:1 정렬이 전부 보존된다.
  // 이벤트를 쪼개 150초에 두 번째 pincer를 더하는 안은 폐기했다 — 같은 초에 예고 배너가 두 번 떠서
  // waveTimelines의 "예고 ↔ formation 버스트 1:1" 계약을 깬다.
  // 포위 자체도 곡선 발맞춤 쪽이 더 맞는다: 차저 돌진은 72초 단발로 이미 도입돼 있다.
  // 2026-12-16: 120~150초에 돌진이 한 번은 보이게 매점 아저씨 1기. 포위보다 먼저 둬야 웨이브 구성의 특수 몫에서 밥줄로 바뀌지 않는다. hp 8
  { sec: 120, type: 'E85', count:  1 },
  { sec: 120, type: 'E42', count:  3, formation: 'ring' },      // 반원발맞춤형 포위
  { sec: 150, type: 'E02', count:  3, formation: 'pincer' },    // 탱커 앞뒤 협공(보스 구간) — 110초에서 이동
  { sec: 184, type: 'E06', count:  2, formation: 'pincer' },    // 보스 구간 거대 앞뒤 벽
  // 2026-11-16 좀비 배치 총검토(S3 재결정): S1·S4·S5에서 체육관으로 옮기기로 한 세 종은 S3에 없으면 스1~6 어디에도 남지 않는다.
  // 기존 표(23df529d)는 그대로 두고 탈출구(210초) 전에 한 번 보이도록 184초에 더한다 — 거대 벽(pincer) 뒤에 둔다(184초 첫 행 = 거대 벽).
  // 처음 구현(체육관 컨셉으로 표를 갈아엎은 안)은 S3 봇 사망률 +12~16pp(300시드, p < 0.004)로 기준을 넘어 되돌렸다.
  // 그래서 S3에서 다른 스테이지로 옮긴 E85·E74·E64·E80·E68·E57은 S3에도 그대로 남는다(의도).
  { sec: 184, type: 'E58', count:  1 },                         // 줄넘기 매복(숨어 기다리다 줄 채찍) — 스4 5초·스5 150초에서 옮김. hp 8
  { sec: 184, type: 'E82', count:  1 },                         // 씨름부(짧은 몸통 박치기, 탄 없음) — 스1 60초에서 옮김. hp 16
  { sec: 184, type: 'E62', count:  1 },                         // 셔틀런(같은 선을 왕복 돌진, 탄 없음) — 스1 120초에서 옮김. hp 70
  { sec: 216, type: 'E82', count:  1 },                         // 씨름부 복습 — 216초 E40 복습 행을 지워 비는 216초 앵커를 채운다. hp 16
]

// 4분 타임라인 — 스테이지4 "급식실 대탈출".
// 시그니처 = 원거리 E04 "안전지대 소멸"(24초 스폰, 18초 발사 게이트 + 상시 고비중, 보스 구간에도 유지).
// 보스 = 단일 B04 주방장(150). 이 표의 sec 그대로 런타임에 고정 등장한다.
// 2026-08-17 총체력 사다리(스1 ×1.3^n) 재설계 → 2026-08-19 E04 포화 개정.
//   잡몹 예산 5,577(목표 5,559, +0.3%). 보스 B04 2,592를 더한 총 HP는 8,169.
//   (사다리 기준은 스1 3,710 × 1.3^3 = 8,149으로 스4 자체는 목표를 지킨다. 스3 실측 8,214는
//    2026-08-24 보스 구간 반복 증원으로 스4를 앞선다 — 총 HP를 난이도 지표로 쓰지 않는다는
//    같은 날 사용자 판정에 따른 의도된 상태다.)
// 2026-08-17에 메운 구멍은 유지된다: 빈 앵커 144/150/168/216, 특히 2:00~3:04의 64초 보스 단독 공백.
//
// ── E04 포화점(2026-08-19 실측 계산) ─────────────────────────────────────────────
// 앞선 판(E04 26마리)은 "getE04Cap이 동시 발사 3기로 하드캡한다"를 근거로 삼았지만,
// getE04Cap(stage2ProjectileRules.js)에는 런타임 호출자가 없다 — 죽은 코드다. 실제 발사 게이트는
// enemySimulation.js isE04FireAllowed의 `projectileCount < E04_MAX_PROJECTILES(6)` 하나뿐이고,
// 이건 사수 수가 아니라 "비행 중 투사체 6발" 상한이다. 그래서 진짜 상한은 슬롯 회전율로 정해진다:
//   투사체 수명 3,200ms(enemyProjectilePool, 명중 아니면 조기 소멸 없음 — 경계 despawn 없음)
//   → 처리량 천장 = 6발 / 3.2s = 1.875발/초
//   사수 1기 발사율 = 1 / 2,200ms = 0.4545발/초 (E04 rangedCooldown 2200)
//   → 포화 사수 수 = 1.875 / 0.4545 = 4.13기.
// 즉 사선에 4기가 서면 이미 천장의 97%다. 5기째부터는 슬롯 대기열만 길어지고 화면 압박은 그대로다.
// E04는 preferDist 5.5에서 스트레이핑만 하고 근접하지 않으므로(minDist 3.5) 초과분은 접촉 위협도 못 준다
// = 순수 HP 낭비. 보스 구간엔 B04가 같은 풀을 2,600ms로 쓰므로(3.2/2.6 = 1.23슬롯) 포화점이 3.3기로 더 낮다.
// 그래서 E04는 "등장마다 정확히 4마리"로 고정하고 24/144/168 세 앵커에만 둔다(총 12마리).
// 2026-11-16 좀비 배치 총검토 #44·#45: 첫 벽은 24초 ×4 → 40초 ×2(첫 30초가 가장 무거운 사수 구간이던 것을 푼다). 앵커 40/144/168, 총 10마리.
// stage4가 bossPressure 예외인 건 사실이다(Enemies.jsx / Enemy.jsx가 stage4를 면제) — 보스 구간에도
// 사선이 살아 있는 유일한 스테이지라는 시그니처는 144·168 두 벽으로 그대로 유지된다.
// 회수한 770 HP(14마리분)는 E04가 못 하는 일 = 거리 좁히기에 넣었다: 144초 탱커 2, 150초 차저 3,
// 108·168초 웃는좀비 2+4. 좁은 급식실(halfX 14.4 / halfZ 16)에서 카이팅을 끊는 건 근접 편성뿐이다.
// 형태 버스트는 개방 맵 안티카이팅(ring/pincer)만. RZL은 스3 전용이라 미채용.
// 예고 정본 STAGE4_SPAWN_TELEGRAPHS와 배열 순서까지 1:1 정렬(60 → 108 → 120 → 168 → 184).
// 2026-11-04 분산 재배치: 신규 3종이 144·150·168초(24초 안, 보스 옆)에 몰려 있었고 0~144초엔 하나도 없었다.
//   E43 첫 등장을 40초, E44 첫 등장을 108초로 앞당겨 40 / 108 / 150(E45)으로 벌리고,
//   144·168초의 기존 행은 복습으로 남긴다. 오프닝 5초에는 스2의 E37을 복습시킨다.
//   전부 hp가 같은 맞교환이라 마릿수 68과 적용 HP 5,577이 그대로다.
//   (E45는 hp 10이라 host가 E03뿐인데 스4의 단발 E03 행은 150초 하나라 그대로 둔다.)
// 2026-12-12 스4~8 난이도 재조정(Terry 승인, 정본 W:/ezs-work/wf1212/out/design/final-spec.json perStage.stage4):
//   첫 도전 플레이어가 마틸다 전후에 B04를 잡도록 — 몸 수 69 → 137(밥줄 E01 +72 = +1,008 HP), 원거리 E04 10 → 6(40/144/168초 2/2/2),
//   184초 거대 협공 E06×2 → 탱커 E02×2(180~210초 거대 벽 제거). 적용 HP 5,596 → 5,520, B04 2,592 → 1,901(base 1,100).
//   새 E01 행은 같은 초의 기존 행 뒤·B04 행 앞에 둔다 — 로스터 순환이 같은 시각 host 자리를 배열 순서로 맞바꾸므로
//   기존 행의 host 순서(아래 40초 주석)가 그대로다. 반복 행은 없다(13개 앵커 단발만).
export const STAGE4_BURST_EVENTS = [
  // 2026-11-16 좀비 배치 총검토(Terry 승인, balanceqa 판정표 76건): 급식실 컨셉으로 모은다 — E49 양동이청소(스1), E85 매점 아저씨(스3 표에도 남음),
  //   E60 배수구잠복·E84 영양사(스5)를 받고, 체육·운동장 종을 내보낸다 — E58 줄넘기는 스3 184초 행으로, E87·E70·E76·E88은 스6으로.
  //   배구스파이크 E50은 스4 행(72·168초)만 지웠다(스3 재결정으로 스3에 들어가지 않아 스5 168초 행에만 남는다).
  //   첫 30초가 가장 무거운 사수 구간이던 24초 E04×4는 40초 E04×2 + 24초 E01×4로, 72초 거대(553)는 216초(탈출구 개방 뒤)로 옮긴다.
  //   총 HP 8,169 → 8,188(사다리 목표 8,149의 +0.5%). 72초 E02는 제안 ×2가 아니라 ×1(판정 #51 수정 — ±2% 사다리), 216초 E99는 기각(#59).
  // 2026-11-16 3차(wave 3): 치프 E98 대식가는 72초 행(아래)으로 들어왔다.
  // 2026-11-17 3차 둘째 묶음: E100 찹쌀떡은 예약 자리 168초(#57)에 들어왔다 — 168초 E44 복습 1기와 같은 hp 16 맞교환(총 HP·마릿수·밀도 동결 불변).
  { sec:   5, type: 'E01', count: 10 },                        // 온보딩 초기 밀도 — 2026-12-12 난이도 재조정: 5 → 10(밥줄 E01 보강)
  { sec:   5, type: 'E85', count:  1 },                        // 2026-11-16 #31: 매점 아저씨(주먹 내지르기) — 스3 5초 행과 같은 종(스3 표에도 그대로 남는다). hp 8
  { sec:   5, type: 'E37', count:  3 },                        // 스2 빗금엇갈림형 복습. hp 8 = E01
  { sec:  24, type: 'E01', count: 10 },                        // 2026-11-16 #46: 24초 앵커 — 40초로 옮긴 투척 2기 자리를 녹색으로. 2026-12-12: 4 → 10
  // 40초 행 순서가 중요하다: 로스터 순환은 같은 시각 host 자리를 배열 순서대로 맞바꾼다. 40초에는 5초 데뷔 E37·E85의 기한(25초)이
  // 와 있어 host 두 자리를 가져간다 — E04가 먼저면 투척 2기가 모두 바뀌어 첫 투척이 144초로 밀린다(탐침 실측). E05를 앞에 두면
  // E05·E04 1기가 바뀌고 E04 1기가 40초에 실제로 나온다(40초 host는 E05·E04·E04 셋뿐이라 둘 다 살리는 순서는 없다).
  { sec:  40, type: 'E05', count:  1 },                        // 차저 조기 등장 신호
  { sec:  40, type: 'E43', count:  1 },                        // 엇높이교차형 첫 등장. hp 70 = E05
  { sec:  40, type: 'E04', count:  2 },                        // 원거리 조기 등장(발사 게이트 18s 이후) — 2026-11-16 #44·#45: 24초 ×4 → 40초 ×2
  { sec:  40, type: 'E01', count:  8 },                        // 2026-12-12 재조정: 밥줄 E01 단발 행(같은 초 기존 행 뒤 = host 순서 불변)
  { sec:  60, type: 'E60', count:  1 },                        // 2026-11-16 #48: 배수구잠복(급식실 배수구) — 스5 108초에서 옮김. hp 16
  { sec:  60, type: 'E01', count:  8 },                        // 2026-12-12 재조정: 밥줄 E01
  { sec:  72, type: 'E61', count:  1 },                        // 2026-11-07 급식판 첫 등장(일직선 돌진 + 국물 웅덩이) — 2026-11-16 #50: 144 → 72초(거대가 빠진 자리). hp 70
  { sec:  72, type: 'E02', count:  1 },                        // 2026-11-16 #51(수정 ×1): 거대가 빠진 체력 몫의 일부
  // 2026-11-16 3차(wave 3): 치프 E98 대식가(런마다 데뷔 1회, 실효 173). 치프는 잡몹 사다리 밖의 순증이다 — 기존 행을 깎지 않는다.
  // 앵커 = 72초: 배치 총검토 뒤 30초 구간 HP(치프 제외 작성 행)에서 60~90초가 355로 0~120초 중 가장 가벼운 구간이다
  // (90~120 973, 120~150 825, 180~210 1,227). 예약 메모의 120·144초는 차저 포위·E99 데뷔(120)와 원거리 벽 E04×4(144)가 겹치는
  // 무거운 앵커라 wave 2 교훈(S2 E92 120 → 144초, 사망률 +5.8 → +1.9%p)대로 피했다. 60~90초에는 24초 E01×4·60초 E03×5 포위가
  // 남아 있어 먹이(HP ≤ 43 = E01 14·E03 17·E07 28)도 있다. 72초 → 173 순증으로 60~90초 355 → 528(여전히 90~120초 973보다 낮다).
  { sec:  72, type: 'E98', count:  1 },                        // 대식가(치프) 첫 등장 — 1.0초 빨간 부채꼴 뒤 물기 14 + 약한 잡몹 먹기
  { sec:  72, type: 'E01', count:  8 },                        // 2026-12-12 재조정: 밥줄 E01
  { sec: 108, type: 'E44', count:  1 },                        // 발맞춤후퇴형 첫 등장 — 옛 경량 속공 E07×2 자리. hp 16 = E07
  { sec: 108, type: 'E84', count:  1 },                        // 2026-11-16 #52: 영양사(다친 아군 회복) — 스5 5초에서 옮김. 덩치 협공과 회복 조합. hp 8
  { sec: 108, type: 'E01', count:  7 },                        // 2026-12-12 재조정: 밥줄 E01
  { sec: 120, type: 'E01', count:  6 },                        // 2026-12-12 재조정: 밥줄 E01(120초 포위·E99 행은 아래 형태 블록)
  { sec: 144, type: 'E04', count:  2 },                        // 보스 구간 원거리 벽 1 — 2026-12-12 재조정: 4 → 2(피해의 80~90%가 탄이던 것을 낮춘다)
  { sec: 144, type: 'E59', count:  1 },                        // 우유당번 첫 등장(멈춘 뒤 터지는 우유갑) — 2026-11-16 #56: 184 → 144초(보스 전 정예 단계). hp 70
  { sec: 144, type: 'E01', count:  6 },                        // 2026-12-12 재조정: 밥줄 E01
  { sec: 150, type: 'E05', count:  2 },                        // 보스 등장 동시 차저 — 2026-08-19 옛 E04×6 자리
  { sec: 150, type: 'E03', count:  2 },                        // 러너로 카이팅 차단(원거리 사선 유지용 몰이)
  { sec: 150, type: 'E45', count:  3 },                        // 무게중심넘김형(발 옮기고 넘김). hp 10 = E03
  { sec: 150, type: 'E49', count:  1 },                        // 2026-11-16 #4(Terry 결정): 양동이청소(물웅덩이 감속, 피해 0) — 스1 184초에서 옮김. hp 70
  { sec: 150, type: 'E01', count:  4 },                        // 2026-12-12 재조정: 밥줄 E01
  { sec: 168, type: 'E69', count:  1 },                        // 2026-11-07 도미노 첫 등장(줄지어 차례로 터짐) — 옛 속공 E07×1 자리. hp 16
  { sec: 168, type: 'E47', count:  1 },                        //   스2 종이비행기 복습. hp 16 = E07
  // 2026-11-17: 168초 E44 복습 → E100 찹쌀떡 첫 등장(웅크림 예고 뒤 도약해 등에 매달림 — 이동 −25%, 4u 뛰어 떨쳐내기). hp 16 = E07(E44 자리).
  //   E44는 108초 첫 등장 행이 남아 순환으로 계속 나온다. 사수 E47·E69 행은 그대로 둔다(사수 몫을 줄이지 않는다).
  { sec: 168, type: 'E100', count:  1 },
  { sec: 168, type: 'E01', count:  4 },                        // 2026-12-12 재조정: 밥줄 E01
  { sec: 184, type: 'E43', count:  1 },                        // 엇높이교차형(낮은/높은 분리 스윕) — 2026-11-16 #58: 144 → 184초(탈출구 직전 정예). hp 70
  { sec: 184, type: 'E01', count:  6 },                        // 2026-12-12 재조정: 밥줄 E01
  { sec: 216, type: 'E05', count:  2 },                        // 마틸다 직전 차저 러시 — 옛 빈 앵커
  { sec: 216, type: 'E59', count:  1 },                        //   우유당번 복습. hp 70 = E05
  { sec: 216, type: 'E06', count:  1 },                        // 거대 — 2026-11-16 #49: 72 → 216초(정예보다 먼저 나오던 것을 탈출구 개방 직후로)
  { sec: 216, type: 'E84', count:  1 },                        // 2026-11-16 #60: 영양사 복습. hp 8
  { sec: 216, type: 'E01', count:  4 },                        // 2026-12-12 재조정: 밥줄 E01
  { sec: 150, type: 'B04', count:  1 },                        // 주방장 보스 등장(2:30) — 보스 구간 파생 기준
  ...ALL_STAGES_110SEC_SMILING_TANKER_REINFORCEMENT_EVENTS,
  // ── 형태(formation) 버스트 — 배열 순서 = STAGE4_SPAWN_TELEGRAPHS 순서(60 → 108 → 120 → 168 → 184).
  { sec:  60, type: 'E03', count:  5, formation: 'ring' },     // 첫 완전 포위(러너)
  { sec: 108, type: 'E02', count:  4, formation: 'pincer' },   // 탱커 앞뒤 협공(피크 예열)
  { sec: 120, type: 'E05', count:  3, formation: 'ring' },     // 차저 포위(피크 정점, 보스 직전) — 2026-11-14: 1기를 E99로
  { sec: 120, type: 'E99', count:  1 },                        // 압력밥솥 첫 등장(죽은 자리 1.2초 뒤 r 1.4u 폭발). hp 70 = E05
  { sec: 168, type: 'E04', count:  2, formation: 'ring' },     // 원거리 포위 = "안전지대 소멸" 문자 그대로 — 2026-12-12 재조정: 4 → 2(포위 형태는 유지)
  { sec: 184, type: 'E02', count:  2, formation: 'pincer' },   // 보스 구간 덩치 앞뒤 벽 — 2026-12-12 재조정: 거대 E06×2(1,106 HP) → 탱커 E02×2(242 HP)
]

// ── Stage 5 「교무실 최종 돌파」(2026-11-08 스펙 Part B §5-1) ──────────────────────────────
// 1층 교무실: 책상 섬 12개가 레인 4개를 만든다. 보스 = B10 교감 좀비(150). 원거리 E04 발사 게이트 12초.
// 총 HP 사다리: 스1 3,710 × 1.3^4 = 10,596(±2%). 설계값 = 단발 5,305 + 보스구간 반복 672 + 전교 호출 702
//   + B10 3,241 + 교무회의 소집 최대 684 = 10,604(+0.07%). burstEvents.test.js가 단언한다.
//   2026-11-16 좀비 배치 총검토 뒤: 단발 5,321 → 총 10,620(+0.2%) — 아래 표 첫 주석.
// 공통 앵커 13개를 단발로 빠짐없이 쓴다. E04는 앵커당 ≤ 4(포화점 4.13기), 보스 구간(150~210)에는 0이다
//   — S5는 bossPressure 예외가 아니라 그 구간 E04는 발사하지 못하는 HP 낭비가 되기 때문.
// 2026-11-07 2차 10종 복습 3종(E70·E66·E65)은 스펙 표(1c085b2d 기준, 2차 10종 이전 작성) 위에 같은 hp 맞교환으로
//   보존했다: 24초 E03 1기 → E70(hp 10), 40초 E07 1기 → E66(hp 16), 150초 E01 1기 → E65(hp 8). 마릿수·총 HP 불변.
//   2026-11-16: E70 술래는 스6 운동장 216초로 옮겼다(#65). E66·E65 복습은 그대로.
// 형태 버스트 4행은 STAGE5_SPAWN_TELEGRAPHS 순서(60 → 108 → 120 → 184)와 1:1로 아래 블록에 모은다.
// 반복 descriptor는 맨 끝. 'stage5CallLane'(전교 호출 방송)은 지금 런타임이 일반 반복 증원처럼 무작위 링에
//   스폰한다 — 레인 양끝 펄스 스폰(SCHEDULE_STAGE5_CALL_LANE)은 2차 작업(§7)이 붙인다. HP·마릿수는 이미 확정이다.
export const STAGE5_BOSS_PHASE_REINFORCEMENT = 'stage5BossPhaseE01E07'
export const STAGE5_CALL_LANE_FORMATION = 'stage5CallLane'
export const STAGE5_CALL_LANE_REINFORCEMENT = 'stage5CallLane'
// 2026-12-12 스4~8 난이도 재조정(Terry 승인, final-spec.json perStage.stage5): 보스 구간(150~210초) 탄 몫을 줄인다 —
//   144초 E04 3 → 2 + E07 4 → 6(HP 동일), 150초 E51 행 삭제 + E01 3 → 4(HP 동일), B10 소집 E57·E51·E54 → E54·E86·E103(사수 3 → 1),
//   B10 3,241 → 2,001(base 965). 단발 81 → 82기, 단발 HP 5,321·반복 672·호출 702·오프닝 790은 그대로. 168초 E57은 남긴다(스5 유일 E57 행).
export const STAGE5_BURST_EVENTS = [
  // 2026-11-16 좀비 배치 총검토(Terry 승인, balanceqa 판정표 76건): 교무실 컨셉으로 모은다 — 교사 소품 E64 분필가루·E68 지구본을 더하고(스3 표에도 그대로 남는다),
  //   E84 영양사·E60 배수구(→ 스4), E58 줄넘기(→ 스3 184초), E70 술래·E55 강속구(→ 스6)를 내보낸다. 72초 거대는 184초로,
  //   24초 정예 사수 E57은 168초로 옮겨 첫 30초에 몰려 있던 투척 4기를 24 → 40초로 편다. 40초 E02 1기(추가 변경 A1)는
  //   S5 오프닝(60초 전)을 790으로 받쳐 S5 → S6 오프닝 비를 1.6배 이하로 묶는다. 총 HP 10,604 → 10,620(목표 10,596의 +0.2%).
  // 2026-11-16 3차(wave 3): 치프 E101 복사기는 40초 행(아래)으로 들어왔다.
  // 2026-11-17 3차 둘째 묶음: E102 회전의자는 예약 자리 144초(#70)에 들어왔다 — 144초 E07×5 중 1기와 같은 hp 16 맞교환(설계 "E07×5 중 1").
  // 0:05 오프닝 — E01 8 + 사수 2(12초부터 발사 = "레인이 곧 사선") + 부메랑자 첫 노출
  // 2026-11-14 블록 좀비: 스5는 사수가 이미 많아(한 웨이브 순환 사수 상한 4) 탄 없는 종(E86·E75)만 넣는다.
  { sec:   5, type: 'E01', count: 8 },
  { sec:   5, type: 'E04', count: 2 },
  { sec:   5, type: 'E48', count: 1 },                           // 부메랑자 첫 등장 — 2026-11-16 #61: 40 → 5초(첫 사수는 단순한 단발). hp 16
  // 0:24 러너로 이동 강제 + 근접 동작
  { sec:  24, type: 'E03', count: 3 },
  { sec:  24, type: 'E39', count: 1 },                           // 스2 복습: 선끝접기형 — 2026-11-16 #64: 40 → 24초
  // 0:40 속공 + 복습 + 사수 포화(투척 2 + 분필)
  { sec:  40, type: 'E07', count: 1 },
  { sec:  40, type: 'E66', count: 1 },                           // 2026-11-07 스1 복습: 플라나리아. hp 16 = E07 (E07 2 → 1 + 1)
  { sec:  40, type: 'E44', count: 1 },                           // 스4 복습: 발맞춤후퇴형
  { sec:  40, type: 'E04', count: 2 },                           // 2026-11-16 #63: 24 → 40초(첫 30초 투척 4기 몰림을 편다)
  { sec:  40, type: 'E64', count: 1 },                           // 2026-11-16 #32: 분필가루(머물면 아픈 가루 구름) — 스3 5초 행과 같은 종(스3 표에도 그대로 남는다). hp 8
  { sec:  40, type: 'E02', count: 1 },                           // 2026-11-16 추가 변경 A1: 30~60초 보강 + S5 → S6 오프닝 1.6배 한도. hp 70
  // 2026-11-16 3차(wave 3): 치프 E101 복사기(런마다 데뷔 1회, 실효 187). 잡몹 사다리 밖의 순증 — 기존 행을 깎지 않는다.
  // 앵커 = 40초: 봇 사망률이 이미 85~91%인 스테이지라 가장 가벼운 구간을 골랐다. 배치 총검토 뒤 30초 구간 HP(치프 제외)는
  // 0~30 397 · 30~60 393 · 60~90 572 · 90~120 1,135 · 120~150 1,309 — 예약 메모의 120초(#69)는 차저 포위 E05×4가 서는 정점 앵커다.
  // 60·72초는 E03×8 포위(복사 대상이 한꺼번에 몰린다)와 사수 3종 데뷔 + 73초 전교 호출이 겹친다. 40초 → 30~60초 393 → 580.
  { sec:  40, type: 'E101', count: 1 },                          // 복사기(치프) 첫 등장 — 10초마다 잡몹 1기 복사(동시 2), 근접 부채꼴 12
  // 1:00 물감뿌림(미술 교사) 첫 등장(같은 초 ring은 형태 블록)
  { sec:  60, type: 'E53', count: 1 },                           // 물감뿌림 첫 등장 — 2026-11-16 #66: 5 → 60초(첫 화면 사수 줄임). hp 10
  // 1:12 과학·음악 교사
  { sec:  72, type: 'E04', count: 1 },
  { sec:  72, type: 'E52', count: 1 },                           // 플라스크분열(과학 교사) 첫 등장. hp 32
  { sec:  72, type: 'E51', count: 1 },                           // 합창지휘(음악 교사). hp 8
  // 1:48 지구본(같은 초 pincer는 형태 블록)
  { sec: 108, type: 'E68', count: 1 },                           // 2026-11-16 #36: 지구본(둘레를 도는 지구본 3개) — 스3 60초 행과 같은 종(스3 표에도 그대로 남는다). hp 10
  ...ALL_STAGES_110SEC_SMILING_TANKER_REINFORCEMENT_EVENTS,
  // 2:24 보스 직전 원거리 벽(포화점 4) + 속공 + 확성기방송 첫 등장
  { sec: 144, type: 'E04', count: 2 },                           // 2026-11-14: 1기를 E103 커피 셔틀로. 2026-12-12 재조정: 3 → 2(사수 1기 = E07 2기, HP 동일)
  { sec: 144, type: 'E103', count: 1 },                           // 커피 셔틀 첫 등장(일반 좀비 1기 이동 ×1.35, 5초). hp 32 = E04
  { sec: 144, type: 'E07', count: 6 },                           // 2026-11-17: 5 → 4 + E102. 2026-12-12 재조정: 4 → 6(E04 66 = E07 33 × 2)
  { sec: 144, type: 'E102', count: 1 },                          // 회전의자 첫 등장(0.9초 회전 예고 → 활주 → 표류, 빨간 선 4.2u). hp 16 = E07
  { sec: 144, type: 'E54', count: 1 },                           // 확성기방송(방송 담당 교사) 첫 등장. hp 32
  // 2:30 교감 좀비 B10 등장 — 보스 구간 파생 기준
  { sec: 150, type: 'B10', count: 1 },
  { sec: 150, type: 'E01', count: 4 },                           // 2026-12-12 재조정: 3 → 4(아래 150초 E51 사수 행을 대신한다, 17 = 17 HP)
  { sec: 150, type: 'E86', count: 1 },                           // 2026-11-14 블록 좀비 장학사 첫 등장(도장 방패). hp 8 = E01 (4 → 3 + 1)
  { sec: 150, type: 'E65', count: 1 },                           // 2026-11-07 스2 복습: 시험감독. hp 8 = E01 (E01 5 → 4 + 1)
  { sec: 150, type: 'E37', count: 1 },                           // 스2 복습: 빗금엇갈림형. hp 8
  // 2026-12-12 재조정: 150초 E51(합창지휘, 사수) 행은 지웠다 — 보스 구간 탄 몫을 줄인다. E51은 72초 행이 남아 로스터·웨이브 표가 그대로다.
  // 2:48 근접 속공(보스 구간이라 E04는 쏘지 못한다) + 배구스파이크 복습 + 생활지도 정예
  { sec: 168, type: 'E07', count: 4 },
  { sec: 168, type: 'E75', count: 1 },                           // 2026-11-14 블록 좀비 로봇부 하트 첫 등장(왕복 돌진). hp 16 = E07 (5 → 4 + 1)
  { sec: 168, type: 'E50', count: 1 },                           // hp 16
  { sec: 168, type: 'E57', count: 1 },                           // 출석부 생활지도(스2 복습) — 2026-11-16 #62: 24 → 168초(B10이 같은 종을 소환하는 보스 뒤). hp 70
  // 3:04 거대(같은 초 pincer는 형태 블록)
  { sec: 184, type: 'E06', count: 1 },                           // 2026-11-16 #67: 72 → 184초(레인을 막는 거대를 보스 뒤로)
  // 3:36 탈출 스프린트 — 무거운 근접 3종 복습 + 포탈 이후라 발사 가능한 사수 1 + 커피 셔틀 복습
  { sec: 216, type: 'E40', count: 1 },                           // 스3 복습: 중심축비틀기형
  { sec: 216, type: 'E42', count: 1 },                           // 스3 복습: 반원발맞춤형
  { sec: 216, type: 'E43', count: 1 },                           // 스4 복습: 엇높이교차형
  { sec: 216, type: 'E04', count: 1 },
  { sec: 216, type: 'E103', count: 1 },                           // 2026-11-16 #71: 커피 셔틀 복습(정예 3종에 카페인). hp 32
  // ── 형태(formation) 버스트 — 배열 순서 = STAGE5_SPAWN_TELEGRAPHS 순서(60 → 108 → 120 → 184).
  { sec:  60, type: 'E03', count: 8, formation: 'ring' },      // 지각생 무리 첫 완전 포위
  { sec: 108, type: 'E02', count: 4, formation: 'pincer' },    // 레인 앞뒤 탱커 협공
  { sec: 120, type: 'E05', count: 4, formation: 'ring' },      // 차저 포위(피크 정점)
  { sec: 184, type: 'E05', count: 2, formation: 'pincer' },    // 레인 앞뒤 차저 협공(현관 막기)
  // ── 반복 descriptor(종료 exclusive) ──
  // 보스 구간 잡몹 유지: 160·180·200·220 4회. 220 tick은 포탈(210) 이후 첫 회(n=0)라 +10% 성장 대상.
  { sec: 160, endExclusiveSec: 240, repeatIntervalSec: 20, type: 'E01', count: 6, reinforcement: STAGE5_BOSS_PHASE_REINFORCEMENT },
  { sec: 160, endExclusiveSec: 240, repeatIntervalSec: 20, type: 'E07', count: 2, reinforcement: STAGE5_BOSS_PHASE_REINFORCEMENT },
  // 전교 호출 방송: 73·133·193 3회(10초 스트림이 공통 앵커와 겹치지 않는 유일한 60초 위상). 회당 E03 8 + E07 2.
  { sec:  73, endExclusiveSec: 240, repeatIntervalSec: 60, type: 'E03', count: 8, formation: STAGE5_CALL_LANE_FORMATION, reinforcement: STAGE5_CALL_LANE_REINFORCEMENT },
  { sec:  73, endExclusiveSec: 240, repeatIntervalSec: 60, type: 'E07', count: 2, formation: STAGE5_CALL_LANE_FORMATION, reinforcement: STAGE5_CALL_LANE_REINFORCEMENT },
]

export function getBurstEventsForStage(stageId) {
  if (EXPANSION_STAGES[stageId]) return EXPANSION_STAGES[stageId].events
  if (stageId === 'stage5') return STAGE5_BURST_EVENTS
  if (stageId === 'stage2') return STAGE2_BURST_EVENTS
  if (stageId === 'stage3') return STAGE3_BURST_EVENTS
  if (stageId === 'stage4') return STAGE4_BURST_EVENTS
  return BURST_EVENTS
}

// 모든 일반 좀비와 보스는 이 명시 이벤트 표에서만 발화한다.
// 랜덤 웨이브나 런 시작 시각 난수로 이벤트를 추가·치환하지 않는다.
export function getRuntimeBurstEventsForStage(stageId) {
  return getBurstEventsForStage(stageId)
}

// 보상 이벤트(코인 몬스터)는 한 마리도 못 놓으면 fired로 남기지 않고 다음 틱에 재시도한다.
// 동시 천장(150)이 보스 구간에 오래 차 있어도 이 창을 넘기면 포기해 무한 재시도를 막는다.
export const REWARD_BURST_RETRY_WINDOW_SEC = 30
export function shouldRetryRewardBurst(evt, placed, nowSec) {
  return Boolean(evt?.rewardEvent) && !placed && nowSec < evt.sec + REWARD_BURST_RETRY_WINDOW_SEC
}

// 실제 런타임 스폰 캐시만 코인 보너스 이벤트를 합친다. 기존 버스트 API의 배열 identity와
// 웨이브 HP 예산/앵커 계산 계약은 그대로 보존한다.
// 확장 스테이지(6~10)는 데이터의 bonusEvents가 정본이다(2026-11-08: 예전에는 이 필드를 런타임이 읽지 않고
// 공통 표만 붙였다). 값은 공통 표와 같은 90·180초 E08×1이라 스폰은 바뀌지 않는다. rewardEvent를 붙여
// 실패 시 재시도(shouldRetryRewardBurst) 대상이 되게 한다.
const expansionBonusEventCache = new Map()
function expansionBonusEvents(stageId) {
  const stage = EXPANSION_STAGES[stageId]
  if (!stage?.bonusEvents) return null
  let events = expansionBonusEventCache.get(stageId)
  if (!events) {
    events = Object.freeze(stage.bonusEvents.map((evt) => Object.freeze({
      sec: evt.sec, type: evt.type, count: evt.count ?? 1, ...(evt.type === 'E08' ? { rewardEvent: 'coinMonster' } : {}),
    })))
    expansionBonusEventCache.set(stageId, events)
  }
  return events
}

export function getRuntimeSpawnEventsForStage(stageId) {
  return [...getRuntimeBurstEventsForStage(stageId), ...(expansionBonusEvents(stageId) ?? COIN_MONSTER_RUNTIME_EVENTS)]
}

// 보스(B01/B02) 등장 시각 — 없으면 Infinity. 보스 구간 파생의 단일 소스.
export function getBossSpawnSec(stageId) {
  const bossSecs = getBurstEventsForStage(stageId)
    .filter((e) => isBossType(e.type))
    .map((e) => e.sec)
  return bossSecs.length > 0 ? Math.min(...bossSecs) : Infinity
}

// 웨이브 시작 시각이 보스 등장 이후면 보스 구간. (하드코딩 시간 없음 — 순수 파생)
export function isBossPhase(startSec, stageId) {
  return startSec >= getBossSpawnSec(stageId)
}
