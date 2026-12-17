// Stage 6 「운동장」 / Stage 7 「학교 앞 마을」 ground maps from CC0 ambientCG photo textures.
// 2026-11-17 threemini; grass 2026-11-21; painted pass 2026-12-05 (Terry 12-04 「그래픽 스타일이 갑자기 너무 달라」:
// the S6/S7 floors read as photos next to the painted S1-S5 floors — contrast 34-41 vs 6-19).
//
// Every map is now PAINTED, not photographic: the photo is only the source of the large shapes (paver joints,
// mottling, mowing patches). Each source colour map is read as DATA (JPEG decode only) and written to
// src/assets/textures/schoolyard/ as a small WebP:
//  - detail maps (<surface>.webp: track, sand, paving, kerb): luminance -> blur (removes the photo grain)
//    -> HARD posterise to a few flat levels -> median (rounds the level edges into painted blobs) -> a light
//    anti-alias blur -> normalised to mean 0.80 with a small per-surface amplitude (low contrast, like the
//    S1-S5 floors) -> 256 px WebP. At runtime (schoolyardGround.js) the map is a plain multiplier (no colour
//    space) on a toon material whose colour sets the surface's average tone.
//  - colour map (grass.webp): the Grass004 photo reduced to its mean colour plus a few flat, softly edged
//    lighter/darker patches (lighter = slightly yellower, darker = slightly bluer, like a painted lawn) and a
//    faint trace of the blade grain so it is never a flat colour. The mean colour is the photo's, so the
//    material tint and the telegraph contrast checks in schoolyardGround.js still hold.
//
// Toolchain is NOT in package.json: --tool = an `npx @gltf-transform/cli@4` cache node_modules (brings sharp).
// 2026-12-18: grass.webp is now drawn by scripts/paint_schoolyard_grass.py. Run that script again after this one.
//
// usage (from Developer/r3f_prototype):
//   node scripts/build_schoolyard_ground_textures.mjs --tool <node_modules> --src F:/ezs-work/assets_cc0/textures
//     --out src/assets/textures/schoolyard
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { writeFileSync, readFileSync, mkdirSync, existsSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, arg, i, all) => (arg.startsWith('--') ? [...acc, [arg.slice(2), all[i + 1]]] : acc), []))
for (const key of ['tool', 'src', 'out']) if (!args[key]) throw new Error(`missing --${key}`)
const sharp = createRequire(join(resolve(args.tool), 'noop.cjs'))('sharp')
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const member = (id, map = 'Color') => join(resolve(args.src), `ambientcg-${id}`, 'extracted', `${id}_1K-JPG_${map}.jpg`)

// surface -> [ambientCG id, amplitude (std of the 0..1 multiplier), posterise levels, blur sigma on the 1K source, median px]
const SURFACES = {
  track: ['Rubber003', 0.04, 4, 3.2, 5],
  sand: ['Ground054', 0.045, 4, 3.0, 5],
  paving: ['PavingStones128', 0.04, 4, 1.6, 3], // flat stone tones + painted joint lines (SEAMS below)
  kerb: ['Concrete034', 0.03, 4, 3.0, 5],
}
// Painted joint lines (like the plank seams of the Stage 1 floor): the material's own AmbientOcclusion map marks the
// joints (long straight AO minima, see below); they become a thin line `depth` darker (in multiplier units), anti-aliased.
const SEAMS = {
  paving: { map: 'AmbientOcclusion', wide: 8, share: 0.1, run: 41, keep: 0.75, grow: 1.5, depth: 0.24 },
}
// colour map -> [ambientCG id, size px, WebP quality, patch amplitude, levels, patch blur sigma, grain share]
const COLOUR_MAPS = {
  grass: ['Grass004', 256, 82, 0.11, 4, 9, 0.12],
}
const SIZE = 256, MEAN = 0.8
const WEBP = { quality: 82, effort: 6, smartSubsample: true }

// Standard scores of a single-channel float field.
function zScores(v) {
  let mean = 0
  for (const x of v) mean += x
  mean /= v.length
  let sd = 0
  for (const x of v) sd += (x - mean) ** 2
  sd = Math.sqrt(sd / v.length) || 1
  return Float32Array.from(v, (x) => (x - mean) / sd)
}
// Hard posterise of a standard score to `levels` flat steps across ±1.5 sd (no in-step detail).
const posterise = (z, levels) => {
  const step = 3 / levels
  return Math.max(-1.5, Math.min(1.5, Math.round(z / step) * step))
}
async function lumaZ(bytes, sigma, size) {
  const { data } = await sharp(bytes).grayscale().blur(sigma).resize(size, size, { kernel: 'lanczos3' }).extractChannel(0).raw().toBuffer({ resolveWithObject: true })
  return zScores(Float32Array.from(data, (x) => x / 255))
}
// Posterised field -> 8-bit -> median (rounded painted blobs) -> light anti-alias blur -> float -1.5..1.5.
async function paintedField(z, levels, median, size) {
  const bytes = Buffer.from(Array.from(z, (x) => Math.round((posterise(x, levels) + 1.5) / 3 * 255)))
  const { data } = await sharp(bytes, { raw: { width: size, height: size, channels: 1 } }).median(median).blur(0.6).extractChannel(0).raw().toBuffer({ resolveWithObject: true })
  return Float32Array.from(data, (x) => (x / 255) * 3 - 1.5)
}
const stdOf = (v) => { let m = 0; for (const x of v) m += x; m /= v.length; let s = 0; for (const x of v) s += (x - m) ** 2; return Math.sqrt(s / v.length) || 1 }

mkdirSync(resolve(args.out), { recursive: true })
const stats = {}
for (const [surface, [id, amp, levels, sigma, median]] of Object.entries(SURFACES)) {
  const bytes = readFileSync(member(id))
  const painted = await paintedField(await lumaZ(bytes, sigma, SIZE), levels, median, SIZE)
  const sd = stdOf(painted)
  const v = Float32Array.from(painted, (x) => MEAN + (x / sd) * amp)
  const seam = SEAMS[surface]
  let seamStats = null
  if (seam) {
    const aoBytes = readFileSync(member(id, seam.map))
    // Joints = thin local minima of the AO at 1K: AO minus its own wide blur (high-pass) → the lowest `share` of texels →
    // keep only texels on a long straight run (directional box average over `run` px ≥ `keep`, horizontal or vertical:
    // the running-bond joints survive, the surface pits and short cracks do not) → widen by a small blur → Lanczos down to
    // 256 px (anti-aliased line).
    const { data: ao, info: aoInfo } = await sharp(aoBytes).grayscale().extractChannel(0).raw().toBuffer({ resolveWithObject: true })
    const { data: aoWide } = await sharp(aoBytes).grayscale().blur(seam.wide).extractChannel(0).raw().toBuffer({ resolveWithObject: true })
    const W = aoInfo.width, H = aoInfo.height
    const hp = Int16Array.from(ao, (x, i) => x - aoWide[i])
    const threshold = [...hp].sort((p, q) => p - q)[Math.floor(hp.length * seam.share)]
    const line = Uint8Array.from(hp, (x) => (x <= threshold ? 1 : 0))
    const run = (dx, dy) => { // wrapping box average along one axis (the map tiles)
      const out = new Float32Array(W * H), r = (seam.run - 1) / 2
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let sum = 0
        for (let k = -r; k <= r; k++) sum += line[((y + dy * k + H) % H) * W + ((x + dx * k + W) % W)]
        out[y * W + x] = sum / seam.run
      }
      return out
    }
    const along = run(1, 0), across = run(0, 1)
    const straight = Buffer.from(Array.from(along, (x, i) => (Math.max(x, across[i]) >= seam.keep ? 255 : 0)))
    const raw1K = { raw: { width: W, height: H, channels: 1 } }
    const { data: grown } = await sharp(straight, raw1K).blur(seam.grow).extractChannel(0).raw().toBuffer({ resolveWithObject: true })
    const { data: soft } = await sharp(Buffer.from(Array.from(grown, (x) => (x > 40 ? 255 : 0))), raw1K)
      .resize(SIZE, SIZE, { kernel: 'lanczos3' }).extractChannel(0).raw().toBuffer({ resolveWithObject: true })
    for (let i = 0; i < v.length; i++) v[i] -= (soft[i] / 255) * seam.depth
    seamStats = { ...seam, member: `${id}_1K-JPG_${seam.map}.jpg`, memberSha256: sha256(aoBytes) }
  }
  // Keep the mean at exactly MEAN (the material colour is the surface's average tone).
  let mean = 0
  for (const x of v) mean += x
  mean /= v.length
  const out = Buffer.from(Array.from(v, (x) => Math.max(0, Math.min(255, Math.round((x - mean + MEAN) * 255)))))
  const webp = await sharp(out, { raw: { width: SIZE, height: SIZE, channels: 1 } }).webp(WEBP).toBuffer()
  writeFileSync(join(resolve(args.out), `${surface}.webp`), webp)
  stats[surface] = { source: `ambientCG ${id}`, member: `${id}_1K-JPG_Color.jpg`, memberSha256: sha256(bytes), bytes: webp.byteLength, sha256: sha256(webp), amplitude: amp, levels, blurSigma: sigma, median, ...(seamStats ? { seams: seamStats } : {}) }
}

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)
// Painted lawn hue drift per patch step: lighter patches lean warm (more red/green), darker lean cool.
const GRASS_HUE = [1.25, 1.0, 0.55]
for (const [name, [id, size, quality, amp, levels, sigma, grain]] of Object.entries(COLOUR_MAPS)) {
  const bytes = readFileSync(member(id))
  // Mean colour of the photo in linear light (keeps the old average tone under the same material tint).
  const { data: rgb } = await sharp(bytes).resize(size, size, { kernel: 'lanczos3' }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const meanLin = [0, 0, 0]
  for (let i = 0; i < rgb.length; i += 3) for (let c = 0; c < 3; c++) meanLin[c] += lin(rgb[i + c] / 255)
  for (let c = 0; c < 3; c++) meanLin[c] /= rgb.length / 3
  const patches = await paintedField(await lumaZ(bytes, sigma, size), levels, 7, size)
  const fine = await lumaZ(bytes, 1.2, size)
  const pSd = stdOf(patches)
  const out = Buffer.alloc(size * size * 3)
  for (let i = 0; i < size * size; i++) {
    const t = (patches[i] / pSd) * (1 - grain) + fine[i] * grain // standard-score mix: flat patches + a trace of grain
    for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.max(0, Math.min(255, Math.round(srgb(Math.max(0, meanLin[c] * (1 + t * amp * GRASS_HUE[c]))) * 255)))
  }
  const webp = await sharp(out, { raw: { width: size, height: size, channels: 3 } }).webp({ ...WEBP, quality }).toBuffer()
  // Mean linear luminance (what the shader samples from an sRGB texture), used by the macro variation.
  const { data: dec } = await sharp(webp).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  let lum = 0
  for (let i = 0; i < dec.length; i += 3) lum += (lin(dec[i] / 255) + lin(dec[i + 1] / 255) + lin(dec[i + 2] / 255)) / 3
  writeFileSync(join(resolve(args.out), `${name}.webp`), webp)
  stats[name] = { source: `ambientCG ${id}`, member: `${id}_1K-JPG_Color.jpg`, memberSha256: sha256(bytes), bytes: webp.byteLength, sha256: sha256(webp), kind: 'colour', size, quality, amplitude: amp, levels, blurSigma: sigma, grain, meanLinearLuminance: +(lum / (dec.length / 3)).toFixed(4) }
}
// The photographic JPEG maps these replace.
for (const old of ['grass.jpg', 'track.jpg', 'sand.jpg', 'paving.jpg', 'kerb.jpg']) {
  const p = join(resolve(args.out), old)
  if (existsSync(p)) rmSync(p)
}
writeFileSync(join(resolve(args.out), 'PROVENANCE.json'), `${JSON.stringify({
  asset: 'Stage 6 schoolyard / Stage 7 village ground maps, painted (Grass004 colour field floor; track, sand, paving, kerb detail maps)',
  created: '2026-11-17',
  updated: '2026-12-05',
  source: { site: 'ambientCG (https://ambientcg.com)', author: 'Lennart Demes / ambientCG', license: { id: 'CC0-1.0', url: 'https://docs.ambientcg.com/license/', attribution: 'not required' }, downloaded: '2026-11-17', archive: 'F:/ezs-work/assets_cc0/textures/ambientcg-<id>/ (zip + LICENSE_SNAPSHOT.md)' },
  maps: stats,
  modifications: [
    'Detail maps (track, sand, paving, kerb), painted 2026-12-05: only the 1K Color map of each material is used; it is converted to luminance, blurred (blurSigma, removes the photo grain), hard-posterised to a few flat levels, median-filtered into rounded painted blobs, lightly anti-aliased, normalised to mean 0.80 with the small listed amplitude and written as a 256x256 WebP. paving also gets thin painted joint lines from its own AmbientOcclusion map (seams: darkest share of texels, depth darker). At runtime the map multiplies a toon material colour chosen per surface (schoolyardGround.js / villageGround.js), so these files carry no colour of their own.',
    'grass.webp, painted 2026-12-05: the Grass004 photo reduced to its own mean colour plus flat, softly edged lighter/darker patches (posterised large-scale luminance, median-filtered; lighter patches lean warm, darker cool) and a faint trace (grain share) of the blade grain, 256x256 sRGB WebP. It covers the whole Stage 6 field floor and the Stage 7 grass under a light tint, with the cheap in-shader macro variation from the same map.',
    '2026-12-05: the photographic JPEG maps (grass.jpg, track.jpg, sand.jpg, paving.jpg, kerb.jpg) were replaced by the painted WebP maps; 2026-11-21: the former turf.jpg, outfield.jpg and dirt.jpg were removed.',
  ],
  script: 'scripts/build_schoolyard_ground_textures.mjs (--src F:/ezs-work/assets_cc0/textures)',
}, null, 2)}\n`)
console.log(Object.entries(stats).map(([k, s]) => `${k}=${s.bytes}`).join(' '), 'total', Object.values(stats).reduce((t, s) => t + s.bytes, 0), 'grassMeanLin', stats.grass.meanLinearLuminance)
