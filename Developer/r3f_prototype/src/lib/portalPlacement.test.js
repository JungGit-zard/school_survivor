import { beforeAll, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import { getPortalApproachPath, getPortalBlockers, getPortalPlacementBounds, getPortalSideLaneDetour, getWalkableCells, isPortalSegmentClear, pickPortalPosition } from './portalPlacement.js'
import { getPlayerMovementBounds, clampPlayerPosition } from './playerMovementBounds.js'
import { getStageBounds, getStageConfig } from './stageConfig.js'
import { getStageObjectColliders } from '../components/StageObjects/stageObjectColliders.js'
import { clampGameplayCameraFocus, getGameplayGroundReach, keepPlayerInsideCameraX } from './gameCameraFraming.js'
import { PLAYER_MESH_WORLD_HALF_WIDTH, PLAYER_MESH_WORLD_HEIGHT } from './characterVisualScale.js'

beforeAll(async () => { await RAPIER.init() })

function createPhysicalStage(stageId) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  for (const { position, rotation, parts } of getStageObjectColliders(stageId)) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed()
      .setTranslation(...position).setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation))))
    for (const part of parts) world.createCollider(RAPIER.ColliderDesc.cuboid(...part.args)
      .setTranslation(...part.position)
      .setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(...part.rotation))).setFriction(1), body)
  }
  const { halfX, halfZ } = getStageBounds(stageId)
  for (const [x, z, hx, hz] of [[0, halfZ, halfX, .5], [0, -halfZ, halfX, .5], [halfX, 0, .5, halfZ], [-halfX, 0, .5, halfZ]]) {
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, .5, hz).setTranslation(x, .5, z))
  }
  const player = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, .32, 0).lockRotations().setLinearDamping(10))
  world.createCollider(RAPIER.ColliderDesc.cuboid(.136, .32, .136), player)
  return { world, player }
}

function projectAtArrival(stageId, aspect, point) {
  const camera = new THREE.PerspectiveCamera(30, aspect, .1, 1000)
  const base = getGameplayGroundReach(camera.fov, aspect)
  const { halfX, halfZ } = getStageBounds(stageId)
  const zoom = Math.max(1, base.reachSideNear / halfX)
  const fz = clampGameplayCameraFocus(point.z, base.reachUp / zoom, base.reachDown / zoom, halfZ)
  const fx = keepPlayerInsideCameraX({ focusX: clampGameplayCameraFocus(point.x, base.reachSideFar / zoom, base.reachSideFar / zoom, halfX),
    focusZ: fz, playerX: point.x, playerY: .32 + PLAYER_MESH_WORLD_HEIGHT, playerZ: point.z,
    playerHalfWidth: PLAYER_MESH_WORLD_HALF_WIDTH, fov: 30, aspect, zoom })
  camera.zoom = zoom
  camera.updateProjectionMatrix()
  camera.position.set(fx, 17, fz + 17)
  camera.lookAt(fx, 0, fz)
  camera.updateMatrixWorld()
  return new THREE.Vector3(point.x, .05, point.z).project(camera)
}

describe('portal reachability against the real movement/collider contract', () => {
  it.each(['stage1', 'stage2', 'stage3'])('uses the stricter north movement edge, not map inset alone: %s', (stageId) => {
    const movement = getPlayerMovementBounds(stageId)
    const portal = getPortalPlacementBounds(stageId)
    expect(portal.minZ).toBeGreaterThan(movement.minZ)
    expect(portal.maxZ).toBeLessThan(movement.maxZ)
    console.info('PORTAL_LIMITS', JSON.stringify({ stageId, movement, portal }))
  })

  // Four corner requests paired with wide/tall/extreme aspect ratios, not a
  // combinatorial screen matrix. Actual Rapier dynamic movement, no teleport.
  it.each([
    ['stage1', 0, 0, 9 / 16], ['stage2', 1, 0, 16 / 9],
    ['stage3', 0, 1, 9 / 32], ['stage3', 1, 1, 32 / 9],
  ])('walks into activation through physical props/walls: %s corner %s,%s aspect %s', (stageId, rx, rz, aspect) => {
    const from = { x: 0, z: 0 }
    let call = 0
    const pos = pickPortalPosition(stageId, from, () => [rx, rz][call++ % 2])
    const target = { x: pos[0], z: pos[2] }
    const route = getPortalApproachPath(from, target, getPortalBlockers(stageId))
    expect(route).not.toBeNull()
    expect(Math.hypot(target.x, target.z)).toBeGreaterThanOrEqual(5)
    const { world, player } = createPhysicalStage(stageId)
    try {
      for (const waypoint of route.slice(1)) {
        let reached = false
        for (let frame = 0; frame < 1500; frame++) {
          const t = player.translation()
          const dx = waypoint.x - t.x, dz = waypoint.z - t.z
          const distance = Math.hypot(dx, dz)
          if (distance < .04) { reached = true; break }
          const speed = Math.min(3, distance * 60)
          player.setLinvel({ x: dx / distance * speed, y: 0, z: dz / distance * speed }, true)
          world.step()
          const next = player.translation()
          const bounded = clampPlayerPosition(stageId, next)
          // The certified route must not need the player's corrective clamp.
          expect(next.x).toBeCloseTo(bounded.x, 4)
          expect(next.z).toBeCloseTo(bounded.z, 4)
        }
        expect(reached).toBe(true)
      }
      const end = player.translation()
      expect(Math.hypot(end.x - target.x, end.z - target.z)).toBeLessThan(.6)
      const ndc = projectAtArrival(stageId, aspect, target)
      expect(Math.abs(ndc.x)).toBeLessThan(1)
      expect(Math.abs(ndc.y)).toBeLessThan(1)
      console.info('PORTAL_CONTACT', JSON.stringify({ stageId, aspect, target, end, ndc: ndc.toArray(), legs: route.length - 1 }))
    } finally { world.free() }
  })

  it('rejects an empty target pocket separated by a full blocking wall', () => {
    const wall = [{ minX: -.5, maxX: .5, minZ: -10, maxZ: 10 }]
    expect(getPortalApproachPath({ x: -2, z: 0 }, { x: 2, z: 0 }, wall)).toBeNull()
    // Center-only checks miss this: endpoints clear, segment crosses blocker.
    expect(isPortalSegmentClear({ x: -2, z: 0 }, { x: -2, z: 1 }, wall)).toBe(true)
  })

  it('certifies a bent path without cutting the collider corner', () => {
    const blocks = [{ minX: -.5, maxX: .5, minZ: -.5, maxZ: .5 }]
    const from = { x: -2, z: -1 }, to = { x: 2, z: 1 }
    expect(isPortalSegmentClear(from, to, blocks)).toBe(false)
    const route = getPortalApproachPath(from, to, blocks)
    expect(route).toHaveLength(3)
    expect(route.slice(1).every((p, i) => isPortalSegmentClear(route[i], p, blocks))).toBe(true)
  })

  it('recovers deterministically after all 40 random samples fail', () => {
    const player = { x: 0, z: 0 }
    const pos = pickPortalPosition('stage1', player, () => .5)
    const target = { x: pos[0], z: pos[2] }
    expect(Math.hypot(target.x, target.z)).toBeGreaterThanOrEqual(5)
    expect(getPortalApproachPath(player, target, getPortalBlockers('stage1'))).not.toBeNull()
  })
  // Stage 5 「중앙 현관 문 앞」 고정 앵커(스펙 §3-6). 앵커 → 왼쪽(−2.5u) → 오른쪽(+2.5u) 순서로 기존 acceptable()을 통과한
  // 첫 후보를 쓴다. 플레이어 위치는 책상 섬 프롭이 있든 없든(threemini 배치 병행 작업) 같은 결과가 나오는 통로를 고른다:
  // 서쪽 벽 레인 x −7 → 앞 통로 z −11.4로 꺾는 L자 경로, 앞 통로 위 좌우 이동.
  describe('Stage 5 portal anchor', () => {
    const neverRandom = () => { throw new Error('anchor must win before random sampling') }

    it('places the exit on the main-entrance anchor (0, −11.4) when the player is far away', () => {
      expect(getStageConfig('stage5').portalAnchor).toEqual({ x: 0, z: -11.4 })
      const player = { x: -7, z: 12 }
      const pos = pickPortalPosition('stage5', player, neverRandom)
      expect(pos).toEqual([0, 0.05, -11.4])
      expect(getPortalApproachPath(player, { x: 0, z: -11.4 }, getPortalBlockers('stage5'))).not.toBeNull()
    })

    it('falls back to the left side candidate when the anchor is within 5u of the player', () => {
      // (4, −11.4)에서 앵커까지 4u < 5u → 탈락, 왼쪽 (−2.5, −11.4)까지 6.5u → 채택.
      expect(pickPortalPosition('stage5', { x: 4, z: -11.4 }, neverRandom)).toEqual([-2.5, 0.05, -11.4])
    })

    it('falls back to the right side candidate when anchor and left are both too close', () => {
      // (−4, −11.4): 앵커 4u, 왼쪽 1.5u 탈락 → 오른쪽 (2.5, −11.4) 6.5u 채택.
      expect(pickPortalPosition('stage5', { x: -4, z: -11.4 }, neverRandom)).toEqual([2.5, 0.05, -11.4])
    })

    it('keeps the anchor inside the portal placement rectangle', () => {
      const b = getPortalPlacementBounds('stage5')
      expect(-11.4).toBeGreaterThanOrEqual(b.minZ)
      expect(-11.4).toBeLessThanOrEqual(b.maxZ)
      expect(-2.5).toBeGreaterThanOrEqual(b.minX)
      expect(2.5).toBeLessThanOrEqual(b.maxX)
    })

    it('leaves anchor-less stages on the old random path', () => {
      expect(getStageConfig('stage4').portalAnchor).toBeUndefined()
      let calls = 0
      pickPortalPosition('stage4', { x: 0, z: 0 }, () => { calls += 1; return 0.5 })
      expect(calls).toBeGreaterThan(0)
    })
  })

  // Stage 6 정문(+Z 아래 끝) 고정 앵커: 플레이어 최소 거리 규칙 없이 접근 경로만 본다. stage7~10은 무작위 그대로.
  describe('Stage 6 gate anchor', () => {
    it('플레이어가 어디 있든(경로가 있으면) 정문 안쪽 (0, 10.5)에 연다(2026-11-18 축소 전 16.5)', () => {
      expect(pickPortalPosition('stage6', { x: 0, z: -10 }, () => { throw new Error('no random') })).toEqual([0, 0.05, 10.5])
      expect(pickPortalPosition('stage6', { x: 1, z: 13 }, () => { throw new Error('no random') })).toEqual([0, 0.05, 10.5])
      const b = getPortalPlacementBounds('stage6')
      expect(10.5).toBeLessThanOrEqual(b.maxZ)
      // (0, −10)(플레이어 이동 위 끝)은 두 골대와 일직선이라 L자 경로가 막힌다 → 좌우 끝 세로 통로 우회로 인증한다.
      const blockers = getPortalBlockers('stage6')
      expect(getPortalApproachPath({ x: 0, z: -10 }, { x: 0, z: 10.5 }, blockers)).toBeNull()
      expect(getPortalSideLaneDetour({ x: 0, z: -10 }, { x: 0, z: 10.5 }, blockers, b)).toHaveLength(4)
    })

    // 2026-11-29: stage7(학교 앞 마을)은 니쿠오 바이크 고정 앵커(0, 12.5)를 쓴다. stage8(새싹 상점가)은 2026-12-06부터 늘 남문 앵커(portalAnchorAlways,
    // portalPlacement.stage8.test.js) — 모드 없는 초안 예시는 stage9.
    it('stage9는 앵커 좌표가 있어도 portalMode가 없어 무작위 배치를 쓴다', () => {
      let calls = 0
      pickPortalPosition('stage9', { x: 0, z: 0 }, () => { calls += 1; return 0.37 })
      expect(calls).toBeGreaterThan(0)
    })
    it('stage8은 콜라이더 안 (0, 0)에서도 난수 없이 남문 앵커', () => {
      expect(pickPortalPosition('stage8', { x: 0, z: 0 }, () => { throw new Error('no random') })).toEqual([0, 0.05, 14.5])
    })
  })
})

describe('로사리가 프롭에 붙어 서 있을 때의 출구 자리', () => {
  it('실측 자리(스7 7.36, 7.77)에서 출구가 발밑이 아니라 고정 출구에 열린다', () => {
    const [x, , z] = pickPortalPosition('stage7', { x: 7.36, z: 7.77 })
    expect([x, z]).toEqual([0, 12.5])
  })

  it.each(['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7', 'stage8'])('%s: 프롭 옆면에 닿은 자리에서 출구가 발밑에 열리지 않는다', (stageId) => {
    const blockers = getPortalBlockers(stageId)
    const bounds = getPlayerMovementBounds(stageId)
    const onRosari = []
    for (const box of blockers) {
      const midX = (box.minX + box.maxX) / 2
      const midZ = (box.minZ + box.maxZ) / 2
      for (const [x, z] of [[box.minX + 0.01, midZ], [box.maxX - 0.01, midZ], [midX, box.minZ + 0.01], [midX, box.maxZ - 0.01]]) {
        if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) continue
        if (blockers.some((other) => other !== box && x > other.minX && x < other.maxX && z > other.minZ && z < other.maxZ)) continue
        const [px, , pz] = pickPortalPosition(stageId, { x, z })
        if (px === x && pz === z) onRosari.push([x, z])
      }
    }
    expect(onRosari).toEqual([])
  })

  it.each(['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7', 'stage8'])('%s: 프롭에 붙은 어느 자리에서든 로사리가 실제로 걸어서 출구에 닿는다', (stageId) => {
    // 여유 없이 로사리 몸 크기만큼만 넓힌 상자(실제로 부딪히는 자리) 위에서 걸어 본다.
    const solid = getPortalBlockers(stageId).map((b) => ({ minX: b.minX + 0.03, maxX: b.maxX - 0.03, minZ: b.minZ + 0.03, maxZ: b.maxZ - 0.03 }))
    const bounds = getPlayerMovementBounds(stageId)
    const free = ([x, z]) => x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ
      && !solid.some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ)
    const spots = solid.flatMap((b) => {
      const midX = (b.minX + b.maxX) / 2
      const midZ = (b.minZ + b.maxZ) / 2
      return [[b.minX - 0.005, midZ], [b.maxX + 0.005, midZ], [midX, b.minZ - 0.005], [midX, b.maxZ + 0.005]].filter(free)
    })
    const areas = []
    const failed = spots.filter(([x, z]) => {
      const [px, , pz] = pickPortalPosition(stageId, { x, z })
      let area = areas.find((cells) => cells.some((c) => Math.hypot(c.x - x, c.z - z) < 0.05))
      if (!area) areas.push(area = getWalkableCells({ x, z }, solid, bounds))
      return !area.some((c) => Math.hypot(c.x - px, c.z - pz) <= 0.4)
    })
    expect(spots.length).toBeGreaterThan(0)
    expect(failed).toEqual([])
  }, 60_000)
})
