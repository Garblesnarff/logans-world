"""Generate the Windfall Meadow kit: three GLBs, the sky and the placement manifest. Seeded, no other input.

    pip install bpy==5.3.1 numpy pillow==13.0.0
    python build.py [--out DIR]
"""
import json
import math
import random
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy  # noqa: E402,F401
import numpy as np  # noqa: E402

import paint  # noqa: E402
import props as P  # noqa: E402
from kit import TAU, TEXELS, V, bake, turn, write_glb  # noqa: E402

SEED = 4545
OUT = Path(sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else Path(__file__).resolve().parent.parent
MATERIALS = {
    "kit": {"image": "atlas"}, "stone": {"image": "atlas"}, "far": {"image": "atlas"},
    "ground": {"image": "ground"},
    "foliage": {"doubleSided": True}, "flower": {"doubleSided": True},
    "seed": {"extensions": {"KHR_materials_unlit": {}}}, "water": {"extensions": {"KHR_materials_unlit": {}}},
}
TREE, SHARD = (0, -7), (3.4, 0)


def meshes():
    left, right, roots = P.cradle()
    shard, frame = P.shard()
    deck, under, rails, patch = P.bridge()
    shelf, pier, foot, edge = P.shelf(), P.abutment(), P.footing(), P.corner()
    spur = P.buttress()
    cliffs = [P.cliff("cliff-a", 0), P.cliff("cliff-b", 1), P.cliff("cliff-c", 2), P.cliff("cliff-spring", 3, True)]
    turfs = [P.turf("turf-a"), P.turf("turf-b"), P.turf("turf-c")]
    rocks = [P.boulder("boulder-a", (1.0, .72, .84)), P.boulder("boulder-b", (.62, .5, .56), "band"), P.slabs()]
    arch, crawl, fall = P.root_arch(), P.root_crawl(), P.root_fall()
    shrub, shrooms = P.shrub(), P.mushrooms()
    far = [
        P.canopy("canopy-a", [(0, 6.2, 0, 5.2), (2.2, 5.0, .6, 3.6), (-2.3, 4.9, -.3, 3.8), (.3, 4.6, 2.0, 3.4), (.2, 7.9, -.4, 3.2)], 5, "leaf"),
        P.canopy("canopy-b", [(0, 5.0, 0, 4.4), (1.7, 6.4, .2, 3.4), (-1.5, 6.9, .2, 3.0), (-.6, 4.0, 1.8, 3.0)], 4.6, "turf"),
        P.canopy("canopy-gold", [(0, 5.4, 0, 4.2), (1.7, 4.6, .8, 3.0), (-1.6, 4.5, .4, 3.0), (.1, 7.0, 0, 2.7)], 4.6, "gold"),
        P.far_bank(), P.far_ridge()]
    small = [
        P.tuft("grass-short", 4, .17, .024, .09), P.tuft("grass-long", 5, .27, .024, .13),
        P.tuft("grass-seeding", 5, .34, .02, .17, V((.95, .82, .5))),
        P.fern(), P.reeds(), P.ivy(),
        P.flower("flower-daisy", .22, 0xFFF9E6, 5, .062, 0xFFC94A),
        P.flower("flower-poppy", .26, 0xF0705A, 4, .066, 0x5B3040),
        P.flower("flower-bell", .3, 0xB39CEB, 3, .045, None, 4, True), P.ribbon()]
    seeds = [P.seed_mark(), P.seed_bed(), P.drift_seed()]

    solid = [left, right, roots]
    for m in solid:
        bake(m, [o for o in solid if o is not m] + [shelf], floor=None)
    bake(shard, floor=0)
    bake(shelf, [left, right])
    for m in (deck, patch):
        bake(m, [deck, patch, rails], reach=.5)
    bake(under, [deck, patch])
    bake(rails, [deck], reach=.6)
    for m in cliffs + [foot, pier, edge, spur]:
        bake(m)
    for m in cliffs:  # shade under the turf lip
        for f in m.faces:
            for i, p in enumerate(f[0]):
                f[5][i] *= .55 + .45 * min(1, max(0, (-.12 - p.y) / .5))
    for m in rocks + [arch, crawl, shrub, shrooms]:
        bake(m, floor=0)
    bake(fall)
    for m in turfs:
        bake(m, reach=.3)
    terrain = [P.ground(), shelf, *cliffs, foot, edge, spur, *turfs, *rocks, *far]
    built = [left, right, roots, shard, deck, under, rails, patch, pier, arch, crawl, fall]
    life = [*small, shrub, shrooms, P.cascade(), *seeds]
    return terrain, built, life, frame


class Layout:
    def __init__(self):
        self.batches = []

    def put(self, id_, mesh, rows, zone, tints=None, shadow=False, density=False, note=None):
        """rows are x, y, z, yaw, scale. density batches may be cut to a share of their count."""
        b = {"id": id_, "mesh": mesh, "zone": zone, "count": len(rows)}
        if shadow:
            b["castShadow"] = True
        if density:
            b["density"] = True
        if note:
            b["note"] = note
        b["transforms"] = [round(v, 3) + 0.0 for row in rows for v in (*row, *([0] * (5 - len(row)) if len(row) > 4 else [1]))]
        if tints is not None:
            b["tints"] = tints
        self.batches.append(b)


def layout(painted):
    L, r = Layout(), random.Random(SEED)
    one = [(0, 0, 0, 0, 1)]
    L.put("ground", "ground", one, "terrain")
    L.put("cradle-shelf", "cradle-shelf", one, "sanctuary", shadow=True)
    for n in ("cradle-left", "cradle-right", "cradle-roots"):
        L.put(n, n, one, "sanctuary", shadow=True)
    for n in ("bridge-deck", "bridge-frame", "bridge-rails", "bridge-repairs"):
        L.put(n, n, one, "bridge", shadow=True)
    L.put("fallen-shard", "fallen-shard", [(SHARD[0], 0, SHARD[1], 0, 1)], "meadow", shadow=True, note="Replaces the pillar. Fills the 0.8 m footprint.")
    L.put("bridge-abutment", "bridge-abutment", [(x, 0, -2.02, math.pi, 1) for x in (-1.35, 1.35)] + [(x, 1.5, -4.98, 0, 1) for x in (-1.35, 1.35)], "bridge", shadow=True)

    # Banks: every edge of both terraces, 12 modules of 1.5 m across and as many as fit along the sides.
    cliffs = {n: [] for n in ("cliff-a", "cliff-b", "cliff-c", "cliff-spring")}
    foot, turf, corners = [], {n: [] for n in ("turf-a", "turf-b", "turf-c")}, []
    spring = (-5.25, -5)

    def edge(x0, z0, x1, z1, yaw, y, lip=True):
        length = math.hypot(x1 - x0, z1 - z0)
        n = max(1, round(length / 1.5))
        for i in range(n):
            t = (i + .5) / n
            x, z = x0 + (x1 - x0) * t, z0 + (z1 - z0) * t
            bridge = abs(x) < 1.4 and -5.1 < z < -1.9
            name = "cliff-spring" if abs(x - spring[0]) < .3 and abs(z - spring[1]) < .1 else r.choice(("cliff-a", "cliff-b", "cliff-c"))
            k = r.uniform(0, .1)
            cliffs[name].append((x + math.sin(yaw) * k, y, z + math.cos(yaw) * k, yaw, length / n / 1.5))
            if y > 0:
                foot.append((x, y - 3.2, z, yaw, 1.02))
            if lip and not bridge:
                turf[r.choice(tuple(turf))].append((x, y, z, yaw, length / n / 1.5))
    pi = math.pi
    for y, z0, z1 in ((0, -2, 6), (1.5, -10, -5)):
        edge(-9, z1, 9, z1, 0, y)
        edge(9, z0, -9, z0, pi, y, lip=y == 0)
        edge(9, z1, 9, z0, pi / 2, y)
        edge(-9, z0, -9, z1, -pi / 2, y)
        for x, z, yaw in ((9, z1, 0), (9, z0, pi / 2), (-9, z0, pi), (-9, z1, -pi / 2)):
            corners.append((x, y, z, yaw, 1))
    for x in (-8.25, -6.75, 6.75, 8.25):       # the back edge keeps its sod where the shelf ends
        turf["turf-a"].append((x, 1.5, -10, pi, 1))
    for n, rows in {**cliffs, **turf}.items():
        L.put(n, n, rows, "banks")
    L.put("cliff-footing", "cliff-footing", foot, "banks")
    L.put("cliff-corner", "cliff-corner", corners, "banks")

    L.put("bank-buttress", "bank-buttress", [(-7.4, 0, 6, 0, 1), (4.6, 0, 6, .1, 1.05), (9, 0, 3.3, pi / 2, 1), (9, 0, -.2, pi / 2 + .1, .85), (-9, 0, 4.0, -pi / 2, 1.05), (-9, 0, .2, -pi / 2, .9),
                                             (9, 1.5, -6.4, pi / 2, 1.1), (-9, 1.5, -8.6, -pi / 2, 1.15), (7.4, 1.5, -5, 0, .8), (-3.7, 1.5, -5, .1, .75), (8.0, 1.5, -10, pi, 1.1), (-7.6, 1.5, -10, pi, 1.05)], "banks", shadow=True)
    # Rocks and roots dress the rim outside the walk limits (|x| 8.7, z -9.7 and 5.7).
    L.put("root-fall", "root-fall", [(-2.75, 1.5, -5.02, 0, 1), (3.35, 1.5, -5.02, .05, .92), (6.7, 1.5, -5.02, -.1, .7), (-7.6, 1.5, -5.02, .1, .66)], "sanctuary", shadow=True)
    L.put("root-arch", "root-arch", [(-6.0, 1.42, -10.45, .15, 1.0), (6.1, 1.4, -10.5, -.2, .95), (-9.35, 1.42, -8.3, 1.45, .8), (9.35, 1.42, -7.2, 1.7, .85),
                                     (4.6, 1.3, -10.75, .3, 1.15), (-4.9, 1.3, -10.95, -.25, 1.1)], "sanctuary", shadow=True)
    L.put("root-crawl", "root-crawl", [(-2.6, 1.42, -10.42, .08, 1), (.1, 1.42, -10.5, 3.2, 1.05), (2.7, 1.42, -10.4, -.1, 1), (-8.1, 1.42, -10.35, .1, .9), (8.1, 1.42, -10.35, 3.0, .9),
                                       (-9.3, 1.42, -6.2, 1.6, .8), (9.3, 1.42, -9.1, 1.5, .8)], "sanctuary", shadow=True)
    L.put("boulder-a", "boulder-a", [(-9.4, .08, -1.4, .4, .95), (9.45, .1, 4.9, 1.2, 1.05), (-9.4, .06, 5.6, 2.2, 1.1), (9.4, .06, -1.7, 2.8, .85), (-9.5, 1.55, -9.6, .7, 1.25), (9.5, 1.55, -9.9, 1.9, 1.3),
                                     (-5.6, .0, 6.4, .3, .75), (6.6, .0, 6.42, 2.0, .8), (-4.6, -2.55, -3.6, .5, 1.3), (3.9, -2.6, -2.9, 1.9, 1.1), (7.2, -2.6, -3.9, .2, 1.4)], "banks", shadow=True)
    L.put("boulder-b", "boulder-b", [(-9.32, .06, -.6, 1.4, 1), (9.35, .06, 3.9, .2, 1), (-8.7, .02, 6.35, 1.0, .9), (5.7, 0, 6.38, .9, .8), (-4.7, 0, 6.36, 2.4, .8), (8.8, .02, 6.35, 2.9, .9), (-9.35, 1.55, -5.4, .3, 1), (9.35, 1.55, -5.5, 1.3, 1.05),
                                     (-3.4, -2.6, -4.2, .8, 1.2), (5.0, -2.62, -4.1, 2.1, 1.1), (-7.0, -2.6, -2.8, 2.9, 1.1)], "banks", shadow=True)
    L.put("rock-slabs", "rock-slabs", [(9.6, -.12, 1.6, 1.5, .9), (-9.6, -.12, 2.6, -1.5, .95), (7.6, 1.3, -10.7, .2, 1.1), (-7.5, 1.3, -10.75, 3.0, 1.1), (1.9, -.2, 6.55, .1, .7)], "banks", shadow=True)
    L.put("shrub", "shrub", [(-9.35, -.02, 1.0, .3, .8), (9.4, -.02, .2, 1.3, .85), (-9.4, -.02, 4.2, 2.3, .8), (9.4, -.02, 2.8, 2.0, .7), (-9.4, 1.48, -7.4, 1.0, .85), (9.4, 1.48, -8.1, .2, .8), (-7.2, 1.45, -10.35, .5, .9), (6.9, 1.45, -10.4, 2.4, .85)], "banks", shadow=True)
    L.put("mushrooms", "mushrooms", [(-3.7, 1.5, -10.12, 0, 1.2), (3.6, 1.5, -10.1, 1.2, 1.1), (-9.05, 0, -1.8, 2.0, 1.2), (4.1, 0, .5, .8, .75), (2.72, 0, -.46, 2.8, .75), (9.05, 0, 5.3, 1, 1.1)], "banks")
    L.put("cascade", "cascade", [(spring[0], .72, spring[1] + .02, 0, 1)], "water")
    L.put("ribbon", "ribbon", [(-1.7, .98 + P.height(-2.22), -2.2, .3, 1), (1.7, .98 + P.height(-4.78), -4.74, -.4, .9), (1.72, .62 + P.height(-3.95), -3.93, 1.2, .8)], "bridge")

    # Hanging and wet plants.
    hang = []
    for y, z, yaw in ((1.5, -5, 0), (0, -2, pi), (0, 6, 0)):
        for _ in range({-5: 9, -2: 5, 6: 15}[z]):
            x = r.uniform(-8.6, 8.6)
            if abs(x) > 2.2 and abs(x - spring[0]) > .9:
                hang.append((x, y - r.uniform(.12, .3), z + math.cos(yaw) * r.uniform(.3, .38), yaw + r.uniform(-.2, .2), r.uniform(.8, 1.25)))
    for x, yaw in ((9, pi / 2), (-9, -pi / 2)):
        for z in (-8.6, -6.1, -.9, 1.9, 4.4):
            hang.append((x + math.sin(yaw) * .34, P.height(z) - .2, z + r.uniform(-.4, .4), yaw, r.uniform(.8, 1.2)))
    L.put("ivy", "ivy", hang, "banks", [0x7FB351 if i % 3 else 0x5C9A56 for i in range(len(hang))])
    wet = [(x, -2.68, z, r.uniform(0, 6), r.uniform(.7, 1.1)) for x, z in ((-7.9, -2.75), (-3.9, -4.3), (-2.6, -2.7), (2.7, -4.2), (4.6, -2.7), (8.0, -4.2), (8.7, -2.8), (-9.9, 1.4), (10.0, 3.1), (-10.1, -7.4), (10.1, -6.3), (-3.0, 7.1), (3.7, 7.2), (7.8, 7.0))]
    L.put("reeds", "reeds", wet, "water", [0x8DB65A if i % 2 else 0x6FA35E for i in range(len(wet))])

    # Living ground: tufts take their colour from the painted texel below them.
    def texel(x, z):
        row = (z + 10) * TEXELS if z < -4.99 else 160 + (z + 2) * TEXELS
        a = painted[min(447, max(0, int(row))), min(575, max(0, int((x + 9) * TEXELS)))]
        return a

    def is_grass(x, z):
        a = texel(x, z)
        return a[1] > a[0] * 1.12 and a[1] > a[2] * 1.4

    def clear(x, z, room=0.0):
        """Outside the circling lane, the shard and the bridge heads."""
        if math.hypot(x - TREE[0], z - TREE[1]) < 2.55 + room or math.hypot(x - SHARD[0], z - SHARD[1]) < 1.0 + room:
            return False
        return not (abs(x) < 1.6 and -5.7 < z < -1.4)

    def spot(margin=.06):
        while True:
            z = r.uniform(-10 + margin, 6 - margin)
            if -5 + margin < z < -2 + margin:
                continue
            x = r.uniform(-9 + margin, 9 - margin)
            if is_grass(x, z) and clear(x, z):
                return x, z

    def tint(x, z, lift):
        a = np.array(texel(x, z)) * lift + 10 * (lift - 1)
        a = np.clip(a * r.uniform(.94, 1.06), 0, 255).astype(int)
        return int(a[0]) << 16 | int(a[1]) << 8 | int(a[2])
    drift = [(r.uniform(-8.5, 8.5), r.uniform(-9.5, 5.6)) for _ in range(26)]  # meadow drifts, so growth is not even

    def rich(x, z):
        return max(math.exp(-((x - a) ** 2 + (z - b) ** 2) / 1.6) for a, b in drift)
    rim = lambda x, z: abs(x) > 8.78 or z > 5.78 or z < -9.78  # past the movement limits
    short, long_, seeding, flowers, ferns = [], [], [], {n: [] for n in ("flower-daisy", "flower-poppy", "flower-bell")}, []
    while len(short) < 1900:
        short.append(spot())
    while len(long_) < 1300:
        x, z = spot()
        if r.random() < .16 + rich(x, z):
            long_.append((x, z))
    while len(seeding) < 170:             # tall heads stay on the rim, away from feet and lanes
        x, z = spot(.03)
        if rim(x, z):
            seeding.append((x, z))
    kinds = tuple(flowers)
    home = [(a, b, kinds[i % 3]) for i, (a, b) in enumerate(drift)]
    while sum(map(len, flowers.values())) < 300:
        x, z = spot(.12)
        a, b, k = min(home, key=lambda q: math.hypot(q[0] - x, q[1] - z))
        if r.random() < .05 + .8 * math.exp(-((x - a) ** 2 + (z - b) ** 2) / .8):
            flowers[k].append((x, z))
    while len(ferns) < 34:
        x, z = spot(.04)
        if clear(x, z, .7) and rim(x, z) and (z < -5 or z > -2) and all(math.hypot(x - a, z - b) > .5 for a, b in ferns):
            ferns.append((x, z))
    row = lambda x, z, a=.8, b=1.2: (x, P.height(z), z, r.uniform(0, TAU), r.uniform(a, b))
    L.put("grass-short", "grass-short", [row(*p) for p in short], "meadow", [tint(*p, 1.16) for p in short], density=True)
    L.put("grass-long", "grass-long", [row(*p, .75, 1.05) for p in long_], "meadow", [tint(*p, 1.22) for p in long_], density=True)
    L.put("grass-seeding", "grass-seeding", [row(*p, .75, 1.0) for p in seeding], "meadow", [tint(*p, 1.2) for p in seeding], density=True)
    L.put("fern", "fern", [row(*p, .8, 1.05) for p in ferns], "meadow", [0x6BB04E if i % 2 else 0x86BF55 for i in range(len(ferns))])
    for n, pts in flowers.items():
        L.put(n, n, [row(*p, .85, 1.2) for p in pts], "meadow", density=True)

    # Horizon: forested banks and stepped ridges all the way round.
    banks, trees, ridges = [], {n: [] for n in ("canopy-a", "canopy-b", "canopy-gold")}, []
    n = 15
    for i in range(n):
        a = TAU * (i + r.uniform(-.25, .25)) / n
        d = r.uniform(23, 40) if i % 2 else r.uniform(30, 46)
        s = r.uniform(.8, 1.35)
        x, z = math.sin(a) * d, math.cos(a) * d
        banks.append((x, -2.75, z, r.uniform(0, 6), s))
        for k in range(r.choice((3, 3, 4, 4))):
            q, e = r.uniform(0, TAU), r.uniform(.5, 3.6) * s
            t = "canopy-gold" if r.random() < .16 else r.choice(("canopy-a", "canopy-b"))
            trees[t].append((x + math.sin(q) * e * 1.2, -4.1, z + math.cos(q) * e * .8, r.uniform(0, 6), r.uniform(.55, 1.0) * s))
    for i in range(11):
        a = TAU * (i + r.uniform(-.3, .3)) / 11
        d = r.uniform(62, 84)
        ridges.append((math.sin(a) * d, -3, math.cos(a) * d, r.uniform(0, 6), r.uniform(.85, 1.7)))
    L.put("far-bank", "far-bank", banks, "horizon")
    for t, rows in trees.items():
        L.put(t, t, rows, "horizon")
    L.put("far-ridge", "far-ridge", ridges, "horizon")
    return L.batches


def sockets(frame):
    """Named points. Ground seeds and cradle seeds share one order: the order in which they wake."""
    out = {"tree": {"position": [0, 1.5, -7], "yaw": math.pi}, "shard": {"position": [SHARD[0], 0, SHARD[1]], "radius": .8},
           "spring": {"position": [-5.25, .72, -4.6]}}
    ground, stone = [], []
    order = [3, 2, 1, 0, 8, 7, 6, 5, 4]       # from the left of the bridge, round the back, to the right
    for i, k in enumerate(order):
        a = math.radians(paint.SEED_ANGLES[k])
        ground.append({"id": f"ground-seed/{i}", "position": [round(math.sin(a) * paint.RING, 4), 1.508, round(-7 + math.cos(a) * paint.RING, 4)], "yaw": round(a, 4)})
    z = P.DEPTH / 2 + .052
    for i, deg in enumerate(P.CRADLE_SEEDS):
        a = math.radians(deg)
        p = P.CRADLE + V((math.cos(a) * P.RADIUS, math.sin(a) * P.RADIUS, 0))
        stone.append({"id": f"cradle-seed/{i}", "position": [round(v, 4) for v in p], "angle": round(a, 4), "offset": round(z, 4)})
    fallen = []
    for i, deg in enumerate(P.SHARD_SEEDS):
        a = math.radians(deg)
        m = frame @ V((math.cos(a) * P.RADIUS, math.sin(a) * P.RADIUS, 0))
        x = (frame.to_3x3() @ V((math.cos(a), math.sin(a), 0))).normalized()
        n = (frame.to_3x3() @ V((0, 0, 1))).normalized()
        fallen.append({"id": f"shard-seed/{i}", "position": [round(m.x + SHARD[0], 4), round(m.y, 4), round(m.z + SHARD[1], 4)],
                       "radial": [round(v, 4) for v in x], "normal": [round(v, 4) for v in n], "offset": round(z, 4)})
    return {**out, "groundSeeds": ground, "cradleSeeds": stone, "shardSeeds": fallen}


def main():
    painted = paint.ground()
    images = {"atlas": paint.png(paint.atlas()), "ground": paint.png(painted)}
    terrain, built, life, frame = meshes()
    OUT.mkdir(parents=True, exist_ok=True)
    files = {"terrain.glb": terrain, "structures.glb": built, "life.glb": life}
    for name, group in files.items():
        write_glb(OUT / name, group, MATERIALS, images)
    (OUT / "sky.png").write_bytes(paint.png(paint.sky()))
    batches = layout(painted)
    info = {}
    for name, group in files.items():
        for m in group:
            lo, hi = m.bounds()
            info[m.name] = {"file": name, "material": m.material, "triangles": m.triangles, "min": [round(v, 3) for v in lo], "max": [round(v, 3) for v in hi]}
    manifest = {
        "version": 1, "seed": SEED, "units": "metres, Y up, tree faces +Z",
        "ids": "An instance id is batch id + '/' + index. Order is stable for one seed.",
        "stride": ["x", "y", "z", "yaw", "scale"],
        "arena": {"x": [-9, 9], "lower": {"z": [-2, 6], "y": 0}, "upper": {"z": [-10, -5], "y": 1.5}, "deckHalfWidth": 1.25},
        "cradle": {"centre": list(P.CRADLE), "radius": P.RADIUS, "band": P.BAND, "depth": P.DEPTH, "arcs": [list(P.LEFT), list(P.RIGHT)]},
        "meshes": info, "sockets": sockets(frame), "batches": batches,
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, separators=(",", ":")).replace('{"id":', '\n{"id":').replace('"meshes":', '\n"meshes":').replace('"sockets":', '\n"sockets":') + "\n")
    tris = sum(info[b["mesh"]]["triangles"] * b["count"] for b in batches)
    for m in sorted((m for g in files.values() for m in g), key=lambda m: -m.triangles * sum(b["count"] for b in batches if b["mesh"] == m.name))[:14]:
        n = sum(b["count"] for b in batches if b["mesh"] == m.name)
        print(f"  {m.name:16} {m.triangles:6} x {n:5} = {m.triangles * n}")
    print(f"{len(info)} meshes, {len(batches)} batches, {tris} placed triangles, {sum((OUT / f).stat().st_size for f in (*files, 'sky.png', 'manifest.json'))} bytes")


main()
