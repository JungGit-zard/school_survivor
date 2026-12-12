// 테스트 페이지 버튼 목록(2026-12-12). 버튼은 그냥 데이터다 — 섹션 파일마다 배열을 내보내고 여기서 합친다.
// 어느 파일이든 button.section으로 아무 제목 아래에나 버튼을 넣을 수 있다.
//
// 버튼 모양:
// { id: '<itemId>' | '<itemId>:<catalogKey>', section, group?, ko, kind: 'run'|'action'|'view'|'link'|'note',
//   badge?: '초안'|'미공개'|'보기 전용'|'링크'|'준비중'|'불가'|'판 안에서',   ('미공개' = 만들어졌지만 플레이어에게는 꺼진 구간)
//   run?:   { stageId, ...startTestRun 옵션 }            kind 'run' — qaTestActions.startTestRun(stageId, opts)
//   start?: (actions) => boolean                         kind 'run' — run 대신 직접 시작(예: 버스 판). true면 판 화면으로
//   then?:  (actions) => void                            kind 'run' — 시작 직후
//   inRun?: true, action?: (ctx) => void                 판 안 테스트 패널 버튼(QaRunPanel). inRun 없는 action은 목록에서 바로 동작
//   view?:  () => import('...'), props?                  kind 'view' — 기본 내보내기 컴포넌트를 띄운다(닫기 = 목록)
//   resultTarget?: 'coinShop'|'ranking'|'missionCenter'|'weaponEncyclopedia'|'rosariRoom'
//                                                       결과창 버튼이 이 view 버튼을 연다(없으면 목록으로)
//   href?                                               kind 'link' — location.assign(전체 새로고침, 테스트 세션 끝)
//   reason?                                             「준비중」「불가」·note 버튼을 누르면 보이는 한 줄 설명 }
// ctx(action 인자) = { actions, toast(text), info(title, text), quitToList(), openView(button) }
import playOrder from './playOrder.js'
import foundation from './foundation.js'
import stages from './stages.js'
import enemies from './enemies.js'
import seasonal from './seasonal.js'
import bosses from './bosses.js'
import places from './places.js'
import weapons from './weapons.js'
import room from './room.js'
import runUi from './runUi.js'
import cuts from './cuts.js'
import meta from './meta.js'
import links from './links.js'
import visuals from './visuals.js'
import audio from './audio.js'

export const SECTION_ORDER = Object.freeze([
  // 맨 위: 게임을 실제 순서대로 큰 단위(스테이지 · 스테이지 사이 장면/탈것/판)로 지나가는 목록(playOrder.js).
  { id: 'play-order', ko: '플레이 순서 (큰 단위)' },
  { id: 'foundation', ko: '공통 · 테스트 모드' },
  { id: 'stages', ko: '스테이지 · 타임라인 · 위험요소' },
  { id: 'bosses', ko: '보스 · 마틸다' },
  { id: 'enemies', ko: '좀비' },
  { id: 'weapons', ko: '무기 · 레벨업 · 성장' },
  { id: 'run-ui', ko: '판 화면 · 결과' },
  { id: 'shops', ko: '상점 · 자판기 · 노점' },
  { id: 'cuts-rides', ko: '컷신 · 스토리 · 탈것 · 특수 모드' },
  { id: 'seasonal', ko: '시즌 이벤트 (날짜)' },
  { id: 'meta', ko: '로비 · 메타 화면' },
  { id: 'room-outfits', ko: '로자리 방 · 옷 · 모델' },
  { id: 'visuals', ko: '그래픽 뷰어' },
  { id: 'audio', ko: '소리 · 음악' },
  { id: 'links', ko: '바깥 페이지 링크' },
])

export const BUTTON_KINDS = Object.freeze(['run', 'action', 'view', 'link', 'note'])
export const DISABLED_BADGES = Object.freeze(['준비중', '불가'])
const SECTION_IDS = new Set(SECTION_ORDER.map((s) => s.id))

export function isDisabledButton(button) {
  return DISABLED_BADGES.includes(button?.badge)
}

// 잘못된 버튼마다 한 줄. 빈 배열이면 통과(registry.test.js가 확인한다).
export function validateButtons(buttons) {
  const errors = []
  const seen = new Set()
  for (const b of buttons) {
    const id = b?.id
    if (typeof id !== 'string' || !id) { errors.push(`button without id: ${JSON.stringify(b?.ko)}`); continue }
    if (seen.has(id)) errors.push(`${id}: duplicate id`)
    seen.add(id)
    if (typeof b.ko !== 'string' || !b.ko.trim()) errors.push(`${id}: missing ko label`)
    if (!SECTION_IDS.has(b.section)) errors.push(`${id}: unknown section ${b.section}`)
    if (!BUTTON_KINDS.includes(b.kind)) errors.push(`${id}: unknown kind ${b.kind}`)
    if (isDisabledButton(b)) {
      if (typeof b.reason !== 'string' || !b.reason) errors.push(`${id}: ${b.badge} needs a reason`)
      continue
    }
    if (b.inRun && typeof b.action !== 'function') errors.push(`${id}: inRun button needs action`)
    if (b.kind === 'run' && typeof b.start !== 'function' && typeof b.run?.stageId !== 'string') errors.push(`${id}: run needs run.stageId or start`)
    if (b.kind === 'action' && typeof b.action !== 'function') errors.push(`${id}: action needs action()`)
    if (b.kind === 'view' && typeof b.view !== 'function') errors.push(`${id}: view needs view()`)
    if (b.kind === 'link' && typeof b.href !== 'string') errors.push(`${id}: link needs href`)
  }
  return errors
}

export const ALL_BUTTONS = Object.freeze([
  ...playOrder, ...foundation, ...stages, ...enemies, ...seasonal, ...bosses, ...places, ...weapons,
  ...room, ...runUi, ...cuts, ...meta, ...links, ...visuals, ...audio,
])

export function buttonsForSection(sectionId, { inRun = false } = {}) {
  return ALL_BUTTONS.filter((b) => b.section === sectionId && (b.inRun === true) === inRun)
}

export function findResultTargetButton(target) {
  return ALL_BUTTONS.find((b) => b.resultTarget === target && b.kind === 'view' && !isDisabledButton(b)) ?? null
}

// 검색: 한국어 이름 또는 id 일부.
export function searchButtons(query) {
  const q = String(query ?? '').trim().toLowerCase()
  if (!q) return []
  return ALL_BUTTONS.filter((b) => b.ko.toLowerCase().includes(q) || b.id.toLowerCase().includes(q))
}
