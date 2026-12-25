import { useEffect, useMemo } from 'react'
import { useLoader } from '@react-three/fiber'
import * as THREE from 'three'
import atlasUrl from '../assets/background_floor/indoor_floor_atlas.webp'
import { buildIndoorFloorArt } from '../lib/indoorFloorArt.js'
import { FLOOR_TILE_ATLAS_URL } from '../lib/floorTileLibrary.js'
import { createUnlitFloorMaterial, stageFloorLightMapProps } from '../lib/stageFloorLightBake.js'

// 구역: 불투명. 바닥 평면보다 먼저 그려(renderOrder -1) 겹친 바닥 픽셀은 깊이 판정으로 건너뛴다.
// grade = the stage floor grade (lib/floorGrade.js) — the painted zones and decals get the same grade as the floor.
// 바닥과 같은 무광 베이크 음영(createUnlitFloorMaterial, stageId의 조명) — Lambert와 같은 그림, 조명 계산 없음.
export function createFloorZoneMaterial(map, lightBake, grade = null, stageId = null) {
  return createUnlitFloorMaterial({ map, vertexColors: true, ...stageFloorLightMapProps(lightBake) }, { stageId, grade })
}

// 데칼: 부드러운 가장자리를 위해 섞되 불투명 패스에 남긴다(transparent: false). 투명 패스로 보내면
// 깊이를 쓰지 않는 물체 위에 덮여 떠 보인다(Stage 3 코트 라인 회귀, 2026-07-13).
export function createFloorDecalMaterial(map, lightBake, grade = null, stageId = null) {
  return createUnlitFloorMaterial({
    map,
    vertexColors: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, // 캔버스 알파는 바닥 값 그대로
    blendDstAlpha: THREE.OneFactor,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    ...stageFloorLightMapProps(lightBake),
  }, { stageId, grade })
}

export function prepareFloorAtlas(texture) {
  texture.channel = 1
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

// 타일 무늬(인쇄): 데칼과 같은 프로그램. 층이 낮아 깊이를 당기지 않는다(당기면 위층 구역 밖으로 비친다).
export function createFloorTilePrintMaterial(map, lightBake, grade = null, stageId = null) {
  const material = createFloorDecalMaterial(map, lightBake, grade, stageId)
  material.polygonOffsetFactor = 0
  material.polygonOffsetUnits = -1
  return material
}

// 타일 도서관 구역이 있는 스테이지만 그린다(그 아틀라스는 스테이지 데이터 entryAssets에 적어 진입 로딩이 받는다).
function FloorTiles({ art, stageId, lightBake, grade }) {
  const texture = useLoader(THREE.TextureLoader, FLOOR_TILE_ATLAS_URL)
  const atlas = useMemo(() => prepareFloorAtlas(texture), [texture])
  const tileMat = useMemo(() => createFloorZoneMaterial(atlas, lightBake, grade, stageId), [atlas, lightBake, grade, stageId])
  const printMat = useMemo(() => createFloorTilePrintMaterial(atlas, lightBake, grade, stageId), [atlas, lightBake, grade, stageId])
  useEffect(() => () => { tileMat.dispose(); printMat.dispose() }, [tileMat, printMat])
  return (
    <>
      <mesh name="indoor-floor-tiles" geometry={art.tiles} material={tileMat} receiveShadow renderOrder={-1} />
      {art.prints && <mesh name="indoor-floor-tile-prints" geometry={art.prints} material={printMat} receiveShadow renderOrder={0.5} />}
    </>
  )
}

export default function IndoorFloorArt({ stageId, width, depth, lightBake, grade = null }) {
  const texture = useLoader(THREE.TextureLoader, atlasUrl)
  const atlas = useMemo(() => prepareFloorAtlas(texture), [texture])
  const art = useMemo(() => buildIndoorFloorArt(stageId, { width, depth }), [stageId, width, depth])
  const zoneMat = useMemo(() => createFloorZoneMaterial(atlas, lightBake, grade, stageId), [atlas, lightBake, grade, stageId])
  const decalMat = useMemo(() => createFloorDecalMaterial(atlas, lightBake, grade, stageId), [atlas, lightBake, grade, stageId])
  useEffect(() => () => { for (const geometry of Object.values(art ?? {})) geometry?.dispose() }, [art])
  useEffect(() => () => { zoneMat.dispose(); decalMat.dispose() }, [zoneMat, decalMat])
  if (!art) return null

  return (
    <group name="indoor-floor-art">
      <mesh name="indoor-floor-zones" geometry={art.zones} material={zoneMat} receiveShadow renderOrder={-1} />
      {art.tiles && <FloorTiles art={art} stageId={stageId} lightBake={lightBake} grade={grade} />}
      <mesh name="indoor-floor-decals" geometry={art.decals} material={decalMat} receiveShadow renderOrder={1} />
    </group>
  )
}
