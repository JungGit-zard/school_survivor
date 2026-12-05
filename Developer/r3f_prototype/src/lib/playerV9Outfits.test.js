import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import {
  PLAYER_V9_OUTFIT_DETAIL_IDS,
  addPlayerV9OutfitDetails,
  applyPlayerV9Outfit,
  getPlayerV9GarmentSlot,
  PLAYER_V9_DECAL_RULES,
  recolorPlayerV9DecalPixels,
  resolvePlayerOutfitId,
  resolvePlayerV9OutfitId,
  resolvePlayerV9DecalTargets,
} from './playerV9Outfits.js'
import { getRosariOutfitAccessoryColor, resolveRosariOutfit } from './rosariOutfits.js'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { clonePlayerV9Scene } from '../components/PlayerV9Model.jsx'
import { V9_BLOCK_FACE_MATERIALS, V9_BLOCK_HAIR_BOXES, applyPlayerV9BlockHair, applyPlayerV9BlockHead, blockifyPlayerV9HeadGeometry } from './playerV9BlockHead.js'

const WINTER = resolveRosariOutfit('winter').colors

// Mesh/material names exactly as authored in PLAYER_v9_final.glb.
const V9_SURFACES = [
  ['Torso_short_school_jacket', 'jacket_red'],
  ['Arm_L_continuous_sleeve', 'jacket_red'],
  ['Arm_L_cuff', 'shirt_white'],
  ['Skirt_simple_closed_A_line', 'skirt_blue'],
  ['Leg_L_sock', 'socks_white'],
  ['Leg_R_sock', 'socks_white'],
  ['Leg_L_thigh', 'face_skin'],
  ['Leg_R_thigh', 'face_skin'],
  ['Neck_short', 'face_skin'],
  ['Hand_L', 'hand_skin'],
  ['Hair_bob_back', 'pink_hair'],
  ['Head_skin_broad_short_chin', 'Face_skin_plain'],
  ['Shoe_L', 'shoes_blue'],
  ['Shoe_sole_L', 'shoe_sole_blue'],
  ['Backpack_main_rectangular', 'pack_blue'],
  ['Backpack_front_pocket', 'pack_pocket_blue'],
  ['Decal_source_uniform_front', 'Surface_source_uniform_front'],
]

function buildV9LikeScene() {
  const root = new THREE.Group()
  for (const [meshName, materialName] of V9_SURFACES) {
    const material = new THREE.MeshStandardMaterial({ color: 0x8899aa })
    material.name = materialName
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material)
    mesh.name = meshName
    root.add(mesh)
  }
  return root
}

function snapshotMaterials(root) {
  const out = []
  root.traverse((node) => {
    if (!node.isMesh) return
    const m = node.material
    out.push([node.name, m.name, m.color.getHex(), m.map?.uuid ?? null, m.emissiveMap?.uuid ?? null, m.stencilRef, m.version])
  })
  return out
}

// The real PLAYER_v9_final.glb node tree (names, TRS, mesh positions + indices), no textures,
// so outfit details are checked against the shipped shape rather than a hand-made fixture.
const V9_GLB = (() => {
  const glb = readFileSync(path.join(process.cwd(), 'src/assets/models/PLAYER_v9_final.glb'))
  const jsonLength = glb.readUInt32LE(12)
  return { glb, gltf: JSON.parse(glb.toString('utf8', 20, 20 + jsonLength)), binStart: 20 + jsonLength + 8 }
})()

function readAccessor(index) {
  const { glb, gltf, binStart } = V9_GLB
  const accessor = gltf.accessors[index]
  const view = gltf.bufferViews[accessor.bufferView]
  const start = binStart + (view.byteOffset || 0) + (accessor.byteOffset || 0)
  if (accessor.type === 'VEC3') {
    const stride = view.byteStride || 12
    const out = new Float32Array(accessor.count * 3)
    for (let i = 0; i < accessor.count; i += 1) for (let k = 0; k < 3; k += 1) out[i * 3 + k] = glb.readFloatLE(start + i * stride + k * 4)
    return out
  }
  const size = accessor.componentType === 5125 ? 4 : 2
  return Array.from({ length: accessor.count }, (_, i) => (size === 4 ? glb.readUInt32LE(start + i * 4) : glb.readUInt16LE(start + i * 2)))
}

function buildV9GlbScene() {
  const { gltf } = V9_GLB
  const build = (index) => {
    const node = gltf.nodes[index]
    let object
    if (node.mesh !== undefined) {
      const primitives = gltf.meshes[node.mesh].primitives
      const geometries = primitives.map((primitive) => {
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(readAccessor(primitive.attributes.POSITION), 3))
        if (primitive.indices !== undefined) geometry.setIndex(readAccessor(primitive.indices))
        // the clone path (clonePlayerV9Scene) turns the head skin into the block face before anything is
        // attached, so the fixture does too
        const materialName = gltf.materials[primitive.material].name
        return V9_BLOCK_FACE_MATERIALS.includes(materialName) ? blockifyPlayerV9HeadGeometry(geometry, materialName) : geometry
      })
      const material = new THREE.MeshStandardMaterial()
      material.name = gltf.materials[primitives[0].material].name
      object = new THREE.Mesh(geometries[0], material)
      object.userData.extraGeometries = geometries.slice(1)
    } else {
      object = new THREE.Group()
    }
    object.name = node.name
    if (node.translation) object.position.fromArray(node.translation)
    if (node.rotation) object.quaternion.fromArray(node.rotation)
    if (node.scale) object.scale.fromArray(node.scale)
    for (const child of node.children || []) object.add(build(child))
    return object
  }
  const root = new THREE.Group()
  for (const index of gltf.scenes[0].nodes) root.add(build(index))
  applyPlayerV9BlockHair(root) // the clone path's block hair (playerV9BlockHead.js)
  return root
}

// Surface samples (vertices + a barycentric grid on every triangle) of the v9 hair and face, in
// grp_head space (their nodes are pure translations under grp_head).
function v9HeadSurfaceSamples(head) {
  const out = []
  for (const child of head.children) {
    if (!child.isMesh || !/Fringe|Hair|Head_skin/.test(child.name)) continue
    for (const geometry of [child.geometry, ...(child.userData.extraGeometries || [])]) {
      const position = geometry.attributes.position
      const index = geometry.index ? geometry.index.array : Array.from({ length: position.count }, (_, i) => i)
      const v = (i) => new THREE.Vector3().fromBufferAttribute(position, i).add(child.position)
      for (let t = 0; t < index.length; t += 3) {
        const [a, b, c] = [v(index[t]), v(index[t + 1]), v(index[t + 2])]
        const n = 6
        for (let i = 0; i <= n; i += 1) {
          for (let j = 0; j <= n - i; j += 1) {
            const u = i / n; const w = j / n
            out.push(a.clone().multiplyScalar(1 - u - w).addScaledVector(b, u).addScaledVector(c, w))
          }
        }
      }
    }
  }
  return out
}

beforeEach(() => {
  // toonMat's gradient factory needs only fillRect; no 2D getImageData => decals are skipped.
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillRect() {} }) }) })
})
afterEach(() => vi.unstubAllGlobals())

describe('v9 player outfit (동복)', () => {
  it('resolves titleSettings.playerOutfit with absent/unknown => default', () => {
    expect(resolvePlayerOutfitId('winter')).toBe('winter')
    expect(resolvePlayerOutfitId('default')).toBe('default')
    expect(resolvePlayerOutfitId(undefined)).toBe('default')
    expect(resolvePlayerOutfitId('summer')).toBe('default')
  })

  it('maps only garments; hair, face, skin, hands, shoes and bag are untouched slots', () => {
    expect(getPlayerV9GarmentSlot('Torso_short_school_jacket', 'jacket_red')).toBe('blazer')
    expect(getPlayerV9GarmentSlot('Leg_L_thigh', 'face_skin')).toBe('legwear')
    expect(getPlayerV9GarmentSlot('Neck_short', 'face_skin')).toBeNull()
    for (const name of ['hand_skin', 'pink_hair', 'Face_skin_plain', 'shoes_blue', 'shoe_sole_blue', 'pack_blue', 'pack_pocket_blue']) {
      expect(getPlayerV9GarmentSlot('X', name)).toBeNull()
    }
  })

  it('winter recolors blazer, cuffs, skirt and tights with the shared room palette', () => {
    const root = buildV9LikeScene()
    const before = new Map(snapshotMaterials(root).map((row) => [row[0], row[2]]))
    applyPlayerV9Outfit(root, 'winter')
    const hex = (name) => `#${root.getObjectByName(name).material.color.getHexString()}`
    expect(hex('Torso_short_school_jacket')).toBe(WINTER.blazer)
    expect(hex('Arm_L_continuous_sleeve')).toBe(WINTER.blazer)
    expect(hex('Arm_L_cuff')).toBe(WINTER.shirt)
    expect(hex('Skirt_simple_closed_A_line')).toBe(WINTER.skirt)
    for (const leg of ['Leg_L_sock', 'Leg_R_sock', 'Leg_L_thigh', 'Leg_R_thigh']) expect(hex(leg)).toBe(WINTER.legwear)
    for (const name of ['Neck_short', 'Hand_L', 'Hair_bob_back', 'Head_skin_broad_short_chin', 'Shoe_L', 'Shoe_sole_L', 'Backpack_main_rectangular', 'Backpack_front_pocket', 'Decal_source_uniform_front']) {
      expect(root.getObjectByName(name).material.color.getHex()).toBe(before.get(name))
    }
  })

  it('default outfit leaves a cloned v9 scene byte-for-byte identical to the pre-outfit clone', () => {
    const source = buildV9LikeScene()
    const plain = snapshotMaterials(clonePlayerV9Scene(source, true))
    const defaulted = snapshotMaterials(clonePlayerV9Scene(source, true, 'default'))
    const unknown = snapshotMaterials(clonePlayerV9Scene(source, true, 'nope'))
    // uuids differ per clone, so compare everything except them; colors/versions must match exactly.
    const strip = (rows) => rows.map(([n, m, c, map, em, s, v]) => [n, m, c, map === null, em === null, s, v])
    expect(strip(defaulted)).toEqual(strip(plain))
    expect(strip(unknown)).toEqual(strip(plain))
    expect(applyPlayerV9Outfit(buildV9LikeScene(), 'default')).toEqual([])
  })

  it('winter on the real clone path recolors per-clone materials and never the source GLB materials', () => {
    const source = buildV9LikeScene()
    const sourceColors = snapshotMaterials(source).map((row) => row[2])
    const winter = clonePlayerV9Scene(source, false, 'winter')
    expect(`#${winter.getObjectByName('Torso_short_school_jacket').material.color.getHexString()}`).toBe(WINTER.blazer)
    expect(snapshotMaterials(source).map((row) => row[2])).toEqual(sourceColors)
    const outline = winter.getObjectByName('Torso_short_school_jacket_outline')
    expect(outline.userData.studioRenderOutline).toBe(true)
    expect(outline.material.color.getHex()).not.toBe(winter.getObjectByName('Torso_short_school_jacket').material.color.getHex())
  })

  it('decal remap: tie -> navy, lapels -> blazer, buttons -> gold, shirt white and alpha kept', () => {
    const texel = (r, g, b, a = 255) => [r, g, b, a]
    const data = new Uint8ClampedArray([
      ...texel(212, 32, 32), ...texel(246, 184, 26), ...texel(255, 210, 50),
      ...texel(250, 247, 240), ...texel(255, 248, 241), ...texel(212, 32, 32, 0),
    ])
    const targets = resolvePlayerV9DecalTargets(PLAYER_V9_DECAL_RULES.Surface_source_uniform_front, 'winter')
    expect(recolorPlayerV9DecalPixels(data, targets)).toBe(3)
    const rgbHex = (i) => `#${[0, 1, 2].map((k) => data[i * 4 + k].toString(16).padStart(2, '0')).join('')}`
    expect(rgbHex(0)).toBe(WINTER.blazer)
    expect(rgbHex(1)).toBe(WINTER.tie)
    expect(rgbHex(2)).toBe('#e6b04a')
    expect(Array.from(data.slice(12, 20))).toEqual([250, 247, 240, 255, 255, 248, 241, 255])
    expect(Array.from(data.slice(20, 24))).toEqual([212, 32, 32, 0])
    expect(resolvePlayerV9DecalTargets(PLAYER_V9_DECAL_RULES.Surface_source_uniform_front, 'default')).toEqual([])
  })

  it('swaps decal maps through a shared cached texture without mutating the GLB texture source', () => {
    const pixels = { data: new Uint8ClampedArray([246, 184, 26, 255]) }
    const ctx = { fillRect() {}, drawImage() {}, getImageData: () => pixels, putImageData: vi.fn() }
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
    const sourceTexture = new THREE.Texture({ width: 1, height: 1 })
    const sourceData = sourceTexture.source
    const make = () => {
      const material = new THREE.MeshToonMaterial({ map: sourceTexture, emissiveMap: sourceTexture })
      material.name = 'Surface_source_uniform_front'
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), material)
      mesh.name = 'Decal_source_uniform_front'
      const root = new THREE.Group(); root.add(mesh)
      return mesh
    }
    const a = make(); const b = make()
    applyPlayerV9Outfit(a.parent, 'winter')
    applyPlayerV9Outfit(b.parent, 'winter')
    expect(a.material.map).not.toBe(sourceTexture)
    expect(a.material.emissiveMap).toBe(a.material.map)
    expect(b.material.map).toBe(a.material.map)
    expect(sourceTexture.source).toBe(sourceData)
    expect(ctx.putImageData).toHaveBeenCalledTimes(1)
    expect(`#${Array.from(pixels.data.slice(0, 3)).map((v) => v.toString(16).padStart(2, '0')).join('')}`).toBe(WINTER.tie)
  })
})

// ── Stage-clear outfits on v9 (finished 2026-11-29): v9 is the default gameplay player, so it
// wears every wardrobe look — palette + the same silhouette details the room shows.
describe('v9 player outfit (stage-clear outfits)', () => {
  it('knows and renders every wardrobe id', () => {
    for (const id of ['raincoat', 'gym', 'apron', 'grad', 'prefect', 'sportsDay', 'labcoat', 'pajama', 'kendo', 'baseball', 'marchingBand', 'library', 'santa']) {
      expect(resolvePlayerOutfitId(id)).toBe(id)
      expect(resolvePlayerV9OutfitId(id)).toBe(id)
    }
    expect(resolvePlayerV9OutfitId('winter')).toBe('winter')
    expect(resolvePlayerV9OutfitId('nope')).toBe('default')
  })

  it.each(['raincoat', 'gym'])('%s recolors the v9 garments from the shared palette and leaves hair, skin, shoes and bag alone', (id) => {
    const colors = resolveRosariOutfit(id).colors
    const root = buildV9LikeScene()
    const before = new Map(snapshotMaterials(root).map((row) => [row[0], row[2]]))
    applyPlayerV9Outfit(root, id)
    const hex = (name) => `#${root.getObjectByName(name).material.color.getHexString()}`
    const expectSlot = (name, slot) => expect(hex(name), `${id} ${name}`).toBe(colors[slot] ?? `#${before.get(name).toString(16).padStart(6, '0')}`)
    expectSlot('Torso_short_school_jacket', 'blazer')
    expectSlot('Arm_L_continuous_sleeve', 'blazer')
    expectSlot('Arm_L_cuff', 'shirt')
    expectSlot('Skirt_simple_closed_A_line', 'skirt')
    for (const leg of ['Leg_L_sock', 'Leg_R_sock', 'Leg_L_thigh', 'Leg_R_thigh']) expectSlot(leg, 'legwear')
    for (const name of ['Neck_short', 'Hand_L', 'Hair_bob_back', 'Head_skin_broad_short_chin', 'Shoe_L', 'Shoe_sole_L', 'Backpack_main_rectangular', 'Backpack_front_pocket']) {
      expect(root.getObjectByName(name).material.color.getHex(), `${id} ${name}`).toBe(before.get(name))
    }
  })

  it('raincoat turns the skirt into the coat hem and keeps the legs; gym turns the skirt and legs navy; sports day gives navy shorts over bare legs', () => {
    const raincoat = buildV9LikeScene()
    const legBefore = raincoat.getObjectByName('Leg_L_thigh').material.color.getHex()
    applyPlayerV9Outfit(raincoat, 'raincoat')
    // Approved redesign (Terry 2026-11-14): one long mustard coat, its hem a step darker.
    expect(`#${raincoat.getObjectByName('Skirt_simple_closed_A_line').material.color.getHexString()}`).toBe('#b8931f')
    expect(raincoat.getObjectByName('Leg_L_thigh').material.color.getHex()).toBe(legBefore)
    const sportsDay = buildV9LikeScene()
    applyPlayerV9Outfit(sportsDay, 'sportsDay')
    expect(`#${sportsDay.getObjectByName('Skirt_simple_closed_A_line').material.color.getHexString()}`).toBe('#1f2a4d')
    expect(sportsDay.getObjectByName('Leg_L_thigh').material.color.getHex()).toBe(legBefore)
    const gym = buildV9LikeScene()
    applyPlayerV9Outfit(gym, 'gym')
    expect(`#${gym.getObjectByName('Skirt_simple_closed_A_line').material.color.getHexString()}`).toBe('#1b3f8c')
    expect(`#${gym.getObjectByName('Leg_L_thigh').material.color.getHexString()}`).toBe('#1b3f8c')
  })

  it('decal remap: gym paints the drawn tie and buttons into the white jersey; raincoat makes them the dark closure', () => {
    const front = PLAYER_V9_DECAL_RULES.Surface_source_uniform_front
    const target = (id, rgb) => resolvePlayerV9DecalTargets(front, id).find((entry) => entry.from.join() === rgb.join())?.to
    expect(target('gym', [246, 184, 26])).toEqual([242, 244, 248]) // tie body -> jersey
    expect(target('gym', [255, 210, 50])).toEqual([242, 244, 248]) // buttons -> jersey
    expect(target('gym', [212, 32, 32])).toEqual([242, 244, 248]) // lapels -> jersey
    expect(target('raincoat', [246, 184, 26])).toEqual([143, 111, 28]) // tie -> closure #8f6f1c
    expect(target('raincoat', [212, 32, 32])).toEqual([201, 162, 39]) // lapels -> coat #c9a227
  })

  it('the default uniform and 동복 add no details', () => {
    for (const id of ['default', 'winter']) {
      expect(addPlayerV9OutfitDetails(buildV9GlbScene(), id), id).toEqual([])
    }
  })

  it.each(Object.keys(PLAYER_V9_OUTFIT_DETAIL_IDS))('%s puts its room details on the real v9 nodes, room colors, <=100 tris', (id) => {
    const scene = buildV9GlbScene()
    const added = addPlayerV9OutfitDetails(scene, id)
    // Every detail is one of the room's details for the same outfit (same id => same color source).
    expect(added.map((mesh) => mesh.name)).toEqual(PLAYER_V9_OUTFIT_DETAIL_IDS[id].map((detail) => `outfit_${id}_${detail}`))
    for (const detail of PLAYER_V9_OUTFIT_DETAIL_IDS[id]) expect(resolveRosariOutfit(id).accessories, detail).toContain(detail)
    let triangles = 0
    for (const mesh of added) {
      const detail = mesh.name.slice(`outfit_${id}_`.length)
      expect(`#${mesh.material.color.getHexString()}`, mesh.name).toBe(getRosariOutfitAccessoryColor(detail))
      expect(mesh.material).toBeInstanceOf(THREE.MeshToonMaterial)
      expect(mesh.material.stencilRef).toBe(3)
      expect(mesh.userData.ownedGeometry).toBe(true)
      expect(mesh.parent?.parent, mesh.name).toBeTruthy() // attached inside the model, not at its root
      const count = (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3
      expect(count, mesh.name).toBeGreaterThan(0)
      triangles += count
    }
    expect(triangles).toBeLessThanOrEqual(100)
  })

  it('applyPlayerV9Outfit attaches the details before the clone path builds outlines, so each gets its own hull', () => {
    const scene = buildV9GlbScene()
    const applied = applyPlayerV9Outfit(scene, 'raincoat')
    expect(applied.filter((row) => row.slot === 'detail').map((row) => row.mesh)).toEqual(PLAYER_V9_OUTFIT_DETAIL_IDS.raincoat.map((d) => `outfit_raincoat_${d}`))
    const cloned = clonePlayerV9Scene(buildV9GlbScene(), true, 'raincoat')
    const hood = cloned.getObjectByName('outfit_raincoat_hood')
    expect(hood.children.some((child) => child.userData.studioRenderOutline)).toBe(true)
  })

  // Same check as the room's hood/scarf test: a shell sized to a bounding box can still let the
  // hair poke through, so every hair/face surface sample inside the shell's height must sit
  // inside it (rays from the head axis must hit the shell beyond the sample), except where the
  // face window is deliberately open.
  // Minimum hair/face samples each head detail must cover: the santa cone, the two goggle lenses
  // (a small patch of the fringe top) and the bear ears (on the hood, above the hair: nothing to
  // cover, nothing may poke through) span far less of the head than a shell round it.
  // Block head (2026-12-04): the santa cone now starts above the flat hair top, so like the bear ears it
  // has nothing under it to cover; it is still checked that nothing pokes through.
  const MIN_COVERED = { santaHat: -1, labcoatGoggleStrap: 100, labcoatGoggles: 0, pajamaBearEars: -1 }
  it.each([
    ['raincoat', 'hood'], ['apron', 'headScarf'], ['grad', 'capCrown'], ['sportsDay', 'headband'], ['santa', 'santaHatBrim'], ['santa', 'santaHat'],
    ['labcoat', 'labcoatGoggleStrap'], ['labcoat', 'labcoatGoggles'], ['pajama', 'pajamaHood'], ['pajama', 'pajamaBearEars'],
    ['baseball', 'baseballCapCrown'], ['marchingBand', 'bandShako'],
  ])('%s %s encloses the v9 hair it spans', (id, detail) => {
    const scene = buildV9GlbScene()
    const shell = addPlayerV9OutfitDetails(scene, id).find((mesh) => mesh.name === `outfit_${id}_${detail}`)
    const head = scene.getObjectByName('grp_head')
    const solid = new THREE.Mesh(shell.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    shell.geometry.computeBoundingBox()
    const { min, max } = shell.geometry.boundingBox
    const ray = new THREE.Raycaster()
    let covered = 0
    for (const point of v9HeadSurfaceSamples(head)) {
      if (point.y < min.y || point.y > max.y) continue
      const direction = new THREE.Vector3(point.x, 0, point.z - 0.05)
      const distance = direction.length()
      if (distance < 1e-6) continue
      ray.set(new THREE.Vector3(0, point.y, 0.05), direction.normalize())
      const hit = ray.intersectObject(solid, false)[0]
      if (!hit) continue // open face window
      expect(hit.distance, `${detail}: hair at ${point.toArray().map((n) => n.toFixed(3))} pokes through`).toBeGreaterThan(distance + 0.005)
      covered += 1
    }
    expect(covered).toBeGreaterThan(MIN_COVERED[detail] ?? 200)
  })

  it('santa: fur hem wraps the real skirt hem, belt clears the torso, sack sits behind the backpack and below the hair', () => {
    const scene = buildV9GlbScene()
    const added = addPlayerV9OutfitDetails(scene, 'santa')
    const byName = (detail) => added.find((mesh) => mesh.name === `outfit_santa_${detail}`)
    const skirt = scene.getObjectByName('Skirt_simple_closed_A_line')
    expect(byName('santaHemFur').parent).toBe(skirt)
    // every skirt-bottom vertex is inside the hem band (skirt mesh space)
    const position = skirt.geometry.attributes.position
    let minY = Infinity
    for (let i = 0; i < position.count; i += 1) minY = Math.min(minY, position.getY(i))
    const hemBox = new THREE.Box3().setFromBufferAttribute(byName('santaHemFur').geometry.attributes.position)
    const skirtBottom = new THREE.Box3()
    for (let i = 0; i < position.count; i += 1) if (position.getY(i) <= minY + 1e-4) skirtBottom.expandByPoint(new THREE.Vector3().fromBufferAttribute(position, i))
    expect(hemBox.min.x).toBeLessThan(skirtBottom.min.x - 0.02)
    expect(hemBox.max.x).toBeGreaterThan(skirtBottom.max.x + 0.02)
    expect(hemBox.min.z).toBeLessThan(skirtBottom.min.z - 0.02)
    expect(hemBox.max.z).toBeGreaterThan(skirtBottom.max.z + 0.02)
    expect(hemBox.min.y).toBeLessThan(minY)
    // belt (grp_body) is outside the torso box x ±0.445, z −0.12..0.58
    const belt = new THREE.Box3().setFromBufferAttribute(byName('santaBelt').geometry.attributes.position)
    expect(belt.max.x).toBeGreaterThan(0.445)
    expect(belt.max.z).toBeGreaterThan(0.58)
    expect(belt.min.z).toBeLessThan(-0.12)
    // sack in model space: behind the backpack's back face, below the hair bottom
    scene.updateMatrixWorld(true)
    for (const detail of ['santaSack', 'santaSackTie']) {
      const box = new THREE.Box3().setFromObject(byName(detail))
      expect(byName(detail).parent.name).toBe('grp_pack')
      expect(box.max.y, detail).toBeLessThan(1.95)
      expect(box.max.z, detail).toBeLessThan(-0.44)
    }
  })

  it('labcoat: the coat tail flares from the real skirt hem to the knee, open at the front; buttons and pen sit on the coat front', () => {
    const scene = buildV9GlbScene()
    const added = addPlayerV9OutfitDetails(scene, 'labcoat')
    const byName = (detail) => added.find((mesh) => mesh.name === `outfit_labcoat_${detail}`)
    const skirt = scene.getObjectByName('Skirt_simple_closed_A_line')
    const tail = byName('labcoatTail')
    expect(tail.parent).toBe(skirt)
    const position = skirt.geometry.attributes.position
    let minY = Infinity
    for (let i = 0; i < position.count; i += 1) minY = Math.min(minY, position.getY(i))
    const skirtBottom = new THREE.Box3()
    for (let i = 0; i < position.count; i += 1) if (position.getY(i) <= minY + 1e-4) skirtBottom.expandByPoint(new THREE.Vector3().fromBufferAttribute(position, i))
    const tailBox = new THREE.Box3().setFromBufferAttribute(tail.geometry.attributes.position)
    expect(tailBox.min.x).toBeLessThan(skirtBottom.min.x - 0.02)
    expect(tailBox.max.x).toBeGreaterThan(skirtBottom.max.x + 0.02)
    expect(tailBox.min.z).toBeLessThan(skirtBottom.min.z - 0.02)
    expect(tailBox.max.y).toBeGreaterThan(minY) // overlaps the hem
    expect(tailBox.min.y).toBeLessThan(minY - 0.2) // reaches the knee
    // 8-sided hem, front segment open => 7 quads
    expect(tail.geometry.attributes.position.count / 3).toBe(14)
    // no tail triangle crosses the front centre line (x = 0, in front of the hem center)
    const p = tail.geometry.attributes.position
    for (let t = 0; t < p.count; t += 3) {
      const xs = [p.getX(t), p.getX(t + 1), p.getX(t + 2)]
      const zs = [p.getZ(t), p.getZ(t + 1), p.getZ(t + 2)]
      if (Math.min(...zs) > 0.4) expect(Math.min(...xs) < -0.01 && Math.max(...xs) > 0.01, `front triangle ${t / 3}`).toBe(false)
    }
    // front details on the jacket front (z 0.58), between the drawn tie and the front straps (|x| < 0.247)
    for (const detail of ['labcoatButtons', 'labcoatPocket', 'labcoatPen']) {
      const box = new THREE.Box3().setFromBufferAttribute(byName(detail).geometry.attributes.position)
      expect(box.min.z, detail).toBeGreaterThan(0.58)
      expect(box.max.z, detail).toBeLessThan(0.66)
      expect(Math.max(-box.min.x, box.max.x), detail).toBeLessThan(0.247)
      expect(box.min.y, detail).toBeGreaterThan(1.2)
    }
  })

  it('pajama: slippers cover each shoe on the swinging leg, the pillow rides on the left arm', () => {
    const scene = buildV9GlbScene()
    const added = addPlayerV9OutfitDetails(scene, 'pajama')
    const byName = (detail) => added.find((mesh) => mesh.name === `outfit_pajama_${detail}`)
    for (const [detail, shoeName] of [['pajamaSlipperLeft', 'Shoe_L'], ['pajamaSlipperRight', 'Shoe_R']]) {
      const shoe = scene.getObjectByName(shoeName)
      expect(byName(detail).parent).toBe(shoe)
      const shoeBox = new THREE.Box3().setFromBufferAttribute(shoe.geometry.attributes.position)
      const slipper = new THREE.Box3().setFromBufferAttribute(byName(detail).geometry.attributes.position)
      expect(slipper.min.x, detail).toBeLessThan(shoeBox.min.x)
      expect(slipper.max.x, detail).toBeGreaterThan(shoeBox.max.x)
      expect(slipper.max.y, detail).toBeGreaterThan(shoeBox.max.y)
      expect(slipper.min.z, detail).toBeLessThan(shoeBox.min.z)
      expect(slipper.max.z, detail).toBeGreaterThan(shoeBox.max.z)
      expect(slipper.min.y, detail).toBeGreaterThanOrEqual(0.015) // the sole bottom: never below the floor
    }
    expect(byName('pajamaPillow').parent.name).toBe('grp_armL')
  })

  it('library glasses sit in front of the v9 face, below the fringe; the big band drum sits on the chest', () => {
    const scene = buildV9GlbScene()
    const glasses = addPlayerV9OutfitDetails(scene, 'library').find((mesh) => mesh.name === 'outfit_library_libraryGlasses')
    const face = scene.getObjectByName('Head_skin_broad_short_chin')
    const facePoints = []
    for (const geometry of [face.geometry, ...(face.userData.extraGeometries || [])]) {
      const p = geometry.attributes.position
      for (let i = 0; i < p.count; i += 1) facePoints.push(new THREE.Vector3().fromBufferAttribute(p, i).add(face.position))
    }
    const position = glasses.geometry.attributes.position
    for (let i = 0; i < position.count; i += 1) {
      const p = new THREE.Vector3().fromBufferAttribute(position, i)
      const near = facePoints.filter((v) => Math.abs(v.x - p.x) < 0.07 && Math.abs(v.y - p.y) < 0.07)
      expect(p.z, `glasses vertex ${p.toArray().map((n) => n.toFixed(3))}`).toBeGreaterThan(Math.max(...near.map((v) => v.z)))
    }
    glasses.geometry.computeBoundingBox()
    expect(glasses.geometry.boundingBox.max.y).toBeLessThan(0.535) // fringe bottom in grp_head space
    // drum (grp_body = model space, Terry 2026-12-03): ≥1.4× the first waist drum (r 0.2), on the chest
    // (above the torso hem 1.2), below the chin, in front of the jacket, painted braid and front straps.
    const bandScene = buildV9GlbScene()
    const band = addPlayerV9OutfitDetails(bandScene, 'marchingBand')
    bandScene.updateMatrixWorld(true)
    const strapFront = Math.max(...['Backpack_strap_front_L', 'Backpack_strap_front_R'].map((n) => new THREE.Box3().setFromObject(bandScene.getObjectByName(n)).max.z))
    const chinY = new THREE.Box3().setFromObject(bandScene.getObjectByName('Head_skin_broad_short_chin')).min.y
    const braid = new THREE.Box3().setFromBufferAttribute(band.find((mesh) => mesh.name === 'outfit_marchingBand_bandBraid').geometry.attributes.position)
    for (const name of ['bandDrum', 'bandDrumHead']) {
      const box = new THREE.Box3().setFromBufferAttribute(band.find((mesh) => mesh.name === `outfit_marchingBand_${name}`).geometry.attributes.position)
      expect(box.max.x - box.min.x, name).toBeGreaterThan(0.2 * 2 * 1.4 * Math.cos(Math.PI / 8))
      expect(box.min.y, name).toBeGreaterThan(1.3)
      expect(box.max.y, name).toBeLessThan(chinY - 0.2)
      expect(box.min.z, name).toBeGreaterThan(Math.max(0.58, braid.max.z, strapFront))
      expect(Math.max(-box.min.x, box.max.x), name).toBeLessThan(0.36) // inner sleeve edge |x| 0.2 sits behind (z ≤ 0.395)
    }
  })

  it('hand props hang from the right hand and stay above the floor', () => {
    for (const [id, details] of [['raincoat', ['umbrellaCanopy', 'umbrellaTip']], ['apron', ['ladleHandle', 'ladleBowl']], ['grad', ['diplomaScroll']], ['labcoat', ['labcoatFlask', 'labcoatFlaskNeck']],
      ['kendo', ['kendoShinaiGrip', 'kendoShinai', 'kendoShinaiTip']], ['marchingBand', ['bandDrumstick']], ['library', ['libraryBook', 'libraryPages']]]) {
      const scene = buildV9GlbScene()
      scene.updateMatrixWorld(true)
      for (const mesh of addPlayerV9OutfitDetails(scene, id).filter((m) => details.some((d) => m.name.endsWith(d)))) {
        expect(mesh.parent.name).toBe('grp_armR')
        mesh.updateMatrixWorld(true)
        const box = new THREE.Box3().setFromObject(mesh)
        expect(box.min.y, mesh.name).toBeGreaterThan(0.015) // v9 sole bottom
        // within reach of the hand (Hand_R center x 0.69, y 1.163 in model space)
        expect(box.max.y, mesh.name).toBeLessThan(1.6)
        expect(Math.abs((box.min.x + box.max.x) / 2 - 0.69), mesh.name).toBeLessThan(0.3)
      }
    }
  })
})

// ── Block face (Terry 2026-12-04: "중간 모델처럼 블록형으로 좀 펴라") ─────────────────────────────
describe('v9 block face (playerV9BlockHead.js)', () => {
  const rawHeadPrimitives = () => {
    const { gltf } = V9_GLB
    const node = gltf.nodes.find((entry) => entry.name === 'Head_skin_broad_short_chin')
    return gltf.meshes[node.mesh].primitives.map((primitive) => {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(readAccessor(primitive.attributes.POSITION), 3))
      geometry.setIndex(readAccessor(primitive.indices))
      return { geometry, materialName: gltf.materials[primitive.material].name }
    })
  }

  it('keeps every vertex, triangle and index and leaves the source geometry untouched', () => {
    for (const { geometry, materialName } of rawHeadPrimitives()) {
      const before = Array.from(geometry.attributes.position.array)
      const block = blockifyPlayerV9HeadGeometry(geometry, materialName)
      expect(block).not.toBe(geometry)
      expect(block.attributes.position.count, materialName).toBe(geometry.attributes.position.count)
      expect(Array.from(block.index.array), materialName).toEqual(Array.from(geometry.index.array))
      expect(Array.from(geometry.attributes.position.array), materialName).toEqual(before)
    }
  })

  it('the face is one flat front plane below the fringe line, facing straight forward, with a square jaw', () => {
    const face = rawHeadPrimitives().find((p) => p.materialName === 'Face_source_surface_uv')
    const block = blockifyPlayerV9HeadGeometry(face.geometry, face.materialName)
    const p = block.attributes.position
    const n = block.attributes.normal
    let flat = 0
    for (let i = 0; i < p.count; i += 1) {
      if (p.getY(i) > 0.16) continue
      expect(p.getZ(i), `vertex ${i}`).toBeCloseTo(0.44, 5)
      if (p.getY(i) <= 0) expect(n.getZ(i), `normal ${i}`).toBeGreaterThan(0.99) // the visible face, below the fringe
      flat += 1
    }
    expect(flat).toBeGreaterThan(60)
    // jaw rows reach the full half width (the original tapered to 0.32 at the chin)
    let chinHalf = 0
    for (let i = 0; i < p.count; i += 1) if (p.getY(i) < -0.39) chinHalf = Math.max(chinHalf, Math.abs(p.getX(i)))
    expect(chinHalf).toBeGreaterThan(0.45)
  })

  it('the flattened face stays behind the fringe where the fringe hangs over it', () => {
    const scene = buildV9GlbScene()
    const head = scene.getObjectByName('grp_head')
    const fringe = []
    for (const child of head.children) {
      if (!/Fringe/.test(child.name)) continue
      const p = child.geometry.attributes.position
      for (let i = 0; i < p.count; i += 1) fringe.push(new THREE.Vector3().fromBufferAttribute(p, i).add(child.position))
    }
    const faceMesh = scene.getObjectByName('Head_skin_broad_short_chin')
    const p = faceMesh.geometry.attributes.position
    for (let i = 0; i < p.count; i += 1) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i).add(faceMesh.position)
      const over = fringe.filter((f) => Math.abs(f.x - v.x) < 0.08 && Math.abs(f.y - v.y) < 0.05)
      if (!over.length) continue
      expect(v.z, `face vertex ${v.toArray().map((k) => k.toFixed(3))}`).toBeLessThan(Math.max(...over.map((f) => f.z)))
    }
  })

  it('the clone path swaps only the head-skin surfaces and the hair pieces, once, and owns the new geometry', () => {
    const root = buildV9LikeScene()
    const face = root.getObjectByName('Head_skin_broad_short_chin')
    face.material.name = 'Face_source_surface_uv'
    const changed = applyPlayerV9BlockHead(root)
    expect(changed.map((mesh) => mesh.name).sort()).toEqual(['Hair_bob_back', 'Head_skin_broad_short_chin'])
    expect(face.userData.ownedGeometry).toBe(true)
    expect(applyPlayerV9BlockHead(root)).toEqual([]) // idempotent
    const cloned = clonePlayerV9Scene(buildV9LikeScene(), true)
    expect(cloned.getObjectByName('Torso_short_school_jacket').userData.v9BlockHead).toBeUndefined()
  })
})

describe('v9 block hair (Terry 2026-12-04 second pass)', () => {
  it('every hair piece is one box on its own node: flat top, vertical sides, square fringe', () => {
    const scene = buildV9GlbScene()
    const head = scene.getObjectByName('grp_head')
    const names = Object.keys(V9_BLOCK_HAIR_BOXES)
    for (const name of names) {
      const mesh = head.getObjectByName(name)
      expect(mesh.parent, name).toBe(head)
      expect(mesh.userData.v9BlockHair, name).toBe(true)
      expect(mesh.userData.ownedGeometry, name).toBe(true)
      expect(mesh.geometry.index.count / 3, name).toBe(12)
      const box = new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position)
      box.translate(mesh.position)
      const [min, max] = V9_BLOCK_HAIR_BOXES[name]
      expect(box.min.toArray().map((v) => +v.toFixed(4)), name).toEqual(min)
      expect(box.max.toArray().map((v) => +v.toFixed(4)), name).toEqual(max)
    }
    // front silhouette: one box — the crown and both side bobs share the outer x, the crown top is the
    // highest point, and the fringe blocks reach below the crown on a straight bottom line.
    const hair = new THREE.Box3()
    for (const name of names) hair.union(new THREE.Box3().setFromBufferAttribute(head.getObjectByName(name).geometry.attributes.position).translate(head.getObjectByName(name).position))
    expect(hair.min.x).toBeCloseTo(-0.71, 4)
    expect(hair.max.x).toBeCloseTo(0.71, 4)
    expect(hair.max.y).toBeCloseTo(1.2, 4)
    // the block face sits between the side bobs and under the fringe
    const face = new THREE.Box3().setFromObject(head.getObjectByName('Head_skin_broad_short_chin'))
    head.updateMatrixWorld(true)
    expect(V9_BLOCK_HAIR_BOXES.Hair_bob_side_R[0][0]).toBeGreaterThanOrEqual(0.46)
    expect(V9_BLOCK_HAIR_BOXES.Fringe_02[1][2]).toBeGreaterThan(0.645)
    // the bob blocks are a step darker than the crown (per clone)
    expect(head.getObjectByName('Hair_bob_side_L').material.color.r).toBeLessThan(head.getObjectByName('Hair_crown_flat_round_skull').material.color.r)
    expect(face).toBeTruthy()
  })

  it('applyPlayerV9BlockHead also squares the hair, once', () => {
    const scene = buildV9LikeScene()
    const hair = scene.getObjectByName('Hair_bob_back')
    hair.position.set(0, -1.91, 0.035)
    expect(applyPlayerV9BlockHead(scene)).toContain(hair)
    expect(applyPlayerV9BlockHead(scene)).toEqual([])
  })
})
