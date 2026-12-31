"""Nubby as cells of 1/26 m. Blender space: Z up, the face looks toward +Y, +X is his right hand. Colours are vertex colours: no texture.

The lights of the game do the shading. nubby.js gives the parts round normals, so that a fist looks like a ball and not like a pile of steps.
"""
import math
import sys

SAME = {"ink": "2a1238", "white": "ffffff", "eye": "ffffff", "tongue": "ff8a8a", "gold": "ffcc46", "rim": "e69a2e", "shine": "ffee7c", "mark": "784418", "sack": "a8683a", "rope": "ffe2a0", "wing": "8c3aa8", "pure": "ffffff"}
LOOKS = {  # Logan: Nubby is black, grey and green. The first look, before he said so, was pink
    "green": {"skin": "34363f", "ear": "9aa1a9", "leg": "26282f", "belly": "b9bfc6", "face": "c3c8ce", "horn": "b4bbc3", "spine": "5ce03a", "glove": "5ce03a", "cuff": "e6eae6", "shoe": "2f9c3a", "blush": "93dd86", "ink": "14151b"},
    "pink": {"skin": "ff5a9a", "ear": "ff5a9a", "leg": "e0337c", "belly": "ffc2d6", "face": "ff5a9a", "horn": "f7dc9a", "spine": "f7dc9a", "glove": "ffcc38", "cuff": "fff6dc", "shoe": "5a2a6e", "blush": "ff86ae"},
}
BASE = SAME | LOOKS["pink" if "--pink" in sys.argv else "green"]


def tone(hex_, k):
    v = [int(hex_[i:i + 2], 16) for i in (0, 2, 4)]
    v = [c + (255 - c) * (k - 1) if k > 1 else c * k for c in v]
    return "".join(f"{round(max(0, min(255, c))):02x}" for c in v)


SHADES = {n + t: tone(h, k) for n, h in BASE.items() for t, k in (("", 1), ("+", 1.28), ("-", .76))}
for n in ("ink", "eye", "white", "pure", "mark"):  # these do not change with the light
    SHADES[n + "+"] = SHADES[n + "-"] = SHADES[n]


def lit(name, d, c, tall):
    """The lowest quarter of a big part is a darker colour: a plain band, no dots."""
    span = tall[1] - tall[0]
    return name + "-" if span > 5 and c[2] - tall[0] < span * .2 else name


def ball(cx, cy, cz, rx, ry=None, rz=None, power=2.0):
    ry, rz = ry or rx, rz or rx
    r = range
    return {(x, y, z) for x in r(math.floor(cx - rx), math.ceil(cx + rx) + 1) for y in r(math.floor(cy - ry), math.ceil(cy + ry) + 1) for z in r(math.floor(cz - rz), math.ceil(cz + rz) + 1)
            if abs((x - cx) / rx) ** power + abs((y - cy) / ry) ** power + abs((z - cz) / rz) ** power <= 1}


box = lambda x0, x1, y0, y1, z0, z1: {(x, y, z) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1) for z in range(z0, z1 + 1)}
of = lambda cells, name: {c: name for c in cells}
front = lambda cells, x, z: max((c[1] for c in cells if c[0] == x and c[2] == z), default=None)


def body(rx=5.6, ry=4.6, top=9):
    """Pivot between the legs. The belly is pale, the belt is dark and has a coin as its buckle."""
    cells = of(ball(0, 0, 3.6, rx, ry, 5.0, 2.4), "skin")
    cells = {c: n for c, n in cells.items() if -1 <= c[2] <= top}
    for c in cells:
        if c[1] > 0 and abs(c[0]) <= 3 and 1 <= c[2] <= 7 and c[1] == front(cells, c[0], c[2]):
            cells[c] = "belly"
    return cells


def ear(s):
    """Pivot where it leaves the head. Long and soft, to the side: it shows from above."""
    cells = {}
    for k in range(-1, 8):
        tall = [2, 3, 3, 3, 2, 2, 1, 1, 0][k + 1]
        mid = k // 3
        cells |= of({(s * k, y, z) for y in (-1, 0, 1) for z in range(mid - tall // 2, mid + tall // 2 + 1)}, "ear")
        if tall > 1 and k > 0:
            cells |= of({(s * k, 1, z) for z in range(mid - tall // 2 + 1, mid + tall // 2)} or {(s * k, 1, mid)}, "belly")
    return cells


def head(horns=True, ears=True):
    """Pivot at the neck."""
    skull = ball(0, .3, 5, 8.3, 6.6, 5.9, 4.2)  # almost a box with round edges: a flat front for a clear face
    cells = of(skull, "skin")
    for c in skull:  # a grey face on the black head, or nobody could see his mouth
        if c[1] > 2 and (c[0] / 6.6) ** 4 + ((c[2] - 4.4) / 4.6) ** 4 <= 1 and c[1] == front(skull, c[0], c[2]):
            cells[c] = "face"
    for s in (-1, 1):
        if horns:  # two short thick nubs: his name
            for z, r in ((10, 2.3), (11, 2.2), (12, 2.0), (13, 1.5)):
                cells |= of({(x, y, z) for x in range(-8, 9) for y in range(-4, 5) if math.hypot(x - s * 4, y) <= r}, "horn")
        if ears:
            cells |= {(x + s * 8, y, z + 6): n for (x, y, z), n in ear(s).items()}
        y = front(skull, s * 6, 2)
        if y is not None:
            cells[(s * 6, y, 2)] = cells[(s * 5, front(skull, s * 5, 2), 2)] = "blush"
    for z in (2, 6):  # more nubs down the back of the head: he has a shape from behind too
        y = min(c[1] for c in skull if c[0] == 0 and c[2] == z)
        cells |= of({(x, y - d, z + e) for x in (-1, 0, 1) for d in (1, 2) for e in (-1, 0, 1) if d == 1 or (x == 0 and e < 1)}, "spine")
    return cells


EYES = {  # his left eye. The right one is the mirror picture, so that both look a little inward
    "Open": [" www ", "wwwww", "wwkkw", "wwkkw", "wwkkw", " www "],
    "Happy": ["     ", "  k  ", " kkk ", "kk kk", "k   k", "     "],
    "Scared": ["    kk", "  kkk ", "kkwwww", "wwwwww", "wwwkww", "wwwkww", " wwww "],  # worried brows, high in the middle
    "Fierce": ["kk   ", "wkkk ", "wwwkk", "wwkkw", "wwkkw", " www "],
}
MOUTHS = {
    "Grin": ["k     k", "kkkkkkk", " kwttk ", "  kkk  "],
    "Oh": ["  kkk  ", "  ktk  ", "  kkk  "],
    "Wobble": ["  kkkkk  ", " kwkwkwk ", "kwkwkwkwk", " kk   kk "],  # his teeth chatter
    "Grit": [" kkkkk ", " wkwkw ", " kkkkk "],
}
INKS = {"w": "white", "k": "ink", "t": "tongue", "T": "tongue", "v": "white"}


def flat(rows, mirror=False):
    """A thin picture that stands on the skin. Row 0 is the top. The middle of the picture is the pivot."""
    h, out = len(rows), {}
    for j, row in enumerate(rows):
        w = len(row)
        for i, c in enumerate(row):
            if c != " ":
                x = (i - w // 2) * (-1 if mirror else 1)
                out[(x, 0, h // 2 - j)] = INKS[c]
    return out


def arm(fist=3.7):
    """Pivot at the shoulder. The fist is as big as half of his head."""
    cells = of(ball(0, 0, -1.4, 1.7, 1.7, 2.6), "skin")
    cells |= of({(x, y, z) for x in range(-3, 4) for y in range(-3, 4) for z in (-4, -3) if math.hypot(x, y) <= 2.5}, "cuff")
    cells |= of(ball(0, .4, -7.4, fist, fist, fist, 2.6), "glove")
    return cells


def leg():
    """Pivot at the hip, 5 cells above the floor."""
    return of(box(-1, 1, -1, 1, -3, 0), "leg") | of(ball(0, .8, -3.4, 2.4, 3.3, 1.8, 3) - box(-9, 9, -9, 9, -9, -6), "shoe")


def star(points=4, long=8):
    """The flash of a punch: flat, seen by every camera."""
    return of({(x, y, z) for x in range(-long, long + 1) for z in range(-long, long + 1) for y in (0, 1) if max(abs(x), abs(z)) + 2.6 * min(abs(x), abs(z)) <= long}, "pure")


def coin(r=4.4, thick=1):
    """The coin of the HUD: a darker edge, a light face and a brown pickaxe. gold, rim and shine are the colours of the ore as the player sees it."""
    out = {}
    mark = {(0, k) for k in (-2, -1, 0, 1)} | {(-1, 2), (0, 2), (1, 2), (-2, 1), (2, 1)}
    for x in range(-6, 7):
        for z in range(-6, 7):
            d = math.hypot(x, z)
            if d <= r:
                for y in range(thick + 1):
                    out[(x, y, z)] = "rim" if d > r - 1.15 else "mark" if (x, z) in mark and r > 4 else "shine" if z - x > 3 else "gold"
    return out


def tail():
    """Pivot at the back of the hips. It goes back and up, so that its coin stands free behind him."""
    out, y, z = {}, 0.0, 0.0
    for k in range(13):
        a = math.radians(-8 + k * 8.5)
        out |= of(ball(0, round(y), round(z), 1.2 if k < 5 else .8), "skin")
        y, z = y - math.cos(a), z + math.sin(a)
    return out, (0, round(y), round(z))


def worn(picture, x0, z0, skull):
    """Lays a flat picture on the round front of the head. A step in the skin gets a cell of the same colour, so there is no gap."""
    out = {}
    for (x, _, z), n in picture.items():
        y = front(skull, x + x0, z + z0)
        side = [front(skull, x + x0 + e, z + z0) for e in (-1, 1)]
        y = 1 if y is None else y
        for k in range(min([y, *[v for v in side if v is not None]]) + 1, y + 2):
            out[(x + x0, k, z + z0)] = n
    return out


def ideas():
    """Three complete silhouettes in one pose, for the choice before the detail."""
    def join(*parts):
        out = {}
        for cells, (x, y, z) in parts:
            out |= {(a + x, b + y, c + z): n for (a, b, c), n in cells.items()}
        return out
    flip = lambda cells: {(-x, y, z): n for (x, y, z), n in cells.items()}
    tail_, tip = tail()
    face = [(flat(EYES["Open"]), (-4, 7, 17)), (flat(EYES["Open"], True), (4, 7, 17)), (flat(MOUTHS["Grin"]), (0, 7, 13))]
    legs = [(leg(), (3, 0, 5)), (leg(), (-3, 0, 5))]
    fists = join((body(), (0, 0, 4)), (head(), (0, 0, 11)), (arm(), (7, 1, 12)), (flip(arm()), (-7, 1, 12)), (tail_, (0, -4, 5)), (coin(3.6, 1), (tip[0], tip[1] - 4, tip[2] + 7)), *legs, *face)
    sack = of(ball(0, -9, 15, 8, 6.5, 8.5, 2.3), "sack") | of(ball(0, -9, 24, 3, 2.6, 1.6), "rope") | of(ball(0, -9, 26, 4, 3, 1.5), "sack") | of(ball(2, -8, 28, 2, 1, 2), "gold")
    carrier = join((body(), (0, 0, 4)), (head(ears=False), (0, 0, 11)), (arm(2.4), (6, 1, 11)), (flip(arm(2.4)), (-6, 1, 11)), (sack, (0, 0, 0)), *legs, *face)
    wings = {}
    for s in (-1, 1):
        for k in range(12):
            low = 15 - (k % 4 != 0) * 0 - [2, 5, 6, 3, 5, 6, 3, 5, 5, 2, 2, 0][k]
            wings |= of({(s * (5 + k), -5, z + 3) for z in range(low, 16 + min(k, 11 - k) // 2 + 1)}, "wing")
    slim = {(x, y, z): n for (x, y, z), n in body(4.4, 3.8).items()}
    flyer = join((slim, (0, 0, 7)), (head(), (0, 0, 14)), (arm(2.4), (5, 1, 14)), (flip(arm(2.4)), (-5, 1, 14)), (wings, (0, 0, 0)), (tail_, (0, -3, 7)), *[(c, (x, y, z + 3)) for c, (x, y, z) in face])
    return {"Fists": fists, "Sack": carrier, "Wings": flyer}
