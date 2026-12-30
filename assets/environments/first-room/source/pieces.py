"""Shapes of the first room. Metres, Y up. Wall pieces: x along the wall, the room is at +Z, the face of the wall is z = 0."""
import math

from mathutils import Matrix

import props as P
from kit import TAU, Mesh, V, turn

T = Matrix.Translation
RY = lambda a: Matrix.Rotation(a, 4, "Y")
TIERS = (("abyss", "cobalt"), ("cobalt", "azure"), ("azure", "sky"), ("sky", "ice"))


# --- Floor ----------------------------------------------------------------------
def slab(m, pts, tile, tint, gap=.014, drop=.035):
    """A flat flagstone with a soft edge. Its top is exactly y 0."""
    n = len(pts)
    mid = sum((V((x, 0, z)) for x, z in pts), V()) / n
    outer = [V((x, 0, z)) for x, z in pts]
    top = [p + (mid - p).normalized() * gap * 2.2 for p in outer]
    low = [p + (mid - p).normalized() * gap * .6 + V((0, -drop, 0)) for p in outer]
    if (top[1] - top[0]).cross(top[2] - top[0]).y < 0:
        top.reverse(), low.reverse()
    m.face(top, None, tile, tint)
    for i in range(n):
        j = (i + 1) % n
        m.face([low[i], low[j], top[j], top[i]], None, tile, tuple(.62 * t for t in tint))


def cut(poly, a, b):
    """Splits a convex polygon along the line through a and b."""
    side = lambda p: (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
    left, right = [], []
    for p, q in zip(poly, poly[1:] + poly[:1]):
        s, t = side(p), side(q)
        (left if s >= 0 else right).append(p)
        if s * t < 0:
            k = s / (s - t)
            x = (p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k)
            left.append(x), right.append(x)
    return [g for g in (left, right) if len(g) > 2]


def floor(name, cuts, half=False):
    m = Mesh(name)
    r = m.rng
    polys = [[(-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)]]
    if half:
        polys = [[(.5, -.5), (.5, .5), (-.5, .5)]]  # the corner at -x -z is missing
    for a, b in cuts:
        polys = [g for p in polys for g in cut(p, a, b)]
    for p in polys:
        slab(m, p, "moss", P.cool(r.uniform(.62, .76)))
    base = [V((x, -.034, z)) for x, z in (((-.5, .5), (.5, .5), (.5, -.5), (-.5, -.5)) if not half else ((-.5, .5), (.5, .5), (.5, -.5)))]
    m.face(base, None, "under", .34)
    return m


def road(name, split, dash):
    """0.62 m of the pale road, 1.16 m wide, x along the road. It lies 12 mm above the floor."""
    m = Mesh(name)
    r = m.rng
    m.face([V((-.33, .004, .64)), V((.33, .004, .64)), V((.33, .004, -.64)), V((-.33, .004, -.64))], None, "under", .3)  # the dark line that Logan drew along the road
    zs = [-.58, *split, .58]
    for a, b in zip(zs, zs[1:]):
        m.block((.6, .1, b - a - .02), T((r.uniform(-.008, .008), -.038, (a + b) / 2)), "pale", P.warm(r.uniform(.84, .97)), .012, 0, skip=lambda n: n.y < .3)
    if dash:
        m.block((.46, .03, .15), T((0, .001, 0)), "line", 1.0, 0, skip=lambda n: n.y < .3)
    return m


# --- Walls ----------------------------------------------------------------------
def strata(m, wide, y0, rows, deep=.62, skip_back=True):
    """Leaves of slate. rows: (height, tile, step out)."""
    r = m.rng
    y = y0
    for h, tile, out in rows:
        n = 1 if wide < .8 or r.random() < .3 else 2
        c = r.uniform(-.2, .2) * wide
        parts = [(-wide / 2, wide / 2)] if n == 1 else [(-wide / 2, c), (c, wide / 2)]
        for a, b in parts:
            o = out + r.uniform(-.03, .03)
            m.block((b - a - .012, h - .012, deep + o), T(((a + b) / 2, y + h / 2, (o - deep) / 2)), tile, P.cool(r.uniform(.86, 1)), .035, .01,
                    skip=lambda n: n.z < -.5 or n.y < -.9)
        y += h
    return y


def wall(name, wide):
    """The lower 1.5 m of a wall. The foot stands out and is dark, so the floor ends clearly."""
    m = Mesh(name)
    r = m.rng
    rows = [(.3, "abyss", .06)]
    while sum(h for h, *_ in rows) < 1.28:
        rows.append((r.choice((.2, .26, .34)), r.choice(("cobalt", "azure", "cobalt", "abyss")), r.uniform(-.05, .03)))
    left = 1.5 - sum(h for h, *_ in rows)
    rows[-1] = (rows[-1][0] + left, *rows[-1][1:])
    strata(m, wide, 0, rows)
    if name.endswith("b"):  # one in three carries an old curl, so a curl alone does not give the door away
        relief(m, .3, .82, .02)
    return m


def relief(m, size, y, z, tile="sky", tint=1.0, turns=1.6, x=0, flex=None):
    """A flat curl, carved to stand 3 cm out of the wall."""
    start = len(m.faces)
    P.coil(m, (x - size * .62, y - size * .5), (-.2, 1), size * .78, turns, -1, size * .3, .07, tile, size * .33, .1, at=T((0, 0, z)), bevel=.012)
    if flex is not None:
        for f in m.faces[start:]:
            f[4][:] = [flex] * len(f[0])
            f[5][:] = [1] * len(f[0])


def course(name, wide, tier):
    m = Mesh(name)
    r = m.rng
    a, b = TIERS[tier]
    strata(m, wide, 0, [(.27, a, r.uniform(-.02, .05)), (.23, b, r.uniform(-.04, .04))])
    return m


def band(m, wide, y, high=.34):
    """The pale road goes on along the top of the wall. It climbs round the room and runs into the great curl."""
    r = m.rng
    cut = r.uniform(-.15, .15) * wide
    for a, b in ((-wide / 2, cut), (cut, wide / 2)):
        m.block((b - a - .012, high - .012, .74), T(((a + b) / 2, y + high / 2, -.25)), "pale", P.warm(r.uniform(.88, .98)), .035, .01, skip=lambda n: n.z < -.5 or n.y < -.9)
    m.block((wide * .52, .1, .03), T((0, y + high * .5, .125)), "line", 1.0, 0, skip=lambda n: n.z < -.5)


def cap(name, wide, curl):
    """Edge of the open ceiling: a pale stone and a wave lip that leans into the room."""
    m = Mesh(name)
    r = m.rng
    if curl:
        band(m, wide, -.2)
    else:  # low walls: worn stones of different height, some of them gone
        x = -wide / 2
        while x < wide / 2 - .05:
            w = min(r.uniform(.3, .56), wide / 2 - x)
            if wide / 2 - x - w < .18:
                w = wide / 2 - x
            h = r.choice((.12, .17, .23))
            m.block((w - .014, h, .8 + r.uniform(-.04, .06)), T((x + w / 2, h / 2, -.24)) @ RY(r.uniform(-.03, .03)), *(("azure", P.cool(.9)) if r.random() < .16 else (r.choice(("kerb", "pale", "worn")), P.warm(r.uniform(.78, .95)))), .045, .012, skip=lambda n: n.y < -.9)
            x += w
    if curl:
        n = 2 if wide < 1.2 else 3
        for i in range(n):
            x = (i + .5) / n * wide - wide / 2
            at = T((x, .13, -.3)) @ RY(-math.pi / 2) @ T((0, 0, 0))
            size = r.uniform(.24, .36)
            P.coil(m, (0, 0), (.15, 1), size, .8, -1, .2, wide / n * .94, "ice", .17, .2, at=at, inner="foam", bevel=.03)
    return m


def crest(name, wide, big):
    """Where the wall is highest it breaks: the lip stands 1.1 m high and reaches 0.9 m into the room."""
    m = Mesh(name)
    r = m.rng
    band(m, wide, -.12, .4)
    at = T((0, .2, -.45)) @ RY(-math.pi / 2)
    P.coil(m, (0, 0), (.0, 1), big, .74, -1, .36, wide * .99, "sky", .27, .1, at=at, inner="foam", bevel=.05, layers=2)
    for i in range(3):  # foam drops
        m.block((.12, .12, .12), T((r.uniform(-.4, .4) * wide, big * r.uniform(1.6, 2.0), r.uniform(-.1, .5))) @ turn(r.uniform(0, 3), r.uniform(0, 3)), "foam", 1.0, .03)
    return m


def pier(name, high, tile, wide=.34):
    """Round post at a turn of the wall. Pieces stack."""
    m = Mesh(name)
    r = m.rng
    y = 0
    while y < high - .01:
        h = .25
        for a in (0, math.pi / 4):
            m.block((wide * 2 * .93, h - .01, wide * 2 * .93), T((0, y + h / 2, 0)) @ RY(a + r.uniform(-.05, .05)), tile, P.cool(r.uniform(.84, .98)), .03, .008, skip=lambda n: n.y < -.9)
        y += h
    return m


def pier_cap(name):
    m = Mesh(name)
    for a in (0, math.pi / 4):
        m.block((.74, .14, .74), T((0, .07, 0)) @ RY(a), "kerb", P.warm(.95), .035, .008, skip=lambda n: n.y < -.9)
    m.block((.44, .1, .44), T((0, .18, 0)) @ RY(.3), "azure", 1.0, .03, skip=lambda n: n.y < -.9)
    return m


def mass(name, high):
    """Dark rock behind the walls. It keeps the room under the ground when the high camera looks over the wall."""
    m = Mesh(name)
    r = m.rng
    y = -.2
    for k in range(3):
        h = high / 3
        w = 1.7 - .14 * k
        m.block((w + r.uniform(0, .2), h, w + r.uniform(0, .3)), T((r.uniform(-.1, .1), y + h / 2, r.uniform(-.1, .1))) @ RY(r.uniform(-.2, .2)), "under" if k < 2 else "abyss", .26 + .06 * k, .1, .06, skip=lambda n: n.y < -.9)
        y += h
    return m


def breaker():
    """The end of the wave, seen from the front: the road itself stands up, folds over and curls in. x is across the room, the face looks at +Z. x 0 is its right rim."""
    m = Mesh("breaker")
    big, stem = 2.2, 2.1
    at = T((-3.95, 0, 0))
    for k in range(4):
        m.block((.68 - .02 * k, stem / 4 + .02, .92), at @ T((0, stem / 4 * (k + .5), 0)), "azure" if k else "cobalt", P.cool(.95), .07, .02)
        m.block((.26, stem / 4, 1.04), at @ T((.42, stem / 4 * (k + .5), 0)), "pale", P.warm(.92), .04, .01)
    P.coil(m, (0, stem), (0, 1), big, 2.25, -1, .7, .92, "azure", .56, .058, at=at, bevel=.07, layers=1)
    P.coil(m, (.42, stem), (0, 1), big - .42, 2.15, -1, .27, 1.04, "pale", .44, .058, at=at, bevel=.03)
    line = Mesh("breaker-line")
    P.coil(line, (.42, stem), (0, 1), big - .42, 2.15, -1, .1, 1.08, "line", .44, .058, at=at, bevel=0)
    for i in range(0, len(line.faces), 6):
        if (i // 6) % 3 < 2:
            m.faces += line.faces[i:i + 6]
    m.block((1.6, .6, 1.3), T((-4.1, .1, -.1)), "cobalt", 1.0, .1, .05)
    m.block((.9, .5, 1.1), T((-4.7, .5, -.1)) @ RY(.2), "azure", .9, .1, .05)
    for x, y, s in ((-3.7, 5.0, .3), (-2.7, 5.05, .2), (-4.6, 4.2, .24), (-1.3, 4.6, .16)):  # foam that flies off the back
        m.block((s, s, s), T((x, y, .1)) @ turn(x, y), "foam", 1.0, s * .2)
    return m


# --- Pillars: a dressing round an exposed 512 mm cube ----------------------------------
SEAT = .55


def drum(m, y, h, wide, tile, tint=1.0, at=None, spin=0):
    at = at or Matrix()
    for a in (0, math.pi / 4):
        m.block((wide * .93, h - .008, wide * .93), at @ T((0, y + h / 2, 0)) @ RY(a + spin), tile, P.warm(tint) if tile in ("pale", "kerb", "worn") else P.cool(tint), .03, .008)


def foot(name, cracked=False):
    m = Mesh(name)
    r = m.rng
    k = "abc".index(name[-1])
    drum(m, 0, .16, 1.04, "azure", .92)
    drum(m, .16, .13, .9, "kerb", .92)
    drum(m, .29, .17, (.74, .8, .7)[k], ("pale", "sky", "worn")[k], .9)
    # The seat holds only the outer 4 cm of the cube, so the cube can be cut and lifted out.
    for i in range(4):
        a = i * TAU / 4
        if cracked and i == 1:
            continue
        m.block((.74, .085, .17), RY(a) @ T((0, SEAT - .046, .285)), "kerb", P.warm(r.uniform(.88, .98)), .02, 0)
    m.block((.44, .03, .44), T((0, .475, 0)), "under", .5, 0)
    if cracked:
        for i in range(13):
            a, d = r.uniform(0, TAU), r.uniform(.5, .8)
            s = r.uniform(.12, .27)
            m.block((s, s * .8, s * 1.1), T((math.cos(a) * d, s * .36, math.sin(a) * d)) @ turn(r.uniform(0, 3), r.uniform(-.4, .4)), r.choice(("pale", "azure", "worn")), P.cool(.9), .03, .02)
        for a, y, h in ((.35, .02, .27), (1.1, .17, .22), (-.5, .05, .2)):
            m.block((.035, h, .06), RY(a) @ T((0, y + h / 2, .5)) @ Matrix.Rotation(.35, 4, "Z"), "under", .22, 0)
        part = Mesh("fallen curl")  # it lies in front of the foot
        volutes(part, 0, 0, sides=(1,))
        m.add(part, T((.3, .16, .62)) @ RY(.5) @ Matrix.Rotation(1.35, 4, "X") @ T((-.1, -.1, 0)))
    return m


def volutes(m, y, wide, tiles=("kerb", "pale"), sides=(-1, 1)):
    """The curl of the entrance as the head of the pillar: one on each side, seen from the front and the back."""
    for s in sides:
        flip = Matrix.Diagonal((s, 1, 1, 1))
        part = Mesh("volute")
        P.coil(part, (0, .23), (1, .12), .235, 1.35, -1, .12, .5, tiles[0], .1, .1, bevel=.015)
        for f in part.faces:
            pts = [T((s * wide, y, 0)) @ flip @ p for p in f[0]]
            if s < 0:
                pts.reverse(), f[4].reverse(), f[5].reverse()
                f = (pts, list(reversed(f[1])), *f[2:])
            m.faces.append((pts, *f[1:]))


def crown(name, cracked=False):
    """Stands on the cube. y 0 is the top of the cube."""
    m = Mesh(name)
    k = "abc".index(name[-1])
    r = m.rng
    high = (.5, .38, .62)[k]
    m.block((.5, .05, .5), T((0, .03, 0)), "kerb", .95, .012)
    drum(m, .055, .1, .62, "azure", .95)
    y, i = .155, 0
    lean = Matrix()
    while y < .155 + high - .01:
        h = high / 3
        if cracked and i == 1:
            lean = T((.1, .02, .05)) @ Matrix.Rotation(-.24, 4, "Z") @ Matrix.Rotation(.1, 4, "X")
        drum(m, y, h, .54, ("pale", "worn", "pale")[k], .93 - .05 * (i % 2), lean, .15 * i)
        y, i = y + h, i + 1
    if cracked:
        part = Mesh("top")
        volutes(part, y + .02, .16, sides=(-1,))  # one curl and half of the top broke off
        part.block((.36, .12, .5), T((-.2, y + .29, 0)), "kerb", P.warm(.95), .035, .02)
        part.block((.2, .1, .3), T((.12, y + .06, .05)) @ Matrix.Rotation(-.5, 4, "Z"), "worn", .9, .03, .03)
        m.add(part, lean)
        for a, yy in ((.3, .2), (2.4, .28)):
            m.block((.035, .3, .05), RY(a) @ T((0, yy + .1, .262)) @ Matrix.Rotation(-.4, 4, "Z"), "under", .22, 0)
    else:
        volutes(m, y + .02, .16)
        m.block((.86, .12, .58), T((0, y + .3, 0)), "kerb", P.warm(.97), .035, .008)
        m.block((.6, .08, .44), T((0, y + .39, 0)), "azure", 1.0, .03, .008)
    return m


def rubble(name):
    """What is left: a closed barrier 1.1 m high and 1.9 m wide, wider than deep. Low cover: a hero can crouch behind it and look over it."""
    m = Mesh(name)
    k = "abc".index(name[-1])
    r = m.rng
    side = 1 if k != 1 else -1
    drum(m, 0, .2, 1.04, "azure", .85)
    # The shaft broke in big round slices. They stand on edge and lean on each other like fallen books.
    for i in range(5):
        x = -.78 + i * .37
        wide = (.86, 1.0, 1.06, .96, .8)[i if side > 0 else 4 - i]
        at = T((x, wide * .47, r.uniform(-.06, .06))) @ RY(r.uniform(-.16, .16)) @ Matrix.Rotation(math.pi / 2 - side * r.uniform(.12, .3), 4, "Z")
        for a in (0, math.pi / 4):
            m.block((wide * .9, .3, wide * .9), at @ RY(a + .2 * i), ("pale", "worn", "kerb", "pale", "worn")[i], P.warm(r.uniform(.94, 1)), .05, .014)
        m.block((wide * .5, .33, wide * .5), at @ RY(.4), "azure", 1.0, .03)  # blue core of each slice
    part = Mesh("head")  # the curl of its head lies on top
    volutes(part, 0, 0, sides=(1,))
    m.add(part, T((-side * .2, 1.0, .1)) @ Matrix.Rotation(.25 * side, 4, "Z") @ RY(0 if side > 0 else math.pi) @ Matrix.Diagonal((1.15, 1.15, 1.05, 1)))
    for i in range(12):
        a, s = i * 2.4, r.uniform(.15, .32)
        x, z = math.cos(a) * r.uniform(.7, .95), math.sin(a) * r.uniform(.45, .68)
        m.block((s * 1.2, s * .8, s), T((x, s * .3, z)) @ turn(r.uniform(0, 3), r.uniform(-.5, .5), r.uniform(-.4, .4)), ("pale", "azure", "kerb", "cobalt", "sky")[i % 5], P.cool(r.uniform(.84, .98)), .035, .02)
    return m


# --- Ore seam ------------------------------------------------------------------------
def nugget(m, at, s, glint=1.0):
    n = len(m.faces)
    m.block((s, s * .9, s * .8), at, "gold", 1.0, s * .22, s * .06)
    for f in m.faces[n:]:
        f[4][:] = [glint] * len(f[0])


def clear(x, y, s):
    """Moves a lump of gold away from the two cubes, so they can be cut and lifted out."""
    while abs(x) < .53 + s * .85 and .55 - s * .85 < y < 1.075 + s * .85:
        x, y = x * 1.03, .806 + (y - .806) * 1.03
    return x, y


def seam():
    """2 m of wall that broke open. Two cubes stand in the opening. x 0 is between them."""
    m = Mesh("seam")
    r = m.rng
    skip = lambda n: n.z < -.6
    # Sill, jambs and lintel leave an opening of 1.16 x 0.62 m. Everything stays 3 cm clear of the cubes.
    m.block((1.98, .3, .78), T((0, .15, -.26)), "abyss", 1.0, .05, .01, skip=skip)
    m.block((1.22, .24, .62), T((0, .42, -.02)), "cobalt", 1.0, .05, 0)
    m.block((1.05, .02, .4), T((0, .538, .05)), "kerb", .9, 0, 0)
    for s in (-1, 1):
        for y, h, o, t in ((.3, .34, .04, "cobalt"), (.64, .3, -.02, "azure"), (.94, .3, .03, "cobalt")):
            m.block((.42, h - .012, .66 + o), T((s * .785, y + h / 2, o / 2 - .33)), t, P.cool(r.uniform(.88, 1)), .04, .01, skip=skip)
    y = 1.12
    for h, t, o in ((.2, "azure", .12), (.28, "cobalt", .04), (.24, "azure", -.02), (.3, "cobalt", .02), (.36, "azure", -.03)):
        c = r.uniform(-.4, .4)
        for a, b in ((-.99, c), (c, .99)):
            m.block((b - a - .012, h - .012, .66 + o), T(((a + b) / 2, y + h / 2, o / 2 - .33)), t, P.cool(r.uniform(.88, 1)), .04, .01, skip=skip)
        y += h
    m.block((1.2, .7, .05), T((0, .85, -.45)), "under", .3, 0)
    # The wall burst round the opening. Rough pale rock bulges out of the flat blue leaves, and the gold sits in the rock.
    rocks = [(-.84, .36, .6, .62), (-.95, .86, .58, .62), (-.78, 1.36, .66, .6), (-.2, 1.42, .8, .66), (.42, 1.46, .74, .7), (.92, 1.18, .62, .66), (.93, .66, .56, .62), (.84, .24, .6, .5), (.1, 1.9, .7, .56), (.72, 1.94, .7, .62), (1.04, 2.34, .5, .46), (-1.18, .16, .4, .36)]
    for x, y, w, h in rocks:
        lump = Mesh("lump")
        lump.rng = r
        lump.rock((w * 1.12, h * 1.12, .62), T((x, y, .0)) @ turn(0, 0, r.uniform(-.4, .4)), "worn", tuple(v * r.uniform(.62, .74) for v in (1.0, .9, .84)), .14, 1, skip=lambda n: n.z < -.3)
        for f in lump.faces:  # flat against the opening: the cubes stay free
            for p in f[0]:
                if abs(p.x) < .56 and p.y < 1.12:
                    if p.y > .56 and abs(p.x) > .42:
                        p.x = math.copysign(.56, p.x)
                    elif p.y > .5:
                        p.y = 1.12
        m.faces += lump.faces
    for k, (x, y, w, h) in enumerate(rocks[:-1]):
        for s, a, d in ((r.uniform(.24, .34), r.uniform(0, TAU), .05), (r.uniform(.11, .16), r.uniform(0, TAU), .5)):
            px, py = clear(x + math.cos(a) * d * w * .6, y + math.sin(a) * d * h * .6, s)
            if py > .1:
                nugget(m, T((px, py, .25 - .16 * d)) @ turn(r.uniform(-.6, .6), r.uniform(-.6, .6), r.uniform(0, 3)), s)
    for k in range(5):  # small grains lead on into the wall
        nugget(m, T((1.16 + .1 * k, 2.42 - .13 * k * (k % 2), .03)) @ turn(0, .3, k), .09 - .012 * k)
    for x, z, s in ((-.8, .34, .24), (-.55, .46, .13), (.72, .38, .2), (.98, .28, .27), (.45, .5, .11), (.1, .42, .09)):  # and lies on the floor
        nugget(m, T((x, s * .4, z)) @ turn(r.uniform(0, 3), .2), s)
    return m


# --- Secret door -----------------------------------------------------------------------
def door():
    """2 x 2.5 m of ordinary wall that is one slab. The curl on it glows when it is found. Its top is a step of the road."""
    m = Mesh("door")
    r = m.rng
    y = 0
    for h, t, o in ((.3, "abyss", .05), (.26, "cobalt", 0), (.34, "azure", -.02), (.26, "cobalt", .02), (.34, "azure", -.02), (.3, "cobalt", .01), (.26, "azure", 0), (.44, "cobalt", -.02)):
        c = r.uniform(-.5, .5)
        for a, b in ((-.985, c), (c, .985)):
            m.block((b - a - .012, h - .012, .6 + o), T(((a + b) / 2, y + h / 2, o / 2 - .3)), t, P.cool(r.uniform(.88, 1)), .035, .01)
        y += h
    relief(m, .62, 1.28, .02, "sky", 1.0, 1.9, x=.02, flex=1.0)
    for size, at in (((.06, 2.46, .06), (-.968, 1.23, -.01)), ((.06, 2.46, .06), (.968, 1.23, -.01)), ((1.98, .06, .06), (0, 2.46, -.01))):
        m.block(size, T(at), "under", .25, 0)  # the gap round the slab: dark until light comes through it
        for f in m.faces[-6:]:
            f[4][:] = [.99] * len(f[0])
    return m


def gate():
    """Stands behind the door and shows only when it is open: the road goes on under a pale arch. After that it is dark."""
    m = Mesh("gate")
    r = m.rng
    m.face([V((-1, -.012, 0)), V((1, -.012, 0)), V((1, -.012, -1.5)), V((-1, -.012, -1.5))], None, "moss", .5)
    for z in (-1.0, -1.42):
        m.block((1.1, .1, .36), T((0, -.045, z)), "pale", P.warm(.8), .012, 0, skip=lambda n: n.y < .3)
    for s in (-1, 1):
        for k in range(4):
            m.block((.34, .42, .4), T((s * .82, .21 + .42 * k, -1.2)), ("kerb", "pale")[k % 2], P.warm(r.uniform(.88, .98)), .04, .012)
    for k in range(5):  # the arch
        a = math.pi * (.1 + .8 * k / 4)
        m.block((.34, .44, .42), T((math.cos(a) * .8, 1.66 + math.sin(a) * .56, -1.2)) @ Matrix.Rotation(a, 4, "Z"), "kerb" if k % 2 else "pale", P.warm(r.uniform(.9, 1)), .04, .012)
    return m


# --- Life -----------------------------------------------------------------------------
def snail():
    """A lantern snail. Its shell is the light."""
    m = Mesh("snail")
    m.tube([(-.26, .035, 0), (-.05, .07, 0), (.17, .07, 0), (.27, .16, 0), (.33, .2, 0)], [.03, .085, .085, .06, .045], 6, tile="moss", bump=.03)
    for s in (-1, 1):
        m.tube([(.31, .2, s * .03), (.36, .3, s * .06), (.38, .35, s * .07)], [.014, .012, .012], 4, tile="moss", bump=0)
        m.block((.05, .05, .05), T((.385, .37, s * .075)), "abyss", .5, .012)
    return m


def shell():
    """A round lamp with the curl drawn on both sides."""
    m = Mesh("shell", "glow")
    pale, amber, rim = (1.0, .86, .5), (.93, .43, .07), (1.0, .66, .2)
    for a in (0, math.pi / 8, math.pi / 4, 3 * math.pi / 8):
        m.block((.39, .16, .12), T((.0, .29, 0)) @ Matrix.Rotation(a, 4, "Z") @ T((0, 0, 0)), "white", rim, 0)
        m.block((.33, .137, .16), T((.0, .29, 0)) @ Matrix.Rotation(a, 4, "Z"), "white", pale, 0)
        m.block((.137, .33, .16), T((.0, .29, 0)) @ Matrix.Rotation(a, 4, "Z"), "white", pale, 0)
    line = Mesh("line")
    P.coil(line, (-.15, .27), (0, 1), .155, 1.9, -1, .042, .19, "white", .06, .07, bevel=0)
    m.faces += [(p, u, "white", amber, fl, s) for p, u, t, c, fl, s in line.faces]
    return m


def tuft(name):
    """Glow moss in the angle between floor and wall."""
    m = Mesh(name, "glow")
    r = m.rng
    for i in range(7):
        x, z, h = r.uniform(-.32, .32), r.uniform(-.02, .14), r.uniform(.08, .24)
        m.block((.03, h, .03), T((x, h / 2, z)) @ turn(r.uniform(0, 3), r.uniform(-.2, .2)), "white", (.05, .24, .34), 0)
        k = r.uniform(.05, .085)
        m.block((k, k * .7, k), T((x, h, z)) @ RY(r.uniform(0, 3)), "white", (.2, .8, .78), .012)
    return m


def chip():
    m = Mesh("chip")
    m.rock((1, .8, .9), None, "pale", 1.0, .16, 0)
    return m
