// 로자리 얼굴·몸·초록 체력바 자리를 타격 효과와 피해 숫자가 덮지 않게 비켜 놓는다(2026-12-18 Terry: 숫자는 아주 작게, 얼굴을 가리지 않게).
// 그림 전용 — 판정·피해 자리와 무관하다. 게임 카메라는 항상 45° 위에서 고정으로 본다(GameCanvas position [0, 17, 17]) →
// 화면 오른쪽 = +x, 화면 위 = (0, K, -K). 로자리 발밑을 원점으로 한 화면 평면의 타원(가로 HALF_W, 세로 HALF_H)이 비워 두는 자리다.
import { playerPos } from './refs.js'

const K = Math.SQRT1_2
export const ROSARI_CLEAR_ZONE = Object.freeze({ centerUp: 0.5, halfWidth: 0.42, halfHeight: 0.62 })

/**
 * 반지름(가로 rx, 세로 ry)짜리 그림을 자리 밖으로 민다. 높이(y)는 그대로 두고 바닥 평면(x, z)에서만 옮긴다.
 * out에 { x, z }를 쓰고 돌려준다(할당 없음). 이미 밖이면 그대로다.
 */
export function pushOffRosari(out, x, y, z, rx, ry = rx, player = playerPos) {
  out.x = x; out.z = z
  const Z = ROSARI_CLEAR_ZONE
  const a = Z.halfWidth + rx
  const b = Z.halfHeight + ry
  const sx = x - player.x
  const sy = (y - (z - player.z)) * K - Z.centerUp
  let u = sx / a
  let v = sy / b
  const q = Math.sqrt(u * u + v * v)
  if (!(q < 1)) return out
  // 한가운데면 오른쪽으로. 위아래보다 옆으로 조금 더 민다(머리 위 체력바를 덜 건드린다).
  if (q < 1e-3) { u = 1; v = 0 } else {
    u *= 1.6
    const n = Math.sqrt(u * u + v * v)
    u /= n; v /= n
  }
  out.x = player.x + u * a
  out.z = z - (v * b - sy) / K
  return out
}
