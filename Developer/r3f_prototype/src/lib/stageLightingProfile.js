export const EMPTY_STAGE_LIGHTING_PROFILE = Object.freeze([])

const freezeLight = (light) => Object.freeze({
  ...light,
  position: Object.freeze(light.position),
  ...(light.target ? { target: Object.freeze(light.target) } : {}),
  castShadow: false,
})

const freezeProfile = (lights) => Object.freeze(lights.map(freezeLight))

export const STAGE_LIGHTING_PROFILES = Object.freeze({
  stage1: freezeProfile([
    { kind: 'spot', position: [-1, 7, -12.5], target: [0, 0, -9], color: '#EFF1EA', intensity: 176, distance: 15, angle: 0.84, penumbra: 0.36 },
    { kind: 'spot', position: [-6, 6, 0], target: [-4.5, 0, 0], color: '#FFF0DA', intensity: 154, distance: 13.5, angle: 0.70, penumbra: 0.42 },
    { kind: 'spot', position: [1, 7, 12.5], target: [0, 0, 9], color: '#F6EEE0', intensity: 188, distance: 15, angle: 0.84, penumbra: 0.36 },
  ]),
  // stage2 복도: 회색 테라조가 중립 회색으로 읽히게 거의 흰 창빛만 쓴다(2026-12-22, 옛 파랑·호박·민트 폐기).
  stage2: freezeProfile([
    { kind: 'spot', position: [0, 7, -18], target: [0, 0, -12], color: '#EEF3F2', intensity: 178, distance: 16, angle: 0.68, penumbra: 0.38 },
    { kind: 'spot', position: [-5, 6, 0], target: [0, 0, 0], color: '#FFF6E8', intensity: 105, distance: 14.5, angle: 0.58, penumbra: 0.46 },
    { kind: 'spot', position: [2, 7, 17], target: [0, 0, 12], color: '#F1F3EC', intensity: 174, distance: 16, angle: 0.68, penumbra: 0.38 },
  ]),
  stage3: freezeProfile([
    { kind: 'spot', position: [-1, 8, -17], target: [0, 0, -11], color: '#6FD6FF', intensity: 198, distance: 17, angle: 0.70, penumbra: 0.38 },
    { kind: 'spot', position: [-5, 7, 0], target: [0, 0, 0], color: '#FFD37A', intensity: 186, distance: 15.5, angle: 0.68, penumbra: 0.44 },
    { kind: 'spot', position: [1, 8, 16], target: [0, 0, 13], color: '#FF9A3D', intensity: 196, distance: 16.5, angle: 0.68, penumbra: 0.40 },
  ]),
  // stage4: 작업등은 냉백 계열만 쓴다 — 따뜻한 색은 위험(솥 경고 #FFE576·국물·폭발)에만, 민트는 E04 투사체 #34D6B8과 분리.
  stage4: freezeProfile([
    { kind: 'spot', position: [0, 7, -13], target: [0, 0, -10], color: '#CFE3FF', intensity: 168, distance: 14, angle: 0.72, penumbra: 0.42 },
    { kind: 'spot', position: [0, 6.5, 0], target: [0, 0, 0], color: '#EEF3F6', intensity: 142, distance: 11, angle: 0.62, penumbra: 0.48 },
    { kind: 'spot', position: [1.5, 7, 12], target: [0, 0, 10], color: '#DFF6FF', intensity: 162, distance: 14, angle: 0.72, penumbra: 0.42 },
  ]),
  // stage5 교무실: 채도를 낮춘 따뜻한 형광등. 노랑 텔레그래프 #f5ce69와 구분하고, 호출 레인 파랑 #5B8CFF는 쓰지 않는다.
  stage5: freezeProfile([
    { kind: 'spot', position: [0, 7, -12.5], target: [0, 0, -9.5], color: '#FFF4E0', intensity: 166, distance: 14, angle: 0.74, penumbra: 0.42 },
    { kind: 'spot', position: [-4, 6.5, 0], target: [0, 0, 0], color: '#FFE9C7', intensity: 150, distance: 12, angle: 0.66, penumbra: 0.46 },
    { kind: 'spot', position: [1.5, 7, 12], target: [0, 0, 9.5], color: '#F7F1E3', intensity: 160, distance: 14, angle: 0.72, penumbra: 0.42 },
  ]),
  // stage6 운동장(spec C-3-7): 런타임 미소비 데이터(확장 스테이지는 ClassroomFloor 굽기를 쓰지 않는다). 햇빛 톤.
  stage6: freezeProfile([
    { kind: 'spot', position: [-2, 9, -14], target: [0, 0, -10], color: '#FFF3D6', intensity: 170, distance: 18, angle: 0.8, penumbra: 0.5 },
    { kind: 'spot', position: [5, 9, 0], target: [0, 0, 0], color: '#FFFFFF', intensity: 150, distance: 16, angle: 0.8, penumbra: 0.5 },
    { kind: 'spot', position: [1, 9, 14], target: [0, 0, 10], color: '#FFE9B8', intensity: 170, distance: 18, angle: 0.8, penumbra: 0.5 },
  ]),
  // stage7 학교 앞 마을(2026-11-29): 오후 4시 하굣길 노을 — 학교 쪽 주황, 골목 복숭아빛, 마을 끝 분홍. 옛 과학실 값은
  // lib/expansionStage7LabArchive.js stageLighting에 보관. 확장 스테이지 런타임은 이 표를 굽지 않는다(실제 톤은 expansionVisuals ambient).
  stage7: freezeProfile([
    { kind: 'spot', position: [-3, 9, -15], target: [0, 0, -11], color: '#FFB27A', intensity: 165, distance: 18, angle: 0.8, penumbra: 0.5 },
    { kind: 'spot', position: [5, 9, -2], target: [0, 0, -2], color: '#FFD2A8', intensity: 150, distance: 16, angle: 0.8, penumbra: 0.5 },
    { kind: 'spot', position: [2, 9, 13], target: [0, 0, 10], color: '#FF9E8C', intensity: 160, distance: 18, angle: 0.8, penumbra: 0.5 },
  ]),
  // stage8 새싹 상점가(2026-12-05, plan §10): 스1~5 집 조명 그대로 — 중립 흰빛, 색은 등불·간판·파라솔이 낸다. 옛 「월광 유리온실」
  // 값(민트·분홍·연두 스폿)은 lib/expansionStage8GreenhouseArchive.js 보관 대상. 확장 스테이지 런타임은 이 표를 굽지 않는다.
  stage8: freezeProfile([
    { kind: 'spot', position: [0, 7, -13], target: [0, 0, -10], color: '#FFF4E0', intensity: 166, distance: 14, angle: 0.74, penumbra: 0.42 },
    { kind: 'spot', position: [-4, 6.5, 0], target: [0, 0, 0], color: '#FFE9C7', intensity: 150, distance: 12, angle: 0.66, penumbra: 0.46 },
    { kind: 'spot', position: [1.5, 7, 12], target: [0, 0, 9.5], color: '#F7F1E3', intensity: 160, distance: 14, angle: 0.72, penumbra: 0.42 },
  ]),
  stage9: freezeProfile([
    {kind:'spot',position:[-2,8,-14],target:[0,0,-10],color:'#F0D6A0',intensity:168,distance:16,angle:.75,penumbra:.5},
    {kind:'spot',position:[5,7,0],target:[0,0,0],color:'#CCA4DC',intensity:136,distance:14,angle:.72,penumbra:.5},
    {kind:'spot',position:[0,8,14],target:[0,0,10],color:'#F2C7AA',intensity:170,distance:16,angle:.75,penumbra:.5},
  ]),
  stage10: freezeProfile([
    {kind:'spot',position:[0,8,-14],target:[0,0,-10],color:'#AFE2F5',intensity:166,distance:16,angle:.75,penumbra:.5},
    {kind:'spot',position:[-4,7,0],target:[0,0,0],color:'#B6CEEE',intensity:138,distance:14,angle:.72,penumbra:.5},
    {kind:'spot',position:[1,8,14],target:[0,0,10],color:'#DFE7BC',intensity:156,distance:16,angle:.75,penumbra:.5},
  ]),
})

export function getStageLightingProfile(stageId) {
  return STAGE_LIGHTING_PROFILES[stageId] ?? EMPTY_STAGE_LIGHTING_PROFILE
}
