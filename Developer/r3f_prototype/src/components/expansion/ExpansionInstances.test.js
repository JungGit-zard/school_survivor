// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createExpansionRig, collectExpansionLeaves, disposeExpansionRig } from './expansionRig.js'
import { applyStudioTuning, applySavedStudioPartTunings } from '../StudioTunedGroup.jsx'
import { createEnemyEntityPool } from '../../lib/enemyEntityPool.js'
import { EXPANSION_VISUALS } from '../../lib/expansionVisuals.js'
import { ZOMBIE_LOOKS } from '../../lib/zombieLooks.js'
import { getLookAccessoryPlan } from '../zombieLookAccessories.js'
import { animateExpansionRig } from './expansionRig.js'
import { createExpansionInstanceState, refreshExpansionInstanceTunings, updateExpansionInstances, disposeExpansionInstanceState } from './expansionInstances.js'

beforeAll(()=>vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({fillStyle:'',fillRect(){}}))
function poolFixture() {
 // Real typed-array pool, populated directly: visual contract only, not gameplay spawning.
 const pool=createEnemyEntityPool()
 pool.active[0]=1;pool.type[0]=17;pool.spawnTimer[0]=1200;pool.visualScale[0]=1.47;pool.hp[0]=24;pool.maxHp[0]=48;pool.posX[0]=2;pool.posZ[0]=3
 return pool
}
describe('bounded expansion instance renderer',()=>{
 it('retains complete canonical nondefault per-part materials, separates conflicts and preserves borrowed caches',()=>{
   const state=createExpansionInstanceState(2),pool=poolFixture(),reference=createExpansionRig('E19')
   const tunings={
     'zombie-e19':{color:'#aa8855',colorStrength:.23,saturation:.6,brightness:.8,emissiveIntensity:.67,outlineOpacity:.39,outlineColor:'#214263'},
     'zombie-e19::part::0.0.0':{color:'#ff3366',colorStrength:.8,emissiveIntensity:1.7,outlineOpacity:.22,outlineColor:'#536711'},
     'zombie-e19::part::0.1':{emissiveIntensity:.31,outlineOpacity:.71},
     'zombie-e20':{emissiveIntensity:.9,outlineOpacity:.56},
   }
   const borrowed=collectExpansionLeaves(reference).map(l=>[l.geometry,vi.fn(),l.material,vi.fn()])
   for(const [geo,g,mat,m]of borrowed){geo.addEventListener('dispose',g);mat.addEventListener('dispose',m)}
   applyStudioTuning(reference,tunings['zombie-e19']);applySavedStudioPartTunings(reference,'zombie-e19',tunings)
   refreshExpansionInstanceTunings(state,tunings)
   pool.active[1]=1;pool.type[1]=18;pool.spawnTimer[1]=1200;pool.visualScale[1]=1;pool.hp[1]=pool.maxHp[1]=10
   updateExpansionInstances(state,pool,{time:1})
   const fields=['type','opacity','transparent','depthWrite','depthTest','side','toneMapped','stencilWrite','stencilRef','stencilFunc','stencilZPass','emissiveIntensity','blending','alphaTest','colorWrite','fog']
   const expected=collectExpansionLeaves(reference)
   state.entries.get(17).forEach(({leaf,bucket},i)=>{
     const actual=bucket.mesh.material,canonical=expected[i].material
     expect(actual).toBe(leaf.material) // every property/hook, not a subset or color clone
     for(const f of fields)expect(actual[f],`${leaf.name}.${f}`).toEqual(canonical[f])
     for(const f of ['color','emissive'])if(canonical[f])expect(actual[f].toArray()).toEqual(canonical[f].toArray())
     expect(actual.gradientMap).toBe(canonical.gradientMap)
     expect(bucket.mesh.count).toBeGreaterThan(0)
   })
   const fill=state.entries.get(17).filter(e=>!e.leaf.userData.expansionOutline)
   expect(fill[0].bucket).not.toBe(fill.find(e=>e.leaf.material.emissiveIntensity!==fill[0].leaf.material.emissiveIntensity).bucket)
   pool.hitFlashTimer[0]=100;updateExpansionInstances(state,pool,{time:1})
   // Flash = per-instance colour 1/leafColour in the canonical batch: diffuse is exactly the old white clone's.
   for(const e of state.entries.get(17).filter(e=>!e.leaf.userData.expansionOutline)){
     expect(e.flashBucket).toBeUndefined();expect(e.bucket.mesh.material).toBe(e.leaf.material)
     const c=e.leaf.material.color;expect([c.r*e.flashColor.r,c.g*e.flashColor.g,c.b*e.flashColor.b].map(v=>Math.abs(v-1)<1e-6)).toEqual([true,true,true])
   }
   const old=state.buckets.map(b=>b.mesh),disposed=old.map(m=>{const fn=vi.fn();m.addEventListener('dispose',fn);return fn})
   refreshExpansionInstanceTunings(state,{})
   expect(disposed.every(fn=>fn.mock.calls.length===1)).toBe(true)
   disposeExpansionInstanceState(state)
   for(const [geo,g,mat,m]of borrowed){expect(g).not.toHaveBeenCalled();expect(m).not.toHaveBeenCalled();geo.removeEventListener('dispose',g);mat.removeEventListener('dispose',m)}
   disposeExpansionRig(reference)
 })

 it('preserves non-color material flags and shader hooks across refresh without serializing materials',()=>{
   const state=createExpansionInstanceState(1)
   const tunings={'zombie-e19':{emissiveIntensity:.73,outlineOpacity:.43}}
   refreshExpansionInstanceTunings(state,tunings)
   const leaf=state.entries.get(17).find(e=>!e.leaf.userData.expansionOutline).leaf
   const material=leaf.material,hook=()=>{},cacheKey=()=> 'expansion-regression-shader'
   Object.assign(material,{opacity:.46,transparent:true,depthWrite:false,alphaTest:.13,toneMapped:false,side:THREE.DoubleSide,onBeforeCompile:hook,customProgramCacheKey:cacheKey})
   refreshExpansionInstanceTunings(state,tunings)
   const entry=state.entries.get(17).find(e=>e.leaf===leaf)
   expect(entry.bucket.mesh.material).toBe(material)
   expect(entry.bucket.mesh.material.opacity).toBe(.46)
   expect(entry.bucket.mesh.material.depthWrite).toBe(false)
   expect(entry.bucket.mesh.material.onBeforeCompile).toBe(hook)
   // The flash draws through this same canonical material (no clone), so hooks and flags can't drift.
   expect(entry.flashBucket).toBeUndefined()
   expect(state.buckets.every(b=>!b.ownsMaterial)).toBe(true)
   disposeExpansionInstanceState(state)
 })
 it('renders code17 and code31 via real matrices, omits bosses and legacy codes, clears on slot reuse',()=>{
   const state=createExpansionInstanceState(150),pool=poolFixture()
   refreshExpansionInstanceTunings(state,{})
   const frame={time:1,cameraQuaternion:new THREE.Quaternion()}
   updateExpansionInstances(state,pool,frame)
   expect(state.buckets.reduce((n,b)=>n+b.mesh.count,0)).toBeGreaterThan(20)
   expect(state.health.count).toBe(1)
   const matrix=new THREE.Matrix4();state.buckets.find(b=>b.mesh.count).mesh.getMatrixAt(0,matrix)
   expect(matrix.elements.every(Number.isFinite)).toBe(true)
   pool.type[0]=31;updateExpansionInstances(state,pool,frame)
   expect(state.buckets.reduce((n,b)=>n+b.mesh.count,0)).toBeGreaterThan(20)
   for(const code of [1,16,32,36]){pool.type[0]=code;updateExpansionInstances(state,pool,frame);expect(state.buckets.every(b=>b.mesh.count===0)).toBe(true);expect(state.health.count).toBe(0)}
   pool.type[0]=17;pool.active[0]=0;updateExpansionInstances(state,pool,frame)
   expect(state.buckets.every(b=>b.mesh.count===0)).toBe(true)
   disposeExpansionInstanceState(state)
 })
 it('uses the same canonical part tuning on instance output and never leaves NaN matrices',()=>{
   const state=createExpansionInstanceState(150),pool=poolFixture()
   refreshExpansionInstanceTunings(state,{'zombie-e19::part::0.0.0.0':{scaleX:1.6,positionX:.3},'zombie-e19::group::0.0+0.1':{rotationZ:25}})
   updateExpansionInstances(state,pool,{time:2,cameraQuaternion:new THREE.Quaternion()})
   for(const b of state.buckets)for(let i=0;i<b.mesh.count*16;i++)expect(Number.isFinite(b.mesh.instanceMatrix.array[i])).toBe(true)
   const rig=state.rigs.get(17)
   expect(rig.children[0].children[0].children[0].children[0].userData.studioPartScaleMultiplier.x).toBeCloseTo(1.6)
   expect(state.buckets.length).toBeLessThanOrEqual([...state.leaves.values()].flat().length*2)
   expect(state.smoke.count).toBe(0)
   pool.spawnTimer[0]=100;updateExpansionInstances(state,pool,{time:2,cameraQuaternion:new THREE.Quaternion()})
   expect(state.buckets.every(b=>b.mesh.count===0)).toBe(true)
   expect(state.smoke.count).toBe(3)
   disposeExpansionInstanceState(state)
 })
})

// AUDIT #2 (2026-12-20): the rest-matrix pose plan must give the same matrices as the old per-zombie
// animateExpansionRig + updateMatrixWorld(true) walk, for every leaf, phase, look, flash and Studio tuning.
const CODES=Object.values(EXPANSION_VISUALS).filter(d=>!d.boss)
const STATE_PHASE=s=>s===2?'warn':s===3?'charge':s===4?'stun':'normal'
function crowd(n=150) {
 const pool=createEnemyEntityPool()
 for(let i=0;i<n;i++){
   const def=CODES[i%CODES.length],looks=ZOMBIE_LOOKS[def.id]
   pool.active[i]=1;pool.type[i]=def.typeCode;pool.spawnTimer[i]=1200;pool.state[i]=i%5
   pool.visualScale[i]=.8+(i%7)*.11;pool.yaw[i]=i*.37-2;pool.hp[i]=pool.maxHp[i]=10
   pool.posX[i]=(i%13)*3.1-20;pool.posY[i]=.32;pool.posZ[i]=Math.floor(i/13)*2.7-15
   if(looks)pool.look[i]=i%looks.length
   pool.hitFlashTimer[i]=i%4===0?80:0
 }
 return pool
}
const TUNED={'zombie-e19':{positionX:.2,scale:1.2,rotationY:12},'zombie-e19::part::0.0.0.0':{scaleX:1.6,positionX:.3},'zombie-e19::group::0.0+0.1':{rotationZ:25},'zombie-e21::part::0.0.1':{positionY:.12,rotationX:20},'zombie-e25::part::0.0.6':{rotationZ:-15}}
describe('Stage 6-8 crowd pose plan (rest matrices, AUDIT #2)',()=>{
 it('matches the full scene-graph walk for 150 zombies, every leaf and accessory',()=>{
   const state=createExpansionInstanceState(150),pool=crowd()
   refreshExpansionInstanceTunings(state,TUNED)
   const time=3.7,cameraQuaternion=new THREE.Quaternion()
   updateExpansionInstances(state,pool,{time,cameraQuaternion})
   const slot=new Map(),parent=new THREE.Matrix4(),want=new THREE.Matrix4(),got=new THREE.Matrix4(),head=new THREE.Matrix4(),body=new THREE.Matrix4()
   let worst=0,leaves=0,accSlot=0,accs=0
   const near=(a,b)=>{for(let k=0;k<16;k++)worst=Math.max(worst,Math.abs(a.elements[k]-b.elements[k]))}
   for(let i=0;i<150;i++){
     const code=pool.type[i],def=CODES.find(d=>d.typeCode===code),root=state.rigs.get(code)
     animateExpansionRig(root,time+i*.31,STATE_PHASE(pool.state[i]));root.updateMatrixWorld(true)
     const looks=ZOMBIE_LOOKS[def.id],lookIndex=looks?pool.look[i]:0,look=lookIndex?looks[lookIndex]:null,sc=pool.visualScale[i]*.333
     parent.compose(new THREE.Vector3(pool.posX[i],pool.posY[i],pool.posZ[i]),new THREE.Quaternion().setFromEuler(new THREE.Euler(0,pool.yaw[i],0)),new THREE.Vector3(sc*(look?.scale?.[0]??1),sc*(look?.scale?.[1]??1),sc*(look?.scale?.[0]??1)))
     for(const {leaf,bucket,flashBucket}of state.entries.get(code)){
       const target=pool.hitFlashTimer[i]>0&&flashBucket?flashBucket:bucket,k=slot.get(target)??0;slot.set(target,k+1)
       want.multiplyMatrices(parent,leaf.matrixWorld);target.mesh.getMatrixAt(k,got);near(want,got);leaves++
     }
     if(look?.acc.length){
       const frames=state.lookFrames.get(code)
       head.multiplyMatrices(parent,frames.head.matrixWorld);body.multiplyMatrices(parent,frames.body.matrixWorld)
       for(const item of getLookAccessoryPlan(code*32+lookIndex,look,frames.headHalf,frames.bodyHalf)){
         want.multiplyMatrices(item.frame===0?head:body,item.local);state.acc.body.getMatrixAt(accSlot++,got);near(want,got);accs++
       }
     }
   }
   expect(leaves).toBe([...slot.values()].reduce((a,b)=>a+b,0))
   expect(leaves).toBeGreaterThan(150*30);expect(accs).toBeGreaterThan(0)
   // Re-associated float products only: far below a pixel (1e-5 world units ~ 0.001 px at zoom 60).
   expect(worst).toBeLessThan(1e-5)
   disposeExpansionInstanceState(state)
 })
 it('composes only the animated joints per zombie: no updateMatrixWorld, 7 local matrices each (150 zombies)',()=>{
   const state=createExpansionInstanceState(150),pool=crowd()
   refreshExpansionInstanceTunings(state,TUNED)
   const legacyPerFrame=Array.from({length:150},(_,i)=>{let n=0;state.rigs.get(pool.type[i]).traverse(()=>n++);return n}).reduce((a,b)=>a+b,0)
   const world=vi.spyOn(THREE.Object3D.prototype,'updateMatrixWorld'),local=vi.spyOn(THREE.Object3D.prototype,'updateMatrix')
   try{
     updateExpansionInstances(state,pool,{time:1.5,cameraQuaternion:new THREE.Quaternion()})
     expect(world).not.toHaveBeenCalled()
     const joints=[...state.posePlans.values()][0].joints.length
     expect(joints).toBe(7)
     expect(local).toHaveBeenCalledTimes(150*joints)
     // The old walk recomposed every node of every rig: ~50-75 per zombie.
     expect(legacyPerFrame).toBeGreaterThan(150*40)
     expect(local.mock.calls.length*5).toBeLessThan(legacyPerFrame)
   }finally{world.mockRestore();local.mockRestore();disposeExpansionInstanceState(state)}
 })
 it('halves the batch count: no white clone batches unless a leaf colour has a black channel',()=>{
   const state=createExpansionInstanceState(4)
   refreshExpansionInstanceTunings(state,{})
   const specs=new Set([...state.entries.values()].flat().map(e=>e.bucket))
   expect(state.buckets.length).toBe(specs.size)
   expect(state.buckets.some(b=>b.ownsMaterial)).toBe(false)
   // A pure-black tuned leaf can't be multiplied to white: only that leaf keeps the old clone path.
   refreshExpansionInstanceTunings(state,{'zombie-e19::part::0.0.0':{color:'#000000',colorStrength:1}})
   const black=state.entries.get(17).find(e=>!e.leaf.userData.expansionOutline&&Math.min(e.leaf.material.color.r,e.leaf.material.color.g,e.leaf.material.color.b)<1/1024)
   expect(black).toBeTruthy()
   expect(black.flashColor).toBeNull();expect(black.flashBucket.mesh.material.color.getHex()).toBe(0xffffff);expect(black.flashBucket.ownsMaterial).toBe(true)
   expect(state.buckets.filter(b=>b.ownsMaterial).length).toBeLessThanOrEqual(2)
   const pool=createEnemyEntityPool();pool.active[0]=1;pool.type[0]=17;pool.spawnTimer[0]=1200;pool.visualScale[0]=1;pool.hp[0]=pool.maxHp[0]=10;pool.hitFlashTimer[0]=50
   updateExpansionInstances(state,pool,{time:1})
   expect(black.flashBucket.mesh.count).toBe(1);expect(black.bucket.mesh.count).toBe(0)
   const c=new THREE.Color();black.flashBucket.mesh.getColorAt(0,c);expect(c.getHex()).toBe(0xffffff)
   disposeExpansionInstanceState(state)
 })
})
