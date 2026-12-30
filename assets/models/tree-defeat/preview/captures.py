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
                w, h = im.size
                im = im.crop((int(w * crop[0]), int(h * crop[1]), int(w * crop[2]), int(h * crop[3])))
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


NAMES = {"dizzy": "1. Dizzy top", "sneeze": "2. The big sneeze (chosen)", "nap": "3. Nap time"}
sheet("ideas", [[(f"idea-{k}-{t}", n if i == 0 else f"tick {t}") for i, t in enumerate((8, 46, 92, 104, 226))] for k, n in NAMES.items()], 300)
sheet("defeat", [[(f"defeat-{t}", f"{t}. {x}") for t, x in r] for r in (((4, "Hit"), (24, "Dizzy"), (46, "A leaf on the nose"), (92, "Ah... ah..."), (101, "CHOO!")), ((124, "The pickaxe flies out"), (152, "It lands"), (166, "Where are my leaves?"), (185, "Oh no!"), (230, "I give up!")))], 300)
sheet("cameras", [[(f"game-{s}-{m}-{t}", f"{'Front' if s == 'front' else 'From behind'}, {m} camera, tick {t}") for t in (92, 104, 150, 232)] for s in ("front", "behind") for m in ("low", "high")], 400, (.12, 0, .88, .76))
sheet("leave-return", [[(f"{a}-{t}", f"{x}, tick {t}") for t, x in r] for a, r in (("leave", ((44, "Bye bye"), (88, "Hop"), (100, "It drills"), (112, "Leaves follow"), (140, "One last look"))), ("return", ((26, "The flower is back"), (54, "Out it comes"), (76, "Leaves pop"), (85, "Landed"), (97, "Ta-da"))))], 300)
sheet("reward", [[("reward-114", "Out of the leaves"), ("reward-128", "In the air"), ("reward-142", "Almost down")], [("reward-272", "A hero takes it"), ("reward-287", "Burst, tick 27"), ("reward-292", "Tick 32")]], 400)
sheet("far", [[("far-low", "Low camera, heroes 15 m from the light"), ("far-high", "High camera, heroes 8 m from the light")]], 640)
sheet("reduced-motion", [[(f"calm-{a}-{t}", f"{a.capitalize()}, tick {t}") for a, t in r] for r in ((("defeat", 20), ("defeat", 104), ("defeat", 150), ("defeat", 230)), (("leave", 30), ("leave", 90), ("return", 30), ("return", 80)))], 320)
film = [Image.open(p).convert("RGB") for p in sorted(raw.glob("film-*.png"))]


def encode(q):  # all qualities at the same time, then the best one that fits
    buffer = io.BytesIO()
    film[0].save(buffer, "WEBP", save_all=True, append_images=film[1:], duration=117, loop=0, quality=q, method=4, minimize_size=False, kmin=30, kmax=60)
    return q, buffer.getvalue()


with ThreadPoolExecutor(4) as pool:
    q, data = max((x for x in pool.map(encode, (38, 35, 32, 29, 25, 20)) if len(x[1]) < 590 * 1024), key=lambda x: x[0])
(out / "moving.webp").write_bytes(data)
print("moving", len(film), "frames, quality", q, round((out / "moving.webp").stat().st_size / 1024), "KB")
