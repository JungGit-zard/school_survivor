// 스테이지 진입 예열 스텁 묶음(plan_v2 공통 규칙 10 + 2026-12-20 일반성 규칙).
//
// 판 도중 처음 그려지는 재질(보스 얼굴·보스 공격 소품·텔레그래프·이펙트·무기 풀)은 그 순간 셰이더를 컴파일했다.
// 그 재질을 만드는 모듈이 자기 파일 안에서 registerPrewarm(lib/runtimePrewarm.js)으로 예열 스텁을 등록하고,
// 여기서는 그 스테이지 데이터로 만든 프로필(lib/stageRunProfile.js)에 맞는 등록만 골라 숨긴 채(visible=false, 드로콜 0) 붙인다.
// 이 파일에는 스테이지 목록도, 보스·이펙트 목록도 없다 — 새 스테이지·보스·이펙트는 데이터와 자기 등록만으로 덮인다.
// gl.compile은 재질을 scene.traverse로 모으므로(조명만 traverseVisible) 숨긴 스텁도 진입 예열 때 컴파일된다.
// 마운트 때 만들고 스테이지 도중 떼지 않는다(dispose하면 프로그램이 지워진다).
// 진입 예열(StageEntryRuntimeDiagnostics)이 이 루트(STAGE_ENTRY_PREWARM_ROOT)를 로딩 화면 뒤에서 한 번 그리고 텍스처를 올린다.
// 통과 조건: 보스 등장 전과 모든 공격 1회 후 gl.info.programs.length 동일. 감시: StagePrewarmCoverage.test.js.
import { Suspense, useEffect, useMemo } from 'react'
import { getStageRunProfile } from '../../lib/stageRunProfile.js'
import { selectStagePrewarms } from '../../lib/runtimePrewarm.js'
import { skipMatrixWhenHidden } from '../../lib/hiddenSubtree.js'

function CreatedStub({ entry, profile }) {
  const stub = useMemo(() => entry.create(profile), [entry, profile])
  useEffect(() => () => stub?.dispose?.(), [stub])
  return stub?.object ? <primitive object={stub.object} /> : null
}

function PrewarmEntry({ entry, profile }) {
  const { Component } = entry
  return (
    <group name={`prewarm:${entry.key}`}>
      {Component
        ? <Suspense fallback={null}><Component profile={profile} /></Suspense>
        : <CreatedStub entry={entry} profile={profile} />}
    </group>
  )
}

export default function BossPropShaderPrewarm({ stageId } = {}) {
  // 판 시작 날짜로 한 번(계절 좀비) — 런타임 스폰 표와 같은 규칙. 스테이지가 바뀔 때만 다시 만든다.
  const profile = useMemo(() => getStageRunProfile(stageId), [stageId])
  const entries = useMemo(() => selectStagePrewarms(profile), [profile])
  return (
    <group ref={skipMatrixWhenHidden} name="boss-prop-shader-prewarm" visible={false}>
      {entries.map((entry) => <PrewarmEntry key={entry.key} entry={entry} profile={profile} />)}
    </group>
  )
}
