"""The three first silhouettes: python concepts.py OUT.glb. Only for the comparison."""
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import tiles
import kit
import paint
from kit import TAU, Mesh, V, turn
from shapes import T, antenna, beam, disc, ring, run, shingles

LIGHT = (1.0, .74, .30)


def front(m, g, face, door=(2.3, 2.3), window=(4.35, .72)):
    m.face([V((*p, -.3)) for p in face], None, "pale", 1)
    m.block((door[0] + .4, door[1] + .2, .24), T((0, door[1] / 2 + .1, -.2)), "beam", 1.1)
    m.block((door[0], door[1], .1), T((0, door[1] / 2, -.05)), "under", .8)
    disc(g, T((0, window[0], -.2)), window[1], "white", LIGHT)
    ring(m, T((0, window[0], -.12)), window[1] + .1, .2, 18, (.3, .34, .26), "leaf")
    for s in (-1, 1):
        g.block((.5, .5, .06), T((s * 2.15, 1.45, -.24)), "white", LIGHT, 0)


def triangle():
    m, g = Mesh("a"), Mesh("a-light", "glow")
    prof = [(5.2, .42), (4.0, 1.25), (2.75, 2.95), (1.35, 5.3), (.05, 7.7)]
    for s in (-1, 1):
        shingles(m, prof, -8.3, .75, s)
        antenna(m, s, 7.7, .6)
        beam(m, (s * 5.1, .35, .8), (s * 2.75, 2.95, .8), .26); beam(m, (s * 2.75, 2.95, .8), (0, 7.8, .8), .26)
    front(m, g, [(-4.2, 0), (4.2, 0), (3.7, 1.4), (2.7, 2.9), (0, 7.4), (-2.7, 2.9), (-3.7, 1.4)])
    return m, g


def dome():
    m, g = Mesh("b"), Mesh("b-light", "glow")
    rows, h = run([(5.3, 2.1), (4.7, 3.4), (3.2, 4.7), (1.4, 5.5), (.1, 6.0)], .55)
    for k, (p, d) in enumerate(rows):
        n = max(6, round(TAU * p.x / .7))
        for i in range(n):
            a = TAU * (i + k % 2 / 2) / n
            m.block((TAU * p.x / n - .02, .18, h * 1.4), T((0, 0, -4)) @ turn(a) @ T((0, p.y, p.x)) @ turn(0, -math.atan2(d.y, d.x) + math.pi), ("ember", "rust", "amber")[m.rng.randrange(3)], m.rng.uniform(.85, 1.05), .03)
    for i in range(22):
        a = TAU * i / 22
        m.block((1.2, 2.6, .3), T((0, 0, -4)) @ turn(a) @ T((0, 1.3, 3.9)), "pale", m.rng.uniform(.9, 1))
    m.block((2.6, 2.5, .4), T((0, 1.25, .05)), "beam", 1.1)
    m.block((2.2, 2.2, .1), T((0, 1.1, .3)), "under", .8)
    for x in (-2.4, 2.4):
        disc(g, T((x, 1.6, -.6)) @ turn(x * .22), .5, "white", LIGHT)
    return m, g


def moth():
    m, g = Mesh("c"), Mesh("c-light", "glow")
    for s in (-1, 1):
        shingles(m, [(6.4, 1.0), (5.0, 1.5), (3.2, 2.5), (1.2, 4.0), (.1, 5.0)], -4.6, .8, s, swell=lambda z: -.05)
        shingles(m, [(5.0, .9), (3.4, 1.6), (1.6, 3.2), (.1, 4.4)], -8.3, -4.4, s)
        antenna(m, s, 5.1, .8, 1.3)
        disc(g, T((s * 3.4, 2.75, -2)) @ turn(0, -math.pi / 2, 0) @ turn(0, s * -.5), .8, "white", LIGHT)
        beam(m, (s * 4.3, 0, -.2), (s * 4.3, 1.7, -.2), .3)
    front(m, g, [(-4.2, 0), (4.2, 0), (4.2, 1.7), (3.2, 2.4), (0, 4.8), (-3.2, 2.4), (-4.2, 1.7)], window=(3.35, .55))
    return m, g


out = [m for f in (triangle, dome, moth) for m in f()]
for m in out:
    if m.material == "kit":
        kit.bake(m, reach=1.0, rays=16, floor=0)
kit.write_glb(Path(sys.argv[1]), out, {"kit": {"image": "atlas"}, "glow": {"extensions": {"KHR_materials_unlit": {}}}}, {"atlas": paint.png(tiles.atlas())})
print({m.name: m.triangles for m in out})
