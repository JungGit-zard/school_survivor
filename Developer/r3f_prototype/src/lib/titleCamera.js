// 타이틀 카메라 계산(순수 함수). 카메라 값 자체는 각 look 파일(src/title/looks/*.jsx)이 갖는다.
// fov는 세로 기준이라 세로 위치는 어느 폰에서나 같고, 가로로 보이는 폭만 화면비에 따라 달라진다.
export const TITLE_ROOT_Y = -1.15

// 타이틀 좌표 (y, z) 깊이에서 화면 가운데부터 가장자리까지의 폭(장면 단위).
export function titleHalfWidthAt({ fov, position: [, cy, cz], target: [, ty, tz] }, y, z, aspect) {
  const pitch = Math.atan2(cy - ty, cz - tz)
  const depth = (cz - z) * Math.cos(pitch) + (cy - TITLE_ROOT_Y - y) * Math.sin(pitch)
  return depth * Math.tan((fov * Math.PI) / 360) * aspect
}
