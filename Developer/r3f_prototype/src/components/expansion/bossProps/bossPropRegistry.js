// 보스 공격 소품 모듈 등록부(2026-12-21, Terry 일반성 규칙 — 손으로 쓴 모듈 목록 대신 자기 파일에서 등록).
// 소품 모듈(B05.js·B10.js·B11.js·B12.js …)은 자기 파일 안에서 registerBossPropModule(모듈)을 한 번 부른다.
// ExpansionBossPropLayer는 이 폴더의 모듈을 전부 불러(import.meta.glob) 등록을 채우고, 스테이지 데이터의 보스(stageRunProfile.bossTypes)로만 고른다.
// 스테이지 id를 적지 않는다 — 같은 보스가 다른 스테이지에 나와도 그대로 붙는다.
const modules = new Map()
const REQUIRED = ['create', 'update', 'endFrame', 'reset', 'dispose']

export function registerBossPropModule(module) {
  if (!module || typeof module.bossType !== 'string' || !module.bossType) throw new Error('registerBossPropModule: bossType is required')
  if (!Array.isArray(module.patternIds) || module.patternIds.length === 0) throw new Error(`registerBossPropModule(${module.bossType}): patternIds is required`)
  for (const key of REQUIRED) if (typeof module[key] !== 'function') throw new Error(`registerBossPropModule(${module.bossType}): ${key} is required`)
  modules.set(module.bossType, module)
  return module
}

/** 등록된 모듈(보스 타입 순). */
export function getRegisteredBossPropModules() {
  return [...modules.values()].sort((a, b) => a.bossType.localeCompare(b.bossType))
}
