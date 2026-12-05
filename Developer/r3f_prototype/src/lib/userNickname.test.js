// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  STORAGE_KEY,
  getNicknameOwnerKey,
  getSavedNickname,
  normalizeNickname,
  saveNicknameForUser,
  validateNickname,
} from './userNickname.js'
import { _seedHydratedFirebaseProgressForTests, getFirebaseProgressRuntimeSnapshot } from './firebaseProgress.js'

describe('user nickname storage', () => {
  beforeEach(() => {
    _seedHydratedFirebaseProgressForTests({ uid: 'uid-1' })
  })

  it('normalizes whitespace and validates nickname length', () => {
    expect(normalizeNickname('  생존   반장  ')).toBe('생존 반장')
    expect(validateNickname('A')).toMatchObject({ ok: false })
    expect(validateNickname('좀비학교생존왕123456789')).toMatchObject({ ok: false })
    expect(validateNickname('생존왕')).toEqual({ ok: true, nickname: '생존왕', error: '' })
  })

  it('uses the Google uid as the nickname owner key', () => {
    expect(getNicknameOwnerKey({ uid: ' user-1 ' })).toBe('user-1')
    expect(getNicknameOwnerKey(null)).toBe('firebase-runtime')
  })

  it('saves and reads a nickname for the matched Google user', () => {
    const result = saveNicknameForUser({ uid: 'uid-1' }, '  교실 생존자  ')

    expect(result).toEqual({ ok: true, nickname: '교실 생존자', error: '' })
    expect(getSavedNickname({ uid: 'uid-1' })).toBe('교실 생존자')
    expect(getFirebaseProgressRuntimeSnapshot().profile.nickname).toBe('교실 생존자')
  })
})

describe('displayNickname', () => {
  it('localizes only the automatic guest nickname prefix for display', async () => {
    const { displayNickname } = await import('./userNickname.js')
    const { setLocale } = await import('./i18n.js')
    setLocale('en')
    try {
      expect(displayNickname('생존자-a1B2c3')).toBe('Survivor-a1B2c3')
      expect(displayNickname('생존자왕')).toBe('생존자왕')
      expect(displayNickname('생존자-a1B2c3x')).toBe('생존자-a1B2c3x')
      expect(displayNickname('')).toBe('')
      expect(displayNickname(undefined)).toBeUndefined()
      setLocale('ja')
      expect(displayNickname('생존자-a1B2c3')).toBe('サバイバー-a1B2c3')
      expect(displayNickname('익명 생존자')).toBe('匿名の生存者')
      setLocale('ko')
      // Terry 12-02: 한국어 표시는 '생존학생'. 저장값('생존자-…', '익명 생존자')은 그대로다.
      expect(displayNickname('생존자-a1B2c3')).toBe('생존학생-a1B2c3')
      expect(displayNickname('익명 생존자')).toBe('익명 생존학생')
      expect(displayNickname('익명 생존자들')).toBe('익명 생존자들')
      expect(displayNickname('생존자왕')).toBe('생존자왕')
    } finally {
      setLocale('ko')
    }
  })

  it('shows new 생존학생 guest names and old 생존자 guest names the same way in every language (Terry 12-05)', async () => {
    const { displayNickname } = await import('./userNickname.js')
    const { setLocale } = await import('./i18n.js')
    try {
      setLocale('ko')
      expect(displayNickname('생존학생-a1B2c3')).toBe('생존학생-a1B2c3')
      expect(displayNickname('생존자-a1B2c3')).toBe('생존학생-a1B2c3')
      expect(displayNickname('생존학생-a1B2c3x')).toBe('생존학생-a1B2c3x')
      setLocale('en')
      expect(displayNickname('생존학생-a1B2c3')).toBe('Survivor-a1B2c3')
      setLocale('ja')
      expect(displayNickname('생존학생-a1B2c3')).toBe('サバイバー-a1B2c3')
    } finally {
      setLocale('ko')
    }
  })
})
