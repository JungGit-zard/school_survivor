// Stage 8 시장 좀비 「모습 묶음」(look set) 지오메트리. 2026-12-05, threemini. three만 의존(React 없음).
//
// 문제: E113 장보기 손님은 모습 12가지가 필요하다(같은 모습 10마리 상한). 기존 Mini 좀비처럼 모습마다 메시 세트를 따로
// 만들면 모습 하나 = 파트 6 × (몸 + 외곽선) = 12 드로콜이라 12가지면 144 드로콜이 된다.
// 해법: 한 종의 모든 모습을 파트마다 지오메트리 하나에 합친다(드로콜은 스7 종 하나와 같은 12).
//   - 조각(piece) = Kenney 몸 파트 하나(몸 번호별) 또는 소품 하나. 조각마다 정점 속성 aLookBit(0 = 모든 모습, k = k번째 비트).
//     인스턴스 속성 aLookMask(비트 묶음)에 그 비트가 없으면 정점 셰이더가 정점을 원점으로 접어 삼각형이 사라진다(그려지는 픽셀 0).
//   - 색 = 정점 속성 aLookChan(색 채널 1~8). 인스턴스 속성 aLookSlotsA/B(채널별 팔레트 칸 번호, −1 = 원래 색)로 UV를 그 칸으로 옮긴다.
//     텍스처·재질은 여전히 Mini 좀비 공용 아틀라스 1장이다(새 칸 없음).
// 모습은 풀이 정한다: enemyEntityPool이 스폰 때 pool.look[i]를 "살아 있는 수가 가장 적은 모습"으로 준다(lib/zombieLooks.js 개수표).
// 특수 좀비(E114~E119)도 같은 경로(모습 1개)로 그린다 — 조건부 조각(떨이 표식·군밤 한 줌)을 같은 비트로 켜고 끈다.
//
// 입력 표: lib/marketZombieVisuals.js의 lookSet. 조각 정의
//   { id, body, part, chan }                       Kenney 몸 파트. chan = { 칸 열쇠: 채널 이름 } ('skin' = 그 몸의 피부 칸, 'eye'·'mouth' 슬롯, 'r{행}c{열}')
//   { id, prop, part, anchor, offset, rotation, scale, chan } 소품(파트에 합친다). chan(문자열) = 소품 전체를 그 채널로.
//   { id, prop, loose: true, anchor: 'root', offset, scale, hook }  따로 그리는 소품(몸 바닥 기준, 마스크 없음 — hook으로 숨긴다).
//   flag: 'sale' | 'warn'   모습과 무관하게 실행 중 조건으로 켜지는 조각(떨이 손님 표식 · 예고·공격 중 손에 든 것)
//   hideOn: 'sale'          그 조건이면 숨기는 조각(떨이 손님은 손에 든 장바구니 대신 전단을 치켜든다)
// 모습: { show: [조각 id], slots: { 채널 이름: 팔레트 슬롯 }, face, pose }
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { MINI_ARM_REST_TILT, MINI_CODE_PROPS, MINI_HEAD_ANCHORS, MINI_OUTLINE_THICKNESS, MINI_ROOT_ANCHORS, miniPartAnchor } from './miniZombieGeometry.js'
import { MINI_PALETTE_SLOT_INDEX, MINI_PART_KEYS, miniPaletteKeyAt } from './miniZombieRoster.js'
import { marketZombiePropGeometry } from './marketZombieProps.js'

export const MARKET_LOOK_CHANNELS = Object.freeze(['skin', 'top', 'bottom', 'hair', 'hat', 'item', 'shoe', 'accent'])
const CHANNEL_INDEX = Object.freeze(Object.fromEntries(MARKET_LOOK_CHANNELS.map((name, i) => [name, i + 1])))
// float 가수부(24비트) 안에서 정확한 비트 수. 비트 0은 '항상'이라 1~23을 쓴다.
export const MARKET_LOOK_MAX_BITS = 23

function armSign(key) { return key === 'armL' ? 1 : -1 }
const ARM_REST = { armL: new THREE.Matrix4().makeRotationZ(-armSign('armL') * MINI_ARM_REST_TILT), armR: new THREE.Matrix4().makeRotationZ(-armSign('armR') * MINI_ARM_REST_TILT) }

function propSource(raw, name) {
  const fromGlb = raw.props?.[name]
  if (fromGlb) return fromGlb.clone()
  const code = MINI_CODE_PROPS[name]
  if (code) return code()
  return marketZombiePropGeometry(name)
}

// 조각 지오메트리를 공통 꼴로: non-indexed, 속성 position · uv · aLookBit · aLookChan.
function normalise(geometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  const n = g.attributes.position.count
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2))
  const chan = g.attributes.lookChan ? Float32Array.from(g.attributes.lookChan.array) : new Float32Array(n)
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'uv') g.deleteAttribute(name)
  g.setAttribute('aLookChan', new THREE.BufferAttribute(chan, 1))
  g.setAttribute('aLookBit', new THREE.BufferAttribute(new Float32Array(n), 1))
  return g
}
function fill(g, name, value) { g.attributes[name].array.fill(value); return g }

function resolveCellChan(piece, skinCell) {
  const map = {}
  for (const [cell, chanName] of Object.entries(piece.chan ?? {})) {
    const channel = CHANNEL_INDEX[chanName]
    if (!channel) throw new Error(`market look: unknown channel ${chanName} (${piece.id})`)
    map[cell === 'skin' ? skinCell : cell] = channel
  }
  return map
}

function anchorFor(partKey, anchor, anchorGeometry, pivot) {
  if (partKey === 'head' && MINI_HEAD_ANCHORS[anchor]) return [...MINI_HEAD_ANCHORS[anchor]]
  if (partKey === 'torso' && anchor === 'back') { anchorGeometry.computeBoundingBox(); const b = anchorGeometry.boundingBox; return [0, (b.min.y + b.max.y) / 2, b.min.z] }
  return miniPartAnchor(partKey, anchor, anchorGeometry, pivot, 'rest')
}

function placeProp(geometry, spec, at) {
  const rotation = spec.rotation ?? [0, 0, 0]
  const offset = spec.offset ?? [0, 0, 0]
  const s = spec.scale ?? 1
  const scale = Array.isArray(s) ? s : [s, s, s]
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(at[0] + offset[0], at[1] + offset[1], at[2] + offset[2]),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rotation[0], rotation[1], rotation[2])),
    new THREE.Vector3(...scale),
  )
  return geometry.applyMatrix4(m)
}

/** 조각 → 비트 번호. 모든 모습에 있고 조건이 없는 조각은 0(항상). */
export function marketLookBits(lookSet) {
  const looks = lookSet.looks
  const bits = {}
  let next = 1
  for (const piece of lookSet.pieces) {
    if (piece.loose) continue
    const universal = !piece.flag && !piece.hideOn && looks.every((look) => look.show.includes(piece.id))
    if (universal) { bits[piece.id] = 0; continue }
    if (next > MARKET_LOOK_MAX_BITS) throw new Error(`market look: more than ${MARKET_LOOK_MAX_BITS} masked pieces`)
    bits[piece.id] = next
    next += 1
  }
  return bits
}
const bitValue = (bit) => (bit > 0 ? 2 ** (bit - 1) : 0)

/** 모습 하나의 인스턴스 값: mask(정수), slotsA/slotsB(Float32Array 4 — 채널별 팔레트 슬롯 번호, −1 = 그대로). */
function lookInstanceValues(lookSet, bits, look) {
  let mask = 0
  for (const id of look.show) {
    if (!(id in bits)) throw new Error(`market look: piece ${id} not defined`)
    mask += bitValue(bits[id])
  }
  const slots = new Float32Array(8).fill(-1)
  for (const [chanName, slot] of Object.entries(look.slots ?? {})) {
    const channel = CHANNEL_INDEX[chanName]
    if (!channel) throw new Error(`market look: unknown channel ${chanName}`)
    const index = MINI_PALETTE_SLOT_INDEX[slot]
    if (index === undefined) throw new Error(`market look: palette slot ${slot} missing`)
    slots[channel - 1] = index
  }
  return { mask, slotsA: slots.slice(0, 4), slotsB: slots.slice(4, 8), face: look.face ?? 0, pose: look.pose ?? null }
}

/**
 * @param raw      readMiniZombieScene() 결과
 * @param lookSet  marketZombieVisuals의 lookSet
 * @param outline  (geometry, thickness) => outlineGeometry
 * @returns { parts: [{ key, parentIsTorso, pivot, geometry, outlineGeometry }], loose: [loose 항목 — MiniZombieLayer 규약],
 *            looks: [{ mask, slotsA, slotsB, face, pose }], flagBits: { sale, warn }, hideBits: { sale }, bits }
 */
export function buildMarketLookSet(raw, lookSet, outline) {
  const bits = marketLookBits(lookSet)
  const pieces = lookSet.pieces
  const bodyPieces = pieces.filter((p) => p.body)
  if (bodyPieces.length === 0) throw new Error('market look: no body pieces')
  for (const p of bodyPieces) if (!raw?.bodies?.[p.body]) throw new Error(`market look: body ${p.body} missing from GLB`)
  const torsoBody = (bodyPieces.find((p) => p.part === 'torso') ?? bodyPieces[0]).body
  const torsoPivot = raw.bodies[torsoBody].parts.torso.pivot
  const parts = []
  for (const key of MINI_PART_KEYS) {
    const mine = bodyPieces.filter((p) => p.part === key)
    if (mine.length === 0) continue
    const anchorSource = raw.bodies[mine[0].body].parts[key]
    const pivot = anchorSource.pivot
    // 닻 계산용(첫 몸 조각, 피벗 기준·팔은 쉬는 자세)
    const anchorGeometry = anchorSource.geometry.clone().translate(-pivot[0], -pivot[1], -pivot[2])
    const list = []
    for (const p of mine) {
      const body = raw.bodies[p.body]
      const source = body.parts[key]
      const g = normalise(source.geometry.clone())
      g.translate(-source.pivot[0], -source.pivot[1], -source.pivot[2])
      // 칸 → 채널(정점마다)
      const cellChan = resolveCellChan(p, body.skinCell)
      const uv = g.attributes.uv; const chan = g.attributes.aLookChan.array
      for (let i = 0; i < uv.count; i += 1) chan[i] = cellChan[miniPaletteKeyAt(uv.getX(i), uv.getY(i))] ?? 0
      fill(g, 'aLookBit', bits[p.id])
      if (ARM_REST[key]) g.applyMatrix4(ARM_REST[key])
      list.push(g)
    }
    for (const p of pieces.filter((q) => q.prop && !q.loose && q.part === key)) {
      const source = propSource(raw, p.prop)
      if (!source) throw new Error(`market look: prop ${p.prop} missing`)
      const g = normalise(source)
      placeProp(g, p, anchorFor(key, p.anchor, anchorGeometry, pivot))
      if (typeof p.chan === 'string') fill(g, 'aLookChan', CHANNEL_INDEX[p.chan])
      fill(g, 'aLookBit', bits[p.id])
      list.push(g)
    }
    const merged = list.length === 1 ? list[0] : mergeGeometries(list, false)
    merged.deleteAttribute('normal')
    merged.computeVertexNormals()
    merged.computeBoundingBox()
    merged.computeBoundingSphere()
    const parentIsTorso = anchorSource.parent === 'torso'
    const partPivot = parentIsTorso ? pivot.map((v, a) => v - torsoPivot[a]) : [...pivot]
    parts.push({ key, parentIsTorso, pivot: partPivot, geometry: merged, outlineGeometry: outline ? outline(merged, MINI_OUTLINE_THICKNESS[key]) : null })
  }
  const loose = pieces.filter((p) => p.loose).map((spec) => {
    const g = normalise(propSource(raw, spec.prop))
    if (spec.scale && !spec.worldSize) g.scale(spec.scale, spec.scale, spec.scale)
    g.deleteAttribute('aLookBit'); g.deleteAttribute('aLookChan')
    g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere()
    const size = g.boundingBox.getSize(new THREE.Vector3())
    return {
      prop: spec.prop,
      spec,
      geometry: g,
      outlineGeometry: outline ? outline(g, MINI_OUTLINE_THICKNESS.loose) : null,
      part: null,
      anchor: [...(MINI_ROOT_ANCHORS[spec.anchor] ?? MINI_ROOT_ANCHORS.root)],
      maxDimension: Math.max(size.x, size.y, size.z),
    }
  })
  const flagBits = { sale: 0, warn: 0 }
  const hideBits = { sale: 0 }
  for (const p of pieces) {
    if (p.loose) continue
    if (p.flag) flagBits[p.flag] = (flagBits[p.flag] ?? 0) + bitValue(bits[p.id])
    if (p.hideOn) hideBits[p.hideOn] = (hideBits[p.hideOn] ?? 0) + bitValue(bits[p.id])
  }
  const looks = lookSet.looks.map((look) => lookInstanceValues(lookSet, bits, look))
  return { parts, loose, looks, flagBits, hideBits, bits }
}

// 원본(raw)별 캐시: 표 열쇠(visualId)마다 한 번만 빌드한다(재시작·재진입 0 ms).
const _cache = new WeakMap()
export function getMarketLookSet(raw, visualId, lookSet, outline) {
  let byId = _cache.get(raw)
  if (!byId) { byId = new Map(); _cache.set(raw, byId) }
  if (!byId.has(visualId)) byId.set(visualId, buildMarketLookSet(raw, lookSet, outline))
  return byId.get(visualId)
}

/** 모습 묶음 하나의 정점당 삼각형 수(파트 합 — 숨긴 조각도 정점 셰이더는 돈다). */
export function marketLookSetTriangles(built) {
  let tris = 0
  for (const part of built.parts) tris += part.geometry.attributes.position.count / 3
  for (const item of built.loose) tris += item.geometry.attributes.position.count / 3
  return tris
}
/** 모습 하나가 실제로 그리는(접히지 않는) 몸 삼각형 수. */
export function marketLookVisibleTriangles(built, mask) {
  let tris = 0
  for (const part of built.parts) {
    const bit = part.geometry.attributes.aLookBit.array
    for (let v = 0; v < bit.length; v += 3) {
      const b = bit[v]
      if (b < 0.5 || Math.floor(mask / 2 ** (b - 1)) % 2 === 1) tris += 1
    }
  }
  return tris
}
