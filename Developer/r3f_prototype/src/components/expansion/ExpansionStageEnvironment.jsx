import { useEffect, useMemo, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import StudioTunedGroup from '../StudioTunedGroup.jsx'
import { getStageBounds } from '../../lib/stageConfig.js'
import { useGameStore } from '../../store/useGameStore.js'
import { EXPANSION_STAGE_VISUALS } from '../../lib/expansionVisuals.js'
import { createExpansionEnvironment, animateExpansionEnvironment, disposeExpansionEnvironment, getEnvironmentDressing } from './expansionEnvironment.js'
import { cullSchoolyardDressing } from './schoolyardDressing.js'
import Stage6FinishTape from './Stage6FinishTape.jsx'
import VillageExitBike from './VillageExitBike.jsx'
import Stage8ExitBus from '../Stage8ExitBus.jsx'

// Attach the dressing to a root once (StrictMode may run the memo twice on the same root).
function attachDressingOnce(root,dressing,scene) {
 if(root.userData.dressingAttached)return
 dressing.attach(scene)
 root.userData.dressingAttached=true
}

export default function ExpansionStageEnvironment({stageId,staticPose=false}) {
 const {halfX,halfZ}=getStageBounds(stageId)
 // 보드에 붙는 탈출 연출은 스테이지 비주얼 데이터 필드로 고른다(lib/expansionVisuals.js finishTape·exitBus; 스토리 컷은 스테이지 데이터 storyCuts, 없으면 false).
 const art=EXPANSION_STAGE_VISUALS[stageId]??null
 const root=useMemo(()=>createExpansionEnvironment(stageId,{halfX,halfZ}),[stageId,halfX,halfZ])
 const prefersReduced=useMemo(()=>typeof window!=='undefined'&&typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches,[])
 useEffect(()=>()=>disposeExpansionEnvironment(root),[root])
 // Free-pack dressing GLB (Stage 6 schoolyard, Stage 7 village with its own layout, Stage 8 market's own GLB — getEnvironmentDressing).
 // The stage entry loading waits for the shared load (registered loader, lib/stageAssetLoaders.js), so normally the scene has already
 // arrived when this board mounts: it is merged into the root before the first render and the Studio group mounts once with it.
 // Only if it is still loading (slow net past the entry wait cap) the old path runs: attach on arrival, then remount the Studio group
 // (key) so the floor item's saved Studio tuning reaches the new chunk meshes too. Decoration only: a failed load leaves the
 // hand-built set and the ground exactly as they are.
 const dressing=useMemo(()=>getEnvironmentDressing(root),[root])
 const preDressed=useMemo(()=>{
   const scene=dressing?.peek()
   if(!scene)return false
   attachDressingOnce(root,dressing,scene)
   return true
 },[root,dressing])
 const [dressedRoot,setDressedRoot]=useState(null)
 useEffect(()=>{
   if(!dressing||preDressed)return undefined
   let live=true
   dressing.load().then(scene=>{
     if(!live)return
     attachDressingOnce(root,dressing,scene)
     setDressedRoot(root)
   }).catch(error=>{ if(live)console.warn(`[${stageId}] board dressing not loaded`,error) })
   return ()=>{live=false}
 },[root,dressing,preDressed,stageId])
 // Studio part contract: animateExpansionEnvironment (expansionEnvironment.js) composes every part with composeStudioPartPosition / composeStudioPartRotation.
 // Stage 6 정문: 탈출구(escapePortalActive)가 열리면 철문이 1.0초 동안 좌우로 미끄러져 열린다(비주얼만).
 useFrame(({clock,camera})=>{
   // 숨은 판(스8 동안 붙여 둔 버스 판 마을, 버스 판 동안의 본편 상점가)은 움직이지도 컬링하지도 않는다.
   for(let o=root;o;o=o.parent)if(!o.visible)return
   const reduced=staticPose||prefersReduced||document.hidden||document.documentElement?.hasAttribute('data-reduced-effects')
   const gateOpen=!staticPose&&useGameStore.getState().escapePortalActive===true
   animateExpansionEnvironment(root,clock.elapsedTime,reduced,{gateOpen})
   cullSchoolyardDressing(root,camera)
   root?.userData.cullDressing?.(camera)
 })
 if(!root)return null
 // Stage 6 탈출구 결승 테이프(Stage6FinishTape.jsx, 탈출구 자리를 따라감): Studio 튜닝 그룹 밖 형제 — 바닥 Studio 파트 경로는 그대로다.
 return <>
   <StudioTunedGroup key={preDressed||dressedRoot===root?'dressed':'bare'} itemId={`stage-floor-${stageId}`}><primitive object={root} dispose={null}/></StudioTunedGroup>
   {art?.finishTape&&!staticPose&&<Stage6FinishTape stageId={stageId}/>}
   {/* Stage 6 탈출 뒤 스토리 컷 배우는 Game.jsx의 StoryCutScenes가 스테이지 데이터 storyCuts로 마운트한다(components/storyCutScenes.jsx). */}
   {/* Stage 7 탈출구 = 니쿠오가 세워 둔 바이크(VillageExitBike.jsx): Studio 바닥 그룹 밖 형제, 그림만. */}
   {root.userData.exitBike&&<VillageExitBike bike={root.userData.exitBike}/>}
   {/* Stage 8 탈출구가 열리면 옆에 마을버스 + 손짓하는 버스기사(Stage8ExitBus.jsx): 그림만, 콜라이더 없음. */}
   {art?.exitBus&&!staticPose&&<Stage8ExitBus/>}
 </>
}
