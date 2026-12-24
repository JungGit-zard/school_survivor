// 이 PC 안에서 로그인 상태로 시험하기 위한 개발 전용 스위치 (켜는 법: W:/ezs-work/tools/login_game.md).
// VITE_FIREBASE_EMULATOR = Firebase Auth 에뮬레이터 주소. 비어 있으면 아무 일도 하지 않는다.
// 부르는 곳은 전부 `import.meta.env.DEV` 뒤에 있어 운영 빌드에는 들어가지 않는다 (firebaseEmulator.test.js).

// 스위치를 켠 채 실제 프로젝트 주소가 하나라도 섞이면 앱을 만들기 전에 멈춘다.
export function assertEmulatorIsLocal(env) {
  if (!env.VITE_FIREBASE_EMULATOR) return
  for (const key of ['VITE_FIREBASE_EMULATOR', 'VITE_FIREBASE_DATABASE_URL']) {
    if (!/^http:\/\/localhost:\d+/.test(env[key] ?? '')) throw new Error(`${key} must be a http://localhost address while the Firebase emulator switch is on.`)
  }
}

// initializeAuth 바로 다음, 첫 요청 전에 부른다. 같은 주소로 다시 부르면 SDK가 그냥 지나간다.
export function connectAuthToEmulator(authModule, auth, env) {
  if (env.VITE_FIREBASE_EMULATOR) authModule.connectAuthEmulator(auth, env.VITE_FIREBASE_EMULATOR, { disableWarnings: true })
}

// 지어낸 사람의 Google 로그인 — 팝업이 없다. 누구인지는 주소의 ?testUser=이름 으로 정한다(없으면 tester).
// 서명 없는 토큰이라 에뮬레이터만 받아 주고 실제 Firebase는 거절한다.
export function createTestGoogleCredential(authModule, globalScope) {
  const name = new URLSearchParams(globalScope.location?.search).get('testUser') || 'tester'
  return authModule.GoogleAuthProvider.credential(JSON.stringify({ sub: name, email: `${name}@example.com`, email_verified: true, name }))
}
