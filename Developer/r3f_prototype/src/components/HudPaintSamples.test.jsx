import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { HudPaintSamples } from './HUD.jsx'

// 판 도중 창(조사 대사·퀘스트·아이템·레벨 업·무기 교체·마틸다 대사)이 처음 열릴 때 브라우저가 GPU 준비를 만드느라 0.07~0.37초 멈췄다
// (2026-12-24 실측, 두 번째부터는 0.03초). 진입 로딩 화면이 같은 모양을 미리 그려 둔다.
describe('HUD windows are painted once on the stage loading cover', () => {
  const html = renderToStaticMarkup(<HudPaintSamples />)

  it('hangs on the loading cover of every stage', () => {
    const canvas = readFileSync(new URL('./GameCanvas.jsx', import.meta.url), 'utf8')
    const cover = canvas.slice(canvas.indexOf('export function HudPaintWarmup()'), canvas.indexOf('export default function GameCanvas'))
    expect(cover).toContain('<HudPaintSamples />')
    expect(canvas).toContain('<HudPaintWarmup />')
  })

  it('is too faint to see but not fully transparent (then the browser would not paint it), and cannot be touched', () => {
    const [root] = html.match(/^<div[^>]*>/)
    const opacity = Number(root.match(/opacity:([\d.]+)/)[1])
    expect(opacity).toBeGreaterThan(1 / 255)
    expect(opacity).toBeLessThanOrEqual(0.012)
    expect(root).toContain('aria-hidden="true"')
    expect(root).toContain('inert=""')
    expect(html).not.toMatch(/visibility:hidden|display:none|<button/)
  })

  it('holds every window that opens during play, with the look the HUD really uses', () => {
    const hud = readFileSync(new URL('./HUD.jsx', import.meta.url), 'utf8')
    const samples = hud.slice(hud.indexOf('export function HudPaintSamples()'), hud.indexOf('\nconst styles = {'))
    for (const name of ['dialogueBox', 'questDialoguePopup', 'questItemPopup', 'levelupPanel', 'levelupChoiceBtn', 'levelupReplacementDialog', 'matildaDialogueBox']) {
      expect(samples, name).toContain(`styles.${name}`)
    }
    // 멈춤을 만든 그리기: 번진 그림자를 단 그림, 둥글게 잘린 그림, 자기 층으로 튀어나오는 카드 — 픽셀에 맞은 것과 반 픽셀 어긋난 것 두 벌.
    expect(html.match(/<img[^>]*filter:drop-shadow/g)).toHaveLength(4)
    expect(html.match(/overflow:hidden[^>]*><img/g).length).toBeGreaterThanOrEqual(4)
    expect(html.match(/will-change:transform/g)).toHaveLength(2)
    expect(html).toContain('translate(0.5px, 0.5px)')
  })
})
