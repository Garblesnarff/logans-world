"""Raw pictures to the sheets in captures/: python captures.py RAW"""
import io
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

raw, out = Path(sys.argv[1]), Path(__file__).resolve().parent.parent / "captures"
out.mkdir(exist_ok=True)
FONT = ImageFont.load_default(15)


def sheet(name, rows, width, crop=None):
    tiles = []
    for row in rows:
        line = []
        for file, text in row:
            im = Image.open(raw / (file + ".png")).convert("RGB")
            if crop:
                box = crop[file.split('-')[1]] if isinstance(crop, dict) else crop
                w, h = im.size
                im = im.crop((int(w * box[0]), int(h * box[1]), int(w * box[2]), int(h * box[3])))
            im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS if im.width > width else Image.NEAREST)
            d = ImageDraw.Draw(im)
            if text:
                d.rectangle((0, 0, d.textlength(text, FONT) + 12, 23), fill=(16, 20, 48))
                d.text((6, 2), text, fill="white", font=FONT)
            line.append(im)
        tiles.append(line)
    w, h = max(len(r) for r in tiles) * (width + 4) - 4, sum(r[0].height + 4 for r in tiles) - 4
    sheet_ = Image.new("RGB", (w, h), (10, 12, 30))
    y = 0
    for r in tiles:
        for i, im in enumerate(r):
            sheet_.paste(im, (i * (width + 4), y))
        y += r[0].height + 4
    sheet_.save(out / (name + ".webp"), quality=68, method=5)
    print(name, round((out / (name + ".webp")).stat().st_size / 1024), "KB")


sheet("ideas", [[("idea-" + k, "1. Drop, 2. Snail (chosen), 3. Cube" if k == "front" else k) for k in ("front", "side", "back")]], 480)
sheet("clips", [[(f"{c}-{t}", f"{x}, tick {t}") for c, t, x in r] for r in (
    (("Hidden", 20, "Hidden"), ("Hidden", 176, "Peek"), ("Wake", 12, "Wake"), ("Wake", 20, "Wake"), ("Wake", 46, "The stone breaks")),
    (("Idle", 0, "Idle"), ("Hop", 12, "Hop: wind-up"), ("Hop", 18, "Hop: air"), ("Hop", 24, "Hop: air"), ("Hop", 34, "Hop: land")),
    (("Turn", 5, "Turn"), ("Turn", 11, "Turn"), ("SafeHit", 3, "Green side: boing"), ("SafeHit", 9, "It laughs"), ("RedHit", 4, "RED SIDE!")),
    (("RedHit", 14, "It swells"), ("RedHit", 28, "Bigger"), ("RedHit", 33, "Pop"), ("RedHit", 48, "Party"), ("RedHit", 150, "Drops stay")))], 300)
sheet("angles", [[(f"angle-{m}-{k}", f"{m} camera, {k * 45} deg") for k in range(4 * h, 4 * h + 4)] for m in ("low", "high") for h in (0, 1)], 360, {"low": (.38, .37, .62, .63), "high": (.38, .3, .62, .56)})
sheet("cameras", [[(f"game-{m}-{c}-{t}-{y}", f"{m.capitalize()} camera: {x}") for c, t, y, x in (("Hidden", 20, 180, "hidden"), ("Hidden", 176, 180, "it peeks"), ("Idle", 0, 180, "its face"), ("Idle", 0, 0, "its red side"), ("RedHit", 48, 0, "the pop"))] for m in ("low", "high")], 380, (.27, .2, .73, .8))
sheet("reduced-motion", [[(f"calm-{c}-{t}", f"{c}, tick {t}") for c, t in r] for r in ((("Hidden", 170), ("Wake", 30), ("Hop", 20), ("SafeHit", 5)), (("RedHit", 28), ("RedHit", 38), ("RedHit", 60), ("RedHit", 200)))], 300)
film = [Image.open(p).convert("RGB") for p in sorted(raw.glob("film-*.png"))]


def encode(q):  # all qualities at the same time, then the best one that fits
    buffer = io.BytesIO()
    film[0].save(buffer, "WEBP", save_all=True, append_images=film[1:], duration=117, loop=0, quality=q, method=4, minimize_size=False, kmin=30, kmax=60)
    return q, buffer.getvalue()


with ThreadPoolExecutor(4) as pool:
    q, data = max((x for x in pool.map(encode, (48, 42, 37, 32, 27, 22)) if len(x[1]) < 590 * 1024), key=lambda x: x[0])
(out / "moving.webp").write_bytes(data)
print("moving", len(film), "frames, quality", q, round((out / "moving.webp").stat().st_size / 1024), "KB")
