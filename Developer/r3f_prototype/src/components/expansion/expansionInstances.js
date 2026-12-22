import * as THREE from 'three'
import { EXPANSION_VISUALS, isExpansionNormalCode } from '../../lib/expansionVisuals.js'
import { applySavedStudioPartTunings, applyStudioTuning, getStudioTransformProps } from '../StudioTunedGroup.jsx'
import { createExpansionRig, collectExpansionLeaves, animateExpansionRig, disposeExpansionRig } from './expansionRig.js'
import { getToonGradient } from '../../lib/toon.js'
import { ZOMBIE_LOOKS } from '../../lib/zombieLooks.js'
import { createCharacterShadowMesh, writeCharacterShadow, writePuffShadow, ZOMBIE_SHADOW_HEIGHT, ZOMBIE_SHADOW_WIDTH } from '../../lib/planarShadow.js'
import { crowdLeafHex } from '../../lib/crowdPalette.js'
import { applyCrowdShade, crowdShadeOf } from '../../lib/crowdShade.js'
import { beginLookAccessories, createLookAccessoryMeshes, disposeLookAccessoryMeshes, endLookAccessories, getLookAccessoryPlan, writeLookAccessories } from '../zombieLookAccessories.js'
import { SMOKE_FLOOR_ONLY } from '../PooledEnemyVisuals.js'

// Look variants (lib/zombieLooks.js, E19/E21 in Stage 6): per-instance colour multipliers on the existing
// batches (white = untouched, so every other type renders exactly as before), the look's build as a
// non-uniform root scale, and worn accessories in one shared instanced pair.
const LOOKS_BY_CODE=new Map(Object.values(EXPANSION_VISUALS).filter(d=>!d.boss&&ZOMBIE_LOOKS[d.id]).map(d=>[d.typeCode,ZOMBIE_LOOKS[d.id]]))
const TYPE_BY_CODE=new Map(Object.values(EXPANSION_VISUALS).map(d=>[d.typeCode,d.id]))
const LOOK_FIELD_BY_LEAF={coat:'shirt',sleeveL:'shirt',sleeveR:'shirt',trouserL:'pants',trouserR:'pants','head-shell':'skin',handL:'skin',handR:'skin','gear-cap':'cap','gear-cap-brim':'cap',shoeL:'shoe',shoeR:'shoe'}
const WHITE=new THREE.Color(1,1,1)
const shaded=new THREE.Color() // scratch: crowd shade × look colour (lib/crowdShade.js)
// Health bars: the same yellow fill as every other zombie bar (ZombieInstanceLayer / MiniHealthBar), hidden at full HP.
export const HEALTH_BAR_FULL=.9999

// Hit flash (2026-12-20, AUDIT #12): the flashing instance stays in its own batch and gets the per-instance colour
// 1/leafColour, so diffuse = leafColour x instanceColour = pure white, which is exactly what the old white clone
// drew (same material, emissive, gradient and lights; vColor only scales diffuse in MeshToonMaterial). No clone
// batch, no extra draw call, no new program. A leaf whose (tuned) colour has a near-zero channel cannot be lifted
// to white by a multiply, so only that leaf keeps the old white-clone batch.
const MIN_FLASH_CHANNEL=1/1024
function flashColorFor(material) {
 const c=material?.color
 if(!c||Math.min(c.r,c.g,c.b)<MIN_FLASH_CHANNEL)return null
 return new THREE.Color(1/c.r,1/c.g,1/c.b)
}

// Rest-matrix pose plan (2026-12-20, AUDIT #2). Only the animated joints (head, body, arms, legs, gear) change
// per zombie, so every other local matrix is folded once per tuning refresh into a static chain, and a zombie
// costs one local compose per joint plus one multiply per leaf instead of updateMatrixWorld over the whole rig.
// Same matrices as the scene-graph walk (it only re-associates the products: float rounding, ~1e-7).
function animatedAnchor(node,index) {
 for(let n=node.parent;n;n=n.parent)if(index.has(n))return n
 return null
}
// Product of the local matrices strictly below `stop` (or from the rig root when stop is null) down to node's
// parent, and node itself when includeSelf; top-down, the order updateMatrixWorld uses.
function staticChain(node,stop,includeSelf) {
 const path=[],out=new THREE.Matrix4()
 for(let n=includeSelf?node:node.parent;n&&n!==stop;n=n.parent)path.push(n)
 for(let k=path.length-1;k>=0;k--)out.multiply(path[k].matrix)
 return out
}
function buildPosePlan(root) {
 root.updateMatrixWorld(true)
 const animated=root.userData.expansionAnimated,index=new Map(animated.map((n,k)=>[n,k]))
 // root.traverse is pre-order, so a joint's animated ancestor always comes before it.
 const joints=animated.map(node=>{const a=animatedAnchor(node,index);return {node,anchor:a?index.get(a):-1,pre:staticChain(node,a,false)}})
 const link=node=>{
   if(index.has(node))return {anchor:index.get(node),rel:null}
   const a=animatedAnchor(node,index)
   return {anchor:a?index.get(a):-1,rel:staticChain(node,a,true)}
 }
 return {joints,world:animated.map(()=>new THREE.Matrix4()),link}
}
function poseJoints(plan,parent) {
 const {joints,world}=plan
 for(let k=0;k<joints.length;k++) {
   const {node,anchor,pre}=joints[k]
   if(node.matrixAutoUpdate)node.updateMatrix()
   world[k].multiplyMatrices(anchor<0?parent:world[anchor],pre).multiply(node.matrix)
 }
}
function linkedWorld(out,plan,parent,{anchor,rel}) {
 const base=anchor<0?parent:plan.world[anchor]
 return rel?out.multiplyMatrices(base,rel):out.copy(base)
}

// Complete canonical material batches; one per (geometry, material, renderOrder) plus a white clone only for the
// rare leaf flashColorFor() rejects. Rebuilt on tuning refresh only. Batch cleanup never disposes borrowed resources.
const phaseOf=state=>state===2?'warn':state===3?'charge':state===4?'stun':'normal'
function dynamicMesh(geometry,material,capacity) {
 const mesh=new THREE.InstancedMesh(geometry,material,capacity)
 mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.count=0;mesh.frustumCulled=false
 return mesh
}
export function createExpansionInstanceState(capacity=200) {
 const rigs=new Map(),leaves=new Map(),buckets=[],entries=new Map(),group=new THREE.Group()
 for(const def of Object.values(EXPANSION_VISUALS).filter(d=>!d.boss)) {
   const rig=createExpansionRig(def.id)
   rigs.set(def.typeCode,rig);leaves.set(def.typeCode,collectExpansionLeaves(rig))
 }
 const shadow=createCharacterShadowMesh(capacity);shadow.visible=true
 const healthBack=dynamicMesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({color:'#191824',depthTest:false}),capacity)
 const health=dynamicMesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({color:0xffd23c,depthTest:false}),capacity)
 healthBack.renderOrder=10;health.renderOrder=11
 const smoke=dynamicMesh(new THREE.IcosahedronGeometry(1,0),new THREE.MeshToonMaterial({color:'#c7d6cb',gradientMap:getToonGradient(),transparent:true,opacity:.48,depthWrite:false,...SMOKE_FLOOR_ONLY}),capacity*3)
 const acc=createLookAccessoryMeshes(capacity);group.add(acc.body,acc.out)
 const lookFrames=new Map()
 for(const code of LOOKS_BY_CODE.keys()) {
   const list=leaves.get(code),head=list.find(l=>l.name==='head-shell'),coat=list.find(l=>l.name==='coat')
   lookFrames.set(code,{head:head.parent,body:coat.parent,headHalf:head.scale.toArray().map(v=>v/2),bodyHalf:coat.scale.toArray().map(v=>v/2)})
 }
 return {capacity,rigs,leaves,entries,buckets,group,shadow,healthBack,health,smoke,acc,lookFrames,posePlans:new Map(),ready:false,
   scratch:{headFrame:new THREE.Matrix4(),bodyFrame:new THREE.Matrix4(),parent:new THREE.Matrix4(),matrix:new THREE.Matrix4(),p:new THREE.Vector3(),q:new THREE.Quaternion(),s:new THREE.Vector3(),e:new THREE.Euler(),color:new THREE.Color(),up:new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI/2,0,0))}}
}
function clearBatches(state) {
 for(const b of state.buckets){state.group.remove(b.mesh);b.mesh.dispose();if(b.ownsMaterial)b.mesh.material.dispose()}
 state.buckets.length=0;state.entries.clear()
}
function rebuildMaterialBatches(state) {
 clearBatches(state)
 const specs=new Map()
 for(const [code,list]of state.leaves) {
   const counts=new Map(),entries=[]
   for(const leaf of list) {
     const material=leaf.material
     // Borrow the exact canonical material object, including shader hooks/maps,
     // transparency, emissive and stencil state. Never serialize or approximate it.
     const key=`${leaf.geometry.uuid}:${material.uuid}:${leaf.renderOrder}`
     let spec=specs.get(key)
     if(!spec){spec={key,leaf,max:0};specs.set(key,spec)}
     counts.set(key,(counts.get(key)??0)+1);entries.push({leaf,spec})
   }
   for(const [key,n]of counts)specs.get(key).max=Math.max(specs.get(key).max,n)
   state.entries.set(code,entries)
 }
 for(const spec of specs.values()) {
   const {leaf,max,key}=spec
   function batch(material,ownsMaterial=false){
     const mesh=dynamicMesh(leaf.geometry,material,state.capacity*max);mesh.renderOrder=leaf.renderOrder
     mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(state.capacity*max*3).fill(1),3);mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
     const bucket={key,mesh,count:0,ownsMaterial};state.buckets.push(bucket);state.group.add(mesh);return bucket
   }
   spec.bucket=batch(leaf.material)
   if(!leaf.userData.expansionOutline){
     spec.flashColor=flashColorFor(leaf.material)
     if(!spec.flashColor){
       const flash=leaf.material.clone();flash.color.set('#ffffff')
       flash.onBeforeCompile=leaf.material.onBeforeCompile;flash.customProgramCacheKey=leaf.material.customProgramCacheKey
       spec.flashBucket=batch(flash,true)
     }
   }
 }
 for(const [code,entries]of state.entries) {
   const plan=state.posePlans.get(code)
   for(const entry of entries){Object.assign(entry,{bucket:entry.spec.bucket,flashBucket:entry.spec.flashBucket,flashColor:entry.spec.flashColor,pose:plan.link(entry.leaf)});delete entry.spec}
 }
 // Look colour = target colour / the leaf's (Studio-tuned) colour, per channel; null = keep the leaf colour.
 // 2026-12-18: the target is the play-screen colour (lib/crowdPalette.js) — one uniform for the fodder kind, no near-black.
 for(const [code,looks]of LOOKS_BY_CODE)for(const entry of state.entries.get(code)) {
   const field=LOOK_FIELD_BY_LEAF[entry.leaf.name],base=entry.leaf.material.color
   const type=TYPE_BY_CODE.get(code),coat=state.entries.get(code).find(e=>e.leaf.name==='coat')?.leaf.material.color.getHex()??0x808080
   entry.lookMul=looks.map(look=>{
     if(!field||entry.leaf.userData.expansionOutline)return null
     const own=base.getHex(),hex=crowdLeafHex(type,field,look[field]??own,look.shirt??coat)
     if(hex===own)return null
     const c=new THREE.Color(hex);c.r/=Math.max(base.r,1e-3);c.g/=Math.max(base.g,1e-3);c.b/=Math.max(base.b,1e-3);return c
   })
 }
}
export function refreshExpansionInstanceTunings(state,tunings={}) {
 for(const [code,root]of state.rigs) {
   const def=Object.values(EXPANSION_VISUALS).find(d=>d.typeCode===code)
   const t=getStudioTransformProps(tunings[def.studioItemId])
   root.position.fromArray(t.position);root.rotation.fromArray(t.rotation);root.scale.fromArray(t.scale)
   // Canonical E01 pipeline, not a second packed transform implementation.
   applyStudioTuning(root,tunings[def.studioItemId])
   applySavedStudioPartTunings(root,def.studioItemId,tunings)
   const plan=buildPosePlan(root)
   state.posePlans.set(code,plan)
   const frames=state.lookFrames.get(code)
   if(frames){frames.headPose=plan.link(frames.head);frames.bodyPose=plan.link(frames.body)}
 }
 rebuildMaterialBatches(state)
 state.ready=true
}
function upload(mesh) {
 if(!mesh.count)return
 mesh.instanceMatrix.clearUpdateRanges();mesh.instanceMatrix.addUpdateRange(0,mesh.count*16);mesh.instanceMatrix.needsUpdate=true
 if(mesh.instanceColor){mesh.instanceColor.clearUpdateRanges();mesh.instanceColor.addUpdateRange(0,mesh.count*3);mesh.instanceColor.needsUpdate=true}
}
export function updateExpansionInstances(state,pool,{time=0,cameraQuaternion,reducedMotion=false,isVisible=null}={}) {
 for(const b of state.buckets){b.count=0;b.mesh.count=0}
 for(const mesh of [state.shadow,state.healthBack,state.health,state.smoke])mesh.count=0
 beginLookAccessories(state.acc)
 if(!state.ready||!pool){endLookAccessories(state.acc);return}
 const {p,q,s,e,matrix,parent,color,up,headFrame,bodyFrame}=state.scratch
 const limit=Math.min(state.capacity,pool.active.length)
 for(let i=0;i<limit;i++) {
   const code=pool.type[i]
   if(!pool.active[i]||!isExpansionNormalCode(code))continue
   const x=pool.posX[i],y=pool.posY[i],z=pool.posZ[i]
   if(!Number.isFinite(x+y+z)||(isVisible&&!isVisible(x,z)))continue
   const timer=pool.spawnTimer[i],scale=(pool.visualScale[i]||1)*.333
   if(timer<300) {
     const progress=Math.max(0,timer/300)
     for(let k=0;k<3;k++) {
       p.set(x+Math.sin(k*2.1)*scale*.5,y+scale*(.5+progress*.7),z+Math.cos(k*2.1)*scale*.4)
       s.setScalar(scale*(.18+progress*.25));matrix.compose(p,up,s);state.smoke.setMatrixAt(state.smoke.count++,matrix)
     }
     writePuffShadow(state.shadow,state.shadow.count++,x,z,scale*(1.2+progress*.9))
     continue
   }
   const root=state.rigs.get(code),plan=state.posePlans.get(code)
   animateExpansionRig(root,time+i*.31,phaseOf(pool.state[i]),reducedMotion)
   const looks=LOOKS_BY_CODE.get(code),lookIndex=looks&&pool.look?pool.look[i]:0,look=lookIndex?looks[lookIndex]:null
   const flashing=pool.hitFlashTimer[i]>0,shade=flashing?0:crowdShadeOf(pool,i)
   p.set(x,y,z);e.set(0,pool.yaw[i]||0,0);q.setFromEuler(e);s.set(scale*(look?.scale?.[0]??1),scale*(look?.scale?.[1]??1),scale*(look?.scale?.[0]??1));parent.compose(p,q,s)
   poseJoints(plan,parent)
   for(const {bucket,flashBucket,flashColor,lookMul,pose,leaf}of state.entries.get(code)) {
     const target=flashing&&flashBucket?flashBucket:bucket
     const slot=target.count++
     target.mesh.setMatrixAt(slot,linkedWorld(matrix,plan,parent,pose))
     target.mesh.setColorAt(slot,flashing?(flashColor??WHITE):applyCrowdShade(shaded.copy(lookMul?.[lookIndex]||WHITE),leaf.userData.expansionOutline?0:shade))
   }
   if(look?.acc.length) {
     const frames=state.lookFrames.get(code)
     linkedWorld(headFrame,plan,parent,frames.headPose);linkedWorld(bodyFrame,plan,parent,frames.bodyPose)
     writeLookAccessories(state.acc,getLookAccessoryPlan(code*32+lookIndex,look,frames.headHalf,frames.bodyHalf),headFrame,bodyFrame,flashing)
   }
   writeCharacterShadow(state.shadow,state.shadow.count++,x,z,pool.yaw[i],scale*ZOMBIE_SHADOW_WIDTH,scale*ZOMBIE_SHADOW_HEIGHT)
   const bar=state.health.count,ratio=Math.max(0,Math.min(1,pool.maxHp[i]>0?pool.hp[i]/pool.maxHp[i]:1))
   // 2026-12-05 graphics audit: no bar until the first hit (crowds no longer stack bars over Rosari's face).
   if(!(ratio<HEALTH_BAR_FULL))continue
   p.set(x,y+scale*1.65,z);s.set(scale*.95,scale*.13,1);matrix.compose(p,cameraQuaternion??q,s);state.healthBack.setMatrixAt(bar,matrix);state.healthBack.count++
   // Offset along camera's local X so the HP fill is left-anchored.
   const offset=(ratio-1)*scale*.95*.5
   const cx=cameraQuaternion?.x??0,cy=cameraQuaternion?.y??0,cz=cameraQuaternion?.z??0,cw=cameraQuaternion?.w??1
   p.x+=offset*(1-2*(cy*cy+cz*cz));p.y+=offset*2*(cx*cy+cw*cz);p.z+=offset*2*(cx*cz-cw*cy)
   s.x*=ratio;matrix.compose(p,cameraQuaternion??q,s);state.health.setMatrixAt(bar,matrix);state.health.count++
 }
 for(const b of state.buckets){b.mesh.count=b.count;upload(b.mesh)}
 endLookAccessories(state.acc)
 for(const mesh of [state.shadow,state.healthBack,state.health,state.smoke])upload(mesh)
}
export function disposeExpansionInstanceState(state) {
 clearBatches(state)
 disposeLookAccessoryMeshes(state.acc)
 for(const rig of state.rigs.values())disposeExpansionRig(rig)
 for(const mesh of [state.shadow,state.healthBack,state.health,state.smoke]){mesh.dispose();mesh.geometry.dispose();mesh.material.dispose()}
}
