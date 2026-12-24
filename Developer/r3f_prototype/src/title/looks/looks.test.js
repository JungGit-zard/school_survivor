import { readFileSync, readdirSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { classicLook } from './classic.jsx'
import { DEFAULT_TITLE_LOOK, TITLE_LOOKS, pickTitleLook, readTitleSeason, rememberTitleLook } from './index.js'
import { TITLE_ROOT_Y, titleHalfWidthAt } from '../../lib/titleCamera.js'
import { SLTERA_VEHICLE } from '../../lib/slteraEvent.js'
import { TITLE_BOSS_SLOTS, TITLE_NIKUO_PASS, TITLE_PROPS, TITLE_ZOMBIES, getTitleNikuoPass, titleRideHalfSpan } from '../../components/TitleScene3D.jsx'

// 모습마다 똑같이 지켜야 하는 것. 새 모습은 목록(index.js)에 넣기만 하면 여기 검사를 전부 받는다.
const EXIT_Z = -4.62 // classic의 탈출구 문 자리. 먼 이야기는 늘 이보다 뒤
const PHONES = [[390, 844], [390, 768], [360, 640], [384, 832]]
const NIGHT = { christmas: true, snow: true, night: true }
const DAY = { christmas: false, snow: false, night: false }
const here = new URL('./', import.meta.url)
const source = (file) => readFileSync(new URL(file, here), 'utf8')

function projector(look, w, h) {
  const camera = new THREE.PerspectiveCamera(look.camera.fov, w / h, 0.1, 100)
  camera.position.set(...look.camera.position)
  camera.lookAt(...look.camera.target)
  camera.updateMatrixWorld()
  const root = new THREE.Matrix4().makeRotationY(look.rootYaw).setPosition(look.castShiftX, TITLE_ROOT_Y, 0)
  const v = new THREE.Vector3()
  return ([x, y, z]) => { v.set(x, y, z).applyMatrix4(root).project(camera); return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h] }
}

afterEach(() => { vi.useRealTimers(); rememberTitleLook(null) })

describe('title look list', () => {
  it('registers every look file once, by its file name', () => {
    const files = readdirSync(here).filter((file) => /\.jsx$/.test(file) && /export const \w+Look = Object\.freeze/.test(source(file)))
    expect(TITLE_LOOKS.map((look) => `${look.id}.jsx`).sort()).toEqual(files.sort())
    expect(new Set(TITLE_LOOKS.map((look) => look.id)).size).toBe(TITLE_LOOKS.length)
    expect(TITLE_LOOKS).toContain(DEFAULT_TITLE_LOOK)
  })

  // Terry 12-23 "랜덤으로 나오게해 다 넣어놓고!"
  it('brings up every look, never the same one twice in a row', () => {
    let seed = 11
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const seen = new Map()
    let last = null
    for (let i = 0; i < 600; i += 1) {
      const look = pickTitleLook({ random })
      expect(look.id).not.toBe(last)
      last = look.id
      seen.set(last, (seen.get(last) ?? 0) + 1)
      rememberTitleLook(last)
    }
    for (const { id } of TITLE_LOOKS) expect(seen.get(id)).toBeGreaterThan(600 / TITLE_LOOKS.length / 2)
    expect(pickTitleLook({ last: null, random: () => 0.999999999 })).toBe(TITLE_LOOKS.at(-1))
  })

  it('pins a look only by a known id and keeps the last pick in memory, never in web storage', () => {
    for (const look of TITLE_LOOKS) {
      rememberTitleLook(look.id)
      expect(pickTitleLook({ pinned: look.id })).toBe(look)
      expect(pickTitleLook({ pinned: 'nope' })).not.toBe(look)
    }
    for (const file of readdirSync(here)) if (!file.includes('.test.')) expect(source(file)).not.toMatch(/(local|session)Storage\s*[.[]/)
  })

  it('has a day only in classic, only outside the Christmas season', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 25, 23, 59))
    for (const look of TITLE_LOOKS) expect(readTitleSeason(look)).toEqual({ christmas: true, snow: true, night: true })
    vi.setSystemTime(new Date(2027, 2, 1, 12, 0))
    for (const look of TITLE_LOOKS) expect(readTitleSeason(look)).toEqual({ christmas: false, snow: false, night: look.id !== 'classic' })
  })
})

describe.each(TITLE_LOOKS.map((look) => [look.id, look]))('title look %s', (_, look) => {
  const castSpots = () => [
    ...Object.entries(look.cast).filter(([id]) => id !== 'students').map(([id, { position }]) => [id, position]),
    ...look.cast.students.map(([x, y, z], i) => [`student${i}`, [x, y, z]]),
    ...look.bossSlots.map(({ x, y, z }, i) => [`boss${i}`, [x, y, z]]),
    ['player', look.player.position],
  ]

  it('places the whole cast and every prop', () => {
    expect(Object.keys(look.cast).sort()).toEqual([
      'chibiko', 'dogeDisco', 'dogeTwist', 'duck', 'matilda', 'satellite', 'students', 'zomlonbisk', ...TITLE_ZOMBIES.map(([id]) => id),
    ].sort())
    expect(look.cast.students).toHaveLength(3)
    expect(look.bossSlots).toHaveLength(TITLE_BOSS_SLOTS.length)
    expect(Object.keys(look.props).sort()).toEqual(Object.keys(TITLE_PROPS).sort())
    expect(look.streaks).toHaveLength(3)
    for (const key of ['alwaysNight', 'logo', 'chrome', 'snowBehind']) expect(look, key).toHaveProperty(key) // 빠뜨리면 조용히 기본 옷을 입는다
  })

  // 운동장 모습은 2026-12-23의 타이틀 그대로다(왼쪽 끝 좀비 하나가 폰 화면 밖) — 새로 짠 모습만 자리를 검사한다.
  it.skipIf(!look.chrome).each(PHONES)('keeps everybody inside the picture at %ix%i', (w, h) => {
    const at = projector(look, w, h)
    for (const [id, position] of castSpots()) {
      const [x, y] = at(position)
      expect(x, id).toBeGreaterThan(w * 0.04)
      expect(x, id).toBeLessThan(w * 0.96)
      expect(y, id).toBeGreaterThan(h * 0.15)
      expect(y, id).toBeLessThan(h * 0.86)
    }
  })

  it('gives everybody their own spot', () => {
    const spots = castSpots()
    spots.forEach(([a, p], i) => spots.slice(i + 1).forEach(([b, q]) => {
      expect(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), `${a} / ${b}`).toBeGreaterThan(0.26)
    }))
  })

  it('keeps the far story (satellite, Zomlonbisk, students) behind the exit', () => {
    const { satellite, zomlonbisk, students } = look.cast
    for (const z of [satellite.position[2], zomlonbisk.position[2], ...students.map((s) => s[2])]) expect(z).toBeLessThan(EXIT_Z)
  })

  // Terry 12-23 "자동차 오토바이는 왜 허옇게 떠서 나오는데": 폰에서는 뒤집힌 배만 크게 보였다.
  it.each(PHONES)('shows Nikuo upright on both sides of one full turn at %ix%i', (w, h) => {
    const aspect = w / h
    const halfSpan = titleRideHalfSpan(look, look.ride, aspect)
    const visible = titleHalfWidthAt(look.camera, look.ride.y, look.ride.z, aspect) - Math.abs(look.castShiftX)
    const P = TITLE_NIKUO_PASS
    expect(P.duration).toBe(4)
    for (const [cycle, vehicle] of [[0, SLTERA_VEHICLE.BIKE], [1, SLTERA_VEHICLE.CAR]]) {
      let before = 0
      let after = 0
      let turned = 0
      for (let t = 0.005; t < P.duration; t += 0.01) {
        const pass = getTitleNikuoPass(P.firstDelay + cycle * P.period + t, look.ride, halfSpan, {})
        expect(pass.vehicle).toBe(vehicle)
        const inside = Math.abs(pass.x) < visible
        if (pass.airborne) { expect(inside).toBe(true); turned = Math.max(turned, pass.jumpRoll) }
        else {
          expect(Math.abs(Math.sin(pass.jumpRoll))).toBeLessThan(1e-9) // 땅에서는 늘 똑바로
          if (inside && t < P.duration / 2) before += 0.01
          if (inside && t > P.duration / 2) after += 0.01
        }
      }
      expect(before).toBeGreaterThan(0.7)
      expect(after).toBeGreaterThan(0.7)
      expect(turned).toBeGreaterThan(Math.PI * 1.95)
    }
    // 화면 폭의 3분의 1을 넘는 덩어리로 보이지 않는다(차 길이 3.7 × 바이크의 1/1.3).
    expect((look.ride.scale * 3.7) / 1.3 / (2 * titleHalfWidthAt(look.camera, look.ride.y, look.ride.z, aspect))).toBeLessThan(1 / 3)
  })

  it('lights faces well enough to read, with a warm light from the exit', () => {
    for (const season of [NIGHT, DAY]) {
      const { light, shade } = look.stage({ ...season, night: season.night || look.alwaysNight })
      expect(look.stage({ ...season, night: season.night || look.alwaysNight })).toBe(look.stage({ ...season, night: season.night || look.alwaysNight })) // 매번 같은 객체
      expect(light.sky[2]).toBeGreaterThanOrEqual(0.9)
      expect(light.sun.intensity).toBeGreaterThanOrEqual(1.8)
      const door = new THREE.Color(light.door.color)
      expect(door.r).toBeGreaterThan(door.b)
      expect(shade.ride).toHaveLength(3) // 밤의 자동차는 흰색이 아니라 은색
      if (!look.chrome) continue
      for (const row of ['back', 'mid', 'front']) expect(shade[row]).toHaveLength(3)
      expect(shade.front[1]).toBeGreaterThanOrEqual(shade.back[1]) // 앞줄이 뒷줄보다 어둡지 않다
    }
  })
})

// Terry: 지금 타이틀은 바꾸지 않고 셋 중 하나로 남긴다. 다른 것은 니쿠오가 지나가는 줄뿐이다.
it('classic is the title as it was before the three looks', () => {
  expect(classicLook).toMatchObject({
    chrome: null, snowBehind: false, logo: 'board', castShiftX: -0.27, rootYaw: -0.09, chase: [0.48, 0.08], outlineBoost: 1.02,
    camera: { fov: 34, position: [0, 6.8, 11.8], target: [0.1, 0.48, -1.35] },
    player: { position: [0.48, 0.88, 0.38], rotation: [-0.08, 0.48, 0.05], scale: 2, swayX: 0.035 },
    cast: {
      zombieE03Far: { position: [-2.45, 0.22, -1.38], scale: 0.58 }, zombieE02Far: { position: [1.52, 0.2, -1.9], scale: 0.52 },
      zombieE01: { position: [-1.5, 0.22, -0.83], scale: 0.7 }, zombieE02: { position: [1.4, 0.2, -1.12], scale: 0.62 },
      zombieE03: { position: [-0.5, 0.18, -1.9], scale: 0.52 }, matilda: { position: [1.04, 0.36, -1.89], scale: 1.44 },
      dogeTwist: { position: [-0.9, 0, 0.88] }, dogeDisco: { position: [1.74, 0, 1.18] }, duck: { position: [-0.04, 0.2, 0.92] },
      students: [[-0.9, 0.37, -8.8, 0.08], [-0.35, 0.37, -9.1, -0.16], [1, 0.37, -8.6, 0.18]],
    },
    tree: { position: [-2.08, 0, -4.6], scale: 1.08 }, snowman: { position: [2.12, 0, -3.95] },
  })
  expect(classicLook.player.glow).toBeUndefined()
  expect(classicLook.bossSlots.map(({ x, y, z, k }) => [x, y, z, k])).toEqual([[-0.35, 0, -1.01, 1], [0.3, 0, -3.3, 1], [-1.56, 0, -2.23, 1], [1.35, 0, -4.2, 1], [-1.05, 0, -3.65, 1]])
  for (const season of [NIGHT, DAY]) expect(Object.keys(classicLook.stage(season).shade)).toEqual(['ride'])
  expect(classicLook.stage(NIGHT).light).toMatchObject({ sky: [0x9db0e8, 0x3c4670, 1], sun: { color: 0xd2deff, intensity: 2, position: [5, 10, 6] }, back: { intensity: 1.1 }, door: { intensity: 4.2 } })
  expect(classicLook.stage(DAY).light).toMatchObject({ sky: [0xcdeeff, 0x8fa678, 1.15], sun: { color: 0xfff1d8, intensity: 2.3, position: [-5, 10, 6] }, back: { intensity: 0.65 }, door: { intensity: 3 } })
})
