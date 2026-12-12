// 공통 · 테스트 모드 버튼(P0). 언어·소리·표시 설정은 이번 페이지 메모리에만 바뀐다(저장 없음).
import { LOCALE_OPTIONS, setLocale } from '../../../lib/i18n.js'
import { applyHitCameraShake, applyReducedEffects, applyScientificNotation } from '../../../lib/titleSettings.js'
import { getScientificNotation } from '../../../lib/numberFormat.js'
import { setMusicVolume, setSfxVolume } from '../../../lib/audioSettings.js'
import { buildPlaytestSummary, formatPlaytestSubmissionMessage } from '../../../lib/playtestLogger.js'
import { formatClockTime } from '../runClock.js'

const S = 'foundation'

function note(id, ko, reason, section = S) {
  return { id, section, group: '테스트 모드 안내', ko, kind: 'note', reason }
}

function inRun(id, ko, action) {
  return { id, section: S, group: '판 안', ko, kind: 'action', inRun: true, action }
}

// 판 안 「스테이지 진입 시간 보기」. 진입 지표(개발 빌드만)가 없어도 테스트 페이지가 잰 판 시계로 지금 판을 보여 준다.
export function formatMetric(metric, clock = null) {
  const lines = []
  if (clock?.running) {
    lines.push(
      `스테이지: ${clock.stageId ?? '?'}  (판 번호 ${clock.gameKey ?? '?'})`,
      `판 경과 시간: ${formatClockTime(clock.elapsedMs)}  (${clock.phase ?? '?'})`,
      `진입 시간(판 열기 → 첫 프레임): ${clock.entryMs != null ? `${Math.round(clock.entryMs)}ms` : '아직 예열 중'}`,
    )
  }
  if (metric && (!clock?.running || metric.gameKey === clock.gameKey)) {
    const ms = Number.isFinite(metric.durationMs) ? `${Math.round(metric.durationMs)}ms` : '측정 안 됨'
    const r = metric.renderer ?? {}
    if (!clock?.running) lines.push(`스테이지: ${metric.stageId ?? '?'}  (판 번호 ${metric.gameKey ?? '?'})`)
    lines.push(
      `셰이더 예열 시간: ${ms}`,
      `셰이더 준비: ${metric.compileStatus ?? '?'}`,
      `그리기 호출 ${r.calls ?? '?'} · 삼각형 ${r.triangles ?? '?'} · 텍스처 ${r.textures ?? '?'}`,
    )
  }
  if (lines.length === 0) return '아직 측정한 판이 없습니다. 판을 하나 시작한 뒤 다시 누르세요.'
  return lines.join('\n')
}

// Android WebView에는 navigator.clipboard가 없거나 쓰기가 거절된다(2026-12-13 폰 QA). 숨긴 textarea를 골라
// execCommand('copy')로 한 번 더 해 보고, 그것도 안 되면 false — 호출 쪽이 고를 수 있는 글 상자로 보여 준다.
export function copyWithTextarea(text, doc = globalThis.document) {
  if (!doc?.body || typeof doc.execCommand !== 'function') return false
  const area = doc.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.setAttribute('aria-hidden', 'true')
  Object.assign(area.style, {
    position: 'fixed', top: '0', left: '0', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none',
    userSelect: 'text', webkitUserSelect: 'text',
  })
  doc.body.appendChild(area)
  let ok = false
  try {
    area.focus({ preventScroll: true })
    area.select()
    area.setSelectionRange?.(0, text.length)
    ok = doc.execCommand('copy') === true
  } catch {
    ok = false
  } finally {
    area.remove()
  }
  return ok
}

export async function copyText(text, { nav = globalThis.navigator, doc = globalThis.document } = {}) {
  // 클립보드 API가 없으면 기다리지 않고 바로(사용자 탭의 활성 시간 안에) 대체 경로를 쓴다.
  if (typeof nav?.clipboard?.writeText !== 'function') return copyWithTextarea(text, doc)
  try {
    await nav.clipboard.writeText(text)
    return true
  } catch {
    return copyWithTextarea(text, doc)
  }
}

export async function copyPlayLog(ctx, env) {
  const text = formatPlaytestSubmissionMessage(buildPlaytestSummary())
  if (await copyText(text, env)) {
    ctx.toast('플레이 로그를 복사했습니다.')
    return true
  }
  ctx.info('플레이 로그 (자동 복사 안 됨 — 「전체 선택」 뒤 복사하세요)', text, { selectable: true })
  return false
}

export default [
  note('f-route', '테스트 페이지 열기 (/test)', '웹 주소 /test(프로젝트 마스터 로그인) 또는 QA 앱으로 엽니다. 나갈 때는 새로고침으로 나갑니다.'),
  note('f-lock', '(잠금) 테스트 세션 쓰기 차단', '이 페이지에서는 진행도·클라우드 저장·랭킹·결과 칸·GA4·게스트 이전이 모두 꺼져 있습니다. 모든 판은 샌드박스입니다.'),
  note('f-badge', '테스트 표시 (저장 안 됨)', '맨 위 빨간 띠 「테스트 — 저장 안 됨」이 이 페이지의 표시입니다.'),
  note('f-panel', '테스트 패널 (런 중)', '판이 시작되면 왼쪽 위 「테스트」 단추로 판 안 버튼 패널을 엽니다.'),
  note('f-tap', '탭 반짝·진동', '탭 반짝은 그대로 보입니다. 진동은 계정 설정을 읽지 않는 테스트 세션이라 울리지 않습니다(정상).'),
  note('u-joystick', '조이스틱 / PC 키보드', '폰에서는 판 화면 조이스틱, PC에서는 WASD·방향키로 움직입니다. 판 하나를 시작해 확인하세요.', 'run-ui'),
  note('u-landscape', '가로 화면 9:16 프레임', 'PC·가로 화면에서는 게임처럼 가운데 9:16 세로 프레임으로 보입니다. 폰을 가로로 돌려 확인하세요.', 'run-ui'),

  ...[100, 50, 0].map((v) => ({
    id: `f-sound-base:music-${v}`, section: S, group: '소리 준비', ko: `음악 음량 ${v}`, kind: 'action',
    action: (ctx) => { setMusicVolume(v); ctx.toast(`음악 음량 ${v}`) },
  })),
  ...[100, 50, 0].map((v) => ({
    id: `f-sound-base:sfx-${v}`, section: S, group: '소리 준비', ko: `효과음 음량 ${v}`, kind: 'action',
    action: (ctx) => { setSfxVolume(v); ctx.toast(`효과음 음량 ${v}`) },
  })),
  ...LOCALE_OPTIONS.map(({ id, label }) => ({
    id: `f-lang:${id}`, section: S, group: '언어', ko: `언어: ${label}`, kind: 'action',
    action: (ctx) => { setLocale(id); ctx.toast(`언어 ${label} (저장 안 됨)`) },
  })),
  {
    id: 'f-display:reducedEffects', section: S, group: '표시 설정', ko: '효과 줄이기 켜기/끄기', kind: 'action',
    action: (ctx) => {
      const on = document.documentElement.dataset.reducedEffects !== 'true'
      applyReducedEffects(on)
      ctx.toast(`효과 줄이기 ${on ? '켬' : '끔'}`)
    },
  },
  {
    id: 'f-display:hitCameraShake', section: S, group: '표시 설정', ko: '피격 흔들림 켜기/끄기', kind: 'action',
    action: (ctx) => {
      const on = document.documentElement.dataset.hitCameraShake === 'false'
      applyHitCameraShake(on)
      ctx.toast(`피격 흔들림 ${on ? '켬' : '끔'}`)
    },
  },
  {
    id: 'f-display:scientificNotation', section: S, group: '표시 설정', ko: '숫자 과학표기 켜기/끄기', kind: 'action',
    action: (ctx) => {
      const on = !getScientificNotation()
      applyScientificNotation(on)
      ctx.toast(`숫자 과학표기 ${on ? '켬' : '끔'}`)
    },
  },

  inRun('f-god', '무적 켜기/끄기', (ctx) => {
    const on = !ctx.actions.isGodOn()
    ctx.actions.setGod(on)
    ctx.toast(`무적 ${ctx.actions.isGodOn() ? '켬' : '끔'}`)
  }),
  inRun('f-hp:full', 'HP 가득', (ctx) => ctx.actions.setHpRatio(1)),
  inRun('f-hp:half', 'HP 50%', (ctx) => ctx.actions.setHpRatio(0.5)),
  inRun('f-hp:one', 'HP 1', (ctx) => ctx.actions.setHpRatio(0)),
  inRun('f-gold', '골드 +100 (판 안에서만)', (ctx) => ctx.actions.addGold(100)),
  inRun('f-buttons', '단추 칸 표시', (ctx) => ctx.actions.showRunButtons()),
  inRun('f-skip', '+30초 건너뛰기', (ctx) => {
    ctx.actions.skipForward(30)
    ctx.toast('+30초 요청 (좀비 쪽 처리가 들어오면 바로 적용)')
  }),
  inRun('f-restart', '다시 시작', (ctx) => ctx.actions.restartRun()),
  inRun('f-quit', '목록으로 나가기', (ctx) => ctx.quitToList()),
  inRun('f-perf', '스테이지 진입 시간 보기', (ctx) => ctx.info('스테이지 진입 시간', formatMetric(ctx.lastStageEntryMetric, ctx.runClock))),
  inRun('f-log', '플레이 로그 복사', (ctx) => copyPlayLog(ctx)),
]
