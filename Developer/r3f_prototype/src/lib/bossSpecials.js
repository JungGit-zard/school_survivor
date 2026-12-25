// Stage 5~7 보스 특수기 업그레이드(2026-12-05 Terry 승인 계획) — 규칙·기하 정본. Level_Mini 소유. 순수 모듈(three/React/store 없음).
//
// 확장 공격 런타임(lib/expansionAttackRuntime.js)의 스냅샷 하나가 "여러 번 때리는 기술"이 되도록 하위 타격(s.hits)을 붙인다.
//   B10 교감  「결재 라인」     stamp_line  — 보스→플레이어 직선 위 도장 4개(반지름 1.0u, 간격 1.8u), 앞에서부터 0.25초 간격.
//   B05 교장  「끝나지 않는 훈화」 wave_rings — 바깥으로 퍼지는 음파 고리 3개(0.7초 간격, 3u/s, 폭 0.8u, 최대 8u), 고리마다 60° 틈.
//   B05 교장  「교가 제창 3절」  cross_seq   — 십자 3번(0.9초 간격, 기본 → 45° → 기본), 플레이어 자리에 잠금.
//   B11 원장  「레벨테스트 시험지」 test_grid — 플레이어 발밑 3×3 시험지(칸 1.6u), X 칸 4개(격노 5개)가 빨간 펜으로 터진다.
//   B11 원장  「학원 차량 호출」  van_lane    — 플레이어 Z를 지나는 가로 길(폭 2u) 노랑/검정 빗금 1.4초. 피해는 승합차(VillageBus.jsx)가 준다.
//   B12 상인회장「주판알 튕기기」 abacus_volley — 50° 부채꼴에 주판알 7발(알마다 지금 HP 8%), 1.0초 예고, 격노 0.5초 간격 2번(2026-12-06, Stage 8).
//   B12 상인회장「셔터 내리기」  shutter_wall  — 로사리와 탈출구 사이 가로 셔터 벽(한쪽 보도 2.4u 열림) 1.2초 노랑/검정 예고 → 6초 막음, 피해 0.
//
// 공통 규칙(계획 정본):
//   - 피해 = 지금 HP의 % (damageRatio). 기술 하나가 주는 피해 합은 시작 시 HP의 35%(BOSS_MOVE_MAX_HP_RATIO)를 넘지 않는다 → 혼자서는 절대 죽이지 않는다.
//   - 무적 프레임은 damagePlayer 기본 규칙 그대로(무적이면 그 타격은 무시된다). 조준은 예고 시작 순간에 잠긴다.
//   - 안전한 답이 늘 있다: 정적 기하는 expansionAttackSafety 탈출 인증, 움직이는 고리는 아래 certifyWaveRingsEscape(시뮬레이션 인증).
// 단위: 거리 = 월드 유닛(u), 1블록 = 4u. 시간 = ms. 각도 규약 = 확장 런타임과 같다(방향 (sin θ, cos θ), θ = atan2(x, z)).
import { isStageObjectSightBlocked } from '../components/StageObjects/stageObjectColliders.js'
import { planMarketShutter } from './marketShutter.js'

export const BOSS_MOVE_MAX_HP_RATIO = 0.35
export const BOSS_SPECIAL_PLAYER_RADIUS = 0.192
// 인증 시뮬레이션의 플레이어 속도: 실제 3u/s의 90%(여유).
export const BOSS_SPECIAL_CERT_SPEED = 2.7
export const BOSS_SPECIAL_KINDS = Object.freeze(['stamp_line', 'wave_rings', 'cross_seq', 'test_grid', 'van_lane', 'abacus_volley', 'shutter_wall'])

// ── 지금 HP 읽기 ───────────────────────────────────────────────────────────────────────────────
// 런타임 인자 a.playerHp가 있으면 그것, 없으면 등록된 읽기 함수(Enemies.jsx가 useGameStore로 등록한다).
// 런타임 → 스토어를 직접 import하면 순환(useGameStore → refs → enemySimulation → 런타임)이 생겨서 등록 방식을 쓴다.
let hpReader = null
export function setExpansionPlayerHpReader(fn) { hpReader = typeof fn === 'function' ? fn : null }
export function readExpansionPlayerHp(a) {
  if (Number.isFinite(a?.playerHp)) return a.playerHp
  try { const v = hpReader?.(); return Number.isFinite(v) ? v : NaN } catch { return NaN }
}

// 기술 시작(스냅샷 채택) 순간의 HP로 기술 피해 상한(35%)을 정한다.
export function armMoveHpBudget(s, hp) {
  if (Number.isFinite(hp) && hp > 0) s.moveHpBudget = hp * BOSS_MOVE_MAX_HP_RATIO
  s.dealtDamage = 0
  return s
}

// 타격 1회 피해. ratio가 없으면(고정 피해 패턴·해저드) s.damage 그대로. HP를 모르면 고정 폴백 s.damage.
export function resolveBossHitDamage(s, ratio, hp) {
  if (!(ratio > 0)) return s.damage > 0 ? s.damage : 0
  if (!(Number.isFinite(hp) && hp > 0)) return s.damage > 0 ? s.damage : 0
  if (!(s.moveHpBudget > 0)) s.moveHpBudget = hp * BOSS_MOVE_MAX_HP_RATIO
  const left = s.moveHpBudget - (s.dealtDamage ?? 0)
  const damage = Math.max(0, Math.min(hp * ratio, left, hp * BOSS_MOVE_MAX_HP_RATIO))
  s.dealtDamage = (s.dealtDamage ?? 0) + damage
  return damage
}

const wrapPi = (v) => { let t = (v + Math.PI) % (Math.PI * 2); if (t < 0) t += Math.PI * 2; return t - Math.PI }
const DEG = Math.PI / 180

// ── B10 결재 라인 ────────────────────────────────────────────────────────────────────────────────
// 도장 중심 = 보스 + 방향 × (first + k × 간격). first = max(간격, 플레이어 거리) → 플레이어는 늘 1번째 도장 밑에 있고,
// 뒤로 물러나면(3u/s) 2~4번째가 0.25초마다 1.8u씩 앞질러 따라온다(1.75초에 5.4u). 옆으로 비켜서야(직선에서 1.0 + 0.19u) 산다.
export function stampLineOffsets(p, distance, dirX, dirZ) {
  const spacing = p.stampSpacingUnits
  const first = Math.max(spacing, distance)
  return Array.from({ length: p.stampCount }, (_, k) => [dirX * (first + k * spacing), dirZ * (first + k * spacing)])
}
function applyStampLine(s, p, a) {
  const distance = Math.hypot(a.playerX - a.x, a.playerZ - a.z)
  s.originXZ = [a.x, a.z]
  s.shape = 'disks'
  s.rangeUnits = p.stampRadiusUnits
  s.diskOffsetsUnits = stampLineOffsets(p, distance, s.directionXZ[0], s.directionXZ[1])
  s.ignoresSightBlockers = true
  s.hits = s.diskOffsetsUnits.map((_, k) => ({ index: k, telegraphAtMs: 0, strikeAtMs: p.firstStrikeMs + k * p.stampIntervalMs, activeMs: p.stampActiveMs, ratio: p.damageRatio, sfx: k > 0 ? p.strikeSfx : null }))
  s.windupMs = p.firstStrikeMs
  s.activeMs = (p.stampCount - 1) * p.stampIntervalMs + p.stampActiveMs
  s.inkMarkMs = p.inkMarkMs
}

// ── B05 교가 제창 3절 ────────────────────────────────────────────────────────────────────────────
function applyCrossSequence(s, p) {
  s.shape = 'crosses'
  s.crossAnglesDeg = p.verseAnglesDeg.slice()
  s.hits = s.crossAnglesDeg.map((_, k) => ({ index: k, telegraphAtMs: k * p.verseIntervalMs, strikeAtMs: k * p.verseIntervalMs + p.windupMs, activeMs: p.activeMs, ratio: p.damageRatio, telegraphSfx: k > 0 ? p.verseSfx : null }))
  s.activeMs = (s.hits.length - 1) * p.verseIntervalMs + p.activeMs
}

// ── B11 레벨테스트 시험지 ────────────────────────────────────────────────────────────────────────
// 칸 번호 0~8 = 행 우선(행 −1·0·+1 = z, 열 −1·0·+1 = x). 4 = 가운데(플레이어 발밑).
export function testGridCellOffset(index, cell) { return [((index % 3) - 1) * cell, (Math.floor(index / 3) - 1) * cell] }
export function testGridVariant(p, enraged, castIndex, attempt) {
  const list = enraged ? p.enragedXCellSets : p.xCellSets
  return list[(castIndex + attempt) % list.length]
}
function applyTestGrid(s, p, a, ctx) {
  const xCells = testGridVariant(p, ctx.enraged, ctx.castIndex, ctx.attempt)
  s.originXZ = [a.playerX, a.playerZ]
  s.shape = 'cells'
  s.gridCellUnits = p.cellUnits
  s.gridXCells = xCells.slice()
  s.cellOffsetsUnits = xCells.map((i) => testGridCellOffset(i, p.cellUnits))
  s.ignoresSightBlockers = true
  s.windupMs = ctx.enraged ? p.enragedWindupMs : p.windupMs
  s.hits = [{ index: 0, telegraphAtMs: 0, strikeAtMs: s.windupMs, activeMs: p.activeMs, ratio: p.damageRatio, sfx: p.strikeSfx }]
}

// ── B11 학원 차량 호출 ───────────────────────────────────────────────────────────────────────────
// 길 중심 z = 플레이어 z(맵 안으로 끼움). 방향은 호출마다 번갈아(짝수 = +x 쪽으로).
export function vanLaneZ(p, playerZ, halfZ) {
  const half = p.laneWidthUnits / 2
  return Math.max(-halfZ + half, Math.min(halfZ - half, playerZ))
}
function applyVanLane(s, p, a, ctx) {
  const z = vanLaneZ(p, a.playerZ, ctx.halfZ)
  s.originXZ = [0, z]
  s.shape = 'lane'
  s.yaw = Math.PI / 2
  s.rangeUnits = ctx.halfX + 2
  s.widthUnits = p.laneWidthUnits
  s.ignoresSightBlockers = true
  s.vanLaneZ = z
  s.vanDirection = ctx.castIndex % 2 === 0 ? 1 : -1
  s.damage = 0
  s.hits = []
}

// ── B05 끝나지 않는 훈화 ─────────────────────────────────────────────────────────────────────────
export function waveRingEmitMs(s, k) { return s.windupMs + k * s.ringIntervalMs }
export function waveRingTravelMs(s) { return ((s.ringMaxRadiusUnits - s.ringStartRadiusUnits) / s.ringSpeedUnitsPerSec) * 1000 }
// 고리 k의 바깥 반지름(ms 시각 t). 아직 안 나왔거나 다 퍼졌으면 NaN.
export function waveRingOuterRadius(s, k, t) {
  const since = t - waveRingEmitMs(s, k)
  if (since < 0 || since > waveRingTravelMs(s)) return NaN
  return s.ringStartRadiusUnits + (s.ringSpeedUnitsPerSec * since) / 1000
}
export function waveRingGapCenter(s, k) { return s.ringGap0Rad + k * s.ringGapStepRad }
// 고리 k 띠 안인가(틈 밖). 몸 반지름 pad만큼 넓혀 잰다(띠 두께·틈 양쪽 모두).
export function waveRingContains(s, k, t, x, z, pad = BOSS_SPECIAL_PLAYER_RADIUS) {
  const outer = waveRingOuterRadius(s, k, t)
  if (!Number.isFinite(outer)) return false
  const dx = x - s.originXZ[0]
  const dz = z - s.originXZ[1]
  const d = Math.hypot(dx, dz)
  const inner = Math.max(0, outer - s.ringWidthUnits)
  if (d < inner - pad || d > outer + pad) return false
  if (d <= pad) return true
  const halfGap = s.ringGapRad / 2 - Math.asin(Math.min(1, pad / d))
  if (halfGap <= 0) return true
  return Math.abs(wrapPi(Math.atan2(dx, dz) - waveRingGapCenter(s, k))) > halfGap
}
export function waveRingsContainAt(s, t, x, z, pad) {
  for (let k = 0; k < s.ringCount; k += 1) if (waveRingContains(s, k, t, x, z, pad)) return true
  return false
}
// 첫 틈 위치 후보(플레이어 방향 기준 오프셋, 도). 회차마다 회전 방향이 번갈아 바뀐다. 인증에 실패하면 다음 후보.
export const WAVE_RING_GAP_OFFSETS_DEG = Object.freeze([40, -40, 20, -20, 0, 60])
function applyWaveRings(s, p, a, ctx) {
  s.originXZ = [a.x, a.z]
  s.shape = 'wave_rings'
  s.rangeUnits = p.ringMaxRadiusUnits
  s.ignoresSightBlockers = true
  s.ringCount = p.ringCount
  s.ringIntervalMs = p.ringIntervalMs
  s.ringSpeedUnitsPerSec = p.ringSpeedUnitsPerSec
  s.ringWidthUnits = p.ringWidthUnits
  s.ringStartRadiusUnits = p.ringStartRadiusUnits
  s.ringMaxRadiusUnits = p.ringMaxRadiusUnits
  s.ringGapRad = p.gapDeg * DEG
  const spin = ctx.castIndex % 2 === 0 ? 1 : -1
  s.ringGapStepRad = spin * p.gapStepDeg * DEG
  const toPlayer = Math.atan2(a.playerX - a.x, a.playerZ - a.z)
  const offsets = WAVE_RING_GAP_OFFSETS_DEG
  s.ringGap0Rad = toPlayer + spin * offsets[ctx.attempt % offsets.length] * DEG
  s.windupMs = p.arrowLeadMs
  const travel = waveRingTravelMs(s)
  s.hits = Array.from({ length: p.ringCount }, (_, k) => ({ index: k, telegraphAtMs: 0, strikeAtMs: p.arrowLeadMs + k * p.ringIntervalMs, activeMs: travel, ratio: p.damageRatio, sfx: p.ringSfx, ring: k }))
  s.activeMs = (p.ringCount - 1) * p.ringIntervalMs + travel
}

// ── B12 주판알 튕기기(Stage 8) ───────────────────────────────────────────────────────────────────
// 보스 → 로사리 방향(예고 시작에 잠금)을 가운데로 50° 부채꼴, 알 beadCount(7)개가 같은 간격(50/6 = 8.33°)의 직선으로 날아간다.
// 바닥 예고 = 직선마다 폭 2 × 알 반지름(0.3u)의 빨간 띠(sourceIndex = 직선 번호), 맞음 = 그 띠 안 + 지금 알이 지나는 자리(아래 abacusBeadAlongHit).
// 알은 1.0초 예고 뒤 한쪽 끝부터 50ms 간격으로 튕겨져 12u/s로 6u를 간다(0.5초). 회차마다 튕기는 순서가 반대로 바뀐다.
// 직선 사이 틈: 거리 d에서 이웃 직선 간격 = d × sin 8.33° ≈ 0.145d. 몸(0.192)이 두 알(0.15) 사이에 들어가려면 0.145d > 2 × 0.342 → d > 4.72u.
// 즉 4.7u~6u 띠에서는 알 사이에 서서 피할 수 있고, 그보다 가까우면 부채꼴 밖(옆 또는 6u 밖)으로 나가야 한다(1.0초 × 3u/s = 3u로 늘 닿는다).
// 격노(HP 30% 이하): 같은 직선으로 0.5초 뒤 한 번 더(두 번째 줄도 같은 순서). 기술 하나 합은 시작 HP의 35% 상한(resolveBossHitDamage).
export const ABACUS_HIT_LOOKBACK_MS = 50
export function abacusRayAnglesRad(p, yaw) {
  const n = p.beadCount
  const spread = p.angleDeg * DEG
  const step = n > 1 ? spread / (n - 1) : 0
  return Array.from({ length: n }, (_, k) => yaw - spread / 2 + k * step)
}
export function abacusBeadFlightMs(p) { return (p.rangeUnits / p.beadSpeedUnitsPerSec) * 1000 }
// 알이 노점·시계탑·진열대에 막히기 전까지 갈 수 있는 길이(알 반지름만큼 부풀린 사선 검사, 이분 탐색 20번 ≈ 6u / 10⁶).
// 직선이 가늘어(0.3u) 가시 영역 삼각형으로 자르면 조각이 1,000개를 넘어 탈출 인증 예산(다각형 20만 번)을 다 쓴다 — 그래서 직선마다 길이만 줄인다.
export function abacusRayClearLength(ox, oz, angle, range, obstacles, pad) {
  if (!obstacles?.length) return range
  const sx = Math.sin(angle)
  const cz = Math.cos(angle)
  const from = { x: ox, z: oz }
  const blocked = (d) => isStageObjectSightBlocked(from, { x: ox + sx * d, z: oz + cz * d }, obstacles, pad)
  if (!blocked(range)) return range
  let lo = 0
  let hi = range
  for (let i = 0; i < 20; i += 1) { const mid = (lo + hi) / 2; if (blocked(mid)) hi = mid; else lo = mid }
  return lo
}
function applyAbacusVolley(s, p, a, ctx) {
  s.originXZ = [a.x, a.z]
  s.shape = 'rays'
  s.rangeUnits = p.rangeUnits
  s.beadRadiusUnits = p.beadRadiusUnits
  s.widthUnits = p.beadRadiusUnits * 2
  s.beadSpeedUnitsPerSec = p.beadSpeedUnitsPerSec
  s.rayAnglesRad = abacusRayAnglesRad(p, Math.atan2(s.directionXZ[0], s.directionXZ[1]))
  // 막힘은 직선 길이로 이미 반영했다 — 안전 기하는 가시 영역으로 다시 자르지 않는다(맵 경계로만 자른다).
  s.rayLengthsUnits = s.rayAnglesRad.map((angle) => abacusRayClearLength(a.x, a.z, angle, p.rangeUnits, ctx.obstacles, p.beadRadiusUnits))
  s.ignoresSightBlockers = true
  const flight = abacusBeadFlightMs(p)
  const n = p.beadCount
  const volleys = ctx.enraged ? Math.max(1, p.enragedVolleys ?? 1) : 1
  const reverse = (ctx.castIndex ?? 0) % 2 === 1
  s.beadFlightMs = flight
  s.volleys = volleys
  s.hits = []
  for (let v = 0; v < volleys; v += 1) {
    for (let k = 0; k < n; k += 1) {
      const order = reverse ? n - 1 - k : k
      // 소리: 줄마다 처음 나가는 알(order 0)에만 strikeSfx 「따다다닥」(음원 안에 7발 50ms 박이 들어 있다) — 7발이어도 한 번, 격노 두 줄이면 두 번.
      s.hits.push({ index: k, volley: v, telegraphAtMs: v * p.volleyIntervalMs, strikeAtMs: p.windupMs + v * p.volleyIntervalMs + order * p.beadStaggerMs, activeMs: flight, ratio: p.damageRatio, sfx: order === 0 ? p.strikeSfx ?? null : null })
    }
  }
  s.activeMs = (volleys - 1) * p.volleyIntervalMs + (n - 1) * p.beadStaggerMs + flight
}
// 알 h가 시각 t에 원점에서 떨어진 거리(직선 위). 튕기기 전 0, 끝까지 가면 rangeUnits.
export function abacusBeadAlong(s, h, t) {
  const d = ((t - h.strikeAtMs) / 1000) * s.beadSpeedUnitsPerSec
  const end = s.rayLengthsUnits?.[h.index] ?? s.rangeUnits
  return d < 0 ? 0 : d > end ? end : d
}
// 직선 방향 성분만 본다: 몸이 지금 알이 지난 구간(지난 50ms ~ 지금) ± (알 반지름 + 몸) 안에 있는가. 옆 방향은 띠 다각형이 본다.
export function abacusBeadAlongHit(s, h, t, x, z, pad = BOSS_SPECIAL_PLAYER_RADIUS) {
  const angle = s.rayAnglesRad[h.index]
  const along = (x - s.originXZ[0]) * Math.sin(angle) + (z - s.originXZ[1]) * Math.cos(angle)
  const head = abacusBeadAlong(s, h, t)
  const tail = abacusBeadAlong(s, h, t - ABACUS_HIT_LOOKBACK_MS)
  if (tail >= (s.rayLengthsUnits?.[h.index] ?? s.rangeUnits)) return false // 노점에 막힌 직선: 알은 그 면에 닿는 순간 사라졌다
  const r = s.beadRadiusUnits + pad
  return along >= tail - r && along <= head + r
}

// ── B12 셔터 내리기(Stage 8) ─────────────────────────────────────────────────────────────────────
// 자리 = lib/marketShutter.js planMarketShutter(예고 시작에 잠금). 피해 0 — 벽은 내려친 순간(active 시작) 런타임이 세운다.
// 자리를 못 찾으면 shape 없이 돌아가 안전 기하가 비고, 런타임 게이트(marketBossGate)가 미리 그 회차를 건너뛴다.
function applyShutterWall(s, p, a, ctx) {
  const plan = planMarketShutter(p, { stageId: ctx.stageId, playerX: a.playerX, playerZ: a.playerZ, bossX: a.x, bossZ: a.z, castIndex: ctx.castIndex, obstacles: ctx.obstacles })
  s.damage = 0
  s.hits = []
  if (!plan) { s.shape = 'none'; return }
  s.originXZ = [0, plan.z]
  s.shape = 'shutter'
  s.shutterPlan = plan
  s.shutterZ = plan.z
  s.shutterThicknessUnits = plan.thicknessUnits
  s.shutterPiecesUnits = plan.pieces
  s.ignoresSightBlockers = true
}

// 스냅샷에 특수기 기하·하위 타격을 붙인다. ctx = { enraged, castIndex, attempt, halfX, halfZ, stageId, obstacles }.
export function applyBossSpecial(s, p, a, ctx) {
  s.special = p.special
  s.damageRatio = p.damageRatio
  s.standAfterMs = p.standAfterMs ?? 0
  switch (p.special) {
    case 'stamp_line': applyStampLine(s, p, a); break
    case 'cross_seq': applyCrossSequence(s, p); break
    case 'test_grid': applyTestGrid(s, p, a, ctx); break
    case 'van_lane': applyVanLane(s, p, a, ctx); break
    case 'wave_rings': applyWaveRings(s, p, a, ctx); break
    case 'abacus_volley': applyAbacusVolley(s, p, a, ctx); break
    case 'shutter_wall': applyShutterWall(s, p, a, ctx); break
    default: return null
  }
  return s
}

// 하위 타격 h가 (x, z)의 몸을 맞히는가. t = 스냅샷 경과 ms. 정적 기하는 안전 다각형의 sourceIndex 조각을 쓴다.
export function bossSpecialHitContains(s, h, t, x, z, polygonContains) {
  if (s.special === 'wave_rings') return waveRingContains(s, h.ring, t, x, z)
  if (s.special === 'abacus_volley' && !abacusBeadAlongHit(s, h, t, x, z)) return false
  const polys = s.safetyPolygons
  if (!polys) return false
  const all = s.special === 'test_grid'
  for (const poly of polys) if ((all || (poly.sourceIndex ?? 0) === h.index) && polygonContains(poly, x, z, BOSS_SPECIAL_PLAYER_RADIUS)) return true
  return false
}

// ── 움직이는 고리 탈출 인증(시뮬레이션) ──────────────────────────────────────────────────────────
// 정적 탈출 인증(expansionAttackSafety)은 퍼지는 고리를 다루지 못한다. 대신 플레이어 몸(반지름 0.19 + 여유 0.1u)을 실제 속도의 90%(2.7u/s)로
// 50ms마다 움직이는 간단한 조종기 몇 개를 돌려, 고리 셋 중 어느 것에도 닿지 않는 경로가 하나라도 있으면 통과다.
//   gap@R  : 반지름 R(지금 거리 / 절반 / 2u)에서 "다음에 올 고리의 틈" 쪽으로 걸어간다.
//   out    : 보스 반대쪽으로 최대 반지름 밖(8 + 0.8 + 여유)까지 달아난다(맵 경계에 막히면 실패).
//   stay   : 가만히 있어도 안전한가.
// 맵 경계·장애물(몸 0.136u) 안에서만 움직인다. 다른 경고가 떠 있으면(회복 제외) 통과시키지 않는다(그 판엔 미룬다).
const CERT_STEP_MS = 50
const CERT_PAD = BOSS_SPECIAL_PLAYER_RADIUS + 0.1
function nextRingFor(s, t, d) {
  for (let k = 0; k < s.ringCount; k += 1) {
    const outer = waveRingOuterRadius(s, k, t)
    if (Number.isNaN(outer) && t < waveRingEmitMs(s, k)) return k
    if (Number.isFinite(outer) && outer - s.ringWidthUnits <= d + CERT_PAD) return k
  }
  return -1
}
function simulateRingStrategy(s, start, strategy, ctx) {
  const [ox, oz] = s.originXZ
  let x = start[0]
  let z = start[1]
  const endMs = waveRingEmitMs(s, s.ringCount - 1) + waveRingTravelMs(s)
  const stepMax = (BOSS_SPECIAL_CERT_SPEED * CERT_STEP_MS) / 1000
  const limX = ctx.halfX - BOSS_SPECIAL_PLAYER_RADIUS
  const limZ = ctx.halfZ - BOSS_SPECIAL_PLAYER_RADIUS
  const obstacles = ctx.obstacles ?? []
  for (let t = 0; t <= endMs + CERT_STEP_MS; t += CERT_STEP_MS) {
    if (waveRingsContainAt(s, t, x, z, CERT_PAD)) return false
    let tx = x
    let tz = z
    const d = Math.hypot(x - ox, z - oz)
    if (strategy.kind === 'out') {
      const ux = d > 1e-6 ? (x - ox) / d : 0
      const uz = d > 1e-6 ? (z - oz) / d : 1
      const r = s.ringMaxRadiusUnits + s.ringWidthUnits + 0.6
      tx = ox + ux * r; tz = oz + uz * r
    } else if (strategy.kind === 'gap') {
      const k = nextRingFor(s, t, d)
      if (k >= 0) {
        const g = waveRingGapCenter(s, k)
        const r = strategy.radius(d)
        tx = ox + Math.sin(g) * r; tz = oz + Math.cos(g) * r
      }
    }
    const dx = tx - x
    const dz = tz - z
    const len = Math.hypot(dx, dz)
    if (len > 1e-9) {
      const k = Math.min(1, stepMax / len)
      let nx = x + dx * k
      let nz = z + dz * k
      nx = Math.max(-limX, Math.min(limX, nx))
      nz = Math.max(-limZ, Math.min(limZ, nz))
      if (obstacles.length && isStageObjectSightBlocked({ x, z }, { x: nx, z: nz }, obstacles, 0.136)) return false
      x = nx; z = nz
    }
  }
  return true
}
export function waveRingStrategies(d0) {
  return [
    { id: 'stay', kind: 'stay' },
    { id: 'gap@d', kind: 'gap', radius: () => Math.max(1.2, d0) },
    { id: 'gap@half', kind: 'gap', radius: () => Math.max(1.2, d0 / 2) },
    { id: 'gap@2', kind: 'gap', radius: () => 2 },
    { id: 'out', kind: 'out' },
  ]
}
export function certifyWaveRingsEscape(s, a, ctx, others = []) {
  for (const other of others) if (other && other !== s && other.phase !== 'recovery') return null
  const px = a.playerX
  const pz = a.playerZ
  if (!Number.isFinite(px + pz)) return null
  if (Math.abs(px) > ctx.halfX || Math.abs(pz) > ctx.halfZ) return null
  const d0 = Math.hypot(px - s.originXZ[0], pz - s.originXZ[1])
  for (const strategy of waveRingStrategies(d0)) {
    if (simulateRingStrategy(s, [px, pz], strategy, ctx)) return { fromXZ: [px, pz], strategy: strategy.id, gap0Rad: s.ringGap0Rad, simulated: true }
  }
  return null
}

// 패턴 고르기: hpRatioMin(초과일 때만)·hpRatioMax(이하일 때만)로 거른 목록에서 patternIndex 순서대로. 필드가 없는 보스는 예전과 같다.
export function eligibleBossPatterns(patterns, hpRatio) {
  const list = patterns.filter((p) => !(Number.isFinite(p.hpRatioMin) && !(hpRatio > p.hpRatioMin)) && !(Number.isFinite(p.hpRatioMax) && !(hpRatio <= p.hpRatioMax)))
  return list.length && list.length !== patterns.length ? list : patterns
}
