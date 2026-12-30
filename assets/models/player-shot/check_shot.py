"""Reimport shot.glb, check it, and compare it with the tree spell in the real meadow.

    python check_shot.py [--no-render]     (pip install bpy==5.3.1 pillow==13.0.0 numpy)

Rendering also needs Node, `bun install` and Playwright with Chromium. See preview.mjs.
"""
import json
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
    raw, fact = (HERE / "shot.glb").read_bytes(), FACTS["shot"]["clips"]["Fly"]
    doc = json.loads(raw[20:20 + struct.unpack_from("<I", raw, 12)[0]])
    prims = [p for m in doc["meshes"] for p in m["primitives"]]
    tris = sum(doc["accessors"][p["indices"]]["count"] // 3 for p in prims)
    assert len(raw) < 50_000 and tris < 1000 and len(prims) == 3 and len(doc["materials"]) == 1
    assert "KHR_materials_unlit" in doc["materials"][0]["extensions"] and not doc["materials"][0].get("doubleSided")
    assert not doc.get("extensionsRequired") and "skins" not in doc
    assert [(s["magFilter"], s["minFilter"]) for s in doc["samplers"]] == [(9728, 9984)], "nearest filters"
    root = doc["nodes"][doc["scenes"][0]["nodes"][0]]
    assert not {"translation", "rotation", "scale"} & set(root)
    (anim,) = doc["animations"]
    assert anim["name"] == "Fly"
    assert all(doc["nodes"][c["target"]["node"]]["name"] != root["name"] for c in anim["channels"]), "no root motion"
    assert abs(max(doc["accessors"][s["input"]]["max"][0] for s in anim["samplers"]) - fact["duration"]) < 1e-4

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=str(HERE / "shot.glb"))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    for o in meshes:  # play the clip through its track; strips start at frame 1
        o.animation_data.action = None
        for t in o.animation_data.nla_tracks:
            t.mute = False
    low, high, first = V((9,) * 3), V((-9,) * 3), None
    for f in range(round(fact["duration"] * FPS) + 1):
        bpy.context.scene.frame_set(f + 1)
        pts = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
        low, high = V(map(min, zip(low, *pts))), V(map(max, zip(high, *pts)))
        first = first or pts
    assert max((a - b).length for a, b in zip(first, pts)) < 2e-3, "Fly must loop"
    assert high.y < -low.y, "the trail must be behind -Z"
    size = high - low
    print(f"shot: {len(raw)} bytes, {tris} triangles, {len(prims)} draw calls, Fly {fact['duration']} s, "
          f"swept size (glTF x, y, z) {size.x:.2f} x {size.z:.2f} x {size.y:.2f} m")
    assert size.x < 1 and size.y < 1.2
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


def look(d, mode, name, kind):
    on, off = (Image.open(d / f"over-{mode}-{name}-{k}.png").convert("RGB") for k in (kind, 0))
    hit = np.abs(np.asarray(on, int) - np.asarray(off, int)).max(2) > 6
    ys, xs = np.nonzero(hit)
    lum, back = light(on), light(off)
    bright, dark = hit & (lum > .6), hit & (lum < .06)
    near = np.median(back[grow(hit, 3) & ~hit])
    return on, (xs.min() + xs.max()) // 2, (ys.min() + ys.max()) // 2, dict(
        w=np.ptp(xs) + 1, h=np.ptp(ys) + 1, bright=int(bright.sum()),
        core=ratio(np.median(lum[bright]), near), rim=ratio(np.median(lum[dark]), near))


def previews():
    OUT.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["node", str(HERE / "preview.mjs"), d], check=True)
        d = Path(d)
        for take in ("duo-low", "duo-high", "flank-low", "flank-high"):
            frames = [Image.open(p).convert("RGB") for p in sorted(d.glob(f"{take}-*.png"))]
            sheet = Image.new("RGB", (640, 360 * 5))
            for k in range(5):
                sheet.paste(frames[k * (len(frames) - 1) // 4], (0, 360 * k))
            pal = sheet.quantize(255, method=Image.Quantize.MAXCOVERAGE)
            out = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
            out[0].save(OUT / f"{take}.gif", save_all=True, append_images=out[1:], duration=[33] * (len(out) - 1) + [500], loop=0, optimize=True)

        places = sorted({tuple(p.stem.split("-")[1:3]) for p in d.glob("over-*.png")}, key=lambda p: (p[0] != "low", p[1]))
        crop, zoom = 52, 2
        cell = crop * zoom
        sheet = Image.new("RGB", (6 * (cell * 2 + 8), 2 * (cell * 2 + 24)), (24, 20, 30))
        pen = ImageDraw.Draw(sheet)
        for k, (mode, name) in enumerate(places):
            x, y = k % 6 * (cell * 2 + 8), k // 6 * (cell * 2 + 24)
            pen.text((x + 6, y + 4), f"{mode} lock, {name}", fill=(255, 255, 255))
            facts = []
            for i, kind in enumerate((1, 2)):
                on, cx, cy, f = look(d, mode, name, kind)
                facts.append(f)
                tile = on.crop((cx - crop // 2, cy - crop // 2, cx + crop // 2, cy + crop // 2)).resize((cell, cell), Image.NEAREST)
                sheet.paste(tile, (x + i * cell, y + 20))
                sheet.paste(tile.convert("L").convert("RGB"), (x + i * cell, y + 20 + cell))
            a, b = facts
            print(f"{mode} over {name}: shot {a['w']} x {a['h']} px, {a['bright']} bright px, bright:backdrop {a['core']:.1f}, "
                  f"rim:backdrop {a['rim']:.1f}. Spell {b['w']} x {b['h']} px, {b['bright']} bright px")
            assert a["bright"] >= 12 and max(a["core"], a["rim"]) > 3, "the shot must stand out"
            assert a["w"] * a["h"] < .75 * b["w"] * b["h"], "the shot stays smaller than the spell"
        sheet.save(OUT / "versus-spell.png", optimize=True)
    print("Pixel checks passed")


check()
if "--no-render" not in sys.argv:
    previews()
