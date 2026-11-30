// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { statSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Stage1Bgm, { getStageBgmUrl, STAGE1_BGM_URL, STAGE2_BGM_URL, STAGE5_BGM_URL, STAGE6_BGM_URL, STAGE7_BGM_URL } from './Stage1Bgm.jsx'
import { STAGE_CONFIGS } from '../lib/stageConfig.js'
import { installFakeAudio, setVisibility } from '../lib/fakeStreamingAudio.testUtil.js'

let fake, root, container, props
function render(next = {}) {
  props = { ...props, ...next }
  if (!root) {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  }
  act(() => root.render(<Stage1Bgm {...props} />))
  return fake.instances.at(-1)
}
beforeEach(() => {
  vi.useFakeTimers()
  props = { stageId: 'stage1', phase: 'playing', gameKey: 1 }
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
  fake = installFakeAudio()
})
afterEach(() => {
  if (root) act(() => root.unmount())
  root = null
  container?.remove()
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('stage gameplay CDN BGM', () => {
  it('streams zombie_3rd for Stage1 and zombie_2nd for Stage2 as native loops', () => {
    expect(render()).toMatchObject({ src: 'https://music.escapezombie.com/zombie_3rd.mp3', loop: true, volume: 0.5, paused: false })
    const second = render({ stageId: 'stage2' })
    vi.runOnlyPendingTimers()
    expect(second).toMatchObject({ src: 'https://music.escapezombie.com/zombie_2nd.mp3', paused: false })
    expect(fake.instances[0].paused).toBe(true)
  })

  it('assigns Stage 5 candy_boy and Stage 6 candy_girl, never sharing one track', () => {
    expect(getStageBgmUrl('stage5')).toBe('https://music.escapezombie.com/candy_boy.mp3')
    expect(getStageBgmUrl('stage6')).toBe('https://music.escapezombie.com/candy_girl.mp3')
    expect(STAGE5_BGM_URL).not.toBe(STAGE6_BGM_URL)
    for (const url of [STAGE5_BGM_URL, STAGE6_BGM_URL]) {
      expect([STAGE1_BGM_URL, STAGE2_BGM_URL]).not.toContain(url)
    }
  })

  it('hands over from Stage 5 to Stage 6 without a silent gap', () => {
    const stage5 = render({ stageId: 'stage5' })
    expect(stage5).toMatchObject({ src: STAGE5_BGM_URL, loop: true, paused: false })
    const stage6 = render({ stageId: 'stage6', gameKey: 2 })
    expect(stage6).toMatchObject({ src: STAGE6_BGM_URL, loop: true, paused: false })
  })

  it('never leaves a stage silent: unassigned stages fall back to zombie_3rd (odd) / zombie_2nd (even)', () => {
    for (let n = 1; n <= 10; n += 1) {
      if (n === 5 || n === 6 || n === 7) continue
      expect(getStageBgmUrl(`stage${n}`)).toBe(n % 2 ? STAGE1_BGM_URL : STAGE2_BGM_URL)
    }
    expect(getStageBgmUrl('unknown')).toBeUndefined()
    expect(render({ stageId: 'stage3' })).toMatchObject({ src: STAGE1_BGM_URL, paused: false })
    expect(render({ stageId: 'stage4' })).toMatchObject({ src: STAGE2_BGM_URL, paused: false })
  })

  it('every stage in the stage config has a track', () => {
    // CDN 곡, 또는 Stage 7처럼 게임 사이트 public/music/에서 같은 출처로 나가는 자체 곡.
    for (const stageId of Object.keys(STAGE_CONFIGS)) expect(getStageBgmUrl(stageId)).toMatch(/^(https:\/\/music\.escapezombie\.com\/|\/music\/)/)
  })

  // 2026-12-01 soundmini: Stage 7 「학교 앞 마을」은 홀수 공용곡(zombie_3rd)이 아니라 전용 곡을 쓴다.
  it('maps Stage 7 to its own village track, shared with no other stage', () => {
    expect(getStageBgmUrl('stage7')).toBe('/music/stage7_village.mp3')
    expect(STAGE7_BGM_URL).not.toBe(STAGE1_BGM_URL)
    for (const stageId of Object.keys(STAGE_CONFIGS)) {
      if (stageId !== 'stage7') expect(getStageBgmUrl(stageId), stageId).not.toBe(STAGE7_BGM_URL)
    }
    // 파일이 실제로 있고 저용량 예산(1.5MB) 안이다.
    const size = statSync(resolve(process.cwd(), 'public/music/stage7_village.mp3')).size
    expect(size).toBeGreaterThan(500 * 1024)
    expect(size).toBeLessThanOrEqual(1.5 * 1024 * 1024)
  })

  it('hands over from Stage 6 to Stage 7 without a silent gap', () => {
    const stage6 = render({ stageId: 'stage6' })
    expect(stage6).toMatchObject({ src: STAGE6_BGM_URL, loop: true, paused: false })
    const stage7 = render({ stageId: 'stage7', gameKey: 2 })
    expect(stage7).toMatchObject({ src: STAGE7_BGM_URL, loop: true, paused: false })
  })

  it('keeps playing through level-up card picks', () => {
    const audio = render()
    render({ phase: 'levelup' })
    render({ phase: 'playing' })
    expect(audio.pause).not.toHaveBeenCalled()
    expect(fake.instances).toHaveLength(1)
  })

  it('keeps the same stream playing through every paused phase (menu, dialogue, story)', () => {
    const audio = render()
    audio.currentTime = 20
    render({ phase: 'paused' })
    render({ phase: 'playing' })
    expect(audio.pause).not.toHaveBeenCalled()
    expect(audio.currentTime).toBe(20)
    expect(fake.instances).toHaveLength(1)
  })

  it('starts immediately when mounted paused (first-play story intro)', () => {
    const audio = render({ phase: 'paused' })
    expect(audio.play).toHaveBeenCalled()
    expect(audio.paused).toBe(false)
  })

  it('pauses when the tab is hidden and resumes when visible', () => {
    const audio = render()
    setVisibility('hidden')
    expect(audio.paused).toBe(true)
    setVisibility('visible')
    expect(audio.paused).toBe(false)
  })

  it('keeps playing through game over and continues the same stream on retry', () => {
    const audio = render()
    audio.currentTime = 50
    render({ phase: 'gameover' })
    vi.runOnlyPendingTimers()
    expect(audio.pause).not.toHaveBeenCalled()
    const next = render({ phase: 'playing', gameKey: 2 })
    vi.runOnlyPendingTimers()
    expect(next).toBe(audio)
    expect(audio.paused).toBe(false)
    expect(audio.currentTime).toBe(50)
  })
})
