"""Raw pictures to the sheets in captures/: python captures.py RAW"""
import io
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

raw, out = Path(sys.argv[1]), Path(__file__).resolve().parent.parent / "captures"
FONT = ImageFont.load_default(15)


def tile(file, text, width, crop=None):
    im = Image.open(raw / (file + ".png")).convert("RGB")
    if crop:
        im = im.crop(crop)
    im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, d.textlength(text, FONT) + 12, 23), fill=(16, 20, 48))
    d.text((6, 2), text, fill="white", font=FONT)
    return im


def sheet(name, rows, quality=70):
    w, h = max(sum(im.width + 4 for im in r) for r in rows) - 4, sum(r[0].height + 4 for r in rows) - 4
    page, y = Image.new("RGB", (w, h), (10, 12, 30)), 0
    for r in rows:
        x = 0
        for im in r:
            page.paste(im, (x, y))
            x += im.width + 4
        y += r[0].height + 4
    page.save(out / (name + ".webp"), quality=quality, method=5)
    print(name, round((out / (name + ".webp")).stat().st_size / 1024), "KB")


MID = (130, 0, 830, 400)  # the middle of the picture: the floor in front and the sides are cut off
both = lambda items, width=480, crop=MID: [[tile(f"{f}-{m}", f"{m.capitalize()} camera: {t}", width, crop) for f, t in items] for m in ("low", "high")]
NAMES = (("Top", "1. Spinning top (chosen)"), ("Sledge", "2. Sledge beast"), ("Giant", "3. Block giant"), ("Dragon", "The dragon"))
sheet("three-ideas", [[tile(f"idea-{k}-{n}", t if k == "flat" else w, 340, c) for n, t in NAMES] for k, w, c in (("flat", "", None), ("low", "Low camera", (105, 20, 465, 290)), ("high", "High camera", (105, 20, 465, 290)), ("back", "From behind", (105, 20, 465, 290)))])
sheet("scale", both([("front", "front"), ("side", "side"), ("behind", "from behind")], crop=None))
sheet("portrait", [[tile(f"{f}-{m}", f"{m.capitalize()}: {t}", 300) for f, t in (("tall", "three bosses"), ("icetall", "ice")) for m in ("low", "high")]])
sheet("faces", [[tile(f"face{i}-low", t, 250, (240 - 110 * (i == 4), 0, 720 - 110 * (i == 4), 440)) for i, t in ((1, "Proud"), (2, "All its force"), (3, "Happy"), (6, "Dizzy"), (4, "Beaten: the crown slips"), (5, "Beaten: it waves"))]])
sheet("tells", both([("freeze44", "Freeze, tick 44"), ("twirl40", "Twirl, tick 40"), ("slide40", "Slide, tick 40")]) + [[tile(f"{f}back-high", f"High camera, behind: {t}", 480, MID) for f, t in (("freeze44", "Freeze"), ("twirl40", "Twirl"), ("slide40", "Slide"))]])
sheet("ice", both([("ice10", "it spreads"), ("ice90", "it stays"), ("ice560", "it melts")]) + [[tile("edgelava-low", "Close: the edge beside lava", 480, (0, 0, 945, 540)), tile("edgemix-low", "Close: the edge beside the mixture", 480, (0, 0, 945, 540)), tile("icemix-high", "High camera: mixture", 480, MID)]])
sheet("spun", both([("spun70", "tick 70, caught"), ("spun84", "tick 84, it goes round"), ("dizzy", "both are dizzy")]) + [[tile("both-low", "Both heroes at one time", 480, MID), tile("calmspun-low", "Reduced motion: lifted, not turned", 480, MID), tile("calmspun-high", "Reduced motion, high camera", 480, MID)]])
sheet("ground", [[tile("ground1-low", "The ground patch", 720), tile("ground2-low", "Its crack with the mixture, and the spring", 720)]])
sheet("eyes", [[tile(f"{f}near-low", f"{t}, near", 260)] + [tile(f"{f}-{m}", f"{m.capitalize()} camera", 260, (330, 20, 630, 320)) for m in ("low", "high")] + [tile(f"{f}tall-{m}", f"Tall, {m}", 260, (120, 190, 420, 490) if m == "low" else (120, 60, 420, 360)) for m in ("low", "high")] for f, t in (("eyeswide", "Surprised"), ("eyesdizzy", "Dizzy"))], 58)
sheet("lose", both([("stuck", "stuck in the mixture"), ("fall", "it runs out of speed"), ("beaten", "beaten")]) + [[tile("healing-low", "The tree sends hearts", 480, MID), tile("healing-high", "High camera: hearts", 480, MID), tile("slam-low", "Freeze: the crystal breaks", 480, MID)]])
sheet("heroes", [[tile(f"hero-{w}-{c}-{i}", c, 200) for c in pair for i in range(4)] for w in ("one", "two") for pair in (("IceSlide", "IceSpun"),)] + [[tile(f"hero-{w}-IceDizzy-{i}", "IceDizzy", 200) for w in ("one", "two") for i in range(4)]])
SAY = {"TurnL": "Turn"}
for name, kind in (("clips", "clip"), ("reduced-motion", "calm")):
    pairs = [("Idle", "Glide"), ("TurnL", "Freeze"), ("Twirl", "Slide"), ("Hurt", "Healed"), ("Stuck", "Defeat"), ("Beaten", "Exit"), ("Return",)]
    sheet(name, [[tile(f"{kind}-{c}-{i}", SAY.get(c, c), 180) for c in pair for i in range(4)] for pair in pairs], 72)
film = [Image.open(p).convert("RGB") for p in sorted(raw.glob("film-*.png"))]


def encode(q):  # all qualities at the same time, then the best one that fits
    buffer = io.BytesIO()
    frames = [im.copy() for im in film]  # Pillow keeps the quality in the picture itself: each thread needs its own
    frames[0].save(buffer, "WEBP", save_all=True, append_images=frames[1:], duration=167, loop=0, quality=q, method=4, kmin=400, kmax=500)
    return q, buffer.getvalue()


with ThreadPoolExecutor(4) as pool:
    tries = list(pool.map(encode, (40, 32, 26, 22, 19, 16, 13, 10)))
fits = [x for x in tries if len(x[1]) < 540 * 1024]
q, data = max(fits, key=lambda x: x[0])
(out / "moving.webp").write_bytes(data)
print("moving", len(film), "frames, quality", q, round(len(data) / 1024), "KB. All:", round(sum(f.stat().st_size for f in out.iterdir()) / 1024), "KB")
