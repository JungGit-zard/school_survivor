import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const source = readFileSync(new URL('./GameCanvas.jsx', import.meta.url), 'utf8')

describe('GameCanvas reset ownership', () => {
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
    expect(source).toContain("frameloop={isMatildaContactDeath || warmupPending || racerOverlayOpen ? 'never' : 'always'}")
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
