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
  santa: { body: '#c4202a', inner: '#c4202a', accent: '#f4f1e6', skirt: '#c4202a', santa: true },
  labcoat: { body: '#f7f7f4', inner: '#e2e5ea', accent: '#c8202f', skirt: '#efefea', labcoat: true },
  pajama: { body: '#ffbfd2', inner: '#fffaf4', accent: '#ffbfd2', skirt: '#ffbfd2', pajama: true },
  kendo: { body: '#2b3a6e', inner: '#f4f1e6', accent: '#3f5296', skirt: '#1c2448', kendo: true },
  baseball: { body: '#f4f4f0', inner: '#f4f4f0', accent: '#1f2a4d', skirt: '#ecece6', baseball: true },
  marchingBand: { body: '#1e46a0', inner: '#e6b04a', accent: '#e6b04a', skirt: '#1a2f6e', band: true },
  library: { body: '#d9c7a0', inner: '#fffaf4', accent: '#2f6b4a', skirt: '#4f8fd6', library: true },
}
const FUR = '#f4f1e6'
const BEAR = '#f2c99a'

export default function OutfitIcon({ outfitId, size = 40, locked = false }) {
  const look = LOOKS[outfitId] ?? LOOKS.default
  const dark = '#2b2530'
  const c = (color) => (locked ? dark : color)
  const stroke = locked ? '#151118' : OUTLINE
  const lower = look.longCoat || look.labcoat
    ? 'M11 25h18l2 11H9z'
    : look.shorts ? 'M12 25h16l1 6h-7l-2-2-2 2h-7z'
      : look.pajama || look.baseball ? 'M12 25h16l1 11h-7l-2-7-2 7h-7z'
        : look.kendo ? 'M12 25h16l3 11h-8.5L20 29l-2.5 7H9z' : 'M12 25h16l3 9H9z'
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
      {look.santa && (
        <>
          {/* Santa hat: red cone tipping right, fur brim, pompom */}
          <path d="M14.6 5.6 20.5 0.6l9 4.6-2.2 1.4-1.8-1.6-0.4 1z" fill={c(look.body)} stroke={stroke} strokeWidth="0.9" strokeLinejoin="round" />
          <rect x="14" y="4.6" width="12" height="2.6" rx="1.3" fill={c(FUR)} stroke={stroke} strokeWidth="0.8" />
          <circle cx="29.6" cy="5.6" r="2.1" fill={c(FUR)} stroke={stroke} strokeWidth="0.8" />
        </>
      )}
      {look.pajama && (
        <>
          {/* bear-ear hood */}
          <circle cx="15" cy="2.8" r="2.4" fill={c(BEAR)} stroke={stroke} strokeWidth="0.8" />
          <circle cx="25" cy="2.8" r="2.4" fill={c(BEAR)} stroke={stroke} strokeWidth="0.8" />
          <path d="M14.3 8a5.8 5.8 0 0 1 11.4 0l-1.2 1a4.6 4.6 0 0 0-9 0z" fill={c(look.body)} stroke={stroke} strokeWidth="1" />
        </>
      )}
      {look.labcoat && (
        <>
          {/* goggles pushed up on the head */}
          <path d="M14.6 4.6h10.8" stroke={c('#3a3f4a')} strokeWidth="1.4" />
          <circle cx="17.4" cy="3.9" r="1.9" fill={c('#ffd21f')} stroke={stroke} strokeWidth="0.8" />
          <circle cx="22.6" cy="3.9" r="1.9" fill={c('#ffd21f')} stroke={stroke} strokeWidth="0.8" />
        </>
      )}
      {look.baseball && (
        <>
          {/* navy cap: crown + bill */}
          <path d="M14.8 6.2a5.2 5.2 0 0 1 10.4 0z" fill={c(look.accent)} stroke={stroke} strokeWidth="0.9" />
          <path d="M19 5.4h9.4l-1 1.6H19z" fill={c(look.accent)} stroke={stroke} strokeWidth="0.7" strokeLinejoin="round" />
        </>
      )}
      {look.band && (
        <>
          {/* tall white shako + red plume */}
          <rect x="15.2" y="0.8" width="9.6" height="5.6" fill={c('#f4f4f0')} stroke={stroke} strokeWidth="0.9" />
          <path d="M20 1.2c-1.4-1.4-0.6-3 0.6-3.4 0.8 1.2 0.6 2.6-0.6 3.4z" fill={c('#e0283a')} transform="translate(0 1)" />
        </>
      )}
      {look.library && (
        <>
          {/* round glasses */}
          <circle cx="17.8" cy="7.4" r="1.7" fill="none" stroke={c('#3a2a22')} strokeWidth="0.8" />
          <circle cx="22.2" cy="7.4" r="1.7" fill="none" stroke={c('#3a2a22')} strokeWidth="0.8" />
          <path d="M19.5 7.2h1" stroke={c('#3a2a22')} strokeWidth="0.7" />
        </>
      )}
      {/* lower body (skirt / coat hem / shorts) */}
      <path d={lower} fill={c(look.skirt)} stroke={stroke} strokeWidth="1.2" strokeLinejoin="round" />
      {/* top: torso + sleeves */}
      <path d="M13 13h14l5 4-2.5 4-2.5-1.6V26H13v-6.6L10.5 21 8 17z" fill={c(look.body)} stroke={stroke} strokeWidth="1.2" strokeLinejoin="round" />
      {/* shirt V + tie */}
      {look.inner !== look.body && <path d="M17 13h6l-3 6z" fill={c(look.inner)} />}
      {!look.apron && !look.zipper && !look.headband && !look.santa && !look.pajama && !look.kendo && !look.baseball && !look.band && <path d="M19.2 14.5h1.6l0.4 4-1.2 1.4-1.2-1.4z" fill={c(look.accent)} />}
      {look.zipper && <path d="M20 14v12" stroke={c(look.accent)} strokeWidth="1.4" />}
      {look.apron && <path d="M15 15h10v12.5H15z" fill={c('#fbfbf7')} stroke={stroke} strokeWidth="0.9" />}
      {look.longCoat && <path d="M20 14v20" stroke={c(look.accent)} strokeWidth="1.2" />}
      {look.armband && <path d="M9.2 17.6l2.4-1.4 1.1 1.9-2.4 1.4z" fill={c(look.accent)} />}
      {look.santa && (
        <>
          <path d="M9.6 33h20.8" stroke={c(FUR)} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M20 13.4v11" stroke={c(FUR)} strokeWidth="2" />
          <path d="M16.5 13.2h7" stroke={c(FUR)} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M13.2 23.6h13.6" stroke={c('#1a1a1a')} strokeWidth="2.2" />
          <rect x="18.4" y="22.3" width="3.2" height="2.6" fill="none" stroke={c('#f2c53d')} strokeWidth="1" />
        </>
      )}
      {look.labcoat && (
        <>
          <path d="M17.6 18.5h.1M17.6 21.5h.1M17.6 24.5h.1" stroke={c('#9aa6ba')} strokeWidth="1.4" strokeLinecap="round" />
          <rect x="22.3" y="17.6" width="2.8" height="2.4" fill={c('#e2e5ea')} stroke={stroke} strokeWidth="0.5" />
          <path d="M23.7 15.6v2.4" stroke={c('#2f6fd6')} strokeWidth="1" strokeLinecap="round" />
          {/* green flask in the right hand */}
          <path d="M31.4 20.2h1.6v2.2l2 3.6h-5.6l2-3.6z" fill={c('#53e028')} stroke={stroke} strokeWidth="0.8" strokeLinejoin="round" />
        </>
      )}
      {look.pajama && (
        <>
          <circle cx="16.4" cy="17" r="0.9" fill={c(look.inner)} />
          <circle cx="23.4" cy="19.6" r="0.9" fill={c(look.inner)} />
          <circle cx="17.6" cy="23.2" r="0.9" fill={c(look.inner)} />
          <circle cx="15.6" cy="30.5" r="0.9" fill={c(look.inner)} />
          <circle cx="24.4" cy="29" r="0.9" fill={c(look.inner)} />
          {/* pillow under the left arm */}
          <rect x="3.6" y="16.4" width="7.6" height="5.4" rx="2" fill={c('#cfe6ff')} stroke={stroke} strokeWidth="0.9" />
        </>
      )}
      {look.kendo && (
        <>
          {/* crossed wrap collar */}
          <path d="M16.4 13.2l6.4 7M23.6 13.2l-5.6 6.2" stroke={c(look.accent)} strokeWidth="1.6" />
          {/* shinai out of the right hand */}
          <path d="M31 19.6l2.2 1.2" stroke={c('#f4f1e6')} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M32 18.8l-1 2.2" stroke={c('#2a2a30')} strokeWidth="1.2" />
          <path d="M32.6 21l4.6 13.4" stroke={c('#e2c98a')} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M36.8 33.2l0.6 1.8" stroke={c('#f4f1e6')} strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {look.baseball && (
        <>
          <path d="M16.4 14v11.4M18.4 14v11.4M21.6 14v11.4M23.6 14v11.4" stroke={c(look.accent)} strokeWidth="0.5" />
          <path d="M20 13.6v12" stroke={c(look.accent)} strokeWidth="1" />
          {/* brown mitt on the left hand */}
          <path d="M4.6 17.4h5.2v4.6a2.6 2.6 0 0 1-5.2 0z" fill={c('#8b4a22')} stroke={stroke} strokeWidth="0.8" />
        </>
      )}
      {look.band && (
        <>
          <path d="M16.6 16h6.8M16.6 18.8h6.8M16.6 21.6h6.8M20 14.6v8.4" stroke={c(look.accent)} strokeWidth="1.1" />
          {/* big snare drum on the chest */}
          <path d="M12.6 18.6v4a7.4 1.9 0 0 0 14.8 0v-4a7.4 1.9 0 0 1-14.8 0z" fill={c('#c8202f')} stroke={stroke} strokeWidth="0.7" />
          <ellipse cx="20" cy="18.6" rx="7.4" ry="1.9" fill={c('#fbfbf7')} stroke={stroke} strokeWidth="0.7" />
          <path d="M31.4 20.6l3-4.6" stroke={c('#e2c98a')} strokeWidth="1.1" strokeLinecap="round" />
        </>
      )}
      {look.library && (
        <>
          <circle cx="20" cy="22" r="0.6" fill={c('#7a5a3a')} />
          <circle cx="20" cy="24.2" r="0.6" fill={c('#7a5a3a')} />
          <path d="M13.2 25.4h13.6" stroke={c('#c9b48a')} strokeWidth="1.4" />
          {/* red book in the right hand */}
          <rect x="30.2" y="19.6" width="4.2" height="5.6" fill={c('#9c2f2f')} stroke={stroke} strokeWidth="0.7" />
          <path d="M34 20.2v4.4" stroke={c('#fbf6e8')} strokeWidth="0.8" />
        </>
      )}
      {look.headband && <text x="20" y="22.5" textAnchor="middle" fontSize="5" fontWeight="900" fill={c(look.accent)}>1</text>}
    </svg>
  )
}
