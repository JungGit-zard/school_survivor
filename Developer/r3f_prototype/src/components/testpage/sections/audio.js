// 소리 · 음악 버튼(테스트 페이지 P5, 2026-12-12). soundmini 소관.
// 규칙
// - 버튼은 게임의 소리 목록에서 만든다: 효과음 = getSfxCatalog(), UI 소리 = UI_SFX_KINDS, 음악 = ROOM_RADIO_TRACKS,
//   말소리 = DIALOGUE_VOICE_PROFILES, 좀비별 소리 = ENEMY_ABILITY_SFX 등, 스테이지 소리 = 각 모듈이 내보내는 표.
//   새 소리가 목록에 들어오면 버튼도 저절로 생긴다.
// - 효과음은 게임과 같은 길(emitSfx → SfxLayer → playSfx)로 울린다: 스튜디오 튜닝·쿨다운·전투 상한·0.5 헤드룸·효과음 음량이 그대로다.
//   게임 로직 함수(clearStage·damagePlayer·상점 구매 등)는 부르지 않는다 — 소리 id만 낸다.
// - 음악은 roomRadio로만 바꾼다(acquireStreamingBgm 직접 호출 없음): 새 곡이 소리 나는 순간 이전 곡이 물러나 무음·겹침이 없다.
//   「음악 끄기」는 로비 곡(TestPage의 LobbyBgm)으로 돌아간다. 판을 시작하면 라디오 곡을 놓아 판 BGM이 이어받는다(BGM never stops).
// - 마틸다 목소리는 CC0 여자아이 그레인(dialogueVoice matilda 프로필) 그대로다. 합성음으로 대신하지 않는다.
// - 이 버튼들은 누를 때 UI 탭 소리('뿅')가 겹치지 않게 data-ui-sfx="none"을 단다(아래 installSilentTap).
import { emitSfx } from '../../../lib/sfxEvents.js'
import { POLYPHONY_COOLDOWN, getSfxCatalog, playSfx } from '../../../lib/sfxRegistry.js'
import { UI_SFX_ATTR, UI_SFX_KINDS, emitUiSfx } from '../../../lib/uiSfx.js'
import { ROOM_RADIO_TRACKS, roomRadio } from '../../../lib/roomRadio.js'
import { isStreamingBgmPlaying } from '../../../lib/streamingBgm.js'
import { DIALOGUE_VOICE_PROFILES, playDialogueVoice, stopDialogueVoice } from '../../../lib/dialogueVoice.js'
import { getDialogueText, getPoolIds } from '../../../dialogues/dialogueStore.js'
import { ZOMBIE_DEATH_SFX_IDS, randomZombieDeathSfxId } from '../../../lib/enemyDeathSfx.js'
import { ENEMY_ABILITY_SFX, EXPANSION_BEHAVIOR_SFX, MARKET_CHIEF_ABILITY_SFX, NOVEL2_ABILITY_SFX } from '../../../lib/enemyAbilitySfx.js'
import { STAGE5_CALL_SFX } from '../../../lib/stage5CallLane.js'
import { B10_SFX } from '../../../lib/stage5ViceBoss.js'
import { STAGE6_SFX } from '../../../lib/stage6AssemblySpeech.js'
import { STAGE6_ANNOUNCE_SFX, STAGE6_CELEBRATION_SFX, cueStage6Celebration } from '../../../lib/stage6ProgrammeSfx.js'
import { getStage7BusHornCue, getStage7BusPassCue } from '../../../lib/stage7BusSfx.js'
import { STALL_SFX, VENDOR_VOICE_SFX } from '../../../lib/stallSfx.js'
import { MARKET_EVENT_SFX, SHOP_SFX, cuePopCannonBlast, cuePopCannonWarning, cueShutterDown } from '../../../lib/stageShopSfx.js'
import { MARKET_AMBIENCE_DUCK_LEVEL, startMarketAmbience } from '../../../lib/marketAmbience.js'
import { runAudioDiagnostics } from '../../../lib/audioDiagnostics.js'
import { getSharedAudioContext } from '../../../lib/sharedAudioContext.js'
import { getZombieTypeLabel } from '../../../lib/zombieEncyclopedia.js'
import { useGameStore } from '../../../store/useGameStore.js'
import ko from '../../../lib/locales/ko.js'

const A = 'audio'

// ── 작은 도구 ────────────────────────────────────────────────────────────────
function sfx(id, volume = 1, rate) {
  emitSfx(rate == null ? { id, volume } : { id, volume, rate })
}

// [지연 ms, 함수] 목록을 차례로 실행한다.
function sequence(steps) {
  for (const [ms, fn] of steps) {
    if (ms > 0) setTimeout(fn, ms)
    else fn()
  }
}

function button(id, group, label, action, section = A) {
  return { id, section, group, ko: label, kind: 'action', action }
}

function zombieName(type) {
  const name = getZombieTypeLabel(type)
  return name && name !== type ? `${name} (${type})` : type
}

// ── 효과음 전체(a-sfx) ───────────────────────────────────────────────────────
export const SFX_CATEGORY_KO = Object.freeze({ weapons: '무기', enemies: '좀비·보스', events: '이벤트', ui: 'UI', player: '플레이어' })
// 등록만 남고 게임 코드가 내지 않는 소리(2026-12-12 확인: buttonClick, slteraRush는 emit하는 곳이 없다).
export const UNUSED_SFX_IDS = Object.freeze(['buttonClick', 'slteraRush'])

function sfxLabel(id) {
  const cooldown = POLYPHONY_COOLDOWN[id] ?? 0
  let label = id
  if (cooldown >= 1000) label += ` · ${cooldown / 1000}초 간격`
  if (UNUSED_SFX_IDS.includes(id)) label += ' (게임에서 안 씀)'
  return label
}

const sfxButtons = getSfxCatalog().map(({ id, category }) => button(
  `a-sfx:${id}`,
  `효과음 · ${SFX_CATEGORY_KO[category] ?? category}`,
  sfxLabel(id),
  () => sfx(id, 1),
))

// ── UI 소리(a-ui) ────────────────────────────────────────────────────────────
const UI_KIND_KO = Object.freeze({
  tap: '탭', confirm: '확인·시작', open: '열기', close: '닫기·뒤로', select: '고르기·탭 전환', toggleOn: '켜기',
  toggleOff: '끄기', slider: '슬라이더 눈금', denied: '거절·잠김', purchase: '구매·보상', cardPick: '카드 고르기', advance: '대사 넘기기',
})
const uiButtons = UI_SFX_KINDS.map((kind) => button(`a-ui:${kind}`, 'UI 소리', `UI · ${UI_KIND_KO[kind] ?? kind}`, () => emitUiSfx(kind)))

// ── 음악(a-bgm) ──────────────────────────────────────────────────────────────
// 판이 새로 열리면(gameKey) 라디오 곡과 시장 환경음을 놓는다 — 판 BGM이 이어받고 두 곡이 겹치지 않는다.
let runWatchInstalled = false
let ambienceHandle = null
function watchRunStart() {
  if (runWatchInstalled) return
  runWatchInstalled = true
  useGameStore.subscribe((s) => s.gameKey, () => {
    try { if (roomRadio.getState().trackId != null) roomRadio.stop() } catch { /* 오디오는 판을 막지 않는다 */ }
    stopAmbience()
  })
}

export function trackLabel(track) {
  const name = ko[`musicRoom.track.${track.id}`] ?? `곡 ${track.id}`
  const where = track.id === 'opening' ? '타이틀' : track.id === 'lobby' ? '로비'
    : track.stageNumbers.length ? `스테이지 ${track.stageNumbers.join('·')}` : ''
  return where ? `${name} (${where})` : name
}

function radioStateText() {
  const { trackId, soundingId } = roomRadio.getState()
  const track = (id) => ROOM_RADIO_TRACKS.find((t) => t.id === id)
  const sounding = ROOM_RADIO_TRACKS.filter((t) => isStreamingBgmPlaying(t.url)).map((t) => t.id)
  return [
    `고른 곡: ${trackId ? trackLabel(track(trackId)) : '없음(로비 곡)'}`,
    `실제로 나는 라디오 곡: ${soundingId ?? '없음'}`,
    `지금 소리 나는 곡 수: ${sounding.length} (${sounding.join(', ') || '없음'})`,
    sounding.length === 1 ? '정상: 한 곡만 나옵니다.' : sounding.length === 0 ? '주의: 아무 곡도 안 나옵니다(곡을 불러오는 중일 수 있음).' : '주의: 두 곡 이상이 겹쳐 나옵니다.',
  ].join('\n')
}

const bgmButtons = [
  ...ROOM_RADIO_TRACKS.map((track) => button(`a-bgm:${track.id}`, '음악 곡 바꾸기', trackLabel(track), (ctx) => {
    watchRunStart()
    roomRadio.play(track.id)
    ctx?.toast?.(`음악: ${trackLabel(track)}`)
  })),
  button('a-bgm-stop', '음악 곡 바꾸기', '음악 끄기 → 로비 곡으로', (ctx) => {
    roomRadio.stop()
    ctx?.toast?.('로비 곡으로 돌아갑니다 (무음 없음)')
  }),
  button('a-bgm-handover', '음악 곡 바꾸기', '이어짐 검사: 곡 바꾸기 5번 연타', (ctx) => {
    watchRunStart()
    for (let i = 0; i < 5; i += 1) setTimeout(() => roomRadio.next(), i * 300)
    setTimeout(() => ctx?.info?.('음악 이어짐 검사', radioStateText()), 5000)
    ctx?.toast?.('곡을 5번 바꿉니다. 5초 뒤 결과')
  }),
  button('a-bgm-state', '음악 곡 바꾸기', '지금 음악 상태 보기', (ctx) => ctx?.info?.('음악 상태', radioStateText())),
]

// ── 말소리(a-voice) ──────────────────────────────────────────────────────────
// 프로필마다 대표 대사. 새 프로필은 첫 인트로 대사로 들어 본다.
const VOICE_SAMPLES = Object.freeze({
  protagonistIntro: { ko: '로자리 말소리 (보통)', line: 'intro.stage1.001', volume: 1 },
  protagonistUrgent: { ko: '로자리 말소리 (다급)', line: 'intro.stage1.003', volume: 1 },
  matilda: { ko: '마틸다 목소리 (여자아이)', line: 'matilda.entry', volume: 0.92, delayMs: 180 },
})

function speak(ctx, lineId, profile, { volume = 1, delayMs = 0 } = {}) {
  const text = getDialogueText(lineId, 'ko')
  playDialogueVoice(text, profile, { volume, delayMs })
  ctx?.toast?.(text)
}

const voiceButtons = Object.keys(DIALOGUE_VOICE_PROFILES).map((profile) => {
  const sample = VOICE_SAMPLES[profile] ?? { ko: `말소리 · ${profile}`, line: getPoolIds('intro', 'ko')[0], volume: 1 }
  return button(`a-voice:${profile}`, '말소리', sample.ko, (ctx) => speak(ctx, sample.line, profile, sample))
})

// 대사 묶음을 한 줄씩 넘겨 듣기. 마틸다 대사는 마틸다 목소리로.
const VOICE_POOLS = Object.freeze([
  ['intro', '스테이지 인트로', 'protagonistIntro'],
  ['story', '스토리', 'protagonistIntro'],
  ['ending', '엔딩', 'protagonistIntro'],
  ['matilda', '마틸다', 'matilda'],
])
const poolCursor = new Map()
const voicePoolButtons = VOICE_POOLS.map(([prefix, name, profile]) => button(`a-voice-pool:${prefix}`, '말소리', `${name} 대사 다음 줄 (${getPoolIds(prefix, 'ko').length}줄)`, (ctx) => {
  const ids = getPoolIds(prefix, 'ko')
  if (!ids.length) { ctx?.toast?.('대사가 없습니다'); return }
  const index = (poolCursor.get(prefix) ?? -1) + 1
  poolCursor.set(prefix, index % ids.length)
  const opts = profile === 'matilda' ? { volume: 0.92, delayMs: 180 } : { volume: 1 }
  speak(ctx, ids[index % ids.length], profile, opts)
}))

const voiceStop = button('a-voice-stop', '말소리', '말소리 멈추기', () => stopDialogueVoice())

// ── 마틸다(a-matilda) — 값은 HUD.jsx / Enemy.jsx의 실제 호출과 같다 ─────────────
// HUD.jsx MATILDA_COUNTDOWN_SECONDS = 5(내보내지 않음): 5·4·3·2초에 tick, 1초에 end, 모두 0.7.
export const MATILDA_COUNTDOWN_SECONDS = 5
const matildaButtons = [
  button('a-matilda:countdown', '마틸다', '마틸다 카운트다운 (5초)', () => sequence(
    Array.from({ length: MATILDA_COUNTDOWN_SECONDS }, (_, i) => [i * 1000, () => sfx(i === MATILDA_COUNTDOWN_SECONDS - 1 ? 'matildaCountdownEnd' : 'matildaWarningTick', 0.7)]),
  )),
  button('a-matilda:spawn', '마틸다', '마틸다 등장 (소리 + 여자아이 목소리)', (ctx) => {
    sfx('matildaSpawn', 0.72)
    speak(ctx, 'matilda.entry', 'matilda', { delayMs: 180, volume: 0.92 })
  }),
  button('a-matilda:dash', '마틸다', '마틸다 돌진', () => sfx('matildaDash', 0.76)),
  button('a-matilda:dash-back', '마틸다', '마틸다 돌진 (되돌아오기, 작게)', () => sfx('matildaDash', 0.52)),
  button('a-matilda:laugh', '마틸다', '마틸다 웃음 · 2.5초 간격', () => sfx('matildaLaugh', 0.82)),
  button('a-matilda:caught', '마틸다', '마틸다에게 잡힘 (소리 + 목소리)', (ctx) => {
    sfx('matildaDeath', 0.95)
    speak(ctx, 'matilda.death', 'matilda', { delayMs: 180, volume: 0.92 })
  }),
]

// ── 판 사건(a-events) — 소리 id만 낸다(게임 로직은 부르지 않는다) ─────────────
const eventButtons = [
  button('a-events:boss-warning', '판 사건', '보스 경고음 3번', () => sequence([0, 1000, 2000].map((ms) => [ms, () => sfx('bossWarning', 0.5)]))),
  button('a-events:formation-warning', '판 사건', '대형 편대 경고음', () => sfx('bossWarning', 0.6)),
  button('a-events:boss-clear', '판 사건', '보스 처치 → 징글 → 스테이지 클리어', () => sequence([
    [0, () => sfx('bossDeath')], [600, () => sfx('bossClearJingle')], [2600, () => sfx('stageClear')],
  ])),
  button('a-events:player-hit', '판 사건', '로자리 피격', () => sfx('playerHit')),
  button('a-events:player-death', '판 사건', '로자리 사망', () => sfx('playerDeath')),
  button('a-events:gameover', '판 사건', '게임오버', () => sfx('gameOver')),
  button('a-events:portal', '판 사건', '탈출구 등장 → 빨려들기 → 탈출', () => sequence([
    [0, () => sfx('portalAppear')], [1200, () => sfx('portalSuction')], [2400, () => sfx('escapePortalClear')],
  ])),
  // SlteraEvent.jsx 음량. 시간은 실제 통과 상태에서 오므로 대략값이다.
  button('a-events:sltera-pass', '판 사건', '슬테라 지나가기 (엔진·뒤집기·착지·가속, 시간은 대략)', () => sequence([
    [0, () => sfx('slteraEngine', 0.6, 1)], [500, () => sfx('slteraFlip', 0.6, 1)],
    [1250, () => sfx('slteraLand', 0.8, 1)], [1700, () => sfx('slteraBoost', 0.75, 1)],
  ])),
  button('a-events:sltera-crash', '판 사건', '슬테라 쾅 (좀비 치기)', () => sfx('slteraCrash', 0.85, 0.95)),
  button('a-events:bus', '판 사건', '학원 버스 경적 → 통과 (스7)', () => sequence([
    [0, () => emitSfx(getStage7BusHornCue())], [1100, () => emitSfx(getStage7BusPassCue(3100))],
  ])),
  button('a-events:b11-van', '판 사건', 'B11 학원 승합차 경적', () => sfx('b11VanHorn', 0.8)),
  button('a-events:sleigh', '판 사건', '산타 썰매 방울 · 2초 간격', () => sfx('santaSleighBells', 0.55)),
  button('a-events:zombie-death', '판 사건', '좀비 사망 (무작위 5종 중)', () => sfx(randomZombieDeathSfxId())),
  ...ZOMBIE_DEATH_SFX_IDS.map((id, i) => button(`a-events:zombie-death-${id}`, '판 사건', `좀비 사망 ${i + 1} (${id})`, () => sfx(id))),
]

// ── 좀비별 행동 소리(실제 음높이·음량) ─────────────────────────────────────────
const MOMENT_KO = Object.freeze({ spawn: '등장', telegraph: '예고', attack: '공격', death: '사망', hit: '맞히기', fire: '발사', windup: '예고', active: '공격' })
const BEHAVIOR_KO = Object.freeze({
  ring: '고리', dash: '돌진', lob: '던지기', trail: '자국', pulse: '파동', fan: '부채꼴', rootline: '뿌리선', hop: '뜀뛰기',
  beam: '빔', orbit: '맴돌기', cross: '십자', sidestep: '옆걸음',
})
function cueButtons(prefix, group, table, nameOf) {
  const out = []
  for (const [key, moments] of Object.entries(table)) {
    for (const [moment, cue] of Object.entries(moments)) {
      if (!cue?.id) continue
      out.push(button(`${prefix}:${key}:${moment}`, group, `${nameOf(key)} · ${MOMENT_KO[moment] ?? moment}`, () => sfx(cue.id, cue.volume, cue.rate)))
    }
  }
  return out
}
const enemyCueButtons = [
  ...cueButtons('a-enemy', '좀비별 소리 (게임과 같은 음높이)', ENEMY_ABILITY_SFX, zombieName),
  ...cueButtons('a-enemy2', '좀비별 소리 (게임과 같은 음높이)', NOVEL2_ABILITY_SFX, zombieName),
  ...cueButtons('a-enemy-chief', '좀비별 소리 (게임과 같은 음높이)', MARKET_CHIEF_ABILITY_SFX, zombieName),
  ...cueButtons('a-behavior', '확장 좀비 행동 소리 (스6~)', EXPANSION_BEHAVIOR_SFX, (k) => `행동 ${BEHAVIOR_KO[k] ?? k}`),
]

// ── 스테이지 소리(a-stage) — 각 모듈이 내보내는 표에서 만든다 ───────────────────
const KEY_KO = Object.freeze({
  // 스5 호출·B10
  chime: '딩동댕동 차임', start: '마이크 삑', b10_p1: '결재 도장 쾅', b10_p2: '장부 휘두르기', summon: '교무회의 종',
  // 스6 조회
  micFeedback: '마이크 하울링', speechRingPulse: '훈화 고리', schoolChime: '학교 종', relayWhistle: '계주 호루라기', anthemSting: '교가 제창', gateOpen: '정문 열림',
  // 스6 운동회 축하
  multiKill: '여러 마리 처치 함성', chiefDown: '대장 처치 북', bossDown: '교장 처치 함성', finishTape: '결승 테이프',
  // 노점·주인
  bump: '노점 부딪힘', smash: '노점 부서짐', rush: '주인 돌진', telegraph: '난타 예고', tick: '난타 한 대', connect: '난타 마지막', cover: '천막 덮기',
  rage: '격노', sigh: '한숨', shout: '외침',
  // 스8 시장·가게
  saleBell: '세일 종', saleEnd: '세일 끝', shutter: '셔터 드르륵 쾅', popWhistle: '뻥튀기 호루라기', popBlast: '뻥튀기 뻥!', popCall: '뻥튀기 할아버지',
  appear: '가게 버튼 등장', cardOpen: '가게 카드 열기', buy: '사기', refuse: '못 삼', buffStart: '버프 시작', buffEnding: '버프 끝나감',
})
const k = (key) => KEY_KO[key] ?? key

function tableButtons(prefix, group, table, { volume = 1, ui = false } = {}) {
  return Object.entries(table).map(([key, id]) => button(`${prefix}:${key}`, group, `${k(key)} (${id})`,
    () => emitSfx(ui ? { id, volume, ui: true } : { id, volume })))
}

const stageButtons = [
  button('a-stage:s5-call', '스5 교무실', '전교 호출 방송 (차임 → 마이크)', () => sequence([
    [0, () => sfx(STAGE5_CALL_SFX.chime)], [1600, () => sfx(STAGE5_CALL_SFX.start)],
  ])),
  ...tableButtons('a-stage:s5', '스5 교무실', STAGE5_CALL_SFX),
  ...tableButtons('a-stage:b10', '스5 교무실', B10_SFX),
  ...tableButtons('a-stage:s6', '스6 운동장 조회', STAGE6_SFX),
  button('a-stage:s6-announce', '스6 운동회', `종목 안내 방송 (${STAGE6_ANNOUNCE_SFX.id})`, () => sfx(STAGE6_ANNOUNCE_SFX.id, STAGE6_ANNOUNCE_SFX.volume)),
  ...Object.keys(STAGE6_CELEBRATION_SFX).map((moment) => button(`a-stage:s6-cheer:${moment}`, '스6 운동회', k(moment), () => cueStage6Celebration(moment))),
  ...tableButtons('a-stage:stall', '노점·주인 (스3·6·7·8)', STALL_SFX),
  ...Object.entries(VENDOR_VOICE_SFX).flatMap(([voice, table]) => tableButtons(`a-stage:vendor-${voice}`, `노점 주인 목소리 (${voice === 'female' ? '여' : '남'})`, table)),
  button('a-stage:barrage', '노점·주인 (스3·6·7·8)', '백열난타 (예고 → 10대 → 마지막)', () => sequence([
    [0, () => sfx(STALL_SFX.telegraph)],
    ...Array.from({ length: 10 }, (_, i) => [700 + i * 150, () => sfx(STALL_SFX.tick)]),
    [700 + 10 * 150, () => sfx(STALL_SFX.connect)],
  ])),
  ...tableButtons('a-stage:s8', '스8 JY상점가', MARKET_EVENT_SFX),
  button('a-stage:s8-shutter-cue', '스8 JY상점가', '셔터 내리기 (게임 호출)', () => cueShutterDown()),
  button('a-stage:s8-pop-cue', '스8 JY상점가', '뻥튀기 예고 → 뻥! (게임 호출)', () => sequence([[0, () => cuePopCannonWarning()], [2500, () => cuePopCannonBlast()]])),
  ...tableButtons('a-stage:shop', '스8 가게', SHOP_SFX, { volume: 0.4, ui: true }),
]

// ── 시장 환경음(a-ambience) — 브라우저에서 합성(처음 켤 때 몇 초 걸림) ─────────────
function stopAmbience() {
  if (!ambienceHandle) return
  try { ambienceHandle.stop() } catch { /* 이미 멈춤 */ }
  ambienceHandle = null
}
const ambienceButtons = [
  button('a-ambience:on', '시장 환경음 (스8)', '시장 환경음 켜기', (ctx) => {
    watchRunStart()
    if (!ambienceHandle) ambienceHandle = startMarketAmbience()
    ambienceHandle.setLevel?.(1)
    ctx?.toast?.('시장 환경음 켜는 중 (처음엔 몇 초 걸립니다)')
  }),
  button('a-ambience:duck', '시장 환경음 (스8)', `시장 환경음 줄이기 (${MARKET_AMBIENCE_DUCK_LEVEL})`, () => ambienceHandle?.setLevel?.(MARKET_AMBIENCE_DUCK_LEVEL)),
  button('a-ambience:off', '시장 환경음 (스8)', '시장 환경음 끄기', () => stopAmbience()),
]

// ── 난전 겹침(a-crowd): 300ms 안에 전투 소리 20개 — 전투 상한 6(사망 2칸 예약)·쿨다운·헤드룸을 듣는다 ──
export const CROWD_MIX = Object.freeze(['pencilHit', 'starlinkHit', 'stunGunHit', 'criticalHit', ...ZOMBIE_DEATH_SFX_IDS])
const crowdButton = button('a-crowd', '난전·점검', '난전 소리 겹침 (0.3초에 20개)', () => {
  for (let i = 0; i < 20; i += 1) setTimeout(() => sfx(CROWD_MIX[i % CROWD_MIX.length]), Math.round((i * 300) / 20))
})

// ── 보스 쇼타임(a-showtime / b-showtime) ──────────────────────────────────────
// Lobby.jsx BOSS_SHOWTIME의 소리 목록 사본(Lobby.jsx를 import하면 로비·설정 모달이 테스트 청크로 들어온다).
// audio.coverage 테스트가 Lobby.jsx 원본과 같은지 글자로 비교한다.
export const BOSS_SHOWTIME_CUES = Object.freeze({
  B01: { label: '돌진!', sounds: [{ id: 'bossRoar', volume: 0.9, rate: 0.9 }, { id: 'bossSpawn', volume: 0.62, delay: 170 }] },
  B02: { label: '출석부 내려찍기!', sounds: [{ id: 'zombieTankGroan', volume: 0.78, rate: 1.12 }, { id: 'zombieRangedShoot', volume: 0.52, delay: 210, rate: 0.9 }] },
  B03: { label: '근육 포즈!', sounds: [{ id: 'zombieChargeRoar', volume: 0.82, rate: 0.82 }, { id: 'zombieGiantThud', volume: 0.72, delay: 240, rate: 1.05 }] },
  B04: { label: '국자 휘두르기!', sounds: [{ id: 'zombieTankGroan', volume: 0.78, rate: 0.95 }, { id: 'zombieGiantThud', volume: 0.66, delay: 220, rate: 1.1 }] },
  B10: { label: '결재!', sounds: [{ id: 'b10StampSlam', volume: 0.8 }] },
  B05: { label: '훈화 시작!', sounds: [{ id: 'stage6MicFeedback', volume: 0.6 }] },
  B11: { label: '차량 호출!', sounds: [{ id: 'b11BusCall', volume: 0.8 }] },
  B12: { label: '주판알 튕기기!', sounds: [{ id: 'b12AbacusWindup', volume: 0.75 }, { id: 'b12AbacusFlick', volume: 0.75, delay: 300 }] },
})

// 로비 카드와 같은 재생(Lobby.jsx StageCard: delay가 있으면 setTimeout, playSfx 직접).
export function playBossShowtime(bossType) {
  const cues = BOSS_SHOWTIME_CUES[bossType]?.sounds ?? BOSS_SHOWTIME_CUES.B01.sounds
  for (const { id, volume, delay = 0, rate = 1 } of cues) {
    if (delay) setTimeout(() => playSfx(id, volume, { rate }), delay)
    else playSfx(id, volume, { rate })
  }
}

const showtimeButtons = Object.entries(BOSS_SHOWTIME_CUES).flatMap(([type, entry]) => [
  button(`a-showtime:${type}`, '보스 쇼타임 (로비 카드)', `${zombieName(type)} 「${entry.label}」`, () => playBossShowtime(type)),
  button(`b-showtime:${type}`, '로비 보스 쇼타임 소리', `${zombieName(type)} 「${entry.label}」`, () => playBossShowtime(type), 'bosses'),
])

// ── 전체 소리 파일 점검(a-check) ──────────────────────────────────────────────
let checkRunning = false
async function runFileCheck(ctx) {
  if (checkRunning) { ctx?.toast?.('점검이 이미 진행 중입니다'); return }
  checkRunning = true
  ctx?.toast?.('전체 소리 파일을 받아 풀어 봅니다 (약 2MB)')
  try {
    const result = await runAudioDiagnostics({
      audioContext: getSharedAudioContext(),
      onProgress: ({ completed, total }) => { if (completed % 25 === 0 || completed === total) ctx?.toast?.(`소리 파일 점검 ${completed}/${total}`) },
    })
    const rows = result.rows ?? []
    const errors = rows.filter((r) => r.status === 'error')
    const clipped = rows.filter((r) => r.hasSampleOvers)
    const lines = [
      `결과: ${result.status}`,
      `정상 ${result.okCount ?? 0} · 오류 ${result.errorCount ?? errors.length} · 전체 ${rows.length}`,
    ]
    if (result.catalog && result.catalog.valid === false) {
      lines.push(`목록 개수 검사 실패: 기대 ${result.catalog.expectedCount}, 실제 ${result.catalog.actualCount} (audioDiagnostics.js의 개수 상수를 올려야 합니다)`)
    }
    if (errors.length) lines.push('', '오류:', ...errors.slice(0, 40).map((r) => `${r.logicalId}: ${r.error}`))
    if (clipped.length) lines.push('', '클리핑(1.0 넘는 샘플):', ...clipped.map((r) => r.logicalId))
    ctx?.info?.('전체 소리 파일 점검', lines.join('\n'))
  } catch (error) {
    ctx?.info?.('전체 소리 파일 점검 — 오류', String(error?.message || error))
  } finally {
    checkRunning = false
  }
}
const checkButton = button('a-check', '난전·점검', '전체 소리 파일 점검 (약 2MB 받기)', (ctx) => { void runFileCheck(ctx) })

// ── 누를 때 UI 탭 소리를 빼기 ────────────────────────────────────────────────
// TestPage의 버튼은 data-qa-button={id}를 단다. 문서(document) capture 단계의 UI 소리 리스너보다 먼저 도는
// window capture 단계에서 이 파일의 버튼에 data-ui-sfx="none"을 달아, 듣는 소리에 '뿅'이 겹치지 않게 한다.
const AUDIO_BUTTONS = [
  ...sfxButtons, ...uiButtons, ...bgmButtons, ...voiceButtons, ...voicePoolButtons, voiceStop, ...matildaButtons,
  ...eventButtons, ...enemyCueButtons, ...stageButtons, ...ambienceButtons, crowdButton, ...showtimeButtons, checkButton,
]
export const SILENT_TAP_BUTTON_IDS = new Set(AUDIO_BUTTONS.map((b) => b.id))

export function markSilentTap(target) {
  const el = target?.closest?.('[data-qa-button]')
  if (el && SILENT_TAP_BUTTON_IDS.has(el.getAttribute('data-qa-button'))) el.setAttribute(UI_SFX_ATTR, 'none')
}

let silentTapInstalled = false
function installSilentTap() {
  if (silentTapInstalled || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
  silentTapInstalled = true
  const onPress = (event) => { try { markSilentTap(event.target) } catch { /* 표시 실패는 소리 하나 겹칠 뿐 */ } }
  window.addEventListener('pointerdown', onPress, true)
  window.addEventListener('click', onPress, true)
}
installSilentTap()

export default AUDIO_BUTTONS
