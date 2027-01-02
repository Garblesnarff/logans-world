"""Puts the frames of capture.mjs into the sheets of the README: python sheets.py FRAMES_DIR"""
import json
import sys
from pathlib import Path

from PIL import Image

F, K = Path(sys.argv[1]), Path(__file__).parent.parent
C = K / "captures"
pic = lambda n, size: Image.open(F / f"{n}.png").convert("RGB").resize(size, Image.LANCZOS)
views = [(p, m) for p in ("meadow", "stairs", "room") for m in ("low", "high")]
wide = Image.new("RGB", (1290, 1454 // 2 * 3 - 5))
tall = Image.new("RGB", (6 * 325 - 5, 693))
for i, (p, m) in enumerate(views):
    wide.paste(pic(f"{p}-{m}-wide", (640, 360)), (i % 2 * 650, i // 2 * 370))
    tall.paste(pic(f"{p}-{m}-tall", (320, 693)), (i * 325, 0))
wide.crop((0, 0, 1290, 1100)).save(C / "both-locks.webp", quality=90)
tall.save(C / "portrait.webp", quality=88)
moments = Image.new("RGB", (1290, 360))
for i, n in enumerate(("beaten", "reward")):
    moments.paste(pic(n, (640, 360)), (i * 650, 0))
moments.save(C / "moments.webp", quality=90)
lead = Image.new("RGB", (3 * 644 - 4 + 4 * 240, 724), (5, 10, 28))  # who leads: two heroes, then one. Both locks, and portrait
for i, n in enumerate(("leader1", "leader2", "alone")):
    for j, m in enumerate(("low", "high")):
        lead.paste(pic(f"{n}-{m}-wide", (640, 360)), (i * 644, j * 364))
for i, n in enumerate(("leader1-low", "leader2-high", "alone-low", "alone-high")):
    lead.paste(pic(f"{n}-tall", (236, 511)), (1932 + i * 240, 0))
lead.save(C / "leader.webp", quality=88)
atlas, where = Image.open(K / "hud.png"), json.loads((K / "hud.json").read_text())["sprites"]
sheet, x, y, row = Image.new("RGBA", (1290, 900), (70, 110, 120, 255)), 10, 10, 0
for n in sorted(where, key=lambda n: (-where[n][3], n)):
    a, b, w, h = where[n]
    if x + w * 2 > 1280:
        x, y, row = 10, y + row + 10, 0
    sheet.alpha_composite(atlas.crop((a, b, a + w, b + h)).resize((w * 2, h * 2), Image.NEAREST), (x, y))
    x, row = x + w * 2 + 12, max(row, h * 2)
sheet.crop((0, 0, 1290, y + row + 10)).convert("RGB").save(C / "pictures.webp", quality=92)
film = [Image.open(p).convert("RGB").resize((720, 405), Image.LANCZOS) for p in sorted(F.glob("film-*.png"))]
film[0].save(C / "moving.webp", save_all=True, append_images=film[1:], duration=83, loop=0, quality=42, method=6)
for p in sorted(C.iterdir()):
    print(p.name, round(p.stat().st_size / 1024), "KB")
