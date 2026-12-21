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
import { MARKET_FACE_FRAGMENT_SHADER } from '../lib/marketZombieFace.js'
import { FACE_WARN_COLOR, PROJECTILE_FACE_FRAGMENT_SHADER } from '../lib/projectileZombieFace.js'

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

// 그림 규칙(2026-12-21): 일반 좀비 얼굴 셰이더(시장 좀비 E113~E119, 투사체 좀비 E46~E70)도 예고 때 눈이 흰색이다(예전 노란 경고 눈 금지).
// 예고는 모양으로 읽힌다(동공이 사라짐·눈 모양이 바뀜·마네킹 눈 틈이 벌어짐) — 색으로 읽히지 않는다.
describe('zombie face shaders: warning eyes stay white', () => {
  const warnConst = (shader) => {
    const m = shader.match(/const vec3 WARN = (vec3\([^)]*\));/)
    expect(m, 'shader declares one WARN eye colour').not.toBeNull()
    return vec3(m[1])
  }
  // 예고 분기(gWarn > 0.5 ? X : … / gTel ? X : …)가 고르는 색 X. 숫자(굵기·크기)는 빼고 색만 본다.
  const telegraphColours = (shader, test) => [...shader.matchAll(new RegExp(`${test}\\s*\\?\\s*([A-Za-z_][\\w]*|vec3\\([^)]*\\))\\s*:`, 'g'))].map((m) => m[1])

  it.each([['market (E113~E119)', MARKET_FACE_FRAGMENT_SHADER], ['projectile (E46~E70)', PROJECTILE_FACE_FRAGMENT_SHADER]])('%s: the WARN eye colour is pure white and the old yellow is gone', (_, shader) => {
    expect(warnConst(shader)).toEqual([1, 1, 1])
    expect(shader).not.toContain('vec3(1.0, 0.86, 0.1)')
    expect(shader).not.toContain('vec3(1.0, 0.75, 0.45)')
  })

  it('market faces: every telegraph eye colour is WARN, and the warning still reads by shape', () => {
    const picked = telegraphColours(MARKET_FACE_FRAGMENT_SHADER, 'gWarn > 0\\.5')
    expect(picked.length).toBeGreaterThanOrEqual(5)
    expect(picked.filter((c) => c !== 'WARN')).toEqual([])
    expect(MARKET_FACE_FRAGMENT_SHADER).toMatch(/if \(gWarn < 0\.5\) lay\(acc, pupilColor/) // pupils vanish on warning
    expect(MARKET_FACE_FRAGMENT_SHADER).toMatch(/float slit = gWarn > 0\.5 \? 0\.033 : 0\.022;/) // mannequin eye slit opens
  })

  it('projectile faces: every telegraph eye colour is WARN (white), FACE_WARN_COLOR is white, and the warning still reads by shape', () => {
    const picked = [
      ...telegraphColours(PROJECTILE_FACE_FRAGMENT_SHADER, 'gTel'),
      ...telegraphColours(PROJECTILE_FACE_FRAGMENT_SHADER, '\\(gTel && flash < 0\\.5\\)'),
    ]
    expect(picked.length).toBeGreaterThanOrEqual(10)
    expect(picked.filter((c) => c !== 'WARN')).toEqual([])
    expect(FACE_WARN_COLOR).toBe(0xffffff)
    expect(PROJECTILE_FACE_FRAGMENT_SHADER).toMatch(/if \(!gTel\) lay\(acc, vec3\(0\.08\)/) // pupils vanish on warning
    expect(PROJECTILE_FACE_FRAGMENT_SHADER).toMatch(/led = WARN \* \(/) // LED eyes flicker white
  })
})
