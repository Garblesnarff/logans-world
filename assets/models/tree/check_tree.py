"""Reimport tree.glb, check the model and both poses and render the still previews. See check_clips.py for motion.

    python check_tree.py [--no-render]     (pip install bpy==5.3.1)
"""
import json
import math
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

HERE = Path(__file__).resolve().parent
GLB = HERE / "tree.glb"
POSES = json.loads((HERE / "poses.json").read_text())
V = Vector


def document():
    raw = GLB.read_bytes()
    return raw[20:20 + struct.unpack_from("<I", raw, 12)[0]]


def load(offset=(0, 0, 0), pose="healer", yaw=0, pitch=0):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(GLB))
    new = [o for o in bpy.data.objects if o not in before]
    named = {o.name.split(".")[0]: o for o in new}
    for node in json.loads(document())["nodes"]:  # drop the clips and return to the file's rest pose
        o, (x, y, z) = named[node["name"]], node.get("translation", (0, 0, 0))
        o.animation_data_clear()
        o.rotation_mode = "QUATERNION"
        o.location, o.rotation_quaternion, o.scale = (x, -z, y), (1, 0, 0, 0), (1, 1, 1)
    for name, (x, y, z, w) in POSES[pose].items():
        named[name].rotation_mode = "QUATERNION"
        named[name].rotation_quaternion = Quaternion((w, x, -z, y))  # glTF to Blender axes
    named["Aim"].rotation_quaternion = (Quaternion((0, 0, 1), math.radians(yaw))
                                        @ Quaternion((1, 0, 0), math.radians(pitch)))
    named["Tree"].location = V(offset)
    bpy.context.view_layer.update()
    return named


def points(named, names=None):
    """World vertices converted to glTF axes."""
    return [V((p.x, p.z, -p.y)) for n, o in named.items() if o.type == "MESH" and (not names or n in names)
            for p in (o.matrix_world @ v.co for v in o.data.vertices)]


def bounds(ps):
    return [[round(f(p[a] for p in ps), 3) for a in range(3)] for f in (min, max)]


def check():
    raw = GLB.read_bytes()
    doc = json.loads(document())
    prims = [p for m in doc["meshes"] for p in m["primitives"]]
    tris = sum(doc["accessors"][p["indices"]]["count"] // 3 for p in prims)
    nodes = {n["name"]: n for n in doc["nodes"]}
    named = load()
    ps = points(named)
    low, high = bounds(ps)
    print("GLB bytes", len(raw), "| triangles", tris, "| materials", [m["name"] for m in doc["materials"]],
          "| primitives", len(prims))
    print("Healer bounds (glTF)", low, high)
    for a, b in ((.3, .6), (.6, 1.3)):
        # Bark vertices only, away from the root toes.
        body = named["Body"].data
        bark = {i for p in body.polygons if body.materials[p.material_index].name.startswith("Bark") for i in p.vertices}
        rs = sorted(math.hypot(body.vertices[i].co.x, body.vertices[i].co.y) for i in bark if a <= body.vertices[i].co.z <= b)
        print(f"Bark radius at {a}-{b} m: median {rs[len(rs) // 2]:.2f}, max {rs[-1]:.2f}")
    eyes = named["Body"].data
    glow = [eyes.vertices[i].co for p in eyes.polygons if eyes.materials[p.material_index].name.startswith("Glow") for i in p.vertices]
    assert tris <= 15000 and len(doc["materials"]) <= 3
    assert abs(low[1]) < .002 and 3.8 <= high[1] <= 4.2, "feet or height"
    assert min(p.y for p in glow) > .4, "eyes must be on the -Z side"  # Blender +Y is glTF -Z
    assert "skins" not in doc and "images" not in doc
    assert not doc.get("extensionsRequired")
    for n in ("Tree", "Aim", "ArmL", "ArmR", "ForearmL", "ForearmR", "BrowL", "BrowR"):
        assert "rotation" not in nodes[n] and "scale" not in nodes[n], n
    print("Aim translation", nodes["Aim"]["translation"])

    def cast(yaw, pitch):
        named = load(pose="caster", yaw=yaw, pitch=pitch)
        seeds = []
        for n in ("ForearmL", "ForearmR"):
            o = named[n]
            ids = {i for p in o.data.polygons if o.data.materials[p.material_index].name.startswith("Glow") for i in p.vertices}
            ws = [o.matrix_world @ o.data.vertices[i].co for i in ids]
            seeds.append(sum(ws, V()) / len(ws))
        mid = (seeds[0] + seeds[1]) / 2 - named["Aim"].matrix_world.translation
        return named, V((mid.x, mid.z, -mid.y))

    named, _ = cast(0, 0)
    print("Caster bounds (glTF)", *bounds(points(named)))
    for yaw, pitch in ((0, 0), (45, 0), (-45, 0), (0, 15), (0, -15)):
        _, mid = cast(yaw, pitch)
        y, p = math.radians(yaw), math.radians(pitch)
        want = V((-math.sin(y) * math.cos(p), math.sin(p), -math.cos(y) * math.cos(p)))
        error = math.degrees(mid.angle(want))
        print(f"Aim yaw {yaw} pitch {pitch}: seed midpoint {mid.length:.2f} m out, error {error:.2f} deg")
        assert error < 2
    print("All checks passed")


# --- Previews -------------------------------------------------------------

def plain(name, color):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    s = m.node_tree.nodes["Principled BSDF"]
    s.inputs["Base Color"].default_value = (*color, 1)
    s.inputs["Roughness"].default_value = 1
    return m


def stand_in(x, y):
    """1.7 m player stand-in. Preview only, never exported."""
    m = plain("Player", (.10, .30, .75))
    bpy.ops.mesh.primitive_cylinder_add(radius=.25, depth=1.2, location=(x, y, .85))
    parts = [bpy.context.object]
    for z in (.25, 1.45):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.25, location=(x, y, z))
        parts.append(bpy.context.object)
    for o in parts:
        o.data.materials.append(m)


def stage(silhouette=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device, s.cycles.samples, s.cycles.seed = "CPU", 4 if silhouette else 12, 1
    s.cycles.max_bounces, s.render.dither_intensity = 2, 0
    s.cycles.use_denoising = not silhouette
    s.view_settings.view_transform = "Standard"
    s.world = bpy.data.worlds.new("World")
    s.world.use_nodes = True
    bg = s.world.node_tree.nodes.get("Background") or s.world.node_tree.nodes.new("ShaderNodeBackground")
    bg.inputs[0].default_value = (1, 1, 1, 1) if silhouette else (.55, .65, .78, 1)
    bg.inputs[1].default_value = 1 if silhouette else .75
    if not silhouette:
        bpy.ops.mesh.primitive_plane_add(size=200)
        bpy.context.object.data.materials.append(plain("Ground", (.30, .27, .22)))
        # The sun swings with the camera so both sides are judged in equal light.
        sun = bpy.data.lights.new("Sun", "SUN")
        sun.energy, sun.angle = 3, .1
        s.collection.objects.link(bpy.data.objects.new("Sun", sun))


def shoot(name, eye, target, size, ortho=None, fov=50):
    s = bpy.context.scene
    cam = bpy.data.cameras.new("Cam")
    obj = bpy.data.objects.new("Cam", cam)
    s.collection.objects.link(obj)
    look = V(target) - V(eye)
    obj.location, obj.rotation_euler = eye, look.to_track_quat("-Z", "Y").to_euler()
    if ortho:
        cam.type, cam.ortho_scale = "ORTHO", ortho
    else:
        cam.sensor_fit, cam.angle = "VERTICAL", math.radians(fov)
    sun = bpy.data.objects.get("Sun")
    if sun:
        flat = V((look.x, look.y, 0)).normalized()
        sun.rotation_euler = (flat + V((flat.y, -flat.x, 0)) * .7 + V((0, 0, -1.3))).to_track_quat("-Z", "Y").to_euler()
    s.camera = obj
    s.render.resolution_x, s.render.resolution_y = size
    s.render.filepath = str(HERE / "previews" / name)
    bpy.ops.render.render(write_still=True)


def pair(side, gap=2.9):
    """Healer on screen left, caster on screen right, one stand-in beside each."""
    for k, pose in ((-1, "healer"), (1, "caster")):
        x = k * gap * side
        load((x, 0, 0), pose)
        stand_in(x + side * (-2.45 if k < 0 else 2.0), 0)


def previews():
    (HERE / "previews").mkdir(exist_ok=True)
    for name, side in (("front", -1), ("back", 1)):  # a camera facing the front sees +X on its left
        stage()
        pair(side)
        shoot(name + ".png", (0, -side * 20, 2.0), (0, 0, 2.0), (1800, 760), ortho=11.4)
    for name, side in (("wide-front", -1), ("wide-back", 1)):
        stage()
        pair(side, 3.2)
        # 50 degree vertical field of view, 45 degree pitch, 15 m distance.
        shoot(name + ".png", (0, -side * 10.6, 11.6), (0, 0, 1.0), (1600, 900))
    stage()
    for k, yaw in ((-1, 45), (0, 0), (1, -45)):
        load((k * 5.2, 0, 0), "caster", yaw)
        stand_in(k * 5.2 - 3.5 * math.sin(math.radians(yaw)), 3.5 * math.cos(math.radians(yaw)))
    shoot("aim.png", (0, 11.5, 12.5), (0, .8, 1.0), (1600, 800))
    stage(silhouette=True)
    pair(-1, 3.0)
    for k, pose in ((-1, "healer"), (1, "caster")):  # side profiles stand well above the front row
        t = load((-3.0 * k, 0, 6), pose)
        t["Tree"].rotation_mode, t["Tree"].rotation_euler = "XYZ", (0, 0, math.radians(90))
    black = plain("Black", (0, 0, 0))
    black.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0
    for m in bpy.data.meshes:
        for i in range(len(m.materials)):
            m.materials[i] = black
    shoot("silhouettes.png", (0, 20, 4.9), (0, 0, 4.9), (1200, 1080), ortho=12)


bpy.ops.wm.read_factory_settings(use_empty=True)
check()
if "--no-render" not in sys.argv:
    previews()
