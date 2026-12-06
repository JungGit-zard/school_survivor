// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { STORAGE_KEY, getLevel, getAllLevels, purchase, resetAllLevels, _resetForTests } from './passiveUpgrades.js'
import { getFirebaseProgressRuntimeSnapshot, updateFirebasePlayerProgress } from './firebaseProgress.js'

describe('passiveUpgrades storage layer', () => {
  beforeEach(() => {
    _resetForTests()
  })

  it('빈 저장소에서 getAllLevels()는 모든 카탈로그 키를 0으로 채워 반환한다', () => {
    const all = getAllLevels()
    expect(all.magnet).toBe(0)
    expect(all.moveSpeed).toBe(0)
    expect(all.maxHp).toBe(0)
    expect(all.might).toBe(0)
    expect(all.growth).toBe(0)
    expect(all.armor).toBe(0)
  })

  it('purchase 성공 시 저장 후 round-trip된다', () => {
    const r = purchase('magnet', 30)
    expect(r.ok).toBe(true)
    expect(r.nextLevel).toBe(1)
    expect(r.price).toBe(4)
    expect(r.nextGold).toBe(26)
    expect(getLevel('magnet')).toBe(1)
  })

  it('resetAllLevels clears every saved coin passive level', () => {
    purchase('magnet', 9999)
    purchase('might', 9999)

    resetAllLevels()

    expect(getFirebaseProgressRuntimeSnapshot().progress.passiveUpgrades).toEqual({})
    expect(getLevel('magnet')).toBe(0)
    expect(getLevel('might')).toBe(0)
  })

  it('코인 부족이면 ok:false, 저장 변경 없음', () => {
    const r = purchase('magnet', 3)
    expect(r).toMatchObject({ ok: false, reason: 'insufficient', price: 4 })
    expect(getLevel('magnet')).toBe(0)
  })

  it('maxLevel(magnet 10)까지만 구매 가능하고 그다음은 maxLevel로 차단된다', () => {
    for (let i = 0; i < 10; i += 1) expect(purchase('magnet', 9999).ok).toBe(true)
    const r = purchase('magnet', 9999)
    expect(r).toMatchObject({ ok: false, reason: 'maxLevel' })
    expect(getLevel('magnet')).toBe(10)
  })

  it('신규 패시브(armor/cooldown/greed)도 구매 가능하다', () => {
    expect(purchase('armor', 9999)).toMatchObject({ ok: true, nextLevel: 1, price: 10 })
    expect(purchase('cooldown', 9999)).toMatchObject({ ok: true, nextLevel: 1, price: 5 })
    expect(purchase('greed', 9999)).toMatchObject({ ok: true, nextLevel: 1, price: 4 })
  })

  it('maxLevel을 넘는 옛 저장값은 maxLevel로 잘라 읽는다', () => {
    updateFirebasePlayerProgress((progress) => {
      progress.passiveUpgrades = { armor: 40, might: 3 }
      return progress
    })
    expect(getLevel('armor')).toBe(10)
    expect(getAllLevels().armor).toBe(10)
    expect(getAllLevels().might).toBe(3)
    expect(purchase('armor', 9999)).toMatchObject({ ok: false, reason: 'maxLevel' })
  })

  it('미지정 id는 unknownId로 차단된다', () => {
    expect(purchase('bogus', 9999)).toMatchObject({ ok: false, reason: 'unknownId' })
  })

  it('미지정 키는 Firebase runtime에 보존하되 getLevel/getAllLevels에는 노출하지 않는다', () => {
    updateFirebasePlayerProgress((progress) => {
      progress.passiveUpgrades = { magnet: 1, futureKey: 5 }
      return progress
    })
    expect(getLevel('futureKey')).toBe(0)
    expect(getAllLevels().futureKey).toBeUndefined()

    purchase('magnet', 9999)
    const raw = getFirebaseProgressRuntimeSnapshot().progress.passiveUpgrades
    expect(raw.futureKey).toBe(5)
    expect(raw.magnet).toBe(2)
  })

  it('잘못된 Firebase passive 값은 모두 0으로 처리하고 예외를 던지지 않는다', () => {
    updateFirebasePlayerProgress((progress) => {
      progress.passiveUpgrades = 'not-json'
      return progress
    })
    expect(() => getAllLevels()).not.toThrow()
    expect(getAllLevels().magnet).toBe(0)
  })
})
