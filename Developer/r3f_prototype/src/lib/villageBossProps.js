// Stage 7 보스 B11 「학원 원장 좀비」 임시 소품(2026-11-29, levelmini — threemini가 Blender 빌드 소품으로 바꿔 끼울 자리).
// lib/miniBossProps.data.js와 같은 모양({ props, stunProps }, 파트 최종 좌표의 삼각형 목록)이라 lib/miniBossGeometry.js가 그대로 합친다.
// 원점 상자만 쓴다(제3자 지오메트리 없음). 슬롯 = mini_zombies_kenney.glb에 이미 구운 팔레트 칸(새 칸 없음).
// 좌표는 B05·B10 소품(같은 Kenney Mini 남자 몸, 같은 보스 비율)의 위치를 기준으로 잡았다:
//   안경 = B05 안경 자리 · 노란 학원 배지 = B05 메달 반대쪽 가슴 · 서류 가방 = B10 출석부를 든 왼손 아래.

// 상자 1개 → { part, name, slot, position, index }. 면은 바깥을 향한다(B10 소품과 같은 정점·삼각형 순서).
function box(part, name, slot, min, max) {
  const [x0, y0, z0] = min
  const [x1, y1, z1] = max
  return Object.freeze({
    part, name, slot,
    position: Object.freeze([x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1]),
    index: Object.freeze([0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3]),
  })
}

export const VILLAGE_BOSS_PROPS = Object.freeze({
  B11: Object.freeze({
    props: Object.freeze([
      // 사각 안경(검정 테) — B05의 동그란 안경과 다르게 각진 테.
      box('head', 'glassL', 'shadowBlack', [-0.138, 0.085, 0.178], [-0.012, 0.165, 0.186]),
      box('head', 'glassR', 'shadowBlack', [0.012, 0.085, 0.178], [0.138, 0.165, 0.186]),
      box('head', 'glassBridge', 'shadowBlack', [-0.022, 0.135, 0.176], [0.022, 0.15, 0.188]),
      // 노란 학원 배지(왼쪽 가슴) + 흰 이름표.
      box('torso', 'academyBadge', 'capYellow', [0.035, 0.105, 0.166], [0.09, 0.155, 0.184]),
      box('torso', 'nameTag', 'white', [-0.085, 0.11, 0.166], [-0.035, 0.135, 0.18]),
      // 서류 가방(왼손에 들고 다닌다): 갈색 몸통 + 검정 손잡이 + 금색 잠금쇠.
      box('armL', 'briefcase', 'bagBrown', [0.1, -0.43, -0.02], [0.17, -0.31, 0.18]),
      box('armL', 'briefcaseHandle', 'shadowBlack', [0.115, -0.31, 0.05], [0.155, -0.285, 0.11]),
      box('armL', 'briefcaseLatch', 'conductorGold', [0.168, -0.35, 0.06], [0.176, -0.33, 0.1]),
    ]),
    // 정지 포즈(격노 전환·보충수업 출석 체크) 전용: 오른손 출석 종(검정 받침 + 금색 종).
    stunProps: Object.freeze([
      box('armR', 'bellBase', 'suitCharcoal', [-0.175, -0.37, 0.03], [-0.1, -0.345, 0.105]),
      box('armR', 'bellDome', 'conductorGold', [-0.165, -0.345, 0.04], [-0.11, -0.3, 0.095]),
    ]),
  }),
})

// ── B11 공격 포즈 소품(2026-12-13 보스 공격 소품 plan_v2 W4, threemini) ─────────────────────────────────────────
// 「전단지 폭풍」(b11_p1) 예고·실행 동안만: 왼손 서류 가방의 뚜껑이 바깥 위로 열리고(경첩 = 가방 윗면 바깥 모서리 x 0.17, y −0.31),
// 열린 입구에서 흰 전단지 두 장 + 노란 전단지 한 장이 비죽 나온다. 나머지 시간에는 닫힌 가방(위 props.briefcase) 그대로.
// 보일 조건은 lib/miniBossRoster.js MINI_BOSS_POSE_PROPS.B11이 이 목록을 그대로 쓴다(MiniBossMesh가 patternId·phase로 켠다, 타이틀 calmFace면 늘 숨김).
// 뚜껑·안감은 단단한 물체라 외곽선을 정지 포즈 소품과 같은 빌드(miniBossGeometry poseProps, loose 두께)로 받고, 전단지 3장은 outline: false. 좌표 = armL 파트 최종 좌표(위 가방과 같은 틀).
// rotZ(라디안) = 상자 가운데 기준 z축 회전(뚜껑을 경첩에서 비스듬히 세운다).
function tiltedBox(part, name, slot, center, half, z0, z1, rotZ) {
  const [cx, cy] = center
  const [hx, hy] = half
  const c = Math.cos(rotZ); const s = Math.sin(rotZ)
  const position = []
  for (const z of [z0, z1]) {
    for (const [dx, dy] of [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]]) position.push(cx + dx * c - dy * s, cy + dx * s + dy * c, z)
  }
  // 정점 순서 = box()와 같다(z0 네 점 → z1 네 점) → 같은 삼각형 순서로 면이 바깥을 향한다.
  const p = position.map((v) => Math.round(v * 1e5) / 1e5)
  return Object.freeze({ part, name, slot, position: Object.freeze(p), index: Object.freeze([0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3]) })
}
const LID_HINGE = Object.freeze([0.17, -0.31])
const LID_OPEN_RAD = Math.PI / 6 // 경첩에서 바깥(+x)으로 30° 위 — 닫힌 뚜껑(아래로 늘어진 바깥 면)을 120° 젖힌 자리.
const LID_LENGTH = 0.12 // 가방 높이(y −0.43 ~ −0.31)와 같다.
const lidCenter = (offset) => [
  LID_HINGE[0] + Math.cos(LID_OPEN_RAD) * LID_LENGTH / 2 - Math.sin(LID_OPEN_RAD) * offset,
  LID_HINGE[1] + Math.sin(LID_OPEN_RAD) * LID_LENGTH / 2 + Math.cos(LID_OPEN_RAD) * offset,
]
const paper = (prop) => ({ ...prop, outline: false }) // miniBossGeometry poseProps가 외곽선 헐을 만들지 않는다.
const withShow = (prop) => Object.freeze({ ...prop, patternIds: Object.freeze(['b11_p1']), phases: Object.freeze(['windup', 'active']) })

export const VILLAGE_BOSS_POSE_PROPS = Object.freeze({
  B11: Object.freeze([
    // 열린 뚜껑(가방과 같은 갈색) + 안쪽 크림색 안감(뚜껑 위쪽 면).
    withShow(tiltedBox('armL', 'briefcaseLidOpen', 'bagBrown', lidCenter(0), [LID_LENGTH / 2, 0.007], -0.02, 0.18, LID_OPEN_RAD)),
    withShow(tiltedBox('armL', 'briefcaseLidLining', 'pagesWhite', lidCenter(0.009), [LID_LENGTH / 2 - 0.01, 0.003], 0, 0.16, LID_OPEN_RAD)),
    // 입구에서 비죽 나온 전단지(손잡이 z 0.05~0.11은 피해서 양쪽). 종이라 외곽선 없음(plan_v2 공통 규칙 8 — outline: false).
    withShow(paper(tiltedBox('armL', 'flyerPeekA', 'white', [0.13, -0.27], [0.004, 0.045], -0.005, 0.045, -0.25))),
    withShow(paper(tiltedBox('armL', 'flyerPeekB', 'white', [0.145, -0.265], [0.004, 0.05], 0.118, 0.17, 0.2))),
    withShow(paper(tiltedBox('armL', 'flyerPeekStripe', 'capYellow', [0.122, -0.278], [0.004, 0.035], 0.125, 0.16, -0.35))),
  ]),
})
