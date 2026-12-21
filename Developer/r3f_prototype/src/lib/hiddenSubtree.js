// Scenes kept mounted but hidden from stage entry (bonus round, exit bus, warm-up stubs) must cost nothing per frame.
// matrixWorldAutoUpdate={false} is not enough: the scene root recomposes its own matrix every frame, which makes three.js
// pass force = true to every child, and force ignores that flag (measured: Stage 8 on the A24, +3 ms a frame, 2026-12-22).
const guarded = new WeakSet()

/** ref callback: while `object.visible` is false, its whole subtree skips world-matrix updates. Showing it resumes them. */
export function skipMatrixWhenHidden(object) {
  if (!object || guarded.has(object)) return
  guarded.add(object)
  const update = object.updateMatrixWorld
  object.updateMatrixWorld = function updateMatrixWorld(force) {
    // force on the first visible frame comes from the scene root; children keep their own dirty flags meanwhile.
    if (this.visible) update.call(this, force)
  }
}
