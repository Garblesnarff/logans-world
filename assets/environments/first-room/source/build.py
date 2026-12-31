"""Generate the first room: first-room.glb, first-room.json and layout.js. Seeded, no other input.

    pip install bpy==5.3.1 numpy pillow==13.0.0
    python build.py [--out DIR]

The mesh and paint tools are those of the blue entrance, so both places share one palette. They are read and not changed.
"""
import json
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent.parent / "blue-entrance" / "source")]
import bpy  # noqa: E402,F401

import kit  # noqa: E402
import layout as L  # noqa: E402
import paint  # noqa: E402
import pieces as S  # noqa: E402
import props as P  # noqa: E402

OUT = Path(sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else HERE.parent
CUTS = {"a": [((-.1, -.5), (.12, .5)), ((-.5, .1), (.5, -.06))], "b": [((-.5, -.16), (.5, -.1)), ((.06, -.5), (.2, .5))], "c": [((-.5, .2), (.5, .32))], "d": [((.18, -.5), (.1, .5)), ((-.5, .04), (.1, .1))]}
HALF = {"a": [((-.2, .5), (.5, -.1))], "b": [((.1, .5), (.14, -.5))], "c": []}
ROAD = {"a": ([-.12], 0), "b": ([.24], 0), "c": ([-.3, .16], 0), "d": ([], 1)}
D = 2 ** .5


def meshes():
    out = [S.floor("floor-" + k, c) for k, c in CUTS.items()] + [S.floor("floor-half-" + k, c, True) for k, c in HALF.items()]
    out += [S.road("road-" + k, *v) for k, v in ROAD.items()]
    for kind, wide in (("", 1), ("slope-", D)):
        out += [S.wall(f"wall-{kind}{k}", wide) for k in "abc"]
        out += [S.course(f"course-{kind}{t}{k}", wide, t) for t in range(4) for k in "abc"]
        out += [S.cap(f"cap-{kind}{k}", wide, k != "a") for k in "abc"]
        out += [S.crest(f"crest-{kind}{k}", wide, b) for k, b in (("a", .62), ("b", .7))]
    out += [S.pier(f"pier-{t}", .5, tile) for t, tile in enumerate(("cobalt", "azure", "azure", "sky"))] + [S.pier_cap("pier-cap")]
    out += [S.mass("mass-" + k, h) for k, h in (("a", 1.4), ("b", 2.6), ("c", 4.2))]
    out += [P.deck("step-a", [-.5, .45]), P.deck("step-b", [-.8, .1, .75])]
    for k in "abc":
        out += [S.foot("foot-" + k), S.foot("foot-cracked-" + k, True), S.rubble("rubble-" + k)]
    out += [S.seam(), S.door(), S.frame(), S.gate(), S.snail(), S.shell(), S.tuft("tuft-a"), S.tuft("tuft-b"), S.chip()]
    return out


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    made = meshes()
    for m in made:
        if m.name.startswith(("floor", "road", "chip", "shell", "tuft", "door-frame")):
            continue
        rests = m.name.startswith(("wall", "foot", "rubble", "seam", "door", "gate"))
        kit.bake(m, reach=.9, rays=20, floor=0 if rests else None)
    kit.write_glb(OUT / "first-room.glb", made, {"kit": {"image": "atlas"}, "glow": {"extensions": {"KHR_materials_unlit": {}}}}, {"atlas": paint.png(paint.atlas())})
    data = {
        "version": 1, "units": "metres, Y up. The origin is the middle of the front edge of the last blue step, on the landing. +Z goes back up the stairs",
        "join": {"to": "assets/environments/blue-entrance", "position": [0, -3.78, -12.62], "yaw": 0, "scale": 1, "drops": L.DROPS},
        "stairs": L.STEP,
        "walls": {"path": L.PATH, "courses": L.RISE, "courseHeight": .5},
        "floor": {"y": 0, "cells": L.cells()},
        "walk": {"polygon": L.PATH, "margin": .38, "note": "The centre of a hero stays margin inside the polygon. The edge at z 0 is open: it leads up the stairs."},
        "pillars": [{"id": i, "x": x, "z": z, "stop": .61, "rubbleStop": .95, "core": [x, L.CORE, z]} for i, (x, z) in enumerate(L.PILLARS)],
        "pillar": {"states": ["intact", "damaged", "collapsed"], "coreSize": .512, "seat": S.SEAT, "coverHeight": round(max(m.bounds()[1][1] for m in made if m.name.startswith("rubble")), 3)},
        "seam": {**L.SEAM, "stop": .8, "size": [2, 2.5], "coreSize": .512},
        "door": {**L.DOOR, "states": ["hidden", "found", "open"], "ticks": {"found": 40, "open": 150}, "marks": L.KINDS},
        "portals": {"states": ["asleep", "awake", "chosen", "entering", "beaten"], "gate": L.GATE, "cues": L.CUES, "list": L.portals(), "look": L.LOOK},
        "arrival": L.ARRIVAL,
        "pool": L.POOL, "road": L.ROAD, "curl": L.CURL, "lanterns": L.LANTERNS,
        "meshes": {m.name: {"triangles": m.triangles, "min": [round(v, 3) for v in m.bounds()[0]], "max": [round(v, 3) for v in m.bounds()[1]]} for m in made},
    }
    text = json.dumps(data, separators=(",", ":"))
    (OUT / "first-room.json").write_text(text + "\n")
    small = {k: v for k, v in data.items() if k != "meshes"}
    (OUT / "layout.js").write_text("// Made by source/build.py from source/layout.py. The same numbers as first-room.json.\nexport default " + json.dumps(small, separators=(",", ":")) + ";\n")
    print(len(made), "meshes", sum(m.triangles for m in made), "triangles", (OUT / "first-room.glb").stat().st_size)

    subprocess.run([sys.executable, str(HERE / "portals.py"), "--out", str(OUT)], check=True)  # its own paint, so its own run


main()
