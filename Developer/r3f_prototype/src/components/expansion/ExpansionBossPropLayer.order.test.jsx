// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import * as THREE from 'three'

vi.mock('@react-three/fiber', () => ({ useFrame: () => {} }))
import { ExpansionBossPropLayer } from './ExpansionBossPropLayer.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
afterEach(() => { delete HTMLElement.prototype.add; vi.restoreAllMocks() })

// 예열(StageEntryRuntimeDiagnostics)은 GameCanvas에서 이 레이어 뒤의 layout effect로 시작한다. Probe가 그 자리다.
it('swaps the boss props before the stage-entry warm-up reads the scene (7→8, 12-15)', () => {
  const log = []
  // jsdom에는 2D 캔버스가 없다(toon 그라디언트·전단 무늬).
  const ctx = new Proxy({}, { get: () => () => ctx, set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx)
  HTMLElement.prototype.add = () => { log.push('add') }
  vi.spyOn(THREE.Material.prototype, 'dispose').mockImplementation(() => { log.push('dispose') })
  function Probe({ stageId }) {
    useLayoutEffect(() => { log.push('warmup') }, [stageId])
    return null
  }
  const view = (stageId) => <><ExpansionBossPropLayer stageId={stageId} resetKey={stageId} /><Probe stageId={stageId} /></>
  const root = createRoot(document.createElement('div'))
  act(() => root.render(view('stage7')))
  log.length = 0
  act(() => root.render(view('stage8')))
  const warmup = log.indexOf('warmup')
  expect(log.slice(0, warmup)).toContain('dispose') // 이전 소품은 예열 전에 이미 정리됐다
  expect(log.slice(0, warmup)).toContain('add') // 새 소품은 예열 전에 이미 장면에 있다
  expect(log.slice(warmup + 1)).toEqual([])
  act(() => root.unmount())
})
