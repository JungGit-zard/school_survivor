import { describe, it, expect } from 'vitest'
import { EXPANSION_STAGES, EXPANSION_ENEMIES, EXPANSION_BOSSES, getExpansionStats } from './expansionContent.js'
import { createExpansionAttackState, stepExpansionAttack, expansionAttackContains, expansionAttackSnapshots, clearExpansionAttacks } from './expansionAttackRuntime.js'
import {eligibleBossPatterns} from './bossSpecials.js'
import { createEnemyEntityPool, enemyTypeToCode } from './enemyEntityPool.js'
import { createEnemySimulationRuntime, ENEMY_RUNTIME_HP, ENEMY_RUNTIME_SPEED } from './enemySimulation.js'
import { getNextStageId, isStageUnlocked, getStageConfig, isStageVisible } from './stageConfig.js'
import { getRuntimeSpawnEventsForStage } from './burstEvents.js'

describe('expansion live gameplay', () => {
 it('registers exact counts, append-only codes and absolute stats', () => {
  expect(Object.keys(EXPANSION_STAGES)).toHaveLength(5)
  expect(Object.keys(EXPANSION_ENEMIES)).toHaveLength(15)
  // 2026-11-29: B11(Stage 7 학원 원장)이 DATA.bosses 끝에 붙었다 — typeCode는 17~36 자리가 아니라 ENEMY_TYPE_NAMES 끝 121.
  // 2026-12-05: B12(Stage 8 상인회장)도 DATA.bosses 끝에 붙었다 — typeCode 129.
  expect(Object.keys(EXPANSION_BOSSES)).toHaveLength(7)
  Object.values(EXPANSION_ENEMIES).forEach((e,i)=>{
   expect(enemyTypeToCode(e.id)).toBe(17+i)
   expect(ENEMY_RUNTIME_HP[17+i]).toBeCloseTo(e.hp)
   expect(ENEMY_RUNTIME_SPEED[17+i]).toBeCloseTo(e.speedUnitsPerSec)
   expect(getExpansionStats(e.id).hp).toBe(e.hp)
  })
  Object.values(EXPANSION_BOSSES).forEach((b,i)=>expect(enemyTypeToCode(b.id)).toBe(b.id==='B11'?121:b.id==='B12'?129:32+i))
 })
 it('chains 5-10 by previous-stage boss proof while the release boundary hides navigation',()=>{
  const nav=(id,next)=>isStageVisible(id)&&isStageVisible(next)?next:null
  // Release entry boundary (a8ddfe0c, 1fcfc848) hides next-stage navigation into unreleased stages.
  expect(getNextStageId('stage5')).toBe(nav('stage5','stage6'))
  // stage6 is the Part 1 finale: no 'next stage' button even though stage7 is public (2026-12-01); its card opens from the lobby.
  expect(getNextStageId('stage6')).toBe(null)
  expect(getNextStageId('stage7')).toBe(nav('stage7','stage8'))
  expect(getNextStageId('stage10')).toBe(null)
  // f8a0ee89: only the previous stage's boss defeat unlocks; escape clears never do.
  expect(isStageUnlocked('stage6',{})).toBe(false)
  expect(isStageUnlocked('stage6',{stage5Clears:1})).toBe(false)
  expect(isStageUnlocked('stage6',{stage5BossDefeats:1})).toBe(true)
  for(let n=7;n<=10;n++) expect(isStageUnlocked(`stage${n}`,{[`stage${n-1}BossDefeats`]:1})).toBe(true)
  expect(getStageConfig('stage5').bossType).toBe('B10') // 2026-11-08 교무실 개편: B03 재탕 → B10 교감 좀비
  for(const s of Object.values(EXPANSION_STAGES)) {
   expect(getStageConfig(s.id).bossType).toBe(s.bossId)
   const events=getRuntimeSpawnEventsForStage(s.id)
   expect(events.filter(e=>e.type===s.bossId)).toEqual([{sec:150,type:s.bossId,count:1}])
   expect(events.filter(e=>e.type==='E08').map(e=>e.sec)).toEqual([90,180])
  }
 })
 it('all 15 pooled enemies survive simulation and move with real HP',()=>{
  const pool=createEnemyEntityPool(), rt=createEnemySimulationRuntime()
  for(const e of Object.values(EXPANSION_ENEMIES)) pool.spawn({type:e.id,hp:e.hp,maxHp:e.hp,x:4,z:8,spawnTimer:300})
  rt.step(pool,{delta:1/60,playerX:0,playerZ:0,halfX:7.5,halfZ:19.2,elapsedSec:2})
  expect(pool.activeCount).toBe(15)
  for(let i=0;i<=pool.highestActive;i++) if(pool.active[i]) expect(Math.hypot(pool.velX[i],pool.velZ[i])).toBeGreaterThan(0)
  const i=pool.nextActiveIndex(),generation=pool.generation[i]
  rt.applyHitIndex(pool,i,generation,99999,0,0,0)
  expect(pool.active[i]).toBe(0)
  expect(pool.activeCount).toBe(14)
 })
 it('boss attack snapshots lock, pause, hit once and clear on death/reset',()=>{
  clearExpansionAttacks()
  const state=createExpansionAttackState('B06','boss',1)
  const args={deltaMs:2500,playing:true,alive:true,gameKey:1,x:0,z:0,playerX:1,playerZ:2,hpRatio:1}
  stepExpansionAttack(state,args)
  expect(state.snapshot.targetXZ).toEqual([1,2])
  expect(state.snapshot.phase).toBe('windup')
  const snap=state.snapshot
  stepExpansionAttack(state,{...args,deltaMs:9999,playing:false,playerX:6})
  expect(state.snapshot).toBe(snap)
  expect(state.snapshot.elapsedMs).toBe(0)
  expect(stepExpansionAttack(state,{...args,deltaMs:1400}).damage).toBe(20)
  expect(stepExpansionAttack(state,{...args,deltaMs:10}).damage).toBe(0)
  stepExpansionAttack(state,{...args,deltaMs:0,alive:false})
  expect(expansionAttackSnapshots.size).toBe(0)
  expect(state.snapshot).toBe(null)
  clearExpansionAttacks()
 })
 it('executes both distinct patterns per boss with interior ring safe and edge hit',()=>{
  clearExpansionAttacks()
  for(const boss of Object.values(EXPANSION_BOSSES)) {
   expect(boss.patterns.length).toBeGreaterThanOrEqual(2)
   // 2026-12-05 S5~S7 보스 특수기: 패턴 선택은 HP 구간(hpRatioMin/Max)으로 거르고, 승합차 호출(gate bossVan)은 버스가 없는 이 테스트에서 건너뛴다.
   const rotation=eligibleBossPatterns(boss.patterns,1).filter(p=>p.gate!=='bossVan')
   const s=createExpansionAttackState(boss.id,boss.id,1)
   // 2026-12-05 stage8 새싹 상점가는 맵 가운데 (0, 0)에 시계탑 콜라이더가 있다 — 그런 보스는 자기 보스 앵커에서 쏜다.
   const lay=EXPANSION_STAGES[boss.stageId]?.layout
   const blocked=(lay?.obstacles??[]).some(o=>Math.abs(o.xUnits)<o.halfXUnits&&Math.abs(o.zUnits)<o.halfZUnits)
   const [ox,,oz]=blocked?lay.bossAnchorUnits:[0,0,0]
   const args={deltaMs:2500,playing:true,alive:true,gameKey:1,x:ox,z:oz,playerX:ox,playerZ:oz+1,hpRatio:1}
   stepExpansionAttack(s,args)
   expect(s.snapshot.patternId).toBe(rotation[0].id)
   stepExpansionAttack(s,{...args,deltaMs:10000})
   stepExpansionAttack(s,{...args,deltaMs:10000})
   // 건너뛴 승합차 호출은 재시도 한 번(250ms)을 쓰고 다음 패턴으로 넘어간다.
   if(!s.snapshot)stepExpansionAttack(s,{...args,deltaMs:300})
   expect(s.snapshot.patternId).toBe(rotation[1%rotation.length].id)
   if(s.snapshot.shape==='annulus'){
    expect(expansionAttackContains(s.snapshot,ox,oz)).toBe(false)
    expect(expansionAttackContains(s.snapshot,ox+rotation[1%rotation.length].rangeUnits,oz)).toBe(true)
   }
   stepExpansionAttack(s,{...args,alive:false})
  }
 })
})
