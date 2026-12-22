#!/usr/bin/env node
// Cloudflare Pages 배포 (2026-10-25부터 웹 호스팅 정본).
//
//   node scripts/deploy-cloudflare.mjs game  [--dry-run]   -> Pages "escape-zombie-school" (escapezombie.com, www)
//   node scripts/deploy-cloudflare.mjs media [--dry-run]   -> Pages "escape-zombie-media"  (media.escapezombie.com)
//
// game: dist/ + public/_headers + public/_redirects + hosting/{legal}.html 를 임시 스테이징 폴더로 복사하고
//       만화·마케팅 이미지·QA 페이지가 하나도 없는지 검사한 뒤 배포한다. (dist는 먼저 `npm run build`.)
//       예외: X 웹사이트 카드(share/x)는 게임 도메인에서 직접 200으로 서빙한다(2026-10-27). X 작성창이
//       "From escapezombie.com" 카드를 보여주려면 교차 호스트 301이 없어야 하기 때문이다. 카드는 배포 시
//       marketing/x_daily_zombie_school_posting/Build-XWebsiteCards.mjs 로 생성해 스테이징에 넣는다.
//       --x-cards-repo-root <dir> : image_pool + posting_config.json 이 있는 트리(기본: 이 체크아웃의 저장소 루트).
//       카드 PNG는 git 미추적일 수 있으므로 깨끗한 워크트리에서 배포할 때는 전체 풀이 있는 트리를 지정한다.
// media: media-site/site/ 를 그대로 배포한다. 게임 번들(assets/)이 섞여 있으면 거부한다.
//
// game은 두 단계로 올린다(2026-12-23). 새 index.html이 새 파일보다 먼저 퍼지면, 아직 옛 배포인 엣지가 새 파일 이름에
// 옛 index.html을 돌려주고 그 HTML이 /assets/* immutable 규칙으로 1년 캐시되어 게임이 시작되지 않는다(9ee53bd6에서 실제 발생).
//   1단계: 지금 라이브(LAST_LIVE) 그대로 + 새 파일만. 첫 화면이 옛 것이라 새 이름을 부르는 사람이 없다.
//   2단계: 새 파일이 다 퍼진 뒤 전체. 이미 열려 있던 옛 화면이 부를 옛 assets/도 한 세대 함께 둔다.
//   배포 직후 실제 주소를 직접 확인하지 말 것 — 그 확인이 캐시를 오염시킨다. 이 스크립트가 끝에서 안전하게 확인한다.
//
// Firebase Hosting(firebase.json)은 롤백용으로만 남는다. Auth/RTDB/Functions는 계속 Firebase.
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, relative, sep } from 'node:path'
import { spawnSync } from 'node:child_process'

const ROOT = resolve(import.meta.dirname, '..')
const target = process.argv[2]
const dryRun = process.argv.includes('--dry-run')
const xCardsRootIndex = process.argv.indexOf('--x-cards-repo-root')
// 2026-11-29: the live posting pool (untracked images) lives only in the F: tree that Task Scheduler posts from.
// Building cards from a clean clone silently dropped the newer cards and blocked X posts, so default to that tree.
const POSTING_TREE = 'F:/From_SSD_D_20261005/JungSil/2.Minigame_project/school_survivor-integration'
const X_CARDS_REPO_ROOT = resolve(xCardsRootIndex > 0 ? process.argv[xCardsRootIndex + 1] : existsSync(POSTING_TREE) ? POSTING_TREE : join(ROOT, '..', '..'))
const X_CARDS_DIR = join('share', 'x')
const X_CARDS_BUILDER = join(ROOT, '..', '..', 'marketing', 'x_daily_zombie_school_posting', 'Build-XWebsiteCards.mjs')

const LIVE = 'https://escapezombie.com'
// 마지막으로 라이브에 올린 폴더의 사본(배포 트리 옆, git 밖). 1단계의 바탕이 된다.
const LAST_LIVE = resolve(ROOT, '..', '..', '..', 'ezs-last-live-game')

const PROJECTS = {
  game: 'escape-zombie-school',
  media: 'escape-zombie-media',
}

// 게임 사이트에 절대 들어가면 안 되는 최상위 항목 (vite.config.js GAME_DIST_PUBLIC_EXCLUDES와 같은 취지).
const GAME_FORBIDDEN = [
  'comics',
  'share',
  'blog',
  'web-comics',
  'web-landing',
  'web-side-gutters',
  'x-website-cards-manifest.json',
  'sfx-audition-20261016.html',
  '__inucon_preview.html',
  join('sfx', 'audition-20261016'),
]
const GAME_REQUIRED = [
  'index.html',
  join('.well-known', 'assetlinks.json'),
  '_headers',
  '_redirects',
  '_worker.js', // /__/auth/*, /__/firebase/* Firebase auth helper proxy (backendmini)
  '_routes.json', // Worker runs ONLY for /__/*
  X_CARDS_DIR, // X website cards: direct 200 on escapezombie.com
  'privacy.html',
  'terms.html',
  'delete-account.html',
]
const LEGAL = ['privacy.html', 'terms.html', 'delete-account.html']

function fail(message) {
  console.error(`[deploy-cloudflare] ${message}`)
  process.exit(1)
}

function countFiles(dir) {
  let n = 0
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    n += entry.isDirectory() ? countFiles(join(dir, entry.name)) : 1
  }
  return n
}

// X 웹사이트 카드를 생성해 stage/share/x 로만 복사한다(매니페스트는 media 쪽 301 유지).
function stageXCards(stage) {
  const out = mkdtempSync(join(tmpdir(), 'escape-cf-xcards-'))
  const built = spawnSync(process.execPath, [X_CARDS_BUILDER, '--output', out, '--repo-root', X_CARDS_REPO_ROOT], {
    stdio: 'inherit',
  })
  if (built.status !== 0) fail(`X 카드 생성 실패 (repo-root=${X_CARDS_REPO_ROOT})`)
  if (!existsSync(join(out, X_CARDS_DIR))) fail('X 카드 생성 결과에 share/x 없음')
  cpSync(join(out, X_CARDS_DIR), join(stage, X_CARDS_DIR), { recursive: true })
  const cards = listFiles(join(stage, X_CARDS_DIR)).filter((p) => p.endsWith('.html')).length
  if (cards === 0) fail('share/x 에 카드 HTML이 없음')
  console.log(`[deploy-cloudflare] X cards: ${cards} (from ${X_CARDS_REPO_ROOT})`)
}

function listFiles(dir) {
  const files = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...listFiles(p))
    else files.push(p)
  }
  return files
}

function stageGame() {
  const dist = join(ROOT, 'dist')
  if (!existsSync(join(dist, 'index.html'))) fail('dist/index.html 없음 — 먼저 npm run build')
  const stage = mkdtempSync(join(tmpdir(), 'escape-cf-game-'))
  cpSync(dist, stage, {
    recursive: true,
    filter: (src) => {
      const rel = relative(dist, src)
      return !GAME_FORBIDDEN.some((f) => rel === f || rel.startsWith(f + sep))
    },
  })
  for (const f of ['_headers', '_redirects', '_worker.js', '_routes.json']) cpSync(join(ROOT, 'public', f), join(stage, f))
  for (const f of LEGAL) {
    const fromDist = join(dist, f)
    const fromHosting = join(ROOT, 'hosting', f)
    if (!existsSync(join(stage, f))) {
      if (!existsSync(fromHosting) && !existsSync(fromDist)) fail(`${f} 없음 — npm run build:legal`)
      cpSync(existsSync(fromDist) ? fromDist : fromHosting, join(stage, f))
    }
  }
  stageXCards(stage)
  for (const f of GAME_FORBIDDEN) {
    if (f === 'share') {
      const extra = existsSync(join(stage, 'share')) ? readdirSync(join(stage, 'share')).filter((n) => n !== 'x') : []
      if (extra.length) fail(`게임 스테이징에 금지 항목: share/${extra.join(', share/')} (share/x만 허용)`)
    } else if (existsSync(join(stage, f))) fail(`게임 스테이징에 금지 항목: ${f}`)
  }
  for (const f of GAME_REQUIRED) if (!existsSync(join(stage, f))) fail(`게임 스테이징에 필수 항목 없음: ${f}`)
  return stage
}

function stageMedia() {
  const site = join(ROOT, 'media-site', 'site')
  if (!existsSync(join(site, 'index.html'))) fail('media-site/site/index.html 없음')
  if (!existsSync(join(site, '_headers'))) fail('media-site/site/_headers 없음')
  if (existsSync(join(site, 'assets')) || existsSync(join(site, '.well-known'))) {
    fail('media-site/site 에 게임 번들(assets/ 또는 .well-known/)이 섞여 있음')
  }
  return site
}

function npmEnv() {
  const env = { ...process.env }
  // 사용자 환경변수 NPM_CONFIG_CACHE 가 사라진 D:\DevCache 를 가리키면 npx 가 깨진다.
  for (const key of ['NPM_CONFIG_CACHE', 'npm_config_cache']) {
    const value = env[key]
    if (value && /^[A-Za-z]:/.test(value) && !existsSync(value.slice(0, 3))) {
      env[key] = join(env.LOCALAPPDATA || tmpdir(), 'npm-cache')
    }
  }
  return env
}

if (!PROJECTS[target]) fail('usage: node scripts/deploy-cloudflare.mjs <game|media> [--dry-run]')
const dir = target === 'game' ? stageGame() : stageMedia()
const files = countFiles(dir)
if (files > 20000) fail(`Cloudflare Pages 무료 한도(20,000 파일) 초과: ${files}`)
for (const p of listFiles(dir)) {
  if (statSync(p).size > 25 * 1024 * 1024) fail(`25MiB 초과 파일: ${relative(dir, p)}`)
}
console.log(`[deploy-cloudflare] ${target} -> ${PROJECTS[target]} (${files} files) from ${dir}`)

function upload(from) {
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
  const result = spawnSync(
    npx,
    ['-y', 'wrangler@4', 'pages', 'deploy', from, '--project-name', PROJECTS[target], '--branch', 'main', '--commit-dirty=true'],
    { stdio: 'inherit', env: npmEnv(), shell: process.platform === 'win32' },
  )
  if (result.status !== 0) fail(`wrangler 실패 (${from})`)
}

const mainScript = (html) => html.match(/assets\/index-[\w-]+\.js/)?.[0]
const pause = (ms) => new Promise((done) => { setTimeout(done, ms) })
const posix = (base) => (p) => relative(base, p).split(sep).join('/')

// 파일 대신 HTML(첫 화면)이나 오류가 돌아오는 이름들.
async function brokenOnLive(names, query = '') {
  const queue = [...names]
  const broken = []
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (queue.length) {
      const name = queue.pop()
      const response = await fetch(`${LIVE}/${name}${query}`).catch(() => null)
      await response?.arrayBuffer().catch(() => null)
      if (!response?.ok || response.headers.get('content-type')?.includes('text/html')) broken.push(name)
    }
  }))
  return broken
}

// check()가 5초 간격으로 5번 연속 참이어야 다 퍼진 것으로 본다.
async function untilSpread(label, check) {
  for (let round = 0, clean = 0; round < 60; round += 1) {
    clean = (await check()) ? clean + 1 : 0
    if (clean === 5) return console.log(`[deploy-cloudflare] ${label}: 다 퍼짐`)
    await pause(5000)
  }
  return fail(`${label}: 5분 안에 다 퍼지지 않음`)
}

async function deployGame(stage) {
  if (!existsSync(join(LAST_LIVE, 'index.html'))) fail(`${LAST_LIVE} 없음 — 지금 라이브에 올라간 폴더의 사본이 필요하다`)
  const liveMain = mainScript(await (await fetch(`${LIVE}/?deploycheck=${Date.now()}`)).text())
  const lastMain = mainScript(readFileSync(join(LAST_LIVE, 'index.html'), 'utf8'))
  if (!liveMain || liveMain !== lastMain) fail(`LAST_LIVE(${lastMain})가 지금 라이브(${liveMain})와 다르다`)

  const added = listFiles(stage).map(posix(stage))
    .filter((name) => !existsSync(join(LAST_LIVE, name)) && !name.endsWith('.html') && !/^_/.test(name))
  console.log(`[deploy-cloudflare] 새 파일 ${added.length}개를 먼저 올린다`)
  if (dryRun) return

  if (added.length) {
    const first = mkdtempSync(join(tmpdir(), 'escape-cf-first-'))
    cpSync(LAST_LIVE, first, { recursive: true })
    cpSync(stage, first, { recursive: true, force: false })
    upload(first)
    // 매번 다른 ?를 붙이면 실제 주소의 캐시를 건드리지 않고 확인할 수 있다.
    await untilSpread('1단계 새 파일', async () => (await brokenOnLive(added, `?deploycheck=${Date.now()}`)).length === 0)
  }

  const full = mkdtempSync(join(tmpdir(), 'escape-cf-full-'))
  cpSync(stage, full, { recursive: true })
  cpSync(join(LAST_LIVE, 'assets'), join(full, 'assets'), { recursive: true, force: false })
  upload(full)
  rmSync(LAST_LIVE, { recursive: true, force: true })
  cpSync(stage, LAST_LIVE, { recursive: true })

  const newMain = mainScript(readFileSync(join(stage, 'index.html'), 'utf8'))
  await untilSpread('2단계 첫 화면', async () => mainScript(await (await fetch(`${LIVE}/?deploycheck=${Date.now()}`)).text()) === newMain)
  const assets = listFiles(join(stage, 'assets')).map(posix(stage))
  const broken = await brokenOnLive([...new Set([...assets, ...added])])
  if (broken.length) fail(`라이브에서 파일 대신 HTML이 나오는 이름 ${broken.length}개: ${broken.join(', ')}`)
  console.log(`[deploy-cloudflare] 라이브 확인 끝: ${newMain}, 파일 ${assets.length}개 정상`)
}

if (target === 'game') await deployGame(dir)
else if (!dryRun) upload(dir)
