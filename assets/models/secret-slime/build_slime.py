"""Generate slime.glb (parts and clips), effects.glb and slime.json.

    python build_slime.py                 (pip install bpy==5.3.1 numpy)
    python build_slime.py --ideas OUT     the three silhouettes for the comparison

The cube writer of ../tree-response is read, never written. Output is identical on every run.
"""
import json
import math
import struct
import sys
from pathlib import Path

import bpy  # noqa: F401  (makes mathutils importable)
from mathutils import Vector as V

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path[:0] = [str(HERE), str(HERE.parent / "tree-response")]
import cubes  # noqa: E402
import slime_motion as act  # noqa: E402
import slime_shape as shape  # noqa: E402
from cubes import CUBE, Part  # noqa: E402

cubes.SHADES |= shape.SHADES
FLOOR = CUBE / 2  # cells are centred on whole numbers, so this puts cell 0 on the floor
AT = {"EyeL": V((-5 * CUBE, 5 * CUBE, 10 * CUBE)), "EyeR": V((4 * CUBE, 5 * CUBE, 10 * CUBE)), "Mouth": V((0, 8.2 * CUBE, 3.5 * CUBE))}
painted = lambda name, cells: Part(name).add(set(cells), lambda c, d: cells[tuple(c)])


def solid(name, made):
    """The body with its smile and its raised curl."""
    body, curl = made
    paint = shape.paint_side(body)
    front = {(x, z): max(c[1] for c in body if c[0] == x and c[2] == z) for x, z in {(c[0], c[2]) for c in body}}
    smile = {(x, front[(x, z)], z) for x, z in ((-3, 5), (-2, 4), (-1, 4), (0, 4), (1, 4), (2, 4), (3, 5)) if (x, z) in front}
    gloss = {(x, front[(x, z)], z) for x, z in ((-5, 8), (-4, 8), (-5, 7)) if (x, z) in front}

    def colour(c, d):
        c = tuple(c)
        return "cream" if c in curl else "ink" if c in smile and d.y > 0 else "shine" if c in gloss else paint(c, d)
    part = Part(name).add(body | curl, colour)
    for quad, _ in part.quads:
        for p in quad:
            p.z += FLOOR
    return part


def finish(path, clips=True):
    """Plain lit material, and no empty list of animations."""
    raw = path.read_bytes()
    size = struct.unpack_from("<I", raw, 12)[0]
    doc, rest = json.loads(raw[20:20 + size]), raw[20 + size:]
    doc["asset"]["generator"] = "secret-slime build_slime.py"
    for m in doc["materials"]:
        m["name"] = "Slime"
    if not clips:
        del doc["animations"]
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(struct.pack("<III", 0x46546C67, 2, 20 + len(text) + len(rest)) + struct.pack("<II", len(text), 0x4E4F534A) + text + rest)


def effects():
    ball = lambda r: {(x, y, z) for x in range(-r, r + 1) for y in range(-r, r + 1) for z in range(-r, r + 1) if x * x + y * y + z * z <= r * r + 1}
    star = {(x, y, z) for x in range(-7, 8) for z in range(-7, 8) for y in (0, 1) if max(abs(x), abs(z)) + 3 * min(abs(x), abs(z)) <= 7}
    goo = {(x, y, z) for x, y, z in ball(3) if z >= -1}
    return [Part("Goo").add(goo, lambda c, d: "pure" if c[2] >= 2 or d.z > 0 else "soft"), Part("Star").solid(star, lambda c, d: "pure", line="ink"), Part("Flash").add(star, lambda c, d: "pure"),
            Part("Bang").solid({(x, y, z) for x in (-1, 0, 1) for z in range(-6, 7) for y in (0, 1) if z not in (-3, -4) and (z < -4 or abs(x) < 2)}, lambda c, d: "pure", line="ink"), Part("Paper").add({(x, 0, z) for x in range(3) for z in range(2)}, lambda c, d: "pure"), painted("Chip", {(x, y, z): "slab2" if z else "slabedge" for x in range(3) for y in range(2) for z in range(2)})]


def main():
    if "--ideas" in sys.argv:
        parts = [solid(n, f()) for n, f in (("Drop", shape.drop), ("Snail", shape.snail), ("Cube", shape.cube))] + [painted("Eye", shape.eye())]
        out = Path(sys.argv[sys.argv.index("--ideas") + 1]) / "slimes.glb"
        cubes.write_glb(out, [{"name": "Ideas"}] + [{"name": p.name, "parent": "Ideas", "part": p} for p in parts], {})
        finish(out, False)
        return
    body = solid("Body", shape.snail())
    mouth = painted("Mouth", shape.flat([".mmm.", "mmmmm", "mtttm", ".mmm."], {"m": "ink", "t": "tongue"}, 2))
    parts = {"Body": body, "EyeL": painted("EyeL", shape.eye()), "EyeR": painted("EyeR", shape.eye()), "ShutL": painted("ShutL", shape.shut()), "ShutR": painted("ShutR", shape.shut()), "Mouth": mouth, "Lid": painted("Lid", shape.lid())}
    nodes = [{"name": "Slime"}, {"name": "Body", "parent": "Slime", "part": parts["Body"]}] + [{"name": n, "parent": "Body", "part": parts[n], "at": AT[n.replace("Shut", "Eye")]} for n in ("EyeL", "EyeR", "ShutL", "ShutR", "Mouth")] + [{"name": "Lid", "parent": "Slime", "part": parts["Lid"]}]
    clips = {}
    for name, keys in act.KEYS.items():
        frames = [act.nodes(act.frame(name, t), AT) for t in range(keys[-1][0] + 1)]
        for f in frames:
            f["Lid"][0].z += FLOOR - CUBE * 1.6  # the stone lies almost level with the floor
        clips[name] = {n: [f[n] for f in frames] for n in frames[0]}
    cubes.write_glb(HERE / "slime.glb", nodes, clips)
    finish(HERE / "slime.glb")
    cubes.write_glb(HERE / "effects.glb", [{"name": "Effects"}] + [{"name": p.name, "parent": "Effects", "part": p} for p in effects()], {})
    finish(HERE / "effects.glb", False)
    pts = [cubes.point(p) for quad, _ in body.quads for p in quad]
    lo, hi = [min(p[k] for p in pts) for k in range(3)], [max(p[k] for p in pts) for k in range(3)]
    last = lambda n: act.KEYS[n][-1][0]
    facts = {
        "version": 1, "ticksPerSecond": 60, "units": "metres, Y up. The origin is on the floor, in the middle of the slime. The face looks along -Z",
        "bounds": {"body": {"min": [round(v, 4) for v in lo], "max": [round(v, 4) for v in hi]}, "height": round(AT["EyeR"].z + 6.5 * CUBE, 4), "radius": round(max(hi[0], -lo[0]), 4), "stone": {"size": round(21 * CUBE, 4), "above": round(FLOOR + 1.5 * CUBE - 1.6 * CUBE, 4)}},
        "redSide": {"centre": 180, "arc": 2 * shape.RED, "from": 180 - shape.RED, "to": 180 + shape.RED, "note": "degrees round +Y from the way that the face looks. Drawing only: the game decides what a hit does"},
        "clips": {n: {"ticks": last(n), "loop": n in act.LOOPS, "next": "Idle" if n in ("Wake", "Hop", "Turn", "SafeHit") else "Explode" if n == "RedHit" else None, "reduced": n + "Calm"} for n in act.CLIPS},
        "hop": {"distance": 1.5, "ticks": last("Hop"), "leave": 13, "land": 30, "height": .62},
        "turn": {"ticks": last("Turn"), "from": 5, "to": 17, "most": 120},
        "cues": {"Hidden": {"peek": 144, "shut": 206}, "Wake": {"rattle": 0, "jump": 12, "land": 34, "stoneBreaks": 42, "awake": 54}, "Hop": {"windup": 0, "leave": 13, "land": 30}, "Turn": {"turn": 5}, "SafeHit": {"bounce": 0, "laugh": 8}, "RedHit": {"redHit": 0, "pop": last("RedHit")}},
        "burst": {"ticks": 300, "stars": 26, "paper": 80, "dropsLand": 45, "dropsFade": 240},
    }
    (HERE / "slime.json").write_text(json.dumps(facts, indent=1) + "\n")
    print({n: 2 * len(p.quads) for n, p in parts.items()}, {p.name: 2 * len(p.quads) for p in effects()}, facts["bounds"], [(f.name, f.stat().st_size) for f in sorted(HERE.glob("*.glb"))])


main()
