// Stage 8 보스 B12 「상인회장 좀비」 소품(2026-12-05 단계 C, threemini). 기획 §8: 번영회 어깨띠 · 주판 · 확성기.
// lib/villageBossProps.js와 같은 모양({ props, stunProps }, 파트 최종 좌표의 삼각형 목록 — 피벗 기준 · 팔 쉬는 기울기 · 보스 파트 비율 적용 뒤)이라
// lib/miniBossGeometry.js가 그대로 합친다(드로콜 0 추가, 정지 포즈 소품만 +2). 프로젝트 소유 상자만(제3자 지오메트리 없음).
// 슬롯 = mini_zombies_kenney.glb에 이미 구운 팔레트 칸(새 칸 없음).
// 좌표 기준: male-e 몸 + B12 보스 비율(몸통 [1.55, 1.25, 1.5] — 배불뚝이). 몸통 앞면 z ≈ 0.19, 어깨 높이 y ≈ 0.2.
//   어깨띠 = 오른 어깨 → 왼 허리 대각선 빨간 띠 + 금색 장미 휘장, 주판 = 왼손에 앞으로 든 큰 주판(나무 틀 + 알 3줄),
//   중절모 = 머리 위(위 카메라에서 보스를 한눈에), 금 회중시계 줄. 정지 포즈(떨이 손님 호출·격노 전환) 전용 = 오른손 확성기.

const BOX_INDEX = Object.freeze([0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3])
// 상자 1개(축 정렬) → { part, name, slot, position, index }. rotZ(선택) = 상자 가운데 기준 z축 회전(어깨띠).
function box(part, name, slot, min, max, rotZ = 0) {
  const [x0, y0, z0] = min
  const [x1, y1, z1] = max
  const corners = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]
  const cx = (x0 + x1) / 2; const cy = (y0 + y1) / 2
  const c = Math.cos(rotZ); const s = Math.sin(rotZ)
  const position = []
  for (const [x, y, z] of corners) {
    const dx = x - cx; const dy = y - cy
    position.push(cx + dx * c - dy * s, cy + dx * s + dy * c, z)
  }
  return Object.freeze({ part, name, slot, position: Object.freeze(position.map((v) => Math.round(v * 1e5) / 1e5)), index: BOX_INDEX })
}

// 주판알: 줄마다 알 n개(작은 상자), 왼손 아래 앞쪽 판 위.
function abacusBeads() {
  const out = []
  const rows = [-0.385, -0.35, -0.315]
  rows.forEach((y, r) => {
    for (let k = 0; k < 5; k += 1) {
      const z = 0.0 + k * 0.034
      out.push(box('armL', `bead${r}_${k}`, k === 0 ? 'teamRed' : 'shadowBlack', [0.155, y - 0.011, z - 0.012], [0.19, y + 0.011, z + 0.012]))
    }
  })
  return out
}

export const MARKET_BOSS_PROPS = Object.freeze({
  B12: Object.freeze({
    props: Object.freeze([
      // 번영회 어깨띠(오른 어깨 → 왼 허리, 앞면) + 등 쪽 이어지는 띠 + 금색 장미 휘장.
      box('torso', 'sashFront', 'teamRed', [-0.045, -0.02, 0.188], [0.045, 0.28, 0.206], 0.62),
      box('torso', 'sashBack', 'teamRed', [-0.045, -0.02, -0.19], [0.045, 0.28, -0.172], -0.62),
      box('torso', 'rosette', 'conductorGold', [-0.075, 0.16, 0.2], [-0.015, 0.22, 0.222]),
      box('torso', 'rosetteTail', 'teamRed', [-0.06, 0.11, 0.2], [-0.03, 0.165, 0.216]),
      // 금 회중시계 줄(배 앞).
      box('torso', 'watchChain', 'conductorGold', [0.02, 0.06, 0.19], [0.13, 0.072, 0.203]),
      // 중절모: 넓은 챙 + 높은 머리 + 빨간 띠. 머리 피벗 기준(머리 상자 y 0 ~ 0.318).
      box('head', 'hatBrim', 'coffeeDark', [-0.245, 0.29, -0.23], [0.245, 0.315, 0.25]),
      box('head', 'hatCrown', 'coffeeDark', [-0.165, 0.315, -0.16], [0.165, 0.45, 0.17]),
      box('head', 'hatBand', 'teamRed', [-0.17, 0.315, -0.165], [0.17, 0.35, 0.175]),
      box('head', 'hatDent', 'coffeeDark', [-0.08, 0.45, -0.12], [0.08, 0.47, 0.12]),
      // 주판(왼손, 앞으로 든다): 나무 틀 + 가로대 + 알 3줄 × 5.
      box('armL', 'abacusFrame', 'woodBrown', [0.14, -0.42, -0.04], [0.2, -0.28, 0.17]),
      box('armL', 'abacusBoard', 'apronBrown', [0.145, -0.41, -0.03], [0.153, -0.29, 0.16]),
      box('armL', 'abacusBar', 'conductorGold', [0.152, -0.335, -0.035], [0.198, -0.328, 0.165]),
      ...abacusBeads(),
    ]),
    // 떨이 손님 호출·격노 전환(정지 포즈) 전용: 오른손 확성기(흰 몸통 + 빨간 나팔).
    stunProps: Object.freeze([
      box('armR', 'megaphoneBody', 'white', [-0.19, -0.41, 0.02], [-0.12, -0.34, 0.12]),
      box('armR', 'megaphoneBell', 'white', [-0.21, -0.43, 0.12], [-0.1, -0.32, 0.2]),
      box('armR', 'megaphoneRim', 'teamRed', [-0.215, -0.435, 0.2], [-0.095, -0.315, 0.215]),
    ]),
  }),
})
