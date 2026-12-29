"""Reimport tree.glb, check the caster clips and render the moving previews.

    python check_clips.py [--no-render | cast | lose-aim | rear]     (pip install bpy==5.3.1 pillow==13.0.0)

With no argument it checks the clips and renders every preview. The adventurers are preview guests only.
"""
import json
import math
import struct
import sys
import tempfile
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector
from mathutils.bvhtree import BVHTree
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE / "previews"
GUESTS = HERE.parent / "adventurers"
FACTS = json.loads((HERE / "clips.json").read_text())
CLIPS, FPS = FACTS["clips"], FACTS["sampleRate"]
CASTER = json.loads((HERE / "poses.json").read_text())["caster"]
V = Vector


def read(path):
    raw = path.read_bytes()
    return json.loads(raw[20:20 + struct.unpack_from("<I", raw, 12)[0]])


def load(path, at=(0, 0)):
    """Import a GLB and return its objects by node name, in the file's rest pose."""
    bpy.context.scene.render.fps = FPS
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    named = {o.name.split(".")[0]: o for o in bpy.data.objects if o not in before}
    doc = read(path)
    for node in doc["nodes"]:
        x, y, z = node.get("translation", (0, 0, 0))
        named[node["name"]]["rest"] = (x, -z, y)
    play(named, None)
    named[doc["nodes"][doc["scenes"][0]["nodes"][0]]["name"]].location = (*at, 0)
    return named


def play(named, clip, seconds=0):
    """Show one moment of a clip, or the rest pose."""
    for o in named.values():
        if o.animation_data:
            o.animation_data.action = None
            for track in o.animation_data.nla_tracks:
                track.mute = track.name.split(".")[0] != clip
    bpy.context.scene.frame_set(round(seconds * FPS) + 1)  # the importer starts every strip at frame 1
    if clip is None:
        for o in named.values():
            o.location, o.rotation_mode, o.rotation_quaternion, o.scale = o["rest"], "QUATERNION", (1, 0, 0, 0), (1, 1, 1)
    bpy.context.view_layer.update()


def of_material(o, name):
    return [p for p in o.data.polygons if o.data.materials[p.material_index].name.startswith(name)]


def seeds(named):
    """World centres of the glowing seeds, left then right."""
    out = []
    for n in ("ForearmL", "ForearmR"):
        ids = {i for p in of_material(named[n], "Glow") for i in p.vertices}
        out.append(sum((named[n].matrix_world @ named[n].data.vertices[i].co for i in ids), V()) / len(ids))
    return out


def tree_of(o, polys=None):
    return BVHTree.FromPolygons([o.matrix_world @ v.co for v in o.data.vertices],
                                polys or [tuple(p.vertices) for p in o.data.polygons])


def camera(yaw, pitch, far, target):
    a, b = math.radians(yaw), math.radians(pitch)
    return V(target) + V((math.sin(a) * math.cos(b), math.cos(a) * math.cos(b), math.sin(b))) * far


def visible(named, pitch):
    """Count the seeds in clear view from directly behind."""
    eye = camera(180, pitch, 14, (0, 0, 1.6))
    walls = [tree_of(o) for n, o in named.items() if o.type == "MESH" and not n.startswith("Forearm")]
    return sum(all(w.ray_cast(eye, (s - eye).normalized(), (s - eye).length)[0] is None for w in walls) for s in seeds(named))


def turn_aim(named, yaw):
    named["Aim"].rotation_quaternion = Quaternion((0, 0, 1), math.radians(yaw))
    bpy.context.view_layer.update()


def check():
    doc = read(HERE / "tree.glb")
    names = [n["name"] for n in doc["nodes"]]
    assert sorted(a["name"] for a in doc["animations"]) == sorted(CLIPS), "clip names"
    for a in doc["animations"]:
        hit = {names[c["target"]["node"]] for c in a["channels"]}
        assert hit == set(FACTS["clipOwns"]), "every clip must key every joint it owns"
        assert not hit & set(FACTS["runtimeOwns"]), "Tree and Aim belong to the runtime"
        assert all(c["target"]["path"] == "rotation" for c in a["channels"] if names[c["target"]["node"]].startswith(("Arm", "Fore")))
        assert abs(max(doc["accessors"][s["input"]]["max"][0] for s in a["samplers"]) - CLIPS[a["name"]]["duration"]) < 1e-4
    for n in doc["nodes"]:
        assert not {"rotation", "scale"} & set(n), "the file must rest in the healer pose"

    named = load(HERE / "tree.glb")
    joints = FACTS["clipOwns"]
    state = lambda: [c for n in joints for row in named[n].matrix_world for c in row]
    gap = lambda a, b: max(abs(x - y) for x, y in zip(a, b))
    play(named, None)
    for n, (x, y, z, w) in CASTER.items():
        named[n].rotation_quaternion = Quaternion((w, x, -z, y))
    bpy.context.view_layer.update()
    ends = {"caster": state()}
    # The trunk without crown branches, and the forearms without the elbow knob, which already rests on the bark.
    trunk = [tuple(p.vertices) for p in of_material(named["Body"], "Bark") if p.center.z < 2.85]
    hands = {n: [tuple(p.vertices) for p in named[n].data.polygons if p.center.length > .25] for n in ("ForearmL", "ForearmR")}
    for clip, fact in CLIPS.items():
        count = round(fact["duration"] * FPS)
        base, reach, aim, poked, turned, speed, last = -9, 0, 0, 0, 0, 0, None
        for f in range(count + 1):
            play(named, clip, f / FPS)
            now = state()
            if f in (0, count):
                key = fact["startPose" if f == 0 else "endPose"]
                assert gap(ends.setdefault(key, now), now) < 1e-3, f"{clip} must meet the {key} pose"
            body = named["Body"]
            rim = [body.matrix_world @ v.co for v in body.data.vertices[:60]]
            base, reach = max(base, max(p.z for p in rim)), max(reach, max(p.xy.length for p in rim))
            bark = tree_of(body, trunk)
            poked = max(poked, sum(len(bark.overlap(tree_of(named[n], hands[n]))) for n in ("ForearmL", "ForearmR")))
            for yaw in (45, -45):  # the runtime turns Aim, so the hands must clear the trunk there too
                turn_aim(named, yaw)
                turned = max(turned, sum(len(bark.overlap(tree_of(named[n], hands[n]))) for n in ("ForearmL", "ForearmR")))
            turn_aim(named, 0)
            left, right = seeds(named)
            mid = (left + right) / 2 - named["Aim"].matrix_world.translation
            if f / FPS <= fact["aimTrueUntil"]:
                aim = max(aim, math.degrees(mid.angle(V((0, 1, 0)))))
            assert named["Aim"].matrix_world.to_quaternion().angle < 1e-4 and named["Tree"].location.length < 1e-6
            if last:
                speed = max(speed, (left - last).length)
            last = left
        print(f"{clip}: {fact['duration']} s, trunk rim top {base:.3f} m, rim reach {reach:.2f} m, hand and trunk contacts {poked}, with Aim at 45 deg {turned}, "
              f"largest seed step {speed:.2f} m, seed line error {aim:.1f} deg up to {fact['aimTrueUntil']} s")
        assert base < .001, "the trunk must not lift off the ground"
        assert reach < 1, "the trunk stays in place"
        assert poked == turned == 0, "a hand goes through the trunk"
        assert aim < 3, "the hands must agree with the aim"
    a, b = CLIPS["LoseAim"]["searchLoop"]
    play(named, "LoseAim", a)
    first = state()
    play(named, "LoseAim", b)
    assert gap(first, state()) < 1e-3, "searchLoop must join"
    play(named, "CastRelease", CLIPS["CastRelease"]["releaseAt"])
    reachy = sum(s.y for s in seeds(named)) / 2
    print(f"At releaseAt the seeds are {reachy:.2f} m in front of the pivot")
    for clip, (a, b) in (("CastWindup", (0, .9)), ("CastRelease", (0, .7)), ("LoseAim", (a, b))):
        times = [a + (b - a) * k / 24 for k in range(25)]
        for pitch, yaw in ((15, 0), (35, 0), (55, 0), (35, 45), (35, -45)):
            seen = []
            for t in times:
                play(named, clip, t)
                turn_aim(named, yaw)
                seen.append(visible(named, pitch))
            share = sum(s > 0 for s in seen) / len(seen)
            print(f"{clip} from behind at {pitch} deg, Aim {yaw} deg: a hand light shows in {share:.0%} of samples, both in {sum(s > 1 for s in seen) / len(seen):.0%}")
            assert clip != "LoseAim" or share > .8, "the search must read from behind"
    print("Clip checks passed")


# --- Previews ---

def paint(silhouette=False):
    """Flat fill plus one hard sun, so one sample per pixel is clean and fast."""
    for m in {m for o in bpy.data.objects if o.type == "MESH" for m in o.data.materials}:
        tree = m.node_tree
        shader = next((n for n in tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not shader:
            continue
        base = shader.inputs["Base Color"]
        source, value = base.links[0].from_socket if base.links else None, tuple(base.default_value)
        glow = m.name.startswith("Glow")
        fill, sun, add = (tree.nodes.new("ShaderNode" + k) for k in ("Emission", "BsdfDiffuse", "AddShader"))
        out = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL")
        for node in (fill, sun):
            if source:
                tree.links.new(source, node.inputs["Color"])
            else:
                node.inputs["Color"].default_value = value
        fill.inputs["Strength"].default_value = 1 if glow else .55
        tree.links.new(fill.outputs[0], add.inputs[0])
        tree.links.new(sun.outputs[0], add.inputs[1])
        tree.links.new((fill if glow else add).outputs[0], out.inputs[0])
        m.cycles.emission_sampling = "NONE"
        if silhouette:
            for link in list(fill.inputs["Color"].links):
                tree.links.remove(link)
            fill.inputs["Color"].default_value = (1, .55, .08, 1) if glow else (.01, .01, .02, 1)
            fill.inputs["Strength"].default_value = 1
            tree.links.new(fill.outputs[0], out.inputs[0])
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.visible_diffuse = o.visible_glossy = False


def stage(size):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    c = s.cycles
    c.device, c.samples, c.seed, c.max_bounces, c.use_denoising, c.use_adaptive_sampling = "CPU", 1, 1, 0, False, False
    c.pixel_filter_type, c.filter_width, c.light_sampling_threshold, c.use_light_tree = "BOX", .01, 0, False
    s.render.film_transparent, s.render.dither_intensity = True, 0
    s.render.use_persistent_data = True
    s.view_settings.view_transform = "Standard"
    s.render.resolution_x, s.render.resolution_y = size
    s.world = bpy.data.worlds.new("World")
    s.world.cycles.sampling_method = "NONE"
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy, sun.data.angle = 2.6, 0
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    cam.data.sensor_fit, cam.data.angle = "VERTICAL", math.radians(50)
    s.collection.objects.link(sun)
    s.collection.objects.link(cam)
    s.camera = cam


def shoot(yaw, pitch, far, target=(0, 0, 1.75)):
    s, cam, sun = bpy.context.scene, bpy.data.objects["Cam"], bpy.data.objects["Sun"]
    cam.location = camera(yaw, pitch, far, target)
    look = V(target) - cam.location
    cam.rotation_euler = look.to_track_quat("-Z", "Y").to_euler()
    flat = V((look.x, look.y, 0)).normalized()  # the sun follows the camera so both sides get equal light
    sun.rotation_euler = (flat + V((flat.y, -flat.x, 0)) * .7 + V((0, 0, -1.3))).to_track_quat("-Z", "Y").to_euler()
    with tempfile.TemporaryDirectory() as d:
        s.render.filepath = d + "/a.png"
        bpy.ops.render.render(write_still=True)
        return Image.open(s.render.filepath).convert("RGBA")


GRASS = (112, 160, 88, 255)
VIEWS = ((0, 14, 6.4), (180, 14, 6.4), (0, 50, 7.2), (180, 50, 7.2))  # front, rear, high front, high rear


def movie(name, plan, fps):
    """2 x 2 loop of the four views. plan lists (clip, start, end, hold)."""
    size = (300, 220)
    stage(size)
    tree = load(HERE / "tree.glb")
    guests = [load(GUESTS / f"player-{k}.glb", (x, y)) for k, x, y in ((1, 2.6, 1.5), (2, -2.6, 1.5))]
    paint()
    frames, times, clock = [], [], 0
    for clip, start, end, hold in plan:
        for k in range(round((end - start) * fps)):
            play(tree, clip, start + k / fps)
            for g in guests:
                play_guest(g, clock)
            clock += 1 / fps
            im = Image.new("RGBA", (size[0] * 2, size[1] * 2), GRASS)
            for i, view in enumerate(VIEWS):
                im.alpha_composite(shoot(*view), (size[0] * (i % 2), size[1] * (i // 2)))
            frames.append(im.convert("RGB"))
            times.append(round(1000 / fps))
        times[-1] += hold
    sheet = Image.new("RGB", (frames[0].width, frames[0].height * 6))
    for k in range(6):
        sheet.paste(frames[k * len(frames) // 6], (0, frames[0].height * k))
    palette = sheet.quantize(255, method=Image.Quantize.MAXCOVERAGE)
    frames = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in frames]
    frames[0].save(OUT / f"{name}.gif", save_all=True, append_images=frames[1:], duration=times, loop=0, optimize=True)


def play_guest(named, seconds):
    """Idle, without moving the shared frame counter that the tree uses."""
    scene = bpy.context.scene
    keep = scene.frame_current
    for o in named.values():
        for track in o.animation_data.nla_tracks if o.animation_data else ():
            track.mute = track.name.split(".")[0] != "Idle"
            for strip in track.strips:
                if not track.mute:
                    span = strip.action_frame_end - strip.action_frame_start
                    strip.frame_start = keep - round(seconds * FPS) % span
                    strip.frame_end = strip.frame_start + span
    scene.frame_set(keep)


def cast():
    movie("cast", [("CastWindup", 0, .9, 0), ("CastRelease", 0, .7, 500)], 20)


def lose_aim():
    movie("lose-aim", [("LoseAim", 0, 4.1, 400)], 15)


def rear():
    """Key poses from behind: colour above, silhouette below."""
    size, shots = (250, 230), [("CastWindup", 0), ("CastWindup", .6), ("CastRelease", .12), ("LoseAim", .35),
                               ("LoseAim", 1.1), ("LoseAim", 1.85), ("LoseAim", 3.0)]
    sheet = Image.new("RGBA", (size[0] * len(shots), size[1] * 2), GRASS)
    for row, dark in enumerate((False, True)):
        stage(size)
        tree = load(HERE / "tree.glb")
        paint(dark)
        for k, (clip, t) in enumerate(shots):
            play(tree, clip, t)
            sheet.alpha_composite(shoot(180, 35, 6), (size[0] * k, size[1] * row))
    sheet.convert("RGB").save(OUT / "clips-rear.png", optimize=True)


todo = [a for a in sys.argv[1:] if not a.startswith("--")]
bpy.ops.wm.read_factory_settings(use_empty=True)
if not todo:
    check()
if "--no-render" not in sys.argv:
    for job in (cast, lose_aim, rear):
        if not todo or job.__name__.replace("_", "-") in todo:
            job()
