"""Painted pixel textures: the shared 16-tile atlas, the arena ground and the sky. 32 texels per metre, limited ramps."""
import io
import math

import numpy as np
from PIL import Image

from kit import COLUMNS, TEXELS, TILE, TILES

BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16 - .47


def rgb(h):
    return np.array([h >> 16 & 255, h >> 8 & 255, h & 255])


def noise(w, h, cell, seed, stretch=1):
    """Tileable smooth noise in 0..1, w x h texels, features about cell texels wide."""
    r = np.random.RandomState(seed)
    nx, ny = max(1, round(w / (cell * stretch))), max(1, round(h / cell))
    g = r.rand(ny, nx)
    x, y = np.arange(w) * nx / w, np.arange(h) * ny / h
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = x - x0, y - y0
    fx, fy = fx * fx * (3 - 2 * fx), (fy * fy * (3 - 2 * fy))[:, None]
    a = g[y0][:, x0] * (1 - fx) + g[y0][:, (x0 + 1) % nx] * fx
    b = g[(y0 + 1) % ny][:, x0] * (1 - fx) + g[(y0 + 1) % ny][:, (x0 + 1) % nx] * fx
    return a * (1 - fy) + b * fy


def fbm(w, h, cell, seed, stretch=1):
    return sum(noise(w, h, max(1, cell / 2 ** k), seed + k, stretch) * .5 ** k for k in range(3)) / 1.75


def ramp(value, colors, dither=.35):
    """Quantize 0..1 to the ramp with ordered dither."""
    h, w = value.shape
    d = np.tile(BAYER, (h // 4 + 1, w // 4 + 1))[:h, :w]
    n = len(colors)
    i = np.clip(np.floor(value * n + d * dither), 0, n - 1).astype(int)
    return np.array([rgb(c) for c in colors])[i]


def png(a):
    f = io.BytesIO()
    im = Image.fromarray(a.astype("u1"), "RGB")
    if len(np.unique(a.reshape(-1, 3), axis=0)) <= 256:
        im = im.quantize(256, dither=Image.Dither.NONE)
    im.save(f, "PNG", optimize=True)
    return f.getvalue()


def dots(a, seed, count, colors, shapes=((0, 0),)):
    r = np.random.RandomState(seed)
    h, w = a.shape[:2]
    for _ in range(count):
        x, y, c = r.randint(w), r.randint(h), colors[r.randint(len(colors))]
        for dx, dy in shapes:
            a[(y + dy) % h, (x + dx) % w] = rgb(c)


RAMPS = {
    "stone": [0xAA9C9C, 0xC4B7A9, 0xDACDB6, 0xEBE0C6, 0xF8F1DB],
    "carved": [0x6F667A, 0x857B88, 0x9A8F95, 0xAFA5A2],
    "rock": [0x6B5A78, 0x7E6A86, 0x937D93, 0xA892A0],
    "band": [0x9A7277, 0xB48A82, 0xCDA78F, 0xE0C2A0],
    "deep": [0x43476A, 0x515777, 0x616A86, 0x737F95],
    "soil": [0x5E4147, 0x74524F, 0x8C6658, 0xA47E65],
    "wood": [0x7C6058, 0x957667, 0xAE8F78, 0xC5A98B, 0xD6BE9F],
    "fresh": [0xB67C45, 0xCB9353, 0xDFAC67, 0xEFC682],
    "bark": [0x523A40, 0x6B4D4B, 0x856257, 0xA07C67],
    "moss": [0x47692F, 0x5D8535, 0x79A23D, 0x99BD4C],
    "turf": [0x4F7A34, 0x64963A, 0x7DB043, 0x9CC952],
    "rope": [0x957A57, 0xB59A6E, 0xD2BB8E],
    "leaf": [0x3F7466, 0x4F8B6C, 0x66A575, 0x86BE7E],
    "gold": [0xC4783A, 0xDD9A43, 0xF0BD55, 0xFAD97C],
}


def atlas():
    out = np.zeros((TILE * COLUMNS, TILE * COLUMNS, 3), int)
    for t, name in enumerate(TILES):
        n = TILE
        if name in ("white", "foam"):
            a = np.full((n, n, 3), 255)
            if name == "foam":
                a = ramp(fbm(n, n, 10, 71, 2), [0xBFE9EE, 0xDFF6F2, 0xFFFFFF])
        else:
            colors, seed = RAMPS[name], 100 + t * 7
            v = fbm(n, n, 14, seed)
            if name in ("rock", "band", "deep", "soil"):
                v = .45 * v + .55 * fbm(n, n, 7, seed + 3, 5)
            if name in ("wood", "fresh", "bark"):
                v = .3 * v + .7 * fbm(n, n, 3.5, seed + 3, 9)
            if name in ("moss", "turf", "leaf", "gold"):
                v = .5 * v + .5 * noise(n, n, 3, seed + 3)
            v = (v - v.min()) / (v.max() - v.min())
            a = ramp(v * .98, colors)
            lo, hi = colors[0], colors[-1]
            if name in ("stone", "carved", "rock", "band", "deep"):
                dots(a, seed, 26, [lo], ((0, 0), (1, 0)))
                dots(a, seed + 1, 18, [hi], ((0, 0), (1, 0), (0, 1)))
                r = np.random.RandomState(seed + 2)
                for _ in range(4 if name == "stone" else 3):  # cracks
                    x, y = r.randint(n), r.randint(n)
                    for _ in range(14):
                        a[y % n, x % n] = rgb(lo)
                        x += r.randint(-1, 2)
                        y += 1
            if name in ("wood", "fresh"):
                dots(a, seed, 12, [lo], [(i, 0) for i in range(9)])
                dots(a, seed + 1, 8, [hi], [(i, 0) for i in range(6)])
                dots(a, seed + 2, 2, [lo], ((0, 0), (1, 0), (2, 0), (0, 1), (2, 1), (0, 2), (1, 2), (2, 2)))
            if name == "bark":
                dots(a, seed, 20, [lo], [(i, 0) for i in range(7)])
            if name in ("moss", "turf", "leaf", "gold"):
                dots(a, seed, 60, [hi], ((0, 0), (0, 1)))
                dots(a, seed + 1, 60, [lo], ((0, 0), (0, 1)))
            if name == "rope":
                y, x = np.mgrid[:n, :n]
                a = ramp(((x + y) % 6) / 6, colors, 0)
        y, x = t // COLUMNS * n, t % COLUMNS * n
        out[y:y + n, x:x + n] = a
    return out


GRASS = [0x4C8042, 0x5F9645, 0x77AC4B, 0x92BF55, 0xB1D066]
DIRT = [0xA9825A, 0xBF996A, 0xD2B07D, 0xE2C794, 0xEFDBAE]
PAVE = [0x8D8490, 0xA49A9B, 0xBBB0A5, 0xCEC4B0, 0xDFD6C0]

# Broken ring of seed carvings round the tree: angle from +Z (toward the bridge), clockwise seen from above.
RING = 1.98
SEED_ANGLES = [-138, -106, -74, -42, 42, 74, 106, 138, 172]


def path_x(z):
    return math.sin(z) * .35


def grid(z0, z1):
    """World x, z at the centre of every texel of an 18 m wide strip."""
    x = (np.arange(18 * TEXELS) + .5) / TEXELS - 9
    z = (np.arange(int((z1 - z0) * TEXELS)) + .5) / TEXELS + z0
    return np.meshgrid(x, z)


def terrace(z0, z1, seed, upper):
    x, z = grid(z0, z1)
    h, w = x.shape
    big, mid, fine = fbm(w, h, 90, seed), fbm(w, h, 26, seed + 10), noise(w, h, 2.2, seed + 20)
    wob = (fbm(w, h, 12, seed + 30) - .5)
    tree = np.hypot(x, z + 7)
    # Grass: broad light and dark drifts, then blade-sized flecks.
    v = .5 * big + .28 * mid + .22 * fine
    v = np.clip((v - .5) * 2.3 + .5, 0, .999)
    a = ramp(v, GRASS, .5)
    r = np.random.RandomState(seed)
    for _ in range(int(w * h * .012)):
        px, py, c = r.randint(w), r.randint(3, h), GRASS[min(4, max(0, int(v[0, 0] * 0 + r.choice([0, 1, 3, 4]))))]
        n = r.randint(2, 4)
        a[py - n:py, px] = rgb(c)

    def stones(mask, dist, colors, cell, sd, gap=.075):
        """Rounded flagstones from jittered cells."""
        rr = np.random.RandomState(sd)
        gx, gz = np.floor(x / cell).astype(int), np.floor(z / cell).astype(int)
        best, second, tone = np.full(x.shape, 9.), np.full(x.shape, 9.), np.zeros(x.shape)
        jit = rr.rand(64, 64, 3)
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                q = jit[(gz + j) % 64, (gx + i) % 64]
                d = np.hypot(x - (gx + i + .2 + .6 * q[..., 0]) * cell, z - (gz + j + .2 + .6 * q[..., 1]) * cell)
                near = d < best
                second = np.where(near, best, np.minimum(second, d))
                tone = np.where(near, q[..., 2], tone)
                best = np.where(near, d, best)
        edge = second - best
        inside = mask & (edge > gap)
        t = np.clip(.35 + .4 * tone + .25 * (mid - .5) + .12 * fine, 0, .999)
        a[inside] = ramp(t, colors, .3)[inside]
        rim = inside & ~np.roll(inside, 1, 0)
        a[rim] = rgb(colors[-1])
        low = np.roll(inside, 1, 0) & ~inside
        a[low & mask] = rgb(0x6F5A50)
        return inside

    def earth(field, soft=0):
        """field < 0 is worn earth, with a ragged grass fringe."""
        f = field + wob * .55
        t = np.clip(.55 + (mid - .5) * .9 + (fine - .5) * .3 - np.clip(-f, 0, .5) * -.35, 0, .999)
        a[f < 0] = ramp(t, DIRT, .45)[f < 0]
        a[(f >= 0) & (f < .05)] = rgb(GRASS[0])
        a[(f < 0) & (f > -.045)] = rgb(DIRT[0])
        return f

    lane = np.abs(x - np.sin(z) * .35)
    if upper:
        path = earth(np.where(z > -6.6, np.minimum(lane - .95, tree - 2.45), tree - 2.45))
        # Old paving ring, broken by time. Each stone is a wedge between two radii.
        ang = np.degrees(np.arctan2(x, z + 7))
        rr = np.random.RandomState(seed + 5)
        n = 26
        k = np.floor((ang + 180) / 360 * n).astype(int) % n
        frac = (ang + 180) / 360 * n % 1
        tone, off, gone = rr.rand(n), rr.rand(n) * .05, rr.rand(n)
        near_seed = np.array([min(abs((i + .5) / n * 360 - 180 - s) for s in SEED_ANGLES) for i in range(n)])
        gone = np.where((gone < .3) & (near_seed > 11), 1, 0)
        inner, outer = RING - .37 + off[k], RING + .37 - off[(k * 7) % n]
        gapw = .03 / np.maximum(tree, .5) * 57.3 / 360 * n
        st = (tree > inner) & (tree < outer) & (frac > gapw) & (frac < 1 - gapw) & (gone[k] == 0) & (np.abs(ang) > 27)
        st &= wob > -.36
        t = np.clip(.42 + .38 * tone[k] + .4 * (mid - .5) + .15 * (fine - .5), 0, .999)
        a[st] = ramp(t, PAVE, .3)[st]
        top, low = st & ~np.roll(st, 1, 0), np.roll(st, 1, 0) & ~st
        a[top] = rgb(0xF6F0DD)
        a[low] = rgb(0x75605A)
        # Roots under the soil lead the eye from the trunk to the sanctuary.
        for q in range(9):
            base = rr.uniform(-180, 180)
            along = np.clip((tree - .7) / 2.2, 0, 1)
            path_a = base + 26 * np.sin(tree * 1.7 + q) * along
            d = np.abs((ang - path_a + 180) % 360 - 180) / 57.3 * tree
            root = (d < .085 * (1 - along) + .012) & (tree < 2.5 + rr.rand() * .5) & ~st
            a[root] = ramp(np.clip(.45 + fine * .5, 0, .99), [0x6B4D4B, 0x856257, 0xA07C67, 0xB8957A], .3)[root]
            a[np.roll(root, 1, 0) & ~root & ~st] = rgb(0x6F5247)
        shade = np.clip((tree - .75) / .6, 0, 1)
        fringe = -10
    else:
        pillar = np.hypot(x - 3.4, z)
        path = earth(np.minimum(np.maximum(lane - .98, np.hypot(lane, np.clip(z - 4.35, 0, None)) - .98), pillar - 1.12))
        spur = np.hypot(np.clip((x - .8), None, 0), (z - .55 + .25 * np.sin(x * 2.2))) - .33
        spur = np.where((x > .4) & (x < 2.8), np.abs(z - .55 + .25 * np.sin(x * 2.2)) - .3, 9)
        earth(spur)
        stones((path < -.16) & (fbm(w, h, 34, seed + 50) > .47), path, PAVE, .62, seed + 6)
        shade = np.clip((pillar - .72) / .45, 0, 1)
    dark = shade < 1
    a[dark] = (a[dark] * (.62 + .38 * shade[dark][:, None]) + np.array([20, 6, 28]) * (1 - shade[dark][:, None])).astype(int)
    # Petals, seeds and clover.
    grass = path > .1
    for _ in range(int(w * h * .0011)):
        px, py = r.randint(1, w - 2), r.randint(1, h - 2)
        if grass[py, px]:
            c = r.choice([0xFFF6D8, 0xFFE08A, 0xF7B7A6, 0xD9E98A])
            a[py, px] = rgb(c)
            if r.rand() < .5:
                a[py, px + 1] = rgb(c)
    # Worn, darker turf at the drop.
    edge = np.minimum(np.minimum(9 - np.abs(x), z - z0), z1 - z) + wob * .25
    rim = (edge < .16) & grass
    a[rim] = ramp(np.clip(fine, 0, .99), GRASS[:3], .4)[rim]
    return a


def ground():
    """Both terraces in one 576 x 448 image. Rows 0-159 upper (z -10..-5), 160-415 lower (z -2..6)."""
    out = np.zeros((448, 576, 3), int) + rgb(GRASS[2])
    out[:160] = terrace(-10, -5, 210, True)
    out[160:416] = terrace(-2, 6, 340, False)
    colors, counts = np.unique(out.reshape(-1, 3), axis=0, return_counts=True)
    if len(colors) > 250:  # keep a hand-sized palette
        im = Image.fromarray(out.astype("u1"), "RGB").quantize(200, method=Image.Quantize.MAXCOVERAGE, dither=Image.Dither.NONE)
        out = np.asarray(im.convert("RGB")).astype(int)
    return out


SKY = [0xDDF0EA, 0xCBEAEC, 0xB5E1EE, 0x9BD5EC, 0x80C4E7, 0x69B0E0, 0x589AD6]


def sky():
    """Cylinder strip: 1024 texels round, 192 high, from the horizon (row 191) to 60 degrees up (row 0)."""
    w, h = 1024, 192
    y = np.linspace(1, 0, h)[:, None] * np.ones((1, w))
    a = ramp(np.clip(y ** .8, 0, .999), SKY, .9)
    big = fbm(w, h, 56, 900, 3)
    puff = fbm(w, h, 16, 910, 1.6)
    band = np.exp(-((y - .3) / .1) ** 2) + .5 * np.exp(-((y - .66) / .1) ** 2)
    c = big * .75 + puff * .42 - .74 + .19 * band
    # A bank of cumulus stands on the horizon, tall in some quarters and open in others.
    line = .06 + .2 * fbm(w, h, 70, 930)[:1] + .05 * noise(w, h, 13, 940)[:1] + .025 * noise(w, h, 5, 950)[:1]
    c = np.maximum(c, (line - .085 - y) * 1.6 + (puff - .5) * .12)
    body = c > 0
    lit = np.clip(.55 + (c - np.roll(c, 6, 0)) * 7 + (puff - .5), 0, .999)
    a[body] = ramp(lit, [0xC7D3E6, 0xDCE4EC, 0xF3EFE4, 0xFFFBEE], .5)[body]
    return a
