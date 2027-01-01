"""Generate ice-boss.glb (parts and clips), effects.glb, grotto.glb, preview/ideas.glb and ice-boss.json: python build_ice_boss.py   (pip install bpy==5.3.1 numpy)

The cube writer of ../tree-response and the cell helpers of ../nubby are read, never written. Output is identical on every run.
The clips have a key on every third tick and on each cue, and on every second tick where it spins.
"""
import json
import math
import struct
import sys
from pathlib import Path

import bpy  # noqa: F401  (makes mathutils importable)
import numpy as np

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path[:0] = [str(HERE), str(HERE.parent / "tree-response")]
import cubes  # noqa: E402
import ice_motion as act  # noqa: E402
import ice_shape as shape  # noqa: E402
from cubes import Part, V  # noqa: E402

cubes.CUBE = CUBE = .08  # the same pixels as the dragon
cubes.SHADES |= shape.SHADES


def painted(name, cells, line=None):
    zs = [c[2] for c in cells]
    paint = lambda c, d: shape.lit(cells[tuple(c)], d, c, (min(zs), max(zs)))
    part = Part(name)
    return part.solid(set(cells), paint, line=line) if line else part.add(set(cells), paint)


def read(path):
    raw = path.read_bytes()
    n = struct.unpack_from("<I", raw, 12)[0]
    return json.loads(raw[20:20 + n]), bytearray(raw[28 + n:])


def write(path, doc, blob):
    blob.extend(b"\0" * (-len(blob) % 4))
    doc["buffers"] = [{"byteLength": len(blob)}]
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(blob)) + struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))


def add_clips(doc, blob, clips, rest):
    """clips: {name: (ticks, {node: [(at, q, scale)]})}. Turns are 16-bit, eyes jump, and a track that never leaves the rest pose is left out."""
    index = {n["name"]: i for i, n in enumerate(doc["nodes"])}

    def accessor(a, kind, limits=False):
        while len(blob) % 4:
            blob.append(0)
        doc["bufferViews"].append({"buffer": 0, "byteOffset": len(blob), "byteLength": a.nbytes})
        blob.extend(a.tobytes())
        out = {"bufferView": len(doc["bufferViews"]) - 1, "componentType": 5126 if a.dtype == np.float32 else 5122, "count": len(a), "type": kind}
        if a.dtype != np.float32:
            out["normalized"] = True
        if limits:
            out |= {"min": [float(a.min())], "max": [float(a.max())]}
        doc["accessors"].append(out)
        return len(doc["accessors"]) - 1

    doc["animations"] = []
    for clip, (ticks, tracks) in clips.items():
        stamps, samplers, channels = {}, [], []

        def add(node, path, rows, kind, step=False):
            keep = list(range(len(rows)))
            if np.ptp(rows.astype(float), axis=0).max() < 1e-5:  # as float: a whole turn does not fit in 16 bits
                keep = [0]
            elif step:
                keep = [k for k in keep if k == 0 or np.abs(rows[k] - rows[k - 1]).max() > 1e-5]
            key = tuple(keep)
            if key not in stamps:
                stamps[key] = accessor(np.array([ticks[k] / 60 for k in keep], np.float32), "SCALAR", True)
            channels.append({"sampler": len(samplers), "target": {"node": index[node], "path": path}})
            samplers.append({"input": stamps[key], "output": accessor(rows[keep], kind), "interpolation": "STEP" if step else "LINEAR"})
        for node, rows in tracks.items():
            at = np.array([cubes.point(r[0]) for r in rows], np.float32)
            if node in ("Figure", "Body", "Crown"):
                add(node, "translation", at, "VEC3")
            qs, last = [], None
            for r in rows:
                q = r[1].normalized()
                if last and last.dot(q) < 0:
                    q = -q
                last = q
                qs.append(cubes.turn(q))
            if not node.startswith("Eyes") and node != "Frost":
                add(node, "rotation", np.round(np.array(qs) * 32767).astype(np.int16), "VEC4")
            if node in ("Figure", "Body", "Skirt", "Frost") or node.startswith("Eyes"):
                add(node, "scale", np.array([(r[2][0], r[2][2], r[2][1]) for r in rows], np.float32), "VEC3", node.startswith("Eyes"))
        doc["animations"].append({"name": clip, "samplers": samplers, "channels": channels})


def finish(doc, name):
    doc["asset"]["generator"] = "ice-boss build_ice_boss.py"
    doc.pop("extensionsUsed", None)
    for m in doc["materials"]:
        m["name"] = name
        del m["extensions"]  # lit by the lights of the place
    if not doc.get("animations"):
        doc.pop("animations", None)


def save(path, nodes, name, clips=None):
    cubes.write_glb(path, nodes, {})
    doc, blob = read(path)
    if clips:
        add_clips(doc, blob, clips, None)
    finish(doc, name)
    write(path, doc, blob)


def main():
    c = lambda *p: V([v * CUBE for v in p])
    join = lambda *all_: {k: v for one in all_ for k, v in one.items()}
    parts = {"Body": join(shape.blade(), shape.shift(shape.cone(), z=5)), "Skirt": shape.skirt(), "Chest": join(shape.chest(), shape.shift(shape.scarf(), z=10)), **{f"Tail{k}": shape.tail(k) for k in range(3)}, "ArmL": shape.arm(-1), "ArmR": shape.arm(1), "HandL": shape.mitten(-1), "HandR": shape.mitten(1),
             "Head": shape.head(), "Crown": shape.crown(), **{"Eyes" + n: shape.face(n) for n in shape.FACES}}
    under = {"Body": "Figure", "Skirt": "Body", "Chest": "Body", "Head": "Chest", "Crown": "Head", "Tail0": "Chest", "Tail1": "Tail0", "Tail2": "Tail1", "ArmL": "Chest", "ArmR": "Chest", "HandL": "ArmL", "HandR": "ArmR", **{"Eyes" + n: "Head" for n in shape.FACES}}
    at = {"Body": c(0, 0, 0), "Skirt": c(0, 0, 16), "Chest": c(0, 0, 18), "Head": c(0, 0, 11), "Crown": c(0, 0, 10.2), "Tail0": c(3, -5, 10), "Tail1": c(0, -7, 0), "Tail2": c(0, -7, 0), "ArmL": c(-5, 0, 8), "ArmR": c(5, 0, 8), "HandL": c(0, 0, -9.5), "HandR": c(0, 0, -9.5), "Eyes": c(0, 0, 0)}
    made = {n: painted(n, x) for n, x in parts.items()}
    nodes = [{"name": "IceBoss"}, {"name": "Figure", "parent": "IceBoss"}, {"name": "Frost", "parent": "IceBoss"}] + [{"name": n, "parent": under[n], "part": made[n], "at": at["Eyes" if n.startswith("Eyes") else n]} for n in parts]
    clips = {}
    for name in act.CLIPS:
        last = act.KEYS[name][-1][0]
        ticks = sorted({*range(0, last, 2 if name in ("Twirl", "Defeat", "Exit", "Return") else 3), last, *(t for t, _, _ in act.KEYS[name]), *act.CUES[name].values()} | ({30, 36} if name == "Idle" else set()))
        for tag, f in (("", act.frame), ("Calm", act.calm)):
            rows = [act.nodes(f(name, t), at) for t in ticks]
            clips[name + tag] = (ticks, {n: [r[n] for r in rows] for n in rows[0]})
    save(HERE / "ice-boss.glb", nodes, "IceBoss", clips)
    group = lambda name, ps: [{"name": name}] + [{"name": p.name, "parent": name, "part": p} for p in ps]
    small = {"Blob": shape.blob(), "Puff": shape.puff(), "Heart": shape.heart(), "Star": shape.star(), "Flake": shape.flake(), "Crystal": shape.crystal()}
    save(HERE / "effects.glb", group("effects", [painted(n, x, "ink" if n in ("Heart", "Star") else None) for n, x in small.items()]), "Effects")
    ideas = {"Sledge": shape.sledge(), "Giant": shape.giant()}  # the two shapes that were not chosen, for the comparison
    save(HERE / "preview" / "ideas.glb", group("ideas", [painted(n, x) for n, x in ideas.items()]), "Ideas")

    cubes.CUBE = 1 / 8
    land = {"FloorA": shape.floor(1), "FloorB": shape.floor(2), "FloorC": shape.floor(5), "BlockS": shape.blocks(False), "BlockL": shape.blocks(True), "Spire": shape.spire(),
            "Rim": shape.rim(), "Lava": shape.surface(("lava", "lava2", "lava3"), 9), "Mixture": shape.mixture(), "Spring": shape.spring(), "Water": shape.water()}
    ground = [painted(n, x) for n, x in land.items()]
    for p in ground:
        if p.name in ("FloorA", "FloorB", "FloorC", "Lava", "Mixture", "Water"):  # only the top, exactly at 0
            p.quads = [([V((q.x, q.y, 0)) for q in quad], n) for quad, n in p.quads if min(q.z for q in quad) == max(q.z for q in quad) > 0]
    save(HERE / "grotto.glb", group("grotto", ground), "Grotto")
    print("grotto", {p.name: 2 * len(p.quads) for p in ground})
    cubes.CUBE = CUBE

    def where(name, t, node, p=V((0, 0, 0))):  # a point of a part, in the space of the boss
        f, n = act.nodes(act.frame(name, t), at), node
        while n != "IceBoss":
            a, q, s = f.get(n, (at.get(n, V((0, 0, 0))), None, None))
            p = a + (q @ V([p[k] * s[k] for k in range(3)]) if q else p)
            n = under.get(n, "IceBoss")
        return p
    out3 = lambda v: [round(x, 3) + 0 for x in cubes.point(v)]
    corners = lambda name, t, only=None: [where(name, t, n, p) for n in only or [x for x in parts if not x.startswith("Eyes")] for quad, _ in made[n].quads for p in quad]
    pts = corners("Idle", 0)
    lo, hi = [min(p[k] for p in pts) for k in range(3)], [max(p[k] for p in pts) for k in range(3)]
    ring = max(p.xy.length for p in corners("Idle", 0, ["Skirt"]))
    low = {n: round(min(p.z for p in corners(*n)), 3) for n in (("Beaten", 0), ("Beaten", 25), ("Beaten", 75), ("Freeze", 60), ("Slide", 52), ("Slide", 80), ("Healed", 54), ("Glide", 0))}
    print("lowest points", low, "ring", ring)
    last = lambda n: act.KEYS[n][-1][0]
    then = {"Defeat": "Beaten", "Exit": None}
    cue = act.CUES
    facts = {
        "version": 1, "ticksPerSecond": 60, "units": "metres, Y up. The origin is on the floor, under the blade. The face looks along -Z",
        "bounds": {"min": out3(V((lo[0], hi[1], lo[2]))), "max": out3(V((hi[0], lo[1], hi[2]))), "height": round(hi[2], 3), "radius": 1.0, "ring": round(ring, 2), "note": "min and max: tick 0 of Idle, with the scarf. radius: a proposal for the collision. ring: the tips of the icicles"},
        "clips": {n: {"ticks": last(n), "loop": n in act.LOOPS, "next": None if n in act.LOOPS else then.get(n, "Idle"), "reduced": n + "Calm"} for n in act.CLIPS},
        "stride": {"Glide": 3.0, "note": "metres in one loop at rate 1: 2.5 m/s. rate = speed / 2.5"},
        "turn": {"from": 4, "to": 30, "most": 90, "note": "ticks of TurnL and TurnR in which the game turns it. turnAt() gives the share"},
        "cues": cue,
        "attacks": {
            "Freeze": {"shape": "circle", "reach": 3.4, "centre": [0, 0, 0], "tell": [0, 60], "strike": [60, 90]},
            "Twirl": {"shape": "circle", "reach": 3.0, "centre": [0, 0, 0], "tell": [0, 48], "strike": [48, 66], "hold": {"radius": 2.3, "height": 1.0, "from": 66, "to": 112, "most": 2}, "spin": {"from": act.SPIN[0], "to": act.SPIN[1], "degrees": act.SPIN[2]}, "throw": {"metres": 2.5, "ticks": 30}},
            "Slide": {"shape": "lane", "length": 7.0, "width": 3.4, "tell": [0, 44], "strike": [44, 74]},
            "note": "metres from the boss, ticks of the clip. lane: straight ahead, from the boss. Freeze leaves the ice of `ice`. hold: where a caught hero is, holdAt() gives the place on each tick. throw: a proposal, away from the boss. The marks on the floor have these shapes. Drawing only: the game decides who is caught, who slides and who is hurt"},
        "ice": {"shape": "circle", "radius": 3.4, "cell": .25, "spread": 30, "stay": 480, "melt": 120, "gap": 1.15, "rim": .38, "most": 4,
                "note": "metres and ticks. iceAt() gives the radius on each tick, onIce() says if a place is ice. gap: so far from lava or the mixture there is no ice. rim: the stones there, the glowing wet edge lies between them and the ice. A cell of the picture is ice when its middle is ice"},
        "sockets": {"chest": out3(where("Healed", 18, "Chest", c(0, 5, 6))), "head": out3(where("Idle", 0, "Crown", c(2, 0, 17))), "nose": out3(where("Idle", 0, "Head", c(0, 7, 3))), "note": "the same names as the dragon. chest: the heal link of the tree ends here. head: a place for a sign over it. nose: its breath"},
        "stuck": {"depth": .5, "radius": 1.2, "note": "how far it sinks, and the smallest place of the mixture that fits round its point"},
        "heal": {"travel": 36, "every": 12, "note": "the same numbers as the dragon"},
        "daze": {"ticks": 60, "note": "stars over a hero who was spun. The clip IceDizzy of the heroes has the same length"},
        "grotto": {"tile": 2, "sky": "262b6b", "far": "3a4390", "modules": [p.name for p in ground], "crack": {"long": shape.CRACK[0] / 8, "wide": shape.CRACK[1] / 8, "surface": .1, "mixTicks": 90, "note": "metres: half the length and half the width of the lava, along x when turn is 0"}, "spring": {"basin": [0, .1, -1.0], "radius": .95},
                   "note": "tile: size of a floor in metres. The layout is not in this file: the game or the preview gives it"},
    }
    (HERE / "ice-boss.json").write_text(json.dumps(facts, indent=1) + "\n")
    print({n: 2 * len(p.quads) for n, p in made.items()}, sum(2 * len(p.quads) for p in made.values()))
    print(facts["bounds"], facts["sockets"], [(f.name, f.stat().st_size) for f in sorted(HERE.glob("*.glb"))])


main()
