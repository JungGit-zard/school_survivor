import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import {
  DEFAULT_ROSARI_OUTFIT_ID,
  ROSARI_BASE_COLORS,
  ROSARI_OUTFITS,
  ROSARI_OUTFIT_ACCESSORY_IDS,
  ROSARI_OUTFIT_HAIR_NODE,
  ROSARI_OUTFIT_IDS,
  ROSARI_OUTFIT_TORSO_NODE,
  applyRosariOutfit,
  getRosariGarmentSlot,
  isRosariOutfitSupportedOn,
  resolveRosariOutfit,
  resolveRosariOutfitForModel,
} from './rosariOutfits.js'
import { resolvePlayerMeshGarmentColor } from './playerMeshOutfits.js'

// The shipped GLB, parsed once. Sleeve geometry is read from it so outfit pieces that are built
// from their parent mesh's own vertex rings (the 운동회 short sleeves) see the real shape.
const ROSARI_GLB = (() => {
  const glb = readFileSync(path.join(process.cwd(), 'src/assets/models/PLAYER_wholebody_refined_t_efe49b7c.glb'))
  const jsonLength = glb.readUInt32LE(12)
  return { glb, gltf: JSON.parse(glb.toString('utf8', 20, 20 + jsonLength)), binStart: 20 + jsonLength + 8 }
})()

function glbVertices(nodeName, materialName) {
  const { glb, gltf, binStart } = ROSARI_GLB
  const nodeEntry = gltf.nodes.find((entry) => entry.name === nodeName)
  const out = []
  for (const primitive of gltf.meshes[nodeEntry.mesh].primitives) {
    if (materialName && gltf.materials[primitive.material].name !== materialName) continue
    const accessor = gltf.accessors[primitive.attributes.POSITION]
    const view = gltf.bufferViews[accessor.bufferView]
    const start = binStart + (view.byteOffset || 0) + (accessor.byteOffset || 0)
    const stride = view.byteStride || 12
    for (let i = 0; i < accessor.count; i += 1) {
      out.push(new THREE.Vector3(glb.readFloatLE(start + i * stride), glb.readFloatLE(start + i * stride + 4), glb.readFloatLE(start + i * stride + 8)))
    }
  }
  return out
}

function glbPositionGeometry(nodeName) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(glbVertices(nodeName).flatMap((v) => v.toArray()), 3))
  return geometry
}

// Mirrors the relevant node/material names of PLAYER_wholebody_refined_t_efe49b7c.glb.
function rosariFixture() {
  const root = new THREE.Group()
  const add = (parent, name, materialName, color = '#ffffff', geometry = new THREE.BoxGeometry()) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshToonMaterial({ name: materialName, color }))
    mesh.name = name
    parent.add(mesh)
    return mesh
  }
  // Colors are the GLB's shipped baseColorFactor values converted to sRGB, so the
  // fixture also records the washed-out "before" state the base palette replaces.
  const torso = add(root, ROSARI_OUTFIT_TORSO_NODE, 'jacket.002', '#dc4b5d')
  const meshes = {
    torso,
    sleeve: add(root, 'left_upper_sleeve_continuous_to_white_cuff', 'jacket.001', '#dc4b5d', glbPositionGeometry('left_upper_sleeve_continuous_to_white_cuff')),
    rightSleeve: add(root, 'right_upper_sleeve_continuous_to_white_cuff', 'jacket.001', '#dc4b5d', glbPositionGeometry('right_upper_sleeve_continuous_to_white_cuff')),
    cuff: add(root, 'left_white_cuff_band_at_wrist', 'shirt', '#fff2f1'),
    rightCuff: add(root, 'right_white_cuff_band_at_wrist', 'shirt.001', '#fff2f1'),
    collar: add(root, 'white_collar_left_triangle', 'collar.001', '#f9ddea'),
    tie: add(root, 'yellow_tie_long_drop', 'tie.001', '#ffcc31'),
    skirt: add(root, 'reference_tapered_pleated_skirt_shell', 'skirt', '#255aa0'),
    lowerLeg: add(root, 'left_lower_leg_tapered_knee_to_sock', 'skin.005', '#ffe0c9'),
    upperLeg: add(root, 'right_upper_leg_tapered_thigh_to_knee', 'skin.008', '#ffe0c9'),
    leftUpperLeg: add(root, 'left_upper_leg_tapered_thigh_to_knee', 'skin.006', '#ffe0c9'),
    sock: add(root, 'left_white_sock_six_ring_column', 'sock', '#fff4fb'),
    hand: add(root, 'left_simple_lowpoly_hand_mitten', 'skin.001', '#ffe0c9'),
    rightHand: add(root, 'right_simple_lowpoly_hand_mitten', 'skin.003', '#ffe0c9'),
    hair: add(root, 'continuous_fitted_reference_bob', 'hair', '#efafc5'),
    shoe: add(root, 'left_rounded_reference_shoe', 'roundedShoe', '#ffffff'),
    backpack: add(root, 'rounded_square_blue_backpack_body', 'backpack', '#1f59aa'),
    strap: add(root, 'left_fitted_continuous_backpack_strap', 'backpack.001', '#1f59aa'),
    backpackFlap: add(root, 'blue_backpack_top_flap', 'backpackLight', '#337bd0'),
    gold: add(root, 'small_gold_backpack_clasp', 'gold', '#ffc231'),
    face: add(root, 'coherent_head_skull_UV_image_face', 'faceSkin', '#ffffff'),
    underJaw: add(root, 'coherent_head_skull_UV_image_face', 'faceSkin_under_jaw_clean_solid', '#f7d9c6'),
  }
  return { root, meshes }
}
const hex = (mesh) => `#${mesh.material.color.getHexString()}`
const makeMaterial = (color) => new THREE.MeshToonMaterial({ color })

describe('Rosari outfit config', () => {
  it('keeps the school uniform as the default and falls back to it for unknown ids', () => {
    expect(DEFAULT_ROSARI_OUTFIT_ID).toBe('default')
    expect(ROSARI_OUTFITS[0].id).toBe('default')
    expect(resolveRosariOutfit('nope').id).toBe('default')
    expect(resolveRosariOutfit(undefined).id).toBe('default')
    expect(resolveRosariOutfit('winter').label).toBe('동복')
  })

  it('has unique ids and labels for every outfit', () => {
    expect(new Set(ROSARI_OUTFITS.map((outfit) => outfit.id)).size).toBe(ROSARI_OUTFITS.length)
    expect(new Set(ROSARI_OUTFITS.map((outfit) => outfit.label)).size).toBe(ROSARI_OUTFITS.length)
  })

  it('maps GLB garments to slots and leaves skin, hair, shoes and bag alone', () => {
    expect(getRosariGarmentSlot(ROSARI_OUTFIT_TORSO_NODE, 'jacket.002')).toBe('blazer')
    expect(getRosariGarmentSlot('right_upper_sleeve_continuous_to_white_cuff', 'jacket.001')).toBe('blazer')
    expect(getRosariGarmentSlot('left_white_cuff_band_at_wrist', 'shirt.001')).toBe('shirt')
    expect(getRosariGarmentSlot('white_collar_right_triangle', 'collar.001')).toBe('collar')
    expect(getRosariGarmentSlot('yellow_tie_knot', 'tie')).toBe('tie')
    expect(getRosariGarmentSlot('reference_tapered_pleated_skirt_shell', 'skirt')).toBe('skirt')
    expect(getRosariGarmentSlot('left_lower_leg_tapered_knee_to_sock', 'skin.005')).toBe('legwear')
    expect(getRosariGarmentSlot('right_upper_leg_tapered_thigh_to_knee', 'skin.008')).toBe('legwear')
    expect(getRosariGarmentSlot('right_white_sock_six_ring_column', 'sock.001')).toBe('legwear')
    expect(getRosariGarmentSlot('left_simple_lowpoly_hand_mitten', 'skin.001')).toBeNull()
    expect(getRosariGarmentSlot('short_neck_visible_below_complete_skull', 'skin')).toBeNull()
    expect(getRosariGarmentSlot('continuous_fitted_reference_bob', 'hair')).toBeNull()
    expect(getRosariGarmentSlot('coherent_head_skull_UV_image_face', 'faceSkin')).toBeNull()
    expect(getRosariGarmentSlot('left_rounded_reference_shoe', 'roundedShoe')).toBeNull()
    expect(getRosariGarmentSlot('rounded_square_blue_backpack_body', 'backpack')).toBeNull()
  })
})

describe('applyRosariOutfit', () => {
  it('default outfit still adds nothing, but paints the vivid base palette over the GLB factors', () => {
    const { root, meshes } = rosariFixture()
    expect(applyRosariOutfit(root, 'default', makeMaterial)).toEqual([])
    expect(meshes.torso.children).toHaveLength(0)
    // The reason this task existed: these four masses shipped washed out next to v9.
    expect(hex(meshes.torso)).toBe('#d42020')
    expect(hex(meshes.sleeve)).toBe('#d42020')
    expect(hex(meshes.skirt)).toBe('#2d8cff')
    expect(hex(meshes.hair)).toBe('#ff8fb0')
    expect(hex(meshes.shoe)).toBe('#8090a8')
    // Bag: v9's relation, bright mass + dark narrow trim, resolved by material base name.
    expect(hex(meshes.backpack)).toBe('#38c8f0')
    expect(hex(meshes.strap)).toBe('#38c8f0')
    expect(hex(meshes.backpackFlap)).toBe('#1668a0')
    expect(hex(meshes.cuff)).toBe('#fff8ed')
    expect(hex(meshes.collar)).toBe('#fff8ed')
    // Socks stay on the shipped GLB factor: v9's socks_white dulled the sock against the
    // leg above it (value gap 0.141 -> 0.044) and the slate shoe already grounds the leg.
    expect(hex(meshes.sock)).toBe('#fff4fb')
  })

  it('leaves skin, face, tie and gold on their shipped GLB factors under every outfit', () => {
    for (const id of ROSARI_OUTFITS.map((outfit) => outfit.id)) {
      const { root, meshes } = rosariFixture()
      applyRosariOutfit(root, id, makeMaterial)
      expect(hex(meshes.hand), id).toBe('#ffe0c9')
      expect(hex(meshes.gold), id).toBe('#ffc231')
      expect(hex(meshes.face), id).toBe('#ffffff')
      expect(hex(meshes.underJaw), id).toBe('#f7d9c6')
      // The tie is a garment slot, so only 동복 may move it; the base palette never does.
      expect(hex(meshes.tie), id).toBe(resolveRosariOutfit(id).colors.tie ?? '#ffcc31')
    }
  })

  it('every base palette key names a real GLB material base name', () => {
    const { root } = rosariFixture()
    const present = new Set()
    root.traverse((node) => { if (node.isMesh) present.add(node.material.name.replace(/\.\d+$/, '')) })
    for (const key of Object.keys(ROSARI_BASE_COLORS)) expect(present, key).toContain(key)
  })

  it('winter recolors blazer, sleeves, shirt, tie, skirt and legs into tights; non-garments keep the base palette', () => {
    const { root, meshes } = rosariFixture()
    applyRosariOutfit(root, 'winter', makeMaterial)
    const winter = resolveRosariOutfit('winter').colors
    expect(hex(meshes.torso)).toBe(winter.blazer)
    expect(hex(meshes.sleeve)).toBe(winter.blazer)
    expect(hex(meshes.cuff)).toBe(winter.shirt)
    expect(hex(meshes.collar)).toBe(winter.collar)
    expect(hex(meshes.tie)).toBe(winter.tie)
    expect(hex(meshes.skirt)).toBe(winter.skirt)
    for (const key of ['lowerLeg', 'upperLeg', 'sock']) expect(hex(meshes[key])).toBe(winter.legwear)
    // 동복 names no hair/bag/shoe slot, so those show the base palette, not the GLB factors.
    expect(hex(meshes.hair)).toBe(ROSARI_BASE_COLORS.hair)
    expect(hex(meshes.backpack)).toBe(ROSARI_BASE_COLORS.backpack)
    expect(hex(meshes.strap)).toBe(ROSARI_BASE_COLORS.backpack)
    expect(hex(meshes.backpackFlap)).toBe(ROSARI_BASE_COLORS.backpackLight)
    expect(hex(meshes.shoe)).toBe(ROSARI_BASE_COLORS.roundedShoe)
    expect(hex(meshes.hand)).toBe('#ffe0c9')
  })

  // Regression guard. resolvePlayerMeshGarmentColor reads resolveRosariOutfit(id).colors[slot]
  // without short-circuiting on the id, so filling in default.colors would repaint the
  // gen-1 PlayerMesh blocks — the '단순' appearance and the title-screen player, which the
  // outfit contract (rosari_model_generations_outfit_contract_2026-10-28.md) keeps out of
  // scope and the title canon lock forbids touching. The base palette must stay separate.
  it('keeps default.colors empty so the base palette never reaches PlayerMesh', () => {
    expect(ROSARI_OUTFITS[0].colors).toEqual({})
    for (const slot of ['blazer', 'shirt', 'collar', 'tie', 'skirt', 'legwear']) {
      expect(resolvePlayerMeshGarmentColor(slot, 0x123456, 'default'), slot).toBe(0x123456)
    }
    expect(resolvePlayerMeshGarmentColor('blazer', 0x123456, undefined)).toBe(0x123456)
    expect(resolvePlayerMeshGarmentColor('blazer', 0x123456, 'winter')).toBe(0x8a2639)
  })

  it('winter attaches low-poly owned accessories to the torso, inside the torso silhouette and in front of its face', () => {
    const { root, meshes } = rosariFixture()
    const added = applyRosariOutfit(root, 'winter', makeMaterial)
    expect(added.map((mesh) => mesh.name)).toEqual(['outfit_winter_shirtV', 'outfit_winter_lapels', 'outfit_winter_buttons'])
    let triangles = 0
    for (const mesh of added) {
      expect(mesh.parent).toBe(meshes.torso)
      expect(mesh.userData.ownedGeometry).toBe(true)
      expect(mesh.material).toBeInstanceOf(THREE.MeshToonMaterial)
      const position = mesh.geometry.attributes.position
      triangles += (mesh.geometry.index ? mesh.geometry.index.count : position.count) / 3
      mesh.geometry.computeBoundingBox()
      const box = mesh.geometry.boundingBox
      // Torso exterior measured from the GLB: x -0.40..0.43, y 1.233..1.959, front z ≈ 0.322.
      expect(box.min.x).toBeGreaterThanOrEqual(-0.40)
      expect(box.max.x).toBeLessThanOrEqual(0.43)
      expect(box.min.y).toBeGreaterThanOrEqual(1.233)
      expect(box.max.y).toBeLessThanOrEqual(1.959)
      expect(box.min.z).toBeGreaterThanOrEqual(0.322)
      expect(box.max.z).toBeLessThan(0.36)
    }
    // Low-budget playbook: details are color + a handful of triangles, not surface density.
    expect(triangles).toBeLessThanOrEqual(120)
  })

  it('adds no accessories when the torso node is missing', () => {
    const root = new THREE.Group()
    expect(applyRosariOutfit(root, 'winter', makeMaterial)).toEqual([])
  })
})

// ── Stage-clear outfits (raincoat, gym, apron, grad, prefect, sportsDay) ─────────────────────
describe('Stage-clear outfits', () => {
  const NEW_IDS = ['raincoat', 'gym', 'apron', 'grad']
  const BUTTON_SET_2 = ['kendo', 'baseball', 'marchingBand', 'library']
  // removable_hair_pivot is the bob's parent in the GLB; the bob mesh space is the pivot space.
  function fixtureWithHairPivot() {
    const fixture = rosariFixture()
    const pivot = new THREE.Group()
    pivot.name = ROSARI_OUTFIT_HAIR_NODE
    pivot.add(fixture.meshes.hair)
    fixture.root.add(pivot)
    // backpack_pivot carries the bag in the GLB (산타 코트's gift sack rides on it).
    const pack = new THREE.Group()
    pack.name = 'backpack_pivot'
    fixture.root.add(pack)
    fixture.meshes.pack = pack
    // the right shoe (곰돌이 잠옷's slippers cover both shoes)
    const rightShoe = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshToonMaterial({ name: 'roundedShoe.001' }))
    rightShoe.name = 'right_rounded_reference_shoe'
    fixture.root.add(rightShoe)
    fixture.meshes.rightShoe = rightShoe
    const knot = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshToonMaterial({ name: 'tie' }))
    knot.name = 'yellow_tie_knot'
    fixture.root.add(knot)
    return { ...fixture, pivot, knot }
  }
  const triangleCount = (mesh) => (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3

  it('uses exactly the eight ids of the outfit plan in unlock order, the 과학실 가운 and 곰돌이 잠옷, then the seasonal 산타 코트', () => {
    expect(ROSARI_OUTFIT_IDS).toEqual(['default', 'winter', 'raincoat', 'gym', 'apron', 'grad', 'prefect', 'sportsDay', 'labcoat', 'pajama', 'kendo', 'baseball', 'marchingBand', 'library', 'santa'])
    expect(ROSARI_OUTFITS.map((outfit) => outfit.label)).toEqual(['학교 교복', '동복', '비옷', '체육복', '급식 당번복', '졸업 모자', '선도부 교복', '운동회 체육복', '과학실 가운', '곰돌이 잠옷', '검도부 도복', '야구부 유니폼', '밴드부 마칭 제복', '도서부 카디건', '산타 코트'])
    // Finished looks (Terry 2026-11-29): no outfit is marked as a draft any more (동복 stays 1차).
    for (const id of [...NEW_IDS, 'prefect', 'sportsDay', 'labcoat', 'pajama', ...BUTTON_SET_2]) {
      expect(resolveRosariOutfit(id).note, id).not.toMatch(/임시|시안/)
      expect(resolveRosariOutfit(id).note.length, id).toBeGreaterThan(0)
    }
  })

  it('every outfit only names garment slots the wardrobe knows (plus the v9-only buttons decal)', () => {
    const slots = new Set(['blazer', 'shirt', 'collar', 'tie', 'skirt', 'legwear', 'buttons'])
    for (const outfit of ROSARI_OUTFITS) {
      for (const [slot, color] of Object.entries(outfit.colors)) {
        expect(slots, `${outfit.id}.${slot}`).toContain(slot)
        expect(color, `${outfit.id}.${slot}`).toMatch(/^#[0-9a-f]{6}$/)
      }
      for (const accessory of outfit.accessories) expect(ROSARI_OUTFIT_ACCESSORY_IDS, `${outfit.id}.${accessory}`).toContain(accessory)
    }
  })

  // Approved redesign (Terry 2026-11-14): 비옷 = mustard coat + hood + dark placket + a furled navy
  // umbrella in the right hand; 급식 당번복 = white smock + crown kerchief with a nape knot + a steel
  // ladle in the right hand; 졸업 = mortarboard + gold tassel and its cord; 선도부 unchanged;
  // 운동회 = white tee with navy trim, navy gym shorts, zekken name patch, red hachimaki.
  // Each entry is [mesh name suffix, parent key, color].
  it.each([
    ['raincoat', [
      ['hood', 'hair', '#c9a227'], ['coatPlacket', 'torso', '#8f6f1c'],
      ['umbrellaHandle', 'rightHand', '#2a2a30'], ['umbrellaCanopy', 'rightHand', '#1f2a4d'],
      ['umbrellaStrap', 'rightHand', '#e9edf5'], ['umbrellaTip', 'rightHand', '#2a2a30'],
    ]],
    ['gym', [
      ['zipper', 'torso', '#1b3f8c'],
      ['gymStripeSleeveLeft', 'sleeve', '#1b3f8c'], ['gymStripeSleeveRight', 'rightSleeve', '#1b3f8c'],
    ]],
    ['apron', [
      ['headScarf', 'hair', '#fbfbf7'], ['scarfKnot', 'hair', '#fbfbf7'],
      ['ladleHandle', 'rightHand', '#b8bec8'], ['ladleBowl', 'rightHand', '#b8bec8'],
    ]],
    ['grad', [
      ['capCrown', 'hair', '#1d1d26'], ['capBoard', 'hair', '#1d1d26'], ['capTassel', 'hair', '#d4a53a'], ['capCord', 'hair', '#d4a53a'],
      ['diplomaScroll', 'rightHand', '#fbf6e8'], ['diplomaRibbon', 'rightHand', '#c8202f'],
    ]],
    ['prefect', [
      ['prefectArmband', 'sleeve', '#c8202f'], ['gloveLeft', 'hand', '#fbfbf7'], ['gloveRight', 'rightHand', '#fbfbf7'],
      ['whistleCord', 'torso', '#fbfbf7'], ['whistle', 'torso', '#c9ced8'],
    ]],
    ['sportsDay', [
      ['burumaHips', 'torso', '#1f2a4d'], ['burumaWaistband', 'torso', '#141c36'],
      ['burumaLegLeft', 'leftUpperLeg', '#1f2a4d'], ['burumaLegRight', 'upperLeg', '#1f2a4d'],
      ['zekkenBorder', 'torso', '#1f2a4d'], ['zekken', 'torso', '#fbfbf7'],
      ['forearmLeft', 'sleeve', '#ffe0c9'], ['forearmRight', 'rightSleeve', '#ffe0c9'],
      ['sleeveHemLeft', 'sleeve', '#1f2a4d'], ['sleeveHemRight', 'rightSleeve', '#1f2a4d'],
      ['headband', 'hair', '#d1242f'],
    ]],
    // 산타 코트 (2026-11-29): colours are the XSG Santa zombie's (coat, fur, belt, buckle, sack, sack tie).
    ['santa', [
      ['santaHatBrim', 'hair', '#f4f1e6'], ['santaHat', 'hair', '#c4202a'], ['santaPompom', 'hair', '#f4f1e6'],
      ['santaFurPlacket', 'torso', '#f4f1e6'], ['santaBelt', 'torso', '#1a1a1a'], ['santaBuckle', 'torso', '#f2c53d'],
      ['santaHemFur', 'skirt', '#f4f1e6'], ['santaSack', 'pack', '#8a5a2c'], ['santaSackTie', 'pack', '#4a2f14'],
    ]],
    // 과학실 가운 (2026-11-29): flask = the Flask weapon's liquid green and glass.
    ['labcoat', [
      ['labcoatTail', 'skirt', '#f7f7f4'], ['labcoatButtons', 'torso', '#9aa6ba'], ['labcoatPocket', 'torso', '#e2e5ea'],
      ['labcoatPen', 'torso', '#2f6fd6'], ['labcoatRibbon', 'torso', '#c8202f'],
      ['labcoatGoggleStrap', 'hair', '#3a3f4a'], ['labcoatGoggles', 'hair', '#ffd21f'],
      ['labcoatFlask', 'rightHand', '#53e028'], ['labcoatFlaskNeck', 'rightHand', '#c2f2ff'],
    ]],
    // 곰돌이 잠옷 (2026-11-29): ears and slippers in the bedroom bear doll's colour.
    ['pajama', [
      ['pajamaHood', 'hair', '#ffbfd2'], ['pajamaBearEars', 'hair', '#f2c99a'], ['pajamaDots', 'torso', '#fffaf4'],
      ['pajamaPillow', 'sleeve', '#cfe6ff'], ['pajamaSlipperLeft', 'shoe', '#f2c99a'], ['pajamaSlipperRight', 'rightShoe', '#f2c99a'],
    ]],
    // 단추 옷 2차 (2026-12-02)
    ['kendo', [
      ['kendoCollar', 'torso', '#3f5296'], ['kendoShinaiGrip', 'rightHand', '#f4f1e6'], ['kendoShinaiGuard', 'rightHand', '#2a2a30'],
      ['kendoShinai', 'rightHand', '#e2c98a'], ['kendoShinaiTip', 'rightHand', '#f4f1e6'],
    ]],
    ['baseball', [
      ['baseballStripes', 'torso', '#1f2a4d'], ['baseballCapCrown', 'hair', '#1f2a4d'], ['baseballCapBill', 'hair', '#1f2a4d'],
      ['baseballGlove', 'hand', '#8b4a22'],
    ]],
    ['marchingBand', [
      ['bandBraid', 'torso', '#e6b04a'], ['bandShako', 'hair', '#f4f4f0'], ['bandPlume', 'hair', '#e0283a'],
      ['bandDrum', 'torso', '#c8202f'], ['bandDrumHead', 'torso', '#fbfbf7'], ['bandDrumstick', 'rightHand', '#e2c98a'],
    ]],
    ['library', [
      ['libraryShirtV', 'torso', '#fffaf4'], ['libraryButtons', 'torso', '#7a5a3a'], ['libraryHem', 'torso', '#c9b48a'],
      ['libraryGlasses', 'hair', '#3a2a22'], ['libraryBook', 'rightHand', '#9c2f2f'], ['libraryPages', 'rightHand', '#fbf6e8'],
    ]],
  ])('%s attaches its low-poly details (<=100 tris) to the torso, hair pivot, sleeve, thigh or hand', (id, details) => {
    const { root, meshes, pivot } = fixtureWithHairPivot()
    const added = applyRosariOutfit(root, id, makeMaterial)
    expect(added.map((mesh) => mesh.name)).toEqual(details.map(([name]) => `outfit_${id}_${name}`))
    let triangles = 0
    added.forEach((mesh, i) => {
      const [, parentKey, color] = details[i]
      expect(mesh.parent, mesh.name).toBe(parentKey === 'hair' ? pivot : meshes[parentKey])
      expect(hex(mesh), mesh.name).toBe(color)
      expect(mesh.userData.ownedGeometry).toBe(true)
      expect(mesh.material).toBeInstanceOf(THREE.MeshToonMaterial)
      expect(mesh.position.lengthSq()).toBe(0)
      // Every piece must actually draw something (the sleeve bands are built from the real
      // GLB sleeve's vertex rings and come back empty if those rings cannot be read).
      expect(triangleCount(mesh), mesh.name).toBeGreaterThan(0)
      triangles += triangleCount(mesh)
    })
    expect(triangles).toBeLessThanOrEqual(100)
  })

  it('recolors the garment slots to the approved redesign palette', () => {
    const garments = (id) => {
      const { root, meshes } = fixtureWithHairPivot()
      applyRosariOutfit(root, id, makeMaterial)
      return { blazer: hex(meshes.torso), sleeve: hex(meshes.sleeve), collar: hex(meshes.collar), skirt: hex(meshes.skirt), upperLeg: hex(meshes.upperLeg) }
    }
    // 비옷: the mustard coat runs down over the skirt (one long coat); legs stay bare.
    expect(garments('raincoat')).toEqual({ blazer: '#c9a227', sleeve: '#c9a227', collar: '#c9a227', skirt: '#b8931f', upperLeg: '#ffe0c9' })
    // 급식 당번복: white smock over jacket and collar, its hem a step darker over the skirt.
    expect(garments('apron')).toEqual({ blazer: '#f4f4f0', sleeve: '#f4f4f0', collar: '#f4f4f0', skirt: '#ecece6', upperLeg: '#ffe0c9' })
    // 운동회: white tee with a navy collar; the skirt slot is navy (v9 shorts) but hidden on rosari.
    expect(garments('sportsDay')).toEqual({ blazer: '#f2f2ee', sleeve: '#f2f2ee', collar: '#1f2a4d', skirt: '#1f2a4d', upperLeg: '#ffe0c9' })
    // 과학실 가운: white coat over jacket and skirt; 곰돌이 잠옷: pink top and trousers, white collar.
    expect(garments('labcoat')).toEqual({ blazer: '#f7f7f4', sleeve: '#f7f7f4', collar: '#f7f7f4', skirt: '#efefea', upperLeg: '#ffe0c9' })
    expect(garments('pajama')).toEqual({ blazer: '#ffbfd2', sleeve: '#ffbfd2', collar: '#fffaf4', skirt: '#ffbfd2', upperLeg: '#ffbfd2' })
    // 검도부: indigo dogi over navy hakama (legs too), white under-collar; 야구부: white jersey, navy
    // collar, off-white pants; 밴드부: royal blue + gold collar, dark navy skirt, bare legs; 도서부: camel
    // cardigan over the uniform skirt, white shirt collar.
    expect(garments('kendo')).toEqual({ blazer: '#2b3a6e', sleeve: '#2b3a6e', collar: '#f4f1e6', skirt: '#1c2448', upperLeg: '#1c2448' })
    expect(garments('baseball')).toEqual({ blazer: '#f4f4f0', sleeve: '#f4f4f0', collar: '#1f2a4d', skirt: '#ecece6', upperLeg: '#ecece6' })
    expect(garments('marchingBand')).toEqual({ blazer: '#1e46a0', sleeve: '#1e46a0', collar: '#e6b04a', skirt: '#1a2f6e', upperLeg: '#ffe0c9' })
    expect(garments('library')).toEqual({ blazer: '#d9c7a0', sleeve: '#d9c7a0', collar: '#fffaf4', skirt: ROSARI_BASE_COLORS.skirt, upperLeg: '#ffe0c9' })
    // 졸업 keeps the default uniform under the cap.
    expect(garments('grad')).toEqual(garments('default'))
  })

  it('torso details stay on the torso front and never hang below the hem (leg-swing clipping)', () => {
    for (const id of ['gym', 'raincoat', 'sportsDay', 'labcoat', 'pajama', 'kendo', 'baseball', 'marchingBand', 'library']) {
      const { root, meshes } = fixtureWithHairPivot()
      // The gym shorts (ids: buruma*) are shorts by design: they wrap the hips below the hem and are checked above;
      // the lab coat's ribbon wings sit on the collar beside the tie knot, above the chest band checked here.
      // The dogi wrap collar and the cardigan's shirt V start at the collar like the winter shirt V; the
      // snare drum and the cardigan hem band are checked on their own below.
      const own = /buruma|Ribbon|kendoCollar|libraryShirtV|bandDrum|libraryHem/
      for (const mesh of applyRosariOutfit(root, id, makeMaterial).filter((m) => m.parent === meshes.torso && !own.test(m.name))) {
        mesh.geometry.computeBoundingBox()
        const box = mesh.geometry.boundingBox
        expect(box.min.y, mesh.name).toBeGreaterThanOrEqual(1.233)
        expect(box.max.y, mesh.name).toBeLessThanOrEqual(1.85)
        expect(box.min.z, mesh.name).toBeGreaterThanOrEqual(0.322)
        expect(box.max.z, mesh.name).toBeLessThan(0.36)
        // the bib is widest at the hem, below where the backpack straps end (y 1.409)
        expect(Math.max(-box.min.x, box.max.x), mesh.name).toBeLessThanOrEqual(0.301)
      }
    }
  })

  it('head shells face outward, so toon shading and the culled inside read correctly', () => {
    for (const id of ['raincoat', 'apron', 'pajama']) {
      const { root, pivot } = fixtureWithHairPivot()
      const shell = applyRosariOutfit(root, id, makeMaterial).find((mesh) => mesh.parent === pivot)
      const position = shell.geometry.attributes.position
      const index = shell.geometry.index.array
      const v = (k) => new THREE.Vector3().fromBufferAttribute(position, k)
      for (let t = 0; t < index.length; t += 3) {
        const [a, b, c] = [v(index[t]), v(index[t + 1]), v(index[t + 2])]
        const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a))
        const centroid = a.clone().add(b).add(c).divideScalar(3)
        const outward = new THREE.Vector3(centroid.x - 0.0125, 0.0001, centroid.z + 0.002)
        expect(normal.dot(outward), `${id} triangle ${t / 3}`).toBeGreaterThan(0)
      }
    }
  })

  it('gym, raincoat and apron hide the whole tie; sports day also swaps the skirt and wrist cuffs for shorts and bare wrists; others hide nothing', () => {
    const visibleAfter = (id) => {
      const { root, meshes, knot } = fixtureWithHairPivot()
      applyRosariOutfit(root, id, makeMaterial)
      return {
        knot: knot.visible,
        drop: meshes.tie.visible,
        skirt: meshes.skirt.visible,
        cuffs: meshes.cuff.visible && meshes.rightCuff.visible,
        hair: meshes.hair.visible,
      }
    }
    // A jersey, a raincoat placket and a closed smock all replace the tie.
    for (const id of ['gym', 'raincoat', 'apron', 'santa', 'pajama', 'kendo', 'baseball', 'marchingBand']) {
      expect(visibleAfter(id), id).toEqual({ knot: false, drop: false, skirt: true, cuffs: true, hair: true })
    }
    expect(visibleAfter('sportsDay')).toEqual({ knot: false, drop: false, skirt: false, cuffs: false, hair: true })
    // The lab coat keeps the (red) uniform tie on show at the collar; the cardigan keeps a green one.
    for (const id of ['default', 'winter', 'grad', 'prefect', 'labcoat', 'library']) {
      expect(visibleAfter(id), id).toEqual({ knot: true, drop: true, skirt: true, cuffs: true, hair: true })
    }
  })

  it('keeps the bob, skin and face on their base colors; the head is covered, never recolored', () => {
    for (const id of NEW_IDS) {
      const { root, meshes } = fixtureWithHairPivot()
      applyRosariOutfit(root, id, makeMaterial)
      expect(hex(meshes.hair), id).toBe(ROSARI_BASE_COLORS.hair)
      expect(hex(meshes.hand), id).toBe('#ffe0c9')
      expect(hex(meshes.face), id).toBe('#ffffff')
    }
  })

  it('skips head details (but keeps torso and hand ones) when the hair pivot is missing', () => {
    expect(applyRosariOutfit(rosariFixture().root, 'apron', makeMaterial).map((mesh) => mesh.name)).toEqual(['outfit_apron_ladleHandle', 'outfit_apron_ladleBowl'])
    expect(applyRosariOutfit(rosariFixture().root, 'raincoat', makeMaterial).map((mesh) => mesh.name)).toEqual([
      'outfit_raincoat_coatPlacket', 'outfit_raincoat_umbrellaHandle', 'outfit_raincoat_umbrellaCanopy', 'outfit_raincoat_umbrellaStrap', 'outfit_raincoat_umbrellaTip',
    ])
    expect(applyRosariOutfit(rosariFixture().root, 'grad', makeMaterial).map((mesh) => mesh.name)).toEqual(['outfit_grad_diplomaScroll', 'outfit_grad_diplomaRibbon'])
  })

  it('every player model renders every outfit (room, title and gameplay wear the same look)', () => {
    const matrix = Object.fromEntries(ROSARI_OUTFIT_IDS.map((id) => [id, ['rosari', 'v9', 'legacy'].filter((model) => isRosariOutfitSupportedOn(id, model))]))
    for (const id of ROSARI_OUTFIT_IDS) expect(matrix[id], id).toEqual(['rosari', 'v9', 'legacy'])
    expect(resolveRosariOutfitForModel('apron', 'v9').id).toBe('apron')
    expect(resolveRosariOutfitForModel('gym', 'legacy').id).toBe('gym')
    expect(resolveRosariOutfitForModel('gym', 'v9').id).toBe('gym')
    expect(resolveRosariOutfitForModel('nope', 'rosari').id).toBe('default')
  })

  it('the legacy block player (also the title player) wears the same palette as the room', () => {
    for (const id of [...NEW_IDS, 'prefect', 'sportsDay', 'labcoat', 'pajama', ...BUTTON_SET_2]) {
      const { colors } = resolveRosariOutfit(id)
      for (const slot of ['blazer', 'shirt', 'collar', 'tie', 'skirt', 'legwear']) {
        const expected = colors[slot] ? parseInt(colors[slot].slice(1), 16) : 0x123456
        expect(resolvePlayerMeshGarmentColor(slot, 0x123456, id), `${id}.${slot}`).toBe(expected)
      }
    }
  })

  // The design doc's real risk for hoods/scarves (§9-2): a cover sized to the bob's bounding box
  // can still let the curved bob poke through. Check every shipped bob vertex instead.
  it('hood, head scarf and cap crown enclose every bob vertex they span, and leave the face window open', () => {
    // The bob and the face share the hair pivot's space (both identity under head_neck_pivot).
    const bob = glbVertices('continuous_fitted_reference_bob')
    const faceFront = glbVertices('coherent_head_skull_UV_image_face', 'faceSkin').filter((point) => point.z > 0.25)
    expect(bob.length).toBeGreaterThan(1000)
    const ray = new THREE.Raycaster()
    const shells = [
      ['raincoat', 'outfit_raincoat_hood'], ['apron', 'outfit_apron_headScarf'], ['grad', 'outfit_grad_capCrown'],
      ['santa', 'outfit_santa_santaHatBrim'], ['santa', 'outfit_santa_santaHat'],
      ['labcoat', 'outfit_labcoat_labcoatGoggleStrap'], ['labcoat', 'outfit_labcoat_labcoatGoggles'],
      ['pajama', 'outfit_pajama_pajamaHood'], ['pajama', 'outfit_pajama_pajamaBearEars'],
      ['baseball', 'outfit_baseball_baseballCapCrown'], ['marchingBand', 'outfit_marchingBand_bandShako'],
    ]
    // Minimum bob vertices each shell must actually cover: the santa brim and cone and the goggle
    // strap span a thinner band of the bob, the two lenses only a small patch of its front, and
    // the bear ears stand on the hood above the bob's apex (nothing to cover, nothing poking).
    const minCovered = { outfit_santa_santaHatBrim: 100, outfit_santa_santaHat: 100, outfit_labcoat_labcoatGoggleStrap: 100, outfit_labcoat_labcoatGoggles: 0, outfit_pajama_pajamaBearEars: -1 }
    for (const [id, name] of shells) {
      const { root } = fixtureWithHairPivot()
      const shell = applyRosariOutfit(root, id, (color) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })).find((mesh) => mesh.name === name)
      shell.updateMatrixWorld(true)
      shell.geometry.computeBoundingBox()
      const { min, max } = shell.geometry.boundingBox
      const castFromAxis = (point) => {
        const direction = new THREE.Vector3(point.x - 0.0125, 0, point.z + 0.002)
        const distance = direction.length()
        ray.set(new THREE.Vector3(0.0125, point.y, -0.002), direction.normalize())
        return { distance, hit: ray.intersectObject(shell, false)[0] }
      }
      let covered = 0
      for (const point of bob) {
        if (point.y < min.y || point.y > max.y) continue
        const { distance, hit } = castFromAxis(point)
        if (!hit) continue // inside the open face window
        expect(hit.distance, `${name}: bob vertex ${point.toArray().map((n) => n.toFixed(3))} pokes through`).toBeGreaterThan(distance + 0.005)
        covered += 1
      }
      expect(covered, name).toBeGreaterThan(minCovered[name] ?? 400)
      for (const point of faceFront) {
        if (point.y < min.y || point.y > max.y) continue
        const { distance, hit } = castFromAxis(point)
        expect(!hit || hit.distance > distance, `${name} covers the face at ${point.toArray().map((n) => n.toFixed(3))}`).toBe(true)
      }
    }
  })

  // 산타 코트: the coat reads as one red coat with white fur trim, the fur hem rings the skirt's
  // real bottom edge, and the sack hangs behind the backpack, clear of the bob.
  it('santa: red coat + fur trim palette, the hem fur wraps the real skirt hem, the sack clears the bob', () => {
    const { root, meshes } = fixtureWithHairPivot()
    const added = applyRosariOutfit(root, 'santa', makeMaterial)
    expect({ blazer: hex(meshes.torso), sleeve: hex(meshes.sleeve), cuff: hex(meshes.cuff), collar: hex(meshes.collar), skirt: hex(meshes.skirt), hair: hex(meshes.hair) })
      .toEqual({ blazer: '#c4202a', sleeve: '#c4202a', cuff: '#f4f1e6', collar: '#f4f1e6', skirt: '#c4202a', hair: ROSARI_BASE_COLORS.hair })
    // Hem: every shipped skirt-bottom vertex lies inside the band's octagon (skirt shell space).
    const hem = added.find((mesh) => mesh.name === 'outfit_santa_santaHemFur')
    const hemPoints = glbVertices('reference_tapered_pleated_skirt_shell').filter((p) => p.y < 0.9)
    expect(hemPoints.length).toBeGreaterThan(0)
    const ray = new THREE.Raycaster()
    const solid = new THREE.Mesh(hem.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    for (const point of hemPoints) {
      const direction = new THREE.Vector3(point.x - 0.0155, 0, point.z - 0.07)
      const distance = direction.length()
      ray.set(new THREE.Vector3(0.0155, point.y, 0.07), direction.normalize())
      const hit = ray.intersectObject(solid, false)[0]
      expect(hit && hit.distance, `hem vertex ${point.toArray()}`).toBeGreaterThan(distance + 0.01)
    }
    // Sack (backpack_pivot space -> model space: + (0, 1.48, -0.425)) stays below the bob hem and
    // behind the bob's back.
    const sack = added.find((mesh) => mesh.name === 'outfit_santa_santaSack')
    sack.geometry.computeBoundingBox()
    const box = sack.geometry.boundingBox
    expect(box.max.y + 1.48).toBeLessThan(1.96)
    expect(box.max.z - 0.425).toBeLessThan(-0.45) // in front of it only the backpack (outer face z -0.46)
  })

  // 단추 옷 2차 (2026-12-02): the glasses sit on the painted eyes in front of the face and below the
  // bangs; the snare drum rides on the chest in front of the jacket, braid and straps; the hand props
  // stay off the floor.
  it('library: both glasses rings sit in front of the shipped face over the painted eyes, below the bangs', () => {
    const { root } = fixtureWithHairPivot()
    const glasses = applyRosariOutfit(root, 'library', makeMaterial).find((mesh) => mesh.name === 'outfit_library_libraryGlasses')
    const face = glbVertices('coherent_head_skull_UV_image_face', 'faceSkin')
    const position = glasses.geometry.attributes.position
    for (let i = 0; i < position.count; i += 1) {
      const p = new THREE.Vector3().fromBufferAttribute(position, i)
      const near = face.filter((v) => Math.abs(v.x - p.x) < 0.06 && Math.abs(v.y - p.y) < 0.06)
      const faceZ = Math.max(...near.map((v) => v.z))
      expect(p.z, `glasses vertex ${p.toArray().map((n) => n.toFixed(3))}`).toBeGreaterThan(faceZ)
    }
    glasses.geometry.computeBoundingBox()
    const { min, max } = glasses.geometry.boundingBox
    expect(max.y).toBeLessThan(0.66) // bangs
    expect(min.y).toBeGreaterThan(0.3)
    expect(min.x).toBeLessThan(-0.3)
    expect(max.x).toBeGreaterThan(0.3)
  })

  // Terry 2026-12-03: the drum is about 1.45× the first waist drum (r 0.22) and sits on the chest.
  it('marchingBand: the big snare drum sits on the chest, clear in front of the jacket, braid and straps, below the chin', () => {
    const { root } = fixtureWithHairPivot()
    const added = applyRosariOutfit(root, 'marchingBand', makeMaterial)
    const box = (name) => {
      const mesh = added.find((m) => m.name === `outfit_marchingBand_${name}`)
      mesh.geometry.computeBoundingBox()
      return mesh.geometry.boundingBox
    }
    const braid = box('bandBraid')
    // straps are children of torso_spine_pivot (y +1.2, no rotation): z is model z
    const strapFrontZ = Math.max(...['left_fitted_continuous_backpack_strap', 'right_fitted_continuous_backpack_strap'].flatMap((n) => glbVertices(n).map((v) => v.z)))
    // chin: lowest face vertex in head space + head pivot height (torso_spine 1.2 + head_neck 0.68)
    const chinY = Math.min(...glbVertices('coherent_head_skull_UV_image_face').map((v) => v.y)) + 1.88
    for (const name of ['bandDrum', 'bandDrumHead']) {
      const { min, max } = box(name)
      expect(max.x - min.x, name).toBeGreaterThan(0.22 * 2 * 1.4 * Math.cos(Math.PI / 8)) // >= 1.4× the waist drum
      expect(min.y, name).toBeGreaterThan(1.35) // chest, above the waist (torso hem 1.233)
      expect(max.y, name).toBeLessThan(chinY - 0.25)
      expect(max.y, name).toBeLessThan(1.75) // below the collar triangles (y ≥ 1.826)
      expect(min.z, name).toBeGreaterThan(Math.max(0.326, braid.max.z, strapFrontZ))
      expect(Math.max(-min.x, max.x), name).toBeLessThan(0.4) // the arms hang outside it
    }
  })

  it('hand props of the new outfits stay within reach of the hand and above the floor', () => {
    // right_simple_lowpoly_hand_mitten local space; the hand sits ≈0.9 above the floor at rest, so
    // nothing may reach 0.8 below the hand (the 비옷 umbrella, the longest prop, reaches −0.9 − 0.06).
    for (const [id, names] of [['kendo', ['kendoShinaiGrip', 'kendoShinaiGuard', 'kendoShinai', 'kendoShinaiTip']], ['marchingBand', ['bandDrumstick']], ['library', ['libraryBook', 'libraryPages']]]) {
      const { root, meshes } = fixtureWithHairPivot()
      for (const mesh of applyRosariOutfit(root, id, makeMaterial).filter((m) => names.some((n) => m.name.endsWith(n)))) {
        expect(mesh.parent, mesh.name).toBe(meshes.rightHand)
        mesh.geometry.computeBoundingBox()
        const { min, max } = mesh.geometry.boundingBox
        expect(min.y, mesh.name).toBeGreaterThan(-0.8)
        expect(max.z, mesh.name).toBeLessThan(1.3)
        expect(min.x, mesh.name).toBeGreaterThan(-0.1)
        expect(max.x, mesh.name).toBeLessThan(0.3)
      }
    }
  })
})
