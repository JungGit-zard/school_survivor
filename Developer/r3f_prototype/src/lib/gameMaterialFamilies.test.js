// 게임 재질 규칙(docs/graphics-methodology.md 3.12): 게임 청크(GameCanvas.jsx에서 닿는 파일)는 툰·basic·프로젝트 셰이더 재질만 쓴다.
// Standard/Physical/Lambert/Phong/Matcap은 프로그램 변형을 늘리고 폰에서 비싸다. 새 예외는 이유와 함께 EXEMPT에 적는다.
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const rel = (abs) => relative(SRC, abs).replaceAll('\\', '/')
const read = (relPath) => readFileSync(join(SRC, relPath), 'utf8')

// 같은 정적·동적 import 훑기(components/bossProps/StagePrewarmCoverage.test.js reachableFrom과 같은 규칙).
function reachableFrom(rootRel) {
  const seen = new Set()
  const queue = [rootRel]
  const resolveImport = (fromRel, spec) => {
    const base = join(SRC, dirname(fromRel), spec)
    for (const cand of [base, `${base}.js`, `${base}.jsx`, join(base, 'index.js')]) if (existsSync(cand) && /\.(js|jsx)$/.test(cand)) return rel(cand)
    return null
  }
  while (queue.length) {
    const file = queue.shift()
    if (seen.has(file)) continue
    seen.add(file)
    const src = read(file)
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;'"]*?from\s*['"](\.[^'"]+)['"]|(?:^|\n)\s*import\s*['"](\.[^'"]+)['"]|\bimport\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
      const target = resolveImport(file, m[1] ?? m[2] ?? m[3])
      if (target && !seen.has(target)) queue.push(target)
    }
  }
  return seen
}

const FORBIDDEN = /new THREE\.(MeshStandard|MeshPhysical|MeshLambert|MeshPhong|MeshMatcap)Material\(|<mesh(Standard|Physical|Lambert|Phong|Matcap)Material\b/

// 임시 예외(이유): 바닥은 Lambert + 구운 라이트맵(stageFloorLightBake)이다 — 툰 램프로 옮기는 일은 따로 한다.
const EXEMPT = Object.freeze({
  'components/ClassroomFloor.jsx': 'floor/wall Lambert with baked light map — temporary',
  'components/IndoorFloorArt.jsx': 'floor art Lambert with baked light map — temporary',
})

function findForbiddenGameMaterials(files, readSource = read) {
  return files.filter((file) => !EXEMPT[file] && !/\.test\.(js|jsx)$/.test(file) && FORBIDDEN.test(readSource(file)))
}

describe('game material families (rule 3.12)', () => {
  const reach = [...reachableFrom('components/GameCanvas.jsx')]

  it('every file reachable from the game canvas uses only toon, basic or project shader materials', () => {
    expect(reach.length).toBeGreaterThan(300)
    expect(findForbiddenGameMaterials(reach)).toEqual([])
    for (const file of Object.keys(EXEMPT)) expect(reach).toContain(file)
  })

  it('catches a forbidden material (the guard really fails)', () => {
    const fake = { 'components/Fake.jsx': '<meshStandardMaterial color="red" />', 'lib/fake.js': 'new THREE.MeshLambertMaterial({})', 'lib/ok.js': 'new THREE.MeshToonMaterial({})' }
    expect(findForbiddenGameMaterials(Object.keys(fake), (f) => fake[f])).toEqual(['components/Fake.jsx', 'lib/fake.js'])
  })
})
