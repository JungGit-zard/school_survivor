// Fixed-capacity visual slots for weapon and drop effects (docs/graphics-methodology.md rules 3.2, 3.3, 3.8).
//
// Before: every shot, explosion or drop mounted its own React component — a commit, new refs, often new materials,
// a frame callback and a StudioTunedGroup pass per event. Now the effect's visual tree is mounted a fixed number of
// times (the slots) when the weapon or layer mounts, hidden, and events borrow a slot by writing refs:
//
//   const pool = useMemo(() => createEffectSlotPool(4, 'missile'), [])
//   ...render once: pool.slots.map((slot) => <MissileSlot key={slot.index} slot={slot} />)   // fixed list, never state
//   const entry = { ...gameplay state... }      // gameplay lives in a plain list the weapon steps itself
//   pool.acquire(entry)                         // entry.visual = slot (or the oldest slot is taken over)
//   pool.release(entry.visual)                  // when the effect ends
//
// Gameplay never depends on getting a slot: damage, hits, timers and caps stay on the entry list. When every slot is
// busy the oldest visual is taken over (its entry keeps playing out, just without a drawing), so a burst never drops a
// hit and never grows the scene mid-run.
//
// Per-slot materials (opacity animated per effect) are created once at module level with createSlotMaterials and
// handed to registerPrewarm as `shared`, so the warm-up compiles exactly the objects the game uses and no material is
// created after it.

import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGameStore } from '../store/useGameStore.js'
import { shouldRunGameFrame } from './usePlayingFrame.js'
import { GAMEPLAY_FIXED_STEP, consumeGameplayFixedSteps, createGameplayFixedStepClock } from './gameplayFrameTime.js'

// ── Stepping entries exactly like the old per-event components ─────────────────────────────────────────────────────
// An old per-event component had its own usePlayingFrame / usePlayingVisualFrame, i.e. its own fixed-step clock that
// started at 0 when it mounted, and it mounted on the React commit after the frame that fired it. An entry reproduces
// both: entry.bornFrame (render frame it was fired in), entry.startDelayFrames (1 = useState commit, 2 = the extra
// rAF of useDeferredProjectileState) and entry.clock (created on its first stepped frame). Every entry is stepped in
// list order with all of its steps before the next entry, as the separate callbacks ran.

/** Frame callback gated like usePlayingFrame (runs only while phase === 'playing'), raw render delta. */
export function usePlayingRawFrame(callback) {
  useFrame((state, delta) => {
    if (!shouldRunGameFrame(useGameStore.getState().phase)) return
    callback(state, delta)
  })
}

function entryReady(entry, frame) {
  return frame - (entry.bornFrame ?? -Infinity) >= (entry.startDelayFrames ?? 1)
}

/** The old usePlayingFrame body of one entry: stepFn(entry, fixedDelta) per fixed step. Returns the step count. */
export function runEntryFixedSteps(entry, frame, delta, stepFn) {
  if (!entryReady(entry, frame)) return 0
  if (!entry.clock) entry.clock = createGameplayFixedStepClock()
  const steps = consumeGameplayFixedSteps(entry.clock, delta)
  for (let i = 0; i < steps; i += 1) stepFn(entry, GAMEPLAY_FIXED_STEP)
  return steps
}

/** The old usePlayingVisualFrame body of one entry: visualFn(entry, steps × fixed step) once per render frame. */
export function runEntryVisualFrame(entry, frame, delta, visualFn) {
  if (!entryReady(entry, frame)) return 0
  if (!entry.clock) entry.clock = createGameplayFixedStepClock()
  const steps = consumeGameplayFixedSteps(entry.clock, delta)
  if (steps > 0) visualFn(entry, steps * GAMEPLAY_FIXED_STEP)
  return steps
}

/**
 * Render-frame counter for "an event starts on the next render frame". The old per-event components mounted on the
 * React commit after the frame that fired them, so their first frame callback ran one render frame later (two for
 * weapons using useDeferredProjectileState, whose commit waits for an extra rAF). Weapons stamp entry.bornFrame =
 * counter.current when firing and step an entry only once counter.current - bornFrame >= that delay.
 * Call it before the weapon's other frame hooks so the count is current when they run.
 */
export function useRenderFrameCounter() {
  const ref = useRef(0)
  useFrame(() => { ref.current += 1 })
  return ref
}

// The latest pool created under each name (tests and diagnostics read live counts; one entry per name, so no growth).
const latestPools = new Map()
/** The most recently created pool with this name, or null. */
export function getEffectSlotPool(name) {
  return latestPools.get(name) ?? null
}

/** A fixed set of visual slots. Slots carry `live`, `order` (acquire counter), `owner` (the entry) and free `refs`. */
export function createEffectSlotPool(capacity, name = 'effect-slots') {
  if (!Number.isInteger(capacity) || capacity < 1) throw new Error(`createEffectSlotPool(${name}): capacity must be a positive integer`)
  const slots = Array.from({ length: capacity }, (_, index) => ({ index, live: false, order: 0, owner: null, refs: {} }))
  let order = 0
  const pool = {
    name,
    capacity,
    slots,
    /** times the oldest live slot had to be taken over (tests / diagnostics) */
    takeovers: 0,
    /** Borrow a slot for `owner` (sets owner.visual). Takes over the oldest live slot when all are busy. */
    acquire(owner = null) {
      let slot = null
      for (let i = 0; i < slots.length; i += 1) {
        if (!slots[i].live) { slot = slots[i]; break }
      }
      if (!slot) {
        slot = slots[0]
        for (let i = 1; i < slots.length; i += 1) if (slots[i].order < slot.order) slot = slots[i]
        const previous = slot.owner
        if (previous && previous.visual === slot) previous.visual = null
        pool.takeovers += 1
      }
      slot.live = true
      slot.order = ++order
      slot.owner = owner
      if (owner) owner.visual = slot
      return slot
    },
    /** Give a slot back (null-safe). The caller hides its meshes. */
    release(slot) {
      if (!slot || !slot.live) return
      slot.live = false
      if (slot.owner && slot.owner.visual === slot) slot.owner.visual = null
      slot.owner = null
    },
    releaseAll() {
      for (let i = 0; i < slots.length; i += 1) pool.release(slots[i])
    },
    liveCount() {
      let n = 0
      for (let i = 0; i < slots.length; i += 1) if (slots[i].live) n += 1
      return n
    },
  }
  latestPools.set(name, pool)
  return pool
}

/**
 * Module-level per-slot materials: makers are called once per slot on first use, then the same objects are returned
 * forever (never disposed — they are shared by every mount of the weapon and by its warm-up stub).
 * Returns get() → array (per slot) of arrays (per maker), plus all() → flat list for registerPrewarm `shared`.
 */
export function createSlotMaterials(capacity, makers) {
  let sets = null
  const get = () => {
    if (!sets) sets = Array.from({ length: capacity }, () => makers.map((make) => make()))
    return sets
  }
  return { get, all: () => get().flat(), capacity }
}
