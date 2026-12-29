"""Generate bolt.glb, impact.glb and clips.json for the returning tree's spell.

    python build_spell.py [--blend DIR]     (pip install bpy==5.3.1)

Authored in Blender space (Z up, bolt flying toward +Y). The exporter converts
to glTF space (Y up, bolt flying toward -Z). One unit is one metre and one
cube is 1/16 m. Every cube is placed by the code below, without noise.
"""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Quaternion, Vector

HERE = Path(__file__).resolve().parent
V = Vector
CUBE = 1 / 16
FPS = 60
TAU = math.tau

# Three painted values for each colour: lit, side, shaded. No scene light is used.
PALETTE = {
    "core": ("fffbe6", "fff0a8", "ffc23d"),
    "gold": ("ffd24a", "f29f22", "b0641a"),
    "leaf": ("e2513a", "b3302a", "741d26"),
    "bark": ("5a3566", "2c1536", "1b0c23"),
    "line": ("150819", "150819", "150819"),
}
NAMES = list(PALETTE)
SIDES = [V(d) for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))]


# --- Cubes ----------------------------------------------------------------

def solid(inside, reach, color):
    """Cubes whose centres satisfy inside(x, y, z), in cube units."""
    span = range(-reach, reach + 1)
    return {(x, y, z): color for x in span for y in span for z in span if inside(x, y, z)}


def stroke(points, color, taper=(1.4, .5)):
    """A tapering run of cubes through the points."""
    out = {}
    for i, (a, b) in enumerate(zip(points, points[1:])):
        steps = max(1, round((V(b) - V(a)).length * 2))
        for k in range(steps + 1):
            u = (i + k / steps) / (len(points) - 1)
            p, r = V(a).lerp(V(b), k / steps), taper[0] + (taper[1] - taper[0]) * u
            for q in solid(lambda x, y, z: x * x + y * y + z * z <= r * r, 2, 0):
                out[tuple(round(c + d) for c, d in zip(p, q))] = color
    return out


def spin(cubes, turns, axis):
    """Repeat cubes in quarter turns about an axis (1 is Y, 2 is Z)."""
    out = {}
    for t in range(turns):
        for (x, y, z), c in cubes.items():
            for _ in range(t * 4 // turns):
                x, y, z = (z, y, -x) if axis == 1 else (-y, x, z)
            out[x, y, z] = c
    return out


class Part:
    def __init__(self, name, at=(0, 0, 0)):
        self.name, self.at, self.verts, self.faces, self.colors = name, V(at), [], [], []

    def add(self, cubes, light, inward=False, scale=CUBE):
        """Add the exposed cube faces. light is the local direction that gets the lit value.

        Neighbouring faces with one colour are merged into rectangles to keep the file small.
        """
        sheets = {}
        for cube, color in cubes.items():
            for n, d in enumerate(SIDES):
                if tuple(round(c + e) for c, e in zip(cube, d)) in cubes:
                    continue
                shade = light(V(cube), d) if callable(light) else -d.dot(light)
                tint = (NAMES.index(color), 0 if shade < -.5 else 2 if shade > .5 else 1)
                axis = n // 2
                u, v = cube[(axis + 1) % 3], cube[(axis + 2) % 3]
                sheets.setdefault((n, cube[axis], tint), set()).add((u, v))
        for (n, layer, tint), cells in sorted(sheets.items()):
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
                self.verts += [p * scale for p in (quad if (n % 2 == 0) != inward else quad[::-1])]
                self.faces.append(tuple(range(start, start + 4)))
                self.colors.append(tint)
        return self

    def outline(self, cubes):
        """Dark hull one cube larger, seen only behind the shape. It keeps a dark rim from every side."""
        near = range(-1, 2)  # corners included, so the hull never touches the bright faces
        grown = {(x + i, y + j, z + k): "line" for x, y, z in cubes for i in near for j in near for k in near}
        return self.add(grown, V((0, 0, 1)), inward=True)


def bolt():
    ahead = V((0, 1, 0))
    outer = lambda cube, d: -d.dot(V((cube.x, 0, cube.z)).normalized()) if cube.xz.length else 0
    seed = solid(lambda x, y, z: x * x + z * z + (y * .85) ** 2 <= 4.3 ** 2, 6, "core")
    core = Part("Core").add(seed, ahead).outline(seed)
    barb = stroke([(0, 1, 5), (0, -2, 7), (0, -7, 10)], "bark", (1.45, .5))
    husk = Part("Husk").add(spin(barb, 4, 1), outer)
    collar = solid(lambda x, y, z: x * x + z * z <= 3.2 ** 2 and -6 <= y <= -4, 6, "bark")
    husk.add(collar, outer)
    leaves = {}
    for k, (r, y, size, color) in enumerate(((3, -9, 1.5, "leaf"), (3, -13, 1.1, "gold"), (2, -16, .6, "leaf"))):
        x, z = ((r, 0), (0, r), (r, 0))[k]
        blob = solid(lambda a, b, c: abs(a) + abs(b) * .7 + abs(c) <= size + .5, 3, color)
        leaves.update({(a + x, b + y, c + z): v for (a, b, c), v in blob.items()})
    tail = Part("Tail").add(spin(leaves, 2, 1), ahead)
    return "SpellBolt", [core, husk, tail]


LEAVES = 6


def impact():
    up = V((0, 0, 1))
    def flare(x, y, z):  # eight-point star, two cubes thick
        a, b = max(abs(x), abs(y)), min(abs(x), abs(y))
        return abs(z) <= 1 and (a + 3 * b <= 10 or a + b <= 6 or (a - b <= 1 and a <= 5))
    star_cubes = solid(flare, 10, "core")
    star = Part("Star", (0, 0, .30)).add(star_cubes, up).outline(star_cubes)
    thorn = {**stroke([(0, 6, -1), (0, 10, 4), (0, 12, 9)], "bark", (1.45, .6))}
    thorn.update({c: "gold" for c in thorn if c[2] >= 8})
    crown = Part("Crown").add(spin(thorn, 4, 2), up)
    small = {**stroke([(6, 6, -1), (8, 8, 3), (9, 9, 6)], "bark", (1.2, .6))}
    crown.add(spin(small, 4, 2), up)
    chips = {}
    for k in range(12):  # broken ring that hugs the ground
        a = TAU * (k + .5) / 12
        x, y = round(10 * math.cos(a)), round(10 * math.sin(a))
        for i in (0, 1):
            for j in (0, 1):
                chips[x + i, y + j, 0] = "core" if k % 2 else "bark"
    ring = Part("Ring", (0, 0, .05)).add(chips, up)
    parts = [star, crown, ring]
    for k in range(LEAVES):
        blob = solid(lambda a, b, c: abs(a) + abs(b) * .7 + abs(c) * 2 <= 2, 3, "leaf" if k % 2 else "gold")
        parts.append(Part(f"Leaf{k + 1}", (0, 0, .3)).add(blob, up))
    return "SpellImpact", parts


# --- Motion ---------------------------------------------------------------

def ease(a, b, t):
    t = min(1, max(0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)


GONE = .001
IDENTITY = Quaternion()


def fly(t):
    """0.4 s loop. t is seconds."""
    u = t / .4
    pulse = 1 + .07 * (1 - math.cos(TAU * u))
    about = lambda a: Quaternion((0, 1, 0), a)
    return {"Core": (V(), IDENTITY, V((pulse,) * 3)), "Husk": (V(), about(TAU / 4 * u), V((1, 1, 1))),
            "Tail": (V(), about(-TAU / 2 * u), V((1, 1 + .1 * math.sin(TAU * u), 1)))}


def burst(t):
    """0.5 s, once. Every part ends too small to see."""
    pop = .35 + .65 * ease(0, .05, t)
    fade = 1 - ease(.10, .20, t)
    rise = .25 + .75 * ease(0, .07, t) - ease(.26, .46, t)
    wide = (.8 + .2 * ease(0, .1, t)) * max(GONE, 1 - ease(.38, .46, t))
    out = {
        "Star": (V((0, 0, .30)), Quaternion((0, 0, 1), .5 * t), V((1, 1, 1)) * max(GONE, pop * fade)),
        "Crown": (V((0, 0, -.6 * ease(.26, .46, t))), IDENTITY, V((wide, wide, max(GONE, rise)))),
    }
    grow = .7 + 1.0 * (1 - (1 - min(1, t / .4)) ** 2)
    keep = 1 - ease(.18, .36, t)
    out["Ring"] = (V((0, 0, .05)), IDENTITY, V((grow, grow, 1)) if keep > .5 else V((grow, grow, 1)) * max(GONE, keep * 2))
    for k in range(LEAVES):
        a = TAU * (k + .25) / LEAVES
        speed, lift = 2.6 + .5 * (k % 2), 3.0 + .7 * (k % 3) / 2
        at = V((math.cos(a) * speed * t, math.sin(a) * speed * t, .3 + lift * t - 7 * t * t))
        turn = Quaternion((math.sin(a), -math.cos(a), 0), -9 * t)
        out[f"Leaf{k + 1}"] = (at, turn, V((1, 1, 1)) * max(GONE, 1.2 * ease(0, .1, t) * (1 - ease(.28, .5, t))))
    return out


MODELS = {"bolt": (bolt, "Fly", .4, fly), "impact": (impact, "Burst", .5, burst)}


def metadata():
    return {
        "version": 1, "sampleRate": FPS,
        "bolt": {"file": "bolt.glb", "forward": [0, 0, -1], "origin": "centre of the bright core",
                 "clips": {"Fly": {"duration": .4, "loop": True}}},
        "impact": {"file": "impact.glb", "up": [0, 1, 0], "origin": "contact point on the ground",
                   "clips": {"Burst": {"duration": .5, "loop": False, "brightUntil": .2, "peakAt": .06}}},
    }


# --- Export ---------------------------------------------------------------

def material():
    size = 8, 4
    image = bpy.data.images.new("SpellPixels", *size, alpha=False)
    px = [0.0, 0.0, 0.0, 1.0] * (size[0] * size[1])
    for i, shades in enumerate(PALETTE.values()):
        for j, c in enumerate(shades):
            at = (j * size[0] + i) * 4
            px[at:at + 3] = [int(c[k:k + 2], 16) / 255 for k in (0, 2, 4)]
    image.pixels = px
    image.pack()
    m = bpy.data.materials.new("Spell")
    m.use_nodes, m.use_backface_culling = True, True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    tex, flat, out = (nodes.new("ShaderNode" + k) for k in ("TexImage", "Background", "OutputMaterial"))
    tex.image, tex.interpolation = image, "Closest"
    links.new(tex.outputs["Color"], flat.inputs["Color"])  # the exporter writes this as KHR_materials_unlit
    links.new(flat.outputs[0], out.inputs["Surface"])
    return m, size


def export(name, blend_dir=None):
    make, clip, seconds, pose = MODELS[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat, size = material()
    label, parts = make()
    root = bpy.data.objects.new(label, None)
    bpy.context.collection.objects.link(root)
    count = round(seconds * FPS)
    scene = bpy.context.scene
    scene.render.fps, scene.frame_start, scene.frame_end = FPS, 0, count
    for part in parts:
        mesh = bpy.data.meshes.new(part.name)
        mesh.from_pydata(part.verts, [], part.faces)
        mesh.materials.append(mat)
        uv = mesh.uv_layers.new(name="UVMap")
        for poly, (i, j) in zip(mesh.polygons, part.colors):
            for k in poly.loop_indices:  # the centre of one texel, so no filter can mix colours
                uv.data[k].uv = ((i + .5) / size[0], (j + .5) / size[1])
        obj = bpy.data.objects.new(part.name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent, obj.location, obj.rotation_mode = root, part.at, "QUATERNION"
        data = obj.animation_data_create()
        data.action = bpy.data.actions.new(f"{clip} {part.name}")
        for f in range(count + 1):
            obj.location, obj.rotation_quaternion, obj.scale = pose(f / FPS)[part.name]
            for path in ("location", "rotation_quaternion", "scale"):
                obj.keyframe_insert(path, frame=f)
        action, data.action = data.action, None
        track = data.nla_tracks.new()
        track.name, track.mute = clip, True
        track.strips.new(clip, 0, action).name = clip
        obj.location, obj.rotation_quaternion, obj.scale = part.at, IDENTITY, (1, 1, 1)
    bpy.ops.export_scene.gltf(filepath=str(HERE / f"{name}.glb"), export_format="GLB", export_yup=True,
                              export_animations=True, export_animation_mode="NLA_TRACKS", export_force_sampling=True,
                              export_frame_step=1, export_optimize_animation_size=True, export_skins=False,
                              export_morph=False, export_normals=False, export_image_format="AUTO",
                              export_copyright="Original work for Logan's World")
    if blend_dir:
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(blend_dir).resolve() / f"{name}.blend"))


def main():
    blend = sys.argv[sys.argv.index("--blend") + 1] if "--blend" in sys.argv else None
    for name in MODELS:
        export(name, blend)
    (HERE / "clips.json").write_text(json.dumps(metadata(), indent=2) + "\n")


main()
