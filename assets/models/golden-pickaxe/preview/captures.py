"""Raw pictures to the sheets in captures/: python captures.py RAW FILM"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

raw, moving = Path(sys.argv[1]), Path(sys.argv[2])
out = Path(__file__).resolve().parent.parent / "captures"
out.mkdir(exist_ok=True)
font = ImageFont.load_default(14)


def sheet(name, rows, w=400, quality=78):
    h = w * 9 // 16
    im = Image.new("RGB", (max(len(r) for r in rows) * (w + 4) - 4, len(rows) * (h + 4) - 4), (5, 10, 28))
    d = ImageDraw.Draw(im)
    for y, row in enumerate(rows):
        for x, (f, text, *zoom) in enumerate(row):
            pic = Image.open(raw / (f + ".png")).convert("RGB")
            if zoom:  # the middle of the picture, larger
                cx, cy, z = zoom
                pw, ph = pic.width / z, pic.height / z
                pic = pic.crop((int(cx * pic.width - pw / 2), int(cy * pic.height - ph / 2), int(cx * pic.width + pw / 2), int(cy * pic.height + ph / 2)))
            im.paste(pic.resize((w, h), Image.LANCZOS if pic.width > w else Image.NEAREST), (x * (w + 4), y * (h + 4)))
            at = (x * (w + 4) + 6, y * (h + 4) + 6)
            box = d.textbbox(at, text, font=font)
            d.rectangle((box[0] - 5, box[1] - 4, box[2] + 5, box[3] + 4), fill=(11, 21, 54))
            d.text(at, text, fill="white", font=font)
    im.save(out / (name + ".webp"), quality=quality, method=6)


names = (("classic", "Classic (chosen)"), ("curl", "Curl"), ("sun", "Sun and hammer"))
sheet("silhouettes", [[(f"shape-{n}", t) for n, t in names], [(f"shape-{n}-high", t + ", high camera, 4x", .5, .5, 4) for n, t in names]])
step = {14: "wind-up", 17: "one tick before", 20: "just after the strike"}
for place, what in (("meadow", "Waystone"), ("room", "Ore")):
    sheet(place, [[(f"{place}-{mode}-{k}", f"{what}, {mode} camera, {t}") for k, t in step.items()] for mode in ("low", "high")], 480)
sheet("clips", [[("out-6", "Take out: 6"), ("out-10", "10"), ("out-13", "13"), ("out-17", "17")], [("swing-0", "Swing: 0"), ("swing-13", "13"), ("swing-17", "17"), ("swing-18", "18: strike")], [("swing-21", "21"), ("swing-28", "28"), ("away-4", "Put away: 4"), ("away-10", "10")]], 360)
sheet("reward", [[("reward-close", "Reward"), ("reward-low", "Low camera"), ("reward-high", "High camera")]])
sheet("reduced-motion", [[("still-swing", "Reduced motion: strike"), ("still-reward", "Reduced motion: reward")]])
if len(sys.argv) > 3:  # the raw pictures of the version of #88
    now, old = raw, Path(sys.argv[3])
    pairs = [(f"room-{c}-20", c, z) for c, z in (("low", 3), ("high", 3))]
    raw = Path("/")
    sheet("before-after-flash", [[(str(d / f), f"{t}. Two ticks after the strike, {c} camera, {z}x", .5, .46, z) for d, t in ((old, "BEFORE"), (now, "AFTER"))] for f, c, z in pairs], 480)
raw = moving
sheet("mined", [[("room-hole", "Ore after three swings each"), ("meadow-hole", "Waystone after three swings")]], 560)
film = [Image.open(p).convert("RGB") for p in sorted(moving.glob("[0-9]*.png"))]
for q in range(60, 8, -4):
    film[0].save(out / "swing-moving.webp", save_all=True, append_images=film[1:], duration=67, loop=0, quality=q, method=4)
    if (out / "swing-moving.webp").stat().st_size <= 580 * 1024:
        break
print("film quality", q, len(film), "frames")
for p in sorted(out.iterdir()):
    print(p.name, p.stat().st_size // 1024, "KB")
