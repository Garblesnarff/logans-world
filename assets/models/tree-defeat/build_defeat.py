"""Generate defeat.glb (clips for ../tree/tree.glb), props.glb and defeat.json.

    python build_defeat.py                  (pip install bpy==5.3.1 numpy)
    python build_defeat.py --ideas OUT      only the clips of the two ideas that did not win

The tree and the reaction kit are read, never written. Output is identical on every run.
"""
import json
import struct
import sys
from pathlib import Path

import bpy  # noqa: F401  (makes mathutils importable)
from mathutils import Vector as V

HERE = Path(__file__).resolve().parent
TREE, RESPONSE = HERE.parent / "tree", HERE.parent / "tree-response"
sys.dont_write_bytecode = True
sys.path[:0] = [str(HERE), str(TREE), str(RESPONSE)]
import cubes  # noqa: E402
import defeat_motion as act  # noqa: E402
from cubes import Part  # noqa: E402

cubes.SHADES |= {"pink": "ff8fa0", "mouth": "3a1220", "tongue": "e2566a", "stem": "4f9a35", "petal": "ffd84a", "soil": "7a5236", "soil2": "a5764a", "rim": "4a3f8f", "shade": "c9c9c9", "vein": "8f8f8f", "cloud": "d3e2f2"}


def skeleton():
    raw = (TREE / "tree.glb").read_bytes()
    doc = json.loads(raw[20:20 + struct.unpack_from("<I", raw, 12)[0]])
    parent = {k: n["name"] for n in doc["nodes"] for k in n.get("children", ())}
    nodes = {n["name"]: {"name": n["name"], "parent": parent.get(i), "at": n.get("translation", (0, 0, 0)), "gltf": True} for i, n in enumerate(doc["nodes"])}
    order = ["Tree"]
    for name in order:
        order += [n for n in nodes if nodes[n]["parent"] == name]
    return [nodes[n] for n in order]


def rest_axes(nodes):
    at = {n["name"]: V((n["at"][0], -n["at"][2], n["at"][1])) for n in nodes}
    rest = {}
    for tag, s in (("R", 1), ("L", -1)):
        rest["Brow" + tag], rest["Arm" + tag] = at["Brow" + tag], at["Forearm" + tag]
        rest["Forearm" + tag] = V((s * .40, .44, .56))  # wrist minus elbow in ../tree/build_tree.py
    return rest


def picture(name, rows, colors, line=None, thick=2):
    """A flat picture from letters. It faces -Z in the file, like the face of the tree. Right in the rows is +X there."""
    w, h, cells = len(rows[0]), len(rows), {}
    for j, row in enumerate(rows):
        for i, c in enumerate(row):
            if c != ".":
                for y in range(thick):
                    cells[(i - w // 2, y, h // 2 - j)] = colors[c]
    part = Part(name)
    paint = lambda c, d: cells[tuple(c)]
    return part.solid(set(cells), paint, line=line) if line else part.add(set(cells), paint)


def props():
    leaf = {(x, y, 0) for x in range(-4, 5) for y in range(-2, 3) if abs(x) / 4.6 + abs(y) / 2.6 <= 1}
    box = lambda a, b, c: {(x, y, z) for x in range(a) for y in range(b) for z in range(c)}
    K = {"k": "navy", "w": "white", "i": "ice", "p": "pink", "m": "mouth", "t": "tongue", "s": "stem", "l": "leaf", "y": "petal", "r": "red", "g": "gold"}
    spark = {(x, y, z) for x in range(-7, 8) for z in range(-7, 8) for y in (0, 1) if max(abs(x), abs(z)) + 3 * min(abs(x), abs(z)) <= 7}
    puff = {(x, y, z) for x in range(-2, 3) for y in range(-2, 3) for z in range(-2, 3) if x * x + y * y + z * z <= 6}
    return [
        Part("Leaf").add(leaf, lambda c, d: "white" if c[1] > 0 else "shade" if c[1] < 0 else "vein"),
        Part("Spark").solid(spark, lambda c, d: "white", line="rim"),
        Part("Puff").add(puff, lambda c, d: "white" if d.z >= 0 and c[2] >= 0 else "cloud"),
        Part("Mote").add(box(2, 2, 2), lambda c, d: "white"),
        Part("Clod").add(box(3, 3, 3), lambda c, d: "soil2" if d.z > 0 else "soil"),
        picture("EyeWide", ["..wwwww..", ".wwwwwww.", "wwwwwwwww", "wwwkkkwww", "wwwkkkwww", "wwwkkkwww", "wwwwwwwww", ".wwwwwww.", "..wwwww.."], K, "navy"),
        picture("EyeShut", [".........", "..kkkkk..", ".kkkkkkk.", "kk.....kk", "k.......k", "........."], K),
        picture("EyeSqueeze", ["kk.......", ".kkk.....", "...kkk...", ".....kkkk", "...kkk...", ".kkk.....", "kk......."], K),
        picture("EyeSwirl", ["..wwwww..", ".wwkkkww.", "wwkwwwkww", "wkwwkwwkw", "wkwkwwkww", "wkwwkkkww", "wwkwwwwkw", ".wwkkkkw.", "..wwwww.."], K, "navy"),
        picture("MouthO", ["..mmmm..", ".mmmmmm.", "mmmmmmmm", "mmmmmmmm", "mmmmmmmm", "mmttttmm", ".mttttm.", "..tttt.."], K, "navy"),
        picture("Blush", ["p.p.p", ".p.p.", "p.p.p"], K, thick=1),
        picture("Sprout", ["..yyy......", ".yyryy.....", "..yyy......", "...s....lll", "...s...llll", "lll.s.llll.", "llll.sl....", ".lllls.....", "....ss.....", "....ss.....", "....ss....."], K, "bark"),
        picture("Flag", ["swwwww.....", "swwwwwwwww.", "swwwwwwwwww", "swwwwwwwwww", "swwwwwwwwww", "swwwwwwwwww", "s..wwwwwwww", "s.....wwww.", "s..........", "s..........", "s..........", "s..........", "s.........."], {**K, "s": "soil2"}, "navy"),
        picture("Zed", ["wwwwww", "wwwwww", "ww....", ".ww...", "..ww..", "...ww.", "wwwwww", "wwwwww"], K, "navy"),
    ]


def still(path):
    """The writer always makes a list of animations. A file with no animation must not have the list."""
    raw = path.read_bytes()
    size = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:20 + size])
    del doc["animations"]
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    rest = raw[20 + size:]
    path.write_bytes(struct.pack("<III", 0x46546C67, 2, 20 + len(text) + len(rest)) + struct.pack("<II", len(text), 0x4E4F534A) + text + rest)


def metadata(nodes):
    length = lambda n: act.KEYS[n][-1][0]
    return {
        "version": 1, "ticksPerSecond": 60, "skeleton": "../tree/tree.glb",
        "clipOwns": ["Body", "BrowL", "BrowR", "Aim", "ArmL", "ArmR", "ForearmL", "ForearmR"], "runtimeOwns": ["Tree"],
        "clips": {n: {"ticks": length(n), "loop": n.startswith("Rest"), "reduced": n + "Calm"} for n in ("Defeat", "Rest", "Leave", "Return")},
        "acts": {
            "defeat": {"clip": "Defeat", "ticks": length("Defeat"), "cues": {"defeatHit": 0, "sneeze": 97, "rewardOut": 97, "rewardLanded": 145, "rest": length("Defeat")}},
            "leave": {"clip": "Leave", "ticks": 176, "cues": {"wave": 26, "dig": 88, "gone": 120, "sproutGone": 172}},
            "return": {"clip": "Return", "from": 48, "ticks": 48 + length("Return"), "cues": {"sprout": 0, "out": 48, "landed": 84, "leaves": 74, "ready": 48 + length("Return")}},
        },
        "reward": {"flight": 48, "column": {"height": 7, "radius": .55}, "pickup": {"ticks": 48, "burst": 26},
                   "landing": {"position": [-2.3, 0, -1.3], "note": "metres from the foot of the tree, in the space of the tree: beside it and a little in front, so the light never stands before the face. A game can give another place"}},
        "rest": {n["name"]: [float(c) for c in n["at"]] for n in nodes},
    }


def main():
    nodes = skeleton()
    rest = rest_axes(nodes)
    table = lambda t: {name: {j: [f[j] for f in frames] for j in frames[0]} for name, frames in act.clips(rest, t)}
    if "--ideas" in sys.argv:
        cubes.write_glb(Path(sys.argv[sys.argv.index("--ideas") + 1]) / "ideas.glb", nodes, table(act.IDEAS))
        return
    clips = table(act.KEYS)
    cubes.write_glb(HERE / "defeat.glb", nodes, clips)
    cubes.write_glb(HERE / "props.glb", [{"name": "Props"}] + [{"name": p.name, "parent": "Props", "part": p} for p in props()], {})
    still(HERE / "props.glb")
    facts = metadata(nodes)
    (HERE / "defeat.json").write_text(json.dumps(facts, indent=1) + "\n")
    print({p.name: 2 * len(p.quads) for p in props()}, [(f.name, f.stat().st_size) for f in sorted(HERE.glob("*.glb"))])


main()
