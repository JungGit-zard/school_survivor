// 부서지는 노점의 로사리 콜라이더(N개). 서 있는 노점마다 고정 RigidBody 하나(사각형 = 장애물 사각형, 높이 1.2u),
// 부서지면 그 노점 것만 빠진다. 좀비·스폰·무기 사선 쪽은 stageObjectColliders.js의 breakable 장애물이 같은 순간 은퇴한다.
// 스7 붕어빵 노점(1개)과 스8 주인 있는 노점(4개)이 함께 쓴다 — StageObjectColliderLayer는 breakable을 건너뛴다.
// 2026-12-09 스8 배치 A2: 돈 노점은 회전 상자 — 회전 = rect.rotationY(있으면) 아니면 장애물 데이터 yawDeg(getExpansionObstacleRotationY, 없으면 0).
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { getExpansionObstacleRotationY } from '../lib/expansionContent.js'

/** rects: [{ id, x, z, halfX, halfZ, rotationY? }], brokenIds: Set<id>. */
export default function BreakableStallColliders({ rects, brokenIds, gameKey }) {
  return rects.map((r) => (brokenIds.has(r.id) ? null : (
    <RigidBody key={`${gameKey}:${r.id}:stall-collider`} type="fixed" position={[r.x, 0, r.z]} rotation={[0, stallRectRotationY(r), 0]} colliders={false} restitution={0} friction={1}>
      <CuboidCollider args={[r.halfX, 0.6, r.halfZ]} position={[0, 0.6, 0]} />
    </RigidBody>
  )))
}

// 노점 사각형의 회전(라디안, three.js rotation.y). breakableStallRuntime.js가 닿음 검사에 같은 값을 쓴다.
function stallRectRotationY(r) {
  return Number.isFinite(r?.rotationY) ? r.rotationY : getExpansionObstacleRotationY(r?.id)
}
