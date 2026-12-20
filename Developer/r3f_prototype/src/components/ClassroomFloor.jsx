import { useEffect, useMemo } from 'react'
import { useLoader } from '@react-three/fiber'
import * as THREE from 'three'
import stage1TileUrl from '../assets/background_floor/tile_stage01_honey.webp'
import stage2TileUrl from '../assets/background_floor/tile_stage02_corridor_cream.webp'
import stage2EndWallUrl from '../assets/background_floor/stage02_corridor_end_wall.webp'
import stage4TileUrl from '../assets/background_floor/tile_stage04_white_ceramic_mint.webp'
import { getStage2CorridorWallDisplay } from '../lib/stage2CorridorWall.js'
import { getStageBounds, isSolidPropStage } from '../lib/stageConfig.js'
import { buildStageFloorLightMap, stageFloorLightMapProps } from '../lib/stageFloorLightBake.js'
import { STAGE_FLOOR_OCCLUSION, STAGE_SUN_WINDOWS } from '../lib/stageFloorLightBake.js'
import Stage2CorridorDecor from './Stage2CorridorDecor.jsx'
import IndoorFloorArt from './IndoorFloorArt.jsx'
import { WALL_PUDDLE_WALL_RENDER_ORDER, wallStencilWriteProps } from '../lib/wallPuddleStencil.js'
import { getStageObjectFootprint, getStageObjectSightObstacles } from './StageObjects/stageObjectColliders.js'
import { getStageObjectPlacements } from './StageObjects/stageObjectPlacements.js'
import { useStagePropPlacementsVersion } from '../lib/stagePropPlacements.js'

const FLOOR_SIZE = 200
// The camera looks down at 45°: a floor texel is squeezed about 1.4× (at most ~2× near the top of the screen),
// so 4 taps cover it exactly as 8 did. 8 only cost bandwidth on full-screen floors (AUDIT gap 24, 12-20).
export const FLOOR_TEXTURE_ANISOTROPY = 4
const STAGE1_TILE_WORLD_SIZE = 6.9
const STAGE2_TILE_WORLD_SIZE = 30
const STAGE2_TILE_DENSITY_MULTIPLIER = 10
// Stage 4 uses one cool-gray reflective ceramic tile source directly.  Its
// 23.4-column UV repeat keeps the 0.8-unit square tile contract; the Z repeat
// derives from depth so the rectangular arena never stretches a square source tile.
export const STAGE4_TILE_LINEAR_SCALE = 1 / 3
export const STAGE4_TILE_AREA_SCALE = 1 / 9
export const STAGE4_TILES_PER_TEXTURE = 4
const STAGE1_BOUNDS = getStageBounds('stage1')
const STAGE4_BOUNDS = getStageBounds('stage4')
export const STAGE1_FLOOR_WIDTH = STAGE1_BOUNDS.halfX * 2
export const STAGE1_FLOOR_DEPTH = STAGE1_BOUNDS.halfZ * 2
export const STAGE4_FLOOR_WIDTH = STAGE4_BOUNDS.halfX * 2
export const STAGE4_FLOOR_DEPTH = STAGE4_BOUNDS.halfZ * 2
export const STAGE4_BASE_TILE_WORLD_SIZE = 2.4
// Keep the requested final world size as an exact literal so repeatX/repeatZ
// evaluate to the exact 23.4/40 contract instead of a 1/3 floating-point artifact.
export const STAGE4_TILE_WORLD_SIZE = 0.8
export const STAGE4_TILE_REPEAT_X = STAGE4_FLOOR_WIDTH / STAGE4_TILE_WORLD_SIZE
export const STAGE4_TILE_REPEAT_Z = STAGE4_FLOOR_DEPTH / STAGE4_TILE_WORLD_SIZE

export const FLOOR_TILE = {
  src: stage1TileUrl,
  // Stage 1 is the actual 5 × 7.2 block (20 × 28.8 unit) classroom.  Keep
  // the existing ~6.9-unit tile density independently on each rectangle axis.
  repeatX: STAGE1_FLOOR_WIDTH / STAGE1_TILE_WORLD_SIZE,
  repeatZ: STAGE1_FLOOR_DEPTH / STAGE1_TILE_WORLD_SIZE,
  floorWidth: STAGE1_FLOOR_WIDTH,
  floorDepth: STAGE1_FLOOR_DEPTH,
}

export const STAGE_FLOOR_TILES = {
  stage1: FLOOR_TILE,
  stage2: {
    src: stage2TileUrl,
    repeat: Math.round(FLOOR_SIZE / STAGE2_TILE_WORLD_SIZE) * STAGE2_TILE_DENSITY_MULTIPLIER,
    floorSize: FLOOR_SIZE,
  },
  stage4: {
    src: stage4TileUrl,
    // 2026-12-05 그래픽 전수 검토: 흰 세라믹이 평균 밝기 227로 거의 흰색이라 좀비·눈이 묻혔다(다른 스테이지 69~196).
    // 텍스처 색에 sRGB 0.8을 곱한다(화면 밝기 약 ×0.8). 카메라·조명은 그대로.
    tint: 0.8,
    // 원본 한 장에 0.8 unit 타일 4×4칸(민트·흰 체커)이 들어 있다. 타일 크기 계약은 그대로다.
    repeatX: STAGE4_TILE_REPEAT_X / STAGE4_TILES_PER_TEXTURE,
    repeatZ: STAGE4_TILE_REPEAT_Z / STAGE4_TILES_PER_TEXTURE,
    floorWidth: STAGE4_FLOOR_WIDTH,
    floorDepth: STAGE4_FLOOR_DEPTH,
  },
}

// FloorPlane이 실제로 그리는 평면 크기. 색 구역 lightMap의 UV 변환이 이 크기에 걸려 있다.
// 타일 spec의 tint(sRGB 배수, 없으면 1)를 재질 색으로. 흰색(1)이면 지금까지와 같은 색이다.
export function floorTileTintColor(floorTile) {
  const t = Number.isFinite(floorTile?.tint) ? floorTile.tint : 1
  return new THREE.Color().setRGB(t, t, t, THREE.SRGBColorSpace)
}

export function getFloorPlaneSize(stageId) {
  // Stage 3는 절차적 나무마루라 STAGE_FLOOR_TILES 항목이 없고 FloorPlane 기본값을 쓴다.
  if (stageId === 'stage3') return { width: FLOOR_SIZE, depth: FLOOR_SIZE }
  // Stage 5 교무실은 절차적 리놀륨이 맵 경계(18.72 × 32)를 정확히 덮는다.
  if (stageId === 'stage5') {
    const { halfX, halfZ } = getStageBounds('stage5')
    return { width: halfX * 2, depth: halfZ * 2 }
  }
  const tile = STAGE_FLOOR_TILES[stageId] ?? STAGE_FLOOR_TILES.stage1
  return {
    width: tile.floorWidth ?? tile.floorSize,
    depth: tile.floorDepth ?? tile.floorSize,
  }
}

// Stage 4·5 바닥 접지 음영 입력. 소품을 그리는 StageObjectLayer와 같은 resolved 배치
// (getStageObjectPlacements)에서 막힌 가구 OBB와 가마솥 원형 발자국만 뽑는다.
// 통과형 kitchenClutter는 시야 장애물 집합에 없어 자동으로 빠진다. 다른 스테이지는 null.
export function getStageFloorOcclusion(stageId) {
  if (!isSolidPropStage(stageId)) return null
  const { halfX, halfZ } = getStageBounds(stageId)
  const boxes = getStageObjectSightObstacles(stageId).filter(({ type }) => type !== 'pressureCauldron')
  const circles = getStageObjectPlacements(stageId)
    .filter(({ type }) => type === 'pressureCauldron')
    .map((placement) => {
      const footprint = getStageObjectFootprint(placement)
      return { x: footprint.x, z: footprint.z, radius: Math.max(footprint.halfX, footprint.halfZ) }
    })
  return { boxes, circles, halfX, halfZ }
}

export const STAGE2_CORRIDOR_END = {
  src: stage2EndWallUrl,
  ...getStage2CorridorWallDisplay(),
}

export const STAGE2_CORRIDOR_LANES = {
  laneCount: 3,
  laneWidth: 6,
  safeLaneColor: '#4e725f',
}

// Stage 3 = 개방형 아레나(체육관 나무마루 코트). 절차적 텍스처/라인이라
// 별도 바이너리 에셋 의존이 없다. 코트 라인은 맵 경계(getStageBounds)에 맞춰 그린다.
export const STAGE3_ARENA = {
  // 나무마루 텍스처 반복 수. FLOOR_SIZE(200) / repeat 로 판자 한 폭의 월드 크기가 정해진다.
  woodRepeat: 25, // 200 / 25 = 8 world units per canvas tile (판자 약 2유닛)
  woodBase: '#dfae6e',
  woodLight: '#e8bd82',
  woodDark: '#d29f5d',
  courtLineColor: '#f4f1e8',
  keyPaintColor: '#7db5a3', // 센터 서클 페인트. 파란 교복 좀비가 묻히지 않는 청록(2026-12-18)
  wallColor: '#e3e7ee',
  wallStripeColor: '#4f8a79',
  wallHeight: 2.6,
  wallThickness: 0.4,
  wallStripeHeight: 0.55,
}

// 체육관 나무마루 캔버스 텍스처를 절차적으로 생성한다(바이너리 에셋 불필요).
function buildStage3WoodTexture() {
  if (typeof document === 'undefined') return null
  const size = 1024
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.fillStyle = STAGE3_ARENA.woodBase
  ctx.fillRect(0, 0, size, size)

  // 세로 판자 12장(폭 약 0.67 unit). 세 가지 평평한 색과 어긋난 이음선만 쓴다 — 사진 같은 나뭇결은 없다.
  const planks = 12
  const plankW = size / planks
  const tones = [STAGE3_ARENA.woodLight, STAGE3_ARENA.woodBase, STAGE3_ARENA.woodLight, STAGE3_ARENA.woodDark, STAGE3_ARENA.woodBase]
  for (let i = 0; i < planks; i += 1) {
    const x = i * plankW
    const joint = ((i * 5) % planks) * plankW
    for (const [k, y] of [joint - size, joint - size / 2, joint, joint + size / 2].entries()) {
      ctx.globalAlpha = 0.6
      ctx.fillStyle = tones[(i * 2 + (k % 2)) % tones.length]
      ctx.fillRect(x, y, plankW, size / 2)
      ctx.globalAlpha = 1
      ctx.fillStyle = 'rgba(136, 88, 38, 0.45)'
      ctx.fillRect(x, y, plankW, 3)
    }
    ctx.fillRect(x, 0, 3, size)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(STAGE3_ARENA.woodRepeat, STAGE3_ARENA.woodRepeat)
  tex.anisotropy = FLOOR_TEXTURE_ANISOTROPY
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// Stage 5 교무실 리놀륨(스펙 Part B §3-3). 정사각 타일 1.2u, 베이스 크림색(2026-12-18 세이지 그레이에서 교체 — 초록 좀비가 묻혔다),
// 줄눈 폭 0.03u, 타일당 반점 6~10개(지름 0.02~0.05u). 캔버스 한 장에 4×4 타일을 담아
// 반점 배치가 16타일 주기로만 반복되게 한다. 시드 고정 — 매 마운트 같은 바닥.
export const STAGE5_LINOLEUM = Object.freeze({
  tileWorldSize: 1.2,
  tilesPerCanvas: 4,
  canvasSize: 512,
  base: '#DCC79A',
  grout: '#BFA673',
  groutWidth: 0.03,
  speckle: '#EADAB5',
  speckleMin: 6,
  speckleMax: 10,
  speckleDiameterMin: 0.02,
  speckleDiameterMax: 0.05,
  seed: 0x5f5,
})

export function getStage5LinoleumRepeat() {
  const { width, depth } = getFloorPlaneSize('stage5')
  const canvasWorld = STAGE5_LINOLEUM.tileWorldSize * STAGE5_LINOLEUM.tilesPerCanvas
  return { x: width / canvasWorld, z: depth / canvasWorld }
}

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function buildStage5LinoleumTexture() {
  if (typeof document === 'undefined') return null
  const L = STAGE5_LINOLEUM
  const size = L.canvasSize
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const tilePx = size / L.tilesPerCanvas
  const pxPerUnit = tilePx / L.tileWorldSize
  const random = mulberry32(L.seed)

  ctx.fillStyle = L.base
  ctx.fillRect(0, 0, size, size)

  // 반점: 타일마다 6~10개, 지름 0.02~0.05u.
  ctx.fillStyle = L.speckle
  for (let row = 0; row < L.tilesPerCanvas; row += 1) {
    for (let col = 0; col < L.tilesPerCanvas; col += 1) {
      const count = L.speckleMin + Math.floor(random() * (L.speckleMax - L.speckleMin + 1))
      for (let i = 0; i < count; i += 1) {
        const diameter = (L.speckleDiameterMin + random() * (L.speckleDiameterMax - L.speckleDiameterMin)) * pxPerUnit
        const x = col * tilePx + tilePx * (0.08 + random() * 0.84)
        const y = row * tilePx + tilePx * (0.08 + random() * 0.84)
        ctx.beginPath()
        ctx.arc(x, y, Math.max(0.75, diameter / 2), 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  // 줄눈: 타일 경계마다 0.03u. 캔버스 가장자리는 반폭씩 나눠 그려 반복 이음새가 한 줄로 이어진다.
  ctx.fillStyle = L.grout
  const grout = L.groutWidth * pxPerUnit
  for (let i = 0; i <= L.tilesPerCanvas; i += 1) {
    const p = i * tilePx
    ctx.fillRect(p - grout / 2, 0, grout, size)
    ctx.fillRect(0, p - grout / 2, size, grout)
  }

  const tex = new THREE.CanvasTexture(canvas)
  const repeat = getStage5LinoleumRepeat()
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeat.x, repeat.z)
  tex.anisotropy = FLOOR_TEXTURE_ANISOTROPY
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function buildRepeatingTexture(tile) {
  const tex = tile
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(tile.userData.floorRepeatX, tile.userData.floorRepeatZ)
  tex.anisotropy = FLOOR_TEXTURE_ANISOTROPY
  tex.colorSpace = THREE.SRGBColorSpace
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  return tex
}

function buildEndWallTexture(config) {
  const tex = config
  tex.anisotropy = FLOOR_TEXTURE_ANISOTROPY
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function TexturedFloor({ floorTile, lightBake }) {
  const texture = useLoader(THREE.TextureLoader, floorTile.src)
  // The R3F loader cache owns the image/texture.  Repeating parameters are
  // stage-specific and are set once when the stage floor mounts.
  texture.userData.floorRepeatX = floorTile.repeatX ?? floorTile.repeat
  texture.userData.floorRepeatZ = floorTile.repeatZ ?? floorTile.repeat
  const floorTex = useMemo(() => buildRepeatingTexture(texture), [texture])
  const floorMat = useMemo(
    () => new THREE.MeshLambertMaterial({ map: floorTex, color: floorTileTintColor(floorTile), ...stageFloorLightMapProps(lightBake) }),
    [floorTex, lightBake, floorTile],
  )
  useEffect(() => () => floorMat.dispose(), [floorMat])

  return (
    <FloorPlane
      material={floorMat}
      width={floorTile.floorWidth ?? floorTile.floorSize}
      depth={floorTile.floorDepth ?? floorTile.floorSize}
    />
  )
}

function Stage2EndWall() {
  const texture = useLoader(THREE.TextureLoader, STAGE2_CORRIDOR_END.src)
  const endWallTex = useMemo(() => buildEndWallTexture(texture), [texture])
  const endWallMat = useMemo(
    () => new THREE.MeshBasicMaterial({ map: endWallTex, side: THREE.DoubleSide, transparent: true, depthWrite: false }),
    [endWallTex],
  )
  useEffect(() => () => endWallMat.dispose(), [endWallMat])

  return (
    <group position={[0, 0.012, 0]}>
      {/* 복도 전체를 덮던 회색 반투명 막 2장은 바닥을 어둡게만 해서 걷었다(2026-12-18). 빈 그룹은 끝벽 파츠 순번을 지킨다. */}
      <group />
      <group />
      {Array.from({ length: STAGE2_CORRIDOR_END.repeatX }, (_, i) => {
        const centerOffset = i - (STAGE2_CORRIDOR_END.repeatX - 1) / 2
        return (
          <mesh
            key={i}
            position={[centerOffset * STAGE2_CORRIDOR_END.displayWidth, 0.018, STAGE2_CORRIDOR_END.positionZ]}
            rotation={[-Math.PI / 2, 0, 0]}
            renderOrder={3}
            material={endWallMat}
          >
            <planeGeometry args={[STAGE2_CORRIDOR_END.displayWidth, STAGE2_CORRIDOR_END.displayHeight]} />
          </mesh>
        )
      })}
    </group>
  )
}

function FloorPlane({ material, width = FLOOR_SIZE, depth = FLOOR_SIZE }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow renderOrder={0}>
      <planeGeometry args={[width, depth]} />
      <primitive object={material} />
    </mesh>
  )
}

// Stage 1·4 바닥은 전투 경계 크기로 잘려 있다(위 STAGE1/STAGE4 계약). 옆벽에 붙은 로사리를 화면 안에
// 두려고 카메라가 맵 밖으로 밀리면(gameCameraFraming.keepPlayerInsideCameraX) 화면 위 모서리에 캔버스
// 배경이 쐐기 모양으로 드러난다. 바닥 평면(크기·repeat·lightMap)은 그대로 두고, 같은 타일을 바닥 밖으로
// 이어 그리는 고정 테두리 메시 하나로 그 자리를 채운다. 가운데가 뚫린 사각형이라 바닥 픽셀은 다시 칠하지 않는다.
// 바깥은 한 가지 고정 색으로 어둡게 둔다. 빈 배경 없이도 "여기서 막힌다"는 경계가 보인다.
export const FLOOR_BACKDROP = Object.freeze({
  margin: 24, // 바닥 가장자리 밖으로 덮는 폭(units, 6블록). 정지 카메라의 맵 밖 이탈은 약 3 units다.
  overlap: 0.5, // 바닥 가장자리 안쪽으로 겹치는 폭. 원근 시차로 이음새에 틈이 보이지 않게 한다.
  y: -0.02, // 바닥(y=0) 바로 아래. 겹친 띠는 바닥이 덮는다.
  // 선형 밝기 배수 0.55. Stage 4 바닥 lightMap이 벽선에서 굽는 경계 띠 값과 같아 그 띠가 바깥까지
  // 끊김 없이 이어지고, 경계 띠가 없는 Stage 1에서는 벽선에 어두운 경계가 생긴다.
  tint: 1 - STAGE_FLOOR_OCCLUSION.edgeStrength,
})

// 200×200 바닥(Stage 2·3, Stage 5의 Stage 3 바닥)은 이미 화면을 다 덮는다. 경계 크기로 자른 바닥만 채운다.
export function getFloorBackdropSpec(stageId) {
  const tile = STAGE_FLOOR_TILES[stageId]
  if (!(tile?.floorWidth > 0) || !(tile?.floorDepth > 0)) return null
  return { tile, width: tile.floorWidth, depth: tile.floorDepth }
}

// 바깥 사각형 4점 + 안쪽 사각형 4점, 삼각형 8개. 정점 UV는 FloorPlane(planeGeometry를 -PI/2 회전)과
// 같은 월드→UV 식 u=(x+w/2)/w, v=(d/2-z)/d라 바닥 타일 repeat를 그대로 써도 무늬가 경계에서 이어진다.
export function buildFloorBackdropGeometry(width, depth, { margin = FLOOR_BACKDROP.margin, overlap = FLOOR_BACKDROP.overlap } = {}) {
  const positions = []
  const uvs = []
  for (const [halfX, halfZ] of [[width / 2 + margin, depth / 2 + margin], [width / 2 - overlap, depth / 2 - overlap]]) {
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = sx * halfX
      const z = sz * halfZ
      positions.push(x, 0, z)
      uvs.push((x + width / 2) / width, (depth / 2 - z) / depth)
    }
  }
  const index = []
  for (let i = 0; i < 4; i += 1) {
    const next = (i + 1) % 4
    // 바깥·안쪽 루프가 같은 방향이라 네 변 모두 위(+Y)를 향하는 감기가 된다.
    index.push(i, 4 + i, next, next, 4 + i, 4 + next)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(index)
  return geometry
}

// 바닥과 같은 Lambert 음영(색 구역 lightMap만 없음)에 고정 색 하나만 곱한다. 매 프레임 작업이 없다.
// Color.setScalar는 작업 색공간(선형) 값을 그대로 넣는다 — 16진 색은 sRGB로 해석돼 0.55가 되지 않는다.
export function createFloorBackdropMaterial(map, floorTile = null) {
  const color = new THREE.Color().setScalar(FLOOR_BACKDROP.tint)
  if (floorTile) color.multiply(floorTileTintColor(floorTile))
  return new THREE.MeshLambertMaterial({ map, color })
}

// 게임 화면(Floor.jsx)에서만 그린다. Studio 미리보기(FloorVisual)와 StudioTunedGroup 숫자 파츠 경로 밖이다.
export function FloorBackdrop({ stageId = 'stage1' }) {
  const spec = getFloorBackdropSpec(stageId)
  return spec ? <FloorBackdropRing floorTile={spec.tile} /> : null
}

function FloorBackdropRing({ floorTile }) {
  // TexturedFloor와 같은 R3F 캐시 텍스처·같은 repeat 설정(멱등)이다. GPU 텍스처 업로드는 늘지 않는다.
  const texture = useLoader(THREE.TextureLoader, floorTile.src)
  texture.userData.floorRepeatX = floorTile.repeatX ?? floorTile.repeat
  texture.userData.floorRepeatZ = floorTile.repeatZ ?? floorTile.repeat
  const backdropTex = useMemo(() => buildRepeatingTexture(texture), [texture])
  const geometry = useMemo(
    () => buildFloorBackdropGeometry(floorTile.floorWidth, floorTile.floorDepth),
    [floorTile.floorWidth, floorTile.floorDepth],
  )
  // 텍스처는 캐시 소유라 dispose하지 않는다. 직접 만든 geometry·material만 해제한다.
  const material = useMemo(() => createFloorBackdropMaterial(backdropTex, floorTile), [backdropTex, floorTile])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => material.dispose(), [material])

  // renderOrder -1: 불투명 패스에서 바닥보다 먼저 그려 겹친 띠는 바닥이 깊이 판정으로 덮는다.
  return (
    <mesh
      name="stage-floor-backdrop"
      geometry={geometry}
      material={material}
      position={[0, FLOOR_BACKDROP.y, 0]}
      receiveShadow
      renderOrder={-1}
    />
  )
}

export default function ClassroomFloor({ stageId = 'stage1' }) {
  // STAGE_FLOOR_TILES 값은 모듈 수준 상수 객체다 — stageId로 키를 선택해야
  // 실제 의존이 stageId에 걸리게 된다. floorTile을 dep으로 쓰면 항상 같은
  // 참조라 memo가 재실행되지 않아 stageId 전환 시 텍스처가 갱신되지 않는다.
  const floorTile = STAGE_FLOOR_TILES[stageId] ?? STAGE_FLOOR_TILES.stage1
  // 스테이지 색 구역은 실시간 SpotLight가 아니라 바닥 lightMap 한 장으로 굽는다.
  // 광원을 추가하지 않으므로 씬의 NUM_SPOT_LIGHTS는 0으로 유지된다.
  const { width: floorPlaneWidth, depth: floorPlaneDepth } = getFloorPlaneSize(stageId)
  // Studio 배치 Apply로 stage4·5 solid 가구가 움직이면 접지 음영을 다시 굽는다. 다른 스테이지는 재굽기 없음.
  const placementsVersion = useStagePropPlacementsVersion()
  const occlusionVersion = isSolidPropStage(stageId) ? placementsVersion : 0
  // 배치 이벤트는 전 스테이지 공통이라, stage4·5 굽기 입력이 실제로 바뀐 경우에만 다시 굽는다.
  const occlusionKey = useMemo(() => JSON.stringify(getStageFloorOcclusion(stageId)), [stageId, occlusionVersion])
  const lightBake = useMemo(
    () => buildStageFloorLightMap(stageId, {
      width: floorPlaneWidth,
      depth: floorPlaneDepth,
      occlusion: JSON.parse(occlusionKey),
      sun: STAGE_SUN_WINDOWS[stageId] ? { ...STAGE_SUN_WINDOWS[stageId], ...getStageBounds(stageId) } : null,
    }),
    [stageId, floorPlaneWidth, floorPlaneDepth, occlusionKey],
  )
  useEffect(() => () => lightBake?.texture.dispose(), [lightBake])
  const stage3Texture = useMemo(() => (stageId === 'stage3' ? buildStage3WoodTexture() : null), [stageId])
  const stage3Material = useMemo(
    () => (stage3Texture
      ? new THREE.MeshLambertMaterial({ map: stage3Texture, ...stageFloorLightMapProps(lightBake) })
      : null),
    [stage3Texture, lightBake],
  )
  useEffect(() => () => {
    // Stage 3 owns this procedural CanvasTexture.  Do not dispose R3F loader
    // cache textures used by stages 1/2 or the Stage 2 end-wall.
    stage3Material?.dispose()
    stage3Texture?.dispose()
  }, [stage3Material, stage3Texture])
  // Stage 5 리놀륨도 이 바닥이 소유하는 CanvasTexture다(stage3와 같은 dispose 규칙).
  const stage5Texture = useMemo(() => (stageId === 'stage5' ? buildStage5LinoleumTexture() : null), [stageId])
  const stage5Material = useMemo(
    () => (stageId === 'stage5'
      ? new THREE.MeshLambertMaterial({ map: stage5Texture, ...stageFloorLightMapProps(lightBake) })
      : null),
    [stageId, stage5Texture, lightBake],
  )
  useEffect(() => () => {
    stage5Material?.dispose()
    stage5Texture?.dispose()
  }, [stage5Material, stage5Texture])

  return (
    <group>
      {stageId === 'stage3' && <FloorPlane material={stage3Material} />}
      {stageId === 'stage5' && <FloorPlane material={stage5Material} width={floorPlaneWidth} depth={floorPlaneDepth} />}
      {stageId !== 'stage3' && stageId !== 'stage5' && <TexturedFloor floorTile={floorTile} lightBake={lightBake} />}

      {stageId === 'stage2' && (
        <Stage2EndWall />
      )}

      {stageId === 'stage2' && <Stage2CorridorDecor />}

      {stageId === 'stage3' && <Stage3Arena stageId={stageId} />}

      {/* 마지막 자식으로 둔다 — 앞선 바닥 파츠의 Studio 순번이 바뀌지 않는다. */}
      <IndoorFloorArt stageId={stageId} width={floorPlaneWidth} depth={floorPlaneDepth} lightBake={lightBake} />
    </group>
  )
}

// Stage 3 코트 바닥 무늬 높이(바닥 y=0 위). 화학 웅덩이(Flask.jsx FLASK_ZONE_POOL_Y)는 이보다 높아야
// 라인·페인트 밑으로 사라지지 않는다 — Flask.floorLayer.test.js가 이 값을 읽어 고정한다.
export const STAGE3_COURT_DECAL_Y = Object.freeze({ paint: 0.015, line: 0.02 })

// 개방형 아레나(체육관 코트) — 코트 라인 + 사방 경계 벽.
// 맵 경계(getStageBounds)에 라인/벽을 정렬해 "사방 포위"가 성립하는 개방 정사각 공간.
function Stage3Arena({ stageId = 'stage3' }) {
  const { halfX, halfZ } = getStageBounds(stageId)
  const A = STAGE3_ARENA
  // 코트 라인/페인트는 반드시 "바닥에 그려진" 것으로 보여야 한다(정본: 사용자 지시 2026-07-13).
  // 이전 transparent+depthWrite:false+renderOrder 조합은 투명 패스에서 캐릭터 위에 덮여
  // 라인이 허리높이에 떠 보였다. 불투명+깊이기록으로 캐릭터가 라인을 정상 가리게 하고,
  // polygonOffset으로 바닥면과의 z-파이팅만 방지한다.
  const lineMat = useMemo(
    () => new THREE.MeshBasicMaterial({
      color: A.courtLineColor,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
    [],
  )
  const paintMat = useMemo(
    () => new THREE.MeshBasicMaterial({
      color: A.keyPaintColor,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    }),
    [],
  )
  // 벽·스트라이프는 원래 재질·깊이 그대로, 보이는 픽셀에 스텐실 비트만 남긴다 — 화학 웅덩이 겹쳐 그리기
  // 사본(Flask.jsx)이 그 픽셀에만 덧칠해 웅덩이가 회색 띠 위로 보인다(Terry 2026-12-07, lib/wallPuddleStencil.js).
  const wallMat = useMemo(() => new THREE.MeshLambertMaterial({ color: A.wallColor, ...wallStencilWriteProps() }), [])
  const stripeMat = useMemo(() => new THREE.MeshLambertMaterial({ color: A.wallStripeColor, ...wallStencilWriteProps() }), [])

  const lineW = 0.28 // 코트 라인 폭
  const L = STAGE3_COURT_DECAL_Y.line
  const circleR = Math.min(halfX, halfZ) * 0.3

  // 코트 라인: 경계 사각형(4변) + 센터 라인(z=0, X축) + 센터 서클.
  const lineStrips = [
    // 경계 상/하 (z = ±halfZ), X 폭 전체
    { pos: [0, L, halfZ], size: [halfX * 2, lineW] },
    { pos: [0, L, -halfZ], size: [halfX * 2, lineW] },
    // 경계 좌/우 (x = ±halfX), Z 깊이 전체
    { pos: [halfX, L, 0], size: [lineW, halfZ * 2] },
    { pos: [-halfX, L, 0], size: [lineW, halfZ * 2] },
    // 센터 라인
    { pos: [0, L, 0], size: [halfX * 2, lineW] },
  ]

  const walls = [
    // 앞/뒤 벽 (z = ±halfZ)
    { pos: [0, A.wallHeight / 2, halfZ], size: [halfX * 2 + A.wallThickness, A.wallHeight, A.wallThickness] },
    { pos: [0, A.wallHeight / 2, -halfZ], size: [halfX * 2 + A.wallThickness, A.wallHeight, A.wallThickness] },
    // 좌/우 벽 (x = ±halfX)
    { pos: [halfX, A.wallHeight / 2, 0], size: [A.wallThickness, A.wallHeight, halfZ * 2 + A.wallThickness] },
    { pos: [-halfX, A.wallHeight / 2, 0], size: [A.wallThickness, A.wallHeight, halfZ * 2 + A.wallThickness] },
  ]

  return (
    <group>
      {/* 센터 서클 페인트(채움) — 코트 대비색 */}
      <mesh position={[0, STAGE3_COURT_DECAL_Y.paint, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1} material={paintMat}>
        <circleGeometry args={[circleR, 48]} />
      </mesh>
      {/* 센터 서클 라인(링) */}
      <mesh position={[0, L, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2} material={lineMat}>
        <ringGeometry args={[circleR - lineW / 2, circleR + lineW / 2, 48]} />
      </mesh>
      {/* 코트 라인 스트립 */}
      {lineStrips.map(({ pos, size }, i) => (
        <mesh key={i} position={pos} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2} material={lineMat}>
          <planeGeometry args={size} />
        </mesh>
      ))}
      {/* 사방 경계 벽 + 하단 스포츠 스트라이프 */}
      {walls.map(({ pos, size }, i) => (
        <group key={i}>
          <mesh name="stage3-boundary-wall" position={pos} material={wallMat} renderOrder={WALL_PUDDLE_WALL_RENDER_ORDER} castShadow receiveShadow>
            <boxGeometry args={size} />
          </mesh>
          <mesh
            name="stage3-boundary-wall-stripe"
            position={[pos[0], A.wallStripeHeight / 2, pos[2]]}
            material={stripeMat}
            renderOrder={WALL_PUDDLE_WALL_RENDER_ORDER}
          >
            <boxGeometry args={[size[0] + 0.02, A.wallStripeHeight, size[2] + 0.02]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
