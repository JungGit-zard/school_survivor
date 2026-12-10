// Stage 8 「새싹 상점가」 market zombie hand props from the free CC0 packs -> palette-slot triangle lists. 2026-12-05, threemini.
//
// The Stage 8 zombies are drawn by MiniZombieLayer with the ONE shared Kenney Mini colour atlas (mini_zombies_kenney.glb).
// A pack prop can only merge into a zombie body part (0 extra draw calls) if it uses that same atlas, so every triangle of
// the pack model is given the nearest EXISTING palette slot (MINI_PALETTE_SLOTS, src/lib/miniZombieRoster.js) — no new
// atlas cells, no new GLB, no texture bytes. The Kenney pack colormap is sampled at the triangle's UV centroid.
// Output: src/lib/marketZombieProps.data.js (GENERATED — position triangle list + one slot per triangle, pack units,
// centred on x/z, standing on y = 0) and src/assets/models/market_zombies/PROVENANCE.json + License.txt.
//
// Packs (CC0, raw downloads + licence snapshots under F:\ezs-work\assets_cc0\, see characters\INDEX.md and
// environment\INDEX.md): Kenney Food Kit, Kenney Mini Shop. The packs are read as DATA only (glTF + PNG parsing).
//
// Toolchain is NOT in package.json: point --tool at an `npx @gltf-transform/cli@4` cache node_modules
// (@gltf-transform/*, meshoptimizer, sharp) — the same one build_market_dressing.mjs uses.
//
// usage (from Developer/r3f_prototype):
//   node scripts/build_market_zombie_props.mjs --tool <node_modules> --packs F:/ezs-work/assets_cc0
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { MINI_PALETTE_SLOTS } from '../src/lib/miniZombieRoster.js'

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, arg, i, all) => (arg.startsWith('--') ? [...acc, [arg.slice(2), all[i + 1]]] : acc), []))
for (const key of ['tool', 'packs']) if (!args[key]) throw new Error(`missing --${key}`)
const req = createRequire(join(resolve(args.tool), 'noop.cjs'))
const { NodeIO, Document } = req('@gltf-transform/core')
const { ALL_EXTENSIONS } = req('@gltf-transform/extensions')
const { weldPrimitive, simplifyPrimitive } = req('@gltf-transform/functions')
const { MeshoptSimplifier } = req('meshoptimizer')
const sharp = req('sharp')
await MeshoptSimplifier.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

const FK = 'environment/kenney-food-kit/extracted/Models/GLB format'
const MS = 'characters/kenney-mini-shop/extracted/Models/GLB format'
const kenney = (folder, name, slug, zip, downloaded) => ({ name, author: 'Kenney (www.kenney.nl)', url: `https://kenney.nl/assets/${slug}`, zip: `${folder}/${zip}`, license: 'CC0-1.0', licenseText: `${folder}/extracted/License.txt`, snapshot: `${folder}/LICENSE_SNAPSHOT.md`, downloaded })
const PACKS = {
  'kenney-food-kit': kenney('environment/kenney-food-kit', 'Food Kit', 'food-kit', 'food-kit.zip', '2026-12-02'),
  'kenney-mini-shop': kenney('characters/kenney-mini-shop', 'Mini Shop', 'mini-shop', 'mini-shop.zip', '2026-11-15'),
}

// Output prop name -> source model [, { simplify: target index ratio, error, keepBelowY: drop triangles whose centroid is
// at or above this pack-unit height (mannequin stand only) }]. Names are what src/lib/marketZombieVisuals.js asks for.
const MODELS = [
  ['pkGroceryBag', 'kenney-food-kit', `${FK}/bag.glb`],
  ['pkLeek', 'kenney-food-kit', `${FK}/leek.glb`, { simplify: 0.35, error: 0.08 }],
  ['pkCarrot', 'kenney-food-kit', `${FK}/carrot.glb`, { simplify: 0.35, error: 0.08 }],
  ['pkCabbage', 'kenney-food-kit', `${FK}/cabbage.glb`, { simplify: 0.4, error: 0.08 }],
  ['pkRadish', 'kenney-food-kit', `${FK}/radish.glb`, { simplify: 0.35, error: 0.08 }],
  ['pkFryingPan', 'kenney-food-kit', `${FK}/frying-pan.glb`, { simplify: 0.6, error: 0.05 }],
  ['pkHandTruck', 'kenney-mini-shop', `${MS}/hand-truck.glb`, { simplify: 0.7, error: 0.04 }],
  ['pkMannequinStand', 'kenney-mini-shop', `${MS}/mannequin.glb`, { keepBelowY: 0.09 }],
]

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const SLOT_LIN = MINI_PALETTE_SLOTS.map(([name, hex]) => [name, [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => srgbToLinear(v / 255))])
// Slots that are only for faces/teeth/special effects — never pick them for a prop colour.
const SKIP_SLOTS = new Set(['eye', 'mouth', 'eyeWhite', 'eyeViolet', 'eyeWhiteSpare', 'eyeCream', 'eyeDark', 'eyeAmber', 'eyeGreen', 'teeth', 'zGreen', 'zOlive', 'zPale', 'zMoss', 'zShadow'])
function nearestSlot(rgb) {
  const lin = rgb.map((v) => srgbToLinear(v / 255))
  let best = null; let bestD = Infinity
  for (const [name, c] of SLOT_LIN) {
    if (SKIP_SLOTS.has(name)) continue
    // perceptual-ish weights on linear light
    const d = 0.3 * (c[0] - lin[0]) ** 2 + 0.59 * (c[1] - lin[1]) ** 2 + 0.11 * (c[2] - lin[2]) ** 2 + 0.25 * ((c[0] - c[1]) - (lin[0] - lin[1])) ** 2 + 0.25 * ((c[1] - c[2]) - (lin[1] - lin[2])) ** 2
    if (d < bestD) { bestD = d; best = name }
  }
  return best
}

const imageCache = new Map()
async function decodeImage(texture) {
  const bytes = texture.getImage(); const key = sha256(bytes)
  if (!imageCache.has(key)) {
    const { data, info } = await sharp(Buffer.from(bytes)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    imageCache.set(key, { data, w: info.width, h: info.height })
  }
  return imageCache.get(key)
}
function texel(img, u, v) { // nearest texel (Kenney colormaps are flat swatches), sRGB 0..255
  const x = Math.min(img.w - 1, Math.max(0, Math.floor((((u % 1) + 1) % 1) * img.w))); const y = Math.min(img.h - 1, Math.max(0, Math.floor((((v % 1) + 1) % 1) * img.h)))
  const i = (y * img.w + x) * 4
  return [img.data[i], img.data[i + 1], img.data[i + 2]]
}
const applyMat4 = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]
const r3 = (v) => Math.round(v * 1000) / 1000

const props = {}
const provenance = []
const memberHashes = new Map()
for (const [name, packId, rel, opts = {}] of MODELS) {
  const file = join(resolve(args.packs), rel)
  if (!memberHashes.has(rel)) memberHashes.set(rel, sha256(readFileSync(file)))
  const doc = await io.read(file)
  if (opts.simplify) {
    for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
      weldPrimitive(prim, { tolerance: 0.0001 })
      simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: opts.simplify, error: opts.error ?? 0.02, lockBorder: false })
    }
  }
  const tris = [] // [ax,ay,az,bx,by,bz,cx,cy,cz, slot]
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]
  const meshNodes = []
  scene.traverse((node) => { if (node.getMesh()) meshNodes.push(node) })
  for (const node of meshNodes) {
    const m = node.getWorldMatrix()
    for (const prim of node.getMesh().listPrimitives()) {
      const pos = prim.getAttribute('POSITION'); const index = prim.getIndices()
      const mat = prim.getMaterial(); const tex = mat?.getBaseColorTexture()
      if (!tex) throw new Error(`${name}: untextured material ${mat?.getName()}`)
      const uv = prim.getAttribute(`TEXCOORD_${mat.getBaseColorTextureInfo()?.getTexCoord() ?? 0}`)
      const img = await decodeImage(tex)
      const n = index ? index.getCount() : pos.getCount()
      const e = []; const t = []
      for (let k = 0; k < n; k += 3) {
        const ids = [0, 1, 2].map((j) => (index ? index.getScalar(k + j) : k + j))
        const p = ids.map((i) => { pos.getElement(i, e); return applyMat4(m, e[0], e[1], e[2]) })
        let u = 0; let v = 0
        for (const i of ids) { uv.getElement(i, t); u += t[0] / 3; v += t[1] / 3 }
        const cy = (p[0][1] + p[1][1] + p[2][1]) / 3
        if (opts.keepBelowY !== undefined && cy >= opts.keepBelowY) continue
        tris.push([...p[0], ...p[1], ...p[2], nearestSlot(texel(img, u, v))])
      }
    }
  }
  // centre x/z, stand on y = 0
  let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity; let minZ = Infinity; let maxZ = -Infinity
  for (const t of tris) for (let j = 0; j < 9; j += 3) { minX = Math.min(minX, t[j]); maxX = Math.max(maxX, t[j]); minY = Math.min(minY, t[j + 1]); maxY = Math.max(maxY, t[j + 1]); minZ = Math.min(minZ, t[j + 2]); maxZ = Math.max(maxZ, t[j + 2]) }
  const cx = (minX + maxX) / 2; const cz = (minZ + maxZ) / 2
  const position = []; const slots = []
  for (const t of tris) {
    for (let j = 0; j < 9; j += 3) position.push(r3(t[j] - cx), r3(t[j + 1] - minY), r3(t[j + 2] - cz))
    slots.push(t[9])
  }
  const slotNames = [...new Set(slots)]
  props[name] = { tris: slots.length, size: [r3(maxX - minX), r3(maxY - minY), r3(maxZ - minZ)], slotNames, slots: slots.map((s) => slotNames.indexOf(s)), position }
  const pack = PACKS[packId]
  provenance.push({ prop: name, pack: pack.name, packId, member: rel.split('/').slice(-2).join('/'), memberSha256: memberHashes.get(rel), triangles: slots.length, ...(opts.simplify ? { simplified: { ratio: opts.simplify, error: opts.error ?? 0.02 } } : {}), ...(opts.keepBelowY !== undefined ? { kept: `triangles with centroid y < ${opts.keepBelowY} (display stand only)` } : {}), colours: slotNames })
  console.log(`${name.padEnd(18)} ${String(slots.length).padStart(4)} tris  size ${props[name].size.join(' x ')}  slots ${slotNames.join(',')}`)
}

const header = `// GENERATED by scripts/build_market_zombie_props.mjs — do not hand-edit. 2026-12-05, threemini.
// Stage 8 market zombie hand props from Kenney CC0 packs (Food Kit, Mini Shop). Provenance:
// src/assets/models/market_zombies/PROVENANCE.json. Each prop: triangle list (pack units, centred on x/z, standing on y = 0),
// slots[k] = index into slotNames for triangle k (palette slots already baked into mini_zombies_kenney.glb — no new atlas cells).
`
writeFileSync(resolve('src/lib/marketZombieProps.data.js'), `${header}const MARKET_ZOMBIE_PACK_PROPS = ${JSON.stringify(props)}\nexport default MARKET_ZOMBIE_PACK_PROPS\n`)

const outDir = resolve('src/assets/models/market_zombies')
mkdirSync(outDir, { recursive: true })
const usedPacks = [...new Set(MODELS.map((m) => m[1]))]
writeFileSync(join(outDir, 'PROVENANCE.json'), `${JSON.stringify({
  asset: 'Stage 8 market zombie hand props (E113-E119): free-pack models re-coloured to the Kenney Mini zombie palette slots and stored as triangle data in src/lib/marketZombieProps.data.js (no GLB, no texture)',
  created: '2026-12-05',
  generator: 'scripts/build_market_zombie_props.mjs',
  packs: usedPacks.map((id) => ({ id, pack: PACKS[id].name, author: PACKS[id].author, url: PACKS[id].url, license: { id: 'CC0-1.0', url: 'http://creativecommons.org/publicdomain/zero/1.0/', statement: 'License.txt in zip' }, downloaded: PACKS[id].downloaded, zip: { file: PACKS[id].zip.split('/').pop(), sha256: sha256(readFileSync(join(resolve(args.packs), PACKS[id].zip))) }, licenseSnapshot: `F:/ezs-work/assets_cc0/${PACKS[id].snapshot}` })),
  props: provenance,
  alsoUsed: 'Bodies: Kenney Mini Characters 2.0 (CC0) already in src/assets/models/kenney_mini/mini_zombies_kenney.glb (see its PROVENANCE.json). Hand-built props (code boxes/cylinders in src/lib/marketZombieProps.js) are project-authored.',
}, null, 2)}\n`)
const lic = usedPacks.map((id) => `==== ${PACKS[id].name} (${PACKS[id].url}) ====\n${readFileSync(join(resolve(args.packs), PACKS[id].licenseText), 'utf8').trim()}\n`).join('\n')
writeFileSync(join(outDir, 'License.txt'), lic)
console.log('wrote src/lib/marketZombieProps.data.js and', outDir)
