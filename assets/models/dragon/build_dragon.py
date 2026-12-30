"""Generate dragon.glb (parts and clips), effects.glb, mars.glb and dragon.json: python build_dragon.py   (pip install bpy==5.3.1 numpy)

The cube writer of ../tree-response and the cell helpers of ../nubby are read, never written. Output is identical on every run.
The clips have a key on every third tick and on each cue. That keeps them small. A swing of the tail is the same to 1 cm.
"""
import json
import struct
import sys
from pathlib import Path

import bpy  # noqa: F401  (makes mathutils importable)
import numpy as np

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path[:0] = [str(HERE), str(HERE.parent / "tree-response")]
import cubes  # noqa: E402
import dragon_motion as act  # noqa: E402
import dragon_shape as shape  # noqa: E402
from cubes import Part, V  # noqa: E402

cubes.CUBE = CUBE = .08  # bigger pixels than the heroes: he is 4 m high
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
            if np.ptp(rows, axis=0).max() < 1e-5:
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
            if node in ("Figure", "Body", "LegL", "LegR"):
                add(node, "translation", at, "VEC3")
            qs, last = [], None
            for r in rows:
                q = r[1].normalized()
                if last and last.dot(q) < 0:
                    q = -q
                last = q
                qs.append(cubes.turn(q))
            if not node.startswith("Eyes") and node != "Fire":
                add(node, "rotation", np.round(np.array(qs) * 32767).astype(np.int16), "VEC4")
            if node in ("Figure", "Body", "Fire") or node.startswith("Eyes"):
                add(node, "scale", np.array([(r[2][0], r[2][2], r[2][1]) for r in rows], np.float32), "VEC3", node.startswith("Eyes"))
        doc["animations"].append({"name": clip, "samplers": samplers, "channels": channels})


def finish(doc, name):
    doc["asset"]["generator"] = "dragon build_dragon.py"
    doc.pop("extensionsUsed", None)
    for m in doc["materials"]:
        m["name"] = name
        del m["extensions"]  # lit by the lights of the place
    if not doc.get("animations"):
        doc.pop("animations", None)


def main():
    c = lambda *p: V([v * CUBE for v in p])
    parts = {"Body": shape.body(), "Belly": shape.belly(), "Neck": shape.neck(), "Throat": shape.throat(), "Head": shape.head(), "Jaw": shape.jaw(), "ArmL": shape.arm(-1), "ArmR": shape.arm(1), "LegL": shape.leg(), "LegR": shape.leg(),
             "WingL": shape.wing_in(-1), "WingR": shape.wing_in(1), "SailL": shape.wing_out(-1), "SailR": shape.wing_out(1), **{f"Tail{k}": shape.tail(k) for k in range(4)}, **{"Eyes" + n: shape.eyes(n) for n in shape.EYES}}
    under = {"Belly": "Body", "Throat": "Neck", "Head": "Neck", "Jaw": "Head", "LegL": "Figure", "LegR": "Figure", "Body": "Figure", "SailL": "WingL", "SailR": "WingR", "Tail1": "Tail0", "Tail2": "Tail1", "Tail3": "Tail2", **{"Eyes" + n: "Head" for n in shape.EYES}}
    at = {"Body": c(0, 0, 8.5), "Belly": c(0, 0, 0), "Neck": c(0, 2, 16), "Throat": c(0, 0, 0), "Head": c(0, 3, 9), "Jaw": c(0, 4, 0), "ArmL": c(-7, 4, 13), "ArmR": c(7, 4, 13), "LegL": c(-6, 1, 8.5), "LegR": c(6, 1, 8.5),
          "WingL": c(-4, -5, 13), "WingR": c(4, -5, 13), "SailL": c(-16, 0, 11), "SailR": c(16, 0, 11), "Tail0": c(0, -5, 1), "Tail1": c(0, -9, 0), "Tail2": c(0, -9, 0), "Tail3": c(0, -8, 0), "Eyes": c(0, 0, 0)}
    made = {n: painted(n, x) for n, x in parts.items()}
    nodes = [{"name": "Dragon"}, {"name": "Figure", "parent": "Dragon"}, {"name": "Fire", "parent": "Dragon"}] + [{"name": n, "parent": under.get(n, "Body"), "part": made[n], "at": at["Eyes" if n.startswith("Eyes") else n]} for n in parts]
    clips = {}
    for name in act.CLIPS:
        last = act.KEYS[name][-1][0]
        ticks = sorted({*range(0, last, 3), last, *(t for t, _, _ in act.KEYS[name]), *act.CUES[name].values()} | ({62, 68} if name == "Idle" else set()))
        for tag, f in (("", act.frame), ("Calm", act.calm)):
            rows = [act.nodes(f(name, t), at) for t in ticks]
            clips[name + tag] = (ticks, {n: [r[n] for r in rows] for n in rows[0]})
    path = HERE / "dragon.glb"
    cubes.write_glb(path, nodes, {})
    doc, blob = read(path)
    add_clips(doc, blob, clips, at)
    finish(doc, "Dragon")
    write(path, doc, blob)
    small = {"Blob": shape.blob(), "Puff": shape.puff(), "Heart": shape.heart(), "Star": shape.star(), "Stone": shape.stone()}
    fx = [painted(n, x, "ink" if n in ("Heart", "Star") else None) for n, x in small.items()]
    path = HERE / "effects.glb"
    cubes.write_glb(path, [{"name": "effects"}] + [{"name": p.name, "parent": "effects", "part": p} for p in fx], {})
    doc, blob = read(path)
    finish(doc, "Effects")
    write(path, doc, blob)

    cubes.CUBE = 1 / 8
    land = {"FloorA": shape.floor(1), "FloorB": shape.floor(2), "FloorC": shape.floor(7), "Crater": shape.crater(), "RockS": shape.rock(5, 4, 5, 1), "RockL": shape.rock(10, 8, 13, 2), "Spire": shape.rock(9, 9, 30, 3),
            "Rim": shape.rim(), "Lava": shape.surface(("lava", "lava2", "lava3"), 9), "Mixture": shape.mixture(), "Spring": shape.spring(), "Water": shape.water()}
    ground = [painted(n, x) for n, x in land.items()]
    for p in ground:
        flat = p.name in ("FloorA", "FloorB", "FloorC", "Lava", "Mixture", "Water")
        if flat:  # only the top, exactly at 0
            p.quads = [([V((c.x, c.y, 0)) for c in q], n) for q, n in p.quads if min(c.z for c in q) == max(c.z for c in q) > 0]
    path = HERE / "mars.glb"
    cubes.write_glb(path, [{"name": "mars"}] + [{"name": p.name, "parent": "mars", "part": p} for p in ground], {})
    doc, blob = read(path)
    finish(doc, "Mars")
    write(path, doc, blob)
    print("mars", {p.name: 2 * len(p.quads) for p in ground})
    cubes.CUBE = CUBE

    def where(name, t, node, p=V((0, 0, 0))):  # a point of a part, in the space of the dragon
        f, n = act.nodes(act.frame(name, t), at), node
        while n != "Dragon":
            a, q, s = f.get(n, (at.get(n, V((0, 0, 0))), None, None))
            p = a + (q @ V([p[k] * s[k] for k in range(3)]) if q else p)
            n = "Dragon" if n == "Figure" else under.get(n, "Body")
        return p
    out3 = lambda v: [round(x, 3) for x in cubes.point(v)]
    pts = [where("Idle", 0, n, p) for n in parts if not n.startswith("Eyes") for quad, _ in made[n].quads for p in quad]
    lo, hi = [min(p[k] for p in pts) for k in range(3)], [max(p[k] for p in pts) for k in range(3)]
    tips = [where("Tail", t, "Tail3", p) for t in range(44, 65) for quad, _ in made["Tail3"].quads for p in quad]
    swing = max((p.xy.length for p in tips))
    span = [where("Breath", 48, n, p).x for n in ("SailL", "SailR") for quad, _ in made[n].quads for p in quad]
    last = lambda n: act.KEYS[n][-1][0]
    then = {"Defeat": "Beaten", "Exit": None}
    facts = {
        "version": 1, "ticksPerSecond": 60, "units": "metres, Y up. The origin is on the floor, between the feet. The face looks along -Z",
        "bounds": {"min": out3(V((lo[0], hi[1], lo[2]))), "max": out3(V((hi[0], lo[1], hi[2]))), "height": round(hi[2], 3), "radius": 1.0, "wingSpan": round(max(span) - min(span), 2), "note": "min and max: tick 0 of Idle, with wings and tail. radius: a proposal for the collision. wingSpan: open, in the tell of the breath"},
        "clips": {n: {"ticks": last(n), "loop": n in act.LOOPS, "next": None if n in act.LOOPS else then.get(n, "Idle"), "reduced": n + "Calm"} for n in act.CLIPS},
        "stride": {"Stomp": 1.7, "note": "metres in one loop at rate 1: 1.8 m/s. rate = speed / 1.8. Up to rate 1.5 it looks heavy"},
        "turn": {"from": 6, "to": 36, "most": 90, "note": "ticks of TurnL and TurnR in which the game turns him. motion() gives the share"},
        "cues": act.CUES,
        "attacks": {
            "Breath": {"shape": "arc", "reach": 5.0, "inner": 1.2, "arc": 60, "centre": 0, "tell": [0, 60], "strike": [60, 106], "land": 22, "sweep": [22, -22], "mouth": out3(where("Breath", 62, "Jaw", c(0, 11, 1)))},
            "Tail": {"shape": "arc", "reach": round(swing, 2), "inner": 0, "arc": 360, "centre": 0, "tell": [0, 44], "strike": [44, 64]},
            "note": "metres from the middle of the dragon, degrees round -Z, ticks of the clip. sweep: the fire goes from his left to his right. land: ticks from the mouth to the floor. The warning on the floor has this shape. Drawing only: the game decides who is hit"},
        "sockets": {"chest": out3(where("Healed", 18, "Belly", c(0, 8, 9))), "head": out3(where("Idle", 0, "Head", c(0, 2, 12))), "nose": out3(where("Idle", 0, "Head", c(0, 15, 4))), "note": "chest: the heal link of the tree ends here. head: a place for a sign over him. nose: his smoke"},
        "stuck": {"depth": .69, "radius": 1.7, "note": "how far he sinks, and the smallest pool of the mixture that fits round his feet"},
        "heal": {"travel": 36, "every": 12, "note": "ticks that a green heart needs from the tree to his chest, and ticks between two hearts"},
        "mars": {"tile": 2, "sky": "e8a878", "far": "d98f68", "modules": [p.name for p in ground],
                 "pool": {"radius": 2.4, "surface": .12, "outside": 2.9, "mixTicks": 90, "note": "metres. In mixTicks the mixture grows from the middle over the lava"}, "spring": {"basin": [0, .1, -1.0], "radius": .85}, "crater": 1.4,
                 "note": "tile: size of a floor in metres. The layout is not in this file: the game or the preview gives it"},
    }
    (HERE / "dragon.json").write_text(json.dumps(facts, indent=1) + "\n")
    print({n: 2 * len(p.quads) for n, p in made.items()}, sum(2 * len(p.quads) for p in made.values()))
    print(facts["bounds"], facts["attacks"], facts["sockets"], [(f.name, f.stat().st_size) for f in sorted(HERE.glob("*.glb"))])


main()
