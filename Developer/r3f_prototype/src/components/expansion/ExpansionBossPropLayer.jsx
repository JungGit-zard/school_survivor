// 2026-12-13 S5~S8 보스 공격 소품 레이어(plan_v2 — W:/ezs-work/wf1212/out/bossprops/plan_v2.md). W0 뼈대.
//
// GameCanvas에서 ExpansionHazardLayer 옆에 붙고, ExpansionHazardLayer와 같은 공격 스냅샷(expansionAttackSnapshots)을 읽기만 한다.
// - 스테이지 내내 살아 있다: 그 스테이지 보스의 모듈만 마운트(스테이지 진입) 때 만들고, 판 재시작(resetKey)은 reset(숨김)만 한다.
// - disposeExpansionTelegraphVisual / disposeBossSpecialVisual 경로를 타지 않는다(텔레그래프는 페이즈마다 다시 만들어진다).
// - 공격 id(snapshot.attackId)로 묶어 windup → active → recovery 내내 같은 소품 상태가 이어진다(bossProps/attackSlots.js).
// - 프레임 할당 0: Set·배열·클로저를 프레임마다 만들지 않는다.
// 바닥 채움 경고는 ExpansionHazardLayer가 그대로 그린다. 이 레이어는 3D 소품만 얹는다.
import { useEffect, useLayoutEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { getStageRunProfile } from '../../lib/stageRunProfile.js'
import { getRegisteredBossPropModules } from './bossProps/bossPropRegistry.js'

// 손으로 쓴 모듈 목록이 없다(2026-12-21 Terry 일반성 규칙): bossProps/ 폴더의 모듈을 전부 불러(빌드 때 정적 import로 바뀐다)
// 각 모듈이 자기 파일에서 registerBossPropModule로 등록한다. 새 보스 소품은 그 폴더에 파일을 넣고 등록만 하면 붙는다.
import.meta.glob(['./bossProps/*.js', '!./bossProps/*.test.js'], { eager: true })

/** 등록된 보스 소품 모듈 전부(보스 타입 순). */
export const EXPANSION_BOSS_PROP_MODULES = Object.freeze(getRegisteredBossPropModules())

/** 이 스테이지에서 살아 있을 소품 모듈 — 스테이지 데이터의 보스(stageRunProfile.bossTypes)로만 고른다(그 보스가 없으면 빈 배열). */
export function bossPropModulesForStage(stageId) {
  const { bossTypes } = getStageRunProfile(stageId)
  return EXPANSION_BOSS_PROP_MODULES.filter((module) => bossTypes.includes(module.bossType))
}

/** 마운트된 모듈 목록 → 프레임마다 쓰는 고정 표 { entries: [{ module, state }], frame }. */
export function createBossPropRuntime(parent, modules) {
  return { entries: modules.map((module) => ({ module, state: module.create(parent) })), frame: 0 }
}

function moduleForPattern(entries, patternId) {
  for (let i = 0; i < entries.length; i += 1) if (entries[i].module.patternIds.includes(patternId)) return entries[i]
  return null
}

// forEach + 모듈 수준 방문 함수: for…of 이터레이터·클로저를 프레임마다 만들지 않는다.
let _visitRuntime = null
function visitSnapshot(snapshot) {
  if (!snapshot || !snapshot.patternId) return
  const entry = moduleForPattern(_visitRuntime.entries, snapshot.patternId)
  if (entry) entry.module.update(entry.state, snapshot, _visitRuntime.frame)
}

/** 한 프레임: 살아 있는 스냅샷을 patternId로 모듈에 넘기고, 끝에 안 보인 공격을 정리한다. source = Map 또는 배열. */
export function syncBossProps(runtime, source) {
  if (!runtime || runtime.entries.length === 0) return
  runtime.frame += 1
  if (source && typeof source.forEach === 'function') {
    _visitRuntime = runtime
    try { source.forEach(visitSnapshot) } finally { _visitRuntime = null }
  }
  for (let i = 0; i < runtime.entries.length; i += 1) runtime.entries[i].module.endFrame(runtime.entries[i].state, runtime.frame)
}

export function resetBossProps(runtime) {
  if (!runtime) return
  for (const { module, state } of runtime.entries) module.reset(state)
}

export function disposeBossProps(runtime) {
  if (!runtime) return
  for (const { module, state } of runtime.entries) module.dispose(state)
  runtime.entries.length = 0
}

export function ExpansionBossPropLayer({ events = [], eventsRef = null, resetKey, stageId }) {
  const ref = useRef(null)
  const runtime = useRef(null)
  const source = useRef(events)
  const external = useRef(eventsRef)
  source.current = events
  external.current = eventsRef
  // 스테이지 진입 때 그 보스 모듈만 만든다(풀 생성 = 마운트 때). 스테이지가 끝나 바뀔 때만 버린다.
  // 반드시 useLayoutEffect: 스테이지 진입 예열(StageEntryRuntimeDiagnostics)이 layout 단계에서 장면을 훑는다. useEffect로 바꾸면
  // 예열이 이전 스테이지 소품을 기다리다 그 소품이 버려져 로딩이 10초 멈추고, 새 보스 소품은 예열에서 빠진다(2026-12-15).
  useLayoutEffect(() => {
    const group = ref.current
    if (!group) return undefined
    const next = createBossPropRuntime(group, bossPropModulesForStage(stageId))
    runtime.current = next
    return () => {
      disposeBossProps(next)
      if (runtime.current === next) runtime.current = null
    }
  }, [stageId])
  // 판 재시작: 숨기기만 한다(GPU 버퍼 유지). 첫 마운트에서는 할 일이 없다.
  useEffect(() => { resetBossProps(runtime.current) }, [resetKey])
  useFrame(() => syncBossProps(runtime.current, external.current?.current ?? source.current))
  return <group ref={ref} name="expansion-boss-attack-props" />
}

export default ExpansionBossPropLayer
