// 모든 R3F <Canvas>가 공용 렌더러 설정(lib/productCanvas.js)을 거치는지 본다(규칙 3.11 checkShaderErrors, 규칙 3.9 헐 정렬).
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { configureProductRenderer, withProductCanvas } from './productCanvas.js'
import { outlineHullOpaqueSort } from './toon.js'

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..')
function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(abs))
    else if (/\.(js|jsx)$/.test(entry.name) && !/\.test\.(js|jsx)$/.test(entry.name)) out.push(abs)
  }
  return out
}

// `<Canvas` 여는 태그 하나(다음 `>`가 속성 안 화살표 `=>`일 수 있어 중괄호 깊이를 센다).
function canvasTags(src) {
  const tags = []
  for (const m of src.matchAll(/<Canvas\b/g)) {
    let depth = 0
    let i = m.index
    for (; i < src.length; i++) {
      const ch = src[i]
      if (ch === '{') depth++
      else if (ch === '}') depth--
      else if (ch === '>' && depth === 0 && src[i - 1] !== '=') break
    }
    tags.push(src.slice(m.index, i + 1))
  }
  return tags
}

describe('product canvas renderer setup', () => {
  it('every <Canvas in src passes the shared onCreated helper', () => {
    const missing = []
    let count = 0
    for (const abs of walk(SRC)) {
      const file = relative(SRC, abs).replaceAll('\\', '/')
      if (file === 'lib/productCanvas.js') continue // 설명 주석에만 <Canvas가 나온다
      for (const tag of canvasTags(readFileSync(abs, 'utf8'))) {
        count++
        if (!/onCreated=\{(onProductCanvasCreated|withProductCanvas\()/.test(tag)) missing.push(`${file}: ${tag.slice(0, 80)}`)
      }
    }
    expect(count).toBeGreaterThanOrEqual(10)
    expect(missing).toEqual([])
  })

  it('turns shader error checks off in production only and installs the hull opaque sort', () => {
    const prodGl = { debug: { checkShaderErrors: true }, setOpaqueSort: vi.fn() }
    configureProductRenderer(prodGl, { dev: false })
    expect(prodGl.debug.checkShaderErrors).toBe(false)
    expect(prodGl.setOpaqueSort).toHaveBeenCalledWith(outlineHullOpaqueSort)

    const devGl = { debug: { checkShaderErrors: true }, setOpaqueSort: vi.fn() }
    configureProductRenderer(devGl, { dev: true })
    expect(devGl.debug.checkShaderErrors).toBe(true)
    expect(devGl.setOpaqueSort).toHaveBeenCalledWith(outlineHullOpaqueSort)
  })

  it('keeps the canvas own onCreated work', () => {
    const own = vi.fn()
    const state = { gl: { debug: { checkShaderErrors: true }, setOpaqueSort: vi.fn() } }
    withProductCanvas(own)(state)
    expect(own).toHaveBeenCalledWith(state)
    expect(state.gl.setOpaqueSort).toHaveBeenCalledTimes(1)
  })
})
