"""Write assets/og.png, the social-share card for the home page.

It mirrors the home page's stage: a board drawn as the same grid of square pixels, on the
near-black field, with the wordmark and the headline beside it. The pixels are the real
cut-out photo (assets/devices/*.webp) downsampled and drawn as flat squares with small gaps,
so the card reads as the site without needing WebGL. 1200 x 630, the OpenGraph default.

  python tools/make_og_image.py
"""
import pathlib

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets' / 'og.png'
DEVICE = ROOT / 'assets' / 'devices' / 'watch-badusb.webp'   # the colourful one reads best as a thumbnail

W, H = 1200, 630
BG = (16, 18, 22)        # --surface-1 (#101216), the box
STAGE = (21, 24, 29)     # --surface-2 (#15181D), the stage
WHITE = (244, 245, 247)
GRAY1 = (170, 173, 180)
GRAY2 = (131, 134, 141)
PAD = 64
COLUMNS = 76             # pixels across the device: coarse enough that the squares read as the site's grid
GAP = 0.2               # share of a cell left as background between pixels

ARIAL_BD = 'C:/Windows/Fonts/arialbd.ttf'
ARIAL = 'C:/Windows/Fonts/arial.ttf'
MONO = 'C:/Windows/Fonts/consola.ttf'


def device_pixels(draw, box):
    """Draw the device as flat square pixels inside box = (x0, y0, x1, y1)."""
    bx0, by0, bx1, by1 = box
    rgba = np.asarray(Image.open(DEVICE).convert('RGBA'))
    h, w = rgba.shape[:2]
    cols = COLUMNS
    rows = max(1, round(cols * h / w))
    small = np.asarray(Image.fromarray(rgba).resize((cols, rows), Image.LANCZOS))
    # Fit the grid in the box, keeping the device's aspect.
    cell = min((bx1 - bx0) / cols, (by1 - by0) / rows)
    ox = bx0 + ((bx1 - bx0) - cols * cell) / 2
    oy = by0 + ((by1 - by0) - rows * cell) / 2
    inset = cell * GAP / 2
    bright = 1.12
    for y in range(rows):
        for x in range(cols):
            r, g, b, a = small[y, x]
            if a < 128:
                continue
            lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
            if lum < 8:
                continue
            col = tuple(min(255, int(v * bright)) for v in (r, g, b))
            px0 = ox + x * cell + inset
            py0 = oy + y * cell + inset
            draw.rectangle([px0, py0, px0 + cell - 2 * inset, py0 + cell - 2 * inset], fill=col)


def main():
    img = Image.new('RGB', (W, H), BG)
    draw = ImageDraw.Draw(img)

    # Right two-thirds is the stage; the device sits on it as pixels.
    stage_x = int(W * 0.40)
    draw.rectangle([stage_x, 0, W, H], fill=STAGE)
    device_pixels(draw, (stage_x + 36, 46, W - 36, H - 46))

    # Left: wordmark and headline. The wordmark is the sans now (mono is for data).
    brand = ImageFont.truetype(ARIAL_BD, 24)
    brand_sub = ImageFont.truetype(ARIAL, 24)
    h1 = ImageFont.truetype(ARIAL_BD, 70)
    body = ImageFont.truetype(ARIAL, 27)

    draw.text((PAD, PAD + 4), 'FLASHERS', font=brand, fill=WHITE)
    x = PAD + draw.textlength('FLASHERS', font=brand) + 16
    draw.text((x, PAD + 4), '\u00b7  QWavey', font=brand_sub, fill=GRAY2)
    draw.text((PAD, 232), 'Pick a', font=h1, fill=WHITE)
    draw.text((PAD, 232 + 80), 'board.', font=h1, fill=WHITE)

    lines = ['Browser flashers for five USB boards.', 'Firmware over WebUSB or WebSerial,', 'straight from the tab. No toolchain.']
    y = 232 + 82 + 118
    for line in lines:
        draw.text((PAD, y), line, font=body, fill=GRAY1)
        y += 38

    img.save(OUT, optimize=True)
    print('wrote', OUT.relative_to(ROOT), img.size, OUT.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    main()
