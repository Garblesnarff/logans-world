"""Raw pictures to captures/: python captures.py RAW"""
import io
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

raw, out = Path(sys.argv[1]), Path(__file__).resolve().parent.parent / "captures"
FONT = ImageFont.load_default(17)


def sheet(name, rows, width, q=82):
    tiles = []
    for row in rows:
        line = []
        for file, text in row:
            im = Image.open(raw / (file + ".png")).convert("RGB")
            im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
            d = ImageDraw.Draw(im)
            d.rectangle((0, 0, d.textlength(text, FONT) + 14, 26), fill=(30, 16, 28))
            d.text((7, 3), text, fill="white", font=FONT)
            line.append(im)
        tiles.append(line)
    w, h = max(len(r) for r in tiles) * (width + 4) - 4, sum(r[0].height + 4 for r in tiles) - 4
    page, y = Image.new("RGB", (w, h), (16, 10, 24)), 0
    for r in tiles:
        for i, im in enumerate(r):
            page.paste(im, (i * (width + 4), y))
        y += r[0].height + 4
    page.save(out / (name + ".webp"), quality=q, method=5)
    print(name, round((out / (name + ".webp")).stat().st_size / 1024), "KB")


sheet("silhouettes", [[(f"{k}-shape", f"{n}: shape"), (f"{k}-near", "Near, by night"), (f"{k}-far", "High camera, 30 m")] for k, n in (("a", "1 Moth tent"), ("b", "2 Round hut"), ("c", "3 Wings"))], 440)
sheet("outside", [[("near", "By night"), ("far", "High, 30 m")], [("out-low", "Low camera"), ("out-high", "High camera")]], 640)
sheet("inside", [[("in-low", "Low camera"), ("in-high", "High camera")], [("in-behind", "Low camera from behind"), ("calm", "Reduced motion")]], 640, 76)
sheet("portrait", [[("out-tall-low", "Low"), ("out-tall-high", "High"), ("in-tall-low", "Low"), ("in-tall-high", "High")]], 300, 78)
sheet("moths", [[("moths-far", "Nobody near"), ("moths-near", "Heroes come: up and away"), ("moths-ride", "One sits on a head")]], 560, 78)
sheet("heal", [[("heal", "Light closes round each hero"), ("healed", "The cue 'healed', tick 90"), ("calm-heal", "Reduced motion")]], 520, 76)
film = [Image.open(p).convert("RGB") for p in sorted(raw.glob("film-*.png"))]


def encode(o):
    buffer, (q, w) = io.BytesIO(), o
    f = [i if w == 480 else i.resize((w, round(w * 9 / 16)), Image.LANCZOS) for i in film]
    f[0].save(buffer, "WEBP", save_all=True, append_images=f[1:], duration=117, loop=0, quality=q, method=4, kmin=30, kmax=60)
    return w, q, buffer.getvalue()


with ThreadPoolExecutor(4) as pool:
    w, q, data = max((x for x in pool.map(encode, ((50, 480), (40, 480), (30, 480), (20, 480), (10, 480), (30, 400), (18, 400))) if len(x[2]) < 590 * 1024), key=lambda x: x[:2])
(out / "moving.webp").write_bytes(data)
print("moving", len(film), "frames", w, "wide, quality", q, round(len(data) / 1024), "KB; all", round(sum(p.stat().st_size for p in out.iterdir()) / 1024), "KB")
