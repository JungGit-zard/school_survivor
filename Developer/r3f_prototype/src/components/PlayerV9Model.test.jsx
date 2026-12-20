import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'

const runtime = vi.hoisted(() => ({ scene: null, frame: null }))
vi.mock('react', async (importOriginal) => ({
  ...await importOriginal(),
  useMemo: (factory) => factory(),
  useRef: (current) => ({ current }),
  useEffect: (effect) => effect(),
}))
vi.mock('@react-three/fiber', () => ({ useFrame: (frame) => { runtime.frame = frame }, useThree: () => ({}) }))
vi.mock('@react-three/drei', () => ({ useGLTF: Object.assign(() => ({ scene: runtime.scene }), { preload: () => {} }) }))

import PlayerV9Model, { PLAYER_V9_RAW_HEIGHT, PLAYER_V9_RAW_MIN_Y, clonePlayerV9Scene, setPlayerV9Flash } from './PlayerV9Model.jsx'
import StudioTunedGroup, { applySavedStudioPartTunings, applyStudioTuning, findStudioPartByKey } from './StudioTunedGroup.jsx'
import { GRAPHICS_STUDIO_CATALOG } from '../lib/graphicsStudioConfig.js'
import { PLAYER_OUTLINE_THICKNESS, PLAYER_OUTLINE_THICKNESS_PREVIEW } from '../lib/playerV9Outline.js'

// Mount the component's returned group hierarchy with actual Three objects,
// then run its registered animation callback. No WebGL or Firebase writes.
function mountGroups(element) {
  if (!element) return null
  if (element.type === 'primitive') return element.props.object
  if (typeof element.type === 'function' && element.type !== StudioTunedGroup) return mountGroups(element.type(element.props))
  if (element.type !== 'group' && element.type !== 'mesh' && element.type !== StudioTunedGroup) {
    return element.props?.children ? mountGroups(element.props.children) : null
  }
  const group = element.type === 'mesh' ? new THREE.Mesh(undefined, element.props.material) : new THREE.Group()
  group.name = element.props.name ?? ''
  group.userData = { ...element.props.userData }
  if (element.props.position) group.position.fromArray(element.props.position)
  if (element.props.scale) group.scale.fromArray(element.props.scale)
  if (element.props.rotation) group.rotation.fromArray(element.props.rotation)
  if (typeof element.ref === 'function') element.ref(group)
  else if (element.ref) element.ref.current = group
  for (const child of [element.props.children].flat()) {
    const object = mountGroups(child)
    if (object) group.add(object)
  }
  return group
}

function renderPlayer(props = {}) {
  const groupRef = { current: null }
  const root = mountGroups(PlayerV9Model({ groupRef, movingRef: { current: true }, ...props }))
  return { root, groupRef, model: root.getObjectByName('player-v9-model'), studio: root.children[0] }
}

beforeEach(() => {
  // Supply only the canvas API needed by the real toonMat gradient factory.
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillRect() {} }) }) })
  runtime.scene = new THREE.Group()
  const body = new THREE.Group()
  body.name = 'grp_body'
  runtime.scene.add(body)
  for (const name of ['grp_head', 'grp_armL', 'grp_armR', 'grp_legL', 'grp_legR', 'grp_pack']) {
    const part = new THREE.Group()
    part.name = name
    body.add(part)
  }
  for (const name of ['Fringe_01', 'Fringe_02', 'Fringe_03', 'Hair_crown_flat_round_skull', 'Head_skin_broad_short_chin']) {
    const surface = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial())
    surface.name = name
    body.getObjectByName('grp_head').add(surface)
  }
})
afterEach(() => vi.unstubAllGlobals())

const componentsDir = path.dirname(fileURLToPath(import.meta.url))
const packageRoot = path.resolve(componentsDir, '../..')
const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8')

describe('Player v9 gameplay and Studio runtime model contract', () => {
  it('uses exactly 90 percent gameplay size while preserving preview size and the foot anchor', () => {
    const preview = renderPlayer().model
    const gameplay = renderPlayer({ gameplay: true }).model
    for (const axis of ['x', 'y', 'z']) expect(gameplay.scale[axis] / preview.scale[axis]).toBeCloseTo(0.9, 14)
    expect(PLAYER_V9_RAW_HEIGHT * gameplay.scale.y).toBeCloseTo(0.89244 * 0.9, 14)
    expect(gameplay.position.y + PLAYER_V9_RAW_MIN_Y * gameplay.scale.y).toBeCloseTo(-0.32, 14)
    expect(preview.position.y + PLAYER_V9_RAW_MIN_Y * preview.scale.y).toBeCloseTo(-0.32, 14)
    // 헐은 균일 배율이 아니라 축별 역산(1 + t / half-extent)이다. 픽스처 박스는 1x1x1이라
    // half-extent가 0.5이고, 표면 오프셋이 프리뷰 t/2 · 게임플레이 t로 떨어진다.
    const previewHull = preview.getObjectByName('Hair_crown_flat_round_skull_outline')
    const gameplayHull = gameplay.getObjectByName('Hair_crown_flat_round_skull_outline')
    expect((previewHull.scale.x - 1) * 0.5).toBeCloseTo(PLAYER_OUTLINE_THICKNESS_PREVIEW, 6)
    expect((gameplayHull.scale.x - 1) * 0.5).toBeCloseTo(PLAYER_OUTLINE_THICKNESS, 6)
  })

  it('draws hulls only outside the surface stencil and preserves source geometry and face material', () => {
    const original = runtime.scene.getObjectByName('Head_skin_broad_short_chin')
    const originalPositions = Array.from(original.geometry.attributes.position.array)
    const { model } = renderPlayer()
    const face = model.getObjectByName('Head_skin_broad_short_chin')
    const hull = face.children.find((child) => child.userData.studioRenderOutline)
    expect(hull.geometry).not.toBe(face.geometry)
    expect(Array.from(face.geometry.attributes.position.array)).toEqual(originalPositions)
    expect(face.material.color.equals(original.material.color)).toBe(true)
    expect(face.material.stencilRef).toBe(3)
    expect(face.material.stencilZPass).toBe(THREE.ReplaceStencilOp)
    expect(hull.material.side).toBe(THREE.BackSide)
    expect(hull.material.stencilRef).toBe(3)
    expect(hull.material.stencilFunc).toBe(THREE.NotEqualStencilFunc)
    expect(hull.material.depthTest).toBe(true)
    expect(hull.material.depthWrite).toBe(true) // 진한 헐 = 불투명 목록, 깊이 씀(lib/toon.js 규칙 3.9) — 몸(90) 뒤에 그린다
    const before = hull.scale.x
    applyStudioTuning(face, { outlineThickness: 1.5, outlineColor: '#112233', outlineOpacity: 0.7 })
    expect(hull.scale.x).toBeCloseTo(before * 1.06)
    expect(hull.material.color.getHexString()).toBe('112233')
    expect(hull.material.opacity).toBe(0.7)
  })

  it('keeps the copied v9 GLB (face texture as lossless WebP) as the only runtime player asset', () => {
    const assetPath = path.join(packageRoot, 'src/assets/models/PLAYER_v9_final.glb')
    const sourcePath = path.resolve(packageRoot, '../../Graphic_designer/game_resource_library/player_r3f_blender_20261003/10_v9_backpack_viewer/final/PLAYER_v9_final.glb')

    // The runtime GLB is the authored source with ONE change (2026-12-20, AUDIT gap 26): the 1024² face PNG is stored
    // as lossless WebP (EXT_texture_webp, pixel-identical, 389,120 → 312,828 bytes). Everything else is byte-for-byte.
    const parse = (file) => {
      const buffer = readFileSync(file)
      const jsonLength = buffer.readUInt32LE(12)
      const json = JSON.parse(buffer.toString('utf8', 20, 20 + jsonLength))
      const bin = 20 + jsonLength + 8
      const view = (index) => buffer.subarray(bin + (json.bufferViews[index].byteOffset ?? 0), bin + (json.bufferViews[index].byteOffset ?? 0) + json.bufferViews[index].byteLength)
      return { json, view }
    }
    const runtimeGlb = parse(assetPath)
    const authored = parse(sourcePath)
    expect(statSync(assetPath).size).toBe(312828)
    const faceImage = runtimeGlb.json.images.findIndex((image) => image.name === 'PLAYER_v9_face_surface_uv')
    expect(runtimeGlb.json.images[faceImage].mimeType).toBe('image/webp')
    expect(runtimeGlb.json.extensionsRequired).toEqual(['EXT_texture_webp'])
    expect(runtimeGlb.json.textures.filter((texture) => texture.extensions?.EXT_texture_webp?.source === faceImage)).toHaveLength(1)
    const webp = runtimeGlb.view(runtimeGlb.json.images[faceImage].bufferView)
    expect(webp.toString('latin1', 0, 4) + webp.toString('latin1', 8, 16)).toBe('RIFFWEBPVP8L') // lossless
    expect(1 + (webp.readUInt32LE(21) & 0x3fff)).toBe(1024) // width
    for (const key of ['nodes', 'meshes', 'materials', 'accessors', 'samplers', 'scenes', 'skins', 'animations']) {
      expect(runtimeGlb.json[key], key).toEqual(authored.json[key])
    }
    expect(runtimeGlb.json.bufferViews).toHaveLength(authored.json.bufferViews.length)
    for (let i = 0; i < authored.json.bufferViews.length; i += 1) {
      if (i === runtimeGlb.json.images[faceImage].bufferView) continue
      expect(Buffer.compare(runtimeGlb.view(i), authored.view(i)), `bufferView ${i}`).toBe(0)
    }
    expect(read('./PlayerV9Model.jsx')).toContain("import playerV9Url from '../assets/models/PLAYER_v9_final.glb?url'")
    expect(read('./PlayerV9Model.jsx')).not.toContain('player-image2-2026-08-29.glb')
  })

  it('preserves Studio/game tuning wrapper and maps v9 pivots used by existing actions', () => {
    const source = read('./PlayerV9Model.jsx')

    expect(source).toContain('<StudioTunedGroup itemId="player-v9">')
    expect(source).not.toContain('stablePartKeysOnly')
    expect(source).toContain("head: 'grp_head'")
    expect(source).toContain("slvL: 'grp_armL'")
    expect(source).toContain("slvR: 'grp_armR'")
    expect(source).toContain("legL: 'grp_legL'")
    expect(source).toContain("legR: 'grp_legR'")
    expect(source).toContain("bag: 'grp_pack'")
    expect(source).toContain('getActivePlayerArmAction(playerArmActionState')
    expect(source).toContain('getPlayerArmPose({ action: armAction, walkSwing: sw })')
    expect(source).toContain('bagSwingState.active')
  })

  it('keeps existing lantern action graphics and floor-visible shadow on v9 without title-source imports', () => {
    const source = read('./PlayerV9Model.jsx')

    expect(source).not.toContain("from './PlayerMesh.jsx'")
    expect(source).toContain('function PlayerV9LanternModel()')
    expect(source).toContain('PLAYER_V9_LANTERN_OFFSET')
    expect(source).toContain('p.slvR.updateWorldMatrix(true, false)')
    expect(source).toContain('modelRef.current.updateWorldMatrix(true, false)')
    expect(source).toContain('lanternRef.current.matrix.copy(modelRef.current.matrixWorld).invert().multiply(p.slvR.matrixWorld).multiply(PLAYER_V9_LANTERN_OFFSET)')
    expect(source).toContain("armAction?.type === 'lanternAim' || armAction?.type === 'lanternFlashlight'")
    expect(source).toContain('<PlayerV9LanternModel />')
    expect(source).toContain('PLAYER_V9_RAW_MIN_Y + 0.01')
  })

  it('keeps the old and v9 model identities separate in Studio', () => {
    const source = read('./PlayerV9Model.jsx')

    expect(source).toContain('<StudioTunedGroup itemId="player-v9">')
    expect(source).not.toContain('toneMapped = false')
    expect(source).not.toContain('studioPartId')
    const oldItem = GRAPHICS_STUDIO_CATALOG.find((item) => item.id === 'player')
    const v9Item = GRAPHICS_STUDIO_CATALOG.find((item) => item.id === 'player-v9')
    expect(oldItem.runtimePreviewComponent).toBe('PlayerMesh')
    expect(v9Item.runtimePreviewComponent).toBe('PlayerVisual')
    expect(v9Item.previewKind).toBe(oldItem.previewKind)
    expect(read('./GraphicsStudioPreview.jsx')).toContain("if (item.id === 'player') return <PlayerMesh")
  })

  it('documents verified v9 bounds and floor alignment for the existing gameplay collider', () => {
    const source = read('./PlayerV9Model.jsx')

    expect(source).toContain('PLAYER_V9_RAW_HEIGHT = 3.0900000194087625')
    expect(source).toContain('PLAYER_V9_RAW_MIN_Y = 0.014999999664723873')
    expect(source).toContain('PLAYER_V9_WORLD_HEIGHT = 3.35 * 0.2664')
    expect(source).toContain('PLAYER_V9_FLOOR_Y = -0.32 - PLAYER_V9_RAW_MIN_Y * PLAYER_V9_SCALE')
  })

  it.each([0, Math.PI / 2, Math.PI, -Math.PI / 2])('follows gameplay yaw %s while keeping world up vertical after animation', (yaw) => {
    const { root, groupRef, model } = renderPlayer()
    groupRef.current.rotation.y = yaw
    runtime.frame({ clock: { elapsedTime: 1 } }, 1 / 60)
    root.updateMatrixWorld(true)
    const forward = new THREE.Vector3(0, 0, 1).transformDirection(model.matrixWorld)
    const up = new THREE.Vector3(0, 1, 0).transformDirection(model.matrixWorld)
    expect(forward.x).toBeCloseTo(Math.sin(yaw), 10)
    expect(forward.y).toBeCloseTo(0, 10)
    expect(forward.z).toBeCloseTo(Math.cos(yaw), 10)
    expect(up.distanceTo(new THREE.Vector3(0, 1, 0))).toBeLessThan(1e-10)
  })

  it.each(['#fca8bc', '#f0606d', '#355ead', '#3258a6'])('preserves source linear color and sRGB face map for %s', (hex) => {
    const map = new THREE.Texture()
    map.colorSpace = THREE.SRGBColorSpace
    const sourceMaterial = new THREE.MeshStandardMaterial({ color: hex, map, alphaTest: 0.4, side: THREE.DoubleSide })
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 3, 1), sourceMaterial)
    mesh.name = 'palette-probe'
    runtime.scene.add(mesh)
    const { root } = renderPlayer()
    const cloned = root.getObjectByName('palette-probe').material
    expect(cloned).not.toBe(sourceMaterial)
    expect(cloned.isMeshToonMaterial).toBe(true)
    expect(cloned.color.toArray()).toEqual(sourceMaterial.color.toArray())
    expect(cloned.color.getHexString()).toBe(hex.slice(1))
    expect(cloned.map).toBe(map)
    expect(cloned.emissiveMap).toBe(map)
    expect(cloned.map.colorSpace).toBe(THREE.SRGBColorSpace)
    expect(cloned.alphaTest).toBe(0.4)
    expect(cloned.side).toBe(THREE.DoubleSide)
    expect(cloned.toneMapped).toBe(true)
    expect(cloned.emissive.toArray()).toEqual(sourceMaterial.emissive.toArray())
    cloned.color.set('#000000')
    expect(sourceMaterial.color.getHexString()).toBe(hex.slice(1))
  })

  it.each([0, Math.PI / 2, Math.PI, -Math.PI / 2])('does not apply another model version\'s saved transforms at yaw %s', (yaw) => {
    const { root, studio, groupRef } = renderPlayer()
    const saved = {
      'player::part::0.0.19.2.0.1.0': { rotationX: -48 },
      'player::group::0.0.19.0.0+0.0.19.2.0.1.0': { rotationY: 12 },
      'player::part::0.0.8.0.0': { positionZ: -0.59, scaleY: 1.72 },
      'player::part::0.0.11.0.0': { rotationX: 90 },
    }
    const before = JSON.stringify(saved)
    applySavedStudioPartTunings(studio, 'player-v9', saved, { materialTuning: false })
    groupRef.current.rotation.y = yaw
    runtime.frame({ clock: { elapsedTime: 1 } }, 1 / 60)
    root.updateMatrixWorld(true)
    const body = root.getObjectByName('grp_body')
    const up = new THREE.Vector3(0, 1, 0).transformDirection(body.matrixWorld)
    const forward = new THREE.Vector3(0, 0, 1).transformDirection(body.matrixWorld)
    expect(up.distanceTo(new THREE.Vector3(0, 1, 0))).toBeLessThan(1e-10)
    expect(forward.x).toBeCloseTo(Math.sin(yaw), 10)
    expect(forward.z).toBeCloseTo(Math.cos(yaw), 10)
    const lantern = root.getObjectByName('player-v9-lantern-0')
    expect(lantern.rotation.x).toBe(0)
    const fringe = root.getObjectByName('Fringe_01')
    expect(fringe.position.z).toBe(0)
    expect(fringe.scale.y).toBe(1)
    expect(JSON.stringify(saved)).toBe(before)
  })

  it('applies v9 numerical part and group tunings exactly to their selected surfaces', () => {
    const { root, studio } = renderPlayer()
    const lantern = root.getObjectByName('player-v9-lantern-0')
    const key = '0.2.0.0'
    expect(findStudioPartByKey(studio, key)).toBe(lantern)
    const saved = {
      [`player-v9::part::${key}`]: { rotationX: -48, scaleY: 1.72 },
      [`player-v9::group::${key}`]: { rotationY: 12, positionZ: -0.59 },
    }
    const before = JSON.stringify(saved)
    const baseZ = lantern.position.z
    applySavedStudioPartTunings(studio, 'player-v9', saved, { materialTuning: false })
    expect(lantern.rotation.x).toBeCloseTo(THREE.MathUtils.degToRad(-48), 10)
    expect(lantern.rotation.y).toBeCloseTo(THREE.MathUtils.degToRad(12), 10)
    expect(lantern.scale.y).toBe(1.72)
    expect(lantern.position.z).toBeCloseTo(baseZ - 0.59, 10)
    for (const axis of ['x', 'y', 'z']) expect(root.getObjectByName('grp_body').rotation[axis]).toBeCloseTo(0, 10)
    expect(JSON.stringify(saved)).toBe(before)
  })
})

describe('Player v9 hit flash', () => {
  it('flashes only GLB surfaces and restores them, skipping outlines, decals, the shadow and the lantern', () => {
    const surfaceMaterial = new THREE.MeshToonMaterial()
    const outlineMaterial = new THREE.MeshBasicMaterial()
    const decalMaterial = new THREE.MeshBasicMaterial({ transparent: true })
    const shadowMaterial = new THREE.MeshBasicMaterial({ transparent: true })
    const flashMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff })
    const geometry = new THREE.BoxGeometry(1, 1, 1)

    const glb = new THREE.Group()
    const surface = new THREE.Mesh(geometry, surfaceMaterial)
    const outline = new THREE.Mesh(geometry, outlineMaterial)
    outline.userData.studioRenderOutline = true
    const decal = new THREE.Mesh(geometry, decalMaterial)
    decal.userData.studioTextureDecal = true
    glb.add(surface, outline, decal)
    const modelGroup = new THREE.Group()
    const shadow = new THREE.Mesh(geometry, shadowMaterial)
    modelGroup.add(shadow, glb)

    setPlayerV9Flash(glb, flashMaterial, true)
    expect(surface.material).toBe(flashMaterial)
    expect(outline.material).toBe(outlineMaterial)
    expect(decal.material).toBe(decalMaterial)
    expect(shadow.material).toBe(shadowMaterial)

    setPlayerV9Flash(glb, flashMaterial, false)
    expect(surface.material).toBe(surfaceMaterial)
    expect(surface.userData.playerV9BaseMaterial).toBeUndefined()
  })

  it('lets a pose callback replace the walk animation and can drop the floor shadow (Nikuo bike pillion)', () => {
    const calls = []
    const pose = (parts, scene, t) => {
      calls.push([parts, scene, t])
      parts.legR.rotation.x = -1.2
    }
    const { model } = renderPlayer({ pose, shadow: false })
    expect(model.getObjectByName('player-v9-shadow')).toBeUndefined()
    runtime.frame({ clock: { elapsedTime: 2.5 } }, 1 / 60)
    expect(calls).toHaveLength(1)
    const [parts, scene, t] = calls[0]
    expect(t).toBe(2.5)
    expect(parts.legR.name).toBe('grp_legR')
    expect(scene.getObjectByName('grp_legR')).toBe(parts.legR)
    expect(parts.legR.rotation.x).toBe(-1.2) // the walk swing (movingRef true) did not overwrite it
    expect(parts.legL.rotation.x).toBeCloseTo(0, 12)
    // defaults are unchanged for every other caller
    expect(renderPlayer().model.getObjectByName('player-v9-shadow')).toBeTruthy()
  })

  it('drives the flash from the cloned GLB scene, not the model group with shadow and lantern', () => {
    const source = readFileSync(new URL('./PlayerV9Model.jsx', import.meta.url), 'utf8')
    expect(source).toContain('setPlayerV9Flash(scene, flashMat')
    expect(source).not.toContain('setPlayerV9Flash(modelRef.current')
  })
})

// AUDIT gap 19 (2026-12-20): one toon clone per GLB source material and one hull material per clone.
describe('Player v9 shared clone materials', () => {
  it('dedupes body clones by source material, shares one hull material, and keeps the thighs apart from the neck', () => {
    const scene = new THREE.Group()
    const skin = new THREE.MeshStandardMaterial({ name: 'face_skin', color: 0xf0c8b0 })
    const jacket = new THREE.MeshStandardMaterial({ name: 'jacket_red', color: 0xd42020 })
    for (const [name, material] of [['Neck', skin], ['Leg_L_thigh', skin], ['Leg_R_thigh', skin], ['Torso', jacket], ['Sleeve_L', jacket], ['Sleeve_R', jacket]]) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material)
      mesh.name = name
      scene.add(mesh)
    }
    const count = (root) => {
      const bodies = new Set(), hulls = new Set()
      root.traverse((o) => { if (o.isMesh) (o.userData.studioRenderOutline ? hulls : bodies).add(o.material) })
      return { bodies, hulls }
    }
    const plain = clonePlayerV9Scene(scene, true)
    const { bodies, hulls } = count(plain)
    // skin (neck) + skin (thighs, own legwear slot) + jacket = 3 body clones for 6 meshes; 6 hulls share 1 material.
    expect(bodies.size).toBe(3)
    expect(hulls.size).toBe(1)
    expect(plain.getObjectByName('Sleeve_L').material).toBe(plain.getObjectByName('Torso').material)
    expect(plain.getObjectByName('Leg_L_thigh').material).toBe(plain.getObjectByName('Leg_R_thigh').material)
    expect(plain.getObjectByName('Leg_L_thigh').material).not.toBe(plain.getObjectByName('Neck').material)
    expect(skin.color.getHex()).toBe(0xf0c8b0)

    // Winter outfit: the thighs become dark tights, the neck stays skin.
    const winter = clonePlayerV9Scene(scene, true, 'winter')
    expect(winter.getObjectByName('Leg_L_thigh').material.color.getHexString()).not.toBe(winter.getObjectByName('Neck').material.color.getHexString())
    expect(winter.getObjectByName('Neck').material.color.equals(plain.getObjectByName('Neck').material.color)).toBe(true)
  })
})
