import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const source = readFileSync(new URL('./GameCanvas.jsx', import.meta.url), 'utf8')

describe('GameCanvas reset ownership', () => {
  it('draws the boss health bar GPU steps once on the loading cover, for every stage (0.1-0.3 s stall at boss entry without it)', () => {
    expect(source).toMatch(/\{warmupPending && <div data-testid="stage-entry-warmup-loading"[^>]*><HudPaintWarmup \/>/)
    const warm = source.slice(source.indexOf('const HUD_WARMUP_GRADIENT'), source.indexOf('export default function GameCanvas'))
    // ① 둥글게 잘린 자기 층 ② 그 층의 네모 그라데이션 ③ 둥근 그라데이션
    expect(warm).toMatch(/borderRadius: 9, overflow: 'hidden'[^]*?background: HUD_WARMUP_GRADIENT, willChange: 'transform'/)
    expect(warm).toMatch(/borderRadius: 7, background: HUD_WARMUP_GRADIENT \}\}/)
    // 가려지거나 투명하면 브라우저가 그리지 않아 효과가 없다(실측).
    expect(warm).not.toMatch(/opacity|visibility|display: 'none'/)
    // 브라우저는 그라데이션 색 정지점 수(4 이하 / 5~8 / 그 이상)로 준비를 나눈다: 띠와 예열이 같은 칸이어야 한다.
    const stops = (css) => css.replace(/^.*?deg,/, '').split(',').reduce((n, part) => n + (part.match(/ \d+%| 0(?= )/g) ?? []).length, 0)
    const bar = readFileSync(new URL('./StageBossBar.jsx', import.meta.url), 'utf8').match(/fill: \{[^]*?background: '(linear-gradient[^']+)'/)[1]
    const sample = warm.match(/'(linear-gradient[^']+)'/)[1]
    for (const css of [bar, sample]) { expect(stops(css)).toBeGreaterThan(4); expect(stops(css)).toBeLessThanOrEqual(8) }
  })

  it('keeps the WebGL Canvas unkeyed while Physics remains keyed by gameKey', () => {
    const canvasOpenStart = source.indexOf('<Canvas')
    const canvasOpenEnd = source.indexOf('>', canvasOpenStart)
    expect(canvasOpenStart).toBeGreaterThan(-1)
    expect(source.slice(canvasOpenStart, canvasOpenEnd)).not.toContain('key={gameKey}')
    expect(source).toContain('<Physics key={gameKey}')
  })

  it('keeps non-Rapier visual pools as Canvas siblings and clears them in place by resetKey', () => {
    const physicsIndex = source.indexOf('<Physics key={gameKey}')
    for (const layer of ['DamageNumbersLayer', 'ZombieInstanceLayer', 'PooledEnemyProjectileLayer']) {
      const layerIndex = source.indexOf(`<${layer} resetKey={gameKey}`)
      expect(layerIndex).toBeGreaterThan(-1)
      expect(layerIndex).toBeGreaterThan(physicsIndex)
    }
    expect(source).toContain('<StageEntryRuntimeDiagnostics gameKey={gameKey} />')
  })

  it('uses a fixed 60 Hz Rapier step while preserving the phase pause contract', () => {
    expect(source).toContain('timeStep={1 / 60}')
    expect(source).not.toContain('timeStep="vary"')
    expect(source).toContain("paused={phase !== 'playing'}")
  })

  it('freezes the Matilda contact frame, plays the kiss heart over it, then greys it after the heart bursts', () => {
    expect(source).toContain("const isMatildaContactDeath = phase === 'gameover' && deathCause === 'matilda'")
    // 월드는 접촉 프레임에 얼린다(게임 로직 useFrame이 돌지 않는다 = 점수·XP 불변).
    expect(source).toContain("frameloop={isMatildaContactDeath || warmupPending || racerOverlayOpen || busGraphicsLost ? 'never' : 'always'}")
    expect(source).toContain('const matildaGrayscale = isMatildaContactDeath && isMatildaKissGrayscale(matildaKissStage)')
    // 평소엔 filter 'none'(상시 합성 필터 패스 없음). 키스 죽음 중에만 grayscale(0)→(1)로 전환한다.
    expect(source).toContain("filter: matildaGrayscale ? 'grayscale(1)' : isMatildaContactDeath ? 'grayscale(0)' : 'none'")
    expect(source).not.toMatch(/: 'grayscale\(0\)', transition/)
    expect(source).toContain('<MatildaKissDeathFx active={isMatildaContactDeath} />')
  })

  it('redraws the frozen Matilda frame on resize without running the frame loop', () => {
    expect(source).toContain('<RedrawFrozenOnResize active={isMatildaContactDeath} />')
    expect(source).toContain('gl.render(scene, camera)')
    // The freeze itself is never re-rendered; only a later size change redraws.
    expect(source).toMatch(/if \(frozenSizeRef\.current === null\) \{\s*frozenSizeRef\.current = sizeKey\s*return/)
  })

  it('starts Canvas-local shader warmup in every build and gates only diagnostics to DEV', () => {
    const diagnostics = readFileSync(new URL('./StageEntryRuntimeDiagnostics.jsx', import.meta.url), 'utf8')
    expect(diagnostics).toContain('useLayoutEffect')
    expect(diagnostics).toContain('gl.compile(scene, camera)')
    expect(diagnostics).toContain('const devMetricsEnabled = import.meta.env.DEV')
    expect(diagnostics).toContain('lastWarmupGameKeyRef.current === gameKey')
  })

  it('holds the frame loop behind a loading cover until the stage-entry shader warm-up resolves', () => {
    expect(source).toContain('const warmupPending = useSyncExternalStore(subscribeStageEntryWarmup, () => isStageEntryWarmupPending(gameKey))')
    expect(source).toContain('{warmupPending && <div data-testid="stage-entry-warmup-loading"')
  })
})
