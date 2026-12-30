"""Generate player-1-mining.glb, player-2-mining.glb and mining.json: clips only, no meshes.

    python build_mining.py     (pip install bpy==5.3.1)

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
import mining_motion as M  # noqa: E402

round3 = lambda v: [round(c, 4) + 0 for c in v]
to_gltf = lambda p: round3((p.x, p.z, -p.y))
turn_gltf = lambda q: round3((q.x, q.z, -q.y, q.w))  # x, y, z, w


def pivots(character):
    data = (HERE / f"{character}.glb").read_bytes()
    nodes = json.loads(data[20:20 + struct.unpack("<I", data[12:16])[0]])["nodes"]
    out = {}
    for n in nodes:
        if "mesh" in n:
            x, y, z = n.get("translation", (0, 0, 0))
            out[n["name"]] = Vector((x, -z, y))
    return out


def export(character, places, clips):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps, scene.frame_start, scene.frame_end = M.FPS, 0, max(len(f) for _, f in clips) - 1
    objects = {}
    for name, at in [(character, None), *places.items(), (M.PICK, None)]:
        o = objects[name] = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(o)
        o.rotation_mode = "QUATERNION"
        if name != character:
            o.parent = objects["ArmL" if name == M.PICK else character]
        if at is not None:
            o.location = at
    for clip, frames in clips:
        for name in [*places, M.PICK]:
            o, last = objects[name], None
            data = o.animation_data_create()
            data.action = bpy.data.actions.new(f"{clip} {name}")
            for k, (pose, socket) in enumerate(frames):
                place, q, *size = socket if name == M.PICK else pose[name]
                if last and last.dot(q) < 0:
                    q = -q
                o.location, o.rotation_quaternion = place, q
                last = q
                o.keyframe_insert("location", frame=k)
                o.keyframe_insert("rotation_quaternion", frame=k)
                if size:
                    o.scale = size * 3
                    o.keyframe_insert("scale", frame=k)
            action, data.action = data.action, None
            track = data.nla_tracks.new()
            track.name, track.mute = clip, True
            track.strips.new(clip, 0, action).name = clip
    offset, turn, _ = clips[1][1][0][1]
    objects[M.PICK].location, objects[M.PICK].rotation_quaternion, objects[M.PICK].scale = offset, turn, (1, 1, 1)
    bpy.ops.export_scene.gltf(filepath=str(HERE / f"{character}-mining.glb"), export_format="GLB", export_yup=True, export_animations=True,
                              export_animation_mode="NLA_TRACKS", export_force_sampling=True, export_frame_step=1,
                              export_optimize_animation_size=True, export_copyright="Original work for Logan's World")


def main():
    out = {"version": 1, "sampleRate": M.FPS, "units": "metres, Y up, the character looks along -Z. Turns are x, y, z, w", "characters": {}}
    for character in M.POSES:
        places = pivots(character)
        clips = list(M.clips(character, places))
        table = dict(clips)
        swing, hold = table["MineSwing"], table["MineHold"][0][1]
        export(character, places, clips)
        out["characters"][character] = {
            "file": f"{character}-mining.glb",
            "socket": {"parent": "ArmL", "name": M.PICK, "position": to_gltf(hold[0]), "quaternion": turn_gltf(hold[1])},
            "clips": {
                "MineOut": {"ticks": M.OUT, "duration": M.OUT / M.FPS, "loop": False, "cues": {"appear": M.SHOW}},
                "MineHold": {"ticks": M.HOLD, "duration": M.HOLD / M.FPS, "loop": True},
                "MineSwing": {"ticks": M.SWING, "duration": M.SWING / M.FPS, "loop": True, "cues": {"strike": M.STRIKE}, "strikeAt": M.STRIKE / M.FPS,
                              "strikePoint": to_gltf(M.in_model(swing[M.STRIKE], M.TIP)),
                              "arc": [[to_gltf(p) for p in pair] for pair in M.arc(character, places)]},
                "MineAway": {"ticks": M.AWAY, "duration": M.AWAY / M.FPS, "loop": False, "cues": {"gone": M.HIDE + 1}},
            },
        }
    (HERE / "mining.json").write_text(json.dumps(out) + "\n")


main()
