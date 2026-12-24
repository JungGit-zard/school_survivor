import { sunnyPalette as P } from '../../lib/uiStyle.js'

// 타이틀 배경 그림(인라인 SVG, viewBox 0 0 360 640)의 공용 조각. 색과 자리는 부르는 look이 정한다.
// 외곽선은 화면 크기와 무관하게 같은 굵기(non-scaling-stroke)라 손으로 그린 한 장처럼 보인다. 이미지 파일·로고·상표 문구 없음.
export const STROKE = {
  stroke: P.line,
  strokeWidth: 2.5,
  strokeLinejoin: 'round',
  strokeLinecap: 'round',
  vectorEffect: 'non-scaling-stroke',
}

export const TITLE_NIGHT_COLORS = Object.freeze({
  sky: '#14214a',
  skyTop: '#070d26',
  skyHorizon: '#2b3f7a',
  wall: '#c7c3dd',
  dark: '#1d3a3a',
  ground: '#193737',
  window: '#ffd46e',
  cloud: '#3a4b80',
  chalk: '#c7c3dd',
  moon: '#fff4c8',
  moonShade: '#efe0a6',
  sleigh: '#070b1f',
  brickLine: '#3c3f6c',
})

// 별: 고정 좌표(재현 가능한 화면). [x, y, 크기, 반짝임 여부]
const STARS = [
  [14, 18, 1.6, 1], [42, 64, 1.1, 0], [70, 30, 1.4, 1], [98, 8, 1, 0], [118, 52, 1.2, 1], [146, 22, 1.7, 0],
  [176, 44, 1, 1], [204, 12, 1.3, 0], [232, 34, 1.5, 1], [258, 8, 1, 0], [262, 58, 1.2, 1], [340, 30, 1.6, 0],
  [348, 150, 1.2, 1], [330, 182, 1, 0], [20, 120, 1.3, 1], [8, 172, 1.1, 0], [34, 206, 1.5, 1], [352, 214, 1.3, 1],
  [86, 96, 1, 1], [190, 86, 1.1, 0], [238, 120, 1, 1], [322, 60, 1.1, 1], [126, 150, 1, 0], [56, 150, 1.2, 0],
]
export function Stars() {
  return STARS.map(([x, y, size, twinkle], i) => (
    <path
      key={i}
      className={twinkle ? 'title-star-twinkle' : undefined}
      style={twinkle ? { animationDelay: `${(i % 5) * -0.55}s` } : undefined}
      d={`M${x} ${y - size * 2.4} L${x + size * 0.6} ${y - size * 0.6} L${x + size * 2.4} ${y} L${x + size * 0.6} ${y + size * 0.6} L${x} ${y + size * 2.4} L${x - size * 0.6} ${y + size * 0.6} L${x - size * 2.4} ${y} L${x - size * 0.6} ${y - size * 0.6} Z`}
      fill="#fff6d6"
    />
  ))
}

// 로고 오른쪽 위의 보름달(후광 두 겹). sleigh = 크리스마스 기간에만 달 앞을 지나는 산타 썰매.
// sleighAt = 달 중심에서 본 썰매의 [가로, 세로, 크기].
export function CornerMoonSky({ sleigh, sleighAt = [0, 4, 1], cx, cy = 102, r = 27 }) {
  const N = TITLE_NIGHT_COLORS
  return (
    <g data-title-night-sky>
      <Stars />
      <circle cx={cx} cy={cy} r={r + 16} fill={N.moon} opacity="0.1" />
      <circle cx={cx} cy={cy} r={r + 8} fill={N.moon} opacity="0.16" />
      <circle data-title-moon cx={cx} cy={cy} r={r} fill={N.moon} {...STROKE} />
      <circle cx={cx - 9} cy={cy - 7} r="5" fill={N.moonShade} />
      <circle cx={cx + 8} cy={cy + 8} r="3.6" fill={N.moonShade} />
      <circle cx={cx + 10} cy={cy - 10} r="2.4" fill={N.moonShade} />
      {sleigh && <g transform={`translate(${cx + sleighAt[0]} ${cy + sleighAt[1]}) scale(${sleighAt[2]})`}><SantaSleigh /></g>}
    </g>
  )
}

// 썰매(왼쪽) → 루돌프 2마리(오른쪽) 방향으로 나는 어두운 실루엣. 원점 = 달 중심 근처, 폭 약 64.
export function SantaSleigh() {
  const fill = TITLE_NIGHT_COLORS.sleigh
  const line = { fill: 'none', stroke: fill, strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }
  const reindeer = (x, y) => (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="0" cy="0" rx="6.2" ry="2.6" fill={fill} />
      <path d="M4.5 -1 L7.5 -5.5 L10.5 -6.2 L11 -4.6 L8.2 -3.8 L6 0" fill={fill} />
      <path d="M8.2 -6 L7.4 -9.6 M7.8 -8 L5.8 -9.4 M9.2 -6.2 L10.4 -9.8 M10 -8.4 L12 -9.4" {...line} strokeWidth={1} />
      <path d="M-4.4 1.5 L-7.6 4.6 M-2.8 1.8 L-5 5.6 M3 1.8 L5.8 4.4 M4.4 1.2 L8 3" {...line} strokeWidth={1.2} />
      <path d="M-6 -0.6 L-8.2 -2.2" {...line} strokeWidth={1.2} />
    </g>
  )
  return (
    <g data-title-sleigh className="title-sleigh">
      {/* 고삐 */}
      <path d="M-14 -2 C-4 -6 4 -6 9 -4 M9 -4 C14 -6 20 -7 24 -6" {...line} strokeWidth={0.9} />
      {/* 썰매 + 산타 */}
      <path d="M-30 -3 L-14 -3 L-12 -9 L-9.5 -9 L-11.5 3 L-28 3 Z" fill={fill} />
      <path d="M-33 6.5 L-11 6.5 C-7 6.5 -6.5 3 -8.5 1.5 M-27 3 L-27 6.5 M-15 3 L-15 6.5" {...line} />
      <circle cx="-22" cy="-9" r="3" fill={fill} />
      <path d="M-25 -4 L-24.5 -8 L-19 -8 L-18.5 -4 Z" fill={fill} />
      <path d="M-22.5 -11.6 L-25 -15 L-27.4 -15.6" {...line} strokeWidth={1.8} />
      <path d="M-29 -3 C-31 -8 -27 -11 -24 -7" fill={fill} />
      {reindeer(6, -3)}
      {reindeer(22, -5)}
    </g>
  )
}

export function NightSkyGradient({ stops = [[0, TITLE_NIGHT_COLORS.skyTop], [0.55, TITLE_NIGHT_COLORS.sky], [1, TITLE_NIGHT_COLORS.skyHorizon]] }) {
  return (
    <linearGradient id="title-night-sky" x1="0" y1="0" x2="0" y2="1">
      {stops.map(([offset, color]) => <stop key={offset} offset={offset} stopColor={color} />)}
    </linearGradient>
  )
}

// 크리스마스 전구(색 4개 반복). points = [[x, y], ...], wire = 전선 path. 원 하나씩 — 이미지·필터 없음.
const STRING_LIGHT_COLORS = ['#ffe27a', '#ff5a4a', '#7dff8a', '#8ac8ff']
export function StringLights({ points, wire }) {
  return (
    <g data-title-string-lights>
      <path d={wire} fill="none" stroke={P.line} strokeWidth="1.1" />
      {points.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.3" fill={STRING_LIGHT_COLORS[i % STRING_LIGHT_COLORS.length]} stroke={P.line} strokeWidth="0.9" />)}
    </g>
  )
}

export function SchoolWindow({ x, y, curtain, colors }) {
  return (
    <g>
      <rect x={x} y={y} width="24" height="24" rx="1.5" fill={colors.window} {...STROKE} />
      {curtain && <path d={`M${x + 1.5} ${y + 1.5} L${x + 11} ${y + 1.5} C${x + 9} ${y + 9} ${x + 6} ${y + 15} ${x + 1.5} ${y + 22} Z`} fill={colors.wall} />}
      <path d={`M${x + 12} ${y} L${x + 12} ${y + 24}`} fill="none" {...STROKE} />
    </g>
  )
}

// ── 작은 배경 이벤트(TitleBackdrop이 6~10초마다 하나씩 고른다) ──
// 좀비 얼굴: 창 안쪽으로 잘라서(clip) 아래에서 쏙 올라와 갸웃거리다 다시 숨는다.
export function ZombiePeek({ x, y }) {
  const id = `title-peek-${x}-${y}`
  const cx = x + 12
  const cy = y + 15
  const thin = { ...STROKE, strokeWidth: 1.4 }
  return (
    <g data-title-event="zombiePeek">
      <clipPath id={id}>
        <rect x={x + 1} y={y + 1} width="22" height="22" />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <g className="title-ev-zombie">
          <path d={`M${cx - 9} ${cy + 12} C${cx - 10} ${cy - 2} ${cx - 8} ${cy - 9} ${cx} ${cy - 9} C${cx + 8} ${cy - 9} ${cx + 10} ${cy - 1} ${cx + 9} ${cy + 12} Z`} fill="#a9cf8c" {...STROKE} strokeWidth={2} />
          <path d={`M${cx - 5} ${cy - 8} L${cx - 3} ${cy - 11} L${cx - 1} ${cy - 8} M${cx + 2} ${cy - 8} L${cx + 4} ${cy - 10}`} fill="none" {...thin} />
          <circle cx={cx - 3.6} cy={cy - 2} r="2.6" fill={P.cream} {...thin} />
          <circle cx={cx + 3.8} cy={cy - 1.4} r="2" fill={P.cream} {...thin} />
          <circle cx={cx - 3.2} cy={cy - 1.6} r="0.9" fill={P.line} />
          <circle cx={cx + 4.2} cy={cy - 1.1} r="0.8" fill={P.line} />
          <path d={`M${cx - 4} ${cy + 4} L${cx - 2} ${cy + 3} L${cx} ${cy + 4.5} L${cx + 2} ${cy + 3} L${cx + 4} ${cy + 4}`} fill="none" {...thin} />
          <path d={`M${cx + 6} ${cy - 6} L${cx + 6} ${cy - 3} M${cx + 5} ${cy - 5} L${cx + 7} ${cy - 5} M${cx + 5} ${cy - 4} L${cx + 7} ${cy - 4}`} fill="none" {...STROKE} strokeWidth={1} />
        </g>
      </g>
    </g>
  )
}

// 접은 종이비행기: 하늘을 완만한 물결 곡선으로 가로지르고 점선 꼬리를 남긴다.
export function PaperPlane() {
  return (
    <g data-title-event="paperPlane" className="title-ev-plane">
      <path d="M0 6 L24 0 L9 9 Z" fill={P.cream} {...STROKE} strokeWidth={2} />
      <path d="M9 9 L24 0 L11 14 Z" fill={P.cream} {...STROKE} strokeWidth={2} />
      <path d="M-4 9 C-10 10 -14 13 -20 12" fill="none" stroke={P.cream} strokeWidth="1.6" strokeLinecap="round" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" opacity="0.9" />
    </g>
  )
}

export function ShootingStar() {
  return <path data-title-event="shootingStar" className="title-ev-star" d="M330 70 L366 49" fill="none" stroke="#fff6d6" strokeWidth="2" strokeLinecap="round" />
}

// 벽 받침대에 매단 작은 종. 평소엔 가만히, 이벤트 때 잠깐 흔들리며 움직임 선이 뜬다(소리 없음). bracket = 받침대 path.
export function SchoolBell({ swinging, swingKey, bracket, transform }) {
  const cls = swinging ? ' is-swinging' : ''
  return (
    <g data-title-event-bell transform={transform}>
      <path d={bracket} fill="none" {...STROKE} strokeWidth={2} />
      <g key={`b${swingKey}`} className={`title-ev-bell${cls}`}>
        <path d="M138 290 L138 292" fill="none" {...STROKE} strokeWidth={2} />
        <path d="M131 304 C131 298 133 292 138 292 C143 292 145 298 145 304 Z" fill={P.orange} {...STROKE} strokeWidth={2} />
        <circle cx="138" cy="306" r="1.8" fill={P.line} />
      </g>
      <g key={`l${swingKey}`} className={`title-ev-bell-lines${cls}`}>
        <path d="M127 292 C124 296 124 301 126 305 M123 290 C119 296 119 303 122 308" fill="none" {...STROKE} strokeWidth={1.6} />
        <path d="M149 292 C152 296 152 301 150 305" fill="none" {...STROKE} strokeWidth={1.6} />
      </g>
    </g>
  )
}
