// 2026-12-13 보스 공격 소품 W2(B03 체육 · B04 주방장) 고정 — plan_v2 공통 규칙 1~13.
// 타이밍은 판정 lib 값 그대로, 크기 ≤ 판정, 외곽선 1.08은 단단한 소품에만, Math.random·collider 없음, 풀 상한 고정.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { B03_DODGEBALL_BALL_RADIUS, B03_DODGEBALL_TELEGRAPH_MS, B03_DODGEBALL_TOTAL_MS, getB03DodgeballDistance } from '../../lib/b03WhistleDodgeball.js'
import {
  B03_SHUTTLE_LANE_WIDTH, advanceB03ShuttleRun, createB03ShuttleRunState, getB03ShuttleRunLaneGeometry, startB03ShuttleRun,
} from '../../lib/b03ShuttleRun.js'
import {
  B04_SOUP_BLAST_EXPLOSION_MS, B04_SOUP_BLAST_RADIUS, B04_SOUP_BLAST_TELEGRAPH_MS, advanceB04SoupBlast, createB04SoupBlastState, startB04SoupBlast,
} from '../../lib/b04SoupBlast.js'
import {
  B04_SOUP_CHAIN_COUNT, advanceB04SoupChain, createB04SoupChainState, getB04SoupChainCircleStage, getB04SoupChainExplodeMs, startB04SoupChain,
} from '../../lib/b04SoupChain.js'
import { B04_PAN_EGG_FLIGHT_MS } from '../../lib/b04PanFlip.js'
import { CHEF_PHASE1, CHEF_PHASE2, CHEF_TELEGRAPH } from '../../lib/chefBossPhase.js'
import { CHEF_INGREDIENT_KINDS, ENEMY_PROJECTILE_KIND_KNIFE, chefIngredientKindAt } from '../../lib/enemyProjectilePool.js'
import * as B03 from './B03Props.jsx'
import * as B04 from './B04Props.jsx'
import { getRegisteredPrewarm, selectStagePrewarms } from '../../lib/runtimePrewarm.js'
import { getStageRunProfile } from '../../lib/stageRunProfile.js'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const b03Source = read('./B03Props.jsx')
const b04Source = read('./B04Props.jsx')
const visualsSource = read('../BossSpecialVisuals.jsx')
const meshSource = read('../ZombieMesh.jsx')
const layerSource = read('../PooledEnemyProjectileLayer.jsx')
const materialsSource = read('../../lib/chefIngredientMaterials.js')
// 보스 시각 배율: Enemy EnemyVisual cs·0.333 = scale 2.00 × ENEMY_SIZE_MULTIPLIER 4/3 × 0.333.
const BOSS_VISUAL_SCALE = 2.0 * (4 / 3) * 0.333
const fnBody = (source, name) => {
  const start = source.indexOf(`export function ${name}(`)
  if (start < 0) return ''
  // 최상위 함수는 0열의 `}`로 닫힌다.
  return source.slice(start, source.indexOf('\n}\n', start) + 2)
}

describe('B03 피구공 안기 (손 공 ↔ 레인 공)', () => {
  it('holds exactly 3 balls (L 1 · R 2) at the rule radius, built at mount, outline 1.08', () => {
    expect(B03.B03_HELD_BALLS.L.map((b) => b.lane)).toEqual([0])
    expect(B03.B03_HELD_BALLS.R.map((b) => b.lane).sort()).toEqual([1, 2])
    expect(b03Source).toContain('new THREE.SphereGeometry(B03_DODGEBALL_BALL_RADIUS, 16, 12)')
    expect(B03.B03_PROP_OUTLINE).toBe(1.08)
    // 공 색 = 던진 공 색(같은 공이다).
    expect(visualsSource).toContain(`const BALL_RED = 0x${B03.B03_DODGEBALL_COLOR.toString(16)}`)
    // 공끼리 겹치지 않는다(메시 단위 반지름 = 0.26 / 0.888).
    const r = B03_DODGEBALL_BALL_RADIUS / BOSS_VISUAL_SCALE
    const pts = [...B03.B03_HELD_BALLS.L, ...B03.B03_HELD_BALLS.R].map((b) => b.meshPoint)
    for (let i = 0; i < pts.length; i += 1) for (let j = i + 1; j < pts.length; j += 1) {
      expect(Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1], pts[i][2] - pts[j][2])).toBeGreaterThanOrEqual(2 * r - 0.01)
    }
    // 가슴 앞면(z 0.32) 밖.
    for (const p of pts) expect(p[2] - r).toBeGreaterThanOrEqual(0.32)
  })

  it('arm-local ball positions land back on the chest points under the hug pose', () => {
    const shoulder = { L: [-0.55, 0.57, 0], R: [0.55, 0.57, 0] }
    for (const side of ['L', 'R']) {
      const armZ = side === 'L' ? B03.B03_DODGEBALL_HUG_POSE.armLZ : B03.B03_DODGEBALL_HUG_POSE.armRZ
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(B03.B03_DODGEBALL_HUG_POSE.armX, 0, armZ))
      for (const ball of B03.B03_HELD_BALLS[side]) {
        const v = new THREE.Vector3(...ball.local).applyQuaternion(q).add(new THREE.Vector3(...shoulder[side]))
        expect(v.x).toBeCloseTo(ball.meshPoint[0], 6)
        expect(v.y).toBeCloseTo(ball.meshPoint[1], 6)
        expect(v.z).toBeCloseTo(ball.meshPoint[2], 6)
      }
    }
  })

  it('hand balls hide on the exact frame the lane balls appear (900 ms), and never both/neither while active', () => {
    const refs = { dodgeRef: { current: { active: true, elapsedMs: 0 } } }
    const sample = B03.getB03PropFrameSample(refs)
    expect(B03.getB03PropFrameSample(refs)).toBe(sample)
    const times = [0, 1, 120, 450, 899, 899.9, 900, 900.1, 1000, 1500, B03_DODGEBALL_TOTAL_MS - 1]
    for (const t of times) {
      refs.dodgeRef.current.elapsedMs = t
      B03.sampleB03Frame(sample, refs)
      const held = B03.isB03HeldBallVisible(sample)
      const lane = getB03DodgeballDistance(t) != null
      expect(held).toBe(!lane)
      expect(held).toBe(t < B03_DODGEBALL_TELEGRAPH_MS)
    }
    refs.dodgeRef.current.active = false
    B03.sampleB03Frame(sample, refs)
    expect(B03.isB03HeldBallVisible(sample)).toBe(false)
  })

  it('arm pose clock is the same sampled rule clock (fallback = pose age when no game Provider)', () => {
    const refs = { dodgeRef: { current: { active: true, elapsedMs: 640 } } }
    const sample = B03.getB03PropFrameSample(refs)
    B03.sampleB03Frame(sample, refs)
    expect(B03.getB03DodgePoseMs(refs, 99)).toBe(640)
    expect(B03.getB03DodgePoseMs(null, 99)).toBe(99)
    refs.dodgeRef.current.active = false
    B03.sampleB03Frame(sample, refs)
    expect(B03.getB03DodgePoseMs(refs, 99)).toBe(99)
    const whistle = meshSource.slice(meshSource.indexOf("} else if (animPhase === 'whistle') {"), meshSource.indexOf("} else if (animPhase === 'panFlip') {"))
    expect(whistle).toContain('getB03DodgePoseMs(heldPropsOn ? bossPropRefs : null, ageMs)')
    expect(whistle).toContain('whistleMs < B03_DODGEBALL_TELEGRAPH_MS')
    expect(whistle).toContain('B03_DODGEBALL_SCATTER_MS')
    // 안기 = 두 팔 정면 근처, 흩뿌리기 = 바깥으로 편다.
    expect(Math.abs(B03.B03_DODGEBALL_HUG_POSE.armX + Math.PI / 2)).toBeLessThan(0.3)
    expect(B03.B03_DODGEBALL_SCATTER_POSE.armLZ).toBeLessThan(B03.B03_DODGEBALL_HUG_POSE.armLZ)
    expect(B03.B03_DODGEBALL_SCATTER_POSE.armRZ).toBeGreaterThan(B03.B03_DODGEBALL_HUG_POSE.armRZ)
  })
})

describe('B03 셔틀런 라바콘', () => {
  const started = () => startB03ShuttleRun(createB03ShuttleRunState(), 'thirty', { laneZ: 1.5, startX: -2, endX: 5.1 })

  it('cone total height ≤ 0.4 and every cone base sits outside the lane rectangle at its end corners', () => {
    expect(B03.B03_CONE_TOTAL_HEIGHT).toBeLessThanOrEqual(0.4)
    const st = started()
    const spots = B03.getB03ConeSpots(st)
    expect(spots).toHaveLength(B03.B03_CONE_COUNT)
    const { centerX, length } = getB03ShuttleRunLaneGeometry(st.startX, st.endX)
    const half = B03.B03_CONE.plinthSize / 2
    for (const s of spots) {
      expect(Math.abs(s.x - centerX) - half).toBeGreaterThan(length / 2)
      expect(Math.abs(s.z - st.laneZ) - half).toBeGreaterThan(B03_SHUTTLE_LANE_WIDTH / 2)
      // 모서리 바로 바깥(0.3 이내).
      expect(Math.abs(s.x - centerX) - length / 2).toBeLessThan(0.3)
    }
  })

  it('moves with the third lane (HP 30% retelegraph) and disappears when idle', () => {
    let st = started()
    st = advanceB03ShuttleRun(st, 1250, { playerZ: -3, halfZ: 10 })
    st = advanceB03ShuttleRun(st, st.passDurationMs * 2 + 1, { playerZ: -3, halfZ: 10 })
    expect(st.phase).toBe('retelegraph')
    const spots = B03.getB03ConeSpots(st)
    expect(spots[0].z).toBeCloseTo(st.laneZ - B03_SHUTTLE_LANE_WIDTH / 2 - B03.B03_CONE.gap)
    expect(st.laneZ).toBeCloseTo(1.5 - 1.6)
    expect(B03.getB03ConeSpots(createB03ShuttleRunState())).toBe(null)
    expect(B03.getB03ConeSpots(null)).toBe(null)
  })
})

describe('B04 국자·국물 소품 (대폭발·연쇄)', () => {
  const kit = () => B04.createB04SoupPropKit({ bodyMat: new THREE.MeshBasicMaterial(), outlineMat: new THREE.MeshBasicMaterial({ side: THREE.BackSide }), shadowMat: B04.createB04SoupShadowMaterial() })
  const ladleY = (k, i) => { const m = new THREE.Matrix4(); k.ladle.getMatrixAt(i, m); return new THREE.Vector3().setFromMatrixPosition(m).y }
  const circles = [{ x: 3, z: 0, radius: 1.1 }, { x: -3, z: 0, radius: 1.1 }, { x: 0, z: 3.2, radius: 1.1 }]

  it('ladle floor footprint stays inside the 1.1 hit circle (also with the 1.08 outline hull)', () => {
    const g = B04.createB04LadleGeometry()
    const pos = g.attributes.position
    let maxR = 0
    let minY = Infinity
    for (let i = 0; i < pos.count; i += 1) {
      maxR = Math.max(maxR, Math.hypot(pos.getX(i), pos.getZ(i)))
      minY = Math.min(minY, pos.getY(i))
    }
    expect(maxR * B04.B04_PROP_OUTLINE).toBeLessThanOrEqual(B04_SOUP_BLAST_RADIUS)
    expect(minY).toBeGreaterThan(-0.01)
    expect(g.attributes.color).toBeTruthy()
    g.dispose()
  })

  it('pool caps are fixed (6 ladles) and only the ladle has an outline hull', () => {
    const k = kit()
    expect(B04.B04_SOUP_PROP_SLOTS).toBe(6)
    expect(k.ladle.instanceMatrix.count).toBe(6)
    expect(k.ladleOutline.instanceMatrix.count).toBe(6)
    expect(k.bubbles.instanceMatrix.count).toBe(6 * B04.B04_BUBBLES_PER_SLOT)
    expect(k.scallions.instanceMatrix.count).toBe(6 * B04.B04_SCALLIONS_PER_SLOT)
    expect(k.splash.instanceMatrix.count).toBe(6 * B04.B04_SPLASH_PER_SLOT)
    expect(k.shadows).toHaveLength(6)
    const outlined = k.objects.filter((o) => /outline/.test(o.name)).map((o) => o.name)
    expect(outlined).toEqual(['b04-soup-ladle-outline'])
    for (const o of [k.ladle, k.ladleOutline, k.bubbles, k.scallions, k.splash]) {
      expect(o.frustumCulled).toBe(false)
      expect(o.userData).toMatchObject({ studioNonTunable: true, studioNonFocusable: true })
    }
  })

  it('soup blast: shadow only until 150 ms before the blast, ladle lands exactly at 1200 ms, splash for the 250 ms explosion', () => {
    const k = kit()
    let blast = startB04SoupBlast(createB04SoupBlastState(), circles)
    blast = advanceB04SoupBlast(blast, B04_SOUP_BLAST_TELEGRAPH_MS - B04.B04_LADLE_LEAD_MS - 1)
    B04.writeB04SoupPropFrame(k, blast, null)
    expect(k.ladle.count).toBe(0)
    expect(k.shadows.filter((s) => s.visible)).toHaveLength(3)
    expect(k.bubbles.count).toBe(3 * B04.B04_BUBBLES_PER_SLOT)
    expect(k.scallions.count).toBe(3 * B04.B04_SCALLIONS_PER_SLOT)
    expect(k.splash.count).toBe(0)
    for (const s of k.shadows.filter((x) => x.visible)) expect(s.scale.x).toBeLessThanOrEqual(B04.B04_SHADOW_MAX_RADIUS)
    blast = advanceB04SoupBlast(blast, 1)
    B04.writeB04SoupPropFrame(k, blast, null)
    expect(k.ladle.count).toBe(3)
    expect(k.ladleOutline.count).toBe(3)
    expect(ladleY(k, 0)).toBeCloseTo(B04.B04_LADLE_DROP_HEIGHT)
    blast = advanceB04SoupBlast(blast, B04.B04_LADLE_LEAD_MS - 1)
    B04.writeB04SoupPropFrame(k, blast, null)
    expect(ladleY(k, 0)).toBeLessThan(0.001)
    blast = advanceB04SoupBlast(blast, 1)
    expect(blast.phase).toBe('explode')
    B04.writeB04SoupPropFrame(k, blast, null)
    expect(ladleY(k, 0)).toBe(0)
    expect(k.splash.count).toBe(3 * B04.B04_SPLASH_PER_SLOT)
    expect(k.bubbles.count).toBe(0)
    expect(k.shadows.filter((s) => s.visible)).toHaveLength(0)
    // 튐 방울은 판정 원 안.
    blast = advanceB04SoupBlast(blast, B04_SOUP_BLAST_EXPLOSION_MS - 1)
    B04.writeB04SoupPropFrame(k, blast, null)
    const m = new THREE.Matrix4()
    const p = new THREE.Vector3()
    for (let i = 0; i < k.splash.count; i += 1) {
      k.splash.getMatrixAt(i, m)
      p.setFromMatrixPosition(m)
      const c = circles[Math.floor(i / B04.B04_SPLASH_PER_SLOT)]
      expect(Math.hypot(p.x - c.x, p.z - c.z)).toBeLessThanOrEqual(B04_SOUP_BLAST_RADIUS)
    }
    blast = advanceB04SoupBlast(blast, 2)
    expect(blast.phase).toBe('done')
    B04.writeB04SoupPropFrame(k, blast, null)
    expect([k.ladle.count, k.bubbles.count, k.scallions.count, k.splash.count]).toEqual([0, 0, 0, 0])
    expect(k.ladle.visible).toBe(false)
  })

  it('soup chain: each circle follows the rule stage (i·400 + 1200 ms) — ladle only inside its last 150 ms + explosion', () => {
    const k = kit()
    const chain = startB04SoupChain(createB04SoupChainState(), circles)
    let t = 0
    while (t < getB04SoupChainExplodeMs(B04_SOUP_CHAIN_COUNT - 1) + 260) {
      B04.writeB04SoupPropFrame(k, createB04SoupBlastState(), chain)
      let telegraph = 0
      let explode = 0
      let ladles = 0
      for (let i = 0; i < B04_SOUP_CHAIN_COUNT; i += 1) {
        const { stage } = getB04SoupChainCircleStage(chain, i)
        if (stage === 'telegraph') {
          telegraph += 1
          if (getB04SoupChainExplodeMs(i) - chain.elapsedMs <= B04.B04_LADLE_LEAD_MS) ladles += 1
        }
        if (stage === 'explode') { explode += 1; ladles += 1 }
      }
      expect(k.bubbles.count).toBe(telegraph * B04.B04_BUBBLES_PER_SLOT)
      expect(k.splash.count).toBe(explode * B04.B04_SPLASH_PER_SLOT)
      expect(k.ladle.count).toBe(ladles)
      expect(k.shadows.filter((s) => s.visible)).toHaveLength(telegraph)
      advanceB04SoupChain(chain, 25)
      t += 25
    }
  })

  it('scatter is a deterministic hash (no Math.random): same state → same instance matrices', () => {
    const a = kit()
    const b = kit()
    const blast = advanceB04SoupBlast(startB04SoupBlast(createB04SoupBlastState(), circles), 700)
    B04.writeB04SoupPropFrame(a, blast, null)
    B04.writeB04SoupPropFrame(b, blast, null)
    expect(Array.from(a.bubbles.instanceMatrix.array)).toEqual(Array.from(b.bubbles.instanceMatrix.array))
    expect(B04.hashB04Prop(1, 2, 3)).toBe(B04.hashB04Prop(1, 2, 3))
    expect(B04.hashB04Prop(1, 2, 3)).not.toBe(B04.hashB04Prop(1, 2, 4))
  })
})

describe('B04 손 소품 (다음 재료 · 격노 식칼)', () => {
  const makeRefs = (phase = CHEF_PHASE1) => ({
    b04NextIngredientRef: { current: { kind: chefIngredientKindAt(0), fireCount: 0 } },
    enemyAgeMsRef: { current: 1000 },
    chefPhaseRef: { current: phase },
  })
  const heldKit = () => B04.createB04HeldKit({ bodyMat: new THREE.MeshBasicMaterial(), outlineMat: new THREE.MeshBasicMaterial({ side: THREE.BackSide }) })

  it('is one InstancedMesh pair of count 1 sharing the projectile ingredient material object', () => {
    const k = heldKit()
    expect(k.body.isInstancedMesh).toBe(true)
    expect(k.body.instanceMatrix.count).toBe(1)
    expect(k.body.count).toBe(1)
    expect(k.outline.instanceMatrix.count).toBe(1)
    expect(b04Source).toContain("import { getChefIngredientMaterials } from '../../lib/chefIngredientMaterials.js'")
    expect(fnBody(b04Source, 'B04HeldProps')).toContain('getChefIngredientMaterials()')
    expect(fnBody(b04Source, 'B04WorldProps')).toContain('getChefIngredientMaterials()')
    // 정본 생성은 레이어 하나(등록), 레이어도 같은 싱글턴을 꺼내 쓴다. 공유 싱글턴은 레이어가 dispose하지 않는다.
    expect(layerSource).toContain('provideChefIngredientMaterials(() => ({')
    expect(layerSource).toContain('const { body: ingredient, outline: out } = getChefIngredientMaterials()')
    expect(layerSource).toContain('export { getChefIngredientMaterials }')
    expect(layerSource).toContain('materials: [toon],')
    expect(layerSource.match(/new THREE\.MeshToonMaterial\(\{ vertexColors: true/g)).toHaveLength(1)
    // 공유 자리는 import가 없는 lib(ZombieMesh → B04Props 경로의 ZombieInstanceLayer 순환 방지).
    expect(materialsSource).not.toMatch(/^import /m)
  })

  it('the shared holder returns one object for every caller once the layer factory is registered', async () => {
    const lib = await import('../../lib/chefIngredientMaterials.js')
    const made = []
    lib.provideChefIngredientMaterials(() => { const pair = { body: new THREE.MeshBasicMaterial(), outline: new THREE.MeshBasicMaterial() }; made.push(pair); return pair })
    const a = lib.getChefIngredientMaterials()
    expect(a).toBeTruthy()
    expect(lib.getChefIngredientMaterials()).toBe(a)
    expect(made.length).toBeLessThanOrEqual(1)
  })

  it('holds the peeked next kind, vanishes on the fire frame, regrows after 220 ms (game time)', () => {
    const refs = makeRefs()
    const k = heldKit()
    const sample = B04.getB04PropFrameSample(refs)
    B04.sampleB04Frame(sample, refs)
    B04.writeB04HeldFrame(k, refs, sample, 'normal')
    expect(k.body.visible).toBe(true)
    expect(k.body.geometry).toBe(k.geometries[CHEF_INGREDIENT_KINDS.indexOf(chefIngredientKindAt(0))])
    expect(k.body.scale.x).toBeCloseTo(B04.B04_HELD_INGREDIENT_SCALE)
    expect(k.outline.scale.x).toBeCloseTo(B04.B04_HELD_INGREDIENT_SCALE * 1.08)
    // Enemy 발사 지점이 fireCount/kind를 올린 직후 첫 표본 프레임 = 발사체가 처음 그려지는 프레임.
    refs.b04NextIngredientRef.current.fireCount = 1
    refs.b04NextIngredientRef.current.kind = chefIngredientKindAt(1)
    B04.sampleB04Frame(sample, refs)
    B04.writeB04HeldFrame(k, refs, sample, 'normal')
    expect(k.body.visible).toBe(false)
    refs.enemyAgeMsRef.current += B04.B04_HELD_REGROW_DELAY_MS - 1
    B04.sampleB04Frame(sample, refs)
    B04.writeB04HeldFrame(k, refs, sample, 'normal')
    expect(k.body.visible).toBe(false)
    refs.enemyAgeMsRef.current += 1 + B04.B04_HELD_REGROW_MS / 2
    B04.sampleB04Frame(sample, refs)
    B04.writeB04HeldFrame(k, refs, sample, 'normal')
    expect(k.body.visible).toBe(true)
    expect(k.body.scale.x).toBeCloseTo(B04.B04_HELD_INGREDIENT_SCALE / 2)
    expect(k.body.geometry).toBe(k.geometries[CHEF_INGREDIENT_KINDS.indexOf(chefIngredientKindAt(1))])
    refs.enemyAgeMsRef.current += B04.B04_HELD_REGROW_MS
    B04.sampleB04Frame(sample, refs)
    B04.writeB04HeldFrame(k, refs, sample, 'normal')
    expect(k.body.scale.x).toBeCloseTo(B04.B04_HELD_INGREDIENT_SCALE)
    // 슬롯 재사용(카운터 0) → 바로 다시 든다.
    refs.b04NextIngredientRef.current.fireCount = 0
    refs.b04NextIngredientRef.current.kind = chefIngredientKindAt(0)
    B04.sampleB04Frame(sample, refs)
    expect(B04.getB04HeldIngredientGrow(sample)).toBe(1)
    // 팬 내려찍기 동안은 든 재료를 감춘다.
    B04.writeB04HeldFrame(k, refs, sample, 'panFlip')
    expect(k.body.visible).toBe(false)
  })

  it('aims the cleaver only during the enrage telegraph and phase-2 warn/charge', () => {
    const k = heldKit()
    const knifeGeo = k.geometries[CHEF_INGREDIENT_KINDS.indexOf(ENEMY_PROJECTILE_KIND_KNIFE)]
    const cases = [
      [CHEF_TELEGRAPH, 'warn', true], [CHEF_TELEGRAPH, 'normal', true], [CHEF_TELEGRAPH, 'panFlip', false],
      [CHEF_PHASE2, 'warn', true], [CHEF_PHASE2, 'charge', true], [CHEF_PHASE2, 'stun', false], [CHEF_PHASE2, 'normal', false],
      [CHEF_PHASE2, 'panFlip', false], [CHEF_PHASE1, 'warn', false],
    ]
    for (const [phase, anim, aim] of cases) {
      const refs = makeRefs(phase)
      expect(B04.isB04KnifeAimActive(refs, anim)).toBe(aim)
      const sample = B04.getB04PropFrameSample(refs)
      B04.sampleB04Frame(sample, refs)
      B04.writeB04HeldFrame(k, refs, sample, anim)
      if (aim) {
        expect(k.body.visible).toBe(true)
        expect(k.body.geometry).toBe(knifeGeo)
        expect(k.body.scale.x).toBeCloseTo(B04.B04_HELD_KNIFE_SCALE)
        expect(k.body.rotation.z).toBeCloseTo(Math.PI)
      } else if (phase !== CHEF_PHASE1) {
        expect(k.body.visible).toBe(false)
      }
    }
    expect(B04.isB04KnifeAimActive(null, 'charge')).toBe(false)
    // ZombieMesh가 같은 조건으로 팔을 정면에 뻗는다(격노 warn 분기 + 돌진 보행 분기).
    expect(meshSource).toContain("const chefKnifeAim = type === 'B04' && heldPropsOn && isB04KnifeAimActive(bossPropRefs, animPhase)")
    expect(meshSource.match(/if \(chefKnifeAim\) aimB04ChefKnife\(pt\.armR\)/g)).toHaveLength(2)
    expect(Math.abs(B04.B04_KNIFE_AIM_POSE.armX + Math.PI / 2)).toBeLessThan(0.2)
  })

  // 2026-12-13 QA: 발사체가 몸 가운데(RigidBody 원점)에서 나와 팔 끝 손 재료에서 ~0.5u 튀었다 → 손 재료를 발사 지점 바로 앞에 세워 든다.
  it('holds the next ingredient upright right in front of the launch point (boss origin, spawn height), not at the arm tip', () => {
    // 장면: RigidBody(발사 지점 = 원점, t.y) → EnemyVisual 그룹(groupRef, 보스 배율 · yaw) → … → 오른팔(포격 자세) → 손 소품 그룹.
    const rigid = new THREE.Group(); rigid.position.set(3, 0.75, -2)
    const visual = new THREE.Group(); visual.scale.setScalar(BOSS_VISUAL_SCALE); visual.rotation.y = 0.9
    const arm = new THREE.Group(); arm.position.set(0.53, 0.61, 0); arm.rotation.set(B04.B04_INGREDIENT_HOLD_POSE.armX, 0, B04.B04_INGREDIENT_HOLD_POSE.armZ)
    const slot = new THREE.Group()
    rigid.add(visual); visual.add(arm); arm.add(slot)
    const k = heldKit()
    slot.add(k.outline, k.body)
    rigid.updateMatrixWorld(true)
    const refs = { ...makeRefs(), groupRef: { current: visual } }
    const sample = B04.getB04PropFrameSample(refs)
    B04.sampleB04Frame(sample, refs)
    B04.writeB04HeldFrame(k, refs, sample, 'normal')
    expect(k.body.visible).toBe(true)
    rigid.updateMatrixWorld(true)
    const p = new THREE.Vector3(); const q = new THREE.Quaternion(); const s = new THREE.Vector3()
    k.body.matrixWorld.decompose(p, q, s)
    // 높이 = 발사 높이(RigidBody y), 자리 = 원점에서 보스 정면으로 0.30u.
    expect(p.y).toBeCloseTo(0.75, 5)
    expect(p.x).toBeCloseTo(3 + Math.sin(0.9) * B04.B04_HELD_LAUNCH_FORWARD, 5)
    expect(p.z).toBeCloseTo(-2 + Math.cos(0.9) * B04.B04_HELD_LAUNCH_FORWARD, 5)
    expect(Math.hypot(p.x - 3, p.z + 2)).toBeLessThanOrEqual(0.32)
    // 월드 크기 = 던진 재료와 같은 3배, 자세 = 보스 정면 yaw로 똑바로(발사체 첫 프레임과 같다).
    expect(s.x).toBeCloseTo(B04.B04_HELD_INGREDIENT_SCALE, 4)
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(q).y).toBeCloseTo(1, 5)
    const want = new THREE.Quaternion(); B04.writeB04LaunchHoldWorld(new THREE.Vector3(), want, visual.matrixWorld)
    expect(Math.abs(q.dot(want))).toBeCloseTo(1, 5)
    expect(k.outline.position.equals(k.body.position)).toBe(true)
    // 앵커가 없으면(단독 렌더) 예전 팔 끝 자리로 돌아간다(예외 없음).
    const k2 = heldKit()
    B04.writeB04HeldFrame(k2, makeRefs(), sample, 'normal')
    expect(k2.body.visible).toBe(true)
  })

  it('the phase-1 right arm holds its fist next to that launch point; the hold pose shares the held-prop condition', () => {
    expect(B04.isB04IngredientHoldActive(makeRefs(CHEF_PHASE1), 'normal')).toBe(true)
    expect(B04.isB04IngredientHoldActive(makeRefs(CHEF_PHASE1), 'warn')).toBe(true)
    expect(B04.isB04IngredientHoldActive(makeRefs(CHEF_PHASE1), 'panFlip')).toBe(false)
    expect(B04.isB04IngredientHoldActive(makeRefs(CHEF_PHASE2), 'normal')).toBe(false)
    expect(B04.isB04IngredientHoldActive(makeRefs(CHEF_TELEGRAPH), 'warn')).toBe(false)
    expect(meshSource).toContain('const chefIngredientHold = type === \'B04\' && heldPropsOn && !chefKnifeAim && isB04IngredientHoldActive(bossPropRefs, animPhase)')
    expect(meshSource.match(/chefIngredientHold\) holdB04ChefIngredient\(pt\.armR\)/g)).toHaveLength(3)
    // 주먹(팔 로컬 y −0.66, chefRoot 단위) ↔ 재료(원점 앞 0.30u, 발사 높이 = chefRoot y 0) — 재료 반지름(약 0.28 chefRoot) 안팎으로 맞닿는다.
    const fist = new THREE.Vector3(0, -0.66, 0).applyEuler(new THREE.Euler(B04.B04_INGREDIENT_HOLD_POSE.armX, 0, B04.B04_INGREDIENT_HOLD_POSE.armZ)).add(new THREE.Vector3(0.53, 0.61, 0))
    const held = new THREE.Vector3(0, 0, B04.B04_HELD_LAUNCH_FORWARD / BOSS_VISUAL_SCALE)
    expect(fist.distanceTo(held)).toBeLessThan(0.45)
    expect(fist.z).toBeGreaterThan(0.25) // 주먹이 몸통(앞면 0.25) 앞
  })

  it('a thrown ingredient starts in the same upright pose and stays inside the body footprint until it leaves the belly (visual only)', async () => {
    const spin = await import('../../lib/chefIngredientSpin.js')
    const q = new THREE.Quaternion()
    const dirX = 0.6; const dirZ = -0.8
    spin.applyChefIngredientLaunchSpin(q, 5, 0, dirX, dirZ)
    const want = spin.applyChefIngredientUpright(new THREE.Quaternion(), dirX, dirZ)
    expect(Math.abs(q.dot(want))).toBeCloseTo(1, 6)
    // 똑바로 선 당근(3배): 바닥 발자국 반지름 ≈ 0.22u — 몸 안(앞치마 앞면 ≈ 0.30u). 등 뒤로 비죽 나오지 않는다.
    expect(0.072 * 3).toBeLessThan(B04.B04_HELD_LAUNCH_FORWARD)
    spin.applyChefIngredientLaunchSpin(q, 5, spin.CHEF_INGREDIENT_LAUNCH_UPRIGHT_MS, dirX, dirZ)
    expect(Math.abs(q.dot(want))).toBeCloseTo(1, 6)
    // 넘어간 뒤 = 원래 회전과 같다(연속).
    const end = spin.CHEF_INGREDIENT_LAUNCH_UPRIGHT_MS + spin.CHEF_INGREDIENT_LAUNCH_BLEND_MS
    spin.applyChefIngredientLaunchSpin(q, 5, end, dirX, dirZ)
    expect(Math.abs(q.dot(spin.applyChefIngredientSpin(new THREE.Quaternion(), 5, end)))).toBeCloseTo(1, 6)
    spin.applyChefIngredientLaunchSpin(q, 5, end - 0.01, dirX, dirZ)
    expect(Math.abs(q.dot(spin.applyChefIngredientSpin(new THREE.Quaternion(), 5, end - 0.01)))).toBeCloseTo(1, 4)
    // 레이어는 위치·판정을 그대로 두고 자세만 바꾼다.
    expect(layerSource).toContain('applyChefIngredientLaunchSpin(quaternion, i, enemyProjectilePool.ageMs[i], enemyProjectilePool.velX[i], enemyProjectilePool.velZ[i])')
    expect(layerSource).toContain('position.set(enemyProjectilePool.posX[i], enemyProjectilePool.posY[i], enemyProjectilePool.posZ[i])')
  })
})

describe('B04 프라이팬 달걀 출발점 · 외곽선', () => {
  it('eggs pop from the landed pan (ZombieMesh panFlip slam pose × boss scale), landing time unchanged', async () => {
    const { B04_EGG_PAN_FORWARD, B04_EGG_PAN_SIDE, B04_EGG_POP_DELAY_MS } = await import('../BossSpecialVisuals.jsx')
    const armX = -2.96 + 1.69 // panFlip 내려친 끝 자세
    const panLocal = new THREE.Vector3(0, -1.5, 0).applyEuler(new THREE.Euler(armX, 0, 0))
    expect(B04_EGG_PAN_FORWARD).toBeCloseTo(panLocal.z * BOSS_VISUAL_SCALE, 1)
    expect(B04_EGG_PAN_SIDE).toBeCloseTo(0.53 * BOSS_VISUAL_SCALE, 1)
    expect(B04_EGG_POP_DELAY_MS).toBeLessThan(B04_PAN_EGG_FLIGHT_MS)
    expect(meshSource).toContain('armRX = -2.96 + k * 1.69')
    expect(meshSource).toContain('const k = Math.min(1, (ageMs - B04_PAN_WINDUP_MS) / 80)')
    expect(visualsSource).toContain('(t - B04_EGG_POP_DELAY_MS) / (B04_PAN_EGG_FLIGHT_MS - B04_EGG_POP_DELAY_MS)')
  })

  it('dodgeball and egg outlines are 1.08 (no 1.12 / 1.1 left on them)', () => {
    expect(visualsSource).toContain('<ToonProp name="b03DodgeballBody" geometry={ballGeo} color={BALL_RED} emissive={0.1} outline={1.08} />')
    expect(visualsSource).toContain('<ToonProp name="b04EggWhite" geometry={whiteGeo} color={EGG_WHITE} outline={1.08} />')
    expect(visualsSource).toMatch(/<ToonProp name="b04EggYolk"[^>]*outline=\{1\.08\}/)
    expect(visualsSource).not.toContain('outline={1.12}')
  })
})

describe('W2 공통 규칙 (그림만 · 할당 0 · 예열)', () => {
  it('no Math.random, no colliders/sight lists, title stays out (held props only via the gameplay slot)', () => {
    for (const src of [b03Source, b04Source, materialsSource]) {
      expect(src).not.toMatch(/Math\.random\s*\(/)
      // 코드 사용만 본다(주석의 설명 단어는 허용).
      expect(src).not.toMatch(/<\w*Collider\b|<RigidBody\b|import[^\n]*(rapier|stageObjectColliders|stageRangedBlockers)|sightObstacles\.|getStageObjectSightObstacles\(/)
    }
    expect(meshSource).toContain('const heldPropsOn = bossPropRefs !== null && !calmFace && !titleRunPose')
  })

  it('every held mesh opts out of Studio tuning itself (StudioTunedGroup traverse skips only the flagged object)', () => {
    const meshLines = b03Source.split('\n').filter((l) => l.includes('<mesh '))
    expect(meshLines.length).toBeGreaterThanOrEqual(3)
    for (const l of meshLines) expect(l).toContain('userData={NON_TUNABLE}')
    const k = B04.createB04HeldKit({ bodyMat: new THREE.MeshBasicMaterial(), outlineMat: new THREE.MeshBasicMaterial() })
    for (const m of [k.body, k.outline]) expect(m.userData).toMatchObject({ studioNonTunable: true, studioNonFocusable: true })
  })

  it('per-frame writers allocate nothing (no new / literals inside the frame functions)', () => {
    for (const [src, names] of [
      [b04Source, ['writeB04SoupPropFrame', 'writeB04HeldFrame', 'sampleB04Frame', 'getB04HeldIngredientGrow', 'isB04KnifeAimActive', 'isB04IngredientHoldActive', 'writeB04LaunchHoldWorld']],
      [read('../../lib/chefIngredientSpin.js'), ['applyChefIngredientLaunchSpin', 'applyChefIngredientUpright']],
      [b03Source, ['sampleB03Frame', 'isB03HeldBallVisible', 'getB03HeldBallScale', 'getB03DodgePoseMs']],
    ]) {
      for (const name of names) {
        const body = fnBody(src, name)
        expect(body.length).toBeGreaterThan(20)
        expect(body).not.toMatch(/\bnew\s+[A-Z]/)
        expect(body).not.toMatch(/=\s*\[|=\s*\{\s*\w+:/)
      }
    }
  })

  it('prewarms the one non-ingredient material config (ladle shadow) wherever B04 appears (stage data)', () => {
    const entry = getRegisteredPrewarm('b04-soup-shadow')
    expect(entry?.when).toEqual({ bosses: ['B04'] })
    expect(b04Source).toMatch(/createMaterialStubs\('b04-prop-prewarm-shadow', \[createB04SoupShadowMaterial\]/)
    expect(selectStagePrewarms(getStageRunProfile('stage4')).map((e) => e.key)).toContain('b04-soup-shadow')
    expect(selectStagePrewarms(getStageRunProfile('stage3')).map((e) => e.key)).not.toContain('b04-soup-shadow')
    const stub = entry.create()
    expect(stub.object.children[0].material.type).toBe('MeshBasicMaterial')
    stub.dispose()
    expect(fnBody(b04Source, 'B04WorldProps')).toContain('createB04SoupShadowMaterial()')
    const m = B04.createB04SoupShadowMaterial()
    expect(m).toBeInstanceOf(THREE.MeshBasicMaterial)
    expect([m.transparent, m.depthWrite, m.toneMapped, m.vertexColors, m.map]).toEqual([true, false, false, false, null])
    m.dispose()
  })
})
