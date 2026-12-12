import { useEffect, useMemo, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import StudioTunedGroup from '../StudioTunedGroup.jsx'
import { getStageBounds } from '../../lib/stageConfig.js'
import { useGameStore } from '../../store/useGameStore.js'
import { createExpansionEnvironment, animateExpansionEnvironment, disposeExpansionEnvironment } from './expansionEnvironment.js'
import { loadSchoolyardDressingScene, attachSchoolyardDressing, cullSchoolyardDressing } from './schoolyardDressing.js'
import Stage6FinishTape from './Stage6FinishTape.jsx'
import Stage6StoryScene from './Stage6StoryScene.jsx'
import VillageExitBike from './VillageExitBike.jsx'
import Stage8ExitBus from '../Stage8ExitBus.jsx'

export default function ExpansionStageEnvironment({stageId,staticPose=false}) {
 const {halfX,halfZ}=getStageBounds(stageId)
 const root=useMemo(()=>createExpansionEnvironment(stageId,{halfX,halfZ}),[stageId,halfX,halfZ])
 const prefersReduced=useMemo(()=>typeof window!=='undefined'&&typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches,[])
 useEffect(()=>()=>disposeExpansionEnvironment(root),[root])
 // Stage 6 free-pack dressing: load the GLB once, merge it into root slot 4, then remount the Studio group
 // (key) so the floor item's saved Studio tuning is applied to the new chunk meshes too. Decoration only:
 // a failed load leaves the hand-built set and the ground exactly as they are.
 const [dressedRoot,setDressedRoot]=useState(null)
 useEffect(()=>{
   // Stage 7 마을도 같은 CC0 GLB를 쓴다(villageDressing.js): root.userData.attachDressing이 있으면 그쪽 배치로 붙인다.
   if(!root?.userData.schoolyardDressingSlot&&!root?.userData.attachDressing)return undefined
   let live=true
   // Stage 8 상점가는 자기 CC0 GLB(marketDressing.js)를 쓴다: root.userData.loadDressingScene이 있으면 그것으로 읽는다.
   ;(root.userData.loadDressingScene??loadSchoolyardDressingScene)().then(scene=>{
     if(!live)return
     if(root.userData.attachDressing)root.userData.attachDressing(scene)
     else attachSchoolyardDressing(root,scene)
     setDressedRoot(root)
   }).catch(error=>{ if(live)console.warn('[stage6] schoolyard dressing not loaded',error) })
   return ()=>{live=false}
 },[root])
 // Studio part contract: animateExpansionEnvironment (expansionEnvironment.js) composes every part with composeStudioPartPosition / composeStudioPartRotation.
 // Stage 6 정문: 탈출구(escapePortalActive)가 열리면 철문이 1.0초 동안 좌우로 미끄러져 열린다(비주얼만).
 useFrame(({clock,camera})=>{
   const reduced=staticPose||prefersReduced||document.hidden||document.documentElement?.hasAttribute('data-reduced-effects')
   const gateOpen=!staticPose&&useGameStore.getState().escapePortalActive===true
   animateExpansionEnvironment(root,clock.elapsedTime,reduced,{gateOpen})
   cullSchoolyardDressing(root,camera)
   root?.userData.cullDressing?.(camera)
 })
 if(!root)return null
 // Stage 6 탈출구 결승 테이프(Stage6FinishTape.jsx, 탈출구 자리를 따라감): Studio 튜닝 그룹 밖 형제 — 바닥 Studio 파트 경로는 그대로다.
 return <>
   <StudioTunedGroup key={dressedRoot===root?'dressed':'bare'} itemId={`stage-floor-${stageId}`}><primitive object={root} dispose={null}/></StudioTunedGroup>
   {stageId==='stage6'&&!staticPose&&<Stage6FinishTape stageId={stageId}/>}
   {/* Stage 6 탈출 뒤 스토리 컷 배우(노란 머리 남학생·좀비·리모콘카). 컷이 시작될 때만 그린다. */}
   {stageId==='stage6'&&!staticPose&&<Stage6StoryScene/>}
   {/* Stage 7 탈출구 = 니쿠오가 세워 둔 바이크(VillageExitBike.jsx): Studio 바닥 그룹 밖 형제, 그림만. */}
   {root.userData.exitBike&&<VillageExitBike bike={root.userData.exitBike}/>}
   {/* Stage 8 탈출구가 열리면 옆에 마을버스 + 손짓하는 버스기사(Stage8ExitBus.jsx): 그림만, 콜라이더 없음. */}
   {stageId==='stage8'&&!staticPose&&<Stage8ExitBus/>}
 </>
}
