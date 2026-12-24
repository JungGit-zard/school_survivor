// @vitest-environment node
// 개발 전용 로그인 시험 스위치: 운영 빌드에는 코드가 한 줄도 없어야 하고, 켠 채로는 실제 프로젝트에 닿을 수 없어야 한다.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { build } from 'vite'
import path from 'node:path'
import { createFirebaseAuthClient, getFirebaseConfig } from './firebaseAuth.js'

const EMULATOR_ENV = {
  VITE_FIREBASE_API_KEY: 'demo',
  VITE_FIREBASE_AUTH_DOMAIN: 'localhost',
  VITE_FIREBASE_PROJECT_ID: 'demo-ezs',
  VITE_FIREBASE_APP_ID: 'demo',
  VITE_FIREBASE_DATABASE_URL: 'http://localhost:25390?ns=demo-ezs-default-rtdb',
  VITE_FIREBASE_EMULATOR: 'http://localhost:15390',
}

const sdk = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'u1' } },
  connectAuthEmulator: vi.fn(),
  signInWithCredential: vi.fn(async (_auth, credential) => ({ user: { uid: JSON.parse(credential.idToken).sub } })),
  signInWithPopup: vi.fn(),
  getRedirectResult: vi.fn(async () => null),
  linkWithPopup: vi.fn(),
  reauthenticateWithPopup: vi.fn(),
  reauthenticateWithCredential: vi.fn(async () => {}),
}))
vi.mock('firebase/app', () => ({ initializeApp: vi.fn(() => ({})), getApp: vi.fn(() => ({})), getApps: () => [] }))
vi.mock('firebase/auth', () => ({
  ...sdk,
  indexedDBLocalPersistence: {}, inMemoryPersistence: {}, browserPopupRedirectResolver: {},
  initializeAuth: () => sdk.auth,
  GoogleAuthProvider: class {
    static credential(idToken) { return { idToken } }
    setCustomParameters() {}
  },
}))
vi.mock('./guestRankingIdentity.js', () => ({ peekGuestSession: async () => null }))

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks() })

// 실제 Vite 빌드를 스위치를 켠 채로 돌린다. SDK는 밖에 두고 우리 코드만 본다.
async function buildSignInCode(nodeEnv) {
  vi.stubEnv('NODE_ENV', nodeEnv)
  vi.stubEnv('VITE_FIREBASE_EMULATOR', EMULATOR_ENV.VITE_FIREBASE_EMULATOR)
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    mode: nodeEnv,
    build: {
      write: false,
      rollupOptions: {
        input: ['firebaseAuth.js', 'guestRankingIdentity.js'].map(file => path.resolve('src/lib', file)),
        preserveEntrySignatures: 'strict',
        external: [/^firebase\//, /^@capacitor/],
      },
    },
  })
  return output.output.map(chunk => chunk.code ?? '').join('\n')
}

describe('Firebase emulator switch (development only)', () => {
  it('is dead code in a production build, and present in a development build', async () => {
    const markers = ['connectAuthEmulator', 'reauthenticateWithCredential', 'testUser', 'emulator switch is on']
    const production = await buildSignInCode('production')
    expect(production).toContain('signInWithPopup')
    for (const marker of markers) expect(production).not.toContain(marker)
    const development = await buildSignInCode('development')
    for (const marker of markers) expect(development).toContain(marker)
  }, 60_000)

  it('refuses any address outside this PC while it is on', () => {
    expect(getFirebaseConfig(EMULATOR_ENV).databaseURL).toBe(EMULATOR_ENV.VITE_FIREBASE_DATABASE_URL)
    for (const databaseURL of ['https://live-project.firebasedatabase.app', 'http://localhost.example.com:80', undefined]) {
      expect(() => getFirebaseConfig({ ...EMULATOR_ENV, VITE_FIREBASE_DATABASE_URL: databaseURL })).toThrow(/VITE_FIREBASE_DATABASE_URL/)
    }
    expect(() => getFirebaseConfig({ ...EMULATOR_ENV, VITE_FIREBASE_EMULATOR: 'https://identitytoolkit.googleapis.com' })).toThrow(/VITE_FIREBASE_EMULATOR/)
  })

  it('signs in the made-up person named in the address without any Google popup', async () => {
    const page = { location: new URL('http://localhost:5390/?testUser=anna') }
    const client = await createFirebaseAuthClient(EMULATOR_ENV, page)
    expect(sdk.connectAuthEmulator).toHaveBeenCalledWith(sdk.auth, 'http://localhost:15390', { disableWarnings: true })
    await expect(client.signInWithGoogle()).resolves.toMatchObject({ uid: 'anna' })
    await client.reauthenticateWithGoogle()
    expect(sdk.reauthenticateWithCredential).toHaveBeenCalledOnce()
    for (const popup of [sdk.signInWithPopup, sdk.linkWithPopup, sdk.reauthenticateWithPopup]) expect(popup).not.toHaveBeenCalled()
  })

  it('does nothing when it is off', async () => {
    await createFirebaseAuthClient({ ...EMULATOR_ENV, VITE_FIREBASE_EMULATOR: '', VITE_FIREBASE_DATABASE_URL: 'https://any.example' }, { location: new URL('http://localhost:5390/') })
    expect(sdk.connectAuthEmulator).not.toHaveBeenCalled()
  })
})
