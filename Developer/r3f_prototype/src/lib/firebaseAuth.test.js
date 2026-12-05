import { describe, expect, it, vi } from 'vitest'
import {
  getFirebaseConfig,
  getGameAuthPersistence,
  getLocalFirebaseAuthRedirect,
  GRAPHICS_STUDIO_FIREBASE_APP_NAME,
  resolveFirebaseAppForRoute,
  setFirebaseAuthInMemoryPersistence,
  isFirebaseAuthConfigured,
  shouldUseNativeGoogleSignIn,
  shouldUseWebRedirectGoogleSignIn,
  toAuthUser,
  createFirebaseAuthClient,
  isEmbeddedInFrame,
  isGraphicsStudioLocation,
} from './firebaseAuth.js'

const firebaseAuthMock = vi.hoisted(() => ({
  app: { initializeApp: vi.fn((options, name = '[DEFAULT]') => ({ name, options })), getApp: vi.fn(), getApps: vi.fn(() => []) },
  auth: {
    getAuth: vi.fn(() => ({ currentUser: null })),
    initializeAuth: vi.fn(() => ({ currentUser: null })),
    browserPopupRedirectResolver: { resolver: 'popup-redirect' },
    setPersistence: vi.fn(async () => {}),
    inMemoryPersistence: { type: 'NONE' },
    indexedDBLocalPersistence: { type: 'LOCAL', store: 'indexedDB' },
    browserLocalPersistence: { type: 'LOCAL', store: 'localStorage' },
    browserSessionPersistence: { type: 'SESSION', store: 'sessionStorage' },
    getRedirectResult: vi.fn(async () => null),
    onAuthStateChanged: vi.fn(() => vi.fn()),
    signInWithPopup: vi.fn(),
    signInWithRedirect: vi.fn(),
    signInWithCredential: vi.fn(),
    linkWithPopup: vi.fn(),
    linkWithCredential: vi.fn(),
    signOut: vi.fn(),
    reauthenticateWithPopup: vi.fn(),
    deleteUser: vi.fn(),
    GoogleAuthProvider: class {
      setCustomParameters = vi.fn()
      constructor() {}
      static credential = vi.fn(() => ({}))
      static credentialFromResult = vi.fn(() => ({ kind: 'from-result' }))
      static credentialFromError = vi.fn(() => ({ kind: 'from-error' }))
    },
  },
}))

// 게스트 세션은 기본값으로 없음. 게스트 → Google 연결 테스트만 값을 넣는다.
const guestMock = vi.hoisted(() => ({ peekGuestSession: vi.fn(async () => null), captureGuestForSignIn: vi.fn() }))
vi.mock('./guestRankingIdentity.js', () => ({ peekGuestSession: (...args) => guestMock.peekGuestSession(...args) }))
vi.mock('./guestAccountTransfer.js', () => ({ captureGuestForSignIn: (...args) => guestMock.captureGuestForSignIn(...args) }))

vi.mock('firebase/app', () => ({
  initializeApp: (...args) => firebaseAuthMock.app.initializeApp(...args),
  getApp: (...args) => firebaseAuthMock.app.getApp(...args),
  getApps: (...args) => firebaseAuthMock.app.getApps(...args),
}))

vi.mock('firebase/auth', () => ({
  initializeAuth: (...args) => firebaseAuthMock.auth.initializeAuth(...args),
  browserPopupRedirectResolver: firebaseAuthMock.auth.browserPopupRedirectResolver,
  GoogleAuthProvider: firebaseAuthMock.auth.GoogleAuthProvider,
  getAuth: (...args) => firebaseAuthMock.auth.getAuth(...args),
  inMemoryPersistence: firebaseAuthMock.auth.inMemoryPersistence,
  indexedDBLocalPersistence: firebaseAuthMock.auth.indexedDBLocalPersistence,
  browserLocalPersistence: firebaseAuthMock.auth.browserLocalPersistence,
  browserSessionPersistence: firebaseAuthMock.auth.browserSessionPersistence,
  setPersistence: (...args) => firebaseAuthMock.auth.setPersistence(...args),
  getRedirectResult: (...args) => firebaseAuthMock.auth.getRedirectResult(...args),
  onAuthStateChanged: (...args) => firebaseAuthMock.auth.onAuthStateChanged(...args),
  signInWithPopup: (...args) => firebaseAuthMock.auth.signInWithPopup(...args),
  signInWithRedirect: (...args) => firebaseAuthMock.auth.signInWithRedirect(...args),
  signInWithCredential: (...args) => firebaseAuthMock.auth.signInWithCredential(...args),
  linkWithPopup: (...args) => firebaseAuthMock.auth.linkWithPopup(...args),
  linkWithCredential: (...args) => firebaseAuthMock.auth.linkWithCredential(...args),
  signOut: (...args) => firebaseAuthMock.auth.signOut(...args),
  reauthenticateWithPopup: (...args) => firebaseAuthMock.auth.reauthenticateWithPopup(...args),
  deleteUser: (...args) => firebaseAuthMock.auth.deleteUser(...args),
}))

const nativeAuthMock = vi.hoisted(() => ({
  signInWithGoogle: vi.fn(),
  signOut: vi.fn(),
}))

vi.mock('@capacitor-firebase/authentication', () => ({
  FirebaseAuthentication: nativeAuthMock,
}))

// The game's Google session store order: Firebase's own IndexedDB, then memory. Never localStorage.
const GAME_AUTH_PERSISTENCE = [
  firebaseAuthMock.auth.indexedDBLocalPersistence,
  firebaseAuthMock.auth.inMemoryPersistence,
]

const DESKTOP_GAME_SCOPE = {
  location: { pathname: '/', protocol: 'https:', hostname: 'escapezombie.com', href: 'https://escapezombie.com/' },
  sessionStorage: {},
  navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
}

const COMPLETE_ENV = {
  VITE_FIREBASE_API_KEY: 'api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'school-survivor.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'school-survivor',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
  VITE_FIREBASE_DATABASE_URL: 'https://school-survivor-default-rtdb.asia-southeast1.firebasedatabase.app',
  VITE_FIREBASE_STORAGE_BUCKET: 'school-survivor.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123',
  VITE_FIREBASE_MEASUREMENT_ID: 'G-TEST',
}

describe('firebase auth configuration', () => {
  it('detects missing Firebase auth configuration', () => {
    expect(isFirebaseAuthConfigured({})).toBe(false)
    expect(isFirebaseAuthConfigured({ ...COMPLETE_ENV, VITE_FIREBASE_APP_ID: '' })).toBe(false)
  })

  it('builds Firebase config from Vite environment variables', () => {
    expect(isFirebaseAuthConfigured(COMPLETE_ENV)).toBe(true)
    expect(getFirebaseConfig(COMPLETE_ENV)).toEqual({
      apiKey: 'api-key',
      authDomain: 'school-survivor.firebaseapp.com',
      databaseURL: 'https://school-survivor-default-rtdb.asia-southeast1.firebasedatabase.app',
      projectId: 'school-survivor',
      appId: '1:123:web:abc',
      storageBucket: 'school-survivor.appspot.com',
      messagingSenderId: '123',
      measurementId: 'G-TEST',
    })
  })

  it('normalizes Firebase user data for UI state', () => {
    expect(toAuthUser(null)).toBeNull()
    expect(toAuthUser({
      uid: 'uid-1',
      displayName: 'Tester',
      email: 'tester@example.com',
      photoURL: 'https://example.com/me.png',
      emailVerified: true,
      providerData: [{ providerId: 'google.com' }],
    })).toEqual({
      uid: 'uid-1',
      displayName: 'Tester',
      email: 'tester@example.com',
      photoURL: 'https://example.com/me.png',
      emailVerified: true,
      providerIds: ['google.com'],
      isProjectMaster: false,
    })
  })

  it('derives project master state from Firebase verification and Google provider data only', () => {
    expect(toAuthUser({
      uid: 'master',
      displayName: 'Master',
      email: 'zard5388@gmail.com',
      photoURL: '',
      emailVerified: true,
      providerData: [{ providerId: 'google.com' }],
    }).isProjectMaster).toBe(true)

    expect(toAuthUser({
      uid: 'unverified-master',
      email: 'zard5388@gmail.com',
      emailVerified: false,
      providerData: [{ providerId: 'google.com' }],
    }).isProjectMaster).toBe(false)
  })

  it('uses native Google sign-in inside Capacitor shells only', () => {
    expect(shouldUseNativeGoogleSignIn({
      location: { protocol: 'capacitor:' },
      navigator: { userAgent: 'Mozilla/5.0' },
    })).toBe(true)
    expect(shouldUseNativeGoogleSignIn({
      Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true },
      location: { protocol: 'http:' },
      navigator: { userAgent: 'Mozilla/5.0' },
    })).toBe(true)
    expect(shouldUseNativeGoogleSignIn({
      location: { protocol: 'https:' },
      navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 15; Mobile)' },
    })).toBe(false)
  })

  it('uses web redirect login for an Android TWA instead of opening a popup', () => {
    const twaScope = {
      location: { pathname: '/game', protocol: 'https:', href: 'https://escapezombie.com/game' },
      navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile Safari/537.36' },
    }

    expect(shouldUseNativeGoogleSignIn(twaScope)).toBe(false)
    expect(shouldUseWebRedirectGoogleSignIn(twaScope)).toBe(true)
    expect(shouldUseWebRedirectGoogleSignIn({
      location: { pathname: '/game', protocol: 'https:' },
      navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
    })).toBe(false)
  })

  it('redirects loopback dev URLs to the Firebase-authorized localhost origin', () => {
    expect(getLocalFirebaseAuthRedirect({ href: 'http://127.0.0.1:5175/?tab=audio#pencil' }, true))
      .toBe('http://localhost:5175/?tab=audio#pencil')
    expect(getLocalFirebaseAuthRedirect({ href: 'http://0.0.0.0:5175/' }, true)).toBe('http://localhost:5175/')
    expect(getLocalFirebaseAuthRedirect({ href: 'http://localhost:5175/' }, true)).toBeNull()
    expect(getLocalFirebaseAuthRedirect({ href: 'http://127.0.0.1:5175/' }, false)).toBeNull()
    expect(getLocalFirebaseAuthRedirect({ href: 'http://127.0.0.1:5175/graphics-studio' }, true)).toBeNull()
  })

  it('keeps Graphics Studio Firebase Auth in memory only', async () => {
    const auth = { name: 'test-auth' }
    const inMemoryPersistence = { type: 'NONE' }
    const calls = []

    await setFirebaseAuthInMemoryPersistence({
      inMemoryPersistence,
      setPersistence: async (...args) => {
        calls.push(args)
      },
    }, auth)

    expect(calls).toEqual([[auth, inMemoryPersistence]])
  })

  it('rejects browser-local persistence when memory-only persistence is unavailable', async () => {
    await expect(setFirebaseAuthInMemoryPersistence({
      browserLocalPersistence: { type: 'LOCAL' },
      setPersistence: vi.fn(),
    }, { name: 'test-auth' })).rejects.toThrow('memory-only persistence is unavailable')
  })

  it('uses an isolated named Firebase app for Studio and the default app for the game', () => {
    const defaultApp = { name: '[DEFAULT]' }
    const studioApp = { name: GRAPHICS_STUDIO_FIREBASE_APP_NAME }
    const firebaseAppModule = {
      getApps: vi.fn(() => [defaultApp]),
      getApp: vi.fn(() => defaultApp),
      initializeApp: vi.fn(() => studioApp),
    }
    const studioScope = { location: { pathname: '/graphics-studio' } }
    const gameScope = { location: { pathname: '/' } }

    expect(resolveFirebaseAppForRoute(firebaseAppModule, COMPLETE_ENV, studioScope)).toBe(studioApp)
    expect(firebaseAppModule.initializeApp).toHaveBeenCalledWith(
      getFirebaseConfig(COMPLETE_ENV),
      GRAPHICS_STUDIO_FIREBASE_APP_NAME,
    )
    firebaseAppModule.initializeApp.mockClear()
    expect(resolveFirebaseAppForRoute(firebaseAppModule, COMPLETE_ENV, gameScope)).toBe(defaultApp)
    expect(firebaseAppModule.getApp).toHaveBeenCalledWith()
    expect(firebaseAppModule.initializeApp).not.toHaveBeenCalled()
  })

  it('uses the verified custom domain as authDomain only for the hosted game route', () => {
    const firebaseAppModule = {
      getApps: vi.fn(() => []),
      getApp: vi.fn(),
      initializeApp: vi.fn((config) => ({ name: '[DEFAULT]', options: config })),
    }

    resolveFirebaseAppForRoute(firebaseAppModule, COMPLETE_ENV, {
      location: { pathname: '/game', protocol: 'https:', hostname: 'escapezombie.com' },
    })
    expect(firebaseAppModule.initializeApp).toHaveBeenLastCalledWith({
      ...getFirebaseConfig(COMPLETE_ENV),
      authDomain: 'escapezombie.com',
    })

    firebaseAppModule.initializeApp.mockClear()
    resolveFirebaseAppForRoute(firebaseAppModule, COMPLETE_ENV, {
      location: { pathname: '/graphics-studio', protocol: 'https:', hostname: 'escapezombie.com' },
    })
    expect(firebaseAppModule.initializeApp).toHaveBeenLastCalledWith(
      getFirebaseConfig(COMPLETE_ENV),
      GRAPHICS_STUDIO_FIREBASE_APP_NAME,
    )
  })

  it('recognizes graphics-studio paths with the route helper', () => {
    expect(isGraphicsStudioLocation({ pathname: '/graphics-studio' })).toBe(true)
    expect(isGraphicsStudioLocation({ pathname: '/graphics-studio/workspace' })).toBe(true)
    expect(isGraphicsStudioLocation({ pathname: '/admin' })).toBe(false)
  })

  it('skips pending redirect-result handling when creating auth client on /graphics-studio', async () => {
    firebaseAuthMock.app.getApps.mockReturnValue([])
    firebaseAuthMock.auth.getRedirectResult.mockReset()

    const client = await createFirebaseAuthClient(COMPLETE_ENV, {
      location: { pathname: '/graphics-studio', protocol: 'http:', href: 'http://localhost:5173/graphics-studio' },
      sessionStorage: {},
      navigator: { userAgent: 'test-agent' },
    })

    client.configured
    expect(client.configured).toBe(true)
    expect(firebaseAuthMock.auth.getRedirectResult).not.toHaveBeenCalled()
    expect(firebaseAuthMock.auth.initializeAuth).toHaveBeenLastCalledWith(expect.anything(), {
      persistence: firebaseAuthMock.auth.inMemoryPersistence,
      popupRedirectResolver: firebaseAuthMock.auth.browserPopupRedirectResolver,
    })
    expect(firebaseAuthMock.auth.setPersistence).toHaveBeenLastCalledWith(
      expect.anything(),
      firebaseAuthMock.auth.inMemoryPersistence,
    )
  })

  it('rethrows popup errors on /graphics-studio instead of redirect fallback and keeps ordinary game fallback behavior', async () => {
    firebaseAuthMock.app.getApps.mockReturnValue([])
    firebaseAuthMock.auth.getRedirectResult.mockReset()
    firebaseAuthMock.auth.signInWithPopup.mockReset().mockRejectedValueOnce(Object.assign(
      new Error('popup blocked'),
      { code: 'auth/popup-blocked' },
    ))
    firebaseAuthMock.auth.signInWithRedirect.mockReset()
    const studioClient = await createFirebaseAuthClient(COMPLETE_ENV, {
      location: { pathname: '/graphics-studio', protocol: 'http:', href: 'http://localhost:5173/graphics-studio' },
      sessionStorage: {},
      navigator: { userAgent: 'test-agent' },
    })
    await expect(studioClient.signInWithGoogle()).rejects.toThrow('popup blocked')
    expect(firebaseAuthMock.auth.signInWithRedirect).not.toHaveBeenCalled()

    const gameClient = await createFirebaseAuthClient(COMPLETE_ENV, {
      location: { pathname: '/game', protocol: 'http:', href: 'http://localhost:5173/game' },
      sessionStorage: {},
      navigator: { userAgent: 'test-agent' },
    })
    firebaseAuthMock.auth.signInWithPopup.mockRejectedValueOnce(Object.assign(
      new Error('popup blocked'),
      { code: 'auth/popup-blocked' },
    ))
    firebaseAuthMock.auth.signInWithRedirect.mockResolvedValueOnce()
    await expect(gameClient.signInWithGoogle()).resolves.toBeNull()
    expect(firebaseAuthMock.auth.signInWithRedirect).toHaveBeenCalled()
    expect(firebaseAuthMock.auth.initializeAuth).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ persistence: GAME_AUTH_PERSISTENCE }),
    )
  })

  it('starts redirect directly on Android web/TWA and restores the returned Google account', async () => {
    const returnedUser = {
      uid: 'twa-user', displayName: 'TWA', email: 'twa@example.com', photoURL: '',
      emailVerified: true, providerData: [{ providerId: 'google.com' }],
    }
    firebaseAuthMock.app.getApps.mockReturnValue([])
    firebaseAuthMock.auth.getRedirectResult.mockReset().mockResolvedValueOnce({ user: returnedUser })
    firebaseAuthMock.auth.onAuthStateChanged.mockReset().mockImplementationOnce((_auth, onChange) => {
      onChange(null)
      return vi.fn()
    })
    firebaseAuthMock.auth.signInWithPopup.mockReset()
    firebaseAuthMock.auth.signInWithRedirect.mockReset().mockResolvedValueOnce()

    const client = await createFirebaseAuthClient(COMPLETE_ENV, {
      location: { pathname: '/game', protocol: 'https:', href: 'https://escapezombie.com/game' },
      sessionStorage: {},
      navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile Safari/537.36' },
    })
    let restoredUser = null
    client.subscribe((user) => { restoredUser = user })

    await expect(client.signInWithGoogle()).resolves.toBeNull()
    expect(restoredUser).toMatchObject({ uid: 'twa-user', email: 'twa@example.com' })
    expect(firebaseAuthMock.auth.signInWithPopup).not.toHaveBeenCalled()
    expect(firebaseAuthMock.auth.signInWithRedirect).toHaveBeenCalledOnce()
  })

  it('opens the site in a new tab instead of popup/redirect when embedded in a portal iframe', async () => {
    firebaseAuthMock.app.getApps.mockReturnValue([])
    firebaseAuthMock.auth.getRedirectResult.mockReset().mockResolvedValueOnce(null)
    firebaseAuthMock.auth.signInWithPopup.mockReset()
    firebaseAuthMock.auth.signInWithRedirect.mockReset()
    const open = vi.fn()
    const scope = {
      location: { pathname: '/', protocol: 'https:', href: 'https://escapezombie.com/', origin: 'https://escapezombie.com' },
      sessionStorage: {},
      navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile Safari/537.36' },
      top: {},
      open,
    }
    scope.self = scope
    expect(isEmbeddedInFrame(scope)).toBe(true)
    expect(isEmbeddedInFrame({ ...scope, top: scope })).toBe(false)

    const client = await createFirebaseAuthClient(COMPLETE_ENV, scope)
    await expect(client.signInWithGoogle()).rejects.toMatchObject({ code: 'auth/embedded-frame' })
    expect(open).toHaveBeenCalledWith('https://escapezombie.com/', '_blank', 'noopener')
    expect(firebaseAuthMock.auth.signInWithPopup).not.toHaveBeenCalled()
    expect(firebaseAuthMock.auth.signInWithRedirect).not.toHaveBeenCalled()
  })

  it('uses only a native Google credential inside Capacitor without web popup or redirect calls', async () => {
    firebaseAuthMock.app.getApps.mockReturnValue([])
    firebaseAuthMock.auth.setPersistence.mockClear()
    firebaseAuthMock.auth.getRedirectResult.mockReset()
    firebaseAuthMock.auth.signInWithPopup.mockReset()
    firebaseAuthMock.auth.signInWithRedirect.mockReset()
    firebaseAuthMock.auth.signInWithCredential.mockReset().mockResolvedValueOnce({
      user: {
        uid: 'native-user', displayName: 'Native', email: 'native@example.com', photoURL: '',
        emailVerified: true, providerData: [{ providerId: 'google.com' }],
      },
    })
    nativeAuthMock.signInWithGoogle.mockReset().mockResolvedValueOnce({
      credential: { idToken: 'native-id-token', accessToken: 'native-access-token' },
    })

    const client = await createFirebaseAuthClient(COMPLETE_ENV, {
      Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true },
      location: { pathname: '/game', protocol: 'http:', href: 'http://localhost/game' },
    })

    await expect(client.signInWithGoogle()).resolves.toMatchObject({ uid: 'native-user' })
    expect(nativeAuthMock.signInWithGoogle).toHaveBeenCalledWith({ skipNativeAuth: true })
    expect(firebaseAuthMock.auth.signInWithCredential).toHaveBeenCalledOnce()
    expect(firebaseAuthMock.auth.signInWithPopup).not.toHaveBeenCalled()
    expect(firebaseAuthMock.auth.signInWithRedirect).not.toHaveBeenCalled()
    expect(firebaseAuthMock.auth.getRedirectResult).not.toHaveBeenCalled()
    // The app shell keeps the Google session in its WebView IndexedDB too.
    expect(firebaseAuthMock.auth.initializeAuth).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ persistence: GAME_AUTH_PERSISTENCE }),
    )
    expect(firebaseAuthMock.auth.setPersistence).not.toHaveBeenCalled()
  })

  it('lists only IndexedDB then memory as the game Google session stores', () => {
    const memory = { type: 'NONE' }
    const indexedDB = { type: 'LOCAL' }
    const stores = getGameAuthPersistence({
      inMemoryPersistence: memory,
      indexedDBLocalPersistence: indexedDB,
      browserLocalPersistence: { type: 'LOCAL' },
      browserSessionPersistence: { type: 'SESSION' },
    })
    expect(stores).toHaveLength(2)
    expect(stores[0]).toBe(indexedDB)
    expect(stores[1]).toBe(memory)
  })

  it('keeps the game Google session in Firebase IndexedDB across visits, never in localStorage', async () => {
    firebaseAuthMock.app.getApps.mockReturnValue([])
    firebaseAuthMock.auth.initializeAuth.mockClear()
    firebaseAuthMock.auth.setPersistence.mockClear()

    await createFirebaseAuthClient(COMPLETE_ENV, DESKTOP_GAME_SCOPE)

    expect(firebaseAuthMock.auth.initializeAuth).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      persistence: GAME_AUTH_PERSISTENCE,
      popupRedirectResolver: firebaseAuthMock.auth.browserPopupRedirectResolver,
    })
    const [, { persistence }] = firebaseAuthMock.auth.initializeAuth.mock.calls[0]
    expect(persistence).not.toContain(firebaseAuthMock.auth.browserLocalPersistence)
    expect(persistence).not.toContain(firebaseAuthMock.auth.browserSessionPersistence)
    // The old memory-only override after init is what signed players out on every visit.
    expect(firebaseAuthMock.auth.setPersistence).not.toHaveBeenCalled()
  })

  it('signs out of the persisted game session on the same Firebase Auth instance', async () => {
    firebaseAuthMock.app.getApps.mockReturnValue([])
    firebaseAuthMock.auth.initializeAuth.mockClear()
    firebaseAuthMock.auth.signOut.mockReset().mockResolvedValueOnce()
    nativeAuthMock.signOut.mockReset()

    const client = await createFirebaseAuthClient(COMPLETE_ENV, DESKTOP_GAME_SCOPE)
    const authInstance = firebaseAuthMock.auth.initializeAuth.mock.results.at(-1).value
    await client.signOut()

    expect(firebaseAuthMock.auth.signOut).toHaveBeenCalledExactlyOnceWith(authInstance)
    expect(nativeAuthMock.signOut).not.toHaveBeenCalled()
  })

  describe('guest → Google sign-in keeps the guest records', () => {
    const guestUser = { uid: 'guest-uid', isAnonymous: true }
    const googleUser = (uid) => ({ uid, displayName: 'G', email: 'g@example.com', photoURL: '', emailVerified: true, providerData: [{ providerId: 'google.com' }] })
    const reset = () => {
      firebaseAuthMock.app.getApps.mockReturnValue([])
      firebaseAuthMock.auth.getRedirectResult.mockReset().mockResolvedValue(null)
      firebaseAuthMock.auth.signInWithPopup.mockReset()
      firebaseAuthMock.auth.signInWithRedirect.mockReset()
      firebaseAuthMock.auth.linkWithPopup.mockReset()
      firebaseAuthMock.auth.linkWithCredential.mockReset()
      firebaseAuthMock.auth.signInWithCredential.mockReset()
      guestMock.peekGuestSession.mockReset().mockResolvedValue({ user: guestUser, nickname: '생존학생-uid123' })
      guestMock.captureGuestForSignIn.mockReset()
    }

    it('links a new Google account to the guest uid with one popup, then signs the game app in with the same credential', async () => {
      reset()
      firebaseAuthMock.auth.linkWithPopup.mockResolvedValueOnce({ user: { ...guestUser, isAnonymous: false } })
      firebaseAuthMock.auth.signInWithCredential.mockResolvedValueOnce({ user: googleUser('guest-uid') })
      const client = await createFirebaseAuthClient(COMPLETE_ENV, DESKTOP_GAME_SCOPE)

      await expect(client.signInWithGoogle()).resolves.toMatchObject({ uid: 'guest-uid' })
      expect(firebaseAuthMock.auth.linkWithPopup).toHaveBeenCalledWith(guestUser, expect.anything(), firebaseAuthMock.auth.browserPopupRedirectResolver)
      expect(firebaseAuthMock.auth.signInWithCredential).toHaveBeenCalledWith(expect.anything(), { kind: 'from-result' })
      expect(firebaseAuthMock.auth.signInWithPopup).not.toHaveBeenCalled()
      expect(guestMock.captureGuestForSignIn).toHaveBeenCalledWith(expect.objectContaining({ user: guestUser }))
    })

    it('signs in to the existing Google account when the credential is already in use, and marks the guest for a merge', async () => {
      reset()
      firebaseAuthMock.auth.linkWithPopup.mockRejectedValueOnce(Object.assign(new Error('in use'), { code: 'auth/credential-already-in-use' }))
      firebaseAuthMock.auth.signInWithCredential.mockResolvedValueOnce({ user: googleUser('existing-uid') })
      const client = await createFirebaseAuthClient(COMPLETE_ENV, DESKTOP_GAME_SCOPE)

      await expect(client.signInWithGoogle()).resolves.toMatchObject({ uid: 'existing-uid' })
      expect(firebaseAuthMock.auth.signInWithCredential).toHaveBeenCalledWith(expect.anything(), { kind: 'from-error' })
      expect(firebaseAuthMock.auth.signInWithPopup).not.toHaveBeenCalled()
      expect(guestMock.captureGuestForSignIn).toHaveBeenCalledOnce()
    })

    it('falls back to redirect when the link popup is blocked (the guest records move after the redirect)', async () => {
      reset()
      firebaseAuthMock.auth.linkWithPopup.mockRejectedValueOnce(Object.assign(new Error('blocked'), { code: 'auth/popup-blocked' }))
      const client = await createFirebaseAuthClient(COMPLETE_ENV, DESKTOP_GAME_SCOPE)

      await expect(client.signInWithGoogle()).resolves.toBeNull()
      expect(firebaseAuthMock.auth.signInWithRedirect).toHaveBeenCalledOnce()
      expect(guestMock.captureGuestForSignIn).not.toHaveBeenCalled()
    })

    it('uses the plain popup when there is no guest on this device', async () => {
      reset()
      guestMock.peekGuestSession.mockResolvedValue(null)
      firebaseAuthMock.auth.signInWithPopup.mockResolvedValueOnce({ user: googleUser('plain-uid') })
      const client = await createFirebaseAuthClient(COMPLETE_ENV, DESKTOP_GAME_SCOPE)

      await expect(client.signInWithGoogle()).resolves.toMatchObject({ uid: 'plain-uid' })
      expect(firebaseAuthMock.auth.linkWithPopup).not.toHaveBeenCalled()
      expect(guestMock.captureGuestForSignIn).not.toHaveBeenCalled()
    })

    it('links the native credential to the guest inside the app shell', async () => {
      reset()
      firebaseAuthMock.auth.linkWithCredential.mockResolvedValueOnce({ user: guestUser })
      firebaseAuthMock.auth.signInWithCredential.mockResolvedValueOnce({ user: googleUser('guest-uid') })
      nativeAuthMock.signInWithGoogle.mockReset().mockResolvedValueOnce({ credential: { idToken: 'id', accessToken: 'at' } })
      const client = await createFirebaseAuthClient(COMPLETE_ENV, {
        Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true },
        location: { pathname: '/game', protocol: 'http:', href: 'http://localhost/game' },
      })

      await expect(client.signInWithGoogle()).resolves.toMatchObject({ uid: 'guest-uid' })
      expect(firebaseAuthMock.auth.linkWithCredential).toHaveBeenCalledWith(guestUser, expect.anything())
      expect(firebaseAuthMock.auth.signInWithCredential).toHaveBeenCalledOnce()
      expect(guestMock.captureGuestForSignIn).toHaveBeenCalledOnce()
    })

    it('reports a finished redirect sign-in so the store can move the guest records', async () => {
      reset()
      firebaseAuthMock.auth.getRedirectResult.mockResolvedValueOnce({ user: googleUser('redirect-uid') })
      const client = await createFirebaseAuthClient(COMPLETE_ENV, DESKTOP_GAME_SCOPE)
      expect(client.redirectSignInUser).toMatchObject({ uid: 'redirect-uid' })
      expect(guestMock.peekGuestSession).not.toHaveBeenCalled()
    })
  })
})
