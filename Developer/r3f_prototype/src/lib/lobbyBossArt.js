// scripts/lobby_places/composePlaces.py 가 쓴 파일 — 손으로 고치지 않는다.
// 로비 카드 보스 그림(우리 게임 모델을 자세 잡아 구운 정지 그림). cx = 몸 가운데 x(그림 폭 비율), body = 몸 높이(그림 높이 비율, 들어 올린 소품 제외).
import B01 from '../assets/lobby_places/boss_B01.webp'
import B01s from '../assets/lobby_places/boss_B01_s.webp'
import B02 from '../assets/lobby_places/boss_B02.webp'
import B02s from '../assets/lobby_places/boss_B02_s.webp'
import B03 from '../assets/lobby_places/boss_B03.webp'
import B03s from '../assets/lobby_places/boss_B03_s.webp'
import B04 from '../assets/lobby_places/boss_B04.webp'
import B04s from '../assets/lobby_places/boss_B04_s.webp'
import B10 from '../assets/lobby_places/boss_B10.webp'
import B10s from '../assets/lobby_places/boss_B10_s.webp'
import B05 from '../assets/lobby_places/boss_B05.webp'
import B05s from '../assets/lobby_places/boss_B05_s.webp'
import B11 from '../assets/lobby_places/boss_B11.webp'
import B11s from '../assets/lobby_places/boss_B11_s.webp'
import B12 from '../assets/lobby_places/boss_B12.webp'
import B12s from '../assets/lobby_places/boss_B12_s.webp'

export const LOBBY_BOSS_ART = Object.freeze({
  B01: { url: B01, small: B01s, w: 672, h: 792, cx: 0.5625, body: 0.9122 },
  B02: { url: B02, small: B02s, w: 540, h: 782, cx: 0.5407, body: 0.9239 },
  B03: { url: B03, small: B03s, w: 633, h: 691, cx: 0.5166, body: 1.0455 },
  B04: { url: B04, small: B04s, w: 568, h: 838, cx: 0.6021, body: 0.8621 },
  B10: { url: B10, small: B10s, w: 754, h: 715, cx: 0.5411, body: 1.0104 },
  B05: { url: B05, small: B05s, w: 535, h: 770, cx: 0.5196, body: 0.9383 },
  B11: { url: B11, small: B11s, w: 755, h: 787, cx: 0.4768, body: 0.918 },
  B12: { url: B12, small: B12s, w: 611, h: 759, cx: 0.5057, body: 0.9519 },
})
