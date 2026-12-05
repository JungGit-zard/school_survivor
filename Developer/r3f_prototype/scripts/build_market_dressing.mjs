// Bake the Stage 8 「새싹 상점가」 free-pack dressing into ONE small meshopt GLB. 2026-12-05, threemini.
// Copy of scripts/build_schoolyard_dressing.mjs (same pipeline, same output shape) with the market piece list,
// an optional per-model simplify ratio (meshoptimizer, for the few dense pieces) and License.txt written here.
//
// Packs (all CC0, raw downloads + licence snapshots under F:\ezs-work\assets_cc0\, indexes in
// environment\INDEX.md and characters\INDEX.md): Kenney Fantasy Town Kit, Coaster Kit, Food Kit, Mini Shop,
// Mini Arcade, Pirate Kit, Survival Kit, City Kit Commercial.
//
// The packs are read as DATA only (glTF/GLB + PNG parsing); nothing from them is executed.
// Every model becomes one root node (name = the key below) with ONE primitive: POSITION, NORMAL, COLOR_0.
// Colours are baked into COLOR_0 (linear) so the whole dressing shares the hand-built props' untextured
// vertex-colour toon material and merges into a few draw calls:
//   textured models (Kenney colormap)          -> colormap sampled at each vertex UV
//   untextured materials (Mini Arcade glass)   -> RECOLOUR table
// Each model is centred on x/z and stands on y = 0 in its own pack units (the runtime layout scales it).
// No pack texture used here carries lettering (all are Kenney colour-swatch colormaps); pieces with letter
// or brand-like signs (Coaster Kit stall-information, Mixed Bag arcade cabinets) were left out.
//
// Toolchain is NOT in package.json: point --tool at an `npx @gltf-transform/cli@4` cache node_modules
// (@gltf-transform/*, meshoptimizer, sharp) — the same one build_schoolyard_dressing.mjs uses.
//
// usage (from Developer/r3f_prototype):
//   node scripts/build_market_dressing.mjs --tool <node_modules> --packs F:/ezs-work/assets_cc0
//     --out src/assets/models/market/market_dressing.glb [--stats <file.json>]
//   (also rewrites PROVENANCE.json and License.txt next to the GLB)
import { createRequire } from 'node:module'
import { join, resolve, dirname } from 'node:path'
import { writeFileSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, arg, i, all) => (arg.startsWith('--') ? [...acc, [arg.slice(2), all[i + 1]]] : acc), []))
for (const key of ['tool', 'packs', 'out']) if (!args[key]) throw new Error(`missing --${key}`)
const req = createRequire(join(resolve(args.tool), 'noop.cjs'))
const { NodeIO, Document } = req('@gltf-transform/core')
const { ALL_EXTENSIONS } = req('@gltf-transform/extensions')
const { meshopt, prune, dedup, weld, weldPrimitive, simplifyPrimitive, compactPrimitive } = req('@gltf-transform/functions')
const { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } = req('meshoptimizer')
const sharp = req('sharp')

await MeshoptEncoder.ready
await MeshoptDecoder.ready
await MeshoptSimplifier.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

const FT = 'environment/kenney-fantasy-town-kit/extracted/Models/GLB format'
const CO = 'environment/kenney-coaster-kit/extracted/Models/GLB format'
const FK = 'environment/kenney-food-kit/extracted/Models/GLB format'
const MS = 'characters/kenney-mini-shop/extracted/Models/GLB format'
const MA = 'characters/kenney-mini-arcade/extracted/Models/GLB format'
const PI = 'environment/kenney-pirate-kit/extracted/Models/GLB format'
const SV = 'environment/kenney-survival-kit/extracted/Models/GLB format'
const CC = 'environment/kenney-city-kit-commercial/extracted/Models/GLB format'

const kenney = (folder, name, slug, zip, downloaded) => ({ name, author: 'Kenney (www.kenney.nl)', url: `https://kenney.nl/assets/${slug}`, zip: `${folder}/${zip}`, license: 'CC0-1.0', licenseFile: 'License.txt in zip', licenseText: `${folder}/extracted/License.txt`, snapshot: `${folder}/LICENSE_SNAPSHOT.md`, downloaded })
const PACKS = {
  'kenney-fantasy-town-kit': kenney('environment/kenney-fantasy-town-kit', 'Fantasy Town Kit', 'fantasy-town-kit', 'fantasy-town-kit.zip', '2026-11-17'),
  'kenney-coaster-kit': kenney('environment/kenney-coaster-kit', 'Coaster Kit', 'coaster-kit', 'coaster-kit.zip', '2026-11-17'),
  'kenney-food-kit': kenney('environment/kenney-food-kit', 'Food Kit', 'food-kit', 'food-kit.zip', '2026-12-02'),
  'kenney-mini-shop': kenney('characters/kenney-mini-shop', 'Mini Shop', 'mini-shop', 'mini-shop.zip', '2026-11-15'),
  'kenney-mini-arcade': kenney('characters/kenney-mini-arcade', 'Mini Arcade', 'mini-arcade', 'mini-arcade.zip', '2026-11-15'),
  'kenney-pirate-kit': kenney('environment/kenney-pirate-kit', 'Pirate Kit', 'pirate-kit', 'pirate-kit.zip', '2026-12-02'),
  'kenney-survival-kit': kenney('environment/kenney-survival-kit', 'Survival Kit', 'survival-kit', 'survival-kit.zip', '2026-11-17'),
  'kenney-city-kit-commercial': kenney('environment/kenney-city-kit-commercial', 'City Kit (Commercial)', 'city-kit-commercial', 'city-kit-commercial.zip', '2026-11-17'),
}

// Output node name -> source model [, { simplify: target index ratio, error: meshopt relative error (default 0.02) }].
// Keep in sync with MARKET_DRESSING_NODES (src/components/expansion/marketDressing.js).
const MODELS = [
  // stalls, tables, carts, lanterns (north street past the arch + the edge goods tables)
  ['goods_table', 'kenney-fantasy-town-kit', `${FT}/stall.glb`],
  ['stall_red', 'kenney-fantasy-town-kit', `${FT}/stall-red.glb`],
  ['stall_green', 'kenney-fantasy-town-kit', `${FT}/stall-green.glb`],
  ['hand_cart', 'kenney-fantasy-town-kit', `${FT}/cart.glb`, { simplify: 0.35, error: 0.1 }],
  ['pole_lantern', 'kenney-fantasy-town-kit', `${FT}/lantern.glb`],
  ['booth_snack', 'kenney-coaster-kit', `${CO}/stall-food.glb`],
  ['booth_drinks', 'kenney-coaster-kit', `${CO}/stall-drinks.glb`],
  ['flower_bed', 'kenney-coaster-kit', `${CO}/flowers.glb`, { simplify: 0.5, error: 0.08 }],
  ['parasol_table', 'kenney-city-kit-commercial', `${CC}/detail-parasol-a.glb`],
  ['produce_crate', 'kenney-pirate-kit', `${PI}/crate.glb`],
  ['bottle_crate', 'kenney-pirate-kit', `${PI}/crate-bottles.glb`, { simplify: 0.5, error: 0.05 }],
  ['barrel', 'kenney-pirate-kit', `${PI}/barrel.glb`],
  // shop displays (Mini Shop / Mini Arcade)
  ['bread_display', 'kenney-mini-shop', `${MS}/display-bread.glb`, { simplify: 0.6, error: 0.05 }],
  ['fruit_display', 'kenney-mini-shop', `${MS}/display-fruit.glb`, { simplify: 0.6, error: 0.05 }],
  ['accessory_stand', 'kenney-mini-shop', `${MS}/display-small.glb`],
  ['clothes_table', 'kenney-mini-shop', `${MS}/clothing-table.glb`, { simplify: 0.6, error: 0.05 }],
  ['ice_freezer', 'kenney-mini-shop', `${MS}/freezer.glb`],
  ['claw_machine', 'kenney-mini-arcade', `${MA}/claw-machine.glb`, { simplify: 0.45, error: 0.08 }],
  // hardware
  ['bucket', 'kenney-survival-kit', `${SV}/bucket.glb`],
  ['shovel', 'kenney-survival-kit', `${SV}/tool-shovel.glb`],
  ['hoe', 'kenney-survival-kit', `${SV}/tool-hoe.glb`],
  // food (Food Kit)
  ['snack_pot', 'kenney-food-kit', `${FK}/pot.glb`],
  ['hot_dog', 'kenney-food-kit', `${FK}/hot-dog.glb`, { simplify: 0.6, error: 0.05 }],
  ['corn_dog', 'kenney-food-kit', `${FK}/corn-dog.glb`],
  ['skewer', 'kenney-food-kit', `${FK}/skewer.glb`],
  ['skewer_veg', 'kenney-food-kit', `${FK}/skewer-vegetables.glb`],
  ['loaf_round', 'kenney-food-kit', `${FK}/loaf-round.glb`],
  ['croissant', 'kenney-food-kit', `${FK}/croissant.glb`],
  ['cupcake', 'kenney-food-kit', `${FK}/cupcake.glb`],
  ['pineapple', 'kenney-food-kit', `${FK}/pineapple.glb`],
  ['banana', 'kenney-food-kit', `${FK}/banana.glb`],
  ['cabbage', 'kenney-food-kit', `${FK}/cabbage.glb`],
  ['pumpkin', 'kenney-food-kit', `${FK}/pumpkin.glb`],
  ['grain_sack', 'kenney-food-kit', `${FK}/bag.glb`],
  ['oil_bottle', 'kenney-food-kit', `${FK}/bottle-oil.glb`],
  ['maki_salmon', 'kenney-food-kit', `${FK}/maki-salmon.glb`],
  ['maki_veg', 'kenney-food-kit', `${FK}/maki-vegetable.glb`],
  ['sushi_egg', 'kenney-food-kit', `${FK}/sushi-egg.glb`],
  ['rice_ball', 'kenney-food-kit', `${FK}/rice-ball.glb`],
  ['lollipop', 'kenney-food-kit', `${FK}/lollypop.glb`],
  ['ice_cream', 'kenney-food-kit', `${FK}/ice-cream.glb`],
  ['popsicle', 'kenney-food-kit', `${FK}/popsicle.glb`],
]

// Untextured materials: material name -> sRGB hex.
const RECOLOUR = {
  claw_machine: { glass: '#BFE3F2' }, // Mini Arcade ships the claw-machine window as a plain glass material: opaque pale blue
}

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const hexToLinear = (hex) => [1, 3, 5].map((i) => srgbToLinear(parseInt(hex.slice(i, i + 2), 16) / 255))

const imageCache = new Map()
async function decodeImage(texture) {
  const bytes = texture.getImage()
  const key = sha256(bytes)
  if (!imageCache.has(key)) {
    const { data, info } = await sharp(Buffer.from(bytes)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    imageCache.set(key, { data, w: info.width, h: info.height, sha256: key })
  }
  return imageCache.get(key)
}
// Bilinear sample with repeat wrap; returns sRGB 0..1.
function sample(img, u, v) {
  const x = (((u % 1) + 1) % 1) * img.w - 0.5, y = (((v % 1) + 1) % 1) * img.h - 0.5
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0
  const px = (xx, yy) => { const i = ((((yy % img.h) + img.h) % img.h) * img.w + (((xx % img.w) + img.w) % img.w)) * 4; return [img.data[i] / 255, img.data[i + 1] / 255, img.data[i + 2] / 255] }
  const a = px(x0, y0), b = px(x0 + 1, y0), c = px(x0, y0 + 1), d = px(x0 + 1, y0 + 1)
  return [0, 1, 2].map((k) => (a[k] * (1 - fx) + b[k] * fx) * (1 - fy) + (c[k] * (1 - fx) + d[k] * fx) * fy)
}

const applyMat4 = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]
function normalMatrix(m) {
  const a = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]] // column-major 3x3
  const [a00, a01, a02, a10, a11, a12, a20, a21, a22] = a
  const b01 = a22 * a11 - a12 * a21, b11 = -a22 * a10 + a12 * a20, b21 = a21 * a10 - a11 * a20
  const det = a00 * b01 + a01 * b11 + a02 * b21
  const inv = [b01, -a22 * a01 + a02 * a21, a12 * a01 - a02 * a11, b11, a22 * a00 - a02 * a20, -a12 * a00 + a02 * a10, b21, -a21 * a00 + a01 * a20, a11 * a00 - a01 * a10].map((v) => v / det)
  // transpose of inverse, still column-major
  return [inv[0], inv[3], inv[6], inv[1], inv[4], inv[7], inv[2], inv[5], inv[8]]
}

const out = new Document()
const buffer = out.createBuffer('dressing')
const material = out.createMaterial('market_dressing_vertex_colour').setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(1)
const outScene = out.createScene('market_dressing')
out.getRoot().setDefaultScene(outScene)
const stats = { models: [], images: [] }
const memberHashes = new Map()
const acc = (type, array) => out.createAccessor().setType(type).setArray(array).setBuffer(buffer)

for (const [name, packId, rel, opts = {}] of MODELS) {
  const file = join(resolve(args.packs), rel)
  const doc = await io.read(file)
  memberHashes.set(rel, sha256(readFileSync(file)))
  const P = [], N = [], C = [], I = []
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]
  const meshNodes = []
  scene.traverse((node) => { if (node.getMesh()) meshNodes.push(node) })
  for (const node of meshNodes) {
    const m = node.getWorldMatrix(), nm = normalMatrix(m)
    for (const prim of node.getMesh().listPrimitives()) {
      if (prim.getMode() !== 4) throw new Error(`${name}: non-triangle primitive`)
      const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL')
      const mat = prim.getMaterial(), base = mat?.getBaseColorFactor() ?? [1, 1, 1, 1]
      const tex = mat?.getBaseColorTexture()
      const texInfo = mat?.getBaseColorTextureInfo()
      const uv = tex ? prim.getAttribute(`TEXCOORD_${texInfo?.getTexCoord() ?? 0}`) : null
      let flat = null
      if (!tex) {
        const hex = RECOLOUR[name]?.[mat?.getName()]
        if (!hex) throw new Error(`${name}: untextured material "${mat?.getName()}" has no RECOLOUR entry`)
        flat = hexToLinear(hex)
      }
      const img = tex ? await decodeImage(tex) : null
      if (img && !stats.images.includes(img.sha256)) stats.images.push(img.sha256)
      const offset = P.length / 3
      const e = [], n = [], t = []
      for (let i = 0; i < pos.getCount(); i += 1) {
        pos.getElement(i, e)
        P.push(...applyMat4(m, e[0], e[1], e[2]))
        if (nor) {
          nor.getElement(i, n)
          const nx = nm[0] * n[0] + nm[3] * n[1] + nm[6] * n[2], ny = nm[1] * n[0] + nm[4] * n[1] + nm[7] * n[2], nz = nm[2] * n[0] + nm[5] * n[1] + nm[8] * n[2]
          const len = Math.hypot(nx, ny, nz) || 1
          N.push(nx / len, ny / len, nz / len)
        } else throw new Error(`${name}: missing normals`)
        if (img) {
          uv.getElement(i, t)
          const s = sample(img, t[0], t[1])
          C.push(...s.map((c, k) => srgbToLinear(c) * base[k]))
        } else C.push(...flat)
      }
      const idx = prim.getIndices()
      if (idx) for (let i = 0; i < idx.getCount(); i += 1) I.push(offset + idx.getScalar(i))
      else for (let i = 0; i < pos.getCount(); i += 1) I.push(offset + i)
    }
  }
  const prim = out.createPrimitive()
    .setAttribute('POSITION', acc('VEC3', new Float32Array(P)))
    .setAttribute('NORMAL', acc('VEC3', new Float32Array(N)))
    .setAttribute('COLOR_0', acc('VEC3', new Float32Array(C)))
    .setIndices(acc('SCALAR', new Uint32Array(I)))
    .setMaterial(material)
  const sourceTris = I.length / 3
  if (opts.simplify) {
    // Weld identical vertices first (colour seams stay split, so colour regions keep their borders).
    weldPrimitive(prim)
    simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: opts.simplify, error: opts.error ?? 0.02, lockBorder: false })
    compactPrimitive(prim) // drop the vertices the simplifier no longer references
  }
  // Centre on x/z, stand on y = 0 (after simplification, so the declared size is the shipped size).
  const posAcc = prim.getAttribute('POSITION'), arr = posAcc.getArray()
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < arr.length; i += 3) for (let k = 0; k < 3; k += 1) { min[k] = Math.min(min[k], arr[i + k]); max[k] = Math.max(max[k], arr[i + k]) }
  const shift = [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2]
  for (let i = 0; i < arr.length; i += 3) for (let k = 0; k < 3; k += 1) arr[i + k] -= shift[k]
  posAcc.setArray(arr)
  const indices = prim.getIndices().getArray()
  if (posAcc.getCount() <= 65535) prim.getIndices().setArray(new Uint16Array(indices))
  const tris = prim.getIndices().getCount() / 3
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]].map((v) => +v.toFixed(4))
  const node = out.createNode(name).setMesh(out.createMesh(name).addPrimitive(prim)).setExtras({ pack: packId, source: rel.split('/').pop(), size })
  outScene.addChild(node)
  stats.models.push({ node: name, pack: packId, member: rel, tris, sourceTris, size, recolour: RECOLOUR[name] ?? null, simplify: opts.simplify ?? null, simplifyError: opts.simplify ? (opts.error ?? 0.02) : null })
}

await out.transform(dedup(), weld(), prune({ keepExtras: true }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 12, quantizeNormal: 8, quantizeColor: 8 }))
const glb = await io.writeBinary(out)
const outPath = resolve(args.out)
writeFileSync(outPath, glb)
const pkgVersion = (n) => JSON.parse(readFileSync(join(resolve(args.tool), n, 'package.json'), 'utf8')).version
stats.output = { file: outPath, bytes: glb.byteLength, sha256: sha256(glb), nodes: stats.models.length, triangles: stats.models.reduce((t, m) => t + m.tris, 0) }
stats.members = Object.fromEntries(memberHashes)
stats.zips = Object.fromEntries(Object.entries(PACKS).map(([id, p]) => {
  const bytes = readFileSync(join(resolve(args.packs), p.zip))
  return [id, { file: p.zip.split('/').pop(), bytes: bytes.byteLength, sha256: sha256(bytes) }]
}))
stats.packs = PACKS
stats.toolchain = { gltfTransform: pkgVersion('@gltf-transform/core'), functions: pkgVersion('@gltf-transform/functions'), meshoptimizer: pkgVersion('meshoptimizer'), sharp: pkgVersion('sharp'), node: process.version }
if (args.stats) writeFileSync(resolve(args.stats), JSON.stringify(stats, null, 2))

// PROVENANCE.json next to the GLB (same shape as src/assets/models/schoolyard/PROVENANCE.json).
const usedPacks = Object.entries(PACKS).filter(([id]) => stats.models.some((m) => m.pack === id))
const provenance = {
  asset: 'Stage 8 market street (새싹 상점가) free-pack dressing - edge goods tables and shop displays, food on the decorative stall shelves, market stalls / booths / hand cart / lanterns / parasol table past the north arch, low goods stands past the south edge',
  created: '2026-12-05',
  packs: usedPacks.map(([id, p]) => ({ id, pack: p.name, author: p.author, url: p.url, license: { id: p.license, url: 'http://creativecommons.org/publicdomain/zero/1.0/', statement: p.licenseFile }, downloaded: p.downloaded, zip: stats.zips[id], licenseSnapshot: `F:/ezs-work/assets_cc0/${p.snapshot}` })),
  license: { id: 'CC0-1.0', url: 'http://creativecommons.org/publicdomain/zero/1.0/', attribution: 'not required; credits in License.txt', file: 'License.txt (pack License.txt texts verbatim)' },
  nodes: stats.models.map((m) => ({ node: m.node, pack: m.pack, member: m.member.split('/extracted/')[1] ?? m.member, memberSha256: stats.members[m.member], triangles: m.tris, ...(m.simplify ? { sourceTriangles: m.sourceTris, simplify: { ratio: m.simplify, error: m.simplifyError } } : {}), size: m.size, ...(m.recolour ? { recolour: m.recolour } : {}) })),
  modifications: [
    `Only the ${stats.models.length} models listed under nodes are included (one root node each, named by our key).`,
    'Each model: all mesh nodes flattened (world matrix baked), centred on x/z, standing on y = 0, all primitives merged into one primitive.',
    'Textures dropped: each Kenney colormap was sampled (bilinear) at every vertex UV and stored as linear vertex colours (COLOR_0); UVs dropped. The colormaps are plain colour swatches (no lettering, no logos).',
    'Material-colour parts recoloured from a fixed table (RECOLOUR in the build script): Mini Arcade claw-machine "glass" -> #BFE3F2 (opaque pale blue).',
    `Simplified with meshoptimizer (weld, then simplify toward the index ratio within the relative error): ${stats.models.filter((m) => m.simplify).map((m) => `${m.node} ${m.sourceTris} -> ${m.tris} tris (ratio ${m.simplify}, error ${m.simplifyError})`).join(", ")}.`,
    'One shared untextured material; @gltf-transform dedup + weld + prune + meshopt (EXT_meshopt_compression + KHR_mesh_quantization, position 12 bit, normal 8 bit, colour 8 bit).',
  ],
  output: { file: 'market_dressing.glb', bytes: stats.output.bytes, sha256: stats.output.sha256, nodes: stats.output.nodes, triangles: stats.output.triangles, textures: 0, toolchain: stats.toolchain, script: 'scripts/build_market_dressing.mjs (--packs F:/ezs-work/assets_cc0)' },
  runtime: 'src/components/expansion/marketDressing.js (layout + merge into region chunks via schoolyardDressing.js buildDressingChunks, vertex-colour toon + inverted-hull outline shared with the hand-built props)',
}
writeFileSync(join(dirname(outPath), 'PROVENANCE.json'), `${JSON.stringify(provenance, null, 2)}\n`)

// License.txt: every used pack's own License.txt, verbatim.
const rule = '='.repeat(72)
const license = [
  'market_dressing.glb - Stage 8 market street dressing (Escape! zombie school)',
  '',
  `Every model in this GLB comes from one of the ${usedPacks.length} free asset packs below. All of them are released`,
  'under Creative Commons Zero (CC0 1.0 Universal): http://creativecommons.org/publicdomain/zero/1.0/',
  'Attribution is not required; credit is given here anyway. Modifications: see PROVENANCE.json.',
  '',
  ...usedPacks.flatMap(([, p]) => [rule, `Kenney - ${p.name}  -  ${p.url}`, 'License.txt inside the downloaded zip (verbatim):', readFileSync(join(resolve(args.packs), p.licenseText), 'utf8').replace(/\r\n/g, '\n').trimEnd(), '']),
].join('\n')
writeFileSync(join(dirname(outPath), 'License.txt'), `${license}\n`)
console.log(`wrote ${outPath} bytes=${glb.byteLength} nodes=${stats.output.nodes} tris=${stats.output.triangles}`)
