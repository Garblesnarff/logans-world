"""Makes hut.glb, hut.json and layout.js. Seeded, no other input.

    pip install bpy==5.3.1 numpy pillow==13.0.0
    python build.py [--out DIR]
"""
import json
import random
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import bpy  # noqa: E402,F401

import tiles  # noqa: E402  (first: it finds the toolkit and gives it its colours)
import kit  # noqa: E402
import layout as L  # noqa: E402
import paint  # noqa: E402
import pieces as S  # noqa: E402

OUT = Path(sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else HERE.parent
CUES = {
    "door": {"open": 0, "wide": 26},
    "inside": {"start": 0, "lift": 8, "off": 48},
    "outside": {"start": 0, "drop": 4, "on": 44},
    "heal": {"start": 0, "sparks": 6, "healed": 90, "end": 150},
}


def main():
    shell, inside, yard = S.shell(), S.inside(), S.yard()
    doors = [S.leaf_of_door("door-l", -1), S.leaf_of_door("door-r", 1)]
    lights = [S.shell_light(), S.inside_light(), S.yard_light()]
    kit.bake(shell, (), rays=18, reach=.9, floor=0)
    kit.bake(inside, (), rays=20, reach=1.0)
    kit.bake(yard, (shell,), rays=18, reach=1.4)
    for d in doors:
        kit.bake(d, rays=12, reach=.3)
    made = [shell, inside, yard, *doors, *lights]
    kit.write_glb(OUT / "hut.glb", made, {"kit": {"image": "atlas"}, "glow": {"extensions": {"KHR_materials_unlit": {}}}}, {"atlas": paint.png(tiles.atlas())})
    data = {
        "version": 1, "ticksPerSecond": 60,
        "units": "metres, Y up. The origin is the middle of the doorstep, on the ground. +Z goes out of the door. Outside and inside are one place: a hero walks in with no jump",
        "size": {"width": 10.3, "depth": 9.2, "ridge": 7.3, "top": 8.6},
        "door": {**L.DOOR, "note": "The opening is width wide at z 0. A hero with a radius of stop fits through it. Two heroes fit side by side"},
        "inside": {"polygon": L.WALK, "note": "the middle of a hero stays in here. The door joins it to the yard: x -0.68 to 0.68, z -0.35 to 0.6"},
        "yard": {**L.YARD, "stop": .9, "gate": L.GATE},
        "outline": [[-5.1, .9], [5.1, .9], [5.1, -8.4], [-5.1, -8.4]],
        "blocks": L.boxes(), "heal": L.HEAL, "nubby": L.NUBBY, "beds": L.BEDS, "basket": L.BASKET, "sockets": L.SOCKETS,
        "roof": {"cut": L.CUT, "front": L.FRONT_CUT, "back": -6.95, "top": 8.8},
        "lamps": L.LAMPS, "posts": L.POSTS, "chimney": L.CHIMNEY, "fire": [0, .2, -6.9],
        "cues": CUES, "perches": S.perches(random.Random("moths")),
    }
    (OUT / "hut.json").write_text(json.dumps(data, indent=1) + "\n")
    (OUT / "layout.js").write_text("// Made by source/build.py from source/layout.py. The same numbers as hut.json.\nexport default " + json.dumps(data, separators=(",", ":")) + ";\n")
    print({m.name: m.triangles for m in made}, sum(m.triangles for m in made), (OUT / "hut.glb").stat().st_size, len(data["perches"]), "perches")


main()
