// 모든 R3F <Canvas>가 거치는 렌더러 설정 한 곳(2026-12-21, docs/graphics-methodology.md 규칙 3.9·3.11).
//
//  - 배포 빌드: gl.debug.checkShaderErrors = false. 켜 두면 three가 프로그램마다 링크 결과를 동기로 읽어
//    (getProgramParameter) 컴파일을 기다린다. 개발 빌드는 셰이더 오류를 계속 보여 준다.
//    게임 캔버스는 StageEntryRuntimeDiagnostics도 같은 값을 넣는다(같은 값, 해 없음).
//  - 불투명 목록 정렬 = lib/toon.js outlineHullOpaqueSort: 외곽선 헐(불투명 목록)을 다른 불투명 물체 뒤에 그린다.
//    헐 재질은 앱 전체가 공유하므로 헐이 있는 모든 캔버스(타이틀·스튜디오·로비 미리보기 포함)가 같은 순서를 써야
//    예전(투명 패스)과 같은 그림이 나온다.
//
// 쓰는 법: <Canvas onCreated={onProductCanvasCreated}> 또는 <Canvas onCreated={withProductCanvas((state) => …)}>.
// 감시: src/lib/productCanvas.test.js가 src의 모든 <Canvas가 이 도우미를 넘기는지 본다.
import { outlineHullOpaqueSort } from './toon.js'

export function configureProductRenderer(gl, { dev = Boolean(import.meta.env?.DEV) } = {}) {
  if (!gl) return gl
  if (!dev && gl.debug) gl.debug.checkShaderErrors = false
  if (typeof gl.setOpaqueSort === 'function') gl.setOpaqueSort(outlineHullOpaqueSort)
  return gl
}

export function withProductCanvas(onCreated) {
  return function onProductCanvasCreatedWith(state) {
    configureProductRenderer(state?.gl)
    if (onCreated) onCreated(state)
  }
}

export const onProductCanvasCreated = withProductCanvas()
