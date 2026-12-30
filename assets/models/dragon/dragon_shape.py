"""The dragon as cells of 8 cm. Blender space: Z up, the face looks toward +Y, +X is his right hand. Colours are vertex colours: no texture."""
import math
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent.parent / "nubby")]
from nubby_shape import ball, box, front, of, tone  # noqa: E402  (small helpers for cells)

# A cool body on the warm ground of Mars, and warm wings. The belly lights up before fire.
BASE = {"skin": "2b8fa8", "back": "1f6a8c", "belly": "ffe3a6", "plate": "f2c274", "wing": "ffc53d", "bone": "1f6a8c", "horn": "fff0cf", "spike": "ff6b4a", "claw": "fff0cf", "ink": "1c1433", "white": "ffffff", "lid": "7fd3dc",
        "eye": "ffffff", "iris": "ff9d1e", "tongue": "ff7a8a", "mouth": "7a1f3c", "shade": "ffd6c4", "pure": "ffffff"}
SHADES = {n + t: tone(h, k) for n, h in BASE.items() for t, k in (("", 1), ("+", 1.25), ("-", .8))}
for n in ("ink", "eye", "white", "pure", "shade", "mouth"):
    SHADES[n + "+"] = SHADES[n + "-"] = SHADES[n]


def lit(name, d, c, tall):
    span = tall[1] - tall[0]
    if name == "skin" and (c[0] * 7 + c[1] * 13 + c[2] * 5) % 23 == 0:
        return "skin-"  # a few darker scales
    return name + "-" if span > 7 and c[2] - tall[0] < span * .16 else name


def shift(cells, x=0, y=0, z=0):
    return {(a + x, b + y, c + z): n for (a, b, c), n in cells.items()}


mirror = lambda cells: {(-x, y, z): n for (x, y, z), n in cells.items()}


def paint_front(cells, name, test):
    """Colours the cells that look forward, where test(x, z) is true."""
    for x, z in {(c[0], c[2]) for c in cells}:
        if test(x, z):
            cells[(x, front(cells, x, z), z)] = name if z % 3 else "plate"
    return cells


def chain(points, name):
    """Balls along a line: [(x, y, z, r), ...] with steps in between."""
    out = {}
    for (x0, y0, z0, r0), (x1, y1, z1, r1) in zip(points, points[1:]):
        n = max(1, round(math.dist((x0, y0, z0), (x1, y1, z1))))
        for k in range(n + 1):
            f = k / n
            p = [round(a + (b - a) * f) for a, b in zip((x0, y0, z0), (x1, y1, z1))]
            out |= of(ball(*p, max(.6, r0 + (r1 - r0) * f)), name)
    return out


def spikes(cells, places, name="spike"):
    """Triangles on the back, one cell thick at the tip."""
    for y, z, h, dy, dz in places:
        for k in range(h):
            w = max(0, (h - k) // 2)
            cells |= of({(x, round(y + dy * k) + e, round(z + dz * k)) for x in range(-min(1, w), min(1, w) + 1) for e in range(-w, w + 1)}, name)
    return cells


# ---- the chosen dragon, part by part, each round its own pivot ----
def body():
    """The belly is a part of its own: it lights up before fire."""
    cells = of(ball(0, 0, 6, 8.8, 7.8, 9.4, 2.3) | ball(0, 1, 13, 7.2, 6.2, 6.4, 2.2), "skin")
    return spikes(cells, [(-7, 7, 4, -.8, .25), (-6, 13, 4, -.7, .5)])


def belly():
    cells = body()
    test = lambda x, z: abs(x) <= 5.4 - max(0, z - 11) * .35 - max(0, 1 - z) * .8 and -1 <= z <= 18
    return {(x, y, z): "belly" if z % 3 else "plate" for x, z in {(c[0], c[2]) for c in cells} if test(x, z) for y in (front(cells, x, z) + 1,)}


def neck():
    return spikes(chain([(0, 0, 0, 5.2), (0, 2, 5, 4.6), (0, 3, 8, 4.2)], "skin"), [(-4, 3, 3, -.8, .4)])


def throat():
    cells = neck()
    return {(x, y, z): "belly" if z % 3 else "plate" for x, z in {(c[0], c[2]) for c in cells} if abs(x) <= 3 and z > -3 for y in (front(cells, x, z) + 1,)}


def head():
    cells = of(ball(0, 1, 4, 6.6, 5.8, 5.0, 3.2) | ball(0, 8.4, 1.8, 5.4, 6.4, 3.1, 3.0), "skin")
    for s in (-1, 1):
        cells |= of(ball(s * 3, 13, 4.4, 1.7, 1.7, 1.2), "skin")  # nostrils stand up: a friendly snout
        cells[(s * 3, 15, 4)] = "ink"
        cells |= shift(chain([(s * 4, -1, 8, 2.1), (s * 6, -4, 11, 1.7), (s * 7, -8, 13, 1.2), (s * 6, -11, 15, .7)], "horn"))
        cells |= of(box(min(s * 6, s * 9), max(s * 6, s * 9), -3, -1, 1, 3) | box(min(s * 9, s * 11), max(s * 9, s * 11), -4, -3, 2, 3), "wing")  # cheek fins
        cells |= of(box(min(s * 4, s * 5), max(s * 4, s * 5), 11, 12, -2, -1) | {(s * 4, 11, -3)}, "horn")  # one small fang on each side
    return spikes(cells, [(0, 8, 4, -.5, .8), (-4, 7, 4, -.8, .5)])


def jaw():
    """Pivot at the joint of the jaw, under the skull."""
    cells = of({c for c in ball(0, 5, -1, 4.8, 7.4, 2.4, 3.0) if c[2] <= 0}, "skin")
    for c in list(cells):
        if c[2] == 0:
            cells[c] = "tongue" if abs(c[0]) <= 2 and c[1] > 2 else "mouth"
        elif c[2] < -1:
            cells[c] = "belly"
    return cells


def arm(s=1):
    cells = chain([(0, 0, 0, 2.3), (s * 2, 1, -4, 2.0), (s * 2, 4, -6, 1.8)], "skin")
    for k in (-1, 0, 1):
        cells |= of({(s * 2 + k * 2, 6, -6), (s * 2 + k * 2, 7, -7)}, "claw")
    return cells


def leg():
    """Pivot at the hip, 8 cells over the floor."""
    cells = of(ball(0, 0, -1, 4.2, 4.8, 5.0) | ball(0, 2.4, -6, 3.8, 5.0, 2.4, 3) - box(-9, 9, -9, 9, -12, -9), "skin")
    for k in (-1, 0, 1):
        cells |= of(box(k * 3 - (k < 0), k * 3 + (k > 0), 6, 8, -8, -7), "claw")
    return cells


def wing_in(s=1):
    """The arm of the wing with its sail. x goes out, z goes up."""
    cells = {}
    for x in range(0, 17):
        top, low = round(x * .7), round(-5 + 3 * abs(math.sin(x / 8 * math.pi)) - x * .12)
        cells |= of({(x, 0, z) for z in range(low, top + 1)}, "wing")
    return side(s, cells | chain([(0, 0, 0, 1.8), (16, 0, 11, 1.3)], "bone"))


def side(s, cells):
    return cells if s > 0 else mirror(cells)


def wing_out(s=1):
    """Pivot at the wrist. The finger bones go out and down, the sail hangs between them in curves."""
    cells, tips = {}, [(0, -18), (7, -16), (14, -10), (19, -1)]
    for x in range(0, 20):
        top = round(-x * .06)
        for (x0, z0), (x1, z1) in zip(tips, tips[1:]):
            if x0 <= x <= x1:
                f = (x - x0) / (x1 - x0)
                low = round(z0 + (z1 - z0) * f + 3.4 * math.sin(f * math.pi))
        cells |= of({(x, 0, z) for z in range(low, top + 1)}, "wing")
    for x, z in tips:
        cells |= chain([(0, 0, 0, 1.1), (x, 0, z, .6)], "bone")
    return side(s, cells | chain([(0, 1, 1, 1.2), (0, 2, 5, .7)], "claw"))


TAIL = [(4.6, 9), (3.7, 9), (2.8, 8), (2.0, 7)]  # radius and length of each piece. It goes back, along -y


def tail(k):
    r, long = TAIL[k]
    r1 = TAIL[k + 1][0] if k < 3 else 1.3
    cells = chain([(0, 0, 0, r), (0, -long, 0, r1)], "skin")
    for c in list(cells):
        if c[2] <= -r * .5:
            cells[c] = "belly"
    spikes(cells, [(-long * .5, round(r) - 1, 4 if k < 2 else 3, -.6, .8)])
    if k == 3:  # the arrow at the end
        for d in range(11):
            w = 4 + d if d < 4 else 11 - d
            cells |= of({(x, -long - d, z) for x in range(-w, w + 1) for z in (0, 1)}, "wing")
    return cells


EYES = {  # his left eye. The right one is the mirror picture. o: the gold of the eye, l: the lid
    "Proud": ["kkl  ", "wkkkl", "wwokk", "wwokw", "wwokw", " www "], "Open": [" www ", "wwwww", "wwokw", "wwokw", "wwokw", " www "], "Shut": [" lll ", "lllll", "lllll", "klllk", "lkkkl", " lll "],
    "Dizzy": ["kwwwk", "wkwkw", "wwkww", "wkwkw", "kwwwk"], "Wide": [" www ", "wwwww", "wwkww", "wwkww", "wwwww", " www "], "Happy": [" lll ", "lkkkl", "kklkk", "klllk", "lllll", " lll "],
}
INKS = {"w": "eye", "k": "ink", "o": "iris", "l": "lid"}


def eye(rows, s):
    out = {}
    for j, row in enumerate(rows):
        for i, c in enumerate(row):
            if c != " ":
                out[((i - 2) * s, 0, 2 - j)] = INKS[c]
    return out


def eyes(name):
    """Both eyes on the front of the skull, one cell before the skin."""
    skull, out = {c: 1 for c in head() if c[1] < 8}, {}
    for s in (-1, 1):
        for (a, _, c), n in eye(EYES[name], -s).items():
            x, z = a + s * 4, c + 7
            y = max(front(skull, x, z) or 0, front(skull, s * 4, z) - 1)
            out |= {(x, y + d, z): n for d in (0, 1)}
    return out


# ---- effects ----
def blob():
    cells = of(ball(0, 0, 0, 2.6, 2.6, 2.6, 2.4), "shade")
    return {c: "pure" if c[2] > -1 else n for c, n in cells.items()}


def puff():
    return of(ball(0, 0, 0, 2.4) | ball(2, 1, 1, 1.8) | ball(-2, 0, 1, 1.6) | ball(0, -1, 2, 1.8), "pure")


def heart():
    rows = [" ## ## ", "#######", "#######", " ##### ", "  ###  ", "   #   "]
    return of({(i - 3, y, 3 - j) for j, r in enumerate(rows) for i, c in enumerate(r) if c == "#" for y in (0, 1)}, "pure")


def star(long=6):
    return of({(x, y, z) for x in range(-long, long + 1) for z in range(-long, long + 1) for y in (0, 1) if max(abs(x), abs(z)) + 2.2 * min(abs(x), abs(z)) <= long}, "pure")


def stone():
    return of(ball(0, 0, 0, 1.8, 1.5, 1.3), "pure")


# ---- a small piece of Mars, in cells of 1/8 m ----
MARS = {"rust": "b9583a", "rust2": "c26041", "rust3": "ae5136", "sand": "d9845a", "rock": "8a3d38", "rock2": "a5503f", "rockd": "5e2a35", "crust": "4a2436", "lava": "ff6a1a", "lava2": "ffa62b", "lava3": "ffe066",
        "mix": "7a45ad", "mix2": "8f58c4", "mix3": "5c2f8c", "ember": "ff8a3c", "ice": "a9e8ff", "ice2": "6cc6f2", "ice3": "e9fbff", "water": "3f9fe8", "water2": "7fd0ff"}
SHADES |= {n + t: tone(h, k) for n, h in MARS.items() for t, k in (("", 1), ("+", 1.2), ("-", .8))}


def noise(x, y, k, seed=0, wrap=None):
    """Smooth numbers from 0 to 1 on a grid of k cells. wrap: the picture meets itself at the edge."""
    def h(i, j):
        if wrap:
            i, j = i % wrap, j % wrap
        n = (i * 374761393 + j * 668265263 + seed * 1442695041) & 0xffffffff
        n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
        return ((n ^ (n >> 16)) & 0xffff) / 65535
    i, j = math.floor(x / k), math.floor(y / k)
    u, v = x / k - i, y / k - j
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v


def floor(seed):
    """2 m by 2 m. The top is flat at 0, so feet and the marks on the floor lie on it and nothing shows where two floors meet."""
    out = {}
    for x in range(-8, 8):
        for y in range(-8, 8):
            edge = min(x + 8, 7 - x, y + 8, 7 - y)
            n = (noise(x + 8, y + 8, 5, seed) - .5) * min(1, edge / 3)
            out[(x, y, 0)] = "rust2" if n > .16 else "rust3" if n < -.2 else "rust"
    for k in range(seed % 3):  # a few pale stones
        a, b = round(12 * noise(k * 9 + 1, seed, 1, 4)) - 6, round(12 * noise(k * 5 + 2, seed, 1, 6)) - 6
        out |= {(a, b, 0): "sand", (a + 1, b, 0): "sand"}
    return out


def crater():
    """A low ring of 3 m. The heroes step over it: no more than 12 cm."""
    out = {}
    for x in range(-12, 13):
        for y in range(-12, 13):
            r = math.hypot(x, y) + 1.2 * noise(x + 40, y + 40, 4, 5)
            if r < 9:
                out[(x, y, 0)] = "rust3" if r < 7 else "rust"
            elif r < 11.4:
                out[(x, y, 1)] = "sand" if (x + y) % 5 else "rust2"
    return out


def rock(rx, ry, tall, seed):
    out = {}
    for x in range(-rx - 1, rx + 2):
        for y in range(-ry - 1, ry + 2):
            for z in range(0, tall + 1):
                f = z / tall
                shelf = 1 - .22 * math.floor(f * 3.2) + (.1 if (z // 3) % 2 else 0)  # layers, like in the pictures of Mars
                if (x / rx) ** 2 + (y / ry) ** 2 <= (shelf * (.78 + .4 * noise(x + 50, y + 50, 4, seed))) ** 2:
                    out[(x, y, z)] = ("rock", "rock2", "sand", "rock")[z // 3 % 4]
    return out


def rim():
    """The edge of a pool: dark stones round a flat hole. The surface of the pool is a part of its own."""
    out = {}
    for x in range(-24, 25):
        for y in range(-24, 25):
            r = math.hypot(x, y) + 1.6 * noise(x + 60, y + 60, 5, 8)
            high = round(1 + 2.2 * noise(x + 90, y + 90, 4, 3))
            if 18.6 <= r < 22.4:
                out |= of(box(x, x, y, y, 0, high), "crust" if r < 20.4 else "rockd")
    return out


def surface(names, seed, r=19.4):
    a, b, c = names
    out = {}
    for x in range(-20, 21):
        for y in range(-20, 21):
            if math.hypot(x, y) <= r:
                n = noise(x + 70, y + 70, 5, seed)
                line = abs(noise(x + 20, y + 30, 6, seed + 1) - .5)
                out[(x, y, 0)] = c if line < .035 else b if n > .62 else a
    return out


def mixture():
    out = surface(("mix", "mix2", "mix3"), 4)
    for x, y in ((-9, 4), (6, -11), (12, 6), (-3, -8), (2, 13), (-13, -7)):  # the last sparks of the lava
        out |= {(x + a, y + b, 0): "ember" for a in (0, 1) for b in (0, 1)}
    return out


def spring():
    """Ice of Mars: a cluster of crystals with a small basin before it."""
    out = {}
    for x, y, r, tall, dx, dy in ((0, 0, 3.2, 17, 0, 0), (-4, 1, 2.4, 11, -.25, 0), (4, 1, 2.6, 13, .22, 0), (1, 4, 2.2, 8, 0, .2), (-2, -3, 1.8, 7, -.1, -.2)):
        for z in range(tall + 1):
            w = r if z < tall - r * 1.6 else r * (tall - z) / (r * 1.6)
            out |= of({(a, b, z) for a, b, _ in ball(round(x + dx * z), round(y + dy * z), 0, max(.6, w), power=1.3)}, "ice3" if z > tall - 3 else "ice" if (z + x) % 5 else "ice2")
    for x in range(-9, 10):
        for y in range(2, 15):
            d = math.hypot(x, (y - 8) * 1.3)
            if 7 <= d < 8.8:
                out |= of(box(x, x, y, y, 0, 1), "ice2" if (x + y) % 3 else "ice")
    return out


def water():
    return {(x, y, 0): "water2" if noise(x + 30, y + 30, 3, 2) > .62 else "water" for x in range(-8, 9) for y in range(2, 15) if math.hypot(x, (y - 8) * 1.3) < 7.2}
