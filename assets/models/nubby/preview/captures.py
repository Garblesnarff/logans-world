"""Raw pictures to the sheets in captures/: python captures.py RAW"""
import io
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

raw, out = Path(sys.argv[1]), Path(__file__).resolve().parent.parent / "captures"
FONT = ImageFont.load_default(15)
PICK = {"Idle": ("Idle", "Looks around", "Blink", "Idle"), "Walk": ("Walk",) * 4, "Run": ("Run",) * 4, "Punch": ("Wind-up", "Hit, tick 16", "Pow", "Recover"), "Drop": ("Wind-up", "Spin", "Coin, tick 24", "Coin flies"), "Cheer": ("Cheer",) * 4, "Scared": ("Scared",) * 4, "Sit": ("Sit",) * 4}


def sheet(name, rows, width, crop=None):
    tiles = []
    for row in rows:
        line = []
        for file, text in row:
            im = Image.open(raw / (file + ".png")).convert("RGB")
            if crop:
                im = im.crop(crop)
            im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
            d = ImageDraw.Draw(im)
            d.rectangle((0, 0, d.textlength(text, FONT) + 12, 23), fill=(16, 20, 48))
            d.text((6, 2), text, fill="white", font=FONT)
            line.append(im)
        tiles.append(line)
    w, h = max(len(r) for r in tiles) * (width + 4) - 4, sum(r[0].height + 4 for r in tiles) - 4
    page, y = Image.new("RGB", (w, h), (10, 12, 30)), 0
    for r in tiles:
        for i, im in enumerate(r):
            page.paste(im, (i * (width + 4), y))
        y += r[0].height + 4
    page.save(out / (name + ".webp"), quality=82, method=5)
    print(name, round((out / (name + ".webp")).stat().st_size / 1024), "KB")


two = lambda kind: [[(f"{kind}-{c}-{i}", PICK[c][i]) for c in pair for i in range(4)] for pair in (("Idle", "Walk"), ("Run", "Punch"), ("Drop", "Cheer"), ("Scared", "Sit"))]
sheet("clips", two("clip"), 220)
sheet("reduced-motion", two("calm"), 220)
for place, title in (("meadow", "Meadow"), ("room", "First room, with the slime")):
    sheet(place, [[(f"{place}-{n}-{m}", f"{title}, {m} camera: {n}") for n in ("face", "back", "punch", "drop")] for m in ("low", "high")], 480, (320, 180, 960, 540))
sheet("dark-room", [[(f"dark-{look}-{side}-wide-{m}", f"{title}, {m}: {side}") for m in ("low", "high") for side in ("face", "back")] for look, title in (("without", "Without"), ("with", "Now"))], 320, (620, 232, 980, 592))
sheet("dark-room-portrait", [[(f"dark-{look}-face-tall-{m}", f"{title}, {m}") for look, title in (("without", "Without"), ("with", "Now")) for m in ("low", "high")]], 260)
film = [Image.open(p).convert("RGB").crop((20, 45, 580, 360)) for p in sorted(raw.glob("film-*.png"))]


def encode(q):  # all qualities at the same time, then the best one that fits
    buffer = io.BytesIO()
    film[0].save(buffer, "WEBP", save_all=True, append_images=film[1:], duration=100, loop=0, quality=q, method=4, kmin=30, kmax=60)
    return q, buffer.getvalue()


with ThreadPoolExecutor(4) as pool:
    q, data = max((x for x in pool.map(encode, (60, 50, 42, 35, 28, 22, 16)) if len(x[1]) < 590 * 1024), key=lambda x: x[0])
(out / "moving.webp").write_bytes(data)
print("moving", len(film), "frames, quality", q, round(len(data) / 1024), "KB")
