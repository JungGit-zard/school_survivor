// Stage 8 「새싹 상점가」 뻥튀기 기계 「뻥이요!」(H08) 런타임. 규칙 정본은 lib/marketPopCannon.js, 데이터는 expansionContent.js stage8.popCannon.
// - 40·100·160·220초에 터진다. 1.5초 예고: 압력 휘슬 + 할아버지 「뻥이요~」(cuePopCannonWarning) + 기계 둘레 바닥 원(반경 2.5u).
// - 터짐: 「뻥!」(cuePopCannonBlast) + 하얀 김 기둥. 원 안 좀비 40 + 1.5u 밀어냄(피해는 6마리까지, 그 뒤는 밀기만), 치프·보스 10(밀지 않음),
//   로사리 피해 0 + 1.0u 밀려남, 마틸다 영향 없음.
// 그림(2026-12-06 threemini 전용 그림): MarketPopCannonVisual이 이 컴포넌트의 상태(cannon)를 읽어 그린다 — 기계 원통 떨림·달아오름,
//   옅은 노랑 점선 예고 원(반경 2.5u, 같은 자리), 김 기둥, 튀밥 알갱이(expansion/marketPopCannonFx.js). 판정·소리는 여기 그대로.
// 매 프레임 할당 없음: 상태·스크래치·임팩트 객체를 ref로 재사용한다.
import { useRef } from 'react'
import { usePlayingFrame } from '../lib/usePlayingFrame.js'
import { useGameStore } from '../store/useGameStore.js'
import { enemyPool, enemySimulationRuntime, playerImpulse, playerPos } from '../lib/refs.js'
import { getRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { cuePopCannonBlast, cuePopCannonWarning } from '../lib/stageShopSfx.js'
import { createWeaponTargetScratch, resolveWeaponTarget, scanRadiusEnemiesInto } from '../lib/weaponTargeting.js'
import { applyEnemyHit } from '../lib/weaponCollision.js'
import { isBossType } from '../lib/burstEvents.js'
import { isChiefTypeCode } from '../lib/stageChiefContent.js'
import { applyPlayerImpulse } from '../lib/projectileZombieShotPool.js'
import MarketPopCannonVisual from './MarketPopCannonVisual.jsx'
import {
  POP_CANNON_BODY_PAD, POP_CANNON_BOSS_PAD, POP_CANNON_PLAYER_PUSH_SEC, POP_CANNON_ZOMBIE_PUSH_SEC,
  claimPopCannonPlayerHit, claimPopCannonZombieHit, createPopCannonState, getPopCannonConfig, getPopCannonPushDir,
  isInsidePopCannonBlast, stepPopCannon,
} from '../lib/marketPopCannon.js'

const MATILDA_TYPE = 'B01'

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
    if (ev.warningStarted) cuePopCannonWarning()
    if (!ev.popped) return
    cuePopCannonBlast()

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

  return cfg ? <MarketPopCannonVisual cfg={cfg} cannon={s.current.cannon} /> : null
}
