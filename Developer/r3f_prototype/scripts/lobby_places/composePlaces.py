# 로비 카드 그림 마무리: python composePlaces.py <bake 폴더> — bakePlaces.jsx 결과 → src/assets/lobby_places/*.webp
# stageN.webp(열린 카드, 글자 쪽 어둡게) · stageN_locked.webp(잠긴 카드, 저녁색 + 보스 그림자) · lock_spin.webp(자물쇠 24장)
import os, sys
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter
src = sys.argv[1]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/assets/lobby_places')
os.makedirs(out, exist_ok=True)
BOSS = {2: 'B02', 3: 'B03', 4: 'B04', 5: 'B10', 6: 'B05', 7: 'B11', 8: 'B12'}
INK = (10, 12, 26)

def ramp(size, f, horizontal=True):
    n = size[0] if horizontal else size[1]
    g = Image.new('L', (n, 1) if horizontal else (1, n))
    g.putdata([max(0, min(255, int(255 * f(i / (n - 1))))) for i in range(n)])
    return g.resize(size)

def smooth(a, b, t):
    t = max(0, min(1, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)

for n in range(1, 9):
    im = Image.open(f'{src}/place_stage{n}.webp').convert('RGB')
    im = ImageEnhance.Color(im).enhance(1.22)
    im = ImageEnhance.Contrast(im).enhance(1.06)
    w, h = im.size
    # 글자 쪽(오른쪽)만 어둡게, 바닥은 앞으로 올수록 살짝 어둡게
    op = Image.composite(Image.new('RGB', im.size, INK), im, ramp(im.size, lambda t: 0.56 * smooth(0.4, 0.86, t)))
    op = Image.composite(Image.new('RGB', im.size, INK), op, ramp(im.size, lambda t: 0.26 * smooth(0.8, 1, t), False))
    op.save(f'{out}/stage{n}.webp', quality=80, method=6)
    if n not in BOSS: continue
    # 잠긴 카드: 4:3, 색은 남기고 저녁 파랑으로 낮춘 다음 보스 그림자 + 뒤 불빛 + 얇은 테두리 빛
    cw = int(h * 4 / 3)
    x0 = (w - cw) // 2
    lk = im.crop((x0, 0, x0 + cw, h)).resize((528, 396), Image.LANCZOS)
    lk = ImageEnhance.Color(lk).enhance(0.95)
    lk = Image.blend(ImageChops.multiply(lk, Image.new('RGB', lk.size, (160, 178, 236))), Image.new('RGB', lk.size, (44, 60, 130)), 0.16)
    b = Image.open(f'{src}/boss_{BOSS[n]}.png').convert('RGBA')
    b = b.crop(b.getbbox())
    bh = 316; b = b.resize((int(b.width * bh / b.height), bh), Image.LANCZOS)
    mask = Image.new('L', lk.size); mask.paste(b.getchannel('A'), (int(528 * 0.66 - b.width / 2), 396 - bh - 34))
    glow = Image.new('L', lk.size); ImageDraw.Draw(glow).ellipse((528 * 0.66 - 170, 40, 528 * 0.66 + 170, 380), fill=190)
    lk = Image.composite(Image.new('RGB', lk.size, (255, 214, 120)), lk, glow.filter(ImageFilter.GaussianBlur(58)).point(lambda v: int(v * 0.85)))
    rim = mask.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(1.2))
    lk = Image.composite(Image.new('RGB', lk.size, (255, 233, 170)), lk, rim)
    # 몸은 거의 검정이되 안쪽 형태가 은은하게 보인다
    inner = Image.new('RGB', lk.size, (16, 20, 44)); inner.paste(Image.blend(Image.new('RGB', b.size, (16, 20, 44)), b.convert('RGB'), 0.34), (int(528 * 0.66 - b.width / 2), 396 - bh - 34))
    lk = Image.composite(inner, lk, mask)
    lk = Image.composite(Image.new('RGB', lk.size, INK), lk, ramp(lk.size, lambda t: 0.34 * (1 - smooth(0, 0.5, t)) + 0.5 * smooth(0.72, 1, t), False))
    lk.save(f'{out}/stage{n}_locked.webp', quality=78, method=6)

FR, FW, FH = 24, 120, 144
strip = Image.new('RGBA', (FR * FW, FH))
for i in range(FR):
    strip.paste(Image.open(f'{src}/lock_{i}.png').convert('RGBA').resize((FW, FH), Image.LANCZOS), (i * FW, 0))
strip.save(f'{out}/lock_spin.webp', quality=82, method=6)
print({f: os.path.getsize(f'{out}/{f}') // 1024 for f in sorted(os.listdir(out))})
