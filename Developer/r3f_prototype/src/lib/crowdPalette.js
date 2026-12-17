// Crowd colours for the play screen (2026-12-18, gauntlet wave 1 "crowd").
//
// Why: at play size the crowd melted into one dark green lump. Skin and shirt were the same mid green, trousers,
// hair and shoes were near black, and every fodder zombie wore a different loud hat. Rules here:
//   1. one solid uniform colour per fodder kind (torso, arms and trousers of the same hue family);
//   2. skin always clearly lighter (or, on a white uniform, darker) than the shirt, so head and body separate;
//   3. nothing near black on a zombie — black is the outline's job;
//   4. bright red and pink head-tops belong to Rosari (pink hair, red jacket), so fodder hats do not use them.
// A kind that is recognised by its colour (E02 purple, E04 orange, E05 red, E06 dark red …) keeps that hue.
//
// Render-only and gameplay-only: ZOMBIE_PALETTE / ZOMBIE_LOOKS stay the canonical data, because the title screen and
// Graphics Studio draw from them. Nothing in the simulation reads this file. Pure data module, baked once at load.

// The fodder kinds (≈ 70 % of every wave). Far apart in lightness, so they also read for colour-blind players.
export const CROWD_UNIFORMS = Object.freeze({
  E01: Object.freeze({ shirt: 0x3f62c4, pants: 0x31478f, skin: 0xb4dc82, hat: 0x27397a }), // royal-blue school uniform
  E03: Object.freeze({ shirt: 0xf1efe2, pants: 0x3d9a5c, skin: 0x9fca74, hat: 0x2f7d49 }), // white gym shirt, green shorts
  E07: Object.freeze({ shirt: 0x7cc7ea, pants: 0x3f7fa8, skin: 0x74a85c, hat: 0x2f6488 }), // sky-blue uniform, smile face
  E19: Object.freeze({ shirt: 0xf06a08, pants: 0x3d5687, skin: 0xbfe08e, hat: 0x3d5687 }), // Stage 6 assembly: orange gym shirt on green grass
})

const MIN_SHIRT_L = 0.36
const MIN_PANTS_L = 0.32
const MIN_HAIR_L = 0.24
const MIN_SHOE_L = 0.26
const SKIN_GAP_L = 0.22
const SKIN_L = 0.68

export function hexToHsl(hex) {
  const r = ((hex >> 16) & 255) / 255; const g = ((hex >> 8) & 255) / 255; const b = (hex & 255) / 255
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const d = max - min; const l = (max + min) / 2
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h / 6, s, l]
}
export function hslToHex(h, s, l) {
  const a = s * Math.min(l, 1 - l)
  const f = (n) => { const k = (n + h * 12) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))) }
  return (f(0) << 16) | (f(8) << 8) | f(4)
}
// Raises a colour to at least `min` lightness and keeps its hue. Near-greys get a cool tint, not a dead grey.
export function liftHex(hex, min) {
  const [h, s, l] = hexToHsl(hex)
  if (l >= min) return hex
  return s < 0.12 ? hslToHex(0.64, 0.14, min) : hslToHex(h, Math.min(s, 0.62), min)
}
// Skin pushed away from the shirt: pale on a dark or mid shirt, mid on a white one.
export function separateSkin(skin, shirt) {
  const [h, s, l] = hexToHsl(skin); const shirtL = hexToHsl(shirt)[2]
  const want = shirtL > 0.66 ? Math.min(l, shirtL - SKIN_GAP_L) : Math.max(l, SKIN_L, shirtL + SKIN_GAP_L)
  return want === l ? skin : hslToHex(h, Math.min(0.6, Math.max(s, 0.3)), Math.min(0.86, want))
}
// Rosari's colours: saturated red to pink.
export function isHeroHue(hex) {
  const [h, s, l] = hexToHsl(hex)
  return s > 0.45 && l > 0.3 && l < 0.85 && (h > 0.86 || h < 0.035)
}

// Colour for one role of a kind. `hex` = the canonical colour.
export function crowdRoleHex(role, hex) {
  if (!Number.isFinite(hex)) return hex
  if (role === 'foot' || role === 'shoe') return liftHex(hex, MIN_SHOE_L)
  if (role === 'hair') return liftHex(hex, MIN_HAIR_L)
  if (role === 'pants' || role === 'shorts' || role === 'bottom') return liftHex(hex, MIN_PANTS_L)
  if (role === 'body' || role === 'coat' || role === 'uniform' || role === 'jersey' || role === 'cap') return liftHex(hex, MIN_SHIRT_L)
  return hex
}

// { body, skin, eye, … } of ZOMBIE_PALETTE → the same shape with the play-screen colours (extra keys untouched).
// Bosses (B..) keep their own colours. Memoised per canonical palette object + kind.
const paletteCache = new Map()
export function crowdPalette(type, palette) {
  if (/^B\d/.test(type ?? '')) return palette
  const hit = paletteCache.get(type)
  if (hit?.from === palette) return hit.to
  const to = buildCrowdPalette(type, palette)
  paletteCache.set(type, { from: palette, to })
  return to
}
function buildCrowdPalette(type, palette) {
  const u = CROWD_UNIFORMS[type]
  if (u) return Object.freeze({ ...palette, body: u.shirt, skin: u.skin, bottom: u.pants })
  const body = crowdRoleHex('body', palette.body)
  const out = { ...palette, body, skin: separateSkin(palette.skin, body) }
  if (Number.isFinite(palette.bottom)) out.bottom = crowdRoleHex('bottom', palette.bottom)
  return Object.freeze(out)
}

// One look of ZOMBIE_LOOKS → play-screen colours. Fodder: the kind's uniform, whatever the look; the looks keep
// telling bodies apart by hair, headgear, bag, build and a small skin shade. Other kinds: lift + separate.
export function crowdLook(type, look) {
  if (!look || !Object.keys(look).length) return look
  const u = CROWD_UNIFORMS[type]
  const shirt = u ? u.shirt : look.shirt != null ? crowdRoleHex('body', look.shirt) : look.shirt
  const pants = u ? u.pants : look.pants != null ? crowdRoleHex('pants', look.pants) : look.pants
  let skin = look.skin
  if (u) {
    // Shade follows the look's own skin: ± 4 % lightness around the kind's skin.
    const [h, s, l] = hexToHsl(u.skin); const own = look.skin != null ? hexToHsl(look.skin)[2] : 0.5
    skin = hslToHex(h, s, l + Math.max(-0.04, Math.min(0.04, (own - 0.5) * 0.5)))
  } else if (skin != null && shirt != null) skin = separateSkin(skin, shirt)
  const acc = (look.acc ?? []).map((item) => {
    const fix = (hex) => (u && isHeroHue(hex) ? u.hat : liftHex(hex, MIN_HAIR_L))
    return Object.freeze({ ...item, color: fix(item.color), color2: fix(item.color2) })
  })
  return Object.freeze({ ...look, shirt, pants, skin, acc: Object.freeze(acc) })
}

// Stage 6+ rigs (components/expansion/expansionInstances.js) colour whole leaves: field = shirt | pants | skin | cap |
// shoe, hex = the look's colour or the leaf's own. Caps stay different from each other; red and pink ones turn green.
export function crowdLeafHex(type, field, hex, shirtHex) {
  const u = CROWD_UNIFORMS[type]
  if (u && (field === 'shirt' || field === 'pants' || field === 'skin')) return u[field]
  if (field === 'skin') return separateSkin(hex, crowdRoleHex('body', shirtHex))
  if (field === 'cap' && isHeroHue(hex)) { const [h, s, l] = hexToHsl(hex); return hslToHex((h + 0.35) % 1, s * 0.7, l) }
  return crowdRoleHex(field === 'shirt' ? 'body' : field, hex)
}
