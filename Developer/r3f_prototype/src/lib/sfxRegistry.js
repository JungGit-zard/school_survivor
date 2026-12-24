// SFX 레지스트리. 모든 사운드 ID → 파일 경로 매핑 + Howler 인스턴스 지연 생성.
// 로드 실패는 짧은 backoff 후 다음 이벤트에서 재시도한다 (게임 진행은 막지 않음).
// 에셋 준비 전에도 코드는 정상 동작한다.

import { Howl, Howler } from 'howler'
import './sharedAudioContext.js' // 폰이 멈춘 소리 엔진을 탭·화면 복귀 때 다시 깨운다(공용 한 곳)
import { getSfxVolumeScale, onAudioVolumesChange } from './audioSettings.js'
import {
  getFirebaseStudioRuntimeDataset,
  setFirebaseStudioRuntimeDataset,
} from './studioRuntimeState.js'
import { ZOMBIE_DEATH_SFX_IDS } from './enemyDeathSfx.js'

// ── 사운드 맵 ────────────────────────────────────────────────────────────────
// 파일 위치: public/sfx/<category>/<id>.mp3
export const SOUND_MAP = {
  // ── 무기 발사음 (18 ID) ────────────────────────────────────────────────────
  pencilFire:     '/sfx/weapons/pencilFire.ogg',
  rulerFire:      '/sfx/weapons/rulerFire.ogg',
  boxCutterFire:  '/sfx/weapons/boxCutterFire.ogg',
  tumblerFire:    '/sfx/weapons/tumblerFire.ogg',
  bellFire:       '/sfx/weapons/bellFire.ogg',
  flaskFire:      '/sfx/weapons/flaskFire.ogg',
  onigiriFire:    '/sfx/weapons/onigiriFire.ogg',
  stunGunFire:    '/sfx/weapons/stunGunFire.ogg',
  missileFire:    '/sfx/weapons/missileFire.ogg',
  starlinkFire:   '/sfx/weapons/starlinkFire.ogg',
  starlinkFall:   '/sfx/weapons/starlinkFall.ogg',
  starlinkExplosion: '/sfx/weapons/starlinkExplosion.ogg',
  compassFire:    '/sfx/weapons/compassFire.ogg',
  umbrellaFire:   '/sfx/weapons/umbrellaFire.ogg',
  eraserFire:     '/sfx/weapons/eraserFire.ogg',
  chibikoFire:    '/sfx/weapons/chibikoFire.ogg',
  sharkFire:      '/sfx/weapons/sharkFire.ogg',
  lanternFire:    '/sfx/weapons/lanternFire.ogg',

  // ── 바이키티 커터칼 (3 ID) ─────────────────────────────────────────────────
  // 8단 래칫 → 파단 → 날 교체 루프. Fire는 로직이 단수별 rate로 피치를 올린다.
  bikittyCutterFire:   '/sfx/weapons/bikittyCutterFire.ogg',
  bikittyCutterSnap:   '/sfx/weapons/bikittyCutterSnap.ogg',
  bikittyCutterReload: '/sfx/weapons/bikittyCutterReload.ogg',

  // ── 선긋기 (3 ID) ──────────────────────────────────────────────────────────
  // 긋기 → 선을 가로지른 적이 잘림 → 2초 뒤 선 소멸. 반응형이 아니라 선점형 함정이라
  // 세 소리가 무기 하나의 '상태 전이'를 알린다.
  lineDrawSlash:  '/sfx/weapons/lineDrawSlash.ogg',
  lineDrawCross:  '/sfx/weapons/lineDrawCross.ogg',
  lineDrawExpire: '/sfx/weapons/lineDrawExpire.ogg',

  // ── 무기 타격음 (15 hit ID + 2 tick aliases) ───────────────────────────────
  pencilHit:      '/sfx/weapons/pencilHit.ogg',
  rulerHit:       '/sfx/weapons/rulerHit.ogg',
  boxCutterHit:   '/sfx/weapons/boxCutterHit.ogg',
  tumblerHit:     '/sfx/weapons/tumblerHit.ogg',
  bellHit:        '/sfx/weapons/bellHit.ogg',
  flaskHit:       '/sfx/weapons/flaskHit.ogg',
  onigiriHit:     '/sfx/weapons/onigiriHit.ogg',
  stunGunHit:     '/sfx/weapons/stunGunHit.ogg',
  missileHit:     '/sfx/weapons/missileHit.ogg',
  starlinkHit:    '/sfx/weapons/starlinkHit.ogg',
  compassHit:     '/sfx/weapons/compassHit.ogg',
  compassQuack:   '/sfx/weapons/compassQuack.ogg',
  umbrellaHit:    '/sfx/weapons/umbrellaHit.ogg',
  eraserHit:      '/sfx/weapons/eraserHit.ogg',
  chibikoHit:     '/sfx/weapons/chibikoHit.ogg',
  sharkHit:       '/sfx/weapons/sharkHit.ogg',
  flaskTick:      '/sfx/weapons/flaskTick.ogg',
  lanternTick:    '/sfx/weapons/lanternTick.ogg',

  // ── 플레이어 ─────────────────────────────────────────────────────────────────
  playerHit:      '/sfx/player/playerHit.ogg',
  playerDeath:    '/sfx/player/playerDeath.ogg',
  playerHeal:     '/sfx/player/playerHeal.ogg',
  playerStep:     '/sfx/player/playerStep.ogg',

  // ── 적 등장/공격 그로울 ───────────────────────────────────────────────────────
  zombieGroan:        '/sfx/enemies/zombieGroan.ogg',
  zombieSpawn:        '/sfx/enemies/zombieSpawn.ogg',
  zombieTankGroan:    '/sfx/enemies/zombieTankGroan.ogg',
  zombieRunnerScreech:'/sfx/enemies/zombieRunnerScreech.ogg',
  zombieRangedShoot:  '/sfx/enemies/zombieRangedShoot.ogg',
  zombieChargeRoar:   '/sfx/enemies/zombieChargeRoar.ogg',
  zombieGiantThud:    '/sfx/enemies/zombieGiantThud.ogg',
  bossRoar:           '/sfx/enemies/bossRoar.ogg',
  matildaSpawn:       '/sfx/enemies/matildaSpawn.ogg',
  matildaDash:        '/sfx/enemies/matildaDash.ogg',
  matildaLaugh:       '/sfx/enemies/matildaLaugh.ogg',

  // ── 적 사망음 ────────────────────────────────────────────────────────────────
  // 좀비 사망 발성 5종. 노이즈 버스트가 아니라 포먼트가 들리는 "음성"이다.
  // 2026-12-12 Terry 「그 죽는 음성이 재미있으니까 그런 스타일로 전부 교체해」: 슬테라 코스트런 좀비 사망음과 같은
  // 톱니파 → 3포먼트 밴드패스 모음 미끄럼 + 피치 하강 + 비브라토 + 꼬리 가르랑으로 절차 합성했고
  // 생성기는 scripts/generate_zombie_death_voices.mjs 하나뿐이다(시드 고정 = 재현 가능).
  // Terry correction: 타입별 고정 배정 금지. 일반 좀비 죽음 행동 포인트에서 5종을 랜덤 풀로 섞는다.
  // 버스 판(lib/busRampageAudio.js)도 같은 5종을 낸다.
  zombieDeathGrunt:   '/sfx/enemies/zombieDeathGrunt.ogg',   // "블레"
  zombieDeathHeavy:   '/sfx/enemies/zombieDeathHeavy.ogg',   // "우어억"+가르랑
  zombieDeathShriek:  '/sfx/enemies/zombieDeathShriek.ogg',  // "과아"(가장 높고 짧다)
  zombieDeathGurgle:  '/sfx/enemies/zombieDeathGurgle.ogg',  // "우르르륵"(가르랑 위주)
  zombieDeathBellow:  '/sfx/enemies/zombieDeathBellow.ogg',  // "오오우"(가장 길다)
  bossDeath:          '/sfx/enemies/bossDeath.ogg',
  matildaDeath:       '/sfx/enemies/matildaDeath.ogg',
  dogeDeath:          '/sfx/enemies/dogeDeath.ogg',
  dogeEscape:         '/sfx/enemies/dogeEscape.ogg',
  dogeYelp:           '/sfx/enemies/dogeYelp.ogg',
  inuconBite:         '/sfx/enemies/inuconBite.ogg',
  inuconBark:         '/sfx/enemies/inuconBark.ogg',   // 주인공 대신 피해(대리 피격 = 가드) "멍!멍!" — CC0 강아지 녹음, generate_inucon_bark.mjs
  inuconHeal:         '/sfx/enemies/inuconHeal.ogg',

  // ── 보스 패턴·이동 (2026-11-08) ─────────────────────────────────────────────
  // B10 교감 좀비 패턴 3종(lib/stage5ViceBoss.js B10_SFX)과 B03 셔틀런 착지 '쿵'.
  // 전부 scripts/generate_sfx.mjs 자체 합성.
  b10StampSlam:       '/sfx/enemies/b10StampSlam.ogg',    // 결재 도장 active 진입
  b11BusCall:         '/sfx/enemies/b11BusCall.ogg',      // B11 학원 원장 로비 쇼타임 '차량 호출!' 손종 + '빵빵' 0.75s
  b10LedgerSwing:     '/sfx/enemies/b10LedgerSwing.ogg',  // 출석부 휘두르기 active 진입
  b10MeetingBell:     '/sfx/enemies/b10MeetingBell.ogg',  // 교무회의 소집 정지 시작
  b03ShuttleStomp:    '/sfx/enemies/b03ShuttleStomp.ogg', // 셔틀런 홉 착지마다 1회
  // 보스 필살기 업그레이드 16종(2026-12-05 soundmini). 전부 scripts/generate_sfx.mjs 자체 합성, 사람 목소리 없음.
  b01ChalkScreech:    '/sfx/enemies/b01ChalkScreech.ogg',     // B01 분필 끼익 — 삼각자 휘두르기 예고 0.3s
  b01RulerWhack:      '/sfx/enemies/b01RulerWhack.ogg',       // B01 나무 자 딱! 0.16s
  b01CompassSweep:    '/sfx/enemies/b01CompassSweep.ogg',     // B01 컴퍼스 원 긁기 슥— 0.8s
  b01CompassThunk:    '/sfx/enemies/b01CompassThunk.ogg',     // B01 컴퍼스 바닥 꽂기 탁 0.18s
  b02PageFlip:        '/sfx/enemies/b02PageFlip.ogg',         // B02 출석부 들기 펄럭 0.22s
  b02BookSlam:        '/sfx/enemies/b02BookSlam.ogg',         // B02 출석부 쾅(3타는 rate 낮춰 재사용) 0.45s
  b02RollCallBeep:    '/sfx/enemies/b02RollCallBeep.ogg',     // B02 호명 삑삑삐 3음 0.38s
  b03Whistle:         '/sfx/enemies/b03Whistle.ogg',          // B03 체육 호루라기 삐익(S6 relayWhistle과 다른 음) 0.5s
  b03DodgeballThrow:  '/sfx/enemies/b03DodgeballThrow.ogg',   // B03 피구공 휙-뽕 0.6s
  b04PanSizzle:       '/sfx/enemies/b04PanSizzle.ogg',        // B04 기름 치익 예고 0.6s
  b04PanBang:         '/sfx/enemies/b04PanBang.ogg',          // B04 프라이팬 탕! 0.5s
  b05WaveHum:         '/sfx/enemies/b05WaveHum.ogg',          // B05 마이크 훈화 파동 웅(파동당 1회, micFeedback과 별개) 0.45s
  b11VanHorn:         '/sfx/enemies/b11VanHorn.ogg',          // B11 학원 승합차 빵 + 통과 쉬익 0.85s
  b11GradingScratch:  '/sfx/enemies/b11GradingScratch.ogg',   // B11 빨간펜 채점 슥슥 0.3s
  b11RedPenPop:       '/sfx/enemies/b11RedPenPop.ogg',        // B11 빨간펜 뽁 터짐 0.22s
  b12MegaphoneCall:   '/sfx/enemies/b12MegaphoneCall.ogg',    // B12 확성기 떨이요 칩튠 근사(목소리 없음, Stage 8) 0.6s

  // ── 신규 좀비 행동·사망 개그 (21 ID, 2026-11-14) ─────────────────────────────
  // 배정(종별 피치 포함)·간격·거리 감쇠 정본은 lib/enemyAbilitySfx.js. 전부 scripts/generate_sfx.mjs 자체 합성.
  // /enemies/ 경로라 'combat' 클래스 = 전투 보이스 상한(6, 사망 발성 예약 2) 안에서만 울린다.
  gagWindup:          '/sfx/enemies/gagWindup.ogg',          // 용수철 '뾰잉' 예고
  gagSwoosh:          '/sfx/enemies/gagSwoosh.ogg',          // 돌진·휘두르기 '휙'
  gagSneakerSqueak:   '/sfx/enemies/gagSneakerSqueak.ogg',   // 운동화 '끽'
  gagWahWah:          '/sfx/enemies/gagWahWah.ogg',          // 슬픈 트롬본(근접 신규 사망 개그)
  gagToss:            '/sfx/enemies/gagToss.ogg',            // 던지기 '휙'
  gagSplash:          '/sfx/enemies/gagSplash.ogg',          // 물 '철퍽'
  gagBallThwack:      '/sfx/enemies/gagBallThwack.ogg',      // 공 '퍽-뵹'
  gagChoirLa:         '/sfx/enemies/gagChoirLa.ogg',         // 합창 '라'
  gagPotionBlorp:     '/sfx/enemies/gagPotionBlorp.ogg',     // 물약 '뽀글'
  gagPaintSplat:      '/sfx/enemies/gagPaintSplat.ogg',      // 물감 '철썩'
  gagMegaphone:       '/sfx/enemies/gagMegaphone.ogg',       // 확성기 '뿌왕'
  gagBuffSparkle:     '/sfx/enemies/gagBuffSparkle.ogg',     // 적 회복·방패 반짝
  gagCardFlick:       '/sfx/enemies/gagCardFlick.ogg',       // 종이 '착'
  gagRopeWhirr:       '/sfx/enemies/gagRopeWhirr.ogg',       // 줄·회전 '휘리릭'
  gagTrayClatter:     '/sfx/enemies/gagTrayClatter.ogg',     // 식판 '쨍그랑'
  gagChalkPuff:       '/sfx/enemies/gagChalkPuff.ogg',       // 분필가루 '풀썩'
  gagSplitSquelch:    '/sfx/enemies/gagSplitSquelch.ogg',    // 플라나리아 '쭈왑-뽁'
  gagDominoClack:     '/sfx/enemies/gagDominoClack.ogg',     // 도미노 '딱'
  gagBlinkPop:        '/sfx/enemies/gagBlinkPop.ogg',        // 순간이동 '뿅'
  gagCartonPop:       '/sfx/enemies/gagCartonPop.ogg',       // 우유갑 '펑'
  gagPropClatter:     '/sfx/enemies/gagPropClatter.ogg',     // 소품 '와르르'
  // 신규 좀비 2차 물기(2026-11-17) — E91 미믹·E98 대식가. 배정은 lib/enemyAbilitySfx.js NOVEL2_ABILITY_SFX.
  gagChomp:           '/sfx/enemies/gagChomp.ogg',           // 물기 '앙-딱'

  // ── UI ───────────────────────────────────────────────────────────────────────
  buttonClick:    '/sfx/ui/buttonClick.ogg',
  coinCollect:    '/sfx/ui/coinCollect.ogg',
  textbookCollect:'/sfx/ui/textbookCollect.ogg',
  levelUp:        '/sfx/ui/levelUp.ogg',
  stageClear:     '/sfx/ui/stageClear.ogg',
  gameOver:       '/sfx/ui/gameOver.ogg',

  // ── 특수 이벤트 ──────────────────────────────────────────────────────────────
  criticalHit:        '/sfx/events/criticalHit.ogg',
  bossWarning:        '/sfx/events/bossWarning.ogg',
  bossSpawn:          '/sfx/events/bossSpawn.ogg',
  portalAppear:       '/sfx/events/portalAppear.ogg',
  portalSuction:      '/sfx/events/portalSuction.ogg',
  matildaWarningTick: '/sfx/events/matildaWarningTick.ogg',
  matildaCountdownEnd:'/sfx/events/matildaCountdownEnd.ogg',
  escapePortalClear:  '/sfx/events/escapePortalClear.ogg',
  bossClearJingle:    '/sfx/events/bossClearJingle.ogg',
  milestoneGold:      '/sfx/events/milestoneGold.ogg',
  chestDrop:          '/sfx/events/chestDrop.ogg',
  chestOpen:          '/sfx/events/chestOpen.ogg',
  textbookLand:       '/sfx/events/textbookLand.ogg',
  rzlWhistle:         '/sfx/events/rzlWhistle.ogg',
  stage2GuardWhistle: '/sfx/events/stage2GuardWhistle.ogg',
  // 슬테라 등장 돌진음 — 2026-11-14까지 sharkFire를 빌려 쓰던 바이트 그대로(sharkFire는 상어 물기로 교체됨).
  slteraRush:         '/sfx/events/slteraRush.ogg',
  // 슬테라 코믹 효과음 5종(2026-11-15 Terry "최대한 코믹하게"). scripts/generate_sfx.mjs 자체 합성.
  // /events/ 경로라 전부 protected 클래스 — 전투 보이스 상한으로 버려지지 않는다(치기·착지는 회피 정보).
  slteraEngine:       '/sfx/events/slteraEngine.ogg',   // 등장 '붕 붕 부아아아앙!!' 1.2s
  slteraFlip:         '/sfx/events/slteraFlip.ogg',     // 옆 1회전 '휘리릭~' 0.75s
  slteraLand:         '/sfx/events/slteraLand.ogg',     // 착지 '쾅-보잉' 0.41s
  slteraCrash:        '/sfx/events/slteraCrash.ogg',    // 좀비·플레이어 치기 '뻥-통-삑' 0.23s
  slteraBoost:        '/sfx/events/slteraBoost.ogg',    // 퇴장 급가속 '끼익-쓔우웅' 0.92s

  // ── Stage 5 전교 호출 방송 (B_stage5 §11-2) ──────────────────────────────────
  stage5CallChime:    '/sfx/events/stage5CallChime.ogg',   // 딩-동-댕-동 경고 1.6s
  stage5CallStart:    '/sfx/events/stage5CallStart.ogg',   // 마이크 '삑' 호출 시작 0.4s

  // ── Stage 6 운동장 최후의 조회 (C_stage6 C-11-2) ─────────────────────────────
  stage6MicFeedback:     '/sfx/events/stage6MicFeedback.ogg',     // 훈화 preCue·보스 등장 하울링
  stage6SpeechRingPulse: '/sfx/events/stage6SpeechRingPulse.ogg', // 고리 active 진입(고리당 1회)
  stage6SchoolChime:     '/sfx/events/stage6SchoolChime.ogg',     // 첫 훈화 튜토리얼 학교 종
  stage6RelayWhistle:    '/sfx/events/stage6RelayWhistle.ogg',    // 소환 warn·계주 대열 호루라기
  stage6AnthemSting:     '/sfx/events/stage6AnthemSting.ogg',     // 교가 제창 windup 스팅
  stage6GateOpen:        '/sfx/events/stage6GateOpen.ogg',        // 정문 개방 '드르륵…쿵'
  // Stage 6 운동회 순서표(2026-11-19). 배정·간격 정본은 lib/stage6ProgrammeSfx.js. 전부 scripts/generate_sfx.mjs 자체 합성.
  stage6ProgAnnounce:    '/sfx/events/stage6ProgAnnounce.ogg',    // 종목 안내 방송 자작 4음 차임 + 확성기 '꽥' 1.15s
  stage6CrowdCheer:      '/sfx/events/stage6CrowdCheer.ogg',      // 스탠드 함성 '와아!'(의사 군중, 말 없음) 1.1s
  stage6DrumRollHit:     '/sfx/events/stage6DrumRollHit.ogg',     // 북 연타 + 심벌 '두루루루-쾅!' 1.15s

  // ── 크리스마스 썰매 산타(XSL) 등장 방울 (2026-11-29 Terry "차임벨 소리") ────────────
  // 썰매가 스폰될 때 1회(components/Enemies.jsx). scripts/generate_sfx.mjs 자체 합성, 실존 캐럴 선율 없음.
  santaSleighBells:      '/sfx/events/santaSleighBells.ogg',      // 썰매 방울 흔들기 '찰랑찰랑' 1.2s

  // ── Stage 7 노란 학원 버스(H07) (2026-12-01 soundmini). 배정 정본 lib/stage7BusSfx.js, 자체 합성 ──
  stage7BusHorn:         '/sfx/events/stage7BusHorn.ogg',         // 예고 경적 '빠앙- 빠아아앙' 1.1s
  stage7BusPass:         '/sfx/events/stage7BusPass.ogg',         // 엔진 통과 '부르르릉-쉭-' 도플러 3.2s
  // ── 버스 질주판(스8 클리어 뒤 마을버스 기사 아저씨, 45초) (2026-12-12 soundmini). 배정 정본 lib/busRampageAudio.js, 자체 합성 ──
  // /events/ 경로 = protected(전투 보이스 상한에 안 걸림) — 치기 연타는 busRampageAudio.js 앞단 게이트(125ms = 초당 8번·큰 것 500ms)가 묶는다.
  // 엔진 루프는 파일이 아니다(lib/busRampageAudio.js 런타임 합성).
  busRampageHorn:        '/sfx/events/busRampageHorn.ogg',        // 출발 경적 '빵빵!' 0.45s
  busDoorChime:          '/sfx/events/busDoorChime.ogg',          // 타는 곳·종점 '딩동-치익 덜컥' 1.02s
  busSquish1:            '/sfx/events/busSquish1.ogg',            // 치기 '퍽-뿍' 0.17s
  busSquish2:            '/sfx/events/busSquish2.ogg',            // 치기 '쿵-찍' 0.15s
  busSquish3:            '/sfx/events/busSquish3.ogg',            // 치기 '통-뽁' 0.12s
  busSquishBig:          '/sfx/events/busSquishBig.ogg',          // 한꺼번에 셋 이상 '우당탕-휘이웅' 0.41s
  busDriverGo:           '/sfx/events/busDriverGo.ogg',           // 기사 「꽉 잡아!」(남, 의사 음성) 0.8s
  busDriverEnd:          '/sfx/events/busDriverEnd.ogg',          // 기사 「종점이다~」(남, 의사 음성) 1.1s

  // ── 부서지는 노점·화난 주인(스7 붕어빵, 스8 상점가) (2026-12-05 soundmini). 배정 정본 lib/stallSfx.js, 자체 합성 ──
  // /events/ 경로 = protected(전투 보이스 상한에 안 걸림) — 대신 아래 쿨다운과 stallSfx.js 앞단 간격이 연타를 묶는다.
  stallBump:             '/sfx/events/stallBump.ogg',             // 노점 닿음 나무 '똑' 0.13s
  stallSmash:            '/sfx/events/stallSmash.ogg',            // 노점 부서짐 '우지끈-쿵-쨍그랑' 0.97s
  stallCover:            '/sfx/events/stallCover.ogg',            // 수레에 천막 덮개 '훅-퍽'(스3·스6 205s 마감) ~0.5s
  vendorRageMale:        '/sfx/events/vendorRageMale.ogg',        // 주인 격노 「야아아!」(남) 0.52s
  vendorRageFemale:      '/sfx/events/vendorRageFemale.ogg',      // 주인 격노 「야아아!」(여) 0.52s
  vendorRush:            '/sfx/events/vendorRush.ogg',            // 돌진 발소리 + '휘익' 0.43s
  vendorTelegraph:       '/sfx/events/vendorTelegraph.ogg',       // 난타 예고 '삐삑' 0.13s
  vendorBarrageTick:     '/sfx/events/vendorBarrageTick.ogg',     // 난타 한 대 붕어빵 '퍽' 0.07s
  vendorBarrageConnect:  '/sfx/events/vendorBarrageConnect.ogg',  // 난타 첫 접촉(HP 1/3) '퍽-쿵-뿌우웅' 0.39s
  vendorSighMale:        '/sfx/events/vendorSighMale.ogg',        // 진정 한숨 「하아아…」(남) 0.96s
  vendorSighFemale:      '/sfx/events/vendorSighFemale.ogg',      // 진정 한숨(여) 0.97s
  vendorShoutMale:       '/sfx/events/vendorShoutMale.ogg',       // 노점 HP 33% 「그만 좀 밀어!」(남, 의사 음성) 0.96s
  vendorShoutFemale:     '/sfx/events/vendorShoutFemale.ogg',     // 같은 외침(여) 0.95s

  // ── 스8 상점·반짝 세일·셔터·뻥튀기 (2026-12-05 soundmini). 배정 정본 lib/stageShopSfx.js, 자체 합성 ──
  shopAppear:            '/sfx/ui/shopAppear.ogg',                // 「가게 열기」 버튼 등장 '뽀롱' 0.2s
  shopCardOpen:          '/sfx/ui/shopCardOpen.ogg',              // 상점 카드 열기 미닫이 '드르륵' 0.37s
  shopBuy:               '/sfx/ui/shopBuy.ogg',                   // 사기 성공 동전 + 기쁨 4음 0.53s
  shopRefuse:            '/sfx/ui/shopRefuse.ogg',                // 못 삼 '뿌-응' 0.3s
  buffStart:             '/sfx/events/buffStart.ogg',             // 물약·버프 시작 '꿀꺽-위이잉' 0.53s
  buffEnding:            '/sfx/events/buffEnding.ogg',            // 버프 남은 3초 '띡-띡' 0.31s
  stage8SaleBell:        '/sfx/events/stage8SaleBell.ogg',        // 반짝 세일 예고 손종 「딸랑딸랑」 1.17s
  stage8SaleEnd:         '/sfx/events/stage8SaleEnd.ogg',         // 세일 끝 '딩-동' 하강 0.71s
  stage8Shutter:         '/sfx/events/stage8Shutter.ogg',         // 205초 셔터 「드르르륵 쾅」 1.15s
  stage8PopWhistle:      '/sfx/events/stage8PopWhistle.ogg',      // 뻥튀기 예고 압력 휘슬 1.41s (단계 C, 아직 미배선)
  stage8PopBlast:        '/sfx/events/stage8PopBlast.ogg',        // 뻥튀기 「뻥!」 0.72s (단계 C, 아직 미배선)
  stage8PopCall:         '/sfx/events/stage8PopCall.ogg',         // 할아버지 「뻥이요~」(의사 음성) 1.17s (단계 C, 아직 미배선)

  // ── 스8 치프 E119 떡메 장사 내려찍기 (2026-12-06 soundmini). 배정 정본 lib/enemyAbilitySfx.js MARKET_CHIEF_ABILITY_SFX, 자체 합성 ──
  e119MalletWindup:      '/sfx/enemies/e119MalletWindup.ogg',     // 1.0초 빨간 원 예고 시작 — 떡메 들어 올림 '후웅' 0.52s
  e119MalletSlam:        '/sfx/enemies/e119MalletSlam.ogg',       // 원이 터지는 순간 — 나무 떡판 '쿵' + 짧은 저음 꼬리 0.42s

  // ── 스8 보스 B12 상인회장 「주판알 튕기기」 (2026-12-06 soundmini). 배정 정본 lib/expansionContent.js b12_p1·b12_p2 windupSfx/strikeSfx, 자체 합성 ──
  b12AbacusWindup:       '/sfx/enemies/b12AbacusWindup.ogg',      // 1.0초 예고 시작 — 주판알 쓸어 모으는 나무알 '차르륵' 0.46s
  b12AbacusFlick:        '/sfx/enemies/b12AbacusFlick.ogg',       // 볼리마다 첫 알이 나갈 때 — 나무알 7발 '따다다닥'(50ms 간격) 0.35s
}

export const DEFAULT_SFX_TUNING = {
  volume: 1,
  rate: 1,
}

export const SFX_TUNING_STORAGE_KEY = 'escape-zombie-school.sfxTunings.v1'

const _cache  = {}
const _failed = new Map()
const SFX_RETRY_DELAY_MS = 3000
const _activeCombatVoices = new Set()

// 위험/플레이어/UI 신호는 전역 전투 보이스 상한 때문에 버리지 않는다.
// 반복되는 무기·적·ambient 신호만 작은 상한으로 제어한다.
export const COMBAT_VOICE_CAP = 6
export const PROTECTED_DANGER_SFX = Object.freeze([
  'bossRoar',
  'bossDeath',
  'inuconBark',  // 대리 피격 = 플레이어 생존 정보, 전투 캡으로 버리지 않는다
  'matildaSpawn',
  'matildaDash',
  'matildaLaugh',
  'matildaDeath',
  'zombieRunnerScreech',
  'zombieRangedShoot',
  'zombieChargeRoar',
  'zombieGiantThud',
  // 보스 패턴 신호는 회피 정보라 전투 캡으로 버리지 않는다(2026-11-08).
  'b10StampSlam',
  'b11BusCall',
  'b10LedgerSwing',
  'b10MeetingBell',
  'b03ShuttleStomp',
  // 보스 필살기 업그레이드(2026-12-05) — 예고·타격 모두 회피 정보.
  'b01ChalkScreech',
  'b01RulerWhack',
  'b01CompassSweep',
  'b01CompassThunk',
  'b02PageFlip',
  'b02BookSlam',
  'b02RollCallBeep',
  'b03Whistle',
  'b03DodgeballThrow',
  'b04PanSizzle',
  'b04PanBang',
  'b05WaveHum',
  'b11VanHorn',
  'b11GradingScratch',
  'b11RedPenPop',
  'b12MegaphoneCall',
  // 스8 치프 E119 떡메 내려찍기(2026-12-06) — 예고·타격 모두 회피 정보.
  'e119MalletWindup',
  'e119MalletSlam',
  // 스8 보스 B12 주판알 튕기기(2026-12-06) — 예고·발사 모두 회피 정보.
  'b12AbacusWindup',
  'b12AbacusFlick',
])
const _protectedDangerSfx = new Set(PROTECTED_DANGER_SFX)
export const SFX_VOICE_CLASS = Object.freeze(Object.fromEntries(
  Object.entries(SOUND_MAP).map(([id, src]) => [
    id,
    _protectedDangerSfx.has(id) || (!src.includes('/weapons/') && !src.includes('/enemies/'))
      ? 'protected'
      : 'combat',
  ]),
))

export function isProtectedSfx(id) {
  return SFX_VOICE_CLASS[id] === 'protected'
}

// ── 마스터 헤드룸 ────────────────────────────────────────────────────────────
// 지금까지 Howler 마스터 게인을 아무도 건드리지 않아 기본값 1.0이었다.
// 개별 음원이 거의 풀스케일로 정규화돼 있어서(87개 중 18개가 피크 1.000,
// 26개가 0.90 이상) 두 개만 겹쳐도 합이 1.0을 넘어 destination에서 하드 클리핑한다.
//
// 값 근거 — 실측 음원 87개로 몬테카를로(300ms 창 안에 N개 임의 시점 재생, 2000회):
//   게인 1.0: N=2에서 24.3%, N=6에서 91.3% 확률로 합이 풀스케일을 넘는다
//   게인 0.8: N=2 6.0%,  N=4 36.4%, N=6 67.0%   ← 문서에 있던 권고치, 부족하다
//   게인 0.5: N=2 0.0%,  N=4  0.3%, N=6  2.7%   ← 채택
//   게인 0.4: N=6 0.2% — 더 안전하지만 -8dB는 게임이 너무 작아진다
// 0.5(-6dB)는 실제로 흔한 2~4중첩에서 클리핑을 사실상 없애고, 캡(6)이 꽉 찬
// 최악에서도 2.7%로 억제한다. 게임 SFX 버스에서 -6dB는 통상 범위다.
//
// 주의: 이건 스튜디오 사운드 튜닝(sfxTunings)과 다른 층이다.
// 스튜디오 값은 ID별 volume/rate로 playSfx 안에서 Howl 인스턴스에 적용되고,
// 이 값은 그 위의 전역 게인이다. 곱해질 뿐 이중 적용이 아니다.
export const SFX_MASTER_VOLUME = 0.5

// 플레이어 효과음 볼륨(설정 슬라이더, 0~100)은 이 헤드룸 위에 곱한다.
// 0이면 Howler 마스터 게인이 0이 되어 무기·좀비·UI 효과음이 전부 무음이다.
// BGM은 Howler를 거치지 않는 <audio> 요소라 이 게인과 무관하다(streamingBgm.js).
let sfxMasterHeadroom = SFX_MASTER_VOLUME

export function applySfxMasterVolume(volume = SFX_MASTER_VOLUME) {
  sfxMasterHeadroom = clamp(Number.isFinite(volume) ? volume : SFX_MASTER_VOLUME, 0, 1)
  try {
    Howler.volume(clamp(sfxMasterHeadroom * getSfxVolumeScale(), 0, 1))
  } catch { /* audio must never throw into gameplay */ }
}

onAudioVolumesChange(() => applySfxMasterVolume(sfxMasterHeadroom))

// ── 사망 발성 예약 슬롯 ──────────────────────────────────────────────────────
// 사망 발성은 /enemies/ 경로라 'combat' 클래스다 = 캡이 차면 조용히 버려진다.
// 그런데 타격음이 캡을 통째로 먹는다. 실측(음원 길이 / 쿨다운 = 최대 점유 슬롯):
//   starlinkHit 0.42s/90ms = 4.67 slots, stunGunHit 0.30s/55ms = 3.48 slots
//   → 이 둘만으로 8.15 slots 로 캡 6을 초과한다. 타격/틱 17종 합은 43.9 slots.
// 즉 난전에서 사망 발성이 밀려서 안 들리는 일이 실제로 일어난다.
//
// 해법으로 캡을 올리지 않았다 — 동시 재생 보이스는 모바일 CPU 비용이고,
// 클리핑 위험도 같이 커진다. 대신 총량은 그대로 두고 예약분만 뒀다:
// 사망 발성이 아닌 combat 사운드는 CAP - 2 까지만 쓰고, 두 슬롯은 항상 비워둔다.
export const DEATH_VOICE_RESERVED_SLOTS = 2
const _deathVoiceSfx = new Set(ZOMBIE_DEATH_SFX_IDS)

export function isDeathVoiceSfx(id) {
  return _deathVoiceSfx.has(id)
}

export function combatVoiceCapFor(id) {
  return isDeathVoiceSfx(id) ? COMBAT_VOICE_CAP : COMBAT_VOICE_CAP - DEATH_VOICE_RESERVED_SLOTS
}

function combatVoiceKey(id, soundId) {
  return `${id}:${soundId}`
}

function releaseCombatVoice(id, soundId) {
  _activeCombatVoices.delete(combatVoiceKey(id, soundId))
}

function releaseCombatVoicesForLogicalId(id) {
  const prefix = `${id}:`
  for (const voiceKey of _activeCombatVoices) {
    if (voiceKey.startsWith(prefix)) _activeCombatVoices.delete(voiceKey)
  }
}

// 동시 다발 사망 시 같은 사운드가 같은 프레임에 여러 번 울리는 걸 막는 쿨다운 맵.
// 한 프레임(~16ms) 안에 같은 ID가 반복 emit돼도 1회만 재생.
const _lastPlayed = {}
export const POLYPHONY_COOLDOWN = Object.freeze({
  criticalHit:     140,
  // 사망 발성 쿨다운은 "같은 프레임 중복 emit 제거"가 목적이지 연사 제한이 아니다.
  // 웨이브가 한꺼번에 녹을 때 같은 발성이 자기 위에 겹쳐 쌓이면 음량만 튀고 뭉개진다.
  // 값은 각 음원 길이보다 짧게(연속 처치가 끊겨 들리지 않게), 한 프레임(16.7ms)보다는
  // 충분히 길게 잡았다. bellow만 예외로 길다 — 0.58초로 가장 길다.
  // 음원 길이는 2026-12-12 코스트런식 재생성 기준(generate_zombie_death_voices.mjs VOICES.dur).
  zombieDeathGrunt:  50,   // 음원 0.26s
  zombieDeathHeavy:  70,   // 음원 0.43s
  zombieDeathShriek: 45,   // 음원 0.24s, 떼로 죽을 때 가장 자주 겹치므로 가장 짧게
  zombieDeathGurgle: 90,   // 음원 0.35s
  zombieDeathBellow: 200,  // 음원 0.58s, 겹치면 가장 지저분해진다
  dogeDeath:        180,
  dogeEscape:       240,
  inuconBite:       180,
  inuconBark:       480,  // 음원 0.43s("멍!멍!")보다 길게(자기 겹침 방지), 대리 피격 후 무적 520ms보다 짧게 — 같은 피격의 중복 emit만 1회로
  inuconHeal:       500,
  playerHit:        80,
  playerHeal:       220,
  // 조이스틱을 톡톡 끊어 치면 출발 첫 발이 매번 즉시 울린다. 정상 보행 간격(기본 500ms,
  // 이동속도 최대 강화에도 ~385ms)보다 충분히 짧게 잡아 정상 걸음은 건드리지 않고 연타만 막는다.
  playerStep:       140,
  zombieSpawn:      110,
  matildaDash:      400,
  // 웃음은 돌진이 끝날 때마다 울린다(대략 2~6초 간격, 돌진마다 3%씩 빨라짐). 700ms는 사실상 아무것도
  // 거르지 않아 짧은 돌진이 이어지면 키득거림이 연달아 붙었다. 2500ms면 연달아 붙는 경우만 건너뛰고
  // 보통 간격의 웃음 신호는 그대로 남는다(2026-11-14 마틸다 여아 음성 교체).
  matildaLaugh:     2500,
  coinCollect:      40,
  textbookCollect:  55,
  textbookLand:     120,
  chestDrop:        160,
  chestOpen:        320,
  pencilHit:        35,
  rulerHit:         55,
  boxCutterHit:     45,
  tumblerHit:       90,
  flaskHit:         100,
  flaskTick:        140,
  bellHit:          120,
  stunGunHit:       55,
  onigiriHit:       65,
  chibikoHit:       40,
  missileHit:       140,
  sharkHit:         180,
  starlinkHit:      90,
  starlinkFall:     500,
  starlinkExplosion: 650,
  compassFire:      110,
  compassHit:       180,
  compassQuack:     180,
  umbrellaHit:      140,
  eraserHit:        160,
  lanternTick:      120,
  rzlWhistle:       600,
  // 바이키티 커터칼. 무기 공격 간격이 2400ms라 이 값들은 재생 간격을 제한하는 게 아니라
  // 같은 프레임 중복 emit만 걸러내는 안전망이다. 8단 딸깍이 하나도 누락되면 안 된다.
  bikittyCutterFire:   40,
  bikittyCutterSnap:   220,
  bikittyCutterReload: 600,
  // 선긋기. 세 값 모두 "각 음원 길이보다 길게" 잡았다 — 쿨다운이 음원보다 짧으면
  // 같은 소리가 자기 자신 위에 겹쳐 쌓이고, 겹친 순간만 음량이 튀어 뭉개진다.
  // slash 0.48초 음원 / 실제 발사 간격 2.2초 → 120은 같은 프레임 중복만 거른다.
  lineDrawSlash:  120,
  // cross는 한 프레임에 여러 마리가 절단선을 동시에 가로지를 수 있는 유일한 신호다.
  // 34ms는 프레임(≈16.7ms) 두 개분이라 같은 프레임 다중 히트가 확실히 1회로 접히고,
  // 동시에 음원 길이(35ms)와 거의 같아 연속 재생이 겹치지 않고 이어 붙는다.
  // 이보다 길게 잡으면 밀려오는 웨이브가 선을 뚫는 '연속 서걱'이 끊겨 들린다.
  lineDrawCross:  34,
  // 소멸음은 선이 여러 개일 때 동시 만료가 가능하다. 음원 0.22초보다 긴 260ms로
  // 겹침을 원천 차단한다 — 가장 조용해야 할 소리가 겹쳐서 커지면 설계가 무너진다.
  lineDrawExpire: 260,
  // Stage 5·6·보스 신호(2026-11-08). 전부 120ms 이상(B_stage5 §11-2), 대개 음원 길이 이상으로 잡아
  // 같은 신호가 자기 위에 겹쳐 음량이 튀지 않게 한다.
  stage5CallChime:       1600,
  stage5CallStart:       400,
  b10StampSlam:          350,
  b11BusCall:            700,
  b10LedgerSwing:        300,
  b10MeetingBell:        500,
  stage6MicFeedback:     500,
  // 훈화 고리는 같은 회차에 0.8초 간격 2개(30, 30.8초…)라 음원(0.25s)보다만 길면 된다.
  stage6SpeechRingPulse: 250,
  stage6SchoolChime:     1600,
  stage6RelayWhistle:    600,
  stage6AnthemSting:     900,
  stage6GateOpen:        900,
  // 운동회 순서표(2026-11-19). 셋 다 음원 길이(1.1~1.15s) 이상 — 같은 신호가 자기 위에 쌓이지 않게.
  stage6ProgAnnounce:    1200,
  stage6CrowdCheer:      1200,
  stage6DrumRollHit:     1200,
  // 착지 간격은 홉 1회(목표 500ms, 최소 약 333ms)다. 음원 0.22s보다 길고 홉보다 짧게.
  b03ShuttleStomp:       250,
  // 보스 필살기 업그레이드(2026-12-05). 예고·긴 소리는 음원 길이 이상, 연타 타격음은 같은 프레임 중복만 거른다.
  b01ChalkScreech:       400,
  b01RulerWhack:         150,
  b01CompassSweep:       800,
  b01CompassThunk:       180,
  b02PageFlip:           220,
  b02BookSlam:           200,
  b02RollCallBeep:       400,
  b03Whistle:            500,
  b03DodgeballThrow:     300,
  b04PanSizzle:          600,
  b04PanBang:            200,
  b05WaveHum:            300,
  b11VanHorn:            700,
  b11GradingScratch:     300,
  b11RedPenPop:          150,
  b12MegaphoneCall:      650,
  // 슬테라 코믹 효과음(2026-11-15). 등장·회전·착지·급가속은 지나가기 1회라 같은 프레임 중복만 거른다.
  // 치기는 SlteraEvent가 게임 시간 150ms에 한 번만 보낸다 — 120ms면 그 연타는 전부 통과하고 같은 프레임 중복만 접힌다.
  slteraEngine:          1000,
  slteraFlip:             600,
  slteraLand:             300,
  slteraCrash:            120,
  slteraBoost:            800,
  // 풀 경로에서 처음 울리게 된 기존 좀비 음원(2026-11-14). E04 발사·E03 등장·앰비언트 신음은
  // 웨이브 단위로 몰려 나오므로 자기 위에 겹치지 않게 음원 길이 이상으로 잡는다.
  zombieRangedShoot:     300,
  zombieRunnerScreech:   900,
  zombieTankGroan:      1200,
  zombieGroan:          2500,
  // 신규 좀비 행동·사망 개그 21종. 대부분 음원 길이 근처 — 같은 소리가 자기 위에 쌓여 음량이 튀지 않게.
  // 예외 셋: 도미노는 0.16초 간격 연쇄를 다 들려줘야 해서 100, 출석카드는 0.18초 3연발이라 90,
  // 합창 '라'는 0.3초 3연발이라 140. 앞단 간격·창 예산은 enemyAbilitySfx.js가 한 번 더 건다.
  gagWindup:        160,
  gagSwoosh:        140,
  gagSneakerSqueak: 120,
  gagWahWah:        450,
  gagToss:          120,
  gagSplash:        220,
  gagBallThwack:    150,
  gagChoirLa:       140,
  gagPotionBlorp:   200,
  gagPaintSplat:    140,
  gagMegaphone:     260,
  gagBuffSparkle:   300,
  gagCardFlick:      90,
  gagRopeWhirr:     220,
  gagTrayClatter:   260,
  gagChalkPuff:     220,
  gagSplitSquelch:  260,
  gagDominoClack:   100,
  gagBlinkPop:      160,
  gagCartonPop:     200,
  gagPropClatter:   240,
  // 물기 '앙-딱' 0.18s. 미믹·대식가 예고는 1초 안팎이라 연타가 없다 — 같은 프레임 중복과 자기 겹침만 막는다.
  gagChomp:         200,
  // 썰매 방울 1.2s. 썰매가 짧은 간격으로 연달아 스폰돼도 2초에 한 번만 울린다(같은 방울이 겹쳐 쌓이지 않게).
  santaSleighBells: 2000,
  // 버스 예고·통과는 길게 잡아도 최소 1.5초 간격(보스 세로 예고)이다 — 같은 버스의 중복 emit만 접는다.
  stage7BusHorn:    1000,
  stage7BusPass:    1200,
  // 버스 질주판(2026-12-12). 치기 낱개는 앞단 게이트가 125ms에 한 번만 보낸다 — 여기 60ms는 같은 프레임 중복 emit만 접는다
  // (게이트를 통과한 소리를 여기서 버리면 그 치기는 소리 없이 지나가므로 게이트 간격보다 짧게). 큰 것은 게이트 500ms 안쪽.
  // 경적·문·기사 목소리는 판에 한두 번 — 음원 길이 근처로 자기 겹침만 막는다.
  busRampageHorn:   500,
  busDoorChime:    1000,
  busSquish1:        60,
  busSquish2:        60,
  busSquish3:        60,
  busSquishBig:     300,
  busDriverGo:      800,
  busDriverEnd:    1100,
  // 노점·주인(2026-12-05). 닿음은 100ms 검사마다 올 수 있다(좀비 무리) — 140ms면 초당 7번이 상한이고, stallSfx.js가 앞단에서
  // 한 번 더(220ms) 거른다. 난타 틱은 0.15s 간격 10번 — 100ms는 한 주인의 틱은 다 통과시키고 두 주인이 겹치면 한 줄로 접는다.
  stallBump:            140,
  stallSmash:           600,
  // 천막 덮기 — 노점마다 판에 한 번. 두 수레가 같은 205s에 동시에 덮이면 한 번만 울린다(같은 소리 두 겹 방지).
  stallCover:           500,
  vendorRageMale:       500,
  vendorRageFemale:     500,
  vendorRush:           300,
  vendorTelegraph:      120,
  vendorBarrageTick:    100,
  vendorBarrageConnect: 250,
  vendorSighMale:       900,
  vendorSighFemale:     900,
  vendorShoutMale:     1000,
  vendorShoutFemale:   1000,
  // 스8 상점·세일·셔터·뻥튀기. 버튼 등장은 반경 경계에서 들락날락해도 0.4초에 한 번, 사기는 두 번 누름 막기(300ms) 안쪽.
  shopAppear:           400,
  shopCardOpen:         300,
  shopBuy:              250,
  shopRefuse:           250,
  buffStart:            300,
  buffEnding:           600,
  stage8SaleBell:      1200,
  stage8SaleEnd:        700,
  stage8Shutter:       1200,
  stage8PopWhistle:    1400,
  stage8PopBlast:       700,
  stage8PopCall:       1200,
  // 스8 E119 떡메. 한 마리는 8초에 한 번이라 음원 길이만큼이면 같은 프레임·같은 순간 여러 마리를 한 번으로 접는다.
  e119MalletWindup:     500,
  e119MalletSlam:       400,
  // 스8 B12 주판알. 기술 하나에 예고 한 번·볼리 한두 번(격노 0.5초 간격)이라 음원 길이보다 짧게 — 격노 두 번째 볼리(500ms 뒤)는 막지 않는다.
  b12AbacusWindup:      450,
  b12AbacusFlick:       300,
})

const AUTH_OVERLAY_ALLOWED_SFX = new Set([
  'buttonClick',
])

export function isSfxAllowedForAuthOverlay(id, authOverlayActive = false) {
  if (!authOverlayActive) return true
  return AUTH_OVERLAY_ALLOWED_SFX.has(id)
}

export function getSfxCatalog() {
  return Object.entries(SOUND_MAP).map(([id, src]) => ({
    id,
    src,
    category: src.split('/')[2] ?? 'sfx',
  }))
}

export function normalizeSfxTuning(input) {
  const volume = Number(input?.volume ?? DEFAULT_SFX_TUNING.volume)
  const rate = Number(input?.rate ?? DEFAULT_SFX_TUNING.rate)
  return {
    volume: clamp(Number.isFinite(volume) ? volume : DEFAULT_SFX_TUNING.volume, 0, 2),
    rate: clamp(Number.isFinite(rate) ? rate : DEFAULT_SFX_TUNING.rate, 0.5, 2),
  }
}

export function loadSfxTunings() {
  const stored = getFirebaseStudioRuntimeDataset('sfxTunings')
  return Object.fromEntries(
    Object.keys(SOUND_MAP)
      .filter((id) => stored[id])
      .map((id) => [id, normalizeSfxTuning(stored[id])]),
  )
}

export function loadOptionalSfxTunings() {
  try {
    return loadSfxTunings()
  } catch {
    return {}
  }
}

export function saveSfxTunings(tunings) {
  const next = Object.fromEntries(
    Object.keys(SOUND_MAP)
      .filter((id) => tunings?.[id])
      .map((id) => [id, normalizeSfxTuning(tunings[id])]),
  )
  return setFirebaseStudioRuntimeDataset('sfxTunings', next)
}

export function playSfx(id, volume = 1, options = {}) {
  if (!SOUND_MAP[id]) return
  // 통화·알람이 폰 소리를 잡은 동안('interrupted')에는 버린다. Howler에 넘기면 resume 뒤로 미뤄지는데, 아이폰은 통화가 끝나는
  // 순간 밀린 소리가 한꺼번에 터지고, 크롬은 그 resume을 거절해 전투 보이스 자리가 안 돌아와서 이후 전투음이 계속 무음이었다.
  try { if (Howler.ctx?.state === 'interrupted') return } catch { /* Howler 없이 흉내 낸 테스트 */ }
  if (_failed.has(id)) {
    if (performance.now() < _failed.get(id)) return
    _failed.delete(id)
  }
  // UI 조작음(options.ui, src/lib/uiSfx.js)은 로그인 오버레이 중에도 울리고 전투 보이스 상한에 걸리지 않는다.
  // 개그음 파일을 좀비와 함께 쓰지만(/enemies/ 경로 = combat 클래스) UI 재생은 전투 소리가 아니다.
  const uiSfx = options.ui === true
  if (!uiSfx && !isSfxAllowedForAuthOverlay(id, options.authOverlayActive)) return
  const tuning = normalizeSfxTuning(options.tuningOverride ?? loadOptionalSfxTunings()[id])
  const tunedVolume = clamp(volume * tuning.volume, 0, 1)
  const minimumRate = id === 'stunGunHit' ? 0.25 : 0.5
  const tunedRate = clamp((options.rate ?? 1) * tuning.rate, minimumRate, 2)
  const protectedSfx = uiSfx || isProtectedSfx(id)

  if (!protectedSfx && _activeCombatVoices.size >= combatVoiceCapFor(id)) return

  const cooldown = POLYPHONY_COOLDOWN[id] ?? 0
  if (cooldown > 0) {
    const now = performance.now()
    if (Object.hasOwn(_lastPlayed, id) && now - _lastPlayed[id] < cooldown) return
    _lastPlayed[id] = now
  }

  // Howler는 보이스별 volume을 1 이상으로 올릴 수 없다. 텀블러의 직전
  // 0.70–0.90 타격음을 다시 정확히 2배로 만들기 위해 같은 샘플을 두 보이스로
  // 동시에 재생한다. 각 보이스는 clamp 아래에 남고 합산 gain은 1.40–1.80이다.
  // 치명타(criticalHit)는 2026-11-02 Terry 지시로 이중 보이스에서 빠졌다 —
  // 단일 보이스라 합산 gain이 이전의 정확히 절반(-6dB)이 된다.
  const playbackVoiceCount = id === 'tumblerHit' ? 2 : 1

  if (!_cache[id]) createHowl(id, tunedVolume)
  for (let voiceIndex = 0; voiceIndex < playbackVoiceCount; voiceIndex += 1) {
    const howl = _cache[id]
    let soundId
    try {
      soundId = howl.play()
      // null means no allocated voice, not a slot that can be released later.
      if (soundId == null) return
      if (!protectedSfx) _activeCombatVoices.add(combatVoiceKey(id, soundId))
      howl.volume?.(tunedVolume, soundId)
      // Always reset a cached voice to the latest saved rate (including 1).
      howl.rate?.(tunedRate, soundId)
    } catch {
      releaseCombatVoice(id, soundId)
      try { if (soundId != null) howl.stop?.(soundId) } catch {}
      delete _lastPlayed[id]
      return
    }
  }
}

function createHowl(id, volume) {
  const ogg = SOUND_MAP[id]
  const mp3 = ogg.replace('.ogg', '.mp3')
  let howl
  const release = (soundId) => {
    if (_cache[id] === howl) releaseCombatVoice(id, soundId)
  }
  howl = new Howl({
    src: [ogg, mp3],   // OGG 우선, 미지원 브라우저는 MP3 fallback
    volume,
    onloaderror: () => {
      if (_cache[id] !== howl) return
      releaseCombatVoicesForLogicalId(id)
      _failed.set(id, performance.now() + SFX_RETRY_DELAY_MS)
      delete _lastPlayed[id]
      delete _cache[id]
      // Failed Howls otherwise remain in Howler._howls across every retry.
      try { howl.unload?.() } catch {}
    },
    onend: release,
    onstop: release,
    onpause: release,
    onplayerror: release,
  })
  _cache[id] = howl
  return howl
}

/**
 * 스테이지 전용 소리를 판 시작에 미리 받아 디코드해 둔다(2026-12-05 노점·상점). Howl은 원래 처음 울릴 때 만들어져
 * 그 순간 내려받기 + decodeAudioData가 싸움 한가운데서 일어난다. 여기서 같은 Howl을 미리 만들어 두면 첫 재생은
 * 이미 디코드된 버퍼를 쓴다(playSfx는 _cache에 있는 Howl을 그대로 쓴다). 재생은 하지 않는다. 절대 throw하지 않는다.
 * 그 스테이지 컴포넌트가 마운트될 때만 부른다 — 다른 스테이지는 내려받지 않는다.
 */
export function preloadSfx(ids) {
  if (!Array.isArray(ids)) return 0
  let made = 0
  for (const id of ids) {
    try {
      if (!SOUND_MAP[id] || _cache[id]) continue
      if (_failed.has(id) && performance.now() < _failed.get(id)) continue
      createHowl(id, 1)
      made += 1
    } catch { /* 미리 받기 실패는 첫 재생이 다시 시도한다 */ }
  }
  return made
}

/**
 * preloadSfx와 같지만, 받기·디코드가 끝날 때까지 기다리는 약속을 준다(성공·실패 모두 resolve, 절대 reject하지 않는다).
 * 스테이지 진입 예열(StageEntryRuntimeDiagnostics)이 로딩 화면 뒤에서 이걸 기다린다 — 판 도중 첫 재생에 받기+디코드가 일어나지 않게.
 * 이미 받은 소리는 기다리지 않는다(두 번째 스테이지부터는 바로 끝난다).
 */
export function preloadSfxReady(ids) {
  if (!Array.isArray(ids)) return Promise.resolve()
  preloadSfx(ids)
  const waits = []
  for (const id of ids) {
    const howl = _cache[id]
    if (!howl || typeof howl.state !== 'function' || typeof howl.once !== 'function') continue
    if (howl.state() !== 'loading') continue
    waits.push(new Promise((resolve) => {
      try {
        howl.once('load', resolve)
        howl.once('loaderror', resolve)
      } catch { resolve() }
    }))
  }
  return Promise.all(waits).then(() => undefined, () => undefined)
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}
