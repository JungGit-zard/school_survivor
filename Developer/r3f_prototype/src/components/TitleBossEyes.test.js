// 2026-12-12 Terry: "타이틀하면서 교장들 눈깔 빨갛게 되는 거 보기 싫다 그랬는데 왜 또 다시 빨갛게 됐어 이거 희게 다시 다 바꿔".
// Every boss the title can show must have eyes that are never red / orange-red at any point of its face animation
// (uWarn 0 → 1), and the principals (B05 교장, B10 교감, B11 원장) must show pure white eyes on the title (calmFace → uWarn 0).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TITLE_DISPLAYABLE_BOSSES } from './TitleScene3D.jsx'
import { B05_FACE_FRAGMENT_SHADER, B12_FACE_FRAGMENT_SHADER } from './MiniBossMesh.jsx'
import { B10_FACE_FRAGMENT_SHADER } from './B10ViceBossMesh.jsx'
import { BOSS_FACE_FRAGMENT_SHADERS } from './BossProceduralFace.jsx'
import { ZOMBIE_PALETTE } from './ZombieMesh.jsx'
import { getMiniBossVisual } from '../lib/miniBossRoster.js'
import { EXPANSION_VISUALS } from '../lib/expansionVisuals.js'

const FACE_SHADER_BY_STYLE = { stern: B05_FACE_FRAGMENT_SHADER, tired: B10_FACE_FRAGMENT_SHADER, merchant: B12_FACE_FRAGMENT_SHADER }
const TITLE_PRINCIPALS = ['B05', 'B10', 'B11']

function isRedish([r, g, b]) {
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const d = max - min
  if (max < 0.35 || d / max < 0.45) return false
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h *= 60; if (h < 0) h += 360
  return h <= 20 || h >= 335 || (h <= 32 && max > 0.85)
}
const hexRgb = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]
function vec3(src) {
  const n = src.match(/vec3\(([^)]*)\)/)[1].split(',').map((s) => Number(s.trim()))
  return n.length === 1 ? [n[0], n[0], n[0]] : n
}
// `vec3 eyeColor = mix(calm, warn, uWarn);` → [calm, warn]; `vec3 eyeColor = vec3(c);` → [c, c]
function eyeMix(shader) {
  const still = shader.match(/vec3 eyeColor = (vec3\([^)]*\));/)
  if (still) return [vec3(still[1]), vec3(still[1])]
  const m = shader.match(/vec3 eyeColor = mix\((vec3\([^)]*\)), (vec3\([^)]*\)), uWarn\);/)
  expect(m, 'face shader has one eyeColor = mix(calm, warn, uWarn)').not.toBeNull()
  return [vec3(m[1]), vec3(m[2])]
}
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

describe('title boss eyes are never red', () => {
  it('the title shows every boss with calmFace (face never switches to the warning eyes)', () => {
    const src = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')
    const bossBlock = src.slice(src.indexOf('function TitleBossZombie('), src.indexOf('export const TITLE_BOSS_SLOTS'))
    const meshes = bossBlock.match(/<ZombieMesh [^>]*\/>/g)
    expect(meshes.length).toBeGreaterThan(0)
    for (const tag of meshes) expect(tag).toContain('calmFace')
  })

  it.each(TITLE_DISPLAYABLE_BOSSES)('%s: no red eye at any face animation phase, principals pure white on the title', (type) => {
    const mini = getMiniBossVisual(type)
    if (mini) {
      const [calm, warn] = eyeMix(FACE_SHADER_BY_STYLE[mini.face])
      for (let i = 0; i <= 20; i += 1) expect(isRedish(lerp(calm, warn, i / 20)), `${type} uWarn ${i / 20}`).toBe(false)
      if (TITLE_PRINCIPALS.includes(type)) expect(calm, `${type} title (calm) eye`).toEqual([1, 1, 1])
    }
    // Fallbacks drawn while the Kenney Mini GLB loads: B10 legacy SDF face, B05 legacy expansion rig.
    if (type === 'B10') {
      const [calm, warn] = eyeMix(B10_FACE_FRAGMENT_SHADER)
      expect(calm).toEqual([1, 1, 1])
      for (let i = 0; i <= 20; i += 1) expect(isRedish(lerp(calm, warn, i / 20))).toBe(false)
    }
    const rig = EXPANSION_VISUALS[type]?.rig
    if (rig) {
      const head = rig.find((g) => g.name === 'head')
      for (const name of ['eyeL', 'eyeR']) expect(head.children.find((c) => c.name === name).color.toLowerCase(), `${type} ${name}`).toBe('#ffffff')
    }
    // Block-mesh bosses: palette eye (emissive 0.9 block) and the procedural face has no warning-eye animation.
    if (!mini) {
      const eye = ZOMBIE_PALETTE[type]?.eye
      if (Number.isFinite(eye)) expect(isRedish(hexRgb(eye)), `${type} palette eye`).toBe(false)
      const face = BOSS_FACE_FRAGMENT_SHADERS[type]
      if (face) expect(face).not.toContain('uWarn')
    }
  })

  // 그림 규칙(2026-12-21 감사): 색 있는·빛나는 눈은 마틸다만. 경고 때 뜨는 눈도 흰색이다(예전 노란 경고 눈 금지).
  it.each([['B05 stern', B05_FACE_FRAGMENT_SHADER], ['B10 tired', B10_FACE_FRAGMENT_SHADER], ['B12 merchant', B12_FACE_FRAGMENT_SHADER]])('%s: warning eyes stay white', (_, shader) => {
    expect(eyeMix(shader)[1]).toEqual([1, 1, 1])
  })

  it('the red-ish check itself catches the old orange-red warning eye and the cream→orange mix', () => {
    expect(isRedish([1.0, 0.478, 0.102])).toBe(true)
    expect(isRedish(lerp([1, 1, 1], [1.0, 0.478, 0.102], 1))).toBe(true)
    expect(isRedish([1, 1, 1])).toBe(false)
    expect(isRedish([1.0, 0.86, 0.1])).toBe(false)
  })
})
