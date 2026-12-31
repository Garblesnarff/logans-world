"""Generate nubby.glb (parts and clips), coin.glb and nubby.json.

    python build_nubby.py                 (pip install bpy==5.3.1 numpy)
    python build_nubby.py --ideas OUT     the three silhouettes for the comparison
    python build_nubby.py --pink          the first look, if Logan wants it back. Only the colours differ

The cube writer of ../tree-response is read, never written. Output is identical on every run.
"""
import json
import struct
import sys
from pathlib import Path

import bpy  # noqa: F401  (makes mathutils importable)

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path[:0] = [str(HERE), str(HERE.parent / "tree-response")]
import cubes  # noqa: E402
import nubby_motion as act  # noqa: E402
import nubby_shape as shape  # noqa: E402
from cubes import Part, V  # noqa: E402

cubes.CUBE = CUBE = 1 / 26  # finer than the slime: he is small and has a face
cubes.SHADES |= shape.SHADES


def painted(name, cells, line=None):
    part, zs = Part(name), [c[2] for c in cells]
    paint = lambda c, d: shape.lit(cells[tuple(c)], d, c, (min(zs), max(zs)))
    return part.solid(set(cells), paint, line=line) if line else part.add(set(cells), paint)


def finish(path, clips=True):
    raw = path.read_bytes()
    size = struct.unpack_from("<I", raw, 12)[0]
    doc, rest = json.loads(raw[20:20 + size]), raw[20 + size:]
    doc["asset"]["generator"] = "nubby build_nubby.py"
    for m in doc["materials"]:
        m["name"] = "Nubby"
        del m["extensions"]  # lit by the lights of the place, like the heroes
    doc.pop("extensionsUsed", None)
    if not clips:
        del doc["animations"]
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(struct.pack("<III", 0x46546C67, 2, 20 + len(text) + len(rest)) + struct.pack("<II", len(text), 0x4E4F534A) + text + rest)


def alone(path, parts):
    cubes.write_glb(path, [{"name": path.stem}] + [{"name": p.name, "parent": path.stem, "part": p} for p in parts], {})
    finish(path, False)


def main():
    cell = lambda *c: V([v * CUBE for v in c])
    tail, tip = shape.tail()
    mirror = lambda cells: {(-x, y, z): n for (x, y, z), n in cells.items()}
    arm, skull = shape.arm(), shape.head(ears=False)
    eyes = {n: {**shape.worn(shape.flat(rows), -4, 6, skull), **shape.worn(shape.flat(rows, True), 4, 6, skull)} for n, rows in shape.EYES.items()}
    parts = {"Body": shape.body(), "Head": skull, "EarL": shape.ear(-1), "EarR": shape.ear(1), "ArmL": mirror(arm), "ArmR": arm, "LegL": shape.leg(), "LegR": shape.leg(), "Tail": tail, "TailCoin": shape.coin(3.6)}
    parts |= {"Eyes" + n: cells for n, cells in eyes.items()} | {"Mouth" + n: shape.worn(shape.flat(rows), 0, 1, skull) for n, rows in shape.MOUTHS.items()}
    under = {"Body": "Figure", "LegL": "Figure", "LegR": "Figure", "TailCoin": "Tail", **{n: "Head" for n in parts if n[:3] in ("Ear", "Eye", "Mou")}}
    lift = 5.5  # cell 0 is centred on 0, so half a cell more puts the soles on the floor
    at = {"Body": cell(0, 0, lift - 1), "Head": cell(0, 0, 7), "ArmL": cell(-7, 1, 8), "ArmR": cell(7, 1, 8), "LegL": cell(-3, 0, lift), "LegR": cell(3, 0, lift), "EarL": cell(-8, 0, 6), "EarR": cell(8, 0, 6),
          "Tail": cell(0, -4, 1), "TailCoin": cell(tip[0], tip[1] - 1, tip[2] + 2), "Eyes": cell(0, 0, 0), "Mouth": cell(0, 0, 0)}
    made = {n: painted(n, c) for n, c in parts.items()}
    place = lambda n: at["Eyes" if n.startswith("Eyes") else "Mouth" if n.startswith("Mouth") else n]
    nodes = [{"name": "Nubby"}, {"name": "Figure", "parent": "Nubby"}] + [{"name": n, "parent": under.get(n, "Body"), "part": made[n], "at": place(n)} for n in parts]
    clips = {}
    for name, keys in act.KEYS.items():
        frames = [act.nodes(act.frame(name, t), at) for t in range(keys[-1][0] + 1)]
        clips[name] = {n: [f[n] for f in frames] for n in frames[0]}
    cubes.write_glb(HERE / "nubby.glb", nodes, clips)
    finish(HERE / "nubby.glb")
    alone(HERE / "coin.glb", [painted("Coin", shape.coin(4.4, 1), "ink"), painted("Star", shape.star(), "ink")])

    def reach(name, t, node, inside):  # where a point of a part is, in the space of the figure
        f = act.nodes(act.frame(name, t), at)
        p, n = V(inside), node
        while n != "Nubby":
            a, q, s = f[n]
            p = a + q @ V([p[k] * s[k] for k in range(3)])
            n = under.get(n, "Body") if n != "Figure" else "Nubby"
        return p
    fist = reach("Punch", 16, "ArmR", cell(0, .4, -11))
    far = {t: max(reach("Punch", t, "ArmR", p).y for quad, _ in made["ArmR"].quads for p in quad) for t in range(13, 24)}
    longest = max(far, key=far.get)
    coin = reach("Drop", 24, "TailCoin", (0, 0, 0))
    pts = []
    for n in parts:
        if n not in ("EyesHappy", "EyesScared", "EyesFierce", "MouthOh", "MouthGrit", "MouthWobble"):
            pts += [reach("Idle", 0, n, p) for quad, _ in made[n].quads for p in quad]
    out3 = lambda v: [round(c, 4) for c in cubes.point(v)]
    lo, hi = [min(p[k] for p in pts) for k in range(3)], [max(p[k] for p in pts) for k in range(3)]
    last = lambda n: act.KEYS[n][-1][0]
    facts = {
        "version": 1, "ticksPerSecond": 60, "units": "metres, Y up. The origin is on the floor, between the feet. The face looks along -Z",
        "bounds": {"min": out3(V((lo[0], hi[1], lo[2]))), "max": out3(V((hi[0], lo[1], hi[2]))), "height": round(hi[2], 4), "radius": .34, "note": "min and max: standing, with ears and tail. radius: a proposal for the collision"},
        "punch": {"reach": round(fist.y, 4), "point": out3(fist), "hit": 16, "recovered": 38, "mesh": {"atHit": round(far[16], 4), "farthest": round(far[longest], 4), "tick": longest}, "note": "point and reach: the middle of the front of the glove on the tick of the hit. Use them. mesh: the outermost corner of the glove, which is round and tilted, so it goes a little farther. Drawing only: the game decides what a punch does"},
        "clips": {n: {"ticks": last(n), "loop": n in act.LOOPS, "next": None if n in act.LOOPS else "Idle", "reduced": n + "Calm"} for n in act.CLIPS},
        "stride": {"Walk": 1.2, "Run": 1.6, "note": "metres in one loop at rate 1: walk 3 m/s, run 6 m/s. rate = speed / that speed"},
        "cues": {"Walk": {"stepL": 0, "stepR": 12}, "Run": {"stepL": 0, "stepR": 8}, "Punch": {"windup": 0, "ready": 13, "hit": 16, "recover": 21}, "Drop": {"windup": 0, "jump": 9, "coin": 24, "land": 29, "newCoin": 38}, "Cheer": {"jump": 0, "land": 22, "jump2": 23, "land2": 45}},
        "coin": {"radius": round(4.9 * CUBE, 4), "from": out3(coin), "land": 30, "rest": 62, "fly": 18, "note": "ticks after the cue: first touch of the floor, lies still. fly: ticks of the way to the hero who takes it"},
    }
    (HERE / "nubby.json").write_text(json.dumps(facts, indent=1) + "\n")
    count = {n: 2 * len(p.quads) for n, p in made.items()}
    print(count, sum(count.values()), facts["bounds"], facts["punch"], facts["coin"], [(f.name, f.stat().st_size) for f in sorted(HERE.glob("*.glb"))])


if "--ideas" in sys.argv:
    alone(Path(sys.argv[sys.argv.index("--ideas") + 1]) / "ideas.glb", [painted(n, c) for n, c in shape.ideas().items()])
else:
    main()
