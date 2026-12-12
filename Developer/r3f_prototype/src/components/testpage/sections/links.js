// 바깥 페이지 링크(P4) + 시즌 타이틀 링크. 링크는 전체 새로고침으로 나간다 — 테스트 세션이 끝나고 그 페이지는
// 실제 게임·홈페이지다(거기서 하는 일은 진짜로 저장되거나 올라간다). 타이틀 화면은 여기서 바꾸지 않고 보러 가기만 한다.
import { LOCALE_OPTIONS } from '../../../lib/i18n.js'
import { getMediaSiteComicsUrl } from '../../../lib/mediaSite.js'

const S = 'links'

const link = (id, group, ko, href, section = S) => ({ id, section, group, ko, kind: 'link', badge: '링크', href })

// 레이서 코스 — 게임이 임베드하는 두 코스(SlteraRunOverlay SLTERA_RUN_SRC, NikuoCut STAGE7_RIDE_RACER_SRC).
// 단독 페이지라 embed=1 없이 연다. links.coverage(p4Coverage.test.js)가 두 상수와 맞춰 본다.
export const RACER_COURSES = Object.freeze([
  ['gym-to-cafeteria', '체육관 → 급식실 (슬테라)'],
  ['schoolyard-to-village', '운동장 → 마을 (바이크)'],
])

const GAME = '게임 (실제 게임으로 나감)'
const HOME = '홈페이지 · 만화'
const TOOLS = '도구 페이지'

export default [
  link('l-title', GAME, '타이틀 화면', '/'),
  link('se-title-xmas', '시즌 타이틀 (실제 게임으로 나감)', '크리스마스 밤 타이틀 (~12-25)', '/', 'seasonal'),
  link('se-title-snow', '시즌 타이틀 (실제 게임으로 나감)', '타이틀 눈 (~02-20)', '/', 'seasonal'),

  link('l-landing:home', HOME, '홈페이지', '/landing'),
  link('l-landing:inquiry', HOME, '홈페이지 문의 (실제 글이 올라감)', '/landing#inquiry'),
  ...LOCALE_OPTIONS.filter(({ id }) => id !== 'ko').map(({ id, label }) => link(`l-landing:${id}`, HOME, `홈페이지 ${label} (?lang=${id})`, `/landing?lang=${id}`)),
  ...LOCALE_OPTIONS.map(({ id, label }) => link(`l-comics:${id}`, HOME, `만화 (미디어 사이트, ${label})`, getMediaSiteComicsUrl(id))),

  link('l-studio', TOOLS, '그래픽 스튜디오 (보기만 — 값을 바꾸면 실제 데이터가 바뀜)', '/graphics-studio'),
  link('l-admin', TOOLS, '관리자 페이지', '/admin'),
  ...RACER_COURSES.map(([course, ko]) => link(`l-racer:${course}`, TOOLS, `레이서 단독 페이지: ${ko}`, `/minigame/sltera-run/?course=${course}`)),
]
