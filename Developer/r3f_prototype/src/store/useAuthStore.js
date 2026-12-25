import { create } from 'zustand'
import { captureGuestSession, createFirebaseAuthClient, isFirebaseAuthConfigured, peekPersistedGuest } from '../lib/firebaseAuth.js'
import { flushCloudProgressBeforeSignOut, hydrateCloudProgress, isFirebaseProgressHydrated, setCloudProgressUser } from '../lib/firebaseProgress.js'
import { applyPendingProfileNickname, completeGuestAccountTransfer, hasCapturedGuest, noteSignedInAccount } from '../lib/guestAccountTransfer.js'
import { isTestSession } from '../lib/testSession.js'

let authClientPromise = null
let unsubscribeAuth = null
let googleSignInInFlight = null

export const useAuthStore = create((set, get) => ({
  status: isFirebaseAuthConfigured() ? 'checking' : 'unconfigured',
  user: null,
  error: null,
  signingIn: false,
  initialized: false,
  progressStatus: 'idle',
  progressError: null,

  retryCloudProgress: () => syncCloudProgressUser(get().user),

  initializeAuth: async () => {
    if (get().initialized) return
    // DEV 전용 E2E 우회 — 가짜 유저로 즉시 signedIn. syncCloudProgressUser를
    // 호출하지 않아 클라우드 저장/로드는 전부 no-op.
    if (!isFirebaseAuthConfigured()) {
      set({ status: 'unconfigured', initialized: true, user: null, error: null })
      return
    }

    set({ status: 'checking', initialized: true, error: null })
    try {
      const client = await getAuthClient()
      if (!client.configured) {
        set({ status: 'unconfigured', user: null })
        return
      }

      // 리다이렉트 로그인이 이번 로드에서 끝났으면 이 기기의 게스트 기록을 그 계정으로 옮긴다.
      // 게스트 세션 확인은 기기 저장소만 본다. 그래도 로그인 표시가 막히지 않게 최대 3초만 기다린다.
      // 테스트 페이지 로드(lib/testSession.js)는 게스트 기록을 계정으로 옮기지 않는다.
      if (client.redirectSignInUser && !isTestSession()) {
        await Promise.race([captureGuestAfterRedirect(client.redirectSignInUser), new Promise((resolve) => setTimeout(resolve, 3000))])
      }
      unsubscribeAuth?.()
      unsubscribeAuth = client.subscribe((user) => {
        syncCloudProgressUser(user)
        set({
          status: user ? 'signedIn' : 'signedOut',
          user,
          error: null,
          signingIn: false,
        })
      })
    } catch (error) {
      set({
        status: 'error',
        error: getErrorMessage(error),
        user: null,
        signingIn: false,
      })
    }
  },

  signInWithGoogle: () => {
    // 타이틀 시작·계정 패널 등 여러 진입점에서 같은 순간 요청해도 OAuth 팝업은 하나만 연다.
    // 진행도 로딩이나 세션 상태를 재해석하지 않는, 로그인 요청 자체의 단일화 가드다.
    if (googleSignInInFlight) return googleSignInInFlight
    if (!isFirebaseAuthConfigured()) {
      set({ status: 'unconfigured', user: null, error: null, signingIn: false })
      return Promise.resolve(null)
    }

    set({ signingIn: true, error: null })
    googleSignInInFlight = (async () => {
      try {
        const client = await getAuthClient()
        const user = await client.signInWithGoogle()
        if (!user) {
          // A web/TWA redirect has started. Authentication is finalized only
          // after Firebase restores the returned account on the next page load.
          set({ status: 'checking', user: null, signingIn: false, error: null })
          return null
        }
        startGuestAccountTransfer(user)
        syncCloudProgressUser(user)
        set({ status: 'signedIn', user, signingIn: false, error: null })
        return user
      } catch (error) {
        set({
          status: 'error',
          error: getErrorMessage(error),
          signingIn: false,
        })
        return null
      } finally {
        googleSignInInFlight = null
      }
    })()
    return googleSignInInFlight
  },

  signOutOfGoogle: async () => {
    set({ error: null })
    const userAtRequest = get().user
    try {
      const client = await getAuthClient()
      const saved = await flushCloudProgressBeforeSignOut(userAtRequest)
      if (get().user?.uid !== userAtRequest?.uid) return false
      if (!saved) {
        const game = await import('./useGameStore.js')
        game.useGameStore.setState({ progressSaveWarning: 'save-failed' })
        return false
      }
      await client.signOut()
      syncCloudProgressUser(null)
      set({ status: 'signedOut', user: null, signingIn: false, error: null })
    } catch (error) {
      set({ status: 'error', error: getErrorMessage(error), signingIn: false })
    }
  },
}))

export function _resetAuthStoreForTests() {
  unsubscribeAuth?.()
  unsubscribeAuth = null
  authClientPromise = null
  googleSignInInFlight = null
  useAuthStore.setState({
    status: isFirebaseAuthConfigured() ? 'checking' : 'unconfigured',
    user: null,
    error: null,
    signingIn: false,
    initialized: false,
    progressStatus: 'idle',
    progressError: null,
  })
}

async function captureGuestAfterRedirect(user) {
  try {
    await captureGuestSession(await peekPersistedGuest())
    startGuestAccountTransfer(user)
  } catch (error) {
    if (typeof console !== 'undefined') console.warn('Guest session could not be checked after Google redirect sign-in.', error?.message ?? error)
  }
}

// 게스트 → Google 전환 직후 한 번. 진행도 불러오기와 나란히 백그라운드로 돈다.
function startGuestAccountTransfer(user) {
  if (isTestSession()) return
  if (!user?.uid || !hasCapturedGuest()) return
  noteSignedInAccount(user)
  void completeGuestAccountTransfer(user).catch((error) => {
    if (typeof console !== 'undefined') console.warn('Guest records were not moved to the Google account.', error?.message ?? error)
  })
}

// 실패한 불러오기는 기억하지 않는다. 예전에는 한 번 실패하면 새로고침 전까지 로그인을 눌러도 늘 실패했다(2026-12-23).
function getAuthClient() {
  if (!authClientPromise) authClientPromise = createFirebaseAuthClient().catch((error) => { authClientPromise = null; throw error })
  return authClientPromise
}

export function syncCloudProgressUser(user) {
  // 테스트 페이지 로드: 진행도를 불러오지도 묶지도 않는다. 로그인해도 진행도 모듈은 게스트처럼 비어 있고,
  // 불러오기를 기다리는 모든 저장 경로가 그대로 멈춘다(마이그레이션도 돌지 않는다).
  if (isTestSession()) {
    useAuthStore.setState({ progressStatus: 'idle', progressError: null })
    return
  }
  setCloudProgressUser(user)
  if (!user) {
    useAuthStore.setState({ progressStatus: 'idle', progressError: null })
    return
  }
  if (isFirebaseProgressHydrated(user)) {
    useAuthStore.setState({ progressStatus: 'ready', progressError: null })
    return
  }
  useAuthStore.setState({ progressStatus: 'loading', progressError: null })
  const requestedUid = user.uid
  const isCurrentHydratedUser = () => (
    useAuthStore.getState().user?.uid === requestedUid
    && isFirebaseProgressHydrated(user)
  )
  void (async () => {
    await hydrateCloudProgress(user)
    if (!isCurrentHydratedUser()) return
    // 게스트에서 넘어온 닉네임: 계정 닉네임이 비어 있을 때만 채운다(진행도 화면이 'ready'를 보기 전에).
    applyPendingProfileNickname(user)
    await refreshGameStoreFromStorage().catch(() => {})
    if (!isCurrentHydratedUser()) return
    useAuthStore.setState({ progressStatus: 'ready', progressError: null })
  })().catch((error) => {
    if (useAuthStore.getState().user?.uid !== requestedUid) return
    useAuthStore.setState({ progressStatus: 'error', progressError: getErrorMessage(error) })
    if (typeof console !== 'undefined') {
      console.warn('Firebase progress hydrate failed.', error)
    }
  })
}

async function refreshGameStoreFromStorage() {
  const mod = await import('./useGameStore.js')
  mod.useGameStore.getState().reloadPersistentProgress?.()
}

function getErrorMessage(error) {
  const code = typeof error?.code === 'string' ? error.code : ''
  const status = Number(error?.status ?? error?.response?.status)
  if (
    status === 401
    || code === 'auth/id-token-expired'
    || code === 'auth/user-token-expired'
    || code === 'auth/invalid-user-token'
    || code === 'auth/requires-recent-login'
    || code === 'auth/reauthentication-required'
  ) {
    return '인증이 만료되었습니다. 다시 인증해 주세요.'
  }
  if (code === 'auth/network-request-failed') {
    return '네트워크 문제로 로그인하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.'
  }
  if (code === 'auth/embedded-frame') {
    return '게임 사이트 안에서는 Google 로그인을 할 수 없어 새 탭에서 escapezombie.com을 열었습니다. 그 탭에서 로그인하거나, 여기서는 로그인 없이 플레이해 주세요.'
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google 로그인이 취소되었습니다. 다시 시도해 주세요.'
  }
  return 'Google 로그인에 실패했습니다. 다시 시도해 주세요.'
}
