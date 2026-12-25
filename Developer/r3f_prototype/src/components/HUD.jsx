import { useCallback, useEffect, useState, useMemo, useRef } from 'react'
import '../assets/fonts/nanumMyeongjo.css'
import { useShallow } from 'zustand/react/shallow'
import { useGameStore, STAGE1_INTRO_IDS, getStageIntroIds, selectBusRampageOfferPending } from '../store/useGameStore.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { enemyHandleScratch, enemyPool, joystickDir, playerPos, portalTarget } from '../lib/refs.js'
import { ENEMY_SIZE_MULTIPLIER, ENEMY_STATS } from './Enemy.jsx'
import { getPortalObjective } from '../lib/portalObjective.js'
import { useDialogueRaised, usePlayerEdge } from '../lib/playerScreen.js'
import { canDiscardForUpgrade, MAX_OWNED_WEAPONS, UPGRADE_EFFECTS, isUpgradeAvailable, selectSequentialLevelupChoices } from '../lib/upgrades.js'
import { getAccountUnlockableWeaponIds, WEAPON_CATALOG } from '../lib/weaponCatalog.js'
import { isUnlocked as isWeaponUnlocked } from '../lib/weaponUnlocks.js'
import { buildPlaytestSummary, sendPlaytestSummaryToAssistant } from '../lib/playtestLogger.js'
import { emitSfx } from '../lib/sfxEvents.js'
import {
  MATILDA_KISS_BLOW_MS,
  MATILDA_KISS_GRAYSCALE_DELAY_MS,
  MATILDA_KISS_GRAYSCALE_FADE_MS,
  MATILDA_KISS_HEART_HIT_MS,
  MATILDA_KISS_RESULT_MS,
  beginMatildaKissDeath,
  resetMatildaKissDeath,
  setMatildaKissStage,
} from '../lib/matildaKissDeath.js'
import { emitUiSfx } from '../lib/uiSfx.js'
import { playDialogueVoice, stopDialogueVoice } from '../lib/dialogueVoice.js'
import { PART1_FINAL_STAGE_ID, getClearContinuationStageId, getNextStageId, getStageConfig } from '../lib/stageConfig.js'
import { STAGE2_SPAWN_TELEGRAPHS, STAGE3_SPAWN_TELEGRAPHS, STAGE4_SPAWN_TELEGRAPHS, STAGE5_SPAWN_TELEGRAPHS, STAGE6_SPAWN_TELEGRAPHS } from '../lib/waveTimelines.js'
import { getE04IntroSec } from '../lib/stage2ProjectileRules.js'
import { getRankingScore } from '../lib/rankingScorePolicy.js'
import { formatRunClock, useGameNumber } from '../lib/numberFormat.js'
import { emitCriticalHitScreenShake, isCriticalScreenShakeReduced } from '../lib/criticalScreenShake.js'
import { MATILDA_DIALOGUE_MS } from '../lib/matildaEntryGrace.js'
import { BOSS_TELEGRAPH_LEAD_SEC } from '../lib/spawnCatchUp.js'
import { getDialogueText } from '../dialogues/dialogueStore.js'
import { getQuestDefinition, getStageQuestDefinitions } from '../lib/quests.js'
import { BOSS_PASSIVE_ITEM_UI_CAPACITY, BOSS_PASSIVE_ITEMS, isBossPassiveItemUnlocked } from '../lib/bossPassiveItems.js'
import {
  DEFAULT_STUDIO_TUNING,
  GRAPHICS_STUDIO_TUNING_EVENT,
  loadStudioTunings,
} from '../lib/graphicsStudioConfig.js'
import {
  FIREBASE_STUDIO_RUNTIME_EVENT,
  isFirebaseStudioRuntimeReady,
} from '../lib/studioRuntimeState.js'

const BOSS_PASSIVE_ITEM_ICONS = Object.freeze({
  b01SetSquare: '📐',
  b02CorridorPass: '🚧',
  b03GymWhistle: '📣',
  b04ServingLadle: '🥄',
  b10ApprovalStamp: '📝',
  b05PrincipalMic: '🎤',
})

// 1부 엔딩 컷(스펙 Part C C-8-3): Stage 6 정문 탈출 때마다 결과 패널 위에 3줄. 건너뛰기 항상 표시.
export const PART1_ENDING_IDS = Object.freeze(['ending.part1.001', 'ending.part1.002', 'ending.part1.003'])


// 확장 스테이지 원거리(E04) 도입 경고 문구. stage2·stage4는 기존 공용 문구.
const E04_INTRO_WARNING_KEYS = Object.freeze({
  stage2: 'hud.projectileWarning',
  stage4: 'hud.projectileWarning',
  stage5: 'hud.projectileWarning.stage5',
  stage6: 'hud.stage6.rangedWarning',
})
import { isProjectMaster } from '../lib/projectAdmin.js'
import { schoolButton, schoolPanel, uiBorders, uiPalette, uiShadows, uiType } from '../lib/uiStyle.js'
import { getMissionStatus, isMissionVisible } from '../lib/missionProgress.js'
import { MISSION_BY_ID } from '../lib/missionCatalog.js'
import MissionCompleteToast from './MissionCompleteToast.jsx'
import OutfitUnlockCard from './OutfitUnlockCard.jsx'
import { outfitEffectSummary, outfitName } from '../lib/outfitDisplay.js'
import StageVendingPrompt from './StageVendingPrompt.jsx'
import StageShopHud from './StageShopHud.jsx'
import { hasStageShops } from '../lib/stageShops.js'
import { useViewZoom } from '../lib/viewZoom.js'
import { getShopRunSpend } from '../lib/stageShopUi.js'
import Stage4HazardGuide from './Stage4HazardGuide.jsx'
import Stage5CallGuide from './Stage5CallGuide.jsx'
import B10StampImpactOverlay from './B10StampImpactOverlay.jsx'
import WaveDebutToast from './WaveDebutToast.jsx'
import ExtraPackToast from './ExtraPackToast.jsx'
import Stage6HudCues from './Stage6HudCues.jsx'
import Stage6Programme from './Stage6Programme.jsx'
import Stage7BusSignal from './Stage7BusSignal.jsx'
import { useStage6ClearPanelHold } from './useStage6ClearPanelHold.js'
import ChiefSpawnBanner from './ChiefStatusBar.jsx'
import LobbySettingsModal from './LobbySettingsModal.jsx'
import { milestoneLabel, missionTitle, t as translate, useLocale, useT, weaponLabel } from '../lib/i18n.js'
import { dispatchStarlinkCheatCrash } from './Weapons/Starlink.jsx'
import pencilIconSrc from '../assets/weapon_icon/01_wea_pencil.png.webp'
import rulerIconSrc from '../assets/weapon_icon/02_wea_30ruller.png.webp'
import boxCutterIconSrc from '../assets/weapon_icon/13_wea_boxcutter.webp'
import tumblerIconSrc from '../assets/weapon_icon/03_wea_tumbler.png.webp'
import flaskIconSrc from '../assets/weapon_icon/04_wea_science.png.webp'
import bellIconSrc from '../assets/weapon_icon/05_wea_bell.png.webp'
import stunIconSrc from '../assets/weapon_icon/06_wea_stungun.png.webp'
import onigiriIconSrc from '../assets/weapon_icon/07_wea_onigiri.png.webp'
import miniRosariIconSrc from '../assets/weapon_icon/20_wea_mini_rosari.svg'
import paperPlaneIconSrc from '../assets/weapon_icon/21_wea_paper_plane.svg'
import missileIconSrc from '../assets/weapon_icon/08_wea_extrabattery.png.webp'
import starlinkIconSrc from '../assets/weapon_icon/09_wea_starlink.png.webp'
import compassBladeIconSrc from '../assets/weapon_icon/10_wea_compass.png.webp'
import umbrellaIconSrc from '../assets/weapon_icon/11_wea_umb.png.webp'
import eraserIconSrc from '../assets/weapon_icon/12_wea_eraser.png.webp'
import chibikoIconSrc from '../assets/weapon_icon/14_wea_chibiko.webp'
import hanakoIconSrc from '../assets/weapon_icon/15_wea_hanako.webp'
import inuconIconSrc from '../assets/weapon_icon/19_wea_inucon.webp'
import bikittyCutterIconSrc from '../assets/weapon_icon/17_wea_bikitty_cutter.webp'
import lineDrawIconSrc from '../assets/weapon_icon/18_wea_line_draw.webp'
import sharkMissileIconSrc from '../assets/weapon_icon/14_wea_shark_missile.webp'
import lanternIconSrc from '../assets/weapon_icon/16_wea_lantern.webp'

import laidManPortraitSrc from '../assets/character/laid_man.webp'
import matildaConversationPortraitSrc from '../assets/character/matilda_conversation.webp'
import rosariIntroPortraitSrc from '../assets/character/rosari_intro.jpg'
import escapeSuccessSrc from '../assets/escape_success.webp'
import NikuoCut, { STAGE7_RIDE_LINES, STAGE7_RIDE_QUESTION_KEY, STAGE7_RIDE_RACER_SRC, isNikuoCutStage as isNikuoCutStageFor } from './NikuoCut.jsx'
import BusDriverCut, { isBusDriverCutStage as isBusDriverCutStageFor } from './BusDriverCut.jsx'
import BusRampageHud from './BusRampageHud.jsx'
import HudNotice from './HudNotice.jsx'
import StageBossBar from './StageBossBar.jsx'
import StageShopNotices from './StageShopNotices.jsx'
import { HUD_HEADER_HEIGHT_PX, HUD_PLATE, HUD_SAFE_LEFT, HUD_SAFE_RIGHT, HUD_SAFE_TOP, noticeBox } from '../lib/hudLayout.js'
import { prepareBusRampageAudio } from '../lib/busRampageAudio.js'
import Stage6StoryCut from './Stage6StoryCut.jsx'
import { shouldPlayStage6Story } from '../lib/stage6StoryScene.js'
import ButtonCurrencyIcon from './ButtonCurrencyIcon.jsx'
import { BIKE_BEACH_LEG_STAGE_ID, isBikeBeachLegEnabled, isStage6RacerLegEnabled } from '../lib/slteraRacerBonus.js'
import { BIKE_BEACH_LINES, BIKE_BEACH_QUESTION_KEY, BIKE_BEACH_RACER_SRC } from './NikuoCut.jsx'
import PopupMascotTitle from './PopupMascotTitle.jsx'

const GAMEOVER_TRANSITION_MS = 1000
const NEXT_STAGE_ANSWER_MS = 4000
const QUEST_TRANSIENT_BASE_MS = 2000
const QUEST_TRANSIENT_HALF_MS = QUEST_TRANSIENT_BASE_MS / 2
const MATILDA_COUNTDOWN_SECONDS = 5
const MATILDA_DIALOGUE_NAME = '마틸다'

// 마틸다 접촉 사망 연출 — 손키스 하트 (Terry 2026-11-29, 2026-08-16 정지→흔들림→흑백 연출을 대체).
//   0ms   즉사 판정은 접촉 프레임 그대로(Enemy.jsx → killPlayer). phase가 gameover가 되면 월드가
//         그 자리에서 멈춘다(GameCanvas frameloop='never'). 점수·기록·저장은 이 순간 끝났다.
//   0~380 마틸다가 손을 입술로 → 380ms 손키스(반짝 효과음), 하트가 로사리에게 날아간다.
//   820   하트가 터진다: 팝 + 기존 마틸다 사망 스팅 + 크리티컬 흔들림, 로사리 쓰러짐.
//   940   흑백 페이드(520ms).
//   1500  결과창 — 기존 게임오버 흐름 그대로.
// 시간표 정본은 lib/matildaKissDeath.js 하나다(캔버스 하트 렌더도 같은 시작 시각을 읽는다).
const MATILDA_DEATH_GRAYSCALE_FADE_MS = MATILDA_KISS_GRAYSCALE_FADE_MS
// 새 오디오를 만들지 않는다. 기존 귀여운 효과음 두 개(반짝·팝)를 재사용한다.
const MATILDA_KISS_BLOW_SFX = Object.freeze({ id: 'gagBuffSparkle', volume: 0.8 })
const MATILDA_KISS_POP_SFX = Object.freeze({ id: 'gagBlinkPop', volume: 0.9 })
const MATILDA_DEATH_IMPACT_SFX = Object.freeze({ id: 'matildaDeath', volume: 0.95 })
const DEV_CHEATS_ENABLED = true

// 경고 카운트다운 틱을 같은 값에 두 번 울리지 않게 하는 게이트.
//
// 경고 useMemo들은 phase !== 'playing'이면 null을 돌려주고 elapsed(=elapsedMs)는 pause
// 중 멈춘다. 그래서 일시정지는 N→null(무음), 재개는 null→N이 되는데 N이 멈추기 전과
// 같은 값이라 effect만 다시 돌고 같은 틱이 한 번 더 울렸다. Stage4의 205~210초
// 마틸다 카운트다운에서 특히 나빴다 — 1초 구간의 matildaCountdownEnd는 "지금 나온다"
// 스팅이라, 일시정지를 반복하면 마틸다가 등장하지도 않았는데 계속 울렸다.
//
// 마지막으로 울린 값을 기억해 같은 값은 건너뛴다. gameKey가 바뀌면(= 새 런) 잊는다 —
// 이 리셋이 없으면 다음 런에서 같은 카운트다운 값이 통째로 삼켜진다.
// 새 음원/ID/볼륨을 만들지 않는다. 중복 발행만 끊는 게이트다.
function useWarningCueOncePerValue(value, gameKey, emit) {
  const emitRef = useRef(emit)
  emitRef.current = emit
  const lastEmittedValueRef = useRef(null)
  const lastGameKeyRef = useRef(gameKey)
  useEffect(() => {
    if (lastGameKeyRef.current !== gameKey) {
      lastGameKeyRef.current = gameKey
      lastEmittedValueRef.current = null
    }
    if (value == null) return
    if (lastEmittedValueRef.current === value) return
    lastEmittedValueRef.current = value
    emitRef.current(value)
  }, [value, gameKey])
}


function summonCoinJingleZombieCheat() {
  const stats = ENEMY_STATS.E08
  const dirX = joystickDir.active ? joystickDir.x : 0
  const dirZ = joystickDir.active ? joystickDir.z : 1
  const len = Math.hypot(dirX, dirZ) || 1
  const nx = dirX / len
  const nz = dirZ / len
  const spawned = enemyPool.spawnInto(enemyHandleScratch, {
    type: 'E08',
    x: playerPos.x + nx * 2.2,
    y: 0.42 * stats.scale * ENEMY_SIZE_MULTIPLIER,
    z: playerPos.z + nz * 2.2,
    hp: stats.hp,
    maxHp: stats.hp,
    visualScale: stats.scale * ENEMY_SIZE_MULTIPLIER,
    yaw: Math.atan2(nx, nz) + Math.PI,
  })
  return spawned
}


// 한국어 라벨은 그대로 폴백으로 남기고, 번역은 업그레이드 키(up.<key>.label)로 찾는다.
const damageLabel = (name, weaponKey, upgradeKey) => (w) => {
  const effect = UPGRADE_EFFECTS[upgradeKey]
  const level = (w[weaponKey].level ?? 1) + 1
  if (Number.isFinite(effect.damageMultiplier)) {
    const percent = Math.round((effect.damageMultiplier - 1) * 100)
    return translate(`up.${upgradeKey}.label`, { percent, level }, `${name} +${percent}% (Lv${level})`)
  }
  const amount = effect.dmg
  return translate(`up.${upgradeKey}.label`, { amount, level }, `${name} +${amount} (Lv${level})`)
}

// 대기 시간 카드(종이비행기): 지금 → 고른 뒤 대기 시간(초)을 그대로 보여 준다. 손놀림 패시브가 걸려 있으면 그 값 기준.
const cooldownLabel = (name, weaponKey, upgradeKey) => (w) => {
  const effect = UPGRADE_EFFECTS[upgradeKey]
  const wpn = w[weaponKey]
  const level = (wpn.level ?? 1) + 1
  const sec = (ms) => Math.round(ms / 100) / 10
  const from = sec(wpn.cooldown ?? 0)
  const to = sec(Math.max(effect.floorMs, (wpn.cooldown ?? 0) - effect.stepMs))
  return translate(`up.${upgradeKey}.label`, { from, to, level }, `${name} ${from}초 → ${to}초 (Lv${level})`)
}

export const UPGRADES = [
  { key: 'acquireBoxCutter', icon: 'boxCutter', label: '커터칼 해금', desc: '전방 좁은 범위를 찌르고 옆으로 베어냄' },
  { key: 'boxCutterDamage', icon: 'boxCutter', labelFn: damageLabel('커터칼 피해', 'boxCutter', 'boxCutterDamage'), desc: '찌르기 피해 증가' },
  { key: 'boxCutterPower', icon: 'boxCutter', labelFn: damageLabel('커터칼 위력', 'boxCutter', 'boxCutterPower'), desc: '날을 갈아 베기 위력 증가' },
  { key: 'boxCutterRange', icon: 'boxCutter', label: '커터칼 사거리 +', desc: '전방 찌르기 사거리 증가' },
  { key: 'boxCutterCrit', icon: 'boxCutter', label: '커터칼 치명타 강화', desc: '치명타 확률 +4% (치명타 피해는 기본 150%)' },
  { key: 'pencilDamage', icon: 'pencil', labelFn: damageLabel('연필 피해', 'pencilThrow', 'pencilDamage'), desc: '투척 연필의 공격력 증가' },
  // Terry 2026-11-01: 연필 카드 Damage→Count→Power→Pierce (S1 초반 군중 대응), 미도달 pencilCrit 삭제
  { key: 'pencilCount', icon: 'pencil', label: '연필 발사 수 +1', desc: '동시에 날리는 연필 수 증가 (영구 강화 포함 최대 3)' },
  { key: 'pencilPower', icon: 'pencil', labelFn: damageLabel('연필 위력', 'pencilThrow', 'pencilPower'), desc: '심을 뾰족하게 깎아 위력 증가' },
  { key: 'pencilPierce', icon: 'pencil', label: '연필 관통 +1', desc: '연필이 적을 뚫고 지나가 맞힘 (최대 2마리)' },
  { key: 'acquireBag', icon: 'ruler', label: '30cm 자 해금', desc: '가까운 적을 자 휘두르기로 방어' },
  { key: 'bagDamage', icon: 'ruler', labelFn: damageLabel('30cm 자 피해', 'schoolBag', 'bagDamage'), desc: '자 휘두르기 타격 피해 증가' },
  { key: 'bagPower', icon: 'ruler', labelFn: damageLabel('30cm 자 위력', 'schoolBag', 'bagPower'), desc: '더 세게 휘둘러 타격 위력 증가' },
  { key: 'bagRadius', icon: 'ruler', label: '30cm 자 사거리 +', desc: '자 휘두르기 타격 범위 증가' },
  { key: 'bagCrit', icon: 'ruler', label: '30cm 자 치명타 강화', desc: '치명타 확률 +2% (치명타 피해는 기본 150%)' },
  { key: 'acquireTumbler', icon: 'tumbler', label: '텀블러 해금', desc: '로자리 주변을 도는 방어 무기 · 내구력 40, 깨지면 2초 뒤 재생' },
  { key: 'tumblerDamage', icon: 'tumbler', labelFn: damageLabel('텀블러 피해', 'tumbler', 'tumblerDamage'), desc: '회전 텀블러 접촉 피해 증가, 내구력 +10' },
  { key: 'tumblerCount', icon: 'tumbler', label: '텀블러 개수 +1', desc: '회전 텀블러 개수 증가 (영구 강화 포함 최대 3개), 내구력 +10' },
  { key: 'tumblerPower', icon: 'tumbler', labelFn: damageLabel('텀블러 위력', 'tumbler', 'tumblerPower'), desc: '텀블러를 가득 채워 접촉 위력 증가, 내구력 +10' },
  { key: 'tumblerCrit', icon: 'tumbler', label: '텀블러 치명타 강화', desc: '치명타 확률 +2% (치명타 피해는 기본 150%), 내구력 +10' },
  { key: 'acquireFlask', icon: 'flask', label: '플라스크 해금', desc: '밀집한 적에게 광역 폭발 투척' },
  { key: 'flaskDamage', icon: 'flask', labelFn: damageLabel('플라스크 피해', 'scienceFlask', 'flaskDamage'), desc: '폭발 피해 증가, 웅덩이 지속 +1초' },
  { key: 'flaskPower', icon: 'flask', labelFn: damageLabel('플라스크 위력', 'scienceFlask', 'flaskPower'), desc: '약품 농도를 올려 폭발 위력 증가, 웅덩이 지속 +1초' },
  { key: 'flaskRadius', icon: 'flask', label: '플라스크 범위 +', desc: '폭발 반경 증가, 웅덩이 지속 +1초' },
  { key: 'flaskCrit', icon: 'flask', label: '플라스크 치명타 강화', desc: '치명타 확률 +2% (치명타 피해는 기본 150%), 웅덩이 지속 +1초' },
  { key: 'acquireBell', icon: 'bell', label: '벨 해금', desc: '종을 울려 둥근 충격파로 주위의 적을 모두 때린다' },
  { key: 'bellDamage', icon: 'bell', labelFn: damageLabel('벨 피해', 'bell', 'bellDamage'), desc: '충격파 피해 증가' },
  { key: 'bellPower', icon: 'bell', labelFn: damageLabel('벨 위력', 'bell', 'bellPower'), desc: '더 크게 울려 충격파 위력 증가' },
  { key: 'bellCrit', icon: 'bell', label: '벨 치명타 강화', desc: '치명타 확률 +2% (치명타 피해는 기본 150%)' },
  { key: 'acquireStun', icon: 'stun', label: '전기충격기 해금', desc: '가까운 적을 감전시키고 옆의 적에게 번짐' },
  { key: 'stunDamage', icon: 'stun', labelFn: damageLabel('전기충격기 피해', 'stunGun', 'stunDamage'), desc: '감전 피해 증가' },
  { key: 'stunPower', icon: 'stun', labelFn: damageLabel('전기충격기 위력', 'stunGun', 'stunPower'), desc: '전압을 올려 방전 위력 증가' },
  { key: 'stunChain', icon: 'stun', label: '전기충격기 연쇄 +1', desc: '연쇄 대상 수 증가 (영구 강화 포함 최대 4)' },
  { key: 'stunCrit', icon: 'stun', label: '전기충격기 치명타 강화', desc: '치명타 확률 +2% (치명타 피해는 기본 150%)' },
  { key: 'acquireOnigiri', icon: 'onigiri', label: '오니기리 해금', desc: '적 사이를 튕기며 공격하는 주먹밥 (화면에 1개 · 사라진 뒤 10초 대기)' },
  { key: 'onigiiriDamage', icon: 'onigiri', labelFn: damageLabel('오니기리 피해', 'onigiri', 'onigiiriDamage'), desc: '충돌 피해 증가 · 바운스 +1 (최대 5회) · 대기시간 -1.75초 (최소 3초)' },
  { key: 'onigiiriBounce', icon: 'onigiri', label: '오니기리 바운스 +2', desc: '튕기는 횟수 +2 (최대 5회) · 피해 +10 · 대기시간 -1.75초 (최소 3초)' },
  { key: 'onigiiriPower', icon: 'onigiri', labelFn: damageLabel('오니기리 위력', 'onigiri', 'onigiiriPower'), desc: '충돌 위력 증가 · 바운스 +1 (최대 5회) · 대기시간 -1.75초 (최소 3초)' },
  { key: 'onigiiriCrit', icon: 'onigiri', label: '오니기리 치명타 강화', desc: '치명타 확률 +2% · 바운스 +1 (최대 5회) · 대기시간 -1.75초 (최소 3초)' },
  { key: 'acquireMiniRosari', icon: 'miniRosari', label: '꼬마 로자리 해금', desc: '깡충깡충 뛰어가 적 사이를 튕기며 들이받음 (화면에 1명 · 사라진 뒤 10초 대기)' },
  { key: 'miniRosariDamage', icon: 'miniRosari', labelFn: damageLabel('꼬마 로자리 피해', 'miniRosari', 'miniRosariDamage'), desc: '들이받는 피해 증가 · 대기시간 -1.75초 (최소 3초)' },
  { key: 'miniRosariBounce', icon: 'miniRosari', label: '꼬마 로자리 바운스 +1', desc: '튕겨 가는 횟수 증가 · 피해 +14 · 대기시간 -1.75초 (최소 3초)' },
  { key: 'miniRosariPower', icon: 'miniRosari', labelFn: damageLabel('꼬마 로자리 위력', 'miniRosari', 'miniRosariPower'), desc: '더 힘차게 뛰어 들이받는 위력 증가 · 대기시간 -1.75초 (최소 3초)' },
  { key: 'miniRosariCrit', icon: 'miniRosari', label: '꼬마 로자리 치명타 강화', desc: '치명타 확률 +2% · 대기시간 -1.75초 (최소 3초)' },
  { key: 'acquirePaperPlane', icon: 'paperPlane', label: '종이비행기 해금', desc: '좀비 종이비행기처럼 가까운 적 쪽으로 천천히 휘어 날아가 맞힌다' },
  { key: 'paperPlanePower', icon: 'paperPlane', labelFn: damageLabel('종이비행기 위력', 'paperPlane', 'paperPlanePower'), desc: '파워 강화: 비행기 한 대의 피해 증가' },
  { key: 'paperPlaneCooldown', icon: 'paperPlane', labelFn: cooldownLabel('종이비행기 대기시간', 'paperPlane', 'paperPlaneCooldown'), desc: '다음 비행기를 더 빨리 던진다 (최소 3초, 화면에 1대)' },
  { key: 'acquireMissile', icon: 'missile', label: '초콜릿상자 미사일 해금', desc: '먼 적 무리를 쫓아가 폭발' },
  { key: 'missileDamage', icon: 'missile', labelFn: damageLabel('미사일 피해', 'guidedMissile', 'missileDamage'), desc: '폭발 피해 증가' },
  { key: 'missilePower', icon: 'missile', labelFn: damageLabel('미사일 위력', 'guidedMissile', 'missilePower'), desc: '초콜릿을 꽉 채워 폭발 위력 증가' },
  { key: 'missileRadius', icon: 'missile', label: '미사일 반경 +', desc: '폭발 반경 증가 (최대 2.2)' },
  { key: 'acquireStarlink', icon: 'starlink', label: '고장 난 스타링크 해금', desc: '주변에 무작위 낙뢰 발생' },
  { key: 'starlinkDamage', icon: 'starlink', labelFn: damageLabel('낙뢰 피해', 'starlink', 'starlinkDamage'), desc: '낙뢰 한 발 피해 증가' },
  { key: 'starlinkPower', icon: 'starlink', labelFn: damageLabel('낙뢰 위력', 'starlink', 'starlinkPower'), desc: '출력을 끌어올려 낙뢰 위력 증가' },
  { key: 'starlinkCount', icon: 'starlink', label: '낙뢰 개수 +1', desc: '이어서 떨어지는 낙뢰 수 증가 (최대 2)' },
  { key: 'starlinkCrit', icon: 'starlink', label: '낙뢰 치명타 강화', desc: '치명타 확률 +2% (치명타 피해는 기본 150%)' },
  { key: 'acquireCompassBlade', icon: 'compassBlade', label: '오리요강 해금', desc: '로자리 주변을 도는 오리요강' },
  { key: 'compassBladeDamage', icon: 'compassBlade', labelFn: damageLabel('오리요강 피해', 'compassBlade', 'compassBladeDamage'), desc: '회전 오리요강 피해 증가' },
  { key: 'compassBladePower', icon: 'compassBlade', labelFn: damageLabel('오리요강 위력', 'compassBlade', 'compassBladePower'), desc: '더 묵직하게 돌려 접촉 위력 증가' },
  { key: 'compassBladeCount', icon: 'compassBlade', label: '오리요강 개수 +1', desc: '회전 오리요강 수 증가 (최대 2)' },
  { key: 'compassBladeCrit', icon: 'compassBlade', label: '오리요강 치명타 강화', desc: '치명타 확률 +2% (치명타 피해는 기본 150%)' },
  { key: 'acquireUmbrellaGuard', icon: 'umbrella', label: '우산 방어막 해금', desc: '펼친 우산이 돌다가 폭발해 적을 밀어낸다' },
  { key: 'umbrellaDamage', icon: 'umbrella', labelFn: damageLabel('방어막 피해', 'umbrellaGuard', 'umbrellaDamage'), desc: '마지막 폭발 피해 증가' },
  { key: 'umbrellaPower', icon: 'umbrella', labelFn: damageLabel('우산 폭발 위력', 'umbrellaGuard', 'umbrellaPower'), desc: '살대를 보강해 폭발 위력 증가' },
  { key: 'umbrellaRadius', icon: 'umbrella', label: '방어막 반경 +', desc: '폭발 반경 증가' },
  { key: 'acquireEraserBomb', icon: 'eraser', label: '지우개 폭탄 해금', desc: '느린 한 방 광역 폭발' },
  { key: 'eraserDamage', icon: 'eraser', labelFn: damageLabel('폭탄 피해', 'eraserBomb', 'eraserDamage'), desc: '폭발 피해 증가' },
  { key: 'eraserPower', icon: 'eraser', labelFn: damageLabel('폭탄 위력', 'eraserBomb', 'eraserPower'), desc: '장약을 더 채워 폭발 위력 증가' },
  { key: 'eraserRadius', icon: 'eraser', label: '폭탄 반경 +', desc: '폭발 반경 증가' },
  { key: 'acquireLantern', icon: 'lantern', label: '학생용 랜턴 해금', desc: '전방을 빛으로 비춰 빛 안의 적을 연타' },
  { key: 'lanternDamage', icon: 'lantern', labelFn: damageLabel('랜턴 위력', 'studentLantern', 'lanternDamage'), desc: '빛을 밝게 해 빛 안 적이 받는 피해 증가' },
  { key: 'lanternDuration', icon: 'lantern', label: '랜턴 지속 +1초', desc: '점등 시간과 타격 횟수 증가' },
  { key: 'lanternCrit', icon: 'lantern', label: '랜턴 치명타 강화', desc: '치명타 확률 +2% (치명타 피해는 기본 150%)' },
  { key: 'acquireChibiko', icon: 'chibiko', label: '치비코 해금', desc: '연필 투척 · 보유 무기 능력 10% 강화' },
  { key: 'acquireHanako', icon: 'hanako', label: '하나코 해금', desc: '치비코 조합 · 20초마다 잃은 체력의 15% 회복 · 치명타 피해 +10%' },
  { key: 'hanakoUpgrade', icon: 'hanako', label: '하나코 강화', desc: '20초 회복 비율 +1% (잃은 체력 기준) · 치명타 피해 +5%' },
  { key: 'acquireInucon', icon: 'inucon', label: '이누콘 해금', desc: '로자리 체력의 20%만큼 대신 맞음 · 좀비 밀어냄 · 2초마다 체력 2% 회복' },
  { key: 'inuconHeal', icon: 'inucon', label: '이누콘 회복 +0.4%', desc: '2초마다 회복하는 최대 체력 비율 증가' },
  { key: 'inuconPushRadius', icon: 'inucon', label: '이누콘 밀어내기 반경 +', desc: '붙은 좀비를 밀어내는 판정 반경 증가' },
  { key: 'inuconKnockback', icon: 'inucon', label: '이누콘 밀치기 강화', desc: '좀비를 더 멀리, 더 오래 밀어냄' },
  { key: 'chibikoDamage', icon: 'chibiko', labelFn: damageLabel('치비코 위력', 'chibiko', 'chibikoDamage'), desc: '치비코가 던지는 연필의 위력 증가' },
  { key: 'chibikoCrit', icon: 'chibiko', label: '치비코 치명타 강화', desc: '치명타 확률 +2% (치명타 피해는 기본 150%)' },
  { key: 'acquireBikittyCutter', icon: 'bikittyCutter', label: '바이키티 커터칼 해금', desc: '커터칼 조합 · 벨 때마다 날이 길어지고, 8단째에 부러져 파편이 퍼짐' },
  { key: 'bikittyCutterDamage', icon: 'bikittyCutter', labelFn: damageLabel('바이키티 피해', 'bikittyCutter', 'bikittyCutterDamage'), desc: '단수별 베기 피해 증가' },
  { key: 'bikittyCutterPower', icon: 'bikittyCutter', labelFn: damageLabel('바이키티 위력', 'bikittyCutter', 'bikittyCutterPower'), desc: '날을 벼려 단수별 베기 위력 증가' },
  { key: 'bikittyCutterRange', icon: 'bikittyCutter', label: '바이키티 단수 사거리 +', desc: '날이 한 칸 나올 때마다 늘어나는 사거리 증가' },
  { key: 'bikittyCutterCrit', icon: 'bikittyCutter', label: '바이키티 치명타 강화', desc: '치명타 확률 +2% (치명타 피해는 기본 150%)' },
  { key: 'acquireLineDraw', icon: 'lineDraw', label: '선긋기 해금', desc: '30cm 자·커터칼 조합 · 긴 선을 긋고, 2초 동안 그 선을 지나는 적을 벤다' },
  { key: 'lineDrawDamage', icon: 'lineDraw', labelFn: damageLabel('선긋기 피해', 'lineDraw', 'lineDrawDamage'), desc: '긋는 순간의 직격 피해와 절단선 피해 증가' },
  { key: 'lineDrawPower', icon: 'lineDraw', labelFn: damageLabel('선긋기 위력', 'lineDraw', 'lineDrawPower'), desc: '깊게 그어 직격 피해와 절단선 피해 증가' },
  { key: 'lineDrawDuration', icon: 'lineDraw', label: '선긋기 절단선 지속 +', desc: '그은 절단선이 바닥에 남는 시간 +0.4초 (최대 2.4초)' },
  { key: 'lineDrawCrit', icon: 'lineDraw', label: '선긋기 치명타 강화', desc: '치명타 확률 +2% (치명타 피해는 기본 150%)' },
  { key: 'acquireSharkMissile', icon: 'sharkMissile', label: '상어미사일 해금', desc: '가장 빽빽한 좀비 무리를 쫓아가 폭발' },
  { key: 'sharkMissileDamage', icon: 'sharkMissile', labelFn: damageLabel('상어미사일 피해', 'sharkMissile', 'sharkMissileDamage'), desc: '폭발 피해 증가' },
  { key: 'sharkMissilePower', icon: 'sharkMissile', labelFn: damageLabel('상어미사일 위력', 'sharkMissile', 'sharkMissilePower'), desc: '탄두를 키워 폭발 위력 증가' },
  { key: 'sharkMissileRadius', icon: 'sharkMissile', label: '상어미사일 반경 +', desc: '폭발 반경 증가' },
  { key: 'moveSpeed', icon: 'speed', label: '이동속도 +3%', desc: '이동속도 소폭 증가' },
  { key: 'maxHealth', icon: 'health', label: '최대 체력 +7', desc: '최대 체력과 현재 체력 +7' },
]

const UMBRELLA_UPGRADE_COPY = {
  acquireUmbrellaGuard: { label: '우산 방어막 해금', desc: '펼쳐진 우산이 회전 후 폭발' },
  umbrellaDamage: { labelFn: damageLabel('우산 폭발 피해', 'umbrellaGuard', 'umbrellaDamage'), desc: '마지막 폭발 피해 증가' },
  umbrellaRadius: { label: '우산 폭발 범위 +', desc: '폭발 범위 증가' },
}

for (const upgrade of UPGRADES) {
  if (UMBRELLA_UPGRADE_COPY[upgrade.key]) Object.assign(upgrade, UMBRELLA_UPGRADE_COPY[upgrade.key])
}

const PENCIL_UPGRADE_KEYS = new Set(['pencilDamage', 'pencilCount', 'pencilPierce'])

const WEAPON_UPGRADE_ICON_SRC = {
  pencil: pencilIconSrc,
  ruler: rulerIconSrc,
  boxCutter: boxCutterIconSrc,
  tumbler: tumblerIconSrc,
  flask: flaskIconSrc,
  bell: bellIconSrc,
  stun: stunIconSrc,
  onigiri: onigiriIconSrc,
  miniRosari: miniRosariIconSrc,
  paperPlane: paperPlaneIconSrc,
  missile: missileIconSrc,
  starlink: starlinkIconSrc,
  compassBlade: compassBladeIconSrc,
  umbrella: umbrellaIconSrc,
  eraser: eraserIconSrc,
  chibiko: chibikoIconSrc,
  hanako: hanakoIconSrc,
  inucon: inuconIconSrc,
  sharkMissile: sharkMissileIconSrc,
  lantern: lanternIconSrc,
  bikittyCutter: bikittyCutterIconSrc,
  lineDraw: lineDrawIconSrc,
}

const WEAPON_KEY_TO_ICON = {
  pencilThrow:   'pencil',
  schoolBag:     'ruler',
  boxCutter:     'boxCutter',
  tumbler:       'tumbler',
  scienceFlask:  'flask',
  bell:          'bell',
  stunGun:       'stun',
  onigiri:       'onigiri',
  miniRosari:    'miniRosari',
  paperPlane:    'paperPlane',
  guidedMissile: 'missile',
  starlink:      'starlink',
  compassBlade:  'compassBlade',
  umbrellaGuard: 'umbrella',
  eraserBomb:    'eraser',
  chibiko:       'chibiko',
  hanako:        'hanako',
  inucon:        'inucon',
  sharkMissile:  'sharkMissile',
  studentLantern: 'lantern',
  bikittyCutter: 'bikittyCutter',
  lineDraw:      'lineDraw',
}

const WEAPON_ICON_STUDIO_ITEMS = {
  missile: 'weapon-extra-battery',
}

function resolveAssetSrc(src, depth = 0) {
  if (!src) return null
  if (typeof src === 'string') return src
  if (depth > 4) return String(src)
  if (typeof src.default === 'string') return src.default
  if (typeof src.src === 'string') return src.src
  return resolveAssetSrc(src.default ?? src.src ?? src.href, depth + 1)
}

export function getWeaponUpgradeIconSrc(type) {
  const src = WEAPON_UPGRADE_ICON_SRC[type]
  if (!src) return null
  return resolveAssetSrc(src)
}

function hexToRgba(hex, opacity) {
  const normalized = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : '050209'
  const r = parseInt(normalized.slice(0, 2), 16)
  const g = parseInt(normalized.slice(2, 4), 16)
  const b = parseInt(normalized.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${opacity})`
}

function loadDomStudioTuning(itemId) {
  if (!itemId || !isFirebaseStudioRuntimeReady()) return null
  return loadStudioTunings()[itemId] ?? null
}

function useDomStudioTuning(itemId) {
  const [tuning, setTuning] = useState(() => loadDomStudioTuning(itemId))

  useEffect(() => {
    if (!itemId || typeof window === 'undefined') return undefined
    const update = () => setTuning(loadDomStudioTuning(itemId))
    window.addEventListener(GRAPHICS_STUDIO_TUNING_EVENT, update)
    window.addEventListener(FIREBASE_STUDIO_RUNTIME_EVENT, update)
    return () => {
      window.removeEventListener(GRAPHICS_STUDIO_TUNING_EVENT, update)
      window.removeEventListener(FIREBASE_STUDIO_RUNTIME_EVENT, update)
    }
  }, [itemId])

  return tuning
}

function getDomStudioTuningStyle(tuning) {
  const scaleX = Number((tuning.scale * tuning.scaleX).toFixed(2))
  const scaleY = Number((tuning.scale * tuning.scaleY).toFixed(2))
  const outlineSize = Math.max(0, tuning.outlineThickness - 1) * 2
  return {
    transform: `scale(${scaleX}, ${scaleY}) rotateX(${tuning.rotationX}deg) rotateY(${tuning.rotationY}deg) rotateZ(${tuning.rotationZ}deg)`,
    transformOrigin: 'center',
    filter: [
      `drop-shadow(0 2px 2px rgba(0,0,0,0.5))`,
      `drop-shadow(0 0 ${outlineSize}px ${hexToRgba(tuning.outlineColor, tuning.outlineOpacity)})`,
      `saturate(${tuning.saturation})`,
      `brightness(${tuning.brightness})`,
    ].join(' '),
  }
}

export function limitPencilUpgradeOptions(options, random = () => 0) {
  const pencilOptions = options.filter((option) => PENCIL_UPGRADE_KEYS.has(option.key))
  if (pencilOptions.length <= 1) return options

  const selectedPencil = pencilOptions[Math.floor(random() * pencilOptions.length)]
  return [
    ...options.filter((option) => !PENCIL_UPGRADE_KEYS.has(option.key)),
    selectedPencil,
  ]
}

function getUpgradeChoiceGroupKey(option) {
  const effect = UPGRADE_EFFECTS[option.key]
  if (effect?.weapon) return `weapon:${effect.weapon}`
  return `nonWeapon:${option.key}`
}

export function limitDuplicateWeaponUpgradeOptions(options, weapons = {}) {
  const groups = new Map()
  for (const option of options) {
    const groupKey = getUpgradeChoiceGroupKey(option)
    const group = groups.get(groupKey)
    if (group) group.push(option)
    else groups.set(groupKey, [option])
  }

  const limited = []
  for (const group of groups.values()) {
    if (group.length === 1) {
      limited.push(group[0])
      continue
    }
    const weaponId = UPGRADE_EFFECTS[group[0].key]?.weapon
    limited.push(group[(Math.max(1, weapons[weaponId]?.level ?? 1) - 1) % group.length])
  }
  return limited
}

function introIds(stageId) {
  return getStageIntroIds(stageId) ?? STAGE1_INTRO_IDS
}

function introLine(index, stageId) {
  return getDialogueText(introIds(stageId)[index])
}

export function getUpgradeChoiceLabel(option, weapons = {}) {
  const effect = UPGRADE_EFFECTS[option.key]
  if (effect?.kind === 'acquire') {
    const koreanName = WEAPON_CATALOG[effect.weapon]?.label ?? weapons[effect.weapon]?.label ?? effect.weapon
    return translate('up.acquireLabel', { weapon: weaponLabel(effect.weapon, koreanName) }, `${koreanName} 획득`)
  }
  return option.labelFn ? option.labelFn(weapons) : translate(`up.${option.key}.label`, null, option.label)
}

export function getUpgradeChoiceDesc(option) {
  const effect = UPGRADE_EFFECTS[option.key]
  const desc = translate(`up.${option.key}.desc`, null, option.desc)
  if (effect?.kind !== 'acquire') return desc
  const unlockWord = translate('up.unlockWord', null, '해금')
  const acquireWord = translate('up.acquireWord', null, '획득')
  return desc?.replaceAll(unlockWord, acquireWord) ?? ''
}

function isRunPassiveUpgradeKey(key) {
  return UPGRADE_EFFECTS[key]?.kind === 'player'
}

function isOwnedWeaponUpgradeKey(key, weapons = {}) {
  const effect = UPGRADE_EFFECTS[key]
  return Boolean(effect?.weapon && effect.kind !== 'acquire' && weapons[effect.weapon]?.active)
}

export function isSafeLevelupChoiceKey(key, weapons = {}) {
  return isRunPassiveUpgradeKey(key) || isOwnedWeaponUpgradeKey(key, weapons)
}

export function enforceSafeLevelupChoice(choiceKeys, availableKeys, weapons = {}, safeThreshold = 8) {
  const ownedWeaponCount = Object.values(weapons).filter((weapon) => weapon?.active).length
  if (ownedWeaponCount < safeThreshold) return choiceKeys
  if (choiceKeys.some((key) => isSafeLevelupChoiceKey(key, weapons))) return choiceKeys
  const safeKey = availableKeys.find((key) => isSafeLevelupChoiceKey(key, weapons))
  if (!safeKey || choiceKeys.includes(safeKey)) return choiceKeys
  if (choiceKeys.length < 4) return [...choiceKeys, safeKey]
  const replaceIndex = Math.max(0, choiceKeys.findLastIndex((key) => UPGRADE_EFFECTS[key]?.kind === 'acquire'))
  return choiceKeys.map((key, index) => (index === replaceIndex ? safeKey : key))
}

export function pickFour(level, weapons, player, pendingGuaranteedUpgradeChoiceKeys = [], exposedAcquireKeys = [], weaponCycleIds = [], ownedWeaponCycleIds = [], rotationWeaponIds = []) {
  const available = UPGRADES.filter((u) => isUpgradeAvailable(UPGRADE_EFFECTS[u.key], level, weapons, player))
  const limited = limitDuplicateWeaponUpgradeOptions(available, weapons) // c53e1c57: 난수 없이 무기 레벨로 돌아가며 고른다 — 화면 중 재셔플 없음, 카드 골고루 노출
  const selection = selectSequentialLevelupChoices({
    orderedKeys: UPGRADES.map((upgrade) => upgrade.key),
    availableKeys: limited.map((upgrade) => upgrade.key),
    pendingGuaranteedKeys: pendingGuaranteedUpgradeChoiceKeys,
    exposedAcquireKeys,
    weaponCycleIds,
    rotationWeaponIds,
    ownedWeaponCycleIds,
    ownedRotationWeaponIds: UPGRADES
      .map((upgrade) => UPGRADE_EFFECTS[upgrade.key])
      .filter((effect) => effect?.weapon && effect.kind !== 'acquire' && weapons[effect.weapon]?.active)
      .map((effect) => effect.weapon)
      .filter((weaponId, index, ids) => ids.indexOf(weaponId) === index),
    // 슬롯이 꽉 차면 보유 강화 예약 칸은 연필이 아닌 보유 무기가 우선 받는다(버리기 없이 레벨업 가능).
    ownedGuaranteeFallbackWeaponIds: Object.values(weapons).filter((weapon) => weapon?.active).length >= MAX_OWNED_WEAPONS
      ? ['pencilThrow']
      : [],
    choiceCount: 4,
    isAcquireKey: (key) => UPGRADE_EFFECTS[key]?.kind === 'acquire',
    getChoiceGroupKey: (key) => getUpgradeChoiceGroupKey({ key }),
    allowWeaponCycleRepeatFallback: true,
  })
  const choiceKeys = enforceSafeLevelupChoice(selection.choiceKeys, limited.map((upgrade) => upgrade.key), weapons)
  const selectedAcquireKeys = choiceKeys.filter((key) => UPGRADE_EFFECTS[key]?.kind === 'acquire')
  const nextExposedAcquireKeys = [...new Set([
    ...exposedAcquireKeys.filter((key) => selectedAcquireKeys.includes(key)),
    ...selectedAcquireKeys,
  ])]
  return {
    ...selection,
    choiceKeys,
    nextExposedAcquireKeys,
    choices: choiceKeys.map((key) => UPGRADES.find((upgrade) => upgrade.key === key)).filter(Boolean),
  }
}

function isGuaranteedFollowupPermanentlyUnavailable(key, weapons) {
  const effect = UPGRADE_EFFECTS[key]
  return !effect?.weapon
    || weapons[effect.weapon]?.active
}

export function getNextUnlockPreview(phase, weapons) {
  if (phase !== 'gameover' && phase !== 'cleared') return null
  const candidates = Object.entries(UPGRADE_EFFECTS)
    .filter(([, eff]) => eff.kind === 'acquire' && !weapons[eff.weapon]?.active && isWeaponUnlocked(eff.weapon))
    .map(([key, eff]) => ({ key, weapon: eff.weapon, minLevel: eff.minLevel ?? 0 }))
    .sort((a, b) => a.minLevel - b.minLevel)
  if (candidates.length === 0) return null
  const top = candidates[0]
  const entry = UPGRADES.find((u) => u.key === top.key)
  return { ...top, icon: entry?.icon, label: weapons[top.weapon]?.label ?? WEAPON_CATALOG[top.weapon]?.label ?? top.weapon }
}

function WeaponMiniIcon({ src }) {
  const [failed, setFailed] = useState(false)
  return (
    <div style={styles.weaponMiniIcon}>
      {!failed && (
        <img src={src} alt="" draggable={false} style={styles.weaponMiniImg} onError={() => setFailed(true)} />
      )}
    </div>
  )
}

function QuestBagIcon({ size = 28 }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" focusable="false">
      <path d="M10 10V8.5A6 6 0 0 1 22 8.5V10" fill="none" stroke="#ffb4d2" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M7 11.5h18v15H7z" fill="#ff79b1" stroke="#5f173c" strokeWidth="2" strokeLinejoin="round" />
      <path d="M10 17h12v7H10z" fill="#c83272" stroke="#5f173c" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M8.5 13.5 5.5 18M23.5 13.5l3 4.5" fill="none" stroke="#ffb4d2" strokeWidth="2" strokeLinecap="round" />
      <circle cx="16" cy="20.5" r="1.15" fill="#ffe9f3" />
    </svg>
  )
}

// 조이스틱을 잡은 채 다른 손가락으로 누르면 브라우저가 click을 만들지 않는다(첫 손가락만 click이 된다).
// 손을 뗀 자리가 버튼 안이면 직접 click을 낸다. preventDefault로 브라우저 click은 막아 두 번 눌리지 않는다.
export function clickOnTouchEnd(event) {
  event.preventDefault()
  const button = event.currentTarget
  const touch = event.changedTouches[0]
  const r = button.getBoundingClientRect()
  if (touch.clientX >= r.left && touch.clientX <= r.right && touch.clientY >= r.top && touch.clientY <= r.bottom) button.click()
}

// 「시점」 버튼: 평소엔 돋보기 +, 확대 중엔 돋보기 −.
function ViewZoomIcon({ zoomedIn }) {
  return (
    <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeLinecap="round">
      <circle cx="13.5" cy="13.5" r="8.5" strokeWidth="2.8" />
      <path d="M20 20l7 7" strokeWidth="4" />
      <path d={zoomedIn ? 'M9.5 13.5h8' : 'M9.5 13.5h8M13.5 9.5v8'} strokeWidth="2.6" />
    </svg>
  )
}

function QuestItemPictureIcon({ visualKind, size = 62.4 }) {
  const kind = visualKind ?? 'book'
  const svgSize = Number((size * 0.875).toFixed(1))
  const frameRadius = Number((size * 0.208).toFixed(1))
  return (
    <span
      style={{
        ...styles.questItemPictureFrame,
        flex: `0 0 ${size}px`,
        width: size,
        height: size,
        borderRadius: frameRadius,
      }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" width={svgSize} height={svgSize} focusable="false" style={styles.questItemPictureSvg}>
        <rect x="3" y="3" width="58" height="58" rx="13" fill="#fff7d8" stroke="#1d1007" strokeWidth="4" />
        {(kind === 'red-book' || kind === 'book') && (
          <g transform="rotate(-9 32 32)">
            <rect x="20" y="13" width="29" height="38" rx="4" fill={kind === 'red-book' ? '#c91f31' : '#e85c9b'} stroke="#250706" strokeWidth="4" />
            <path d="M25 16v32" stroke="#ffe39f" strokeWidth="4" strokeLinecap="round" />
            <path d="M31 22h11M31 29h10" stroke="#fff5ca" strokeWidth="3" strokeLinecap="round" />
            <path d="M45 13v38" stroke="#7e151d" strokeWidth="3" />
          </g>
        )}
        {kind === 'attendance-sheet' && (
          <g transform="rotate(5 32 32)">
            <rect x="18" y="10" width="31" height="43" rx="3" fill="#fff3c6" stroke="#241606" strokeWidth="4" />
            <path d="M25 19h18M25 28h18M25 37h18M25 46h13" stroke="#38250f" strokeWidth="3" strokeLinecap="round" />
            <path d="M18 17h31" stroke="#ef7c28" strokeWidth="4" />
            <circle cx="22" cy="19" r="3.2" fill="#e02235" stroke="#241606" strokeWidth="2" />
            <circle cx="22" cy="28" r="3.2" fill="#31a24c" stroke="#241606" strokeWidth="2" />
            <circle cx="22" cy="37" r="3.2" fill="#e02235" stroke="#241606" strokeWidth="2" />
          </g>
        )}
        {kind === 'bandage' && (
          <g transform="rotate(-14 32 32)">
            <rect x="9" y="23" width="46" height="18" rx="9" fill="#ffe8bd" stroke="#2d1708" strokeWidth="4" />
            <rect x="24" y="22" width="16" height="20" rx="4" fill="#fffaf0" stroke="#9c6b46" strokeWidth="3" />
            <circle cx="29" cy="28" r="1.9" fill="#c98054" />
            <circle cx="36" cy="28" r="1.9" fill="#c98054" />
            <circle cx="29" cy="36" r="1.9" fill="#c98054" />
            <circle cx="36" cy="36" r="1.9" fill="#c98054" />
          </g>
        )}
        {kind === 'key' && (
          <g transform="rotate(-27 32 32)" fill="#f5c84d" stroke="#2b1705" strokeWidth="4" strokeLinejoin="round">
            <circle cx="23" cy="30" r="11" fill="none" />
            <circle cx="23" cy="30" r="4" fill="#fff2a8" strokeWidth="3" />
            <path d="M34 30h23" strokeLinecap="round" />
            <path d="M47 30v9M54 30v6" strokeLinecap="round" />
          </g>
        )}
        {kind === 'whistle' && (
          <g transform="rotate(-10 32 32)">
            <path d="M12 34c0-11 8-18 22-18h15v28H30c-10 0-18-4-18-10Z" fill="#e02a3a" stroke="#2a090c" strokeWidth="4" strokeLinejoin="round" />
            <circle cx="31" cy="32" r="7" fill="#ffd4d8" stroke="#2a090c" strokeWidth="3" />
            <path d="M49 22h7v10h-7" fill="#ffb03d" stroke="#2a090c" strokeWidth="4" strokeLinejoin="round" />
            <path d="M18 21c6-5 16-7 24-4" stroke="#fff3f3" strokeWidth="3" strokeLinecap="round" />
          </g>
        )}
        {kind === 'fuse' && (
          <g transform="rotate(-14 32 32)">
            <path d="M9 32h10M45 32h10" stroke="#241004" strokeWidth="6" strokeLinecap="round" />
            <rect x="18" y="21" width="28" height="22" rx="7" fill="#ff9f1f" stroke="#241004" strokeWidth="4" />
            <path d="M25 25h14" stroke="#fff1a6" strokeWidth="3" strokeLinecap="round" />
            <path d="M17 18l6 6M47 18l-6 6" stroke="#ffdf65" strokeWidth="4" strokeLinecap="round" />
            <path d="M13 15l-3-5M51 15l3-5" stroke="#ff3e3e" strokeWidth="4" strokeLinecap="round" />
          </g>
        )}
        {kind === 'list' && (
          <g transform="rotate(-4 32 32)">
            <rect x="17" y="10" width="32" height="44" rx="4" fill="#8fd7e8" stroke="#09252d" strokeWidth="4" />
            <path d="M24 21l4 4 8-9M24 33l4 4 8-9M24 45l4 4 8-9" fill="none" stroke="#0f6d4a" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M38 24h7M38 36h7M38 48h5" stroke="#f4ffff" strokeWidth="3" strokeLinecap="round" />
            <path d="M23 12c5-5 14-5 19 0" stroke="#eaffff" strokeWidth="3" fill="none" />
          </g>
        )}
        {kind === 'valve' && (
          <g transform="rotate(18 32 32)" fill="#d92f2b" stroke="#250706" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="32" cy="32" r="16" fill="none" />
            <path d="M32 14v36M14 32h36M20 20l24 24M44 20 20 44" />
            <circle cx="32" cy="32" r="7" fill="#ffb59d" />
            <circle cx="32" cy="32" r="3" fill="#250706" stroke="none" />
          </g>
        )}
      </svg>
    </span>
  )
}

export function UpgradeIcon({ type, ownedBadge = null }) {
  const imageSrc = getWeaponUpgradeIconSrc(type)
  const studioItemId = WEAPON_ICON_STUDIO_ITEMS[type]
  const studioTuning = useDomStudioTuning(studioItemId)
  const studioStyle = studioItemId && studioTuning ? getDomStudioTuningStyle(studioTuning) : null
  const [imageFailed, setImageFailed] = useState(false)

  useEffect(() => {
    setImageFailed(false)
  }, [imageSrc])

  return (
    <div style={styles.iconBox}>
      {imageSrc && !imageFailed && (
        <img
          src={imageSrc}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{ ...styles.weaponIconImage, ...studioStyle }}
          onError={() => setImageFailed(true)}
        />
      )}
      {ownedBadge && (
        <span data-testid="levelup-owned-badge" style={styles.ownedBadge}>{ownedBadge}</span>
      )}
      {(!imageSrc || imageFailed) && (
        <span data-upgrade-fallback-icon={type} style={styles.fallbackIconWrap}>
      {type === 'pencil' && (
        <div style={styles.pencilIcon}>
          <span style={styles.pencilLead} />
          <span style={styles.pencilBody} />
          <span style={styles.pencilEraser} />
        </div>
      )}
      {type === 'ruler' && (
        <div style={styles.rulerIcon}>
          <span style={styles.rulerEdge} />
          <span style={styles.rulerMarkA} />
          <span style={styles.rulerMarkB} />
          <span style={styles.rulerMarkC} />
        </div>
      )}
      {type === 'boxCutter' && (
        <div style={styles.boxCutterIcon}>
          <span style={styles.boxCutterBlade} />
          <span style={styles.boxCutterBody} />
          <span style={styles.boxCutterGrip} />
        </div>
      )}
      {type === 'flask' && (
        <div style={styles.flaskIcon}>
          <span style={styles.flaskNeck} />
          <span style={styles.flaskLiquid} />
        </div>
      )}
      {type === 'tumbler' && (
        <div style={styles.tumblerIcon}>
          <span style={styles.tumblerCap} />
        </div>
      )}
      {type === 'bell' && (
        <div style={styles.bellIcon}>
          <span style={styles.bellKnob} />
          <span style={styles.bellClapper} />
        </div>
      )}
      {type === 'stun' && (
        <div style={styles.stunIcon}>
          <span style={styles.stunBolt} />
        </div>
      )}
      {type === 'missile' && (
        <div style={styles.missileIcon}>
          <span style={styles.missileBody} />
          <span style={styles.missileNose} />
          <span style={styles.missileFlame} />
        </div>
      )}
      {type === 'starlink' && (
        <div style={styles.starlinkIcon}>
          <span style={styles.starlinkBolt} />
          <span style={styles.starlinkRingA} />
          <span style={styles.starlinkRingB} />
        </div>
      )}
      {type === 'compassBlade' && (
        <div style={styles.compassBladeIcon}>
          <span style={styles.compassBladeBlade} />
          <span style={styles.compassBladeHandle} />
        </div>
      )}
      {type === 'umbrella' && (
        <div style={styles.umbrellaIcon}>
          <span style={styles.umbrellaCanopy} />
          <span style={styles.umbrellaHandle} />
        </div>
      )}
      {type === 'eraser' && (
        <div style={styles.eraserIcon}>
          <span style={styles.eraserBody} />
          <span style={styles.eraserBand} />
        </div>
      )}
      {type === 'onigiri' && (
        <svg width="50" height="46" viewBox="0 0 50 46" style={{ display: 'block', margin: '0 auto' }}>
          {/* 두꺼운 검은 외곽선 */}
          <path d="M25 1 C20 8 2 30 2 37 Q2 45 10 45 H40 Q48 45 48 37 C48 30 30 8 25 1 Z" fill="#111" />
          {/* 흰 쌀 본체 */}
          <path d="M25 5 C20 12 6 31 6 37 Q6 43 11 43 H39 Q44 43 44 37 C44 31 30 12 25 5 Z" fill="#f8f7f0" />
          {/* 쌀알 타원 질감 — 크고 둥글게 */}
          <ellipse cx="25" cy="9"  rx="5.5" ry="3.8" fill="#e8e6d6" />
          <ellipse cx="17" cy="16" rx="5.8" ry="4.0" fill="#e8e6d6" />
          <ellipse cx="33" cy="15" rx="5.5" ry="3.8" fill="#e8e6d6" />
          <ellipse cx="12" cy="25" rx="5.2" ry="3.8" fill="#e8e6d6" />
          <ellipse cx="25" cy="23" rx="6.0" ry="4.2" fill="#e8e6d6" />
          <ellipse cx="38" cy="24" rx="4.8" ry="3.5" fill="#e8e6d6" />
          <ellipse cx="9"  cy="33" rx="4.0" ry="2.9" fill="#e8e6d6" />
          <ellipse cx="21" cy="30" rx="5.0" ry="3.6" fill="#e8e6d6" />
          <ellipse cx="33" cy="30" rx="4.8" ry="3.4" fill="#e8e6d6" />
          <ellipse cx="41" cy="33" rx="3.8" ry="2.8" fill="#e8e6d6" />
          {/* 김 조각 — 아래 중앙에만 붙임 */}
          <rect x="15" y="29" width="20" height="14" rx="2.5" fill="#111" />
          <rect x="17" y="31" width="16" height="11" rx="2" fill="#192e13" />
          {/* 김 질감 */}
          <line x1="19" y1="34" x2="31" y2="32" stroke="#36542c" strokeWidth="1.2" />
          <line x1="20" y1="39" x2="31" y2="37" stroke="#36542c" strokeWidth="1.0" />
        </svg>
      )}
      {type === 'speed' && (
        <div style={styles.speedIcon}>
          <span style={styles.speedLine1} />
          <span style={styles.speedLine2} />
          <span style={styles.speedLine3} />
        </div>
      )}
      {type === 'health' && (
        <div style={styles.healthIcon}>
          <span style={styles.healthH} />
          <span style={styles.healthV} />
        </div>
      )}
        </span>
      )}
    </div>
  )
}

// 상단 띠 왼쪽 칸의 점수: 24px에서 시작해, 칸 폭(프레임 폭의 절반 − 시간 − 가방)을 글자 수로 나눈 만큼까지만 커진다. 시간 칸으로 넘어가지 않는다.
// cqw = 게임 프레임 폭. 숫자 한 자 폭 ≈ 0.56em.
function fitScoreFontSize(text) {
  const em = (Math.max(3, String(text).length) * 0.56).toFixed(2)
  return `clamp(10px, calc((38.5cqw - 74px) / ${em}), 24px)`
}

// Stage 6 엔딩 컷을 이미 튼 판. HUD가 다시 마운트돼도 남아야 해서 모듈에 둔다.
let part1EndingShownRunKey = null

export default function HUD({
  onOpenCoinShop,
  onGoToTitle,
  onGoToLobby,
  onGoToRanking,
  onOpenMissionCenter,
  onOpenWeaponEncyclopedia,
  onOpenRosariRoom,
  devCheatsVisible = false,
  showGameoverResultImmediately = false,
}) {
  const t = useT()
  // 과학적 기수법 설정을 구독한다 - 토글하면 즉시 표기가 바뀐다.
  const gameNumber = useGameNumber()
  const authUser = useAuthStore((state) => state.user)
  const devToolsVisible = DEV_CHEATS_ENABLED && devCheatsVisible
  const showMasterRoleBadge = isProjectMaster(authUser)
  const questBagButtonRef = useRef(null)
  const viewZoomedIn = useViewZoom((s) => s.zoomedIn)
  const toggleViewZoom = useViewZoom((s) => s.toggle)
  const questCloseButtonRef = useRef(null)
  const wasQuestInventoryOpenRef = useRef(false)
  const runOutfitId = useGameStore((s) => s.runOutfitId)
  const newlyUnlockedOutfitIds = useGameStore((s) => s.newlyUnlockedOutfitIds)
  const goldMultiplier = useGameStore((s) => s.player?.goldMultiplier ?? 1)
  const runButtons = useGameStore((s) => s.runButtons ?? 0)
  const {
    player, weapons, phase, pauseSource,
    elapsed, currentStageId, gameKey, bossSpawned, bossSpawnSec,
    goldSession, goldTotal, recentMilestone,
    newlyUnlockedWeaponIds, levelUpChoiceSerial, levelUpAcquireExposureKeys, levelUpWeaponCycleIds, levelUpOwnedWeaponCycleIds, pendingGuaranteedUpgradeChoiceKeys, pendingWeaponReplacement,
    escapePortalActive, matildaSpawned, deathCause, bossBonus, bossDefeated,
    studentDialogue, introDialogue, introStageId,
    questProgress, questToast, newQuestItemIds, bossPassiveUnlocks,
    clearMilestone, applyUpgrade, recordLevelupAcquireExposure, recordLevelupWeaponCycle, recordLevelupOwnedWeaponCycle, consumeGuaranteedUpgradeChoices, discardUnavailableGuaranteedUpgradeChoices,
    confirmWeaponReplacement, cancelWeaponReplacement, discardPendingWeapon,
    cheatAcquireWeapon, resumeFromLevelup,
    restartCurrentStage, continueToNextStage, continuousScoreBase, escapeResult,
    busRampageActiveFlag, busRampageDone, busRampageArrivalSeen, busRampageOfferPending,
    togglePause, resumeGame, quitPausedRun, spawnMatilda,
    closeStudentDialogue, advanceIntro, skipIntro, toggleQuestInventory, closeQuestInventory,
    clearQuestToast, markQuestInventorySeen,
    missionProgress,
  } = useGameStore(useShallow((s) => ({
    player:               s.player,
    weapons:              s.weapons,
    phase:                s.phase,
    pauseSource:          s.pauseSource,
    elapsed:              s.elapsedMs,
    currentStageId:       s.currentStageId,
    gameKey:              s.gameKey,
    bossSpawned:          s.bossSpawned,
    bossSpawnSec:         s.bossSpawnSec,
    goldSession:          s.goldSession,
    goldTotal:            s.goldTotal,
    recentMilestone:      s.recentMilestone,
    newlyUnlockedWeaponIds: s.newlyUnlockedWeaponIds,
    levelUpChoiceSerial:  s.levelUpChoiceSerial,
    levelUpAcquireExposureKeys: s.levelUpAcquireExposureKeys,
    levelUpWeaponCycleIds: s.levelUpWeaponCycleIds,
    levelUpOwnedWeaponCycleIds: s.levelUpOwnedWeaponCycleIds,
    pendingGuaranteedUpgradeChoiceKeys: s.pendingGuaranteedUpgradeChoiceKeys,
    pendingWeaponReplacement: s.pendingWeaponReplacement,
    escapePortalActive:   s.escapePortalActive,
    matildaSpawned:       s.matildaSpawned,
    deathCause:           s.deathCause,
    bossBonus:            s.bossBonus,
    bossDefeated:         s.bossDefeated,
    studentDialogue:      s.studentDialogue,
    introDialogue:        s.introDialogue,
    introStageId:         s.introStageId,
    questProgress:        s.questProgress,
    questToast:           s.questToast,
    newQuestItemIds:      s.newQuestItemIds,
    bossPassiveUnlocks:   s.bossPassiveUnlocks,
    clearMilestone:       s.clearMilestone,
    applyUpgrade:         s.applyUpgrade,
    recordLevelupAcquireExposure: s.recordLevelupAcquireExposure,
    recordLevelupWeaponCycle: s.recordLevelupWeaponCycle,
    recordLevelupOwnedWeaponCycle: s.recordLevelupOwnedWeaponCycle,
    consumeGuaranteedUpgradeChoices: s.consumeGuaranteedUpgradeChoices,
    discardUnavailableGuaranteedUpgradeChoices: s.discardUnavailableGuaranteedUpgradeChoices,
    confirmWeaponReplacement: s.confirmWeaponReplacement,
    cancelWeaponReplacement: s.cancelWeaponReplacement,
    discardPendingWeapon: s.discardPendingWeapon,
    cheatAcquireWeapon:   s.cheatAcquireWeapon,
    resumeFromLevelup:    s.resumeFromLevelup,
    restartCurrentStage:  s.restartCurrentStage,
    continueToNextStage:   s.continueToNextStage,
    continuousScoreBase:   s.continuousScoreBase ?? 0,
    escapeResult:         s.escapeResult,
    // 버스 판: 마운트 판단용 불리언만 고른다(처치·초는 BusRampageHud가 직접 구독 — 처치마다 HUD 전체가 다시 그려지지 않게).
    busRampageActiveFlag: s.busRampage?.active === true,
    busRampageDone:       s.busRampage?.done === true,
    busRampageArrivalSeen: s.busRampage?.arrivalSeen === true,
    busRampageOfferPending: selectBusRampageOfferPending(s),
    togglePause:          s.togglePause,
    resumeGame:           s.resumeGame,
    quitPausedRun:        s.quitPausedRun,
    spawnMatilda:         s.spawnMatilda,
    closeStudentDialogue: s.closeStudentDialogue,
    advanceIntro:         s.advanceIntro,
    skipIntro:            s.skipIntro,
    toggleQuestInventory: s.toggleQuestInventory,
    closeQuestInventory:  s.closeQuestInventory,
    clearQuestToast:      s.clearQuestToast,
    markQuestInventorySeen: s.markQuestInventorySeen,
    missionProgress: s.missionProgress,
  })))

  // 무한 모드는 런 길이에 상한이 없다. mm:ss 고정 표기는 100시간을 '6000:00'으로 뭉개
  // 몇 시간째인지 못 읽게 만든다 - 한 시간을 넘기면 h:mm:ss로 자란다.
  const runClock = formatRunClock(elapsed)
  // 실시간 점수. 탈출구가 열린 뒤 "더 버틸까 / 지금 나갈까"를 저울질하려면 지금 점수가 보여야 한다.
  // 점수식은 복제하지 않고 랭킹과 같은 getRankingScore를 쓴다. 런 중에는 아직 미클리어다.
  // 보스를 잡았으면 처치 순간 고정된 보스 보너스가 실시간 점수에도 바로 붙는다.
  const liveScore = continuousScoreBase + getRankingScore({
    stageId: currentStageId,
    survivalSeconds: Math.floor(elapsed / 1000),
    cleared: false,
    bossBonus,
  })
  const stageConfig = getStageConfig(currentStageId)
  const locale = useLocale()
  const nextStageId = getNextStageId(currentStageId)
  // 탈출 결과창의 이어 가기는 이번 런 보스 처치가 최소 조건이다. 탈출구로만 나왔으면 로비만 보인다.
  const continuationStageId = getClearContinuationStageId(currentStageId, { bossDefeated })
  // 1부 마지막 스테이지(Stage 6) 탈출 결과: 구출 장면·엔딩 컷·제목·완결 한 줄만 다르다. 이어 가기는 다른 스테이지와 같다.
  const isPart1Finale = phase === 'cleared' && currentStageId === PART1_FINAL_STAGE_ID
  // Stage 6 탈출구 클리어: 결승 테이프가 끊기는 동안(~0.7초) 결과창·엔딩 컷을 미룬다(useStage6ClearPanelHold.js).
  const clearPanelHeld = useStage6ClearPanelHold({ stageId: currentStageId, phase, escapePortalActive, gameKey })
  // Stage 6 스토리 컷(Terry 2026-12-07, Stage6StoryCut.jsx): 결승 테이프 뒤 · 1부 엔딩 컷 앞. 플레이어마다 한 번만
  // (최고관리자는 클리어마다 — Terry 12-09 "무조건 나는 계속 봐야돼").
  // 볼지 말지는 판(gameKey)마다 클리어 순간 한 번 정한다 — 컷 끝에 '봤음'이 켜져도 이번 판의 흐름은 흔들리지 않는다.
  const stage6StoryDecisionRef = useRef({ key: null, play: false })
  // 엔딩 컷까지 본 판은 결과창에서 상점·랭킹에 갔다 와도(HUD 재마운트) 컷을 다시 틀지 않는다.
  const part1RunKey = useGameStore((s) => `${s.progressRunId}:${s.gameKey}`)
  const part1EndingSeen = part1EndingShownRunKey === part1RunKey
  if (!isPart1Finale) stage6StoryDecisionRef.current = { key: null, play: false }
  else if (stage6StoryDecisionRef.current.key !== gameKey) {
    stage6StoryDecisionRef.current = { key: gameKey, play: !part1EndingSeen && shouldPlayStage6Story({ stageId: currentStageId, phase, user: authUser }) }
  }
  const [stage6StoryDoneKey, setStage6StoryDoneKey] = useState(null)
  const stage6StoryOpen = isPart1Finale && !clearPanelHeld && stage6StoryDecisionRef.current.play && stage6StoryDoneKey !== gameKey
  const finishStage6Story = useCallback(() => setStage6StoryDoneKey(gameKey), [gameKey])
  const [part1EndingIndex, setPart1EndingIndex] = useState(-1)
  const part1EndingOpen = isPart1Finale && part1EndingIndex >= 0
  useEffect(() => {
    if (!isPart1Finale) {
      setPart1EndingIndex(-1)
      return
    }
    if (clearPanelHeld || stage6StoryOpen) return
    if (part1EndingShownRunKey === part1RunKey) return
    part1EndingShownRunKey = part1RunKey
    setPart1EndingIndex(0)
  }, [isPart1Finale, part1RunKey, clearPanelHeld, stage6StoryOpen])
  const closePart1Ending = useCallback(() => setPart1EndingIndex(-1), [])
  const advancePart1Ending = useCallback(() => {
    setPart1EndingIndex((index) => (index < 0 || index >= PART1_ENDING_IDS.length - 1 ? -1 : index + 1))
  }, [])
  useEffect(() => {
    if (!part1EndingOpen) return undefined
    playDialogueVoice(getDialogueText(PART1_ENDING_IDS[part1EndingIndex]), 'protagonistIntro', { volume: 1 })
    return () => stopDialogueVoice()
  }, [part1EndingOpen, part1EndingIndex])
  // Stage 3 탈출(보스 처치 여부 무관)마다 니쿠오 컷 → 선택 → (레이서) → 로비. 컷 상태는 NikuoCut.jsx가 가진다.
  const isNikuoCutStage = isNikuoCutStageFor(phase, currentStageId)
  // Stage 8 탈출 → 마을버스 기사 컷(Terry 2026-12-12). phase는 컷·버스 판·종점 카드 내내 'cleared'.
  // - 제안 컷: 스8 클리어 + 랭킹 쓰기가 기다리는 중 + 버스 판을 아직 시작하지 않음(busRampage null) — 두 번 뜰 수 없다.
  //   탑니다 → startBusRampage(), 타지 않습니다 → declineBusRampage()(0점으로 결과 확정 → 대기가 풀려 컷이 내려가고 결과창).
  // - 버스 판(busRampage.active): 아래 return 앞에서 HUD 전체를 BusRampageHud 하나로 바꾼다(일시정지·HP·XP·무기·결과창 없음).
  // - 판 끝(busRampage.done): 기사 「종점」 카드 → 탭 → markBusRampageArrivalSeen() → 일반 Stage 8 결과창(로비로 바로 가지 않는다).
  //   카드를 닫았는지는 스토어 busRampage.arrivalSeen — 결과창에서 코인샵·미션에 갔다 와 HUD가 다시 마운트돼도 다시 뜨지 않는다.
  //   카드가 닫힐 때까지는 버스 전용 화면(아래 return 앞)이라 일반 상단 줄·HP·무기·일시정지가 비치지 않는다.
  // 정본 판정은 스토어 selectBusRampageOfferPending(이번 런의 Stage 8 결과가 기다리는 중 + busRampage null). 스테이지 확인은 겹쳐 둔다.
  const busDriverOfferOpen = isBusDriverCutStageFor(phase, currentStageId) && busRampageOfferPending
  const busRampageActive = phase === 'cleared' && busRampageActiveFlag
  const busArrivalOpen = phase === 'cleared' && busRampageDone && !busRampageActive && !busRampageArrivalSeen
  const busFlowHidesResult = busDriverOfferOpen || busRampageActive || busArrivalOpen
  // 제안 컷이 뜰 때 버스 판 소리(엔진 루프·효과음)를 미리 준비한다(soundmini lib/busRampageAudio.js). BGM은 건드리지 않는다.
  useEffect(() => {
    if (busDriverOfferOpen) prepareBusRampageAudio()
  }, [busDriverOfferOpen])
  // 두 선택은 늘 실제 함수다. 컷은 누르는 순간 닫히므로, 스토어가 판을 시작하지 못하면(false·액션 없음)
  // 0점으로 결과를 확정해 숨은 결과창 뒤에 멈춰 있지 않게 한다.
  const declineBus = useCallback(() => {
    const s = useGameStore.getState()
    if (typeof s.declineBusRampage === 'function' && s.declineBusRampage()?.ok === true) return
    s.finalizeDeferredStageResult?.({ racerKills: 0 })
  }, [])
  const boardBus = useCallback(() => {
    const s = useGameStore.getState()
    if (typeof s.startBusRampage === 'function' && s.startBusRampage() === true) return
    declineBus()
  }, [declineBus])
  const closeBusArrival = useCallback(() => {
    const s = useGameStore.getState()
    if (typeof s.markBusRampageArrivalSeen === 'function') s.markBusRampageArrivalSeen()
    // 액션이 없으면(배선 누락) 같은 표시를 직접 남긴다 — 카드가 닫히지 않아 결과창에 못 가는 일은 없게.
    else if (s.busRampage) useGameStore.setState({ busRampage: { ...s.busRampage, arrivalSeen: true } })
  }, [])
  // 6→7 바이크 구간(lib/slteraRacerBonus.js 스위치, 지금은 DEV ?qaStage6Ride=1 에서만 켜짐): 1부 엔딩 컷이 끝난 뒤
  // 같은 니쿠오 컷 → 탑니다(레이서) / 타지 않습니다 → finalizeDeferredStageResult({ racerKills }) → 로비.
  // 스위치가 꺼져 있으면(플레이어) false라 Stage 6 엔딩은 지금과 똑같다.
  const isStage6RideCut = isPart1Finale && isStage6RacerLegEnabled() && !clearPanelHeld
    && part1EndingSeen && part1EndingIndex < 0
  // 마을 해변 바이크 구간(lib/slteraRacerBonus.js BIKE_BEACH_LEG_*, Terry 12-12 승인으로 플레이어에게 열림):
  // 그 스테이지 탈출마다 니쿠오 컷 → 탑니다(레이서) / 타지 않습니다 → finalizeDeferredStageResult({ racerKills }) →
  // 컷이 내려가고 그 스테이지의 일반 결과창(이어 가기 포함). 컷은 이번 런의 결과가 보류된 동안에만 뜬다 — 확정되거나
  // 런이 다른 길로 끝나면(로비·새 판) 보류가 풀려 컷도 사라진다. 결과창은 Stage 6 구간처럼 흰 층(59)이 덮는다.
  const bikeBeachResultPending = useGameStore((s) => s.deferredStageResult != null
    && s.deferredStageResult.stageId === s.currentStageId && s.deferredStageResult.runId === s.progressRunId)
  const isBikeBeachCut = phase === 'cleared' && currentStageId === BIKE_BEACH_LEG_STAGE_ID && isBikeBeachLegEnabled() && bikeBeachResultPending
  const stageClearScore = escapeResult?.stageScore ?? getRankingScore({
    stageId: currentStageId,
    survivalSeconds: Math.floor(elapsed / 1000),
    cleared: true,
    bossBonus,
  })
  const clearTotalScore = escapeResult?.totalScore ?? continuousScoreBase + stageClearScore
  const showResultDevTools = devToolsVisible && (phase === 'gameover' || phase === 'cleared')
  const questInventoryOpen = phase === 'paused' && pauseSource === 'quest'
  const stageQuests = useMemo(() => getStageQuestDefinitions(currentStageId), [currentStageId])
  const bossPassiveSlots = useMemo(() => {
    const passiveItems = Object.values(BOSS_PASSIVE_ITEMS)
    return Array.from({ length: BOSS_PASSIVE_ITEM_UI_CAPACITY }, (_, index) => {
      const item = passiveItems[index]
      return item && isBossPassiveItemUnlocked(bossPassiveUnlocks, item.id)
        ? { ...item, icon: BOSS_PASSIVE_ITEM_ICONS[item.id] ?? '◆' }
        : null
    })
  }, [bossPassiveUnlocks])
  const visibleQuests = useMemo(
    () => stageQuests.filter((quest) => ['active', 'item-acquired', 'completed'].includes(questProgress?.[quest.id]?.status)).slice(0, 2),
    [questProgress, stageQuests],
  )
  const activeQuestCount = useMemo(
    () => stageQuests.filter((quest) => ['active', 'item-acquired'].includes(questProgress?.[quest.id]?.status)).length,
    [questProgress, stageQuests],
  )
  const heldQuestItems = useMemo(
    () => stageQuests.filter((quest) => {
      const progress = questProgress?.[quest.id]
      return progress?.itemHeld || progress?.status === 'item-acquired'
    }),
    [questProgress, stageQuests],
  )
  const questToastMessage = useMemo(() => {
    if (!questToast) return null
    if (typeof questToast === 'string') return questToast
    const quest = getQuestDefinition(questToast.questId)
    if (!quest) return null
    const title = translate(`quest.${quest.id}.title`, null, quest.title)
    if (questToast.type === 'item') {
      const item = translate(`quest.${quest.id}.itemName`, null, quest.item.name)
      return translate('hud.questToastItem', { item })
    }
    if (questToast.type === 'completed') return translate('hud.questToastDone', { title, gold: Math.round(quest.rewardGold * goldMultiplier) })
    return translate('hud.questToastStart', { title })
  }, [questToast, goldMultiplier])
  const questStarted = typeof questToast === 'object' && questToast?.type === 'started'
  const questItemReceived = typeof questToast === 'object' && questToast?.type === 'item'
  const questCompleted = typeof questToast === 'object' && questToast?.type === 'completed'
  const questToastQuest = useMemo(() => {
    if (typeof questToast !== 'object' || !questToast?.questId) return null
    return getQuestDefinition(questToast.questId)
  }, [questToast])
  const questPopupNextAction = useMemo(() => {
    if (!questToastQuest) return null
    if (questStarted) {
      return translate('hud.questToastNextObjective', {
        objective: translate(`quest.${questToastQuest.id}.objective`, null, questToastQuest.objective),
      })
    }
    if (questCompleted) {
      return translate('hud.questToastRewardReceived', { gold: Math.round(questToastQuest.rewardGold * goldMultiplier) })
    }
    if (!questItemReceived) return null
    const isInstall = questToastQuest.completion.kind === 'install'
    const targetKey = isInstall ? 'target' : 'giver'
    const target = translate(`quest.${questToastQuest.id}.${targetKey}`, null, questToastQuest.completion.name)
    const actionKey = isInstall
      ? 'hud.questToastNextInstall'
      : 'hud.questToastNextReturn'
    return translate(actionKey, { target })
  }, [questCompleted, questItemReceived, questStarted, questToastQuest, goldMultiplier])
  const questDialoguePopup = Boolean(
    studentDialogue
    && studentDialogue.subjectType === 'quest'
    && questToastQuest
    && (
      (questStarted && studentDialogue.dialogueId === questToastQuest.startDialogueId)
      || (questCompleted && studentDialogue.dialogueId === questToastQuest.completionDialogueId)
    )
  )
  const activeWeapons = useMemo(
    () => Object.entries(weapons).filter(([, w]) => w.active),
    [weapons],
  )
  const missionSummary = useMemo(() => {
    const statuses = Object.values(MISSION_BY_ID).filter((mission) => isMissionVisible(missionProgress, mission)).map((mission) => ({ mission, ...getMissionStatus(missionProgress, mission) }))
    const completed = statuses.filter((entry) => entry.state === 'completed_unclaimed')
    const progressed = statuses.filter((entry) => entry.counter > 0 && entry.state === 'active')
    return { completed, progressed }
  }, [missionProgress])

  // phase가 'levelup'으로 바뀌는 순간 한 번만 선택지를 고정한다.
  // 보장/노출 ledger는 표시 직후 effect에서 바뀌므로, 같은 화면의 카드가 바뀌지 않게 의존성에서 제외한다.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const levelupSelection = useMemo(
    () => phase === 'levelup'
      ? pickFour(
        player.level,
        weapons,
        player,
        pendingGuaranteedUpgradeChoiceKeys,
        levelUpAcquireExposureKeys,
        levelUpWeaponCycleIds,
        levelUpOwnedWeaponCycleIds,
        getAccountUnlockableWeaponIds().filter((weaponId) => isWeaponUnlocked(weaponId)),
      )
      : { choices: [], nextExposedAcquireKeys: [], nextWeaponCycleIds: [], nextOwnedWeaponCycleIds: [], displayedGuaranteedKeys: [] },
    [phase, player.level, weapons, levelUpChoiceSerial],
  )
  const { choices, nextExposedAcquireKeys, nextWeaponCycleIds, nextOwnedWeaponCycleIds, displayedGuaranteedKeys } = levelupSelection
  useEffect(() => {
    if (phase !== 'levelup') return
    recordLevelupAcquireExposure(nextExposedAcquireKeys, levelUpChoiceSerial)
    recordLevelupWeaponCycle(nextWeaponCycleIds, levelUpChoiceSerial)
    recordLevelupOwnedWeaponCycle(nextOwnedWeaponCycleIds, levelUpChoiceSerial)
    if (displayedGuaranteedKeys.length > 0) {
      consumeGuaranteedUpgradeChoices(displayedGuaranteedKeys, levelUpChoiceSerial)
      return
    }
    const permanentlyUnavailable = pendingGuaranteedUpgradeChoiceKeys
      .filter((key) => isGuaranteedFollowupPermanentlyUnavailable(key, weapons))
    if (permanentlyUnavailable.length > 0) {
      discardUnavailableGuaranteedUpgradeChoices(permanentlyUnavailable, levelUpChoiceSerial)
    }
  }, [
    choices,
    consumeGuaranteedUpgradeChoices,
    discardUnavailableGuaranteedUpgradeChoices,
    displayedGuaranteedKeys,
    levelUpChoiceSerial,
    nextExposedAcquireKeys,
    nextWeaponCycleIds,
    nextOwnedWeaponCycleIds,
    pendingGuaranteedUpgradeChoiceKeys,
    phase,
    recordLevelupAcquireExposure,
    recordLevelupWeaponCycle,
    recordLevelupOwnedWeaponCycle,
    weapons,
  ])
  const [levelupChoicesReadySerial, setLevelupChoicesReadySerial] = useState(null)
  const levelupChoicesReady = phase === 'levelup' && levelupChoicesReadySerial === levelUpChoiceSerial
  const isReplacementSafeOwnedWeaponUpgrade = (choice) => {
    if (!pendingWeaponReplacement) return true
    const effect = UPGRADE_EFFECTS[choice?.key]
    return effect?.kind !== 'acquire'
      && effect?.weapon
      && weapons[effect.weapon]?.active === true
  }
  const isLevelupChoiceDisabled = (choice) => !levelupChoicesReady || !isReplacementSafeOwnedWeaponUpgrade(choice)
  const handleLevelupChoiceAnimationEnd = (event, index) => {
    if (index !== choices.length - 1) return
    if (event.target !== event.currentTarget) return
    const animationName = event.animationName ?? event.nativeEvent?.animationName
    if (animationName !== 'levelupCardPop') return
    setLevelupChoicesReadySerial(levelUpChoiceSerial)
  }
  const lowHp   = player.hp / player.maxHp < 0.3
  const isGameover = phase === 'gameover'
  // 스8 상점에서 이번 판에 쓴 골드(결과창 한 줄, 화면 전용 — 저장과 무관). 상점이 없는 스테이지는 늘 0이라 줄이 없다.
  const shopGoldSpent = (phase === 'gameover' || phase === 'cleared') ? getShopRunSpend(gameKey) : 0
  const isMatildaGameover = isGameover && deathCause === 'matilda'
  const [gameoverModalReady, setGameoverModalReady] = useState(
    () => showGameoverResultImmediately && isGameover,
  )
  const immediateGameoverConsumedRef = useRef(false)
  const immediateGameoverMountRef = useRef(showGameoverResultImmediately && isGameover)
  const [isTitleReturnConfirmOpen, setIsTitleReturnConfirmOpen] = useState(false)
  // 일시정지 확인창이 어디로 나가는지: 'lobby'(로비로 돌아가기) 또는 'title'(타이틀로 돌아가기).
  const [exitConfirmTarget, setExitConfirmTarget] = useState('lobby')
  // 2026-12-09 Terry: 타이틀로 돌아가기 버튼이 있는 결과창(게임오버·탈출 성공)에서도 로비/타이틀로 나가기 전에
  // 한 번 더 묻는다. null | 'lobby' | 'title'. 확인창은 결과창 위에 겹쳐 띄우므로 취소하면 결과창이 그대로 남는다.
  const [resultExitConfirm, setResultExitConfirm] = useState(null)
  // Pause-screen settings (music/SFX volume etc.). Reuses the lobby settings modal.
  const [isPauseSettingsOpen, setIsPauseSettingsOpen] = useState(false)
  const [weaponCheatOpen, setWeaponCheatOpen] = useState(false)
  const [matildaDialogueVisible, setMatildaDialogueVisible] = useState(false)
  // 'idle' → 'kiss'(손키스·하트 비행) → 'hit'(버스트+흔들림) → 'grayscale'(흑백)
  const [matildaDeathStage, setMatildaDeathStage] = useState('idle')
  const [portalObjective, setPortalObjective] = useState(null)
  const previousMatildaSpawnedRef = useRef(matildaSpawned)
  const weaponCheatItems = useMemo(
    () => Object.entries(WEAPON_CATALOG).map(([id, entry]) => ({ id, label: entry.label, icon: WEAPON_KEY_TO_ICON[id] })),
    [],
  )

  // 종료 화면 "다음 해금 가능 무기" 미리보기 — minLevel이 가장 낮은 미해금 무기 1개.
  const nextUnlock = useMemo(() => getNextUnlockPreview(phase, weapons), [phase, weapons])

  // 플레이테스트 로그 전송은 개발용 치트 도구다. 결과 CTA와 섞지 않는다.
  const [copyStatus, setCopyStatus] = useState('idle')
  const resetCopyStatusSoon = () => setTimeout(() => setCopyStatus('idle'), 2000)
  const copyPlaytestLog = async () => {
    const summary = buildPlaytestSummary()
    try {
      await sendPlaytestSummaryToAssistant({ summary })
      setCopyStatus('sent')
      resetCopyStatusSoon()
    } catch {
      try {
        await navigator.clipboard.writeText(JSON.stringify(summary, null, 2))
        setCopyStatus('copied')
      } catch {
        setCopyStatus('error')
      }
      resetCopyStatusSoon()
    }
  }
  const resultDevTools = showResultDevTools ? (
    <div data-testid="result-dev-tools" style={styles.resultDevTools}>
      <button type="button" style={styles.devCopyBtn} onClick={copyPlaytestLog}>
        {copyStatus === 'sent'
          ? translate('hud.sendLogDone', null, '전송 완료')
          : copyStatus === 'copied'
            ? translate('hud.copyLogDone')
            : copyStatus === 'error'
              ? translate('hud.copyLogFail')
              : translate('hud.sendLog', null, '📨 로그 전송')}
      </button>
    </div>
  ) : null

  const bossWarning = useMemo(() => {
    if (bossSpawned || phase !== 'playing') return null
    const elapsedSec = elapsed / 1000
    // 보스 등장도 이 경고도 실제 경과 시간을 본다 — "3초 전 카운트다운"이 실제 등장과 맞는다.
    const tableWarningSec = bossSpawnSec ?? stageConfig.bossWarningSec ?? 180
    const warningSec = tableWarningSec
    if (elapsedSec < warningSec - BOSS_TELEGRAPH_LEAD_SEC || elapsedSec >= warningSec) return null
    return Math.max(1, Math.ceil(warningSec - elapsedSec))
  }, [bossSpawnSec, bossSpawned, elapsed, phase, stageConfig.bossWarningSec])

  // stage2/stage4는 e04IntroSec가 E04 실발사 게이트와 일치하므로 허위 경고가 아니다.
  // stage3은 e04IntroSec(34)이 HUD 힌트용이라 실발사(72)와 어긋나 여기서 제외한다.
  // stage5(12초)·stage6(8초)는 실발사 게이트(getE04IntroSec)를 그대로 읽는다.
  const e04IntroWarning = useMemo(() => {
    if (!E04_INTRO_WARNING_KEYS[currentStageId] || phase !== 'playing') return null
    const introSec = currentStageId === 'stage5' || currentStageId === 'stage6'
      ? getE04IntroSec(currentStageId)
      : stageConfig.e04IntroSec ?? 90
    const elapsedSec = elapsed / 1000
    if (elapsedSec < introSec - 3 || elapsedSec >= introSec) return null
    return Math.max(1, Math.ceil(introSec - elapsedSec))
  }, [currentStageId, elapsed, phase, stageConfig.e04IntroSec])

  // 대형(형태) 버스트 스폰 예고 배너 라벨. stage2는 현재 빈 정본([]),
  // stage3는 개방 아레나 포위 편대(STAGE3_SPAWN_TELEGRAPHS),
  // stage4는 급식실 편대(STAGE4_SPAWN_TELEGRAPHS)를 예고한다.
  // stage3~6 행은 labelKey가 있어 t(labelKey, null, label)로 ko/en/ja를 낸다.
  const formationWarning = useMemo(() => {
    if (phase !== 'playing') return null
    const telegraphs = currentStageId === 'stage6'
      ? (STAGE6_SPAWN_TELEGRAPHS ?? [])
      : currentStageId === 'stage5'
        ? (STAGE5_SPAWN_TELEGRAPHS ?? [])
        : currentStageId === 'stage4'
      ? (STAGE4_SPAWN_TELEGRAPHS ?? [])
      : currentStageId === 'stage3'
        ? (STAGE3_SPAWN_TELEGRAPHS ?? [])
        : currentStageId === 'stage2'
          ? (STAGE2_SPAWN_TELEGRAPHS ?? [])
          : []
    if (telegraphs.length === 0) return null
    const elapsedSec = elapsed / 1000
    const hit = telegraphs.find(
      (t) => elapsedSec >= t.sec - t.leadSec && elapsedSec < t.sec,
    )
    if (!hit) return null
    return hit.labelKey ? translate(hit.labelKey, null, hit.label) : hit.label
  }, [currentStageId, elapsed, phase, locale])

  // 마틸다 등장 전 카운트다운
  const matildaWarning = useMemo(() => {
    if (phase !== 'playing') return null
    const elapsedSec = elapsed / 1000
    const spawnSec = stageConfig.matildaSec ?? 420
    const warnSec = Math.max(0, spawnSec - MATILDA_COUNTDOWN_SECONDS)
    if (elapsedSec < warnSec || elapsedSec >= spawnSec) return null
    return Math.max(1, Math.ceil(spawnSec - elapsedSec))
  }, [elapsed, phase, stageConfig.matildaSec])

  // 보스/마틸다 경고 카운트가 바뀔 때마다 틱 사운드 1회.
  // 같은 값에 두 번 울리지 않는다 — useWarningCueOncePerValue 주석 참고.
  useWarningCueOncePerValue(bossWarning, gameKey, () => {
    emitSfx({ id: 'bossWarning', volume: 0.5 })
  })
  useWarningCueOncePerValue(matildaWarning, gameKey, (count) => {
    emitSfx({ id: count === 1 ? 'matildaCountdownEnd' : 'matildaWarningTick', volume: 0.7 })
  })
  // 대형 스폰 예고 라벨이 새로 뜰 때(null→label 또는 label 변경) 경고음 1회.
  // 값이 라벨 문자열이라 같은 편대가 pause/resume으로 다시 울리는 것도 같이 막힌다.
  useWarningCueOncePerValue(formationWarning, gameKey, () => {
    emitSfx({ id: 'bossWarning', volume: 0.6 })
  })

  // 탈출구 등장 알림: 등장 직후 3초간 표시
  const portalFlash = useMemo(() => {
    if (!escapePortalActive || phase !== 'playing') return false
    const portalMs = (stageConfig.escapePortalSec ?? 240) * 1000
    return elapsed < portalMs + 3000
  }, [escapePortalActive, elapsed, phase, stageConfig.escapePortalSec])

  useEffect(() => {
    if (!escapePortalActive || phase !== 'playing') {
      setPortalObjective(null)
      return undefined
    }

    const refreshPortalObjective = () => setPortalObjective(getPortalObjective(playerPos, portalTarget))
    refreshPortalObjective()
    const interval = setInterval(refreshPortalObjective, 250)
    return () => clearInterval(interval)
  }, [escapePortalActive, phase])

  useEffect(() => {
    if (!recentMilestone) return undefined
    const timer = setTimeout(clearMilestone, 2000)
    return () => clearTimeout(timer)
  }, [clearMilestone, recentMilestone])

  useEffect(() => {
    if (!isGameover) {
      setGameoverModalReady(false)
      immediateGameoverConsumedRef.current = showGameoverResultImmediately
      immediateGameoverMountRef.current = false
      return undefined
    }

    if (showGameoverResultImmediately && !immediateGameoverConsumedRef.current) {
      immediateGameoverConsumedRef.current = true
      setGameoverModalReady(true)
      return undefined
    }

    if (showGameoverResultImmediately && immediateGameoverMountRef.current) return undefined

    // 마틸다 사망도 다른 사망과 같은 대기시간을 쓴다. 예전에는 MATILDA_DIALOGUE_MS(5000)를
    // 더해 결과창이 6초 뒤에야 떴다 — 즉사인데 화면이 6초간 멈춘 것처럼 보였다.
    // 마틸다 대사는 흑백 페이드 동안 그대로 나온다(showMatildaDialogue). 2026-08-14 사용자 지시.
    // 마틸다 즉사는 손키스 하트 연출(MATILDA_KISS_RESULT_MS)이 끝난 뒤에 결과창을 띄운다.
    setGameoverModalReady(false)
    const timer = setTimeout(() => setGameoverModalReady(true), isMatildaGameover ? MATILDA_KISS_RESULT_MS : GAMEOVER_TRANSITION_MS)
    return () => clearTimeout(timer)
  }, [isGameover, isMatildaGameover, showGameoverResultImmediately])

  // 마틸다 접촉 사망 연출: 손키스 → 하트 버스트 → 흑백. 즉사 판정은 접촉 프레임에 이미 끝났다.
  // 이 effect가 연출 시계를 시작하고(lib/matildaKissDeath), 언마운트·재시작·로비 복귀 때 반드시 되돌린다.
  useEffect(() => {
    if (!isMatildaGameover || showGameoverResultImmediately) {
      setMatildaDeathStage('idle')
      resetMatildaKissDeath()
      return undefined
    }

    beginMatildaKissDeath(performance.now())
    setMatildaDeathStage('kiss')
    const blowTimer = setTimeout(() => emitSfx(MATILDA_KISS_BLOW_SFX), MATILDA_KISS_BLOW_MS)
    const hitTimer = setTimeout(() => {
      setMatildaDeathStage('hit')
      setMatildaKissStage('hit')
      emitSfx(MATILDA_KISS_POP_SFX)
      emitSfx(MATILDA_DEATH_IMPACT_SFX)
      // 크리티컬 히트와 똑같은 흔들림(strong 아님 = 90ms). 접근성 설정에서는 내보내지 않는다.
      if (!isCriticalScreenShakeReduced()) emitCriticalHitScreenShake(0, 0)
    }, MATILDA_KISS_HEART_HIT_MS)
    const grayscaleTimer = setTimeout(() => {
      setMatildaDeathStage('grayscale')
      setMatildaKissStage('grayscale')
    }, MATILDA_KISS_GRAYSCALE_DELAY_MS)
    const doneTimer = setTimeout(() => setMatildaKissStage('done'), MATILDA_KISS_RESULT_MS)

    return () => {
      clearTimeout(blowTimer)
      clearTimeout(hitTimer)
      clearTimeout(grayscaleTimer)
      clearTimeout(doneTimer)
      resetMatildaKissDeath()
    }
  }, [isMatildaGameover, showGameoverResultImmediately])

  useEffect(() => {
    if (phase !== 'paused') {
      setIsTitleReturnConfirmOpen(false)
      setIsPauseSettingsOpen(false)
    }
    if (phase !== 'gameover' && phase !== 'cleared') setResultExitConfirm(null)
  }, [phase])

  useEffect(() => {
    if (!matildaSpawned) {
      previousMatildaSpawnedRef.current = false
      setMatildaDialogueVisible(false)
      return undefined
    }

    if (previousMatildaSpawnedRef.current) return undefined

    previousMatildaSpawnedRef.current = true
    setMatildaDialogueVisible(true)
    const timer = setTimeout(() => setMatildaDialogueVisible(false), MATILDA_DIALOGUE_MS)
    return () => clearTimeout(timer)
  }, [matildaSpawned])

  useEffect(() => {
    if (!introDialogue) {
      stopDialogueVoice()
      return undefined
    }
    const line = introLine(introDialogue.index, introStageId)
    playDialogueVoice(line, 'protagonistIntro', { volume: 1 })
    return () => stopDialogueVoice()
  }, [introDialogue, introStageId])

  const showMatildaDialogue = matildaDialogueVisible || (isMatildaGameover && !gameoverModalReady)
  // 카메라가 맵 끝에서 멈춰 로자리가 화면 아래에 서 있으면 아래쪽 대사 상자를 위로 비켜 띄운다(전 스테이지 공통).
  const matildaDialogueRaised = useDialogueRaised(showMatildaDialogue, { live: true })
  const studentDialogueRaised = useDialogueRaised(!!studentDialogue)
  const playerEdge = usePlayerEdge()

  // 「다음 스테이지로」는 저장이 끝나야 넘어간다. 저장이 안 되면 아무 말 없이 그대로였다(2026-12-23) → 다른 저장 실패와 같은 문구를
  // 버튼 밑에 띄운다. 저장하는 내용·시점은 그대로이고, 버튼은 계속 눌린다. 문구는 그 판(gameKey)의 결과창에만 보인다.
  const [nextStageFailedKey, setNextStageFailedKey] = useState(null)
  const goToNextStage = async () => {
    setNextStageFailedKey(null)
    const timer = setTimeout(() => setNextStageFailedKey(gameKey), NEXT_STAGE_ANSWER_MS) // 연결이 끊겨 있으면 저장은 답이 오지 않는다
    const moved = await continueToNextStage()
    clearTimeout(timer)
    if (!moved && useGameStore.getState().progressSaveWarning) setNextStageFailedKey(gameKey)
  }
  const matildaDialogueLine = getDialogueText(isMatildaGameover ? 'matilda.death' : 'matilda.entry')

  useEffect(() => {
    if (!showMatildaDialogue) return undefined
    const stop = playDialogueVoice(matildaDialogueLine, 'matilda', { delayMs: 180, volume: 0.92 })
    return () => stop()
  }, [matildaDialogueLine, showMatildaDialogue])

  const confirmLobbyReturn = () => {
    if (!quitPausedRun()) return
    if (exitConfirmTarget === 'title' && titleExitAvailable) onGoToTitle()
    else if (onGoToLobby) onGoToLobby()
    else onGoToTitle?.()
  }

  // 2026-11-29 Terry: 로비로 나가는 버튼 밑에는 항상 "타이틀로 돌아가기". 같은 런 종료 경로
  // (확인창·quitPausedRun·앱의 leaveGameplay 저장/랭킹 처리)를 그대로 타고 도착지만 타이틀이다.
  // onGoToLobby가 없으면 로비 버튼이 이미 onGoToTitle로 떨어지므로 중복 버튼을 만들지 않는다.
  const titleExitAvailable = typeof onGoToLobby === 'function' && typeof onGoToTitle === 'function'
  // 결과창의 로비/타이틀 버튼은 바로 나가지 않고 확인창을 연다. 실제로 나가는 길(onGoToLobby/onGoToTitle →
  // 앱의 leaveGameplay 랭킹 마감·저장)은 예전 그대로다.
  const openResultExitConfirm = (target) => setResultExitConfirm(target === 'title' && titleExitAvailable ? 'title' : 'lobby')
  const confirmResultExit = () => {
    const target = resultExitConfirm
    setResultExitConfirm(null)
    if (target === 'title' && titleExitAvailable) onGoToTitle()
    else if (onGoToLobby) onGoToLobby()
    else onGoToTitle?.()
  }
  const openExitConfirm = (target) => {
    setExitConfirmTarget(target)
    setIsTitleReturnConfirmOpen(true)
  }

  const handleCheatAcquireWeapon = (id) => {
    cheatAcquireWeapon(id)
  }

  // CSS 키프레임 주입. 최초 1회만 추가한다.
  useEffect(() => {
    const style = document.createElement('style')
    style.id = 'hud-keyframes'
    style.textContent = `
      @keyframes hpBlink { 0%,100%{opacity:1} 50%{opacity:0.25} }
      @keyframes vignettePulse { 0%,100%{opacity:0.40} 50%{opacity:0.65} }
      @keyframes milestonePop { 0%{transform:translateY(-8px);opacity:0} 16%,82%{transform:none;opacity:1} 100%{transform:translateY(-8px);opacity:0} }
      @keyframes bossPulse { 0%,100%{transform:scale(1)} 50%{transform:scale(1.06)} }
      .hud-note-icon::before { content:attr(data-icon); }
      /* 안내 칸: 한꺼번에 둘까지만. 경고가 DOM 앞쪽이라 항상 먼저 보인다. */
      .hud-notices > .hud-note ~ .hud-note ~ .hud-note { display:none !important; }
      @keyframes gameoverGrayscaleFade {
        0%{opacity:0;backdrop-filter:grayscale(0);-webkit-backdrop-filter:grayscale(0)}
        100%{opacity:1;backdrop-filter:grayscale(1);-webkit-backdrop-filter:grayscale(1)}
      }
      @keyframes studentDialoguePop { 0%{transform:scale(0);opacity:0.4} 70%{transform:scale(1.04)} 100%{transform:scale(1);opacity:1} }
      @keyframes matildaDialoguePop { 0%{transform:translateX(-50%) scale(0.92);opacity:0.4} 70%{transform:translateX(-50%) scale(1.03)} 100%{transform:translateX(-50%) scale(1);opacity:1} }
      @keyframes hudButtonPulse { 0%{transform:scale(1.5)} 60%{transform:scale(0.92)} 100%{transform:scale(1)} }
      @media (prefers-reduced-motion: reduce) { .hud-run-buttons { animation:none !important; } }
      @keyframes levelupCardPop { 0%{opacity:0;transform:translateY(14px) scale(0.92)} 100%{opacity:1;transform:translateY(0) scale(1)} }
      .hud-pause-button:focus-visible,
      .hud-quest-bag-button:focus-visible,
      .hud-view-button:focus-visible,
      .levelup-upgrade-choice:focus-visible { outline:3px solid #fff8e8; outline-offset:3px; }
      /* 낮은 가로 화면에서는 상점 버튼이 일시정지 왼쪽으로 내려간다(StageShop.css) — 시점 버튼은 늘 일시정지 바로 위. */
      @media (min-width:700px) and (max-height:500px) { .hud-view-button { --hud-view-bottom:152px !important; } }
      /* HUD root is the query container (= game frame). A landscape phone shows the game in a
         ~202px-wide 9:16 frame, so window-based @media would pick the wide layout there. */
      @container (max-width:360px) {
        .levelup-upgrade-choice { min-height:126px !important; padding:7px 4px 8px !important; gap:3px !important; }
        .levelup-upgrade-choice .levelup-choice-label { font-size:12px !important; line-height:1.12 !important; display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; }
        .levelup-upgrade-choice .levelup-choice-desc { font-size:11px !important; line-height:1.2 !important; }
      }
      @container (max-width:300px) {
        /* 가로로 든 폰(게임 틀 폭 약 202px): 점수는 시간 아래로, 스테이지 이름은 숨긴다. */
        .hud-header-row { padding:0 8px !important; grid-template-rows:24px 13px; align-content:center; column-gap:4px !important; }
        .hud-clock { grid-area:1 / 2; height:24px !important; }
        .hud-stage-chip, .hud-live-score-label { display:none !important; }
        .hud-timer { font-size:22px !important; line-height:24px !important; }
        .hud-live-score { grid-area:2 / 2; padding-left:0 !important; align-items:center !important; }
        .hud-live-score-value { font-size:12px !important; }
        .hud-gold-chip { grid-area:1 / 3 / 3 / 4; }
        .hud-count-pill { padding:0 6px 0 4px !important; gap:3px !important; height:21px !important; font-size:12px !important; }
        .hud-note { font-size:13px !important; gap:6px !important; }
        .hud-pause-panel { padding:20px 14px !important; width:calc(100% - 24px) !important; }
        .hud-matilda-dialogue { grid-template-columns:52px minmax(0, 1fr) !important; gap:8px !important; padding:10px !important; min-height:0 !important; }
        .hud-matilda-dialogue > :first-child { width:52px !important; height:52px !important; }
      }
      @container (max-width:520px) {
        .levelup-upgrade-choices { grid-template-columns:repeat(2, minmax(0, 1fr)) !important; }
        .levelup-upgrade-choice { min-height:142px !important; }
        .levelup-upgrade-choice .levelup-choice-label { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; }
        .levelup-upgrade-choice .levelup-choice-desc { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:3; overflow:hidden; }
      }
      @media (max-width:600px) {
        .quest-inventory-panel { top:auto !important; bottom:12px; left:12px !important; width:calc(100% - 24px) !important; max-height:72dvh !important; }
      }
      /* 스2~5처럼 카메라가 맵 끝에서 멈춰 로자리가 화면 맨 위·맨 아래에 서면, 그 자리의 띠를 비쳐 보이게 한다(2026-12-23).
         글자는 테두리를 둘러 그대로 읽힌다. 안내 칸은 위쪽 끝에서 로자리 발밑으로 내려간다. */
      [data-testid="hud-xp-row"], [data-testid="hud-hp-row"], [data-testid="weapon-icon-bar"], .hud-quest-bag-button { transition:opacity 0.2s; }
      [data-player-edge="top"] [data-testid="hud-header"] {
        background:transparent !important; border-color:transparent !important; box-shadow:none !important;
        text-shadow:0 1px 0 ${uiPalette.ink}, 0 -1px 0 ${uiPalette.ink}, 1px 0 0 ${uiPalette.ink}, -1px 0 0 ${uiPalette.ink};
      }
      [data-player-edge="top"] .hud-count-pill { background:rgba(5, 2, 9, 0.4) !important; }
      [data-player-edge="top"] .hud-notices { top:22cqh !important; }
      [data-player-edge="top"] [data-testid="hud-xp-row"], [data-player-edge="top"] .hud-quest-bag-button,
      [data-player-edge="bottom"] [data-testid="hud-hp-row"], [data-player-edge="bottom"] [data-testid="weapon-icon-bar"],
      [data-player-edge="bottom"] [data-testid="portal-objective"] { opacity:0.45; }
    `
    // StrictMode에서 cleanup이 먼저 실행돼 style이 제거될 수 있으므로
    // 항상 교체(remove → append) 방식으로 주입한다.
    document.getElementById('hud-keyframes')?.remove()
    document.head.appendChild(style)
    return () => { if (document.getElementById('hud-keyframes') === style) style.remove() }
  }, [])

  useEffect(() => {
    if (questInventoryOpen) {
      markQuestInventorySeen()
      questCloseButtonRef.current?.focus()
    } else if (wasQuestInventoryOpenRef.current) {
      questBagButtonRef.current?.focus()
    }
    wasQuestInventoryOpenRef.current = questInventoryOpen
  }, [markQuestInventorySeen, questInventoryOpen])

  useEffect(() => {
    if (!questItemReceived) return undefined
    const activeToast = questToast
    const timer = setTimeout(() => {
      const state = useGameStore.getState()
      const currentToast = state.questToast
      if (typeof activeToast === 'object'
        && activeToast?.type === 'item'
        && typeof currentToast === 'object'
        && currentToast?.type === activeToast.type
        && currentToast?.questId === activeToast.questId) {
        clearQuestToast()
      }
    }, QUEST_TRANSIENT_HALF_MS)
    return () => clearTimeout(timer)
  }, [clearQuestToast, questItemReceived, questToast])

  useEffect(() => {
    if (!questToast || questItemReceived || questStarted) return undefined
    const activeToast = questToast
    const timer = setTimeout(() => {
      const state = useGameStore.getState()
      const currentToast = state.questToast
      const sameToast = typeof activeToast === 'object'
        ? typeof currentToast === 'object'
          && currentToast?.type === activeToast.type
          && currentToast?.questId === activeToast.questId
        : currentToast === activeToast
      if (!sameToast) return
      clearQuestToast()
      if (questDialoguePopup && questCompleted && state.pauseSource === 'dialogue') {
        closeStudentDialogue()
      }
    }, QUEST_TRANSIENT_HALF_MS)
    return () => clearTimeout(timer)
  }, [clearQuestToast, closeStudentDialogue, questCompleted, questDialoguePopup, questItemReceived, questStarted, questToast])

  useEffect(() => {
    const onKeyDown = (event) => {
      // 결과창 나가기 확인창이 열려 있으면 Escape는 확인창만 닫는다(결과창은 그대로).
      if (resultExitConfirm) {
        if (event.key === 'Escape' && !event.repeat) setResultExitConfirm(null)
        return
      }
      // 스8 상점 카드가 열려 있으면 ESC/P는 카드를 닫는다(일시정지 메뉴를 열지 않는다).
      const live = useGameStore.getState()
      if (live.phase === 'paused' && live.pauseSource === 'shop') {
        if ((event.code === 'KeyP' || event.key === 'Escape') && !event.repeat) live.closeShop()
        return
      }
      if (event.key === 'Escape' && questInventoryOpen) {
        closeQuestInventory()
        return
      }
      // The settings modal owns Escape (closes itself); P must not resume under it.
      if (isPauseSettingsOpen) return
      if ((event.code !== 'KeyP' && event.key !== 'Escape') || event.repeat) return
      togglePause()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closeQuestInventory, isPauseSettingsOpen, questInventoryOpen, resultExitConfirm, togglePause])

  // Stage 8 마을버스 판 동안 화면에는 남은 시간 + 친 좀비 수만(조이스틱은 GameplayScreen 쪽). 모든 훅 뒤라 안전하다.
  // 「종점」 카드가 닫힐 때까지도 같은 버스 전용 화면이다(카드 + 마지막 시간·처치 수). 닫히면 아래 일반 결과창으로.
  if (busRampageActive || busArrivalOpen) {
    return (
      <div data-testid="hud-bus-rampage" style={styles.root}>
        <BusRampageHud />
        {busArrivalOpen && (
          <BusDriverCut
            key={`bus-arrival-${gameKey}`}
            mode="arrival"
            onFinish={closeBusArrival}
            dialogueStyles={nikuoCutDialogueStyles}
          />
        )}
      </div>
    )
  }

  // 짧은 안내(특수 첫 등장·추가 무리)는 경고·대화·확인창이 떠 있는 동안 나오지 않는다.
  const quickNoticeHidden = phase !== 'playing' || !Number.isFinite(player.hp) || player.hp <= 0
    || !!studentDialogue || !!introDialogue || !!questToast || questInventoryOpen
    || bossWarning != null || e04IntroWarning != null || matildaWarning != null || formationWarning != null
    || showMatildaDialogue || portalFlash || !!recentMilestone
    || isTitleReturnConfirmOpen || (devToolsVisible && weaponCheatOpen)

  // 상단 안내 칸의 줄들은 죽음·대화·가방·확인창이 떠 있는 동안 모두 비켜선다.
  const noticesBlocked = !Number.isFinite(player.hp) || player.hp <= 0
    || !!studentDialogue || !!introDialogue || questInventoryOpen
    || isTitleReturnConfirmOpen || (devToolsVisible && weaponCheatOpen)

  const matildaDialogueBox = showMatildaDialogue && (
    <div
      data-testid="matilda-dialogue"
      className="hud-matilda-dialogue"
      style={matildaDialogueRaised ? { ...styles.matildaDialogueBox, ...styles.matildaDialogueBoxRaised } : styles.matildaDialogueBox}
      role="dialog"
      aria-label={t('hud.matildaDialogueAria')}
      aria-live="assertive"
    >
      <div style={styles.matildaDialoguePortraitFrame}>
        <img
          src={matildaConversationPortraitSrc}
          alt={t('hud.matildaPortraitAlt')}
          draggable={false}
          style={styles.matildaDialoguePortrait}
        />
      </div>
      <div style={styles.matildaDialogueTextCol}>
        <div style={styles.matildaDialogueName}>{t('hud.matildaName', null, MATILDA_DIALOGUE_NAME)}</div>
        <div style={styles.matildaDialogueLine}>{matildaDialogueLine}</div>
      </div>
    </div>
  )

  return (
    <div style={styles.root} data-player-edge={playerEdge}>
      {/* Stage 5 B10 결재 도장 타격 순간 화면 도장 자국. 첫 자식 = 맨 아래 층: 뒤의 상단 HUD 띠·버튼·조이스틱이 항상 위에 그려진다. */}
      {currentStageId === 'stage5' && <B10StampImpactOverlay gameKey={gameKey} phase={phase} />}
      {/* 저체력 비네트 */}
      {lowHp && (
        <div style={{
          position: 'absolute', inset: 0, pointerEvents: 'none',
          background: 'radial-gradient(ellipse at center, transparent 40%, rgba(200,0,0,0.55) 100%)',
          animation: 'vignettePulse 0.8s ease-in-out infinite',
        }} />
      )}
      {!matildaDialogueRaised && matildaDialogueBox}
      {portalObjective && (
        <>
          <div data-testid="portal-objective" style={styles.portalObjective} aria-hidden="true">
            {t('hud.portalDistance', { arrow: portalObjective.arrow, distance: portalObjective.distanceZm })}
          </div>
          <div role="status" aria-label={t('hud.portalMoveAria')} style={styles.screenReaderOnly}>{t('hud.portalMoveAria')}</div>
        </>
      )}
      {/* 상단 띠 — 가방(따로 그림) · 점수 | 스테이지 + 시간(가장 큼) | 금화·단추, 그 아래 레벨 + XP 한 줄. 표시 전용(터치는 캔버스로). */}
      <div data-testid="hud-header" style={styles.header}>
        <div className="hud-header-row" style={styles.headerRow}>
          <div data-testid="live-score" className="hud-live-score" style={styles.liveScore} aria-label={t('hud.scoreAria', { score: liveScore })} role="status">
            <span className="hud-live-score-label" style={styles.liveScoreLabel}>{t('hud.score')}</span>
            <span className="hud-live-score-value" style={{ ...styles.liveScoreValue, fontSize: fitScoreFontSize(gameNumber(liveScore)) }}>{gameNumber(liveScore)}</span>
          </div>
          <div className="hud-clock" style={styles.clock}>
            <span className="hud-stage-chip" style={styles.stageChip}>{stageConfig.label}</span>
            <span data-testid="run-clock" className="hud-timer" style={{ ...styles.timer, fontSize: runClock.length > 5 ? 'min(23px, 6.3cqw)' : 'min(32px, 8.8cqw)' }}>{runClock}</span>
          </div>
          <div data-testid="gold-chip" className="hud-gold-chip" style={styles.goldChip}>
            <span className="hud-count-pill" style={{ ...styles.countPill, ...(runButtons > 0 ? null : styles.countPillAlone) }}>
              <span style={styles.goldDot} />
              <span data-testid="gold-amount" style={styles.goldNum}>{goldSession}</span>
            </span>
            {runButtons > 0 && (
              <span key={runButtons} data-testid="run-buttons" className="hud-run-buttons hud-count-pill" aria-label={t('hud.buttonsAria', { n: runButtons })} style={{ ...styles.countPill, ...styles.runButtons }}>
                <ButtonCurrencyIcon size={12} /><span aria-hidden="true">{runButtons}</span>
              </span>
            )}
          </div>
        </div>
        <div data-testid="hud-xp-row" style={styles.xpRow}>
          <span data-testid="player-level-label" aria-label={`Lv.${player.level}`} style={styles.playerLevelLabel}>Lv.{player.level}</span>
          {!stage6StoryOpen && (
            <div data-testid="player-xp-bar" style={styles.xpTrack}>
              <div style={{ ...styles.xpFill, width: `${(player.xp / player.xpToNext) * 100}%` }} />
              <div aria-hidden="true" style={styles.xpTicks} />
            </div>
          )}
        </div>
      </div>

      {/* HP bar — Stage 6 스토리 컷 동안은 아래 대사 상자와 겹치므로 숨긴다(무기 아이콘 줄도). 컷이 끝나면 그대로 돌아온다. */}
      {!stage6StoryOpen && (<>
      <div data-testid="hud-hp-row" style={activeWeapons.length ? { ...styles.hpRow, borderRadius: '0 9px 9px 9px' } : styles.hpRow}>
        <span style={styles.hpLabel}>HP</span>
        <div style={styles.barBg}>
          <div style={{
            ...styles.barFill,
            width: `${(player.hp / player.maxHp) * 100}%`,
            background: lowHp ? '#ff2030' : '#e03040',
            animation: lowHp ? 'hpBlink 0.6s ease-in-out infinite' : 'none',
          }} />
          {/* 의상 피해 배율로 체력이 소수가 될 수 있다(R-9). 표시는 올림 — 살아 있으면 최소 1. */}
          <span style={styles.hpNum}>{Math.ceil(player.hp)}/{player.maxHp}</span>
        </div>
      </div>

      {/* Active weapon icons — HP바 위 가로 나열 */}
      <div data-testid="weapon-icon-bar" style={activeWeapons.length ? styles.weaponIconBar : { ...styles.weaponIconBar, display: 'none' }}>
        {activeWeapons.map(([k]) => {
          const src = getWeaponUpgradeIconSrc(WEAPON_KEY_TO_ICON[k])
          if (!src) return null
          return <WeaponMiniIcon key={k} src={src} />
        })}
      </div>
      </>)}

      {(phase === 'playing' || (phase === 'paused' && pauseSource !== 'dialogue' && pauseSource !== 'intro' && pauseSource !== 'vending' && pauseSource !== 'shop')) && (
        <>
          <div data-testid="top-left-controls" style={styles.topLeftControls}>
            {phase === 'playing' && showMasterRoleBadge && <span style={styles.masterRoleBadge}>{t('account.master')}</span>}
            <button
              type="button"
              className="hud-quest-bag-button"
              aria-label={questInventoryOpen ? t('hud.questBagCloseAria') : t('hud.questBagOpenAria')}
              aria-expanded={questInventoryOpen}
              aria-controls="quest-inventory-panel"
              ref={questBagButtonRef}
              style={styles.questBagButton}
              onClick={() => { toggleQuestInventory() }}
            >
              <QuestBagIcon />
              {newQuestItemIds?.length > 0 && <span aria-label={t('hud.newQuestItemAria')} style={styles.questNewBadge}>!</span>}
            </button>
            {devToolsVisible && (
              <>
                <button type="button" style={styles.quickRestartButton} onClick={() => restartCurrentStage()} aria-label="Restart" title="Restart">
                  R
                </button>
                <button type="button" style={styles.matildaBtn} onClick={() => { joystickDir.x = 0; joystickDir.z = 0; joystickDir.active = false; spawnMatilda() }} title={t('hud.summonMatilda')}>
                  M
                </button>
                <button type="button" style={styles.weaponCheatToggleBtn} onClick={() => setWeaponCheatOpen((open) => !open)} aria-label={t('hud.weaponCheat')} title={t('hud.weaponCheat')}>
                  W
                </button>
                <button type="button" style={styles.weaponCheatToggleBtn} onClick={() => { dispatchStarlinkCheatCrash() }} aria-label={t('hud.starlinkCheatAria')} title={t('hud.starlinkCheatTitle')}>
                  S
                </button>
                <button type="button" style={styles.coinJingleCheatBtn} onClick={() => { summonCoinJingleZombieCheat() }} aria-label="코인 몬스터 소환" title="코인 몬스터 소환">
                  코인 몬스터
                </button>
              </>
            )}
          </div>
          <button data-testid="bottom-right-pause" type="button" className="hud-pause-button" data-ui-sfx={phase === 'paused' ? 'confirm' : 'open'} aria-label={phase === 'paused' ? t('hud.resumeAria') : t('hud.pauseAria')} style={styles.pauseButton} onTouchEnd={clickOnTouchEnd} onClick={() => { togglePause() }}>
            {phase === 'paused' ? '▶' : 'Ⅱ'}
          </button>
          <button
            data-testid="view-zoom"
            type="button"
            className="hud-view-button"
            aria-label={t('hud.viewZoomAria')}
            aria-pressed={viewZoomedIn}
            style={{
              ...styles.viewButton,
              '--hud-view-bottom': hasStageShops(currentStageId) ? '226px' : '152px',
              ...(viewZoomedIn && styles.viewButtonOn),
            }}
            onTouchEnd={clickOnTouchEnd}
            onClick={toggleViewZoom}
          >
            <ViewZoomIcon zoomedIn={viewZoomedIn} />
          </button>
        </>
      )}

      {/* 안내 칸 — 상단 띠 바로 아래 한 자리. 위에서부터 보스 체력 → 경고 → 스테이지 줄 → 안내. 한 번에 안내는 둘까지만 보인다(.hud-note). */}
      <div data-testid="hud-notices" className="hud-notices" style={styles.notices}>
        <StageBossBar phase={phase} bossSpawned={bossSpawned} gameKey={gameKey} hidden={noticesBlocked || phase === 'cleared' || phase === 'gameover'} />
        {matildaDialogueRaised && matildaDialogueBox}
        {bossWarning != null && (
          <HudNotice tone="danger" count={{ value: bossWarning }} title={t('hud.bossWarning')} style={styles.bossWarning} />
        )}
        {e04IntroWarning != null && (
          <HudNotice tone="danger" count={{ value: e04IntroWarning }} title={t(E04_INTRO_WARNING_KEYS[currentStageId] ?? 'hud.projectileWarning')} style={styles.projectileWarning} />
        )}
        {matildaWarning != null && (
          <HudNotice
            data-testid="matilda-warning"
            tone="matilda"
            count={{ value: matildaWarning, props: { 'data-testid': 'matilda-warning-count' } }}
            title={t('hud.matildaWarning').replace(/^⚠\s*/, '')}
            sub={currentStageId === 'stage6' ? <span data-testid="matilda-warning-flavor">{t('hud.stage6.matildaFlavor')}</span> : null}
            style={styles.matildaWarning}
          />
        )}
        {formationWarning != null && (
          <HudNotice role="alert" aria-live="assertive" tone="danger" title={formationWarning} style={styles.formationWarning} />
        )}
        <ChiefSpawnBanner
          phase={phase}
          hidden={!Number.isFinite(player.hp) || player.hp <= 0
            || !!studentDialogue || !!introDialogue || questInventoryOpen
            || isTitleReturnConfirmOpen || (devToolsVisible && weaponCheatOpen)}
        />
        <Stage7BusSignal
          stageId={currentStageId}
          phase={phase}
          gameKey={gameKey}
          deferBanner={!!recentMilestone}
          hidden={!Number.isFinite(player.hp) || player.hp <= 0
            || !!studentDialogue || !!introDialogue || questInventoryOpen
            || isTitleReturnConfirmOpen || (devToolsVisible && weaponCheatOpen)}
        />
        <Stage6Programme
          stageId={currentStageId}
          phase={phase}
          gameKey={gameKey}
          deferBanner={!!recentMilestone}
          hidden={!Number.isFinite(player.hp) || player.hp <= 0
            || !!studentDialogue || !!introDialogue || questInventoryOpen
            || isTitleReturnConfirmOpen || (devToolsVisible && weaponCheatOpen)}
        />
        <Stage6HudCues
          stageId={currentStageId}
          phase={phase}
          gameKey={gameKey}
          escapePortalActive={escapePortalActive}
          hidden={!Number.isFinite(player.hp) || player.hp <= 0
            || !!studentDialogue || !!introDialogue || questInventoryOpen
            || isTitleReturnConfirmOpen || (devToolsVisible && weaponCheatOpen)}
        />
        <Stage4HazardGuide
          stageId={currentStageId}
          phase={phase}
          gameKey={gameKey}
          bossDefeated={bossDefeated}
          escapePortalActive={escapePortalActive}
          hidden={!Number.isFinite(player.hp) || player.hp <= 0
            || !!studentDialogue || !!introDialogue || !!questToast || questInventoryOpen
            || bossWarning != null || e04IntroWarning != null || matildaWarning != null || formationWarning != null
            || showMatildaDialogue || portalFlash || !!recentMilestone
            || isTitleReturnConfirmOpen || (devToolsVisible && weaponCheatOpen)}
        />
        <Stage5CallGuide
          stageId={currentStageId}
          phase={phase}
          gameKey={gameKey}
          bossDefeated={bossDefeated}
          escapePortalActive={escapePortalActive}
          hidden={!Number.isFinite(player.hp) || player.hp <= 0
            || !!studentDialogue || !!introDialogue || !!questToast || questInventoryOpen
            || bossWarning != null || e04IntroWarning != null || matildaWarning != null || formationWarning != null
            || showMatildaDialogue || portalFlash || !!recentMilestone
            || isTitleReturnConfirmOpen || (devToolsVisible && weaponCheatOpen)}
        />
        {portalFlash && <HudNotice tone="exit" icon="↓" title={t('hud.portalAppeared')} style={styles.portalFlash} />}
        {hasStageShops(currentStageId) && (
          <StageShopNotices
            stageId={currentStageId}
            phase={phase}
            gameKey={gameKey}
            deferBanner={!!recentMilestone}
            hidden={noticesBlocked}
          />
        )}
        <MissionCompleteToast
          hidden={phase !== 'playing' || bossWarning != null || e04IntroWarning != null || matildaWarning != null || formationWarning != null || questInventoryOpen}
        />
        {recentMilestone && (
          <HudNotice tone="reward" icon="★" title={milestoneLabel(recentMilestone.label)} sub={t('hud.milestoneGold', { gold: recentMilestone.gold })} style={styles.milestoneToast} />
        )}
        <WaveDebutToast
          gameKey={gameKey}
          hidden={quickNoticeHidden}
        />
        <ExtraPackToast gameKey={gameKey} hidden={quickNoticeHidden} />
      </div>
      <StageVendingPrompt />
      {/* 스8 「새싹 상점가」 상점 화면 — 상점이 있는 스테이지에서만 마운트한다(스1~7은 아무것도 붙지 않는다). */}
      {hasStageShops(currentStageId) && (
        <StageShopHud
          stageId={currentStageId}
          phase={phase}
          gameKey={gameKey}
          notices={false}
          hidden={!Number.isFinite(player.hp) || player.hp <= 0
            || !!studentDialogue || !!introDialogue || questInventoryOpen
            || isTitleReturnConfirmOpen || (devToolsVisible && weaponCheatOpen)}
        />
      )}

      {devToolsVisible && weaponCheatOpen && (phase === 'playing' || phase === 'paused') && (
        <div data-testid="weapon-cheat-panel" style={styles.weaponCheatPanel}>
          <div style={styles.weaponCheatTitle}>{t('hud.allWeapons')}</div>
          <div style={styles.weaponCheatGrid}>
            {weaponCheatItems.map(({ id, label, icon }) => {
              const active = !!weapons[id]?.active
              return (
                <button
                  key={id}
                  type="button"
                  style={{ ...styles.weaponCheatItem, opacity: active ? 0.58 : 1 }}
                  onClick={() => handleCheatAcquireWeapon(id)}
                  disabled={active}
                >
                  <UpgradeIcon type={icon} />
                  <span style={styles.weaponCheatLabel}>{weaponLabel(id, label)}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {phase === 'levelup' && (
        <div data-testid="levelup-upgrade-overlay" style={styles.levelupOverlay}>
          <div data-testid="levelup-upgrade-panel" style={styles.levelupPanel}>
            <h2 style={styles.levelupTitle}><PopupMascotTitle popup="levelUp">{t('hud.levelUp', { level: player.level })}</PopupMascotTitle></h2>
            <div data-testid="levelup-upgrade-choices" className="levelup-upgrade-choices" style={styles.levelupChoices}>
              {choices.map((c, i) => (
                <button
                  key={`${levelUpChoiceSerial}-${c.key}`}
                  data-testid="levelup-upgrade-choice"
                  data-ui-sfx={levelupChoicesReady ? 'cardPick' : 'none'}
                  className="levelup-upgrade-choice"
                  aria-label={`${getUpgradeChoiceLabel(c, weapons)}: ${getUpgradeChoiceDesc(c) ?? ''}`}
                  style={{
                    ...styles.levelupChoiceBtn,
                    animation: 'levelupCardPop 0.15s ease-out both',
                    animationDelay: `${i * 90}ms`,
                  }}
                  onClick={() => {
                    if (levelupChoicesReady) applyUpgrade(c.key)
                  }}
                  onAnimationEnd={(event) => handleLevelupChoiceAnimationEnd(event, i)}
                  disabled={isLevelupChoiceDisabled(c)}
                >
                  <UpgradeIcon type={c.icon} ownedBadge={isOwnedWeaponUpgradeKey(c.key, weapons) ? t('hud.levelUpOwned') : null} />
                  <div className="levelup-choice-label" style={styles.choiceLabel}>{getUpgradeChoiceLabel(c, weapons)}</div>
                  <div className="levelup-choice-desc" style={styles.choiceDesc}>{getUpgradeChoiceDesc(c)}</div>
                </button>
              ))}
            </div>
            {pendingWeaponReplacement && (
              <div data-testid="weapon-replacement-prompt" role="dialog" aria-modal="true" aria-labelledby="weapon-replacement-title" style={styles.levelupReplacementDialog}>
                <p id="weapon-replacement-title" style={styles.levelupReplacementTitle}>
                  {t('hud.weaponReplaceTitle', {
                    count: activeWeapons.length,
                    max: MAX_OWNED_WEAPONS,
                    weapon: weaponLabel(
                      pendingWeaponReplacement.weaponId,
                      WEAPON_CATALOG[pendingWeaponReplacement.weaponId]?.label
                        ?? weapons[pendingWeaponReplacement.weaponId]?.label
                        ?? pendingWeaponReplacement.weaponId,
                    ),
                  })}
                </p>
                <div style={styles.levelupReplacementOptions}>
                  {activeWeapons.filter(([id]) => canDiscardForUpgrade(UPGRADE_EFFECTS[pendingWeaponReplacement.upgradeKey], id, player.level, weapons, player)).map(([id, weapon]) => (
                    <button
                      key={id}
                      type="button"
                      data-testid="weapon-replacement-choice"
                      data-replacement-weapon={id}
                      data-replacement-choice="true"
                      data-ui-sfx="cardPick"
                      style={styles.levelupReplacementOption}
                      onClick={() => confirmWeaponReplacement(id)}
                    >
                      {weaponLabel(id, weapon.label ?? id)}
                    </button>
                  ))}
                </div>
                <button type="button" data-testid="weapon-replacement-discard-new" data-ui-sfx="close" style={styles.levelupReplacementCancel} onClick={discardPendingWeapon}>{t('hud.weaponReplaceDiscardNew')}</button>
                <button type="button" data-testid="weapon-replacement-cancel" data-ui-sfx="close" style={styles.levelupReplacementCancel} onClick={cancelWeaponReplacement}>{t('common.cancel')}</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 마틸다 사망은 손키스·하트 버스트 동안 흑백 레이어를 걸지 않는다(컬러로 보여야 한다).
          'grayscale' 단계에서 페이드로 들어온다. */}
      {isGameover && (!isMatildaGameover || matildaDeathStage === 'grayscale') && (
        <div
          data-testid="gameover-grayscale-transition"
          aria-hidden="true"
          style={isMatildaGameover
            ? styles.matildaGameoverGrayscaleTransition
            : styles.gameoverGrayscaleTransition}
        />
      )}

      {isGameover && gameoverModalReady && (
        <div data-testid="gameover-result-overlay" style={styles.overlay} aria-hidden={resultExitConfirm ? 'true' : undefined}>
          <div style={styles.modal}>
            {/* 최종 점수 한 줄이 늘어난 만큼 제목 아래 여백을 줄여, 세로로 이미 긴 모달이
                작은 뷰포트에서 더 밀려나지 않게 한다(사망 대사 여백도 같이 맞춰 간격 유지). */}
            <h2 style={{ ...styles.modalTitle, color: '#ff4060', marginBottom: 14 }}><PopupMascotTitle popup="gameOver">GAME OVER</PopupMascotTitle></h2>
            {isMatildaGameover && <p data-testid="gameover-death-line" style={styles.gameoverDeathLine}>{getDialogueText('matilda.gameover')}</p>}
            <p style={{ color: '#ccc', marginBottom: 2 }}>{t('hud.survivalTime', { time: runClock })}</p>
            {/* 결과창 점수는 랭킹에 실제로 올라가는 점수와 같아야 한다. 게임오버는 미클리어라
                랭킹 제출과 인자가 동일(stageId / floor(elapsedMs/1000) / cleared:false)한
                liveScore가 곧 최종 점수다 — 여기서 점수식을 다시 만들지 않는다. */}
            <p data-testid="gameover-final-score" style={styles.gameoverFinalScore}>{t('hud.finalScore', { score: gameNumber(liveScore) })}</p>
            <p style={{ color: '#ffd040', marginBottom: (newlyUnlockedWeaponIds?.length > 0) ? 12 : 20 }}>{t('hud.goldEarned', { session: goldSession, total: goldTotal })}</p>
            {shopGoldSpent > 0 && <p data-testid="result-shop-spent" style={styles.resultShopSpent}>{t('hud.shopGoldSpent', { gold: shopGoldSpent })}</p>}
            {runButtons > 0 && <p data-testid="result-buttons" style={styles.resultButtonsEarned}><ButtonCurrencyIcon size={RESULT_BUTTON_ICON_SIZE} style={{ verticalAlign: 'middle' }} /><span>{t('hud.buttonsEarned', { n: runButtons })}</span></p>}
            <MissionResultSummary summary={missionSummary} onOpenMissionCenter={onOpenMissionCenter} />
            {newlyUnlockedWeaponIds?.length > 0 && (
              <div style={styles.newlyUnlocked}>
                <span style={styles.newlyUnlockedLabel}>{t('hud.newWeaponUnlocked')}</span>
                {newlyUnlockedWeaponIds.map((id) => (
                  <div key={id} style={styles.newlyUnlockedItem}>
                    {weaponLabel(id, WEAPON_CATALOG[id]?.label ?? id)}
                  </div>
                ))}
                <div style={styles.newlyUnlockedHint}>{t('hud.newWeaponHint')}</div>
                {onOpenWeaponEncyclopedia && (
                  <button type="button" data-ui-sfx="open" style={styles.weaponEncyclopediaBtn} onClick={() => onOpenWeaponEncyclopedia(newlyUnlockedWeaponIds[0])}>
                    {t('hud.weaponEncyclopedia', null, '무기 도감 보기')}
                  </button>
                )}
              </div>
            )}
            <div data-testid="result-primary-actions" style={styles.resultButtons}>
              <button data-ui-sfx="confirm" style={{ ...styles.restartBtn, ...styles.resultActionBtn }} onClick={() => restartCurrentStage()}>{t('hud.restart')}</button>
              <button type="button" data-testid="result-to-lobby" data-ui-sfx="open" style={{ ...styles.titleBtn, ...styles.resultActionBtn }} onClick={() => openResultExitConfirm('lobby')}>{t('hud.toLobby')}</button>
              {titleExitAvailable && <button type="button" data-testid="result-to-title" data-ui-sfx="open" style={{ ...styles.titleBtn, ...styles.resultActionBtn, ...styles.toTitleBtn }} onClick={() => openResultExitConfirm('title')}>{t('hud.toTitle')}</button>}
              <button data-ui-sfx="open" style={{ ...styles.shopBtn, ...styles.resultActionBtn }} onClick={onOpenCoinShop}>{t('hud.coinShop')}</button>
              {onGoToRanking && <button data-ui-sfx="open" style={{ ...styles.rankingBtn, ...styles.resultActionBtn }} onClick={onGoToRanking}>{t('hud.ranking')}</button>}
            </div>
          </div>
          {resultDevTools}
        </div>
      )}

      {questToastMessage && !questDialoguePopup && (
        <div data-testid="quest-banner-viewport" style={questStarted || questItemReceived || questCompleted ? styles.questBannerViewport : undefined}>
        <div
          role="status"
          aria-live={questStarted || questCompleted ? 'assertive' : 'polite'}
          data-testid={questStarted ? 'quest-start-popup' : questItemReceived ? 'quest-item-popup' : questCompleted ? 'quest-complete-popup' : 'quest-toast'}
          onPointerDown={questStarted ? clearQuestToast : undefined}
          style={{
            ...styles.questToast,
            ...(questStarted || questItemReceived || questCompleted ? styles.questPopupCenter : null),
            ...(questItemReceived || questCompleted ? styles.questTransientTopPopup : null),
            ...(questCompleted ? { transform: 'translateX(-50%)' } : null),
            ...(questStarted ? styles.questStartPopup : null),
            ...(questItemReceived ? styles.questItemPopup : null),
          }}
        >
          {questStarted ? (
            <>
              <img
                data-testid="quest-giver-profile"
                src={laidManPortraitSrc}
                alt={t('hud.laidStudentAlt')}
                draggable={false}
                style={styles.questGiverProfile}
              />
              <span style={styles.questStartContent}>
                <span style={styles.questStartHeader}>
                  <strong style={{ ...styles.questStartTitle, ...styles.questAcceptanceNotice }}>{questToastMessage}</strong>
                  <strong data-testid="quest-reward" style={styles.questReward}>{t('hud.questRewardGold', { gold: questToastQuest?.rewardGold ?? 0 })}</strong>
                </span>
                {questPopupNextAction && <small style={{ ...styles.questStartAction, ...styles.questAcceptanceAction }}>{questPopupNextAction}</small>}
              </span>
            </>
          ) : questItemReceived && questToastQuest?.item
            ? <QuestItemPictureIcon visualKind={questToastQuest.item.visualKind} size={96} />
            : questCompleted && questToastQuest?.item
              ? <QuestItemPictureIcon visualKind={questToastQuest.item.visualKind} size={96} />
              : <QuestBagIcon size={questStarted || questCompleted ? 96 : 28} />}
          {!questStarted && (
            <span style={{ ...styles.questPopupText, ...(questItemReceived || questCompleted ? styles.questPopupCenterText : null), ...(questItemReceived ? styles.questItemToastText : null) }}>
              <strong>{questToastMessage}</strong>
              {questPopupNextAction && (
                <small style={{ ...styles.questPopupNextAction, ...(questItemReceived ? styles.questItemNextAction : null) }}>
                  {questPopupNextAction}
                </small>
              )}
            </span>
          )}
        </div>
        </div>
      )}

      {questInventoryOpen && (
        <aside id="quest-inventory-panel" className="quest-inventory-panel" role="dialog" aria-modal="true" aria-labelledby="quest-inventory-title" style={styles.questInventoryPanel}>
          <div style={styles.questPanelHeader}>
            <div>
              <h2 id="quest-inventory-title" style={styles.questPanelTitle}><PopupMascotTitle popup="questBag">{t('hud.questBagTitle')}</PopupMascotTitle></h2>
              <div style={styles.questSummary}>{t('hud.questSummary', { active: activeQuestCount, items: heldQuestItems.length })}</div>
            </div>
            <button ref={questCloseButtonRef} type="button" aria-label={t('hud.questBagCloseLabel')} style={styles.questCloseButton} onClick={closeQuestInventory}>×</button>
          </div>
          {visibleQuests.length === 0 ? (
            <p style={styles.questEmpty}>{t('hud.questEmpty')}<br />{t('hud.questEmptyHint')}</p>
          ) : (
            <div style={styles.questCardList}>
              {visibleQuests.map((quest) => {
                const progress = questProgress?.[quest.id]
                const completed = progress?.status === 'completed'
                const statusLabel = completed
                  ? t('hud.questCompleted')
                  : progress?.status === 'active'
                    ? t('hud.questFindItem')
                    : quest.completion.kind === 'install' ? t('hud.questInstall') : t('hud.questReturn')
                return (
                  <article key={quest.id} style={styles.questCard}>
                    <div style={styles.questCardTitle}>{completed && <span aria-label={t('hud.questCompleteMark')} style={styles.questCompleteMark}>✓</span>}{t(`quest.${quest.id}.title`, null, quest.title)}</div>
                    <p style={styles.questObjective}>{t(`quest.${quest.id}.objective`, null, quest.objective)}</p>
                    <div style={styles.questCardFooter}><span>{statusLabel}</span><span>{t('hud.questReward', { gold: quest.rewardGold })}</span></div>
                  </article>
                )
              })}
            </div>
          )}
          {heldQuestItems.length > 0 && (
            <section aria-label={t('hud.questItemsAria')} style={styles.questItemSection}>
              <h3 style={styles.questItemHeading}>{t('hud.questItemHeading')}</h3>
              {heldQuestItems.map((quest) => (
                <div key={quest.item.id} style={styles.questItem}>
                  <QuestBagIcon />
                  <div><strong>{t(`quest.${quest.id}.itemName`, null, quest.item.name)}</strong><p>{t(`quest.${quest.id}.itemDesc`, null, quest.item.description)}</p></div>
                </div>
              ))}
            </section>
          )}
          <section aria-label={t('hud.bossPassiveTitle')} style={styles.bossPassiveSection}>
            <h3 style={styles.questItemHeading}>{t('hud.bossPassiveTitle')}</h3>
            <div role="list" style={styles.bossPassiveGrid}>
              {bossPassiveSlots.map((item, index) => (
                <div
                  key={item?.id ?? `empty-boss-passive-slot-${index}`}
                  role="listitem"
                  aria-label={item ? `${t(`bossPassive.${item.id}.name`, null, item.name)} — ${t(`bossPassive.${item.id}.description`, null, item.description)}` : t('hud.bossPassiveEmptySlot')}
                  style={{ ...styles.bossPassiveSlot, ...(item ? styles.bossPassiveSlotUnlocked : null) }}
                >
                  {item ? (
                    <>
                      <span aria-hidden="true" style={styles.bossPassiveIcon}>{item.icon}</span>
                      <strong style={styles.bossPassiveName}>{t(`bossPassive.${item.id}.name`, null, item.name)}</strong>
                      <small style={styles.bossPassiveDescription}>{t(`bossPassive.${item.id}.description`, null, item.description)}</small>
                    </>
                  ) : <span aria-hidden="true" style={styles.bossPassiveEmptyMark}>+</span>}
                </div>
              ))}
            </div>
          </section>
        </aside>
      )}

      {/* 'hitstop' = 잠옷이 마틸다 즉사를 막은 순간의 0.2초 정지(useGameStore.killPlayer) — 일시정지 메뉴를 띄우지 않는다. */}
      {phase === 'paused' && pauseSource !== 'dialogue' && pauseSource !== 'intro' && pauseSource !== 'quest' && pauseSource !== 'vending' && pauseSource !== 'shop' && pauseSource !== 'hitstop' && (
        <div style={styles.overlay}>
          {isPauseSettingsOpen ? (
            <LobbySettingsModal inGame onClose={() => setIsPauseSettingsOpen(false)} />
          ) : (
          <div
            className="hud-pause-panel"
            style={styles.pausePanel}
            role="dialog"
            aria-modal="true"
            aria-label={isTitleReturnConfirmOpen ? t(exitConfirmTarget === 'title' ? 'hud.confirmTitleAria' : 'hud.confirmLobbyAria') : t('hud.pauseTitleAria')}
          >
            {isTitleReturnConfirmOpen ? (
              <>
                <h2 style={styles.modalTitle}><PopupMascotTitle popup="exitConfirm">{t(exitConfirmTarget === 'title' ? 'hud.confirmTitleHeading' : 'hud.confirmLobbyHeading')}</PopupMascotTitle></h2>
                <p style={styles.pauseMessage}>{t('hud.confirmLobbyBody')}</p>
                <div style={styles.modalButtons}>
                  <button data-ui-sfx="close" style={styles.pauseCancelBtn} onClick={() => setIsTitleReturnConfirmOpen(false)}>
                    {t('common.cancel')}
                  </button>
                  <button data-ui-sfx="confirm" style={styles.pauseTitleReturnBtn} onClick={confirmLobbyReturn}>
                    {t('hud.goBack')}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 style={styles.modalTitle}>
                  <PopupMascotTitle popup="pause">{pauseSource === 'graphics' ? t('hud.graphicsLostTitle') : pauseSource === 'auto' ? t('hud.awayTitle') : t('hud.pausedTitle')}</PopupMascotTitle>
                </h2>
                {pauseSource === 'auto' && (
                  <p style={styles.pauseMessage}>{t('hud.awayBody')}</p>
                )}
                <p data-testid="pause-outfit-line" style={styles.pauseOutfitLine}>
                  {t('outfit.pauseLine', { name: outfitName(runOutfitId), effects: outfitEffectSummary(runOutfitId) })}
                </p>
                <div style={styles.pauseActions}>
                  {/* 'graphics' = 그림이 끊긴 동안(GraphicsLossGuard). 돌아오면 'manual'이 되어 계속하기가 나온다. */}
                  {pauseSource !== 'graphics' && (
                    <button data-ui-sfx="confirm" style={styles.restartBtn} onClick={resumeGame}>
                      {pauseSource === 'auto' ? t('hud.resumeAway') : t('hud.resume')}
                    </button>
                  )}
                  <button type="button" data-ui-sfx="open" style={styles.titleBtn} onClick={() => setIsPauseSettingsOpen(true)}>
                    {t('hud.settings')}
                  </button>
                  {onGoToRanking && <button type="button" data-ui-sfx="open" style={styles.titleBtn} onClick={onGoToRanking}>{t('hud.ranking')}</button>}
                  <button data-ui-sfx="open" style={styles.titleBtn} onClick={() => openExitConfirm('lobby')}>
                    {t('hud.backToLobby')}
                  </button>
                  {titleExitAvailable && (
                    <button type="button" data-testid="pause-to-title" data-ui-sfx="open" style={{ ...styles.titleBtn, ...styles.toTitleBtn }} onClick={() => openExitConfirm('title')}>
                      {t('back.toTitle')}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          )}
        </div>
      )}

      {/* 결과창을 미루는 동안에도 결과창처럼 아래 HUD 터치를 막는다(투명, 글자·배치 없음). */}
      {phase === 'cleared' && clearPanelHeld && (
        <div data-testid="escape-finish-hold" aria-hidden="true" style={styles.clearHoldCatcher} />
      )}

      {phase === 'cleared' && !clearPanelHeld && !stage6StoryOpen && (
        <div data-testid="escape-success-screen" style={{ ...styles.overlay, ...styles.escapeOverlay, ...(isNikuoCutStage || busFlowHidesResult || isBikeBeachCut || isStage6RideCut ? { visibility: 'hidden' } : null) }} aria-hidden={part1EndingOpen || isNikuoCutStage || busFlowHidesResult || isBikeBeachCut || isStage6RideCut || resultExitConfirm ? 'true' : undefined}>
          <section style={styles.escapePanel} aria-labelledby="escape-success-title">
            <img src={escapeSuccessSrc} alt="" style={styles.escapeImage} />
            <div style={styles.escapeContent}>
              <h2 id="escape-success-title" style={styles.escapeTitle}><PopupMascotTitle popup="escapeSuccess">{t(isPart1Finale ? 'hud.part1Complete.title' : 'hud.escapeSuccess')}</PopupMascotTitle></h2>
              <p data-testid="escape-total-score" style={styles.escapeScore}>{t('hud.continuousScore', { score: gameNumber(clearTotalScore) })}</p>
              <p style={styles.escapeStageScore}>{t('hud.stageScore', { score: gameNumber(stageClearScore) })}</p>
              {/* 마을버스 판 보너스(치어 죽인 좀비 × 1점) — 0보다 클 때만. Stage 3 racerBonus는 결과창 없이 로비로 가므로 스8만. */}
              {currentStageId === 'stage8' && escapeResult?.racerBonus > 0 && (
                <p data-testid="escape-bus-bonus" style={styles.escapeStageScore}>{t('hud.busRampage.bonus', { bonus: gameNumber(escapeResult.racerBonus) })}</p>
              )}
              {/* 마을 해변 오토바이 보너스(레이서 킬 × 1점) — 0보다 클 때만. 이 구간은 결과창으로 돌아오므로 여기서 보인다. */}
              {currentStageId === BIKE_BEACH_LEG_STAGE_ID && escapeResult?.racerBonus > 0 && (
                <p data-testid="escape-bike-bonus" style={styles.escapeStageScore}>{t('hud.bikeBeach.bonus', { bonus: gameNumber(escapeResult.racerBonus) })}</p>
              )}
              {isPart1Finale && <p data-testid="part1-complete-line" style={styles.escapePart1Line}>{t('hud.part1Complete.hint')}</p>}
              <p data-testid="escape-continue-hint" style={styles.escapeHint}>{t(continuationStageId ? 'hud.continueScoreHint' : nextStageId ? 'hud.bossRequiredForNextStage' : 'hud.continuousRunComplete')}</p>
              <OutfitUnlockCard outfitIds={newlyUnlockedOutfitIds} onOpenRosariRoom={onOpenRosariRoom} />
              <div data-testid="result-primary-actions" style={styles.escapeActions}>
                {/* Stage 3은 니쿠오 컷 → 선택 → (레이서) → 로비가 유일한 출구라 이어 가기를 띄우지 않는다(첫 프레임 포함). */}
                {continuationStageId && !isNikuoCutStage && !busFlowHidesResult && (
                  <button type="button" data-testid="escape-continue-next-stage" data-ui-sfx="confirm" style={styles.escapeContinueBtn} onClick={goToNextStage}>
                    {t('hud.continueNextStage')}
                  </button>
                )}
                {nextStageFailedKey === gameKey && <p role="alert" style={styles.nextStageFailed}>{t('persistence.saveFailed')}</p>}
                <button type="button" data-testid="escape-choose-other-stage" style={styles.escapeChoiceBtn} onClick={() => openResultExitConfirm('lobby')}>{t('hud.chooseOtherStage')}</button>
                <button type="button" data-testid="escape-rest-in-lobby" style={styles.escapeChoiceBtn} onClick={() => openResultExitConfirm('lobby')}>{t('hud.restInLobby')}</button>
                {titleExitAvailable && <button type="button" data-testid="escape-to-title" style={{ ...styles.escapeChoiceBtn, ...styles.escapeToTitleBtn }} onClick={() => openResultExitConfirm('title')}>{t('back.toTitle')}</button>}
              </div>
              {onGoToRanking && <button type="button" data-ui-sfx="open" style={styles.escapeRankingBtn} onClick={onGoToRanking}>{t('hud.rankingTrophy')}</button>}
              <details style={styles.escapeDetails}>
                <summary style={styles.escapeDetailsLabel}>{t('hud.escapeRewards')}</summary>
            <p style={{ color: '#ccc', marginBottom: 8 }}>{t('hud.clearTime', { time: runClock })}</p>
            {bossBonus > 0 && (
              <p style={{ color: '#ff88ff', marginBottom: 6, fontSize: 14 }}>
                {t('hud.bossBonus')}<strong>{t('hud.bossBonusPoints', { points: bossBonus })}</strong>
              </p>
            )}
            <p style={{ color: '#ffd040', marginBottom: nextUnlock || (newlyUnlockedWeaponIds?.length > 0) ? 12 : 20 }}>{t('hud.goldEarned', { session: goldSession, total: goldTotal })}</p>
            {shopGoldSpent > 0 && <p data-testid="result-shop-spent" style={styles.resultShopSpent}>{t('hud.shopGoldSpent', { gold: shopGoldSpent })}</p>}
            {runButtons > 0 && <p data-testid="result-buttons" style={styles.resultButtonsEarned}><ButtonCurrencyIcon size={RESULT_BUTTON_ICON_SIZE} style={{ verticalAlign: 'middle' }} /><span>{t('hud.buttonsEarned', { n: runButtons })}</span></p>}
            <MissionResultSummary summary={missionSummary} onOpenMissionCenter={onOpenMissionCenter} />
            {newlyUnlockedWeaponIds?.length > 0 && (
              <div style={styles.newlyUnlocked}>
                <span style={styles.newlyUnlockedLabel}>{t('hud.newWeaponUnlocked')}</span>
                {newlyUnlockedWeaponIds.map((id) => (
                  <div key={id} style={styles.newlyUnlockedItem}>
                    {weaponLabel(id, WEAPON_CATALOG[id]?.label ?? id)}
                  </div>
                ))}
                <div style={styles.newlyUnlockedHint}>{t('hud.newWeaponHint')}</div>
                {onOpenWeaponEncyclopedia && (
                  <button type="button" data-ui-sfx="open" style={styles.weaponEncyclopediaBtn} onClick={() => onOpenWeaponEncyclopedia(newlyUnlockedWeaponIds[0])}>
                    {t('hud.weaponEncyclopedia', null, '무기 도감 보기')}
                  </button>
                )}
              </div>
            )}
            {nextUnlock && (
              <div style={styles.nextUnlock}>
                <span style={styles.nextUnlockLabel}>{t('hud.nextUnlockLabel')}</span>
                <div style={styles.nextUnlockBody}>
                  <div style={styles.nextUnlockSilhouette}>
                    <UpgradeIcon type={nextUnlock.icon} />
                  </div>
                  <div style={styles.nextUnlockText}>
                    <div style={styles.nextUnlockName}>???</div>
                    <div style={styles.nextUnlockHint}>{t('hud.nextUnlockHint', { level: nextUnlock.minLevel })}</div>
                  </div>
                </div>
              </div>
            )}
              <button data-ui-sfx="open" style={{ ...styles.shopBtn, ...styles.resultActionBtn }} onClick={onOpenCoinShop}>{t('hud.coinShop')}</button>
              </details>
            </div>
          </section>
          {resultDevTools}
        </div>
      )}

      {/* 2026-12-09 Terry: 결과창(게임오버·탈출 성공)의 로비/타이틀 나가기 확인창. 일시정지 확인창과 같은 모양·문구를
          결과창 위에 겹쳐 띄운다 — 취소하면 아래 결과창(점수·보상·펼친 목록)이 손대지 않은 그대로 남는다. */}
      {resultExitConfirm && (isGameover || phase === 'cleared') && (
        <div data-testid="result-exit-confirm-overlay" style={{ ...styles.overlay, ...styles.resultExitConfirmOverlay }}>
          <div
            className="hud-pause-panel"
            data-testid="result-exit-confirm"
            style={styles.pausePanel}
            role="dialog"
            aria-modal="true"
            aria-label={t(resultExitConfirm === 'title' ? 'hud.confirmTitleAria' : 'hud.confirmLobbyAria')}
          >
            <h2 style={styles.modalTitle}><PopupMascotTitle popup="exitConfirm">{t(resultExitConfirm === 'title' ? 'hud.confirmTitleHeading' : 'hud.confirmLobbyHeading')}</PopupMascotTitle></h2>
            <p style={{ ...styles.pauseMessage, ...styles.resultExitConfirmBody }}>{t('hud.confirmResultExitBody')}</p>
            <div style={styles.modalButtons}>
              <button type="button" data-testid="result-exit-cancel" data-ui-sfx="close" style={styles.pauseCancelBtn} autoFocus onClick={() => setResultExitConfirm(null)}>
                {t('common.cancel')}
              </button>
              <button type="button" data-testid="result-exit-go" data-ui-sfx="confirm" style={styles.pauseTitleReturnBtn} onClick={confirmResultExit}>
                {t('hud.goBack')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 쓰러진 학생 대화창 — 화면 아무 곳이나 탭하면 닫고 게임 재개 */}
      {studentDialogue && (
        <div
          data-testid="student-dialogue-catcher"
          style={questDialoguePopup
            ? { ...styles.dialogueCatcher, ...styles.questDialogueCatcher }
            : studentDialogueRaised ? { ...styles.dialogueCatcher, ...styles.dialogueCatcherRaised } : styles.dialogueCatcher}
          onPointerDown={() => {
            emitUiSfx('advance')
            if (questDialoguePopup) clearQuestToast()
            closeStudentDialogue()
          }}
        >
          {questDialoguePopup ? (
            <div data-testid="quest-banner-viewport" style={styles.questBannerViewport}>
            <div
              data-testid="quest-dialogue-popup"
              style={{
                ...styles.questToast,
                ...styles.questPopupCenter,
                ...styles.questDialoguePopup,
                ...(questCompleted ? styles.questTransientTopPopup : null),
                ...(questCompleted ? { transform: 'translateX(-50%)' } : null),
              }}
              role="dialog"
              aria-label={t('hud.investigateAria', { name: studentDialogue.subjectName ?? t('hud.defaultSubject') })}
              // 패널 안 pointerdown은 바깥 캐처로 올리지 않는다 — 긴 대사를 스크롤하려고 손을 대자마자
              // 닫히면 안 된다. 대신 스크롤 없이 끝난 탭(click)은 "화면을 탭하면 계속"대로 닫는다.
              // 안쪽 버튼은 자기 onClick이 처리한다. 조이스틱은 캔버스에서 시작한 터치만 받으므로 새지 않는다.
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                if (event.target?.closest?.('button, a, input, select, textarea')) return
                emitUiSfx('advance')
                clearQuestToast()
                closeStudentDialogue()
              }}
            >
              <img
                data-testid="quest-dialogue-giver-profile"
                src={laidManPortraitSrc}
                alt={t('hud.laidStudentAlt')}
                draggable={false}
                style={styles.questDialogueGiverProfile}
              />
              <div style={styles.questDialogueContent}>
                <div style={styles.questDialogueName}>[{studentDialogue.subjectName ?? t('hud.tiredStudent')}]</div>
                <div style={styles.questDialogueLine} aria-live="polite">{getDialogueText(studentDialogue.dialogueId)}</div>
                <div style={styles.questDialogueDivider} />
                <div style={styles.questDialoguePrimary}>
                  <strong style={{ ...styles.questDialogueNotice, ...(questStarted ? styles.questAcceptanceNotice : null) }}>{questToastMessage}</strong>
                  {questPopupNextAction && <small style={{ ...styles.questDialogueNextAction, ...(questStarted ? styles.questAcceptanceAction : null) }}>{questPopupNextAction}</small>}
                </div>
                <button type="button" data-ui-sfx="advance" style={{ ...styles.questDialogueHint, minHeight: 44, cursor: 'pointer', border: '1px solid #c9b98d', borderRadius: 8, background: '#181d28', touchAction: 'manipulation' }} onClick={() => { clearQuestToast(); closeStudentDialogue() }}>{t('hud.tapToContinue')}</button>
              </div>
            </div>
            </div>
          ) : (
            <div style={styles.dialogueBox} role="dialog" aria-label={t('hud.investigateAria', { name: studentDialogue.subjectName ?? t('hud.defaultSubject') })}>
              {(studentDialogue.subjectType ?? 'student') === 'student' && (
                <div style={styles.dialoguePortraitFrame}>
                  <img
                    src={laidManPortraitSrc}
                    alt={t('hud.laidStudentAlt')}
                    draggable={false}
                    style={styles.dialoguePortrait}
                  />
                </div>
              )}
              <div style={styles.dialogueTextCol}>
                <div style={styles.dialogueName}>[{studentDialogue.subjectName ?? t('hud.tiredStudent')}]</div>
                <div style={styles.dialogueLine} aria-live="polite">{getDialogueText(studentDialogue.dialogueId)}</div>
                {studentDialogue.reward && (
                  <div style={styles.dialogueReward}>
                    {studentDialogue.reward.type === 'gold'
                      ? t('hud.rewardGold', { amount: studentDialogue.reward.amount })
                      : t('hud.rewardUpgrade')}
                  </div>
                )}
                <div style={styles.dialogueHint}>{t('hud.tapToContinue')}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Stage 6 스토리 컷(한 번만) — 결승 테이프 뒤, 1부 엔딩 컷 앞. 3D 배우는 Stage6StoryScene.jsx. */}
      {stage6StoryOpen && (
        <Stage6StoryCut key={`stage6-story-${gameKey}`} onFinish={finishStage6Story} dialogueStyles={nikuoCutDialogueStyles} />
      )}

      {/* 1부 엔딩 컷(Stage 6 정문 탈출 때마다) — 인트로 대사 상자와 같은 모양. 탭으로 넘기고 건너뛰기는 항상 보인다. */}
      {part1EndingOpen && (
        <div
          data-testid="part1-ending-catcher"
          style={styles.clearCutCatcher}
          onPointerDown={() => { emitUiSfx('advance'); advancePart1Ending() }}
        >
          <button
            type="button"
            data-testid="part1-ending-skip"
            data-ui-sfx="close"
            style={styles.introSkipButton}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => { closePart1Ending() }}
          >
            {t('hud.skipIntro')}
          </button>
          <div style={styles.introBox} role="dialog" aria-modal="true" aria-label={t('hud.part1Complete.title')}>
            <div style={styles.introRow}>
              <div style={styles.introPortraitFrame}>
                <img src={rosariIntroPortraitSrc} alt={t('hud.introPortraitAlt')} draggable={false} style={styles.introPortrait} />
              </div>
              <div data-testid="part1-ending-line" style={{ ...styles.dialogueLine, ...styles.introLine }} aria-live="polite">
                {getDialogueText(PART1_ENDING_IDS[part1EndingIndex])}
              </div>
            </div>
            <div style={styles.dialogueHint}>
              {part1EndingIndex < PART1_ENDING_IDS.length - 1 ? t('hud.tapToContinue') : t('common.close')}
            </div>
          </div>
        </div>
      )}

      {/* Stage 3 탈출 컷 — Stage 1 시작 로자리 대사(스테이지 인트로)와 같은 UI. 결과창 위라 배경 층만 60. */}
      {isNikuoCutStage && (
        <NikuoCut
          key={gameKey}
          onFinish={onGoToLobby ?? onGoToTitle}
          dialogueStyles={nikuoCutDialogueStyles}
        />
      )}
      {/* 마을 해변 바이크 컷 — onFinish 없음: 확정되면 보류가 풀려 컷이 내려가고 아래 결과창이 그대로 보인다. */}
      {isBikeBeachCut && (
        <NikuoCut
          key={`bike-beach-${gameKey}`}
          lines={BIKE_BEACH_LINES}
          failLine={null}
          racerSrc={BIKE_BEACH_RACER_SRC}
          questionKey={BIKE_BEACH_QUESTION_KEY}
          dialogueStyles={nikuoCutDialogueStyles}
        />
      )}
      {isStage6RideCut && (
        <NikuoCut
          key={`stage6-ride-${gameKey}`}
          lines={STAGE7_RIDE_LINES}
          failLine={null}
          racerSrc={STAGE7_RIDE_RACER_SRC}
          questionKey={STAGE7_RIDE_QUESTION_KEY}
          onFinish={onGoToLobby ?? onGoToTitle}
          dialogueStyles={nikuoCutDialogueStyles}
        />
      )}
      {/* Stage 8 마을버스 기사 제안 컷. 판 뒤 「종점」 카드는 위 버스 전용 화면이 key를 달리해 따로 띄운다. */}
      {busDriverOfferOpen && (
        <BusDriverCut
          key={`bus-offer-${gameKey}`}
          onBoard={boardBus}
          onDecline={declineBus}
          dialogueStyles={nikuoCutDialogueStyles}
        />
      )}

      {/* 스테이지 스토리 인트로(Stage 1~6) — 딤 처리된 화면 위 내레이션. 탭할 때마다 다음 대사, 마지막 탭에 게임 시작 */}
      {introDialogue && (
        <div
          data-testid="stage-intro-catcher"
          style={styles.introCatcher}
          onPointerDown={() => { emitUiSfx('advance'); advanceIntro() }}
        >
          {/* 건너뛰기 — 마지막 대사 탭과 같은 종료 전이(skipIntro). pointerdown을 막아 한 장 넘김이 겹치지 않게 한다. */}
          <button
            type="button"
            data-testid="stage-intro-skip"
            data-ui-sfx="close"
            style={styles.introSkipButton}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => { skipIntro() }}
          >
            {t('hud.skipIntro')}
          </button>
          <div style={styles.introBox} role="dialog" aria-label={t('hud.introAria')}>
            <div style={styles.introRow}>
              <div style={styles.introPortraitFrame}>
                <img
                  data-testid="stage-intro-portrait"
                  src={rosariIntroPortraitSrc}
                  alt={t('hud.introPortraitAlt')}
                  draggable={false}
                  style={styles.introPortrait}
                />
              </div>
              <div data-testid="stage-intro-line" style={{ ...styles.dialogueLine, ...styles.introLine }} aria-live="polite">
                {introLine(introDialogue.index, introStageId)}
              </div>
            </div>
            <div style={styles.dialogueHint}>
              {introDialogue.index < introIds(introStageId).length - 1 ? t('hud.tapToContinue') : t('hud.tapToStart')}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function MissionResultSummary({ summary, onOpenMissionCenter }) {
  const t = useT()
  // 게스트가 판에서 채운 미션은 남지 않고 미션 센터도 잠겨 있다 → 「완료 1개」 대신 미션 센터와 같은 말을 한다(2026-12-23).
  const signedIn = useAuthStore((s) => !!s.user?.uid)
  const representative = summary.completed[0] ?? summary.progressed[0]
  if (!representative && !onOpenMissionCenter) return null
  return (
    <section style={styles.missionResultSummary} aria-label={t('missions.summaryAria')}>
      <strong>{t('missions.summaryTitle')}</strong>
      <span>{!signedIn ? t('missions.guest.lockTitle') : representative ? `${missionTitle(representative.mission)} ${representative.counter}/${representative.target}` : t('missions.summaryEmpty', { count: Object.keys(MISSION_BY_ID).length })}</span>
      {signedIn && summary.completed.length > 0 && <span>{t('missions.summaryCompleted', { count: summary.completed.length })}</span>}
      {onOpenMissionCenter && <button type="button" data-ui-sfx="open" style={styles.missionCenterBtn} onClick={onOpenMissionCenter}>{t('missions.title')}</button>}
    </section>
  )
}

// 결과창 단추 아이콘 크기: 기존 14px의 3배.
const RESULT_BUTTON_ICON_SIZE = 42

// 판 도중 뜨는 창의 견본 한 벌(진짜 styles 그대로): 조사 대사, 퀘스트 대사, 퀘스트 아이템, 레벨 업 카드 + 무기 교체, 마틸다 대사.
// 번진 그림자·둥글게 잘린 그림·그라데이션을 화면에 처음 올릴 때 브라우저가 GPU 준비를 새로 만들어, 창마다 처음 열릴 때 판이 0.07~0.37초 멈췄다
// (2026-12-24 실측, 두 번째부터는 0.03초). 진입 로딩 화면(GameCanvas HudPaintWarmup)이 이 견본을 깔아 그때 만들게 한다 — 스테이지와 무관하다.
// 1%로만 비쳐 보이지 않는다(0이면 브라우저가 그리지 않아 효과가 없다). 카드의 will-change는 튀어나오는 움직임 대신이다(자기 층 + 둥근 창에 잘림).
// 판 도중 뜨는 창을 새 모양으로 만들면 여기에도 하나 넣는다.
export function HudPaintSamples() {
  const questPopup = { ...styles.questToast, ...styles.questPopupCenter }
  const windows = (
    <>
      <div style={styles.dialogueCatcher}>
        <div style={styles.dialogueBox}>
          <div style={styles.dialoguePortraitFrame}><img src={laidManPortraitSrc} alt="" style={styles.dialoguePortrait} /></div>
          <div style={styles.dialogueTextCol}><div style={styles.dialogueName}>■</div><div style={styles.dialogueLine}>■</div><div style={styles.dialogueHint}>■</div></div>
        </div>
      </div>
      <div style={{ ...questPopup, ...styles.questDialoguePopup }}>
        <img src={laidManPortraitSrc} alt="" style={styles.questDialogueGiverProfile} />
        <div style={styles.questDialogueContent}><div style={styles.questDialogueLine}>■</div><strong style={{ ...styles.questDialogueNotice, ...styles.questAcceptanceNotice }}>■</strong></div>
      </div>
      <div style={{ ...questPopup, ...styles.questTransientTopPopup, ...styles.questItemPopup }}><QuestItemPictureIcon size={96} />■</div>
      <div style={styles.levelupOverlay}>
        <div style={styles.levelupPanel}>
          <div style={styles.levelupTitle}><PopupMascotTitle popup="levelUp">■</PopupMascotTitle></div>
          <div style={{ ...styles.levelupChoiceBtn, willChange: 'transform' }}><UpgradeIcon type="pencil" ownedBadge="■" /><div style={styles.choiceLabel}>■</div></div>
          <div style={styles.levelupReplacementDialog}><div style={styles.levelupReplacementOption}>■</div><div style={styles.levelupReplacementCancel}>■</div></div>
        </div>
      </div>
      <div style={styles.matildaDialogueBox}>
        <div style={styles.matildaDialoguePortraitFrame}><img src={matildaConversationPortraitSrc} alt="" style={styles.matildaDialoguePortrait} /></div>
        <div style={styles.matildaDialogueTextCol}><div style={styles.matildaDialogueName}>■</div><div style={styles.matildaDialogueLine}>■</div></div>
      </div>
    </>
  )
  // 두 벌: 픽셀에 딱 맞은 것과 반 픽셀 어긋나 살짝 비치는 것. 가운데 정렬 창은 높이에 따라 반 픽셀에 놓이고, 튀어나오는 동안은 비친다 — 둘 다 그리는 방법이 다르다.
  return (
    <div data-testid="hud-paint-samples" aria-hidden="true" inert="" style={{ position: 'absolute', inset: 0, overflow: 'hidden', opacity: 0.01, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', inset: 0 }}>{windows}</div>
      <div style={{ position: 'absolute', inset: 0, opacity: 0.9, transform: 'translate(0.5px, 0.5px)' }}>{windows}</div>
    </div>
  )
}

const styles = {
  root: {
    position: 'absolute', inset: 0, pointerEvents: 'none',
    zIndex: 10,
    fontFamily: uiType.family, userSelect: 'none',
    // cqw/cqh/@container below measure the game frame, not the window (landscape frame is ~202x360).
    // inset:0 fixes the root's size, so size containment cannot change it.
    containerType: 'size',
  },
  missionResultSummary: {
    display: 'grid', gap: 4, margin: '0 0 12px', padding: '9px 10px', border: uiBorders.hairline,
    borderRadius: 8, background: 'rgba(255,248,232,0.12)', color: '#f8f0de', fontSize: 12, lineHeight: 1.3,
  },
  missionCenterBtn: {
    ...schoolButton('paper'), minHeight: 44, marginTop: 3, fontSize: 13,
  },
  // 상단 띠: 칠판 초록 판 하나가 점수·시간·금화·XP를 모두 받친다. 흐림 효과 없음(폰 채움 비용).
  header: {
    position: 'absolute', top: 0, left: 0, right: 0,
    height: `calc(${HUD_SAFE_TOP} + ${HUD_HEADER_HEIGHT_PX}px)`,
    paddingTop: HUD_SAFE_TOP,
    boxSizing: 'border-box',
    background: HUD_PLATE,
    borderBottom: uiBorders.strong,
    boxShadow: '0 3px 0 rgba(5, 2, 9, 0.35)',
    pointerEvents: 'none',
  },
  // 좌우 칸 폭이 같아 시간은 항상 화면 한가운데다. 금화가 몇 자리로 늘어도 자기 칸 안에서만 자란다.
  headerRow: {
    display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)', alignItems: 'center', columnGap: 6,
    height: 38, padding: `0 ${HUD_SAFE_RIGHT} 0 ${HUD_SAFE_LEFT}`, boxSizing: 'border-box',
  },
  clock: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: 38 },
  notices: {
    position: 'absolute',
    top: `calc(${HUD_SAFE_TOP} + ${HUD_HEADER_HEIGHT_PX}px)`,
    left: HUD_SAFE_LEFT,
    right: HUD_SAFE_RIGHT,
    paddingTop: 9,
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
    pointerEvents: 'none',
  },
  milestoneToast: { animation: 'milestonePop 2s ease-in-out forwards' },
  // 2026-11-14 Terry: 경고 크기 맥동은 절반 속도(0.8 → 1.6s, 마틸다 0.5 → 1.0s, 편대 0.7 → 1.4s). 자리·모양은 안내 칸(HudNotice)이 정한다.
  bossWarning: {
    animation: 'bossPulse 1.6s ease-in-out infinite',
  },
  projectileWarning: {
    animation: 'bossPulse 1.6s ease-in-out infinite',
  },
  matildaWarning: {
    animation: 'bossPulse 1.0s ease-in-out infinite',
  },
  matildaDialogueBox: {
    position: 'absolute',
    left: '50%',
    bottom: 'max(env(safe-area-inset-bottom), 18px)',
    transform: 'translateX(-50%)',
    zIndex: 35,
    width: 'min(660px, calc(100% - 24px))',
    minHeight: 112,
    boxSizing: 'border-box',
    display: 'grid',
    gridTemplateColumns: '96px 1fr',
    alignItems: 'center',
    gap: 14,
    padding: '12px 16px',
    border: '3px solid #211404',
    borderRadius: 14,
    background: 'linear-gradient(180deg, rgba(255, 247, 220, 0.98), rgba(236, 215, 165, 0.98))',
    color: '#211404',
    boxShadow: '0 7px 0 #050209, 0 16px 24px rgba(0,0,0,0.42)',
    animation: 'matildaDialoguePop 150ms ease-out',
    transformOrigin: 'center bottom',
    pointerEvents: 'none',
  },
  // 안내 칸(hud-notices) 안에서 보스 체력 줄 바로 아래에 쌓인다 — 자리를 안내 칸이 정하므로 서로 겹치지 않는다.
  matildaDialogueBoxRaised: {
    position: 'relative', left: 'auto', bottom: 'auto', transform: 'none', flex: '0 0 auto',
    width: 'min(660px, 100%)', animation: 'studentDialoguePop 150ms ease-out', transformOrigin: 'center top',
  },
  matildaDialoguePortraitFrame: {
    width: 88,
    height: 88,
    borderRadius: 10,
    border: '3px solid #211404',
    background: 'linear-gradient(180deg, #352044, #15101f)',
    boxShadow: 'inset 0 0 0 2px rgba(255,255,255,0.16), 0 4px 0 rgba(0,0,0,0.45)',
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  matildaDialoguePortrait: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
    userSelect: 'none',
  },
  matildaDialogueTextCol: {
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  },
  matildaDialogueName: {
    width: 'fit-content',
    padding: '3px 12px',
    borderRadius: 999,
    border: '2px solid #211404',
    background: '#6b2a82',
    color: '#fff0ff',
    fontSize: 14,
    fontWeight: 900,
    letterSpacing: 0.5,
    boxShadow: '0 3px 0 rgba(0,0,0,0.35)',
  },
  matildaDialogueLine: {
    color: '#211404',
    fontSize: 'clamp(16px, 3.7cqw, 22px)',
    fontWeight: 900,
    lineHeight: 1.32,
    wordBreak: 'keep-all',
    overflowWrap: 'anywhere',
    textShadow: '0 1px 0 rgba(255,255,255,0.75)',
  },
  formationWarning: {
    animation: 'bossPulse 1.4s ease-in-out infinite',
  },
  portalFlash: {
    animation: 'bossPulse 0.8s ease-in-out infinite',
  },
  portalObjective: {
    ...noticeBox,
    position: 'absolute',
    left: '50%',
    bottom: 102,
    transform: 'translateX(-50%)',
    maxWidth: 'calc(100% - 140px)',
    padding: '7px 14px',
    background: '#0d4a40',
    textAlign: 'center',
  },
  screenReaderOnly: {
    position: 'absolute',
    width: 1,
    height: 1,
    padding: 0,
    margin: -1,
    overflow: 'hidden',
    clip: 'rect(0, 0, 0, 0)',
    whiteSpace: 'nowrap',
    border: 0,
  },
  stageChip: {
    color: uiPalette.reward,
    fontSize: 11,
    fontWeight: uiType.weightHeavy,
    lineHeight: '11px',
    whiteSpace: 'nowrap',
  },
  // 왼쪽 칸. 앞 52px는 가방 버튼(topLeftControls) 자리다.
  liveScore: {
    display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', height: 38,
    minWidth: 0, paddingLeft: 54, pointerEvents: 'none', userSelect: 'none',
  },
  liveScoreLabel: {
    color: uiPalette.mutedChalk, fontSize: 11, fontWeight: uiType.weightStrong, lineHeight: '11px', whiteSpace: 'nowrap',
  },
  // 글자 크기는 자릿수에 맞춰 줄어든다(fitScoreFontSize) — 옆 칸의 시간으로 넘어가지 않는다.
  liveScoreValue: {
    color: uiPalette.paperLight, fontFamily: uiType.numeric, fontWeight: uiType.weightHeavy, fontVariantNumeric: 'tabular-nums',
    lineHeight: '27px', whiteSpace: 'nowrap', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis',
  },
  timer: {
    color: '#ffffff',
    fontFamily: uiType.numeric,
    fontWeight: uiType.weightHeavy,
    fontVariantNumeric: 'tabular-nums',
    lineHeight: '27px',
    letterSpacing: 0.5,
    whiteSpace: 'nowrap',
    textShadow: `0 2px 0 ${uiPalette.ink}`,
  },
  // 오른쪽 칸: 그림과 숫자가 한 알약 안에 있다. 금화 위, 단추 아래.
  goldChip: {
    display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center', gap: 2,
    minWidth: 0, pointerEvents: 'none',
  },
  countPill: {
    boxSizing: 'border-box', maxWidth: '100%', height: 18,
    display: 'inline-flex', alignItems: 'center', gap: 5, padding: '0 9px 0 5px',
    borderRadius: 999, background: uiPalette.ink, fontSize: 15,
    fontFamily: uiType.numeric, fontVariantNumeric: 'tabular-nums', lineHeight: 1, whiteSpace: 'nowrap',
  },
  countPillAlone: { height: 26, fontSize: 18 },
  goldDot: {
    width: 13, height: 13, borderRadius: '50%',
    background: 'radial-gradient(circle at 35% 35%, #fff5b0 0%, #ffd23c 55%, #aa7000 100%)',
    border: '1px solid rgba(5,2,9,0.6)',
    flexShrink: 0,
  },
  runButtons: {
    color: '#ffd6e0', fontSize: 14, fontWeight: uiType.weightHeavy,
    animation: 'hudButtonPulse 420ms ease-out',
  },
  // 결과창 단추 한 줄(Terry 12-02 "단추크기 3배": 아이콘 14→42px). 액션 버튼 열의 resultButtons와
  // 키가 겹쳐 세로로 쌓이던 문제가 있어 이름을 분리했다. 숫자는 아이콘 높이에 맞춰 키우고 가운데 정렬.
  resultShopSpent: { margin: '-14px 0 14px', color: '#ffb38a', fontSize: 14, fontWeight: 800 },
  resultButtonsEarned: {
    display: 'flex', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8,
    margin: '-6px 0 12px', maxWidth: '100%', color: '#ffc2d1', fontSize: 22, fontWeight: 800, lineHeight: 1.1,
    textShadow: '0 1px 3px rgba(0,0,0,0.85)',
  },
  goldNum: {
    color: '#ffffff',
    fontWeight: uiType.weightHeavy,
  },
  hpRow: {
    position: 'absolute', bottom: 'var(--hud-hp-bottom)', '--hud-hp-bottom': 'calc(16px + env(safe-area-inset-bottom, 0px))', left: '50%', transform: 'translateX(-50%)',
    display: 'flex', alignItems: 'center', gap: 8,
    width: 'calc(100% - 28px)', maxWidth: 300, height: 32, // 양옆 바닥을 가리지 않게 화면 폭의 3/4
    boxSizing: 'border-box',
    // 2026-12-05 폰 QA: 눈송이·좀비가 지나가면 흰 HP 숫자가 묻혔다. 상단 띠와 같은 불투명한 판을 깔아 뒤에 무엇이 와도 읽힌다.
    padding: '0 4px 0 10px',
    border: uiBorders.strong,
    borderRadius: 9,
    background: HUD_PLATE,
    boxShadow: uiShadows.pressSmall,
    // 표시 전용. 'auto'면 이 줄에서 시작한 터치가 캔버스에 닿지 않아 조이스틱이 안 뜬다.
    pointerEvents: 'none',
  },
  hpLabel: { color: '#ffffff', fontSize: 15, fontWeight: uiType.weightHeavy, lineHeight: 1 },
  hpNum: {
    position: 'absolute', inset: 0, display: 'grid', placeItems: 'center',
    color: '#ffffff', fontFamily: uiType.numeric, fontSize: 15, fontWeight: uiType.weightHeavy, fontVariantNumeric: 'tabular-nums', lineHeight: 1,
    textShadow: `0 1px 0 ${uiPalette.ink}, 0 -1px 0 ${uiPalette.ink}, 1px 0 0 ${uiPalette.ink}, -1px 0 0 ${uiPalette.ink}`,
  },
  // 가방 버튼 오른쪽에서 시작한다: [레벨 칸 20px][XP 줄 14px]. 레벨 칸이 줄보다 커서 따로 읽힌다.
  // isolation: 레벨 칸의 zIndex 1은 이 줄 안에서만 쓴다. 없으면 레벨 칸이 사망·일시정지 창 위로 올라왔다(2026-12-23, 360px).
  xpRow: { isolation: 'isolate', display: 'flex', alignItems: 'center', height: 24, padding: `0 ${HUD_SAFE_RIGHT} 0 calc(${HUD_SAFE_LEFT} + 54px)`, pointerEvents: 'none' },
  xpTrack: {
    position: 'relative', flex: 1, minWidth: 0, height: 14, boxSizing: 'border-box', marginLeft: -2, overflow: 'hidden', pointerEvents: 'none',
    border: uiBorders.strong, borderRadius: '0 7px 7px 0', background: '#5b8270',
  },
  // 열 칸 눈금 — 다음 레벨까지 얼마나 남았는지 칸 수로 읽힌다.
  xpTicks: {
    position: 'absolute', inset: 0,
    background: `repeating-linear-gradient(90deg, transparent 0 calc(10% - 2px), rgba(5, 2, 9, 0.45) calc(10% - 2px) 10%)`,
  },
  // 레벨 칸과 같은 라임색이라 '레벨 칸에서 자라나는 줄'로 읽힌다. 0이어도 시작점은 보인다.
  xpFill: {
    height: '100%', minWidth: 7,
    background: 'linear-gradient(180deg, #f1ff8f 0%, #c9f53a 40%, #a8dc1c 100%)',
    transition: 'width 0.15s',
  },
  playerLevelLabel: {
    zIndex: 1, flex: '0 0 auto', boxSizing: 'border-box', height: 21, padding: '0 8px', border: uiBorders.strong, borderRadius: 6,
    background: '#c9f53a', color: uiPalette.ink,
    fontFamily: uiType.numeric, fontSize: 15, fontWeight: uiType.weightHeavy, lineHeight: '17px', whiteSpace: 'nowrap', pointerEvents: 'none',
  },
  barBg: {
    position: 'relative',
    flex: 1,
    height: 22,
    background: '#4a1620',
    borderRadius: 5,
    overflow: 'hidden',
    boxSizing: 'border-box',
  },
  barFill: { height: '100%', transition: 'width 0.15s', boxShadow: 'inset 0 5px 0 rgba(255, 255, 255, 0.22)' },
  weaponIconBar: {
    // HP 판 왼쪽 윗변에 붙은 서랍(판 높이 32 + 아래 16 − 겹친 테두리 2). 판 왼쪽 끝과 나란하고, 무기 10개도 판 폭(300) 안에 든다. 떠 있는 아이콘은 바닥에 떨어진 물건처럼 보였다.
    position: 'absolute', bottom: 'var(--hud-weapon-bottom)', '--hud-weapon-bottom': 'calc(46px + env(safe-area-inset-bottom, 0px))', left: 'max(14px, calc(50% - 150px))',
    display: 'flex', flexDirection: 'row', gap: 3, alignItems: 'center',
    padding: '3px 4px 2px', border: uiBorders.strong, borderBottom: 'none', borderRadius: '8px 8px 0 0', background: HUD_PLATE,
    pointerEvents: 'none',
  },
  weaponMiniIcon: {
    width: 25, height: 25,
    boxSizing: 'border-box',
    background: '#3d6a57',
    borderRadius: 5,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  weaponMiniImg: {
    width: 22, height: 22,
    objectFit: 'contain',
    display: 'block',
    filter: 'drop-shadow(0 1px 1px rgba(0,0,0,0.5))',
    userSelect: 'none',
  },
  clearHoldCatcher: { position: 'absolute', inset: 0, background: 'transparent', pointerEvents: 'auto' },
  overlay: {
    position: 'absolute', inset: 0, background: 'rgba(5,2,9,0.62)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    padding: '12px 0', boxSizing: 'border-box',
    pointerEvents: 'auto',
  },
  gameoverGrayscaleTransition: {
    position: 'absolute',
    inset: 0,
    background: 'rgba(8, 8, 10, 0.08)',
    backdropFilter: 'grayscale(1)',
    WebkitBackdropFilter: 'grayscale(1)',
    animation: `gameoverGrayscaleFade ${GAMEOVER_TRANSITION_MS}ms ease forwards`,
    pointerEvents: 'none',
  },
  // 마틸다 사망은 홀드 뒤에 늦게 마운트되므로 남은 시간에 맞춰 더 짧게 페이드한다.
  matildaGameoverGrayscaleTransition: {
    position: 'absolute',
    inset: 0,
    background: 'rgba(8, 8, 10, 0.08)',
    backdropFilter: 'grayscale(1)',
    WebkitBackdropFilter: 'grayscale(1)',
    animation: `gameoverGrayscaleFade ${MATILDA_DEATH_GRAYSCALE_FADE_MS}ms ease forwards`,
    pointerEvents: 'none',
  },
  modal: {
    ...schoolPanel('dark'),
    padding: '18px 12px', textAlign: 'center',
    width: 'min(220px, calc(100% - 28px))', maxWidth: 220, boxSizing: 'border-box',
    maxHeight: '100%', overflowY: 'auto', overscrollBehavior: 'contain',
  },
  modalTitle: {
    color: uiPalette.paperLight,
    wordBreak: 'keep-all',
    overflowWrap: 'anywhere',
    margin: '0 0 24px',
    fontSize: 26,
    fontWeight: uiType.weightHeavy,
    textShadow: `0 2px 0 ${uiPalette.ink}`,
  },
  gameoverDeathLine: {
    color: '#ffe9f3',
    // 제목 아래 여백을 24 -> 14로 줄였으므로 당김값도 -12 -> -2로 맞춰 실제 간격 12px를 유지한다.
    margin: '-2px 0 12px',
    fontSize: 14,
    fontWeight: uiType.weightHeavy,
    lineHeight: 1.35,
    wordBreak: 'keep-all',
    overflowWrap: 'anywhere', // 띄어쓰기 없는 일본어 사망 문구가 창 밖으로 잘렸다(2026-12-23).
  },
  // "크고 굵게" — 생존 시간/획득 골드(본문 크기)보다 확실히 크되 GAME OVER 제목(26)보다는
  // 작게 둬서 제목과 경쟁하지 않게 한다. 자릿수가 폭발해도 잘라내지 않고 줄바꿈으로 흘린다.
  gameoverFinalScore: {
    color: uiPalette.paperLight,
    fontFamily: uiType.numeric,
    margin: '0 0 8px',
    fontSize: 22,
    fontWeight: uiType.weightHeavy,
    lineHeight: 1.15,
    letterSpacing: 0.5,
    wordBreak: 'keep-all',
    textShadow: `0 2px 0 ${uiPalette.ink}`,
  },
  pausePanel: {
    ...schoolPanel('dark'),
    padding: '28px 34px', textAlign: 'center',
    width: 'calc(100% - 56px)',
    maxWidth: 340,
    boxSizing: 'border-box',
    maxHeight: '100%', overflowY: 'auto', overscrollBehavior: 'contain',
  },
  pauseOutfitLine: {
    color: uiPalette.mutedChalk,
    fontSize: 13,
    lineHeight: 1.45,
    margin: '-10px 0 16px',
    overflowWrap: 'anywhere',
  },
  pauseMessage: {
    color: uiPalette.mutedChalk,
    fontSize: 14,
    lineHeight: 1.5,
    margin: '-12px 0 20px',
    maxWidth: 220,
  },
  pauseActions: {
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    alignItems: 'stretch',
  },
  pauseCancelBtn: {
    ...schoolButton('paper'),
    fontSize: 15,
    padding: '11px 20px',
    boxShadow: uiShadows.pressSmall,
  },
  pauseTitleReturnBtn: {
    ...schoolButton('primary'),
    fontSize: 15,
    padding: '11px 20px',
  },
  levelupOverlay: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    transform: 'translate(-50%, -50%)',
    width: 'min(760px, calc(100% - 24px))',
    display: 'flex',
    justifyContent: 'center',
    pointerEvents: 'none',
  },
  levelupPanel: {
    ...schoolPanel('dark'),
    width: '100%',
    padding: '12px',
    boxSizing: 'border-box',
    textAlign: 'center',
    maxHeight: 'calc(100cqh - 16px)', overflowY: 'auto', overscrollBehavior: 'contain',
    pointerEvents: 'auto',
  },
  levelupTitle: {
    color: uiPalette.paperLight,
    margin: '0 0 10px',
    fontSize: 20,
    fontWeight: uiType.weightHeavy,
    textShadow: `0 2px 0 ${uiPalette.ink}`,
  },
  levelupChoices: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    gap: 8,
    alignItems: 'stretch',
  },
  levelupChoiceBtn: {
    ...schoolButton('paper'),
    color: uiPalette.ink,
    width: '100%',
    minWidth: 0,
    minHeight: 132,
    padding: '8px 6px 10px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 4,
    textAlign: 'center',
    overflow: 'hidden',
    transition: 'background 0.15s, transform 0.15s',
  },
  levelupReplacementDialog: {
    ...schoolPanel('paper'),
    marginTop: 12,
    padding: 12,
    color: uiPalette.ink,
    maxHeight: 'min(48vh, 360px)',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    WebkitOverflowScrolling: 'touch',
  },
  levelupReplacementTitle: {
    margin: '0 0 8px',
    fontWeight: uiType.weightHeavy,
  },
  levelupReplacementOptions: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: 6,
  },
  levelupReplacementOption: {
    ...schoolButton('paper'),
    color: uiPalette.ink,
    minHeight: 44,
    padding: '8px',
    fontSize: 13,
  },
  levelupReplacementCancel: {
    ...schoolButton('danger'),
    marginTop: 8,
    minHeight: 44,
    padding: '8px 18px',
    fontSize: 13,
  },
  topLeftControls: {
    position: 'absolute',
    top: `calc(${HUD_SAFE_TOP} + 8px)`, // 상단 띠 두 줄의 한가운데
    left: HUD_SAFE_LEFT,
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    pointerEvents: 'auto',
  },
  masterRoleBadge: {
    // 가방 버튼 아래 모서리에 겹쳐 그린다 — 줄에 끼우면 가방이 밀려 점수 칸을 덮는다(관리자 계정).
    position: 'absolute', left: 22, bottom: 1, transform: 'translateX(-50%)', zIndex: 1,
    padding: '0 4px',
    borderRadius: 4,
    border: uiBorders.strong,
    background: '#5e2ca5',
    color: '#fff9d9',
    fontSize: 9,
    fontWeight: uiType.weightHeavy,
    lineHeight: 1.2,
    pointerEvents: 'none',
    whiteSpace: 'nowrap',
  },
  pauseButton: {
    position: 'absolute', right: 'var(--hud-safe-right)', '--hud-safe-right': 'max(14px, env(safe-area-inset-right, 0px))',
    bottom: 'var(--hud-pause-bottom)', '--hud-pause-bottom': 'calc(100px + env(safe-area-inset-bottom, 0px))',
    width: 44,
    height: 44,
    borderRadius: 8,
    border: uiBorders.strong,
    background: uiPalette.chalkboard,
    color: uiPalette.paperLight,
    fontSize: 18,
    fontWeight: uiType.weightHeavy,
    lineHeight: '40px',
    textAlign: 'center',
    pointerEvents: 'auto',
    cursor: 'pointer',
    boxShadow: uiShadows.pressSmall,
  },
  // 일시정지 바로 위(간격 8px). 상점이 있는 스테이지는 그 자리에 상점 버튼(아래 158px, 높이 60px)이 뜨므로 그 위로 올린다.
  viewButton: {
    position: 'absolute', right: 'var(--hud-safe-right)', '--hud-safe-right': 'max(14px, env(safe-area-inset-right, 0px))',
    bottom: 'calc(var(--hud-view-bottom) + env(safe-area-inset-bottom, 0px))',
    width: 44,
    height: 44,
    padding: 0,
    display: 'grid',
    placeItems: 'center',
    borderRadius: 8,
    border: uiBorders.strong,
    background: uiPalette.chalkboard,
    color: uiPalette.paperLight,
    pointerEvents: 'auto',
    touchAction: 'manipulation',
    cursor: 'pointer',
    boxShadow: uiShadows.pressSmall,
  },
  viewButtonOn: { background: uiPalette.reward, color: uiPalette.ink },
  questBagButton: {
    position: 'relative',
    width: 44,
    height: 44,
    padding: 0,
    display: 'grid',
    placeItems: 'center',
    borderRadius: 8,
    border: uiBorders.strong,
    background: uiPalette.chalkboard,
    cursor: 'pointer',
    boxShadow: uiShadows.pressSmall,
  },
  questNewBadge: {
    position: 'absolute',
    top: -2,
    right: -6,
    width: 18,
    height: 18,
    borderRadius: '50%',
    border: uiBorders.strong,
    background: uiPalette.reward,
    color: uiPalette.ink,
    fontSize: 13,
    fontWeight: uiType.weightHeavy,
    lineHeight: '16px',
  },
  questToast: {
    position: 'absolute',
    top: 66,
    left: '50%',
    transform: 'translateX(-50%)',
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    padding: '7px 12px',
    border: uiBorders.strong,
    borderRadius: 8,
    background: uiPalette.paper,
    color: uiPalette.ink,
    boxShadow: uiShadows.pressSmall,
    fontSize: 13,
    fontWeight: uiType.weightStrong,
    pointerEvents: 'none',
  },
  questBannerViewport: {
    position: 'absolute',
    top: 'calc(max(14px, var(--quest-safe-top, env(safe-area-inset-top, 0px))) + 60px)',
    bottom: 'calc(100px + var(--quest-safe-bottom, env(safe-area-inset-bottom, 0px)))',
    left: 'max(14px, var(--quest-safe-left, env(safe-area-inset-left, 0px)))',
    right: 'max(14px, var(--quest-safe-right, env(safe-area-inset-right, 0px)))',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    minHeight: 0, minWidth: 0, pointerEvents: 'none', zIndex: 30,
  },
  questPopupCenter: {
    overscrollBehavior: 'contain',
    touchAction: 'pan-y',
    overflowWrap: 'anywhere',
    pointerEvents: 'auto',
    position: 'relative',
    top: 'auto', left: 'auto',
    transform: 'none',
    zIndex: 30,
    width: 'min(100%, 560px)',
    maxWidth: '100%',
    maxHeight: '100%',
    overflowY: 'auto',
    boxSizing: 'border-box',
    justifyContent: 'flex-start',
    gap: 16,
    padding: '14px 16px',
    border: uiBorders.strong,
    borderRadius: 12,
    background: 'linear-gradient(180deg, #fff7df 0%, #f4e4bd 100%)',
    boxShadow: '0 6px 0 rgba(22, 19, 16, 0.36), 0 0 0 4px rgba(255, 232, 135, 0.36)',
    fontSize: 19,
    fontWeight: uiType.weightHeavy,
    lineHeight: 1.15,
    textAlign: 'left',
  },
  questTransientTopPopup: {
    position: 'absolute',
    left: '50%',
    top: 12,
    transform: 'translateX(-50%) scale(0.5)',
    transformOrigin: 'top center',
    width: 'min(100%, 560px)',
    maxWidth: '100%',
    maxHeight: '100%',
  },
  questPopupText: { display: 'grid', gap: 3 },
  questPopupCenterText: { flex: 1, minWidth: 0, textAlign: 'center' },
  questStartPopup: {
    gap: 12,
    // 좁은 프레임(가로 화면 ~202px)에서는 본문이 초상 아래로 내려간다(한 글자 줄바꿈 방지).
    flexWrap: 'wrap',
    pointerEvents: 'auto',
    border: '2px solid #c9b98d',
    background: 'linear-gradient(180deg, #2f3440 0%, #181d28 100%)',
    color: '#fff3d6',
    boxShadow: '0 6px 0 rgba(4, 6, 10, 0.7), 0 0 0 4px rgba(255, 243, 214, 0.14)',
  },
  questGiverProfile: {
    flex: '0 0 clamp(44px, 12cqw, 76px)',
    width: 'clamp(44px, 12cqw, 76px)',
    height: 76,
    objectFit: 'cover',
    borderRadius: 10,
    border: '2px solid #fff3d6',
    background: '#10141d',
  },
  questStartContent: { flex: '1 1 140px', minWidth: 0, display: 'grid', gap: 12 },
  questStartHeader: { flexWrap: 'wrap', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  questStartTitle: { color: '#fff3d6', fontSize: 18, lineHeight: 1.25 },
  questAcceptanceNotice: {
    color: '#cbd8ff',
    // 2026-12-05 폰 QA: 명조(세리프)가 얇게 떠 게임 글꼴과 달라 보였다 → 게임 기본 글꼴.
    fontFamily: uiType.family,
    fontSize: 'clamp(13px, 3.6cqw, 15px)',
  },
  // 탈출 성공 결과창(zIndex 50)보다 위.
  resultExitConfirmOverlay: {
    zIndex: 60,
    background: 'rgba(5,2,9,0.72)',
  },
  // 일시정지 확인창 문구(왼쪽에 붙은 220px 블록)와 달리 가운데 정렬하고, 한국어 낱말이 줄 끝에서 쪼개지지 않게 한다.
  resultExitConfirmBody: {
    margin: '-12px auto 20px',
    wordBreak: 'keep-all',
  },
  escapeOverlay: {
    padding: 'max(12px, env(safe-area-inset-top, 0px)) 12px max(12px, env(safe-area-inset-bottom, 0px))',
    boxSizing: 'border-box',
    background: 'rgba(5,2,9,0.88)',
    zIndex: 50,
  },
  escapePanel: {
    ...schoolPanel('dark'),
    width: '100%', maxWidth: 440, maxHeight: '100%', overflowY: 'auto',
    boxSizing: 'border-box', textAlign: 'center',
  },
  escapeImage: {
    display: 'block', width: '100%', height: 'clamp(100px, 24dvh, 220px)',
    objectFit: 'cover', objectPosition: 'center 45%',
  },
  escapeContent: { padding: '12px 16px 16px' },
  escapeTitle: { margin: '0 0 8px', color: uiPalette.reward, fontSize: 'clamp(28px, 7vw, 36px)', fontWeight: uiType.weightHeavy },
  escapeScore: { margin: '0 0 4px', color: uiPalette.paperLight, fontSize: 'clamp(22px, 5vw, 28px)', fontWeight: uiType.weightHeavy },
  escapeStageScore: { margin: 0, color: uiPalette.mutedChalk, fontSize: 13 },
  // overflowWrap: 띄어쓰기가 없는 일본어는 keep-all만으로는 꺾이지 않아 결과창 밖으로 잘렸다(2026-12-23, 360px).
  escapeHint: { margin: '10px 0 14px', color: uiPalette.paperLight, fontSize: 14, lineHeight: 1.45, wordBreak: 'keep-all', overflowWrap: 'anywhere' },
  escapePart1Line: { margin: '10px 0 -6px', color: uiPalette.reward, fontSize: 14, fontWeight: uiType.weightHeavy, lineHeight: 1.45, wordBreak: 'keep-all', overflowWrap: 'anywhere' },
  escapeActions: { display: 'flex', flexDirection: 'column', gap: 10 },
  escapeContinueBtn: { ...schoolButton('primary'), width: '100%', minHeight: 48, padding: '12px 10px', fontSize: 18 },
  nextStageFailed: { margin: 0, color: '#ffb38a', fontSize: 14, fontWeight: 800, lineHeight: 1.35, wordBreak: 'keep-all' },
  escapeChoiceBtn: { ...schoolButton('paper'), width: '100%', minHeight: 44, padding: '10px', fontSize: 16 },
  escapeToTitleBtn: { ...schoolButton('chalk'), width: '100%', minHeight: 44, padding: '9px 10px', fontSize: 15 },
  escapeRankingBtn: { ...schoolButton('chalk'), marginTop: 12, minHeight: 40, padding: '8px 14px', fontSize: 14 },
  escapeDetails: { marginTop: 12, color: uiPalette.mutedChalk, fontSize: 13 },
  escapeDetailsLabel: { cursor: 'pointer', padding: '8px', minHeight: 28 },
  questAcceptanceAction: {
    color: '#ffffff',
    fontFamily: uiType.family,
    fontSize: 'clamp(22px, 6.4cqw, 24px)',
    wordBreak: 'keep-all',
    overflowWrap: 'anywhere',
  },
  questReward: {
    flex: '0 0 auto',
    padding: '5px 8px',
    borderRadius: 6,
    background: '#4b3d1c',
    color: '#fff3d6',
    fontSize: 13,
    lineHeight: 1.2,
    whiteSpace: 'nowrap',
  },
  questStartAction: {
    display: 'block',
    padding: '9px 10px',
    borderLeft: '3px solid #e7c66d',
    background: 'rgba(255, 243, 214, 0.1)',
    color: '#fff3d6',
    fontFamily: "'Nanum Myeongjo', serif",
    fontSize: 15,
    fontWeight: 800,
    lineHeight: 1.35,
  },
  questItemPopup: {
    border: '2px solid #c9b98d',
    background: 'linear-gradient(180deg, #2f3440 0%, #181d28 100%)',
    color: '#fff3d6',
    boxShadow: '0 6px 0 rgba(4, 6, 10, 0.7), 0 0 0 4px rgba(255, 243, 214, 0.14)',
  },
  questItemPictureFrame: {
    flex: '0 0 62.4px',
    width: 62.4,
    height: 62.4,
    display: 'grid',
    placeItems: 'center',
    borderRadius: 13,
    background: 'linear-gradient(180deg, rgba(255,246,218,0.96), rgba(233,209,153,0.96))',
    boxShadow: 'inset 0 0 0 2.6px rgba(255,255,255,0.46), 0 2.6px 0 rgba(42,23,9,0.28)',
  },
  questItemPictureSvg: {
    display: 'block',
    filter: 'drop-shadow(0 1.3px 1.3px rgba(0,0,0,0.35))',
  },
  questItemToastText: {
    minWidth: 0,
    lineHeight: 1.24,
    fontSize: 23,
    gap: 3.9,
  },
  questPopupNextAction: {
    display: 'block',
    fontSize: 15,
    lineHeight: 1.32,
    fontFamily: "'Nanum Myeongjo', serif",
    fontWeight: 800,
    color: '#fff3d6',
  },
  questItemNextAction: { fontSize: 15.6, lineHeight: 1.25 },
  questDialogueCatcher: {
    alignItems: 'center',
    paddingBottom: 0,
  },
  questDialoguePopup: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    flexWrap: 'wrap',
    pointerEvents: 'auto',
    border: '2px solid #c9b98d',
    background: 'linear-gradient(180deg, #2f3440 0%, #181d28 100%)',
    color: '#fff3d6',
    boxShadow: '0 6px 0 rgba(4, 6, 10, 0.7), 0 0 0 4px rgba(255, 243, 214, 0.14)',
  },
  questDialogueGiverProfile: {
    flex: '0 0 clamp(44px, 12cqw, 76px)',
    width: 'clamp(44px, 12cqw, 76px)',
    height: 'clamp(56px, 18cqw, 76px)',
    objectFit: 'cover',
    borderRadius: 10,
    border: '2px solid #fff3d6',
    background: '#10141d',
  },
  questDialogueContent: {
    flex: '1 1 140px',
    minWidth: 0,
    display: 'grid',
    gap: 6,
    textAlign: 'left',
  },
  questDialogueName: {
    color: '#fff3d6',
    fontSize: 'clamp(12px, 3.4cqw, 14px)',
    fontWeight: uiType.weightHeavy,
    letterSpacing: '-0.01em',
    textShadow: 'none',
    WebkitTextStroke: '0 transparent',
  },
  questDialogueLine: {
    color: '#fff3d6',
    fontSize: 'clamp(12px, 3.5cqw, 13px)',
    fontWeight: 700,
    lineHeight: 1.34,
    wordBreak: 'keep-all',
    overflowWrap: 'anywhere',
    padding: '6px 8px',
    borderRadius: 8,
    background: 'rgba(255, 243, 214, 0.1)',
    textShadow: 'none',
    WebkitTextStroke: '0 transparent',
  },
  questDialogueDivider: {
    height: 1,
    margin: '1px 0 0',
    background: 'rgba(255, 243, 214, 0.24)',
  },
  questDialoguePrimary: {
    display: 'grid',
    gap: 3,
    textAlign: 'center',
  },
  questDialogueNotice: {
    display: 'block',
    fontSize: 'clamp(21px, 6cqw, 25px)',
    lineHeight: 1.16,
    textAlign: 'center',
    color: '#fff3d6',
    padding: '7px 9px',
    borderRadius: 10,
    background: 'rgba(255, 243, 214, 0.1)',
    boxShadow: 'inset 0 0 0 2px rgba(255, 243, 214, 0.2)',
    textShadow: 'none',
    WebkitTextStroke: '0 transparent',
  },
  questDialogueNextAction: {
    display: 'block',
    color: '#fff3d6',
    fontSize: 'clamp(16px, 4.6cqw, 19px)',
    lineHeight: 1.24,
    fontFamily: "'Nanum Myeongjo', serif",
    fontWeight: 800,
    textAlign: 'center',
    textShadow: 'none',
    WebkitTextStroke: '0 transparent',
  },
  questDialogueHint: {
    color: '#f4e4bd',
    fontSize: 10,
    fontWeight: 700,
    textAlign: 'center',
    opacity: 0.85,
    textShadow: 'none',
    WebkitTextStroke: '0 transparent',
  },
  questInventoryPanel: {
    ...schoolPanel('paper'),
    position: 'absolute',
    top: 66,
    left: 14,
    width: 'min(360px, calc(100% - 28px))',
    maxHeight: 'calc(100dvh - 84px)',
    overflowY: 'auto',
    boxSizing: 'border-box',
    padding: 16,
    pointerEvents: 'auto',
  },
  questPanelHeader: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    borderBottom: uiBorders.hairline,
    paddingBottom: 10,
  },
  questPanelTitle: { margin: 0, fontSize: 22, fontWeight: uiType.weightHeavy },
  questSummary: { marginTop: 3, color: '#5d554e', fontSize: 13, fontWeight: uiType.weightStrong },
  // 2026-12-22 UI 디버깅: 36×36은 터치 44px 기준 미달이었다.
  questCloseButton: {
    ...schoolButton('chalk'),
    minHeight: 44,
    width: 44,
    padding: 0,
    fontSize: 25,
    lineHeight: 1,
  },
  questEmpty: { margin: '26px 0 12px', textAlign: 'center', lineHeight: 1.6, fontSize: 14, fontWeight: uiType.weightStrong },
  questCardList: { display: 'grid', gap: 9, marginTop: 12 },
  questCard: { border: uiBorders.hairline, borderRadius: 8, padding: '10px 11px', background: uiPalette.paperLight },
  questCardTitle: { display: 'flex', gap: 6, alignItems: 'center', fontSize: 15, fontWeight: uiType.weightHeavy },
  questCompleteMark: { color: '#247a45', fontSize: 18 },
  questObjective: { margin: '6px 0 8px', fontSize: 13, lineHeight: 1.4 },
  questCardFooter: { display: 'flex', justifyContent: 'space-between', gap: 8, color: '#5d554e', fontSize: 12, fontWeight: uiType.weightStrong },
  questItemSection: { marginTop: 14, paddingTop: 11, borderTop: uiBorders.hairline },
  questItemHeading: { margin: '0 0 8px', fontSize: 15, fontWeight: uiType.weightHeavy },
  questItem: { display: 'flex', alignItems: 'center', gap: 8, padding: '7px 0' },
  bossPassiveSection: { marginTop: 14, paddingTop: 11, borderTop: uiBorders.hairline },
  bossPassiveGrid: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 7 },
  bossPassiveSlot: {
    minHeight: 76,
    boxSizing: 'border-box',
    border: '2px dashed #b8afa3',
    borderRadius: 8,
    background: '#eee9df',
    color: '#8b8378',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    padding: '5px 3px',
    textAlign: 'center',
  },
  bossPassiveSlotUnlocked: { border: '2px solid #b88419', background: '#fff3c4', color: '#412d06', boxShadow: 'inset 0 0 0 1px #fffbe6' },
  bossPassiveIcon: { fontSize: 24, lineHeight: 1 },
  bossPassiveName: { fontSize: 12, lineHeight: 1.1 },
  bossPassiveDescription: { fontSize: 9, lineHeight: 1.25, fontWeight: uiType.weightStrong },
  bossPassiveEmptyMark: { fontSize: 20, lineHeight: 1, opacity: 0.65 },
  quickRestartButton: {
    width: 40,
    height: 40,
    borderRadius: 8,
    border: uiBorders.strong,
    background: uiPalette.paper,
    color: uiPalette.ink,
    fontSize: 20,
    fontWeight: uiType.weightHeavy,
    lineHeight: '36px',
    textAlign: 'center',
    pointerEvents: 'auto',
    cursor: 'pointer',
    boxShadow: uiShadows.pressSmall,
  },
  iconBox: {
    position: 'relative', width: 62, height: 54, margin: '0 auto 10px',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  // 레벨업 카드: 이미 가진 무기의 카드에만 아이콘 우상단 작은 '보유중' 알약 (Terry 11-29).
  ownedBadge: {
    position: 'absolute', top: -4, right: -10, zIndex: 2,
    padding: '1px 4px', borderRadius: 999,
    background: '#1f6f3f', color: '#ffffff', border: '1px solid #ffffff',
    fontSize: 9, fontWeight: 800, lineHeight: '11px', letterSpacing: 0,
    whiteSpace: 'nowrap', pointerEvents: 'none', boxShadow: '0 1px 2px rgba(0,0,0,0.35)',
  },
  fallbackIconWrap: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
  },
  weaponIconImage: {
    width: 54,
    height: 54,
    objectFit: 'contain',
    display: 'block',
    filter: 'drop-shadow(0 2px 2px rgba(0,0,0,0.5))',
    userSelect: 'none',
  },
  pencilIcon: { position: 'relative', width: 46, height: 12, transform: 'rotate(-22deg)' },
  pencilLead: {
    position: 'absolute', left: 0, top: 1, width: 0, height: 0,
    borderTop: '5px solid transparent', borderBottom: '5px solid transparent', borderRight: '10px solid #1c1c22',
  },
  pencilBody: {
    position: 'absolute', left: 9, top: 1, width: 27, height: 10,
    background: '#ffcf24', border: '2px solid #111', boxSizing: 'border-box',
  },
  pencilEraser: {
    position: 'absolute', right: 0, top: 1, width: 10, height: 10,
    background: '#f05a78', border: '2px solid #111', boxSizing: 'border-box',
  },
  rulerIcon: {
    position: 'relative', width: 12, height: 46, background: '#f6dd59',
    border: '3px solid #111', borderRadius: 2, transform: 'rotate(-34deg)',
  },
  rulerEdge: {
    position: 'absolute', right: 1, top: 4, width: 2, height: 34, background: '#fff2a3',
  },
  rulerMarkA: {
    position: 'absolute', left: 0, top: 8, width: 8, height: 2, background: '#111',
  },
  rulerMarkB: {
    position: 'absolute', left: 0, top: 20, width: 6, height: 2, background: '#111',
  },
  rulerMarkC: {
    position: 'absolute', left: 0, top: 32, width: 8, height: 2, background: '#111',
  },
  boxCutterIcon: { position: 'relative', width: 42, height: 32, transform: 'rotate(-28deg)' },
  boxCutterBlade: {
    position: 'absolute', right: 0, top: 4,
    display: 'block', width: 20, height: 9,
    background: '#dce6ee', border: '2px solid #111', boxSizing: 'border-box',
  },
  boxCutterBody: {
    position: 'absolute', left: 0, top: 12,
    display: 'block', width: 32, height: 14,
    background: '#ffc928', border: '2px solid #111', borderRadius: 3, boxSizing: 'border-box',
  },
  boxCutterGrip: {
    position: 'absolute', left: 6, top: 16,
    display: 'block', width: 20, height: 4, background: '#2e3747',
  },
  flaskIcon: {
    position: 'relative', width: 34, height: 31, background: '#9be9ff',
    border: '3px solid #111', clipPath: 'polygon(38% 0, 62% 0, 62% 34%, 92% 100%, 8% 100%, 38% 34%)',
  },
  flaskNeck: {
    position: 'absolute', left: 13, top: 0, width: 8, height: 14, background: '#9be9ff',
  },
  flaskLiquid: {
    position: 'absolute', left: 5, right: 5, bottom: 4, height: 10, background: '#62e676',
  },
  tumblerIcon: {
    position: 'relative', width: 19, height: 42, background: '#ff7a3d',
    border: '3px solid #111', borderRadius: '7px 7px 9px 9px', transform: 'rotate(-24deg)',
  },
  tumblerCap: {
    position: 'absolute', left: -2, top: -6, width: 23, height: 8,
    background: '#f4f4f4', border: '3px solid #111', borderRadius: 5,
  },
  bellIcon: {
    width: 34, height: 30, background: '#ffd040', border: '3px solid #111',
    borderRadius: '50% 50% 8px 8px', position: 'relative', marginTop: 6,
  },
  bellKnob: {
    position: 'absolute', top: -9, left: '50%', transform: 'translateX(-50%)',
    width: 9, height: 9, background: '#ffd040', border: '3px solid #111', borderRadius: '50%',
    display: 'block',
  },
  bellClapper: {
    position: 'absolute', bottom: -8, left: '50%', transform: 'translateX(-50%)',
    width: 8, height: 8, background: '#111', borderRadius: '50%', display: 'block',
  },
  stunIcon: {
    position: 'relative', width: 22, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  stunBolt: {
    display: 'block', width: 22, height: 38,
    background: '#ffe65c', border: '2.5px solid #111',
    clipPath: 'polygon(65% 0%, 100% 0%, 38% 50%, 82% 50%, 8% 100%, 28% 52%, 0% 52%)',
  },
  speedIcon: {
    display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 5,
    width: 38, height: 38,
  },
  speedLine1: {
    display: 'block', width: 36, height: 5,
    background: '#8df0ff', border: '2px solid #111', borderRadius: 3,
  },
  speedLine2: {
    display: 'block', width: 26, height: 5, marginLeft: 10,
    background: '#8df0ff', border: '2px solid #111', borderRadius: 3,
  },
  speedLine3: {
    display: 'block', width: 16, height: 5, marginLeft: 20,
    background: '#8df0ff', border: '2px solid #111', borderRadius: 3,
  },
  healthIcon: {
    position: 'relative', width: 34, height: 34,
  },
  healthH: {
    position: 'absolute', top: '50%', left: 0, transform: 'translateY(-50%)',
    display: 'block', width: 34, height: 12,
    background: '#e03040', border: '2.5px solid #111', borderRadius: 2, boxSizing: 'border-box',
  },
  healthV: {
    position: 'absolute', left: '50%', top: 0, transform: 'translateX(-50%)',
    display: 'block', width: 12, height: 34,
    background: '#e03040', border: '2.5px solid #111', borderRadius: 2, boxSizing: 'border-box',
  },
  missileIcon: { position: 'relative', width: 36, height: 36 },
  missileBody: {
    position: 'absolute', left: '50%', top: '50%',
    transform: 'translate(-50%, -50%) rotate(-45deg)',
    display: 'block', width: 8, height: 22,
    background: '#8a90b8', border: '2px solid #111', borderRadius: 3, boxSizing: 'border-box',
  },
  missileNose: {
    position: 'absolute', left: '50%', top: 3,
    transform: 'translateX(-50%) rotate(-45deg)',
    display: 'block', width: 0, height: 0,
    borderLeft: '5px solid transparent', borderRight: '5px solid transparent',
    borderBottom: '9px solid #d0d8f0',
  },
  missileFlame: {
    position: 'absolute', left: '50%', bottom: 3,
    transform: 'translateX(-50%) rotate(-45deg)',
    display: 'block', width: 0, height: 0,
    borderLeft: '4px solid transparent', borderRight: '4px solid transparent',
    borderTop: '8px solid #ff7020',
  },
  starlinkIcon: { position: 'relative', width: 36, height: 36 },
  starlinkBolt: {
    position: 'absolute', left: '50%', top: 2,
    transform: 'translateX(-50%)',
    display: 'block', width: 5, height: 28,
    background: 'linear-gradient(to bottom, #88eeff 0%, #ffffff 40%, #44aaff 100%)',
    border: '1.5px solid #111',
    borderRadius: 2, boxSizing: 'border-box',
    boxShadow: '0 0 5px #44eeff',
  },
  starlinkRingA: {
    position: 'absolute', left: '50%', bottom: 5,
    transform: 'translateX(-50%)',
    display: 'block', width: 18, height: 18,
    borderRadius: '50%',
    border: '2px solid #44eeff',
    opacity: 0.7,
    boxSizing: 'border-box',
  },
  starlinkRingB: {
    position: 'absolute', left: '50%', bottom: 2,
    transform: 'translateX(-50%)',
    display: 'block', width: 28, height: 28,
    borderRadius: '50%',
    border: '1.5px solid #226688',
    opacity: 0.45,
    boxSizing: 'border-box',
  },
  // ── compassBlade icon (회전 칼날) ──
  compassBladeIcon: { position: 'relative', width: 36, height: 36 },
  compassBladeBlade: {
    position: 'absolute', left: '50%', top: '50%',
    transform: 'translate(-50%, -50%) rotate(35deg)',
    display: 'block', width: 28, height: 5,
    background: 'linear-gradient(to right, #b7c0c7 0%, #f0f3f5 50%, #b7c0c7 100%)',
    border: '1.5px solid #111',
    borderRadius: 2, boxSizing: 'border-box',
  },
  compassBladeHandle: {
    position: 'absolute', left: '50%', top: '50%',
    transform: 'translate(-50%, -50%) rotate(35deg) translateX(-9px)',
    display: 'block', width: 7, height: 7,
    background: '#71353f',
    border: '1.5px solid #111',
    borderRadius: 2, boxSizing: 'border-box',
  },
  // ── umbrella icon (우산 방어막) ──
  umbrellaIcon: { position: 'relative', width: 36, height: 36 },
  umbrellaCanopy: {
    position: 'absolute', left: 4, top: 5,
    display: 'block', width: 28, height: 14,
    background: '#351740',
    borderRadius: '50% 50% 0 0 / 100% 100% 0 0',
    border: '1.5px solid #111',
    boxSizing: 'border-box',
  },
  umbrellaHandle: {
    position: 'absolute', left: '50%', top: 18,
    transform: 'translateX(-50%)',
    display: 'block', width: 3, height: 14,
    background: '#4b2933',
    border: '1.5px solid #111',
    borderRadius: '0 0 4px 4px',
    boxSizing: 'border-box',
  },
  // ── newly-unlocked weapon alert (gameover/cleared modal) ──
  newlyUnlocked: {
    marginBottom: 14,
    padding: '10px 12px',
    background: 'rgba(247, 209, 126, 0.16)',
    border: `1.5px solid ${uiPalette.reward}`,
    borderRadius: 8,
    textAlign: 'center',
  },
  newlyUnlockedLabel: {
    display: 'block',
    color: uiPalette.reward,
    fontSize: 13,
    fontWeight: 700,
    marginBottom: 6,
  },
  newlyUnlockedItem: {
    color: uiPalette.paperLight,
    fontSize: 14,
    fontWeight: 800,
    margin: '2px 0',
  },
  newlyUnlockedHint: {
    color: uiPalette.mutedChalk,
    fontSize: 11,
    marginTop: 6,
  },
  weaponEncyclopediaBtn: {
    ...schoolButton('paper'),
    minHeight: 34,
    marginTop: 8,
    padding: '6px 10px',
    fontSize: 12,
  },
  // ── eraser icon (지우개 폭탄) ──
  eraserIcon: { position: 'relative', width: 36, height: 36 },
  eraserBody: {
    position: 'absolute', left: 3, top: 11,
    display: 'block', width: 30, height: 14,
    background: '#cea19d',
    border: '1.5px solid #111',
    borderRadius: 3, boxSizing: 'border-box',
  },
  eraserBand: {
    position: 'absolute', left: 3, top: 16,
    display: 'block', width: 30, height: 4,
    background: '#4f1b30',
    boxSizing: 'border-box',
  },
  choiceLabel: {
    fontSize: 13,
    fontWeight: uiType.weightHeavy,
    marginBottom: 2,
    lineHeight: 1.15,
    wordBreak: 'keep-all',
    overflowWrap: 'anywhere',
  },
  choiceDesc: {
    fontSize: 11,
    color: '#493f4d',
    lineHeight: 1.28,
    fontWeight: 700,
    wordBreak: 'keep-all',
    overflowWrap: 'anywhere',
  },
  restartBtn: {
    ...schoolButton('primary'),
    fontSize: 16,
    padding: '12px 32px',
  },
  matildaBtn: {
    width: 40,
    height: 40,
    borderRadius: 8,
    border: uiBorders.strong,
    background: `linear-gradient(180deg, #ffe066 0%, ${uiPalette.reward} 100%)`,
    color: uiPalette.ink,
    fontSize: 18,
    fontWeight: uiType.weightHeavy,
    lineHeight: '36px',
    textAlign: 'center',
    pointerEvents: 'auto',
    cursor: 'pointer',
    boxShadow: uiShadows.pressSmall,
  },
  weaponCheatToggleBtn: {
    width: 40,
    height: 40,
    borderRadius: 8,
    border: uiBorders.strong,
    background: uiPalette.paper,
    color: uiPalette.ink,
    fontSize: 18,
    fontWeight: uiType.weightHeavy,
    lineHeight: '36px',
    textAlign: 'center',
    pointerEvents: 'auto',
    cursor: 'pointer',
    boxShadow: uiShadows.pressSmall,
  },
  coinJingleCheatBtn: {
    minWidth: 92,
    height: 40,
    padding: '0 12px',
    borderRadius: 8,
    border: uiBorders.strong,
    background: `linear-gradient(180deg, #ffe066 0%, ${uiPalette.reward} 100%)`,
    color: uiPalette.ink,
    fontSize: 14,
    fontWeight: uiType.weightHeavy,
    lineHeight: '36px',
    textAlign: 'center',
    pointerEvents: 'auto',
    cursor: 'pointer',
    boxShadow: uiShadows.pressSmall,
    whiteSpace: 'nowrap',
  },
  weaponCheatPanel: {
    position: 'absolute',
    top: 62,
    left: 14,
    width: 302,
    maxHeight: '64vh',
    padding: 10,
    overflowY: 'auto',
    background: 'rgba(30, 24, 38, 0.96)',
    border: uiBorders.strong,
    borderRadius: 8,
    boxShadow: uiShadows.press,
    pointerEvents: 'auto',
    zIndex: 20,
  },
  weaponCheatTitle: {
    color: uiPalette.paperLight,
    fontSize: 14,
    fontWeight: uiType.weightHeavy,
    marginBottom: 8,
    textAlign: 'center',
  },
  weaponCheatGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gap: 8,
  },
  weaponCheatItem: {
    ...schoolButton('paper'),
    minWidth: 0,
    minHeight: 96,
    padding: '7px 4px',
    color: uiPalette.ink,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 2,
    cursor: 'pointer',
  },
  weaponCheatLabel: {
    fontSize: 10,
    fontWeight: uiType.weightHeavy,
    lineHeight: 1.15,
    wordBreak: 'keep-all',
    overflowWrap: 'anywhere',
  },
  nextStageBtn: {
    ...schoolButton('primary'),
    fontSize: 18,
    padding: '14px 34px',
    minWidth: 190,
  },
  titleBtn: {
    ...schoolButton('chalk'),
    fontSize: 15,
    padding: '11px 20px',
    boxShadow: uiShadows.pressSmall,
  },
  // 로비 버튼 바로 밑의 "타이틀로 돌아가기": 같은 칠판 버튼 계열, 한 단계 낮은 무게(글자·높이만 줄임, 터치 44px 유지).
  toTitleBtn: {
    minHeight: 44,
    fontSize: 14,
    padding: '9px 16px',
    color: uiPalette.mutedChalk,
  },
  rankingBtn: {
    ...schoolButton('paper'),
    fontSize: 15,
    padding: '11px 20px',
    boxShadow: uiShadows.pressSmall,
  },
  shopBtn: {
    ...schoolButton('reward'),
    fontSize: 16,
    padding: '12px 22px',
  },
  modalButtons: {
    display: 'flex', gap: 10, justifyContent: 'center', alignItems: 'center',
    flexWrap: 'wrap',
  },
  resultButtons: {
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  // 결과창 세로 단추 묶음(같은 폭). 2026-12-22 UI 디버깅: 좌우 여백 22px에서는 일본어 「コインショップ」(7자)가
  // 「コインショ/ップ」로 낱말 중간에서 두 줄로 꺾였다 → 좌우 여백만 줄여 같은 136px 안에 한 줄로 넣는다.
  resultActionBtn: {
    width: 136,
    paddingLeft: 6,
    paddingRight: 6,
    textAlign: 'center',
    whiteSpace: 'nowrap',
  },
  resultDevTools: {
    position: 'absolute',
    top: 72,
    right: 12,
    pointerEvents: 'auto',
  },
  devCopyBtn: {
    ...schoolButton('chalk'),
    fontSize: 12,
    padding: '8px 12px',
    boxShadow: uiShadows.pressSmall,
  },
  nextUnlock: {
    background: 'rgba(24,55,47,0.52)',
    border: `1.5px dashed ${uiPalette.reward}`,
    borderRadius: 10,
    padding: '12px 16px',
    marginBottom: 20,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 8,
  },
  nextUnlockLabel: {
    color: uiPalette.reward,
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  nextUnlockBody: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
  },
  nextUnlockSilhouette: {
    filter: 'brightness(0.15) contrast(2)',
    opacity: 0.85,
  },
  nextUnlockText: {
    textAlign: 'left',
  },
  nextUnlockName: {
    color: uiPalette.paperLight,
    fontSize: 16,
    fontWeight: 700,
    letterSpacing: 2,
  },
  nextUnlockHint: {
    color: uiPalette.mutedChalk,
    fontSize: 12,
    marginTop: 2,
  },
  // ── 쓰러진 학생 대화창 ──
  dialogueCatcher: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingTop: 0,
    paddingLeft: 12,
    paddingRight: 12,
    paddingBottom: 'max(env(safe-area-inset-bottom), 20px)',
    pointerEvents: 'auto',
    cursor: 'pointer',
    zIndex: 30,
  },
  dialogueCatcherRaised: {
    alignItems: 'flex-start',
    paddingTop: `calc(${HUD_SAFE_TOP} + ${HUD_HEADER_HEIGHT_PX + 9}px)`,
  },
  dialogueBox: {
    ...schoolPanel('dark'),
    width: '100%',
    maxWidth: 460,
    boxSizing: 'border-box',
    padding: '12px 14px',
    display: 'flex',
    alignItems: 'stretch',
    gap: 12,
    animation: 'studentDialoguePop 150ms ease-out',
    transformOrigin: 'center bottom',
  },
  dialoguePortraitFrame: {
    flexShrink: 0,
    width: 72,
    height: 72,
    borderRadius: 8,
    border: uiBorders.strong,
    background: 'rgba(24,55,47,0.92)',
    boxShadow: uiShadows.pressSmall,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    alignSelf: 'center',
  },
  dialoguePortrait: {
    width: '100%',
    height: '100%',
    objectFit: 'contain',
    display: 'block',
    userSelect: 'none',
    filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.5))',
  },
  dialogueTextCol: {
    flex: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    gap: 5,
  },
  dialogueName: {
    color: uiPalette.reward,
    fontSize: 13,
    fontWeight: uiType.weightHeavy,
    textShadow: `0 2px 0 ${uiPalette.ink}`,
  },
  dialogueLine: {
    color: uiPalette.paperLight,
    fontSize: 15,
    fontWeight: 800,
    lineHeight: 1.4,
    wordBreak: 'keep-all',
    overflowWrap: 'anywhere',
  },
  dialogueReward: {
    color: uiPalette.reward,
    fontSize: 12,
    fontWeight: uiType.weightHeavy,
  },
  dialogueHint: {
    color: uiPalette.mutedChalk,
    fontSize: 11,
    fontWeight: 700,
    marginTop: 2,
    opacity: 0.85,
  },
  // 인트로 전용 — 전체화면 딤 백드롭 + 중앙 정렬 내레이션 박스. 게임 화면을 확실히 가린다.
  introCatcher: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '0 16px',
    background: 'rgba(6,10,14,0.82)',
    pointerEvents: 'auto',
    cursor: 'pointer',
    zIndex: 40,
  },
  // 탈출 결과창(escapeOverlay zIndex 50) 위에 뜨는 컷(1부 엔딩·니쿠오). introCatcher(40)를 그대로 쓰면 결과창 뒤에 깔린다.
  clearCutCatcher: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '0 16px',
    background: 'rgba(6,10,14,0.82)',
    pointerEvents: 'auto',
    cursor: 'pointer',
    zIndex: 60,
  },
  introSkipButton: {
    position: 'absolute',
    top: 'var(--hud-safe-top)', '--hud-safe-top': 'max(14px, env(safe-area-inset-top, 0px))',
    right: 'var(--hud-safe-right)', '--hud-safe-right': 'max(14px, env(safe-area-inset-right, 0px))',
    minWidth: 72,
    minHeight: 44,
    padding: '0 16px',
    border: '1px solid #c9b98d',
    borderRadius: 8,
    background: '#181d28',
    color: '#f4e4bd',
    fontSize: 14,
    fontWeight: 800,
    cursor: 'pointer',
    touchAction: 'manipulation',
  },
  introBox: {
    ...schoolPanel('dark'),
    width: '100%',
    maxWidth: 460,
    boxSizing: 'border-box',
    padding: '18px 20px',
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    textAlign: 'center',
    animation: 'studentDialoguePop 150ms ease-out',
    transformOrigin: 'center',
  },
  // 로자리 인트로 프로필: 1.3배 확대. 원본 144px 기준 얼굴 중심은 약 (95, 90)인데, 1.3배에서 도달 가능한 최대
  // 중심은 ≈ (88.6, 88.6)/144(원점 우하단 100% 100%)라 그 지점으로 얼굴에 가장 가깝게 맞춘다 — 마틸다 대화창 스타일은 그대로.
  introPortraitFrame: {
    flex: '0 0 96px',
    width: 96,
    height: 96,
    borderRadius: 10,
    border: '3px solid #211404',
    background: 'linear-gradient(180deg, #352044, #15101f)',
    boxShadow: 'inset 0 0 0 2px rgba(255,255,255,0.16), 0 4px 0 rgba(0,0,0,0.45)',
    overflow: 'hidden',
  },
  introPortrait: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    objectPosition: 'center',
    transform: 'scale(1.3)',
    transformOrigin: '100% 100%',
    display: 'block',
    userSelect: 'none',
  },
  // 좁은 컬럼(가로 844x390의 219px 등)에서는 대사가 초상 아래로 내려가 글자 단위 줄바꿈을 막는다.
  introRow: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    textAlign: 'left',
  },
  introLine: {
    flex: '1 1 140px',
    minWidth: 0,
  },
}

// 니쿠오 컷(NikuoCut.jsx)이 Stage 1 시작 로자리 대사와 똑같은 UI를 쓰도록 스테이지 인트로 스타일을 그대로 넘긴다.
export const nikuoCutDialogueStyles = Object.freeze({
  catcher: styles.clearCutCatcher,
  skipButton: styles.introSkipButton,
  box: styles.introBox,
  row: styles.introRow,
  portraitFrame: styles.introPortraitFrame,
  portrait: styles.introPortrait,
  line: { ...styles.dialogueLine, ...styles.introLine },
  hint: styles.dialogueHint,
})
