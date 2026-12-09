"""Device photos -> assets/devices/<id>.webp, cut out and ready for the pixel relief on the home page.

Each product photo sits on a white or light grey studio background. The background is removed with a
floating-range flood fill from the image border (it follows the soft gradient of a studio sweep and stops
at the product's edges), holes inside the product are filled back in, and specks are dropped. The DevKitC
photo already has a transparent background and only gets the speck pass.

The cut-out product is then
  - lifted in the shadows, so a black PCB or watch case still reads against the dark stage
    (the page is near-black, and the relief drops pixels that are almost black),
  - padded with a transparent margin, so the relief has room to tilt and ripple inside its canvas,
  - written as a WebP with alpha. pixel-relief.js downsamples it to the column count it needs and
    skips transparent pixels, so only the device turns into pixels. The same file is the plain
    <img> fallback when WebGL is missing.

  python tools/make_device_photos.py            (writes all five)
  python tools/make_device_photos.py --sheet x.png   (also writes a contact sheet to check the cut-outs)

Sources of the photos in tools/device-photos/ are listed in tools/device-photos/SOURCES.md.
"""
import argparse
import pathlib

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = pathlib.Path(__file__).resolve().parents[1]
SRC = ROOT / 'tools' / 'device-photos'
OUT = ROOT / 'assets' / 'devices'

# id: (source, flood tolerance, shadow lift, rotate ccw, [canny_lo, canny_hi, close_k])
# The last three are optional per-device cut-out tuning (default 18/54/0).
DEVICES = {
    'rubberless-ducky':       ('rubberless-ducky.jpg', 4, 0.10, 0),
    # Chromed USB-A plug sits almost on the light background: lower Canny thresholds wall more of
    # its outline, and a closing bridges the gaps the fill still punches into the plug's flat face.
    'esp-s3-key':             ('esp-s3-key.jpg', 3, 0.10, 0, 10, 34, 15),
    'watch-badusb':           ('watch-badusb.jpg', 4, 0.16, 0),
    'esp32-s3-devkitc':       ('esp32-s3-devkitc.png', None, 0.14, 90),
    'esp32-p4-hub-keylogger': ('esp32-p4-hub-keylogger.jpg', 4, 0.14, 0),
}
MAX_SIDE = 900      # longest side of the written WebP, margin included
MARGIN = 0.07       # transparent margin on each side, relative to the product's longer side


def fill_holes(mask, rgb):
    """Fill holes inside the product, except ones that are plainly background seen through it
    (the gap between a watch body and its strap, a keyring hole): large, light and flat."""
    holes, n = ndimage.label(ndimage.binary_fill_holes(mask) & ~mask)
    if n == 0:
        return mask
    area = mask.sum()
    light = rgb.min(axis=2).astype(np.float32)
    out = mask.copy()
    for i in range(1, n + 1):
        hole = holes == i
        size = hole.sum()
        # Judged by the share of studio-white pixels, not mean and spread: the hole's rim is the
        # product's dark outline, which skews both.
        is_background = size > area * 0.002 and (light[hole] > 245).mean() > 0.6
        if not is_background:
            out |= hole
    return out


def cut_out(rgb, tolerance, canny_lo=18, canny_hi=54, close_k=0):
    """Mask of the product: everything the border flood fill cannot reach.

    Bright metal (a USB plug) on a white sweep differs from the background by less than the
    background's own gradient, so the fill alone would run straight into it. Edges are therefore
    drawn in as walls first: the plug's outline stops the fill even where its face is near-white.
    A subject whose metal is especially close to the background (the ESP32-S3 Key's chromed USB-A
    plug) needs lower Canny thresholds so more of the outline is walled, and a closing to bridge
    the gaps the fill still punches into the plug's flat face: pass canny_lo/canny_hi/close_k."""
    h, w = rgb.shape[:2]
    reached = np.zeros((h + 2, w + 2), np.uint8)
    img = np.array(rgb, dtype=np.uint8, copy=True)
    edges = cv2.Canny(cv2.cvtColor(img, cv2.COLOR_RGB2GRAY), canny_lo, canny_hi)
    img[cv2.dilate(edges, np.ones((3, 3), np.uint8)) > 0] = 0
    flags = 4 | cv2.FLOODFILL_MASK_ONLY | (255 << 8)
    diff = (tolerance,) * 3
    # Seed along the whole border, so separate background pockets at the edge all get filled.
    for x in range(0, w, 7):
        for y in (0, h - 1):
            if not reached[y + 1, x + 1]:
                cv2.floodFill(img, reached, (x, y), 0, diff, diff, flags)
    for y in range(0, h, 7):
        for x in (0, w - 1):
            if not reached[y + 1, x + 1]:
                cv2.floodFill(img, reached, (x, y), 0, diff, diff, flags)
    fg = reached[1:-1, 1:-1] == 0
    fg = ndimage.binary_opening(fg, iterations=2)
    if close_k:
        fg = ndimage.binary_closing(fg, structure=np.ones((close_k, close_k), bool))

    # Background the fill cannot reach because the product encloses it (the gap between a watch body
    # and its strap). It is the studio white itself: large, almost pure white and flat. Metal and clear
    # plastic inside the product stay below that (measured: mean 244 at most against 254 for the gap).
    # Skipped when a closing is in use: that subject is a solid object (no strap gap), and the closing
    # makes its bright metal flat enough to be mistaken for an enclosed pocket and wrongly removed.
    if not close_k:
        light = rgb.min(axis=2).astype(np.float32)
        pockets, n = ndimage.label(fg & (light > 240))
        for i in range(1, n + 1):
            pocket = pockets == i
            vals = light[pocket]
            if pocket.sum() > fg.sum() * 0.01 and vals.mean() > 250 and vals.std() < 5:
                fg &= ~ndimage.binary_dilation(pocket, iterations=2)

    # Trim the light fringe the edge walls leave around the outline.
    return ndimage.binary_erosion(fg, iterations=2)


def keep_large(mask, rgb, share=0.02):
    """Drop specks: keep connected parts larger than `share` of the biggest one, then fill holes."""
    lab, n = ndimage.label(mask)
    if n == 0:
        return mask
    sizes = ndimage.sum(mask, lab, range(1, n + 1))
    keep = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= sizes.max() * share])
    return fill_holes(keep, rgb)


def process(dev_id, name, tolerance, lift, rotate, canny_lo=18, canny_hi=54, close_k=0):
    im = Image.open(SRC / name)
    if tolerance is None:
        rgba = np.asarray(im.convert('RGBA'))
        rgb, mask = rgba[..., :3], rgba[..., 3] >= 128
    else:
        rgb = np.asarray(im.convert('RGB'))
        mask = cut_out(rgb, tolerance, canny_lo, canny_hi, close_k)
    mask = keep_large(mask, rgb)

    ys, xs = np.nonzero(mask)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgb, mask = rgb[y0:y1, x0:x1], mask[y0:y1, x0:x1]

    # Shadow lift: out = lift + (1 - lift) * in, per channel. Highlights stay where they are.
    lifted = (lift * 255 + (1 - lift) * rgb.astype(np.float32)).clip(0, 255).astype(np.uint8)
    product = Image.fromarray(np.dstack([lifted, (mask * 255).astype(np.uint8)]), 'RGBA')
    if rotate:
        product = product.rotate(rotate, expand=True, resample=Image.BICUBIC)

    pw, ph = product.size
    pad = round(max(pw, ph) * MARGIN)
    frame = Image.new('RGBA', (pw + 2 * pad, ph + 2 * pad), (0, 0, 0, 0))
    frame.paste(product, (pad, pad))
    scale = min(1.0, MAX_SIDE / max(frame.size))
    if scale < 1:
        frame = frame.resize((round(frame.width * scale), round(frame.height * scale)), Image.LANCZOS)
    # Hard alpha after resampling: the relief keeps a pixel or drops it, nothing in between.
    r, g, b, a = frame.split()
    frame = Image.merge('RGBA', (r, g, b, a.point(lambda v: 255 if v >= 128 else 0)))

    out = OUT / f'{dev_id}.webp'
    frame.save(out, 'WEBP', quality=88, method=6, exact=False)
    print(f'{dev_id}: {frame.width} x {frame.height}, {out.stat().st_size // 1024} KB')
    return frame


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--sheet', help='also write a contact sheet of the cut-outs on the stage colour')
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    frames = [process(k, *v) for k, v in DEVICES.items()]
    if a.sheet:
        tiles = []
        for f in frames:
            t = Image.new('RGBA', f.size, (16, 16, 19, 255))
            t.alpha_composite(f)
            t = t.convert('RGB')
            t.thumbnail((420, 420))
            tiles.append(t)
        sheet = Image.new('RGB', (430 * len(tiles), 430), (16, 16, 19))
        for i, t in enumerate(tiles):
            sheet.paste(t, (i * 430 + 5, 5))
        sheet.save(a.sheet)


if __name__ == '__main__':
    main()
