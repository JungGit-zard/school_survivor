import stage1 from '../assets/lobby_places/stage1.webp'
import stage2 from '../assets/lobby_places/stage2.webp'
import stage3 from '../assets/lobby_places/stage3.webp'
import stage4 from '../assets/lobby_places/stage4.webp'
import stage5 from '../assets/lobby_places/stage5.webp'
import stage6 from '../assets/lobby_places/stage6.webp'
import stage7 from '../assets/lobby_places/stage7.webp'
import stage8 from '../assets/lobby_places/stage8.webp'
import stage2Locked from '../assets/lobby_places/stage2_locked.webp'
import stage3Locked from '../assets/lobby_places/stage3_locked.webp'
import stage4Locked from '../assets/lobby_places/stage4_locked.webp'
import stage5Locked from '../assets/lobby_places/stage5_locked.webp'
import stage6Locked from '../assets/lobby_places/stage6_locked.webp'
import stage7Locked from '../assets/lobby_places/stage7_locked.webp'
import stage8Locked from '../assets/lobby_places/stage8_locked.webp'

// 로비 카드 뒤 장소 그림(우리 소품을 구운 정지 그림). 만드는 법: scripts/lobby_places (dumpScene.jsx → renderCards.py(Blender) → composePlaces.py).
// color = 그림이 오기 전 바탕색. 잠긴 그림에는 저녁빛과 그 스테이지 보스의 그림자가 함께 구워져 있다.
export const LOBBY_PLACES = Object.freeze({
  stage1: { open: stage1, color: '#e9c27a' },
  stage2: { open: stage2, locked: stage2Locked, color: '#7db4dc' },
  stage3: { open: stage3, locked: stage3Locked, color: '#e88a4a' },
  stage4: { open: stage4, locked: stage4Locked, color: '#9fdcca' },
  stage5: { open: stage5, locked: stage5Locked, color: '#b59be0' },
  stage6: { open: stage6, locked: stage6Locked, color: '#8fc8ea' },
  stage7: { open: stage7, locked: stage7Locked, color: '#f0a473' },
  stage8: { open: stage8, locked: stage8Locked, color: '#8a6fc0' },
})

// 긴 이름(backgroundImage …)으로 나눠 쓴다: 로비는 자주 새로 그려지는데 background 축약형은 해석이 훨씬 느리다.
// 열린 카드는 보스 뒤(발 위치와 같은 자리)에 부드러운 빛을 깔아 인물과 방을 떼어 놓는다.
export function lobbyPlaceBackground(stageId, unlocked = true, hero = false) {
  const place = LOBBY_PLACES[stageId]
  if (!place) return { backgroundColor: '#24554a' }
  const url = `url("${unlocked ? place.open : place.locked ?? place.open}")`
  const glow = `radial-gradient(circle at ${hero ? '30% 46%' : '53% 50%'}, rgba(255,250,214,0.85) 0%, rgba(255,246,200,0.4) 30%, rgba(255,246,200,0) 62%)`
  return {
    backgroundColor: unlocked ? place.color : '#26305c',
    backgroundImage: unlocked ? `${glow}, ${url}` : url,
    backgroundSize: 'cover',
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'center bottom', // 바닥선이 카드 높이와 상관없이 같은 자리에 온다
  }
}
