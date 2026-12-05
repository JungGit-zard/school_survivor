// Keeps three.js Matrix3/Matrix4 `elements` arrays in V8's unboxed-double storage.
//
// Diagnosed 2026-12-05 on a Galaxy A24 (Chrome, signed in, live build): the title ran ~45 fps
// fresh, ~37 after one run and ~35 after two, until a reload. Draw calls and GL work were
// identical; three.js math got ~3x slower because every Matrix4/Matrix3 created after a run held
// its 16/9 numbers as boxed HeapNumbers instead of unboxed doubles.
//
// Cause: the game passes Object.freeze([...]) number arrays into three (R3F applyProps calls
// `vector.fromArray(prop)` for `position={FROZEN_ARRAY}`; a shader uniform held a frozen array).
// Frozen arrays use tagged storage. three also feeds matrix `elements` through the same load
// sites (Vector3.setFromMatrixColumn -> fromArray, Matrix.clone -> fromArray, uniform upload).
// Once optimized code at such a site has seen both kinds, V8 converts the double matrix arrays it
// loads to tagged storage, and that storage kind then spreads through set / multiplyMatrices /
// invert to every matrix for the rest of the page's life.
//
// Fix: read matrix elements directly in the three helpers that otherwise route them through a
// shared `fromArray`, so matrix arrays never share a load site with app arrays. Behaviour and
// results are identical to three r164.
import { Matrix3, Matrix4, Vector3 } from 'three'

const INSTALLED = Symbol.for('ezs.threeElementsKindGuard')

export function installThreeElementsKindGuard() {
  if (Vector3.prototype[INSTALLED]) return false

  Vector3.prototype.setFromMatrixColumn = function setFromMatrixColumn(m, index) {
    const e = m.elements
    const o = index * 4
    return this.set(e[o], e[o + 1], e[o + 2])
  }

  Vector3.prototype.setFromMatrix3Column = function setFromMatrix3Column(m, index) {
    const e = m.elements
    const o = index * 3
    return this.set(e[o], e[o + 1], e[o + 2])
  }

  Matrix4.prototype.clone = function clone() {
    return new Matrix4().copy(this)
  }

  Matrix3.prototype.clone = function clone() {
    return new this.constructor().copy(this)
  }

  Object.defineProperty(Vector3.prototype, INSTALLED, { value: true })
  return true
}
