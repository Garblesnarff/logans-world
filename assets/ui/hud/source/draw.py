"""Draws every picture of the HUD and packs the atlas: python draw.py. The same plates give the same bytes."""
import json
import math

from art import *

OUT = HERE.parent
SKY, PALE, BLUE, NIGHT = (150, 226, 255), (226, 208, 172), (44, 86, 178), (28, 34, 92)
STONE, SHADE, DARK = (222, 204, 170), (152, 134, 118), (92, 84, 104)
SPRITES = {}


def add(name, im, **more):
    SPRITES[name] = (im, more)
    return im


def double(im):
    """Two times as big, with stairs made round (the EPX rule). Lines stay hard."""
    a = np.asarray(im)
    p = np.pad(a, ((1, 1), (1, 1), (0, 0)), "edge")
    c, u, r, l, d = a, p[:-2, 1:-1], p[1:-1, 2:], p[1:-1, :-2], p[2:, 1:-1]
    same = lambda x, y: (x == y).all(-1)
    out = np.repeat(np.repeat(a, 2, 0), 2, 1).copy()
    for (dy, dx), (s, t, v, w) in {(0, 0): (l, u, d, r), (0, 1): (u, r, l, d), (1, 0): (d, l, r, u), (1, 1): (r, d, u, l)}.items():
        m = same(s, t) & ~same(s, v) & ~same(t, w)
        out[dy::2, dx::2][m] = s[m]
    return Image.fromarray(out)


def lines(im, colour, *strokes, width=1):
    d = ImageDraw.Draw(im)
    for s in strokes:
        d.line(s, fill=(*colour, 255), width=width)
    return im


def star(size, colour=GOLD):
    c, pts = (size - 1) / 2, []
    for k in range(10):
        r, a = (c if k % 2 == 0 else c * .45), -math.pi / 2 + k * math.pi / 5
        pts.append((c + r * math.cos(a), c + r * math.sin(a)))
    return poly(size, size, (colour, pts))


def arrow(size, colour, turn=0):
    s = size
    im = poly(s, s, (colour, [(s * .5, 0), (s - 1, s * .5), (s * .7, s * .5), (s * .7, s - 1), (s * .3, s - 1), (s * .3, s * .5), (0, s * .5)]))
    return im.rotate(turn, Image.NEAREST)


# ---- faces of the heroes ----
def cross(im, x, y, r, colour=INK):
    return lines(im, colour, [(x - r, y - r), (x + r, y + r)], [(x - r, y + r), (x + r, y - r)], width=2)


def squeeze(im, x, y, r, way):
    return lines(im, INK, [(x - r * way, y - r), (x + r * way, y), (x - r * way, y + r)], width=3)


def tear(im, x, y):
    return put(im, rim(chars(["   b   ", "   bb  ", "  bbb  ", " bbbbb ", "bwbbbbb", "bwbbbbb", "bwwbbbb", " bbbbb ", "  bbb  "], {"b": (72, 170, 255), "w": WHITE}), INK, 1, False), x, y)


def face(n, state):
    im = plate(f"head{n}", tall=(42, 48)[n - 1], colours=16)
    d = ImageDraw.Draw(im)
    skin = [(242, 164, 104), (184, 104, 98)][n - 1]
    if n == 1:
        eyes, mouth = [(8, 26), (23, 26)], (6, 31, 28, 40)
    else:
        eyes, mouth = [(12, 32), (23, 32)], (8, 39, 26, 44)
    if state == "full":
        if n == 2:  # a clear smile
            d.rectangle(mouth, fill=(*skin, 255))
            d.polygon([(9, 39), (25, 39), (22, 44), (12, 44)], fill=(*INK, 255))
            d.rectangle((12, 40, 22, 41), fill=(*WHITE, 255))
        return im
    glass = skin if n == 1 else (222, 250, 246)
    for x, y in eyes:
        d.rectangle((x - 4, y - 4, x + 4, y + 4), fill=(*glass, 255))
    if n == 1:
        d.rectangle((5, 16, 30, 21), fill=(*skin, 255))
    d.rectangle(mouth, fill=(*skin, 255))
    x0, y0, x1, y1 = mouth
    if state == "hurt":  # three big signs, so that they stay at 45 pixels: shut eyes, a wide mouth, two tears
        y = eyes[0][1] - 1
        squeeze(im, eyes[0][0] - 1, y, 5, 1)
        squeeze(im, eyes[1][0] + 1, y, 5, -1)
        c = (eyes[0][0] + eyes[1][0]) // 2
        d.ellipse((c - 7, y1 - 11, c + 7, y1 + 1), fill=(*INK, 255))
        d.ellipse((c - 4, y1 - 5, c + 4, y1), fill=(255, 108, 128, 255))
    else:
        for x, y in eyes:
            cross(im, x, y, 3)
        m = y0 + 2
        d.ellipse((x0 + 5, m - 1, x1 - 5, y1), fill=(*INK, 255))
        d.rectangle((x0 + 9, y1 - 3, x1 - 7, y1 + 2), fill=(255, 108, 128, 255))
        im = tint(grey(im, .55, .95), (120, 130, 190), .22)
    return im


def medal(n, state):
    """The face in a ring of the pale stone of this world. The colour is the ring under the hero."""
    s, c = 62, 30.5
    col = HERO[n] if state != "out" else (112, 116, 150)
    im = poly(s, s, (INK, "ellipse", (0, 0, 61, 61)), (SHADE, "ellipse", (2, 2, 59, 59)), (STONE, "ellipse", (2, 2, 58, 56)), (INK, "ellipse", (6, 6, 55, 55)), (col, "ellipse", (7, 7, 54, 54)), (tuple(int(v * (.5 if state != "out" else .6)) for v in col), "ellipse", (11, 11, 50, 50)))
    for k in range(12):
        a = k * math.pi / 6 + .26
        lines(im, DARK, [(c + 25.5 * math.cos(a), c + 25.5 * math.sin(a)), (c + 28.5 * math.cos(a), c + 28.5 * math.sin(a))])
    if state == "hurt":  # "ouch": a pale burst that breaks the ring, so that the outline changes too
        burst = lambda r0, r1: [(c + (r0, r1)[k % 2] * math.sin(k * math.pi / 10), c + (r0, r1)[k % 2] * math.cos(k * math.pi / 10)) for k in range(20)]
        ImageDraw.Draw(im).polygon(burst(33, 23), fill=(*INK, 255))
        ImageDraw.Draw(im).polygon(burst(30, 21), fill=(255, 244, 190, 255))
    if state == "out":
        lines(im, INK, [(46, 4), (43, 9), (47, 13)], [(3, 40), (9, 38), (12, 42)], width=2)
    big = new(66, 72)
    put(big, im, 2, 8)
    f = rim(face(n, state), INK, 1)
    put(big, f, 33 - f.width // 2, 39 - f.height // 2 - (2 if n == 1 else 3))
    if state == "hurt":
        tear(big, 6, 38)
        tear(big, 51, 38)
    if state == "out":
        for x, y in ((8, 4), (27, 0), (47, 4)):
            put(big, rim(star(13), INK, 1), x, y)
    return rim(big, WHITE, 1)


for n in (1, 2):
    for state in ("full", "hurt", "out"):
        add(f"hero-{n}-{state}", medal(n, state))
for full in (True, False):
    add("heart-full" if full else "heart-empty", rim(rim(heart(full), INK, 1), WHITE, 1))


# ---- the tree ----
def tree_face(state):
    im = plate("face", wide=50, crop=(.05, .2, .95, .8), colours=14)
    d = ImageDraw.Draw(im)
    lit, bark = (255, 236, 92), (112, 76, 56)
    if state == "fight":
        for x in (17, 33):
            d.ellipse((x - 5, 8, x + 4, 15), fill=(*lit, 255))
        lines(im, INK, [(10, 5), (22, 10)], [(40, 5), (28, 10)], width=3)
        d.rectangle((14, 18, 36, 26), fill=(*bark, 255))
        d.polygon([(15, 25), (18, 20), (32, 20), (35, 25), (31, 23), (19, 23)], fill=(*INK, 255))
    elif state == "stagger":  # huge eyes that turn, and the tongue out
        d.rectangle((6, 2, 44, 17), fill=(*bark, 255))
        for x in (13, 36):
            d.ellipse((x - 10, 0, x + 10, 20), fill=(*INK, 255))
            d.ellipse((x - 8, 2, x + 8, 18), fill=(*WHITE, 255))
            lines(im, INK, [(x + (r := .45 * k) * math.cos(k * .62), 10 + r * math.sin(k * .62)) for k in range(18)], width=2)
        d.rectangle((13, 21, 37, 27), fill=(*bark, 255))
        d.ellipse((15, 20, 35, 27), fill=(*INK, 255))
        d.rectangle((22, 23, 31, 29), fill=(255, 108, 128, 255))
    else:
        d.rectangle((10, 4, 40, 17), fill=(*bark, 255))
        for x in (17, 33):
            lines(im, INK, [(x - 5, 13), (x - 2, 9), (x + 2, 9), (x + 5, 13)], width=2)
        d.rectangle((13, 17, 37, 26), fill=(*bark, 255))
        d.polygon([(14, 18), (36, 18), (31, 26), (19, 26)], fill=(*INK, 255))
        d.rectangle((18, 19, 32, 20), fill=(*WHITE, 255))
        for x in (10, 39):
            d.ellipse((x - 3, 16, x + 2, 19), fill=(236, 128, 104, 255))
    out = new(76, 62)
    if state != "beaten":  # the crown: every leaf still there
        rng = np.random.default_rng(3)
        ImageDraw.Draw(out).ellipse((8, 6, 68, 40), fill=(*DEEP, 255))
        for k in range(90):
            a, r = rng.uniform(math.pi * .94, math.pi * 2.06), math.sqrt(rng.uniform(0, 1))
            x, y = 38 + 31 * r * math.cos(a), 25 + 18 * r * math.sin(a)
            col = [GREEN, DEEP, GREEN, (72, 164, 68), (232, 196, 60), GREEN, (222, 96, 66)][k % 7]
            q = 4
            ImageDraw.Draw(out).polygon([(x, y - q), (x + q, y), (x, y + q), (x - q, y)], fill=(*col, 255))
    else:  # bald twigs, a last leaf, and the white flag
        lines(out, (112, 76, 56), [(22, 27), (17, 16), (10, 11)], [(17, 16), (19, 7)], [(50, 27), (52, 18), (47, 10)], width=3)
        lines(out, (150, 104, 62), [(63, 50), (63, 6)], width=2)
        ImageDraw.Draw(out).polygon([(64, 5), (75, 8), (72, 13), (75, 18), (64, 17)], fill=(*WHITE, 255))
        put(out, leaf().resize((11, 12), Image.NEAREST), 28, 14)
    put(out, im, 13, 24)
    if state == "stagger":  # the whole tree leans over, and three big stars go round it
        big = new(76, 62)
        put(big, out.resize((68, 55), Image.NEAREST).rotate(-9, Image.NEAREST, expand=True), 0, 2)
        out = big.crop((0, 0, 76, 62))
        for x, y in ((1, 12), (24, 0), (53, 5)):
            put(out, rim(star(19, (255, 224, 70)), INK, 1), x, y)
    return sticker(out)


for state in ("fight", "stagger", "beaten"):
    add("tree-" + state, tree_face(state))
BARK, UNDER = (150, 98, 58), (86, 52, 40)


def branch(kind):
    w = 36
    im = new(w, 18)
    top = lambda x: 5 + round(1.5 * math.sin(x / w * 2 * math.pi))
    d = ImageDraw.Draw(im)
    for x in range(w):
        y, h = top(x), 7
        if kind == "end":
            h = max(2, 7 - x // 5)
        if kind == "end" and x > 27:
            continue
        d.line([(x, y - 2), (x, y + h - 1)], fill=(*INK, 255))
        d.line([(x, y - 1), (x, y + h - 2)], fill=(*UNDER, 255))
        d.line([(x, y - 1), (x, y + h // 2 - 1)], fill=(*BARK, 255))
    if kind == "mid":
        lines(im, INK, [(18, 9), (18, 17)], width=4)
        lines(im, BARK, [(18, 8), (18, 17)], width=2)
    return im


add("branch", branch("mid"))
add("branch-end", branch("end"))
add("leaf-full", sticker(leaf()))
gone = rim(leaf(False), INK, 1)
lines(gone, (52, 44, 66), [(5, 6), (18, 20)], [(18, 6), (5, 20)], width=2)
add("leaf-gone", rim(gone, (222, 214, 234), 1))

# ---- gold and pickaxe ----
add("coin", sticker(coin(26)))
add("coin-silver", sticker(coin(26, True)))
for c in "0123456789+":
    add("digit-" + ("plus" if c == "+" else c), rim(double(digit(c, (255, 244, 196) if c != "+" else (150, 255, 120))), INK, 2))
add("pickaxe", sticker(plate("pick", tall=36, turn=-28, colours=24)))
add("spark", rim(star(11, (255, 250, 200)), INK, 1))


# ---- keys and pads ----
def cap(mark, w=20, h=20, colour=WHITE):
    im = poly(w, h, (INK, "box", (1, 0, w - 2, h - 1)), (INK, "box", (0, 1, w - 1, h - 2)), ((150, 140, 176), "box", (1, 2, w - 2, h - 2)), (colour, "box", (1, 1, w - 2, h - 5)))
    return put(im, mark, w // 2, (h - 4) // 2, True) if mark else im


LETTERS = {"W": "#    #|#    #|# ## #|# ## #|######|##  ##|#    #", "A": " #### |##  ##|##  ##|######|##  ##|##  ##|##  ##", "S": " #####|##    |##    | #### |    ##|    ##|##### ", "D": "##### |##  ##|##  ##|##  ##|##  ##|##  ##|##### ", "F": "######|##    |##    |##### |##    |##    |##    ", "L": "##    |##    |##    |##    |##    |##    |######", "E": "######|##    |##    |##### |##    |##    |######", "K": "##  ##|## ## |####  |###   |####  |## ## |##  ##"}
letter = lambda c: chars(LETTERS[c].split("|"), {"#": INK})
small = lambda way: arrow(9, INK, {"up": 0, "left": 90, "down": 180, "right": 270}[way])


def cluster(up, left, down, right):
    im = new(58, 39)
    for k, (x, y) in zip((up, left, down, right), ((19, 0), (0, 19), (19, 19), (38, 19))):
        put(im, cap(k), x, y)
    return im


letters = new(80, 62)
put(letters, cluster(*map(letter, "WASD")), 11, 11)
for way, at in {"up": (40, 5), "left": (5, 40), "down": (40, 56), "right": (74, 40)}.items():
    put(letters, rim(arrow(9, GOLD, {"up": 0, "left": 90, "down": 180, "right": 270}[way]), INK, 1), *at, True)
add("keys-move-1", rim(letters, WHITE, 1))
add("keys-move-2", rim(cluster(*map(small, ("up", "left", "down", "right"))), WHITE, 1))
bar = lines(new(26, 5), INK, [(0, 0), (0, 4), (25, 4), (25, 0)], width=1)
add("key-space", rim(cap(bar, 46), WHITE, 1))
shift = poly(13, 12, (INK, [(6, 0), (12, 6), (9, 6), (9, 11), (3, 11), (3, 6), (0, 6)]))
add("key-shift", rim(cap(shift, 34), WHITE, 1))
for c in "FLEK":
    add("key-" + c.lower(), rim(cap(letter(c), 22, 22), WHITE, 1))


def pad(which):
    """Four round buttons in a cross. The place matters, not the letter: every pad has it."""
    im = poly(38, 38, (INK, "ellipse", (0, 0, 37, 37)), ((58, 52, 84), "ellipse", (1, 1, 36, 36)))
    for name, (x, y) in {"up": (19, 8), "left": (8, 19), "right": (29, 19), "down": (19, 29)}.items():
        on = name == which
        d = ImageDraw.Draw(im)
        r = 6 if on else 4
        d.ellipse((x - r, y - r, x + r - 1, y + r - 1), fill=(*INK, 255))
        d.ellipse((x - r + 1, y - r + 1, x + r - 2, y + r - 2), fill=(*(GOLD if on else (124, 116, 156)), 255))
    return rim(im, WHITE, 1)


add("pad-dodge", pad("down"))
add("pad-throw", pad("left"))
add("pad-swing", pad("up"))
stick = poly(44, 44, (INK, "ellipse", (6, 6, 37, 37)), ((58, 52, 84), "ellipse", (7, 7, 36, 36)), (INK, "ellipse", (11, 11, 32, 32)), ((150, 142, 184), "ellipse", (12, 12, 31, 31)), ((196, 190, 222), "ellipse", (14, 13, 28, 26)))
for way, (x, y) in {"up": (17, 0), "left": (0, 17), "down": (17, 34), "right": (34, 17)}.items():
    put(stick, rim(arrow(8, GOLD, {"up": 0, "left": 90, "down": 180, "right": 270}[way]), INK, 1), x, y)
add("pad-move", rim(stick, WHITE, 1))


# ---- hint cards ----
W, H = 84, 66


def card(colour, w=W, h=H, ground=CREAM):
    im = poly(w, h, (INK, "box", (2, 0, w - 3, h - 1)), (INK, "box", (0, 2, w - 1, h - 3)), (INK, "box", (1, 1, w - 2, h - 2)), (colour, "box", (2, 2, w - 3, h - 3)), (ground, "box", (5, 5, w - 6, h - 6)))
    for x, y in ((5, 5), (w - 6, 5), (5, h - 6), (w - 6, h - 6)):
        im.putpixel((x, y), (*colour, 255))
    return im


man = lambda pose, n, tall=46, **k: rim(plate(f"{pose}{n}", tall=tall, colours=18, **k), INK, 1)


def ball(size=24):
    """The shot of the game is a flying crescent. Here it is seen flat from above, with its light behind it."""
    yy, xx = np.mgrid[:size, :size] + .5
    c, r = size / 2, size / 2
    full = (xx - c) ** 2 + (yy - c) ** 2 <= r * r
    cut = lambda k, q: (xx - c + r * k) ** 2 + (yy - c) ** 2 <= (r * q) ** 2
    a = np.zeros((size, size, 4), "u1")
    a[full & ~cut(.62, .95)] = (*(120, 200, 255), 255)
    a[full & ~cut(.3, .98)] = (*WHITE, 255)
    a = a[:, np.flatnonzero(a[..., 3].any(0))[0]:]
    out = new(a.shape[1] + 13, size)
    for y, x0 in ((size // 2 - 6, 4), (size // 2, 0), (size // 2 + 6, 4)):
        lines(out, (120, 200, 255), [(x0, y), (x0 + 9, y)], width=2)
    return rim(put(out, Image.fromarray(a), 13, 0), INK, 1)


grass = lambda im, colour=(176, 216, 120), top=H - 14: (ImageDraw.Draw(im).rectangle((6, top, im.width - 7, im.height - 7), fill=(*colour, 255)), im)[1]


def picture(kind, n):
    m, col = 3 - n, HERO[n]
    im = grass(card(col))
    if kind == "move":
        for k, (x, y) in enumerate(((9, 50), (17, 54), (25, 50))):
            ImageDraw.Draw(im).ellipse((x, y, x + 5, y + 2), fill=(120, 160, 84, 255))
        put(im, man("walk", n), 36, 34, True)
        put(im, rim(arrow(20, col, 270), INK, 1), 66, 32, True)
    elif kind == "dodge":
        d = ImageDraw.Draw(im)
        for r in (0, 3):  # the white wave of the tree goes past
            d.arc((-44 + r, 4 + r, 22 - r, 62 - r), -52, 52, fill=(*((255, 70, 70) if r else INK), 255), width=4 if r else 9)
        ghost = tint(plate(f"dodge{n}", tall=42, colours=8), CREAM, .62)
        put(im, ghost, 38, 35, True)
        put(im, man("dodge", n, 42), 56, 35, True)
        lines(im, col, [(24, 20), (36, 20)], [(22, 34), (32, 34)], [(24, 46), (36, 46)], width=2)
    elif kind == "throw":
        put(im, man("shoot", n), 27, 34, True)
        put(im, ball(28), 61, 29, True)
    elif kind == "swing":
        rock = poly(26, 22, (INK, "box", (0, 0, 25, 21)), ((86, 76, 92), "box", (1, 1, 24, 20)), ((116, 104, 118), "box", (1, 1, 24, 6)))
        for x, y in ((3, 3), (14, 2), (9, 10), (19, 12), (3, 15), (14, 16)):
            ImageDraw.Draw(rock).rectangle((x, y, x + 3, y + 3), fill=(*GOLD, 255))
        put(im, rock, 51, 34)
        d = ImageDraw.Draw(im)
        d.arc((14, 8, 74, 68), 240, 330, fill=(*INK, 255), width=9)
        d.arc((16, 10, 72, 66), 241, 329, fill=(255, 216, 70, 255), width=5)
        body = rim(plate(f"swing{n}", tall=40, colours=22, flip=True), INK, 1)
        tool = rim(plate("pick", tall=34, turn=38, colours=14), INK, 1)  # turned flat to the eye, so that it reads
        put(im, tool, 9, 7)
        put(im, body, 37, 38, True)
        for x, y in ((66, 30), (74, 38), (58, 24)):
            put(im, rim(star(9, WHITE), INK, 1), x, y, True)
    elif kind == "behind":  # one idea: stand here, behind the tree
        put(im, rim(plate(f"stand{n}", tall=44, colours=18, flip=n == 2), INK, 1), 48, 32, True)
        put(im, rim(plate("tree", tall=52, colours=18), INK, 1).crop((9, 0, 50, 54)), 7, 7)
        put(im, rim(arrow(17, col, 90), INK, 1), 69, 36, True)
    elif kind == "friend":  # one idea: your friend shoots the tree. The big arrow of light goes from the friend to the tree
        put(im, man("shoot", m, 50), 21, 34, True)
        put(im, rim(plate("tree", tall=66, colours=18), INK, 1).crop((12, 0, 40, 56)), 52, 5)
        put(im, ball(17), 45, 32, True)
    elif kind == "slime":  # one idea: your friend hits the slime from behind, on its red shell
        put(im, man("shoot", m, 50), 18, 34, True)
        put(im, rim(plate("slime", tall=32, colours=16, punch=1.25), INK, 1), 57, 38, True)
        for r, c in ((19, INK), (16, GOLD), (10, WHITE)):
            put(im, star(r, c), 40, 35, True)
        put(im, rim(arrow(15, (255, 62, 62), 180), INK, 1), 51, 15, True)
    elif kind == "walk":
        d = ImageDraw.Draw(im)
        d.ellipse((47, 44, 77, 58), fill=(*INK, 255))
        d.ellipse((48, 45, 76, 57), fill=(*col, 255))
        d.ellipse((52, 47, 72, 55), fill=(*CREAM, 255))
        put(im, rim(arrow(23, col, 180), INK, 1), 62, 27, True)
        put(im, man("walk", n, 42), 25, 35, True)
        for x in (40, 45):
            d.rectangle((x, 53, x + 2, 54), fill=(120, 160, 84, 255))
    elif kind == "join":  # a gamepad, and the one button that lets you in
        im = card(col)
        shape = [(20, 18), (64, 18), (71, 23), (76, 46), (72, 54), (64, 53), (56, 42), (28, 42), (20, 53), (12, 54), (8, 46), (13, 23)]
        body = new(W, H)
        ImageDraw.Draw(body).polygon(shape, fill=(92, 84, 128, 255))
        ImageDraw.Draw(body).line([(20, 19), (64, 19)], fill=(150, 142, 184, 255), width=2)
        put(im, rim(body, INK, 2).crop((2, 2, W + 2, H + 2)), 0, 0)
        d = ImageDraw.Draw(im)
        for box in ((18, 28, 30, 32), (22, 24, 26, 36)):
            d.rectangle(box, fill=(*INK, 255))
        for x, y in ((47, 28), (69, 32)):
            d.ellipse((x - 2, y - 2, x + 2, y + 2), fill=(*INK, 255))
        d.ellipse((50, 30, 66, 46), fill=(*INK, 255))
        d.ellipse((52, 32, 64, 44), fill=(*GOLD, 255))
        d.ellipse((54, 34, 58, 37), fill=(*SHINE, 255))
        put(im, rim(arrow(17, col, 180), INK, 1), 58, 19, True)
    return rim(im, WHITE, 1)


KINDS = ("move", "dodge", "throw", "swing", "behind", "friend", "slime", "walk", "join")
for n in (1, 2):
    for kind in KINDS:
        add(f"hint-{kind}-{n}", picture(kind, n))


def reward():
    im = card(GOLD, 140, 96, (70, 40, 110))
    d = ImageDraw.Draw(im)
    for k in range(16):
        a, b = k * math.pi / 8 - .1, k * math.pi / 8 + .1
        d.polygon([(70, 44), (70 + 110 * math.cos(a), 44 + 110 * math.sin(a)), (70 + 110 * math.cos(b), 44 + 110 * math.sin(b))], fill=(112, 66, 150, 255))
    frame = card(GOLD, 140, 96)
    f, g = np.asarray(frame), np.asarray(im).copy()
    edge = ~((f[..., :3] == CREAM).all(-1))
    g[edge] = f[edge]
    im = Image.fromarray(g)
    put(im, man("stand", 1, 58), 27, 57, True)
    put(im, man("stand", 2, 58, flip=True), 113, 57, True)
    put(im, sticker(plate("pick", tall=62, colours=30)), 70, 47, True)
    for x, y, s in ((42, 17, 13), (99, 17, 13), (52, 74, 9), (90, 74, 9), (18, 14, 9), (122, 14, 9)):
        put(im, rim(star(s, (255, 250, 200)), INK, 1), x, y, True)
    return rim(im, WHITE, 1)


def below():
    """Pale stone with the gold lines of the stairs. The steps go down into the dark, and a moon still sleeps there."""
    im = card(STONE, 120, 92, NIGHT)
    d = ImageDraw.Draw(im)
    for x in (30, 60, 90):
        d.rectangle((x - 2, 2, x + 1, 4), fill=(*GOLD, 255))
        d.rectangle((x - 2, 87, x + 1, 89), fill=(*GOLD, 255))
    for k in range(6):
        x, y, s = 8 + k * 11, 28 + k * 9, 1 - k * .12
        c = tuple(int(v * s) for v in (232, 218, 190))
        d.rectangle((x, y, x + 13, 85), fill=(*tuple(int(v * s) for v in (92, 126, 206)), 255))
        d.rectangle((x, y, x + 13, y + 3), fill=(*c, 255))
        d.rectangle((x + 5, y, x + 8, y + 3), fill=(*tuple(int(v * s) for v in GOLD), 255))
    moon = poly(34, 34, ((250, 240, 190), "ellipse", (0, 0, 33, 33)))
    a = np.asarray(moon).copy()
    yy, xx = np.mgrid[:34, :34]
    a[(xx - 25) ** 2 + (yy - 11) ** 2 < 170] = 0
    moon = Image.fromarray(a)
    lines(moon, INK, [(6, 16), (8, 18), (11, 18), (13, 16)], [(10, 25), (13, 27), (16, 26)])
    put(im, rim(moon, INK, 1), 91, 60, True)
    for x, y, s in ((97, 36, 5), (103, 25, 7), (92, 13, 9)):  # z z z: not yet
        lines(im, SKY, [(x, y), (x + s, y), (x, y + s), (x + s, y + s)], width=2)
    put(im, rim(arrow(24, GOLD, 180), INK, 1), 60, 24, True)
    return rim(im, WHITE, 1)


def crown():
    """Who leads. Three high points with balls: the shape alone says it, also in grey."""
    w, h = 31, 20
    im = poly(w, h, (GOLD, [(0, 5), (8, 11), (15, 1), (22, 11), (30, 5), (27, 19), (3, 19)]), (AMBER, [(4, 15), (26, 15), (26, 19), (4, 19)]), (SHINE, [(13, 7), (15, 3), (15, 13), (11, 13)]))
    d = ImageDraw.Draw(im)
    for x, y in ((1, 4), (15, 1), (29, 4)):
        d.ellipse((x - 2, y - 2, x + 2, y + 2), fill=(*SHINE, 255))
    for x, c in ((8, (72, 170, 255)), (15, RED), (22, (72, 170, 255))):
        d.rectangle((x - 1, 15, x + 1, 17), fill=(*c, 255))
    return rim(rim(im, INK, 1), WHITE, 1)


add("crown", rim(crown(), INK, 1))
add("reward", reward())
add("below", below())


def pack(size=512):
    """Rows, tall sprites first. A sprite goes in the first row that still has room. One clear pixel stands between two sprites."""
    atlas, where, rows = new(size, size), {}, []  # a row: [next x, y]
    for name, (im, _) in sorted(SPRITES.items(), key=lambda s: (-s[1][0].height, s[0])):
        row = next((r for r in rows if r[0] + im.width < size), None)
        if not row:
            row = [1, rows[-1][2] if rows else 1, 0]
            row[2] = row[1] + im.height + 1
            rows.append(row)
        assert row[2] <= size, "the atlas is full"
        atlas.paste(im, (row[0], row[1]))
        where[name] = [row[0], row[1], im.width, im.height]
        row[0] += im.width + 1
    return atlas, where, rows[-1][2]


if __name__ == "__main__":
    atlas, where, used = pack()
    exact = len(np.unique(np.asarray(atlas).reshape(-1, 4), axis=0))
    atlas.save(OUT / "hud.png", optimize=True)
    text = ",\n".join(f'  "{n}": {json.dumps(where[n])}' for n in sorted(where))
    (OUT / "hud.json").write_text('{\n "version": 1,\n "image": "hud.png",\n "size": [512, 512],\n "sprites": {\n' + text + "\n }\n}\n")
    print(len(where), "sprites, rows used", used, "of 512,", exact, "colours,", round((OUT / "hud.png").stat().st_size / 1024), "KB")
