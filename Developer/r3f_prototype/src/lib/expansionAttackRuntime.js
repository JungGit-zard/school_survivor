import { EXPANSION_ENEMIES, EXPANSION_BOSSES, EXPANSION_BEHAVIORS, EXPANSION_LIMITS, EXPANSION_STAGES } from './expansionContent.js'
import { AUTHORED_ATTACK_BOSSES } from './stage5ViceBoss.js'
import { NOVEL2_EXPANSION_ENEMIES } from './novelZombie2Content.js'
import { getStageObjectSightObstacles } from '../components/StageObjects/stageObjectColliders.js'
import { cueExpansionBehaviorSfx } from './enemyAbilitySfx.js'
import { emitSfx } from './sfxEvents.js'
import { applyBossSpecial, armMoveHpBudget, bossSpecialHitContains, certifyWaveRingsEscape, eligibleBossPatterns, readExpansionPlayerHp, resolveBossHitDamage } from './bossSpecials.js'
import { canCallBossVan, isVillageBusQuietFor, villageBusLive } from './villageBus.js'
import { lowerMarketShutter, marketShutterHazard, marketShutterLive, planMarketShutter, raiseMarketShutter, stepMarketShutter } from './marketShutter.js'
import { getRuntimeElapsedMs } from './gameRuntimeTime.js'
import { clearBossSummonWarning } from './expansionBossSummons.js'
import { expansionAuthoredPolygons, expansionPolygonContains, expansionSafetyContext, buildExpansionSafetyGeometry, certifyExpansionEscape, EXPANSION_PLAYER_RADIUS, EXPANSION_SAFETY_LIMITS, EXPANSION_SAFE_WIDTH } from './expansionAttackSafety.js'
// Gameplay-owned snapshots; visuals consume the identical locked geometry used by damage.
export const expansionAttackSnapshots = new Map()
const poolStates = new WeakMap()
// Stage 8 B12 셔터 벽(lib/marketShutter.js)도 판이 끝나거나 바뀌면 걷는다(Game.jsx가 gameKey·스테이지·게임오버마다 부른다).
// 보스 소환 경고(HUD 줄)도 함께 지운다.
export function clearExpansionAttacks() { expansionAttackSnapshots.clear(); lowerMarketShutter(); clearBossSummonWarning() }
// 2차 신규 좀비(E94 대걸레 rootline · E97 뜀틀 hop)는 확장 DATA.enemies 밖(typeCode 94~111)이지만 같은 행동 표를 탄다.
// 확장 표에 행을 넣으면 typeCode 37~75가 밀리므로 합성 조회로만 붙인다(B10 보스 배선과 같은 방식).
export function expansionNormalEnemy(type) { return EXPANSION_ENEMIES[type]??NOVEL2_EXPANSION_ENEMIES[type] }
export function cancelExpansionAttack(state) {
 if(!state)return
 // B12가 죽거나 사라지면 그가 세운 셔터 벽도 바로 걷힌다(다른 보스 상태는 벽 주인이 아니라 아무 일도 없다).
 if(marketShutterLive.ownerKey===state.key)lowerMarketShutter(state.key)
 expansionAttackSnapshots.delete(state.key); state.snapshot=null; state.cancelled=true
 if(state.mirror){expansionAttackSnapshots.delete(state.mirror.key);state.mirror=null}
}
// R5(2026-11-29 Stage 7 B11 '전단지 폭풍' 격노): phase2MirrorSector 패턴은 격노 중 같은 부채꼴을 반대쪽(180°)에도 하나 더 낸다.
// 따로 키를 가진 스냅샷이라 텔레그래프 레이어(ExpansionHazardLayer)가 그대로 그리고, 진행·판정은 주 스냅샷과 같은 프레임에 한다.
// 안전 인증에 실패하면 거울 부채꼴만 빠진다(주 공격은 그대로).
function buildMirrorSnapshot(state,s,p,context,a) {
 const dir=[-s.directionXZ[0],-s.directionXZ[1]]
 const o=s.originXZ
 const key=`${state.key}:mirror`
 const m={...s,key,attackId:`${s.attackId}:mirror`,sourceEntityId:key,directionXZ:dir,yaw:Math.atan2(dir[0],dir[1]),
  targetXZ:[o[0]*2-s.targetXZ[0],o[1]*2-s.targetXZ[1]],elapsedMs:0,phase:'windup',hit:false,mirrorOf:state.key}
 // 탈출 인증은 주 부채꼴을 빼고 한다(주 부채꼴은 이미 인증됐고 거울은 보스 등 뒤 — 플레이어가 주 부채꼴 안에 서 있어도 거울은 막지 않는다).
 const others=[];for(const snap of expansionAttackSnapshots.values())if(snap!==s)others.push(snap)
 buildSnapshotSafety(m,p,context,a,others)
 return m.safetyPolygons.length && m.escapeChannel ? m : null
}
export function createExpansionAttackState(type,key,gameKey=0) {
 return {type,key,gameKey,ageMs:0,nextMs:2500,nextSafetyMs:0,safetyAttempts:0,patternIndex:0,snapshot:null,cancelled:false,enraged:false,enrageRemainingMs:0,hit:false,velocityX:0,velocityZ:0,moveRemaining:0,result:{damage:0,velocityX:0,velocityZ:0,stop:false,noContact:false}}
}
function normalPattern(e) {
 const b=EXPANSION_BEHAVIORS[e.behaviorId]
 const shape={lob:'disk',trail:'disk',pulse:'disk',dash:'line',fan:'sector',rootline:'line',hop:'disk',beam:'line',orbit:'sector',ring:'annulus',cross:'cross',sidestep:'line'}[e.behaviorId]
 // e.attackDamage: 적별 특수행동 피해 덮어쓰기(Stage 6 E20 국민체조 7, 2026-11-08 wave 5). 공유 행동 표(DATA.behaviors)는
 // stage7~10도 쓰므로 고치지 않는다 — 필드가 없는 적은 표 값 그대로.
 return {...b,id:e.id.toLowerCase()+'_special',shape,origin:['lob','hop'].includes(e.behaviorId)?'player_snapshot':'boss_snapshot',damage:e.attackDamage??b.attackDamage,angleDeg:e.behaviorId==='orbit'?120:60,rangeUnits:['lob','hop'].includes(e.behaviorId)?b.widthUnits:b.rangeUnits}
}
function buildSnapshot(state,p,a) {
 const dx=a.playerX-a.x,dz=a.playerZ-a.z,length=Math.hypot(dx,dz)||1
 let tx=a.playerX,tz=a.playerZ
 const e=expansionNormalEnemy(state.type)
 if(e?.behaviorId==='hop' && length>2) {tx=a.x+dx/length*2;tz=a.z+dz/length*2} // 2 units / .5 blocks
 const origin=p.origin==='player_snapshot'?[tx,tz]:[a.x,a.z]
 return {...p,type:state.type,key:state.key,attackId:`${state.key}:${state.patternIndex}`,sourceEntityId:state.key,patternId:p.id,originXZ:origin,targetXZ:[tx,tz],sourceXZ:[a.x,a.z],directionXZ:[dx/length,dz/length],yaw:Math.atan2(dx,dz),phase:'windup',elapsedMs:0,gameKey:state.gameKey,hit:false,rangeUnits:snapshotRangeUnits(p,origin,a.playerX,a.playerZ)}
}
// R1(Stage 6 훈화 고리): radiusMode 'player_distance'면 외반경 = clamp(원점–플레이어 거리 + padding, min, max).
// 고리 띠가 windup 시작 순간의 플레이어를 정확히 지난다 — 어디에 서 있든 기믹이 살아 있다. 그 외 패턴은 rangeUnits 그대로.
export function snapshotRangeUnits(p,origin,playerX,playerZ) {
 if(p.radiusMode!=='player_distance')return p.rangeUnits
 const d=Math.hypot(playerX-origin[0],playerZ-origin[1])
 return Math.min(p.maxRangeUnits??Infinity,Math.max(p.minRangeUnits??0,d+(p.radiusPaddingUnits??0)))
}
// R4: ignoresSightBlockers면 피해 기하는 장애물 없이 만든다(훈화는 골대 뒤에서도 들린다). 탈출 인증은 원래 문맥(실제 골대).
// 2026-12-05 보스 특수기: 퍼지는 고리(wave_rings)는 정적 탈출 인증 대신 시뮬레이션 인증(bossSpecials.certifyWaveRingsEscape)을 쓴다.
function buildSnapshotSafety(s,p,context,a,others) {
 s.safetyBounds={halfX:context.halfX,halfZ:context.halfZ}
 s.safetyPolygons=buildExpansionSafetyGeometry(s,(p.ignoresSightBlockers||s.ignoresSightBlockers)?{...context,obstacles:[]}:context)
 s.escapeChannel=s.special==='wave_rings'?certifyWaveRingsEscape(s,a,context,[...others]):certifyExpansionEscape(s,a,context,others)
}
// 오디오는 선택 사항 — 모르는 id(soundmini 추가 전)는 sfxRegistry가 조용히 버리고, emitSfx는 throw하지 않는다.
function cueSfx(id){if(id)try{emitSfx({id,volume:.7})}catch{/* 오디오는 선택 사항 */}}
// 여러 번 때리는 특수기(s.hits): 하위 타격마다 자기 창·자기 조각으로 1회씩 판정한다. 건너뛴 창은 되살리지 않는다(아래 규칙과 같다).
function advanceSnapshotHits(s,a,old){
 let damage=0
 for(const h of s.hits){
  if(!h.telegraphCued && s.elapsedMs>=h.telegraphAtMs){h.telegraphCued=true;if(h.telegraphAtMs>0)cueSfx(h.telegraphSfx)}
  const end=h.strikeAtMs+h.activeMs
  if(s.elapsedMs<h.strikeAtMs)continue
  if(!h.struck){h.struck=true;cueSfx(h.sfx)}
  if(h.hit || !(a.deltaMs>0) || old>=end || s.elapsedMs>=end)continue
  if(bossSpecialHitContains(s,h,s.elapsedMs,a.playerX,a.playerZ,expansionPolygonContains)){h.hit=true;damage+=resolveBossHitDamage(s,h.ratio,readExpansionPlayerHp(a))}
 }
 return damage
}
// 스냅샷 페이즈 진행 + 피격 판정(보스·일반 적·해저드 공유). 이번 프레임 피해(0 또는 s.damage)를 돌려준다.
// The current player position is not a historical swept trajectory. Never
// replay damage when an entire active window was skipped (including resume).
function advanceSnapshotPhase(s,a) {
 const old=s.elapsedMs
 s.elapsedMs+=a.deltaMs
 const activeStart=s.windupMs,activeEnd=activeStart+s.activeMs
 s.phase=s.elapsedMs<activeStart?'windup':s.elapsedMs<activeEnd?'active':'recovery'
 if(s.hits)return advanceSnapshotHits(s,a,old)
 if(a.deltaMs>0 && old<activeEnd && s.phase==='active' && !s.hit && expansionAttackContains(s,a.playerX,a.playerZ,EXPANSION_PLAYER_RADIUS)){s.hit=true;return s.damageRatio>0?resolveBossHitDamage(s,s.damageRatio,readExpansionPlayerHp(a)):s.damage}
 return 0
}
const snapshotTotalMs=s=>s.windupMs+s.activeMs+s.recoveryMs
// Distances are world units (1 block = 4 units). Circle vs convex fill uses
// Euclidean edge distance, so sector sides and rectangle corners include the body.
export function expansionAttackContains(s,x,z,padding=0) {
 if(!s || !Number.isFinite(x+z+padding) || padding<0)return false
 if(s.safetyBounds && (Math.abs(x)>s.safetyBounds.halfX || Math.abs(z)>s.safetyBounds.halfZ))return false
 return (s.safetyPolygons??expansionAuthoredPolygons(s)).some(p=>expansionPolygonContains(p,x,z,padding))
}
// 2차 신규 좀비(lib/novelZombie2Behavior.js)의 시각 예고·사망 폭발도 같은 채널 상한을 지킨다.
export function expansionChannelFree() { return freeChannel() }
// 스냅샷 하나를 진행시키고 이번 프레임 피해를 돌려준다(2차 신규 좀비가 소유한 스냅샷용).
export function advanceExpansionSnapshot(s,a) { return advanceSnapshotPhase(s,a) }
function freeChannel() {
 let windup=0,active=0
 for(const s of expansionAttackSnapshots.values()){if(s.phase==='windup')windup++;if(s.phase==='active')active++}
 return windup<EXPANSION_LIMITS.simultaneousNewTelegraphs && active<EXPANSION_LIMITS.simultaneousDamagingAreas
}
export function stepExpansionAttack(state,a) {
 const out=state.result;out.damage=0;out.velocityX=0;out.velocityZ=0;out.stop=false;out.noContact=false
 if(!a.alive || state.gameKey!==a.gameKey){cancelExpansionAttack(state);return out}
 if(!a.playing || state.cancelled || !Number.isFinite(a.deltaMs)||a.deltaMs<0)return out
 // B10(Stage 5 교감 좀비)은 확장 DATA.bosses 밖의 authored-attack 보스다 — 같은 런타임을 합성 조회로 탄다.
 const boss=EXPANSION_BOSSES[state.type]??AUTHORED_ATTACK_BOSSES[state.type],enemy=expansionNormalEnemy(state.type)
 if(!boss && (!enemy || enemy.behaviorId==='chase'))return out
 state.ageMs+=a.deltaMs
 // B12 셔터 벽 시계(6초)는 벽을 세운 보스의 게임 시간으로 흐른다(일시정지·레벨업 중 멈춤, 보스가 죽으면 위 cancel이 걷는다).
 if(marketShutterLive.up && marketShutterLive.ownerKey===state.key)stepMarketShutter(a.deltaMs)
 if(boss && a.hpRatio<=boss.enrageHpRatio && !state.enraged && !state.snapshot){
  state.enraged=true;state.enrageRemainingMs=boss.enrageTransitionMs
  expansionAttackSnapshots.delete(state.key);state.snapshot=null
 }
 if(state.enrageRemainingMs>0){state.enrageRemainingMs=Math.max(0,state.enrageRemainingMs-a.deltaMs);out.stop=true;return out}
 let s=state.snapshot
 if(!s){
  if(state.ageMs<state.nextMs || state.ageMs<state.nextSafetyMs || !freeChannel())return out
  if(enemy) {
    const b=EXPANSION_BEHAVIORS[enemy.behaviorId]
    if(Math.hypot(a.playerX-a.x,a.playerZ-a.z)>b.rangeUnits)return out
    let sameType=0,bossActive=false
    for(const snap of expansionAttackSnapshots.values()){if(snap.type===state.type)sameType++;if(EXPANSION_BOSSES[snap.type]||AUTHORED_ATTACK_BOSSES[snap.type]||snap.hazard)bossActive=true}
    if(sameType>=2 || (bossActive && expansionAttackSnapshots.size>=1))return out
  }
  // Whole-corridor rejection includes its starting cap. If another warning
  // already covers that cap, no candidate can succeed: avoid 150 doomed builds.
  for(const hazard of expansionAttackSnapshots.values()){
   if(hazard.phase!=='recovery' && expansionAttackContains(hazard,a.playerX,a.playerZ,EXPANSION_PLAYER_RADIUS+EXPANSION_SAFE_WIDTH/2)){
    state.nextSafetyMs=state.ageMs+EXPANSION_SAFETY_LIMITS.retryMs;return out
   }
  }
  const patterns=boss?eligibleBossPatterns(boss.patterns,a.hpRatio):null
  const p=boss?patterns[state.patternIndex%patterns.length]:normalPattern(enemy)
  const context=expansionSafetyContext(state.type,a)
  // 2026-12-05 S5~S7 보스(B05·B10·B11): 스테이지 해저드(H06 훈화 말씀 스냅샷·S7 노란 버스 H07)와 겹치면 기술을 미룬다.
  // 2026-12-06 S8 B12(hazardGate 'popCannon'): 뻥튀기 「뻥이요!」 앞뒤·셔터가 이미 서 있거나 자리가 없으면(→ 건너뜀) 미룬다.
  if(boss && (S57_BOSSES.has(state.type) || boss.hazardGate==='popCannon')){
   const gate=boss.hazardGate==='popCannon'?marketBossGate(state,p,a,context):bossPatternGate(state,p,a,context)
   if(gate!=='open'){
    // 승합차를 부를 수 없으면(버스가 없거나 ±3초 안) 이번 호출은 건너뛰고 다음 패턴으로 넘어간다.
    if(gate==='skip')state.patternIndex++
    state.nextSafetyMs=state.ageMs+EXPANSION_SAFETY_LIMITS.retryMs;return out
   }
  }
  state.safetyAttempts++
  // Failed admission is retried on gameplay time, not every render frame.
  state.nextSafetyMs=state.ageMs+EXPANSION_SAFETY_LIMITS.retryMs
  // 특수기는 변형(시험지 X 배치·고리 틈 위치) 후보를 차례로 인증해 안전한 답이 있는 첫 변형을 쓴다.
  const attempts=p.special?Math.max(1,p.variantAttempts??1):1
  for(let attempt=0;attempt<attempts;attempt++){
   s=buildSnapshot(state,p,a)
   // R2: 격노(2페이즈) 보스 고리는 같은 스냅샷에 바깥 고리를 더한다(B05 훈화 고리 +2.4u).
   if(boss && state.enraged && p.phase2ExtraRingOffsetsUnits) s.extraRingOffsetsUnits=p.phase2ExtraRingOffsetsUnits
   if(p.special)applyBossSpecial(s,p,a,{enraged:state.enraged,castIndex:state.specialCasts?.[p.id]??0,attempt,halfX:context.halfX,halfZ:context.halfZ,stageId:context.stageId,obstacles:context.obstacles})
   else if(p.damageRatio>0){s.damageRatio=p.damageRatio;s.standAfterMs=p.standAfterMs??0}
   buildSnapshotSafety(s,p,context,a,certificationOthers())
   if(s.safetyPolygons.length && s.escapeChannel)break
  }
  // Defer without consuming the authored pattern/cooldown; caller keeps chasing.
  if(!s.safetyPolygons.length || !s.escapeChannel)return out
  if(p.special){(state.specialCasts??={})[p.id]=(state.specialCasts[p.id]??0)+1;cueSfx(p.windupSfx)}
  if(s.damageRatio>0)armMoveHpBudget(s,readExpansionPlayerHp(a))
  state.patternIndex++;state.snapshot=s;state.hit=false
  expansionAttackSnapshots.set(state.key,s)
  if(state.mirror){expansionAttackSnapshots.delete(state.mirror.key);state.mirror=null}
  if(boss && state.enraged && p.phase2MirrorSector){
   const m=buildMirrorSnapshot(state,s,p,context,a)
   if(m){state.mirror=m;expansionAttackSnapshots.set(m.key,m)}
  }
  // 일반 확장 적(E20 국민체조·E21 계주 등) 특수행동 예고음. 보스 패턴은 Enemy.jsx가 따로 낸다.
  if(enemy && !boss) cueExpansionBehaviorSfx(enemy.behaviorId,'windup',a.x,a.z,a.playerX,a.playerZ)
  state.nextMs=state.ageMs+(boss?(state.enraged?p.phase2CooldownMs:p.cooldownMs):p.cooldownMs)
  return out
 }
 const total=snapshotTotalMs(s)
 const prevPhase=s.phase
 let damage=advanceSnapshotPhase(s,a)
 // B12 셔터: 내려친 순간(active 시작) 벽을 세운다. 그 순간 로사리가 줄 위에 서 있으면 그 자리만 비운다(marketShutter.raiseMarketShutter).
 if(s.special==='shutter_wall' && !s.shutterRaised && s.elapsedMs>=s.windupMs){s.shutterRaised=true;raiseMarketShutter(s.shutterPlan,{gameKey:state.gameKey,ownerKey:state.key,playerX:a.playerX,playerZ:a.playerZ})}
 if(state.mirror){const md=advanceSnapshotPhase(state.mirror,a);if(md>damage)damage=md}
 if(enemy && !boss && prevPhase==='windup' && s.phase!=='windup') cueExpansionBehaviorSfx(enemy.behaviorId,'active',a.x,a.z,a.playerX,a.playerZ)
 if(damage>0){out.damage=damage;state.hit=true}
 const behavior=enemy?.behaviorId
 if(behavior==='dash' || behavior==='hop' || behavior==='sidestep'){
  out.noContact=behavior==='hop' && s.phase==='active'
  if(s.phase==='active'){
   const speed=behavior==='hop'?Math.hypot(s.targetXZ[0]-s.sourceXZ[0],s.targetXZ[1]-s.sourceXZ[1])/(s.activeMs/1000):EXPANSION_BEHAVIORS[behavior].attackSpeedUnitsPerSec
   const side=behavior==='sidestep'?((state.patternIndex&1)?1:-1):0
   out.velocityX=side?-s.directionXZ[1]*speed*side:s.directionXZ[0]*speed
   out.velocityZ=side?s.directionXZ[0]*speed*side:s.directionXZ[1]*speed
  }
 }
 // 보스는 기술마다 recovery 앞 standAfterMs(≥1.0초) 동안 더 서 있는다(보스 특수기 공통 규칙). 필드가 없으면 예전과 같다.
 out.stop=s.phase!=='recovery' || s.elapsedMs<s.windupMs+s.activeMs+(s.standAfterMs??0)
 if(s.elapsedMs>=total){
  expansionAttackSnapshots.delete(state.key);state.snapshot=null
  if(state.mirror){expansionAttackSnapshots.delete(state.mirror.key);state.mirror=null}
 }
 return out
}
// 탈출 인증이 보는 다른 위험: 떠 있는 스냅샷들 + (Stage 8) 서 있는 셔터 벽. 벽이 없으면 예전과 같은 iterator 그대로.
function certificationOthers(){
 const wall=marketShutterLive.up?marketShutterHazard():null
 return wall?[...expansionAttackSnapshots.values(),wall]:expansionAttackSnapshots.values()
}
// ── S8 B12 상인회장 게이트(2026-12-06) ─────────────────────────────────────────────────────────────
// 뻥튀기 기계 「뻥이요!」(stage8.popCannon, 40·100·160·220초 — 로사리 피해 0, 1.0u 밀침)가 B12 기술의 예고·타격 창 ±1.5초 안에 터지고
// 로사리가 기계에서 B12_POP_GATE_RADIUS_UNITS 안이면 기술을 미룬다(밀침이 회피를 망치지 않게). 셔터 벽은 동시에 1개 — 서 있거나
// 자리가 없으면 그 회차를 건너뛴다. 게임 시계 = gameRuntimeTime(뻥튀기와 같은 시계), 테스트는 a.nowMs로 넣는다.
export const B12_POP_GATE_RADIUS_UNITS=8 // 2블록 = 반경 2.5 + 몸 여유 0.3 + 3u/s × 약 1.8초
function marketBossGate(state,p,a,context){
 if(p.special==='shutter_wall'){
  if(marketShutterLive.up)return 'skip'
  if(!planMarketShutter(p,{stageId:context.stageId,playerX:a.playerX,playerZ:a.playerZ,bossX:a.x,bossZ:a.z,castIndex:state.specialCasts?.[p.id]??0,obstacles:context.obstacles}))return 'skip'
 }
 const pop=EXPANSION_STAGES[context.stageId]?.popCannon
 if(!pop)return 'open'
 const [ox,oz]=pop.originUnits
 if(Math.hypot(a.playerX-ox,a.playerZ-oz)>B12_POP_GATE_RADIUS_UNITS)return 'open'
 const now=Number.isFinite(a.nowMs)?a.nowMs:getRuntimeElapsedMs()
 const extra=state.enraged&&p.enragedVolleys>1?(p.enragedVolleys-1)*(p.volleyIntervalMs??0):0
 const need=p.windupMs+(p.activeMs??0)+extra
 for(const sec of pop.times){const at=sec*1000;if(at>=now-BOSS_HAZARD_MARGIN_MS && at<=now+need+BOSS_HAZARD_MARGIN_MS)return 'wait'}
 return 'open'
}
// Stage 8 B12 셔터 예고(1.2초) 중인가 — 노점 구매 버튼을 숨기는 쪽(기획 §5 "열 수 없는 때")이 읽는다.
export function isBossShutterWarning(){
 for(const s of expansionAttackSnapshots.values())if(s.special==='shutter_wall'&&s.phase==='windup')return true
 return false
}
// ── S5~S7 보스 기술과 스테이지 해저드 겹침 방지(2026-12-05) ───────────────────────────────────────────
const S57_BOSSES=new Set(['B05','B10','B11'])
// 해저드와 떨어뜨릴 여유: 일반 기술 ±1.5초, 승합차 호출은 ±3초(villageBus.canCallBossVan 안의 minGapFromRoadPassMs).
export const BOSS_HAZARD_MARGIN_MS=1500
// 'open' = 지금 시작해도 된다, 'wait' = 잠시 미룬다(같은 패턴 재시도), 'skip' = 이번 패턴을 건너뛴다(승합차를 부를 수 없음).
function bossPatternGate(state,p,a,context){
 // Stage 6 훈화 말씀(H06) 등 비보스 해저드 스냅샷이 떠 있으면(회복 포함) 미룬다.
 for(const snap of expansionAttackSnapshots.values())if(snap.hazard)return 'wait'
 const stage=EXPANSION_STAGES[context.stageId]
 const bus=stage?.busHazard
 if(!bus)return 'open'
 const bounds={halfX:context.halfX,halfZ:context.halfZ}
 if(p.gate==='bossVan')return canCallBossVan(villageBusLive,state.gameKey,bus,bounds)?'open':'skip'
 const needMs=(p.special==='wave_rings'?p.arrowLeadMs+3800:p.windupMs+(p.activeMs??0))
 return isVillageBusQuietFor(villageBusLive,state.gameKey,needMs,BOSS_HAZARD_MARGIN_MS)?'open':'wait'
}
export function stepExpansionPooledAttack(pool,index,a) {
 let states=poolStates.get(pool);if(!states){states=new Array(pool.active.length);poolStates.set(pool,states)}
 let state=states[index]
 if(!state || state.generation!==pool.generation[index]){
  cancelExpansionAttack(state)
  const type=Object.keys(EXPANSION_ENEMIES).find(id=>EXPANSION_ENEMIES[id].typeCode===pool.type[index])
   ??Object.keys(NOVEL2_EXPANSION_ENEMIES).find(id=>NOVEL2_EXPANSION_ENEMIES[id].typeCode===pool.type[index])
  state=createExpansionAttackState(type,`pool:${index}:${pool.generation[index]}`,0);state.generation=pool.generation[index];states[index]=state
 }
 a.x=pool.posX[index];a.z=pool.posZ[index];a.alive=pool.active[index]===1;a.gameKey=0;a.hpRatio=1
 return stepExpansionAttack(state,a)
}
export function cleanupExpansionPoolAttacks(pool) {
 const states=poolStates.get(pool);if(!states)return
 for(let i=0;i<states.length;i++)if(states[i]&&(!pool.active[i]||states[i].generation!==pool.generation[i])){cancelExpansionAttack(states[i]);states[i]=null}
}
export function resetExpansionPoolAttacks(pool) {
 const states=poolStates.get(pool);if(states)states.forEach(cancelExpansionAttack)
 poolStates.delete(pool)
}

// ── 비보스 해저드 발신원(Stage 6 조회대 스피커 '훈화 말씀', 스펙 Part C C-7) ────────────────────────
// 보스·일반 적과 같은 스냅샷 맵·같은 안전 기하·같은 텔레그래프(ExpansionHazardLayer)를 쓴다. 해저드는 채널 상한
// (freeChannel)을 우회하지만 만들어진 스냅샷은 채널 수와 "보스 활성"(일반 적 특수행동 차단)에 포함된다.
// 성공 시 스냅샷, 안전 기하·탈출 인증 실패 시 null(호출측이 재시도한다).
// rangeUnitsOverride: 고정 외반경(동심 물결 2번째 고리 = 1번째 고리 외반경 + 오프셋). 없으면 패턴 규칙(플레이어 거리).
// certExcludeKeyPrefix: 탈출 인증에서 빼는 같은 회차 형제 고리 키 접두어(함께 읽히도록 설계된 동심 고리 쌍).
export function emitExpansionHazardSnapshot({hazardId,pattern,originXZ,key,gameKey=0,playerX,playerZ,stageId,halfX,halfZ,obstacles,rangeUnitsOverride,certExcludeKeyPrefix}) {
 if(!pattern || !originXZ || !Number.isFinite(playerX+playerZ) || !key)return null
 const [ox,oz]=originXZ
 const dx=playerX-ox,dz=playerZ-oz,length=Math.hypot(dx,dz)||1
 const s={...pattern,type:hazardId,key,attackId:key,sourceEntityId:key,patternId:pattern.id,originXZ:[ox,oz],targetXZ:[playerX,playerZ],sourceXZ:[ox,oz],
  directionXZ:[dx/length,dz/length],yaw:Math.atan2(dx,dz),phase:'windup',elapsedMs:0,gameKey,hit:false,hazard:true,activeCued:false,
  rangeUnits:Number.isFinite(rangeUnitsOverride)?rangeUnitsOverride:snapshotRangeUnits(pattern,[ox,oz],playerX,playerZ)}
 const context={stageId,halfX,halfZ,obstacles:obstacles??getStageObjectSightObstacles(stageId)}
 const others=certExcludeKeyPrefix?[...expansionAttackSnapshots].filter(([k])=>!k.startsWith(certExcludeKeyPrefix)).map(([,v])=>v):expansionAttackSnapshots.values()
 buildSnapshotSafety(s,pattern,context,{playerX,playerZ},others)
 if(!s.safetyPolygons.length || !s.escapeChannel)return null
 expansionAttackSnapshots.set(key,s)
 return s
}

// 해저드 스냅샷만 진행한다. out.damage = 이번 프레임 합산 피해, out.activeStarts = active에 처음 들어간 고리 수(SFX용).
// 정지·레벨업(playing false) 중에는 진행하지 않는다. 다른 판(gameKey)의 해저드는 지운다.
const hazardStepOut={damage:0,activeStarts:0}
export function stepExpansionHazardSnapshots(a,out=hazardStepOut) {
 out.damage=0;out.activeStarts=0
 if(!a?.playing || !Number.isFinite(a.deltaMs) || a.deltaMs<0)return out
 for(const [key,s] of expansionAttackSnapshots){
  if(!s.hazard)continue
  if(a.gameKey!==undefined && s.gameKey!==a.gameKey){expansionAttackSnapshots.delete(key);continue}
  out.damage+=advanceSnapshotPhase(s,a)
  if(s.phase!=='windup' && !s.activeCued){s.activeCued=true;out.activeStarts++}
  if(s.elapsedMs>=snapshotTotalMs(s))expansionAttackSnapshots.delete(key)
 }
 return out
}
