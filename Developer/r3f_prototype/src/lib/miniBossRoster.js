// Stage 5 B10 「교감 좀비」 / Stage 6 B05 「교장 선생님 좀비」 Kenney Mini 보스 몸 표 (Terry 2026-11-21 "둘 다 안 A"). threemini.
//
// 그림만 바꾼다. HP·속도·크기(ENEMY_STATS.scale)·접촉 거리·공격 시간/범위·소환은 이 표를 읽지 않는다
// (lib/stage5ViceBoss.js, lib/expansionContent.js 그대로).
//
// 몸: assets/models/kenney_mini/mini_zombies_kenney.glb 안에 이미 있는 Kenney Mini Characters(CC0) 몸을 쓴다
//   B10 = male-a(동그란 안경 남자), B05 = male-d(정장 + 빨간 넥타이). GLB는 다시 굽지 않는다(바이트 동일).
// 색: Mini 좀비와 같은 UV 칸 옮기기. 새 색 칸을 만들지 않고 GLB에 이미 구운 MINI_PALETTE_SLOTS만 쓴다.
// 소품: lib/miniBossProps.data.js(Blender 빌드에서 뽑은 원본 절차 소품, 파트 지오메트리에 합침 → 드로콜 0 추가).
// 얼굴: 절차적 SDF 셰이더(E07 표준). Kenney 눈·입 조각은 피부색 칸으로 지운다.
// 미리보기·비교: Developer/agent_room/boss_remodel_20261121/ (안 B 보관 포함).
import { B05_POSE_PROP_SHAPES } from './miniBossProps.data.js'
// B11 공격 포즈 소품(서류가방 뚜껑 열림) 데이터 — 소품 상자 파일과 같은 곳에 둔다(lib/villageBossProps.js, 가져오기 없는 순수 데이터).
import { VILLAGE_BOSS_POSE_PROPS } from './villageBossProps.js'

// 보스 비율: 머리는 그대로 두고 몸통·팔·다리를 키운다(굽기가 아니라 런타임 1회 빌드 때 적용).
const BOSS_PART_SCALE = Object.freeze({
  B10: Object.freeze({ torso: [1.3, 1.25, 1.25], armL: [1.2, 1.2, 1.2], armR: [1.2, 1.2, 1.2], legL: [1.2, 1.35, 1.2], legR: [1.2, 1.35, 1.2] }),
  B05: Object.freeze({ torso: [1.35, 1.25, 1.3], armL: [1.2, 1.2, 1.2], armR: [1.2, 1.2, 1.2], legL: [1.25, 1.35, 1.25], legR: [1.25, 1.35, 1.25] }),
  // Stage 7 B11(2026-11-29 임시, levelmini): B05와 같은 몸 비율.
  B11: Object.freeze({ torso: [1.35, 1.25, 1.3], armL: [1.2, 1.2, 1.2], armR: [1.2, 1.2, 1.2], legL: [1.25, 1.35, 1.25], legR: [1.25, 1.35, 1.25] }),
  // Stage 8 B12 상인회장(2026-12-05 단계 C): 배불뚝이 — 몸통을 옆·앞으로 더 키운다(머리는 그대로).
  B12: Object.freeze({ torso: [1.55, 1.25, 1.5], armL: [1.25, 1.2, 1.25], armR: [1.25, 1.2, 1.25], legL: [1.3, 1.3, 1.3], legR: [1.3, 1.3, 1.3] }),
})

// 포즈 = 팔·몸통의 추가 회전(three XYZ, 라디안). 팔은 이미 쉬는 자세(MINI_ARM_REST_TILT)로 내려 둔 상태 기준이다.
// 값은 Blender 미리보기(스크립트 scripts/mini_boss/)와 같은 숫자다.
// B12 주판알 예고 자세(아래 MINI_BOSS_POSES.B12.abacusChest = .warn). 값은 Kenney male-e 피벗 + B12 몸통 비율로 잰 숫자다.
// 2026-12-13 QA(threemini): MiniBossMesh는 팔의 x·z 회전만 쓴다(y는 쉬는 자세 0 그대로) — 예전 값(왼팔 y −1.6 · z 1.1)은 y가 빠져
// 주판이 몸 옆으로 뻗고, 오른손(x −1.45 · z 0.75)이 얼굴 앞을 가렸다. 지금 값(보스 모델 좌표, fit 적용, 카메라 쪽을 볼 때): 왼손 ≈ (0.41, 0.00, 0.63)에서
// 주판 왼쪽 레일을 쥐어 주판 가운데가 배 앞 (0.12, 0.00, 0.63) · 턱 아래에 오고, 오른손 ≈ (−0.27, −0.21, 0.54)이 주판 오른쪽 끝 아래를 받친다
// (오른팔 앞부분이 화면에서 턱선 아래에 머문다 — 얼굴이 가려지지 않는다).
// 주판 면 기울기(카메라 쪽 40°)는 lib/marketBossProps.js B12_ABACUS_FRAME이 이 자세에 맞춰 정한다.
const B12_ABACUS_CHEST_POSE = Object.freeze({ armL: [-1.06, 0, -0.21], armR: [-0.72, 0, 0.42], torso: [-0.06, 0, 0] })

export const MINI_BOSS_POSES = Object.freeze({
  B10: Object.freeze({
    // 평상: 도장을 앞으로 내려 들고 걷는다(Mini는 머리가 커서 어깨에 메면 도장이 머리에 가려진다. 땅에 닿지 않게 앞으로 0.8).
    normal: Object.freeze({ armL: [-0.55, 0, 0], armR: [-0.8, 0, -0.15], torso: [0.04, 0, 0] }),
    // b10_p1 결재 도장 windup: 도장을 머리 위로.
    warn: Object.freeze({ armL: [-0.7, 0, 0], armR: [3.25, 0, 0.75], torso: [-0.12, 0, 0] }),
    // b10_p2 출석부 휘두르기 windup: 출석부를 뒤로 젖힌다.
    ledger: Object.freeze({ armL: [1.25, 0, -0.35], armR: [-0.8, 0, -0.15], torso: [0.08, 0, 0] }),
    // 교무회의 소집·격노 전환 정지: 두 팔 앞으로, 탁상 종.
    stun: Object.freeze({ armL: [-1.35, 0, 0.5], armR: [-1.05, 0, -0.5], torso: [0.18, 0, 0] }),
  }),
  B05: Object.freeze({
    // 평상: 손마이크를 입가에.
    normal: Object.freeze({ armL: [0.35, 0, 0], armR: [-1.2217, 0, 0.1], torso: [0, 0, 0] }),
    // 훈화 고리·교가 제창 windup(게임은 두 공격 모두 'warn'을 준다): 마이크 + 왼팔 들어 지휘.
    warn: Object.freeze({ armL: [-2.6, 0, -0.6], armR: [-1.2217, 0, 0.1], torso: [0, 0, 0] }),
    // 'charge'(현재 B05에는 오지 않음 — 들어오면 마이크에 몸을 기울인 자세).
    lean: Object.freeze({ armL: [-0.4, 0, 0], armR: [-1.2217, 0, 0.1], torso: [0, 0, 0] }),
    // 격노 전환·정지: 두 팔 위 + 호루라기.
    stun: Object.freeze({ armL: [-2.9, 0, -0.5], armR: [-2.9, 0, 0.5], torso: [0, 0, 0] }),
    // 교가 제창(b05_p2) 몸 연출(Terry 2026-11-22 "공격순간 보스의 몸 움직임을 좀 넣어"): 지휘 마지막 큰 박자.
    // chantWindup = 타격 직전 최대 준비(두 팔 머리 위로 더 젖히고 몸을 뒤로), chantStrike = 타격 순간(두 팔 앞아래로 내려치며 몸 숙임).
    // 두 팔을 V자로 바깥·앞으로 벌린다. 팔은 쉬는 기울기(ARM_TILT)가 먼저 걸려 있어, 들어 올릴 때 왼팔 z가 +면 바깥, −면 머리 뒤 안쪽이다
    // (기존 warn 왼팔 z −0.6이 Mini 큰 머리 뒤로 숨던 이유). Blender 미리보기로 확인(F:/ezs-work/backup/boss7_ult_20261122/).
    chantWindup: Object.freeze({ armL: [-2.5, 0, 0.55], armR: [-2.4, 0, -0.55], torso: [-0.2, 0, 0] }),
    chantStrike: Object.freeze({ armL: [-0.45, 0, -0.2], armR: [-0.6, 0, 0.15], torso: [0.34, 0, 0] }),
  }),
  // Stage 7 B11 학원 원장(임시 포즈 — threemini가 다듬는다). 왼손 = 서류 가방, 오른손 = 전단지를 뿌리는 손.
  B11: Object.freeze({
    // 가방은 B10 출석부처럼 앞으로 조금 들어(왼팔 −0.55) 땅에 끌리지 않게 한다.
    normal: Object.freeze({ armL: [-0.55, 0, 0], armR: [-0.35, 0, 0], torso: [0.03, 0, 0] }),
    // 전단지 폭풍 windup: 오른팔을 뒤로 크게 젖혀 뿌릴 준비, 몸을 살짝 뒤로.
    warn: Object.freeze({ armL: [-0.55, 0, 0], armR: [-2.7, 0, 0.5], torso: [-0.12, 0, 0] }),
    lean: Object.freeze({ armL: [-0.55, 0, 0], armR: [-1.2, 0, 0], torso: [0.15, 0, 0] }),
    // 격노 전환·보충수업 호출: 두 팔 위(가방도 함께 든다).
    stun: Object.freeze({ armL: [-2.6, 0, 0.4], armR: [-2.6, 0, -0.4], torso: [0, 0, 0] }),
  }),
  // Stage 8 B12 상인회장(2026-12-05 단계 C). 왼손 = 주판, 오른손 = 주판알을 튕기는 손(정지 포즈 때 확성기).
  // 지금 게임이 쓰는 공격은 부채꼴 두 줄(b12_p1·b12_p2 「주판알 튕기기」) — 예고 'warn' = 주판을 가슴 앞에 세우고 오른손 검지로 겨눔,
  // 'charge' = 튕긴 직후(오른팔을 부채꼴 쪽으로 쭉 뻗음). 'stun' = 떨이 손님 호출·격노 전환(확성기를 입에 대고 왼팔 번쩍).
  // 아래 shutterPull·shutterSlam·summonCall은 다음 작업(셔터 벽·주판알 7개 탄·호출 전용 예고)이 쓸 자리다 — patternPose 표로 연결한다.
  B12: Object.freeze({
    normal: Object.freeze({ armL: [-0.95, 0, 0.12], armR: [-0.3, 0, 0], torso: [0.02, 0, 0] }),
    // 주판알 예고(2026-12-13 보스 공격 소품 plan_v2 W4, QA 수정): 주판을 배 앞 · 턱 아래로 두 손에 들고 알 면을 카메라 쪽으로 40° 기울인다
    // (위 B12_ABACUS_CHEST_POSE 주석). 'warn'은 같은 자세 객체다(패턴 없는 'warn' 폴백도 같다 — 테스트가 동일성을 본다).
    abacusChest: B12_ABACUS_CHEST_POSE,
    warn: B12_ABACUS_CHEST_POSE,
    lean: Object.freeze({ armL: [-1.3, 0, 0.25], armR: [-1.75, 0, -0.35], torso: [0.16, 0, 0] }),
    stun: Object.freeze({ armL: [-2.75, 0, -0.45], armR: [-1.55, 0, 0.65], torso: [-0.05, 0, 0] }),
    // ── 다음 패턴 자리(아직 게임 데이터에 없는 패턴 id — 들어오면 바로 이 자세를 쓴다) ──
    // 셔터 내리기 예고: 두 손을 머리 위로 뻗어 셔터 손잡이를 잡는다 → 내리기: 두 팔을 아래로 확 당기며 몸을 숙인다.
    shutterPull: Object.freeze({ armL: [-3.05, 0, -0.25], armR: [-3.05, 0, 0.25], torso: [-0.15, 0, 0] }),
    shutterSlam: Object.freeze({ armL: [-0.55, 0, -0.2], armR: [-0.55, 0, 0.2], torso: [0.4, 0, 0] }),
    // 떨이 손님 호출 예고(전용 예고가 생기면): 확성기를 입에, 왼손은 뒤로 손짓.
    summonCall: Object.freeze({ armL: [0.6, 0, -0.5], armR: [-1.55, 0, 0.65], torso: [-0.1, 0, 0] }),
  }),
})

// B12 패턴 id → 예고('warn')·실행('charge') 자세 이름. 지금 데이터의 두 부채꼴은 주판 자세, 나머지는 다음 작업의 자리다.
export const B12_PATTERN_POSES = Object.freeze({
  // 주판알 튕기기 예고 = 주판을 가슴 가운데 앞으로 든다(abacusChest — 'warn'과 같은 객체).
  b12_p1: Object.freeze({ warn: 'abacusChest', charge: 'lean' }),
  b12_p2: Object.freeze({ warn: 'abacusChest', charge: 'lean' }),
  b12_shutter: Object.freeze({ warn: 'shutterPull', charge: 'shutterSlam' }),
  b12_summon: Object.freeze({ warn: 'summonCall', charge: 'summonCall' }),
})

// ── 공격 포즈 소품(2026-12-13 보스 공격 소품, plan_v2 — W3·W4가 채운다) ─────────────────────────────────────
// 항목 = { part, name, slot, position, index, patternIds, phases } — 소품 data(lib/miniBossProps.data.js)와 같은 삼각형 형식
// (position = 파트 최종 좌표 Float 배열, index = 삼각형 인덱스, slot = MINI_PALETTE 칸)에 보일 조건을 더한다.
//   patternIds: 지금 공격 패턴 id(attackStateRef.posePatternId ?? snapshot.patternId)가 이 목록에 있을 때만 보인다.
//   phases: 지금 공격 스냅샷 phase('windup'|'active'|'recovery')가 이 목록에 있을 때만 보인다(빈 배열/생략 = 모든 phase).
// MiniBossMesh가 마운트 때 파트 그룹의 마지막 자식으로 따로 숨긴 그룹을 만든다(기존 Studio 숫자 경로 그대로, 타이틀 calmFace면 늘 숨김).
// 지금은 자리만 있다(빈 배열 = 장면 트리 변화 없음).
export const MINI_BOSS_POSE_PROPS = Object.freeze({
  // B05(W3): 훈화 고리(b05_p1) 예고·고리 동안 손마이크에 방풍 스펀지 — 마이크를 입에 대고 말한다. 교가 제창(b05_p2) 예고·타격 동안 왼손 지휘봉.
  B05: Object.freeze([
    Object.freeze({ ...B05_POSE_PROP_SHAPES.micWindscreen, name: 'micWindscreen', patternIds: Object.freeze(['b05_p1']), phases: Object.freeze(['windup', 'active']) }),
    Object.freeze({ ...B05_POSE_PROP_SHAPES.conductorBaton, name: 'conductorBaton', patternIds: Object.freeze(['b05_p2']), phases: Object.freeze(['windup', 'active']) }),
    Object.freeze({ ...B05_POSE_PROP_SHAPES.batonGrip, name: 'batonGrip', patternIds: Object.freeze(['b05_p2']), phases: Object.freeze(['windup', 'active']) }),
  ]),
  // B11 전단지 폭풍(b11_p1) 예고·실행: 서류가방 뚜껑이 열리고 전단지가 비죽 나온다(lib/villageBossProps.js VILLAGE_BOSS_POSE_PROPS).
  B11: VILLAGE_BOSS_POSE_PROPS.B11,
  // B12 주판알: 따로 붙일 소품 없음 — 늘 든 주판(lib/marketBossProps.js)을 abacusChest 자세로 가슴 앞에 든다(B12_PATTERN_POSES).
  B12: Object.freeze([]),
})
const NO_POSE_PROPS = Object.freeze([])
export function getMiniBossPoseProps(type) { return MINI_BOSS_POSE_PROPS[type] ?? NO_POSE_PROPS }
/** 포즈 소품이 지금 보일지(할당 없음). patternId·phase는 지금 공격 상태(없으면 null → 숨김). */
export function isMiniBossPosePropVisible(prop, patternId, phase) {
  if (!patternId || !prop.patternIds.includes(patternId)) return false
  return prop.phases.length === 0 || prop.phases.includes(phase)
}

// ── Stage 6 B05 「교가 제창」(b05_p2) 타격 몸 연출 곡선 ─────────────────────────────────────────────
// 그림만이다. 입력은 게임이 이미 가진 공격 스냅샷의 elapsedMs/windupMs/activeMs(읽기 전용) — 타이밍·피해·범위는 바꾸지 않는다.
// 타격 순간 = elapsedMs === windupMs(피해 판정이 active로 들어가는 바로 그 시각). strike 곡선은 이 순간 정확히 1(최대)이다.
//   준비(anticipation): windup 35% 지점부터 타격 lead 직전까지 0→1로 부드럽게 — 팔을 더 치켜들고 몸을 뒤로 젖힌다.
//   내려치기(strike): 타격 strikeLeadMs 전부터 가속(제곱)해 타격 순간 1, 이후 strikeDecayMs 동안 부드럽게 0(기울기 0에서 출발 → 잠깐 머문다).
//   가중(weight): windup 첫 blendInMs 동안 0→1(평소 자세에서 이어받기), 감쇠가 끝나면 0(평소 자세로 돌려주기).
// 스쿼시: 준비 때 위로 늘이고(stretch), 타격 때 아래로 눌린다(squash). 발바닥 높이는 MiniBossModel이 그대로 붙인다.
export const B05_CHANT_STRIKE = Object.freeze({
  patternId: 'b05_p2',
  blendInMs: 220,
  anticipationStart: 0.35,
  strikeLeadMs: 110,
  strikeDecayMs: 760,
  stretchY: 0.05,
  stretchXZ: -0.03,
  squashY: -0.11,
  squashXZ: 0.07,
})
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth01 = (v) => { const t = clamp01(v); return t * t * (3 - 2 * t) }

/** 곡선 값만(0~1): anticipation, strike, weight. 타격 뒤 감쇠(strikeDecayMs)가 active 350ms를 덮으므로 activeMs는 받지 않는다. out을 넘기면 그 객체를 채운다(프레임마다 새 객체를 만들지 않는다). */
export function b05ChantStrikeCurve(elapsedMs, windupMs, out = { anticipation: 0, strike: 0, weight: 0 }) {
  const C = B05_CHANT_STRIKE
  out.anticipation = 0; out.strike = 0; out.weight = 0
  if (!Number.isFinite(elapsedMs) || !(windupMs > 0) || elapsedMs < 0) return out
  const impact = windupMs
  const lead = Math.min(C.strikeLeadMs, windupMs * 0.25)
  if (elapsedMs >= impact + C.strikeDecayMs) return out
  out.weight = elapsedMs < impact ? smooth01(elapsedMs / Math.min(C.blendInMs, windupMs * 0.3)) : 1
  const anticStart = windupMs * C.anticipationStart
  out.anticipation = elapsedMs < impact ? smooth01((elapsedMs - anticStart) / Math.max(1, impact - lead - anticStart)) : 1
  if (elapsedMs < impact - lead) out.strike = 0
  else if (elapsedMs < impact) { const u = (elapsedMs - (impact - lead)) / lead; out.strike = u * u }
  else out.strike = 1 - smooth01((elapsedMs - impact) / C.strikeDecayMs)
  return out
}

const lerp = (a, b, t) => a + (b - a) * t
const B05_CHANT_POSE_KEYS = Object.freeze(['armL', 'armR', 'torso'])
/**
 * 곡선 → 절대 자세(팔·몸통 회전 + 스쿼시). 타격 전: (warn + 준비) → strike 보간, 타격 후: normal ← strike 보간.
 * out = { weight, armL:[3], armR:[3], torso:[3], scaleY, scaleXZ } 를 채운다. MiniBossModel이 lerp(부드럽게 따라가는 평소 자세, 이 자세, weight).
 */
export function b05ChantStrikePose(elapsedMs, windupMs, out = createB05ChantStrikePose()) {
  const c = b05ChantStrikeCurve(elapsedMs, windupMs, out.curve)
  const P = MINI_BOSS_POSES.B05, C = B05_CHANT_STRIKE
  const before = elapsedMs < windupMs
  for (let k = 0; k < B05_CHANT_POSE_KEYS.length; k += 1) {
    const key = B05_CHANT_POSE_KEYS[k]
    for (let i = 0; i < 3; i += 1) {
      const from = before ? lerp(P.warn[key][i], P.chantWindup[key][i], c.anticipation) : P.normal[key][i]
      out[key][i] = lerp(from, P.chantStrike[key][i], c.strike)
    }
  }
  const stretch = before ? c.anticipation * (1 - c.strike) : 0
  out.scaleY = 1 + C.stretchY * stretch + C.squashY * c.strike
  out.scaleXZ = 1 + C.stretchXZ * stretch + C.squashXZ * c.strike
  out.weight = c.weight
  return out
}
export function createB05ChantStrikePose() {
  return { weight: 0, armL: [0, 0, 0], armR: [0, 0, 0], torso: [0, 0, 0], scaleY: 1, scaleXZ: 1, curve: { anticipation: 0, strike: 0, weight: 0 } }
}

/** b05ChantVersePose가 채우는 객체: 자세 + verse(지금 절) + quiver(준비가 꽉 찬 떨림 세기 0~1, 타격 전만) + next(교차용 내부 버퍼). */
export function createB05ChantVersePose() {
  return { ...createB05ChantStrikePose(), verse: -1, quiver: 0, next: createB05ChantStrikePose() }
}
const chantQuiver = (pose, beforeImpact) => (beforeImpact ? pose.curve.anticipation * (1 - pose.curve.strike) : 0)
/**
 * 교가 제창 3절 모두 다운비트(plan_v2 B05: 1400/2300/3200ms = 규칙 hits[k].strikeAtMs). 곡선(B05_CHANT_STRIKE)은 그대로 두고 시각만 절 기준으로 넘긴다.
 * 지금 절 k = hits 중 elapsedMs < strikeAtMs + strikeDecayMs인 첫 절(모두 지났으면 마지막 절). 절 시각 = elapsedMs − telegraphAtMs, 절 windup = strikeAtMs − telegraphAtMs
 * → 정점(strike 1·가장 깊은 눌림)이 그 절 피해 시작 시각과 정확히 같다.
 * 절이 넘어갈 때 튀지 않게: 앞 절 타격 뒤 감쇠(strikeAtMs ~ +strikeDecayMs) 동안 다음 절 자세 쪽으로 smooth 교차한다(내려친 팔이 다음 박자 준비로 다시 올라간다).
 * 교차가 끝나는 순간 다음 절 자세 그대로라서 절 전환이 연속이다. hits가 없으면 첫 절만(elapsedMs, windupMs). 프레임마다 새 객체를 만들지 않는다.
 */
export function b05ChantVersePose(elapsedMs, windupMs, hits, out = createB05ChantVersePose()) {
  if (!Array.isArray(hits) || hits.length === 0 || !Number.isFinite(elapsedMs)) {
    b05ChantStrikePose(elapsedMs, windupMs, out)
    out.verse = 0
    out.quiver = chantQuiver(out, elapsedMs < windupMs)
    return out
  }
  const D = B05_CHANT_STRIKE.strikeDecayMs
  let k = 0
  while (k < hits.length - 1 && !(elapsedMs < hits[k].strikeAtMs + D)) k += 1
  const h = hits[k]
  const local = elapsedMs - h.telegraphAtMs
  const w = h.strikeAtMs - h.telegraphAtMs
  b05ChantStrikePose(local, w, out)
  out.verse = k
  out.quiver = chantQuiver(out, local < w)
  const n = k + 1 < hits.length ? hits[k + 1] : null
  if (!n || elapsedMs <= h.strikeAtMs) return out
  const f = smooth01((elapsedMs - h.strikeAtMs) / D)
  if (f <= 0) return out
  const nx = out.next
  const nLocal = elapsedMs - n.telegraphAtMs
  const nW = n.strikeAtMs - n.telegraphAtMs
  b05ChantStrikePose(nLocal, nW, nx)
  for (let j = 0; j < B05_CHANT_POSE_KEYS.length; j += 1) {
    const key = B05_CHANT_POSE_KEYS[j]
    for (let i = 0; i < 3; i += 1) out[key][i] = lerp(out[key][i], nx[key][i], f)
  }
  out.scaleY = lerp(out.scaleY, nx.scaleY, f)
  out.scaleXZ = lerp(out.scaleXZ, nx.scaleXZ, f)
  out.weight = lerp(out.weight, nx.weight, f)
  out.quiver = lerp(out.quiver, chantQuiver(nx, nLocal < nW), f)
  out.curve.anticipation = lerp(out.curve.anticipation, nx.curve.anticipation, f)
  out.curve.strike = lerp(out.curve.strike, nx.curve.strike, f)
  out.curve.weight = lerp(out.curve.weight, nx.curve.weight, f)
  return out
}

export const MINI_BOSS_VISUALS = Object.freeze({
  B10: Object.freeze({
    id: 'B10',
    studioItemId: 'zombie-b10',
    body: 'male-a',
    skin: 'zPale',
    skinParts: Object.freeze(['head', 'torso', 'armL', 'armR']),
    eye: 'zPale',
    // 셔츠 → 흰 소매, 안경테 → 검정, 머리카락 → 피부(벗어진 정수리), 바지 → 차콜, 신발 → 갈색, 입 조각 지움
    recolor: Object.freeze({ r2c9: 'white', r3c5: 'shadowBlack', r3c7: 'zPale', r1c1: 'suitCharcoal', r3c1: 'apronBrown', mouth: 'zPale' }),
    // 몸통 셔츠 칸 → 남색 조끼, 허리 → 검정 벨트, 다리의 피부 칸(양말) → 차콜
    partRecolor: Object.freeze({
      torso: Object.freeze({ r2c1: 'shadowBlack', r2c9: 'conductorNavy' }),
      legL: Object.freeze({ r2c3: 'suitCharcoal' }),
      legR: Object.freeze({ r2c3: 'suitCharcoal' }),
    }),
    splits: Object.freeze([]),
    partScale: BOSS_PART_SCALE.B10,
    face: 'tired',
    // Kenney 단위 → 기존 B10 메시 단위(EnemyVisual 그룹 0.888 안). 키를 기존 보스(약 1.86 월드)와 같게.
    fit: 2.6158,
    // 기존 B10 메시의 발바닥 높이(신발 밑창 −0.835). 새 몸 발바닥을 같은 높이에 둔다 → 땅 접지 그대로.
    legacyFootY: -0.835,
    poseFor(animPhase) {
      if (animPhase === 'warn' || animPhase === 'special') return MINI_BOSS_POSES.B10.warn
      if (animPhase === 'charge') return MINI_BOSS_POSES.B10.ledger
      if (animPhase === 'stun') return MINI_BOSS_POSES.B10.stun
      return MINI_BOSS_POSES.B10.normal
    },
  }),
  B05: Object.freeze({
    id: 'B05',
    studioItemId: 'zombie-b05',
    body: 'male-d',
    skin: 'zPale',
    skinParts: null,
    eye: 'zPale',
    // 정장 → 차콜, 넥타이 → 빨강, 입 조각 지움
    recolor: Object.freeze({ r3c7: 'suitCharcoal', r2c15: 'teamRed', mouth: 'zPale' }),
    partRecolor: Object.freeze({ torso: Object.freeze({ r3c15: 'white' }) }),
    // 머리카락 칸(r2c1)을 삼각형 높이로 나눈다: 정수리·앞머리 윗부분 = 피부(대머리), 옆·뒤 = 흰머리.
    // 기준은 모델 좌표(Kenney 단위, 머리 상자 y 0.343~0.661).
    splits: Object.freeze([
      Object.freeze({ part: 'head', cell: 'r2c1', when: Object.freeze([Object.freeze({ minY: 0.6 }), Object.freeze({ minY: 0.5, minZ: 0.1 })]), then: 'zPale', otherwise: 'white' }),
    ]),
    partScale: BOSS_PART_SCALE.B05,
    face: 'stern',
    fit: 2.2359,
    legacyFootY: -0.665,
    poseFor(animPhase) {
      if (animPhase === 'warn' || animPhase === 'special') return MINI_BOSS_POSES.B05.warn
      if (animPhase === 'charge') return MINI_BOSS_POSES.B05.lean
      if (animPhase === 'stun') return MINI_BOSS_POSES.B05.stun
      return MINI_BOSS_POSES.B05.normal
    },
  }),
  // Stage 7 B11 「학원 원장 좀비」(2026-11-29 임시 몸, levelmini — threemini가 다듬는다). B05와 같은 male-d 몸이지만
  // 남색 정장 + 노란 넥타이 + 머리카락 그대로(대머리 아님) + 각진 안경·노란 학원 배지·서류 가방(lib/villageBossProps.js)으로 구별한다.
  // B05 = 차콜 정장 + 빨간 넥타이 + 대머리 + 마이크.
  B11: Object.freeze({
    id: 'B11',
    studioItemId: 'zombie-b11',
    body: 'male-d',
    skin: 'zPale',
    skinParts: null,
    eye: 'zPale',
    recolor: Object.freeze({ r3c7: 'conductorNavy', r2c15: 'capYellow', mouth: 'zPale' }),
    partRecolor: Object.freeze({ torso: Object.freeze({ r3c15: 'white' }) }),
    splits: Object.freeze([]),
    partScale: BOSS_PART_SCALE.B11,
    face: 'stern',
    fit: 2.2359,
    legacyFootY: -0.665,
    poseFor(animPhase) {
      if (animPhase === 'warn' || animPhase === 'special') return MINI_BOSS_POSES.B11.warn
      if (animPhase === 'charge') return MINI_BOSS_POSES.B11.lean
      if (animPhase === 'stun') return MINI_BOSS_POSES.B11.stun
      return MINI_BOSS_POSES.B11.normal
    },
  }),
  // Stage 8 B12 「상인회장 좀비」(2026-12-05 단계 C, 기획 §8 — 지금까지는 B11 열쇠를 빌린 기본 리그였다). male-e 몸(안경):
  // 겨자색 재킷 · 흰 셔츠 · 고동색 바지 · 금테 안경 + 중절모 · 빨간 번영회 어깨띠와 금 휘장 · 큰 주판 · 금 시계줄(lib/marketBossProps.js).
  // 배불뚝이 몸 비율. 얼굴 = 'merchant'(실눈 웃음 + 금니). B05·B11 정장 보스(차콜/남색)와 색·모자·소품으로 한눈에 갈린다.
  B12: Object.freeze({
    id: 'B12',
    studioItemId: 'zombie-b12',
    body: 'male-e',
    skin: 'zOlive',
    skinParts: null,
    eye: 'zOlive',
    // 흰 가운(r3c15) → 겨자색 재킷, 안경테(r3c5) → 금색, 머리카락(r2c3) → 검정(모자 아래 옆머리), 바지·신발 칸, 입 조각 지움
    recolor: Object.freeze({ r3c15: 'bagMustard', r3c5: 'conductorGold', r2c3: 'shadowBlack', r3c1: 'white', r3c7: 'coffeeDark', r3c3: 'coffeeDark', mouth: 'zOlive' }),
    // 다리의 가운 자락(r3c15)은 바지색으로
    partRecolor: Object.freeze({
      legL: Object.freeze({ r3c15: 'coffeeDark', r3c1: 'coffeeDark' }),
      legR: Object.freeze({ r3c15: 'coffeeDark', r3c1: 'coffeeDark' }),
      head: Object.freeze({ r3c15: 'conductorGold' }),
    }),
    splits: Object.freeze([]),
    partScale: BOSS_PART_SCALE.B12,
    face: 'merchant',
    fit: 2.2359,
    legacyFootY: -0.665,
    poseFor(animPhase, patternId) {
      const P = MINI_BOSS_POSES.B12
      const byPattern = patternId ? B12_PATTERN_POSES[patternId] : null
      if (animPhase === 'warn' || animPhase === 'special') return P[byPattern?.warn ?? 'warn']
      if (animPhase === 'charge') return P[byPattern?.charge ?? 'lean']
      if (animPhase === 'stun') return P.stun
      return P.normal
    },
  }),
})

export const MINI_BOSS_TYPES = Object.freeze(Object.keys(MINI_BOSS_VISUALS))
export function isMiniBossType(type) { return Object.hasOwn(MINI_BOSS_VISUALS, type) }
export function getMiniBossVisual(type) { return MINI_BOSS_VISUALS[type] ?? null }

// 삼각형 하나의 새 칸(없으면 null). 우선순위: 높이 나누기 > 파트별 > 공통 > 피부 > 눈 — Blender 빌드와 같다.
export function miniBossCellTarget(visual, part, cell, centroid, skinCell) {
  for (const s of visual.splits) {
    if (s.part !== part || s.cell !== cell) continue
    const hit = s.when.some((c) => (c.minY === undefined || centroid[1] > c.minY) && (c.minZ === undefined || centroid[2] > c.minZ))
    return hit ? s.then : s.otherwise
  }
  const partMap = visual.partRecolor[part]
  if (partMap && partMap[cell]) return partMap[cell]
  if (visual.recolor[cell]) return visual.recolor[cell]
  if (skinCell && cell === skinCell && (!visual.skinParts || visual.skinParts.includes(part))) return visual.skin
  if (cell === 'eye') return visual.eye
  return null
}
