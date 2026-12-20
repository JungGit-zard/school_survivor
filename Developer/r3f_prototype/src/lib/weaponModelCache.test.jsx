import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { getWeaponGeo } from './weaponModelCache.js'
import { MissileBody } from '../components/Weapons/Missile.jsx'
import { SharkMissileModel } from '../components/Weapons/SharkMissile.jsx'
import { FlaskModel } from '../components/Weapons/Flask.jsx'
import { EraserModel } from '../components/Weapons/EraserBomb.jsx'
import { LineDrawModel } from '../components/Weapons/LineDraw.jsx'
import { BoxCutterModel } from '../components/Weapons/BoxCutter.jsx'
import { BellModel } from '../components/Weapons/Bell.jsx'
import { UmbrellaModel } from '../components/Weapons/UmbrellaGuard.jsx'
import { ChibikoPencilModel } from '../components/Weapons/Chibiko.jsx'

// Walks a returned element tree (without rendering) and collects every material/geometry
// object passed as a prop.
function collectAssets(node, out = []) {
  if (Array.isArray(node)) {
    node.forEach((child) => collectAssets(child, out))
    return out
  }
  if (!node || typeof node !== 'object' || !node.props) return out
  Object.values(node.props).forEach((value) => {
    if (value?.isMaterial || value?.isBufferGeometry) out.push(value)
    else if (Array.isArray(value)) value.forEach((item) => { if (item?.isMaterial) out.push(item) })
  })
  collectAssets(node.props.children, out)
  return out
}

describe('weapon model asset sharing', () => {
  // toon.js draws its gradient on a canvas; node has no document.
  beforeAll(() => vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillRect() {} }) }) }))
  afterAll(() => vi.unstubAllGlobals())

  it('returns one geometry per shape+args', () => {
    expect(getWeaponGeo('box', 1, 2, 3)).toBe(getWeaponGeo('box', 1, 2, 3))
    expect(getWeaponGeo('box', 1, 2, 3)).not.toBe(getWeaponGeo('box', 1, 2, 4))
  })

  it.each([
    ['MissileBody', () => MissileBody()],
    ['SharkMissileModel', () => SharkMissileModel()],
    ['FlaskModel', () => FlaskModel()],
    ['EraserModel', () => EraserModel()],
    ['LineDrawModel', () => LineDrawModel({})],
    ['BoxCutterModel', () => BoxCutterModel()],
    ['BellModel', () => BellModel()],
    ['UmbrellaModel', () => UmbrellaModel({ openProgress: 0.5 })],
    ['ChibikoPencilModel', () => ChibikoPencilModel()],
  ])('%s reuses the same materials and geometries on every mount', (_, renderModel) => {
    const first = collectAssets(renderModel())
    const second = collectAssets(renderModel())
    expect(first.length).toBeGreaterThan(0)
    expect(second).toHaveLength(first.length)
    second.forEach((asset, index) => expect(asset).toBe(first[index]))
  })
})
