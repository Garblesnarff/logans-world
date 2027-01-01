"""Generate player-1-ice.glb, player-2-ice.glb and ice.json: clips only, no meshes.

    python build_ice.py     (pip install bpy==5.3.1)

The node names are those of player-1.glb and player-2.glb, so the clips play on those models.
The pivots are read from the model files. No existing file is changed.
"""
import json
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True
import ice_clips as I  # noqa: E402


def pivots(character):
    data = (HERE / f"{character}.glb").read_bytes()
    nodes = json.loads(data[20:20 + struct.unpack("<I", data[12:16])[0]])["nodes"]
    place = lambda n: Vector((lambda x, y, z: (x, -z, y))(*n.get("translation", (0, 0, 0))))
    return {n["name"]: place(n) for n in nodes if "mesh" in n}


def export(character, places, clips):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps, scene.frame_start, scene.frame_end = I.FPS, 0, max(len(f) for _, f in clips) - 1
    objects = {}
    for name, at in [(character, None), *places.items()]:
        o = objects[name] = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(o)
        o.rotation_mode = "QUATERNION"
        if name != character:
            o.parent, o.location = objects[character], at
    for clip, frames in clips:
        for name in places:
            o, last = objects[name], None
            data = o.animation_data_create()
            data.action = bpy.data.actions.new(f"{clip} {name}")
            for k, pose in enumerate(frames):
                place, q = pose[name]
                if last and last.dot(q) < 0:
                    q = -q
                o.location, o.rotation_quaternion = place, q
                last = q
                o.keyframe_insert("location", frame=k)
                o.keyframe_insert("rotation_quaternion", frame=k)
            action, data.action = data.action, None
            track = data.nla_tracks.new()
            track.name, track.mute = clip, True
            track.strips.new(clip, 0, action).name = clip
    for name, at in places.items():
        objects[name].location, objects[name].rotation_quaternion = at, (1, 0, 0, 0)
    bpy.ops.export_scene.gltf(filepath=str(HERE / f"{character}-ice.glb"), export_format="GLB", export_yup=True, export_animations=True,
                              export_animation_mode="NLA_TRACKS", export_force_sampling=True, export_frame_step=1,
                              export_optimize_animation_size=True, export_copyright="Original work for Logan's World")


def main():
    out = {"version": 1, "sampleRate": I.FPS, "units": "ticks and seconds. The clips stay in place: the game moves the hero", "characters": {}}
    for character in I.POSES:
        places = pivots(character)
        export(character, places, list(I.clips(character, places)))
        out["characters"][character] = {"file": f"{character}-ice.glb", "clips": {n: {"ticks": t, "duration": t / I.FPS, "loop": n in I.LOOPS} for n, t in I.LENGTH.items()}}
    (HERE / "ice.json").write_text(json.dumps(out, indent=1) + "\n")


main()
