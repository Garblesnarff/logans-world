"""The ice boss as cells of 8 cm. Blender space: Z up, the face looks toward +Y, +X is the right hand. Colours are vertex colours: no texture."""
import math
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent.parent / "nubby")]
from nubby_shape import ball, box, front, of, tone  # noqa: E402  (small helpers for cells)

# Four tones of ice, from light to deep, so that each crystal has sides. Snow for the soft parts. One warm colour: the scarf and the mittens.
BASE = {"ice": "eefaff", "ice2": "bfe8ff", "ice3": "86c8fb", "ice4": "4f8cec", "deep": "3350b8", "snow": "ffffff", "snow2": "dbe6fb", "wool": "f0356f", "wool2": "ffd9e6", "steel": "e6ecf8", "steel2": "7f8fc4",
        "ink": "1b1550", "eye": "ffffff", "iris": "6a3df0", "lid": "9fd6fb", "cheek": "ff9dbd", "tongue": "ff6f8f", "pure": "ffffff", "shade": "cfe2ff"}
SHADES = {n + t: tone(h, k) for n, h in BASE.items() for t, k in (("", 1), ("+", 1.2), ("-", .82))}
for n in ("ink", "eye", "pure", "shade", "iris"):
    SHADES[n + "+"] = SHADES[n + "-"] = SHADES[n]
SIDES = ("ice", "ice2", "ice3", "ice4", "ice3", "ice2")  # round a crystal: the light comes from his left front


def lit(name, d, c, tall):
    span = tall[1] - tall[0]
    return name + "-" if span > 7 and c[2] - tall[0] < span * .14 and not name.startswith("ice") else name


def shift(cells, x=0, y=0, z=0):
    return {(a + x, b + y, c + z): n for (a, b, c), n in cells.items()}


mirror = lambda cells: {(-x, y, z): n for (x, y, z), n in cells.items()}


def facet(x, y, turn=0.0, tones=SIDES):
    return tones[int(((math.atan2(x, y) + turn) / math.tau % 1) * len(tones)) % len(tones)]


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


def shard(a, b, r, turn=.6):
    """A crystal from a to b: thick, then a sharp point. Its sides have different tones, its tip is white."""
    d = [q - p for p, q in zip(a, b)]
    long = math.sqrt(sum(v * v for v in d)) or 1
    d = [v / long for v in d]
    u = (1, 0, 0) if abs(d[0]) < .8 else (0, 1, 0)  # two directions across it
    k = sum(p * q for p, q in zip(u, d))
    u = [p - k * q for p, q in zip(u, d)]
    n = math.sqrt(sum(v * v for v in u))
    u = [v / n for v in u]
    w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]
    out, m = {}, math.ceil(r) + 1
    lo, hi = [math.floor(min(p, q)) - m for p, q in zip(a, b)], [math.ceil(max(p, q)) + m for p, q in zip(a, b)]
    for x in range(lo[0], hi[0] + 1):
        for y in range(lo[1], hi[1] + 1):
            for z in range(lo[2], hi[2] + 1):
                p = (x - a[0], y - a[1], z - a[2])
                t, i, j = (sum(q * e for q, e in zip(p, v)) for v in (d, u, w))
                f = t / long
                wide = r if f < .45 else r * (1 - f) / .55
                if -.5 <= t <= long and max(abs(i), abs(j), (abs(i) + abs(j)) * .74) <= max(.5, wide):
                    out[(x, y, z)] = "ice" if f > .86 else facet(i, j, turn)
    return out


# ---- the chosen one: a spinning top on one skate ----
def blade():
    """Pivot on the floor, under the middle. A long blade along the way it glides: only the blade touches the ice."""
    cells = {}
    for y in range(-6, 8):
        low = 0 if -4 <= y <= 4 else 1 if y in (-5, 5) else 2
        cells |= of(box(0, 0, y, y, low, 2), "steel")
    for c in list(cells):
        if c[2] == 2:
            cells[c] = "steel2"
    return cells | of(box(-1, 1, -3, 3, 3, 4), "steel2") | of(box(0, 0, 7, 8, 3, 4), "steel")


def cone():
    """The body of the top: a point below, a wide shoulder above, then a thin waist. Pivot at its lower end."""
    out = {}
    for z in range(0, 14):
        r = 1.8 + 5.6 * (z / 10) ** 1.3 if z <= 10 else 7.4 - 1.4 * (z - 10)
        for x in range(-8, 9):
            for y in range(-8, 9):
                if max(abs(x), abs(y), (abs(x) + abs(y)) * .73) <= r:
                    out[(x, y, z)] = facet(x, y, .4, ("ice2", "ice3", "ice4", "deep", "ice4", "ice3", "ice4", "ice3"))
    return out


def skirt():
    """A wide ring of icicles, long and short. It turns on its own, like the edge of a top. Pivot in its middle."""
    out = of({c for c in ball(0, 0, 0, 8.6, 8.6, 1.9) if math.hypot(c[0], c[1]) > 4}, "snow")
    for k in range(12):
        a, long = math.tau * k / 12, (20.5, 15)[k % 2]
        out |= shard((6.5 * math.sin(a), 6.5 * math.cos(a), 0), (long * math.sin(a), long * math.cos(a), (-2.6, -3.6)[k % 2]), (3.0, 2.2)[k % 2], a)
    return out


def chest():
    """Clear ice, narrow below and wide at the shoulders: only the face is snow, so that it is no snowman. Pivot at the waist."""
    return {c: facet(c[0], c[1], .4, ("ice2", "ice3", "ice4", "ice3", "ice4", "ice3")) for c in ball(0, 0, 6, 5.4, 4.6, 4.2, 2.4) | ball(0, 0, 1.5, 3.4, 3.2, 3.4, 2.4)}


def scarf():
    cells = {}
    for c in ball(0, 0, 0, 5.8, 5.2, 1.8, 2.6):
        if math.hypot(c[0], c[1] * 1.1) > 3:
            cells[c] = "wool2" if int((math.atan2(c[0], c[1]) + 9) * 2.2) % 4 == 0 else "wool"
    return cells


def tail(k):
    """Three pieces of the long end of the scarf. It goes back, along -y."""
    wide, long = ((2, 7), (3, 7), (3, 7))[k]
    cells = {}
    for y in range(0, long + 1):
        cells |= of(box(-wide, wide, -y, -y, 0, 1), "wool2" if (y + k * 2) % 5 > 2 and k else "wool")
    if k == 2:
        for x in (-3, -1, 1, 3):
            cells |= of(box(x, x, -long - 2, -long - 1, 0, 1), "wool")
    return cells


def skull():
    return ball(0, 0, 5.4, 6.8, 5.8, 5.6, 3.0)


def head():
    """A face of snow in a hood of ice. Pivot at the neck."""
    cells = {}
    for c in skull():
        x, y, z = c
        face = y >= 1 and abs(x) <= 6 and 0 <= z <= 9
        cells[c] = "snow" if face else facet(x, y, .2, ("ice2", "ice3", "ice4", "ice3", "ice4", "ice3"))
    for s in (-1, 1):  # round cheeks
        y = front(cells, s * 5, 2) or 3
        cells |= of(box(min(s * 4, s * 5), max(s * 4, s * 5), y, y + 1, 1, 2), "cheek")
    return cells


CROWN = ((0, 1, 0, 2, 13, 2.9), (-5, 1, -8, 2, 10, 2.5), (5, 1, 8.5, 2, 9, 2.5), (-7, -2, -14, -3, 6, 2.3), (7, -2, 14.5, -3, 7, 2.3), (-3, -5, -5, -10, 10, 2.5), (4, -5, 6, -10, 8, 2.5))


def crown():
    """A band of ice with seven crystals. It is wider than the head, so it can slip down over the eyes. Pivot in the band, on the top of the skull."""
    out = {}
    for x, y, tx, ty, z, r in CROWN:
        out |= shard((x, y, -1), (tx, ty, z), r, x * .3)
    return out | {c: facet(c[0], c[1], .3, ("ice", "ice2", "ice3")) for c in ball(0, 0, 0, 8.2, 7.2, 1.7, 2.6) if c[2] >= -1}


def arm(s=1):
    """A thin arm of ice. Pivot at the shoulder. It hangs down."""
    cells = shard((0, 0, 1), (0, 0, -20), 1.8, .9)
    return {c: n for c, n in cells.items() if c[2] >= -9} | of(ball(0, 0, 0, 2.2), "snow")


def mitten(s=1):
    """Pivot at the wrist."""
    cells = of(ball(0, 0, -3.4, 3.9, 3.4, 4.0, 2.6), "wool") | of(ball(-s * 2, 3, -2, 1.7), "wool") | of(ball(0, 0, 0, 3.2, 3.0, 1.4), "snow")
    return cells


FACES = {  # its left eye (the right one is the mirror), 4 or 5 wide. Then the mouth. k: ink, w: white, o: iris, l: lid, p: tongue, q: light tongue
    "Proud": (["kk  ", "llkk", "llll", "wokw", "wokw", " ww "], ["k    ", "kk  k", " kkk "]),
    "Open": ([" ww ", "wwww", "wokw", "wokw", "wokw", " ww "], ["k   k", "kkkkk", " ppp "]),
    "Shut": (["    ", "    ", "    ", "k  k", "kkkk", "    "], ["     ", " kkk ", "     "]),
    "Dizzy": ([" ooo ", "owwwo", "wwowo", "wowwo", "woooo", "     "], ["kkkkk", "kkkkk", "kqqqk", " qqq "]),  # spirals, and the tongue hangs out: no X eyes, no teeth, or it is a skull
    "Wide": ([" kkk ", "kwwwk", "kwwwk", "kwkwk", "kwwwk", " kkk "], [" kkk ", " kpk ", " kkk "]),
    "Happy": (["    ", " kk ", "kkkk", "k  k", "k  k", "    "], ["kkkkk", "kpppk", " kkk "]),
    "Under": (["    "] * 6, ["kkkkk", "kpppk", " kkk "]),  # the crown is over its eyes, and it laughs
    "Puff": (["kk  ", "kkkk", " lkk", "wokw", "wokw", " ww "], ["ppkpp", "ppkpp", "     "]),
}
INKS = {"k": "ink", "w": "eye", "o": "iris", "l": "lid", "p": "tongue", "q": "cheek"}


def face(name):
    eye, mouth = FACES[name]
    cells, out = {c: 1 for c in head()}, {}

    def put(x, z, c):
        y = front(cells, x, z)
        if c != " " and y is not None and y > 0:
            out[(x, max(y, 4) + 1, z)] = INKS[c]
    for s in (-1, 1):  # three free columns between the eyes: x 2 to 5, or 2 to 6
        for j, row in enumerate(eye):
            for i, c in enumerate(row):
                put(s * (1 + len(row) - i), 9 - j, c)
    for j, row in enumerate(mouth):
        for i, c in enumerate(row):
            put(i - 2, len(mouth) - 1 - j, c)
    return out


# ---- the two others, only for the comparison ----
def sledge():
    """Idea 2: a long low beast that lies on its belly and slides. Tusks of ice in front."""
    out = of(ball(0, -6, 7, 11, 21, 7.5, 2.6), "snow")
    out = {c: (facet(c[0], c[2], 0) if c[2] > 9 else n) for c, n in out.items() if c[2] >= 0}
    for k in range(6):
        out |= shard((0, 6 - 6 * k, 12), ((-3, 3)[k % 2], 1 - 7 * k, 22 - 1.4 * abs(k - 2)), 2.8, k)
    out |= of(ball(0, 15, 9, 9, 8, 7.5, 2.6), "snow2") | of(ball(0, 22, 6, 6, 3, 3.2), "snow")
    for s in (-1, 1):
        out |= shard((s * 4, 22, 6), (s * 7, 29, -1), 2.0) | of(ball(s * 13, 6, 2, 5, 3, 2), "ice3") | of(box(min(s * 4, s * 6), max(s * 4, s * 6), 21, 23, 11, 13), "ink") | of(ball(s * 5, -28, 3, 4, 5, 2), "ice3")
    return {c: n for c, n in out.items() if c[2] >= 0}


def giant():
    """Idea 3: a wide giant of ice blocks that walks on its fists."""
    out = {}

    def block(x0, x1, y0, y1, z0, z1, t):
        for c in box(x0, x1, y0, y1, z0, z1):
            out[c] = facet(c[0] - (x0 + x1) / 2, c[1] - (y0 + y1) / 2, t, ("ice2", "ice3", "ice4", "ice3"))
    block(-13, 13, -7, 6, 20, 36, .6)
    block(-8, 8, -5, 5, 11, 19, .2)
    for s in (-1, 1):
        block(min(s * 3, s * 9), max(s * 3, s * 9), -4, 4, 0, 10, .4)
        block(min(s * 15, s * 21), max(s * 15, s * 21), -4, 4, 13, 33, .9)
        block(min(s * 13, s * 23), max(s * 13, s * 23), -4, 8, 0, 12, .3)
        out |= shard((s * 16, 0, 33), (s * 20, -2, 44), 3.4)
        out |= of(box(min(s * 2, s * 4), max(s * 2, s * 4), 13, 14, 33, 35), "ink")
    block(-6, 6, 4, 12, 30, 38, .1)
    return out | of(box(-13, 13, -7, 5, 37, 38), "snow")


# ---- what flies, in cells of 8 cm ----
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


def flake():
    """A snowflake with six arms, flat side to the camera."""
    out = set()
    for k in range(6):
        a = math.tau * k / 6
        for r in range(0, 6):
            out.add((round(r * math.sin(a)), 0, round(r * math.cos(a))))
        for s in (-1, 1):
            for r in (1, 2):
                out.add((round(3 * math.sin(a) + r * math.sin(a + s)), 0, round(3 * math.cos(a) + r * math.cos(a + s))))
    return of(out, "pure")


def crystal():
    """Points up and down. The big one over its head, and the splinters."""
    return shard((0, 0, 0), (0, 0, 7), 2.6) | {(x, y, -z): n for (x, y, z), n in shard((0, 0, 0), (0, 0, 5), 2.6).items()}


# ---- a small piece of frozen ground, in cells of 1/8 m ----
LAND = {"slate": "4a55a4", "slate2": "5561b2", "slate3": "404a94", "frost": "6678c8", "block": "5a7fd8", "block2": "86b2f4", "block3": "c9e8ff", "stone": "343a7c", "stoned": "252a5e", "lava": "ff6a1a", "lava2": "ffa62b", "lava3": "ffe066",
        "mix": "7a45ad", "mix2": "8f58c4", "mix3": "5c2f8c", "ember": "ff8a3c", "water": "2f8fe0", "water2": "7fd0ff", "glow": "b3502e"}
SHADES |= {n + t: tone(h, k) for n, h in LAND.items() for t, k in (("", 1), ("+", 1.2), ("-", .8))}
CRACK = (20.5, 10.5)  # half the length and half the width of the lava, in cells


def noise(x, y, k, seed=0, wrap=None):
    """Smooth numbers from 0 to 1 on a grid of k cells."""
    def h(i, j):
        n = (i * 374761393 + j * 668265263 + seed * 1442695041) & 0xffffffff
        n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
        return ((n ^ (n >> 16)) & 0xffff) / 65535
    i, j = math.floor(x / k), math.floor(y / k)
    u, v = x / k - i, y / k - j
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v


def floor(seed):
    """2 m by 2 m, flat at 0: big old flagstones with frost in the joints."""
    out = {}
    for x in range(-8, 8):
        for y in range(-8, 8):
            split = (x + 8) // 8 if seed % 2 else (y + 8) // 8
            joint = (y + 8 + 4 * split * (seed % 3 > 0)) % 8 == 0 if seed % 2 else (x + 8 + 4 * split * (seed % 3 > 0)) % 8 == 0
            joint = joint or ((x + 8) % 8 == 0 if seed % 2 else (y + 8) % 8 == 0)
            n = noise(x + 8, y + 8, 4, seed)
            out[(x, y, 0)] = ("slate3" if n < .8 else "frost") if joint else "slate2" if n > .62 else "slate"
    return out


def blocks(big):
    """Blocks of clear ice, cut and stacked."""
    out = {}

    def one(x0, x1, y0, y1, z0, z1):
        for c in box(x0, x1, y0, y1, z0, z1):
            line = sum(v in e for v, e in zip(c, ((x0, x1), (y0, y1), (z0, z1)))) >= 2
            out[c] = "block3" if line or (c[0] + c[2]) % 11 == 0 else "block2" if c[2] > z1 - 2 else "block"
    one(-5, 4, -5, 4, 0, 8)
    if big:
        one(5, 13, -3, 6, 0, 7)
        one(-1, 8, -4, 4, 9, 17)
    return out


def spire():
    out = {}
    for x, y, tx, ty, z, r in ((0, 0, 2, 1, 34, 5), (-6, 1, -11, 2, 21, 3.6), (6, 0, 12, -1, 25, 3.8), (1, 5, 3, 11, 16, 3.2), (-2, -5, -5, -10, 13, 3)):
        out |= shard((x, y, -1), (tx, ty, z), r, x * .4)
    dark = {"ice": "block", "ice2": "slate2", "ice3": "slate", "ice4": "slate3"}  # old, dark ice: the boss must be the only bright one
    return {c: dark[n] for c, n in out.items() if c[2] >= 0}


def crack_far(x, y, grow=0):
    """1 on the edge of the crack. Long along x, with a wild edge."""
    return math.hypot(x / (CRACK[0] + grow), y / (CRACK[1] + grow))


def rim():
    out = {}
    for x in range(-27, 28):
        for y in range(-17, 18):
            n = noise(x + 60, y + 60, 4, 8)
            if crack_far(x, y, -1) >= 1 and crack_far(x, y, 2.6 + 2.2 * n) < 1:
                out |= of(box(x, x, y, y, 0, round(.6 + 1.9 * noise(x + 90, y + 90, 3, 3))), "glow" if crack_far(x, y, .6) < 1 else "stone" if n > .45 else "stoned")
    return out


def surface(names, seed):
    a, b, c = names
    out = {}
    for x in range(-21, 22):
        for y in range(-11, 12):
            if crack_far(x, y) <= 1:
                n, line = noise(x + 70, y + 70, 4, seed), abs(noise(x + 20, y + 30, 5, seed + 1) - .5)
                out[(x, y, 0)] = c if line < .04 else b if n > .6 else a
    return out


def mixture():
    out = surface(("mix", "mix2", "mix3"), 4)
    for x, y in ((-13, 3), (6, -6), (13, 2), (-4, -5), (2, 6)):  # the last sparks of the lava
        out |= {(x + a, y + b, 0): "ember" for a in (0, 1) for b in (0, 1)}
    return out


def spring():
    """The source of water: a hole in a wall of ice, with a round basin before it."""
    out = {}
    for x, tall, tx in ((-9, 14, -11), (-5, 21, -6), (0, 25, 0), (5, 19, 7), (9, 13, 12)):
        out |= shard((x, -2, -1), (tx, -3, tall), 3.6, x * .3)
    out = {c: {"ice": "block3", "ice2": "block2", "ice3": "block2", "ice4": "block"}[n] for c, n in out.items() if c[2] >= 0 and not (abs(c[0]) <= 2 and 6 <= c[2] <= 10 and c[1] > -2)}
    for x in range(-10, 11):
        for y in range(1, 16):
            d = math.hypot(x, (y - 8) * 1.3)
            if 7.6 <= d < 9.6:
                out |= of(box(x, x, y, y, 0, 2 if (x * 3 + y) % 4 else 1), "block3" if (x + y) % 3 else "block2")
    return out


def water():
    out = {(x, y, 0): "water2" if noise(x + 30, y + 30, 3, 2) > .62 else "water" for x in range(-8, 9) for y in range(1, 16) if math.hypot(x, (y - 8) * 1.3) < 7.8}
    return out
