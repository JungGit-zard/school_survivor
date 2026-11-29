// 곰돌이 잠옷(pajama, Terry 2026-11-29 단추 옷): 한 판에 한 번 마틸다 접촉 즉사를 막는다.
// 판정은 useGameStore.killPlayer('matilda') 한 곳. 막으면 store가 triggerPajamaGuard()를 부르고,
// PajamaGuardEffect.jsx가 구독해 하트 방패 + "잠옷이 지켜줬다!" 글자를 1초 띄운다.
// HP 0 사망(damagePlayer)은 막지 않는다.

// 막은 뒤 무적 시간(게임 시간). 이 동안 마틸다 즉사와 일반 피해를 모두 받지 않는다.
export const PAJAMA_GUARD_MS = 1500
export const PAJAMA_GUARD_TEXT_MS = 1000
export const PAJAMA_GUARD_KILL_SOURCE = 'matilda'

const listeners = new Set()

export function triggerPajamaGuard() {
  listeners.forEach((fn) => {
    try { fn() } catch { /* 연출 실패가 판정을 막으면 안 된다. */ }
  })
}

export function subscribePajamaGuard(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
