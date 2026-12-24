import { getFirebaseConfig, isFirebaseAuthConfigured } from './firebaseAuth.js'
import { connectAuthToEmulator } from './firebaseEmulator.js'
import { GUEST_AUTO_NICKNAME_PREFIX, validateNickname } from './userNickname.js'
import { isTestSession } from './testSession.js'

const APP_NAME = 'guest-ranking'
let clientPromise = null
let signInPromise = null
let guestAuth = null
const nicknames = new Map()
const nicknameLoads = new Map()

export function getGuestPersistence(authModule) {
  return [
    authModule.indexedDBLocalPersistence,
    authModule.browserLocalPersistence,
    authModule.inMemoryPersistence,
  ].filter(Boolean)
}

async function createClient() {
  const env = import.meta.env ?? {}
  if (!isFirebaseAuthConfigured(env) || !env.VITE_FIREBASE_DATABASE_URL?.trim()) {
    throw new Error('Firebase guest ranking is not configured.')
  }
  const [apps, authModule, mod] = await Promise.all([
    import('firebase/app'), import('firebase/auth'), import('firebase/database'),
  ])
  const config = getFirebaseConfig(env)
  const persistence = getGuestPersistence(authModule)
  if (persistence.length === 0) throw new Error('Firebase Auth persistence is unavailable.')
  // Existing default clients assume any initialized app means the default exists.
  // Reserve its app only; never initialize or mutate Google/Studio authentication.
  if (!apps.getApps().some((app) => app.name === '[DEFAULT]')) apps.initializeApp(config)
  const app = apps.getApps().find((candidate) => candidate.name === APP_NAME)
    ?? apps.initializeApp(config, APP_NAME)
  // Same-device guest continuity (Terry 2026-10-29): the anonymous user is persisted on this
  // named app only, so one device keeps one guest uid/nickname across reloads. Firebase picks
  // the first available entry (IndexedDB -> localStorage -> memory for private mode/WebView
  // quirks). The storage key is scoped to the 'guest-ranking' app name, so Google sign-in on
  // the [DEFAULT] app never reads or overwrites it.
  const auth = authModule.initializeAuth(app, { persistence })
  if (import.meta.env.DEV) connectAuthToEmulator(authModule, auth, env)
  // Restore the persisted guest before anyone checks currentUser; otherwise a fresh
  // anonymous account would be created on every load.
  if (typeof auth.authStateReady === 'function') await auth.authStateReady()
  guestAuth = auth
  return { auth, authModule, db: mod.getDatabase(app, config.databaseURL), mod }
}

function getClient() {
  if (!clientPromise) {
    clientPromise = createClient().catch((error) => {
      clientPromise = null
      throw error
    })
  }
  return clientPromise
}

export async function getRankingUser(googleUser) {
  if (googleUser) return googleUser
  // 테스트 세션(/test, QA 앱): 익명 로그인은 라이브 Firebase Auth에 계정을 새로 만든다. 게스트 신원을 주지 않는다.
  if (isTestSession()) throw new Error('Guest ranking identity is disabled in the test session.')
  const { auth, authModule } = await getClient()
  if (!auth.currentUser) {
    if (!signInPromise) {
      signInPromise = authModule.signInAnonymously(auth).finally(() => { signInPromise = null })
    }
    await signInPromise
  }
  const user = auth.currentUser
  if (!user?.uid || !user.isAnonymous) throw new Error('Firebase guest ranking identity is unavailable.')
  if (!nicknames.has(user.uid)) {
    if (!nicknameLoads.has(user.uid)) {
      nicknameLoads.set(user.uid, loadNickname(user.uid).finally(() => { nicknameLoads.delete(user.uid) }))
    }
    await nicknameLoads.get(user.uid)
  }
  return { uid: user.uid, isAnonymous: true, displayName: nicknames.get(user.uid) }
}

function nicknamePath(uid) {
  return `rankingService/v1/guestProfiles/${uid}/nickname`
}

async function loadNickname(uid) {
  const { db, mod } = await getClient()
  const ref = mod.ref(db, nicknamePath(uid))
  const snapshot = await mod.get(ref)
  let nickname = snapshot.val()
  if (!snapshot.exists()) {
    nickname = `${GUEST_AUTO_NICKNAME_PREFIX}-${uid.slice(-6)}`
    await mod.set(ref, nickname)
  } else if (!validateNickname(nickname).ok) {
    throw new Error('Firebase guest nickname is invalid.')
  }
  nicknames.set(uid, nickname)
}

export function getGuestRankingNickname() {
  return nicknames.get(guestAuth?.currentUser?.uid) ?? ''
}

export function getGuestRankingNicknameForUid(uid) {
  return nicknames.get(uid) ?? ''
}

export async function saveGuestRankingNickname(value) {
  const result = validateNickname(value)
  if (!result.ok) return result
  try {
    const user = await getRankingUser(null)
    const { db, mod } = await getClient()
    await mod.set(mod.ref(db, nicknamePath(user.uid)), result.nickname)
    nicknames.set(user.uid, result.nickname)
    // 여기부터 닉네임은 저장됐다. 랭킹 표시명 갱신만 실패하면 reason 'rankingRename'으로 알린다.
    const { renameRankingEntriesForUser } = await import('./firebaseRanking.js')
    const renamed = await renameRankingEntriesForUser(user, result.nickname).catch(() => ({ failed: ['error'] }))
    if (renamed?.failed?.length || renamed?.reason) {
      return { ok: false, nickname: result.nickname, error: '', reason: 'rankingRename' }
    }
    return result
  } catch {
    return { ok: false, nickname: getGuestRankingNickname(), error: '', reason: 'saveFailed' }
  }
}

// 게스트 → Google 로그인 직전: 이 기기에 이미 저장된 게스트(익명) 세션만 돌려준다.
// 새 익명 계정을 만들지 않고, 네트워크도 타지 않는다(팝업이 사용자 탭 직후에 열려야 한다).
// 닉네임은 이번 접속에서 이미 읽어 둔 값만 담는다 — 없으면 전환 단계에서 readGuestNickname으로 읽는다.
export async function peekGuestSession() {
  // 테스트 세션: 게스트 계정을 열지도, Google에 연결(수정)하지도 않는다.
  if (isTestSession()) return null
  let client
  try {
    client = await getClient()
  } catch {
    return null
  }
  const user = client.auth.currentUser
  if (!user?.uid || !user.isAnonymous) return null
  return { user, auth: client.auth, authModule: client.authModule, nickname: nicknames.get(user.uid) ?? '' }
}

// 저장된 게스트 닉네임을 읽기만 한다(없으면 ''). 자동 닉네임을 새로 만들지 않는다.
export async function readGuestNickname(uid) {
  if (nicknames.has(uid)) return nicknames.get(uid)
  const { db, mod } = await getClient()
  const snapshot = await mod.get(mod.ref(db, nicknamePath(uid)))
  const nickname = snapshot.exists() ? snapshot.val() : ''
  return validateNickname(nickname).ok ? nickname : ''
}

// 게스트 기록을 Google 계정으로 넘긴 뒤 이 기기의 게스트 세션을 닫는다. 다음 게스트 플레이는
// 새 익명 uid와 새 자동 닉네임으로 시작한다(넘긴 기록이 옛 게스트 이름으로 다시 쌓이지 않게).
// removeProfile: 기록을 다른 uid로 옮긴 경우(이미 있던 계정)에만 옛 게스트 닉네임 노드를 지운다.
// 같은 uid로 연결된 경우 그 노드는 이제 계정의 랭킹용 닉네임이라 지우지 않는다.
export async function endGuestSession({ removeProfile = false } = {}) {
  if (!clientPromise) return
  const { auth, authModule, db, mod } = await getClient()
  const uid = auth.currentUser?.uid
  if (removeProfile && uid && auth.currentUser?.isAnonymous) {
    await Promise.resolve().then(() => mod.remove(mod.ref(db, `rankingService/v1/guestProfiles/${uid}`))).catch(() => {})
  }
  await authModule.signOut(auth)
  if (uid) nicknames.delete(uid)
}

export async function getGuestRankingClient() {
  await getRankingUser(null)
  const { db, mod } = await getClient()
  return { db, mod }
}
