// Stage 7 「학교 앞 마을」 노란 학원 버스(H07) 런타임. 규칙 정본은 lib/villageBus.js, 데이터는 expansionContent.js stage7.busHazard.
// - 도로 A·B를 30초마다 번갈아 지나간다(20초 첫 버스). 2.0초 예고(도로 전체 빨간 빗금) 뒤 맵 밖에서 들어와 8u/s로 가로지른다.
//   주행 중 빗금은 버스가 아직 지나가지 않은 앞쪽만 남는다(지나간 구간은 바로 비움 — lib getVillageBusWarnRect). 보스 세로 길도 같다.
// - 보스 B11 '학원 차량 호출': 보스가 살아 있으면 로사리 x에 세로 길(폭 3u) 1.5초 예고 뒤 위 → 아래로 지나간다.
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
import { emitSfx } from '../lib/sfxEvents.js'
import { getStage7BusHornCue, getStage7BusPassCue } from '../lib/stage7BusSfx.js'
import { createWeaponTargetScratch, resolveWeaponTarget, scanOrientedBoxEnemiesInto } from '../lib/weaponTargeting.js'
import { applyEnemyHit, isPointInOrientedBox2D } from '../lib/weaponCollision.js'
import { isBossType } from '../lib/burstEvents.js'
import { getStageBounds } from '../lib/stageConfig.js'
import { EXPANSION_STAGES } from '../lib/expansionContent.js'
import { slteraPlayerLaunch, startSlteraPlayerLaunch } from '../lib/slteraEvent.js'
import { KNOCK_FLIGHT_DEATH_STYLE } from '../lib/knockFlightDeath.js'
import {
  VILLAGE_BUS_BODY_PAD, VILLAGE_BUS_BOSS_PAD, VILLAGE_BUS_BOSS_SHOVE, VILLAGE_BUS_DAMAGE_SOURCE, VILLAGE_BUS_PHASE,
  VILLAGE_BUS_PLAYER_SHOVE, VILLAGE_BUS_ZOMBIE_SHOVE, claimVillageBusPlayerHit, claimVillageBusZombieHit,
  createVillageBusState, getVillageBusShoveDir, getVillageBusSweepBox, getVillageBusWarnRect, publishVillageBusLive, resetVillageBusLive, stepVillageBus,
} from '../lib/villageBus.js'
import VillageBusModel from './VillageBusModel.jsx'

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
  }
  const warnMaterial = useMemo(() => new THREE.MeshBasicMaterial({ map: getHatchTexture(), transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }), [])
  useEffect(() => () => { warnMaterial.dispose(); resetVillageBusLive() }, [warnMaterial])

  usePlayingFrame(() => {
    if (!cfg) return
    const st = s.current
    const bus = st.bus
    const nowMs = getRuntimeElapsedMs()
    const live = useGameStore.getState()
    const bossAlive = (live.bossAliveCount ?? 0) > 0 && live.currentStageId === stageId
    const ev = stepVillageBus(bus, cfg, { nowMs, bounds: st.bounds, playerX: playerPos.x, bossAlive }, st.events)
    publishVillageBusLive(bus, cfg, gameKey)
    if (ev.warningStarted) { try { emitSfx(getStage7BusHornCue()) } catch { /* 오디오는 선택 사항 */ } }
    if (ev.driveStarted) { try { emitSfx(getStage7BusPassCue(bus.durationMs)) } catch { /* 오디오는 선택 사항 */ } }

    // 예고 빗금: 예고 중 = 길 전체, 주행 중 = 버스가 아직 지나가지 않은 앞쪽만(지나간 구간은 바로 비워 버스 뒤로 건널 수 있게).
    // 깜빡임으로 박자를 보인다. 빗금 무늬는 월드 좌표에 고정(2u 한 칸) — 사각형이 줄어도 무늬가 미끄러지지 않는다.
    const warn = warnRef.current
    const w = getVillageBusWarnRect(bus, cfg, st.warnRect)
    if (warn) {
      warn.visible = w.visible
      if (w.visible) {
        warn.position.set(w.centerX, WARN_Y, w.centerZ)
        warn.scale.set(w.halfX * 2, w.halfZ * 2, 1)
        const map = warnMaterial.map
        if (map) {
          // 평면은 x축 −90° 회전: 로컬 u = 월드 +x, 로컬 v = 월드 −z. 반복 = 반폭(2u당 한 칸), 오프셋으로 월드에 고정.
          map.repeat.set(w.halfX, w.halfZ)
          const ou = (w.centerX - w.halfX) / 2, ov = -(w.centerZ + w.halfZ) / 2
          map.offset.set(ou - Math.floor(ou), ov - Math.floor(ov))
        }
        const sinceWarn = nowMs - bus.warnStartMs
        warnMaterial.opacity = bus.phase === VILLAGE_BUS_PHASE.WARNING ? 0.45 + 0.3 * (0.5 + 0.5 * Math.sin(sinceWarn / 90)) : 0.5
      }
    }

    const model = busRef.current
    const driving = bus.phase === VILLAGE_BUS_PHASE.DRIVING || ev.passEnded
    if (model) {
      model.visible = bus.phase === VILLAGE_BUS_PHASE.DRIVING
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
      const damage = claimVillageBusPlayerHit(bus, cfg, live.player?.maxHp ?? 0)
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

  if (!cfg) return null
  return (
    <>
      <mesh ref={warnRef} visible={false} rotation={[-Math.PI / 2, 0, 0]} material={warnMaterial} renderOrder={2} name="village-bus-warning">
        <planeGeometry args={[1, 1]} />
      </mesh>
      <group ref={busRef} visible={false} name="village-bus">
        <VillageBusModel speed={cfg.speedUnitsPerSec} />
      </group>
    </>
  )
}
