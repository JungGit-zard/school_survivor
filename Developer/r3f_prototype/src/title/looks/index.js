// 타이틀 모습(look) 목록 — Terry 12-23 "타이틀은 다 나오게 해", "랜덤으로 나오게 해 다 넣어놓고!".
// 모습 하나 = 파일 하나. 새 모습은 파일을 만들고 아래 목록에 한 줄을 더하면 무작위 뽑기와 테스트에 함께 들어간다.
// 누가 나오는지·움직임·외곽선·니쿠오·버튼은 TitleScene3D·TitleBackdrop·TitleScreen에 한 벌만 있고,
// 모습은 카메라, 빛, 각자의 자리와 크기, 무대(3D)와 하늘(SVG), 화면 옷(chrome)만 정한다.
import { isChristmasNightTitle } from '../../lib/christmasSeason.js'
import { isTitleSnowActive } from '../../lib/seasonalSnow.js'
import { classicLook } from './classic.jsx'
import { escapeLook } from './escape.jsx'
import { posterLook } from './poster.jsx'

export const TITLE_LOOKS = Object.freeze([classicLook, escapeLook, posterLook])
export const DEFAULT_TITLE_LOOK = classicLook // 홈페이지 첫 화면·Studio 미리보기

let lastLookId = null // 이번 접속 메모리에만 둔다(localStorage·sessionStorage 금지)
export function rememberTitleLook(id) {
  lastLookId = id
}

// 타이틀이 열릴 때마다 하나를 고른다. 직전 모습은 빼므로 같은 모습이 연달아 나오지 않는다. pinned = DEV ?qaTitle=.
export function pickTitleLook({ pinned = null, last = lastLookId, random = Math.random } = {}) {
  const fixed = TITLE_LOOKS.find((look) => look.id === pinned)
  if (fixed) return fixed
  const others = TITLE_LOOKS.filter((look) => look.id !== last)
  const pool = others.length ? others : TITLE_LOOKS
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
}

// 마운트 때 한 번 읽는 계절. 트리·눈사람·전구·썰매는 christmas, 눈은 snow, 밤 그림은 night만 본다.
export function readTitleSeason(look) {
  const christmas = isChristmasNightTitle()
  return { christmas, snow: isTitleSnowActive(), night: look.alwaysNight || christmas }
}
