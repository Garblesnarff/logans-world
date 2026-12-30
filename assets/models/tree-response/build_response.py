"""Generate the reaction kit: response.glb (clips for ../tree/tree.glb), four effect GLBs and response.json.

    python build_response.py     (pip install bpy==5.3.1 numpy)

The tree is read, never written. bpy only supplies mathutils. Output is identical on every run.
"""
import json
import math
import struct
import sys
from pathlib import Path

import bpy  # noqa: F401  (makes mathutils importable)
from mathutils import Quaternion, Vector

HERE = Path(__file__).resolve().parent
TREE = HERE.parent / "tree"
sys.dont_write_bytecode = True
sys.path[:0] = [str(HERE), str(TREE)]
import cubes  # noqa: E402
import response_motion as act  # noqa: E402
from cubes import Part  # noqa: E402
from motion import smooth  # noqa: E402

V, TAU, SMALL = Vector, math.tau, .001
ONE = V((1, 1, 1))
X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))


def skeleton():
    """Joint names, parents and pivots, copied from the merged tree so the clips bind by name."""
    raw = (TREE / "tree.glb").read_bytes()
    doc = json.loads(raw[20:20 + struct.unpack_from("<I", raw, 12)[0]])
    parent = {k: n["name"] for n in doc["nodes"] for k in n.get("children", ())}
    nodes = {n["name"]: {"name": n["name"], "parent": parent.get(i), "at": n.get("translation", (0, 0, 0)), "gltf": True} for i, n in enumerate(doc["nodes"])}
    order = ["Tree"]
    for name in order:
        order += [n for n in nodes if nodes[n]["parent"] == name]
    return [nodes[n] for n in order]


def rest_axes(nodes):
    """What motion.nodes() needs: brow pivots, and both arm directions in the healer pose."""
    at = {n["name"]: V((n["at"][0], -n["at"][2], n["at"][1])) for n in nodes}
    rest = {}
    for tag, s in (("R", 1), ("L", -1)):
        rest["Brow" + tag] = at["Brow" + tag]
        rest["Arm" + tag] = at["Forearm" + tag]
        rest["Forearm" + tag] = V((s * .40, .44, .56))  # wrist minus elbow in ../tree/build_tree.py arm_points()
    return rest


# --- Effects. All fly toward +Y here, which is -Z in the file. --------------

FRONT, THICK = (3, 3, 3, 2, 0, -2), (3, 3, 3, 3, 4, 3)  # the crescent of ../player-shot
ICY = lambda c, d: "white" if d.z > 0 or d.y > 0 else "ice" if d.z == 0 else "blue"


def crescent(side=0):
    xs = range(-5, 6) if side == 0 else range(1, 6) if side > 0 else range(-5, 0)
    return {(x, FRONT[abs(x)] - k, z) for x in xs for k in range(THICK[abs(x)]) for z in (0, 1)}


def shard(side):  # half a crescent, centred on itself
    return {(x - side * 3, y, z) for x, y, z in crescent(side)}


def leaf(color):
    cells = {(x, y, 0) for x in range(-4, 5) for y in range(-2, 3) if abs(x) / 4.6 + abs(y) / 2.6 <= 1}
    return cells, lambda c, d: color


def star(reach):
    def inside(x, z):
        a, b = max(abs(x), abs(z)), min(abs(x), abs(z))
        return a + 3 * b <= reach or (a - b <= 1 and a <= reach * .5)
    return {(x, y, z) for x in range(-reach, reach + 1) for z in range(-reach, reach + 1) for y in (0, 1) if inside(x, z)}


def hit_parts():
    parts = [Part("Star").solid(star(11), lambda c, d: "white" if abs(d.y) else "ice")]
    parts += [Part("ShardR").solid(shard(1), ICY), Part("ShardL").solid(shard(-1), ICY)]
    for k in range(6):
        parts.append(Part(f"Chip{k + 1}").solid({(x, y, z) for x in (0, 1) for y in (0, 1) for z in (0, 1, 2)}, lambda c, d: "white"))
    for k in range(4):
        parts.append(Part(f"Leaf{k + 1}").solid(*leaf(("red", "gold")[k % 2]), line="bark"))
    for k in range(3):  # the proposal: green leaves of the healing tree
        parts.append(Part(f"HealerLeaf{k + 1}").solid(*leaf("leaf"), line="bark"))
    return parts


def hit(t):
    """Seconds after contact. Bright for 0.13 s, then only shards and leaves that fall and shrink."""
    out = {"Star": (V((0, -.42, 0)), Quaternion(Y, .5 + 2 * t), V((1, 1, 1)) * max(SMALL, (.6 + .45 * smooth(0, .05, t)) * (1 - smooth(.09, .16, t))))}
    fade = max(SMALL, 1 - smooth(.42, .6, t))
    for tag, s in (("R", 1), ("L", -1)):  # the shot snaps in two and rebounds
        out["Shard" + tag] = (V((s * (.3 + 3.1 * t), -.2 - 1.2 * t, .1 + 3.6 * t - 6.5 * t * t)),
                              Quaternion(V((.3, s, .4)).normalized(), s * 11 * t), ONE * fade * 1.1)
    for k in range(6):
        a = TAU * (k + .5) / 6
        r = .85 + 3.6 * t
        q = Quaternion(Y, math.pi / 2 - a)
        out[f"Chip{k + 1}"] = (V((r * math.cos(a), -.2, r * math.sin(a))), q, ONE * max(SMALL, smooth(0, .03, t) * (1 - smooth(.14, .28, t))))
    for k in range(7):
        a, name = TAU * (k * 3 + .4) / 7, f"Leaf{k + 1}" if k < 4 else f"HealerLeaf{k - 3}"
        fast = 2.3 + .9 * (k % 3) / 2
        at = V((math.cos(a) * (.5 + fast * t), -.25 - .9 * t, .25 + math.sin(a) * (.5 + 1.2 * t) + (2.6 + .5 * (k % 2)) * t - 5.2 * t * t))
        out[name] = (at, Quaternion(V((math.sin(a), .5, math.cos(a))).normalized(), 8 * t + k), ONE * max(SMALL, .8 * smooth(.03, .1, t) * fade))
    return out


def glance_parts():
    return [Part("Crescent").solid(crescent(), ICY)] + [Part(f"Chip{k + 1}").solid({(x, 0, z) for x in (0, 1) for z in (0, 1)}, lambda c, d: "ice") for k in range(3)]


def glance(t):
    """The shot stays whole and skips off to one side. No star, no leaves."""
    size = max(SMALL, 1 - smooth(.18, .4, t))
    out = {"Crescent": (V((.2 + 3.4 * t, -.15 - 1.2 * t, .1 + 3.6 * t - 4 * t * t)), Quaternion(V((.2, 1, .5)).normalized(), 15 * t), ONE * size)}
    for k in range(3):
        a = .4 + .7 * k
        out[f"Chip{k + 1}"] = (V((math.cos(a) * (.2 + 2.2 * t), -.2, math.sin(a) * (.2 + 2.2 * t))), Quaternion(), ONE * max(SMALL, 1 - smooth(.08, .22, t)))
    return out


def miss_parts():
    return [Part("Crescent").solid(crescent(), lambda c, d: "dull" if d.z <= 0 else "ice")] + \
           [Part(f"Puff{k + 1}").solid({(x, y, z) for x in (0, 1) for y in (0, 1) for z in (0, 1)}, lambda c, d: "dull") for k in range(2)]


def miss(t):
    """The shot slows, tips over and is gone."""
    size = max(SMALL, 1 - smooth(.05, .25, t))
    out = {"Crescent": (V((0, 1.4 * t - 2.2 * t * t, -1.1 * t * t)), Quaternion(X, -3.2 * t), V((size, size, size)))}
    for k, s in enumerate((1, -1)):
        out[f"Puff{k + 1}"] = (V((s * (.3 + .5 * t), -.1, .5 * t)), Quaternion(), ONE * max(SMALL, smooth(0, .05, t) * (1 - smooth(.12, .25, t))))
    return out


def daze_parts():
    parts = []
    for k in range(2):  # half a turn maps the ring onto itself
        parts.append(Part(f"Crescent{k + 1}").solid(crescent(), ICY))
        parts.append(Part(f"Leaf{k + 1}A").solid(*leaf("gold"), line="bark"))
        parts.append(Part(f"Leaf{k + 1}B").solid(*leaf("red"), line="bark"))
    return parts


RING = 1.75


def daze(t):
    """1.2 s loop: half a turn of two small crescents and loose leaves round the crown."""
    out = {}
    for k in range(2):
        for step, name in ((0, f"Crescent{k + 1}"), (.36, f"Leaf{k + 1}A"), (.68, f"Leaf{k + 1}B")):
            a = math.pi * (t / 1.2 + k + step)
            big = 1.15 if name.startswith("C") else 1.0
            tip = Quaternion(X, .8) if name.startswith("Leaf") else Quaternion(Z, -math.pi / 2) @ Quaternion(X, .95)
            out[name] = (V((RING * math.cos(a), RING * math.sin(a), .10 * math.sin(2 * a))), Quaternion(Z, a) @ tip, ONE * big)
    return out


EFFECTS = {"hit": ("Hit", hit_parts, hit, 36), "glance": ("Glance", glance_parts, glance, 24),
           "miss": ("Miss", miss_parts, miss, 15), "daze": ("Daze", daze_parts, daze, 72)}


def metadata():
    length = lambda n: act.KEYS[n][-1][0]
    body = {"Glance": ("caster", "caster", False), "StaggerBack": ("caster", "dazed", False), "StaggerForward": ("caster", "dazed", False),
            "Dazed": ("dazed", "dazed", True), "Recover": ("dazed", "caster", False), "Slump": ("caster", "dazed", False)}
    return {
        "version": 1, "ticksPerSecond": 60, "skeleton": "../tree/tree.glb", "file": "response.glb",
        "clipOwns": ["Body", "BrowL", "BrowR", "ArmL", "ArmR", "ForearmL", "ForearmR"], "runtimeOwns": ["Tree", "Aim"],
        "clips": {n: {"ticks": length(n), "loop": loop, "startPose": a, "endPose": b, **({"mayLeaveEvery": act.SWAY // 2} if loop else {})}
                  for n, (a, b, loop) in body.items()},
        "effects": {n: {"file": n + ".glb", "clip": clip, "ticks": ticks, "loop": n == "daze"} for n, (clip, _, _, ticks) in EFFECTS.items()},
        "sockets": {
            "contact": {"node": "Tree", "axisHeight": 1.75, "radius": .8, "effects": ["hit", "glance"],
                        "rule": "world point on the bark, on the side that the shot comes from; local -Z of the effect follows the shot"},
            "crown": {"node": "Body", "position": [0, 3.3, 0], "effects": ["daze"], "rule": "copy the world position only; keep the ring level and outside the tree's own group"},
            "end": {"node": None, "effects": ["miss"], "rule": "where the shot stops; local -Z follows the shot"}},
        "timing": {"blendIn": 4, "contact": 0, "strongestPose": 10, "minimumWin": length("StaggerBack") + length("Recover"),
                   "hitStarTicks": 9, "dazeFrom": 14, "dazeFade": 8},
    }


def main():
    nodes = skeleton()
    clips = {name: {j: [f[j] for f in frames] for j in frames[0]} for name, frames in act.clips(rest_axes(nodes))}
    cubes.write_glb(HERE / "response.glb", nodes, clips)
    for name, (clip, make, at, ticks) in EFFECTS.items():
        parts = make()
        frames = [at(t / 60) for t in range(ticks + 1)]
        root = "Tree" + clip
        cubes.write_glb(HERE / f"{name}.glb", [{"name": root}] + [{"name": p.name, "parent": root, "part": p} for p in parts],
                        {clip: {p.name: [f[p.name] for f in frames] for p in parts}})
    (HERE / "response.json").write_text(json.dumps(metadata(), indent=2) + "\n")
    for f in sorted(HERE.glob("*.glb")):
        print(f.name, f.stat().st_size)


main()
