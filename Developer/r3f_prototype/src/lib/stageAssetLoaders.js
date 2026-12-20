// 보드 파일(텍스처·GLB)을 "게임이 실제로 쓰는 그 객체"로 준비하는 방법의 등록부(2026-12-21, Terry 일반성 규칙 + 게임 중 로딩 금지).
//
// 무엇을 받는지는 스테이지 데이터가 정한다(entryAssets → lib/stageEntryPreload.js getStageEntryAssets).
// 어떻게 받는지는 그 파일을 읽는 모듈이 자기 파일 안에서 한 번 등록한다:
//
//   registerStageAssetLoader({ key, urls, load })   // load(url) → Promise(절대 reject하지 않아도 된다 — 호출하는 쪽이 삼킨다)
//
// 예: 야외 바닥(components/expansion/schoolyardGround.js)은 모듈 캐시 THREE.Texture가 그림을 받은 순간 끝나는 약속을,
// 꾸밈 GLB(schoolyardDressing.js·marketDressing.js)는 공유 로더 약속을 등록한다. 진입 로딩(lib/stageEntryRunAssets.js)이 그 약속을
// 기다린 뒤 셰이더 예열·텍스처 업로드를 하므로, 느린 폰에서도 판 도중 첫 업로드·첫 파싱이 생기지 않는다.
// 등록이 없는 텍스처 주소는 기본(브라우저 받기 + 디코드)으로 받는다. 모델 주소는 반드시 등록이 있어야 한다(감시 테스트).
// 스테이지 id를 쓰지 않는다 — 주소로만 묶인다.
const loaders = new Map()

export function registerStageAssetLoader({ key, urls, load, source = null } = {}) {
  if (typeof key !== 'string' || !key) throw new Error('registerStageAssetLoader: key is required')
  if (!Array.isArray(urls) || urls.length === 0 || urls.some((url) => typeof url !== 'string' || !url)) throw new Error(`registerStageAssetLoader(${key}): urls must be a non-empty string list`)
  if (typeof load !== 'function') throw new Error(`registerStageAssetLoader(${key}): load is required`)
  const entry = Object.freeze({ key, urls: Object.freeze([...urls]), load, source })
  for (const url of entry.urls) loaders.set(url, entry)
  return entry
}

export function getStageAssetLoader(url) {
  return loaders.get(url) ?? null
}

export function getRegisteredStageAssetLoaders() {
  return [...new Set(loaders.values())]
}
