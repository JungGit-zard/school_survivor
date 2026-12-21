// 판 도중 생겼다 사라지는 재질·이펙트의 진입 예열 등록부(2026-12-20 Terry 일반성 규칙:
// "모든 장치는 다른 스테이지를 몇개를 더하더라도 통용될 수 있는 일반성을 가지는 방법론적 성격을 가져야한다").
//
// 판 도중 처음 그려지는 재질은 그 순간 셰이더를 컴파일한다(KHR_parallel_shader_compile이 없는 A24에서 13~232 ms 멈춤).
// 그런 재질을 만드는 모듈은 자기 파일 안, 재질을 정의한 바로 옆에서 예열 스텁을 한 번 등록한다:
//
//   registerPrewarm({ key, when, create })      // 숨긴 메시 묶음을 만든다 → { object, dispose }
//   registerPrewarm({ key, when, Component })   // React 스텁(Suspense·useLoader·Studio 튜닝 템플릿이 필요할 때)
//
// when은 함수가 아니라 스테이지 데이터에 대한 선언이다(lib/stageRunProfile.js가 데이터에서 만든 프로필을 읽는다).
// 스테이지 id를 쓰지 않는다 — 보스 타입·보스 기술·무기·스테이지 기능으로 고른다. 그래서 새 스테이지는 데이터만 넣으면 자동으로 덮인다.
//   { always: true }                    모든 스테이지
//   { bosses: 'any' | ['B01', ...] }    그 스테이지에 나오는 보스(본 보스·이벤트 보스·소환 보스) 중 하나
//   { bossSpecials: 'any' | ['shutter_wall', ...] }  그 스테이지 보스 패턴의 special 중 하나
//   { weapons: ['tumbler', ...] }       그 스테이지 무기 풀에 있는 무기 중 하나
//   { features: ['matilda', ...] }      스테이지 기능(마틸다·탈출구·위험 요소 id·보너스 판 id·퀘스트가 있으면 'quests'·도지 이벤트 'dancingDoge') 중 하나
//   { enemyTypes: ['E113', ...] }       그 스테이지 로스터(이벤트·웨이브·순환·계절·소환) 중 하나
//   { storyCuts: ['stage6Rescue', ...] } 그 스테이지 데이터 storyCuts(판 위 클리어 컷 장면) 중 하나
// 여러 조건을 적으면 하나라도 맞으면 고른다.
//
// 예열(bossProps/BossPropShaderPrewarm.jsx)은 selectStagePrewarms(profile)이 고른 것을 숨긴 채(visible=false, 드로콜 0) 붙이고
// 스테이지 내내 떼지 않는다 — 그동안 프로그램 사용 수가 0이 되지 않아 판 도중 다시 컴파일되지 않는다.
// 진입 예열(StageEntryRuntimeDiagnostics)이 gl.compile + 한 번 그리기 + 텍스처 올리기를 로딩 화면 뒤에서 한다.
// 키에 들어가는 재질 값만 맞추면 된다: 재질 종류, transparent(+blending), side, toneMapped, map/vertexColors 유무, 인스턴싱,
// defines·셰이더 원문(onBeforeCompile이면 customProgramCacheKey). 색·투명도·depthWrite·stencil은 키에 들어가지 않는다.
//
// 감시: src/components/bossProps/StagePrewarmCoverage.test.js 가 모든 스테이지(초안 9·10 포함)와 모든 등록을 맞춰 본다.
import * as THREE from 'three'

const WHEN_KEYS = Object.freeze(['always', 'bosses', 'bossSpecials', 'weapons', 'features', 'enemyTypes', 'storyCuts'])
const registry = new Map()

function validateWhen(key, when) {
  if (!when || typeof when !== 'object' || Array.isArray(when)) throw new Error(`registerPrewarm(${key}): when must be a data selector object`)
  const keys = Object.keys(when)
  if (keys.length === 0) throw new Error(`registerPrewarm(${key}): empty when`)
  for (const k of keys) {
    if (!WHEN_KEYS.includes(k)) throw new Error(`registerPrewarm(${key}): unknown when.${k}`)
    const v = when[k]
    if (k === 'always') { if (v !== true) throw new Error(`registerPrewarm(${key}): when.always must be true`); continue }
    if (v === 'any' && (k === 'bosses' || k === 'bossSpecials')) continue
    if (!Array.isArray(v) || v.length === 0 || v.some((x) => typeof x !== 'string')) throw new Error(`registerPrewarm(${key}): when.${k} must be a non-empty string list`)
  }
}

/**
 * 예열 스텁 등록. 같은 key를 다시 등록하면 바꾼다(HMR). source = 등록한 파일(감시 테스트·문서용, 선택).
 * create(): { object: THREE.Object3D, dispose() } — 스텁이 직접 만든 것만 dispose한다(공유 싱글턴 재질은 버리지 않는다).
 * Component: ({ profile }) => JSX.
 */
export function registerPrewarm({ key, when, create, Component, source = null } = {}) {
  if (typeof key !== 'string' || !key) throw new Error('registerPrewarm: key is required')
  validateWhen(key, when)
  if (typeof create !== 'function' && typeof Component !== 'function') throw new Error(`registerPrewarm(${key}): create or Component is required`)
  const entry = Object.freeze({ key, when: Object.freeze({ ...when }), create: create ?? null, Component: Component ?? null, source })
  registry.set(key, entry)
  return entry
}

export function getRegisteredPrewarms() {
  return [...registry.values()]
}

export function getRegisteredPrewarm(key) {
  return registry.get(key) ?? null
}

const has = (list, value) => Array.isArray(list) && list.includes(value)
const anyOf = (wanted, list) => wanted === 'any' ? Array.isArray(list) && list.length > 0 : wanted.some((x) => has(list, x))

/** 이 등록이 그 스테이지 프로필에서 필요한가. */
export function prewarmWhenMatches(when, profile) {
  if (!when || !profile) return false
  if (when.always) return true
  if (when.bosses && anyOf(when.bosses, profile.bossTypes)) return true
  if (when.bossSpecials && anyOf(when.bossSpecials, profile.bossSpecials)) return true
  if (when.weapons && anyOf(when.weapons, profile.weaponIds)) return true
  if (when.features && anyOf(when.features, profile.features)) return true
  if (when.enemyTypes && anyOf(when.enemyTypes, profile.enemyTypes)) return true
  if (when.storyCuts && anyOf(when.storyCuts, profile.storyCuts)) return true
  return false
}

/** 그 스테이지 진입 예열이 붙일 등록(등록 순서). */
export function selectStagePrewarms(profile, entries = getRegisteredPrewarms()) {
  return entries.filter((entry) => prewarmWhenMatches(entry.when, profile))
}

/**
 * 재질 묶음 스텁: 재질 하나에 아주 작은 평면 하나. makers = 재질을 만드는 함수 목록(스텁이 만든 재질은 스텁이 버린다).
 * shared = 모듈 싱글턴 재질(진짜 이펙트가 쓰는 바로 그 객체) — 붙이기만 하고 버리지 않는다.
 * instanced: true면 InstancedMesh(인스턴싱 플래그가 키에 들어간다). geometry = 스텁 전용 지오메트리(스텁이 버린다, 없으면 0.01 평면).
 */
export function createMaterialStubs(name, makers = [], { shared = [], instanced = false, geometry = null } = {}) {
  const group = new THREE.Group()
  group.name = name
  const geo = geometry ?? new THREE.PlaneGeometry(0.01, 0.01)
  const owned = makers.map((make) => make())
  const meshes = []
  for (const material of [...owned, ...shared]) {
    const mesh = instanced ? new THREE.InstancedMesh(geo, material, 1) : new THREE.Mesh(geo, material)
    mesh.name = `${name}:${material.type}`
    mesh.frustumCulled = false
    group.add(mesh)
    meshes.push(mesh)
  }
  return {
    object: group,
    dispose() {
      for (const mesh of meshes) if (mesh.isInstancedMesh) mesh.dispose()
      for (const material of owned) material.dispose()
      geo.dispose()
    },
  }
}

export function _unregisterPrewarmForTests(key) {
  const entry = registry.get(key) ?? null
  registry.delete(key)
  return entry
}

export function _restorePrewarmForTests(entry) {
  if (entry) registry.set(entry.key, entry)
}
