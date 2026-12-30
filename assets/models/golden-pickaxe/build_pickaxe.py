"""Generate pickaxe.glb: Logan's golden pickaxe, one gold chip and the spark.

    python build_pickaxe.py [--concepts DIR]     (pip install bpy==5.3.1)

Blender space: Z up. The shaft runs up +Z, the striking point looks along +Y and the origin is the middle of the grip.
The exporter converts to glTF space: Y up, the striking point along -Z. One texel is 1/32 m, as on the adventurers.
The pixel and atlas tools are read from ../adventurers/build_adventurers.py. That file is not changed and not run.
"""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
TOOLS = HERE.parent / "adventurers" / "build_adventurers.py"
code = TOOLS.read_text()
assert code.endswith("\nmain()\n"), "the adventurer build changed its last line"
kit = {"__file__": str(TOOLS), "__name__": "adventurer_tools"}
exec(compile(code[:-len("main()\n")], str(TOOLS), "exec"), kit)
kit["ATLAS"] = 128, 128
Character, V, PX = kit["Character"], Vector, 32
HEAD = .60  # from the grip to the middle of the head

PALETTE = {
    "W": "fffbe0", "L": "ffe97a", "Y": "ffc928", "G": "f09a12", "O": "b85f0c", "D": "6b2f0c",  # gold, light to dark
    "N": "fff0cf", "n": "cfae7a", "T": "3f3a86", "t": "231c4f",                                # shaft and wrap
    "B": "4fb7ff", "b": "1c62c9", "w": "e6fbff",                                               # the blue stone
}


def tine(c, part, line, paint):
    """A tapering bar with six sides. line holds (y, z, half thickness in x, half height), from the middle to the tip."""
    rings, along = [], [0]
    for i, (y, z, w, h) in enumerate(line):
        a, b = V(line[max(0, i - 1)][:2]), V(line[min(len(line) - 1, i + 1)][:2])
        t = (b - a).normalized()
        up = V((-t.y, t.x)) * (1 if line[-1][0] > line[0][0] or len(line) > 7 else -1)
        at = lambda x, k: V((x, y + up.x * k, z + up.y * k))
        rings.append([at(-w * .35, h), at(w * .35, h), at(w, h * .3), at(w, -h * .3), at(w * .35, -h), at(-w * .35, -h), at(-w, -h * .3), at(-w, h * .3)])
        if i:
            along.append(along[-1] + (V(line[i][:2]) - V(line[i - 1][:2])).length)
    flip = (rings[0][1] - rings[0][0]).cross(rings[1][0] - rings[0][0]).dot(rings[0][0] - sum(rings[0], V()) / 8) < 0
    for k in range(8):
        q = (k + 1) % 8
        high = max((r[q] - r[k]).length for r in rings)
        tex = c.tex(along[-1] * PX, max(2, high * PX), "Y")
        paint(tex, k)
        for i in range(len(line) - 1):
            u, v = along[i] / along[-1] * tex.w, along[i + 1] / along[-1] * tex.w
            pts = [rings[i][k], rings[i][q], rings[i + 1][q], rings[i + 1][k]]
            uv = [(u, 0), (u, tex.h), (v, tex.h), (v, 0)]
            part.poly(pts[::-1] if flip else pts, tex, uv[::-1] if flip else uv)
    end = rings[-1]
    cap = c.tex(2, 2, "W")
    part.poly(end if flip else end[::-1], cap, [(1, 1)] * 8)


def gold(tex, k):
    """Light from above, painted: a bright top edge, a clear face with a hard glint, and a dark belly."""
    if k in (0,):
        tex.band(0, tex.h, "L").rect(tex.w - 3, 0, 3, tex.h, "W")
    elif k in (1, 7):
        tex.band(0, tex.h, "Y").band(0, 1, "L").rect(tex.w - 3, 0, 3, tex.h, "L")
    elif k in (2, 6):
        tex.band(0, tex.h, "Y")
        for x in (3, 4, tex.w - 6):
            tex.rect(x, 0, 1, tex.h, "W")
        tex.rect(0, 0, 1, tex.h, "O")
    elif k in (3, 5):
        tex.band(0, tex.h, "G").band(-1, 1, "O").rect(tex.w - 3, 0, 3, tex.h, "Y")
    else:
        tex.band(0, tex.h, "O").rect(0, 0, 3, tex.h, "D")


def shaft(c, part, top=HEAD + .10):
    """Pale shaft that shows on grass and in a dark room, dark wrap where the hand holds it, gold ring and pommel."""
    c.loft(part, [(0, 0, -.20, .044, .044), (0, 0, .16, .042, .042), (0, 0, top, .05, .05)], "N", top="n", bottom="n").rect(0, 0, 3, 40, "n")
    wrap = c.loft(part, [(0, 0, -.12, .054, .054), (0, 0, .10, .054, .054)], "T", top="t", bottom="t")
    for y in range(1, wrap.h, 3):
        wrap.band(y, 1, "t")
    c.loft(part, [(0, 0, -.27, .035, .035), (0, 0, -.24, .066, .066), (0, 0, -.19, .066, .066), (0, 0, -.165, .04, .04)], "Y", top="L", bottom="O").band(0, 1, "L").band(-1, 1, "O")
    c.loft(part, [(0, 0, HEAD - .17, .058, .058), (0, 0, HEAD - .13, .066, .066)], "G", top="L", bottom="O").band(0, 1, "L")


def heart(c, part, wide=.085, tall=.12, gem=True):
    """The block that holds both sides together, with a blue stone on each face."""
    block = c.loft(part, [(0, 0, HEAD - tall, wide * .8, wide * .9), (0, 0, HEAD - tall * .5, wide, wide * 1.15), (0, 0, HEAD + tall * .6, wide, wide * 1.15), (0, 0, HEAD + tall, wide * .7, wide * .8)],
                   "Y", top="L", bottom="O", chamfer=.3)
    block.band(0, 2, "L").band(-2, 2, "O")
    if gem:
        for s in (1, -1):
            c.box(part, (s * (wide + .008), 0, HEAD), (.03, .10, .10), "b", "b")
            c.box(part, (s * (wide + .02), 0, HEAD), (.03, .065, .065), "B", "B")


def classic(c, p):
    """Two equal points: the pickaxe that every child draws."""
    shaft(c, p)
    heart(c, p)
    for s in (1, -1):
        tine(c, p, [(s * .05, HEAD + .02, .062, .085), (s * .20, HEAD + .015, .058, .075), (s * .33, HEAD - .045, .048, .058), (s * .43, HEAD - .13, .034, .036), (s * .485, HEAD - .21, .012, .012)], gold)


def curl(c, p):
    """One long point. The other side rolls up like the blue stairs."""
    shaft(c, p)
    heart(c, p)
    tine(c, p, [(.05, HEAD + .02, .064, .09), (.20, HEAD + .025, .06, .082), (.34, HEAD - .02, .05, .064), (.46, HEAD - .10, .036, .042), (.54, HEAD - .20, .012, .012)], gold)
    # The spiral starts level with the head, goes out and down and rolls in under it.
    line, cy, cz, r0 = [], -.245, HEAD - .075, .165
    turns = 1.45
    for i in range(15):
        f = i / 14
        a = math.pi / 2 + f * turns * math.tau
        r = r0 * (1 - .74 * f)
        line.append((cy + r * math.cos(a), cz + r * math.sin(a), .058 - .02 * f, .052 - .026 * f))
    tine(c, p, [(-.04, HEAD + .06, .062, .07), (-.13, HEAD + .085, .06, .06)] + line, gold)


def sun(c, p):
    """A sun with one point and a flat hammer."""
    shaft(c, p, HEAD)
    disc = [(math.cos(i / 16 * math.tau) * .15, HEAD + math.sin(i / 16 * math.tau) * .15) for i in range(16)]
    for s in (1, -1):
        face = c.tex(10, 10, "Y")
        face.rect(1, 1, 8, 8, "L").rect(3, 3, 4, 4, "B").rect(4, 4, 2, 2, "w")
        pts = [V((s * .06, y, z)) for y, z in disc]
        p.poly(pts if s > 0 else pts[::-1], face, [(5 + y / .15 * 5, 5 - (z - HEAD) / .15 * 5) for y, z in (disc if s > 0 else disc[::-1])])
    rim = c.tex(30, 4, "G").band(0, 1, "L")
    for i in range(16):
        (y0, z0), (y1, z1) = disc[i], disc[(i + 1) % 16]
        p.poly([(-.06, y0, z0), (.06, y0, z0), (.06, y1, z1), (-.06, y1, z1)], rim, [(i * 1.8, 0), (i * 1.8, 4), (i * 1.8 + 1.8, 4), (i * 1.8 + 1.8, 0)])
    for a in (.25, .5, .75, 1):
        t = a * math.pi - math.pi / 8 * 1.0
        if .2 < a < .9:
            y, z = math.cos(t) * .19, HEAD + math.sin(t) * .19
            c.box(p, (0, y, z), (.07, .07, .07), "G", "Y")
    tine(c, p, [(.10, HEAD + .0, .055, .08), (.24, HEAD, .052, .068), (.37, HEAD - .04, .042, .05), (.48, HEAD - .12, .012, .012)], gold)
    c.box(p, (0, -.23, HEAD), (.11, .16, .13), "Y", "L")
    c.box(p, (0, -.33, HEAD), (.16, .07, .18), "G", "L").band(0, 1, "L")


SHAPES = {"classic": classic, "curl": curl, "sun": sun}
CHOSEN = "classic"


def export(c, path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    size, rgba = kit["ATLAS"], c.pack()
    image = bpy.data.images.new(c.name, *size)
    image.pixels.foreach_set(rgba)
    image.file_format = "PNG"
    image.pack()
    m = bpy.data.materials.new("Pixels")
    m.use_nodes = m.use_backface_culling = True
    shader, node = m.node_tree.nodes["Principled BSDF"], m.node_tree.nodes.new("ShaderNodeTexImage")
    shader.inputs["Roughness"].default_value = 1
    node.image, node.interpolation = image, "Closest"
    m.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
    m.node_tree.links.new(node.outputs["Color"], shader.inputs["Emission Color"])  # gold keeps its colour in a dark room
    shader.inputs["Emission Strength"].default_value = .3
    count = {}
    for part in c.parts:
        mesh = bpy.data.meshes.new(part.name)
        mesh.from_pydata(part.verts, [], part.faces)
        mesh.materials.append(m)
        layer = mesh.uv_layers.new(name="UV")
        for poly, uvs in zip(mesh.polygons, part.uvs):
            for loop, (t, u, v) in zip(poly.loop_indices, uvs):
                layer.data[loop].uv = ((t.at[0] + u) / size[0], 1 - (t.at[1] + v) / size[1])
        obj = bpy.data.objects.new(part.name, mesh)
        bpy.context.collection.objects.link(obj)
        count[part.name] = sum(len(f) - 2 for f in part.faces)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_yup=True, export_animations=False,
                              export_copyright="Original work for Logan's World")
    print(path.name, count, "atlas", round(c.used, 2))
    return count


def chip(c):
    """One nugget, about 1 m across. The runtime scales it."""
    p = c.part("Chip")
    tex = c.tex(8, 8, "Y")
    tex.rect(0, 0, 8, 3, "L").rect(0, 6, 8, 2, "G").rect(1, 0, 2, 2, "W")
    top, low = V((.06, -.04, .46)), V((-.05, .06, -.42))
    ring = [V((math.cos(a) * r, math.sin(a) * r, z)) for a, r, z in ((.2, .5, .08), (1.5, .42, -.1), (2.6, .52, .05), (3.9, .44, .12), (5.1, .5, -.08))]
    for i in range(5):
        a, b = ring[i], ring[(i + 1) % 5]
        p.poly([a, b, top], tex, [(0, 5), (8, 5), (4, 0)])
        p.poly([b, a, low], tex, [(8, 5), (0, 5), (4, 8)])


def spark(c):
    """A flat star with four long and four short rays, in steps like a pixel drawing. It faces +Y and turns to the camera in the game."""
    p = c.part("Spark")
    white, yellow, dark = c.tex(2, 2, "W"), c.tex(2, 2, "L"), c.tex(2, 2, "Y")
    def bar(x, z, w, h, tex, y=0):
        p.poly([V((x - w, y, z - h)), V((x - w, y, z + h)), V((x + w, y, z + h)), V((x + w, y, z - h))], tex, [(1, 1)] * 4)
    for long, wide, tex, y in ((.5, .035, dark, 0), (.36, .075, yellow, .01), (.2, .12, white, .02)):
        bar(0, 0, long, wide, tex, y)
        bar(0, 0, wide, long, tex, y + .001)
    for s in (1, -1):
        for u in (1, -1):
            bar(s * .2, u * .2, .05, .05, yellow, .012)
            bar(s * .29, u * .29, .035, .035, dark, .012)


def main():
    concepts = "--concepts" in sys.argv
    out = Path(sys.argv[sys.argv.index("--concepts") + 1]).resolve() if concepts else HERE
    for name, shape in SHAPES.items() if concepts else [("pickaxe", SHAPES[CHOSEN])]:
        c = Character(name, PALETTE)
        shape(c, c.part("Pickaxe"))
        if not concepts:
            chip(c)
            spark(c)
        count = export(c, out / f"{name}.glb")
    if not concepts:
        pick = c.parts[0].verts
        low, high = ([round(f(v[i] for v in pick), 3) for i in range(3)] for f in (min, max))
        tip = max(pick, key=lambda v: v.y)
        end = [v for v in pick if v.y > tip.y - .02]
        tip = sum(end, V()) / len(end)
        facts = {"version": 1, "units": "metres, Y up. The origin is the grip, the shaft runs up +Y, the striking point looks along -Z",
                 "size": {"min": [low[0], low[2], -high[1]], "max": [high[0], high[2], -low[1]]},
                 "tip": [round(tip.x, 3) + 0, round(tip.z, 3), -round(tip.y, 3)], "triangles": count}
        clips = HERE.parent / "adventurers" / "mining.json"
        if clips.exists():  # the real hit point of each hero, measured by build_mining.py. Run this file again after a change of the swing
            facts["strike"] = {"note": "metres, from the feet of a hero who looks along -Z. turn: radians about +Y that bring the point straight in front of the hero", "tick": 18, "heroes": {}}
            for who, c in json.loads(clips.read_text())["characters"].items():
                x, y, z = c["clips"]["MineSwing"]["strikePoint"]
                facts["strike"]["heroes"][who] = {"point": [x, y, z], "left": round(-x, 4), "reach": round(math.hypot(x, z), 4), "turn": round(math.atan2(x, -z), 4)}
        (HERE / "pickaxe.json").write_text(json.dumps(facts) + "\n")


main()
