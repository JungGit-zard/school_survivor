// 부서지는 노점의 로사리 콜라이더(N개). 서 있는 노점마다 고정 RigidBody 하나(사각형 = 장애물 사각형, 높이 1.2u),
// 부서지면 그 노점 것만 빠진다. 좀비·스폰·무기 사선 쪽은 stageObjectColliders.js의 breakable 장애물이 같은 순간 은퇴한다.
// 스7 붕어빵 노점(1개)과 스8 주인 있는 노점(4개)이 함께 쓴다 — StageObjectColliderLayer는 breakable을 건너뛴다.
import { CuboidCollider, RigidBody } from '@react-three/rapier'

/** rects: [{ id, x, z, halfX, halfZ }], brokenIds: Set<id>. */
export default function BreakableStallColliders({ rects, brokenIds, gameKey }) {
  return rects.map((r) => (brokenIds.has(r.id) ? null : (
    <RigidBody key={`${gameKey}:${r.id}:stall-collider`} type="fixed" position={[r.x, 0, r.z]} colliders={false} restitution={0} friction={1}>
      <CuboidCollider args={[r.halfX, 0.6, r.halfZ]} position={[0, 0.6, 0]} />
    </RigidBody>
  )))
}
