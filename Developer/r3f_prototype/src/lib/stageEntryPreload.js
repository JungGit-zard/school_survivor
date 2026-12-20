import { useLoader } from '@react-three/fiber'
import * as THREE from 'three'
import spawnSmokeUrl from '../assets/effects/spawn_smoke_puff.webp'
import { STAGE_CONFIGS, getStageClearBonusRound } from './stageConfig.js'
import { EXPANSION_STAGE_VISUALS } from './expansionVisuals.js'

// 스테이지 진입 때 받아 둘 보드 파일 — 스테이지 데이터에서만 읽는다(2026-12-21 Terry 일반성 규칙: 손으로 쓴 스테이지 표 없음).
//  - 그 스테이지 보드 파일: 스테이지 데이터의 entryAssets { textures, models }
//      스1~5 = lib/stageConfig.js STAGE_CONFIGS[id].entryAssets, 스6~10 = lib/expansionVisuals.js EXPANSION_STAGE_VISUALS[id].entryAssets
//  - 클리어 뒤 보너스 판이 다른 보드에서 돌면(데이터 clearBonusRound.boardStageId — 스8 버스 판 = 스7 마을) 그 보드 파일도
//  - 판마다 쓰는 파일(모든 스테이지가 좀비를 낸다): 스폰 연기
// 데이터가 없는 스테이지는 다른 스테이지 목록으로 돌리지 않는다(예전에는 스1 목록으로 조용히 돌렸다) — 감시 테스트
// (lib/stageEntryAssets.coverage.test.jsx)가 모든 스테이지에 데이터가 있는지, 환경이 실제로 읽는 주소가 전부 목록에 있는지 본다.
// 보스 얼굴은 절차적 셰이더(BossProceduralFace.jsx)라 얼굴 그림이 없다.
export const STAGE_ENTRY_RUN_TEXTURE_URLS = Object.freeze([spawnSmokeUrl])

const EMPTY = Object.freeze([])
const list = (value) => (Array.isArray(value) ? value.filter((url) => typeof url === 'string' && url) : EMPTY)

/** 스테이지 데이터의 보드 파일 선언. 없으면 null(감시 테스트가 잡는다). */
export function getStageEntryAssets(stageId) {
  const fromConfig = Object.hasOwn(STAGE_CONFIGS, stageId ?? '') ? STAGE_CONFIGS[stageId]?.entryAssets : null
  const declared = fromConfig ?? (Object.hasOwn(EXPANSION_STAGE_VISUALS, stageId ?? '') ? EXPANSION_STAGE_VISUALS[stageId]?.entryAssets : null)
  return declared ? Object.freeze({ textures: list(declared.textures), models: list(declared.models) }) : null
}

// 그 판에 그려지는 보드들: 자기 보드 + 보너스 판 보드(있으면).
function runBoardAssets(stageId) {
  const boards = [stageId]
  let bonusBoard = null
  try { bonusBoard = getStageClearBonusRound(stageId)?.boardStageId ?? null } catch { /* 보너스 판 없음 */ }
  if (bonusBoard && bonusBoard !== stageId) boards.push(bonusBoard)
  return boards.map(getStageEntryAssets).filter(Boolean)
}

/** 그 스테이지 진입이 받는 텍스처(보드 + 보너스 판 보드 + 판 공통). */
export function getStageEntryTextureUrls(stageId) {
  return Object.freeze([...new Set([...runBoardAssets(stageId).flatMap((assets) => assets.textures), ...STAGE_ENTRY_RUN_TEXTURE_URLS])])
}

/** 그 스테이지 진입이 받는 모델(GLB, 보드 + 보너스 판 보드). */
export function getStageEntryModelUrls(stageId) {
  return Object.freeze([...new Set(runBoardAssets(stageId).flatMap((assets) => assets.models))])
}

// 로비(스테이지 카드 누름·가리킴)에서 미리 받기 시작한다 — 네트워크·캐시 데우기만. GPU 업로드는 진짜 게임 Canvas 하나에서 한다
// (두 번째 WebGL 문맥으로 미리 그리는 쓸모없는 방식 금지). 모델은 HTTP 캐시만 데운다(파싱은 게임 청크의 로더가 진입 로딩에서 한다).
const warmedModels = new Set()
export function preloadStageEntryAssets(stageId) {
  if (typeof document === 'undefined' || import.meta.env?.MODE === 'test') return
  const urls = getStageEntryTextureUrls(stageId)
  for (let index = 0; index < urls.length; index += 1) {
    try {
      useLoader.preload(THREE.TextureLoader, urls[index])
    } catch {
      // A failed opportunistic warm-up must not block stage entry; the same
      // loader cache retries from the real Canvas mount.
    }
  }
  if (typeof fetch !== 'function') return
  for (const url of getStageEntryModelUrls(stageId)) {
    if (warmedModels.has(url)) continue
    warmedModels.add(url)
    try { fetch(url).then((response) => response.arrayBuffer()).catch(() => { warmedModels.delete(url) }) } catch { warmedModels.delete(url) }
  }
}
