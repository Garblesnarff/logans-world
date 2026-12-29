"""Generate shot.glb and clips.json: the small crescent that both adventurers throw.

    python build_shot.py [--blend DIR]     (pip install bpy==5.3.1)

Authored in Blender space (Z up, flying toward +Y). The exporter converts to
glTF space (Y up, flying toward -Z). One unit is one metre and one cube is
1/16 m, the same cube as the tree spell. Every cube is placed by the code below.
"""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

HERE = Path(__file__).resolve().parent
V = Vector
CUBE = 1 / 16
FPS = 60
LOOP = .2  # seconds
TAU = math.tau
PALETTE = {"white": "ffffff", "ice": "bfe4ff", "blue": "5b9cf0", "line": "101a4a"}  # unlit, so no light changes them
NAMES = list(PALETTE)
SIDES = [V(d) for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))]


class Part:
    def __init__(self, name, at=(0, 0, 0)):
        self.name, self.at, self.verts, self.faces, self.colors = name, V(at), [], [], []

    def add(self, cubes, paint, inward=False):
        """Add the exposed cube faces and merge neighbours that share one colour. paint(cube, normal) names the colour."""
        sheets = {}
        for cube in cubes:
            for n, d in enumerate(SIDES):
                if tuple(round(c + e) for c, e in zip(cube, d)) not in cubes:
                    axis = n // 2
                    cell = cube[(axis + 1) % 3], cube[(axis + 2) % 3]
                    sheets.setdefault((n, cube[axis], NAMES.index(paint(cube, d))), set()).add(cell)
        for (n, layer, color), cells in sorted(sheets.items()):
            axis, d = n // 2, SIDES[n]
            while cells:
                u, v = min(cells)
                w = h = 1
                while (u, v + h) in cells:
                    h += 1
                while all((u + w, v + k) in cells for k in range(h)):
                    w += 1
                cells -= {(u + i, v + k) for i in range(w) for k in range(h)}
                quad = []
                for a, b in ((0, 0), (w, 0), (w, h), (0, h)):
                    p = V((0, 0, 0))
                    p[axis] = layer + d[axis] * .5
                    p[(axis + 1) % 3], p[(axis + 2) % 3] = u + a - .5, v + b - .5
                    quad.append(p)
                start = len(self.verts)
                self.verts += [p * CUBE for p in (quad if (n % 2 == 0) != inward else quad[::-1])]
                self.faces.append(tuple(range(start, start + 4)))
                self.colors.append(color)
        return self

    def solid(self, cubes, paint):
        """A shape with a dark hull that shows only behind it, so its rim is dark from every side."""
        near = range(-1, 2)
        hull = {(x + i, y + j, z + k) for x, y, z in cubes for i in near for j in near for k in near}
        return self.add(cubes, paint).add(hull, lambda c, d: "line", inward=True)


def shot():
    # A flat crescent, tips back. It is wide and thin, where the tree spell is round and spiked.
    front, thick = (3, 3, 3, 2, 0, -2), (3, 3, 3, 3, 4, 3)
    blade = {(x, front[abs(x)] - k, z) for x in range(-5, 6) for k in range(thick[abs(x)]) for z in (0, 1)}
    crescent = Part("Crescent").solid(blade, lambda c, d: "white" if d.z > 0 or d.y > 0 else "ice" if d.z == 0 else "blue")
    parts = [crescent]
    for k in range(2):  # sparks that slide back from both tips
        spark = {(x, y, z) for x in (-5, 5) for y in ((0, 1) if k == 0 else (0,)) for z in (0, 1)}
        parts.append(Part(f"Spark{k + 1}").solid(spark, lambda c, d: "white" if d.z > 0 else "ice"))
    return "PlayerShot", parts


def fly(t):
    """0.2 s loop. The crescent rocks. Sparks leave both tips in turn and shrink to nothing."""
    u = t / LOOP
    out = {"Crescent": (V(), Quaternion((0, 1, 0), math.radians(24) * math.sin(TAU * u)), V((1, 1, 1)))}
    for k in range(2):
        v = (u + .5 * k) % 1
        size = max(.001, math.sin(math.pi * v) ** .7 * (1 - .35 * v))
        out[f"Spark{k + 1}"] = (V((0, -.22 - .42 * v, 0)), Quaternion(), V((.75 + .25 * size, size, size)) if size > .001 else V((.001,) * 3))
    return out


def metadata():
    return {"version": 1, "sampleRate": FPS,
            "shot": {"file": "shot.glb", "forward": [0, 0, -1], "up": [0, 1, 0], "origin": "centre of the crescent",
                     "clips": {"Fly": {"duration": LOOP, "loop": True}}}}


def material():
    size = 4, 1
    image = bpy.data.images.new("ShotPixels", *size, alpha=False)
    image.pixels = [c for h in PALETTE.values() for c in (*(int(h[k:k + 2], 16) / 255 for k in (0, 2, 4)), 1)]
    image.pack()
    m = bpy.data.materials.new("Shot")
    m.use_nodes, m.use_backface_culling = True, True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    tex, flat, out = (nodes.new("ShaderNode" + k) for k in ("TexImage", "Background", "OutputMaterial"))
    tex.image, tex.interpolation = image, "Closest"
    links.new(tex.outputs["Color"], flat.inputs["Color"])  # the exporter writes this as KHR_materials_unlit
    links.new(flat.outputs[0], out.inputs["Surface"])
    return m


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat, (label, parts), scene = material(), shot(), bpy.context.scene
    root = bpy.data.objects.new(label, None)
    bpy.context.collection.objects.link(root)
    count = round(LOOP * FPS)
    scene.render.fps, scene.frame_start, scene.frame_end = FPS, 0, count
    for part in parts:
        mesh = bpy.data.meshes.new(part.name)
        mesh.from_pydata(part.verts, [], part.faces)
        mesh.materials.append(mat)
        uv = mesh.uv_layers.new(name="UVMap")
        for poly, i in zip(mesh.polygons, part.colors):
            for k in poly.loop_indices:  # the centre of one texel, so no filter can mix colours
                uv.data[k].uv = (i + .5) / len(NAMES), .5
        obj = bpy.data.objects.new(part.name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent, obj.rotation_mode = root, "QUATERNION"
        data = obj.animation_data_create()
        data.action = bpy.data.actions.new(f"Fly {part.name}")
        for f in range(count + 1):
            obj.location, obj.rotation_quaternion, obj.scale = fly(f / FPS)[part.name]
            for path in ("location", "rotation_quaternion", "scale"):
                obj.keyframe_insert(path, frame=f)
        action, data.action = data.action, None
        track = data.nla_tracks.new()
        track.name, track.mute = "Fly", True
        track.strips.new("Fly", 0, action).name = "Fly"
        obj.location, obj.rotation_quaternion, obj.scale = fly(0)[part.name]
    bpy.ops.export_scene.gltf(filepath=str(HERE / "shot.glb"), export_format="GLB", export_yup=True,
                              export_animations=True, export_animation_mode="NLA_TRACKS", export_force_sampling=True,
                              export_frame_step=1, export_optimize_animation_size=True, export_skins=False,
                              export_morph=False, export_normals=False, export_copyright="Original work for Logan's World")
    if "--blend" in sys.argv:
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[sys.argv.index("--blend") + 1]).resolve() / "shot.blend"))
    (HERE / "clips.json").write_text(json.dumps(metadata(), indent=2) + "\n")


main()
