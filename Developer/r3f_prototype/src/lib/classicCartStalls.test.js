// 붕어빵 리어카(기획 §12) — 스3 체육관 + 스6 운동장. 자리·로사리 닿음·포켓·카메라·카운터·탈출구·품목 값·205초 덮개 데이터.
// 2026-12-06 Terry 판정: ① "모든 리어카는 모두 로자리가 닿게" ② 스3 "코트 안으로 들여, 엉뚱해도 상관없어".
import { beforeEach, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CLASSIC_CART_SHOP_ID, CLASSIC_CART_STALLS, getClassicCartPlacements, getClassicCartStall } from './classicCartStalls.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { getPlayerStartPosition } from './playerStartPosition.js'
import { getStageBounds, getStageConfig, MATILDA_WARNING_SEC } from './stageConfig.js'
import { EXPANSION_STAGES } from './expansionContent.js'
import { pickPortalPosition } from './portalPlacement.js'
import { getStageQuestDefinitions } from './quests.js'
import { STUDENT_DIALOGUE_RADIUS } from './studentProximity.js'
import { commitFirebaseStudioRuntime } from './studioRuntimeState.js'
import { TRACK_LANE_POINTS, TRACK_LANE_SECOND_LAP_Z_OFFSET } from './expansionSpawns.js'
import { BUNGEOPPANG_STALL_RULES, BUNGEOPPANG_VENDOR_RAGE, STALL_DAMAGERS, STALL_STAGE_RULES } from './bungeoppangStall.js'
import {
  clampGameplayCameraFocus, getGameplayGroundReach, getStageCameraEndReveal, keepPlayerInsideCameraX, GAME_CAMERA_BACK, GAME_CAMERA_HEIGHT,
} from './gameCameraFraming.js'
import { PLAYER_MESH_WORLD_HALF_WIDTH, PLAYER_MESH_WORLD_HEIGHT } from './characterVisualScale.js'
import { CLASSIC_CART_HEIGHT, CLASSIC_CART_STAGE_SETUP, classicCartLocalToWorld } from '../components/expansion/bungeoppangClassicCartModel.js'
import {
  STAGE_SHOP_ITEMS, findSellerInRange, getSellerShopItem, getStageShopSeller, getStageShopSellers, hasStageShops, isShopShutterDown,
} from './stageShops.js'
import { getStageObjectPlacements } from '../components/StageObjects/stageObjectPlacements.js'
import { getStageObjectColliders, getStageObjectSightObstacles } from '../components/StageObjects/stageObjectColliders.js'
import { getQuestTargetPosition, QUEST_ITEM_INTERACTION_RADIUS } from '../components/QuestWorldLayer.jsx'

// 로사리 몸: Player.jsx CuboidCollider 반폭 0.136(축 고정 상자) → 전폭 0.272, 대각(지름) 2 × 0.192 = 0.384.
const PLAYER_HALF = 0.136
const ROSARI_DIAMETER = 0.384
// 스1~4 소품 '비대칭 포켓' 규칙(stageObjectColliders.test.js): 0.272 이상 0.847 미만 틈은 로사리만 들어가는 포켓 — 금지.
// 허용은 밀폐(< 0.272) 또는 개방(≥ 가장 작은 좀비 직경 0.747 + 0.1). 리어카와 이동 한계선 사이는 개방만 허용한다(밀폐 = 걸침 = 예전 홈).
const SEALED_GAP_MAX = 0.272
const OPEN_GAP_MIN = 0.747 + 0.1

const STAGES = Object.keys(CLASSIC_CART_STALLS)
const rectOf = (c) => ({ minX: c.xUnits - c.halfXUnits, maxX: c.xUnits + c.halfXUnits, minZ: c.zUnits - c.halfZUnits, maxZ: c.zUnits + c.halfZUnits })
const close = (a, b) => expect(a).toBeCloseTo(b, 6)

// 콜라이더 각 면과 로사리 이동 한계선(몸 가운데가 갈 수 있는 끝) 사이 간격. 음수 = 면이 한계선 밖.
function clampGaps(stageId, c) {
  const m = getPlayerMovementBounds(stageId)
  const r = rectOf(c)
  return { west: r.minX - m.minX, east: m.maxX - r.maxX, north: r.minZ - m.minZ, south: m.maxZ - r.maxZ }
}
// 면마다 '로사리 몸이 그 면에 붙으려면 몸 가운데가 가야 하는 곳'과 이동 한계선의 차이. ≤ 0 = 그 면에 몸이 닿는다.
// (예전 스6 x 7.6: 서쪽 면 6.8 − 0.136 = 6.664 > 한계 6.5 → +0.164 = 닿지 않음.)
function touchGaps(stageId, c) {
  const m = getPlayerMovementBounds(stageId)
  const r = rectOf(c)
  const spanZ = r.maxZ > m.minZ && r.minZ < m.maxZ
  const spanX = r.maxX > m.minX && r.minX < m.maxX
  return {
    west: spanZ ? m.minX - (r.minX - PLAYER_HALF) : Infinity,
    east: spanZ ? (r.maxX + PLAYER_HALF) - m.maxX : Infinity,
    north: spanX ? m.minZ - (r.minZ - PLAYER_HALF) : Infinity,
    south: spanX ? (r.maxZ + PLAYER_HALF) - m.maxZ : Infinity,
  }
}
// 각 면 가운데에 몸을 붙인 로사리 자리(몸 가운데).
function touchPoints(c) {
  const r = rectOf(c)
  return {
    west: [r.minX - PLAYER_HALF, c.zUnits], east: [r.maxX + PLAYER_HALF, c.zUnits],
    north: [c.xUnits, r.minZ - PLAYER_HALF], south: [c.xUnits, r.maxZ + PLAYER_HALF],
  }
}

// 오프라인 걷기 격자(authoredPlacementSafety.test.js와 같은 방식): 실제 로사리 콜라이더(Rapier 층 소품 + 리어카 사각형)를
// 로사리 반폭 + 격자 반 칸만큼 넓혀 막고, 시작점에서 0.1u 격자로 퍼진다.
const STEP = 0.1
function partBounds(collider, part) {
  const rootQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(...collider.rotation))
  const center = new THREE.Vector3(...part.position).applyQuaternion(rootQ).add(new THREE.Vector3(...collider.position))
  const q = rootQ.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...part.rotation)))
  const e = new THREE.Matrix4().makeRotationFromQuaternion(q).elements
  const [a, b, cc] = part.args
  const hx = Math.abs(e[0]) * a + Math.abs(e[4]) * b + Math.abs(e[8]) * cc
  const hz = Math.abs(e[2]) * a + Math.abs(e[6]) * b + Math.abs(e[10]) * cc
  return { id: collider.id, minX: center.x - hx, maxX: center.x + hx, minZ: center.z - hz, maxZ: center.z + hz }
}
function propBoxes(stageId) {
  return getStageObjectColliders(stageId).flatMap((c) => c.parts.map((p) => partBounds(c, p)))
}
function walkGrid(stageId, { withCart = true } = {}) {
  const m = getPlayerMovementBounds(stageId)
  const boxes = [...propBoxes(stageId), ...(withCart ? [{ id: 'cart', ...rectOf(CLASSIC_CART_STALLS[stageId]) }] : [])]
  const margin = PLAYER_HALF + STEP / 2
  const free = (x, z) => x >= m.minX && x <= m.maxX && z >= m.minZ && z <= m.maxZ
    && boxes.every((b) => x < b.minX - margin || x > b.maxX + margin || z < b.minZ - margin || z > b.maxZ + margin)
  const [sx, , sz] = getPlayerStartPosition(stageId)
  expect(free(sx, sz), `${stageId} 시작점`).toBe(true)
  const seen = new Set(['0:0'])
  const queue = [[0, 0]]
  for (let head = 0; head < queue.length; head += 1) {
    const [ix, iz] = queue[head]
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = ix + dx; const nz = iz + dz; const key = `${nx}:${nz}`
      if (seen.has(key) || !free(sx + nx * STEP, sz + nz * STEP)) continue
      seen.add(key); queue.push([nx, nz])
    }
  }
  const points = queue.map(([ix, iz]) => [sx + ix * STEP, sz + iz * STEP])
  return { reachableNear: (x, z, radius) => points.some(([px, pz]) => Math.hypot(px - x, pz - z) <= radius) }
}

// Game.jsx와 같은 카메라(같은 함수·같은 순서): 맵 폭 맞춤 줌, 초점 z 클램프(스6 끝 보이기 포함), 초점 x 클램프(확장 스테이지는 따라감),
// 로사리 몸 화면 안 보정. 렌더 카메라 = PerspectiveCamera fov 30(GameCanvas.jsx).
function gameCameraAt(stageId, px, pz, aspect) {
  const { halfX, halfZ } = getStageBounds(stageId)
  const fov = 30
  const base = getGameplayGroundReach(fov, aspect)
  const fitZoom = base.reachSideNear > halfX ? base.reachSideNear / halfX : 1
  const reachSide = base.reachSideFar / fitZoom
  const plainFz = clampGameplayCameraFocus(pz, base.reachUp / fitZoom, base.reachDown / fitZoom, halfZ)
  const endReveal = getStageCameraEndReveal(stageId, { fov, fitZoom, halfZ, playerZ: pz })
  const fz = endReveal?.focusZ ?? plainFz
  const mapFocusX = ['stage6', 'stage7', 'stage8', 'stage9', 'stage10'].includes(stageId) ? px : clampGameplayCameraFocus(px, reachSide, reachSide, halfX)
  const fx = keepPlayerInsideCameraX({
    focusX: mapFocusX, focusZ: fz, playerX: px, playerY: PLAYER_MESH_WORLD_HEIGHT, playerZ: pz,
    playerHalfWidth: PLAYER_MESH_WORLD_HALF_WIDTH, fov, aspect, zoom: fitZoom,
  })
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 500)
  camera.zoom = endReveal?.zoom ?? fitZoom
  camera.updateProjectionMatrix()
  camera.position.set(fx, GAME_CAMERA_HEIGHT, fz + GAME_CAMERA_BACK)
  camera.lookAt(fx, 0, fz)
  camera.updateMatrixWorld()
  return camera
}
// 세로 폰(9:19.5 · 9:16), 태블릿(3:4), 정사각, 가로(16:9).
const ASPECTS = [9 / 19.5, 9 / 16, 3 / 4, 1, 16 / 9]

beforeEach(() => commitFirebaseStudioRuntime({ propPlacements: {} }, { revision: 0 }))

describe('리어카 자리(기획 §12-3, 2026-12-06 Terry 판정)', () => {
  it('스3·스6 두 곳, 자리·콜라이더·카운터·아저씨 자리', () => {
    expect(STAGES).toEqual(['stage3', 'stage6'])
    for (const id of ['stage1', 'stage2', 'stage4', 'stage5', 'stage7', 'stage8']) expect(getClassicCartStall(id), id).toBeNull()
    const s3 = rectOf(CLASSIC_CART_STALLS.stage3)
    close(s3.minX, -4.6); close(s3.maxX, -3.0); close(s3.minZ, -8.25); close(s3.maxZ, -5.75)
    expect(CLASSIC_CART_STALLS.stage3).toMatchObject({ counterUnits: [-2.7, -7.0], counterRadiusUnits: 1.6, counterRadiusBlocks: 0.4, vendorUnits: [-3.9, -5.2], seatUnits: [-4.15, -5.25] })
    const s6 = rectOf(CLASSIC_CART_STALLS.stage6)
    close(s6.minX, 3.2); close(s6.maxX, 4.8); close(s6.minZ, 4.55); close(s6.maxZ, 7.05)
    expect(CLASSIC_CART_STALLS.stage6).toMatchObject({ counterUnits: [2.9, 5.8], counterRadiusUnits: 1.6, counterRadiusBlocks: 0.4, vendorUnits: [4.2, 7.7], seatUnits: [4.35, 7.55] })
    for (const c of Object.values(CLASSIC_CART_STALLS)) {
      // 모델(createClassicCartScene)이 놓는 아저씨 자리·앉는 자리 = 데이터 값 — 콜라이더 가운데 기준 로컬 값이라 리어카와 같이 움직인다.
      const setup = CLASSIC_CART_STAGE_SETUP[c.stageId]
      const rect = { x: c.xUnits, z: c.zUnits }
      const home = classicCartLocalToWorld(rect, setup.yaw, setup.vendorLocal[0], setup.vendorLocal[1])
      const seat = classicCartLocalToWorld(rect, setup.yaw, setup.seatLocal[0], setup.seatLocal[1])
      close(home.x, c.vendorUnits[0]); close(home.z, c.vendorUnits[1]); close(seat.x, c.seatUnits[0]); close(seat.z, c.seatUnits[1])
      // 카운터 지점 = 카운터 쪽(모델 로컬 +z = 월드 (sin yaw, cos yaw)) 면에서 0.3u 바깥
      const fx = Math.round(Math.sin(setup.yaw)); const fz = Math.round(Math.cos(setup.yaw))
      close(c.counterUnits[0], c.xUnits + fx * (c.halfXUnits + 0.3)); close(c.counterUnits[1], c.zUnits + fz * (c.halfZUnits + 0.3))
      // 블록 값 = 단위 / 4
      close(c.xBlocks * 4, c.xUnits); close(c.zBlocks * 4, c.zUnits); close(c.halfXBlocks * 4, c.halfXUnits); close(c.halfZBlocks * 4, c.halfZUnits)
    }
  })

  it.each(STAGES)('%s: 로사리 몸이 리어카에 닿는다 — 이동 한계 데이터로 잰 닿음 간격 ≤ 0인 면이 있고(네 면 모두), 접촉 여유 안이다', (stageId) => {
    const c = CLASSIC_CART_STALLS[stageId]
    const gaps = touchGaps(stageId, c)
    expect(Math.min(...Object.values(gaps)), JSON.stringify(gaps)).toBeLessThanOrEqual(0)
    for (const [side, gap] of Object.entries(gaps)) expect(gap, side).toBeLessThanOrEqual(0)
    // 면에 몸을 붙인 자리의 몸 가운데는 콜라이더에서 0.136u — 닿음 판정 여유(0.272u, breakableStallRuntime isNearRect) 안.
    expect(PLAYER_HALF).toBeLessThan(BUNGEOPPANG_STALL_RULES.playerContactPadUnits)
  })

  it.each(STAGES)('%s: 리어카와 이동 한계선 사이에 로사리 지름보다 좁은 홈(예전 모서리 끼임)이 없다 — 네 면 모두 개방 통로', (stageId) => {
    const c = CLASSIC_CART_STALLS[stageId]
    const gaps = clampGaps(stageId, c)
    for (const [side, gap] of Object.entries(gaps)) {
      expect(gap > 0 && gap < ROSARI_DIAMETER, `${side} ${gap}`).toBe(false)
      expect(gap, `${side} 개방(≥ 0.847)`).toBeGreaterThanOrEqual(OPEN_GAP_MIN)
    }
    // 이웃 소품과도 로사리만 들어가는 틈(0.272 ~ 0.847)이 없다(stageObjectColliders.test.js 이웃 포켓 규칙과 같은 판정).
    const r = rectOf(c)
    for (const b of propBoxes(stageId)) {
      const dx = Math.max(b.minX - r.maxX, r.minX - b.maxX)
      const dz = Math.max(b.minZ - r.maxZ, r.minZ - b.maxZ)
      const gap = Math.max(dx, dz)
      expect(gap >= SEALED_GAP_MAX && gap < OPEN_GAP_MIN, `${b.id} gap=${gap.toFixed(3)}`).toBe(false)
      expect(gap, `${b.id} 겹침`).toBeGreaterThan(0)
    }
  })

  it.each(STAGES)('%s: 걷기 격자 — 시작점에서 리어카 네 면·카운터에 걸어서 가고, 리어카 없을 때 가던 퀘스트 자리는 리어카가 있어도 간다', (stageId) => {
    const c = CLASSIC_CART_STALLS[stageId]
    const { reachableNear } = walkGrid(stageId)
    const { reachableNear: reachableWithoutCart } = walkGrid(stageId, { withCart: false })
    // 격자는 콜라이더를 반 칸(0.05u) 더 넓혀 막으므로 면에 붙은 자리(면 + 0.136u)의 가장 가까운 칸은 최대 1.5칸(0.15u) 떨어진다.
    const near = STEP * 1.5 + 1e-6
    for (const [side, [x, z]] of Object.entries(touchPoints(c))) expect(reachableNear(x, z, near), side).toBe(true)
    expect(reachableNear(c.counterUnits[0], c.counterUnits[1], near), 'counter').toBe(true)
    const placements = getStageObjectPlacements(stageId)
    for (const quest of getStageQuestDefinitions(stageId)) {
      for (const key of ['giver', 'itemTarget', 'completion']) {
        const target = getQuestTargetPosition(stageId, quest.id, quest[key], placements)
        const radius = key === 'giver' || (key === 'completion' && quest.completion.kind === 'return') ? STUDENT_DIALOGUE_RADIUS : QUEST_ITEM_INTERACTION_RADIUS
        // (스3 전광판 설치 자리 (−4.8, −17.6)는 이동 한계 z −15.2 밖이라 이 격자로는 리어카와 상관없이 닿지 않는다 — 비교만 한다.)
        const x = target.position[0]; const z = target.position[2]
        if (reachableWithoutCart(x, z, radius)) expect(reachableNear(x, z, radius), `${quest.id}/${key}`).toBe(true)
      }
    }
  })

  it.each(STAGES)('%s: 카운터에 서면 상점 판정이 이 리어카를 찾고, 시작점·맵 가운데에서는 안 뜬다', (stageId) => {
    const c = CLASSIC_CART_STALLS[stageId]
    const m = getPlayerMovementBounds(stageId)
    const [cx, cz] = c.counterUnits
    expect(cx >= m.minX && cx <= m.maxX && cz >= m.minZ && cz <= m.maxZ).toBe(true)
    expect(findSellerInRange(stageId, { x: cx, y: 0, z: cz })?.shopId).toBe(CLASSIC_CART_SHOP_ID)
    // 카운터 면에 몸을 붙인 자리에서도 뜬다
    const r = rectOf(c)
    const face = cx > c.xUnits ? [r.maxX + PLAYER_HALF, c.zUnits] : [r.minX - PLAYER_HALF, c.zUnits]
    expect(findSellerInRange(stageId, { x: face[0], y: 0, z: face[1] })?.shopId).toBe(CLASSIC_CART_SHOP_ID)
    const [sx, , sz] = getPlayerStartPosition(stageId)
    expect(findSellerInRange(stageId, { x: sx, y: 0, z: sz })).toBeNull()
    expect(findSellerInRange(stageId, { x: 0, y: 0, z: 0 })).toBeNull()
  })

  it('스3: 리어카가 코트(로사리 이동 범위) 안이고 스3 소품 규칙(가운데 전투 구역 밖, 원점 간격 3u)을 지킨다', () => {
    const m = getPlayerMovementBounds('stage3')
    const r = rectOf(CLASSIC_CART_STALLS.stage3)
    expect(r.minX >= m.minX && r.maxX <= m.maxX && r.minZ >= m.minZ && r.maxZ <= m.maxZ).toBe(true)
    // 가운데 전투 구역 |x| < 3.6 · |z| < 5.5 (stageObjectPlacements.test.js · stageObjectColliders.test.js)
    const overlapsCore = r.minX < 3.6 && r.maxX > -3.6 && r.minZ < 5.5 && r.maxZ > -5.5
    expect(overlapsCore).toBe(false)
    expect(Math.abs(CLASSIC_CART_STALLS.stage3.xUnits)).toBeGreaterThanOrEqual(3.6)
  })

  it.each(STAGES)('%s: 카메라 — 로사리가 카운터·네 면 어디에 서도 리어카(높이 1.9u까지) 전체가 화면 안이다(세로 폰 ~ 가로, 줌·클램프 그대로)', (stageId) => {
    const c = CLASSIC_CART_STALLS[stageId]
    const r = rectOf(c)
    const corners = []
    for (const x of [r.minX, r.maxX]) for (const z of [r.minZ, r.maxZ]) for (const y of [0, CLASSIC_CART_HEIGHT]) corners.push(new THREE.Vector3(x, y, z))
    const m = getPlayerMovementBounds(stageId)
    const stands = [c.counterUnits, ...Object.values(touchPoints(c))].map(([x, z]) => [Math.min(m.maxX, Math.max(m.minX, x)), Math.min(m.maxZ, Math.max(m.minZ, z))])
    for (const aspect of ASPECTS) {
      for (const [px, pz] of stands) {
        const camera = gameCameraAt(stageId, px, pz, aspect)
        for (const v of corners) {
          const p = v.clone().project(camera)
          expect(Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1, `aspect ${aspect.toFixed(3)} rosari (${px.toFixed(2)}, ${pz.toFixed(2)}) corner (${v.x}, ${v.y}, ${v.z}) ndc (${p.x.toFixed(3)}, ${p.y.toFixed(3)})`).toBe(true)
        }
      }
    }
  })

  it('스6: 계주 대열 지점(track_lanes 12점)·남쪽 골대와 겹치지 않는다', () => {
    const r = rectOf(CLASSIC_CART_STALLS.stage6)
    const radius = 0.28 * 4 / 3 // E21 몸 반경(expansionSpawns bodyRadius, scale 1)
    const lanes = [...TRACK_LANE_POINTS, ...TRACK_LANE_POINTS.map(([x, z]) => [x, z + TRACK_LANE_SECOND_LAP_Z_OFFSET])]
    for (const [x, z] of lanes) {
      const dx = Math.max(r.minX - x, 0, x - r.maxX); const dz = Math.max(r.minZ - z, 0, z - r.maxZ)
      expect(Math.hypot(dx, dz), `${x},${z}`).toBeGreaterThan(radius)
    }
  })
})

describe('배치(장애물)', () => {
  it('스3·스6에 리어카 장애물 하나씩(breakable), Rapier 층은 건너뛰고(컴포넌트가 가짐) 좀비·스폰·사선 장애물에는 들어간다', () => {
    for (const stageId of STAGES) {
      const c = CLASSIC_CART_STALLS[stageId]
      const p = getStageObjectPlacements(stageId)
      expect(p.filter((x) => x.breakable).map((x) => x.id), stageId).toEqual([c.id])
      expect(getStageObjectColliders(stageId).some((x) => x.id === `${c.id}-collider`), stageId).toBe(false)
      const o = getStageObjectSightObstacles(stageId).find((x) => x.id === c.id)
      expect([o.x, o.z, o.halfX, o.halfZ]).toEqual([c.xUnits, c.zUnits, c.halfXUnits, c.halfZUnits])
    }
    for (const stageId of ['stage1', 'stage2', 'stage4', 'stage5']) expect(getStageObjectPlacements(stageId).some((x) => x.breakable), stageId).toBe(false)
    expect(getClassicCartPlacements('stage7')).toEqual([])
  })

  it('스3: 그래픽 스튜디오 오버라이드가 있어도 리어카는 붙고, 스튜디오 씨앗(기본 배치)에는 없다', () => {
    const override = [{ id: 'stage3-bench-west-long', type: 'gymBench', position: [-5.7, 0, -2.8], rotation: [0, Math.PI / 2, 0], scale: 1.08 }]
    commitFirebaseStudioRuntime({ propPlacements: { stage3: override } }, { revision: 1 })
    const p = getStageObjectPlacements('stage3')
    expect(p.map((x) => x.id)).toEqual(['stage3-bench-west-long', 'exp_s3_bungeoppang_cart'])
  })

  it('스6 탈출구(정문 앵커)·결승 테이프 자리는 그대로(0, 10.5)', () => {
    const anchor = getStageConfig('stage6').portalAnchor
    expect([anchor.x, anchor.z]).toEqual([0, 10.5])
    for (const player of [{ x: 0, z: 0 }, { x: 6, z: 2 }, { x: -6, z: -9 }, { x: 5.5, z: 12 }, { x: 4, z: 8 }]) {
      const [x, , z] = pickPortalPosition('stage6', player, () => 0.5)
      expect([x, z]).toEqual([0, 10.5])
    }
  })

  it('스3 무작위 탈출구 1,000번: 탈출구 가운데가 리어카 콜라이더(+ 로사리 반폭) 위에 열리지 않는다', () => {
    const r = rectOf(CLASSIC_CART_STALLS.stage3)
    let seed = 3303
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
    const m = getPlayerMovementBounds('stage3')
    for (let k = 0; k < 1000; k += 1) {
      const player = { x: m.minX + rand() * (m.maxX - m.minX), z: m.minZ + rand() * (m.maxZ - m.minZ) }
      const [x, , z] = pickPortalPosition('stage3', player, rand)
      const inside = x > r.minX - PLAYER_HALF && x < r.maxX + PLAYER_HALF && z > r.minZ - PLAYER_HALF && z < r.maxZ + PLAYER_HALF
      expect(inside, `${k}: (${x.toFixed(2)}, ${z.toFixed(2)})`).toBe(false)
    }
  })
})

describe('파는 것(기획 §12-4)', () => {
  it('스3: 붕어빵 HP +18 · 3골드 · 판당 1(기획 §12-4 값, 한도는 스6 balanceqa 측정으로 1)', () => {
    const s3 = getStageShopSeller('stage3', CLASSIC_CART_SHOP_ID)
    expect(s3).toMatchObject({ kind: 'stall', stallId: 'exp_s3_bungeoppang_cart', hasVendor: true, interactionRadiusUnits: 1.6, position: { x: -2.7, z: -7.0 } })
    expect(s3.itemIds).toEqual(['bungeoppang'])
    expect(getSellerShopItem(s3, 'bungeoppang')).toMatchObject({ priceGold: 3, limitPerRun: 1, effect: { kind: 'heal', hp: 18 } })
    expect(getStageShopSellers('stage3')).toHaveLength(1)
  })

  it('스6: 붕어빵 HP +24 · 4골드 · 1, 어묵 국물 초당 +0.5 × 30초 · 3골드 · 1', () => {
    const s6 = getStageShopSeller('stage6', CLASSIC_CART_SHOP_ID)
    expect(s6).toMatchObject({ kind: 'stall', stallId: 'exp_s6_bungeoppang_cart', hasVendor: true, interactionRadiusUnits: 1.6, position: { x: 2.9, z: 5.8 } })
    expect(s6.itemIds).toEqual(['bungeoppang', 'fishcakeBroth'])
    expect(getSellerShopItem(s6, 'bungeoppang')).toMatchObject({ priceGold: 4, limitPerRun: 1, effect: { kind: 'heal', hp: 24 } })
    expect(getSellerShopItem(s6, 'fishcakeBroth')).toMatchObject({ priceGold: 3, limitPerRun: 1, effect: { kind: 'buff', stat: 'regen', value: 0.5, durationMs: 30_000 }, saleExtraAllowed: false })
    // 판매처는 스테이지마다 리어카 하나뿐, 다른 스1·2·4·5·7은 상점 없음
    expect(getStageShopSellers('stage6')).toHaveLength(1)
    for (const id of ['stage1', 'stage2', 'stage4', 'stage5', 'stage7']) expect(hasStageShops(id), id).toBe(false)
    expect(hasStageShops('stage3')).toBe(true)
  })

  it('스8 품목 값은 한 글자도 바뀌지 않는다(같은 itemId의 리어카 값과 별개)', () => {
    expect(STAGE_SHOP_ITEMS.bungeoppang).toMatchObject({ priceGold: 3, limitPerRun: 2, effect: { kind: 'heal', hp: 20 } })
    expect(STAGE_SHOP_ITEMS.fishcakeBroth).toMatchObject({ priceGold: 4, limitPerRun: 2, effect: { kind: 'buff', stat: 'regen', value: 1, durationMs: 30_000 } })
    const king = getStageShopSeller('stage8', 'kingBungeoppang')
    expect(king.items).toBeUndefined()
    expect(getSellerShopItem(king, 'bungeoppang')).toBe(STAGE_SHOP_ITEMS.bungeoppang)
    expect(getSellerShopItem(getStageShopSeller('stage8', 'redPocha'), 'fishcakeBroth')).toBe(STAGE_SHOP_ITEMS.fishcakeBroth)
    expect(getStageShopSellers('stage8')).toHaveLength(6)
  })
})

describe('부서짐·격노·덮개 규칙(스7 값 공유)', () => {
  it('stage3·stage6 = 스7 객체 그대로(로사리·좀비 모두 깎음) + 205초 덮개, 205초 = 그 판 마틸다 예고', () => {
    for (const stageId of STAGES) {
      const r = STALL_STAGE_RULES[stageId]
      expect(r.stall).toBe(BUNGEOPPANG_STALL_RULES)
      expect(r.rage).toBe(BUNGEOPPANG_VENDOR_RAGE)
      expect(r.stall).toBe(STALL_STAGE_RULES.stage7.stall)
      expect(r).toMatchObject({ shutterSec: 205, regularMaxBarrages: null, stallDamagers: STALL_DAMAGERS.ALL })
    }
    expect(BUNGEOPPANG_STALL_RULES).toMatchObject({ maxHp: 30, contactDamage: 1, contactCooldownMs: 1000 })
    expect(BUNGEOPPANG_VENDOR_RAGE).toMatchObject({ enrageSec: 0.6, chaseSpeedMultiplier: 1.6, telegraphSec: 0.2, areaRadiusUnits: 1.2, maxBarrages: 2, rageMaxSec: 12 })
    expect(STALL_STAGE_RULES.stage6.shutterSec).toBe(EXPANSION_STAGES.stage6.matildaWarningSec)
    expect(STALL_STAGE_RULES.stage3.shutterSec).toBe(getStageConfig('stage3').matildaWarningSec)
    expect(STALL_STAGE_RULES.stage3.shutterSec).toBe(MATILDA_WARNING_SEC)
  })

  it('상점도 205초에 닫힌다(스8 셔터와 같은 판정), 스8 셔터는 그대로', () => {
    for (const stageId of ['stage3', 'stage6', 'stage8']) {
      expect(isShopShutterDown(stageId, 204.99), stageId).toBe(false)
      expect(isShopShutterDown(stageId, 205), stageId).toBe(true)
    }
    for (const stageId of ['stage1', 'stage2', 'stage4', 'stage5', 'stage7']) expect(isShopShutterDown(stageId, 230), stageId).toBe(false)
  })
})
