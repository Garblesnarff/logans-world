"""Prove the ice clips against the model files: python check_ice.py     (pip install bpy==5.3.1)"""
import json
import struct
import sys
from pathlib import Path

import bpy  # noqa: F401  (brings mathutils)
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True
import ice_clips as I  # noqa: E402
import motion  # noqa: E402


def gltf(path):
    data = path.read_bytes()
    n = struct.unpack("<I", data[12:16])[0]
    return json.loads(data[20:20 + n]), data[28 + n:]


def ok(test, text):
    print("ok " if test else "FAIL", text)
    if not test:
        sys.exit(1)


place = lambda n: Vector((lambda x, y, z: (x, -z, y))(*n.get("translation", (0, 0, 0))))
for who, info in json.loads((HERE / "ice.json").read_text())["characters"].items():
    (model, blob), (clips, _) = gltf(HERE / f"{who}.glb"), gltf(HERE / info["file"])
    names = {n["name"] for n in model["nodes"]}
    used = {clips["nodes"][c["target"]["node"]]["name"] for a in clips["animations"] for c in a["channels"]}
    ok(used <= names and who not in used, f"{who}: the clips move nodes of the model only, never the root")
    for a in clips["animations"]:
        end = max(clips["accessors"][s["input"]]["max"][0] for s in a["samplers"])
        ok(abs(end - info["clips"][a["name"]]["duration"]) < 1e-4, f"{who} {a['name']}: {info['clips'][a['name']]['ticks']} ticks")
    pivots = {n["name"]: place(n) for n in model["nodes"] if "mesh" in n}
    points = {}
    for n in model["nodes"]:
        if "mesh" in n:
            points[n["name"]] = []
            for p in model["meshes"][n["mesh"]]["primitives"]:
                acc = model["accessors"][p["attributes"]["POSITION"]]
                view = model["bufferViews"][acc["bufferView"]]
                at, step = view.get("byteOffset", 0) + acc.get("byteOffset", 0), view.get("byteStride", 12)
                points[n["name"]] += [Vector((x, -z, y)) for x, y, z in (struct.unpack_from("<3f", blob, at + k * step) for k in range(acc["count"]))]
    low = lambda pose: min((at + q @ p).z for n, (at, q) in pose.items() for p in points[n])
    table = dict(I.clips(who, pivots))
    rig = motion.Rig(pivots, motion.CLIPS[who][0]["leg"])
    rest = (motion.one_idle if who == "player-1" else motion.two_idle)(rig, 0)
    far = lambda a, b: max((a[n][0] - b[n][0]).length + min((a[n][1] - b[n][1]).magnitude, (a[n][1] + b[n][1]).magnitude) for n in a)
    joins = [far(table[n][0], table[n][-1]) for n in I.LOOPS] + [far(table["IceDizzy"][-1], rest)]
    ok(max(joins) < .002, f"{who}: the loops close, and IceDizzy ends in the first pose of Idle ({max(joins):.4f})")
    jump = max(far(a, b) for frames in table.values() for a, b in zip(frames, frames[1:]))
    ok(jump < .3, f"{who}: no part jumps between two ticks ({jump:.3f})")
    floor = {n: round(min(low(p) for p in frames[::4]), 3) for n, frames in table.items()}
    ok(all(v > -.035 for v in floor.values()), f"{who}: nothing goes into the floor, lowest points in metres {floor}")
