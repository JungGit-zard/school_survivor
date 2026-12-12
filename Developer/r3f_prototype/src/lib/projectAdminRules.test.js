import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const rulesText = readFileSync(new URL('../../database.rules.json', import.meta.url), 'utf8')
const rules = JSON.parse(rulesText).rules

const MASTER_CLAUSE = /auth\.token\.email === 'zard5388@gmail\.com'\s*&&\s*auth\.token\.email_verified === true\s*&&\s*auth\.token\.firebase\.sign_in_provider === 'google\.com'/

// 마스터(소유자 구글 계정) 권한이 붙은 노드는 아래 목록뿐이어야 한다. 새 경로가 마스터 권한을
// 얻으면 목록에 나타나 테스트가 깨진다 — 관리자 표면이 조용히 넓어지는 것을 막는 게이트다.
// runtimeControl/v1/inspection은 점검 모드 원격 스위치로, 쓰기는 마스터 전용·읽기는 공개다.
// adminVisitors는 d4364282(관리자 계정 디렉터리), zombieBoard는 e21fd94f(홈페이지 게시판·비공개 문의)
// 에서 마스터 관리 권한을 의도적으로 얻었다.
const EXPECTED_MASTER_RULES = [
  'adminVisitors/$uid/.validate',
  'adminVisitors/$uid/.write',
  'adminVisitors/$uid/authType/.validate',
  'adminVisitors/.read',
  'runtimeControl/v1/inspection/.write',
  'studioWorkspaces/v1/canonical/current/.write',
  'users/$uid/.read',
  'users/$uid/.write',
  'zombieBoard/v1/comments/$postId/$commentId/.write',
  'zombieBoard/v1/comments/$postId/.write',
  'zombieBoard/v1/posts/$postId/.write',
  'zombieBoard/v1/privateComments/$postId/$commentId/.read',
  'zombieBoard/v1/privateComments/$postId/$commentId/.write',
  'zombieBoard/v1/privateComments/$postId/.read',
  'zombieBoard/v1/privateComments/$postId/.write',
  'zombieBoard/v1/privatePosts/$postId/.read',
  'zombieBoard/v1/privatePosts/$postId/.write',
  'zombieBoard/v1/privatePosts/.read',
]

function collectMasterRules(node, trail = []) {
  if (!node || typeof node !== 'object') return []
  return Object.entries(node).flatMap(([key, value]) => (
    typeof value === 'string'
      ? (MASTER_CLAUSE.test(value) ? [[...trail, key].join('/')] : [])
      : collectMasterRules(value, [...trail, key])
  ))
}

describe('Realtime Database project master rule', () => {
  it('keeps root denied and grants owner-or-verified-Google-master access only to the known admin paths', () => {
    expect(rules['.read']).toBe(false)
    expect(rules['.write']).toBe(false)
    expect(collectMasterRules(rules).sort()).toEqual(EXPECTED_MASTER_RULES)
  })
})

// 2026-12-11 Terry: stage entry = human, our IPs/test browsers = internal. Evaluated in memory
// (not an emulator) against JS-compatible snapshots.
describe('adminVisitors stage-entry and internal fields', () => {
  const visitor = rules.adminVisitors.$uid
  const snap = (value) => ({
    val: () => value,
    exists: () => value !== null && value !== undefined,
    isNumber: () => typeof value === 'number',
    isBoolean: () => typeof value === 'boolean',
  })
  const stageRule = new Function('newData', 'data', 'now', `return (${visitor.lastStageEnteredAt['.validate']})`)
  const internalRule = new Function('newData', `return (${visitor.internal['.validate']})`)

  it('lastStageEnteredAt is a number equal to server now or the stored value', () => {
    expect(stageRule(snap(500), snap(null), 500)).toBe(true)
    expect(stageRule(snap(300), snap(300), 500)).toBe(true)
    expect(stageRule(snap(400), snap(300), 500)).toBe(false)
    expect(stageRule(snap(400), snap(null), 500)).toBe(false)
    expect(stageRule(snap('500'), snap(null), 500)).toBe(false)
  })

  it('internal accepts only boolean true', () => {
    expect(internalRule(snap(true))).toBe(true)
    for (const value of [false, 'true', 1, null]) expect(internalRule(snap(value)), String(value)).toBe(false)
  })

  it('keeps the catch-all so no other new field slips in', () => {
    expect(visitor.$other['.validate']).toBe(false)
  })
})

// In-memory evaluator for adminVisitors/$uid writes (not an emulator). Mirrors RTDB semantics used
// here: .write at $uid, .validate at $uid on the merged row, and .validate on each written child
// (a child without its own rule falls to $other). Deleted children are not validated.
describe('adminVisitors writes under the in-memory evaluator', () => {
  const visitor = rules.adminVisitors.$uid
  const NOW = 1_000_000
  function snap(value, parent = null) {
    const self = {
      val: () => (value === undefined ? null : value),
      exists: () => value !== null && value !== undefined,
      isNumber: () => typeof value === 'number',
      isBoolean: () => typeof value === 'boolean',
      isString: () => typeof value === 'string',
      hasChildren: (keys) => !!value && typeof value === 'object' && keys.every((k) => value[k] !== undefined && value[k] !== null),
      child: (key) => snap(value && typeof value === 'object' ? value[key] : null, self),
      parent: () => parent,
    }
    return self
  }
  const run = (rule, ctx) => new Function('auth', 'data', 'newData', 'now', '$uid', `return (${rule})`)(ctx.auth, ctx.data, ctx.newData, NOW, ctx.uid)
  function allowed({ auth, uid, before, after, writtenKeys }) {
    if (!run(visitor['.write'], { auth, uid })) return false
    const data = snap(before)
    const newData = snap(after)
    if (!run(visitor['.validate'], { auth, uid, data, newData })) return false
    return writtenKeys.filter((key) => after?.[key] !== undefined && after?.[key] !== null).every((key) => {
      const rule = (visitor[key] ?? visitor.$other)['.validate']
      return rule === false ? false : run(rule, { auth, uid, data: data.child(key), newData: newData.child(key) })
    })
  }
  const MASTER = { uid: 'qa-master', token: { email: 'zard5388@gmail.com', email_verified: true, firebase: { sign_in_provider: 'google.com' } } }
  const GUEST = { uid: 'guest-1', token: { firebase: { sign_in_provider: 'anonymous' } } }
  const GOOGLE = { uid: 'google-1', token: { email: 'player@example.com', email_verified: true, firebase: { sign_in_provider: 'google.com' } } }
  const existing = { uid: 'guest-1', nickname: '손님', authType: 'anonymous', firstVisitedAt: 100, lastVisitedAt: 200 }

  it('the master can mark another user\'s existing row internal and clear it again', () => {
    expect(allowed({ auth: MASTER, uid: 'guest-1', before: existing, after: { ...existing, internal: true }, writtenKeys: ['internal'] })).toBe(true)
    const marked = { ...existing, internal: true }
    expect(allowed({ auth: MASTER, uid: 'guest-1', before: marked, after: existing, writtenKeys: ['internal'] })).toBe(true)
    expect(allowed({ auth: MASTER, uid: 'guest-1', before: existing, after: { ...existing, internal: false }, writtenKeys: ['internal'] })).toBe(false)
  })

  it('a non-master cannot write another user\'s row', () => {
    for (const auth of [GUEST, GOOGLE, null]) {
      expect(allowed({ auth, uid: 'someone-else', before: { ...existing, uid: 'someone-else' }, after: { ...existing, uid: 'someone-else', internal: true }, writtenKeys: ['internal'] })).toBe(false)
    }
  })

  it('a whole-row visit from the new client passes with and without the two new fields', () => {
    const base = { uid: 'guest-1', nickname: '손님', authType: 'anonymous', firstVisitedAt: 100, lastVisitedAt: NOW }
    const keys = (row) => Object.keys(row)
    for (const after of [
      base,
      { ...base, lastStageEnteredAt: NOW },
      { ...base, lastStageEnteredAt: 150, internal: true },
    ]) {
      const before = { ...existing, lastStageEnteredAt: 150 }
      expect(allowed({ auth: GUEST, uid: 'guest-1', before, after, writtenKeys: keys(after) }), JSON.stringify(after)).toBe(true)
    }
    const google = { uid: 'google-1', nickname: '플레이어', authType: 'google.com', email: 'player@example.com', firstVisitedAt: NOW, lastVisitedAt: NOW, lastStageEnteredAt: NOW, internal: true }
    expect(allowed({ auth: GOOGLE, uid: 'google-1', before: null, after: google, writtenKeys: keys(google) })).toBe(true)
    // A client cannot backdate the stamp or write internal:false.
    const backdated = { ...base, lastStageEnteredAt: 120 }
    expect(allowed({ auth: GUEST, uid: 'guest-1', before: { ...existing, lastStageEnteredAt: 150 }, after: backdated, writtenKeys: keys(backdated) })).toBe(false)
    const notInternal = { ...base, internal: false }
    expect(allowed({ auth: GUEST, uid: 'guest-1', before: existing, after: notInternal, writtenKeys: keys(notInternal) })).toBe(false)
  })
})
