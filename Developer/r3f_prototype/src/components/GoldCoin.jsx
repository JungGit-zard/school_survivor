import { memo, useRef, useMemo, useState, useEffect, useLayoutEffect } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useGameStore } from '../store/useGameStore.js'
import { emitSfx } from '../lib/sfxEvents.js'
import { VFX_BURST, spawnVfxBurst } from '../lib/vfxBursts.js'
import { toonMat, outlineMat, inflateScale } from '../lib/toon.js'
import { registerPrewarm } from '../lib/runtimePrewarm.js'
import { stepMagnetPull } from '../lib/pickup.js'
import { getWeaponGeo, lazyWeaponAssets } from '../lib/weaponModelCache.js'
import { createTemplateInstancePool } from '../lib/templateInstancePool.js'
import { installInstanceAlpha, markInstanceAttributePrefix } from './ZombieInstanceLayer.jsx'
import StudioTunedGroup from './StudioTunedGroup.jsx'

const R       = 0.097  // coin face radius (2/3 of original)
const TH      = 0.020  // coin thickness  (2/3 of original)
const FLOOR_Y = R + 0.10
const GRAVITY = 20

// ── 반짝임 파티클 ──────────────────────────────────────────────────────────────
const SPARKLE_LIFE = 0.32   // seconds
const SPARKLES_PER_COIN = 6

// 코인 하나의 반짝임 6개(균등 분산) — 단일 코인(미리보기)과 풀이 같은 식을 쓴다.
function sparkleAngle(seed, i) { return seed * 0.7 + (i / SPARKLES_PER_COIN) * Math.PI * 2 }
function sparkleSpeed(i) { return 1.6 + ((i * 0.37) % 0.8) }

// 단일 코인(GoldCoin, 그래픽 스튜디오 미리보기·테스트 페이지 전용)의 반짝임. 게임 필드의 반짝임은 아래 풀이 그린다.
function SparkleParticle({ startPos, angle, speed, birthTime }) {
  const ref    = useRef()
  const matRef = useRef()
  const outRef = useRef()
  const mat    = useMemo(() => {
    const m = toonMat(0xFFE040, 0.9)
    m.transparent = true
    m.depthWrite = false
    return m
  }, [])
  const outMat = useMemo(() => {
    const m = outlineMat(0.95)
    m.transparent = true
    m.depthWrite = false
    return m
  }, [])

  matRef.current = mat
  outRef.current = outMat

  // STUDIO_OUTER_MOTION_ONLY — 이 useFrame은 StudioTunedGroup의 바깥 그룹만 움직인다.
  // 스튜디오 파츠는 건드리지 않으므로 튜닝을 덮어쓰지 않고 부모 변형으로 곱해질 뿐이다.
  useFrame(() => {
    if (!ref.current) return
    const age = (performance.now() - birthTime) / 1000
    if (age > SPARKLE_LIFE) { ref.current.visible = false; return }
    const t    = age / SPARKLE_LIFE
    const ease = 1 - t * t
    const dist = speed * age
    const sx   = startPos[0] + Math.cos(angle) * dist
    const sy   = startPos[1] + 0.12 + age * 1.4
    const sz   = startPos[2] + Math.sin(angle) * dist
    ref.current.position.set(sx, sy, sz)
    const sc = (1 - t * 0.5) * 0.072
    ref.current.scale.setScalar(sc)
    matRef.current.opacity  = ease
    outRef.current.opacity  = ease * 0.92
  })

  return (
    <group ref={ref} position={[startPos[0], startPos[1], startPos[2]]}>
      <mesh renderOrder={5} material={outMat} scale={inflateScale([1.18, 1.18, 1.18])} geometry={getWeaponGeo('octahedron', 1, 0)} />
      <mesh renderOrder={6} material={mat} geometry={getWeaponGeo('octahedron', 1, 0)} />
    </group>
  )
}

// ── 코인 모델(Studio 아이템 pickup-gold-coin) ─────────────────────────────────────
// 트리는 예전과 같다: StudioTunedGroup > Y축 회전 그룹 > 메시 5개(외곽선·본체·테두리·앞뒤 광택), 같은 순서·같은 renderOrder.
// 재질·지오메트리는 모듈 싱글턴(lib/weaponModelCache.js): Studio 튜닝은 공유 재질에 같은 값을 쓰거나 아이템·원본 재질마다
// 공유 복제본 하나로 분리되므로 모든 코인이 예전과 같은 결과다(Pencil.jsx getPencilModelAssets와 같은 이유).
const getGoldCoinAssets = lazyWeaponAssets(() => {
  const shineMat = toonMat(0xFFF5B0, 0.55)
  shineMat.transparent = true
  shineMat.opacity = 0.78
  shineMat.depthWrite = false
  return {
    bodyMat: toonMat(0xFFD700, 0.28),
    rimMat: toonMat(0xAA7000, 0.14),
    shineMat,
    outMat: outlineMat(0.96),
  }
})

export function GoldCoinModel({ spinRef = null }) {
  const { bodyMat, rimMat, shineMat, outMat } = getGoldCoinAssets()
  const coinGeo = getWeaponGeo('cylinder', R, R, TH, 22)
  return (
    <StudioTunedGroup itemId="pickup-gold-coin">
      {/* Y축 회전 그룹 */}
      <group ref={spinRef}>
        {/* 외곽선 (BackSide — 카툰 윤곽선) */}
        <mesh renderOrder={1} material={outMat} rotation={[0, 0, Math.PI / 2]} scale={inflateScale([1.16, 1.22, 1.16])} geometry={coinGeo} />

        {/* 코인 본체 */}
        <mesh renderOrder={2} material={bodyMat} rotation={[0, 0, Math.PI / 2]} geometry={coinGeo} />

        {/* 테두리 링 (짙은 금색) */}
        <mesh renderOrder={2} material={rimMat} rotation={[0, 0, Math.PI / 2]} geometry={getWeaponGeo('cylinder', R + 0.006, R + 0.014, TH * 0.55, 22)} />

        {/* 앞면 광택 — circleGeometry는 +Z를 보므로 Y축 ±π/2로 돌려 코인 면(±X)에 눕힌다. */}
        <mesh renderOrder={3} material={shineMat} position={[TH / 2 + 0.002, 0, 0]} rotation={[0, Math.PI / 2, 0]} geometry={getWeaponGeo('circle', R * 0.50, 18)} />

        {/* 뒷면 광택 */}
        <mesh renderOrder={3} material={shineMat} position={[-(TH / 2 + 0.002), 0, 0]} rotation={[0, -Math.PI / 2, 0]} geometry={getWeaponGeo('circle', R * 0.50, 18)} />
      </group>
    </StudioTunedGroup>
  )
}

// ── 코인 한 개의 게임 로직(예전 GoldCoin 프레임 콜백 본문 그대로) ─────────────────────────
// 좌표 시드로 튀는 방향이 정해진다(dogeTreasureCoinPositions가 좌표를 서로 다르게 주는 이유).
function createCoinState({ id, pos, value }) {
  const seed = pos[0] * 13.7 + pos[2] * 7.3
  const p = { x: pos[0], y: pos[1] + 0.1, z: pos[2] }
  return {
    id, pos, value, seed,
    collected: false,
    phase: 'fly',
    bounced: false,
    spinAngle: 0,
    tumble: 0,
    spring: { val: 0.0, vel: 0 },
    v: {
      x: Math.sin(seed * 3.7) * 1.5,
      y: 3.8 + (Math.cos(seed * 2.1) + 1) * 1.0,
      z: Math.cos(seed * 5.3) * 1.5,
    },
    p,
    pRef: { current: p },
    // 예전 이동 그룹·회전 그룹에 쓰던 값(처음 = JSX의 position={pos}, 축척 1, 회전 0).
    look: { x: pos[0], y: pos[1], z: pos[2], s: 1, spin: 0 },
  }
}

// 한 프레임(원시 delta). 수집되면 true. look에 예전 group.position/scale·spin.rotation.y 쓰기를 담는다.
function stepCoinState(c, delta) {
  const p = c.p
  const v = c.v
  const look = c.look

  // 스프링 팝 스케일 (0 → 1, 자연스러운 오버슈트)
  const sp = c.spring
  sp.vel += (1.0 - sp.val) * 340 * delta - sp.vel * 22 * delta
  sp.val = Math.max(0, sp.val + sp.vel * delta)
  look.s = Math.max(0, sp.val)

  if (c.phase === 'fly') {
    v.y -= GRAVITY * delta
    p.x += v.x * delta
    p.y += v.y * delta
    p.z += v.z * delta
    c.tumble += delta * 16

    if (p.y <= FLOOR_Y) {
      p.y = FLOOR_Y
      if (!c.bounced) {
        v.y = Math.abs(v.y) * 0.36
        v.x *= 0.40
        v.z *= 0.40
        c.bounced = true
      } else {
        v.x = 0; v.y = 0; v.z = 0
        c.phase = 'spin'
      }
    }

    look.x = p.x; look.y = p.y; look.z = p.z
    look.spin = c.tumble
  } else {
    c.spinAngle += delta * 4.8
    look.x = p.x; look.y = FLOOR_Y; look.z = p.z
    look.spin = c.spinAngle
  }

  const result = stepMagnetPull(c.pRef, delta)
  if (result === 'collected') return true
  if (result === 'pulled') {
    // 자석에 끌려오면 비행 중이라도 즉시 착지시킨다
    if (c.phase === 'fly') {
      p.y = FLOOR_Y
      v.x = 0; v.y = 0; v.z = 0
      c.phase = 'spin'
    }
    look.x = p.x; look.y = FLOOR_Y; look.z = p.z
  }
  return false
}

// 수집 1개: 효과음 → 버스트 → 골드 → 미션(예전과 같은 순서·같은 인자).
function collectCoinState(c) {
  c.collected = true
  emitSfx({ id: 'coinCollect' })
  spawnVfxBurst(VFX_BURST.PICKUP, c.p.x, 0, c.p.z, 1)
  useGameStore.getState().gainGold(c.value)
  useGameStore.getState().recordMissionEvent({ type: 'pickup_collected', itemType: 'goldCoin' })
}

// ── 단일 코인(그래픽 스튜디오 미리보기·테스트 페이지용) ──────────────────────────────────
// 게임 필드의 코인은 아래 GoldCoinLayer가 그린다. 이 컴포넌트는 같은 모델(GoldCoinModel)과 같은 로직을 쓴다.
function GoldCoin({ id, pos, value, onCollect }) {
  const groupRef  = useRef()
  const spinRef   = useRef()
  const stateRef  = useRef(null)
  if (stateRef.current === null) stateRef.current = createCoinState({ id, pos, value })
  const birthTime = useRef(performance.now())

  const seed = pos[0] * 13.7 + pos[2] * 7.3
  const sparkles = useMemo(() => (
    Array.from({ length: SPARKLES_PER_COIN }, (_, i) => ({ angle: sparkleAngle(seed, i), speed: sparkleSpeed(i) }))
  ), [seed])

  useFrame((_, delta) => {
    const c = stateRef.current
    if (c.collected || !groupRef.current) return
    if (useGameStore.getState().phase !== 'playing') return
    const collected = stepCoinState(c, delta)
    groupRef.current.scale.setScalar(c.look.s)
    groupRef.current.position.set(c.look.x, c.look.y, c.look.z)
    if (spinRef.current) spinRef.current.rotation.y = c.look.spin
    if (collected) {
      collectCoinState(c)
      onCollect(id)
    }
  })

  return (
    <group>
      {/* 스폰 반짝임 파티클 */}
      {sparkles.map((s, i) => (
        <SparkleParticle key={i} startPos={pos} angle={s.angle} speed={s.speed} birthTime={birthTime.current} />
      ))}

      {/* 코인 (이동 그룹) */}
      <group ref={groupRef} position={[pos[0], pos[1], pos[2]]}>
        <GoldCoinModel spinRef={spinRef} />
      </group>
    </group>
  )
}

// ── 게임 필드의 코인 전부(2026-12-21, graphics-methodology 3.2·3.3·3.8) ─────────────────────────
// 예전: 코인 1개 = GoldCoin 마운트(재질 4개 새로 생성 + StudioTunedGroup 한 번 + 프레임 콜백) + 반짝임 6개(각각 재질 2개 새로
// 생성 + 프레임 콜백), 드랍·수집마다 Enemies 다시 렌더. 지금: Studio 튜닝 템플릿 1벌 + 메시마다 InstancedMesh 1개
// (lib/templateInstancePool.js, 코인 N개 = 그리기 5회, 모자라면 두 배로 늘어난다 — 코인은 주워야 하는 물건이라 그림을 뺏지 않는다)
// + 반짝임 InstancedMesh 2개(인스턴스별 투명도, 그리기 2회). 드랍은 모듈 함수 spawnPooledGoldCoin으로 이 층에 바로 넣는다
// (Enemies 다시 렌더 없음). 게임 로직은 위 stepCoinState = 예전 프레임 콜백 본문 그대로(원시 delta, 코인마다 phase 확인,
// 같은 시드·중력·튕김·회전·스프링·자석·수집 호출), 반짝임은 예전처럼 phase와 무관하게 performance.now()로 움직인다.
//
// 회전 그룹이 Studio 루트 안에 있으므로 슬롯 행렬은 O × A × G'(spin) × (A × G)⁻¹ 이다(O = 이동·스프링 축척, A = 회전 그룹의 부모
// (Studio 루트)까지의 행렬, G = 템플릿 회전 그룹 행렬, G' = 같은 그룹을 rotation.y = spin으로 바꾼 행렬). 템플릿 파츠 로컬은
// A × G × meshLocal이므로 결과 = O × A × G'(spin) × meshLocal = 예전 장면 그래프의 곱.
export const GOLD_COIN_POOL_CAPACITY = 32     // 시작 슬롯(넘치면 두 배로 늘린다)
// 반짝임: 코인 1개당 6개 × 0.32 s. 도지 상자(12개 동시) + 보스(5개)가 겹쳐도 102개 — 120이면 남는다. 넘치면 가장 오래된
// 반짝임을 넘겨받는다(그림 전용, 게임 로직 없음).
export const GOLD_COIN_SPARKLE_CAPACITY = 120
const SPARKLE_OUTLINE_SCALE = inflateScale(1.18)

// 반짝임 재질(투명 툰 + 투명 외곽선) — 모듈에서 한 번. 예전 반짝임마다의 opacity 쓰기는 인스턴스 투명도(installInstanceAlpha,
// 재질 opacity 1 × 인스턴스 값 = 예전 opacity)로 옮겼다. 새 셰이더 변형: 인스턴싱 툰·외곽선 + 'pooled-instance-alpha-v1'.
const getSparkleMaterials = lazyWeaponAssets(() => {
  const body = toonMat(0xFFE040, 0.9)
  body.transparent = true
  body.depthWrite = false
  const outline = outlineMat(0.95)
  outline.transparent = true
  outline.depthWrite = false
  outline.opacity = 1
  return { body, outline }
})

function createSparkleMesh(material, capacity, renderOrder, name) {
  const geometry = new THREE.OctahedronGeometry(1, 0)
  const mesh = new THREE.InstancedMesh(geometry, material, capacity)
  mesh.name = name
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.renderOrder = renderOrder
  const alpha = installInstanceAlpha(geometry, material, capacity)
  alpha.setUsage(THREE.DynamicDrawUsage)
  mesh.count = 0
  return { mesh, alpha }
}

const _sparkleMatrix = new THREE.Matrix4()

export function createGoldCoinSparkleSystem(capacity = GOLD_COIN_SPARKLE_CAPACITY) {
  const { body: bodyMat, outline: outlineMaterial } = getSparkleMaterials()
  const outline = createSparkleMesh(outlineMaterial, capacity, 5, 'gold-coin-sparkle-outlines')
  const body = createSparkleMesh(bodyMat, capacity, 6, 'gold-coin-sparkles')
  const records = Array.from({ length: capacity }, () => ({ live: false, owner: null, birth: 0, x: 0, y: 0, z: 0, angle: 0, speed: 0 }))
  let next = 0 // 다음에 쓸 칸 = 가장 오래된 칸(모두 같은 수명)
  let drawn = 0

  function spawn(owner, pos, seed, now) {
    for (let i = 0; i < SPARKLES_PER_COIN; i += 1) {
      const rec = records[next]
      next = (next + 1) % capacity
      rec.live = true
      rec.owner = owner
      rec.birth = now
      rec.x = pos[0]; rec.y = pos[1]; rec.z = pos[2]
      rec.angle = sparkleAngle(seed, i)
      rec.speed = sparkleSpeed(i)
    }
  }

  // 예전 SparkleParticle 프레임 콜백(오래된 것부터). 코인이 필드에서 빠지면 그 코인의 반짝임도 함께 사라진다(예전 언마운트).
  function step(now) {
    let n = 0
    for (let k = 0; k < capacity; k += 1) {
      const rec = records[(next + k) % capacity]
      if (!rec.live) continue
      const age = (now - rec.birth) / 1000
      if (age > SPARKLE_LIFE || rec.owner?.removed) { rec.live = false; rec.owner = null; continue }
      const t    = age / SPARKLE_LIFE
      const ease = 1 - t * t
      const dist = rec.speed * age
      const sx   = rec.x + Math.cos(rec.angle) * dist
      const sy   = rec.y + 0.12 + age * 1.4
      const sz   = rec.z + Math.sin(rec.angle) * dist
      const sc = (1 - t * 0.5) * 0.072
      _sparkleMatrix.makeScale(sc, sc, sc).setPosition(sx, sy, sz)
      body.mesh.setMatrixAt(n, _sparkleMatrix)
      const os = sc * SPARKLE_OUTLINE_SCALE
      _sparkleMatrix.makeScale(os, os, os).setPosition(sx, sy, sz)
      outline.mesh.setMatrixAt(n, _sparkleMatrix)
      body.alpha.array[n] = ease
      outline.alpha.array[n] = ease * 0.92
      n += 1
    }
    if (n === 0 && drawn === 0) return 0
    drawn = n
    for (const x of [outline, body]) {
      x.mesh.count = n
      markInstanceAttributePrefix(x.mesh.instanceMatrix, n, 16)
      markInstanceAttributePrefix(x.alpha, n, 1)
    }
    return n
  }

  // 예열 스텁용: 0 크기 인스턴스 하나를 그려 프로그램만 컴파일한다.
  function prewarmOne() {
    _sparkleMatrix.makeScale(0, 0, 0)
    for (const x of [outline, body]) {
      x.mesh.setMatrixAt(0, _sparkleMatrix)
      x.mesh.count = 1
      x.mesh.instanceMatrix.needsUpdate = true
    }
  }

  function liveCount() {
    let n = 0
    for (const rec of records) if (rec.live) n += 1
    return n
  }

  function dispose() {
    for (const x of [outline, body]) { x.mesh.geometry.dispose(); x.mesh.dispose() }
  }

  return { outline: outline.mesh, body: body.mesh, spawn, step, prewarmOne, liveCount, dispose }
}

const _basisA = new THREE.Matrix4()
const _basisK = new THREE.Matrix4()
const _spinMatrix = new THREE.Matrix4()
const _spinEuler = new THREE.Euler()
const _spinQuat = new THREE.Quaternion()
const _coinMatrix = new THREE.Matrix4()
const _coinOuter = new THREE.Matrix4()

export function createGoldCoinSystem({ capacity = GOLD_COIN_POOL_CAPACITY, sparkleCapacity = GOLD_COIN_SPARKLE_CAPACITY } = {}) {
  const pool = createTemplateInstancePool({ name: 'gold-coin-pool', capacity })
  const sparkles = createGoldCoinSparkleSystem(sparkleCapacity)
  const coins = [] // 들어온 순서(= 예전 마운트 순서)
  const basis = {
    ready: false, a: new THREE.Matrix4(), k: new THREE.Matrix4(), kInv: new THREE.Matrix4(),
    position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1), rx: 0, rz: 0, order: 'XYZ',
  }
  const system = {
    pool, sparkles, coins,
    frame: 0,
    templateRoot: null,
    spinNode: null,
    onFirstSpawn: null,
    stepping: false,
  }

  // 템플릿의 Studio 루트·회전 그룹 행렬. 바뀌었으면 true(살아 있는 코인 슬롯을 다시 쓴다).
  function refreshBasis() {
    const root = system.templateRoot
    const spin = system.spinNode
    if (!root || !spin) return false
    _basisA.identity()
    let node = spin.parent
    while (node && node !== root) {
      if (node.matrixAutoUpdate) node.updateMatrix()
      _basisA.premultiply(node.matrix)
      node = node.parent
    }
    if (spin.matrixAutoUpdate) spin.updateMatrix()
    _basisK.multiplyMatrices(_basisA, spin.matrix)
    if (basis.ready && basis.a.equals(_basisA) && basis.k.equals(_basisK)) return false
    basis.a.copy(_basisA)
    basis.k.copy(_basisK)
    basis.kInv.copy(_basisK).invert()
    basis.position.copy(spin.position)
    basis.scale.copy(spin.scale)
    basis.rx = spin.rotation.x
    basis.rz = spin.rotation.z
    basis.order = spin.rotation.order
    basis.ready = true
    return true
  }

  function writeCoinSlot(c) {
    const look = c.look
    _coinOuter.makeScale(look.s, look.s, look.s).setPosition(look.x, look.y, look.z)
    if (basis.ready) {
      _spinEuler.set(basis.rx, look.spin, basis.rz, basis.order)
      _spinMatrix.compose(basis.position, _spinQuat.setFromEuler(_spinEuler), basis.scale)
      _coinMatrix.multiplyMatrices(basis.a, _spinMatrix).multiply(basis.kInv).premultiply(_coinOuter)
    } else {
      _spinMatrix.makeRotationY(look.spin)
      _coinMatrix.multiplyMatrices(_coinOuter, _spinMatrix)
    }
    pool.writeSlot(c.slot, _coinMatrix)
  }

  system.syncTemplate = () => {
    pool.syncTemplate(system.templateRoot)
    if (refreshBasis()) for (const c of coins) if (!c.removed) writeCoinSlot(c)
  }

  system.spawn = (spec, now = performance.now()) => {
    const c = createCoinState(spec)
    c.removed = false
    c.bornFrame = system.frame // 예전 setGoldCoins 커밋 다음 프레임부터 움직였다
    c.slot = pool.allocate()
    writeCoinSlot(c)
    sparkles.spawn(c, spec.pos, c.seed, now)
    coins.push(c)
    if (!system.stepping) {
      system.stepping = true
      system.onFirstSpawn?.()
    }
    return c
  }

  // 렌더 프레임마다 한 번(phase와 무관하게 호출, 코인 이동만 phase가 'playing'일 때).
  system.step = (delta, now = performance.now()) => {
    system.frame += 1
    // 지난 프레임에 수집된 코인을 뺀다(예전: 수집 프레임은 그대로 그려지고 다음 React 커밋에 언마운트됐다).
    let kept = 0
    for (let i = 0; i < coins.length; i += 1) {
      const c = coins[i]
      if (c.collected) {
        c.removed = true
        pool.release(c.slot)
        c.slot = -1
        continue
      }
      coins[kept++] = c
    }
    coins.length = kept
    // Studio 모양 동기화는 일시정지 중에도(멈춘 동안 한 Apply도 바로 보이게).
    system.syncTemplate()
    for (let i = 0; i < coins.length; i += 1) {
      const c = coins[i]
      if (c.collected) continue
      if (system.frame - c.bornFrame < 1) continue
      if (useGameStore.getState().phase !== 'playing') continue
      const collected = stepCoinState(c, delta)
      writeCoinSlot(c)
      if (collected) collectCoinState(c)
    }
    sparkles.step(now)
  }

  system.clear = () => {
    for (const c of coins) { c.removed = true; pool.release(c.slot); c.slot = -1 }
    coins.length = 0
    sparkles.step(performance.now())
  }

  system.dispose = () => {
    system.clear()
    pool.dispose()
    sparkles.dispose()
  }

  return system
}

// 마운트된 층(Enemies 안의 GoldCoinLayer)이 여기 등록한다. Enemies의 드랍 flush가 이 함수로 코인을 넣는다.
let activeCoinSystem = null
export function spawnPooledGoldCoin(coin) {
  if (!activeCoinSystem || !coin?.pos) return false
  activeCoinSystem.spawn(coin)
  return true
}

/** 테스트·진단용. */
export function getGoldCoinLayerStats() {
  const s = activeCoinSystem
  if (!s) return null
  return { coins: s.coins.length, liveSlots: s.pool.liveCount, capacity: s.pool.capacity, sparkles: s.sparkles.liveCount() }
}

// 코인 프레임 콜백. 첫 코인이 들어올 때 마운트된다 — 예전 첫 GoldCoin처럼 그때 프레임 콜백 목록의 끝에 붙어,
// 같은 프레임의 다른 콜백(로자리·적·게임 시계)보다 뒤에 돈다(판 도중 한 번, 코인마다가 아니다).
function GoldCoinStepper({ system }) {
  useFrame((_, delta) => system.step(delta, performance.now()))
  return null
}

export function GoldCoinLayer() {
  const templateRef = useRef(null)
  const spinRef = useRef(null)
  const system = useMemo(() => createGoldCoinSystem(), [])
  const [stepping, setStepping] = useState(false)

  // 템플릿의 StudioTunedGroup 레이아웃 이펙트(튜닝 적용)가 먼저 돈 뒤(자식 먼저) 파츠 행렬·재질을 읽는다.
  useLayoutEffect(() => {
    system.templateRoot = templateRef.current
    system.spinNode = spinRef.current
    system.syncTemplate()
  })
  useLayoutEffect(() => {
    system.onFirstSpawn = () => setStepping(true)
    activeCoinSystem = system
    return () => {
      if (activeCoinSystem === system) activeCoinSystem = null
      system.onFirstSpawn = null
      system.dispose()
    }
  }, [system])

  return (
    <>
      {/* Studio 튜닝 템플릿 1벌 — 보이지 않고, 모든 코인 인스턴스가 이 모양·재질을 그대로 쓴다. */}
      <group ref={templateRef} visible={false}>
        <GoldCoinModel spinRef={spinRef} />
      </group>
      <primitive object={system.pool.root} />
      <primitive object={system.sparkles.outline} />
      <primitive object={system.sparkles.body} />
      {stepping && <GoldCoinStepper system={system} />}
    </>
  )
}

// 진입 예열(lib/runtimePrewarm.js, 모든 스테이지): 코인 풀(파츠당 InstancedMesh — 인스턴싱 툰·투명 툰(광택)·외곽선)과
// 반짝임(인스턴싱 투명 툰·외곽선 + 인스턴스 투명도), 그리고 숨긴 원본(일반 툰·외곽선·투명 툰). 게임이 쓰는 바로 그 공유 재질로
// 같은 모델·같은 풀 생성 함수의 스텁을 진입 때 붙인다(연필 PencilPoolPrewarm과 같은 방식).
const _prewarmZero = new THREE.Matrix4().makeScale(0, 0, 0)
function GoldCoinPoolPrewarm() {
  const templateRef = useRef(null)
  const pool = useMemo(() => createTemplateInstancePool({ name: 'gold-coin-pool-prewarm', capacity: 1 }), [])
  const sparkles = useMemo(() => createGoldCoinSparkleSystem(1), [])
  useLayoutEffect(() => {
    pool.syncTemplate(templateRef.current)
    const slot = pool.allocate()
    pool.writeSlot(slot, _prewarmZero)
    sparkles.prewarmOne()
    return () => pool.release(slot)
  }, [pool, sparkles])
  useEffect(() => () => { pool.dispose(); sparkles.dispose() }, [pool, sparkles])
  return (
    <>
      <group ref={templateRef}>
        <GoldCoinModel />
      </group>
      <primitive object={pool.root} />
      <primitive object={sparkles.outline} />
      <primitive object={sparkles.body} />
    </>
  )
}
registerPrewarm({ key: 'gold-coin-shine', when: { always: true }, Component: GoldCoinPoolPrewarm, source: 'components/GoldCoin.jsx' })

export default memo(GoldCoin)
