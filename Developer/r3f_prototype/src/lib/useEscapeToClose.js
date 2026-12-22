// PC Escape = 닫기/돌아가기. 2026-12-22 UI 디버깅: 음악실·설정·업데이트 노트·퀘스트 가방·일시정지는 Escape로 닫히는데
// 무기 도감·코인상점·미션 센터·랭킹은 Escape를 무시했다. 화면마다 따로 쓰던 keydown 처리를 이 한 곳에 모은다.
// 이미 다른 창이 처리한 Escape(defaultPrevented)와 길게 누른 반복 입력은 무시한다.
import { useEffect, useRef } from 'react'

export function useEscapeToClose(onClose, enabled = true) {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined
    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || event.repeat || event.defaultPrevented) return
      if (typeof onCloseRef.current !== 'function') return
      event.preventDefault()
      onCloseRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [enabled])
}
