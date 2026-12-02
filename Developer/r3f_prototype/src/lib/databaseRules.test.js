import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { getBossKillBonus, getRankingScore } from './rankingScorePolicy.js'
import { DEFAULT_SETTINGS } from './titleSettings.js'
import { FIREBASE_STUDIO_DATASET_KEYS } from './firebaseStudio.js'
import { SAVABLE_PLAYER_OUTFIT_IDS as PLAYER_OUTFIT_IDS, UNLOCKABLE_OUTFIT_IDS } from './playerOutfitIds.js'
import { BOSS_PASSIVE_ITEMS } from './bossPassiveItems.js'
import { isButtonShopOutfitId } from './outfitButtonPrices.js'

const RULES_PATH = fileURLToPath(new URL('../../database.rules.json', import.meta.url))
const FIREBASE_RC_PATH = fileURLToPath(new URL('../../.firebaserc', import.meta.url))
const rules = JSON.parse(readFileSync(RULES_PATH, 'utf-8')).rules

describe('Realtime Database rules', () => {
  // 영구(all-time) 보드는 업스트림 와일드카드 경로 $seasonId='all-time'/$window='allTime'/$periodKey='all-time'에 산다.
  // 같은 이름의 정적 'all-time' 노드를 두면 와일드카드 규칙(lastPlayedAt 검증 포함)을 가려 쓰기가 거부된다.
  it('keeps permanent zero entrants self-owned, monotonic, and deletable independently of season', () => {
    const publicRules = rules.rankingService.v1.public
    expect(publicRules.alltime).toBeUndefined()
    expect(publicRules['all-time']).toBeUndefined()
    const stageEntries = publicRules.$seasonId.stage.$stageId.$window.$periodKey.entries
    const globalEntries = publicRules.$seasonId.global.$window.$periodKey.entries
    const permanent = { $seasonId: 'all-time', $window: 'allTime', $periodKey: 'all-time' }
    expect(evalRule(globalEntries['.read'], permanent)).toBe(true)
    for (let order = 1; order <= 10; order++) expect(evalRule(stageEntries['.read'], { ...permanent, $stageId: `stage${order}` })).toBe(true)
    // allTime 창은 영구 시즌/기간 키 밖에서는 열리지 않는다.
    expect(evalRule(globalEntries['.read'], { ...permanent, $seasonId: 's1' })).toBe(false)
    expect(evalRule(stageEntries['.read'], { ...permanent, $periodKey: '2026-10-25', $stageId: 'stage1' })).toBe(false)
    for (const entries of [globalEntries, stageEntries]) {
      expect(entries.$uid['.write']).toContain('$uid === auth.uid')
      expect(entries.$uid['.write']).toContain('!newData.exists()')
      expect(entries.$uid['.write']).toContain("newData.child('score').val() >= data.child('score').val()")
      expect(entries.$uid.score['.validate']).toContain('newData.val() >= 0')
      expect(entries.$uid.uid['.validate']).toContain('newData.val() === $uid')
    }
  })

  it('denies access by default and keeps user progress private to its owner', () => {
    expect(rules['.read']).toBe(false)
    expect(rules['.write']).toBe(false)
    expect(rules.users.$uid['.read']).toContain('auth.uid === $uid')
    expect(rules.users.$uid['.write']).toContain('auth.uid === $uid')
  })

  it('validates activity and rejects unknown account-bound progress fields', () => {
    const user = rules.users.$uid
    expect(user.activity.lastStartedAt['.validate']).toContain('newData.isString()')
    expect(user.activity.lastStageId['.validate']).toContain('newData.isString()')
    expect(user.consent['.validate']).toContain("'terms'")
    expect(user.consent['.validate']).toContain("'privacy'")
    expect(user.consent.terms.version['.validate']).toContain('newData.isNumber()')
    expect(user.consent.terms.version['.validate']).toContain('newData.val() >= 1')
    expect(user.consent.terms.acceptedAt['.validate']).toContain('newData.isString()')
    expect(user.consent.privacy.version['.validate']).toContain('newData.isNumber()')
    expect(user.consent.privacy.acceptedAt['.validate']).toContain('newData.isString()')
    expect(user.consent.$other['.validate']).toBe(false)
    expect(user.progress.$other['.validate']).toBe(false)
    expect(user.$other['.validate']).toBe(false)
  })

  // titleSettings는 $other:false라 규칙에 없는 키를 쓰면 그 저장이 통째로 거부된다.
  // 설정을 추가할 때마다 여기도 같이 갱신해야 해서, 이름을 하나 빠뜨리면 조용히
  // 저장만 실패한다(hitCameraShake·language가 실제로 그렇게 누락됐었다).
  // DEFAULT_SETTINGS를 정본으로 삼아 전 키를 대조한다.
  it('accepts every Firebase title setting emitted by the player progress snapshot', () => {
    const settings = rules.users.$uid.progress.titleSettings
    const missing = Object.keys(DEFAULT_SETTINGS).filter((key) => settings[key] === undefined)

    expect(missing).toEqual([])
    expect(settings['.validate']).toContain("'unlockAllStagesCheat'")
    expect(settings.unlockAllStagesCheat['.validate']).toContain('newData.isBoolean()')
    expect(settings.language['.validate']).toContain("newData.val() === 'ja'")
    expect(settings.$other['.validate']).toBe(false)
  })

  it('allows RTDB to omit empty optional upgrade maps during first-account creation', () => {
    const progressValidation = rules.users.$uid.progress['.validate']
    const weaponUnlockSchemaVersion = rules.users.$uid.progress.weaponUnlockSchemaVersion

    expect(progressValidation).toContain("'goldTotal'")
    expect(progressValidation).toContain("'records'")
    expect(progressValidation).toContain("'titleSettings'")
    expect(progressValidation).not.toContain("'weaponUnlocks'")
    expect(progressValidation).not.toContain("'weaponPermanentUpgrades'")
    expect(progressValidation).not.toContain("'passiveUpgrades'")
    expect(progressValidation).not.toContain("'bossPassiveUnlocks'")
    expect(weaponUnlockSchemaVersion['.validate']).toContain('newData.val() === 2')
  })

  it('allows every implemented boss passive unlock flag and rejects unknown flags', () => {
    const unlocks = rules.users.$uid.progress.bossPassiveUnlocks

    // 규칙의 고정 키 = 카탈로그 id 전부 (+ $other 거부). 한쪽만 늘리면 저장 전체가 거부된다.
    expect(Object.keys(unlocks).filter((key) => key !== '$other').sort()).toEqual(Object.keys(BOSS_PASSIVE_ITEMS).sort())
    for (const id of ['b01SetSquare', 'b02CorridorPass', 'b03GymWhistle', 'b04ServingLadle', 'b10ApprovalStamp', 'b05PrincipalMic']) {
      expect(unlocks[id]['.validate']).toContain('newData.isBoolean()')
      expect(unlocks[id]['.validate']).toContain('newData.val() === true')
      expect(evalRule(unlocks[id]['.validate'], { newData: ruleData(true) })).toBe(true)
      expect(evalRule(unlocks[id]['.validate'], { newData: ruleData(false) })).toBe(false)
    }
    expect(unlocks.$other['.validate']).toBe(false)
    expect(evalRule(unlocks.$other['.validate'], { newData: ruleData(true) })).toBe(false)
  })

  it('keeps only one canonical Studio route and restricts Studio writes to GOD account', () => {
    const studioV1 = rules.studioWorkspaces.v1
    expect(studioV1.users).toBeUndefined()
    expect(studioV1.canonicalTitlePlayer).toBeUndefined()
    const studio = studioV1.canonical.current
    expect(studio['.read']).toBe(true)
    expect(studio['.write']).toBe(
      "auth != null && auth.token.email === 'zard5388@gmail.com' && auth.token.email_verified === true && auth.token.firebase.sign_in_provider === 'google.com'",
    )
    expect(studio.schemaVersion['.validate']).toContain('newData.val() === 1')
    expect(studio.revision['.validate']).toContain('newData.val() >= 0')
    expect(studio.revision['.validate']).toContain('newData.val() % 1 === 0')
    expect(studio.updatedAt['.validate']).toContain('newData.isString()')
    expect(studio.datasets.tunings['.validate']).toContain('newData.isString()')
    expect(studio.datasets.tunings['.validate']).toContain('length <= 1000000')
    expect(studio['.validate']).toContain("'datasets'")
    expect(Object.keys(studio.datasets).filter((key) => !key.startsWith('.')).sort())
      .toEqual([...FIREBASE_STUDIO_DATASET_KEYS, '$other'].sort())
    expect(studio.datasets.$other['.validate']).toBe(false)
    expect(studio.$other['.validate']).toBe(false)
  })

  it('keeps inspection control publicly readable and Google-master writable with a closed schema', () => {
    const inspection = rules.runtimeControl.v1.inspection
    expect(inspection['.read']).toBe(true)
    expect(inspection['.write']).toBe(
      "auth != null && auth.token.email === 'zard5388@gmail.com' && auth.token.email_verified === true && auth.token.firebase.sign_in_provider === 'google.com'",
    )
    expect(inspection['.validate']).toContain("'schemaVersion'")
    expect(inspection.schemaVersion['.validate']).toContain('newData.val() === 1')
    expect(inspection.enabled['.validate']).toContain('newData.isBoolean()')
    expect(inspection.startsAt['.validate']).toContain('now - 300000')
    expect(inspection.endsAt['.validate']).toContain("newData.parent().child('startsAt').val()")
    expect(inspection.endsAt['.validate']).toContain('604800000')
    expect(inspection.message['.validate']).toContain('length <= 200')
    expect(inspection.updatedAt['.validate']).toContain('now + 300000')
    expect(inspection.updatedByUid['.validate']).toContain('newData.val() === auth.uid')
    expect(inspection.$other['.validate']).toBe(false)
    expect(rules.runtimeControl.v1.$other['.validate']).toBe(false)
  })

  it('keeps global daily/weekly rows publicly readable and owner-writable per uid', () => {
    const entries = rules.rankingService.v1.public.$seasonId.global.$window.$periodKey.entries
    expect(entries['.read']).toContain("$window === 'daily' || $window === 'weekly'")
    expect(entries['.write']).toBeUndefined() // 버킷 레벨 광역 쓰기 없음 — $uid 노드가 소유권을 강제
    expect(entries.$uid['.write']).toContain('$uid === auth.uid')
    expect(entries['.indexOn']).toContain('score')
  })

  it('keeps daily/weekly stage rows publicly readable through stage4 and owner-writable per uid', () => {
    const entries = rules.rankingService.v1.public.$seasonId.stage.$stageId.$window.$periodKey.entries
    expect(entries['.read']).toContain("$window === 'daily' || $window === 'weekly'")
    expect(entries['.read']).toContain("$stageId === 'stage1'")
    expect(entries['.read']).toContain("$stageId === 'stage4'")
    expect(entries['.write']).toBeUndefined()
    expect(entries.$uid['.write']).toContain('$uid === auth.uid')
    expect(entries.$uid['.write']).toContain("newData.child('stageId').val() === $stageId")
    expect(entries['.indexOn']).toContain('score')
  })

  it('pins Firebase deployments to the production project', () => {
    const config = JSON.parse(readFileSync(FIREBASE_RC_PATH, 'utf-8'))
    expect(config.projects.default).toBe('escape-zombie-school')
  })
})

// 실제 규칙 문자열을 RTDB RuleDataSnapshot API를 흉내낸 목으로 평가한다(에뮬레이터/rules-unit-testing
// 미설치 환경의 fallback). 규칙 문자열은 RuleData API를 제외하면 유효한 JS라 new Function으로 실행 가능.
function ruleData(value) {
  return {
    exists: () => value !== undefined && value !== null,
    child: (key) => ruleData(value == null ? undefined : value[key]),
    val: () => value,
    isNumber: () => typeof value === 'number',
    isBoolean: () => typeof value === 'boolean',
    isString: () => typeof value === 'string',
    hasChildren: (keys) => keys.every((key) => value != null && value[key] !== undefined),
  }
}

function evalRule(expr, { newData, data, auth = null, $uid, $window, $stageId, $seasonId, $periodKey }) {
  // eslint-disable-next-line no-new-func
  const fn = new Function('newData', 'data', 'auth', '$uid', '$window', '$stageId', '$seasonId', '$periodKey', `return (${expr})`)
  return fn(newData, data, auth, $uid, $window, $stageId, $seasonId, $periodKey)
}

// 엔트리 전체가 accept되려면 .write + 엔트리 .validate + 모든 자식 .validate가 전부 true여야 한다.
function fullyAccepts(entryRule, { entry, existing, auth, $uid, $window, $stageId, $seasonId, $periodKey }) {
  const newData = ruleData(entry)
  const data = ruleData(existing)
  const ctx = { newData, data, auth, $uid, $window, $stageId, $seasonId, $periodKey }
  if (!evalRule(entryRule['.write'], ctx)) return false
  // RTDB는 삭제(newData가 없음)에는 .validate를 실행하지 않는다.
  if (!newData.exists()) return true
  if (!evalRule(entryRule['.validate'], ctx)) return false
  for (const [child, rule] of Object.entries(entryRule)) {
    if (child.startsWith('.') || child === '$other') continue
    if (rule?.['.validate'] == null) continue
    // RTDB skips child validation for absent/deleted optional fields, and data
    // at a child rule is that child's old snapshot, not the whole entry.
    if (entry[child] === undefined || entry[child] === null) continue
    if (!evalRule(rule['.validate'], { newData: ruleData(entry[child]), data: ruleData(existing?.[child]), auth, $uid, $window, $stageId, $seasonId, $periodKey })) return false
  }
  return true
}

function honestEntry({ uid = 'me', stageId = 'stage2', timeMs = 50000, cleared = true, displayName = 'Neo' } = {}) {
  const survivalSeconds = Math.floor(timeMs / 1000)
  const bossBonus = cleared ? getBossKillBonus({ stageId, survivalSeconds }) : 0
  const score = getRankingScore({ stageId, survivalSeconds, cleared, bossBonus })
  return { uid, displayName, score, timeMs, cleared, stageId, submittedAt: Date.now() }
}

describe('ranking entry write rules (evaluated against the real rule strings)', () => {
  const stageRule = rules.rankingService.v1.public.$seasonId.stage.$stageId.$window.$periodKey.entries.$uid
  const globalRule = rules.rankingService.v1.public.$seasonId.global.$window.$periodKey.entries.$uid

  const base = { auth: { uid: 'me' }, $uid: 'me', $window: 'daily', $stageId: 'stage2', $seasonId: 's1', $periodKey: '2026-10-25' }
  const permanentPath = { $window: 'allTime', $seasonId: 'all-time', $periodKey: 'all-time' }

  describe.each([
    ['alltime', stageRule, 'allTime'],
    ['daily', stageRule, 'daily'],
    ['weekly', stageRule, 'weekly'],
  ])('%s stage deletion and write regression', (_name, entryRule, window) => {
    const path = window === 'allTime' ? permanentPath : { $window: window }
    const context = { ...base, ...path, existing: honestEntry(), entry: null }

    it('allows the authenticated owner to delete an existing entry without stageId payload', () => {
      expect(fullyAccepts(entryRule, context)).toBe(true)
    })

    it('denies another user or signed-out deletion', () => {
      expect(fullyAccepts(entryRule, { ...context, auth: { uid: 'other' } })).toBe(false)
      expect(fullyAccepts(entryRule, { ...context, auth: null })).toBe(false)
    })

    it('denies a mismatched stage on both creation and update', () => {
      const entry = honestEntry({ stageId: 'stage1' })
      expect(fullyAccepts(entryRule, { ...context, entry, existing: null })).toBe(false)
      expect(fullyAccepts(entryRule, { ...context, entry, existing: { score: 0 } })).toBe(false)
    })

    it('denies lower scores but allows equal or higher scores and a zero first entry', () => {
      const entry = honestEntry()
      expect(fullyAccepts(entryRule, { ...context, entry, existing: { score: entry.score + 1 } })).toBe(false)
      expect(fullyAccepts(entryRule, { ...context, entry, existing: { score: entry.score } })).toBe(true)
      expect(fullyAccepts(entryRule, { ...context, entry, existing: { score: entry.score - 1 } })).toBe(true)
      expect(fullyAccepts(entryRule, { ...context, entry: { ...entry, score: 0, timeMs: 0, cleared: false }, existing: null })).toBe(true)
    })

    it('keeps path stage and period whitelists outside the deletion exception', () => {
      expect(fullyAccepts(entryRule, { ...context, $stageId: 'stage11' })).toBe(false)
      expect(fullyAccepts(entryRule, { ...context, $window: 'monthly' })).toBe(false)
      if (window === 'allTime') expect(fullyAccepts(entryRule, { ...context, $seasonId: 's1' })).toBe(false)
    })
  })

  it('accepts an honest run for every stage in both stage and global buckets', () => {
    for (const stageId of Array.from({ length: 10 }, (_, i) => `stage${i + 1}`)) {
      for (const cleared of [true, false]) {
        const entry = honestEntry({ stageId, cleared })
        const ctx = { entry, auth: { uid: 'me' }, $uid: 'me', $window: 'weekly', $stageId: stageId }
        expect(fullyAccepts(stageRule, ctx)).toBe(true)
        expect(fullyAccepts(globalRule, { ...ctx, $stageId: undefined })).toBe(true)
      }
    }
  })

  // Terry 2026-11-21: 보스 보너스는 처치 순간 누적의 20%로 고정되고 사망해도 유지된다. 규칙은 점수식에 무관하다.
  it('accepts the boss bonus on a gameover and on a portal clear', () => {
    const gameover = honestEntry({ stageId: 'stage1', timeMs: 192_000, cleared: false })
    gameover.score = getRankingScore({ stageId: 'stage1', survivalSeconds: 192, cleared: false, bossBonus: getBossKillBonus({ stageId: 'stage1', survivalSeconds: 192 }) })
    expect(gameover.score).toBe(230)
    expect(fullyAccepts(stageRule, { ...base, $stageId: 'stage1', entry: gameover })).toBe(true)

    const bossBonus = getBossKillBonus({ stageId: 'stage1', survivalSeconds: 240 })
    const cleared = {
      ...honestEntry({ stageId: 'stage1', timeMs: 240_000, cleared: true }),
      score: getRankingScore({ stageId: 'stage1', survivalSeconds: 240, cleared: true, bossBonus }),
    }
    expect(cleared.score).toBe(331)
    expect(fullyAccepts(stageRule, { ...base, $stageId: 'stage1', entry: cleared })).toBe(true)
  })

  it('rejects an unauthenticated write', () => {
    expect(fullyAccepts(stageRule, { ...base, auth: null, entry: honestEntry() })).toBe(false)
  })

  it("rejects writing to another user's uid node", () => {
    expect(fullyAccepts(stageRule, { ...base, auth: { uid: 'intruder' }, entry: honestEntry() })).toBe(false)
  })

  it('rejects a new score lower than the existing entry (best-only)', () => {
    const entry = honestEntry({ stageId: 'stage1', timeMs: 60000, cleared: false }) // score 60
    const existing = { score: 500 }
    expect(fullyAccepts(stageRule, { ...base, $stageId: 'stage1', entry, existing })).toBe(false)
    // 동일하거나 더 높은 점수는 허용
    expect(fullyAccepts(stageRule, { ...base, $stageId: 'stage1', entry, existing: { score: 10 } })).toBe(true)
  })

  it('rejects malformed entries: missing field, wrong type, and over-long displayName', () => {
    const { cleared: _drop, ...missingCleared } = honestEntry()
    expect(fullyAccepts(stageRule, { ...base, entry: missingCleared })).toBe(false)

    expect(fullyAccepts(stageRule, { ...base, entry: { ...honestEntry(), score: '100' } })).toBe(false)
    expect(fullyAccepts(stageRule, { ...base, entry: { ...honestEntry(), cleared: 'yes' } })).toBe(false)
    expect(fullyAccepts(stageRule, { ...base, entry: { ...honestEntry(), stageId: 'stage11' } })).toBe(false)
    expect(fullyAccepts(stageRule, { ...base, entry: { ...honestEntry(), displayName: 'x'.repeat(41) } })).toBe(false)
    expect(fullyAccepts(stageRule, { ...base, entry: { ...honestEntry(), uid: 'someone-else' } })).toBe(false)
  })

  it('accepts runs of any length - there is no time or score ceiling', () => {
    // 예전에는 timeMs <= 300,000과 점수 상한식이 여기 있었다. 무한모드 경합이 핵심 컨텐츠라
    // 5분을 넘긴 런이 제출 자체를 거부당했다 - 정확히 이 게임이 노리는 플레이가 막혀 있었다.
    // 그 대가로 랭킹 점수는 클라이언트 신뢰 기반이 된다(의도된 선택).
    for (const timeMs of [360_000_000, 94_608_000_000]) {
      for (const cleared of [true, false]) {
        const entry = honestEntry({ stageId: 'stage1', timeMs, cleared })
        expect(Number.isSafeInteger(entry.score)).toBe(true)
        expect(fullyAccepts(stageRule, { ...base, $stageId: 'stage1', entry })).toBe(true)
      }
    }
  })

  it('rejects a stage-bucket write whose stageId does not match the bucket path', () => {
    const entry = honestEntry({ stageId: 'stage1', timeMs: 60000, cleared: false })
    expect(fullyAccepts(stageRule, { ...base, $stageId: 'stage4', entry })).toBe(false)
  })

  it('enforces every ranking family for Stage5-10, including owner deletion and malformed rejection', () => {
    const families = [
      [rules.rankingService.v1.public.$seasonId.stage.$stageId.$window.$periodKey.entries, 'allTime', true],
      [rules.rankingService.v1.public.$seasonId.global.$window.$periodKey.entries, 'allTime', false],
      [rules.rankingService.v1.public.$seasonId.stage.$stageId.$window.$periodKey.entries, 'daily', true],
      [rules.rankingService.v1.public.$seasonId.stage.$stageId.$window.$periodKey.entries, 'weekly', true],
      [rules.rankingService.v1.public.$seasonId.global.$window.$periodKey.entries, 'daily', false],
      [rules.rankingService.v1.public.$seasonId.global.$window.$periodKey.entries, 'weekly', false],
    ]
    for (let order = 5; order <= 10; order++) {
      const stageId = `stage${order}`
      for (const [entries, window, scoped] of families) {
        const entry = honestEntry({ stageId, timeMs: 360000000 })
        const ctx = { ...base, $stageId: stageId, ...(window === 'allTime' ? permanentPath : { $window: window }), entry }
        expect(evalRule(entries['.read'], ctx)).toBe(true)
        const rule = entries.$uid
        expect(fullyAccepts(rule, ctx)).toBe(true)
        expect(fullyAccepts(rule, { ...ctx, existing: { score: entry.score + 1 } })).toBe(false)
        expect(fullyAccepts(rule, { ...ctx, existing: { score: entry.score } })).toBe(true)
        expect(fullyAccepts(rule, { ...ctx, auth: null })).toBe(false)
        expect(fullyAccepts(rule, { ...ctx, auth: { uid: 'other' } })).toBe(false)
        expect(fullyAccepts(rule, { ...ctx, entry: null, existing: entry })).toBe(true)
        expect(fullyAccepts(rule, { ...ctx, entry: null, auth: null })).toBe(false)
        for (const malformed of [{ ...entry, score: '1' }, { ...entry, timeMs: -1 }, { ...entry, cleared: 'yes' }, { ...entry, uid: 'other' }, { ...entry, stageId: 'stage11' }]) {
          expect(fullyAccepts(rule, { ...ctx, entry: malformed })).toBe(false)
        }
        if (scoped) {
          expect(fullyAccepts(rule, { ...ctx, entry: { ...entry, stageId: 'stage1' } })).toBe(false)
          expect(fullyAccepts(rule, { ...ctx, entry: null, $stageId: 'stage11' })).toBe(false)
          expect(evalRule(entries['.read'], { ...ctx, $stageId: 'stage11' })).toBe(false)
        }
      }
    }
  })

  it('rejects unknown extra children via $other', () => {
    expect(stageRule.$other['.validate']).toBe(false)
    expect(globalRule.$other['.validate']).toBe(false)
  })
})

// T-11 / A-8 / A-9 — Rosari outfit system. The JS id list (playerOutfitIds.js) is the canonical one;
// these rules cannot import it, so pin the rule strings to it here. A rule missing an id silently
// rejects the whole progress save (progress/titleSettings are $other:false) or the whole six-bucket
// ranking write (public entries are $other:false), so this must be green before the rules deploy.
describe('Rosari outfit rules (T-11, A-8, A-9)', () => {
  const progressRules = rules.users.$uid.progress
  // Every `<lhs> === '<id>'` literal in one rule string (split, not regex, so `$`/`()` in lhs are literal).
  const quotedIds = (expr, lhs) => expr.split(`${lhs} === '`).slice(1).map((part) => part.slice(0, part.indexOf("'"))).sort()
  const outfitUnlockRule = progressRules.outfitUnlocks?.$outfitId?.['.validate']
  const validateOutfitUnlock = (id, value) => new Function('$outfitId', 'newData', `return (${outfitUnlockRule})`)(id, ruleData(value))
  const validateValue = (expr, value) => new Function('newData', `return (${expr})`)(ruleData(value))
  const stageRule = rules.rankingService.v1.public.$seasonId.stage.$stageId.$window.$periodKey.entries.$uid
  const globalRule = rules.rankingService.v1.public.$seasonId.global.$window.$periodKey.entries.$uid

  // Full titleSettings acceptance: node .validate + every present child's .validate + $other for unknown keys.
  function titleSettingsAccepts(value) {
    const node = progressRules.titleSettings
    if (!validateValue(node['.validate'], value)) return false
    return Object.entries(value).every(([key, child]) => {
      const rule = node[key] ?? node.$other
      return rule['.validate'] === false ? false : validateValue(rule['.validate'], child)
    })
  }

  it('outfitUnlocks sits beside weaponUnlocks and allows exactly the unlockable outfits with value 1', () => {
    expect(outfitUnlockRule).toBeTruthy()
    expect([...new Set(quotedIds(outfitUnlockRule, '$outfitId'))]).toEqual([...UNLOCKABLE_OUTFIT_IDS].sort())
    // labcoat/pajama (bought with buttons) need the paired buttonTotal check — outfitButtonShop.rules.test.js.
    for (const id of UNLOCKABLE_OUTFIT_IDS.filter((id) => !isButtonShopOutfitId(id))) {
      expect(validateOutfitUnlock(id, 1), id).toBe(true)
      for (const bad of [0, 2, true, '1', null]) expect(validateOutfitUnlock(id, bad), `${id}=${bad}`).toBe(false)
    }
    // default is always owned and never stored; unknown ids are rejected.
    for (const id of ['default', 'summer', 'v9', 'winterX', '']) expect(validateOutfitUnlock(id, 1), id).toBe(false)
  })

  it('keeps outfitUnlocks optional so an old client progress save without it still validates (A-8)', () => {
    // Not a required child (the node .validate only refers to it to stop bought outfits being dropped).
    expect(progressRules['.validate']).toContain("newData.hasChildren(['goldTotal', 'records', 'titleSettings'])")
    expect(progressRules['.validate']).not.toMatch(/hasChildren\([^)]*outfitUnlocks/)
    const oldClientProgress = { goldTotal: 10, records: { totalRuns: 1 }, titleSettings: { ...DEFAULT_SETTINGS } }
    expect(evalRule(progressRules['.validate'], { newData: ruleData(oldClientProgress), data: ruleData(undefined) })).toBe(true)
    // Old client titleSettings (no playerOutfit, or the original two values) still pass.
    expect(titleSettingsAccepts({ ...DEFAULT_SETTINGS })).toBe(true)
    expect(titleSettingsAccepts({ ...DEFAULT_SETTINGS, playerOutfit: 'default' })).toBe(true)
    expect(titleSettingsAccepts({ ...DEFAULT_SETTINGS, playerOutfit: 'winter' })).toBe(true)
  })

  it('playerOutfit accepts exactly the canonical outfit ids and rejects unknown ones (A-8)', () => {
    const rule = progressRules.titleSettings.playerOutfit['.validate']
    expect(PLAYER_OUTFIT_IDS).toEqual(['default', 'winter', 'raincoat', 'gym', 'apron', 'grad', 'prefect', 'sportsDay', 'labcoat', 'pajama', 'kendo', 'baseball', 'marchingBand', 'library'])
    expect(quotedIds(rule, 'newData.val()')).toEqual([...PLAYER_OUTFIT_IDS].sort())
    for (const id of PLAYER_OUTFIT_IDS) expect(titleSettingsAccepts({ ...DEFAULT_SETTINGS, playerOutfit: id }), id).toBe(true)
    for (const bad of ['summer', 'v9', 'GYM', '', 1, true]) {
      expect(titleSettingsAccepts({ ...DEFAULT_SETTINGS, playerOutfit: bad }), String(bad)).toBe(false)
    }
  })

  it('a new-client progress payload with outfitUnlocks and a new outfit never hits $other (A-8)', () => {
    const newClientProgress = {
      goldTotal: 10,
      records: { totalRuns: 4, stage1Clears: 1, stage2Clears: 1, stage3Clears: 1, stage4Clears: 1 },
      outfitUnlocks: { winter: 1, raincoat: 1, gym: 1, apron: 1, grad: 1 },
      titleSettings: { ...DEFAULT_SETTINGS, playerOutfit: 'grad' },
    }
    for (const key of Object.keys(newClientProgress)) expect(progressRules[key], key).toBeTruthy()
    expect(evalRule(progressRules['.validate'], { newData: ruleData(newClientProgress), data: ruleData(undefined) })).toBe(true)
    for (const [id, value] of Object.entries(newClientProgress.outfitUnlocks)) expect(validateOutfitUnlock(id, value)).toBe(true)
    expect(titleSettingsAccepts(newClientProgress.titleSettings)).toBe(true)
  })

  it('ranking outfitId is optional, allows the six ids, rejects unknown values, in both public families (A-9)', () => {
    const families = [
      [stageRule, { $window: 'daily', $stageId: 'stage1', $seasonId: 's1', $periodKey: '2026-11-01' }],
      [stageRule, { $window: 'allTime', $stageId: 'stage3', $seasonId: 'all-time', $periodKey: 'all-time' }],
      [globalRule, { $window: 'weekly', $seasonId: 's1', $periodKey: '2026-W44' }],
      [globalRule, { $window: 'allTime', $seasonId: 'all-time', $periodKey: 'all-time' }],
    ]
    for (const [rule, path] of families) {
      expect(rule.outfitId?.['.validate']).toBeTruthy()
      expect(quotedIds(rule.outfitId['.validate'], 'newData.val()')).toEqual([...PLAYER_OUTFIT_IDS].sort())
      expect(rule['.validate']).not.toContain("'outfitId'")
      expect(rule.$other['.validate']).toBe(false)
      const ctx = { auth: { uid: 'me' }, $uid: 'me', ...path }
      const stageId = path.$stageId ?? 'stage2'
      const old = honestEntry({ stageId })
      // Old entry / old client: no outfitId at all.
      expect(fullyAccepts(rule, { ...ctx, entry: old })).toBe(true)
      for (const outfitId of PLAYER_OUTFIT_IDS) {
        // 0-point first run with an outfit still registers (no minimum-score filter).
        const zero = { ...old, score: 0, timeMs: 0, cleared: false, outfitId }
        expect(fullyAccepts(rule, { ...ctx, entry: zero }), outfitId).toBe(true)
        // A new client replacing an old entry (no outfitId) with an equal score.
        expect(fullyAccepts(rule, { ...ctx, entry: { ...old, outfitId }, existing: old }), outfitId).toBe(true)
      }
      for (const bad of ['summer', 'GYM', '', 1, true]) {
        expect(fullyAccepts(rule, { ...ctx, entry: { ...old, outfitId: bad } }), String(bad)).toBe(false)
      }
    }
  })
})
