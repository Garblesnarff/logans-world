"""The three portals and their far sides: portals.glb, arrival.glb and portal-art.png. build.py runs it.

    python portals.py [--out DIR]
"""
import math
import random
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent.parent / "blue-entrance" / "source")]
import bpy  # noqa: E402,F401
import numpy as np  # noqa: E402
from mathutils import Matrix  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

import kit  # noqa: E402
import layout as L  # noqa: E402
import paint  # noqa: E402
from kit import Mesh, V, turn  # noqa: E402

OUT = Path(sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else HERE.parent
T = Matrix.Translation
RZ = lambda a: Matrix.Rotation(a, 4, "Z")
GLOW = 1.0  # alpha 1: this part is a light when the portal is awake

NAMES = ("bark", "barkdark", "green", "greyleaf", "yellow", "red", "mars", "marsdark", "lava", "bone", "ice", "icedeep", "snow", "under", "grass", "white")
RAMPS = {
    "bark": [0x5A3D2E, 0x72503A, 0x8A654A, 0xA37C5C], "barkdark": [0x34231F, 0x432E27, 0x543A30, 0x67493B],
    "green": [0x2C6B34, 0x3F8A3C, 0x57A847, 0x7BC658], "greyleaf": [0x6F7F7A, 0x8A9A92, 0xA5B3A9, 0xC2CCC0],
    "yellow": [0xC98B1C, 0xE3A828, 0xF4C53A, 0xFFDF68], "red": [0x8E2F2A, 0xB04234, 0xCB5A40, 0xE07A52],
    "mars": [0x8C3A20, 0xA84B29, 0xC25F36, 0xD9784A], "marsdark": [0x3E1A18, 0x50221C, 0x642C22, 0x78382A],
    "lava": [0xFF6A14, 0xFF8A1E, 0xFFB02E, 0xFFD23C], "bone": [0xCDB98E, 0xE2D1A6, 0xF1E4C0, 0xFCF5DC],
    "ice": [0x7CC4EA, 0x9FDBF6, 0xC2EDFC, 0xE8FAFF], "icedeep": [0x2F72B4, 0x4590CC, 0x62ADE0, 0x86C8F0],
    "snow": [0xD3E2F4, 0xE4EEFA, 0xF3F8FE, 0xFFFFFF], "under": [0x14121F, 0x1B1829, 0x232035, 0x2C2942],
    "grass": [0x35702F, 0x478A36, 0x5BA440, 0x78BE4E],
}
kit.TILES = NAMES


def atlas():
    n, out = kit.TILE, np.full((kit.TILE * 4, kit.TILE * 4, 3), 255)
    for t, name in enumerate(NAMES[:-1]):
        c, v = RAMPS[name], paint.fbm(n, n, 13, 900 + 7 * t)
        if name.startswith("bark"):
            v = .3 * v + .7 * paint.noise(n, n, 2, 901 + 7 * t, 9)
        elif name in ("green", "greyleaf", "yellow", "red", "grass"):
            v = .4 * v + .6 * paint.noise(n, n, 3, 903 + t)
        a = paint.ramp((v - v.min()) / (v.max() - v.min()) * .98, c)
        if name.startswith("ice"):  # hard glints across the ice
            for k in range(-n, n, 23):
                for i in range(n):
                    if 0 <= k + i < n and (i // 7 + k) % 3:
                        a[i, (k + i) % n] = [c[-1] >> 16 & 255, c[-1] >> 8 & 255, c[-1] & 255]
        paint.dots(a, 40 + t, 16, [c[0]], ((0, 0), (1, 0)))
        paint.dots(a, 41 + t, 16, [c[-1]], ((0, 0), (1, 0)))
        out[t // 4 * n:t // 4 * n + n, t % 4 * n:t % 4 * n + n] = a
    return out


W, HIGH, ARCH = L.GATE["width"] / 2, L.GATE["height"], L.GATE["arch"]


def lit(m, start):
    for f in m.faces[start:]:
        f[4][:] = [GLOW] * len(f[0])


def ring(k, n, grow=0.0):
    """Points round the opening, from the right foot over the top to the left foot. Returns the place and the way out."""
    side = HIGH - ARCH
    total = 2 * side + math.pi * ARCH
    s = (k + .5) / n * total
    if s < side:
        return V((W + grow, s, 0)), 0.0
    if s > side + math.pi * ARCH:
        return V((-W - grow, total - s, 0)), math.pi
    a = (s - side) / ARCH
    return V((math.cos(a) * (W + grow), side + math.sin(a) * (ARCH + grow), 0)), a


def tree():
    """Two old trunks lean together. Their crown has the four colours of the tree boss."""
    m = Mesh("portal-tree")
    r = m.rng
    for s in (-1, 1):
        m.tube([(s * 1.24, -.05, 0), (s * 1.12, .7, .02), (s * 1.14, 1.4, 0), (s * .98, 2.05, .02), (s * .5, 2.55, 0), (0, 2.72, 0)], [.31, .22, .21, .2, .18, .15], 7, 13, "bark", 1.0, .13)
        m.tube([(s * 1.05, -.03, .05), (s * 1.0, .8, .1), (s * 1.03, 1.6, .08)], [.17, .11, .07], 5, 6, "barkdark", 1.2, .1)
        for x, z in ((s * 1.56, .12), (s * 1.2, .34), (s * 1.42, -.2)):  # roots
            m.tube([(s * 1.24, .34, 0), ((s * 1.24 + x) / 2, .15, z * .6), (x, -.02, z)], [.15, .1, .05], 5, 5, "bark", .92, .1)
        m.tube([(s * 1.1, 1.9, 0), (s * 1.42, 2.2, .06), (s * 1.62, 2.5, .05)], [.1, .07, .04], 5, 5, "bark", 1, .1)
    n = 0
    for k in range(15):
        a = math.pi * (.0 + k / 14)
        for lift, size in ((.0, .62), (.34, .5)):
            c, sn = math.cos(a), math.sin(a)
            tile = ("green", "yellow", "green", "red", "green", "greyleaf")[n % 6]
            n += 1
            x, y = c * (1.18 + lift * .5), 2.2 + sn * (.62 + lift) + r.uniform(-.05, .05)
            m.rock((size, size * .74, .52), T((x, y, r.uniform(-.03, .05))) @ turn(r.uniform(-.5, .5), 0, r.uniform(-.4, .4)), tile, r.uniform(.9, 1.06), .2, 1)
    for x, y, tile in ((-.62, 1.98, "yellow"), (.7, 2.02, "red"), (-1.02, 1.62, "green"), (1.06, 1.66, "yellow"), (.2, 2.32, "green"), (-.24, 2.34, "red")):  # leaves that hang into the opening
        for i in range(3):
            m.block((.15, .19, .05), T((x + r.uniform(-.09, .09), y - i * .12, .2 + r.uniform(-.02, .05))) @ turn(r.uniform(-.5, .5), 0, r.uniform(-.7, .7)), tile, 1.0, .03)
    start = len(m.faces)
    for x, y in ((-1.16, 1.12), (1.18, .78), (1.12, 1.5), (-1.2, .5)):  # small glowing mushrooms on the bark
        m.block((.17, .07, .14), T((x, y, .24)), "yellow", 1.0, .03)
    lit(m, start)
    return m


def dragon():
    """A mouth of Mars rock: two horns, two eyes, a row of teeth, and lava in the cracks."""
    m = Mesh("portal-dragon")
    r = m.rng
    n = 13
    for k in range(n):
        p, a = ring(k, n, .3)
        m.block((.52 + r.uniform(-.03, .05), .5, .42 + r.uniform(-.04, .03)), T(p) @ RZ(a) @ turn(0, 0, r.uniform(-.06, .06)), "mars" if k % 2 else "marsdark", r.uniform(.94, 1.08), .09, .03)
    for s in (-1, 1):
        m.block((.56, .3, .46), T((s * 1.13, .13, 0)), "marsdark", 1.0, .09, .02)
        m.tube([(s * .82, 2.66, 0), (s * 1.14, 2.88, .02), (s * 1.36, 3.2, .02), (s * 1.34, 3.62, 0)], [.23, .19, .13, .02], 7, 9, "bone", 1.0, .06)
        for i in range(3):  # spikes down the sides
            m.rock((.26, .24, .2), T((s * (1.29 - .02 * i), .75 + .55 * i, 0)) @ RZ(s * .35), "red", 1.0, .12, 1)
        m.block((.52, .17, .42), T((s * .43, 3.02, .05)) @ RZ(s * .32), "marsdark", 1.1, .06)  # the brow
    m.block((1.5, .46, .4), T((0, 2.78, 0)), "mars", 1.0, .12, .02)
    for k in range(5):  # teeth
        x = (-.56, -.29, 0, .29, .56)[k]
        y = HIGH - ARCH + math.sqrt(max(0, 1 - (x / W) ** 2)) * ARCH + .05
        h = (.3, .2, .2, .2, .3)[k]
        m.face([V((x - .1, y, .23)), V((x, y - h, .25)), V((x + .1, y, .23))], None, "bone", 1.0)
        m.face([V((x + .1, y, -.2)), V((x, y - h, -.2)), V((x - .1, y, -.2))], None, "bone", 1.0)
    start = len(m.faces)
    for k in range(1, n):  # lava between the stones
        a, b = ring(k - 1, n, .3), ring(k, n, .3)
        m.block((.46, .07, .3), T((a[0] + b[0]) / 2) @ RZ((a[1] + b[1]) / 2), "lava", 1.0, 0)
        if k % 3 == 1:
            m.block((.09, .3, .03), T(b[0] + V((0, 0, .21))) @ RZ(b[1] + r.uniform(-.7, .7)), "lava", 1.0, 0)
    for s in (-1, 1):
        m.block((.32, .2, .06), T((s * .43, 2.83, .21)) @ RZ(s * .22), "lava", 1.0, .03)
    lit(m, start)
    for s in (-1, 1):
        m.block((.07, .2, .03), T((s * .40, 2.83, .245)), "under", .6, 0)
    return m


def ice():
    """Crystals stand round the opening, with snow on top and icicles inside."""
    m = Mesh("portal-ice")
    r = m.rng

    def crystal(at, tall, wide, tile, tint=1.0):
        m.tube([(0, 0, 0), (0, tall * .72, 0), (0, tall, 0)], [wide, wide * .86, .01], 5, 2, tile, tint, .04)
        for f in m.faces[-(5 * 2 + 2):]:
            f[0][:] = [at @ p for p in f[0]]
    n = 12
    for k in range(n):
        p, a = ring(k, n, .2)
        m.block((.38, .56, .36), T(p) @ RZ(a), "icedeep" if k % 2 else "ice", r.uniform(.94, 1.05), .1, .03)
    for s in (-1, 1):
        for x, y, tall, wide, lean in ((1.14, -.05, 1.9, .2, .05), (1.36, -.05, 1.2, .16, .22), (1.05, 1.5, 1.5, .17, .34), (.72, 2.2, 1.25, .16, .26), (1.3, 1.0, .9, .11, .38)):
            crystal(T((s * x, y, r.uniform(-.03, .08))) @ RZ(-s * lean), tall, wide, "ice" if x != 1.36 else "icedeep")
        m.rock((.8, .24, .5), T((s * 1.22, .05, .03)), "snow", 1.0, .1, 1)
    crystal(T((0, 2.45, 0)), 1.12, .19, "ice")
    for x, y, w in ((-.36, 2.62, .56), (.36, 2.62, .56), (-.86, 2.3, .5), (.86, 2.3, .5), (0, 2.7, .5)):
        m.rock((w, .24, .5), T((x, y + .06, .02)) @ RZ(-x * .7), "snow", 1.0, .1, 1)
    for x, h in ((-.62, .34), (-.42, .56), (-.2, .3), (.05, .46), (.3, .28), (.48, .6), (.66, .32)):  # icicles
        y = HIGH - ARCH + math.sqrt(1 - (x / W) ** 2) * ARCH + .06
        crystal(T((x, y, .1)) @ RZ(math.pi), h, .065, "ice", 1.1)
    start = len(m.faces)
    for x, y in ((-1.14, .95), (1.14, .6), (1.1, 1.5), (-1.1, 1.75), (0, 2.95)):
        m.block((.13, .13, .05), T((x, y, .22)) @ RZ(.785), "snow", 1.0, 0)
    lit(m, start)
    return m


CELL = .14  # one cell of a floor picture


def cells(m, x0, z0, nx, nz, size, at, y=0.0):
    """A floor of square cells. at(x, z) gives (tile, tint, depth under y) or None. Cells of one kind in a row become one face, and a step between two depths gets a side."""
    grid = [[at(x0 + (i + .5) * size, z0 + (j + .5) * size) for i in range(nx)] for j in range(nz)]
    deep = lambda i, j: grid[j][i][2] if 0 <= i < nx and 0 <= j < nz and grid[j][i] else None
    for j in range(nz):
        za, zb, i = z0 + j * size, z0 + (j + 1) * size, 0
        while i < nx:
            c, k = grid[j][i], i + 1
            while k < nx and grid[j][k] == c and k - i < 12:
                k += 1
            if c:
                h, xa, xb = y - c[2], x0 + i * size, x0 + k * size
                m.face([(xa, h, za), (xa, h, zb), (xb, h, zb), (xb, h, za)], None, c[0], c[1])
            i = k
        for i in range(nx):
            if not grid[j][i]:
                continue
            h, xa, xb = y - grid[j][i][2], x0 + i * size, x0 + (i + 1) * size
            for di, dj, q in ((-1, 0, ((xa, za), (xa, zb))), (1, 0, ((xb, zb), (xb, za))), (0, -1, ((xb, za), (xa, za))), (0, 1, ((xa, zb), (xb, zb)))):
                d = deep(i + di, j + dj)
                if d is not None and d > grid[j][i][2] + 1e-6:
                    (ax, az), (bx, bz) = q
                    m.face([(ax, h, az), (ax, y - d, az), (bx, y - d, bz), (bx, h, bz)], None, grid[j][i][0], .7)


MID = (L.ARRIVAL["mat"]["x"], L.ARRIVAL["mat"]["z"])  # the picture of each floor starts at the mat and leads the party away from the portal


def rings(r):
    """Tree: the stump of a giant old tree. Thick bark, pale wood with thin rings, and fallen leaves."""
    leaves = [(r.uniform(-2.5, 2.5), r.uniform(-.5, 4.5), ("red", "yellow", "green")[i % 3]) for i in range(16)]

    def at(x, z):
        dx, dz = x - MID[0], z - MID[1]
        a = math.atan2(dz, dx)
        d = math.hypot(dx, dz) + .07 * math.sin(a * 3 + 1) + .05 * math.sin(a * 7)
        for lx, lz, c in leaves:
            if abs(x - lx) + abs(z - lz) < .2 and math.hypot(dx, dz) > 1.2:
                return c, 1.0, .0
        if d > 2.72 + .1 * (int(a * 9 + 40) % 2):
            return "grass", 1.0 if int(x * 7.1 + z * 3.3) % 3 else .9, .03
        if d > 2.22:
            return ("bark", .8, .0) if int(a * 14 + 60) % 3 else ("barkdark", .8, .0)
        if abs(math.sin(a - .9)) < .05 and math.sin(a) > 0 and d > 1.2:  # one dry crack
            return "barkdark", 1.0, .05
        return ("bone", (.62, .33, .14), .05) if d % .42 < .13 else ("bone", (1.0, .80, .50), .03)
    return at


def claw(r):
    """Dragon: four claws tore the hot rock open, right across the floor."""
    def at(x, z):
        u, v = (z - 2.0) * .94 + x * .34, x * .94 - (z - 2.0) * .34  # along and across the scratch
        deep = 9
        for k, (off, long) in enumerate(((-1.95, 1.9), (-.65, 2.7), (.65, 2.7), (1.95, 1.9))):
            f = (u - .1) / long  # -1 to 1: thin at both ends
            if abs(f) < 1:
                deep = min(deep, abs(v - off - .22 * f * f) - .25 * (1 - f * f) ** .6)
        if deep < -.03:
            return "lava", 1.0, .07
        if deep < .11:
            return "marsdark", .45, .03
        return "mars", 1.0 if int(x * 5.3 + 40) % 2 ^ int(z * 4.1) % 2 else .9, .0
    return at


def flake(r):
    """Ice: one big snowflake on a dark frozen lake."""
    def at(x, z):
        dx, dz = x - MID[0], z - MID[1]
        for k in range(6):
            a = k * math.pi / 3
            u, v = dx * math.sin(a) + dz * math.cos(a), abs(dx * math.cos(a) - dz * math.sin(a))
            if u > .7 and u < 2.95 and (v < .13 or any(0 < u - s - v * .75 < .27 and v < w for s, w in ((1.25, .62), (2.0, .62)))):
                return "snow", 1.0, .0
        if 1.02 < math.hypot(dx, dz) < 1.2:
            return "snow", 1.0, .0
        return "icedeep", (.80, .86, .95) if int(x * 2.2 + z * 1.3 + 30) % 3 else 1.0, .03
    return at


def pad(kind):
    """A small floor on the far side with one big picture. The dungeon is not designed here."""
    m = Mesh("pad-" + kind)
    r = m.rng
    rim, low = {"tree": ("bark", "barkdark"), "dragon": ("marsdark", "marsdark"), "ice": ("snow", "icedeep")}[kind]
    x1, z0, z1 = 2.8, -.7, 4.7
    cells(m, -x1, z0, 40, 39, CELL, {"tree": rings, "dragon": claw, "ice": flake}[kind](r))
    m.block((x1 * 2 + .2, .5, z1 - z0 + .1), T((0, -.36, (z0 + z1) / 2)), low, .8, .1, .03)
    for s in (-1, 1):  # the edge: two corners by the portal stay free
        z = z0 + .5
        while z < z1 - .2:
            w = r.uniform(.5, .9)
            x = s * (x1 + .02)
            if kind == "tree":
                m.rock((.5, .5, w), T((x, .1, z + w / 2)), ("green", "yellow", "red", "greyleaf")[int(z * 7) % 4], 1, .2, 1)
            elif kind == "dragon":
                m.rock((.46, .55 + r.uniform(0, .25), w), T((x, .06, z + w / 2)), rim if int(z * 5) % 2 else "mars", 1, .16, 1)
            else:
                m.rock((.46, .34, w), T((x, .04, z + w / 2)), "snow", 1, .12, 1)
                if int(z * 5) % 2:
                    m.tube([(x, 0, z + .3), (x + s * .12, .55, z + .3), (x + s * .2, .85, z + .3)], [.13, .1, .01], 5, 2, "ice", 1, .04)
            z += w
    return m


LIN = lambda h: tuple(float(v) for v in kit.srgb(h))


def asleep(i, j):
    """The moon of the HUD card "more below soon": a fat crescent with a shut eye, a smile and a pink cheek. i, j: cells from the middle. "#" moon, "k" ink, "p" cheek, " " night."""
    if (i, j) in ((-5, -1), (-4, 0), (-3, 0), (-2, -1), (-3, 4), (-2, 4), (-1, 3)):
        return "k"
    if math.hypot(i + .5, j) > 6.6 or math.hypot(i - 4.2, j + 2.6) < 5.0:
        return "*" if (i, j) in ((4, -3), (2, -5), (6, 0)) else " "
    return "p" if i in (-5, -4) and j == 2 else "#"


def soon(kind):
    """More comes soon: a first stone, a round stone where the moon sleeps, then two rings of crumbs where the next stones will be. Each bright top lies on a dark plate, so it is clear on any land."""
    m = Mesh("soon-" + kind)
    size = .075
    top, ring = {"tree": ("bone", (1.0, .80, .50)), "dragon": ("bone", 1.0), "ice": ("snow", 1.0)}[kind]
    dark, night, moon, cheek = (("white", LIN(h)) for h in (0x14122A, 0x232C6A, 0xFFE68A, 0xFF9A86))
    for s in L.ARRIVAL["soon"]:
        x0, z0, y, rad = s["x"], s["z"], s["y"], s["r"]
        n = math.ceil((rad + .2) / size)

        def at(x, z):
            dx, dz = x - x0, z - z0
            d = math.hypot(dx, dz)
            if s["look"] == "crumbs":
                part = (math.atan2(dz, dx) / math.tau * 8) % 1
                return (top, ring, .0) if rad - .2 < d < rad and .18 < part < .82 else (*dark, .03) if rad - .3 < d < rad + .1 and .04 < part < .96 else None
            if d > rad + .1:
                return None
            if d > rad:
                return (*dark, .05)
            if s["look"] == "stone":
                return (top, ring, .0) if abs(d - rad * .5) > .05 else (top, tuple(.55 * v for v in ring) if isinstance(ring, tuple) else .55, .0)
            if d > rad - .2:
                return (top, ring, .0)
            c = asleep(math.floor(dx / size + .01), math.floor(dz / size + .01))
            return (*(moon if c in "#*" else dark if c == "k" else cheek if c == "p" else night), .02)
        cells(m, x0 - n * size, z0 - n * size, 2 * n, 2 * n, size, at, y)
        if s["look"] != "crumbs":  # the stone is thick: the low camera sees its front
            m.tube([(x0, y - .5, z0), (x0, y - .051, z0)], [(rad + .1) * .7, rad + .07], 14, 1, {"tree": "bark", "dragon": "marsdark", "ice": "icedeep"}[kind], .8, .02)
    return m


# --- Pictures ------------------------------------------------------------------------------
PW, PH = 41, 57   # one picture behind a portal: 24 pixels per metre
SW, SH = 42, 28   # one sign
MD = 45           # one mat
rgb = lambda h: (h >> 16 & 255, h >> 8 & 255, h & 255, 255)


def boss(name, back):
    a = Image.open(HERE / "art" / (name + ".png")).convert("RGBA").resize((PW, PH), Image.BOX)
    q = np.array(a)
    q[..., 3] = np.where(q[..., 3] > 120, 255, 0)
    q[..., :3] = np.minimum(q[..., :3].astype(int) // 12 * 12 + 6, 250)
    a = Image.fromarray(q)
    back.alpha_composite(a)
    return back


def bands(colours):
    im = Image.new("RGBA", (PW, PH))
    d = ImageDraw.Draw(im)
    for i, c in enumerate(colours):
        d.rectangle((0, i * PH // len(colours), PW, PH), fill=rgb(c))
    return im


def pictures():
    r = random.Random("portal pictures")
    out = []
    im = bands([0xBFE8A0, 0xD6F0A4, 0xEAF6B0, 0xF6F3B4, 0xF8E79C])  # a bright wood
    d = ImageDraw.Draw(im)
    for x in (3, 12, 29, 37):
        d.rectangle((x, 0, x + 2, 50), fill=rgb(0xA3C878))
    d.rectangle((0, 50, PW, PH), fill=rgb(0x5BA440))
    out.append(boss("tree", im))
    im = bands([0x7E2C1C, 0xA23C20, 0xC95426, 0xE8762E])  # Mars at dusk: dark, so that the dragon stands out
    d = ImageDraw.Draw(im)
    d.polygon([(0, 34), (8, 27), (14, 33), (25, 30), (41, 36), (41, 57), (0, 57)], fill=rgb(0x6A2418))
    d.rectangle((0, 49, PW, PH), fill=rgb(0xFF8A1E))
    for i in range(22):
        x, y = r.randrange(PW), r.randrange(50, PH)
        d.line((x, y, x + r.randrange(1, 5), y), fill=rgb(0xFFD23C))
    out.append(boss("dragon", im))
    # The ice boss has no shape yet: two eyes in the snow, over a slippery floor with a mark that turns.
    im = bands([0x3B63B8, 0x4A7CCB, 0x5F98DB, 0x7DB6EA, 0xA3D3F6])
    d = ImageDraw.Draw(im)
    for w, c in ((19, 0x9CCBF2), (15, 0xC6E4FA), (11, 0xEAF6FF)):
        d.polygon([(20 - w, 47), (20 - w + 2, 30), (20 - w + 5, 24), (20 - w // 2, 14), (17, 11), (20, 3 + 15 - w // 2), (23, 11), (20 + w // 2, 14), (20 + w - 5, 24), (20 + w - 2, 30), (20 + w, 47)], fill=rgb(c))
    for s in (-1, 1):
        d.rectangle((20 + s * 5 - 2, 25, 20 + s * 5 + 2, 30), fill=rgb(0x16306E))
        d.rectangle((20 + s * 5 - 1, 26, 20 + s * 5, 27), fill=rgb(0xFFFFFF))
        d.line((20 + s * 8, 21, 20 + s * 3, 23), fill=rgb(0x16306E))
    d.line((17, 35, 23, 35), fill=rgb(0x16306E))
    d.rectangle((0, 45, PW, PH), fill=rgb(0xBFEBFF))
    d.ellipse((6, 46, 34, 55), outline=rgb(0x5FA8E0))
    d.arc((11, 48, 29, 53), 20, 300, fill=rgb(0x5FA8E0))
    for x, y in ((3, 49), (36, 52), (18, 50)):
        d.line((x, y, x + 3, y - 2), fill=rgb(0xFFFFFF))
    for i in range(34):
        im.putpixel((r.randrange(PW), r.randrange(45)), rgb(0xFFFFFF))
    out.append(im)
    # The way back: the blue room with its stairs, its gold and the moon.
    im = bands([0x0A1638, 0x10245C, 0x173A86, 0x1F55AE])
    d = ImageDraw.Draw(im)
    d.ellipse((13, 5, 29, 21), fill=rgb(0xFFEDAD)), d.ellipse((18, 2, 34, 18), fill=rgb(0x0E1F50))
    for i in range(14):
        im.putpixel((r.randrange(PW), r.randrange(24)), rgb(0xCFE0FF))
    for i in range(8):
        w = 7 + i * 2
        d.rectangle((20 - w, 25 + i * 4, 20 + w, 28 + i * 4), fill=rgb(0xE7DEC9)), d.line((20 - w, 28 + i * 4, 20 + w, 28 + i * 4), fill=rgb(0x8E8AA0))
        if i % 2:
            d.rectangle((19, 25 + i * 4, 21, 26 + i * 4), fill=rgb(0xF4B93A))
    out.append(im)
    return out


INK, ORANGE, PURPLE, GHOST, GOLD = rgb(0x12183A), rgb(0xFF6A2C), rgb(0xB06BFF), rgb(0x8E9ACC), rgb(0xFFCE3A)


def person(d, x, colour, wizard):
    """One hero, 9 wide and 17 high. The first has a round red head and the second a pointed hat."""
    skin = rgb(0xF3C79A) if colour != GHOST else rgb(0xA9B3DA)
    if wizard:
        d.polygon([(x - 4, 9), (x, 2), (x + 4, 9)], fill=colour)
    else:
        d.rectangle((x - 3, 5, x + 3, 8), fill=colour), d.rectangle((x - 1, 3, x + 1, 5), fill=colour)
    d.rectangle((x - 3, 8, x + 3, 11), fill=skin)
    d.point([(x - 1, 9), (x + 1, 9)], fill=INK)
    d.rectangle((x - 4, 12, x + 4, 16), fill=colour)
    d.rectangle((x - 3, 17, x - 1, 19), fill=colour), d.rectangle((x + 1, 17, x + 3, 19), fill=colour)


def signs():
    """0 to 3: who stands on the round mat: nobody, hero 1, hero 2, both. 4: the gold star of a boss that is beaten. For a hero who plays alone: 5 and 6, hero 1 or 2 is missing. 7 and 8, hero 1 or 2 is there."""
    out = []
    for n in range(9):
        im = Image.new("RGBA", (SW, SH))
        d = ImageDraw.Draw(im)
        d.rounded_rectangle((0, 0, SW - 1, SH - 1), 4, fill=rgb(0xE8ECFF) if n in (0, 5, 6) else rgb(0xF4B93A))
        d.rounded_rectangle((2, 2, SW - 3, SH - 3), 3, fill=INK)
        if n < 4:
            d.ellipse((4, 16, SW - 5, 25), fill=rgb(0x2E3C7E), outline=GOLD if n else rgb(0xC9D3FF))
            person(d, 13, ORANGE if n & 1 else GHOST, False)
            person(d, 28, PURPLE if n & 2 else GHOST, True)
        elif n > 4:
            d.ellipse((7, 16, SW - 8, 25), fill=rgb(0x2E3C7E), outline=GOLD if n > 6 else rgb(0xC9D3FF))
            person(d, 20, GHOST if n < 7 else ORANGE if n == 7 else PURPLE, n % 2 == 0)
        else:
            pts = [(20.5 + math.sin(i * math.pi / 5) * (11 if i % 2 == 0 else 4.8), 14.5 - math.cos(i * math.pi / 5) * (11 if i % 2 == 0 else 4.8)) for i in range(10)]
            d.polygon(pts, fill=GOLD)
            d.polygon([(20 + (x - 20) * .5, 14 + (y - 14) * .5) for x, y in pts], fill=rgb(0xFFF0A8))
        out.append(im)
    return out


def mats():
    """The spot of the leader: a round floor in the colours of the boss with the golden pickaxe on it."""
    out = []
    for edge, field, dots in ((0x4F9B3C, 0x2B5A2B, (0xF4C53A, 0xCB5A40, 0xA5B3A9)), (0xFF8A1E, 0x6A2A1C, (0xFFD23C, 0xD9784A)), (0xBFEBFF, 0x2F62A8, (0xFFFFFF, 0x86C8F0))):
        im = Image.new("RGBA", (MD, MD))
        d = ImageDraw.Draw(im)
        d.ellipse((0, 0, MD - 1, MD - 1), fill=rgb(edge))
        d.ellipse((4, 4, MD - 5, MD - 5), fill=rgb(field))
        for i in range(12):
            a = math.tau * i / 12
            x, y = 22 + math.cos(a) * 20.2, 22 + math.sin(a) * 20.2
            d.rectangle((x - 1, y - 1, x + 1, y + 1), fill=rgb(dots[i % len(dots)]))
        d.line((11, 34, 31, 14), fill=rgb(0x7A4A26), width=4)  # the pickaxe
        d.polygon([(12, 12), (19, 8), (28, 9), (35, 16), (36, 25), (32, 32), (31, 24), (28, 17), (20, 14)], fill=GOLD)
        d.line([(15, 10), (20, 9), (28, 10), (34, 16), (35, 23)], fill=rgb(0xFFF0A8), width=1)
        out.append(im)
    return out


def art():
    im = Image.new("RGBA", (256, 164))
    for i, p in enumerate(pictures()):
        im.paste(p, (i * 42, 0))
    for i, p in enumerate(signs()):
        im.paste(p, (i % 5 * 43, 58 if i < 5 else 136))
    for i, p in enumerate(mats()):
        im.paste(p, (i * 46, 88))
    return im


def main():
    made = [tree(), dragon(), ice(), *(f(k) for f in (pad, soon) for k in L.KINDS)]
    for m in made:
        kit.bake(m, reach=.7, rays=20, floor=0 if m.name.startswith("portal") else None)
    home = [m for m in made if m.name.startswith("portal")]
    kit.write_glb(OUT / "portals.glb", home, {"kit": {"image": "atlas"}}, {"atlas": paint.png(atlas())})
    kit.write_glb(OUT / "arrival.glb", [m for m in made if m not in home], {"kit": {}}, {}, uv_always=True)  # the far sides, without a second copy of the atlas
    art().save(OUT / "portal-art.png", optimize=True)
    print(*(f"{m.name} {m.triangles}" for m in made), (OUT / "portals.glb").stat().st_size, (OUT / "arrival.glb").stat().st_size, (OUT / "portal-art.png").stat().st_size)


main()
