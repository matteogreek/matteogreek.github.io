#!/usr/bin/env python3
"""Builds scene-phone.webp (the tall room for phones) out of scene.png.

Run from the repo root:  python3 tools/build-phone-scene.py
Needs Pillow. If you move anything here, update PHONE in scene.js (it uses the
same numbers) and the phone hotspots in index.html.
"""
from collections import deque
from PIL import Image, ImageDraw, ImageFilter

SRC = Image.open('scene.png').convert('RGB')
X0, X1 = 384, 1024          # columns of the original kept for the desk
CUT, BOTTOM = 98, 532       # title is above CUT, the desk below it
SHIFT = 160                 # extra wall inserted at CUT
TOP = 6
W, H = X1 - X0, BOTTOM + SHIFT - TOP
CASE_TOP = 88               # bookcase: top edge, and where things stand
SHELF_Y = 262
POSTS = (80, 216, 434)      # uprights between the bays

# name: (polygon or box in scene.png, x, bottom y, scale)
SPRITES = {
    'lava':     ([(24, 268), (60, 268), (71, 381), (61, 384), (61, 460), (18, 460), (18, 440), (28, 424), (28, 402), (19, 384)], 24, SHELF_Y + 3, .82),
    'terminal': ([(243, 241), (319, 241), (350, 285), (348, 304), (285, 308), (254, 306), (254, 291), (235, 280), (235, 250)], 95, SHELF_Y + 4, 1),
    'skull':    ([(1084, 46), (1170, 46), (1170, 130), (1108, 130), (1100, 109), (1084, 109)], 112, 203, 1),
    'green':    ([(134, 354), (161, 354), (161, 441), (134, 441)], 230, SHELF_Y + 3, 1),
    'brown':    ([(163, 351), (176, 351), (183, 372), (196, 431), (184, 435), (177, 420)], 257, SHELF_Y + 3, 1),
    'wow':      ([(187, 343), (212, 338), (265, 336), (266, 352), (263, 406), (271, 417), (270, 422), (195, 431), (189, 423), (190, 360)], 296, SHELF_Y + 5, 1),
    'doom':     ([(299, 332), (340, 328), (341, 412), (301, 418)], 385, SHELF_Y + 2, 1),
    'comi':     ([(1078, 212), (1184, 212), (1184, 332), (1078, 332)], 448, SHELF_Y + 1, .86),
    'lichking': ([(1296, 380), (1306, 359), (1316, 359), (1322, 371), (1345, 371), (1353, 400), (1353, 448), (1357, 462), (1350, 478), (1318, 485), (1284, 481), (1274, 466), (1280, 452), (1286, 444), (1286, 405)], 543, SHELF_Y + 5, 1),
}

# What counts as background around each object that is not simply a box
BACKDROP = {
    'lava': lambda r, g, b: 25 < r < 175 and r > g * 1.7 and g < 100 and b < 70,
    'lichking': lambda r, g, b: g > r * 1.3 and g < 75 and b < 85,
    'skull': lambda r, g, b: g > r * 1.25 and g > 25,
}


def cut_out(name, poly):
    """Flood the background away from the edge, stopping at the black outline."""
    xs, ys = [p[0] for p in poly], [p[1] for p in poly]
    box = (min(xs), min(ys), max(xs), max(ys))
    im = SRC.crop(box)
    w, h = im.size
    mask = Image.new('L', (w, h), 0)
    ImageDraw.Draw(mask).polygon([(x - box[0], y - box[1]) for x, y in poly], fill=255)
    if name not in BACKDROP:                    # the polygon already fits
        return im, mask
    px, m = im.load(), mask.load()
    backdrop = BACKDROP[name]
    seeds = []
    for x in range(w):
        for y in range(h):
            if not m[x, y]:
                continue
            edge = x in (0, w - 1) or y in (0, h - 1) or not all(
                m[x + a, y + b] for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            if edge and backdrop(*px[x, y]):
                seeds.append((x, y))
    for x, y in seeds:
        m[x, y] = 0
    queue = deque(seeds)
    while queue:
        x, y = queue.popleft()
        for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            u, v = x + a, y + b
            if 0 <= u < w and 0 <= v < h and m[u, v] and backdrop(*px[u, v]):
                m[u, v] = 0
                queue.append((u, v))
    return im, mask


def bookcase(out):
    """The wall between title and desk becomes a built-in bookcase, painted in
    the colours of the one in scene.png."""
    px = out.load()
    top, floor = CASE_TOP + 14, SHELF_Y - 7
    # Back panel: dark boards, lit by the lava lamp in chunky steps
    for y in range(top, SHELF_Y + 6):
        for x in range(W):
            cx, cy = x // 2 * 2, y // 2 * 2
            lamp = max(0, 1 - (((cx - 45) / 1.5) ** 2 + (cy - 180) ** 2) ** .5 / 130)
            lamp = round(lamp * 7 + ((cx // 2 + cy // 2) % 2) * .35) / 7
            r, g, b = 40 + 78 * lamp, 14 + 24 * lamp, 15 + 6 * lamp
            if x % 34 < 2:
                r, g, b = r * .62, g * .62, b * .62
            elif x % 34 < 4:
                r, g, b = r * 1.15, g * 1.15, b * 1.15
            dark = min(1, .45 + (y - top) // 4 * 4 / 50)
            if y >= floor:                                   # top of the shelf
                r, g, b, dark = 92 + 40 * lamp, 44 + 18 * lamp, 25, 1
                if y < floor + 2:
                    r, g, b = 20, 8, 8
            px[x, y] = (int(r * dark), int(g * dark), int(b * dark))

    d = ImageDraw.Draw(out, 'RGBA')

    def board(x0, y0, x1, y1, upright=False):
        d.rectangle((x0 - 2, y0 - 2, x1 + 2, y1 + 2), fill=(0, 0, 0))
        d.rectangle((x0, y0, x1, y1), fill=(125, 66, 36))
        if upright:
            d.rectangle((x0, y0, x0 + 1, y1), fill=(163, 87, 55))
            d.rectangle((x1 - 2, y0, x1, y1), fill=(78, 39, 24))
        else:
            d.rectangle((x0, y0, x1, y0 + 1), fill=(163, 87, 55))
            d.rectangle((x0, y1 - 3, x1, y1), fill=(78, 39, 24))
            for i in range(20):
                gx = (i * 97) % W
                gy = y0 + 3 + (i % 3) * 2
                d.rectangle((gx, gy, gx + 18 + (i * 13) % 34, gy + 1), fill=(100, 50, 28))

    for x in (-4,) + POSTS + (W - 6,):
        d.rectangle((x + 10, top, x + 17, floor), fill=(0, 0, 0, 90))
        board(x, top, x + 9, SHELF_Y + 4, True)
    board(-4, CASE_TOP + 2, W + 4, CASE_TOP + 14)
    # Below it, the desk wall sits in the bookcase's shadow
    for i, a in enumerate((130, 95, 60, 30)):
        d.rectangle((0, SHELF_Y + 20 + i * 5, W, SHELF_Y + 24 + i * 5), fill=(0, 0, 0, a))
    board(-4, SHELF_Y + 6, W + 4, SHELF_Y + 18)


def main():
    out = Image.new('RGB', (W, H))
    out.paste(SRC.crop((X0, TOP, X1, CUT)), (0, 0))
    out.paste(SRC.crop((X0, CUT, X1, BOTTOM)), (0, CUT + SHIFT - TOP))
    bookcase(out)

    for name, (poly, x, bottom, k) in SPRITES.items():
        im, mask = cut_out(name, poly)
        size = (round(im.width * k), round(im.height * k))
        im, mask = im.resize(size, Image.LANCZOS), mask.resize(size, Image.LANCZOS)
        shade = Image.new('RGB', size, (6, 2, 4))
        pos = (x, bottom - size[1])
        # Shadow on the back panel, falling away from the lamp
        out.paste(shade, (pos[0] + 6, pos[1] + 4), mask.point(lambda v: v * 5 // 9))
        out.paste(im, pos, mask)
        print(f"{name}: x={pos[0]} y={pos[1]} w={size[0]} h={size[1]} k={k} src={min(p[0] for p in poly)},{min(p[1] for p in poly)}")
    out.save('scene-phone.webp', quality=90, method=6)
    print('scene-phone.webp', out.size)


main()
