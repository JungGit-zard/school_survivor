// 교실 벽 세트(스테이지 데이터 roomDecor: 'classroom' — ClassroomFloor.jsx ROOM_DECORS). 실제 한국 교실 배치(2026-12-22):
// 앞(북) = 긴 칠판·양옆 연두 게시판·시계·액자·TV·스피커 / 왼쪽 = 커튼 창 / 오른쪽 = 복도 쪽 미닫이문 둘과 높은 창 / 뒤(남) = 사물함 줄·게시판·청소함.
// 전부 맵 경계 밖에 선다(콜라이더·이동·스폰과 무관). 카메라는 남쪽 위 45°에서 북쪽을 본다:
//  - 양옆 벽은 위로 갈수록 바깥으로 벌려(인형의 집처럼) 안쪽 면이 보이게 한다.
//  - 뒤쪽 물건의 앞면은 카메라를 보고 있고, 높이만큼 남쪽으로 물려 세워 맵 안(z ≤ halfZ)을 1픽셀도 가리지 않는다.
// 지오메트리 하나 + 캔버스 아틀라스 하나 + 무광 재질 하나 = 드로콜 1. 스테이지 진입 때 한 번 만든다(파일·매 프레임 작업 없음).
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { STAGE_CONFIGS, getStageBounds } from '../lib/stageConfig.js'
import { getLambertShade } from '../lib/stageFloorLightBake.js'
import { createMaterialStubs, registerPrewarm } from '../lib/runtimePrewarm.js'

const SIZE = 1024
// 아틀라스 칸 [x, y, w, h] (px, 왼쪽 위 원점).
export const CLASSROOM_ATLAS_CELLS = Object.freeze({
  board: [0, 0, 1024, 208],
  back: [0, 212, 1024, 150],
  noticeA: [0, 366, 250, 190],
  noticeB: [254, 366, 250, 190],
  window: [508, 366, 300, 190],
  tv: [812, 366, 208, 128],
  door: [0, 560, 190, 210],
  corridorWindow: [194, 560, 300, 96],
  locker: [194, 660, 128, 110],
  cupboard: [326, 660, 90, 160],
  flag: [500, 560, 160, 110],
  motto: [664, 560, 200, 110],
  motto2: [500, 674, 200, 110],
  clock: [868, 498, 128, 128],
  speaker: [704, 674, 110, 90],
  timetable: [868, 630, 150, 130],
  white: [990, 990, 24, 24],
})

const WALL = '#F2EEE3'
const WAINSCOT = '#DCE3CF'
const TRIM = '#8A6A48'
const WOOD = '#A8764A'

// 결정적 난수(매 마운트 같은 그림).
const rng = (seed) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }

export function drawClassroomAtlas(ctx) {
  const C = CLASSROOM_ATLAS_CELLS
  const font = (px, weight = 700) => { ctx.font = `${weight} ${px}px "Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif` }
  const rect = (x, y, w, h, fill) => { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h) }
  const line = (pts, color, width) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath()
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke()
  }
  const text = (s, x, y, px, fill, align = 'center') => { font(px); ctx.fillStyle = fill; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y) }
  const at = (name, draw) => { const [x, y, w, h] = C[name]; ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.translate(x, y); draw(w, h); ctx.restore() }
  const random = rng(41)
  rect(0, 0, SIZE, SIZE, '#FFFFFF')

  // 칠판: 짙은 초록 판 세 장, 지운 자국, 분필 글씨.
  at('board', (w, h) => {
    rect(0, 0, w, h, '#B08A5C'); rect(9, 9, w - 18, h - 18, '#24503F')
    for (let i = 0; i < 26; i += 1) { ctx.globalAlpha = 0.05; rect(random() * w * 0.9, 16 + random() * (h - 80), 90 + random() * 180, 18 + random() * 26, '#E9F2E6') }
    ctx.globalAlpha = 1
    rect(w / 3 - 2, 9, 4, h - 18, '#1A3C2F'); rect((w * 2) / 3 - 2, 9, 4, h - 18, '#1A3C2F')
    const chalk = '#F3F4E8'
    text('자  습', w / 2, 74, 74, chalk)
    text('떠들면 물린다!', w / 2, 142, 34, '#F6DF83')
    text('3 × 4 = 12', 46, 58, 42, chalk, 'left'); text('7 + 8 = 15', 46, 112, 42, chalk, 'left'); text('½ + ¼ = ¾', 46, 164, 38, '#F2B9B0', 'left')
    text('떠든 사람', w - 40, 52, 34, '#F6DF83', 'right'); text('좀비 1  正', w - 40, 100, 36, chalk, 'right'); text('좀비 2  正 正', w - 40, 148, 36, chalk, 'right')
    line([[w - 200, 72], [w - 40, 72]], '#F6DF83', 3)
  })
  // 게시판 공용: 연두 천 + 종이.
  const notice = (w, h, papers) => {
    rect(0, 0, w, h, '#B08A5C'); rect(7, 7, w - 14, h - 14, '#5DA06A')
    for (const [x, y, pw, ph, tint, kind] of papers) {
      rect(x + 3, y + 4, pw, ph, 'rgba(20,50,30,0.35)'); rect(x, y, pw, ph, tint)
      if (kind === 'text') for (let k = 0; k < Math.floor(ph / 12) - 1; k += 1) rect(x + 6, y + 10 + k * 12, pw * (0.5 + random() * 0.35), 4, '#8E9A93')
      if (kind === 'sun') { ctx.fillStyle = '#F0A63C'; ctx.beginPath(); ctx.arc(x + pw * 0.3, y + ph * 0.32, ph * 0.18, 0, 7); ctx.fill(); rect(x, y + ph * 0.72, pw, ph * 0.28, '#7DB36B') }
      if (kind === 'house') { rect(x + pw * 0.28, y + ph * 0.46, pw * 0.44, ph * 0.36, '#D9785A'); ctx.fillStyle = '#6A4A3A'; ctx.beginPath(); ctx.moveTo(x + pw * 0.18, y + ph * 0.48); ctx.lineTo(x + pw * 0.5, y + ph * 0.16); ctx.lineTo(x + pw * 0.82, y + ph * 0.48); ctx.fill() }
      if (kind === 'face') { ctx.fillStyle = '#F2C79C'; ctx.beginPath(); ctx.arc(x + pw / 2, y + ph * 0.52, ph * 0.28, 0, 7); ctx.fill(); rect(x + pw * 0.36, y + ph * 0.44, 5, 6, '#3A2A22'); rect(x + pw * 0.58, y + ph * 0.44, 5, 6, '#3A2A22'); rect(x + pw * 0.28, y + ph * 0.18, pw * 0.44, ph * 0.12, '#3A2A22') }
      if (kind === 'flower') { ctx.fillStyle = '#D66A7C'; for (let k = 0; k < 5; k += 1) { ctx.beginPath(); ctx.arc(x + pw / 2 + Math.cos(k * 1.257) * ph * 0.16, y + ph * 0.38 + Math.sin(k * 1.257) * ph * 0.16, ph * 0.1, 0, 7); ctx.fill() } rect(x + pw / 2 - 2, y + ph * 0.5, 4, ph * 0.36, '#5B8F4C') }
      ctx.fillStyle = '#C9503F'; ctx.beginPath(); ctx.arc(x + pw / 2, y + 4, 4, 0, 7); ctx.fill()
    }
  }
  at('noticeA', (w, h) => { notice(w, h, [[20, 36, 58, 70, '#FBF7EA', 'text'], [92, 30, 62, 74, '#FFF2C9', 'text'], [168, 38, 58, 66, '#FBF7EA', 'text'], [34, 118, 78, 54, '#F6E3DC', 'text'], [128, 116, 92, 56, '#FBF7EA', 'text']]); text('알림', w / 2, 20, 20, '#FFFBEA') })
  at('noticeB', (w, h) => { notice(w, h, [[18, 36, 66, 60, '#FBF7EA', 'sun'], [94, 34, 62, 60, '#FBF7EA', 'house'], [166, 38, 64, 58, '#FBF7EA', 'face'], [40, 110, 72, 62, '#FBF7EA', 'flower'], [126, 108, 84, 64, '#FFF2C9', 'text']]); text('작품', w / 2, 20, 20, '#FFFBEA') })
  at('back', (w, h) => {
    const kinds = ['sun', 'face', 'house', 'flower']
    notice(w, h, Array.from({ length: 13 }, (_, i) => [22 + i * 77 + random() * 6, 40 + random() * 10, 60, 78, i % 5 === 4 ? '#FFF2C9' : '#FBF7EA', kinds[i % 4]]))
    text('우리들의 솜씨 자랑', w / 2, 24, 24, '#FFFBEA')
  })
  // 창: 흰 틀, 바깥 하늘·나무, 양옆 크림 커튼.
  at('window', (w, h) => {
    rect(0, 0, w, h, '#FBFAF3'); rect(12, 12, w - 24, h - 24, '#DDEBEA')
    rect(12, h * 0.62, w - 24, h * 0.38 - 12, '#A9C79A')
    for (let i = 0; i < 9; i += 1) { ctx.fillStyle = i % 2 ? '#8DB584' : '#9DC08F'; ctx.beginPath(); ctx.arc(20 + i * 34, h * 0.66, 18 + random() * 14, 0, 7); ctx.fill() }
    for (const x of [w / 2 - 5, w * 0.27, w * 0.73]) rect(x, 8, 9, h - 16, '#FBFAF3')
    rect(8, h * 0.34, w - 16, 7, '#FBFAF3')
    for (const x0 of [6, w - 60]) for (let k = 0; k < 6; k += 1) rect(x0 + k * 9, 4, 9, h - 14, k % 2 ? '#E9D9B4' : '#F6EACB')
    rect(0, 0, w, 7, '#9A9C98')
  })
  at('tv', (w, h) => { rect(0, 0, w, h, '#26292B'); rect(9, 9, w - 18, h - 24, '#3A4A4C'); ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.beginPath(); ctx.moveTo(20, 9); ctx.lineTo(90, 9); ctx.lineTo(40, h - 15); ctx.lineTo(9, h - 15); ctx.lineTo(9, 40); ctx.fill(); rect(w / 2 - 14, h - 10, 28, 4, '#8A9090') })
  // 미닫이 나무문: 위쪽 유리, 손잡이.
  at('door', (w, h) => { rect(0, 0, w, h, '#7A5230'); for (const x of [8, w / 2 + 2]) { rect(x, 8, w / 2 - 12, h - 14, '#B9834F'); rect(x + 12, 22, w / 2 - 36, 74, '#DCE6DE'); rect(x + 12, 56, w / 2 - 36, 5, '#8A5E38'); rect(x + 12, 116, w / 2 - 36, 74, '#A8733F') } rect(w / 2 - 20, 104, 8, 26, '#5A5A58'); rect(w / 2 + 12, 104, 8, 26, '#5A5A58') })
  at('corridorWindow', (w, h) => { rect(0, 0, w, h, '#FBFAF3'); for (const x of [10, w / 2 + 5]) { rect(x, 10, w / 2 - 15, h - 20, '#CBD8D0'); ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.beginPath(); ctx.moveTo(x + 20, 10); ctx.lineTo(x + 60, 10); ctx.lineTo(x + 30, h - 10); ctx.lineTo(x, h - 10); ctx.fill() } })
  // 낮은 나무 사물함 두 단.
  at('locker', (w, h) => { rect(0, 0, w, h, '#7A5230'); for (const y of [5, h / 2 + 2]) { rect(5, y, w - 10, h / 2 - 8, '#D6A970'); rect(5, y, w - 10, 4, '#E9C595'); rect(w / 2 - 20, y + 9, 40, 12, '#FBF7EA'); rect(w - 26, y + 26, 10, 8, '#5A5A58') } })
  at('cupboard', (w, h) => { rect(0, 0, w, h, '#6C7773'); rect(5, 5, w / 2 - 7, h - 12, '#A9B7AF'); rect(w / 2 + 2, 5, w / 2 - 7, h - 12, '#A9B7AF'); rect(w / 2 - 9, h / 2 - 8, 5, 18, '#4C5552'); rect(w / 2 + 4, h / 2 - 8, 5, 18, '#4C5552'); text('청소', w / 2, 32, 22, '#3F4A46') })
  // 액자 태극기(급훈 옆). 색은 표준색에 가깝게, 괘는 단순화.
  at('flag', (w, h) => {
    rect(0, 0, w, h, '#6A4A2E'); rect(8, 8, w - 16, h - 16, '#FFFFFF')
    const cx = w / 2, cy = h / 2, r = 24
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(0.59)
    ctx.fillStyle = '#C8303C'; ctx.beginPath(); ctx.arc(0, 0, r, Math.PI, 0); ctx.fill()
    ctx.fillStyle = '#1E4A8C'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI); ctx.fill()
    ctx.fillStyle = '#C8303C'; ctx.beginPath(); ctx.arc(-r / 2, 0, r / 2, 0, 7); ctx.fill()
    ctx.fillStyle = '#1E4A8C'; ctx.beginPath(); ctx.arc(r / 2, 0, r / 2, 0, 7); ctx.fill()
    ctx.restore()
    const bars = { 1: [0, 0, 0], 2: [1, 0, 1], 3: [0, 1, 0], 4: [1, 1, 1] }
    for (const [sx, sy, k] of [[-1, -1, 1], [1, -1, 2], [-1, 1, 3], [1, 1, 4]]) {
      ctx.save(); ctx.translate(cx + sx * 47, cy + sy * 27); ctx.rotate(Math.atan2(sy * 27, sx * 47) + Math.PI / 2)
      bars[k].forEach((broken, i) => { const y = -7 + i * 6; if (broken) { rect(-11, y, 10, 4, '#1C1C1C'); rect(1, y, 10, 4, '#1C1C1C') } else rect(-11, y, 22, 4, '#1C1C1C') })
      ctx.restore()
    }
  })
  const frame = (label, body) => (w, h) => { rect(0, 0, w, h, '#6A4A2E'); rect(8, 8, w - 16, h - 16, '#FBF7EA'); text(label, w / 2, 28, 20, '#A5472F'); text(body, w / 2, 70, 36, '#2F2A24') }
  at('motto', frame('급훈', '살아서 졸업')); at('motto2', frame('교훈', '성실 · 협동'))
  at('clock', (w) => { const c = w / 2; ctx.fillStyle = '#3A3A38'; ctx.beginPath(); ctx.arc(c, c, c - 2, 0, 7); ctx.fill(); ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(c, c, c - 11, 0, 7); ctx.fill(); for (let k = 0; k < 12; k += 1) { const a = k * Math.PI / 6; line([[c + Math.cos(a) * 42, c + Math.sin(a) * 42], [c + Math.cos(a) * 50, c + Math.sin(a) * 50]], '#3A3A38', 4) } line([[c, c], [c - 20, c - 18]], '#26292B', 7); line([[c, c], [c + 6, c - 40]], '#26292B', 5) })
  at('speaker', (w, h) => { rect(0, 0, w, h, '#4A3B30'); rect(7, 7, w - 14, h - 14, '#6B5847'); for (let k = 0; k < 7; k += 1) rect(14, 16 + k * 9, w - 28, 4, '#3A2E25') })
  at('timetable', (w, h) => { rect(0, 0, w, h, '#FBF7EA'); rect(0, 0, w, 24, '#C98A4C'); for (let i = 0; i < 5; i += 1) for (let j = 0; j < 6; j += 1) rect(8 + i * 28, 30 + j * 16, 24, 12, ['#F3D9B0', '#CFE0C8', '#F0C9BE', '#E9E2D0'][(i * 3 + j * 5) % 4]) })
}

export function buildClassroomAtlasTexture() {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  drawClassroomAtlas(ctx)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

const WALL_HEIGHT = 3.7
const SIDE_HEIGHT = 2.5
const SIDE_SPLAY = 1.7 // 양옆 벽 윗선이 바깥으로 벌어지는 폭

export function buildClassroomRoomGeometry(stageId) {
  const { halfX, halfZ } = getStageBounds(stageId)
  const buffer = { position: [], color: [], uv: [], index: [] }
  const shade = new THREE.Color(); const tintColor = new THREE.Color()
  const [a, b, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  // 보는 쪽에서 [왼아래, 오른아래, 오른위, 왼위]. shadeNormal을 주면 음영만 그 법선으로 굽는다.
  const quad = (pts, tint = '#FFFFFF', cell = 'white', gain = 1) => {
    a.fromArray(pts[1]).sub(n.fromArray(pts[0])); b.fromArray(pts[3]).sub(n.fromArray(pts[0]))
    const normal = a.clone().cross(b).normalize()
    getLambertShade(stageId, normal.toArray(), shade).multiply(tintColor.set(tint)).multiplyScalar(gain)
    const [x, y, w, h] = CLASSROOM_ATLAS_CELLS[cell]
    const e = cell === 'white' ? 8 : 1
    const uv = [[x + e, y + h - e], [x + w - e, y + h - e], [x + w - e, y + e], [x + e, y + e]]
    const start = buffer.position.length / 3
    pts.forEach((p, i) => { buffer.position.push(...p); buffer.color.push(shade.r, shade.g, shade.b); buffer.uv.push(uv[i][0] / SIZE, 1 - uv[i][1] / SIZE) })
    buffer.index.push(start, start + 1, start + 2, start, start + 2, start + 3)
  }
  // 상자: 카메라에 보이는 면(남·위·양옆)만. cell은 남쪽 면에만 입힌다.
  const box = ([x0, y0, z0], [x1, y1, z1], tint, cell = 'white', faceTint = cell === 'white' ? tint : '#FFFFFF') => {
    quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], faceTint, cell, cell === 'white' ? 1 : 1.3)
    quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], tint)
    quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], tint)
    quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], tint)
  }
  const north = -halfZ
  // ── 앞벽(칠판). 앞면이 맵 경계에 딱 맞는다. 걸린 것은 경계 안쪽으로 나오지 않게 벽을 0.12 물린다.
  const face = north - 0.12
  const onNorth = (cx, y0, w, h, cell, depth = 0.05, tint = '#6A4A2E') => box([cx - w / 2, y0, face], [cx + w / 2, y0 + h, face + depth], tint, cell)
  const wx = halfX + SIDE_SPLAY + 0.4 // 벌어진 양옆 벽 뒤까지 이어 모서리에 빈틈이 없다
  quad([[-wx, 0.85, face], [wx, 0.85, face], [wx, WALL_HEIGHT, face], [-wx, WALL_HEIGHT, face]], WALL, 'white', 1.5)
  quad([[-wx, 0, face], [wx, 0, face], [wx, 0.85, face], [-wx, 0.85, face]], WAINSCOT, 'white', 1.4)
  box([-halfX, 0, face], [halfX, 0.16, face + 0.04], TRIM)
  box([-wx, WALL_HEIGHT, face - 0.4], [wx, WALL_HEIGHT + 0.06, face], '#D8D2C4')
  onNorth(0, 0.98, 8.8, 1.78, 'board', 0.07)
  box([-4.4, 0.9, face], [4.4, 0.98, face + 0.12], '#C9A06C') // 분필 받침
  for (const [x, tint] of [[-1.6, '#FFFFFF'], [-1.35, '#F2B9B0'], [-1.1, '#F6DF83'], [1.4, '#4A5A66']]) box([x, 0.98, face], [x + (tint === '#4A5A66' ? 0.34 : 0.16), 1.05, face + 0.11], tint)
  onNorth(-5.95, 1.0, 2.5, 1.72, 'noticeA'); onNorth(5.95, 1.0, 2.5, 1.72, 'noticeB')
  onNorth(0, 2.92, 0.92, 0.62, 'flag'); onNorth(-1.75, 2.92, 1.15, 0.62, 'motto2'); onNorth(1.75, 2.92, 1.15, 0.62, 'motto')
  onNorth(-3.5, 2.9, 0.66, 0.5, 'speaker', 0.11); onNorth(8.3, 1.25, 1.05, 0.95, 'timetable')
  quad([[3.18, 2.9, face + 0.03], [3.82, 2.9, face + 0.03], [3.82, 3.54, face + 0.03], [3.18, 3.54, face + 0.03]], '#FFFFFF', 'clock')
  onNorth(-8.35, 2.3, 1.9, 1.18, 'tv', 0.11, '#26292B')

  // ── 양옆 벽: 아래선은 맵 경계 밖, 윗선은 더 바깥. u = z, v = 높이.
  const side = (s) => {
    const base = s * (halfX + 0.06)
    const point = (z, y, lift = 0) => [base + s * (SIDE_SPLAY * (y / SIDE_HEIGHT)) - s * lift, y + lift * 0.6, z]
    // 방 안에서 벽을 볼 때 왼쪽→오른쪽: 왼벽은 남→북, 오른벽은 북→남.
    const panel = (z0, z1, y0, y1, tint, cell = 'white', lift = 0, gain = 1.1) => {
      const [l, r] = s < 0 ? [z1, z0] : [z0, z1]
      quad([point(l, y0, lift), point(r, y0, lift), point(r, y1, lift), point(l, y1, lift)], tint, cell, gain)
    }
    const south = halfZ + 3.4
    panel(face, south, 0.45, SIDE_HEIGHT, WALL)
    panel(face, south, 0, 0.45, WAINSCOT)
    panel(face, south, 0, 0.14, TRIM, 'white', 0.02)
    panel(face, south, 0.45, 0.51, '#B9A98C', 'white', 0.02)
    const top = base + s * SIDE_SPLAY
    const cap = [[top, SIDE_HEIGHT, south], [top + s * 0.4, SIDE_HEIGHT, south], [top + s * 0.4, SIDE_HEIGHT, face], [top, SIDE_HEIGHT, face]]
    quad(s > 0 ? cap : [cap[1], cap[0], cap[3], cap[2]], '#D8D2C4')
    if (s < 0) {
      for (let i = 0; i < 6; i += 1) { const z = -13.6 + i * 4.9; panel(z, z + 4.3, 0.56, 2.3, '#FFFFFF', 'window', 0.04, 1.35) }
    } else {
      for (const z of [-11.8, 8.2]) panel(z, z + 2.6, 0, 2.2, '#FFFFFF', 'door', 0.05, 1.2)
      for (const z of [-8.7, -5.1, -1.5, 2.1, 5.2]) panel(z, z + 2.7, 1.05, 1.95, '#FFFFFF', 'corridorWindow', 0.04, 1.25)
      panel(11.4, 13.2, 0.95, 2.1, '#FFFFFF', 'timetable', 0.04, 1.2)
    }
  }
  side(-1); side(1)

  // ── 뒤: 물건 높이 h는 화면에서 북쪽으로 h만큼 올라가 보인다 → 북쪽 모서리를 halfZ + h 에 둔다.
  const LOCKER_H = 0.92
  const lz = halfZ + LOCKER_H + 0.02
  const count = 18
  const w = (halfX * 2 - 2.6) / count
  for (let i = 0; i < count; i += 1) {
    const x0 = -halfX + 0.2 + i * w
    quad([[x0, 0, lz + 0.62], [x0 + w, 0, lz + 0.62], [x0 + w, LOCKER_H, lz + 0.62], [x0, LOCKER_H, lz + 0.62]], '#FFFFFF', 'locker', 1.15)
  }
  const lx1 = -halfX + 0.2 + count * w
  quad([[-halfX + 0.2, LOCKER_H, lz + 0.62], [lx1, LOCKER_H, lz + 0.62], [lx1, LOCKER_H, lz], [-halfX + 0.2, LOCKER_H, lz]], '#C99B62')
  // 사물함 위 화분·책더미
  for (const [x, tint] of [[-7.6, '#6F9C5C'], [-1.2, '#7FAA62'], [4.6, '#6F9C5C']]) {
    box([x - 0.16, LOCKER_H, lz + 0.36], [x + 0.16, LOCKER_H + 0.16, lz + 0.6], '#B5603C')
    for (const [dx, dy, r] of [[-0.12, 0.13, 0.1], [0.12, 0.16, 0.1], [0, 0.22, 0.11]]) box([x + dx - r, LOCKER_H + dy, lz + 0.5 - r], [x + dx + r, LOCKER_H + dy + r * 1.6, lz + 0.5 + r], tint)
  }
  // 청소함과 빗자루
  const cz = halfZ + 1.62
  box([halfX - 2.1, 0, cz], [halfX - 0.9, 1.6, cz + 0.5], '#8C9A93', 'cupboard')
  box([halfX - 0.7, 0.25, cz + 0.2], [halfX - 0.62, 1.5, cz + 0.28], WOOD); box([halfX - 0.86, 0, cz + 0.14], [halfX - 0.46, 0.28, cz + 0.34], '#D9B45A')
  // 뒤 게시판(아이들 그림)
  const bz = halfZ + 3.3
  quad([[-halfX + 0.6, 0.2, bz], [halfX - 2.6, 0.2, bz], [halfX - 2.6, 1.42, bz], [-halfX + 0.6, 1.42, bz]], '#FFFFFF', 'back', 1.2)

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffer.position, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(buffer.color, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buffer.uv, 2))
  geometry.setIndex(buffer.index)
  geometry.computeBoundingSphere()
  return geometry
}

export function createClassroomRoomMaterial(map) {
  return new THREE.MeshBasicMaterial({ map, vertexColors: true })
}

// 스테이지 진입 예열: 스테이지 데이터(roomDecor)가 교실일 때만 스텁을 만든다. 나머지 스테이지는 빈 묶음이다.
registerPrewarm({
  key: 'classroom-room',
  when: { always: true },
  create: (profile) => {
    if (STAGE_CONFIGS[profile?.stageId]?.roomDecor !== 'classroom') return createMaterialStubs('classroom-room', [])
    const geometry = new THREE.PlaneGeometry(0.01, 0.01)
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(12).fill(1), 3))
    const map = new THREE.Texture()
    const stubs = createMaterialStubs('classroom-room', [() => createClassroomRoomMaterial(map)], { geometry })
    return { object: stubs.object, dispose() { stubs.dispose(); map.dispose() } }
  },
  source: 'components/ClassroomRoom.jsx',
})

export default function ClassroomRoom({ stageId }) {
  const geometry = useMemo(() => buildClassroomRoomGeometry(stageId), [stageId])
  const map = useMemo(() => buildClassroomAtlasTexture(), [])
  const material = useMemo(() => createClassroomRoomMaterial(map), [map])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => { material.dispose(); map?.dispose() }, [material, map])
  return <mesh name="classroom-room" geometry={geometry} material={material} />
}
