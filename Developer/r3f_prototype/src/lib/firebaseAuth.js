import { Capacitor } from '@capacitor/core'
import { assertEmulatorIsLocal, connectAuthToEmulator, createTestGoogleCredential } from './firebaseEmulator.js'
import { getAuthProviderIds, isProjectMaster } from './projectAdmin.js'
import { isQaAppBuild } from './testSession.js'

const REQUIRED_ENV_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
]

const OPTIONAL_ENV_KEY_MAP = {
  VITE_FIREBASE_DATABASE_URL: 'databaseURL',
  VITE_FIREBASE_STORAGE_BUCKET: 'storageBucket',
  VITE_FIREBASE_MESSAGING_SENDER_ID: 'messagingSenderId',
  VITE_FIREBASE_MEASUREMENT_ID: 'measurementId',
}

// QA 앱 빌드(VITE_QA_APP=1, Terry 폰 전용 테스트 앱): 라이브 Firebase 프로젝트에 아무것도 열지 않는다.
// Auth·Database·Firestore·Analytics 모두 "설정 없음"으로 보이고, 설정을 읽으려는 경로는 그 자리에서 멈춘다.
// 넘겨받은 env와 빌드 env 둘 다 본다 — 테스트용 env 객체를 넘기는 호출부도 QA 빌드에서는 막힌다.
export function isFirebaseDisabledInThisBuild(env = getDefaultEnv()) {
  return isQaAppBuild(env) || isQaAppBuild()
}

export class FirebaseDisabledInQaBuildError extends Error {
  constructor() {
    super('Firebase is disabled in the QA app build.')
    this.name = 'FirebaseDisabledInQaBuildError'
    this.code = 'qa-build-firebase-disabled'
  }
}

export function isFirebaseAuthConfigured(env = getDefaultEnv()) {
  if (isFirebaseDisabledInThisBuild(env)) return false
  return REQUIRED_ENV_KEYS.every((key) => typeof env[key] === 'string' && env[key].trim().length > 0)
}

export function getFirebaseConfig(env = getDefaultEnv(), globalScope = getDefaultGlobalScope()) {
  // 모든 initializeApp 경로가 이 설정을 먼저 읽는다 — QA 빌드에서는 앱이 만들어지기 전에 여기서 끊긴다.
  if (isFirebaseDisabledInThisBuild(env)) throw new FirebaseDisabledInQaBuildError()
  if (import.meta.env.DEV) assertEmulatorIsLocal(env)
  const config = {
    apiKey: readEnv(env, 'VITE_FIREBASE_API_KEY'),
    authDomain: readEnv(env, 'VITE_FIREBASE_AUTH_DOMAIN'),
    projectId: readEnv(env, 'VITE_FIREBASE_PROJECT_ID'),
    appId: readEnv(env, 'VITE_FIREBASE_APP_ID'),
  }

  for (const [envKey, configKey] of Object.entries(OPTIONAL_ENV_KEY_MAP)) {
    const value = readEnv(env, envKey)
    if (value) config[configKey] = value
  }

  if (
    !isGraphicsStudioLocation(globalScope?.location)
    && globalScope?.location?.protocol === 'https:'
    && globalScope?.location?.hostname === 'escapezombie.com'
  ) {
    // Firebase's redirect helper must be same-origin in modern Chrome/TWA.
    // The OAuth allowlist contains this exact verified Hosting domain.
    config.authDomain = 'escapezombie.com'
  }

  return config
}

export function toAuthUser(user) {
  if (!user) return null
  const authUser = {
    uid: user.uid,
    displayName: user.displayName ?? '',
    email: user.email ?? '',
    photoURL: user.photoURL ?? '',
    emailVerified: user.emailVerified === true,
    providerIds: getAuthProviderIds(user),
  }
  return { ...authUser, isProjectMaster: isProjectMaster(authUser) }
}

export function shouldUseNativeGoogleSignIn(globalScope = getDefaultGlobalScope(), capacitorBridge = Capacitor) {
  const injectedCapacitor = globalScope?.Capacitor
  const bridge = injectedCapacitor ?? capacitorBridge
  const platform = typeof bridge?.getPlatform === 'function' ? bridge.getPlatform() : ''
  const isNative = typeof bridge?.isNativePlatform === 'function' ? bridge.isNativePlatform() : false

  return isNative || platform === 'android' || platform === 'ios' || globalScope?.location?.protocol === 'capacitor:'
}

export function shouldUseWebRedirectGoogleSignIn(
  globalScope = getDefaultGlobalScope(),
  capacitorBridge = Capacitor,
) {
  if (shouldUseNativeGoogleSignIn(globalScope, capacitorBridge)) return false
  const userAgent = globalScope?.navigator?.userAgent ?? ''
  return globalScope?.location?.protocol === 'https:' && /\bAndroid\b/i.test(userAgent)
}

// Web-game portals (itch.io, CrazyGames, Newgrounds) run the game inside a cross-origin iframe.
// There Google refuses to render in a redirected frame and the popup result cannot reach the
// partitioned auth state, so Google sign-in is moved to a top-level tab instead.
export function isEmbeddedInFrame(globalScope = getDefaultGlobalScope()) {
  try {
    return Boolean(globalScope?.top) && globalScope.top !== (globalScope.self ?? globalScope)
  } catch {
    return true
  }
}

export function getLocalFirebaseAuthRedirect(location = getDefaultGlobalScope()?.location, isDevelopment = import.meta.env?.DEV === true) {
  if (!isDevelopment || !location?.href) return null
  const url = new URL(location.href)
  if (url.pathname.startsWith('/graphics-studio')) return null
  if (!['127.0.0.1', '0.0.0.0'].includes(url.hostname)) return null
  url.hostname = 'localhost'
  return url.href
}

export const GRAPHICS_STUDIO_FIREBASE_APP_NAME = 'graphics-studio'

export function isGraphicsStudioLocation(location = getDefaultGlobalScope()?.location) {
  if (!location?.pathname) return false
  return location.pathname.startsWith('/graphics-studio')
}

export function resolveFirebaseAppForRoute(
  firebaseAppModule,
  env = getDefaultEnv(),
  globalScope = getDefaultGlobalScope(),
) {
  if (isFirebaseDisabledInThisBuild(env)) throw new FirebaseDisabledInQaBuildError()
  const apps = firebaseAppModule.getApps()
  if (isGraphicsStudioLocation(globalScope?.location)) {
    const studioApp = apps.find((app) => app.name === GRAPHICS_STUDIO_FIREBASE_APP_NAME)
    return studioApp ?? firebaseAppModule.initializeApp(
      getFirebaseConfig(env, globalScope),
      GRAPHICS_STUDIO_FIREBASE_APP_NAME,
    )
  }
  const config = getFirebaseConfig(env, globalScope)
  return apps.length > 0
    ? firebaseAppModule.getApp()
    : firebaseAppModule.initializeApp(config)
}

export async function createFirebaseAuthClient(env = getDefaultEnv(), globalScope = getDefaultGlobalScope()) {
  if (!isFirebaseAuthConfigured(env)) {
    return {
      configured: false,
      subscribe: (onChange) => {
        onChange(null)
        return () => {}
      },
      signInWithGoogle: async () => {
        throw new Error('Firebase auth is not configured.')
      },
      signOut: async () => {},
      // 인터페이스 일관성 유지 — 미설정 상태에서 계정 삭제가 조용히 성공한 것처럼 보이면 안 된다.
      deleteAccount: async () => {
        throw new Error('Firebase auth is not configured.')
      },
      reauthenticateWithGoogle: async () => {
        throw new Error('Firebase auth is not configured.')
      },
    }
  }

  const [firebaseAppModule, authModule] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth'),
  ])
  const app = resolveFirebaseAppForRoute(firebaseAppModule, env, globalScope)
  await maybeInitAppCheck(app, env)
  const isStudioRoute = isGraphicsStudioLocation(globalScope?.location)
  // Firebase Authentication is the sole auth source. Never copy credentials anywhere else.
  // Game route (Terry 2026-11-08 "한번 로그인한 브라우저에 캐시하게해"): Firebase keeps its own
  // Google session in IndexedDB so the same browser stays signed in across visits; memory is
  // the fallback when IndexedDB is unavailable. signOut/deleteUser remove that record.
  // Graphics Studio keeps memory-only sessions (2026-08-08 unexpected-login diagnosis).
  const auth = authModule.initializeAuth(app, {
    persistence: isStudioRoute ? authModule.inMemoryPersistence : getGameAuthPersistence(authModule),
    popupRedirectResolver: authModule.browserPopupRedirectResolver,
  })
  if (import.meta.env.DEV) connectAuthToEmulator(authModule, auth, env)
  const useNativeGoogle = shouldUseNativeGoogleSignIn(globalScope)
  const useWebRedirectGoogle = !isStudioRoute && shouldUseWebRedirectGoogleSignIn(globalScope)
  if (isStudioRoute) await setFirebaseAuthInMemoryPersistence(authModule, auth)
  // A Capacitor shell must never consume a web redirect result: Android/iOS
  // sign-in is bridged exclusively through the native Google credential.
  let pendingRedirectUser = null
  if (!isStudioRoute && !useNativeGoogle) {
    const redirectResult = await consumePendingRedirectResult(authModule, auth, globalScope)
    pendingRedirectUser = toAuthUser(redirectResult?.user)
  }
  const redirectSignInUser = pendingRedirectUser
  const provider = new authModule.GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })

  return {
    configured: true,
    // 이번 페이지 로드에서 리다이렉트 로그인이 끝난 계정(없으면 null). 사용자가 방금 직접 로그인했다는 뜻이라
    // 스토어가 이 기기의 게스트 기록을 그 계정으로 옮긴다(merge, uid는 바뀐다).
    redirectSignInUser,
    subscribe: (onChange) => {
      let redirectUser = pendingRedirectUser
      pendingRedirectUser = null
      const unsubscribe = authModule.onAuthStateChanged(auth, (user) => {
        const resolvedUser = toAuthUser(user) ?? redirectUser
        redirectUser = null
        onChange(resolvedUser)
      })
      return unsubscribe
    },
    signInWithGoogle: async () => {
      if (import.meta.env.DEV && env.VITE_FIREBASE_EMULATOR) {
        return signInWithGoogleCredential(authModule, auth, createTestGoogleCredential(authModule, globalScope), isStudioRoute ? null : await peekPersistedGuest())
      }
      if (useNativeGoogle) {
        return signInWithNativeGoogle(authModule, auth, isStudioRoute ? null : await peekPersistedGuest())
      }
      if (isEmbeddedInFrame(globalScope)) {
        globalScope.open?.(`${globalScope.location?.origin ?? ''}/`, '_blank', 'noopener')
        const error = new Error('Google sign-in is unavailable inside an embedded frame.')
        error.code = 'auth/embedded-frame'
        throw error
      }
      if (useWebRedirectGoogle) {
        // 리다이렉트는 다음 페이지 로드에서 끝난다. 게스트 기록은 그때 merge로 옮긴다(uid는 바뀐다).
        await authModule.signInWithRedirect(auth, provider)
        return null
      }
      const guest = isStudioRoute ? null : await peekPersistedGuest()
      if (guest) {
        const linked = await linkGuestWithGooglePopup(authModule, auth, provider, guest)
        if (linked !== undefined) return linked
      }
      try {
        const credential = await authModule.signInWithPopup(auth, provider)
        return toAuthUser(credential.user)
      } catch (error) {
        if (isGraphicsStudioLocation(globalScope?.location)) throw error
        if (!shouldFallbackToRedirect(error)) throw error
        await authModule.signInWithRedirect(auth, provider)
        return null
      }
    },
    signOut: async () => {
      await authModule.signOut(auth)
      if (useNativeGoogle) {
        await signOutNativeGoogle()
      }
    },
    // Firebase Auth 계정 자체를 삭제한다. 삭제가 성공하면 onAuthStateChanged가 null을
    // 발행하므로 스토어는 자동으로 signedOut으로 전환된다(별도 signOut 불필요).
    // 최근 로그인 세션이 아니면 auth/requires-recent-login이 그대로 올라온다 —
    // 호출자가 reauthenticateWithGoogle 후 재시도해야 한다.
    deleteAccount: async () => {
      const current = auth.currentUser
      if (!current) throw new Error('삭제할 로그인 세션이 없습니다. 다시 로그인한 뒤 시도해 주세요.')
      await authModule.deleteUser(current)
    },
    // 웹(팝업) 경로만 구현한다. Capacitor 네이티브 셸은 팝업 재인증을 쓸 수 없어
    // "로그아웃 후 재로그인 → 계정 삭제 재시도"로 우회한다(현재 지원 범위 밖).
    reauthenticateWithGoogle: async () => {
      const current = auth.currentUser
      if (!current) throw new Error('재인증할 로그인 세션이 없습니다. 다시 로그인한 뒤 시도해 주세요.')
      if (import.meta.env.DEV && env.VITE_FIREBASE_EMULATOR) {
        return authModule.reauthenticateWithCredential(current, createTestGoogleCredential(authModule, globalScope))
      }
      if (useNativeGoogle) {
        throw new Error('모바일 앱에서는 로그아웃 후 다시 로그인한 다음 계정 삭제를 진행해 주세요.')
      }
      await authModule.reauthenticateWithPopup(current, provider)
    },
  }
}

// 게스트(익명 uid)에 Google을 연결한다. 반환: 로그인한 사용자 / null(리다이렉트 시작) /
// undefined(연결 경로를 쓸 수 없어 일반 팝업 로그인으로 넘어가야 함).
//  - 처음 쓰는 Google 계정: linkWithPopup 성공 → 같은 credential로 기본 앱에도 로그인 → uid가 그대로다.
//  - 이미 있는 계정: credential-already-in-use → 그 credential로 기본 앱에 로그인 → 기록은 merge로 옮긴다.
async function linkGuestWithGooglePopup(authModule, auth, provider, guest) {
  try {
    const result = await authModule.linkWithPopup(guest.user, provider, authModule.browserPopupRedirectResolver)
    const credential = authModule.GoogleAuthProvider.credentialFromResult?.(result)
    if (!credential) throw Object.assign(new Error('Google link returned no credential.'), { code: 'auth/missing-credential' })
    await captureGuestSession(guest)
    const signedIn = await authModule.signInWithCredential(auth, credential)
    return toAuthUser(signedIn.user)
  } catch (error) {
    if (error?.code === 'auth/credential-already-in-use') {
      const credential = authModule.GoogleAuthProvider.credentialFromError?.(error)
      if (credential) {
        await captureGuestSession(guest)
        const signedIn = await authModule.signInWithCredential(auth, credential)
        return toAuthUser(signedIn.user)
      }
    }
    if (shouldFallbackToRedirect(error)) {
      // 팝업을 못 띄웠다. 리다이렉트로 로그인하고, 다음 로드에서 게스트 기록을 merge로 옮긴다.
      await authModule.signInWithRedirect(auth, provider)
      return null
    }
    if (error?.code === 'auth/credential-already-in-use') throw error
    // 연결 자체가 안 되는 환경(설정·SDK 문제 등): 일반 로그인으로 진행하고 기록은 merge로 옮긴다.
    await captureGuestSession(guest)
    return undefined
  }
}

// 이 기기에 저장된 게스트(익명) 세션. 없거나 설정이 없으면 null. 새 익명 계정을 만들지 않는다.
export async function peekPersistedGuest() {
  try {
    const { peekGuestSession } = await import('./guestRankingIdentity.js')
    return await peekGuestSession()
  } catch {
    return null
  }
}

export async function captureGuestSession(guest) {
  if (!guest) return
  const { captureGuestForSignIn } = await import('./guestAccountTransfer.js')
  captureGuestForSignIn(guest)
}

// The only device store for the game's Google session: Firebase's IndexedDB, then memory.
// localStorage (browserLocalPersistence) and sessionStorage persistence are never listed.
export function getGameAuthPersistence(authModule) {
  return [authModule.indexedDBLocalPersistence, authModule.inMemoryPersistence].filter(Boolean)
}

export async function setFirebaseAuthInMemoryPersistence(authModule, auth) {
  if (typeof authModule?.setPersistence !== 'function' || !authModule.inMemoryPersistence) {
    throw new Error('Firebase Auth memory-only persistence is unavailable.')
  }
  await authModule.setPersistence(auth, authModule.inMemoryPersistence)
}

async function consumePendingRedirectResult(authModule, auth, globalScope = getDefaultGlobalScope()) {
  if (typeof authModule?.getRedirectResult !== 'function') return null
  if (typeof globalScope?.sessionStorage === 'undefined') return null
  try {
    return await authModule.getRedirectResult(auth)
  } catch (error) {
    if (typeof console !== 'undefined') console.warn('Firebase Google redirect result failed.', error)
    return null
  }
}

function shouldFallbackToRedirect(error) {
  const code = typeof error?.code === 'string' ? error.code : ''
  return code === 'auth/popup-blocked'
    || code === 'auth/popup-closed-by-user'
    || code === 'auth/cancelled-popup-request'
    || code === 'auth/operation-not-supported-in-this-environment'
}

// App Check(reCAPTCHA v3)은 site key가 있을 때만 1회 초기화한다.
// 키가 없으면 완전 no-op이라 dev/CI에서 firebase/app-check를 불러오지 않는다.
let appCheckInitialized = false
async function maybeInitAppCheck(app, env) {
  if (appCheckInitialized) return
  const siteKey = readEnv(env, 'VITE_FIREBASE_APPCHECK_KEY')
  if (!siteKey) return
  const { initializeAppCheck, ReCaptchaV3Provider } = await import('firebase/app-check')
  initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider(siteKey),
    isTokenAutoRefreshEnabled: true,
  })
  appCheckInitialized = true
}

async function signInWithNativeGoogle(authModule, auth, guest = null) {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication')
  const result = await FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true }).catch((error) => {
    throw getNativeGoogleSignInError(error)
  })
  const idToken = result?.credential?.idToken ?? null
  const accessToken = result?.credential?.accessToken ?? null

  if (!idToken && !accessToken) {
    throw new Error('Google native login did not return a Firebase credential.')
  }

  return signInWithGoogleCredential(authModule, auth, authModule.GoogleAuthProvider.credential(idToken, accessToken), guest)
}

async function signInWithGoogleCredential(authModule, auth, googleCredential, guest) {
  if (guest) {
    // 앱(Capacitor)도 웹 팝업과 같다: 처음 쓰는 계정은 게스트 uid에 연결, 이미 있는 계정은 merge.
    let credential = googleCredential
    try {
      await authModule.linkWithCredential(guest.user, googleCredential)
    } catch (error) {
      if (error?.code === 'auth/credential-already-in-use') credential = authModule.GoogleAuthProvider.credentialFromError?.(error) ?? googleCredential
    }
    await captureGuestSession(guest)
    const userCredential = await authModule.signInWithCredential(auth, credential)
    return toAuthUser(userCredential.user)
  }
  const userCredential = await authModule.signInWithCredential(auth, googleCredential)
  return toAuthUser(userCredential.user)
}

function getNativeGoogleSignInError(error) {
  const message = error instanceof Error ? error.message : String(error ?? '')
  if (message.includes('default_web_client_id') || message.includes('Resources$NotFoundException')) {
    return new Error('모바일 Google 로그인 설정이 완료되지 않았습니다. Firebase Android google-services.json과 SHA 인증서를 확인하세요.')
  }
  return error instanceof Error ? error : new Error('Mobile Google login failed.')
}

async function signOutNativeGoogle() {
  try {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication')
    await FirebaseAuthentication.signOut()
  } catch (error) {
    if (typeof console !== 'undefined') console.warn('Native Google sign-out failed.', error)
  }
}

function readEnv(env, key) {
  const value = env?.[key]
  return typeof value === 'string' ? value.trim() : ''
}

function getDefaultEnv() {
  return import.meta.env ?? {}
}

function getDefaultGlobalScope() {
  return typeof window !== 'undefined' ? window : globalThis
}
