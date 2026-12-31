"""The five parts of the hut. The alpha of the colour is a note for the shader: SHELL is cut off when the roof lifts, FACE is the front and is cut lower, WALL opens only in front of a hero, STAY is always there."""
import math

import layout as L
from kit import TAU, Mesh, V, turn
from shapes import T, antenna, beam, disc, ring, run, shingles

STAY, SHELL, FACE, WALL = 0, .25, .5, .75
LIGHT, AMBER = (1.0, .80, .38), (1.0, .60, .20)
line = lambda pts, y: next(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) for a, b in zip(pts, pts[1:]) if a[1] <= y <= b[1])  # half width at a height


def note(m, value, start=0):
    for f in m.faces[start:]:
        f[4][:] = [value] * len(f[0])


def plank_wall(m, z, tile, half, y0=0, y1=6.5, wide=.42, holes=(), tint=(.86, 1.04), out=1):
    """Upright boards that fill a gable."""
    r, x = m.rng, -half(0)
    while x < half(0):
        w = min(wide * r.uniform(.8, 1.25), half(0) - x)
        a, b = x + .012, x + w - .012
        ya = max((y for y in [k * .05 for k in range(int(y1 / .05))] if half(y) >= abs(a)), default=0)
        yb = max((y for y in [k * .05 for k in range(int(y1 / .05))] if half(y) >= abs(b)), default=0)
        cuts = [(y0, None)]
        for hx, hy0, hy1, hw in holes:
            if abs((a + b) / 2 - hx) < hw:
                cuts = [(y0, hy0), (hy1, None)]
        for lo, hi in cuts:
            ta, tb = (hi, hi) if hi is not None else (ya, yb)
            if max(ta, tb) <= lo + .05:
                continue
            k, d = r.uniform(*tint), r.uniform(-.02, .02)
            pts = [V((a, lo, z + d)), V((b, lo, z + d)), V((b, max(lo, tb), z + d)), V((a, max(lo, ta), z + d))]
            m.face(pts if out > 0 else pts[::-1], [(p.y, p.x) for p in (pts if out > 0 else pts[::-1])], tile, k)
        x += w


def shell():
    """The roof, the lining and the front."""
    m = Mesh("shell")
    r = m.rng
    for s in (-1, 1):
        shingles(m, L.ROOF, -8.25, .8, s, holes=[(3.55, -2.35, .55, .62), (3.55, -5.6, .55, .62)])
        pts = L.LINING
        z = -7.7
        while z < -.1:
            e = min(-.1, z + r.uniform(.42, .62))
            for a, b in zip(pts, pts[1:]):
                q = [V((s * a[0], a[1], z)), V((s * a[0], a[1], e - .02)), V((s * b[0], b[1], e - .02)), V((s * b[0], b[1], z))]
                m.face(q if s > 0 else q[::-1], [(p.y, p.z) for p in (q if s > 0 else q[::-1])], "wood", r.uniform(.72, .92))
            z = e
        for z in (-2.35, -5.6):  # a small roof window on each side
            at = T((s * 2.62, 3.3, z))
            for dz in (-.62, .62):
                m.block((.95, 1.15, .14), at @ T((0, .02, dz)), "beam", 1.2, .03, .01)
            # the bars lie on the glass: the light shows from above too
            m.block((.95, .08, .1), at @ T((0, .62, 0)), "beam", 1.3, .02)
            m.block((.1, .08, 1.2), at @ T((0, .62, 0)), "beam", 1.3, .02)
            m.block((1.0, .14, 1.36), at @ T((.02, -.52, 0)), "beam", 1.1, .03, .01)
        # boards along the edge of the roof, in front and at the back
        for z, w in ((.86, .3), (-8.3, .26)):
            pts = [(L.ROOF[0][0] + .1, .1), *[(x + .08, y + .1) for x, y in L.ROOF[1:-1]], (0, L.ROOF[-1][1] + .22)]
            for a, b in zip(pts, pts[1:]):
                beam(m, (s * a[0], a[1], z), (s * b[0], b[1], z), .16, "beam", 1.5, w)
        antenna(m, s, 7.35, .84, .95)
    for k in range(13):  # the ridge
        m.block((.52, .2, .72), T((0, 7.2 + r.uniform(-.02, .03), -8.1 + k * .72)) @ turn(r.uniform(-.05, .05)), "rust", r.uniform(.9, 1.1), .05, .015)
    note(m, SHELL)
    start = len(m.faces)
    half = lambda y: line(L.LINING, min(max(y, 0), 6.49)) + .12
    # the pale front, with holes for the door and the windows
    ys = [0, .4, .8, 1.2, 1.6, 2.0, 2.4, 2.8, 3.3, 3.8, 4.3, 4.8, 5.4, 6.0, 6.5]
    for a, b in zip(ys, ys[1:]):
        xa, xb = half(a), half(b)
        n = max(1, round(xa / .8))
        for s in (-1, 1):
            for i in range(n):
                p = [(xa * i / n, a), (xa * (i + 1) / n, a), (xb * (i + 1) / n, b), (xb * i / n, b)]
                q = [V((s * x, y, -.12)) for x, y in p]
                m.face(q if s > 0 else q[::-1], None, "pale", r.uniform(.94, 1.03))
                m.face((q[::-1] if s > 0 else q) and [V((v.x, v.y, -.2)) for v in (q[::-1] if s > 0 else q)], None, "wood", .8)
    for s in (-1, 1):  # timbers: the triangle again, smaller
        beam(m, (s * 3.72, 0, -.06), (s * 3.2, 1.25, -.06), .2); beam(m, (s * 3.2, 1.25, -.06), (s * 2.12, 2.75, -.06), .2); beam(m, (s * 2.12, 2.75, -.06), (0, 6.2, -.06), .2)
        beam(m, (s * 1.42, 0, -.04), (s * 1.42, 2.7, -.04), .24, "beam", 1.1)
        x, y = s * 2.3, 1.22  # the small windows
        for dx, dy, w, h in ((0, .42, 1.0, .13), (0, -.42, 1.1, .16), (-.44, 0, .12, .8), (.44, 0, .12, .8), (0, 0, .07, .76), (0, 0, .76, .07)):
            m.block((w, h, .16), T((x + dx, y + dy, -.03)), "beam", 1.3, .02)
        m.block((.3, 1.4, .34), T((s * 1.27, 1.72, -.02)), "beam", 1.55, .04, .01)
    m.block((3.0, .28, .38), T((0, 2.5, -.02)), "beam", 1.7, .05, .01)
    m.block((5.0, .26, .3), T((0, 2.72, -.02)), "beam", 1.25, .04, .01)
    m.block((3.1, .2, .5), T((0, 2.5, .1)), "beam", 1.0, .04, .01)
    # the wreath: green leaves round the high window, and a red bow
    at = T((0, 4.12, .02))
    ring(m, at, .86, .2, 20, (.32, .36, .26), "leaf", 1.1, .03, .4)
    ring(m, at @ T((0, 0, .1)), .8, .2, 14, (.2, .24, .2), "leaf", 1.35, .03, .7)
    for k in range(9):
        a = TAU * k / 9 + .3
        m.block((.12, .12, .12), at @ T((math.cos(a) * .86, math.sin(a) * .86, .2)) @ turn(a), "white", (1, .16, .12) if k % 2 else (1, .8, .2), .03)
    for s in (-1, 1):
        m.block((.42, .3, .16), at @ T((s * .27, -.86, .22)) @ turn(0, 0, s * .5), "white", (.92, .1, .12), .07)
        m.block((.18, .46, .1), at @ T((s * .17, -1.18, .2)) @ turn(0, 0, s * .35), "white", (.78, .07, .11), .03)
    m.block((.2, .2, .22), at @ T((0, -.84, .26)), "white", (1, .22, .18), .05)
    m.block((.07, 1.5, .08), at @ T((0, 0, .0)), "beam", 1.2, 0); m.block((1.5, .07, .08), at, "beam", 1.2, 0)
    note(m, FACE, start)
    return m


def shell_light():
    m = Mesh("shell-light", "glow")
    disc(m, T((0, 4.12, -.07)), .8, "white", LIGHT, 14)
    for s in (-1, 1):
        m.block((.8, .74, .03), T((s * 2.3, 1.22, -.09)), "white", LIGHT, 0)
    note(m, FACE)
    start = len(m.faces)
    for s in (-1, 1):
        for z in (-2.35, -5.6):
            m.block((.84, 1.12, 1.12), T((s * 2.64, 3.34, z)), "white", LIGHT, 0)
    pts = [(L.ROOF[0][0] + .1, .1), *[(x + .08, y + .1) for x, y in L.ROOF[1:-1]], (0, L.ROOF[-1][1] + .22)]
    colours = ((1, .25, .2), (1, .82, .25), (.3, .9, .45), (.35, .7, 1), (1, .5, .85))
    for s in (-1, 1):  # coloured balls of light along the edge of the roof, as on Logan's trees
        for k, (p, d) in enumerate(run(pts, .66)[0]):
            m.block((.2, .2, .2), T((s * (p.x - .02), p.y - .14 - .05 * (k % 2), 1.0)) @ turn(k, .5), "white", colours[k % 5], .06)
    note(m, SHELL, start)
    return m


def leaf_of_door(name, s):
    """One half of the door. Its hinge is x 0. It is dark on the outside, like the black square on the drawing."""
    m = Mesh(name)
    r = m.rng
    w, h = L.DOOR["width"] / 2 - .02, L.DOOR["height"] - .04
    for k in range(4):
        m.block((w / 4 - .014, h, .1), T((-s * w * (k + .5) / 4, h / 2 + .02, 0)), "under", r.uniform(1.2, 1.5), .02)
    for y in (.42, 1.72):
        m.block((w * .94, .13, .15), T((-s * w / 2, y, 0)), "beam", 1.5, .02)
    m.block((.1, .26, .26), T((-s * (w - .16), 1.08, 0)), "straw", 1.1, .03)
    note(m, FACE)
    return m


def inside():
    m = Mesh("inside")
    r = m.rng
    # floor boards
    x = -3.95
    while x < 3.94:
        w = min(r.uniform(.4, .56), 3.95 - x)
        z = -7.62
        while z < .02:
            e = min(.03, z + r.uniform(1.5, 2.7))
            if .03 - e < .5:
                e = .03
            m.block((w - .016, .05, e - z - .016), T((x + w / 2, -.025, (z + e) / 2)), "wood", tuple(c * r.uniform(.98, 1.2) for c in (1.16, 1.14, 1.1)), .008, 0, skip=lambda n: n.y < .3)
            z = e
        x += w
    m.face([V((-4, -.05, .03)), V((4, -.05, .03)), V((4, -.05, -7.7)), V((-4, -.05, -7.7))], None, "under", .5)
    # back wall, with a round window high up
    half = lambda y: line(L.LINING, min(max(y, 0), 6.49))
    start = len(m.faces)
    plank_wall(m, L.BACK, "wood", half, tint=(.80, 1.0))
    for y in (1.3, 3.0, 4.6):
        for s in (-1, 1):
            beam(m, (s * .55, y, L.BACK + .07), (s * (half(y) - .02), y, L.BACK + .07), .2, "beam", 1.2)
    for s in (-1, 1):
        for a, b in zip(L.LINING, L.LINING[1:]):
            beam(m, (s * (a[0] - .08), a[1], L.BACK + .08), (s * (b[0] - .08), b[1], L.BACK + .08), .2, "beam", 1.25)
    note(m, WALL, start)
    for s in (-1, 1):  # the edge that shows when the roof is off
        for k in range(5):
            m.block((.62, .1, 1.42), T((s * 3.62, L.CUT - .04, -7.0 + k * 1.44)), "beam", r.uniform(1.3, 1.6), .025, .008)
        beam(m, (s * 3.95, 0, -.16), (s * 3.95, .5, -.16), .3, "beam", 1.3)
        m.block((3.95 - 1.3, .1, .3), T((s * (1.3 + 3.95) / 2, L.FRONT_CUT - .03, -.14)), "beam", 1.5, .02)
        # short posts always stay, so that both cameras find the way out
        m.block((.32, 1.0, .36), T((s * 1.27, .5, -.02)), "beam", 1.6, .04, .01)
        m.block((.4, .1, .44), T((s * 1.27, 1.03, -.02)), "straw", 1.1, .03, .01)
    m.block((2.3, .05, .7), T((0, -.012, .22)), "slate", 1.2, .02, .01)
    # the mat: an arrow to the door
    m.face([V((-.8, .012, -1.5)), V((-.8, .012, -.75)), V((0, .012, -.3)), V((.8, .012, -.75)), V((.8, .012, -1.5))], None, "cloth", (.30, .58, .82))
    m.face([V((-.5, .02, -1.4)), V((-.5, .02, -.88)), V((0, .02, -.56)), V((.5, .02, -.88)), V((.5, .02, -1.4))], None, "cloth", (.96, .86, .55))
    hearth(m)
    rug(m)
    for b, c, d in zip(L.BEDS, ((.98, .42, .16), (.62, .36, .92)), ((1, .78, .3), (.92, .84, 1))):
        bed(m, b["x"], b["z"], c, d)
    basket(m)
    table(m)
    branch(m)
    return m


def hearth(m):
    r, first = m.rng, len(m.faces)
    x0, z0 = 0, -7.0
    def stones(x, y, z, w, h, d, n):
        for k in range(n):
            m.block((w / n - .02, h - .02, d), T((x - w / 2 + w * (k + .5) / n, y + h / 2, z)), "stone" if r.random() < .7 else "slate", r.uniform(.82, 1.08), .05, .014)
    for i, (y, h) in enumerate(((0, .34), (.34, .32), (.66, .3))):
        for s in (-1, 1):
            stones(s * .92, y, z0, .66, h, 1.1, 2 if i % 2 else 1)
    stones(0, .96, z0, 2.5, .3, 1.12, 5)
    m.block((2.5, .16, 1.3), T((0, .0, z0 + .06)), "slate", 1.0, .04, .01)
    m.block((1.2, .9, .1), T((0, .5, z0 - .5)), "under", .7, 0)
    m.block((2.9, .16, 1.34), T((0, 1.34, z0 + .02)), "beam", 1.6, .04, .01)
    for k in range(13):  # the chimney goes up through the roof
        y, w = 1.42 + k * .6, max(1.0, 1.7 - k * .1)
        stones(0, y, -7.42, w, .6, .62, 2 + (k % 2))
    for x in (-.52, .52):  # two pegs for the pickaxe, over a dark board
        m.block((.12, .12, .3), T((x, 1.86, -6.98)) @ turn(0, -.3), "straw", 1.15, .02)
    m.block((1.62, .74, .07), T((0, 2.04, -7.08)), "beam", 1.0, .03)
    for x, c in ((-1.05, (.3, .8, .9)), (1.08, (.95, .45, .7))):  # two cups
        m.block((.2, .24, .2), T((x, 1.54, -6.85)), "white", c, .04)
    for k in range(4):
        m.tube([(-.42 + .1 * k, .16 + .07 * (k % 2), z0 + .3), (.40 - .12 * k, .2 + .07 * (k % 2), z0 + .12)], [.085, .075], 6, 1, "beam", 1.2, .04)
    note(m, WALL, first)


def rug(m):
    """A round rug: a moth with open wings. Its wings are the two places to heal."""
    c = V((0, 0, -4.75))
    disc_flat = lambda x, z, rx, rz, y, tile, tint, n=20: m.face([V((x + math.sin(TAU * k / n) * rx, y, z + math.cos(TAU * k / n) * rz)) for k in range(n)], None, tile, tint)
    disc_flat(0, c.z, 1.75, 1.28, .010, "cloth", (.80, .24, .20), 24)
    disc_flat(0, c.z, 1.62, 1.15, .016, "cloth", (.98, .84, .55), 24)
    for s, a, b in ((-1, (.98, .48, .20), (1, .80, .36)), (1, (.60, .36, .90), (.86, .72, 1))):
        disc_flat(s * .74, c.z - .18, .68, .62, .024, "cloth", a, 14)
        disc_flat(s * .56, c.z + .56, .42, .38, .028, "cloth", a, 12)
        disc_flat(s * .78, c.z - .2, .36, .33, .032, "cloth", b, 12)
        disc_flat(s * .80, c.z - .2, .16, .15, .038, "cloth", (.18, .12, .24), 8)
    disc_flat(0, c.z + .05, .13, .66, .040, "cloth", (.30, .20, .26), 10)


def bed(m, x, z, colour, light):
    r = m.rng
    for sx in (-1, 1):
        for sz in (-1, 1):
            m.block((.15, .62 if sz < 0 else .5, .15), T((x + sx * .54, .3, z + sz * 1.06)), "beam", 1.4, .03)
    m.block((1.2, .24, 2.2), T((x, .3, z)), "wood", 1.0, .03, .01)
    m.block((1.2, .72, .13), T((x, .62, z - 1.1)), "wood", 1.12, .07, .01)
    m.block((1.12, .2, 2.05), T((x, .5, z + .02)), "cloth", 1.0, .07, .01)
    m.block((1.2, .2, 1.4), T((x, .56, z + .36)), "cloth", colour, .07, .015)
    for i in range(3):  # a quilt with patches
        for j in range(3):
            if (i + j) % 2 == 0:
                m.block((.3, .02, .34), T((x - .36 + .36 * i, .665, z - .06 + .42 * j)), "cloth", light, .0)
    m.block((.8, .2, .42), T((x, .68, z - .76)) @ turn(r.uniform(-.1, .1), .12), "white", (.97, .95, .92), .08, .02)


def basket(m):
    """A big round basket for Nubby: two green cushions, space for two."""
    b = L.BASKET
    for y, rad in ((.1, .74), (.24, .82), (.38, .86)):
        for k in range(18):
            a = TAU * (k + (y > .2) * .5) / 18
            m.block((.32, .16, .13), T((b["x"] + math.sin(a) * rad, y, b["z"] + math.cos(a) * rad)) @ turn(a), "straw", m.rng.uniform(.8, 1.08), .04, .01)
    for n, c in zip(L.NUBBY, ((.36, .80, .30), (.56, .60, .64))):
        m.block((.72, .2, .72), T((n["x"], .2, n["z"])) @ turn(.6), "cloth", c, .09, .02)


def table(m):
    b = L.TABLE
    m.tube([(b["x"], 0, b["z"]), (b["x"], .5, b["z"])], [.2, .16], 7, 2, "beam", 1.4, .05)
    pts = [V((b["x"] + math.sin(TAU * k / 12) * .6, .58, b["z"] + math.cos(TAU * k / 12) * .6)) for k in range(12)]
    m.face(pts, None, "wood", 1.1)
    for a, c in zip(pts, pts[1:] + pts[:1]):
        m.face([a - V((0, .1, 0)), c - V((0, .1, 0)), c, a], None, "wood", .8)
    m.block((.34, .1, .34), T((b["x"] - .12, .63, b["z"] + .1)), "white", (.95, .93, .86), .03)
    m.block((.2, .16, .2), T((b["x"] - .12, .73, b["z"] + .1)), "ember", 1.15, .05)
    m.block((.16, .2, .16), T((b["x"] + .27, .68, b["z"] - .16)), "white", (.4, .75, .95), .03)


def branch(m):
    """Old branches on the back wall: the moths like to sit there."""
    start = len(m.faces)
    for s in (-1, 1):
        z = L.BACK + .24
        m.tube([(s * .8, 2.2, z), (s * 1.3, 2.55, z + .12), (s * 1.75, 2.5, z + .2), (s * 2.25, 2.1, z + .1)], [.12, .1, .07, .04], 6, 8, "beam", 1.5, .08)
        m.tube([(s * 1.3, 2.55, z + .12), (s * 1.5, 3.1, z + .16), (s * 1.42, 3.6, z + .1)], [.08, .06, .03], 5, 5, "beam", 1.5, .08)
        m.tube([(s * .72, 3.5, z), (s * 1.05, 4.0, z + .14), (s * .85, 4.5, z + .1)], [.09, .06, .03], 5, 5, "beam", 1.5, .08)
    note(m, WALL, start)


def inside_light():
    m = Mesh("inside-light", "glow")
    m.block((1.12, .1, .7), T((0, .12, -6.9)), "white", (1, .42, .10), 0)
    m.block((1.12, .7, .02), T((0, .5, -7.42)), "white", (.62, .16, .05), 0)
    for s in (-1, 1):  # lamps beside the beds
        m.block((.2, .26, .2), T((s * 1.82, 1.62, -7.28)), "white", LIGHT, .05)
    return m


def yard():
    m = Mesh("yard")
    r = m.rng
    cx, cz, R = L.YARD["x"], L.YARD["z"], L.YARD["radius"]
    size = 1.6
    edge = lambda a: R + .28 * math.sin(a * 5 + 1) + .2 * math.sin(a * 11)
    def clip(p):
        d = V((p[0] - cx, 0, p[1] - cz))
        a = math.atan2(d.x, d.z)
        k = min(1, edge(a) / max(d.length, 1e-6))
        return V((cx + d.x * k, -.012, cz + d.z * k)), k < 1
    for i in range(-7, 7):
        for j in range(-7, 7):
            c = [(cx + (i + u) * size, cz + (j + v) * size) for u, v in ((0, 0), (0, 1), (1, 1), (1, 0))]
            p, off = zip(*[clip(q) for q in c])
            if all(off):
                continue
            if all(abs(q[0]) < 3.6 and -7.4 < q[1] < -.3 for q in c):
                continue
            far = V((cx + (i + .5) * size, 0, cz + (j + .5) * size))
            m.face(list(p), [(q.x, q.z) for q in p], "grass", r.uniform(.86, 1.04))
    n = 72  # the edge goes down
    for k in range(n):
        a, b = TAU * k / n, TAU * (k + 1) / n
        P = [V((cx + math.sin(t) * edge(t) * s, y, cz + math.cos(t) * edge(t) * s)) for t, s, y in ((a, 1.0, -.012), (b, 1.0, -.012), (b, 1.035, -.12), (a, 1.035, -.12))]
        m.face([P[0], P[3], P[2], P[1]], None, "rust", .6)
    # the road of Logan's map comes to the door: pale stones, a dark line, yellow dashes
    z = .62
    k = 0
    m.face([V((-1.02, -.004, .5)), V((-1.02, -.004, 7.3)), V((1.02, -.004, 7.3)), V((1.02, -.004, .5))], None, "under", .7)
    while z < 7.2:
        d = .56
        c = r.uniform(-.35, .35)
        for a, b in ((-.94, c), (c, .94)):
            m.block((b - a - .02, .06, d - .02), T(((a + b) / 2, -.022, z + d / 2)), "road", r.uniform(.86, 1), .015, .004, skip=lambda n: n.y < .3)
        if k % 2 == 0:
            m.block((.13, .03, .42), T((0, .002, z + d / 2)), "line", 1, 0, skip=lambda n: n.y < .3)
        z += d
        k += 1
    # a low fence round the orange yard. It is open at the road
    posts = []
    for k in range(34):
        a = TAU * (k + .5) / 34
        if abs(a) < .3 or abs(a - TAU) < .3:
            continue
        p = V((cx + math.sin(a) * (R - .35), 0, cz + math.cos(a) * (R - .35)))
        h = .78 + r.uniform(-.08, .1)
        m.block((.2, h, .2), T((p.x, h / 2, p.z)) @ turn(a, r.uniform(-.06, .06), r.uniform(-.06, .06)), "beam", r.uniform(1.2, 1.5), .04, .01)
        posts.append((a, p, h))
    for (a, p, h), (b, q, g) in zip(posts, posts[1:]):
        if b - a > .3:
            continue
        for y in (.32, .6):
            beam(m, p + V((0, y, 0)), q + V((0, y + r.uniform(-.04, .04), 0)), .09, "wood", r.uniform(.9, 1.1))
    for x, z in L.POSTS:
        m.block((.24, 2.1, .24), T((x, 1.05, z)), "beam", 1.5, .05, .01)
        m.block((.62, .12, .12), T((x * 1.12, 2.05, z)), "beam", 1.5, .02)
        lantern(m, x * 1.2, 1.62, z)
    start = len(m.faces)
    for x, y, z in L.LAMPS:
        lantern(m, x, y - .1, z + .1)
        beam(m, (x, y + .32, -.05), (x, y + .32, z + .16), .08, "beam", 1.4)
    note(m, FACE, start)  # they hang on the front and go with it
    # places for later. They are empty
    w = L.SOCKETS["wood-pile"]
    at = T((w["x"], 0, w["z"])) @ turn(w["yaw"])
    for s in (-1, 1):
        for d in (-.3, .3):
            m.block((.14, 1.35, .14), at @ T((s * 1.0, .67, d)), "beam", 1.4, .03)
        m.block((.12, .12, .8), at @ T((s * 1.0, 1.25, 0)), "beam", 1.4, .03)
    for d in (-.26, .26):
        m.block((2.1, .14, .16), at @ T((0, .08, d)), "wood", .95, .03)
    t = L.SOCKETS["trade"]
    at = T((t["x"], 0, t["z"])) @ turn(t["yaw"])
    m.block((1.7, .72, .62), at @ T((0, .36, 0)), "wood", .95, .03, .01)
    m.block((1.95, .12, .9), at @ T((0, .79, 0)), "wood", 1.2, .03, .01)
    for k in range(5):
        m.block((.34, .34, .03), at @ T((-.72 + k * .36, .6, .46)), "cloth", (.95, .92, .86) if k % 2 else (.30, .62, .80), 0)
    for s in (-1, 1):
        m.block((.12, 2.1, .12), at @ T((s * .9, 1.05, -.36)), "beam", 1.4, .03)
    for k in range(5):  # an awning in stripes
        m.block((.4, .06, 1.15), at @ T((-.8 + k * .4, 2.08, .1)) @ turn(0, .28), "cloth", (.95, .92, .86) if k % 2 else (.30, .62, .80), 0)
    # tufts and small stones
    for k in range(70):
        a, d = r.uniform(0, TAU), R * math.sqrt(r.uniform(.05, .9))
        x, z = cx + math.sin(a) * d, cz + math.cos(a) * d
        if abs(x) < 1.5 and z > 0 or abs(x) < 5.4 and -8.8 < z < 1.2 or abs(abs(x) - 4.5) < 1.6 and 1 < z < 3.6:
            continue
        if k % 5 == 0:
            m.rock((.34, .24, .3), T((x, .06, z)) @ turn(a), "stone", r.uniform(.7, .95), .2, 0)
        else:
            for j in range(3):
                m.block((.07, r.uniform(.18, .34), .07), T((x + r.uniform(-.13, .13), .1, z + r.uniform(-.13, .13))) @ turn(a, r.uniform(-.3, .3), r.uniform(-.3, .3)), "amber" if j else "ember", 1.15, .015)
    return m


def lantern(m, x, y, z):
    m.block((.3, .07, .3), T((x, y + .26, z)), "beam", 1.3, .02)
    m.block((.26, .06, .26), T((x, y - .2, z)), "beam", 1.3, .02)
    for sx in (-1, 1):
        for sz in (-1, 1):
            m.block((.035, .42, .035), T((x + sx * .115, y + .03, z + sz * .115)), "beam", 1.3, 0)


def yard_light():
    m = Mesh("yard-light", "glow")
    for x, z in L.POSTS:
        m.block((.18, .34, .18), T((x * 1.2, 1.65, z)), "white", LIGHT, .04)
    start = len(m.faces)
    for x, y, z in L.LAMPS:
        m.block((.18, .34, .18), T((x, y - .07, z + .1)), "white", LIGHT, .04)
    note(m, FACE, start)
    return m


def perches(rng):
    """Places where a moth can sit: [x, y, z, nx, ny, nz]. Nothing here goes away when the roof is off."""
    out = []
    half = lambda y: line(L.LINING, y)
    while len(out) < 96:  # the back wall
        y = rng.uniform(.9, 4.4)
        x = rng.uniform(-half(y) + .3, half(y) - .3)
        if abs(x) > max(.62, .95 - y * .05) and not (abs(x) > 1.6 and y < 1.1) and all((x - p[0]) ** 2 + (y - p[1]) ** 2 > .05 for p in out):
            out.append([x, y, L.BACK + .06, 0, 0, 1])
    k = 0
    while k < 12:  # the chimney
        out.append([rng.uniform(-.42, .42), rng.uniform(2.5, 5.4), -7.09, 0, 0, 1]); k += 1
    for s in (-1, 1):
        for _ in range(26):  # the low sides
            y = rng.uniform(.25, 1.1)
            out.append([s * (3.95 - .44 * y - .06), y, rng.uniform(-7.2, -.7), -s * .915, .40, 0])
        for k in range(12):
            out.append([s * rng.uniform(3.42, 3.8), L.CUT + .03, -7.3 + k * .56, 0, 1, 0])
        for _ in range(9):
            out.append([s * (2.72 + rng.uniform(-.42, .42)), .69, -5.55 + rng.uniform(-.3, .95), 0, 1, 0])
        for x, y, z in ((1.75, 2.62, .5), (1.3, 2.68, .4), (1.5, 3.12, .44), (2.1, 2.3, .4), (1.02, 4.02, .42)):
            out.append([s * x, y, L.BACK + z, 0, .7, .7])
    for x in (-1.3, -.8, .3, .75, 1.3):
        out.append([x, 1.44, -6.5, 0, 1, 0])
    for x, z in ((-1.3, .05), (-1.22, -.1), (1.24, .04), (1.33, -.1)):
        out.append([x, 1.09, z, 0, 1, 0])
    return [[round(v, 3) for v in p] for p in out]
