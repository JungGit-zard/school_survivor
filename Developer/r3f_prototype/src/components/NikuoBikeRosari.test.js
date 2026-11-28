import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { DEFAULT_PLAYER_APPEARANCE } from '../lib/playerAppearance.js'
import { NIKUO_BIKE_PILLION } from './NikuoBike.jsx'
import {
  ROSARI_PILLION, ROSARI_PILLION_POSE, ROSARI_V9_JOINTS, rosariBikeToRaw, rosariRawToBike,
} from './NikuoBikeRosari.jsx'

const V = (a) => new THREE.Vector3(...a)
const Q = (euler) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...euler, 'XYZ'))
const source = readFileSync(new URL('./NikuoBikeRosari.jsx', import.meta.url), 'utf8')

// Forward kinematics with the same parent chain the GLB uses: grp_leg* (hip pivot) > sock/shoe meshes.
function footBike(hip, legPose) {
  const knee0 = V(ROSARI_V9_JOINTS.knee)
  const archLocal = V(ROSARI_V9_JOINTS.arch).sub(knee0).applyQuaternion(Q(legPose.knee)).add(knee0)
  return rosariRawToBike(archLocal.applyQuaternion(Q(legPose.leg)).add(V(hip)))
}
function kneeBike(hip, legPose) {
  return rosariRawToBike(V(ROSARI_V9_JOINTS.knee).applyQuaternion(Q(legPose.leg)).add(V(hip)))
}
function handBike(shoulder, hand, euler) {
  return rosariRawToBike(V(hand).applyQuaternion(Q(euler)).add(V(shoulder)))
}

describe('Rosari on the Nikuo bike pillion', () => {
  it('is the default in-game Rosari (PlayerV9Model at gameplay size), not a new model', () => {
    expect(DEFAULT_PLAYER_APPEARANCE).toBe('v9') // a different default needs its own pillion pose
    expect(source).toContain("import PlayerV9Model")
    expect(source).toMatch(/<PlayerV9Model [^>]*gameplay[^>]*pose=\{poseRosariPillion\}[^>]*shadow=\{false\}/)
    expect(source).not.toMatch(/useGLTF|\.glb\?url/)
  })

  it('round-trips between GLB and bike coordinates and seats her hips on the tail hump', () => {
    const p = new THREE.Vector3(0.3, 1.7, -0.2)
    expect(rosariBikeToRaw(rosariRawToBike(p)).distanceTo(p)).toBeLessThan(1e-9)
    const hip = rosariRawToBike(V(ROSARI_V9_JOINTS.hipCenter))
    const seat = V(NIKUO_BIKE_PILLION.seat)
    expect(hip.x).toBeCloseTo(0, 9)
    expect(hip.z).toBeCloseTo(seat.z, 9)
    expect(hip.y - seat.y).toBeCloseTo(ROSARI_PILLION.hipLift, 9)
    expect(ROSARI_PILLION.hipLift).toBeGreaterThan(0.03)
    expect(ROSARI_PILLION.hipLift).toBeLessThan(0.1)
    expect(ROSARI_PILLION.pitch).toBeGreaterThan(0.2) // leaning in toward Nikuo's back
  })

  it('bends her knees and puts each foot on its pillion peg', () => {
    for (const [hip, pose, peg] of [
      [ROSARI_V9_JOINTS.hipR, ROSARI_PILLION_POSE.legR, NIKUO_BIKE_PILLION.pegs[0]],
      [ROSARI_V9_JOINTS.hipL, ROSARI_PILLION_POSE.legL, NIKUO_BIKE_PILLION.pegs[1]],
    ]) {
      const foot = footBike(hip, pose)
      expect(foot.distanceTo(V(peg).add(new THREE.Vector3(0, 0.015, 0)))).toBeLessThan(0.01)
      const knee = kneeBike(hip, pose)
      const hipB = rosariRawToBike(V(hip))
      expect(knee.z).toBeGreaterThan(hipB.z + 0.05) // knee forward of the hip
      expect(knee.y).toBeGreaterThan(foot.y + 0.1) // feet hang below the knees
      expect(Math.sign(knee.x)).toBe(Math.sign(peg[0])) // knees stay on their own side
    }
  })

  it('holds on to Nikuo with both hands (hands at his back sides)', () => {
    for (const [shoulder, hand, euler, hold] of [
      [ROSARI_V9_JOINTS.shoulderR, ROSARI_V9_JOINTS.handR, ROSARI_PILLION_POSE.armR, NIKUO_BIKE_PILLION.holds[0]],
      [ROSARI_V9_JOINTS.shoulderL, ROSARI_V9_JOINTS.handL, ROSARI_PILLION_POSE.armL, NIKUO_BIKE_PILLION.holds[1]],
    ]) {
      expect(handBike(shoulder, hand, euler).distanceTo(V(hold))).toBeLessThan(0.06)
    }
  })
})
