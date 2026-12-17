import mission from '../assets/lobby_icons/mission.svg'
import play from '../assets/lobby_icons/play.svg'
import shop from '../assets/lobby_icons/shop.svg'
import trophy from '../assets/lobby_icons/trophy.svg'
import weapon from '../assets/lobby_icons/weapon.svg'

// 로비 아이콘(하단 탭·점수 기록·입장). 우리가 그린 SVG — 카드와 같은 굵은 검은 외곽선 + 납작한 색. 4KB 미만이라 번들에 묻어 간다.
const ICONS = { mission, play, shop, trophy, weapon }

export default function LobbyIcon({ name, size = 28 }) {
  return <img src={ICONS[name]} alt="" width={size} height={size} draggable={false} />
}
