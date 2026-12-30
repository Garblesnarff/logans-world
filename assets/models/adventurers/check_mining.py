"""Prove the mining clips against the model files: python check_mining.py     (pip install bpy==5.3.1)"""
import json
import struct
import sys
from pathlib import Path

import bpy  # noqa: F401  (brings mathutils)
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True
import mining_motion as M  # noqa: E402
import motion  # noqa: E402


def gltf(path):
    data = path.read_bytes()
    return json.loads(data[20:20 + struct.unpack("<I", data[12:16])[0]])


def ok(test, text):
    print("ok " if test else "FAIL", text)
    if not test:
        sys.exit(1)


facts = json.loads((HERE.parent / "golden-pickaxe" / "pickaxe.json").read_text())
x, y, z = facts["tip"]
ok((Vector((x, -z, y)) - M.TIP).length < .005, "the strike tip of the clips is the tip of pickaxe.glb")
mining = json.loads((HERE / "mining.json").read_text())
for who, info in mining["characters"].items():
    model, clips = gltf(HERE / f"{who}.glb"), gltf(HERE / info["file"])
    names = {n["name"] for n in model["nodes"]}
    used = {clips["nodes"][c["target"]["node"]]["name"] for a in clips["animations"] for c in a["channels"]}
    ok(used - names == {M.PICK} and who not in used, f"{who}: the clips move nodes of the model and {M.PICK} only, never the root")
    for a in clips["animations"]:
        end = max(clips["accessors"][s["input"]]["max"][0] for s in a["samplers"])
        ok(abs(end - info["clips"][a["name"]]["duration"]) < 1e-4, f"{who} {a['name']}: {info['clips'][a['name']]['ticks']} ticks")
    pivots = {n["name"]: Vector((n.get("translation", (0, 0, 0))[0], -n.get("translation", (0, 0, 0))[2], n.get("translation", (0, 0, 0))[1])) for n in model["nodes"] if "mesh" in n}
    table = dict(M.clips(who, pivots))
    rest = M.rest(who, motion.Rig(pivots, motion.CLIPS[who][0]["leg"]))
    hold = table["MineHold"][0]
    far = lambda a, b: max((a[n][0] - b[n][0]).length + min((a[n][1] - b[n][1]).magnitude, (a[n][1] + b[n][1]).magnitude) for n in a)
    joins = [far(table["MineOut"][0][0], rest), far(table["MineOut"][-1][0], hold[0]), far(table["MineSwing"][0][0], hold[0]), far(table["MineSwing"][-1][0], hold[0]),
             far(table["MineHold"][-1][0], hold[0]), far(table["MineAway"][0][0], hold[0]), far(table["MineAway"][-1][0], rest)]
    ok(max(joins) < .002, f"{who}: idle, take out, hold, swing, hold, put away, idle join without a jump ({max(joins):.4f})")
    leg, low, high = motion.CLIPS[who][0]["leg"], 1, 0
    for name, frames in table.items():
        for pose, _ in frames:
            under = []
            for tag in "RL":
                at, q = pose["Leg" + tag]
                under.append(min((at + q @ Vector((0, e, -leg.length))).z for e in (-leg.heel, leg.toe)))
            low, high = min(low, *under), max(high, min(under))
    ok(low > -.012, f"{who}: no boot goes more than {abs(min(0, low)) * 100:.1f} cm into the ground")
    speed = [(M.in_model(a, M.TIP) - M.in_model(b, M.TIP)).length * 60 for a, b in zip(table["MineSwing"][1:], table["MineSwing"])]
    top = max(range(len(speed)), key=speed.__getitem__) + 1
    ok(M.STRIKE - 2 <= top <= M.STRIKE, f"{who}: the tip is fastest on tick {top}, {speed[top - 1]:.0f} m/s, and stops on the strike")
    print("   ", who, "strike point", info["clips"]["MineSwing"]["strikePoint"], "highest hop", round(high, 3))
