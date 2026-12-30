"""Reimport the adventurers, check the models and clips, and render previews.

    python check_adventurers.py [--no-render | sheets | wide | orbit | idle | walk | dodge | shoot]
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
from mathutils.bvhtree import BVHTree
from PIL import Image

HERE = Path(__file__).resolve().parent
TREE = HERE.parent / "tree"
OUT = HERE / "previews"
NAMES = ("player-1", "player-2")
CLIPS = json.loads((HERE / "clips.json").read_text())
FPS = CLIPS["sampleRate"]
GRASS, BARK = (126, 200, 80), (74, 50, 36)  # preview backdrops, not project colours
V = Vector


def read(path):
    raw = path.read_bytes()
    size = struct.unpack_from("<I", raw, 12)[0]
    return json.loads(raw[20:20 + size]), raw[28 + size:], len(raw)


def load(path, at=(0, 0), turn=0, pose=None):
    before = set(bpy.data.objects)
    bpy.context.scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=str(path))
    new = [o for o in bpy.data.objects if o not in before]
    if path.stem in NAMES:  # the importer leaves the first clip applied, so read the rest pose from the file
        for node in read(path)[0]["nodes"]:
            x, y, z = node.get("translation", (0, 0, 0))
            next(o for o in new if o.name.split(".")[0] == node["name"])["rest"] = (x, -z, y)
        play(new, None)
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


def play(objs, clip, frame=0):
    """Show one frame of a reimported clip, or the rest pose."""
    for o in objs:
        if o.animation_data:
            o.animation_data.action = None
            for track in o.animation_data.nla_tracks:
                track.mute = track.name.split(".")[0] != clip
    bpy.context.scene.frame_set(frame + 1)  # the importer starts every strip at frame 1
    for o in objs:
        if clip is None and "rest" in o:
            o.location, o.rotation_mode, o.rotation_quaternion = o["rest"], "QUATERNION", (1, 0, 0, 0)
    bpy.context.view_layer.update()


def check():
    for name in NAMES:
        path = HERE / f"{name}.glb"
        doc, data, length = read(path)
        prims = [p for m in doc["meshes"] for p in m["primitives"]]
        tris = sum(doc["accessors"][p["indices"]]["count"] // 3 for p in prims)
        view = doc["bufferViews"][doc["images"][0]["bufferView"]]
        png = data[view.get("byteOffset", 0):][:view["byteLength"]]
        width, height = struct.unpack(">II", png[16:24])
        bpy.ops.wm.read_factory_settings(use_empty=True)
        objs = [o for o in load(path) if o.type == "MESH"]
        ps = [(p.x, p.z, -p.y) for o in objs for p in (o.matrix_world @ v.co for v in o.data.vertices)]
        low, high = ([round(f(p[a] for p in ps), 3) for a in range(3)] for f in (min, max))
        print(f"{name}: {length} bytes, {tris} triangles, {len(doc['materials'])} material, {len(prims)} draw calls, "
              f"texture {width}x{height} ({len(png)} bytes), sampler {doc['samplers']}")
        print("  bounds (glTF)", low, high)
        assert tris <= 8000 and len(doc["materials"]) <= 3
        assert doc["samplers"][0]["magFilter"] == 9728, "nearest magnification"
        assert abs(low[1]) < .002 and 1.65 <= high[1] <= 1.75, "feet or height"
        assert not {"skins", "extensionsRequired"} & set(doc)
        assert not any("rotation" in n or "scale" in n for n in doc["nodes"])
        for o in objs:
            assert all(p.area > 1e-8 for p in o.data.polygons), f"{o.name} has an empty face"
        check_clips(name, doc, objs)
    print("Checks passed")


def world(o, polys=None):
    vs = [o.matrix_world @ v.co for v in o.data.vertices]
    return BVHTree.FromPolygons(vs, polys or [tuple(p.vertices) for p in o.data.polygons]), vs


def check_clips(name, doc, objs):
    facts = CLIPS["characters"][name]["clips"]
    root = next(i for i, n in enumerate(doc["nodes"]) if n["name"] == name)
    assert {a["name"] for a in doc["animations"]} == set(facts), "clip names"
    for a in doc["animations"]:
        assert all(c["target"]["node"] != root and c["target"]["path"] in ("translation", "rotation") for c in a["channels"])
        length = max(doc["accessors"][s["input"]]["max"][0] for s in a["samplers"])
        assert abs(length - facts[a["name"]]["duration"]) < 1e-4, "duration"
    part = {o.data.name.split(".")[0]: o for o in objs}
    cloth = part.get("Cape") or part["Mantle"]
    # Shoulders and the pauldron sit against the cloth by design. Test each arm beyond this distance
    # from its pivot. The bent elbow of player-1 comes closest, so more of that arm is tested.
    clear = {"ArmL": .27, "ArmR": .20 if name == "player-1" else .27}
    play(objs, None)
    far = {k: [tuple(p.vertices) for p in part[k].data.polygons if p.center.length > clear[k]] for k in ("ArmL", "ArmR")}
    coat = [tuple(p.vertices) for p in part["Body"].data.polygons if name == "player-2" and p.center.z < .5 and abs(p.normal.z) < .9]

    def contacts():
        tree, _ = world(cloth)
        legs = sum(len(tree.overlap(world(part[k])[0])) for k in ("LegL", "LegR"))
        arms = sum(len(tree.overlap(world(part[k], far[k])[0])) for k in far)
        if coat:  # boots must also stay inside or below the coat hem
            hem = world(part["Body"], coat)[0]
            legs += sum(len(hem.overlap(world(part[k])[0])) for k in ("LegL", "LegR"))
        return legs, arms
    rest = contacts()
    for clip, fact in facts.items():
        frames = round(fact["duration"] * FPS)
        soles, lowest, touch, slips, poses = [], 9, [0, 0], [0], []
        planted = {}
        for f in range(frames + 1):
            play(objs, clip, f)
            shoes = {k: world(part["Leg" + k])[1] for k in "RL"}
            soles.append(min(v.z for vs in shoes.values() for v in vs))
            lowest = min(lowest, min(v.z for o in objs for v in world(o)[1]))
            touch = [max(a, b) for a, b in zip(touch, contacts())]
            poses.append([c for o in objs for row in o.matrix_world for c in row])
            for k, (a, b) in fact.get("planted", {}).items():
                if a <= f / FPS <= b:  # the lowest shoe point must stay put on moving ground
                    i = min(range(len(shoes[k])), key=lambda i: shoes[k][i].z)
                    now = [v.y + fact["speedMps"] * f / FPS for v in shoes[k]]
                    if k in planted:
                        slips.append(abs(now[i] - planted[k][i]))
                    planted[k] = now
                    assert abs(shoes[k][i].z) < .003, "planted foot height"
        if clip == "Shoot":
            check_shoot(name, objs, fact, contacts)
        jump = max(abs(a - b) for a, b in zip(poses[0], poses[-1]))
        print(f"  {clip}: {fact['duration']} s, sole height {min(soles):.3f} to {max(soles):.3f} m, slip per frame {max(slips) * 1000:.1f} mm, "
              f"end joins start within {jump:.4f}, cloth contacts legs {touch[0]} (rest {rest[0]}), hands {touch[1]} (rest {rest[1]})")
        assert min(soles) > -.003 and lowest > -.003, "nothing goes through the ground"
        assert max(soles) < .03, "a foot stays close to the ground"
        assert jump < 1e-3, "clip must return to its start"
        assert max(slips) < .005, "foot slip"
        assert touch == [0, 0], "cloth intersection"


def check_shoot(name, objs, fact, contacts):
    """The hand socket must be in front, clear of the body and moving forward when the shot leaves."""
    part = {o.data.name.split(".")[0]: o for o in objs}
    hand = next(o for o in bpy.data.objects if o.name.split(".")[0] == fact["socket"])
    assert hand.parent == part["ArmL"], "the socket belongs to the free hand"
    frame = round(fact["releaseAt"] * FPS)
    at = []
    for f in (frame - 1, frame, frame + 1):
        play(objs, "Shoot", f)
        at.append(hand.matrix_world.translation.copy())
    ahead = (at[1] - at[0]) * FPS
    tip = max((v for v in world(part["ArmL"])[1]), key=lambda v: v.y).y
    front = max(v.y for k in ("Body", "Head") for v in world(part[k])[1])
    print(f"    release: socket (glTF) {at[1].x:.3f}, {at[1].z:.3f}, {-at[1].y:.3f}, {ahead.y:.1f} m/s forward, "
          f"{at[1].y - front:.2f} m ahead of the face, {at[1].y - tip:.2f} m ahead of the fist")
    facts = [at[1].x, at[1].z, -at[1].y]
    assert max(abs(a - b) for a, b in zip(facts, fact["socketAtRelease"])) < .001, "clips.json socket position"
    assert abs(at[1].x) < .45 and at[1].y > front and 0 < at[1].y - tip < .12 and ahead.y > 1
    # Shooting on the run: the legs may keep Walk while the other parts play Shoot.
    worst = [0, 0]
    walk = round(CLIPS["characters"][name]["clips"]["Walk"]["duration"] * FPS)
    for f in range(0, round(fact["duration"] * FPS) + 1, 3):
        for step in range(0, walk, 5):
            play(objs, "Walk", step)
            legs = {k: part[k].matrix_world.copy() for k in ("LegL", "LegR")}
            play(objs, "Shoot", f)
            for k, m in legs.items():
                part[k].matrix_world = m
            bpy.context.view_layer.update()
            worst = [max(a, b) for a, b in zip(worst, contacts())]
    print(f"    with Walk legs: cloth contacts legs {worst[0]}, hands {worst[1]}")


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


def clip_loop(clip, fps, names):
    """Front, side and rear loop. Walk adds ground marks that move at the authored speed."""
    size, views, strips = (160, 190), (0, 90, 180), []
    for name in names:
        fact = CLIPS["characters"][name]["clips"][clip]
        count = round(fact["duration"] * fps)
        stage(size, True)
        objs = load(HERE / f"{name}.glb")
        shade()
        marks = []
        for k in range(-6, 7) if clip == "Walk" else ():
            bpy.ops.mesh.primitive_plane_add(size=1, location=(0, k * .4, -.004))
            mark = bpy.context.object
            mark.scale = (1.3, .07, 1)
            mark.data.materials.append(flat("mark", (.10, .30, .06)))
            mark.visible_shadow = False
            marks.append((mark, k * .4))
        shots = []
        for f in range(count + (not fact["loop"])):
            play(objs, clip, round(f / fps * FPS))
            for o, y in marks:
                o.location.y = y - fact.get("speedMps", 0) * f / fps % .4
            row = Image.new("RGBA", (size[0] * 3, size[1]), (126, 190, 96, 255) if marks else (178, 196, 214, 255))
            for k, yaw in enumerate(views):
                aim(yaw, 12, 10, (0, 0, .82), 2.15)
                row.alpha_composite(shoot(), (size[0] * k, 0))
            shots.append(row.convert("RGB"))
        strips.append(shots)
    out = []
    for rows in zip(*strips):
        im = Image.new("RGB", (size[0] * 3, size[1] * len(rows)))
        for r, row in enumerate(rows):
            im.paste(row, (0, size[1] * r))
        out.append(im)
    times = [round(1000 / fps)] * len(out)
    if clip in ("Dodge", "Shoot"):  # full speed, pause, quarter speed, pause
        times[-1] = 500
        out, times = out * 2, times + [4 * t for t in times[:-1]] + [500]
    sheet = Image.new("RGB", (out[0].width, out[0].height * len(out)))
    for k, im in enumerate(out):
        sheet.paste(im, (0, im.height * k))
    palette = sheet.quantize(255, method=Image.Quantize.MAXCOVERAGE)
    out = [im.resize((im.width * 2, im.height * 2), Image.NEAREST).quantize(palette=palette, dither=Image.Dither.NONE) for im in out]
    tag = f"-{names[0][-1]}" if len(names) == 1 else ""
    out[0].save(OUT / f"{clip.lower()}{tag}.gif", save_all=True, append_images=out[1:], duration=times, loop=0, optimize=True)


def flat(name, color):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    glow, out = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeOutputMaterial")
    glow.inputs[0].default_value = (*color, 1)
    mat.node_tree.links.new(glow.outputs[0], out.inputs[0])
    return mat


def idle():
    for name in NAMES:
        clip_loop("Idle", 10, [name])


def walk():
    for name in NAMES:
        clip_loop("Walk", 50, [name])


def dodge():
    clip_loop("Dodge", 50, NAMES)


def shoot_clip():
    clip_loop("Shoot", 30, NAMES)


todo = [a for a in sys.argv[1:] if not a.startswith("--")]
check()
if "--no-render" not in sys.argv:
    OUT.mkdir(exist_ok=True)
    for job in (sheets, wide, orbit, idle, walk, dodge, shoot_clip):
        if not todo or job.__name__.split("_")[0] in todo:
            job()
