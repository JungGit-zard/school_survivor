"""Paints the Stage 1-5 floor art (own drawing, no outside source). Run: python scripts/generate_indoor_floor_art.py

Writes to src/assets/background_floor/:
  tile_stage01_honey.webp               repeating honey planks (6.9 units)
  tile_stage02_corridor_cream.webp      repeating cream hall tile, 4 x 4 (2.857 units)
  tile_stage04_white_ceramic_mint.webp  repeating white/mint checker, 4 x 4 (3.2 units)
  indoor_floor_atlas.webp               8 near-white zone patterns + 32 decals, tinted per vertex
Cell numbers are read by src/lib/indoorFloorArt.js. Fixed seed: the same files every run.
"""
import math
import os
import random

from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'assets', 'background_floor')
S = 4  # supersampling


def save(img, name):
    path = os.path.join(OUT, name)
    img.save(path, 'WEBP', quality=90, method=6)
    print(name, img.size, os.path.getsize(path))


def shade(c, k):
    return tuple(max(0, min(255, round(v * k))) for v in c)


def wrap_rect(d, size, x0, y0, x1, y1, fill):
    for ox in (-size, 0, size):
        d.rectangle([x0 + ox, y0, x1 + ox - 1, y1 - 1], fill=fill)


def planks(size, rows, colors, seam, light, seed):
    n = size * 2
    img = Image.new('RGB', (n, n), colors[0])
    d = ImageDraw.Draw(img)
    rnd = random.Random(seed)
    h = n / rows
    last = None
    for r in range(rows):
        y0, y1 = round(r * h), round((r + 1) * h)
        cuts = sorted([(rnd.random() * 0.22 + k / 3 + (r % 2) * 0.17) % 1 for k in range(3)])
        for k in range(3):
            a, b = cuts[k] * n, (cuts[(k + 1) % 3] + (1 if k == 2 else 0)) * n
            color = rnd.choice([c for c in colors if c != last])
            last = color
            wrap_rect(d, n, round(a), y0, round(b), y1, color)
            wrap_rect(d, n, round(a), y0, round(b), y0 + 9, shade(color, 1.07))  # lit top lip
            # two or three short flat grain dashes per board
            for _ in range(3):
                gx = a + (b - a) * (0.12 + 0.6 * rnd.random())
                gy = y0 + h * (0.28 + 0.5 * rnd.random())
                wrap_rect(d, n, round(gx), round(gy), round(gx + (b - a) * 0.2), round(gy) + 6, shade(color, 0.93))
            for nx in (a + 26, b - 34):
                for ny in (y0 + h * 0.3, y0 + h * 0.7):
                    wrap_rect(d, n, round(nx), round(ny), round(nx) + 9, round(ny) + 9, shade(color, 0.78))
            wrap_rect(d, n, round(a) - 3, y0, round(a) + 4, y1, seam)
        d.rectangle([0, y1 - 7, n, y1 - 1], fill=seam)
    return img.resize((size, size), Image.LANCZOS)


def tiles(size, n, pick, grout, groutw, seed, specks=0):
    k = size * 2
    img = Image.new('RGB', (k, k), grout)
    d = ImageDraw.Draw(img)
    rnd = random.Random(seed)
    t = k / n
    g = groutw * t / 2
    for r in range(n):
        for c in range(n):
            base = pick(r, c, rnd)
            x0, y0, x1, y1 = c * t + g, r * t + g, (c + 1) * t - g, (r + 1) * t - g
            d.rounded_rectangle([x0, y0, x1, y1], radius=t * 0.05, fill=shade(base, 0.92))
            d.rounded_rectangle([x0, y0, x1 - t * 0.025, y1 - t * 0.03], radius=t * 0.05, fill=base)
            d.rectangle([x0 + t * 0.07, y0 + t * 0.05, x1 - t * 0.12, y0 + t * 0.075], fill=shade(base, 1.05))
            for _ in range(specks):
                sx, sy = x0 + t * (0.12 + 0.7 * rnd.random()), y0 + t * (0.14 + 0.7 * rnd.random())
                e = t * 0.022
                d.rectangle([sx, sy, sx + e, sy + e], fill=shade(base, rnd.choice([0.9, 1.06])))
    return img.resize((size, size), Image.LANCZOS)


# ── zone patterns (near white, seamless inside the 232 px core, 12 px wrapped gutter) ──────────────
CORE = 232
PAD = 12


def padded(core):
    out = Image.new('RGB', (256, 256))
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            out.paste(core, (PAD + ox * CORE, PAD + oy * CORE))
    return out


def pat_parquet():
    n = CORE * S
    img = Image.new('RGB', (n, n), (205, 205, 205))
    d = ImageDraw.Draw(img)
    rnd = random.Random(5)
    half = n // 2
    for by in range(2):
        for bx in range(2):
            for i in range(4):
                v = rnd.choice([238, 246, 252, 230])
                w = half / 4
                a = [bx * half, by * half + i * w, (bx + 1) * half, by * half + (i + 1) * w]
                if (bx + by) % 2:
                    a = [bx * half + i * w, by * half, bx * half + (i + 1) * w, (by + 1) * half]
                d.rectangle([a[0] + 5, a[1] + 5, a[2] - 5, a[3] - 5], fill=(v, v, v))
    return img.resize((CORE, CORE), Image.LANCZOS)


def pat_carpet():
    n = CORE
    img = Image.new('RGB', (n, n), (240, 240, 240))
    d = ImageDraw.Draw(img)
    rnd = random.Random(8)
    # two carpet squares with opposite pile direction
    for by in range(2):
        for bx in range(2):
            x0, y0 = bx * n // 2, by * n // 2
            v = 246 if (bx + by) % 2 else 234
            d.rectangle([x0, y0, x0 + n // 2 - 1, y0 + n // 2 - 1], fill=(v, v, v))
            for _ in range(46):
                x, y = x0 + rnd.randrange(4, n // 2 - 8), y0 + rnd.randrange(4, n // 2 - 8)
                q = v + rnd.choice([-12, 9])
                q = min(255, q)
                box = [x, y, x + 5, y + 2] if (bx + by) % 2 else [x, y, x + 2, y + 5]
                d.rectangle(box, fill=(q, q, q))
            d.rectangle([x0, y0, x0 + n // 2 - 1, y0 + 1], fill=(222, 222, 222))
            d.rectangle([x0, y0, x0 + 1, y0 + n // 2 - 1], fill=(222, 222, 222))
    return img


def pat_plain():
    return Image.new('RGB', (CORE, CORE), (250, 250, 250))


def pat_hazard():
    n = CORE * S
    img = Image.new('RGB', (n, n), (250, 250, 250))
    d = ImageDraw.Draw(img)
    for k in range(-2, 4):
        x = k * n // 2
        d.polygon([(x, n), (x + n // 4, n), (x + n // 4 + n, 0), (x + n, 0)], fill=(176, 160, 146))
    return img.resize((CORE, CORE), Image.LANCZOS)


def pat_plate():
    n = CORE * S
    img = Image.new('RGB', (n, n), (236, 236, 236))
    d = ImageDraw.Draw(img)
    q = n // 4
    for r in range(4):
        for c in range(4):
            cx, cy = c * q + q // 2, r * q + q // 2
            dx, dy = (34 * S // 4 * 2, 8 * S // 4 * 2) if (r + c) % 2 else (8 * S // 4 * 2, 34 * S // 4 * 2)
            d.ellipse([cx - dx, cy - dy + 8, cx + dx, cy + dy + 8], fill=(196, 196, 196))
            d.ellipse([cx - dx, cy - dy, cx + dx, cy + dy], fill=(255, 255, 255))
    return img.resize((CORE, CORE), Image.LANCZOS)


def pat_boards():
    n = CORE * S
    img = Image.new('RGB', (n, n), (240, 240, 240))
    d = ImageDraw.Draw(img)
    for i, v in enumerate((246, 236, 250, 232)):
        x = i * n // 4
        d.rectangle([x, 0, x + n // 4, n], fill=(v, v, v))
        d.rectangle([x, 0, x + 8, n], fill=(206, 206, 206))
        y = (i * 5 % 4) * n // 4 + n // 8
        d.rectangle([x, y, x + n // 4, y + 8], fill=(206, 206, 206))
    return img.resize((CORE, CORE), Image.LANCZOS)


def pat_stripe():
    img = Image.new('RGB', (CORE, CORE), (250, 250, 250))
    d = ImageDraw.Draw(img)
    for i in range(4):
        d.rectangle([0, i * 58, CORE, i * 58 + 28], fill=(232, 232, 232))
    return img


def white_tile(r, c, rnd):
    v = rnd.choice([236, 244, 250])
    return (v, v, v)


PATTERNS = [
    lambda: tiles(CORE, 2, white_tile, (206, 206, 206), 0.05, 3),  # 0 tile
    pat_parquet,  # 1
    pat_carpet,  # 2
    pat_plain,  # 3
    pat_stripe,  # 4
    pat_hazard,  # 5
    pat_plate,  # 6
    pat_boards,  # 7
]

# ── decals (RGBA, 128 px cells, flat pixel shapes) ────────────────────────────────────────────────
FONT = {
    '0': '01110 11011 11011 11011 11011 11011 01110', '1': '00110 01110 00110 00110 00110 00110 01111',
    '2': '01110 11011 00011 00110 01100 11000 11111', '3': '11110 00011 00011 01110 00011 00011 11110',
    '4': '00110 01110 11010 11010 11111 00010 00010', '5': '11111 11000 11110 00011 00011 11011 01110',
    '6': '01110 11000 11000 11110 11011 11011 01110', '7': '11111 00011 00011 00110 00110 01100 01100',
    '8': '01110 11011 11011 01110 11011 11011 01110', '9': '01110 11011 11011 01111 00011 00011 01110',
    'A': '01110 11011 11011 11111 11011 11011 11011', 'B': '11110 11011 11011 11110 11011 11011 11110',
    'C': '01110 11011 11000 11000 11000 11011 01110', '+': '00000 00100 00100 11111 00100 00100 00000',
    '=': '00000 00000 11111 00000 11111 00000 00000', '-': '00000 00000 00000 11111 11111 00000 00000',
}
W = (255, 255, 255, 255)


def glyph(ch):
    img = Image.new('RGBA', (128, 128), (255, 255, 255, 0))
    d = ImageDraw.Draw(img)
    for r, row in enumerate(FONT[ch].split()):
        for c, v in enumerate(row):
            if v == '1':
                d.rectangle([24 + c * 16, 8 + r * 16, 24 + c * 16 + 15, 8 + r * 16 + 15], fill=W)
    return img


def shape(fn):
    def make():
        img = Image.new('RGBA', (128 * S, 128 * S), (255, 255, 255, 0))
        fn(ImageDraw.Draw(img), S)
        return img.resize((128, 128), Image.BOX)
    return make


def star_points(cx, cy, r0, r1, n, rot=-math.pi / 2):
    return [(cx + (r0 if i % 2 == 0 else r1) * math.cos(rot + i * math.pi / n),
             cy + (r0 if i % 2 == 0 else r1) * math.sin(rot + i * math.pi / n)) for i in range(n * 2)]


def arrow(d, s):
    d.polygon([(64 * s, 8 * s), (112 * s, 62 * s), (82 * s, 62 * s), (82 * s, 120 * s), (46 * s, 120 * s), (46 * s, 62 * s), (16 * s, 62 * s)], fill=W)


def feet(d, s):
    for x, y in ((18, 44), (74, 8)):
        d.rounded_rectangle([x * s, y * s, (x + 36) * s, (y + 46) * s], radius=15 * s, fill=W)
        d.rounded_rectangle([(x + 5) * s, (y + 52) * s, (x + 31) * s, (y + 74) * s], radius=10 * s, fill=W)


def star(d, s):
    d.polygon([(x * s, y * s) for x, y in star_points(64, 68, 58, 25, 5)], fill=W)


def sun(d, s):
    w = 7 * s
    d.ellipse([38 * s, 38 * s, 90 * s, 90 * s], outline=W, width=w)
    for i in range(8):
        a = i * math.pi / 4
        d.line([(64 + 36 * math.cos(a)) * s, (64 + 36 * math.sin(a)) * s, (64 + 56 * math.cos(a)) * s, (64 + 56 * math.sin(a)) * s], fill=W, width=w)


def flower(d, s):
    for i in range(5):
        a = i * math.tau / 5 - math.pi / 2
        x, y = 64 + 30 * math.cos(a), 64 + 30 * math.sin(a)
        d.ellipse([(x - 20) * s, (y - 20) * s, (x + 20) * s, (y + 20) * s], outline=W, width=6 * s)
    d.ellipse([50 * s, 50 * s, 78 * s, 78 * s], fill=W)


def splat(d, s):
    rnd = random.Random(21)
    d.ellipse([30 * s, 34 * s, 96 * s, 92 * s], fill=W)
    for i in range(9):
        a = i * math.tau / 9 + rnd.random() * 0.4
        r = 34 + rnd.random() * 16
        e = 7 + rnd.random() * 8
        x, y = 63 + r * math.cos(a), 63 + r * math.sin(a) * 0.9
        d.ellipse([(x - e) * s, (y - e) * s, (x + e) * s, (y + e) * s], fill=W)


def crack(d, s):
    w = 4 * s
    d.line([(v * s) for v in (10, 30, 40, 44, 56, 72, 84, 78, 118, 108)], fill=W, width=w)
    d.line([(v * s) for v in (40, 44, 60, 22, 78, 16)], fill=W, width=w)
    d.line([(v * s) for v in (56, 72, 46, 104)], fill=W, width=w)
    d.line([(v * s) for v in (84, 78, 104, 60)], fill=W, width=w)


def heart(d, s):
    d.ellipse([14 * s, 22 * s, 68 * s, 76 * s], fill=W)
    d.ellipse([60 * s, 22 * s, 114 * s, 76 * s], fill=W)
    d.polygon([(18 * s, 62 * s), (110 * s, 62 * s), (64 * s, 114 * s)], fill=W)


def drain(d, s):
    d.rounded_rectangle([4 * s, 4 * s, 124 * s, 124 * s], radius=8 * s, fill=(120, 128, 138, 255))
    d.rounded_rectangle([12 * s, 12 * s, 116 * s, 116 * s], radius=4 * s, fill=(196, 203, 210, 255))
    for i in range(5):
        d.rounded_rectangle([22 * s, (22 + i * 19) * s, 106 * s, (31 + i * 19) * s], radius=4 * s, fill=(64, 70, 80, 255))


def cutlery(d, s):
    for x in (22, 34, 46):
        d.rectangle([x * s, 10 * s, (x + 6) * s, 48 * s], fill=W)
    d.rectangle([22 * s, 44 * s, 52 * s, 56 * s], fill=W)
    d.rectangle([33 * s, 52 * s, 42 * s, 118 * s], fill=W)
    d.ellipse([72 * s, 10 * s, 108 * s, 62 * s], fill=W)
    d.rectangle([86 * s, 56 * s, 95 * s, 118 * s], fill=W)


def ball(d, s):
    w = 7 * s
    d.ellipse([8 * s, 8 * s, 120 * s, 120 * s], outline=W, width=w)
    d.line([64 * s, 8 * s, 64 * s, 120 * s], fill=W, width=w)
    d.line([8 * s, 64 * s, 120 * s, 64 * s], fill=W, width=w)
    d.arc([-42 * s, 14 * s, 40 * s, 114 * s], -70, 70, fill=W, width=w)
    d.arc([88 * s, 14 * s, 170 * s, 114 * s], 110, 250, fill=W, width=w)


def scuff(d, s):
    for y, a, b in ((30, 12, 78), (50, 34, 112), (74, 8, 60), (92, 48, 104)):
        d.rounded_rectangle([a * s, y * s, b * s, (y + 7) * s], radius=3 * s, fill=W)


def house(d, s):
    w = 7 * s
    d.line([(v * s) for v in (14, 62, 64, 16, 114, 62, 14, 62)], fill=W, width=w, joint='curve')
    d.rectangle([28 * s, 60 * s, 100 * s, 114 * s], outline=W, width=w)
    d.rectangle([54 * s, 82 * s, 76 * s, 114 * s], outline=W, width=w)


def crest(d, s):
    d.polygon([(v[0] * s, v[1] * s) for v in ((12, 10), (116, 10), (116, 66), (64, 122), (12, 66))], fill=W)
    d.polygon([(v[0] * s, v[1] * s) for v in ((24, 22), (104, 22), (104, 62), (64, 106), (24, 62))], fill=(168, 168, 168, 255))
    d.polygon([(x * s, y * s) for x, y in star_points(64, 56, 30, 13, 5)], fill=W)


def coffee(d, s):
    d.ellipse([14 * s, 14 * s, 112 * s, 112 * s], outline=W, width=9 * s)
    d.ellipse([96 * s, 92 * s, 116 * s, 112 * s], fill=W)


DECALS = [lambda c=c: glyph(c) for c in '0123456789ABC+=-'] + [shape(f) for f in (
    arrow, feet, star, sun, flower, splat, crack, heart, drain, cutlery, ball, scuff, house, crest, coffee)]
# order: 0-9 digits, 10 A, 11 B, 12 C, 13 +, 14 =, 15 -, 16 arrow, 17 feet, 18 star, 19 sun, 20 flower, 21 splat,
#        22 crack, 23 heart, 24 drain, 25 cutlery, 26 ball, 27 scuff, 28 house, 29 crest, 30 coffee


def atlas():
    img = Image.new('RGBA', (1024, 1024), (255, 255, 255, 0))
    for i, make in enumerate(PATTERNS):
        img.paste(padded(make()), ((i % 4) * 256, (i // 4) * 256))
    for i, make in enumerate(DECALS):
        img.paste(make(), ((i % 8) * 128, 512 + (i // 8) * 128))
    path = os.path.join(OUT, 'indoor_floor_atlas.webp')
    img.save(path, 'WEBP', quality=92, method=6, exact=True)
    print('indoor_floor_atlas.webp', img.size, os.path.getsize(path))


if __name__ == '__main__':
    save(planks(1024, 12, [(219, 168, 106), (227, 179, 118), (209, 157, 95), (233, 188, 130)], (158, 106, 60), None, 11), 'tile_stage01_honey.webp')
    save(tiles(768, 4, lambda r, c, n: n.choice([(231, 203, 152), (237, 212, 167), (223, 193, 140)]), (184, 152, 102), 0.045, 2, 3), 'tile_stage02_corridor_cream.webp')
    save(tiles(1024, 4, lambda r, c, n: n.choice([(252, 249, 238), (246, 243, 231)]) if (r + c) % 2 else n.choice([(168, 214, 198), (160, 207, 190)]), (158, 190, 178), 0.05, 4), 'tile_stage04_white_ceramic_mint.webp')
    atlas()
