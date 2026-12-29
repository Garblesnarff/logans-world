"""Every mesh of the Windfall kit. Set pieces are authored in world space, repeated props at the origin."""
import math
import random

from mathutils import Matrix, Vector

from kit import TAU, Mesh, bake, smooth, srgb, turn

V = Vector
SLOPE = math.atan(.5)

# The cradle: a broken stone ring that stands behind the tree. Angles run from +X over the top.
CRADLE = V((0, 1.95, -11.0))
RADIUS, BAND, DEPTH = 3.95, .92, 1.05
LEFT, RIGHT = (70, 194), (-14, 37)              # standing arcs, degrees
CRADLE_SEEDS = [177, 161, 145, 129, 113, 97, 81, 22, 6]  # wake order runs up the left horn, then the stub
SHARD_SEEDS = [-9, 9]                           # the two missing seeds, on the fallen piece


def height(z):
    return max(0, min(1.5, (-z - 2) / 2))


def polar(p):
    """Block space (x along the arc in radians x RADIUS, y radial, z depth) to the ring plane."""
    a = p.x / RADIUS
    r = RADIUS + p.y
    return V((math.cos(a) * r, math.sin(a) * r, p.z))


def arc(m, a0, a1, broken0=False, broken1=False, tile="stone", moss=True):
    """A run of wedge stones between two angles (degrees), with ragged ends."""
    r = m.rng
    a0, a1 = math.radians(a0) * RADIUS, math.radians(a1) * RADIUS
    n = max(2, round((a1 - a0) / .82))
    cuts = [a0] + [a0 + (a1 - a0) * (i + r.uniform(-.14, .14)) / n for i in range(1, n)] + [a1]
    for i, (s, e) in enumerate(zip(cuts, cuts[1:])):
        end = (i == 0 and broken0) or (i == n - 1 and broken1)
        for half in (0, 1):  # an outer and an inner course, so no joint runs through
            mid = r.uniform(-.06, .1)
            y0, y1 = (mid, BAND / 2) if half else (-BAND / 2, mid)
            s1, e1 = s, e
            if end:
                cut = r.uniform(.15, .55) * (e - s)
                s1, e1 = (s + cut * (1 - half * .7), e) if i == 0 and broken0 else (s, e - cut * (.3 + half * .7))
            depth = DEPTH * r.uniform(.94, 1.04)
            t = r.uniform(.93, 1.0)
            at = Matrix.Translation((0, 0, r.uniform(-.03, .03)))
            m.block((e1 - s1 - .02, y1 - y0 - .018, depth), at, tile, (t, t * .985, t * .955), .055, .018,
                    warp=lambda p, c=(s1 + e1) / 2, q=(y0 + y1) / 2: polar(V((c - p.x, p.y + q, p.z))), top="moss" if moss and half and r.random() < .7 else None)


def socket(m, angle, face, frame=None, radius=RADIUS):
    """A dark almond recess with a raised rim. The glowing seed sits in it."""
    frame = frame or Matrix()
    a = math.radians(angle)
    z = face * (DEPTH / 2 + .012)
    c, s = math.cos(a), math.sin(a)
    n = 10

    def ring(k, lift):
        out = []
        for i in range(n):
            t = TAU * i / n
            u, v = math.cos(t) * .37 * k, math.sin(t) * .2 * k * abs(math.sin(t)) ** .35
            r = radius + u
            out.append(frame @ V((c * r - s * v, s * r + c * v, z + face * lift)))
        return out if face > 0 else out[::-1]
    inner, outer, rim = ring(1.0, .03), ring(1.42, -.02), ring(1.2, .05)
    m.face(inner, tile="carved", tint=(.13, .11, .2))
    for i in range(n):
        j = (i + 1) % n
        m.face([outer[i], outer[j], rim[j], rim[i]], tile="stone")
        m.face([rim[i], rim[j], inner[j], inner[i]], tile="carved", tint=.8)


def cradle_part(name, span, seeds, broken0, broken1):
    m = Mesh(name, "stone")
    arc(m, *span, broken0, broken1)
    for a in seeds:
        for f in (-1, 1):
            socket(m, a, f)
    return m


def ring_root(m, a0, a1, turns, r0, r1, phase=0.0, out=.0):
    """A root that winds round the stone band."""
    pts, rad = [], []
    n = max(4, round(abs(a1 - a0) / 13))
    for i in range(n + 1):
        t = i / n
        a = math.radians(a0 + (a1 - a0) * t) * RADIUS
        w = phase + TAU * turns * t
        y = math.cos(w) * (BAND / 2 + .1 + out)
        z = math.sin(w) * (DEPTH / 2 + .1 + out)
        pts.append(polar(V((a, y, z))))
        rad.append(r0 + (r1 - r0) * t)
    m.tube(pts, rad, 6, n * 3, "bark", top="moss")


def cradle():
    left = cradle_part("cradle-left", LEFT, CRADLE_SEEDS[:7], False, False)
    right = cradle_part("cradle-right", RIGHT, CRADLE_SEEDS[7:], False, True)
    # The left horn ends in a broken crown, the right horn in a snapped stump.
    for k, (a, y, z, s) in enumerate(((68, .12, .1, .5), (66.5, -.2, -.2, .42), (71, .3, -.15, .4))):
        left.rock((s, s * .8, s * 1.2), Matrix.Translation(polar(V((math.radians(a) * RADIUS, y, z)))), "stone", .95)
    roots = Mesh("cradle-roots", "stone")
    ring_root(roots, 196, 92, 1.6, .24, .05, .4)
    ring_root(roots, 196, 124, -1.1, .2, .05, 2.2, .04)
    ring_root(roots, 195, 146, .7, .26, .06, 4.0, .02)
    ring_root(roots, -16, 31, 1.1, .22, .06, 1.0)
    ring_root(roots, -16, 18, -.8, .18, .05, 3.4, .03)
    for m in (left, right, roots):
        for f in m.faces:
            for p in f[0]:
                p += CRADLE
    return left, right, roots


def shard():
    """The missing piece of the cradle. It fell into the meadow and stands where the pillar stood. Origin on the ground."""
    m = Mesh("fallen-shard", "stone")
    arc(m, -20, 17, True, True, moss=False)
    frame = turn(yaw=math.radians(-38), roll=math.radians(5), at=(.1, 1.12, 0)) @ Matrix.Translation((-RADIUS, 0, 0))
    for a in SHARD_SEEDS:
        for f in (-1, 1):
            socket(m, a, f)
    for f in m.faces:
        for i, p in enumerate(f[0]):
            f[0][i] = frame @ p
    r = m.rng
    for i in range(9):  # rubble collar: fills the 0.8 m footprint so the collision edge is visible
        a = TAU * i / 9 + r.uniform(-.1, .1)
        s = V((r.uniform(.42, .56), r.uniform(.3, .62), r.uniform(.3, .4)))
        m.block(s, turn(yaw=-a + math.pi / 2, pitch=r.uniform(-.12, .12), at=(math.cos(a) * .6, s.y * .32, math.sin(a) * .6)),
                "stone" if i % 3 else "carved", r.uniform(.88, 1), .06, .03, top="moss" if i % 2 else None)
    m.rock((1.2, .55, 1.2), turn(at=(0, .12, 0)), "moss", 1.0, .1)
    m.tube([(.62, .02, .35), (.5, .5, .42), (.05, .86, .62), (-.35, 1.3, .3), (-.28, 1.65, -.2)], [.1, .09, .075, .05, .02], 5, 10, "bark")
    return m, frame


# --- Bridge ---------------------------------------------------------------

def deck_frame(z, lift=0.0, x=0.0, yaw=0.0):
    """Local frame on the walk plane at depth z: x across, y normal to the slope, z along it."""
    return Matrix.Translation((x, height(z), z)) @ Matrix.Rotation(SLOPE, 4, "X") @ Matrix.Translation((0, lift, 0)) @ Matrix.Rotation(yaw, 4, "Y")


def bridge():
    deck, frame, rails, patch = Mesh("bridge-deck"), Mesh("bridge-frame"), Mesh("bridge-rails"), Mesh("bridge-repairs")
    r = random.Random("bridge")
    n = 15
    for i in range(n):
        z = -2 - 3 * (i + .5) / n
        fresh = i in (4, 5, 10)
        a, b = -1.55 - r.uniform(-.1, .14), 1.55 + r.uniform(-.1, .14)
        if i == 7:
            b = 1.36                      # snapped end, outside the 1.25 m walk line
        if i == 12:
            a = -1.38
        thick = r.uniform(.06, .085)
        m = patch if fresh else deck
        t = r.uniform(.82, 1.0)
        cut = r.uniform(-.4, .4)
        for s, e in ((a, cut), (cut, b)):   # two boards per row, so the grain keeps its scale
            m.block((e - s - .012, thick, 3.354 / n - r.uniform(.006, .016)), deck_frame(z, -thick / 2 - .004, (s + e) / 2, r.uniform(-.006, .006)),
                    "fresh" if fresh else "wood", t, .012, .003)
        for x in (-1.12, 1.12):            # flush pegs
            m.block((.055, .02, .055), deck_frame(z, -.008, x), "carved", .5, 0, 0)
    # Mending battens lie outside the walk line.
    for x, z0, z1 in ((-1.42, -2.75, -3.35), (1.43, -3.3, -4.35)):
        zm = (z0 + z1) / 2
        patch.block((.13, .05, abs(z1 - z0) * 1.118), deck_frame(zm, .026, x, .05), "fresh", .95, .012, .004)
        for z in (z0 - .1, z1 + .1):
            patch.block((.17, .035, .07), deck_frame(z, .055, x), "rope", 1.0, .01, 0)
    # Two log stringers, cross beams and a trestle that stands in the stream.
    for x in (-1.12, 1.12):
        frame.tube([(x, height(z) - .27, z) for z in (-1.7, -2.6, -3.5, -4.4, -5.3)], [.17, .16, .155, .16, .175], 7, 8, "wood", .8, .05)
    for z in (-2.35, -3.5, -4.65):
        frame.tube([(-1.62, height(z) - .47, z), (0, height(z) - .49, z), (1.62, height(z) - .47, z)], [.1, .11, .1], 6, 4, "wood", .7, .05)
    for x in (-1, 1):
        frame.tube([(x * 1.28, .3, -3.5), (x * 1.42, -1.2, -3.5), (x * 1.58, -3.1, -3.5)], [.13, .14, .16], 6, 5, "wood", .72, .06)
        frame.tube([(x * 1.3, -.05, -3.44), (-x * 1.5, -2.3, -3.44)], [.065, .065], 5, 3, "wood", .8, .05)
        frame.block((.34, .1, .34), turn(at=(x * 1.36, -.5, -3.5)), "rope", .9, .03)
        # Diagonal struts from the trestle to the log beams.
        for z in (-2.5, -4.5):
            frame.tube([(x * 1.4, -1.0, -3.5), (x * 1.16, height(z) - .4, z)], [.07, .06], 5, 3, "wood", .78, .05)
    posts = [(-1.68, -2.22), (1.68, -2.22), (-1.68, -4.78), (1.68, -4.78)]
    for k, (x, z) in enumerate(posts):
        y = height(z)
        lean = (.05, -.03, -.04, .06)[k]
        at = turn(yaw=(.1, -.06, .05, .12)[k], roll=lean, at=(x, y, z))
        rails.block((.25, 1.95, .25), at @ Matrix.Translation((0, .28, 0)), "wood", .85, .035, .01)
        rails.block((.33, .1, .33), at @ Matrix.Translation((0, 1.28, 0)), "carved", .95, .025)
        rails.rock((.25, .33, .25), at @ Matrix.Translation((0, 1.48, 0)), "stone", 1.0, .04)
        rails.block((.31, .13, .31), at @ Matrix.Translation((0, .92, 0)), "rope", 1, .03)
    for x in (-1, 1):
        mids = [(x * 1.66, -3.08), (x * 1.66, -3.95)]
        for q, z in mids:
            rails.block((.1, 1.12, .1), turn(roll=.04 * x, at=(q, height(z) + .16, z)), "fresh" if x > 0 and z < -3.5 else "wood", .85, .015)
        stops = [(x * 1.68, -2.22, .92)] + [(q, z, .66) for q, z in mids] + [(x * 1.68, -4.78, .92)]
        for level, rad in ((0, .034), (-.36, .024)):
            pts = []
            for (x0, z0, h0), (x1, z1, h1) in zip(stops, stops[1:]):
                for t in (0, .5):
                    z = z0 + (z1 - z0) * t
                    pts.append((x0 + (x1 - x0) * t, height(z) + h0 + (h1 - h0) * t + level - (.09 if t else 0), z))
            x1, z1, h1 = stops[-1]
            pts.append((x1, height(z1) + h1 + level, z1))
            rails.tube(pts, [rad] * len(pts), 5, 12, "rope", 1.0, 0, (False, False))
    return deck, frame, rails, patch


def abutment():
    """Stacked stone pier that carries one corner of the bridge. Origin at the walk surface, faces +Z."""
    m = Mesh("bridge-abutment")
    r = m.rng
    y = -.16
    for row in range(5):
        h = r.uniform(.4, .5)
        w = 1.0 + row * .12
        split = r.uniform(-.15, .15)
        for s, e in ((-w / 2, split), (split, w / 2)):
            m.block((e - s - .02, h - .02, .62 + row * .07), turn(yaw=r.uniform(-.04, .04), at=((s + e) / 2, y - h / 2, .02)),
                    "stone" if row < 3 else "carved", r.uniform(.82, .95), .05, .02, top="moss", skip=lambda n: n.z < -.7)
        y -= h
    return m


# --- Banks ----------------------------------------------------------------
# Modules are 1.5 m wide. The walk edge is z = 0, the drop faces +Z.
LAYERS = [(-.10, -.55, "soil", .02), (-.5, -1.05, "band", .10), (-1.0, -1.85, "rock", .04), (-1.75, -2.2, "band", .16), (-2.1, -3.25, "deep", .24)]
hide_back = lambda n: n.z < -.3


def strata(m, x0, x1, y0, y1, tile, out, depth=.75):
    """One weathered bed: a leaning block with uneven faces, so joints never line up like masonry."""
    r = m.rng
    skew, lean, belly = r.uniform(-.13, .13), r.uniform(-.07, .07), r.uniform(.02, .12)
    w, h = x1 - x0, y0 - y1

    def warp(p):
        u, k = p.x / w * 2, p.y / h * 2
        return V((p.x + skew * k * .5, p.y + lean * u, p.z + (belly * (1 - k * k) + .05 * math.sin(u * 2 + skew * 40) if p.z > 0 else 0)))
    m.block((w + .1, h + .05, depth + out), turn(at=((x0 + x1) / 2, (y0 + y1) / 2, (out - depth) / 2)), tile, r.uniform(.88, 1), min(.11, h * .28), .05,
            warp=warp, skip=hide_back, top="moss" if r.random() < .32 else None)


def cliff(name, seed_shift, hollow=False):
    m = Mesh(name)
    r = m.rng
    for y0, y1, tile, push in LAYERS:
        if tile == "rock":
            cut = r.uniform(-.45, .45)
            cuts = [-.75, cut, .75]
        elif tile == "deep":
            cuts = [-.75, r.uniform(-.35, 0), r.uniform(.2, .5), .75]
        elif tile == "soil":
            cuts = [-.75, .75]
        else:
            cuts = [-.75, .75] if r.random() < .5 else [-.75, r.choice((-.3, .35)), .75]
        for s, e in zip(cuts, cuts[1:]):
            out = push + r.uniform(0, .22)
            if hollow and tile in ("rock", "band") and y0 > -1.7:
                out -= .3
            dy = r.uniform(-.05, .05) if tile != "soil" else 0
            strata(m, s, e, y0 + dy, y1 + dy, tile, out)
    return m


def buttress():
    """Rock spur that stands off the bank and breaks its line. Origin at the walk edge, drop faces +Z. Top stays 0.7 m below the edge."""
    m = Mesh("bank-buttress")
    r = m.rng
    for x, w, top, out in ((-.45, .95, -1.15, .75), (.4, .85, -.72, .55), (.95, .7, -1.7, .85)):
        y = top
        for tile, h in (("rock", .62), ("band", .34), ("rock", .55), ("deep", 1.4)):
            if y < -3.1:
                break
            m.block((w * r.uniform(.94, 1.1), h + .04, out + .5), turn(yaw=r.uniform(-.12, .12), at=(x, y - h / 2, (out - .5) / 2)), tile, r.uniform(.9, 1), .12, .07, skip=hide_back, top="turf" if y == top else "moss")
            y -= h
            out += r.uniform(-.02, .1)
    return m


def footing():
    m = Mesh("cliff-footing")
    r = m.rng
    for y0, y1, tile, push in ((0, -.62, "rock", .1), (-.62, -1.5, "deep", .24)):
        cut = r.uniform(-.3, .3)
        for s, e in ((-.75, cut), (cut, .75)):
            out = push + r.uniform(0, .18)
            m.block((e - s + .03, y0 - y1 + .03, .7 + out), turn(at=((s + e) / 2, (y0 + y1) / 2, out / 2 - .35)), tile, r.uniform(.9, 1), .06, .035,
                    skip=lambda n: n.z < -.3, top="moss" if r.random() < .5 else None)
    return m


def corner():
    """Outer corner column. The walk corner is at the origin, the drops face +X and +Z."""
    m = Mesh("cliff-corner")
    r = m.rng
    for y0, y1, tile, push in LAYERS:
        out = push + r.uniform(.06, .2)
        m.block((1 + out, y0 - y1 + .03, 1 + out), turn(yaw=r.uniform(-.05, .05), at=(out / 2 - .5, (y0 + y1) / 2, out / 2 - .5)), tile,
                r.uniform(.92, 1), .16, .05, skip=lambda n: n.z < -.6 or n.x < -.6, top="moss")
    return m


def turf(name):
    """Turf lip: 1.5 m of overhanging sod with ragged strands. Its top slopes down from the walk edge."""
    m = Mesh(name)
    r = m.rng
    n = 5
    w = 1.5 / n
    for i in range(n):
        x = -.75 + w * (i + .5)
        out, drop = r.uniform(.14, .27), r.uniform(.2, .34)
        a, b = x - w / 2 - .005, x + w / 2 + .005
        top, lip = -.004, -.05 - r.uniform(0, .04)
        m.face([(a, top, -.06), (a, lip, out), (b, lip, out), (b, top, -.06)], tile="turf", tint=.98)
        m.face([(a, lip, out), (a, lip - drop * .5, out + .02), (b, lip - drop * .5, out + .02), (b, lip, out)], tile="turf", tint=.86)
        for side, q in ((-1, a), (1, b)):
            pts = [(q, top, -.06), (q, lip, out), (q, lip - drop * .5, out + .02), (q, lip - drop * .5, -.06)]
            m.face(pts[::-1] if side < 0 else pts, tile="turf", tint=.7)
        for k in range(2):  # hanging strands taper to a point
            q = a + w * (k + r.uniform(.25, .75)) / 2
            h, s = r.uniform(.16, .5), r.uniform(.045, .075)
            y = lip - drop * .5 + .02
            m.face([(q - s, y, out + .015), (q + r.uniform(-.03, .03), y - h, out + .0), (q + s, y, out + .015)], tile="moss" if k else "turf", tint=.9)
        m.face([(a, lip - drop * .5, -.06), (b, lip - drop * .5, -.06), (b, lip - drop * .5, out + .02), (a, lip - drop * .5, out + .02)], tile="soil", tint=.6)
    return m


def boulder(name, size, tile="rock", detail=1):
    m = Mesh(name)
    m.rock(size, None, tile, 1.0, .16, detail, top="moss")
    return m


def slabs():
    """Leaning strata slabs, broken off the bank."""
    m = Mesh("rock-slabs")
    r = m.rng
    y = 0
    for i, tile in enumerate(("rock", "band", "rock")):
        s = V((1.25 - i * .24, r.uniform(.2, .3), .85 - i * .14))
        m.block(s, turn(yaw=r.uniform(-.3, .3), roll=.12, pitch=-.08, at=(i * .07, y + s.y / 2 - .06, 0)), tile, r.uniform(.92, 1), .06, .03, top="moss" if i == 2 else None)
        y += s.y * .92
    return m


# --- Roots ----------------------------------------------------------------

def root_arch():
    """A root that rises out of the ground and dives back in. 2.4 m long."""
    m = Mesh("root-arch")
    m.tube([(-1.3, -.35, .1), (-.95, .12, .02), (-.35, .62, -.06), (.3, .56, .05), (.85, .16, .0), (1.25, -.35, -.1)], [.24, .22, .19, .17, .15, .13], 7, 15, "bark", 1.0, .1, top="moss")
    m.tube([(-.5, .5, -.04), (-.3, .36, .2), (.02, .12, .36), (.12, -.2, .42)], [.1, .09, .07, .06], 5, 6, "bark", .95)
    return m


def root_crawl():
    """Low forked root that hugs the bank. 2.6 m long."""
    m = Mesh("root-crawl")
    m.tube([(-1.4, -.2, 0), (-.8, .1, .1), (-.1, .13, -.08), (.6, .08, .1), (1.3, -.18, .0)], [.2, .2, .17, .13, .08], 6, 12, "bark", 1.0, .13, top="moss")
    m.tube([(-.3, .1, -.02), (.2, .1, -.32), (.75, -.12, -.5)], [.12, .09, .05], 5, 6, "bark")
    return m


def root_fall():
    """Roots that spill over the walk edge and down the strata. Origin on the edge, drop faces +Z."""
    m = Mesh("root-fall")
    r = m.rng
    for x, w, d in ((-.42, .15, 2.6), (.05, .2, 3.4), (.5, .13, 2.0), (.78, .08, 1.3)):
        b = r.uniform(-.3, .3)
        m.tube([(x * .6, -.14 - w * 1.25, -.2), (x * .8, -.05 - w * 1.15, .2), (x, -.55, .5), (x + b * .5, -d * .55, .44), (x + b, -d, .52)], [w * .9, w, w * .95, w * .7, w * .25], 6, 11, "bark", 1.0, .12, top="moss")
    return m


# --- Seeds and small life ---------------------------------------------------

def almond(m, length, width, lift, tile="white", tint=1.0, y=0.0, keel=0.0):
    n = 5
    left = [V((-width / 2 * math.sin(math.pi * (i / n) ** .85), y, length * (i / n - .5))) for i in range(n + 1)]
    right = [V((-p.x, p.y, p.z)) for p in left]
    spine = [V((0, y + keel * math.sin(math.pi * i / n), length * (i / n - .5))) for i in range(n + 1)]
    for i in range(n):
        for a, b in ((left, spine), (spine, right)):
            q = [a[i], a[i + 1], b[i + 1], b[i]]
            q = [p for k, p in enumerate(q) if (p - q[k - 1]).length > 1e-6]
            m.face(q, tile=tile, tint=tint)


def seed_mark():
    """Flush seed carving. Long axis Z, 0.62 m. Two halves with a dark groove."""
    m = Mesh("seed-mark", "seed")
    for s in (-1, 1):
        n = 6
        for i in range(n):
            z0, z1 = [.31 * (2 * k / n - 1) for k in (i, i + 1)]
            w0, w1 = [.135 * max(0, math.cos(z / .31 * math.pi / 2)) ** .8 for z in (z0, z1)]
            q = [V((s * .014, 0, z0)), V((s * .014, 0, z1)), V((s * (.014 + w1), 0, z1)), V((s * (.014 + w0), 0, z0))]
            q = [p for k, p in enumerate(q) if (p - q[k - 1]).length > 1e-6]
            m.face(q if s > 0 else q[::-1], tile="white")
    return m


def seed_bed():
    """Dark socket under the carving, so it still reads when it sleeps."""
    m = Mesh("seed-bed")
    n = 12
    pts = []
    for i in range(n):
        t = TAU * i / n
        pts.append(V((math.sin(t) * .215 * abs(math.sin(t)) ** .3, 0, math.cos(t) * .4)))
    m.face(pts, tile="carved", tint=(.15, .12, .2))
    return m


def up(p):
    n = V((p.x * .5, 1, p.z * .5)).normalized()
    return tuple(round(c, 3) for c in n)


def blade(m, x, z, yaw, h, w, lean, low, high, bend=.35):
    d, s = V((math.sin(yaw), 0, math.cos(yaw))), V((math.cos(yaw), 0, -math.sin(yaw)))
    b = V((x, -.02, z))
    mid = b + d * lean * bend + V((0, h * .58, 0))
    tip = b + d * lean + V((0, h, 0))
    c = [low + (high - low) * t for t in (0, .55, 1)]
    m.faces.append(([b - s * w, b + s * w, mid + s * w * .62, mid - s * w * .62], [(0, 0)] * 4, "white", None, [0, 0, .45, .45], [1] * 4))
    m.faces[-1] = (*m.faces[-1][:3], (c[0], c[0], c[1], c[1]), *m.faces[-1][4:])
    m.faces.append(([mid - s * w * .62, mid + s * w * .62, tip], [(0, 0)] * 3, "white", (c[1], c[1], c[2]), [.45, .45, 1], [1] * 3))


def tuft(name, blades, h, w, spread, seed_heads=None):
    m = Mesh(name, "foliage", up)
    r = m.rng
    for i in range(blades):
        a = TAU * i / blades + r.uniform(-.3, .3)
        k = h * r.uniform(.6, 1)
        blade(m, math.cos(a) * spread * .4, math.sin(a) * spread * .4, math.pi / 2 - a + r.uniform(-.4, .4), k, w, spread * r.uniform(.5, 1.1), V((.42, .42, .5)), V((1, 1, .92)))
        if seed_heads and i % 2 == 0:
            tip = m.faces[-1][0][2]
            petals(m, tip, .05, seed_heads, 2, flat=False)
    return m


def quad(m, pts, color, flex):
    m.faces.append(([V(p) for p in pts], [(0, 0)] * len(pts), "white", tuple([color] * len(pts)), [flex] * len(pts), [1] * len(pts)))


def petals(m, c, r, color, n=4, flat=True, center=None):
    c = V(c)
    for i in range(n):
        a = TAU * i / n + .4
        d = V((math.cos(a), 0, math.sin(a)))
        s = V((-d.z, 0, d.x))
        if flat:
            quad(m, [c, c + d * r * .7 + s * r * .42 + V((0, r * .25, 0)), c + d * r * 1.15 + V((0, r * .12, 0)), c + d * r * .7 - s * r * .42 + V((0, r * .25, 0))], color, 1)
        else:
            quad(m, [c - d * r * .5 - V((0, r, 0)), c + d * r * .5 - V((0, r, 0)), c + d * r * .35 + V((0, r * 1.3, 0)), c - d * r * .35 + V((0, r * 1.3, 0))], color, 1)
    if center is not None:
        k = r * .34
        y = r * .32
        quad(m, [c + V((-k, y, -k)), c + V((-k, y, k)), c + V((k, y, k)), c + V((k, y, -k))], center, 1)


GREEN = V(srgb(0x6FAE45))


def flower(name, height_, color, n, r, center, stems=2, bell=False):
    m = Mesh(name, "flower", up)
    g = m.rng
    for i in range(stems):
        a = TAU * i / stems + g.uniform(-.5, .5)
        k = height_ * g.uniform(.7, 1)
        x, z = math.cos(a) * .07, math.sin(a) * .07
        blade(m, x, z, math.pi / 2 - a, k, .011, .05, GREEN * .5, GREEN)
        petals(m, m.faces[-1][0][2], r, V(srgb(color)), n, not bell, V(srgb(center)) if center else None)
        blade(m, x, z, g.uniform(0, 6), k * .5, .022, .1, GREEN * .5, GREEN * 1.05)
    return m


def fern():
    m = Mesh("fern", "foliage", up)
    r = m.rng
    for i in range(7):
        a = TAU * i / 7 + r.uniform(-.2, .2)
        d, s = V((math.cos(a), 0, math.sin(a))), V((-math.sin(a), 0, math.cos(a)))
        L = r.uniform(.36, .52)
        prev = V((0, 0, 0))
        for k in range(4):
            t = (k + 1) / 4
            q = d * L * t + V((0, .34 * math.sin(t * 2.5), 0))
            w = .1 * (1 - t * .75)
            v = .5 + .5 * t
            m.faces.append(([prev - s * w * 1.1, prev + s * w * 1.1, q + s * w * .4, q - s * w * .4], [(0, 0)] * 4, "white",
                            tuple(V((.86, .98, .9)) * (c * .95) for c in (v - .16, v - .16, v, v)), [t - .25, t - .25, t, t], [1] * 4))
            prev = q
    return m


def reeds():
    m = Mesh("reeds", "foliage", up)
    r = m.rng
    for i in range(7):
        a = r.uniform(0, TAU)
        x, z = math.cos(a) * r.uniform(.05, .3), math.sin(a) * r.uniform(.05, .3)
        h = r.uniform(.8, 1.35)
        blade(m, x, z, a, h, .028, .22, V((.4, .45, .45)), V((.95, 1, .8)))
        if i % 3 == 0:
            tip = m.faces[-1][0][2]
            petals(m, tip - V((0, .05, 0)), .07, V((.55, .3, .2)), 2, False)
    return m


def ivy():
    """Hanging strand for the strata. Origin at the top, 1.3 m long, faces +Z."""
    m = Mesh("ivy", "foliage", lambda p: (0, .55, .835))
    r = m.rng
    for s in range(4):
        x, L = (s - 1.5) * .16 + r.uniform(-.05, .05), r.uniform(.6, 1.3)
        n = round(L / .11)
        for k in range(n):
            y = -L * k / n
            w = .075 * (1 - .5 * k / n)
            q = V((x + math.sin(k * 1.3 + s) * .045, y, .02 + .03 * (k % 2)))
            tilt = .06 if k % 2 else -.06
            v = .62 + .38 * r.random()
            quad(m, [q + V((-w, .02 + tilt, 0)), q + V((0, -.11, .05)), q + V((w, .02 - tilt, 0)), q + V((0, .06, .01))], V((v, v, v * .9)), k / n * .5)
    return m


def shrub():
    m = Mesh("shrub", "kit")
    r = m.rng
    for i, (x, y, z, s) in enumerate(((0, .22, 0, .72), (.3, .14, .12, .5), (-.28, .13, .1, .52), (.04, .16, -.26, .5))):
        m.rock((s, s * .8, s), turn(yaw=i, at=(x, y, z)), "leaf" if i % 2 else "turf", .95, .16, 1, top="moss", skip=lambda n: n.y < -.6)
    return m


def mushrooms():
    m = Mesh("mushrooms")
    for x, z, h, w in ((0, 0, .15, .13), (.12, .05, .1, .09), (-.06, .11, .08, .08)):
        m.tube([(x, -.02, z), (x + .01, h, z)], [w * .28, w * .22], 5, 1, "stone", 1.0, 0, (False, False))
        m.rock((w * 1.7, w * .95, w * 1.7), turn(at=(x + .01, h, z)), "band", (1, .82, .72), .04, 1, skip=lambda n: n.y < -.8)
    return m


def ribbon():
    """Cloth strips tied to the rail by people who once came here to heal. Origin at the knot."""
    m = Mesh("ribbon", "flower", lambda p: (.35, .5, .79))
    for k, (x, color, L) in enumerate(((-.05, 0xF4E3B8, .42), (.0, 0xE8785A, .55), (.06, 0x8FC6D8, .36))):
        c = V(srgb(color))
        for i in range(3):
            t0, t1 = i / 3, (i + 1) / 3
            quad(m, [(x - .032, -L * t0, .01 * k), (x - .032 + .01 * i, -L * t1, .01 * k + .02), (x + .032 + .01 * i, -L * t1, .01 * k + .02), (x + .032, -L * t0, .01 * k)], c * (1 - .1 * i), t1)
            f = m.faces[-1]
            m.faces[-1] = (*f[:4], [t0, t1, t1, t0], f[5])
    return m


def drift_seed():
    """Windborne seed: the carving in miniature, folded along its groove."""
    m = Mesh("drift-seed", "seed")
    almond(m, .17, .085, 0, keel=.03)
    for f in list(m.faces):  # the underside
        m.faces.append((f[0][::-1], f[1][::-1], *f[2:]))
    return m


# --- Distance -------------------------------------------------------------

def canopy(name, blobs, trunk, tile):
    m = Mesh(name, "far")
    m.tube([(0, -1.5, 0), (.12, trunk * .5, 0), (0, trunk, .1)], [.55, .4, .34], 6, 3, "bark", .85, .1, (False, False))
    for i, (x, y, z, s) in enumerate(blobs):
        m.rock((s, s * .74, s * .95), turn(yaw=i * 1.3, at=(x, y, z)), tile, .96, .13, 1, top="moss" if tile == "turf" else None)
    lo, hi = m.bounds()
    for f in m.faces:  # broad light from above, dark skirts
        for k, p in enumerate(f[0]):
            f[5][k] = .35 + .65 * smooth(lo[1] + 1.5, hi[1] * .92, p.y)
    return m


def far_bank():
    m = Mesh("far-bank", "far")
    r = m.rng
    m.rock((11, 3.4, 7), turn(at=(0, -1.0, 0)), "rock", .95, .12, 2, top="turf", skip=lambda n: n.y < -.3)
    return m


def far_ridge():
    """Cluster of karst towers for the horizon, in the same strata as the arena banks."""
    m = Mesh("far-ridge", "far")
    r = m.rng
    for x, z, w, h in ((0, 0, 7.5, 20), (5.6, 1.5, 5.4, 13), (-5.4, 2, 6, 10.5), (9.8, -1, 4.4, 7.5), (-9.6, -.5, 4.6, 6), (2.6, 4.4, 4.6, 8)):
        n = 7
        rows = []
        for k, (t, g) in enumerate(((0, 1.12), (.3, 1.0), (.36, 1.05), (.66, .84), (.71, .9), (.93, .72), (1, .5))):
            rows.append([V((x + math.cos(TAU * i / n) * w / 2 * g * r.uniform(.88, 1.1), h * t + (r.uniform(-.25, .25) if 0 < k < 6 else 0), z + math.sin(TAU * i / n) * w / 2 * g * r.uniform(.88, 1.1))) for i in range(n)])
        for k, (a, b) in enumerate(zip(rows, rows[1:])):
            for i in range(n):
                j = (i + 1) % n
                m.face([a[i], b[i], b[j], a[j]], tile=("rock", "band", "rock", "band", "rock", "turf")[k], shade=[.55 + .45 * p.y / h for p in (a[i], b[i], b[j], a[j])])
        m.face(rows[-1][::-1], tile="turf")
    return m


def cascade():
    """Spring that leaves the bank under the sanctuary. Origin at the outlet, falls 2.75 m, faces +Z. v runs down."""
    m = Mesh("cascade", "water")
    path = [(0, .02, -.4), (0, 0, .1), (0, -.16, .3), (0, -.9, .46), (0, -1.8, .52), (0, -2.75, .55)]
    along = 0
    for i, (a, b) in enumerate(zip(path, path[1:])):
        L = (V(b) - V(a)).length
        w0, w1 = [.3 + .05 * k for k in (i, i + 1)]
        for s in range(3):
            x0, x1 = -1 + 2 * s / 3, -1 + 2 * (s + 1) / 3
            m.faces.append(([V((x0 * w0, a[1], a[2] - abs(x0) * .05)), V((x0 * w1, b[1], b[2] - abs(x0) * .05)), V((x1 * w1, b[1], b[2] - abs(x1) * .05)), V((x1 * w0, a[1], a[2] - abs(x1) * .05))],
                            [(0, 0)] * 4, "white", tuple(V(((x + 1) / 2, y / 4, 0)) for x, y in ((x0, along), (x0, along + L), (x1, along + L), (x1, along))), [0] * 4, [1] * 4))
        along += L
    return m


def ground():
    """The two flat walk surfaces. UVs address the painted ground directly."""
    m = Mesh("ground", "ground")
    m.flat = [((-9, 1.5, -10), (9, 1.5, -5), (0, 0), (576, 160)), ((-9, 0, -2), (9, 0, 6), (0, 160), (576, 416))]
    for (x0, y, z0), (x1, _, z1), _, _ in m.flat:
        m.faces.append(([V((x0, y, z0)), V((x0, y, z1)), V((x1, y, z1)), V((x1, y, z0))], None, "white", 1.0, [0] * 4, [1] * 4))
    return m


def shelf():
    """Rock shelf behind the upper terrace that carries the cradle. Lower than the walk edge, broken, plainly not a path."""
    m = Mesh("cradle-shelf")
    r = m.rng
    for i in range(9):
        x = -5.2 + i * 1.3
        for j in range(2):
            h = r.uniform(1.7, 2.4)
            top = 1.32 - j * .35 + r.uniform(-.22, .1) - (abs(x) > 4.4) * .5
            m.block((r.uniform(1.25, 1.5), h, 1.35), turn(yaw=r.uniform(-.12, .12), at=(x + r.uniform(-.1, .1), top - h / 2, -10.72 - j * 1.15)), ("rock", "band")[(i + j) % 2], r.uniform(.9, 1), .1, .06, top="moss")
            m.block((1.45, 2.9, 1.5), turn(yaw=r.uniform(-.08, .08), at=(x, -1.75, -10.65 - j * 1.1)), "deep", r.uniform(.9, 1), .1, .05)
    return m
