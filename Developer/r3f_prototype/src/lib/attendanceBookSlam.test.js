import { describe, expect, it } from 'vitest'
import {
  ATTENDANCE_SLAM_COUNT,
  ATTENDANCE_SLAM_DROP_MS,
  ATTENDANCE_SLAM_FIRST_LEAD_MS,
  ATTENDANCE_SLAM_FORWARD_OFFSET,
  ATTENDANCE_SLAM_INTERVAL_MS,
  ATTENDANCE_SLAM_PLAYER_DAMAGE_RATIO,
  ATTENDANCE_SLAM_RADIUS,
  ATTENDANCE_SLAM_RECOVERY_MS,
  ATTENDANCE_SLAM_TOTAL_MS,
  getAttendanceSlamCenter,
  getAttendanceSlamImpactMs,
  getAttendanceSlamLift,
  getAttendanceSlamPhase,
  getAttendanceSlamPlayerDamage,
  isInAttendanceSlamZone,
} from './attendanceBookSlam.js'
import { MATH_TEACHER_PLAYER_DAMAGE_RATIO } from './mathTeacherSpecial.js'

describe('B02 attendance book slam', () => {
  it('slams three times on a fixed schedule', () => {
    expect(ATTENDANCE_SLAM_COUNT).toBe(3)
    expect([0, 1, 2].map(getAttendanceSlamImpactMs)).toEqual([
      ATTENDANCE_SLAM_FIRST_LEAD_MS,
      ATTENDANCE_SLAM_FIRST_LEAD_MS + ATTENDANCE_SLAM_INTERVAL_MS,
      ATTENDANCE_SLAM_FIRST_LEAD_MS + 2 * ATTENDANCE_SLAM_INTERVAL_MS,
    ])
    expect(ATTENDANCE_SLAM_TOTAL_MS).toBe(getAttendanceSlamImpactMs(2) + ATTENDANCE_SLAM_RECOVERY_MS)
  })

  it('three hits together (raw ~27%) stay a bit above one B01 swing (raw 20%) and can never kill', () => {
    let hp = 100
    for (let i = 0; i < ATTENDANCE_SLAM_COUNT; i += 1) hp -= getAttendanceSlamPlayerDamage(hp)
    const lost = (100 - hp) / 100
    expect(ATTENDANCE_SLAM_PLAYER_DAMAGE_RATIO).toBeLessThan(MATH_TEACHER_PLAYER_DAMAGE_RATIO)
    expect(lost).toBeGreaterThan(0.25)
    expect(lost).toBeLessThan(0.3)
    expect(hp).toBeGreaterThan(0)
    expect(getAttendanceSlamPlayerDamage(-5)).toBe(0)
  })

  it('hits only the circle in front; the back side is a safe zone', () => {
    const facePlusZ = getAttendanceSlamCenter({ originX: 0, originZ: 0, yaw: 0 })
    expect(facePlusZ.x).toBeCloseTo(0)
    expect(facePlusZ.z).toBeCloseTo(ATTENDANCE_SLAM_FORWARD_OFFSET)
    const zone = (x, z) => isInAttendanceSlamZone({ centerX: facePlusZ.x, centerZ: facePlusZ.z, targetX: x, targetZ: z })
    expect(zone(0, 1.0)).toBe(true)
    expect(zone(0.5, 1.2)).toBe(true)
    expect(zone(0, -0.3)).toBe(false)
    expect(zone(0, -1.0)).toBe(false)
    expect(zone(1.0, 0)).toBe(false)
    // 원 뒤쪽 끝은 보스 중심보다 앞이다.
    expect(ATTENDANCE_SLAM_FORWARD_OFFSET - ATTENDANCE_SLAM_RADIUS).toBeGreaterThan(0)
    const faceMinusX = getAttendanceSlamCenter({ originX: 2, originZ: 3, yaw: -Math.PI / 2 })
    expect(faceMinusX.x).toBeCloseTo(2 - ATTENDANCE_SLAM_FORWARD_OFFSET)
    expect(faceMinusX.z).toBeCloseTo(3)
  })

  it('telegraph fill grows to full exactly at each impact and flags the impact', () => {
    expect(getAttendanceSlamPhase(0)).toMatchObject({ slamIndex: 0, progress: 0, done: false })
    expect(getAttendanceSlamPhase(ATTENDANCE_SLAM_FIRST_LEAD_MS / 2).progress).toBeCloseTo(0.5)
    const firstImpact = getAttendanceSlamPhase(getAttendanceSlamImpactMs(0))
    expect(firstImpact.slamIndex).toBe(1)
    expect(firstImpact.impactAgeMs).toBe(0)
    expect(firstImpact.progress).toBe(0)
    expect(getAttendanceSlamPhase(getAttendanceSlamImpactMs(2) + 10)).toMatchObject({ slamIndex: 3, done: false })
    expect(getAttendanceSlamPhase(ATTENDANCE_SLAM_TOTAL_MS).done).toBe(true)
  })

  it('book is overhead before each drop and on the floor at each impact', () => {
    for (let i = 0; i < ATTENDANCE_SLAM_COUNT; i += 1) {
      const impact = getAttendanceSlamImpactMs(i)
      expect(getAttendanceSlamLift(impact - ATTENDANCE_SLAM_DROP_MS - 1)).toBeGreaterThan(0.95)
      expect(getAttendanceSlamLift(impact - 1)).toBeLessThan(0.05)
      expect(getAttendanceSlamLift(impact)).toBeLessThan(0.05)
    }
    expect(getAttendanceSlamLift(0)).toBe(0)
    expect(getAttendanceSlamLift(ATTENDANCE_SLAM_TOTAL_MS)).toBe(0)
  })
})
