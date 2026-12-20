import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { LATE_LOAD_IGNORED_URL, createLateLoadDetector } from './lateLoadDetector.js'

// 가짜 렌더러: info.programs(three처럼 id·name·cacheKey), properties(재질 → currentProgram, 텍스처 → __webglTexture),
// 원시 컨텍스트의 createTexture. 가짜 PerformanceObserver는 emit()으로 항목을 밀어 넣는다.
function fakeRenderer() {
  const programs = []
  const props = new WeakMap()
  let nextId = 0
  let nextTex = 0
  const context = { createTexture: () => ({ glTex: nextTex++ }) }
  return {
    info: { programs },
    properties: { get: (o) => { if (!props.has(o)) props.set(o, {}); return props.get(o) } },
    getContext: () => context,
    addProgram(name = 'MeshToonMaterial', cacheKey = 'toon') { const p = { id: nextId++, name, cacheKey }; programs.push(p); return p },
    context,
  }
}

function fakeObserverClass() {
  const instances = []
  class FakeObserver {
    constructor(cb) { this.cb = cb; instances.push(this) }
    observe() {}
    disconnect() { this.off = true }
    emit(entries) { if (!this.off) this.cb({ getEntries: () => entries }) }
  }
  return { FakeObserver, instances }
}

function setup() {
  const gl = fakeRenderer()
  const scene = new THREE.Scene()
  let clock = 1000
  const target = {}
  const lines = []
  const { FakeObserver, instances } = fakeObserverClass()
  const detector = createLateLoadDetector({
    gl, scene, target, now: () => clock, PerformanceObserverImpl: FakeObserver, warn: (l) => lines.push(l),
    getContextInfo: () => ({ stageId: 'stage4', phase: 'playing', elapsedSec: 151.23 }),
  })
  return { gl, scene, target, lines, detector, observers: instances, tick: (ms) => { clock += ms } }
}

describe('late-load detector', () => {
  it('records nothing for programs made before ready, then records a new program after ready with its user mesh', () => {
    const { gl, scene, target, lines, detector, tick } = setup()
    for (let i = 0; i < 40; i += 1) gl.addProgram()
    detector.poll() // not armed: nothing
    detector.arm({ gameKey: 7, stageId: 'stage4' })
    expect(target.__lateLoadArmed).toMatchObject({ gameKey: 7, stageId: 'stage4' })
    expect(detector.poll()).toBe(0)

    // 판 도중: 새 재질이 그려져 새 프로그램이 생겼다.
    tick(3200)
    const material = new THREE.MeshBasicMaterial()
    material.name = 'crit-star'
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), material)
    mesh.name = 'CritStar'
    const parent = new THREE.Group(); parent.name = 'VFXLayer'
    parent.add(mesh); scene.add(parent)
    const program = gl.addProgram('MeshBasicMaterial', 'basic,transparent')
    gl.properties.get(material).currentProgram = program

    expect(detector.poll()).toBe(1)
    expect(target.__lateLoad).toHaveLength(1)
    expect(target.__lateLoad[0]).toMatchObject({
      kind: 'program', id: program.id, name: 'MeshBasicMaterial', cacheKey: 'basic,transparent', t: 3200, gameKey: 7, stageId: 'stage4', phase: 'playing', elapsedSec: 151.2,
      users: ['MeshBasicMaterial:crit-star @CritStar<VFXLayer'],
    })
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/^\[late-load\] program stage4 \+3\.2s #40 MeshBasicMaterial key=basic,transparent by MeshBasicMaterial:crit-star @CritStar<VFXLayer$/)
    // 같은 프로그램은 다시 기록하지 않는다.
    expect(detector.poll()).toBe(0)
  })

  it('still catches a new program when another program was released in the same frame (three swap-removes)', () => {
    const { gl, target, detector } = setup()
    for (let i = 0; i < 5; i += 1) gl.addProgram()
    detector.arm({ gameKey: 1 })
    gl.info.programs.splice(1, 1)
    gl.addProgram('ShaderMaterial', 'boss-face')
    expect(detector.poll()).toBe(1)
    expect(target.__lateLoad[0]).toMatchObject({ kind: 'program', name: 'ShaderMaterial', cacheKey: 'boss-face' })
  })

  it('records a first texture upload after ready and names the texture and its user', () => {
    const { gl, scene, target, detector } = setup()
    detector.arm({ gameKey: 2 })
    const texture = new THREE.Texture({ src: 'http://127.0.0.1:5297/assets/matilda-face.webp', width: 256, height: 256 })
    texture.name = 'matildaFace'
    const material = new THREE.MeshBasicMaterial({ map: texture })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), material); mesh.name = 'MatildaFace'
    scene.add(mesh)
    // three가 처음 그릴 때 하는 일: createTexture → properties.__webglTexture
    gl.properties.get(texture).__webglTexture = gl.getContext().createTexture()
    expect(detector.poll()).toBe(1)
    expect(target.__lateLoad[0]).toMatchObject({ kind: 'texture', name: 'matildaFace', src: 'http://127.0.0.1:5297/assets/matilda-face.webp', users: ['MeshBasicMaterial @MatildaFace'] })
    // 재질 슬롯에 없는 업로드(onBeforeCompile 클로저 uniform 등)도 기록하고, 그리던 물체를 범인으로 적는다.
    const hidden = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshToonMaterial()); hidden.name = 'PortalBurst'
    gl.renderBufferDirect = (...args) => gl.getContext().createTexture(args)
    detector.dispose(); detector.arm({ gameKey: 2 })
    gl.renderBufferDirect(null, scene, hidden.geometry, hidden.material, hidden, null)
    expect(detector.poll()).toBe(1)
    expect(target.__lateLoad[1]).toMatchObject({ kind: 'texture', name: '(texture not found on scene materials)', users: ['MeshToonMaterial @PortalBurst'] })
  })

  it('records fetched resources after ready, ignores firebase/googleapis/analytics and anything before ready', () => {
    const { target, detector, observers } = setup()
    detector.arm({ gameKey: 3 })
    const at = target.__lateLoadArmed.at
    observers[0].emit([
      { name: 'http://127.0.0.1:5297/assets/old.js', startTime: at - 5, initiatorType: 'script', duration: 3 },
      { name: 'https://x.firebasedatabase.app/.lp', startTime: at + 5, initiatorType: 'fetch', duration: 3 },
      { name: 'https://www.googleapis.com/identitytoolkit', startTime: at + 5, initiatorType: 'fetch', duration: 3 },
      { name: 'https://www.google-analytics.com/g/collect', startTime: at + 5, initiatorType: 'beacon', duration: 3 },
      { name: 'http://127.0.0.1:5297/sfx/boss/roar.ogg', startTime: at + 50, initiatorType: 'fetch', duration: 12.4, transferSize: 9000 },
    ])
    expect(target.__lateLoad).toEqual([expect.objectContaining({ kind: 'resource', url: 'http://127.0.0.1:5297/sfx/boss/roar.ogg', initiatorType: 'fetch', durationMs: 12 })])
    expect(LATE_LOAD_IGNORED_URL.test('https://firestore.googleapis.com/x')).toBe(true)
  })

  it('records nothing while disarmed (between runs, during the next warm-up) and restores the context on dispose', () => {
    const { gl, target, detector, observers } = setup()
    const original = gl.context.createTexture
    detector.arm({ gameKey: 4 })
    expect(gl.context.createTexture).not.toBe(original)
    detector.disarm()
    expect(target.__lateLoadArmed).toBeNull()
    gl.addProgram()
    gl.getContext().createTexture()
    observers[0].emit([{ name: 'http://127.0.0.1:5297/assets/next-stage.js', startTime: 1e9, initiatorType: 'script', duration: 1 }])
    expect(detector.poll()).toBe(0)
    expect(target.__lateLoad).toEqual([])
    // 다시 무장하면 그 사이 생긴 프로그램은 '진입 때 것'이다.
    detector.arm({ gameKey: 5 })
    expect(detector.poll()).toBe(0)
    detector.dispose()
    expect(gl.context.createTexture).toBe(original)
  })
})
