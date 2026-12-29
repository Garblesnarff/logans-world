"""Generate the blue entrance kit: GLBs and placement manifest. Seeded, no other input.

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

import paint  # noqa: E402
import props as P  # noqa: E402
from kit import TAU, TEXELS, V, bake, write_glb  # noqa: E402

OUT = Path(sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else Path(__file__).resolve().parent.parent
MATERIALS = {
    "kit": {"image": "atlas"}, "far": {"image": "atlas"}, "ground": {"image": "ground"},
    "foliage": {"doubleSided": True}, "glow": {"extensions": {"KHR_materials_unlit": {}}},
}


def meshes():
    gate = [P.ribbon_block("ribbon-a", .1), P.ribbon_block("ribbon-b", -.22), P.ribbon_block("ribbon-c", .3),
            P.scale_block("slate-a", "sky", .3), P.scale_block("slate-b", "azure", -.25), P.eye(),
            P.deck("deck-a", [-.5, .45]), P.deck("deck-b", [-.8, .1, .75]), P.lip(), P.spray("spray-large", 1.15, .8), P.spray("spray-small", .72, .6), P.abutment()]
    land = [P.ground(), *[P.cliff("cliff-" + c, i) for i, c in enumerate("abc")], P.cliff("cliff-deep-a", 0, False), P.cliff("cliff-deep-b", 1, False), P.under_spire("under-spire-a", 0, 5.5), P.under_spire("under-spire-b", 1, 3.6),
            P.crest("crest-tall", 10.5, 3.4, 2.1, 1.05, 3.3, ("azure", "cobalt", "sky")), P.crest("crest-broad", 7.2, 3.6, 1.8, 1.0, 3.7, ("cobalt", "abyss", "azure")),
            P.crest("crest-low", 3.4, 2.0, 1.15, .95, 2.2, ("sky", "azure", "ice")), P.great_curl(), P.far_ridge("far-ridge-a", ((5, 9), (9.5, 13), (4, 8))), P.far_ridge("far-ridge-b", ((8, 15), (3.5, 9), (6, 9))), P.tread(), P.riser()]
    life = [P.shell("shell-pale", .8, "ice", "kerb"), P.shell("shell-deep", 1.35, "azure", "chalk"), P.fallen_arc(), P.boulder("boulder-a", (1.0, .75, .85), "azure"),
            P.boulder("boulder-b", (.6, .5, .55), "sky"), P.leaves(), P.kerb("kerb-long", .78), P.kerb("kerb-short", .46, "pale"),
            P.fern_joint(), P.fern_bud(), P.fern_foot(), P.curl_grass("grass-short", 4, .2, (0x2A7C8A, 0x6FC4B2)), P.curl_grass("grass-curl", 4, .42, (0x24628E, 0x7CC4D6)), P.bell(), P.flake()]
    for m in gate + land + life:
        if m.material in ("foliage", "glow", "ground", "far"):
            continue
        big = m.name.startswith(("crest", "great"))
        rests = m.name.startswith(("shell", "fallen", "boulder", "slate-leaves", "kerb", "fern-foot"))
        bake(m, reach=1.8 if big else .7 if m.name.startswith(("ribbon", "slate-a", "slate-b", "deck", "well-tread")) else 1.2, rays=16, floor=0 if rests else None)
    for m in land:
        if m.name.startswith("cliff-") and "deep" not in m.name:
            for f in m.faces:
                for i, p in enumerate(f[0]):
                    f[5][i] *= .6 + .4 * min(1, max(0, (-.1 - p.y) / .4)) if p.y < -.05 else 1
    return gate, land, life


def place(way="down"):
    """way is the open question for Logan: beyond the gate the road curls down a well, or up a tower. Same kit."""
    r = random.Random(4949)
    rows = {}

    def put(id_, mesh, x, y, z, yaw=0.0, s=1.0, **flags):
        b = rows.setdefault(id_, {"id": id_, "mesh": mesh, "transforms": [], **flags})
        b["transforms"] += [round(v, 4) for v in (x, y, z, yaw, s)]
    put("ground", "ground", 0, 0, 0)
    put("great-ribbon", "great-ribbon", 0, 0, 0, castShadow=True)
    put("bridge-drawer", "bridge-drawer", 0, 0, 0)
    put("bridge-landing", "bridge-drawer", 0, 0, P.END, math.pi)
    for which, name in ((1, "near"), (0, "far")):
        last = None
        for mid, yaw in P.rim(which):
            if which == 1 and abs(mid.x) < 2.0 and mid.z < .5 or which == 0 and abs(mid.x) < 2.0 and mid.z > P.END - .5:
                k = "c"  # behind the drawers
            else:
                k = r.choice([c for c in "abc" if c != last])
            last = k
            inner = .32 if k == "c" and abs(mid.x) < 2 and (abs(mid.z) < .5 or abs(mid.z - P.END) < .5) else -.12
            y = P.height(mid.z)
            if which == 0:  # plain slate round the far bank, set below the ramp
                k = r.choice("ab")
                inner = 1.1 if abs(mid.x) < 1.2 and mid.z < -14 else -.16  # stone in front of the skirt, but clear of the well road
                y = min(P.height(mid.z - .95), P.height(mid.z + .95)) - .05
            put(f"{name}-cliff-{k}", "cliff-" + ("deep-" if which == 0 else "") + k, mid.x - math.sin(yaw) * inner, y - .012, mid.z - math.cos(yaw) * inner, yaw)
            if r.random() < .8:
                k = r.choice("ab")
                d = r.uniform(1.4, 2.6)
                put(f"under-spire-{k}", "under-spire-" + k, mid.x - math.sin(yaw) * d, y - 7.4 - r.uniform(0, .8), mid.z - math.cos(yaw) * d, r.uniform(0, TAU), r.uniform(.9, 1.35), full=True)
    # The well: a road that keeps curling down, the same hand as the gate.
    cx, cz, y, a, rad, n = 0.0, -22.9, P.LOW - .05, math.radians(82), 6.55, 0
    while rad > 1.0:
        s = .55 + .55 * (rad - 1) / 5.5
        x, z = cx + math.cos(a) * rad, cz + math.sin(a) * rad
        tip = 0 if way == "up" else .22 * (cz + 6.55 - z) * min(1, max(0, (a - math.radians(82)) / .8))  # the bowl leans to the arriving heroes, so they look into it
        put("well-tread", "well-tread", x, y + tip, z, -a - math.pi / 2, s)
        put("well-riser", "well-riser", x, y + tip, z, -a - math.pi / 2, s)
        step = .84 * s / rad
        a += step
        rad -= step / TAU * 2.2
        y += .056 if way == "up" else -.022 - .0005 * n
        n += 1
    put("well-eye", "curl-eye", cx, y + (.75 if way == "up" else .55 + .22 * 6.55), cz, 0, 1.25)
    # Crests round the well. They all lean the same way, so the far wall reads as one breaking wave.
    if way == "down":
        put("great-curl", "great-curl", 0, 1.7, -37.5, 0, 1)
    ring = [(-158, 12.5, "low", 1.1), (-150, 14.5, "broad", .95), (-131, 14.2, "tall", .92), (-118, 17.5, "broad", 1.05), (-60, 16.6, "tall", 1.05), (-44, 13.8, "broad", 1.02),
            (-24, 12.6, "tall", .84), (-6, 12.0, "low", 1.35), (8, 11.2, "low", 1.0), (-176, 11.4, "low", .95), (-114, 25, "tall", 1.45), (-64, 26, "tall", 1.5), (-88, 29, "broad", 2.1), (-30, 22, "broad", 1.6), (-150, 22, "broad", 1.6)]
    for deg, d, kind, s in ring:
        t = math.radians(deg)
        x, z = cx + math.cos(t) * d, cz + math.sin(t) * d
        put("crest-" + kind, "crest-" + kind, x, -3.2, z, r.uniform(-.12, .12) - .055 * (x - cx) * (1 if z < cz + 4 else .8), s, zone="far")
    for x, z, yaw, s, kind in ((8.6, -2.4, -.5, .9, "low"), (-7.4, -3.0, .35, .8, "low"), (10.6, -7.0, -.4, .95, "broad"), (-10.4, -7.8, .45, .85, "broad")):
        put("crest-" + kind, "crest-" + kind, x, -3.4, z, yaw, s, zone="far")
    for i in range(12):
        t = TAU * (i + r.uniform(-.2, .2)) / 12
        d = r.uniform(62, 88)
        k = "ab"[i % 2]
        put("far-ridge-" + k, "far-ridge-" + k, math.sin(t) * d, -5, -8 + math.cos(t) * d, t + math.pi, r.uniform(.9, 1.5), zone="horizon")
    # Spray on the great ribbon.
    frames = P.lip_frames()
    sprays = []
    for f, mesh, s in ((.4, "spray-small", 1.05), (.47, "spray-large", 1.0), (.545, "spray-large", .86), (.62, "spray-small", 1.1), (.69, "spray-small", .8)):
        mid, t, up, across, _, _ = min(frames, key=lambda q: abs(q[5] - f))
        p = mid - up * (1.25 - f * .95)
        sprays.append({"mesh": mesh, "matrix": [round(v, 4) for v in (*(-t * s), 0, *(-up * s), 0, *(across * s), 0, *p, 1)]})
    # Broken stones and tufts along both cut edges of the gap.
    for z, y, lo, hi in ((.12, 0, 2.35, 4.2), (P.END - .12, 0, 2.3, 2.85)):
        for s in (-1, 1):
            x = lo
            while x < hi:
                k = r.choice(("long", "short"))
                w = .78 if k == "long" else .46
                put("kerb-" + k, "kerb-" + k, s * (x + w / 2), y + r.uniform(-.06, .05), z + r.uniform(-.12, .12), r.uniform(-.16, .16), 1, castShadow=True)
                x += w * r.uniform(1.0, 1.35)
                put("grass-curl", "grass-curl", s * x, y, z + r.uniform(-.05, .3) * (1 if z > -1 else -1), r.uniform(0, TAU), r.uniform(.8, 1.2), density=True)
    # Dressing on the near bank, away from the feet.
    walk = lambda x, z: abs(x) < 2.75 if z < 8.5 else abs(x) < 4.6
    foot = [V((p[0], 0, p[2])) for p in P.LIP[:5]]
    lipfree = lambda x, z, k: all((V((x, 0, z)) - p.lerp(q, j / 6)).length > k for p, q in zip(foot, foot[1:]) for j in range(7))
    for i in range(24):
        z = .9 + i * .5
        if z > 11.5:
            break
        for s in (-1, 1):
            x = s * (2.68 + max(0, z - 8.6) * 1.0)
            if s > 0 and not lipfree(x, z, 1.55) or r.random() < .16:
                continue
            k = r.choice(("long", "long", "short"))
            put("kerb-" + k, "kerb-" + k, x + r.uniform(-.05, .05), r.uniform(-.05, .02), z, math.pi / 2 + r.uniform(-.12, .12) - (s * .6 if z > 8.6 else 0), 1, castShadow=True)
    for id_, x, y, z, yaw, s in (("shell-deep", -4.7, 0, 4.4, .5, 1.15), ("shell-pale", -3.7, 0, 2.1, .2, 1.0), ("shell-pale", 6.9, 0, 6.6, -.5, 1.1), ("shell-deep", 6.7, 0, 1.4, -.35, .8), ("shell-pale", -6.4, 0, 7.4, .7, .8),
                                 ("shell-deep", -3.9, P.LOW, -13.4, .5, .7), ("shell-pale", 3.85, P.LOW, -13.5, -.6, .9), ("fallen-arc", -5.7, 0, 8.9, .75, .82), ("slate-leaves", -5.8, 0, 2.6, .3, 1.1), ("slate-leaves", 5.0, 0, 8.9, 1.2, .9),
                                 ("slate-leaves", 7.2, 0, 4.2, .8, 1.2), ("slate-leaves", -3.0, 0, 11.7, 2, .7), ("boulder-a", -7.0, 0, 5.7, 1, 1.1), ("boulder-a", 6.2, 0, 11.0, 2, .95), ("boulder-b", -4.2, 0, 1.0, .4, 1), ("boulder-b", -6.4, 0, 6.4, .4, 1.1),
                                 ("boulder-b", 5.6, 0, 11.6, .9, .9), ("boulder-b", 2.6, 0, -8.6, .9, .7), ("boulder-a", -3.9, P.LOW, -12.9, .9, .6)):
        put(id_, id_, x, y, z, yaw, s, castShadow=True)
    for kind, count in (("grass-short", 420), ("grass-curl", 170), ("bell-flower", 46)):
        n = 0
        while n < count:
            z = r.uniform(.4, 13)
            lo, hi = P.edges(z)
            x = r.uniform(lo + .25, hi - .25)
            patch = math.sin(x * 1.3 + z * .7) + math.sin(z * 1.9 - x * .8)
            if walk(x, z) or not lipfree(x, z, 1.35) or r.random() > .55 + .3 * patch:
                continue
            put(kind, kind, x, 0, z, r.uniform(0, TAU), r.uniform(.8, 1.3), density=True)
            n += 1
    for i in range(46):
        z = r.uniform(-16, -8.2)
        lo, hi = P.edges(z)
        x = r.choice((lo + r.uniform(.15, .8), hi - r.uniform(.15, .8)))
        if abs(x) > (2.4 if z > -13 else 3.4) and lo + .1 < x < hi - .1:
            put("grass-curl", "grass-curl", x, P.height(z), z, r.uniform(0, TAU), r.uniform(.7, 1.1), density=True)
    batches = [{**b, "count": len(b["transforms"]) // 5} for b in rows.values()]
    ferns = [[-3.2, 0, 9.3, 1], [-3.2, 0, 6.6, 1], [-3.2, 0, 3.9, 1], [-3.2, 0, 1.4, 1], [3.2, 0, 3.9, -1], [3.2, 0, 1.4, -1],
             [-2.45, P.height(-10.6), -10.6, 1], [2.45, P.height(-10.6), -10.6, -1], [-3.55, P.LOW, -14.4, 1], [3.55, P.LOW, -14.4, -1]]
    return batches, sprays, ferns


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    gate, land, life = meshes()
    strip = [(p.x, p.z) for p in (P.curve(P.LIP, k / 8) for k in range(17))]
    images = {"atlas": paint.png(paint.atlas()),
              "ground": paint.png(paint.ground(lambda z: 1.75 if z > 8.4 or z < -7 else 1.9 - .25 * min(1, max(0, (2 - z) / 2)) if z > 0 else 1.5, strip))}
    for name, group in (("gate", gate), ("land", land), ("life", life)):
        # One atlas is enough: the runtime takes it from gate.glb.
        mats = {k: ({} if name != "gate" and v.get("image") == "atlas" else v) for k, v in MATERIALS.items()}
        write_glb(OUT / (name + ".glb"), group, mats, images, uv_always=True)
    batches, sprays, ferns = place()
    used = {b["mesh"] for b in batches}
    manifest = {
        "version": 1, "units": "metres, Y up, players walk toward -Z", "texelsPerMetre": TEXELS,
        "meshes": {m.name: {"file": n + ".glb", "material": m.material, "triangles": m.triangles, "min": [round(v, 3) for v in m.bounds()[0]], "max": [round(v, 3) for v in m.bounds()[1]],
                            "pivot": "world origin" if m.name in ("ground", "great-ribbon") else "base centre" if m.name in used else "joint or block centre"}
                   for n, g in (("gate", gate), ("land", land), ("life", life)) for m in g},
        "sockets": {"start1": [-.8, 0, 9.4], "start2": [.8, 0, 9.0], "threshold": [0, 0, 0], "bridgeEnd": [0, 0, P.END], "balcony": [0, P.LOW, -14.2], "farEye": [round(v, 3) for v in next(m for m in land if m.name == "great-curl").eye + V((0, 1.7, -37.5))], "wellEye": [0, round(batches[[b["id"] for b in batches].index("well-eye")]["transforms"][1], 3), -22.9]},
        "walk": {"note": "line holds [z, height], linear between points. Width comes from halfWidth(z) in gate.js.", "line": [[z, P.height(z)] for z in (11.2, 0, P.END, P.RAMP[0], P.RAMP[1], -15.6)], "south": 11.2, "north": -15.6, "lane": 1.2},
        "collision": [{"id": "gate-near", "when": "not passable", "min": [-2.2, 0, .1], "max": [2.2, 4, .75]}, {"id": "gate-far", "when": "not passable", "min": [-2.2, 0, round(P.END - 1, 3)], "max": [2.2, 4, P.END]}],
        "sprays": sprays, "ferns": ferns, "batches": batches,
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, separators=(",", ":")) + "\n")
    count = sum(manifest["meshes"][b["mesh"]]["triangles"] * b["count"] for b in batches)
    up = place("up")[0]
    changed = {b["id"] for b in up if b not in batches}
    (OUT / "manifest-up.json").write_text(json.dumps({"version": 1, "replaces": sorted(changed), "removes": sorted({b["id"] for b in batches} - {b["id"] for b in up}), "batches": [b for b in up if b["id"] in changed]}, separators=(",", ":")) + "\n")
    print(len(manifest["meshes"]), "meshes", len(batches), "batches", count, "placed triangles")
    for f in ("gate.glb", "land.glb", "life.glb", "manifest.json", "manifest-up.json"):
        print(f, (OUT / f).stat().st_size)


main()
