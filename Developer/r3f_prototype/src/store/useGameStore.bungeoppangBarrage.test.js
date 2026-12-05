// S7 붕어빵 아저씨 「붕어빵 백열난타」: 남은 HP의 1/3, 감산 무시(2026-12-05 Terry). 규칙 lib/bungeoppangStall.js.
import { beforeEach, describe, expect, it } from 'vitest'
import { useGameStore } from './useGameStore.js'
import { _resetAuthStoreForTests } from './useAuthStore.js'
import { _resetForTests as resetWeaponUnlocksForTests } from '../lib/weaponUnlocks.js'
import { resolveInucon } from '../lib/inucon.js'
import { getRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { subscribeDamageNumber } from '../lib/damageNumbers.js'
import { barrageThirdCents, barrageTickCents, clampBarrageTickHp } from '../lib/bungeoppangStall.js'

// 한 번의 난타를 실제 런타임과 같은 방식(정수 센트 틱 → applyUnmitigatedPlayerDamage)으로 넣는다.
function barrage(ticks = 10) {
  const total = barrageThirdCents(useGameStore.getState().player.hp)
  for (let k = 0; k < ticks; k += 1) {
    const amount = clampBarrageTickHp(barrageTickCents(total, ticks, k) / 100, useGameStore.getState().player.hp)
    if (amount > 0) useGameStore.getState().applyUnmitigatedPlayerDamage(amount, { source: 'bungeoppangVendor', flash: k === 0, showNumber: false })
  }
}
const setHp = (hp, extra = {}) => useGameStore.setState((s) => ({ player: { ...s.player, maxHp: Math.max(hp, s.player.maxHp), hp, ...extra } }))

describe('붕어빵 백열난타 피해 경로', () => {
  beforeEach(() => {
    _resetAuthStoreForTests()
    resetWeaponUnlocksForTests()
    useGameStore.getState().resetGame()
    useGameStore.setState({ phase: 'playing' })
  })

  it('300 → 200 → 133.33 (HP는 소수 그대로)', () => {
    setHp(300)
    barrage()
    expect(useGameStore.getState().player.hp).toBeCloseTo(200, 9)
    barrage()
    expect(useGameStore.getState().player.hp).toBeCloseTo(133.33, 9)
    expect(useGameStore.getState().phase).toBe('playing')
  })

  it('방어력·이누콘(방패)·무적 프레임이 줄이거나 막지 못한다', () => {
    useGameStore.getState().cheatAcquireWeapon('inucon')
    setHp(300, { armor: 6, invulnerable: true })
    const inuconOf = () => resolveInucon(useGameStore.getState(), getRuntimeElapsedMs(useGameStore.getState().elapsedMs))
    const shieldBefore = inuconOf()
    expect(shieldBefore?.hp).toBeGreaterThan(0)
    expect(useGameStore.getState().damagePlayer(30)).toBe(false) // 일반 피해는 무적에 막힌다
    barrage()
    const s = useGameStore.getState()
    expect(s.player.hp).toBeCloseTo(200, 9)
    // 이누콘(방패)은 대신 맞지 않았다, 무적 상태도 건드리지 않는다
    expect(inuconOf().hp).toBe(shieldBefore.hp)
    expect(s.player.invulnerable).toBe(true)
    // 방어력이 있으면 일반 피해는 줄어든다(대조군)
    useGameStore.setState((st) => ({ player: { ...st.player, invulnerable: false }, inucon: { ...inuconOf(), hp: 0, fainted: true, respawnAtMs: 1e12 } }))
    const before = useGameStore.getState().player.hp
    useGameStore.getState().damagePlayer(20)
    expect(before - useGameStore.getState().player.hp).toBeLessThan(20)
  })

  it('첫 접촉 피격 번쩍임: 넉백 없음 표식 + 무적 안 켬, 틱마다 숫자 없음', () => {
    setHp(300)
    const numbers = []
    const off = subscribeDamageNumber((e) => numbers.push(e))
    const token = useGameStore.getState().player.hitFlashToken
    barrage()
    off()
    const p = useGameStore.getState().player
    expect(p.hitFlashToken).toBe(token + 1) // 한 난타에 번쩍임 한 번
    expect(p.noKnockbackHitToken).toBe(p.hitFlashToken) // Player.jsx가 이 토큰이면 밀지 않는다
    expect(p.invulnerable).toBe(false)
    expect(numbers).toHaveLength(0) // 큰 숫자 하나는 노점 컴포넌트가 첫 접촉 때 띄운다
  })

  it('HP 1에서도 죽지 않는다(0.33만 깎임)', () => {
    setHp(1)
    barrage()
    expect(useGameStore.getState().player.hp).toBeCloseTo(0.67, 9)
    expect(useGameStore.getState().phase).toBe('playing')
  })

  it('게임 중이 아니면(정지·레벨업·게임오버) 넣지 않는다', () => {
    setHp(300)
    useGameStore.setState({ phase: 'paused' })
    expect(useGameStore.getState().applyUnmitigatedPlayerDamage(10)).toBe(false)
    expect(useGameStore.getState().player.hp).toBe(300)
  })
})
