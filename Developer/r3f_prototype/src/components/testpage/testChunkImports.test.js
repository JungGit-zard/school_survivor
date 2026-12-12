// T6 (테스트 페이지 P0, 패키지마다 확장): 테스트 청크가 계정·저장 화면을 끌어오지 않는지 정적으로 본다.
// 로비·타이틀·설정 모달(계정 삭제·로그아웃)·ReadyGameApp·방문 기록·게시판·동의 기록이 들어오면 실패한다.
// App.jsx는 TestPage를 lazy()로만 부른다. 브라우저 저장소는 쓰지 않는다.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = fileURLToPath(new URL('../../', import.meta.url))
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8')

function listFiles(dir) {
  const out = []
  for (const entry of fs.readdirSync(path.join(SRC, dir), { withFileTypes: true })) {
    const rel = path.posix.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...listFiles(rel))
    else if (/\.(m?js|jsx)$/.test(entry.name) && !/\.test\./.test(entry.name)) out.push(rel)
  }
  return out
}

const OPTIONAL_LIBS = ['lib/qaBodyControls.js', 'lib/qaRunBuild.js', 'lib/qaLevelup.js']
const CHUNK_FILES = [
  'components/TestPage.jsx',
  ...listFiles('components/testpage'),
  ...fs.readdirSync(path.join(SRC, 'lib')).filter((name) => /^qaTest.*\.js$/.test(name) && !/\.test\./.test(name)).map((name) => `lib/${name}`),
  ...OPTIONAL_LIBS.filter((rel) => fs.existsSync(path.join(SRC, rel))),
]

const FORBIDDEN_IMPORTS = [
  /ReadyGameApp(\.jsx)?['"]/, /\/Lobby(\.jsx)?['"]/, /TitleScreen(\.jsx)?['"]/, /LobbySettingsModal(\.jsx)?['"]/,
  /accountDeletion(\.js)?['"]/, /firebaseAdminVisitors(\.js)?['"]/, /firebaseBoard(\.js)?['"]/,
]
const IMPORT_RE = /(?:import\s[^'"]*?from\s*|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g
const STORAGE_RE = /\b(?:localStorage|sessionStorage|indexedDB)\b/

describe('test page chunk imports', () => {
  it('covers the P0 files', () => {
    expect(CHUNK_FILES).toEqual(expect.arrayContaining([
      'components/TestPage.jsx', 'components/testpage/QaRunPanel.jsx', 'components/testpage/sections/index.js',
      'lib/qaTestActions.js', 'lib/qaTestBridge.js',
    ]))
  })

  it.each(CHUNK_FILES)('%s imports no account, save or lobby screen and no browser storage', (rel) => {
    const code = read(rel)
    const specifiers = [...code.matchAll(IMPORT_RE)].map((m) => `'${m[1]}'`)
    for (const spec of specifiers) {
      for (const forbidden of FORBIDDEN_IMPORTS) expect(spec, `${rel} imports ${spec}`).not.toMatch(forbidden)
    }
    expect(code).not.toMatch(/recordConsent/)
    expect(code).not.toMatch(STORAGE_RE)
  })

  it('App.jsx loads TestPage only through lazy()', () => {
    const app = read('App.jsx')
    expect(app).toMatch(/lazy\(\(\) => import\('\.\/components\/TestPage\.jsx'\)\)/)
    expect(app).not.toMatch(/^import\s[^\n]*TestPage/m)
  })
})
