// 테스트 페이지 보기 화면 공통 모양(P4). 오른쪽 위 「닫기」(TestPage)와 겹치지 않게 위쪽을 비운다.
const FONT = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

export const viewStyles = {
  page: {
    position: 'absolute', inset: 0, overflowY: 'auto', overflowX: 'hidden', touchAction: 'pan-y', boxSizing: 'border-box',
    padding: 'calc(env(safe-area-inset-top, 0px) + 64px) 16px calc(env(safe-area-inset-bottom, 0px) + 24px)',
    background: '#16121d', color: '#f8fafc', fontFamily: FONT, userSelect: 'text', WebkitUserSelect: 'text',
  },
  fill: { position: 'absolute', inset: 0 },
  title: { margin: '0 0 12px', fontSize: 19, fontWeight: 900, color: '#fde68a' },
  note: { margin: '0 0 16px', fontSize: 14, lineHeight: 1.5, color: '#cbd5e1' },
  longText: { margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'keep-all', overflowWrap: 'anywhere', fontFamily: FONT, fontSize: 15, lineHeight: 1.6 },
  cardStage: { position: 'relative', padding: 16, borderRadius: 16, background: '#fef3c7', minHeight: 140 },
  blockedNote: {
    position: 'absolute', left: 16, right: 16, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)', zIndex: 3000, margin: 0,
    padding: '12px 16px', borderRadius: 12, background: 'rgba(15, 23, 42, 0.95)', border: '2px solid #fde68a',
    color: '#fef9c3', fontFamily: FONT, fontWeight: 800, fontSize: 15, textAlign: 'center', pointerEvents: 'none',
  },
}
