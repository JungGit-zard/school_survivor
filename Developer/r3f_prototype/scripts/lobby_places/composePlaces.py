# 로비 카드 그림 마무리: python composePlaces.py <render 폴더> [자물쇠 lock_N.png 폴더]
# renderCards.py 결과 → src/assets/lobby_places/*.webp + src/lib/lobbyBossArt.js(보스 그림 안의 발·몸 위치)
# stageN.webp(장소) · stageN_locked.webp(저녁빛 + 보스 그림자) · boss_B0N.webp(큰 카드) · boss_B0N_s.webp(작은 카드) · lock_spin.webp(자물쇠 24장)
import json, os, sys
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter
src = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, '../../src/assets/lobby_places')
os.makedirs(out, exist_ok=True)
BOSS = {1: 'B01', 2: 'B02', 3: 'B03', 4: 'B04', 5: 'B10', 6: 'B05', 7: 'B11', 8: 'B12'}
SKY = {6: ('#4fb4f0', '#d9f3ff'), 7: ('#ff8f62', '#ffe9b8'), 8: ('#5566c9', '#f7b2c4')}
INK, MINT = (14, 12, 28), (150, 255, 214)
# renderCards.py 카메라: 1100px, 56mm, 거리 4.5 → 몸(1.9) = 722px, 몸 가운데 x = 550px
UNIT = 1100 / (4.5 * 36 / 56); BODY = 1.9 * UNIT

def smooth(a, b, t):
    t = max(0, min(1, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)
def vramp(size, f):
    g = Image.new('L', (1, size[1])); g.putdata([max(0, min(255, int(255 * f(i / (size[1] - 1))))) for i in range(size[1])])
    return g.resize(size)
def solid(size, c): return Image.new('RGB', size, c)

def boss_art(bid):
    im = Image.open(f'{src}/{bid}_full.png').convert('RGBA')
    if json.load(open(f'{src}/{bid}.json'))['flip']: im = im.transpose(Image.FLIP_LEFT_RIGHT)
    a = im.getchannel('A'); rgb = ImageEnhance.Color(im.convert('RGB')).enhance(1.14)
    # 오른쪽·위 가장자리를 따라 밝은 민트 빛 한 줄
    edge = ImageChops.subtract(a, ImageChops.offset(a, -9, 5)).filter(ImageFilter.GaussianBlur(2.2)).point(lambda v: int(v * 0.72))
    rgb = Image.composite(ImageChops.screen(rgb, solid(im.size, MINT)), rgb, ImageChops.multiply(edge, a))
    line = a.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(0.8))  # 얇은 먹선
    full = Image.new('RGBA', im.size, (*INK, 0)); full.putalpha(line); full.alpha_composite(Image.merge('RGBA', (*rgb.split(), a)))
    return full.crop(full.getbbox()), full.getbbox()

meta = {}
for n, bid in BOSS.items():
    art, (x0, y0, x1, y1) = boss_art(bid); w, h = art.size
    meta[bid] = (w, h, round((550 - x0) / w, 4), round(BODY / h, 4))
    for body, name in ((620, f'boss_{bid}'), (300, f'boss_{bid}_s')):
        k = body / BODY
        art.resize((round(w * k), round(h * k)), Image.LANCZOS).save(f'{out}/{name}.webp', quality=84, alpha_quality=90, method=6)

    im = Image.open(f'{src}/place_stage{n}.png').convert('RGBA')
    if n in SKY:
        top, low = (Image.new('RGBA', im.size, c) for c in SKY[n]); sky = Image.composite(low, top, vramp(im.size, lambda t: smooth(0, 0.6, t)))
        sky.alpha_composite(im); im = sky.filter(ImageFilter.GaussianBlur(1.6))  # 멀리 있는 풍경은 살짝 흐리게
    # 방은 인물보다 한 단계 눌러 둔다. 급식실은 흰 가운이 묻히지 않게 벽을 더 진하게.
    im = ImageEnhance.Contrast(ImageEnhance.Color(im.convert('RGB')).enhance(1.5 if n == 4 else 1.2)).enhance(0.94)
    im = ImageChops.multiply(im, solid(im.size, (150, 208, 205) if n == 4 else (232, 232, 238)))
    im = Image.composite(solid(im.size, INK), im, vramp(im.size, lambda t: 0.16 * smooth(0.82, 1, t)))
    im.resize((936, 720), Image.LANCZOS).save(f'{out}/stage{n}.webp', quality=80, method=6)
    if n == 1: continue
    # 잠긴 카드: 4:3, 색은 남기고 저녁 파랑으로 낮춘 다음 보스 그림자 + 뒤 불빛 + 얇은 테두리 빛
    W, H = 528, 396
    lk = im.resize((W, round(im.height * W / im.width)), Image.LANCZOS); lk = lk.crop((0, lk.height - H, W, lk.height))
    lk = Image.blend(ImageChops.multiply(lk, solid(lk.size, (170, 186, 240))), solid(lk.size, (44, 60, 130)), 0.14)
    k = 262 / BODY; b = art.resize((round(w * k), round(h * k)), Image.LANCZOS); cx = int(W * 0.62)
    at = (int(cx - meta[bid][2] * b.width), H - b.height - 30)
    mask = Image.new('L', lk.size); mask.paste(b.getchannel('A'), at)
    glow = Image.new('L', lk.size); ImageDraw.Draw(glow).ellipse((cx - 180, 50, cx + 180, 390), fill=190)
    lk = Image.composite(solid(lk.size, (255, 214, 120)), lk, glow.filter(ImageFilter.GaussianBlur(58)).point(lambda v: int(v * 0.9)))
    lk = Image.composite(solid(lk.size, (255, 233, 170)), lk, mask.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(1.2)))
    inner = solid(lk.size, (16, 20, 44)); inner.paste(Image.blend(solid(b.size, (16, 20, 44)), b.convert('RGB'), 0.34), at)
    lk = Image.composite(inner, lk, mask)  # 몸은 거의 검정이되 안쪽 형태가 은은하게 보인다
    lk = Image.composite(solid(lk.size, INK), lk, vramp(lk.size, lambda t: 0.34 * (1 - smooth(0, 0.5, t)) + 0.5 * smooth(0.72, 1, t)))
    lk.save(f'{out}/stage{n}_locked.webp', quality=78, method=6)

with open(os.path.join(here, '../../src/lib/lobbyBossArt.js'), 'w', encoding='utf8', newline='\n') as f:
    f.write("// scripts/lobby_places/composePlaces.py 가 쓴 파일 — 손으로 고치지 않는다.\n")
    f.write("// 로비 카드 보스 그림(우리 게임 모델을 자세 잡아 구운 정지 그림). cx = 몸 가운데 x(그림 폭 비율), body = 몸 높이(그림 높이 비율, 들어 올린 소품 제외).\n")
    for b in meta: f.write(f"import {b} from '../assets/lobby_places/boss_{b}.webp'\nimport {b}s from '../assets/lobby_places/boss_{b}_s.webp'\n")
    f.write("\nexport const LOBBY_BOSS_ART = Object.freeze({\n")
    for b, (w, h, cx, body) in meta.items(): f.write(f"  {b}: {{ url: {b}, small: {b}s, w: {w}, h: {h}, cx: {cx}, body: {body} }},\n")
    f.write("})\n")

if len(sys.argv) > 2:
    FR, FW, FH = 24, 120, 144
    strip = Image.new('RGBA', (FR * FW, FH))
    for i in range(FR): strip.paste(Image.open(f'{sys.argv[2]}/lock_{i}.png').convert('RGBA').resize((FW, FH), Image.LANCZOS), (i * FW, 0))
    strip.save(f'{out}/lock_spin.webp', quality=82, method=6)
print({f: os.path.getsize(f'{out}/{f}') // 1024 for f in sorted(os.listdir(out))})
