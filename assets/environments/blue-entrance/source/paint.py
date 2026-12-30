"""Painted pixel textures: the shared 16-tile atlas and the ground. 32 texels per metre, limited ramps."""
import io
import math

import numpy as np
from PIL import Image

from kit import TAU, COLUMNS, TEXELS, TILE, TILES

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
    "pale": [0xC3BBB0, 0xD9D2C6, 0xE9E4DA, 0xF4F1E9, 0xFDFCF7],
    "worn": [0xA2A2A4, 0xB8B7B4, 0xCDCAC3, 0xDFDBD2],
    "kerb": [0xD3CCBF, 0xE8E3D8, 0xF7F4EC, 0xFFFEFA],
    "ice": [0x62BFDC, 0x86D2E6, 0xAAE2EE, 0xCFF1F5],
    "sky": [0x1F93C4, 0x2FABD6, 0x4CC2E4, 0x7DD8EE],
    "azure": [0x1763B4, 0x2078C8, 0x2F8FDA, 0x4AA8E6],
    "cobalt": [0x234A97, 0x2C59AB, 0x386ABD, 0x4A7ECC],
    "abyss": [0x1C2F74, 0x243B86, 0x2E4A99, 0x3A5BAB],
    "turf": [0x2F8088, 0x3E9797, 0x55AEA3, 0x74C4B0],
    "moss": [0x2C6F8C, 0x37859D, 0x4B9DAC, 0x6BB6BA],
    "fern": [0x27628C, 0x2F779F, 0x4190B0, 0x5FABBF],
    "gold": [0xC9823C, 0xE3A348, 0xF6C65F, 0xFFE59A],
    "under": [0x2A2F6B, 0x353C7C, 0x434C8E, 0x535EA0],
    "line": [0xE3A81E, 0xEFB92C, 0xF8C93C, 0xFFDA5C],
}
STRATA = ("ice", "sky", "azure", "cobalt", "abyss", "under")


def atlas():
    out = np.zeros((TILE * COLUMNS, TILE * COLUMNS, 3), int)
    n = TILE
    for t, name in enumerate(TILES):
        seed = 300 + t * 7
        if name == "white":
            a = np.full((n, n, 3), 255)
        elif name == "foam":
            a = ramp(fbm(n, n, 10, 71, 2), [0xBFE4F2, 0xE2F5F8, 0xFFFFFF])
        else:
            colors = RAMPS[name]
            v = fbm(n, n, 13, seed)
            if name in STRATA:  # the blue stone is laid down in thin wavy leaves
                y, x = np.mgrid[:n, :n]
                leaf = np.sin(TAU * (y * 5 / n + .16 * np.sin(TAU * x / n) + .5 * v)) * .5 + .5
                v = .42 * v + .3 * leaf + .28 * fbm(n, n, 6, seed + 3, 6)
            if name in ("turf", "moss", "fern", "gold"):
                v = .5 * v + .5 * noise(n, n, 3, seed + 3)
            v = (v - v.min()) / (v.max() - v.min())
            a = ramp(v * .98, colors)
            lo, hi = colors[0], colors[-1]
            if name in STRATA or name in ("pale", "worn"):
                dots(a, seed, 20, [lo], ((0, 0), (1, 0)))
                dots(a, seed + 1, 16, [hi], ((0, 0), (1, 0), (0, 1)))
                r = np.random.RandomState(seed + 2)
                for _ in range(3):  # cracks
                    x, y = r.randint(n), r.randint(n)
                    for _ in range(11):
                        a[y % n, x % n] = rgb(lo)
                        x += r.randint(-1, 2)
                        y += 1
            if name in ("turf", "moss", "fern", "gold"):
                dots(a, seed, 55, [hi], ((0, 0), (0, 1)))
                dots(a, seed + 1, 55, [lo], ((0, 0), (0, 1)))
        y, x = t // COLUMNS * n, t % COLUMNS * n
        out[y:y + n, x:x + n] = a
    return out


SEA = [0x3A9A98, 0x4FB0A3, 0x6BC3AE, 0x8FD5B9]     # grass where the road begins
MID = [0x2F7FA3, 0x3E95B2, 0x55ABC0, 0x79C3CD]     # the same grass, bluer
NEAR = [0x2B62A6, 0x3876B8, 0x4B8CC8, 0x68A5D6]    # at the edge of the gap
STONE = [0xB4ADA4, 0xCDC6BA, 0xE1DCD0, 0xF0ECE3, 0xFAF8F2]
JOINT = 0x7D7F8C


def seg(px, pz, pts):
    """Distance to a polyline and the length along it at the closest point."""
    best, along, run = np.full(px.shape, 1e9), np.zeros(px.shape), 0
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        dx, dz = bx - ax, bz - az
        n = math.hypot(dx, dz)
        t = np.clip(((px - ax) * dx + (pz - az) * dz) / n / n, 0, 1)
        d = np.hypot(px - ax - dx * t, pz - az - dz * t)
        m = d < best
        best, along = np.where(m, d, best), np.where(m, run + t * n, along)
        run += n
    return best, along


def ground(road, strip):
    """Top surfaces of both banks: x -9..9, z -17..14. road(z) is its half width, strip the foot of the great ribbon."""
    h, w = 31 * TEXELS, 18 * TEXELS
    x, z = np.meshgrid((np.arange(w) + .5) / TEXELS - 9, (np.arange(h) + .5) / TEXELS - 17)
    big, mid, fine = fbm(w, h, 80, 1), fbm(w, h, 22, 11), noise(w, h, 2.2, 21)
    v = .34 * big + .3 * mid + .36 * fine
    v = np.clip((v - .5) * 1.5 + .5, 0, .999)
    dither = np.tile(BAYER, (h // 4 + 1, w // 4 + 1))[:h, :w]
    blue = np.clip((9.6 - z) / 9.2, 0, 1) * 2 + (big - .5) * .9 + dither * .5
    tone = np.clip(np.round(blue), 0, 2).astype(int)
    a = np.where((tone == 0)[..., None], ramp(v, SEA), np.where((tone == 1)[..., None], ramp(v, MID), ramp(v, NEAR)))
    far = z < -7
    deep = ramp(np.clip(v * .8 + .1 - np.clip((-9 - z) / 14, 0, .3), 0, .999), [0x1F4390, 0x2A56A6, 0x376ABA, 0x4A80CB])
    a = np.where(far[..., None], deep, a)
    # Paving: bent courses of slabs, wide in the middle and broken at the rim.
    wob = (fbm(w, h, 17, 31) - .5) * .55
    half = np.vectorize(road)(z[:, 0])[:, None]
    foot, along = seg(x, z, strip)
    d1, d2 = np.abs(x) - half, foot - 1.12 * np.clip((along + 2.2) / 3.2, .15, 1)
    use = d2 < d1
    d = np.minimum(d1, d2) + wob
    s, t = np.where(use, along * 1.0, z), np.where(use, foot * 1.1, x)
    row = np.floor((s + .1 * np.sin(t * 1.4)) / .62)
    shift = np.modf(np.abs(np.sin(row * 12.9898) * 43758.5453))[0]
    col = np.floor(t / .86 + shift)
    cell = np.modf(np.abs(np.sin(row * 78.233 + col * 37.719) * 43758.5453))[0]
    ds = np.abs(np.modf((s + .1 * np.sin(t * 1.4)) / .62 + 100)[0] - .5) * .62
    dt = np.abs(np.modf(t / .86 + shift + 100)[0] - .5) * .86
    joint = (ds > .31 - .035) | (dt > .43 - .035)
    lit = (np.modf((s + .1 * np.sin(t * 1.4)) / .62 + 100)[0] < .16)
    stone = ramp(np.clip(.45 * mid + .3 * fine + .34 * cell + .08 * lit, 0, .999), STONE)
    cool = np.clip((-8 - z) / 9, 0, .22)[..., None]
    stone = stone * (1 - cool) + np.array([120, 160, 220]) * cool
    on = (d < 0) & ~((d > -.5) & (cell > .72))
    a = np.where((on & ~joint)[..., None], stone, a)
    a = np.where((on & joint)[..., None], rgb(JOINT) * .55 + a * .45, a)
    a = np.where(((d >= 0) & (d < .13))[..., None], np.array([22, 34, 74]), a)  # the drawn road has a dark outline
    line = np.where(use, (foot < .14) & (np.modf(along / 1.5)[0] < .58) & (d2 < -.35), (np.abs(x) < .14) & (np.modf((z + 40) / 1.5)[0] < .58) & (foot > .7))
    a = np.where((line & (d < -.1))[..., None], ramp(np.clip(.2 + .7 * fine, 0, .999), RAMPS["line"]), a)
    # Pale curls scratched into the turf, larger toward the gate.
    r = np.random.RandomState(8)
    for cx, cz, size, hand in ((-5.6, 8.6, .8, 1), (-6.0, 4.0, 1.15, -1), (6.4, 9.2, .7, 1), (-4.4, 1.6, .75, 1), (7.0, 2.2, .7, -1), (3.0, -13.6, .6, 1), (-3.2, -13.4, .7, -1)):
        px, pz = x - cx, z - cz
        rr, ang = np.hypot(px, pz), np.arctan2(pz, px * hand) + r.uniform(0, TAU)
        step = size / 2.6
        band = np.abs(np.modf(rr / step + ang / TAU + 10)[0] - .5) * step
        mask = (band < .055 + .03 * (mid > .5)) & (rr < size) & (rr > .06) & (cell > .1)
        a = np.where(mask[..., None], np.array([198, 214, 208]) if cz > 0 else np.array([140, 176, 224]), a)
    return np.clip(a, 0, 255)

