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
    strata(m, wide, 0, wall_rows(r))
    if name.endswith("b"):  # every curl of the room turns the same way. Only the curl of the door turns the other way
        relief(m, CURL_SIZE, CURL_UP, .055)
    return m


CURL_SIZE, CURL_UP = .5, .95


def relief(m, size, y, z, tile="sky", tint=1.0, turns=1.6, x=0, flex=None, wrong=False):
    """A flat curl, carved to stand 3 cm out of the wall. wrong: mirrored."""
    start = len(m.faces)
    P.coil(m, (x - size * .62, y - size * .5), (-.2, 1), size * .78, turns, -1, size * .3, .07, tile, size * .33, .1, at=T((0, 0, z)), bevel=.012)
    if wrong:
        for i in range(start, len(m.faces)):
            p, u, *rest = m.faces[i]
            m.faces[i] = (type(p)(V((-v.x, v.y, v.z)) for v in reversed(p)), list(reversed(u)), rest[0], rest[1], list(reversed(rest[2])), list(reversed(rest[3])))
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


# --- Pillars: a dressing round an exposed 512 mm cube ----------------------------------
SEAT = .55


def drum(m, y, h, wide, tile, tint=1.0, at=None, spin=0):
    at = at or Matrix()
    for a in (0, math.pi / 4):
        m.block((wide * .93, h - .008, wide * .93), at @ T((0, y + h / 2, 0)) @ RY(a + spin), tile, P.warm(tint) if tile in ("pale", "kerb", "worn") else P.cool(tint), .03, .008)


def foot(name, cracked=False):
    """The pillar broke long ago, and its head carries the cube. Nothing is above the underside of the cube, so five faces are free."""
    m = Mesh(name)
    r = m.rng
    k = "abc".index(name[-1])
    drum(m, 0, .13, 1.04, "azure", .92)
    drum(m, .13, .1, .84, "kerb", .92)
    drum(m, .23, .17, (.6, .66, .56)[k], ("pale", "worn", "pale")[k], .9)
    if not cracked:
        m.block((.86, .06, .5), T((0, .43, 0)), "azure", 1.0, .02, 0)
    head = Mesh("head")  # the two curls of the head, left and right under the cube
    volutes(head, 0, 0, sides=(1,) if cracked else (-1, 1))
    m.add(head, T((0, .235, 0)) @ Matrix.Diagonal((.92, .62, 1.12, 1)) @ T((0, 0, 0)))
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
        m.add(part, T((-.42, .13, .42)) @ RY(.5) @ Matrix.Rotation(1.35, 4, "X") @ Matrix.Diagonal((.8, .8, .8, 1)) @ T((-.1, -.1, 0)))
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


def rubble(name):
    """What is left: a closed barrier 0.7 m high and 1.9 m wide. Low cover: it stops a shot at the knees, and the hero behind it stays in view."""
    m = Mesh(name)
    k = "abc".index(name[-1])
    r = m.rng
    side = 1 if k != 1 else -1
    drum(m, 0, .14, 1.04, "azure", .85)
    # The shaft under the floor broke in round slices. They stand on edge and lean on each other like fallen books.
    for i in range(6):
        x = -.8 + i * .31
        wide = (.52, .6, .66, .62, .56, .5)[i if side > 0 else 5 - i]
        at = T((x, wide * .47, r.uniform(-.08, .08))) @ RY(r.uniform(-.2, .2)) @ Matrix.Rotation(math.pi / 2 - side * r.uniform(.12, .3), 4, "Z")
        for a in (0, math.pi / 4):
            m.block((wide * .9, .25, wide * .9), at @ RY(a + .2 * i), ("pale", "worn", "kerb", "pale", "worn", "kerb")[i], P.warm(r.uniform(.94, 1)), .045, .012)
        m.block((wide * .5, .28, wide * .5), at @ RY(.4), "azure", 1.0, .03)  # blue core of each slice
    part = Mesh("head")  # a curl of its head leans on the front
    volutes(part, 0, 0, sides=(1,))
    m.add(part, T((-side * .3, .1, .42)) @ Matrix.Rotation(-.35, 4, "X") @ RY(0 if side > 0 else math.pi) @ Matrix.Diagonal((.95, .95, .6, 1)))
    for i in range(14):
        a, s = i * 2.4, r.uniform(.13, .28)
        x, z = math.cos(a) * r.uniform(.7, .95), math.sin(a) * r.uniform(.4, .66)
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
def wall_rows(r):
    """The leaves of the lower 1.5 m of a wall."""
    rows = [(.3, "abyss", .06)]
    while sum(h for h, *_ in rows) < 1.28:
        rows.append((r.choice((.2, .26, .34)), r.choice(("cobalt", "azure", "cobalt", "abyss")), r.uniform(-.05, .03)))
    left = 1.5 - sum(h for h, *_ in rows)
    rows[-1] = (rows[-1][0] + left, *rows[-1][1:])
    return rows


def door():
    """2 x 2.5 m of wall that is one slab. Same leaves, same joints and same curl as the wall beside it. Only one thing is wrong: its curl turns the other way."""
    m = Mesh("door")
    r = m.rng
    a, b = TIERS[1]
    for x in (-.5, .5):
        part = Mesh("column")
        part.rng = r
        y = strata(part, 1, 0, wall_rows(r))
        for _ in range(2):
            y = strata(part, 1, y, [(.27, a, r.uniform(-.02, .05)), (.23, b, r.uniform(-.04, .04))])
        if x < 0:
            relief(part, CURL_SIZE, CURL_UP, .055, flex=1.0, wrong=True)
        m.add(part, T((x, 0, 0)))
    m.block((1.96, 2.46, .1), T((0, 1.24, -.5)), "under", .3, 0)  # closes the back when it stands open
    return m


def frame():
    """The light round the slab. Hidden until the game asks for it. The right bar stands in front of the post of the wall, which covers the last 0.35 m of the slab."""
    m = Mesh("door-frame", "glow")
    for size, at in (((.05, 2.5, .05), (-.985, 1.25, .09)), ((.05, 2.5, .05), (.63, 1.25, .09)), ((1.665, .05, .05), (-.1775, 2.5, .09))):
        m.block(size, T(at), "white", (.55, .88, 1.0), 0)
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
    pale, amber, rim = (.86, .42, .30), (.50, .13, .10), (.68, .25, .17)  # coral: gold belongs to the ore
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
