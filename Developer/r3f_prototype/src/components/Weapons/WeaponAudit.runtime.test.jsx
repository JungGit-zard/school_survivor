// @vitest-environment jsdom
// 무기 전수 검열(2026-12-24): 실제 무기 컴포넌트를 R3F 루트에 올리고 게임 시계로 돌려 본다.
// 소스 문자열이 아니라 "맞은 횟수·읽은 능력치·남은 자세"를 관측한다. 무기가 늘어도 카탈로그를 돌므로 그대로 걸린다.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend } from '@react-three/fiber'

const physicsSteps = vi.hoisted(() => new Set())
vi.mock('@react-three/rapier', async () => {
  const React = await import('react')
  return { useBeforePhysicsStep: (cb) => {
    const ref = React.useRef(cb)
    ref.current = cb
    React.useEffect(() => {
      const run = () => ref.current()
      physicsSteps.add(run)
      return () => { physicsSteps.delete(run) }
    }, [])
  } }
})
vi.mock('../../lib/sfxEvents.js', () => ({ emitSfx: vi.fn(), subscribeSfx: vi.fn(() => () => {}) }))
vi.mock('../PlayerMesh.jsx', () => ({ default: () => null }))
vi.mock('../PlayerV9Model.jsx', () => ({ default: () => null }))
vi.mock('../PlayerRosariModel.jsx', () => ({ default: () => null }))
vi.mock('../Player.jsx', () => ({ loadSavedPlayerAppearance: () => 'rosari', resolvePlayerAppearance: (v) => v }))

import * as Weapons from './index.js'
import { useGameStore } from '../../store/useGameStore.js'
import { WEAPON_CATALOG } from '../../lib/weaponCatalog.js'
import { UPGRADE_EFFECTS, applyChibikoAllWeaponBoost, applyUpgradeToWeapon, isUpgradeAvailable } from '../../lib/upgrades.js'
import { applyWeaponPermanentUpgradesToBaseWeapon, getChibikoAllWeaponBoost, getWeaponPermanentUpgradePlan } from '../../lib/weaponPermanentUpgrades.js'
import { bagSwingState, enemyBodies, enemyPool, playerFacing, playerPos } from '../../lib/refs.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import { findNearestUnhitEnemy } from '../../lib/onigiri.js'
import { pickStunGunChainTarget } from '../../lib/stunGun.js'
import { pickStrikeTargets } from './Starlink.jsx'

extend(THREE)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
// 글씨·그라데이션 텍스처를 그리는 무기도 있다 — 아무 그리기 함수나 받아 주는 2D 컨텍스트.
HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {}, data: [], width: 0 })), set: (t, k, v) => { t[k] = v; return true } })

const COMPONENTS = {
  pencilThrow: Weapons.PencilThrow, schoolBag: Weapons.SchoolBagSwing, boxCutter: Weapons.BoxCutterWeapon, tumbler: Weapons.TumblerOrbit,
  scienceFlask: Weapons.ScienceFlaskSplash, bell: Weapons.BellShockwave, stunGun: Weapons.StunGunWeapon, onigiri: Weapons.OnigiiriWeapon,
  miniRosari: Weapons.MiniRosariWeapon, paperPlane: Weapons.PaperPlaneWeapon, chibiko: Weapons.ChibikoWeapon, hanako: Weapons.HanakoWeapon,
  inucon: Weapons.InuconWeapon, guidedMissile: Weapons.GuidedMissile, sharkMissile: Weapons.SharkMissileWeapon, starlink: Weapons.StarlinkWeapon,
  compassBlade: Weapons.CompassBladeWeapon, umbrellaGuard: Weapons.UmbrellaGuardWeapon, eraserBomb: Weapons.EraserBombWeapon,
  studentLantern: Weapons.StudentLanternWeapon, bikittyCutter: Weapons.BikittyCutterWeapon, lineDraw: Weapons.LineDrawWeapon,
}

const roots = []
let savedState = null
beforeEach(() => {
  savedState = useGameStore.getState()
  enemyPool.reset(); enemyBodies.clear()
  playerPos.set(0, 0.32, 0); playerFacing.x = 0; playerFacing.z = 1
  useGameStore.setState({ phase: 'playing', currentStageId: 'stage1' })
})
afterEach(async () => {
  vi.restoreAllMocks()
  for (const root of roots.splice(0)) await act(async () => root.unmount())
  enemyPool.setGlobalHitDispatcher(null)
  enemyPool.reset(); enemyBodies.clear()
  useGameStore.setState(savedState, true)
})

async function mount(element) {
  const root = createRoot(document.createElement('canvas'))
  roots.push(root)
  const gl = { render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(),
    xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
    shadowMap: {}, domElement: document.createElement('canvas'), dispose: vi.fn() }
  root.configure({ gl, frameloop: 'never', size: { width: 100, height: 100, top: 0, left: 0 } })
  let store
  await act(async () => { store = root.render(element) })
  let t = 0
  const run = (seconds, onFrame) => {
    for (let frame = 0; frame < Math.round(seconds * 60); frame += 1) {
      t += 1 / 60
      // 물리는 판이 멈추면 같이 멈춘다(<Physics paused>).
      act(() => { store.getState().advance(t); if (useGameStore.getState().phase === 'playing') for (const step of physicsSteps) step() })
      onFrame?.(t)
    }
  }
  run.visibleMeshes = () => {
    let count = 0
    store.getState().scene.traverseVisible((o) => { if (o.isInstancedMesh ? o.count > 0 : o.isMesh || o.isLine || o.isPoints || o.isSprite) count += 1 })
    return count
  }
  return run
}

const equip = (id, extra = {}) => act(() => useGameStore.setState((s) => ({
  weapons: { ...s.weapons, [id]: { ...WEAPON_CATALOG[id].base, active: true, level: 1, ...extra } },
})))

// 보스·마틸다·도지처럼 풀 밖에 있는 몸 하나.
function addSpecialBody(id, x, z) {
  const body = { hits: 0, _enemyDead: false, isValid: () => true, translation: () => ({ x, y: 0, z }), _enemyHit: () => { body.hits += 1 } }
  enemyBodies.set(id, body)
  return body
}

describe('풀 밖의 몸(보스·마틸다·도지)은 몇 번째로 만나도 같은 간격으로 맞는다', () => {
  it.each([
    ['tumbler', 1.0, 2.5],
    ['compassBlade', 1.15, 2],
  ])('%s: 거리 %s의 몸을 네 번째로 만나도 초당 %s번을 넘지 않는다', async (id, orbitRadius, hitsPerSecond) => {
    useGameStore.setState({ weapons: {} })
    equip(id, { count: 3, durability: 1e9 })
    const Component = COMPONENTS[id]
    const run = await mount(<Component />)
    const hits = []
    for (let n = 0; n < 5; n += 1) {
      const body = addSpecialBody(`special-${n}`, 0, orbitRadius)
      run(6)
      hits.push(body.hits)
      enemyBodies.delete(`special-${n}`)
      body._enemyDead = true
    }
    for (const count of hits) {
      expect(count).toBeGreaterThan(0)
      expect(count, `몸마다 맞은 횟수 ${hits.join(', ')}`).toBeLessThanOrEqual(6 * hitsPerSecond + 1)
    }
  })
})

describe('한 번 휘두른 자는 앞의 몸을 한 번씩만 때린다', () => {
  it('풀 밖의 몸이 다섯이어도 한 번 휘두를 때 한 대씩', async () => {
    useGameStore.setState({ weapons: {} })
    equip('schoolBag')
    const run = await mount(<Weapons.SchoolBagSwing />)
    const bodies = Array.from({ length: 5 }, (_, n) => addSpecialBody(`body-${n}`, 0, 0.6 + n * 0.02))
    vi.mocked(emitSfx).mockClear()
    run(1.7)
    const swings = vi.mocked(emitSfx).mock.calls.filter(([event]) => event.id === 'rulerFire').length
    expect(swings).toBe(1)
    expect(bodies.map((body) => body.hits)).toEqual([1, 1, 1, 1, 1])
  })
})

// 스7 화단(−3.5, −3) 뒤는 로자리 무기가 닿지 않는다(lib/stage7PropProjectileRule.test.js와 같은 자리).
describe('벽 뒤 좀비', () => {
  const WALL = { x: -3.5, z: -4.6 }
  const OPEN = { x: -1.2, z: -4.6 }
  const spawnAt = ({ x, z }) => enemyPool.spawn({ type: 'E01', x, y: 0, z, hp: 100, maxHp: 100 })
  beforeEach(() => {
    useGameStore.setState({ currentStageId: 'stage7' })
    playerPos.set(-3.5, 0.32, -1)
    enemyPool.setGlobalHitDispatcher(() => true)
  })

  it('막힌 타격은 맞은 것으로 세지 않는다: 텀블러가 소리도 내지 않고 닳지도 않는다', async () => {
    enemyPool.setGlobalHitDispatcher(() => false) // 실제 처리기(Enemies.jsx)가 벽 뒤 타격에 돌려주는 답
    spawnAt({ x: -3.5, z: 0 })
    useGameStore.setState({ weapons: {} })
    equip('tumbler', { durability: 3 })
    const run = await mount(<Weapons.TumblerOrbit />)
    vi.mocked(emitSfx).mockClear()
    run(8)
    expect(vi.mocked(emitSfx).mock.calls.map(([event]) => event.id)).toEqual([])
  })

  it('튕김·번짐·낙뢰는 피해를 줄 수 없는 벽 뒤 좀비를 고르지 않는다', () => {
    const hidden = spawnAt(WALL)
    const seen = spawnAt(OPEN)
    const from = { x: -3.3, z: -4.4 }
    expect(findNearestUnhitEnemy(enemyBodies, from.x, from.z, new Set(), 9).generation).toBe(enemyPool.generation[seen.index])
    expect(findNearestUnhitEnemy(enemyBodies, from.x, from.z, new Set(), 9).rb.index).toBe(seen.index)
    expect(pickStunGunChainTarget(from.x, from.z, new Map(), 9).rb.index).toBe(seen.index)
    for (let i = 0; i < 20; i += 1) expect(pickStrikeTargets(9, 2)).toEqual([OPEN].map(({ x, z }) => ({ x: Math.fround(x), z: Math.fround(z) })))
    enemyPool.despawn(seen)
    expect(findNearestUnhitEnemy(enemyBodies, from.x, from.z, new Set(), 9)).toBeNull()
    const boss = addSpecialBody('boss', WALL.x, WALL.z)
    expect(findNearestUnhitEnemy(enemyBodies, from.x, from.z, new Set(), 9)).toBeNull()
    expect(pickStrikeTargets(9, 2)).toEqual([])
    expect(boss.hits + hidden.index).toBeGreaterThanOrEqual(0)
  })
})

// 한 일 = 적을 때린 횟수 + 로자리 체력이 찬 횟수(하나코·이누콘·랜턴).
describe('멈춤·레벨업 화면·버림·다시 받기·다시 시작을 지나도 그대로 움직인다', () => {
  it.each(Object.keys(WEAPON_CATALOG))('%s', async (id) => {
    let work = 0
    enemyPool.setGlobalHitDispatcher(() => { work += 1; return true })
    for (const r of [0.8, 1.3, 2, 3]) for (let i = 0; i < 10; i += 1) {
      const a = i / 10 * Math.PI * 2
      enemyPool.spawn({ type: 'E01', x: Math.sin(a) * r, y: 0, z: Math.cos(a) * r, hp: 1e9, maxHp: 1e9 })
    }
    useGameStore.setState((s) => ({
      weapons: { chibiko: { ...WEAPON_CATALOG.chibiko.base, active: id === 'hanako', level: 1 } },
      player: { ...s.player, hp: 1, maxHp: 1e6 }, godMode: false,
    }))
    const stopWatching = useGameStore.subscribe((s, before) => { if (s.player.hp > before.player.hp) work += 1 })
    const take = () => equip(id, { cooldown: Math.min(WEAPON_CATALOG[id].base.cooldown ?? 3000, 3000) })
    const Component = COMPONENTS[id]
    const span = id === 'hanako' ? 21 : 9
    const worksFor = (run, seconds) => { work = 0; run(seconds); return work }
    try {
      take()
      let run = await mount(<Component />)
      expect(worksFor(run, span), '처음').toBeGreaterThan(0)
      for (const phase of ['paused', 'levelup']) {
        act(() => useGameStore.setState({ phase }))
        expect(worksFor(run, 3), `${phase} 동안`).toBe(0)
        act(() => useGameStore.setState({ phase: 'playing' }))
        expect(worksFor(run, span), `${phase} 뒤`).toBeGreaterThan(0)
      }
      // 한창 때리는 순간에 교체 카드로 버린다 → 날아가던 것이 끝나면 때리지도, 그림이 남지도 않는다.
      work = 0
      for (let guard = 0; guard < span * 60 && work === 0; guard += 1) run(1 / 60)
      equip(id, { active: false, level: 0 })
      run(12)
      expect(worksFor(run, 5), '버린 뒤').toBe(0)
      expect(run.visibleMeshes(), '버린 뒤 남은 그림').toBe(0)
      take()
      expect(worksFor(run, span), '다시 받은 뒤').toBeGreaterThan(0)
      // 다시 시작·다음 스테이지 = 무기 컴포넌트가 새로 붙는다(gameKey).
      await act(async () => roots.pop().unmount())
      expect(bagSwingState.active).toBe(false)
      run = await mount(<Component />)
      expect(worksFor(run, span), '다시 시작한 뒤').toBeGreaterThan(0)
    } finally { stopWatching() }
  }, 60_000)
})

describe('무기를 버리면 자세가 남지 않는다', () => {
  it('30cm 자를 휘두르는 도중 버려도 로자리 팔이 휘두르는 자세로 굳지 않는다', async () => {
    useGameStore.setState({ weapons: {} })
    equip('schoolBag')
    const run = await mount(<Weapons.SchoolBagSwing />)
    addSpecialBody('boss', 0, 0.8)
    let swung = false
    run(3, () => { if (bagSwingState.active) swung = true })
    expect(swung).toBe(true)
    // 휘두르는 순간까지 돌린 뒤 교체 카드로 버린다.
    for (let i = 0; i < 200 && !bagSwingState.active; i += 1) run(1 / 60)
    expect(bagSwingState.active).toBe(true)
    act(() => useGameStore.setState((s) => ({ weapons: { ...s.weapons, schoolBag: { ...s.weapons.schoolBag, active: false } } })))
    run(1)
    expect(bagSwingState.active).toBe(false)
  })
})

describe('치비코를 버리면', () => {
  const bag = (ids) => Object.fromEntries(ids.map((id) => [id, id === 'chibiko'
    ? { ...WEAPON_CATALOG.chibiko.base, active: true, level: 1 }
    : applyChibikoAllWeaponBoost({ ...WEAPON_CATALOG[id].base, active: true, level: 1 }, 0.1)]))

  it('다른 무기의 응원 강화도 같이 끝난다', () => {
    const ids = ['pencilThrow', 'schoolBag', 'boxCutter', 'chibiko', 'tumbler', 'bell', 'stunGun', 'onigiri', 'inucon', 'eraserBomb']
    useGameStore.setState((s) => ({
      weapons: { ...s.weapons, ...bag(ids) }, player: { ...s.player, level: 20 }, pendingWeaponReplacement: { upgradeKey: 'acquireLineDraw' },
    }))
    expect(useGameStore.getState().weapons.bell.damage).toBeCloseTo(11, 3)
    expect(useGameStore.getState().confirmWeaponReplacement('chibiko')).toBe(true)
    const { weapons } = useGameStore.getState()
    expect(weapons.lineDraw.active).toBe(true)
    for (const id of ids) if (id !== 'chibiko') {
      expect(weapons[id].chibikoBoostApplied, id).toBeUndefined()
      if (WEAPON_CATALOG[id].base.damage) expect(weapons[id].damage, id).toBeCloseTo(WEAPON_CATALOG[id].base.damage, 2)
    }
  })

  it('새 무기가 요구하는 짝은 버릴 수 없다 — 버린 무기만 잃고 아무것도 못 받는 교체를 막는다', () => {
    const fillers = ['chibiko', 'schoolBag', 'boxCutter', 'pencilThrow', 'tumbler', 'bell', 'stunGun', 'onigiri', 'inucon', 'eraserBomb']
    const cards = Object.entries(UPGRADE_EFFECTS).filter(([, e]) => e.requiresActiveWeapon ? e.kind === 'acquire' : e.requiresActiveWeapons)
    expect(cards.length).toBeGreaterThanOrEqual(3)
    for (const [upgradeKey, effect] of cards) {
      for (const partner of [effect.requiresActiveWeapon, ...(effect.requiresActiveWeapons ?? [])].filter(Boolean)) {
        useGameStore.setState((s) => ({
          weapons: { ...Object.fromEntries(Object.entries(s.weapons).map(([id, w]) => [id, { ...w, active: false }])), ...bag(fillers) },
          player: { ...s.player, level: 20 }, pendingWeaponReplacement: { upgradeKey },
        }))
        expect(useGameStore.getState().confirmWeaponReplacement(partner), `${upgradeKey} ← ${partner}`).toBe(false)
        expect(useGameStore.getState().weapons[partner].active).toBe(true)
        expect(useGameStore.getState().confirmWeaponReplacement('tumbler'), upgradeKey).toBe(true)
        expect(useGameStore.getState().weapons[effect.weapon].active).toBe(true)
      }
    }
  })

  it('치비코 없이는 쉬는 하나코의 강화 카드가 뜨지 않는다', () => {
    const hanako = { ...WEAPON_CATALOG.hanako.base, active: true, level: 1 }
    expect(isUpgradeAvailable(UPGRADE_EFFECTS.hanakoUpgrade, 20, { hanako, chibiko: { active: true } })).toBe(true)
    expect(isUpgradeAvailable(UPGRADE_EFFECTS.hanakoUpgrade, 20, { hanako, chibiko: { active: false } })).toBe(false)
  })
})

// 영구 강화 Lv10이 파는 약속(금화 8000)이 판에서 실제로 일어나는가.
describe('영구 강화 Lv10 효과', () => {
  const equipPermanent = (id) => {
    useGameStore.setState({ weapons: {} })
    equip(id, applyWeaponPermanentUpgradesToBaseWeapon(id, WEAPON_CATALOG[id].base, 10))
  }
  const crowd = (r = 0.9) => enemyPool.spawn({ type: 'E01', x: 0, y: 0, z: r, hp: 1e9, maxHp: 1e9 })

  it('전기충격기: 걸리면 밀지 않고 제자리에 세우고, 안 걸리면 평소처럼 민다', async () => {
    equipPermanent('stunGun')
    crowd()
    const impacts = []
    enemyPool.setGlobalHitDispatcher((index, generation, damage, impact) => { impacts.push([impact.knockback, impact.knockbackMs]); return true })
    const run = await mount(<Weapons.StunGunWeapon />)
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.99)
    run(3.6)
    random.mockReturnValue(0)
    run(3.2)
    expect(impacts).toEqual([[2.2, 80], [0, 600]])
  })

  it('고장 난 스타링크: 걸리면 피해 절반·반경 60%의 작은 낙뢰가 하나 더 떨어진다', async () => {
    equipPermanent('starlink')
    crowd()
    const damages = []
    enemyPool.setGlobalHitDispatcher((index, generation, damage) => { damages.push(damage); return true })
    const run = await mount(<Weapons.StarlinkWeapon />)
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.99)
    run(6.5)
    expect(damages).toEqual([30.2])
    random.mockReturnValue(0)
    run(5)
    expect(damages).toEqual([30.2, 30.2, 15.1])
  })

  it('학생용 랜턴: 빛에 맞은 적에게 10% 확률 둔화를 실어 보낸다', async () => {
    equipPermanent('studentLantern')
    crowd()
    const impacts = []
    enemyPool.setGlobalHitDispatcher((index, generation, damage, impact) => { impacts.push([impact.slowChance, impact.slowMs]); return true })
    const run = await mount(<Weapons.StudentLanternWeapon />)
    run(9)
    expect(impacts.length).toBeGreaterThan(5)
    expect(new Set(impacts.map(String))).toEqual(new Set(['0.1,1000']))
  })

  it('지우개 폭탄: 터진 자리에 2초짜리 둔화 장판이 남고, 밖의 좀비는 느려지지 않는다', async () => {
    equipPermanent('eraserBomb')
    const inside = crowd(1)
    const outside = enemyPool.spawn({ type: 'E01', x: 6, y: 0, z: -6, hp: 1e9, maxHp: 1e9 })
    enemyPool.setGlobalHitDispatcher(() => true)
    const run = await mount(<Weapons.EraserBombWeapon />)
    let slowed = 0
    run(12, () => {
      if (enemyPool.slowTimer?.[inside.index] > 0) slowed += 1
      expect(enemyPool.slowTimer?.[outside.index] ?? 0).toBe(0)
      if (enemyPool.slowTimer) enemyPool.slowTimer.fill(0)
    })
    expect(slowed / 60).toBeGreaterThan(1.8)
    expect(slowed / 60).toBeLessThan(2.7)
  })
})

// 실제 컴포넌트가 도는 동안 읽은 능력치 이름을 모은다. 아무도 읽지 않는 능력치는 "효과 없음"이다.
async function collectStatsReadInPlay(id) {
  const reads = new Set()
  const base = { ...WEAPON_CATALOG[id].base, active: true, level: 5, permanentUpgradeLevel: 10 }
  // 확률 능력치는 있어야 읽히는 갈래가 돌므로 영구 강화 Lv10 값을 얹는다.
  Object.assign(base, applyWeaponPermanentUpgradesToBaseWeapon(id, base, 10))
  const weapon = new Proxy(base, { get(target, key) { if (typeof key === 'string') reads.add(key); return target[key] } })
  useGameStore.setState({ weapons: { [id]: weapon, ...(id === 'hanako' ? { chibiko: { ...WEAPON_CATALOG.chibiko.base, active: true, level: 1 } } : {}) } })
  enemyPool.setGlobalHitDispatcher(() => true)
  for (const r of [0.8, 1.3, 2, 3]) for (let i = 0; i < 10; i += 1) {
    const a = i / 10 * Math.PI * 2
    enemyPool.spawn({ type: 'E01', x: Math.sin(a) * r, y: 0, z: Math.cos(a) * r, hp: 1e9, maxHp: 1e9 })
  }
  const Component = COMPONENTS[id]
  const run = await mount(<Component />)
  run(22)
  return reads
}

const statDiff = (before, after) => [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => before[key] !== after[key])

describe('돈·카드로 산 강화는 게임이 실제로 읽는 능력치를 바꾼다', () => {
  it.each(Object.keys(WEAPON_CATALOG))('%s', async (id) => {
    const reads = await collectStatsReadInPlay(id)
    const dead = []
    const sameLevels = []

    if (getWeaponPermanentUpgradePlan(id)) {
      let previous = WEAPON_CATALOG[id].base
      for (let level = 1; level <= 10; level += 1) {
        const next = applyWeaponPermanentUpgradesToBaseWeapon(id, WEAPON_CATALOG[id].base, level)
        const changed = statDiff(previous, next).filter((key) => reads.has(key))
        // 치비코 Lv2·6·9는 자기 능력치가 아니라 다른 무기에 주는 응원을 키운다.
        const cheer = id === 'chibiko' && getChibikoAllWeaponBoost(level) !== getChibikoAllWeaponBoost(level - 1)
        if (changed.length === 0 && !cheer) sameLevels.push(level)
        previous = next
      }
      expect(sameLevels, sameLevels.map((level) => `영구 Lv${level} ${getWeaponPermanentUpgradePlan(id).levels[level].summary}`).join(' / ')).toEqual([])
    }

    for (const permanent of [0, 10]) {
      const base = { ...applyWeaponPermanentUpgradesToBaseWeapon(id, WEAPON_CATALOG[id].base, permanent), active: true, level: 1 }
      const cards = Object.entries(UPGRADE_EFFECTS).filter(([, effect]) => effect.weapon === id && effect.kind !== 'acquire')
      // 카드를 어떤 순서로 골라도 뜨는 카드는 늘 무언가를 바꿔야 한다(레벨 4칸의 모든 순서).
      const walk = (weapon) => {
        for (const [key, effect] of cards) {
          if (!isUpgradeAvailable(effect, 50, { [id]: weapon })) continue
          const next = applyUpgradeToWeapon(weapon, effect)
          if (statDiff(weapon, next).filter((stat) => stat !== 'level' && (reads.has(stat) || id === 'hanako')).length === 0) dead.push(`카드 ${key} (무기 Lv${weapon.level}, 영구 Lv${permanent})`)
          walk(next)
        }
      }
      walk(base)
    }
    expect([...new Set(dead)]).toEqual([])
  }, 60_000)
})
