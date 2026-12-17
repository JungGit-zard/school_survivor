# Stage 6/7 lawn map, repainted 2026-12-18 (replaces the soft cloudy patches of the 2026-12-05 pass).
# One clean green with small hard-edged blocky blade marks (darker tufts, lighter tips): no blur, no clouds.
# The two mowing tones come from vertex tints in schoolyardGround.js, so this map only carries the grain.
# usage (from Developer/r3f_prototype): python scripts/paint_schoolyard_grass.py
import hashlib, json, os, random
from PIL import Image

OUT = 'src/assets/textures/schoolyard/grass.webp'
PROV = 'src/assets/textures/schoolyard/PROVENANCE.json'
SIZE = 256
BASE = (92, 160, 62)
TONES = {'dark': 0.88, 'deep': 0.80, 'light': 1.10}
# blade marks as (dx, dy, w, h, tone) boxes, 2 px grid; drawn with wrap-around so the map tiles
TUFT_A = [(0, 4, 2, 6, 'dark'), (4, 0, 2, 10, 'dark'), (8, 4, 2, 6, 'dark'), (4, 0, 2, 2, 'light')]
TUFT_B = [(0, 0, 2, 6, 'dark'), (4, 2, 2, 6, 'deep'), (2, 6, 4, 2, 'dark')]
BLADE = [(0, 0, 2, 6, 'dark')]
TIP = [(0, 0, 2, 4, 'light')]
FLECK = [(0, 0, 4, 2, 'light')]

rnd = random.Random(20261218)
img = Image.new('RGB', (SIZE, SIZE), BASE)
px = img.load()
tone = lambda k: tuple(min(255, round(c * TONES[k])) for c in BASE)
def stamp(shape, x, y):
    for dx, dy, w, h, k in shape:
        for i in range(w):
            for j in range(h):
                px[(x + dx + i) % SIZE, (y + dy + j) % SIZE] = tone(k)
# jittered grid: even spread, no clumps that would read as a repeating blotch
for shape, cells, keep in ((TUFT_A, 6, .75), (TUFT_B, 7, .6), (BLADE, 11, .6), (TIP, 12, .6), (FLECK, 8, .5)):
    step = SIZE / cells
    for gx in range(cells):
        for gy in range(cells):
            if rnd.random() > keep: continue
            stamp(shape, int((gx + rnd.random()) * step) // 2 * 2, int((gy + rnd.random()) * step) // 2 * 2)
img.save(OUT, 'WEBP', lossless=True, method=6)

lin = lambda c: (c / 255 / 12.92) if c / 255 <= 0.04045 else ((c / 255 + 0.055) / 1.055) ** 2.4
data = list(img.getdata())
mean = sum((lin(r) + lin(g) + lin(b)) / 3 for r, g, b in data) / len(data)
raw = open(OUT, 'rb').read()
prov = json.load(open(PROV, encoding='utf-8'))
old = prov['maps']['grass']
prov['updated'] = '2026-12-18'
prov['maps']['grass'] = {
    'source': 'original (drawn by the script, no photo)', 'previous': old.get('previous', f"{old['source']} (painted 2026-12-05)"),
    'script': 'scripts/paint_schoolyard_grass.py', 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(),
    'kind': 'colour', 'size': SIZE, 'amplitude': 0.1, 'levels': 4, 'meanLinearLuminance': round(mean, 4),
}
note = 'grass.webp, repainted 2026-12-18 (gauntlet "outdoor"): the soft cloudy patches read as a stretched photo under the blocky characters, so the lawn is now one clean green with small hard-edged blade marks (4 tones, lossless WebP); the mowing stripes are vertex tints in schoolyardGround.js.'
prov['modifications'] = [m for m in prov['modifications'] if not m.startswith('grass.webp, repainted 2026-12-18')] + [note]
with open(PROV, 'w', encoding='utf-8', newline='\n') as f: f.write(json.dumps(prov, indent=2, ensure_ascii=False) + '\n')
print(len(raw), 'bytes, mean', round(mean, 4))
