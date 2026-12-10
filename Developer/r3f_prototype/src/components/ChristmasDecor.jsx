// 크리스마스 장식 세트(2026-11-29 Terry): 대형 트리(꼭대기 큰 금색 별) + 발밑 선물상자 4개 + 크리스마스 3단 눈사람.
// 타이틀(TitleScene3D)과 게임 스테이지(ChristmasGameplayLayer)가 이 같은 모델을 쓴다. 기간 판정은 부르는 쪽이 한다
// (lib/christmasSeason.js). 이 파일은 그림만 — 콜라이더·적 풀·Firebase·저장소와 무관하다.
//
// 드로콜: 덩어리마다 합친 지오메트리 1개(정점 색 + 정점 발광) = 툰 몸 1 + 외곽선 헐 1.
//   트리+선물 2, 별 1(외곽선 없음), 눈사람 2, 별 후광 스프라이트 1 = 세트당 6.
// 2026-12-02 Terry "트리의 별은 테두리없이 빛난다": 별만 외곽선 헐을 없애고, 조명과 무관한 밝은 금색(MeshBasic,
//   톤매핑·안개 제외, 가운데가 거의 흰 금색 → 끝으로 진한 금색)으로 칠한 뒤 부드러운 후광 스프라이트로 빛나게 한다.
//   블룸 후처리는 쓰지 않는다(A24 폰 비용).
// 재질은 산타 좀비와 같은 정점색·정점발광 툰 재질(getSantaToonMaterial)과 공용 외곽선 재질을 그대로 쓴다(새 셰이더 없음).
//
// 위에서 내려다보는 게임 카메라에서도 읽히게(Terry "게임화면은 내려다 보기 때문에"):
//  - 트리는 8각 원뿔 4단. 장식 공은 각 단 아랫단 테두리 밖으로 튀어나와 위에서도 보이고, 전구는 원뿔 면 위에 박혀 있다.
//  - 별은 카메라 쪽으로 기울여(STAR_TILT) 위에서도 옆에서도 별 모양으로 보인다 + 노란 후광(테두리 없음).
//  - 눈사람은 빨간 산타 모자·흰 방울·빨강/초록 목도리·주황 당근 코가 위에서 보인다.
//  - 선물은 뚜껑 위 리본 십자 + 나비 리본.
// 모델 단위: 트리 높이 약 2.4(별 끝), 눈사람 약 1.7. 원점 = 트리 바닥 중심. +Z = 카메라 쪽(정면).
// 지오메트리는 앱 수명 동안 공유 캐시다(같은 세트가 타이틀↔스테이지를 오가므로 언마운트 때 버리지 않는다).
import { useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { getCachedChamferedBoxGeo, getSharedOutlineMat, inflateScale } from '../lib/toon.js'
import { getSantaToonMaterial } from './SantaZombieMeshes.jsx'
import { backgroundOutline } from '../lib/backgroundOutline.js'

const disableRaycast = () => null

export const CHRISTMAS_DECOR_COLORS = Object.freeze({
  trunk: 0x6b4423,
  pine: 0x2e8b46,
  pineDark: 0x226f39,
  star: 0xffc21a,
  red: 0xd8282e,
  gold: 0xf2c53d,
  blue: 0x3b7fe0,
  silver: 0xe8eef6,
  pink: 0xff6fae,
  bulbWarm: 0xffe27a,
  bulbRed: 0xff5a4a,
  bulbGreen: 0x7dff8a,
  bulbBlue: 0x8ac8ff,
  snow: 0xf7fbff,
  snowShade: 0xe2ecf7,
  coal: 0x1b1b22,
  carrot: 0xff7a1a,
  scarfRed: 0xd8282e,
  scarfGreen: 0x2f8f4a,
  hatFur: 0xfbfbf6,
  stick: 0x5a3a1e,
  giftRed: 0xd8282e,
  giftGreen: 0x2f8f4a,
  giftBlue: 0x2f66b8,
  giftPurple: 0x8a4fd6,
  ribbonGold: 0xf2c53d,
  ribbonWhite: 0xfbf6ea,
  halo: 0xffd65a,
})
const C = CHRISTMAS_DECOR_COLORS

// 행: { shape, size, pos, rot?, color, glow?, outline? }
//  box  size [w,h,d] (모서리 깎은 상자) · ball size r · cone size [r,h] (8각) · cyl size [r,h] · star size [R, r, depth]
const row = (shape, size, pos, color, glow = 0.08, outline = 1.06, rot = null) => ({ shape, size, pos, rot, color, glow, outline })

// ── 트리 ─────────────────────────────────────────────────────────────────────
const TREE_TIERS = [
  // [바닥 y, 반지름, 높이, 색, 장식 공 수, 전구 수]
  [0.28, 0.82, 0.78, C.pine, 8, 7],
  [0.72, 0.66, 0.68, C.pineDark, 7, 6],
  [1.1, 0.5, 0.6, C.pine, 6, 5],
  [1.44, 0.33, 0.52, C.pineDark, 4, 3],
]
const ORNAMENT_COLORS = [C.red, C.gold, C.blue, C.silver, C.pink]
const BULB_COLORS = [C.bulbWarm, C.bulbRed, C.bulbGreen, C.bulbBlue]
export const CHRISTMAS_TREE_TOP_Y = TREE_TIERS[3][0] + TREE_TIERS[3][2]

function treeRows() {
  const rows = [row('cyl', [0.13, 0.32], [0, 0.16, 0], C.trunk, 0.06, 1.08)]
  TREE_TIERS.forEach(([baseY, r, h, color, ornaments, bulbs], tier) => {
    rows.push(row('cone', [r, h], [0, baseY + h / 2, 0], color, 0.07, 1.06))
    // 장식 공: 아랫단 테두리(8각 모서리 바로 바깥), 단마다 반 칸씩 돌려 위에서 겹치지 않는다.
    for (let i = 0; i < ornaments; i += 1) {
      const a = (i / ornaments) * Math.PI * 2 + tier * 0.4
      const rr = r * 0.9
      rows.push(row('ball', 0.075, [Math.sin(a) * rr, baseY + 0.07, Math.cos(a) * rr], ORNAMENT_COLORS[(i + tier) % ORNAMENT_COLORS.length], 0.35, 1.0))
    }
    // 전구: 원뿔 면 중간 높이(그 높이의 반지름 = r × (1 − t)), 면 위로 살짝 나온다.
    for (let i = 0; i < bulbs; i += 1) {
      const a = (i / bulbs) * Math.PI * 2 + tier * 1.1 + 0.3
      const t = 0.42 + (i % 2) * 0.16
      const rr = r * (1 - t) + 0.03
      rows.push(row('ball', 0.045, [Math.sin(a) * rr, baseY + h * t, Math.cos(a) * rr], BULB_COLORS[(i + tier) % BULB_COLORS.length], 1.0, 1.0))
    }
  })
  return rows
}

// ── 선물 4개(트리 발밑, 앞쪽 반원) ─────────────────────────────────────────────
const GIFTS = [
  // [x, z, 회전y, w, h, d, 상자색, 리본색]
  [-0.62, 0.66, 0.35, 0.42, 0.36, 0.42, C.giftRed, C.ribbonGold],
  [0.08, 0.92, -0.2, 0.34, 0.28, 0.34, C.giftBlue, C.ribbonWhite],
  [0.7, 0.58, -0.45, 0.5, 0.26, 0.36, C.giftGreen, C.giftRed],
  [-0.22, 0.98, 0.7, 0.24, 0.22, 0.24, C.giftPurple, C.ribbonGold],
]

const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _v = new THREE.Vector3()

function giftRows() {
  const rows = []
  for (const [x, z, ry, w, h, d, color, ribbon] of GIFTS) {
    rows.push(row('box', [w, h, d], [x, h / 2, z], color, 0.1, 1.07, [0, ry, 0]))
    // 리본 십자(가로·세로 띠가 뚜껑 위에서 교차)
    rows.push(row('box', [w + 0.02, h + 0.02, 0.07], [x, h / 2, z], ribbon, 0.18, 1.0, [0, ry, 0]))
    rows.push(row('box', [0.07, h + 0.02, d + 0.02], [x, h / 2, z], ribbon, 0.18, 1.0, [0, ry, 0]))
    // 나비 리본: 뚜껑 위 두 고리
    for (const side of [-1, 1]) {
      _e.set(0, ry, 0); _q.setFromEuler(_e)
      _v.set(side * 0.06, 0, 0).applyQuaternion(_q)
      rows.push(row('box', [0.11, 0.07, 0.06], [x + _v.x, h + 0.04, z + _v.z], ribbon, 0.2, 1.0, [0, ry, side * 0.5]))
    }
  }
  return rows
}

// ── 별(꼭대기, 큰 금색 5각 별) ────────────────────────────────────────────────
export const CHRISTMAS_STAR_RADIUS = 0.4
const STAR_ROWS = [row('star', [CHRISTMAS_STAR_RADIUS, CHRISTMAS_STAR_RADIUS * 0.45, 0.1], [0, 0, 0], C.star, 0.95, 1.08)]
export const CHRISTMAS_STAR_CORE_COLOR = 0xfff4c2
// 별을 카메라 쪽으로 눕힌다(라디안, 음수 = 윗부분이 카메라 쪽 +Z로 기운다). 위에서도 옆에서도 별 모양이 읽힌다.
export const STAR_TILT = -0.55

// ── 눈사람(크리스마스 3단: 큰 아래 · 중간 · 작은 머리) ──────────────────────────
function snowmanRows() {
  const rows = [
    row('ball', 0.4, [0, 0.36, 0], C.snow, 0.12, 1.05),
    row('ball', 0.3, [0, 0.9, 0], C.snow, 0.12, 1.05),
    row('ball', 0.22, [0, 1.32, 0], C.snow, 0.12, 1.06),
    // 석탄 눈·단추
    row('box', [0.055, 0.055, 0.04], [-0.075, 1.37, 0.2], C.coal, 0.02, 1.0),
    row('box', [0.055, 0.055, 0.04], [0.075, 1.37, 0.2], C.coal, 0.02, 1.0),
    row('box', [0.06, 0.06, 0.05], [0, 1.0, 0.28], C.coal, 0.02, 1.0),
    row('box', [0.06, 0.06, 0.05], [0, 0.88, 0.3], C.coal, 0.02, 1.0),
    row('box', [0.07, 0.07, 0.05], [0, 0.52, 0.38], C.coal, 0.02, 1.0),
    // 당근 코(앞으로 뾰족)
    row('cone', [0.05, 0.24], [0, 1.31, 0.32], C.carrot, 0.2, 1.04, [Math.PI / 2, 0, 0]),
    // 목도리: 빨간 고리 + 초록 늘어진 끝
    row('cyl', [0.25, 0.09], [0, 1.13, 0], C.scarfRed, 0.12, 1.04),
    row('box', [0.1, 0.3, 0.06], [0.13, 0.98, 0.21], C.scarfGreen, 0.12, 1.04, [0.15, 0, 0.12]),
    row('box', [0.1, 0.05, 0.065], [0.13, 0.9, 0.225], C.scarfRed, 0.12, 1.0, [0.15, 0, 0.12]),
    // 나뭇가지 팔(살짝 위로) + 손가락 가지
    row('box', [0.5, 0.045, 0.045], [-0.47, 1.0, 0], C.stick, 0.05, 1.04, [0, 0, -0.45]),
    row('box', [0.5, 0.045, 0.045], [0.47, 1.0, 0], C.stick, 0.05, 1.04, [0, 0, 0.45]),
    row('box', [0.16, 0.035, 0.035], [-0.7, 1.16, 0], C.stick, 0.05, 1.0, [0, 0, -1.2]),
    row('box', [0.16, 0.035, 0.035], [0.7, 1.16, 0], C.stick, 0.05, 1.0, [0, 0, 1.2]),
    // 산타 모자: 흰 털 띠 + 빨간 원뿔(살짝 기울어짐) + 흰 방울
    row('cyl', [0.21, 0.08], [0, 1.5, 0], C.hatFur, 0.14, 1.05),
    row('cone', [0.19, 0.4], [0.04, 1.72, -0.02], C.red, 0.12, 1.05, [-0.2, 0, -0.25]),
    row('ball', 0.07, [0.13, 1.9, -0.07], C.hatFur, 0.16, 1.05),
  ]
  // 웃는 입: 석탄 5개
  for (let i = 0; i < 5; i += 1) {
    const a = ((i - 2) / 2) * 0.55
    rows.push(row('box', [0.035, 0.035, 0.03], [Math.sin(a) * 0.1, 1.25 + (1 - Math.cos(a)) * 0.1, 0.205 - Math.abs(a) * 0.02], C.coal, 0.02, 1.0))
  }
  return rows
}

// ── 지오메트리 ────────────────────────────────────────────────────────────────
function starShape(outer, inner) {
  const shape = new THREE.Shape()
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2
    const rr = i % 2 === 0 ? outer : inner
    const x = Math.sin(a) * rr
    const y = Math.cos(a) * rr
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  shape.closePath()
  return shape
}

function shapeGeometry({ shape, size }) {
  let g
  if (shape === 'box') g = getCachedChamferedBoxGeo(size[0], size[1], size[2], 1).clone()
  else if (shape === 'ball') g = new THREE.IcosahedronGeometry(size, 1)
  else if (shape === 'cone') g = new THREE.ConeGeometry(size[0], size[1], 8, 1)
  else if (shape === 'cyl') g = new THREE.CylinderGeometry(size[0], size[0], size[1], 10, 1)
  else if (shape === 'star') {
    g = new THREE.ExtrudeGeometry(starShape(size[0], size[1]), { depth: size[2], bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 1 })
    g.translate(0, 0, -size[2] / 2)
  } else throw new Error(`unknown christmas decor shape ${shape}`)
  const flat = g.index ? g.toNonIndexed() : g
  if (flat !== g) g.dispose()
  flat.deleteAttribute('uv')
  if (flat.getAttribute('uv1')) flat.deleteAttribute('uv1')
  if (!flat.getAttribute('normal')) flat.computeVertexNormals()
  return flat
}

const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()
const _c = new THREE.Color()

// 행 목록 → 몸(위치·법선·색·aGlow) 1개 + 외곽선 헐(위치만) 1개.
// background(게임 스테이지 세트, 2026-12-10 Terry 「배경 외곽선 30% 얇게 + 로자리보다 굵지 않게」): 헐을 비율(inflateScale)로 키우면
// 큰 트리 선이 두꺼워진다 → 축마다 절대 두께로 민다(예전 두께의 0.7배, 로자리 선 상한; placeScale = 세트 배율). 타이틀은 그대로.
const _hullSize = new THREE.Vector3()
function backgroundHullScale(hull, os, placeScale) {
  hull.computeBoundingBox()
  hull.boundingBox.getSize(_hullSize)
  const axis = (size) => {
    const half = size / 2
    return half > 1e-6 ? 1 + backgroundOutline(half * (os - 1), placeScale) / half : 1
  }
  return _s.set(axis(_hullSize.x), axis(_hullSize.y), axis(_hullSize.z))
}
export function buildChristmasDecorGeometry(rows, { background = false, placeScale = 1 } = {}) {
  const bodies = []
  const hulls = []
  for (const r of rows) {
    _e.set(r.rot?.[0] ?? 0, r.rot?.[1] ?? 0, r.rot?.[2] ?? 0, 'XYZ')
    _q.setFromEuler(_e)
    _p.set(r.pos[0], r.pos[1], r.pos[2])
    const body = shapeGeometry(r)
    _m.compose(_p, _q, _s.set(1, 1, 1))
    body.applyMatrix4(_m)
    const count = body.attributes.position.count
    const colors = new Float32Array(count * 3)
    const glow = new Float32Array(count)
    _c.setHex(r.color)
    for (let i = 0; i < count; i += 1) {
      colors[i * 3] = _c.r; colors[i * 3 + 1] = _c.g; colors[i * 3 + 2] = _c.b
      glow[i] = r.glow
    }
    body.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    body.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1))
    bodies.push(body)

    const hull = shapeGeometry(r)
    hull.deleteAttribute('normal')
    const os = inflateScale(r.outline)
    _m.compose(_p, _q, background ? backgroundHullScale(hull, os, placeScale) : _s.set(os, os, os))
    hull.applyMatrix4(_m)
    hulls.push(hull)
  }
  const body = mergeGeometries(bodies, false)
  const outline = mergeGeometries(hulls, false)
  bodies.forEach((g) => g.dispose())
  hulls.forEach((g) => g.dispose())
  body.computeBoundingSphere()
  outline.computeBoundingSphere()
  return { body, outline, rowCount: rows.length }
}

// 별: 몸 지오메트리만(외곽선 헐 없음). 정점 색은 가운데(밝은 금백색) → 끝(진한 금색) 그라데이션이라 조명 없이도 빛나 보인다.
const _core = new THREE.Color()
export function buildChristmasStarGeometry() {
  const r = STAR_ROWS[0]
  const body = shapeGeometry(r)
  const pos = body.attributes.position
  const nrm = body.attributes.normal
  const count = pos.count
  const colors = new Float32Array(count * 3)
  _core.setHex(CHRISTMAS_STAR_CORE_COLOR)
  const tip = new THREE.Color(r.color)
  for (let i = 0; i < count; i += 1) {
    const t = Math.min(1, Math.hypot(pos.getX(i), pos.getY(i)) / r.size[0])
    _c.copy(_core).lerp(tip, Math.pow(t, 0.8))
    // 옆면(베벨·두께)은 조금 진하게 — 테두리선이 아니라 입체감만.
    if (Math.abs(nrm.getZ(i)) < 0.5) _c.multiplyScalar(0.88)
    colors[i * 3] = _c.r; colors[i * 3 + 1] = _c.g; colors[i * 3 + 2] = _c.b
  }
  body.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  body.deleteAttribute('normal')
  body.computeBoundingSphere()
  return { body, outline: null, rowCount: 1 }
}

let _starMat = null
export function getChristmasStarMaterial() {
  if (!_starMat) _starMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false })
  return _starMat
}

// 모듈 단위 캐시(타이틀·스테이지가 같은 지오메트리를 공유한다. 앱이 살아 있는 동안 한 번만 만든다).
// background = 스테이지용 얇은 외곽선 판(배율마다 하나, 별 몸은 공유).
let _cache = null
const _backgroundCache = new Map()
export function getChristmasDecorGeometries({ background = false, placeScale = 1 } = {}) {
  if (!_cache) {
    _cache = {
      treeAndGifts: buildChristmasDecorGeometry([...treeRows(), ...giftRows()]),
      star: buildChristmasStarGeometry(),
      snowman: buildChristmasDecorGeometry(snowmanRows()),
    }
  }
  if (!background) return _cache
  let geos = _backgroundCache.get(placeScale)
  if (!geos) {
    const opts = { background: true, placeScale }
    geos = {
      treeAndGifts: buildChristmasDecorGeometry([...treeRows(), ...giftRows()], opts),
      star: _cache.star,
      snowman: buildChristmasDecorGeometry(snowmanRows(), opts),
    }
    _backgroundCache.set(placeScale, geos)
  }
  return geos
}

function DecorPart({ name, geometry }) {
  return (
    <>
      <mesh name={`${name}-outline`} renderOrder={1} geometry={geometry.outline} material={getSharedOutlineMat()} raycast={disableRaycast} />
      <mesh name={`${name}-body`} renderOrder={2} geometry={geometry.body} material={getSantaToonMaterial()} castShadow raycast={disableRaycast} />
    </>
  )
}

// 별 후광: 부드러운 원형 그라데이션(64px 캔버스) 한 장을 늘 카메라를 보는 스프라이트로. 드로콜 1회.
// 덧셈 합성은 투명 캔버스(타이틀은 뒤 2D 배경이 비친다) 위에서 회색 원판이 되므로 보통 합성 + 알파로 그린다.
let _haloMat = null
function getStarHaloMaterial() {
  if (_haloMat) return _haloMat
  let map = null
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    const ctx = canvas.getContext?.('2d')
    if (ctx) {
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
      g.addColorStop(0, 'rgba(255, 246, 200, 0.95)')
      g.addColorStop(0.22, 'rgba(255, 228, 120, 0.7)')
      g.addColorStop(0.55, 'rgba(255, 206, 70, 0.28)')
      g.addColorStop(1, 'rgba(255, 196, 50, 0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 64, 64)
      map = new THREE.CanvasTexture(canvas)
      map.colorSpace = THREE.SRGBColorSpace
    }
  }
  _haloMat = new THREE.SpriteMaterial({ map, color: map ? 0xffffff : C.halo, transparent: true, opacity: map ? 1 : 0.3, depthWrite: false, toneMapped: false, fog: false })
  return _haloMat
}

export const CHRISTMAS_STAR_HALO_SIZE = 1.9
function StarHalo({ animate }) {
  const ref = useRef(null)
  useFrame(({ clock }) => {
    if (!animate || !ref.current) return
    ref.current.scale.setScalar(CHRISTMAS_STAR_HALO_SIZE * (1 + Math.sin(clock.elapsedTime * 2.2) * 0.08))
  })
  return <sprite ref={ref} name="christmas-star-halo" renderOrder={0} scale={CHRISTMAS_STAR_HALO_SIZE} material={getStarHaloMaterial()} raycast={disableRaycast} />
}

// 트리(+선물·별)와 눈사람을 각자 원하는 자리에 둘 수 있게 나눠 내보낸다.
export function ChristmasTree({ position = [0, 0, 0], rotationY = 0, scale = 1, animate = true, background = false }) {
  const geos = getChristmasDecorGeometries({ background, placeScale: scale })
  return (
    <group name="christmas-tree" position={position} rotation={[0, rotationY, 0]} scale={scale}>
      <DecorPart name="christmas-tree" geometry={geos.treeAndGifts} />
      <group position={[0, CHRISTMAS_TREE_TOP_Y + CHRISTMAS_STAR_RADIUS * 0.72, 0]} rotation={[STAR_TILT, 0, 0]}>
        <mesh name="christmas-star-body" renderOrder={2} geometry={geos.star.body} material={getChristmasStarMaterial()} raycast={disableRaycast} />
        <StarHalo animate={animate} />
      </group>
    </group>
  )
}

export function ChristmasSnowman({ position = [0, 0, 0], rotationY = 0, scale = 1, background = false }) {
  const geos = getChristmasDecorGeometries({ background, placeScale: scale })
  return (
    <group name="christmas-snowman" position={position} rotation={[0, rotationY, 0]} scale={scale}>
      <DecorPart name="christmas-snowman" geometry={geos.snowman} />
    </group>
  )
}

// 스테이지용 한 세트: 트리 중심 (x,z), 눈사람은 트리 기준 snowman = [dx, dz](모델 단위 — scale을 곱한다). 배경이라 얇은 외곽선.
export function ChristmasDecorSet({ x, z, snowman = [-1.75, 0.45], scale = 1, animate = true }) {
  const sx = x + snowman[0] * scale
  const sz = z + snowman[1] * scale
  return (
    <group name="christmas-decor-set">
      <ChristmasTree position={[x, 0, z]} scale={scale} animate={animate} background />
      <ChristmasSnowman position={[sx, 0, sz]} rotationY={snowman[0] < 0 ? 0.25 : 0} scale={scale} background />
    </group>
  )
}
