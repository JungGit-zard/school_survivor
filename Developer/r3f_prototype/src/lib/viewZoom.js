import { create } from 'zustand'

// 플레이 화면 「시점」 버튼(Terry 2026-12-16): 로자리를 크게 보기 켬/끔. 이 탭의 메모리에만 있다 —
// 판·스테이지가 바뀌어도 유지되고, 새로 열면 꺼진 채 시작한다. 저장하지 않으며 판 스냅샷(useGameStore)에도 넣지 않는다.
export const useViewZoom = create((set) => ({
  zoomedIn: false,
  toggle: () => set((s) => ({ zoomedIn: !s.zoomedIn })),
}))
