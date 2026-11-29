// 스테이지 6 "방치된 큰 공" 물리 — XZ 평면 원(공) 물리 한 스텝. 2026-11-29, levelmini.
//
// Terry 11-29: "큰 공은 공을 굴리는 좀비가 굴리고, 스테이지에 방치되면 물리엔진 넣어서 좀비와 로자리에게 닿으면 굴러다니게."
//              "굴러간 뒤 방치되는 공을 로자리가 다시 밀면 굴러가는데, 이때는 좀비들이 닿아도 밀려나서 자리만 바뀐다."
//              "큰 공이 공격력을 가지는 순간은 공굴리기 좀비가 굴렸을 때만이다."
// → 이 모듈은 피해를 전혀 다루지 않는다(피해 값·콜백 없음). 공굴리기 대장의 굴림(피해 있음)은 novelZombie2Behavior가 따로 진행하고,
//   굴림이 끝나 바닥에 놓인 공·대장이 죽어 남은 공만 여기로 온다.
//
// 순수 함수 + typed array. 프레임 경로에서 객체를 새로 만들지 않는다(out 인자에 채운다). Math.random() 없음. three·React 의존 없음.
// 단위: 위치 u(1블록 = 4u), 속도 u/s, 시간 초.

export const LOOSE_BALL = Object.freeze({
  maxBalls: 4,             // 동시에 바닥에 있는 공 상한(넘으면 가장 오래된 공이 사라진다 — 폰 성능)
  radius: 0.9,             // = E104_BALL.ballRadius(지름 1.8u, 0.45블록)
  friction: 2.4,           // 구름 감속 u/s² — 5u/s로 밀린 공은 약 2.1초 · 5.2u(1.3블록) 굴러 멈춘다
  stopSpeed: 0.05,         // 이보다 느리면 멈춤
  maxSpeed: 9,             // 공 최고 속도(u/s)
  wallRestitution: 0.6,    // 맵 끝·장애물에서 튕길 때 남는 속도 비율
  ballRestitution: 0.85,   // 공끼리 부딪칠 때
  bodyRestitution: 0.3,    // 서 있는 몸(로자리·좀비)에 공이 부딪칠 때
  playerRadius: 0.35,      // 로자리 몸(밀기 판정)
  playerKickMin: 3.5,      // 로자리가 밀면 최소 이 속도로 굴러간다
  playerKickGain: 1.6,     // 로자리 이동 속도(접촉 방향 성분) × 이 배율
  zombieRadius: 0.35,      // 좀비 몸(밀기·밀려나기 판정)
  zombiePushMin: 0.9,      // 좀비가 걸어 들어오며 밀면 최소 이 속도
  zombiePushGain: 1.1,
  shoveSpeed: 1.5,         // 공이 이 속도 이상으로 좀비 쪽으로 오면 좀비가 옆으로 밀려난다(피해 없음, 자리만 바뀐다)
  shoveKeep: 0.92,         // 좀비 하나를 밀어낼 때마다 남는 공 속도 비율
  teleportGuard: 2,        // 한 스텝에 로자리가 이만큼 넘게 움직이면(판 리셋·순간이동) 그 스텝은 밀기 속도를 계산하지 않는다
})

/** 공 세계. owner = 주우러 오는 대장 슬롯(-1 = 주인 없음), source = 공을 굴렸던 대장 슬롯(그리기 회전 이어받기용). */
export function createLooseBallWorld(capacity = LOOSE_BALL.maxBalls) {
  return {
    capacity,
    active: new Uint8Array(capacity),
    x: new Float32Array(capacity),
    z: new Float32Array(capacity),
    vx: new Float32Array(capacity),
    vz: new Float32Array(capacity),
    owner: new Int16Array(capacity).fill(-1),
    ownerGen: new Int32Array(capacity),
    source: new Int16Array(capacity).fill(-1),
    id: new Int32Array(capacity),
    seq: 0,
    lastEvictedOwner: -1,
  }
}

export function clearLooseBalls(world) {
  world.active.fill(0); world.vx.fill(0); world.vz.fill(0); world.owner.fill(-1); world.source.fill(-1); world.id.fill(0)
  world.lastEvictedOwner = -1
}

export function looseBallCount(world) {
  let n = 0
  for (let i = 0; i < world.capacity; i += 1) n += world.active[i]
  return n
}

export function removeLooseBall(world, slot) {
  if (slot < 0 || slot >= world.capacity) return
  world.active[slot] = 0; world.vx[slot] = 0; world.vz[slot] = 0; world.owner[slot] = -1; world.source[slot] = -1
}

/**
 * 공 하나를 놓는다. 자리가 없으면 가장 오래된 공(id 최소)을 지운다 — 지운 공의 주인 슬롯은 world.lastEvictedOwner(-1 = 없음).
 * 반환 = 슬롯.
 */
export function spawnLooseBall(world, x, z, vx = 0, vz = 0, owner = -1, ownerGen = 0, source = -1) {
  world.lastEvictedOwner = -1
  let slot = -1
  let oldest = -1
  for (let i = 0; i < world.capacity; i += 1) {
    if (!world.active[i]) { slot = i; break }
    if (oldest < 0 || world.id[i] < world.id[oldest]) oldest = i
  }
  if (slot < 0) {
    slot = oldest
    world.lastEvictedOwner = world.owner[slot]
  }
  world.active[slot] = 1
  world.x[slot] = x; world.z[slot] = z
  world.vx[slot] = vx; world.vz[slot] = vz
  world.owner[slot] = owner; world.ownerGen[slot] = ownerGen
  world.source[slot] = source
  world.id[slot] = ++world.seq
  clampSpeed(world, slot)
  return slot
}

/** 주인(대장 슬롯·세대)의 공 슬롯. 없으면 -1. */
export function findOwnedLooseBall(world, owner, ownerGen) {
  for (let i = 0; i < world.capacity; i += 1) {
    if (world.active[i] && world.owner[i] === owner && world.ownerGen[i] === ownerGen) return i
  }
  return -1
}

function clampSpeed(world, slot) {
  const s = Math.hypot(world.vx[slot], world.vz[slot])
  if (s > LOOSE_BALL.maxSpeed) { const k = LOOSE_BALL.maxSpeed / s; world.vx[slot] *= k; world.vz[slot] *= k }
}

/**
 * 몸(로자리·좀비, 무게 무한)이 공을 민다. 겹치면 공을 몸 밖으로 밀어내고, 공이 몸으로 다가오던 속도는 튕기며,
 * 몸이 공 쪽으로 움직이고 있으면 공 속도의 접촉 방향 성분을 max(kickMin, 몸 속도 × gain) 이상으로 올린다.
 * 반환 true = 닿았다.
 */
export function pushBallByBody(world, slot, bx, bz, bvx, bvz, bodyRadius, kickMin, kickGain) {
  const reach = LOOSE_BALL.radius + bodyRadius
  let dx = world.x[slot] - bx
  let dz = world.z[slot] - bz
  const d2 = dx * dx + dz * dz
  if (d2 >= reach * reach) return false
  let d = Math.sqrt(d2)
  if (d < 1e-6) {
    // 완전히 겹침: 몸이 움직이는 방향(없으면 +z)으로 민다.
    const bs = Math.hypot(bvx, bvz)
    dx = bs > 1e-6 ? bvx / bs : 0; dz = bs > 1e-6 ? bvz / bs : 1; d = 1
  }
  const nx = dx / d
  const nz = dz / d
  world.x[slot] = bx + nx * reach
  world.z[slot] = bz + nz * reach
  const ballN = world.vx[slot] * nx + world.vz[slot] * nz
  const bodyN = bvx * nx + bvz * nz
  const rel = ballN - bodyN
  let target = ballN
  if (rel < 0) target = bodyN - rel * LOOSE_BALL.bodyRestitution
  if (bodyN > 0.05) target = Math.max(target, kickMin, bodyN * kickGain)
  if (target !== ballN) {
    world.vx[slot] += nx * (target - ballN)
    world.vz[slot] += nz * (target - ballN)
    clampSpeed(world, slot)
  }
  return true
}

/**
 * 굴러오는 공이 좀비를 옆으로 밀어낸다(피해 없음 — 자리만 바뀐다). 공이 shoveSpeed 이상으로 좀비 쪽으로 다가올 때만.
 * 반환 true면 out.x·z = 좀비의 새 자리(공 바깥 접점), 공 속도는 shoveKeep만큼 줄어든다. false면 out은 건드리지 않는다.
 */
export function shoveBodyByBall(world, slot, bx, bz, bodyRadius, out) {
  const reach = LOOSE_BALL.radius + bodyRadius
  const dx = bx - world.x[slot]
  const dz = bz - world.z[slot]
  const d2 = dx * dx + dz * dz
  if (d2 >= reach * reach) return false
  const speed = Math.hypot(world.vx[slot], world.vz[slot])
  if (speed < LOOSE_BALL.shoveSpeed) return false
  const d = Math.sqrt(d2)
  let nx; let nz
  if (d < 1e-6) {
    // 완전히 겹침: 진행 방향 앞쪽을 접촉 법선으로 본다(옆 방향은 아래에서 정한다).
    nx = world.vx[slot] / speed; nz = world.vz[slot] / speed
  } else {
    nx = dx / d; nz = dz / d
  }
  const approach = world.vx[slot] * nx + world.vz[slot] * nz
  if (approach < LOOSE_BALL.shoveSpeed * 0.25 && d >= 1e-6) return false // 스치며 지나가는 중(옆으로 멀어지는 중)
  // 옆으로만 비켜 세운다: 좀비가 공 진행 축의 어느 쪽에 있는지 보고(정확히 정면이면 오른쪽) 진행 축에서 접점 거리만큼 옆으로.
  // 진행 방향 성분은 그대로 둬서 움직임이 최소(가로로만 밀린다)이고, 공이 계속 굴러가도 다시 겹치지 않는다.
  const vxn = world.vx[slot] / speed
  const vzn = world.vz[slot] / speed
  const side = nx * vzn - nz * vxn >= 0 ? 1 : -1
  const along = d < 1e-6 ? 0 : dx * vxn + dz * vzn
  out.x = world.x[slot] + vxn * along + vzn * side * (reach + 0.02)
  out.z = world.z[slot] + vzn * along - vxn * side * (reach + 0.02)
  world.vx[slot] *= LOOSE_BALL.shoveKeep
  world.vz[slot] *= LOOSE_BALL.shoveKeep
  return true
}

/** 공 둘이 겹치면 떼고 같은 질량 탄성 충돌(반발 ballRestitution). */
export function resolveBallPair(world, a, b) {
  const r2 = LOOSE_BALL.radius * 2
  let dx = world.x[b] - world.x[a]
  let dz = world.z[b] - world.z[a]
  const d2 = dx * dx + dz * dz
  if (d2 >= r2 * r2) return false
  let d = Math.sqrt(d2)
  if (d < 1e-6) { dx = 1; dz = 0; d = 1 }
  const nx = dx / d
  const nz = dz / d
  const push = (r2 - Math.min(d, r2)) * 0.5
  world.x[a] -= nx * push; world.z[a] -= nz * push
  world.x[b] += nx * push; world.z[b] += nz * push
  const rel = (world.vx[b] - world.vx[a]) * nx + (world.vz[b] - world.vz[a]) * nz
  if (rel < 0) {
    const j = -(1 + LOOSE_BALL.ballRestitution) * rel * 0.5
    world.vx[a] -= nx * j; world.vz[a] -= nz * j
    world.vx[b] += nx * j; world.vz[b] += nz * j
  }
  return true
}

/**
 * 한 스텝: 이동(마찰 감속) → 장애물(isBlocked(fromX, fromZ, toX, toZ) true면 제자리로 되돌리고 반대로 튕김) → 맵 끝 반사 → 공끼리.
 * halfX·halfZ = 맵 반폭(공 중심은 [−half + r, half − r] 안). isBlocked는 생략 가능.
 */
export function stepLooseBalls(world, dt, halfX, halfZ, isBlocked = null) {
  if (!(dt > 0)) return
  const B = LOOSE_BALL
  const r = B.radius
  const limX = Math.max(0, halfX - r)
  const limZ = Math.max(0, halfZ - r)
  for (let i = 0; i < world.capacity; i += 1) {
    if (!world.active[i]) continue
    let vx = world.vx[i]
    let vz = world.vz[i]
    const speed = Math.hypot(vx, vz)
    if (speed > 0) {
      const next = speed - B.friction * dt
      if (next <= B.stopSpeed) { vx = 0; vz = 0 } else { const k = next / speed; vx *= k; vz *= k }
    }
    // 마찰을 반영한 평균 속도로 이동(멈추는 스텝에서 과하게 가지 않게 이전·다음 속도의 평균).
    const ox = world.x[i]
    const oz = world.z[i]
    let nx = ox + (world.vx[i] + vx) * 0.5 * dt
    let nz = oz + (world.vz[i] + vz) * 0.5 * dt
    if (isBlocked && (nx !== ox || nz !== oz) && isBlocked(ox, oz, nx, nz)) {
      nx = ox; nz = oz
      vx = -vx * B.wallRestitution; vz = -vz * B.wallRestitution
    }
    if (nx > limX) { nx = limX; if (vx > 0) vx = -vx * B.wallRestitution } else if (nx < -limX) { nx = -limX; if (vx < 0) vx = -vx * B.wallRestitution }
    if (nz > limZ) { nz = limZ; if (vz > 0) vz = -vz * B.wallRestitution } else if (nz < -limZ) { nz = -limZ; if (vz < 0) vz = -vz * B.wallRestitution }
    world.x[i] = nx; world.z[i] = nz
    world.vx[i] = vx; world.vz[i] = vz
  }
  for (let a = 0; a < world.capacity; a += 1) {
    if (!world.active[a]) continue
    for (let b = a + 1; b < world.capacity; b += 1) {
      if (world.active[b]) resolveBallPair(world, a, b)
    }
  }
}

/**
 * 굴림 회전(그리기용): 평면 이동 (dx, dz)만큼 미끄러지지 않고 구르도록 q(배열 q[offset..offset+3] = x,y,z,w)를
 * 진행 방향에 수직인 수평 축(위 × 진행 = (dz, 0, −dx)/거리)으로 거리 / 반지름 rad 앞에서 곱한다. 돌린 각(rad)을 돌려준다.
 * 한 번에 maxStep u 넘게 뛰면(리셋·순간이동) 돌리지 않는다(0).
 */
export function rollQuaternionInto(q, offset, dx, dz, radius, maxStep = 3) {
  const dist = Math.hypot(dx, dz)
  if (!(dist > 1e-5) || !(dist < maxStep) || !(radius > 0)) return 0
  const angle = dist / radius
  const s = Math.sin(angle * 0.5)
  const ax = dz / dist * s
  const az = -dx / dist * s
  const aw = Math.cos(angle * 0.5)
  // delta(ax, 0, az, aw) × q
  const qx = q[offset]; const qy = q[offset + 1]; const qz = q[offset + 2]; const qw = q[offset + 3]
  let rx = aw * qx + ax * qw - az * qy
  let ry = aw * qy - ax * qz + az * qx
  let rz = aw * qz + ax * qy + az * qw
  let rw = aw * qw - ax * qx - az * qz
  const l = Math.hypot(rx, ry, rz, rw) || 1
  rx /= l; ry /= l; rz /= l; rw /= l
  q[offset] = rx; q[offset + 1] = ry; q[offset + 2] = rz; q[offset + 3] = rw
  return angle
}
