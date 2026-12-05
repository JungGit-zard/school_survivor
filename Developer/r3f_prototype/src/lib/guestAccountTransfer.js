// 게스트 → Google 로그인 전환(Terry 2026-12-05 "게스트 기록·닉네임이 로그인 후에도 남게").
//
// 게스트는 'guest-ranking' 이름의 별도 Firebase 앱에서 익명 로그인한 uid다(guestRankingIdentity.js).
// 게스트의 서버 데이터는 랭킹 엔트리(rankingService/v1/public/.../entries/{uid})와 닉네임
// (rankingService/v1/guestProfiles/{uid}/nickname)뿐이고, 골드·단추 같은 진행도는 이번 접속 메모리에만 있다.
//
// 두 갈래:
//  - linked : 처음 쓰는 Google 계정 → 익명 uid에 Google을 연결(linkWithPopup/linkWithCredential)해 uid가
//             그대로다. 랭킹 엔트리와 닉네임 노드가 그대로 계정 것이 된다.
//  - merge  : 이미 있는 Google 계정(credential-already-in-use) 또는 리다이렉트 로그인 → 그 계정으로 로그인한 뒤
//             보드마다 더 좋은 기록을 계정 uid로 옮기고 게스트 uid 엔트리를 지운다. 닉네임은 계정에
//             직접 정한 닉네임이 없을 때만 게스트 닉네임을 쓴다. 계정의 클라우드 저장(진행도)은 덮어쓰지 않는다.
//
// 계정 진행도에는 딱 하나만 쓴다: 진행도가 불러와졌고 profile.nickname이 비어 있으면 게스트 닉네임을 채운다
// (applyPendingProfileNickname). 다른 진행도 필드는 읽지도 쓰지도 않는다.
import { getFirebaseProgressRuntimeSnapshot, isFirebaseProgressHydrated, requestCloudProgressSave, updateFirebasePlayerProfile } from './firebaseProgress.js'
import { validateNickname } from './userNickname.js'

let captured = null
let pendingProfileNickname = null

// firebaseAuth가 Google 로그인 직전/직후에 부른다. guest = peekGuestSession() 결과.
export function captureGuestForSignIn(guest) {
  captured = guest?.user?.uid ? { guestUid: guest.user.uid, guestNickname: guest.nickname ?? '' } : null
}

export function hasCapturedGuest() {
  return captured !== null
}

// 로그인 결과가 나온 직후, 진행도 불러오기(syncCloudProgressUser)보다 먼저 부른다.
// 닉네임을 이미 알면 진행도가 불러와지는 순간 빈 profile.nickname에 채울 수 있게 걸어 둔다.
export function noteSignedInAccount(accountUser) {
  if (!captured || !accountUser?.uid) return
  captured = { ...captured, accountUid: accountUser.uid }
  if (validateNickname(captured.guestNickname).ok) {
    pendingProfileNickname = { uid: accountUser.uid, nickname: captured.guestNickname }
  }
}

// 진행도가 불러와진 뒤 한 번. 계정에 직접 정한 닉네임이 있으면 아무것도 바꾸지 않는다.
export function applyPendingProfileNickname(user) {
  const pending = pendingProfileNickname
  if (!pending || pending.uid !== user?.uid || !isFirebaseProgressHydrated(user)) return false
  pendingProfileNickname = null
  const current = getFirebaseProgressRuntimeSnapshot().profile?.nickname
  if (typeof current === 'string' && current.trim()) return false
  updateFirebasePlayerProfile((profile) => ({ ...profile, nickname: pending.nickname }))
  void requestCloudProgressSave(user).catch(() => {})
  return true
}

// 로그인 직후 백그라운드로 한 번. 반환값은 진단용이다.
export async function completeGuestAccountTransfer(accountUser) {
  const capture = captured
  captured = null
  if (!capture || !accountUser?.uid) return { status: 'none' }
  const [identity, ranking] = await Promise.all([import('./guestRankingIdentity.js'), import('./firebaseRanking.js')])
  let guestNickname = capture.guestNickname
  if (!validateNickname(guestNickname).ok) {
    guestNickname = await identity.readGuestNickname(capture.guestUid).catch(() => '')
  }

  if (capture.guestUid === accountUser.uid) {
    // linked: 엔트리와 닉네임 노드가 이미 이 uid 것이다. 진행도 닉네임만 비어 있으면 채운다.
    if (validateNickname(guestNickname).ok) {
      ranking.rememberAccountRankingNickname(accountUser.uid, guestNickname)
      pendingProfileNickname ??= { uid: accountUser.uid, nickname: guestNickname }
      applyPendingProfileNickname(accountUser)
    }
    await identity.endGuestSession().catch(() => {})
    return { status: 'linked', nickname: guestNickname }
  }

  // merge: 계정에 직접 정한 닉네임이 있는지 먼저 읽는다. 못 읽으면 아무것도 옮기지 않는다
  // (게스트 세션과 기록은 그대로 남아 다음 로그인 때 다시 시도된다).
  let accountNickname
  try {
    accountNickname = await ranking.readAccountProfileNickname(accountUser)
  } catch {
    pendingProfileNickname = null
    return { status: 'failed', reason: 'profileUnreadable' }
  }
  const keepGuestNickname = !accountNickname && validateNickname(guestNickname).ok
  if (!keepGuestNickname && pendingProfileNickname?.uid === accountUser.uid) pendingProfileNickname = null
  if (keepGuestNickname) {
    await ranking.saveAccountRankingNickname(accountUser, guestNickname).catch(() => false)
    ranking.rememberAccountRankingNickname(accountUser.uid, guestNickname)
    pendingProfileNickname ??= { uid: accountUser.uid, nickname: guestNickname }
    applyPendingProfileNickname(accountUser)
  }
  const displayName = accountNickname || (keepGuestNickname ? guestNickname : undefined)
  const guestUser = { uid: capture.guestUid, isAnonymous: true, displayName: guestNickname }
  const moved = await ranking.transferGuestRankingEntries(guestUser, accountUser, displayName)
  if (moved.reason === 'transferFailed') return { status: 'failed', reason: 'transferFailed', ranking: moved }
  await identity.endGuestSession({ removeProfile: true }).catch(() => {})
  return { status: 'merged', nickname: displayName ?? '', ranking: moved }
}

export function _resetGuestAccountTransferForTests() {
  captured = null
  pendingProfileNickname = null
}
