import * as THREE from 'three'

// 2026-12-07 Terry: "회색 띠도 녹색 원 아래로 깔아" — Stage 3 경계 벽(위에서 보면 회색 띠)이 화학 웅덩이를
// 가리지 않게 한다. 벽 깊이·그리는 순서를 바꾸는 방법(8d84f507, fix2)은 벽이 사라지거나 뒤의 캐릭터가 벽을
// 뚫고 보여 폐기됐다. 대신 스텐실 비트 하나로 "실제로 보이는 벽 픽셀"을 표시하고, 웅덩이의 겹쳐 그리기
// 사본(Flask.jsx)이 그 픽셀에만 덧칠한다. 벽·스트라이프 재질/깊이는 원래 그대로다.
//
// 다른 스텐실 값: 툰 외곽선 1(lib/toon.js, 좀비 레이어들), 로사리 3(PlayerMesh PLAYER_STENCIL_REF = 비트 1+2).
// 이 기능은 최상위 비트(128)만 쓰고 읽어 그 값들과 겹치지 않는다. 그 재질들은 전체 마스크로 덮어쓰므로
// 벽 앞에 나중에 그려진 캐릭터 픽셀에서는 이 비트가 지워져 덧칠되지 않는다.
// (처음 쓴 비트 2는 로사리 값 3과 겹쳐 로사리 몸 위에 웅덩이가 칠해졌다 — 2026-12-07 화면 점검.)
export const WALL_PUDDLE_STENCIL_BIT = 128

// 벽은 불투명 패스 끝에 그린다 — 앞에 선 캐릭터·소품이 먼저 깊이를 써 두면 그 픽셀에서 벽은 깊이 판정에
// 지고 스텐실도 쓰지 않는다. 벽 자체는 깊이를 그대로 써서 모양·가림은 예전과 같다.
export const WALL_PUDDLE_WALL_RENDER_ORDER = 10

// 겹쳐 그리기 사본은 투명 패스 맨 앞(음수)에 그린다 — 뒤에 그려지는 투명 캐릭터·외곽선이 그 위를 덮는다.
export const WALL_PUDDLE_OVERLAY_RENDER_ORDER = Object.freeze({ pool: -2, core: -1 })

// 겹쳐 그리기가 필요한 스테이지(벽이 스텐실 비트를 쓰는 스테이지).
export const WALL_PUDDLE_STAGES = Object.freeze(['stage3'])

export function wallStencilWriteProps() {
  return {
    stencilWrite: true,
    stencilRef: WALL_PUDDLE_STENCIL_BIT,
    stencilWriteMask: WALL_PUDDLE_STENCIL_BIT,
    stencilFunc: THREE.AlwaysStencilFunc,
    stencilFail: THREE.KeepStencilOp,
    stencilZFail: THREE.KeepStencilOp,
    stencilZPass: THREE.ReplaceStencilOp,
  }
}

export function wallPuddleOverlayProps() {
  return {
    transparent: true,
    depthTest: false,
    depthWrite: false,
    stencilWrite: true, // three.js: 스텐실 테스트 켜기 스위치. 버퍼는 Keep으로 건드리지 않는다.
    stencilRef: WALL_PUDDLE_STENCIL_BIT,
    stencilFuncMask: WALL_PUDDLE_STENCIL_BIT,
    stencilWriteMask: 0,
    stencilFunc: THREE.EqualStencilFunc,
    stencilFail: THREE.KeepStencilOp,
    stencilZFail: THREE.KeepStencilOp,
    stencilZPass: THREE.KeepStencilOp,
  }
}
