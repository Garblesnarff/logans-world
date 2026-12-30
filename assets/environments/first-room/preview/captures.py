"""Raw pictures to the sheets in captures/: python captures.py RAW MOVING [BEFORE]. BEFORE: the raw pictures of the merged version of #86, for the before and after sheets"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

raw, moving = Path(sys.argv[1]), Path(sys.argv[2])
out = Path(__file__).resolve().parent.parent / "captures"
out.mkdir(exist_ok=True)
font = ImageFont.load_default(15)


def sheet(name, rows, w=560, quality=72):
    h = w * 9 // 16
    im = Image.new("RGB", (max(len(r) for r in rows) * (w + 4) - 4, len(rows) * (h + 4) - 4), (5, 10, 28))
    d = ImageDraw.Draw(im)
    for y, row in enumerate(rows):
        for x, (f, text) in enumerate(row):
            im.paste(Image.open(f if isinstance(f, Path) else raw / (f + ".png")).convert("RGB").resize((w, h), Image.LANCZOS), (x * (w + 4), y * (h + 4)))
            at = (x * (w + 4) + 6, y * (h + 4) + 6)
            box = d.textbbox(at, text, font=font)
            d.rectangle((box[0] - 5, box[1] - 4, box[2] + 5, box[3] + 4), fill=(11, 21, 54))
            d.text(at, text, fill="white", font=font)
    im.save(out / (name + ".webp"), quality=quality, method=6)


Image.open(raw / "hero.png").convert("RGB").save(out / "hero.webp", quality=82, method=6)
both = lambda f, t: [(f + "-low", t + ", low camera"), (f + "-high", t + ", high camera")]
sheet("silhouettes", [[(f"shape-{n}-low", t), (f"shape-{n}-high", t + ", high camera")] for n, t in (("nave", "Hall"), ("drum", "Drum"), ("wave", "Wave (chosen)"))], 440)
sheet("arrival", [both("arrival", "Arrival"), [("join-down", "Joined to the real blue stairs"), ("join-seam", "The join: last step and landing")], [("join-side", "The join from the side"), ("back", "Looking back: the moon")]])
sheet("pillars", [both("intact", "Intact"), both("damaged", "Damaged"), both("collapsed", "Collapsed")])
sheet("seam", [both("seam", "Ore"), [("seam-close", "Ore, close")]])
sheet("door", [both("intact", "Hidden"), both("found", "Found"), both("open", "Open")])
sheet("reduced-motion", [[("reduced-0", "Reduced motion: at once"), ("reduced-1", "0.4 s: the slab fades"), ("reduced-2", "1 s: open")]], 440)
if len(sys.argv) > 3:
    old = Path(sys.argv[3])
    for name, shots in {"before-after-pillars": (("intact", "Pillars"), ("cover", "Rubble as cover")), "before-after-door": (("wall", "Hidden door, ore and lamps"), ("arrival", "Arrival, the great curl"))}.items():
        sheet(name, [[(old / f"{f}-{c}.png", f"BEFORE. {t}, {c} camera"), (f"{f}-{c}", f"AFTER. {t}, {c} camera")] for f, t in shots for c in ("low", "high")], 520)
film = [Image.open(p).convert("RGB") for p in sorted(moving.glob("*.png"))]
for q in range(46, 8, -4):
    film[0].save(out / "room-moving.webp", save_all=True, append_images=film[1:], duration=100, loop=0, quality=q, method=4)
    if (out / "room-moving.webp").stat().st_size <= 580 * 1024:
        break
for p in sorted(out.iterdir()):
    print(p.name, p.stat().st_size // 1024, "KB")
