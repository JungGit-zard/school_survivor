// T6 확장(테스트 페이지 P4): 메타 보기 화면이 계정을 지울 수 있는 화면을 끌어오지 않는다.
// meta.js와 그 보기 버튼들이 여는 모듈을 import 그래프 끝까지 따라가도 로비·설정 모달(계정 삭제·로그아웃)·
// 계정 삭제·타이틀·ReadyGameApp·방문 기록·게시판이 나오지 않아야 한다. 섹션 목록 청크(runUi·cuts·meta·links의
// 정적 import)도 같다. 컷 보기(니쿠오 컷·전환 컷)는 HUD.jsx의 대사 모양을 쓰는데, HUD는 판 화면(GameplayScreen)이
// 어차피 싣는 같은 모듈이고 거기서 설정 창은 inGame(계정 동작 없음)으로만 뜬다 — 그래서 컷 보기는 직접 import만 본다.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = fileURLToPath(new URL('../../../../', import.meta.url))
const IMPORT_RE = /(?:import\s[^'"]*?from\s*|import\s*\(\s*|import\s+|export\s[^'"]*?from\s*)['"]([^'"]+)['"]/g
const STATIC_IMPORT_RE = /(?:^|\n)\s*(?:import\s[^'"]*?from\s*|import\s+|export\s[^'"]*?from\s*)['"]([^'"]+)['"]/g
const FORBIDDEN = /(?:^|\/)(ReadyGameApp|Lobby|TitleScreen|LobbySettingsModal|accountDeletion|firebaseAdminVisitors|firebaseBoard)\.jsx?$/

function resolve(fromAbs, spec) {
  if (!spec.startsWith('.')) return null
  const base = path.resolve(path.dirname(fromAbs), spec)
  for (const candidate of [base, `${base}.js`, `${base}.jsx`, path.join(base, 'index.js')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate
  }
  return null
}

const rel = (abs) => path.relative(SRC, abs).split(path.sep).join('/')

// start에서 닿는 모든 소스 파일. follow(re): 그 파일에서 따라갈 import 모양.
function reach(startRels, re = IMPORT_RE) {
  const seen = new Set()
  const queue = startRels.map((r) => path.join(SRC, r))
  while (queue.length) {
    const file = queue.shift()
    if (seen.has(file)) continue
    seen.add(file)
    if (!/\.(m?js|jsx)$/.test(file)) continue
    const code = fs.readFileSync(file, 'utf8')
    for (const m of code.matchAll(re)) {
      const target = resolve(file, m[1])
      if (target && !seen.has(target)) queue.push(target)
    }
  }
  return [...seen].map(rel)
}

const forbiddenIn = (files) => files.filter((f) => FORBIDDEN.test(f))

describe('P4 meta views stay away from account screens', () => {
  it('the scanner does find them where they are (HUD pulls the in-game settings modal)', () => {
    expect(forbiddenIn(reach(['components/HUD.jsx']))).toContain('components/LobbySettingsModal.jsx')
  })

  it('meta.js and every view it opens never reach Lobby, settings or account deletion', () => {
    const files = reach(['components/testpage/sections/meta.js'])
    expect(files).toEqual(expect.arrayContaining([
      'components/CoinShop.jsx', 'components/MissionCenter.jsx', 'components/UserRanking.jsx', 'components/StageRanking.jsx',
      'components/testpage/views/meta/ConsentView.jsx', 'components/testpage/views/meta/AccountCardView.jsx',
    ]))
    expect(forbiddenIn(files)).toEqual([])
  })

  it('the section list chunk (static imports of the P4 section files) never reaches them either', () => {
    const files = reach([
      'components/testpage/sections/runUi.js', 'components/testpage/sections/cuts.js',
      'components/testpage/sections/meta.js', 'components/testpage/sections/links.js',
    ], STATIC_IMPORT_RE)
    expect(forbiddenIn(files)).toEqual([])
  })

  it('cut and racer views import no account screen directly', () => {
    for (const name of ['NikuoCutView.jsx', 'RideCutView.jsx', 'RacerView.jsx']) {
      const code = fs.readFileSync(path.join(SRC, 'components/testpage/views/meta', name), 'utf8')
      for (const m of code.matchAll(IMPORT_RE)) expect(m[1], `${name} -> ${m[1]}`).not.toMatch(FORBIDDEN)
    }
  })
})
