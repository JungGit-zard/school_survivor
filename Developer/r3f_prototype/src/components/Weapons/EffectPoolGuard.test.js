// graphics-methodology 3.2·3.3·3.8 감시(2026-12-21): 무기·드랍 이펙트를 사건마다 React로 마운트하거나, 사건마다 재질을 만들지 않는다.
//
// 훑는 파일: components/Weapons/*.jsx, components/Enemies.jsx, components/GoldCoin.jsx.
//  A. React 상태 배열(useState·useDeferredProjectileState)을 .map으로 돌려 컴포넌트를 키로 마운트하면 실패
//     (발사·폭발·드랍마다 마운트 = 커밋·새 ref·새 프레임 콜백). 대신 lib/effectSlotPool.js 고정 슬롯이나 InstancedMesh 풀을 쓴다.
//  B. JSX 안에 재질을 바로 적으면(<meshBasicMaterial …/> 등) 그 컴포넌트가 마운트될 때마다 재질이 새로 생긴다 → 실패.
//     모듈에서 한 번 만들고(lazyWeaponAssets · createSlotMaterials) registerPrewarm으로 진입 때 컴파일한다.
// 꼭 필요한 예외는 아래 표에 이유와 함께 적는다(이유 없는 예외, 이제 없는 곳을 가리키는 예외도 실패).
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const read = (relPath) => readFileSync(join(SRC, relPath), 'utf8')
const SCANNED_FILES = [
  ...readdirSync(join(SRC, 'components/Weapons'))
    .filter((name) => /\.jsx?$/.test(name) && !/\.test\.jsx?$/.test(name))
    .map((name) => `components/Weapons/${name}`),
  'components/Enemies.jsx',
  'components/GoldCoin.jsx',
]

// A의 예외: 'file:상태배열이름' → 이유.
const MAP_EXEMPT = Object.freeze({
  'components/Enemies.jsx:specialEnemies': 'special enemies (bosses, Matilda, event/novel specials) each own a Rapier body, a per-type rig and AI; the crowd itself is already pooled (ZombieInstanceLayer). Not a weapon/drop effect.',
  'components/Enemies.jsx:collapses': 'fallback only: EnemyDeathCollapseLayer pools every death collapse; this list is used only while a Studio part tuning of the collapse items needs the real tree (Studio = game).',
  'components/Enemies.jsx:doges': 'scripted Dancing Doge event (scheduled, a few per run at most), owns a kinematic Rapier body and a health bar — not on the per-kill / per-shot path.',
  'components/Enemies.jsx:chests': 'one treasure chest per Dancing Doge kill (a few per run at most), opened once — not on the per-kill / per-shot path.',
})

// B의 예외: 'file:컴포넌트이름' → 이유. 무기를 집을 때 한 번 마운트되는(사건마다가 아닌) 컴포넌트만 둘 수 있다.
const INLINE_MATERIAL_EXEMPT = Object.freeze({
  'components/Weapons/Inucon.jsx:InuconProceduralFace': 'part of the Inucon companion model, mounted once while Inucon is equipped (remounts only on faint/recover, when the Studio material set swaps) — not per push or per hit.',
  'components/Weapons/Inucon.jsx:InuconModel': 'ghost halo of the Inucon companion model, mounted once while Inucon is equipped (remounts only on faint/recover) — not per push or per hit.',
  'components/Weapons/Inucon.jsx:InuconPushEffect': 'one persistent push ring mounted while Inucon is active; each push replays it by token through refs (no mount per push).',
  'components/Weapons/SchoolBag.jsx:SchoolBagSwing': 'the ruler swing arc is mounted once with the always-mounted SchoolBagSwing weapon and replayed through refs on every swing.',
  'components/Weapons/StudentLantern.jsx:StudentLanternVisual': 'the lantern beam/core shaders are mounted once while the lantern weapon is active and animated through refs/uniforms.',
})

const STATE_DECL = /const\s*\[\s*(\w+)\s*,[^\]]*\]\s*=\s*(?:useState|useDeferredProjectileState)\s*\(/g
const INLINE_MATERIAL = /<(mesh[A-Z]\w*|lineBasic|lineDashed|points|sprite|shader|rawShader)Material\b/g
const COMPONENT_DECL = /(?:function\s+|const\s+)([A-Z]\w*)\s*(?:\(|=)/g

function enclosingComponent(src, index) {
  let name = null
  for (const m of src.matchAll(COMPONENT_DECL)) {
    if (m.index > index) break
    name = m[1]
  }
  return name ?? '(module)'
}

export function scanEffectMounts(files, readSource = read) {
  const failures = []
  for (const file of files) {
    const src = readSource(file)
    for (const decl of src.matchAll(STATE_DECL)) {
      const name = decl[1]
      const mapped = new RegExp(`\\b${name}\\s*(?:\\.\\s*\\w+\\([^)]*\\)\\s*)*\\.\\s*map\\(\\s*\\(?[\\w{}, ]*\\)?\\s*=>\\s*\\(?\\s*<([A-Z]\\w*)`, 'g')
      for (const hit of src.matchAll(mapped)) {
        if (MAP_EXEMPT[`${file}:${name}`]) continue
        const line = src.slice(0, hit.index).split('\n').length
        failures.push(`${file}:${line}: state array ${name} is mapped into <${hit[1]}> — one React mount per event; use a fixed slot pool (lib/effectSlotPool.js) or an InstancedMesh pool`)
      }
    }
    for (const hit of src.matchAll(INLINE_MATERIAL)) {
      const component = enclosingComponent(src, hit.index)
      if (INLINE_MATERIAL_EXEMPT[`${file}:${component}`]) continue
      const line = src.slice(0, hit.index).split('\n').length
      failures.push(`${file}:${line}: <${hit[1]}Material> declared inline in ${component} — a new material per mount; create it once at module level and registerPrewarm it`)
    }
  }
  return failures
}

describe('weapons and drops: no React mount and no material per event', () => {
  it('scans the weapon, enemy-drop and coin files', () => {
    expect(SCANNED_FILES.length).toBeGreaterThan(20)
    expect(SCANNED_FILES).toEqual(expect.arrayContaining(['components/Weapons/Missile.jsx', 'components/Enemies.jsx', 'components/GoldCoin.jsx']))
  })

  it('no state array is mapped into keyed effect components, and no material is declared inline', () => {
    expect(scanEffectMounts(SCANNED_FILES)).toEqual([])
  })

  it('every exemption has a reason and still points at something that exists', () => {
    for (const [key, reason] of [...Object.entries(MAP_EXEMPT), ...Object.entries(INLINE_MATERIAL_EXEMPT)]) {
      expect(typeof reason).toBe('string')
      expect(reason.trim().length, key).toBeGreaterThan(20)
    }
    for (const key of Object.keys(MAP_EXEMPT)) {
      const [file, name] = key.split(':')
      expect(SCANNED_FILES, key).toContain(file)
      expect(read(file), key).toMatch(new RegExp(`\\b${name}\\s*(?:\\.\\s*\\w+\\([^)]*\\)\\s*)*\\.\\s*map\\(`))
    }
    for (const key of Object.keys(INLINE_MATERIAL_EXEMPT)) {
      const [file, component] = key.split(':')
      const src = read(file)
      const found = [...src.matchAll(INLINE_MATERIAL)].some((hit) => enclosingComponent(src, hit.index) === component)
      expect(found, `${key} no longer has an inline material — drop the exemption`).toBe(true)
    }
  })

  it('the guard really fails on a per-event mount and an inline material', () => {
    const fake = {
      'components/Weapons/FooBomb.jsx': [
        "import { useState } from 'react'",
        'function FooBlast({ x }) {',
        '  return <mesh><meshBasicMaterial color="red" transparent /></mesh>',
        '}',
        'export function FooBomb() {',
        '  const [blasts, setBlasts] = useState([])',
        '  return <>{blasts.map((b) => (',
        '    <FooBlast key={b.id} {...b} />',
        '  ))}</>',
        '}',
      ].join('\n'),
      'components/Weapons/FinePool.jsx': [
        'const mats = createSlotMaterials(4, [() => new THREE.MeshBasicMaterial()])',
        'export function FinePool() {',
        "  const pool = useMemo(() => createEffectSlotPool(4, 'fine'), [])",
        '  return <>{pool.slots.map((slot) => <FineSlot key={slot.index} slot={slot} />)}</>',
        '}',
      ].join('\n'),
    }
    expect(scanEffectMounts(Object.keys(fake), (f) => fake[f])).toEqual([
      'components/Weapons/FooBomb.jsx:7: state array blasts is mapped into <FooBlast> — one React mount per event; use a fixed slot pool (lib/effectSlotPool.js) or an InstancedMesh pool',
      'components/Weapons/FooBomb.jsx:3: <meshBasicMaterial> declared inline in FooBlast — a new material per mount; create it once at module level and registerPrewarm it',
    ])
  })
})
