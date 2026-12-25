// Stage 7 「학교 앞 마을」 노란 학원 버스(H07) 런타임. 규칙 정본은 lib/villageBus.js, 데이터는 expansionContent.js stage7.busHazard.
// - 도로 A·B를 30초마다 번갈아 지나간다(20초 첫 버스). 2.0초 예고(도로 전체 빨간 빗금) 뒤 맵 밖에서 들어와 8u/s로 가로지른다.
//   주행 중 빗금은 버스가 아직 지나가지 않은 앞쪽만 남는다(지나간 구간은 바로 비움 — lib getVillageBusWarnRect). 보스 세로 길도 같다.
// - 보스 B11 '학원 차량 호출'(2026-12-05): 보스 패턴 b11_van 스냅샷(확장 공격 런타임)이 windup에 들어오면 그 길(로사리 z 가로, 폭 2u)에
//   노랑/검정 빗금 1.4초 → 작은 학원 승합차(버스 모델 0.8배, 3.2u × 1.6u)가 8u/s로 가로지른다. 로사리 피해 = 지금 HP 25%. 경적 b11VanHorn.
// - 좀비: 처음 닿은 좀비 피해 60 + 밀려남('치여 날아가 펑' 사망 연출), 한 번에 8마리까지만 피해 — 그 뒤는 밀기만. 보스 20.
// - 로사리: 지나갈 때마다 1회 최대 HP 12% + 밀려남. 마틸다는 건드리지 않는다(B01 — 스테이지 7 보스는 B11이라 B01은 마틸다뿐).
// 소리(2026-12-01 soundmini): 예고 = 버스 경적 stage7BusHorn, 주행 = 엔진 통과음 stage7BusPass(배정 정본 lib/stage7BusSfx.js), 치기 = slteraCrash.
// 매 프레임 할당 없음: 상태·스크래치·임팩트 객체를 ref로 재사용한다.
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { usePlayingFrame } from '../lib/usePlayingFrame.js'
import { useGameStore } from '../store/useGameStore.js'
import { enemyPool, enemySimulationRuntime, playerPos } from '../lib/refs.js'
import { getRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { isQaSandboxRunActive } from '../lib/qaSandbox.js'
import { firstRoadPassAtOrAfter } from '../lib/qaStartAtSeed.js'
import { emitSfx } from '../lib/sfxEvents.js'
import { getStage7BusHornCue, getStage7BusPassCue } from '../lib/stage7BusSfx.js'
import { createWeaponTargetScratch, resolveWeaponTarget, scanOrientedBoxEnemiesInto } from '../lib/weaponTargeting.js'
import { applyEnemyHit, isPointInOrientedBox2D } from '../lib/weaponCollision.js'
import { isBossType } from '../lib/burstEvents.js'
import { getStageBounds } from '../lib/stageConfig.js'
import { EXPANSION_STAGES } from '../lib/expansionContent.js'
import { expansionAttackSnapshots } from '../lib/expansionAttackRuntime.js'
import { slteraPlayerLaunch, startSlteraPlayerLaunch } from '../lib/slteraEvent.js'
import { KNOCK_FLIGHT_DEATH_STYLE } from '../lib/knockFlightDeath.js'
import {
  VILLAGE_BUS_BODY_PAD, VILLAGE_BUS_BOSS_PAD, VILLAGE_BUS_BOSS_SHOVE, VILLAGE_BUS_DAMAGE_SOURCE, VILLAGE_BUS_PHASE,
  VILLAGE_BUS_PLAYER_SHOVE, VILLAGE_BUS_ZOMBIE_SHOVE, claimVillageBusPlayerHit, claimVillageBusZombieHit,
  VILLAGE_BUS_KIND, createVillageBusState, getVillageBusShoveDir, getVillageBusSweepBox, getVillageBusWarnRect, publishVillageBusLive, resetVillageBusLive,
  startBossVanPass, stepVillageBus,
} from '../lib/villageBus.js'
import VillageBusModel from './VillageBusModel.jsx'
import { registerPlanarShadowCaster } from '../lib/planarShadow.js'
import { createMaterialStubs, registerPrewarm } from '../lib/runtimePrewarm.js'

const MATILDA_TYPE = 'B01'
const WARN_Y = 0.04
const THUD_GAP_MS = 150

// 빨간·흰 빗금 예고 텍스처(한 장 공유). 피해가 있는 예고라 빨간색.
let hatchTexture = null
function getHatchTexture() {
  if (hatchTexture || typeof document === 'undefined') return hatchTexture
  const c = document.createElement('canvas')
  c.width = 64; c.height = 64
  const g = c.getContext('2d')
  g.fillStyle = '#FF2A2A'; g.fillRect(0, 0, 64, 64) // 도로 A 빨간 노면 위에서도 읽히는 밝은 빨강(threemini 측정 ΔE 43~48, 0.45 이상)
  g.strokeStyle = '#FFFFFF'; g.lineWidth = 10
  for (let i = -64; i < 128; i += 32) { g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 64, 0); g.stroke() }
  hatchTexture = new THREE.CanvasTexture(c)
  hatchTexture.wrapS = hatchTexture.wrapT = THREE.RepeatWrapping
  hatchTexture.colorSpace = THREE.SRGBColorSpace
  return hatchTexture
}

// 노랑/검정 빗금(보스 승합차 길 — 공통 규칙: 노랑/검정 빗금 = 길 막힘).
let vanHatchTexture = null
function getVanHatchTexture() {
  if (vanHatchTexture || typeof document === 'undefined') return vanHatchTexture
  const c = document.createElement('canvas')
  c.width = 64; c.height = 64
  const g = c.getContext('2d')
  g.fillStyle = '#FFC61A'; g.fillRect(0, 0, 64, 64)
  g.strokeStyle = '#14120F'; g.lineWidth = 12
  for (let i = -64; i < 128; i += 32) { g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 64, 0); g.stroke() }
  vanHatchTexture = new THREE.CanvasTexture(c)
  vanHatchTexture.wrapS = vanHatchTexture.wrapT = THREE.RepeatWrapping
  vanHatchTexture.colorSpace = THREE.SRGBColorSpace
  return vanHatchTexture
}
// 예고 빗금 재질(도로 버스 = 빨강/흰, 보스 승합차 = 노랑/검정). 판과 진입 예열 스텁이 같은 함수로 만든다.
const createWarnMaterial = (map, opacity) => new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false, toneMapped: false })

// 진입 예열: 보스 승합차 빗금 재질은 판 동안 메시에 붙어 있지 않다(호출 때 바꿔 끼운다) — 그 캔버스 텍스처가 판 도중 처음 올라갔다
// (2026-12-20 late-load 쓸기, 스7 보스전 +14 s). 두 빗금을 숨긴 스텁으로 붙여 진입 때 올린다.
registerPrewarm({
  key: 'village-bus-warning',
  when: { features: ['H07'], bossSpecials: ['van_lane'] },
  create: () => createMaterialStubs('village-bus-warning-prewarm', [() => createWarnMaterial(getHatchTexture(), 0.55), () => createWarnMaterial(getVanHatchTexture(), 0.6)]),
  source: 'components/VillageBus.jsx',
})

// 보스 승합차 = 버스 모델 0.8배(길이 4u → 3.2u, 폭 2u → 1.6u, bossCall.vanLengthUnits/vanWidthUnits와 같다).
const VAN_MODEL_SCALE = 0.8
// 이 판 B11의 b11_van 스냅샷(windup 중) 찾기. 없으면 null.
function findBossVanSnapshot(bossId) {
  for (const snap of expansionAttackSnapshots.values()) if (snap.special === 'van_lane' && snap.type === bossId && snap.phase === 'windup') return snap
  return null
}

function createImpact() {
  return { source: { x: 0, z: 0 }, knockback: 0, knockbackMs: 0, ignoreSightBlock: true, deathStyleOverride: KNOCK_FLIGHT_DEATH_STYLE }
}
function setImpactToward(impact, x, z, dir, shove) {
  impact.source.x = x - dir.x
  impact.source.z = z - dir.z
  impact.knockback = shove.sec > 0 ? shove.distance / shove.sec : 0
  impact.knockbackMs = shove.sec * 1000
  return impact
}

export default function VillageBus({ stageId, gameKey }) {
  const cfg = EXPANSION_STAGES[stageId]?.busHazard
  const busRef = useRef(null)
  const warnRef = useRef(null)
  const warnMatRef = useRef(null)
  const s = useRef(null)
  if (s.current === null) {
    s.current = {
      bus: createVillageBusState(), bounds: getStageBounds(stageId), events: {}, box: {}, dir: { x: 0, z: 0 },
      scratch: createWeaponTargetScratch(), impact: createImpact(), lastThudMs: -Infinity, warnRect: { visible: false, centerX: 0, centerZ: 0, halfX: 0, halfZ: 0 },
    }
    // 테스트 페이지 「N초부터 시작」(샌드박스 판): 지난 버스를 연달아 내지 않고 지금 이후 첫 회차부터 센다. 0초 시작은 0 그대로.
    if (cfg && isQaSandboxRunActive()) s.current.bus.nextRoadK = firstRoadPassAtOrAfter(cfg, getRuntimeElapsedMs())
  }
  const vanRef = useRef(null)
  const warnMaterial = useMemo(() => createWarnMaterial(getHatchTexture(), 0.55), [])
  const vanWarnMaterial = useMemo(() => createWarnMaterial(getVanHatchTexture(), 0.6), [])
  useEffect(() => () => { warnMaterial.dispose(); vanWarnMaterial.dispose(); resetVillageBusLive() }, [warnMaterial, vanWarnMaterial])

  usePlayingFrame(() => {
    if (!cfg) return
    const st = s.current
    const bus = st.bus
    const nowMs = getRuntimeElapsedMs()
    const live = useGameStore.getState()
    // 보스가 죽으면 부른 승합차도 예고째 사라진다(다른 보스 기술과 같다). 도로 버스는 그대로 다닌다.
    if (live.bossDefeated && bus.plan?.kind === VILLAGE_BUS_KIND.BOSS) bus.phase = VILLAGE_BUS_PHASE.IDLE
    // 보스 승합차 호출: B11 패턴 스냅샷이 windup이면 그 길·방향으로 예고를 시작하고, 예고가 끝나는 순간(스냅샷 windup 끝) 출발한다.
    if (cfg.bossCall && bus.phase === VILLAGE_BUS_PHASE.IDLE) {
      const snap = findBossVanSnapshot(cfg.bossCall.bossId)
      if (snap && snap.gameKey === live.gameKey) {
        startBossVanPass(bus, cfg, { attackId: snap.attackId, laneZ: snap.vanLaneZ, direction: snap.vanDirection, driveStartMs: nowMs + Math.max(0, snap.windupMs - snap.elapsedMs) }, nowMs, st.bounds)
      }
    }
    const ev = stepVillageBus(bus, cfg, { nowMs, bounds: st.bounds }, st.events)
    publishVillageBusLive(bus, cfg, gameKey)
    const bossVan = bus.plan?.kind === VILLAGE_BUS_KIND.BOSS
    // 도로 버스: 예고 = 버스 경적, 주행 = 통과음. 보스 승합차: 예고 소리는 보스 손종(b11BusCall, 런타임), 출발 = 승합차 경적 b11VanHorn.
    if (ev.warningStarted && !bossVan) { try { emitSfx(getStage7BusHornCue()) } catch { /* 오디오는 선택 사항 */ } }
    if (ev.driveStarted) {
      if (bossVan) { try { emitSfx({ id: 'b11VanHorn', volume: 0.8 }) } catch { /* 오디오는 선택 사항 */ } }
      try { emitSfx(getStage7BusPassCue(bus.durationMs)) } catch { /* 오디오는 선택 사항 */ }
    }

    // 예고 빗금: 예고 중 = 길 전체, 주행 중 = 버스가 아직 지나가지 않은 앞쪽만(지나간 구간은 바로 비워 버스 뒤로 건널 수 있게).
    // 깜빡임으로 박자를 보인다. 빗금 무늬는 월드 좌표에 고정(2u 한 칸) — 사각형이 줄어도 무늬가 미끄러지지 않는다.
    const warn = warnRef.current
    const w = getVillageBusWarnRect(bus, cfg, st.warnRect)
    if (warn) {
      warn.visible = w.visible
      const mat = bossVan ? vanWarnMaterial : warnMaterial
      if (warn.material !== mat) warn.material = mat
      if (w.visible) {
        warn.position.set(w.centerX, WARN_Y, w.centerZ)
        warn.scale.set(w.halfX * 2, w.halfZ * 2, 1)
        const map = mat.map
        if (map) {
          // 평면은 x축 −90° 회전: 로컬 u = 월드 +x, 로컬 v = 월드 −z. 반복 = 반폭(2u당 한 칸), 오프셋으로 월드에 고정.
          map.repeat.set(w.halfX, w.halfZ)
          const ou = (w.centerX - w.halfX) / 2, ov = -(w.centerZ + w.halfZ) / 2
          map.offset.set(ou - Math.floor(ou), ov - Math.floor(ov))
        }
        const sinceWarn = nowMs - bus.warnStartMs
        mat.opacity = bus.phase === VILLAGE_BUS_PHASE.WARNING ? 0.45 + 0.3 * (0.5 + 0.5 * Math.sin(sinceWarn / 90)) : 0.5
      }
    }

    const driving = bus.phase === VILLAGE_BUS_PHASE.DRIVING || ev.passEnded
    for (const [ref, mine] of [[busRef, !bossVan], [vanRef, bossVan]]) {
      const model = ref.current
      if (!model) continue
      model.visible = mine && bus.phase === VILLAGE_BUS_PHASE.DRIVING
      if (model.visible) { model.position.set(bus.x, 0, bus.z); model.rotation.y = bus.heading }
    }
    if (!driving) return

    // ── 좀비 ──
    const box = getVillageBusSweepBox(bus, cfg, st.box)
    const scratch = st.scratch
    const count = scanOrientedBoxEnemiesInto(scratch, box.centerX, box.centerZ, box.yaw, box.halfWidth + VILLAGE_BUS_BOSS_PAD, box.halfDepth + VILLAGE_BUS_BOSS_PAD)
    let crashed = false
    let moved = false
    for (let i = 0; i < count; i += 1) {
      const special = scratch.special[i]
      const index = scratch.indices[i]
      const generation = special ? (scratch.generations[i] || null) : scratch.generations[i]
      const rb = special ?? resolveWeaponTarget(index, generation, null)
      if (!rb) continue
      const type = rb._enemyType
      if (special) {
        if (type === MATILDA_TYPE) continue // 마틸다: 영향 없음(막지도 늦추지도 않음)
        const t = rb.translation?.()
        if (!t) continue
        const boss = isBossType(type)
        const pad = boss ? VILLAGE_BUS_BOSS_PAD : VILLAGE_BUS_BODY_PAD
        if (!isPointInOrientedBox2D(box.centerX, box.centerZ, box.yaw, box.halfWidth + pad, box.halfDepth + pad, t.x, t.z)) continue
        const damage = claimVillageBusZombieHit(bus, cfg, special, { special: true, boss })
        if (damage < 0) continue
        const dir = getVillageBusShoveDir(bus, t.x, t.z, st.dir)
        if (applyEnemyHit(rb, generation, damage, setImpactToward(st.impact, t.x, t.z, dir, boss ? VILLAGE_BUS_BOSS_SHOVE : VILLAGE_BUS_ZOMBIE_SHOVE))) crashed = true
        continue
      }
      const x = enemyPool.posX[index]
      const z = enemyPool.posZ[index]
      if (!isPointInOrientedBox2D(box.centerX, box.centerZ, box.yaw, box.halfWidth + VILLAGE_BUS_BODY_PAD, box.halfDepth + VILLAGE_BUS_BODY_PAD, x, z)) continue
      const key = index * 65536 + (generation ?? 0)
      const damage = claimVillageBusZombieHit(bus, cfg, key)
      if (damage < 0) continue
      const dir = getVillageBusShoveDir(bus, x, z, st.dir)
      if (damage > 0) {
        if (applyEnemyHit(rb, generation, damage, setImpactToward(st.impact, x, z, dir, VILLAGE_BUS_ZOMBIE_SHOVE))) crashed = true
      } else {
        // 처치 상한(8)을 넘긴 몸: 피해 없이 길 밖으로 밀기만 한다.
        const v = VILLAGE_BUS_ZOMBIE_SHOVE.distance / VILLAGE_BUS_ZOMBIE_SHOVE.sec
        enemySimulationRuntime.applyHitIndex(enemyPool, index, generation, 0, dir.x * v, dir.z * v, VILLAGE_BUS_ZOMBIE_SHOVE.sec * 1000)
        moved = true
      }
    }
    if (moved) enemyPool.markSpatialChanged?.()

    // ── 로사리 ──
    if (live.phase === 'playing' && isPointInOrientedBox2D(box.centerX, box.centerZ, box.yaw, box.halfWidth + VILLAGE_BUS_BODY_PAD, box.halfDepth + VILLAGE_BUS_BODY_PAD, playerPos.x, playerPos.z)) {
      const damage = claimVillageBusPlayerHit(bus, cfg, live.player?.maxHp ?? 0, live.player?.hp ?? 0)
      if (damage > 0) {
        const dir = getVillageBusShoveDir(bus, playerPos.x, playerPos.z, st.dir)
        startSlteraPlayerLaunch(slteraPlayerLaunch, dir.x, dir.z, VILLAGE_BUS_PLAYER_SHOVE.distance, VILLAGE_BUS_PLAYER_SHOVE.sec)
        slteraPlayerLaunch.body?._applyKnockback?.(slteraPlayerLaunch.vx, slteraPlayerLaunch.vz, VILLAGE_BUS_PLAYER_SHOVE.sec * 1000)
        live.damagePlayer(damage, { source: VILLAGE_BUS_DAMAGE_SOURCE })
        try { emitSfx({ id: 'slteraCrash', volume: 0.85, rate: 0.9 }) } catch { /* 오디오는 선택 사항 */ }
        st.lastThudMs = nowMs
      }
    }
    if (crashed && nowMs - st.lastThudMs >= THUD_GAP_MS) {
      st.lastThudMs = nowMs
      try { emitSfx({ id: 'slteraCrash', volume: 0.55, rate: 0.85 }) } catch { /* 오디오는 선택 사항 */ }
    }
  })

  useEffect(() => {
    const releaseBus = registerPlanarShadowCaster(busRef, { width: 1.8, depth: 3.7, height: 1.85, shape: 'box' })
    const releaseVan = registerPlanarShadowCaster(vanRef, { width: 1.8 * VAN_MODEL_SCALE, depth: 3.7 * VAN_MODEL_SCALE, height: 1.85 * VAN_MODEL_SCALE, shape: 'box' })
    return () => { releaseBus(); releaseVan() }
  }, [])

  if (!cfg) return null
  return (
    <>
      <mesh ref={warnRef} visible={false} rotation={[-Math.PI / 2, 0, 0]} material={warnMaterial} renderOrder={2} name="village-bus-warning">
        <planeGeometry args={[1, 1]} />
      </mesh>
      <group ref={busRef} visible={false} name="village-bus">
        <VillageBusModel speed={cfg.speedUnitsPerSec} />
      </group>
      {cfg.bossCall && (
        <group ref={vanRef} visible={false} name="village-boss-van">
          <group scale={VAN_MODEL_SCALE}>
            <VillageBusModel speed={cfg.speedUnitsPerSec} />
          </group>
        </group>
      )}
    </>
  )
}
