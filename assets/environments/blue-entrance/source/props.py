"""Every mesh of the blue entrance kit. Repeated parts sit at the origin, the great ribbon is authored in place."""
import math

from mathutils import Matrix, Vector

from kit import TAU, Mesh, smooth, srgb, turn

V = Vector
END, LOW, RAMP = -7.72, -3.78, (-.02, -12.62)  # the descent starts at the threshold, see WALK in gate.js


def height(z):
    return LOW * min(1, max(0, (RAMP[0] - z) / (RAMP[0] - RAMP[1])))


def frame(x, y, z, at):
    return Matrix(((x[0], y[0], z[0], at[0]), (x[1], y[1], z[1], at[1]), (x[2], y[2], z[2], at[2]), (0, 0, 0, 1)))


def cool(t):
    return (t * .985, t * .995, t)


def warm(t):
    return (t, t * .985, t * .955)


def dash(m, at, size):
    """A yellow dash of the drawn road line, laid on the stone."""
    m.block(size, at, "line", 1.0, 0)


# --- The roll -----------------------------------------------------------------
# Local axes of a roll block: x along the road, +y toward the axis of the curl, z across. Width 1.5 m before scaling.
def ribbon_block(name, cut):
    """A slice of rolled road: two paving stones between raised kerbs."""
    m = Mesh(name)
    r = m.rng
    for z0, z1 in ((-.56, cut), (cut, .56)):
        m.block((.61, .36, z1 - z0 - .02), Matrix.Translation((0, -.03 + r.uniform(-.012, .012), (z0 + z1) / 2)), "pale", warm(r.uniform(.93, 1)), .045, .012)
    for s in (-1, 1):
        m.block((.62, .44, .185), Matrix.Translation((0, .0, s * .655)), "kerb", warm(r.uniform(.95, 1)), .05, .01)
    if name != "ribbon-c":  # two stones with a dash, one without
        dash(m, Matrix.Translation((0, .15, 0)), (.6, .05, .24))
        for s in (-1, 1):  # and along the rim, so the closed curl shows the line too
            dash(m, Matrix.Translation((0, 0, s * .745)), (.56, .13, .03))
    return m


def scale_block(name, tile, lean):
    """Blue slate between the bands. The outer face carries a fin, so the back of the road looks like a spine."""
    m = Mesh(name)
    r = m.rng
    m.block((.6, .15, 1.34), Matrix.Translation((0, .07, 0)), tile, cool(r.uniform(.94, 1)), .04, .014)
    m.block((.57, .15, 1.48), Matrix.Translation((.01, -.075, 0)), {"sky": "azure", "azure": "cobalt"}[tile], cool(1), .04, .014)
    m.block((.4, .2, .34), Matrix.Translation((.05, -.2, lean)) @ Matrix.Rotation(.5, 4, "Z"), "cobalt", cool(1), .05)
    return m


def eye():
    """Hub of the curl: a seed held by four pale claws."""
    m = Mesh("curl-eye")
    m.block((.5, .5, .62), Matrix.Rotation(math.pi / 4, 4, "Z"), "gold", 1.0, .17)
    for i in range(4):
        a = TAU * i / 4 + .4
        q = Matrix.Rotation(a, 4, "Z")
        m.block((.2, .5, .5), q @ Matrix.Translation((.44, .1, 0)) @ Matrix.Rotation(-.35, 4, "Z"), "kerb", 1.0, .05)
        m.block((.16, .3, .36), q @ Matrix.Translation((.3, .38, 0)) @ Matrix.Rotation(.5, 4, "Z"), "pale", 1.0, .05)
    return m


def deck(name, cuts):
    """Bridge slab. Its top is the walk line."""
    m = Mesh(name)
    r = m.rng
    xs = [-1.42, *cuts, 1.42]
    for a, b in zip(xs, xs[1:]):  # dark at the foot of the last step, pale at the edge of the next: a staircase in any light
        t = r.uniform(.8, .88)
        m.block((b - a - .02, .2, .17), Matrix.Translation(((a + b) / 2, -.102, .25)), "pale", tuple(.3 * v for v in cool(1)), 0, 0)
        m.block((b - a - .02, .2, .14), Matrix.Translation(((a + b) / 2, -.101, .095)), "pale", tuple(.42 * v for v in cool(1)), 0, 0)
        m.block((b - a - .02, .2, .18), Matrix.Translation(((a + b) / 2, -.1, -.065)), "pale", warm(t), 0, 0)
    m.block((2.84, .24, .17), Matrix.Translation((0, -.115, -.25)), "kerb", 1.0, .03, 0)
    for s in (-1, 1):
        m.block((.18, .24, .68), Matrix.Translation((s * 1.51, -.12, 0)), "kerb", 1.0, .04)
    if name == "deck-a":
        dash(m, Matrix.Translation((0, -.01, -.06)), (.26, .04, .54))
    m.block((2.5, .1, .5), Matrix.Translation((0, -.24, 0)), "azure", 1.0, .02)
    return m


# --- The great ribbon -----------------------------------------------------------
LIP = [(1.0, 0, 9.6), (2.5, 0, 7.3), (4.3, .1, 5.0), (5.35, 1.0, 2.9), (5.3, 2.9, 1.2), (4.0, 4.95, .2), (1.5, 6.12, -.4), (-1.35, 5.72, -.75), (-3.3, 4.25, -.92),
       (-3.78, 2.1, -.95), (-3.32, .25, -.95), (-2.0, -1.25, -.95)]
AXIS = V((.2, 2.0, -.6))


def curve(pts, f):
    n = len(pts) - 1
    i = min(int(f), n - 1)
    t = f - i
    p = [V(pts[max(0, min(n, i + k))]) for k in (-1, 0, 1, 2)]
    return .5 * (2 * p[1] + (p[2] - p[0]) * t + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * t * t + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * t ** 3)


def even(pts, step):
    fine = [curve(pts, k / 40) for k in range((len(pts) - 1) * 40 + 1)]
    run = [0]
    for a, b in zip(fine, fine[1:]):
        run.append(run[-1] + (b - a).length)
    n = round(run[-1] / step)
    out, k = [], 0
    for i in range(n + 1):
        s = run[-1] * i / n
        while k < len(run) - 2 and run[k + 1] < s:
            k += 1
        out.append(fine[k].lerp(fine[k + 1], (s - run[k]) / max(1e-9, run[k + 1] - run[k])))
    return out


def lip_frames(step=.66):
    pts = even(LIP, step)
    n = len(pts) - 1
    rows = []
    for i in range(n):
        a, b = pts[i], pts[i + 1]
        mid, t = (a + b) / 2, (b - a).normalized()
        want = (V((0, 1, 0)) * (1 - smooth(.18, .42, i / n)) + (AXIS - mid).normalized() * smooth(.12, .4, i / n))
        up = (want - t * want.dot(t)).normalized()
        rows.append((mid, t, up, t.cross(up), (b - a).length, (i + .5) / n))
    return rows


def lip():
    """The road leaves the ground, sweeps up the right side and over the gate: the outer turn of the curl."""
    m = Mesh("great-ribbon")
    r = m.rng
    for k, (mid, t, up, across, length, f) in enumerate(lip_frames()):
        wide = 2.3 - .95 * f
        q = frame(t, up, across, mid)
        sink = 1 - smooth(.1, .26, f)  # the foot lies in the ground, flush with the painted road
        if f > .13:
            cut = r.uniform(-.25, .25) * wide
            if k % 4 < 2:
                dash(m, q @ Matrix.Translation((0, .015 - sink * .02, 0)), (length * .95, .05, .24))
            for z0, z1 in ((-wide / 2 + .2, cut), (cut, wide / 2 - .2)):
                m.block((length * 1.03, .3, z1 - z0 - .02), q @ Matrix.Translation((0, -.14 - sink * .02 + r.uniform(-.01, .01), (z0 + z1) / 2)), "pale", warm(r.uniform(.92, 1)), .05, .015)
            for s in (-1, 1):
                if k % 4 < 2 and f > .2:
                    dash(m, q @ Matrix.Translation((0, -.11, s * (wide / 2 + .015))), (length * .95, .14, .03))
                m.block((length * 1.04, .42, .22), q @ Matrix.Translation((0, -.11 - sink * .08, s * (wide / 2 - .1))), "kerb", warm(r.uniform(.95, 1)), .055, .012)
        if f > .2:  # blue slate grows on the outside of the turn, thick at the right shoulder and thin at the end
            grow = smooth(.2, .4, f) * (1 - .55 * smooth(.55, .95, f))
            for j, (tile, w) in enumerate((("sky", 1.12), ("azure", 1.0), ("cobalt", .74), ("abyss", .5))):
                d = .3 * grow * (1.25 - j * .1)
                if d < .06 or (j == 3 and f > .62):
                    continue
                slip = r.uniform(-.06, .06)
                m.block((length * r.uniform(.96, 1.08), d + .03, wide * w * r.uniform(.94, 1.05)), q @ Matrix.Translation((slip, -.3 - (j + .5) * .3 * grow * 1.15, -.1 * j)), tile, cool(r.uniform(.92, 1)), .06, .03)
    return m


def coil(m, start, tangent, radius, turns, hand, thick, width, tile, step=.3, shrink=.16, at=None, layers=1, inner=None, bevel=.05):
    """Blocks along a tightening spiral in the xy plane. Returns the end point."""
    p, a = V((start[0], start[1], 0)), math.atan2(tangent[1], tangent[0])
    swept, total, rad = 0, turns * TAU, radius
    at = at or Matrix()
    r = m.rng
    while swept < total:
        f = swept / total
        d = min(step * (1 - .45 * f), rad * .8)
        bend = d / rad
        mid = p + V((math.cos(a + hand * bend / 2), math.sin(a + hand * bend / 2), 0)) * d / 2
        th = thick * (1 - .62 * f)
        q = at @ Matrix.Translation(mid) @ Matrix.Rotation(a + hand * bend / 2, 4, "Z")
        for k in range(layers):
            z = (k - (layers - 1) / 2) * width / layers
            m.block((d * 1.12, th * (1 - .12 * (k % 2)), width / layers * .98), q @ Matrix.Translation((0, 0, z + r.uniform(-.02, .02))), tile, cool(r.uniform(.92, 1)), min(bevel, th * .25), .012)
        if inner:
            m.block((d * 1.1, th * .22, width * 1.06), q @ Matrix.Translation((0, hand * th * .56, 0)), inner, warm(r.uniform(.94, 1)), 0, 0)
        p = p + V((math.cos(a + hand * bend / 2), math.sin(a + hand * bend / 2), 0)) * d
        a += hand * bend
        swept += bend
        rad = radius * (1 - shrink * swept / 1.0) if shrink * swept < .8 else rad
    return p


def spray(name, size, width):
    """A curl that breaks off the outside of the great ribbon, like foam off a wave."""
    m = Mesh(name)
    m.block((.7 * size, .5 * size, width * 1.1), Matrix.Translation((0, .1 * size, 0)), "azure", 1.0, .07)
    coil(m, (-.2 * size, .25 * size), (.5, 1), .62 * size, .95, -1, .4 * size, width, "sky", .3 * size, .15, inner="kerb")
    return m


# --- Crests: the wave cliffs behind the gate ----------------------------------------
def crest(name, tall, reach, radius, turns, base, tiles, band=True):
    """Tall layered cliff that leans over and curls. Every layer stops at its own height."""
    m = Mesh(name)
    r = m.rng
    path = [(-reach * .55, -7, 0), (-reach * .7, -2, 0), (-reach * .62, tall * .3, 0), (-reach * .3, tall * .68, 0), (reach * .2, tall * .95, 0)]
    pts = even(path, 1.25)
    n = len(pts) - 1
    for layer, (z, stop, tile) in enumerate(((-.95, .82, tiles[1]), (0, 1.0, tiles[0]), (1.0, .7, tiles[2]))):
        for i in range(round(n * stop)):
            a, b = pts[i], pts[i + 1]
            f = i / n
            t = (b - a).normalized()
            q = Matrix.Translation((a + b) / 2) @ Matrix.Rotation(math.atan2(t.y, t.x), 4, "Z")
            th = base * (1 - .62 * f) * r.uniform(.92, 1.08)
            m.block(((b - a).length * 1.06, th, 1.05 * r.uniform(.9, 1.1)), q @ Matrix.Translation((0, 0, z + r.uniform(-.08, .08))), tile, cool(r.uniform(.88, 1)), .14 if f > .25 else 0, .06)
            if band and layer == 1 and f > .22:
                m.block(((b - a).length * 1.04, .16, .72), q @ Matrix.Translation((0, -th * .5 - .02, 0)), "ice", 1.0, 0, 0)
    a, b = pts[-2], pts[-1]
    coil(m, b, b - a, radius, turns, -1, base * .4, 1.3, tiles[0], 1.0, .15, inner="ice" if band else None)
    return m


def far_ridge(name, waves):
    """Long breaking wave for the horizon: one low back that rises and rolls over."""
    m = Mesh(name, "far")
    r = m.rng
    x = -17
    for lift, w in waves:
        pts = even([(x, -9, 0), (x + w * .35, -5 + lift * .25, 0), (x + w * .8, lift * .7, 0), (x + w * 1.15, lift, 0)], 3.4)
        for i, (a, b) in enumerate(zip(pts, pts[1:])):
            f = i / (len(pts) - 1)
            t = (b - a).normalized()
            th = w * (.95 - .55 * f)
            m.block(((b - a).length * 1.12, th, 3), Matrix.Translation((a + b) / 2) @ Matrix.Rotation(math.atan2(t.y, t.x), 4, "Z"), "sky", cool(r.uniform(.93, 1)), 0, .2)
        coil(m, pts[-1], pts[-1] - pts[-2], w * .42, .9, -1, w * .4, 2.6, "sky", 2.2, .15, bevel=0)
        x += w * 1.25
    return m


def great_curl():
    """The far landmark: the road stands up out of the mist and rolls over, five times a hero's height."""
    m = Mesh("great-curl")
    r = m.rng
    x, base, top, rad = 5.7, -10, .6, 5.7
    for i in range(9):
        y = base + (top - base) * (i + .5) / 9
        for dx, w, tile, d in ((0, .95, "pale", 2.3), (.78, .7, "azure", 2.6), (1.35, .6, "cobalt", 2.1)):
            m.block((1.2, w, d), Matrix.Translation((x + dx, y, r.uniform(-.05, .05))) @ Matrix.Rotation(math.pi / 2, 4, "Z"), tile, cool(r.uniform(.92, 1)), .08, .03)
    a, p, swept, total, turn_, deep_ = math.pi / 2, V((x, top, 0)), 0, 2.3 * TAU, 0, 2.3
    while swept < total:
        f = swept / total
        q = rad * (1 - .062 * swept)
        d = max(.42, 1.15 * (1 - .6 * f))
        bend = d / q
        mid = p + V((math.cos(a + bend / 2), math.sin(a + bend / 2), 0)) * d / 2
        k = 1 - .55 * f
        at = Matrix.Translation(mid) @ Matrix.Rotation(a + bend / 2, 4, "Z")
        for off, w, tile, deep in ((0, .95, "pale", 2.3), (-.78, .7, "azure", 2.6), (-1.35, .6, "cobalt", 2.1)):
            if off < -1 and f > .45:
                continue
            m.block((d * (1.1 - off * .1), w * k, deep * (1 - .35 * f)), at @ Matrix.Translation((0, off * k, r.uniform(-.04, .04))), tile, cool(r.uniform(.92, 1)), .08, .02)
        if (turn_ := turn_ + 1) % 2:
            dash(m, at @ Matrix.Translation((0, 0, deep_ * (1 - .35 * f) / 2 + .02)), (d * .8, .13 * k + .06, .06))
        p += V((math.cos(a + bend / 2), math.sin(a + bend / 2), 0)) * d
        a += bend
        swept += bend
    m.eye = p + V((-math.sin(a), math.cos(a), 0)) * .75
    m.block((1.0, 1.0, 1.6), Matrix.Translation(m.eye) @ Matrix.Rotation(.78, 4, "Z"), "gold", 1.0, .25)
    return m


# --- Edges and undersides --------------------------------------------------------
LAYERS = (("ice", -.02, -.5, 0), ("sky", -.5, -1.15, .1), ("azure", -1.15, -2.15, -.05), ("cobalt", -2.15, -3.7, .12), ("abyss", -3.7, -5.8, -.12), ("abyss", -5.8, -8.4, -.45))


def cliff(name, shift, grassy=True):
    """Two metres of bank. The face looks toward +z, the lip of the ground is at y 0. Light leaves on top, deep blocks below."""
    m = Mesh(name)
    r = m.rng
    for k, (tile, y1, y0, out) in enumerate(LAYERS):
        cuts = [-1.14, r.uniform(-.45, .45), 1.14] if k % 2 == shift % 2 else [-1.14, r.uniform(-.7, -.2), r.uniform(.25, .75), 1.14]
        for a, b in zip(cuts, cuts[1:]):
            push = out + r.uniform(-.1, .12)
            m.block((b - a - .03, y1 - y0 - .02, 1.1), Matrix.Translation(((a + b) / 2, (y0 + y1) / 2, -.55 + push)) @ Matrix.Rotation(r.uniform(-.05, .05), 4, "Y"),
                    tile, cool(r.uniform(.9, 1)), .09 if k < 3 else 0, .035, skip=lambda n: n.z < -.8 or (k > 0 and n.y > .9 and k > 3), top="turf" if k == 0 and grassy else None)
    return m


def under_spire(name, seed, long):
    """Hanging root of the bank: rolled leaves that end in a curl."""
    m = Mesh(name)
    r = m.rng
    y = 0
    for k, tile in enumerate(("abyss", "under", "under", "under")):
        h = long * (.36, .28, .2, .16)[k]
        w = 1.9 * (1, .74, .5, .3)[k]
        m.block((w * r.uniform(.9, 1.1), h, w * r.uniform(.8, 1)), Matrix.Translation((r.uniform(-.1, .1), y - h / 2, r.uniform(-.1, .1))) @ Matrix.Rotation(r.uniform(-.3, .3), 4, "Y"), tile, cool(r.uniform(.85, 1)), .16 if k == 3 else 0, .06)
        y -= h - .05
    coil(m, (0, y + .1), (.1, -1), .5, .8, 1 if seed else -1, .34, .4, "under", .3, .16, bevel=0)
    return m


def abutment():
    """Mouth of the bridge drawer: a pale sill over a dark slot in the bank."""
    m = Mesh("bridge-drawer")
    m.block((3.6, .16, .5), Matrix.Translation((0, -.085, -.2)), "kerb", 1.0, .035, 0, skip=lambda n: n.y < -.9)
    for s in (-1, 1):
        m.block((.42, .95, .62), Matrix.Translation((s * 1.9, -.47, -.14)), "pale", .97, .06)
        m.block((.5, .22, .7), Matrix.Translation((s * 1.9, .02, -.14)), "kerb", 1.0, .06)
    m.block((3.5, .3, .5), Matrix.Translation((0, -.82, -.2)), "azure", 1.0, .05)
    m.face([(-1.7, -.16, -.16), (-1.7, -.68, -.16), (1.7, -.68, -.16), (1.7, -.16, -.16)], tile="abyss", tint=(.2, .22, .4))
    return m


def descent_wall():
    """Side of the cutting, 1.3 m long. Its courses and its top are level, so the falling path shows against it. y 0 is the terrace."""
    m = Mesh("descent-wall")
    r = m.rng
    m.block((.72, .26, 1.32), Matrix.Translation((0, .3, 0)), "kerb", 1.0, .06, .01)
    y = .17
    for k, tile in enumerate(("pale", "sky", "ice", "azure", "sky", "cobalt")):
        h = .34 if k == 0 else .74
        cut = r.uniform(-.25, .25)
        for a, b in ((-.65, cut), (cut, .65)):
            m.block((.56 + r.uniform(-.04, .04), h - .03, b - a - .03), Matrix.Translation((0, y - h / 2, (a + b) / 2)), tile, cool(r.uniform(.9, 1)), .05, .012)
        y -= h
    m.block((.56, 1.6, 1.3), Matrix.Translation((0, y - .8, 0)), "abyss", 1.0, 0)
    return m


# --- Well ----------------------------------------------------------------------
def tread():
    """One step of the road that curls down the well. x along the road, z across, 1.4 m wide."""
    m = Mesh("well-tread")
    m.block((.86, .22, .98), Matrix.Translation((0, -.11, 0)), "pale", 1.0, .05, .01)
    dash(m, Matrix.Translation((0, -.005, 0)), (.56, .04, .2))
    for s in (-1, 1):
        m.block((.87, .3, .2), Matrix.Translation((0, -.11, s * .6)), "kerb", 1.0, .05, .01)
    return m


def riser():
    """Blue pillar under a step. It darkens with depth and has no bottom."""
    m = Mesh("well-riser")
    r = m.rng
    y = -.2
    for tile, h, w in (("sky", .7, 1), ("azure", 1.3, .96), ("cobalt", 2.2, 1.03), ("abyss", 5, .94)):
        m.block((.9 * w, h + .04, 1.36 * w), Matrix.Translation((r.uniform(-.03, .03), y - h / 2, r.uniform(-.05, .05))), tile, 1.0, .08 if h < 1 else 0, .03, skip=lambda n: n.y < -.9)
        y -= h
    return m


# --- Landmarks and dressing -------------------------------------------------------
def shell(name, size, tile, band):
    """A small stone curl. The same figure as the gate, at knee height."""
    m = Mesh(name)
    coil(m, (-.55 * size, -.12), (-.2, 1), .62 * size, 1.55, -1, .34 * size, .34 * size, tile, .26 * size, .1, inner=band)
    return m


def fallen_arc():
    """A broken piece of an older road, half sunk."""
    m = Mesh("fallen-arc")
    r = m.rng
    for i in range(7):
        a = .25 + i * .3
        q = Matrix.Translation((math.cos(a) * 2.1, math.sin(a) * 2.1 - .9, 0)) @ Matrix.Rotation(a + math.pi / 2, 4, "Z")
        end = i in (0, 6)
        m.block((.6, .34, r.uniform(.5, .8) if end else 1.0), q, "worn", warm(r.uniform(.92, 1)), .06, .03)
        for s in (-1, 1):
            if not end or s > 0:
                m.block((.62, .42, .2), q @ Matrix.Translation((0, 0, s * .6)), "kerb", warm(.95), .05, .02)
        m.block((.6, .2, 1.2), q @ Matrix.Translation((0, -.28, 0)), "azure", 1.0, .05, .03)
    return m


def boulder(name, size, tile):
    m = Mesh(name)
    m.rock(size, Matrix.Translation((0, size[1] * .3, 0)), tile, 1.0, .16, 1, top="moss")
    return m


def leaves():
    """Loose slate leaves, stacked."""
    m = Mesh("slate-leaves")
    r = m.rng
    y = 0
    for i, tile in enumerate(("azure", "sky", "ice", "sky")):
        m.block((1.1 - i * .16, .13, .8 - i * .1), Matrix.Translation((r.uniform(-.1, .1), y + .065, r.uniform(-.1, .1))) @ Matrix.Rotation(r.uniform(-.5, .5), 4, "Y"), tile, 1.0, .04, .02)
        y += .125
    return m


def kerb(name, long, tile="kerb"):
    m = Mesh(name)
    m.block((long, .3, .3), Matrix.Translation((0, .04, 0)), tile, 1.0, .06, .02)
    return m


def fern_joint():
    """One joint of a guard fern. y is along the stem, the joint pivots at the origin."""
    m = Mesh("fern-joint")
    m.tube([(0, -.02, 0), (0, .17, 0), (0, .36, 0)], [.1, .088, .092], 6, 2, "fern", 1.0, .03)
    for s in (-1, 1):
        m.block((.05, .2, .15), Matrix.Translation((.03, .2, s * .13)) @ Matrix.Rotation(s * .55, 4, "X"), "turf", 1.0, 0)
    m.block((.07, .3, .1), Matrix.Translation((-.09, .18, 0)), "ice", 1.0, 0)
    return m


def fern_bud():
    """Lamp at the end of a guard fern."""
    m = Mesh("fern-bud", "glow")
    m.block((.2, .24, .2), Matrix.Rotation(math.pi / 4, 4, "Y"), "white", (1, .86, .5), .07)
    return m


def fern_foot():
    m = Mesh("fern-foot")
    m.block((.5, .22, .5), Matrix.Translation((0, .06, 0)) @ Matrix.Rotation(.4, 4, "Y"), "kerb", 1.0, .07, .02)
    m.block((.32, .2, .32), Matrix.Translation((0, .22, 0)), "azure", 1.0, .06, .02)
    return m


def up(p):
    return (0.0, 1.0, 0.0)


def curl_grass(name, blades, h, tint):
    """Turf blades. The tall ones roll over at the tip."""
    m = Mesh(name, "foliage", up)
    r = m.rng
    lo, hi = V(srgb(tint[0])), V(srgb(tint[1]))
    for i in range(blades):
        a = TAU * i / blades + r.uniform(-.3, .3)
        k = h * r.uniform(.65, 1)
        side, out = V((-math.sin(a), 0, math.cos(a))), V((math.cos(a), 0, math.sin(a)))
        p, d, w = out * .05, .25, .026
        pts = [(p - side * w, p + side * w, 0)]
        steps = 5 if h > .3 else 3
        for s in range(1, steps + 1):
            d += (.62 if h > .3 and s > 2 else .22)
            p = p + (V((0, 1, 0)) * math.cos(d) + out * math.sin(d)) * k / steps
            pts.append((p - side * w * (1 - s / steps * .7), p + side * w * (1 - s / steps * .7), s / steps))
        for (a0, b0, f0), (a1, b1, f1) in zip(pts, pts[1:]):
            c0, c1 = lo.lerp(hi, f0), lo.lerp(hi, f1)
            m.face([a0, b0, b1, a1], [(0, 0)] * 4, "white", (tuple(c0), tuple(c0), tuple(c1), tuple(c1)), [f0 ** 2, f0 ** 2, f1 ** 2, f1 ** 2])
    return m


def bell():
    """Pale hooked flower."""
    m = curl_grass("bell-flower", 3, .42, (0x1F5A78, 0x3F96A4))
    m.name = "bell-flower"
    for f in list(m.faces)[4::5]:
        c = f[0][2]
        w, pale, core = .055, tuple(srgb(0xFFF8E2)), tuple(srgb(0xF3C96B))
        for i in range(4):
            a, b = TAU * i / 4, TAU * (i + 1) / 4
            m.face([c, c + V((math.cos(a) * w, -.07, math.sin(a) * w)), c + V((math.cos(b) * w, -.07, math.sin(b) * w))], [(0, 0)] * 3, "white", (core, pale, pale), [1, 1, 1])
    return m


def flake():
    """Chip of pale slate that hangs in the air of the gap."""
    m = Mesh("drift-flake", "glow")
    m.block((.13, .03, .09), Matrix.Rotation(.3, 4, "X"), "white", (.93, .95, .88), 0)
    return m


# --- Banks -----------------------------------------------------------------------
def edges(z):
    """Left and right rim of the ground at z, for both banks."""
    if z > -1:
        k = min(1, max(0, (z + .05) / 4.5))
        tail = min(1, max(0, (z - 9.5) / 4))
        left = -(4.3 + 3.6 * math.sin(k * math.pi / 2) - 3.6 * tail ** 1.6)
        right = 4.5 + 3.7 * math.sin(k * math.pi / 2) - 3.4 * tail ** 1.6
        return left + .22 * math.sin(z * 1.7), right + .2 * math.sin(z * 2.1 + 1)
    k = min(1, max(0, (-8.6 - z) / 4))
    w = 2.9 + 1.7 * k * k * (3 - 2 * k)
    tip = min(1, max(0, (-13.4 - z) / 3.05))
    w *= math.sqrt(max(.0, 1 - tip ** 2.4 * .82))
    return -w - .12 * math.sin(z * 1.9), w + .12 * math.sin(z * 2.3)


FRONT, BACK = (0.0, 13.2), (-16.45, END)


def bed(z):
    """Ground beside and under the stairs: just below the treads."""
    return height(z) - (.12 * min(1, (z - RAMP[1]) / .35) if RAMP[1] < z < -1 else 0)


def ground():
    m = Mesh("ground", "ground")
    for z0, z1 in (FRONT, BACK):
        n = round((z1 - z0) / .5)
        zs = sorted({round(z0 + (z1 - z0) * i / n, 4) for i in range(n + 1)} | {z for z in RAMP if z0 < z < z1})  # exact at the creases
        for a, b in zip(zs, zs[1:]):
            la, ra, lb, rb = *edges(a), *edges(b)
            for i in range(6):
                f, g = i / 6, (i + 1) / 6
                if i in (0, 5):  # a short skirt closes the joint with the cliffs
                    p, q = ((la, a), (lb, b)) if i == 0 else ((rb, b), (ra, a))
                    m.face([(p[0], bed(p[1]), p[1]), (p[0], bed(p[1]) - .6, p[1]), (q[0], bed(q[1]) - .6, q[1]), (q[0], bed(q[1]), q[1])])
                m.face([(la + (ra - la) * f, bed(a), a), (lb + (rb - lb) * f, bed(b), b), (lb + (rb - lb) * g, bed(b), b), (la + (ra - la) * g, bed(a), a)])
    return m


def rim(which):
    """Points round one bank, 2 m apart, with the outward yaw of each stretch."""
    z0, z1 = FRONT if which else BACK
    zs = [z0 + (z1 - z0) * i / 60 for i in range(61)]
    loop = [V((edges(z)[1], 0, z)) for z in zs[::-1]] + [V((edges(z)[0], 0, z)) for z in zs]
    loop.append(loop[0])
    run = [0]
    for a, b in zip(loop, loop[1:]):
        run.append(run[-1] + (b - a).length)
    n = round(run[-1] / 1.95)
    pts, k = [], 0
    for i in range(n + 1):
        s = run[-1] * i / n
        while k < len(run) - 2 and run[k + 1] < s:
            k += 1
        pts.append(loop[k].lerp(loop[k + 1], (s - run[k]) / max(1e-9, run[k + 1] - run[k])))
    out = []
    centre = V((0, 0, (z0 + z1) / 2))
    for a, b in zip(pts, pts[1:]):
        d = (b - a).normalized()
        nrm = V((d.z, 0, -d.x))
        mid = (a + b) / 2
        if nrm.dot(mid - centre) < 0:
            nrm = -nrm
        out.append((mid, math.atan2(nrm.x, nrm.z)))
    return out
