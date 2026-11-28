import { describe, expect, it } from 'vitest'
import { bagSwingState, playerArmActionState } from '../lib/refs.js'
import { getActivePlayerArmAction, startPlayerArmAction } from '../lib/playerArmAction.js'
import { readFileSync } from 'node:fs'
import {
  HEAL_EFFECT_DURATION_MS,
  INV_DURATION,
  PLAYER_HIT_KNOCKBACK_MS,
  PLAYER_HIT_KNOCKBACK_SPEED,
  HEAL_EFFECT_MIN_INTERVAL_MS,
  MATILDA_FAINTED_POSE_ROTATION_Z,
  MATILDA_FAINTED_POSE_Y_OFFSET,
  getPlayerVisualPoseTransform,
  advancePlayerStep,
  resetPlayerPoseGlobals,
  resolvePlayerHitKnockback,
  shouldStartHealEffect,
} from './Player.jsx'

describe('player hit knockback', () => {
  it('pushes the player backward from the last facing direction at a stable speed', () => {
    // Terry 2026-11-22: 넉백 속도 4 → 2u/s (거리 0.64 → 0.32u).
    expect(resolvePlayerHitKnockback({ x: 3, z: 4 })).toEqual({ x: -1.2, y: 0, z: -1.6 })
    expect(resolvePlayerHitKnockback({ x: 0, z: 0 })).toEqual({ x: 0, y: 0, z: -2 })
  })

  it('Terry 2026-11-22: i-frames 260ms and knockback 2u/s x 160ms (half of 520ms / 0.64u)', () => {
    expect(INV_DURATION).toBe(260)
    expect(PLAYER_HIT_KNOCKBACK_SPEED).toBe(2)
    expect(PLAYER_HIT_KNOCKBACK_MS).toBe(160)
    expect(PLAYER_HIT_KNOCKBACK_SPEED * PLAYER_HIT_KNOCKBACK_MS / 1000).toBeCloseTo(0.32, 10)
  })

  it('uses the shared fixed-step clock for knockback, facing, and invulnerability timers', () => {
    const source = readFileSync(new URL('./Player.jsx', import.meta.url), 'utf8')
    expect(source).toContain("import { createGameplayFixedStepClock, runGameplayFixedSteps } from '../lib/gameplayFrameTime.js'")
    expect(source).toContain('runGameplayFixedSteps(gameplayClockRef.current, delta, (dt) =>')
    expect(source).toContain('knockbackRemainingMs.current - dt * 1000')
    expect(source).toContain('Math.min(1, dt * TURN_SPEED)')
    expect(source).toContain('invTimer.current += dt * 1000')
  })

  it('turns heal tokens into the pooled picked heal burst (Kenney toon cut, no outline)', () => {
    const source = readFileSync(new URL('./Player.jsx', import.meta.url), 'utf8')
    expect(source).toContain('function PlayerHealEffect')
    expect(source).toContain('<PlayerHealEffect token={healFlashToken} />')
    expect(source).toContain('spawnVfxBurst(VFX_BURST.HEAL, playerPos.x, 0, playerPos.z, 1)')
    // Terry 2026-11-15 pick: same 0.8 s life as the trial's kenney_toon level-up entry.
    expect(HEAL_EFFECT_DURATION_MS).toBe(800)
  })

  it('does not restart the heal pulse for frequent heals (one effect at a time, minimum interval)', () => {
    expect(shouldStartHealEffect(0, -Infinity)).toBe(true)
    const gap = Math.max(HEAL_EFFECT_DURATION_MS, HEAL_EFFECT_MIN_INTERVAL_MS)
    expect(HEAL_EFFECT_MIN_INTERVAL_MS).toBeGreaterThanOrEqual(HEAL_EFFECT_DURATION_MS)
    expect(shouldStartHealEffect(1000 + 150, 1000)).toBe(false)
    expect(shouldStartHealEffect(1000 + gap - 1, 1000)).toBe(false)
    expect(shouldStartHealEffect(1000 + gap, 1000)).toBe(true)
    const source = readFileSync(new URL('./Player.jsx', import.meta.url), 'utf8')
    expect(source).toContain('if (shouldStartHealEffect(nowMs, lastStartMsRef.current))')
  })

  it('uses a Matilda-only fainted floor pose after gameover while keeping ordinary play upright', () => {
    expect(getPlayerVisualPoseTransform({ phase: 'playing', deathCause: null })).toEqual({
      rotation: [0, 0, 0],
      position: [0, 0, 0],
    })
    expect(getPlayerVisualPoseTransform({ phase: 'gameover', deathCause: 'enemy' })).toEqual({
      rotation: [0, 0, 0],
      position: [0, 0, 0],
    })

    // 손키스 하트가 날아오는 동안('kiss')은 아직 서 있고, 터진 뒤에 쓰러진다.
    expect(getPlayerVisualPoseTransform({ phase: 'gameover', deathCause: 'matilda', kissStage: 'kiss' })).toEqual({
      rotation: [0, 0, 0],
      position: [0, 0, 0],
    })
    expect(getPlayerVisualPoseTransform({ phase: 'gameover', deathCause: 'matilda', kissStage: 'hit' }).rotation)
      .toEqual([0, 0, MATILDA_FAINTED_POSE_ROTATION_Z])
    expect(getPlayerVisualPoseTransform({ phase: 'gameover', deathCause: 'enemy', kissStage: 'hit' }).rotation).toEqual([0, 0, 0])

    const matildaPose = getPlayerVisualPoseTransform({ phase: 'gameover', deathCause: 'matilda' })
    expect(matildaPose.rotation).toEqual([0, 0, MATILDA_FAINTED_POSE_ROTATION_Z])
    expect(matildaPose.position).toEqual([0, MATILDA_FAINTED_POSE_Y_OFFSET, 0])
    expect(Math.abs(MATILDA_FAINTED_POSE_ROTATION_Z)).toBeCloseTo(Math.PI / 2, 6)
    expect(MATILDA_FAINTED_POSE_Y_OFFSET).toBeGreaterThan(0)
    expect(MATILDA_FAINTED_POSE_Y_OFFSET).toBeLessThan(0.4)
  })

  it('wires the Matilda fainted pose to the rendered player body and clears movement on gameover', () => {
    const source = readFileSync(new URL('./Player.jsx', import.meta.url), 'utf8')

    expect(source).toContain('const deathCause = useGameStore((s) => s.deathCause)')
    expect(source).toContain('const visualPose = getPlayerVisualPoseTransform({ phase, deathCause, kissStage })')
    expect(source).toContain('<group position={visualPose.position} rotation={visualPose.rotation}>')
    expect(source).toContain('movingRef.current = false')
  })
})

describe('player footsteps', () => {
  const BASE_SPEED = 3      // useGameStore BASE_PLAYER.speed
  const DT = 1 / 60

  // 고정 스텝 루프를 그대로 흉내내서, 1초 동안 실제로 몇 발이 울리는지 센다.
  function countSteps({ seconds, moving, speed = BASE_SPEED }) {
    const state = { distance: 1.5 }
    let steps = 0
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      if (advancePlayerStep(state, typeof moving === 'function' ? moving(i) : moving, speed, DT)) steps++
    }
    return steps
  }

  // 걷기 시작하는 순간 한 발(디딤발)이 먼저 울리고, 그 뒤로 보폭마다 한 발씩이다.
  // 따라서 정상 보행 박자는 (총 발소리 - 첫 디딤발) / 초.
  const cadencePerSecond = (seconds, speed) => (countSteps({ seconds, moving: true, speed }) - 1) / seconds

  it('rings exactly twice a second while walking at the base speed', () => {
    expect(cadencePerSecond(10, BASE_SPEED)).toBe(2)
    expect(cadencePerSecond(60, BASE_SPEED)).toBe(2)
    // 걷기 시작 즉시 첫 발이 울린다(반 보 기다리지 않는다).
    expect(countSteps({ seconds: 1, moving: true })).toBe(3)
  })

  it('keeps the stride distance fixed, so speed upgrades quicken the cadence', () => {
    // 이동속도 +30%(moveSpeed 10레벨)면 걸음도 30% 빨라진다: 2.0 → 2.6보/초.
    // 3*1.3은 부동소수 경계라 매 보폭이 문턱에 정확히 걸린다. 긴 창으로 재고 근사 비교한다.
    expect(cadencePerSecond(100, BASE_SPEED * 1.3)).toBeCloseTo(2.6, 1)
    expect(cadencePerSecond(10, BASE_SPEED * 2)).toBe(4)
    // 정상 보행 간격은 어떤 속도에서도 POLYPHONY_COOLDOWN.playerStep(140ms)보다 성기다.
    // 즉 쿨다운은 조이스틱 연타만 막고 정상 걸음은 한 발도 잡아먹지 않는다.
    expect(1000 / cadencePerSecond(10, BASE_SPEED * 2)).toBeGreaterThan(140)
  })

  it('never rings while standing still', () => {
    expect(countSteps({ seconds: 10, moving: false })).toBe(0)
    expect(countSteps({ seconds: 10, moving: true, speed: 0 })).toBe(0)
  })

  it('stops ringing the moment the player stops, and resumes on the next move', () => {
    const state = { distance: 1.5 }
    // 걷는 중: 첫 프레임에 곧바로 한 발.
    expect(advancePlayerStep(state, true, BASE_SPEED, DT)).toBe(true)
    // 멈춤: 아무리 오래 서 있어도 무음.
    for (let i = 0; i < 600; i++) expect(advancePlayerStep(state, false, BASE_SPEED, DT)).toBe(false)
    // 다시 출발: 반 보 기다리지 않고 즉시 울린다.
    expect(advancePlayerStep(state, true, BASE_SPEED, DT)).toBe(true)
  })

  it('stays silent during knockback, because movingRef is forced false there', () => {
    const source = readFileSync(new URL('./Player.jsx', import.meta.url), 'utf8')
    expect(source).toContain('movingRef.current = false')
    expect(source).toContain('advancePlayerStep(stepState.current, movingRef.current, speed, dt)')
  })

  it('emits the registered playerStep sound quietly with rate jitter', () => {
    const source = readFileSync(new URL('./Player.jsx', import.meta.url), 'utf8')
    expect(source).toContain("emitSfx({ id: 'playerStep', volume: PLAYER_STEP_VOLUME, rate: 0.92 + Math.random() * 0.16 })")
    // 발소리는 배경이라 코드베이스의 어떤 emit보다도 조용해야 한다(최저 기존값 0.18).
    expect(source).toContain('const PLAYER_STEP_VOLUME = 0.15')
  })
})

describe('player visual lifecycle', () => {
  it('restores the body visibility whenever the phase leaves playing (blink cannot stick off)', () => {
    const source = readFileSync(new URL('./Player.jsx', import.meta.url), 'utf8')
    const notPlaying = source.slice(source.indexOf("if (phase !== 'playing') {"))
    const branch = notPlaying.slice(0, notPlaying.indexOf('return'))
    expect(branch).toContain('meshGroup.current.visible = true')
  })

  it('clears the shared bag-swing and arm-action pose globals when the gameplay player unmounts', () => {
    bagSwingState.active = true
    bagSwingState.progress = 0.4
    startPlayerArmAction(playerArmActionState, 'boxCutter', 120_000)

    resetPlayerPoseGlobals()

    expect(bagSwingState).toMatchObject({ active: false, progress: 0 })
    expect(getActivePlayerArmAction(playerArmActionState, 120_100)).toBe(null)
    const source = readFileSync(new URL('./Player.jsx', import.meta.url), 'utf8')
    expect(source).toContain('useEffect(() => () => resetPlayerPoseGlobals(), [])')
  })
})
