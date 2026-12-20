// 보스 공격 소품 셰이더 예열(plan_v2 공통 규칙 10).
//
// 보스는 약 192초에 나온다 — 스테이지 진입 예열(StageEntryRuntimeDiagnostics, gl.compileAsync) 뒤다. 소품이 새 재질 키를 쓰면
// 그 재질과 같은 생성 함수(= 같은 프로그램 키)의 스텁 메시를 여기 숨긴 채(visible=false, 드로콜 0) 붙여 둔다.
// gl.compile은 재질을 scene.traverse로 모으므로(조명만 traverseVisible) 숨긴 스텁도 진입 예열 때 컴파일된다.
// 패턴은 EscapePortal.jsx의 EscapePortalShaderPrewarm과 같다: 마운트 때 만들고 스테이지 도중 떼지 않는다(dispose하면 프로그램이 지워진다).
// 기존 재질(getCachedToonMat, getSharedOutlineMat, 텔레그래프 MeshBasic 플래그, B04 ingredient 재질)을 재사용하는 소품은 여기 넣지 않아도 된다.
// 통과 조건: 보스 등장 전과 모든 공격 1회 후 gl.info.programs.length 동일.
// props.stageId(Game.jsx가 넘긴다): 그 스테이지 보스의 스텁만 붙인다(W1~W4가 각자 자기 스테이지 줄만 채운다).
import { Suspense, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { addTelegraphGrow, buildTelegraphFeatherGeometry, circleLoop, createGrowingTelegraphMaterial, createTelegraphFeatherMaterial } from '../../lib/telegraphStyle.js'
import { getStageBossType } from '../../lib/stageConfig.js'
import { EnemyVisual } from '../Enemy.jsx'
import { B04PropShaderPrewarmStub } from './B04Props.jsx'
import SchoolBossPropPrewarm from '../expansion/bossProps/SchoolBossPropPrewarm.jsx'
import { SCHOOL_BOSS_PROP_STAGES } from '../expansion/bossProps/schoolBossPropKit.js'
import RuntimeProgramKeepAlive from './RuntimeProgramKeepAlive.jsx'

// ── 스테이지 보스 본체 예열(2026-12-20 A24 실측) ─────────────────────────────
// 보스 얼굴은 절차적 셰이더(BossProceduralFace·MiniBossMesh 얼굴)라 보스가 처음 그려지는 순간 프로그램이 새로 컴파일됐다 —
// KHR_parallel_shader_compile이 없는 A24에서 보스 등장 프레임이 96~232 ms 멈췄다. 게임과 똑같은 보스 비주얼(EnemyVisual)을
// 그 스테이지 보스 하나만 여기 숨긴 채 붙여, 진입 예열(gl.compile)이 얼굴·몸·외곽선·체력바 프로그램을 같은 키로 미리 만든다.
// 스테이지 내내 떼지 않는다(떼면 재질이 dispose되어 프로그램이 지워진다). staticPose라 애니메이션 계산도 하지 않는다.
export function getStageBossPrewarmTypes(stageId) {
  return [getStageBossType(stageId)]
}

function StageBossVisualStub({ stageId }) {
  return getStageBossPrewarmTypes(stageId).map((type) => (
    <group key={type} name={`boss-visual-prewarm-${type}`}>
      <Suspense fallback={null}>
        <EnemyVisual type={type} staticPose />
      </Suspense>
    </group>
  ))
}

// ── W1: stage1 B01 · stage2 B02 ─────────────────────────────────────────────
// B01 분필 쓸기 자국(swipeMat)·B02 출석부 그림자(shadowMat) = MeshBasic transparent·depthWrite false·toneMapped false.
// 같은 키의 바닥 경고(BossFanTelegraph·출석부·호명 원·봉쇄선)와 그 번짐(vertexColors 4성분·DoubleSide)은 보스와 함께 마운트돼
// 진입 예열에 안 잡힌다 — 첫 휘두르기 때 3개가 새로 컴파일되던 것(DEV 미리보기 실측)을 여기서 진입 때 만든다.
const W1_STAGES = new Set(['stage1', 'stage2'])
function W1Stubs() {
  const stub = useMemo(() => {
    const basicFront = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false })
    const featherGeo = buildTelegraphFeatherGeometry([circleLoop(0.1, { segments: 8 })], { plane: 'xy' })
    return { plane: new THREE.PlaneGeometry(0.01, 0.01), featherGeo, basicFront, feather: createTelegraphFeatherMaterial() }
  }, [])
  useEffect(() => () => { stub.plane.dispose(); stub.featherGeo.dispose(); stub.basicFront.dispose(); stub.feather.dispose() }, [stub])
  return (
    <>
      <mesh name="w1-prewarm-basic" geometry={stub.plane} material={stub.basicFront} />
      <mesh name="w1-prewarm-feather" geometry={stub.featherGeo} material={stub.feather} />
    </>
  )
}

// 자라는 바닥 경고 재질(확장 보스·확장 적·2차 좀비 공용, 프로그램 1개). 모든 스테이지에서 진입 때 만든다.
function GrowingTelegraphStub() {
  const stub = useMemo(() => ({
    geometry: addTelegraphGrow(buildTelegraphFeatherGeometry([circleLoop(0.1, { segments: 8 })]), [[0, 0, 0.1]]),
    material: createGrowingTelegraphMaterial(0xffffff, 0.5),
  }), [])
  useEffect(() => () => { stub.geometry.dispose(); stub.material.dispose() }, [stub])
  return <mesh name="telegraph-grow-prewarm" geometry={stub.geometry} material={stub.material} />
}

export default function BossPropShaderPrewarm({ stageId } = {}) {
  return (
    <group name="boss-prop-shader-prewarm" visible={false}>
      <GrowingTelegraphStub />
      <RuntimeProgramKeepAlive stageId={stageId} />
      {stageId && <StageBossVisualStub stageId={stageId} />}
      {W1_STAGES.has(stageId) && <W1Stubs />}
      {stageId === 'stage4' && <B04PropShaderPrewarmStub />}{/* W2 B04: 국자 그림자(MeshBasic 텔레그래프 플래그). 국자·거품·파·튐·손 재료는 공유 ingredient 재질 */}
      {SCHOOL_BOSS_PROP_STAGES.includes(stageId) && <SchoolBossPropPrewarm />}{/* W3: B10(S5)·B05(S6) 소품 재질 4종 */}
    </group>
  )
}
