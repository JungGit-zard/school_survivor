#!/usr/bin/env node
// 판 도중 늦은 로드 쓸기(2026-12-20, Terry: "판 도중에는 아무것도 로드되면 안 된다", 일반성 규칙).
//
// QA 앱 빌드(VITE_QA_APP=1)를 Chrome DevTools Protocol로 돌린다. 스테이지 목록은 앱에서 읽는다 — 테스트 메뉴의
// 「스N 보스전 바로」 버튼(b-now:<stageId>)은 스테이지 표(STAGE_CONFIGS)에서 만들어지므로 새 스테이지는 저절로 들어온다.
// 스테이지마다 세 장면에 들어간다:
//   entry  = 「스N 처음부터」          (st-run:<id>)
//   boss   = 「스N 보스전 바로」        (b-now:<id>, 147초부터 — 보스 등장 3초 전)
//   exit   = 「스N 탈출구 개방 후 압박」 (st-post-exit:<id>, 탈출구 개방 2초 전)
// 각 장면은 새로 불러온 페이지에서 시작하고, 진입 예열이 준비를 찍은 뒤(window.__lateLoadArmed) 게임 시간 --secs초를 돌린 다음
// window.__lateLoad(lib/lateLoadDetector.js)를 읽는다. 하나라도 기록되면(또는 장면에 못 들어가면) 종료 코드 1.
//
// 쓰기:
//   node scripts/qa/late-load-sweep.mjs --cdp <port | http://host:port | ws://...> --url http://localhost:5297/
//     [--secs 15] [--stages stage4,stage8] [--scenes entry,boss,exit] [--buttons id[+inRunId],...] [--out <dir>] [--screens] [--no-self-test]
// 먼저 자가 시험을 한다: 첫 스테이지에 들어가 준비 완료 뒤 일부러 파일 하나를 받고 GL 텍스처 하나를 만든다 — 감지기가 둘 다 못 잡으면
// 그물이 고장 난 것이므로 종료 코드 1(조용히 '깨끗함'을 내지 않는다).
// --stages none이면 스테이지 쓸기 없이 --buttons만 돈다.
// --buttons는 추가 장면이다: 테스트 메뉴의 판 시작 버튼 id(어느 섹션이든 찾는다). 'run-id+inrun-id'로 쓰면 준비 완료 뒤
//   판 안 「테스트」 패널 버튼도 누른다. 예) --buttons st-s8-pop,sh-smash:stage8:all,b-now:stage6+b-kill
// 판 시간: 게임 시계(elapsedSec)는 클리어(phase 'cleared') 순간 멈춘다. 클리어 뒤 장면은 따로 센다 — 보너스 판(스8 버스 판)은
//   판이 흐른 초(__lateLoadInfo().bonusRoundSec)로, 판 위 컷(스6 구출 컷 등, 벽시계로 돈다)은 클리어 뒤 벽시계 초로. 보너스 판이 시작되면
//   그 판이 --secs초 흐를 때까지 기다린다(제안 컷의 「탑니다」는 자동 클릭이 누른다).
// --cdp는 이미 떠 있는 Chrome(--remote-debugging-port)이나 agent-browser(`agent-browser get cdp-url`)의 주소다.
// 스크립트는 자기 탭 하나를 만들고 끝나면 닫는다(브라우저 자체는 띄운 쪽이 닫는다). firebase/googleapis/analytics는 막는다.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const SCENES = Object.freeze({
  entry: { section: 'stages', prefix: 'st-run:' },
  boss: { section: 'bosses', prefix: 'b-now:' },
  exit: { section: 'stages', prefix: 'st-post-exit:' },
})
const BLOCKED = ['*firebasedatabase.app*', '*firebaseio.com*', '*googleapis.com*', '*firebaseapp.com*', '*google-analytics.com*', '*googletagmanager.com*', '*gstatic.com/firebasejs*']

function parseArgs(argv) {
  const out = { secs: 15, scenes: Object.keys(SCENES), stages: null, out: path.join(os.tmpdir(), 'late-load-sweep'), screens: false, selfTest: true }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    const next = () => argv[++i]
    if (a === '--cdp') out.cdp = next()
    else if (a === '--url') out.url = next()
    else if (a === '--secs') out.secs = Number(next())
    else if (a === '--stages') out.stages = next().split(',').filter(Boolean)
    else if (a === '--scenes') out.scenes = next().split(',').filter(Boolean)
    else if (a === '--buttons') out.buttons = next().split(',').filter(Boolean)
    else if (a === '--out') out.out = next()
    else if (a === '--screens') out.screens = true
    else if (a === '--no-self-test') out.selfTest = false
    else if (a === '--help' || a === '-h') out.help = true
    else throw new Error(`unknown argument ${a}`)
  }
  return out
}

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms) })

async function browserWsUrl(cdp) {
  if (/^wss?:\/\//.test(cdp)) return cdp
  const base = /^\d+$/.test(cdp) ? `http://127.0.0.1:${cdp}` : cdp.replace(/\/$/, '')
  const res = await fetch(`${base}/json/version`)
  if (!res.ok) throw new Error(`CDP ${base}/json/version → ${res.status}`)
  return (await res.json()).webSocketDebuggerUrl
}

// 브라우저 단위 CDP 연결 + 탭 하나(flatten 세션).
async function openCdp(cdp) {
  const ws = new WebSocket(await browserWsUrl(cdp))
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('CDP websocket failed')) })
  let nextId = 0
  const pending = new Map()
  const listeners = []
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data)
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(new Error(`${msg.error.message} ${msg.error.data ?? ''}`))
      else resolve(msg.result)
    } else if (msg.method) {
      for (const fn of listeners) fn(msg)
    }
  }
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++nextId
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
  })
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  const page = (method, params) => send(method, params, sessionId)
  return {
    page,
    on: (fn) => listeners.push((msg) => { if (msg.sessionId === sessionId) fn(msg) }),
    async close() {
      try { await send('Target.closeTarget', { targetId }) } catch { /* 이미 닫힘 */ }
      ws.close()
    },
  }
}

async function evaluate(cdp, expression) {
  const r = await cdp.page('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
  return r.result?.value
}

async function waitFor(cdp, expression, { timeoutMs, stepMs = 250 }) {
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    try { if (await evaluate(cdp, expression)) return true } catch { /* 페이지가 아직 바뀌는 중 */ }
    await sleep(stepMs)
  }
  return false
}

async function openMenu(cdp, url) {
  await cdp.page('Page.navigate', { url })
  if (!await waitFor(cdp, '!!document.querySelector("[data-section]")', { timeoutMs: 60000 })) throw new Error('test menu did not appear (is this a VITE_QA_APP build?)')
}

async function buttonIds(cdp, section, prefix, waitMs = 10000) {
  await evaluate(cdp, `(() => { const back = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('← 메뉴')); back?.click(); return true })()`)
  await sleep(200)
  await evaluate(cdp, `document.querySelector('[data-section=${JSON.stringify(section)}]')?.click()`)
  await waitFor(cdp, `!!document.querySelector('[data-qa-button^=${JSON.stringify(prefix)}]')`, { timeoutMs: waitMs })
  return evaluate(cdp, `[...document.querySelectorAll('[data-qa-button^=${JSON.stringify(prefix)}]')].map((b) => b.dataset.qaButton)`)
}

// 판이 레벨업·안내 창에서 멈추지 않게 고른다(무기가 새로 붙는 것도 판 도중 로드 감시 대상이다).
// 보너스 판 제안 컷(스8 기사 컷)은 「탑니다」를 누른다 — 판까지 들어가야 그 판의 로드를 본다.
const AUTO_CLICK = `(() => { clearInterval(window.__sweepClicker); window.__sweepClicker = setInterval(() => {
  const choice = document.querySelector('[data-testid="levelup-upgrade-choice"]'); if (choice) { choice.click(); return }
  const b = [...document.querySelectorAll('button')].find((x) => /^(계속하기|닫기|안 사요?|됐어요|탑니다)$/.test(x.textContent.trim()) && x.offsetParent); if (b) { b.click(); return }
  // 조사·대사 창(「화면을 탭하면 계속」): 화면 덮개가 pointerdown으로 닫는다.
  const catcher = document.querySelector('[data-testid="student-dialogue-catcher"]'); if (catcher) { catcher.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return }
  // 컷 대사 덮개(기사 컷·구출 컷·1부 엔딩 등): 컷의 자동 박자(구출 컷 0~7초)를 건너뛰지 않게, 같은 덮개가 9초 넘게 떠 있을 때만 누른다.
  const seen = window.__sweepCatcherSeen ??= new WeakMap()
  for (const c of document.querySelectorAll('[data-testid$="-cut-catcher"], [data-testid$="-story-catcher"], [data-testid="part1-ending-catcher"]')) {
    if (!seen.has(c)) seen.set(c, performance.now())
    if (performance.now() - seen.get(c) > 9000) { seen.set(c, performance.now()); c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return }
  }
  const tap = [...document.querySelectorAll('div, button')].find((x) => x.childElementCount === 0 && /탭하면 계속|Tap to continue/i.test(x.textContent) && x.offsetParent); tap?.click()
}, 400); return true })()`

// 준비 완료 뒤 일부러 늦은 받기 하나 + 늦은 GL 텍스처 하나. 둘 다 window.__lateLoad에 나와야 한다.
const SELF_TEST = `(async () => {
  await fetch('/favicon.svg?late-load-self-test=' + Date.now()).then((r) => r.text()).catch(() => null)
  // 게임 캔버스(three.js). 테스트 페이지의 탭 효과도 WebGL 캔버스라 첫 캔버스를 쓰면 안 된다.
  const gl = document.querySelector('canvas[data-engine^="three.js"]')?.getContext('webgl2')
  gl?.deleteTexture(gl.createTexture())
  return true
})()`

// 판 시간 시계(페이지 안에서 250 ms마다): 게임 시계 + 보너스 판 초 + 클리어 뒤(보너스 판 밖) 벽시계 초.
// __sweepPlayed(start, secs): 보너스 판이 시작됐으면 그 판이 secs초 흘렀는가, 아니면 (게임 시계 흐름 + 클리어 뒤 벽시계) ≥ secs인가.
const PLAY_CLOCK = `(() => { clearInterval(window.__sweepClockTimer)
  const st = window.__sweepPlayedInfo = { clearedWallSec: 0, bonusRoundSec: 0, bonusRoundSeen: false }
  let last = performance.now()
  window.__sweepClockTimer = setInterval(() => {
    const now = performance.now(); const dt = (now - last) / 1000; last = now
    const info = window.__lateLoadInfo?.() ?? {}
    st.bonusRoundSec = info.bonusRoundSec ?? 0
    if (info.bonusRoundActive || st.bonusRoundSec > 0) st.bonusRoundSeen = true
    if (info.phase === 'cleared' && !st.bonusRoundSeen && !document.hidden) st.clearedWallSec += dt
  }, 250)
  window.__sweepPlayed = (start, secs) => {
    const info = window.__lateLoadInfo?.() ?? {}
    if (st.bonusRoundSeen) return (info.bonusRoundSec ?? 0) >= secs || (info.phase !== 'cleared')
    return ((info.elapsedSec ?? 0) - start) + st.clearedWallSec >= secs
  }
  return true })()`

// 메뉴 섹션을 하나씩 열어 그 버튼이 있는 곳을 찾는다.
async function openButtonAnywhere(cdp, buttonId) {
  const sections = await evaluate(cdp, `[...document.querySelectorAll('[data-section]')].map((b) => b.dataset.section)`)
  for (const section of sections) {
    const ids = await buttonIds(cdp, section, buttonId, 1200)
    if (ids.includes(buttonId)) return true
  }
  return false
}

// 판 안 「테스트」 패널에서 버튼 하나를 누른다(탭을 돌며 찾는다). 자동 클릭(‘닫기’)이 패널을 닫지 않게 잠깐 멈춘다.
async function pressInRun(cdp, buttonId) {
  return evaluate(cdp, `(async () => {
    clearInterval(window.__sweepClicker)
    const sl = (ms) => new Promise((r) => setTimeout(r, ms))
    const toggle = document.querySelector('[data-testid="qa-run-toggle"]')
    if (!toggle) return 'no qa-run-toggle'
    if (toggle.getAttribute('aria-expanded') !== 'true') { toggle.click(); await sl(300) }
    const sheet = document.querySelector('section[aria-label="테스트 패널"]')
    const tabs = sheet ? [...sheet.querySelectorAll('div > button:not([data-qa-button])')] : []
    let hit = document.querySelector('[data-qa-button=${JSON.stringify(buttonId)}]')
    for (const tab of tabs) { if (hit) break; tab.click(); await sl(200); hit = document.querySelector('[data-qa-button=${JSON.stringify(buttonId)}]') }
    if (hit) hit.click()
    await sl(300)
    if (toggle.getAttribute('aria-expanded') === 'true') toggle.click()
    return hit ? 'ok' : 'no in-run button'
  })()`)
}

async function runScene(cdp, opts, stageId, sceneName, { selfTest = false, buttonId: explicitButton = null, thenId = null } = {}) {
  const scene = SCENES[sceneName] ?? null
  const buttonId = explicitButton ?? `${scene.prefix}${stageId}`
  await openMenu(cdp, opts.url)
  if (explicitButton) {
    if (!await openButtonAnywhere(cdp, buttonId)) return { stageId, scene: sceneName, ok: false, error: `no button ${buttonId}` }
  } else {
    const ids = await buttonIds(cdp, scene.section, scene.prefix)
    if (!ids.includes(buttonId)) return { stageId, scene: sceneName, ok: false, error: `no button ${buttonId}` }
  }
  await evaluate(cdp, `document.querySelector('[data-qa-button=${JSON.stringify(buttonId)}]').click()`)
  const wallStart = Date.now()
  if (!await waitFor(cdp, `!!window.__lateLoadArmed && !document.querySelector('[data-testid="stage-entry-warmup-loading"]')`, { timeoutMs: 120000 })) {
    return { stageId, scene: sceneName, ok: false, error: 'stage entry warm-up never marked ready (no window.__lateLoadArmed)' }
  }
  const entryMs = Date.now() - wallStart
  await evaluate(cdp, AUTO_CLICK)
  if (selfTest) {
    await evaluate(cdp, SELF_TEST)
    const caught = await waitFor(cdp, `(() => { const r = window.__lateLoad ?? []; return r.some((x) => x.kind === 'resource' && /late-load-self-test/.test(x.url)) && r.some((x) => x.kind === 'texture') })()`, { timeoutMs: 15000 })
    const records = await evaluate(cdp, 'window.__lateLoad ?? []')
    return { stageId, scene: `${sceneName} (self-test)`, ok: caught, records, error: caught ? null : 'detector missed the injected late fetch / texture' }
  }
  const startSec = await evaluate(cdp, 'window.__lateLoadInfo?.().elapsedSec ?? 0')
  await evaluate(cdp, PLAY_CLOCK)
  if (thenId) {
    await sleep(1500)
    const pressed = await pressInRun(cdp, thenId)
    await evaluate(cdp, AUTO_CLICK)
    if (pressed !== 'ok') return { stageId, scene: sceneName, ok: false, error: `${thenId}: ${pressed}` }
  }
  // 게임 시간으로 기다린다(느린 렌더러에서도 같은 장면을 본다). 벽시계 상한 = secs×6 + 30초.
  const capMs = opts.secs * 6000 + 30000
  const reached = await waitFor(cdp, `window.__sweepPlayed?.(${startSec}, ${opts.secs}) === true`, { timeoutMs: capMs, stepMs: 500 })
  const result = await evaluate(cdp, `JSON.stringify({ info: window.__lateLoadInfo?.() ?? null, played: window.__sweepPlayedInfo ?? null, records: window.__lateLoad ?? [], errors: window.__sweepErrors ?? [] })`)
  await evaluate(cdp, 'clearInterval(window.__sweepClicker); clearInterval(window.__sweepClockTimer)')
  const parsed = JSON.parse(result)
  if (opts.screens) {
    const shot = await cdp.page('Page.captureScreenshot', { format: 'jpeg', quality: 45 })
    fs.writeFileSync(path.join(opts.out, `${stageId}_${sceneName}.jpg`.replace(/[^\w.+-]/g, "_")), Buffer.from(shot.data, "base64"))
  }
  return {
    stageId,
    scene: sceneName,
    ok: true,
    entryMs,
    gameSec: [Math.round(startSec * 10) / 10, Math.round((parsed.info?.elapsedSec ?? 0) * 10) / 10],
    bonusRoundSec: parsed.played?.bonusRoundSec ?? 0,
    clearedWallSec: Math.round((parsed.played?.clearedWallSec ?? 0) * 10) / 10,
    reachedTarget: reached,
    phase: parsed.info?.phase ?? null,
    armedStageId: parsed.records[0]?.stageId ?? parsed.info?.stageId ?? null,
    records: parsed.records,
    pageErrors: parsed.errors,
  }
}

function describe(record) {
  if (record.kind === 'program') return `program #${record.id} ${record.name} key=${record.cacheKey} ${record.users?.join(' ; ') ?? ''}`
  if (record.kind === 'texture') return `texture ${record.name} ${record.src} ${record.users?.join(' ; ') ?? ''} ${record.users?.length ? '' : record.stack}`
  return `resource ${record.initiatorType} ${record.url}`
}

let reportOut = null
function report(result) {
  const tag = !result.ok ? 'FAIL' : result.records.length ? `LATE ${result.records.length}` : 'clean'
  const after = result.ok ? `${result.bonusRoundSec ? `, bonus round ${result.bonusRoundSec}s` : ''}${result.clearedWallSec ? `, after clear ${result.clearedWallSec}s wall` : ''}` : ''
  const extra = result.ok ? ` entry ${(result.entryMs / 1000).toFixed(1)}s, game ${result.gameSec[0]}→${result.gameSec[1]}s${after}${result.reachedTarget ? '' : ' (wall cap)'}, phase ${result.phase}` : ` ${result.error}`
  console.log(`${String(result.stageId).padEnd(8)} ${String(result.scene).padEnd(6)} ${tag}${extra}`)
  if (result.ok) for (const record of result.records) console.log(`    +${(record.t / 1000).toFixed(1)}s ${describe(record)}`)
  if (reportOut) fs.writeFileSync(reportOut.file, JSON.stringify(reportOut.results, null, 2))
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help || !opts.cdp || !opts.url) {
    console.log('usage: node scripts/qa/late-load-sweep.mjs --cdp <port|http://host:port|ws://...> --url <QA build url> [--secs 15] [--stages a,b] [--scenes entry,boss,exit] [--buttons id[+inRunId],...] [--out dir] [--screens] [--no-self-test]')
    process.exit(opts.help ? 0 : 2)
  }
  for (const s of opts.scenes) if (!SCENES[s]) throw new Error(`unknown scene ${s}`)
  fs.mkdirSync(opts.out, { recursive: true })
  const cdp = await openCdp(opts.cdp)
  const results = []
  reportOut = { file: path.join(opts.out, 'late-load-sweep.json'), results }
  try {
    await cdp.page('Page.enable')
    await cdp.page('Runtime.enable')
    await cdp.page('Network.enable')
    await cdp.page('Network.setBlockedURLs', { urls: BLOCKED })
    await cdp.page('Emulation.setDeviceMetricsOverride', { width: 432, height: 936, deviceScaleFactor: 1, mobile: false })
    // 판마다 같은 난수(레벨업 선택·스폰이 매번 같다) + 페이지 오류 모으기.
    await cdp.page('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => { let a = 20261220; Math.random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 };
        window.__sweepErrors = []; addEventListener('error', (e) => window.__sweepErrors.push(String(e.message).slice(0, 200))) })()`,
    })

    // 스테이지 목록 = 앱의 「보스전 바로」 버튼(스테이지 표에서 만들어진다).
    await openMenu(cdp, opts.url)
    const appStages = (await buttonIds(cdp, SCENES.boss.section, SCENES.boss.prefix)).map((id) => id.slice(SCENES.boss.prefix.length))
    if (appStages.length === 0) throw new Error('no 「보스전 바로」 buttons found — stage list could not be read from the app')
    const stages = opts.stages ? appStages.filter((s) => opts.stages.includes(s)) : appStages
    console.log(`stages from the app: ${appStages.join(', ')}${opts.stages ? ` (running ${stages.join(', ')})` : ''}`)

    if (opts.selfTest) {
      let probe
      try { probe = await runScene(cdp, opts, stages[0] ?? appStages[0], 'entry', { selfTest: true }) } catch (error) { probe = { ok: false, error: String(error?.message ?? error), records: [] } }
      console.log(`self-test ${probe.ok ? 'ok' : 'FAIL'}: ${probe.ok ? probe.records.map((r) => r.kind).join(', ') + ' caught' : probe.error}`)
      if (!probe.ok) { results.push({ ...probe, stageId: probe.stageId ?? '-', scene: 'self-test' }) }
    }

    for (const spec of opts.buttons ?? []) {
      const [buttonId, thenId = null] = spec.split('+')
      let result
      try { result = await runScene(cdp, opts, '-', spec, { buttonId, thenId }) } catch (error) { result = { stageId: '-', scene: spec, ok: false, error: String(error?.message ?? error) } }
      result.stageId = result.ok ? (result.records[0]?.stageId ?? result.stageId) : result.stageId
      results.push(result)
      report(result)
    }

    for (const stageId of stages) {
      for (const sceneName of opts.scenes) {
        let result
        try { result = await runScene(cdp, opts, stageId, sceneName) } catch (error) { result = { stageId, scene: sceneName, ok: false, error: String(error?.message ?? error) } }
        results.push(result)
        report(result)
      }
    }
  } finally {
    try { await cdp.page('Page.navigate', { url: 'about:blank' }) } catch { /* 탭이 이미 없다 */ }
    await cdp.close()
  }
  const failed = results.filter((r) => !r.ok)
  const late = results.filter((r) => r.ok && r.records.length > 0)
  console.log(`\n${results.length} scenes: ${results.length - failed.length - late.length} clean, ${late.length} with late loads, ${failed.length} failed. Report: ${path.join(opts.out, 'late-load-sweep.json')}`)
  process.exit(failed.length || late.length ? 1 : 0)
}

main().catch((error) => { console.error(error); process.exit(2) })
