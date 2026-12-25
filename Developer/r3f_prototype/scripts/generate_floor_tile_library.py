"""Paints the shared floor tile library (own drawing, no outside source). Run: python -P scripts/generate_floor_tile_library.py [contact_sheet.png]

Writes src/assets/background_floor/floor_tile_library.webp: 16 columns of 128 px cells (4 px gutter, 120 px drawing).
Two kinds of cells, read by src/lib/floorTileLibrary.js (same row numbers there):
  body   opaque, near-white greys: grout edge, bevel light from the top left, glaze, small wear. A vertex tint colours it.
  motif  white + alpha: the pattern printed on the tile. It gets a second tint, so one tile can be coral with a cream star.
Every drawing differs a little from its neighbours in the row. Fixed seeds: the same file every run.
"""
import math
import os
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'assets', 'background_floor', 'floor_tile_library.webp')
CELL, PAD, CORE, COLS = 128, 4, 120, 16
S = 4  # supersampling
N = CORE * S
EDGE = 2.2  # half of the joint between two tiles, px of the 120 px drawing


def sc(*v):
    return [k * S for k in v]


def canvas(fill=0):
    img = Image.new('L', (N, N), fill)
    return img, ImageDraw.Draw(img)


def rot(points, deg, cx=60, cy=60):
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    return [(cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c) for x, y in points]


def poly(d, points, fill=255):
    d.polygon([(x * S, y * S) for x, y in points], fill=fill)


def disc(d, x, y, r, fill=255):
    d.ellipse(sc(x - r, y - r, x + r, y + r), fill=fill)


def ring(d, x, y, r, w, fill=255):
    d.ellipse(sc(x - r, y - r, x + r, y + r), outline=fill, width=round(w * S))


def box(d, x0, y0, x1, y1, fill=255, r=0):
    if r:
        d.rounded_rectangle(sc(x0, y0, x1, y1), radius=r * S, fill=fill)
    else:
        d.rectangle([x0 * S, y0 * S, x1 * S - 1, y1 * S - 1], fill=fill)


def line(d, pts, w, fill=255):
    d.line([(x * S, y * S) for x, y in pts], fill=fill, width=round(w * S), joint='curve')
    for x, y in pts:
        disc(d, x, y, w / 2, fill)


def soft(rnd, amount):
    """Low-frequency tone: one tile is never evenly glazed."""
    small = Image.new('L', (4, 4))
    small.putdata([128 + rnd.randint(-100, 100) for _ in range(16)])
    big = small.resize((N, N), Image.BICUBIC)
    return big.point(lambda v: round(255 - amount + (v - 128) / 128 * amount))


def finish(img, rnd, amount=6):
    return ImageChops.multiply(img, soft(rnd, amount))


def scuffs(d, rnd, tone, n=3, k=9):
    for _ in range(rnd.randint(max(0, n - 1), n)):
        x, y, a = rnd.uniform(16, 98), rnd.uniform(16, 98), rnd.uniform(0, math.pi)
        m = rnd.uniform(5, 15)
        d.line(sc(x, y, x + m * math.cos(a), y + m * math.sin(a)), fill=tone - k, width=round(1.1 * S))
    for _ in range(rnd.randint(3, 7)):
        x, y, e = rnd.uniform(10, 108), rnd.uniform(10, 108), rnd.uniform(0.7, 1.5)
        disc(d, x, y, e, tone - k - rnd.randint(-3, 6))


def chip(d, rnd, grout):
    """A small nick broken out of one edge."""
    side, p, w = rnd.randrange(4), rnd.uniform(18, 100), rnd.uniform(3, 6)
    pts = [(p - w, 0), (p + w, 0), (p + w * 0.5, 5.5), (p - w * 0.3, 7)]
    poly(d, rot(pts, side * 90), grout + 6)


# ── bodies ─────────────────────────────────────────────────────────────────────────────────────────
GROUT = 186


def slab(d, x0, y0, x1, y1, tone, r=3.5, lip=1.7, light=9, dark=24):
    """One raised piece: shaded right/bottom edge, lit top/left edge, flat face."""
    box(d, x0, y0, x1, y1, tone - dark, r)
    box(d, x0, y0, x1 - lip, y1 - lip, min(255, tone + light), r)
    box(d, x0 + lip, y0 + lip, x1 - lip, y1 - lip, tone, max(1, r - 1))


def body_glaze(i, rnd):
    img, d = canvas(GROUT)
    tone = [246, 243, 247, 241, 245, 242, 247, 244][i % 8]
    slab(d, EDGE, EDGE, 120 - EDGE, 120 - EDGE, tone, r=[4, 5, 3, 4, 6, 4, 3, 5][i % 8])
    if i % 4 == 1:  # a drier inner field
        box(d, 12, 12, 108, 108, tone - 3, 4)
    if i % 4 == 3:  # a faint pressed frame
        d.rounded_rectangle(sc(11, 11, 109, 109), radius=4 * S, outline=tone - 9, width=round(1.4 * S))
    scuffs(d, rnd, tone)
    if i % 3 == 0:
        chip(d, rnd, GROUT)
    return finish(img, rnd, 5)


def body_wood(i, rnd):
    """Planks along x. 0-3 three wide boards, 4-7 two, 8-11 four, 12-15 short parquet blocks."""
    img, d = canvas(176)
    kind = i // 4
    rows = [3, 2, 4, 3][kind]
    h = (120 - EDGE * 2) / rows
    last = 0
    for r in range(rows):
        y0, y1 = EDGE + r * h, EDGE + (r + 1) * h
        cuts = [EDGE, 120 - EDGE]
        if kind == 3:
            cuts = [EDGE, 60 + (12 if r % 2 else -12) + rnd.uniform(-3, 3), 120 - EDGE]
        elif (i + r) % 3 == 0:
            cuts = [EDGE, rnd.uniform(34, 86), 120 - EDGE]
        for a, b in zip(cuts, cuts[1:]):
            tone = rnd.choice([t for t in (248, 240, 231, 244, 226) if t != last])
            last = tone
            slab(d, a + 0.5, y0 + 0.5, b - 0.5, y1 - 0.5, tone, r=1.6, lip=1.4, light=7, dark=20)
            for _ in range(3 + kind // 2):  # grain
                gx, gy = rnd.uniform(a + 5, max(a + 6, b - 26)), rnd.uniform(y0 + 6, y1 - 6)
                m = rnd.uniform(12, min(46, b - gx - 4)) if b - gx > 18 else 8
                d.line([(gx * S, gy * S), ((gx + m * 0.5) * S, (gy + rnd.uniform(-1.6, 1.6)) * S), ((gx + m) * S, gy * S)], fill=tone - rnd.randint(10, 17), width=round(1.3 * S), joint='curve')
            if rnd.random() < 0.34 and b - a > 40 and h > 30:  # knot
                kx, ky = rnd.uniform(a + 14, b - 14), (y0 + y1) / 2 + rnd.uniform(-3, 3)
                d.ellipse(sc(kx - 7, ky - 4, kx + 7, ky + 4), outline=tone - 18, width=round(1.4 * S))
                d.ellipse(sc(kx - 3, ky - 1.8, kx + 3, ky + 1.8), fill=tone - 30)
            for nx in (a + 5, b - 5):  # nails
                disc(d, nx, y0 + h * 0.5 if h < 32 else y0 + h * 0.28, 1.3, tone - 46)
                if h >= 32:
                    disc(d, nx, y0 + h * 0.72, 1.3, tone - 46)
    return finish(img, rnd, 6)


def body_small(i, rnd):
    """Checker family reliefs: small pieces laid in a bond."""
    img, d = canvas(GROUT)
    tones = (248, 240, 232, 244)
    lo, hi = EDGE, 120 - EDGE
    w = hi - lo
    if i in (0, 1):  # running bond
        rows = 3 + i
        for r in range(rows):
            y0, y1 = lo + r * w / rows, lo + (r + 1) * w / rows
            cuts = [lo, lo + w / 2, hi] if r % 2 else [lo, lo + w / 4, lo + 3 * w / 4, hi]
            for a, b in zip(cuts, cuts[1:]):
                slab(d, a + 0.8, y0 + 0.8, b - 0.8, y1 - 0.8, rnd.choice(tones), r=2, lip=1.3)
    elif i in (2, 3):  # basket weave
        k = 3 if i == 2 else 2
        q = w / 2
        for by in range(2):
            for bx in range(2):
                for n in range(k):
                    x0, y0 = lo + bx * q, lo + by * q
                    a = (x0, y0 + n * q / k, x0 + q, y0 + (n + 1) * q / k) if (bx + by) % 2 else (x0 + n * q / k, y0, x0 + (n + 1) * q / k, y0 + q)
                    slab(d, a[0] + 0.8, a[1] + 0.8, a[2] - 0.8, a[3] - 0.8, rnd.choice(tones), r=2, lip=1.3)
    elif i in (4, 5):  # herringbone, periodic over the tile
        u = w / (4 if i == 4 else 6)
        n = 4 if i == 4 else 6
        for r in range(-2, n + 2):
            for c in range(-2, n + 2):
                if (r + c) % 4 == 0:
                    a = (lo + c * u, lo + r * u, lo + (c + 2) * u, lo + (r + 1) * u)
                elif (r + c) % 4 == 2:
                    a = (lo + (c + 1) * u, lo + (r - 1) * u, lo + (c + 2) * u, lo + (r + 1) * u)
                else:
                    continue
                slab(d, a[0] + 0.7, a[1] + 0.7, a[2] - 0.7, a[3] - 0.7, rnd.choice(tones), r=1.6, lip=1.2)
    else:  # four small tiles with a diamond or a square key
        q = w / 2
        for by in range(2):
            for bx in range(2):
                slab(d, lo + bx * q + 0.9, lo + by * q + 0.9, lo + (bx + 1) * q - 0.9, lo + (by + 1) * q - 0.9, rnd.choice(tones), r=3, lip=1.4)
        if i == 6:
            poly(d, [(60, 44), (76, 60), (60, 76), (44, 60)], GROUT)
            poly(d, [(60, 47), (73, 60), (60, 73), (47, 60)], 222)
        else:
            box(d, 46, 46, 74, 74, GROUT, 2)
            slab(d, 48, 48, 72, 72, 224, r=2, lip=1.4)
    frame = Image.new('L', (N, N), 255)
    ImageDraw.Draw(frame).rectangle([0, 0, N - 1, N - 1], outline=GROUT, width=round(EDGE * S))
    img = ImageChops.darker(img, frame)
    return finish(img, rnd, 5)


def body_kitchen(i, rnd):
    img, d = canvas(GROUT - 4)
    lo, hi = EDGE, 120 - EDGE
    w = hi - lo
    tones = (250, 243, 236, 247)
    if i < 3:  # square mosaic
        n = 4 + i
        for r in range(n):
            for c in range(n):
                slab(d, lo + c * w / n + 0.8, lo + r * w / n + 0.8, lo + (c + 1) * w / n - 0.8, lo + (r + 1) * w / n - 0.8, rnd.choice(tones), r=2.2, lip=1.2)
    elif i in (3, 4):  # penny rounds / hexagons: periodic over the tile, so the sheets join
        cols, rows = (6, 6) if i == 3 else (5, 6)
        p, q = 120 / cols, 120 / rows
        tone_of = {}
        for r in range(-1, rows + 1):
            for c in range(-1, cols + 1):
                x, y = (c + 0.5 + (0.5 if r % 2 else 0)) * p, (r + 0.5) * q
                t = tone_of.setdefault((r % rows, c % cols), rnd.choice(tones))
                if i == 3:
                    disc(d, x, y, p * 0.46, t - 22)
                    disc(d, x - 0.6, y - 0.6, p * 0.42, t)
                else:
                    hx = lambda k: [(x + k * p * 0.577 * math.cos(math.radians(a)), y + k * q * 0.667 * math.sin(math.radians(a))) for a in range(30, 390, 60)]
                    poly(d, hx(0.93), t - 22)
                    poly(d, [(a - 0.6, b - 0.6) for a, b in hx(0.84)], t)
    elif i in (5, 6, 7):  # subway bricks, the last one upright
        rows = 3 if i == 5 else 4
        for r in range(rows):
            cuts = [lo, hi] if r % 2 == 0 and i == 5 else [lo, 60, hi] if r % 2 else [lo, 32, 88, hi]
            for a, b in zip(cuts, cuts[1:]):
                slab(d, a + 0.8, lo + r * w / rows + 0.8, b - 0.8, lo + (r + 1) * w / rows - 0.8, rnd.choice(tones), r=2.4, lip=1.6)
        if i == 7:
            img = img.transpose(Image.ROTATE_90)
            d = ImageDraw.Draw(img)
    elif i in (8, 9, 15):  # anti-slip studs
        slab(d, lo, lo, hi, hi, 238, r=3)
        n = 5 if i != 15 else 4
        for r in range(n):
            for c in range(n):
                x, y = 60 + (c - (n - 1) / 2) * 104 / n, 60 + (r - (n - 1) / 2) * 104 / n
                if i == 8:
                    disc(d, x + 0.9, y + 1.1, 5.4, 205)
                    disc(d, x, y, 5, 255)
                elif i == 9:
                    poly(d, [(x + 0.8, y - 5.6), (x + 7, y + 0.8), (x + 0.8, y + 7), (x - 5.4, y + 0.8)], 205)
                    poly(d, [(x, y - 6), (x + 6, y), (x, y + 6), (x - 6, y)], 255)
                else:
                    box(d, x - 7, y - 2, x + 8, y + 3.6, 205, 2)
                    box(d, x - 8, y - 3, x + 7, y + 2.6, 255, 2)
    elif i in (10, 11):  # ribs / diamond plate
        slab(d, lo, lo, hi, hi, 236, r=3)
        if i == 10:
            for k in range(9):
                y = 11 + k * 11.4
                box(d, 8, y, 112, y + 6.6, 208, 2)
                box(d, 8, y, 112, y + 5, 254, 2)
        else:
            for r in range(5):
                for c in range(5):
                    x, y = 16 + c * 22, 16 + r * 22
                    e = [(x - 8, y), (x, y - 2.6), (x + 8, y), (x, y + 2.6)]
                    e = rot(e, 90 if (r + c) % 2 else 0, x, y)
                    poly(d, [(a + 0.8, b + 1.4) for a, b in e], 202)
                    poly(d, e, 255)
    elif i in (12, 13):  # drain grate / round drain (dark slots)
        slab(d, lo, lo, hi, hi, 240, r=3)
        if i == 12:
            box(d, 12, 12, 108, 108, 214, 4)
            for k in range(6):
                box(d, 18, 18 + k * 14.6, 102, 26 + k * 14.6, 96, 3)
                box(d, 18, 24.6 + k * 14.6, 102, 26.6 + k * 14.6, 250, 1)
        else:
            disc(d, 60, 60, 41, 206)
            disc(d, 59.4, 59.4, 38, 248)
            for a in range(0, 360, 45):
                x, y = 60 + 25 * math.cos(math.radians(a)), 60 + 25 * math.sin(math.radians(a))
                disc(d, x, y, 5, 98)
            disc(d, 60, 60, 7, 98)
    else:  # 14: octagons with dots at the corners
        slab(d, lo, lo, hi, hi, 246, r=3)
        for x in (0, 120):
            for y in (0, 120):
                poly(d, [(x, y - 25), (x + 25, y), (x, y + 25), (x - 25, y)], GROUT - 4)
                poly(d, [(x, y - 22), (x + 22, y), (x, y + 22), (x - 22, y)], 216)
    return finish(img, rnd, 5)


def body_carpet(i, rnd):
    img, d = canvas(238)
    kind = i % 8
    if kind in (0, 1):  # loop pile rows / checks
        for r in range(20):
            for c in range(20):
                x, y = c * 6 + (3 if r % 2 and kind == 0 else 0), r * 6
                t = rnd.choice((250, 243, 235, 228))
                turn = kind == 1 and (r // 5 + c // 5) % 2
                box(d, x + 0.7, y + 0.9, x + (5.2 if not turn else 3), y + (3.6 if not turn else 5.4), t, 1)
    elif kind == 2:  # knit
        for c in range(-1, 9):
            for r in range(-1, 14):
                x, y = c * 15, r * 9.4
                t = rnd.choice((252, 246, 240))
                poly(d, [(x + 0.8, y), (x + 7, y + 6), (x + 7, y + 13), (x + 0.8, y + 7)], t)
                poly(d, [(x + 14.2, y), (x + 8, y + 6), (x + 8, y + 13), (x + 14.2, y + 7)], t - 9)
    elif kind == 3:  # ribbed cord
        for r in range(15):
            box(d, 0, r * 8, 120, r * 8 + 5.6, 249 if r % 3 else 240)
            box(d, 0, r * 8 + 5.6, 120, r * 8 + 8, 217)
    elif kind == 4:  # twill
        for k in range(-12, 24):
            poly(d, [(k * 10, 0), (k * 10 + 6, 0), (k * 10 + 6 - 120, 120), (k * 10 - 120, 120)], 250 if k % 2 else 244)
    elif kind == 5:  # felt with flecks
        for _ in range(260):
            x, y, a = rnd.uniform(0, 116), rnd.uniform(0, 116), rnd.uniform(0, math.pi)
            line(d, [(x, y), (x + 4 * math.cos(a), y + 4 * math.sin(a))], 1.2, rnd.choice((226, 230, 249, 252)))
    elif kind == 6:  # woven squares
        for r in range(12):
            for c in range(12):
                x, y = c * 10, r * 10
                box(d, x + 0.8, y + 0.8, x + 9.2, y + 9.2, 250 if (r + c) % 2 else 231, 1.5)
                if (r + c) % 2:
                    box(d, x + 0.8, y + 4.2, x + 9.2, y + 5.6, 236)
                else:
                    box(d, x + 4.2, y + 0.8, x + 5.6, y + 9.2, 218)
    else:  # plush: broad brushed strokes
        for r in range(24):
            for c in range(6):
                x = c * 22 + rnd.uniform(-6, 6)
                box(d, x, r * 5 + 0.6, x + 16, r * 5 + 3.6, rnd.choice((252, 246, 233)), 1.4)
    edge = Image.new('L', (N, N), 255)
    e = ImageDraw.Draw(edge)
    e.rectangle([0, 0, N - 1, N - 1], outline=214, width=round(1.1 * S))
    return finish(ImageChops.multiply(img, edge), rnd, 5)


def shard(rnd, x, y, r):
    n = rnd.choice((4, 5, 5, 6))
    a0 = rnd.uniform(0, math.tau)
    return [(x + r * rnd.uniform(0.62, 1.05) * math.cos(a0 + k * math.tau / n), y + r * rnd.uniform(0.62, 1.05) * math.sin(a0 + k * math.tau / n)) for k in range(n)]


CHIPS = ((3.2, 60), (4.6, 40), (6.4, 26), (3.8, 80), (8.4, 17), (5.4, 34), (2.6, 110), (7.2, 22))


def scatter_chips(rnd, size, count, draw):
    placed = []
    for _ in range(count * 14):
        if len(placed) >= count:
            break
        r = size * rnd.uniform(0.6, 1.25)
        x, y = rnd.uniform(5 + r, 115 - r), rnd.uniform(5 + r, 115 - r)
        if all(math.hypot(x - a, y - b) > (r + q) * 0.98 for a, b, q in placed):
            placed.append((x, y, r))
            draw(x, y, r)


def body_terrazzo(i, rnd):
    img, d = canvas(GROUT + 6)
    slab(d, EDGE, EDGE, 120 - EDGE, 120 - EDGE, 247, r=3)
    size, count = CHIPS[i % 8]
    scatter_chips(rnd, size * 0.8, round(count * 1.1), lambda x, y, r: poly(d, shard(rnd, x, y, r), rnd.choice((226, 214, 232, 255))))
    return finish(img, rnd, 4)


# ── motifs (alpha masks) ───────────────────────────────────────────────────────────────────────────
def petal(cx, cy, r0, r1, half, deg, steps=9):
    """A pointed leaf from radius r0 to r1 in direction deg."""
    pts = []
    for k in range(steps + 1):
        t = k / steps
        pts.append((r0 + (r1 - r0) * t, half * math.sin(math.pi * t)))
    pts += [(x, -y) for x, y in reversed(pts)]
    a = math.radians(deg)
    return [(cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a)) for x, y in pts]


def star(cx, cy, r0, r1, n, off=-90):
    return [(cx + (r1 if k % 2 else r0) * math.cos(math.radians(off + k * 180 / n)), cy + (r1 if k % 2 else r0) * math.sin(math.radians(off + k * 180 / n))) for k in range(n * 2)]


CORNERS = ((0, 0), (120, 0), (120, 120), (0, 120))


def spokes(n, off=0):
    return [off + k * 360 / n for k in range(n)]


def at(deg, r, cx=60, cy=60):
    return cx + r * math.cos(math.radians(deg)), cy + r * math.sin(math.radians(deg))


def motif_encaustic2(i, d, rnd):
    """The second encaustic row: the same tile factory, other printing plates."""
    if i == 0:  # daisy in a ring
        ring(d, 60, 60, 52, 6)
        for a in spokes(10):
            poly(d, petal(60, 60, 13, 42, 7.5, a))
        disc(d, 60, 60, 9)
    elif i == 1:  # tulips to the four corners
        for a in spokes(4, 45):
            x, y = at(a, 44)
            poly(d, petal(x, y, -20, 20, 13, a))
            poly(d, petal(x, y, -14, 22, 6, a + 42))
            poly(d, petal(x, y, -14, 22, 6, a - 42))
            line(d, [at(a, 10), at(a, 30)], 4.4)
        disc(d, 60, 60, 11)
        disc(d, 60, 60, 4.5, 0)
    elif i == 2:  # rounded cross in a frame
        box(d, 10, 10, 110, 110, 255, 12)
        box(d, 18, 18, 102, 102, 0, 8)
        box(d, 48, 24, 72, 96, 255, 10)
        box(d, 24, 48, 96, 72, 255, 10)
        disc(d, 60, 60, 7, 0)
    elif i == 3:  # fish scales
        for r in range(4):
            for c in range(-1, 4):
                x, y = c * 40 + (20 if r % 2 else 0) + 20, r * 30
                ring(d, x, y, 19.5, 5.5)
    elif i == 4:  # four fans
        for (x, y), a0 in zip(CORNERS, (0, 90, 180, 270)):
            for k in range(3):
                poly(d, petal(x, y, 12, 62, 8.5, a0 + 15 + k * 30))
            disc(d, x, y, 13)
    elif i == 5:  # knot
        ring(d, 42, 42, 27, 9)
        ring(d, 78, 78, 27, 9)
        ring(d, 78, 42, 27, 9)
        ring(d, 42, 78, 27, 9)
        disc(d, 60, 60, 6)
    elif i == 6:  # snow crystal
        for a in spokes(6, 30):
            line(d, [(60, 60), at(a, 48)], 6)
            for q in (24, 38):
                bx, by = at(a, q)
                for t in (-50, 50):
                    line(d, [(bx, by), at(a + t, 11, bx, by)], 4.4)
        disc(d, 60, 60, 9)
    elif i == 7:  # heart leaves
        for a in spokes(4):
            hx, hy = at(a, 34)
            pts = [at(a + t, r, hx, hy) for t, r in ((180, 24), (128, 13), (78, 17), (38, 21), (0, 12), (-38, 21), (-78, 17), (-128, 13))]
            poly(d, pts)
        for a in spokes(4, 45):
            disc(d, *at(a, 55), 7.5)
    elif i == 8:  # eight-spoke rosette
        for a in spokes(8):
            x, y = at(a, 37)
            disc(d, x, y, 12.5)
        disc(d, 60, 60, 30)
        disc(d, 60, 60, 21, 0)
        poly(d, star(60, 60, 17, 7.5, 8))
    elif i == 9:  # wave corner: two parallel bows
        for r, w in ((96, 11), (72, 11), (48, 11), (24, 11)):
            ring(d, 0, 120, r, w)
    elif i == 10:  # bell flowers from the edges, a small star between them
        for a in spokes(4):
            x, y = at(a, 52)
            disc(d, x, y, 17)
            disc(d, *at(a, 52), 9, 0)
            poly(d, petal(60, 60, 13, 37, 8, a))
        poly(d, star(60, 60, 13, 6, 8))
        for a in spokes(4, 45):
            disc(d, *at(a, 58), 8)
    elif i == 11:  # sun with rays to the edge
        for a in spokes(12):
            poly(d, [at(a - 5.5, 27), at(a + 5.5, 27), at(a, 56)])
        disc(d, 60, 60, 21)
        disc(d, 60, 60, 11, 0)
        disc(d, 60, 60, 5)
    elif i == 12:  # paper star in a disc
        disc(d, 60, 60, 50)
        poly(d, star(60, 60, 44, 20, 6), 0)
        poly(d, star(60, 60, 26, 11, 6))
    elif i == 13:  # vine
        line(d, [(x, 60 + 26 * math.sin(x / 120 * math.tau)) for x in range(-4, 126, 4)], 6)
        for x, y, a in ((30, 86, -100), (30, 86, -40), (90, 34, 80), (90, 34, 140), (60, 60, -10), (60, 60, 170)):
            poly(d, petal(x, y, 5, 33, 8, a))
    elif i == 14:  # quatrefoil line work
        for a in spokes(4, 45):
            ring(d, *at(a, 26), 27, 6)
        for a in spokes(4, 45):
            disc(d, *at(a, 26), 9)
    else:  # big four-petal blossom with cut veins
        for a in spokes(4):
            poly(d, petal(60, 60, 6, 58, 24, a))
            line(d, [at(a, 20), at(a, 42)], 4, 0)
        for a in spokes(4, 45):
            poly(d, petal(60, 60, 22, 66, 7, a))


def motif_geometric2(i, d, rnd):
    if i == 0:  # flying geese
        for k in range(3):
            y = 8 + k * 36
            poly(d, [(10, y + 32), (60, y), (110, y + 32)])
    elif i == 1:  # sawtooth star
        for a in range(0, 360, 90):
            poly(d, rot([(33, 33), (60, 33), (33, 6)], a))
            poly(d, rot([(87, 33), (60, 33), (87, 6)], a))
        box(d, 33, 33, 87, 87)
        box(d, 46, 46, 74, 74, 0)
    elif i == 2:  # steps
        for k in range(5):
            box(d, 0, k * 24, 24 + k * 24, k * 24 + 24)
    elif i == 3:  # woven bars
        for x in (22, 60, 98):
            box(d, x - 9, 0, x + 9, 120)
        for k, y in enumerate((22, 60, 98)):
            for j, x in enumerate((22, 60, 98)):
                if (k + j) % 2:
                    box(d, x - 19, y - 12, x + 19, y + 12, 0)
                    box(d, x - 19, y - 9, x + 19, y + 9)
    elif i == 4:  # triangles in a row
        for r in range(4):
            for c in range(4):
                x, y = c * 30, r * 30
                poly(d, [(x + 2, y + 28), (x + 28, y + 28), (x + (2 if r % 2 else 28), y + 3)])
    elif i == 5:  # broken dishes
        for bx, by, a in ((0, 0, 0), (60, 0, 90), (60, 60, 180), (0, 60, 270)):
            poly(d, rot([(bx, by), (bx + 60, by), (bx, by + 60)], a + 180, bx + 30, by + 30))
    elif i == 6:  # big arrow
        poly(d, [(60, 8), (112, 60), (82, 60), (82, 112), (38, 112), (38, 60), (8, 60)])
        poly(d, [(60, 34), (78, 52), (66, 52), (66, 96), (54, 96), (54, 52), (42, 52)], 0)
    elif i == 7:  # octagon and squares
        poly(d, [(38, 8), (82, 8), (112, 38), (112, 82), (82, 112), (38, 112), (8, 82), (8, 38)])
        poly(d, [(44, 22), (76, 22), (98, 44), (98, 76), (76, 98), (44, 98), (22, 76), (22, 44)], 0)
        box(d, 42, 42, 78, 78)
    elif i == 8:  # bow ties
        for x, y in ((30, 30), (90, 90)):
            poly(d, [(x - 26, y - 26), (x, y - 5), (x + 26, y - 26), (x + 26, y + 26), (x, y + 5), (x - 26, y + 26)])
        for x, y in ((90, 30), (30, 90)):
            poly(d, [(x - 26, y - 26), (x + 26, y - 26), (x + 5, y), (x + 26, y + 26), (x - 26, y + 26), (x - 5, y)])
    elif i == 9:  # rounded squares, one inside the other, off centre
        box(d, 9, 9, 111, 111, 255, 22)
        box(d, 21, 21, 111, 111, 0, 18)
        box(d, 33, 33, 105, 105, 255, 15)
        box(d, 45, 45, 105, 105, 0, 12)
        box(d, 57, 57, 97, 97, 255, 9)
    elif i == 10:  # cube
        t = [at(a, 52) for a in range(-90, 270, 60)]
        poly(d, [t[0], t[1], (60, 60), t[5]])
        poly(d, [t[2], t[3], (60, 60), t[1]], 0)
        line(d, [t[1], t[2], t[3], (60, 60), t[1]], 5)
        line(d, [t[3], t[4], t[5], (60, 60)], 5)
    elif i == 11:  # paper fan: a half circle in slices
        for k in range(6):
            if k % 2 == 0:
                poly(d, [(60, 108)] + [at(180 + k * 30 + t, 92, 60, 108) for t in range(0, 31, 6)])
        ring(d, 60, 108, 98, 7)
        box(d, 0, 106, 120, 120, 0)
        disc(d, 60, 106, 15)
        box(d, 8, 104, 112, 111)
    elif i == 12:  # half moons
        for y in (4, 64):
            for x in (2, 62):
                d.pieslice(sc(x, y, x + 56, y + 56), 180, 360, fill=255)
                d.pieslice(sc(x + 14, y + 14, x + 42, y + 42), 180, 360, fill=0)
    elif i == 13:  # corner bows, one corner
        for r, w in ((108, 13), (80, 13), (52, 13)):
            ring(d, 0, 0, r, w)
        disc(d, 0, 0, 26)
    elif i == 14:  # confetti squares, each a little turned
        for r in range(3):
            for c in range(3):
                x, y = 22 + c * 38, 22 + r * 38
                k = 11 if (r + c) % 2 else 8
                poly(d, rot([(x - k, y - k), (x + k, y - k), (x + k, y + k), (x - k, y + k)], rnd.uniform(-24, 24), x, y))
    else:  # ladder of diamonds
        for k, w in ((0, 26), (1, 20), (2, 14)):
            for s in (-1, 1) if k else (1,):
                x = 60 + s * k * 27
                poly(d, [(x, 60 - w * 1.9), (x + w * 0.55, 60), (x, 60 + w * 1.9), (x - w * 0.55, 60)])
        box(d, 8, 6, 112, 11)
        box(d, 8, 109, 112, 114)


def motif_encaustic(i, d, rnd):
    if i in (0, 1):  # eight-point star with a hole
        sq = [(26, 26), (94, 26), (94, 94), (26, 94)]
        poly(d, sq)
        poly(d, rot(sq, 45))
        disc(d, 60, 60, 15 + i * 6, 0)
        if i:
            disc(d, 60, 60, 11)
            for x, y in CORNERS:
                disc(d, x, y, 17)
    elif i in (2, 3):  # clover
        for a in range(45, 405, 90):
            x, y = 60 + 23 * math.cos(math.radians(a)), 60 + 23 * math.sin(math.radians(a))
            disc(d, x, y, 22)
            if i == 3:
                disc(d, x, y, 12, 0)
        disc(d, 60, 60, 10, 0 if i == 2 else 255)
    elif i in (4, 5):  # leaf cross
        for a in range(45, 405, 90):
            poly(d, petal(60, 60, 8, 74, 17 - i % 2 * 5, a))
            if i == 4:
                line(d, [(60 + 20 * math.cos(math.radians(a)), 60 + 20 * math.sin(math.radians(a))), (60 + 52 * math.cos(math.radians(a)), 60 + 52 * math.sin(math.radians(a)))], 2.6, 0)
        if i == 5:
            disc(d, 60, 60, 12)
            for a in range(0, 360, 90):
                poly(d, petal(60, 60, 16, 50, 8, a))
    elif i in (6, 7):  # quarter rings on two corners: four tiles make a circle or a wave
        for x, y in (CORNERS[0], CORNERS[2]):
            disc(d, x, y, 72)
            disc(d, x, y, 46, 0)
            if i == 7:
                disc(d, x, y, 28)
    elif i in (8, 9):  # quarter discs on four corners
        for x, y in CORNERS:
            disc(d, x, y, 43)
            if i == 9:
                disc(d, x, y, 27, 0)
                disc(d, x, y, 14)
        poly(d, star(60, 60, 25, 25 if i == 8 else 11, 4, 0) if i == 9 else [(60, 40), (80, 60), (60, 80), (40, 60)])
    elif i in (10, 11):  # cross with flared arms
        for a in range(0, 360, 90):
            poly(d, rot([(54, 60), (40, 10), (80, 10), (66, 60)], a))
        disc(d, 60, 60, 13, 0 if i == 10 else 255)
        if i == 11:
            for a in range(45, 405, 90):
                disc(d, 60 + 46 * math.cos(math.radians(a)), 60 + 46 * math.sin(math.radians(a)), 7.5)
            disc(d, 60, 60, 6, 0)
    elif i in (12, 13):  # flower
        n = 8 if i == 12 else 6
        for k in range(n):
            poly(d, petal(60, 60, 12, 50, 13 if n == 8 else 17, k * 360 / n))
        disc(d, 60, 60, 9)
        if i == 13:
            for x, y in CORNERS:
                disc(d, x, y, 20)
    elif i == 14:  # lantern lattice
        poly(d, [(60, 6), (78, 30), (108, 42), (114, 60), (108, 78), (78, 90), (60, 114), (42, 90), (12, 78), (6, 60), (12, 42), (42, 30)])
        poly(d, [(60, 24), (71, 41), (94, 53), (97, 60), (94, 67), (71, 79), (60, 96), (49, 79), (26, 67), (23, 60), (26, 53), (49, 41)], 0)
        poly(d, star(60, 60, 15, 7, 4))
    else:  # compass star
        poly(d, star(60, 60, 54, 13, 4))
        poly(d, star(60, 60, 34, 12, 4, -45))
        disc(d, 60, 60, 7, 0)
        for x, y in CORNERS:
            disc(d, x, y, 15)


def motif_geometric(i, d, rnd):
    if i in (0, 1):  # half-square triangle
        poly(d, [(0, 0), (120, 0), (0, 120)])
        if i:
            poly(d, [(16, 16), (78, 16), (16, 78)], 0)
            poly(d, [(27, 27), (52, 27), (27, 52)])
    elif i in (2, 3):  # diamond
        poly(d, [(60, 5), (115, 60), (60, 115), (5, 60)])
        poly(d, [(60, 26), (94, 60), (60, 94), (26, 60)], 0)
        if i == 3:
            poly(d, [(60, 40), (80, 60), (60, 80), (40, 60)])
    elif i in (4, 5):  # pinwheel
        for a in range(0, 360, 90):
            poly(d, rot([(60, 60), (60, 4), (4, 4)] if i == 4 else [(60, 60), (60, 8), (22, 22)], a))
        if i == 5:
            box(d, 48, 48, 72, 72)
            box(d, 54, 54, 66, 66, 0)
    elif i in (6, 7):  # hourglass
        poly(d, [(0, 0), (120, 0), (60, 60)])
        poly(d, [(0, 120), (120, 120), (60, 60)])
        if i == 7:
            poly(d, [(60, 34), (86, 60), (60, 86), (34, 60)], 0)
            poly(d, [(60, 44), (76, 60), (60, 76), (44, 60)])
    elif i in (8, 9):  # diagonal stripes
        n, w = (3, 20) if i == 8 else (5, 11)
        for k in range(-n, n * 2):
            x = k * 120 / n * 1.0
            poly(d, [(x, 0), (x + w * 1.41, 0), (x + w * 1.41 - 120, 120), (x - 120, 120)])
    elif i in (10, 11):  # chevrons
        n, w = (2, 24) if i == 10 else (3, 16)
        for k in range(-1, n + 1):
            y = k * 120 / n
            poly(d, [(0, y + 48), (60, y), (120, y + 48), (120, y + 48 + w), (60, y + w), (0, y + 48 + w)])
    elif i == 12:  # corner triangles
        for a in range(0, 360, 90):
            poly(d, rot([(0, 0), (50, 0), (0, 50)], a))
        poly(d, [(60, 44), (76, 60), (60, 76), (44, 60)])
    elif i == 13:  # nested squares
        box(d, 14, 14, 106, 106)
        box(d, 27, 27, 93, 93, 0)
        box(d, 39, 39, 81, 81)
        box(d, 51, 51, 69, 69, 0)
    else:  # hexagon
        hexa = lambda k: [(60 + k * math.cos(math.radians(a)), 60 + k * math.sin(math.radians(a))) for a in range(0, 360, 60)]
        poly(d, hexa(54))
        poly(d, hexa(39), 0)
        if i == 14:
            poly(d, hexa(25))
        else:
            for a in range(0, 360, 120):
                poly(d, [(60, 60), (60 + 34 * math.cos(math.radians(a)), 60 + 34 * math.sin(math.radians(a))), (60 + 34 * math.cos(math.radians(a + 60)), 60 + 34 * math.sin(math.radians(a + 60)))])


def motif_checker(i, d, rnd):
    if i < 4:  # checks 2, 3, 4, 6
        n = (2, 3, 4, 6)[i]
        for r in range(n):
            for c in range(n):
                if (r + c) % 2 == 0:
                    g = 1.1 if i else 0
                    box(d, c * 120 / n + g, r * 120 / n + g, (c + 1) * 120 / n - g, (r + 1) * 120 / n - g, 255, 2 if i else 0)
    elif i in (4, 5):  # gingham / plaid (half tones)
        n = 3 if i == 4 else 2
        q = 120 / n
        for k in range(n):
            box(d, k * q, 0, k * q + q / 2, 120, 120)
        h, e = canvas()
        for k in range(n):
            box(e, 0, k * q, 120, k * q + q / 2, 120)
        return ImageChops.add, h
    elif i in (6, 7):  # basket strips
        k = 3 if i == 6 else 2
        q = 60
        for by in range(2):
            for bx in range(2):
                for n in range(k):
                    a = (bx * q + 3, by * q + n * q / k + 2.4, bx * q + q - 3, by * q + (n + 1) * q / k - 2.4) if (bx + by) % 2 else (bx * q + n * q / k + 2.4, by * q + 3, bx * q + (n + 1) * q / k - 2.4, by * q + q - 3)
                    box(d, *a, 255, 3)
    elif i in (8, 9):  # argyle
        for x, y in ((60, 60), (0, 0), (120, 0), (0, 120), (120, 120)):
            poly(d, [(x, y - 42), (x + 42, y), (x, y + 42), (x - 42, y)])
        if i == 9:
            for a, b in (((0, 60), (60, 0)), ((60, 120), (120, 60)), ((0, 60), (60, 120)), ((60, 0), (120, 60))):
                line(d, [a, b], 2.4)
    elif i in (10, 11):  # lattice of small diamonds
        n = 4 if i == 10 else 3
        q = 120 / n
        for r in range(n + 1):
            for c in range(n + 1):
                for ox, oy in ((0, 0), (q / 2, q / 2)):
                    x, y, k = c * q + ox, r * q + oy, q * 0.3
                    poly(d, [(x, y - k), (x + k, y), (x, y + k), (x - k, y)])
    elif i in (12, 13):  # window panes
        w = 9 if i == 12 else 6
        for p in ((30, 90) if i == 12 else (24, 60, 96)):
            box(d, p - w / 2, 0, p + w / 2, 120)
            box(d, 0, p - w / 2, 120, p + w / 2)
    elif i == 14:  # four squares with little keys
        for x in (32, 88):
            for y in (32, 88):
                box(d, x - 20, y - 20, x + 20, y + 20, 255, 3)
                box(d, x - 9, y - 9, x + 9, y + 9, 0, 2)
        poly(d, [(60, 51), (69, 60), (60, 69), (51, 60)])
    else:  # houndstooth
        for ox in (0, 60):
            for oy in (0, 60):
                poly(d, [(ox + 15, oy), (ox + 45, oy), (ox + 45, oy + 15), (ox + 60, oy + 15), (ox + 45, oy + 30), (ox + 45, oy + 45), (ox + 30, oy + 45), (ox + 15, oy + 60), (ox + 15, oy + 45), (ox, oy + 45), (ox + 15, oy + 30)])


def motif_carpet(i, d, rnd):
    if i == 0:
        for r in range(4):
            for c in range(4):
                disc(d, 15 + c * 30, 15 + r * 30, 6)
    elif i == 1:
        for r in range(5):
            for c in range(4):
                x = 15 + c * 30 + (15 if r % 2 else 0)
                box(d, x - 9, 12 + r * 24 - 3, x + 9, 12 + r * 24 + 3, 255, 3)
    elif i == 2:
        for k in (52, 34, 16):
            p = [(60, 60 - k), (60 + k, 60), (60, 60 + k), (60 - k, 60)]
            line(d, p + [p[0]], 5)
    elif i == 3:
        for r in range(4):
            line(d, [(k * 20, 10 + r * 30 + (12 if k % 2 else 0)) for k in range(-1, 8)], 5)
    elif i == 4:
        for r, w in ((14, 10), (34, 5), (60, 14), (86, 5), (106, 10)):
            box(d, 0, r - w / 2, 120, r + w / 2)
    elif i == 5:
        for r in range(3):
            for c in range(3):
                x, y = 20 + c * 40, 20 + r * 40
                box(d, x - 10, y - 3, x + 10, y + 3, 255, 2)
                box(d, x - 3, y - 10, x + 3, y + 10, 255, 2)
    elif i == 6:
        for r in range(4):
            line(d, [(x, 15 + r * 30 + 6 * math.sin(x / 120 * math.tau * 2)) for x in range(-4, 128, 4)], 5)
    else:
        for x, y in ((30, 30), (90, 30), (30, 90), (90, 90), (60, 60)):
            for a in range(0, 360, 72):
                disc(d, x + 8 * math.cos(math.radians(a)), y + 8 * math.sin(math.radians(a)), 5.4)
            disc(d, x, y, 3.6, 0)


def motif_terrazzo(i, d, rnd):
    size, count = CHIPS[(i + 3) % 8]
    scatter_chips(rnd, size, round(count * 0.55), lambda x, y, r: poly(d, shard(rnd, x, y, r)))


BANDS = ('wave', 'meander', 'dots', 'scallop', 'zigzag', 'pencil', 'crayon', 'bunting')


def rails(d, corner, a, b, w=5):
    """The two thin lines that run with every band (outer side = top, corner = north-west)."""
    for p in (a, b):
        if corner:
            line(d, [(130, p), (p, p), (p, 130)], w)
        else:
            box(d, 0, p - w / 2, 120, p + w / 2)


def motif_border(i, d, rnd, corner):
    name = BANDS[i]
    if name == 'wave':
        rails(d, corner, 16, 104)
        if corner:
            line(d, [(120 - x, 60 + 17 * math.sin(x / 60 * math.tau / 2 + math.pi)) for x in range(0, 47, 3)] + [(66, 62), (62, 66)] + [(60 + 17 * math.sin(x / 60 * math.tau / 2), 120 - x) for x in range(46, -1, -3)], 11)
        else:
            line(d, [(x, 60 + 17 * math.sin(x / 60 * math.tau / 2 * 1.0)) for x in range(-3, 127, 3)], 11)
    elif name == 'meander':
        rails(d, corner, 14, 106)
        if corner:
            box(d, 34, 34, 86, 86)
            box(d, 45, 45, 75, 75, 0)
            box(d, 54, 54, 66, 66)
            box(d, 86, 34, 120, 45)
            box(d, 34, 86, 45, 120)
        else:
            for x in (0, 60):
                line(d, [(x, 86), (x + 8, 86), (x + 8, 36), (x + 50, 36), (x + 50, 70), (x + 28, 70), (x + 28, 54)], 9)
                line(d, [(x + 50, 86), (x + 60, 86)], 9)
                line(d, [(x + 8, 86), (x + 60, 86)], 9)
    elif name == 'dots':
        rails(d, corner, 20, 100)
        for x, y in (((60, 60), (106, 60), (60, 106)) if corner else ((14, 60), (60, 60), (106, 60))):
            disc(d, x, y, 14)
            disc(d, x, y, 6, 0)
    elif name == 'scallop':
        if corner:
            line(d, [(130, 14), (14, 14), (14, 130)], 7)
            for x, y in ((100, 24), (60, 24), (24, 60), (24, 100), (30, 30)):
                disc(d, x, y, 21)
                disc(d, x, y, 10, 0)
            box(d, 0, 0, 120, 10, 0)
            box(d, 0, 0, 10, 120, 0)
            line(d, [(130, 14), (14, 14), (14, 130)], 7)
        else:
            for x in (20, 60, 100):
                d.pieslice(sc(x - 20, 14 - 34, x + 20, 14 + 40), 0, 180, fill=255)
                d.pieslice(sc(x - 10, 14 - 17, x + 10, 14 + 22), 0, 180, fill=0)
            box(d, 0, 10.5, 120, 17.5)
        rails(d, corner, 100, 100, 6)
    elif name == 'zigzag':
        rails(d, corner, 16, 104)
        if corner:
            poly(d, [(120, 34), (100, 78), (80, 34), (34, 34), (34, 80), (78, 100), (34, 120), (34, 120), (34, 34)])
            poly(d, [(120, 34), (100, 80), (80, 34)])
            poly(d, [(34, 120), (80, 100), (34, 80)])
            poly(d, [(40, 40), (74, 40), (74, 74), (40, 74)])
            poly(d, [(50, 50), (64, 50), (64, 64), (50, 64)], 0)
        else:
            for x in (0, 40, 80):
                poly(d, [(x, 34), (x + 40, 34), (x + 20, 82)])
    elif name == 'pencil':
        if corner:
            disc(d, 60, 60, 30)
            poly(d, star(60, 60, 24, 10, 5), 0)
            box(d, 90, 45, 120, 75)
            box(d, 45, 90, 75, 120)
        else:
            box(d, 0, 45, 14, 75)
            box(d, 18, 45, 26, 75)
            box(d, 30, 45, 86, 75)
            box(d, 30, 53.5, 86, 57, 0)
            box(d, 30, 63, 86, 66.5, 0)
            poly(d, [(88, 45), (116, 60), (88, 75)])
            poly(d, [(100, 53.5), (104, 55.5), (104, 64.5), (100, 66.5)], 0)
    elif name == 'crayon':
        if corner:
            for p, w in ((26, 12), (48, 12), (70, 12), (92, 12)):
                line(d, [(130, p), (p, p), (p, 130)], w)
        else:
            for p in (26, 48, 70, 92):
                box(d, 0, p - 6, 120, p + 6)
            for _ in range(9):
                x, y = rnd.uniform(2, 100), rnd.choice((26, 48, 70, 92)) + rnd.uniform(-4, 3)
                box(d, x, y, x + rnd.uniform(6, 16), y + 1.4, 0)
    else:  # bunting: paper flags on a cord
        if corner:
            line(d, [(130, 22), (22, 22), (22, 130)], 5)
            poly(d, [(98, 24), (70, 24), (84, 62)])
            poly(d, [(24, 98), (24, 70), (62, 84)])
            poly(d, star(42, 42, 17, 7, 5))
        else:
            line(d, [(-4, 22), (124, 22)], 5)
            for x in (6, 46, 86):
                poly(d, [(x, 24), (x + 30, 24), (x + 15, 66)])
        rails(d, corner, 100, 100, 6)


PLAY = ('star', 'heart', 'apple', 'cloud', 'sun', 'flower', 'fish', 'car', 'pencil', 'butterfly', 'balloon', 'moon', 'paw', 'note', 'house', 'cat')


def motif_play(i, d, rnd):
    name = PLAY[i]
    if name == 'star':
        poly(d, star(60, 64, 44, 19, 5))
    elif name == 'heart':
        disc(d, 42, 46, 23)
        disc(d, 78, 46, 23)
        poly(d, [(22, 56), (98, 56), (60, 100)])
    elif name == 'apple':
        disc(d, 46, 66, 26)
        disc(d, 74, 66, 26)
        box(d, 57, 22, 63, 46, 255, 2)
        poly(d, petal(63, 32, 0, 30, 9, -25))
        disc(d, 40, 58, 6, 0)
    elif name == 'cloud':
        for x, y, r in ((40, 66, 19), (62, 52, 25), (84, 66, 19)):
            disc(d, x, y, r)
        box(d, 40, 64, 84, 85)
    elif name == 'sun':
        disc(d, 60, 60, 21)
        for a in range(0, 360, 45):
            c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
            line(d, [(60 + 30 * c, 60 + 30 * s), (60 + 43 * c, 60 + 43 * s)], 7)
    elif name == 'flower':
        for a in range(0, 360, 60):
            disc(d, 60 + 25 * math.cos(math.radians(a)), 60 + 25 * math.sin(math.radians(a)), 16)
        disc(d, 60, 60, 11, 0)
        disc(d, 60, 60, 6)
    elif name == 'fish':
        d.ellipse(sc(18, 38, 82, 82), fill=255)
        poly(d, [(74, 60), (104, 38), (104, 82)])
        disc(d, 36, 54, 4.5, 0)
        line(d, [(54, 48), (54, 72)], 3, 0)
    elif name == 'car':
        box(d, 16, 54, 104, 82, 255, 9)
        poly(d, [(34, 56), (44, 34), (78, 34), (90, 56)])
        box(d, 48, 40, 59, 54, 0, 2)
        box(d, 64, 40, 75, 54, 0, 2)
        for x in (38, 82):
            disc(d, x, 82, 13, 0)
            disc(d, x, 82, 10)
    elif name == 'pencil':
        p = [(48, 16), (72, 16), (72, 82), (60, 106), (48, 82)]
        poly(d, rot(p, 40))
        line(d, rot([(48, 30), (72, 30)], 40), 3.5, 0)
        line(d, rot([(48, 80), (72, 80)], 40), 3.5, 0)
    elif name == 'butterfly':
        for sx in (-1, 1):
            disc(d, 60 + sx * 23, 44, 20)
            disc(d, 60 + sx * 18, 76, 15)
            disc(d, 60 + sx * 23, 44, 7, 0)
        box(d, 55, 30, 65, 92, 0, 5)
        box(d, 57, 32, 63, 90, 255, 3)
    elif name == 'balloon':
        d.ellipse(sc(36, 18, 84, 76), fill=255)
        poly(d, [(60, 72), (67, 84), (53, 84)])
        line(d, [(60, 84), (56, 94), (63, 104)], 3.4)
        disc(d, 49, 36, 5, 0)
    elif name == 'moon':
        disc(d, 56, 60, 38)
        disc(d, 74, 52, 32, 0)
        poly(d, star(86, 52, 13, 6, 5))
    elif name == 'paw':
        d.ellipse(sc(38, 56, 82, 94), fill=255)
        for x, y in ((30, 52), (48, 34), (72, 34), (90, 52)):
            disc(d, x, y, 10.5)
    elif name == 'note':
        disc(d, 40, 84, 13)
        disc(d, 84, 76, 13)
        poly(d, [(47, 28), (97, 20), (97, 36), (47, 44)])
        box(d, 47, 30, 53, 84)
        box(d, 91, 24, 97, 76)
    elif name == 'house':
        poly(d, [(60, 16), (108, 58), (12, 58)])
        box(d, 26, 56, 94, 102)
        box(d, 52, 72, 68, 102, 0)
        box(d, 34, 66, 46, 78, 0)
        box(d, 74, 66, 86, 78, 0)
    else:  # cat face
        disc(d, 60, 66, 34)
        poly(d, [(30, 56), (32, 22), (56, 38)])
        poly(d, [(90, 56), (88, 22), (64, 38)])
        disc(d, 47, 62, 5, 0)
        disc(d, 73, 62, 5, 0)
        poly(d, [(55, 74), (65, 74), (60, 80)], 0)


INSET = 4.6  # a print stays clear of the joint and the bevel


def make_motif(draw, i, seed, *extra, inset=INSET):
    rnd = random.Random(seed)
    mask, d = canvas()
    out = draw(i, d, rnd, *extra)
    if out:  # half-tone weave
        op, other = out
        mask = op(mask, other)
    clip, c = canvas()
    box(c, inset, inset, 120 - inset, 120 - inset, 255, 3)
    mask = ImageChops.multiply(mask, clip)
    # print wear: hair scratches and specks where the body shows through, and a faint tone
    tone, t = canvas(255)
    scuffs(t, rnd, 250, 2, 12)
    worn = Image.new('L', (N, N), 255)
    w = ImageDraw.Draw(worn)
    for _ in range(rnd.randint(2, 5)):
        disc(w, rnd.uniform(12, 108), rnd.uniform(12, 108), rnd.uniform(0.8, 1.7), 120)
    return finish(tone, rnd, 5), ImageChops.multiply(mask, worn)


ROWS = []  # (name, [(kind, maker)…]) in atlas order


def add(name, cells):
    ROWS.append((name, cells))


def bodies(fn, n, seed):
    return [('body', lambda i=i: fn(i, random.Random(seed + i))) for i in range(n)]


def motifs(fn, n, seed, *extra, **kw):
    return [('motif', lambda i=i: make_motif(fn, i, seed + i, *extra, **kw)) for i in range(n)]


add('wood', bodies(body_wood, 16, 100))
add('glaze + bond', bodies(body_glaze, 8, 200) + bodies(body_small, 8, 240))
add('encaustic', motifs(motif_encaustic, 16, 300))
add('geometric', motifs(motif_geometric, 16, 400))
add('checker', motifs(motif_checker, 16, 500))
add('kitchen', bodies(body_kitchen, 16, 600))
add('carpet', bodies(body_carpet, 8, 700) + motifs(motif_carpet, 8, 740, inset=2))
add('terrazzo', bodies(body_terrazzo, 8, 800) + motifs(motif_terrazzo, 8, 840))
add('border', motifs(motif_border, 8, 900, False, inset=0) + motifs(motif_border, 8, 940, True, inset=0))
add('play', motifs(motif_play, 16, 1000))
add('encaustic 2', motifs(motif_encaustic2, 16, 1100))
add('geometric 2', motifs(motif_geometric2, 16, 1200))


def cell_image(kind, made):
    out = Image.new('RGBA', (CELL, CELL), (255, 255, 255, 0))
    if kind == 'body':
        core = made.resize((CORE, CORE), Image.LANCZOS)
        full = Image.new('L', (CELL, CELL))
        # gutter: stretch the drawing's own edge outwards so mip levels never pull in a neighbour
        full.paste(core.resize((CELL, CELL), Image.BILINEAR), (0, 0))
        for box_, at in (((0, 0, CORE, 1), (PAD, 0)), ((0, CORE - 1, CORE, CORE), (PAD, CELL - PAD))):
            full.paste(core.crop(box_).resize((CORE, PAD)), at)
        for box_, at in (((0, 0, 1, CORE), (0, PAD)), ((CORE - 1, 0, CORE, CORE), (CELL - PAD, PAD))):
            full.paste(core.crop(box_).resize((PAD, CORE)), at)
        full.paste(core, (PAD, PAD))
        out = Image.merge('RGBA', (full, full, full, Image.new('L', (CELL, CELL), 255)))
    else:
        tone, mask = (m.resize((CORE, CORE), Image.LANCZOS) for m in made)
        t = Image.new('L', (CELL, CELL), 255)
        t.paste(tone, (PAD, PAD))
        a = Image.new('L', (CELL, CELL), 0)
        a.paste(mask, (PAD, PAD))
        for box_, at, size in (((0, 0, 1, CORE), (0, PAD), (PAD, CORE)), ((CORE - 1, 0, CORE, CORE), (CELL - PAD, PAD), (PAD, CORE)), ((0, 0, CORE, 1), (PAD, 0), (CORE, PAD)), ((0, CORE - 1, CORE, CORE), (PAD, CELL - PAD), (CORE, PAD))):
            a.paste(mask.crop(box_).resize(size), at)
        out = Image.merge('RGBA', (t, t, t, a))
    return out


def build():
    atlas = Image.new('RGBA', (COLS * CELL, len(ROWS) * CELL), (255, 255, 255, 0))
    for r, (_, cells) in enumerate(ROWS):
        for c, (kind, make) in enumerate(cells):
            atlas.paste(cell_image(kind, make()), (c * CELL, r * CELL))
    return atlas


def contact_sheet(atlas, path):
    """Every drawing once, as it looks when tinted: body in a warm tint, motif printed over a glazed tile."""
    tints = {'wood': ('#F0B062', None), 'glaze + bond': ('#F3A47C', None), 'encaustic': ('#F08A63', '#FFF1D2'), 'geometric': ('#7CC7A6', '#FFF1D2'), 'checker': ('#FFE9C4', '#EE8F66'),
             'kitchen': ('#CFEFEA', None), 'carpet': ('#E98BA0', '#FFE7D9'), 'terrazzo': ('#FFF1DC', '#EE8F66'), 'border': ('#FFE9C4', '#3F9C7C'), 'play': ('#F9C48A', '#FFFAF0'), 'encaustic 2': ('#F39A6B', '#FFF4DC'), 'geometric 2': ('#FFE3B5', '#4FA987')}
    gap, k = 10, CORE
    sheet = Image.new('RGB', (COLS * (k + gap) + gap, len(ROWS) * (k + gap + 16) + gap), '#4A4440')
    d = ImageDraw.Draw(sheet)
    glaze_row = 1
    pick = lambda r, c: atlas.crop((c * CELL + PAD, r * CELL + PAD, c * CELL + PAD + k, r * CELL + PAD + k))
    from PIL import ImageColor
    for r, (name, cells) in enumerate(ROWS):
        y = gap + r * (k + gap + 16)
        d.text((gap, y), f'row {r}  {name}', fill='white')
        body, ink = tints[name]
        for c, (kind, _) in enumerate(cells):
            under = pick(r, c) if kind == 'body' else pick(r, c % 8) if name in ('carpet', 'terrazzo') else pick(glaze_row, c % 8)
            tint = Image.new('RGB', (k, k), body)
            img = ImageChops.multiply(under.convert('RGB'), tint)
            if kind == 'motif':
                m = pick(r, c)
                img.paste(ImageChops.multiply(m.convert('RGB'), Image.new('RGB', (k, k), ImageColor.getrgb(ink))), (0, 0), m.getchannel('A'))
            sheet.paste(img, (gap + c * (k + gap), y + 14))
    sheet.save(path)


if __name__ == '__main__':
    result = build()
    result.save(OUT, 'WEBP', quality=80, method=6, exact=True, alpha_quality=80)
    print(os.path.basename(OUT), result.size, os.path.getsize(OUT))
    if len(sys.argv) > 1:
        contact_sheet(Image.open(OUT).convert('RGBA'), sys.argv[1])
        print(sys.argv[1])
