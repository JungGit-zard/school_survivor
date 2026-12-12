// Stage 8 보스 B12 「상인회장 좀비」 소품(2026-12-05 단계 C, threemini). 기획 §8: 번영회 어깨띠 · 주판 · 확성기.
// lib/villageBossProps.js와 같은 모양({ props, stunProps }, 파트 최종 좌표의 삼각형 목록 — 피벗 기준 · 팔 쉬는 기울기 · 보스 파트 비율 적용 뒤)이라
// lib/miniBossGeometry.js가 그대로 합친다(드로콜 0 추가, 정지 포즈 소품만 +2). 프로젝트 소유 상자만(제3자 지오메트리 없음).
// 슬롯 = mini_zombies_kenney.glb에 이미 구운 팔레트 칸(새 칸 없음).
// 좌표 기준: male-e 몸 + B12 보스 비율(몸통 [1.55, 1.25, 1.5] — 배불뚝이). 몸통 앞면 z ≈ 0.19, 어깨 높이 y ≈ 0.2.
//   어깨띠 = 오른 어깨 → 왼 허리 대각선 빨간 띠 + 금색 장미 휘장, 주판 = 왼손에 앞으로 든 큰 주판(밝은 나무 틀 + 짙은 판 + 밝은 알 3줄),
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

// 주판(2026-12-13 보스 공격 소품 QA, threemini): 예전 주판은 나무 틀 상자 하나가 알·가로대를 통째로 감싸 게임 카메라에서 짙은 갈색 덩어리로만 보였다.
// → 속이 빈 틀(밝은 나무 레일 4개) + 짙은 판 + 밝은 알(크림, 첫 알 빨강) + 금 가로대. 주판 로컬 축(u = 긴 축, v = 줄 축, w = 알 면 법선)을
// 왼팔 파트 좌표로 옮기는 고정 틀 B12_ABACUS_FRAME에 놓는다. 틀 값은 Kenney male-e 왼손(armR 끝 정점을 거울로 옮긴 가운데 (0.090, −0.290, 0.068))과
// 예고 자세(miniBossRoster B12_ABACUS_CHEST_POSE: 왼팔 x −1.06 · z −0.21, 몸통 −0.06)에서 거꾸로 푼 값이다 — 그 자세에서 보스가 카메라 쪽을 볼 때
// 긴 축 = 월드 +x(가로), 알 면 법선 = 위에서 카메라 쪽으로 40° 기운 (0, 0.766, 0.643), 왼손이 왼쪽 레일 바깥을 쥔다(가운데 = 왼손에서 안쪽 0.13).
// 그 자세의 주판 가운데 ≈ 몸통 기준 (0.12, 0.00, 0.63)(fit 적용 단위) — 배 앞(몸통 앞면 0.43), 턱 아래라 얼굴을 가리지 않는다.
// 평상 자세(왼팔 −0.95 · 0.12)에서도 같은 틀이라 주판은 배 왼쪽 앞에서 카메라 쪽으로 기운 채 들린다.
export const B12_ABACUS_FRAME = Object.freeze({
  origin: Object.freeze([-0.037, -0.3176, 0.0681]),
  u: Object.freeze([0.978, 0.2085, 0]),
  v: Object.freeze([-0.2021, 0.9483, 0.2448]),
  w: Object.freeze([0.051, -0.2394, 0.9696]),
})
export const B12_ABACUS_SIZE = Object.freeze({ halfU: 0.125, halfV: 0.085 })
// 주판 로컬 상자(u·v·w 범위) → 왼팔 파트 좌표 상자(강체 회전 + 이동, 축이 오른손 좌표라 BOX_INDEX 감김 그대로).
function abacusBox(name, slot, [u0, u1], [v0, v1], [w0, w1]) {
  const { origin, u, v, w } = B12_ABACUS_FRAME
  const position = []
  for (const [a, b, c] of [[u0, v0, w0], [u1, v0, w0], [u1, v1, w0], [u0, v1, w0], [u0, v0, w1], [u1, v0, w1], [u1, v1, w1], [u0, v1, w1]]) {
    for (let k = 0; k < 3; k += 1) position.push(Math.round((origin[k] + u[k] * a + v[k] * b + w[k] * c) * 1e5) / 1e5)
  }
  return Object.freeze({ part: 'armL', name, slot, position: Object.freeze(position), index: BOX_INDEX })
}
// 주판알: 가로대 위 1줄 + 아래 2줄 × 5알. 알은 판(w −0.015)에서 앞으로 0.031 솟아 레일(w 0.012)보다 높다 — 위에서 비스듬히 봐도 알 줄이 보인다.
export const B12_ABACUS_BEAD_ROWS = Object.freeze([0.052, -0.012, -0.046])
function abacusBeads() {
  const out = []
  B12_ABACUS_BEAD_ROWS.forEach((v, r) => {
    for (let k = 0; k < 5; k += 1) {
      const u = -0.08 + k * 0.04
      out.push(abacusBox(`bead${r}_${k}`, k === 0 ? 'teamRed' : 'pagesWhite', [u - 0.015, u + 0.015], [v - 0.012, v + 0.012], [-0.015, 0.016]))
    }
  })
  return out
}
function abacusParts() {
  const { halfU, halfV } = B12_ABACUS_SIZE
  const rail = 0.015
  const railW = [-0.032, 0.012]
  return [
    // 짙은 판(알 뒤 바탕 — 밝은 알과 대비).
    abacusBox('abacusBoard', 'coffeeDark', [-halfU + rail, halfU - rail], [-halfV + rail, halfV - rail], [-0.03, -0.015]),
    // 밝은 나무 틀(속이 빈 레일 4개 — 알을 덮지 않는다).
    abacusBox('abacusFrame', 'capYellow', [-halfU, halfU], [halfV - rail, halfV], railW),
    abacusBox('abacusFrameBottom', 'capYellow', [-halfU, halfU], [-halfV, -halfV + rail], railW),
    abacusBox('abacusFrameLeft', 'capYellow', [halfU - rail, halfU], [-halfV + rail, halfV - rail], railW),
    abacusBox('abacusFrameRight', 'capYellow', [-halfU, -halfU + rail], [-halfV + rail, halfV - rail], railW),
    // 금 가로대(위 1줄 / 아래 2줄 사이).
    abacusBox('abacusBar', 'conductorGold', [-halfU + rail, halfU - rail], [0.024, 0.032], [-0.015, 0.006]),
    ...abacusBeads(),
  ]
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
      // 주판(왼손, 앞으로 든다): 속이 빈 밝은 나무 틀 + 짙은 판 + 금 가로대 + 밝은 알 3줄 × 5(B12_ABACUS_FRAME).
      ...abacusParts(),
    ]),
    // 떨이 손님 호출·격노 전환(정지 포즈) 전용: 오른손 확성기(흰 몸통 + 빨간 나팔).
    stunProps: Object.freeze([
      box('armR', 'megaphoneBody', 'white', [-0.19, -0.41, 0.02], [-0.12, -0.34, 0.12]),
      box('armR', 'megaphoneBell', 'white', [-0.21, -0.43, 0.12], [-0.1, -0.32, 0.2]),
      box('armR', 'megaphoneRim', 'teamRed', [-0.215, -0.435, 0.2], [-0.095, -0.315, 0.215]),
    ]),
  }),
})
