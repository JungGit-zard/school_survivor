import React, { useEffect, useLayoutEffect, useMemo } from 'react'
import * as THREE from 'three'
import { getStagePropDepthWritingToonMaterial, getStagePropOutlineMaterial, BACKGROUND_PROP_OUTLINE_PADDING, STAGE_PROP_OUTLINE_RENDER_ORDER, STAGE_PROP_SURFACE_RENDER_ORDER } from './StageObjects/propRendering.js'
import { buildStaticPropRunGeometry, createStaticPropRunMaterial } from '../lib/staticPropBake.js'

// 화이트 스포츠음료 콘셉트(2026-10-30 Terry 지시): 흰 몸체 + 오션 블루 띠/버튼.
// 브랜드 문구·로고 형상 없음, 병은 일반 음료 색만 사용한다.
// 2026-12-20 (AUDIT gap 16, approved visible change): the rest of the game's look — toon shading plus an
// inverted-hull background outline — and ONE merged solid + ONE merged hull (2 draw calls instead of 20 lit
// MeshStandardMaterial meshes). It shares the static prop bake materials (lib/staticPropBake.js), so it adds no
// shader program. Sold out only rewrites the vertex colours of the same geometry.

const VENDING_EMISSIVE = 0.08

// Glass was a 0.92 (sold out 0.7) see-through pane over the white body. Toon glass is opaque: it takes the
// colour that showed through.
function glassOver(glass, body, opacity) {
  return `#${new THREE.Color(glass).lerp(new THREE.Color(body), 1 - opacity).getHexString()}`
}

function vendingColors(soldOut) {
  const body = soldOut ? '#aeb8c2' : '#f4f8fb'
  return {
    body,
    glass: glassOver(soldOut ? '#9aa6b0' : '#dff3ff', body, soldOut ? 0.7 : 0.92),
    button: soldOut ? '#6b7280' : '#38b6ff',
    accent: soldOut ? '#7b8794' : '#1f7ad1',
    wave: soldOut ? '#a3adb7' : '#7fd0f5',
    tray: soldOut ? '#94a3b8' : '#1f7ad1',
  }
}

// Parts in machine space: box `size` or cylinder `cylinder` args, colour key or literal, outline only on the
// silhouette pieces (body, roof, side panel, dispense slot, feet) like the kitchen props.
export function getVendingMachineParts(soldOut = false) {
  const c = vendingColors(soldOut)
  const bottle = (x, color, cap = '#ffffff') => [
    { size: [0.11, 0.3, 0.04], position: [-0.17 + x, 1.25 + 0.22, 0.292 + 0.045], color },
    { size: [0.07, 0.08, 0.04], position: [-0.17 + x, 1.25 + 0.41, 0.292 + 0.045], color: cap },
  ]
  return [
    { name: 'body', size: [1.05, 2.04, 0.55], position: [0, 1.02, 0], color: c.body, outline: true },
    // 전면 상단 블루 헤더 띠 + 하단 물결 띠: 몸체 앞면(z=0.275)에 붙인 얇은 장식판
    { size: [0.98, 0.16, 0.02], position: [0, 1.92, 0.285], color: c.accent },
    // 물결 띠 윗부분이 헤더 띠와 겹친다 — 같은 앞면이면 번쩍여서 0.004 앞으로 뺀다
    { size: [0.98, 0.035, 0.02], position: [0, 1.83, 0.289], color: c.wave },
    { size: [0.98, 0.05, 0.02], position: [0, 0.64, 0.285], color: c.wave },
    { name: 'roof', size: [0.92, 0.1, 0.62], position: [0, 2.08, 0.02], color: c.accent, outline: true },
    { name: 'glass', size: [0.52, 1.05, 0.035], position: [-0.17, 1.25, 0.292], color: c.glass },
    ...bottle(-0.17, '#2f8fe0'),
    ...bottle(0, '#eaf6ff', '#1f7ad1'),
    ...bottle(0.17, '#69c3f0'),
    { size: [0.42, 0.12, 0.035], position: [-0.17, 1.25 - 0.4, 0.292 + 0.018], color: c.tray },
    { name: 'side-panel', size: [0.24, 1.08, 0.05], position: [0.31, 1.32, 0.305], color: '#cfe3f2', outline: true },
    { name: 'coin', cylinder: [0.08, 0.08, 0.035, 16], position: [0.31, 1.63, 0.34], rotation: [Math.PI / 2, 0, 0], color: c.accent },
    { size: [0.14, 0.16, 0.04], position: [0.31, 1.36, 0.34], color: c.button },
    { name: 'slot', size: [0.74, 0.18, 0.06], position: [0, 0.42, 0.31], color: '#1b2a38', outline: true },
    { size: [0.58, 0.035, 0.025], position: [0, 0.51, 0.35], color: c.button },
    { name: 'foot-left', size: [0.16, 0.14, 0.22], position: [-0.32, 0.07, 0.14], color: '#8a98a6', outline: true },
    { name: 'foot-right', size: [0.16, 0.14, 0.22], position: [0.32, 0.07, 0.14], color: '#8a98a6', outline: true },
  ]
}

const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _one = new THREE.Vector3(1, 1, 1)

function partMatrix(part) {
  return new THREE.Matrix4().compose(new THREE.Vector3(...part.position), _q.setFromEuler(_e.set(...(part.rotation ?? [0, 0, 0]))), _one)
}

// Same run shape the static prop bake builds (lib/staticPropBake.js buildStaticPropRunGeometry).
export function buildVendingMachineGeometries(soldOut = false) {
  const parts = getVendingMachineParts(soldOut)
  const solids = []
  const hulls = []
  const geometries = []
  const pad = BACKGROUND_PROP_OUTLINE_PADDING
  for (const part of parts) {
    const geometry = part.cylinder ? new THREE.CylinderGeometry(...part.cylinder) : new THREE.BoxGeometry(...part.size)
    geometries.push(geometry)
    const color = new THREE.Color(part.color)
    const matrix = partMatrix(part)
    solids.push({ mesh: { geometry }, matrix, material: { color, emissive: color, emissiveIntensity: VENDING_EMISSIVE, opacity: 1 } })
    if (part.outline) {
      const hull = new THREE.BoxGeometry(part.size[0] + pad, part.size[1] + pad, part.size[2] + pad)
      geometries.push(hull)
      hulls.push({ mesh: { geometry: hull }, matrix, material: { color: new THREE.Color(0x050209), opacity: 0.96 } })
    }
  }
  const solid = buildStaticPropRunGeometry({ kind: 'solid', parts: solids })
  const hull = buildStaticPropRunGeometry({ kind: 'hull', parts: hulls })
  geometries.forEach((geometry) => geometry.dispose())
  return { solid, hull }
}

let _materials = null
function getVendingMaterials() {
  if (!_materials) {
    _materials = {
      solid: createStaticPropRunMaterial({ kind: 'solid', template: getStagePropDepthWritingToonMaterial(0xffffff, VENDING_EMISSIVE) }),
      hull: createStaticPropRunMaterial({ kind: 'hull', template: getStagePropOutlineMaterial(0.96, 0x050209) }),
    }
    _materials.solid.name = 'stage-vending-machine-toon'
    _materials.hull.name = 'stage-vending-machine-outline'
  }
  return _materials
}

const noRaycast = () => null

export default function StageVendingMachine({ position = [0, 0, 0], rotation = [0, 0, 0], soldOut = false }) {
  const { solid, hull, soldOutColors, normalColors } = useMemo(() => {
    const normal = buildVendingMachineGeometries(false)
    const sold = buildVendingMachineGeometries(true)
    const result = { ...normal, normalColors: normal.solid.attributes.color.array.slice(), soldOutColors: sold.solid.attributes.color.array.slice() }
    sold.solid.dispose(); sold.hull.dispose()
    return result
  }, [])
  useEffect(() => () => { solid.dispose(); hull.dispose() }, [solid, hull])
  // Both colour sets exist from mount; buying the last drink only swaps the colours in the same buffer.
  useLayoutEffect(() => {
    const colors = solid.attributes.color
    colors.array.set(soldOut ? soldOutColors : normalColors)
    colors.needsUpdate = true
  }, [solid, soldOut, soldOutColors, normalColors])
  const materials = getVendingMaterials()

  return (
    <group
      name="stage-vending-machine"
      position={position}
      rotation={rotation}
      userData={{ stageVendingMachine: true }}
    >
      <mesh name="stage-vending-machine-body" geometry={solid} material={materials.solid} renderOrder={STAGE_PROP_SURFACE_RENDER_ORDER} raycast={noRaycast} userData={{ soldOut }} />
      <mesh name="stage-vending-machine-outline" geometry={hull} material={materials.hull} renderOrder={STAGE_PROP_OUTLINE_RENDER_ORDER} raycast={noRaycast} userData={{ stagePropOutline: true, studioRenderOutline: true }} />
    </group>
  )
}
