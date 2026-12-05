// Stage 8 「새싹 상점가」 뻥튀기 기계 「뻥이요!」(H08) 런타임. 규칙 정본은 lib/marketPopCannon.js, 데이터는 expansionContent.js stage8.popCannon.
// - 40·100·160·220초에 터진다. 1.5초 예고: 압력 휘슬 + 할아버지 「뻥이요~」(cuePopCannonWarning) + 기계 둘레 바닥 원(반경 2.5u).
// - 터짐: 「뻥!」(cuePopCannonBlast) + 하얀 김 기둥. 원 안 좀비 40 + 1.5u 밀어냄(피해는 6마리까지, 그 뒤는 밀기만), 치프·보스 10(밀지 않음),
//   로사리 피해 0 + 1.0u 밀려남, 마틸다 영향 없음.
// 그림은 새로 만들지 않고 있는 것을 빌린다(새 메시 없음 — 전용 김 기둥·뻥튀기 조각은 threemini 차례):
//   예고 원 = 투사체 좀비 착탄 예정 원(projectileZombieShotPool DECAL_MARKER, 효과라 외곽선 없음),
//   김 기둥 = 처치 연기(BurstVfxLayer VFX_BURST.KILL_PUFF, 하얀 REEBOO 연기) 세 겹을 높이 0 · 1 · 2u에 쌓아 약 3u.
// 매 프레임 할당 없음: 상태·스크래치·임팩트 객체를 ref로 재사용한다. 그리는 메시가 없어서 null을 돌려준다.
import { useRef } from 'react'
import { usePlayingFrame } from '../lib/usePlayingFrame.js'
import { useGameStore } from '../store/useGameStore.js'
import { enemyPool, enemySimulationRuntime, playerImpulse, playerPos, projectileZombieShotPool } from '../lib/refs.js'
import { getRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { cuePopCannonBlast, cuePopCannonWarning } from '../lib/stageShopSfx.js'
import { createWeaponTargetScratch, resolveWeaponTarget, scanRadiusEnemiesInto } from '../lib/weaponTargeting.js'
import { applyEnemyHit } from '../lib/weaponCollision.js'
import { isBossType } from '../lib/burstEvents.js'
import { isChiefTypeCode } from '../lib/stageChiefContent.js'
import { SHOT_KIND, applyPlayerImpulse } from '../lib/projectileZombieShotPool.js'
import { VFX_BURST, spawnVfxBurst } from '../lib/vfxBursts.js'
import {
  POP_CANNON_BODY_PAD, POP_CANNON_BOSS_PAD, POP_CANNON_PLAYER_PUSH_SEC, POP_CANNON_ZOMBIE_PUSH_SEC,
  claimPopCannonPlayerHit, claimPopCannonZombieHit, createPopCannonState, getPopCannonConfig, getPopCannonPushDir,
  isInsidePopCannonBlast, stepPopCannon,
} from '../lib/marketPopCannon.js'

const MATILDA_TYPE = 'B01'
// 김 기둥: 처치 연기 세 겹(높이 u, 크기 배율). 흰 연기가 기계 위로 약 3u 솟는다.
const STEAM_LAYERS = Object.freeze([[0, 1.7], [1.0, 1.5], [2.0, 1.3]])

function createImpact() {
  // 스테이지 위험 요소 피해 — 로사리 공격 버프(주황 물약·떡볶이)를 받지 않는다.
  return { source: { x: 0, z: 0 }, knockback: 0, knockbackMs: 0, ignoreSightBlock: true, playerAttackBuff: false }
}
function setImpactAway(impact, x, z, dir, distance, sec) {
  impact.source.x = x - dir.x
  impact.source.z = z - dir.z
  impact.knockback = distance > 0 && sec > 0 ? distance / sec : 0
  impact.knockbackMs = distance > 0 ? sec * 1000 : 0
  return impact
}

export default function MarketPopCannon({ stageId }) {
  const cfg = getPopCannonConfig(stageId)
  const s = useRef(null)
  if (s.current === null) {
    s.current = {
      cannon: createPopCannonState(), events: {}, dir: { x: 0, z: 0 }, claim: {}, playerClaim: {},
      scratch: createWeaponTargetScratch(), impact: createImpact(),
    }
  }

  usePlayingFrame(() => {
    if (!cfg) return
    const st = s.current
    const nowMs = getRuntimeElapsedMs()
    const ev = stepPopCannon(st.cannon, cfg, { nowMs }, st.events)
    const [ox, oz] = cfg.originUnits
    if (ev.warningStarted) {
      cuePopCannonWarning()
      projectileZombieShotPool.spawnDecal(ox, oz, SHOT_KIND.DECAL_MARKER, cfg.radiusUnits, Math.max(0, st.cannon.popAtMs - nowMs))
    }
    if (!ev.popped) return
    cuePopCannonBlast()
    for (const [y, scale] of STEAM_LAYERS) spawnVfxBurst(VFX_BURST.KILL_PUFF, ox, y, oz, scale)

    // ── 좀비 ──
    const scratch = st.scratch
    const count = scanRadiusEnemiesInto(scratch, ox, oz, cfg.radiusUnits + POP_CANNON_BOSS_PAD)
    let moved = false
    for (let i = 0; i < count; i += 1) {
      const special = scratch.special[i]
      const index = scratch.indices[i]
      const generation = special ? (scratch.generations[i] || null) : scratch.generations[i]
      const rb = special ?? resolveWeaponTarget(index, generation, null)
      if (!rb) continue
      if (special) {
        const type = rb._enemyType
        if (type === MATILDA_TYPE) continue // 마틸다: 영향 없음
        const t = rb.translation?.()
        if (!t) continue
        const boss = isBossType(type)
        if (!isInsidePopCannonBlast(cfg, t.x, t.z, boss ? POP_CANNON_BOSS_PAD : POP_CANNON_BODY_PAD)) continue
        const hit = claimPopCannonZombieHit(st.cannon, cfg, special, { special: true, heavy: boss }, st.claim)
        if (!hit || hit.damage <= 0) continue
        const dir = getPopCannonPushDir(cfg, t.x, t.z, st.dir)
        applyEnemyHit(rb, generation, hit.damage, setImpactAway(st.impact, t.x, t.z, dir, hit.push, POP_CANNON_ZOMBIE_PUSH_SEC))
        continue
      }
      const x = enemyPool.posX[index]
      const z = enemyPool.posZ[index]
      if (!isInsidePopCannonBlast(cfg, x, z, POP_CANNON_BODY_PAD)) continue
      const heavy = isChiefTypeCode(enemyPool.type[index])
      const hit = claimPopCannonZombieHit(st.cannon, cfg, index * 65536 + (generation ?? 0), { heavy }, st.claim)
      if (!hit) continue
      const dir = getPopCannonPushDir(cfg, x, z, st.dir)
      if (hit.damage > 0) {
        applyEnemyHit(rb, generation, hit.damage, setImpactAway(st.impact, x, z, dir, hit.push, POP_CANNON_ZOMBIE_PUSH_SEC))
      } else if (hit.push > 0) {
        // 피해 상한(6)을 넘긴 몸: 피해 없이 밀기만 한다.
        const v = hit.push / POP_CANNON_ZOMBIE_PUSH_SEC
        enemySimulationRuntime.applyHitIndex(enemyPool, index, generation, 0, dir.x * v, dir.z * v, POP_CANNON_ZOMBIE_PUSH_SEC * 1000)
        moved = true
      }
    }
    if (moved) enemyPool.markSpatialChanged?.()

    // ── 로사리: 피해 0, 밀려남만 ──
    const live = useGameStore.getState()
    if (live.phase === 'playing' && isInsidePopCannonBlast(cfg, playerPos.x, playerPos.z, POP_CANNON_BODY_PAD)) {
      const hit = claimPopCannonPlayerHit(st.cannon, cfg, st.playerClaim)
      if (hit && hit.push > 0) {
        // 바닥을 미끄러지는 밀림(투사체 좀비 밀어내기와 같은 길 — 공중으로 날리지 않는다).
        const dir = getPopCannonPushDir(cfg, playerPos.x, playerPos.z, st.dir)
        const v = hit.push / POP_CANNON_PLAYER_PUSH_SEC
        applyPlayerImpulse(playerImpulse, dir.x * v, dir.z * v, POP_CANNON_PLAYER_PUSH_SEC * 1000)
      }
    }
  })

  return null
}
