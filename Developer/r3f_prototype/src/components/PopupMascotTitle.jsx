import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import './PopupMascotTitle.css'

const HANG_CLASS = 'popup-mascot-title--hang'
// 서버 렌더(정적 마크업 테스트)에서는 측정할 화면이 없으니 경고 없는 useEffect로 둔다.
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

// 팝업 제목 첫 글자 왼쪽에 붙는 둥근 마스코트 얼굴(Terry 12-05 "팝업이 못생겼다").
// 이미지는 src/assets/ui/mascots/{이름}.webp. import.meta.glob이라 파일이 아직 없어도
// 빌드가 깨지지 않고, 없으면 같은 자리에 색 원만 남는다(제목 위치가 흔들리지 않게).
const MASCOT_FILES = import.meta.glob('../assets/ui/mascots/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
})

export const MASCOT_IDS = ['rosari', 'nikuo', 'zombie_student', 'zombie_teacher', 'zombie_matilda']

export function getMascotSrc(mascot) {
  return MASCOT_FILES[`../assets/ui/mascots/${mascot}.webp`] ?? null
}

// 팝업별 마스코트 — 이 표 한 곳에서만 고른다.
//   로자리: 기본·긍정·옷장·설정 / 니쿠오: 슬테라·상점·자판기
//   좀비학생: 게임오버·위험·경고 / 좀비선생: 퀘스트·미션·업데이트·학교
//   마틸다: 보스·탈출 압박
export const POPUP_MASCOTS = {
  levelUp: 'rosari',
  pause: 'rosari',
  escapeSuccess: 'rosari',
  gameOver: 'zombie_student',
  exitConfirm: 'zombie_student',
  questBag: 'zombie_teacher',
  vending: 'nikuo',
  stageShop: 'nikuo',
  coinShop: 'nikuo',
  weaponModal: 'nikuo',
  abilityModal: 'rosari',
  settings: 'rosari',
  consent: 'rosari',
  musicRoom: 'rosari',
  roomRadio: 'rosari',
  roomRecord: 'rosari',
  roomRibbon: 'rosari',
  roomWardrobe: 'rosari',
  outfitTable: 'rosari',
  roomSignIn: 'rosari',
  titleCheat: 'rosari',
  missions: 'zombie_teacher',
  missionGuestLock: 'zombie_teacher',
  updateNotes: 'zombie_teacher',
  stageRanking: 'zombie_matilda',
  userRanking: 'zombie_matilda',
  zombieBoard: 'zombie_student',
}

// 마스코트는 보통 글자 앞에 자리를 차지하고 선다. 그런데 마스코트 때문에 제목 줄 수가 늘면
// (아이콘 없이는 한 줄인데 아이콘을 넣으면 꺾이면) 자리를 차지하지 않고 첫 글자 왼쪽 여백에
// 매달린다(hang). 그러면 글자 폭·줄바꿈·중앙 위치가 마스코트 넣기 전과 똑같다.
function countLines(el) {
  return el.getClientRects().length
}

export default function PopupMascotTitle({ popup, mascot, children }) {
  const id = mascot ?? POPUP_MASCOTS[popup] ?? 'rosari'
  const src = getMascotSrc(id)
  const rootRef = useRef(null)
  const [hang, setHang] = useState(false)

  useIsomorphicLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return undefined
    const measure = () => {
      const icon = root.firstChild
      const text = root.lastChild
      const hadHang = root.classList.contains(HANG_CLASS)
      root.classList.remove(HANG_CLASS)
      const withIcon = countLines(text)
      icon.style.display = 'none'
      const withoutIcon = countLines(text)
      icon.style.display = ''
      if (hadHang) root.classList.add(HANG_CLASS)
      setHang(withIcon > withoutIcon)
    }
    measure()
    // 팝업 제목 폭은 화면 크기(회전·창 크기)에 따라서만 바뀐다.
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [children])

  return (
    <span ref={rootRef} className={`popup-mascot-title${hang ? ` ${HANG_CLASS}` : ''}`} data-popup={popup}>
      <span className={`popup-mascot popup-mascot--${id}`} data-testid="popup-mascot" data-mascot={id} aria-hidden="true">
        {src && <img src={src} alt="" draggable={false} />}
      </span>
      <span className="popup-mascot-title__text">{children}</span>
    </span>
  )
}
