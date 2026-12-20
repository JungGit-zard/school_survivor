import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  STATIC_SHADOW_RENDER_ORDER, createBoxContactGeometry, createBoxShadowGeometry, createCharacterShadowMesh, createPlanarShadowMaterial,
  planarShadowCasters, registerPlanarShadowCaster, setPlanarShadowStage, writeCasterShadows,
} from '../lib/planarShadow.js'
import { bakeStaticShadows, isStaticShadowCaster, trackStaticShadowSources } from '../lib/planarShadowBake.js'
import { isStageEntryWarmupPending } from './StageEntryRuntimeDiagnostics.jsx'
import { STATIC_PROP_BAKE_HIDDEN_FLAG } from '../lib/staticPropBake.js'
import * as THREE from 'three'

// 그림자를 구울 배경 뿌리(이름). 좀비·효과·무기 풀은 여기 없으므로 절대 굽지 않는다.
export const STATIC_SHADOW_ROOTS = /^(stage-floor-root|christmas-decor-set|bungeoppang-classic-cart-root|village-bungeoppang-stall-root|market-stall-.*|mini-human-layer)$/
// GLB 소품은 마운트 뒤 늦게 붙는다. 진입 직후 몇 번만 다시 훑고, 바뀐 게 있을 때만 다시 굽는다.
const WARMUP_CHECK_MS = 150
const AFTER_WARMUP_CHECKS_MS = [100, 500, 1500, 3000]
const REFRESH_SEC = 0.2
const VENDOR_FIT = { width: 1.2, height: 1.5, shape: 'humanoid' }

export function collectStaticShadowMeshes(scene) {
  const meshes = []; const vendors = []
  const walk = (object, inside) => {
    // 숨긴 틀(GLB 견본·폭발 고리)은 뺀다. 꾸밈 묶음은 화면 밖에서만 잠깐 꺼지므로 굽는다(schoolyardDressing cullDressingSlot).
    // 늘 흔들리는 구경거리와 위험 표시도 뺀다 — 움직이는 것에 굳은 그림자를 남기지 않는다.
    // 정적 소품 굽기(StaticPropBake)가 숨긴 원본 묶음은 화면에 합친 메시로 그려지므로 그림자는 원본에서 그대로 굽는다.
    const bakedSource = object.userData[STATIC_PROP_BAKE_HIDDEN_FLAG] === true
    if ((!object.visible && !bakedSource && !/dressing/.test(object.name)) || /spectacle|hazard|warning|telegraph/.test(object.name)) return
    const within = (inside || STATIC_SHADOW_ROOTS.test(object.name)) && !/vendor/.test(object.name)
    if (object.name === 'vendor-bone-root') { vendors.push(object); return }
    if (within && isStaticShadowCaster(object)) meshes.push(object)
    for (const child of object.children) walk(child, within)
  }
  walk(scene, false)
  return { meshes, vendors }
}

export default function StagePlanarShadows({ resetKey, stageId }) {
  const { scene } = useThree()
  const staticMesh = useMemo(() => {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3)).setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3)), createPlanarShadowMaterial())
    mesh.name = 'planar-static-shadow'; mesh.frustumCulled = false; mesh.renderOrder = STATIC_SHADOW_RENDER_ORDER; mesh.raycast = () => null
    return mesh
  }, [])
  const moving = useMemo(() => ({ humanoid: createCharacterShadowMesh(16), box: createCharacterShadowMesh(4, createBoxShadowGeometry(), createBoxContactGeometry()) }), [])
  const refresh = useRef(null); const sinceRefresh = useRef(0)
  const partsCache = useRef(null) // 진입 때 몇 번 다시 굽는 동안만 들고 있는 조각 목록

  useEffect(() => () => {
    for (const mesh of [staticMesh, moving.humanoid, moving.box]) { mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose?.() }
  }, [staticMesh, moving])

  useLayoutEffect(() => setPlanarShadowStage(stageId), [stageId])

  useEffect(() => {
    let signature = ''; let releaseVendors = []
    const bake = () => {
      const { meshes, vendors } = collectStaticShadowMeshes(scene)
      const next = `${meshes.map((m) => `${m.id}:${m.geometry.id}:${m.isInstancedMesh ? `${m.count}:${Math.round(m.instanceMatrix.array[12] * 10)}` : ''}`).join()}|${vendors.map((v) => v.id).join()}`
      if (next === signature) return
      signature = next
      const t0 = performance.now()
      scene.updateMatrixWorld(true) // 뼈대가 있는 노점은 뼈 행렬까지 최신이어야 한다
      const baked = bakeStaticShadows(meshes, { cache: (partsCache.current ??= new Map()) })
      staticMesh.geometry.dispose()
      staticMesh.geometry = baked.geometry
      staticMesh.visible = baked.sources.length > 0
      staticMesh.userData.bakeStats = { ...baked.stats, stageId, ms: performance.now() - t0 }
      refresh.current = trackStaticShadowSources(baked, scene)
      releaseVendors.forEach((release) => release())
      releaseVendors = vendors.map((bone) => registerPlanarShadowCaster({ current: bone }, VENDOR_FIT))
    }
    let timers = []
    const tick = () => {
      bake()
      timers = isStageEntryWarmupPending(resetKey) ? [setTimeout(tick, WARMUP_CHECK_MS)] : AFTER_WARMUP_CHECKS_MS.map((ms, i, all) => setTimeout(() => { bake(); if (i === all.length - 1) partsCache.current = null }, ms))
    }
    timers = [setTimeout(tick, 0)]
    return () => { timers.forEach(clearTimeout); releaseVendors.forEach((release) => release()); refresh.current = null; staticMesh.visible = false }
  }, [scene, staticMesh, resetKey, stageId])

  useFrame((_, delta) => {
    writeCasterShadows(planarShadowCasters, moving)
    sinceRefresh.current += delta
    if (sinceRefresh.current < REFRESH_SEC) return
    sinceRefresh.current = 0
    refresh.current?.()
  })

  return <><primitive object={staticMesh} /><primitive object={moving.humanoid} /><primitive object={moving.box} /></>
}
