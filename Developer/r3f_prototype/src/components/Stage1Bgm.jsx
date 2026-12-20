import { useEffect } from 'react'
import { acquireStreamingBgm } from '../lib/streamingBgm.js'
import { useGameStore } from '../store/useGameStore.js'
import { findStageIdWithClearBonusRound, getStageClearBonusRound } from '../lib/stageConfig.js'

// Owner attachments are already hosted byte-for-byte on Cloudflare R2/CDN.
// The legacy component name is retained to keep the existing gameplay mount unchanged.
// Stream without bundling or transcoding either attachment.
export const STAGE1_BGM_URL = 'https://music.escapezombie.com/zombie_3rd.mp3'
export const STAGE2_BGM_URL = 'https://music.escapezombie.com/zombie_2nd.mp3'
// 2026-11-08 soundmini: Stage 5·6 전용 곡(이미 CDN에 있고 배정되지 않았던 두 곡). 두 스테이지가
// 같은 곡을 쓰지 않는다(P_plan). 둘 다 ~103 BPM·C장조·RMS -19.6dBFS로 1·2스테이지 곡과 같은
// 음량대라 전환 브리지에서 볼륨이 튀지 않는다. 길이 227s / 214s라 루프 반복감도 1·2스테이지(180s)보다 덜하다.
export const STAGE5_BGM_URL = 'https://music.escapezombie.com/candy_boy.mp3'
export const STAGE6_BGM_URL = 'https://music.escapezombie.com/candy_girl.mp3'
// 2026-12-01 soundmini: Stage 7 「학교 앞 마을」 전용 곡. 자체 절차 합성(scripts/generate_stage7_bgm.mjs, 외부 음원 없음),
// 104 BPM·C장조·40마디 92.3초 이음매 없는 루프, MP3 96kbps 스테레오 1.1MB, 약 -16.5 LUFS(1·2·5·6 곡 약 -16 LUFS).
// R2 버킷 업로드는 배포라 하지 않았다 — 게임 사이트(public/music/)에서 같은 출처로 스트리밍한다.
export const STAGE7_BGM_URL = '/music/stage7_village.mp3'
// 2026-12-05 soundmini: Stage 8 「새싹 상점가」 전용 곡(기획 Planner/stage8_market_street_plan_20261205.md §10). 스7과 같은
// 방식의 자체 절차 합성(scripts/generate_stage8_bgm.mjs), 108 BPM·F장조·40마디 88.9초 이음매 없는 루프, MP3 96kbps 1.07MB,
// -16.4 LUFS. 그전에는 짝수 공용곡 zombie_2nd가 나왔다. 상점 카드(pauseSource 'shop')·세일·셔터·보스 동안에도 이 곡 하나가 계속 돈다.
export const STAGE8_BGM_URL = '/music/stage8_market.mp3'
const STAGE_BGM_URLS = Object.freeze({
  stage1: STAGE1_BGM_URL,
  stage2: STAGE2_BGM_URL,
  stage5: STAGE5_BGM_URL,
  stage6: STAGE6_BGM_URL,
  stage7: STAGE7_BGM_URL,
  stage8: STAGE8_BGM_URL,
})

// Stages without an assigned track (3, 4, 9+) are never silent: odd stages reuse
// zombie_3rd, even stages zombie_2nd.
export function getStageBgmUrl(stageId) {
  if (Object.hasOwn(STAGE_BGM_URLS, stageId)) return STAGE_BGM_URLS[stageId]
  const match = /^stage(\d+)$/.exec(String(stageId ?? ''))
  if (!match) return undefined
  return Number(match[1]) % 2 === 1 ? STAGE1_BGM_URL : STAGE2_BGM_URL
}

// 2026-12-12 soundmini: bus rampage (Stage 8 clear → village-bus driver → 45 s round on the Stage 7 village board).
// From boarding until the player leaves gameplay the store's `busRampage` is non-null (it stays, with done: true,
// behind the result screen) and the music is the board stage's song; `currentStageId` stays 'stage8' the whole time.
// 2026-12-20 (일반성): the bonus round and its board come from the stage data (`clearBonusRound` in lib/expansionContent.js,
// read through lib/stageConfig.js) — the same field lib/busRampage.js reads. No stage id is written here.
export const BUS_RAMPAGE_BGM_STAGE_ID = getStageClearBonusRound(findStageIdWithClearBonusRound('busRampage'))?.boardStageId ?? null

// The one place that decides which stage's track the gameplay screen plays.
export function getEffectiveBgmStageId(stageId, busRampage) {
  if (busRampage == null) return stageId
  return getStageClearBonusRound(stageId)?.boardStageId ?? BUS_RAMPAGE_BGM_STAGE_ID ?? stageId
}

// 2026-12-20 soundmini: every track a run on `stageId` can switch to, for the stage-entry preload (lib/bgmPrefetch.js).
// Boss, exit-open, shop, sale, shutter, dialogue and level-up never change the track (one song per stage visit, above);
// the only in-run switch is a clear bonus round declared in the stage data (`clearBonusRound`, today the Stage 8 bus
// round). The Sltera racer (after Stage 3) is a separate iframe with its own audio while every game track is held
// (setStreamingBgmSuspended), so it adds no game track here.
export function getStageRunBgmUrls(stageId) {
  const urls = [getStageBgmUrl(getEffectiveBgmStageId(stageId, null))]
  if (getStageClearBonusRound(stageId)) urls.push(getStageBgmUrl(getEffectiveBgmStageId(stageId, true)))
  return [...new Set(urls.filter(Boolean))]
}

// Owner rule (2026-10-27): stage music never stops for the story intro, NPC
// dialogue, quest inventory, the pause menu, level-up or the results screen.
// The track is held for the whole stage visit, so `phase` is intentionally not
// read here; only a hidden tab silences it (inside streamingBgm).
// Track switch (bus rampage on/off) = this effect releases the old URL and acquires the new one in the same commit.
// streamingBgm keeps the old track playing as a bridge until the new one fires 'playing' (cap BRIDGE_MAX_MS), so
// there is no silent gap; the old track is not restarted, it simply hands over.
export default function Stage1Bgm({ stageId, gameKey }) {
  const busRampageActive = useGameStore((state) => state.busRampage != null)
  const bgmUrl = getStageBgmUrl(getEffectiveBgmStageId(stageId, busRampageActive ? true : null))

  // 판 도중 바뀔 곡(데이터 clearBonusRound의 보드 곡)은 스테이지 진입 때 소리 없이(active false) 붙잡아 둔다: 오디오 요소가 진입
  // 로딩 화면 뒤에서 파일을 열어 두고, 바뀌는 순간에는 재생만 한다(2026-12-21 쓸기: 스8 탑니다 순간 stage7_village.mp3 요청).
  // 시작 곡은 붙잡지 않는다. 이전 곡이 다리로 도는 중에 붙잡아도 다리는 이어진다(streamingBgm hold — 비활성 holder는 다리를 끊지 않는다).
  // 이 효과가 시작 곡 효과보다 먼저 돈다: 그래서 시작 곡이 마지막으로 만든 오디오 요소다.
  useEffect(() => {
    const entryUrl = getStageBgmUrl(getEffectiveBgmStageId(stageId, null))
    const handles = []
    for (const url of getStageRunBgmUrls(stageId)) {
      if (url === entryUrl) continue
      try { handles.push(acquireStreamingBgm(url, { volume: 0.5, active: false })) } catch { /* 바뀔 때 예전처럼 연다 */ }
    }
    return () => { for (const handle of handles) handle.release() }
  }, [stageId, gameKey])

  useEffect(() => {
    if (!bgmUrl) return undefined
    let handle
    try {
      handle = acquireStreamingBgm(bgmUrl, { volume: 0.5 })
    } catch {
      return undefined
    }
    return () => handle.release()
  }, [bgmUrl, gameKey])

  return null
}
