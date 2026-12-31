"""Pixel-art tools: a plate of a real model becomes a small sprite, and small pictures come from polygons without soft edges."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).parent
INK, WHITE, CREAM = (24, 18, 44), (255, 255, 255), (255, 246, 220)
HERO = {1: (255, 90, 40), 2: (176, 108, 255)}  # the colours of the rings under the heroes
RED, DARKRED, BROWN = (255, 62, 84), (176, 22, 66), (120, 68, 24)
GOLD, AMBER, SHINE = (255, 204, 70), (230, 154, 46), (255, 238, 124)  # the one gold: base, edge and shine of the ore as the player sees it in the first room
GREEN, DEEP = (104, 206, 72), (34, 122, 66)


def new(w, h):
    return Image.new("RGBA", (w, h), (0, 0, 0, 0))


def plate(name, tall=None, wide=None, colours=22, crop=None, flip=False, turn=0, punch=1.12):
    """Area average, hard edge, few colours. That is what the pixel buffer of the game does to a model."""
    im = Image.open(HERE / "plates" / (name + ".png")).convert("RGBA")
    if crop:
        im = im.crop(tuple(int(c * im.width) for c in crop))
    if turn:
        im = im.rotate(turn, Image.NEAREST, expand=True)
    im = im.crop(im.getchannel("A").getbbox())
    if flip:
        im = im.transpose(Image.FLIP_LEFT_RIGHT)
    k = tall / im.height if tall else wide / im.width
    a = np.asarray(im).astype(float)
    a[..., :3] *= a[..., 3:] / 255
    size = max(1, round(im.width * k)), max(1, round(im.height * k))
    a = np.stack([np.asarray(Image.fromarray(a[..., c].astype("f4")).resize(size, Image.BOX)) for c in range(4)], -1)
    cover = a[..., 3] > 120
    rgb = np.where(cover[..., None], a[..., :3] / np.maximum(a[..., 3:], 1) * 255, 0)
    rgb = np.clip((rgb - 128) * punch + 134, 0, 255).astype("u1")
    flat = Image.fromarray(rgb).quantize(colours, Image.MEDIANCUT, dither=0).convert("RGB")
    return Image.fromarray(np.dstack([np.asarray(flat), cover * np.uint8(255)]))


def rim(im, colour=INK, width=1, corners=True):
    """A line round the shape. The picture grows by the width on each side."""
    for _ in range(width):
        big = new(im.width + 2, im.height + 2)
        big.paste(im, (1, 1))
        a = np.asarray(big.getchannel("A")) > 0
        g = a.copy()
        steps = [(1, 0), (-1, 0), (0, 1), (0, -1)] + ([(1, 1), (1, -1), (-1, 1), (-1, -1)] if corners else [])
        for dy, dx in steps:
            g |= np.roll(a, (dy, dx), (0, 1))
        out = np.asarray(big).copy()
        out[g & ~a] = (*colour, 255)
        im = Image.fromarray(out)
    return im


def sticker(im):
    """Dark line, white line, dark line: it stays clear on every ground."""
    return rim(rim(rim(im, INK, 1, False), WHITE, 2), INK, 1)


def put(on, im, x, y, centre=False):
    if centre:
        x, y = x - im.width // 2, y - im.height // 2
    on.alpha_composite(im, (int(x), int(y))) if x >= 0 and y >= 0 else on.paste(im, (int(x), int(y)), im)
    return on


def poly(w, h, *shapes):
    """Each shape: (colour, points) or (colour, "ellipse", box) or (colour, "line", points, width)."""
    im = new(w, h)
    d = ImageDraw.Draw(im)
    d.fontmode = "1"
    for colour, *s in shapes:
        c = (*colour, 255) if len(colour) == 3 else colour
        if s[0] == "ellipse":
            d.ellipse(s[1], fill=c)
        elif s[0] == "line":
            d.line(s[1], fill=c, width=s[2])
        elif s[0] == "box":
            d.rectangle(s[1], fill=c)
        else:
            d.polygon(s[0], fill=c)
    return im


def chars(rows, colours):
    im = new(max(map(len, rows)), len(rows))
    for y, row in enumerate(rows):
        for x, c in enumerate(row):
            if c in colours:
                im.putpixel((x, y), (*colours[c], 255))
    return im


def tint(im, colour, share):
    a = np.asarray(im).astype(float).copy()
    a[..., :3] = a[..., :3] * (1 - share) + np.array(colour) * share
    return Image.fromarray(a.round().astype("u1"))


def grey(im, share=1.0, dark=1.0):
    a = np.asarray(im).astype(float).copy()
    g = (a[..., :3] @ [.3, .59, .11])[..., None]
    a[..., :3] = (a[..., :3] * (1 - share) + g * share) * dark
    return Image.fromarray(a.round().clip(0, 255).astype("u1"))


HOLLOW = (22, 14, 40)  # a hole in the shape of a heart
HEART = [" oOo oOo ", "oRRRoRRRo", "oRwRRRRRo", "oRRRRRRRo", " oRRRRRo ", "  oRRRo  ", "   oRo   ", "    o    "]


def heart(full=True):
    rows = ["  RRR   RRR  ", " RRRRR RRRRR ", "RRwwRRRRRRRRR", "RRwRRRRRRRRRR", "RRRRRRRRRRRRD", "RRRRRRRRRRRRD", " RRRRRRRRRRD ", "  RRRRRRRRD  ", "   RRRRRRD   ", "    RRRRD    ", "     RRD     ", "      D      "]
    return chars(rows, {"R": RED, "D": DARKRED, "w": WHITE} if full else {"R": HOLLOW, "D": HOLLOW, "w": HOLLOW})


def leaf(full=True):
    """A big simple leaf that hangs from a twig."""
    w, h = 22, 25
    a, b, c = (GREEN, DEEP, (190, 246, 120)) if full else ((92, 82, 104), (70, 60, 84), (92, 82, 104))
    pts = [(11, 0), (14, 4), (19, 5), (18, 9), (21, 13), (17, 16), (16, 20), (11, 24), (6, 20), (4, 16), (0, 13), (3, 9), (2, 5), (7, 4)]
    im = poly(w, h, (a, pts), (b, [(11, 0), (14, 4), (19, 5), (18, 9), (21, 13), (17, 16), (16, 20), (11, 24)]))
    d = ImageDraw.Draw(im)
    for s in ([(11, 1), (11, 21)], [(11, 9), (6, 6)], [(11, 9), (16, 6)], [(11, 15), (5, 12)], [(11, 15), (17, 12)]):
        d.line(s, fill=(*c, 255))
    return im


SILVER = {"base": (206, 214, 226), "edge": (128, 140, 164), "shine": (246, 250, 255), "mark": (74, 82, 112)}  # the same coin in cool greys


def coin(size=22, silver=False):
    r = size - 1
    GOLD, AMBER, SHINE, BROWN = (SILVER[k] for k in ("base", "edge", "shine", "mark")) if silver else (globals()[k] for k in ("GOLD", "AMBER", "SHINE", "BROWN"))
    im = poly(size, size, (AMBER, "ellipse", (0, 0, r, r)), (GOLD, "ellipse", (0, 0, r - 1, r - 2)), (AMBER, "ellipse", (3, 3, r - 4, r - 4)), (SHINE, "ellipse", (4, 4, r - 4, r - 4)), (GOLD, "ellipse", (6, 6, r - 4, r - 4)))
    m = size // 2 - 1  # a small pickaxe as the picture on the coin
    d = ImageDraw.Draw(im)
    d.line([(m, m - 3), (m, m + 5)], fill=(*BROWN, 255), width=2)
    d.line([(m - 5, m), (m - 2, m - 3), (m + 3, m - 3), (m + 6, m)], fill=(*BROWN, 255), width=2)
    d.line([(4, 7), (7, 4)], fill=(*WHITE, 255), width=1)
    return im


DIGITS = {
    "0": " ##### |#######|##   ##|##   ##|##   ##|##   ##|##   ##|##   ##|#######| ##### ", "1": "  ##|####|####|  ##|  ##|  ##|  ##|  ##|  ##|  ##",
    "2": " ##### |#######|##   ##|     ##|    ###|  #### | ####  |###    |#######|#######", "3": "###### |#######|     ##|     ##|  #### |  #### |     ##|     ##|#######|###### ",
    "4": "##   ##|##   ##|##   ##|##   ##|#######|#######|     ##|     ##|     ##|     ##", "5": "#######|#######|##     |##     |###### |#######|     ##|     ##|#######|###### ",
    "6": " ##### |###### |##     |##     |###### |#######|##   ##|##   ##|#######| ##### ", "7": "#######|#######|     ##|    ###|    ## |   ### |   ##  |  ###  |  ##   |  ##   ",
    "8": " ##### |#######|##   ##|##   ##| ##### | ##### |##   ##|##   ##|#######| ##### ", "9": " ##### |#######|##   ##|##   ##|#######| ######|     ##|     ##| ######| ##### ",
    "+": "      |      |  ##  |  ##  |######|######|  ##  |  ##  |      |      ",
}


def digit(c, colour=WHITE):
    return chars(DIGITS[c].split("|"), {"#": colour})


def number(text, gap=1):
    ds = [rim(digit(c), INK, 2) for c in text]
    im = new(sum(d.width - 3 + gap for d in ds) + 3, 14)
    x = 0
    for d in ds:
        put(im, d, x, 0)
        x += d.width - 3 + gap
    return im
