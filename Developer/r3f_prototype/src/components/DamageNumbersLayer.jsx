// 모든 데미지 숫자를 한 곳에서 풀링·렌더·정리한다.
// 성능(2026-12-18): 숫자 0~9 × 3색을 판 시작 때 한 장에 한 번만 그려 두고(아틀라스), 화면의 모든 숫자를 InstancedMesh 하나로 그린다.
// 예전에는 맞을 때마다 캔버스를 다시 그려 텍스처를 올리고 숫자마다 드로콜을 썼다(동시 28개 = 텍스처 28장·드로콜 28번).
// 이제 맞을 때 텍스처 업로드 0, 드로콜은 전부 합쳐 1, 셰이더는 타격 그림(BurstVfxLayer)의 as-is 스프라이트 프로그램을 그대로 쓴다.

import { useEffect, useLayoutEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import {
  subscribeDamageNumber,
  pickDamageNumberSlot,
  computeDamageNumberFrame,
  formatDamageAmount,
  damageNumberJitter,
  shouldRenderDamageNumber,
  writeDamageDigits,
  DAMAGE_NUMBER_ATLAS_COLORS,
  DAMAGE_NUMBER_COLORS,
  DAMAGE_NUMBER_LIFE_MS,
  MAX_DAMAGE_DIGITS,
} from '../lib/damageNumbers.js'
import { pushOffRosari } from '../lib/rosariClearZone.js'
import { markInstanceUpload } from '../lib/templateInstanceLayer.js'
import { createVfxSpriteMaterial } from '../lib/vfxShaders.js'

// 동시 표시 상한(과제 요구: 24~32). 초과 시 pickDamageNumberSlot이 가장 오래된 것을 재활용.
const POOL_SIZE = 28
const CELL_W = 40
const CELL_H = 48
const FONT_PX = 35
// "아주 작게"(Terry): 글자 칸의 월드 높이. 로자리 얼굴보다 작다. 크게 키우지 말 것 — 또렷함은 굵은 글자·진한 테두리·늦은 사라짐으로 낸다.
const NUMBER_WORLD_H = 0.28
const CELL_WORLD_W = NUMBER_WORLD_H * (CELL_W / CELL_H)

// 숫자 한 장. 반환 advance = 글자 사이 간격(월드) — 기기 글꼴 폭에 맞춘다.
function createDigitAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = CELL_W * 10
  canvas.height = CELL_H * DAMAGE_NUMBER_ATLAS_COLORS.length
  const ctx = canvas.getContext('2d')
  let glyphW = FONT_PX * 0.62
  if (ctx?.strokeText) {
    ctx.font = `900 ${FONT_PX}px "Arial Black", Arial, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.miterLimit = 2
    // 카툰 외곽선: 어떤 배경에서도 읽히도록 진한 테두리 + 색 채움.
    ctx.strokeStyle = '#180e08'
    ctx.lineWidth = FONT_PX * 0.3
    glyphW = ctx.measureText('0').width
    DAMAGE_NUMBER_ATLAS_COLORS.forEach((color, row) => {
      ctx.fillStyle = color
      for (let d = 0; d < 10; d += 1) {
        const x = (d + 0.5) * CELL_W
        const y = (row + 0.5) * CELL_H + 1
        ctx.strokeText(String(d), x, y)
        ctx.fillText(String(d), x, y)
      }
    })
  }
  const texture = new THREE.CanvasTexture(canvas)
  // 화면 크기와 거의 1:1 — 밉맵을 만들면 작은 글자가 뭉개진다. 셰이더가 색을 변환 없이 그대로 내므로 색공간도 그대로 둔다.
  texture.generateMipmaps = false
  texture.minFilter = THREE.LinearFilter
  return { texture, advance: (glyphW + FONT_PX * 0.1) / CELL_H * NUMBER_WORLD_H }
}

export function createDamageNumberSystem() {
  const { texture, advance } = createDigitAtlas()
  const material = createVfxSpriteMaterial('codemanu_impact_white', { mode: 'asis' })
  material.uniforms.map.value = texture
  material.uniforms.grid.value.set(10, DAMAGE_NUMBER_ATLAS_COLORS.length)
  const geometry = new THREE.PlaneGeometry(1, 1)
  const cap = POOL_SIZE * MAX_DAMAGE_DIGITS
  const data = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4)
  data.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('iData', data)
  const mesh = new THREE.InstancedMesh(geometry, material, cap)
  mesh.name = 'damage-numbers'
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.count = 0
  mesh.renderOrder = 1000
  mesh.frustumCulled = false
  const slots = []
  for (let i = 0; i < POOL_SIZE; i += 1) {
    slots.push({ active: false, startMs: 0, life: 0, criticalScale: 1, x: 0, y0: 0, z: 0, digits: new Uint8Array(MAX_DAMAGE_DIGITS), n: 0 })
  }
  const matrix = mesh.instanceMatrix.array
  const clear = { x: 0, z: 0 }
  let drawn = false // 첫 프레임은 보이는 채로 두어 아틀라스가 판 시작 때 올라가게 한다.

  function emit(event, now) {
    const text = formatDamageAmount(event.amount)
    if (text === null) return
    const slot = slots[pickDamageNumberSlot(slots, now)]
    const jitter = damageNumberJitter()
    slot.n = writeDamageDigits(text, event.colorHex || (event.isCritical === true ? DAMAGE_NUMBER_COLORS.critical : DAMAGE_NUMBER_COLORS.enemy), slot.digits)
    slot.active = true
    slot.startMs = now
    slot.life = event.life ?? DAMAGE_NUMBER_LIFE_MS
    slot.criticalScale = event.isCritical === true ? 1.15 : 1
    slot.x = (event.x ?? 0) + jitter.x
    slot.y0 = event.y ?? 0.6
    slot.z = (event.z ?? 0) + jitter.z
  }

  function step(now) {
    let k = 0
    for (let i = 0; i < slots.length; i += 1) {
      const slot = slots[i]
      if (!slot.active) continue
      const f = computeDamageNumberFrame(slot, now)
      if (f.done) { slot.active = false; continue }
      // 로자리가 움직여 다가와도 매 프레임 비켜 선다(얼굴을 덮지 않는다).
      pushOffRosari(clear, slot.x, f.y, slot.z, slot.n * advance * 0.5 * f.scale, NUMBER_WORLD_H * 0.42)
      const gap = advance * f.scale
      for (let d = 0; d < slot.n; d += 1) {
        const o = k * 16
        matrix.fill(0, o, o + 16)
        matrix[o] = CELL_WORLD_W * f.scale; matrix[o + 5] = NUMBER_WORLD_H * f.scale; matrix[o + 10] = 1
        // 카메라는 좌우로 돌지 않으므로 월드 +x = 화면 오른쪽(rosariClearZone과 같은 전제).
        matrix[o + 12] = clear.x + (d - (slot.n - 1) / 2) * gap; matrix[o + 13] = f.y; matrix[o + 14] = clear.z; matrix[o + 15] = 1
        data.array[k * 4 + 1] = f.opacity
        data.array[k * 4 + 2] = slot.digits[d]
        k += 1
      }
    }
    if (k > 0) {
      markInstanceUpload(mesh.instanceMatrix, k, 16)
      markInstanceUpload(data, k, 4)
    }
    mesh.count = k
    mesh.visible = k > 0 || !drawn
    drawn = true
  }

  function reset() {
    for (const slot of slots) { slot.active = false; slot.criticalScale = 1 }
    mesh.count = 0
  }
  function dispose() {
    texture.dispose(); material.dispose(); geometry.dispose(); mesh.dispose()
  }
  return { mesh, slots, emit, step, reset, dispose }
}

export default function DamageNumbersLayer({ resetKey }) {
  const system = useMemo(() => createDamageNumberSystem(), [])
  useEffect(() => () => system.dispose(), [system])

  // 게임 재시작 시 잔여 숫자 클리어. layout effect라 이전 run의 숫자가
  // 다음 paint에 잠깐 남지 않는다.
  useLayoutEffect(() => { system.reset() }, [resetKey, system])

  useEffect(() => subscribeDamageNumber((event) => {
    if (shouldRenderDamageNumber(event)) system.emit(event, performance.now())
  }), [system])

  useFrame(() => system.step(performance.now()))

  return <primitive object={system.mesh} />
}
