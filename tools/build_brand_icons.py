#!/usr/bin/env python3
"""[BRAND 2026-11-28] Search / browser identity icons from the official flat SokoHai cart mark.

Owner decision 2026-11-28: the flat teal cart (assets/img/sokohai-cart-mark.png, #18A982 with a gold rim, the in-app
header logo) is the SokoHai mark for the favicon, Google Search, social previews and JSON-LD. The glossy green cart
(assets/img/brand/sokohai-icon-*) stays the APP icon (PWA manifest, Android/APK, iOS home screen).

The mark is only padded onto a square canvas and resampled: no recolouring, cropping or stretching.
Writes NEW files only (assets/img/brand/sokohai-mark-{48,96,192,512}.png, sokohai-og-1200x630.png, favicon-mark.ico);
tools/build_brand_icons.py --install-favicon also copies favicon-mark.ico to /favicon.ico after keeping the previous
one as _originals/brand/favicon-glossy-20261123.ico (not deployed).
Run: python3 tools/build_brand_icons.py [--install-favicon]
"""
import os, sys, shutil
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets/img/sokohai-cart-mark.png')
OUT = os.path.join(ROOT, 'assets/img/brand')
FONT_DIR = '/usr/share/fonts/opentype/inter'
BLUE, GREEN, INK, MUTED = (0x12, 0x68, 0xa8), (0x18, 0xa9, 0x82), (0x13, 0x23, 0x1e), (0x47, 0x55, 0x69)

def square(mark, size, pad):
    """mark centred on a transparent square; `pad` = fraction of the side left free on each edge."""
    inner = round(size * (1 - 2 * pad))
    r = inner / max(mark.width, mark.height)          # scale up OR down (thumbnail() only shrinks)
    m = mark.resize((max(1, round(mark.width * r)), max(1, round(mark.height * r))), Image.LANCZOS)
    c = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    c.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2))
    return c

def main():
    mark = Image.open(SRC).convert('RGBA'); mark = mark.crop(mark.getbbox())
    # The only raster of the mark is 375 px, so 512 px is the largest honest size (about 1.5x); a 1024 px or SVG master
    # needs the original vector artwork from the owner.
    big = square(mark, 512, 0.06)
    files = {}
    for s in (512, 192, 96, 48):
        im = big if s == 512 else big.resize((s, s), Image.LANCZOS)
        p = os.path.join(OUT, f'sokohai-mark-{s}.png'); im.save(p, optimize=True); files[p] = im.size
    # small sizes: a little less padding so the cart stays readable at 16 px
    small = square(mark, 512, 0.02)
    ico = os.path.join(OUT, 'favicon-mark.ico')
    small.save(ico, sizes=[(16, 16), (32, 32), (48, 48)]); files[ico] = '16/32/48'
    # Open Graph / social preview 1200x630: white, mark + wordmark (Soko blue, Hai green) + descriptor
    og = Image.new('RGB', (1200, 630), (255, 255, 255)); d = ImageDraw.Draw(og)
    m = mark.copy(); m.thumbnail((300, 300), Image.LANCZOS); og.paste(m, (110, (630 - m.height) // 2 - 10), m)
    fb = ImageFont.truetype(os.path.join(FONT_DIR, 'Inter-ExtraBold.otf'), 112)
    fm = ImageFont.truetype(os.path.join(FONT_DIR, 'Inter-Medium.otf'), 34)
    x, y = 470, 200
    d.text((x, y), 'Soko', font=fb, fill=BLUE); w = d.textlength('Soko', font=fb); d.text((x + w, y), 'Hai', font=fb, fill=GREEN)
    d.text((x + 4, y + 150), 'A Trusted, Protected & Inclusive', font=fm, fill=INK)
    d.text((x + 4, y + 196), 'Digital Marketplace', font=fm, fill=INK)
    d.rectangle((0, 618, 1200, 630), fill=GREEN)
    p = os.path.join(OUT, 'sokohai-og-1200x630.png'); og.save(p, optimize=True); files[p] = og.size
    if '--install-favicon' in sys.argv:
        fav = os.path.join(ROOT, 'favicon.ico'); keep = os.path.join(ROOT, '_originals', 'brand', 'favicon-glossy-20261123.ico')   # not deployed (build_dist allow-list)
        os.makedirs(os.path.dirname(keep), exist_ok=True)
        if not os.path.exists(keep): shutil.copy2(fav, keep)
        shutil.copy2(ico, fav); files[fav] = 'installed'
    for k, v in files.items(): print(os.path.relpath(k, ROOT), v)

if __name__ == '__main__':
    main()
