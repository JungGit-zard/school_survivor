// Crowd colours for the play screen (2026-12-18, gauntlet wave 1 "crowd").
//
// Why: at play size the crowd melted into one dark green lump. Skin and shirt were the same mid green, trousers,
// hair and shoes were near black, and every fodder zombie wore a different loud hat. Rules here:
//   1. one big colour sign per fodder kind, head-top and shirt together: E01 green, E03 white, E07 yellow. E01 (the bulk of
//      every wave) is a lime head over a dull plum uniform with long sleeves. From above a pile is mostly heads and arms, so
//      one light head on one dark body is what keeps neighbours apart. (Navy read as a blue police squad; pale blue
//      shirts with brown hair broke every body into patches; green shirts with bare green arms melted into one lump.)
//      The plum is greyed: no floor has it, Stage 5's loud violet specials and Rosari's red and blue stay their own;
//   2. skin and shirt always apart in lightness, so head and body separate; green skin is a real green, not grey;
//   3. nothing near black on a zombie — black is the outline's job — and no special kind in E01's colours;
//   4. bright red and pink head-tops belong to Rosari (pink hair, red jacket), so fodder headgear does not use them.
// A kind that is recognised by its colour (E02 purple, E04 orange, E05 red, E06 dark red …) keeps that hue.
//
// Render-only and gameplay-only: ZOMBIE_PALETTE / ZOMBIE_LOOKS stay the canonical data, because the title screen and
// Graphics Studio draw from them. Nothing in the simulation reads this file. Pure data module, baked once at load.

// The fodder kinds (≈ 70 % of every wave). Far apart in lightness, so they also read for colour-blind players.
export const CROWD_UNIFORMS = Object.freeze({
  // sleeve = colour of the arms (left out: the shirt's). hat = the one tone headgear and hair lean to (left out: their own).
  E01: Object.freeze({ shirt: 0x644a66, pants: 0x3b3d4e, skin: 0x6fc23e, hat: 0x93d84f }),
  E03: Object.freeze({ shirt: 0xf1efe2, sleeve: 0x7cb84e, pants: 0x4a6f8a, skin: 0x7cb84e, hat: 0xe6e3d4 }),
  E07: Object.freeze({ shirt: 0xf7c21c, pants: 0x46506a, skin: 0x58a544, hat: 0xf2b81a }), // smile face
  E19: Object.freeze({ shirt: 0xf06a08, pants: 0x3d5687, skin: 0xbfe08e }), // Stage 6 assembly: orange gym shirt on green grass
})
// Special kinds whose own colour drowns in the green crowd, or in the cream and wood floors.
export const CROWD_KIND_COLORS = Object.freeze({
  E58: Object.freeze({ shirt: 0xf4f1e6, pants: 0x3b6fc4 }), // jump-rope ambusher: white gym top (was green)
})
// Stage 8 shoppers (MiniZombieLayer look sets) are painted with cells of one palette texture: same idea, nearest cells.
// Hats, hair styles and the things in their hands stay; only a channel the look already paints is changed.
export const CROWD_LOOK_SLOTS = Object.freeze({
  'v8-shopper': Object.freeze({ skin: 'zGreen', hair: 'zOlive', hat: 'zPale', top: 'zShadow', bottom: 'suitCharcoal' }),
})
export function crowdLookSet(visualId, lookSet) {
  const to = CROWD_LOOK_SLOTS[visualId]
  if (!to) return lookSet
  return { ...lookSet, looks: lookSet.looks.map((look) => ({ ...look, slots: Object.fromEntries(Object.entries(look.slots).map(([channel, slot]) => [channel, to[channel] ?? slot])) })) }
}
// Multiplied with the atlas colours of BlockyZombieLayer. E77 crash dummy: cool steel instead of tan on a cream mat.
export const CROWD_ATLAS_TINTS = Object.freeze({ E77: Object.freeze([0.36, 0.56, 2.3]) })

const MIN_SHIRT_L = 0.36
const MIN_PANTS_L = 0.32
const MIN_HAIR_L = 0.24
const MIN_SHOE_L = 0.26
const SKIN_GAP_L = 0.22
const SKIN_L = 0.68
const GREEN_SKIN_L = 0.58
const SPECIAL_GREEN_L = 0.56
const HEAD_MIX = 0.8 // headgear and hair lean to the kind's one head tone
const WORN_MIX = 0.55 // bags, ties and scarves lean to the uniform
const WORN_KINDS = new Set(['bag', 'tie', 'scarf', 'mask'])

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
  // Green skin has its hue to stand apart with: keep it saturated and mid-light instead of washing it out.
  if (h > 0.17 && h < 0.45) return hslToHex(h, Math.max(s, 0.42), shirtL > 0.66 ? Math.min(l, shirtL - SKIN_GAP_L) : Math.max(l, GREEN_SKIN_L, shirtL > 0.44 ? Math.min(0.72, shirtL + 0.14) : 0))
  const want = shirtL > 0.66 ? Math.min(l, shirtL - SKIN_GAP_L) : Math.max(l, SKIN_L, shirtL + SKIN_GAP_L)
  return want === l ? skin : hslToHex(h, Math.min(0.6, Math.max(s, 0.3)), Math.min(0.86, want))
}
// Rosari's colours: saturated red to pink.
export function isHeroHue(hex) {
  const [h, s, l] = hexToHsl(hex)
  return s > 0.45 && l > 0.3 && l < 0.85 && (h > 0.86 || h < 0.035)
}

export function mixHex(a, b, t) {
  const ch = (k) => Math.round(((a >> k) & 255) * (1 - t) + ((b >> k) & 255) * t) << k
  return ch(16) | ch(8) | ch(0)
}

// Colour for one role of a kind. `hex` = the canonical colour.
export function crowdRoleHex(role, hex) {
  if (!Number.isFinite(hex)) return hex
  if (role === 'foot' || role === 'shoe') return liftHex(hex, MIN_SHOE_L)
  if (role === 'hair') return liftHex(hex, MIN_HAIR_L)
  if (role === 'pants' || role === 'shorts' || role === 'bottom') return liftHex(hex, MIN_PANTS_L)
  if (role === 'body') {
    // Dark green to teal sank into the pile: the specials of that family keep the hue and go light.
    const [h, s, l] = hexToHsl(hex)
    if (h > 0.17 && h < 0.55 && s > 0.08 && l < SPECIAL_GREEN_L) return hslToHex(h, Math.min(0.6, Math.max(s, 0.35)), SPECIAL_GREEN_L)
  }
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
  if (u) return Object.freeze({ ...palette, body: u.shirt, skin: u.skin, bottom: u.pants, sleeve: u.sleeve })
  const own = CROWD_KIND_COLORS[type]
  const body = own?.shirt ?? crowdRoleHex('body', palette.body)
  const out = { ...palette, body, skin: separateSkin(palette.skin, body) }
  if (Number.isFinite(palette.bottom)) out.bottom = crowdRoleHex('bottom', palette.bottom)
  return Object.freeze(out)
}

// One look of ZOMBIE_LOOKS → play-screen colours. Fodder: the kind's uniform, whatever the look; the looks keep
// telling bodies apart by hair, headgear, bag, build and a small skin shade. Other kinds: lift + separate.
export function crowdLook(type, look) {
  if (!look || !Object.keys(look).length) return look
  const u = CROWD_UNIFORMS[type]
  const shirt = u ? u.shirt : look.shirt != null ? (CROWD_KIND_COLORS[type]?.shirt ?? crowdRoleHex('body', look.shirt)) : look.shirt
  const pants = u ? u.pants : look.pants != null ? crowdRoleHex('pants', look.pants) : look.pants
  let skin = look.skin
  if (u) {
    // Shade follows the look's own skin: ± 4 % lightness around the kind's skin.
    const [h, s, l] = hexToHsl(u.skin); const own = look.skin != null ? hexToHsl(look.skin)[2] : 0.5
    skin = hslToHex(h, s, l + Math.max(-0.04, Math.min(0.04, (own - 0.5) * 0.5)))
  } else if (skin != null && shirt != null) skin = separateSkin(skin, shirt)
  const acc = (look.acc ?? []).map((item) => {
    const worn = WORN_KINDS.has(item.kind)
    const fix = (hex) => {
      if (!u?.hat) return u && isHeroHue(hex) ? u.pants : liftHex(hex, MIN_HAIR_L)
      const to = worn ? u.shirt : u.hat
      return isHeroHue(hex) ? to : mixHex(hex, to, worn ? WORN_MIX : HEAD_MIX)
    }
    return Object.freeze({ ...item, color: fix(item.color), color2: fix(item.color2) })
  })
  return Object.freeze({ ...look, shirt, pants, skin, sleeve: u?.sleeve ? skin : undefined, thinOutline: Boolean(u), acc: Object.freeze(acc) })
}

// Stage 6+ rigs (components/expansion/expansionInstances.js) colour whole leaves: field = shirt | pants | skin | cap |
// shoe, hex = the look's colour or the leaf's own. Caps stay different from each other; red and pink ones turn green.
export function crowdLeafHex(type, field, hex, shirtHex) {
  const u = CROWD_UNIFORMS[type]
  if (u && (field === 'shirt' || field === 'pants' || field === 'skin')) return u[field]
  if (field === 'skin') return separateSkin(hex, crowdRoleHex('coat', shirtHex))
  if (field === 'cap' && isHeroHue(hex)) { const [h, s, l] = hexToHsl(hex); return hslToHex((h + 0.35) % 1, s * 0.7, l) }
  return crowdRoleHex(field === 'shirt' ? 'coat' : field, hex)
}
