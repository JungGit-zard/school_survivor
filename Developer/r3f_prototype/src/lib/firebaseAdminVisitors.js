import { resolveFirebaseAppForRoute } from './firebaseAuth.js'
import { getAuthProviderIds, isProjectMaster } from './projectAdmin.js'
import { getRankingUser, getGuestRankingClient } from './guestRankingIdentity.js'

export const ADMIN_VISITORS_PATH = 'adminVisitors'
// All-time global board: every finished run lands here (0-point runs included). Public read.
export const ALL_TIME_GLOBAL_RANKING_PATH = 'rankingService/v1/public/all-time/global/allTime/all-time/entries'
// Cloudflare Pages worker (public/_worker.js) answers { internal } by comparing the caller's IP
// with a secret list at the edge. The IP itself never reaches the client or the database.
export const VISIT_ORIGIN_URL = '/__/visit-origin'
const VISIT_ORIGIN_TIMEOUT_MS = 1500
let testClient = null
let clientPromise = null
let internalVisitorPromise = null
const deletingUids = new Set()
const inflightVisits = new Map()
// Per-uid tail of the visit queue. Concurrent RTDB transactions on one path are
// applied locally in sequence, so a second one sees the first's unresolved
// serverTimestamp placeholder for firstVisitedAt, re-stamps it, and the rules
// (firstVisitedAt is immutable once written) reject it with permission_denied.
const visitChains = new Map()
export function resumeAdminVisitorRecording(user) { if (user?.uid) deletingUids.delete(user.uid) }
let recordedGuestClient = null

export function _setFirebaseAdminVisitorsClientForTests(client) {
  deletingUids.clear()
  inflightVisits.clear()
  visitChains.clear()
  testClient = client
  clientPromise = null
  internalVisitorPromise = null
  recordedGuestClient = null
}

async function getClient(user) {
  if (testClient) return testClient
  if (user?.isAnonymous) return getGuestRankingClient()
  if (!clientPromise) clientPromise = (async () => {
    const [apps, mod] = await Promise.all([import('firebase/app'), import('firebase/database')])
    const env = import.meta.env ?? {}
    const app = resolveFirebaseAppForRoute(apps, env)
    return { db: mod.getDatabase(app, env.VITE_FIREBASE_DATABASE_URL), mod }
  })().catch((error) => { clientPromise = null; throw error })
  return clientPromise
}

// "Ours" = dev build, an automated browser, or the edge says the IP is on our test list.
// Never rejects; any failure, timeout or odd answer means "not internal".
async function lookupInternalVisitor() {
  if (import.meta.env?.DEV) return true
  if (globalThis.navigator?.webdriver === true) return true
  if (typeof fetch !== 'function') return false
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  let timer
  try {
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => { controller?.abort(); resolve(false) }, VISIT_ORIGIN_TIMEOUT_MS)
    })
    const lookup = fetch(VISIT_ORIGIN_URL, { cache: 'no-store', credentials: 'omit', signal: controller?.signal })
      .then(async (response) => response.ok && (await response.json())?.internal === true)
      .catch(() => false)
    return (await Promise.race([lookup, timeout])) === true
  } catch { return false }
  finally { clearTimeout(timer) }
}

// Resolved once per page load.
function isInternalVisitor() {
  if (!internalVisitorPromise) internalVisitorPromise = lookupInternalVisitor().catch(() => false)
  return internalVisitorPromise
}

// Called only for an actual visit/auth-state event. No login metadata or job
// execution time is interpreted as historical gameplay or a historical visit.
// options.enteredStage === true marks the visit as a stage entry (gameplay screen).
export async function recordAdminVisitor(user = null, options = {}) {
  if (deletingUids.has(user?.uid)) return { uid: user.uid, recorded: false, deleting: true }
  const identity = await getRankingUser(user)
  if (deletingUids.has(identity?.uid)) return { uid: identity.uid, recorded: false, deleting: true }
  const uid = identity?.uid
  const operation = (visitChains.get(uid) ?? Promise.resolve()).catch(() => {}).then(() => (
    deletingUids.has(uid) ? { uid, recorded: false, deleting: true } : recordIdentityVisit(identity, options)
  ))
  visitChains.set(uid, operation)
  void operation.catch(() => {}).finally(() => { if (visitChains.get(uid) === operation) visitChains.delete(uid) })
  const pending = inflightVisits.get(identity?.uid) ?? new Set()
  pending.add(operation)
  inflightVisits.set(identity?.uid, pending)
  try { return await operation }
  finally { pending.delete(operation); if (!pending.size) inflightVisits.delete(identity?.uid) }
}

async function recordIdentityVisit(identity, { nickname, enteredStage } = {}) {
  if (!identity?.uid || !/^[A-Za-z0-9_-]+$/.test(identity.uid)) throw new Error('방문자 인증을 확인할 수 없습니다.')
  const authType = identity.isAnonymous ? 'anonymous' : getAuthProviderIds(identity).includes('google.com') ? 'google.com' : 'unknown'
  const email = authType === 'google.com' && typeof identity.email === 'string' ? identity.email : null
  if (authType === 'google.com' && (!email || identity.emailVerified !== true)) throw new Error('인증된 Google 이메일이 필요합니다.')
  const name = typeof nickname === 'string' && nickname.trim() ? nickname.trim() : identity.displayName?.trim() || '생존자'
  const [{ db, mod }, internal] = await Promise.all([getClient(identity), isInternalVisitor()])
  if (deletingUids.has(identity.uid)) return { uid: identity.uid, recorded: false, deleting: true }
  if (identity.isAnonymous) recordedGuestClient = { uid: identity.uid, db, mod }
  const result = await mod.runTransaction(mod.ref(db, `${ADMIN_VISITORS_PATH}/${identity.uid}`), (current) => ({
    ...(current?.provenance ? { provenance: current.provenance } : {}),
    ...(typeof current?.importedAt === 'number' ? { importedAt: current.importedAt } : {}),
    ...(typeof current?.historicalLastPlayedAt === 'number' ? { historicalLastPlayedAt: current.historicalLastPlayedAt } : {}),
    ...(typeof current?.linkedGoogleEmail === 'string' ? { linkedGoogleEmail: current.linkedGoogleEmail } : {}),
    uid: identity.uid,
    nickname: name.slice(0, 40),
    authType,
    ...(email ? { email } : {}),
    firstVisitedAt: typeof current?.firstVisitedAt === 'number' && current.firstVisitedAt > 0 ? current.firstVisitedAt : mod.serverTimestamp(),
    lastVisitedAt: mod.serverTimestamp(),
    ...(enteredStage === true
      ? { lastStageEnteredAt: mod.serverTimestamp() }
      : typeof current?.lastStageEnteredAt === 'number' ? { lastStageEnteredAt: current.lastStageEnteredAt } : {}),
    // Sticky: once marked ours it stays ours; never written as false.
    ...(internal === true || current?.internal === true ? { internal: true } : {}),
  }), { applyLocally: false })
  if (!result.committed) throw new Error('접속 기록이 서버에 저장되지 않았습니다.')
  return { uid: identity.uid, recorded: true }
}

// uid → last ranking play time (lastPlayedAt, else submittedAt). Empty map on any failure.
async function readRankingPlayedAt(mod, db) {
  const playedAt = new Map()
  try {
    const snapshot = await mod.get(mod.ref(db, ALL_TIME_GLOBAL_RANKING_PATH))
    const entries = snapshot?.exists?.() ? snapshot.val() : null
    for (const [uid, entry] of Object.entries(entries ?? {})) {
      const at = typeof entry?.lastPlayedAt === 'number' ? entry.lastPlayedAt : entry?.submittedAt
      if (typeof at === 'number' && Number.isFinite(at) && at > 0) playedAt.set(uid, at)
    }
  } catch { /* the visitor list still loads without ranking times */ }
  return playedAt
}

export async function fetchAdminVisitors(user) {
  if (!isProjectMaster(user)) throw new Error('최고관리자만 접속자 명부를 조회할 수 있습니다.')
  const { db, mod } = await getClient(user)
  const [snapshot, rankingPlayedAt] = await Promise.all([
    mod.get(mod.ref(db, ADMIN_VISITORS_PATH)),
    readRankingPlayedAt(mod, db),
  ])
  if (!snapshot.exists()) return []
  return Object.entries(snapshot.val()).map(([uid, value]) => ({
    ...value,
    uid,
    ...(rankingPlayedAt.has(uid) ? { rankingPlayedAt: rankingPlayedAt.get(uid) } : {}),
  })).sort((a, b) => (Number(b.lastVisitedAt) || 0) - (Number(a.lastVisitedAt) || 0))
}

// Master-only manual mark for rows the IP check can never catch (rows older than the check,
// our phones on mobile data). true → internal:true; anything else → removes the child.
// Touches nothing else on the row.
export async function setAdminVisitorInternal(user, uid, internal) {
  if (!isProjectMaster(user)) throw new Error('최고관리자만 내부 테스트 표시를 바꿀 수 있습니다.')
  if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]+$/.test(uid)) throw new Error('대상 접속자 식별자가 올바르지 않습니다.')
  const { db, mod } = await getClient(user)
  const target = mod.ref(db, `${ADMIN_VISITORS_PATH}/${uid}/internal`)
  if (internal === true) await mod.set(target, true)
  else await mod.remove(target)
}

export async function deleteAdminVisitor(user) {
  if (!user?.uid || !/^[A-Za-z0-9_-]+$/.test(user.uid)) throw new Error('삭제할 본인 인증 계정이 필요합니다.')
  deletingUids.add(user.uid)
  try {
    await Promise.allSettled([...(inflightVisits.get(user.uid) ?? [])])
    // Reuse an existing identity; deletion never creates an anonymous account.
    const client = testClient ?? (user.isAnonymous
      ? recordedGuestClient?.uid === user.uid ? recordedGuestClient : null
      : await getClient(user))
    if (!client) throw new Error('현재 게스트 인증을 확인할 수 없습니다.')
    await client.mod.remove(client.mod.ref(client.db, `${ADMIN_VISITORS_PATH}/${user.uid}`))
  } catch (error) { resumeAdminVisitorRecording(user); throw error }
}
