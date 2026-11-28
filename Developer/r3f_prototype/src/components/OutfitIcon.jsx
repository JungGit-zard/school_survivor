// Small flat picture of each Rosari outfit for the wardrobe cards and the "new outfit" result notice.
// Inline SVG only (no images, no WebGL). Colours are copied by hand from rosariOutfits.js (threemini's
// look source) so this file never imports the 3D outfit module. locked → the same shape as a dark
// silhouette, so a player sees the shape of the goal but not its colours.

const SKIN = '#ffe0c9'
const OUTLINE = '#3a2236'

// body = jacket/top, inner = shirt V, accent = tie/ribbon, skirt = lower body.
const LOOKS = {
  default: { body: '#c8323f', inner: '#fffaf4', accent: '#f2c230', skirt: '#4f8fd6' },
  winter: { body: '#8a2639', inner: '#fffaf4', accent: '#23305e', skirt: '#5c1d2d' },
  raincoat: { body: '#c9a227', inner: '#c9a227', accent: '#8f6f1c', skirt: '#b8931f', longCoat: true },
  gym: { body: '#f2f4f8', inner: '#1b3f8c', accent: '#1b3f8c', skirt: '#1b3f8c', zipper: true },
  apron: { body: '#f4f4f0', inner: '#f4f4f0', accent: '#d8d8d0', skirt: '#ecece6', apron: true },
  grad: { body: '#c8323f', inner: '#fffaf4', accent: '#f2c230', skirt: '#4f8fd6', cap: true },
  prefect: { body: '#1f2a4d', inner: '#fffaf4', accent: '#c8202f', skirt: '#2a3558', armband: true },
  sportsDay: { body: '#f2f2ee', inner: '#f2f2ee', accent: '#1f2a4d', skirt: '#1f2a4d', headband: true, shorts: true },
}

export default function OutfitIcon({ outfitId, size = 40, locked = false }) {
  const look = LOOKS[outfitId] ?? LOOKS.default
  const dark = '#2b2530'
  const c = (color) => (locked ? dark : color)
  const stroke = locked ? '#151118' : OUTLINE
  const lower = look.longCoat ? 'M11 25h18l2 11H9z' : look.shorts ? 'M12 25h16l1 6h-7l-2-2-2 2h-7z' : 'M12 25h16l3 9H9z'
  return (
    <svg
      aria-hidden="true"
      data-outfit-icon={outfitId}
      data-outfit-icon-locked={locked ? 'true' : 'false'}
      width={size}
      height={size}
      viewBox="0 0 40 40"
      style={{ flexShrink: 0, display: 'block', opacity: locked ? 0.8 : 1 }}
    >
      {/* head */}
      <circle cx="20" cy="7" r="5" fill={c(SKIN)} stroke={stroke} strokeWidth="1.2" />
      {look.headband && <rect x="15" y="4.5" width="10" height="2.2" rx="1" fill={c('#d1242f')} />}
      {look.apron && <path d="M14.6 6.5a5.4 5.4 0 0 1 10.8 0z" fill={c('#fbfbf7')} stroke={stroke} strokeWidth="1" />}
      {look.longCoat && <path d="M14.3 8a5.8 5.8 0 0 1 11.4 0l-1.2 1a4.6 4.6 0 0 0-9 0z" fill={c(look.body)} stroke={stroke} strokeWidth="1" />}
      {look.cap && (
        <>
          <path d="M11.5 3.8 20 0.8l8.5 3-8.5 3z" fill={c('#1d1d26')} stroke={stroke} strokeWidth="0.8" />
          <path d="M27 4.4v4.2" stroke={c('#d4a53a')} strokeWidth="1.4" strokeLinecap="round" />
        </>
      )}
      {/* lower body (skirt / coat hem / shorts) */}
      <path d={lower} fill={c(look.skirt)} stroke={stroke} strokeWidth="1.2" strokeLinejoin="round" />
      {/* top: torso + sleeves */}
      <path d="M13 13h14l5 4-2.5 4-2.5-1.6V26H13v-6.6L10.5 21 8 17z" fill={c(look.body)} stroke={stroke} strokeWidth="1.2" strokeLinejoin="round" />
      {/* shirt V + tie */}
      {look.inner !== look.body && <path d="M17 13h6l-3 6z" fill={c(look.inner)} />}
      {!look.apron && !look.zipper && !look.headband && <path d="M19.2 14.5h1.6l0.4 4-1.2 1.4-1.2-1.4z" fill={c(look.accent)} />}
      {look.zipper && <path d="M20 14v12" stroke={c(look.accent)} strokeWidth="1.4" />}
      {look.apron && <path d="M15 15h10v12.5H15z" fill={c('#fbfbf7')} stroke={stroke} strokeWidth="0.9" />}
      {look.longCoat && <path d="M20 14v20" stroke={c(look.accent)} strokeWidth="1.2" />}
      {look.armband && <path d="M9.2 17.6l2.4-1.4 1.1 1.9-2.4 1.4z" fill={c(look.accent)} />}
      {look.headband && <text x="20" y="22.5" textAnchor="middle" fontSize="5" fontWeight="900" fill={c(look.accent)}>1</text>}
    </svg>
  )
}
