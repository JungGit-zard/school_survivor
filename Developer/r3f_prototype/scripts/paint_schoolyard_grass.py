# Stage 6/7 lawn map from the ambientCG Grass004 photo Terry chose (「이걸로 깔아라」), cleaned 2026-12-18.
# The photo's own blades stay visible; only what made it look dirty goes away:
#  - slow light/dark clouds are removed (high-pass), brown and grey tints are pulled to one clear green;
#  - an edge-keeping smoothing (Kuwahara) turns the photo noise into small painted blades with crisp edges;
#  - the light/dark range is evened out, so the characters stay readable on top.
# The two mowing tones come from vertex tints in schoolyardGround.js, so this map only carries the grass itself.
# It tiles (the photo tiles and every filter wraps round). Needs numpy + Pillow.
# usage (from Developer/r3f_prototype): python scripts/paint_schoolyard_grass.py [Grass004_1K-JPG_Color.jpg]
import hashlib, io, json, sys
import numpy as np
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else 'F:/ezs-work/assets_cc0/textures/ambientcg-Grass004/extracted/Grass004_1K-JPG_Color.jpg'
OUT = 'src/assets/textures/schoolyard/grass.webp'
PROV = 'src/assets/textures/schoolyard/PROVENANCE.json'
SIZE, QUALITY = 512, 60
BASE = np.array([98, 158, 70]) / 255      # the clear mid green the lawn averages to
CLOUDS, RADIUS, AMPLITUDE, HUE = 30, 2, 0.07, 0.65
LUMA = np.array([.3, .59, .11])

def blur(a, sigma):  # wrapping gaussian
    f = np.fft.fftfreq(a.shape[0])
    g = np.exp(-2 * (np.pi * sigma) ** 2 * (f[:, None] ** 2 + f[None] ** 2))[..., None]
    return np.real(np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * g, axes=(0, 1)))

def kuwahara(a, r):  # every pixel takes the mean of its calmest neighbouring quadrant: flat blades, crisp edges
    run = lambda v, axis: sum(np.roll(v, k, axis) for k in range(r + 1)) / (r + 1)
    box = lambda v: run(run(v, 0), 1)
    mean, l = box(a), a @ LUMA
    spread, best, low = box(l * l) - box(l) ** 2, None, None
    for shift in ((0, 0), (0, -r), (-r, 0), (-r, -r)):
        m, s = np.roll(mean, shift, (0, 1)), np.roll(spread, shift, (0, 1))
        if best is None: best, low = m.copy(), s.copy()
        else: k = s < low; best[k] = m[k]; low[k] = s[k]
    return best

photo = np.asarray(Image.open(SRC).convert('RGB'), float) / 255
h = kuwahara(photo - blur(photo, CLOUDS), RADIUS)
k = photo.shape[0] // SIZE
h = h.reshape(SIZE, k, SIZE, k, 3).mean((1, 3))
l = h @ LUMA
hue = h - l[..., None]
z = np.clip((l - l.mean()) / l.std(), -2, 2)[..., None]
# light blades lean warm, dark ones cool, as the painted floors of Stages 1-5 do
rgb = BASE * (1 + z * AMPLITUDE * np.array([1.25, 1, .7])) + (hue - hue.mean((0, 1))) * HUE
buf = io.BytesIO()
Image.fromarray((np.clip(rgb, 0, 1) * 255).round().astype('uint8')).save(buf, 'WEBP', quality=QUALITY, method=6)
raw = buf.getvalue()
open(OUT, 'wb').write(raw)

shown = np.asarray(Image.open(io.BytesIO(raw)).convert('RGB'), float) / 255
linear = np.where(shown <= .04045, shown / 12.92, ((shown + .055) / 1.055) ** 2.4)
mean = linear.mean((0, 1))
prov = json.load(open(PROV, encoding='utf-8'))
prov['updated'] = '2026-12-18'
prov['maps']['grass'] = {
    'source': 'ambientCG Grass004', 'member': 'Grass004_1K-JPG_Color.jpg', 'memberSha256': hashlib.sha256(open(SRC, 'rb').read()).hexdigest(),
    'script': 'scripts/paint_schoolyard_grass.py', 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(),
    'kind': 'colour', 'size': SIZE, 'quality': QUALITY, 'amplitude': AMPLITUDE, 'cloudSigma': CLOUDS, 'kuwaharaRadius': RADIUS, 'hue': HUE,
    'meanLinear': [round(float(v), 4) for v in mean], 'meanLinearLuminance': round(float(mean.mean()), 4),
}
note = 'grass.webp, cleaned 2026-12-18: the whole Grass004 photo with its blades visible; slow clouds and brown/grey tints removed, photo noise smoothed into small crisp blades (edge-keeping filter), brighter clear green, 512x512 sRGB WebP. The mowing stripes are vertex tints in schoolyardGround.js.'
prov['modifications'] = [m for m in prov['modifications'] if not m.startswith('grass.webp, ') or '2026-12-05' in m.split(':')[0]] + [note]
with open(PROV, 'w', encoding='utf-8', newline='\n') as f: f.write(json.dumps(prov, indent=2, ensure_ascii=False) + '\n')
print(len(raw), 'bytes, mean linear', prov['maps']['grass']['meanLinear'])
