// 판 도중 처음 받는 파일이 없게(2026-12-20 Terry "게임중에 로딩이 일어나면 안된다").
//
// A24 실측(QA 빌드 8bc0a09b): 효과음은 처음 울릴 때 받고 디코드했고(판 하나에 ogg 20~30개를 싸움 도중 받았다),
// 레벨업 카드의 무기 아이콘·로사리 그림은 첫 레벨업 때 받았고, 마틸다 목소리 조각은 첫 대사 때 받았고,
// 스테이지 곡은 재생 도중 나머지를 다시 받았다(스6 27초, 스7 19초).
// 스테이지 진입 예열(StageEntryRuntimeDiagnostics)이 로딩 화면을 덮은 채 이 약속을 기다린다(예열 시간 상한 안에서 — 넘으면 그대로 시작).
// 한 번 받은 것은 세션 내내 캐시에 남으므로 두 번째 스테이지부터는 바로 끝난다. 절대 reject·throw하지 않는다.
//
// 효과음은 196개 전부(ogg 약 1.27 MB, 디코드 약 91초 분량 ≈ 48 kHz 모노 17.5 MB)를 받는다 — 스테이지별로 좁히지 않는다(soundmini 2026-12-20):
// 같은 실측에서 스6 판이 슬테라 효과음 4종을, 스7 판이 스6 계주 호루라기를 울렸다. 소리는 무기·좀비·QA 점프·계절 좀비를 따라
// 스테이지를 넘나들어서 목록을 좁히면 빠진 소리가 판 도중 받아진다(이 규칙이 막으려는 바로 그 일). 비용은 세션 첫 진입 한 번뿐이고
// (이미 받은 Howl은 건너뛴다), 디코드 버퍼는 지연 로드로도 판 몇 번이면 결국 같은 크기가 된다.
import { SOUND_MAP, preloadSfxReady } from './sfxRegistry.js'
import { DIALOGUE_VOICE_PROFILES, loadGrainBuffers } from './dialogueVoice.js'
import { getSharedAudioContext } from './sharedAudioContext.js'
import { prefetchBgmList } from './bgmPrefetch.js'
import { getStageRunBgmUrls } from '../components/Stage1Bgm.jsx'
import { useLoader } from '@react-three/fiber'
import * as THREE from 'three'
import { getStageEntryModelUrls, getStageEntryTextureUrls } from './stageEntryPreload.js'
import { getStageAssetLoader } from './stageAssetLoaders.js'
import { getStageQuestDefinitions } from './quests.js'
import { t as translate } from './i18n.js'

// HUD·레벨업 카드·대화 초상·탈출 그림(HUD.jsx와 같은 파일 → 같은 해시 URL).
const UI_IMAGE_MODULES = import.meta.glob([
  '../assets/weapon_icon/*.{webp,svg}',
  '../assets/character/*.{webp,jpg}',
  '../assets/ui/mascots/*.webp',
  '../assets/escape_success.webp',
], { eager: true, import: 'default' })

export const STAGE_ENTRY_UI_IMAGE_URLS = Object.freeze([...new Set(Object.values(UI_IMAGE_MODULES))].filter((url) => typeof url === 'string'))
export const STAGE_ENTRY_SFX_IDS = Object.freeze(Object.keys(SOUND_MAP))

// 퀘스트 알림·대화의 다음 행동 줄(HUD.jsx questPopupNextAction)만 쓰는 글꼴. unicode-range 조각이라 글자를 줘야 그 조각이 받아진다 —
// 첫 퀘스트 대화 때 판 도중 받았다(2026-12-22 실측, 스1). 그 스테이지 퀘스트가 지금 언어로 띄울 글자를 전부 모은다.
export const QUEST_ACTION_FONT = '800 16px "Nanum Myeongjo"'
export function getStageQuestActionText(stageId) {
  const quests = getStageQuestDefinitions(stageId)
  if (quests.length === 0) return ''
  const templates = ['hud.questToastNextObjective', 'hud.questToastRewardReceived', 'hud.questToastNextInstall', 'hud.questToastNextReturn'].map((key) => translate(key))
  const lines = quests.flatMap((quest) => [
    translate(`quest.${quest.id}.objective`, null, quest.objective),
    translate(`quest.${quest.id}.target`, null, quest.completion?.name),
    translate(`quest.${quest.id}.giver`, null, quest.completion?.name),
  ])
  return [...new Set([...templates, ...lines, '0123456789'].join(''))].join('')
}

/**
 * 그 스테이지 진입 로딩이 받는 목록. bgmUrls = 그 판에서 바뀔 수 있는 곡 전부(Stage1Bgm.getStageRunBgmUrls).
 * textureUrls·modelUrls = 그 보드가 읽는 파일(스테이지 데이터 entryAssets + 판 공통, lib/stageEntryPreload.js).
 */
export function getStageEntryRunAssetPlan(stageId) {
  let bgmUrls = []
  try { bgmUrls = getStageRunBgmUrls(stageId) } catch { /* 곡은 예전처럼 스트리밍 */ }
  return {
    sfxIds: STAGE_ENTRY_SFX_IDS,
    bgmUrls,
    imageUrls: STAGE_ENTRY_UI_IMAGE_URLS,
    textureUrls: getStageEntryTextureUrls(stageId),
    modelUrls: getStageEntryModelUrls(stageId),
  }
}

// 보드 파일 하나를 "게임이 쓰는 그 객체"로 준비한다. 그 파일을 읽는 모듈이 등록한 방법(lib/stageAssetLoaders.js)이 있으면 그것 —
// 모듈 캐시 텍스처가 그림을 받은 순간, 공유 GLB 로더가 파싱을 끝낸 순간에 끝난다. 없으면 텍스처는 R3F useLoader 캐시(ClassroomFloor·
// IndoorFloorArt·스폰 연기가 같은 키로 읽는다)에 넣고 같은 파일 받기 + 디코드를 기다린다. 모델은 등록이 반드시 있다(감시 테스트).
function loadBoardAsset(url, kind) {
  const registered = getStageAssetLoader(url)
  if (registered) return registered.load(url)
  if (kind === 'texture') {
    try { useLoader.preload(THREE.TextureLoader, url) } catch { /* 마운트가 다시 받는다 */ }
    return decodeImage(url)
  }
  return typeof fetch === 'function' ? fetch(url).then((response) => response.arrayBuffer()) : undefined
}

// 디코드한 그림을 붙잡아 둔다(놓으면 브라우저가 디코드 결과를 버릴 수 있다).
const decodedImages = new Map()
function decodeImage(url) {
  if (decodedImages.has(url)) return decodedImages.get(url).done
  const image = new Image()
  image.decoding = 'async'
  image.src = url
  const done = (typeof image.decode === 'function' ? image.decode() : Promise.resolve()).then(() => undefined, () => undefined)
  decodedImages.set(url, { image, done })
  return done
}

export function preloadStageEntryRunAssets(stageId) {
  if (typeof window === 'undefined' || typeof Image === 'undefined' || import.meta.env?.MODE === 'test') return Promise.resolve()
  const plan = getStageEntryRunAssetPlan(stageId)
  const jobs = []
  // 디코드는 멈춰 있는(suspended) AudioContext에서도 된다 — 재생만 첫 터치 뒤에 풀린다(Howler autoUnlock 그대로).
  // 이미 만들어진 Howl·목소리 약속은 그대로 다시 쓴다: 지연 로드와 겹쳐도 두 번 받거나 두 번 디코드하지 않는다.
  try { jobs.push(preloadSfxReady(plan.sfxIds)) } catch { /* 첫 재생이 다시 받는다 */ }
  try {
    const context = getSharedAudioContext()
    // 마틸다 = 아이 목소리 녹음 조각(scripts/generate_matilda_girl_voice.mjs). 같은 프로필·같은 문맥이라 대사가 이 버퍼를 그대로 쓴다.
    if (context) jobs.push(loadGrainBuffers(context, DIALOGUE_VOICE_PROFILES.matilda))
  } catch { /* 첫 대사가 다시 받는다 */ }
  try { jobs.push(prefetchBgmList(plan.bgmUrls)) } catch { /* 곡은 예전처럼 스트리밍 */ }
  for (const url of plan.imageUrls) {
    try { jobs.push(decodeImage(url)) } catch { /* 첫 표시 때 받는다 */ }
  }
  const questText = getStageQuestActionText(stageId)
  if (questText) {
    try { jobs.push(document.fonts?.load(QUEST_ACTION_FONT, questText)) } catch { /* 첫 퀘스트 알림이 받는다 */ }
  }
  // 보드 텍스처·GLB: 셰이더 예열·텍스처 업로드(StageEntryRuntimeDiagnostics)가 이 약속 뒤에 돈다 — 느린 폰에서 판 도중 첫 업로드·파싱 없음.
  for (const url of plan.textureUrls) {
    try { jobs.push(loadBoardAsset(url, 'texture')) } catch { /* 첫 그리기 때 받는다 */ }
  }
  for (const url of plan.modelUrls) {
    try { jobs.push(loadBoardAsset(url, 'model')) } catch { /* 환경이 다시 받는다 */ }
  }
  return Promise.all(jobs.map((job) => Promise.resolve(job).catch(() => undefined))).then(() => undefined)
}
