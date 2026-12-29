"""Reimport both spell files, check them, and measure them in the real meadow.

    python check_spell.py [--no-render]     (pip install bpy==5.3.1 pillow==13.0.0 numpy)

Rendering also needs Node, `bun install` and Playwright with Chromium. See preview.mjs.
"""
import json
import math
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
OUT = HERE / "previews"
FACTS = json.loads((HERE / "clips.json").read_text())
FPS = FACTS["sampleRate"]
V = Vector


def check():
    for name in ("bolt", "impact"):
        path = HERE / f"{name}.glb"
        raw = path.read_bytes()
        doc = json.loads(raw[20:20 + struct.unpack_from("<I", raw, 12)[0]])
        prims = [p for m in doc["meshes"] for p in m["primitives"]]
        tris = sum(doc["accessors"][p["indices"]]["count"] // 3 for p in prims)
        assert len(raw) < 200_000 and tris < 4000 and len(doc["materials"]) == 1
        assert "KHR_materials_unlit" in doc["materials"][0]["extensions"] and not doc["materials"][0].get("doubleSided")
        assert not doc.get("extensionsRequired") and "skins" not in doc
        assert [(s["magFilter"], s["minFilter"]) for s in doc["samplers"]] == [(9728, 9984)], "nearest filters"
        root = doc["nodes"][doc["scenes"][0]["nodes"][0]]
        assert not {"translation", "rotation", "scale"} & set(root)
        for n in doc["nodes"]:
            assert not {"rotation", "scale"} & set(n), "rest pose"
        (clip, fact), = FACTS[name]["clips"].items()
        (anim,) = doc["animations"]
        assert anim["name"] == clip
        assert all(doc["nodes"][c["target"]["node"]]["name"] != root["name"] for c in anim["channels"]), "no root motion"
        assert abs(max(doc["accessors"][s["input"]]["max"][0] for s in anim["samplers"]) - fact["duration"]) < 1e-4

        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps = FPS
        bpy.ops.import_scene.gltf(filepath=str(path))
        meshes = [o for o in bpy.data.objects if o.type == "MESH"]
        for o in meshes:  # play the clip through its track; strips start at frame 1
            o.animation_data.action = None
            for t in o.animation_data.nla_tracks:
                t.mute = False
        low, high, size, first = V((9,) * 3), V((-9,) * 3), [], None
        count = round(fact["duration"] * FPS)
        for f in range(count + 1):
            bpy.context.scene.frame_set(f + 1)
            pts = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
            now = V(map(min, zip(*pts))), V(map(max, zip(*pts)))
            low, high = V(map(min, zip(low, now[0]))), V(map(max, zip(high, now[1])))
            size.append(max((o.matrix_world @ v.co - o.matrix_world.translation).length for o in meshes for v in o.data.vertices))
            first = first or now
        print(f"{name}: {len(raw)} bytes, {tris} triangles, {len(prims)} draw calls, {clip} {fact['duration']} s, "
              f"swept size (glTF x, y, z) {high.x - low.x:.2f} x {high.z - low.z:.2f} x {high.y - low.y:.2f} m")
        if name == "bolt":
            assert max((a - b).length for a, b in zip(first, now)) < 1e-3, "Fly must loop"
            core = next(o for o in meshes if o.name.startswith("Core"))
            print(f"  core {core.dimensions.x:.2f} m wide with rim, nose {high.y:.2f} m ahead of the origin, tail {-low.y:.2f} m behind")
            assert high.y < -low.y, "the tail must trail behind -Z"
        else:
            print(f"  highest point {high.z:.2f} m, largest part at the end {size[-1] * 1000:.1f} mm")
            assert size[-1] < .003, "Burst must end invisible"
            assert high.z < 1.2 and max(-low.x, high.x, -low.y, high.y) < 1.75, "the burst stays small"
    print("File checks passed")


# --- Pixels ---------------------------------------------------------------

def light(im):
    """Relative luminance per pixel."""
    c = np.asarray(im.convert("RGB"), float) / 255
    c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    return c @ (.2126, .7152, .0722)


def ratio(a, b):
    return (max(a, b) + .05) / (min(a, b) + .05)


def grow(mask, n):
    for _ in range(n):
        m = mask.copy()
        m[1:] |= mask[:-1]; m[:-1] |= mask[1:]; m[:, 1:] |= mask[:, :-1]; m[:, :-1] |= mask[:, 1:]
        mask = m
    return mask


def previews():
    OUT.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["node", str(HERE / "preview.mjs"), d], check=True)
        d = Path(d)
        for mode in ("low", "high"):
            frames = [Image.open(p).convert("RGB") for p in sorted(d.glob(f"{mode}-*.png"))]
            sheet = Image.new("RGB", (640, 360 * 5))
            for k in range(5):
                sheet.paste(frames[k * (len(frames) - 1) // 4], (0, 360 * k))
            pal = sheet.quantize(255, method=Image.Quantize.MAXCOVERAGE)
            out = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
            out[0].save(OUT / f"cast-{mode}.gif", save_all=True, append_images=out[1:], duration=[33] * (len(out) - 1) + [500], loop=0, optimize=True)

        shots = sorted(d.glob("over-*-1.png"), key=lambda p: (p.name.split("-")[1] != "low", p.name))
        crop, zoom = 56, 4
        sheet = Image.new("RGB", (6 * crop * zoom, 4 * crop * zoom + 40), (24, 20, 30))
        pen = ImageDraw.Draw(sheet)
        for k, p in enumerate(shots):
            _, mode, name, _ = p.stem.split("-")
            on, off = Image.open(p).convert("RGB"), Image.open(d / f"over-{mode}-{name}-0.png").convert("RGB")
            hit = np.abs(np.asarray(on, int) - np.asarray(off, int)).max(2) > 6
            ys, xs = np.nonzero(hit)
            lum, back = light(on), light(off)
            bright, dark = hit & (lum > .6), hit & (lum < .05)
            near = np.median(back[grow(hit, 3) & ~hit])
            core, rim = np.median(lum[bright]), np.median(lum[dark])
            print(f"{mode} over {name}: bolt {np.ptp(xs) + 1} x {np.ptp(ys) + 1} px, bright core {bright.sum()} px, "
                  f"contrast core:rim {ratio(core, rim):.1f}, core:backdrop {ratio(core, near):.1f}, rim:backdrop {ratio(rim, near):.1f}")
            assert bright.sum() >= 20 and ratio(core, rim) > 7, "core must be visible"
            assert max(ratio(core, near), ratio(rim, near)) > 3, "one of core and rim must stand out"
            cx, cy = (xs.min() + xs.max()) // 2 - crop // 2, (ys.min() + ys.max()) // 2 - crop // 2
            tile = on.crop((cx, cy, cx + crop, cy + crop)).resize((crop * zoom,) * 2, Image.NEAREST)
            x, y = k % 6 * crop * zoom, k // 6 * (2 * crop * zoom + 20)
            pen.text((x + 6, y + 4), f"{mode} lock, {name}", fill=(255, 255, 255))
            sheet.paste(tile, (x, y + 20))
            sheet.paste(tile.convert("L").convert("RGB"), (x, y + 20 + crop * zoom))
        sheet.save(OUT / "backdrops.png", optimize=True)

        for mode in ("low", "high", "free"):
            files = sorted(d.glob(f"flash-{mode}-*.png"))
            base = light(Image.open(files[0]))
            share = [float(((light(Image.open(p)) - base) >= .1).mean()) for p in files[1:]]
            mean = max(abs(float(light(Image.open(p)).mean() - base.mean())) for p in files[1:])
            where = "closest free zoom, 5 m" if mode == "free" else f"{mode} lock"
            print(f"impact flash, {where}: at most {max(share):.2%} of the screen gets brighter, mean screen luminance moves {mean:.4f}")
            assert max(share) < .10, "no large flash"
    print("Pixel checks passed")


check()
if "--no-render" not in sys.argv:
    previews()
