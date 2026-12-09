// Zombie encyclopedia progress layer.
// Encounter persistence lives only in Firebase users/{uid}.progress.encounteredZombieTypes.
import { ENEMY_TYPE_NAMES } from './enemyEntityPool.js'
import { isFirebaseProgressHydrated, peekFirebaseProgress, readFirebasePlayerProgress, updateFirebasePlayerProgress } from './firebaseProgress.js'
import { noteStageSlotEncounter } from './stageSlot.js'
import { t } from './i18n.js'
import { isQaSandboxRunActive } from './qaSandbox.js'
import { noteTitleBossMet } from './titleBossLineup.js'
import { VILLAGE_LABELS_KO } from './villageZombieContent.js'
import { MARKET_LABELS_KO } from './marketZombieContent.js'

export const ZOMBIE_ENCOUNTER_STORAGE_KEY = 'school_survivor:zombieEncounters'

const ZOMBIE_TYPE_LABELS = Object.freeze({
  E01: '초록 좀비',
  E02: '덩치 좀비',
  E03: '달리기 좀비',
  E04: '투척 좀비',
  E05: '돌진 좀비',
  E06: '거대 좀비',
  RZL: '런좀비 리더',
  RZC: '런좀비',
  RZT: '트렌치코트 좀비',
  RZG: '경비 좀비',
  E07: '웃는얼굴 좀비',
  E08: '코인 몬스터',
  B01: '수학 선생님 좀비',
  B02: '복도 선생님 좀비',
  B03: '체육 선생님 좀비',
  B04: '주방장 좀비',
  E19: '조회 줄서기 좀비',
  E20: '국민체조 좀비',
  E21: '계주 바통 좀비',
  E22: '배양액 좀비',
  E23: '자석실험 좀비',
  E24: '보안경돌격 좀비',
  E25: '분무정원 좀비',
  E26: '덩굴견인 좀비',
  E27: '종자도약 좀비',
  E28: '조명기사 좀비',
  E29: '리본무용 좀비',
  E30: '북채행진 좀비',
  E31: '전선수리 좀비',
  E32: '풍향계질주 좀비',
  E33: '축전지운반 좀비',
  B05: '교장 선생님 좀비',
  B06: '융합과학교사',
  B07: '온실관리장',
  B08: '가면지휘자',
  B09: '폭풍교장',
  // Stage 5 보스(spec56 B §6-2). 게임 풀 등록(enemyEntityPool, levelmini)보다 먼저 저장 id로 고정한다.
  B10: '교감 좀비',
  // Track B 신규 일반 좀비 12종(typeCode 37~48). 한국어 정본은
  // Planner/stage_zombie_original_concepts_20261025.md의 개념명이다.
  // en/ja 표시명은 locales/{en,ja}.js의 zombie.<ID> 키가 덮어쓴다.
  E34: '박자접기형',
  E35: '모서리비껴형',
  E36: '반걸음되짚기형',
  E37: '빗금엇갈림형',
  E38: '빈칸반응형',
  E39: '선끝접기형',
  E40: '중심축비틀기형',
  E41: '쌍박자교대형',
  E42: '반원발맞춤형',
  E43: '엇높이교차형',
  E44: '발맞춤후퇴형',
  E45: '무게중심넘김형',
  // 투사체 좀비 1차 15종(E46~E60, typeCode 49~63)과 2차 10종(E61~E70, typeCode 65~74).
  // 한국어 정본은 lib/projectileZombieVisuals.js의 label이다. en/ja는 locales의 zombie.<ID>.
  // 이 표에 넣으면 도감·조우 기록 대상이 된다 — database.rules.json의 encounteredZombieTypes 허용 목록과 반드시 같이 바꾼다.
  E46: '지우개튕김 좀비',
  E47: '종이비행기 좀비',
  E48: '부메랑자 좀비',
  E49: '양동이청소 좀비',
  E50: '배구스파이크 좀비',
  E51: '합창지휘 좀비',
  E52: '플라스크분열 좀비',
  E53: '물감뿌림 좀비',
  E54: '확성기방송 좀비',
  E55: '강속구 야구부 좀비',
  E56: '보건실 좀비',
  E57: '출석부 생활지도 좀비',
  E58: '줄넘기 매복 좀비',
  E59: '우유당번 좀비',
  E60: '배수구잠복 좀비',
  E61: '급식판 좀비',
  E62: '셔틀런 좀비',
  E63: '마이크줄 좀비',
  E64: '분필가루 좀비',
  E65: '시험감독 좀비',
  E66: '플라나리아 좀비',
  E67: '학생회방패 좀비',
  E68: '지구본 좀비',
  E69: '도미노 좀비',
  E70: '술래 좀비',
  // 블록 좀비 18종(E71~E88, typeCode 76~93, 2026-11-14). 한국어 정본은 lib/blockyZombieRoster.js의 label이다.
  E71: '학예회 닌자 좀비',
  E72: '교통지도 좀비',
  E73: '해적 분장 좀비',
  E74: '로봇부 번개 좀비',
  E75: '로봇부 하트 좀비',
  E76: '연극부 오크 좀비',
  E77: '충돌실험 인형 좀비',
  E78: '텃밭 할아버지 좀비',
  E79: '학부모회장 좀비',
  E80: '축제 부채 좀비',
  E81: 'PC방 게이머 좀비',
  E82: '씨름부 좀비',
  E83: '응원단장 좀비',
  E84: '영양사 좀비',
  E85: '매점 아저씨 좀비',
  E86: '장학사 좀비',
  E87: '오리엔티어링부 좀비',
  E88: '육상부 좀비',
  // 2차 신규 좀비 18종(E89~E106, typeCode 94~111, 2026-11-14). 한국어 정본은 lib/novelZombie2Content.js NOVEL2_LABELS_KO와 같다.
  // database.rules.json encounteredZombieTypes 허용 목록과 반드시 같이 바꾼다.
  E89: '반장 좀비',
  E90: '숙제 걷기 당번 좀비',
  E91: '교과서 미믹',
  E92: '복도 기차놀이 기관사 좀비',
  E93: '그림자밟기 좀비',
  E94: '대걸레 밀기 좀비',
  E95: '긴줄넘기 듀오',
  E96: '드리블 좀비',
  E97: '뜀틀 좀비',
  E98: '대식가 좀비',
  E99: '압력밥솥 좀비',
  E100: '찹쌀떡 좀비',
  E101: '복사기 좀비',
  E102: '회전의자 좀비',
  E103: '커피 셔틀 좀비',
  E104: '공굴리기 대장 좀비',
  E105: '2인3각 좀비',
  E106: '기마전 좀비',
})

export const ZOMBIE_ENCYCLOPEDIA_TYPES = Object.freeze(
  // Persistence IDs are stable even before the gameplay pool registration lands.
  [...new Set([...ENEMY_TYPE_NAMES, 'E19', 'E20', 'E21', 'E22', 'E23', 'E24', 'E25', 'E26', 'E27', 'E28', 'E29', 'E30', 'E31', 'E32', 'E33', 'B05', 'B06', 'B07', 'B08', 'B09', 'B10'])]
    .filter((type) => type && ZOMBIE_TYPE_LABELS[type]),
)

const ZOMBIE_TYPE_SET = new Set(ZOMBIE_ENCYCLOPEDIA_TYPES)

export function isKnownZombieType(type) {
  return ZOMBIE_TYPE_SET.has(type)
}

// 한국어 정본은 위 표, en/ja는 로케일 사전의 zombie.<ID> 키. 번역이 없으면 한국어로 폴백한다.
export function getZombieTypeLabel(type) {
  // Stage 7 마을 좀비·B11(2026-11-29)은 이름 표시(치프 바·첫 등장 알림)만 한다 — 도감 표(ZOMBIE_TYPE_LABELS)에 없어 조우 기록·저장에 들어가지 않는다.
  // Stage 8 시장 좀비·B12(2026-12-05)도 같다 — 개발용 초안이라 도감·조우 저장 밖.
  const korean = ZOMBIE_TYPE_LABELS[type] ?? VILLAGE_LABELS_KO[type] ?? MARKET_LABELS_KO[type]
  if (korean === undefined) return type
  return t(`zombie.${type}`, null, korean)
}

export function normalizeZombieEncounterMap(value) {
  const out = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out
  for (const type of ZOMBIE_ENCYCLOPEDIA_TYPES) {
    if (value[type] === 1 || value[type] === true) out[type] = 1
  }
  return out
}

export function readEncounteredZombieTypes() {
  if (!isFirebaseProgressHydrated()) return new Set()
  const raw = readFirebasePlayerProgress().encounteredZombieTypes ?? {}
  return new Set(Object.keys(normalizeZombieEncounterMap(raw)))
}

export function buildZombieEncyclopediaEntries() {
  const encountered = readEncounteredZombieTypes()
  return ZOMBIE_ENCYCLOPEDIA_TYPES.map((type) => ({
    type,
    label: getZombieTypeLabel(type),
    encountered: encountered.has(type),
  }))
}

// Called on every spawn: an already-seen type costs one property read. A first encounter is
// kept in memory and in the device stage slot; it reaches the cloud with the stage-end save.
// matilda: 마틸다는 B01 몸으로 나오지만 타이틀 보스 "만남"에는 세지 않는다(도감 조우 기록은 지금까지처럼 남는다).
export function recordZombieEncounter(type, matilda = false) {
  // QA 샌드박스 런(DEV 전용 Stage 7 등)은 조우 기록을 남기지 않는다(lib/qaSandbox.js).
  if (isQaSandboxRunActive()) return false
  if (!isKnownZombieType(type)) return false
  // 타이틀 배경 보스 최근 만남(lib/titleBossLineup.js) — 보스가 아니면 글자 비교 한 번으로 끝난다.
  noteTitleBossMet(type, { matilda })
  if (!isFirebaseProgressHydrated()) return false
  if (peekFirebaseProgress('encounteredZombieTypes', type) === 1) return false
  updateFirebasePlayerProgress((progress) => {
    progress.encounteredZombieTypes = { ...normalizeZombieEncounterMap(progress.encounteredZombieTypes), [type]: 1 }
    return progress
  })
  noteStageSlotEncounter(type)
  return true
}
