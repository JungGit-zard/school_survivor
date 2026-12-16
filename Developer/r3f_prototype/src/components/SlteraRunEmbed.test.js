// 본게임에 실린 레이서(public/minigame/sltera-run): Terry 11-22 — 3스테이지 뒤 탑승 레이스는 선택지 없이 무조건 체육관→식당 한 판.
// 그리고 종료 메시지가 처치 수를 실어 보내야 랭킹 보너스가 붙는다(빠지면 늘 0점).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { patchRacerHtml } from '../../scripts/sync-sltera-run.mjs'

const html = readFileSync(new URL('../../public/minigame/sltera-run/index.html', import.meta.url), 'utf8')

describe('embedded Sltera run', () => {
  it('forces the gym→cafeteria course in embed mode, no stage pick or restart', () => {
    expect(html).toMatch(/if \(EMBED \|\| PARAMS\.get\('course'\) === 'gym-to-cafeteria'\) selStage = 3;/)
    for (const id of ['stageSelBtn', 'pStageBtn', 'restartBtn', 'pRestartBtn']) {
      expect(html).toMatch(new RegExp(`class="[^"]*noEmbed[^"]*" id="${id}"`))
    }
    expect(html).toContain('body.embed .noEmbed { display: none; }')
  })

  it('Terry 12-01: gym→cafeteria rides the Sltera; only schoolyard→village and village-beach (or ?ride=bike) are the bike', () => {
    expect(html).toContain("const RIDE_BIKE = new URLSearchParams(location.search).get('ride') === 'bike' || new URLSearchParams(location.search).get('course') === 'schoolyard-to-village' || new URLSearchParams(location.search).get('course') === 'village-beach';")
  })

  it('Terry 12-12: ?course=village-beach selects stage 5 (the coast course as a finite bike leg to the village beach)', () => {
    expect(html).toContain("if (PARAMS.get('course') === 'village-beach') selStage = 5;")
    expect(html).toMatch(/STAGES\[5\] = \{ \.\.\.STAGES\[1\], id: 5, look: 1, finish: 4000,[^\n]*goal: '해변'/)
  })

  it('sends kills and arrival with the exit message', () => {
    expect(html).toMatch(/postMessage\(\{ type: 'sltera-run:exit', kills: state\.kills, arrived: state\.overReason === 'clear' \}/)
  })

  it('tells the parent it is ready after the first rendered frame (embed only)', () => {
    expect(html).toContain("if (!readySent) { readySent = true; window.__slteraReady = true; if (EMBED) { try { parent.postMessage({ type: 'sltera-run:ready' }, location.origin)")
  })

  it('in embed mode, a load/runtime error posts the normal exit message once (no player stuck on black)', () => {
    const guard = html.slice(0, html.indexOf('<script type="module">'))
    expect(guard).toContain("get('embed') !== '1'")
    expect(guard).toContain("window.addEventListener('error', bail, true)")
    expect(guard).toContain("window.addEventListener('unhandledrejection', bail)")
    expect(guard).toMatch(/if \(sent \|\| window\.__slteraReady\) return;\s*sent = true;/)
    expect(guard).toContain("postMessage({ type: 'sltera-run:exit', kills, arrived: false }, location.origin)")
  })

  it('Terry 12-14: in embed mode the run waits on one card — 「목적지까지 달려보자!」 and a 확인 button — then starts', () => {
    expect(html).not.toContain('if (EMBED) startGame();')
    const block = html.slice(html.indexOf('embedGoText') - 200)
    expect(block).toContain('<h2 id="embedGoText">목적지까지 달려보자!</h2>')
    expect(block).toContain("if (el.id !== 'startBtn') el.style.display = 'none';")
    expect(block).toContain("$('startBtn').textContent = '확인';")
    expect(html).toContain("$('startBtn').addEventListener('click', () => { if (STAGE.id !== selStage) applyStage(selStage); startGame(); });")
  })

  // 12-17 로딩: three·addon을 큰 본문과 나란히 내려받는다. import map이 modulepreload보다 먼저여야 한다.
  const PRELOADS = [
    './vendor/three.module.js',
    './vendor/addons/utils/BufferGeometryUtils.js',
    './vendor/addons/loaders/GLTFLoader.js',
  ]
  function expectPreloads(page) {
    const head = page.slice(0, page.search(/<title>|<\/head>/))
    expect([...head.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1])).toEqual(PRELOADS)
    expect(head.indexOf('<script type="importmap">')).toBeGreaterThan(0)
    expect(head.indexOf('<script type="importmap">')).toBeLessThan(head.indexOf('modulepreload'))
    expect(page.match(/<script type="importmap">/g)).toHaveLength(1)
  }

  it('preloads three and its addons from the head, right after the import map, and every file exists', () => {
    expectPreloads(html)
    for (const file of PRELOADS) {
      expect(() => readFileSync(new URL(`../../public/minigame/sltera-run/${file}`, import.meta.url))).not.toThrow()
    }
  })

  it('the sync script puts the same preloads into a fresh source page', () => {
    expectPreloads(patchRacerHtml(`<!doctype html>
<html><head>
<meta charset="utf-8">
<title>x</title></head><body>
<script type="importmap">
{ "imports": {
  "three": "https://cdn.jsdelivr.net/npm/three@0.164.1/build/three.module.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.164.1/examples/jsm/"
} }
</script>
<script type="module">
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
</script></body></html>`))
  })
})
