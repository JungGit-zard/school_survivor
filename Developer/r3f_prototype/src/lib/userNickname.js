import { getFirebaseProgressRuntimeSnapshot, updateFirebasePlayerProfile } from './firebaseProgress.js'
import { t } from './i18n.js'

export const STORAGE_KEY = 'school_survivor:userNicknames'

// 게스트 자동 닉네임은 표시할 때만 현재 언어로 바꾼다. 새 게스트는 '생존학생-abc123'으로 저장되고
// (Terry 12-05), 예전 게스트의 '생존자-abc123'은 서버 값을 고치지 않고 표시만 '생존학생-'으로 바꾼다.
// en/ja는 'Survivor-' / 'サバイバー-'로 보인다.
export const GUEST_AUTO_NICKNAME_PREFIX = '생존학생'
const GUEST_AUTO_NICKNAME = /^(?:생존자|생존학생)-([A-Za-z0-9]{6})$/
// 랭킹 기록에 저장되는 익명 표시명(firebaseRanking readDisplayName·functions ranking.js의 한국어 폴백).
// 저장값은 그대로 두고 표시만 '익명 생존학생'으로 바꾼다. ko에 ranking.anonymousSurvivor 키를 넣으면
// 저장값까지 바뀌므로 넣지 않는다 — ko 표시는 아래 폴백 문자열이 담당한다.
const STORED_ANONYMOUS_NAME = '익명 생존자'

export function displayNickname(value) {
  if (typeof value !== 'string') return value
  if (value === STORED_ANONYMOUS_NAME) return t('ranking.anonymousSurvivor', null, '익명 생존학생')
  const match = GUEST_AUTO_NICKNAME.exec(value)
  return match ? `${t('guest.nicknamePrefix', null, '생존학생')}-${match[1]}` : value
}

const MIN_NICKNAME_LENGTH = 2
const MAX_NICKNAME_LENGTH = 12

export function normalizeNickname(value) {
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim()
}

export function validateNickname(value) {
  const nickname = normalizeNickname(value)

  if (nickname.length < MIN_NICKNAME_LENGTH) {
    return { ok: false, nickname, error: t('nickname.tooShort', null, '닉네임은 2글자 이상으로 입력해 주세요.') }
  }
  if (nickname.length > MAX_NICKNAME_LENGTH) {
    return { ok: false, nickname, error: t('nickname.tooLong', null, '닉네임은 12글자 이하로 입력해 주세요.') }
  }

  return { ok: true, nickname, error: '' }
}

export function getNicknameOwnerKey(user) {
  const uid = typeof user?.uid === 'string' ? user.uid.trim() : ''
  return uid || 'firebase-runtime'
}

export function getSavedNickname() {
  return getFirebaseProgressRuntimeSnapshot().profile?.nickname ?? ''
}

export function saveNicknameForUser(_user, value) {
  const result = validateNickname(value)
  if (!result.ok) return result
  updateFirebasePlayerProfile((profile) => {
    profile.nickname = result.nickname
    return profile
  })
  return result
}
