#!/usr/bin/env node
// Sltera Coast Run 동기화 — 백업 폴더의 독립 레이서(index.html + audio.js)를 게임 정적 페이지로 복사하고
// 1) three.js CDN import를 게임에 설치된 three(node_modules)로 바꾸고, 2) '학교로 돌아가기' 브리지를 붙이고,
// 3) window.__game 테스트 도우미를 떼어 낸다. 원본(백업 폴더)은 절대 고치지 않는다.
//
//   node scripts/sync-sltera-run.mjs [원본 폴더]
//   기본 원본: F:/ezs-work/backup/sltera_racer_20261122
//
// 출력: public/minigame/sltera-run/{index.html, audio.js, vendor/three.module.js, vendor/addons/…(레이서가 쓰는 addon만)}
// 본게임은 SlteraRunOverlay.jsx가 이 페이지를 전체 화면 iframe으로 띄우고, 'sltera-run:exit' 메시지로 닫는다.
import { copyFileSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE_DIR = path.resolve(process.argv[2] ?? 'F:/ezs-work/backup/sltera_racer_20261122')
const OUT_DIR = path.join(APP_ROOT, 'public', 'minigame', 'sltera-run')
const THREE_DIR = path.join(APP_ROOT, 'node_modules', 'three')

export const EXIT_MESSAGE_TYPE = 'sltera-run:exit'

// three: 게임과 같은 설치본(node_modules/three). addon은 레이서가 실제로 import하는 'three/addons/…' 파일과
// 그 파일들의 상대 import를 따라가며 전부 복사한다(빠진 addon 하나가 모듈 전체를 조용히 멈춘다 — 11-22 GLTFLoader).
export function listRacerAddonImports(html) {
  return [...new Set([...html.matchAll(/from\s+['"]three\/addons\/([^'"]+)['"]/g)].map((m) => m[1]))]
}

function copyAddonTree(relPath, seen) {
  if (seen.has(relPath)) return
  seen.add(relPath)
  const source = path.join(THREE_DIR, 'examples', 'jsm', relPath)
  const target = path.join(OUT_DIR, 'vendor', 'addons', relPath)
  mkdirSync(path.dirname(target), { recursive: true })
  copyFileSync(source, target)
  const code = readFileSync(source, 'utf8')
  for (const m of code.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
    copyAddonTree(path.posix.normalize(path.posix.join(path.posix.dirname(relPath), m[1])), seen)
  }
}

const BRIDGE_STYLE = `<style id="sltera-run-bridge-style">
#exitToSchoolBtn { margin-top: 10px; min-height: 48px; }
#exitCornerBtn { position: fixed; top: max(8px, env(safe-area-inset-top)); left: 50%; transform: translateX(-50%); z-index: 50;
  min-width: 44px; min-height: 44px; padding: 0 14px; border-radius: 22px; border: 2px solid rgba(255,255,255,.7);
  background: rgba(20,10,30,.55); color: #fff; font: 700 14px system-ui, sans-serif; }
</style>`

// 게임 오버 화면에 '학교로 돌아가기', 화면 위 가운데에 작은 나가기(×) — 둘 다 부모 창에 같은 메시지를 보낸다.
const BRIDGE_SCRIPT = `<script id="sltera-run-bridge">
(() => {
  // Sltera Coast Run → Escape! zombie school 브리지(scripts/sync-sltera-run.mjs가 붙임). 결과는 본게임과 무관.
  const exit = () => { try { parent.postMessage({ type: '${EXIT_MESSAGE_TYPE}' }, location.origin) } catch (e) { /* standalone */ } };
  const inFrame = window.parent && window.parent !== window;
  const over = document.getElementById('overScreen');
  const anchor = document.getElementById('stageSelBtn') || document.getElementById('restartBtn');
  if (over) {
    const btn = document.createElement('button');
    btn.id = 'exitToSchoolBtn'; btn.type = 'button'; btn.className = 'btn2'; btn.textContent = '학교로 돌아가기';
    btn.addEventListener('click', (e) => { e.stopPropagation(); exit(); });
    if (anchor && anchor.parentNode) { anchor.parentNode.insertBefore(document.createElement('br'), anchor.nextSibling); anchor.parentNode.insertBefore(btn, anchor.nextSibling.nextSibling); }
    else over.appendChild(btn);
  }
  if (inFrame) {
    const corner = document.createElement('button');
    corner.id = 'exitCornerBtn'; corner.type = 'button'; corner.setAttribute('aria-label', '학교로 돌아가기'); corner.textContent = '✕ 나가기';
    corner.addEventListener('pointerdown', (e) => e.stopPropagation());
    corner.addEventListener('click', (e) => { e.stopPropagation(); exit(); });
    document.body.appendChild(corner);
  }
  // Esc는 레이서의 일시정지 키라 가로채지 않는다(나가기는 위 버튼·게임 오버 버튼).
})();
</script>`

function replaceOnce(source, pattern, replacement, label) {
  const matches = source.match(new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`))
  if (!matches || matches.length !== 1) throw new Error(`sync-sltera-run: expected exactly one ${label}, found ${matches?.length ?? 0}`)
  return source.replace(pattern, replacement)
}

// import map을 <head> 맨 앞으로 옮기고 three·addon을 modulepreload한다 — 큰 본문 HTML과 나란히 내려받게(2026-12-17).
// import map은 어떤 모듈 로드(modulepreload 포함)보다 먼저 나와야 한다.
function preloadModules(html) {
  const map = html.match(/<script type="importmap">[\s\S]*?<\/script>\r?\n?/)
  if (!map) throw new Error('sync-sltera-run: import map not found')
  const files = ['three.module.js', ...listRacerAddonImports(html).map((rel) => `addons/${rel}`)]
  const head = map[0] + files.map((file) => `<link rel="modulepreload" href="./vendor/${file}">\n`).join('')
  return replaceOnce(html.replace(map[0], ''), /<meta charset="utf-8">\r?\n/i, (meta) => meta + head, 'charset meta')
}

// 세로 PC 창에서 「필살 점프 · Space」가 52px HUD의 연료 칸을 덮지 않게 그 위로 올린다. 원본에 이미 있으면 그대로 둔다.
export function patchRacerJumpChip(html) {
  if (/body\.portrait #jumpChip/.test(html)) return html
  return replaceOnce(html, /  body\.portrait:not\(\.touch\) #hud \{ left: 8px; \}\r?\n/, (line) => `${line}  body.portrait #jumpChip { bottom: calc(66px + env(safe-area-inset-bottom)); } /* above the 52px HUD bar, not on its fuel gauge */\n`, 'portrait HUD css')
}

export function patchRacerHtml(html) {
  let out = html
  // 1) import map: CDN three → 같은 폴더의 vendor 사본
  out = replaceOnce(out, /"three"\s*:\s*"https:\/\/cdn\.jsdelivr\.net\/npm\/three@[^"]+\/build\/three\.module\.js"/, '"three": "./vendor/three.module.js"', 'three CDN import')
  out = replaceOnce(out, /"three\/addons\/"\s*:\s*"https:\/\/cdn\.jsdelivr\.net\/npm\/three@[^"]+\/examples\/jsm\/"/, '"three/addons/": "./vendor/addons/"', 'three addons CDN import')
  if (/cdn\.jsdelivr\.net|unpkg\.com/.test(out)) throw new Error('sync-sltera-run: racer still references a CDN')
  // 2) window.__game 테스트 도우미 제거: 'window.__game = {' 부터 짝이 맞는 '};' 까지
  const start = out.indexOf('window.__game = {')
  if (start >= 0) {
    let depth = 0
    let end = -1
    for (let i = out.indexOf('{', start); i < out.length; i += 1) {
      if (out[i] === '{') depth += 1
      else if (out[i] === '}') { depth -= 1; if (depth === 0) { end = i + 1; break } }
    }
    if (end < 0) throw new Error('sync-sltera-run: unbalanced window.__game block')
    if (out[end] === ';') end += 1
    // 빈 블록 {} 으로 바꾼다: 원본이 `if (debug) window.__game = {...}` 처럼 조건문 몸체로 둘 수도 있어 주석만 남기면 문법 오류가 난다.
    out = `${out.slice(0, start)}{} // (테스트 도우미 블록은 게임 배포본에서 제거됨)${out.slice(end)}`
  }
  if (out.includes('window.__game')) throw new Error('sync-sltera-run: window.__game still present')
  // 3) 브리지
  // 레이서가 embed 모드에서 스스로 'sltera-run:exit'를 보내면(최종본) 브리지를 붙이지 않는다.
  if (!out.includes(EXIT_MESSAGE_TYPE)) {
    out = replaceOnce(out, /<\/head>/i, `${BRIDGE_STYLE}\n</head>`, '</head>')
    out = replaceOnce(out, /<\/body>/i, `${BRIDGE_SCRIPT}\n</body>`, '</body>')
  }
  // 4) 저장 금지 확인 — 이 미니게임은 아무 것도 남기지 않는다.
  if (/localStorage|sessionStorage|indexedDB|document\.cookie/.test(out)) throw new Error('sync-sltera-run: racer touches browser storage')
  // 5) 모듈 미리 받기
  return preloadModules(out)
}

// 레이서는 게임과 같은 스레드에서 돈다: 장면 만들기(0.3~0.4초)와 첫 프레임의 셰이더 대기(0.5~1.2초)가 한 덩어리라 결과 컷이 그만큼 멈췄다(2026-12-23).
// 부팅을 8ms 남짓한 조각으로 나누고(최상위 await), 셰이더·텍스처·버퍼도 조각으로 올린 뒤에 첫 프레임을 그린다. 원본에 이미 있으면 그대로 둔다.
const BOOT_HEAVY = /^(?:\{|for \(|[A-Za-z_$][\w$]*\(|const [\w$]+ = (?!\(|[\w$]+ =>)[^;]*?(?:canvasTex|signAtlas|colorMerge|[Gg]eometry|InstancedMesh|propRow|create\w*)\()/
const BOOT_STEP_GAP_LINES = 12
const BOOT_STEP = `// The page shares its thread with the game that embeds it. The boot works in slices of about 8 ms and lets the game draw in between.
let sliceEnd = performance.now() + 8;
const step = () => (performance.now() < sliceEnd ? undefined : new Promise((r) => { setTimeout(() => { sliceEnd = performance.now() + 8; r(); }); }));
`
const BOOT_WARM_UP = `
// Shaders, textures and buffers go to the GPU in the same small steps, so the first frame has nothing left to wait for.
async function warmUp() {
  await seated;
  const gl = renderer.getContext(), wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  renderer.capabilities.getMaxAnisotropy(); // asks the GPU and waits for the answer: ask while it has nothing queued
  const off = []; car.traverse((o) => { if (!o.visible) { off.push(o); o.visible = true; } }); // e.g. the exhaust flame, hidden until the first upshift
  const draws = []; scene.traverseVisible((o) => { if (o.isMesh || o.isSprite) draws.push(o); });
  const { programs } = renderer.info, parallel = renderer.extensions.has('KHR_parallel_shader_compile');
  const settle = async (p) => { while (!p.isReady()) await wait(8); p.getUniforms(); p.getAttributes(); await step(); };
  for (const o of draws) {
    const n = programs.length; renderer.compile(o, camera, scene); await step();
    if (!parallel) for (const p of programs.slice(n)) await settle(p);
  }
  for (const p of programs.slice()) await settle(p);
  // draw the scene piece by piece (a program's first draw gets its own piece) and let the GPU finish each piece before the next
  const culled = draws.map((o) => o.frustumCulled), used = new Set();
  for (const o of draws) { o.visible = false; o.frustumCulled = false; }
  for (let i = 0; i < draws.length;) {
    for (let n = 0; n < 8 && i < draws.length; n++) {
      const o = draws[i++], p = renderer.properties.get(o.material).currentProgram; o.visible = true;
      if (!used.has(p)) { used.add(p); break; }
    }
    renderer.render(scene, camera);
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    do await wait(0); while (gl.getSyncParameter(done, gl.SYNC_STATUS) === gl.UNSIGNALED);
    gl.deleteSync(done); await step();
  }
  draws.forEach((o, i) => { o.frustumCulled = culled[i]; });
  for (const o of off) o.visible = false;
}
await warmUp();
booted = true;
renderer.setAnimationLoop(frame);
`
export function patchRacerBootSteps(html) {
  if (html.includes('await warmUp();')) return html
  let out = replaceOnce(html, /^const canvas = \$\('c'\);\n/m, (line) => BOOT_STEP + line, 'canvas')
  // 1) 모듈 본문: 무거운 최상위 문장 앞에서 쉰다. 입력·상태를 만드는 뒷부분은 나누지 않는다 — 그 사이에 온 키·터치가 아직 없는 이름을 건드리면 레이서가 실패로 끝난다.
  const lines = out.split('\n')
  const from = lines.findIndex((line) => /^\/\/ ─+ toon helpers/.test(line))
  const to = lines.findIndex((line) => /^\/\/ ─+ audio/.test(line))
  if (from < 0 || to < from) throw new Error('sync-sltera-run: racer sections not found')
  let inTemplate = false
  let last = from
  out = lines.flatMap((line, i) => {
    const pause = i > from && i < to && !inTemplate && i - last >= BOOT_STEP_GAP_LINES && BOOT_HEAVY.test(line)
    if (pause) last = i
    if (((line.match(/`/g) ?? []).length) % 2) inTemplate = !inTemplate
    return pause ? ['await step();', line] : [line]
  }).join('\n')
  // 2) 오래 걸리는 만들기 함수(차·바이크·간판 한 장)는 반복문 안에서도 쉰다.
  for (const name of ['buildSlteraGeometries', 'buildGeometries']) {
    const start = out.indexOf(`function ${name}() {`)
    if (start < 0) throw new Error(`sync-sltera-run: ${name} not found`)
    const end = out.indexOf('return {', start)
    const body = out.slice(start, end)
      .replace(/^( +for \(const [^\n]*? of [\w$]+\)) (?!\{)(.*)$/gm, '$1 { await step(); $2 }')
      .replace(/^( +for \(const [^\n]*? of [\w$]+\) \{)$/gm, '$1 await step();')
    out = replaceOnce(`${out.slice(0, start)}async ${body}${out.slice(end)}`, new RegExp(`const geo = ${name}\\(\\);`), `const geo = await ${name}();`, name)
  }
  out = replaceOnce(out, /^function createSltera\(\) \{/m, 'async function createSltera() {', 'createSltera')
  out = replaceOnce(out, /^ {2}function create\(scale = 1\) \{/m, '  async function create(scale = 1) {', 'bike create')
  out = replaceOnce(out, /^const car = (RIDE_BIKE \? [^;]*?);/m, (_, make) => `const car = await (${make});`, 'car')
  out = replaceOnce(out, /^function signAtlas\(/m, 'async function signAtlas(', 'signAtlas')
  out = replaceOnce(out, /^ {2}const tex = canvasTex\(W, H, \(g\) => \{\n( {4}for \(const \[key, w, h, draw\] of [^\n]*\{)\n/m, (_, loop) => `  const tex = canvasTex(W, H, () => {}), g = tex.image.getContext('2d');\n  {\n${loop} await step();\n`, 'sign atlas loop')
  out = replaceOnce(out, /(rowH = Math\.max\(rowH, h\);\n {4}\}\n {2}\})\);\n/, (_, end) => `${end}\n`, 'sign atlas end')
  out = replaceOnce(out, /^const VA = signAtlas\(/m, 'const VA = await signAtlas(', 'village signs')
  // 3) 그린 텍스처는 CPU에서: GPU 캔버스는 처음 올릴 때 브라우저가 종류마다 복사 셰이더를 만든다(하나에 0.1초, 게임 화면까지 멈춘다).
  out = out.replace(/(document\.createElement\('canvas'\)[^\n]*?)\.getContext\('2d'\)/g, "$1.getContext('2d', { willReadFrequently: true })")
  // 4) 로자리 모델은 따로 풀린다 — 다 앉은 뒤에 셰이더를 준비한다. 글자마다 함수를 부르던 풀기도 보통 반복문으로.
  out = replaceOnce(out, /^function seatRosari\(\) \{\n/m, (line) => `let seatedDone; const seated = new Promise((r) => { seatedDone = r; });\n${line}`, 'seatRosari')
  out = replaceOnce(out, /const bin = Uint8Array\.from\(atob\(ROSARI_GLB_B64\), \(c\) => c\.charCodeAt\(0\)\);/, 'const text = atob(ROSARI_GLB_B64), bin = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) bin[i] = text.charCodeAt(i);', 'Rosari decode')
  out = replaceOnce(out, /\(car\.userData\.lean \|\| car\)\.add\(root\);\n/, '(car.userData.lean || car).add(root); seatedDone();\n', 'Rosari seated')
  out = replaceOnce(out, /\(err\) => console\.warn\('Rosari model failed to load', err\)\);/, "(err) => { console.warn('Rosari model failed to load', err); seatedDone(); });", 'Rosari parse error')
  out = replaceOnce(out, /catch \(err\) \{ console\.warn\('Rosari model failed to load', err\); \}/, "catch (err) { console.warn('Rosari model failed to load', err); seatedDone(); }", 'Rosari error')
  // 5) 첫 프레임은 준비가 끝난 뒤에. 그 전에는 탭을 갔다 와도 그리기를 시작하지 않는다.
  out = replaceOnce(out, /^let readySent = false;\n/m, 'let readySent = false, booted = false;\n', 'readySent')
  out = replaceOnce(out, /clock\.getDelta\(\); renderer\.setAnimationLoop\(frame\); if/, 'clock.getDelta(); if (booted) renderer.setAnimationLoop(frame); if', 'visible again')
  out = replaceOnce(out, /^applyStage\(selStage\);\nresetGame\(\);\nrenderer\.setAnimationLoop\(frame\);\n/m, 'await step();\napplyStage(selStage);\nawait step();\nresetGame();\n', 'first run')
  const close = out.lastIndexOf('</script>')
  return out.slice(0, close) + BOOT_WARM_UP + out.slice(close)
}

// 게임 설정의 효과음 볼륨(0~1)을 레이서가 따르게 한다: 본게임(SlteraRunOverlay)이 SlteraAudio.setVolume을 부른다. 원본에 이미 있으면 그대로 둔다.
export function patchRacerAudio(audio) {
  if (audio.includes('setVolume:')) return audio
  let out = replaceOnce(audio, /var rig = null, enabled = false, suspendTimer = 0;/, 'var rig = null, enabled = false, suspendTimer = 0, volume = 1;', 'audio state')
  out = replaceOnce(out, /setTargetAtTime\(MASTER_VOL, t, 0\.05\)/, 'setTargetAtTime(MASTER_VOL * volume, t, 0.05)', 'audio master gain')
  return replaceOnce(out, /    isEnabled: function \(\) \{ return enabled; \},\r?\n/, (line) => `${line}    // 0..1, the game's sound-effect slider (the embedding page sets it; standalone stays 1)
    setVolume: function (v) { volume = Math.min(1, Math.max(0, +v || 0)); if (enabled) API.setEnabled(true); },
`, 'audio isEnabled')
}

function main() {
  const html = readFileSync(path.join(SOURCE_DIR, 'index.html'), 'utf8')
  const audio = readFileSync(path.join(SOURCE_DIR, 'audio.js'), 'utf8')
  if (/localStorage|sessionStorage|indexedDB|document\.cookie/.test(audio)) throw new Error('sync-sltera-run: audio.js touches browser storage')
  mkdirSync(OUT_DIR, { recursive: true })
  writeFileSync(path.join(OUT_DIR, 'index.html'), patchRacerBootSteps(patchRacerHtml(patchRacerJumpChip(html)).replace(/\r\n/g, '\n')))
  writeFileSync(path.join(OUT_DIR, 'audio.js'), patchRacerAudio(audio).replace(/\r\n/g, '\n'))
  mkdirSync(path.join(OUT_DIR, 'vendor'), { recursive: true })
  copyFileSync(path.join(THREE_DIR, 'build', 'three.module.js'), path.join(OUT_DIR, 'vendor', 'three.module.js'))
  const addons = new Set()
  for (const rel of listRacerAddonImports(html)) copyAddonTree(rel, addons)
  const version = JSON.parse(readFileSync(path.join(THREE_DIR, 'package.json'), 'utf8')).version
  console.log(`sltera-run synced from ${SOURCE_DIR} -> ${path.relative(APP_ROOT, OUT_DIR)} (three ${version}; addons: ${[...addons].join(', ')})`)
}

// 실제 경로로 비교한다: C:/Dev/ezs-bike 같은 junction 경로로 실행하면 import.meta.url은 junction 대상(W:)이라
// 문자열 비교가 어긋나 main()이 조용히 건너뛰어졌다(2026-12-12).
if (process.argv[1] && realpathSync(path.resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) main()
