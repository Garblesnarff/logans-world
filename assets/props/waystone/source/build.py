"""Builds the waystone kit: stone.glb, grass.glb and waystone.json.

    python assets/props/waystone/source/build.py [--seed N] [--out DIR]      (needs bpy, numpy and pillow)

Metres, Y up, origin on the ground under the middle of the rune cube. The mesh tools and the painted palette are the
ones of Windfall Meadow, read from there and not copied, so the stone belongs to the same world.
The same seed gives the same bytes.
"""
import argparse
import json
import math
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True          # leave no cache in the Windfall folder
sys.path.insert(0, str(HERE.parents[2] / "environments/windfall/source"))
from kit import BVHTree, Mesh, V, bake, srgb, turn, write_glb  # noqa: E402
import paint  # noqa: E402

CORE, CENTRE = .512, .806             # the editable cube, where apps/web/src/stones.ts puts it
DROP = .2                             # bodies are drawn tall and then settled into the ground, see settle()
SEAT = CENTRE - CORE / 2 + DROP       # drawing height. After settle() it is .550: nothing of the kit is above that plane
FLOOR, LIP = .585, .728               # socket floor and highest rim, drawing height
VARIANTS = "abcd"
STATES = ("intact", "empty", "broken")
SIDES = ((0, 1), (1, 0), (0, -1), (-1, 0))
CORNERS = ((1, 1), (1, -1), (-1, -1), (-1, 1))


def mesh(name, seed, **kw):
    m = Mesh(name, **kw)
    m.rng = random.Random(f"waystone/{seed}/{name.split('-', 1)[-1]}")
    return m


def core_box():
    m = Mesh("core")
    m.block((CORE,) * 3, turn(at=(0, CENTRE, 0)), chamfer=0)
    return m


def settle(m):
    """Lower a drawn body by DROP: the rim keeps its size, the body gets shorter and the foot sinks and narrows."""
    for f in m.faces:
        for k, p in enumerate(f[0]):
            y = p.y - DROP if p.y > .47 else .08 + (p.y - .15) * .59375 if p.y > .15 else p.y - .07
            slim = .9 + .1 * min(1, max(0, (p.y - .12) / .2))
            f[0][k] = V((p.x * slim, y, p.z * slim))


def lean(m, angle=.13):
    """The broken body sags toward its wound. It only goes down, so it stays under the seat of the cube."""
    for f in m.faces:
        for k, p in enumerate(f[0]):
            reach = (p.x + p.z) / math.sqrt(2)
            drop = (reach + .62) * math.sin(angle) * min(1, max(0, p.y) / .25)
            f[0][k] = p + V((1, 0, 1)) * (p.y * angle / math.sqrt(2)) - V((0, max(0, drop), 0))


def inlay(m, points, at, width=.03, tint=1.0):
    """Closed gold line on a wall. points are in the wall plane, at places the plane with +Z outward."""
    pts = [V((x, y, 0)) for x, y in points]
    n = len(pts)
    mid = sum(pts, V()) / n
    inner = [p + (mid - p) * (width * 1.42 / max(.001, (mid - p).length)) for p in pts]
    for i in range(n):
        j = (i + 1) % n
        m.face([at @ q for q in (pts[i], pts[j], inner[j], inner[i])], tile="gold", tint=tint)


def diamond(r):
    return [(0, -r), (r, 0), (0, r), (-r, 0)]


def ring(r, sides=8):
    return [(math.sin((k + .5) / sides * math.tau) * r, math.cos((k + .5) / sides * math.tau) * r) for k in range(sides)]


# Each design has its own body, rim and mark. The socket, the pins and the space for the cube are the same in all four.
DESIGNS = {"a": "cradle", "b": "drum", "c": "cairn", "d": "crown"}


def stone(variant, state, seed):
    """One waystone body. Every piece has its own random stream, so breaking a stone never changes a piece that stays."""
    m = mesh(f"{state}-{variant}", seed)
    r = random.Random()

    def part(*key):
        r.seed(f"waystone/{seed}/{variant}/{key}")
        m.rng.seed(f"waystone/{seed}/{variant}/{key}/shape")
    broken = state == "broken"
    design = DESIGNS[variant]
    fresh = (1.32, 1.3, 1.2)                               # stone that weather has not touched yet
    hurt = CORNERS[0]                                      # the broken corner. The runtime turns it by quarter turns
    wound = lambda x, z: broken and x * hurt[0] + z * hurt[1] > .1
    gold = .5 if broken else .95                           # the marks go dull when the stone breaks
    part("all")
    mossy = {"cradle": .45, "drum": .25, "cairn": .8, "crown": .5}[design]
    lost_foot = r.choice(CORNERS[1:])                      # weather took one foot corner long ago
    tone = lambda lo=.86, hi=1.0: (lambda k: (k, k * .985, k * .96))(r.uniform(lo, hi))
    # Foot: worn slabs, half sunk.
    for k, (x, z) in enumerate(CORNERS + SIDES):
        part("foot", k)
        corner = k < 4
        gone = corner and (x, z) == lost_foot
        size = (.33, .26 - .1 * gone, .33) if corner else ((.43, .235, .33) if x == 0 else (.33, .235, .43))
        at = V((x * .385, .045 - .035 * gone - r.uniform(0, .02), z * .385))
        yaw, tip = r.uniform(-.05, .05) + .12 * gone, r.uniform(-.03, .03)

        def cut(p, x=x, z=z, corner=corner):
            over = p.x * x + p.z * z - .2 if corner else 0
            return p - V((x, 0, z)) * (max(0, over) / 2) - V((x, 0, z)) * (max(0, p.y) * .16)
        m.block(size, turn(yaw, tip, -tip, at), "rock" if k % 3 else "carved", tone(.95, 1.12), .035, .012, cut, top="moss" if r.random() < mossy else None)

    # Body.
    part("body")
    if design == "cradle":      # one tapered block between four piers
        taper = lambda p: V((p.x * (1 - p.y * .22), p.y, p.z * (1 - p.y * .22)))
        m.block((.70, .34, .70), turn(at=(0, .33, 0)), "carved", tone(.86, .92), .02, .004, taper)
        for x, z in CORNERS:
            part("pier", x, z)
            split = broken and (x, z) == hurt
            m.block((.17, .36 - .15 * split, .17), turn(r.uniform(-.04, .04) + .16 * split, .05 * split, 0, (x * .33, .325 - .07 * split, z * .33)), "stone", tone(), .025, .008,
                    lambda p: V((p.x * (1 - p.y * .25), p.y, p.z * (1 - p.y * .25))))
        wall, mark, small = .362, .118, .042
    elif design == "drum":      # eight tall staves, bound by a dark band
        m.block((.56, .34, .56), turn(at=(0, .33, 0)), "deep", .9, .02)
        for k, (x, z) in enumerate(ring(.355)):
            part("stave", k)
            short = .13 * wound(x, z)
            m.block((.27, .38 - short, .13), turn(math.atan2(x, z), -.05, 0, (x, .33 - short / 2, z)), "stone", tone(.88, 1.02), .025, .008)
        for k, (x, z) in enumerate(ring(.395)):
            if not wound(x, z) or k % 2:
                part("band", k)
                m.block((.325, .075, .1), turn(math.atan2(x, z), 0, .12 * wound(x, z), (x, .235, z)), "carved", tone(.84, .9), .012, .003)
        wall, mark, small = None, 0, 0
    elif design == "cairn":     # two courses of rough field stones
        m.block((.60, .34, .60), turn(at=(0, .33, 0)), "deep", .85, .02)
        for row, (y, size, off) in enumerate(((.25, .31, 0), (.41, .27, .5))):
            for k in range(8):
                part("rough", row, k)
                w = (k + off) / 8 * math.tau
                x, z = math.sin(w), math.cos(w)
                d = (.36 - .03 * row) / max(abs(x), abs(z)) ** .5
                if row and wound(x * d, z * d) and k != 1:
                    continue
                m.rock((size * r.uniform(.95, 1.25), .22 * r.uniform(.9, 1.1), size), turn(w + r.uniform(-.2, .2), 0, r.uniform(-.1, .1), (x * d, y, z * d)),
                       r.choice(("stone", "stone", "carved", "rock")), tone(.86, 1.05), .12, 1, "moss" if r.random() < .5 else None)
        wall, mark, small = None, 0, 0
    else:                       # crown: a slim shaft with four leaning buttresses
        m.block((.52, .38, .52), turn(at=(0, .33, 0)), "carved", tone(.84, .9), .02, .004)
        for k, (x, z) in enumerate(SIDES):
            part("buttress", k)
            split = .16 * wound(x, z)
            m.block((.25, .46 - split, .2), turn(math.atan2(x, z), -.30, 0, (x * .37, .29 - split / 2, z * .37)), "stone", tone(), .03, .01,
                    lambda p: V((p.x * (1 - p.y * .55), p.y, p.z)))
        wall, mark, small = None, 0, 0
    for k, (x, z) in enumerate(SIDES):  # gold marks, one kind for each design
        part("mark", k)
        if design == "cradle":
            if not wound(x, z):
                inlay(m, diamond(mark), turn(math.atan2(x, z), -.07, 0, (x * wall, .315, z * wall)), .036, gold)
            inlay(m, diamond(small), turn(math.atan2(x, z), -.07, 0, (x * wall, .315, z * wall)), .03, gold)
        elif design == "crown":
            if not wound(x, z):
                for y, w in ((.20, .085), (.32, .065), (.42, .045)):
                    at = turn(math.atan2(x, z), -.30, 0, (x * .37, .29, z * .37)) @ turn(at=(0, y - .29, .106))
                    m.face([at @ V(q) for q in ((-w, 0, 0), (0, -.045, 0), (0, -.005, 0), (-w, .04, 0))], tile="gold", tint=gold)
                    m.face([at @ V(q) for q in ((0, -.045, 0), (w, 0, 0), (w, .04, 0), (0, -.005, 0))], tile="gold", tint=gold)
    if design == "drum":
        for k, (x, z) in enumerate(ring(.429)):
            if not wound(x, z):
                m.block((.07, .15, .02), turn(math.atan2(x, z), -.05, 0, (x, .385, z)), "gold", gold, .008)
    if design == "cairn":
        for k, (x, z) in enumerate(SIDES):
            part("wedge", k)
            if not wound(x, z):
                inlay(m, diamond(.075), turn(math.atan2(x, z), -.1, 0, (x * .53, .28, z * .53)), .04, gold)

    # Rim round the socket.
    part("floor")
    if not broken:
        m.block((.62, .1, .62), turn(at=(0, FLOOR - .05, 0)), "deep", 1.0, .01)
    else:  # the floor is gone: pale rubble fills the socket and spills out through the wound
        m.block((.60, .12, .60), turn(at=(0, .43, 0)), "deep", .8, .02)
        for k in range(22):
            part("spill", k)
            u, w = r.uniform(-.27, .36), r.uniform(-.27, .36)
            q = r.uniform(.11, .21)
            y = .55 - .10 * max(0, u + w) + r.uniform(-.02, .03)
            m.block((q, q * .7, q * .85), turn(r.uniform(0, 6), r.uniform(-.5, .5), r.uniform(-.3, .3), (u, y, w)), r.choice(("stone", "stone", "stone", "carved")),
                    fresh if k % 3 else tone(), q * .1, q * .14)
    if design in ("cradle", "cairn"):
        for k, (x, z) in enumerate(SIDES):
            part("edge", k)
            top = LIP - .035 - r.uniform(0, .035) - (.06 * r.random() if design == "cairn" else 0)
            if wound(x, z) and k == 0:
                continue
            size = V((.57, top - .475, .155)) if x == 0 else V((.155, top - .475, .57))
            at = V((x * .392, .475 + size.y / 2, z * .392))
            if wound(x, z):  # the edge stone beside the wound is cut short on that side
                along = 2 if x else 0
                size[along] -= .3
                at[along] -= hurt[1 if x else 0] * .15
            m.block(size, turn(r.uniform(-.025, .025), 0, 0, at), "stone", tone(), .024, .007 + .012 * (design == "cairn"), top="moss" if r.random() < mossy * .5 else None)
    if design == "drum":
        for k, (x, z) in enumerate(ring(.43)):
            part("rim", k)
            drop = r.uniform(0, .03)
            if wound(x, z):
                continue
            m.block((.35, .2 - drop, .15), turn(math.atan2(x, z), 0, r.uniform(-.02, .02), (x, LIP - .105 - drop / 2, z)), "carved" if k % 2 else "stone", tone(.95, 1.06), .024, .006,
                    top="moss" if r.random() < mossy else None)
    if design != "drum":
        for x, z in CORNERS:
            part("corner", x, z)
            second = broken and (x, z) == (-hurt[0], -hurt[1])  # a smaller wound opposite, so each view shows one
            height = LIP - .455 - r.uniform(0, .016) - (.07 * r.random() if design == "cairn" else 0)
            if broken and (x, z) == hurt:
                continue
            if second:
                m.block((.17, .06, .17), turn(.2, .18, .22, (x * .392, .575, z * .392)), "stone", fresh, .02, .02)
                height = .11
            wide = .24 if design == "crown" else .2

            def claw(p, x=x, z=z):  # the outer foot of each corner stone is cut back like a corbel
                k = max(0, .02 - p.y) * (.9 if design == "crown" else .55)
                return V((p.x - x * k, p.y, p.z - z * k))
            m.block((wide, height, wide), turn(r.uniform(-.03, .03), 0, 0, (x * .392, .455 + height / 2 - .002, z * .392)), "stone", tone(.94, 1.04), .03, .006, claw,
                    top="moss" if r.random() < mossy * .7 else None)

    # Four pins carry the cube, so even its underside stays open.
    for x, z in CORNERS:
        near = x * hurt[0] + z * hurt[1]
        if broken and near > 0:
            continue
        h = .07 if broken and near == 0 else SEAT - FLOOR
        m.block((.056, h + .02, .056), turn(at=(x * .196, FLOOR + h / 2 - .01, z * .196)), "gold", gold, .008)
    if not broken:
        inlay(m, diamond(.15), turn(0, -math.pi / 2, 0, (0, FLOOR + .003, 0)), .034)
        inlay(m, diamond(.055), turn(0, -math.pi / 2, 0, (0, FLOOR + .003, 0)), .036)

    # Ivy on one side of the two designs with a flat rim, always below that rim.
    part("ivy")
    if design in ("cradle", "drum"):
        side = r.choice([s for s in SIDES if s[0] * hurt[0] + s[1] * hurt[1] < 0])
        at = turn(math.atan2(*side))
        for strand in range(4 + r.randint(0, 2)):
            x, y = r.uniform(-.33, .33), r.uniform(.5, .66)
            face = .487 if design == "cradle" else .487 - max(0, abs(x) - .17) * .6
            for k in range(r.randint(5, 10)):
                q = V((x + r.uniform(-.03, .03), y, face - max(0, .56 - y) * .16))
                y -= r.uniform(.034, .052)
                if y < .1:
                    break
                s = r.uniform(.03, .044)
                m.face([at @ (q + V(d) * s) for d in ((-1, 0, .15), (0, -1, .45), (1, 0, .15), (0, .9, -.1))], tile="leaf", tint=r.uniform(.85, 1.1))

    if not broken:
        settle(m)
    else:
        part("wound")
        # Fresh faces of the wound: pale and rough, stepped down to the ground.
        m.block((.19, .13, .19), turn(.3, .1, -.14, (.34, .41, .34)), "stone", fresh, .03, .03)
        m.block((.15, .10, .13), turn(.7, 0, .1, (.24, .47, .30)), "stone", fresh, .02, .02)
        settle(m)
        lean(m)
        # The fallen rim stones, two snapped pins and rubble lie on the ground in front of the wound.
        m.block((.056, .13, .056), turn(.4, 1.5, .5, (.60, .03, .98)), "gold", 1.0, .008)
        m.block((.056, .10, .056), turn(1.7, 1.4, .3, (1.05, .03, .72)), "gold", 1.0, .008)
        m.block((.26, .2, .17), turn(-.5, .25, .1, (.93, .08, .60)), "stone", tone(), .03, .012)
        m.block((.50, .2, .16), turn(.75, .5, .22, (.56, .16, .66)), "stone", tone(), .03, .012)
        m.block((.24, .29, .23), turn(.2, 1.25, .5, (.88, .10, .20)), "stone", tone(), .03, .01)
        m.block((.15, .13, .12), turn(.2, -.5, .1, (.20, .05, .99)), "carved", tone(), .025, .012)
        m.block((.2, .13, .17), turn(.5, .3, .2, (-.80, .05, -.52)), "stone", tone(), .03, .012)
        for k in range(18):
            a, d = r.uniform(-.25, math.pi / 2 + .25) + math.pi * (k > 12), r.uniform(.74, 1.12)
            s = r.uniform(.05, .11)
            m.block((s, s * .7, s * .8), turn(r.uniform(0, 6), r.uniform(-.4, .4), 0, (math.sin(a) * d, s * .2, math.cos(a) * d)),
                    r.choice(("stone", "stone", "carved")), tone(.95, 1.1), s * .2, s * .12)
    part("crumbs")
    if state == "empty":  # dust and crumbs that the cube left in the socket, all below the pins
        for _ in range(7):
            s = r.uniform(.022, .042)
            m.block((s, s * .6, s), turn(r.uniform(0, 6), 0, 0, (r.uniform(-.27, .27), FLOOR - DROP + s * .25, r.uniform(-.27, .27))), "deep", 1.15, s * .2, s * .1)
    return m


def finish(m, state):
    """Bake shade (the cube shades the intact socket) and drop faces that nobody can see."""
    bake(m, (core_box(),) if state == "intact" else (), rays=32, reach=.55, floor=0)
    m.faces = [f for f in m.faces if max(p.y for p in f[0]) > .001 and max(f[5]) > .02]


def grass(variant, seed):
    m = mesh(f"grass-{variant}", seed, material="foliage", normals=lambda p: (0, 1, 0))
    r = random.Random(f"waystone/{seed}/grass/{variant}")
    greens = [srgb(c) for c in (0x4C8042, 0x5F9645, 0x77AC4B, 0x92BF55, 0xB1D066)]
    blooms = [srgb(c) for c in ((0xFF6F52, 0xFFD25E), (0xC9A2FF, 0xFFF1D0), (0xFFF1D0, 0xFF6F52), (0xFFD25E, 0xC9A2FF))[VARIANTS.index(variant)]]

    def foot(a):  # distance from the middle to the foot stones in direction a
        x, z = abs(math.sin(a)), abs(math.cos(a))
        return min(.50 / max(x, z), .82 / (x + z))

    def blade(x, z, h, w, lean, yaw, color):
        side, out = V((math.cos(yaw), 0, -math.sin(yaw))) * w / 2, V((math.sin(yaw), 0, math.cos(yaw))) * lean
        o = V((x, -.01, z))
        mid, tip = o + V((0, h * .58, 0)) + out * .35, o + V((0, h, 0)) + out
        dark, light = tuple(color * .62), tuple(np_min(color * 1.12))
        m.face([o - side, o + side, mid + side * .8, mid - side * .8], tint=(dark, dark, tuple(color), tuple(color)), flex=[0, 0, .4, .4])
        m.face([mid - side * .8, mid + side * .8, tip], tint=(tuple(color), tuple(color), light), flex=[.4, .4, 1])
        return tip
    tufts = 21
    gap = r.uniform(0, math.tau)
    for t in range(tufts):
        a = gap + t / tufts * math.tau + r.uniform(-.12, .12)
        thick = .45 + .55 * math.sin(a * 2 + gap) ** 2     # full tufts and worn places, not an even skirt
        d = foot(a) + r.uniform(.015, .11)
        cx, cz = math.sin(a) * d, math.cos(a) * d
        for _ in range(round(4 + 7 * thick)):
            blade(cx + r.gauss(0, .045), cz + r.gauss(0, .045), r.uniform(.09, .17) + .11 * thick * r.random(), r.uniform(.026, .04),
                  r.uniform(.02, .1), a + r.uniform(-1, 1), greens[min(4, int(r.triangular(0, 5, 2.4)))])
    for _ in range(5):
        a = r.uniform(0, math.tau)
        d = foot(a) + r.uniform(.05, .2)
        tip = blade(math.sin(a) * d, math.cos(a) * d, r.uniform(.15, .24), .022, .03, a, greens[1])
        c, s = tuple(r.choice(blooms)), r.uniform(.022, .032)
        for k in range(2):  # two crossed squares
            q = turn(a + k * math.pi / 2, .5, 0, tip)
            m.face([q @ V(p) for p in ((-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0))], tint=(c,) * 4, flex=[1] * 4)
    for f in m.faces:  # keep every blade out of the stones and the shade soft at the foot
        for k, p in enumerate(f[0]):
            f[5][k] *= .75 + .25 * min(1, max(0, p.y) / .1)
    return m


def np_min(c):
    return [min(1, x) for x in c]


def chip(seed):
    m = mesh("chip", seed)
    m.block((1, .6, .74), None, "white", 1.0, .07, .17)
    return m


def build(seed, out):
    stones = [stone(v, s, seed) for s in STATES for v in VARIANTS]
    for m in stones:
        finish(m, m.name.split("-")[0])
    plants = [grass(v, seed) for v in VARIANTS]
    bit = chip(seed)
    out.mkdir(parents=True, exist_ok=True)
    write_glb(out / "stone.glb", [*stones, bit], {"kit": {"image": "atlas"}}, {"atlas": paint.png(paint.atlas())})
    write_glb(out / "grass.glb", plants, {"foliage": {"doubleSided": True}}, {})
    info = {}
    for m in (*stones, *plants, bit):
        lo, hi = m.bounds()
        info[m.name] = {"triangles": m.triangles, "min": [round(x, 4) for x in lo], "max": [round(x, 4) for x in hi],
                        "radius": round(max(math.hypot(p.x, p.z) for f in m.faces for p in f[0]), 4)}
    facts = {
        "version": 1, "seed": seed, "units": "metres, Y up, origin on the ground under the cube",
        "core": {"size": CORE, "centre": [0, CENTRE, 0], "seat": round(SEAT - DROP, 4), "pins": {"at": .196, "size": .056}, "floor": round(FLOOR - DROP, 4)},
        "variants": list(VARIANTS), "designs": DESIGNS, "states": list(STATES), "meshes": info,
    }
    (out / "waystone.json").write_text(json.dumps(facts, indent=1) + "\n")
    return facts


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--seed", type=int, default=64)
    p.add_argument("--out", type=Path, default=HERE.parent)
    a = p.parse_args()
    for name, i in build(a.seed, a.out)["meshes"].items():
        print(f"{name:10} {i['triangles']:5} triangles  top {i['max'][1]:.3f}  radius {i['radius']:.3f}")
