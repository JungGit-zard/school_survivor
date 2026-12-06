import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('ScienceFlaskSplash zone payload', () => {
  it('passes chemical zone stats from the projectile into the explosion payload', () => {
    const source = readFileSync(new URL('./Flask.jsx', import.meta.url), 'utf8')

    expect(source).toContain('zoneRadius, zoneDurationMs, zoneTickDamage')
    expect(source).toContain('zoneRadius, zoneDurationMs, zoneTickDamage, critChance, critMultiplier })')
  })

  it('draws the chemical puddle at the shared floor-layer height with polygon offset', () => {
    const source = readFileSync(new URL('./Flask.jsx', import.meta.url), 'utf8')

    expect(source).toContain('position={[0, FLASK_ZONE_POOL_Y, 0]} renderOrder={1}')
    expect(source).toContain('position={[0, FLASK_ZONE_CORE_Y, 0]} renderOrder={2}')
    expect(source.match(/depthWrite=\{false\} side=\{THREE\.DoubleSide\} \{\.\.\.FLASK_ZONE_POLYGON_OFFSET\}/g)).toHaveLength(2)
  })

  it('plays one landing sound and only plays a puddle tick sound when damage hits', () => {
    const source = readFileSync(new URL('./Flask.jsx', import.meta.url), 'utf8')

    expect(source).toMatch(/const hitCount = applyRadialDamage\(\{ x, z, radius, damage: tickDamage[\s\S]*?if \(hitCount > 0\) emitSfx\(\{ id: 'flaskTick', volume: 0\.18 \}\)/)
    expect(source).toMatch(/const explode = useCallback[\s\S]*?emitSfx\(\{ id: 'flaskHit', volume: 0\.65 \}\)[\s\S]*?applyRadialDamage/)
  })
})
