// @vitest-environment jsdom
// 2026-12-14 Terry 승인: 타이틀의 B03 체육교사 눈은 노랗게 빛나는 동공이 아니라 순백 눈(교장·교감·원장과 같은 규칙,
// Matilda 외에는 붉거나 빛나는 눈 금지). 타이틀만 바뀌고 게임 B03 얼굴(검은 눈구멍 + 노란 동공)은 그대로다.
// Real R3F reconciler + the authored B03 mesh, same subtree as the title (snapshot provider + calmFace).
import React from 'react'
import { act } from 'react'
import titleSource from './TitleScene3D.jsx?raw'
import zombieMeshSource from './ZombieMesh.jsx?raw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend, useThree } from '@react-three/fiber'
import ZombieMesh from './ZombieMesh.jsx'
import { BOSS_FACE_FRAGMENT_SHADERS } from './BossProceduralFace.jsx'
import { StudioTuningSnapshotProvider } from './StudioTunedGroup.jsx'
import { FROZEN_STUDIO_SNAPSHOT } from '../title/frozenStudio.js'
import { blockFirebaseStudioRuntime } from '../lib/studioRuntimeState.js'

extend(THREE)

const B03 = BOSS_FACE_FRAGMENT_SHADERS.B03

// The `if (uCalmEyes > 0.5) { ... } else { ... }` eye block of the B03 identity face.
function eyeBranches() {
  const m = B03.match(/if \(uCalmEyes > 0\.5\) \{([\s\S]*?)\} else \{([\s\S]*?)\}/)
  expect(m, 'B03 face has one calm/game eye branch').not.toBeNull()
  return { calm: m[1], game: m[2] }
}
const colors = (src) => [...src.matchAll(/lay\(col, alpha, ([^,]+(?:\([^)]*\))?), /g)].map((x) => x[1].trim())

describe('title B03 eyes are pure white', () => {
  it('calm (title) branch draws a pure white eye and a black pupil, nothing yellow or glowing', () => {
    const { calm } = eyeBranches()
    expect(colors(calm)).toEqual(['vec3(1.0)', 'ink'])
    expect(calm).toContain('lay(col, alpha, vec3(1.0), sockets);')
    expect(calm).toContain('lay(col, alpha, ink, pupils * sockets);')
    expect(B03).toContain('vec3 ink = vec3(0.04, 0.04, 0.04);')
    expect(calm).not.toMatch(/0\.98|0\.92|0\.45/)
  })

  it('the yellow glowing pupil only exists in the game branch (game face unchanged)', () => {
    const { game } = eyeBranches()
    expect(game).toContain('lay(col, alpha, ink, sockets);')
    expect(game).toContain('lay(col, alpha, vec3(0.98, 0.92, 0.45), pupils * sockets);')
    expect(B03.match(/vec3\(0\.98, 0\.92, 0\.45\)/g)).toHaveLength(1)
  })

  it('the title draws B03 through ZombieMesh with calmFace, and ZombieMesh hands it to the B03 face', () => {
    const title = titleSource
    const bossBlock = title.slice(title.indexOf('function TitleBossZombie('), title.indexOf('export const TITLE_BOSS_SLOTS'))
    for (const tag of bossBlock.match(/<ZombieMesh [^>]*\/>/g)) expect(tag).toContain('calmFace')
    const mesh = zombieMeshSource
    expect(mesh).toContain('<B03PhysicalEducationBossMesh hitFlash={hitFlash} reg={reg} bossFaceRecipe={bossFaceRecipe} calmFace={calmFace} />')
    expect(mesh).toContain('<BossProceduralFace bossType="B03" recipe={bossFaceRecipe} calmEyes={calmFace} />')
  })
})

// ---- real reconciler mounts ----
const roots = []

async function mountB03({ calmFace }) {
  const canvas = document.createElement('canvas')
  const gl = { render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(),
    xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
    renderLists: { dispose: vi.fn() }, forceContextLoss: vi.fn() }
  const root = createRoot(canvas)
  roots.push(root)
  root.configure({ gl, frameloop: 'never', camera: { position: [0, 2.2, 5.5] }, size: { width: 200, height: 200, top: 0, left: 0 }, dpr: 1 })
  let state
  function StateProbe() { state = useThree(); return null }
  await act(async () => {
    root.render(<><StateProbe /><StudioTuningSnapshotProvider datasets={FROZEN_STUDIO_SNAPSHOT.datasets}>
      <ZombieMesh type="B03" animPhase="charge" calmFace={calmFace} />
    </StudioTuningSnapshotProvider></>)
  })
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
  const face = state.scene.getObjectByName('b03PeTeacherProceduralFace')
  expect(face, 'B03 procedural face mounted').toBeTruthy()
  return face.material.uniforms
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ fillStyle: '', fillRect() {} }))
  blockFirebaseStudioRuntime()
})

afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount())
  await new Promise((resolve) => setTimeout(resolve, 50))
  blockFirebaseStudioRuntime()
  vi.restoreAllMocks()
  delete globalThis.IS_REACT_ACT_ENVIRONMENT
})

describe('mounted B03 face', () => {
  it('title mount (calmFace) turns the white eyes on and draws the identity eyes (no pinned recipe)', async () => {
    const u = await mountB03({ calmFace: true })
    expect(u.uCalmEyes.value).toBe(1)
    expect(u.uRecipeOn.value).toBe(0)
  })

  it('game mount (no calmFace) keeps the yellow-pupil face', async () => {
    const u = await mountB03({ calmFace: false })
    expect(u.uCalmEyes.value).toBe(0)
  })
})
