import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { ENEMY_STATS } from './Enemy.jsx'

const enemySource = readFileSync(new URL('./Enemy.jsx', import.meta.url), 'utf8')
const meshSource = readFileSync(new URL('./ZombieMesh.jsx', import.meta.url), 'utf8')

describe('B02 attendance book slam runtime wiring', () => {
  it('B02 charges twice as fast for half as long (same distance) and then slams', () => {
    expect(ENEMY_STATS.B02.attendanceBookSlam).toBe(true)
    expect(ENEMY_STATS.B02.chargeSpeed).toBe(2.8)
    expect(ENEMY_STATS.B02.chargeDuration).toBe(1100)
    expect(ENEMY_STATS.B02.chargeSpeed * ENEMY_STATS.B02.chargeDuration).toBeCloseTo(1.4 * 2200)
    expect(ENEMY_STATS.B02.mathTeacherSpecial).toBeUndefined()
    expect(ENEMY_STATS.B01.attendanceBookSlam).toBeUndefined()
    expect(ENEMY_STATS.B03.attendanceBookSlam).toBeUndefined()
    expect(enemySource).toContain("stats.mathTeacherSpecial ? 'mathSwingWindup' : stats.attendanceBookSlam ? 'attendanceSlam' : 'stun'")
  })

  it('slams at the locked charge direction and judges each impact with the shared zone test', () => {
    const block = enemySource.slice(
      enemySource.indexOf("chargeState.current === 'attendanceSlam'"),
      enemySource.indexOf("} else if (chargeState.current === 'stun')"),
    )
    expect(block.length).toBeGreaterThan(0)
    expect(block).toContain('_applyRotation(groupRef, chargeDir.current.x, chargeDir.current.z, 1)')
    expect(block).not.toContain('_applyRotation(groupRef, _dir')
    expect(block).toContain('isInAttendanceSlamZone(zone)')
    expect(block).toContain('getAttendanceSlamPlayerDamage(store.player.hp)')
    expect(block).toContain('ZOMBIE_CONTACT_DAMAGE_IGNORE_INVULNERABILITY')
    expect(block).toContain("queueVisualState('animPhase', 'stun')")
    expect(enemySource).toContain('<B02AttendanceSlamTelegraph slamRef={attendanceSlamRef} />')
  })

  it('B02 mesh carries an outlined attendance book that only shows during the special pose', () => {
    expect(meshSource).toContain("ref={reg('attendanceBook')} visible={false}")
    expect(meshSource).toContain("const attendanceSlamActive = type === 'B02' && animPhase === 'special'")
    expect(meshSource).toContain('pt.attendanceBook.visible = attendanceSlamActive')
    expect(meshSource).toContain('getAttendanceSlamLift(specialAgeRef.current * 1000)')
  })
})
