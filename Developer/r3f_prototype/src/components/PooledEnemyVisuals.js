// Pool renderer's pure visual rules.  No React, Three, Firebase, or storage dependency.
export const POOLED_ENEMY_CAPACITY = 200
export const SPAWN_REVEAL_MS = 300
// 2026-12-23 Terry "연기 안 없어지고 따라오는 거": gone 0.2 s after the zombie shows (was 850), and it stays where it appeared.
export const SPAWN_SMOKE_MS = 500
// 2026-12-23 Terry "당장 다 줄여": half the old size (was 1.7 → 3.1).
export const SPAWN_SMOKE_START_SCALE = 0.85
export const SPAWN_SMOKE_END_SCALE = 1.55
// Smoke is drawn on the floor only (stencil 0 = floor): zombies, debris and Rosari are never covered. 516 = THREE.GreaterStencilFunc.
export const SMOKE_FLOOR_ONLY = Object.freeze({ stencilWrite: true, stencilRef: 1, stencilFunc: 516 })
export const CHARGE_CUE_CAPACITY = 16
export const POOLED_CHARGE_CUE_TYPE_CODE = 5
export const POOLED_CHARGE_CUE_PARTS = [
  { name: 'bubble', size: [1.05, 0.46, 0.08], position: [0, 0.07, 0], color: 0xfff4d8 },
  { name: 'tail', size: [0.22, 0.18, 0.08], position: [-0.28, -0.25, 0], rotation: [0, 0, 0.72], color: 0xfff4d8 },
  { name: 'gVertical', size: [0.08, 0.27, 0.06], position: [-0.36, 0.08, 0.08], color: 0x241426 },
  { name: 'gTop', size: [0.22, 0.07, 0.06], position: [-0.26, 0.20, 0.08], color: 0x241426 },
  { name: 'gBottom', size: [0.22, 0.07, 0.06], position: [-0.26, -0.04, 0.08], color: 0x241426 },
  { name: 'gMiddle', size: [0.15, 0.07, 0.06], position: [-0.20, 0.06, 0.08], color: 0x241426 },
  { name: 'oLeft', size: [0.08, 0.27, 0.06], position: [0.02, 0.08, 0.08], color: 0x241426 },
  { name: 'oRight', size: [0.08, 0.27, 0.06], position: [0.22, 0.08, 0.08], color: 0x241426 },
  { name: 'oTop', size: [0.20, 0.07, 0.06], position: [0.12, 0.20, 0.08], color: 0x241426 },
  { name: 'oBottom', size: [0.20, 0.07, 0.06], position: [0.12, -0.04, 0.08], color: 0x241426 },
  { name: 'bang', size: [0.07, 0.25, 0.06], position: [0.42, 0.10, 0.08], color: 0xff392e },
  { name: 'bangDot', radius: 0.045, position: [0.42, -0.08, 0.08], color: 0xff392e },
]
export const ENEMY_HEALTH_BAR_WIDTH = 0.32
export const ENEMY_HEALTH_BAR_HEIGHT = 0.045
export const ENEMY_HEALTH_BAR_Y = 0.72
export const ENEMY_VISUAL_WORLD_SCALE = 0.333
// Match Enemy.jsx's ChargeToonCue anchor so the pooled E05 warning stays above
// the scaled zombie head instead of using its old, lower .9 offset.
export const CHARGE_CUE_LOCAL_Y = 1.75
// Terry 2026-12-23 "효과로 잘 만든 거 가리지 마": the whole bubble is about one zombie wide, so a row of them no longer hides the crowd.
export const CHARGE_CUE_SCALE = 0.5
export const ENEMY_RENDER_CULLED = 0
export const ENEMY_RENDER_FAR = 1
export const ENEMY_RENDER_MID = 2
export const ENEMY_RENDER_NEAR = 3

// `screenBounds` is deliberately a conservative gameplay-camera rectangle,
// rather than Three's per-InstancedMesh frustum.  The latter only knows the
// stale whole-pool bounding sphere and can hide every moving zombie at once.
const RENDER_ENTER_MARGIN = 1.15
const RENDER_KEEP_MARGIN = 1.8
// E07(웃는얼굴 좀비, typeCode 15)의 셰이더 얼굴 몸통은 ProceduralFaceZombieLayer의 고정 슬롯이
// 그린다(슬롯당 드로콜 13개라 상한을 크게 못 늘린다). 스테이지 3은 E07이 30기 넘게 동시에 살아
// 있어서 상한 밖 개체가 그림자·체력바만 남고 몸통이 사라졌다(2026-11-05 실측). 그래서 두 레이어가
// 이 한 규칙으로 슬롯을 나눈다: 화면 안(진입 여유 포함)의 노출된 E07을 풀 인덱스 순으로 앞에서부터
// 상한만큼 얼굴 레이어가 갖고, 나머지는 ZombieInstanceLayer가 표준 툰 박스 몸통으로 그린다.
export const PROCEDURAL_FACE_ZOMBIE_TYPE_CODE = 15
export const PROCEDURAL_FACE_ZOMBIE_CAPACITY = 16
export function isProceduralFaceZombieCandidate(pool, index, bounds) {
  if (pool.active[index] !== 1 || pool.type[index] !== PROCEDURAL_FACE_ZOMBIE_TYPE_CODE || pool.spawnTimer[index] < SPAWN_REVEAL_MS) return false
  // Look variants (lib/zombieLooks.js): only look 0 (the original body) uses the face-layer slots; looks 1+
  // are drawn by ZombieInstanceLayer as instanced bodies with the same instanced smile face.
  if (pool.look && pool.look[index] !== 0) return false
  const x = pool.posX[index]; const z = pool.posZ[index]
  return !!bounds && x >= bounds.minX - RENDER_ENTER_MARGIN && x <= bounds.maxX + RENDER_ENTER_MARGIN
    && z >= bounds.minZ - RENDER_ENTER_MARGIN && z <= bounds.maxZ + RENDER_ENTER_MARGIN
}
const RENDER_NEAR_DISTANCE_SQ = 6 * 6
const RENDER_MID_DISTANCE_SQ = 11 * 11

export function getPooledEnemyRenderTier(bounds, x, z, playerX, playerZ, previousTier = ENEMY_RENDER_CULLED) {
  const margin = previousTier === ENEMY_RENDER_CULLED ? RENDER_ENTER_MARGIN : RENDER_KEEP_MARGIN
  if (!bounds || x < bounds.minX - margin || x > bounds.maxX + margin || z < bounds.minZ - margin || z > bounds.maxZ + margin) return ENEMY_RENDER_CULLED
  const dx = x - playerX; const dz = z - playerZ; const distanceSq = dx * dx + dz * dz
  if (distanceSq <= RENDER_NEAR_DISTANCE_SQ) return ENEMY_RENDER_NEAR
  if (distanceSq <= RENDER_MID_DISTANCE_SQ) return ENEMY_RENDER_MID
  return ENEMY_RENDER_FAR
}

// Position is still written every frame.  Only the sinusoid phase is
// quantized away from the player, preserving readable motion without 200
// independent high-frequency animation calculations.
export function getPooledEnemyAnimationTime(timerMs, tier) {
  if (tier === ENEMY_RENDER_MID) return Math.floor(timerMs / 50) * .05
  if (tier === ENEMY_RENDER_FAR) return Math.floor(timerMs / 100) * .1
  return timerMs * .001
}

export function shouldRenderPooledEnemyPart(type, partIndex, tier) {
  if (tier >= ENEMY_RENDER_NEAR) return true
  // Every visible tier keeps a 3D head/body/limbs silhouette and its matching
  // outline.  Far tiers omit only small readable-detail boxes.
  if (type === 13) {
    if (tier === ENEMY_RENDER_MID) return partIndex !== 34 && partIndex !== 35 && partIndex !== 36 && partIndex !== 37 && partIndex !== 39 && partIndex !== 40 && partIndex !== 42 && partIndex !== 44 && partIndex !== 46 && partIndex !== 48
    return partIndex === 33 || partIndex === 38 || partIndex === 41 || partIndex === 43 || partIndex === 45 || partIndex === 46 || partIndex === 47 || partIndex === 48
  }
  // Guard (14) and the single E08 coin monster (16, slots 66-80) have no
  // default-slot core, so the generic far rule would drop their whole body.
  if (type === 14 || type === 16) {
    return true
  }
  if (type === 7 || type === 8) {
    if (tier === ENEMY_RENDER_MID) return partIndex !== 14 && partIndex !== 17 && partIndex !== 19 && partIndex !== 20 && partIndex !== 21 && partIndex !== 23 && partIndex !== 25 && partIndex !== 28 && partIndex !== 31 && partIndex !== 32
    return partIndex === 12 || partIndex === 18 || partIndex === 22 || partIndex === 24 || partIndex === 26 || partIndex === 27 || partIndex === 28 || partIndex === 29 || partIndex === 30 || partIndex === 31
  }
  if (tier === ENEMY_RENDER_MID) return partIndex !== 1 && partIndex !== 2 && partIndex !== 5 && partIndex !== 7 && partIndex !== 9 && partIndex !== 11
  return partIndex === 0 || partIndex === 3 || partIndex === 4 || partIndex === 6 || partIndex === 8 || partIndex === 10
}

export function shouldRefreshEnemySight(tier, slot, frame, seenGeneration, generation) {
  if (seenGeneration !== generation) return true
  const cadence = tier === ENEMY_RENDER_NEAR ? 2 : tier === ENEMY_RENDER_MID ? 4 : tier === ENEMY_RENDER_FAR ? 8 : 12
  return (frame + slot) % cadence === 0
}

// Preserve EnemyVisual/MiniHealthBar's world-space contract while letting the
// fixed instance renderer reuse caller-owned typed scratch in its frame loop.
export function fillEnemyHealthBarLayout(out, visualScale) {
  const cs = Number.isFinite(visualScale) && visualScale > 0 ? visualScale : 1
  out[0] = ENEMY_HEALTH_BAR_WIDTH * cs
  out[1] = ENEMY_HEALTH_BAR_HEIGHT
  out[2] = ENEMY_HEALTH_BAR_Y * cs
  return out
}

// 머리 위 미니 체력바를 그릴지. 먼 등급(ENEMY_RENDER_FAR, 플레이어에서 11u 밖)은 화면 안이어도 바를 생략하지만
// 치프(중간보스)는 항상 그린다 — 2026-11-29 Terry: 상단 중간보스 게이지를 없앴으니 "머리 위 체력바는 반드시 있어야 한다".
// (세로 폰 화면 위쪽은 플레이어에서 약 12.4u, 가로 PC 좌우는 약 16u까지 보여 먼 등급 치프가 화면에 남는다.)
// 2026-12-05 graphics audit: ordinary zombies show no bar until their first hit (ratio < 1), so a full-HP crowd
// no longer piles bars over itself and Rosari's face. Chiefs (mid-bosses) keep the always-on bar.
// ratio omitted = old behaviour (callers that do not know HP).
export const POOLED_HEALTH_BAR_FULL = 0.9999
export function shouldDrawPooledHealthBar(tier, chief, ratio = 0) {
  return tier > 0 && (chief || (tier !== ENEMY_RENDER_FAR && ratio < POOLED_HEALTH_BAR_FULL))
}

export function getPooledChargeCueY(baseY, visualScale) {
  const cs = Number.isFinite(visualScale) && visualScale > 0 ? visualScale : 1
  return baseY + CHARGE_CUE_LOCAL_Y * cs * ENEMY_VISUAL_WORLD_SCALE
}

export function clamp01(value) {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))
}

export function getSpawnSmokeOpacity(elapsedMs) {
  if (elapsedMs <= SPAWN_REVEAL_MS) return 1
  return clamp01(1 - (elapsedMs - SPAWN_REVEAL_MS) / (SPAWN_SMOKE_MS - SPAWN_REVEAL_MS))
}

export function getPooledEnemyVisibility(active, spawnTimer) {
  const alive = active === 1 && Number.isFinite(spawnTimer) && spawnTimer >= 0
  return {
    smoke: alive && spawnTimer < SPAWN_SMOKE_MS,
    body: alive && spawnTimer >= SPAWN_REVEAL_MS,
    health: alive && spawnTimer >= SPAWN_REVEAL_MS,
    cue: alive && spawnTimer >= SPAWN_REVEAL_MS,
  }
}

// Stable lowest-index selection makes overflow reproducible and generation-safe at the caller.
export function selectChargeCueSlots(pool, capacity = CHARGE_CUE_CAPACITY) {
  const selected = []
  let overflow = 0
  const highest = Math.min(POOLED_ENEMY_CAPACITY - 1, Number.isInteger(pool?.highestActive) ? pool.highestActive : POOLED_ENEMY_CAPACITY - 1)
  for (let index = 0; index <= highest; index += 1) {
    if (pool.active[index] !== 1 || pool.type[index] !== POOLED_CHARGE_CUE_TYPE_CODE || pool.state[index] !== 2 || pool.spawnTimer[index] < SPAWN_REVEAL_MS) continue
    if (selected.length < capacity) selected.push(index)
    else overflow += 1
  }
  return { selected, overflow }
}

// Frame-loop variant: caller owns the fixed typed scratch, so no array/object is
// allocated when 200 E05s warn at once. Returns only overflow count.
export function fillChargeCueSlots(pool, out, capacity = CHARGE_CUE_CAPACITY) {
  let used = 0; let overflow = 0
  const highest = Math.min(POOLED_ENEMY_CAPACITY - 1, Number.isInteger(pool?.highestActive) ? pool.highestActive : POOLED_ENEMY_CAPACITY - 1)
  for (let index = 0; index <= highest; index += 1) {
    if (pool.active[index] !== 1 || pool.type[index] !== POOLED_CHARGE_CUE_TYPE_CODE || pool.state[index] !== 2 || pool.spawnTimer[index] < SPAWN_REVEAL_MS) continue
    if (used < capacity) out[used++] = index
    else overflow += 1
  }
  while (used < capacity) out[used++] = -1
  return overflow
}

// Renderer variant: apply the screen visibility filter while selecting the
// bounded cue pool.  Filtering after the first sixteen lowest indices would
// otherwise hide every on-screen warning when those earlier zombies are off
// camera.
// E89 반장 좀비의 "차렷!"으로 동결된 일반 잡몹(E01·E02·E03·E06·E07)도 상태 2(동결) 동안 같은 "GO!" 큐를 단다.
// 이 타입들은 자기 상태기계가 없어 상태 2가 되는 경로가 지휘 하나뿐이다(lib/novelZombie2Behavior.js).
const COMMANDED_CUE_TYPE_CODES = new Set([1, 2, 3, 6, 15])
export function fillVisibleChargeCueSlots(pool, tiers, out, capacity = CHARGE_CUE_CAPACITY) {
  let used = 0; let overflow = 0
  const highest = Math.min(POOLED_ENEMY_CAPACITY - 1, Number.isInteger(pool?.highestActive) ? pool.highestActive : POOLED_ENEMY_CAPACITY - 1)
  for (let index = 0; index <= highest; index += 1) {
    const cueType = pool.type[index] === POOLED_CHARGE_CUE_TYPE_CODE || COMMANDED_CUE_TYPE_CODES.has(pool.type[index])
    if (tiers[index] === ENEMY_RENDER_CULLED || pool.active[index] !== 1 || !cueType || pool.state[index] !== 2 || pool.spawnTimer[index] < SPAWN_REVEAL_MS) continue
    if (used < capacity) out[used++] = index
    else overflow += 1
  }
  while (used < capacity) out[used++] = -1
  return overflow
}

export function setSlotOpacity(alpha, index, value) {
  const target = alpha?.array ?? alpha
  target[index] = clamp01(value)
  return target[index]
}

export function updateHealthVisualState(state, index, generation, ratio, delta) {
  const nextRatio = clamp01(ratio)
  if (state.generation[index] !== generation) {
    state.generation[index] = generation
    state.lastRatio[index] = nextRatio
    state.trailRatio[index] = nextRatio
    state.flash[index] = 0
  }
  if (nextRatio < state.lastRatio[index]) {
    state.trailRatio[index] = Math.max(state.trailRatio[index], state.lastRatio[index])
    state.flash[index] = 1
  } else if (nextRatio > state.lastRatio[index]) {
    state.trailRatio[index] = nextRatio
  }
  state.lastRatio[index] = nextRatio
  const damp = 1 - Math.exp(-4.2 * Math.max(0, delta))
  state.trailRatio[index] += (nextRatio - state.trailRatio[index]) * damp
  state.flash[index] = Math.max(0, state.flash[index] - Math.max(0, delta) * 2.2)
  state.ratio[index] = nextRatio
  state.visibleTrailRatio[index] = Math.max(nextRatio, state.trailRatio[index])
}

export function hasUnsupportedStudioPartTuning(tunings, itemId) {
  return Object.keys(tunings ?? {}).some((key) => key.startsWith(`${itemId}::part::`) || key.startsWith(`${itemId}::group::`))
}

// Mirrors StudioTunedGroup's root JSX transform order: position, rotation, scale.
export function copyRootTransform(out, transform) {
  out[0] = transform.position[0]; out[1] = transform.position[1]; out[2] = transform.position[2]
  out[3] = transform.rotation[0]; out[4] = transform.rotation[1]; out[5] = transform.rotation[2]
  out[6] = transform.scale[0]; out[7] = transform.scale[1]; out[8] = transform.scale[2]
  return out
}

// Numeric child paths from ZOMBIE_E01_STUDIO_TRANSFORM_CONNECTION_CODE.md.
// `0` is StudioTunedGroup's model child; 0..5 below are its pivot groups.
export function e01PartSlotsForNumericPath(path, out) {
  const parts = String(path).split('.').map(Number)
  let start = -1
  for (let index=0;index<parts.length-1;index+=1) { if (parts[index] === 0 && Number.isInteger(parts[index+1]) && parts[index+1] <= 5) { start=index; break } }
  if (start < 0) return 0
  const pivot = parts[start+1]; const leaf = parts[start+2]
  const groups = [[0, 3], [3, 1], [4, 2], [6, 2], [8, 2], [10, 2]]
  const group = groups[pivot]
  if (!group) return 0
  if (!Number.isInteger(leaf)) { for (let i=0;i<group[1];i+=1) out[i]=group[0]+i; return group[1] }
  if (pivot === 0 && leaf >= 0 && leaf <= 2) { out[0]=leaf; return 1 }
  // ZBlock index: arm/body/leg is child 0 and hand/foot is child 1. Any
  // further mesh child (outline/body) resolves back to that ZBlock.
  if (pivot > 0 && leaf >= 0 && leaf < group[1]) { out[0]=group[0]+leaf; return 1 }
  return 0
}

// E34-E45 posed zombies (type codes 37-48) share ZombieInstanceLayer's 13
// POSED slots starting at POSED_SLOT_BASE.  PosedBoxZombieMesh renders six
// pivot groups (POSED_ZOMBIE_GROUP_KEYS order) and puts each part index j under
// the pivot whose key matches; slot 12 (the mark) lives under its rig's
// mark.parent.  Kept as plain data so this module stays dependency-free;
// PooledEnemyVisuals.test.js pins it to ZombieMesh's rigs and the layer base.
export const POSED_ZOMBIE_FIRST_TYPE_CODE = 37
export const POOLED_POSED_SLOT_BASE = 81
const POSED_GROUP_KEYS = ['head', 'body', 'armL', 'armR', 'legL', 'legR']
const POSED_PART_KEYS = ['head', 'head', 'head', 'body', 'armL', 'armL', 'armR', 'armR', 'legL', 'legL', 'legR', 'legR']
// E34..E45 in POSED_ZOMBIE_TYPES order.
export const POOLED_POSED_MARK_PARENTS = ['body', 'head', 'body', 'body', 'head', 'armL', 'body', 'body', 'body', 'armL', 'body', 'body']

function posedPartSlotsForNumericPath(type, path, out) {
  const markParent = POOLED_POSED_MARK_PARENTS[type - POSED_ZOMBIE_FIRST_TYPE_CODE]
  const parts = String(path).split('.').map(Number)
  let start = -1
  for (let index = 0; index < parts.length - 1; index += 1) { if (parts[index] === 0 && Number.isInteger(parts[index + 1]) && parts[index + 1] <= 5) { start = index; break } }
  if (start < 0) return 0
  const pivotKey = POSED_GROUP_KEYS[parts[start + 1]]
  const leaf = parts[start + 2]
  let count = 0
  let n = 0
  for (let j = 0; j <= POSED_PART_KEYS.length; j += 1) {
    const key = j === POSED_PART_KEYS.length ? markParent : POSED_PART_KEYS[j]
    if (key !== pivotKey) continue
    if (!Number.isInteger(leaf)) { out[count++] = POOLED_POSED_SLOT_BASE + j; continue }
    if (n++ === leaf) { out[0] = POOLED_POSED_SLOT_BASE + j; return 1 }
  }
  return count
}

// E01-E06 share the E01 hierarchy.  The running pair has a richer hierarchy,
// but it is still resolved into the same canonical Studio transform cache;
// only this structural path-to-slot mapping differs.
export function pooledZombiePartSlotsForNumericPath(type, path, out) {
  if (type >= 1 && type <= 6) return e01PartSlotsForNumericPath(path, out)
  if (type >= POSED_ZOMBIE_FIRST_TYPE_CODE && type < POSED_ZOMBIE_FIRST_TYPE_CODE + POOLED_POSED_MARK_PARENTS.length) return posedPartSlotsForNumericPath(type, path, out)
  if (type !== 7 && type !== 8 && type !== 13 && type !== 14) return 0

  const parts = String(path).split('.').map(Number)
  let start = -1
  for (let index = 0; index < parts.length - 1; index += 1) {
    if (parts.length - index <= 4 && parts[index] === 0 && Number.isInteger(parts[index + 1]) && parts[index + 1] <= 5) {
      start = index
      break
    }
  }
  if (start < 0) return 0

  const pivot = parts[start + 1]
  const leaf = parts[start + 2]
  const setRange = (first, count) => {
    for (let index = 0; index < count; index += 1) out[index] = first + index
    return count
  }

  // Stage 2's fugitive and guard are not recolored RZ meshes. Their fixed
  // pooled arrays follow Stage2GuardChaseZombieMesh exactly: head/body then
  // left/right arms and legs. Keeping this mapping separate preserves the
  // shared Studio numeric-path transform contract without a model-specific
  // transform rule.
  if (type === 13 || type === 14) {
    const offset = type === 13 ? 33 : 49
    const headCount = type === 13 ? 5 : 6
    const bodyCount = 3
    const groups = [
      [offset, headCount],
      [offset + headCount, bodyCount],
      [offset + headCount + bodyCount, 2],
      [offset + headCount + bodyCount + 2, 2],
      [offset + headCount + bodyCount + 4, 2],
      [offset + headCount + bodyCount + 6, 2],
    ]
    const group = groups[pivot]
    if (!group) return 0
    if (!Number.isInteger(leaf)) return setRange(group[0], group[1])
    if (leaf < 0 || leaf >= group[1]) return 0
    out[0] = group[0] + leaf
    return 1
  }

  if (!Number.isInteger(leaf)) {
    if (pivot === 0) return setRange(12, 6)
    if (pivot === 1) {
      const count = setRange(18, 4)
      if (type === 7) out[count] = 32
      return type === 7 ? count + 1 : count
    }
    if (pivot === 2) return setRange(22, 2)
    if (pivot === 3) return setRange(24, 2)
    if (pivot === 4) return setRange(26, 3)
    if (pivot === 5) return setRange(29, 3)
    return 0
  }

  if (pivot === 0) {
    if (leaf >= 0 && leaf <= 5) { out[0] = 12 + leaf; return 1 }
    // The tooth has no separate pooled mesh and follows the mouth proxy.
    if (leaf === 6) { out[0] = 17; return 1 }
    return 0
  }
  if (pivot === 1) {
    if (leaf === 0 || leaf === 1) { out[0] = 18 + leaf; return 1 }
    if (leaf === 2) {
      const nested = parts[start + 3]
      if (!Number.isInteger(nested)) return setRange(20, 2)
      if (nested === 0) { out[0] = 20; return 1 }
      out[0] = 21; return 1
    }
    if (type === 7 && leaf >= 3 && leaf <= 5) { out[0] = 32; return 1 }
    return 0
  }
  if (pivot === 2) {
    if (leaf === 0) { out[0] = 22; return 1 }
    if (leaf === 1) { out[0] = 23; return 1 }
    if (leaf === 2) { out[0] = 22; return 1 }
    return 0
  }
  if (pivot === 3) {
    if (leaf === 0) { out[0] = 24; return 1 }
    if (leaf === 1) { out[0] = 25; return 1 }
    if (leaf === 2) { out[0] = 24; return 1 }
    return 0
  }
  if (pivot === 4 && leaf >= 0 && leaf <= 2) { out[0] = 26 + leaf; return 1 }
  if (pivot === 5 && leaf >= 0 && leaf <= 2) { out[0] = 29 + leaf; return 1 }
  return 0
}

// Pooled rendering is only a path-to-slot adapter. Its numeric composition is
// injected from StudioTunedGroup's canonical pure kernel.
export function applyCachedPartTransform(cache, base, slots, slotCount, transform, composeStudioTransformCache) {
  for (let n=0;n<slotCount;n+=1) {
    const offset = base + slots[n] * 9
    composeStudioTransformCache(cache, offset, transform)
  }
}

// All pooled zombies use the same Studio composition rule as StudioTunedGroup:
// base pose + saved Studio transform + runtime animation.  This helper only
// selects the matching canonical item keys and maps their numeric paths to the
// pooled mesh slots; it does not introduce a model-specific transform rule.
export function applyPooledZombieStudioPartTunings(cache, type, partCount, itemId, tunings, getTransform, composeStudioTransformCache, slots) {
  const marker = `${itemId}::`
  const partPrefix = `${marker}part::`
  const groupPrefix = `${marker}group::`
  const base = type * partCount * 9

  Object.keys(tunings ?? {}).sort().forEach((savedKey) => {
    const prefix = savedKey.startsWith(groupPrefix) ? groupPrefix : savedKey.startsWith(partPrefix) ? partPrefix : null
    if (!prefix) return
    const transform = getTransform(tunings[savedKey])
    savedKey.slice(prefix.length).split('+').forEach((path) => {
      const count = pooledZombiePartSlotsForNumericPath(type, path, slots)
      applyCachedPartTransform(cache, base, slots, count, transform, composeStudioTransformCache)
    })
  })
}
