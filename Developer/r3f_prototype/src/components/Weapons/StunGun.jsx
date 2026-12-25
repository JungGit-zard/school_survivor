import { memo, useRef, useCallback, useMemo, useEffect } from 'react'
import { useFrame } from '@react-three/fiber'
import { usePlayingFrame } from '../../lib/usePlayingFrame.js'
import { createEffectSlotPool, createSlotMaterials, runEntryFixedSteps, usePlayingRawFrame, useRenderFrameCounter } from '../../lib/effectSlotPool.js'
import { lazyWeaponAssets } from '../../lib/weaponModelCache.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import * as THREE from 'three'
import { createMaterialStubs, registerPrewarm } from '../../lib/runtimePrewarm.js'
import { playerPos } from '../../lib/refs.js'
import { useGameStore } from '../../store/useGameStore.js'
import { scaleEffectVisual } from '../../lib/effectVisualScale.js'
import { applyEnemyHit, isEnemyHitLive } from '../../lib/weaponCollision.js'
import { findClosestEnemy } from '../../lib/weaponTargeting.js'
import { STUN_GUN_TARGET_RANGE, createStunGunHitSet, markStunGunHit, pickStunGunChainTarget } from '../../lib/stunGun.js'
import StudioTunedGroup from '../StudioTunedGroup.jsx'

let _stunBoltId  = 0
let _chainArcId  = 0

const BOLT_SPEED  = 16
const CHAIN_RANGE = 4.5
const CHAIN_ARC_SEGMENT_INDICES = Object.freeze([0, 1, 2, 3, 4])

// 2026-10-28 Terry 모바일 피드백: "전기충격기 효과가 모바일에서 거의 안 보임, 특히 2스테이지".
// 2스테이지 복도 바닥은 밝은 회색이라 옅은 노랑·조명 받는(toon) 재질의 머리카락 굵기 호가 묻혔다.
// → 조명 무관(MeshBasic) 고채도 노랑 + 푸른 테두리 층으로 밝은/어두운 바닥 모두에서 대비를 확보하고,
//    호 굵기·지속시간·볼트 크기를 키우며, 명중 지점에 짧은 스파크 링을 남긴다.
//    지오메트리는 모듈 공유(단위 박스/링)이고 재질은 호 슬롯 1개당 3개(모듈에서 한 번)라 체인 수가 늘어도 비용이 작다.
export const STUN_ARC_DURATION_SECS = 0.26
export const STUN_ARC_CORE_WIDTH = scaleEffectVisual(0.09)
export const STUN_ARC_EDGE_WIDTH = scaleEffectVisual(0.17)
export const STUN_BOLT_VISUAL_SCALE = scaleEffectVisual(0.42)
const STUN_ARC_JITTER = scaleEffectVisual(0.30)
const STUN_ELECTRIC_YELLOW = 0xffe600
// 2026-10-29 Terry: "효과 그래픽에 검은테두리 넣지말고 푸른색으로" — 남흑색 테두리를 전기 파랑으로 교체.
// 밝은 2스테이지 바닥 대비를 위해 명도는 낮게, 채도는 높게 유지한다.
export const STUN_ELECTRIC_EDGE = 0x1e6bff
const STUN_ARC_UNIT_BOX = new THREE.BoxGeometry(1, 1, 1)
const STUN_SPARK_RING = new THREE.RingGeometry(0.55, 1, 20)

function createStunEffectMaterial(color) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, toneMapped: false })
}
const stunBoltVisualPose = { x: Math.PI / 2, y: 0, z: 0, order: 'YXZ' }

// LightningBoltModel의 장축은 local +Y다. YXZ에서 X축으로 눕힌 뒤 yaw를 적용하면
// +Y가 표적을 향한 XZ delta와 일치한다. 프레임마다 pose 객체를 만들지 않고 재사용한다.
export function getStunBoltVisualPose(dx, dz) {
  stunBoltVisualPose.y = Number.isFinite(dx) && Number.isFinite(dz) && (dx * dx + dz * dz > Number.EPSILON)
    ? Math.atan2(dx, dz)
    : 0
  return stunBoltVisualPose
}

// 체인 호 endpoint는 발사/명중 좌표를 fallback으로 보관하되, 프레임마다 현재 정본 좌표를 쓴다.
// pooled 슬롯이 재사용되면 generation이 달라져 fallback에 고정하므로 다른 적에게 호가 점프하지 않는다.
export function resolveStunArcEndpoint(out, endpoint) {
  if (endpoint?.isPlayer) {
    out.x = playerPos.x
    out.z = playerPos.z
    return out
  }

  if (isEnemyHitLive(endpoint?.rb, endpoint?.generation)) {
    const translation = endpoint.rb.translation()
    if (Number.isFinite(translation.x) && Number.isFinite(translation.z)) {
      out.x = translation.x
      out.z = translation.z
      return out
    }
  }

  out.x = Number.isFinite(endpoint?.fallbackX) ? endpoint.fallbackX : 0
  out.z = Number.isFinite(endpoint?.fallbackZ) ? endpoint.fallbackZ : 0
  return out
}

// 번개 모델의 재질·지오메트리는 모듈 싱글턴이다(모든 슬롯과 Studio 미리보기가 같은 'weapon-stun-gun' 아이템으로 공유,
// lib/weaponModelCache.js와 같은 이유). 예전에는 볼트마다 useMemo로 새로 만들고 언마운트 때 버렸다.
const getLightningBoltAssets = lazyWeaponAssets(() => {
  const shape = new THREE.Shape()
  shape.moveTo( 0.06,  0.48)
  shape.lineTo( 0.18,  0.48)
  shape.lineTo(-0.04,  0.02)
  shape.lineTo( 0.12,  0.02)
  shape.lineTo(-0.06, -0.48)
  shape.lineTo(-0.18, -0.48)
  shape.lineTo( 0.04, -0.02)
  shape.lineTo(-0.12, -0.02)
  shape.closePath()
  return {
    geo: new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false }),
    // 조명 무관 고채도 노랑 + 흰 심지, 아래에 한 겹 크게 깐 전기 파랑 테두리(카툰 외곽선 역할).
    boltMat: new THREE.MeshBasicMaterial({ color: STUN_ELECTRIC_YELLOW, toneMapped: false }),
    coreMat: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    edgeMat: new THREE.MeshBasicMaterial({ color: STUN_ELECTRIC_EDGE, toneMapped: false }),
  }
})

export function LightningBoltModel() {
  const { geo, boltMat, coreMat, edgeMat } = getLightningBoltAssets()

  return (
    <StudioTunedGroup itemId="weapon-stun-gun">
      <group scale={[STUN_BOLT_VISUAL_SCALE, STUN_BOLT_VISUAL_SCALE, STUN_BOLT_VISUAL_SCALE]}>
      {/* 비행 자세(X축 +90°)에서 local +Z는 월드 아래쪽이다: 테두리는 +Z(아래)로, 흰 심지는 -Z(위)로 둔다. */}
      <mesh renderOrder={1} geometry={geo} material={edgeMat} scale={[1.32, 1.18, 0.8]} position={[0, 0, 0.06]} />
      <mesh renderOrder={2} geometry={geo} material={boltMat} />
      <mesh renderOrder={3} geometry={geo} material={coreMat} scale={[0.52, 0.52, 0.52]} position={[0, 0, -0.03]} />
      </group>
    </StudioTunedGroup>
  )
}

// ── 풀(2026-12-21, graphics-methodology 3.2·3.3·3.8) ───────────────────────────────────────────────
// 예전: 볼트마다 StunBoltProjectile(번개 모델 재질 3개·지오메트리 새로 생성 + 프레임 콜백 + StudioTunedGroup), 명중마다
// ChainArcVisual(재질 3개 새로 생성 + 프레임 콜백)을 React로 마운트했다. 지금: 무기를 장착할 때 볼트 슬롯·호 슬롯을 고정 개수만
// 마운트해 숨겨 두고, 볼트·호는 평범한 목록 항목이 슬롯을 빌려 ref로 그린다. 게임 로직(추적·명중·체인·스턴)은 목록에서 예전 콜백
// 본문 그대로 돈다(lib/effectSlotPool.js runEntryFixedSteps: 항목마다 자기 고정 스텝 시계, 만든 다음 렌더 프레임부터 = 예전 마운트 시점).
// 볼트·호는 한 목록에 예전 마운트 순서대로 둔다(같은 커밋이면 JSX 순서: 볼트 → 호).
// 끝난 볼트·호의 그림은 다음 프레임에 숨긴다 — 예전 컴포넌트는 끝난 프레임까지 그려지고 다음 커밋에 언마운트됐다.
// 볼트 슬롯 수: 발사는 볼트 목록이 비었을 때만, 명중한 볼트는 체인 볼트 하나로 바뀐다 → 살아 있는 볼트 ≤ 1,
// 끝난 프레임의 그림 1개를 더해 2. 여유 1.
export const STUN_BOLT_SLOTS = 3
// 호 슬롯 수: 명중마다 호 1개(0.26 s), 한 번 발사의 명중 수 = chainCount ≤ 4(카드 상한) + 1(영구 Lv5) = 5.
// 다음 발사는 쿨다운(기본 3 s) 뒤라 발사끼리 겹치지 않는다. 끝난 프레임의 호 1개를 더해 6.
export const STUN_ARC_SLOTS = 6

// 호 재질(테두리·심지·스파크)은 슬롯마다 하나씩, 모듈에서 한 번 만든다 — 투명도가 호마다 따로 움직인다.
const stunArcMaterials = createSlotMaterials(STUN_ARC_SLOTS, [
  () => createStunEffectMaterial(STUN_ELECTRIC_EDGE),
  () => createStunEffectMaterial(STUN_ELECTRIC_YELLOW),
  () => createStunEffectMaterial(0xfff6a0),
])

// 슬롯 하나 = 예전 ChainArcVisual의 그림(세그먼트 5개 + 명중 스파크).
const ChainArcSlot = memo(function ChainArcSlot({ slot }) {
  const [edgeMat, coreMat, sparkMat] = stunArcMaterials.get()[slot.index]
  const refs = slot.refs
  if (!refs.segments) refs.segments = []
  return (
    <>
      {CHAIN_ARC_SEGMENT_INDICES.map((i) => (
        <group key={i} ref={(node) => { refs.segments[i] = node }} visible={false}>
          <mesh renderOrder={2} geometry={STUN_ARC_UNIT_BOX} material={edgeMat} scale={[STUN_ARC_EDGE_WIDTH, STUN_ARC_EDGE_WIDTH * 0.5, 1.04]} position={[0, -0.02, 0]} />
          <mesh renderOrder={3} geometry={STUN_ARC_UNIT_BOX} material={coreMat} scale={[STUN_ARC_CORE_WIDTH, STUN_ARC_CORE_WIDTH, 1]} />
        </group>
      ))}
      <mesh ref={(node) => { refs.spark = node }} visible={false} renderOrder={4} geometry={STUN_SPARK_RING} material={sparkMat} rotation={[-Math.PI / 2, 0, 0]} />
    </>
  )
})

function hideChainArcSlot(slot) {
  if (!slot) return
  const segments = slot.refs.segments
  if (segments) for (let i = 0; i < segments.length; i += 1) if (segments[i]) segments[i].visible = false
  if (slot.refs.spark) slot.refs.spark.visible = false
}

function createChainArcEntry({ id, from, to, startMs }, bornFrame) {
  return {
    kind: 'arc',
    id,
    from,
    to,
    startMs,
    fromPoint: { x: from?.fallbackX ?? 0, z: from?.fallbackZ ?? 0 },
    toPoint: { x: to?.fallbackX ?? 0, z: to?.fallbackZ ?? 0 },
    bornFrame,
    startDelayFrames: 1, // 예전 setArcs(useState) 커밋 다음 프레임에 마운트됐다
    clock: null,
    visual: null,
    done: false,
  }
}

// 예전 ChainArcVisual의 usePlayingFrame 본문(한 고정 스텝). 그림 전용이라 슬롯 ref에 바로 쓴다.
function stepChainArc(entry, onDone) {
  const SEG_N    = 5
  const ARC_SECS = STUN_ARC_DURATION_SECS
  const t = Math.min((performance.now() - entry.startMs) / 1000 / ARC_SECS, 1)
  if (t >= 1) {
    if (entry.done) return
    entry.done = true
    onDone(entry)
    return
  }
  const slot = entry.visual
  if (!slot) return // 그림을 넘겨준 호 — 남은 일은 그림뿐이다
  const [edgeMat, coreMat, sparkMat] = stunArcMaterials.get()[slot.index]
  // 앞 절반은 완전 불투명으로 유지하고 뒤에서 빠르게 사라진다(짧은 화면에서도 한 프레임 이상 확실히 보이게).
  const opacity = t < 0.5 ? 1 : 1 - ((t - 0.5) / 0.5) ** 2
  edgeMat.opacity = opacity * 0.85
  coreMat.opacity = opacity
  sparkMat.opacity = opacity * 0.9

  const fromPoint = resolveStunArcEndpoint(entry.fromPoint, entry.from)
  const toPoint = resolveStunArcEndpoint(entry.toPoint, entry.to)
  const dx = toPoint.x - fromPoint.x
  const dz = toPoint.z - fromPoint.z
  const length = Math.hypot(dx, dz) || 1
  const px = -dz / length
  const pz = dx / length
  const segmentRefs = slot.refs.segments ?? []
  for (let i = 0; i < SEG_N; i += 1) {
    const next = i + 1
    const aT = i / SEG_N
    const bT = next / SEG_N
    const aJitter = i > 0 ? Math.sin(i * 7.3 + (fromPoint.x + fromPoint.z) * 5.1) * STUN_ARC_JITTER : 0
    const bJitter = next < SEG_N ? Math.sin(next * 7.3 + (fromPoint.x + fromPoint.z) * 5.1) * STUN_ARC_JITTER : 0
    const ax = fromPoint.x + dx * aT + px * aJitter
    const az = fromPoint.z + dz * aT + pz * aJitter
    const bx = fromPoint.x + dx * bT + px * bJitter
    const bz = fromPoint.z + dz * bT + pz * bJitter
    const segmentLength = Math.max(0.01, Math.hypot(bx - ax, bz - az))
    if (!segmentRefs[i]) continue
    segmentRefs[i].position.set((ax + bx) / 2, 0.55, (az + bz) / 2)
    segmentRefs[i].rotation.y = Math.atan2(bx - ax, bz - az)
    segmentRefs[i].scale.z = segmentLength
    segmentRefs[i].visible = true
  }
  const spark = slot.refs.spark
  if (spark) {
    spark.position.set(toPoint.x, 0.56, toPoint.z)
    spark.scale.setScalar(0.14 + t * 0.26)
    spark.visible = true
  }
}

// 볼트 슬롯 = 예전 StunBoltProjectile의 그림 트리(그룹 + 번개 모델).
const StunBoltSlot = memo(function StunBoltSlot({ slot }) {
  const refs = slot.refs
  return (
    <group ref={(node) => { refs.group = node }} visible={false} position={[0, 0.55, 0]}>
      <LightningBoltModel />
    </group>
  )
})

function hideStunBoltSlot(slot) {
  if (slot?.refs.group) slot.refs.group.visible = false
}

export function createStunBoltEntry(spec, bornFrame) {
  return {
    kind: 'bolt',
    ...spec,
    pos: { x: spec.startX, z: spec.startZ },
    age: 0,
    done: false,
    bornFrame,
    startDelayFrames: 1, // 예전 setBolts(useState) 커밋 다음 프레임에 마운트됐다
    clock: null,
    visual: null,
    shown: false,
    // 예전 프레임 콜백이 그룹에 바로 쓰던 위치·자세. 렌더 프레임마다 슬롯에 옮긴다(마지막 스텝 값 = 예전 화면).
    look: { stepped: false, x: spec.startX, z: spec.startZ, rx: 0, ry: 0, rz: 0, order: 'XYZ' },
  }
}

const STUN_STAGGER_MS = 600
const STUN_BOLT_RUNTIME = Object.freeze({ isEnemyHitLive, applyEnemyHit, emitSfx })

// 예전 StunBoltProjectile의 usePlayingFrame 본문(한 고정 스텝). ctx = { damage, critChance, critMultiplier, onHit, onExpire }
// + 게임 함수(isEnemyHitLive·applyEnemyHit·emitSfx — 테스트는 대신 넣을 수 있다).
export function stepStunBolt(entry, delta, ctx) {
  if (entry.done) return
  // 게임에서는 모듈 함수 그대로, 테스트는 ctx로 바꿔 넣는다(같은 이름으로 가린다).
  const { isEnemyHitLive = STUN_BOLT_RUNTIME.isEnemyHitLive, applyEnemyHit = STUN_BOLT_RUNTIME.applyEnemyHit, emitSfx = STUN_BOLT_RUNTIME.emitSfx } = ctx
  const { targetRb, targetGeneration, chainDepth } = entry
  const frameDelta = Math.min(delta, 1 / 30)
  entry.age += delta
  if (entry.age > 2.5) { entry.done = true; ctx.onExpire(entry); return }

  if (!isEnemyHitLive(targetRb, targetGeneration)) { entry.done = true; ctx.onExpire(entry); return }

  const tt   = targetRb.translation()
  const dx   = tt.x - entry.pos.x
  const dz   = tt.z - entry.pos.z
  const dist = Math.hypot(dx, dz) || 0.001

  if (dist < 0.4) {
    entry.done = true
    // 영구 강화 Lv10 「짧은 경직」: 밀지 않고 제자리에 세운다(넉백 시간 = 멈춤 시간). 보스·마틸다는 넉백 0이면 그대로 움직인다.
    const stagger = Math.random() < (ctx.staggerChance ?? 0)
    const hit = applyEnemyHit(targetRb, targetGeneration, ctx.damage, { knockback: stagger ? 0 : 2.2, knockbackMs: stagger ? STUN_STAGGER_MS : 80, critChance: ctx.critChance, critMultiplier: ctx.critMultiplier, vfxKey: 'stunGun' })
    if (hit) {
      emitSfx({
        id: 'stunGunHit',
        volume: 0.09625, // 현재 0.1925의 50%
        rate: 0.448 * (1 + Math.min(chainDepth, 2) * 0.06), // 현재 0.64의 70%
      })
    }
    ctx.onHit(entry, tt.x, tt.z, targetRb, targetGeneration, entry.sourceEndpoint, entry.hitSet, entry.chainsLeft, chainDepth)
    return
  }

  const travel = Math.min(BOLT_SPEED * frameDelta, dist)
  entry.pos.x += (dx / dist) * travel
  entry.pos.z += (dz / dist) * travel
  const pose = getStunBoltVisualPose(dx, dz)
  const look = entry.look
  look.stepped = true
  look.x = entry.pos.x
  look.z = entry.pos.z
  look.rx = pose.x
  look.ry = pose.y
  look.rz = pose.z
  look.order = pose.order
}

// 볼트 그림: 처음 보이는 프레임엔 새 마운트 상태(시작 위치, 회전 0), 스텝이 돈 뒤엔 마지막 스텝의 위치·자세.
function showStunBolt(entry) {
  const group = entry.visual?.refs.group
  if (!group) return
  if (!entry.shown) {
    entry.shown = true
    group.position.set(entry.startX, 0.55, entry.startZ)
    group.rotation.set(0, 0, 0, 'XYZ')
  }
  const look = entry.look
  if (look.stepped) {
    group.position.set(look.x, 0.55, look.z)
    group.rotation.set(look.rx, look.ry, look.rz, look.order)
  }
  group.visible = true
}

export function StunGunWeapon() {
  const frameRef   = useRenderFrameCounter()
  const active     = useGameStore(s => s.weapons.stunGun.active)
  const cooldown   = useGameStore(s => s.weapons.stunGun.cooldown)
  const damage     = useGameStore(s => s.weapons.stunGun.damage)
  const critChance = useGameStore(s => s.weapons.stunGun.critChance)
  const critMultiplier = useGameStore(s => s.weapons.stunGun.critMultiplier)
  const staggerChance = useGameStore(s => s.weapons.stunGun.permanentStunChance ?? 0)
  const chainCount = useGameStore(s => s.weapons.stunGun.chainCount)
  const phase      = useGameStore(s => s.phase)

  const boltPool = useMemo(() => createEffectSlotPool(STUN_BOLT_SLOTS, 'stungun-bolt'), [])
  const arcPool  = useMemo(() => createEffectSlotPool(STUN_ARC_SLOTS, 'stungun-arc'), [])
  const lastFireRef = useRef(0)
  // 볼트·호 항목(예전 마운트 순서).
  const effectsRef = useRef([])
  // 예전 발사 게이트 `bolts.length > 0`은 지난 프레임 끝에 커밋된 볼트 목록을 봤다 → 프레임 끝의 볼트 수.
  const committedBoltCountRef = useRef(0)
  // 끝난 볼트·호의 그림(다음 프레임에 숨긴다).
  const pendingHidesRef = useRef([])
  // 볼트 스텝이 읽는 값(예전 StunBoltProjectile props: 렌더마다 최신 값).
  const boltCtx = useMemo(() => ({ damage: 0, critChance: 0, critMultiplier: 1, staggerChance: 0, onHit: null, onExpire: null }), [])
  boltCtx.damage = damage
  boltCtx.critChance = critChance
  boltCtx.critMultiplier = critMultiplier
  boltCtx.staggerChance = staggerChance

  // A replacement card can drop the weapon while a shot is in the air. Rendering null unmounts it
  // without its onExplode/onExpire, so the entry stayed in the list and re-acquiring the weapon
  // relaunched it from its old spot (same bug class as balanceqa F1 for onigiri/miniRosari).
  useEffect(() => {
    if (active) return
    effectsRef.current = []
    pendingHidesRef.current = []
    committedBoltCountRef.current = 0
    boltPool.releaseAll()
    arcPool.releaseAll()
  }, [active, boltPool, arcPool])

  const scheduleHide = useCallback((entry) => {
    if (entry.visual) pendingHidesRef.current.push({ entry, slot: entry.visual, frame: frameRef.current })
  }, [frameRef])

  const removeEffect = useCallback((entry) => {
    effectsRef.current = effectsRef.current.filter((e) => e !== entry)
    scheduleHide(entry)
  }, [scheduleHide])

  const createBolt = useCallback((spec) => {
    const entry = createStunBoltEntry(spec, frameRef.current)
    hideStunBoltSlot(boltPool.acquire(entry))
    return entry
  }, [boltPool, frameRef])

  const onBoltHit = useCallback((entry, hitX, hitZ, hitRb, hitGeneration, sourceEndpoint, hitSet, chainsLeft, chainDepth) => {
    const hitEndpoint = { rb: hitRb, generation: hitGeneration, fallbackX: hitX, fallbackZ: hitZ }
    removeEffect(entry)
    const arc = createChainArcEntry({
      id:      ++_chainArcId,
      from:    sourceEndpoint,
      to:      hitEndpoint,
      startMs: performance.now(),
    }, frameRef.current)
    hideChainArcSlot(arcPool.acquire(arc))
    let chainBolt = null
    if (chainsLeft > 0) {
      const next = pickStunGunChainTarget(hitX, hitZ, hitSet, CHAIN_RANGE)
      if (next) {
        markStunGunHit(hitSet, next.rb, next.generation)
        chainBolt = createBolt({
          id:              ++_stunBoltId,
          startX:          hitX,
          startZ:          hitZ,
          sourceEndpoint:  hitEndpoint,
          targetRb:        next.rb,
          targetGeneration: next.generation,
          hitSet,
          chainsLeft: chainsLeft - 1,
          chainDepth: chainDepth + 1,
        })
      }
    }
    // 같은 커밋에 마운트된 것은 JSX 순서(볼트 → 호)로 프레임 콜백이 붙었다.
    effectsRef.current = chainBolt ? [...effectsRef.current, chainBolt, arc] : [...effectsRef.current, arc]
  }, [removeEffect, createBolt, arcPool, frameRef])

  boltCtx.onHit = onBoltHit
  boltCtx.onExpire = removeEffect

  usePlayingFrame(({ clock }) => {
    if (!active || phase !== 'playing') return
    const now = clock.elapsedTime * 1000   // 다른 무기들과 동일한 타임소스
    if (now - lastFireRef.current < cooldown) return
    if (committedBoltCountRef.current > 0) return
    const nearest = findClosestEnemy(STUN_GUN_TARGET_RANGE)
    if (!nearest) return
    lastFireRef.current = now
    emitSfx({ id: 'stunGunFire', volume: 0.5, rate: 0.7 })

    const hitSet = createStunGunHitSet(nearest.rb, nearest.generation)
    const bolt = createBolt({
      id:              ++_stunBoltId,
      startX:          playerPos.x,
      startZ:          playerPos.z,
      sourceEndpoint:  { isPlayer: true, fallbackX: playerPos.x, fallbackZ: playerPos.z },
      targetRb:        nearest.rb,
      targetGeneration: nearest.generation,
      hitSet,
      chainsLeft: chainCount - 1,
      chainDepth: 0,
    })
    // 예전 setBolts([새 볼트]) — 볼트 목록을 이 볼트 하나로 바꾼다(호는 그대로).
    const kept = []
    for (const e of effectsRef.current) {
      if (e.kind === 'bolt') { e.done = true; scheduleHide(e) } else kept.push(e)
    }
    kept.push(bolt)
    effectsRef.current = kept
  })

  // 예전 볼트·호 컴포넌트들의 usePlayingFrame(목록 순서, 항목마다 자기 고정 스텝 시계).
  const stepBoltFn = useCallback((entry, delta) => stepStunBolt(entry, delta, boltCtx), [boltCtx])
  const stepArcFn  = useCallback((entry) => stepChainArc(entry, removeEffect), [removeEffect])
  usePlayingRawFrame((_, delta) => {
    const frame = frameRef.current
    const list = effectsRef.current
    for (let i = 0; i < list.length; i += 1) {
      const entry = list[i]
      if (entry.done) continue
      runEntryFixedSteps(entry, frame, delta, entry.kind === 'bolt' ? stepBoltFn : stepArcFn)
    }
    let bolts = 0
    for (const e of effectsRef.current) if (e.kind === 'bolt') bolts += 1
    committedBoltCountRef.current = bolts
  })

  // STUDIO_OUTER_MOTION_ONLY — 이 파일의 프레임 콜백은 LightningBoltModel(StudioTunedGroup)을 감싼 볼트 슬롯 그룹(refs.group)의
  // 위치·회전·표시와 Studio 밖 호 슬롯만 쓴다. Studio 파츠에는 손대지 않는다.
  // 그림. 일시정지 중에도 돈다(예전 마운트된 볼트는 멈춘 화면에도 그려졌다).
  useFrame(() => {
    const frame = frameRef.current
    const pending = pendingHidesRef.current
    if (pending.length > 0) {
      let kept = 0
      for (let i = 0; i < pending.length; i += 1) {
        const item = pending[i]
        const owned = item.slot.owner === item.entry
        if (item.frame >= frame) {
          // 이번 프레임에 끝났다: 예전 컴포넌트는 이 프레임까지 그려졌다(첫 프레임에 끝난 볼트도 한 번은 보였다).
          if (owned && item.entry.kind === 'bolt' && frame - item.entry.bornFrame >= item.entry.startDelayFrames) showStunBolt(item.entry)
          pending[kept++] = item
          continue
        }
        if (!owned) continue
        if (item.entry.kind === 'bolt') {
          hideStunBoltSlot(item.slot)
          boltPool.release(item.slot)
        } else {
          hideChainArcSlot(item.slot)
          arcPool.release(item.slot)
        }
      }
      pending.length = kept
    }
    const list = effectsRef.current
    for (let i = 0; i < list.length; i += 1) {
      const entry = list[i]
      if (entry.kind !== 'bolt' || !entry.visual) continue
      if (frame - entry.bornFrame < entry.startDelayFrames) continue
      showStunBolt(entry)
    }
  })

  if (!active) return null
  return (
    <>
      {boltPool.slots.map((slot) => <StunBoltSlot key={slot.index} slot={slot} />)}
      {arcPool.slots.map((slot) => <ChainArcSlot key={slot.index} slot={slot} />)}
    </>
  )
}

// 진입 예열(lib/runtimePrewarm.js, 2026-12-20 일반성 규칙): 스턴건 호(투명·toneMapped false) 슬롯 재질과 번개 모델(불투명·toneMapped false) 재질.
// 무기 풀(stageRunProfile.weaponIds)에 이 무기가 있는 스테이지면 게임이 쓰는 바로 그 재질을 숨긴 스텁에 붙여 진입 때 컴파일한다
// (공유 재질이라 스텁이 버리지 않는다). 이후 판 도중 재질을 새로 만들지 않는다.
registerPrewarm({
  key: 'weapon-fx:StunGun.jsx',
  when: { weapons: ['stunGun'] },
  create: () => {
    const { boltMat, coreMat, edgeMat } = getLightningBoltAssets()
    return createMaterialStubs('stun-gun-fx', [], { shared: [...stunArcMaterials.all(), edgeMat, boltMat, coreMat] })
  },
  source: 'components/Weapons/StunGun.jsx',
})
