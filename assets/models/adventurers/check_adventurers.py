"""Reimport the adventurers, check them against the brief and render previews.

    python check_adventurers.py [--no-render | sheets | wide | orbit]
    (pip install bpy==5.3.1 pillow==13.0.0)

All renders use one sample per pixel, flat suns and no smoothing, so they show
the same hard pixels and shimmer that an unfiltered real-time renderer shows.
"""
import json
import math
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from PIL import Image

HERE = Path(__file__).resolve().parent
TREE = HERE.parent / "tree"
OUT = HERE / "previews"
NAMES = ("player-1", "player-2")
GRASS, BARK = (126, 200, 80), (74, 50, 36)  # preview backdrops, not project colours
V = Vector


def load(path, at=(0, 0), turn=0, pose=None):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    new = [o for o in bpy.data.objects if o not in before]
    if pose:
        for o in new:
            q = pose.get(o.name.split(".")[0])
            if q:
                o.rotation_mode, o.rotation_quaternion = "QUATERNION", (q[3], q[0], -q[2], q[1])
    root = next(o for o in new if o.parent is None)
    root.rotation_mode, root.rotation_euler = "XYZ", (0, 0, math.radians(turn))
    root.location = (*at, 0)
    bpy.context.view_layer.update()
    return new


def check():
    for name in NAMES:
        path = HERE / f"{name}.glb"
        raw = path.read_bytes()
        size = struct.unpack_from("<I", raw, 12)[0]
        doc = json.loads(raw[20:20 + size])
        prims = [p for m in doc["meshes"] for p in m["primitives"]]
        tris = sum(doc["accessors"][p["indices"]]["count"] // 3 for p in prims)
        view = doc["bufferViews"][doc["images"][0]["bufferView"]]
        png = raw[28 + size + view.get("byteOffset", 0):][:view["byteLength"]]
        width, height = struct.unpack(">II", png[16:24])
        bpy.ops.wm.read_factory_settings(use_empty=True)
        objs = [o for o in load(path) if o.type == "MESH"]
        ps = [(p.x, p.z, -p.y) for o in objs for p in (o.matrix_world @ v.co for v in o.data.vertices)]
        low, high = ([round(f(p[a] for p in ps), 3) for a in range(3)] for f in (min, max))
        print(f"{name}: {len(raw)} bytes, {tris} triangles, {len(doc['materials'])} material, {len(prims)} draw calls, "
              f"texture {width}x{height} ({len(png)} bytes), sampler {doc['samplers']}")
        print("  bounds (glTF)", low, high)
        assert tris <= 8000 and len(doc["materials"]) <= 3
        assert doc["samplers"][0]["magFilter"] == 9728, "nearest magnification"
        assert abs(low[1]) < .002 and 1.65 <= high[1] <= 1.75, "feet or height"
        assert not {"animations", "skins", "extensionsRequired"} & set(doc)
        assert not any("rotation" in n or "scale" in n for n in doc["nodes"])
        for o in objs:
            assert all(p.area > 1e-8 for p in o.data.polygons), f"{o.name} has an empty face"
    print("Checks passed")


# --- Rendering ------------------------------------------------------------

def stage(size, clear=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device, s.cycles.samples, s.cycles.max_bounces = "CPU", 1, 0
    s.cycles.pixel_filter_type, s.cycles.filter_width = "BOX", .01
    s.cycles.use_light_tree = s.cycles.use_denoising = s.cycles.use_adaptive_sampling = False
    s.cycles.light_sampling_threshold = 0
    s.render.film_transparent, s.render.dither_intensity = clear, 0
    s.render.use_persistent_data = True
    s.view_settings.view_transform = "Standard"
    s.render.resolution_x, s.render.resolution_y = size
    s.world = bpy.data.worlds.new("Sky")  # seen by the camera only
    s.world.use_nodes = True
    s.world.cycles.sampling_method = "NONE"
    s.world.cycles_visibility.diffuse = s.world.cycles_visibility.glossy = False
    sky = s.world.node_tree.nodes.get("Background") or s.world.node_tree.nodes.new("ShaderNodeBackground")
    sky.inputs["Color"].default_value = (.45, .62, .80, 1)
    cam = bpy.data.cameras.new("Cam")
    cam.sensor_fit, cam.angle = "VERTICAL", math.radians(50)
    s.camera = bpy.data.objects.new("Cam", cam)
    s.collection.objects.link(s.camera)
    # One hard sun. The fill light is added in shade(), so a single sample has no noise.
    sun = bpy.data.lights.new("Sun", "SUN")
    sun.energy, sun.angle = 1.9, 0
    obj = bpy.data.objects.new("Sun", sun)
    obj.rotation_euler = V((-.5, -.6, -1.1)).to_track_quat("-Z", "Y").to_euler()
    s.collection.objects.link(obj)


def shade():
    """Give every preview material a sky fill: 0.3 below, 0.6 above. Files are not changed."""
    for o in bpy.data.objects:  # no bounce light between objects
        if o.type == "MESH":
            o.visible_diffuse = o.visible_glossy = False
    for m in bpy.data.materials:
        m.cycles.emission_sampling = "NONE"
        if not m.node_tree or "Principled BSDF" not in m.node_tree.nodes or m.name.startswith("Glow"):
            continue
        n, links = m.node_tree.nodes, m.node_tree.links
        base, geo, xyz, fill = n["Principled BSDF"], n.new("ShaderNodeNewGeometry"), n.new("ShaderNodeSeparateXYZ"), n.new("ShaderNodeMapRange")
        fill.inputs["From Min"].default_value = -1
        fill.inputs["To Min"].default_value, fill.inputs["To Max"].default_value = .3, .6
        links.new(geo.outputs["Normal"], xyz.inputs[0])
        links.new(xyz.outputs["Z"], fill.inputs["Value"])
        links.new(fill.outputs["Result"], base.inputs["Emission Strength"])
        color = base.inputs["Base Color"]
        if color.is_linked:
            links.new(color.links[0].from_socket, base.inputs["Emission Color"])
        else:
            base.inputs["Emission Color"].default_value = color.default_value
        base.inputs["Specular IOR Level"].default_value = 0


def aim(yaw, pitch, distance, target=(0, 0, .85), ortho=None):
    """Yaw 0 looks at the front of a character. Angles in degrees."""
    y, p = math.radians(yaw), math.radians(pitch)
    cam = bpy.context.scene.camera
    out = V((math.sin(y) * math.cos(p), math.cos(y) * math.cos(p), math.sin(p)))
    cam.location = V(target) + out * distance
    cam.rotation_euler = (-out).to_track_quat("-Z", "Y").to_euler()
    if ortho:
        cam.data.type, cam.data.ortho_scale = "ORTHO", ortho


def shoot():
    path = Path(bpy.app.tempdir) / "shot.png"
    bpy.context.scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    with Image.open(path) as im:
        return im.convert("RGBA").copy()


def lightness(rgb):
    y = sum(w * ((c / 255 + .055) / 1.055) ** 2.4 if c > 10 else w * c / 3295 for w, c in zip((.2126, .7152, .0722), rgb))
    return 116 * y ** (1 / 3) - 16 if y > .008856 else 903.3 * y


def gray(im):
    lut = {}
    def f(c):
        if c not in lut:
            v = round(lightness(c) * 2.55)
            lut[c] = (v, v, v)
        return lut[c]
    out = Image.new("RGB", im.size)
    out.putdata([f(c) for c in im.convert("RGB").getdata()])
    return out


def sheets():
    views = (("front", 0), ("three-quarter", 35), ("side", 90), ("rear", 180))
    cells = {}
    for name in NAMES:
        stage((210, 270), True)
        load(HERE / f"{name}.glb")
        shade()
        for view, yaw in views:
            aim(yaw, 0 if view != "three-quarter" else 15, 10, (0, 0, .86), 1.95)
            cells[name, view] = shoot()
    def sheet(columns, backs, convert=lambda im: im):
        out = Image.new("RGB", (210 * len(columns), 270 * len(backs)))
        for r, back in enumerate(backs):
            for k, key in enumerate(columns):
                tile = Image.new("RGBA", (210, 270), (*back, 255))
                tile.alpha_composite(cells[key])
                out.paste(convert(tile.convert("RGB")), (210 * k, 270 * r))
        return out.resize((out.width * 2, out.height * 2), Image.NEAREST)
    for view in ("front", "rear"):
        sheet([(n, view) for n in NAMES], [(178, 196, 214)]).save(OUT / f"{view}.png", optimize=True)
    sheet([(n, v) for n in NAMES for v in ("three-quarter", "side")], [(178, 196, 214)]).save(OUT / "turn.png", optimize=True)
    sheet([(n, v) for n in NAMES for v in ("front", "rear")], [GRASS, BARK], gray).save(OUT / "grayscale.png", optimize=True)
    for (name, view), im in cells.items():
        ls = [lightness(p[:3]) for p in im.getdata() if p[3] > 127]
        far = [sum(abs(l - lightness(b)) >= 20 for l in ls) / len(ls) for b in (GRASS, BARK)]
        print(f"{name} {view}: {far[0]:.0%} of pixels differ from grass and {far[1]:.0%} from bark by 20 L* or more")


def arena(size):
    stage(size)
    bpy.ops.mesh.primitive_plane_add(size=400)
    m = bpy.data.materials.new("Grass")
    m.use_nodes = True
    linear = [((c / 255 + .055) / 1.055) ** 2.4 * .75 for c in GRASS]
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*linear, 1)
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1
    bpy.context.object.data.materials.append(m)
    load(TREE / "tree.glb", (0, -1.6), pose=json.loads((TREE / "poses.json").read_text())["caster"])
    load(HERE / "player-1.glb", (1.75, .9), -12)
    load(HERE / "player-2.glb", (-1.75, .9), 12)
    shade()


def wide():
    # The locked camera distances from apps/web: 9 m at 20 degrees, 14 m at 55 degrees.
    for w, h, k in ((1280, 720, 1), (480, 270, 3)):
        arena((w, h))
        for pitch, distance in ((20, 9), (55, 14)):
            aim(0, pitch, distance)
            im = shoot().convert("RGB").resize((w * k, h * k), Image.NEAREST)
            im.save(OUT / f"wide-{pitch}{'-270p' if k > 1 else ''}.png", optimize=True)
            if k > 1:
                gray(im).save(OUT / f"wide-{pitch}-270p-gray.png", optimize=True)


def orbit(frames=60):
    arena((480, 270))
    shots = []
    for f in range(frames):
        aim(360 * f / frames, 20 + 17.5 * (1 - math.cos(math.tau * f / frames)), 9)
        shots.append(shoot().convert("RGB").resize((960, 540), Image.NEAREST))
    strip = Image.new("RGB", (480, 270 * 6))  # one palette for all frames, so colours never jump
    for k in range(6):
        strip.paste(shots[k * frames // 6].resize((480, 270), Image.NEAREST), (0, 270 * k))
    palette = strip.quantize(255, method=Image.Quantize.MAXCOVERAGE)
    shots = [s.quantize(palette=palette, dither=Image.Dither.NONE) for s in shots]
    shots[0].save(OUT / "orbit.gif", save_all=True, append_images=shots[1:], duration=80, loop=0, optimize=True)


todo = [a for a in sys.argv[1:] if not a.startswith("--")]
check()
if "--no-render" not in sys.argv:
    OUT.mkdir(exist_ok=True)
    for job in (sheets, wide, orbit):
        if not todo or job.__name__ in todo:
            job()
