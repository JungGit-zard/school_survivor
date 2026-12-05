import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { ENEMY_STATS } from './Enemy.jsx'

const enemySource = readFileSync(new URL('./Enemy.jsx', import.meta.url), 'utf8')
const meshSource = readFileSync(new URL('./ZombieMesh.jsx', import.meta.url), 'utf8')
const visualsSource = readFileSync(new URL('./BossSpecialVisuals.jsx', import.meta.url), 'utf8')
const registrySource = readFileSync(new URL('../lib/sfxRegistry.js', import.meta.url), 'utf8')

const block = (from, to) => {
  const start = enemySource.indexOf(`chargeState.current === '${from}'`)
  const end = enemySource.indexOf(`chargeState.current === '${to}'`, start + 1)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  return enemySource.slice(start, end)
}

describe('2026-12-05 boss special upgrades — Enemy.jsx wiring', () => {
  it('flags only the intended bosses', () => {
    expect(ENEMY_STATS.B01.compassCircle).toBe(true)
    expect(ENEMY_STATS.B02.rollCall).toBe(true)
    expect(ENEMY_STATS.B03.whistleDodgeball).toBe(true)
    expect(ENEMY_STATS.B04.panFlip).toBe(true)
    expect(ENEMY_STATS.B04.soupChain).toBe(true)
    for (const t of ['E05', 'B02', 'B03', 'B04']) expect(ENEMY_STATS[t].compassCircle).toBeUndefined()
    for (const t of ['E05', 'B01', 'B02', 'B04']) expect(ENEMY_STATS[t].whistleDodgeball).toBeUndefined()
    expect(ENEMY_STATS.E05.panFlip).toBeUndefined()
  })

  it('charge end routes B03 to the whistle and B04 to the pan instead of the plain stun', () => {
    expect(enemySource).toContain("chargeState.current = stats.whistleDodgeball ? 'whistleDodgeball' : stats.panFlip ? 'panWindup' : stats.mathTeacherSpecial ? 'mathSwingWindup' : stats.attendanceBookSlam ? 'attendanceSlam' : 'stun'")
    expect(enemySource).toContain('const lockedYaw = Math.atan2(chargeDir.current.x, chargeDir.current.z)')
  })

  it('compass and roll call replace a normal charge only when ready (HP <= 50% + cooldown)', () => {
    expect(enemySource).toContain('stats.compassCircle && isB01CompassReady(specialReadyArgs)')
    expect(enemySource).toContain('stats.rollCall && isB02RollCallReady(specialReadyArgs)')
    expect(enemySource).toContain('c.startAngle = Math.atan2(_dir.z, _dir.x)')
  })

  it('every new move uses current-HP damage, respects i-frames, and never uses the x1.5 contact tag', () => {
    const moves = [
      [block('compassCircle', 'rollCall'), 'getB01CompassPlayerDamage(store.player.hp)'],
      [block('rollCall', 'whistleDodgeball'), 'getB02RollCallPlayerDamage(store.player.hp)'],
      [block('whistleDodgeball', 'panWindup'), 'getB03DodgeballPlayerDamage(store.player.hp)'],
      [block('panWindup', 'panRecover'), 'getB04PanPlayerDamage(store.player.hp)'],
    ]
    for (const [src, dmg] of moves) {
      expect(src).toContain(dmg)
      expect(src).toContain('BOSS_SPECIAL_DAMAGE)')
      expect(src).not.toContain('IGNORE_INVULNERABILITY')
      expect(src).not.toContain('ZOMBIE_CONTACT_DAMAGE')
    }
    expect(enemySource).toContain('store.damagePlayer(getB04SoupChainPlayerDamage(store.player.hp), BOSS_SPECIAL_DAMAGE)')
    expect(enemySource).toContain("export const BOSS_SPECIAL_DAMAGE_SOURCE = 'bossSpecial'")
  })

  it('aim stays locked: whistle and pan face the charge direction, never re-aim at the player', () => {
    for (const src of [block('whistleDodgeball', 'panWindup'), block('panWindup', 'panRecover')]) {
      expect(src).toContain('_applyRotation(groupRef, chargeDir.current.x, chargeDir.current.z, 1)')
      expect(src).not.toContain('_applyRotation(groupRef, _dir')
    }
    expect(block('rollCall', 'whistleDodgeball')).toContain('mark.x = playerPos.x')
  })

  it('B01 swing shows the fan telegraph and fires the chalk/ruler cues; B02 slam pages + heavier third slam', () => {
    const windup = block('mathSwingWindup', 'mathSwingRecover')
    expect(windup).toContain('mathSwingFanRef.current.progress = chargeStateElapsedRef.current / MATH_TEACHER_SWING_WINDUP_MS')
    expect(windup).toContain('emitSfx(B01_RULER_WHACK_SFX)')
    expect(enemySource).toContain('emitSfx(B01_CHALK_SCREECH_SFX)')
    expect(enemySource).toContain("const B02_BOOK_SLAM_HEAVY_SFX = Object.freeze({ id: 'b02BookSlam', volume: 1, rate: 0.82 })")
    expect(enemySource).toContain('emitSfx(slam.slamsDone >= ATTENDANCE_SLAM_COUNT ? B02_BOOK_SLAM_HEAVY_SFX : B02_BOOK_SLAM_SFX)')
  })

  it('only emits sound ids soundmini registered', () => {
    const ids = [...enemySource.matchAll(/Object\.freeze\(\{ id: '(b0[1-4][A-Za-z]+)'/g)].map((m) => m[1])
    expect(new Set(ids)).toEqual(new Set([
      'b01ChalkScreech', 'b01RulerWhack', 'b01CompassSweep', 'b01CompassThunk', 'b02PageFlip', 'b02BookSlam',
      'b02RollCallBeep', 'b03Whistle', 'b03DodgeballThrow', 'b04PanSizzle', 'b04PanBang',
    ]))
    for (const id of ids) expect(registrySource).toContain(`${id}:`)
  })

  it('egg puddles slow (no damage) on a clock that keeps running outside the boss state machine', () => {
    expect(enemySource).toContain('applyPlayerSlow(playerSlow, B04_PAN_SLOW_MUL, B04_PAN_SLOW_REFRESH_MS)')
    const puddle = enemySource.slice(enemySource.indexOf('const panEggs = panEggsRef.current'), enemySource.indexOf('const authoredAttackBoss'))
    expect(puddle).not.toContain('damagePlayer')
  })

  it('mounts each visual only for its boss and resets all special state on slot reuse', () => {
    for (const s of [
      '<BossFanTelegraph fanRef={mathSwingFanRef}', '<B01CompassVisual compassRef={compassRef} />',
      '<B02RollCallVisual rollRef={rollCallRef} />', '<B03DodgeballVisual dodgeRef={dodgeRef} />',
      '<BossFanTelegraph fanRef={panFanRef}', '<B04PanEggsVisual panRef={panEggsRef} />', '<B04SoupChainVisual chainRef={soupChainRef} />',
      'compassRef.current.lastStartAgeMs = -Infinity', 'rollCallRef.current.lastStartAgeMs = -Infinity',
      'panEggsRef.current.eggsActive = false', 'soupChainRef.current = createB04SoupChainState()',
    ]) expect(enemySource).toContain(s)
  })

  it('poses + props: pan is the last chef-arm child, roll call shows the book, props are toon + outline', () => {
    expect(meshSource).toContain("<group name=\"chefPanRig\" ref={reg('chefPan')} visible={false}>")
    expect(meshSource).toContain("pt.chefPan.visible = panFlipActive")
    expect(meshSource).toContain('pt.attendanceBook.visible = attendanceSlamActive || rollCallActive')
    expect(meshSource).toContain("export const BOSS_SPECIAL_POSE_PHASES = Object.freeze(['compass', 'rollCall', 'whistle', 'panFlip'])")
    expect(visualsSource).toContain('getCachedOutlineMat()')
    expect(visualsSource).toContain('getCachedToonMat(color, emissive)')
    expect(enemySource).toContain("{!staticPose && animPhase === 'rollCall' && <RollCallToonCue y={CHARGE_CUE_LAYOUT.y} />}")
  })
})
