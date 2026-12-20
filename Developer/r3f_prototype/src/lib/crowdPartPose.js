// Per-part pose of the pooled Stage 1-5 crowd (ZombieInstanceLayer), 2026-12-20 (opt1220 gap #3).
//
// Before, every drawn part of every zombie built its matrix from THREE objects each frame: a translate, an Euler →
// matrix, a Studio scale, an offset and a box scale, i.e. five 4x4 multiplies, then a 16-float copy. Every number in
// that chain except the walk angle is fixed per (type, part, state) and Studio revision. This module bakes those numbers
// once into a row and writes a part's matrix straight into the instance buffer:
//   static part (no swinging axis): root (3x4) x baked local (3x4)                   = 36 multiplies
//   swinging part: 1-3 sines, Euler → 3x3, local (3x3 + offset), root x local       ≈ 80 multiplies
// The composition order is the old one: root · T(pivot + Studio offset) · R(angles) · S(Studio scale) · T(offset) · S(box),
// with angles = ((walk constant + amplitude · sin(ω t + φ)) + Studio rotation) + (pose + state pose), so Studio part tuning
// lands exactly where it did (components/ZombieInstanceLayer.pose.test.jsx compares against the old THREE chain for every type).
//
// The GPU version (pose in the vertex shader) was not taken: the crowd boxes are non-indexed RoundedBoxGeometry, 324
// vertices each, drawn twice (body + outline hull), so the per-part pose maths would run ~650 times per part instead of
// once, on the A24's Mali-G57 MC2.

// Stage 2 fugitive/guard and Stage 3 running crew use the sprint cycle.
const SCREEN_RUNNER = new Uint8Array(256); SCREEN_RUNNER[7] = 1; SCREEN_RUNNER[8] = 1; SCREEN_RUNNER[13] = 1; SCREEN_RUNNER[14] = 1

export const CROWD_POSE_PHASES = Object.freeze(['normal', 'warn', 'charge', 'stun'])
export function crowdPosePhaseIndex(phase) { return phase === 'warn' ? 1 : phase === 'charge' ? 2 : phase === 'stun' ? 3 : 0 }

// Row layout (Float64Array, CROWD_POSE_ROW numbers per (type, state, part)).
export const CROWD_POSE_ROW = 44
const P = 0; const C = 3; const A = 6; const W = 9; const F = 12; const SR = 15; const X = 18; const SC = 21; const O = 24; const B = 27
const MOVING = 30; const L = 31 // baked local 3x4 (column-major 3x3, then translation) for parts that don't swing

// The walk/run cycle as c + a · sin(w · t + f) per axis: exactly the numbers (and operand order) of the old
// setPartRotation in ZombieInstanceLayer, so the angles come out bit-identical.
// out[0..2] = c, out[3..5] = a, out[6..8] = w, out[9..11] = f.
export function crowdPartRotationTerms(out, key, type, phase, posed = 0) {
  out.fill(0)
  const set = (axis, c, a = 0, w = 0, f = 0) => { out[axis] = c; out[3 + axis] = a; out[6 + axis] = w; out[9 + axis] = f }
  if (SCREEN_RUNNER[type]) {
    const chase = type === 13 || type === 14
    // pump = sin(13.5 t + π); stride = sin(13.5 t)
    if (key === 'armL') { set(0, chase ? -1.18 : -1.05, .5, 13.5, Math.PI); set(2, chase ? -.20 : -.22, .08, 6.5); return out }
    if (key === 'armR') { set(0, chase ? -1.50 : -1.05, -.5, 13.5, Math.PI); set(2, chase ? .20 : .22, -.08, 6.5); return out }
    if (key === 'shortsL' || key === 'shoeL' || key === 'soleL' || key === 'legL') { set(0, 0, .82, 13.5); return out }
    if (key === 'shortsR' || key === 'shoeR' || key === 'soleR' || key === 'legR') { set(0, 0, -.82, 13.5); return out }
    const torso = key === 'jersey' || key === 'body'
    set(0, key === 'head' ? -.08 : torso ? .36 : 0)
    if (torso) set(2, 0, .055, 7.2)
    return out
  }
  // Posed types stand still in warn/recover (telegraphMove 'hold'/'plant'); E05/B01 keep walking in warn.
  const planted = phase === 'stun' || (posed > 0 && phase === 'warn')
  const walkW = type === 2 ? 9 : type === 3 ? 5 : 7
  const walkA = planted ? 0 : phase === 'charge' ? .55 : .38
  if (key === 'legL' || key === 'footL') { set(0, 0, walkA, walkW); return out }
  if (key === 'legR' || key === 'footR') { set(0, 0, -walkA, walkW); return out }
  if (key === 'armL' || key === 'handL') { set(0, -1.15, planted ? 0 : .06, 2.8); set(2, .12); return out }
  if (key === 'armR' || key === 'handR') { set(0, -1.15, planted ? 0 : .06, 2.8, Math.PI); set(2, -.12); return out }
  if (key === 'head') { set(2, 0, planted ? 0 : .07, 1.6); return out }
  set(0, phase === 'charge' ? .45 : 0)
  return out
}

const terms = new Float64Array(12)
const local = new Float64Array(12)

function axisAngle(row, r, axis, time) {
  const a = row[r + A + axis]
  const c = a !== 0 ? row[r + C + axis] + a * Math.sin(row[r + W + axis] * time + row[r + F + axis]) : row[r + C + axis]
  return (c + row[r + SR + axis]) + row[r + X + axis] // = composeStudioPartOffset(angle, Studio rotation, pose + state pose)
}

// local = T(P) · R(angles) · S(scale) · T(offset) · S(box); withOffset/withBox = false give the parent / frame levels.
function composeLocal(out, row, r, time, withOffset = true, withBox = true) {
  const x = axisAngle(row, r, 0, time); const y = axisAngle(row, r, 1, time); const z = axisAngle(row, r, 2, time)
  // THREE.Matrix4.makeRotationFromEuler, order XYZ.
  const ca = x === 0 ? 1 : Math.cos(x); const sb = x === 0 ? 0 : Math.sin(x)
  const cc = y === 0 ? 1 : Math.cos(y); const sd = y === 0 ? 0 : Math.sin(y)
  const ce = z === 0 ? 1 : Math.cos(z); const sf = z === 0 ? 0 : Math.sin(z)
  const ae = ca * ce; const af = ca * sf; const be = sb * ce; const bf = sb * sf
  const r0 = cc * ce; const r1 = af + be * sd; const r2 = bf - ae * sd
  const r3 = -cc * sf; const r4 = ae - bf * sd; const r5 = be + af * sd
  const r6 = sd; const r7 = -sb * cc; const r8 = ca * cc
  const s0 = row[r + SC]; const s1 = row[r + SC + 1]; const s2 = row[r + SC + 2]
  const k0 = withBox ? s0 * row[r + B] : s0; const k1 = withBox ? s1 * row[r + B + 1] : s1; const k2 = withBox ? s2 * row[r + B + 2] : s2
  out[0] = r0 * k0; out[1] = r1 * k0; out[2] = r2 * k0
  out[3] = r3 * k1; out[4] = r4 * k1; out[5] = r5 * k1
  out[6] = r6 * k2; out[7] = r7 * k2; out[8] = r8 * k2
  let tx = row[r + P]; let ty = row[r + P + 1]; let tz = row[r + P + 2]
  if (withOffset) {
    const o0 = s0 * row[r + O]; const o1 = s1 * row[r + O + 1]; const o2 = s2 * row[r + O + 2]
    tx += r0 * o0 + r3 * o1 + r6 * o2; ty += r1 * o0 + r4 * o1 + r7 * o2; tz += r2 * o0 + r5 * o1 + r8 * o2
  }
  out[9] = tx; out[10] = ty; out[11] = tz
  return out
}

// Bakes one row. position / studioRotation / scale are the part's Studio-composed values (composeStudioPartOffset for
// pivot + Studio offset, the Studio rotation offsets, composeStudioPartMultiplier for the Studio scale).
export function fillCrowdPoseRow(row, r, { key, type, phase, posed = 0, position, studioRotation, scale, offset, box = null, pose = null, statePose = null }) {
  crowdPartRotationTerms(terms, key, type, phase, posed)
  for (let axis = 0; axis < 3; axis += 1) {
    row[r + P + axis] = position[axis]
    row[r + C + axis] = terms[axis]; row[r + A + axis] = terms[3 + axis]; row[r + W + axis] = terms[6 + axis]; row[r + F + axis] = terms[9 + axis]
    row[r + SR + axis] = studioRotation[axis]
    row[r + X + axis] = (pose ? pose[axis] : 0) + (statePose ? statePose[axis] : 0)
    row[r + SC + axis] = scale[axis]
    row[r + O + axis] = offset[axis]
    row[r + B + axis] = box ? box[axis] : 1
  }
  const moving = terms[3] !== 0 || terms[4] !== 0 || terms[5] !== 0
  row[r + MOVING] = moving ? 1 : 0
  if (!moving) { composeLocal(local, row, r, 0); for (let n = 0; n < 12; n += 1) row[r + L + n] = local[n] }
  return row
}

// dst[at..at+15] = root · local (column-major, like Matrix4.elements). me = root Matrix4.elements.
export function writeCrowdPartMatrix(dst, at, me, row, r, time) {
  if (row[r + MOVING] !== 0) return multiplyRootLocal(dst, at, me, composeLocal(local, row, r, time), 0)
  return multiplyRootLocal(dst, at, me, row, r + L)
}

function multiplyRootLocal(dst, at, me, l, o) {
  const m0 = me[0]; const m1 = me[1]; const m2 = me[2]; const m4 = me[4]; const m5 = me[5]; const m6 = me[6]; const m8 = me[8]; const m9 = me[9]; const m10 = me[10]
  for (let c = 0; c < 3; c += 1) {
    const x = l[o + c * 3]; const y = l[o + c * 3 + 1]; const z = l[o + c * 3 + 2]
    dst[at + c * 4] = m0 * x + m4 * y + m8 * z
    dst[at + c * 4 + 1] = m1 * x + m5 * y + m9 * z
    dst[at + c * 4 + 2] = m2 * x + m6 * y + m10 * z
    dst[at + c * 4 + 3] = 0
  }
  const x = l[o + 9]; const y = l[o + 10]; const z = l[o + 11]
  dst[at + 12] = m0 * x + m4 * y + m8 * z + me[12]
  dst[at + 13] = m1 * x + m5 * y + m9 * z + me[13]
  dst[at + 14] = m2 * x + m6 * y + m10 * z + me[14]
  dst[at + 15] = 1
  return dst
}

const frameLocal = new Float64Array(12)
// The frames other things hang on: parent (root · T · R · S) for projectile props/faces, frame (… · T(offset)) for the
// head/body accessories and the E07 face. out = THREE.Matrix4.
export function composeCrowdPartFrame(out, me, row, r, time, withOffset) {
  multiplyRootLocal(out.elements, 0, me, composeLocal(frameLocal, row, r, time, withOffset, false), 0)
  return out
}
