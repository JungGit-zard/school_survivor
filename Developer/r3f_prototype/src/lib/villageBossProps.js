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
