"""Shapes of the hut. Metres, Y up. The origin is the middle of the doorstep, on the ground. The door looks along +Z, the hut goes back to z -8."""
import math

from mathutils import Matrix

import tiles  # noqa: F401  (first: it gives the toolkit its colours)
from kit import TAU, Mesh, V, turn

T = Matrix.Translation
ROOF = ("ember", "rust", "ember", "amber", "ember", "rust")


def run(profile, step):
    """Points along a polyline, about step apart: [(point, direction)]."""
    out, pts = [], [V((*p, 0)) for p in profile]
    total = sum((b - a).length for a, b in zip(pts, pts[1:]))
    n = max(1, round(total / step))
    for k in range(n):
        d = (k + .5) * total / n
        for a, b in zip(pts, pts[1:]):
            l = (b - a).length
            if d <= l:
                out.append((a.lerp(b, d / l), (b - a) / l))
                break
            d -= l
    return out, total / n


def shingles(m, profile, z0, z1, side, step=.52, wide=.62, thick=.16, flex=0, swell=lambda z: 0, holes=()):
    """Thick wooden leaves in rows from the eaves (first point) to the ridge."""
    r = m.rng
    rows, h = run(profile, step)
    for k, (p, d) in enumerate(rows):
        a = math.atan2(d.y, d.x)
        z = z0 - (k % 2) * wide / 2
        while z < z1 - .02:
            w = wide * r.uniform(.8, 1.25)
            e = min(z + w, z1 + r.uniform(0, .08))
            s = max(z, z0 - r.uniform(0, .08))
            mid = (s + e) / 2
            hole = any(abs(p.y - y) < hy and abs(mid - zz) < hz for y, zz, hy, hz in holes)
            if e - s > .1 and not hole:
                at = T((side * (p.x + swell(mid)), p.y, mid)) @ Matrix.Rotation(side * a if side > 0 else math.pi - a, 4, "Z") @ Matrix.Rotation(side * .13, 4, "Z")
                size = (h * 1.36, thick * r.uniform(.85, 1.2), e - s - .025)
                start = len(m.faces)
                m.block(size, at, ROOF[(k * 2 + r.randrange(3)) % 6], r.uniform(.84, 1.06), 0, .012, skip=lambda n: n.y < -.4)
                for f in m.faces[start:]:
                    f[4][:] = [flex] * len(f[0])
            z += w


def beam(m, a, b, w=.22, tile="beam", tint=1.0, deep=None, chamfer=.03):
    """A square timber from a to b."""
    a, b = V(a), V(b)
    d = b - a
    q = V((1, 0, 0)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    m.block((d.length, w, deep or w), T((a + b) / 2) @ q, tile, tint, chamfer, .008)


def antenna(m, side, y, z, k=1.0, tile="beam"):
    """The curl of a moth at each end of the roof."""
    pts = [(0, y - .5, z), (side * .5 * k, y + .35 * k, z + .06), (side * 1.15 * k, y + .95 * k, z + .12), (side * 1.8 * k, y + 1.0 * k, z + .16), (side * 2.0 * k, y + .55 * k, z + .16), (side * 1.68 * k, y + .38 * k, z + .16)]
    m.tube(pts, [.17, .15, .12, .1, .09, .07], 6, 14, tile, 1.15, .05)


def ring(m, at, r, w, n, size, tile, tint=1.0, jitter=.02, spin=.2):
    """Blocks in a circle in the xy plane of at."""
    for k in range(n):
        a = TAU * k / n
        m.block(size, at @ T((math.cos(a) * r, math.sin(a) * r, 0)) @ turn(0, 0, a + m.rng.uniform(-spin, spin)), tile, m.rng.uniform(.85, 1.1) * tint, .03, jitter)


def disc(m, at, r, tile, tint=1.0, n=16, flex=0):
    pts = [at @ V((math.cos(TAU * k / n) * r, math.sin(TAU * k / n) * r, 0)) for k in range(n)]
    m.face(pts, None, tile, tint, [flex] * n)
